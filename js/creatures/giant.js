/* 山丘巨人（民間傳說的山野巨人，原創造型）：身高約 4.2 公尺，駝背、啤酒肚、長手臂、粗前臂，
 * 禿頂、濃眉、蒜頭鼻、戽斗與兩顆外露的下排牙、亂糟糟的鬍子；腰間圍著獸皮、繫著麻繩，斜背一條皮帶，
 * 右手反握一根樹幹當棍棒，拖在身後走。走路很慢、很重；表演時把樹幹提起來，往地上一搗。
 *
 * 造型分三種精度雕（做法同小精靈、幽魂）：
 *   身體  粗格點。駝背是「整條脊椎往前彎」：臀 → 腰（內凹）→ 胸椎（最凸）→ 後頸，一條連續的弧線，
 *         上面看得到一節節脊椎、兩片肩胛、往肩膀斜下去的斜方肌，而不是背上另外疊一顆球。
 *   頭    細格點：五官、鬍子、後腦的亂髮。
 *   雙手  更細的格點：每根手指、指節、指甲；右手的手指是沿著棍棒握把繞一圈算出來的，所以一定握得住。
 * 三者共用同一副骨架，最後合併成一個蒙皮網格（一次繪製）。
 *
 * 棍棒是不蒙皮的配件，掛在右手腕骨上；握把的軸線就是右手手指環繞的軸線。
 * 每一幀由手腕的位置反解手腕的角度，讓棍頭貼著地面拖行；手舉得夠高時棍棒就自然垂下、離地。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, FBM = SG.SDF.fbm3, sm = SG.smooth;
  var TAU = Math.PI * 2;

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
        .bone('hip' + k, 'pelvis', [s * 0.40, 1.74, 0])
        .bone('kn' + k, 'hip' + k, [s * 0.45, 0.97, 0.1])
        .bone('ft' + k, 'kn' + k, [s * 0.48, 0.2, 0.02]);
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
  var LEG = 1.54;                                         // 髖 → 踝的長度（下蹲時算膝蓋要彎多少）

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
      M.add(P.ellipsoid([s * 0.845, 3.20, 0.08], [0.26, 0.32, 0.28], [0, 0, s * 0.3]), sk(sh, 0.12, { disp: muscle }));       // 三角肌
      M.add(P.cone([s * 0.83, 3.12, 0.08], [s * 0.98, 2.40, 0.06], 0.22, 0.18), sk(sh, 0.12, { disp: muscle }));
      M.add(P.ellipsoid([s * 0.92, 2.80, 0.19], [0.15, 0.27, 0.15], [0.1, 0, s * 0.2]), sk(sh, 0.09));                       // 二頭肌
      M.add(P.ellipsoid([s * 0.94, 2.86, -0.08], [0.14, 0.28, 0.14], [0, 0, s * 0.2]), sk(sh, 0.1));                        // 三頭肌
      M.add(P.sphere([s * 0.99, 2.38, -0.10], 0.10), sk(el, 0.08));                                                          // 肘尖
      M.add(P.cone(E, add(W, f, -0.12), 0.19, 0.14), sk(el, 0.1, { disp: muscle }));
      M.add(P.ellipsoid([s * 1.02, 2.14, 0.16], [0.15, 0.26, 0.16], [0.24, 0, s * 0.08]), sk(el, 0.09));                     // 前臂肌
    });

    // ---- 腿：短而粗，膝蓋略彎 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.add(P.cone([s * 0.40, 1.78, 0.0], [s * 0.45, 0.98, 0.10], 0.36, 0.25), sk('hip' + k, 0.18, { disp: muscle }));
      M.add(P.sphere([s * 0.45, 0.97, 0.27], 0.13), sk('kn' + k, 0.08));                                                    // 膝蓋骨
      M.add(P.cone([s * 0.45, 0.97, 0.10], [s * 0.48, 0.26, 0.0], 0.25, 0.15), sk('kn' + k, 0.1));
      M.add(P.ellipsoid([s * 0.47, 0.70, -0.08], [0.19, 0.27, 0.18]), sk('kn' + k, 0.1));                                   // 小腿肚
      M.add(P.sphere([s * 0.48, 0.13, -0.10], 0.13), sk('ft' + k, 0.08));                                                   // 腳跟
      M.add(P.ellipsoid([s * 0.505, 0.115, 0.20], [0.20, 0.115, 0.34], [0, s * 0.14, 0]), sk('ft' + k, 0.08));              // 腳掌（略朝外）
      for (var t = 0; t < 4; t++)                                                                                           // 腳趾：大拇趾在內側
        M.add(P.sphere([s * (0.40 + t * 0.085), 0.07 - t * 0.004, 0.535 - t * 0.035], 0.078 - t * 0.008), sk('ft' + k, 0.03));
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
    [-0.062, 0.062].forEach(function (off) {
      var pts = [], j;
      for (j = 0; j <= NS; j++) {
        var q = Math.PI + j / NS * TAU, dir = add(mul(su, Math.cos(q)), sw, Math.sin(q));
        var p = hit(T, add(add(SC, sn, off), dir, 2.2), mul(dir, -1), 2.2);
        pts.push(pr(add(p, dir, 0.008), 0.056));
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
    stride: 2.1,                                  // 每走一個完整步態週期前進幾公尺
    anchors: { club: ['haR', TIP] },              // 棍頭（表演時在這裡震地）

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var M = buildBody(); lap('body');
      var H = buildHead(); lap('head');
      var HR = buildFist(), HL = buildHand(); lap('hands');
      var body = M.stats.tris;
      M.geometry = merge([M.geometry, H.geometry, HR.geometry, HL.geometry]);
      M.stats = { verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3, body: body, head: H.stats.tris, hands: HR.stats.tris + HL.stats.tris };
      def.model = M;
      def.club = buildClub(); lap('club');
      M.stats.club = def.club.stats.tris;
      // 棍棒掛在右手腕骨上的位置與方向：模型的 x → 手背、-y → 棍頭、z → 指根
      var mb = new THREE.Matrix4().makeBasis(new THREE.Vector3().fromArray(GO), new THREE.Vector3().fromArray(mul(GA, -1)), new THREE.Vector3().fromArray(GD));
      def.grip = { pos: sub(GRIP, WR), quat: new THREE.Quaternion().setFromRotationMatrix(mb) };
    },

    spawn: function () {
      var inst = kit.instance(def.model, { detA: 'skin', detB: 'leather', scaleA: 3.2, scaleB: 1.6, bumpA: 0.006, bumpB: 0.006, rim: [0.10, 0.12, 0.2, 3.0] });
      var club = kit.prop(def.club, { detA: 'bark', scaleA: 1.4, bumpA: 0.012, rim: [0.08, 0.1, 0.16, 3.0] });
      kit.attach(inst, 'haR', club, def.grip.pos);
      club.quaternion.copy(def.grip.quat);
      inst.club = club;
      return inst;
    },

    /* m.ph：步態相位（弧度，遊戲依前進距離推進）、m.t：時間、m.state：0 一般 1 死亡、m.kick：受擊後仰（0..1）
     * m.act / m.actT：特殊動作（1 = 提起樹幹往地上搗；actT 0.68 是落地的瞬間），m.dieK：死亡進度 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, ph = m.ph, s = Math.sin(ph), c = Math.cos(ph), t = m.t;
      var go = m.moveK === undefined ? 1 : m.moveK;           // 0 = 停下來（表演時）
      // 腿：大幅的前後擺動，膝蓋在腿往前收時彎曲
      B.hipL.rotation.x = -0.42 * s * go; B.hipR.rotation.x = 0.42 * s * go;
      B.knL.rotation.x = Math.max(0, Math.sin(ph + 1.2)) * 0.75 * go + 0.08;
      B.knR.rotation.x = Math.max(0, Math.sin(ph + 1.2 + Math.PI)) * 0.75 * go + 0.08;
      B.ftL.rotation.x = -B.knL.rotation.x * 0.45 + 0.2 * s * go;
      B.ftR.rotation.x = -B.knR.rotation.x * 0.45 - 0.2 * s * go;
      // 身體：每一步往下沉、左右搖晃（重心轉移），上半身反向扭轉
      B.root.position.y = -0.1 * Math.abs(c) * go;
      B.pelvis.rotation.z = 0.07 * s * go; B.pelvis.rotation.y = 0.12 * s * go;
      B.spine.rotation.y = -0.1 * s * go; B.spine.rotation.x = 0.04 + 0.02 * Math.sin(t * 1.4);    // 呼吸
      B.chest.rotation.z = -0.05 * s * go; B.chest.rotation.x = 0.03 * Math.sin(t * 1.4 + 0.5);
      B.neck.rotation.x = -0.04 + 0.05 * Math.abs(c) * go;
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
      if (m.dieK > 0) {
        var d = sm(0, 1, m.dieK);
        B.root.rotation.x = -1.35 * d * d; B.root.position.y -= 0.25 * d;
        B.shL.rotation.z -= 0.9 * d; B.shR.rotation.z += 0.9 * d;
        B.neck.rotation.x -= 0.4 * d; B.knL.rotation.x += 0.6 * d; B.knR.rotation.x += 0.3 * d;
      }

      // ---- 棍棒：由手腕的位置反解手腕的角度，讓棍頭貼著地面 ----
      // 手腕在模型空間的位置 = 根 → 骨盆 → 脊椎 → 胸 → 肩 → 肘 各骨的矩陣連乘；E 的第二列 = 「模型的上方」在前臂座標裡的方向
      MX.identity();
      for (var i = 0; i < CHAIN.length; i++) { var b = B[CHAIN[i]]; b.updateMatrix(); MX.multiply(b.matrix); }
      var E = MX.elements, hp = B.haR.position;
      var wy = E[1] * hp.x + E[5] * hp.y + E[9] * hp.z + E[13];
      var A = E[5] * TIP[1] + E[9] * TIP[2], Bc = E[9] * TIP[1] - E[5] * TIP[2], reach = Math.hypot(A, Bc) || 1, side = E[1] * TIP[0];
      // 搗地的瞬間：調整下蹲的深度，讓手腕剛好在「樹幹直直杵在地上」的高度
      if (wI > 0) crouch = (wy - (TIP_H - side + 0.985 * reach)) * wI * wI * wI;
      crouch = SG.clamp(crouch, 0, 0.6);
      if (crouch > 0) {
        var bend = Math.acos(1 - crouch / LEG);
        B.hipL.rotation.x -= bend; B.hipR.rotation.x -= bend;
        B.knL.rotation.x += 2 * bend; B.knR.rotation.x += 2 * bend;
        B.ftL.rotation.x -= bend; B.ftR.rotation.x -= bend;
        B.root.position.y -= crouch; wy -= crouch;
      }
      var wr = Math.atan2(Bc, A) - Math.acos(SG.clamp((TIP_H - wy - side) / reach, -1, 1));
      B.haR.rotation.x = wr < -Math.PI ? wr + TAU : wr;
    }
  });
  var MX = new THREE.Matrix4(), CHAIN = ['root', 'pelvis', 'spine', 'chest', 'shR', 'elR'];
})();
