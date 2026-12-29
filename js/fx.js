/* 特效：全部畫在 3D 場景裡（HDR，亮的地方會被 Bloom 暈開），不用任何貼圖檔。
 *   粒子：一個實例化網格、一次繪製。預乘透明度混合，所以同一批裡可以同時有「加色」的光（火花、光暈、光環、星芒、火焰）
 *         和「遮蔽」的煙塵、碎塊。每顆粒子可以面向鏡頭、沿速度方向拉長（流星般的火花），或平貼地面（衝擊波、焦痕）。
 *   光束：兩點之間面向鏡頭的帶狀網格（能量束、鎖鏈、閃電、魔藤），端點可以跟著怪物移動。
 *   金幣：實體的 3D 金幣（金屬材質、吃場景光照），從怪物身上噴出、落地彈跳，再飛向左下角的餘額。
 *   光彈：依押注分四級（冰藍 → 青綠 → 紫 → 金），帶拖尾與火花；魔杖尖端與命中點各有一盞會閃的點光源。
 *   擴散彈：造型刻意跟一般光彈（一道細長的流光）不同 —— 一顆有體積的電漿球（球體網格）拖著電漿尾跡飛過去，一路照亮地板與怪物、
 *           不時往地面放電；集氣時火花往杖尖匯聚，命中後分岔的閃電劈向四周與被波及的怪物，中電的怪物全身觸電、電流貼著地面竄。
 *   電漿球 / 帶子 / 閃電：擴散彈用的三樣東西（球體網格、每幀重寫的帶狀網格、碎形折線），其他表演也可以用 fx.arc、fx.electrify。 */
