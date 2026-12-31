/* 特殊怪物被擊殺時的表演。數學：
 *   擊殺機率仍然是 rtp / 平均倍率；擊殺的那一刻抽出「總倍率 T」（分佈的平均值剛好等於該種類的倍率），
 *   這場表演總共就派 押注 × T。表演中被波及的怪物各自拿走自己的倍率（從 T 裡扣），剩下的算在主角身上，
 *   所以不管波及幾隻，總派彩都是 押注 × T，期望報酬不變。
 *
 *   黑袍幽魂「靈魂鎖鏈」：鎖鏈一拍一條、一隻跳一隻地鎖住附近的怪物，鍊環往提燈捲（收鍊），收到底的那一刻全部炸開
 *   古樹人與樹精「根脈纏繞」：古樹人俯身觸地，樹精伸手施法。發光的魔藤貼著地面竄向大半個中庭，纏住（或從空中扯下）附近的怪物、吸乾牠們；
 *                         其中三隻（兩大一小）被高藤由下往上貫穿、舉到半空（背朝下掛在藤上，一陣一陣地噴血）。
 *                         被貫穿的大傢伙如果總倍率付不起牠自己的倍率，就只從 T 裡分一小份（不另外飄贏分），總派彩還是 押注 × T
 *   山丘巨人「巨石骰寶」：砸地震出兩顆石骰（點數）與一顆古銅倍數骰，點數合計 × 倍數 = 總倍率；最後砸碎骰子，把震暈的怪物掀飛
 *   古龍    「龍焰拉霸」：全場表演（暫停施法、電影運鏡）— 升空朝中庭噴火、盤旋、俯衝重擊地面；城牆崩落的石塊拼成一座石造拉霸機，
 *                         古龍落在機台頂上，每噴一次火轉一次（預設三次），牠剩下的倍率全部從拉霸派出來
 *   貪婪寶箱「貪婪開箱」：沒有受害者。一輪輪集氣、噴光（3～7 次，一次比一次大），最後一次集氣失敗、噴光熄火，箱子累垮倒下（電影運鏡、暫停施法）
 *   雞蛇    「石化凝視」：凝視掃過整個中庭，場上所有怪物變成石像、停在原地好幾秒（還是打得到 —— 魚機的「定身」）；
 *                         離得近的幾隻當場碎裂
 *   月夜狼人「月下狂獵」：長嚎之後，一隻接一隻地撲過去揮爪（直線衝刺，不是範圍）
 *   九頭蛇  「九首輪噬」：全場表演 — 九顆頭輪流竄出去咬一隻怪物，接著被落雷斬落；每斬一顆派一次彩、倍率一路往上加。
 *                         九顆頭都斬完之後是大獎轉盤「星輝命輪」：暫時不能施法，一座石輪從巫師面前升起，轉三次
 *                         （金幣、乘倍、再轉一次），九頭蛇剩下的倍率全部從轉盤派出來 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, cam = SG.cam;
  var S = SG.shows = { stage: false, list: [] };
  var rnd = Math.random, TAU = Math.PI * 2;
  var V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
  var sfx = SG.sfx;                                    // 音效（sfx.js）；持續音的把手放在 sh.data.snd，cleanup 時一次收掉

  /* ---------- 總倍率的分佈：候選值固定，權重 ∝ exp(-λ·值)，解出 λ 讓平均值 = 該種類的倍率 ---------- */
  var TABLE = {
    wraith: [8, 10, 12, 15, 18, 20, 25, 30, 40, 50],
    treant: [12, 15, 20, 25, 30, 40, 50, 60, 80],
    giant: [20, 25, 30, 40, 50, 60, 80, 100, 120],
    dragon: [50, 60, 80, 100, 120, 150, 200, 250, 300],
    chest: [5, 8, 10, 12, 15, 20, 25, 30, 50, 80],
    cockatrice: [10, 12, 15, 20, 25, 30, 40, 50, 60],
    werewolf: [15, 20, 25, 30, 40, 50, 60, 80, 100],
    miser: [20, 25, 30, 40, 50, 60, 80, 100, 120, 150],
    hydra: [100, 120, 150, 200, 250, 300, 400, 500, 600],
    hippogriff: [60, 80, 100, 120, 150, 200, 250, 300, 400, 500],
    clown: [50, 60, 80, 100, 120, 150, 200, 250, 300, 400]
  };
  TABLE.dryad = TABLE.treant;
  var DIST = {};
  function dist(key) {
    if (DIST[key]) return DIST[key];
    var vals = TABLE[key], mean = SG.TYPE_BY_KEY[key].odds, lo = -1, hi = 1;
    function wts(l) { return vals.map(function (v) { return Math.exp(-l * (v - mean)); }); }
    function avg(l) { var w = wts(l), sw = 0, sm = 0; for (var i = 0; i < w.length; i++) { sw += w[i]; sm += w[i] * vals[i]; } return sm / sw; }
    for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2; if (avg(mid) > mean) lo = mid; else hi = mid; }
    var w = wts((lo + hi) / 2), sw = 0;
    w.forEach(function (x) { sw += x; });
    return (DIST[key] = { vals: vals, p: w.map(function (x) { return x / sw; }) });
  }
  function drawT(key) {
    var d = dist(key), r = rnd(), acc = 0;
    for (var i = 0; i < d.vals.length; i++) { acc += d.p[i]; if (r < acc) return d.vals[i]; }
    return d.vals[d.vals.length - 1];
  }
  S.dist = dist;

  /* ---------- 共用小工具 ---------- */
  function center(m, out) { var h = m.hw[0]; return h ? out.set(h[0], h[1], h[2]) : out.set(m.x, m.y + 1, m.z); }
  function anchor(m, name, out) { return m.C.anchors && m.C.anchors[name] && m.inst ? kit.anchor(m.C, m.inst, name, out) : center(m, out); }
  /* 從候選名單（已依距離排序）挑出付得起的受害者：主角至少保留 minSelf 倍 */
  function take(sh, cands, maxN, minSelf) {
    var budget = sh.T - minSelf;
    for (var i = 0; i < cands.length && sh.victims.length < maxN; i++) {
      var v = cands[i];
      if (v === sh.m || v.held || v.state !== 0 || v.def.odds > budget) continue;
      budget -= v.def.odds; v.held = true;
      sh.victims.push(v);
    }
  }
  function freeze(v, c, a) { if (!v.active) return; v.data.slow = 0.02; kit.tint(v.inst, c[0], c[1], c[2], a); }
  /* 累計倍率往上加。演出途中只有倍率在跳，錢等整場演完才一次入帳（settle） */
  function count(sh, odds) { sh.paid += odds; sh.shown = sh.paid; sh.bumpT = sh.t; }
  /* 沒有怪物可以倒下的那幾種（受害者已經離場、轉盤、拉霸、抽牌…）：從 at 噴金幣，倍率往上加 */
  function tally(sh, at, odds) { SG.game.coinShow(at, sh.bet * odds, odds, true); count(sh, odds); }
  /* mul = 實際拿走的倍率（沒給 = 牠自己的倍率）；quiet = 身上不飄贏分 */
  function payVictim(sh, v, mul, quiet) {
    var G = SG.game, odds = mul !== undefined ? mul : v.def.odds;
    if (v.active && v.state === 0) { v.lift = 0; G.kill(v, sh.bet, odds, quiet); count(sh, odds); }
    else tally(sh, v, odds);
    if (!sh.draw && !sh.noBanner) sfx.play('show.bump', { pitch: Math.pow(2, Math.min(1, sh.paid / sh.T) * 0.75) });   // 累計倍率跳一下：越接近總倍率音越高
  }
  /* 讓主角停在特殊動作的某個進度（k = 0..1） */
  function pose(m, k) { m.act = 1; m.actT = Math.min(0.985, Math.max(0, k)); }
  function finish(sh) {
    var G = SG.game, m = sh.m, self = sh.T - sh.paid, win = sh.bet * sh.T;
    m.act = 0;
    if (m.active && m.state === 0) G.kill(m, sh.bet, self, true);
    else G.coinShow(m, sh.bet * self, self, true);
    sh.paid = sh.T; sh.shown = sh.T; sh.bumpT = sh.t;
    if (sh.noBanner) { /* 表演自己有總結面板（sumUp），面板滾完才入帳 */ }
    else if (sh.T >= 25) { G.shake = Math.max(G.shake, 1.0); SG.hud.bigWin(m.def.name + '・' + SHOWS[sh.key].title, sh.T, win, function () { settle(sh); }); }
    else {
      if (SG.overlay) { center(m, V1); var P = cam.project2(V1.x, V1.y + 1, V1.z, []); SG.overlay.popup(P[0], P[1] - 30, win, 1.6); }
      settle(sh);
    }
    if (G.won) G.won(sh.T);                 // 自動施法的「大於指定倍率停止」：等表演演完才停
  }
  /* 整場的獎金入帳、跳獎圈：在橫幅、總結面板退場的那一刻（沒有橫幅的小獎 = 表演結束的當下） */
  function settle(sh) {
    if (!sh.prize) return;
    SG.game.settlePrize(sh.prize, sh.key, sh.T);
    sh.prize = null;
  }
  /* 自己有總結面板的表演：滾分面板退場時入帳 */
  function sumUp(sh) { sh.summed = true; S.summary(SHOWS[sh.key].title, sh.T, sh.bet * sh.T, function () { settle(sh); }); }
  function cleanup(sh) {
    if (sh.noBanner && !sh.summed) settle(sh);          // 主角中途不見了，沒演到總結面板：錢照給
    sh.victims.forEach(function (v) {
      if (v.active && v.state === 0) { v.held = false; v.data.slow = 0; v.lift = 0; kit.tint(v.inst, 1, 1, 1, 0); }
    });
    (sh.data.beams || []).forEach(function (b) { if (b.life > b.age + 0.3) b.life = b.age + 0.3; });
    if (sh.m.active && sh.m.state === 0) { sh.m.held = false; sh.m.act = 0; }
    sh.m.data.fireAim = null;
    sh.m.show = null;
    if (SHOWS[sh.key].stage) { SG.game.hold = false; SG.game.fieldK = 1; }
    if (sh.data.cam) camOccluders(sh, sh.data.cam.p, sh.data.cam.q, false);     // 電影鏡頭藏起來的怪物放回來
    if (SHOWS[sh.key].cleanup) SHOWS[sh.key].cleanup(sh);
    sfx.dropAll(sh);
  }
  var flashA = 0;
  S.flash = function (r, g, b, a) { SG.gfx.mComp.uniforms.uFlash.value.set(r, g, b, a); flashA = a; };
  function ground(m) { return !m.fly; }
  function smooth(a, b, x) { return SG.smooth(a, b, x); }

  /* ---------- 魔藤（古樹人的表演用）：一根往內彎、長著尖刺的藤，從地底竄上來 ----------
   * 短藤、高藤各一個實例化網格（各一次繪製），共用一份材質。藤身是焦黑的樹皮，兩道盤旋而上的脈絡、尖端與刺尖自己發著幽綠的光
   * （線性 HDR，會被泛光暈開成光暈），整根再用材質的 uHit 疊一層很淡、會呼吸的輪廓光。
   * 注意亮度的尺度：夜景裡被月光照到的地板大約只有 0.05，所以「淡淡的」光要壓在 0.02 以下，不然整根藤會變成一支綠色的燈管。 */
  var ROOTS = 96, TALLS = 36, roots = [], rootMesh = null, tallMesh = null, rootMat = null, aBld = null, aBlc = null, aBle = null, RD = new THREE.Object3D();
  /* 兩款藤（pts = 中心線、N = 中心線分成幾節、keep = 藤身只刻哪幾節、r0 = 根部半徑、thorn = 尖刺從第幾節長到多高、vein = 發光脈絡的盤旋圈數）。
   * keep 是挑過的：跟 N 節全刻的外形差不到 2 公分；從地面下 25 公分開始，更下面永遠埋在土裡：
   *   ROOT_CURL  往內彎的短藤（圍成藤籠用）
   *   ROOT_TALL  高藤：根部斜著破土，上半段筆直往上、越來越細，尖端正好在原點的正上方 ——
   *              所以把怪物的身體中心放在原點正上方，就剛好被這根藤由下往上貫穿 */
  var ROOT_CURL = { pts: [[1.05, -0.7, 0], [1.0, 0.25, 0.12], [0.78, 1.0, -0.08], [0.36, 1.55, 0.1], [-0.05, 1.72, 0]], N: 26, keep: [4, 7, 10, 15, 17, 21, 23, 26], r0: 0.17, thorn: [6, 1], vein: 8.5 };
  var ROOT_TALL = { pts: [[0.62, -0.9, 0.05], [0.55, 0.15, 0.12], [0.3, 1.0, -0.07], [0.07, 1.75, 0.04], [0, 2.4, 0], [0, 3.0, 0], [0, 3.6, 0]], N: 38, keep: [5, 8, 10, 15, 17, 22, 24, 28, 33, 38], r0: 0.2, thorn: [9, 0.76], vein: 15 };
  var T_TOP = 3.6, T_BURY = 3.75, T_BASE = 0.56;    // 高藤（大小 1）：尖端的高度、整根藏進地底要往下沉多少、破土的位置離原點多遠
  var VINE = [0.42, 1.65, 0.32];                    // 魔藤的光色
  function vine(k) { return [VINE[0] * k, VINE[1] * k, VINE[2] * k]; }
  var V_BARK = SG.lin(0x1c1612), V_GLOW = SG.lin(0x66ff33), V_BRIGHT = 4.5;      // 樹皮、發光的地方的顏色；發光的倍率
  var FULL = /[?&]low=0/.test(location.search);     // 比較用（跟怪物同一個參數，見 sdf.js）：藤也用回原本的面數，一根 1036／1328 面；平常是 116／142 面
  function makeRootGeo(spec) {
    var curve = new THREE.CatmullRomCurve3(spec.pts.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]); }));
    var N = spec.N, R = FULL ? 12 : 6, fat = FULL ? 1 : 1.05, fr = curve.computeFrenetFrames(N, false), pos = [], nor = [], col = [], aM = [], aD = [], aV = [], idx = [], p = new THREE.Vector3();
    var c = V_BARK, g = V_GLOW, i, j;                // fat：六角形比圓細一點，補回來
    function radius(t) { return spec.r0 * Math.pow(1 - t, 0.75) + 0.012 + 0.03 * Math.sin(t * 19) * (1 - t); }
    /* 一個頂點：e = 發光的程度（0 = 焦黑的樹皮、1 = 全亮）；ph、rad、ev = 著色器畫脈絡用的（見 VEIN_COLOR），省略 = 這裡沒有脈絡 */
    function V(x, y, z, nx, ny, nz, tone, e, ao, ph, rad, ev) {
      pos.push(x, y, z); nor.push(nx, ny, nz);
      col.push(c[0] * tone + (g[0] - c[0] * tone) * e, c[1] * tone + (g[1] - c[1] * tone) * e, c[2] * tone + (g[2] - c[2] * tone) * e);
      aM.push(0.9, 0, V_BRIGHT * e, 0); aD.push(1 - e, 0, 1, ao); aV.push(rad ? ph : 0.5, rad || 1, ev || 0);
      return pos.length / 3 - 1;
    }
    // 藤身：焦黑的樹皮，只有最尖端帶一點光；埋在土裡的那一段不發光
    function glowAt(t) { return SG.smooth(0.2, 0.34, t) * (0.45 + 0.55 * t); }      // 脈絡越往尖端越亮，埋在土裡的那一段不亮
    var rings = FULL ? Array.from({ length: N + 1 }, function (_, q) { return q; }) : spec.keep;
    rings.forEach(function (i, n) {
      var t = i / N, tip = !FULL && i === N, rad = tip ? 1e-4 : radius(t) * fat;       // 尖端收成一點
      curve.getPointAt(t, p);
      for (j = 0; j <= R; j++) {
        var a = j / R * TAU, cx = Math.cos(a), sy = Math.sin(a);
        var nx = fr.normals[i].x * cx + fr.binormals[i].x * sy, ny = fr.normals[i].y * cx + fr.binormals[i].y * sy, nz = fr.normals[i].z * cx + fr.binormals[i].z * sy;
        V(p.x + nx * rad, p.y + ny * rad, p.z + nz * rad, nx, ny, nz, 0.75 + 0.4 * Math.sin(a * 3 + t * 9), SG.smooth(0.84, 1, t) * 0.55, 0.55 + 0.45 * t, a / Math.PI - t * spec.vein / Math.PI, tip ? 0.012 : rad, FULL ? 0 : glowAt(t));
        if (!n || j === R) continue;
        var q = (n - 1) * (R + 1) + j;
        idx.push(q, q + R + 1, q + 1);
        if (!tip) idx.push(q + 1, q + R + 1, q + R + 2);                    // 收成一點的那一節，一邊一面就夠
      }
    });
    // 原本的脈絡：兩道貼著藤身盤旋而上的細帶（一根 336 面）。平常改由著色器直接畫在藤身上（VEIN_COLOR），不佔面數
    var M = 84, fv = curve.computeFrenetFrames(M, false);
    for (var h = 0; FULL && h < 2; h++) {
      var v0 = pos.length / 3;
      for (i = 0; i <= M; i++) {
        var tv = 0.2 + 0.78 * i / M, fi = Math.round(tv * M), rv = radius(tv) + 0.005, hw = Math.min(0.02, rv * 0.5) / rv;
        var av = h * Math.PI + tv * spec.vein, ev = glowAt(tv);
        curve.getPointAt(tv, p);
        for (j = -1; j <= 1; j += 2) {
          var ca2 = Math.cos(av + j * hw), sa2 = Math.sin(av + j * hw);
          var vx = fv.normals[fi].x * ca2 + fv.binormals[fi].x * sa2, vy = fv.normals[fi].y * ca2 + fv.binormals[fi].y * sa2, vz = fv.normals[fi].z * ca2 + fv.binormals[fi].z * sa2;
          V(p.x + vx * rv, p.y + vy * rv, p.z + vz * rv, vx, vy, vz, 1, ev, 1);
        }
      }
      for (i = 0; i < M; i++) { var b1 = v0 + i * 2; idx.push(b1, b1 + 1, b1 + 2, b1 + 1, b1 + 3, b1 + 2); }
    }
    // 尖刺：沿著藤身交錯長出來，往外、往尖端斜；刺尖帶一點光。原本是四角錐，平常只留兩面折成一片（雙面材質，從哪邊看都有寬度）
    var K = FULL ? 4 : 3, wide = FULL ? 1 : 1.1;
    var tn = new THREE.Vector3(), nr = new THREE.Vector3(), ax = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
    for (i = spec.thorn[0]; i <= Math.min(N - 2, Math.floor(N * spec.thorn[1])); i++) {
      var tt = i / N, an = i * 2.4, len = 0.3 * (1 - tt * 0.6), br = 0.05 * (1 - tt * 0.45) * wide;
      curve.getPointAt(tt, p); curve.getTangentAt(tt, tn);
      nr.copy(fr.normals[i]).multiplyScalar(Math.cos(an)).addScaledVector(fr.binormals[i], Math.sin(an));
      ax.copy(nr).addScaledVector(tn, 0.55).normalize();
      u.crossVectors(ax, tn).normalize(); w.crossVectors(ax, u);
      p.addScaledVector(nr, radius(tt) * 0.8);
      var b0 = pos.length / 3;
      for (j = 0; j < K; j++) {
        var ca = Math.cos(j * TAU / K), sa = Math.sin(j * TAU / K), ox = u.x * ca + w.x * sa, oy = u.y * ca + w.y * sa, oz = u.z * ca + w.z * sa;
        V(p.x + ox * br, p.y + oy * br, p.z + oz * br, ox, oy, oz, 0.8, 0, 0.6);
      }
      V(p.x + ax.x * len, p.y + ax.y * len, p.z + ax.z * len, ax.x, ax.y, ax.z, 1.2, 0.3, 1);
      for (j = 0; j < (FULL ? 4 : 2); j++) idx.push(b0 + j, b0 + (j + 1) % K, b0 + K);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('aM', new THREE.Float32BufferAttribute(aM, 4)); geo.setAttribute('aD', new THREE.Float32BufferAttribute(aD, 4));
    geo.setAttribute('aV', new THREE.Float32BufferAttribute(aV, 3));
    geo.setIndex(idx);
    return geo;
  }
  /* 發光的脈絡（接在 cmat 的著色器裡）：兩道盤旋而上的細線，直接畫在藤身上。
   * vV = 繞著藤身的角度減掉盤旋（單位 π，整數 = 脈絡的中線）、這裡的半徑（公尺）、亮度 */
  function glsl(c) { return 'vec3(' + c.map(function (x) { return x.toFixed(5); }).join(', ') + ')'; }
  var VEIN_COLOR = `
#ifndef PC_BAKING
{
  float hw = min(0.02, vV.y * 0.5), d = abs(fract(vV.x + 0.5) - 0.5) * PI * vV.y;      // 線的半寬、離中線多遠（公尺）
  float px = max(fwidth(vV.x) * PI * vV.y, 1e-4);                                       // 一個像素多寬：遠處線比像素細，畫淡一點，不會斷斷續續
  gVn = clamp((hw - d) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / px) * step(1e-3, vV.z);
  gVc = mix(${glsl(V_BARK)}, ${glsl(V_GLOW)}, vV.z);
  diffuseColor.rgb = mix(diffuseColor.rgb, gVc, gVn);
}
#endif
`;
  /* 高藤上的血（vRest = 模型座標）：藤身的上半段就在 y 軸上，所以繞著 y 軸的方向就是繞著藤身 */
  var F_ROUGH0 = 'float roughnessFactor = mix(clamp(vM.x + gRough, 0.04, 1.0), 0.88, uStone);';
  var F_EMIS0 = 'totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);';
  var BLOOD_COAT = `
if (vBld.w > 0.0) {
  float y = vRest.y, yb = vBld.x, yt = vBld.y, fl = vBld.z;
  vec2 rd = normalize(vRest.xz + vec2(1e-5, 0.0));
  float n = texture2D(uNoiseT, vRest.xz * 2.1 + vec2(y * 0.83, y * 0.31)).r;
  // 從身體到藤尖：整段裹著血，往尖端越來越薄、斑駁
  float thin = smoothstep(yb + 0.25, yt, y);
  float coat = step(yb, y) * step(y, yt) * smoothstep(0.3, 0.42, n + 0.5 - thin * 0.6);
  // 身體下方：幾道血順著藤往下淌，各淌到不同的長度
  float st = 0.0, dy = yb - y;
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float a = fract(sin(fi * 12.9898 + 4.1) * 43758.5453) * 6.2832;
    float w = pow(max(dot(rd, vec2(cos(a), sin(a))), 0.0), 22.0 + 30.0 * fract(fi * 0.618 + 0.2));
    float L = fl * (0.3 + 0.7 * fract(sin(fi * 78.233 + 1.3) * 43758.5453));
    st = max(st, smoothstep(0.3, 0.65, w) * step(0.0, dy) * smoothstep(L, L - 0.03, dy));
  }
  gBl = max(coat, st) * vBld.w;
  gBn = n;
  diffuseColor.rgb = mix(diffuseColor.rgb, vBlc * (0.75 + 0.5 * n), gBl);   // 液體的顏色（血 = 偏褐的暗紅、書 = 墨水、幽魂 = 發光的靈質）
}
`;
  // 會發光的液體（幽魂的靈質）沾在藤上也發光：積得多的地方亮、斑駁的地方暗，裡面懸著一顆顆忽明忽暗的螢光點
  var BLOOD_GLOW = `
if (vBle.g + vBle.b > 0.0) {
  totalEmissiveRadiance += vBle * gBl * (0.12 + 0.6 * gBn * gBn);
  vec3 cw = vRest * 28.0, cf = fract(cw) - 0.5;
  float hr = fract(sin(dot(floor(cw), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vec3 off = (vec3(fract(hr * 71.3), fract(hr * 33.9), fract(hr * 17.1)) - 0.5) * 0.5;
  float tw = 0.5 + 0.5 * sin(uTime * (2.0 + 5.0 * hr) + hr * 40.0);
  totalEmissiveRadiance += vBle * gBl * step(0.72, hr) * smoothstep(0.24, 0.03, length(cf - off)) * tw * tw * 3.0;
}
`;
  function initRoots() {
    if (rootMesh) return;
    rootMat = SG.cmat.make({ detA: 'bark', scaleA: 1.6, bumpA: 0.02, rim: [0.006, 0.022, 0.008, 3.0] });
    rootMat.side = THREE.DoubleSide;                // 尖刺很薄，兩面都要畫
    var base = rootMat.onBeforeCompile;
    rootMat.onBeforeCompile = function (sh) {
      base(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aV;\nattribute vec4 aBld;\nattribute vec3 aBlc;\nattribute vec3 aBle;\nvarying vec3 vV;\nvarying vec4 vBld;\nvarying vec3 vBlc;\nvarying vec3 vBle;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvV = aV; vBld = aBld; vBlc = aBlc; vBle = aBle;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vV;\nvarying vec4 vBld;\nvarying vec3 vBlc;\nvarying vec3 vBle;\nfloat gBl = 0.0, gBn = 0.5, gVn = 0.0;\nvec3 gVc = vec3(0.0);')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + VEIN_COLOR)
        .replace(F_ROUGH0, BLOOD_COAT + F_ROUGH0 + '\nroughnessFactor = mix(roughnessFactor, 0.06, gBl);')
        // 脈絡自己發光；裹著血的地方遮住。會發光的液體（幽魂的靈質）沾在藤上也發光：積得多的地方亮、斑駁的地方暗
        .replace(F_EMIS0, 'totalEmissiveRadiance += mix(VINE_TIP, gVc * (vV.z * ' + V_BRIGHT.toFixed(2) + '), gVn) * (1.0 - uStone) * (1.0 - gBl);' + BLOOD_GLOW)
        .replace('void main() {', '#ifdef PC_BAKED\n#define VINE_TIP pcT.rgb * (pcMask * ' + V_BRIGHT.toFixed(2) + ')\n#else\n#define VINE_TIP vColor.rgb * vM.z\n#endif\nvoid main() {');      // 尖端的光：烘好的版本記在貼圖的透明度（js/propcap.js）
    };
    rootMat.customProgramCacheKey = function () { return 'cm|vine'; };
    // 每根藤多一個屬性 aBld（模型座標：血從哪個高度開始、到多高、往下淌了多長、濃度），只有高藤用到，短藤全是 0 ——
    // 貫穿怪物的那一段（從身體到藤尖）裹著一層濕亮的血，身體下方有幾道血順著藤往下淌（見 BLOOD_COAT）
    function mesh(spec, n) {
      var g = makeRootGeo(spec), m = new THREE.InstancedMesh(g, rootMat, n);
      [['aBld', 4], ['aBlc', 3], ['aBle', 3]].forEach(function (a) { var b = new THREE.InstancedBufferAttribute(new Float32Array(n * a[1]), a[1]); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(a[0], b); });
      m.count = 0; m.castShadow = true; m.frustumCulled = false;
      SG.gfx.scene.add(m);
      SG.pcap.use(spec === ROOT_CURL ? 'vine/curl' : 'vine/tall', m);
      return m;
    }
    rootMesh = mesh(ROOT_CURL, ROOTS); tallMesh = mesh(ROOT_TALL, TALLS);
    var ta = tallMesh.geometry.attributes; aBld = ta.aBld; aBlc = ta.aBlc; aBle = ta.aBle;
    for (var i = 0; i < ROOTS + TALLS; i++) roots.push({ used: false, kind: 0, t: 0, s: 1, w: 1, hold: 1, rise: 0.32, x: 0, z: 0, yaw: 0, tx: 0, tz: 0, pop: false });
  }
  /* 從共用的名單裡拿一根空的藤（kind：0 = 短藤、1 = 高藤；各有各的上限） */
  function newRoot(kind) {
    var r = null, used = 0;
    for (var i = 0; i < roots.length; i++) { if (!roots[i].used) { if (!r) r = roots[i]; } else if (roots[i].kind === kind) used++; }
    if (!r || used >= (kind ? TALLS : ROOTS)) return null;
    r.used = true; r.kind = kind; r.pop = false; r.rise = 0.32; r.tx = r.tz = 0; r.w = 1; r.bld = null; r.blc = null;
    return r;
  }
  /* 在 (x, z) 竄出 n 根魔藤。n > 1 = 圍成一個往內收的籠子；n = 1 = 單獨一根，往 yaw 的方向彎。
   * hold = 纏住多久後縮回地底；delay = 幾秒後才破土（一圈圈往外擴散用） */
  function growRoots(x, z, s, n, hold, delay, yaw) {
    for (var k = 0; k < n; k++) {
      var r = newRoot(0);
      if (!r) return;
      r.t = -k * 0.05 - (delay || 0); r.s = s * (0.85 + rnd() * 0.3); r.hold = hold;
      r.x = x; r.z = z; r.yaw = yaw !== undefined ? yaw : k / n * TAU + rnd() * 0.5;
    }
  }
  /* 在 (x, z) 竄出一根高藤，尖端在 (x, 3.6 × s, z)。rise = 幾秒竄到頂；tilt = 隨機往旁邊歪多少（弧度；要貫穿怪物的不歪）；
   * w = 加粗幾倍（只加粗、不加高：貫穿大傢伙用的）。回傳這根藤（表演用 spikeTip 查它現在竄到多高），名單滿了回傳 null */
  function growSpike(x, z, s, hold, delay, yaw, rise, tilt, w) {
    var r = newRoot(1);
    if (!r) return null;
    r.t = -(delay || 0); r.s = s; r.hold = hold; r.x = x; r.z = z; r.yaw = yaw !== undefined ? yaw : rnd() * TAU; r.rise = rise || 0.32;
    if (tilt) { r.tx = (rnd() - 0.5) * tilt; r.tz = (rnd() - 0.5) * tilt; }
    if (w) r.w = w;
    return r;
  }
  /* 一根藤伸出來的程度：0 = 還在地底、1 = 完全伸出來（纏住之後微微起伏）；-1 = 已經縮回去了 */
  function rootK(r) {
    var t = r.t, k;
    if (t < 0) return 0;
    if (t < r.rise) { k = t / r.rise; return 1 - Math.pow(1 - k, 3); }
    if (t < r.rise + r.hold) return 1 + (r.kind ? 0.01 : 0.03) * Math.sin((t - r.rise) * 9);
    k = 1 - (t - r.rise - r.hold) / 0.6;
    return k <= 0 ? -1 : k * k;
  }
  /* 高藤的尖端現在的高度（沒有歪的那種） */
  function spikeTip(r) { return (T_TOP - T_BURY * (1 - Math.max(0, rootK(r)))) * r.s; }
  function stepRoots(dt) {
    if (!rootMesh) return;
    var n = 0, nt = 0, fx = SG.fx;
    for (var i = 0; i < roots.length; i++) {
      var r = roots[i];
      if (!r.used) continue;
      r.t += dt;
      if (r.t < 0) continue;                        // 還沒輪到它破土
      if (!r.pop) {                                 // 破土的瞬間：土屑、綠色的火星、貼地濺開的光（高藤的動靜大一點）
        r.pop = true;
        var bo = (r.kind ? T_BASE : 1.05) * r.s * r.w, bx = r.x + Math.cos(r.yaw) * bo, bz = r.z - Math.sin(r.yaw) * bo;
        fx.burst(bx, 0.15, bz, r.kind ? 9 : 5, 1.5, r.kind ? 7 : 5, 0.55, 0.06, vine(1.3), 9, 0.03, 3.5);
        fx.smoke(bx, 0.1, bz, r.kind ? 2 : 1, 1.0, (r.kind ? 1.0 : 0.7) * r.s, [0.09, 0.09, 0.07], 0.4, 0.8, 1.0);
        fx.groundBurst(bx, bz, (r.kind ? 1.3 : 0.9) * r.s, vine(0.8), { n: 0.35 });
        sfx.play(r.kind ? 'root.spike' : 'root.pop', { x: bx, y: 0.15, z: bz, gain: Math.min(1.2, 0.5 + 0.5 * r.s) });   // 一次冒幾十根：音效引擎會略過太密的
      }
      var k = rootK(r);
      if (k < 0) { r.used = false; continue; }
      RD.position.set(r.x, -(r.kind ? T_BURY : 2.5) * r.s * (1 - k), r.z);
      // 纏住之後還在微微扭動（高藤的上半段就在轉軸上，所以扭的時候尖端不會跑掉）
      RD.rotation.set(r.tx, r.yaw + (r.kind ? 0.05 : 0.07) * Math.sin(r.t * 5 + i), r.tz);
      RD.scale.set(r.s * r.w, r.s, r.s * r.w);
      RD.updateMatrix();
      if (r.kind) {
        var b4 = nt * 4, bl = r.bld;                // 沾在藤上的血（貫穿怪物的那幾根才有）
        aBld.array[b4] = bl ? bl[0] : 0; aBld.array[b4 + 1] = bl ? bl[1] : 0; aBld.array[b4 + 2] = bl ? bl[2] : 0; aBld.array[b4 + 3] = bl ? bl[3] : 0;
        var b3 = nt * 3, lc = r.blc, lg = lc && lc.length > 3;
        aBlc.array[b3] = lc ? lc[0] * 0.83 : 0; aBlc.array[b3 + 1] = lc ? lc[1] * 0.83 : 0; aBlc.array[b3 + 2] = lc ? lc[2] * 0.83 : 0;
        aBle.array[b3] = lg ? lc[3] : 0; aBle.array[b3 + 1] = lg ? lc[4] : 0; aBle.array[b3 + 2] = lg ? lc[5] : 0;
        tallMesh.setMatrixAt(nt++, RD.matrix);
      } else rootMesh.setMatrixAt(n++, RD.matrix);
    }
    rootMesh.count = n; tallMesh.count = nt;
    if (n) rootMesh.instanceMatrix.needsUpdate = true;
    if (nt) { tallMesh.instanceMatrix.needsUpdate = true; aBld.needsUpdate = aBlc.needsUpdate = aBle.needsUpdate = true; }
    if (n || nt) {
      rootMat.userData.u.uHit.value.set(VINE[0], VINE[1], VINE[2], 0.005 + 0.003 * Math.sin((SG.time || 0) * 7));
      rootMat.userData.u.uTime.value = SG.time || 0;                 // 藤上靈質的螢光點閃爍
    }
  }
  S.init = function () { initRoots(); if (SG.duel) { SG.duel.init(SG.gfx.scene, SG.gfx.renderer); S.hippoInit(SG.gfx.scene); } if (SG.pub) SG.pub.init(SG.gfx.scene, SG.gfx.renderer); if (SG.darts) SG.darts.init(SG.gfx.scene, SG.gfx.renderer); if (SG.dice) SG.dice.init(); if (SG.wheel) SG.wheel.init(); if (SG.slots) SG.slots.init(); if (SG.scaffold) SG.scaffold.init(); if (SG.cards) SG.cards.init(); };                               // 啟動時先建好，著色器才會跟其他東西一起預先編譯
  /* 古樹人平常砸地：手邊竄出幾根小魔藤 */
  S.rootBurst = function (x, z, s) {
    if (!rootMesh || !SG.fx) return;
    growRoots(x, z, s, 4, 0.7);
    SG.fx.groundBurst(x, z, 2.6 * s, vine(0.9));
    SG.fx.glow(x, 0.5, z, 0.8, 3.2 * s, 0.35, vine(1.1));
    SG.env.hitLight.position.set(x, 1.2, z); SG.env.hitLight.color.setRGB(0.3, 1.0, 0.25);
    SG.fx.hitFlash(1.0);
  };

  /* ====================================================================
   * 各種表演
   * ==================================================================== */
  var SHOWS = S.SHOWS = {};                         // 對外：說明頁（helppanel.js）讀表演名稱

  /* ---------- 黑袍幽魂「靈魂鎖鏈」 ----------
   * 鎖 4～6 隻，挑法見 wraithPick。節奏（鎖滿 6 隻約 3.5 秒，其中收鍊 1.5 秒）：
   *   起手  提燈亮起，魂火從袍子底下炸開、貼著地面漫出去
   *   連鎖  鎖鏈一拍一條甩出去，越甩越快。不是全部從提燈出發：每一條都接在「離目標最近的、已經鎖住的那一環」上，
   *         所以會一隻跳一隻，織成一張網。每一拍落下：四周的光點被吸進扣環、目標被扯一下、整張網一起閃一下
   *   收鍊  鎖鏈繃直，長度不變，但鍊環像跑馬燈一樣一節一節往提燈捲回去（絞盤收鍊的感覺）；
   *         被鎖住的怪物離地、原地不停發抖；等距的節拍「喀、喀、喀」，最後一拍起四周的光被吸進提燈、畫面暗下來
   *   引爆  收到底的那一刻（剛好落在下一拍上）：怪物、鎖鏈、提燈同一瞬間炸開，幽魂消散。中間不留任何空檔
   * 派彩的時間點：全部在引爆的那一刻（受害者各自的倍率 + 主角拿剩下的）。 */
  var W_C = [0.5, 1.6, 2.5], W_HOT = [1.0, 2.6, 3.4], W_WHITE = [1.3, 3.2, 4.4], W_TINT = [0.45, 0.85, 1.5], W_GND = [0.3, 0.9, 1.4];
  var W_T0 = 0.42,          // 起手到第一條鎖鏈
    W_GROW = 0.13,          // 一條鎖鏈甩到目標要多久
    W_HOLD = 0.3,           // 最後一條落下後，停多久才開始收緊
    W_TIGHT = 1.5,          // 收鍊（鍊環往回捲）：這段是重頭戲（試過 0.9 太短、2.0 以上太久）。節拍會自動整除這個長度
    W_REEL = 3.2,           // 收鍊的速度（公尺/秒）。上限見 fx.beam 的說明
    W_IMPLODE = 0.5;        // 收鍊的最後這幾秒：光往提燈裡吸，一路吸到引爆
  /* 往 (x,y,z) 吸進去的光：從半徑 r0..r1 的球面出發，剛好在壽命結束時到達中心 */
  function suck(x, y, z, n, r0, r1, c, size) {
    var fx = SG.fx;
    for (var i = 0; i < n; i++) {
      var a = rnd() * TAU, e = Math.acos(2 * rnd() - 1), r = r0 + rnd() * (r1 - r0), life = 0.2 + rnd() * 0.14;
      var dx = Math.sin(e) * Math.cos(a), dy = Math.cos(e), dz = Math.sin(e) * Math.sin(a), w = 0.6 + rnd() * 0.8;
      fx.emit(x + dx * r, y + dy * r, z + dz * r, -dx * r / life, -dy * r / life, -dz * r / life, life, size * w, size * w * 0.3,
        c[0] * w, c[1] * w, c[2] * w, rnd() < 0.25 ? fx.S.GLOW : fx.S.SPARK, 0, 0, 0.045, 0, 0, 0, 0, 0.25, 0.8);
    }
  }
  /* 挑要鎖的怪物（4～6 隻）。鎖鏈要看得清楚，所以看的是「畫面上」的位置：
   *   距離：離幽魂中遠的最好 —— 太近的鎖鏈短到看不出來，還被幽魂的袍子擋住；太遠的稍微扣分
   *   左右：跟提燈在畫面上左右差太少的不挑 —— 那條鎖鏈是往畫面深處戳的，縮成一小段，會被幽魂或怪物自己擋住；
   *         跟已經挑中的怪物左右太近的也不挑 —— 前後排在同一條視線上，後面那隻和牠的鎖鏈會被擋住
   *   畫面外、躲在右側按鈕底下的不挑
   *   數量：倍率預算湊得到 4 隻就一定湊到 4 隻（預算緊的時候改挑便宜的），看得清楚的還有剩就挑到 6 隻
   * 主角至少保留 2 倍（保留越多，能分給受害者的就越少，低倍率的時候湊不到 4 隻）。總派彩一樣是 押注 × T。
   * 挑好之後依距離排序：鎖鏈從近的往遠的一隻跳一隻。 */
  var W_MIN = 4, W_MAX = 6, W_SELF = 2, W_R = 14;
  function wraithPick(sh) {
    var m = sh.m, budget = sh.T - W_SELF, L = anchor(m, 'lantern', new THREE.Vector3()), PL = cam.project2(L.x, L.y, L.z, []);
    var cs = SG.game.near(m.x, m.z, W_R + 3, function (v) { return v !== m && v.def.odds <= budget; }).map(function (v) {
      var p = center(v, new THREE.Vector3()), P = cam.project2(p.x, p.y, p.z, []), d = Math.hypot(v.x - m.x, v.z - m.z);
      var on = d <= W_R && P[3] > 1 && P[0] > 110 && P[0] < SG.W - 210 && P[1] > 80 && P[1] < SG.H - 80;   // 表演中鏡頭會推近，畫面邊緣的會被推出去
      var edge = P[3] > 1 && P[0] > 25 && P[0] < SG.W - 25 && P[1] > 40 && P[1] < SG.H - 40;   // 邊邊、按鈕底下、稍遠：只在湊不到 4 隻時才用
      var s = smooth(2.5, 5.5, d) * (1 - 0.45 * smooth(10, W_R, d)) * (0.15 + 0.85 * smooth(40, 150, Math.abs(P[0] - PL[0])));
      return { v: v, P: P, d: d, odds: v.def.odds, s: on ? s : 0.05 * s, on: on || edge, used: false };
    }).filter(function (c) { return c.on; });
    var cheap = cs.slice().sort(function (a, b) { return a.odds - b.odds; });
    // 最便宜的 k 隻（不算 skip、不算已經挑的）加起來要多少倍
    function cheapest(k, skip) {
      for (var i = 0, s = 0, n = 0; i < cheap.length && n < k; i++) if (cheap[i] !== skip && !cheap[i].used) { s += cheap[i].odds; n++; }
      return n < k ? Infinity : s;
    }
    var reach = 0;
    while (reach < W_MIN && cheapest(reach + 1) <= budget) reach++;
    var got = [];
    while (got.length < W_MAX) {
      var need = Math.max(0, reach - got.length - 1), more = W_MAX - got.length - 1, best = null, bs = got.length < reach ? -1 : 0.2;   // 湊滿最低數量之後，太難看的就不挑了
      for (var i = 0; i < cs.length; i++) {
        var c = cs[i];
        if (c.used || c.odds + cheapest(need, c) > budget) continue;
        var s = c.s * (c.odds + cheapest(more, c) <= budget ? 1 : 0.55);   // 挑了這隻還湊得到 6 隻的優先（別把預算花在一隻大的上）
        for (var j = 0; j < got.length; j++) {
          // 左右拉得開最好；左右靠近但上下差很多（一隻在地上、一隻在高處）也還行；兩隻擠在一起，連到牠們之間的鎖鏈也會短到看不見
          var dx = Math.abs(c.P[0] - got[j].P[0]), dy = Math.abs(c.P[1] - got[j].P[1]);
          s *= Math.min(1, smooth(40, 130, dx) + 0.6 * smooth(140, 280, dy)) * smooth(60, 130, Math.hypot(dx, dy));
        }
        if (s > bs) { bs = s; best = c; }
      }
      if (!best) break;
      best.used = true; budget -= best.odds; got.push(best);
    }
    got.sort(function (a, b) { return a.d - b.d; });
    got.forEach(function (c) { c.v.held = true; sh.victims.push(c.v); });
  }
  S.wraithPick = wraithPick;                                // 開發用：量挑選的結果

  SHOWS.wraith = {
    title: '靈魂鎖鏈', grade: [0.55, 0.85, 1.4, 0.5], camK: 0.6,
    start: function (sh) {
      var m = sh.m, fx = SG.fx, d = sh.data;
      wraithPick(sh);
      d.beams = []; d.nodes = []; d.pulse = 0; d.step = 0; d.rings = 0;
      sh.grade = SHOWS.wraith.grade.slice();
      d.lan = anchor(m, 'lantern', new THREE.Vector3());
      // 鎖鏈的節點。parent = 接在哪一環上（-1 = 提燈）；tb = 第幾秒甩出去（間隔越來越短）
      var t = W_T0;
      sh.victims.forEach(function (v, i) {
        var p = center(v, new THREE.Vector3()), parent = -1, bd = p.distanceTo(d.lan) * 0.8;
        for (var j = 0; j < i; j++) { var dd = p.distanceTo(d.nodes[j].p); if (dd < bd) { bd = dd; parent = j; } }
        d.nodes.push({ v: v, id: v.id, odds: v.def.odds, p: p, parent: parent, tb: t, st: 0, beam: null, px: 0, pz: 0, pd: 0, yaw: 0 });
        v.data.slow = 0.3;                                 // 察覺不對勁、慢了下來（也免得還沒被鎖住就走出場外）
        t += Math.max(0.12, 0.3 * Math.pow(0.85, i));
      });
      d.tTight = sh.victims.length ? d.nodes[sh.victims.length - 1].tb + W_GROW + W_HOLD : W_T0 + 0.2;
      d.tEnd = d.tTight + (sh.victims.length ? W_TIGHT : W_IMPLODE);   // 收到底、引爆的那一刻
      d.beat = W_TIGHT / Math.max(1, Math.round(W_TIGHT / 0.5));         // 收鍊的節拍：約半秒一拍，剛好整除，所以引爆會落在拍子上
      d.tBeat = d.tTight;                                  // 下一拍
      center(m, V1);
      fx.nova(V1.x, V1.y, V1.z, 2.8, [0.6, 1.8, 2.6], { n: 0.8, grav: -0.6 });   // 魂火：往上飄
      fx.groundBurst(m.x, m.z, 5, W_GND);
      S.flash(0.25, 0.6, 1.0, 0.22);
      sfx.play('ghost.wail', V1); sfx.play('boom', { x: V1.x, y: V1.y, z: V1.z, gain: 0.45, pitch: 1.2 });
      sfx.hold(sh, 'hum', 'ghost.hum', { x: V1.x, y: V1.y, z: V1.z, fade: 0.4, life: 8 });
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, N = d.nodes, n = N.length, fx = SG.fx, G = SG.game, t = sh.t, L = d.lan, i, j, nd, v, b, P;
      anchor(m, 'lantern', L);
      // live = 這隻怪物還在場上（怪物的欄位會重複使用，所以要比對編號）
      for (i = 0; i < n; i++) { nd = N[i]; nd.live = nd.v.active && nd.v.id === nd.id && nd.v.state === 0; if (nd.st < 3 && nd.live) center(nd.v, nd.p); }
      d.pulse *= Math.exp(-dt * 7);
      pose(m, Math.min(0.5, t / 0.4 * 0.5));

      // ---- 連鎖：一拍一條 ----
      for (i = 0; i < n; i++) {
        nd = N[i]; v = nd.v; P = nd.p;
        var src = nd.parent < 0 ? L : N[nd.parent].p;
        if (nd.st === 0 && t >= nd.tb) {
          nd.st = 1;
          nd.beam = fx.beam({ a: src, b: P, color: W_C, width: 0.36, life: 99, type: 1, wob: 0.12, sag: 0.32, grow: W_GROW, bright: 2.0, flowSpeed: 7 });
          d.beams.push(nd.beam);
          fx.glow(src.x, src.y, src.z, 0.25, 1.2, 0.16, W_HOT);                    // 甩出去的那一環閃一下
          sfx.play('chain.throw', src);
          if (nd.parent < 0) m.kickV += 0.9;
        }
        if (nd.st === 1 && t >= nd.tb + W_GROW) {
          nd.st = 2;
          if (nd.live) { freeze(v, W_TINT, 0.75); v.hitT = 1; v.kickV += 2.2; nd.yaw = v.yaw; }
          fx.gather(P.x, P.y, P.z, 1.5, 0.2, W_HOT, 16, { size: 0.1 });            // 扣上的那一下：四周的光點被吸進扣環
          fx.nova(P.x, P.y, P.z, 1.2, [0.6, 1.8, 2.6], { n: 0.5, puff: false });
          fx.burst(P.x, P.y, P.z, 12, 1.5, 5, 0.45, 0.07, W_HOT, 2, 0.03);
          fx.hitFlash(0.45);
          G.shake = Math.max(G.shake, 0.1 + 0.025 * i);
          d.pulse = 1;                                                             // 整張網一起閃一下
          nd.beam.flow = 0.3;
          sfx.play('chain.lock', P);
          // 被扯一下（往鎖鏈的另一頭）
          var hx = src.x - P.x, hz = src.z - P.z, hl = Math.hypot(hx, hz) || 1;
          if (nd.live) { v.kx += hx / hl * 0.3; v.kz += hz / hl * 0.3; }
        }
      }

      // ---- 收鍊 ----
      // tt = 開始收鍊後過了幾秒。起步的動作（鎖鏈繃直、開始捲、舉起提燈）用固定的秒數（sk、kin），不跟著 W_TIGHT 變；
      // k、e 是整段的進度，用來慢慢加壓（變暗、放慢、鏡頭推近、提燈變亮、怪物越抖越兇）；
      // ki 是最後 W_IMPLODE 秒的進度：四周的光被吸進提燈，一路吸到引爆
      var tt = t - d.tTight, k = n ? SG.clamp(tt / W_TIGHT, 0, 1) : 0, e = k * k, sk = n ? smooth(0, 0.5, tt) : 0, kin = n ? smooth(0, 0.27, tt) : 0;
      var ki = SG.clamp((t - (d.tEnd - W_IMPLODE)) / W_IMPLODE, 0, 1);
      if (n && tt >= 0) {
        // 節拍：等距的「喀」（光點往內收、整張網閃一下、幽魂往後一扯）。最後一拍不在這裡打 —— 那一拍就是引爆
        if (t >= d.tBeat && t < d.tEnd - d.beat * 0.5) {
          d.rings++; d.pulse = 1; d.tBeat += d.beat;
          for (i = 0; i < n; i++) if (N[i].st === 2) { P = N[i].p; fx.gather(P.x, P.y, P.z, Math.max(1.1, 1.9 - 0.4 * d.rings), 0.26, W_HOT, 12); }
          fx.gather(L.x, L.y, L.z, 2.2, 0.28, W_HOT, 22, { size: 0.11 });
          G.shake = Math.max(G.shake, Math.min(0.36, 0.12 + 0.04 * d.rings));
          m.kickV += 1.1;
          sfx.play('chain.beat', { x: L.x, y: L.y, z: L.z, gain: Math.min(1.2, 0.75 + 0.15 * d.rings) });
        }
        for (i = 0; i < n; i++) {
          nd = N[i]; v = nd.v;
          if (nd.st !== 2 || !nd.live) continue;
          if (!nd.pd) {                                                            // 鎖鏈的方向：收鍊開始時算一次（火花往這個方向飛）
            var s2 = nd.parent < 0 ? L : N[nd.parent].p, qx = s2.x - nd.p.x, qz = s2.z - nd.p.z, ql = Math.hypot(qx, qz) || 1;
            nd.px = qx / ql; nd.pz = qz / ql; nd.pd = 1;
          }
          v.kx = (rnd() - 0.5) * 0.09 * k;                                         // 位置不動（鎖鏈長度不變），只是原地掙扎發抖
          v.kz = (rnd() - 0.5) * 0.09 * k;
          if (!v.fly) v.lift = 0.32 * sk;
          v.yaw = nd.yaw + Math.sin(t * 47 + i * 2.1) * 0.07 * k;                   // 不讓牠轉向被扯的方向，只是不停發抖
          kit.tint(v.inst, W_TINT[0], W_TINT[1], W_TINT[2], 0.75 + 0.25 * k);
          if (rnd() < dt * 30 * k) fx.emit(nd.p.x + (rnd() - 0.5) * 0.6, nd.p.y + (rnd() - 0.5) * 0.8, nd.p.z + (rnd() - 0.5) * 0.6, nd.px * 3, 1 + rnd() * 2, nd.pz * 3, 0.4, 0.14, 0.02, 1.0, 2.6, 3.4, fx.S.SPARK, -1, 1, 0.03);
        }
        G.shake = Math.max(G.shake, 0.12 * e);
        sfx.hold(sh, 'reel', 'chain.reel', { x: L.x, y: L.y, z: L.z, gain: 0.4, life: 6 }).set({ gain: 0.4 + 0.6 * e, pitch: 0.9 + 0.3 * k });   // 收鍊：越收越緊
        if (rnd() < dt * 60 * k) suck(L.x, L.y, L.z, 1, 0.9, 1.8, W_HOT, 0.09);
      }
      // 鎖鏈的樣子：繃直；長度不變，鍊環往提燈捲；每一拍整張網閃一下
      for (i = 0; i < n; i++) {
        nd = N[i]; b = nd.beam;
        if (!b || nd.st !== 2) continue;
        b.sag = 0.32 * (1 - smooth(0, 0.5, tt)); b.wob = 0.12 - 0.1 * smooth(0, 0.45, tt); b.width = 0.36 - 0.05 * sk;
        b.bright = 2.0 - 0.5 * kin + 1.0 * e + 1.0 * d.pulse;       // 收鍊時整體不要太亮：太亮會糊成一條白線，看不出亮段在跑
        b.flow = 0.3 - 0.2 * kin;                                   // 收鍊時把另一種流光收掉，免得兩種速度的光混在一起看不出鍊環在捲
        // 收鍊：平常幾乎不動，每一拍被扯一下；開始收鍊後很快加速到定速，一路捲到引爆
        b.scroll = Math.min(3.5, 0.15 + 1.9 * d.pulse + W_REEL * kin);
        b.marq = 0.2 + 0.3 * d.pulse + 0.8 * kin;
      }

      // ---- 收鍊的最後一段：四周與地上的光被吸進提燈，越吸越快，剛好在引爆的那一刻吸到底 ----
      if (ki > 0) {
        if (d.step < 1) {
          d.step = 1;
          fx.gather(L.x, L.y, L.z, 3.4, W_IMPLODE, W_HOT, 46, { size: 0.13 });
          fx.gather(m.x, 0.08, m.z, 6.5, W_IMPLODE, [0.6, 1.8, 2.6], 40, { flat: true, ty: L.y, size: 0.16 });
          sfx.play('suck', L); sfx.drop(sh, 'hum', 0.4);
        }
        if (d.step < 2 && ki >= 0.5) { d.step = 2; fx.gather(L.x, L.y, L.z, 2.4, W_IMPLODE * 0.5, W_WHITE, 30, { size: 0.12 }); }
        suck(L.x, L.y, L.z, Math.round(dt * 280 + rnd()), 1.8, 4.6, W_HOT, 0.15);
        if (rnd() < dt * 40) {                                                     // 地上的冷光也貼著地面被吸過來
          var ga = rnd() * TAU, gr = 3 + rnd() * 3, gl = 0.26;
          fx.emit(m.x + Math.cos(ga) * gr, 0.08, m.z + Math.sin(ga) * gr, -Math.cos(ga) * gr / gl, (L.y - 0.08) / gl, -Math.sin(ga) * gr / gl, gl, 0.3, 0.06, 0.6, 1.8, 2.6, fx.S.GLOW, 0, 0, 0.05, 0, 0, 0, 0, 0.3, 0.8);
        }
        G.shake = Math.max(G.shake, 0.1 + 0.16 * ki);
      }
      // 提燈的亮度（wraith.js 讀 m.data.charge）、舉燈的姿勢（m.data.pull）、鏡頭、調色、慢動作
      m.data.charge = (n ? 0.12 * Math.min(1, t / W_T0) + 0.6 * e + 0.25 * d.pulse : 0.3) + 1.1 * ki;
      m.data.pull = n ? sk : smooth(0, 1, ki);
      sh.camK = 0.6 + 0.45 * e + 0.3 * ki;
      var dk = Math.max(0.45 * e, 0.9 * ki), g0 = SHOWS.wraith.grade;                 // 越收越暗，最後暗到只剩提燈和鎖鏈
      sh.grade[0] = g0[0] - 0.3 * dk; sh.grade[1] = g0[1] - 0.35 * dk; sh.grade[2] = g0[2] - 0.35 * dk; sh.grade[3] = g0[3] + 0.38 * dk;
      var slow = Math.max(0.4 * e, 0.45 * ki);
      if (slow > 0) G.fieldK = Math.min(G.fieldK, 1 - slow);

      // ---- 引爆：收到底的那一刻，怪物、鎖鏈、提燈同一瞬間炸開 ----
      if (t >= d.tEnd) {
        for (i = 0; i < n; i++) {
          nd = N[i]; P = nd.p; nd.st = 3;
          fx.glow(P.x, P.y, P.z, 0.7, 3.6, 0.3, W_WHITE);
          fx.nova(P.x, P.y, P.z, 2.4, [0.8, 2.2, 3.2], { grav: -0.5 });
          fx.burst(P.x, P.y, P.z, 26, 3, 10, 0.6, 0.085, W_HOT, 3, 0.04, 1);
          for (j = 0; j < 7; j++) fx.emit(P.x, P.y, P.z, (rnd() - 0.5) * 5, 1 + rnd() * 4, (rnd() - 0.5) * 5, 0.5 + rnd() * 0.3, 0.3, 0.04, 1.0, 2.6, 3.4, fx.S.STAR, 3, 1.2);
          if (P.y < 1.8) fx.groundBurst(P.x, P.z, 3, W_GND, { n: 0.7 });
          sfx.play('ghost.pop', P);
          if (nd.v.id === nd.id) payVictim(sh, nd.v);
          else { tally(sh, { hw: [[P.x, P.y, P.z]] }, nd.odds); }   // 已經離場：照樣派彩
          // 鎖鏈：整條亮一下、碎成光點
          if ((b = nd.beam)) {
            b.life = b.age + 0.16; b.bright += 2.5; b.marq = 1.6; b.sag = 0;
            var src2 = nd.parent < 0 ? L : N[nd.parent].p, cn = Math.min(14, Math.max(4, Math.round(src2.distanceTo(P) * 1.6)));
            for (j = 0; j < cn; j++) { V3.copy(src2).lerp(P, (j + 0.5) / cn); fx.burst(V3.x, V3.y, V3.z, 2, 1, 4.5, 0.45, 0.07, W_HOT, 3, 0.03); }
            sfx.play('chain.shatter', V3);
          }
        }
        fx.glow(L.x, L.y, L.z, 1.6, 9.5, 0.42, [1.6, 3.8, 5.2]);
        fx.glow(L.x, L.y, L.z, 0.8, 4.2, 0.2, [3.0, 5.0, 6.0]);
        fx.nova(L.x, L.y, L.z, 6.2, [0.9, 2.4, 3.4], { n: 1.2, grav: -0.4 });
        fx.groundBurst(m.x, m.z, 9.5, [0.35, 1.0, 1.6], { n: 1.1 });
        fx.burst(L.x, L.y, L.z, 70, 4, 16, 0.9, 0.1, W_HOT, 4, 0.05, 1.5);
        for (j = 0; j < 18; j++) fx.emit(L.x, L.y, L.z, (rnd() - 0.5) * 9, rnd() * 7, (rnd() - 0.5) * 9, 0.6 + rnd() * 0.5, 0.36, 0.04, 1.2, 2.8, 3.6, fx.S.STAR, 4, 1.0);
        S.flash(0.4, 0.8, 1.0, 0.55);
        sfx.play('ghost.blast', L); sfx.drop(sh, 'reel', 0.05); sfx.drop(sh, 'hum', 0.1); sfx.duck(-8, 1.2);
        G.shake = Math.max(G.shake, 0.8);
        fx.hitFlash(1.2);
        m.data.pull = 0;
        finish(sh);
        return true;
      }
      return false;
    }
  };

  /* ---------- 古樹人「根脈纏繞」 ----------
   *   雙掌貼地 → 荊棘一圈圈往外竄（每一圈有幾根特別高、特別長的高藤）→ 每個受害者一條貼地竄過去的魔藤
   *   大部分的受害者：被藤籠纏住（飛著的被扯下來）、吸乾
   *   其中三隻（兩大一小：山丘巨人、月夜狼人、雞蛇、黑袍幽魂、石像鬼、貪婪寶箱算大的）：魔藤竄到腳下，一根高藤由下往上把牠貫穿、舉到半空 ——
   *     背朝下躺著掛在藤上（從背後刺進去、從正面穿出來），傷口一陣一陣地噴血、每噴一次抽一下，越來越弱、癱軟，被吸乾後就掛在藤上化成灰
   * 派彩的時間點：每隻受害者被吸乾的那一刻；最後古樹人自己拿剩下的倍率。
   * 被貫穿的怪物怎麼算錢：總倍率付得起的，拿牠自己的倍率（跟藤籠裡的一樣，身上飄贏分）；
   *   付不起的大傢伙（古樹人的總倍率常常只有 12～20 倍，巨人自己就 40 倍）照樣貫穿，只從 T 裡分一小份、不飄贏分 —— 總派彩不變。 */
  /* 一圈圈往外竄的荊棘：半徑、根數、大小 */
  var BRAMBLE = [[3.4, 7, 1.25], [6.8, 9, 1.05], [10.5, 11, 0.9]], VINE_SPEED = 17;
  /* 會被高藤貫穿的怪物：[俯仰, 側翻, 大型?]。前兩個是「背朝下躺著」軀幹要怎麼轉（弧度）：
   *   站著的（正面朝前）往後仰倒 90°；橫著的（背朝上）側翻 180° 變成肚子朝天；書本來就是封皮朝下、書頁朝上，不用轉。
   * 高藤由下往上刺，所以都是從背後刺進去、從正面穿出來。妖精太小（掛在藤上看不到）、古龍和九頭蛇太大，都不挑 */
  var SKEWER = {
    giant: [-1.5708, 0, 1], werewolf: [-1.5708, 0, 1], wraith: [-1.5708, 0, 1], chest: [-1.5708, 0, 1], cockatrice: [0, 3.1416, 1], gargoyle: [0, 3.1416, 1],
    brownie: [-1.5708, 0, 0], owl: [0, 3.1416, 0], book: [0, 0, 0]
  };
  var IMP_SLOTS = [1, 1, 0];       // 一場貫穿幾隻、各是大的（1）還是小的（0）：兩大一小。場上哪一種不夠，就用另一種補
  /* 血的顏色（不透明的粒子，不發光）。幽魂沒有血肉，噴的是魂光；書噴的是墨水 */
  var BLOOD = [0.5, 0.012, 0.01], GORE = { wraith: [0.2, 0.62, 0.95], book: [0.1, 0.06, 0.4] };
  /* 一陣血從傷口噴出來：k = 力道，c = 血色，s = 規模（跟著體型）。血珠被重力拉成弧線、落地濺開，外加一小團血霧，地上留一灘 */
  function spurt(x, y, z, k, c, s) {
    var fx = SG.fx, i, a, sp, n = Math.round(16 * k + 5 * s);
    // 噴出來的血絲：往上、往四周噴，沿著飛的方向拉長，被重力拉成弧線
    for (i = 0; i < n; i++) {
      a = rnd() * TAU; sp = (0.4 + rnd() * 2.2) * (0.5 + 0.5 * k) * s;
      fx.emit(x + Math.cos(a) * 0.08 * s, y, z + Math.sin(a) * 0.08 * s, Math.cos(a) * sp, (1.6 + rnd() * 3.6) * (0.45 + 0.55 * k) * Math.sqrt(s), Math.sin(a) * sp,
        0.7 + rnd() * 0.5, (0.11 + rnd() * 0.1) * s, 0.07 * s, c[0], c[1], c[2], fx.S.SPARK, 11, 0.3, 0.05, 3.5, 0, 0, 0, 0.02, 0.5);
    }
    // 一小團血霧
    for (i = 0; i < 2 + Math.round(k); i++) {
      fx.emit(x, y, z, (rnd() - 0.5) * 1.2 * s, (0.6 + rnd() * 1.2) * k, (rnd() - 0.5) * 1.2 * s, 0.4 + rnd() * 0.25, 0.3 * s, (0.8 + rnd() * 0.5) * s * (0.6 + 0.4 * k),
        c[0] * 0.7, c[1] * 0.7, c[2] * 0.7, fx.S.SMOKE, 3, 1.5, 0, 0.45, 0, undefined, (rnd() - 0.5) * 2, 0.12, 1.2);
    }
    // 地上的一灘
    a = rnd() * TAU; sp = rnd() * 0.7 * s;
    fx.emit(x + Math.cos(a) * sp, 0.035, z + Math.sin(a) * sp, 0, 0, 0, 3.2 + rnd(), 0.35 * s, (0.9 + rnd() * 0.5) * s, c[0] * 0.2, c[1] * 0.2, c[2] * 0.2, fx.S.SMOKE, 0, 0, 0, 0.75, true, undefined, 0, 0.15, 0.7);
  }
  /* 受光的 3D 血（blood.js）。幽魂沒有血肉、噴的是魂光，還是用上面的 spurt；書噴的是墨水（一樣是液體）。
   * 刺穿的那一下：藤穿出來的地方炸開一把血珠和細細的血霧，緊接著第一道血柱；身體底下開始往下淌（一開始是一道細流，越來越稀，變成一滴一滴）。
   * 之後每一陣是一道動脈噴射：往上、偏向畫面的左或右噴（從側面看得到血柱的弧線），方向每陣微微擺動，越來越弱 */
  function bleedStart(I, pin, bs) {
    var BL = SG.blood, col = I.liq, ce = SG.cam.matrixWorld.elements;
    var side = rnd() < 0.5 ? -1 : 1, a = (rnd() - 0.5) * 1.1, rx = ce[0] * side, rz = ce[2] * side, rl = Math.hypot(rx, rz) || 1;
    var fx = ce[8], fz = ce[10], fl = Math.hypot(fx, fz) || 1;       // 往鏡頭的方向（水平）
    rx /= rl; rz /= rl; fx /= fl; fz /= fl;
    // 噴的方向：往畫面的左或右、稍微朝鏡頭（往後噴的會被身體擋住）
    var jx = rx * Math.cos(a) - rz * Math.sin(a) + fx * 0.45, jz = rx * Math.sin(a) + rz * Math.cos(a) + fz * 0.45, jl = Math.hypot(jx, jz);
    I.jd = [jx / jl, 0, jz / jl];
    // 傷口開在身體朝鏡頭的那一面、偏上（開在身體中心會整個藏在怪物的模型裡面）
    I.wound = function (out) { return out.set(I.x + (fx * 0.8 + I.jd[0] * 0.3) * I.rad, pin.y + I.rad * 0.45, I.z + (fz * 0.8 + I.jd[2] * 0.3) * I.rad); };
    I.wound(V3);
    BL.splash(V3.x, V3.y, V3.z, { dir: [I.jd[0] * 0.5 + fx * 0.4, 1, I.jd[2] * 0.5 + fz * 0.4], cone: 1.0, n: Math.round(44 * bs), v: 5.5 * Math.sqrt(bs), r: 0.03 * bs, col: col });
    BL.splash(V3.x, V3.y, V3.z, { dir: [fx * 0.5, 1, fz * 0.5], cone: 1.4, n: Math.round(34 * bs), v: 7, r: 0.012 * bs, col: col });
    bleedPulse(I, 1.3, bs);
    I.drip = BL.drip(function (out) { return out.set(I.x + fx * I.rad * 0.45, pin.y - I.rad * 0.72, I.z + fz * I.rad * 0.45); }, { rate: 30 * bs, r: 0.015 * Math.sqrt(bs), spread: 0.22 * bs, link: 0.85, col: col });
  }
  function bleedPulse(I, k, bs) {
    var w = (rnd() - 0.5) * 0.6, ca = Math.cos(w), sa = Math.sin(w), up = 1.1 + 0.5 * rnd();
    SG.blood.jet(I.wound, { dir: [I.jd[0] * ca - I.jd[2] * sa, up, I.jd[0] * sa + I.jd[2] * ca], v: (3 + 1.4 * k) * Math.sqrt(bs), dur: 0.15 + 0.1 * k,
      r: 0.03 * bs * (0.6 + 0.4 * k), col: I.liq });
    I.wound(V3);
    SG.blood.splash(V3.x, V3.y, V3.z, { dir: [0, 1, 0], cone: 1.2, n: Math.round(6 * bs * k), v: 3.5, r: 0.014 * bs, col: I.liq });
  }
  /* 藤上的血：從身體底下到藤尖裹著血，身體下方的血痕越淌越長（模型座標，給 stepRoots 寫進 aBld） */
  function spikeBlood(I, pin, a) {
    var R = I.root, s = R.s, y0 = -T_BURY * s * (1 - Math.max(0, rootK(R)));
    R.bld = R.bld || [0, 0, 0, 0]; R.blc = I.liq;
    R.bld[0] = (pin.y - I.rad * 0.65 - y0) / s; R.bld[1] = T_TOP + 0.1; R.bld[2] = Math.min(1.4, a * 1.1) / s; R.bld[3] = smooth(0, 0.12, a);
  }
  var IMP_H = [2.9, 2.3, 3.4],     // 被舉到多高（身體中心離地幾公尺），三隻錯開
    IMP_RISE = 0.26,               // 高藤幾秒竄到頂（要快：是「刺」不是「長」）
    IMP_HOLD = 1.6;                // 貫穿之後掛多久才被吸乾（這段時間傷口一陣一陣地噴血）
  SHOWS.dryad = SHOWS.treant = {
    title: '根脈纏繞', grade: [0.6, 1.18, 0.58, 0.5], camK: 0.5,
    start: function (sh) {
      var m = sh.m, G = SG.game, d = sh.data, minSelf = Math.round(m.def.odds * 0.4), i;
      initRoots();
      d.ev = []; d.slam = false; d.beams = [];
      // ---- 先挑要被高藤貫穿的：兩大一小。優先挑在畫面裡、離古樹人有一段距離的（太近會被牠自己擋住），彼此隔開一點 ----
      var cands = [], picks = [], PM = cam.project2(m.x, 2.6, m.z, []);
      G.near(m.x, m.z, 15).forEach(function (v) {
        var sk = SKEWER[v.def.key];
        if (!sk || v === m) return;
        var P = cam.project2(v.x, 3, v.z, []), dd = Math.hypot(v.x - m.x, v.z - m.z);
        cands.push({ v: v, big: sk[2], sc: (P[0] > 130 && P[0] < 1150 ? 0 : -5) - Math.abs(dd - 6.5) * 0.25 - (dd < 3.4 ? 3 : 0)
          - (Math.abs(P[0] - PM[0]) < 120 && Math.abs(P[1] - PM[1]) < 130 ? 4 : 0) + rnd() * 1.5 });      // 舉起來之後會跟古樹人疊在一起（在牠正前方、正後方）：扣分
      });
      cands.sort(function (p, q) { return q.sc - p.sc; });
      function clear(c, gap) { return picks.indexOf(c) < 0 && !picks.some(function (o) { return Math.hypot(o.v.x - c.v.x, o.v.z - c.v.z) < gap; }); }
      IMP_SLOTS.forEach(function (big) {
        for (i = 0; i < cands.length; i++) if (cands[i].big === big && clear(cands[i], 3.2)) { picks.push(cands[i]); return; }
      });
      for (i = 0; i < cands.length && picks.length < IMP_SLOTS.length; i++) if (clear(cands[i], 2.6)) picks.push(cands[i]);   // 大的（或小的）不夠：用另一種補
      // ---- 派彩：付得起的拿自己的倍率；付不起的先記著，等藤籠的受害者挑完，再從剩下的倍率裡各分一小份 ----
      var budget = sh.T - minSelf, own = 0, cast = d.cast = [];
      picks.forEach(function (c, j) {
        var v = c.v, o = v.def.odds, fit = o <= budget;
        if (fit) { budget -= o; own += o; }
        v.held = true; sh.victims.push(v);
        cast.push({ v: v, id: v.id, pay: fit ? o : -1, quiet: !fit, pi: j });
      });
      // 其餘的：魔藤伸得到大半個中庭，地上走的、天上飛的都抓（飛的會被扯下來），纏進藤籠
      take(sh, G.near(m.x, m.z, 16), 10, minSelf + own);
      var pool = sh.T - own;
      for (i = picks.length; i < sh.victims.length; i++) { pool -= sh.victims[i].def.odds; cast.push({ v: sh.victims[i], id: sh.victims[i].id, pay: sh.victims[i].def.odds, quiet: false, pi: -1 }); }
      cast.forEach(function (c) { if (c.pay < 0) { c.pay = pool > 1 ? Math.max(1, Math.floor(pool * 0.2)) : 0; pool -= c.pay; } });
      sh.victims.forEach(function (v) { v.data.slow = 0.3; });          // 察覺不對勁、慢了下來（也免得魔藤還沒竄到就走出場外）
      sfx.play('treant.groan', { x: m.x, y: m.y + 3, z: m.z }); sfx.play('root.grow', { x: m.x, y: 1, z: m.z, gain: 0.8, pitch: 0.95 });
    },
    /* 表演被中斷時（古樹人提早離場）：還活著、掛在高藤上的放下來，高藤縮回去 */
    cleanup: function (sh) {
      (sh.data.ev || []).forEach(function (e) {
        var v = e.v, I = e.imp;
        if (I && I.drip) { I.drip.stop(); I.drip = null; }
        if (!I || !I.pin || !v.active || v.id !== e.id || v.state !== 0 || v.data.pin !== I.pin) return;
        v.data.pin = null;
        if (I.root.used) I.root.hold = Math.max(0, I.root.t - I.root.rise);
      });
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, C = m.C, hitK = C.actHit || 0.6, tSlam = 0.95, L = SG.env.hitLight;
      pose(m, sh.t < tSlam ? sh.t / tSlam * hitK : Math.min(hitK + 0.06, hitK + (sh.t - tSlam) * 0.3));
      if (!d.slam && sh.t >= tSlam) {
        d.slam = true;
        // 古樹人從雙掌間發藤，樹精的雙手在半空，以獨立地面掛點定位。只在發力時取一次。
        var origin = C.rootOrigin(m.inst, true, V1), sx = origin.x, sz = origin.z, W = SG.CFG.world;
        d.o = new THREE.Vector3(sx, 0.14, sz);
        fx.shock(sx, sz, 15, vine(0.9));
        fx.glow(sx, 0.8, sz, 1.5, 7.5, 0.45, vine(1.5));
        // 從發藤點向外漫開的綠光
        fx.emit(sx, 0.07, sz, 0, 0, 0, 2.8, 5, 32, VINE[0] * 0.07, VINE[1] * 0.07, VINE[2] * 0.07, fx.S.GLOW, 0, 0, 0, 0, true, 0, 0, 0.12, 1.2);
        G.shake = Math.max(G.shake, 1.3);
        sfx.play('slam', { x: sx, y: 0, z: sz }); sfx.play('boom', { x: sx, y: 0, z: sz, gain: 0.7 }); sfx.duck(-6, 1.5);
        S.flash(0.35, 1.0, 0.3, 0.22);
        growRoots(sx, sz, 1.05 * m.size, 5, 2.3);            // 地面起點的小圈，避免遮住施法者
        sfx.play('rumble', { x: sx, y: 0, z: sz });
        // 荊棘一圈圈往外竄，蓋住大半個中庭（不要長到露台上或牆裡）。每三根有一根是高藤：又高又長、歪歪斜斜地刺向半空
        BRAMBLE.forEach(function (q) {
          var off = rnd() * TAU, tallAt = Math.floor(rnd() * 3);
          for (var i = 0; i < q[1]; i++) {
            var a = off + (i + rnd() * 0.6) / q[1] * TAU, rr = q[0] * (0.85 + rnd() * 0.3), x = sx + Math.cos(a) * rr, z = sz + Math.sin(a) * rr;
            if (z > W.zNear + 0.5 || z < W.zFar - 2 || Math.abs(x) > G.barrierX(z) + 0.5) continue;
            if (i % 3 === tallAt) growSpike(x, z, q[2] * (0.62 + rnd() * 0.4), 1.6 + rnd() * 0.5, rr / VINE_SPEED, rnd() * TAU, 0.36, 0.34);
            else growRoots(x, z, q[2] * (0.8 + rnd() * 0.5), 1, 1.5 + rnd() * 0.5, rr / VINE_SPEED, Math.PI - a + (rnd() - 0.5) * 1.2);
          }
        });
        // 每個受害者一條貼地竄過去的魔藤。要被貫穿的：藤只竄到牠腳下，接著從那裡往上刺
        d.cast.forEach(function (c) {
          var v = c.v, tt = 0.1 + Math.hypot(v.x - sx, v.z - sz) / VINE_SPEED;
          var e = { v: v, id: c.id, odds: c.pay, quiet: c.quiet, t: sh.t + tt, st: 0, imp: c.pi >= 0 ? { h: IMP_H[c.pi % 3], sk: SKEWER[v.def.key], blood: GORE[v.def.key] || BLOOD,
            liq: !SG.blood ? null : v.def.key === 'wraith' ? SG.blood.SOUL : v.def.key === 'book' ? SG.blood.INK : SG.blood.BLOOD } : null };
          e.beam = fx.beam({ a: d.o, b: function (o) {
            if (!e.imp) return center(v, o);
            if (e.imp.base) return o.copy(e.imp.base);
            center(v, o); o.y = 0.16; return o;
          }, color: VINE, width: 0.78, life: 99, type: 3, wob: 0.42, grow: tt, bright: 1.6 });
          d.ev.push(e); d.beams.push(e.beam);
        });
      }
      var open = 0;
      d.ev.forEach(function (e) {
        var v = e.v, I = e.imp, i, k, a, r, tt;
        if (e.st === 2) {
          // 已經被吸乾、還掛在高藤上化成灰的：跟著藤尖微微起伏
          if (I && I.pin && v.active && v.id === e.id && v.data.pin === I.pin) {
            I.pin.y = spikeTip(I.root) - I.above; v.hitT = Math.max(v.hitT, 0.15);
            if (I.liq) { spikeBlood(I, I.pin, sh.t - I.tHit); return; }
            if (rnd() < dt * 9) fx.emit(I.x + (rnd() - 0.5) * 0.2, I.pin.y - I.rad * 0.7, I.z + (rnd() - 0.5) * 0.2, 0, -0.3, 0, 0.7 + rnd() * 0.3, 0.08 + 0.06 * I.rad, 0.05,
              I.blood[0], I.blood[1], I.blood[2], fx.S.SPARK, 9, 0.2, 0.06, 3.5, 0, 0, 0, 0.03, 0.5);
          }
          if (I && I.drip) { I.drip.stop(); I.drip = null; }                  // 化成灰了（或被放下來）：不再滴
          return;
        }
        open++;
        if (v.id !== e.id) {                        // 這隻已經離場（怪物的欄位換成別隻了）：照樣派彩，不演
          tally(sh, { hw: [[d.o.x, 1, d.o.z]] }, e.odds);
          e.st = 2; e.imp = null; e.beam.life = Math.min(e.beam.life, e.beam.age + 0.3);
          return;
        }
        if (e.st === 0) {
          if (sh.t < e.t) return;
          e.t = sh.t; e.y0 = v.y;
          if (I && v.active && v.state === 0) {
            // ---- 貫穿：高藤從腳下往上刺 ----
            center(v, V1);
            I.x = V1.x; I.z = V1.z; I.y0 = V1.y; I.rad = v.hw[0] ? v.hw[0][3] : 0.3;
            I.hv = SG.clamp(Math.max(I.h + I.rad * 0.8, V1.y + 0.9), 2.0, 4.6);   // 身體中心最後停在多高（個頭大的、本來就飛得高的，再往上頂一截）
            I.above = I.rad + 0.45 + 0.3 * rnd();                                 // 藤尖從身體中心再往上穿出多少
            I.flip = 0.2 + I.rad * 0.3;                                           // 幾秒翻成背朝下（個頭大的慢一點）
            I.root = growSpike(V1.x, V1.z, (I.hv + I.above) / T_TOP, IMP_HOLD + (v.C.dieDur || [0.9, 1.3, 1.9, 2.4][v.def.tier]) + 0.5, 0, rnd() * TAU, IMP_RISE + I.rad * 0.08, 0,
              SG.clamp(0.7 + I.rad * 1.5, 1, 2.2));                               // 個頭越大，藤越粗
            if (I.root) {
              e.st = 3;
              r = T_BASE * I.root.s * I.root.w;
              I.base = new THREE.Vector3(V1.x + Math.cos(I.root.yaw) * r, 0.16, V1.z - Math.sin(I.root.yaw) * r);
              v.data.slow = 1e-4;                   // 釘在原地（不能給 0：0 會被當成沒設）。走到路徑盡頭會被收走，掛在藤上的不能再往前挪
              fx.groundBurst(V1.x, V1.z, 2.0, VINE, { n: 0.7 });
              return;
            }
          }
          e.imp = I = null;                         // 不貫穿（或高藤用完了）：用藤籠
          e.st = 1;
          var s = e.s = SG.clamp((v.C.height || 1.5) * v.size / 1.75, 0.5, 2.3);
          growRoots(v.x, v.z, s, 3, 0.95);
          freeze(v, [0.55, 1.2, 0.45], 0.65);
          center(v, V1);
          fx.groundBurst(v.x, v.z, 1.8 * s, VINE, { n: 0.7 });
          fx.glow(V1.x, V1.y, V1.z, 0.5 * s, 3.0 * s, 0.4, vine(1.4));
          fx.smoke(v.x, 0.1, v.z, 4, 1.6, 0.8 * s, [0.10, 0.11, 0.08], 0.45, 0.9, 1.2);
          fx.burst(v.x, 0.2, v.z, 12, 2, 6, 0.6, 0.07, vine(1.3), 9, 0.03, 3);
          sfx.play('cage', { x: v.x, y: 0.5, z: v.z });
        } else if (e.st === 1) {
          k = (sh.t - e.t) / 0.8;
          // 地上的被舉起來一點；飛著的被扯到地面的藤籠裡
          v.lift = v.fly ? -Math.max(0, e.y0 - (0.4 * e.s + 0.15)) * smooth(0.05, 0.55, k) : 0.45 * smooth(0, 0.5, k);
          if (rnd() < dt * 24) {                    // 藤籠裡往上飄的光點
            a = rnd() * TAU; r = (0.3 + rnd() * 0.7) * e.s;
            fx.emit(v.x + Math.cos(a) * r, 0.1 + rnd() * e.s, v.z + Math.sin(a) * r, 0, 0.8 + rnd() * 1.2, 0, 0.7 + rnd() * 0.5, 0.13, 0.02, VINE[0] * 1.3, VINE[1] * 1.3, VINE[2] * 1.3, 0, -0.3, 0.4);
          }
          if (k >= 1) e.st = 4;
        } else if (e.st === 3) {
          var R = I.root, tip = spikeTip(R), cy = tip - I.above, pin = I.pin, bs = 0.6 + I.rad * 1.3, bc = I.blood;
          if (!pin) {
            if (tip < I.y0 - I.rad * 0.8 && R.t < R.rise) return;              // 藤尖還沒刺到
            // 刺穿的那一刻：整隻被頂得往上一跳，血和碎光從身體正面噴出來
            pin = I.pin = v.data.pin = { x: I.x, y: I.y0, z: I.z, k: 0, rx: 0, rz: 0, still: 0 };
            I.tHit = sh.t; I.tw = 0.3; I.gl = 0; I.sag = [(rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3];
            v.data.slow = 1e-4; v.act = 0; v.actCD = 99;                       // 釘住了：不再往前挪，也不會在半空中做牠平常的特殊動作
            kit.tint(v.inst, 1.05, 1.45, 0.9, 0.5);                            // 被魔藤的光映亮（藤籠是把怪物壓暗，掛在半空的要反過來：暗了就看不到）
            v.hitT = 1; v.kickV += 7; v.lift = 0;
            fx.glow(I.x, I.y0, I.z, 0.4 * bs, 2.6 * bs, 0.22, vine(1.9));
            fx.nova(I.x, I.y0, I.z, 1.3 * bs, vine(1.3), { n: 0.6, up: 1.5 });
            fx.burst(I.x, I.y0 + I.rad * 0.5, I.z, 18, 2, 8, 0.5, 0.07, vine(1.6), 9, 0.03, 4);
            for (i = 0; i < 6; i++) fx.emit(I.x, I.y0 + I.rad * 0.5, I.z, (rnd() - 0.5) * 3, 2 + rnd() * 4, (rnd() - 0.5) * 3, 0.45 + rnd() * 0.3, 0.26, 0.04, VINE[0] * 1.8, VINE[1] * 1.8, VINE[2] * 1.8, fx.S.STAR, 6, 1.0);
            if (I.liq) bleedStart(I, pin, bs); else spurt(I.x, I.y0 + I.rad * 0.7, I.z, 1.5, bc, bs);
            G.shake = Math.max(G.shake, 0.35 + 0.5 * I.rad);
            fx.hitFlash(0.9);
            sfx.play('impale', { x: I.x, y: I.y0, z: I.z, gain: Math.min(1.3, 0.8 + 0.3 * I.rad) });
          }
          a = sh.t - I.tHit;
          var f = smooth(0, I.flip, a), limp = smooth(0.3, IMP_HOLD - 0.25, a);  // f：翻成背朝下；limp：從抽搐到癱軟
          pin.k = Math.min(1, a / 0.05); pin.still = 0.92 * limp;
          v.hitT = Math.max(v.hitT, 0.17);                                      // 身上一直帶著一層邊光，背後一團柔光：夜景裡才看得出掛在藤上的輪廓
          if ((I.gl -= dt) <= 0) {
            I.gl = 0.09; r = 1.5 + I.rad * 2.2;
            fx.emit(I.x, pin.y, I.z, 0, 0, 0, 0.3, r, r * 1.08, VINE[0] * 0.2, VINE[1] * 0.2, VINE[2] * 0.2, fx.S.GLOW, 0, 0, 0, 0, 0, 0, 0, 0.1, 1.6);
            // 傷口：藤穿出來的地方一直湧著血（受光的血由 blood.js 噴，這裡只給魂光）
            r = (0.45 + rnd() * 0.25) * I.rad + 0.12;
            if (!I.liq) fx.emit(I.x + (rnd() - 0.5) * 0.1, pin.y + I.rad * 0.72, I.z + (rnd() - 0.5) * 0.1, 0, 0.1, 0, 0.34, r, r * 1.3, bc[0] * 0.8, bc[1] * 0.8, bc[2] * 0.8, fx.S.SMOKE, 0.6, 0, 0, 0.7, 0, undefined, 0, 0.2, 1.0);
          }
          pin.y = Math.max(I.y0, cy);                                           // 先被刺穿，藤尖穿出去之後才被往上帶
          pin.rx = (I.sk[0] + I.sag[0]) * f + 0.06 * Math.sin(sh.t * 33) * (1 - limp);
          pin.rz = (I.sk[1] + I.sag[1]) * f + 0.05 * Math.sin(sh.t * 27 + 1) * (1 - limp);
          // 一陣一陣地噴血：每噴一次身體就抽一下，越來越弱、間隔越來越長
          if ((I.tw -= dt) <= 0) {
            k = 1 - 0.6 * limp;
            I.tw = 0.27 + 0.17 * limp + rnd() * 0.05;
            v.kickV += (3 + rnd() * 3) * k; v.hitT = Math.max(v.hitT, 0.2 + 0.4 * k);
            if (I.liq) bleedPulse(I, 1.15 * k, bs); else spurt(I.x, pin.y + I.rad * 0.7, I.z, 1.15 * k, bc, bs);
            fx.burst(I.x, pin.y, I.z, 3, 1, 3.5, 0.35, 0.05, vine(1.3), 7, 0.03, 0.5);
            sfx.play('spurt', { x: I.x, y: pin.y, z: I.z });
          }
          // 血順著藤往下滴（越來越稀：一道細流 → 一滴一滴）；藤上也滲著光
          if (I.liq) {
            spikeBlood(I, pin, a);
            if (I.drip) { I.drip.rate = (30 * (1 - limp) + 4) * bs; I.drip.link = 0.85 * (1 - limp); }
          } else if (rnd() < dt * 22) fx.emit(I.x + (rnd() - 0.5) * 0.22 * bs, pin.y - I.rad * 0.7, I.z + (rnd() - 0.5) * 0.22 * bs, (rnd() - 0.5) * 0.3, -0.3, (rnd() - 0.5) * 0.3, 0.7 + rnd() * 0.3, 0.085 * bs, 0.05 * bs,
            bc[0], bc[1], bc[2], fx.S.SPARK, 9, 0.2, 0.06, 3.5, 0, 0, 0, 0.03, 0.5);
          if (rnd() < dt * 8) fx.emit(I.x + (rnd() - 0.5) * 0.16, pin.y - I.rad * 0.5, I.z + (rnd() - 0.5) * 0.16, 0, -0.4, 0, 0.6 + rnd() * 0.3, 0.12, 0.03,
            VINE[0] * 1.4, VINE[1] * 1.4, VINE[2] * 1.4, 0, 6, 0.2);
          if (a >= IMP_HOLD) { e.st = 4; pin.still = 1; if (I.drip) { I.drip.rate = 3 * bs; I.drip.link = 0; } }
        }
        if (e.st === 4) {
          e.st = 2;
          // 吸乾：光點沿著藤流回古樹人身上
          center(v, V1); center(m, V2);
          for (i = 0; i < 10; i++) {
            tt = 0.35 + rnd() * 0.3;
            fx.emit(V1.x + (rnd() - 0.5) * 0.5, V1.y + (rnd() - 0.5) * 0.5, V1.z + (rnd() - 0.5) * 0.5, (V2.x - V1.x) / tt + (rnd() - 0.5) * 2, (V2.y - V1.y) / tt + rnd() * 2, (V2.z - V1.z) / tt + (rnd() - 0.5) * 2,
              tt, 0.2, 0.05, VINE[0] * 1.6, VINE[1] * 1.6, VINE[2] * 1.6, fx.S.GLOW, 4, 0, 0.02, 0, 0, undefined, 0, 0.1, 0.6);
          }
          payVictim(sh, v, e.odds, e.quiet);
          sfx.play('drain', { x: v.x, y: 1, z: v.z });
          e.beam.life = e.beam.age + 0.3;
        }
      });
      if (d.slam) {
        // 魔藤的光由下往上打在古樹人身上
        L.position.set(d.o.x, 1.3, d.o.z + 0.6); L.color.setRGB(0.28, 1.0, 0.22);
        fx.hitFlash(sh.t < tSlam + 0.15 ? 1.1 : 0.26);
        if (rnd() < dt * 40) { var a2 = rnd() * TAU, r2 = rnd() * 6; fx.emit(d.o.x + Math.cos(a2) * r2, 0.1, d.o.z + Math.sin(a2) * r2, 0, 0.8 + rnd(), 0, 1.2, 0.12, 0.02, VINE[0] * 1.2, VINE[1] * 1.2, VINE[2] * 1.2, 0, -0.2, 0.3); }
      }
      if (d.slam && !open && sh.t >= tSlam + 1.3) {
        if (!d.endT) d.endT = sh.t + 0.45;
        if (sh.t >= d.endT) {
          center(m, V1);
          fx.glow(V1.x, V1.y, V1.z, 1.2, 6, 0.4, vine(1.8));
          fx.nova(V1.x, V1.y, V1.z, 4, vine(1.2), { grav: -0.8, up: 0.5 });      // 吸飽了：滿身的綠光炸開、往上飄散
          S.flash(0.35, 1.0, 0.3, 0.26);
          sfx.play('magic.swell', { x: m.x, y: 2, z: m.z }); sfx.play('treant.groan', { x: m.x, y: m.y + 3, z: m.z, gain: 0.7, pitch: 0.9 });
          finish(sh);
          return true;
        }
      }
      return false;
    }
  };

  /* ---------- 山丘巨人「巨石骰寶」 ----------
   * 總倍率 T 拆成「兩顆點數骰的合計 × 倍數骰」：倍數骰六面是 ×2 ×3 ×4 ×5 ×6 ×10，倍率表裡每個 T 都拆得出來
   * （拆法不只一種時隨機挑），骰子只是把已經抽好的 T 演出來，期望報酬不變。
   *   第一棍：砸地，兩顆石骰從地裡震飛出來，翻滾、落地、滾兩圈停住，朝上的點數亮起；衝擊波把附近的怪物震暈
   *   第二棍：古銅的倍數骰飛得更高，落地後立在邊上搖晃（另一面常常就是 ×10），最後倒向結果那一面，算出總倍率
   *   第三棍：把三顆骰子砸碎，碎石的衝擊波把震暈的怪物掀飛、派彩 */
  var GMUL = [2, 3, 4, 5, 6, 10];
  function diceSplit(T) {
    var opts = [], best = null, bd = 1e9, s, j, w = 0, o = null;
    for (s = 2; s <= 12; s++) for (j = 0; j < GMUL.length; j++) {
      var v = s * GMUL[j];
      if (v === T) { var wt = GMUL[j] === 10 ? 0.6 : 1; opts.push([s, GMUL[j], wt]); w += wt; }
      if (Math.abs(v - T) < bd) { bd = Math.abs(v - T); best = [s, GMUL[j]]; }
    }
    if (opts.length) { var r = rnd() * w; for (j = 0; j < opts.length && !o; j++) { r -= opts[j][2]; if (r <= 0) o = opts[j]; } o = o || opts[opts.length - 1]; }
    else o = best;                                          // 表外的 T（測試用網址參數）：挑最接近的拆法
    s = o[0];
    var lo = Math.max(1, s - 6), hi = Math.min(6, s - 1), a = lo + Math.floor(rnd() * (hi - lo + 1));
    return { a: a, b: s - a, mul: o[1] };
  }
  // 三棍的時間；倍數骰：飛 G_AIR 秒、翻起 0.3 秒、在邊上搖晃 G_HANG 秒、倒下 0.23 秒、彈兩下 0.3 秒
  var G_S1 = 0.94, G_S2 = 3.0, G_AIR = 1.1, G_HANG = 0.75, G_REST = G_S2 + G_AIR + 0.3 + G_HANG + 0.23 + 0.3, G_TOT = G_REST + 0.25, G_S3 = G_TOT + 0.6;
  // 巨人的動作進度（act 0..1）：0.55 = 樹幹舉到最高、0.68 = 砸到地面；從 0.73 倒回 0.57 = 把樹幹重新提起來
  var G_POSE = [[0, 0], [0.82, 0.55], [G_S1, 0.68], [G_S1 + 0.5, 0.73], [G_S2 - 0.7, 0.57], [G_S2 - 0.12, 0.555], [G_S2, 0.68], [G_S2 + 0.5, 0.73],
    [G_S2 + 1.6, 0.88], [G_S3 - 0.8, 0.88], [G_S3 - 0.13, 0.57], [G_S3, 0.68], [G_S3 + 0.55, 0.74], [G_S3 + 1.5, 0.95]];
  var G_GOLD = [3.0, 1.8, 0.6], G_STONE = [2.4, 1.6, 0.8], G_RED = [2.8, 0.7, 0.35], G_DUST = [0.16, 0.14, 0.12];
  function giantK(t) {
    for (var i = 1; i < G_POSE.length; i++) if (t < G_POSE[i][0]) { var a = G_POSE[i - 1], b = G_POSE[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); }
    return G_POSE[G_POSE.length - 1][1];
  }
  /* 樹幹砸地：k = 規模（0..1）；回傳砸到的位置 */
  function giantSlam(m, k) {
    var fx = SG.fx, G = SG.game, p = anchor(m, 'club', new THREE.Vector3());
    fx.shock(p.x, p.z, 6 + 6 * k, [2.4, 1.4, 0.5]);
    fx.glow(p.x, 0.5, p.z, 1.2, 3.5 + 2.5 * k, 0.3, [3.0, 1.8, 0.7]);
    fx.smoke(p.x, 0.2, p.z, 5 + 5 * k, 3, 1.4 + 0.4 * k, G_DUST, 0.5, 1.3, 1.7);
    G.shake = Math.max(G.shake, 0.6 + 1.4 * k);
    S.flash(1.0, 0.8, 0.5, 0.1 + 0.15 * k);
    sfx.play('slam', { x: p.x, y: 0, z: p.z, gain: 0.6 + 0.4 * k }); sfx.play('boom', { x: p.x, y: 0, z: p.z, gain: 0.3 + 0.5 * k });
    return p;
  }
  /* 骰子停住：朝上那一面亮起 */
  function diceReveal(die, c, big) {
    var fx = SG.fx, p = die.mesh.position, h = die.h;
    fx.glow(p.x, p.y + h + 0.1, p.z, 0.6 * h, (big ? 6 : 3.4) * h, big ? 0.5 : 0.35, c);
    fx.groundBurst(p.x, p.z, (big ? 4.5 : 2.8) * h, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], { n: 0.8 });
    for (var j = 0; j < (big ? 16 : 7); j++) fx.emit(p.x + (rnd() - 0.5) * h * 1.6, p.y + h, p.z + (rnd() - 0.5) * h * 1.6, (rnd() - 0.5) * 1.2, 1.5 + rnd() * (big ? 4 : 2.2), (rnd() - 0.5) * 1.2,
      0.7 + rnd() * 0.6, big ? 0.36 : 0.26, 0.04, c[0], c[1], c[2], fx.S.STAR, -0.3, 0.8, 0, 0, 0, rnd() * 1.5, 2, 0.1, 1.2);
    die.u.uHit.value.set(c[0] * 0.05, c[1] * 0.05, c[2] * 0.05, 1);
  }
  /* 骰子落地 / 翻倒碰地：塵土、貼地濺開的火星、震一下 */
  function diceThud(die, k) {
    var fx = SG.fx, p = die.mesh.position, h = die.h;
    fx.groundBurst(p.x, p.z, (1.6 + 1.6 * k) * h, [0.5 * k, 0.4 * k, 0.25 * k], { n: 0.5 });
    fx.smoke(p.x, 0.1, p.z, 2 + Math.round(4 * k), 1.6 * h, 0.9 * h, G_DUST, 0.42, 0.7, 1.2);
    fx.burst(p.x, 0.15, p.z, Math.round(5 + 8 * k), 1.5, 4 + 3 * k, 0.5, 0.05, [1.6, 1.1, 0.5], 10, 0.03, 2.5);
    SG.game.shake = Math.max(SG.game.shake, 0.12 + 0.4 * k);
    sfx.play(die.gold ? (k > 0.8 ? 'bronze.land' : 'bronze.thud') : (k > 0.5 ? 'dice.land' : 'dice.thud'), { x: p.x, y: p.y, z: p.z });
  }
  /* 骰子碎掉：石塊與金色碎光往外噴、地面的衝擊（塵土與貼地的火星） */
  function diceShatter(die, c) {
    var fx = SG.fx, p = die.mesh.position, h = die.h;
    fx.glow(p.x, p.y, p.z, 0.8 * h, 4.5 * h, 0.3, c);
    fx.burst(p.x, p.y, p.z, 26, 3, 10, 0.75, 0.09, c, 9, 0.03, 3);
    fx.smoke(p.x, 0.3, p.z, 6, 2.6 * h, 1.3 * h, G_DUST, 0.5, 1.2, 1.5);
    for (var j = 0; j < 14; j++) {                          // 碎石：會往下掉的暗色小塊
      var a = rnd() * TAU, sp = 2 + rnd() * 5;
      fx.emit(p.x + Math.cos(a) * h * 0.5, p.y + (rnd() - 0.3) * h, p.z + Math.sin(a) * h * 0.5, Math.cos(a) * sp, 2 + rnd() * 5, Math.sin(a) * sp,
        0.7 + rnd() * 0.4, 0.16 + rnd() * 0.14, 0.1, 0.05, 0.045, 0.04, fx.S.SMOKE, 14, 0.4, 0, 0.95, 0, rnd() * TAU, (rnd() - 0.5) * 12, 0.02, 1);
    }
    fx.shock(p.x, p.z, 6, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]);
    sfx.play(die.gold ? 'bronze.shatter' : 'dice.shatter', { x: p.x, y: p.y, z: p.z });
  }
  var GPR = [0, 0, 0, 0], GV = new THREE.Vector3();
  function popK(k) { k = Math.min(1, Math.max(0, k)); var x = k - 1; return 0.3 + 0.7 * (1 + 2.7 * x * x * x + 1.7 * x * x); }
  function hudText(g, text, x, y, s) {
    if (SG.bmf && SG.bmf.draw(g, text, x, y, 'win', s, 'center')) return;
    g.font = '800 ' + Math.round(60 * s) + "px 'Cinzel','Noto Serif TC',serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6 * s; g.strokeStyle = 'rgba(20,10,2,0.9)'; g.strokeText(text, x, y); g.fillStyle = '#ffd257'; g.fillText(text, x, y);
  }
  /* 2D 介面（overlay.js 每幀呼叫）：骰子頭上的點數、骰子群上方的算式與總倍率 */
  function giantHud(sh, g) {
    var d = sh.data, t = sh.t, i, k;
    if (!d.set) return;
    var fade = d.s3 ? 1 - SG.clamp((t - G_S3 - 0.12) / 0.3, 0, 1) : 1;
    for (i = 0; i < 3; i++) {
      var L = d.lab[i];
      if (L.t0 === undefined || t < L.t0 || fade <= 0) continue;
      var die = d.set.dice[i], p = die.mesh.position;
      cam.project2(p.x, Math.max(p.y, die.h) + die.h + 0.8 * d.sz, p.z, GPR);
      k = (t - L.t0) / 0.25;
      g.globalAlpha = fade * Math.min(1, k * 4);
      hudText(g, L.text, GPR[0], GPR[1], (i === 2 ? 0.66 : 0.52) * popK(k));
    }
    var hT = d.set.dice[2].plan && d.set.dice[2].plan.hangT;
    if (hT && t >= hT[0] - 0.1 && t < hT[1] + 0.23) {           // 倍數骰立在邊上：兩個候選倍數輪流閃，跟骰面的亮光同步
      var gd = d.set.dice[2], w = 0.5 + 0.5 * Math.sin((t - hT[0]) * 14), cf = [SG.dice.MULS.indexOf(d.split.mul), d.tease];
      for (k = 0; k < 2; k++) {                                // 字標在各自那一面的外側（骰子往左右倒，兩個字就一左一右）
        var wk = k ? 1 - w : w, n = SG.dice.faceDir(cf[k], gd.mesh.quaternion, GV);
        GV.multiplyScalar(gd.h + 0.9 * d.sz).add(gd.mesh.position);
        cam.project2(GV.x, GV.y + 0.5 * d.sz, GV.z, GPR);
        g.globalAlpha = 0.3 + 0.7 * wk; hudText(g, 'x' + SG.dice.MULS[cf[k]], GPR[0], GPR[1], 0.46 + 0.14 * wk);
      }
    }
    g.globalAlpha = 1;
    if (d.sumT === undefined || t < d.sumT) return;
    // 算式固定在畫面上方中央（像轉播的字卡）：鏡頭推得再近也不會壓到骰子；表演標題的橫幅 2.4 秒就收了，不會重疊
    // 規則是「點數合計 × 倍數」。算式分兩步寫：先「2+4=6」，倍數骰開出來再換成「6 x5」——
    // 寫成一行「2+4 x5」會被讀成先乘後加（= 22），跟總倍率對不上；金色筆刷字沒有括號可以用
    var x = SG.W / 2, y = 100, mulOn = d.mulT !== undefined && t >= d.mulT, sum = d.split.a + d.split.b;
    hudText(g, mulOn ? sum + ' x' + d.split.mul : d.split.a + '+' + d.split.b + '=' + sum, x, y, 0.6 * popK((t - (mulOn ? d.mulT : d.sumT)) / 0.25));
    if (d.totT !== undefined && t >= d.totT) hudText(g, '=x' + sh.T, x, y + 54, 0.98 * popK((t - d.totT) / 0.3));
  }

  /* ---------- 巨石骰寶的電影鏡頭 ----------
   * 每個段落一個機位（鏡頭位置、看的點、視角），用臨界阻尼的彈簧追過去——像攝影師推軌、搖臂，不會跳切：
   *   1 蓄力：低角度斜側面仰看巨人舉起樹幹      2 骰子飛出：跟著骰子往前推
   *   3 落地翻滾：搖臂升高，往下看點數亮起        4 倍數骰飛起：拉開，跟著往上搖
   *   5 立在邊上搖晃：特寫慢推、繞半圈、視角收窄  6 倒下開獎：搖臂升起，從上面看結果那一面
   *   7 拉開：三顆骰子跟算式一起入鏡              8 最後一棍：大全景                9 回到平常視角 */
  var CV = new THREE.Vector3(), CT = new THREE.Vector3(), CA = new THREE.Vector3(), CM = new THREE.Vector3();
  var H0 = G_S2 + G_AIR + 0.3, H1 = H0 + G_HANG, HF = H1 + 0.23;          // 倍數骰：開始搖晃、開始倒、倒到底
  function camSpring(p, v, to, om, dt) {
    var n = Math.max(1, Math.ceil(dt * om / 0.12)), h = dt / n;
    for (var s = 0; s < n; s++) { CA.subVectors(p, to).multiplyScalar(-om * om).addScaledVector(v, -2 * om); v.addScaledVector(CA, h); p.addScaledVector(v, h); }
  }
  function giantCam(sh, dt) {
    var d = sh.data, m = sh.m, t = sh.t, sz = d.sz, F = d.dir, Sd = d.side, Pc = d.Pc, Pg = d.rest[2], set = d.set, c = cineInit(sh, Pc), k, om = 3.0, fov = 40, i, n;
    if (c.side === undefined) c.side = (m.x - Pc.x) * Sd.x + (m.z - Pc.z) * Sd.z > 0 ? -1 : 1;   // 鏡頭偏向巨人的另一側，巨人不會擋住骰子
    CM.set((m.x + Pc.x) / 2, 0, (m.z + Pc.z) / 2);
    if (t < G_S1 + 0.1) {
      CV.copy(CM).addScaledVector(F, 9.5 * sz).addScaledVector(Sd, c.side * 2.6 * sz); CV.y = 3.0 * sz;
      CT.set(m.x, 2.3 * sz, m.z).lerp(CM, 0.25); om = 2.4; fov = 38;
    } else if (t < G_S1 + 1.0) {
      CA.set(0, 0, 0); n = 0;
      if (set) for (i = 0; i < 2; i++) if (set.dice[i].mesh.visible) { CA.add(set.dice[i].mesh.position); n++; }
      if (n) CA.multiplyScalar(1 / n); else CA.copy(Pc);
      CV.copy(Pc).addScaledVector(F, 9.5 * sz).addScaledVector(Sd, c.side * 1.4 * sz); CV.y = 3.2 * sz;
      CT.copy(Pc).lerp(CA, 0.3); CT.y = 2.6 * sz; om = 3.2; fov = 46;
    } else if (t < G_S2 - 0.1) {
      k = smooth(G_S1 + 1.0, G_S1 + 1.9, t);
      CV.copy(Pc).addScaledVector(F, (7.4 - 1.8 * k) * sz).addScaledVector(Sd, c.side * (1.2 - 0.9 * k) * sz); CV.y = (3.0 + 2.0 * k) * sz;
      CT.copy(Pc).addScaledVector(F, 0.3 * sz); CT.y = 0.5 * sz; om = 3.2; fov = 38;
    } else if (t < H0 - 0.15) {
      CA.copy(set && set.dice[2].mesh.visible ? set.dice[2].mesh.position : Pg);
      CV.copy(CM).lerp(Pg, 0.5).addScaledVector(F, 9.5 * sz).addScaledVector(Sd, c.side * 1.6 * sz); CV.y = 3.4 * sz;
      CT.copy(CM).lerp(Pg, 0.6).lerp(CA, 0.3); CT.y = 2.0 * sz + 0.45 * CA.y; om = 3.0; fov = 46;
    } else if (t < HF) {
      k = smooth(H0 - 0.15, HF, t);
      CV.copy(Pg).addScaledVector(F, (4.6 - 1.0 * k) * sz).addScaledVector(Sd, c.side * (-1.5 + 3.0 * k) * sz); CV.y = (3.3 - 0.3 * k) * sz;
      CT.copy(Pg); CT.y = 0.75 * sz; om = 3.4; fov = 40 - 9 * k;
    } else if (t < G_TOT + 0.45) {
      CV.copy(Pg).addScaledVector(F, 3.5 * sz); CV.y = 5.2 * sz;                 // 看的點在骰子頂面上方：骰子落在畫面中下，上方留給算式
      CT.copy(Pg).addScaledVector(F, 0.4 * sz); CT.y = 1.7 * sz; om = 4.6; fov = 36;
    } else if (t < G_S3 - 0.15) {
      CV.copy(Pc).addScaledVector(F, 7.6 * sz).addScaledVector(Sd, c.side * 0.8 * sz); CV.y = 4.0 * sz;
      CT.copy(Pc); CT.y = 1.2 * sz; om = 3.4; fov = 40;
    } else if (t < G_S3 + 0.45) {
      CV.copy(CM).addScaledVector(F, 11.5 * sz).addScaledVector(Sd, c.side * 1.5 * sz); CV.y = 5.4 * sz;
      CT.copy(CM); CT.y = 1.4 * sz; om = 3.2;
    } else {
      CV.copy(cam.base.position); cam.base.getWorldDirection(CA); CT.copy(CV).addScaledVector(CA, 20); om = 3.4; fov = 40;
    }
    cineStep(sh, dt, om, fov, t > 0.25 && t < G_S3 + 0.9, t < G_S3 + 0.45 ? sz : 0);
  }
  /* ---------- 電影鏡頭（表演共用） ----------
   * 表演每幀算出想要的機位（CV 鏡頭位置、CT 看的點、fov），cineStep 用臨界阻尼的彈簧追過去、藏起擋鏡頭的怪物；
   * sh.camShot 交給 S.update 套到鏡頭上（同時暫停玩家施法） */
  function cineInit(sh, focus) {
    var d = sh.data;
    if (!d.cam) {                           // 從目前的畫面開始追，交接不會跳
      cam.getWorldDirection(CA);
      d.cam = { p: cam.position.clone(), v: new THREE.Vector3(), q: cam.position.clone().addScaledVector(CA, cam.position.distanceTo(focus)), qv: new THREE.Vector3(), f: cam.fov };
      sh.camShot = { pos: d.cam.p, tgt: d.cam.q, fov: d.cam.f };
    }
    return d.cam;
  }
  /* hand = 手持晃動的幅度（0 = 不晃，也不限制位置：回到平常視角時用） */
  function cineStep(sh, dt, om, fov, occOn, hand, keep, cone) {
    var c = sh.data.cam, t = sh.t;
    if (hand > 0) {                           // 手持的細微晃動；鏡頭不出場地、不鑽到地下
      CV.x += (Math.sin(t * 1.7) * 0.05 + Math.sin(t * 3.3 + 1) * 0.025) * hand; CV.y += Math.sin(t * 1.3 + 2) * 0.04 * hand;
      CV.x = SG.clamp(CV.x, -12, 12); CV.y = Math.max(CV.y, 1.0); CV.z = SG.clamp(CV.z, -16, 5.0);
    }
    camSpring(c.p, c.v, CV, om, dt); camSpring(c.q, c.qv, CT, om * 1.15, dt);
    c.f += (fov - c.f) * (1 - Math.exp(-dt * 2.5));
    sh.camShot.fov = c.f;
    camOccluders(sh, c.p, c.q, occOn && cineOwner() === sh, keep, cone);   // 沒在掌鏡的表演不藏怪物（已藏的放回來）
  }
  /* 同時有好幾場運鏡表演時，最後開始的那場掌鏡 */
  function cineOwner() {
    for (var i = S.list.length - 1; i >= 0; i--) if (S.list[i].camShot) return S.list[i];
    return null;
  }
  /* 鏡頭貼近場地時，擋在鏡頭與拍攝對象之間（或貼著鏡頭）的怪物先藏起來，不擋了就放回來（表演的主角不藏）。
   * keep = 拍攝對象前方這麼近的不藏（巨人的受害者站在骰子旁邊，要入鏡）；
   * cone = 整個視野裡、在拍攝對象前面的都藏（寶箱：主角小，周圍飄過的書、幽魂的斗篷都會塞滿畫面） */
  var OQ = new THREE.Vector3();
  function camOccluders(sh, P, Q, on, keep, cone) {
    var d = sh.data, was = d.hid || [], now = [], L = P.distanceTo(Q), tanH = Math.tan((sh.camShot ? sh.camShot.fov : 40) * Math.PI / 360) * 1.9;
    if (keep === undefined) keep = 1.2;
    if (on && L > 0.5) {
      OQ.subVectors(Q, P).divideScalar(L);
      var Rs = sh.m.size * 0.85;
      SG.game.monsters.forEach(function (o) {
        if (!o.active || !o.inst || o === sh.m || o.show || !o.hw.length) return;   // 別場表演的主角不藏
        for (var j = 0; j < o.hw.length; j++) {
          var h = o.hw[j], r = h[3] * 1.3 + 0.35, dx = h[0] - P.x, dy = h[1] - P.y, dz = h[2] - P.z, s = dx * OQ.x + dy * OQ.y + dz * OQ.z;
          if (s > L - keep - r) {                       // 在拍攝對象旁邊或後面：不算擋
            if (!cone || s > L + 7) continue;           // 特寫鏡頭：緊貼在它背後、畫面上疊在它身上的也藏（同款怪疊在一起會看成一隻歪掉的）
            var bx = dx - OQ.x * s, by = dy - OQ.y * s, bz = dz - OQ.z * s, rb = Rs * s / L + r;
            if (bx * bx + by * by + bz * bz < rb * rb) { now.push(o); break; }
            continue;
          }
          var cl = Math.max(0, s), ex = dx - OQ.x * cl, ey = dy - OQ.y * cl, ez = dz - OQ.z * cl, e2 = ex * ex + ey * ey + ez * ez, rr = cone ? cl * tanH + r : r;
          if (e2 < rr * rr) { now.push(o); break; }
        }
      });
    }
    was.forEach(function (o) {                     // 已經回收的不動（回收時就藏了，重新出場會自己打開）；掌鏡的表演還要藏的也不動
      if (now.indexOf(o) < 0 && o.active && o.inst && !S.list.some(function (s) { return s !== sh && s.data.hid && s.data.hid.indexOf(o) >= 0; })) o.inst.group.visible = true;
    });
    now.forEach(function (o) { o.inst.group.visible = false; });
    d.hid = now;
  }

  /* 骰子擺在哪：在巨人前方、斜前方、側邊挑候選位置，三顆排成一列（鏡頭看過去左右排開：點數骰、倍數骰、點數骰）。
   * 扣分：被法師擋住、跑出畫面或場地、壓到畫面下方的操作列、離巨人太近（會撞到棍子或被身體擋住）；越正前方越好 */
  var LP = [0, 0, 0, 0], LQ = [0, 0, 0, 0];
  function diceLayout(m, sz, vics) {
    var C = cam.home.pos, W = SG.CFG.world, Z = SG.CFG.wizard, Yv = new THREE.Vector3(0, 1, 0), best = null;
    cam.project2(Z.x - 1.0, Z.y + 2.0, Z.z, LP); cam.project2(Z.x + 1.0, Z.y + 2.0, Z.z, LQ);
    var wx0 = LP[0], wx1 = LQ[0], wy = Math.min(LP[1], LQ[1]);                 // 法師在畫面上佔的範圍（頭頂以下）
    // 會擋住骰子的東西：巨人自己、被震暈的怪物（站在原地好幾秒）——[x, z, 半寬, 高]
    var blk = [[m.x, m.z, 1.3 * sz, 4.2 * sz]].concat(vics.map(function (v) { return [v.x, v.z, 0.8 * v.size, 1.9 * v.size]; }));
    var to = Math.atan2(C.x - m.x, C.z - m.z), ANG = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8], R = [4.4, 5.4, 3.8, 6.8];
    for (var ai = 0; ai < ANG.length; ai++) for (var ri = 0; ri < R.length; ri++) {
      var a = to + ANG[ai], Pc = new THREE.Vector3(m.x + Math.sin(a) * R[ri] * sz, 0, m.z + Math.cos(a) * R[ri] * sz);
      var dir = new THREE.Vector3(C.x - Pc.x, 0, C.z - Pc.z).normalize(), side = new THREE.Vector3().crossVectors(Yv, dir);
      var rest = [Pc.clone().addScaledVector(side, -2.6 * sz), Pc.clone().addScaledVector(side, 2.6 * sz), Pc.clone().addScaledVector(dir, -0.5 * sz)];
      var sc = -Math.abs(ANG[ai]) * 1.2 - Math.abs(R[ri] - 4.4) * 0.4 - Math.max(0, -8 - Pc.z) * 0.25;   // 太深處骰子在畫面上很小
      for (var i = 0; i < 3; i++) {
        var p = rest[i], h = (i === 2 ? 0.68 : 0.6) * sz;
        if (p.z > -2.2 || p.z < W.zFar + 0.5 || Math.abs(p.x) > cam.halfWidthAt(p.z, 1) - 1.0 * sz) sc -= 10;
        if (Math.hypot(p.x - m.x, p.z - m.z) < 2.7 * sz) sc -= 6;
        cam.project2(p.x, 2 * h + 1.2 * sz, p.z, LP); cam.project2(p.x, 0, p.z, LQ);
        var hw = h * 1.4 * LQ[2];
        if (LP[0] < 70 || LP[0] > 1210 || LP[1] < 110 || LQ[1] > 555) sc -= 8;
        if (LQ[0] + hw > wx0 && LQ[0] - hw < wx1 && LQ[1] > wy) sc -= i === 2 ? 9 : 7;
        var dx = LQ[0], dy = LQ[1], dd = LQ[3];
        for (var b = 0; b < blk.length; b++) {                        // 擋在骰子前面（離鏡頭較近、畫面上重疊）
          var B = blk[b];
          cam.project2(B[0], 0, B[1], LQ);
          if (LQ[3] < dd && Math.abs(LQ[0] - dx) < hw + B[2] * LQ[2] && LQ[1] - B[3] * LQ[2] < dy) sc -= b ? 3 : 6;
        }
      }
      if (!best || sc > best.score) best = { Pc: Pc, dir: dir, side: side, rest: rest, score: sc };
    }
    return best;
  }

  SHOWS.giant = {
    title: '巨石骰寶', grade: [1.25, 0.95, 0.7, 0.35], camK: 0.5,
    start: function (sh) {
      var m = sh.m, d = sh.data, sz = m.size;
      take(sh, SG.game.near(m.x, m.z, 11.5, ground), 8, Math.round(m.def.odds * 0.4));
      d.split = diceSplit(sh.T);
      d.sz = sz;
      d.ev = sh.victims.map(function (v) { return { v: v, st: 0, t: 0 }; });
      d.lab = [{ text: '' + d.split.a }, { text: '' + d.split.b }, { text: 'x' + d.split.mul }];
      d.set = SG.dice ? SG.dice.acquire() : null;
      var L = diceLayout(m, sz, sh.victims), Pc = d.Pc = L.Pc;
      d.dir = L.dir; d.side = L.side; d.rest = L.rest; d.score = L.score;
      d.U = d.dir.clone().negate();                                                 // 倍數骰的字「上」朝離開鏡頭的方向，從鏡頭看才是正的
      d.yawTo = Math.atan2(Pc.x - m.x, Pc.z - m.z);
      d.lit = [-1, -1, -1]; d.dz = [-1, -1, -1]; d.brk = [];
      sh.focus = { x: (m.x + Pc.x) / 2, z: (m.z + Pc.z) / 2 };                  // 鏡頭對著巨人跟骰子的中間
      sh.grade = SHOWS.giant.grade.slice();
      sh.draw = function (g) { giantHud(sh, g); };
      SG.game.cinema = true;                                // 這一幀就停止施法（電影鏡頭從下一幀開始掌鏡）
      sfx.play('giant.grunt', { x: m.x, y: m.y + 3, z: m.z });
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, t = sh.t, t0 = t - dt, sz = d.sz, i, j, e, v, die, p;
      var DC = SG.dice, set = d.set;
      pose(m, giantK(t));
      if (t < 1.0) { var dy = ((d.yawTo - m.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; m.yaw += dy * Math.min(1, dt * 5); }   // 轉身面向骰子落下的地方

      // ---- 第一棍：兩顆點數骰飛出來；衝擊波把附近的怪物震暈 ----
      if (!d.s1 && t >= G_S1) {
        d.s1 = true;
        p = giantSlam(m, 0.7);
        d.ev.forEach(function (e) { e.t = G_S1 + Math.hypot(e.v.x - p.x, e.v.z - p.z) / 15; });
        if (set) for (i = 0; i < 2; i++) {
          var sd = i ? 1 : -1, roll = d.side.clone().multiplyScalar(0.75 * sd).addScaledVector(d.dir, 0.66);
          roll.x += (rnd() - 0.5) * 0.2; roll.z += (rnd() - 0.5) * 0.2; roll.normalize();
          DC.planRoll(set.dice[i], { from: new THREE.Vector3(p.x + d.side.x * 0.35 * sd, 0.1, p.z + d.side.z * 0.35 * sd), t0: G_S1, tT: G_S1 + 1.0 + 0.12 * i,
            apex: 3.0 + 0.5 * i, spin: 10 + rnd() * 3, rest: d.rest[i], face: DC.PIPS.indexOf(i ? d.split.b : d.split.a), U: roll, roll: roll, scale: sz });
            sfx.play('dice.spin', { x: p.x, y: 1.5, z: p.z, delay: 0.08 + 0.12 * i });
        }
        fx.burst(p.x, 0.3, p.z, 18, 3, 9, 0.6, 0.07, G_STONE, 9, 0.03, 5);
        sfx.play('dice.burst', { x: p.x, y: 0.3, z: p.z });
      }
      // ---- 第二棍：倍數骰 ----
      if (!d.s2 && t >= G_S2) {
        d.s2 = true;
        p = giantSlam(m, 0.85);
        if (set) {
          var mul = d.split.mul, face = DC.MULS.indexOf(mul), ten = DC.MULS.indexOf(10), side = DC.lateral(face), fwd = false, other;
          if (mul === 10) { other = side[Math.floor(rnd() * 2)]; fwd = true; }   // 結果是 ×10：先差點停在小倍數上，最後翻過去變成 ×10
          else if (side.indexOf(ten) >= 0) other = ten;                        // 結果不是 ×10：差一點就翻成 ×10
          else other = DC.MULS[side[0]] > DC.MULS[side[1]] ? side[0] : side[1];
          DC.planTeeter(set.dice[2], { from: new THREE.Vector3(p.x, 0.1, p.z), t0: G_S2, tT: G_S2 + G_AIR, apex: 3.8, spin: 8 + rnd() * 2,
            rest: d.rest[2], face: face, other: other, fwd: fwd, hang: G_HANG, U: d.U, scale: sz });
          d.tease = other;
        }
        fx.burst(p.x, 0.3, p.z, 30, 4, 12, 0.7, 0.08, G_GOLD, 9, 0.03, 6);
        fx.glow(p.x, 0.6, p.z, 1.0, 5, 0.35, G_GOLD);
        sfx.play('dice.burst', { x: p.x, y: 0.6, z: p.z, pitch: 1.15 }); sfx.play('dice.spin', { x: p.x, y: 2, z: p.z, gain: 1.2, pitch: 0.8 });
      }
      // ---- 骰子：照劇本擺姿勢、在落地 / 停住的瞬間放特效、控制每一面的亮度 ----
      if (set) for (i = 0; i < 3; i++) {
        die = set.dice[i];
        if (!die.plan) continue;
        var st = DC.pose(die, t), gold = i === 2;
        die.u.uHit.value.w *= Math.exp(-dt * 6);
        die.plan.ev.forEach(function (ev) {
          if (ev.t <= t0 || ev.t > t) return;
          if (ev.k === 'land') { diceThud(die, gold ? 1 : 0.7); die.u.uHit.value.set(0.06, 0.05, 0.04, 1); }
          else if (ev.k === 'thud') diceThud(die, gold ? 0.6 : 0.3);
          else if (ev.k === 'hang') sfx.play('bronze.scrape', die.mesh.position);          // 倍數骰立起來、在邊上搖
          else if (ev.k === 'rest') {
            d.lit[i] = t; d.lab[i].t0 = t;
            if (!gold) sfx.play('dice.reveal', { x: die.mesh.position.x, y: die.mesh.position.y, z: die.mesh.position.z, pitch: Math.pow(2, (i ? 4 : 0) / 12) });
            var face = gold ? DC.MULS.indexOf(d.split.mul) : DC.PIPS.indexOf(i ? d.split.b : d.split.a), val = gold ? d.split.mul : i ? d.split.b : d.split.a;
            diceReveal(die, gold ? G_GOLD : val === 1 || val === 4 ? G_RED : G_STONE, gold);
            if (gold) {
              d.mulT = t + 0.05; d.totT = t + 0.3;
              var L = SG.env.hitLight; p = die.mesh.position; L.position.set(p.x, p.y + 1.5, p.z); L.color.setRGB(1.0, 0.7, 0.3);
              fx.hitFlash(d.split.mul === 10 ? 2.2 : 1.4);
              S.flash(1.0, 0.75, 0.35, d.split.mul === 10 ? 0.35 : 0.2);
              G.shake = Math.max(G.shake, d.split.mul === 10 ? 0.9 : 0.5);
              sfx.play('gong', { x: p.x, y: p.y, z: p.z, pitch: d.split.mul === 10 ? 0.89 : 1 }); sfx.duck(-6, 1.5);
              if (d.split.mul === 10) {                       // ×10：一道金光柱
                for (j = 0; j < 30; j++) fx.emit(p.x + (rnd() - 0.5) * 0.8, p.y + rnd() * 0.5, p.z + (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.6, 4 + rnd() * 7, (rnd() - 0.5) * 0.6,
                  0.8 + rnd() * 0.6, 0.3 + rnd() * 0.3, 0.05, G_GOLD[0], G_GOLD[1], G_GOLD[2], rnd() < 0.5 ? fx.S.STAR : fx.S.GLOW, -0.5, 0.6, 0.02, 0, 0, rnd() * 2, 2, 0.05, 1.2);
                fx.glow(p.x, p.y + 3, p.z, 2, 9, 0.6, [2.0, 1.3, 0.45]);
                sfx.play('choir');
              }
            } else if (d.lit[0] >= 0 && d.lit[1] >= 0) d.sumT = t + 0.15;
          }
        });
        // 每一面的亮度：骰子一出來整顆就發光（每一個點、每一個數字）；停住後朝上那一面最亮，其他面退成餘光；
        // 倍數骰搖晃時，兩個候選面輪流閃（其他面暗下來，不搶戲）
        var F = die.F, top = gold ? DC.MULS.indexOf(d.split.mul) : DC.PIPS.indexOf(i ? d.split.b : d.split.a), moving = st === 'air' || st === 'tip';
        var base = moving ? (gold ? 0.6 : 0.65) + 0.15 * Math.sin(t * 9 + i * 2) : gold ? 0 : 0.18;
        for (j = 0; j < 6; j++) F[j] = base;
        if (gold && die.plan.hangT && t >= die.plan.hangT[0]) {     // 倍數骰翻起之後：其他面全暗（近拍時正對鏡頭的那面最顯眼，不能讓它搶戲）
          for (j = 0; j < 6; j++) F[j] = 0;
          if (t < die.plan.hangT[1] + 0.23) { var w = 0.5 + 0.5 * Math.sin((t - die.plan.hangT[0]) * 14); F[top] = 0.3 + 1.6 * w; F[d.tease] = 0.3 + 1.6 * (1 - w); }
          else F[top] = 1.4;
        }
        if (d.lit[i] >= 0) { var lk = t - d.lit[i]; F[top] = (gold ? 2.6 : 2.1) + (gold ? 3.0 : 2.2) * Math.exp(-lk * 5) + 0.3 * Math.sin(t * 6 + i); }
        if (d.dz[i] >= 0) {                                  // 碎掉：溶解，光也跟著熄
          var dk = Math.min(1, (t - d.dz[i]) / 0.5);
          die.u.uDiss.value.set(G_GOLD[0], G_GOLD[1], G_GOLD[2], dk);
          for (j = 0; j < 6; j++) F[j] *= 1 - dk;
          if (dk >= 1) die.mesh.visible = false;
        }
        if (gold && st === 'air' && rnd() < dt * 40) { p = die.mesh.position; fx.emit(p.x, p.y, p.z, 0, 0, 0, 0.5, 0.5, 0.05, G_GOLD[0] * 0.5, G_GOLD[1] * 0.5, G_GOLD[2] * 0.5, fx.S.GLOW, -0.3, 0.5, 0, 0, 0, 0, 0, 0.05, 1.3); }
      }
      // ---- 骰子的光：一盞暖色點光源跟著骰子群走（骰子一飛出來就亮），把骰子和周圍的地面照亮 ----
      if (set && d.s1) {
        var lx = 0, ly = 0, lz = 0, ln = 0, lw;
        for (i = 0; i < 3; i++) {
          die = set.dice[i];
          if (!die.mesh.visible || (d.dz[i] >= 0 && t - d.dz[i] > 0.4)) continue;
          lw = i === 2 ? 1.4 : 1; p = die.mesh.position; lx += p.x * lw; ly += p.y * lw; lz += p.z * lw; ln += lw;
        }
        if (ln > 0) {
          var L = SG.env.hitLight;
          L.position.set(lx / ln + d.dir.x * 1.2 * sz, Math.max(ly / ln, 0) + 1.9 * sz, lz / ln + d.dir.z * 1.2 * sz);
          L.color.setRGB(1.0, 0.74, 0.44);
          fx.hitFlash(0.62);
        }
      }
      giantCam(sh, dt);
      if (sfx.cross(t0, t, d.sumT)) sfx.play('card');                                  // 公式：a + b = s
      if (sfx.cross(t0, t, d.mulT)) sfx.play('card', { pitch: 1.2 });                   //        s × M
      if (sfx.cross(t0, t, d.totT)) sfx.play('stamp');                                  //        = ×T
      if (sfx.cross(t0, t, G_S1 + 0.5)) sfx.play('giant.grunt', { x: m.x, y: m.y + 3, z: m.z, gain: 0.7, pitch: 1.08 });   // 第二棍舉起
      if (sfx.cross(t0, t, G_S3 - 0.8)) sfx.play('giant.roar', { x: m.x, y: m.y + 3, z: m.z });                           // 最後一棍：怒吼
      if (sfx.cross(t0, t, H0 - 0.15) || sfx.cross(t0, t, G_S3 - 0.15)) sfx.play('whoosh.cine', { gain: 0.8 });          // 推近、拉遠

      // ---- 倍數骰在邊上搖晃：畫面暗下來、鏡頭推近、場上變慢 ----
      var hk = 0;
      if (set && set.dice[2].plan && set.dice[2].plan.hangT) {
        var hT = set.dice[2].plan.hangT;
        if (t >= hT[0] && t < hT[1] + 0.23) { var sw = Math.sin((t - hT[0]) * 14) > 0; if (d.swS !== undefined && sw !== d.swS) sfx.play('bronze.tick', { pitch: sw ? 1.12 : 0.94 }); d.swS = sw; }   // 搖一下，滴答一聲
        hk = t < hT[0] - 0.3 ? 0 : t < hT[1] + 0.23 ? smooth(hT[0] - 0.3, hT[0] + 0.2, t) : 1 - smooth(hT[1] + 0.25, hT[1] + 0.9, t);
      }
      var g0 = SHOWS.giant.grade;
      sh.grade[0] = g0[0] - 0.4 * hk; sh.grade[1] = g0[1] - 0.35 * hk; sh.grade[2] = g0[2] - 0.25 * hk; sh.grade[3] = g0[3] + 0.3 * hk;
      sh.camK = 0.5 + 0.35 * hk;
      if (hk > 0) G.fieldK = Math.min(G.fieldK, 1 - 0.55 * hk);
      if (hk > 0.02) sfx.hold(sh, 'tense', 'heartbeat', { gain: 0, life: 6 }).set({ gain: hk }); else if (sh.data.snd && sh.data.snd.tense) sfx.drop(sh, 'tense', 0.4);   // 心跳

      // ---- 第三棍：衝擊波傳到哪顆骰子，哪顆就碎；碎石的衝擊波再把怪物掀飛 ----
      if (!d.s3 && t >= G_S3) {
        d.s3 = true;
        p = giantSlam(m, 1.0);
        var sx = p.x, sz2 = p.z;
        sfx.duck(-8, 1.5);
        if (set) for (i = 0; i < 3; i++) { var dp = set.dice[i].mesh.position; d.brk[i] = G_S3 + Math.hypot(dp.x - sx, dp.z - sz2) / 16; }   // 衝擊波傳到骰子的時間
        d.ev.forEach(function (e) {
          var ta = G_S3 + Math.hypot(e.v.x - sx, e.v.z - sz2) / 15;
          if (set) for (i = 0; i < 3; i++) { var q = set.dice[i].mesh.position; ta = Math.min(ta, d.brk[i] + Math.hypot(e.v.x - q.x, e.v.z - q.z) / 15); }
          e.tf = ta;
        });
      }
      if (set && d.s3) for (i = 0; i < 3; i++) {
        if (d.dz[i] < 0 && t >= d.brk[i]) { d.dz[i] = t; diceShatter(set.dice[i], i === 2 ? G_GOLD : G_STONE); }
      }
      // ---- 被波及的怪物：第一棍震暈（跳一下、定住），第三棍被掀飛、派彩 ----
      var open = 0;
      d.ev.forEach(function (e) {
        v = e.v;
        if (e.st === 0) {
          open++;
          if (!d.s1 || t < e.t) return;
          e.st = 1; e.t = t;
          freeze(v, [1.3, 1.0, 0.7], 0.35);
          fx.smoke(v.x, 0.1, v.z, 3, 1.4, 0.9, G_DUST, 0.4, 0.8, 1.1);
          fx.burst(v.x, 0.2, v.z, 8, 2, 6, 0.5, 0.07, [2.2, 1.5, 0.6], 10, 0.03, 3);
          sfx.play('whack', { x: v.x, y: v.y + 1, z: v.z, gain: 0.6, pitch: 0.8 });
        } else if (e.st === 1) {
          open++;
          var hk2 = Math.min(1, (t - e.t) / 0.35);
          if (!v.fly) v.lift = 0.5 * Math.sin(Math.PI * hk2);
          v.kick = 0.4 * (1 - hk2);
          if (hk2 >= 1 && e.tf !== undefined && t >= e.tf) { e.st = 2; e.t = t; sfx.play('whack', { x: v.x, y: v.y + 1, z: v.z }); fx.burst(v.x, 0.2, v.z, 8, 2, 6, 0.5, 0.07, G_GOLD, 10, 0.03, 3); }
        } else if (e.st === 2) {
          open++;
          var k = (t - e.t) / 0.6, hgt = 1.1 + 0.9 / Math.max(0.6, v.size * (v.C.mass || 1));
          v.lift = 4 * hgt * k * (1 - k);
          v.kick = 0.9;
          if (k >= 1) { e.st = 3; sfx.play('fall.light', { x: v.x, y: 0, z: v.z }); payVictim(sh, v); }
        }
      });
      if (d.s3 && !open && t >= G_S3 + 0.9) {
        if (!d.endT) d.endT = t + 0.25;
        if (t >= d.endT) { finish(sh); return true; }
      }
      return false;
    },
    cleanup: function (sh) {
      if (SG.dice && sh.data.set) SG.dice.release(sh.data.set); sh.data.set = null;
    }
  };

  /* ---------- 古龍「龍焰拉霸」 ----------
   * 全場表演：從頭到尾暫停施法、電影運鏡。古龍被擊倒的那一刻沒有倒下 ——
   *   1 怒吼   吸一口氣、仰天怒吼，再蹲下去蓄力、抬頭看要去的地方
   *   2 升空   後腿一蹬竄上去，拍翅飛到中庭正上方（每一下拍翅的力道、快慢都不一樣，巡航時拍幾下滑一段：dgBeat）
   *   3 魔焰   懸在半空、繞著中心慢慢橫移，朝地面噴火；火貼著地面往外燒，燒到的怪物當場派彩（各自的倍率從總倍率裡扣）
   *   4 盤旋   收火、爬升，繞著中庭盤旋一圈
   *   5 重擊   收翼俯衝，重重砸在中庭正中央；沒被燒到的怪物全被震出場外（表演結束才回來）。
   *            四周的城牆被震得崩落：大大小小的石塊與建材掉進中庭（slots.js）
   *   6 再起   古龍再度升空盤旋；滿地的石塊被魔力托起來，一塊一塊在中庭中央拼成一座石造的拉霸機（slots.js）
   *   7 降落   古龍從機台後方飛過來，張翼煞住，落在機台頂上
   *   8 拉霸   預設轉三次（DG.SPINS）：古龍每朝爐口噴一次火，三個滾輪就轉一次。三連線的倍率一次比一次大，
   *            最後一次是最高階的圖案 —— 第三輪先停在差一格的地方，古龍舉起前爪一跺才落定。
   *            三次噴火的演法不同（DG_ACT）：漫不經心 → 換一側 → 整隻撐起來；噴火時脖子拱成弧形由上往下噴，火收了會探頭去看哪一輪快停、開出來再抬眼看玩家
   *   9 落幕   古龍燃盡、化成灰，機台崩解；鏡頭回到平常視角，總結面板滾分
   * 數學：總倍率 T 先扣掉被燒到的怪物（各自的倍率），剩下的拆成三份（一份比一份大），由三次拉霸派出來；
   *       機台正面的賠率表是照這一場的三份寫的（沒中的圖案補上合理的數字），所以總派彩一定是 押注 × T。
   * 古龍整隻的位置與朝向由這裡接管（m.data.flight，game.js 讀），骨架的姿勢交給 dragon.js（m.data.fly）。 */
  var DG_CX = 0, DG_CZ = -6.5;                                  // 中庭中央：火焰的落點、撞擊點、拉霸機的位置
  var DG_HB = 2.62;                                             // 身體中心離腳底多高（大小 1；模型有給 bodyCenter 就用模型的）：飛行時整隻繞著這一點俯仰、側傾
  function dgHB(m) { return (m.C.bodyCenter ? m.C.bodyCenter[1] : DG_HB) * m.size; }
  var DG_HF = 7.4;                                              // 懸停噴火時身體中心的高度
  var DG_PYAW = 0.7, DG_PX = 1.6, DG_PZ = -0.3;                 // 停在機台頂上：身體斜向哪一邊（弧度）、腳底中心離機台頂面中心多遠
  var DG = { ROAR: 1.5, HOVER: 3.7, FIRE0: 3.95, FIRE1: 6.55, DIVE: 9.2, SLAM: 10.0, HOLD: 1.2, PUSH: 0.36, RAIN: 2.0, ASM: 5.0, LAND: 1.8, SETTLE: 0.9, SPINS: 3, BURN: 1.7, OUT: 3.0 };
  DG.UP = DG.SLAM + DG.HOLD; DG.ASM0 = DG.SLAM + DG.RAIN + 0.1; DG.ASM1 = DG.ASM0 + DG.ASM; DG.LAND0 = DG.ASM1 - 0.1; DG.PERCH = DG.LAND0 + DG.LAND; DG.SPIN0 = DG.PERCH + DG.SETTLE;
  var DG_KEY = 84;                                              // 跟拍燈的亮度（燭光）
  var DG_C1 = TAU - 1.4, DG_W2 = 0.92;                          // 第一次盤旋繞過的角度、第二次盤旋的角速度
  var DG_FIRE = [1.6, 0.55, 0.12], DG_HOT = [3.2, 1.6, 0.5], DG_ARC = [1.1, 0.5, 2.6];   // 火色、白熱、魔焰裡的奧術紫
  var DV1 = new THREE.Vector3(), DV2 = new THREE.Vector3(), DV3 = new THREE.Vector3(), DV4 = new THREE.Vector3(), DPR = [0, 0, 0, 0];
  /* 起跳：從 t0 開始用 DG.PUSH 秒把腿蹬直（越蹬越快，腳一直踩在原地），翅膀同時往下拍第一下；蹬直的那一刻才離地。
   * 離地後的高度 dgRise 一開始的速度跟蹬腿最後的速度一樣，中間不會頓一下。回傳離地幾秒（還沒離地是負的） */
  function dgPush(F, t, t0, wide) {
    var p = SG.clamp((t - t0) / DG.PUSH, 0, 1), a = t - t0 - DG.PUSH;
    F.ext = p * p * (1 - smooth(0.05, 0.75, a)); F.crouch = 1 - p * p; F.flap = smooth(0, 0.3, p) * (1 - smooth(0.3, 0.6, a));
    F.wide = wide ? 1 - smooth(0.1, 0.5, a) : 0; F.gd = wide ? 1 - smooth(0, 0.6, p) : 0;
    return a;
  }
  function dgRise(k, n) { return 1 - Math.pow(1 - SG.clamp(k, 0, 1), n); }
  /* 拍翅的節奏：每一下的力道、快慢都不一樣；巡航時拍兩三下、滑一段。往下拍快、往上收慢 */
  function dgBeat(d, dt, rate, cruise) {
    var f = d.f, p0 = f.ph;
    f.ph += dt * TAU * rate * (d.bR || 1) * (1 + 0.3 * Math.sin(f.ph));
    if (Math.floor(f.ph / TAU) !== Math.floor(p0 / TAU)) {
      d.bN = (d.bN || 0) + 1; d.bA = 0.88 + 0.22 * rnd(); d.bR = 0.92 + 0.16 * rnd();
      if (cruise && d.bN >= 2 + (d.bG || 0)) { d.bN = 0; d.bG = rnd() < 0.5 ? 1 : 0; d.bA = 0.1; d.bR = 0.62; }
      return true;
    }
    return false;
  }
  function dgSlots() { var s = SG.slots; return s && s.begin ? s : null; }
  function dgCirc(th, R, h, out) { return out.set(DG_CX + Math.sin(th) * R, h, DG_CZ + Math.cos(th) * R); }
  function dgWrap(a) { return ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; }
  function dgBez(a, b, c, e, out) { var b0 = (1 - e) * (1 - e), b1 = 2 * e * (1 - e), b2 = e * e; return out.set(a.x * b0 + b.x * b1 + c.x * b2, a.y * b0 + b.y * b1 + c.y * b2, a.z * b0 + b.z * b1 + c.z * b2); }
  /* 停在機台頂上：四隻腳抓在哪（機台座標：x 是古龍在左邊時的，在右邊就鏡射；y 從頂板算起）。前兩個 = 靠外、靠爐口的前爪，扣在頂板前緣 */
  var DG_EDGE = 1.14, DG_GRIP = [[-2.2, DG_EDGE, -0.16], [-0.82, DG_EDGE, 0.08]], DG_HIND = [[-2.78, -0.62], [-1.5, -1.3]];
  var DGQ = new THREE.Quaternion(), DGE = new THREE.Euler();
  function dgHold(sh, F) {
    var m = sh.m, s = sh.data.s, fl = m.data.flight, SL = dgSlots(), z = 1 / m.size, i, H, g;
    if (!SL) { F.hold = null; return; }
    SL.perch(DV3); DGQ.setFromEuler(DGE.set(fl.pitch, fl.yaw, fl.roll, 'YXZ')).invert();
    if (!F.hold) F.hold = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (i = 0; i < 4; i++) {                                 // 古龍在左邊（s < 0）時牠的左腳在外側；在右邊時相反
      g = (i < 2 ? DG_GRIP : DG_HIND)[(s < 0) === (i % 2 === 0) ? 0 : 1]; H = F.hold[i];
      DV2.set(DG_CX - s * g[0] - fl.x, DV3.y - fl.y, DG_CZ + g[1] - fl.z).applyQuaternion(DGQ).multiplyScalar(z);
      H[0] = DV2.x; H[1] = DV2.y; H[2] = DV2.z;
      H[3] = i < 2 ? dgWrap(-s * g[2] - fl.yaw) : (i % 2 ? 1 : -1) * 0.34;
    }
  }
  /* 停在機台頂上時，身體中心在哪 */
  function dgPerch(sh, out) {
    var SL = dgSlots();
    if (SL) SL.perch(out); else out.set(DG_CX, 5.2, DG_CZ);
    out.x += sh.data.s * DG_PX; out.z += DG_PZ; out.y += dgHB(sh.m);
    return out;
  }
  /* 剩下的倍率拆成 n 份（一份比一份大）、各中哪個圖案（K 種，編號越大越高階）、這一場的賠率表 */
  function dragonPlan(self, K, n) {
    var S0 = Math.max(n, Math.round(self)), q = S0 >= 60 ? 5 : 1, parts = [], syms = [], val = [], i, j, left = S0, top = K - 1;
    // 前幾份：越後面越大（第 i 份大約是總數的 f，最後一份拿剩下的，大約佔六成：最後那一下要夠大）
    for (i = 0; i < n - 1; i++) {
      var f = (0.40 / (n - 1)) * (0.62 + 0.76 * (i + rnd() * 0.5) / Math.max(1, n - 1.5));
      var a = Math.max(i ? parts[i - 1] + 1 : 1, Math.round(S0 * f / q) * q);
      parts.push(a); left -= a;
    }
    if (left <= (n > 1 ? parts[n - 2] : 0)) {                  // 倍率太小（只有指定總倍率測試時）：平均分
      parts.length = 0; left = S0;
      for (i = 0; i < n - 1; i++) { parts.push(Math.max(1, Math.floor(S0 / (n + 1)) + i)); left -= parts[i]; }
    }
    parts.push(left);
    // 圖案：最後一次是最高階；前面的由低到高，彼此不重複，中間留空位給沒中的圖案
    for (i = 0; i < n - 1; i++) {
      var lo = i ? syms[i - 1] + 1 : 0, hi = top - (n - 1 - i);
      var want = Math.round(lo + (hi - lo) * (n > 2 ? i / (n - 2) : 0) * (0.5 + 0.5 * rnd()) + (i ? 0 : rnd() * Math.min(2, hi - lo)));
      syms.push(SG.clamp(want, lo, Math.min(hi, lo + Math.max(0, parts[i] - (i ? parts[i - 1] : 0) - 1))));
    }
    syms.push(top);
    // 賠率表：中的那幾個圖案寫上這一場的倍率，其他的補在中間（由低到高遞增）
    for (i = 0; i < K; i++) val.push(0);
    for (i = 0; i < n; i++) val[syms[i]] = parts[i];
    var pi = -1, pv = 0;
    for (j = 0; j <= n; j++) {
      var ni = j < n ? syms[j] : K, nv = j < n ? parts[j] : parts[n - 1] * 2;
      for (i = pi + 1; i < ni; i++) val[i] = SG.clamp(Math.round(pv + (nv - pv) * (i - pi) / (ni - pi)), pv + (i - pi), Math.max(pv + (i - pi), nv - (ni - i)));
      pi = ni; pv = nv;
    }
    return { parts: parts, syms: syms, val: val, pay: val.map(function (v) { return '×' + v; }), total: S0 };
  }

  /* ---------- 飛行：每一段的路線都是算好的曲線（不是物理），朝向跟著速度走、轉彎時往內側傾 ---------- */
  function dragonFlight(sh, dt) {
    var m = sh.m, d = sh.data, f = d.f, F = d.fly, t = sh.t, s = d.s, hb = dgHB(m), B = f.B, V = f.V;
    var yawT = null, yawR = 5, hov = 0, air = 1, amp = 0.6, rate = 1.1, fold = 0, flare = 0, slam = 0, perch = 0, pitchT = null, k, u, e, th, crouch = 0, leap = false, cruise = false, K = d.kin, P = d.look;
    K.look = 0; F.ext = F.flap = F.wide = F.gd = F.imp = 0;
    DV4.copy(B);                                             // 上一幀的位置（算速度用）
    if (t < DG.ROAR) {                                       // 1 怒吼：還站在地上
      B.set(d.gx, hb, d.gz); air = 0; amp = 0; rate = 0; yawT = d.yaw0; f.ph = 0;
      crouch = 0.4 * smooth(0, 0.2, t) * (1 - smooth(0.26, 0.5, t)) + smooth(DG.ROAR - 0.42, DG.ROAR - 0.06, t);     // 吸氣時微微一沉 → 挺起來怒吼 → 蹲下去蓄力
      if (t > DG.ROAR - 0.4) { K.look = 1; P.set(DG_CX, 7, DG_CZ); }                                                 // 要跳了：先抬頭看要去的地方
    } else if (t < DG.FIRE1) {                               // 2 升空 → 3 懸在中庭上空噴火（繞著中心慢慢橫移，一直面向中心）
      e = dgPush(F, t, DG.ROAR, false); leap = e > 0 && e < 1.1; crouch = F.crouch; K.look = t < DG.HOVER ? 1 : 0; P.set(DG_CX, e < 0.25 ? 7 : 1.5, DG_CZ);
      k = smooth(DG.ROAR + DG.PUSH, DG.HOVER, t); u = SG.clamp((t - DG.HOVER) / (DG.FIRE1 - DG.HOVER), 0, 1);
      dgCirc(Math.PI + s * (0.85 - 1.7 * u), 3.0, DG_HF + 0.22 * Math.sin(t * 1.5), DV2);
      B.set(d.gx, hb, d.gz).lerp(DV2, k); B.y = hb + (DV2.y - hb) * dgRise(e / (DG.HOVER - 0.1 - DG.ROAR - DG.PUSH), 2.2);     // 先拔高，再往中心飄過去
      air = smooth(-0.02, 0.2, e); hov = 1; amp = 1 - 0.12 * u; rate = t < DG.HOVER ? 1.5 : 1.28;
      var hs0 = Math.hypot(V.x, V.z), vy0 = hs0 > 1.2 ? Math.atan2(V.x, V.z) : f.yaw;
      yawT = vy0 + dgWrap(Math.atan2(DG_CX - B.x, DG_CZ - B.z) - vy0) * smooth(0.5, 0.88, k); yawR = 3.2;
    } else if (t < DG.DIVE) {                                // 4 盤旋：一邊繞一邊爬高、繞大，最後慢下來（俯衝前那一頓）
      u = (t - DG.FIRE1) / (DG.DIVE - DG.FIRE1); k = smooth(0, 0.7, u);
      var a0 = 1.7 / (DG.FIRE1 - DG.HOVER) * (DG.DIVE - DG.FIRE1) / DG_C1;         // 接上懸停時橫移的角速度
      e = a0 * u + (1 - a0) * u * u * (3 - 2 * u);
      dgCirc(Math.PI - s * 0.85 - s * DG_C1 * e, 3.0 + 3.6 * k, DG_HF + 3.4 * k, B);
      hov = 1 - smooth(0, 0.3, u) + smooth(0.82, 1, u) * 0.55; amp = 0.95 - 0.2 * k; rate = 1.3 - 0.35 * k; cruise = u > 0.2 && u < 0.72;
      if (u < 0.3) { K.look = 1; P.copy(cam.position); P.y *= 0.8; } else { K.look = 1; P.set(DG_CX, 0.5, DG_CZ); }          // 收火之後瞥玩家一眼，然後一路盯著中庭
      if (DG.DIVE - t < 0.55) { rate = SG.clamp((Math.ceil(f.ph / TAU - 0.02) - f.ph / TAU) / Math.max(0.06, DG.DIVE - t), 0.35, 1.7); d.bA = d.bR = 1; amp = 1; pitchT = -0.34 * smooth(DG.DIVE - 0.5, DG.DIVE - 0.12, t); }     // 俯衝前的那一頓：翅膀剛好舉到最高、仰起來
    } else if (t < DG.SLAM) {                                // 5 俯衝：收翼、頭朝下，最後一刻翻正、四肢著地
      if (!d.dive) { d.dive = true; f.B0.copy(B); f.B1.copy(B).addScaledVector(V, (DG.SLAM - DG.DIVE) / 0.6); f.B1.y -= 1.2; sfx.play('whoosh', { x: B.x, y: B.y, z: B.z, gain: 1.1, pitch: 0.6 }); sfx.play('riser', { gain: 0.5, pitch: 1.4 }); }
      k = (t - DG.DIVE) / (DG.SLAM - DG.DIVE); e = 0.3 * k + 0.7 * k * k;
      dgBez(f.B0, f.B1, DV2.set(DG_CX, hb, DG_CZ), e, B);
      fold = 0.92 * smooth(0, 0.25, k) * (1 - smooth(0.66, 0.96, k)); amp = 0; rate = 0.4;
      slam = 0.5 * smooth(0.6, 0.94, k);
      pitchT = 1.0 * smooth(0, 0.3, k) * (1 - smooth(0.66, 1, k)); yawR = 7;
      air = 1 - smooth(0.93, 1, k); K.look = 1 - smooth(0.6, 0.9, k); P.set(DG_CX, 0.5, DG_CZ);
    } else if (t < DG.UP) {                                  //   砸在地上：停住
      B.set(DG_CX, hb, DG_CZ); air = 0; slam = 1; amp = 0; rate = 0; yawT = f.yaw; f.ph = 0;
      if (!d.thud) { d.thud = true; F.thud = 5; }
      if (t > DG.SLAM + 0.12) { K.look = 1; P.copy(cam.position); }                                                    // 頭從撞擊裡甩回來，瞪著鏡頭
      e = t - DG.SLAM; F.gd = F.wide = 1; F.imp = 1 - smooth(0.07, 0.42, e);                                           // 撞擊時壓到最低 → 撐回來一半，瞪著鏡頭 → 再慢慢沉下去蓄力，雙翼往上舉
      crouch = smooth(0.56, DG.HOLD - 0.04, e); if (e > 0.78) P.set(DG_CX, 10, DG_CZ + 3);
    } else if (t < DG.LAND0) {                               // 6 再起：直直拔高，再盪出去繞大圈
      e = dgPush(F, t, DG.UP, true); k = smooth(DG.UP + DG.PUSH + 0.1, DG.UP + 2.3, t);
      dgCirc(Math.PI + s * DG_W2 * (DG.LAND0 - t), 7.6, 11.6 + 0.5 * Math.sin(t * 0.9), DV2);
      B.set(DG_CX, hb, DG_CZ).lerp(DV2, k); B.y = hb + (DV2.y - hb) * dgRise(e / 2.0, 1.95);
      leap = e > 0 && e < 1.1; crouch = F.crouch; air = smooth(-0.02, 0.2, e);
      hov = 1 - smooth(DG.UP + 0.5, DG.UP + 1.6, t); amp = 1 - 0.25 * smooth(DG.UP + 0.8, DG.UP + 2.2, t); rate = 1.5 - 0.6 * smooth(DG.UP + 0.6, DG.UP + 2.2, t); cruise = t > DG.UP + 2.4 && t < DG.LAND0 - 0.6;
      if (hov > 0.6) yawT = f.yaw;
      K.look = 1; if (e < 0.35) P.set(DG_CX, 13, DG_CZ + 3); else if (dgSlots() && dgSlots().focus(DV3)) P.copy(DV3); else P.set(DG_CX, 3, DG_CZ);          // 一邊盤旋一邊低頭看石頭拼起來
    } else if (t < DG.PERCH) {                               // 7 降落：從機台後方飛過來，張翼煞住，落在機台頂上
      if (!d.land) { d.land = true; f.B0.copy(B); f.B1.copy(B).addScaledVector(V, DG.LAND / 4); f.B1.y -= 0.6; dgPerch(sh, f.B2); }
      k = (t - DG.LAND0) / DG.LAND; e = 1 - (1 - k) * (1 - k);
      dgBez(f.B0, f.B1, f.B2, e, B);
      flare = smooth(0.35, 0.72, k) * (1 - smooth(0.86, 1, k)); hov = smooth(0.3, 0.7, k); perch = smooth(0.72, 1, k); air = 1 - smooth(0.88, 1, k);
      amp = 0.55 + 0.45 * smooth(0.3, 0.6, k); rate = 1.0 + 0.55 * smooth(0.3, 0.7, k); K.look = 1 - smooth(0.7, 0.95, k); P.set(DG_CX, 5, DG_CZ + 1);          // 降落前盯著落腳的地方
      var hs1 = Math.hypot(V.x, V.z), vy1 = hs1 > 1.2 ? Math.atan2(V.x, V.z) : f.yaw;
      yawT = vy1 + dgWrap(-s * DG_PYAW - vy1) * smooth(0.45, 0.95, k); yawR = 4.5;
    } else {                                                 // 8 蹲在機台頂上
      dgPerch(sh, B); air = 0; perch = 1; amp = 0; rate = 0; yawT = -s * DG_PYAW;
      if (!d.thud2) { d.thud2 = true; F.thud = 3.6; }
    }
    // 速度、朝向、俯仰、側傾
    if (dt > 0) { DV3.subVectors(B, DV4).divideScalar(dt); V.lerp(DV3, Math.min(1, dt * 14)); }
    var hs = Math.hypot(V.x, V.z);
    if (yawT === null) yawT = hs > 1.2 ? Math.atan2(V.x, V.z) : f.yaw;
    var dy = dgWrap(yawT - f.yaw) * (1 - Math.exp(-dt * yawR));
    f.yaw += dy;
    if (dt > 0) f.yr += (dy / dt - f.yr) * Math.min(1, dt * 5);
    if (pitchT === null) pitchT = Math.max(-0.5, (-Math.atan2(V.y, Math.max(4, hs)) * 0.85 * (1 - hov) - 0.42 * hov) * air - 0.3 * flare);
    f.pitch += (pitchT - f.pitch) * (1 - Math.exp(-dt * (air > 0.05 ? 6 : 12)));
    var rollT = SG.clamp(-f.yr * hs * 0.055, -0.75, 0.75) * (1 - hov) * air * (1 - fold * 0.6);
    f.roll += (rollT - f.roll) * (1 - Math.exp(-dt * (air > 0.05 ? 4 : 12)));
    // 整隻繞著身體中心轉：算出腳底（模型原點）該在哪
    var cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), cp = Math.cos(f.pitch), sp = Math.sin(f.pitch), cr = Math.cos(f.roll), sr = Math.sin(f.roll), fl = m.data.flight;
    // 噴火的後座力：被自己的火往後推，一鬆口又盪回來
    d.rc = d.rc || [0, 0]; d.rc[1] += ((K.fire && air > 0.5 ? 1 : 0) - d.rc[0]) * 46 * dt - d.rc[1] * 5.2 * dt; d.rc[0] += d.rc[1] * dt; var rcx = -Math.sin(f.yaw) * 0.42 * d.rc[0], rcz = -Math.cos(f.yaw) * 0.42 * d.rc[0], rcy = 0.34 * d.rc[0] * air;
    fl.x = B.x - hb * (-sr * cy + cr * sp * sy); fl.y = Math.max(0, B.y - hb * cr * cp); fl.z = B.z - hb * (sr * sy + cr * sp * cy);
    fl.x += rcx * air; fl.y += rcy; fl.z += rcz * air;
    fl.yaw = f.yaw; fl.pitch = f.pitch; fl.roll = f.roll;
    F.crouch = crouch; F.gy = leap ? fl.y / m.size : 0; F.look = K.look > 0 ? P : null; F.lookK = K.look; F.mug = P.distanceToSquared(cam.position) < 0.25;
    if (perch > 0) dgHold(sh, F);
    d.clench = Math.max(0, (d.clench || 0) - dt * 1.3); F.clench = SG.clamp(d.clench, 0, 1);
    // 拍翅：每一下往下拍都有風聲；貼近地面時把地上的灰吹開
    amp *= d.bA === undefined ? 1 : Math.min(1, d.bA);
    if (dgBeat(d, dt, rate, cruise) && air > 0.5 && amp > 0.25) {
      sfx.play('flap.heavy', { x: B.x, y: B.y, z: B.z, gain: 0.45 + 0.55 * amp, pitch: 0.9 + 0.2 * rnd() });
      if (B.y - hb < 5) {
        var gk = 1 - (B.y - hb) / 5;
        SG.fx.groundBurst(B.x, B.z, 2.4 + 2.5 * gk, [0.3, 0.26, 0.22], { n: 0.35 * gk, wash: false });
        SG.fx.smoke(B.x, 0.2, B.z, Math.round(4 * gk), 4.5, 1.3, [0.16, 0.14, 0.12], 0.32, 0.5, 1.3);
      }
    }
    F.air = air; F.ph = f.ph; F.amp = amp; F.hover = hov; F.fold = fold; F.flare = flare; F.slam = slam; F.perch = perch;
    var spd = V.length();                                    // 飛得快的時候，翼尖拖著一串餘燼
    if (air > 0.6 && spd > 6 && m.C.anchors && m.C.anchors.wtipL) for (var wi = 0; wi < 2; wi++) {
      if (rnd() > dt * 4 * spd) continue;
      anchor(m, wi ? 'wtipR' : 'wtipL', DV3);
      SG.fx.emit(DV3.x, DV3.y, DV3.z, V.x * 0.15 + (rnd() - 0.5), V.y * 0.15 + (rnd() - 0.5), V.z * 0.15 + (rnd() - 0.5), 0.45 + rnd() * 0.4, 0.09, 0.02, 2.8, 1.2 + rnd() * 0.5, 0.3, SG.fx.S.GLOW, 0.6, 1.2, 0, 0, 0, 0, 0, 0.05, 1.2);
    }
  }

  /* ---------- 魔焰：火柱打在中庭中央，貼著地面往外燒（一道道火舌，不是整齊的圓） ---------- */
  function dgFinger(d, a) { return 0.5 + 0.28 * Math.sin(3 * a + d.fing[0]) + 0.22 * Math.sin(5 * a + d.fing[1]); }
  function dgGroundFire(d, dt, r, k) {
    var fx = SG.fx, want = dt * (60 + 26 * r) * k, n = Math.floor(want) + (rnd() < want % 1 ? 1 : 0), i, a, rr, x, z, hot;
    for (i = 0; i < n; i++) {
      a = rnd() * TAU; rr = r * (0.6 + 0.4 * dgFinger(d, a)) * (0.25 + 0.75 * Math.sqrt(rnd()));
      x = DG_CX + Math.sin(a) * rr; z = DG_CZ + Math.cos(a) * rr; hot = rnd();
      if (hot < 0.3) fx.emit(x, 0.06, z, 0, 0, 0, 0.55 + rnd() * 0.55, 1.3, 2.8 + rnd() * 1.2, 0.95, 0.3, 0.06, fx.S.FLAME, 0, 0, 0, 0, 1, rnd() * TAU, (rnd() - 0.5) * 2, 0.15, 1.2);      // 貼地翻滾的火
      else fx.emit(x, 0.15, z, (rnd() - 0.5) * 0.9, 1.5 + rnd() * 2.4, (rnd() - 0.5) * 0.9, 0.45 + rnd() * 0.5, 0.45, 1.1 + rnd() * 0.8, 1.5, 0.34 + hot * 0.3, 0.04 + hot * 0.08, fx.S.FLAME, -1.2, 1.2, 0, 0, 0, undefined, (rnd() - 0.5) * 3, 0.1, 1.0);
      if (rnd() < 0.16) fx.emit(x, 0.3, z, (rnd() - 0.5) * 1.2, 1.6 + rnd() * 2.6, (rnd() - 0.5) * 1.2, 0.9 + rnd() * 0.7, 0.3, 0.04, DG_ARC[0], DG_ARC[1], DG_ARC[2], fx.S.STAR, -0.4, 0.8, 0, 0, 0, rnd() * 1.5, 2, 0.1, 1.2);   // 魔焰：火裡升起奧術的星屑
      if (rnd() < 0.1) fx.emit(x, 0.3, z, (rnd() - 0.5) * 2, 3 + rnd() * 4, (rnd() - 0.5) * 2, 0.6 + rnd() * 0.5, 0.07, 0.02, 3, 1.4, 0.35, fx.S.SPARK, 5, 1, 0.04);
      if (rnd() < 0.05) fx.smoke(x, 0.8, z, 1, 0.6, 1.5, [0.03, 0.026, 0.028], 0.42, 1.4, 1.8);
    }
  }
  function dragonBurn(sh, dt) {
    var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, t = sh.t, K = d.kin, F = d.fly, L = SG.env.hitLight, i;
    var on = t >= DG.FIRE0 && t < DG.FIRE1;
    if (t >= DG.HOVER - 0.45 && t < DG.FIRE0) { K.inhale = 1; if (sfx.once(sh, 'inh0')) sfx.play('dragon.inhale', { x: d.f.B.x, y: d.f.B.y, z: d.f.B.z }); }
    if (t >= DG.HOVER - 0.45 && t < DG.FIRE1 + 0.2) { d.aim.set(DG_CX + 0.7 * Math.sin(t * 2.3), 0.3, DG_CZ + 0.7 * Math.cos(t * 1.9)); K.aimK = 1; }
    if (on) {
      K.fire = 1;
      anchor(m, 'mouth', V1); anchor(m, 'head', V2);
      V2.subVectors(V1, V2).normalize(); V3.subVectors(d.aim, V1);
      var len = V3.length(); V3.divideScalar(len || 1); V2.lerp(V3, 0.6).normalize();          // 以瞄準的方向為主，帶一點嘴實際的朝向
      fx.fire(V1, V2.x, V2.y, V2.z, dt, 1, len);
      if (sfx.once(sh, 'ign')) sfx.play('fire.start', V1);
      sfx.hold(sh, 'fire', 'fire.loop', { x: V1.x, y: V1.y, z: V1.z, life: 8 }).set({ x: V1.x, y: V1.y, z: V1.z });
      sfx.hold(sh, 'burn', 'fire.loop', { x: DG_CX, y: 0.5, z: DG_CZ, gain: 0.6, pitch: 0.8, life: 12 });
      L.position.set(DG_CX, 1.4, DG_CZ + 1); L.color.setRGB(1.0, 0.45, 0.12); fx.hitFlash(1.5);
      G.shake = Math.max(G.shake, 0.32);
    } else if (t >= DG.FIRE1 && sfx.once(sh, 'fireEnd')) { sfx.play('fire.end', { x: d.f.B.x, y: d.f.B.y, z: d.f.B.z }); sfx.drop(sh, 'fire', 0.35); }
    // 地上的火：往外燒到 d.rMax，收火之後慢慢小下去，撞地的那一下全被震熄
    if (t >= DG.FIRE0 + 0.2 && t < DG.SLAM) {
      var r = d.rMax * Math.pow(SG.clamp((t - DG.FIRE0 - 0.2) / (DG.FIRE1 - DG.FIRE0 - 0.6), 0, 1), 0.8);
      dgGroundFire(d, dt, Math.max(1.2, r), t < DG.FIRE1 ? 1 : 0.75 * (1 - smooth(DG.FIRE1, DG.SLAM - 0.2, t)) + 0.12);
      for (i = 0; i < d.vt.length; i++) {
        var q = d.vt[i], v = q.v, live = v.active && v.id === q.id && v.state === 0;
        if (q.st === 0 && (r >= q.dist - 1.2 || t >= DG.FIRE1 - 0.35)) { q.st = 1; if (live) freeze(v, [1.9, 0.6, 0.15], 0.85); }
        if (q.st === 1 && (r * 0.95 >= q.dist || t >= DG.FIRE1)) {
          q.st = 2;
          if (live) {
            center(v, V3);
            fx.glow(V3.x, V3.y, V3.z, 0.8, 3.2, 0.3, DG_HOT);
            fx.burst(V3.x, V3.y, V3.z, 14, 2, 7, 0.6, 0.08, [3.0, 1.4, 0.4], 5, 0.03, 2);
            for (var j = 0; j < 7; j++) fx.emit(V3.x + (rnd() - 0.5) * 0.8, 0.2 + rnd() * V3.y, V3.z + (rnd() - 0.5) * 0.8, 0, 2.5 + rnd() * 2.5, 0, 0.5 + rnd() * 0.3, 0.6, 1.5, 1.5, 0.45, 0.08, fx.S.FLAME, -1.5, 1.2, 0, 0, 0, undefined, (rnd() - 0.5) * 3, 0.1, 1.0);
            sfx.play('scorch', V3);
            payVictim(sh, v);
          } else { tally(sh, { hw: [[v.x, 1.2, v.z]] }, q.odds); }
        }
      }
    }
  }

  /* ---------- 重擊：砸地的那一下、被震出場外的怪物、城牆崩落、石塊拼成拉霸機 ---------- */
  function dragonSlam(sh, dt) {
    var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, t = sh.t, SL = dgSlots(), i;
    if (t >= DG.SLAM && !d.slammed) {
      d.slammed = true;
      sfx.drop(sh, 'burn', 0.25);
      fx.shock(DG_CX, DG_CZ, 17, [1.5, 0.75, 0.3]);
      fx.nova(DG_CX, 1.0, DG_CZ, 5.5, [2.6, 1.3, 0.45], { n: 1.2, up: 1.5, grav: 3 });
      fx.glow(DG_CX, 1.2, DG_CZ, 2.5, 13, 0.4, [3.2, 1.9, 0.8]);
      for (i = 0; i < 26; i++) {                               // 被震碎的石板：大塊的碎石往四周拋
        var a = rnd() * TAU, sp = 3 + rnd() * 9;
        fx.emit(DG_CX + Math.sin(a) * (1 + rnd() * 2), 0.2, DG_CZ + Math.cos(a) * (1 + rnd() * 2), Math.sin(a) * sp, 5 + rnd() * 9, Math.cos(a) * sp,
          1.0 + rnd() * 0.8, 0.16 + rnd() * 0.22, 0.1, 0.05, 0.045, 0.04, fx.S.SMOKE, 16, 0.3, 0, 0.95, 0, rnd() * TAU, (rnd() - 0.5) * 12, 0.02, 1);
      }
      for (i = 0; i < 14; i++) { var a2 = rnd() * TAU, r2 = 2 + rnd() * 9; fx.smoke(DG_CX + Math.sin(a2) * r2, 0.4, DG_CZ + Math.cos(a2) * r2, 1, 2.5, 2.2, [0.17, 0.15, 0.13], 0.42, 0.9, 2.2); }
      var L = SG.env.hitLight; L.position.set(DG_CX, 2, DG_CZ + 2); L.color.setRGB(1.0, 0.7, 0.4); fx.hitFlash(2.4);
      S.flash(1.0, 0.82, 0.6, 0.5);
      G.shake = Math.max(G.shake, 2.6);
      sfx.play('fall.huge', { x: DG_CX, y: 0, z: DG_CZ }); sfx.play('boom', { x: DG_CX, y: 0, z: DG_CZ }); sfx.play('slam', { x: DG_CX, y: 0, z: DG_CZ, gain: 0.9 });
      sfx.play('rumble', { gain: 0.9 }); sfx.duck(-9, 2.2);
      d.vt.forEach(function (q) {                              // 受害者在收火時就該派完了；保險起見這裡補齊
        if (q.st === 2) return;
        q.st = 2;
        if (q.v.active && q.v.id === q.id && q.v.state === 0) payVictim(sh, q.v);
        else { tally(sh, { hw: [[q.v.x, 1.2, q.v.z]] }, q.odds); }
      });
      // 沒被燒到的怪物：全部震出場外（表演結束才放回來）
      G.monsters.forEach(function (o) {
        if (!o.active || o.state !== 0 || o === m || o.held || o.show || !o.inst) return;
        var dx = o.x - DG_CX, dz = o.z - DG_CZ, l = Math.hypot(dx, dz) || 1;
        d.blown.push({ o: o, id: o.id, dx: dx / l, dz: dz / l, k: -Math.min(0.22, l * 0.016), hid: false });
      });
      if (SL) SL.rain(DG.RAIN);
      sh.grade = [0.95, 0.9, 1.0, 0.45];
    }
    for (i = 0; i < d.blown.length; i++) {
      var b = d.blown[i], o = b.o;
      if (!o.active || o.id !== b.id || !o.inst) continue;
      if (!b.hid) {
        b.k += dt / 0.5;
        var kk = Math.max(0, b.k);
        o.lift = 10 * kk * kk; o.kx = b.dx * 16 * kk; o.kz = b.dz * 16 * kk;
        if (b.k >= 1) { b.hid = true; o.lift = 0; o.kx = o.kz = 0; }
      }
      if (b.hid) o.inst.group.visible = false;
    }
    if (SL && t >= DG.ASM0 && !d.asm) {
      d.asm = true; SL.assemble(DG.ASM);
      sh.grade = [0.82, 0.88, 1.18, 0.42];
      sfx.play('magic.swell', { x: DG_CX, y: 2, z: DG_CZ });
    }
    if (t >= DG.PERCH && !d.perched) {                         // 落在機台頂上：一震、頂上的灰全揚起來
      d.perched = true; d.clench = 1.6;
      dgPerch(sh, DV2); DV2.y -= dgHB(m);
      fx.burst(DV2.x, DV2.y + 0.2, DV2.z, 26, 2, 8, 0.7, 0.07, [0.9, 0.8, 0.65], 9, 0.03, 2);
      for (i = 0; i < 10; i++) fx.smoke(DV2.x + (rnd() - 0.5) * 5, DV2.y + 0.2, DV2.z + (rnd() - 0.5) * 2.4, 1, 2.2, 1.5, [0.2, 0.18, 0.16], 0.4, 0.5, 1.6);
      G.shake = Math.max(G.shake, 1.3);
      sfx.play('fall.heavy', { x: DV2.x, y: DV2.y, z: DV2.z }); sfx.play('stone.crash', { x: DV2.x, y: DV2.y, z: DV2.z, gain: 0.6 });
      sh.grade = [1.12, 0.96, 0.82, 0.42];
    }
  }

  /* ---------- 拉霸：吸氣 → 朝爐口噴火 → 滾輪轉 → 一個一個停 → 開獎 ---------- */
  var DG_SP = { INH: 1.1, LEAD: 0.4, INHF: 1.65, AT: [1.1, 1.65, 2.35], ATF: [1.2, 1.95, 3.3], SHOW: 1.3, SHOWF: 2.6, MISS: 0.85 };
  /* 三次噴火三種演法（吸氣時 / 噴的時候 / 盯著滾輪時）：第一次漫不經心，第二次換一側、壓得更低，最後一次整隻撐起來再砸下去 */
  var DG_ACT = [{ a: { lean: -0.5, pride: 0.5 }, b: { rise: 0.15, lean: 0.35 }, c: { low: 0.55, lean: -0.3 } }, { a: { lean: 0.8, rise: 0.12 }, b: { rise: 0.1, lean: -0.45 }, c: { low: 0.8, lean: 0.55 } }, { a: { rise: 0.3, pride: 1 }, b: { rise: 0.32, lean: 0.1 }, c: { low: 1.0, lean: -0.6 } }];
  /* 火從哪裡出來：張開的上下顎中間、靠近喉嚨的地方 */
  function dgMaw(m, out) { var j = m.inst.bones.jaw; DV4.set(0, 0.02, 1.15); j.localToWorld(DV4); out.lerp(DV4, 0.5); return out.lerp(j.getWorldPosition(DV4), 0.5); }
  function dgPose(K, o) { for (var k in o) K[k] = o[k]; }
  function dragonSpins(sh, dt) {
    var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, t = sh.t, SL = dgSlots(), sp = d.sp, K = d.kin, F = d.fly, plan = d.plan, n = plan.parts.length;
    if (t < DG.PERCH) return false;
    if (t < DG.SPIN0) { K.roar = t > DG.PERCH + 0.16 && t < DG.SPIN0 - 0.25 ? 1 : 0; K.rise = 0.35 * K.roar; K.pride = 1; if (sfx.once(sh, 'roar2')) { sfx.play('dragon.roar', { x: d.f.B.x, y: d.f.B.y + 2, z: d.f.B.z, pitch: 0.95 }); G.shake = Math.max(G.shake, 0.7); } return false; }
    var last = sp.j === n - 1, at = last ? DG_SP.ATF : DG_SP.AT, u = t - sp.t0, I = DV2;
    if (SL) SL.intake(I); else I.set(DG_CX, 4.7, DG_CZ + 1.9);
    if (sp.st === 0) { sp.st = 1; sp.t0 = t; u = 0; sfx.play('dragon.inhale', { x: d.f.B.x, y: d.f.B.y + 2, z: d.f.B.z, pitch: last ? 0.72 : 0.86 }); if (SL) SL.win(-1); }
    var A = DG_ACT[last ? 2 : sp.j % 2], P = d.look, ri;
    if (sp.st === 1) dgPose(K, A.a); else if (sp.st === 2 || sp.fire) dgPose(K, A.b); else if (sp.st === 3 || sp.st === 5) dgPose(K, A.c);
    if (sp.st === 1 || sp.st === 2 || sp.fire) { d.aim.copy(I); K.aimK = sp.st === 1 ? smooth(0.1, 0.4, u) : 1; }
    else if (sp.st >= 3 && sp.st <= 5) {                         // 火收了：探頭往下，哪一輪快停了就看哪一輪
      ri = sp.st > 3 ? 2 : u < at[0] ? 0 : u < at[1] ? 1 : 2; K.look = 1; P.set(DG_CX + (ri - 1) * 1.7 - d.s * 0.3, 2.3, DG_CZ + 3.2);
    } else if (sp.st === 6) { K.look = last && u < 1.7 ? 0 : 1; P.copy(cam.position); }      // 開出來了：抬眼看玩家      // 火收了：從機台頂探頭往下盯著滾輪看（頭壓低，固定機位裡整顆頭都在畫面內）；大獎時仰天怒吼
    if (sp.st === 1) {                                         // 吸氣
      K.inhale = 1; F.chg = SG.clamp(u / (last ? DG_SP.INHF : DG_SP.INH), 0, 1);
      G.shake = Math.max(G.shake, 0.10 * smooth(0.45, 1, F.chg) * (last ? 1.6 : 1));                 // 憋到快爆：地面跟著隱隱震動
      if (u >= (last ? DG_SP.INHF : DG_SP.INH)) { sp.st = 2; sp.t0 = t; sp.tF = t; sp.fire = true; G.shake = Math.max(G.shake, last ? 1.0 : 0.7); anchor(m, 'mouth', V1); sfx.play('fire.start', V1); }
    } else if (sp.st === 2) {                                  // 火灌進爐口，一會兒之後滾輪轉起來
      if (u >= DG_SP.LEAD) {
        sp.st = 3; sp.t0 = t; sp.tEnd = t + at[2]; sp.tOff = t + at[last ? 1 : 0] + 0.15;
        var stops = [plan.syms[sp.j], plan.syms[sp.j], plan.syms[sp.j]];
        if (SL) SL.spin(stops, { at: at, short: last });
        G.shake = Math.max(G.shake, 0.5);
      }
    } else if (sp.st === 3) {                                  // 轉動中：第一輪停了就收火（最後一次燒到第二輪）
      if (sp.fire && t >= sp.tOff) { sp.fire = false; sfx.play('fire.end', { x: I.x, y: I.y, z: I.z, gain: 0.7 }); sfx.drop(sh, 'fire', 0.3); }
      if (last && !sp.heart && u >= at[1]) { sp.heart = true; sfx.play('heartbeat', { gain: 0.9 }); sfx.play('riser', { gain: 0.6 }); }
      if (SL ? !SL.spinning && u > 0.4 : t >= sp.tEnd) {
        if (last) { sp.st = 4; sp.t0 = t; sfx.play('dragon.roar', { x: d.f.B.x, y: d.f.B.y + 2, z: d.f.B.z, gain: 0.5, pitch: 1.25 }); }
        else dragonWin(sh);
      }
    } else if (sp.st === 4) {                                  // 最後一次：第三輪差一格。古龍低吼、一跺腳，滾輪才落定
      K.stomp = smooth(0.08, 0.5, u) * (1 - smooth(DG_SP.MISS - 0.09, DG_SP.MISS, u)); if (u > DG_SP.MISS - 0.09) F.stomp = Math.min(F.stomp, K.stomp); K.low = 0.7 * (1 - K.stomp); K.rise = 0.32 * K.stomp; K.lean = -0.5; K.roar = 0.22 * smooth(0, 0.3, u);
      if (u >= DG_SP.MISS) {
        F.thud = 2.2; F.stomp = 0;
        sp.st = 5; sp.t0 = t;
        if (SL) SL.nudge();
        m.kickV += 2.2; d.clench = 1.4; G.shake = Math.max(G.shake, 1.1);
        dgPerch(sh, DV3); DV3.y -= dgHB(m);
        fx.burst(DV3.x, DV3.y + 0.1, DV3.z, 18, 2, 7, 0.6, 0.06, [0.9, 0.8, 0.65], 9, 0.03, 2);
        sfx.play('slam', { x: DV3.x, y: DV3.y, z: DV3.z, gain: 0.8 }); sfx.play('step.heavy', { x: DV3.x, y: DV3.y, z: DV3.z });
      }
    } else if (sp.st === 5) {
      if (u >= 0.3 && (!SL || !SL.spinning)) dragonWin(sh);
    } else if (sp.st === 6) {                                  // 開獎的那一格亮著；時間到就下一次，或落幕
      if (last) { K.roar = u > 0.22 && u < 1.6 ? 1 : 0; K.rise = u < 1.9 ? 0.56 : 0.28; K.pride = 1; K.inhale = u < 0.22 ? 1 : 0; }
      else { K.pride = 0.7; K.low = 0.25; K.lean = (sp.j % 2 ? 0.5 : -0.5); K.jaw = 0.5 * smooth(0.25, 0.4, u) * (1 - smooth(0.5, 0.75, u)); }     // 得意：昂首、鼻孔哼一口氣
      if (u >= (last ? DG_SP.SHOWF : DG_SP.SHOW)) {
        if (!last) { sp.j++; sp.st = 0; sp.heart = false; }
        else return true;
      }
    }
    if (sp.fire) {                                             // 龍焰灌進爐口
      K.fire = 1;
      anchor(m, 'mouth', V1); anchor(m, 'head', V2);
      V2.subVectors(V1, V2).normalize(); dgMaw(m, V1); V3.subVectors(I, V1);
      var len = V3.length(); V3.divideScalar(len || 1); V2.lerp(V3, 0.93).normalize();
      if (t - sp.tF > 0.09) fx.fire(V1, V2.x, V2.y, V2.z, dt, 0.8 + 0.8 * (1 - smooth(0.12, 0.5, t - sp.tF)), Math.max(1.2, len));
      sfx.hold(sh, 'fire', 'fire.loop', { x: V1.x, y: V1.y, z: V1.z, life: 8 }).set({ x: V1.x, y: V1.y, z: V1.z });
      if (SL) SL.fire(1);
      var L = SG.env.hitLight; L.position.set(I.x, I.y + 0.4, I.z + 1.5); L.color.setRGB(1.0, 0.5, 0.15); fx.hitFlash(1.2);
      G.shake = Math.max(G.shake, 0.22);
    }
    return false;
  }
  function dragonWin(sh) {
    var d = sh.data, fx = SG.fx, G = SG.game, SL = dgSlots(), sp = d.sp, plan = d.plan, j = sp.j, a = plan.parts[j], sym = plan.syms[j], last = j === plan.parts.length - 1, i;
    var c = SL && SL.SYMS[sym] ? SL.SYMS[sym].c : [3.2, 2.2, 0.8], cm = Math.max(c[0], c[1], c[2], 0.01);
    sp.st = 6; sp.t0 = sh.t;
    if (SL) { SL.win(sym, '×' + a); if (last && SL.jackpot) SL.jackpot(); SL.tray(DV3); } else DV3.set(DG_CX, 0.8, DG_CZ + 2);
    tally(sh, { hw: [[DV3.x, DV3.y, DV3.z]] }, a);
    d.pop = { text: 'x' + a, win: Math.round(sh.bet * a), t: sh.t, big: last };
    for (i = 0; i < 3; i++) {
      if (SL) SL.reel(i, DV4); else DV4.set(DG_CX + (i - 1) * 1.9, 2.6, DG_CZ + 1.7);
      fx.burst(DV4.x, DV4.y, DV4.z + 0.2, last ? 22 : 12, 2, last ? 10 : 7, 0.6, 0.07, c, 6, 0.04, 2);
    }
    var L = SG.env.hitLight; L.position.set(DG_CX, 2.8, DG_CZ + 3.5); L.color.setRGB(c[0] / cm, c[1] / cm, c[2] / cm); fx.hitFlash(last ? 2.2 : 1.2);
    S.flash(c[0] / cm, c[1] / cm, c[2] / cm, last ? 0.32 : 0.1);
    G.shake = Math.max(G.shake, last ? 1.6 : 0.6);
    if (last) {
      // 最後一次：整座機台噴發 —— 火從頂上衝出來、金幣從出幣口湧出來
      fx.nova(DG_CX, 3.2, DG_CZ + 1.6, 4.5, [3.0, 1.6, 0.5], { n: 1.1, up: 2 });
      fx.coins(DV3.x, DV3.y, DV3.z, 40, 0, { sp: 1.5, vy: [5, 10] });
      sfx.play('boom', { x: DG_CX, y: 3, z: DG_CZ }); sfx.play('choir'); sfx.play('coins.l'); sfx.play('dragon.roar', { x: d.f.B.x, y: d.f.B.y + 2, z: d.f.B.z }); sfx.duck(-8, 2);
    } else { sfx.play('res.coin', { x: DV3.x, y: DV3.y, z: DV3.z }); sfx.play(j ? 'coins.l' : 'coins.m', { x: DV3.x, y: DV3.y, z: DV3.z, gain: 0.8 }); }
  }

  /* ---------- 2D 介面：累計倍率、剩餘次數、每次開獎的倍率與贏分 ---------- */
  function dragonHud(sh, g) {
    var d = sh.data, t = sh.t, sp = d.sp, n = d.plan.parts.length, slotOn = t >= DG.SPIN0 - 0.3, side = t >= DG.ASM1 - 0.55, x = side ? 1072 : SG.W / 2, y = side ? 182 : 104, a = 1, k;
    if (d.fin !== undefined) a = Math.max(0, 1 - (t - d.fin - 0.3) / 0.4);
    if (a <= 0) return;
    g.save();
    if (slotOn) {                                              // 剩餘次數
      var txt = '第 ' + Math.min(n, sp.j + 1) + '/' + n + ' 轉';
      g.globalAlpha = a * SG.clamp((t - DG.SPIN0 + 0.3) / 0.3, 0, 1);
      g.font = "700 20px 'Noto Serif TC','Microsoft JhengHei',serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
      var tw = g.measureText(txt).width + 44, pill = SG.uiImg && SG.uiImg('plate_pill');
      if (pill && pill.ok) g.drawImage(pill, x - tw / 2, y - 66, tw, 36); else { g.fillStyle = 'rgba(20,14,26,0.8)'; g.fillRect(x - tw / 2, y - 64, tw, 32); }
      g.fillStyle = sp.j < n - 1 ? '#fff0d8' : '#ffd98a'; g.fillText(txt, x, y - 47);
    }
    g.globalAlpha = a;
    if (sh.shown > 0) hudText(g, 'x' + Math.round(sh.shown), x, y, (side ? 0.72 : 0.66) * (1 + 0.28 * Math.max(0, 1 - (t - sh.bumpT) / 0.25)));     // 累計倍率
    if (d.pop) {                                               // 這一次開出來的倍率與贏分：跳出來，停一下再淡掉
      k = t - d.pop.t;
      var hold = d.pop.big ? 1.9 : 1.15, pa = a * (k > hold ? Math.max(0, 1 - (k - hold) / 0.25) : 1);
      if (pa > 0) {
        g.globalAlpha = pa;
        hudText(g, d.pop.text, 282, d.pop.big ? 172 : 178, (d.pop.big ? 1.5 : 1.05) * popK(k / 0.3));
        if (k > 0.25) { g.globalAlpha = pa * Math.min(1, (k - 0.25) / 0.2); hudText(g, '+' + d.pop.win.toLocaleString('en-US'), 282, d.pop.big ? 248 : 236, 0.56 * popK((k - 0.25) / 0.28)); }
      }
    }
    g.restore();
  }

  /* ---------- 運鏡 ----------
   * 每一段一個機位（CV 鏡頭位置、CT 看的點、fov），用臨界阻尼的彈簧追過去；鏡頭一律站在靠巫師的這一側往中庭拍（背後沒有佈景）。
   *   怒吼  低角度斜前方仰拍，慢慢推近                 升空  搖臂升起、往後拉，跟著牠飛向中庭
   *   魔焰  貼近地面的廣角：前景是燒過來的火，仰看懸在半空的龍   盤旋  升到高處的側邊，跟拍牠繞一圈（從鏡頭前掠過）
   *   俯衝  鏡頭跟著牠一起栽到地面，正對撞擊點         崩落  往上、往後拉開成大全景：四周的城牆崩落、石塊砸進中庭
   *   組裝  繞著機台轉小半圈、一路升高，跟著越疊越高的機台往上搖   降落  低角度仰拍：龍從機台後方飛過來、張翼落在頂上
   *   拉霸  一個固定機位：整座機台與機台頂上的古龍從頭到尾都在畫面裡，不換機位、不推近（只有最後一轉與大獎各一個很慢的變焦）
   *   落幕  搖臂升起俯看燃盡的龍，機台崩解時收回平常視角 */
  /* ---------- 跟拍燈 ----------
   * 夜空裡的古龍只吃得到月光，從下面看是一團黑影。借用魔杖那盞點光源（表演期間不能施法，它閒著；fx.js 看 env.spellHold 讓出來），
   * 掛在古龍身前、偏鏡頭的那一側、比牠低一點（鏡頭多半從下往上看：照亮肚子、脖子與翼膜的底面）；停在機台頂上時退遠一點、調暗一點（不把機台正面燒白）。
   * 還在地面上的時候不亮（那裡有火盆照著）。 */
  function dragonLight(sh, dt) {
    var env = SG.env, L = env.spellLight, d = sh.data, B = d.f.B, t = sh.t, pk = d.fly.perch, k, w;
    if (!L) return;
    if (!env.spellHold) { env.spellHold = true; d.lk = 0; L.distance = 22; L.color.setRGB(1.0, 0.74, 0.5); }
    k = d.fin !== undefined ? 0 : smooth(3.4, 6.4, B.y) * smooth(DG.ROAR, DG.ROAR + 1.4, t);
    d.lk = kit.damp(d.lk, k, d.fin !== undefined ? 2.2 : 3.5, dt);
    DV4.subVectors(cam.position, B); DV4.y = 0; w = DV4.length() || 1;
    L.position.copy(B).addScaledVector(DV4, (4.6 + 2.2 * pk) / w);
    L.position.y = Math.max(4.2, B.y - 2.0 + 0.4 * pk);
    L.intensity = DG_KEY * (1 - 0.18 * pk) * d.lk * (1 + 0.5 * d.fly.fire * (0.75 + 0.25 * Math.sin(t * 31) * Math.sin(t * 17.3)));
  }
  function dragonCam(sh, dt) {
    var d = sh.data, m = sh.m, t = sh.t, f = d.f, s = d.s, B = f.B, SL = dgSlots(), sp = d.sp, c, k, u, a, omP = 2.6, omQ = 4.0, fov = 44, fr = 2.5, hand = 1, occ = t < DG.SLAM + 0.75;
    if (d.camDone) return;
    c = cineInit(sh, B);
    if (d.fin !== undefined && t >= d.fin + 0.9) {            // 落幕：回到平常視角，到了就把鏡頭交還
      CV.copy(cam.base.position); cam.base.getWorldDirection(CA); CT.copy(CV).addScaledVector(CA, 20); omP = 3.0; omQ = 3.0; fov = 40; hand = 0; occ = false;
      if (t >= d.fin + DG.OUT - 0.1) { camOccluders(sh, c.p, c.q, false); sh.camShot = null; d.camDone = true; return; }
    } else if (d.fin !== undefined) {                          // 燃盡：搖臂升起來俯看機台頂（也是回平常視角的中繼點：先升高，才不會貼地穿過露台的矮牆與火盆）
      CV.set(-s * 2.2, 6.0, DG_CZ + 14.5); CT.set(DG_CX, 5.0, DG_CZ); omP = 3.4; omQ = 4.0; fov = 50;
    } else if (t < DG.ROAR + 0.1) {
      CV.set(d.gx, 0, d.gz).addScaledVector(d.F, 8.4).addScaledVector(d.Sd, -s * 2.8); CV.y = 1.9;
      anchor(m, 'head', CT); CT.lerp(DV1.set(d.gx, 2.8, d.gz), 0.45); omP = 2.4; fov = 40 - 4 * smooth(0, DG.ROAR, t);
    } else if (t < DG.HOVER + 0.15) {
      CV.set(-s * 5.5, 3.0, 4.2); CT.copy(B).addScaledVector(f.V, 0.2); omP = 1.9; omQ = 5; fov = 47;
    } else if (t < DG.FIRE1 + 0.1) {
      u = SG.clamp((t - DG.HOVER) / (DG.FIRE1 - DG.HOVER), 0, 1);
      CV.set(-s * (4.6 - 2.6 * u), 1.25, 4.3 - 0.9 * u); CT.set(DG_CX, 1.0, DG_CZ).lerp(B, 0.72); omP = 2.0; fov = 54;
    } else if (t < DG.DIVE - 0.12) {
      CV.set(s * 8.0, 8.2, 5.4); CT.set(DG_CX, 2.5, DG_CZ).lerp(B, 0.6); omP = 2.2; omQ = 5.5; fov = 45; fr = 5;
    } else if (t < DG.SLAM + 0.4) {
      CV.set(-s * 2.4, 1.1, 2.3); CT.set(DG_CX, 1.4, DG_CZ).lerp(B, t < DG.SLAM ? 0.5 : 0.2); omP = 4.6; omQ = 7.5; fov = 42; fr = 4;
    } else if (t < DG.ASM0 - 0.1) {
      u = (t - DG.SLAM - 0.4) / (DG.ASM0 - DG.SLAM - 0.5);
      CV.set(-s * (9.5 - 1.5 * u), 7.6 + 0.6 * u, 4.6); CT.set(s * (2.6 - 1.6 * u), 3.0, -9.5 + 1.5 * u);
      if (SL && SL.focus(DV1)) CT.lerp(DV1, 0.18);
      omP = 3.0; omQ = 3.6; fov = 56; fr = 3;
    } else if (t < DG.ASM1 - 0.55) {
      u = SG.clamp((t - DG.ASM0) / DG.ASM, 0, 1); k = SL ? SL.progress || 0 : u;
      a = -s * (0.85 - 0.62 * (u * u * (3 - 2 * u))); var R = 12.6 - 2.4 * u;
      CV.set(DG_CX + Math.sin(a) * R, 2.3 + 2.4 * u, DG_CZ + Math.cos(a) * R); CT.set(DG_CX, 1.3 + 2.7 * k, DG_CZ);
      if (SL && SL.focus(DV1)) CT.lerp(DV1, 0.28);
      omP = 2.4; omQ = 3.4; fov = 47 - 4 * u;
    } else if (t < DG.PERCH + 0.15) {
      dgPerch(sh, DV1);
      CV.set(-s * 3.0, 2.0, DG_CZ + 14.5); CT.set(DG_CX, 5.9, DG_CZ).lerp(B, 0.24); omP = 2.6; omQ = 4.0; fov = 56;
    } else if (t < DG.SPIN0) {
      anchor(m, 'head', CT); CT.lerp(DV1.set(DG_CX, 4.6, DG_CZ), 0.64);
      CV.set(-s * 2.2, 2.4, DG_CZ + 14.3); omP = 2.6; fov = 53 - 3 * smooth(DG.PERCH, DG.SPIN0, t);
    } else {
      // 拉霸：從頭到尾一個固定機位（正面、退到最遠），整座機台與機台頂上的古龍一直都在畫面裡 ——
      //   吸氣、噴火、轉動、開獎都不換機位、不推近。只有兩個很慢的變焦（位置不動）：
      //   最後一轉等第三輪時稍微收一點；開出大獎時放寬，讓張翼怒吼的古龍整隻進畫面
      var last = sp.j === d.plan.parts.length - 1;
      CV.set(-s * 1.0, 3.6, DG_CZ + 14.5); CT.set(DG_CX, 5.75, DG_CZ); omP = 2.2; omQ = 2.4; fov = 58; fr = 1.6; hand = 0.4;     // 畫面底留給押注列：地面（機台底）在它上緣
      if (last && sp.st >= 3 && sp.st <= 5) {
        k = sp.st > 3 ? 1 : smooth(sp.t0 + DG_SP.ATF[1] - 0.1, sp.t0 + DG_SP.ATF[2], t);
        fov = 58 - k; CT.y = 5.75; fr = 1.2;
      } else if (last && sp.st === 6) { fov = 58; CT.y = 5.75; fr = 2.0; }
    }
    if (hand > 0) {                                            // 手持的細微晃動；鏡頭不出場地、不鑽到地下
      CV.x += (Math.sin(t * 1.7) * 0.05 + Math.sin(t * 3.3 + 1) * 0.025) * hand; CV.y += Math.sin(t * 1.3 + 2) * 0.04 * hand;
      CV.x = SG.clamp(CV.x, -12.5, 12.5); CV.y = Math.max(CV.y, 1.0); CV.z = SG.clamp(CV.z, -16, 8.0);
    }
    camSpring(c.p, c.v, CV, omP, dt); camSpring(c.q, c.qv, CT, omQ, dt);
    c.f += (fov - c.f) * (1 - Math.exp(-dt * fr));
    sh.camShot.fov = c.f;
    camOccluders(sh, c.p, c.q, occ && cineOwner() === sh, t > DG.HOVER ? 5 : 2.2, true);   // 前景的怪物全藏起來（主角身邊的、中央一帶正在被燒的留著）
  }

  SHOWS.dragon = {
    title: '龍焰拉霸', grade: [1.3, 0.85, 0.6, 0.5], camK: 0, stage: true,
    start: function (sh) {
      var m = sh.m, G = SG.game, d = sh.data, all = [], sz = m.size, SL = dgSlots(), C = cam.home.pos;
      G.hold = true; G.noFire = true; G.cinema = true;         // 從這一幀到落幕都不能施法（cleanup 會還原）
      sh.noBanner = true; sh.camK = 0;
      d.s = m.x >= DG_CX ? 1 : -1;                             // 這一場的左右（鏡頭站哪一側、往哪邊繞）：看古龍在哪一側被擊倒
      // 受害者：離中庭中央近的優先（火從中央往外燒）；古龍自己至少留一半多給拉霸
      G.monsters.forEach(function (o) { if (o.active && o.state === 0 && !o.held && o !== m) all.push(o); });
      all.sort(function (a, b) { return Math.hypot(a.x - DG_CX, a.z - DG_CZ) - Math.hypot(b.x - DG_CX, b.z - DG_CZ); });
      take(sh, all, 12, Math.max(40, Math.round(sh.T * 0.55)));
      var self = sh.T, far = 0;
      d.vt = sh.victims.map(function (v) {
        var dist = Math.hypot(v.x - DG_CX, v.z - DG_CZ);
        self -= v.def.odds; far = Math.max(far, dist); v.data.slow = 0.12;
        return { v: v, id: v.id, odds: v.def.odds, dist: dist, st: 0 };
      });
      d.rMax = Math.max(7.5, far + 0.8);
      d.plan = dragonPlan(self, SL ? SL.SYMS.length : 7, DG.SPINS);
      d.gx = m.x; d.gz = m.z; d.yaw0 = m.yaw;
      d.F = new THREE.Vector3(C.x - m.x, 0, C.z - m.z).normalize();                 // 古龍 → 鏡頭（水平）
      d.Sd = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d.F);
      d.f = { B: new THREE.Vector3(m.x, dgHB(m), m.z), V: new THREE.Vector3(), B0: new THREE.Vector3(), B1: new THREE.Vector3(), B2: new THREE.Vector3(), yaw: m.yaw, pitch: 0, roll: 0, ph: 0, yr: 0 };
      d.fly = m.data.fly = { air: 0, ph: 0, amp: 0, hover: 0, fold: 0, flare: 0, slam: 0, perch: 0, inhale: 0, fire: 0, roar: 0, jaw: 0, aim: new THREE.Vector3(m.x, 3, m.z + 5), aimK: 0,
        crouch: 0, ext: 0, wide: 0, gd: 0, flap: 0, imp: 0, gy: 0, thud: 0, rise: 0, low: 0, lean: 0, pride: 0, stomp: 0, look: null, lookK: 0 };
      m.data.flight = { x: m.x, y: 0, z: m.z, yaw: m.yaw, pitch: 0, roll: 0 };
      m.data.fireAim = null;
      d.aim = d.fly.aim; d.kin = { inhale: 0, fire: 0, roar: 0, aimK: 0 }; d.look = new THREE.Vector3();
      d.sp = { j: 0, st: 0, t0: 0, fire: false, heart: false };
      d.pop = null; d.blown = []; d.fing = [rnd() * TAU, rnd() * TAU];
      if (SL) SL.begin({ x: DG_CX, z: DG_CZ, pay: d.plan.pay, seed: (rnd() * 1e6) | 0 });
      sh.draw = function (g) { dragonHud(sh, g); };
      sh.grade = SHOWS.dragon.grade.slice();
      S.flash(1.0, 0.5, 0.2, 0.3);
      G.shake = Math.max(G.shake, 1.2);
      sfx.play('dragon.roar', { x: m.x, y: m.y + 4, z: m.z }); sfx.duck(-8, 2);
    },
    cleanup: function (sh) {
      var d = sh.data, SL = dgSlots();
      SG.game.noFire = false; sh.draw = null;
      if (SG.env.spellHold) { SG.env.spellHold = false; SG.env.spellLight.distance = 9; }     // 跟拍燈還給魔杖
      if (SL && SL.on && SL.phase !== 'collapse') SL.hide();
      (d.blown || []).forEach(function (b) {                   // 被震出場外的怪物放回來
        var o = b.o;
        if (!o.active || o.id !== b.id || !o.inst) return;
        o.inst.group.visible = true; o.lift = 0; o.kx = o.kz = 0;
      });
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, G = SG.game, t = sh.t, K = d.kin, F = d.fly, SL = dgSlots(), over;
      G.fieldK = kit.damp(G.fieldK, t < DG.SLAM ? 0.3 : 0.12, 4, dt);
      if (sh.epi) {
        // ---- 落幕：古龍已經燃盡（正在化成灰）、機台崩解；鏡頭回到平常視角，接著總結面板滾分 ----
        dragonSlam(sh, dt);
        if (!d.col && t >= d.fin + DG.BURN * 0.5) { d.col = t; if (SL) SL.collapse(DG.OUT - DG.BURN * 0.5 - 0.2); }
        if (d.col && m.active && m.id === d.mid && m.state === 1 && m.data.flight) {      // 腳下的頂板塌了：還沒燒完的殘骸跟著往下掉
          over = t - d.col - 0.12; if (over > 0) m.data.flight.y = Math.max(0, d.py - 5 * over * over);
        }
        dragonCam(sh, dt);
        dragonLight(sh, dt);
        if (!sh.summed && t >= d.fin + DG.OUT - 0.6) sumUp(sh);
        return t >= d.fin + DG.OUT;
      }
      m.act = 1; m.actT = 0;                                   // 停在原本的路徑上（位置由 flight 接管；有 fly 時 dragon.js 不看 act）
      K.inhale = K.fire = K.roar = K.aimK = K.rise = K.low = K.lean = K.pride = K.stomp = K.jaw = K.look = 0;
      if (t < DG.ROAR) { K.inhale = t < 0.24 ? 1 : 0; K.roar = t > 0.24 && t < DG.ROAR - 0.42 ? 1 : 0; K.pride = K.roar; }
      dragonFlight(sh, dt);
      dragonBurn(sh, dt);
      dragonSlam(sh, dt);
      over = dragonSpins(sh, dt);
      F.inhale = kit.damp(F.inhale, K.inhale, 7, dt); F.fire = kit.damp(F.fire, K.fire, 10, dt);
      if (!(d.sp && d.sp.st === 1)) F.chg = kit.damp(F.chg || 0, 0, 10, dt);
      F.roar = kit.damp(F.roar, K.roar, 6, dt); F.aimK = kit.damp(F.aimK, K.aimK, 5, dt);
      F.jaw = Math.max(F.fire, F.roar, K.jaw); F.look = K.look > 0 ? d.look : null; F.lookK = K.look; F.mug = d.look.distanceToSquared(cam.position) < 0.25;          // 看著鏡頭：收下巴
     
      F.rise = kit.damp(F.rise, K.rise, 5.5, dt); F.low = kit.damp(F.low, K.low, 5, dt); F.lean = kit.damp(F.lean, K.lean, 3.4, dt); F.pride = kit.damp(F.pride, K.pride, 5, dt); F.stomp = kit.damp(F.stomp, K.stomp, 9, dt);
      dragonCam(sh, dt);
      dragonLight(sh, dt);
      if (over) {
        // 最後一次開完：古龍在機台頂上燃盡（照一般的擊殺化成灰，剩下的倍率——正常是 0——在這裡結清）；燒到一半機台失去魔力、從頂上開始崩，表演繼續演完落幕
        d.fin = t; sh.epi = true; d.mid = m.id; d.py = m.data.flight.y;
        sh.grade = [1.0, 0.95, 0.9, 0.2];
        finish(sh);
        m.dieDur = DG.BURN;                                    // 燃盡得比平常快：牠化成餘燼了，機台才跟著崩
      }
      return false;
    }
  };

  /* ---------- 貪婪寶箱「貪婪開箱」 ----------
   * 沒有受害者，整場的倍率都是牠自己的。總倍率拆成 3～7 份（一份比一份大），一輪一輪「集氣 → 噴光」吐出來：
   *   集氣  箱蓋壓緊、整口箱子越抖越兇，金光從縫裡漏出來、光點往箱子裡吸、地上的金粉一陣一陣被收進箱子；頭上的集氣環一路填滿
   *   噴光  箱蓋猛地掀開，一道金光柱衝上天；金幣、寶石、金屑一股腦往外狂噴，撒得滿地都是，頭上跳出大大的「+xN」
   * 最後一輪照樣集氣——環快滿的時候光開始閃、接不上，噗地冒出一口灰煙：噴光失敗，箱子累垮倒下。
   * 鏡頭：開場推近到箱子正前方後就定住不動（只有噴光的震動），期間暫停施法；結束後鏡頭回到平常視角，再跳出總結面板滾分。 */
  var CH_GOLD = [2.6, 1.8, 0.5], CH_HOT = [3.6, 3.0, 1.5], CH_ASH = [0.13, 0.12, 0.11];
  var CH_GEMS = [[2.4, 0.25, 0.3], [0.3, 2.0, 0.6], [0.35, 0.8, 2.6], [1.6, 0.4, 2.2]];   // 紅寶石、祖母綠、藍寶石、紫水晶
  var CH_IN = 1.25, CH_GAP = 0.55, CH_FIZ = 1.55, CH_SAG = 0.95;   // 開場（鏡頭推到定位、標題快退場才開始集氣）、噴完到下一輪集氣、失敗那一輪集氣多久熄火、熄火後多久倒下
  /* 總倍率拆成 n 份：一份比一份大（1.3 倍遞增），每份至少 1，加總剛好是 T */
  function chestParts(T, n) {
    var w = [], sw = 0, out = [], acc = 0, i;
    for (i = 0; i < n; i++) { w.push(Math.pow(1.3, i)); sw += w[i]; }
    for (i = 0; i < n; i++) { var p = i < n - 1 ? Math.max(1, Math.round(T * w[i] / sw)) : T - acc; out.push(p); acc += p; }
    return out;
  }
  /* 集氣中（k = 0..1）：箱子發抖、光從縫裡漏出來、光點被吸進去、地上的金粉一陣一陣被收進箱子、光越來越亮 */
  function chestCharge(sh, dt, k, amp, P) {
    var m = sh.m, d = sh.data, fx = SG.fx, s = m.size, L = SG.env.hitLight, c = 0.4 + 0.6 * k;
    d.oT = 0.02; d.tg = 0; m.data.rattle = k * amp;
    if (rnd() < dt * (24 + 70 * k)) suck(P.x, P.y, P.z, 1, 0.45 * s, 1.4 * s, CH_GOLD, 0.07);
    if (rnd() < dt * 30 * k) fx.emit(P.x + (rnd() - 0.5) * 0.7 * s, P.y - 0.05, P.z + 0.25 * s, (rnd() - 0.5) * 1.5, 1 + rnd() * 2.5, 0.6 + rnd(), 0.4, 0.1, 0.02, CH_HOT[0], CH_HOT[1], CH_HOT[2], fx.S.SPARK, 5, 1, 0.03);
    if (rnd() < dt * 12 * k) fx.glow(P.x + (rnd() - 0.5) * 0.6 * s, P.y - 0.03, P.z + 0.2 * s, 0.15 * s, 0.45 * s, 0.12, CH_GOLD);   // 縫裡漏出來的光
    d.ringT = (d.ringT || 0) - dt;
    if (d.ringT <= 0) { d.ringT = 0.26 - 0.12 * k; sfx.play('pulse', { x: m.x, y: 0.5, z: m.z, gain: 0.4 + 0.6 * k }); fx.gather(m.x, 0.08, m.z, (1.6 - 0.4 * k) * s, 0.32, [2.4 * c, 1.65 * c, 0.5 * c], Math.round(16 + 12 * k), { flat: true, ty: P.y * 0.6, size: 0.11 }); }
    L.position.set(P.x + d.F.x * 0.5 * s, P.y + 0.3 * s, P.z + d.F.z * 0.5 * s); L.color.setRGB(1.0, 0.72, 0.28);
    fx.hitFlash(0.25 + 0.85 * k);
    SG.game.shake = Math.max(SG.game.shake, 0.04 + 0.14 * k);
  }
  /* 第 i 次噴光（一次比一次大），派出這一份 */
  function chestSpew(sh, i, P) {
    var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, s = m.size, big = 0.9 + 0.22 * i, L = SG.env.hitLight, j;
    d.oT = 1.25 + 0.08 * i; d.o = Math.max(d.o, 0.5); d.tg = 1; m.data.rattle = 0;
    fx.glow(P.x, P.y, P.z, 0.7 * big, 3.4 * Math.min(big, 1.25), 0.32, CH_HOT);
    fx.groundBurst(m.x, m.z, 2.8 * big, [0.9, 0.62, 0.18], { n: 0.8 });                  // 貼地濺開的金光
    fx.burst(P.x, P.y, P.z, Math.round(26 * big), 3, 9 + 2 * big, 0.75, 0.085, CH_GOLD, 9, 0.04, 6);
    for (j = 0; j < 8 * big; j++) fx.emit(P.x, P.y, P.z, (rnd() - 0.5) * 4, 4 + rnd() * 5, (rnd() - 0.5) * 4, 0.6 + rnd() * 0.5, 0.32, 0.04, CH_HOT[0], CH_HOT[1], CH_HOT[2], fx.S.STAR, 6, 0.8);
    fx.beam({ a: P.clone(), b: P.clone().add(V2.set(0, 4 + 2.5 * big, 0)), color: CH_GOLD, width: 0.7 * big, life: 0.5, type: 0, bright: 2.2, grow: 0.07, fade: 0.3 });
    if (i >= 2) fx.beam({ a: P.clone(), b: P.clone().add(V2.set(0, 6 + 2.5 * big, 0)), color: CH_HOT, width: 0.35 * big, life: 0.4, type: 0, bright: 3, grow: 0.05, fade: 0.25 });
    S.flash(1.0, 0.8, 0.4, 0.1 + 0.02 * i);
    G.shake = Math.max(G.shake, 0.3 + 0.1 * i);
    L.position.set(P.x, P.y + 0.6 * s, P.z); L.color.setRGB(1.0, 0.75, 0.3); fx.hitFlash(1.6);
    m.kickV += 2.4;
    sfx.drop(sh, 'chg' + i, 0.02);
    sfx.play('spew', { x: P.x, y: P.y, z: P.z, pitch: Math.pow(2, i / 12) }); sfx.play('coins.l', { x: P.x, y: P.y, z: P.z, gain: 0.7 + 0.1 * i, delay: 0.12 }); sfx.duck(-6, 0.8);
    var p = d.parts[i];
    if (p > 0) { tally(sh, m, p); }
    d.pops.push({ t: sh.t, p: p });
    sfx.play('show.bump', { pitch: Math.pow(2, 2 * d.pops.length / 12) });
    d.spewT = sh.t;
    // 第一口：金幣整把吐出來，金粉炸成一團
    fx.coins(P.x, P.y, P.z, 24 + 5 * i, 0, { sp: 1.6 + 0.12 * i, vy: [5, 10 + i], ws: 0.075 * s, hold: 0.5 });
    fx.smoke(P.x, P.y + 0.3 * s, P.z, 8 + 2 * i, 0.6 * s, 0.7 * s, [0.55, 0.38, 0.12], 0.5, 1.4, 1.1);
  }
  /* 噴光後的 0.45 秒：金幣、寶石、金屑接連不斷地往外狂噴（一次比一次多） */
  function chestGush(sh, dt, i, P) {
    var m = sh.m, d = sh.data, fx = SG.fx, s = m.size, q = 1 + 0.25 * i, j, a, sp;
    d.coinAcc = (d.coinAcc || 0) + dt * 90 * q;
    if (d.coinAcc >= 1) { var n = Math.floor(d.coinAcc); d.coinAcc -= n; fx.coins(P.x, P.y + 0.05 * s, P.z, n, 0, { sp: 1.3 + 0.1 * i, vy: [6, 11 + i], ws: 0.075 * s, hold: 0.45 }); }
    for (j = 0; j < 70 * q * dt; j++) {                                            // 寶石：五顏六色的星芒，往四面八方掉落
      var c = CH_GEMS[(rnd() * 4) | 0]; a = rnd() * TAU; sp = 2 + rnd() * 5;
      fx.emit(P.x, P.y, P.z, Math.cos(a) * sp, 4 + rnd() * 6, Math.sin(a) * sp + d.F.z, 0.8 + rnd() * 0.5, 0.2, 0.06, c[0], c[1], c[2], fx.S.STAR, 9, 0.4, 0, 0, false, 0, 6, 0.03, 1.2);
    }
    for (j = 0; j < 130 * q * dt; j++) {                                           // 金屑：拉長的流光
      a = rnd() * TAU; sp = 3 + rnd() * 7;
      fx.emit(P.x, P.y, P.z, Math.cos(a) * sp, 3 + rnd() * 8, Math.sin(a) * sp, 0.5 + rnd() * 0.4, 0.07, 0.02, CH_HOT[0], CH_HOT[1], CH_HOT[2], fx.S.SPARK, 10, 0.8, 0.05);
    }
  }
  /* 最後一輪：氣接不上，噗——一口灰煙、幾點有氣無力的火星，光熄掉 */
  function chestFizzle(sh, P) {
    var m = sh.m, d = sh.data, fx = SG.fx, s = m.size;
    d.o = 0.42; d.oT = 0.42; d.tg = 0; m.data.rattle = 0;
    fx.smoke(P.x, P.y + 0.15 * s, P.z, 12, 0.45 * s, 0.6 * s, [0.3, 0.28, 0.26], 0.7, 1.1, 1.8);   // 噗：一大口灰煙
    fx.smoke(P.x, 0.1, P.z, 5, 0.8 * s, 0.5 * s, [0.2, 0.18, 0.16], 0.45, 0.3, 1.2);              // 地上揚起的塵
    fx.burst(P.x, P.y, P.z, 6, 0.6, 2.2, 0.5, 0.05, [0.9, 0.5, 0.15], 10, 0.02, 1.2);
    fx.glow(P.x, P.y, P.z, 0.4 * s, 0.9 * s, 0.15, [0.5, 0.3, 0.1]);
    SG.game.shake = Math.max(SG.game.shake, 0.12);
    m.kickV -= 0.8;
  }
  /* 2D 介面：箱子上方的集氣環（填滿 = 噴光；最後一輪閃爍、熄掉變灰）、環上方的累積倍率、每次噴光飄出「+xN」 */
  var GV2 = new THREE.Vector3();
  function chestHud(sh, g) {
    var m = sh.m, d = sh.data, t = sh.t, s = m.size, k = d.k || 0, i;
    if (!m.active) return;
    anchor(m, 'mouth', GV2);
    cam.project2(GV2.x, GV2.y + 0.4 * s, GV2.z, GPR);                         // 箱子頂上（蓋著的時候）
    var R = 58, x = SG.clamp(GPR[0], 140, 1140), y = SG.clamp(GPR[1] - R - 16, t < 2.4 ? 290 : 210, 560), a = 1, fiz = d.fizT ? t - d.fizT : -1;
    if (fiz > 0.55) a = Math.max(0, 1 - (fiz - 0.55) / 0.3);
    if (fiz >= 0) { x += (rnd() - 0.5) * 6 * Math.max(0, 1 - fiz / 0.3); }          // 熄火的那一下環抖一抖
    g.save();
    g.globalAlpha = a; g.lineCap = 'round';
    g.lineWidth = 14; g.strokeStyle = 'rgba(12,7,2,0.6)'; g.beginPath(); g.arc(x, y, R, 0, TAU); g.stroke();
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(255,214,120,0.45)'; g.beginPath(); g.arc(x, y, R + 9, 0, TAU); g.stroke();
    if (k > 0.002) {
      g.globalAlpha = a * (d.flick === undefined ? 1 : d.flick);
      g.shadowColor = fiz >= 0 ? 'rgba(0,0,0,0)' : 'rgba(255,170,40,1)'; g.shadowBlur = 8 + 22 * k;
      g.lineWidth = 10; g.strokeStyle = fiz >= 0 ? 'rgba(140,128,116,0.95)' : k > 0.85 ? '#fff0b0' : '#ffc94a';
      g.beginPath(); g.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, k)); g.stroke();
    }
    if (d.spewT !== undefined && t - d.spewT < 0.4) {                                // 噴光的瞬間：環上迸出一圈長短不一的金色火星
      var q = (t - d.spewT) / 0.4, sd = d.done * 7.31, h1, h2, an, r0, ln;
      g.globalAlpha = 1 - q; g.shadowColor = 'rgba(255,190,60,1)'; g.shadowBlur = 14;
      g.lineWidth = 3.5 * (1 - q) + 1; g.strokeStyle = '#fff3c0'; g.beginPath();
      for (i = 0; i < 22; i++) {
        h1 = Math.sin(sd + i * 12.9898) * 43758.5453; h1 -= Math.floor(h1); h2 = Math.sin(sd + i * 78.233) * 12543.1273; h2 -= Math.floor(h2);
        an = (i + h1) / 22 * TAU; r0 = R + 8 + (20 + 62 * h2) * (1 - (1 - q) * (1 - q)); ln = (8 + 18 * h2) * (1 - q);
        g.moveTo(x + Math.cos(an) * r0, y + Math.sin(an) * r0); g.lineTo(x + Math.cos(an) * (r0 + ln), y + Math.sin(an) * (r0 + ln));
      }
      g.stroke();
    }
    g.restore();
    for (i = 0; i < d.pops.length; i++) {                                          // 「+xN」：大大地從環上方蹦出來，往上飄
      var P = d.pops[i], pk = (t - P.t) / 1.15;
      if (pk < 0 || pk >= 1 || !(P.p > 0)) continue;
      var py = y - R - 44 - 70 * (1 - Math.pow(1 - pk, 2)), pa = pk < 0.72 ? 1 : (1 - pk) / 0.28;
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = pa * 0.55;      // 字後面的一團金光
      var rg = g.createRadialGradient(x, py, 0, x, py, 110); rg.addColorStop(0, 'rgba(255,190,70,0.9)'); rg.addColorStop(1, 'rgba(255,150,40,0)');
      g.fillStyle = rg; g.fillRect(x - 110, py - 110, 220, 220); g.restore();
      g.globalAlpha = pa;
      hudText(g, '+x' + P.p, x, py, 1.1 * popK(pk * 3.2) * (1 + 0.25 * Math.max(0, 1 - pk * 8)));
    }
    if (fiz >= 0 && fiz < 1.3) {                                                    // 「集氣失敗」：灰底暗紅字，抖一下出現、再淡掉
      var fa = Math.min(1, fiz / 0.12) * (fiz < 1.0 ? 1 : (1.3 - fiz) / 0.3), fs = 1 + 0.25 * Math.max(0, 1 - fiz / 0.15);
      g.save(); g.globalAlpha = fa; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 ' + Math.round(34 * fs) + "px 'Noto Serif TC','Microsoft JhengHei',serif";
      g.lineWidth = 7; g.strokeStyle = 'rgba(10,8,6,0.9)'; g.strokeText('集氣失敗', x, y - R - 40);
      g.fillStyle = '#b8a8a0'; g.fillText('集氣失敗', x, y - R - 40);
      g.restore();
    }
    g.globalAlpha = 1;
    // 累積倍率：平常在集氣環裡；熄火後環淡掉，換成大大的總倍率停在原處
    if (sh.shown > 0) {
      if (fiz < 0.55) { g.globalAlpha = a; hudText(g, 'x' + sh.shown, x, y, 0.66 * popK((t - sh.bumpT) / 0.25)); }
      else { g.globalAlpha = 1; hudText(g, 'x' + sh.shown, x, y, 1.1 * popK((fiz - 0.55) / 0.3)); }
      g.globalAlpha = 1;
    }
  }
  /* 鏡頭：開場推近到箱子正前方，之後就定住不動（只剩噴光時的震動），讓玩家專心看牠集氣、噴光 */
  function camPlace(C, F, Sd, dist, lat, y) {
    var room = F.z > 0.05 ? (5.0 - C.z) / F.z : 1e9, h = Math.min(dist, Math.max(1.2, room));   // 退不出場地前緣：改成升高，把距離補回來
    CV.copy(C).addScaledVector(F, h).addScaledVector(Sd, lat); CV.y = y + (dist - h) * 0.9;
  }
  function chestCam(sh, dt) {
    var m = sh.m, d = sh.data, s = m.size / 1.7;
    CM.set(m.x, 0, m.z);
    cineInit(sh, V3.set(m.x, 0.8 * s, m.z));
    camPlace(CM, d.F, d.Sd, 6.2 * s, 0, 2.3 * s); CT.set(m.x, 1.55 * s, m.z);  // 正前方、略高：箱子在畫面下半，上面留給光柱與倍率
    CV.x = SG.clamp(CV.x, -12, 12);
    cineStep(sh, dt, 4.6, 42, sh.t > 0.2, 0, 0.5, true);                        // 一秒內推到定位，之後就不動
  }
  SHOWS.chest = {
    title: '貪婪開箱', grade: [1.22, 1.02, 0.72, 0.4], camK: 0.55,
    start: function (sh) {
      var m = sh.m, d = sh.data, T = Math.max(1, Math.round(sh.T)), n = T <= 8 ? 3 : T <= 12 ? 4 : T <= 20 ? 5 : T <= 30 ? 6 : 7, t = CH_IN, i;
      n = Math.min(n, T);
      d.parts = chestParts(T, n);
      d.rounds = [];
      for (i = 0; i < n; i++) { var dur = 0.78 + 0.07 * i; d.rounds.push({ t0: t, t1: t + dur }); t += dur + CH_GAP; }   // 一輪比一輪憋得久
      d.fail = { t0: t, t1: t + CH_FIZ };
      d.endT = d.fail.t1 + CH_SAG;
      d.o = 0.37; d.oT = 0.37; d.tg = 0; d.done = 0; d.pops = []; d.k = 0;
      var C = cam.home.pos;
      d.F = new THREE.Vector3(C.x - m.x, 0, C.z - m.z).normalize();                 // 箱子 → 鏡頭（水平）
      d.Sd = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d.F);
      d.yawTo = Math.atan2(d.F.x, d.F.z);
      sh.grade = SHOWS.chest.grade.slice();
      sh.draw = function (g) { chestHud(sh, g); };
      SG.game.cinema = true;                                                        // 這一幀就停止施法（電影鏡頭從下一幀開始掌鏡）
      SG.fx.groundBurst(m.x, m.z, 3.8, [0.9, 0.62, 0.18]);
      S.flash(1.0, 0.8, 0.4, 0.16);
      sfx.play('magic.swell', { x: m.x, y: 1, z: m.z });
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, fx = SG.fx, t = sh.t, D = m.data, s = m.size, R = d.rounds, Fl = d.fail, i;
      pose(m, 0);                                                  // 停下腳步；箱蓋的角度由這裡直接指定（chest.js 讀 m.data.open）
      if (t < CH_IN + 0.3) { var dy = ((d.yawTo - m.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; m.yaw += dy * Math.min(1, dt * 6); }   // 轉過來面對鏡頭
      anchor(m, 'mouth', V1);
      while (d.done < R.length && t >= R[d.done].t1) chestSpew(sh, d.done++, V1);
      if (d.spewT !== undefined && t - d.spewT < 0.45 && !d.fizT && t < Fl.t0) chestGush(sh, dt, d.done - 1, V1);
      d.k = 0; d.flick = 1;
      if (t >= Fl.t0) {
        if (t < Fl.t1) {
          // ---- 最後一輪：一樣集氣，快滿的時候光開始閃、接不上 ----
          var fk = (t - Fl.t0) / CH_FIZ, shaky = fk > 0.72;
          if (!d.failOn) { d.failOn = true; sfx.play('lid', V1); }
          d.k = 0.93 * Math.pow(fk, 1.25);
          d.flick = shaky && rnd() < 0.4 ? 0.15 : 1;
          chestCharge(sh, dt, d.k * d.flick, shaky && rnd() < 0.3 ? 0.3 : 1.15, V1);
          sfx.hold(sh, 'fchg', 'charge.loop', { x: V1.x, y: V1.y, z: V1.z, gain: 0.2, life: 4 }).set({ gain: (0.25 + 0.75 * d.k) * d.flick, pitch: 0.8 + 0.5 * d.k });   // 接不上氣：音量跟著閃
        } else {
          // ---- 熄火：噗一聲，箱子洩了氣，停半拍後累垮倒下 ----
          if (!d.fizT) { d.fizT = t; sfx.drop(sh, 'fchg', 0.05); sfx.play('fail', V1); chestFizzle(sh, V1); }
          var zk = t - d.fizT;
          D.rattle = 0; d.oT = zk < 0.12 ? 0.42 : 0.1;
          if (zk >= 0.12 && !d.lidDown) { d.lidDown = true; sfx.play('lid', { x: V1.x, y: V1.y, z: V1.z, gain: 0.6, pitch: 0.8 }); }
          d.k = Math.max(0, 0.93 * (1 - zk / 0.35));
          if (rnd() < dt * 6) fx.smoke(V1.x, V1.y + 0.1, V1.z, 1, 0.3 * s, 0.4 * s, [0.24, 0.22, 0.2], 0.4, 0.6, 1.3);   // 洩了氣，縫裡還在冒煙
          if (t >= d.endT) { sh.noBanner = true; finish(sh); sumUp(sh); return true; }   // 鏡頭回到平常視角，接著跳出總結面板滾分
        }
      } else if (d.done < R.length && t >= R[d.done].t0) {
        d.k = Math.pow((t - R[d.done].t0) / (R[d.done].t1 - R[d.done].t0), 1.25);
        if (d.chgI !== d.done) { d.chgI = d.done; sfx.play('lid', V1); }                 // 每一輪集氣：先「啪」地闔上蓋子
        chestCharge(sh, dt, d.k, 0.65 + 0.1 * d.done, V1);
        sfx.hold(sh, 'chg' + d.done, 'charge.loop', { x: V1.x, y: V1.y, z: V1.z, gain: 0.25, life: 4 }).set({ gain: 0.25 + 0.75 * d.k, pitch: 0.8 + 0.7 * d.k });
      } else D.rattle = 0;
      d.o = kit.damp(d.o, d.oT, 16, dt);
      d.tg = kit.damp(d.tg, 0, 2.6, dt);
      D.open = d.o; D.tongue = d.tg;
      var g0 = SHOWS.chest.grade, gk = d.k;                       // 集氣時畫面跟著沉下來
      sh.grade[0] = g0[0] - 0.3 * gk; sh.grade[1] = g0[1] - 0.3 * gk; sh.grade[2] = g0[2] - 0.2 * gk; sh.grade[3] = g0[3] + 0.25 * gk;
      chestCam(sh, dt);
      return false;
    },
    cleanup: function (sh) { var D = sh.m.data; D.rattle = 0; D.tongue = 0; }
  };

  /* ---------- 石化：被雞蛇的凝視掃到的怪物變成石像（材質的 uStone），動作停格、停在原地；時間到了再慢慢還原 ----------
   * 石像還是打得到（沒有標成 held），所以這幾秒是玩家的機會 —— 魚機的「定身」。擊殺機率不變，期望報酬也不變。
   * 跟表演本身無關，表演結束後還會持續一陣子，所以另外管理。
   *
   * 全場定住的這幾秒，畫面上一定要有「技能提示＋倒數讀條」（S.field，由 overlay.js 畫在畫面上方），
   * 不然玩家會以為是卡頓或當機。所有石像在讀條歸零的同一刻一起解除（hold = 總時間 − 波抵達的延遲）。 */
  var stones = [], STONE_T = 6.5, STONE_SPEED = 17, STONE_C = [0.62, 0.85, 0.7];
  /* 全場狀態：{ title, hint, left（剩餘秒數）, dur（總秒數）, color, grade } 或 null。介面讀這個來畫提示與讀條 */
  S.field = null;
  function petrify(o, delay, hold) {
    for (var i = 0; i < stones.length; i++) if (stones[i].m === o && stones[i].id === o.id) { stones[i].hold = Math.max(stones[i].hold, Math.max(0, stones[i].t) + hold); return; }
    stones.push({ m: o, id: o.id, t: -delay, hold: hold, on: false });
  }
  /* 讓全場石化 dur 秒：m = 施放者（不受影響），波從牠身上以 STONE_SPEED 往外掃 */
  function petrifyField(m, dur) {
    SG.game.monsters.forEach(function (o) {
      if (!o.active || o.state !== 0 || o === m) return;
      var delay = Math.min(dur * 0.4, Math.hypot(o.x - m.x, o.z - m.z) / STONE_SPEED);
      petrify(o, delay, dur - delay);
    });
    S.field = { title: '石化凝視', hint: '全場定身', left: dur, dur: dur, color: '#9fe8b8', grade: [0.86, 1.0, 0.9, 0.3] };
    sfx.play('freeze.start');                                           // 全場定身：時間凍結的一聲，接著低沉的持續音到解除為止
    if (S.fieldSnd) S.fieldSnd.stop(0.2);
    S.fieldSnd = sfx.loop('freeze.loop', { fade: 0.6, life: dur + 2 });
  }
  function stepStones(dt) {
    var fx = SG.fx;
    if (S.field) {
      S.field.left -= dt;
      var cs = Math.ceil(S.field.left);
      if (cs !== S.fieldCs && cs >= 1 && cs <= 3) sfx.play('count');      // 最後三秒倒數
      S.fieldCs = cs;
      if (S.field.left <= 0 || (!stones.length && S.field.left < S.field.dur - 1.6)) {       // 時間到，或石像全被打光了
        S.field = null;
        sfx.play('freeze.end');
        if (S.fieldSnd) { S.fieldSnd.stop(0.6); S.fieldSnd = null; }
      }
    }
    for (var i = stones.length - 1; i >= 0; i--) {
      var st = stones[i], o = st.m;
      if (!o.active || o.id !== st.id) { stones.splice(i, 1); continue; }               // 已經離場（或這個欄位換了別隻）
      st.t += dt;
      if (st.t < 0) continue;                                                           // 凝視的波還沒掃到牠
      if (o.state !== 0) { if (st.on) { kit.stone(o.inst, 1); if (!o.held) sfx.play('stone.crash', sfx.at(o)); } stones.splice(i, 1); continue; }   // 被打死了：以石像的樣子碎掉
      if (!st.on) {
        st.on = true; o.data.frozen = true; o.hitT = 0.6;
        center(o, V3);
        fx.smoke(V3.x, V3.y, V3.z, 2, 0.8, 0.5 * o.size, [0.2, 0.22, 0.2], 0.3, 0.3, 0.8);
        fx.burst(V3.x, V3.y, V3.z, 5, 0.5, 2.5, 0.4, 0.05, STONE_C, 4, 0.02, 0.5);
        sfx.play('petrify', V3);
      }
      var k = st.t < st.hold ? Math.min(1, st.t / 0.28) : 1 - (st.t - st.hold) / 0.5;
      if (k <= 0) {
        o.data.frozen = false; kit.stone(o.inst, 0); stones.splice(i, 1);
        center(o, V3);
        fx.smoke(V3.x, V3.y, V3.z, 3, 1.0, 0.5 * o.size, [0.2, 0.22, 0.2], 0.3, 0.4, 0.9);   // 石殼剝落
        sfx.play('petrify', { x: V3.x, y: V3.y, z: V3.z, gain: 0.6, pitch: 1.2 });
        continue;
      }
      o.data.frozen = true;
      kit.stone(o.inst, k);
      // 石像身上不時飄起一點石粉：場上其他東西都還在動，看得出是「被定住」而不是畫面停了
      if (rnd() < dt * 0.9) {
        var hw = o.hw[0] || [o.x, o.y + 1, o.z, 0.5], rr = (hw[3] || 0.5) * 0.8;
        fx.emit(hw[0] + (rnd() - 0.5) * rr * 2, hw[1] + (rnd() - 0.3) * rr, hw[2] + (rnd() - 0.5) * rr * 2, (rnd() - 0.5) * 0.2, 0.25 + rnd() * 0.3, (rnd() - 0.5) * 0.2, 1.1 + rnd() * 0.6, 0.05, 0.02, STONE_C[0], STONE_C[1], STONE_C[2], fx.S.GLOW, -0.1, 0.5, 0, 0.55, 0, 0, 0, 0.25);
      }
    }
  }
  S.petrify = petrify;
  S.petrifyField = petrifyField;

  /* ---------- 雞蛇「石化凝視」 ----------
   *   蓄力  挺身、張翅、昂首啼叫，光往眼睛裡聚
   *   凝視  雙眼爆出蒼綠的光，一排火星與石粉貼著地面往外掃過整個中庭；掃到的怪物一隻隻變成石像
   *   碎裂  離牠近的幾隻（受害者）石化後接連裂開、碎掉、派彩
   * 其他沒碎的石像會在原地停 STONE_T 秒，這段時間照樣可以打。 */
  var CK_C = [0.7, 1.6, 0.9], CK_HOT = [1.8, 3.0, 2.0];
  SHOWS.cockatrice = {
    title: '石化凝視', grade: [0.8, 1.0, 0.86, 0.45], camK: 0.6,
    start: function (sh) {
      var m = sh.m, d = sh.data;
      take(sh, SG.game.near(m.x, m.z, 13), 8, Math.round(m.def.odds * 0.4));
      d.gaze = false; d.ev = []; d.beams = []; d.glowT = 0;
      sh.victims.forEach(function (v) { v.data.slow = 0.3; });
      sh.grade = SHOWS.cockatrice.grade.slice();
      sfx.play('act.cockatrice', { x: m.x, y: m.y + 1.5, z: m.z }); sfx.play('riser', { x: m.x, y: 1, z: m.z, gain: 0.7 });
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, t = sh.t, hitK = m.C.actHit || 0.4, tGaze = 1.0, L = SG.env.hitLight, g0 = SHOWS.cockatrice.grade;
      pose(m, t < tGaze ? t / tGaze * (hitK + 0.08) : Math.min(0.72, hitK + 0.08 + (t - tGaze) * 0.07));
      anchor(m, 'eyes', V1);
      if (!d.gaze) {
        // ---- 蓄力：光往眼睛裡聚，四周暗下來 ----
        var c = t / tGaze;
        if (rnd() < dt * (20 + 70 * c)) suck(V1.x, V1.y, V1.z, 1, 0.8, 2.4, CK_C, 0.08);
        if ((d.glowT -= dt) <= 0) { d.glowT = 0.07; fx.glow(V1.x, V1.y, V1.z, 0.15 + 0.5 * c, 0.3 + 0.9 * c, 0.14, [CK_C[0] * c, CK_C[1] * c, CK_C[2] * c]); }
        sh.grade[0] = g0[0] - 0.25 * c; sh.grade[1] = g0[1] - 0.25 * c; sh.grade[2] = g0[2] - 0.25 * c; sh.grade[3] = g0[3] + 0.25 * c;
        if (t >= tGaze) {
          // ---- 凝視 ----
          d.gaze = true;
          sfx.play('gaze', V1); sfx.duck(-8, 1.5);
          fx.glow(V1.x, V1.y, V1.z, 1.0, 7.5, 0.4, CK_HOT);
          fx.nova(V1.x, V1.y, V1.z, 1.6, CK_HOT, { n: 0.7, puff: false });
          fx.groundBurst(m.x, m.z, 6, [0.45, 0.95, 0.6]);
          sfx.play('stone.wave', { x: m.x, y: 0, z: m.z });
          fx.burst(V1.x, V1.y, V1.z, 40, 4, 14, 0.6, 0.08, CK_HOT, 2, 0.05, 0.5);
          S.flash(0.7, 1.0, 0.8, 0.42);
          G.shake = Math.max(G.shake, 0.9);
          sh.grade = null;
          petrifyField(m, STONE_T);
          var tt = 0;
          sh.victims.forEach(function (v, i) {
            var arrive = Math.hypot(v.x - m.x, v.z - m.z) / STONE_SPEED;
            tt = Math.max(tt + 0.16, arrive + 0.75);
            d.ev.push({ v: v, id: v.id, odds: v.def.odds, t: t + tt, tc: t + arrive + 0.3, st: 0, p: center(v, new THREE.Vector3()) });
            // 視線：從眼睛射向牠的一道光
            d.beams.push(fx.beam({ a: function (o) { return anchor(m, 'eyes', o); }, b: function (o) { return v.active ? center(v, o) : o.copy(V3); }, color: CK_C, width: 0.3, life: arrive + 0.45, type: 0, grow: Math.max(0.05, arrive), bright: 1.5, fade: 0.25 }));
          });
          d.tEnd = t + tt + 0.55;
        }
      } else {
        L.position.set(V1.x, V1.y, V1.z + 0.6); L.color.setRGB(0.5, 1.0, 0.65);
        fx.hitFlash(t < tGaze + 0.2 ? 1.4 : 0.35);
        // 石化的波前：不畫波環。掃到哪裡，哪裡的地面就竄起一排蒼綠的火星與石粉（跟 petrifyField 的速度一致）
        var wr = (t - tGaze) * STONE_SPEED, Ww = SG.CFG.world;
        if (wr < 22) {
          for (var wn = dt * (60 + 130 * wr) + rnd(); wn >= 1; wn--) {
            var wa = rnd() * TAU, wc = Math.cos(wa), ws = Math.sin(wa), wq = wr - rnd() * STONE_SPEED * dt, wx = m.x + wc * wq, wz = m.z + ws * wq, wk = rnd();
            if (Math.abs(wx) > 17 || wz > Ww.zNear + 2 || wz < Ww.zFar - 4) continue;                          // 場外的不放
            if (wk < 0.16) fx.emit(wx, 0.05, wz, wc * 5, 0, ws * 5, 0.3 + rnd() * 0.2, 0.7, 1.7, 0.2, 0.42, 0.27, fx.S.FLAME, 0, 2, 0, 0, true, rnd() * TAU, (rnd() - 0.5) * 3, 0.1, 1.6);
            else if (wk < 0.7) fx.emit(wx, 0.06, wz, wc * 6, 1.2 + rnd() * 3.2, ws * 6, 0.3 + rnd() * 0.35, 0.11, 0.018, CK_HOT[0], CK_HOT[1], CK_HOT[2], fx.S.SPARK, 7, 2, 0.04, 0, 0, 0, 0, 0.02, 1.1);
            else fx.emit(wx, 0.08, wz, wc * 2.5, 0.5 + rnd() * 1.4, ws * 2.5, 0.6 + rnd() * 0.6, 0.13, 0.02, CK_C[0] * 1.5, CK_C[1] * 1.5, CK_C[2] * 1.5, fx.S.GLOW, -0.2, 1.2, 0, 0, 0, 0, 0, 0.05, 1.0);
          }
        }
        d.ev.forEach(function (e) {
          var v = e.v, live = v.active && v.id === e.id;
          if (live && v.state === 0) center(v, e.p);
          if (e.st === 0 && t >= e.tc) {                         // 石像上出現裂痕：抖一下、掉碎屑
            e.st = 1;
            if (live) { v.hitT = 1; v.kx += (rnd() - 0.5) * 0.12; }
            fx.burst(e.p.x, e.p.y, e.p.z, 8, 1, 4, 0.5, 0.06, [0.8, 0.9, 0.82], 9, 0.02, 1);
            sfx.play('stone.creak', e.p);
          }
          if (e.st === 1 && t >= e.t) {                          // 碎裂
            e.st = 2;
            var sz = live ? v.size * (v.C.height || 1) : 1;
            fx.glow(e.p.x, e.p.y, e.p.z, 0.5, 2.6, 0.26, CK_HOT);
            fx.burst(e.p.x, e.p.y, e.p.z, 22, 2, 8, 0.7, 0.1, [0.75, 0.82, 0.76], 12, 0.02, 2.5);   // 碎石
            sfx.play('stone.crash', { x: e.p.x, y: e.p.y, z: e.p.z, gain: 1.1 });
            fx.smoke(e.p.x, e.p.y, e.p.z, 5, 1.8, 0.7 + 0.25 * sz, [0.2, 0.22, 0.2], 0.45, 0.6, 1.3);
            if (e.p.y < 1.6) fx.groundBurst(e.p.x, e.p.z, 2.2, [0.4, 0.8, 0.5], { n: 0.6 });
            G.shake = Math.max(G.shake, 0.24);
            fx.hitFlash(0.9);
            if (live) {
              if (v.inst) v.inst.mats.forEach(function (mt) { var u = mt.userData.u; if (u) u.uDiss.value.set(0.7, 1.0, 0.8, u.uDiss.value.w); });   // 化成灰白的石屑，不是橘色的餘燼
              payVictim(sh, v);
            } else { tally(sh, { hw: [[e.p.x, e.p.y, e.p.z]] }, e.odds); }
          }
        });
        if (t >= d.tEnd) {
          center(m, V2);
          fx.glow(V2.x, V2.y, V2.z, 1.0, 5, 0.36, CK_HOT);
          fx.groundBurst(m.x, m.z, 5.5, [0.45, 0.95, 0.6]);
          sfx.play('shimmer', { x: m.x, y: 1, z: m.z });
          S.flash(0.7, 1.0, 0.8, 0.22);
          finish(sh);
          return true;
        }
      }
      return false;
    }
  };

  /* ---------- 月夜狼人「月下狂獵」 ----------
   *   長嚎  仰天長嚎，一陣陣冷光從嘴邊與腳下炸開；附近的怪物嚇得僵住
   *   狂獵  一隻接一隻撲過去（每次都挑離自己最近的下一隻，所以路線是一條折線），撲到就揮一爪 —— 三道爪痕、當場派彩。
   *         飛在空中的也逃不掉：牠會跳起來抓
   *   收尾  落地，最後一聲長嚎
   * 狼人的位置由表演直接指定（改 m.offX / m.offZ / m.lift），werewolf.js 依階段、目標高度與左右手混合骨架動作。 */
  var WW_C = [0.7, 1.1, 2.2], WW_HOT = [1.9, 2.5, 3.6];
  SHOWS.werewolf = {
    title: '月下狂獵', grade: [0.72, 0.88, 1.35, 0.5], camK: 0.7,
    start: function (sh) {
      var m = sh.m, d = sh.data;
      take(sh, SG.game.near(m.x, m.z, 14), 7, Math.round(m.def.odds * 0.4));
      var left = sh.victims.slice(), px = m.x, pz = m.z;
      d.order = [];
      while (left.length) {
        var bi = 0, bd = 1e9;
        for (var i = 0; i < left.length; i++) { var dd = Math.hypot(left[i].x - px, left[i].z - pz); if (dd < bd) { bd = dd; bi = i; } }
        var v = left.splice(bi, 1)[0];
        d.order.push({ v: v, id: v.id, odds: v.def.odds });
        px = v.x; pz = v.z;
      }
      d.i = -1; d.st = 0; d.t0 = 0; d.howl = 0; d.arm = 0; d.lift = 0; d.y0 = 0; d.y1 = 0; d.jump = 0; d.dur = 0.2;
      d.pos = new THREE.Vector3(m.x, 0, m.z); d.from = d.pos.clone(); d.to = d.pos.clone(); d.last = d.pos.clone(); d.yaw = m.yaw;
      sh.victims.forEach(function (o) { o.data.slow = 0.3; });
      S.flash(0.3, 0.5, 1.0, 0.18);
      sfx.play('night.wind');
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, t = sh.t, s = m.size, L = SG.env.hitLight, e, k, i;
      function howlRing(big) {
        anchor(m, 'mouth', V1);
        fx.nova(V1.x, V1.y, V1.z, 1.5 * big, WW_C, { n: 0.9, up: 1 });
        fx.groundBurst(m.x, m.z, 6.5 * big, [0.45, 0.7, 1.5]);
        G.shake = Math.max(G.shake, 0.35 * big);
        sfx.play('boom', { gain: 0.22 * big, pitch: 1.3 });
      }
      // 飛行獵物在長嚎後仍可能移動。追到出爪的一刻，避免只打到起跳時的位置。
      function trackTarget(v) {
        center(v, V1);
        d.aimY = V1.y;
        d.y1 = Math.max(0, d.aimY - m.C.clawHeight * s);
        d.to.set(V1.x - Math.sin(d.yaw) * d.reach, 0, V1.z - Math.cos(d.yaw) * d.reach);
      }
      function next() {
        d.i++;
        d.from.copy(d.pos); d.y0 = d.lift; d.t0 = t;
        if (d.i >= d.order.length) { d.st = 3; d.y1 = 0; d.dur = 0.22; d.to.copy(d.pos); d.jump = 0; sfx.play('fall.light', { x: d.pos.x, y: 0, z: d.pos.z }); return; }
        e = d.order[d.i];
        var v = e.v, live = v.active && v.id === e.id;
        if (!live) { payMissing(e); next(); return; }
        center(v, V1);
        var dx = V1.x - d.pos.x, dz = V1.z - d.pos.z, dl = Math.hypot(dx, dz);
        d.yaw = dl > .01 ? Math.atan2(dx, dz) : m.yaw;
        // 矮小目標需要俯身，手爪投影到地面的臂展也略短。
        d.reach = (m.C.clawReach - .12 * (1 - smooth(.68, 1.3, V1.y / s))) * s;
        trackTarget(v);
        d.jump = 0.25 + 0.05 * dl;
        d.dur = SG.clamp(dl / 26, 0.14, 0.34);
        sfx.play('pounce', { x: d.pos.x, y: 1, z: d.pos.z });
        d.st = 1;
      }
      function payMissing(q) { tally(sh, { hw: [[d.pos.x, 1, d.pos.z]] }, q.odds); }

      if (d.st === 0) {
        // ---- 長嚎 ----
        pose(m, Math.min(0.62, t / 0.9 * 0.55));
        if (t >= 0.38 && t >= 0.38 + d.howl * 0.24 && d.howl < 3) {
          if (!d.howl) {
            S.flash(0.35, 0.55, 1.0, 0.26);
            sfx.play('howl', { x: m.x, y: m.y + 2, z: m.z }); sfx.duck(-7, 2);
            sh.victims.forEach(function (o) { freeze(o, [0.6, 0.75, 1.3], 0.5); o.hitT = 0.6; });
          }
          d.howl++; howlRing(1 + 0.2 * d.howl);
        }
        if (t >= 1.2) next();
      } else if (d.st === 1) {
        // ---- 撲過去 ----
        pose(m, 0);
        k = Math.min(1, (t - d.t0) / d.dur);
        var ek = k * k * (3 - 2 * k);
        e = d.order[d.i];
        if (e.v.active && e.v.id === e.id) trackTarget(e.v);
        d.pos.lerpVectors(d.from, d.to, ek);
        d.lift = SG.lerp(d.y0, d.y1, ek) + Math.sin(Math.PI * k) * d.jump;
        // 殘影：這一幀掠過的路上留下幾團冷光與貼地的火星
        for (i = 0; i < 3; i++) {
          V2.copy(d.last).lerp(d.pos, (i + 1) / 3);
          fx.emit(V2.x, d.lift + 1.2 * s + (rnd() - 0.5) * 0.8, V2.z, 0, 0, 0, 0.22, 1.1 * s, 0.2, WW_C[0] * 0.5, WW_C[1] * 0.5, WW_C[2] * 0.5, fx.S.GLOW, 0, 0, 0, 0, 0, 0, 0, 0.05, 1.2);
          if (d.lift < 0.4) fx.emit(V2.x, 0.1, V2.z, (rnd() - 0.5) * 2, 1 + rnd() * 2, (rnd() - 0.5) * 2, 0.35, 0.09, 0.02, WW_HOT[0], WW_HOT[1], WW_HOT[2], fx.S.SPARK, 6, 1, 0.03);
        }
        if (k >= 1) { d.st = 2; d.t0 = t; d.arm = 1 - d.arm; d.hit = false; sfx.play('whoosh', { x: d.pos.x, y: 1.5, z: d.pos.z, gain: 0.7, pitch: 1.3 }); }
      } else if (d.st === 2) {
        // ---- 揮爪 ----
        pose(m, 0);
        k = (t - d.t0) / 0.3;
        e = d.order[d.i];
        if (!d.hit && e.v.active && e.v.id === e.id) {
          trackTarget(e.v);
          d.pos.copy(d.to);
          d.lift = d.y1;
        }
        if (!d.hit && k >= 0.5) {
          d.hit = true;
          var v = e.v, live = v.active && v.id === e.id;
          if (live) center(v, V1); else V1.set(d.pos.x, 1, d.pos.z);
          sfx.play('claw', V1);
          // 三道爪痕：垂直於衝刺方向的平面上，斜斜劃過目標
          var rx = Math.cos(d.yaw), rz = -Math.sin(d.yaw), sg = d.arm ? -1 : 1, len = 0.9 + 0.5 * (live ? v.size * (v.C.height || 1) : 1);
          for (i = -1; i <= 1; i++) {
            var ox = i * 0.26, a = new THREE.Vector3(V1.x + rx * (sg * len * 0.5 + ox), V1.y + len * 0.55, V1.z + rz * (sg * len * 0.5 + ox));
            var b = new THREE.Vector3(V1.x + rx * (-sg * len * 0.5 + ox), V1.y - len * 0.55, V1.z + rz * (-sg * len * 0.5 + ox));
            fx.beam({ a: a, b: b, color: WW_HOT, width: 0.2, life: 0.26, type: 0, grow: 0.05, bright: 2.2, fade: 0.5 });
          }
          fx.glow(V1.x, V1.y, V1.z, 0.6, 2.8, 0.22, WW_HOT);
          fx.burst(V1.x, V1.y, V1.z, 18, 3, 10, 0.5, 0.08, WW_HOT, 6, 0.05, 1);
          L.position.set(V1.x, V1.y + 0.4, V1.z + 0.8); L.color.setRGB(0.5, 0.7, 1.0);
          fx.hitFlash(1.3);
          S.flash(0.4, 0.6, 1.0, 0.1);
          G.shake = Math.max(G.shake, 0.4);
          if (live) payVictim(sh, v); else payMissing(e);
        }
        if (k >= 1) next();
      } else {
        // ---- 落地，最後一聲長嚎 ----
        k = (t - d.t0) / 0.8;
        d.lift = d.y0 * Math.max(0, 1 - (t - d.t0) / 0.2);
        pose(m, 0.3 + 0.28 * Math.min(1, k * 1.6));
        if (!d.endHowl && k >= 0.45) { d.endHowl = true; sfx.play('howl', { x: m.x, y: m.y + 2, z: m.z, pitch: 1.06 }); howlRing(1.5); S.flash(0.35, 0.55, 1.0, 0.22); }
        if (k >= 1) {
          m.lift = 0;
          center(m, V1);
          fx.glow(V1.x, V1.y, V1.z, 1.0, 5.5, 0.36, WW_HOT);
          sfx.play('shimmer', V1);
          finish(sh);
          return true;
        }
      }
      // 把狼人擺到 d.pos：遊戲算出來的路徑位置加上偏移
      m.offX += d.pos.x - m.x; m.offZ += d.pos.z - m.z; m.lift = d.lift;
      if (d.st === 1 || d.st === 2) m.yaw = d.yaw;
      d.last.copy(d.pos);
      return false;
    }
  };

  /* ---------- 九頭蛇「九首輪噬」（全場表演） ----------
   *   齊嘯  九首齊嘯，全場慢下來；露台前的地面裂開，一座石輪的「空框架」升起來（九個格子是鏤空的）
   *   輪噬  九顆頭由外往內輪流出手（中央最大的那顆留到最後），一輪比一輪快。每一輪：
   *           竄出  那顆頭轉向牠的獵物、往後一收再猛地竄出去，一道毒液射中獵物 —— 獵物派彩
   *           斬首  一道落雷劈在那顆頭上，頭被斬落、脖子癱下去 —— 派出九頭蛇自己倍率的一份
   *           石化  斬落的頭被拋向石輪上空，一路石化；飛到石輪前上方時碎裂、燒成綠色的餘燼，
   *                 從餘燼裡凝出一塊扇形的石板，猛地撞進石輪的其中一格（哪一格是亂數），獎項的字當場烙上去
   *                 （斬落的頭 = hydra.js 的 headProp；石化、重鑄、嵌入的過程在 wheel.js 的 fill）
   *         斬落之後脖子不會馬上倒：先往後一仰、抽打翻捲，越來越弱才癱下去（hydra.js 的 hkDur 秒），旁邊的頭會嚇一跳
   *         第一顆頭慢慢來：鏡頭長焦跟拍整個過程；嵌好之後，剩下的一顆接一顆快速帶過（前一顆還在掙扎，下一顆就竄出去了）
   *         頭上的倍率就這樣一路跳上去（最多十八次），石輪也一格一格嵌滿
   *   倒下  最後一顆頭落地，一聲巨響，九頭蛇癱倒在地，殘餘的魔力化成一道電光灌進輪轂
   *   轉盤  大獎轉盤「星輝命輪」（見下面）：剩下的倍率全部從轉盤派出來，轉完才化成灰、跳出大獎橫幅
   * 整段是電影鏡頭（hydraCam）：緩緩滑到露台側邊的高處（九頭蛇在後景齊嘯），看著石輪升到定位、停一拍 → 轉向九頭蛇，
   * 長焦跟拍第一顆頭變成石板 → 石輪在前景、九頭蛇在後景的全景 → 收回巫師背後轉盤。
   * 九頭蛇自己的倍率 = 總倍率 − 獵物們的倍率：前八顆頭依序各拿 2%、2.4%… 4.8%（越後面越多，合計約 27%），
   * 其餘七成多留給轉盤。
   * 姿勢靠 hydra.js 讀 m.data.hs[i]（攻擊進度）、hy[i]（脖子的轉向）、hk[i]（被斬落的進度）、down（癱倒）。 */

  /* ---------- 大獎轉盤「星輝命輪」（石輪本身在 wheel.js） ----------
   * 石輪的九格 = 九頭蛇的九顆頭（表演一開始框架就升起來，頭一顆顆變成石板嵌進去）。九格嵌滿、九頭蛇倒下之後開始轉，
   * 預設轉三次；從框架升起到轉完，玩家都不能施法（G.noFire）。九格裡有：
   *   金幣    直接拿走（格子上刻的是金幣數 = 押注 × 倍率）
   *   乘倍    ×2、×3：把轉盤上已經拿到的金幣乘上去
   *   再轉一次  次數 +1
   * 期望報酬不變：要派多少（wv = 總倍率 − 已經派出去的）在轉之前就定了，這裡是倒過來排 ——
   * 先決定三次「有值」的結果（三次金幣，或兩次金幣配一次乘倍），讓它們算出來剛好等於 wv；
   * 再隨機插進 0～2 次「再轉一次」。其餘格子是陪襯（有比中獎大得多的，也有小的），不會被轉到。
   * 每轉完一次當場派彩，所以轉完最後一次時九頭蛇的倍率剛好派完。
   * wv 在表演開場就算得出來（獵物們的倍率、每顆頭派的那一份都是開場就定的），所以獎項在框架升起時就畫好了。 */
  var WH = { INTRO: 1.8, READY: 0.42, SPIN0: 3.2, SPIN: 2.6, SHOW: 1.2, OUTRO: 0.75, MIN: 6 };
  var WH_TYPES = ['coin', 'mul', 'coin', 'spin', 'coin', 'mul', 'coin', 'spin', 'coin'], WH_MUL = { 1: 2, 5: 3 };
  var WH_N = WH_TYPES.length, WH_COINS = WH_TYPES.filter(function (ty) { return ty === 'coin'; }).length;
  function fmtCoin(n) {
    n = Math.round(n);
    if (n >= 1e6) { var w = n / 1e4; return (w >= 1000 || w === Math.round(w) ? Math.round(w) : w.toFixed(1)) + '萬'; }
    return n.toLocaleString('en-US');
  }
  function planWheel(wv, bet) {
    var nice = function (v) { var st = v >= 400 ? 50 : v >= 150 ? 10 : v >= 40 ? 5 : 1; return Math.max(1, Math.round(v / st) * st); };
    var cl = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
    var res, a, b, c, k, i, r = rnd(), mulOK = [2, 3].filter(function (q) { return wv % q === 0 && wv / q >= 2; });
    if (r < 0.3 && mulOK.length) {                          // 金幣、金幣、乘倍
      k = mulOK[Math.floor(rnd() * mulOK.length)];
      var h = wv / k; a = cl(nice(h * (0.3 + 0.4 * rnd())), 1, h - 1); b = h - a;
      res = [['coin', a], ['coin', b], ['mul', k]];
    } else if (r < 0.55) {                                  // 金幣、乘倍、金幣
      k = rnd() < 0.6 ? 2 : 3;
      a = cl(nice(wv * (0.14 + 0.18 * rnd())), 1, Math.floor((wv - 1) / k)); c = wv - a * k;
      res = [['coin', a], ['mul', k], ['coin', c]];
    } else {                                                // 三次都是金幣
      a = cl(nice(wv * (0.18 + 0.2 * rnd())), 1, wv - 2); b = cl(nice(wv * (0.22 + 0.22 * rnd())), 1, wv - a - 1); c = wv - a - b;
      res = [['coin', a], ['coin', b], ['coin', c]];
      for (i = 2; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), tmp = res[i]; res[i] = res[j]; res[j] = tmp; }
    }
    // 再轉一次：插在最後一個「有值」的結果之前（最後一轉一定要有值，不然次數會對不上）
    var extra = rnd() < 0.5 ? 0 : rnd() < 0.75 ? 1 : 2;
    for (i = 0; i < extra; i++) res.splice(Math.floor(rnd() * res.length), 0, ['spin', 1]);
    // 金幣的那幾格：中獎的金額 + 陪襯（大的、小的都有）
    var vals = [];
    res.forEach(function (q) { if (q[0] === 'coin' && vals.indexOf(q[1]) < 0) vals.push(q[1]); });
    [3.0, 0.1, 1.5, 0.5, 6.0, 0.25, 0.8, 2.2, 0.05, 4.0, 1.1, 0.35].forEach(function (f) { var v = nice(wv * f); if (vals.length < WH_COINS && vals.indexOf(v) < 0) vals.push(v); });
    for (i = 1; vals.length < WH_COINS; i++) if (vals.indexOf(wv + i) < 0) vals.push(wv + i);
    for (i = vals.length - 1; i > 0; i--) { var j2 = Math.floor(rnd() * (i + 1)), t2 = vals[i]; vals[i] = vals[j2]; vals[j2] = t2; }
    var segs = [], vi = 0, val = [];
    WH_TYPES.forEach(function (ty, idx) {
      if (ty === 'coin') { val[idx] = vals[vi++]; segs.push({ type: 'coin', text: fmtCoin(val[idx] * bet) }); }
      else if (ty === 'mul') { val[idx] = WH_MUL[idx]; segs.push({ type: 'mul', text: '×' + WH_MUL[idx] }); }
      else { val[idx] = 1; segs.push({ type: 'spin', text: '再轉', sub: '+1' }); }
    });
    // 每一轉停在哪一格、停在格子裡的哪裡（有時候故意停在邊上：差一點就是隔壁那一格）
    var better = function (idx) { var ty = WH_TYPES[idx]; return ty === 'mul' ? 1e9 : ty === 'spin' ? 1e8 : val[idx]; };
    var seq = res.map(function (q) {
      var idx = -1;
      for (var n = 0, k0 = Math.floor(rnd() * WH_N); n < WH_N && idx < 0; n++) { var x = (k0 + n) % WH_N; if (WH_TYPES[x] === q[0] && val[x] === q[1]) idx = x; }
      var L = (idx + WH_N - 1) % WH_N, Rr = (idx + 1) % WH_N, off = (rnd() - 0.5) * 1.3;
      if (rnd() < 0.4) off = better(L) > better(Rr) ? -(0.86 + 0.1 * rnd()) : 0.86 + 0.1 * rnd();      // wheel.js：off < 0 = 偏向前一格
      return { type: q[0], v: q[1], idx: idx, off: off };
    });
    return { segs: segs, seq: seq, total: wv };
  }
  /* 表演開場就排好轉盤：pre = 轉盤之前會派掉的倍率。slots = 九顆頭依序嵌進哪一格（亂數）。剩下的倍率太少就不開轉盤 */
  function wheelPlan(sh, pre) {
    var WL = SG.wheel, wv = sh.T - pre, slots = [], i, j, t;
    if (!WL || !WL.open || wv < WH.MIN) return null;
    for (i = 0; i < WH_N; i++) slots.push(i);
    for (i = WH_N - 1; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
    for (j = 0; j < HY_FLY.length; j++) for (i = j; i < WH_N; i++) if (slots[i] <= 1 || slots[i] === WH_N - 1) { t = slots[j]; slots[j] = slots[i]; slots[i] = t; break; }   // 鏡頭跟拍的那塊嵌在最上面三格：下半圈被露台的護牆擋住
    var p = planWheel(wv, sh.bet);
    p.slots = slots;
    return p;
  }
  function wheelStart(sh) {
    var G = SG.game, WL = SG.wheel, plan = sh.data.plan;
    if (!plan || !WL || !WL.on || sh.T - sh.paid !== plan.total) return null;      // 對不上（不該發生）：不轉了，照一般的方式結算
    var w = { plan: plan, i: 0, st: 0, t0: sh.t, tStart: sh.t, acc: 0, accT: -9, left: 3, pop: null, cast: false };
    G.noFire = true;                                        // 轉盤期間不能施法（cleanup 會還原）
    sh.camK = 0;                                            // 鏡頭回到平常的位置：石輪是照這個視角擺的
    sh.grade = [0.84, 0.9, 1.1, 0.4];
    sh.draw = function (g) { wheelHud(sh, g); };
    return w;
  }
  function wheelPay(sh, gain, P) {
    if (gain <= 0) return;
    tally(sh, { hw: [[P.x, P.y, P.z]] }, gain);
  }
  var WHC = { coin: [3.2, 2.3, 0.9], mul: [2.6, 1.4, 3.4], spin: [0.9, 3.0, 1.7] };
  function wheelStep(sh, dt) {
    var G = SG.game, WL = SG.wheel, fx = SG.fx, w = sh.data.w, t = sh.t - w.t0, L = SG.env.hitLight, r, c;
    if (w.st === 0) {
      if (!w.hail && sh.t - w.tStart >= HY_FALL - 0.9) {      // 標題與號角等牠後半身快落地才出來，不搶倒地的戲；開轉之前剛好淡出
        w.hail = true;
        if (SG.overlay) SG.overlay.banner('星輝命輪', '大獎轉盤', '#9fc8ff');
        sfx.play('fanfare');
      }
      if (t >= WH.INTRO && WL.full() && !WL.busy) { w.st = 1; w.t0 = sh.t; sfx.play('shimmer', { gain: 0.6 }); }       // 等九格都嵌好、鏡頭也回到巫師背後
    } else if (w.st === 1) {
      // ---- 巫師揮杖，一道光打在輪轂上，石輪轉起來 ----
      if (!w.cast && t >= 0.1) {
        w.cast = true;
        if (SG.wizard && SG.wizard.cast) SG.wizard.cast(2, true);
        sfx.play('spread.cast', { gain: 0.9 });
      }
      if (t >= WH.READY) {
        r = w.plan.seq[w.i];
        WL.hub(V1);
        if (SG.wizard) fx.beam({ a: SG.wizard.tip.clone(), b: V1.clone(), color: [1.2, 1.9, 3.4], width: 0.3, life: 0.28, type: 0, grow: 0.06, bright: 2.0, fade: 0.4 });
        fx.glow(V1.x, V1.y, V1.z, 0.3, 1.3, 0.22, [1.2, 1.9, 3.4]);
        sfx.play('zap', V1); sfx.play('spread.hit', { x: V1.x, y: V1.y, z: V1.z, gain: 0.7 });
        WL.spin(r.idx, w.i ? WH.SPIN : WH.SPIN0, r.off);
        w.left--; w.pop = null; w.cast = false;
        w.st = 2; w.t0 = sh.t;
      }
    } else if (w.st === 2) {
      if (!WL.busy) {
        // ---- 停了：那一格大亮，當場結算 ----
        r = w.plan.seq[w.i]; c = WHC[r.type];
        WL.light(r.idx);
        // 中獎的字自己會亮（wheel.js），這裡不在字上面蓋光球，不然反而看不清楚；火星從指針尖端濺出來
        WL.tip(V1);
        fx.burst(V1.x, V1.y, V1.z, 22, 2, 8, 0.6, 0.07, c, 6, 0.04, 2);
        L.position.set(V1.x, V1.y, V1.z + 1.6); L.color.setRGB(c[0] / 3.4, c[1] / 3.4, c[2] / 3.4);
        fx.hitFlash(0.9);
        S.flash(c[0] / 3.4, c[1] / 3.4, c[2] / 3.4, 0.07);
        G.shake = Math.max(G.shake, 0.45);
        WL.top(V1);
        if (r.type === 'coin') { w.acc += r.v; w.accT = sh.t; wheelPay(sh, r.v, V1); sfx.play('res.coin', V1); }      // 金額就刻在亮起來的那一格上，不另外跳數字蓋住它
        else if (r.type === 'mul') {
          var gain = w.acc * (r.v - 1);
          w.pop = { text: 'x' + r.v, t: sh.t, c: '#e2b8ff' };
          w.acc *= r.v; w.accT = sh.t + 0.3;
          WL.hub(V2); wheelPay(sh, gain, V2);
          sfx.play('res.mul', { pitch: r.v >= 3 ? 1.12 : 1 }); sfx.play('stamp', { delay: 0.3 });
        } else { w.left++; sfx.play('res.spin'); w.pop = { text: '再轉一次', t: sh.t, c: '#a8ffd0', zh: true }; }
        w.st = 3; w.t0 = sh.t;
      }
    } else if (w.st === 3) {
      if (t >= WH.SHOW) {
        if (w.left > 0 && w.i + 1 < w.plan.seq.length) { WL.light(-1); w.i++; w.st = 1; }
        else {
          // ---- 轉完了：石輪沉回地面，接著跳出大獎橫幅 ----
          WL.hub(V1);
          fx.glow(V1.x, V1.y + 1, V1.z, 1.2, 5, 0.4, [3.2, 2.6, 1.2]);
          fx.burst(V1.x, V1.y + 1, V1.z, 70, 4, 15, 0.9, 0.11, [3.2, 2.4, 1.0], 6, 0.05, 3);
          S.flash(1.0, 0.85, 0.5, 0.3);
          G.shake = Math.max(G.shake, 1.4);
          sfx.play('boom'); sfx.play('choir'); sfx.play('coins.l'); sfx.duck(-8, 2);
          WL.close(); w.st = 4;
        }
        w.t0 = sh.t;
      }
    } else if (t >= WH.OUTRO) {
      G.noFire = false;
      sh.draw = null;
      finish(sh); sh.m.dieDur = 3;                          // 早就倒在地上了，只剩化成灰，不用等平常死亡那段倒地的時間
      return true;
    }
    return false;
  }
  /* 轉盤的 2D 介面：轉盤上累計的金幣、剩餘次數、乘倍／再轉一次的大字 */
  var WPR = [0, 0, 0, 0];
  function wheelHud(sh, g) {
    var w = sh.data.w, WL = SG.wheel, t = sh.t;
    if (!w || !WL || !WL.on || w.st === 0 && t - w.t0 < WH.INTRO * 0.8 || w.st === 4) return;
    var fin = w.st === 0 ? SG.clamp((t - w.t0 - WH.INTRO * 0.8) / 0.25, 0, 1) : 1, P;
    // 剩餘次數
    P = WL.point(0, 1.56, V3); cam.project2(P.x, P.y, P.z, WPR);
    var txt = '剩餘 ' + w.left + ' 次', x = WPR[0], y = WPR[1];
    g.globalAlpha = fin;
    g.font = "700 20px 'Noto Serif TC','Microsoft JhengHei',serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    var tw = g.measureText(txt).width + 44, pill = SG.uiImg && SG.uiImg('plate_pill');
    if (pill && pill.ok) g.drawImage(pill, x - tw / 2, y - 18, tw, 36);
    else { g.fillStyle = 'rgba(20,14,26,0.8)'; g.fillRect(x - tw / 2, y - 16, tw, 32); }
    g.fillStyle = w.left > 0 ? '#eaf2ff' : '#ffd98a'; g.fillText(txt, x, y + 1);
    // 累計的金幣
    if (w.acc > 0 && t >= w.accT) {
      P = WL.point(0, 1.0, V3); cam.project2(P.x, P.y, P.z, WPR);
      hudText(g, '+' + Math.round(w.acc * sh.bet).toLocaleString('en-US'), WPR[0], WPR[1], 0.7 * popK((t - w.accT) / 0.28));
    }
    // 乘倍、再轉一次：在中獎那一格的下面跳出來
    if (w.pop) {
      var k = (t - w.pop.t) / 0.3, a = fin * (t - w.pop.t > 0.95 ? Math.max(0, 1 - (t - w.pop.t - 0.95) / 0.25) : 1);
      P = WL.point(0, 1.93, V3); cam.project2(P.x, P.y, P.z, WPR);
      g.globalAlpha = a;
      if (w.pop.zh) {
        var sz = Math.round(40 * popK(k));
        g.font = '800 ' + sz + "px 'Noto Serif TC','Microsoft JhengHei',serif"; g.lineJoin = 'round';
        g.lineWidth = 6; g.strokeStyle = 'rgba(6,20,14,0.92)'; g.strokeText(w.pop.text, WPR[0], WPR[1]);
        g.fillStyle = w.pop.c; g.fillText(w.pop.text, WPR[0], WPR[1]);
      } else hudText(g, w.pop.text, WPR[0], WPR[1], 1.05 * popK(k));
    }
    g.globalAlpha = 1;
  }

  /* ---------- 九首輪噬的電影鏡頭（機位用巨石骰寶那一套彈簧追過去，不跳切） ----------
   *   1 齊嘯      鏡頭從平常視角緩緩滑到露台側邊的高處（只有這一次移動機位，不急）：九頭蛇在後景齊嘯
   *   2 石輪升起  搖向露台前：看著石輪的空框架從地面鑽出來（鏡頭跟著往上搖、慢慢推近），升到定位之後停一拍。九頭蛇先不動手
   *   3 跟拍      轉向九頭蛇，長焦推上去：落雷斬下一顆頭 → 跟著它搖過庭院（一路石化）→ 懸在石輪前上方重鑄成石板 → 撞進框架。
   *               只有第一顆頭這樣拍
   *   4 輪噬      拉回兩者同框的全景：剩下的頭一顆接一顆斬落，石板接連嵌進去；鏡頭慢慢往巫師那邊收
   *   5 命輪成形  九頭蛇倒下，鏡頭收回巫師背後的平常視角，接著轉盤（以巫師為中心）
   * 沒有轉盤（剩下的倍率太少）就不運鏡，照舊用平常的推拉。 */
  var HY_OPEN = 1.5, HY_T0 = 4.5;                             // 石輪的框架幾秒升起、第一顆頭幾秒出手（石輪升到定位、停一拍之後）
  var HY_FALL = 2.9;                                          // 爆發之後鏡頭留多久才回到巫師背後：看著牠前膝撐不住、胸口著地、後半身倒下，尾巴落地時才離開
  var HY_FLY = [2.1], HY_BACK = 0.85, HY_NEXT = 0.35;         // 跟拍的那幾顆頭（現在只有第一顆）：石板各飛多久；嵌好之後多久斬下一顆跟拍的頭；最後一顆跟拍的嵌好之後多久斬下一顆
  var HY_DUR = 0.66, HY_GAP = 0.34, HY_LAST = 0.3;            // 其餘的快速帶過：每顆從竄出到斬落的一輪幾秒、相隔幾秒出手（比一輪短：互相重疊）、最後那顆最大的之前多停幾秒
  function hydraFly(j) { return j < HY_FLY.length ? HY_FLY[j] : Math.max(0.72, 0.92 - 0.03 * j); }     // 第 j 顆頭的石板飛多久
  function hydraCam(sh, dt) {
    var d = sh.data, m = sh.m, t = sh.t, sz = m.size, c, sg, k, back = d.w ? t - d.w.tStart : -1, R = d.rounds, n = d.solo || 0, j, rj, tcj = 0, act = -1, tr = null, L;
    var omQ = 2.8, fov = 47, fr = 2.5, occ = false, cone = false;
    if (d.camDone || !d.plan) return;
    CM.set(m.x, 2.7 * sz, m.z);                               // 九頭蛇的胸口
    c = cineInit(sh, CM);
    sg = d.side || 1;                                         // 鏡頭站在九頭蛇那一側：石輪在畫面的一邊、九頭蛇在另一邊，不會互相擋住
    if (back >= HY_FALL) {
      CV.copy(cam.base.position); cam.base.getWorldDirection(CA); CT.copy(CV).addScaledVector(CA, 20);
      cineStep(sh, dt, 3.0, 40, false, 0);
      if (back > HY_FALL + 1.85) { sh.camShot = null; d.camDone = true; }        // 已經回到平常視角：把鏡頭交還（施法仍然由 G.noFire 擋著）
      return;
    }
    // 2～4 都在露台側邊的高處，機位幾乎不動，靠搖鏡頭與變焦
    rj = R[Math.max(0, n - 1)];
    k = smooth(rj.t0 + 0.66 * rj.dur + hydraFly(Math.max(0, n - 1)), d.tEnd, t);
    CV.set(sg * (7.0 - 0.9 * k), 6.4 - 0.2 * k, 14.6 - 0.2 * k);
    // 現在輪到跟拍哪一顆頭：還沒斬、或石板還在飛的第一顆（都嵌好了 = -1，全景）
    for (j = 0; j < n && act < 0; j++) { rj = R[j]; tcj = rj.t0 + 0.66 * rj.dur; tr = SG.wheel.track(d.plan.slots[j]); if (tr || t < tcj + 0.2) act = j; }
    if (act < 0) {
      L = smooth(d.tEnd - 1.1, d.tEnd + 0.1, t);
      hydraWide(0.56 + 0.06 * k - 0.26 * L, 4.5 - 1.3 * L); fov = 47 - 3 * k + 2 * L;      // 全景：石輪在前景、九頭蛇在後景；頭斬光之後搖向九頭蛇，看牠踉蹌、倒下
    } else if (tr) {
      // 跟拍：看的點領先一點（補上彈簧的落後）；視角跟著距離變，讓牠在畫面裡差不多一樣大；最後一段先搖到格子上等石板撞進來
      omQ = 10; fr = 6; occ = cone = tr.ph === 0 && tr.u < 0.2;
      if (tr.ph === 0) { L = 1 - smooth(0.1, 0.4, tr.u); CV.x += sg * 1.6 * L; CV.y += 0.9 * L; }
      if (tr.ph === 2) { SG.wheel.slot(d.plan.slots[act], CT); CT.lerp(tr.pos, 0.3); }
      else if (tr.ph === 1) { CT.copy(tr.pos); CT.y -= 0.9; }                    // 重鑄：看的點壓低一點，石輪的上半也在畫面裡
      else CT.copy(tr.pos).addScaledVector(tr.vel, 2 / (omQ * 1.15));
      L = c.p.distanceTo(tr.pos);
      fov = SG.clamp(2 * Math.atan((tr.ph === 2 ? 3.2 : tr.ph === 1 ? 2.8 : 2.3) / L) * 180 / Math.PI, 11, 44);
    } else if (t >= tcj - (act ? 0.65 : 0.9)) {
      anchor(m, 'head' + rj.h, CT); fov = 12 * sz; fr = 5; omQ = 6.5 + 5 * smooth(rj.t0, rj.t0 + 0.3, t); occ = cone = true;      // 轉向九頭蛇：長焦推向下一顆頭，等落雷（擋在前面的怪物先藏起來）；頭竄出去時跟緊，才不會衝出畫面
      CV.x += sg * 1.6; CV.y += 0.9;                                  // 機位往外、往上挪一點：視線越過石輪側邊的煞車塊
    } else if (act === 0) {
      // 先是兩者同框、偏向齊嘯的九頭蛇；石輪破土之前搖向露台前，看著它鑽出來（鏡頭跟著往上搖、慢慢推近），升到定位之後停一拍
      L = smooth(0.7, HY_OPEN + 0.2, t);
      SG.wheel.hub(CA);
      hydraWide(0.4 + 0.46 * L, 3.4 + (Math.max(2.6, CA.y + 1.0) - 3.4) * L); fov = 46 - 4 * smooth(HY_OPEN, HY_OPEN + SG.wheel.RISE + 0.3, t); omQ = 2.6;
    } else {
      SG.wheel.slot(d.plan.slots[act - 1], CT); fov = 36; omQ = 4;    // 上一塊剛嵌好：停在那一格上，看字烙上去
    }
    camSpring(c.p, c.v, CV, 2.6, dt); camSpring(c.q, c.qv, CT, omQ * 1.15, dt);
    c.f += (fov - c.f) * (1 - Math.exp(-dt * fr));
    sh.camShot.fov = c.f;
    camOccluders(sh, c.p, c.q, occ && cineOwner() === sh, undefined, cone);
  }
  /* 倒地（動作在 hydra.js 的 fallPose）：推進時間，胸口、臀部、尾巴著地的那一刻各給一次聲音、震動與揚起的塵土 */
  function hydraFall(m, dt) {
    var D = m.data, a = D.fallT || 0, b = D.fallT = a + dt;
    (m.C.fallAt || []).forEach(function (at, i) {
      if (a >= at || b < at) return;
      anchor(m, i ? 'tail' : 'chest', V1); if (i === 1) { V1.x = (V1.x + m.x) * 0.5; V1.z = (V1.z + m.z) * 0.5; }
      if (!i) SG.fx.shock(V1.x, V1.z, 9, [0.3, 1.1, 0.4]);                               // 胸口砸地：塵土、碎石、殘餘的毒綠光貼著地面散開
      SG.fx.smoke(V1.x, 0.15, V1.z, [10, 8, 3][i], [5, 4, 2][i], [1.7, 1.4, 0.7][i], [0.17, 0.15, 0.125], [0.5, 0.42, 0.3][i], 0.5, 1.5);
      sfx.play(i ? 'fall.heavy' : 'fall.huge', { x: V1.x, y: 0, z: V1.z, gain: [1, 0.75, 0.4][i] });
      SG.game.shake = Math.max(SG.game.shake, [1.5, 0.8, 0.2][i]);
    });
  }
  /* 兩者同框：看的方向取「往石輪」與「往九頭蛇」之間（w = 偏向石輪的比例），九頭蛇站在哪裡都不會出鏡。CV = 機位，CM = 九頭蛇的胸口 */
  function hydraWide(w, y) {
    CA.set(0, y, 8.2).sub(CV).normalize();
    CT.copy(CM).sub(CV).normalize().multiplyScalar(1 - w).addScaledVector(CA, w).normalize().multiplyScalar(11).add(CV);
  }

  var HY_C = [0.5, 2.2, 0.7], HY_HOT = [1.3, 3.2, 1.3], HY_BOLT = [3.4, 3.0, 1.8], HY_ORDER = [7, 8, 5, 6, 3, 4, 1, 2, 0];
  SHOWS.hydra = {
    title: '九首輪噬', grade: [0.7, 1.15, 0.78, 0.55], camK: 1, stage: true,
    start: function (sh) {
      var m = sh.m, G = SG.game, d = sh.data, D = m.data, nh = m.C.headCount || 9, all = [];
      G.hold = true;
      G.monsters.forEach(function (o) { if (o.active && o.state === 0 && !o.held && o !== m) all.push(o); });
      all.sort(function (a, b) { return Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z); });
      take(sh, all, nh, Math.round(m.def.odds * 0.4));
      var self = sh.T, t0 = HY_T0, order = HY_ORDER.filter(function (h) { return h < nh; }), pre = 0;
      // 鏡頭站在九頭蛇的哪一側（hydraCam），就從靠那一側的頭開始斬：長焦特寫的第一顆頭才不會被其他脖子擋住
      d.side = m.x < 0 ? -1 : 1;
      if (nh >= 9 && m.inst) {
        anchor(m, 'head7', V1); anchor(m, 'head8', V2); V3.set(d.side * 7, 6.4, 14.6);
        if (V2.distanceToSquared(V3) < V1.distanceToSquared(V3)) order = order.map(function (h) { return h ? (h % 2 ? h + 1 : h - 1) : 0; });
      }
      sh.victims.forEach(function (v) { self -= v.def.odds; v.data.slow = 0.25; });
      D.hs = []; D.hy = []; D.hk = [];
      for (var i = 0; i < nh; i++) { D.hs.push(0); D.hy.push(0); D.hk.push(0); }
      d.rounds = order.map(function (h, j) {
        var dur = j ? HY_DUR : 0.95, v = sh.victims[j] || null;
        var r = { h: h, v: v, id: v ? v.id : 0, odds: v ? v.def.odds : 0, chunk: j < order.length - 1 ? Math.max(1, Math.floor(self * (0.02 + 0.004 * j))) : 0, t0: t0, dur: dur, st: 0, tCut: -1, hy: 0 };
        t0 += j < order.length - 1 ? (j ? HY_GAP - 0.012 * j : dur) + (j === order.length - 2 ? HY_LAST : 0) : dur;      // 越後面接得越快
        return r;
      });
      d.tEnd = t0 + 0.8; d.beams = [];
      // 大獎轉盤：轉盤之前會派掉多少在這裡就定了（獵物們的倍率＋每顆頭派的那一份），剩下的全部交給轉盤
      d.rounds.forEach(function (r) { pre += r.odds + r.chunk; });
      d.plan = wheelPlan(sh, pre);
      if (d.plan) {
        sh.camK = 0;                                        // 有轉盤就用電影鏡頭（hydraCam），不用平常的推拉
        // 前幾顆頭鏡頭一顆一顆跟拍：等上一塊石板嵌好、鏡頭搖回九頭蛇，才斬下一顆；跟拍完的下一顆起一顆接一顆快速帶過
        d.solo = Math.min(HY_FLY.length, d.rounds.length - 1);
        for (var jj = 1; jj <= d.solo; jj++) {
          var ra = d.rounds[jj - 1], rb = d.rounds[jj];
          var sft = ra.t0 + 0.66 * ra.dur + hydraFly(jj - 1) + (jj < d.solo ? HY_BACK : HY_NEXT) - (rb.t0 + 0.66 * rb.dur);
          if (sft > 0) { for (var q2 = jj; q2 < d.rounds.length; q2++) d.rounds[q2].t0 += sft; d.tEnd += sft; }
        }
      } else {                                              // 沒有轉盤：不必等石輪升起，齊嘯完就出手
        d.rounds.forEach(function (r) { r.t0 -= HY_T0 - 1.5; });
        d.tEnd -= HY_T0 - 1.5;
      }
      S.flash(0.3, 1.0, 0.4, 0.3);
      sfx.play('hydra.roar', { x: m.x, y: m.y + 4, z: m.z }); sfx.duck(-8, 2.5);
      G.shake = Math.max(G.shake, 1.2);
    },
    cleanup: function (sh) { SG.game.noFire = false; sh.draw = null; if (SG.wheel && SG.wheel.on) SG.wheel.hide(); },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, fx = SG.fx, G = SG.game, t = sh.t, D = m.data, L = SG.env.hitLight, i;
      G.fieldK = kit.damp(G.fieldK, 0.35, 4, dt);
      // 齊嘯之後回到平常的姿勢（各顆頭自己擺動），再輪流出手
      pose(m, t < 1.0 ? t / 1.0 * 0.6 : Math.min(0.985, 0.6 + (t - 1.0) * 0.9));
      hydraCam(sh, dt);
      if (d.plan && !d.opened && t >= HY_OPEN) {            // 石輪的空框架升起來；從這裡到轉完，玩家都不能施法
        d.opened = true; G.noFire = true;
        SG.wheel.open(d.plan.segs, true);
      }
      if (d.w) {                                            // 大獎轉盤：九頭蛇癱在地上，等轉完才化成灰
        hydraFall(m, dt);
        for (i = 0; i < D.hk.length; i++) { D.hk[i] = Math.min(1, D.hk[i] + dt / (m.C.hkDur || 0.22)); D.hs[i] = 0; }      // 最後那幾條斷頸掙扎完
        return wheelStep(sh, dt);
      }
      d.rounds.forEach(function (r, j) {
        var h = r.h, k = (t - r.t0) / r.dur, v = r.v, live = v && v.active && v.id === r.id && v.state === 0, lastHead = j === d.rounds.length - 1;
        if (r.tCut >= 0) { D.hk[h] = SG.clamp((t - r.tCut) / (m.C.hkDur || 0.22), 0.001, 1); D.hs[h] = 0; return; }
        if (k < 0) return;
        if (r.st === 0) {
          // 轉向獵物（沒有獵物就朝正前方）
          r.st = 1;
          sfx.play('hiss', { x: m.x, y: m.y + 4, z: m.z });
          if (live) { var a = Math.atan2(v.x - m.x, v.z - m.z) - m.yaw; r.hy = SG.clamp(((a + Math.PI) % TAU + TAU) % TAU - Math.PI, -0.9, 0.9); }
        }
        D.hy[h] = r.hy * smooth(0, 0.3, k);
        D.hs[h] = k < 0.45 ? k / 0.45 * 0.5 : Math.min(0.62, 0.5 + (k - 0.45) * 0.5);
        if (r.st === 1 && k >= 0.4) {
          // ---- 毒液 ----
          r.st = 2;
          anchor(m, 'mouth' + h, V1);
          sfx.play('spit', V1);
          if (live) {
            d.beams.push(fx.beam({ a: function (o) { return anchor(m, 'mouth' + h, o); }, b: function (o) { return center(v, o); }, color: HY_C, width: 0.5, life: 0.3, type: 0, grow: 0.07, bright: 2.0, wob: 0.08, fade: 0.3 }));
          } else {
            anchor(m, 'head' + h, V2); V2.subVectors(V1, V2).normalize();
            for (i = 0; i < 14; i++) fx.emit(V1.x, V1.y, V1.z, V2.x * (8 + rnd() * 8) + (rnd() - 0.5) * 3, V2.y * 10 + (rnd() - 0.5) * 3, V2.z * (8 + rnd() * 8) + (rnd() - 0.5) * 3, 0.4 + rnd() * 0.2, 0.16, 0.03, HY_C[0], HY_C[1], HY_C[2], fx.S.SPARK, 6, 1, 0.05);
          }
          fx.glow(V1.x, V1.y, V1.z, 0.4, 1.8, 0.2, HY_HOT);
        }
        if (r.st === 2 && k >= 0.5) {
          r.st = 3;
          if (v) {
            if (v.active && v.id === r.id) {
              center(v, V1);
              freeze(v, [0.5, 1.5, 0.5], 0.85);
              fx.glow(V1.x, V1.y, V1.z, 0.7, 3.0, 0.28, HY_HOT);
              fx.burst(V1.x, V1.y, V1.z, 16, 2, 8, 0.6, 0.08, HY_C, 7, 0.03, 2);
              fx.smoke(V1.x, V1.y, V1.z, 3, 1.2, 0.8, [0.05, 0.14, 0.06], 0.4, 0.8, 1.1);
              sfx.play('venom', V1);
              payVictim(sh, v);
            } else { tally(sh, { hw: [[m.x, 2, m.z]] }, r.odds); }
            G.shake = Math.max(G.shake, 0.3);
          }
        }
        if (r.st === 3 && k >= 0.66) {
          // ---- 落雷斬首 ----
          r.st = 4; r.tCut = t;
          anchor(m, 'head' + h, V1);
          var big = lastHead ? 1.6 : 1, top = new THREE.Vector3(V1.x + (rnd() - 0.5) * 3, V1.y + 11, V1.z + (rnd() - 0.5) * 3), hit = V1.clone();
          fx.beam({ a: top, b: hit, color: HY_BOLT, width: 0.8 * big, life: 0.22, type: 2, wob: 0.9, bright: 2.2, fade: 0.5 });
          fx.beam({ a: top, b: hit, color: [4, 4, 3.4], width: 0.3 * big, life: 0.16, type: 2, wob: 0.6, bright: 2.0, fade: 0.5 });
          fx.glow(V1.x, V1.y, V1.z, 0.9 * big, 4.2 * big, 0.3, HY_BOLT);
          sfx.play('thunder', { x: V1.x, y: V1.y, z: V1.z, gain: Math.min(1.3, 0.8 + 0.5 * (big - 1)) });     // 落雷斬首
          var near = d.plan && j < d.solo;                  // 鏡頭跟拍的那幾顆頭是長焦特寫：炸開的粒子與煙會把正在石化的頭整個蓋住，省掉
          if (!near) fx.nova(V1.x, V1.y, V1.z, 1.9 * big, HY_BOLT, { n: 0.7, puff: false });
          fx.burst(V1.x, V1.y, V1.z, Math.round(26 * big), 3, 11, 0.65, 0.09, HY_HOT, 7, 0.04, 2);
          if (!near) fx.smoke(V1.x, V1.y, V1.z, 4, 1.6, 0.9 * big, [0.05, 0.12, 0.06], 0.45, 0.9, 1.3);
          L.position.set(V1.x, V1.y + 0.5, V1.z + 1); L.color.setRGB(1.0, 0.95, 0.6);
          fx.hitFlash(1.8);
          S.flash(0.95, 1.0, 0.65, 0.14 + 0.015 * j);
          G.shake = Math.max(G.shake, 0.5 + 0.04 * j);
          m.kickV += 1.2;
          if (r.chunk) {
            tally(sh, { hw: [[V1.x, V1.y, V1.z]] }, r.chunk);
          }
          if (d.opened) {
            // 斬落的頭交給石輪：一路石化、重鑄成石板、嵌進去（第一塊慢，鏡頭跟拍；之後快速帶過）
            SG.wheel.fill(d.plan.slots[j], hit, hydraFly(j), m.C.headProp ? m.C.headProp(m, h) : null);
          }
        }
      });
      if (d.rounds.every(function (r) { return r.tCut >= 0; })) hydraFall(m, dt);       // 最後一顆頭落地：開始踉蹌；tEnd 的爆發抽走剩下的力氣，接著才跪倒
      if (t >= d.tEnd) {
        anchor(m, 'chest', V1);
        fx.glow(V1.x, V1.y, V1.z, 2.0, 11, 0.5, HY_BOLT);
        fx.glow(V1.x, V1.y, V1.z, 1.0, 5, 0.26, [4, 4, 3.2]);
        fx.nova(V1.x, V1.y, V1.z, 4, HY_HOT);
        sfx.play('boom', { x: m.x, y: 0, z: m.z, gain: 0.8 });
        fx.burst(V1.x, V1.y, V1.z, 80, 4, 17, 0.9, 0.11, HY_HOT, 5, 0.05, 2);
        S.flash(0.8, 1.0, 0.6, 0.5);
        G.shake = Math.max(G.shake, 2.0);
        if (d.opened) {
          for (i = 0; i < WH_N; i++) SG.wheel.fill(i, V1, 0.6 + 0.05 * i);        // 還空著的格子（頭不到九顆時）由身體補上；已經嵌好的 fill 會自己跳過
          SG.wheel.hub(V2);                                                       // 殘餘的魔力灌進輪轂
          fx.beam({ a: V1.clone(), b: V2.clone(), color: [1.6, 2.6, 1.4], width: 0.55, life: 0.42, type: 2, wob: 0.6, bright: 2.2, fade: 0.5 });
          fx.glow(V2.x, V2.y, V2.z, 0.5, 2.2, 0.4, [1.4, 2.4, 1.6]);
          sfx.play('zap', V2); sfx.play('magic.swell', V2);
        }
        d.w = wheelStart(sh);
        if (d.w) d.w.t0 += HY_FALL - 0.55;                    // 鏡頭多留一會兒看牠倒下，轉盤跟著晚一點開轉
        if (!d.w) { D.fallT = 0; finish(sh); return true; }   // 接著照一般死亡倒地（倒地的時間重新算，聲音才對得上；畫面正全白，看不到銜接）。剩下的倍率太少（只有指定總倍率測試時才會發生）：不轉了
      }
      return false;
    }
  };

  /* ====================================================================
   * 觸發與更新
   * ==================================================================== */
  /* 回傳 true = 由表演接手（之後會自己派彩）；false = 照一般擊殺處理 */
  /* ---------- 總結面板：表演結束、鏡頭回到平常視角之後，金額從 0 一路滾到總贏分，滾完「砰」一下定格，停一會兒再淡出 ----------
   * 滾分的時候一樣暫停施法（滾完就恢復，面板淡出時已經可以打）。overlay.js 每幀呼叫 S.drawPost 畫在最上層。
   * done = 面板開始淡出時呼叫（入帳、跳獎圈） */
  var sums = [], SUM_DELAY = 0.4;
  S.summary = function (title, T, win, done) {
    sums.push({ title: title, T: T, win: win, done: done, u: -SUM_DELAY, roll: 1.5 + Math.min(1.3, T / 50), coins: [], acc: 0, slam: false });
  };
  function sumTimes(q) { var r0 = 0.3, r1 = r0 + q.roll; return { r0: r0, r1: r1, end: r1 + 1.5, out: r1 + 1.9 }; }
  function sumCoin(q, k) {
    var a = -Math.PI / 2 + (rnd() - 0.5) * 2.0, sp = (520 + rnd() * 480) * k;
    q.coins.push({ x: 640 + (rnd() - 0.5) * 560, y: 330, vx: Math.cos(a) * sp * 0.8, vy: Math.sin(a) * sp, r: rnd() * TAU, w: 6 + rnd() * 10, s: 26 + rnd() * 16 });
  }
  function stepSums(dt) {
    for (var i = sums.length - 1; i >= 0; i--) {
      var q = sums[i], T = sumTimes(q), j;
      q.u += dt;
      if (q.done && q.u >= T.end) { q.done(); q.done = null; }
      if (q.u >= T.out) { sums.splice(i, 1); continue; }
      if (q.u < 0) continue;
      if (!q.snd) { q.snd = true; sfx.play('sum.open'); }
      if (q.u > T.r0 && q.u < T.r1) { sfx.roll('sum', dt, (q.u - T.r0) / q.roll, 0); q.acc += dt * 28; while (q.acc >= 1) { q.acc--; sumCoin(q, 1); } }   // 滾分時金幣不停往上噴
      if (!q.slam && q.u >= T.r1) {                                                                  // 定格：再爆一大把
        q.slam = true;
        sfx.play('big.end'); sfx.rollEnd('sum');
        for (j = 0; j < 40; j++) sumCoin(q, 1.4);
        S.flash(1.0, 0.85, 0.5, 0.18); SG.game.shake = Math.max(SG.game.shake, 0.35);
      }
      for (j = q.coins.length - 1; j >= 0; j--) {
        var c = q.coins[j]; c.vy += 1500 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.w * dt;
        if (c.y > 760) q.coins.splice(j, 1);
      }
    }
  }
  S.summing = function () { return sums.some(function (q) { return q.u < sumTimes(q).r1 + 0.35; }); };
  function sumText(g, text, x, y, size, a) {
    g.font = '900 ' + Math.round(size) + "px 'Noto Serif TC','Microsoft JhengHei',serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.globalAlpha = a; g.lineJoin = 'round'; g.lineWidth = size * 0.18; g.strokeStyle = 'rgba(20,10,2,0.92)'; g.strokeText(text, x, y);
    var gr = g.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    gr.addColorStop(0, '#fff6cf'); gr.addColorStop(0.45, '#ffd257'); gr.addColorStop(1, '#d98a16');
    g.fillStyle = gr; g.fillText(text, x, y);
  }
  S.drawPost = function (g) {
    for (var i = 0; i < sums.length; i++) {
      var q = sums[i], T = sumTimes(q), u = q.u, j;
      if (u < 0) continue;
      var a = Math.min(1, u / 0.2) * (u > T.end ? Math.max(0, 1 - (u - T.end) / (T.out - T.end)) : 1);
      var cx = 640, cy = 330, k = SG.clamp((u - T.r0) / q.roll, 0, 1), val = Math.round(q.win * (1 - Math.pow(1 - k, 3)));
      g.save();
      g.globalAlpha = a * 0.5; g.fillStyle = '#000'; g.fillRect(0, 0, 1280, 720);                 // 畫面壓暗
      g.globalCompositeOperation = 'lighter'; g.translate(cx, cy); g.rotate(u * 0.4);              // 背後慢慢轉的光芒（定格時更亮）
      var rg = g.createRadialGradient(0, 0, 40, 0, 0, 440);
      rg.addColorStop(0, 'rgba(255,200,90,0.55)'); rg.addColorStop(1, 'rgba(255,160,40,0)');
      g.fillStyle = rg; g.globalAlpha = a * (0.6 + (q.slam ? 0.5 * Math.max(0, 1 - (u - T.r1) / 0.6) : 0));
      for (j = 0; j < 14; j++) { g.rotate(TAU / 14); g.beginPath(); g.moveTo(0, 0); g.lineTo(440, -40); g.lineTo(440, 40); g.closePath(); g.fill(); }
      g.restore();
      var ci = SG.uiImg('coin');                                                                   // 金幣雨（在面板後面，數字不會被擋）
      if (ci.ok) { g.globalAlpha = a; for (j = 0; j < q.coins.length; j++) { var c = q.coins[j], w = c.s * Math.abs(Math.cos(c.r)) + 3; g.drawImage(ci, c.x - w / 2, c.y - c.s / 2, w, c.s); } }
      var sc = popK(u / 0.32), pile = SG.uiImg('coin_pile'), bg = SG.uiImg('banner_bg');
      g.save(); g.translate(cx, cy); g.scale(sc, sc); g.globalAlpha = a;
      if (pile.ok) g.drawImage(pile, -190, 30, 380, 167);
      if (bg.ok) g.drawImage(bg, -400, -105, 800, 210); else { g.fillStyle = 'rgba(46,20,22,0.92)'; g.fillRect(-380, -95, 760, 190); }
      sumText(g, q.title, 0, -62, 34, a);
      var bump = q.slam ? 1 + 0.4 * Math.max(0, 1 - (u - T.r1) / 0.22) : 1 + 0.035 * Math.sin(u * 45), txt = '+' + val.toLocaleString('en-US');
      g.globalAlpha = a;
      if (!SG.bmf.draw(g, txt, 0, 8, 'big', 0.7 * bump, 'center')) sumText(g, txt, 0, 8, 72 * bump, a);
      if (q.slam) { g.globalAlpha = a; hudText(g, 'x' + q.T, 0, 74, 0.6 * popK((u - T.r1) / 0.3)); }
      g.restore();
      g.globalAlpha = 1;
    }
  };

  /* ======================== 鐵鍊守財奴「斷頭抽牌」 ========================
   * 擊倒 → 拖到中庭正中央，兩條鐵鍊隨手腕甩動並拖地（其他怪物全藏起來，身上的粒子也一起停）→ 魔法召喚出處刑台（斷頭台）→
   * 拽上台時，左、右兩條鍊子先後繃緊扣在台上的鐵環，脖子卡進頸枷 → 頸枷落鎖 → 牠從錢袋裡抽出五張牌，捧在臉前讓玩家抽：
   *   數字牌（A=1 … 10、J=11、Q=12、K=13）= 獎金 × 點數；鬼牌 = 處刑。
   * 抽到鬼牌的那一下牠捨不得給（拉扯兩下才放手），翻開是鬼牌，手上剩下的牌散落一地 → 斷頭刀落下、人頭落地 → 停一下，化成灰、處刑台崩解。
   * 倍率：總倍率照一般的分佈先抽好（TABLE.miser），再拆成「獎金 u（押注的幾倍）× 每張數字牌的點數」，u × 點數合計 = 總倍率；
   *   第 n+1 次抽一定是鬼牌（玩家抽哪一張都一樣，牌面翻開時才決定）。
   * 運鏡：倒地 → 低機位側面跟拍拖行 → 搖臂大全景看處刑台升起 → 側面中景（拽上台、兩鍊先後扣上、落鎖，刀在畫面上方）→
   *   慢推到正面特寫（臉與捧在臉前的牌）→ 抽牌期間固定特寫 → 鬼牌：散牌時拉開 → 低角度全景看刀落下 → 搖臂升起、回到平常視角 */
  // 上台路徑和骨架使用模型局部座標。台體、牌組與鏡位的設計尺寸在轉成世界座標時才縮放。
  var MS_K = SG.MISER_SCALE;
  var MS = { FALL: 0.9, SUM: 3.2, APPROACH: 0.6, YANK: 29 / 30, LOCK: 0.45, DRAW: 2.7, WAIT: 8, AUTO: 1.5, FLIP: 0.6, READ: 1.6, TUG: 1.9, SCAT: 1.4, AIM: 1.2, HOLD: 1.0, BURN: 2.2, OUT: 3.6, SIZE: SG.TYPE_BY_KEY.miser.size / SG.MISER_FIELD, DECK: 0.55, NECK: 1.05, CARDH: 0.34 * MS_K };
  var MS_CX = 0, MS_CZ = -6.5;
  var MV1 = new THREE.Vector3(), MV2 = new THREE.Vector3(), MV3 = new THREE.Vector3(), MO = new THREE.Object3D();
  var MS_FONT = "'Noto Serif TC','Microsoft JhengHei',serif";
  function msSC() { return SG.scaffold && SG.scaffold.begin ? SG.scaffold : null; }
  function msCD() { return SG.cards && SG.cards.deal ? SG.cards : null; }
  function msLerpA(a, b, k) { var d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * k; }
  /* 處刑台的定位點（世界座標）；還沒有處刑台模組時用估計的位置 */
  function msA(sh, name, out) {
    var SC = msSC(), d = sh.data, a = SC && SC.anchors, v = null;
    if (a) v = typeof a === 'function' ? a(name, out) : a[name];
    if (v && v.isVector3) { if (v !== out) out.copy(v); return out; }
    var L = d.Lf, y = d.deckY;
    if (name === 'lunette') return out.copy(L);
    if (name === 'kneel') return out.set(L.x, y, L.z - 0.4 * MS_K);
    if (name === 'ringL') return out.set(L.x - 0.66 * MS_K, y + 0.34 * MS_K, L.z + 0.152 * MS_K);
    if (name === 'ringR') return out.set(L.x + 0.66 * MS_K, y + 0.34 * MS_K, L.z + 0.152 * MS_K);
    if (name === 'top') return out.set(L.x, L.y + 3.0 * MS_K, L.z);
    if (name === 'blade') return out.set(L.x, L.y + 2.6 * MS_K, L.z);
    if (name === 'basket') return out.set(L.x, y, L.z + 0.9 * MS_K);
    return out.copy(L);
  }
  function msDeckY(sh) { var SC = msSC(), a = SC && SC.anchors; return a && typeof a.deckY === 'number' ? a.deckY : sh.data.deckY; }

  /* 總倍率 T 拆成「獎金 u × 點數」：挑 u（押注的幾倍）與數字牌張數 n（1~4，鬼牌永遠是下一張），每張 1~13、合計 = T / u */
  function miserPlan(T) {
    var US = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50], NW = [0, 0.35, 1, 1.3, 1.1], opts = [], sw = 0, i, n, u, s, w;
    for (i = 0; i < US.length; i++) {
      u = US[i]; if (T % u) continue; s = T / u;
      for (n = 1; n <= 4; n++) if (s >= n && s <= 13 * n) {
        w = NW[n] * Math.exp(-Math.pow((s / n - 8) / 4, 2));            // 每張平均 8 點左右最好看（太小沒感覺、太大每張都是 K）
        if (w > 1e-4) { opts.push({ u: u, n: n, s: s, w: w }); sw += w; }
      }
    }
    var o = opts.length ? null : { u: T, n: 1, s: 1 }, r = rnd() * sw;
    for (i = 0; !o && i < opts.length; i++) { r -= opts[i].w; if (r <= 0) o = opts[i]; }
    if (!o) o = opts[opts.length - 1];
    var ranks = [], left = o.s, cards = [], used = {};
    for (i = 0; i < o.n; i++) {
      var rem = o.n - i - 1, lo = Math.max(1, left - 13 * rem), hi = Math.min(13, left - rem);
      var v = i === o.n - 1 ? left : lo + Math.floor(rnd() * (hi - lo + 1));
      ranks.push(v); left -= v;
    }
    for (i = ranks.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), tmp = ranks[i]; ranks[i] = ranks[j]; ranks[j] = tmp; }
    ranks.forEach(function (rk) {                                       // 花色隨意，同點同花不重複
      var su = Math.floor(rnd() * 4);
      while (used[rk + '_' + su]) su = (su + 1) % 4;
      used[rk + '_' + su] = true; cards.push({ rank: rk, suit: su });
    });
    return { u: o.u, n: o.n, cards: cards };
  }

  /* 其他怪物全部藏起來（每幀都檢查：中途才變回可見的也藏）；cleanup 放回來。粒子：fx.js / game.js 看 inst.group.visible 就不出 */
  function msHide(sh) {
    var G = SG.game, m = sh.m, L = sh.data.hideAll;
    G.monsters.forEach(function (o) {
      if (o === m || !o.active || !o.inst || !o.inst.group.visible) return;
      o.inst.group.visible = false; if (L.indexOf(o) < 0) L.push(o);
    });
  }
  // 守財奴的骨架動作由表演時間取樣。模型以 +Z 為前方，處刑台原點在枷孔下方。
  var MS_CLIP = { fall: 7, drag: 8, summon: 9, link: 10, yank: 11, lock: 12, draw: 13, pick: 14, show: 15, tug: 16, joker: 17, aim: 18, drop: 19, after: 19, ash: 20 };
  // 第 11 段進台路徑，與離線檢視器同一個 30 fps 時基。各列為幀、局部 XYZ、偏航、側傾。
  var MS_PATH = [
    [0, 0, -MS.DECK * MS_K / MS.SIZE, -1.78, 0, 0], [3, 0, -0.313, -1.775, 0, 0],
    [8, 0, -0.085, -1.496, 0, 0], [11, -0.006, 0.099, -1.192, 0.047, 0],
    [14, -0.024, 0.181, -0.866, 0.062, 0], [16, -0.077, 0.173, -0.641, 0.157, 0],
    [17, -0.106, 0.177, -0.574, 0.127, 0], [18, -0.083, 0.177, -0.571, 0.108, -0.017],
    [19, -0.039, 0.179, -0.549, 0.078, -0.014], [20, -0.029, 0.182, -0.491, 0.044, -0.025],
    [21, -0.022, 0.174, -0.406, 0.018, -0.028], [22, -0.009, 0.171, -0.313, 0.004, -0.011],
    [23, -0.003, 0.165, -0.196, 0, -0.005], [24, -0.002, 0.151, -0.055, 0, 0],
    [25, 0, 0.119, 0.027, 0, 0], [26, 0, 0.079, 0.043, 0, 0],
    [28, 0, 0.014, 0.017, 0, 0], [29, 0, 0, 0, 0, 0]
  ];
  var msPath = new THREE.CubicInterpolant(new Float32Array(MS_PATH.map(function (p) { return p[0]; })),
    new Float32Array(MS_PATH.flatMap(function (p) { return p.slice(1); })), 5);

  // 第 07～11 段的逐節動態都由模型提供。第 11 段扣合後，僅校正末節中心，
  // 抵消進台路徑和 GLB 插值之間的微小偏差。保留末節旋轉和前 15 節的軌道。
  function msLatch(sh, side, frame, pt) {
    var at = frame / 30, d = sh.data;
    if (pt + 1e-6 < at - 0.12) return;
    var ring = msA(sh, 'ring' + side, MV1);
    // 音檔的金屬撞擊聲在 0.12 秒處，先播放才能對上扣合幀。
    if (msOnce(d, 'latchSound' + side)) {
      sfx.play('miser.chain', { x: ring.x, y: ring.y, z: ring.z, gain: 0.8 });
    }
    if (pt + 1e-6 < at) return;
    var tail = sh.m.inst.bones['c' + side + '15'];
    tail.parent.worldToLocal(MV2.copy(ring));
    MV3.set(0, 0, 0.054).multiply(tail.scale).applyQuaternion(tail.quaternion);
    tail.position.subVectors(MV2, MV3);
    tail.updateMatrixWorld(true);
    if (msOnce(d, 'latch' + side)) {
      SG.fx.glow(ring.x, ring.y, ring.z, 0.18 * MS_K, 0.58 * MS_K, 0.15, [2.8, 1.6, 0.5]);
      SG.fx.burst(ring.x, ring.y, ring.z, 9, 1.5 * MS_K, 5 * MS_K, 0.4, 0.05 * MS_K, [3.0, 1.8, 0.6], 8, 0.03, 1);
      SG.game.shake = Math.max(SG.game.shake, side === 'L' ? 0.23 : 0.36);
    }
  }
  function msSample(sh) {
    var m = sh.m, d = sh.data, e = d.exe, fl = m.data.flight, B = d.B, g = m.inst.group, SC = msSC();
    var ph = d.ph, pt = sh.t - d.t0, k, a;
    e.phase = ph; e.pt = pt; e.clip = MS_CLIP[ph]; e.clipTime = pt;
    fl.roll = 0;
    // 場上的體型比較大：倒地到拖行結束這段慢慢縮回配處刑台的體型，縮太快看得出來
    m.size = ph === 'fall' || ph === 'drag' ? SG.lerp(d.size, MS.SIZE, smooth(0, MS.FALL + d.dragD, sh.t)) : MS.SIZE;
    if (ph === 'fall') {
      d.yaw = msLerpA(d.yaw0, d.yawD, smooth(0, MS.FALL, pt));
    } else if (ph === 'drag') {
      k = Math.min(1, pt / d.dragD);
      B.lerpVectors(d.B0, d.E, smooth(0, 1, k));
      d.yaw = msLerpA(d.yawD, 0, smooth(0.46, 1, k));
      e.clipTime = (k * Math.max(1, Math.round(d.dragD / 1.5)) % 1) * 1.5;
    } else if (ph === 'summon' || ph === 'link') {
      d.yaw = 0; B.copy(d.E);
      if (ph === 'link') B.z += 0.49 * MS.SIZE * smooth(0, MS.APPROACH, pt);
    } else if (ph === 'yank') {
      // 先讓手過，側身避開後斜撐。耳朵過柱後再落膝、合回下枷。
      a = msPath.evaluate(Math.min(29, pt * 30)); d.yaw = a[3]; fl.roll = a[4];
      g.rotation.set(0, d.yaw, fl.roll, 'YXZ');
      MV1.set(0, 0.574, 0.175); MV2.copy(MV1).applyQuaternion(g.quaternion);
      B.set(a[0], a[1], a[2] - 0.184).add(MV1).sub(MV2).multiplyScalar(MS.SIZE).add(MV1.set(MS_CX, d.deckY, MS_CZ));
      if (SC) SC.openGate(smooth(0.052, 0.40, pt) * (1 - smooth(0.782, 0.966, pt)), smooth(0.238, 0.414, pt) * (1 - smooth(0.92, 0.966, pt)));
    } else {
      d.yaw = 0;
      if (ph === 'pick') e.clipTime = pt % (86 / 30);
      if (ph === 'drop') e.clipTime = Math.min(1, pt / (SC ? SC.dropTime : 0.36)) * 11 / 30;
      if (ph === 'after') e.clipTime = pt + 11 / 30;
    }
    // 同一幀先取樣再讀掛點，避免快速抽牌時，手、骨架、點擊區和實際牌面相差一幀。
    m.C.sample(m.inst, e.clip, e.clipTime);
    g.rotation.set(0, d.yaw, fl.roll, 'YXZ'); g.scale.setScalar(m.size); g.position.copy(B); g.updateMatrixWorld(true);
    if (e.clip >= 12 && !e.headOff) {
      msA(sh, 'lunette', MV1); anchor(m, 'neck', MV2); B.add(MV1.sub(MV2));
      g.position.copy(B); g.updateMatrixWorld(true);
    }
    fl.x = m.x = B.x; fl.y = m.y = B.y; fl.z = m.z = B.z; fl.yaw = m.yaw = d.yaw;
    if (ph === 'yank') {
      msLatch(sh, 'L', 8, pt);
      msLatch(sh, 'R', 14, pt);
    }
  }

  /* 拖行時鐵鍊擦地的火花：左、右手各一個點，就是那條鍊子從手腕垂下來、第一個碰到地板的地方（再後面的鍊節平貼在地上）。
   * 每幀從骨架找，手抬高、鍊子甩動時點會跟著移動。拖得越快噴得越多，往拖行的反方向、斜上方甩 */
  function msTouch(m, side, out) {
    var low = 0.064 * m.size, i, e, y, x0, y0, z0;                                       // 鍊節躺平時中心離地約 0.045～0.057 × size
    for (i = 0; i < 16; i++) {
      e = m.inst.bones['c' + side + i].matrixWorld.elements; y = e[13];
      if (y <= low) {
        if (!i) return out.set(e[12], 0.03, e[14]);
        y = (y0 - low) / Math.max(1e-4, y0 - y); return out.set(x0 + (e[12] - x0) * y, 0.03, z0 + (e[14] - z0) * y);
      }
      x0 = e[12]; y0 = y; z0 = e[14];
    }
    return null;                                                                       // 整條都離地
  }
  function msGrind(sh, dt) {
    var d = sh.data, fx = SG.fx, k = Math.min(1, (sh.t - d.t0) / d.dragD), sp = 6 * k * (1 - k), v = sp * d.dist / d.dragD, j, n, p, w, b, h;
    for (j = 0; j < 2; j++) {
      p = msTouch(sh.m, j ? 'R' : 'L', MV3); if (!p) continue;
      n = dt * 170 * sp * (0.25 + 1.5 * rnd()); n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
      if (n) fx.glow(p.x, 0.05, p.z, (0.2 + 0.14 * rnd()) * MS_K, 0.09 * MS_K, 0.08, [1.7, 0.72, 0.15]);              // 接觸點燒紅的一小點
      while (n-- > 0) {
        w = 0.55 + 0.9 * rnd(); b = v * (0.1 + 0.55 * rnd()); h = rnd() < 0.25 ? 1 : 0;              // h = 剛磨下來、最燙的那幾顆
        fx.emit(p.x + (rnd() - 0.5) * 0.05, p.y, p.z + (rnd() - 0.5) * 0.05,
          -d.dir.x * b + (rnd() - 0.5) * 3.2, 0.6 + 4.2 * rnd() * rnd() * (0.5 + 0.5 * sp), -d.dir.z * b + (rnd() - 0.5) * 3.2,
          0.26 + 0.5 * rnd(), 0.055 * w, 0.012, 3.4 * w, (1.5 + 1.0 * h) * w, (0.36 + 0.9 * h) * w, fx.S.SPARK, 9, 0.7, 0.06, 0, 0, 0, 0, 0.02, 1.3);
      }
    }
  }

  // fan 指向整疊牌的握點，+Y 朝牌頂、+Z 朝牌背。偏移以原尺寸設計，依 MS_K 轉為世界單位。
  //   MS_FAN_TILT / MS_FAN_OUT：整疊牌往玩家那邊推出去、牌頂再往前傾，不會跟垂下來的長鼻子重疊（握點附近幾乎不動，手還是握著）
  //   MS_FAN_GAP：相鄰兩張牌前後錯開的距離，要比木牌的厚度（cards.js CT × 牌高 ≈ 12 公釐）大，才不會互相穿過
  var MS_FAN_TILT = 0.3, MS_FAN_OUT = 0.03, MS_FAN_GAP = 0.0125, MQT = new THREE.Quaternion(), MAXX = new THREE.Vector3(1, 0, 0);
  function msFan(sh, CD) {
    var d = sh.data, m = sh.m, pt = d.exe.pt, draw = d.ph === 'draw', spread = draw ? smooth(1.486, 1.88, pt) : 1;
    var radius = 0.34 * MS.CARDH / 0.42, height = SG.lerp(0.125, 0.1925, draw ? smooth(1.323, 1.76, pt) : 1);
    anchor(m, 'fan', MV1); m.inst.bones.fan.getWorldQuaternion(d.fanQ);
    var out = draw ? smooth(1.486, 1.88, pt) : 1;                       // 從錢袋抽出來、攤開之後才往外推
    MV3.set(0, 0, MS_FAN_OUT * MS_K * out).applyQuaternion(d.fanQ); MV1.add(MV3);
    d.fanQ.multiply(MQT.setFromAxisAngle(MAXX, MS_FAN_TILT * out));
    MV2.set(0, height, -0.035875).multiplyScalar(MS_K).applyQuaternion(d.fanQ).add(MV1);
    if (draw) MV2.x += 0.029 * MS_K * smooth(1.39, 1.54, pt) * (1 - smooth(1.607, 1.726, pt));
    if (d.ph === 'joker') MV2.y += 0.135 * MS_K * smooth(1.187, 1.30, pt);
    CD.fan(MV2, d.fanQ, { radius: radius, spread: SG.lerp(0.016, 0.236, spread), push: MS_K * SG.lerp(0.002135, MS_FAN_GAP, out), gripScale: draw ? smooth(0.79, 1.276, pt) : 1 });
  }
  /* 牌飛到鏡頭前（畫面左側三分之一），翻面給玩家看 */
  function msRevealAt(sh, P, Q) {
    cam.getWorldDirection(MV1); MV2.crossVectors(MV1, cam.up).normalize(); MV3.crossVectors(MV2, MV1).normalize();
    P.copy(cam.position).addScaledVector(MV1, 1.5 * MS_K).addScaledVector(MV2, -0.46 * MS_K).addScaledVector(MV3, 0.04 * MS_K);
    MO.position.copy(P); MO.lookAt(cam.position); Q.copy(MO.quaternion);
  }
  function msPointer(sh, x, y, down) {
    var d = sh.data, CD = msCD(), i;
    if (d.ph !== 'pick' || d.choice !== undefined) return true;
    i = CD ? CD.hit(x, y, cam) : -1;
    if (!down) { if (CD && i !== d.hov) { CD.hover(i); d.hov = i; } return true; }
    if (i >= 0) d.choice = i; else if (!CD) d.choice = 0;
    return true;
  }
  function msGo(d, ph, t) { d.ph = ph; d.t0 = t; }
  function msOnce(d, key) { if (d.once[key]) return false; d.once[key] = true; return true; }

  /* 錢袋裡的金幣撒出來（只是道具、不算錢）：落地後留在地上，落幕時跟處刑台一起消融（fx.spill）。落在處刑台範圍內就停在台面上 */
  var MVS = new THREE.Vector3();
  function msSpill(sh, n, sp, vy) {
    var SC = msSC();
    anchor(sh.m, 'bagMouth', MVS);
    SG.fx.spill(MVS.x, MVS.y, MVS.z, n, { sp: sp, vy: vy, r: 0.065 * MS_K, floor: SC && SC.floorAt ? SC.floorAt : null });
    return MVS;
  }

  /* 一張數字牌翻開：付這一張的錢、跳字、錢袋裡噴出一把金幣 */
  function miserWin(sh, c) {
    var d = sh.data, G = SG.game, fx = SG.fx, a = d.plan.u * c.rank, P = d.revP;
    tally(sh, { hw: [[P.x, P.y, P.z]] }, a); d.total += sh.bet * a;
    d.pop = { text: 'x' + c.rank, win: Math.round(sh.bet * a), t: sh.t, big: c.rank >= 11 };
    anchor(sh.m, 'bagMouth', MV1);
    fx.coins(MV1.x, MV1.y + 0.2 * MS_K, MV1.z, c.rank >= 11 ? 26 : 14, 0, { sp: 1.1, vy: [3, 6] });
    fx.burst(P.x, P.y, P.z, c.rank >= 11 ? 20 : 12, 1.2, 4, 0.5, 0.05, [3.0, 2.0, 0.7], 3, 0.03, 1);
    S.flash(1.0, 0.85, 0.5, c.rank >= 11 ? 0.16 : 0.08);
    sfx.play('res.coin', { x: P.x, y: P.y, z: P.z }); sfx.play(c.rank >= 11 ? 'coins.l' : 'coins.m', { x: MV1.x, y: MV1.y, z: MV1.z, gain: 0.8 });
  }

  /* ---------- 運鏡（機位都以頸枷為準） ---------- */
  // 鏡位與注視點相對於同一個世界錨點，避免把舞台中心或場上的拖行位移也放大。
  function msShot(origin, dx, dy, dz, tx, ty, tz) {
    CV.set(dx, dy, dz).multiplyScalar(MS_K).add(origin);
    CT.set(tx, ty, tz).multiplyScalar(MS_K).add(origin);
  }
  function miserCam(sh, dt) {
    var d = sh.data, t = sh.t, ph = d.ph, pt = t - d.t0, s = d.s, B = d.B, L = msA(sh, 'lunette', MV3), c = cineInit(sh, B), om = 2.6, fov = 42, hand = 0.5, k;
    if (sh.epi) {
      if (t >= d.fin + MS.OUT - 0.1) { camOccluders(sh, c.p, c.q, false); sh.camShot = null; d.camDone = true; return; }
      if (t < d.fin + 1.5) { msShot(MV2.set(MS_CX, 0, MS_CZ), -s * 2.4, 5.6, 11.5, 0, 1.8, 0); om = 1.5; fov = 46; }
      else { CV.copy(cam.base.position); cam.base.getWorldDirection(CA); CT.copy(CV).addScaledVector(CA, 20); om = 2.6; fov = 40; hand = 0; }
    } else if (ph === 'fall') {
      MV1.subVectors(cam.home.pos, B); MV1.y = 0; MV1.normalize();
      msShot(B, MV1.x * 5.2 + s * 1.6, 2.0, MV1.z * 5.2, 0, 0.9, 0); om = 2.4;
    } else if (ph === 'drag') {
      var px = -d.dir.z, pz = d.dir.x; if (pz < 0) { px = -px; pz = -pz; }     // 站在靠巫師的那一側
      // 鏡頭在拖行方向的前方斜側、往後退著拍：牠頭朝鏡頭被拖過來，兩條鍊子隨手腕拖曳，巨大的錢袋拖在後面（不會擋在鏡頭前）
      anchor(sh.m, 'chest', MV1);                                // 看上半身（原點在腳邊，身體往前躺了快兩公尺）；拖得快，彈簧要硬一點才不會落後
      msShot(MV1.setY(0), d.dir.x * 7.5 + px * 4.0, 3.4, d.dir.z * 7.5 + pz * 4.0, d.dir.x * 0.6, 0.7, d.dir.z * 0.6); om = 5.0; fov = 40;
    } else if (ph === 'summon' || ph === 'link') {
      k = smooth(0, MS.SUM, ph === 'link' ? MS.SUM : pt);
      msShot(MV2.set(MS_CX, 0, MS_CZ), s * (7.4 - 0.8 * k), 2.7 + 1.5 * k, 4.1 - k, 0, 1.04 + 0.95 * k, -2.45 + 0.83 * k); om = 3.8; fov = 52;
    } else if (ph === 'yank') {
      k = smooth(0.14, MS.YANK, pt);
      msShot(MV2.set(L.x, 0, L.z), s * (5.5 - 2.86 * k), 2.4, 3.3 + 0.87 * k, 0, 1.6, -2.45 + 2.45 * k); om = 6.5; fov = 38;
    } else if (ph === 'lock') {
      msShot(L, 3.43, 1.72, 1.68, 0.16, 0.1, 0);
      om = 4.7; fov = 36;
    } else if (ph === 'draw' || ph === 'pick' || ph === 'show' || ph === 'tug' || (ph === 'joker' && pt < MS.FLIP + 0.65)) {
      // 從錢袋側上方看右手取牌，再繞到正面。抽牌時維持取景，讓五張牌的可點區穩定。
      k = ph === 'draw' ? smooth(0.86, 2.02, pt) : 1;
      var az = SG.lerp(1.37, -0.08, k), radius = SG.lerp(3.08, 2.59, k);
      msShot(L, Math.sin(az) * radius, SG.lerp(2.68, 0.06, k), Math.cos(az) * radius,
        0.25 * (1 - k), SG.lerp(0.4, -0.205, k), SG.lerp(-0.18, 0.39, k));
      om = ph === 'draw' ? 9 : 5; fov = ph === 'tug' ? 28 : 36 - 6 * k; hand = 0.08;
    } else if (ph === 'joker') {
      msShot(L, s, 0.9, 4.4, 0, -0.5, 0.6); om = 4.1;
    } else if (ph === 'aim' || ph === 'drop') {
      msShot(L, s * 1.92, 1.1 - MS.DECK - MS.NECK, 6.4, 0, 0.84, 0.3); om = 5.1; fov = 48;
    } else {
      msShot(L, -s * 1.24, 0.2, 4.85, 0, -0.39, 0.43); om = 5; fov = 31;
    }
    cineStep(sh, dt, om, fov, false, hand);
  }

  /* ---------- 跟拍燈：借魔杖那盞點光源（表演期間不能施法），掛在頸枷前上方，照亮臉、牌與處刑台的正面 ---------- */
  function miserLight(sh, dt) {
    var env = SG.env, Lt = env.spellLight, d = sh.data, want;
    if (!Lt) return;
    if (!env.spellHold) { env.spellHold = true; d.lk = 0; Lt.distance = 9 * MS_K; Lt.color.setRGB(1.0, 0.78, 0.55); }
    want = d.fin !== undefined || d.ph === 'fall' || d.ph === 'drag' ? 0 : 1;
    d.lk = kit.damp(d.lk, want, 2.5, dt);
    msA(sh, 'lunette', MV1);
    Lt.position.set(-d.s * 0.9, 1.1, 1.9).multiplyScalar(MS_K).add(MV1);
    Lt.intensity = d.lk * 30 * MS_K * MS_K;
  }

  /* ---------- 2D 介面：抽牌提示＋倒數讀條、獎金、每張牌的倍數與贏分、累計贏分 ---------- */
  function miserHud(sh, g) {
    var d = sh.data, t = sh.t, ph = d.ph, a = 1, k, x, y;
    if (!d.gameT || t < d.gameT) return;
    if (d.jokerT !== undefined) a = Math.max(0, 1 - (t - d.jokerT - 0.8) / 0.5);
    if (a <= 0) return;
    g.save();
    if (ph === 'pick' && d.left !== undefined) {                 // 最上方中央：提示與倒數（跟全場狀態的讀條同一個樣式）
      var W = 430, H = 62, bx = 640 - W / 2, by = 16, kk = SG.clamp(d.left / d.lim, 0, 1), end = d.left < 1.5, bg = SG.uiImg && SG.uiImg('plate_bar');
      g.globalAlpha = 0.94;
      if (bg && bg.ok) g.drawImage(bg, bx - 14, by - 5, W + 28, H + 10); else { g.fillStyle = 'rgba(46,20,22,0.9)'; g.fillRect(bx, by, W, H); }
      g.globalAlpha = 1; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.textAlign = 'left';
      g.font = '800 22px ' + MS_FONT; g.lineWidth = 3.5; g.strokeStyle = 'rgba(20,10,2,0.9)';
      g.strokeText('抽一張牌', bx + 22, by + 21); g.fillStyle = '#ffe9a8'; g.fillText('抽一張牌', bx + 22, by + 21);
      var tw = g.measureText('抽一張牌').width;
      g.font = '700 16px ' + MS_FONT; g.fillStyle = '#ffe6cc'; g.fillText('數字＝獎金×點數　鬼牌＝處刑', bx + 22 + tw + 12, by + 22);
      g.font = "400 22px Impact, 'Arial Narrow', sans-serif"; g.textAlign = 'right';
      g.strokeText(Math.max(0, d.left).toFixed(1), bx + W - 22, by + 21); g.fillStyle = end ? '#ffb070' : '#fff3d0'; g.fillText(Math.max(0, d.left).toFixed(1), bx + W - 22, by + 21);
      var rx = bx + 22, ry = by + 40, rw = W - 44, rh = 10;
      g.fillStyle = 'rgba(12,5,6,0.85)'; g.fillRect(rx - 2, ry - 2, rw + 4, rh + 4);
      if (kk > 0.004) {
        var gr = g.createLinearGradient(0, ry, 0, ry + rh), cc = end ? '#ff9a5a' : '#ffd257';
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, cc); gr.addColorStop(1, cc);
        g.globalAlpha = end ? 0.55 + 0.45 * Math.sin(t * 16) : 1; g.fillStyle = gr; g.fillRect(rx, ry, Math.max(rh, rw * kk), rh); g.globalAlpha = 1;
      }
    }
    g.globalAlpha = a * SG.clamp((t - d.gameT) / 0.4, 0, 1);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 20px ' + MS_FONT; g.lineWidth = 3.5; g.strokeStyle = 'rgba(20,10,2,0.9)';   // 右上：這一場的獎金（押注 × u）
    g.strokeText('獎金', 1080, 112); g.fillStyle = '#ffe9a8'; g.fillText('獎金', 1080, 112);
    hudText(g, (sh.bet * d.plan.u).toLocaleString('en-US'), 1080, 148, 0.5);
    if (d.total > 0) {                                             // 右上：累計贏分
      g.globalAlpha = a; g.font = '800 20px ' + MS_FONT; g.strokeText('累計', 1080, 196); g.fillStyle = '#ffe9a8'; g.fillText('累計', 1080, 196);
      hudText(g, d.total.toLocaleString('en-US'), 1080, 234, 0.56 * (1 + 0.28 * Math.max(0, 1 - (t - sh.bumpT) / 0.25)));
    }
    if (d.pop) {                                                   // 翻開的那張牌底下：倍數與這一張的贏分
      k = t - d.pop.t;
      var hold = MS.READ - 0.1, pa = a * (k > hold ? Math.max(0, 1 - (k - hold) / 0.25) : 1);
      if (pa > 0) {
        cam.project2(d.revP.x, d.revP.y, d.revP.z, GPR); x = GPR[0]; y = Math.min(560, GPR[1] + 205);
        g.globalAlpha = pa; hudText(g, d.pop.text, x, y, (d.pop.big ? 1.2 : 0.95) * popK(k / 0.3));
        if (k > 0.25) { g.globalAlpha = pa * Math.min(1, (k - 0.25) / 0.2); hudText(g, '+' + d.pop.win.toLocaleString('en-US'), x, y + 62, 0.52 * popK((k - 0.25) / 0.28)); }
      }
    }
    g.restore();
  }

  SHOWS.miser = {
    title: '斷頭抽牌', grade: [1.1, 0.9, 0.75, 0.45], camK: 0, stage: true,
    start: function (sh) {
      var m = sh.m, G = SG.game, d = sh.data, SC = msSC();
      G.hold = true; G.noFire = true; G.cinema = true;         // 從這一幀到落幕都不能施法（cleanup 會還原）
      sh.noBanner = true; sh.camK = 0;
      d.s = m.x >= MS_CX ? 1 : -1;                             // 這一場的左右（鏡頭站哪一側）：看牠在哪一側被擊倒
      d.plan = miserPlan(sh.T);
      d.once = {}; d.hideAll = []; d.pick = 0; d.total = 0; d.pop = null; d.hov = -1;
      d.size = m.size; d.deckY = MS.DECK * MS_K; d.Lf = new THREE.Vector3(MS_CX, d.deckY + MS.NECK * MS_K, MS_CZ);
      d.B = new THREE.Vector3(m.x, 0, m.z); d.B0 = d.B.clone();
      d.E = new THREE.Vector3(MS_CX, 0, MS_CZ - (2.27 + 0.184) * MS.SIZE);  // 正對頸枷，停在台後
      d.dir = new THREE.Vector3().subVectors(d.E, d.B); d.dir.y = 0; d.dist = d.dir.length();
      if (d.dist < 0.01) d.dir.set(0, 0, 1); else d.dir.divideScalar(d.dist);
      d.dragD = SG.clamp(d.dist / 4.2, 1.3, 3.4);
      d.yaw0 = m.yaw; d.yawD = Math.atan2(d.dir.x, d.dir.z); d.yaw = m.yaw;      // 拖行：頭朝前（雙手被念力往前扯過頭）
      d.revP = new THREE.Vector3(); d.revQ = new THREE.Quaternion(); d.fanQ = new THREE.Quaternion();
      d.exe = m.data.exe = { phase: 'fall', pt: 0, clip: 7, clipTime: 0, headOff: false, floorY: 0 };
      m.data.flight = { x: m.x, y: 0, z: m.z, yaw: m.yaw, pitch: 0, roll: 0 };
      if (SC) {
        SC.begin({ x: MS_CX, z: MS_CZ, yaw: 0, neckH: MS.NECK, scale: MS_K });
        var dy = msDeckY(sh); d.deckY = dy;
      }
      msGo(d, 'fall', 0);
      sh.draw = function (g) { miserHud(sh, g); };
      sh.grade = SHOWS.miser.grade.slice();
      msHide(sh);
      S.flash(1.0, 0.8, 0.45, 0.3);
      G.shake = Math.max(G.shake, 0.9);
      sfx.play('miser.gasp', { x: m.x, y: 1.4 * MS_K, z: m.z }); sfx.play('miser.chain', { x: m.x, y: 0.8 * MS_K, z: m.z }); sfx.duck(-8, 2);
    },
    cleanup: function (sh) {
      var d = sh.data, m = sh.m, G = SG.game, SC = msSC(), CD = msCD();
      G.noFire = false; sh.draw = null;
      if (G.pick) G.pick = null;
      if (SG.env.spellHold) { SG.env.spellHold = false; SG.env.spellLight.distance = 9; }     // 跟拍燈還給魔杖
      if (SC && SC.on) SC.hide();
      if (CD) CD.hide();
      if (SG.fx.spillClear) SG.fx.spillClear();
      d.hideAll.forEach(function (o) { if (o !== m && o.active && o.inst) o.inst.group.visible = true; });
      if (m.id === d.mid || m.show === sh) { m.data.exe = null; m.data.flight = null; }
    },
    update: function (sh, dt) {
      var m = sh.m, d = sh.data, G = SG.game, t = sh.t, E = d.exe, SC = msSC(), CD = msCD(), fx = SG.fx, ph = d.ph, pt = t - d.t0, k, i, sp;
      G.fieldK = kit.damp(G.fieldK, 0.1, 4, dt);
      msHide(sh);
      if (!sh.epi) { m.act = 1; m.actT = 0; }                  // 停在路徑上（位置由 flight 接管）
      if (sh.epi) {
        // ---- 落幕：人頭落地、身體化成灰；處刑台崩解；鏡頭搖臂升起，回到平常視角，接著總結面板滾分 ----
        E.pt = E.clipTime = Math.min(MS.BURN, t - d.fin);
        if (!d.col && t >= d.fin + 0.6) { d.col = true; if (SC) SC.dissolve(2.4); if (CD) CD.dissolve(1.0); SG.fx.spillMelt(1.8); }   // 散落的金幣跟處刑台一起消融
        miserCam(sh, dt); miserLight(sh, dt);
        if (!sh.summed && t >= d.fin + MS.OUT - 0.6) sumUp(sh);
        return t >= d.fin + MS.OUT;
      }
      if (ph === 'fall') {
        if (pt >= MS.FALL) {
          msGo(d, 'drag', t); sfx.hold(sh, 'drag', 'miser.drag', { x: d.B.x, y: 0.3 * MS_K, z: d.B.z, fade: 0.2 });
          var cp = msSpill(sh, 28, 1.3, [2.5, 5]); sfx.play('coins.m', { x: cp.x, y: cp.y, z: cp.z, gain: 0.8 });   // 被鍊子一扯：錢袋噴出一把金幣
        }
      } else if (ph === 'drag') {
        // ---- 拖行：仰躺著被拖到中庭正中央；身後揚起塵土（鍊子擦地的火花見 msGrind，取樣完骨架才放） ----
        k = Math.min(1, pt / d.dragD); sp = 6 * k * (1 - k);
        if (rnd() < dt * 30 * sp) fx.smoke(d.B.x - d.dir.x * 0.7 * MS_K, 0.12, d.B.z - d.dir.z * 0.7 * MS_K, 1, 0.5, 0.7, [0.13, 0.12, 0.1], 0.35, 0.5, 1.1);
        if (d.snd && d.snd.drag) d.snd.drag.set({ x: d.B.x, y: 0.3 * MS_K, z: d.B.z, gain: 0.5 + 0.5 * Math.min(1, sp) });
        if (rnd() < dt * 26 * Math.min(1, sp + 0.3)) {                                         // 一路從錢袋掉出金幣，留在拖過的地上
          var tp = msSpill(sh, 1, 0.5, [0.5, 2]);
          if (rnd() < 0.15) sfx.play('res.coin', { x: tp.x, y: tp.y, z: tp.z, gain: 0.35 });
        }
        if (k >= 1) {
          msGo(d, 'summon', t); sfx.drop(sh, 'drag', 0.4);
          if (SC) SC.summon(MS.SUM);
          sfx.play('scaffold.rise', { x: MS_CX, y: MS_K, z: MS_CZ }); sfx.duck(-6, MS.SUM);
        }
      } else if (ph === 'summon') {
        if (pt >= MS.SUM) msGo(d, 'link', t);
      } else if (ph === 'link') {
        // 第 10 段沿用原有的進台位移，兩條鍊子仍然自由擺動。
        if (pt >= 26 / 30) {
          msGo(d, 'yank', t);
          var yp = msSpill(sh, 32, 1.2, [3, 6]); sfx.play('coins.m', { x: yp.x, y: yp.y, z: yp.z, gain: 0.8 });   // 被扯上處刑台：再噴一把
        }
      } else if (ph === 'yank') {
        if (pt >= MS.YANK) { msGo(d, 'lock', t); if (SC) SC.lock(MS.LOCK); }
      } else if (ph === 'lock') {
        if (pt >= MS.LOCK && msOnce(d, 'lock')) {
          msA(sh, 'lunette', MV1); fx.burst(MV1.x, MV1.y + 0.2 * MS_K, MV1.z, 10, 1, 3, 0.4, 0.04, [2.4, 1.6, 0.6], 6, 0.03, 1);
          sfx.play('scaffold.lock', { x: MV1.x, y: MV1.y, z: MV1.z }); G.shake = Math.max(G.shake, 0.5);
        }
        if (pt >= 35 / 30) msGo(d, 'draw', t);
      } else if (ph === 'draw') {
        // ---- 冷笑一聲，手伸到背後的錢袋裡抽出五張牌，在臉前攤開 ----
        if (pt >= 1.486 && msOnce(d, 'fan')) sfx.play('card.fan', { x: d.B.x, y: 1.4 * MS_K, z: d.B.z + 0.5 * MS_K });
        if (pt >= 1.9 && msOnce(d, 'laugh')) sfx.play('miser.laugh', { x: d.B.x, y: 1.6 * MS_K, z: d.B.z });
        if (pt >= MS.DRAW) { msGo(d, 'pick', t); d.gameT = d.gameT || t; }
      } else if (ph === 'pick') {
        // ---- 等玩家抽：牌往前遞、對著鏡頭得意地笑；指標停在哪張，哪張就抽出來一點 ----
        if (!G.pick) G.pick = function (x, y, down) { return msPointer(sh, x, y, down); };
        d.lim = G.auto ? MS.AUTO : MS.WAIT; d.left = d.lim - pt;
        if (d.choice === undefined && d.left <= 0) { var hand = CD ? CD.inHand() : [0]; d.choice = hand[Math.floor(rnd() * hand.length)]; }
        if (d.choice !== undefined) {
          G.pick = null; if (CD) CD.hover(-1); d.hov = -1;
          d.card = d.choice; d.choice = undefined;
          if (d.pick >= d.plan.n) msGo(d, 'tug', t);
          else {
            msGo(d, 'show', t); msRevealAt(sh, d.revP, d.revQ);
            if (CD) { CD.take(d.card); CD.reveal(d.card, d.plan.cards[d.pick], d.revP, d.revQ, MS.FLIP); }
            sfx.play('card.pick', { x: d.revP.x, y: d.revP.y, z: d.revP.z });
          }
        }
      } else if (ph === 'show') {
        // ---- 數字牌：翻開、付錢；牠心疼得齜牙咧嘴 ----
        if (pt >= MS.FLIP * 0.45 && msOnce(d, 'flip' + d.pick)) sfx.play('card.flip', { x: d.revP.x, y: d.revP.y, z: d.revP.z });
        if (pt >= MS.FLIP && msOnce(d, 'win' + d.pick)) miserWin(sh, d.plan.cards[d.pick]);
        if (pt >= MS.FLIP + MS.READ) { if (CD) CD.discard(d.card); d.pick++; msGo(d, 'pick', t); }
      } else if (ph === 'tug') {
        // ---- 鬼牌：牠捨不得給——拉回去、又被抽出來、再拉回去，最後才鬆手 ----
        var q = pt < 0.3 ? 0.55 * smooth(0, 0.3, pt) : pt < 0.65 ? 0.55 - 0.4 * smooth(0.3, 0.65, pt) : pt < 0.95 ? 0.15 + 0.55 * smooth(0.65, 0.95, pt) : pt < 1.3 ? 0.7 - 0.5 * smooth(0.95, 1.3, pt) : 0.2 + 0.8 * smooth(1.3, 1.6, pt);
        if (CD && window.MiserGrip7) q = window.MiserGrip7.pull(pt, CD.inHand().length);
        if (CD) CD.tug(d.card, 0.37 * q);
        if (pt >= 0.05 && msOnce(d, 'no')) sfx.play('miser.no', { x: d.B.x, y: 1.6 * MS_K, z: d.B.z });
        if (pt >= 0.62 && msOnce(d, 'tug1')) sfx.play('card.pick', { x: d.B.x, y: 1.4 * MS_K, z: d.B.z + 0.5 * MS_K, gain: 0.7 });
        if (pt >= MS.TUG) {
          msGo(d, 'joker', t); msRevealAt(sh, d.revP, d.revQ);
          if (CD) { CD.take(d.card); CD.reveal(d.card, 'joker', d.revP, d.revQ, MS.FLIP); }
        }
      } else if (ph === 'joker') {
        // ---- 翻開是鬼牌：臉一垮，手上剩下的牌散落一地 ----
        if (pt >= MS.FLIP * 0.45 && msOnce(d, 'jflip')) sfx.play('card.flip', { x: d.revP.x, y: d.revP.y, z: d.revP.z });
        if (pt >= MS.FLIP && msOnce(d, 'jok')) {
          d.jokerT = t; S.flash(0.55, 0.3, 1.0, 0.25); fx.hitFlash(1.2);
          SG.env.hitLight.position.copy(d.revP); SG.env.hitLight.color.setRGB(0.6, 0.35, 1.0);
          fx.burst(d.revP.x, d.revP.y, d.revP.z, 18, 1, 4, 0.6, 0.05, [1.4, 0.6, 2.8], 2, 0.03, 0.5);
          sfx.play('miser.gasp', { x: d.B.x, y: 1.6 * MS_K, z: d.B.z }); sfx.duck(-6, 1.5);
        }
        if (pt >= MS.FLIP + 0.7 && msOnce(d, 'scatter')) {
          if (CD && CD.inHand().length) { CD.scatter(SC && SC.edge ? 0 : msDeckY(sh), 1.67 * MS_K, SC && SC.edge); sfx.play('card.scatter', { x: d.B.x, y: 1.2 * MS_K, z: d.B.z + 0.5 * MS_K }); }
          if (CD) CD.discard(d.card);
        }
        if (pt >= MS.FLIP + 0.7 + MS.SCAT) msGo(d, 'aim', t);
      } else if (ph === 'aim') {
        // ---- 抬頭看刀：拉開成低角度全景，刀在畫面上方 ----
        if (pt >= MS.AIM) {
          d.impT = t + (SC ? SC.drop() : 0.35); msGo(d, 'drop', t);
          msA(sh, 'top', MV1); sfx.play('blade.drop', { x: MV1.x, y: MV1.y, z: MV1.z });
        }
      } else if (ph === 'drop') {
        if (SC ? SC.impacted : t >= d.impT) {
          // ---- 刀落下：人頭落地；錢袋炸開，金幣噴一地 ----
          msA(sh, 'lunette', MV1); msA(sh, 'basket', MV2);
          E.headOff = true; E.floorY = MV2.y;
          sfx.play('blade.chop', { x: MV1.x, y: MV1.y, z: MV1.z }); sfx.play('boom', { x: MV1.x, y: MV1.y, z: MV1.z, gain: 0.6 });
          S.flash(1.0, 0.9, 0.8, 0.3); G.shake = Math.max(G.shake, 1.4);          // 刀口的閃光由處刑台自己打（hitLight）
          fx.smoke(MV1.x, MV1.y, MV1.z, 8, 0.6, 0.8, [0.08, 0.07, 0.07], 0.5, 0.8, 1.6);
          fx.burst(MV1.x, MV1.y, MV1.z, 30, 2, 7, 0.6, 0.05, [3.0, 1.5, 0.4], 7, 0.04, 1);
          anchor(m, 'bagMouth', MV2); fx.coins(MV2.x, MV2.y, MV2.z, 40, 0, { sp: 1.6, vy: [5, 10] }); sfx.play('coins.l', { x: MV2.x, y: MV2.y, z: MV2.z });
          msGo(d, 'after', t);
        }
      } else if (ph === 'after') {
        if (pt >= MS.HOLD) {
          // ---- 停一下，結清（正常是 0）、照一般的擊殺化成灰；表演繼續把落幕演完 ----
          d.fin = t; sh.epi = true; d.mid = m.id; msGo(d, 'ash', t);
          sh.grade = [1.0, 0.95, 0.9, 0.2];
          finish(sh); m.dieDur = MS.BURN;
        }
      }
      msSample(sh);
      if (d.ph === 'drag') msGrind(sh, dt);
      if (d.ph === 'draw' && E.pt >= 0.8 && msOnce(d, 'deal')) {
        anchor(m, 'drawSocket', MV1);
        if (CD) CD.deal(5, { from: MV1, size: MS.CARDH, motionScale: MS_K });
        d.cardsOn = true; sfx.play('card.draw', { x: MV1.x, y: MV1.y, z: MV1.z });
      }
      if (CD && d.cardsOn && !d.once.scatter) msFan(sh, CD);
      // 依剩餘手牌與所選牌在扇形中的位置補正雙手，保留 fan 掛點和原本的選牌區。
      if (window.MiserGrip7 && E.clip >= 13 && E.clip <= 17) {
        var held = CD && d.cardsOn ? CD.inHand() : [];
        window.MiserGrip7.apply({
          bones: m.inst.bones, clip: E.clip, t: E.clipTime,
          count: held.length, index: E.clip === 16 ? held.indexOf(d.card) : -1
        });
        m.inst.group.updateMatrixWorld(true);
      }
      miserCam(sh, dt); miserLight(sh, dt);
      return false;
    }
  };

  /* 給獨立檔案的表演用（hippo_show.js「雲巔鬥法」）。那種「換到另一個地方」的表演還會用到：
   *   S.solo  = 正在別的場景演的那一場：場上其他表演、石化的倒數都停在原地，回來再繼續
   *   S.timeK = 整個遊戲的時間倍率（慢動作）；S.late(dt) = 這一幀的鏡頭定案之後才呼叫（第一人稱的手要貼著鏡頭）
   *   S.wiz   = 接管主角站的位置與看不看得到 { show, x, y, z, yaw }；沒有就照平常 */
  S.tools = { center: center, anchor: anchor, finish: finish, sumUp: sumUp, popK: popK, hudText: hudText, fmtCoin: fmtCoin, camSpring: camSpring, hideOthers: msHide };
  S.solo = null; S.timeK = 1; S.late = null; S.wiz = null;

  S.trigger = function (m, bet, T) {
    var def = SHOWS[m.def.key];
    if (!def || !SG.fx || m.held || m.state !== 0) return false;
    if (def.stage && S.list.some(function (s) { return SHOWS[s.key].stage; })) return false;
    var sh = { m: m, bet: bet, T: T > 0 ? T : drawT(m.def.key), t: 0, key: m.def.key, victims: [], paid: 0, shown: 0, bumpT: -9, data: {} };
    sh.prize = SG.game.holdPrize(Math.round(bet * sh.T));      // 總額現在就定了，演完才公布（settle）
    m.held = true; m.show = sh;
    def.start(sh);
    S.list.push(sh);
    S.stage = true;
    if (SG.overlay) SG.overlay.banner(def.title, m.def.name, m.def.ui);
    sfx.play('show.start');
    return true;
  };

  var grade = [1, 1, 1, 0], camK = 0, camX = 0, camZ = 0, lastOwn = null;
  S.update = function (dt) {
    var G = SG.game, i;
    if (!G) return;
    for (i = S.list.length - 1; i >= 0; i--) {
      var sh = S.list[i];
      if (S.solo && S.solo !== sh) continue;
      sh.t += dt;
      var done = false;
      if (sh.epi) done = SHOWS[sh.key].update(sh, dt);        // 主角已經由表演自己結清、送走了（古龍燃盡）：表演繼續把落幕演完
      else if (!sh.m.active || sh.m.state !== 0) { finish(sh); done = true; }
      else done = SHOWS[sh.key].update(sh, dt);
      if (done) { cleanup(sh); S.list.splice(i, 1); }
    }
    S.stage = S.list.length > 0;
    if (!S.list.some(function (s) { return SHOWS[s.key].stage; }) && G.fieldK < 1) G.fieldK = Math.min(1, G.fieldK + dt * 1.5);
    stepRoots(dt);
    if (SG.dice) SG.dice.update();
    if (SG.wheel) SG.wheel.update(dt);
    if (SG.slots) SG.slots.update(dt);
    if (SG.scaffold) SG.scaffold.update(dt);              // 守財奴的處刑台與撲克牌：表演結束後還要把崩解演完
    if (SG.cards) SG.cards.update(dt);
    if (!S.solo) stepStones(dt);
    stepSums(dt);
    // 調色、鏡頭、閃光：往目前表演的設定靠過去，表演結束後回復
    var top = S.list.length ? S.list[S.list.length - 1] : null, tg = top ? top.grade || SHOWS[top.key].grade : S.field ? S.field.grade : [1, 1, 1, 0], r = Math.min(1, dt * 3.5);
    for (i = 0; i < 4; i++) grade[i] += (tg[i] - grade[i]) * r;
    SG.gfx.mComp.uniforms.uGrade.value.set(grade[0], grade[1], grade[2], grade[3]);
    camK += ((top ? (top.camK !== undefined ? top.camK : SHOWS[top.key].camK) : 0) - camK) * Math.min(1, dt * 2.5);
    if (top) { var fo = top.focus || top.m; camX += (fo.x - camX) * Math.min(1, dt * 2); camZ += (fo.z - camZ) * Math.min(1, dt * 2); }
    cam.fxTarget.set(camX * 0.16 * camK, 0.25 * camK, (camZ + 6) * 0.1 * camK);
    cam.fxPos.set(camX * 0.05 * camK, -0.35 * camK, -1.4 * camK);
    // 電影鏡頭：最後開始的運鏡表演（camShot）掌鏡；沒有就在半秒多內還給平常視角
    var own = cineOwner(), cs = own && own.camShot, CS = cam.shot;
    if (own !== lastOwn && own && lastOwn && own.data.cam && CS) {   // 掌鏡的換人（後開始的那場先結束）：從目前畫面接過去，不硬切
      var oc = own.data.cam; oc.p.copy(CS.pos); oc.q.copy(CS.target); oc.v.set(0, 0, 0); oc.qv.set(0, 0, 0); oc.f = CS.fov; cs.fov = CS.fov;
    }
    if (own && !lastOwn) sfx.play('whoosh.cine'); else if (!own && lastOwn) sfx.play('whoosh.cine', { gain: 0.6, pitch: 0.85 });   // 電影鏡頭接手／交還
    lastOwn = own;
    if (cs && CS) { CS.pos.copy(cs.pos); CS.target.copy(cs.tgt); CS.fov = cs.fov; CS.roll = cs.roll || 0; CS.w = Math.min(1, CS.w + dt * 3); }
    else if (CS && CS.w > 0) CS.w = Math.max(0, CS.w - dt * 1.6);
    G.cinema = !!cs || S.summing();          // 電影鏡頭掌鏡中、總結面板滾分中：玩家暫停施法（game.js）
    if (flashA > 0.001) { flashA *= Math.exp(-dt * 8); SG.gfx.mComp.uniforms.uFlash.value.w = flashA; }
    else if (flashA !== 0) { flashA = 0; SG.gfx.mComp.uniforms.uFlash.value.w = 0; }
  };
})();
