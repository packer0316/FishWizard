/* 鷹嘴獸的開獎表演「雲巔鬥法」（SHOWS.hippogriff）。掛在 shows.js 的表演系統上，場景、手、卷軸、財寶在 duel.js（SG.duel）。
 *
 * 分鏡：
 *   原本的場地  牠被擊中，人立長嘯（低角度仰拍）→ 鏡頭繞到巫師背後 → 牠撲過來，翅膀搧出風暴雲，把鏡頭整個捲進去
 *   抵達        在雲裡跟著牠飛，閃電照出剪影 → 衝出雲頂，夕陽與雲海上的石臺 → 一鏡到底落進巫師的眼睛，牠從頭頂掠過 → 俯衝落地 → 眼睛特寫 → 行鬥法禮，計分板升起
 *               雲是 SG.duel.veil（duel.js）；鏡頭路線 RIDE、牠的路線 FLYIN。離場反過來：雲海漲上來吞沒石臺，再往下沉露出原本的場地
 *   4～8 回合   每一回合都是同樣四拍，一回合只有一次攻防，前一拍收乾淨才進下一拍：
 *               開場牌（card：雙方站定、環境暗一點，大字「第 N 回合」與進度刻度）→ 預備（tell／charge：牠擺出招式，玩家按住蓄力 → 放開）→ 對決（cast／struggle）→
 *               結果（out：停格、「擊中！」掉錢或卷軸，或「平手」格開沒有掉東西 → 數字飛進計分板，這一回合的刻度點亮 → 牠退回下一回合的位置 → 停 REST 秒）
 *               受的傷越重、反應越大。最後一回合的牌是「最後一擊」加眼睛特寫，接三波拉鋸的對轟
 *   終局        最後一擊，兩袋財寶炸開 → 牠屈膝鞠躬認輸，巫師垂杖回禮 → 振翅飛進夕陽，分數 × 乘倍合成總贏分 → 回到原本的場地，總結面板入帳
 *
 * 錢：總倍率 T 一開始就抽好（shows.js 的 TABLE），再拆成「各回合的金額」與「卷軸的乘倍」，金額合計 × 乘倍連乘 = 押注 × T，一毛不差（plan）。
 *   玩家按不按、什麼時候放開只影響節奏，不影響輸贏。沒按的話 0.9 秒後自動蓄力，自動模式也一樣。最後拉鋸時按住，咒流會變粗，也只是畫面。
 *
 * 時間：sh.t 走的是「演出時間」（慢動作時跟著變慢），鏡頭與介面用 d.real（真實秒數），慢動作時鏡頭不會跟著黏住。
 * 打擊感集中在 punch（停格 → 慢動作 → 回正）；停格時牠會原地震一下。平手的格擋在 parry。
 * 特效全部是有前後深度的線與球：咒流（stream：亮芯＋繞著轉的光絲）、能量球（orb）、飛出去的光絲（strand）、閃電（SG.fx.arc），細碎的餘燼與塵土用 SG.fx.emit。
 *   不要用立在畫面上的大圖片（火團、風刃、煙牆）：使用者退回過，「根本是 plane」。玩家 = 金色，牠 = 暴風的藍白、羽毛。
 * 牠的位置與朝向由 m.data.flight 接管，姿勢由 m.data.duel 接管（hippogriff.js 的檔頭有欄位說明）。 */
