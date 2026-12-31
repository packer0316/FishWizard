/* 月夜狼人的開獎表演「月下狂獵」（SHOWS.werewolf）。掛在 shows.js 的表演系統上，姿勢在 creatures/werewolf.js（m.data.hunt）。
 *
 * 分鏡（七隻獵物約 11 秒，一隻都沒有 7 秒）：
 *   鎖定  被擊中，往後一頓，不倒 —— 壓低身子瞪過來，地上的碎石一顆顆浮起來。鏡頭從高處滑下來，挑一個前面沒有東西擋住的角度，貼到牠面前的低處
 *   長嚎  吸氣蹲到最低，從腳底爆發仰天長嚎：地板裂開、浮石和塵土往四面轟出去，月光繞著牠往上捲。獵物全部被吼得往外滑開、釘在原地
 *   首撲  四肢落地狂奔 → 起跳 → 騰空那一刻慢動作 → 一爪撕開（停格 → 慢動作），帶著煙塵滑行落地
 *   連殺  左爪、右爪、雙爪輪流，一隻接一隻，間隔越來越短、震動越來越重；中爪的當場被掀翻，半空留下還在發光的爪痕
 *   終結  最值錢的那一隻留到最後。安靜半秒，心跳 → 從牠頭上翻過去、半空轉身，慢動作裡縮身、弓背、把雙爪拉滿 → 迎著鏡頭砸下來，地板掀起、獵物被打飛，所有爪痕一個個引爆
 *   收尾  撐在碎石裡抬頭瞪著鏡頭 → 站起來最後一聲長嚎，全身化成月光散掉 → 大獎橫幅
 *
 * 錢：獵物由 take() 挑（跟以前一樣），每撕一隻派一次（payVictim），獵物已經不在就從原地噴金幣（tally）；剩下的倍率由 finish 結清。
 * 時間：d.real 是真實秒數（鏡頭用），sh.t 是演出時間（停格、慢動作時跟著變慢，S.timeK）。punch = 停格 → 慢動作 → 回正。
 * 特效：光帶（ribbon：爪痕、眼睛拖的光、天上落下的月光）與石塊（rock：碎石、翻起的石板）各一個實例化網格、各一次繪製，軌跡都在顯示卡上算，
 *       只有新增的那一刻才更新資料，平常整個不畫。全部是有前後深度的線與塊，不用立在畫面上的大圖片，也沒有光環。 */