(function () {
  'use strict';
  var SG = window.SG, CFG = SG.CFG;
  var fx = SG.fx = {};
  var rnd = Math.random, TAU = Math.PI * 2;

  /* 光彈四級的顏色（線性 HDR） */
  var TIER = fx.TIER = [[0.55, 0.85, 1.7], [0.35, 1.5, 1.15], [1.35, 0.55, 1.9], [2.1, 1.4, 0.45]];
  var ARC = fx.ARC = [1.15, 0.5, 2.5], ARCW = [2.3, 2.0, 2.8];     // 擴散彈：電光紫、接近白的亮核
  // 形狀代號
  var GLOW = 0, SPARK = 1, RING = 2, STAR = 3, SMOKE = 4, FLAME = 5, WAVE = 6, HALO = 7, CHIP = 8;
  fx.S = { GLOW: GLOW, SPARK: SPARK, RING: RING, STAR: STAR, SMOKE: SMOKE, FLAME: FLAME, WAVE: WAVE, CHIP: CHIP };

  /* ====================================================================
   * 粒子
   * 每顆 24 個浮點數：位置 3、速度 3、年齡、壽命、起始大小、結束大小、顏色 3、不透明度（0 = 加色）、
   *                  形狀、重力、阻力、旋轉、轉速、拉長、平貼地面、淡入時間比例、亮度曲線次方、保留
   * ==================================================================== */
  var MAX = 7000, ST = 24, P = new Float32Array(MAX * ST), count = 0;
  var mesh, geo, aP, aC, aV, aS, mat;

  /* 發射一顆粒子。grav 正值往下掉、負值往上飄；stretch > 0 會沿速度方向拉長；alpha > 0 是煙塵（會遮住後面） */
  function emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, shape, grav, drag, stretch, alpha, flat, rot, rotV, fadeIn, pow) {
    if (count >= MAX) return;
    var i = count++ * ST;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = vx; P[i + 4] = vy; P[i + 5] = vz;
    P[i + 6] = 0; P[i + 7] = life; P[i + 8] = s0; P[i + 9] = s1; P[i + 10] = r; P[i + 11] = g; P[i + 12] = b;
    P[i + 13] = alpha || 0; P[i + 14] = shape || 0; P[i + 15] = grav || 0; P[i + 16] = drag || 0;
    P[i + 17] = rot === undefined ? rnd() * TAU : rot; P[i + 18] = rotV || 0; P[i + 19] = stretch || 0; P[i + 20] = flat ? 1 : 0;
    P[i + 21] = fadeIn === undefined ? 0.08 : fadeIn; P[i + 22] = pow || 1.5;
  }
  fx.emit = emit;

  function initParticles(scene) {
    var base = new THREE.PlaneGeometry(1, 1);
    geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(base.index); geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
    var N = MAX + 256;                                   // 多留一些給每幀直接畫的光彈、杖尖光暈
    aP = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); aP.setUsage(THREE.DynamicDrawUsage);
    aC = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); aC.setUsage(THREE.DynamicDrawUsage);
    aV = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); aV.setUsage(THREE.DynamicDrawUsage);
    aS = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); aS.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iP', aP); geo.setAttribute('iC', aC); geo.setAttribute('iV', aV); geo.setAttribute('iS', aS);
    geo.instanceCount = 0;
    mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,   // 平貼地面的那種是朝下的面
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tNoise: { value: SG.assets.tex.noise }, uTime: { value: 0 }, uPx: { value: 0.001 }, uAA: { value: 0 } },
      vertexShader: `
uniform float uPx;   // 一個像素在 1 公尺遠的地方有多寬
uniform float uAA;   // 1 = 手機：解析度低又沒有多重取樣，比一個像素還細的粒子會變成一格一格的方塊，要畫寬一點、淡一點（總光量不變）；0 = 照原尺寸畫
attribute vec4 iP;   // xyz, 大小
attribute vec4 iC;   // rgb, 不透明度（0 = 加色）
attribute vec4 iV;   // 速度 xyz, 拉長係數
attribute vec4 iS;   // 形狀, 旋轉, 平貼地面, 年齡比例
varying vec2 vUv; varying vec4 vC; varying vec4 vS;
void main(){
  vUv = uv; vC = iC; vS = vec4(iS.x, iS.y, iS.w, 0.0);
  if (iS.z > 0.5){
    float c = cos(iS.y), s = sin(iS.y);
    vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iP.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(iP.xyz + vec3(q.x, 0.0, q.y), 1.0);
  } else {
    vec4 mv = viewMatrix * vec4(iP.xyz, 1.0);
    vec3 vv = (viewMatrix * vec4(iV.xyz, 0.0)).xyz;
    float L = length(vv.xy), sx = iP.w, sy = iP.w;
    vec2 ax;
    if (iV.w > 0.0 && L > 1e-4){ ax = vv.xy / L; sx += L * iV.w; }
    else ax = vec2(cos(iS.y), sin(iS.y));
    vec2 ay = vec2(-ax.y, ax.x);
    if (uAA > 0.5 && sy > 0.0){
      float px = uPx * max(-mv.z, 0.05), wm = px * 2.5, w0 = sx * sy;      // 短邊至少 2.5 個像素
      sx = max(sx, wm); sy = max(sy, wm);
      float k = w0 / (sx * sy);
      if (vC.a > 0.0) vC.a *= k; else vC.rgb *= k;
      vS.w = px / sy;                                                      // 一個像素佔粒子多寬：細芯、星芒的線不能比它還細
    }
    mv.xy += ax * position.x * sx + ay * position.y * sy;
    gl_Position = projectionMatrix * mv;
  }
}`,
      fragmentShader: `
uniform sampler2D tNoise; uniform float uTime;
varying vec2 vUv; varying vec4 vC; varying vec4 vS;
void main(){
  vec2 q = vUv - 0.5;
  float r = length(q) * 2.0, sh = vS.x, a = 0.0;
  vec3 lit = vec3(1.0);
  float pg = 0.62 / max(vS.w * vS.w, 1e-6), pl = 1.4 / max(vS.w, 1e-6);     // 高斯亮核、星芒線條最多可以多銳利（電腦上 vS.w = 0，等於不限制）
  if (sh < 0.5){                                   // 光暈：高斯衰減 + 小小的亮核
    float gk = min(42.0, pg);
    a = max(exp(-r * r * 4.5) - 0.011, 0.0) + exp(-r * r * gk) * 0.7 * (gk / 42.0);
  } else if (sh < 1.5){                            // 火花：沿長邊拉成一道流光
    float d = abs(q.y) * 2.0, e = abs(q.x) * 2.0;
    a = smoothstep(1.0, 0.0, d) * smoothstep(1.0, 0.15, e); a *= a * 1.6;
  } else if (sh < 2.5){                            // 光環
    a = smoothstep(0.13, 0.0, abs(r - 0.82)) + smoothstep(0.82, 0.2, r) * 0.08 * step(r, 0.82);
  } else if (sh < 3.5){                            // 四芒星
    float sk = min(42.0, pl), ck = min(20.0, pg);
    float cx = exp(-abs(q.y) * sk) * smoothstep(0.5, 0.0, abs(q.x));
    float cy = exp(-abs(q.x) * sk) * smoothstep(0.5, 0.0, abs(q.y));
    a = exp(-r * r * ck) * (ck / 20.0) + (cx + cy) * 0.9 * (sk / 42.0);
  } else if (sh < 4.5){                            // 煙塵：被雜訊啃過的軟圓
    float n = texture2D(tNoise, q * 0.42 + vec2(vS.y * 0.37, vS.y * 0.11)).r * 0.65 + texture2D(tNoise, q * 1.1 - vS.y * 0.2).g * 0.35;
    a = smoothstep(1.0, 0.25, r) * smoothstep(0.22, 0.72, n + (1.0 - r) * 0.42);
  } else if (sh < 5.5){                            // 火團：雜訊翻滾，中心白熱
    float n = texture2D(tNoise, q * 0.5 + vec2(vS.y * 0.31, vS.y * 0.17 - uTime * 0.35)).r * 0.6 + texture2D(tNoise, q * 1.3 + vec2(-vS.y * 0.2, -uTime * 0.6)).g * 0.4;
    float body = smoothstep(1.0, 0.1, r) * smoothstep(0.3, 0.78, n + (1.0 - r) * 0.55);
    a = body * (0.55 + 1.2 * smoothstep(0.6, 0.0, r));
  } else if (sh > 7.5){                            // 碎塊：五刀隨機切出來的塊，邊緣被雜訊啃過、表面有纖維、有一側帶皮（顏色較深），朝上的亮、朝下的暗，邊飛邊翻面。代號 = CHIP + 0～63 / 64，決定這一塊長什麼樣子
    float sd = floor((sh - 8.0) * 64.0 + 0.5) / 64.0, n = texture2D(tNoise, q * vec2(0.25, 0.9) + vec2(sd * 3.7, sd * 9.1)).r, up = dot(q, normalize(dFdy(vUv) + 1e-6));
    q.y /= 0.45 + 0.55 * abs(sin(vS.y * 0.9 + sd * 40.0));
    float d = 0.97 - length(q) * 2.0, skin = 0.0;
    for (int i = 0; i < 5; i++){
      vec2 h = fract(sin(float(i) * vec2(12.9, 4.1) + sd * vec2(78.2, 39.4)) * 437.5);
      float t = (float(i) + 0.8 * h.x) * 1.2566, e = 0.34 + 0.4 * h.y - dot(q, vec2(cos(t), sin(t))) * 2.0;
      if (i == 0) skin = e;
      d = min(d, e);
    }
    d += (n - 0.5) * 0.4;
    a = smoothstep(0.0, max(fwidth(d) * 1.5, 0.06), d);
    lit = mix(vec3(0.5, 0.26, 0.6), vec3(1.0), smoothstep(0.08, 0.2, skin)) * (0.35 + 0.9 * n + 0.9 * up);
  } else if (sh > 6.5){                            // 怪物身上的光暈：由內往外的漸層，中間兩個轉折點各隻不同（kit.halo），整數 = 半徑 ×100、小數 = 亮度
    vec2 k1 = vec2(floor(vS.y) * 0.01, fract(vS.y)), k2 = vec2(floor(vS.z) * 0.01, fract(vS.z));
    a = r < k1.x ? mix(1.0, k1.y, r / k1.x) : r < k2.x ? mix(k1.y, k2.y, (r - k1.x) / (k2.x - k1.x)) : k2.y * max(1.0 - (r - k2.x) / (1.0 - k2.x), 0.0);
  } else {                                         // 衝擊波：外緣銳利、往內拖著一圈漸淡的波紋
    float edge = smoothstep(1.0, 0.965, r) * smoothstep(0.86, 0.965, r);
    float n = texture2D(tNoise, vec2(atan(q.y, q.x) * 0.32, r * 0.5 + vS.y)).r;
    a = edge * (0.5 + 0.9 * n) + smoothstep(0.45, 0.95, r) * step(r, 0.965) * 0.10 * n;
  }
  if (vC.a > 0.0){ float al = clamp(a * vC.a, 0.0, 1.0); gl_FragColor = vec4(vC.rgb * lit * al, al); }
  else gl_FragColor = vec4(vC.rgb * a, 0.0);
}`
    });
    mat.userData.onePass = true;                         // 一顆粒子只看得到一面；平貼地面的由 build 排在最前面
    mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 20;
    scene.add(mesh);
  }

  var wN = 0;
  /* 直接寫一顆到這一幀的繪製緩衝（光彈、杖尖光暈這類每幀重畫的東西） */
  function draw(x, y, z, size, r, g, b, alpha, shape, rot, vx, vy, vz, stretch, flat, k) {
    var i = wN++ * 4, p = aP.array, c = aC.array, v = aV.array, s = aS.array;
    p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = size;
    c[i] = r; c[i + 1] = g; c[i + 2] = b; c[i + 3] = alpha || 0;
    v[i] = vx || 0; v[i + 1] = vy || 0; v[i + 2] = vz || 0; v[i + 3] = stretch || 0;
    s[i] = shape || 0; s[i + 1] = rot || 0; s[i + 2] = flat ? 1 : 0; s[i + 3] = k || 0;
  }

  /* 粒子 → 繪製緩衝。flat：這一輪只寫平貼地面的（先畫，其他粒子疊在上面）或只寫其他的 */
  function particles(flat) {
    for (var n = 0; n < count; n++) {
      var q = n * ST;
      if ((P[q + 20] > 0.5) !== flat) continue;
      var k = P[q + 6] / P[q + 7];
      var fi = P[q + 21], fade = (fi > 0 ? Math.min(1, k / fi) : 1) * Math.pow(1 - k, P[q + 22]);
      var e = 1 - (1 - k) * (1 - k), size = P[q + 8] + (P[q + 9] - P[q + 8]) * e;
      var al = P[q + 13];
      if (al > 0) draw(P[q], P[q + 1], P[q + 2], size, P[q + 10], P[q + 11], P[q + 12], al * fade, P[q + 14], P[q + 17], P[q + 3], P[q + 4], P[q + 5], P[q + 19], P[q + 20], k);   // 不透明的也可以拉長（噴出來的血珠）
      else draw(P[q], P[q + 1], P[q + 2], size, P[q + 10] * fade, P[q + 11] * fade, P[q + 12] * fade, 0, P[q + 14], P[q + 17], P[q + 3], P[q + 4], P[q + 5], P[q + 19], P[q + 20], k);
    }
  }

  /* 怪物身上的光暈（燈火、眼睛、妖精的微光；kit.halo）：跟粒子一起畫，不必每個光暈各畫一次 */
  var HX = new THREE.Vector3(), HY = new THREE.Vector3();
  function halos(cam) {
    var G = SG.game, right = VA, up = VB, e;
    if (!G || !G.monsters) return;
    for (var i = 0; i < G.monsters.length; i++) {
      var m = G.monsters[i], L = m.active && m.inst && m.inst.halos;
      if (!L || !m.inst.group.visible) continue;
      for (var j = 0; j < L.length; j++) {
        var h = L[j], c = h.material.color, k = h.material.opacity;
        if (!h.visible || k <= 0 || wN >= MAX + 255) continue;
        h.updateWorldMatrix(true, false); e = h.matrixWorld.elements;
        var sx = HX.setFromMatrixColumn(h.matrixWorld, 0).length(), sy = HY.setFromMatrixColumn(h.matrixWorld, 1).length(), a = h.material.rotation;
        // 橢圓的光暈：借用粒子「沿速度拉長」的算法，速度取鏡頭平面上轉了 a 的方向
        right.setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(Math.cos(a)).addScaledVector(up.setFromMatrixColumn(cam.matrixWorld, 1), Math.sin(a));
        draw(e[12], e[13], e[14], sy, c.r * k, c.g * k, c.b * k, 0, HALO, h.fall[0], right.x, right.y, right.z, sx - sy, 0, h.fall[1]);
      }
    }
  }

  /* 送進顯示卡：只送這一幀用到的前 n 筆，沒有就不送（整塊送的話，場上沒幾顆粒子也要每幀搬 460 KB） */
  function send(n) {
    for (var i = 1; i < arguments.length && n > 0; i++) { var a = arguments[i]; a.updateRange.count = Math.min(n * a.itemSize, a.array.length); a.needsUpdate = true; }
  }

  function stepParticles(dt) {
    for (var n = 0; n < count; n++) {
      var i = n * ST;
      var age = P[i + 6] += dt;
      if (age >= P[i + 7]) {                        // 壽終：把最後一顆搬過來補位
        count--;
        if (n < count) P.copyWithin(i, count * ST, count * ST + ST);
        n--; continue;
      }
      var dr = P[i + 16];
      if (dr) { var f = Math.exp(-dr * dt); P[i + 3] *= f; P[i + 4] *= f; P[i + 5] *= f; }
      P[i + 4] -= P[i + 15] * dt;
      P[i] += P[i + 3] * dt; P[i + 1] += P[i + 4] * dt; P[i + 2] += P[i + 5] * dt;
      P[i + 17] += P[i + 18] * dt;
      // 落地的火花彈一下；碎塊每彈一次就少轉一點，最後停在地上
      var chip = P[i + 14] >= CHIP, lo = chip ? 0.3 * P[i + 9] : 0.03;
      if (P[i + 1] < lo && P[i + 4] < 0 && P[i + 15] > 0 && !P[i + 20]) { P[i + 1] = lo; P[i + 4] *= -0.35; P[i + 3] *= 0.6; P[i + 5] *= 0.6; if (chip) P[i + 18] *= 0.4; }
    }
  }

  /* ====================================================================
   * 光束（能量束 0、鎖鏈 1、閃電 2、魔藤 3）
   * ==================================================================== */
  var BMAX = 48, beams = [], bGeo, bA, bB, bC, bK, bE, bMat, bMesh;
  var VA = new THREE.Vector3(), VB = new THREE.Vector3();
  function initBeams(scene) {
    var base = new THREE.PlaneGeometry(1, 1, 48, 1);
    bGeo = new THREE.InstancedBufferGeometry();
    bGeo.setIndex(base.index); bGeo.setAttribute('position', base.attributes.position);
    bA = new THREE.InstancedBufferAttribute(new Float32Array(BMAX * 4), 4); bA.setUsage(THREE.DynamicDrawUsage);
    bB = new THREE.InstancedBufferAttribute(new Float32Array(BMAX * 4), 4); bB.setUsage(THREE.DynamicDrawUsage);
    bC = new THREE.InstancedBufferAttribute(new Float32Array(BMAX * 4), 4); bC.setUsage(THREE.DynamicDrawUsage);
    bK = new THREE.InstancedBufferAttribute(new Float32Array(BMAX * 4), 4); bK.setUsage(THREE.DynamicDrawUsage);
    bE = new THREE.InstancedBufferAttribute(new Float32Array(BMAX * 4), 4); bE.setUsage(THREE.DynamicDrawUsage);
    bGeo.setAttribute('iA', bA); bGeo.setAttribute('iB', bB); bGeo.setAttribute('iC', bC); bGeo.setAttribute('iK', bK); bGeo.setAttribute('iE', bE);
    bGeo.instanceCount = 0;
    bMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { tNoise: { value: SG.assets.tex.noise }, uTime: { value: 0 } },
      vertexShader: `
attribute vec4 iA;   // 起點 xyz, 寬度
attribute vec4 iB;   // 終點 xyz, 種子
attribute vec4 iC;   // rgb, 亮度
attribute vec4 iK;   // 種類, 擺動幅度, 下垂, 長到哪裡（0..1，光束從起點伸出去的進度）
attribute vec4 iE;   // 鎖鏈用：能量流的強度, 能量流的相位, 鍊環捲動的距離, 跑馬燈的強度
uniform float uTime;
varying vec2 vUv; varying vec4 vC; varying vec3 vK; varying vec2 vG; varying vec4 vE;
void main(){
  float t = (position.x + 0.5) * iK.w;
  vec3 dir = iB.xyz - iA.xyz; float len = length(dir);
  vec3 p = iA.xyz + dir * t;
  float envl = sin(clamp(t, 0.0, 1.0) * 3.14159);
  vec3 side = normalize(cross(dir, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  if (iK.x > 2.5){
    // 魔藤：貼著地面蛇行（波長固定，所以越長的藤彎越多次）、一拱一拱地竄出地面，最後一小段才揚起來纏上目標
    float s = t * len, ph = iB.w * 37.0, wr = uTime * 1.7;
    p.y = iA.y + (iB.y - iA.y) * pow(t, 5.0);
    p += side * (sin(s * 0.8 + ph + wr) * 0.7 + sin(s * 2.1 - ph * 1.7 - wr * 0.6) * 0.3) * iK.y * envl;
    p.y += abs(sin(s * 1.15 + ph * 0.6)) * iK.y * 0.45 * envl;
  } else {
    float spd = iK.x > 1.5 ? floor(uTime * 24.0) * 7.31 : uTime * 2.2;
    float ph = iB.w * 37.0 + spd;
    p += (side * (sin(t * 19.0 + ph) + 0.5 * sin(t * 43.0 + ph * 1.7)) + vec3(0.0, 1.0, 0.0) * (sin(t * 13.0 + ph * 1.3) + 0.5 * sin(t * 37.0 - ph))) * iK.y * envl;
    p.y -= iK.z * envl;
  }
  vG = vec2(iK.w, len);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec3 dv = normalize((viewMatrix * vec4(dir, 0.0)).xyz);
  vec3 sd = normalize(cross(dv, mv.xyz));
  mv.xyz += sd * position.y * iA.w;
  gl_Position = projectionMatrix * mv;
  vUv = vec2(t * len, position.y + 0.5); vC = iC; vK = vec3(iK.x, iB.w, t); vE = iE;
}`,
      fragmentShader: `
uniform sampler2D tNoise; uniform float uTime;
varying vec2 vUv; varying vec4 vC; varying vec3 vK; varying vec2 vG; varying vec4 vE;
void main(){
  float v = abs(vUv.y - 0.5) * 2.0, a;
  if (vK.x < 0.5){                                 // 能量束：亮核 + 沿長度流動的雜訊
    float n = texture2D(tNoise, vec2(vUv.x * 0.22 - uTime * 1.4, vUv.y * 0.3 + vK.y)).r;
    a = exp(-v * v * 9.0) * (0.45 + 0.9 * n) + exp(-v * v * 90.0) * 1.2;
  } else if (vK.x < 1.5){                          // 鎖鏈：一節節交錯的鍊環
    // 鍊環的座標 su：以「鎖鏈的前端」為準（甩出去的時候鍊環跟著鉤頭一起飛，不是憑空長出來），再加上捲動的距離 vE.z ——
    // 鎖鏈的兩端不動、長度不變，但鍊環一節一節往起點捲回去，像絞盤在收鍊
    float su = vUv.x - vG.x * vG.y + vE.z;
    float u = su / 0.16, l = fract(u), odd = mod(floor(u), 2.0);
    vec2 q = vec2((l - 0.5) * 1.5, (vUv.y - 0.5) * (odd > 0.5 ? 5.0 : 2.4));
    float ring = smoothstep(0.16, 0.0, abs(length(q) - 0.52));
    // 跑馬燈：每 8 節有一段特別亮，跟著鍊環一起捲（遠處看不清單一鍊環時，靠這個看出鎖鏈在往回拉）
    // 亮段之間的鍊環同時壓暗，明暗對比才夠（整條都很亮的話看不出在動）
    float mk = min(vE.w, 1.0), mq = vE.w * pow(0.5 + 0.5 * sin(su * 4.9087), 3.0);
    a = ring * (1.3 * (1.0 - 0.8 * mk) + mq * 2.3) + exp(-v * v * 14.0) * 0.22 * (1.0 - 0.8 * mk) + exp(-v * v * 5.0) * mq * 0.55;
    // 被抽走的能量：一團團光沿著鎖鏈往起點流（vE.x = 強度，vE.y = 相位，由程式累加，所以流速可以中途改變）
    float fl = pow(0.5 + 0.5 * sin(vUv.x * 2.6 + vE.y + vK.y * 20.0), 6.0);
    a += vE.x * fl * (ring * 2.4 + exp(-v * v * 6.0) * 1.1);
    // 還在射出去的時候，前端特別亮（像甩出去的鉤頭）
    if (vG.x < 0.999) a += exp(-max(vG.x - vK.z, 0.0) * vG.y * 2.6) * exp(-v * v * 3.5) * 3.0;
  } else if (vK.x < 2.5){                          // 閃電：極細的亮線 + 淡淡的輝光
    a = exp(-v * v * 160.0) * 2.2 + exp(-v * v * 10.0) * 0.3;
  } else {                                         // 魔藤：兩股互相纏繞的發光藤、兩側交錯的尖刺、外圍一圈光暈
    float y = (vUv.y - 0.5) * 2.0, u = vUv.x;
    float n = texture2D(tNoise, vec2(u * 0.09 + vK.y, 0.37)).r;
    float w = sin(u * 4.6 + vK.y * 40.0) * 0.17, th = 0.085 + 0.055 * n;
    float core = max(smoothstep(th, th * 0.3, abs(y - w)), smoothstep(th * 0.8, th * 0.25, abs(y + w)) * 0.8);
    float k = u * 2.4 + vK.y * 7.0, f = fract(k), sg = mod(floor(k), 2.0) < 0.5 ? 1.0 : -1.0;
    float hh = (y * sg - 0.1) / 0.46, wd = (1.0 - hh) * 0.14;
    float thorn = hh > 0.0 && hh < 1.0 ? smoothstep(wd, wd * 0.3, abs(f - 0.3 - hh * 0.28)) : 0.0;
    float halo = exp(-y * y * 3.2) * 0.4;
    // 光點沿著藤往根部（起點）流：被吸走的生命
    float pulse = pow(0.5 + 0.5 * sin(u * 1.7 + uTime * 9.0 + vK.y * 20.0), 10.0) * exp(-y * y * 9.0) * 1.3;
    // 還在往前竄的時候，藤的前端特別亮
    float head = vG.x < 0.999 ? exp(-max(vG.x - vK.z, 0.0) * vG.y * 2.2) * exp(-y * y * 5.0) * 2.2 : 0.0;
    a = (core * (0.75 + 0.5 * n) + thorn * 0.6 + halo + pulse + head) * smoothstep(1.0, 0.7, v);
  }
  a *= smoothstep(0.0, 0.04, vK.z) ;
  gl_FragColor = vec4(vC.rgb * vC.a * a, 1.0);
}`
    });
    bMesh = new THREE.Mesh(bGeo, bMat);
    bMesh.frustumCulled = false; bMesh.renderOrder = 21;
    scene.add(bMesh);
  }
  /* 光束：o = { a, b（THREE.Vector3 或回傳 Vector3 的函式，可跟著怪物動）, color:[r,g,b], width, life, type, wob（擺動）, sag（下垂）, grow（伸出去花的秒數）, bright,
   *            flow（鎖鏈上往起點流的能量強度）, flowSpeed（流速）, scroll（鍊環往起點捲動的速度，公尺/秒）, marq（跑馬燈亮段的強度） }
   * 回傳光束物件，裡面的 width / wob / sag / bright / flow / flowSpeed / scroll / marq 可以每幀直接改（表演用：拉緊、發亮、收鍊）；設 beam.life = 0 可以提前收掉
   * scroll 不要超過 3.5 左右：鍊環的花紋每 0.32 公尺重複一次，一幀捲超過半個週期看起來會變成倒著轉（30 FPS 時 3.5 m/s ≈ 1/3 週期） */
  fx.beam = function (o) {
    var b = { a: o.a, b: o.b, color: o.color || [1, 1, 1], width: o.width || 0.2, life: o.life || 0.5, age: 0, type: o.type || 0,
      wob: o.wob || 0, sag: o.sag || 0, grow: o.grow || 0, bright: o.bright === undefined ? 1 : o.bright, seed: rnd(), fade: o.fade || 0.15,
      flow: o.flow || 0, flowSpeed: o.flowSpeed || 8, flowPh: 0, scroll: o.scroll || 0, scrollPh: 0, marq: o.marq || 0 };
    if (beams.length >= BMAX) beams.shift();
    beams.push(b);
    return b;
  };
  function pt(p, out) { return typeof p === 'function' ? p(out) : out.copy(p); }

  /* ====================================================================
   * 電漿球：真正的球體網格（不是面向鏡頭的圓片）
   * 輪廓亮、中間透（菲涅耳），表面有流動的電漿絲，背風面被拖成水滴狀，外形還會翻騰 ——
   * 球飛遠了會照透視縮小、明暗跟著視角變，看得出是一顆有體積的東西，不是貼在畫面上的圖示。
   * ==================================================================== */
  var OMAX = 12, oGeo, oA, oB, oC, oMat, oMesh, oN = 0;
  function initOrbs(scene) {
    var base = new THREE.SphereGeometry(1, 28, 18);
    oGeo = new THREE.InstancedBufferGeometry();
    oGeo.setIndex(base.index); oGeo.setAttribute('position', base.attributes.position);
    oA = new THREE.InstancedBufferAttribute(new Float32Array(OMAX * 4), 4); oA.setUsage(THREE.DynamicDrawUsage);
    oB = new THREE.InstancedBufferAttribute(new Float32Array(OMAX * 4), 4); oB.setUsage(THREE.DynamicDrawUsage);
    oC = new THREE.InstancedBufferAttribute(new Float32Array(OMAX * 4), 4); oC.setUsage(THREE.DynamicDrawUsage);
    oGeo.setAttribute('iA', oA); oGeo.setAttribute('iB', oB); oGeo.setAttribute('iC', oC);
    oGeo.instanceCount = 0;
    oMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      uniforms: { tNoise: { value: SG.assets.tex.noise }, uTime: { value: 0 }, uC1: { value: new THREE.Vector3(ARC[0], ARC[1], ARC[2]) }, uC2: { value: new THREE.Vector3(ARCW[0], ARCW[1], ARCW[2]) } },
      vertexShader: `
attribute vec4 iA;   // 球心 xyz, 半徑
attribute vec4 iB;   // 飛行方向 xyz（單位向量）, 背風面拉長的比例
attribute vec4 iC;   // 種子, 亮度, 中心白熱的程度
uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec3 vK;
void main(){
  vec3 n = normalize(position);
  float ph = iC.x * 40.0;
  // 表面翻騰：兩個頻率的起伏，輪廓不會是一個完美的圓
  float w = sin(dot(n, vec3(5.1, 3.7, 4.3)) + uTime * 11.0 + ph) * 0.55 + sin(dot(n, vec3(-7.3, 9.1, 2.9)) - uTime * 17.0 + ph * 1.7) * 0.45;
  vec3 p = n * (1.0 + 0.03 * w);
  float a = dot(n, iB.xyz);
  p += iB.xyz * a * (a < 0.0 ? iB.w : iB.w * 0.16);
  vec3 wp = iA.xyz + p * iA.w;
  vN = n; vV = cameraPosition - wp; vK = iC.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`,
      fragmentShader: `
uniform sampler2D tNoise; uniform float uTime; uniform vec3 uC1; uniform vec3 uC2;
varying vec3 vN; varying vec3 vV; varying vec3 vK;
void main(){
  vec3 n = normalize(vN), v = normalize(vV);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float q = 1.0 - ndv * ndv;                       // 畫面上離球心多遠（的平方）：0 = 正對鏡頭的球心 → 1 = 輪廓
  float t = uTime, s = vK.x * 7.3;
  // 電漿絲：兩層雜訊沿球面往不同方向流，各取等高線（細細的亮線），像電漿球裡亂竄的電流。
  // 外層貼著球面；內層取在球面「往裡面」一點的位置（視差）—— 球一移動兩層就錯開，看得出球有厚度，不是一張貼圖
  vec3 d = normalize(n - v * 0.55);
  float n1 = texture2D(tNoise, n.xy * 0.33 + n.z * 0.21 + vec2(t * 0.27 + s, -t * 0.19)).r;
  float n2 = texture2D(tNoise, d.zy * 0.47 - d.x * 0.23 + vec2(-t * 0.33, t * 0.24 + s)).g;
  float f1 = smoothstep(0.05, 0.0, abs(n1 - 0.5)), f2 = smoothstep(0.04, 0.0, abs(n2 - 0.5));
  // 亮度的層次（這裡是線性值，色調映射之後 0.45 就已經接近白了，所以球身要壓到 0.1～0.3）：
  // 正中央一小顆白熱的核 → 往外很快暗下來，球身只剩一層薄薄的紫（加色混合，暗的地方看得到後面的場景 = 半透明）
  // → 最外緣稍微亮起來一圈，勾出球的輪廓。整顆不是一片死白，但看得出是一顆球
  float core = exp(-q * 16.0), mid = exp(-q * 3.6), rim = pow(1.0 - ndv, 4.0);
  float fil = f1 * (0.3 + 0.7 * ndv) * 0.075 + f2 * mid * 0.3;   // 外層淡淡一層；內層越靠近核越亮（電流是從核竄出來的）
  vec3 c = uC2 * (core * 2.6 * vK.z + fil * 0.5) + uC1 * (0.016 + mid * 0.3 + rim * 0.26 + fil);
  gl_FragColor = vec4(c * vK.y, 1.0);
}`
    });
    oMesh = new THREE.Mesh(oGeo, oMat);
    oMesh.frustumCulled = false; oMesh.renderOrder = 19;
    scene.add(oMesh);
  }
  /* 這一幀畫一顆電漿球：r = 半徑，(dx, dy, dz) = 飛行方向，tail = 背風面拉長的比例，power = 亮度，heat = 中心白熱的程度 */
  function orb(x, y, z, r, dx, dy, dz, tail, seed, power, heat) {
    if (oN >= OMAX) return;
    var i = oN++ * 4;
    oA.array[i] = x; oA.array[i + 1] = y; oA.array[i + 2] = z; oA.array[i + 3] = r;
    oB.array[i] = dx; oB.array[i + 1] = dy; oB.array[i + 2] = dz; oB.array[i + 3] = tail;
    oC.array[i] = seed; oC.array[i + 1] = power; oC.array[i + 2] = heat; oC.array[i + 3] = 0;
  }

  /* ====================================================================
   * 帶子：把一串世界座標的點接成面向鏡頭的帶狀網格（每幀重寫）。閃電與電漿球的尾跡都用它畫。
   * 跟上面的「光束」不同：光束的形狀是著色器裡用正弦波算的（平滑的波浪），這裡的點是程式一顆一顆算好的，
   * 所以可以是鋸齒狀的折線、可以分岔，也可以是光彈實際飛過的弧線。
   * ==================================================================== */
  var RN = 2400, rGeo, rPos, rTan, rPar, rCol, rIdx, rMat, rMesh, rv = 0, ri = 0;
  var SP = new Float32Array(40 * 3);
  function initRibbons(scene) {
    rGeo = new THREE.BufferGeometry();
    rPos = new THREE.BufferAttribute(new Float32Array(RN * 6), 3); rPos.setUsage(THREE.DynamicDrawUsage);
    rTan = new THREE.BufferAttribute(new Float32Array(RN * 6), 3); rTan.setUsage(THREE.DynamicDrawUsage);
    rPar = new THREE.BufferAttribute(new Float32Array(RN * 8), 4); rPar.setUsage(THREE.DynamicDrawUsage);
    rCol = new THREE.BufferAttribute(new Float32Array(RN * 8), 4); rCol.setUsage(THREE.DynamicDrawUsage);
    rIdx = new THREE.BufferAttribute(new Uint16Array(RN * 6), 1); rIdx.setUsage(THREE.DynamicDrawUsage);
    rGeo.setAttribute('position', rPos); rGeo.setAttribute('aT', rTan); rGeo.setAttribute('aK', rPar); rGeo.setAttribute('aC', rCol);
    rGeo.setIndex(rIdx); rGeo.setDrawRange(0, 0);
    rMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { tNoise: { value: SG.assets.tex.noise }, uTime: { value: 0 }, uPx: { value: 0.001 } },
      vertexShader: `
attribute vec3 aT;   // 這個點的切線方向
attribute vec4 aK;   // 哪一側（±1）, 半寬（公尺）, 沿著帶子的距離, 種類（0 閃電、1 尾跡）
attribute vec4 aC;   // rgb, 亮度
uniform float uPx;   // 一個像素在 1 公尺遠的地方有多寬
varying vec4 vC; varying vec3 vK; varying float vHead;
void main(){
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vec3 dv = (viewMatrix * vec4(aT, 0.0)).xyz;
  vec3 sd = cross(dv, mv.xyz); float sl = length(sd);
  sd = sl > 1e-6 ? sd / sl : vec3(1.0, 0.0, 0.0);
  float w = aK.y, k = 1.0;
  if (aK.w < 0.5){
    // 閃電再遠也至少畫 1.3 個像素寬（不然細線會斷斷續續地閃），亮度等比例降低，總光量不變
    float wm = uPx * -mv.z * 1.3;
    if (w < wm){ k = w / wm; w = wm; }
  }
  mv.xyz += sd * aK.x * w;
  gl_Position = projectionMatrix * mv;
  vC = vec4(aC.rgb, aC.a * k); vK = vec3(aK.x, aK.z, aK.w);
  vHead = aK.z / (aK.y * 1.7 + 1e-4);              // 尾跡用：離帶子的頭多遠（以半寬為單位）—— 頭埋在球裡，從球心往後才漸漸浮現
}`,
      fragmentShader: `
uniform sampler2D tNoise; uniform float uTime;
varying vec4 vC; varying vec3 vK; varying float vHead;
void main(){
  float v = abs(vK.x); vec3 c;
  if (vK.z < 0.5){                                 // 閃電：白熱的細芯 + 帶顏色的輝光
    float core = exp(-v * v * 70.0), glow = max(exp(-v * v * 7.0) - 0.0009, 0.0);
    c = vC.rgb * (glow * 0.5 + core * 1.1) + vec3(1.0, 0.96, 1.0) * core * 1.5;
  } else {                                         // 電漿尾跡：中間亮、兩側淡，沿長度有往後流的明暗
    float n = texture2D(tNoise, vec2(vK.y * 0.2 - uTime * 1.7, vK.x * 0.16 + 0.4)).r;
    float body = 1.0 - v * v; body *= body;
    c = vC.rgb * body * (0.2 + 1.9 * n * n) * smoothstep(0.0, 1.0, vHead);
  }
  gl_FragColor = vec4(c * vC.a, 1.0);
}`
    });
    rMesh = new THREE.Mesh(rGeo, rMat);
    rMesh.frustumCulled = false; rMesh.renderOrder = 22;
    scene.add(rMesh);
  }
  /* 畫一條帶子。pts = [x, y, z, …] 共 n 個點，整條平移 (ox, oy, oz)；半寬 w0 → w1、亮度 b0 → b1（頭 → 尾）；c = 顏色；type 0 閃電／1 尾跡；
   * cut = 只畫到第幾個點（可以有小數：最後一段畫一部分 —— 閃電往前竄的過程）；
   * (ex, ey, ez) = 終點要補的位移，按比例攤到每個點上（終點跟著怪物動，形狀不用重算也接得上）。低於地面的點會被壓在地面上 */
  function strip(pts, n, ox, oy, oz, w0, w1, c, b0, b1, type, cut, ex, ey, ez) {
    var m = Math.min(n - 1, Math.floor(cut)), fr = cut - m, cnt = m + 1 + (fr > 1e-3 && m < n - 1 ? 1 : 0), i, j, t;
    if (cnt < 2 || cnt > 40 || rv + cnt * 2 > RN * 2) return;
    var inv = 1 / (n - 1);
    for (i = 0; i < cnt; i++) {
      j = i * 3;
      if (i <= m) { t = i * inv; SP[j] = pts[j] + ox + ex * t; SP[j + 1] = pts[j + 1] + oy + ey * t; SP[j + 2] = pts[j + 2] + oz + ez * t; }
      else {
        var a3 = m * 3; t = (m + fr) * inv;
        SP[j] = pts[a3] + (pts[a3 + 3] - pts[a3]) * fr + ox + ex * t; SP[j + 1] = pts[a3 + 1] + (pts[a3 + 4] - pts[a3 + 1]) * fr + oy + ey * t; SP[j + 2] = pts[a3 + 2] + (pts[a3 + 5] - pts[a3 + 2]) * fr + oz + ez * t;
      }
      if (SP[j + 1] < 0.03) SP[j + 1] = 0.03;
    }
    var P = rPos.array, T = rTan.array, K = rPar.array, C = rCol.array, I = rIdx.array, u = 0, v0 = rv;
    for (i = 0; i < cnt; i++) {
      var a = (i > 0 ? i - 1 : 0) * 3, b = (i < cnt - 1 ? i + 1 : cnt - 1) * 3;
      j = i * 3;
      var tx = SP[b] - SP[a], ty = SP[b + 1] - SP[a + 1], tz = SP[b + 2] - SP[a + 2];
      if (i > 0) u += Math.hypot(SP[j] - SP[j - 3], SP[j + 1] - SP[j - 2], SP[j + 2] - SP[j - 1]);
      var s = i / (cnt - 1), w = w0 + (w1 - w0) * s, br = b0 + (b1 - b0) * s;
      for (var sd = -1; sd <= 1; sd += 2) {
        var q = rv * 3, q4 = rv * 4;
        P[q] = SP[j]; P[q + 1] = SP[j + 1]; P[q + 2] = SP[j + 2];
        T[q] = tx; T[q + 1] = ty; T[q + 2] = tz;
        K[q4] = sd; K[q4 + 1] = w; K[q4 + 2] = u; K[q4 + 3] = type;
        C[q4] = c[0]; C[q4 + 1] = c[1]; C[q4 + 2] = c[2]; C[q4 + 3] = br;
        rv++;
      }
      if (i < cnt - 1) { var o2 = v0 + i * 2; I[ri++] = o2; I[ri++] = o2 + 1; I[ri++] = o2 + 2; I[ri++] = o2 + 1; I[ri++] = o2 + 3; I[ri++] = o2 + 2; }
    }
  }

  /* ====================================================================
   * 閃電：碎形的折線 + 分岔
   * 真實的閃電是「大彎裡有小彎」的鋸齒，沿途岔出越來越細的分支，而且會沿著同一條路徑反覆放電（每一下形狀都稍微不同、忽明忽暗）。
   * 做法：兩端之間用中點位移法細分（每一層的位移減半），岔出去的分支也一樣算；每隔幾十毫秒重算一次形狀。點都在立體空間裡抖，
   * 所以有的往鏡頭這邊折、有的往後折，近的粗、遠的細。
   * ==================================================================== */
  var AMAX = 44, arcs = [], apool = [];
  /* 中點位移：out 的頭尾兩點已經填好，中間細分 lv 次 → 2^lv + 1 個點。flat = 貼地的電流，只在水平面上抖 */
  function jag(out, lv, amp, flat) {
    var n = (1 << lv) + 1, st, i, a = amp;
    for (st = n - 1; st > 1; st >>= 1, a *= 0.52) {
      for (i = 0; i + st < n; i += st) {
        var p = i * 3, q = (i + st) * 3, m = (i + (st >> 1)) * 3, k = a * (0.35 + 0.65 * rnd());
        dir3();
        out[m] = (out[p] + out[q]) * 0.5 + UX * k; out[m + 1] = (out[p + 1] + out[q + 1]) * 0.5 + (flat ? 0 : UY * k); out[m + 2] = (out[p + 2] + out[q + 2]) * 0.5 + UZ * k;
      }
    }
    return n;
  }
  /* 重算一次形狀（點都存成「相對於起點」，起點移動時整條跟著走） */
  function strike(A) {
    var dx = A.bx - A.ax, dy = A.by - A.ay, dz = A.bz - A.az, len = Math.hypot(dx, dy, dz) || 1e-3, p = A.p;
    var lv = len < 1.3 ? 3 : len < 4.5 ? 4 : 5, n = (1 << lv) + 1, e = (n - 1) * 3, i;
    p[0] = p[1] = p[2] = 0; p[e] = dx; p[e + 1] = dy; p[e + 2] = dz;
    A.n = jag(p, lv, len * A.rough, A.flat);
    A.gx = dx; A.gy = dy; A.gz = dz;
    for (i = 0; i < A.nbr; i++) {                       // 分岔：從主幹中段的某一點岔出去，方向偏離主幹 30～70 度，越岔越細
      var B = A.br[i], k = 1 + Math.floor((0.12 + 0.7 * rnd()) * (n - 2)), r = k * 3, L = Math.min(2.4, len * (0.14 + 0.24 * rnd()));
      dir3();
      var ux = dx / len * 0.6 + UX * 0.85, uy = A.flat ? 0 : dy / len * 0.6 + UY * 0.85, uz = dz / len * 0.6 + UZ * 0.85, ul = Math.hypot(ux, uy, uz) || 1;
      B.p[0] = p[r]; B.p[1] = p[r + 1]; B.p[2] = p[r + 2];
      B.p[24] = p[r] + ux / ul * L; B.p[25] = p[r + 1] + uy / ul * L; B.p[26] = p[r + 2] + uz / ul * L;
      jag(B.p, 3, L * 0.2, A.flat);
      B.at = k;
    }
  }
  /* 一道閃電。o = { a, b：兩端（{x, y, z}，或「寫進 out 並回傳」的函式 —— 可以跟著怪物、能量球動）, color, width（半寬，公尺）, life,
   *   grow（從 a 竄到 b 花的秒數；沒給 = 整條同時出現）, flash（竄到終點那一下多亮幾倍）, rough（鋸齒幅度佔長度的比例，預設 0.16）,
   *   branch（分岔幾條，最多 4）, restrike（隔幾秒換一次形狀，預設 0.05；0 = 不換）, taper（尾端收成尖的：沒有接到東西的電弧）,
   *   flat（貼著地面竄）, vel:[x, y, z]（兩端一起移動的速度）, bright, fade（最後這個比例的壽命用來淡出） }
   * 數量有上限，滿了就不放（回傳 null） */
  fx.arc = function (o) {
    if (arcs.length >= AMAX) return null;
    var A = apool.pop() || { p: new Float32Array(99), br: [{ p: new Float32Array(27), at: 0 }, { p: new Float32Array(27), at: 0 }, { p: new Float32Array(27), at: 0 }, { p: new Float32Array(27), at: 0 }] };
    A.af = typeof o.a === 'function' ? o.a : null; A.bf = typeof o.b === 'function' ? o.b : null;
    var a = A.af ? A.af(VA) : o.a; A.ax = a.x; A.ay = a.y; A.az = a.z;
    var b = A.bf ? A.bf(VB) : o.b; A.bx = b.x; A.by = b.y; A.bz = b.z;
    A.color = o.color || ARC; A.w = o.width || 0.12; A.life = o.life || 0.12; A.age = 0; A.grow = o.grow || 0; A.flash = o.flash || 0; A.fl = 0;
    A.rough = o.rough === undefined ? 0.16 : o.rough; A.nbr = Math.min(4, o.branch || 0); A.bright = o.bright === undefined ? 1 : o.bright;
    A.re = o.restrike === undefined ? 0.05 : o.restrike; A.next = A.re; A.flick = 1; A.taper = !!o.taper; A.flat = !!o.flat; A.fade = o.fade || 0.4;
    A.vx = o.vel ? o.vel[0] : 0; A.vy = o.vel ? o.vel[1] : 0; A.vz = o.vel ? o.vel[2] : 0; A.arrived = !(A.grow > 0);
    strike(A);
    arcs.push(A);
    return A;
  };
  function stepArcs(dt) {
    for (var i = arcs.length - 1; i >= 0; i--) {
      var A = arcs[i];
      A.age += dt;
      if (A.age >= A.life) { apool.push(A); arcs.splice(i, 1); continue; }
      if (A.vx || A.vy || A.vz) { A.ax += A.vx * dt; A.ay += A.vy * dt; A.az += A.vz * dt; A.bx += A.vx * dt; A.by += A.vy * dt; A.bz += A.vz * dt; }
      if (A.af) { A.af(VA); A.ax = VA.x; A.ay = VA.y; A.az = VA.z; }
      if (A.bf) { A.bf(VB); A.bx = VB.x; A.by = VB.y; A.bz = VB.z; }
      if (!A.arrived && A.age >= A.grow) { A.arrived = true; A.fl = 1; }
      A.fl *= Math.exp(-dt * 16);
      if (A.re > 0 && (A.next -= dt) <= 0) { strike(A); A.next = A.re * (0.6 + 0.8 * rnd()); A.flick = 0.55 + 0.45 * rnd(); }
    }
  }
  function buildArcs() {
    for (var i = 0; i < arcs.length; i++) {
      var A = arcs[i], kk = A.age / A.life, f = Math.min(1, (1 - kk) / A.fade) * A.flick * (1 + A.flash * A.fl) * A.bright;
      var g = A.grow > 0 ? Math.min(1, A.age / A.grow) : 1, cut = g * (A.n - 1), tip = A.taper || g < 1;
      var ex = A.bx - A.ax - A.gx, ey = A.by - A.ay - A.gy, ez = A.bz - A.az - A.gz;
      strip(A.p, A.n, A.ax, A.ay, A.az, A.w, tip ? A.w * 0.15 : A.w * 0.8, A.color, f, tip ? f * 0.5 : f, 0, cut, ex, ey, ez);
      for (var j = 0; j < A.nbr; j++) {
        var B = A.br[j];
        if (B.at > cut) continue;                        // 主幹還沒竄到這裡
        var t = B.at / (A.n - 1);
        strip(B.p, 9, A.ax + ex * t, A.ay + ey * t, A.az + ez * t, A.w * 0.6, 0, A.color, f * 0.7, f * 0.2, 0, 8, 0, 0, 0);
      }
    }
  }

  /* 觸電：電流在怪物身上亂竄 dur 秒 —— 牠的受擊球（身體各部位）表面之間不斷跳出小電弧，身體跟著一閃一閃地被電光打亮。
   * 特效是貼著牠的身形跑的，所以看得出牠的體積。k = 規模 */
  var shocks = [], ZAPC = [1.3, 1.1, 2.6], WARM = [1.0, 0.85, 0.6];
  function hitTint(m, c) {
    var ms = m.inst && m.inst.mats;
    if (ms) for (var i = 0; i < ms.length; i++) { var u = ms[i].userData.u; if (u) { u.uHit.value.x = c[0]; u.uHit.value.y = c[1]; u.uHit.value.z = c[2]; } }
  }
  fx.electrify = function (m, dur, k) {
    if (!m || !m.hw || !m.hw.length) return;
    hitTint(m, ZAPC);                                     // 受擊的閃光換成電光的顏色（怪物重新出場時 game.js 會還原）
    shocks.push({ m: m, id: m.id, t: dur, next: 0, k: k || 1 });
  };
  function surf(h, out) { dir3(); out.x = h[0] + UX * h[3] * 0.92; out.y = h[1] + UY * h[3] * 0.92; out.z = h[2] + UZ * h[3] * 0.92; return out; }
  var S1 = { x: 0, y: 0, z: 0 }, S2 = { x: 0, y: 0, z: 0 };
  function stepShocks(dt) {
    for (var i = shocks.length - 1; i >= 0; i--) {
      var s = shocks[i], m = s.m, live = m.active && m.id === s.id && m.hw.length;
      if (!live || (s.t -= dt) <= 0) {
        shocks.splice(i, 1);
        if (live && !shocks.some(function (o) { return o.m === m; })) hitTint(m, WARM);
        continue;
      }
      if ((s.next -= dt) > 0) continue;
      s.next = 0.03 + rnd() * 0.035;
      var hw = m.hw, n = rnd() < 0.55 ? 2 : 1;
      for (var j = 0; j < n; j++) {
        var h1 = hw[(rnd() * hw.length) | 0], h2 = hw[(rnd() * hw.length) | 0];
        fx.arc({ a: surf(h1, S1), b: surf(h2, S2), color: rnd() < 0.6 ? ARC : ARCW, width: 0.045 * s.k * (0.7 + 0.6 * rnd()), life: 0.06 + rnd() * 0.05,
          rough: 0.24, branch: rnd() < 0.35 ? 1 : 0, restrike: 0.03, bright: 1.25 });
      }
      m.hitT = Math.max(m.hitT, 0.3 + rnd() * 0.5);
    }
  }

  /* ====================================================================
   * 金幣
   * ==================================================================== */
  var CMAX = 260, coins = [], coinMesh, DM = new THREE.Object3D(), CT = new THREE.Vector3(), RAY = new THREE.Vector3();
  /* 一枚金幣 = 20 角的圓柱（80 面）。微凹的幣面、外圈的凸緣、磨圓的邊都不刻出來，由著色器照位置算法線，近看也是圓的。
   * vCo = 這一點在金幣上的位置（中心是原點、半徑 1，轉到鏡頭的方向） */
  var COIN_FACE = `
{
  float h = dot(vCo, normal);
  vec3 t = vCo - normal * h;              // 幣面上：從圓心往外；側邊上：從中線往上或往下
  float r = length(t), k = h > 0.5 ? 4.0 * r : mix(mix(-0.1 * r, -0.24, smoothstep(0.66, 0.78, r)), 0.85, smoothstep(0.82, 1.0, r));      // 法線往外斜多少
  geometryNormal = normal = normalize(normal * sqrt(1.0 - k * k) + t * (k / max(r, 1e-3)));
}
`;
  function coinFace(sh) {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCo = normalMatrix * (mat3(instanceMatrix) * position) / length(instanceMatrix[0].xyz);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCo;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + COIN_FACE);
  }
  function initCoins(scene) {
    var g, m = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.0, 0.74, 0.28), metalness: 1.0, roughness: 0.28, emissive: new THREE.Color(0.30, 0.17, 0.03), envMapIntensity: 2.2 });
    if (SG.qs.get('low') === '0') {       // 比較用（跟怪物同一個參數，見 sdf.js）：原本整枚車削出來的金幣，504 面
      var pr = [[0, 0.10], [0.70, 0.10], [0.78, 0.16], [0.94, 0.16], [1.0, 0.08], [1.0, -0.08], [0.94, -0.16], [0.78, -0.16], [0.70, -0.10], [0, -0.10]];
      g = new THREE.LatheGeometry(pr.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 28);
    } else { g = new THREE.CylinderGeometry(1.008, 1.008, 0.3, 20); m.onBeforeCompile = coinFace; }      // 躺平，軸是 y
    coinMesh = new THREE.InstancedMesh(g, m, CMAX);
    coinMesh.count = 0; coinMesh.frustumCulled = false; coinMesh.castShadow = false;
    scene.add(coinMesh);
    initSpill(scene, g, m);
  }
  /* 從 (x,y,z) 噴出 n 枚金幣，總值 win；金幣飛到餘額時才把數字加上去。
   * win = 0（表演途中噴的，錢還沒入帳）：不飛向餘額，掉在地上、停一下就縮小不見。
   * o（可省略）：{ sp 水平速度倍數, vy [最小, 最大] 往上的初速, ws 實際大小下限（公尺；特寫鏡頭裡看得出是一枚枚的錢）, hold 多停在地上幾秒 } */
  fx.coins = function (x, y, z, n, win, o) {
    var G = SG.game, each = Math.floor(win / n), rest = win - each * n;
    o = o || {};
    for (var i = 0; i < n; i++) {
      var v = each + (i === n - 1 ? rest : 0);
      if (coins.length >= CMAX) { G.shown += v; continue; }
      var a = rnd() * TAU, sp = (1.6 + rnd() * 3.2) * (o.sp || 1);
      coins.push({ x: x, y: y, z: z, vx: Math.cos(a) * sp, vy: o.vy ? o.vy[0] + rnd() * (o.vy[1] - o.vy[0]) : 4.5 + rnd() * 4.5, vz: Math.sin(a) * sp * 0.7 + 0.8,
        rx: rnd() * TAU, ry: rnd() * TAU, wx: 6 + rnd() * 10, wy: 4 + rnd() * 8, t: -i * 0.012, hold: (o.hold || 0) + 0.55 + rnd() * 0.35 + i * 0.018, fly: 0,
        sx: 0, sy: 0, sz: 0, v: v, stay: !win, ws: o.ws ? o.ws * (0.8 + rnd() * 0.4) : 0 });
    }
  };
  function stepCoins(dt) {
    var G = SG.game, cam = SG.cam;
    // 目標：畫面左下角餘額圖示所在的那條視線上、離鏡頭 3 公尺的點
    cam.ray(SG.hud.coinTarget.x, SG.hud.coinTarget.y, RAY);
    CT.copy(cam.position).addScaledVector(RAY, 3.0);
    for (var i = coins.length - 1; i >= 0; i--) {
      var c = coins[i];
      c.t += dt;
      if (c.t < 0) continue;
      c.rx += c.wx * dt; c.ry += c.wy * dt;
      if (c.stay ? c.fly < 1 : c.t < c.hold) {
        if (c.stay && c.t > c.hold + 0.5) c.fly += dt / 0.3;
        c.vy -= 15 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        if (c.y < 0.12 && c.vy < 0) { c.y = 0.12; c.vy *= -0.5; c.vx *= 0.7; c.vz *= 0.7; }
        c.sx = c.x; c.sy = c.y; c.sz = c.z;
      } else {
        if (c.stay) { coins.splice(i, 1); continue; }
        c.fly += dt / 0.6;
        var k = c.fly;
        if (k >= 1) { G.shown += c.v; if (SG.hud) SG.hud.pulse(); coins.splice(i, 1); continue; }   // 收進餘額（不出聲：噴出來時已經有金幣聲）
        var e = k * k * (3 - 2 * k), up = Math.sin(k * Math.PI) * 2.2;
        c.x = c.sx + (CT.x - c.sx) * e; c.y = c.sy + (CT.y - c.sy) * e + up * (1 - k); c.z = c.sz + (CT.z - c.sz) * e;
      }
    }
  }
  function buildCoins(cam) {
    var n = 0;
    for (var i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (c.t < 0) continue;
      var d = Math.hypot(c.x - cam.position.x, c.y - cam.position.y, c.z - cam.position.z);
      // 大小跟著距離調整，讓畫面上的金幣差不多一樣大（飛向餘額時稍微變大）
      var px = 7.5 + 5.5 * Math.min(1, c.stay ? 0 : c.fly * 1.5);
      DM.position.set(c.x, c.y, c.z); DM.rotation.set(c.rx, c.ry, 0); DM.scale.setScalar(c.stay ? Math.max(0.03, c.ws, px * d * 0.00101) * Math.max(0.001, 1 - c.fly) : Math.max(0.03, c.ws * (1 - Math.min(1, c.fly * 5)), px * d * 0.00101));
      DM.updateMatrix(); coinMesh.setMatrixAt(n++, DM.matrix);
    }
    coinMesh.count = n;
    send(n, coinMesh.instanceMatrix);
  }

  /* ====================================================================
   * 散落金幣：場景道具（不帶分數，跟上面飛進餘額的金幣分開）。從一點噴出來、落地彈兩下躺平，一直留著，
   * 直到 spillMelt() 全部一起消融：雜訊把金幣一塊塊溶掉，溶的邊緣發金光（邊上最亮、往裡淡掉），溶的時候冒出幾點金色的光屑。
   *   fx.spill(x, y, z, n, o)   o = { sp 水平速度倍數, vy [最小, 最大] 往上的初速, r 半徑（公尺，預設 0.06）, floor(x, z) → 落腳的高度（預設 0 = 地面） }
   *   fx.spillMelt(dur)         全部一起消融（預設 1.6 秒），溶完自動清掉
   *   fx.spillClear()           立刻清掉
   * ==================================================================== */
  var SPMAX = 240, spill = [], spillMesh, DS = new THREE.Object3D(), SPU = { uMelt: { value: 0 } }, melt = { on: false, t: 0, dur: 1.6 };
  DS.rotation.order = 'YXZ';
  var SP_NOISE = `
float spH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float spNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(spH(i), spH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(spH(i + vec3(0.0, 1.0, 0.0)), spH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(spH(i + vec3(0.0, 0.0, 1.0)), spH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(spH(i + vec3(0.0, 1.0, 1.0)), spH(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
`;
  function initSpill(scene, g, m) {
    var mat = m.clone();
    mat.onBeforeCompile = function (sh) {
      m.onBeforeCompile(sh);              // 幣面的凸緣跟噴出來的金幣一樣畫（clone 不會帶過來）
      sh.uniforms.uMelt = SPU.uMelt;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSp = transformed * 2.7 + instanceMatrix[3].xyz * 3.1;');   // 每一枚各自的溶法
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp;\nuniform float uMelt;\n' + SP_NOISE)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat spN = spNoise(vSp);\nif (spN < uMelt) discard;\nfloat spE = uMelt > 0.0 ? smoothstep(uMelt + 0.14, uMelt, spN) : 0.0;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(3.2, 1.7, 0.45) * spE * spE + vec3(0.8, 0.45, 0.1) * spE;');
    };
    mat.customProgramCacheKey = function () { return 'fx-spill'; };
    spillMesh = new THREE.InstancedMesh(g, mat, SPMAX);
    spillMesh.count = 0; spillMesh.frustumCulled = false; spillMesh.castShadow = false;
    scene.add(spillMesh);
  }
  fx.spill = function (x, y, z, n, o) {
    o = o || {};
    for (var i = 0; i < n && spill.length < SPMAX; i++) {
      var a = rnd() * TAU, sp = (0.5 + rnd() * 1.5) * (o.sp === undefined ? 1 : o.sp);
      spill.push({ x: x, y: y, z: z, py: y, vx: Math.cos(a) * sp, vy: o.vy ? o.vy[0] + rnd() * (o.vy[1] - o.vy[0]) : 2 + rnd() * 3, vz: Math.sin(a) * sp,
        r: (o.r || 0.06) * (0.8 + rnd() * 0.45), yaw: rnd() * TAU, tx: rnd() * TAU, tz: rnd() * TAU,
        wx: (rnd() - 0.5) * 26, wz: (rnd() - 0.5) * 26, wy: (rnd() - 0.5) * 8, hop: 0, rest: false, k: 0, floor: o.floor || null });
    }
  };
  fx.spillMelt = function (dur) {
    if (!spill.length || melt.on) return;
    melt.on = true; melt.t = 0; melt.dur = dur || 1.6;
  };
  fx.spillClear = function () { spill.length = 0; melt.on = false; SPU.uMelt.value = 0; if (spillMesh) spillMesh.count = 0; };
  function stepSpill(dt) {
    var i, c, fl, h;
    for (i = 0; i < spill.length; i++) {
      c = spill[i];
      if (c.rest) { if (c.k < 1) c.k = Math.min(1, c.k + dt / 0.14); continue; }           // 躺平：傾斜收到最近的一面朝上
      c.py = c.y;
      c.vy -= 13 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.tx += c.wx * dt; c.tz += c.wz * dt; c.yaw += c.wy * dt;
      fl = c.floor ? c.floor(c.x, c.z) : 0; h = c.r * 0.16;
      if (fl > 0 && c.py < fl - 0.05) fl = 0;                                                  // 從側面飛進台子底下：落到地上（藏在台子裡）
      if (c.y < fl + h && c.vy < 0) {
        c.y = fl + h;
        if (++c.hop >= 3 || c.vy > -1.3) { c.rest = true; c.vx = c.vz = 0; c.k = 0; }
        else { c.vy *= -0.32; c.vx *= 0.5; c.vz *= 0.5; c.wx *= 0.45; c.wz *= 0.45; c.wy *= 0.6; }
      }
    }
    if (melt.on) {
      melt.t += dt;
      var p = Math.min(1, melt.t / melt.dur);
      SPU.uMelt.value = -0.02 + 1.04 * p;
      if (spill.length && rnd() < dt * 36 * (1 - p)) {                                        // 溶的時候冒出來的金色光屑（越到後面越少）
        c = spill[Math.floor(rnd() * spill.length)];
        burst(c.x, c.y + 0.02, c.z, 1, 0.2, 0.7, 0.7, 0.03, [2.6, 1.6, 0.5], 0.6, 0.02, 1.1);
      }
      if (p >= 1) fx.spillClear();
    }
  }
  function buildSpill() {
    var n = 0, i, c, e, tx, tz;
    for (i = 0; i < spill.length; i++) {
      c = spill[i]; tx = c.tx; tz = c.tz;
      if (c.rest) { e = c.k * c.k * (3 - 2 * c.k); tx += (Math.round(c.tx / Math.PI) * Math.PI - c.tx) * e; tz += (Math.round(c.tz / Math.PI) * Math.PI - c.tz) * e; }
      DS.position.set(c.x, c.y, c.z); DS.rotation.set(tx, c.yaw, tz); DS.scale.setScalar(c.r);
      DS.updateMatrix(); spillMesh.setMatrixAt(n++, DS.matrix);
    }
    spillMesh.count = n;
    send(n, spillMesh.instanceMatrix);
  }

  /* ====================================================================
   * 各種效果
   * ==================================================================== */
  function burst(x, y, z, n, sp0, sp1, life, size, c, grav, stretch, upBias) {
    for (var i = 0; i < n; i++) {
      var a = rnd() * TAU, e = Math.acos(2 * rnd() - 1), sp = sp0 + rnd() * (sp1 - sp0);
      var vx = Math.sin(e) * Math.cos(a) * sp, vy = Math.cos(e) * sp + (upBias || 0), vz = Math.sin(e) * Math.sin(a) * sp;
      var w = 0.6 + rnd() * 0.8;
      emit(x, y, z, vx, vy, vz, life * (0.6 + rnd() * 0.8), size * w, size * w * 0.2, c[0] * w, c[1] * w, c[2] * w, SPARK, grav, 1.6, stretch, 0, 0, 0, 0, 0.02, 1.2);
    }
  }
  fx.burst = burst;
  function smoke(x, y, z, n, spread, size, c, alpha, rise, life) {
    for (var i = 0; i < n; i++) {
      var a = rnd() * TAU, sp = rnd() * spread;
      emit(x + Math.cos(a) * sp * 0.3, y + rnd() * 0.2, z + Math.sin(a) * sp * 0.3, Math.cos(a) * sp, (rise || 0.6) * (0.5 + rnd()), Math.sin(a) * sp,
        (life || 1.6) * (0.7 + rnd() * 0.6), size * 0.45, size * (1.2 + rnd() * 0.8), c[0], c[1], c[2], SMOKE, -0.05, 1.5, 0, alpha * (0.6 + rnd() * 0.4), 0, undefined, (rnd() - 0.5) * 0.8, 0.2, 1.4);
    }
  }
  fx.smoke = smoke;
  /* 光環：flat = 平貼地面 */
  fx.ring = function (x, y, z, r0, r1, life, c, flat, shape) {
    emit(x, y, z, 0, 0, 0, life, r0 * 2, r1 * 2, c[0], c[1], c[2], shape === undefined ? RING : shape, 0, 0, 0, 0, flat, rnd() * TAU, 0, 0.02, 1.3);
  };
  fx.glow = function (x, y, z, s0, s1, life, c) { emit(x, y, z, 0, 0, 0, life, s0, s1, c[0], c[1], c[2], GLOW, 0, 0, 0, 0, 0, 0, 0, 0.05, 1.6); };

  /* ---------- 取代光環的粒子效果 ----------
   * 整齊的圓圈（光環、衝擊波）看起來像介面圖示，不像魔法。表演裡「往外擴的一圈」一律改用粒子爆破（nova、貼地的 groundBurst），
   * 「往內縮的一圈」改用粒子回收（gather）。 */
  var UX = 0, UY = 0, UZ = 0;
  function dir3() { var a = rnd() * TAU, e = Math.acos(2 * rnd() - 1), s = Math.sin(e); UX = s * Math.cos(a); UY = Math.cos(e); UZ = s * Math.sin(a); }
  /* 粒子爆破：從 (x, y, z) 炸開，火花大約飛到 R 公尺遠。
   *   最先竄出去的一層細長流光（速度相近，是衝擊的前緣，但是一根一根的、長短不一）、速度參差的火花（多數慢、少數特別快）、
   *   中心幾團被雜訊啃過的能量火團、跟著往外翻捲的幾縷能量（爆開的「體積」靠它）、最後還飄在原地閃爍的光點與星芒。
   * o.n = 數量倍率；o.up = 往上的偏向（公尺/秒）；o.grav = 火花的重力（負值往上飄）；o.puff = false 不放中心的火團（特寫時會蓋住主角） */
  fx.nova = function (x, y, z, R, c, o) {
    o = o || {};
    var q = o.n === undefined ? 1 : o.n, up = o.up || 0, gv = o.grav === undefined ? 2.5 : o.grav, i, n, l, sp, w, life, r;
    var st = 0.035 * Math.min(1, Math.sqrt(2.5 / R)), sz = Math.min(1.8, 1 + 0.1 * R);
    if (o.puff !== false) for (i = 0, n = Math.round((3 + Math.min(3, R * 0.7)) * q); i < n; i++) {
      dir3(); sp = R * (1.0 + rnd() * 1.6); w = (0.7 + rnd() * 0.6) * Math.min(R, 3.2);
      emit(x + UX * R * 0.1, y + UY * R * 0.1, z + UZ * R * 0.1, UX * sp, UY * sp + up * 0.4, UZ * sp, 0.16 + rnd() * 0.14, 0.2 * w, 0.52 * w,
        c[0] * 1.2 + 0.15, c[1] * 1.2 + 0.15, c[2] * 1.2 + 0.15, FLAME, 0, 3.5, 0, 0, 0, rnd() * TAU, (rnd() - 0.5) * 5, 0.04, 2.1);
    }
    if (o.puff !== false) for (i = 0, n = Math.round((4 + 1.5 * R) * q); i < n; i++) {          // 往外竄的幾道能量火舌（沿著飛的方向拉長，慢下來才縮回一團）：飄到 0.4R～0.95R
      dir3(); sp = R * (1.6 + rnd() * 2.2); w = (0.7 + rnd() * 0.6) * Math.min(2.0, 0.3 + 0.28 * R);
      emit(x + UX * R * 0.1, y + UY * R * 0.1, z + UZ * R * 0.1, UX * sp, UY * sp + up * 0.5, UZ * sp, 0.3 + rnd() * 0.25, 0.45 * w, 1.0 * w,
        c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, FLAME, gv < 0 ? -0.6 : 0, 3.2, 0.11, 0, 0, rnd() * TAU, (rnd() - 0.5) * 4, 0.08, 2.3);
    }
    for (i = 0, n = Math.round((12 + 7 * R) * q); i < n; i++) {                    // 前緣：阻力 4，約 0.3 秒飛到 0.75R～1.4R
      dir3(); life = 0.22 + rnd() * 0.18; sp = R * (5.2 + rnd() * 2.2);
      emit(x, y, z, UX * sp, UY * sp + up, UZ * sp, life, 0.075 * sz, 0.014, c[0] * 1.8 + 0.5, c[1] * 1.8 + 0.5, c[2] * 1.8 + 0.5, SPARK, 0, 4, st, 0, 0, 0, 0, 0.02, 1.0);
    }
    for (i = 0, n = Math.round((22 + 15 * R) * q); i < n; i++) {
      dir3(); l = rnd(); sp = R * (0.8 + 4.2 * l * l); w = 0.55 + rnd() * 0.9;
      emit(x, y, z, UX * sp, UY * sp + up, UZ * sp, 0.35 + rnd() * 0.6, 0.11 * w * sz, 0.016, c[0] * 2 * w + 0.2, c[1] * 2 * w + 0.2, c[2] * 2 * w + 0.2, SPARK, gv, 2.4, st * 0.9, 0, 0, 0, 0, 0.02, 1.2);
    }
    for (i = 0, n = Math.round((10 + 6 * R) * q); i < n; i++) {                    // 餘光：慢慢飄散、熄滅
      dir3(); sp = R * (0.5 + rnd() * 1.8); w = 0.5 + rnd();
      emit(x + UX * R * 0.12, y + UY * R * 0.12, z + UZ * R * 0.12, UX * sp, UY * sp + up + 0.4, UZ * sp, 0.7 + rnd() * 0.8, 0.14 * w * sz, 0.02,
        c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, GLOW, gv * 0.4 - 0.4, 2.6, 0, 0, 0, 0, 0, 0.02, 1.0);
    }
    for (i = 0, n = Math.round((3 + 1.5 * R) * q); i < n; i++) {                   // 爆開之後才亮起來的幾顆星芒
      dir3(); r = R * (0.2 + rnd() * 0.5);
      emit(x + UX * r, y + UY * r, z + UZ * r, UX * 0.5, UY * 0.5 + 0.3, UZ * 0.5, 0.4 + rnd() * 0.4, 0.34 * sz, 0.04, c[0] * 1.5 + 0.4, c[1] * 1.5 + 0.4, c[2] * 1.5 + 0.4,
        STAR, 0, 0, 0, 0, 0, rnd() * 1.5, 2, 0.35, 1.2);
    }
  };
  /* 貼地的粒子爆破：火花貼著地面往四周竄（落地會彈一下）、幾片貼地翻滾的光往外漫開、沿途的地上冒起光點。R = 大約漫到多遠。
   * o.n = 數量倍率；o.wash = false 不放貼地的光 */
  fx.groundBurst = function (x, z, R, c, o) {
    o = o || {};
    var q = o.n === undefined ? 1 : o.n, i, n, a, l, sp, w, life, ca, sa, r;
    var st = 0.035 * Math.min(1, Math.sqrt(2.5 / R)), sz = Math.min(1.7, 1 + 0.08 * R);
    var wk = 0.8 * Math.min(1, 1.1 / Math.max(c[0], c[1], c[2], 0.01));           // 貼地的光面積大：顏色再亮也壓在一定亮度以下，免得整片地板泛白
    for (i = 0, n = Math.round((16 + 10 * R) * q); i < n; i++) {                   // 阻力 2.6：飛到 0.3R～1.3R
      a = rnd() * TAU; ca = Math.cos(a); sa = Math.sin(a); l = rnd(); sp = R * (1.5 + 2.6 * l); w = 0.55 + rnd() * 0.9;
      emit(x + ca * 0.15, 0.06 + rnd() * 0.1, z + sa * 0.15, ca * sp, 0.4 + rnd() * (1.2 + 0.2 * R), sa * sp, 0.3 + rnd() * 0.45, 0.1 * w * sz, 0.016,
        c[0] * 2.2 * w + 0.15, c[1] * 2.2 * w + 0.15, c[2] * 2.2 * w + 0.15, SPARK, 6, 2.6, st, 0, 0, 0, 0, 0.02, 1.2);
    }
    if (o.wash !== false) for (i = 0, n = Math.round((5 + 2.6 * R) * q); i < n; i++) {
      a = rnd() * TAU; ca = Math.cos(a); sa = Math.sin(a); l = rnd(); sp = R * (1.0 + 2.2 * l); w = (0.7 + rnd() * 0.6) * Math.min(1.5, 0.35 + 0.22 * R);
      emit(x + ca * R * 0.08, 0.05 + rnd() * 0.02, z + sa * R * 0.08, ca * sp, 0, sa * sp, 0.32 + rnd() * 0.3, w, w * 2.2,
        c[0] * wk, c[1] * wk, c[2] * wk, FLAME, 0, 2.8, 0, 0, true, rnd() * TAU, (rnd() - 0.5) * 3, 0.06, 1.6);
    }
    for (i = 0, n = Math.round((5 + 3 * R) * q); i < n; i++) {                     // 離得越遠的越晚亮起來
      a = rnd() * TAU; ca = Math.cos(a); sa = Math.sin(a); l = Math.sqrt(rnd()); r = R * 0.9 * l;
      emit(x + ca * r, 0.08, z + sa * r, ca * 0.4, 0.5 + rnd() * 1.2, sa * 0.4, 0.7 + rnd() * 0.7, 0.13 * sz, 0.02, c[0] * 1.8, c[1] * 1.8, c[2] * 1.8,
        GLOW, -0.3, 0.5, 0, 0, 0, 0, 0, 0.15 + 0.4 * l, 1.0);
    }
  };
  /* 粒子回收：光點從半徑約 R 的球面（o.flat = 地面上的一圈）被吸向 (x, y, z)，越吸越快，剛好在 life 秒後到達。
   * n = 顆數；o.size = 大小；o.ty = 平貼模式下吸到多高（預設留在地面：例如地上的光被吸進半空的提燈） */
  fx.gather = function (x, y, z, R, life, c, n, o) {
    o = o || {};
    var size = o.size || 0.09, flat = !!o.flat, ty = o.ty === undefined ? y : o.ty, i, r, T, w, v0, K = 2;
    for (i = 0; i < n; i++) {
      if (flat) { var a = rnd() * TAU; UX = Math.cos(a); UY = 0; UZ = Math.sin(a); } else dir3();
      r = R * (0.72 + rnd() * 0.4); T = life * (0.78 + rnd() * 0.22); w = 0.6 + rnd() * 0.8;
      v0 = 0.93 * K / (T * (Math.exp(K) - 1));                                     // 負的阻力 = 等比加速；0.93：補掉逐幀積分多走的那一點
      emit(x + UX * r, y + UY * r, z + UZ * r, -UX * r * v0, -UY * r * v0 + (flat ? (ty - y) * v0 : 0), -UZ * r * v0, T, size * w, size * w * 0.35,
        c[0] * w, c[1] * w, c[2] * w, rnd() < 0.25 ? GLOW : SPARK, 0, -K / T, 0.04, 0, 0, 0, 0, 0.3, 0.7);
    }
  };

  /* 命中的爆炸：全部用粒子堆出來，不放光環（整齊的圈圈看起來像介面圖示，不像打中東西）。
   * 一閃的強光 + 幾團被雜訊啃過、往外翻滾的能量火團 + 四散的火花（快的拉成流光，慢的是會往下掉的光點）。
   * c = 顏色，k = 規模，(dx, dy, dz) = 光彈飛來的方向：碎屑會往回濺一些（沒有方向就給 0） */
  function explode(x, y, z, c, k, dx, dy, dz) {
    var i, n, a, e, sp, w, ux, uy, uz, l;
    fx.glow(x, y, z, 0.4 * k, 1.35 * k, 0.13, [c[0] * 2.8, c[1] * 2.8, c[2] * 2.8]);
    for (i = 0, n = 3 + Math.round(k); i < n; i++) {
      a = rnd() * TAU; e = Math.acos(2 * rnd() - 1); sp = (1.2 + rnd() * 2.8) * k; w = 0.75 + rnd() * 0.5;
      ux = Math.sin(e) * Math.cos(a); uy = Math.cos(e); uz = Math.sin(e) * Math.sin(a);
      emit(x + ux * 0.14 * k, y + uy * 0.14 * k, z + uz * 0.14 * k, ux * sp - dx * 1.3, uy * sp - dy * 1.3 + 0.5, uz * sp - dz * 1.3,
        0.11 + rnd() * 0.1, 0.28 * k * w, 0.68 * k * w, c[0] * 1.9 + 0.3, c[1] * 1.9 + 0.3, c[2] * 1.9 + 0.3, FLAME, 0, 3, 0, 0, 0, rnd() * TAU, (rnd() - 0.5) * 5, 0.04, 2.1);
    }
    for (i = 0, n = Math.round(8 * k); i < n; i++) {                                                               // 最先竄出去的幾道細長流光
      a = rnd() * TAU; e = Math.acos(2 * rnd() - 1); sp = 9 + rnd() * 10;
      ux = Math.sin(e) * Math.cos(a); uy = Math.cos(e); uz = Math.sin(e) * Math.sin(a);
      emit(x, y, z, ux * sp - dx * 3, uy * sp - dy * 3 + 0.8, uz * sp - dz * 3,
        0.09 + rnd() * 0.08, 0.055, 0.012, c[0] * 2.2 + 0.9, c[1] * 2.2 + 0.9, c[2] * 2.2 + 0.9, SPARK, 2, 3.5, 0.05, 0, 0, 0, 0, 0.02, 1.0);
    }
    for (i = 0, n = Math.round(24 * k); i < n; i++) {
      a = rnd() * TAU; e = Math.acos(2 * rnd() - 1); l = rnd(); sp = 2 + 12 * l * l; w = 0.55 + rnd() * 0.9;          // 多數慢、少數特別快，才不會炸成一顆整齊的球
      ux = Math.sin(e) * Math.cos(a); uy = Math.cos(e); uz = Math.sin(e) * Math.sin(a);
      emit(x, y, z, ux * sp - dx * 2.6, uy * sp - dy * 2.6 + 1.3, uz * sp - dz * 2.6,
        0.22 + rnd() * 0.36, 0.085 * w, 0.016, c[0] * 2.6 * w + 0.3, c[1] * 2.6 * w + 0.3, c[2] * 2.6 * w + 0.3, SPARK, 9, 1.7, 0.033, 0, 0, 0, 0, 0.02, 1.2);
    }
    for (i = 0, n = Math.round(13 * k); i < n; i++) {
      a = rnd() * TAU; e = Math.acos(2 * rnd() - 1); sp = 1 + rnd() * 5.2; w = 0.4 + rnd() * 0.9;
      ux = Math.sin(e) * Math.cos(a); uy = Math.cos(e); uz = Math.sin(e) * Math.sin(a);
      emit(x, y, z, ux * sp - dx * 1.5, uy * sp - dy * 1.5 + 1.8, uz * sp - dz * 1.5,
        0.4 + rnd() * 0.55, 0.085 * w, 0.018, c[0] * 2.4, c[1] * 2.4, c[2] * 2.4, GLOW, 6.5, 2.3, 0, 0, 0, 0, 0, 0.02, 1.0);
    }
  }
  fx.explode = explode;

  var hitL = 0, tipL = 0, tipC = [0.5, 0.8, 1.6];
  fx.muzzle = function (tip, tier) {
    var c = TIER[tier];
    fx.glow(tip.x, tip.y, tip.z, 0.35, 1.1 + tier * 0.25, 0.14, [c[0] * 2.2, c[1] * 2.2, c[2] * 2.2]);
    fx.ring(tip.x, tip.y, tip.z, 0.05, 0.42 + tier * 0.1, 0.2, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6]);
    burst(tip.x, tip.y, tip.z, 5 + tier * 2, 1.5, 4, 0.3, 0.07, [c[0] * 2, c[1] * 2, c[2] * 2], 3, 0.035);
    tipL = 1; tipC = c;
  };
  fx.impact = function (b, m) {
    var c = TIER[b.tier], k = 1 + b.tier * 0.22;
    explode(b.x, b.y, b.z, c, k, b.dx, b.dy, b.dz);
    for (var i = 0; i < 3 + b.tier; i++) emit(b.x + (rnd() - 0.5) * 0.6, b.y + (rnd() - 0.5) * 0.6, b.z + (rnd() - 0.5) * 0.6, 0, 0.3, 0, 0.3 + rnd() * 0.3, 0.5, 0.05, 2.2, 2.2, 2.4, STAR, 0, 0, 0, 0, 0, rnd() * 1.5, 1.5);
    var L = SG.env.hitLight;
    L.position.set(b.x - b.dx * 0.4, b.y + 0.2, b.z - b.dz * 0.4); L.color.setRGB(c[0], c[1], c[2]);
    hitL = 1;
  };
  fx.barrier = function (b) {
    SG.sfx.play('bounce', { x: b.x, y: b.y, z: b.z });
    var c = TIER[b.tier];
    fx.glow(b.x, b.y, b.z, 0.3, 1.2, 0.16, [1.6, 1.8, 2.2]);
    fx.nova(b.x, b.y, b.z, 1.1, c, { n: 0.45, puff: false });
  };
  fx.fizzle = function (b) {
    SG.sfx.play('fizzle', { x: b.x, y: b.y, z: b.z });
    var c = TIER[b.tier];
    fx.glow(b.x, b.y, b.z, 0.5, 0.1, 0.22, [c[0] * 1.5, c[1] * 1.5, c[2] * 1.5]);
    burst(b.x, b.y, b.z, 6, 0.6, 2.2, 0.4, 0.06, c, 1.5, 0.02);
  };
  fx.groundHit = function (b) {
    SG.sfx.play('ground', { x: b.x, y: 0, z: b.z });
    var c = TIER[b.tier];
    fx.groundBurst(b.x, b.z, 1.1, [c[0] * 1.4, c[1] * 1.4, c[2] * 1.4], { n: 0.4 });
    burst(b.x, 0.1, b.z, 9, 1.5, 5, 0.45, 0.07, [c[0] * 2, c[1] * 2, c[2] * 2], 9, 0.03, 2.5);
    smoke(b.x, 0.1, b.z, 3, 0.8, 0.7, [0.10, 0.10, 0.12], 0.35, 0.5, 1.0);
  };
  fx.skim = function (b) {
    var c = TIER[b.tier];
    fx.groundBurst(b.x, b.z, 0.7, c, { n: 0.3 });
    burst(b.x, b.y, b.z, 4, 1, 3, 0.3, 0.06, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6], 6, 0.03, 1);
  };
  /* ---------- 擴散彈 ----------
   * 寫實的方向：一顆有體積的電漿球（球體網格）帶著光飛過場地 —— 地板、路過的怪物都被它照亮，電流不時舔到地面；
   * 命中的瞬間白熱一閃，分岔的閃電往四面八方劈出去、打到地上貼著地面竄，被打中的怪物全身觸電。
   * 不用光環、不用繞行的光點、不用旋轉的星芒：那些是貼在畫面上的圖示，沒有深度。 */
  /* 一小段劈啪的電光：從 (x, y, z) 往隨機方向竄出 len 公尺 */
  function crackle(x, y, z, len, width, life) {
    dir3();
    S1.x = x; S1.y = y; S1.z = z; S2.x = x + UX * len; S2.y = y + UY * len; S2.z = z + UZ * len;
    fx.arc({ a: S1, b: S2, color: rnd() < 0.5 ? ARC : ARCW, width: width, life: life, rough: 0.22, branch: rnd() < 0.5 ? 1 : 0, taper: true, restrike: 0.035, bright: 1.3 });
  }
  /* 集氣：火花從四面八方往杖尖匯聚（帶上杖尖本身的速度，舉杖的時候才追得上），越接近集滿越密、放電越頻繁。k = 進度 0..1 */
  function chargeFx(tip, k, dt, vx, vy, vz) {
    var want = (55 + 90 * k) * dt, n = Math.floor(want) + (rnd() < want % 1 ? 1 : 0);
    for (var i = 0; i < n; i++) {
      var a = rnd() * TAU, e = Math.acos(2 * rnd() - 1), r = 0.55 + rnd() * 0.75, life = 0.13 + rnd() * 0.09, w = 0.6 + rnd() * 0.8;
      var dx = Math.sin(e) * Math.cos(a), dy = Math.cos(e), dz = Math.sin(e) * Math.sin(a);
      emit(tip.x + dx * r, tip.y + dy * r, tip.z + dz * r, vx - dx * r / life, vy - dy * r / life, vz - dz * r / life,
        life, 0.075 * w, 0.03, ARC[0] * 1.8 * w, ARC[1] * 1.8 * w, ARC[2] * 1.8 * w, SPARK, 0, 0, 0.03, 0, 0, 0, 0, 0.35, 0.5);
    }
    if (k > 0.2 && rnd() < dt * (14 + 30 * k)) crackle(tip.x, tip.y, tip.z, 0.25 + 0.4 * k, 0.04 + 0.02 * k, 0.07);
    tipL = Math.max(tipL, 0.2 + 0.65 * k); tipC = ARC;
  }
  /* 出手：杖尖白熱一閃、火花順著出手的方向噴成一個錐形（不是往四面八方平均散開）、幾道電弧從杖尖劈出去 */
  fx.spreadMuzzle = function (tip, tier) {
    var k = 1 + tier * 0.12, i, G = SG.game, dx = 0, dy = 0, dz = -1;
    if (G) for (i = 0; i < G.bolts.length; i++) { var b = G.bolts[i]; if (b.active && b.spread && b.age === 0) { dx = b.dx; dy = b.dy; dz = b.dz; } }
    fx.glow(tip.x, tip.y, tip.z, 0.4, 1.15 * k, 0.09, [ARCW[0] * 1.2, ARCW[1] * 1.2, ARCW[2] * 1.2]);
    for (i = 0; i < 20; i++) {
      dir3();
      var sp = 5 + rnd() * rnd() * 13, w = 0.6 + rnd() * 0.8, j = 0.55;
      emit(tip.x, tip.y, tip.z, (dx + UX * j) * sp, (dy + UY * j) * sp, (dz + UZ * j) * sp, 0.18 + rnd() * 0.25, 0.075 * w, 0.014,
        ARCW[0] * 1.5 * w, ARCW[1] * 1.3 * w, ARCW[2] * 1.5 * w, SPARK, 4, 2.6, 0.035, 0, 0, 0, 0, 0.02, 1.2);
    }
    for (i = 0; i < 4; i++) crackle(tip.x, tip.y, tip.z, 0.45 + rnd() * 0.5, 0.06, 0.1);
    tipL = 0.8; tipC = ARC;
  };
  /* 飛行中（每幀）：記下飛過的路徑（尾跡用）、甩出會往下掉的火星、球身不時往旁邊放電、飛得低的時候電流會舔到地面，
   * 並且把命中特效那盞點光源帶在身上 —— 地板的反光、路過的怪物都跟著亮起來，這是「它真的在場景裡」最直接的證據 */
  var FLY = 0.46;
  function trPush(b, x, y, z, t) {
    b.trH = (b.trH + 1) % 10;
    var j = b.trH * 4; b.tr[j] = x; b.tr[j + 1] = y; b.tr[j + 2] = z; b.tr[j + 3] = t;
    if (b.trN < 10) b.trN++;
  }
  function spreadFlight(b, dt) {
    var t = SG.time || 0, sp = b.speed, i;
    if (!b.tr) b.tr = new Float32Array(40);
    if (b.trAge === undefined || b.age < b.trAge) {       // 光彈物件是重複使用的：年齡倒退了 = 新的一發。第一個點補在出手的位置
      b.trN = 0; b.trH = -1;
      trPush(b, b.x - b.dx * sp * b.age, b.y - b.dy * sp * b.age, b.z - b.dz * sp * b.age, t - b.age);
    }
    b.trAge = b.age;
    trPush(b, b.x, b.y, b.z, t);
    var want = 44 * dt, n = Math.floor(want) + (rnd() < want % 1 ? 1 : 0);
    for (i = 0; i < n; i++) {                             // 火星：帶著一部分球的速度往後甩，受重力往下掉，落地會彈
      var bk = rnd() * sp * dt, w = 0.5 + rnd() * 0.8;
      dir3();
      emit(b.x - b.dx * bk + UX * 0.2, b.y - b.dy * bk + UY * 0.2, b.z - b.dz * bk + UZ * 0.2, b.dx * sp * 0.16 + UX * 1.7, b.dy * sp * 0.16 + UY * 1.7 + 0.5, b.dz * sp * 0.16 + UZ * 1.7,
        0.25 + rnd() * 0.4, 0.06 * w, 0.012, ARCW[0] * 1.2 * w, ARCW[1] * 1.0 * w, ARCW[2] * 1.3 * w, SPARK, 5.5, 2.2, 0.03, 0, 0, 0, 0, 0.02, 1.2);
    }
    if (rnd() < dt * 16) {                                // 還沒散掉的電漿：留在原地慢慢熄滅的光點
      var sw = 0.6 + rnd() * 0.7;
      emit(b.x + (rnd() - 0.5) * 0.3, b.y + (rnd() - 0.5) * 0.3, b.z + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6 + 0.2, (rnd() - 0.5) * 0.6,
        0.25 + rnd() * 0.25, 0.11 * sw, 0.02, ARC[0] * 0.7 * sw, ARC[1] * 0.7 * sw, ARC[2] * 0.7 * sw, GLOW, -0.2, 1.5, 0, 0, 0, 0, 0, 0.02, 1.3);
    }
    if (rnd() < dt * 22) {                                // 球身往旁邊、往後放電（往前的會被自己追上）；電弧跟著球一起飛
      dir3();
      var ux = UX - b.dx * 0.7, uy = UY - b.dy * 0.7, uz = UZ - b.dz * 0.7, ul = Math.hypot(ux, uy, uz) || 1, L = 0.45 + rnd() * 0.6;
      S1.x = b.x; S1.y = b.y; S1.z = b.z; S2.x = b.x + ux / ul * L; S2.y = b.y + uy / ul * L; S2.z = b.z + uz / ul * L;
      fx.arc({ a: S1, b: S2, color: rnd() < 0.5 ? ARC : ARCW, width: 0.05, life: 0.06 + rnd() * 0.04, rough: 0.22, branch: rnd() < 0.5 ? 1 : 0, taper: true,
        restrike: 0.03, bright: 1.2, vel: [b.dx * sp, b.dy * sp, b.dz * sp] });
    }
    if (b.y < 2.6 && rnd() < dt * 10) {                   // 飛得低：電流劈到球下方的地面，落點濺起幾顆火星（落點不跟著球走）
      var gx = b.x + (rnd() - 0.5) * 1.1, gz = b.z + (rnd() - 0.5) * 1.1;
      S2.x = gx; S2.y = 0.04; S2.z = gz;
      fx.arc({ a: function (out) { out.x = b.x; out.y = b.y; out.z = b.z; return out; }, b: S2, color: ARC, width: 0.055, life: 0.07 + rnd() * 0.04, rough: 0.18, branch: 1, restrike: 0.03, bright: 1.3 });
      burst(gx, 0.06, gz, 3, 0.8, 2.8, 0.25, 0.05, ARCW, 6, 0.03, 1.2);
      emit(gx, 0.045, gz, 0, 0, 0, 0.16, 0.5, 0.9, ARC[0] * 0.5, ARC[1] * 0.5, ARC[2] * 0.5, GLOW, 0, 0, 0, 0, true, 0, 0, 0.05, 1.5);
    }
    if (hitL <= FLY + 0.02 && !(SG.shows && SG.shows.list && SG.shows.list.length)) {   // 表演進行中那盞燈是表演的，不搶
      var Lt = SG.env.hitLight;
      Lt.position.set(b.x, b.y, b.z); Lt.color.setRGB(ARC[0], ARC[1], ARC[2]);
      hitL = FLY * (0.88 + 0.12 * Math.sin(t * 61 + b.age * 37));
    }
  }
  /* 打到地上的電：從 (x, y, z) 劈到正下方附近的地面，再從落點貼著地面往四周竄出 n 道（有分岔），地上留一片慢慢暗掉的餘光 */
  var relit = [];
  function groundArcs(x, y, z, n, R) {
    var gx = x + (rnd() - 0.5) * 0.5, gz = z + (rnd() - 0.5) * 0.5, i;
    S1.x = x; S1.y = y; S1.z = z; S2.x = gx; S2.y = 0.04; S2.z = gz;
    if (y > 0.5) fx.arc({ a: S1, b: S2, color: ARCW, width: 0.1, life: 0.14, rough: 0.14, branch: 2, restrike: 0.04, bright: 1.4 });
    for (i = 0; i < n; i++) {
      var a = rnd() * TAU, L = R * (0.5 + rnd() * 0.6);
      S1.x = gx; S1.y = 0.04; S1.z = gz; S2.x = gx + Math.cos(a) * L; S2.y = 0.04; S2.z = gz + Math.sin(a) * L;
      fx.arc({ a: S1, b: S2, color: i & 1 ? ARCW : ARC, width: 0.07, life: 0.2 + rnd() * 0.1, grow: 0.05 + rnd() * 0.03, rough: 0.2, branch: 2, taper: true, flat: true, restrike: 0.045, bright: 1.2 });
    }
    emit(gx, 0.045, gz, 0, 0, 0, 0.7, R * 0.9, R * 1.3, ARC[0] * 0.4, ARC[1] * 0.4, ARC[2] * 0.4, FLAME, 0, 0, 0, 0, true, rnd() * TAU, 0.4, 0.04, 2.0);
    burst(gx, 0.08, gz, 8, 1.5, 5.5, 0.4, 0.06, ARCW, 8, 0.03, 2.2);
  }
  /* 命中主目標：白熱的一閃、爆開的電漿與火花、往四面八方劈出去的分岔閃電（立體的：有的朝鏡頭、有的往後、有的往上），
   * 電流打到地上貼著地面竄，牠全身觸電；那盞點光源像閃電一樣連閃幾下 */
  fx.spreadImpact = function (b, m) {
    var k = 1 + b.tier * 0.12, i;
    explode(b.x, b.y, b.z, ARC, 1.35 * k, b.dx, b.dy, b.dz);
    fx.glow(b.x, b.y, b.z, 0.5, 2.7 * k, 0.085, [ARCW[0] * 3, ARCW[1] * 3, ARCW[2] * 3]);
    for (i = 0; i < 6; i++) {
      dir3();
      var L = (0.9 + rnd() * 1.5) * k;
      S1.x = b.x; S1.y = b.y; S1.z = b.z; S2.x = b.x + UX * L; S2.y = b.y + UY * L * 0.8 + 0.2; S2.z = b.z + UZ * L;
      fx.arc({ a: S1, b: S2, color: i & 1 ? ARCW : ARC, width: 0.09 + rnd() * 0.04, life: 0.13 + rnd() * 0.09, grow: 0.03, rough: 0.2, branch: 2, taper: true, restrike: 0.04, bright: 1.5 });
    }
    for (i = 0; i < 16; i++) {                            // 貼著水平面往四周噴的電火花（暗示會波及周圍）
      var a = rnd() * TAU, sp = 5 + rnd() * rnd() * 11, w = 0.6 + rnd() * 0.8;
      emit(b.x, b.y, b.z, Math.cos(a) * sp, (rnd() - 0.35) * 2.2, Math.sin(a) * sp, 0.2 + rnd() * 0.22, 0.085 * w, 0.016,
        ARCW[0] * 1.5 * w, ARCW[1] * 1.5 * w, ARCW[2] * 1.5 * w, SPARK, 3, 2.6, 0.035, 0, 0, 0, 0, 0.02, 1.2);
    }
    if (b.y < 4.5) groundArcs(b.x, b.y, b.z, 4, 2.4 * k);
    smoke(b.x, b.y, b.z, 2, 0.5, 0.55 * k, [0.05, 0.05, 0.07], 0.22, 0.8, 1.1);
    fx.electrify(m, 0.42, 1);
    var Lt = SG.env.hitLight;
    Lt.position.set(b.x - b.dx * 0.4, b.y + 0.3, b.z - b.dz * 0.4); Lt.color.setRGB(ARC[0], ARC[1], ARC[2]);
    hitL = Math.max(hitL, 1.6);
    relit.push({ t: 0.075, k: 1.0 }, { t: 0.16, k: 0.72 });
  };
  /* 連鎖的電弧：從命中點竄向被波及的怪物（終點跟著牠移動），抵達的時間 = ch.t；竄到的那一下特別亮，之後沿著同一條路徑反覆放電 */
  fx.spreadArc = function (ch) {
    var S = CFG.spread, m = ch.m, id = ch.id, last = new THREE.Vector3(m.hw[0][0], m.hw[0][1], m.hw[0][2]);
    var to = function (out) { if (m.active && m.id === id && m.hw.length) last.set(m.hw[0][0], m.hw[0][1], m.hw[0][2]); return out.copy(last); };
    var grow = Math.max(0.05, ch.t);
    fx.arc({ a: { x: ch.x, y: ch.y, z: ch.z }, b: to, color: ARC, width: 0.15, life: Math.max(S.arc, grow + 0.22), grow: grow, flash: 1.8, rough: 0.13, branch: 3, restrike: 0.05, bright: 1.5, fade: 0.35 });
  };
  /* 電弧抵達：被波及的怪物身上炸開一團電光、全身觸電，電流順著牠打到地上；燈跳到牠身上再閃一下 */
  fx.spreadZap = function (m) {
    var h = m.hw[0] || [m.x, m.y + 1, m.z], i;
    explode(h[0], h[1], h[2], ARC, 0.8, 0, 0, 0);
    fx.glow(h[0], h[1], h[2], 0.4, 1.7, 0.08, [ARCW[0] * 2.4, ARCW[1] * 2.4, ARCW[2] * 2.4]);
    for (i = 0; i < 3; i++) crackle(h[0], h[1], h[2], 0.6 + rnd() * 0.7, 0.07, 0.11);
    if (h[1] < 3.5) groundArcs(h[0], h[1], h[2], 2, 1.5);
    fx.electrify(m, 0.3, 0.85);
    if (!(SG.shows && SG.shows.list && SG.shows.list.length)) {
      var Lt = SG.env.hitLight;
      Lt.position.set(h[0], h[1] + 0.3, h[2] + 0.4); Lt.color.setRGB(ARC[0], ARC[1], ARC[2]);
      hitL = Math.max(hitL, 1.05);
    }
  };

  /* 尾跡：把最近飛過的幾個位置接成帶子（追蹤轉彎時是弧線，往遠處飛時照透視收窄）—— 外層寬而淡的紫色，裡面一道短而亮的白 */
  var TS = new Float32Array(30);
  function trail(b, t, r) {
    var n = 0, i, j;
    for (i = 0; i < b.trN && n < 10; i++) {
      j = ((b.trH - i + 10) % 10) * 4;
      if (t - b.tr[j + 3] > 0.13 && n >= 2) break;
      TS[n * 3] = b.tr[j]; TS[n * 3 + 1] = b.tr[j + 1]; TS[n * 3 + 2] = b.tr[j + 2]; n++;
    }
    if (n < 2) return;
    strip(TS, n, 0, 0, 0, r * 0.95, r * 0.12, ARC, 0.5, 0, 1, n - 1, 0, 0, 0);
    strip(TS, Math.min(n, 3), 0, 0, 0, r * 0.32, r * 0.05, ARCW, 0.4, 0, 1, Math.min(n, 3) - 1, 0, 0, 0);
  }

  /* 讓跟著特效走的那盞點光源亮一下（位置與顏色由呼叫端先設好 SG.env.hitLight） */
  fx.hitFlash = function (k) { hitL = Math.max(hitL, k); };
  function uiCol(def, k) {
    if (!def._lin) def._lin = SG.lin(parseInt(def.ui.slice(1), 16));
    return [def._lin[0] * k, def._lin[1] * k, def._lin[2] * k];
  }
  fx.uiCol = uiCol;
  /* 擊殺：依體型分級的爆光、粒子爆炸、火花、上升的光點與灰燼（不放光環） */
  fx.killBurst = function (m) {
    var t = m.def.tier, k = 1 + t * 0.7, c = uiCol(m.def, 2.6), h = m.hw[0] || [m.x, m.y + 1, m.z];
    fx.glow(h[0], h[1], h[2], 0.8 * k, 3.0 * k, 0.28, [c[0] * 1.2 + 1.2, c[1] * 1.2 + 1.0, c[2] * 1.2 + 0.7]);
    explode(h[0], h[1], h[2], [c[0] * 0.4, c[1] * 0.4, c[2] * 0.4], 0.9 + t * 0.45, 0, 0, 0);
    burst(h[0], h[1], h[2], 16 + t * 14, 2, 7 + t * 2.5, 0.7, 0.09 * (1 + t * 0.25), c, 7, 0.03, 2);
    burst(h[0], h[1], h[2], 8 + t * 6, 1, 5, 0.8, 0.07, [2.6, 2.2, 1.4], 6, 0.03, 2.5);
    for (var i = 0; i < 8 + t * 8; i++) {
      var hh = m.hw[(rnd() * m.hw.length) | 0] || h, r = hh[3] || 0.5;
      emit(hh[0] + (rnd() - 0.5) * r * 2, hh[1] + (rnd() - 0.5) * r * 2, hh[2] + (rnd() - 0.5) * r * 2, (rnd() - 0.5) * 1.2, 0.8 + rnd() * 1.6, (rnd() - 0.5) * 1.2,
        0.9 + rnd() * 0.9, 0.34, 0.04, c[0], c[1], c[2], STAR, -0.4, 0.8, 0, 0, 0, rnd() * 1.5, 2, 0.1, 1.2);
    }
    smoke(h[0], h[1], h[2], 3 + t * 2, 1.2 + t * 0.5, 0.9 * k, [0.05, 0.05, 0.06], 0.4, 0.9, 1.6);
    var L = SG.env.hitLight;
    L.position.set(h[0], h[1] + 0.5, h[2] + 1); L.color.setRGB(c[0], c[1], c[2]);
    hitL = Math.max(hitL, 1.6 + t * 0.6);
  };
  /* 死亡溶解時飄起的餘燼與灰 */
  fx.embers = function (m, dt) {
    if (!m.hw.length || (m.inst && !m.inst.group.visible)) return;
    var anchor = m.C.emberSource && m.C.emberSource(m, rnd());
    if (m.C.emberSource && !anchor) return;
    var n = 1 + m.def.tier;
    for (var i = 0; i < n; i++) {
      var h = anchor || m.hw[(rnd() * m.hw.length) | 0], r = h[3] * 0.9;
      var x = h[0] + (rnd() - 0.5) * 2 * r, y = h[1] + (rnd() - 0.5) * 2 * r, z = h[2] + (rnd() - 0.5) * 2 * r;
      emit(x, Math.max(0.05, y), z, (rnd() - 0.5) * 0.7, 0.5 + rnd() * 1.3, (rnd() - 0.5) * 0.7, 0.8 + rnd() * 0.9, 0.05 + rnd() * 0.06, 0.012, 2.8, 1.1 + rnd() * 0.6, 0.25, GLOW, -0.5, 0.7, 0, 0, 0, 0, 0, 0.05, 1.0);
    }
    if (rnd() < 0.25) { var h2 = anchor || m.hw[0]; smoke(h2[0], h2[1], h2[2], 1, 0.5, 0.6 + m.def.tier * 0.25, [0.04, 0.04, 0.05], 0.3, 1.0, 1.4); }
  };
  /* 地面衝擊（巨人砸地、樹根破土）：不畫波環。貼地往外竄的火花與翻滾的光、幾道方向不一的塵土（成簇地噴，不排成一圈）、
   * 被震飛又掉下來的碎石 */
  fx.shock = function (x, z, radius, c) {
    var i, j, a, ca, sa, k, sp, rr;
    fx.groundBurst(x, z, radius, c, { n: 1.1 });
    for (i = 0; i < 8; i++) {                                                      // 塵土：每一道的方向、力道都不一樣
      a = rnd() * TAU; k = 0.55 + rnd() * 0.9;
      for (j = 0; j < 3; j++) {
        var a2 = a + (rnd() - 0.5) * 0.5; ca = Math.cos(a2); sa = Math.sin(a2); rr = 0.4 + rnd() * 1.4; sp = (2.5 + rnd() * 2.2 + j * 1.6) * k;
        emit(x + ca * rr, 0.15, z + sa * rr, ca * sp, 0.5 + rnd() * 1.6, sa * sp,
          1.2 + rnd() * 0.9, 0.6 + rnd() * 0.3, 1.9 + rnd() * 1.4, 0.16, 0.14, 0.12, SMOKE, 0, 2.2, 0, 0.42, 0, undefined, (rnd() - 0.5), 0.15, 1.4);
      }
    }
    for (i = 0; i < 12; i++) {                                                     // 碎石：暗色的小塊，拋起來再掉回地上
      a = rnd() * TAU; sp = 1.5 + rnd() * rnd() * radius * 0.5;
      emit(x + Math.cos(a) * 0.5, 0.15, z + Math.sin(a) * 0.5, Math.cos(a) * sp, 3 + rnd() * 5, Math.sin(a) * sp,
        0.7 + rnd() * 0.5, 0.1 + rnd() * 0.12, 0.06, 0.05, 0.045, 0.04, SMOKE, 14, 0.4, 0, 0.95, 0, rnd() * TAU, (rnd() - 0.5) * 12, 0.02, 1);
    }
    burst(x, 0.2, z, 24, 3, 9, 0.7, 0.08, [c[0] * 1.5, c[1] * 1.5, c[2] * 1.5], 12, 0.03, 4);
  };
  /* 龍焰：from = 嘴的位置，d = 單位方向，len = 到落點的距離；每幀呼叫，power 0..1。
   * 三層：貼著嘴的白熱核心、一路膨脹的橘紅火舌、落點往上翻捲的火團與黑煙 */
  fx.fire = function (from, dx, dy, dz, dt, power, len) {
    len = len || 9;
    var want = 150 * dt * power, n = Math.floor(want) + (rnd() < want % 1 ? 1 : 0), i, sp, life, j, hot;
    for (i = 0; i < n; i++) {
      sp = 17 + rnd() * 7; life = Math.min(1.0, len / sp * (0.9 + rnd() * 0.3)); j = 0.09; hot = rnd();
      emit(from.x + dx * 0.3, from.y + dy * 0.3, from.z + dz * 0.3, (dx + (rnd() - 0.5) * j) * sp, (dy + (rnd() - 0.5) * j) * sp, (dz + (rnd() - 0.5) * j) * sp,
        life, 0.28, 0.9 + len * 0.11 + rnd() * 0.5, 1.5, 0.36 + hot * 0.3, 0.04 + hot * 0.08, FLAME, -0.6, 0.25, 0, 0, 0, undefined, (rnd() - 0.5) * 4, 0.08, 0.9);
    }
    want = 70 * dt * power; n = Math.floor(want) + (rnd() < want % 1 ? 1 : 0);
    for (i = 0; i < n; i++) {                       // 核心：只走前半段，偏黃白
      sp = 20 + rnd() * 6; life = Math.min(0.5, len / sp * 0.5); j = 0.04;
      emit(from.x + dx * 0.2, from.y + dy * 0.2, from.z + dz * 0.2, (dx + (rnd() - 0.5) * j) * sp, (dy + (rnd() - 0.5) * j) * sp, (dz + (rnd() - 0.5) * j) * sp,
        life, 0.2, 0.75, 2.6, 1.7, 0.6, FLAME, 0, 0.2, 0, 0, 0, undefined, (rnd() - 0.5) * 4, 0.1, 1.2);
    }
    // 落點：火團貼著地面往外翻、往上竄
    var tx = from.x + dx * len, ty = Math.max(0.15, from.y + dy * len), tz = from.z + dz * len;
    want = 40 * dt * power; n = Math.floor(want) + (rnd() < want % 1 ? 1 : 0);
    for (i = 0; i < n; i++) {
      var a = rnd() * TAU, r = rnd() * 1.1; hot = rnd();
      emit(tx + Math.cos(a) * r, ty + rnd() * 0.3, tz + Math.sin(a) * r, Math.cos(a) * (1 + rnd() * 2.5) + dx * 3, 1.5 + rnd() * 3, Math.sin(a) * (1 + rnd() * 2.5) + dz * 3,
        0.45 + rnd() * 0.4, 0.7, 1.6 + rnd() * 0.9, 1.4, 0.3 + hot * 0.3, 0.03 + hot * 0.06, FLAME, -1.5, 1.4, 0, 0, 0, undefined, (rnd() - 0.5) * 3, 0.1, 1.0);
    }
    if (rnd() < 9 * dt * power) emit(tx + (rnd() - 0.5), ty + 0.6, tz + (rnd() - 0.5), dx * 2, 2 + rnd() * 1.5, dz * 2, 1.6 + rnd() * 0.6, 1.0, 3.2 + rnd() * 1.2, 0.025, 0.022, 0.024, SMOKE, -0.8, 0.9, 0, 0.5, 0, undefined, (rnd() - 0.5), 0.3, 1.3);
    burst(from.x, from.y, from.z, rnd() < 40 * dt * power ? 1 : 0, 10, 22, 0.6, 0.07, [3, 1.5, 0.4], 6, 0.03, 0);
    burst(tx, ty, tz, rnd() < 50 * dt * power ? 1 : 0, 3, 9, 0.7, 0.06, [3, 1.3, 0.3], 9, 0.03, 4);
  };

  /* ====================================================================
   * 初始化 / 更新 / 寫入繪製緩衝
   * ==================================================================== */
  fx.init = function (scene) {
    initParticles(scene);
    initBeams(scene);
    initOrbs(scene);
    initRibbons(scene);
    initCoins(scene);
    if (SG.blood) SG.blood.init(scene);                    // 受光的 3D 血（blood.js）
    fx.ready = true;
  };

  fx.update = function (dt) {
    if (!fx.ready) return;
    var G = SG.game, i;
    stepParticles(dt);
    stepCoins(dt);
    stepSpill(dt);
    if (SG.blood) SG.blood.update(dt);
    for (i = beams.length - 1; i >= 0; i--) {
      var bm = beams[i];
      bm.age += dt; bm.flowPh += dt * bm.flowSpeed;
      bm.scrollPh = (bm.scrollPh + dt * bm.scroll) % 1.28;      // 1.28 公尺 = 跑馬燈亮段的週期（8 節），在這裡繞回去不會跳
      if (bm.age >= bm.life) beams.splice(i, 1);
    }
    stepArcs(dt);
    stepShocks(dt);
    // 光彈的拖尾：沿路灑下細小的火花與偶爾閃一下的星芒
    if (G) for (i = 0; i < G.bolts.length; i++) {
      var b = G.bolts[i];
      if (!b.active) continue;
      if (b.spread) { if (dt > 0) spreadFlight(b, dt); continue; }
      var c = TIER[b.tier], n = 2 + (b.tier > 1 ? 1 : 0);
      for (var k = 0; k < n; k++) {
        var back = rnd() * CFG.boltSpeed * dt, w = 0.5 + rnd() * 0.7;
        emit(b.x - b.dx * back + (rnd() - 0.5) * 0.12, b.y - b.dy * back + (rnd() - 0.5) * 0.12, b.z - b.dz * back + (rnd() - 0.5) * 0.12,
          (rnd() - 0.5) * 1.2 + b.dx * 2, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2 + b.dz * 2, 0.22 + rnd() * 0.3, 0.13 * w, 0.02, c[0] * 1.5 * w, c[1] * 1.5 * w, c[2] * 1.5 * w, GLOW, 1.2, 2, 0, 0, 0, 0, 0, 0.02, 1.2);
      }
      if (rnd() < dt * (10 + b.tier * 8)) emit(b.x, b.y, b.z, (rnd() - 0.5), (rnd() - 0.5), (rnd() - 0.5), 0.3 + rnd() * 0.25, 0.42, 0.05, 2 + c[0], 2 + c[1], 2 + c[2], STAR, 0, 0, 0, 0, 0, rnd() * 1.5, 2);
    }
    // 兩盞跟著特效走的點光源
    for (i = relit.length - 1; i >= 0; i--) if ((relit[i].t -= dt) <= 0) { hitL = Math.max(hitL, relit[i].k); relit.splice(i, 1); }   // 閃電的光會連閃幾下
    hitL = Math.max(0, hitL - dt * 5.5); tipL = Math.max(0, tipL - dt * 6);
    var Wc = SG.wizard;
    if (G && G.charging && Wc && Wc.ready && dt > 0) {
      var tw = Wc.trail, tn2 = tw.length, t1 = tw[Wc.trailHead], t0 = tw[(Wc.trailHead - 1 + tn2) % tn2], td = t1.t - t0.t, ok = td > 0 && t0.t >= 0;
      chargeFx(Wc.tip, G.charge, dt, ok ? (t1.x - t0.x) / td : 0, ok ? (t1.y - t0.y) / td : 0, ok ? (t1.z - t0.z) / td : 0);
    }
    var env = SG.env;
    env.hitLight.intensity = hitL * hitL * 60;
    if (SG.wizard && SG.wizard.ready && !env.spellHold) {     // spellHold：表演借走這盞燈（古龍「龍焰拉霸」的跟拍燈）
      env.spellLight.position.copy(SG.wizard.tip); env.spellLight.position.y += 0.15;
      env.spellLight.color.setRGB(tipC[0], tipC[1], tipC[2]);
      env.spellLight.intensity = 1.2 + tipL * 22;
    }
    // 會噴火的怪物（古龍平常的特殊動作）：外形檔要寫 breath: true，並有 mouth、head 兩個定位點，動作進度在 actHit 之後的一段時間內噴
    //   （只看定位點的話，狼人、守財奴這些表演要用到 mouth 的也會跟著噴火）
    if (G) for (i = 0; i < G.monsters.length; i++) {
      var d = G.monsters[i];
      if (!d.active || d.state !== 0 || !d.act || d.show || !d.C.actHit || !d.C.anchors || !d.C.breath || !d.C.anchors.mouth || !d.C.anchors.head || !d.inst.group.visible) continue;   // 被表演藏起來的不噴
      if (d.def.key === 'miser') continue;  // 守財奴的特殊動作是查看金幣
      if (d.actT < d.C.actHit + 0.02 || d.actT > 0.8) continue;
      SG.kit.anchor(d.C, d.inst, 'mouth', VA); SG.kit.anchor(d.C, d.inst, 'head', VB);
      VB.subVectors(VA, VB).normalize();               // 頭 → 嘴：火焰照嘴的朝向噴，不硬壓往下（壓了就會跟嘴歪掉）
      fx.fire(VA, VB.x, VB.y, VB.z, dt * G.fieldK, 0.75, VB.y < -0.05 ? Math.min(10, (VA.y - 0.2) / -VB.y) : 10);
      env.hitLight.position.set(VA.x + VB.x * 4, 1.5, VA.z + VB.z * 4); env.hitLight.color.setRGB(1.0, 0.45, 0.12);
      hitL = Math.max(hitL, 1.1);
    }
    // 會掉粒子的怪物（妖精的磷光、古樹人胸口飄出的鬼火…）：外形檔可以宣告 trail = { anchor, color:[r,g,b], rate, size,
    //   star（星芒的比例，預設 0.3）, rise（> 0 = 往上飄的速度；預設是往下灑落）, spread（散佈範圍，會乘上體型；預設 0.15 公尺） }
    if (G) for (i = 0; i < G.monsters.length; i++) {
      var m = G.monsters[i], tr = m.active && m.C.trail;
      if (!tr || m.state !== 0 || !m.inst.group.visible || rnd() > tr.rate * dt) continue;
      SG.kit.anchor(m.C, m.inst, tr.anchor, VA);
      var up = tr.rise || 0, sp = tr.spread ? tr.spread * m.size : 0.15;
      emit(VA.x + (rnd() - 0.5) * sp, VA.y + (rnd() - 0.5) * sp, VA.z + (rnd() - 0.5) * sp, (rnd() - 0.5) * 0.3, up ? up * (0.5 + rnd()) : -0.15 - rnd() * 0.3, (rnd() - 0.5) * 0.3,
        0.7 + rnd() * 0.7, tr.size || 0.09, 0.01, tr.color[0], tr.color[1], tr.color[2], rnd() < (tr.star !== undefined ? tr.star : 0.3) ? STAR : GLOW, up ? -0.3 : 0.3, 0.6, 0, 0, 0, rnd() * 1.5, 1.5, 0.1, 1.0);
    }
  };

  fx.build = function (cam) {
    if (!fx.ready) return;
    var G = SG.game, t = SG.time || 0, i;
    mat.uniforms.uTime.value = t; bMat.uniforms.uTime.value = t; oMat.uniforms.uTime.value = t; rMat.uniforms.uTime.value = t;
    rMat.uniforms.uPx.value = mat.uniforms.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / ((SG.gfx && SG.gfx.h) || 720);
    mat.uniforms.uAA.value = SG.gfx && SG.gfx.mobile ? 1 : 0;
    wN = 0; oN = 0; rv = 0; ri = 0;
    particles(true);
    // 魔杖尖端：一點常亮的微光，施法時暴亮
    var Wz = SG.wizard;
    if (Wz && Wz.ready && Wz.group.visible) {
      var tp = Wz.tip, fl = 0.75 + 0.25 * Math.sin(t * 17) * Math.sin(t * 7.3);
      var ck = G && G.charging ? G.charge : 0, ce = ck * ck * (3 - 2 * ck);
      // 集氣中：杖尖原本的光暈與星芒隨著電漿球長大而淡出（那盞燈照樣亮）—— 不然它們蓋在球上，整顆被洗成一片白，看不出亮度的層次
      var tg = tipL * (ck > 0 ? 0.25 : 1), tq = fl * (1 - 0.8 * ce), sq = 1 - 0.85 * ce;
      draw(tp.x, tp.y, tp.z, 0.22 + tg * 0.5, tipC[0] * (1.1 + tg * 3) * tq, tipC[1] * (1.1 + tg * 3) * tq, tipC[2] * (1.1 + tg * 3) * tq, 0, GLOW);
      draw(tp.x, tp.y, tp.z, 0.5, 1.6 * sq, 1.8 * sq, 2.2 * sq, 0, STAR, t * 0.8);
      if (ck > 0) {
        // 集氣中的電漿球：在杖尖越長越大、核越來越白熱（球體網格，跟射出去的是同一顆）+ 一層很淡的光暈
        var cp = 1 + 0.06 * Math.sin(t * 46);
        orb(tp.x, tp.y, tp.z, (0.06 + 0.2 * ce) * cp, 0, 0, -1, 0, 0.37, 0.6 + 0.5 * ce, 0.35 + 0.65 * ce);
        draw(tp.x, tp.y, tp.z, (0.4 + 0.9 * ce) * cp, ARC[0] * (0.03 + 0.04 * ce), ARC[1] * (0.03 + 0.04 * ce), ARC[2] * (0.03 + 0.04 * ce), 0, GLOW);
      }
      // 揮杖的光痕：把杖尖剛走過的路徑接成一道細細的流光，揮得越快越亮；瞄準時慢慢移動不會出現
      var tr = Wz.trail, tn = tr.length, tcol = Wz.castSpread ? ARC : TIER[Wz.castTier || 0];
      for (var q = 0; q < tn - 1; q++) {
        var ta = tr[(Wz.trailHead - q + tn) % tn], tb = tr[(Wz.trailHead - q - 1 + tn) % tn], age = t - ta.t, sdt = ta.t - tb.t;
        if (age > 0.14 || sdt <= 0 || tb.t < 0) break;
        var sx = ta.x - tb.x, sy = ta.y - tb.y, sz = ta.z - tb.z;
        var tk = SG.smooth(2.5, 7, Math.hypot(sx, sy, sz) / sdt) * (1 - age / 0.14);
        if (tk < 0.02) continue;
        tk *= tk * 1.5;
        draw((ta.x + tb.x) / 2, (ta.y + tb.y) / 2, (ta.z + tb.z) / 2, 0.06 * (1 - 0.5 * age / 0.14), (0.5 + tcol[0]) * tk, (0.5 + tcol[1]) * tk, (0.5 + tcol[2]) * tk, 0, SPARK, 0, sx, sy, sz, 2.4);
      }
    }
    // 光彈：拉長的亮核 + 外圈光暈 + 前端的星芒
    if (G) for (i = 0; i < G.bolts.length; i++) {
      var b = G.bolts[i];
      if (!b.active) continue;
      if (b.spread) {
        // 擴散彈：電漿球（球體網格，背風面拖成水滴狀）+ 沿著飛過的路徑拖出的電漿尾跡。
        // 亮度要有層次：只有正中央一小顆白熱的核（畫在球的著色器裡，Bloom 會把它暈開），球身是半透明的，外面一層很淡的光暈（被照亮的空氣）
        var rr = (0.25 + b.tier * 0.028) * Math.min(1, 0.5 + b.age * 7) * (1 + 0.05 * Math.sin(t * 38 + i));
        orb(b.x, b.y, b.z, rr, b.dx, b.dy, b.dz, 1.25, i * 0.137 + 0.1, 1.15, 1.0);
        draw(b.x, b.y, b.z, rr * 5.0, ARC[0] * 0.06, ARC[1] * 0.06, ARC[2] * 0.06, 0, GLOW);
        if (b.tr && b.trN > 1) trail(b, t, rr);
        continue;
      }
      var c = TIER[b.tier], s = 0.3 + b.tier * 0.06, sp = CFG.boltSpeed, grow = Math.min(1, b.age * 9);
      draw(b.x, b.y, b.z, s * 2.6, c[0] * 0.7, c[1] * 0.7, c[2] * 0.7, 0, GLOW);
      draw(b.x - b.dx * 0.55 * grow, b.y - b.dy * 0.55 * grow, b.z - b.dz * 0.55 * grow, s * 0.75, c[0] * 2.6, c[1] * 2.6, c[2] * 2.6, 0, SPARK, 0, b.dx * sp, b.dy * sp, b.dz * sp, 0.055 * grow);
      draw(b.x, b.y, b.z, s * 0.9, 2.5 + c[0], 2.5 + c[1], 2.5 + c[2], 0, GLOW);
      draw(b.x, b.y, b.z, s * 1.9, 1.2 + c[0], 1.2 + c[1], 1.2 + c[2], 0, STAR, t * 6 + i);
    }
    halos(cam);
    particles(false);
    geo.instanceCount = wN;
    send(wN, aP, aC, aV, aS);
    // 電漿球、閃電與尾跡
    oGeo.instanceCount = oN; oMesh.visible = oN > 0;
    send(oN, oA, oB, oC);
    buildArcs();
    rGeo.setDrawRange(0, ri); rMesh.visible = ri > 0;
    if (ri) {
      rPos.updateRange.count = rTan.updateRange.count = rv * 3; rPar.updateRange.count = rCol.updateRange.count = rv * 4; rIdx.updateRange.count = ri;
      rPos.needsUpdate = rTan.needsUpdate = rPar.needsUpdate = rCol.needsUpdate = rIdx.needsUpdate = true;
    }
    // 光束
    var nb = 0;
    for (i = 0; i < beams.length && nb < BMAX; i++) {
      var B = beams[i], j = nb * 4;
      pt(B.a, VA); pt(B.b, VB);
      var kk = B.age / B.life, f = Math.min(1, (1 - kk) / B.fade) * Math.min(1, B.age / 0.05);
      bA.array[j] = VA.x; bA.array[j + 1] = VA.y; bA.array[j + 2] = VA.z; bA.array[j + 3] = B.width;
      bB.array[j] = VB.x; bB.array[j + 1] = VB.y; bB.array[j + 2] = VB.z; bB.array[j + 3] = B.seed;
      bC.array[j] = B.color[0]; bC.array[j + 1] = B.color[1]; bC.array[j + 2] = B.color[2]; bC.array[j + 3] = B.bright * f;
      bK.array[j] = B.type; bK.array[j + 1] = B.wob; bK.array[j + 2] = B.sag; bK.array[j + 3] = B.grow > 0 ? Math.min(1, B.age / B.grow) : 1;
      bE.array[j] = B.flow; bE.array[j + 1] = B.flowPh % 6283.1853; bE.array[j + 2] = B.scrollPh; bE.array[j + 3] = B.marq;
      nb++;
    }
    bGeo.instanceCount = nb;
    send(nb, bA, bB, bC, bK, bE);
    buildCoins(cam);
    buildSpill();
    if (SG.blood) SG.blood.build();
  };

  fx.count = function () { return count; };
})();
