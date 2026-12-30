/* 鷹嘴獸的開獎表演「雲巔鬥法」（SHOWS.hippogriff）。掛在 shows.js 的表演系統上，場景、手、卷軸、財寶在 duel.js（SG.duel）。
 *
 * 分鏡：
 *   原本的場地  牠被擊中，人立長嘯（低角度仰拍）→ 鏡頭繞到巫師背後、鑽進後腦，變成巫師的眼睛 → 牠撲過來，翅膀掃過整個畫面 → 黑
 *   抵達        眨眼睜開：自己握杖的手、雲海、夕陽；牠從背後低空掠過頭頂 → 場外空拍 → 俯衝落地 → 眼睛特寫 → 行鬥法禮，計分板升起
 *   4～8 回合   踱步逼近 → 近身試探（啄或揮爪撲到眼前，玩家橫杖格開；風刃、暴風、俯衝之前才有）→ 出招的預備動作 → 玩家按住蓄力（蓄多少、牠就繃多緊）→ 放開對轟 →
 *               贏：牠被打得踉蹌，掉錢（直接是金額）或掉卷軸（在空中攤開，墨字燒亮：金額或 ×N）→ 化成光飛進計分板。偶爾平手：玩家被震退，沒有掉東西
 *               越打越快（tempo），受的傷越重、反應越大；最後一回合先慢下來：連續兩下試探 → 退開對望（眼睛特寫、「最後一擊」）→ 三波拉鋸的對轟
 *   終局        最後一擊，兩袋財寶炸開 → 牠屈膝鞠躬認輸，巫師垂杖回禮 → 振翅飛進夕陽，分數 × 乘倍合成總贏分 → 回到原本的場地，總結面板入帳
 *
 * 錢：總倍率 T 一開始就抽好（shows.js 的 TABLE），再拆成「各回合的金額」與「卷軸的乘倍」，金額合計 × 乘倍連乘 = 押注 × T，一毛不差（plan）。
 *   玩家按不按、什麼時候放開只影響節奏，不影響輸贏。沒按的話 0.9 秒後自動蓄力，自動模式也一樣。最後拉鋸時按住，咒流會變粗，也只是畫面。
 *
 * 時間：sh.t 走的是「演出時間」（慢動作時跟著變慢），鏡頭與介面用 d.real（真實秒數），慢動作時鏡頭不會跟著黏住。
 * 打擊感集中在 punch（停格 → 慢動作 → 回正）與 block（格擋）；停格時牠會原地震一下。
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
  var GOLD = [2.1, 1.12, 0.32], HOT = [2.9, 2.2, 1.2];      // 玩家的魔法：金色餘燼
  var STORM = [0.42, 0.85, 2.1], ICE = [1.5, 2.1, 3.1];     // 牠的：暴風的藍白
  var FONT = "'Noto Serif TC','Microsoft JhengHei',serif";
  // 每一招開打前站的位置（x 會乘上左右）、蓄力之前至少要演多久
  var HOME = { gust: [1.3, -0.3], dive: [1.5, -2.0], storm: [0.3, -1.7], gallop: [3.4, -8.2] };
  var TELL = { gust: 0.5, dive: 1.45, storm: 0.8, gallop: 0.72 };
  var CHARGE = { gust: 0.95, dive: 1.35, storm: 1.0, gallop: 1.15 }, IDLE = 0.9;      // 蓄滿要幾秒；沒按的話幾秒後自動開始
  var JAB = { peck: 3.3, claw: 3.3 };                      // 近身試探撲到哪裡（z；玩家的眼睛在 7.5）
  var LIVE = { stalk: 1, jab: 1, stare: 1, tell: 1, charge: 1, cast: 1, struggle: 1 };      // 這一回合還沒分出勝負的階段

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
    // 近身試探：第二回合起，衝撞以外的招式前面都有一下，啄與揮爪輪流；最後一回合連著兩下
    j = rnd() < 0.5 ? 0 : 1;
    out.forEach(function (r, q) { r.jabs = r.last ? ['claw', 'peck'] : !q || r.type === 'gallop' ? [] : [['peck', 'claw'][j++ % 2]]; });
    return { rounds: out, total: total, sum: sum, prod: prod };
  }

  /* ======================== 魔法：咒流、對撞的光、杖尖的光 ========================
   * 咒流 = 一條面向鏡頭的帶子，沿二次曲線走，近杖尖細、遠端粗。裡面是一道亮芯、三縷互相纏繞的光絲、外圍一層被雜訊啃過的輝光；
   * uJag 把光絲換成每秒跳 26 次的折線（暴風的電）。uTail～uHead 是畫出來的那一段：發射時頭往前竄，收掉時尾巴追上去。
   * 對撞的光 = 一片面向鏡頭的方塊，用極座標的雜訊長出長短不一的火舌，兩邊各是兩種咒流的顏色；杖尖、喙尖的光也用它（兩邊同色）。 */
  var streams = [], flares = [], magic = null;
  function build(scene) {
    if (magic) return;
    magic = new THREE.Group(); magic.name = 'DuelMagic'; magic.userData.fx = true; magic.visible = true;
    var noise = SG.assets.tex.noise, plane = new THREE.PlaneGeometry(1, 1, 64, 1), quad = new THREE.PlaneGeometry(1, 1), i;
    function mat(u, vs, fs) {
      u.tNoise = { value: noise }; u.uT = { value: 0 };
      return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: u, vertexShader: vs, fragmentShader: fs });
    }
    for (i = 0; i < 2; i++) {
      var s = new THREE.Mesh(plane, mat({
        uA: { value: v3() }, uB: { value: v3() }, uC: { value: v3() }, uW: { value: new THREE.Vector2(0.05, 0.5) }, uSpan: { value: new THREE.Vector2(0, 1) },
        uWob: { value: 0.05 }, uSeed: { value: i * 0.37 + 0.13 }, uJag: { value: i }, uK: { value: 0 }, uCol: { value: v3() }, uHot: { value: v3() }
      }, `
uniform vec3 uA, uB, uC; uniform vec2 uW, uSpan; uniform float uT, uWob, uSeed;
varying vec2 vP; varying float vS;
void main(){
  float s = position.x + 0.5, t = mix(uSpan.x, uSpan.y, s);
  vec3 p = mix(mix(uA, uC, t), mix(uC, uB, t), t), d = normalize(mix(uC - uA, uB - uC, t) + 1e-5);
  float len = distance(uA, uB), u = t * len, env = sin(3.14159 * clamp(t, 0.0, 1.0));
  vec3 s1 = normalize(cross(d, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0)), s2 = cross(s1, d);
  float ph = uSeed * 40.0;
  p += (s1 * (sin(u * 1.9 - uT * 9.0 + ph) + 0.5 * sin(u * 4.7 + uT * 13.0)) + s2 * (cos(u * 2.3 - uT * 8.0 - ph) + 0.5 * sin(u * 5.1 - uT * 15.0))) * uWob * env;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec3 dv = normalize((viewMatrix * vec4(d, 0.0)).xyz), sd = normalize(cross(dv, normalize(mv.xyz)) + vec3(1e-5, 0.0, 0.0));
  mv.xyz += sd * position.y * mix(uW.x, uW.y, t);
  gl_Position = projectionMatrix * mv;
  vP = vec2(u, position.y * 2.0); vS = s;
}`, `
uniform sampler2D tNoise; uniform float uT, uSeed, uJag, uK; uniform vec3 uCol, uHot;
varying vec2 vP; varying float vS;
void main(){
  float u = vP.x, y = vP.y;
  float n1 = texture2D(tNoise, vec2(u * 0.11 - uT * 1.7, y * 0.16 + uSeed)).r, n2 = texture2D(tNoise, vec2(u * 0.31 - uT * 2.9, y * 0.35 - uSeed)).r;
  float core = exp(-y * y * (70.0 + 60.0 * n2)) * (0.55 + 0.7 * n1), a = 0.0;
  for (int i = 0; i < 3; i++){
    float f = float(i), ph = f * 2.09 + uSeed * 9.0;
    float w1 = sin(u * 3.2 - uT * 11.0 + ph) * 0.42 * (0.55 + 0.45 * sin(u * 0.9 + ph - uT * 3.0));
    float w2 = (texture2D(tNoise, vec2(u * 0.23 + f * 0.37, floor(uT * 26.0) * 0.137 + f * 0.21)).r - 0.5) * 2.3 * (1.0 - vS * 0.35);
    float yy = y - mix(w1, w2, uJag);
    a += exp(-yy * yy * mix(90.0, 420.0, uJag)) * (0.25 + 0.9 * n2) * mix(0.8, 1.25, uJag);
  }
  float halo = exp(-y * y * 4.5) * (0.05 + 0.34 * n1 * n1);
  vec3 c = uCol * (a * 0.8 + halo) + uHot * core;
  c *= smoothstep(0.0, 0.05, vS) * smoothstep(1.0, 0.9, vS) * smoothstep(1.0, 0.72, abs(y));
  gl_FragColor = vec4(c * uK, 1.0);
}`));
      s.visible = false; s.frustumCulled = false; s.renderOrder = 22; streams.push(s); magic.add(s);
    }
    for (i = 0; i < 3; i++) {
      var f = new THREE.Mesh(quad, mat({
        uP: { value: v3() }, uSize: { value: 1 }, uK: { value: 0 }, uSeed: { value: i * 0.31 }, uCa: { value: v3() }, uCb: { value: v3() }, uDir: { value: new THREE.Vector2(1, 0) }, uCore: { value: 1 }
      }, `
uniform vec3 uP; uniform float uSize; varying vec2 vQ;
void main(){ vQ = position.xy * 2.0; vec4 mv = viewMatrix * vec4(uP, 1.0); mv.xy += position.xy * uSize; mv.z += 0.05; gl_Position = projectionMatrix * mv; }`, `
uniform sampler2D tNoise; uniform float uT, uK, uSeed, uCore; uniform vec3 uCa, uCb; uniform vec2 uDir; varying vec2 vQ;
void main(){
  float r = length(vQ), an = atan(vQ.y, vQ.x) / 6.28318;
  float n1 = texture2D(tNoise, vec2(an * 3.0 + uSeed, r * 0.42 - uT * 1.15)).r, n2 = texture2D(tNoise, vec2(an * 7.0 - uSeed, r * 0.3 - uT * 1.9)).r;
  float tong = pow(clamp(n1 * 1.25, 0.0, 1.0), 2.0) * (0.55 + 0.75 * n2), e = r / (0.16 + 0.95 * tong);
  float body = exp(-e * e * 2.6), core = exp(-r * r * 60.0) * 0.9 + exp(-r * r * 14.0) * 0.35;
  float side = smoothstep(-0.4, 0.4, dot(vQ, uDir) * 1.6 + (n2 - 0.5) * 0.9);
  vec3 col = mix(uCa, uCb, side);
  vec3 c = col * (body * 0.9 + exp(-r * r * 5.0) * 0.16) + (col * 0.55 + 0.75) * core * uCore;
  gl_FragColor = vec4(c * uK * smoothstep(1.0, 0.55, r), 1.0);
}`));
      f.visible = false; f.frustumCulled = false; f.renderOrder = 23; flares.push(f); magic.add(f);
    }
    scene.add(magic);
  }
  function stream(i, a, b, bend, o) {                       // i = 0 玩家、1 牠；bend = 中段往上（世界座標）偏多少
    var s = streams[i], u = s.material.uniforms, c = i ? STORM : GOLD, h = i ? ICE : HOT;
    s.visible = o.k > 0.01; if (!s.visible) return;
    u.uA.value.copy(a); u.uB.value.copy(b); u.uC.value.addVectors(a, b).multiplyScalar(0.5); u.uC.value.y += bend || 0;
    u.uW.value.set(o.w0, o.w1); u.uSpan.value.set(o.tail || 0, o.head === undefined ? 1 : o.head); u.uWob.value = o.wob || 0; u.uK.value = o.k; u.uJag.value = i;
    u.uCol.value.fromArray(c); u.uHot.value.fromArray(h); u.uT.value = SG.time % 100;
  }
  function flare(i, p, size, k, ca, cb, dir, core) {        // i = 0 杖尖、1 對撞點、2 喙尖
    var f = flares[i], u = f.material.uniforms;
    f.visible = k > 0.01 && size > 0.001; if (!f.visible) return;
    u.uP.value.copy(p); u.uSize.value = size; u.uK.value = k; u.uCa.value.fromArray(ca); u.uCb.value.fromArray(cb || ca); u.uT.value = SG.time % 100;
    if (dir) u.uDir.value.copy(dir); u.uCore.value = core === undefined ? 1 : core;
  }
  function magicOff() { streams.concat(flares).forEach(function (o) { o.visible = false; }); }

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
    S.late = function (dt) { late(sh, dt); };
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
    S.solo = null; S.late = null; S.timeK = 1;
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
    fly(b, [p.clone(), v3(lerp(p.x, x, 0.45), 1.15, lerp(p.z, z, 0.45)), v3(x, 0, z)], { dur: dur || 1.05, clip: 'fly', mix: 0.12, rate: 1.7, land: true, back: true, turn: 9 });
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
  function thud(sh, x, z, k) {                              // 重重踩到地上
    var fx = SG.fx, i, a, sp, D = SG.duel;
    for (i = 0; i < 20 * k; i++) {
      a = rnd() * TAU; sp = 2 + rnd() * 4.5;
      fx.emit(x + Math.cos(a) * 0.7, 0.12, z + Math.sin(a) * 0.7, Math.cos(a) * sp, 0.3 + rnd() * 1.1, Math.sin(a) * sp, 0.9 + rnd() * 0.8, 0.5, 1.7 + rnd() * 1.2,
        0.15, 0.145, 0.15, fx.S.SMOKE, 0, 2.4, 0, 0.3, 0, undefined, (rnd() - 0.5), 0.12, 1.4);
    }
    for (i = 0; i < 10 * k; i++) {
      a = rnd() * TAU; sp = 1.5 + rnd() * 3;
      fx.emit(x + Math.cos(a) * 0.5, 0.1, z + Math.sin(a) * 0.5, Math.cos(a) * sp, 2 + rnd() * 3.5, Math.sin(a) * sp, 0.6 + rnd() * 0.4, 0.07 + rnd() * 0.06, 0.04, 0.05, 0.048, 0.046, fx.S.SMOKE, 13, 0.4, 0, 0.95, 0, rnd() * TAU, (rnd() - 0.5) * 12, 0.02, 1);
    }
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
      if (P.u >= 1) { b.path = null; b.mode = 'stand'; b.yawT = null; if (o.land) { b.p.y = 0; thud(sh, b.p.x, b.p.z, 1); snd('hippo.land', b.p); } if (o.then) o.then(); }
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
    if (gl) { SG.fx.smoke(A2.x, 0.1, A2.z, 2, 1.1, 0.6, [0.15, 0.145, 0.14], 0.32, 0.5, 1.0); shake(sh, 0.16 * clamp(1.3 - A2.distanceTo(EYE) / 12, 0.1, 1)); }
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
  function dropStep(sh, dt) {
    var d = sh.data, D = SG.duel, i, q, u, k;
    for (i = d.drops.length - 1; i >= 0; i--) {
      q = d.drops[i]; u = q.t += dt;
      if (q.r.kind === 'coin') {
        if (q.p.y > 0.2 || q.v.y > 0) { q.v.y -= 9.8 * dt; q.p.addScaledVector(q.v, dt); q.p.y = Math.max(0.2, q.p.y); q.p.z = Math.min(q.p.z, 3.4); }
        if (u > (q.last ? 1.15 : 0.55) && !q.pop) { q.pop = true; q.y = 0; }
        if (u > (q.last ? 2.2 : 1.35)) {
          q.p.y += 0.75; toScreen(q.p); fling(d, '+' + K.fmtCoin(q.r.amt), clamp(PR[0], 260, 1020), clamp(PR[1], 150, 520), q.r.amt, 0, q.last ? 1.5 : 1.1);
          d.drops.splice(i, 1); q.done = true;
        }
        continue;
      }
      // 卷軸：從鞍旁彈起來，翻滾著飛到眼前 → 停住、往兩邊拉開 → 墨字由中間燒亮 → 停著看 → 從邊緣燒成餘燼，數字飛進計分板
      var s = q.s, F = 0.52, O = 0.32, INK = 0.36, HOLD = q.r.kind === 'mul' ? 0.75 : 0.55, T1 = F + O, T2 = T1 + INK, T3 = T2 + HOLD, T4 = T3 + 0.45;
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
      if (u >= T4) { s.free(); if (d.scroll === s) d.scroll = null; d.drops.splice(i, 1); q.done = true; }
    }
  }
  function busy(d) { return d.drops.some(function (q) { return q.r.kind !== 'coin' ? !q.free : q.t < 0.8; }); }     // 還有卷軸擋在眼前（開始燒了就算讓開）：下一招先別出
  /* 數字飛到計分板：先在原地頓一下，再沿弧線飛下去（真實時間） */
  function flyStep(sh) {
    var d = sh.data, i, f;
    for (i = d.flies.length - 1; i >= 0; i--) {
      f = d.flies[i]; f.t += d.real;
      if (f.t < 0.78) continue;
      d.flies.splice(i, 1);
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
      spot(b, 'head', d.cq); var k = ss(1.95, 2.75, u);
      if (once(d, 'behind')) { var c = sh.camShot; c.pos.set(W.x + 1.05 * s, 5.75, 14.6); c.tgt.copy(d.cq); d.cv.set(0, 0, 0); d.cqv.set(0, 0, 0); c.fov = 42; }      // 直接切過去：從低角度拉過來會穿過露台的火盆
      d.cp.set(W.x + 0.95 * (1 - k) * s, lerp(5.6, W.y + 1.5, k), lerp(14.2, W.z + 0.05, k)); d.om = lerp(5.5, 9, k); d.fovT = lerp(40, 62, k);
      S.wiz.show = sh.camShot.pos.distanceTo(A3.set(W.x, W.y + 1.45, W.z)) > 0.85;
      d.vig = 0.55 * k;
      if (u > 2.0 && once(d, 'd')) sfx.play('whoosh.cine', { pitch: 0.7 });
    }
    if (u > 2.2 && once(d, 'e')) {                        // 撲過來
      again(b, 'leap', 0.15, 1.5); snd('hippo.screech', b.p, { pitch: 0.92, gain: 0.8 });
      A3.set(W.x + 0.5 * s, W.y - 0.9, W.z - 1.0); A4.lerpVectors(b.p, A3, 0.5); A4.y += 1.6;
      fly(b, [b.p.clone(), A4.clone(), A3.clone(), v3(W.x - 1.4 * s, W.y + 1.5, W.z + 6)], { dur: 1.2, ease: function (x) { return x * x * (0.7 + 0.3 * x); }, on: function (x) { if (x > 0.22 && x < 0.3) clip(b, 'fly', 0.2, 1.6); } });
    }
    if (u > 2.98) d.swipe = clamp((u - 2.98) / 0.56, 0, 1);
    if (u > 2.85 && once(d, 's')) snd('hippo.flyby', b.p, { gain: 1.2 });
    if (u > 3.62) { d.black = 1; go(d, 'arrive'); }
  };

  /* ---------- 抵達 ---------- */
  var FLYIN = [[2.5, 6.4, 26], [0.9, 3.5, 13], [0.3, 2.35, 5], [-1.8, 3.6, -5], [-6.8, 6.6, -14], [-3.5, 9.0, -23], [4.5, 8.8, -21.5], [7.6, 7.0, -13], [4.2, 4.2, -7], [0.5, 0, -2.2]];
  PH.arrive = function (sh, d, u, dt) {
    var b = d.b, D = SG.duel, h = D.hand;
    if (once(d, 'in')) {
      d.field = false; enter(sh); d.swipe = 0; d.black = 1; d.lid = 0; d.vig = 0.2;
      b.mode = 'none'; b.path = null; b.p.set(2.5, 6.4, 26); b.stiff = false; b.yaw = Math.PI; b.c.rage = b.rage = 0.2; b.look = null; b.lookK = 0; clip(b, 'glide', 0);
      d.st.wind = 0.55; d.st.storm = 0.25; d.st.rune = 0.25;
      d.look.set(0.3, 0.55, 6.1); d.lookT.copy(d.look); d.lookV.set(0, 0, 0); d.lom = 2.6; d.fov = d.fovT = 58;
      S.wiz = { show: false, x: EYE.x, y: 0, z: EYE.z + 0.1, yaw: 0 };
      h.set('rest'); sfx.play('duel.enter'); sfx.hold(sh, 'wind', 'duel.wind', { gain: 0.8, fade: 1.2, life: 90 });
    }
    d.black = 1 - ss(0.3, 0.6, u);
    d.lid = u < 0.55 ? 0 : u < 0.85 ? ss(0.55, 0.85, u) * 0.42 : u < 1.02 ? 0.42 * (1 - ss(0.88, 1.02, u)) : ss(1.05, 1.5, u);          // 眨一下才整個睜開
    if (u > 1.25 && once(d, 'up')) { d.lookT.set(0, 2.9, -18); d.lom = 2.4; h.set('ready'); h.aim.set(0.3, 1.2, -6); }
    if (u > 1.6 && once(d, 'fly')) {
      fly(b, FLYIN.map(function (p) { return v3(p[0], p[1], p[2]); }), { dur: 3.7, clip: 'glide', land: true, face: 0.86, ease: function (x) { return x < 0.9 ? x * 1.04 : 0.936 + 0.064 * (1 - Math.pow(1 - (x - 0.9) / 0.1, 1.6)); }, on: function (x, p) {
        if (x > 0.13 && p <= 0.13) { h.set('guard'); sfx.play('hippo.flyby'); }
        if (x > 0.205 && p <= 0.205) { shake(sh, 0.9); kick(d, 0, -1.6, 0.8, 0.5, 5); D.feathers.burst(A1.set(0.2, 3.2, 5.4), 12, 3); d.st.wind = 1; clip(b, 'fly', 0.25, 1.2); }
        if (x > 0.34 && p <= 0.34) { h.set('ready'); snd('hippo.screech', b.p, { gain: 0.8 }); }
        if (x > 0.55 && p <= 0.55) clip(b, 'glide', 0.35);
        if (x > 0.74 && p <= 0.74) clip(b, 'dive', 0.3);
      }, then: function () { b.rage = 1; d.st.wind = 0.5; } });
    }
    var x = b.path ? b.path.u : b.mode === 'stand' ? 1 : 0;
    if (x > 0.1 && x < 0.2) { d.lookT.set(0.2, 5.2, 2.2); d.lom = 5; }                                                         // 影子蓋過來：抬頭
    else if (x >= 0.2) { d.lookT.copy(b.p); d.lookT.y += 1.9; d.lom = 5.5; }
    d.fovT = x > 0.3 && x < 0.95 ? 47 : 55;
    if (x > 0.36 && once(d, 'aerial')) {                                                                                       // 場外空拍：孤零零的石臺、雲海、牠從鏡頭前掠過
      cut(d, function (k, P, Q) { P.set(lerp(18, 14.5, k), lerp(8.6, 7.2, k), lerp(9.5, 5.5, k)); Q.set(-1.2, 1.6, -0.5).lerp(A1.copy(b.p), 0.42); return -0.03; }, 44, 1.3, true);
    }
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
    if (u > 0.28 && u < 0.8) SG.fx.emit(h.tip.x, h.tip.y, h.tip.z, (rnd() - 0.5) * 0.12, 0.12, 0, 0.5, 0.03, 0.006, 2.2, 1.2, 0.35, SG.fx.S.GLOW, -0.1, 1, 0, 0, 0, 0, 0, 0.1, 1);
    d.orb = 0.35 * ss(0.15, 0.5, u) * (1 - ss(1.05, 1.4, u));
    if (u > 0.82 && once(d, 'b')) { h.set('flick'); sfx.play('duel.cast', { gain: 0.35, pitch: 1.25 }); d.trail = 0.3; }
    if (u > 1.2 && once(d, 'c')) { h.set('ready'); chest(d, h.aim); }
    if (u > 1.4) next(sh, d);
  };

  function tempo(d) { return d.r.last ? 1 : lerp(1, 0.76, clamp(d.ri / Math.max(1, d.plan.rounds.length - 2), 0, 1)); }      // 越打越快；最後一回合回到原速，才有停下來的重量
  function next(sh, d) {
    var r = d.r = d.plan.rounds[++d.ri], b = d.b, H = r.jabs.length ? [1.4, -0.4] : HOME[r.type], x = H[0] * r.s, z = H[1], L = Math.hypot(b.p.x - x, b.p.z - z);
    if (r.jabs.length && L > 1.7) { x = lerp(b.p.x, x, 1.7 / L); z = Math.max(-3.2, lerp(b.p.z, z, 1.7 / L)); L = 1.7; }      // 只是要逼近：從站的地方往斜前方踩兩三步就撲，不必走到定點
    d.orb = 0; d.ck = 0; d.full = 0; d.ji = 0; d.eoT.set(0, 0, 0);
    b.rage = 0.75; b.chg = 0; b.stiff = false; b.look = d.eyeP; b.lookK = 1; b.pin = 0.3; if (d.ri) snd('hippo.snort', b.p, { gain: 0.6 });
    if (L > 3.4) hopBack(sh, b, x, z, L > 6 ? 1.05 : 0.8); else if (L > 0.7 && d.ri) walk(b, x, z); else stand(b);
    go(d, 'stalk');
  }
  /* ---------- 踱步：繞到下一招的位置，眼睛一直盯著玩家 ---------- */
  PH.stalk = function (sh, d, u, dt) {
    var h = SG.duel.hand, b = d.b;
    if (d.drops.length && d.scroll) { d.lookT.copy(d.scroll.group.position); d.lom = 5; } else watch(d, 3.6, 'chest', 0.25);
    d.fovT = 52; d.vig = 0.2; d.st.storm = damp(d.st.storm, 0.3 + 0.35 * d.ri / d.plan.rounds.length, 1, dt); d.st.wind = damp(d.st.wind, 0.4, 1.5, dt);
    if (once(d, 'a') && !d.scroll) h.set('ready');
    if (!d.scroll) { chest(d, h.aim); h.aim.y -= 0.2; }
    var there = b.mode === 'stand' ? !b.turning : b.mode === 'walk' && d.r.jabs.length && Math.hypot(b.to.x - b.p.x, b.to.z - b.p.z) < 0.9;      // 要撲上來的話，走到差不多就動手，不用站定
    if (u > 0.2 && there && !busy(d) && Math.abs(wrap(eyeYaw(b) - b.yaw)) < 0.35) go(d, d.r.jabs.length ? 'jab' : 'tell');
  };
  /* ---------- 近身試探：撲到眼前啄一口或揮一爪，玩家橫杖格開。只有氣勢，沒有輸贏 ---------- */
  PH.jab = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand, kind = r.jabs[d.ji], H = HOME[r.type], RT = 1.12;
    if (!kind) {                                            // 打完：俯衝直接從眼前拔起來，其他的往後躍開
      if (r.type === 'dive') { stand(b); go(d, 'tell'); return; }
      if (once(d, 'back')) { hopBack(sh, b, H[0] * r.s, H[1], 0.8); d.fovT = 53; h.set('ready'); }
      spot(b, 'head', d.lookT); chest(d, A1); d.lookT.lerp(A1, 0.5); d.lom = 6; chest(d, h.aim); h.aim.y -= 0.2;
      if (!b.path) go(d, r.last ? 'stare' : 'tell');
      return;
    }
    var hit0 = at(b, kind, 'strike', 0.3) / RT, end = (kind === 'claw' ? 0.80 : 0.60) / RT, sd;
    if (once(d, 'a')) {
      b.c.hand = d.hs = rnd() < 0.5 ? 1 : -1; again(b, kind, 0.1, RT); b.mode = 'lunge'; b.rage = 1; b.pin = 1; b.lookK = 0.7;
      d.j0 = b.p.clone(); d.j1 = v3(b.p.x * 0.3, 0, JAB[kind]);
      snd('hippo.screech', b.p, { gain: 0.55, pitch: kind === 'peck' ? 1.18 : 1.06 }); snd(kind === 'claw' ? 'hippo.wingbig' : 'hippo.wing', b.p, { gain: 0.8 });
    }
    if (u < hit0) {
      var e = ss(0.03, hit0, u); b.p.lerpVectors(d.j0, d.j1, e * (0.45 + 0.55 * e));
      gait(sh, b, Math.hypot(b.p.x - b.lx, b.p.z - b.lz) * 0.8);
    }
    b.yaw += wrap(eyeYaw(b) - b.yaw) * (1 - Math.exp(-dt * 9));
    chest(d, A1); if (kind === 'claw') { d.lookT.copy(A1); d.lookT.y = Math.min(A1.y, 2.6) + 0.15; } else { spot(b, 'head', d.lookT); d.lookT.lerp(A1, 0.3); } d.lom = 9; d.fovT = 57;
    if (u > hit0 - 0.17 && once(d, 'g')) h.set('guard');
    if (u > hit0 && once(d, 'h')) {
      sd = d.hs; if (kind === 'peck') spot(b, 'beak', A2); else { spot(b, 'clawL', A2); spot(b, 'clawR', A1); if (A1.y > A2.y) A2.copy(A1); }      // 舉著的那一隻
      block(sh, d, A2, sd); b.pin = 0.5; stand(b); b.stiff = true; shove(b, kind === 'peck' ? 1.0 : 0.7, 0.4);
    }
    if (u > hit0 + 0.26 && d.ji === r.jabs.length - 1 && once(d, 'r')) h.set('ready');
    if (u > end) { b.stiff = false; d.ji++; go(d, 'jab'); }
  };
  /* 格擋：火星從杖身與爪喙之間迸出來，手被震開一點，時間頓一下 */
  function block(sh, d, p, sd) {
    var h = SG.duel.hand, fx = SG.fx, i, v; A4.subVectors(p, cam.position); A3.copy(cam.position).addScaledVector(A4, 0.92 / Math.max(0.92, A4.length())).lerp(h.tip, 0.5);      // 畫面上爪喙碰到杖的地方，跟杖尖一樣遠
    for (i = 0; i < 26; i++) {                              // 順著爪喙刮過去的方向噴：細、快、馬上熄
      v = 0.35 + rnd() * rnd() * 1.1; fx.emit(A3.x, A3.y, A3.z, (-sd * (2 + 5 * rnd()) + (rnd() - 0.5) * 3) * v, (rnd() * 4.2 - 0.9) * v, (rnd() - 0.65) * 3 * v, 0.14 + rnd() * 0.32, 0.013 + 0.012 * rnd(), 0.004, 2.3, 1.25, 0.4, fx.S.SPARK, 7, 1.2, 0.03, 0, 0, 0, 0, 0.02, 1);
    }
    SG.duel.feathers.burst(A3, 3, 2.5); d.st.rune = 0.8; h.strain = 0.9;
    sfx.play('duel.push', { gain: 0.8, pitch: 1.12 }); sfx.play('duel.dodge', { gain: 0.8 }); snd('hippo.claw', A3, { gain: 1.2 });
    kick(d, 0.7 * sd, -0.7, 2.3, 0.55 * sd, 5); shake(sh, 0.75); punch(d, 0.045, 0.10, 0.35);
  }
  /* ---------- 最後一回合：對望。風停下來，眼睛特寫，然後才是最後一擊 ---------- */
  PH.stare = function (sh, d, u, dt) {
    var b = d.b, h = SG.duel.hand, s = d.r.s;
    if (once(d, 'a')) {
      stand(b); clip(b, 'stance', 0.3); b.pin = 1; b.rage = 1; b.lookK = 1; h.set('ready'); d.titleT = d.rt; snd('hippo.snort', b.p, { pitch: 0.85, delay: 0.25 }); sfx.play('duel.thunder', { gain: 0.45, delay: 0.1 });
      cut(d, function (q, P, Q) {
        spot(b, s > 0 ? 'eyeR' : 'eyeL', Q); spot(b, 'head', A1); A2.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A3.set(A2.z, 0, -A2.x).multiplyScalar(-s);
        P.copy(A1).addScaledVector(A2, 1.85 - q * 0.38).addScaledVector(A3, 1.30 - 0.16 * q); P.y = A1.y + 0.02 + q * 0.06; Q.addScaledVector(A2, 0.12).addScaledVector(A3, 0.2); return -0.05 * s;
      }, 27, 1.05);
    }
    watch(d, 6, 'chest', 0.4); chest(d, h.aim); d.fovT = 50; d.vig = 0.42; d.st.wind = damp(d.st.wind, 0.05, 5, dt); d.st.storm = damp(d.st.storm, 0.75, 2, dt);
    if (u > 1.0) go(d, 'tell');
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
        var s = r.s, p = b.p; snd('hippo.wingbig', p); thud(sh, p.x, p.z, 0.4);
        fly(b, [p.clone(), v3(p.x + 0.6 * s, 2.0, p.z + 0.4), v3(p.x + 3.0 * s, 4.4, p.z - 2.6), v3(1.6 * s, 5.8, -7.6), v3(-2.2 * s, 6.1, -7.0), v3(-2.6 * s, 5.7, -4.8)],
          { dur: 1.2 * tp, clip: 'fly', mix: 0.2, rate: 1.7, turn: 8, face: 0.55, then: function () { b.mode = 'hover'; } });
      }
      watch(d, 5, 'chest', 0.1);
    } else watch(d, 4, 'chest', ty === 'storm' ? 0.6 : 0.3);
    if (ty === 'storm') { d.st.storm = damp(d.st.storm, 0.95, 2.2, dt); if (rnd() < dt * 9) crackle(b, 0.7); }
    if (ty === 'gust') d.st.wind = damp(d.st.wind, 0.75, 2, dt);
    d.fovT = 51; chest(d, h.aim); d.need = true;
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
  /* 蓄力：杖尖聚光、光點從四周吸過來、手繃緊、視角收窄、腳下的符文亮起 */
  function charging(sh, d, dt, to) {
    var h = SG.duel.hand, fx = SG.fx, k = d.ck = to;
    if (once(d, 'chg')) { h.set('charge'); if (!d.chgSnd) { d.chgSnd = true; sfx.hold(sh, 'chg' + d.ri, 'duel.charge', { gain: 0.5, fade: 0.1, life: 8 }); } }
    var H = d.snd && d.snd['chg' + d.ri]; if (H) H.set({ gain: 0.45 + 0.6 * k, pitch: 0.85 + 0.3 * k });
    h.charge = k; h.strain = 0.2 + 0.5 * k; d.orb = 0.25 + 0.75 * k; d.trem = 0.05 * k; d.st.rune = 0.25 + 0.75 * k;
    d.gat = (d.gat || 0) + dt;
    if (d.gat > 0.05) { d.gat = 0; fx.gather(h.tip.x, h.tip.y, h.tip.z, 0.5 + 0.55 * k, 0.42, GOLD, 3 + Math.round(4 * k), { size: 0.02 + 0.012 * k }); }
    if (rnd() < dt * 26 * k) { var a = rnd() * TAU, q = 0.7 + rnd() * 2.2; fx.emit(EYE.x + Math.sin(a) * q, 0.05, EYE.z - 1.2 + Math.cos(a) * q, 0, 0.8 + rnd() * 1.6, 0, 0.8 + rnd() * 0.6, 0.045, 0.01, GOLD[0], GOLD[1], GOLD[2], fx.S.GLOW, -0.6, 0.4, 0, 0, 0, 0, 0, 0.2, 1); }
  }
  PH.charge = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand, ty = r.type, k, D = SG.duel;
    d.f.chg = true;
    charging(sh, d, dt, Math.min(1, d.ck + dt / (r.last ? 1.25 : CHARGE[ty] * tempo(d)))); k = d.ck; wind(b, ty, k); b.pin = lerp(0.4, 1, k);
    d.fovT = lerp(51, 41, k); d.vig = 0.2 + 0.3 * k;
    if (once(d, 'k0')) { d.k0 = k; d.p0 = b.p.clone(); }
    var x = clamp((k - d.k0) / (1 - d.k0), 0, 1), s = r.s;
    if (ty === 'gust') watch(d, 5, 'chest', 0.2);
    if (ty === 'storm') { watch(d, 5, 'chest', 0.4); if (rnd() < dt * 16) crackle(b, 1); d.st.storm = 1; }
    if (ty === 'gallop') {                                  // 從石臺另一頭衝過來；先插一個貼地的側面跟拍
      if (once(d, 'run')) {
        b.mode = 'run'; b.stiff = false; clip(b, 'gallop', 0.18, 1); snd('hippo.screech', b.p, { gain: 0.6, pitch: 1.05 }); b.look = null; b.lookK = 0;
        d.yaw1 = Math.atan2(EYE.x + 0.3 * s - b.p.x, EYE.z - b.p.z);
        cut(d, function (q, P, Q) { A1.set(Math.sin(d.yaw1), 0, Math.cos(d.yaw1)); A2.set(A1.z, 0, -A1.x); P.copy(b.p).addScaledVector(A1, 4.6 - q * 1.5).addScaledVector(A2, -3.3 * s); P.y = 0.5; Q.copy(b.p).addScaledVector(A1, 1.35); Q.y = 1.85; return 0.05 * s; }, 52, 0.5);
      }
      b.yaw += wrap(d.yaw1 - b.yaw) * (1 - Math.exp(-dt * 7));
      var e = x * x * (0.55 + 0.45 * x), tx = lerp(EYE.x + 0.4 * s, d.p0.x, 0.3), tz = r.win ? 0.1 : 1.5;
      if (d.full) e = 1 + d.full * 0.05;
      if (x > 0.6 && once(d, 'cock')) h.set('cock');
      b.p.set(lerp(d.p0.x, tx, e), 0, lerp(d.p0.z, tz, e)); watch(d, 7, 'chest', 0.1);
      if (x > 0.4) { spot(b, 'head', A5); d.lookT.lerp(A5, 0.5 * ss(0.4, 1, x)); }      // 越近越往上看，頭不要出畫
    }
    if (ty === 'dive') {                                    // 收翅俯衝；蓄滿的那一刻爪子已經在眼前
      if (b.mode === 'hover' || !b.path) {
        if (once(d, 'dv')) { b.mode = 'hover'; d.p0.copy(b.p); d.k0 = Math.min(k, 0.9); clip(b, 'dive', 0.3); snd('hippo.screech', b.p, { pitch: 1.08 }); b.look = d.eyeP;
          cut(d, function (q, P, Q) { A1.subVectors(EYE, b.p).normalize(); A2.set(A1.z, 0, -A1.x).normalize(); P.copy(b.p).addScaledVector(A1, -4.2 + q * 0.8).addScaledVector(A2, 2.9 * s); P.y += 3.3; Q.copy(EYE).addScaledVector(A1, -2.0); Q.y += 0.5; return 0.06 * s; }, 46, 0.5, true);
        }
        x = clamp((k - d.k0) / (1 - d.k0), 0, 1); e = x * x * (0.5 + 0.5 * x); if (d.full) e = 1 + d.full * 0.05;
        if (k > 0.72 && once(d, 'grab')) { h.set('cock'); clip(b, 'strike', 0.12); b.hold = at(b, 'strike', 'grab', 0.2) + 0.03; snd('hippo.wingbig', b.p); }      // 到了眼前：翅膀往後撐開、兩隻爪子往前抓
        A1.set(r.win ? -0.6 : -0.4 * s, 0.85, 1.7); A2.lerpVectors(d.p0, A1, 0.55); A2.y -= 1.6;
        A3.lerpVectors(d.p0, A2, e); A4.lerpVectors(A2, A1, e); b.p.lerpVectors(A3, A4, e); A4.sub(A3).normalize();
        b.yaw += wrap(Math.atan2(A4.x, A4.z) - b.yaw) * (1 - Math.exp(-dt * 8)); b.pitch = damp(b.pitch, lerp(0.55, 0.32, e), 6, dt); b.roll = damp(b.roll, 0.12 * s, 4, dt);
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

  /* ---------- 出手 ---------- */
  function release(sh, d) {
    var h = SG.duel.hand; h.set(d.r.type === 'storm' || d.r.type === 'gust' ? 'hold' : 'cast'); h.charge = 1; h.strain = 0.8;
    sfx.drop(sh, 'chg' + d.ri, 0.08); d.chgSnd = false; d.started = false; d.need = false; d.trem = 0;
    sfx.play('duel.cast'); kick(d, 0, 0.5, 1.7, -0.25, 7); d.st.rune = 1; d.b.pin = 0; d.st.flash = Math.max(d.st.flash, 0.25);
    SG.fx.explode(h.tip.x, h.tip.y, h.tip.z, [GOLD[0] * 0.35, GOLD[1] * 0.35, GOLD[2] * 0.35], 0.28, 0, 0, 0);
  }
  PH.cast = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand, ty = r.type;
    if (once(d, 'a')) { release(sh, d); d.fovT = 52; d.aimP = v3(); if (ty === 'gust') { b.hold = -1; b.rate = 1.35; } }
    watch(d, 7, 'chest', 0.1); chest(d, d.aimP); h.aim.copy(d.aimP); d.orb = 1 - ss(0, 0.3, u);
    if (ty === 'gust') {
      // 風刃迎面掃來，咒流頂住它：對撞點先被壓過來，再推回去（輸的話一路壓到眼前）
      var B0 = Math.max(0.05, (at(b, 'gust', 'beat', 0.85) - at(b, 'gust', 'wind', 0.6)) / 1.35);
      if (u > B0 && once(d, 'g')) { snd('duel.gust', b.p); d.st.wind = 1; shake(sh, 0.4); }
      if (u > B0 && u < B0 + 0.5) gale(d, dt, 1);
      var w = u - 0.12, T = 0.7, k = clamp(w / T, 0, 1), c0 = 0.52, pos = r.win ? c0 - 0.16 * Math.sin(Math.PI * Math.min(1, k * 1.5)) * (k < 0.667 ? 1 : 0) + ss(0.6, 1, k) * 0.45 : c0 - 0.4 * ss(0.25, 1, k);
      d.beam = { mode: 'push', head: clamp(u / 0.12, 0, 1), pos: pos, k: 1, other: 0 }; h.push = r.win ? lerp(-0.4, 1, k) : lerp(0, -1, k); h.strain = 1; d.trem = 0.12 + 0.3 * Math.max(0, 0.5 - pos); d.vig = 0.2 + 0.5 * Math.max(0, 0.55 - pos);
      if (u > 0.12 && once(d, 'cl')) sfx.hold(sh, 'cl' + d.ri, 'duel.clash', { gain: 0.8, fade: 0.05, life: 4 });
      if (k >= 1) { sfx.drop(sh, 'cl' + d.ri, 0.1); d.beam.fade = 0; hit(sh, d, r.win); }
      return;
    }
    var fl = 0.13; d.beam = { mode: 'bolt', head: clamp(u / fl, 0, 1), tail: clamp((u - 0.05) / fl, 0, 0.98), k: 1 };
    if (ty === 'gallop') { b.p.x += Math.sin(b.yaw) * 6.5 * dt * 0.5; b.p.z += Math.cos(b.yaw) * 6.5 * dt * 0.5; }
    if (u >= fl) { d.beam = null; hit(sh, d, r.win); }
  };
  function gale(d, dt, k) {                                 // 迎面而來的風：拉長的氣流、塵土、羽毛（沒有圓環）
    var fx = SG.fx, n = 150 * dt * k, i; n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
    for (i = 0; i < n; i++) {
      var x = d.b.p.x + (rnd() - 0.5) * 7, y = 0.2 + rnd() * 3.6, z = d.b.p.z + 1.5 + rnd() * 2, sp = 17 + rnd() * 9, c = 0.10 + rnd() * 0.12;
      fx.emit(x, y, z, (EYE.x - x) * 0.7 + (rnd() - 0.5) * 3, (rnd() - 0.4) * 1.2, sp, 0.4 + rnd() * 0.25, 0.10, 0.18, c * 0.8, c, c * 1.3, fx.S.SPARK, 0, 0.3, 0.05, 0, 0, 0, 0, 0.2, 1);
      if (rnd() < 0.3) fx.emit(x, 0.15, z, (rnd() - 0.5) * 3, 0.4 + rnd(), sp * 0.6, 0.7 + rnd() * 0.4, 0.5, 1.9, 0.15, 0.15, 0.16, fx.S.SMOKE, 0, 0.8, 0, 0.16, 0, undefined, rnd() - 0.5, 0.25, 1.4);
    }
    if (rnd() < dt * 14) SG.duel.feathers.burst(A5.set(d.b.p.x + (rnd() - 0.5) * 4, 2 + rnd() * 1.5, d.b.p.z + 1), 1, A4.set((rnd() - 0.5) * 2, 0.5, 9));
  }
  /* 對轟拉鋸：兩道咒流在中間頂住，對撞點來回；最後一刻才分出勝負。表 = [進度, 對撞點]，0 = 玩家眼前、1 = 牠的喙。
   * 最後一回合三波：牠壓過來 → 玩家頂回去（側面大景）→ 牠再壓到眼前（眼睛特寫）→ 一口氣推到底 */
  var TUG = { win: [[0, 0.5], [0.34, 0.23], [0.58, 0.24], [1, 0.97]], lose: [[0, 0.5], [0.3, 0.27], [0.58, 0.44], [1, 0.03]], last: [[0, 0.5], [0.17, 0.25], [0.40, 0.62], [0.47, 0.62], [0.69, 0.12], [0.79, 0.12], [1, 0.97]] };
  function tug(t, k) { var i = 1; while (i < t.length - 1 && k > t[i][0]) i++; return lerp(t[i - 1][1], t[i][1], ss(t[i - 1][0], t[i][0], k)); }
  PH.struggle = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand, T = r.last ? 3.1 : 1.45, k = clamp(u / T, 0, 1), k1 = r.last ? 0.79 : 0.6;
    if (once(d, 'a')) { release(sh, d); b.hold = -1; b.rate = 2.0; b.c.t = Math.max(b.c.t, at(b, 'storm', 'fire', 1.3) - 0.12); snd('hippo.screech', b.p, { gain: 0.8 }); d.st.flash = 1; sfx.play('duel.thunder', { delay: 0.05 }); d.fovT = 50; d.grip = 0; d.need = r.last; }
    if (u > 0.1 && once(d, 'cl')) { sfx.hold(sh, 'cl' + d.ri, 'duel.clash', { gain: 1, fade: 0.05, life: 6 }); }
    d.grip = damp(d.grip, SG.game.firing ? 1 : 0, 9, d.real);
    var pos = clamp(tug(TUG[r.last ? 'last' : r.win ? 'win' : 'lose'], k) + (0.022 * Math.sin(u * 23) + 0.015 * Math.sin(u * 37)) * (1 - ss(k1, 1, k)) + 0.03 * d.grip * (1 - ss(0.5, 0.95, k)), 0.03, 0.97), low = Math.max(0, 0.5 - pos) * 2;
    d.pos = pos; h.push = clamp((pos - 0.5) * 2.2, -1, 1); h.strain = 1; h.charge = 1; b.pin = 0.6 + 0.4 * low;
    d.trem = 0.18 + 0.42 * low; d.eoT.z = 0.55 * low; d.eoT.y = -0.16 * low; d.rollT = 0.02 * Math.sin(u * 5) - 0.05 * low * r.s; d.vig = 0.2 + 0.4 * low; d.fovT = 50 + 7 * low;
    watch(d, 5, 'chest', 0.3); spot(b, 'beak', h.aim); d.orb = 0.7 + 0.3 * d.grip;
    d.beam = { mode: 'push', head: clamp(u / 0.12, 0, 1), pos: pos, k: 1, other: 1, w: 1 + 0.4 * d.grip };
    if (r.win && k > k1 + 0.02 && once(d, 'push')) { sfx.play('duel.push'); d.fk += 5; kick(d, 0, 0.2, -1.6, 0.2 * r.s, 0); d.st.rune = 1; d.need = false; }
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
    }
    if (!d.f.surge || !d.cut) if (rnd() < dt * 14) crackle(b, 1);      // 眼睛特寫時電弧會橫過整個畫面，先不放
    if (rnd() < dt * 1.6) d.st.flash = 0.8;
    if (k >= 1) { sfx.drop(sh, 'cl' + d.ri, 0.1); d.eoT.set(0, 0, 0); d.rollT = 0; d.beam.fade = 0; hit(sh, d, r.win); }
  };

  /* ---------- 分出勝負 ---------- */
  function hit(sh, d, win) {
    var b = d.b, r = d.r, D = SG.duel, h = D.hand, fx = SG.fx, L = SG.env.hitLight, s = r.s;
    d.trem = 0; d.orb = 0; h.strain = 0.2; h.push = 0; d.st.wind = 0.6; b.chg = 0; b.hold = -1; b.pin = 0; d.started = false; d.need = false;
    if (d.beam) { if (win) d.beam.fade = 0; else d.beam = null; }      // 被壓回來的那一下手會彈開，咒流直接斷掉
    if (!win) {                                             // 平手：被震退；牠從旁邊擦過去
      sfx.play('duel.lose'); h.set('hurt'); d.lost = true; d.st.rune = 0.2; d.vig = 0.75; punch(d, 0.05, 0.16, 0.3); then(b, r.type === 'gust' || r.type === 'storm' ? [['screech', 0.2, 1.4], ['stance', 0.3]] : [['stance', 0.4]]);
      if (r.type === 'gust') { kick(d, 1.0 * s, -0.8, 3.6, 0.9 * s, 6); shake(sh, 1.1); d.eoT.z = 0.7; D.feathers.burst(A1.set(0, 1.8, 5.6), 10, A2.set(0, 0.5, 5)); fx.nova(0.2, 1.5, 6.0, 0.9, [0.3, 0.45, 0.8], { puff: false }); }
      else if (r.type === 'storm') { kick(d, 0.5 * s, -0.7, 4.4, -0.9 * s, 8); shake(sh, 1.4); d.eoT.z = 0.8; d.st.flash = 0.7; fx.nova(0.15, 1.5, 6.1, 0.7, STORM, { puff: false }); S.flash(0.5, 0.7, 1.0, 0.10); }
      else {                                                // 閃身：蹲低、往旁邊跨一步，爪子從耳邊掃過
        kick(d, 3.8 * s, -3.4, 0.6, 1.5 * s, 7); d.eoT.set(0.9 * s, -0.55, 0); shake(sh, 1.0); snd('hippo.flyby', A1.set(-s, 2, 6)); sfx.play('duel.dodge'); D.feathers.burst(A1.set(-0.6 * s, 2, 6), 8, A2.set(-s, 0.5, 4));
        fx.burst(-0.5 * s, 1.9, 6.2, 18, 2, 7, 0.4, 0.04, [0.8, 1.2, 2.2], 5, 0.03, 0.5);
        clip(b, r.type === 'dive' ? 'fly' : 'leap', 0.2, 1.4); var p = b.p, H = HOME.dive;
        fly(b, [p.clone(), v3(-1.7 * s, Math.max(0.9, p.y * 0.8), 7.6), v3(-3.6 * s, 3.4, 13.5), v3(-9.5 * s, 5.6, 11.5), v3(-11 * s, 5.4, 2.5), v3(-6.5 * s, 3.6, -5), v3(0.6 * s, 0, H[1])],
          { dur: 1.9, land: true, face: 0.84, turn: 8, ease: function (x) { return 0.5 * x + 0.5 * (1 - (1 - x) * (1 - x)); }, on: function (x, q) { if (x > 0.12 && q <= 0.12) clip(b, 'fly', 0.3, 1.25); if (x > 0.5 && q <= 0.5) clip(b, 'glide', 0.35); } });
      }
      go(d, 'out'); return;
    }
    // ---- 打中了 ----
    chest(d, A1);
    fx.nova(A1.x, A1.y, A1.z, 1.7, [GOLD[0] * 0.6, GOLD[1] * 0.6, GOLD[2] * 0.6], { n: 0.8, up: 1 }); fx.explode(A1.x, A1.y, A1.z, [0.5, 0.25, 0.07], 1.0, 0, 0, -1);
    L.position.set(A1.x, A1.y + 0.4, A1.z + 1.6); L.color.setRGB(1.0, 0.62, 0.22); fx.hitFlash(0.7);
    D.feathers.burst(A1, 14, 4); shake(sh, 0.85); d.st.flash = Math.max(d.st.flash, 0.4); d.st.rune = 1;
    sfx.play('duel.win'); snd('hippo.hurt', A1); snd('hippo.jingle', A1, { delay: 0.08 });
    d.won++; b.hurt = 0.9 * d.won / d.wins; b.rage = 0.2; b.look = d.eyeP; b.lookK = 0.4; punch(d, 0.075, 0.18, 0.26); d.sh.m.hitT = 0.2; kick(d, 0, 0.1, -1.1, 0.3 * s, -7);
    var hard = d.won / d.wins, heavy = hard > 0.67 ? 1 : 0, light = hard < 0.34 && !r.last;      // 前期抖一下就瞪回來，中期踉蹌，後期站都站不穩
    if (light) { b.rage = 1; b.pin = 0.7; b.lookK = 1; }
    h.set('ready');
    if (r.type === 'dive') {                                // 半空中被打翻：往後摔、勉強撐住落地
      again(b, 'hit', 0.06); var q = b.p, hx = HOME.dive[0] * s * 0.6;
      fly(b, [q.clone(), v3(lerp(q.x, hx, 0.4), q.y + 1.5, q.z - 2.2), v3(hx, 0, -2.0)], { dur: 0.85, land: true, face: 0.01, turn: 3, then: function () { if (light) return; again(b, 'stagger', 0.12, 1.15); then(b, [['stance', 0.3]]); shove(b, 0.8 + 0.5 * heavy, 0.8); } });
    } else if (r.type === 'gallop') {                       // 衝到一半被打斷：前腳撐住，側著身子滑過來煞住
      b.mode = 'skid'; clip(b, 'skid', 0.08); then(b, light ? [['stance', 0.25]] : [['stagger', 0.2, 1.15], ['stance', 0.3]]);
      b.push = { d: -0.8, t: 0, dur: 0.8, x: Math.sin(b.yaw + 0.5 * s), z: Math.cos(b.yaw + 0.5 * s) }; d.skid = { y0: b.yaw, y1: b.yaw + 0.95 * s, t: 0 }; snd('hippo.scrape', b.p, { gain: 1.3 });
    } else { stand(b); again(b, 'hit', 0.05); then(b, light ? [['stance', 0.25]] : [['stagger', 0.12, 1.15], ['stance', 0.3]]); shove(b, 0.8 + 0.6 * heavy, 0.45); }
    go(d, r.last ? 'finale' : 'out');
  }

  /* ---------- 結果：掉錢或卷軸；牠站穩了就繼續走位，不讓場面停下來 ---------- */
  PH.out = function (sh, d, u, dt) {
    var b = d.b, r = d.r, h = SG.duel.hand;
    d.fovT = 53; d.vig = 0.2;
    if (d.lost) {
      if (u > 0.55 && once(d, 'h')) { h.set('ready'); d.eoT.set(0, 0, 0); d.st.wind = 0.45; }
      if (b.path) { b.path.c.getPointAt(Math.min(1, (b.path.o.ease ? b.path.o.ease(b.path.u) : b.path.u) + 0.07), A2); A1.copy(b.p).lerp(A2, 0.8);      // 看牠前面一點，轉身時才追得上
        A1.y = Math.min(b.p.y + 1.6, EYE.y + 0.78 * Math.max(2.5, Math.hypot(b.p.x - EYE.x, b.p.z - EYE.z))); if (u > 0.25) { d.lookT.copy(A1); d.lom = 5.6; } else d.lom = 9; } else watch(d, 4, 'chest', 0.2);
      chest(d, h.aim);
      if (u > 0.4) d.vig = 0.25;
      if (u > 0.85 && !b.path) { d.lost = false; next(sh, d); }
      return;
    }
    if (d.skid) { d.skid.t += dt; b.yaw = lerp(d.skid.y0, d.skid.y1, ss(0, 0.65, d.skid.t)); if (d.skid.t > 0.8) { d.skid = null; stand(b); b.stiff = true; } }
    if (u > 0.1 && once(d, 'drop')) drop(sh, r);
    if (d.scroll) { d.lookT.copy(d.scroll.group.position); d.lookT.y -= 0.08; d.lom = u < 0.7 ? 6 : 5; d.fovT = 48; }
    else { chest(d, d.lookT); d.lookT.y = Math.max(1.1, d.lookT.y - 0.7); d.lom = 4; }
    if (!d.scroll) { chest(d, h.aim); h.aim.y -= 0.3; }
    var ct = b.c.t, cn = b.c.clip, ok = !d.skid && !b.path && (cn === 'stance' || (cn === 'stagger' && ct > 0.7) || (cn === 'hit' && ct > 0.5) || (cn === 'skid' && ct > 0.95 && d.won / d.wins < 0.67) || (cn === 'land' && ct > 0.6));      // 站穩了就接著走位
    if (u > (r.drop.kind === 'coin' ? 0.95 : 1.05) * lerp(1.1, 0.95, d.ri / d.plan.rounds.length) && ok) next(sh, d);
  };

  /* ---------- 最後一擊：袋子炸開，財寶如雨 ---------- */
  PH.finale = function (sh, d, u, dt) {
    var b = d.b, D = SG.duel, h = D.hand, r = d.r, s = r.s;
    if (once(d, 'a')) {
      punch(d, 0.10, 0.75, 0.2); d.st.flash = 0.5; sfx.play('duel.thunder'); S.flash(1.0, 0.85, 0.55, 0.05);
      cut(d, function (k, P, Q) { A1.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); A2.set(A1.z, 0, -A1.x); P.copy(b.p).addScaledVector(A1, 5.0).addScaledVector(A2, (3.6 + k * 1.6) * s); P.y = 0.9 + k * 0.4; Q.copy(b.p).addScaledVector(A1, 0.5); Q.y = 2.55; return -0.05 * s; }, 50, 1.7);
      b.hurt = 1; b.rage = 0; h.set('lower');
    }
    if (u > 0.03 && once(d, 'drop')) { drop(sh, r); sfx.play('duel.gems', { delay: 0.15 }); }
    if (u > 0.1 && u < 1.6 && rnd() < dt * 26) { spot(b, rnd() < 0.5 ? 'bagL' : 'bagR', A1); SG.fx.emit(A1.x, A1.y, A1.z, (rnd() - 0.5) * 3, 3 + rnd() * 4, (rnd() - 0.5) * 3 + 1, 0.9 + rnd() * 0.6, 0.16, 0.02, 2.2, 1.35, 0.4, SG.fx.S.STAR, 6, 0.6, 0, 0, 0, rnd() * 1.5, 3, 0.05, 1.2); }
    d.st.storm = damp(d.st.storm, 0, 1.2, dt); d.st.wind = damp(d.st.wind, 0.25, 1.2, dt); d.st.rune = damp(d.st.rune, 0.3, 1, dt);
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
    d.white = ss(off + 3.0, off + 3.55, u);
    if (u > off + 3.6) go(d, 'back');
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
    d.white = 1 - ss(0.02, 0.5, u);
    if (u > 0.55 && once(d, 'c')) {
      if (m.hw[0]) { m.hw[0][0] = d.f0.x; m.hw[0][1] = 2.5; m.hw[0][2] = d.f0.z; } m.x = d.f0.x; m.y = 0; m.z = d.f0.z;
      K.finish(sh); K.sumUp(sh);
    }
    if (u > 0.9) d.done = true;
  };

  /* ======================== 每幀最後（鏡頭定案之後）：手、咒流、杖尖的光 ======================== */
  function late(sh, dt) {
    var d = sh.data, D = SG.duel, h = D.hand, b = d.b, E = SG.env;
    if (!d.inside) return;
    h.show(d.fp !== false);
    h.update(d.real, cam, d.st.wind);
    // 杖尖的光（蓄力時照亮手與腳下的石地）
    var tip = h.tip, ob = d.fp ? d.orb : 0;
    flare(0, tip, 0.08 + 0.17 * ob, ob > 0.02 ? 0.28 + 0.27 * ob : 0, GOLD, null, null, 0.55);
    E.spellHold = true; E.spellLight.distance = 7; E.spellLight.position.copy(tip); E.spellLight.position.z -= 0.25; E.spellLight.color.setRGB(1.0, 0.6, 0.24); E.spellLight.intensity = (0.4 + 2.4 * ob) * clamp(tip.distanceTo(chest(d, A5)) / 3.2, 0.25, 1);      // 牠撲到眼前時，杖尖的光不要把胸甲打爆
    // 行禮甩杖的光跡：一道沿著杖尖走過的弧、尾端追上來收掉（取最近 0.13 秒的三點畫一段曲線）
    d.tips = d.tips || []; d.tips.unshift(tip.x, tip.y, tip.z); d.tips.length = Math.min(d.tips.length, 24);
    if (d.trail > 0) {
      d.trail -= d.real; var tp = d.tips, n3 = tp.length / 3, q1 = Math.min(n3 - 1, Math.round(0.13 / Math.max(d.real, 0.004))), q0 = q1 >> 1;
      A1.fromArray(tp, q1 * 3); A2.fromArray(tp, q0 * 3);
      stream(0, A1, tip, 0, { k: 0.75 * ss(0, 0.12, d.trail), w0: 0.004, w1: 0.075, wob: 0 });
      streams[0].material.uniforms.uC.value.copy(A2).multiplyScalar(2).addScaledVector(A1, -0.5).addScaledVector(tip, -0.5);
      if (rnd() < 0.5) SG.fx.emit(tip.x, tip.y, tip.z, (rnd() - 0.5) * 0.3, -0.1 - rnd() * 0.3, -0.2, 0.4 + rnd() * 0.4, 0.008, 0.002, 2.2, 1.2, 0.35, SG.fx.S.GLOW, 0.6, 1, 0, 0, 0, 0, 0, 0.02, 1.2);
    }
    d.tip0.copy(tip);
    // 牠蓄雷：喙尖一團光
    spot(b, 'beak', A4);
    var cg = b.c.charge; A4.addScaledVector(A5.subVectors(cam.position, A4).normalize(), 0.12); flare(2, A4, 0.35 + 0.5 * cg, cg > 0.05 ? 0.6 * cg : 0, STORM, null, null, 0.8);
    // 咒流
    var B = d.beam;
    if (!B) { if (!(d.trail > 0)) streams[0].visible = false; streams[1].visible = false; flare(1, A1, 0, 0, GOLD); return; }
    if (d.cut) A5.set(0.35, 1.45, 6.7); else A5.copy(tip);  // 切到外面的鏡頭：從巫師的位置射出來
    if (B.fade !== undefined) { B.k = 1 - B.fade / 0.16; B.fade += dt; if (B.k <= 0) { d.beam = null; return; } }
    if (B.mode === 'tether') { stream(0, A5, B.p, 0.18, { k: B.k, w0: 0.03, w1: 0.16, head: B.head, wob: 0.06 }); streams[1].visible = false; flare(1, A1, 0, 0, GOLD); return; }
    if (B.mode === 'bolt') { stream(0, A5, d.aimP, 0.12, { k: 1.1, w0: 0.05, w1: 0.55, tail: B.tail, head: B.head, wob: 0.03 }); return; }
    if (B.other) spot(b, 'beak', A3); else chest(d, A3);
    var wp = d.cut ? B.pos : Math.pow(B.pos, 2.1);           // 透視：世界座標的一半在畫面上幾乎貼著牠，所以往杖尖這邊拉
    A2.lerpVectors(A5, A3, wp); A2.y += 0.05 * Math.sin(d.rt * 7) * (1 - B.pos);
    var kw = clamp(A5.distanceTo(A2) / 5, 0.1, 1), kc = clamp(cam.position.distanceTo(A2) / 6, 0.2, 1);      // 咒流短的時候跟著變窄，不然帶子會自己疊在一起，出現一片扇形細紋
    stream(0, A5, A2, 0.05 * kw, { k: 1.05 * B.k, w0: 0.03 + 0.015 * kw, w1: 0.62 * kw * (B.w || 1), head: B.head, wob: 0.045 * kw });
    if (B.other) stream(1, A3, A2, 0.12, { k: 1.0 * B.k, w0: 0.22, w1: 0.95 * kc, head: clamp(B.head * 1.3, 0, 1), wob: 0.07 * kc }); else streams[1].visible = false;
    if (B.head >= 1) {
      cam.project2(A5.x, A5.y, A5.z, PR); var px = PR[0], py = PR[1]; cam.project2(A3.x, A3.y, A3.z, PR); px = PR[0] - px; py = -(PR[1] - py); var L = Math.hypot(px, py) || 1;
      DIR.set(px / L, py / L);
      var gz = B.other ? 1 : 0.6, sz = (1.15 + 0.17 * Math.sin(d.rt * 31)) * gz * clamp(cam.position.distanceTo(A2) / 7.5, 0.16, 1);
      flare(1, A2, sz, 0.66 * B.k, GOLD, B.other ? STORM : [0.35, 0.5, 0.75], DIR, 1);
      E.hitLight.position.copy(A2); E.hitLight.color.setRGB(0.9, 0.85, 1.0); SG.fx.hitFlash(0.5 * B.k * gz);
      if (rnd() < dt * 90) SG.fx.burst(A2.x, A2.y, A2.z, 2, 2, 8, 0.35, 0.05, rnd() < 0.5 ? GOLD : B.other ? STORM : [0.6, 0.8, 1.2], 4, 0.035, 0.6);
      if (B.other && wp > 0.12 && rnd() < dt * 10) SG.fx.arc({ a: A2.clone(), b: v3(A2.x + (rnd() - 0.5) * 4, 0.03, A2.z + (rnd() - 0.5) * 3), color: STORM, width: 0.05, life: 0.14, bright: 0.8, branch: 2 });
    } else flare(1, A2, 0, 0, GOLD);
  }
  var DIR = new THREE.Vector2(1, 0);

  /* ======================== 2D：眼皮、翅膀掃過、計分板、蓄力條 ======================== */
  function lids(g, k) {                                     // k = 睜開多少：上下兩片有弧度的眼皮，邊緣是柔的
    if (k >= 1) return;
    var e = k * k * (3 - 2 * k), y0 = lerp(362, -150, e), y1 = lerp(358, 870, e), bow = 60 + 110 * e, i;
    for (i = 0; i < 4; i++) {
      var o = i * 13; g.fillStyle = 'rgba(4,3,4,' + (i === 3 ? 1 : 0.34) + ')';
      g.beginPath(); g.moveTo(-10, -10); g.lineTo(1290, -10); g.lineTo(1290, y0 + 24 - o + bow * 0.2); g.quadraticCurveTo(640, y0 - o - bow, -10, y0 + 24 - o + bow * 0.2); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-10, 730); g.lineTo(1290, 730); g.lineTo(1290, y1 - 24 + o - bow * 0.2); g.quadraticCurveTo(640, y1 + o + bow, -10, y1 - 24 + o - bow * 0.2); g.closePath(); g.fill();
    }
  }
  /* 一根飛羽（畫一次存著重複用）：羽軸略彎、前緣窄後緣寬、羽枝斜斜地往尖端長，邊上有幾道裂口 */
  var quill = null;
  function feather() {
    if (quill) return quill;
    var c = quill = document.createElement('canvas'), W = 1100, H = 230, g, i, k, x, y, up, dn, seed = 5; c.width = W; c.height = H; g = c.getContext('2d');
    function R() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    function mid(u) { return 118 - 26 * Math.sin(u * 2.6) + 10 * u; }
    function wid(u, s) { var t = Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * Math.min(1, (1 - u) * 1.02 + 0.0))), 0.55) * (u > 0.93 ? Math.sqrt(Math.max(0, (1 - u) / 0.07)) : 1); return (s ? 78 : 42) * t; }
    g.beginPath();
    for (i = 0; i <= 60; i++) { k = i / 60; g[i ? 'lineTo' : 'moveTo'](k * W, mid(k) - wid(k, 0)); }
    for (i = 60; i >= 0; i--) { k = i / 60; g.lineTo(k * W, mid(k) + wid(k, 1) + (i % 9 === 4 ? -14 * k : 0)); }
    g.closePath();
    var gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#090a0d'); gr.addColorStop(0.45, '#20242d'); gr.addColorStop(0.8, '#14161c'); gr.addColorStop(1, '#0a0b0e');
    g.fillStyle = gr; g.fill(); g.save(); g.clip();
    var sh = g.createLinearGradient(0, 40, 0, 210); sh.addColorStop(0, 'rgba(150,165,190,0.20)'); sh.addColorStop(0.35, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.55)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
    for (i = 0; i < 520; i++) {                             // 羽枝
      k = R(); x = k * W; y = mid(k); up = R() < 0.4; dn = up ? -1 : 1;
      g.strokeStyle = R() < 0.5 ? 'rgba(140,152,176,' + (0.05 + 0.10 * R()).toFixed(3) + ')' : 'rgba(0,0,0,' + (0.10 + 0.22 * R()).toFixed(3) + ')'; g.lineWidth = 1 + R() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 34, y + dn * 26, x + 96, y + dn * 92); g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(120,128,146,0.75)'; g.lineWidth = 5; g.beginPath(); for (i = 0; i <= 40; i++) { k = i / 40 * 0.97; g[i ? 'lineTo' : 'moveTo'](k * W, mid(k)); } g.stroke();
    g.strokeStyle = 'rgba(12,13,16,0.8)'; g.lineWidth = 2; g.beginPath(); for (i = 0; i <= 40; i++) { k = i / 40 * 0.97; g[i ? 'lineTo' : 'moveTo'](k * W, mid(k) + 3); } g.stroke();
    return c;
  }
  function wingWipe(g, p, s) {                              // 整片翅膀掃過畫面：一排飛羽在前面張開，後面拖著黑
    if (p <= 0) return;
    var x = lerp(-900, 1500, p * (0.7 + 0.3 * p)), im = feather(), i, L = 1000, n = 10;
    g.save(); if (s < 0) { g.translate(1280, 0); g.scale(-1, 1); }
    var gr = g.createLinearGradient(x - 60, 0, x + 260, 0); gr.addColorStop(0, 'rgba(5,6,8,1)'); gr.addColorStop(1, 'rgba(5,6,8,0)');
    g.fillStyle = gr; g.fillRect(-2600, -10, x + 2860, 740);
    for (i = n - 1; i >= 0; i--) {                         // 上緣的蓋住下緣的，角度像手指張開
      var k = i / (n - 1), a = lerp(-0.42, 0.30, k) + 0.10 * Math.sin(p * 4 + k * 2.0), y = lerp(150, 640, k);
      g.save(); g.translate(x - 260 + 90 * Math.sin(k * 3.1), y); g.rotate(a); g.drawImage(im, 0, -118 * 1.15, L * (1.05 - 0.22 * Math.abs(k - 0.4)), 230 * 1.15); g.restore();
    }
    g.restore();
  }
  function label(g, text, x, y, size, color) {
    g.font = '800 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = size * 0.24; g.strokeStyle = 'rgba(16,7,4,0.92)'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
  }
  function num(g, text, x, y, s, maxW) {
    var w = SG.bmf ? SG.bmf.width(text, 'win') * s : 0; if (maxW && w > maxW) s *= maxW / w;
    K.hudText(g, text, x, y, s);
  }
  function board(g, d) {
    var a = d.bk; if (a <= 0.01) return;
    var m = d.merge, e = m * m * (3 - 2 * m), cx = 640, cy = lerp(800, 652, a < 0.8 ? ss(0, 0.8, a) * 0.88 : lerp(0.88, 1, ss(0.8, 1, a))), sc = 1;
    if (m > 0) { cy = lerp(cy, 560, e); sc = lerp(1, 1.12, e); }
    var bg = SG.uiImg('banner_bg');
    g.save(); g.translate(cx, cy); g.scale(sc, sc);
    if (bg.ok) g.drawImage(bg, -375, -56, 750, 112); else { g.fillStyle = 'rgba(46,20,22,0.9)'; g.fillRect(-330, -52, 660, 104); }
    // 回合：小菱形，贏 = 金、平手 = 暗、進行中 = 呼吸
    var n = d.plan.rounds.length, i;
    for (i = 0; i < n && m <= 0; i++) {
      var x = (i - (n - 1) / 2) * 27, cur = i === d.ri, past = i < d.ri || (cur && !LIVE[d.ph]), w = d.plan.rounds[i].win;
      var r = cur ? 8.5 + Math.sin(d.rt * 6) : 6.5;
      g.save(); g.translate(x, -66); g.rotate(Math.PI / 4);
      g.fillStyle = past ? (w ? '#ffc846' : '#5a5560') : cur ? '#fff0c0' : 'rgba(20,12,10,0.75)'; g.strokeStyle = past && w ? '#fff2b8' : '#b08a48'; g.lineWidth = 1.6;
      g.fillRect(-r / 1.4, -r / 1.4, r * 1.43, r * 1.43); g.strokeRect(-r / 1.4, -r / 1.4, r * 1.43, r * 1.43); g.restore();
    }
    if (m < 1) {
      var q = 1 - ss(0.75, 1, m), xs = lerp(-140, -10, e), xm = lerp(205, 10, e), b1 = 1 + 0.4 * Math.max(0, 1 - (d.rt - d.scoreT) / 0.28), b2 = 1 + 0.7 * Math.max(0, 1 - (d.rt - d.multT) / 0.35);
      g.globalAlpha = q;
      label(g, '分數', xs, -31, 19, '#ffe2a6'); label(g, '乘倍', xm, -31, 19, '#ffe2a6');
      num(g, K.fmtCoin(d.sShow), xs, 11, 0.6 * b1, 330); num(g, 'X' + d.mult, xm, 11, 0.66 * b2, 150);
      g.globalAlpha = q * (1 - e); label(g, '×', 78, 9, 34, '#ffd257'); g.globalAlpha = 1;
    } else {
      var pk = K.popK((d.rt - d.sumT) / 0.3);
      label(g, '總贏分', 0, -31, 19, '#ffe2a6'); num(g, K.fmtCoin(d.plan.total), 0, 12, 0.78 * pk, 560);
    }
    g.restore();
  }
  function meter(g, d) {                                    // 蓄力條
    d.mk = damp(d.mk, d.need && d.fp !== false ? 1 : 0, 10, d.hudDt); if (d.mk < 0.02) return;
    var a = d.mk, x = 640, y = 548, w = 300, h = 15, tugging = d.ph === 'struggle', k = tugging ? d.pos : d.ck, full = !tugging && k >= 1, pill = SG.uiImg('plate_pill');
    g.save(); g.globalAlpha = a;
    if (pill.ok) g.drawImage(pill, x - w / 2 - 14, y - h / 2 - 8, w + 28, h + 16);
    g.beginPath(); rr(g, x - w / 2, y - h / 2, w, h, h / 2); g.fillStyle = 'rgba(8,6,10,0.85)'; g.fill();
    if (k > 0.01) {
      g.save(); g.beginPath(); rr(g, x - w / 2, y - h / 2, w, h, h / 2); g.clip();
      var gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); gr.addColorStop(0, '#7a3a10'); gr.addColorStop(0.6, '#e8952a'); gr.addColorStop(1, '#fff0b4');
      g.fillStyle = gr; g.fillRect(x - w / 2, y - h / 2, w * k, h);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x - w / 2, y - h / 2, w * k, h * 0.4); g.restore();
    }
    g.globalAlpha = a * (full ? 1 : 0.75 + 0.25 * Math.sin(d.rt * 7));
    if (tugging) label(g, '頂住！', x, y - 34, 32 + 3 * Math.sin(d.rt * 16), '#fff3c4'); else if (full) label(g, '放開！', x, y - 34, 32, '#fff3c4'); else if (!d.started || k < 0.3) label(g, SG.game.auto ? '自動蓄力' : '按住蓄力', x, y - 33, 25, '#ffe6b0');
    g.restore();
  }
  function rr(g, x, y, w, h, r) { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function hud(sh, g) {
    var d = sh.data, i;
    if (d.inside) {
      // 掉在地上的錢：金額從財寶堆裡浮起來
      d.drops.forEach(function (q) {
        if (!q.pop) return;
        A1.copy(q.p); A1.y += 0.75; if (!toScreen(A1)) return;
        var u = q.t - (q.last ? 1.15 : 0.55); num(g, '+' + K.fmtCoin(q.r.amt), clamp(PR[0], 260, 1020), clamp(PR[1], 150, 520), (q.last ? 1.5 : 1.1) * 0.62 * K.popK(u / 0.28));
      });
      board(g, d); meter(g, d);
      var tt = d.rt - d.titleT;                             // 對望時的字：淡入、慢慢放大、淡出
      if (tt > 0.12 && tt < 1.25) { g.globalAlpha = ss(0.12, 0.35, tt) * (1 - ss(0.95, 1.25, tt)); label(g, '最後一擊', 640, 170, 54 + 7 * tt, '#ffe6b0'); g.globalAlpha = 1; }
      for (i = 0; i < d.flies.length; i++) {
        var f = d.flies[i], k = clamp((f.t - 0.22) / 0.56, 0, 1), e = k * k * (1.6 - 0.6 * k), tx = f.mul ? 845 : 500, ty = 660;
        g.globalAlpha = 1 - 0.25 * k; num(g, f.text, lerp(f.x, tx, e) + Math.sin(Math.PI * e) * (f.mul ? 60 : -60), lerp(f.y, ty, e), lerp(0.62 * f.s * (1 + 0.15 * Math.max(0, 1 - f.t / 0.15)), 0.5, e)); g.globalAlpha = 1;
      }
    }
    wingWipe(g, d.swipe, d.side);
    if (d.inside || d.black > 0) lids(g, d.lid);
    if (d.black > 0.003) { g.fillStyle = 'rgba(3,3,4,' + Math.min(1, d.black).toFixed(3) + ')'; g.fillRect(0, 0, 1280, 720); }
    if (d.white > 0.003) { g.fillStyle = 'rgba(255,240,212,' + (0.94 * d.white).toFixed(3) + ')'; g.fillRect(0, 0, 1280, 720); }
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
      d.rt = 0; d.real = 0; d.hudDt = 0; d.slow = d.slowT = 0; d.slowK = 1; d.stop = 0; d.sh = sh; d.grip = 0; d.pos = 0.5; d.ji = 0; d.titleT = -9; d.shk = 0.5; d.trem = 0; d.orb = 0; d.ck = 0; d.full = 0; d.tip0 = v3(); d.trail = 0;
      d.black = d.white = d.swipe = 0; d.lid = 1; d.vig = 0; d.vig0 = SG.gfx.mComp.uniforms.uVignette.value; d.vigS = 0;
      d.eo = v3(); d.ev = v3(); d.eoT = v3(); d.roll = d.rv = d.rollT = 0; d.fk = 0; d.fov = d.fovT = 44; d.look = v3(); d.lookV = v3(); d.lookT = v3(); d.lom = 4;
      d.st = { wind: 0.4, storm: 0.3, flash: 0, rune: 0.2, runeCol: [GOLD[0] * 0.5, GOLD[1] * 0.5, GOLD[2] * 0.5] };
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
      sh.draw = function (g) { d.hudDt = 1 / 60; hud(sh, g); };
      G.pick = function () { return true; };                // 指標都歸這場表演：按住 = 蓄力（G.firing）
      document.body.classList.add('duel');
      K.hideOthers(sh);
      S.flash(1.0, 0.9, 0.7, 0.25); sfx.duck(-8, 3);
    },
    cleanup: function (sh) {
      var d = sh.data, m = sh.m, G = SG.game;
      leaveWorld(sh); S.timeK = 1; S.wiz = null; S.late = null; S.solo = null;
      G.noFire = false; G.pick = null; sh.draw = null; sh.camShot = null;
      SG.gfx.mComp.uniforms.uVignette.value = d.vig0;
      document.body.classList.remove('duel');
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
          dropStep(sh, dt); flyStep(sh);
          d.st.flash = Math.max(0, d.st.flash - d.real * 4.5);
          if (d.st.storm > 0.4 && rnd() < dt * 0.35 * d.st.storm) { d.st.flash = 0.6 + rnd() * 0.4; sfx.play('duel.thunder', { delay: 0.3 + rnd() * 0.9, gain: 0.35 + rnd() * 0.3 }); }
          D.update(dt, SG.time, d.st);
          var W = d.snd && d.snd.wind; if (W) W.set({ gain: 0.55 + 0.6 * d.st.wind });
        }
        camStep(sh);
      }
      if (d.inside && d.boardOn && d.bk < 1) { d.bk = clamp((d.rt - d.boardT) / 1.22, 0, 1); if (d.bk >= 1) shake(sh, 0.22); }      // 石板一樣地推上來，最後「喀」一聲卡住（duel.board 的重音在 1.23 秒）
      d.vigS = damp(d.vigS, d.vig, 6, d.real); SG.gfx.mComp.uniforms.uVignette.value = d.vig0 + d.vigS;
      return !!d.done;
    }
  };
  S.hippoPlan = plan;                                       // 開發用：驗證派彩（tools／測試）
  S.hippoInit = build;
})();