(function () {
  'use strict';
  var SG = window.SG, S = SG.shows, K = S.tools, cam = SG.cam, sfx = SG.sfx;
  var rnd = Math.random, TAU = Math.PI * 2, V3 = THREE.Vector3;
  function v3(x, y, z) { return new V3(x, y, z); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ss(a, b, x) { return SG.smooth(a, b, x); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function wrap(a) { return ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; }
  function damp(a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); }
  var A1 = v3(), A2 = v3(), A3 = v3(), A4 = v3(), A5 = v3(), UP = v3(0, 1, 0), PR = [0, 0, 0, 0];

  var SIZE = 1.5;                                           // 對決時的體型（場上是 config 的 size）
  // 開場仰拍的鏡頭站多遠，照這個體型算。場上再放大也不要跟著退：場景只烘了錄過的鏡位，退遠會退進兩側的拱廊、墓碑後面，看到色塊。裝不下就放寬視角
  var LOW = 1.35, LOWFOV = Math.tan(26 * Math.PI / 180);
  var EYE = SG.duel.eye;                                    // 玩家的眼睛
  var GOLD = [2.1, 0.92, 0.17], STORM = [0.42, 0.85, 2.1], COLD = [0.75, 1.30, 2.5];  // 玩家的火、牠的電（細碎的火星與電弧用；咒流與能量球的顏色在各自的著色器裡）
  var FONT = "'Noto Serif TC','Microsoft JhengHei',serif";
  // 每一招開打前站的位置（x 會乘上左右）、蓄力之前至少要演多久
  var HOME = { gust: [0.9, -1.5], dive: [1.5, -2.0], storm: [0.3, -1.7], gallop: [3.4, -8.2] };
  var TELL = { gust: 0.5, dive: 1.45, storm: 0.8, gallop: 0.72 };
  var CHARGE = { gust: 0.95, dive: 1.35, storm: 1.0, gallop: 1.15 }, IDLE = 0.9;      // 蓄滿要幾秒；沒按的話幾秒後自動開始

  /* ======================== 劇本：把總倍率拆成回合 ======================== */
  var MULS = [[2], [3], [5], [4], [2, 2], [2, 3], [2, 5], [3, 5], [2, 4]];
  function plan(T, bet) {
    var total = Math.round(bet * T), n = Math.min(8, 4 + (rnd() * 3 | 0) + (T >= 150 ? 1 : 0) + (T >= 300 ? 1 : 0));
    var draws = n >= 6 && rnd() < 0.7 ? (n === 8 && rnd() < 0.5 ? 2 : 1) : 0, wins = n - draws, i, j;
    // 乘倍：除得盡、剩下的錢夠分（每筆至少兩倍押注），而且不要大到前面幾筆看起來太少
    var ok = MULS.filter(function (q) {
      var p = q.reduce(function (a, b) { return a * b; }, 1);
      return total % p === 0 && q.length <= wins - 3 + (wins === 4 ? 1 : 0) && T / p >= (wins - q.length) * 2.5;
    });
    var muls = ok.length ? ok[rnd() * ok.length | 0].slice() : [], prod = 1;
    if (rnd() < 0.5) muls.reverse();
    muls.forEach(function (x) { prod *= x; });
    // 金額：越後面越大，最後一擊最大；都是押注的整數倍（除不盡的零頭給最後一筆）
    var coins = wins - muls.length, sum = total / prod, step = sum % bet === 0 && sum / bet >= coins * 1.5 ? bet : 1, w = [], ws = 0, amt = [], left = sum;
    for (i = 0; i < coins; i++) { w[i] = (0.7 + rnd() * 0.7) * (1 + i * 0.22) * (i === coins - 1 ? 2.1 : 1); ws += w[i]; }
    for (i = 0; i < coins - 1; i++) { amt[i] = Math.max(step, Math.round(sum * w[i] / ws / step) * step); left -= amt[i]; }
    amt[coins - 1] = left;
    // 每次贏的內容：第一次與最後一次都是錢，乘倍排在中間；中間的錢有一半寫在卷軸上
    var kinds = [], slots = [], pick;
    for (i = 1; i < wins - 1; i++) slots.push(i);
    muls.forEach(function (x) { pick = slots.splice(rnd() * slots.length | 0, 1)[0]; kinds[pick] = { kind: 'mul', mul: x }; });
    for (i = 0, j = 0; i < wins; i++) if (!kinds[i]) { kinds[i] = { kind: i === wins - 1 || rnd() < 0.55 ? 'coin' : 'note', amt: amt[j++] }; }
    if (!kinds.some(function (k) { return k.kind !== 'coin'; })) kinds[1].kind = 'note';
    if (!kinds.some(function (k, q) { return k.kind === 'coin' && q < wins - 1; }) && kinds[0].amt) kinds[0].kind = 'coin';
    // 出招：第一回合風刃、最後一回合對轟，中間不連續重複；平手不排第一與最後
    var bag = ['dive', 'gallop', 'gust', 'storm', 'dive', 'gallop'], out = [], last = 'gust', at = [];
    for (i = 1; i < n - 1; i++) at.push(i);
    while (at.length > draws) at.splice(rnd() * at.length | 0, 1);
    for (i = 0, j = 0; i < n; i++) {
      var ty = i === 0 ? 'gust' : i === n - 1 ? 'storm' : null;
      if (!ty) {
        var fit = function (x) { return x !== last && !(i === n - 2 && x === 'storm'); }, can = bag.filter(fit);
        if (!can.length) { bag.push('gust', 'dive', 'gallop'); can = bag.filter(fit); }      // 剩下的剛好只有上一招和暴風：補招再抽，不然抽到空的，整場會當掉
        ty = can[rnd() * can.length | 0]; bag.splice(bag.indexOf(ty), 1);
        if (!bag.some(function (x) { return x !== ty; })) bag.push('gust', 'dive', 'gallop');
      }
      last = ty;
      var win = at.indexOf(i) < 0;
      out.push({ type: ty, win: win, s: i % 2 ? 1 : -1, drop: win ? kinds[j++] : null, last: i === n - 1 });
    }
    return { rounds: out, total: total, sum: sum, prod: prod };
  }

  /* ======================== 魔法 ========================
   * 全部是有前後深度的線與球，沒有立在畫面上的大圖片（使用者退回過：「根本是 plane」）。玩家＝金色，牠＝暴風的藍白。
   *   stream  咒流：沿二次曲線走。中間一道亮芯，外面 COILS 股光絲在空間裡繞著芯轉，轉到後面的比較暗；
   *           暴風的那幾股是每秒跳 24 次的折線。uTail～uHead 是畫出來的那一段：發射時頭往前竄，收掉時尾巴追上去
   *   orb     能量球：真的球體，半透明，裡外兩層光絲會錯開。0 杖尖、1 對撞點（兩邊各一種顏色）、2 喙尖、3～5 打中時撐開的那一下
   *   strand  飛出去的光絲：每一根都有自己的位置、速度、重力，落地會彈一下；一個實例化網格、一次繪製，上限 MAXS
   *   其他    閃電用 SG.fx.arc，餘燼、塵土用 SG.fx.emit
   * 混合是預乘：亮的地方疊上去，也稍微壓暗後面，背景是亮的夕陽也看得清楚。 */
  var streams = [], orbs = [], pops = [], magic = null, strandMesh = null, orbMesh = null, SI = 0, mt = 0, dirty = false;
  var MAXS = 460, SEG = 12, COILS = 6, MAXO = 6;
  function build(scene) {
    if (magic) return;
    magic = new THREE.Group(); magic.name = 'DuelMagic'; magic.userData.fx = true; magic.visible = true;
    var noise = SG.assets.tex.noise, i, j;
    function mat(name, u, vs, fs) {
      u.tNoise = { value: noise }; u.uT = u.uT || { value: 0 };
      var m = new THREE.ShaderMaterial({ name: name, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, uniforms: u, vertexShader: vs, fragmentShader: fs,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
      m.userData.onePass = true; return m;
    }
    function mesh(g, m, name, order) { var o = new THREE.Mesh(g, m); o.name = name; o.frustumCulled = false; o.renderOrder = order; o.visible = false; magic.add(o); return o; }
    /* ---- 咒流：亮芯（面向鏡頭的細帶）與繞著它轉的光絲 ---- */
    var AXIS = `
uniform vec3 uA, uB, uC; uniform vec2 uW, uSpan; uniform float uT, uWob, uSeed;
vec3 axis(float t, out vec3 d, out vec3 s1, out vec3 s2){
  vec3 p = mix(mix(uA, uC, t), mix(uC, uB, t), t); d = normalize(mix(uC - uA, uB - uC, t) + 1e-5);
  float u = t * distance(uA, uB), env = sin(3.14159 * clamp(t, 0.0, 1.0)), ph = uSeed * 40.0;
  s1 = normalize(cross(d, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0)); s2 = cross(s1, d);
  return p + (s1 * (sin(u * 1.9 - uT * 9.0 + ph) + 0.5 * sin(u * 4.7 - uT * 17.0)) + s2 * (cos(u * 2.3 - uT * 8.0 - ph) + 0.5 * sin(u * 5.1 - uT * 15.0))) * uWob * env;
}`;
    var band = new THREE.PlaneGeometry(1, 1, 48, 1), coil = new THREE.InstancedBufferGeometry(), src = new THREE.PlaneGeometry(1, 1, 72, 1), ip = new Float32Array(COILS * 4);
    for (i = 0; i < COILS; i++) { ip[i * 4] = i / COILS * TAU + 0.35 * (i % 2); ip[i * 4 + 1] = [1, 0.62, 0.86, 0.5, 1.1, 0.72][i]; ip[i * 4 + 2] = [1, 1.35, -0.8, 1.6, 0.85, -1.2][i]; ip[i * 4 + 3] = i / COILS; }
    coil.setIndex(src.index); coil.setAttribute('position', src.attributes.position); coil.setAttribute('iP', new THREE.InstancedBufferAttribute(ip, 4)); coil.instanceCount = COILS;
    for (i = 0; i < 2; i++) {
      var u = { uA: { value: v3() }, uB: { value: v3() }, uC: { value: v3() }, uW: { value: new THREE.Vector2(0.05, 0.5) }, uSpan: { value: new THREE.Vector2(0, 1) }, uT: { value: 0 },
        uWob: { value: 0.05 }, uSeed: { value: i * 0.37 + 0.13 }, uCold: { value: i }, uK: { value: 0 }, uEnd: { value: 0 }, uPx: { value: 0.001 } };
      var core = mesh(band, mat('DuelStream', u, AXIS + `
varying vec2 vP; varying vec2 vS;
void main(){
  float s = position.x + 0.5, t = mix(uSpan.x, uSpan.y, s); vec3 d, s1, s2, p = axis(t, d, s1, s2);
  vec4 mv = viewMatrix * vec4(p, 1.0); vec3 dv = (viewMatrix * vec4(d, 0.0)).xyz, sd = normalize(cross(dv, normalize(mv.xyz)) + vec3(1e-5, 0.0, 0.0));
  mv.xyz += sd * position.y * mix(uW.x, uW.y, t); gl_Position = projectionMatrix * mv;
  vP = vec2(t * distance(uA, uB), position.y * 2.0); vS = vec2(s, t);
}`, `
uniform sampler2D tNoise; uniform float uT, uSeed, uCold, uK, uEnd; varying vec2 vP; varying vec2 vS;
void main(){
  float u = vP.x, n1 = texture2D(tNoise, vec2(u * 0.11 - uT * 1.7, uSeed)).r, n2 = texture2D(tNoise, vec2(u * 0.37 - uT * 3.4, vP.y * 0.3 - uSeed)).g;
  float y = vP.y + (n1 - 0.5) * 0.16, ends = smoothstep(0.0, 0.05, vS.x) * smoothstep(1.0, 0.94, vS.x) * smoothstep(1.0, 0.72, abs(vP.y));
  float core = exp(-y * y * (150.0 + 110.0 * n2)) * (0.55 + 0.75 * n1), mid = exp(-y * y * 26.0) * (0.25 + 0.9 * n2 * n2), halo = exp(-y * y * 5.0) * (0.04 + 0.26 * n1 * n1);
  vec3 col = mix(vec3(1.45, 0.46, 0.045), vec3(0.20, 0.48, 1.45), uCold), hot = mix(vec3(2.7, 1.55, 0.50), vec3(1.5, 2.1, 3.1), uCold);
  vec3 c = hot * core + col * (mid * 0.75 + halo);
  gl_FragColor = vec4(c, clamp(core * 0.6 + mid * 0.35 + halo * 0.5, 0.0, 1.0) * 0.55) * ends * uK;
}`), 'DuelStream', 22);
      var wrap3 = mesh(coil, mat('DuelCoil', u, AXIS + `
attribute vec4 iP; uniform sampler2D tNoise; uniform float uCold, uPx;      // iP = 相位、半徑、轉速、種子
varying vec3 vK; varying float vY; float vAl = 0.0;
vec3 at(float t, out vec3 off){
  vec3 d, s1, s2, p = axis(t, d, s1, s2); float u = t * distance(uA, uB), R = mix(uW.x, uW.y, t) * 0.5 * iP.y;
  float env = smoothstep(0.0, 0.10, t) * (1.0 - 0.92 * smoothstep(0.62, 1.0, t));
  if (uCold < 0.5) {                                                 // 金色：順著芯捲過去，粗細、鬆緊一路在變
    float a = iP.x + t * 3.4 * iP.z - uT * 5.5 * iP.z, r = R * (0.62 + 0.50 * sin(u * 1.25 - uT * 8.0 + iP.x * 3.0) + 0.16 * sin(u * 3.7 - uT * 17.0 + iP.x * 5.0));
    off = (s1 * cos(a) + s2 * sin(a)) * r * env;
  } else {                                                           // 暴風：每秒跳 24 次的折線，兩股大的繞著轉
    float q = floor(uT * 24.0) * 0.137, a = iP.x + u * 1.5 - uT * 7.0 * iP.z;
    vec2 n = (textureLod(tNoise, vec2(u * 0.30 + iP.w * 3.7, q + iP.w), 0.0).rg - 0.5) * 2.6 + (textureLod(tNoise, vec2(u * 1.05 - iP.w * 2.3, q * 1.7), 0.0).rg - 0.5) * 1.1;
    off = ((s1 * cos(a) + s2 * sin(a)) * 0.45 + s1 * n.x + s2 * n.y) * R * env;
  }
  float al = smoothstep(0.55, 0.97, abs(dot(d, normalize(cameraPosition - p))));      // 順著咒流看過去的時候收攏，不然會疊成一團線
  off *= 1.0 - 0.72 * al; vAl = al; return p + off;
}
void main(){
  float s = position.x + 0.5, t = mix(uSpan.x, uSpan.y, s); vec3 o, o2, p = at(t, o), p2 = at(t + 0.012, o2);
  vec4 mv = viewMatrix * vec4(p, 1.0); vec3 dv = (viewMatrix * vec4(p2 - p, 0.0)).xyz, sd = normalize(cross(dv, mv.xyz) + vec3(1e-6, 0.0, 0.0));
  float w = (uCold < 0.5 ? 0.030 : 0.024) * (0.35 + 0.65 * t) * (0.6 + 0.7 * fract(iP.w * 5.3)) * clamp(-mv.z * 0.22, 0.05, 1.4), wm = uPx * -mv.z * 0.9, k = 1.0; if (w < wm) { k = w / wm; w = wm; }
  mv.xyz += sd * position.y * 2.0 * w; gl_Position = projectionMatrix * mv; vY = position.y * 2.0;
  float front = dot(normalize(o + 1e-6), normalize(cameraPosition - p));                                                             // 繞到後面的比較暗，看得出是一圈一圈的
  vK = vec3(smoothstep(0.0, 0.08, s) * smoothstep(1.0, 0.90, s) * k * mix(0.34, 1.15, front * 0.5 + 0.5) * (1.0 - 0.55 * vAl), t, s);
}`, `
uniform float uCold, uK, uT; varying vec3 vK; varying float vY;
void main(){
  float v = vY * vY, core = exp(-v * 7.0), glow = max(exp(-v * 2.2) - 0.11, 0.0); vec3 col = mix(vec3(1.45, 0.44, 0.040), vec3(0.26, 0.62, 1.95), uCold), hot = mix(vec3(1.9, 0.98, 0.24), vec3(1.2, 1.7, 2.7), uCold);
  gl_FragColor = vec4(col * glow + hot * core * 0.8, 0.45 * glow) * vK.x * uK;
}`), 'DuelCoil', 22);
      streams.push({ u: u, core: core, coil: wrap3 });
    }
    /* ---- 能量球：真的球體。輪廓淡、中心亮，裡外兩層光絲隨著視角錯開；對撞點的球被兩邊擠扁、往旁邊鼓出去 ---- */
    var ball = new THREE.SphereGeometry(1, 28, 18), og = new THREE.InstancedBufferGeometry(); og.setIndex(ball.index); og.setAttribute('position', ball.attributes.position);
    function iattr(g, n, name) { var a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }
    ['iA', 'iB', 'iC', 'iD'].forEach(function (n) { iattr(og, MAXO, n); }); og.instanceCount = 0;
    var om = mat('DuelOrb', {}, `
attribute vec4 iA, iB, iC, iD;                                     // iA 球心、半徑；iB 軸（從玩家指向牠）、壓扁多少；iC 亮度、核的亮度、種子、翻騰；iD 這一側有多冷、另一側有多冷、散掉多少
uniform float uT; varying vec3 vN, vV, vF; varying vec4 vC, vD;
void main(){
  vec3 n = normalize(position); float ph = iC.z * 40.0, a = dot(n, iB.xyz);
  float w = sin(dot(n, vec3(5.1, 3.7, 4.3)) + uT * 11.0 + ph) * 0.5 + sin(dot(n, vec3(-7.3, 9.1, 2.9)) - uT * 17.0 + ph * 1.7) * 0.35 + sin(dot(n, vec3(12.7, -10.3, 14.9)) + uT * 21.0) * 0.25;
  vec3 p = n * (1.0 + iC.w * w); p += (p - iB.xyz * a) * iB.w * 0.55 * (1.0 - a * a) - iB.xyz * a * iB.w * 0.42;
  vec3 wp = iA.xyz + p * iA.w; vN = n; vV = cameraPosition - wp; vF = iB.xyz; vC = iC; vD = iD; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, `
uniform sampler2D tNoise; uniform float uT; varying vec3 vN, vV, vF; varying vec4 vC, vD;
void main(){
  vec3 n = normalize(vN), v = normalize(vV); float ndv = clamp(dot(n, v), 0.0, 1.0), q = 1.0 - ndv * ndv, s = vC.z * 7.3;
  vec3 d = normalize(n - v * 0.55), e = normalize(n - v * 0.95);
  float n1 = texture2D(tNoise, n.xy * 0.40 + n.z * 0.23 + vec2(uT * 0.31 + s, -uT * 0.23)).r, n2 = texture2D(tNoise, d.zy * 0.52 - d.x * 0.25 + vec2(-uT * 0.42, uT * 0.31 + s)).g, n3 = texture2D(tNoise, e.xz * 0.36 + e.y * 0.31 + vec2(uT * 0.55, s - uT * 0.37)).r;
  float f1 = smoothstep(0.060, 0.0, abs(n1 - 0.5)), f2 = smoothstep(0.050, 0.0, abs(n2 - 0.5)), f3 = smoothstep(0.10, 0.0, abs(n3 - 0.5));
  float cold = mix(vD.x, vD.y, smoothstep(-0.30, 0.30, dot(n, vF) + (n2 - 0.5) * 0.9));
  vec3 col = mix(vec3(1.40, 0.42, 0.040), vec3(0.18, 0.46, 1.50), cold), hot = mix(vec3(2.6, 1.45, 0.45), vec3(1.4, 2.0, 3.0), cold);
  float core = exp(-q * 13.0), mid = exp(-q * 4.2), soft = smoothstep(0.02, 0.55, ndv), fil = (f1 * ndv * 0.42 + f2 * exp(-q * 2.4) * 0.75 + f3 * mid * 0.45) * soft;
  float gone = smoothstep(vD.z - 0.16, vD.z + 0.16, n1 * 0.55 + n2 * 0.45 + 0.02);                                                      // 散掉：從光絲之間的空隙先破開
  vec3 c = hot * (core * vC.y + fil * fil * 0.8) + col * (mid * 0.40 + fil * 1.15);
  gl_FragColor = vec4(c, clamp(mid * 0.30 + fil * 0.5, 0.0, 1.0) * 0.6) * gone * vC.x;
}`); om.side = THREE.FrontSide;
    orbMesh = mesh(og, om, 'DuelOrb', 23);
    for (i = 0; i < MAXO; i++) orbs.push(null);
    /* ---- 飛出去的光絲 ---- */
    var strip = new THREE.PlaneGeometry(1, 1, SEG, 1), sg = new THREE.InstancedBufferGeometry(); sg.setIndex(strip.index); sg.setAttribute('position', strip.attributes.position);
    ['iA', 'iB', 'iC', 'iD'].forEach(function (n) { iattr(sg, MAXS, n); }); sg.instanceCount = MAXS; var A = sg.attributes.iA.array; for (j = 0; j < MAXS; j++) A[j * 4 + 3] = -99;
    strandMesh = mesh(sg, mat('DuelStrand', { uNow: { value: 0 }, uPx: { value: 0.001 } }, `
attribute vec4 iA, iB, iC, iD;                                     // iA 起點、出生的時間；iB 速度、壽命；iC 顏色、半寬；iD 拖多長（秒）、重力、打轉的半徑、種子
uniform float uNow, uPx; varying vec4 vC; varying vec3 vK;
const float FLOOR = 0.03;
vec3 at(float t){
  float k = 2.0, q = (1.0 - exp(-k * t)) / k; vec3 p = iA.xyz + iB.xyz * q;
  if (iD.y > 0.01) {                                                 // 有重力的：拋物線，落地彈一下
    float vy = iB.y * 0.62, h = max(iA.y - FLOOR, 0.0), t0 = (vy + sqrt(vy * vy + 2.0 * iD.y * h)) / iD.y;
    if (t < t0) p.y = iA.y + vy * t - 0.5 * iD.y * t * t; else { float b = t - t0, v1 = 0.36 * (iD.y * t0 - vy); p.y = FLOOR + max(v1 * b - 0.5 * iD.y * b * b, 0.0); }
  }
  if (iD.z > 0.001) {                                                // 打著轉飛的（魔力、氣流）
    vec3 d = normalize(iB.xyz + 1e-5), a = normalize(cross(d, vec3(0.31, 0.87, 0.39))), b = cross(d, a); float ph = iD.w * 40.0 + q * (5.0 + 5.0 * fract(iD.w * 7.7)) * (fract(iD.w * 3.3) < 0.5 ? 1.0 : -1.0);      // 跟著飛了多遠轉，慢下來就不會原地打圈
    p += (a * cos(ph) + b * sin(ph)) * iD.z * min(q * 3.2, 1.0); p.y = max(p.y, FLOOR);
  }
  return p;
}
void main(){
  float s = position.x + 0.5, t1 = uNow - iA.w, e = t1 / max(iB.w, 1e-3); if (t1 < 0.0 || e >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float t = max(t1 - iD.x * (1.0 - s), 0.0); vec3 p = at(t), g = at(t + 0.006) - p;
  vec4 mv = viewMatrix * vec4(p, 1.0); vec3 dv = (viewMatrix * vec4(g, 0.0)).xyz, sd = cross(dv, mv.xyz); float sl = length(sd); sd = sl > 1e-7 ? sd / sl : vec3(1.0, 0.0, 0.0);
  float w = iC.w * pow(s, 0.75) * sqrt(max(1.0 - pow(s, 9.0), 0.0)) * (1.0 - 0.45 * e) * clamp(-mv.z * 0.19, 0.035, 1.25), wm = uPx * max(-mv.z, 0.05) * 0.75, k = 1.0; if (w < wm) { k = max(w / wm, 0.25 * s); w = wm; }
  mv.xyz += sd * position.y * 2.0 * w; gl_Position = projectionMatrix * mv;
  vC = vec4(iC.rgb, k * smoothstep(0.10, 0.45, -mv.z)); vK = vec3(position.y * 2.0, s, e);
}`, `
varying vec4 vC; varying vec3 vK;
void main(){
  float v = vK.x * vK.x, core = exp(-v * 6.0), glow = max(exp(-v * 2.0) - 0.135, 0.0), e = vK.z, on = (1.0 - e) * (0.12 + 0.88 * vK.y * vK.y);
  vec3 c = mix(vC.rgb, vC.rgb * vec3(0.95, 0.42, 0.22), e * step(vC.b, vC.r));                                                         // 金色的火星越飛越冷：金 → 暗橘
  float hot = (1.0 - smoothstep(0.0, 0.55, e)) * vK.y;
  gl_FragColor = vec4(c * (glow * 0.9 + core * 0.5) + (c * 0.62 + dot(c, vec3(0.30, 0.45, 0.25)) * 0.38) * core * hot * 1.1, 0.4 * glow) * on * vC.a;
}`), 'DuelStrand', 22);
    scene.add(magic);
  }
  function stream(i, a, b, bend, o) {                       // i = 0 玩家、1 牠；bend = 中段往上（世界座標）偏多少
    var s = streams[i], u = s.u; s.core.visible = s.coil.visible = o.k > 0.01; if (!s.core.visible) return;
    u.uA.value.copy(a); u.uB.value.copy(b); u.uC.value.addVectors(a, b).multiplyScalar(0.5); u.uC.value.y += bend || 0; if (o.thin) s.coil.visible = false;
    u.uW.value.set(o.w0, o.w1); u.uSpan.value.set(o.tail || 0, o.head === undefined ? 1 : o.head); u.uWob.value = o.wob || 0; u.uK.value = o.k; u.uT.value = SG.time % 100; u.uPx.value = pixel();
  }
  function streamOff(i) { streams[i].core.visible = streams[i].coil.visible = false; }
  function pixel() { return 2 * Math.tan(cam.fov * Math.PI / 360) / ((SG.gfx && SG.gfx.h) || 720); }      // 一個像素在一公尺遠的地方有多寬
  /* 這一幀的能量球。o = { core 核多亮, dir 軸, flat 壓扁多少, rough 表面翻騰, cold／cold2 兩側是金（0）還是暴風（1）, gone 散掉多少 } */
  var OX = v3(0, 0, -1);
  function orb(i, p, r, k, o) { o = o || {}; orbs[i] = k > 0.01 && r > 0.002 ? { p: p.clone(), r: r, k: k, core: o.core === undefined ? 1 : o.core, d: (o.dir || OX).clone(), flat: o.flat || 0, rough: o.rough === undefined ? 0.04 : o.rough, cold: o.cold || 0, cold2: o.cold2 === undefined ? o.cold || 0 : o.cold2, gone: o.gone || 0 } : null; }
  /* 打中的那一下：一顆球撐開、從光絲之間的空隙破掉。r = 撐到多大 */
  function pop(p, r, o) { o = o || {}; if (pops.length > 2) pops.shift(); pops.push({ p: p.clone(), t: 0.05, dur: o.dur || 0.30, r: r, cold: o.cold || 0, k: o.k || 1, seed: rnd() }); }
  /* 放一根光絲。o = { c 顏色, w 半寬（離鏡頭 5 公尺時）, life, trail 拖多長（秒）, g 重力, curl 打轉的半徑, delay } */
  function strand(p, vx, vy, vz, o) {
    var g = strandMesh.geometry.attributes, j = SI * 4, c = o.c || GOLD, m = o.m || 1; SI = (SI + 1) % MAXS;
    g.iA.array[j] = p.x; g.iA.array[j + 1] = p.y; g.iA.array[j + 2] = p.z; g.iA.array[j + 3] = mt + (o.delay || 0) - (o.pre || 0);
    g.iB.array[j] = vx; g.iB.array[j + 1] = vy; g.iB.array[j + 2] = vz; g.iB.array[j + 3] = o.life || 0.6;
    g.iC.array[j] = c[0] * m; g.iC.array[j + 1] = c[1] * m; g.iC.array[j + 2] = c[2] * m; g.iC.array[j + 3] = o.w || 0.02;
    g.iD.array[j] = o.trail || 0.06; g.iD.array[j + 1] = o.g || 0; g.iD.array[j + 2] = o.curl || 0; g.iD.array[j + 3] = rnd(); dirty = true;
  }
  function magicStep(dt) {                                  // 每幀一次，跟著演出時間走：停格的時候整片火星停在半空
    var i, g = strandMesh.geometry.attributes, u = strandMesh.material.uniforms; mt += dt; u.uNow.value = mt; u.uPx.value = pixel(); strandMesh.visible = true;
    if (dirty) { dirty = false; ['iA', 'iB', 'iC', 'iD'].forEach(function (n) { g[n].needsUpdate = true; }); }
    for (i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t >= pops[i].dur) pops.splice(i, 1); }
  }
  function orbDraw() {                                      // 鏡頭與杖尖都定案之後
    var g = orbMesh.geometry, A = g.attributes.iA.array, B = g.attributes.iB.array, C = g.attributes.iC.array, D = g.attributes.iD.array, n = 0, i, o, k, e;
    for (i = 0; i < 3; i++) if ((o = orbs[i])) {
      A[n] = o.p.x; A[n + 1] = o.p.y; A[n + 2] = o.p.z; A[n + 3] = o.r; B[n] = o.d.x; B[n + 1] = o.d.y; B[n + 2] = o.d.z; B[n + 3] = o.flat; C[n] = o.k; C[n + 1] = o.core; C[n + 2] = 0.17 + i * 0.31; C[n + 3] = o.rough; D[n] = o.cold; D[n + 1] = o.cold2; D[n + 2] = o.gone - 0.2; n += 4;
    }
    for (i = 0; i < pops.length; i++) {
      o = pops[i]; k = o.t / o.dur; e = 1 - Math.pow(1 - k, 3); A[n] = o.p.x; A[n + 1] = o.p.y; A[n + 2] = o.p.z; A[n + 3] = o.r * (0.25 + 0.75 * e); B[n] = 0; B[n + 1] = 1; B[n + 2] = 0; B[n + 3] = 0;
      C[n] = o.k * Math.pow(1 - k, 0.7); C[n + 1] = 1.5 * (1 - k) * (1 - k); C[n + 2] = o.seed; C[n + 3] = 0.09; D[n] = D[n + 1] = o.cold; D[n + 2] = k * 0.85 - 0.2; n += 4;
    }
    orbMesh.material.uniforms.uT.value = SG.time % 100; g.instanceCount = n / 4; orbMesh.visible = n > 0; ['iA', 'iB', 'iC', 'iD'].forEach(function (q) { g.attributes[q].needsUpdate = true; });
  }
  function magicOff() {
    if (!magic) return; streamOff(0); streamOff(1); for (var i = 0; i < MAXO; i++) orbs[i] = null; pops.length = 0; orbMesh.visible = strandMesh.visible = false;
    var A = strandMesh.geometry.attributes.iA; for (i = 0; i < MAXS; i++) A.array[i * 4 + 3] = -99; A.needsUpdate = true;
  }

  /* ---------- 組件 ---------- */
  function near(p) { return clamp(p.distanceTo(cam.position) / 5.5, 0.09, 1.15); }      // 離鏡頭近的東西飛得慢一點、小一點，不然會糊滿畫面
  /* 往 dir 噴的火星：多數慢、少數特別快，會被重力拉下來、落地彈一下。o = { cone 散多開, grav, size, life, c } */
  function sparks(p, dir, n, sp, o) {
    o = o || {}; var i, l, v, q = near(p), c = o.c || GOLD, cone = o.cone === undefined ? 0.7 : o.cone, k;
    for (i = 0; i < n; i++) {
      l = rnd(); v = sp * (0.16 + 1.1 * l * l * l) * (0.35 + 0.65 * q); k = 0.35 + rnd() * rnd() * 1.1;
      strand(p, (dir.x + (rnd() - 0.5) * 2 * cone) * v, (dir.y + (rnd() - 0.5) * 2 * cone) * v, (dir.z + (rnd() - 0.5) * 2 * cone) * v,
        { c: c, m: k, w: (o.size || 0.06) * 0.34 * (0.45 + rnd() * rnd() * 1.2), life: (o.life || 0.6) * (0.55 + rnd() * 0.9), trail: 0.02 + 0.045 * rnd(), g: (o.grav === undefined ? 8 : o.grav) * (0.35 + 0.65 * q), pre: rnd() * 0.07, curl: rnd() < 0.35 ? 0.10 * q : 0 });
    }
  }
  /* 打著轉飛出去的魔力，比火星慢、比火星長 */
  function wisps(p, dir, n, sp, o) {
    o = o || {}; var i, v, q = near(p);
    for (i = 0; i < n; i++) {
      v = sp * (0.45 + rnd() * 0.75) * (0.35 + 0.65 * q); var cone = o.cone === undefined ? 0.8 : o.cone;
      strand(p, (dir.x + (rnd() - 0.5) * 2 * cone) * v, (dir.y + (rnd() - 0.5) * 2 * cone) * v, (dir.z + (rnd() - 0.5) * 2 * cone) * v,
        { c: o.c || GOLD, m: (o.m || 0.8) * (0.6 + rnd() * 0.6), w: (o.w || 0.03) * (0.7 + rnd() * 0.6), life: (o.life || 0.8) * (0.7 + rnd() * 0.6), trail: (o.trail || 0.20) * (0.7 + rnd() * 0.6), curl: (o.curl || 0.22) * (0.5 + rnd()) * q, pre: 0.04 + rnd() * 0.05 });
    }
  }
  /* 貼地翻開的塵土：一團一團小的，不是一整片。v = 往哪裡飄 */
  function dust(x, z, size, o) {
    o = o || {}; var i, n = Math.round(3 + size * 1.6), a, r, v = o.v || A5.set(0, 0, 0), c = o.c || [1, 1, 1], vx = v.x, vz = v.z;
    for (i = 0; i < n; i++) {
      a = rnd() * TAU; r = rnd() * 0.32 * size;
      SG.fx.emit(x + Math.cos(a) * r, 0.10 + rnd() * 0.14, z + Math.sin(a) * r * 0.6, vx * (0.4 + rnd() * 0.8) + (rnd() - 0.5) * 1.6, 0.25 + rnd() * 0.8, vz * (0.4 + rnd() * 0.8) + (rnd() - 0.5) * 1.6, (o.life || 1.2) * (0.6 + rnd() * 0.6), 0.16 * size, 0.42 * size,
        0.155 * c[0], 0.135 * c[1], 0.125 * c[2], SG.fx.S.SMOKE, -0.05, 2.0, 0, 0.36 * (o.a || 0.6), 0, undefined, (rnd() - 0.5) * 0.8, 0.12, 1.4);
    }
  }
  /* 崩起來的石屑：小小的，會彈 */
  function chips(x, z, n, up, o) {
    o = o || {}; var i, a, v;
    for (i = 0; i < n; i++) { a = rnd() * TAU; v = (1.0 + rnd() * 2.6) * (o.sp || 1); SG.fx.emit(x + Math.cos(a) * 0.5, 0.1, z + Math.sin(a) * 0.5, Math.cos(a) * v, up * (0.4 + rnd() * 0.9), Math.sin(a) * v + (o.dz || 0), 0.7 + rnd() * 0.5, 0.05 + rnd() * 0.06, 0.035, 0.05, 0.047, 0.044, SG.fx.S.SMOKE, 13, 0.4, 0, 0.95, 0, rnd() * TAU, (rnd() - 0.5) * 12, 0.02, 1); }
  }
  /* 金色的電從 p 竄開 len 公尺 */
  function lick(p, len, o) { o = o || {}; var a = rnd() * TAU, y = rnd() * 1.6 - 0.6, r = Math.sqrt(Math.max(0, 1 - y * y * 0.6)); SG.fx.arc({ a: p.clone(), b: v3(p.x + Math.cos(a) * r * len, Math.max(0.05, p.y + y * len), p.z + Math.sin(a) * r * len), color: o.c || GOLD, width: o.w || 0.045, life: o.life || 0.16, grow: o.grow || 0.02, rough: 0.20, branch: o.b === undefined ? 1 : o.b, taper: true, restrike: 0.045, bright: o.k || 1 }); }
  /* 咒流打中東西。k = 規模、dir = 咒流的方向：一顆光球撐開，火星順著打中的面往四周濺、少數濺回來，金色的電爬到身上 */
  var F1 = v3(), F2 = v3(), F3 = v3();
  function strike(p, dir, k, o) {
    o = o || {}; var i, a, s1 = F1.crossVectors(dir, UP).normalize().clone(), s2 = F2.crossVectors(s1, dir).normalize().clone(), q = near(p), v, l, r;
    p = F3.copy(p).addScaledVector(dir, -0.18).clone(); pop(p, 0.95 * k * (0.35 + 0.65 * q)); SG.fx.glow(p.x, p.y, p.z, 0.5 * k * q, 1.5 * k * q, 0.12, [1.5, 0.78, 0.24]);
    for (i = 0; i < 125 * k; i++) {                         // 貼著打中的面往外濺：一根一根長短不一，不是一個圈
      a = rnd() * TAU; l = rnd(); v = (2.2 + 16 * l * l * l) * (0.35 + 0.65 * q); r = -0.12 - 0.75 * rnd() * rnd();
      strand(p, (s1.x * Math.cos(a) + s2.x * Math.sin(a) + dir.x * r) * v, (s1.y * Math.cos(a) + s2.y * Math.sin(a) + dir.y * r) * v + 1.6, (s1.z * Math.cos(a) + s2.z * Math.sin(a) + dir.z * r) * v,
        { m: 0.4 + rnd() * rnd() * 1.1, curl: rnd() < 0.3 ? 0.16 * q : 0, w: 0.009 + 0.026 * rnd() * rnd(), life: rnd() < 0.3 ? 1.1 + rnd() * 0.8 : 0.4 + rnd() * 0.6, trail: 0.025 + 0.045 * rnd(), g: 7.5 * (0.35 + 0.65 * q), pre: rnd() * 0.07 });
    }
    wisps(p, A5.copy(dir).multiplyScalar(-0.35).setY(0.35), Math.round(16 * k), 8, { cone: 1, life: 0.8, curl: 0.45, trail: 0.16 });
    for (i = 0; i < 6; i++) lick(p, (1.0 + rnd() * 1.1) * k * (0.4 + 0.6 * q), { w: 0.055, life: 0.16 + rnd() * 0.16, b: 2, k: 1.15 });
  }
  /* 牠身上的餘韻：金色的電還在身上爬、餘燼往下掉，慢慢熄掉（d.burn 秒） */
  function smolder(d, dt) {
    if (!(d.burn > 0)) return; d.burn -= dt; var k = clamp(d.burn / 1.2, 0, 1), fx = SG.fx, n = ['chest', 'gem', 'head', 'wingL', 'wingR'];
    if (rnd() < dt * 11 * k) { spot(d.b, 'chest', F1); F1.x += (rnd() - 0.5) * 0.9; F1.y += (rnd() - 0.5) * 0.9; F1.z += 0.15; lick(F1, 0.5 + rnd() * 0.5, { w: 0.03, life: 0.12, k: 0.8 * k }); }
    if (rnd() < dt * 7 * k) { spot(d.b, 'chest', F1); F1.x += (rnd() - 0.5) * 0.9; var q = near(F1); fx.emit(F1.x, F1.y, F1.z + 0.12, (rnd() - 0.5) * 0.3, 0.7 + rnd() * 0.6, 0.1, 0.9 + rnd() * 0.6, 0.12 * q, 0.42 * q, 0.06, 0.054, 0.054, fx.S.SMOKE, -0.25, 0.8, 0, 0.22 * k, 0, undefined, rnd() - 0.5, 0.2, 1.4); }
    if (rnd() < dt * 60 * k) { spot(d.b, 'chest', F1); F1.x += (rnd() - 0.5) * 1.0; F1.y += (rnd() - 0.5) * 0.8; fx.emit(F1.x, F1.y, F1.z + 0.15, (rnd() - 0.5) * 0.8, 0.4 * rnd(), rnd() * 0.5, 0.5 + rnd() * 0.7, 0.05 * near(F1), 0.012 * near(F1), 2.1, 0.92, 0.22, fx.S.GLOW, 3.2, 1.0, 0, 0, 0, 0, 0, 0.03, 1.2); }
  }

  /* ======================== 換場 ======================== */
  function enter(sh) {
    var d = sh.data, D = SG.duel, own = new Set(), G = SG.game, m = sh.m;
    G.eachInst(function (inst) { own.add(inst.group); });   // 怪物交給 hideOthers（要分辨是誰藏的）
    d.off = SG.gfx.scene.children.filter(function (o) {
      return o.visible && !o.isLight && !o.userData.fx && !own.has(o) && o !== D.root && o !== SG.wizard.group && !(D.keep && D.keep(o));
    });
    d.off.forEach(function (o) { o.visible = false; });
    D.on = true; D.root.visible = true; D.light(true); magic.visible = true;
    d.near = cam.near; cam.near = 0.08; cam.updateProjectionMatrix();      // 手就在鏡頭前面，平常的近截面會切掉它
    S.solo = sh; d.inside = true; m.size = SIZE;
    SG.env.moon.shadow.needsUpdate = true;
    S.list.forEach(function (o) { if (o !== sh) sfx.dropAll(o); });
    G.fieldK0 = G.fieldK;
  }
  function leaveWorld(sh) {
    var d = sh.data, D = SG.duel;
    if (!d.inside) return;
    d.inside = false;
    D.on = false; D.root.visible = false; D.light(false); magicOff();
    D.loot.clear(); if (d.scroll) { d.scroll.free(); d.scroll = null; }
    d.off.forEach(function (o) { o.visible = true; }); d.off = [];
    cam.near = d.near; cam.updateProjectionMatrix();
    SG.gfx.mComp.uniforms.uVignette.value = d.vig0;
    S.solo = null; S.timeK = 1;
    if (SG.env.spellHold) { SG.env.spellHold = false; SG.env.spellLight.distance = 9; }
    SG.env.moon.shadow.needsUpdate = true;
  }

  /* ======================== 牠：動作、走位、飛行 ======================== */
  function info(b, name) { return (b.m.C.clips && b.m.C.clips[name]) || { dur: 1.2, at: {} }; }
  function at(b, name, key, def) { var a = info(b, name).at; return a && a[key] !== undefined ? a[key] : def; }
  function clip(b, name, mix, rate) {                       // 換動作（同一個動作不會重來，要重來用 again）
    b.rate = rate || 1; b.hold = -1; b.queue = null;
    if (b.c.clip === name) return;
    b.c.clip = name; b.c.t = 0; b.c.mix = mix === undefined ? 0.25 : mix;
  }
  function again(b, name, mix, rate) { b.c.clip = ''; clip(b, name, mix, rate); }
  function then(b, list) { b.queue = list; }                // 這個動作演完接著演：[[名稱, 混合秒數, 速度], …]
  function eyeYaw(b) { return Math.atan2(EYE.x - b.p.x, EYE.z - b.p.z); }
  function walk(b, x, z) { b.to.set(x, 0, z); b.mode = 'walk'; b.v = 0; }
  function hopBack(sh, b, x, z, dur) {                      // 振翅往後躍開，臉一直朝著玩家
    var p = b.p; snd('hippo.wingbig', p); thud(sh, p.x, p.z, 0.35);
    fly(b, [p.clone(), v3(lerp(p.x, x, 0.45), 1.15, lerp(p.z, z, 0.45)), v3(x, 0, z)], { dur: dur || 1.05, clip: 'fly', mix: 0.12, rate: 1.7, land: true, soft: 0.45, back: true, turn: 9 });
  }
  function stand(b) { b.mode = 'stand'; b.yawT = null; b.path = null; }
  /* 沿曲線飛：pts = 腳底原點經過的點；o = { dur, ease, clip, flap, land（最後落地）, then（演完做什麼）} */
  function fly(b, pts, o) {
    b.mode = 'path'; b.path = { c: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), u: 0, o: o, yr: 0, land: false };
    if (o.clip) clip(b, o.clip, o.mix === undefined ? 0.3 : o.mix, o.rate);
  }
  function shove(b, dist, dur) { b.push = { d: dist, t: 0, dur: dur, x: Math.sin(b.yaw), z: Math.cos(b.yaw) }; }      // 被打退
  function spot(b, name, out) { return K.anchor(b.m, name, out); }
  function snd(name, p, o) { o = o || {}; o.x = p.x; o.y = p.y; o.z = p.z; return sfx.play(name, o); }
  function thud(sh, x, z, k) {                              // 重重踩到地上：塵土貼地往兩邊翻、碎石彈起來
    var fx = SG.fx, i, a, sp, D = SG.duel;
    for (i = 0; i < 14 * k; i++) {
      a = rnd() * TAU; sp = 2 + rnd() * 4.5;
      fx.emit(x + Math.cos(a) * 0.7, 0.12, z + Math.sin(a) * 0.7, Math.cos(a) * sp, 0.3 + rnd() * 1.1, Math.sin(a) * sp, 0.9 + rnd() * 0.8, 0.5, 1.7 + rnd() * 1.2,
        0.17, 0.145, 0.13, fx.S.SMOKE, 0, 2.4, 0, 0.3, 0, undefined, (rnd() - 0.5), 0.12, 1.4);
    }
    chips(x, z, Math.round(12 * k), 3.6 * Math.sqrt(k), { sp: 1.2 });
    D.feathers.burst(A5.set(x, 1.4, z), Math.round(7 * k), 2.2);
    shake(sh, 0.55 * k);
  }
  function beastStep(sh, dt) {
    var d = sh.data, b = d.b, c = b.c, m = b.m, f = m.data.flight, sz = m.size, C = info(b, c.clip), pt = c.t, i, k, dx, dz, L, want, x0 = b.p.x, z0 = b.p.z;
    // ---- 動作的時間 ----
    c.t += dt * b.rate;
    if (b.hold >= 0 && c.t >= b.hold) c.t = b.hold - 0.007 + 0.007 * Math.sin(d.rt * 19);            // 停在預備動作，繃著微微發抖（b.hold 會跟著蓄力往前推，見 wind）
    if (b.queue && b.queue.length && c.t >= C.dur) { var q = b.queue, n = q[0]; clip(b, n[0], n[1], n[2]); if (q.length > 1) b.queue = q.slice(1); if (n[0] === 'stagger') shove(b, 0.9, 1.0); }
    if (c.clip === 'paw' && b.p.y < 0.05) (C.at.scrape || [0.35, 0.8]).forEach(function (s) {
      if (sfx.cross(pt, c.t, s)) {
        spot(b, 'clawR', A1); snd('hippo.scrape', A1);
        SG.fx.burst(A1.x, 0.08, A1.z, 14, 1, 5, 0.4, 0.045, [2.4, 1.2, 0.35], 9, 0.035, 1.4); SG.fx.smoke(A1.x, 0.1, A1.z, 2, 0.8, 0.4, [0.14, 0.13, 0.13], 0.3, 0.4, 0.9);
      }
    });
    // ---- 位置 ----
    if (b.mode === 'path') {
      var P = b.path, o = P.o, e, pe = P.u;
      P.u = Math.min(1, P.u + dt / o.dur); e = o.ease ? o.ease(P.u) : P.u;
      P.c.getPointAt(clamp(e, 0, 1), b.p); P.c.getTangentAt(clamp(e, 0.001, 0.999), A1);
      want = o.back ? eyeYaw(b) : Math.atan2(A1.x, A1.z); k = wrap(want - b.yaw);
      if (o.face) { want = lerp(0, 1, ss(o.face, 1, P.u)); k = wrap(b.yaw + k * (1 - want) + wrap(eyeYaw(b) - b.yaw) * want - b.yaw); }
      var ty = k * (1 - Math.exp(-dt * (o.turn || 7))); b.yaw += ty;
      P.yr = damp(P.yr, dt > 0 ? ty / dt : 0, 8, dt);
      k = o.land ? 1 - ss(0.72, 0.98, P.u) : 1;
      if (o.back) b.pitch = damp(b.pitch, -0.16 * k, 6, dt);
      else b.pitch = damp(b.pitch, clamp(-Math.asin(clamp(A1.y, -1, 1)) * 0.75, -0.8, 1.0) * k - (1 - k) * 0.22 * (P.u < 0.985 ? 1 : 0), 7, dt);
      b.roll = damp(b.roll, clamp(-P.yr * 0.42, -0.95, 0.95) * k, 5, dt);
      c.bank = b.roll;
      if (o.land && !P.land && (1 - P.u) * o.dur <= at(b, 'land', 'touch', 0.35)) { P.land = true; clip(b, 'land', 0.2); then(b, [['stance', 0.35]]); snd('hippo.wingbig', b.p); }
      if (o.on) o.on(P.u, pe, P);
      if (P.u >= 1) { b.path = null; b.mode = 'stand'; b.yawT = null; if (o.land) { b.p.y = 0; thud(sh, b.p.x, b.p.z, o.soft || 1); snd('hippo.land', b.p, { gain: o.soft ? 0.6 : 1 }); } if (o.then) o.then(); }
    } else {
      b.pitch = damp(b.pitch, 0, 9, dt); b.roll = damp(b.roll, 0, 7, dt);
      if (b.mode === 'walk') {
        // 踱步：身體只斜過去一半（一直側著臉盯住玩家），斜著走、往後退也行，不用整隻轉過去再轉回來
        dx = b.to.x - b.p.x; dz = b.to.z - b.p.z; L = Math.hypot(dx, dz) || 1e-4;
        b.v = damp(b.v, 3.1 * clamp(L / 0.8, 0.35, 1), 7, dt);
        want = Math.atan2(dx, dz); k = eyeYaw(b); k += clamp(wrap(want - k), -0.8, 0.8) * clamp(L / 0.9, 0, 1);
        b.yaw += wrap(k - b.yaw) * (1 - Math.exp(-dt * 3.4));
        var go = Math.min(L, b.v * dt); b.p.x += dx / L * go; b.p.z += dz / L * go;
        clip(b, 'walk', 0.3); gait(sh, b, go * (Math.cos(want - b.yaw) < -0.2 ? -1 : 1));
        if (L < 0.12 || go >= L) stand(b);
      } else if (b.mode === 'run') {                       // 直直衝過來（位置由回合的程式決定），這裡只管步伐
        gait(sh, b, Math.hypot(b.p.x - b.lx, b.p.z - b.lz));
      } else if (b.mode === 'stand') {
        want = b.yawT === null || b.yawT === undefined ? eyeYaw(b) : b.yawT; k = wrap(want - b.yaw);
        var still = c.clip === 'stance' || c.clip === 'walk';
        if (still && Math.abs(k) > (b.turning ? 0.05 : 0.22)) {                                       // 轉身要踏步，不能原地滑
          b.turning = true; var tn = clamp(k * 2.6, -2.1, 2.1) * dt; b.yaw += tn; clip(b, 'walk', 0.25); gait(sh, b, Math.abs(tn) * 1.05 * sz, true);
        } else { if (b.turning) { b.turning = false; } if (c.clip === 'walk') clip(b, 'stance', 0.35); if (!still && !b.stiff) b.yaw += k * (1 - Math.exp(-dt * 1.2)); }
      }
      if (b.push) {
        var ps = b.push; k = ps.t / ps.dur; ps.t += dt; if (k >= 1) b.push = null;
        else { L = ps.d / ps.dur * 2 * (1 - k) * dt; b.p.x -= ps.x * L; b.p.z -= ps.z * L; }
      }
    }
    b.lx = b.p.x; b.lz = b.p.z;
    if (c.clip === 'fly') { i = info(b, 'fly').dur || 0.6; if (Math.floor(pt / i) !== Math.floor(c.t / i)) snd('hippo.wing', b.p); }
    b.vel.set((b.p.x - x0) / Math.max(dt, 1e-4), 0, (b.p.z - z0) / Math.max(dt, 1e-4));
    k = d.stop > 0 ? 0.075 : 0;                             // 停格的時候原地震一下
    f.x = b.p.x + k * Math.sin(d.rt * 230); f.y = b.p.y + k * 0.5 * Math.sin(d.rt * 310 + 1); f.z = b.p.z; f.yaw = b.yaw; f.pitch = b.pitch; f.roll = b.roll;
    // ---- 狀態慢慢靠過去 ----
    c.rage = damp(c.rage, b.rage, 4, dt); c.charge = damp(c.charge, b.chg, 7, dt); c.hurt = damp(c.hurt, b.hurt, 2.5, dt);
    c.gust = damp(c.gust, 0.18 + 0.5 * d.st.wind, 3, dt);
    c.look = b.look; c.lookK = damp(c.lookK, b.lookK, 5, dt); c.pin = damp(c.pin, b.pin, 8, dt);
    c.bagL = damp(c.bagL, b.bagL, 6, dt); c.bagR = damp(c.bagR, b.bagR, 6, dt);
  }
  function gait(sh, b, go, soft) {                          // 走、跑：步態相位依走過的距離推進；每一步有聲音與塵土
    var gl = b.c.clip === 'gallop', C = b.m.C, st = (gl ? C.gallopStride : C.walkStride) || (gl ? 4.2 : 2.0), n0 = Math.floor(b.c.ph / TAU * 4);
    b.c.ph += go / (st * b.m.size) * TAU;
    var n1 = Math.floor(b.c.ph / TAU * 4);
    if (n1 === n0 || !b.m.inst) return;
    spot(b, ['hoofL', 'clawL', 'hoofR', 'clawR'][n1 & 3], A2);
    snd(n1 & 1 ? 'hippo.claw' : 'hippo.hoof', A2, { gain: gl ? 1.1 : soft ? 0.45 : 0.7 });
    if (gl) { A2.y = 0.08; sparks(A2, A1.set(-Math.sin(b.yaw) * 0.6, 0.5, -Math.cos(b.yaw) * 0.6), 7, 6, { cone: 0.6, size: 0.055, life: 0.45 }); chips(A2.x, A2.z, 3, 3.4, { dx: -Math.sin(b.yaw) * 2, dz: -Math.cos(b.yaw) * 2 }); dust(A2.x, A2.z - 0.3, 2.7, { a: 0.55, v: v3((rnd() - 0.5) * 2, 0, -1.5), life: 1.2 }); shake(sh, 0.16 * clamp(1.3 - A2.distanceTo(EYE) / 12, 0.1, 1)); }
  }

  /* ======================== 鏡頭 ======================== */
  function shake(sh, k) { sh.data.shk = Math.max(sh.data.shk, k); }
  function cut(d, fn, fov, dur, wiz) { d.cut = { fn: fn, fov: fov, dur: dur, t: 0, wiz: !!wiz }; }     // 插一個外部鏡頭；dur 秒後切回第一人稱。wiz = 鏡頭裡看得到巫師
  function kick(d, x, y, z, roll, fov) { d.ev.x += x; d.ev.y += y; d.ev.z += z; d.rv += roll || 0; d.fk += fov || 0; }     // 身體被推一下
  function punch(d, stop, slow, k) { d.stop = Math.max(d.stop, stop); d.slow = d.slowT = slow; d.slowK = k; }      // 打擊感：停格 stop 秒 → slow 秒的慢動作（k = 時間倍率），尾巴平順地回到正常
  function camStep(sh) {
    var d = sh.data, dt = d.real, c = sh.camShot, t = d.rt, sk = d.shk;
    d.shk *= Math.exp(-dt * 5.5);
    if (d.field) {                                          // 還在原本的場地
      K.camSpring(c.pos, d.cv, d.cp, d.om, dt); K.camSpring(c.tgt, d.cqv, d.cq, d.om * 1.1, dt);
      c.fov = damp(c.fov, d.fovT, 3.2, dt); c.roll = damp(c.roll, 0, 4, dt);
      jitter(c, sk, t); return;
    }
    // 第一人稱：身體的位移、側傾都是彈簧；視線追著目標，稍微落後
    var n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, i;
    for (i = 0; i < n; i++) {
      d.ev.x += ((d.eoT.x - d.eo.x) * 58 - d.ev.x * 11) * h; d.ev.y += ((d.eoT.y - d.eo.y) * 70 - d.ev.y * 12) * h; d.ev.z += ((d.eoT.z - d.eo.z) * 34 - d.ev.z * 9) * h;
      d.eo.x += d.ev.x * h; d.eo.y += d.ev.y * h; d.eo.z += d.ev.z * h;
      d.rv += ((d.rollT - d.roll) * 60 - d.rv * 11) * h; d.roll += d.rv * h;
      d.fk += -d.fk * 6 * h;
    }
    K.camSpring(d.look, d.lookV, d.lookT, d.lom, dt);
    d.fov = damp(d.fov, d.fovT, 4.5, dt);
    if (S.wiz) S.wiz.show = false;
    if (d.cut) {
      d.cut.t += dt;
      if (d.cut.t < d.cut.dur) {
        c.roll = d.cut.fn(d.cut.t / d.cut.dur, c.pos, c.tgt, d.cut.t) || 0; c.fov = d.cut.fov;
        jitter(c, sk * 0.7 + 0.03, t); d.fp = false; if (S.wiz) S.wiz.show = d.cut.wiz; return;
      }
      d.cut = null;
    }
    d.fp = true;
    c.pos.set(EYE.x + d.eo.x + Math.sin(t * 0.9) * 0.012, EYE.y + d.eo.y + Math.sin(t * 1.7) * 0.014, EYE.z + d.eo.z);
    c.tgt.copy(d.look); c.fov = d.fov + d.fk; c.roll = d.roll + Math.sin(t * 0.7) * 0.004;
    jitter(c, sk + d.trem, t);
  }
  function jitter(c, k, t) {                                // 震動：幾個不成比例的頻率疊起來；只動視線與一點位置
    if (k < 0.002) return;
    var L = c.pos.distanceTo(c.tgt) * 0.02 * k;
    A5.set(Math.sin(t * 61) + 0.6 * Math.sin(t * 37 + 1), Math.sin(t * 53 + 2) + 0.6 * Math.sin(t * 29), Math.sin(t * 47 + 4));
    c.tgt.addScaledVector(A5, L); c.pos.addScaledVector(A5, 0.012 * k); c.roll += Math.sin(t * 43) * 0.008 * k;
  }

  /* ======================== 分數與掉落 ======================== */
  function toScreen(p) { cam.project2(p.x, p.y, p.z, PR); return PR[3] > 0.1; }
  function fling(d, text, x, y, val, mul, size) { d.flies.push({ text: text, x: x, y: y, t: 0, val: val, mul: mul, s: size || 1 }); }
  function drop(sh, r, from) {
    var d = sh.data, b = d.b, D = SG.duel, q = { t: 0, r: r.drop, last: r.last, p: v3(), done: false };
    d.dropN++;
    if (r.drop.kind === 'coin') {
      var share = r.drop.amt / d.plan.sum, big = r.last;
      ['bagL', 'bagR'].forEach(function (k, i) {
        if (!big && (i === 0) !== (r.s < 0)) return;
        spot(b, k, A1);
        var TF = big ? 1.15 : 0.95; A2.set((i ? 1.7 : -1.7) * (big ? 1 : 0.8), 0, big ? 1.2 : 2.4).sub(A1).multiplyScalar(1 / TF); A2.y += 4.9 * TF;
        D.loot.burst(A1, A2, big ? 90 : Math.round(26 + 90 * share), { gems: big ? 0.45 : 0.25, big: big ? 0.5 : 0.18, spread: big ? 1.5 : 1 });
        q.p.copy(A1); q.v = A2.clone();
        b[k] = big ? 0 : Math.max(0.35, b[k] - 0.16);
      });
      snd('duel.bag', q.p); snd('duel.gems', q.p, { delay: 0.35 });
      if (big) q.v.x = 0;
    } else {
      var left = d.dropN % 2; spot(b, left ? 'scrollL' : 'scrollR', q.p);
      b.c.scrolls = Math.max(0, b.c.scrolls - 1);
      var s = q.s = d.scroll = D.scroll.take();
      s.write(r.drop.kind === 'mul' ? { kind: 'mul', text: '×' + r.drop.mul } : { kind: 'coin', text: K.fmtCoin(r.drop.amt) });
      s.set({ open: 0, ink: 0, burn: 0, sway: 1 });
      q.from = q.p.clone(); q.to = v3(); q.spin = (rnd() < 0.5 ? -1 : 1) * (9 + rnd() * 3);
      snd('scroll.fly', q.p); D.feathers.burst(q.p, 5, 2.5);
    }
    d.drops.push(q);
  }
  var POP = 0.42, GOC = 1.2, FLY = 0.62;                    // 掉錢：金額幾秒後浮出來、幾秒後飛向計分板、飛幾秒
  function dropStep(sh, dt) {
    var d = sh.data, D = SG.duel, i, q, u, k;
    for (i = d.drops.length - 1; i >= 0; i--) {
      q = d.drops[i]; u = q.t += dt;
      if (q.r.kind === 'coin') {
        if (q.p.y > 0.2 || q.v.y > 0) { q.v.y -= 9.8 * dt; q.p.addScaledVector(q.v, dt); q.p.y = Math.max(0.2, q.p.y); q.p.z = Math.min(q.p.z, 3.4); }
        if (u > (q.last ? 1.15 : POP) && !q.pop) { q.pop = true; q.y = 0; }
        if (u > (q.last ? 2.2 : GOC)) {
          q.p.y += 0.75; toScreen(q.p); fling(d, '+' + K.fmtCoin(q.r.amt), clamp(PR[0], 260, 1020), clamp(PR[1], 150, 520), q.r.amt, 0, q.last ? 1.5 : 1.1);
          d.drops.splice(i, 1); q.done = true;
        }
        continue;
      }
      // 卷軸：從鞍旁彈起來，翻滾著飛到眼前 → 停住、往兩邊拉開 → 墨字由中間燒亮 → 停著看 → 從邊緣燒成餘燼，數字飛進計分板
      var s = q.s, F = 0.48, O = 0.28, INK = 0.32, HOLD = q.r.kind === 'mul' ? 0.65 : 0.5, T1 = F + O, T2 = T1 + INK, T3 = T2 + HOLD, T4 = T3 + 0.45;
      A1.subVectors(d.look, EYE); A1.y = 0; if (A1.lengthSq() < 0.01) A1.set(0, 0, -1); A1.normalize();
      A2.set(-A1.z, 0, A1.x);                                // 右手邊
      q.to.copy(EYE).add(d.eo).addScaledVector(A1, 2.75).addScaledVector(A2, -0.16); q.to.y = 1.98 + Math.sin(d.rt * 1.6) * 0.025;
      k = clamp(u / F, 0, 1); var e = 1 - Math.pow(1 - k, 2.2);
      s.group.position.lerpVectors(q.from, q.to, e); s.group.position.y += Math.sin(Math.PI * k) * 1.25 * (1 - k * 0.3);
      var fy = Math.atan2(-A1.x, -A1.z), un = Math.pow(1 - e, 1.4);
      s.group.rotation.set(0.05 + un * q.spin * 0.6, fy + un * 2.5 + Math.sin(d.rt * 1.1) * 0.05, un * q.spin + Math.sin(d.rt * 1.35 + 1) * 0.02, 'YXZ');
      var op = clamp((u - F * 0.86) / O, 0, 1), ink = clamp((u - T1) / INK, 0, 1), bn = clamp((u - T3) / 0.45, 0, 1); q.free = u > T3 + 0.12;
      s.set({ open: op, ink: ink, burn: bn, sway: 1 - 0.6 * op });
      if (u < F * 0.8) { D.hand.aim.copy(s.group.position); d.beam = { mode: 'tether', p: s.group.position, head: clamp(u / 0.14, 0, 1), k: 0.55 * (1 - ss(F * 0.6, F * 0.8, u)) }; d.orb = 0.3 * (1 - k); } else if (d.beam && d.beam.mode === 'tether') { d.beam = null; d.orb = 0; }
      if (sfx.cross(u - dt, u, F * 0.7)) D.hand.set('rest');
      if (sfx.cross(u - dt, u, T3)) D.hand.set('ready');
      if (sfx.cross(u - dt, u, F * 0.86)) sfx.play('scroll.open');
      if (sfx.cross(u - dt, u, T1)) sfx.play('scroll.ink');
      if (ink > 0 && ink < 1 && rnd() < dt * 60) { A3.copy(s.group.position).addScaledVector(A2, (rnd() - 0.5) * s.width * 0.7 * ink); SG.fx.emit(A3.x, A3.y + (rnd() - 0.5) * 0.3, A3.z, 0, 0.3 + rnd() * 0.5, 0.2, 0.4 + rnd() * 0.4, 0.035, 0.008, 2.4, 1.2, 0.35, SG.fx.S.GLOW, -0.4, 1, 0, 0, 0, 0, 0, 0.05, 1.2); }
      if (sfx.cross(u - dt, u, T2)) { shake(sh, q.r.kind === 'mul' ? 0.4 : 0.2); sfx.play(q.r.kind === 'mul' ? 'duel.mult' : 'duel.score', { gain: 0.7 }); d.fk -= 2.2; }
      if (sfx.cross(u - dt, u, T3)) {
        sfx.play('scroll.burn'); toScreen(s.group.position);
        if (q.r.kind === 'mul') fling(d, 'X' + q.r.mul, PR[0], PR[1], 0, q.r.mul, 1.5); else fling(d, '+' + K.fmtCoin(q.r.amt), PR[0], PR[1], q.r.amt, 0, 1.15);
      }
      if (bn > 0 && rnd() < dt * 90) { A3.copy(s.group.position).addScaledVector(A2, (rnd() - 0.5) * s.width); SG.fx.emit(A3.x, A3.y + (rnd() - 0.5) * 0.5, A3.z, (rnd() - 0.5) * 0.4, 0.2 + rnd() * 0.7, (rnd() - 0.5) * 0.4, 0.6 + rnd() * 0.6, 0.04, 0.008, 2.2, 0.9, 0.2, SG.fx.S.GLOW, -0.3, 0.8, 0, 0, 0, 0, 0, 0.05, 1.2); }
      if (bn > 0 && bn < 0.85) for (var j = 0; j < 2; j++) if (rnd() < dt * 75) {      // 火舌貼著燒到的邊往上捲，灰片與煙被熱氣帶起來，慢半拍才散
        var e2 = 1 - bn * 0.75; A3.copy(s.group.position).addScaledVector(A2, (rnd() < 0.5 ? -1 : 1) * s.width * 0.5 * e2 * (0.75 + rnd() * 0.25)).addScaledVector(A1, -0.03); A3.y += (rnd() - 0.45) * 0.5 * e2; if (rnd() < 0.5) { A3.copy(s.group.position).addScaledVector(A2, (rnd() - 0.5) * s.width * e2); A3.y += 0.24 * e2; }
        SG.fx.emit(A3.x, A3.y, A3.z, (rnd() - 0.5) * 0.15, 0.35 + rnd() * 0.5, 0, 0.22 + rnd() * 0.26, 0.10 + rnd() * 0.07, 0.02, 1.5, 0.52, 0.10, SG.fx.S.FLAME, -0.6, 1, 0, 0, 0, undefined, (rnd() - 0.5) * 2, 0.05, 1.2);
        if (rnd() < 0.35) SG.fx.emit(A3.x, A3.y, A3.z, (rnd() - 0.5) * 0.5, 0.5 + rnd() * 0.6, (rnd() - 0.5) * 0.3, 0.9 + rnd() * 0.7, 0.026, 0.014, 0.05, 0.035, 0.026, SG.fx.S.CHIP, -0.15, 1.1, 0, 0.9, 0, undefined, 7 * (rnd() - 0.5), 0.02, 0.8);
        if (rnd() < 0.3) SG.fx.emit(A3.x, A3.y + 0.05, A3.z, (rnd() - 0.5) * 0.12, 0.4 + rnd() * 0.3, 0, 0.8 + rnd() * 0.5, 0.05, 0.26, 0.10, 0.09, 0.085, SG.fx.S.SMOKE, -0.1, 0.8, 0, 0.22, 0, undefined, rnd() - 0.5, 0.15, 1.3);
      }
      if (u >= T4) { s.free(); if (d.scroll === s) d.scroll = null; d.drops.splice(i, 1); q.done = true; }
    }
  }
  function busy(d) { return d.drops.some(function (q) { return q.r.kind !== 'coin' ? !q.free : q.t < 0.8; }); }     // 還有卷軸擋在眼前（開始燒了就算讓開）：牠先別動
  /* 數字飛到計分板：先在原地頓一下，再沿弧線飛下去（真實時間） */
  function flyStep(sh) {
    var d = sh.data, i, f;
    for (i = d.flies.length - 1; i >= 0; i--) {
      f = d.flies[i]; f.t += d.real;
      if (f.t < FLY) continue;
      d.flies.splice(i, 1); if (d.r && !d.r.last) mark(d);
      if (f.mul) { d.mult *= f.mul; d.multT = d.rt; sfx.play('duel.mult'); shake(sh, 0.3); }
      else { d.score += f.val; d.scoreT = d.rt; sfx.play('duel.score'); }
    }
    d.sShow = Math.abs(d.score - d.sShow) < 1 ? d.score : damp(d.sShow, d.score, 9, d.real);
  }

  /* ======================== 演出 ======================== */
  function go(d, name) { d.ph = name; d.t0 = null; d.f = {}; }
  function once(d, k) { if (d.f[k]) return false; d.f[k] = true; return true; }
  function chest(d, out) { return spot(d.b, 'chest', out); }
  function watch(d, om, name, dy) { spot(d.b, name || 'chest', d.lookT); d.lookT.y += dy || 0; d.lom = om; }
  var PH = {};

  /* ---------- 原本的場地 ---------- */
  PH.roar = function (sh, d, u, dt) {
    var b = d.b, W = SG.CFG.wizard, s = d.side, sz = sh.m.size;
    b.yawT = Math.atan2(W.x - b.p.x, W.z - b.p.z); b.yaw += wrap(b.yawT - b.yaw) * (1 - Math.exp(-dt * 6)); b.stiff = true;
    if (once(d, 'a')) { again(b, 'rear', 0.18); b.rage = 1; snd('hippo.hurt', b.p); }
    if (u > at(b, 'rear', 'up', 0.55) - 0.1 && once(d, 'b')) { snd('hippo.screech', b.p); shake(sh, 0.7); snd('hippo.wingbig', b.p); }
    if (u > at(b, 'rear', 'land', 1.45) && once(d, 'c')) { snd('hippo.land', b.p); SG.fx.shock(b.p.x, b.p.z + 1, 2.6, [0.3, 0.3, 0.34]); shake(sh, 0.6); }
    A1.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A2.set(A1.z * s, 0, -A1.x * s);
    if (u < 1.62) {                                        // 低角度仰拍：前腳在頭頂上抓
      d.cp.copy(b.p).addScaledVector(A1, 3.6 * LOW - u * 0.5).addScaledVector(A2, 3.2 * LOW); d.cp.y = 0.55 + u * 0.1;
      d.cq.copy(b.p); d.cq.y = 2.9 * sz; d.om = 5.2; d.fovT = 2 * Math.atan(LOWFOV * sz / LOW) * 180 / Math.PI;
    } else {                                               // 繞到巫師背後，看著牠，往後腦推進去
      if (u < 2.98) spot(b, 'head', d.cq); else d.cq.y += d.real * 2.2; var k = ss(1.95, 2.75, u);      // 牠從頭頂過去：最後只往上帶一點，不要整個人往後仰
      if (once(d, 'behind')) { var c = sh.camShot; c.pos.set(W.x + 1.05 * s, 5.75, 14.6); c.tgt.copy(d.cq); d.cv.set(0, 0, 0); d.cqv.set(0, 0, 0); c.fov = 42; }      // 直接切過去：從低角度拉過來會穿過露台的火盆
      d.cp.set(W.x + 0.95 * (1 - k) * s, lerp(5.6, W.y + 1.5, k), lerp(14.2, W.z + 0.05, k)); d.om = lerp(5.5, 9, k); d.fovT = lerp(40, 62, k);
      S.wiz.show = sh.camShot.pos.distanceTo(A3.set(W.x, W.y + 1.45, W.z)) > 0.85;
      d.vig = 0.55 * k;
      if (u > 2.0 && once(d, 'd')) sfx.play('whoosh.cine', { pitch: 0.7 });
    }
    if (u > 2.2 && once(d, 'e')) {                        // 撲過來，從頭頂上方掠過去
      again(b, 'leap', 0.15, 1.5); b.look = cam.position; b.lookK = 1; snd('hippo.screech', b.p, { pitch: 0.92, gain: 0.8 });
      A3.set(W.x + 0.35 * s, W.y + 2.3, W.z - 1.2); A4.lerpVectors(b.p, A3, 0.5); A4.y += 0.5;
      fly(b, [b.p.clone(), A4.clone(), A3.clone(), v3(W.x - 1.0 * s, W.y + 5.2, W.z + 8)], { dur: 1.3, ease: function (x) { return x * x * (0.7 + 0.3 * x); }, on: function (x) { if (x > 0.22 && x < 0.3) clip(b, 'fly', 0.2, 1.6); } });
    }
    if (u > 2.45) {                                        // 翅膀一搧，風暴雲從牠背後湧出來，把鏡頭整個捲進去
      var V = SG.duel.veil;
      if (once(d, 'veil')) { V.begin({ grow: 0, tun: 0.9, floor: 0 }); sfx.play('whoosh.cine', { pitch: 0.62, gain: 1.1 }); }
      spot(b, 'chest', V.src); V.split = Math.max(1.4, V.src.distanceTo(cam.position) + 2.2); if (u > 3.0) V.src.copy(d.cq); else V.src.addScaledVector(A1, -1.5);
      V.grow = ss(2.40, 3.20, u); V.speed = lerp(4, 24, ss(2.6, 3.3, u)); V.thick = ss(3.10, 3.32, u);
      if (u > 2.92 && once(d, 'v1')) { V.bolt(1.1, 0.25 * s, 0.35); sfx.play('duel.thunder', { gain: 0.8 }); }
    }
    if (u > 2.85 && once(d, 's')) snd('hippo.flyby', b.p, { gain: 1.2 });
    if (u > 3.36) go(d, 'arrive');
  };

  /* ---------- 抵達 ---------- */
  /* 牠一路：雲裡 → 衝出雲頂 → 掠過石臺（巫師的頭頂）→ 繞一圈回來落地 */
  var FLYIN = [[-17, -13, 60], [-13, -7, 47], [-7.8, 1.0, 36], [-3.0, 5.4, 25.5], [-0.2, 4.4, 13], [0.3, 3.0, 4.5], [-1.8, 3.9, -5], [-6.8, 6.6, -14], [-3.5, 9.0, -23], [4.5, 8.8, -21.5], [7.6, 7.0, -13], [4.2, 4.2, -7], [0.5, 0, -2.2]];
  /* 鏡頭跟在牠後面一鏡到底，最後落進巫師的眼睛：[秒, x, y, z] */
  var RIDE = [[0, -8.2, -13.0, 65], [0.69, -4.4, -7.8, 52.5], [1.28, -0.3, -0.2, 43], [1.70, 2.0, 3.6, 35.5], [2.10, 3.2, 4.9, 27], [2.50, 2.3, 4.2, 17.8], [2.82, 0.6, 2.5, 11], [3.06, 0, 1.7, 7.5]];
  function ride(t, P) {                                    // 時間不等距的平滑曲線：每一點的速度取前後兩點的平均，最後一點慢下來
    var n = RIDE.length, i = 0, j, a, b, h, x, m0, m1, e = [0, 0, 0]; t = clamp(t, 0, RIDE[n - 1][0]);
    while (i < n - 2 && t > RIDE[i + 1][0]) i++;
    a = RIDE[i]; b = RIDE[i + 1]; h = b[0] - a[0]; x = (t - a[0]) / h;
    for (j = 1; j < 4; j++) {
      m0 = i ? (b[j] - RIDE[i - 1][j]) / (b[0] - RIDE[i - 1][0]) : (b[j] - a[j]) / h; m1 = i < n - 2 ? (RIDE[i + 2][j] - a[j]) / (RIDE[i + 2][0] - a[0]) : (b[j] - a[j]) / h * 0.35;
      e[j - 1] = (2 * x * x * x - 3 * x * x + 1) * a[j] + (x * x * x - 2 * x * x + x) * h * m0 + (3 * x * x - 2 * x * x * x) * b[j] + (x * x * x - x * x) * h * m1;
    }
    P.set(e[0], e[1], e[2]);
  }
  PH.arrive = function (sh, d, u, dt) {
    var b = d.b, D = SG.duel, h = D.hand, V = D.veil, T = RIDE[RIDE.length - 1][0];
    if (once(d, 'in')) {
      d.field = false; enter(sh); d.vig = 0.2;
      V.begin({ thick: 1, split: 11, speed: 5, top: 9, tun: 0.92 }); V.world(false);
      b.mode = 'none'; b.path = null; b.p.set(-17, -13, 60); b.stiff = false; b.yaw = Math.PI; b.c.rage = b.rage = 0.2; b.look = null; b.lookK = 0;
      d.st.wind = 0.8; d.st.storm = 0.25; d.st.rune = 0.25;
      d.look.set(0, 3.5, -6); d.lookT.copy(d.look); d.lookV.set(0, 0, 0); d.lom = 5; d.fov = d.fovT = 58;
      S.wiz = { show: false, x: EYE.x, y: 0, z: EYE.z + 0.1, yaw: 0 };
      h.set('rest'); sfx.hold(sh, 'wind', 'duel.wind', { gain: 0.8, fade: 0.6, life: 90 });
      fly(b, FLYIN.map(function (p) { return v3(p[0], p[1], p[2]); }), { dur: 5.35, clip: 'fly', mix: 0, rate: 1.15, land: true, face: 0.90, ease: function (x) { return x < 0.92 ? x * 1.03 : 0.9476 + 0.0524 * (1 - Math.pow(1 - (x - 0.92) / 0.08, 1.6)); }, on: function (x, p) {
        if (x > 0.27 && p <= 0.27) clip(b, 'glide', 0.35);
        if (x > 0.40 && p <= 0.40) sfx.play('hippo.flyby');
        if (x > 0.47 && p <= 0.47) { clip(b, 'fly', 0.25, 1.2); d.st.wind = 1; D.feathers.burst(A1.set(0.2, 3.2, 3.4), 10, 3); }
        if (x > 0.62 && p <= 0.62) { h.set('ready'); snd('hippo.screech', b.p, { gain: 0.8 }); }
        if (x > 0.70 && p <= 0.70) clip(b, 'glide', 0.35);
        if (x > 0.82 && p <= 0.82) clip(b, 'dive', 0.3);
      }, then: function () { b.rage = 1; d.st.wind = 0.5; } });
      cut(d, function (k, P, Q, t) {
        ride(t, P); var e = ss(1.5, 2.3, t);
        Q.copy(b.p); Q.y += lerp(1.4, 0.7, e) + 1.5 * ss(0.8, 1.15, t) * (1 - ss(1.7, 2.3, t)); A1.set(0, 1.5, -5); Q.lerp(A1, 0.34 * e * (1 - ss(2.5, 3.0, t)));          // 出雲之後把石臺也帶進畫面，最後再抬頭看牠飛過去
        d.cut.fov = lerp(64, 58, ss(1.0, 2.9, t)); d.cut.wiz = t > 1.2 && P.distanceTo(EYE) > 1.15; d.look.copy(Q); d.lookT.copy(Q);
        return 0.13 * Math.sin(t * 1.9 - 0.4) * (1 - ss(2.2, 2.9, t));
      }, 64, T, false);
    }
    // 雲：先是一片漆黑的風暴、閃電照出牠的剪影；越往上越暖，衝出雲頂
    if (V.on) {
      spot(b, 'chest', V.src); V.split = Math.max(6, b.p.distanceTo(cam.position) + 2.6); V.thick = 1 - ss(0.04, 0.30, u); V.warm = ss(0.55, 1.25, u); V.top = lerp(7, -1.5, ss(0.45, 1.20, u)) - 5 * ss(1.25, 1.85, u); V.k = 1 - ss(1.45, 1.90, u);
      if (u > 0.22 && once(d, 'v1')) { V.bolt(1.35, 0.30, 0.22); sfx.play('duel.thunder', { gain: 0.9 }); }
      if (u > 0.40 && once(d, 'v2')) V.bolt(0.8, -0.20, 0.30);
      if (u > 0.55 && once(d, 'vw')) V.world(true);
      if (u > 0.72 && once(d, 'v3')) V.bolt(0.5, 0.45, -0.1);
      if (u > 0.95 && once(d, 'v4')) { sfx.play('duel.enter'); snd('hippo.screech', b.p, { gain: 0.7 }); }
      if (u > 1.95) V.end();
    }
    if (u > T && once(d, 'up')) { h.set('guard'); kick(d, 0, -0.9, -1.1, 0.25, 4); shake(sh, 0.5); }                    // 落進巫師的眼睛：身體被牠帶起來的風推了一下
    var x = b.path ? b.path.u : b.mode === 'stand' ? 1 : 0;
    if (!d.cut) { d.lookT.copy(b.p); d.lookT.y += 1.7; d.lom = 5.5; }
    d.fovT = x > 0.6 && x < 0.95 ? 45 : 55;
    if (x >= 1) {
      if (once(d, 'land')) { d.tl = u; b.look = d.eyeP; b.lookK = 1; d.st.wind = 0.45; kick(d, 0, 0.8, 0, 0.12, -3); snd('hippo.snort', b.p, { delay: 0.55 }); }
      if (u > d.tl + 0.45 && once(d, 'eye')) {                                                                                 // 眼睛特寫：瞪著你
        cut(d, function (k, P, Q) {
          spot(b, 'eyeL', Q); spot(b, 'head', A1); A2.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A3.set(A2.z, 0, -A2.x);
          P.copy(A1).addScaledVector(A2, 1.75 - k * 0.22).addScaledVector(A3, 0.95); P.y = A1.y - 0.12 + k * 0.05; Q.lerp(A1, 0.3).addScaledVector(A2, 0.12); return 0.06;
        }, 30, 0.95);
        snd('hippo.snort', b.p);
      }
      b.pin = 0.8; if (u > d.tl + 1.35) { b.pin = 0.2; go(d, 'salute'); }
    }
  };

  /* ---------- 鬥法的禮儀：杖直立在臉前 → 甩下 → 擺出架勢；計分板升起 ---------- */
  PH.salute = function (sh, d, u, dt) {
    var h = SG.duel.hand, b = d.b;
    watch(d, 4, 'chest', 0.35); d.fovT = 53;
    if (once(d, 'a')) { h.set('salute'); clip(b, 'paw', 0.3); then(b, [['stance', 0.3]]); sfx.play('duel.bow'); sfx.play('duel.board'); d.boardOn = true; d.boardT = d.rt; }
    if (u > 0.28 && u < 0.8) SG.fx.emit(h.tip.x, h.tip.y, h.tip.z, (rnd() - 0.5) * 0.12, 0.12, 0, 0.5, 0.016, 0.004, 2.2, 1.2, 0.35, SG.fx.S.GLOW, -0.1, 1, 0, 0, 0, 0, 0, 0.1, 1);
    d.orb = 0.35 * ss(0.15, 0.5, u) * (1 - ss(1.05, 1.4, u));
    if (u > 0.82 && once(d, 'b')) { h.set('flick'); sfx.play('duel.cast', { gain: 0.35, pitch: 1.25 }); d.trail = 0.3; }
    if (u > 1.2 && once(d, 'c')) { h.set('ready'); chest(d, h.aim); }
    if (u > 1.45) next(sh, d);
  };

  /* ======================== 一回合 ========================
   * 每一回合都是同樣的四拍，順序不變，中間不插別的東西：
   *   開場牌 card     畫面靜下來（風停、天色壓暗、雙方站定），大字「第 N 回合」與回合進度
   *   預備 tell       牠起手；玩家看到「按住蓄力」
   *   對決 charge → cast／struggle     蓄滿「放開！」，一次主攻防
   *   結果 out        定格＋「擊中！」或「平手」→ 掉錢或卷軸 → 數字飛進計分板、這一回合的刻度點亮 → 牠退回下一回合的位置 → 停一口氣
   * 下一張牌一定等數字入帳、牠也站定了才出來。最後一回合的牌是「最後一擊」。 */
  var NUM = ['一', '二', '三', '四', '五', '六', '七', '八'], CARD = 1.15, CARDL = 1.65, REST = 0.22;      // 開場牌幾秒（最後一回合久一點）；入帳之後停幾秒
  function tempo(d) { return d.r.last ? 1 : lerp(1, 0.8, clamp(d.ri / Math.max(1, d.plan.rounds.length - 2), 0, 1)); }      // 蓄力越來越快；開場牌與結果不加快，回合才分得清楚
  function next(sh, d) {
    var b = d.b; d.r = d.plan.rounds[++d.ri];
    d.orb = 0; d.ck = 0; d.full = 0; d.lost = false; d.back = false; d.bankT = 0; d.eoT.set(0, 0, 0); d.reachT = d.foeT = 0;
    b.rage = 0.75; b.chg = 0; b.stiff = false; b.look = d.eyeP; b.lookK = 1; b.pin = 0.3;
    go(d, 'card');
  }
  /* 往後躍回下一回合的位置（這一回合的收尾，不是下一回合的開頭） */
  function retreat(sh, d) {
    var r = d.plan.rounds[d.ri + 1], b = d.b; if (!r || d.back) return; d.back = true;
    var x = HOME[r.type][0] * r.s, z = HOME[r.type][1], L = Math.hypot(b.p.x - x, b.p.z - z);
    b.stiff = false; b.rage = 0.75; b.look = d.eyeP; b.lookK = 1;
    if (L > 0.7) hopBack(sh, b, x, z, L > 6 ? 1.05 : 0.8); else stand(b);
  }
  PH.card = function (sh, d, u, dt) {
    var b = d.b, h = SG.duel.hand, r = d.r, s = r.s, T = r.last ? CARDL : CARD;
    if (once(d, 'a')) {
      d.card = { t: d.rt, dur: T, text: r.last ? '最後一擊' : '第' + NUM[d.ri] + '回合', last: r.last };
      h.set('rest'); if (!b.path) stand(b); snd('hippo.snort', b.p, { gain: 0.7, delay: 0.35 }); sfx.play('whoosh.cine', { pitch: 0.72, gain: 0.8 }); sfx.play('hippo.land', { gain: 0.45, pitch: 0.8, delay: 0.1 });
      if (r.last) {
        b.pin = 1; b.rage = 1; sfx.play('duel.thunder', { gain: 0.45, delay: 0.25 });
        cut(d, function (q, P, Q) {
          spot(b, s > 0 ? 'eyeR' : 'eyeL', Q); spot(b, 'head', A1); A2.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A3.set(A2.z, 0, -A2.x).multiplyScalar(-s);
          P.copy(A1).addScaledVector(A2, 1.85 - q * 0.38).addScaledVector(A3, 1.30 - 0.16 * q); P.y = A1.y + 0.02 + q * 0.06; Q.addScaledVector(A2, 0.12).addScaledVector(A3, 0.2); return -0.05 * s;
        }, 27, 1.15);
      }
    }
    watch(d, 3.4, 'chest', 0.45); chest(d, h.aim); h.aim.y -= 0.4; d.fovT = 50; d.vig = r.last ? 0.62 : 0.5;
    d.st.wind = damp(d.st.wind, 0.08, 4, dt); d.st.rune = damp(d.st.rune, 0.12, 4, dt); d.st.storm = damp(d.st.storm, r.last ? 0.75 : 0.34 + 0.35 * d.ri / d.plan.rounds.length, 2.5, dt);
    if (u > T - 0.45 && once(d, 'up')) { h.set('ready'); b.rage = 1; }
    if (u > T - 0.12) go(d, 'tell');
  };

  function pressed() { var G = SG.game; return G.firing || G.auto; }
  /* ---------- 出招的預備動作；玩家這時候就可以按住 ---------- */
  PH.tell = function (sh, d, u, dt) {
    var b = d.b, r = d.r, tp = tempo(d), T = TELL[r.type] * tp, h = SG.duel.hand, ty = r.type;
    if (once(d, 'a')) {
      b.rage = 1; b.pin = 0.4; d.idle = 0;
      if (ty === 'gust') { again(b, 'gust', 0.22); snd('hippo.wingbig', b.p, { gain: 0.6, pitch: 0.8 }); }
      if (ty === 'storm') { again(b, 'storm', 0.25); b.chg = 1; snd('duel.storm', b.p, { delay: 0.3 }); d.st.wind = 0.8; }
      if (ty === 'gallop') { again(b, 'paw', 0.2, 1.5 / tp); then(b, [['stance', 0.2]]); snd('hippo.snort', b.p); b.stiff = true; }
      if (ty === 'dive') {
        again(b, 'leap', 0.15, 1.35 / tp); snd('hippo.screech', b.p, { gain: 0.7 });
      }
    }
    wind(b, ty, d.ck);
    if (ty === 'dive') {
      if (u > at(b, 'leap', 'off', 0.45) / 1.35 * tp && once(d, 'off')) {
        var s = r.s, p = b.p; snd('hippo.wingbig', p); thud(sh, p.x, p.z, 0.8);      // 翅膀往下一壓，塵土往外翻
        fly(b, [p.clone(), v3(p.x + 0.6 * s, 2.0, p.z + 0.4), v3(p.x + 3.0 * s, 4.4, p.z - 2.6), v3(1.6 * s, 5.8, -7.6), v3(-2.2 * s, 6.1, -7.0), v3(-2.6 * s, 5.7, -4.8)],
          { dur: 1.2 * tp, clip: 'fly', mix: 0.2, rate: 1.7, turn: 8, face: 0.55, then: function () { b.mode = 'hover'; } });
      }
      watch(d, 5, 'chest', 0.1);
    } else watch(d, 4, 'chest', ty === 'storm' ? 0.6 : 0.3);
    omen(sh, d, ty, d.ck, dt, u);
    if (ty === 'gust') d.st.wind = damp(d.st.wind, 0.75, 2, dt);
    d.fovT = 51; d.vig = 0.25; chest(d, h.aim); d.need = true;
    d.idle += d.real;
    if (pressed() || d.idle > T + IDLE) { d.started = true; }
    if (d.started) { charging(sh, d, dt, Math.min(0.28, d.ck + dt * 0.4)); if (u >= T) go(d, 'charge'); }
  };
  /* 蓄力推著牠的預備動作往前走：玩家蓄多少，牠的翅膀就收多緊、拉多高，蓄滿剛好到頂 */
  function wind(b, ty, k) {
    if (ty === 'gust') b.hold = lerp(0.34, at(b, 'gust', 'wind', 0.6), k);
    if (ty === 'storm') b.hold = lerp(0.52, Math.max(0.6, at(b, 'storm', 'fire', 1.3) - 0.06), k);
  }
  function crackle(b, k) {                                  // 翅尖、喙尖之間跳電
    var n = ['wingTipL', 'wingTipR', 'beak', 'gem', 'head'], a = n[rnd() * 2 | 0], c = n[2 + (rnd() * 3 | 0)];
    spot(b, a, A1); spot(b, c, A2);
    SG.fx.arc({ a: A1.clone(), b: A2.clone(), color: STORM, width: 0.05 + 0.05 * k, life: 0.16, bright: 0.9 * k, branch: 2, rough: 0.2 });
  }
  /* 雷從雲裡劈到牠的翅尖上：暴風是牠叫來的 */
  function callBolt(sh, d, side) {
    var b = d.b, n = side > 0 ? 'wingTipR' : 'wingTipL'; spot(b, n, A1);
    SG.fx.arc({ a: v3(A1.x + side * (2 + rnd() * 2), 15, A1.z - 5), b: function (o) { return spot(b, n, o); }, color: [0.62, 1.05, 2.3], width: 0.15, life: 0.30, grow: 0.045, flash: 1.6, bright: 1.25, branch: 4, rough: 0.12, restrike: 0.09 });
    d.st.flash = Math.max(d.st.flash, 0.85); sparks(A1, A2.set(0, -0.2, 0.4), 34, 7, { cone: 1, c: COLD, size: 0.07, life: 0.7 }); for (var i = 0; i < 4; i++) lick(A1, 0.7 + rnd() * 0.8, { c: STORM, w: 0.05, life: 0.2, b: 2 }); shake(sh, 0.35);
    snd('duel.thunder', A1, { gain: 0.6, pitch: 1.1 });
  }
  /* 牠出手之前，場地先有反應：風往牠那邊吸、碎石浮起來、雷被叫下來 */
  function omen(sh, d, ty, k, dt, u) {
    var b = d.b, fx = SG.fx, i, a, x, z;
    if (ty === 'gust' || ty === 'storm') for (i = 0; i < 2; i++) if (rnd() < dt * (26 + 60 * k)) {      // 被吸過去的氣流
      x = (rnd() - 0.5) * 9; z = b.p.z + 3 + rnd() * 3.4; A1.set(x, 0.15 + rnd() * rnd() * 3.2, z); A2.set(b.p.x - x, 1.7 - A1.y, b.p.z - z).normalize(); a = 5 + 8 * k + rnd() * 3;
      fx.emit(A1.x, A1.y, A1.z, A2.x * a, A2.y * a, A2.z * a, 0.42, 0.022, 0.05, 0.13, 0.17, 0.24, fx.S.SPARK, 0, -0.8, 0.10, 0, 0, 0, 0, 0.4, 1);
    }
    if (ty === 'storm') {
      d.st.storm = damp(d.st.storm, 1, 2.2, dt); if (rnd() < dt * (9 + 9 * k)) crackle(b, 0.7 + 0.3 * k);
      if (u > 0.3 && !d.bolt1) { d.bolt1 = true; callBolt(sh, d, d.r.s); }
      if (k > 0.55 && !d.bolt2) { d.bolt2 = true; callBolt(sh, d, -d.r.s); }
    }
  }
  /* 蓄力：地上的符文從玩家腳下往前一段一段亮起來，刻痕裡的餘燼飄起來往杖尖收 */
  function charging(sh, d, dt, to) {
    var h = SG.duel.hand, fx = SG.fx, k = d.ck = to, i;
    if (once(d, 'chg')) { h.set('charge'); if (!d.chgSnd) { d.chgSnd = true; sfx.hold(sh, 'chg' + d.ri, 'duel.charge', { gain: 0.5, fade: 0.1, life: 8 }); } }
    var H = d.snd && d.snd['chg' + d.ri]; if (H) H.set({ gain: 0.45 + 0.6 * k, pitch: 0.85 + 0.3 * k });
    h.charge = k; h.strain = 0.2 + 0.5 * k; d.orb = 0.25 + 0.75 * k; d.trem = 0.05 * k; d.st.rune = 0.2 + 0.25 * k; d.reachT = 0.12 + 0.42 * k; d.foeT = d.r.type === 'storm' ? 0.1 + 0.35 * k : 0;
    d.gat = (d.gat || 0) + dt;
    if (d.gat > 0.04) { d.gat = 0; fx.gather(h.tip.x, h.tip.y, h.tip.z, 0.16 + 0.20 * k, 0.34, GOLD, 2 + Math.round(3 * k), { size: 0.0045 + 0.003 * k }); }
    if (rnd() < dt * (5 + 20 * k)) lick(h.tip, 0.10 + 0.16 * k, { w: 0.007 + 0.005 * k, life: 0.09, b: k > 0.5 ? 1 : 0 });
    for (i = 0; i < 2; i++) if (rnd() < dt * (14 + 26 * k)) {      // 從刻痕裡抽出來的餘燼：先慢慢浮起，再被杖尖吸走
      var a = rnd() * TAU, q = rnd() * 2.6; A1.set(EYE.x + Math.sin(a) * q * 1.1, 0.05, EYE.z - 3.2 - rnd() * 1.4 + Math.cos(a) * q * 0.7); A2.subVectors(h.tip, A1); var T = 0.75 + rnd() * 0.35, w = near(A1);
      fx.emit(A1.x, A1.y, A1.z, A2.x / T * 0.22 + (rnd() - 0.5) * 0.3, A2.y / T * 0.30, A2.z / T * 0.22, T, 0.055 * w, 0.010 * w, 2.0, 0.80, 0.18, fx.S.SPARK, 0, -2.4, 0.05, 0, 0, 0, 0, 0.3, 0.8);
    }
  }
  PH.charge = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand, ty = r.type, k;
    d.f.chg = true;
    charging(sh, d, dt, Math.min(1, d.ck + dt / (r.last ? 1.25 : CHARGE[ty] * tempo(d)))); k = d.ck; wind(b, ty, k); b.pin = lerp(0.4, 1, k); omen(sh, d, ty, k, dt, 9);
    d.fovT = lerp(51, 41, k); d.vig = 0.25 + 0.3 * k;
    if (once(d, 'k0')) { d.k0 = k; d.p0 = b.p.clone(); }
    var x = clamp((k - d.k0) / (1 - d.k0), 0, 1), s = r.s;
    if (ty === 'gust') watch(d, 5, 'chest', 0.2);
    if (ty === 'storm') watch(d, 5, 'chest', 0.4);
    if (ty === 'gallop') {                                  // 從石臺另一頭衝過來
      if (once(d, 'run')) {
        b.mode = 'run'; b.stiff = false; clip(b, 'gallop', 0.18, 1); snd('hippo.screech', b.p, { gain: 0.6, pitch: 1.05 }); b.look = null; b.lookK = 0;
        d.yaw1 = Math.atan2(EYE.x + 0.3 * s - b.p.x, EYE.z - b.p.z);
      }
      b.yaw += wrap(d.yaw1 - b.yaw) * (1 - Math.exp(-dt * 7));
      var e = x * x * (0.55 + 0.45 * x), tx = lerp(EYE.x + 0.4 * s, d.p0.x, 0.3), tz = r.win ? 0.1 : 1.5;
      if (d.full) e = 1 + d.full * 0.05;
      if (x > 0.6 && once(d, 'cock')) h.set('cock');
      b.p.set(lerp(d.p0.x, tx, e), 0, lerp(d.p0.z, tz, e)); watch(d, 7, 'chest', 0.1); d.trem = Math.max(d.trem, 0.22 * x * x);
      if (x > 0.4) { spot(b, 'head', A5); d.lookT.lerp(A5, 0.5 * ss(0.4, 1, x)); }      // 越近越往上看，頭不要出畫
    }
    if (ty === 'dive') {                                    // 收翅俯衝；蓄滿的那一刻爪子已經在眼前
      if (b.mode === 'hover' || !b.path) {
        if (once(d, 'dv')) { b.mode = 'hover'; d.p0.copy(b.p); d.k0 = Math.min(k, 0.9); clip(b, 'dive', 0.3); snd('hippo.screech', b.p, { pitch: 1.08 }); b.look = d.eyeP; }
        x = clamp((k - d.k0) / (1 - d.k0), 0, 1); e = x * x * (0.5 + 0.5 * x); if (d.full) e = 1 + d.full * 0.05;
        if (k > 0.72 && once(d, 'grab')) { h.set('cock'); clip(b, 'strike', 0.12); b.hold = at(b, 'strike', 'grab', 0.2) + 0.03; snd('hippo.wingbig', b.p); d.st.wind = 1; dust(-1.7, 3.4, 2.8, { a: 0.5, v: v3(-3, 0, 1.5) }); dust(1.7, 3.2, 2.8, { a: 0.5, v: v3(3, 0, 1.5) }); }      // 到了眼前：翅膀往後撐開、兩隻爪子往前抓，風壓到地上
        A1.set(r.win ? -0.6 : -0.4 * s, 0.85, 1.7); A2.lerpVectors(d.p0, A1, 0.55); A2.y -= 1.6;
        A3.lerpVectors(d.p0, A2, e); A4.lerpVectors(A2, A1, e); b.p.lerpVectors(A3, A4, e); A4.sub(A3).normalize();
        b.yaw += wrap(Math.atan2(A4.x, A4.z) - b.yaw) * (1 - Math.exp(-dt * 8)); b.pitch = damp(b.pitch, lerp(0.55, 0.32, e), 6, dt); b.roll = damp(b.roll, 0.12 * s, 4, dt);
        if (x > 0.05 && !d.full) vapor(b, dt, x);
      }
      watch(d, 7, 'chest', 0); if (d.k0 !== undefined) { spot(b, 'head', A5); d.lookT.lerp(A5, 0.45 * ss(0.5, 1, k)); }      // 越近越往上看，臉不要出畫
    }
    chest(d, h.aim);
    if (k >= 1) {                                           // 蓄滿：時間慢下來，等玩家放開（最多半秒）
      if (once(d, 'full')) { sfx.play('duel.full'); d.fk += 2; }
      d.full += d.real; S.timeK = 0.32; d.orb = 1.12 + 0.1 * Math.sin(d.rt * 40);
      var hold = SG.game.firing && !SG.game.auto ? 0.6 : 0.16;
      if (d.full > hold) { S.timeK = 1; go(d, ty === 'storm' ? 'struggle' : 'cast'); }
    }
  };
  /* 俯衝：兩邊翅尖拉出水氣 */
  function vapor(b, dt, k) {
    ['wingTipL', 'wingTipR'].forEach(function (n) {
      spot(b, n, A1); var c = 0.17 + 0.10 * k, o = b['v' + n] || A1, m = Math.min(7, Math.ceil(A1.distanceTo(o) / 0.06)); if (m > 1 && A1.distanceTo(o) < 1.2) for (var i = 0; i < m; i++) { A2.lerpVectors(o, A1, (i + rnd()) / m);      // 沿著翅尖走過的路補滿，連成一條會散開的水氣
        SG.fx.emit(A2.x, A2.y, A2.z, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12, 0.30 + rnd() * 0.35, 0.035, 0.17, c * 0.85, c * 0.9, c, SG.fx.S.SMOKE, 0, 1, 0, 0.17 * k, 0, undefined, rnd() - 0.5, 0.04, 1.3); }
      (b['v' + n] = b['v' + n] || v3()).copy(A1);
    });
  }

  /* ---------- 出手 ---------- */
  function release(sh, d) {
    var h = SG.duel.hand, ty = d.r.type; h.set(ty === 'storm' || ty === 'gust' ? 'hold' : 'cast'); h.charge = 1; h.strain = 0.8;
    sfx.drop(sh, 'chg' + d.ri, 0.08); d.chgSnd = false; d.started = false; d.need = false; d.trem = 0;
    sfx.play('duel.cast'); kick(d, 0, 0.5, 1.7, -0.25, 7); d.st.rune = 0.55; d.reachT = 0.75; d.b.pin = 0; d.st.flash = Math.max(d.st.flash, 0.2);
    A1.subVectors(chest(d, A2), h.tip).normalize(); pop(h.tip, 0.16, { dur: 0.22, k: 0.8 }); sparks(h.tip, A1, 46, 15, { cone: 0.42, size: 0.10, life: 0.5 }); wisps(h.tip, A1, 8, 11, { cone: 0.22, life: 0.45, curl: 0.5, w: 0.04 });      // 順著出手的方向噴成一個錐形
    for (var i = 0; i < 4; i++) lick(h.tip, 0.18 + rnd() * 0.16, { w: 0.012, life: 0.12, b: 1 });
  }
  PH.cast = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand, ty = r.type, i;
    if (once(d, 'a')) { release(sh, d); d.fovT = 52; d.aimP = v3(); if (ty === 'gust') { b.hold = -1; b.rate = 1.35; } }
    watch(d, 7, 'chest', 0.1); chest(d, d.aimP); h.aim.copy(d.aimP); d.orb = 1 - ss(0, 0.3, u);
    if (ty === 'gust') {
      // 三陣風，一陣接一陣撞在咒流上：每一陣都把對撞點往玩家這邊推一截。贏：全部頂住，咒流一口氣衝過去；平手：第三陣吹穿
      var B0 = Math.max(0.05, (at(b, 'gust', 'beat', 0.85) - at(b, 'gust', 'wind', 0.6)) / 1.35), T = 1.0, k = clamp((u - 0.12) / (T - 0.12), 0, 1);
      if (once(d, 'n')) { d.cuts = []; d.pos = 0.60; }
      if (u > B0 && once(d, 'g')) {
        snd('duel.gust', b.p); snd('hippo.wingbig', b.p); d.st.wind = 1; shake(sh, 0.5); SG.duel.feathers.burst(A1.set(b.p.x, 2.2, b.p.z + 1), 6, A2.set(0, 0.4, 7));
        dust(b.p.x - 1.6, b.p.z + 1.2, 3.0, { v: v3(-1.5, 0, 5) }); dust(b.p.x + 1.6, b.p.z + 1.2, 3.0, { v: v3(1.5, 0, 5) }); chips(b.p.x, b.p.z + 1.4, 10, 3, { dz: 4.5 });
      }
      for (i = 0; i < 3; i++) {
        if (u > B0 + i * 0.13 && once(d, 'w' + i)) squall(d, i, r);
        if (u > B0 + i * 0.13 + 0.25 && once(d, 'x' + i)) cutHit(sh, d, i);
      }
      if (u > B0 && u < B0 + 0.55) gale(d, dt, 1);
      var c = 0.60, n = d.cuts.length; d.cuts.forEach(function (t) { var a = u - t; c -= r.win ? 0.17 * Math.exp(-a * 5.5) : 0.15; });
      if (r.win) c = lerp(c, 0.97, ss(0.80, 1, k)); else if (n > 2) c = 0.06;
      d.pos = damp(d.pos, clamp(c, 0.05, 0.97), 24, dt); var low = Math.max(0, 0.55 - d.pos);
      d.reachT = d.pos; d.foeT = 0; d.beam = { mode: 'push', head: clamp(u / 0.12, 0, 1), pos: d.pos, k: 1, other: 0 }; h.push = clamp((d.pos - 0.5) * 2.4, -1, 1); h.strain = 1; d.trem = 0.12 + 0.35 * low; d.vig = 0.25 + 0.5 * low; d.eoT.z = 0.5 * low;
      if (u > 0.12 && once(d, 'cl')) sfx.hold(sh, 'cl' + d.ri, 'duel.clash', { gain: 0.8, fade: 0.05, life: 4 });
      if (k > 0.80 && r.win && once(d, 'push')) { sfx.play('duel.push'); d.fk += 4; kick(d, 0, 0.2, -1.4, 0.2 * r.s, 0); }
      if (r.win ? k >= 1 : n > 2 && u > d.cuts[2] + 0.05) { sfx.drop(sh, 'cl' + d.ri, 0.1); d.eoT.z = 0; hit(sh, d, r.win); }
      return;
    }
    var fl = 0.12; d.beam = { mode: 'bolt', head: clamp(u / fl, 0, 1), k: 1 };
    if (ty === 'gallop') { b.p.x += Math.sin(b.yaw) * 6.5 * dt * 0.5; b.p.z += Math.cos(b.yaw) * 6.5 * dt * 0.5; }
    if (u >= fl) hit(sh, d, r.win);
  };
  /* 一陣風：從翅膀底下捲出來的氣流，打著轉往玩家這邊撲，近的從鏡頭兩旁擦過去 */
  function squall(d, i, r) {
    var b = d.b, j, a, q, sp, sd = [-1, 1, 0][i] * r.s;
    for (j = 0; j < 40; j++) {
      a = rnd() * TAU; q = Math.sqrt(rnd()) * 2.3; A1.set(b.p.x + sd * 0.9 + Math.cos(a) * q * 1.25, Math.max(0.12, 1.7 + Math.sin(a) * q * 0.8), b.p.z + 0.9 + rnd() * 0.8);
      A2.set(EYE.x - A1.x * 0.15 + (A1.x - EYE.x) * 0.75, EYE.y * 0.5 + A1.y * 0.6, EYE.z).sub(A1).normalize(); sp = 26 + rnd() * 14; var c = 0.55 + rnd() * 0.75;
      strand(A1, A2.x * sp, A2.y * sp, A2.z * sp, { c: [0.24, 0.30, 0.40], m: c, w: 0.018 + 0.03 * rnd() * rnd(), life: 0.42 + rnd() * 0.2, trail: 0.07 + rnd() * 0.09, curl: 0.22 + rnd() * 0.5, delay: rnd() * 0.06 });
    }
  }
  /* 一陣風撞在咒流上：氣流被劈成兩股往兩邊散，火星往兩側噴 */
  function cutHit(sh, d, i) {
    if (d.ph !== 'cast') return; d.cuts.push(sh.t - d.t0); var an = [0.62, -0.55, 0.10][i] * d.r.s, e = Math.cos(an), f = Math.sin(an), p = d.hitP || chest(d, A3);
    for (var s = -1; s < 2; s += 2) { sparks(p, A1.set(e * s, f * s, 0.15), 18, 10, { cone: 0.45, size: 0.085 }); wisps(p, A1.set(e * s, f * s + 0.1, 0.5), 9, 8, { cone: 0.5, c: [0.30, 0.38, 0.52], m: 1, life: 0.5, curl: 0.35 }); }
    SG.duel.feathers.burst(p, 2, A1.set(e * 2, 1, 3)); shake(sh, 0.55); kick(d, 0.5 * e * d.r.s, 0.1, 0.9, 0.25 * d.r.s, 2); punch(d, 0.02, 0.06, 0.5); snd('duel.dodge', p, { gain: 0.9, pitch: 0.92 });
  }
  function gale(d, dt, k) {                                 // 迎面而來的風：貼著地面拉長的氣流、塵土（沒有圓環）
    var fx = SG.fx, n = 90 * dt * k, i; n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
    for (i = 0; i < n; i++) {
      var x = d.b.p.x + (rnd() - 0.5) * 8, y = 0.1 + rnd() * rnd() * 3.6, z = d.b.p.z + 1.5 + rnd() * 2, sp = 15 + rnd() * 8, c = 0.08 + rnd() * 0.10;
      fx.emit(x, y, z, x * 0.5 + (rnd() - 0.5) * 2, (rnd() - 0.4) * 0.8, sp, 0.34 + rnd() * 0.16, 0.035, 0.09, c * 0.8, c, c * 1.35, fx.S.SPARK, 0, 0.3, 0.06, 0, 0, 0, 0, 0.2, 1);
      if (rnd() < 0.3) fx.emit(x, 0.15, z, x * 0.6 + (rnd() - 0.5) * 2, 0.4 + rnd(), sp * 0.55, 0.6 + rnd() * 0.3, 0.4, 1.5, 0.15, 0.14, 0.145, fx.S.SMOKE, 0, 0.9, 0, 0.18, 0, undefined, rnd() - 0.5, 0.25, 1.4);
    }
  }
  /* 對轟拉鋸：兩道咒流在中間頂住，對撞點來回；最後一刻才分出勝負。表 = [進度, 對撞點]，0 = 玩家眼前、1 = 牠的喙。
   * 最後一回合三波：牠壓過來 → 玩家頂回去（側面大景）→ 牠再壓到眼前（眼睛特寫）→ 一口氣推到底 */
  var TUG = { win: [[0, 0.5], [0.34, 0.23], [0.58, 0.24], [1, 0.97]], lose: [[0, 0.5], [0.3, 0.27], [0.58, 0.44], [1, 0.03]], last: [[0, 0.5], [0.17, 0.25], [0.40, 0.62], [0.47, 0.62], [0.69, 0.12], [0.79, 0.12], [1, 0.97]] };
  function tug(t, k) { var i = 1; while (i < t.length - 1 && k > t[i][0]) i++; return lerp(t[i - 1][1], t[i][1], ss(t[i - 1][0], t[i][0], k)); }
  PH.struggle = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand, T = r.last ? 3.1 : 1.45, k = clamp(u / T, 0, 1), k1 = r.last ? 0.79 : 0.6;
    if (once(d, 'a')) { release(sh, d); d.aimP = v3(); b.hold = -1; b.rate = 2.0; b.c.t = Math.max(b.c.t, at(b, 'storm', 'fire', 1.3) - 0.12); snd('hippo.screech', b.p, { gain: 0.8 }); d.st.flash = 1; sfx.play('duel.thunder', { delay: 0.05 }); d.fovT = 50; d.grip = 0; d.need = true; dust(b.p.x - 1.8, b.p.z, 3.8, { v: v3(-2.5, 0, 1) }); dust(b.p.x + 1.8, b.p.z, 3.8, { v: v3(2.5, 0, 1) }); }
    if (u > 0.1 && once(d, 'cl')) { sfx.hold(sh, 'cl' + d.ri, 'duel.clash', { gain: 1, fade: 0.05, life: 6 }); }
    d.grip = damp(d.grip, SG.game.firing ? 1 : 0, 9, d.real);
    var pos = clamp(tug(TUG[r.last ? 'last' : r.win ? 'win' : 'lose'], k) + (0.022 * Math.sin(u * 23) + 0.015 * Math.sin(u * 37)) * (1 - ss(k1, 1, k)) + 0.03 * d.grip * (1 - ss(0.5, 0.95, k)), 0.03, 0.97), low = Math.max(0, 0.5 - pos) * 2;
    d.pos = pos; h.push = clamp((pos - 0.5) * 2.2, -1, 1); h.strain = 1; h.charge = 1; b.pin = 0.6 + 0.4 * low; d.st.rune = 0.3; d.reachT = pos; d.foeT = 1 - pos;      // 地上的符文跟著對撞點分成兩邊，誰佔上風一眼看得出來
    d.trem = 0.18 + 0.42 * low; d.eoT.z = 0.55 * low; d.eoT.y = -0.16 * low; d.rollT = 0.02 * Math.sin(u * 5) - 0.05 * low * r.s; d.vig = 0.25 + 0.4 * low; d.fovT = 50 + 7 * low;
    watch(d, 5, 'chest', 0.3); spot(b, 'beak', h.aim); d.orb = 0.7 + 0.3 * d.grip;
    d.beam = { mode: 'push', head: clamp(u / 0.12, 0, 1), pos: pos, k: 1, other: 1, w: 1 + 0.4 * d.grip };
    if (r.win && k > k1 + 0.02 && once(d, 'push')) { sfx.play('duel.push'); d.fk += 5; kick(d, 0, 0.2, -1.6, 0.2 * r.s, 0); d.need = false; }
    if (r.last) {
      if (k > 0.24 && once(d, 'side')) { sfx.play('duel.push', { gain: 0.7, pitch: 0.9 }); cut(d, function (q, P, Q) {      // 側面大景：小小的人影頂著整隻巨獸的光束
        P.set(-7.6 * r.s, 1.3 + q * 0.5, lerp(3.6, 2.4, q)); Q.set(0.3, 1.9, lerp(2.4, 1.8, q)); return 0.04 * r.s;
      }, 52, 0.7, true); }
      if (k > 0.49 && once(d, 'surge')) {                   // 第二次壓過來：雷劈下來、翅膀再撐開
        snd('hippo.screech', b.p, { pitch: 0.94 }); sfx.play('duel.thunder', { gain: 0.9 }); d.st.flash = 1; shake(sh, 0.8);
        cut(d, function (q, P, Q) {
          spot(b, r.s > 0 ? 'eyeR' : 'eyeL', Q); spot(b, 'head', A1); A2.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A3.set(A2.z, 0, -A2.x).multiplyScalar(-r.s);
          P.copy(A1).addScaledVector(A2, 1.7 - 0.2 * q).addScaledVector(A3, 1.35); P.y = A1.y + 0.14; Q.addScaledVector(A2, 0.12).addScaledVector(A3, 0.18); return -0.07 * r.s;
        }, 30, 0.42);
      }
      if (k > 0.6 && once(d, 'bolt3')) callBolt(sh, d, r.s);
    }
    if (!d.f.surge || !d.cut) if (rnd() < dt * 10 && k < (r.last ? 0.84 : 0.95)) crackle(b, 1);      // 眼睛特寫、分出勝負的停格時，電弧會凍在畫面上，先不放
    if (k >= 1) { sfx.drop(sh, 'cl' + d.ri, 0.1); d.eoT.set(0, 0, 0); d.rollT = 0; hit(sh, d, r.win); }
  };

  /* ---------- 分出勝負 ---------- */
  function hit(sh, d, win) {
    var b = d.b, r = d.r, D = SG.duel, h = D.hand, fx = SG.fx, L = SG.env.hitLight, s = r.s, ty = r.type, i, far = ty === 'gust' || ty === 'storm';
    d.trem = 0; d.orb = 0; h.strain = 0.2; h.push = 0; d.st.wind = 0.6; b.chg = 0; b.hold = -1; b.pin = 0; d.started = false; d.need = false; d.res = r.last ? null : { t: d.rt, win: win }; d.bolt1 = d.bolt2 = false;
    d.beam = win ? { mode: 'spear', t: 0, k: 1 } : null;    // 打中：咒流還頂在牠身上，跟著停格，然後尾巴才追上去；被壓回來的那一下手會彈開，咒流直接斷掉
    if (!win) {                                             // 平手：橫杖格開，被震退
      sfx.play('duel.lose'); h.set('guard'); d.lost = true; d.st.rune = 0.1; d.reachT = 0; d.foeT = 1; d.vig = 0.75; then(b, far ? [['screech', 0.2, 1.4], ['stance', 0.3]] : [['stance', 0.4]]);
      if (far) A1.set(0.1, 1.62, EYE.z - 1.35); else { spot(b, 'clawL', A1); spot(b, 'clawR', A2); if (A2.y > A1.y) A1.copy(A2); }
      parry(sh, d, A1, s, far ? (ty === 'gust' ? 1 : 2) : 0);
      if (ty === 'gust') { kick(d, 1.0 * s, -0.8, 3.6, 0.9 * s, 6); shake(sh, 1.1); d.eoT.z = 0.7; D.feathers.burst(A1.set(0, 1.8, 5.6), 10, A2.set(0, 0.5, 5)); }
      else if (ty === 'storm') { kick(d, 0.5 * s, -0.7, 4.4, -0.9 * s, 8); shake(sh, 1.4); d.eoT.z = 0.8; d.st.flash = 0.7; }
      else {                                                // 爪子刮過杖身，從旁邊擦過去
        kick(d, 3.4 * s, -2.6, 1.2, 1.4 * s, 7); d.eoT.set(0.8 * s, -0.45, 0.2); shake(sh, 1.0); snd('hippo.flyby', A1.set(-s, 2, 6)); D.feathers.burst(A1.set(-0.6 * s, 2, 6), 8, A2.set(-s, 0.5, 4));
        var N = HOME[d.plan.rounds[d.ri + 1].type], ns = d.plan.rounds[d.ri + 1].s, p = b.p; d.back = true;      // 繞回來直接落在下一回合的位置
        clip(b, ty === 'dive' ? 'fly' : 'leap', 0.2, 1.4);
        fly(b, [p.clone(), v3(-1.7 * s, Math.max(0.9, p.y * 0.8), 7.6), v3(-3.6 * s, 3.4, 13.5), v3(-9.5 * s, 5.6, 11.5), v3(-11 * s, 5.4, 2.5), v3(-6.5 * s, 3.6, -5), v3(N[0] * ns, 0, N[1])],
          { dur: 1.8, land: true, face: 0.84, turn: 8, ease: function (x) { return 0.5 * x + 0.5 * (1 - (1 - x) * (1 - x)); }, on: function (x, q) { if (x > 0.12 && q <= 0.12) clip(b, 'fly', 0.3, 1.25); if (x > 0.5 && q <= 0.5) clip(b, 'glide', 0.35); } });
      }
      punch(d, 0.07, 0.24, 0.24); go(d, 'out'); return;
    }
    // ---- 打中了 ----
    chest(d, A1); var c0 = A1.clone(), dir = v3().subVectors(A1, h.tip).normalize(), big = r.last ? 1.55 : far ? 1.0 : 0.92;
    if (!r.last) strike(c0, dir, big); b.c.charge *= 0.15; d.burn = r.last ? 2.6 : 1.4; d.reachT = 1; d.foeT = 0; d.st.rune = 0.6;
    if (ty !== 'dive') {                                    // 身後的塵土被掀起來、腳下的石屑往後飛
      for (i = -1; i < 2; i += 2) dust(b.p.x + 1.7 * i, b.p.z - 0.6, 3.2, { a: 0.6, v: v3(2.6 * i, 0, -2.4), life: 1.4 }); chips(b.p.x, b.p.z + 0.5, Math.round(16 * big), 4.2, { dz: -3.0, sp: 1.3 });
    } else { dust(b.p.x, 1.2, 3.0, { a: 0.5, v: v3(0, 0, -3) }); }
    L.position.set(c0.x, c0.y + 0.4, c0.z + 1.6); L.color.setRGB(1.0, 0.56, 0.18); fx.hitFlash(0.75);
    D.feathers.burst(c0, r.last ? 20 : 11, 4); shake(sh, 0.95); d.st.flash = Math.max(d.st.flash, 0.3);
    sfx.play('duel.win'); snd('hippo.hurt', c0); snd('hippo.jingle', c0, { delay: 0.08 });
    d.won++; b.hurt = 0.9 * d.won / d.wins; b.rage = 0.2; b.look = d.eyeP; b.lookK = 0.4; punch(d, 0.10, 0.30, 0.22); d.sh.m.hitT = 0.12; kick(d, 0, 0.1, -1.1, 0.3 * s, -7);
    var hard = d.won / d.wins, heavy = hard > 0.67 ? 1 : 0, light = hard < 0.34 && !r.last;      // 前期抖一下就瞪回來，中期踉蹌，後期站都站不穩
    if (light) { b.rage = 1; b.pin = 0.7; b.lookK = 1; }
    h.set('ready');
    if (ty === 'dive') {                                    // 半空中被打翻：往後摔、勉強撐住落地
      again(b, 'hit', 0.06); var q = b.p, hx = HOME.dive[0] * s * 0.6;
      fly(b, [q.clone(), v3(lerp(q.x, hx, 0.4), q.y + 1.5, q.z - 2.2), v3(hx, 0, -2.0)], { dur: 0.85, land: true, face: 0.01, turn: 3, then: function () { chips(b.p.x, b.p.z, 12, 3); if (light) return; again(b, 'stagger', 0.12, 1.15); then(b, [['stance', 0.3]]); shove(b, 0.8 + 0.5 * heavy, 0.8); } });
    } else if (ty === 'gallop') {                           // 衝到一半被打斷：前腳撐住，側著身子滑過來煞住
      b.mode = 'skid'; clip(b, 'skid', 0.08); then(b, light ? [['stance', 0.25]] : [['stagger', 0.2, 1.15], ['stance', 0.3]]);
      b.push = { d: -0.8, t: 0, dur: 0.8, x: Math.sin(b.yaw + 0.5 * s), z: Math.cos(b.yaw + 0.5 * s) }; d.skid = { y0: b.yaw, y1: b.yaw + 0.95 * s, t: 0 }; snd('hippo.scrape', b.p, { gain: 1.3 });
    } else { stand(b); again(b, 'hit', 0.05); then(b, light ? [['stance', 0.25]] : [['stagger', 0.12, 1.15], ['stance', 0.3]]); shove(b, 0.8 + 0.6 * heavy, 0.45); }
    go(d, r.last ? 'finale' : 'out');
  }
  /* 格擋：爪子（或衝過來的風、雷）撞在橫著的杖身上，往兩邊刮開。kind = 0 爪、1 風、2 雷 */
  function parry(sh, d, p, sd, kind) {
    var h = SG.duel.hand, c = kind ? (kind === 1 ? [0.42, 0.56, 0.86] : STORM) : GOLD, i; A4.subVectors(p, cam.position); A3.copy(cam.position).addScaledVector(A4, 0.92 / Math.max(0.92, A4.length())).lerp(h.tip, 0.5);      // 畫面上碰到杖的地方，跟杖尖一樣遠
    var P = A3.clone();
    for (i = -1; i < 2; i += 2) { sparks(P, A1.set(i * 1.0, 0.45, -0.75), 50, 13, { cone: 0.8, size: 0.034, life: 0.8, c: c, grav: 13 }); sparks(P, A1.set(i * 0.4, 0.2, -1.0), 24, 12, { cone: 0.9, size: 0.05, life: 0.7, c: c, grav: 9 }); }
    if (kind) {                                             // 風、雷撞在杖上碎開，從兩邊捲過去
      pop(A1.copy(P).setZ(P.z - 0.25), 0.42, { cold: 1, k: kind === 2 ? 0.9 : 0.4, dur: 0.36 }); for (i = -1; i < 2; i += 2) { wisps(P, A1.set(i * 0.9, 0.35, -0.6), 14, 9, { cone: 0.6, c: kind === 2 ? STORM : [0.30, 0.38, 0.52], m: 0.9, life: 0.7, curl: 0.9, w: 0.024 }); dust(i * 1.7, EYE.z - 2.9, 2.2, { a: 0.5, v: v3(3.4 * i, 0, 3), life: 0.9 }); }
      chips(0, EYE.z - 3.4, 9, 2.6, { dz: 2.6 });
    }
    if (kind === 2) for (i = 0; i < 5; i++) SG.fx.arc({ a: P.clone(), b: v3(P.x + (rnd() - 0.5) * 3.4, 0.03, P.z - 0.6 - rnd() * 2), color: STORM, width: 0.03, life: 0.24, bright: 0.9, branch: 2 });
    SG.duel.feathers.burst(P, 3, 2.5); h.strain = 0.9; sfx.play('duel.push', { gain: 0.8, pitch: 1.05 }); sfx.play('duel.dodge', { gain: 0.8 }); snd('hippo.claw', P, { gain: 1.2 });
  }

  /* ---------- 結果：掉錢或卷軸 → 數字入帳 → 牠退回位置 → 停一口氣 ---------- */
  PH.out = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand;
    d.fovT = 53; d.vig = 0.2; if (u > 0.6) d.foeT = 0; if (u > 1.1) d.reachT = 0; d.st.rune = damp(d.st.rune, 0.18, 1.2, dt);
    if (d.lost) {
      if (u > 0.5 && once(d, 'h')) { h.set('ready'); d.eoT.set(0, 0, 0); d.st.wind = 0.45; }
      if (b.path) { b.path.c.getPointAt(Math.min(1, (b.path.o.ease ? b.path.o.ease(b.path.u) : b.path.u) + 0.07), A2); A1.copy(b.p).lerp(A2, 0.8);      // 看牠前面一點，轉身時才追得上
        A1.y = Math.min(b.p.y + 1.6, EYE.y + 0.78 * Math.max(2.5, Math.hypot(b.p.x - EYE.x, b.p.z - EYE.z))); if (u > 0.25) { d.lookT.copy(A1); d.lom = 5.6; } else d.lom = 9; } else watch(d, 4, 'chest', 0.2);
      chest(d, h.aim); if (u > 0.4) d.vig = 0.25;
      if (u > 0.75 && !b.path) retreat(sh, d);
      if (u > 0.55 && once(d, 'mark')) mark(d);
    } else {
      if (d.skid) { d.skid.t += dt; b.yaw = lerp(d.skid.y0, d.skid.y1, ss(0, 0.65, d.skid.t)); if (d.skid.t > 0.8) { d.skid = null; stand(b); b.stiff = true; } }
      if (u > 0.16 && once(d, 'drop')) drop(sh, r);
      if (d.scroll) { d.lookT.copy(d.scroll.group.position); d.lookT.y -= 0.08; d.lom = u < 0.7 ? 6 : 5; d.fovT = 48; }
      else { chest(d, d.lookT); d.lookT.y = Math.max(1.1, d.lookT.y - (d.back ? 0.2 : 0.7)); d.lom = 4; chest(d, h.aim); h.aim.y -= 0.3; }
      var ct = b.c.t, cn = b.c.clip, ok = !d.skid && !b.path && (cn === 'stance' || (cn === 'stagger' && ct > 0.7) || (cn === 'hit' && ct > 0.5) || (cn === 'skid' && ct > 0.95 && d.won / d.wins < 0.67) || (cn === 'land' && ct > 0.6));      // 站穩了才往後退
      if (d.f.drop && ok && (r.drop.kind === 'coin' ? !busy(d) : u > 1.0)) retreat(sh, d);      // 卷軸擋在眼前的時候，牠就在後面退回去
    }
    // 數字入帳、牠也站定了，再停一口氣，下一回合才開始
    if (d.back && !d.drops.length && !d.flies.length && !b.path && b.mode === 'stand' && r.done) { d.bankT += d.real; if (d.bankT > REST) next(sh, d); }
  };
  function mark(d) { d.r.done = true; d.markT = d.rt; }     // 這一回合的刻度點亮

  /* ---------- 最後一擊：袋子炸開，財寶如雨；暴風被轟散，夕陽回來 ---------- */
  PH.finale = function (sh, d, u, dt) {
    var b = d.b, D = SG.duel, h = D.hand, r = d.r, s = r.s, i;
    if (once(d, 'a')) {
      punch(d, 0.12, 0.75, 0.2); d.st.flash = 0.5; sfx.play('duel.thunder'); S.flash(1.0, 0.72, 0.38, 0.05);
      cut(d, function (k, P, Q) { A1.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A2.set(A1.z, 0, -A1.x); P.copy(b.p).addScaledVector(A1, 5.0).addScaledVector(A2, (3.6 + k * 1.6) * s); P.y = 0.9 + k * 0.4; Q.copy(b.p).addScaledVector(A1, 0.5); Q.y = 2.55; return -0.05 * s; }, 50, 1.7);
      b.hurt = 1; b.rage = 0; h.set('lower'); mark(d); d.cut.fn(0, A3, A4); spot(b, 'chest', A1); strike(A1.clone(), v3(-Math.sin(b.yaw), 0.15, -Math.cos(b.yaw)), 1.7);
    }
    for (i = 0; i < 3; i++) if (u > 0.10 + i * 0.15 && once(d, 'boom' + i)) {      // 一聲接一聲：胸口、兩邊的袋子
      spot(b, ['chest', 'bagL', 'bagR'][i], A1); pop(A1, [1.1, 0.9, 0.9][i], { dur: 0.5 }); sparks(A1, A2.set((i - 1) * 0.6, 0.9, 0.2), 60, 11, { cone: 0.85, size: 0.10, life: 1.2 }); wisps(A1, A2.set((i - 1) * 0.5, 0.8, 0.2), 10, 6, { cone: 0.9, life: 1.0 }); for (var j = 0; j < 4; j++) lick(A1, 1.2 + rnd(), { w: 0.06, life: 0.26, b: 2, k: 1.2 }); shake(sh, 0.6);
      if (i) dust(b.p.x + (i * 2 - 3) * 2.2, b.p.z - 0.8, 3.2, { a: 0.6, v: v3((i * 2 - 3) * 3, 0, -2), life: 1.5 }); chips(b.p.x, b.p.z + 0.4, 14, 5, { sp: 1.6 });
    }
    if (u > 0.03 && once(d, 'drop')) { drop(sh, r); sfx.play('duel.gems', { delay: 0.15 }); }
    if (u > 0.1 && u < 1.6 && rnd() < dt * 26) { spot(b, rnd() < 0.5 ? 'bagL' : 'bagR', A1); SG.fx.emit(A1.x, A1.y, A1.z, (rnd() - 0.5) * 3, 3 + rnd() * 4, (rnd() - 0.5) * 3 + 1, 0.9 + rnd() * 0.6, 0.16, 0.02, 2.2, 1.35, 0.4, SG.fx.S.STAR, 6, 0.6, 0, 0, 0, rnd() * 1.5, 3, 0.05, 1.2); }
    if (u > 0.4 && u < 3.0 && rnd() < dt * 30) SG.fx.emit(b.p.x + (rnd() - 0.5) * 7, 3.4 + rnd() * 2.5, b.p.z + (rnd() - 0.3) * 5, (rnd() - 0.5) * 0.6, -0.3, 0.3 * rnd(), 1.6 + rnd(), 0.045, 0.012, 1.9, 0.75, 0.17, SG.fx.S.GLOW, 0.35, 0.8, 0, 0, 0, 0, 0, 0.15, 1.2);      // 餘燼像雪一樣慢慢落下
    d.st.storm = damp(d.st.storm, 0, 1.6, dt); d.st.wind = damp(d.st.wind, 0.25, 1.2, dt); d.st.rune = damp(d.st.rune, 0.3, 1, dt); if (u > 1.2) d.reachT = 0;
    chest(d, d.lookT); d.lookT.y -= 0.5; d.lom = 4; d.fovT = 52; d.vig = 0.15;
    if (u > 2.5 && b.c.clip === 'stance') go(d, 'bow');
  };
  /* ---------- 鞠躬認輸 ---------- */
  PH.bow = function (sh, d, u, dt) {
    var b = d.b, h = SG.duel.hand, dn = at(b, 'bow', 'down', 0.9);
    d.st.storm = damp(d.st.storm, 0, 1.5, dt); d.st.wind = damp(d.st.wind, 0.2, 1, dt); d.st.rune = damp(d.st.rune, 0.15, 1, dt);
    b.stiff = true; b.hurt = 0.35; b.lookK = 0.2; watch(d, 3, 'chest', -0.1); d.fovT = 50;
    if (once(d, 'a')) { again(b, 'bow', 0.4); then(b, [['stance', 0.4]]); snd('hippo.bow', b.p); h.set('salute'); }
    if (u > dn - 0.45 && once(d, 'c')) cut(d, function (k, P, Q) {                                      // 斜前方的中景，慢慢推近
      A1.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A2.set(A1.z, 0, -A1.x); P.copy(b.p).addScaledVector(A1, 5.4 - k * 0.7).addScaledVector(A2, 2.9 * d.r.s); P.y = 1.25; Q.copy(b.p).addScaledVector(A1, 1.0); Q.y = 1.0 - 0.1 * k; return 0;
    }, 42, 1.55);
    if (u > dn + 0.6 && once(d, 'l')) h.set('lower');
    if (u > info(b, 'bow').dur - 0.15) go(d, 'leave');
  };
  /* ---------- 飛進夕陽；分數 × 乘倍合成總贏分 ---------- */
  PH.leave = function (sh, d, u, dt) {
    var b = d.b, off = at(b, 'takeoff', 'off', 0.75), s = d.r.s, D = SG.duel;
    if (once(d, 'a')) { again(b, 'takeoff', 0.25); b.look = null; b.lookK = 0; b.hurt = 0; b.stiff = true; b.rage = 0.3; }
    if (u > off && once(d, 'o')) {
      snd('hippo.wingbig', b.p, { gain: 1.2 }); thud(sh, b.p.x, b.p.z, 0.8); d.st.wind = 0.8; kick(d, 0, -0.4, 1.0, 0, 2); var p = b.p;
      fly(b, [p.clone(), v3(p.x + 1.6 * s, 1.7, p.z + 2.0), v3(4.6 * s, 4.2, 0.6), v3(6.2 * s, 6.6, -8), v3(2.5 * s, 9.6, -22), v3(-1.5 * s, 12.5, -48)], { dur: 3.3, turn: 5, ease: function (x) { return x * (0.55 + 0.45 * x); }, on: function (x, q) { if (x > 0.05 && q <= 0.05) clip(b, 'fly', 0.3, 1.25); if (x > 0.62 && q <= 0.62) { clip(b, 'glide', 0.5); snd('hippo.screech', b.p, { gain: 0.6, pitch: 0.95 }); } } });
      D.feathers.burst(A1.set(p.x, 2.5, p.z + 1), 9, 2);
    }
    d.lookT.copy(b.p); d.lookT.y += 1.6; d.lom = 4.2; d.fovT = u > off + 1.2 ? 40 : 54;
    if (u > off + 1.0) { if (once(d, 'm')) { d.merge = 0.0001; sfx.play('duel.merge', { delay: 0.35 }); } d.merge = Math.min(1, d.merge + d.real / 0.9); if (d.f.sum === undefined) { cam.getWorldDirection(A1); A2.set(0, 1, 0).applyQuaternion(cam.quaternion); D.loot.vacuum(A3.copy(cam.position).addScaledVector(A1, 4.2).addScaledVector(A2, -0.95), d.merge); } }      // 滿地的財寶一起飛進計分板
    if (d.merge >= 1 && once(d, 'sum')) { d.sumT = d.rt; shake(sh, 0.5); sfx.play('big.end', { gain: 0.8 }); }
    // 雲海漲上來，把石臺和遠去的牠一起吞沒
    var V = D.veil, t1 = off + 2.55;
    if (u > t1) {
      if (once(d, 'veil')) { V.begin({ top: -9, split: 13, warm: 1 }); sfx.play('whoosh.cine', { pitch: 0.7 }); }
      V.top = lerp(-9, 21, ss(t1, t1 + 0.95, u)); V.speed = -9 * ss(t1, t1 + 0.6, u); V.warm = 1 - 0.6 * ss(t1 + 0.3, t1 + 1.05, u); V.thick = ss(t1 + 0.72, t1 + 1.0, u); d.out = ss(t1 + 0.35, t1 + 0.95, u);
    }
    if (u > t1 + 1.05) go(d, 'back');
  };
  /* ---------- 回到原本的場地：從巫師的眼睛退出來 ---------- */
  PH.back = function (sh, d, u, dt) {
    var W = SG.CFG.wizard, m = sh.m, G = SG.game;
    if (once(d, 'a')) {
      leaveWorld(sh); document.body.classList.remove('duel'); d.boardOn = false; d.field = true; d.fp = false; d.vig = 0;
      sh.camShot.pos.set(W.x, W.y + 1.5, W.z - 0.4); sh.camShot.tgt.set(W.x * 0.5, 1.6, -10); sh.camShot.fov = 55; sh.camShot.roll = 0;
      S.wiz = { show: false };
      sh.epi = true; d.mid = m.id; G.release(m);            // 牠飛走了：不播死亡動畫，直接結清
      sfx.play('whoosh.cine', { pitch: 1.1 });
    }
    if (u > 0.05 && once(d, 'b')) { sh.camShot = null; }
    if (S.wiz && cam.position.z > W.z + 1.2) S.wiz = null;
    var V = SG.duel.veil;                                   // 雲往下沉，露出原本的場地
    V.top = lerp(W.y + 16, W.y - 13, ss(0.05, 0.85, u)); V.speed = -9 * (1 - 0.7 * ss(0, 0.8, u)); V.warm = 0.4 * (1 - ss(0, 0.5, u)); V.thick = 1 - ss(0.02, 0.26, u); V.split = 9; V.k = 1 - ss(0.65, 0.95, u);
    if (u > 0.55 && once(d, 'c')) {
      if (m.hw[0]) { m.hw[0][0] = d.f0.x; m.hw[0][1] = 2.5; m.hw[0][2] = d.f0.z; } m.x = d.f0.x; m.y = 0; m.z = d.f0.z;
      K.finish(sh); K.sumUp(sh);
    }
    if (u > 0.95) { SG.duel.veil.end(); d.done = true; }
  };

  /* ======================== 每幀最後（鏡頭定案之後）：手、咒流、杖尖的光 ======================== */
  function late(sh, dt) {
    var d = sh.data, D = SG.duel, h = D.hand, b = d.b, E = SG.env;
    D.veil.render(cam);
    if (!d.inside) return;
    h.show(d.fp !== false);
    h.update(d.real, cam, d.st.wind);
    // 杖尖的火結：越蓄越密；蓄滿時往內一縮、發顫（吸一口氣），放開才吐出去
    var tip = h.tip, ob = d.fp ? d.orb : 0, sq = d.full > 0 && d.ph === 'charge' ? 0.74 + 0.05 * Math.sin(d.rt * 53) : 1;
    orb(0, tip, (0.030 + 0.075 * ob) * sq, ob > 0.02 ? (0.45 + 0.65 * ob) * (sq < 1 ? 1.15 : 1) : 0, { core: 0.5 + 0.8 * ob, rough: 0.05 });
    E.spellHold = true; E.spellLight.distance = 7; E.spellLight.position.copy(tip); E.spellLight.position.z -= 0.25; E.spellLight.color.setRGB(1.0, 0.6, 0.24); E.spellLight.intensity = (0.4 + 2.4 * ob) * clamp(tip.distanceTo(chest(d, A5)) / 3.2, 0.25, 1);      // 牠撲到眼前時，杖尖的光不要把胸甲打爆
    // 行禮甩杖的光跡：一道沿著杖尖走過的弧、尾端追上來收掉（取最近 0.13 秒的三點畫一段曲線）
    d.tips = d.tips || []; d.tips.unshift(tip.x, tip.y, tip.z); d.tips.length = Math.min(d.tips.length, 24);
    if (d.trail > 0) {
      d.trail -= d.real; var tp = d.tips, n3 = tp.length / 3, q1 = Math.min(n3 - 1, Math.round(0.13 / Math.max(d.real, 0.004))), q0 = q1 >> 1;
      A1.fromArray(tp, q1 * 3); A2.fromArray(tp, q0 * 3);
      stream(0, A1, tip, 0, { k: 0.85 * ss(0, 0.12, d.trail), w0: 0.004, w1: 0.075, wob: 0, thin: true });
      streams[0].u.uC.value.copy(A2).multiplyScalar(2).addScaledVector(A1, -0.5).addScaledVector(tip, -0.5);
      if (rnd() < 0.5) SG.fx.emit(tip.x, tip.y, tip.z, (rnd() - 0.5) * 0.3, -0.1 - rnd() * 0.3, -0.2, 0.4 + rnd() * 0.4, 0.008, 0.002, 2.2, 1.2, 0.35, SG.fx.S.GLOW, 0.6, 1, 0, 0, 0, 0, 0, 0.02, 1.2);
    }
    d.tip0.copy(tip);
    // 牠蓄雷：喙尖一顆雷球
    spot(b, 'beak', A4);
    var cg = b.c.charge; A4.addScaledVector(A5.subVectors(cam.position, A4).normalize(), 0.12); orb(2, A4, (0.10 + 0.17 * cg) * clamp(cam.position.distanceTo(A4) / 4, 0.28, 1), cg > 0.05 ? cg : 0, { cold: 1, rough: 0.10 });      // 特寫時離鏡頭很近，球要縮小，光絲才不會被放大成一片片
    // 咒流
    var B = d.beam;
    if (!B) { if (!(d.trail > 0)) streamOff(0); streamOff(1); orb(1, A1, 0, 0); return; }
    if (d.cut) { if (d.cut.wiz) A5.copy(SG.wizard.tip); else A5.set(0.35, 1.45, 6.7); } else A5.copy(tip);  // 切到外面的鏡頭：從巫師的位置射出來
    if (B.mode === 'tether') { stream(0, A5, B.p, 0.18, { k: B.k, w0: 0.02, w1: 0.13, head: B.head, wob: 0.06 }); streamOff(1); orb(1, A1, 0, 0); return; }
    var dc = A5.distanceTo(d.aimP);
    if (B.mode === 'bolt') { stream(0, A5, d.aimP, 0.05, { k: 1, w0: 0.045, w1: 0.62 * clamp(dc / 6, 0.4, 1), head: B.head, wob: 0.03, end: 1 }); return; }
    if (B.mode === 'spear') {                               // 打中之後：先頂著，再從杖尖那頭收掉
      B.t += d.cut ? Math.max(dt, d.real * 0.5) : dt; chest(d, d.aimP); var tl = ss(0.05, 0.24, B.t); if (tl >= 0.98) { d.beam = null; return; }
      stream(0, A5, d.aimP, 0.05, { k: 1 - 0.4 * tl, w0: 0.065, w1: (d.cut ? 0.7 : 0.95) * clamp(dc / 6, 0.4, 1), tail: tl, wob: 0.012 }); streamOff(1); orb(1, A1, 0, 0); return;
    }
    if (B.other) spot(b, 'beak', A3); else chest(d, A3);
    var wp = d.cut ? B.pos : Math.pow(B.pos, 2.1);           // 透視：世界座標的一半在畫面上幾乎貼著牠，所以往杖尖這邊拉
    A2.lerpVectors(A5, A3, wp); A2.y += 0.05 * Math.sin(d.rt * 7) * (1 - B.pos);
    var kw = clamp(A5.distanceTo(A2) / 5, 0.1, 1), kc = clamp(cam.position.distanceTo(A2) / 6, 0.2, 1);      // 咒流短的時候跟著變窄，不然帶子會自己疊在一起，出現一片扇形細紋
    var ws = d.cut && d.cut.wiz ? 1.9 : 1;                  // 側面大景：整道看得到，要粗一點才有份量
    stream(0, A5, A2, 0.05 * kw, { k: B.k, w0: (0.035 + 0.02 * kw) * ws * ws, w1: 0.85 * kw * ws * (B.w || 1), head: B.head, wob: 0.045 * kw });
    if (B.other) stream(1, A3, A2, 0.12, { k: B.k, w0: 0.34 * ws, w1: 1.25 * kc * (ws > 1 ? 1.3 : 1), head: clamp(B.head * 1.3, 0, 1), wob: 0.07 * kc }); else streamOff(1);
    if (B.head >= 1) {
      var gz = B.other ? 1 : 0.8, q = clamp(cam.position.distanceTo(A2) / 7, 0.17, 1); DIR.subVectors(A3, A5).normalize(); d.hitP = (d.hitP || v3()).copy(A2);
      orb(1, A2, (0.46 + 0.03 * Math.sin(d.rt * 31)) * gz * q * (ws > 1 ? 1.5 : 1), 1.05 * B.k, { dir: DIR, flat: 0.42, rough: 0.24, cold: 0, cold2: B.other ? 1 : 0.35, core: 1.2 });
      E.hitLight.position.copy(A2); E.hitLight.color.setRGB(0.9, 0.85, 1.0); SG.fx.hitFlash(0.5 * B.k * gz);
      // 頂住的地方：兩股力道從旁邊擠出來，光絲往四周甩開、各自往自己那邊彎，被重力拉下來，落地會彈
      F1.crossVectors(DIR, UP).normalize(); F2.crossVectors(F1, DIR).normalize(); d.crown = (d.crown || 0) + dt * 190; if (d.crown > 12) d.crown = 12;
      for (; d.crown >= 1; d.crown--) {
        var an = rnd() * TAU, cold = rnd() < 0.5, l = rnd(), v = (2.6 + 7.5 * l * l) * (0.35 + 0.65 * q), ax = (cold ? 1 : -1) * (0.15 + 0.55 * rnd()) * v, x = Math.cos(an) * v, y = Math.sin(an) * v, wd = cold && !B.other;
        strand(A2, F1.x * x + F2.x * y + DIR.x * ax, F1.y * x + F2.y * y + DIR.y * ax + 0.8, F1.z * x + F2.z * y + DIR.z * ax,
          { c: wd ? [0.34, 0.42, 0.56] : cold ? COLD : GOLD, m: 0.6 + rnd() * 0.8, w: 0.012 + 0.024 * rnd() * rnd(), life: 0.30 + rnd() * 0.45, trail: 0.035 + 0.05 * rnd(), g: rnd() < 0.7 ? 7 * (0.35 + 0.65 * q) : 0, curl: rnd() < 0.3 ? 0.14 * q : 0 });
      }
      if (rnd() < dt * 16) lick(A2, (0.5 + rnd() * 0.7) * q, { c: B.other && rnd() < 0.6 ? STORM : GOLD, w: 0.045, life: 0.10, b: 1 });
      if (B.other && wp > 0.10 && rnd() < dt * 9) SG.fx.arc({ a: A2.clone(), b: v3(A2.x + (rnd() - 0.5) * 4, 0.03, A2.z + (rnd() - 0.5) * 3), color: STORM, width: 0.05, life: 0.14, bright: 0.8, branch: 2 });
      if (rnd() < dt * 6) { chips(A2.x, A2.z, 3, 2.6); if (rnd() < 0.5) dust(A2.x + (rnd() - 0.5) * 2, A2.z - 0.4, 1.8, { a: 0.4, v: v3((rnd() - 0.5) * 6, 0, -1), life: 0.9 }); }
    } else orb(1, A2, 0, 0);
  }
  var DIR = v3(0, 0, -1);

  /* ======================== 2D：計分板、蓄力條 ======================== */
  function label(g, text, x, y, size, color) {
    g.font = '800 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = size * 0.24; g.strokeStyle = 'rgba(16,7,4,0.92)'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
  }
  /* 大字：鍛金（或冷鐵）的漸層、深色的邊、底下一層柔和的影子。畫一次存著，之後只貼圖 */
  var glyphs = {};
  function glyph(text, size, cold) {
    var key = text + size + (cold ? 'c' : ''), o = glyphs[key], i, x; if (o) return o;
    var c = document.createElement('canvas'), g = c.getContext('2d'), F = '900 ' + size + 'px ' + FONT, gap = size * 0.09, W = [], w = 0; g.font = F;
    for (i = 0; i < text.length; i++) { W[i] = g.measureText(text[i]).width; w += W[i] + (i ? gap : 0); }
    c.width = Math.ceil(w + size * 1.1); c.height = Math.ceil(size * 1.9); g = c.getContext('2d'); g.font = F; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    var y = c.height / 2, each = function (f) { x = (c.width - w) / 2; for (i = 0; i < text.length; i++) { f(text[i], x); x += W[i] + gap; } };
    g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = size * 0.30; g.shadowOffsetY = size * 0.05; g.lineWidth = size * 0.15; g.strokeStyle = cold ? '#0b1220' : '#1c0b05'; each(function (t, a) { g.strokeText(t, a, y); });
    g.shadowBlur = 0; g.shadowOffsetY = 0; g.lineWidth = size * 0.055; g.strokeStyle = cold ? '#4d6283' : '#8a4d16'; each(function (t, a) { g.strokeText(t, a, y); });
    var gr = g.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5); (cold ? [[0, '#ffffff'], [0.42, '#c9d8ec'], [0.52, '#7f97b8'], [1, '#c3d3ea']] : [[0, '#fffbe6'], [0.40, '#ffdf94'], [0.52, '#d8913a'], [0.80, '#f6c566'], [1, '#fff0b8']]).forEach(function (q) { gr.addColorStop(q[0], q[1]); });
    g.fillStyle = gr; each(function (t, a) { g.fillText(t, a, y); });
    return glyphs[key] = c;
  }
  function stamp(g, c, x, y, s, a, rot) { g.save(); g.globalAlpha = a; g.translate(x, y); if (rot) g.rotate(rot); g.drawImage(c, -c.width * s / 2, -c.height * s / 2, c.width * s, c.height * s); g.restore(); }
  /* 中間粗、兩頭收成尖的一道金線 */
  function blade(g, x, y, w, h, color) { g.fillStyle = color; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.2, y - h, x, y - h); g.quadraticCurveTo(x + w * 0.2, y - h, x + w, y); g.quadraticCurveTo(x + w * 0.2, y + h, x, y + h); g.quadraticCurveTo(x - w * 0.2, y + h, x - w, y); g.fill(); }
  function gem(g, x, y, r, fill, edge, lw) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = lw || 1.6; g.strokeStyle = edge; g.stroke(); }
  /* 回合進度：一回合一個刻度，串在一條線上。金 = 打中、鐵灰一橫 = 平手、亮著呼吸的 = 現在這一回合、最後一個比較大 */
  function rail(g, d, x, y, s) {
    var R = d.plan.rounds, n = R.length, i, step = 50 * s, x0 = x - (n - 1) / 2 * step, a = g.globalAlpha;
    g.lineWidth = 5 * s; g.strokeStyle = 'rgba(14,7,5,0.8)'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + (n - 1) * step, y); g.stroke(); g.lineWidth = 2 * s; g.strokeStyle = 'rgba(176,132,70,0.75)'; g.stroke();
    var past = Math.max(0, Math.min(n - 1, d.ri)); if (past > 0) { g.strokeStyle = '#ffcf62'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + past * step, y); g.stroke(); }
    for (i = 0; i < n; i++) {
      var q = R[i], px = x0 + i * step, r = (q.last ? 14.5 : 10.5) * s, cur = i === d.ri && !q.done, hot = q.done && i === d.ri ? Math.max(0, 1 - (d.rt - d.markT) / 0.45) : 0;
      if (hot) r *= 1 + 0.7 * hot * hot;
      gem(g, px, y, r + 3.5 * s, 'rgba(14,7,5,0.88)', 'rgba(14,7,5,0.6)', 1);
      if (q.done && q.win) { var gr = g.createLinearGradient(px, y - r, px, y + r); gr.addColorStop(0, '#fff6cc'); gr.addColorStop(0.5, '#ffc23c'); gr.addColorStop(1, '#b86a12'); gem(g, px, y, r, gr, '#fff0b0', 1.6 * s); }
      else if (q.done) { gem(g, px, y, r, '#39414f', '#8d9bb0', 1.6 * s); g.fillStyle = '#b9c6d8'; g.fillRect(px - r * 0.42, y - 1.5 * s, r * 0.84, 3 * s); }
      else if (cur) { var p = 0.5 + 0.5 * Math.sin(d.rt * 5); g.globalAlpha = a * (0.30 + 0.25 * p); gem(g, px, y, r + (6 + 3 * p) * s, '#ffb63c', 'rgba(0,0,0,0)', 1); g.globalAlpha = a; gem(g, px, y, r + 1.5 * s, '#5a2a0c', '#ffe9a8', 2.6 * s); gem(g, px, y, r * 0.46, '#fff3c4', '#ffcf62', 1); }
      else gem(g, px, y, r, '#241610', '#a07a44', 1.6 * s);
    }
  }
  /* 開場牌：一道暗帶壓住畫面 → 兩道金線從中間往外劃開 → 大字落下、一道光掃過去 → 金線收回來，字淡掉 */
  var bandC = null;
  function card(g, d) {
    var q = d.card; if (!q) return; var t = d.rt - q.t, T = q.dur - 0.06; if (t < 0 || t > T) { if (t > T) d.card = null; return; }
    var i1 = clamp(t / 0.30, 0, 1), e = 1 - Math.pow(1 - i1, 3), o = ss(T - 0.24, T, t), x = 640, y = q.last ? 176 : 192, a = 1 - o, c = glyph(q.text, q.last ? 96 : 84), i;
    if (!bandC) { bandC = document.createElement('canvas'); bandC.width = 256; bandC.height = 64; var b = bandC.getContext('2d'), im = b.createImageData(256, 64), k = 0; for (var v = 0; v < 64; v++) for (var u = 0; u < 256; u++) { var fx = Math.min(1, (1 - Math.abs(u / 127.5 - 1)) * 1.7), fy = 1 - Math.abs(v / 31.5 - 1); im.data[k] = 8; im.data[k + 1] = 5; im.data[k + 2] = 9; im.data[k + 3] = 205 * fx * fx * (3 - 2 * fx) * Math.min(1, fy * 1.8); k += 4; } b.putImageData(im, 0, 0); }
    var h = 250 * e * (1 - 0.35 * o); g.globalAlpha = a; g.drawImage(bandC, x - 560, y + 18 - h / 2, 1120, h);
    var w = 400 * (1 - Math.pow(1 - clamp(t / 0.42, 0, 1), 4)) * (1 - 0.55 * o);
    for (i = -1; i < 2; i += 2) { var ly = y + i * 62; blade(g, x, ly, w, 2.6, '#7a4413'); blade(g, x, ly, w * 0.96, 1.5, '#ffdc8a'); gem(g, x, ly, 5.5 * e, '#ffe9ae', '#8a4d16', 1.4); }
    if (t > 0.06) {
      var k1 = clamp((t - 0.06) / 0.24, 0, 1), sc = lerp(1.32, 1, 1 - Math.pow(1 - k1, 3)) * (1 + 0.025 * t) * (1 + 0.05 * o), al = Math.min(1, k1 * 1.6) * a; stamp(g, c, x, y, sc, al);
      var gx = lerp(-1.1, 1.3, clamp((t - 0.30) / 0.42, 0, 1)) * c.width / 2;      // 掃過去的光
      if (gx > -c.width / 2 && gx < c.width * 0.62) { g.save(); g.beginPath(); g.moveTo(x + gx - 16, y - 60); g.lineTo(x + gx + 34, y - 60); g.lineTo(x + gx + 4, y + 60); g.lineTo(x + gx - 46, y + 60); g.closePath(); g.clip(); g.globalCompositeOperation = 'lighter'; stamp(g, c, x, y, sc, 0.55 * al); g.restore(); }
    }
    g.globalAlpha = a * ss(0.16, 0.36, t); rail(g, d, x, y + 98, 1.15); g.globalAlpha = 1;
  }
  /* 結果：蓋下來的兩個字，後面一道斜劃過去的光 */
  function verdict(g, d) {
    var q = d.res; if (!q) return; var t = d.rt - q.t - 0.07, T = 1.05; if (t < 0) return; if (t > T) { d.res = null; return; }
    var k = clamp(t / 0.13, 0, 1), o = ss(T - 0.25, T, t), a = Math.min(1, k * 1.5) * (1 - o), sc = lerp(1.75, 1, 1 - Math.pow(1 - k, 3)) * (1 + 0.03 * t), y = 150 - 14 * o;
    g.save(); g.translate(640, y + 4); g.rotate(-0.07); g.globalAlpha = 0.62 * a; g.drawImage(bandC || glyph(' ', 10), -300, -58, 600, 116); g.globalAlpha = a; var w = 300 * (1 - Math.pow(1 - clamp((t - 0.04) / 0.2, 0, 1), 3)); blade(g, 0, 44, w, 3.2, q.win ? '#a8560f' : '#41516b'); blade(g, 0, 44, w * 0.94, 1.6, q.win ? '#ffd877' : '#bccde4'); g.restore();
    stamp(g, glyph(q.win ? '擊中！' : '平手', 78, !q.win), 640, y, sc, a, -0.07);
  }
  function num(g, text, x, y, s, maxW) {
    var w = SG.bmf ? SG.bmf.width(text, 'win') * s : 0; if (maxW && w > maxW) s *= maxW / w;
    K.hudText(g, text, x, y, s);
  }
  function board(g, d) {
    var a = d.bk; if (a <= 0.01) return;
    var m = d.merge, e = m * m * (3 - 2 * m), cx = 640, cy = lerp(800, 652, a < 0.8 ? ss(0, 0.8, a) * 0.88 : lerp(0.88, 1, ss(0.8, 1, a))), sc = 1;
    if (m > 0) { cy = lerp(cy, 560, e) + 330 * d.out * d.out; sc = lerp(1, 1.12, e); }
    var bg = SG.uiImg('banner_bg');
    g.save(); g.translate(cx, cy); g.scale(sc, sc);
    if (bg.ok) g.drawImage(bg, -375, -56, 750, 112); else { g.fillStyle = 'rgba(46,20,22,0.9)'; g.fillRect(-330, -52, 660, 104); }
    if (m < 0.3) { g.globalAlpha = 1 - m / 0.3; rail(g, d, 0, -56, 1); g.globalAlpha = 1; }
    if (m < 1) {
      var q = 1 - ss(0.75, 1, m), xs = lerp(-140, -10, e), xm = lerp(205, 10, e), b1 = 1 + 0.4 * Math.max(0, 1 - (d.rt - d.scoreT) / 0.28), b2 = 1 + 0.7 * Math.max(0, 1 - (d.rt - d.multT) / 0.35);
      g.globalAlpha = q;
      label(g, '分數', xs, -27, 18, '#ffe2a6'); label(g, '乘倍', xm, -27, 18, '#ffe2a6');
      num(g, K.fmtCoin(d.sShow), xs, 14, 0.6 * b1, 330); num(g, 'X' + d.mult, xm, 14, 0.66 * b2, 150);
      g.globalAlpha = q * (1 - e); label(g, '×', 78, 12, 34, '#ffd257'); g.globalAlpha = 1;
    } else {
      var pk = K.popK((d.rt - d.sumT) / 0.3);
      label(g, '總贏分', 0, -31, 19, '#ffe2a6'); num(g, K.fmtCoin(d.plan.total), 0, 12, 0.78 * pk, 560);
    }
    g.restore();
  }
  /* 要玩家按的時候：「按住蓄力」→ 蓄滿「放開！」；對轟時「頂住！」，兩邊的顏色就是誰佔上風 */
  function meter(g, d) {
    d.mk = damp(d.mk, d.need ? 1 : 0, 12, d.hudDt); if (d.mk < 0.02) return;
    if (d.need) d.mt = { tug: d.ph === 'struggle', k: d.ph === 'struggle' ? clamp(0.5 + (d.pos - 0.5) * 0.92, 0, 1) : d.ck };      // 收掉的時候停在最後的樣子
    var a = d.mk, w = 420, h = 20, x = 640, y = 536, L = x - w / 2, tugging = d.mt.tug, k = d.mt.k, full = !tugging && k >= 1, gr, c, s = 1, i;
    g.save(); g.globalAlpha = a;
    g.beginPath(); rr(g, L - 5, y - h / 2 - 5, w + 10, h + 10, h / 2 + 5); g.fillStyle = 'rgba(12,6,5,0.82)'; g.fill(); g.lineWidth = 2; g.strokeStyle = full ? '#fff0b8' : '#b5863f'; g.stroke();
    g.save(); g.beginPath(); rr(g, L, y - h / 2, w, h, h / 2); g.clip(); g.fillStyle = 'rgba(40,24,18,0.9)'; g.fillRect(L, y - h, w, h * 2);
    if (tugging) { gr = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); gr.addColorStop(0, '#9fc4ff'); gr.addColorStop(0.5, '#4a78d8'); gr.addColorStop(1, '#22376f'); g.fillStyle = gr; g.fillRect(L, y - h, w, h * 2); }
    gr = g.createLinearGradient(L, 0, L + w, 0); gr.addColorStop(0, '#8a3a0e'); gr.addColorStop(0.55, '#ee9526'); gr.addColorStop(1, '#ffe48c'); g.fillStyle = gr; g.fillRect(L, y - h, w * k, h * 2);
    g.fillStyle = 'rgba(255,255,255,0.20)'; g.fillRect(L, y - h / 2, w, h * 0.36);
    if (k > 0.01 && !full) { gr = g.createLinearGradient(L + w * k - 26, 0, L + w * k + (tugging ? 26 : 2), 0); gr.addColorStop(0, 'rgba(255,250,220,0)'); gr.addColorStop(tugging ? 0.5 : 0.95, 'rgba(255,250,220,0.95)'); gr.addColorStop(1, 'rgba(255,250,220,0)'); g.fillStyle = gr; g.fillRect(L + w * k - 26, y - h, 54, h * 2); }
    g.restore();
    if (!tugging) for (i = 1; i < 4; i++) { g.fillStyle = 'rgba(12,6,5,0.55)'; g.fillRect(L + w * i / 4 - 1, y - h / 2, 2, h); }
    if (!tugging) gem(g, L + w + 2, y, full ? 17 + 2 * Math.sin(d.rt * 22) : 13, full ? '#fff6cf' : '#3a2010', full ? '#ffcf62' : '#c99748', 2.4);
    if (tugging) { c = glyph('頂住！', 46); s = 1 + 0.05 * Math.sin(d.rt * 16); }
    else if (full) { c = glyph('放開！', 58); s = K.popK(d.full / 0.12) * (1 + 0.03 * Math.sin(d.rt * 22)); }
    else { c = glyph(SG.game.auto ? '自動蓄力' : '按住蓄力', 40); s = d.started ? 1 : 1 + 0.045 * Math.sin(d.rt * 7); }
    stamp(g, c, x, y - 48, s, a); g.restore();
  }
  function rr(g, x, y, w, h, r) { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function hud(sh, g) {
    var d = sh.data, i;
    if (d.inside) {
      // 掉在地上的錢：金額從財寶堆裡浮起來
      d.drops.forEach(function (q) {
        if (!q.pop) return;
        A1.copy(q.p); A1.y += 0.75; if (!toScreen(A1)) return;
        var u = q.t - (q.last ? 1.15 : POP); num(g, '+' + K.fmtCoin(q.r.amt), clamp(PR[0], 260, 1020), clamp(PR[1], 150, 520), (q.last ? 1.5 : 1.1) * 0.62 * K.popK(u / 0.28));
      });
      board(g, d); meter(g, d); card(g, d); verdict(g, d);
      for (i = 0; i < d.flies.length; i++) {
        var f = d.flies[i], k = clamp((f.t - 0.12) / (FLY - 0.12), 0, 1), e = k * k * (1.6 - 0.6 * k), tx = f.mul ? 845 : 500, ty = 660;
        g.globalAlpha = 1 - 0.25 * k; num(g, f.text, lerp(f.x, tx, e) + Math.sin(Math.PI * e) * (f.mul ? 60 : -60), lerp(f.y, ty, e), lerp(0.62 * f.s * (1 + 0.15 * Math.max(0, 1 - f.t / 0.15)), 0.5, e)); g.globalAlpha = 1;
      }
    }
  }

  /* ======================== 掛進表演系統 ======================== */
  S.SHOWS.hippogriff = {
    title: '雲巔鬥法', grade: [1.02, 0.99, 0.97, 0.08], camK: 0, stage: true,
    start: function (sh) {
      var m = sh.m, G = SG.game, d = sh.data, W = SG.CFG.wizard;
      G.hold = true; G.noFire = true; G.cinema = true; sh.noBanner = true; sh.camK = 0;
      d.hideAll = []; d.off = []; d.drops = []; d.flies = [];
      d.plan = plan(sh.T, sh.bet); d.wins = d.plan.rounds.filter(function (r) { return r.win; }).length;
      d.won = 0; d.ri = -1; d.r = null; d.dropN = rnd() * 2 | 0; d.score = d.sShow = 0; d.mult = 1; d.scoreT = d.multT = -9; d.bk = 0; d.mk = 0; d.merge = 0; d.sumT = 0;
      d.side = m.x >= W.x ? 1 : -1; d.f0 = v3(m.x, 0, m.z); d.eyeP = EYE.clone();
      d.rt = 0; d.real = 0; d.hudDt = 0; d.slow = d.slowT = 0; d.slowK = 1; d.stop = 0; d.sh = sh; d.grip = 0; d.pos = 0.5; d.card = d.res = null; d.markT = -9; d.burn = 0; d.reachT = d.foeT = 0; d.shk = 0.5; d.trem = 0; d.orb = 0; d.ck = 0; d.full = 0; d.tip0 = v3(); d.trail = 0;
      d.out = 0; d.vig = 0; d.vig0 = SG.gfx.mComp.uniforms.uVignette.value; d.vigS = 0;
      d.eo = v3(); d.ev = v3(); d.eoT = v3(); d.roll = d.rv = d.rollT = 0; d.fk = 0; d.fov = d.fovT = 44; d.look = v3(); d.lookV = v3(); d.lookT = v3(); d.lom = 4;
      d.st = { wind: 0.4, storm: 0.3, flash: 0, rune: 0.2, runeCol: [GOLD[0] * 0.5, GOLD[1] * 0.5, GOLD[2] * 0.5], reach: 0, foe: 0 };
      // 鏡頭從目前的畫面接過去
      d.field = true; d.fp = false; d.cv = v3(); d.cqv = v3(); d.cp = v3(); d.cq = v3(); d.om = 5;
      cam.getWorldDirection(A1); sh.camShot = { pos: cam.position.clone(), tgt: cam.position.clone().addScaledVector(A1, cam.position.distanceTo(d.f0)), fov: cam.fov, roll: 0 };
      S.wiz = { show: true };
      m.data.flight = { x: m.x, y: 0, z: m.z, yaw: m.yaw, pitch: 0, roll: 0 };
      m.data.duel = { clip: 'stance', t: 0, mix: 0.2, k: 1, ph: 0, flap: 1, bank: 0, look: null, lookK: 0, rage: 0.3, charge: 0, hurt: 0, pin: 0, hand: 1, scrolls: 6, bagL: 1, bagR: 1, gust: 0.15 };
      d.b = { m: m, c: m.data.duel, p: v3(m.x, 0, m.z), lx: m.x, lz: m.z, yaw: m.yaw, yawT: null, pitch: 0, roll: 0, mode: 'stand', to: v3(), v: 0, rate: 1, hold: -1, queue: null, path: null, push: null,
        vel: v3(), look: null, lookK: 0, rage: 1, chg: 0, hurt: 0, pin: 0, bagL: 1, bagR: 1, turning: false, stiff: true };
      d.sz0 = m.size; d.mid = m.id;
      go(d, 'roar');
      S.late = function (dt) { late(sh, dt); if (d.inside) orbDraw(); };
      sh.draw = function (g) { d.hudDt = 1 / 60; hud(sh, g); };
      G.pick = function () { return true; };                // 指標都歸這場表演：按住 = 蓄力（G.firing）
      document.body.classList.add('duel');
      K.hideOthers(sh);
      S.flash(1.0, 0.9, 0.7, 0.25); sfx.duck(-8, 3);
    },
    cleanup: function (sh) {
      var d = sh.data, m = sh.m, G = SG.game;
      SG.duel.veil.end(); leaveWorld(sh); S.timeK = 1; S.wiz = null; S.late = null; S.solo = null;
      G.noFire = false; G.pick = null; sh.draw = null; sh.camShot = null;
      SG.gfx.mComp.uniforms.uVignette.value = d.vig0;
      document.body.classList.remove('duel'); glyphs = {};
      d.hideAll.forEach(function (o) { if (o === m) return; if (o.data) o.data.slow = o.data.slow === 1e-4 ? 0 : o.data.slow; if (o.active && o.inst) o.inst.group.visible = true; });
      if (m.id === d.mid && m.active) { m.data.duel = null; m.data.flight = null; m.data.slow = 0; m.size = d.sz0; }
    },
    update: function (sh, dt) {
      var d = sh.data, m = sh.m, D = SG.duel;
      d.real = dt / (S.timeK < 1 ? S.timeK : 1); d.rt += d.real;
      if (d.stop > 0) { d.stop -= d.real; S.timeK = 0.03; }                                                     // 停格 → 慢動作 → 最後三成平順地回到正常
      else if (d.slow > 0) { d.slow -= d.real; S.timeK = d.slow > 0 ? lerp(1, d.slowK, ss(0, 0.35, d.slow / d.slowT)) : 1; }
      if (m.hitT > 0) m.hitT = Math.max(0, m.hitT - (d.real - dt) * 6);                                         // 受擊閃白照真實時間退掉
      if (d.t0 === null || d.t0 === undefined) d.t0 = sh.t - dt;
      if (d.ph !== 'back') { K.hideOthers(sh); m.data.slow = 1e-4; m.act = 0; }                                 // 平常的路徑停住，不然走到底會被回收
      d.hideAll.forEach(function (o) { if (o.active && o.state === 0 && !o.data.slow) o.data.slow = 1e-4; });          // 場上其他怪物停在原地等我們回來
      PH[d.ph](sh, d, sh.t - d.t0, dt);
      if (d.ph !== 'back') {
        if (d.t0 !== null) beastStep(sh, dt);
        if (d.inside) {
          d.eyeP.copy(EYE).add(d.eo); d.eyeP.y -= 0.15;
          dropStep(sh, dt); flyStep(sh); smolder(d, dt); magicStep(dt);
          d.st.reach = damp(d.st.reach, d.reachT, d.reachT > d.st.reach ? 9 : 3.5, dt); d.st.foe = damp(d.st.foe, d.foeT, d.foeT > d.st.foe ? 9 : 3.5, dt);
          d.st.flash = Math.max(0, d.st.flash - d.real * 4.5);
          if (d.st.storm > 0.4 && rnd() < dt * 0.35 * d.st.storm) { d.st.flash = 0.6 + rnd() * 0.4; sfx.play('duel.thunder', { delay: 0.3 + rnd() * 0.9, gain: 0.35 + rnd() * 0.3 }); }
          D.update(dt, SG.time, d.st);
          var W = d.snd && d.snd.wind; if (W) W.set({ gain: 0.55 + 0.6 * d.st.wind });
        }
        camStep(sh);
      }
      D.veil.update(d.real);
      if (d.inside && d.boardOn && d.bk < 1) { d.bk = clamp((d.rt - d.boardT) / 1.22, 0, 1); if (d.bk >= 1) shake(sh, 0.22); }      // 石板一樣地推上來，最後「喀」一聲卡住（duel.board 的重音在 1.23 秒）
      d.vigS = damp(d.vigS, d.vig, 6, d.real); SG.gfx.mComp.uniforms.uVignette.value = d.vig0 + d.vigS;
      return !!d.done;
    }
  };
  S.hippoPlan = plan;                                       // 開發用：驗證派彩（tools／測試）
  S.hippoInit = build;
})();
