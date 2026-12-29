/* 山丘巨人（民間傳說的山野巨人，原創造型）：身高約 4.2 公尺，駝背、啤酒肚、長手臂、粗前臂，
 * 禿頂、濃眉、蒜頭鼻、戽斗與兩顆外露的下排牙、亂糟糟的鬍子；腰間圍著獸皮、繫著麻繩，斜背一條皮帶，
 * 右手反握一根樹幹當棍棒，拖在身後走。走路很慢、很重；表演時把樹幹提起來，往地上一搗。
 *
 * 造型分四個模型雕（做法同小精靈、幽魂）：
 *   身體  粗格點。駝背是「整條脊椎往前彎」：臀 → 腰（內凹）→ 胸椎（最凸）→ 後頸，一條連續的弧線，
 *         上面看得到一節節脊椎、兩片肩胛、往肩膀斜下去的斜方肌，而不是背上另外疊一顆球。
 *   頭    細格點：五官、鬍子、後腦的亂髮。
 *   雙手  更細的格點：每根手指、指節、指甲；右手的手指是沿著棍棒握把繞一圈算出來的，所以一定握得住。
 *   雙腳  細格點：腳踝骨、跟腱、腳跟、足弓、腳背的筋、五根腳趾（每根兩節）；趾甲是另外拉的曲面。
 *         小腿在兩個模型裡用同一組零件，各自在交界的另一側往內縮，接縫看不出來。
 * 四者共用同一副骨架，最後合併成一個蒙皮網格（一次繪製）。
 *
 * 走路：先決定兩隻腳踩在哪裡（腳跟先著地 → 整個腳掌踩平、釘在原地 → 腳跟抬起、最後腳趾離地），再由髖與踝的位置反解膝蓋。
 *
 * 棍棒是不蒙皮的配件，掛在右手腕骨上；握把的軸線就是右手手指環繞的軸線。
 * 合併材質開啟時（slotmat.js），棍棒換算成身體的靜止座標、整根綁在右手腕骨上，併進身體一次畫完。
 * 每一幀由手腕的位置反解手腕的角度，讓棍頭貼著地面拖行；手舉得夠高時棍棒就自然垂下、離地。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, FBM = SG.SDF.fbm3, sm = SG.smooth;
  var PI = Math.PI, TAU = PI * 2;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function c01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // ---- 向量小工具 ----
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function pr(p, r) { return [p[0], p[1], p[2], r]; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }

  // ---- 骨架（右 = +x）：肩膀往前收、手臂長，手垂下來到大腿中段 ----
  var SH = [0.77, 3.24, 0.10], EL = [0.98, 2.38, 0.06], WR = [1.04, 1.64, 0.24];
  var HC = [0, 3.76, 0.54], HS = 1.08;                               // 頭顱中心：往前探，頭頂只比背的最高點高一些
  var LG = [[0.40, 1.74, 0], [0.45, 0.97, 0.10], [0.48, 0.22, 0]];    // 髖、膝、踝
  /* 五根腳趾，大拇趾在內側：[離腳中線（+ = 外側）, 趾根前後, 朝外的角度, 粗細, 第一節長, 第二節長]。
   * 大拇趾平直；其他四根中間那節拱起來、趾尖往下壓 */
  var TOE = [[-0.128, 0.405, -0.12, 0.082, 0.125, 0.092], [-0.016, 0.428, 0.03, 0.057, 0.105, 0.078], [0.064, 0.408, 0.14, 0.054, 0.095, 0.072],
    [0.134, 0.372, 0.26, 0.052, 0.085, 0.064], [0.192, 0.322, 0.40, 0.051, 0.070, 0.054]];
  function toesOf(s) {
    return TOE.map(function (q, i) {
      var a = s * q[2], d = [Math.sin(a), 0, Math.cos(a)], R = q[3], b0 = [s * (LG[2][0] + q[0]), i ? 0.074 : 0.087, LG[2][2] + q[1]];
      var b1 = add(b0, d, q[4]), b2; b1[1] = i ? 0.09 : 0.086; b2 = add(b1, d, q[5]); b2[1] = R * 0.9 + 0.003;
      return { b0: b0, b1: b1, b2: b2, d: d, a: a, R: R, big: !i, n: ['to' + (i + 1) + (s < 0 ? 'L' : 'R'), 'tt' + (i + 1) + (s < 0 ? 'L' : 'R')] };
    });
  }
  var TOES = { '-1': toesOf(-1), '1': toesOf(1) };
  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('pelvis', 'root', [0, 1.85, 0])
      .bone('spine', 'pelvis', [0, 2.25, -0.02])
      .bone('chest', 'spine', [0, 2.8, 0.0])
      .bone('neck', 'chest', [0, 3.42, 0.2])
      .bone('head', 'neck', [0, 3.62, 0.44]);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.bone('sh' + k, 'chest', [s * SH[0], SH[1], SH[2]])
        .bone('el' + k, 'sh' + k, [s * EL[0], EL[1], EL[2]])
        .bone('ha' + k, 'el' + k, [s * WR[0], WR[1], WR[2]])
        .bone('hip' + k, 'pelvis', [s * LG[0][0], LG[0][1], LG[0][2]])
        .bone('kn' + k, 'hip' + k, [s * LG[1][0], LG[1][1], LG[1][2]])
        .bone('ft' + k, 'kn' + k, [s * LG[2][0], LG[2][1], LG[2][2]]);
      TOES[s].forEach(function (t) { M.bone(t.n[0], 'ft' + k, t.b0).bone(t.n[1], t.n[0], t.b1); });
    });
    return M;
  }

  // ---- 握棍的座標系（靜止姿勢、模型座標） ----
  // GA：握把的軸，由握把末端指向棍頭（往後下方拖在地上）；GO：由握把指向手背；GD：由握把指向指根（手掌的遠端）
  var FA = unit(sub(WR, EL));
  var GA = unit([0.10, -0.66, -0.75]);
  var GO = unit(sub([1, 0, 0], mul(GA, GA[0])));
  var GD = cross(GA, GO);
  var GRIP = add(add(WR, FA, 0.17), GO, -0.085);          // 握點（握把軸線上、拳頭的正中央）
  var RH = 0.064;                                         // 握把半徑
  var TIP = add(sub(GRIP, WR), GA, 1.93);                 // 棍頭的著地點（相對於手腕關節）
  var TIP_H = 0.19;                                       // 棍頭貼地時，著地點離地的高度（= 棍頭的半徑）

  // ---- 材質與膚色 ----
  var SKIN = SG.lin(0x857660), SKIN_DK = SG.lin(0x55493a), DIRT = SG.lin(0x392f25), WARM = SG.lin(0x8a5e4c);
  var HAIR = SG.lin(0x554a3f), GREY = SG.lin(0xa09988);
  function mats(M) {
    return M.mat('skin', { color: SKIN, rough: 0.64, det: 1, amt: 1.0, sheen: 0.12 })
      .mat('lip', { color: SG.lin(0x6a4a42), rough: 0.5, det: 1, amt: 0.6 })
      .mat('hide', { color: SG.lin(0x4c3626), rough: 0.8, det: 2, amt: 1.0 })
      .mat('strap', { color: SG.lin(0x2f231a), rough: 0.7, det: 2, amt: 0.9 })
      .mat('rope', { color: SG.lin(0x7d6947), rough: 0.9, det: 2, amt: 0.8 })
      .mat('hair', { color: HAIR, rough: 0.97, sheen: 0.06 })
      .mat('eye', { color: SG.lin(0xb9b198), rough: 0.16, emis: 0.012 })
      .mat('iris', { color: SG.lin(0x3a240c), rough: 0.12, emis: 0.006 })
      .mat('pupil', { color: SG.lin(0x0b0807), rough: 0.1 })
      .mat('tooth', { color: SG.lin(0xb3a47c), rough: 0.42 })
      .mat('nail', { color: SG.lin(0x6c5d46), rough: 0.42, det: 1, amt: 0.3 });
  }
  var mott = kit.mottle(SKIN, SKIN_DK, 1.6, 2.2, 3);
  /* 膚色：大塊的深淺斑駁 + 細小的斑點；腳、小腿、手、前臂沾著泥垢 */
  function skinCol(x, y, z, out) {
    mott(x, y, z, out);
    var ax = Math.abs(x);
    var g = Math.max(sm(0.9, 0.1, y), ax > 0.9 ? sm(2.15, 1.5, y) * 0.7 : 0);
    g *= 0.5 + 0.5 * (N3(x * 5 + 3, y * 5, z * 5) * 0.5 + 0.5);
    var k = Math.min(1, g * 0.8 + sm(0.22, 0.5, FBM(x * 11 + 7, y * 11, z * 11, 2)) * 0.28);
    out[0] += (DIRT[0] - out[0]) * k; out[1] += (DIRT[1] - out[1]) * k; out[2] += (DIRT[2] - out[2]) * k;
  }
  /* 臉上血色較重的地方（鼻頭、顴骨、耳朵、指節） */
  function warm(a) {
    return function (x, y, z, out) {
      skinCol(x, y, z, out);
      out[0] += (WARM[0] - out[0]) * a; out[1] += (WARM[1] - out[1]) * a; out[2] += (WARM[2] - out[2]) * a;
    };
  }
  /* 毛髮：一縷一縷往下垂（位移）、夾雜灰白（顏色） */
  function strand(x, y, z) { return N3(x * 27 + 1, y * 4, z * 27) * 0.015 + 0.004; }
  function hairCol(x, y, z, out) {
    var n = sm(-0.05, 0.4, FBM(x * 30 + 4, y * 5, z * 30, 2)) * 0.75;
    out[0] = HAIR[0] + (GREY[0] - HAIR[0]) * n; out[1] = HAIR[1] + (GREY[1] - HAIR[1]) * n; out[2] = HAIR[2] + (GREY[2] - HAIR[2]) * n;
  }

  /* 把幾個雕好的模型合併成一個幾何（屬性格式相同、共用骨架） */
  function merge(geos) {
    var names = ['position', 'normal', 'color', 'aM', 'aD', 'skinIndex', 'skinWeight'], nv = 0, ni = 0;
    geos.forEach(function (g) { nv += g.attributes.position.count; ni += g.index.count; });
    var out = new THREE.BufferGeometry();
    names.forEach(function (nm) {
      var isz = geos[0].attributes[nm].itemSize, arr = nm === 'skinIndex' ? new Uint16Array(nv * isz) : new Float32Array(nv * isz), o = 0;
      geos.forEach(function (g) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; });
      out.setAttribute(nm, new THREE.BufferAttribute(arr, isz));
    });
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), base = 0, k = 0;
    geos.forEach(function (g) { var I = g.index.array; for (var i = 0; i < I.length; i++) idx[k++] = I[i] + base; base += g.attributes.position.count; });
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }

  /* 由 o 沿單位向量 d 往前走，回傳碰到距離場表面的點（用來把腰繩、皮帶、脊椎貼在身體表面） */
  /* 長鏈拆成每 n 節一個部件：包圍盒小，算距離場時才不用每次整圈都算 */
  function chunks(M, pts, n, o) { for (var i = 0; i < pts.length - 1; i += n) M.add(P.chain(pts.slice(i, i + n + 1)), o); }

  function hit(T, o, d, maxT) {
    var t = 0;
    for (var i = 0; i < 90 && t < maxT; i++) {
      var v = T.dist(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
      if (v < 0.003) break;
      t += Math.max(v * 0.8, 0.004);
    }
    return add(o, d, t);
  }

  /* 小腿：身體與腳兩個模型用同一組零件。交界在 SEAM 的高度：身體那一份從這裡往下慢慢縮進去，腳那一份從這裡往上慢慢縮進去，
   * 交界處兩個表面重合，所以看不出接縫 */
  var SEAM = 0.47;
  function calf(M, s, fine) {
    var kn = 'kn' + (s < 0 ? 'L' : 'R'), K = [s * LG[1][0], LG[1][1], LG[1][2]], A = [s * LG[2][0], 0.27, -0.015], e = fine ? 1 : 0.86, f = fine ? 0.3 : 0;
    var disp = function (x, y) { return -0.045 * (fine ? sm(SEAM + 0.01, SEAM + 0.13, y) : sm(SEAM - 0.01, SEAM - 0.13, y)); };
    var o = function (k) { return { bone: kn, mat: 'skin', k: k, color: skinCol, disp: disp, soft: 0.05 }; };
    var at = function (t) { return [K[0] + (A[0] - K[0]) * t, K[1] + (A[1] - K[1]) * t, K[2] + (A[2] - K[2]) * t]; }, r = function (t) { return 0.232 + (0.120 - 0.232) * t; };
    M.add(P.cone(at(f), at(e), r(f), r(e)), o(fine ? 0 : 0.1));
    M.add(P.ellipsoid([s * 0.395, 0.70, -0.075], [0.125, 0.23, 0.15], [0.08, 0, s * 0.05]), o(0.08));                         // 小腿肚：內側的頭比較低、比較大
    M.add(P.ellipsoid([s * 0.535, 0.745, -0.065], [0.115, 0.21, 0.14], [0.08, 0, -s * 0.05]), o(0.08));
    M.add(P.cone([s * 0.44, 0.84, 0.215], [s * 0.468, 0.37, 0.045], 0.075, 0.058), o(0.08));                               // 脛骨的稜
    M.add(P.cone([s * 0.48, 0.52, -0.115], [s * 0.48, 0.28, -0.138], 0.055, 0.042), o(0.06));                                // 跟腱
  }

  /* 手臂垂著的時候緊貼著腰、皮帶、獸皮，照這個姿勢雕會連成一片，一舉手就在腋下拉出一片蹼。
   * 所以雕的時候手臂以肩關節為軸往外張開 SPREAD，雕完再由 lower() 轉回身側；骨架、動作、雙手都還是照原本的靜止姿勢 */
  var SPREAD = 0.6;
  function swing(s, a, fn) {                              // fn 收到的座標先繞著 s 側的肩關節轉 a
    var c = Math.cos(s * a), n = Math.sin(s * a), px = s * SH[0], py = SH[1];
    return function (x, y, z, out) { x -= px; y -= py; return fn(px + x * c - y * n, py + x * n + y * c, z, out); };
  }
  function raised(s, prim, o) {
    var b = prim.bb, X = [], Y = [], put = swing(s, SPREAD, function (x, y) { X.push(x); Y.push(y); });
    [b[0], b[3]].forEach(function (x) { put(x, b[1], 0); put(x, b[4], 0); });
    if (o.disp) o.disp = swing(s, -SPREAD, o.disp);
    o.color = swing(s, -SPREAD, o.color);
    return { d: swing(s, -SPREAD, prim.d), bb: [Math.min.apply(null, X), Math.min.apply(null, Y), b[2], Math.max.apply(null, X), Math.max.apply(null, Y), b[5]] };
  }
  function lower(M) {
    var A = M.geometry.attributes, P3 = A.position.array, N = A.normal.array, I = A.skinIndex.array, W = A.skinWeight.array;
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', sh = M.boneIdx['sh' + k], el = M.boneIdx['el' + k], px = s * SH[0], py = SH[1];
      for (var v = 0; v < A.position.count; v++) {
        var w = 0, i = v * 3, q;
        for (q = v * 4; q < v * 4 + 4; q++) if (I[q] === sh || I[q] === el) w += W[q];
        if (!w) continue;
        var c = Math.cos(s * SPREAD * w), n = -Math.sin(s * SPREAD * w), x = P3[i] - px, y = P3[i + 1] - py;
        P3[i] = px + x * c - y * n; P3[i + 1] = py + x * n + y * c;
        x = N[i]; y = N[i + 1]; N[i] = x * c - y * n; N[i + 1] = x * n + y * c;
      }
    });
    M.geometry.computeBoundingSphere();
  }

  /* ==================================================================== 身體 */
  function buildBody() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.036, soft: 0.06, matSoft: 0.02, aoScale: 0.3, dispMax: 0.05 })));
    var T = new SG.SDF.Model({});                         // 只放軀幹：拿來投影貼身的東西
    var muscle = kit.bumpy(2.4, 0.02, 5);
    var sk = function (bone, k, extra) { return opt({ bone: bone, mat: 'skin', k: k || 0, color: skinCol }, extra); };
    var torso = function (prim, o) { M.add(prim, o); T.add(prim, { k: o.k, sub: o.sub }); };
    var i;

    // ---- 腹部：肚子往前挺、垂過腰繩；腰背比胸椎收進去（脊椎的 S 形） ----
    torso(P.ellipsoid([0, 2.30, 0.14], [0.66, 0.60, 0.58]), sk('spine', 0, { disp: muscle }));
    torso(P.ellipsoid([0, 2.22, 0.34], [0.58, 0.50, 0.50]), sk('spine', 0.2));
    torso(P.ellipsoid([0, 2.00, 0.40], [0.50, 0.30, 0.38]), sk('spine', 0.14));                  // 肚腩
    torso(P.ellipsoid([0, 2.28, -0.18], [0.52, 0.50, 0.26]), sk('spine', 0.2));                 // 腰背
    torso(P.sphere([0, 2.14, 0.865], 0.05), { bone: 'spine', mat: 'skin', sub: true, k: 0.06, color: skinCol });   // 肚臍
    // ---- 骨盆與臀 ----
    torso(P.ellipsoid([0, 1.86, -0.04], [0.64, 0.36, 0.48]), sk('pelvis', 0.2));
    [-1, 1].forEach(function (s) {
      torso(P.ellipsoid([s * 0.50, 2.12, -0.04], [0.26, 0.30, 0.38]), sk('spine', 0.18));         // 側腰的贅肉
      torso(P.ellipsoid([s * 0.30, 1.74, -0.30], [0.33, 0.34, 0.28]), sk('pelvis', 0.15));        // 臀
    });
    // ---- 胸廓：整個往前傾；上背是一片寬而彎的板（胸椎後凸），往上收到後頸 ----
    torso(P.ellipsoid([0, 2.92, 0.06], [0.72, 0.60, 0.54], [0.25, 0, 0]), sk('chest', 0.2, { disp: muscle }));
    torso(P.ellipsoid([0, 3.05, -0.28], [0.70, 0.52, 0.30], [0.45, 0, 0]), sk('chest', 0.2));
    torso(P.ellipsoid([0, 3.40, -0.20], [0.52, 0.26, 0.30], [0.9, 0, 0]), sk('chest', 0.2));
    [-1, 1].forEach(function (s) {
      torso(P.cone([s * 0.18, 3.48, -0.06], [s * 0.68, 3.37, 0.0], 0.20, 0.15), sk('chest', 0.16));                          // 斜方肌：後頸 → 肩峰
      torso(P.ellipsoid([s * 0.40, 3.08, -0.42], [0.24, 0.30, 0.11], [0.45, -s * 0.35, s * 0.2]), sk('chest', 0.07));        // 肩胛骨
      torso(P.ellipsoid([s * 0.38, 2.95, 0.42], [0.36, 0.21, 0.15], [0.1, s * 0.3, s * 0.22]), sk('chest', 0.18));                   // 下垂的胸
      torso(P.cone([s * 0.10, 3.34, 0.46], [s * 0.66, 3.37, 0.22], 0.05, 0.05), sk('chest', 0.1));                           // 鎖骨
    });
    // ---- 脊椎：腰部是一道溝，胸椎一節一節凸出來，沿著背的弧線排到後頸 ----
    var PV = [0, 2.95, -0.05], vz, furrow = [];
    for (i = 0; i < 5; i++) {
      vz = hit(T, [0, 1.98 + i * 0.15, -1.5], [0, 0, 1], 1.5);
      furrow.push([0, vz[1], vz[2] - 0.025, 0.055]);
    }
    torso(P.chain(furrow), { bone: 'spine', mat: 'skin', sub: true, k: 0.1, color: skinCol });
    for (i = 0; i < 9; i++) {
      var th = -0.2 + i * 0.175, dv = [0, Math.sin(th), -Math.cos(th)];
      vz = hit(T, add(PV, dv, 1.6), mul(dv, -1), 1.6);
      M.add(P.sphere(add(vz, dv, -0.024), 0.054 - i * 0.001), sk('chest', 0.045));
    }

    // ---- 手臂：三角肌蓋在肩頭、二頭肌與三頭肌、更粗的前臂；前臂末端藏進腕帶（腕帶與手在細格點模型裡） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', sh = 'sh' + k, el = 'el' + k;
      var W = [s * WR[0], WR[1], WR[2]], E = [s * EL[0], EL[1], EL[2]], f = unit(sub(W, E));
      var arm = function (prim, o) { M.add(raised(s, prim, o), o); };
      var tuck = function (x, y, z) { return -0.045 * sm(-0.34, -0.20, (x - W[0]) * f[0] + (y - W[1]) * f[1] + (z - W[2]) * f[2]); };      // 伸進腕帶以後收細，減面後才不會戳出來
      arm(P.ellipsoid([s * 0.845, 3.20, 0.08], [0.26, 0.32, 0.28], [0, 0, s * 0.3]), sk(sh, 0.12, { disp: muscle }));       // 三角肌
      arm(P.cone([s * 0.83, 3.12, 0.08], [s * 0.98, 2.40, 0.06], 0.22, 0.18), sk(sh, 0.12, { disp: muscle }));
      arm(P.ellipsoid([s * 0.92, 2.80, 0.19], [0.15, 0.27, 0.15], [0.1, 0, s * 0.2]), sk(sh, 0.09));                       // 二頭肌
      arm(P.ellipsoid([s * 0.94, 2.86, -0.08], [0.14, 0.28, 0.14], [0, 0, s * 0.2]), sk(sh, 0.1));                        // 三頭肌
      arm(P.sphere([s * 0.99, 2.38, -0.10], 0.10), sk(el, 0.08));                                                          // 肘尖
      arm(P.cone(E, add(W, f, -0.12), 0.19, 0.14), sk(el, 0.1, { disp: function (x, y, z) { return muscle(x, y, z) + tuck(x, y, z); } }));
      arm(P.ellipsoid([s * 1.02, 2.14, 0.16], [0.15, 0.26, 0.16], [0.24, 0, s * 0.08]), sk(el, 0.09, { disp: tuck }));                     // 前臂肌
    });

    // ---- 腿：短而粗，膝蓋略彎。小腿下半與腳在細格點的模型裡 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.add(P.cone([s * 0.40, 1.78, 0.0], [s * 0.45, 0.98, 0.10], 0.36, 0.235), sk('hip' + k, 0.18, { disp: muscle }));
      M.add(P.ellipsoid([s * 0.36, 1.17, 0.21], [0.12, 0.17, 0.11], [0.1, 0, s * 0.15]), sk('hip' + k, 0.09));              // 膝蓋上方內、外兩塊股肌
      M.add(P.ellipsoid([s * 0.54, 1.22, 0.19], [0.11, 0.18, 0.11], [0.1, 0, -s * 0.1]), sk('hip' + k, 0.09));
      calf(M, s, false);
      M.add(P.ellipsoid([s * 0.45, 0.985, 0.285], [0.105, 0.12, 0.075]), sk('kn' + k, 0.05));                               // 膝蓋骨
      M.add(P.cone([s * 0.45, 0.88, 0.27], [s * 0.455, 0.78, 0.235], 0.055, 0.05), sk('kn' + k, 0.06));                     // 膝蓋骨下面的韌帶
    });

    // ---- 獸皮圍腰：一圈皮 + 前後左右四片下擺 ----
    var drape = kit.bumpy(5, 0.025, 8);
    var hide = function (k) { return { bone: 'pelvis', mat: 'hide', k: k, disp: drape }; };
    torso(P.ellipsoid([0, 1.80, 0.03], [0.82, 0.30, 0.70]), hide(0.06));
    M.add(P.box([0, 1.38, 0.60], [0.32, 0.42, 0.048], 0.04, [0.10, 0, 0]), hide(0.06));          // 前片
    M.add(P.box([0, 1.38, -0.52], [0.40, 0.44, 0.048], 0.04, [-0.10, 0, 0]), hide(0.06));        // 後片
    [-1, 1].forEach(function (s) {
      M.add(P.box([s * 0.80, 1.44, 0.02], [0.048, 0.34, 0.30], 0.04, [0, 0, s * 0.10]), hide(0.06));
    });
    // ---- 麻繩：貼著腰一圈，前面壓在肚腩底下、後面較高；左前方打結，垂下兩段繩頭 ----
    var twist = kit.bumpy(30, 0.01, 1), belt = [], NB = 22, knot = null;
    for (i = 0; i <= NB; i++) {
      var a = i / NB * TAU, bx = Math.sin(a), bz = Math.cos(a), by = 1.985 - 0.065 * bz;
      var bp = hit(T, [bx * 1.7, by, 0.12 + bz * 1.7], [-bx, 0, -bz], 1.7);
      belt.push([bp[0] + bx * 0.012, by, bp[2] + bz * 0.012, 0.05]);
      if (i === NB - 2) knot = belt[i];
    }
    chunks(M, belt, 5, { bone: 'pelvis', mat: 'rope', k: 0.012, disp: twist });
    M.add(P.sphere([knot[0], knot[1], knot[2] + 0.03], 0.085), { bone: 'pelvis', mat: 'rope', k: 0.02, disp: twist });
    M.add(P.chain([pr(knot, 0.05), [knot[0] - 0.03, knot[1] - 0.2, knot[2] + 0.05, 0.047], [knot[0] - 0.02, knot[1] - 0.4, knot[2] + 0.02, 0.045]]), { bone: 'pelvis', mat: 'rope', k: 0.01, disp: twist });
    M.add(P.chain([pr(knot, 0.05), [knot[0] + 0.07, knot[1] - 0.15, knot[2] + 0.05, 0.047], [knot[0] + 0.09, knot[1] - 0.27, knot[2] + 0.03, 0.045]]), { bone: 'pelvis', mat: 'rope', k: 0.01, disp: twist });
    // ---- 斜背的皮帶：右肩 → 左腰，貼著身體繞一圈（兩條並排成一條扁帶）；上半段跟胸、下半段跟腰 ----
    var SC = [-0.05, 2.86, 0.04], su = unit([-0.74, -0.67, 0]), sw = [0, 0, 1], sn = cross(su, sw), NS = 22;
    var worn = kit.bumpy(14, 0.008, 4);
    [[-0.062, 0.056], [0.062, 0.056], [0, 0.044]].forEach(function (e) {              // 中間那條細芯：補住兩條之間的縫，舉手時肩後才不會透光
      var off = e[0], pts = [], j;
      for (j = 0; j <= NS; j++) {
        var q = Math.PI + j / NS * TAU, dir = add(mul(su, Math.cos(q)), sw, Math.sin(q));
        var p = hit(T, add(add(SC, sn, off), dir, 2.2), mul(dir, -1), 2.2);
        pts.push(pr(add(p, dir, 0.008), e[1]));
      }
      var run = [pts[0]], cur = pts[0][1] > 2.62;
      for (j = 1; j <= NS; j++) {
        run.push(pts[j]);
        var up = pts[j][1] > 2.62;
        if (up !== cur || j === NS) {
          chunks(M, run, 5, { bone: cur ? 'chest' : 'spine', mat: 'strap', k: 0.03, disp: worn });
          run = [pts[j]]; cur = up;
        }
      }
    });
    M.build();
    lower(M);
    return M;
  }

  /* ==================================================================== 頭 */
  function buildHead() {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.0205, soft: 0.035, matSoft: 0.007, aoScale: 0.11, dispMax: 0.03 })));
    var h = function (x, y, z) { return [x, HC[1] + y, HC[2] + z]; };
    var lumpy = function (x, y, z) { return N3(x * 9 + 2, y * 9, z * 9) * 0.006; };
    var o = function (k, extra) { return opt({ bone: 'head', mat: 'skin', k: k || 0, color: skinCol }, extra); };
    var hr = function (k, extra) { return opt({ bone: 'head', mat: 'hair', k: k, color: hairCol, disp: strand }, extra); };
    var flush = warm(0.4);
    var brow = function (x, y, z) { return N3(x * 34, y * 34, z * 16) * 0.008; };

    // 脖子：短而粗，由兩片斜方肌之間往前上方伸出去
    H.add(P.cone([0, 3.36, 0.12], [0, 3.68, 0.44], 0.32, 0.29), { bone: 'neck', mat: 'skin', color: skinCol });
    // 顱骨與臉
    H.add(P.ellipsoid(h(0, 0.10, -0.04), [0.335, 0.33, 0.385]), o(0.1, { disp: lumpy }));
    H.add(P.ellipsoid(h(0, -0.10, 0.14), [0.285, 0.30, 0.26]), o(0.12));
    H.add(P.ellipsoid(h(0, -0.44, 0.10), [0.25, 0.15, 0.24]), o(0.1));                                      // 下巴底下的肉
    H.add(P.ellipsoid(h(0, -0.37, 0.17), [0.27, 0.14, 0.27]), o(0.1));                                      // 下顎：寬而厚
    H.add(P.ellipsoid(h(0, -0.43, 0.36), [0.15, 0.10, 0.11]), o(0.08));                                     // 戽斗
    H.add(P.ellipsoid(h(0, -0.265, 0.37), [0.19, 0.075, 0.12]), o(0.07));                                   // 人中與上唇
    H.add(P.sphere(h(0, 0.07, 0.37), 0.085), o(0.06));                                                      // 眉間
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid(h(s * 0.135, 0.085, 0.335), [0.165, 0.07, 0.10], [0.15, 0, -s * 0.12]), o(0.05));   // 眉骨：又厚又突出
      H.add(P.ellipsoid(h(s * 0.225, -0.085, 0.27), [0.11, 0.085, 0.12]), o(0.08, { color: flush }));       // 顴骨
      H.add(P.ellipsoid(h(s * 0.20, -0.27, 0.17), [0.14, 0.16, 0.16]), o(0.1));                             // 垂下來的腮
    });
    // 眼睛：深陷在眉骨底下，眼皮半垂
    [-1, 1].forEach(function (s) {
      H.add(P.sphere(h(s * 0.14, -0.015, 0.385), 0.088), { bone: 'head', mat: 'skin', sub: true, k: 0.05, color: skinCol });
      H.add(P.sphere(h(s * 0.14, -0.02, 0.342), 0.062), { bone: 'head', mat: 'eye' });
      H.add(P.sphere(h(s * 0.136, -0.026, 0.374), 0.038), { bone: 'head', mat: 'iris', k: 0.003 });
      H.add(P.sphere(h(s * 0.136, -0.026, 0.397), 0.018), { bone: 'head', mat: 'pupil', k: 0.002 });
      H.add(P.ellipsoid(h(s * 0.14, 0.05, 0.35), [0.085, 0.042, 0.06], [0.35, 0, 0]), o(0.02));    // 上眼皮
      H.add(P.ellipsoid(h(s * 0.14, -0.094, 0.345), [0.08, 0.035, 0.05]), o(0.03));                  // 眼袋
    });
    // 蒜頭鼻
    H.add(P.cone(h(0, 0.02, 0.40), h(0, -0.13, 0.50), 0.06, 0.09), o(0.06, { color: flush }));
    H.add(P.sphere(h(0, -0.155, 0.515), 0.105), o(0.05, { color: warm(0.55) }));
    [-1, 1].forEach(function (s) {
      H.add(P.sphere(h(s * 0.095, -0.175, 0.455), 0.07), o(0.04, { color: flush }));
      H.add(P.sphere(h(s * 0.05, -0.238, 0.488), 0.032), { bone: 'head', mat: 'pupil', sub: true, k: 0.02 });       // 鼻孔
    });
    // 嘴：下唇比上唇突出，兩顆下排牙露在外面
    H.add(P.ellipsoid(h(0, -0.325, 0.47), [0.17, 0.022, 0.09]), { bone: 'head', mat: 'lip', sub: true, k: 0.015 });
    H.add(P.ellipsoid(h(0, -0.36, 0.445), [0.15, 0.042, 0.06]), { bone: 'head', mat: 'lip', k: 0.03 });
    [-1, 1].forEach(function (s) {
      H.add(P.cone(h(s * 0.105, -0.36, 0.47), h(s * 0.115, -0.272, 0.497), 0.03, 0.015), { bone: 'head', mat: 'tooth', k: 0.004 });
    });
    // 耳朵：大、往外張
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid(h(s * 0.335, 0.0, -0.02), [0.045, 0.14, 0.10], [0, s * 0.45, s * 0.1]), o(0.04, { color: flush }));
      H.add(P.ellipsoid(h(s * 0.375, 0.0, 0.0), [0.03, 0.085, 0.055], [0, s * 0.45, s * 0.1]), { bone: 'head', mat: 'skin', sub: true, k: 0.02, color: flush });
    });
    // 眉毛、八字鬍、鬢角、一把亂鬍子（末端參差不齊）
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid(h(s * 0.158, 0.116, 0.408), [0.125, 0.036, 0.042], [0.2, 0, -s * 0.2]), hr(0.015, { disp: brow }));
      H.add(P.ellipsoid(h(s * 0.105, -0.29, 0.47), [0.115, 0.046, 0.06], [0, 0, -s * 0.38]), hr(0.03));
      H.add(P.ellipsoid(h(s * 0.26, -0.31, 0.10), [0.09, 0.2, 0.15]), hr(0.05));
      H.add(P.cone(h(s * 0.16, -0.55, 0.30), h(s * 0.19, -0.78, 0.33), 0.10, 0.022), hr(0.05));
      H.add(P.cone(h(s * 0.07, -0.60, 0.36), h(s * 0.09, -0.86, 0.40), 0.09, 0.02), hr(0.05));
    });
    H.add(P.ellipsoid(h(0, -0.52, 0.30), [0.26, 0.22, 0.17]), hr(0.06));
    H.add(P.cone(h(0, -0.58, 0.32), h(-0.02, -0.94, 0.37), 0.10, 0.02), hr(0.05));
    // 禿頂；後腦與耳後一圈亂髮，垂到後頸
    H.add(P.ellipsoid(h(0, 0.0, -0.34), [0.33, 0.20, 0.14]), hr(0.05));
    H.add(P.ellipsoid(h(0, -0.17, -0.36), [0.29, 0.17, 0.13]), hr(0.06));
    H.add(P.ellipsoid(h(0, -0.30, -0.42), [0.23, 0.13, 0.11]), hr(0.06));
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid(h(s * 0.29, -0.03, -0.20), [0.085, 0.16, 0.18]), hr(0.05));
    });
    H.build();
    var pa = H.geometry.attributes.position.array;
    for (var i = 0; i < pa.length; i += 3) { pa[i] *= HS; pa[i + 1] = HC[1] + (pa[i + 1] - HC[1]) * HS; pa[i + 2] = HC[2] + (pa[i + 2] - HC[2]) * HS; }
    H.geometry.computeBoundingSphere();
    return H;
  }

  /* ==================================================================== 雙手 */
  var RF = [0.046, 0.048, 0.046, 0.040];                   // 食指 → 小指的粗細
  /* 腕帶：纏在手腕上的幾圈獸皮（跟著前臂），蓋住身體與手兩個模型的交界；末端是以腕關節為中心的球面，手腕怎麼轉都不會露餡 */
  function wrap(H, s) {
    var k = s < 0 ? 'L' : 'R', W = [s * WR[0], WR[1], WR[2]], f = unit(sub(W, [s * EL[0], EL[1], EL[2]]));
    var bands = function (x, y, z) {
      var t = (x - W[0]) * f[0] + (y - W[1]) * f[1] + (z - W[2]) * f[2], u = Math.abs(((t * 11 + 100) % 1) - 0.5) * 2;
      return (sm(0.05, 0.55, u) - 0.5) * 0.013 + N3(x * 20, y * 20, z * 20) * 0.004;
    };
    H.add(P.cone(add(W, f, -0.25), add(W, f, -0.005), 0.172, 0.158), { bone: 'el' + k, mat: 'hide', disp: bands });
    H.add(P.sphere(add(add(W, f, -0.12), [s * 0.16, 0, 0.04]), 0.04), { bone: 'el' + k, mat: 'hide', k: 0.025 });       // 綁帶的結
  }
  /* 一根手指：一串圓錐 + 三個指節 + 指甲。pts = 4 個以上的點（指根在前），back = 指尖處指向指背的方向 */
  function finger(H, bone, pts, rf, back, tipDir) {
    var o = { bone: bone, mat: 'skin', color: skinCol }, n = pts.length, tip = pts[n - 1];
    H.add(P.chain(pts), opt(o, { k: 0.012 }));
    H.add(P.sphere(pts[0], rf * 1.28), opt(o, { k: 0.016, color: warm(0.25) }));
    H.add(P.sphere(pts[Math.round((n - 1) * 0.4)], rf * 1.08), opt(o, { k: 0.012 }));
    H.add(P.sphere(pts[Math.round((n - 1) * 0.75)], rf * 0.96), opt(o, { k: 0.01 }));
    H.add(P.sphere(add(add(tip, back, rf * 0.42), tipDir, -rf * 0.25), rf * 0.6), { bone: bone, mat: 'nail', k: 0.004 });
  }
  /* 右手：握住棍棒。以握把為軸，角度由手背（0°）往指根（+）量：指根在 46°，手指繞過握把到 250° 左右，拇指由另一側繞回來扣住 */
  function buildFist() {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.018, soft: 0.02, matSoft: 0.005, aoScale: 0.06, dispMax: 0.02 })));
    var o = function (k) { return { bone: 'haR', mat: 'skin', k: k, color: skinCol }; };
    var gp = function (pa, po, pd) { return [GRIP[0] + GA[0] * pa + GO[0] * po + GD[0] * pd, GRIP[1] + GA[1] * pa + GO[1] * po + GD[1] * pd, GRIP[2] + GA[2] * pa + GO[2] * po + GD[2] * pd]; };
    var ang = function (pa, R, deg) { var t = deg * Math.PI / 180; return gp(pa, R * Math.cos(t), R * Math.sin(t)); };
    var tan = function (deg) { var t = deg * Math.PI / 180; return add(mul(GO, -Math.sin(t)), GD, Math.cos(t)); };   // 繞行方向
    var rad = function (deg) { var t = deg * Math.PI / 180; return add(mul(GO, Math.cos(t)), GD, Math.sin(t)); };    // 由握把往外
    wrap(H, 1);
    H.add(P.cone(add(WR, FA, -0.10), add(WR, FA, 0.07), 0.125, 0.118), o(0.03));                           // 手腕
    H.add(P.cone(gp(-0.13, 0.07, -0.15), gp(-0.21, 0.09, -0.07), 0.07, 0.062), o(0.04));                   // 拇指根的肉
    H.add(P.cone(gp(-0.01, 0.065, -0.14), gp(0.13, 0.085, -0.02), 0.062, 0.055), o(0.04));                 // 小指側的掌緣
    var PA = [-0.135, -0.045, 0.045, 0.128], END = [250, 258, 252, 240], A = [46, 90, 135, 180, 222], RR = [1.08, 1.0, 1.0, 0.95, 0.9, 0.78];
    for (var i = 0; i < 4; i++) {
      var rf = RF[i], R1 = RH + rf * 0.85, pa = PA[i], pts = [];
      for (var j = 0; j < 6; j++) pts.push(pr(ang(pa, j ? R1 : R1 + 0.03, j < 5 ? A[j] : END[i]), rf * RR[j]));
      H.add(P.cone(add(add(WR, FA, 0.03), GA, (i - 1.5) * 0.045), pts[0], 0.06, 0.05), o(0.024));          // 掌骨：手腕 → 指根
      finger(H, 'haR', pts, rf, rad(END[i]), tan(END[i]));
    }
    var TP = [[-0.212, RH + 0.058, -32, 0.056], [-0.205, RH + 0.045, -78, 0.05], [-0.19, RH + 0.04, -124, 0.046], [-0.172, RH + 0.036, -166, 0.04]];
    var tp = TP.map(function (t) { return pr(ang(t[0], t[1], t[2]), t[3]); });
    H.add(P.chain(tp), o(0.015));
    H.add(P.sphere(tp[1], 0.055), o(0.012));
    H.add(P.sphere(add(add(tp[3], rad(-166), 0.02), tan(-166), 0.012), 0.026), { bone: 'haR', mat: 'nail', k: 0.004 });
    H.build();
    return H;
  }
  /* 左手：自然垂著，手指微彎（越靠小指彎得越多），掌心朝大腿 */
  function buildHand() {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.018, soft: 0.02, matSoft: 0.005, aoScale: 0.06, dispMax: 0.02 })));
    var W = [-WR[0], WR[1], WR[2]], f = unit(sub(W, [-EL[0], EL[1], EL[2]]));
    var n = [1, 0, -0.3]; n = unit(sub(n, mul(f, dot(n, f))));        // 掌心的方向
    var t = cross(f, n);                                               // 拇指那一側（朝前）
    var o = function (k) { return { bone: 'haL', mat: 'skin', k: k, color: skinCol }; };
    var hp = function (af, at, an) { return [W[0] + f[0] * af + t[0] * at + n[0] * an, W[1] + f[1] * af + t[1] * at + n[1] * an, W[2] + f[2] * af + t[2] * at + n[2] * an]; };
    var dirA = function (a) { return add(mul(f, Math.cos(a)), n, Math.sin(a)); };
    wrap(H, -1);
    H.add(P.cone(add(W, f, -0.10), add(W, f, 0.08), 0.125, 0.115), o(0.03));                              // 手腕
    H.add(P.cone(hp(0.10, 0.0, 0.035), hp(0.24, -0.01, 0.03), 0.085, 0.075), o(0.04));                    // 掌心
    H.add(P.sphere(hp(0.11, 0.07, 0.045), 0.075), o(0.04));                                               // 拇指根的肉
    var LEN = [0.95, 1.0, 0.95, 0.8];
    for (var i = 0; i < 4; i++) {
      var rf = RF[i], at = 0.125 - i * 0.082, mcp = hp(0.29 - Math.abs(i - 1.2) * 0.012, at, -0.01);
      H.add(P.cone(hp(0.04, at * 0.45, 0.0), mcp, 0.064, 0.054), o(0.04));                                // 掌骨
      var L = [0.155 * LEN[i], 0.11 * LEN[i], 0.085 * LEN[i]], C = [0.42 + i * 0.1, 0.62 + i * 0.1, 0.45], a = 0, p = mcp, pts = [pr(mcp, rf * 1.05)];
      for (var j = 0; j < 3; j++) { a += C[j]; p = add(p, dirA(a), L[j]); pts.push(pr(p, rf * [0.98, 0.9, 0.78][j])); }
      finger(H, 'haL', pts, rf, dirA(a - Math.PI / 2), dirA(a));
    }
    var tb = [pr(hp(0.05, 0.075, 0.03), 0.066), pr(hp(0.15, 0.15, 0.06), 0.056), pr(hp(0.25, 0.175, 0.085), 0.048), pr(hp(0.33, 0.165, 0.10), 0.04)];
    H.add(P.chain(tb), o(0.015));
    H.add(P.sphere(tb[1], 0.06), o(0.012));
    H.add(P.sphere(add(tb[3], t, 0.02), 0.026), { bone: 'haL', mat: 'nail', k: 0.004 });
    H.build();
    return H;
  }

  /* ==================================================================== 雙腳 */
  var NAIL0 = SG.lin(0x65543c), NAIL1 = SG.lin(0x7f6e4e), NAIL_D = SG.lin(0x33291e);
  /* 趾甲：厚厚一片，貼著趾尖的表面長（Z = 只有這根趾頭的距離場，拿來量表面在哪），根部與兩側埋進肉裡，前緣不再往下貼、直接伸出去 */
  function toenail(F, Z, t) {
    var e = unit(sub(t.b2, t.b1)), w = [t.d[2], 0, -t.d[0]], n = cross(e, w), R = t.R, NV = 9, NX = 8, i, j;
    var W = R * (t.big ? 0.78 : 0.74), Z0 = -R * (t.big ? 0.60 : 0.50), LN = R * (t.big ? 1.62 : 1.48), G = [], seed = t.b0[0] * 37 + R * 91;
    for (j = 0; j <= NV; j++) for (i = 0; i <= NX; i++) {
      var k = j / NV, x = i / NX * 2 - 1, z = Z0 + LN * k, sx = W * (0.88 + 0.12 * k) * (1 - 0.12 * k * k * k) * x, zz = z - R * 0.16 * x * x * (1 - k) * -1 - R * 0.16 * x * x * k;     // 根部是圓的、前緣也是圓的
      var o = add(add(add(t.b2, e, zz), w, sx), n, R * 1.6), h = R * 1.6 - dot(sub(o, hit(Z, o, mul(n, -1), R * 2.4)), n);
      G.push([sx, zz, h + 0.013 * sm(0, 0.16, k) - 0.009 * sm(0.10, 0, k) - 0.012 * Math.pow(Math.abs(x), 8)]);
    }
    for (i = 0; i <= NX; i++) for (j = 1; j <= NV; j++) {                         // 往前最多彎這麼多；左右也是
      var g = G[j * (NX + 1) + i]; g[2] = Math.max(g[2], G[(j - 1) * (NX + 1) + i][2] - LN / NV * (0.25 + 0.75 * j / NV));
    }
    for (j = 0; j <= NV; j++) for (i = 0; i <= NX; i++) { var xx = i / NX * 2 - 1, c0 = G[j * (NX + 1) + NX / 2][2]; g = G[j * (NX + 1) + i]; g[2] = Math.max(g[2], c0 - R * 0.62 * xx * xx); }
    var col = [0, 0, 0], NU = NX * 2;
    F.sheet(NU, NV + 1, function (u, v, out) {
      var a = Math.round(u * NU), up = a <= NX, ix = up ? NX - a : a - NX, q = Math.round(v * (NV + 1)), cap = q > NV, kk = Math.min(q, NV) / NV, c = G[Math.min(q, NV) * (NX + 1) + ix], X = ix / NX * 2 - 1;      // 上面一趟、下面一趟，圍成一圈
      var th = 0.008 + 0.009 * kk, ed = Math.abs(X) === 1 ? 0.5 : cap ? (up ? 0.3 : 0.7) : up ? 0 : 1, y = c[2] - th * ed + (up && !cap ? 0.0012 * N3(X * 5 + seed, 1, seed) : 0), rag = kk === 1 ? 0.006 * N3(X * 2.6 + seed, seed, 3) - (cap ? 0.001 : 0) : 0;
      out.p = add(add(add(t.b2, e, c[1] + rag), w, c[0]), n, y);
      out.mat = 'nail'; out.bones = [[t.n[1], 1]]; out.ao = 0.6 + 0.4 * sm(0.1, 0.4, kk);
      var gr = Math.max(sm(0.30, 0.10, kk), 0.85 * sm(0.62, 1, Math.abs(X)), cap ? 0.8 : up ? 0 : 0.9), mm = c01(kk * 1.1 + 0.3 * N3(X * 4 + seed, kk * 3, 7));
      for (var ch = 0; ch < 3; ch++) { col[ch] = NAIL0[ch] + (NAIL1[ch] - NAIL0[ch]) * mm; col[ch] += (NAIL_D[ch] - col[ch]) * gr * 0.85; }
      out.color = col;
    }, { oneSided: true });
  }
  function buildFeet() {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.02, soft: 0.022, matSoft: 0.006, aoScale: 0.075, dispMax: 0.012 })));
    var lump = kit.bumpy(9, 0.004, 11);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', kn = 'kn' + k, ft = 'ft' + k;
      var X = function (x, y, z) { return [s * (LG[2][0] + x), y, LG[2][2] + z]; };
      var o = function (bone, kk, more) { return opt({ bone: bone, mat: 'skin', k: kk, color: skinCol, disp: lump }, more || {}); };
      calf(F, s, true);
      // 腳踝：前面圓、後面是跟腱，兩側的踝骨內高外低
      F.add(P.sphere(X(0, 0.225, 0.0), 0.120), o(ft, 0.07, { soft: 0.05 }));
      F.add(P.cone(X(0, 0.27, -0.135), X(0, 0.14, -0.165), 0.042, 0.07), o(ft, 0.05, { soft: 0.045 }));
      // 腳跟、腳背、腳掌外緣、前掌
      F.add(P.ellipsoid(X(0, 0.108, -0.115), [0.128, 0.105, 0.135]), o(ft, 0.06, { color: warm(0.18) }));
      F.add(P.cone(X(0, 0.215, 0.05), X(-0.01, 0.120, 0.29), 0.115, 0.082), o(ft, 0.09, { soft: 0.04 }));
      F.add(P.ellipsoid(X(0.03, 0.085, 0.16), [0.165, 0.082, 0.25]), o(ft, 0.06));
      F.add(P.cone(X(0.095, 0.070, -0.06), X(0.165, 0.064, 0.26), 0.068, 0.062), o(ft, 0.05));
      F.add(P.ellipsoid(X(0.025, 0.080, 0.315), [0.205, 0.077, 0.115], [0, -s * 0.22, 0]), o(ft, 0.05));
      F.add(P.sphere(X(-0.137, 0.092, 0.352), 0.089), o(ft, 0.04, { color: warm(0.22) }));                             // 大拇趾根的關節
      F.add(P.sphere(X(0.196, 0.068, 0.275), 0.065), o(ft, 0.04, { color: warm(0.22) }));                              // 小趾根的關節
      F.add(P.ellipsoid(X(-0.215, 0.0, 0.10), [0.115, 0.075, 0.145]), o(ft, 0.05, { sub: true }));                     // 足弓：內側懸空
      F.add(P.sphere(X(-0.112, 0.268, 0.012), 0.046), o(kn, 0.032, { color: warm(0.2), soft: 0.035 }));                // 內踝
      F.add(P.sphere(X(0.117, 0.232, -0.018), 0.046), o(kn, 0.032, { color: warm(0.2), soft: 0.035 }));                // 外踝
      [-1, 1].forEach(function (q) { F.add(P.ellipsoid(X(q * 0.125, 0.275, -0.085), [0.036, 0.075, 0.03]), o(kn, 0.05, { sub: true, soft: 0.045 })); });   // 踝骨與跟腱之間的凹溝
      TOES[s].forEach(function (t, i) {
        var R = t.R, x0 = TOE[i][0], z0 = TOE[i][1], a = t.n[0], b = t.n[1];
        F.add(P.cone(X(x0 * 0.72, 0.090, z0 - 0.15), add(t.b0, [0, 0.004, 0]), 0.055, R * 0.96), o(ft, 0.03));                                    // 蹠骨
        F.add(P.cone(X(x0 * 0.34 - 0.01, 0.288, 0.105), [t.b0[0] - t.d[0] * 0.03, t.b0[1] + R * 0.72, t.b0[2] - 0.03], 0.018, i ? 0.019 : 0.026), o(ft, 0.026));   // 腳背上的筋
        F.add(P.cone(t.b0, t.b1, R, R * 0.93), o(a, 0.015));
        var Z = new SG.SDF.Model({}), toe = function (prim, q) { F.add(prim, q); Z.add(prim, { k: q.k, disp: q.disp }); };
        toe(P.cone(t.b1, t.b2, R * 0.93, R * 0.86), o(b, 0.012));
        toe(P.sphere(add(t.b1, [0, i ? 0.007 : 0.004, 0]), R * (i ? 1.02 : 1.0)), o(a, 0.012, { color: warm(0.28) }));                          // 趾節
        toe(P.ellipsoid(add(t.b2, [0, -R * 0.05, 0]), [R * (i ? 0.98 : 1.06), R * 0.86, R * 1.02], [0, t.a, 0]), o(b, 0.012, { color: warm(0.2) }));   // 趾尖的肉
        toenail(F, Z, t);
      });
    });
    F.build();
    return F;
  }

  /* ==================================================================== 棍棒 */
  /* 一截帶瘤的樹幹（不蒙皮的配件）。模型座標：握點在原點，握把末端在 +y，棍頭在 -y */
  function buildClub() {
    var C = new SG.SDF.Model({ cell: 0.026, aoScale: 0.12, dispMax: 0.04 });
    C.bone('root', null, [0, 0, 0]);
    C.mat('wood', { color: SG.lin(0x4e3a28), rough: 0.85, det: 1, amt: 1.0 })
      .mat('end', { color: SG.lin(0x8a6a48), rough: 0.8, det: 1, amt: 0.5 });
    var woodMott = kit.mottle(SG.lin(0x4e3a28), SG.lin(0x2a1f16), 3.5, 2.4, 6), GRIME = SG.lin(0x1d1611);
    // 樹皮：大塊的起伏 + 順著樹幹的溝紋；握把被手磨得比較平、比較黑
    var bark = function (x, y, z) { return (N3(x * 7 + 9, y * 7, z * 7) * 0.02 + N3(x * 24, y * 3.5, z * 24) * 0.012) * (0.15 + 0.85 * sm(-0.3, -0.8, y)); };
    var woodCol = function (x, y, z, out) {
      woodMott(x, y, z, out);
      var g = sm(0.42, 0.22, Math.abs(y - 0.03)) * 0.7;
      out[0] += (GRIME[0] - out[0]) * g; out[1] += (GRIME[1] - out[1]) * g; out[2] += (GRIME[2] - out[2]) * g;
    };
    var w = function (k) { return { mat: 'wood', k: k, disp: bark, color: woodCol }; };
    C.add(P.chain([[0, 0.40, 0, 0.08], [0, 0.27, 0, RH + 0.004], [0, -0.30, 0, RH + 0.004], [0.01, -0.75, 0.015, 0.105], [0.02, -1.25, 0.0, 0.165], [0.0, -1.72, -0.015, 0.225], [0, -1.98, 0, 0.215]]), w(0));
    C.add(P.sphere([0.012, 0.41, 0.0], 0.098), w(0.05));                                    // 握把末端的樹瘤：握著不會滑脫
    C.add(P.sphere([0.12, -1.55, 0.08], 0.13), w(0.08));
    C.add(P.sphere([-0.14, -1.85, -0.06], 0.12), w(0.08));
    C.add(P.sphere([0.03, -1.30, -0.15], 0.10), w(0.06));
    C.add(P.cone([0.10, -1.45, 0.02], [0.36, -1.22, 0.08], 0.06, 0.035), w(0.04));         // 斷枝
    C.add(P.cone([-0.05, -0.95, 0.08], [-0.12, -0.80, 0.26], 0.05, 0.032), w(0.04));
    C.add(P.cone([0, -2.0, 0], [0, -2.06, 0], 0.19, 0.16), { mat: 'end', k: 0.03 });       // 斷面
    C.build();
    return C;
  }

  var def = kit.define('giant', {
    height: 4.3,
    hit: [['spine', 0.95, [0, 0.1, 0.1]], ['chest', 0.9, [0, 0.2, 0]], ['head', 0.5, [0, 0.15, 0.15]], ['pelvis', 0.7, [0, -0.6, 0]]],
    stride: 1.85,                                 // 每走一個完整步態週期前進幾公尺
    anchors: { club: ['haR', TIP] },              // 棍頭（表演時在這裡震地）

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var M = buildBody(); lap('body');
      var H = buildHead(); lap('head');
      var HR = buildFist(), HL = buildHand(); lap('hands');
      var F = buildFeet(); lap('feet');
      var body = M.stats.tris;
      var slim = SG.SDF.slim;
      M.geometry = merge([slim(M.geometry, 'giant', 'body'), slim(H.geometry, 'giant', 'head'), slim(merge([HR.geometry, HL.geometry]), 'giant', 'hands'),
        slim(F.geometry, 'giant', 'feet'), slim(merge(F.sheets.map(function (q) { return q.geometry; })), 'giant', 'nails')]);
      M.stats = { verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3, body: body, head: H.stats.tris, hands: HR.stats.tris + HL.stats.tris, feet: F.stats.tris };
      def.model = M;
      def.club = buildClub(); lap('club');
      def.club.geometry = slim(def.club.geometry, 'giant', 'club');
      M.stats.club = def.club.geometry.index.count / 3;
      // 棍棒掛在右手腕骨上的位置與方向：模型的 x → 手背、-y → 棍頭、z → 指根
      var mb = new THREE.Matrix4().makeBasis(new THREE.Vector3().fromArray(GO), new THREE.Vector3().fromArray(mul(GA, -1)), new THREE.Vector3().fromArray(GD));
      def.grip = { pos: sub(GRIP, WR), quat: new THREE.Quaternion().setFromRotationMatrix(mb) };
      if (SG.slotmat.on) {
        var place = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(GRIP), def.grip.quat, new THREE.Vector3(1, 1, 1)), wood = def.club.geometry.clone().applyMatrix4(place);
        wood.deleteAttribute('skinIndex'); wood.deleteAttribute('skinWeight');       // 棍棒自己的骨頭編號（0）在身體的骨架裡是腳底的 root，丟掉才會改綁手腕
        M.geometry = SG.slotmat.pair(M.geometry, wood, M.boneIdx.haR);
        def.grip.rest = place.clone().invert();                                      // 樹皮的紋理、溶解的雜訊照樣用棍棒自己的座標（cmat.js 的 second.rest）
      }
    },

    spawn: function () {
      var skin = { detA: 'skin', detB: 'leather', scaleA: 3.2, scaleB: 1.6, bumpA: 0.006, bumpB: 0.006, rim: [0.10, 0.12, 0.2, 3.0] };
      var bark = { detA: 'bark', scaleA: 1.4, bumpA: 0.012, rim: [0.08, 0.1, 0.16, 3.0] };
      if (SG.slotmat.on) { bark.rest = def.grip.rest; skin.second = bark; return kit.instance(def.model, skin); }     // 棍棒已經併進身體
      var inst = kit.instance(def.model, skin);
      var club = kit.prop(def.club, bark);
      kit.attach(inst, 'haR', club, def.grip.pos);
      club.quaternion.copy(def.grip.quat);
      inst.club = club;
      return inst;
    },

    /* 體重大：起步、停步都慢慢來（臨界阻尼彈簧），懸空的腳才不會突然彈起來 */
    move: function (m, dt) {
      var D = m.data, k = D.mk === undefined ? 1 : D.mk, v = D.mkV || 0, w = 4.6;
      if (dt > 0) { dt = Math.min(dt, 0.05); v += ((m.act ? 0 : 1) - k) * w * w * dt; v /= 1 + 2 * w * dt; k = c01(k + v * dt); }
      D.mk = m.moveK = k; D.mkV = v;
      m.y = 0;
    },

    /* m.ph：步態相位（弧度，遊戲依前進距離推進；0 = 左腳跟落地、π = 右腳跟落地）、m.t：時間、m.state：0 一般 1 死亡、m.kick：受擊後仰（0..1）
     * m.act / m.actT：特殊動作（1 = 提起樹幹往地上搗；actT 0.68 是落地的瞬間），m.dieK：死亡進度 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, ph = m.ph + PI / 2, s = Math.sin(ph), t = m.t, i, j;       // s = 1：左腳在最前面
      var go = m.moveK === undefined ? 1 : m.moveK;           // 0 = 停下來（表演時）
      // 身體：重心移到踩著的那隻腳上，抬腳的那一側骨盆往下掉、上半身往踩著的那一側靠；腳落地後往下沉、踩直時升到最高；肩膀反向扭轉
      var sway = Math.cos(ph - 0.5) * go, dip = Math.cos(2 * ph - PI - 0.7), c = 0.5 + 0.5 * dip;       // sway = 1：重心在右腳；c = 1：最低
      B.root.position.set(0.10 * sway, (-0.085 - 0.04 * dip) * go, 0);
      B.pelvis.rotation.z = 0.045 * sway; B.pelvis.rotation.y = 0.11 * s * go;
      B.spine.rotation.y = -0.1 * s * go; B.spine.rotation.z = -0.06 * sway; B.spine.rotation.x = 0.04 + 0.02 * Math.sin(t * 1.4) + 0.02 * c * go;    // 呼吸
      B.chest.rotation.y = -0.07 * s * go; B.chest.rotation.z = -0.035 * sway; B.chest.rotation.x = 0.03 * Math.sin(t * 1.4 + 0.5);
      B.neck.rotation.x = -0.04 + 0.05 * c * go; B.head.rotation.z = 0.05 * sway;
      B.head.rotation.y = 0.25 * Math.sin(t * 0.35); B.head.rotation.x = 0.08;
      // 手臂：左手與腿反向擺動；右手拖著樹幹，略往後、往外撐，擺幅小
      B.shL.rotation.x = 0.30 * s * go; B.shL.rotation.z = -0.10;
      B.elL.rotation.x = -0.18 - 0.18 * Math.max(0, s) * go;
      B.shR.rotation.x = 0.16 - 0.10 * s * go; B.shR.rotation.z = 0.12;
      B.elR.rotation.x = -0.10;
      // 特殊動作：把樹幹提到身前（wU）→ 往地上一搗（wI）→ 撐住 → 收回
      var crouch = 0, wI = 0, D = m.data || (m.data = {});
      if (m.act === 1) { D.actW = 1; D.actT = m.actT; }
      else if (D.actW > 0) D.actW = Math.max(0, D.actW - (dt || 0.016) * 2.5);
      if (D.actW > 0) {
        var k = D.actT, wU, q, fade = sm(0, 1, D.actW);
        if (k < 0.57) { wU = sm(0, 0.5, k); }
        else if (k < 0.68) { q = (k - 0.57) / 0.11; q *= q; wU = 1 - q; wI = q; }
        else { wU = 0; wI = 1 - sm(0.86, 1, k); }
        wU *= fade; wI *= fade;
        var mix = function (b, ax, top, imp) { var r = b.rotation, v = r[ax]; r[ax] = v + (top - v) * wU + (imp - v) * wI; };
        mix(B.shR, 'x', -1.2, -1.35); mix(B.shR, 'z', 0.25, 0.12); mix(B.elR, 'x', -0.2, -0.45);
        mix(B.shL, 'x', 0.25, 0.5); mix(B.shL, 'z', -0.45, -0.4); mix(B.elL, 'x', -0.5, -0.55);
        var jolt = k > 0.68 ? Math.exp(-(k - 0.68) * 28) * Math.sin((k - 0.68) * 80) : 0;        // 落地的反震
        B.spine.rotation.x += -0.22 * wU + 0.34 * wI + 0.04 * jolt;
        B.chest.rotation.x += -0.14 * wU + 0.22 * wI + 0.05 * jolt;
        B.neck.rotation.x += -0.22 * wU - 0.2 * wI;
        B.spine.rotation.y += 0.12 * wU - 0.22 * wI; B.chest.rotation.y += 0.08 * wU - 0.16 * wI;
        B.head.rotation.y *= 1 - 0.8 * Math.max(wU, wI); B.neck.rotation.y += 0.3 * wI;
      }
      // 受擊：上半身往後一仰
      if (m.kick > 0) { B.spine.rotation.x -= 0.18 * m.kick; B.neck.rotation.x -= 0.2 * m.kick; }
      // 死亡：往後倒下
      var d = 0;
      if (m.dieK > 0) {
        d = sm(0, 1, m.dieK);
        B.root.rotation.x = -1.35 * d * d; B.root.position.y -= 0.25 * d;
        B.shL.rotation.z -= 0.9 * d; B.shR.rotation.z += 0.9 * d;
        B.neck.rotation.x -= 0.4 * d;
      }

      // ---- 兩隻腳：決定每隻腳踩在哪、腳掌與腳趾的姿勢 ----
      var stS = DUTY * def.stride / (m.size || 1), vx = 0, vz = 1, spd = Math.hypot(m.vx || 0, m.vz || 0);       // 踩著的那段時間身體走多遠（模型座標）
      if (spd > 0.05) { var cy = Math.cos(m.yaw || 0), sy = Math.sin(m.yaw || 0); vx = (m.vx * cy - m.vz * sy) / spd; vz = (m.vx * sy + m.vz * cy) / spd; if (!D.gdir) D.gdir = [0, 1]; D.gdir[0] = vx; D.gdir[1] = vz; }
      else if (D.gdir) { vx = D.gdir[0]; vz = D.gdir[1]; }                                                       // 停著：腳留在剛剛踩的地方，步伐方向不能跳掉
      var L, T, drop = 0;
      fk(ORG, IDQ, B.root, S.rP, S.rQ); fk(S.rP, S.rQ, B.pelvis, S.pP, S.pQ);
      for (j = 0; j < 2; j++) {
        L = LEGS[j]; T = TG[j];
        stepT(T, L, ph + j * PI, go * (1 - sm(0, 0.3, d)), stS, vx, vz);
        for (i = 0; i < 5; i++) T.fc[i] = 0.22 * wI * (1 - d) + 0.05 * Math.max(0, Math.sin(t * 0.7 + j * 2 - i * 0.4)) * (1 - go) * (1 - wI);            // 砸地時腳趾抓地；站著時偶爾動一動
        T.c1 -= 0.10 * wI * (1 - d); T.spread += 0.12 * wI;
        if (d > 0) { T.tilt = lerp(T.tilt, -1.05, d); T.out += L.s * 0.3 * d; T.c1 = lerp(T.c1, 0.12, d); T.c2 = lerp(T.c2, 0.15, d); T.p.z -= (j ? 0.18 : 0.42) * d * d; }      // 往後倒：腳跟留在地上、腳尖朝天，膝蓋拱起來
        T.p.y += soleNeed(L, T.tilt, T.c1 + 0.4 * T.fc[0], T.c2 + T.fc[0]);
        // 腿不夠長就把骨盆放低，直到這隻腳踩得到地（兩腳前後張得越開、站得越低）
        J0.copy(L.J[0]).sub(L.pr).applyQuaternion(S.pQ).add(S.pP).sub(T.p);
        var rc = L.l0 + L.l1 - 0.035, over = J0.y - Math.sqrt(Math.max(0.2, rc * rc - J0.x * J0.x - J0.z * J0.z));
        over = over > 0.03 ? over : over > -0.03 ? (over + 0.03) * (over + 0.03) / 0.12 : 0;                      // 圓滑地從 0 開始
        drop = Math.sqrt(drop * drop + over * over);
      }
      B.root.position.y -= Math.min(drop, 0.5) * (1 - d);

      // ---- 棍棒：由手腕的位置反解手腕的角度，讓棍頭貼著地面 ----
      // 手腕在模型空間的位置 = 根 → 骨盆 → 脊椎 → 胸 → 肩 → 肘 各骨的矩陣連乘；E 的第二列 = 「模型的上方」在前臂座標裡的方向
      MX.identity();
      for (i = 0; i < CHAIN.length; i++) { var b = B[CHAIN[i]]; b.updateMatrix(); MX.multiply(b.matrix); }
      var E = MX.elements, hp = B.haR.position;
      var wy = E[1] * hp.x + E[5] * hp.y + E[9] * hp.z + E[13];
      var A = E[5] * TIP[1] + E[9] * TIP[2], Bc = E[9] * TIP[1] - E[5] * TIP[2], reach = Math.hypot(A, Bc) || 1, side = E[1] * TIP[0];
      // 搗地的瞬間：調整下蹲的深度，讓手腕剛好在「樹幹直直杵在地上」的高度
      if (wI > 0) crouch = (wy - (TIP_H - side + 0.985 * reach)) * wI * wI * wI;
      crouch = SG.clamp(crouch, 0, 0.6);
      B.root.position.y -= crouch; wy -= crouch;
      var wr = Math.atan2(Bc, A) - Math.acos(SG.clamp((TIP_H - wy - side) / reach, -1, 1));
      B.haR.rotation.x = wr < -Math.PI ? wr + TAU : wr;

      // ---- 兩條腿：由髖與踝的位置反推髖、膝、踝 ----
      fk(ORG, IDQ, B.root, S.rP, S.rQ); fk(S.rP, S.rQ, B.pelvis, S.pP, S.pQ);
      var pin = D.pin, hang = pin ? pin.k * sm(0.1, 0.7, -pin.rx / 1.57) : 0;                                    // 被釘在半空、背朝下：腳不踩地，鬆鬆垂著
      for (j = 0; j < 2; j++) {
        L = LEGS[j];
        solveLeg(B, L, S.pP, S.pQ, TG[j]);
        if (hang > 0) {
          var tw = (m.kick > 0 ? m.kick : 0) * (j ? 0.5 : 0.3), hq = [0.22 + 0.10 * j - 0.5 * tw, 1.05 - 0.35 * j - 0.8 * tw, 0.55];
          for (i = 0; i < 3; i++) B[L.n[i]].quaternion.slerp(QT.setFromEuler(EU.set(hq[i], i ? 0 : L.s * 0.1, i ? 0 : L.s * 0.08, 'YXZ')), hang);
        }
      }
    }
  });

  /* ---------- 腿：0 = 左、1 = 右（左 = -x） ---------- */
  var V3 = THREE.Vector3, Q4 = THREE.Quaternion, YAX = new V3(0, 1, 0), ORG = new V3(), IDQ = new Q4();
  var DUTY = 0.64;                                                               // 每隻腳踩在地上的時間比例
  var J0 = new V3(), J1 = new V3(), J2 = new V3(), DD = new V3(), NV = new V3(), HV = new V3(), FX = new V3(), FY = new V3(), FZ = new V3(), PO = new V3();
  var QU = new Q4(), QL = new Q4(), QF = new Q4(), QI = new Q4(), QT = new Q4(), MT = new THREE.Matrix4(), EU = new THREE.Euler(0, 0, 0, 'YXZ');
  var S = { rP: new V3(), rQ: new Q4(), pP: new V3(), pQ: new Q4() };
  var TG = [0, 1].map(function () { return { p: new V3(), out: 0, tilt: 0, c1: 0, c2: 0, spread: 0, grip: 0, fc: [0, 0, 0, 0, 0] }; });
  function basis(n, a, b, out) {                                                 // y = a → b、x = 腿那個平面的法線
    FY.subVectors(b, a).normalize(); FX.copy(n).addScaledVector(FY, -n.dot(FY)).normalize(); FZ.crossVectors(FX, FY);
    return out.setFromRotationMatrix(MT.makeBasis(FX, FY, FZ));
  }
  var LEGS = [-1, 1].map(function (s) {
    var k = s < 0 ? 'L' : 'R', J = LG.map(function (p) { return new V3(s * p[0], p[1], p[2]); }), O = LG[2], to = TOES[s];
    var L = { s: s, n: ['hip' + k, 'kn' + k, 'ft' + k], J: J, pr: new V3(0, 1.85, 0), l0: J[0].distanceTo(J[1]), l1: J[1].distanceTo(J[2]) };
    DD.subVectors(J[2], J[0]).normalize(); L.pole = J[1].clone().sub(J[0]); L.pole.addScaledVector(DD, -L.pole.dot(DD)).normalize();      // 膝蓋往哪邊彎：靜止時的方向
    NV.crossVectors(L.pole, DD).normalize();
    L.r0 = basis(NV, J[0], J[1], new Q4()).invert(); L.r1 = basis(NV, J[1], J[2], new Q4()).invert();
    L.pole.applyAxisAngle(YAX, s * 0.1);                                         // 膝蓋跟腳尖同方向，略朝外
    L.toes = to.map(function (t) { return { n: t.n, a: t.a, c: Math.cos(t.a), ax: new V3(Math.cos(t.a), 0, -Math.sin(t.a)), dz: to[0].b0[2] - t.b0[2], len: Math.hypot(t.b2[0] - t.b0[0], t.b2[2] - t.b0[2]) }; });
    // 腳底的輪廓（相對於踝的 [y, z, 半徑]）：soleNeed 用。大拇趾與第二趾各一份
    var rel = function (p, r) { return [p[1] - O[1], p[2] - O[2], r]; };
    L.sole = [to[0], to[1]].map(function (t) { return { b0: rel(t.b0, t.R), b1: rel(t.b1, t.R * 0.93), b2: rel(t.b2, t.R * 0.9) }; });
    L.ball = [-0.140, 0.315, 0.078]; L.heel = [-0.115, -0.125, 0.103]; L.base = 0;
    L.base = soleNeed(L, 0, 0, 0);
    return L;
  });
  /* 骨頭在模型座標的位置與朝向（父 → 子） */
  function fk(pp, pq, b, op, oq) { op.copy(b.position).applyQuaternion(pq).add(pp); oq.copy(pq).multiply(b.quaternion); }
  /* 腳掌往下傾 p、趾根彎 c1、趾節彎 c2（弧度，+ = 往下勾）時，踝要比平放時高多少，腳底與趾尖才不會插進地面 */
  function smax(a, b) { var h = Math.max(0.01 - Math.abs(a - b), 0) / 0.01; return Math.max(a, b) + h * h * 0.0025; }
  function soleNeed(L, p, c1, c2) {
    var s0 = Math.sin(p), k0 = Math.cos(p), s1 = Math.sin(p + c1), k1 = Math.cos(p + c1), s2 = Math.sin(p + c1 + c2), k2 = Math.cos(p + c1 + c2);
    var m = smax(L.ball[2] - (L.ball[0] * k0 - L.ball[1] * s0), L.heel[2] - (L.heel[0] * k0 - L.heel[1] * s0));
    for (var i = 0; i < 2; i++) {
      var K = L.sole[i], y0 = K.b0[0] * k0 - K.b0[1] * s0, y1 = y0 + (K.b1[0] - K.b0[0]) * k1 - (K.b1[1] - K.b0[1]) * s1, y2 = y1 + (K.b2[0] - K.b1[0]) * k2 - (K.b2[1] - K.b1[1]) * s2;
      m = smax(smax(smax(m, K.b0[2] - y0), K.b1[2] - y1), K.b2[2] - y2);
    }
    return m - L.base;
  }
  /* 走路時一隻腳的目標。p = 這隻腳的相位（π/2 = 腳跟落地）。停下來（go → 0）時：著地的釘在原地、懸空的就地放下，再起步時接著走 */
  function stepT(T, L, p, go, stS, vx, vz) {
    var u = (p - PI * 0.5) / TAU, up = 1 - Math.pow(1 - go, 3), f, sw = -1, K = L.sole[0]; u -= Math.floor(u);
    if (u < DUTY) f = 0.5 - u / DUTY;
    else {                                                                       // 離地與落地的瞬間速度跟地面一致（Hermite），腳不會突然往前彈
      var b = (u - DUTY) / (1 - DUTY), v = -(1 - DUTY) / DUTY;
      sw = b; f = -0.5 + b * b * (3 - 2 * b) + v * (b * (1 - b) * (1 - b) - b * b * (1 - b));
    }
    var peel = sm(DUTY - 0.24, DUTY + 0.05, u), reach = sm(DUTY + 0.02, DUTY + 0.20, u), free = sm(DUTY - 0.03, DUTY + 0.08, u), slap = 1 - sm(0, 0.085, u);
    var heel = u < DUTY ? slap : sm(DUTY + 0.2, 1, u);                           // 腳尖翹起、腳跟先著地，再「啪」一聲踩平
    T.tilt = (u < DUTY ? 0.60 * peel - 0.26 * heel : lerp(0.60 * peel, -0.10, reach) * (1 - heel) - 0.26 * heel) * up;
    T.out = L.s * 0.13;
    T.c1 = lerp(-Math.max(0, T.tilt), lerp(0.10, -0.12, reach) * up, free) * (u < DUTY + 0.08 || sw >= 0 ? 1 : 0) - 0.12 * (u < DUTY ? slap : 0) * up;
    T.c2 = 0.16 * sm(DUTY, DUTY + 0.12, u) * (1 - reach) * up;
    T.grip = (1 - free) * (u > 0.1 ? 1 : 0);
    T.spread = 0.10 * sm(0.03, 0.14, u) * (1 - peel) * up;                       // 踩實的時候腳趾被壓開
    // 抬腳跟時整隻腳繞著大拇趾根轉、翹腳尖時繞著腳跟轉：踝跟著移，著地的那一點才會釘在原地
    var q = T.tilt > 0 ? K.b0 : L.heel, dz = q[1] - (q[0] * Math.sin(T.tilt) + q[1] * Math.cos(T.tilt)), lift = sw >= 0 ? Math.pow(Math.sin(PI * Math.pow(sw, 0.85)), 1.5) * up : 0;
    T.p.set(L.J[2].x + vx * stS * f + L.s * 0.05 * lift, L.J[2].y + 0.007 + 0.13 * lift, L.J[2].z - 0.05 + vz * stS * f + dz);
  }
  /* 解一條腿：髖 → 膝 → 踝在同一個平面上，腳掌平行地面（再加上 tilt、out），最後是腳趾 */
  function solveLeg(B, L, pp, pq, T) {
    var l0 = L.l0, l1 = L.l1, mx = l0 + l1 - 0.003, so = 0.035, i, o, c1;
    J0.copy(L.J[0]).sub(L.pr).applyQuaternion(pq).add(pp);
    DD.subVectors(T.p, J0);
    var d = DD.length() || 1e-6, dc = Math.max(d, 0.3);
    if (d > mx - so) dc = mx - so * Math.exp(-(d - mx + so) / so);               // 快伸直時慢慢逼近，膝蓋不會啪一聲打直
    DD.multiplyScalar(1 / d); J2.copy(J0).addScaledVector(DD, dc);
    PO.copy(L.pole).applyQuaternion(pq);
    NV.crossVectors(PO, DD).normalize(); HV.crossVectors(DD, NV).normalize();
    var a = (l0 * l0 - l1 * l1 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l0 * l0 - a * a));
    J1.copy(J0).addScaledVector(DD, a).addScaledVector(HV, h);
    basis(NV, J0, J1, QU).multiply(L.r0); basis(NV, J1, J2, QL).multiply(L.r1);
    B[L.n[0]].quaternion.copy(QI.copy(pq).invert()).multiply(QU);
    B[L.n[1]].quaternion.copy(QI.copy(QU).invert()).multiply(QL);
    QF.setFromEuler(EU.set(T.tilt, T.out, 0, 'YXZ'));
    B[L.n[2]].quaternion.copy(QI.copy(QL).invert()).multiply(QF);
    for (i = 0; i < 5; i++) {
      o = L.toes[i]; c1 = T.c1 < 0 ? T.c1 * o.c : T.c1;
      if (T.tilt > 0) c1 += T.grip * Math.asin(Math.min(0.7, Math.sin(T.tilt) * o.dz / o.len));       // 外側的趾根比較後面，抬腳跟時會離地：多彎一點，趾尖才留在地上
      B[o.n[0]].quaternion.setFromAxisAngle(o.ax, c1 + 0.4 * T.fc[i]).premultiply(QT.setFromAxisAngle(YAX, o.a * T.spread));
      B[o.n[1]].quaternion.setFromAxisAngle(o.ax, T.c2 + T.fc[i]);
    }
  }
  var MX = new THREE.Matrix4(), CHAIN = ['root', 'pelvis', 'spine', 'chest', 'shR', 'elR'];
})();