(function () {
  'use strict';
  var SG = window.SG, S = SG.shows, K = S.tools, cam = SG.cam, sfx = SG.sfx;
  var rnd = Math.random, TAU = Math.PI * 2, V3 = THREE.Vector3;
  function v3(x, y, z) { return new V3(x || 0, y || 0, z || 0); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ss(a, b, x) { return SG.smooth(a, b, x); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
  function damp(a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); }
  var A1 = v3(), A2 = v3(), A3 = v3(), A4 = v3(), A5 = v3(), DIR = v3(), RT = v3(), UP = v3(0, 1, 0);
  var MOON = [0.36, 0.66, 1.65], HOT = [1.35, 1.9, 3.1], EYE = [2.3, 1.05, 0.20], KEY = [0.60, 0.78, 1.25];

  /* 碎石的顏色跟著每個場景的地板走（反照率） */
  var STONE = { castle: [0.080, 0.070, 0.062], square: [0.200, 0.185, 0.165], shrine: [0.062, 0.068, 0.080], hall: [0.085, 0.066, 0.050], veilmoor: [0.066, 0.060, 0.072], library: [0.300, 0.235, 0.165], street: [0.095, 0.102, 0.100] };

  /* ======================== 光帶與石塊 ======================== */
  var RMAX = 420, SCARS = 64, SEG = 9, KMAX = 110, group = null, ribbons = null, rocks = null, RI = SCARS, SI = 0, KI = 0, now = 0, tail = 0, rDirty = false, kDirty = false;      // 前 SCARS 格留給掛在半空的爪痕，不會被拖尾蓋掉
  function build(scene) {
    if (group) return;
    group = new THREE.Group(); group.name = 'WolfHunt'; group.userData.fx = true; group.visible = false;
    function inst(geo, n) { ['iA', 'iB', 'iC', 'iD'].forEach(function (a) { var b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(a, b); }); geo.instanceCount = n; for (var i = 0; i < n; i++) geo.attributes.iA.array[i * 4 + 3] = -99; return geo; }
    function add(geo, mat, name, order) { var o = new THREE.Mesh(geo, mat); o.name = name; o.frustumCulled = false; o.renderOrder = order; group.add(o); return o; }

    /* ---- 光帶：二次曲線，永遠面向鏡頭 ---- */
    var strip = new THREE.PlaneGeometry(1, 1, SEG, 1), g = new THREE.InstancedBufferGeometry(); g.setIndex(strip.index); g.setAttribute('position', strip.attributes.position);
    var m = new THREE.ShaderMaterial({ name: 'WolfRibbon', transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, uniforms: { uNow: { value: 0 }, uPx: { value: 0.001 } },
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
attribute vec4 iA, iB, iC, iD;                                     // iA 起點、出生的時間；iB 中間往哪彎、壽命；iC 終點、半寬；iD 顏色、種類 + 劃出來花幾秒（小數）
uniform float uNow, uPx; varying vec4 vC; varying vec3 vK;
void main(){
  float age = uNow - iA.w, e = age / max(iB.w, 1e-3), s = position.x + 0.5, kind = floor(iD.w + 0.001), grow = max(iD.w - kind, 0.001);
  if (age < 0.0 || e >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float h = min(age / grow, 1.0); h = 1.0 - (1.0 - h) * (1.0 - h);
  float tail = kind < 0.5 ? pow(clamp((age - grow * 0.7) / max(iB.w - grow * 0.7, 0.01), 0.0, 1.0), 1.5) : 0.0;      // 0 = 劃過去：尾巴追上頭；1 = 一小段一小段接起來的拖尾；2 = 留在半空的爪痕；3 = 一小截飛過去（grow = 這一截多長）
  if (kind > 2.5) { h = 1.0 - pow(1.0 - e, 1.7); tail = h; h = min(h + grow * (1.0 - 0.6 * e), 1.0); }
  float t = mix(tail, h, s); vec3 p = mix(mix(iA.xyz, iB.xyz, t), mix(iB.xyz, iC.xyz, t), t), d = mix(iB.xyz - iA.xyz, iC.xyz - iB.xyz, t) + 1e-5;
  vec4 mv = viewMatrix * vec4(p, 1.0); vec3 dv = (viewMatrix * vec4(d, 0.0)).xyz, sd = cross(dv, mv.xyz); float sl = length(sd); sd = sl > 1e-6 ? sd / sl : vec3(1.0, 0.0, 0.0);
  float shape = kind == 1.0 ? 1.0 - 0.85 * e : pow(max(sin(3.14159 * clamp(t * 0.96 + 0.02, 0.0, 1.0)), 0.0), 0.7) * smoothstep(1.0, 0.86, s);
  if (kind > 2.5) shape = iC.w > 0.05 ? sin(3.14159 * s) * (0.7 + 0.3 * s) : pow(s, 0.8) * sqrt(max(1.0 - pow(s, 8.0), 0.0));      // 寬的兩頭都收細（像風），細的頭亮尾巴淡
  float w = iC.w * shape * (kind == 0.0 || kind > 2.5 ? 1.0 - 0.6 * e : 1.0), wm = uPx * max(-mv.z, 0.1) * 0.8, k = 1.0; if (w < wm) { k = w / wm; w = wm; }
  mv.xyz += sd * position.y * 2.0 * w; gl_Position = projectionMatrix * mv;
  float a = (kind == 0.0 ? mix(0.10, 1.0, s * s) : 1.0) * (kind == 2.0 ? (0.72 + 0.28 * sin(uNow * 9.0 + iA.x * 5.0 + t * 7.0)) * smoothstep(1.0, 0.92, e) * mix(1.0, 0.45, smoothstep(0.0, 0.5, age)) : pow(1.0 - e, kind == 1.0 ? 1.3 : 0.8));
  vC = vec4(iD.rgb, k * a * smoothstep(0.3, 1.2, -mv.z)); vK = vec3(position.y * 2.0, s, e);
}`,
      fragmentShader: `
varying vec4 vC; varying vec3 vK;
void main(){
  float v = vK.x * vK.x, core = exp(-v * 9.0), glow = max(exp(-v * 2.2) - 0.11, 0.0);
  vec3 c = vC.rgb;
  gl_FragColor = vec4(c * glow * 0.75 + (c * 0.55 + dot(c, vec3(0.30, 0.45, 0.25)) * 0.45) * core * 1.15, 0.35 * glow + 0.25 * core) * vC.a;
}` });
    m.userData.onePass = true;
    ribbons = add(inst(g, RMAX), m, 'WolfRibbon', 22);

    /* ---- 石塊：0 = 飛出去的碎石（落地彈一下、滾一下停住），1 = 從地底翻起來的石板，2 = 被吸氣的力量慢慢托離地面 ---- */
    var base = new THREE.DodecahedronGeometry(1, 0), src = base.index ? base.toNonIndexed() : base, q = new THREE.InstancedBufferGeometry(), P = src.attributes.position, seen = {}, i;
    for (i = 0; i < P.count; i++) { var key = [P.getX(i), P.getY(i), P.getZ(i)].map(function (x) { return x.toFixed(2); }).join(), j = seen[key] || (seen[key] = [0.72 + 0.5 * ((i * 37 % 19) / 19), 0.75 + 0.45 * ((i * 53 % 17) / 17), 0.72 + 0.5 * ((i * 29 % 23) / 23)]); P.setXYZ(i, P.getX(i) * j[0], P.getY(i) * j[1], P.getZ(i) * j[2]); }
    src.computeVertexNormals(); q.setAttribute('position', P); q.setAttribute('normal', src.attributes.normal);
    var rm = new THREE.ShaderMaterial({ name: 'WolfRock', fog: false, uniforms: { uNow: { value: 0 }, uGlow: { value: 0 }, uAt: { value: v3() }, uStone: { value: new THREE.Color() } },
      vertexShader: `
attribute vec4 iA, iB, iC, iD;                                     // iA 位置、出生；iB 速度、壽命；iC 三軸大小、種類；iD 轉軸、轉多快（石板 = 傾斜的角度）
uniform float uNow; varying vec3 vN, vW, vP;
vec3 rot(vec3 p, vec3 a, float r){ float c = cos(r), s = sin(r); return p * c + cross(a, p) * s + a * dot(a, p) * (1.0 - c); }
void main(){
  float t = uNow - iA.w, e = t / max(iB.w, 1e-3); if (t < 0.0 || e >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = position * iC.xyz, n = normalize(normal / iC.xyz), c = iA.xyz; float a = iD.w;
  if (iC.w < 0.5) {
    float G = 15.0, fl = iC.y * 0.6, h = max(iA.y - fl, 0.0), t0 = (iB.y + sqrt(iB.y * iB.y + 2.0 * G * h)) / G, u = min(t, t0), b = max(t - t0, 0.0), v1 = 0.32 * (G * t0 - iB.y), roll = 0.16 * (1.0 - exp(-b * 7.0));
    c.xz += iB.xz * (u + roll); c.y = t < t0 ? iA.y + iB.y * t - 0.5 * G * t * t : fl + max(v1 * b - 0.5 * G * b * b, 0.0);
    a = iD.w * (u + roll * 1.5); p *= 1.0 - smoothstep(0.78, 1.0, e);
  } else if (iC.w > 1.5) {
    c.y += iB.y * (1.0 - exp(-1.5 * t)) + sin(uNow * 31.0 + iA.x * 9.0) * 0.012; a = iD.w * t; p *= smoothstep(0.0, 0.12, t);
  } else {
    float up = 1.0 - pow(1.0 - clamp(t / 0.13, 0.0, 1.0), 3.0), over = exp(-t * 9.0) * sin(t * 26.0) * 0.12;
    c += iB.xyz * (up - 1.0 + over) - iB.xyz * smoothstep(0.70, 1.0, e) * 1.15;
  }
  p = rot(p, iD.xyz, a) + c; vN = rot(n, iD.xyz, a); vW = p; vP = position * iC.xyz * 3.0 + iD.xyz * 7.0; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: `
uniform vec3 uStone, uAt; uniform float uGlow; varying vec3 vN, vW, vP;
void main(){
  vec3 n = normalize(vN); float m = max(dot(n, normalize(vec3(0.35, 0.8, 0.5))), 0.0), sky = 0.5 + 0.5 * n.y;
  vec3 d = uAt - vW; float r2 = dot(d, d), near = uGlow / (1.0 + r2 * 0.35), lit = max(dot(n, d) / sqrt(r2 + 1e-4), 0.0);
  float g = sin(vP.x * 5.1 + 2.1 * sin(vP.y * 4.3)) * sin(vP.y * 6.7 + 1.7 * sin(vP.z * 5.9)) * sin(vP.z * 4.9 + 1.9 * sin(vP.x * 6.1)), f = sin(vP.x * 11.3 + 4.0 * g + 2.3 * sin(vP.z * 7.1)) * sin(vP.y * 9.7 + 3.1 * sin(vP.x * 8.3) + vP.z * 3.0);      // 石頭的深淺斑駁
  vec3 S = uStone * (0.92 + 0.36 * g + 0.12 * f);
  vec3 c = S * (vec3(0.34, 0.32, 0.36) * sky + vec3(1.10, 1.02, 1.05) * m) + S * vec3(4.0, 7.0, 15.0) * near * lit + vec3(0.36, 0.66, 1.65) * near * exp(-max(vW.y, 0.0) * 9.0) * 0.5;
  gl_FragColor = vec4(c, 1.0);
}` });
    rocks = add(inst(q, KMAX), rm, 'WolfRock', 0);
    scene.add(group);
  }
  S.wolfInit = build;
  /* 放一條光帶。o = { c 顏色, w 半寬（公尺）, life, grow 幾秒劃完, kind 0 劃過／1 拖尾的一段／2 留著的爪痕, m 亮度, delay }；回傳格子編號 */
  function ribbon(a, mid, b, o) {
    var g = ribbons.geometry.attributes, i = o.kind === 2 ? SI : RI, j = i * 4, c = o.c || HOT, m = o.m === undefined ? 1 : o.m; if (o.kind === 2) SI = (SI + 1) % SCARS; else if (++RI >= RMAX) RI = SCARS;
    g.iA.array[j] = a.x; g.iA.array[j + 1] = a.y; g.iA.array[j + 2] = a.z; g.iA.array[j + 3] = now + (o.delay || 0);
    g.iB.array[j] = mid.x; g.iB.array[j + 1] = mid.y; g.iB.array[j + 2] = mid.z; g.iB.array[j + 3] = o.life || 0.4;
    g.iC.array[j] = b.x; g.iC.array[j + 1] = b.y; g.iC.array[j + 2] = b.z; g.iC.array[j + 3] = o.w || 0.05;
    g.iD.array[j] = c[0] * m; g.iD.array[j + 1] = c[1] * m; g.iD.array[j + 2] = c[2] * m; g.iD.array[j + 3] = (o.kind || 0) + clamp(o.grow || 0.002, 0.002, 0.95); rDirty = true; return i;
  }
  function snuff(i, sec) { var g = ribbons.geometry.attributes, j = i * 4; g.iB.array[j + 3] = Math.max(0.05, now - g.iA.array[j + 3] + sec); rDirty = true; }      // 這條再過 sec 秒就熄
  function rock(x, y, z, vx, vy, vz, sx, sy, sz, life, kind, ax, ay, az, spin) {
    var g = rocks.geometry.attributes, j = KI * 4, l = Math.hypot(ax, ay, az) || 1; KI = (KI + 1) % KMAX;
    g.iA.array[j] = x; g.iA.array[j + 1] = y; g.iA.array[j + 2] = z; g.iA.array[j + 3] = now; g.iB.array[j] = vx; g.iB.array[j + 1] = vy; g.iB.array[j + 2] = vz; g.iB.array[j + 3] = life;
    g.iC.array[j] = sx; g.iC.array[j + 1] = sy; g.iC.array[j + 2] = sz; g.iC.array[j + 3] = kind; g.iD.array[j] = ax / l; g.iD.array[j + 1] = ay / l; g.iD.array[j + 2] = az / l; g.iD.array[j + 3] = spin; kDirty = true;
  }
  function fxStep(dt) {
    var q = ['iA', 'iB', 'iC', 'iD'], i, u = ribbons.material.uniforms; now += dt; u.uNow.value = rocks.material.uniforms.uNow.value = now; u.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / ((SG.gfx && SG.gfx.h) || 720);
    rocks.material.uniforms.uGlow.value *= Math.exp(-1.5 * dt);
    for (i = 0; i < 4; i++) { if (rDirty) ribbons.geometry.attributes[q[i]].needsUpdate = true; if (kDirty) rocks.geometry.attributes[q[i]].needsUpdate = true; } rDirty = kDirty = false;
  }
  function fxOff() { var a = ribbons.geometry.attributes.iA, b = rocks.geometry.attributes.iA, i; for (i = 0; i < RMAX; i++) a.array[i * 4 + 3] = -99; for (i = 0; i < KMAX; i++) b.array[i * 4 + 3] = -99; a.needsUpdate = b.needsUpdate = true; group.visible = false; }

  /* ======================== 特效組件 ======================== */
  /* 吸氣時碎石一顆一顆離地（回傳格子編號）；爆發那一刻 blast 把它們從浮著的地方往四面轟出去 */
  function hover(d, n, R) {
    for (var i = 0; i < n; i++) { var a = rnd() * TAU, r = R * (0.35 + 0.65 * rnd()), s = 0.05 + 0.11 * rnd() * rnd(); d.lev.push(KI); rock(d.pos.x + Math.sin(a) * r, 0.04, d.pos.z + Math.cos(a) * r, 0, 0.5 + 1.3 * rnd(), 0, s, s * (0.6 + 0.4 * rnd()), s * (0.7 + 0.5 * rnd()), 6, 2, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, (rnd() - 0.5) * 5); }
  }
  function blast(d, sp) {
    var g = rocks.geometry.attributes, A = g.iA.array, B = g.iB.array, n, j, dx, dz, l;
    for (n = 0; n < d.lev.length; n++) {
      j = d.lev[n] * 4; if (g.iC.array[j + 3] < 1.5) continue; A[j + 1] += B[j + 1] * (1 - Math.exp(-1.5 * (now - A[j + 3]))); dx = A[j] - d.pos.x; dz = A[j + 2] - d.pos.z; l = Math.hypot(dx, dz) || 1;
      var v = sp * (0.6 + 0.7 * rnd()); A[j + 3] = now; B[j] = dx / l * v; B[j + 1] = 1.5 + 3 * rnd(); B[j + 2] = dz / l * v; B[j + 3] = 1.6 + 0.6 * rnd(); g.iC.array[j + 3] = 0; g.iD.array[j + 3] = (rnd() - 0.5) * 30;
    }
    d.lev.length = 0; kDirty = true;
  }
  /* 一道塵土：貼著地往 a 的方向噴，每一道長短、快慢都不一樣。lum = 多亮（被月光照到的塵土比較亮） */
  var DUST = [1, 1.03, 1.2];      // 塵土的顏色：開演時依場景的地板調（淺色大理石上不能是一團黑煙）
  function dustJet(x, z, a, sp, n, size, lum) {
    lum = lum || 0.105;
    for (var i = 0; i < n; i++) {
      var b = a + (rnd() - 0.5) * 0.45, v = sp * (0.35 + 0.85 * rnd()), r = 0.2 + rnd() * 0.5, sz = (0.4 + 0.35 * rnd()) * size;
      SG.fx.emit(x + Math.sin(b) * r, 0.12 + rnd() * 0.12, z + Math.cos(b) * r, Math.sin(b) * v, 0.3 + rnd() * 1.1, Math.cos(b) * v, 0.8 + rnd() * 0.8, sz, sz * (2.3 + rnd()), lum * DUST[0], lum * DUST[1], lum * DUST[2], SG.fx.S.SMOKE, -0.05, 2.4, 0, 0.36, 0, rnd() * TAU, (rnd() - 0.5) * 1.2, 0.12, 1.5);
    }
  }
  function chips(x, z, n, sp, up, size) {
    for (var i = 0; i < n; i++) { var a = rnd() * TAU, v = sp * (0.3 + 0.8 * rnd()), s = size * (0.28 + 1.25 * Math.pow(rnd(), 3)); rock(x + Math.sin(a) * 0.35, 0.1, z + Math.cos(a) * 0.35, Math.sin(a) * v, up * (0.45 + 0.75 * rnd()), Math.cos(a) * v, s, s * (0.55 + 0.5 * rnd()), s * (0.7 + 0.5 * rnd()), 1.5 + rnd() * 0.8, 0, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, (rnd() - 0.5) * 26); }
  }
  /* 地板的裂縫：從 (x, z) 往外竄的折線，長短不一，貼著地 */
  function cracks(x, z, n, R, life, w) {
    var a0 = rnd() * TAU;
    for (var i = 0; i < n; i++) {
      var a = a0 + (i + 0.7 * rnd()) / n * TAU, r = R * (0.45 + 0.75 * rnd());
      SG.fx.arc({ a: { x: x + Math.sin(a) * 0.25, y: 0.05, z: z + Math.cos(a) * 0.25 }, b: { x: x + Math.sin(a) * r, y: 0.05, z: z + Math.cos(a) * r }, color: MOON, width: w, life: life * (0.7 + 0.5 * rnd()), grow: 0.10 + 0.06 * rnd(), rough: 0.20, branch: 2 + (rnd() * 3 | 0), restrike: 0, taper: true, flat: true, bright: 0.8, fade: 0.8, flash: 1.0 });
    }
  }
  /* 繞著牠往上捲的月光：每一條是一小段螺旋，半徑、高度、快慢都不一樣。大多寬而淡（像風），少數細而亮 */
  function swirl(x, z, n, R, y0, y1) {
    for (var i = 0; i < n; i++) {
      var a = rnd() * TAU, s = 1.5 + 0.6 * rnd(), r = R * (0.75 + 0.75 * rnd()), y = y0 + (y1 - y0) * rnd(), h = 0.5 + 0.9 * rnd(), q = r * 1.12, m = (r + q) / 2 / Math.cos(s / 2), thin = rnd() < 0.3;
      A1.set(x + Math.sin(a) * r, y, z + Math.cos(a) * r); A2.set(x + Math.sin(a + s / 2) * m, y + h * 0.4, z + Math.cos(a + s / 2) * m); A3.set(x + Math.sin(a + s) * q, y + h, z + Math.cos(a + s) * q);
      ribbon(A1, A2, A3, { c: MOON, m: thin ? 0.55 + 0.3 * rnd() : 0.10 + 0.12 * rnd(), w: thin ? 0.012 + 0.012 * rnd() : 0.09 + 0.13 * rnd(), life: 0.40 + 0.25 * rnd(), grow: 0.55 + 0.3 * rnd(), kind: 3 });
    }
  }
  /* 月光一道一道從天上劈下來，落在 (x, z) 附近（方向都差不多，才像同一輪月亮照下來的） */
  function moonRain(x, z, n, R, spread, w) {
    for (var i = 0; i < n; i++) {
      var a = rnd() * TAU, r = R * Math.sqrt(rnd()), h = 9 + rnd() * 4, tilt = 2.2 + rnd() * 0.5; A1.set(x + Math.sin(a) * r, 0.05, z + Math.cos(a) * r);
      A2.set(A1.x + tilt, h, A1.z - tilt * 0.7); A3.copy(A1).lerp(A2, 0.5); A3.x += (rnd() - 0.5) * 0.8;
      ribbon(A2, A3, A1, { c: rnd() < 0.4 ? HOT : MOON, m: 0.35 + 0.5 * rnd(), w: w * (0.35 + 0.8 * rnd()), life: 0.40 + 0.3 * rnd(), grow: 0.14 + 0.22 * rnd(), kind: 3, delay: rnd() * spread });
    }
  }
  /* 從嘴裡往上衝開的聲浪：寬而淡的氣流夾著細亮的光絲，往外彎，長短、角度都不一樣 */
  function roarRays(p, n, L) {
    for (var i = 0; i < n; i++) {
      var wide = i % 2, a = rnd() * TAU, e = 0.25 + 1.15 * rnd(), l = L * (0.45 + 0.75 * rnd()); A1.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      A2.copy(p).addScaledVector(A1, 0.35 + 0.5 * rnd()); A3.copy(p).addScaledVector(A1, l * 0.6); A3.y += l * 0.22; A3.x += (rnd() - 0.5) * l * 0.3; A3.z += (rnd() - 0.5) * l * 0.3; A4.copy(p).addScaledVector(A1, l); A4.y -= l * 0.12;
      ribbon(A2, A3, A4, { c: MOON, m: wide ? 0.12 + 0.16 * rnd() : 0.45 + 0.6 * rnd(), w: wide ? 0.08 + 0.14 * rnd() : 0.010 + 0.022 * rnd() * rnd(), life: 0.35 + 0.40 * rnd(), grow: wide ? 0.45 + 0.35 * rnd() : 0.2 + 0.35 * rnd(), kind: 3, delay: rnd() * 0.12 });
    }
  }
  /* 爪痕：四道有前後深度的弧，順著揮爪的方向從 DIR 的這一側（sg）斜斜劃過 C，粗細不一、頭亮尾淡、劃過就散。留下的三道細痕掛在半空，記在 d.scars，最後一起引爆 */
  var THICK = [0.75, 1.25, 1.0, 0.5];
  function claws(d, C, sg, L, k, life) {
    var i, o, j, n = 4, W;
    A4.copy(RT).multiplyScalar(sg);
    for (i = 0; i < n; i++) {
      o = (i - (n - 1) / 2) * 0.21 * L; j = 0.82 + 0.30 * rnd(); W = Math.min(L, 2) * THICK[i] * (0.85 + 0.3 * rnd());
      A1.copy(C).addScaledVector(A4, 0.70 * L * j + o * 0.42).addScaledVector(UP, 0.52 * L * j - o * 0.9).addScaledVector(DIR, -0.42 * L); A3.copy(C).addScaledVector(A4, -0.72 * L * j + o * 0.42).addScaledVector(UP, -0.44 * L * j - o * 0.9).addScaledVector(DIR, -0.30 * L); A2.copy(C).addScaledVector(A4, o * 0.5).addScaledVector(UP, 0.10 * L - o * 0.9).addScaledVector(DIR, 0.95 * L);
      A1.y = Math.max(A1.y, 0.08); A3.y = Math.max(A3.y, 0.08); var late = 0.012 * i;
      ribbon(A1, A2, A3, { c: MOON, m: 0.22 * k, w: 0.085 * W * k, life: life * 0.7, grow: 0.07, delay: late });
      ribbon(A1, A2, A3, { c: HOT, m: 0.95, w: 0.034 * W * k, life: life, grow: 0.06, delay: late });
      if (i < 3) {                                            // 留下的短痕：縮到中心附近、靠緊一點，看得出是爪子撕開的
        o = (i - 1) * 0.17; A1.lerp(C, 0.58).addScaledVector(UP, -o * 0.7).addScaledVector(A4, o * 0.4); A3.lerp(C, 0.58).addScaledVector(UP, -o * 0.7).addScaledVector(A4, o * 0.4); A2.lerp(C, 0.66).addScaledVector(UP, -o * 0.7).addScaledVector(A4, o * 0.4);
        d.scars.push({ i: ribbon(A1, A2, A3, { c: MOON, m: 0.75, w: 0.030, life: 9, grow: 0.06, kind: 2, delay: late }), x: C.x, y: C.y, z: C.z, lead: i === 1 });
      }
    }
  }
  /* 命中的閃光：燈放高、放遠一點，照亮一整片，不要把近處的東西打成死白 */
  function flare(p, k) { var L = SG.env.hitLight; L.position.set(p.x, p.y + 3.6, p.z + 2.6); L.color.setRGB(0.5, 0.7, 1.0); SG.fx.hitFlash(k); }
  /* 擊殺的爆光平常是給遠鏡頭看的；這裡鏡頭近、又停格慢動作，光團縮小、快一點熄，才看得到爪痕和動作 */
  function dim(fn, a, b, g) {
    var fx = SG.fx, glow = fx.glow, flash = fx.hitFlash; g = g || 1; fx.glow = function (x, y, z, p, q, life, c) { glow(x, y, z, p * 0.4 * g, q * 0.4 * g, life * 0.45, c); }; fx.hitFlash = function (k) { flash(k * 0.35 * g); };
    try { fn(a, b); } finally { fx.glow = glow; fx.hitFlash = flash; }
  }

  /* ======================== 時間、鏡頭 ======================== */
  /* 打擊感：停格 stop 秒 → slow 秒的慢動作（k = 時間倍率），尾巴平順地回到正常 */
  function punch(d, stop, slow, k) { d.stop = Math.max(d.stop, stop); if (slow) { d.slow = d.slowT = slow; d.slowK = k; } }
  function jolt(d, k, roll, push) { d.shake = Math.max(d.shake, k); d.rollV += roll || 0; d.pushV += push || 0; }      // 震、歪一下、往前頂一下
  function clock(sh, dt) {
    var d = sh.data, own = K.cineOwner() === sh && !S.solo;
    d.real = dt / (S.timeK < 1 && S.timeK > 0 ? S.timeK : 1);
    if (d.stop > 0) d.stop -= d.real; else if (d.slow > 0) d.slow -= d.real;
    if (own) S.timeK = d.stop > 0 ? 0.03 : d.slow > 0 ? lerp(1, d.slowK, ss(0, 0.35, d.slow / d.slowT)) : 1; else if (d.owned) S.timeK = 1;
    d.owned = own;
  }
  /* 站到離 C 有 dist 遠、從玩家方向偏 ang（弧度，正 = 往場地中央那一側）的地方。場地只烘了玩家這一側看得到的面，所以不繞到背後；太靠近玩家時往旁邊挪，距離不變 */
  function stand(d, C, dist, ang, y) {
    dist *= Math.pow(Math.max(1, d.gs / 1.325), 0.7);        // 距離是照體型 1.25 調的；牠變大，鏡頭就跟著退，腳和爪子才不會被切掉（少退一點，看得出變大）
    var a = Math.atan2(cam.home.pos.x - C.x, cam.home.pos.z - C.z) + ang * d.camS, x = C.x + Math.sin(a) * dist, z = C.z + Math.cos(a) * dist;
    if (z > 5.4) { z = 5.4; var dz = z - C.z, s = Math.sin(a) * d.camS >= 0 ? d.camS : -d.camS; x = C.x + s * Math.sqrt(Math.max(0, dist * dist - dz * dz)); }
    d.cp.set(clamp(x, -11.5, 11.5), Math.max(1.25, y), z);
  }
  /* 挑鏡位：從哪個角度、多近看站在 C 的狼人，前面最空。D0 → D1 = 最遠、最近的距離；獵物圍得緊就鑽到圈子裡面拍。結果記在 camS（哪一側）、camA（偏多少）、camD（距離） */
  function clearest(sh, C, D0, D1) {
    var d = sh.data, best = 1e9, a, s, i, o, c, dx, dz, along, off, D, L, near, bs = 1, ba = 0.3; d.camD = D0;
    for (D = D0; D >= D1 - 0.01; D -= 0.9) for (s = -1; s <= 1; s += 2) for (a = 0.05; a < 1.0; a += 0.1) {
      d.camS = s; stand(d, C, D, a, 1.5); c = 0.35 * a + 0.12 * (D0 - D) + (s === (C.x > 0 ? -1 : 1) ? 0 : 0.12); dx = d.cp.x - C.x; dz = d.cp.z - C.z; L = Math.hypot(dx, dz); dx /= L; dz /= L;
      for (i = 0; i < SG.game.monsters.length; i++) {
        o = SG.game.monsters[i]; if (!o.active || o === sh.m) continue; along = (o.x - C.x) * dx + (o.z - C.z) * dz; off = Math.abs((o.x - C.x) * dz - (o.z - C.z) * dx); near = L - along;
        if (Math.abs(near) < 1 && off < 1) c += 4;            // 鏡頭會塞進牠身體裡
        else if (along > 0.3 && near > 0.3) c += 3 * (1 - ss(0.65, 1.15, off / (1.6 * near / L + 0.6 * o.size + 0.25)));      // 擋在前面：越靠近鏡頭看起來越大
        else if (along <= 0.3 && along > -6) c += 0.5 * (1 - ss(0.3, 1.5, off));      // 剛好疊在牠背後
      }
      if (c < best) { best = c; bs = s; ba = a; d.camD = D; }
    }
    d.camS = bs; d.camA = ba;
  }
  function look(d, x, y, z, fov, om) { d.ct.set(x, y, z); d.fov = fov; d.om = om; }
  function camera(sh) {
    var d = sh.data, c = d.cam, dt = Math.min(d.real, 0.05), t = d.clock, i, h;
    if (!c) { cam.getWorldDirection(A1); c = d.cam = { p: cam.position.clone(), v: v3(), q: cam.position.clone().addScaledVector(A1, cam.position.distanceTo(d.pos)), qv: v3(), f: cam.fov }; sh.camShot = { pos: v3().copy(c.p), tgt: v3().copy(c.q), fov: c.f, roll: 0 }; }
    K.camSpring(c.p, c.v, d.cp, d.om, dt); K.camSpring(c.q, c.qv, d.ct, d.om * 1.25, dt); c.f += (d.fov - c.f) * (1 - Math.exp(-dt * 4));
    d.shake *= Math.exp(-6.5 * dt); d.rollV += (-d.roll * 130 - d.rollV * 13) * dt; d.roll += d.rollV * dt; d.pushV += (-d.push * 150 - d.pushV * 15) * dt; d.push += d.pushV * dt;
    var s = sh.camShot, k = d.shake * 0.17, hand = 0.022;                   // 手持的細微晃動 + 命中的震動
    s.pos.copy(c.p); s.tgt.copy(c.q); A1.subVectors(c.q, c.p).normalize(); s.pos.addScaledVector(A1, d.push);
    s.pos.x += k * Math.sin(t * 71) + hand * Math.sin(t * 1.9); s.pos.y += k * Math.sin(t * 83 + 1) * 0.9 + hand * Math.sin(t * 2.3 + 2); s.tgt.x += k * 0.7 * Math.sin(t * 59 + 2); s.tgt.y += k * 0.7 * Math.sin(t * 67 + 4);
    s.fov = c.f; s.roll = d.roll + k * 0.12 * Math.sin(t * 49);
    var solo = d.ph === 'lock' || d.ph === 'howl' || d.ph === 'sky' || d.ph === 'dive' || d.ph === 'rise';      // 拍牠一隻的鏡頭：路過的怪物擋在前面、疊在背後的都先藏起來；獵物一定看得到
    K.camOccluders(sh, c.p, c.q, K.cineOwner() === sh && !d.done, solo ? 0.8 : 3, solo);
    if (d.hid) for (i = d.hid.length - 1; i >= 0; i--) { h = d.hid[i]; if (sh.victims.indexOf(h) >= 0) { h.inst.group.visible = true; d.hid.splice(i, 1); } }
  }
  /* 跟拍燈：月光色，從鏡頭這一側的斜上方打在牠身上（借用魔杖那盞，表演期間不能施法，它閒著） */
  function light(sh) {
    var E = SG.env, L = E.spellLight, d = sh.data, dt = d.real; if (!L || K.cineOwner() !== sh) return;
    if (!E.spellHold) { E.spellHold = true; d.lk = 0; } L.distance = 22; L.color.setRGB(KEY[0], KEY[1], KEY[2]);
    d.lk = damp(d.lk, 1, 3, dt); d.ls = damp(d.ls, d.camS, 6, dt); d.boost = damp(d.boost, 0, 4.5, dt);
    A1.subVectors(cam.position, d.pos); A1.y = 0; A1.normalize(); A2.crossVectors(UP, A1);
    L.position.copy(d.pos).addScaledVector(A1, 3.0).addScaledVector(A2, 2.4 * d.ls); L.position.y = d.pos.y + 4.4; L.intensity = (30 + 26 * d.boost) * d.lk;
  }

  /* ======================== 劇本 ======================== */
  /* 長嚎把獵物往外轟退 L 公尺（kx／kz = 走路的位置之外再加一段；朝向不變） */
  function shove(d, o, dx, dz, L, dur) { var l = Math.hypot(dx, dz) || 1; d.moved.push({ o: o, id: o.id, x: dx / l * L, z: dz / l * L, t: 0, dur: dur, yaw: o.yaw, ax: o.kx, az: o.kz }); }
  /* 中爪的反應，哪一種怪物都通用：整隻被打得往 (dx, dz) 掀倒、離地、滑出去（用 flight 接管位置與傾斜），撐過死亡動畫剛開始、身體還站得直的那一小段，再平順地交還。
     跟著真實時間走，慢動作裡也看得到牠正在倒；倒地的動畫也補快一點，不會等慢動作結束才開始 */
  function crush(d, o, dx, dz, L, tilt) {
    var l = Math.hypot(dx, dz) || 1, c = Math.cos(o.yaw), s = Math.sin(o.yaw); dx /= l; dz /= l; tilt *= 1.25 - 0.25 * Math.min(o.size, 2);
    var f = { x: o.x, y: o.y, z: o.z, yaw: o.yaw, pitch: 0, roll: 0 }; o.data.flight = f;
    d.moved.push({ o: o, id: o.id, f: f, x: dx * L, z: dz * L, t: -0.05, dur: 1.35, x0: o.x, y0: o.y, z0: o.z, px: tilt * (dx * s + dz * c), pz: -tilt * (dx * c - dz * s) });
  }
  function slide(d, dt) {
    for (var i = d.moved.length - 1; i >= 0; i--) {
      var p = d.moved[i], o = p.o, k, h, a; if (!o.active || o.id !== p.id || (!p.f && o.state)) { d.moved.splice(i, 1); continue; }
      if (!p.f) { p.t += dt; k = 1 - Math.pow(1 - clamp(p.t / p.dur, 0, 1), 3); o.kx = p.ax + p.x * k; o.kz = p.az + p.z * k; o.yaw = p.yaw; continue; }
      p.t += d.real; k = 1 - Math.pow(1 - clamp(p.t / 0.7, 0, 1), 3); h = clamp(p.t / 0.55, 0, 1); a = ss(0, 0.20, p.t) * (1 - ss(0.50, p.dur, p.t));
      p.f.x = p.x0 + p.x * k; p.f.z = p.z0 + p.z * k; p.f.y = p.y0 + 1.5 * h * (1 - h); p.f.pitch = p.px * a; p.f.roll = p.pz * a; if (o.state === 1) o.dieT += Math.max(0, 0.9 * d.real - dt);
      if (p.t >= p.dur) { o.data.flight = null; d.moved.splice(i, 1); }
    }
  }
  function gone(q) { return !(q.v.active && q.v.id === q.id && q.v.state === 0); }
  function aimAt(d, q) { if (gone(q)) return q.at; var h = q.v.hw[0]; if (h) q.at.set(h[0], h[1], h[2]); else q.at.set(q.v.x, q.v.y + 1, q.v.z); return q.at; }
  function to(d, ph) { d.ph = ph; d.t0 = d.sh.t; d.ev = 0; }
  /* 撕中：派彩、爪痕、停格 */
  function hit(sh, q, big) {
    var d = sh.data, fx = SG.fx, G = SG.game, live = !gone(q), C = A5.copy(aimAt(d, q)), n = d.done1++, L = clamp(1.0 + 0.36 * (live ? q.v.size * (q.v.C.height || 1) : 2), 1.35, 2.7) * (big ? 1.35 : 1);
    DIR.set(Math.sin(d.yaw), 0, Math.cos(d.yaw)); RT.set(Math.cos(d.yaw), 0, -Math.sin(d.yaw));
    sfx.play('claw', { x: C.x, y: C.y, z: C.z, pitch: 1.06 - 0.03 * n, gain: 1 + 0.08 * n }); sfx.play('slam', { x: C.x, y: C.y, z: C.z, gain: 0.34 + 0.08 * n, pitch: 1.25 - 0.05 * n });
    claws(d, C, d.side, L, 1 + 0.06 * n, big ? 0.15 : d.i ? 0.32 : 0.20);      // 慢動作拉得越長，壽命給得越短，才不會停在那裡不動
    fx.nova(C.x, C.y, C.z, 1.1 + 0.12 * n, MOON, { n: 0.55, up: 0.8, puff: false });
    for (var i = 0; i < 9; i++) {                           // 沿著爪子的方向甩出去的碎光
      A1.copy(DIR).multiplyScalar(0.8 + rnd()).addScaledVector(RT, -d.side * (0.5 + 1.2 * rnd())).addScaledVector(UP, (rnd() - 0.35) * 1.2); var l = 1.0 + 1.7 * rnd();
      A2.copy(C).addScaledVector(A1, 0.15); A3.copy(C).addScaledVector(A1, l * 0.45); A3.y += 0.18 * l; A4.copy(C).addScaledVector(A1, l * 0.85);
      ribbon(A2, A3, A4, { c: HOT, m: 0.5 + 0.6 * rnd(), w: 0.016 + 0.022 * rnd(), life: 0.24 + 0.22 * rnd(), grow: 0.09 });
    }
    d.boost = 1; G.shake = Math.max(G.shake, 0.5 + 0.09 * n);
    if (live) { dim(K.payVictim, sh, q.v); if (big) crush(d, q.v, -DIR.x + 0.45 * RT.x, -DIR.z + 0.45 * RT.z, 1.9, 0.95); else crush(d, q.v, DIR.x - 0.8 * d.side * RT.x, DIR.z - 0.8 * d.side * RT.z, 1.0, 0.65); } else K.tally(sh, { hw: [[C.x, Math.max(1, C.y), C.z]] }, q.odds);
    flare(C, 1.3 + 0.1 * n);
  }
  /* 腳落地：塵土順著衝的方向噴，碎石彈起來 */
  function thud(d, k) {
    var x = d.pos.x, z = d.pos.z, i; sfx.play('fall.heavy', { x: x, y: 0, z: z, gain: 0.5 + 0.3 * k, pitch: 1.1 - 0.1 * k });
    for (i = 0; i < 3 + 2 * k; i++) dustJet(x, z, d.yaw + (rnd() - 0.5) * 2.4, 3.5 + 3 * k, 2, 0.8 + 0.3 * k);
    chips(x, z, Math.round(3 + 4 * k), 2.2 + 1.5 * k, 3 + 1.2 * k, 0.07 + 0.03 * k); jolt(d, 0.35 * k + 0.15, 0, 0); SG.game.shake = Math.max(SG.game.shake, 0.22 * k);
  }
  /* 往下一隻去。first = 第一隻（先四足狂奔）；最後一隻走 coil */
  function next(sh) {
    var d = sh.data; d.i++; d.from.copy(d.pos); d.yaw0 = d.yaw;
    if (d.i >= d.order.length - 1) { d.q = d.order[d.i] || null; to(d, 'coil'); clearest(sh, d.pos, 5.9, 5.0); sfx.play('heartbeat'); sfx.duck(-9, 0.9); return; }
    d.q = d.order[d.i]; d.side = -d.side; d.style = d.i % 3 === 2 ? 1 : 0; aimAt(d, d.q);
    if (d.i === 0) { to(d, 'drop'); return; }
    launch(sh);
  }
  function launch(sh) {
    var d = sh.data, q = d.q, C = aimAt(d, q), dl = Math.hypot(C.x - d.pos.x, C.z - d.pos.z); d.from.copy(d.pos); d.yaw0 = d.yaw;
    d.dur = clamp(dl / 21, d.i ? 0.22 : 0.34, 0.42) * (1 - 0.075 * Math.min(5, d.i)); d.arc = 0.30 + 0.09 * dl + (d.i ? 0 : 0.35); to(d, 'go');
    sfx.play('pounce', { x: d.pos.x, y: 1, z: d.pos.z, pitch: 1 + 0.03 * d.i }); dustJet(d.pos.x, d.pos.z, d.yaw + Math.PI, 4.5, 4, 0.9); chips(d.pos.x, d.pos.z, 3, 2, 3, 0.07);
  }
  /* 揮爪時身體要停在哪：爪子搆得到目標的中心；目標矮就貼地俯身，飛著就騰空 */
  function reachTo(d, q, out) {
    var C = aimAt(d, q), a = Math.atan2(C.x - d.from.x, C.z - d.from.z), r = 1.12 * d.gs; if (Math.hypot(C.x - d.from.x, C.z - d.from.z) < 0.3) a = d.yaw;
    d.want = a; return out.set(C.x - Math.sin(a) * r, Math.max(0, C.y - 1.42 * d.gs), C.z - Math.cos(a) * r);
  }

  S.SHOWS.werewolf = {
    title: '月下狂獵', grade: [0.72, 0.88, 1.35, 0.5], camK: 0.7,
    start: function (sh) {
      var m = sh.m, d = sh.data, i, s, left, px = m.x, pz = m.z, top = null;
      K.take(sh, SG.game.near(m.x, m.z, 14), 7, Math.round(m.def.odds * 0.4));
      // 最值錢的（同分挑站在地上的）留到最後，其他的每次都挑離自己最近的下一隻
      left = sh.victims.slice(); left.forEach(function (v) { if (!top || v.def.odds + (v.fly ? 0 : 0.5) > top.def.odds + (top.fly ? 0 : 0.5)) top = v; });
      if (top) left.splice(left.indexOf(top), 1);
      d.order = [];
      while (left.length) {
        var bi = 0, bd = 1e9; for (i = 0; i < left.length; i++) { var dd = Math.hypot(left[i].x - px, left[i].z - pz); if (dd < bd) { bd = dd; bi = i; } }
        var v = left.splice(bi, 1)[0]; d.order.push({ v: v, id: v.id, odds: v.def.odds, at: v3(v.x, v.y + 1, v.z) }); px = v.x; pz = v.z;
      }
      if (top) d.order.push({ v: top, id: top.id, odds: top.def.odds, at: v3(top.x, top.y + 1, top.z) });
      sh.victims.forEach(function (o) { o.data.slow = 0.3; });

      d.sh = sh; d.gs = m.size * 1.06; d.i = -1; d.side = -1; d.style = 0; d.done1 = 0; d.hang = 0; d.scars = []; d.pos = v3(m.x, m.y, m.z); d.from = d.pos.clone(); d.to = d.pos.clone(); d.yaw = m.yaw; d.want = m.yaw;
      d.stop = d.slow = 0; d.slowT = 1; d.slowK = 1; d.real = 0; d.clock = 0; d.shake = d.roll = d.rollV = d.push = d.pushV = 0; d.lk = d.boost = 0; d.cp = v3(); d.ct = v3(); d.fov = 40; d.om = 3; d.camS = m.x > 0 ? -1 : 1; d.eye = [v3(), v3()]; d.eyeOn = false; d.sweat = 0;
      d.lev = []; d.moved = []; d.eyePt = v3(); d.home = Math.atan2(cam.home.pos.x - m.x, cam.home.pos.z - m.z);
      m.data.flight = { x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: 0, roll: 0 }; m.data.slow = 1e-4; m.act = 0; m.actT = 0;
      d.hu = m.data.hunt = { a: 'jolt', b: 'glare', k: 0, lag: 0.12, side: 1, howl: 0, air: 0, fast: 1.6, run: 0, runK: 0, slip: 0, look: d.eyePt, lookK: 0, shake: 0 };
      s = STONE[SG.worlds.current] || STONE.castle; rocks.material.uniforms.uStone.value.setRGB(s[0], s[1], s[2]); for (i = 0; i < 3; i++) DUST[i] = 0.45 * [1, 1.03, 1.2][i] + 0.55 * s[i] / 0.07;
      clearest(sh, d.pos, 6.2, 4.4); d.ls = d.camS; group.visible = true; to(d, 'lock'); sfx.play('night.wind'); jolt(d, 0.5, 0, 0);
    },
    cleanup: function (sh) {
      var d = sh.data, m = sh.m; S.timeK = 1; sh.camShot = null; if (SG.env.spellHold) { SG.env.spellHold = false; SG.env.spellLight.distance = 9; }
      if (m.active && m.state === 0) { m.data.flight = null; m.data.slow = 0; m.data.hunt = null; m.act = 0; }      // 還活著（中途被收掉）：還給平常的動作
      for (var i = 0; i < d.scars.length; i++) snuff(d.scars[i].i, 0.3);
      for (i = 0; i < d.moved.length; i++) if (d.moved[i].f && d.moved[i].o.id === d.moved[i].id && d.moved[i].o.data.flight === d.moved[i].f) d.moved[i].o.data.flight = null;
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, hu = d.hu, fx = SG.fx, G = SG.game, gs = d.gs, t, k, i, C, s;
      clock(sh, dt); d.clock += d.real; t = sh.t - d.t0; slide(d, dt);
      hu.howl = 0; hu.runK = damp(hu.runK, d.ph === 'run' ? 1 : 0, 26, dt); hu.slip = 0; hu.shake = 0; hu.lag = 0; hu.look = d.eyePt; hu.lookK = 0; var tips = false;

      if (d.ph === 'lock') {
        /* ---- 鎖定：往後一頓 → 壓低 → 瞪過來 ---- */
        hu.a = 'jolt'; hu.b = 'glare'; hu.k = ss(0.10, 0.46, t); hu.lag = 0.12; hu.fast = 1.5; hu.shake = 0.5 * ss(0.45, 0.8, t); d.eyePt.copy(cam.position); hu.lookK = 0.75 * ss(0.2, 0.5, t);
        d.want = d.home + 0.42 * d.camS; d.yaw += wrap(d.want - d.yaw) * (1 - Math.exp(-5 * dt));
        stand(d, d.pos, d.camD * lerp(1.08, 0.92, ss(0.1, 0.95, t)), d.camA, 1.5); look(d, d.pos.x, d.pos.y + 1.25 * gs, d.pos.z, 226 / d.camD, 3.6);
        d.sweat += dt * 60; while (d.sweat > 1) { d.sweat -= 1; if (t > 0.35) fx.gather(d.pos.x, d.pos.y + 1.0 * gs, d.pos.z, 2.6, 0.6, MOON, 1, { size: 0.05 }); }
        if (d.ev === 0 && t > 0.42) { d.ev = 1; sfx.play('heartbeat', { gain: 0.8 }); dustJet(d.pos.x, d.pos.z, d.yaw + 1.8, 2, 3, 0.7); dustJet(d.pos.x, d.pos.z, d.yaw - 1.8, 2, 3, 0.7); }
        if (d.lev.length < 14 * ss(0.45, 0.95, t)) hover(d, 1, 2.4);
        if (t > 0.98) to(d, 'howl');
      } else if (d.ph === 'howl') {
        /* ---- 長嚎 ---- */
        s = 0.30 + t; hu.a = 'glare'; hu.howl = s; hu.fast = s > 0.66 && s < 1.2 ? 2.1 : 1.3; hu.shake = ss(0.9, 1.05, s);
        d.yaw += wrap(d.home + 0.55 * d.camS - d.yaw) * (1 - Math.exp(-3 * dt));
        if (s < 0.74) { stand(d, d.pos, 0.82 * d.camD, d.camA, 1.30); look(d, d.pos.x, d.pos.y + 1.30 * gs, d.pos.z, 215 / d.camD, 3.2); }
        else { stand(d, d.pos, d.camD * (1 + 0.09 * t), d.camA, 1.7); look(d, d.pos.x, d.pos.y + 1.62 * gs, d.pos.z, Math.min(54, 268 / d.camD), 8); }
        if (d.ev === 0 && s > 0.45) { d.ev = 1; sfx.play('suck', { gain: 0.7 }); fx.gather(d.pos.x, d.pos.y + 1.2 * gs, d.pos.z, 4.2, 0.30, HOT, 26, { size: 0.09 }); }
        if (d.ev === 1 && s > 0.80) {                       // 爆發
          d.ev = 2; K.anchor(m, 'mouth', A5); sfx.play('howl', { x: m.x, y: 2, z: m.z, pitch: 0.94 }); sfx.play('boom', { gain: 0.8, pitch: 0.8 }); sfx.play('stone.crash', { x: m.x, y: 0, z: m.z, gain: 0.8 }); sfx.duck(-8, 2);
          roarRays(A5, 26, 5.2); cracks(d.pos.x, d.pos.z, 7, 4.6, 2.0, 0.055); fx.groundBurst(d.pos.x, d.pos.z, 5.0, MOON, { n: 0.7, wash: false }); blast(d, 6); chips(d.pos.x, d.pos.z, 12, 4.0, 5.2, 0.13);
          for (i = 0; i < 9; i++) dustJet(d.pos.x, d.pos.z, i / 9 * TAU + rnd(), 6 + 5 * rnd(), 3, 1.15, 0.26); rocks.material.uniforms.uAt.value.copy(d.pos).setY(0.4); rocks.material.uniforms.uGlow.value = 1.0;
          A5.y += 0.2; flare(A5, 2.4); d.boost = 1.3; jolt(d, 1.5, 0.35 * d.camS, -9); G.shake = Math.max(G.shake, 1.1); punch(d, 0.05, 0.30, 0.45);
          sh.victims.forEach(function (o) { var dx = o.x - d.pos.x, dz = o.z - d.pos.z; o.data.slow = 0.02; o.kickV += 4; shove(d, o, dx, dz, 1.7 * (1 - ss(3, 9, Math.hypot(dx, dz))) + 0.3, 0.5); });      // 獵物被吼得往外滑開、往後一縮，再也不敢動（不染色：整隻發白像壞掉）
        }
        if (d.ev === 2 && s > 1.34) { d.ev = 3; K.anchor(m, 'mouth', A5); roarRays(A5, 18, 4.2); jolt(d, 0.9, -0.2 * d.camS, -3); G.shake = Math.max(G.shake, 0.7); d.boost = 0.9; sfx.play('boom', { gain: 0.4, pitch: 1.0 }); for (i = 0; i < 5; i++) dustJet(d.pos.x, d.pos.z, rnd() * TAU, 5, 2, 0.9, 0.15); }
        if (d.ev >= 2 && s < 1.72) { d.sweat += dt * 46; while (d.sweat > 1) { d.sweat -= 1; swirl(d.pos.x, d.pos.z, 1, 1.25 * gs, 0.1, 2.4 * gs); } d.shake = Math.max(d.shake, 0.32); }
        if (s > 1.84) next(sh);
      } else if (d.ph === 'drop') {
        /* ---- 四肢落地，蓄力 ---- */
        C = aimAt(d, d.q); d.want = Math.atan2(C.x - d.pos.x, C.z - d.pos.z); d.yaw = d.yaw0 + wrap(d.want - d.yaw0) * ss(0, 0.26, t);
        hu.a = 'glare'; hu.b = 'load'; hu.k = ss(0, 0.24, t); hu.lag = 0.08; hu.fast = 2.3; hu.shake = 0.5; hu.lookK = 0.6; d.eyePt.copy(C);
        chaseCam(d, C); if (d.ev === 0 && t > 0.16) { d.ev = 1; thud(d, 0.5); }
        if (t > 0.40) { var far = Math.hypot(C.x - d.pos.x, C.z - d.pos.z) - 3.4; d.from.copy(d.pos); if (far > 1.0) { d.runL = far; d.runT = Math.max(0.24, far / 10.5); d.to.set(d.pos.x + Math.sin(d.want) * far, 0, d.pos.z + Math.cos(d.want) * far); d.g = 0.62; d.beat = 0; to(d, 'run'); sfx.play('pounce', { x: d.pos.x, y: 1, z: d.pos.z, pitch: 0.9 }); } else launch(sh); }
      } else if (d.ph === 'run') {
        /* ---- 四足狂奔 ---- */
        k = clamp(t / d.runT, 0, 1); C = aimAt(d, d.q); d.pos.lerpVectors(d.from, d.to, k); d.yaw += wrap(Math.atan2(C.x - d.pos.x, C.z - d.pos.z) - d.yaw) * (1 - Math.exp(-14 * dt));
        d.g += d.runL / d.runT * dt / (2.35 * gs); hu.a = 'load'; hu.b = 'leap'; hu.k = 0; hu.run = d.g % 1; hu.air = 1; hu.fast = 4; hu.lookK = 0.5; d.eyePt.copy(C); d.pos.y = 0;
        if (Math.floor(d.g * 2) !== d.beat) { d.beat = Math.floor(d.g * 2); sfx.play('step.heavy', { x: d.pos.x, y: 0, z: d.pos.z, gain: 1.3 }); dustJet(d.pos.x, d.pos.z, d.yaw + Math.PI, 3.5, 3, 0.8); chips(d.pos.x, d.pos.z, 3, 2.2, 3, 0.06); jolt(d, 0.3, 0, 0); }
        chaseCam(d, C); if (k >= 1) launch(sh);
      } else if (d.ph === 'go') {
        /* ---- 起跳 → 騰空 → 出爪 ---- */
        k = clamp(t / d.dur, 0, 1); reachTo(d, d.q, d.to); d.yaw = d.yaw0 + wrap(d.want - d.yaw0) * ss(0, 0.45, k); d.pos.lerpVectors(d.from, d.to, k * (1.25 - 0.25 * k)); d.pos.y = lerp(d.from.y, d.to.y, k) + 4 * d.arc * k * (1 - k);
        hu.air = 1; hu.side = d.side; hu.fast = d.i ? 3.6 : 3.0; hu.lookK = 0.7; d.eyePt.copy(d.q.at); tips = k > 0.74;
        if (k < 0.34) { hu.a = 'load'; hu.b = 'leap'; hu.k = ss(0, 0.34, k); } else if (k < 0.72) { hu.a = 'leap'; hu.b = d.style ? 'rear' : 'raise'; hu.k = ss(0.34, 0.62, k); } else { hu.a = d.style ? 'rear' : 'raise'; hu.b = d.style ? 'slam' : 'strike'; hu.k = ss(0.74, 0.98, k); }
        if (!d.i && !d.ev && k > 0.42) { d.ev = 1; punch(d, 0, 0.62, 0.20); sfx.play('whoosh.cine', { pitch: 0.8 }); }      // 第一撲：騰空慢動作
        if (d.i) huntCam(d); else chaseCam(d, d.q.at);
        if (k >= 1) {
          hit(sh, d.q, false); if (d.i) { punch(d, 0.05, d.i < 3 ? 0.12 - 0.04 * d.i : 0, 0.45); jolt(d, 0.75 + 0.14 * d.i, 0.30 * d.side, 3.5); } else { punch(d, 0.12, 0.34, 0.24); jolt(d, 1.2, 0.42 * d.side, 5); }
          d.from.copy(d.pos); d.slide = d.i ? 0.9 : 2.3; d.dur = d.i ? Math.max(0.075, 0.18 - 0.024 * d.i) : 0.46; d.fallT = Math.min(d.dur * 0.8, 0.05 + 0.13 * Math.sqrt(d.pos.y)); to(d, 'land');
        }
      } else if (d.ph === 'land') {
        /* ---- 爪子帶過去、落地滑行 ---- */
        k = clamp(t / d.dur, 0, 1); s = 1 - (1 - k) * (1 - k); d.pos.x = d.from.x + Math.sin(d.yaw) * d.slide * s; d.pos.z = d.from.z + Math.cos(d.yaw) * d.slide * s; i = clamp(t / d.fallT, 0, 1); d.pos.y = d.from.y * (1 - i * i);
        hu.a = d.style ? 'slam' : 'strike'; hu.b = d.style ? 'slam' : 'follow'; hu.k = ss(0, 0.09, t); hu.fast = 3.2; hu.air = 1 - ss(0.6, 1, i); hu.slip = 1; tips = t < 0.09;
        if (!d.i) { if (t > 0.14) { hu.a = 'follow'; hu.b = 'land'; hu.k = ss(0.14, 0.34, t); hu.fast = 2.2; } if (i >= 1 && rnd() < 40 * dt) dustJet(d.pos.x, d.pos.z, d.yaw + (rnd() - 0.5), 2.5 * (1 - k), 1, 0.8); chaseCam(d, d.pos); } else huntCam(d);
        if (i >= 1 && !d.ev) { d.ev = 1; thud(d, d.i ? 0.45 + 0.08 * d.i : 1); }
        if (k >= 1) next(sh);
      } else if (d.ph === 'coil') {
        /* ---- 終結前的安靜：四肢撐地，慢慢轉向最後一隻 ---- */
        if (!d.fin) {                                       // 沒有獵物：就往玩家這一側的空地砸
          d.fin = v3(); if (d.q) { C = aimAt(d, d.q); d.fin.set(C.x, 0, C.z); } else d.fin.set(clamp(d.pos.x + Math.sin(d.home) * 3.2 * 0.6, -8, 8), 0, Math.min(d.pos.z + 2.6, 1.5));
          if (Math.hypot(d.fin.x - d.pos.x, d.fin.z - d.pos.z) < 0.6) d.fin.x += 1.5 * d.camS;
        }
        if (d.q) { C = aimAt(d, d.q); d.fin.set(C.x, 0, C.z); }
        d.want = Math.atan2(d.fin.x - d.pos.x, d.fin.z - d.pos.z); d.yaw = d.yaw0 + wrap(d.want - d.yaw0) * ss(0.02, 0.34, t); d.pos.y = damp(d.pos.y, 0, 20, dt);
        hu.a = d.done1 ? 'land' : 'glare'; hu.b = 'load'; hu.k = ss(0.04, 0.36, t); hu.air = 0; hu.side = d.side; hu.fast = 1.9; hu.shake = 0.9 * ss(0.25, 0.6, t); hu.lookK = 0.8; d.eyePt.set(d.fin.x, d.q ? d.q.at.y : 1, d.fin.z);
        finCam(d, 0); if (!d.ev && t > 0.30) { d.ev = 1; fx.gather(d.pos.x, 0.8, d.pos.z, 3.4, 0.34, MOON, 26, { size: 0.09 }); }
        if (t > 0.68) {
          /* 從獵物頭上翻過去、在半空轉身，迎著鏡頭砸下來（正面才看得到臉和爪子） */
          s = Math.atan2(cam.home.pos.x - d.fin.x, cam.home.pos.z - d.fin.z) + 0.30 * d.camS; d.want = s; d.yaw0 = d.yaw;
          d.from.copy(d.pos); d.apex = v3(d.fin.x - Math.sin(s) * 1.7, 2.6, d.fin.z - Math.cos(s) * 1.7); d.over = d.q ? 0.55 + 0.35 * d.q.v.size : 0; to(d, 'sky'); sfx.play('pounce', { x: d.pos.x, y: 1, z: d.pos.z, pitch: 0.8 }); sfx.play('stone.crash', { x: d.pos.x, y: 0, z: d.pos.z, gain: 0.45, pitch: 1.2 });
          for (i = 0; i < 6; i++) dustJet(d.pos.x, d.pos.z, d.yaw + Math.PI + (rnd() - 0.5) * 2.6, 6, 3, 1.0); chips(d.pos.x, d.pos.z, 9, 3, 4.5, 0.10); cracks(d.pos.x, d.pos.z, 4, 2.2, 1.2, 0.045); jolt(d, 0.8, 0, 0); G.shake = Math.max(G.shake, 0.5);
        }
      } else if (d.ph === 'sky') {
        /* ---- 一躍到最高點，月光收進雙爪 ---- */
        k = clamp(t / 0.50, 0, 1); s = 1 - Math.pow(1 - k, 2.2); d.pos.lerpVectors(d.from, d.apex, k * 0.55 + s * 0.45); d.pos.y = d.apex.y * s; d.yaw = d.yaw0 + wrap(d.want - d.yaw0) * ss(0.08, 0.62, k);
        /* 姿勢跟著真實時間走，慢動作裡身體一直在動：伸展 → 收腿縮成一團 → 弓背、扭腰、把雙爪往後拉滿 */
        if (d.ev) d.hang += d.real; s = d.hang / 0.95; hu.air = 1; hu.side = 1; hu.fast = 2.1;
        if (!d.ev) { hu.a = 'load'; hu.b = 'leap'; hu.k = ss(0, 0.34, k); hu.fast = 2.8; } else if (s < 0.30) { hu.a = 'leap'; hu.b = 'tuck'; hu.k = ss(0, 0.24, s); } else { hu.a = 'tuck'; hu.b = 'draw'; hu.k = ss(0.30, 0.82, s); } hu.shake = ss(0.6, 0.9, k); hu.lookK = 0.8 * ss(0.5, 0.9, k); d.eyePt.set(d.fin.x, 0.4, d.fin.z); finCam(d, 1);
        if (!d.ev && k > 0.50) { d.ev = 1; d.hang = 0; punch(d, 0, 0.85, 0.16); sfx.play('suck', { gain: 0.9, pitch: 1.1 }); }
        if (k > 0.5) { d.beat += dt * 90; while (d.beat > 1) { d.beat -= 1; swirl(d.pos.x, d.pos.z, 1, 0.95 * gs, d.pos.y - 0.2, d.pos.y + 1.9 * gs); } } else d.beat = 0;
        if (k > 0.55) { d.sweat += dt * 260; while (d.sweat > 1) { d.sweat -= 1; K.anchor(m, rnd() < 0.5 ? 'clawL' : 'clawR', A5); fx.gather(A5.x, A5.y, A5.z, 1.5, 0.10, MOON, 1, { size: 0.055 }); } d.boost = Math.max(d.boost, 0.6 * k); }
        if (k >= 1) { d.from.copy(d.pos); to(d, 'dive'); sfx.play('whoosh', { x: d.pos.x, y: 3, z: d.pos.z, gain: 1.2, pitch: 0.8 }); }
      } else if (d.ph === 'dive') {
        /* ---- 砸下來：從獵物身上劈過去，落在牠前面（牠倒在身後，不會擋住狼人） ---- */
        k = clamp(t / 0.15, 0, 1); s = k * k; A1.copy(d.fin); A1.x += Math.sin(d.want) * d.over; A1.z += Math.cos(d.want) * d.over; d.pos.lerpVectors(d.from, A1, s); d.pos.y = d.from.y * (1 - s);
        hu.air = 1; hu.side = 1; hu.a = 'draw'; hu.b = 'slam'; hu.k = ss(0.10, 0.85, k); hu.fast = 5; tips = true; finCam(d, 2);
        if (k >= 1) { impact(sh); d.hang = 0; to(d, 'rise'); }
      } else {
        /* ---- 收尾：撐在碎石裡 → 站起來 → 最後一聲長嚎，化成月光 ---- */
        d.pos.y = 0; hu.air = 0; hu.slip = 0;
        d.hang += d.real;
        if (t < 0.62) { hu.a = 'slam'; hu.b = 'dig'; hu.k = ss(0.22, 0.75, d.hang); hu.fast = 1.6; hu.shake = 0.5; d.eyePt.copy(cam.position); hu.lookK = 0.7 * hu.k; }      // 爪子還插在地裡，慢慢抬起頭瞪著鏡頭
        else { hu.a = 'dig'; hu.howl = 0.34 + (t - 0.62) * 1.0; hu.fast = hu.howl > 0.66 ? 2.0 : 1.5; hu.shake = ss(0.95, 1.1, hu.howl); }
        finCam(d, t < 0.62 ? 3 : 4);
        for (i = 0; i < d.scars.length; i++) { s = d.scars[i]; if (!s.out && t > 0.10 + 0.05 * Math.floor(i / 4)) { s.out = true; snuff(s.i, 0.16); if (s.lead) { fx.nova(s.x, s.y, s.z, 1.5, MOON, { n: 0.5, up: 0.6, puff: false }); A5.set(s.x, s.y, s.z); roarRays(A5, 7, 2.2); jolt(d, 0.45, 0, 0); sfx.play('stone.crash', { x: s.x, y: s.y, z: s.z, gain: 0.35, pitch: 1.4 }); } } }
        if (!d.ev && hu.howl > 0.80) {
          d.ev = 1; K.anchor(m, 'mouth', A5); sfx.play('howl', { x: m.x, y: 2, z: m.z, pitch: 1.03 }); sfx.play('boom', { gain: 0.6, pitch: 0.9 }); roarRays(A5, 26, 5.5); moonRain(d.pos.x, d.pos.z, 26, 3.2, 0.6, 0.06); flare(A5, 2.0); d.boost = 1.2; jolt(d, 1.0, 0, -7); G.shake = Math.max(G.shake, 0.9);
          for (i = 0; i < 6; i++) dustJet(d.pos.x, d.pos.z, rnd() * TAU, 5, 2, 1.0, 0.17);
        }
        if (d.ev) { d.sweat += dt * 60; while (d.sweat > 1) { d.sweat -= 1; swirl(d.pos.x, d.pos.z, 1, 1.15 * gs, 0.1, 2.6 * gs); } } else d.sweat = 0;
        if (hu.howl > 1.42) {                               // 身體散成月光（溶解的邊緣、餘燼都是月色），橫幅跳出來
          d.done = true; hu.howl = 1.42; m.data.fallT = m.data.moon = 1; var U = m.inst.mats[0].userData.u; U.uDiss.value.set(0.55, 0.85, 1.7, U.uDiss.value.w); K.center(m, A5); fx.nova(A5.x, A5.y, A5.z, 2.2, MOON, { n: 0.6, up: 1.4, grav: -0.8, puff: false }); sfx.play('shimmer', { x: A5.x, y: A5.y, z: A5.z });
          put(m, d); dim(K.finish, sh, 0, 0.4); m.dieDur = 1.3; return true;      // 站著化掉，不用等平常倒地的那段時間
        }
      }
      put(m, d); streaks(sh, d.ph === 'run', tips); camera(sh); light(sh);
      return false;
    }
  };
  function put(m, d) { var f = m.data.flight; f.x = d.pos.x; f.y = d.pos.y; f.z = d.pos.z; f.yaw = d.yaw; m.kx = m.kz = 0; m.lift = 0; }

  /* 砸地：全場最重的一下 */
  function impact(sh) {
    var d = sh.data, fx = SG.fx, G = SG.game, x = d.fin.x, z = d.fin.z, i, a, r, s, u = rocks.material.uniforms; d.side = 1;
    if (d.q) hit(sh, d.q, true); else { DIR.set(Math.sin(d.yaw), 0, Math.cos(d.yaw)); RT.set(Math.cos(d.yaw), 0, -Math.sin(d.yaw)); A5.set(x, 0.9, z); claws(d, A5, 1, 2.4, 1.2, 0.15); }
    sfx.play('slam', { x: x, y: 0, z: z, gain: 1.35, pitch: 0.82 }); sfx.play('boom', { gain: 1.1, pitch: 0.72 }); sfx.play('thunder', { gain: 0.8, pitch: 0.9 }); sfx.play('stone.crash', { x: x, y: 0, z: z, gain: 1.2, pitch: 0.8 }); sfx.play('rumble', { gain: 0.8 });
    fx.shock(x, z, 6.5, MOON); cracks(x, z, 11, 6.4, 2.8, 0.075); moonRain(x, z, 16, 1.4, 0.05, 0.075);
    for (i = 0; i < 13; i++) dustJet(x, z, i / 13 * TAU + 0.6 * rnd(), 7 + 7 * rnd(), 3, 1.25, 0.18);
    u.uAt.value.set(x, 0.35, z); u.uGlow.value = 1.5; chips(x, z, 40, 5.2, 7.0, 0.13);
    for (i = 0; i < 34; i++) {                              // 掀起來的地板：半截埋在土裡，往外倒；兩側和後面幾塊大的，其他一堆小的（靠近鏡頭那一側不放大的，不然會擋住牠）
      var bigOne = i < 10; a = bigOne ? d.want + 0.9 + (i + 0.8 * rnd()) / 10 * (TAU - 1.8) : rnd() * TAU; r = (bigOne ? 1.5 : 1.0) + 2.0 * rnd() * rnd() + 0.3 * (i % 2); s = bigOne ? 0.24 + 0.28 * rnd() : 0.07 + 0.12 * rnd(); var h = s * (0.8 + 0.5 * rnd());
      rock(x + Math.sin(a) * r, (bigOne ? 0.05 : -0.2) * h, z + Math.cos(a) * r, Math.sin(a) * 0.10, h, Math.cos(a) * 0.10, s * (0.9 + 0.7 * rnd()), h, s * (0.28 + 0.3 * rnd()), 2.7 + 0.7 * rnd(), 1, Math.cos(a) + rnd() * 0.5, rnd() * 0.4 - 0.2, -Math.sin(a) + rnd() * 0.5, 0.45 + 0.6 * rnd());
    }
    A5.set(x, 0.9, z); roarRays(A5, 30, 6.0); flare(A5, 2.2); fx.coins(x, 0.8, z, 34, 0, { sp: 1.5, vy: [5, 9.5] }); sfx.play('coins.l', { x: x, y: 1, z: z, gain: 0.7, delay: 0.1 }); d.boost = 1.6; jolt(d, 2.4, 0.30 * d.camS, -14); G.shake = Math.max(G.shake, 1.6); punch(d, 0.15, 0.75, 0.22);
  }

  /* 四足狂奔時眼睛拖著兩道琥珀色的光（跳起來就沒有，直上直下會像掛在臉上的線）；出爪時爪尖拖著光，從淡到亮 */
  var ANCH = ['eyeL', 'eyeR', 'clawL', 'clawR'], TIP = [v3(), v3(), v3(), v3()], VEL = [v3(), v3(), v3(), v3()], RUNS = [0, 0, 0, 0], AT = v3(), MID = v3();
  function streaks(sh, eyes, tips) {
    var d = sh.data, m = sh.m, i, on, s; if (!m.inst || sh.data.real <= 0) return;
    for (i = 0; i < 4; i++) {
      on = i < 2 ? eyes : tips; K.anchor(m, ANCH[i], AT); var l = AT.distanceTo(TIP[i]);
      RUNS[i] = on ? RUNS[i] + 1 : 0; s = Math.min(1, RUNS[i] / 5);
      if (on && d.eyeOn && l > 0.02 && l < 2.2) { MID.copy(TIP[i]).addScaledVector(VEL[i], 0.5).lerp(A1.addVectors(AT, TIP[i]).multiplyScalar(0.5), 0.25); ribbon(TIP[i], MID, AT, i < 2 ? { c: EYE, m: 0.6 * s, w: 0.026, life: 0.16, kind: 1 } : { c: MOON, m: 0.6 * s, w: 0.05 * s, life: 0.10, kind: 1 }); }
      VEL[i].subVectors(AT, TIP[i]); TIP[i].copy(AT);
    }
    d.eyeOn = true;
  }

  /* ---- 機位 ---- */
  /* 首撲：側面低角度跟拍，牠與獵物都在畫面裡 */
  function chaseCam(d, C) { A1.copy(d.pos).lerp(C, 0.5); A1.y = 0; var L = Math.hypot(C.x - d.pos.x, C.z - d.pos.z); stand(d, A1, clamp(5.4 + 0.42 * L, 5.8, 8.6), 0.46, 1.7); look(d, lerp(d.pos.x, C.x, 0.34), 0.80 * d.pos.y + 1.08 * d.gs, lerp(d.pos.z, C.z, 0.34), 41, 5.0); }
  /* 連殺：退到看得到整群獵物的位置，鏡頭中心黏著牠 */
  function huntCam(d) {
    var i, n = 1, q; A2.copy(d.pos); if (d.ph === 'go') A2.lerp(d.q.at, 0.65);      // 跳得遠的時候鏡頭先往目標那邊帶，不會等牠衝出畫面才追
    A1.copy(A2); for (i = d.i; i < d.order.length; i++) { q = d.order[i].at; A1.x += q.x; A1.z += q.z; n++; } A1.multiplyScalar(1 / n); A1.lerp(A2, 0.35); A1.y = 0;
    stand(d, A1, 7.6, 0.20, 2.5); look(d, lerp(A1.x, A2.x, 0.74), 0.6 * d.pos.y + 1.10 * d.gs, lerp(A1.z, A2.z, 0.74), 42, 7);
  }
  /* 終結：0 低角度看牠蓄力、1 跟著牠往上、2 砸下來、3 撐在碎石裡、4 站起來長嚎 */
  function finCam(d, n) {
    A1.copy(d.pos).lerp(d.fin, n < 3 ? 0.5 : 0.35); A1.y = 0; var y = d.pos.y;
    if (n === 0) { A1.copy(d.pos).lerp(d.fin, 0.2); A1.y = 0; stand(d, A1, d.camD, d.camA, 1.45); look(d, lerp(d.pos.x, d.fin.x, 0.14), 0.95 * d.gs, lerp(d.pos.z, d.fin.z, 0.14), 38, 4.6); }
    else if (n === 1) { var c = ss(0, 0.8, d.hang); stand(d, d.fin, lerp(5.2, 4.2, c), 0.12, 1.5); look(d, lerp(d.pos.x, d.apex.x, 0.5), lerp(y, d.apex.y, 0.6) + 1.32 * d.gs, lerp(d.pos.z, d.apex.z, 0.5), lerp(41, 35, c), 10); }      // 慢動作裡一路推近、收窄，牠佔滿大半個畫面
    else if (n === 2) { stand(d, d.fin, 5.2, 0.14, 1.6); look(d, d.fin.x, y * 0.6 + 0.62 * d.gs, d.fin.z, 45, 11); }      // 鏡頭不退，讓牠迎面砸過來
    else if (n === 3) { stand(d, A1, 6.4, 0.20, 2.0); look(d, A1.x, 0.80 * d.gs, A1.z, 42, 3.0); }
    else { stand(d, A1, 7.4, 0.10, 1.7); look(d, d.pos.x, 1.45 * d.gs, d.pos.z, 41, 3.0); }
  }

  /* 每幀一次（shows.js 的 S.update）：表演結束後，還在半空的碎石、光帶再演 2.6 秒才收掉；沒有狼人的大獎時什麼都不做 */
  S.wolfStep = function (dt) {
    for (var i = 0; i < S.list.length; i++) if (S.list[i].key === 'werewolf') tail = 2.6;
    if (tail <= 0) return;
    tail -= dt; fxStep(dt); if (tail <= 0) fxOff();
  };
})();
