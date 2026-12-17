/* 月夜狼人（歐洲民間傳說的狼人，原創造型）：半人半狼、直立行走，駝背前傾的站姿，連耳尖約 2.4 公尺。
 * 深而厚的胸腔、收窄的腰、寬肩，手臂長到垂至膝蓋，手是帶長爪的人手；後腿是趾行的狼腿（腳跟離地、明顯的跗關節）。
 * 狼頭：長吻、皺起的鼻樑、掀起的上唇露出牙齦與獠牙、豎起的尖耳、壓低的眉骨，黃色的眼睛帶一點微光。
 * 頸背、肩、前臂外側、小腿後側與尾巴是又長又亂的鬃毛（深灰褐夾雜灰白），胸腹與下顎較淺；
 * 腰間還掛著撕裂的粗布褲（右腿留到膝上、左腿從大腿中段撕掉）、一條斷掉的皮帶，左手腕剩一截袖口 —— 看得出原本是人。
 *
 * 造型分四種精度雕，共用同一副骨架，最後合併成一個蒙皮網格（一次繪製）：
 *   身體  粗格點：軀幹、四肢、褲子、皮帶、尾巴
 *   頭    細格點：顱骨、口鼻、耳朵、頰毛與頸部的鬃毛；嘴是一道挖開的縫（下顎可以張開）
 *   手腳  更細的格點：每根手指與爪、腳掌與趾爪
 *   五官  最細的格點：眼睛、鼻頭、牙齦、每一顆牙、舌頭
 * 毛的質感：網格上用位移雕出一縷一縷的毛束；材質另外加一段著色器，沿著毛流方向（側面往下、背上往後）拉長雜訊，
 *           畫出細毛的明暗與凹凸（只作用在標了細節 A 的毛皮上）。
 *
 * 動作：駝背前傾的大步潛行（m.ph）、嗅探與轉頭盯人、呼吸；特殊動作（m.act = 1）= 仰天長嚎。
 * 表演用（shows.js 寫入 m.data，沒設定就是 0）：
 *   lunge     0..1  混合到「撲擊衝刺」的姿勢（上身前傾、雙腿前後拉開、雙臂後收、張嘴）
 *   slash     0..1  一次揮爪的進度（0→0.4 舉臂蓄力、0.4→0.6 由外上往內下猛揮、0.6→1 收回）
 *   slashArm  0 = 右手、1 = 左手
 * 開發用網址參數：?lunge=1、?slash=0.5、?arm=1（固定在該姿勢，檢查造型用；正式流程不會帶這些參數）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, FBM = SG.SDF.fbm3, sm = SG.smooth;
  var PI = Math.PI, TAU = PI * 2;

  // ---- 向量小工具 ----
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function pr(p, r) { return [p[0], p[1], p[2], r]; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }
  function mix3(a, b, k, out) { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; }
  function sx(p, s) { return [p[0] * s, p[1], p[2]]; }

  // ---- 骨架（右 = +x）：肩寬、手長，趾行的後腿（膝往前、跗關節往後、腳跟離地） ----
  var SH = [0.37, 1.90, 0.08], EL = [0.49, 1.42, 0.0], WR = [0.52, 0.98, 0.14];
  var HIP = [0.19, 1.10, -0.04], KN = [0.23, 0.70, 0.17], AK = [0.23, 0.36, -0.15], FT = [0.24, 0.085, 0.05];
  var TL = [[0, 1.17, -0.17, 0.065], [0, 1.13, -0.30, 0.085], [0, 1.0, -0.52, 0.10], [0, 0.84, -0.72, 0.085], [0, 0.70, -0.88, 0.03]];
  /* 頭部座標系：原點在頭頸關節，頭往下傾 HA 弧度；hp(側, 上, 前) → 模型座標 */
  /* 頭的比例：整顆頭放大（配得上那副肩膀），側向與上下放得比前後多 —— 顱骨寬、口鼻粗短，才像狼而不是狐狸。
   * KX / KU / KF = 側、上、前三個方向的倍率；圓形截面的部件（口鼻的鏈、牙、眼球）用 KR。 */
  var HN = [0, 2.12, 0.33], HA = 0.30, KX = 1.38, KU = 1.34, KF = 0.94, KR = 1.32, HC = Math.cos(HA), HS = Math.sin(HA), HR = [HA, 0, 0];
  function hp(x, u, f) { u *= KU; f *= KF; return [x * KX, HN[1] + (u * HC - f * HS), HN[2] + (u * HS + f * HC)]; }
  function hr(r) { return typeof r === 'number' ? r * KR : [r[0] * KX, r[1] * KU, r[2] * KF]; }
  function hc(x, u, f, r) { return hp(x, u, f).concat(r * KR); }
  function hoff(x, u, f) { var p = hp(x, u, f); return [p[0] - HN[0], p[1] - HN[1], p[2] - HN[2]]; }
  var UF = [0, 0];
  function hloc(y, z) { var dy = y - HN[1], dz = z - HN[2]; UF[0] = (dy * HC + dz * HS) / KU; UF[1] = (-dy * HS + dz * HC) / KF; return UF; }   // → [上, 前]

  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('pelvis', 'root', [0, 1.16, -0.06])
      .bone('spine', 'pelvis', [0, 1.40, -0.03])
      .bone('chest', 'spine', [0, 1.64, 0.03])
      .bone('ribs', 'chest', [0, 1.72, 0.10])                // 呼吸時縮放胸腔（葉骨）
      .bone('neck', 'chest', [0, 1.98, 0.14])
      .bone('head', 'neck', HN)
      .bone('jaw', 'head', hp(0, -0.045, 0.03))
      .bone('earL', 'head', hp(-0.072, 0.135, -0.01))
      .bone('earR', 'head', hp(0.072, 0.135, -0.01))
      .bone('tail1', 'pelvis', TL[1].slice(0, 3))
      .bone('tail2', 'tail1', TL[2].slice(0, 3))
      .bone('tail3', 'tail2', TL[3].slice(0, 3));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.bone('sh' + k, 'chest', sx(SH, s))
        .bone('el' + k, 'sh' + k, sx(EL, s))
        .bone('ha' + k, 'el' + k, sx(WR, s))
        .bone('hip' + k, 'pelvis', sx(HIP, s))
        .bone('kn' + k, 'hip' + k, sx(KN, s))
        .bone('ak' + k, 'kn' + k, sx(AK, s))
        .bone('ft' + k, 'ak' + k, sx(FT, s));
    });
    return M;
  }

  // ---- 材質與毛色 ----
  var FUR = SG.lin(0x5e5247), FUR_DK = SG.lin(0x2e2823), GRIZ = SG.lin(0xa39b8e), PALE = SG.lin(0x978a76), MANE = SG.lin(0x3d352e);   // 夜景裡太深會變成一團黑影
  var CLOTH = SG.lin(0x2a2b33), CLOTH_DK = SG.lin(0x17181d), MUD = SG.lin(0x3a3026);
  function mats(M) {
    return M.mat('fur', { color: FUR, rough: 0.92, det: 1, amt: 0.7, sheen: 0.18 })
      .mat('mane', { color: MANE, rough: 0.95, det: 1, amt: 1.0, sheen: 0.26 })
      .mat('digit', { color: SG.lin(0x241e1a), rough: 0.7, det: 1, amt: 0.25, sheen: 0.1 })
      .mat('pad', { color: SG.lin(0x15110f), rough: 0.55 })
      .mat('nose', { color: SG.lin(0x0b0909), rough: 0.2 })
      .mat('lid', { color: SG.lin(0x0e0b0a), rough: 0.5 })
      .mat('gum', { color: SG.lin(0x70292f), rough: 0.3 })
      .mat('maw', { color: SG.lin(0x3a1216), rough: 0.4 })
      .mat('tongue', { color: SG.lin(0x8a3c44), rough: 0.28 })
      .mat('tooth', { color: SG.lin(0xd9d0b4), rough: 0.26 })
      .mat('claw', { color: SG.lin(0x1b1714), rough: 0.26 })
      .mat('eye', { color: [0.78, 0.46, 0.07], rough: 0.08, emis: 0.28 })
      .mat('pupil', { color: SG.lin(0x050403), rough: 0.08 })
      .mat('earIn', { color: SG.lin(0x4a2f2c), rough: 0.7 })
      .mat('cloth', { color: CLOTH, rough: 0.95, det: 2, amt: 1.0, sheen: 0.2 })
      .mat('belt', { color: SG.lin(0x3b2a1c), rough: 0.6 })
      .mat('buckle', { color: SG.lin(0x8d7b52), rough: 0.42, metal: 1 });
  }
  /* 軀幹中心線的 z（給腹面的淺色用） */
  function zc(y) { return -0.05 + (SG.clamp(y, 1.16, 2.0) - 1.16) * 0.25; }
  /* 短毛：大塊的深淺斑駁 + 順著毛流的灰白條紋；胸腹較淺、背脊較深 */
  function furCol(x, y, z, out) {
    var n = FBM(x * 2.3 + 3, y * 2.3, z * 2.3, 3) * 0.5 + 0.5;
    mix3(FUR, FUR_DK, SG.clamp((n - 0.5) * 2.2 + 0.45, 0, 1), out);
    var st = N3(x * 7 + 1, y * 2.0, z * 7);                      // 頂點色只畫得出寬的毛束；細毛的明暗在著色器裡
    mix3(out, GRIZ, sm(0.3, 0.9, st) * 0.13, out);
    var ax = Math.abs(x), dz = z - zc(y);
    var ven = sm(0.09, 0.24, dz) * sm(0.3, 0.12, ax) * sm(1.2, 1.36, y) * sm(2.05, 1.9, y);
    if (ven > 0) mix3(out, PALE, ven * 0.22, out);
    var dor = sm(-0.05, -0.2, dz) * sm(0.3, 0.1, ax) * sm(1.2, 1.5, y);
    if (dor > 0) mix3(out, FUR_DK, dor * 0.6, out);
    var low = sm(0.3, 0.02, y);                                  // 腳上的泥
    if (low > 0) mix3(out, MUD, low * 0.45, out);
  }
  /* 鬃毛：更深，灰白的毛尖更明顯 */
  function maneCol(x, y, z, out) {
    var n = FBM(x * 3 + 7, y * 2, z * 3, 2) * 0.5 + 0.5;
    mix3(MANE, FUR_DK, SG.clamp(n * 1.6 - 0.3, 0, 1), out);
    var st = N3(x * 8 + 4, y * 2.4, z * 8);
    mix3(out, GRIZ, sm(0.3, 0.9, st) * 0.2, out);
  }
  /* 喉嚨與下巴底下：淺色的長毛 */
  function throatCol(x, y, z, out) {
    maneCol(x, y, z, out);
    mix3(out, PALE, 0.32, out);
  }
  /* 位移：短毛的起伏、鬃毛一縷一縷的毛束（沿 y 方向拉長） */
  function shortFur(x, y, z) { return N3(x * 17 + 2, y * 6, z * 17) * 0.006 + N3(x * 44, y * 12, z * 44) * 0.0025; }
  function maneD(x, y, z) { return N3(x * 12 + 1, y * 3.2, z * 12) * 0.02 + N3(x * 29, y * 7, z * 29) * 0.009 + 0.004; }
  function tinyFur(x, y, z) { return N3(x * 40 + 2, y * 14, z * 40) * 0.003; }
  function maneFine(x, y, z) { return N3(x * 30 + 1, y * 8, z * 30) * 0.008 + N3(x * 70, y * 16, z * 70) * 0.003 + 0.002; }
  /* 布料：皺褶、髒污、磨白的邊 */
  function fold(x, y, z) { return N3(x * 9 + 5, y * 5, z * 9) * 0.012 + N3(x * 24, y * 24, z * 24) * 0.003; }
  function clothCol(x, y, z, out) {
    var n = FBM(x * 5 + 2, y * 5, z * 5, 3) * 0.5 + 0.5;
    mix3(CLOTH, CLOTH_DK, SG.clamp(n * 1.8 - 0.4, 0, 1), out);
    mix3(out, MUD, sm(0.45, 0.8, N3(x * 7 + 9, y * 7, z * 7) * 0.5 + 0.5) * 0.5, out);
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
  /* 長鏈拆成每 n 節一個部件（包圍盒小，算距離場比較快） */
  function chunks(M, pts, n, o) { for (var i = 0; i < pts.length - 1; i += n) M.add(P.chain(pts.slice(i, i + n + 1)), o); }
  /* 由 o 沿單位向量 d 往前走，回傳碰到距離場表面的點（把皮帶、鬃毛貼在身體表面） */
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
    var M = mats(rig(new SG.SDF.Model({ cell: 0.029, soft: 0.05, matSoft: 0.012, aoScale: 0.2, dispMax: 0.04 })));
    var T = new SG.SDF.Model({});                         // 只放腰與骨盆：拿來投影皮帶
    var fur = function (bone, k, extra) { return opt({ bone: bone, mat: 'fur', k: k || 0, color: furCol, disp: shortFur }, extra); };
    var mn = function (bone, k, extra) { return opt({ bone: bone, mat: 'mane', k: k || 0, color: maneCol, disp: maneD }, extra); };
    var cloth = function (bone, k) { return { bone: bone, mat: 'cloth', k: k, color: clothCol, disp: fold }; };
    var torso = function (prim, o) { M.add(prim, o); T.add(prim, { k: o.k }); };
    var rng = SG.rng(4711), i;

    // ---- 胸腔：又深又厚、往前傾；胸肌、背闊肌 ----
    M.add(P.ellipsoid([0, 1.70, 0.08], [0.29, 0.32, 0.26], [0.32, 0, 0]), fur('ribs', 0));
    M.add(P.ellipsoid([0, 1.62, 0.25], [0.19, 0.19, 0.10], [0.2, 0, 0]), fur('ribs', 0.1));                // 胸骨
    [-1, 1].forEach(function (s) {
      M.add(P.ellipsoid([s * 0.135, 1.77, 0.265], [0.145, 0.115, 0.08], [0.1, s * 0.3, s * 0.15]), fur('ribs', 0.07));     // 胸肌
      M.add(P.ellipsoid([s * 0.21, 1.64, -0.06], [0.15, 0.26, 0.15], [0.15, 0, -s * 0.2]), fur('chest', 0.12));           // 背闊肌
    });
    // ---- 腰：明顯收窄；腹肌、豎脊肌 ----
    torso(P.ellipsoid([0, 1.42, 0.0], [0.19, 0.21, 0.15]), fur('spine', 0.15));
    M.add(P.ellipsoid([0, 1.38, 0.09], [0.13, 0.17, 0.07]), fur('spine', 0.1));
    M.add(P.ellipsoid([0, 1.5, -0.1], [0.15, 0.24, 0.1], [0.12, 0, 0]), fur('spine', 0.14));
    // ---- 骨盆 ----
    torso(P.ellipsoid([0, 1.17, -0.05], [0.235, 0.17, 0.185]), fur('pelvis', 0.14));
    // ---- 上背：隆起的斜方肌，披著長鬃毛；脖子根部 ----
    M.add(P.ellipsoid([0, 1.92, -0.07], [0.27, 0.16, 0.2], [0.55, 0, 0]), mn('chest', 0.13));
    [-1, 1].forEach(function (s) { M.add(P.cone([s * 0.1, 1.99, 0.0], [s * 0.34, 1.94, 0.05], 0.11, 0.09), mn('chest', 0.1)); });
    M.add(P.cone([0, 1.9, 0.02], [0, 2.03, 0.2], 0.165, 0.135), mn('neck', 0.12));

    // ---- 手臂：三角肌上披著長毛、二頭與三頭肌、前臂外側垂著毛束；手腕以下在細格點模型裡 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', S = sx(SH, s), E = sx(EL, s), W = sx(WR, s), f = unit(sub(W, E)), u = unit(sub(E, S));
      M.add(P.ellipsoid([s * 0.40, 1.89, 0.06], [0.125, 0.15, 0.14], [0, 0, s * 0.3]), mn('sh' + k, 0.1));
      M.add(P.cone(add(S, u, 0.06), E, 0.1, 0.074), fur('sh' + k, 0.1));
      M.add(P.ellipsoid(add(lerp3(S, E, 0.45), [0, 0, 0.045]), [0.068, 0.15, 0.072]), fur('sh' + k, 0.07));         // 二頭肌
      M.add(P.ellipsoid(add(lerp3(S, E, 0.5), [s * 0.01, 0, -0.05]), [0.068, 0.17, 0.072]), fur('sh' + k, 0.07));   // 三頭肌
      M.add(P.sphere(add(E, [0, 0, -0.03]), 0.068), fur('el' + k, 0.07));
      M.add(P.cone(E, add(W, f, -0.07), 0.08, 0.057), fur('el' + k, 0.08));
      M.add(P.ellipsoid(add(lerp3(E, W, 0.3), [s * 0.025, 0, -0.015]), [0.064, 0.15, 0.07]), mn('el' + k, 0.07));
      M.add(P.cone(add(E, [s * 0.01, -0.02, -0.05]), add(E, [s * 0.03, -0.17, -0.15]), 0.05, 0.012), mn('el' + k, 0.05));
      M.add(P.cone(add(lerp3(E, W, 0.35), [s * 0.04, 0, -0.03]), add(lerp3(E, W, 0.62), [s * 0.085, -0.02, -0.09]), 0.045, 0.01), mn('el' + k, 0.05));
    });

    // ---- 後腿：粗壯的大腿、往前的膝、細長的小腿與高高離地的跗關節；腳掌在細格點模型裡 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', H = sx(HIP, s), K = sx(KN, s), A = sx(AK, s), F = sx(FT, s);
      M.add(P.cone(H, K, 0.16, 0.10), fur('hip' + k, 0.12));
      M.add(P.ellipsoid([s * 0.20, 0.97, -0.07], [0.12, 0.2, 0.13], [-0.3, 0, 0]), fur('hip' + k, 0.1));           // 臀與大腿後側
      M.add(P.ellipsoid([s * 0.225, 0.9, 0.09], [0.105, 0.2, 0.11], [-0.5, 0, 0]), fur('hip' + k, 0.08));          // 股四頭肌
      M.add(P.sphere(add(K, [0, 0, 0.025]), 0.08), fur('kn' + k, 0.07));
      M.add(P.cone(K, A, 0.09, 0.05), fur('kn' + k, 0.08));
      M.add(P.ellipsoid(add(lerp3(K, A, 0.3), [0, 0, -0.045]), [0.062, 0.13, 0.07], [0.75, 0, 0]), fur('kn' + k, 0.07));   // 腓腸肌
      M.add(P.sphere(A, 0.052), fur('ak' + k, 0.05));
      M.add(P.cone(A, add(A, [0, 0.035, -0.06]), 0.04, 0.026), fur('ak' + k, 0.04));                                // 跟骨
      M.add(P.cone(A, lerp3(A, F, 0.75), 0.048, 0.044), fur('ak' + k, 0.05));
      M.add(P.cone(add(lerp3(K, A, 0.35), [0, 0, -0.07]), add(lerp3(K, A, 0.75), [0, -0.03, -0.14]), 0.05, 0.012), mn('kn' + k, 0.05));
      M.add(P.cone(add(lerp3(K, A, 0.6), [0, 0, -0.05]), add(A, [0, -0.06, -0.1]), 0.04, 0.01), mn('kn' + k, 0.05));
    });

    // ---- 撕裂的粗布褲：褲襠一圈；右腿留到膝上、左腿從大腿中段撕掉，下擺是長短不一的破布條 ----
    torso(P.ellipsoid([0, 1.16, -0.05], [0.262, 0.19, 0.212]), cloth('pelvis', 0.04));
    [[1, 0.8], [-1, 0.48]].forEach(function (q) {
      var s = q[0], k = s < 0 ? 'L' : 'R', H = sx(HIP, s), K = sx(KN, s), e = lerp3(H, K, q[1]), r1 = 0.2 - 0.065 * q[1];
      M.add(P.cone(add(H, [0, 0.03, 0]), e, 0.2, r1), cloth('hip' + k, 0.04));
      for (var j = 0; j < 7; j++) {
        var a = (j + rng() * 0.6) / 7 * TAU, len = 0.07 + rng() * 0.15, rr = r1 * 0.9;
        M.add(P.box([e[0] + Math.sin(a) * rr, e[1] - len * 0.5 + 0.02, e[2] + Math.cos(a) * rr], [0.042, len * 0.5, 0.013], 0.009, [0, a, 0]), cloth('hip' + k, 0.025));
      }
    });
    // ---- 斷掉的皮帶：貼著褲腰一圈（兩條並排成一條扁帶）、前面的銅扣、左前方垂下來的斷頭 ----
    var NB = 22, front = null, brk = null;
    [0.018, -0.018].forEach(function (dy) {
      var pts = [];
      for (i = 0; i <= NB; i++) {
        var a = i / NB * TAU, bx = Math.sin(a), bz = Math.cos(a), by = 1.265 + dy + 0.012 * bz;
        var bp = hit(T, [bx * 0.8, by, -0.04 + bz * 0.8], [-bx, 0, -bz], 0.8);
        pts.push([bp[0] + bx * 0.008, by, bp[2] + bz * 0.008, 0.022]);
      }
      if (dy > 0) { front = pts[0]; brk = pts[NB - 2]; }
      chunks(M, pts, 5, { bone: 'pelvis', mat: 'belt', k: 0.008 });
    });
    M.add(P.box([front[0], front[1] - 0.018, front[2] + 0.012], [0.04, 0.034, 0.012], 0.006), { bone: 'pelvis', mat: 'buckle', k: 0.004 });
    M.add(P.chain([pr(brk, 0.022), [brk[0] - 0.015, brk[1] - 0.09, brk[2] + 0.025, 0.02], [brk[0] - 0.005, brk[1] - 0.19, brk[2] + 0.03, 0.017]]), { bone: 'pelvis', mat: 'belt', k: 0.008 });

    // ---- 尾巴：蓬鬆的狼尾，一節一骨 ----
    M.add(P.cone(TL[0], TL[1], TL[0][3], TL[1][3]), mn('pelvis', 0.08));
    for (i = 1; i < 4; i++) M.add(P.cone(TL[i], TL[i + 1], TL[i][3], TL[i + 1][3]), mn('tail' + i, 0.06));

    // ---- 背脊上一排豎起來的鬃毛（找到背的表面再插上去） ----
    for (i = 0; i < 5; i++) {
      var hy = 2.02 - i * 0.115, bp2 = hit(M, [0, hy, -0.9], [0, 0, 1], 1.2), off = (i % 2 ? 1 : -1) * 0.02;
      M.add(P.cone([off * 0.5, bp2[1], bp2[2] + 0.04], [off, bp2[1] + 0.03 - i * 0.012, bp2[2] - 0.09 + i * 0.008], 0.055 - i * 0.004, 0.012), mn(i < 3 ? 'chest' : 'spine', 0.05));
    }
    M.build();
    return M;
  }

  /* ==================================================================== 頭 */
  /* 頭上的毛色：鼻樑與眼周較深、下顎與臉頰下半較淺 */
  function headCol(x, y, z, out) {
    furCol(x, y, z, out);
    var q = hloc(y, z), u = q[0], f = q[1], ax = Math.abs(x) / KX;
    var pale = sm(-0.02, -0.07, u) * sm(0.0, 0.1, f);
    if (pale > 0) mix3(out, PALE, pale * 0.4, out);
    var top = sm(0.0, 0.035, u) * sm(0.16, 0.26, f) * sm(0.07, 0.03, ax);
    if (top > 0) mix3(out, FUR_DK, top * 0.55, out);
    var ex = ax - 0.05, eu = u - 0.07, ef = f - 0.165, ed = Math.sqrt(ex * ex + eu * eu + ef * ef);
    if (ed < 0.05) mix3(out, FUR_DK, sm(0.05, 0.022, ed) * 0.8, out);
    var lip = sm(-0.005, -0.03, u) * sm(0.2, 0.3, f) * sm(-0.06, -0.035, u);                    // 嘴唇邊緣：黑
    if (lip > 0) mix3(out, FUR_DK, lip * 0.8, out);
  }
  function faceFur(x, y, z) { return N3(x * 30 + 2, y * 30, z * 12) * 0.003; }
  /* 鼻樑上一道道皺起來的橫紋（齜牙時擠出來的） */
  function snarl(x, y, z) {
    var q = hloc(y, z), u = q[0], f = q[1], ax = Math.abs(x) / KX;
    var top = sm(0.0, 0.035, u) * sm(0.19, 0.24, f) * sm(0.43, 0.36, f) * sm(0.075, 0.03, ax);
    return top * 0.006 * Math.sin(f * 115 - ax * 30) + faceFur(x, y, z);
  }
  function buildHead() {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.0155, soft: 0.036, matSoft: 0.007, aoScale: 0.1, dispMax: 0.03 })));
    var E = function (x, u, f, r, rot) { return P.ellipsoid(hp(x, u, f), hr(r), rot ? [HA + rot[0], rot[1], rot[2]] : HR); };
    var o = function (k, extra) { return opt({ bone: 'head', mat: 'fur', k: k || 0, color: headCol, disp: faceFur }, extra); };
    var j = function (k, extra) { return opt({ bone: 'jaw', mat: 'fur', k: k || 0, color: headCol, disp: faceFur }, extra); };
    var mn = function (bone, k, extra) { return opt({ bone: bone, mat: 'mane', k: k || 0, color: maneCol, disp: maneD }, extra); };
    var i;

    // ---- 脖子：粗、往前上方伸；喉嚨下垂著淺色的長毛 ----
    H.add(P.cone([0, 1.92, 0.05], hp(0, 0.01, -0.03), 0.17, 0.125), mn('neck', 0));
    H.add(P.ellipsoid([0, 1.96, 0.21], [0.115, 0.1, 0.1]), mn('neck', 0.08, { color: throatCol }));
    // ---- 顱骨、額頭到鼻樑（上面有皺紋）、上顎 ----
    H.add(E(0, 0.075, 0.03, [0.098, 0.09, 0.125]), o(0.08));
    H.add(E(0, 0.05, -0.05, [0.088, 0.085, 0.075]), o(0.06));
    H.add(P.chain([hc(0, 0.075, 0.13, 0.07), hc(0, 0.04, 0.24, 0.055), hc(0, 0.022, 0.36, 0.046), hc(0, 0.014, 0.45, 0.039)]), o(0.05, { disp: snarl }));
    H.add(E(0, 0.1, 0.07, [0.082, 0.05, 0.085], [-0.25, 0, 0]), o(0.05));                               // 額頭：隆起，到鼻樑有一個明顯的落差
    H.add(E(0, 0.0, 0.30, [0.062, 0.05, 0.16]), o(0.04));
    H.add(E(0, 0.0, 0.47, [0.036, 0.034, 0.03]), o(0.025));
    [-1, 1].forEach(function (s) {
      H.add(E(s * 0.034, -0.004, 0.385, [0.034, 0.036, 0.085]), o(0.03));                               // 鬚墊
      H.add(E(s * 0.05, 0.108, 0.135, [0.052, 0.028, 0.05], [0, 0, s * 0.38]), o(0.03));                // 眉骨：內側壓低
      H.add(E(s * 0.085, 0.01, 0.085, [0.04, 0.055, 0.075]), o(0.05));                                  // 顴骨與咬肌
    });
    // ---- 下顎 ----
    H.add(P.chain([hc(0, -0.068, 0.05, 0.052), hc(0, -0.082, 0.22, 0.04), hc(0, -0.08, 0.38, 0.03), hc(0, -0.074, 0.435, 0.024)]), j(0.04));
    [-1, 1].forEach(function (s) { H.add(E(s * 0.062, -0.04, 0.045, [0.03, 0.05, 0.055]), j(0.04)); });
    H.add(E(0, -0.105, 0.12, [0.05, 0.035, 0.1]), j(0.04, { color: throatCol }));
    // ---- 挖空：嘴縫（兩側開到嘴角）、掀起的上唇（露出牙齦）、眼窩 ----
    H.add(E(0, -0.036, 0.275, [0.078, 0.0145, 0.215]), { bone: 'head', mat: 'maw', sub: true, k: 0.008, noSkin: true });
    [-1, 1].forEach(function (s) {
      H.add(E(s * 0.058, -0.018, 0.36, [0.02, 0.02, 0.095]), { bone: 'head', mat: 'gum', sub: true, k: 0.01, noSkin: true });
      H.add(P.sphere(hp(s * 0.05, 0.068, 0.176), hr(0.0185)), { bone: 'head', mat: 'lid', sub: true, k: 0.01, noSkin: true });
    });
    // ---- 頰毛：兩頰蓬開的一大片，再加往後下方炸開的三束 ----
    [-1, 1].forEach(function (s) {
      H.add(E(s * 0.098, -0.012, 0.0, [0.05, 0.085, 0.085], [0, 0, s * 0.25]), mn('head', 0.05));
      H.add(P.cone(hp(s * 0.09, -0.01, 0.06), hp(s * 0.175, -0.07, -0.05), hr(0.05), 0.012), mn('head', 0.04));
      H.add(P.cone(hp(s * 0.085, -0.05, 0.05), hp(s * 0.15, -0.15, -0.03), hr(0.05), 0.012), mn('head', 0.04));
      H.add(P.cone(hp(s * 0.06, -0.08, 0.02), hp(s * 0.09, -0.2, -0.02), hr(0.048), 0.012), mn('head', 0.04, { color: throatCol }));
    });
    // ---- 耳朵：高、尖、往外張；耳殼朝前外側 ----
    [-1, 1].forEach(function (s) {
      var eb = 'ear' + (s < 0 ? 'L' : 'R'), base = hp(s * 0.072, 0.125, -0.01), tip = hp(s * 0.112, 0.262, -0.05), mid = lerp3(base, tip, 0.42);
      var rot = [HA - 0.15, s * 0.55, -s * 0.25];
      H.add(P.ellipsoid(mid, hr([0.047, 0.07, 0.02]), rot), o(0.03, { bone: eb, soft: 0.015 }));
      H.add(P.cone(lerp3(base, tip, 0.45), tip, hr(0.03), 0.007), o(0.025, { bone: eb, soft: 0.015 }));
      H.add(P.ellipsoid(add(mid, [s * 0.008, -0.004, 0.019]), hr([0.031, 0.052, 0.014]), rot), { bone: eb, mat: 'earIn', sub: true, k: 0.008, noSkin: true });
    });
    // ---- 頸背豎起來的鬃毛 ----
    for (i = 0; i < 4; i++) {
      var t = i / 3, p = lerp3([0, 2.07, -0.02], hp(0, 0.1, -0.09), t), off = (i % 2 ? -1 : 1) * 0.022;
      H.add(P.cone([off * 0.4, p[1] - 0.03, p[2] + 0.03], [off, p[1] + 0.07, p[2] - 0.08], 0.055 - i * 0.004, 0.012), mn(i < 3 ? 'neck' : 'head', 0.05));
    }
    H.build();
    return H;
  }

  /* ==================================================================== 五官：眼睛、鼻頭、牙齦、牙齒、舌頭 */
  function buildFace() {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.0072, soft: 0.015, matSoft: 0.003, aoScale: 0.04, aoAmt: 0.8, dispMax: 0.003 })));
    var E = function (x, u, f, r) { return P.ellipsoid(hp(x, u, f), hr(r), HR); };
    var hd = function (mat, k) { return { bone: 'head', mat: mat, k: k || 0 }; }, jw = function (mat, k) { return { bone: 'jaw', mat: mat, k: k || 0 }; };
    var tooth = function (bone, a, b, r) { F.add(P.cone(a, b, hr(r), 0.003), { bone: bone, mat: 'tooth', k: 0.002 }); };
    // 眼睛：黃色的虹膜帶一點微光，瞳孔略朝外
    [-1, 1].forEach(function (s) {
      F.add(P.sphere(hp(s * 0.0485, 0.067, 0.166), hr(0.0128)), hd('eye'));
      F.add(P.sphere(hp(s * 0.0505, 0.067, 0.1805), hr(0.0058)), hd('pupil', 0.001));
    });
    // 鼻頭：濕亮的黑色，兩個鼻孔、中間一道溝
    F.add(E(0, 0.012, 0.487, [0.03, 0.025, 0.024]), hd('nose'));
    [-1, 1].forEach(function (s) { F.add(P.sphere(hp(s * 0.0135, 0.008, 0.508), hr(0.0085)), { bone: 'head', mat: 'pupil', sub: true, k: 0.004 }); });
    F.add(P.cone(hp(0, 0.0, 0.512), hp(0, -0.02, 0.5), hr(0.004), hr(0.004)), { bone: 'head', mat: 'pupil', sub: true, k: 0.003 });
    // 牙齦
    [-1, 1].forEach(function (s) {
      F.add(E(s * 0.037, -0.024, 0.345, [0.0125, 0.011, 0.105]), hd('gum'));
      F.add(E(s * 0.03, -0.061, 0.31, [0.011, 0.009, 0.1]), jw('gum'));
    });
    F.add(E(0, -0.024, 0.447, [0.036, 0.011, 0.016]), hd('gum', 0.004));
    F.add(E(0, -0.063, 0.412, [0.028, 0.009, 0.014]), jw('gum', 0.004));
    // 上排：獠牙、門齒、前臼齒與裂齒
    [-1, 1].forEach(function (s) {
      tooth('head', hp(s * 0.036, -0.026, 0.428), hp(s * 0.039, -0.09, 0.436), 0.0115);
      [[0.041, 0.385, 0.02, 0.007], [0.044, 0.345, 0.022, 0.008], [0.046, 0.3, 0.026, 0.0095], [0.048, 0.25, 0.024, 0.011], [0.05, 0.2, 0.016, 0.011]].forEach(function (q) {
        tooth('head', hp(s * q[0], -0.026, q[1]), hp(s * q[0], -0.026 - q[2], q[1] + 0.004), q[3]);
      });
      tooth('jaw', hp(s * 0.027, -0.064, 0.402), hp(s * 0.03, -0.01, 0.412), 0.0105);
      [[0.032, 0.36, 0.016, 0.007], [0.034, 0.32, 0.018, 0.008], [0.036, 0.275, 0.02, 0.009], [0.038, 0.225, 0.018, 0.01]].forEach(function (q) {
        tooth('jaw', hp(s * q[0], -0.06, q[1]), hp(s * q[0], -0.06 + q[2], q[1]), q[3]);
      });
    });
    [-0.022, -0.011, 0, 0.011, 0.022].forEach(function (x) { tooth('head', hp(x, -0.028, 0.458 - Math.abs(x) * 0.3), hp(x, -0.05, 0.462 - Math.abs(x) * 0.3), 0.0062); });
    [-0.015, -0.005, 0.005, 0.015].forEach(function (x) { tooth('jaw', hp(x, -0.063, 0.428), hp(x, -0.044, 0.432), 0.0055); });
    // 舌頭
    F.add(E(0, -0.058, 0.26, [0.027, 0.011, 0.13]), jw('tongue'));
    F.build();
    return F;
  }

  /* ==================================================================== 手與腳 */
  var RF = [0.0205, 0.0215, 0.0205, 0.018];                 // 食指 → 小指的粗細
  /* 一隻手：自然垂著、手指半彎成爪狀張開，掌心朝內後方；手背有毛、掌心是深色的皮 */
  function hand(X, s) {
    var k = s < 0 ? 'L' : 'R', hb = 'ha' + k, W = sx(WR, s), f = unit(sub(W, sx(EL, s)));
    var n = [-s, 0, -0.45]; n = unit(sub(n, mul(f, dot(n, f))));          // 掌心的方向
    var t = mul(cross(f, n), -s);                                          // 拇指那一側（朝前）
    var hq = function (af, at, an) { return [W[0] + f[0] * af + t[0] * at + n[0] * an, W[1] + f[1] * af + t[1] * at + n[1] * an, W[2] + f[2] * af + t[2] * at + n[2] * an]; };
    var dirA = function (a) { return add(mul(f, Math.cos(a)), n, Math.sin(a)); };
    var fo = { bone: hb, mat: 'fur', color: furCol, disp: tinyFur }, dg = { bone: hb, mat: 'digit' };
    // 手腕：右手是一圈毛、左手剩一截撕破的袖口（都跟著前臂；末端以腕關節為中心，手腕怎麼轉都不會露餡）
    if (s > 0) {
      X.add(P.cone(add(W, f, -0.14), add(W, f, -0.005), 0.072, 0.064), { bone: 'el' + k, mat: 'mane', color: maneCol, disp: maneFine });
    } else {
      X.add(P.cone(add(W, f, -0.19), add(W, f, -0.03), 0.082, 0.076), { bone: 'el' + k, mat: 'cloth', color: clothCol, disp: fold });
      var rng = SG.rng(99);
      for (var q = 0; q < 6; q++) {
        var a = (q + rng() * 0.5) / 6 * TAU, len = 0.05 + rng() * 0.09, c = add(W, f, -0.03);
        X.add(P.box([c[0] + Math.sin(a) * 0.07, c[1] - len * 0.5 + 0.015, c[2] + Math.cos(a) * 0.07], [0.026, len * 0.5, 0.008], 0.006, [0, a, 0]), { bone: 'el' + k, mat: 'cloth', color: clothCol, k: 0.012 });
      }
    }
    X.add(P.cone(add(W, f, -0.06), add(W, f, 0.036), 0.056, 0.05), opt(fo, { k: 0.02 }));                 // 手腕
    X.add(P.cone(hq(0.035, 0.0, -0.016), hq(0.112, 0.0, -0.014), 0.042, 0.036), opt(fo, { k: 0.02 }));    // 手背（有毛）
    X.add(P.cone(hq(0.04, 0.024, 0.01), hq(0.112, 0.032, 0.008), 0.034, 0.03), { bone: hb, mat: 'pad', k: 0.02 });    // 手掌
    X.add(P.cone(hq(0.04, -0.022, 0.01), hq(0.108, -0.034, 0.008), 0.034, 0.028), { bone: hb, mat: 'pad', k: 0.02 });
    X.add(P.sphere(hq(0.05, 0.038, 0.022), 0.033), { bone: hb, mat: 'pad', k: 0.02 });                    // 拇指根的肉
    var LEN = [0.95, 1.0, 0.95, 0.8];
    for (var i = 0; i < 4; i++) {
      var rf = RF[i], at = 0.052 - i * 0.034, sp = (1.5 - i) * 0.14;
      var mcp = hq(0.13 - Math.abs(i - 1.3) * 0.006, at, -0.002);
      var dir = function (a) { return unit(add(mul(dirA(a), Math.cos(sp)), t, Math.sin(sp))); };
      X.add(P.cone(hq(0.03, at * 0.5, -0.004), mcp, 0.028, 0.024), opt(fo, { k: 0.02 }));                  // 掌骨
      var L = [0.062 * LEN[i], 0.044 * LEN[i], 0.034 * LEN[i]], C = [0.3 + i * 0.05, 0.55 + i * 0.05, 0.42], a = 0, p = mcp, pts = [pr(mcp, rf * 1.05)];
      for (var j = 0; j < 3; j++) { a += C[j]; p = add(p, dir(a), L[j]); pts.push(pr(p, rf * [0.98, 0.9, 0.8][j])); }
      X.add(P.chain(pts), opt(dg, { k: 0.008 }));
      X.add(P.sphere(pts[0], rf * 1.22), opt(fo, { k: 0.012 }));                                           // 指根的關節（手背這一面有毛）
      X.add(P.sphere(pts[1], rf * 1.08), opt(dg, { k: 0.008 }));
      X.add(P.sphere(pts[2], rf * 0.98), opt(dg, { k: 0.006 }));
      // 爪：從指尖的背面長出來，往掌心彎
      var back = dirA(a - PI / 2), c0 = add(add(pts[3], back, rf * 0.3), dir(a), -0.004);
      var c1 = add(c0, dir(a + 0.2), 0.036), c2 = add(c1, dir(a + 0.75), 0.034);
      X.add(P.chain([pr(c0, 0.0145), pr(c1, 0.0105), pr(c2, 0.005)]), { bone: hb, mat: 'claw', k: 0.004 });
    }
    // 拇指：往前內側張開
    var tb = [pr(hq(0.036, 0.04, 0.014), 0.03), pr(hq(0.074, 0.076, 0.03), 0.025), pr(hq(0.112, 0.094, 0.046), 0.021), pr(hq(0.14, 0.096, 0.058), 0.018)];
    X.add(P.chain(tb), opt(dg, { k: 0.01 }));
    X.add(P.sphere(tb[1], 0.027), opt(dg, { k: 0.008 }));
    var td = unit(sub(tb[3], tb[2])), tc0 = add(add(tb[3], n, -0.006), td, -0.004), tc1 = add(tc0, add(mul(td, 0.9), n, 0.25), 0.034), tc2 = add(tc1, add(mul(td, 0.55), n, 0.8), 0.03);
    X.add(P.chain([pr(tc0, 0.014), pr(tc1, 0.01), pr(tc2, 0.005)]), { bone: hb, mat: 'claw', k: 0.004 });
  }
  /* 一隻腳：蹠骨下半段、狼的腳掌（四趾張開、趾墊著地）與趾爪 */
  function foot(X, s) {
    var k = s < 0 ? 'L' : 'R', A = sx(AK, s), F = sx(FT, s);
    var fo = { mat: 'fur', color: furCol, disp: tinyFur };
    X.add(P.cone(lerp3(A, F, 0.5), add(F, [0, 0.015, -0.015]), 0.05, 0.052), opt(fo, { bone: 'ak' + k }));
    X.add(P.ellipsoid(add(F, [0, -0.012, 0.05]), [0.078, 0.05, 0.095]), opt(fo, { bone: 'ft' + k, k: 0.03 }));
    X.add(P.ellipsoid(add(F, [0, -0.058, 0.03]), [0.05, 0.027, 0.055]), { bone: 'ft' + k, mat: 'pad', k: 0.015 });         // 掌墊
    [-0.36, -0.12, 0.12, 0.36].forEach(function (a, i) {
      var d = [Math.sin(a), 0, Math.cos(a)], mid = i === 1 || i === 2 ? 1 : 0;
      var b0 = [F[0] + d[0] * 0.045, 0.062, F[2] + 0.085 + d[2] * 0.02];
      var b1 = [b0[0] + d[0] * (0.06 + 0.012 * mid), 0.046, b0[2] + d[2] * (0.06 + 0.012 * mid)];
      var b2 = [b0[0] + d[0] * (0.115 + 0.02 * mid), 0.031, b0[2] + d[2] * (0.115 + 0.02 * mid)];
      X.add(P.chain([pr(b0, 0.032), pr(b1, 0.03), pr(b2, 0.027)]), opt(fo, { bone: 'ft' + k, k: 0.012 }));
      X.add(P.sphere([b2[0], 0.02, b2[2] + 0.004], 0.019), { bone: 'ft' + k, mat: 'pad', k: 0.008 });                       // 趾墊
      var c0 = [b2[0] + d[0] * 0.012, 0.043, b2[2] + d[2] * 0.012], c1 = [b2[0] + d[0] * 0.05, 0.03, b2[2] + d[2] * 0.05], c2 = [b2[0] + d[0] * 0.078, 0.01, b2[2] + d[2] * 0.078];
      X.add(P.chain([pr(c0, 0.0145), pr(c1, 0.0105), pr(c2, 0.005)]), { bone: 'ft' + k, mat: 'claw', k: 0.004 });
    });
  }
  function buildExt() {
    var X = mats(rig(new SG.SDF.Model({ cell: 0.0098, soft: 0.02, matSoft: 0.005, aoScale: 0.05, dispMax: 0.015 })));
    [-1, 1].forEach(function (s) { hand(X, s); foot(X, s); });
    X.build();
    return X;
  }

  /* ==================================================================== 毛皮材質 */
  /* 怪物材質再加一段：沿著毛流（側面與正面往下、頂面往後）拉長的雜訊，畫出細毛的明暗與凹凸。
   * 三個投影方向各取一次雜訊貼圖（R = 多層雜訊：粗到細的毛束，B = 細毛），只作用在細節 A 的權重 > 0 的地方（毛皮）。 */
  var FUR_GLSL = [
    '  if (vD.x > 0.001) {',
    '    vec3 fp = vRest;',
    '    vec3 f1 = texture2D(uNoiseT, vec2(fp.z * 2.1, fp.y * 0.2)).rgb;',
    '    vec3 f2 = texture2D(uNoiseT, vec2(fp.x * 2.1, fp.z * 0.2)).rgb;',
    '    vec3 f3 = texture2D(uNoiseT, vec2(fp.x * 2.1, fp.y * 0.2)).rgb;',
    '    vec3 fs = f1 * w.x + f2 * w.y + f3 * w.z;',
    '    float fur = fs.r * 0.65 + fs.b * 0.35 - 0.5;',
    '    float fk = vD.x * vD.z;',
    '    gH += fur * 0.009 * fk;',
    '    gRough += fur * 0.08 * fk;',
    '    diffuseColor.rgb *= 1.0 + fur * 0.6 * fk;',
    '  }'
  ].join('\n');
  var TINT_LINE = 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uTint.rgb, uTint.a);';
  function furMat(o) {
    var m = SG.cmat.make(o), ob = m.onBeforeCompile;
    m.onBeforeCompile = function (sh) {
      ob(sh);
      sh.fragmentShader = sh.fragmentShader.replace(TINT_LINE, FUR_GLSL + '\n  ' + TINT_LINE);
    };
    m.customProgramCacheKey = function () { return 'cm|wolffur'; };
    return m;
  }

  /* 開發用：網址帶 ?lunge= / ?slash= / ?arm= 時，把表演姿勢固定住（檢查造型） */
  var DEV = (function () {
    var q = SG.qs, l = q.get('lunge'), s = q.get('slash');
    return l || s ? { lunge: parseFloat(l) || 0, slash: parseFloat(s) || 0, arm: parseInt(q.get('arm'), 10) || 0 } : null;
  })();

  var def = kit.define('werewolf', {
    height: 2.4,
    // 命中球：第一顆（胸腔）是鎖定瞄準點
    hit: [['chest', 0.4, [0, 0.08, 0.06]], ['pelvis', 0.3, [0, 0.02, 0]], ['head', 0.2, hoff(0, 0.03, 0.2)],
      ['knL', 0.17, [0, -0.12, -0.1]], ['knR', 0.17, [0, -0.12, -0.1]], ['elL', 0.14, [0, -0.2, 0.06]], ['elR', 0.14, [0, -0.2, 0.06]]],
    stride: 1.75,
    mass: 1.4,
    margin: 2.0,
    faceCam: 0.4,
    dieDur: 2.0,
    actEvery: [7, 12],
    actDur: 2.6,
    actHit: 0.35,
    anchors: {
      mouth: ['head', hoff(0, -0.02, 0.5)],
      clawL: ['haL', [0.0, -0.27, 0.1]],
      clawR: ['haR', [0.0, -0.27, 0.1]],
      chest: ['chest', [0, 0.1, 0.26]],
      head: ['head', hoff(0, 0.05, 0.12)]
    },

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var M = buildBody(); lap('body');
      var H = buildHead(); lap('head');
      var F = buildFace(); lap('face');
      var X = buildExt(); lap('ext');
      var body = M.stats.tris;
      M.geometry = merge([M.geometry, H.geometry, F.geometry, X.geometry]);
      M.stats = { verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3, body: body, head: H.stats.tris, face: F.stats.tris, ext: X.stats.tris, ms: tm };
      def.model = M;
    },

    spawn: function () {
      var mat = furMat({ detA: 'flat', detB: 'burlap', scaleB: 9, bumpA: 0, bumpB: 0.004, rim: [0.08, 0.10, 0.15, 3.0] });
      var inst = def.model.instance(mat);
      inst.mesh.customDepthMaterial = SG.cmat.depth(mat);
      inst.mats = [mat];
      inst.props = [];
      return inst;
    },

    /* m.ph：步態相位、m.t：時間、m.moveK：0 = 停下、m.act / m.actT：仰天長嚎、m.kick：受擊、m.dieK：死亡進度
     * m.data.lunge / slash / slashArm：表演用的姿勢（見檔頭） */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, D = m.data || (m.data = {}), ph = m.ph, t = m.t, seed = m.seed || 0;
      var go = m.moveK === undefined ? 1 : m.moveK, sn = Math.sin(ph);
      var Lg = SG.clamp(DEV ? DEV.lunge : (D.lunge || 0), 0, 1), w = go * (1 - Lg);
      var sl = DEV ? DEV.slash : (D.slash || 0), slArm = DEV ? DEV.arm : (D.slashArm || 0);

      // ---- 腿：趾行的大步；身體在雙腳一前一後時最低 ----
      leg(B, 'L', ph, w); leg(B, 'R', ph + PI, w);
      B.root.position.y = -0.055 * sn * sn * w;
      B.pelvis.rotation.y = 0.11 * sn * w; B.pelvis.rotation.z = 0.04 * sn * w;
      // ---- 軀幹：前傾潛行、上半身反向扭轉、呼吸 ----
      var br = Math.sin(t * 1.7 + seed * 5);
      B.ribs.scale.set(1 + 0.022 * br, 1 + 0.012 * br, 1 + 0.03 * br);
      B.spine.rotation.x = 0.05 * go + 0.012 * br; B.spine.rotation.y = -0.07 * sn * w;
      B.chest.rotation.x = 0.03 * go - 0.012 * br; B.chest.rotation.y = -0.11 * sn * w; B.chest.rotation.z = -0.035 * sn * w;
      // ---- 手臂：與腿反向的大幅擺動，往前擺時手肘彎、爪微張 ----
      B.shL.rotation.x = 0.06 + 0.42 * sn * w; B.shL.rotation.z = -0.1;
      B.shR.rotation.x = 0.06 - 0.42 * sn * w; B.shR.rotation.z = 0.1;
      B.elL.rotation.x = -0.22 - 0.3 * Math.max(0, -sn) * w; B.elR.rotation.x = -0.22 - 0.3 * Math.max(0, sn) * w;
      B.haL.rotation.x = -0.12 + 0.2 * sn * w; B.haR.rotation.x = -0.12 - 0.2 * sn * w;
      // ---- 頭：壓低、左右嗅探，不時轉頭盯著鏡頭；耳朵偶爾抖一下；嘴微張喘氣 ----
      var lookW = sm(0.2, 0.7, 0.5 + 0.5 * Math.sin(t * 0.27 + seed * 9)), look = lookAngle(m) * lookW;
      var sniff = Math.sin(t * 0.63 + seed * 5) * 0.3 * (1 - lookW), nod = Math.sin(t * 5.6) * Math.max(0, Math.sin(t * 0.63 + seed * 5 + 1)) * (1 - lookW);
      B.neck.rotation.y = look * 0.4 + sniff * 0.5 + 0.05 * sn * w; B.head.rotation.y = look * 0.5 + sniff * 0.5;
      B.neck.rotation.x = 0.06 * go - 0.03 * Math.cos(2 * ph) * w; B.head.rotation.x = 0.04 + 0.035 * nod - 0.1 * lookW;
      B.head.rotation.z = 0.12 * Math.sin(t * 0.41 + seed * 3) * (1 - lookW);
      B.jaw.rotation.x = 0.05 + 0.035 * (0.5 + 0.5 * Math.sin(t * 3.4));
      B.earL.rotation.z = 0.25 * Math.pow(Math.max(0, Math.sin(t * 0.9 + seed * 7)), 14);
      B.earR.rotation.z = -0.25 * Math.pow(Math.max(0, Math.sin(t * 0.74 + seed * 11)), 14);
      // ---- 尾巴：隨步伐左右擺，波動往尾端傳 ----
      for (var i = 1; i <= 3; i++) {
        var bt = B['tail' + i];
        bt.rotation.y = -(0.1 + 0.05 * i) * Math.sin(ph - i * 0.7) * w + 0.07 * Math.sin(t * 0.8 - i * 0.6);
        bt.rotation.x = 0.03 * Math.sin(t * 0.9 - i * 0.5);
      }

      // ---- 特殊動作：仰天長嚎（蹲低蓄力 → 挺胸仰頭、雙臂往兩側張開 → 收回） ----
      if (m.act === 1) {
        var k = m.actT, cr = sm(0, 0.24, k) * (1 - sm(0.27, 0.42, k)), up = sm(0.28, 0.46, k) * (1 - sm(0.8, 1, k));
        var quiv = Math.sin(t * 23) * up;
        crouch(B, 0.13 * cr);
        B.spine.rotation.x += 0.28 * cr - 0.22 * up; B.chest.rotation.x += 0.16 * cr - 0.3 * up;
        B.neck.rotation.x += 0.1 * cr - 0.55 * up; B.head.rotation.x += 0.15 * cr - 0.62 * up;
        B.neck.rotation.y *= 1 - up; B.head.rotation.y *= 1 - up; B.head.rotation.z *= 1 - up;
        B.jaw.rotation.x = SG.lerp(B.jaw.rotation.x, 0.5, up) + 0.03 * quiv;
        B.ribs.scale.z += 0.05 * cr + 0.03 * up;
        ['L', 'R'].forEach(function (q, j) {
          var s = j ? 1 : -1;
          B['sh' + q].rotation.z += s * (0.12 * cr + 0.8 * up); B['sh' + q].rotation.x += -0.25 * cr + 0.3 * up;
          B['el' + q].rotation.x += -0.5 * cr - 0.75 * up; B['el' + q].rotation.z += s * 0.25 * up;
          B['ha' + q].rotation.x += -0.2 * cr - 0.55 * up + 0.04 * quiv;
        });
        B.tail1.rotation.x -= 0.45 * up; B.tail2.rotation.x -= 0.2 * up;
        B.earL.rotation.x = 0.35 * up; B.earR.rotation.x = 0.35 * up;
      }
      // ---- 表演：撲擊衝刺 ----
      if (Lg > 0) {
        var bob = Math.sin(t * 13);
        B.root.rotation.x += 0.22 * Lg; B.root.position.y -= 0.16 * Lg;
        B.spine.rotation.x += 0.42 * Lg; B.chest.rotation.x += 0.3 * Lg;
        B.neck.rotation.x -= 0.5 * Lg; B.head.rotation.x -= 0.38 * Lg;
        B.neck.rotation.y *= 1 - Lg; B.head.rotation.y *= 1 - Lg; B.head.rotation.z *= 1 - Lg;
        B.jaw.rotation.x = SG.lerp(B.jaw.rotation.x, 0.48, Lg);
        B.hipL.rotation.x += (-1.15 + 0.12 * bob) * Lg; B.knL.rotation.x += 0.95 * Lg; B.akL.rotation.x += -0.45 * Lg; B.ftL.rotation.x += 0.35 * Lg;
        B.hipR.rotation.x += (0.38 - 0.12 * bob) * Lg; B.knR.rotation.x += 0.3 * Lg; B.akR.rotation.x += 0.4 * Lg; B.ftR.rotation.x += 0.4 * Lg;
        ['L', 'R'].forEach(function (q, j) {
          var s = j ? 1 : -1, r = B['sh' + q].rotation;
          r.x = SG.lerp(r.x, 0.95, Lg); r.z = SG.lerp(r.z, s * 0.42, Lg);
          B['el' + q].rotation.x = SG.lerp(B['el' + q].rotation.x, -0.5, Lg);
          B['ha' + q].rotation.x = SG.lerp(B['ha' + q].rotation.x, -0.5, Lg);
        });
        B.tail1.rotation.x -= 0.55 * Lg; B.tail2.rotation.x -= 0.15 * Lg;
        B.earL.rotation.x += 0.5 * Lg; B.earR.rotation.x += 0.5 * Lg;      // 耳朵往後貼
      }
      // ---- 表演：揮爪（舉臂蓄力 → 由外上往內下猛揮 → 收回） ----
      if (sl > 0) {
        var s2 = slArm ? -1 : 1, q2 = slArm ? 'L' : 'R';
        var wU = sm(0, 0.36, sl) * (1 - sm(0.4, 0.56, sl)), wD = sm(0.4, 0.56, sl) * (1 - sm(0.68, 1, sl));
        var mixr = function (b, ax, top, imp) { var r = b.rotation, v = r[ax]; r[ax] = v + (top - v) * wU + (imp - v) * wD; };
        mixr(B['sh' + q2], 'z', s2 * 2.15, -s2 * 0.4); mixr(B['sh' + q2], 'x', -0.35, -1.25);
        mixr(B['el' + q2], 'x', -0.95, -0.2); mixr(B['ha' + q2], 'x', -0.5, 0.25);
        B.chest.rotation.y += s2 * (0.38 * wU - 0.5 * wD); B.spine.rotation.y += s2 * (0.2 * wU - 0.28 * wD);
        B.chest.rotation.x += -0.1 * wU + 0.18 * wD; B.spine.rotation.x += 0.12 * wD;
        B.jaw.rotation.x = Math.max(B.jaw.rotation.x, 0.42 * Math.max(wU, wD));
      }
      // ---- 受擊：上身往後一仰、頭一甩 ----
      if (m.kick > 0) {
        var hs = seed < 0.5 ? -1 : 1;
        B.spine.rotation.x -= 0.16 * m.kick; B.chest.rotation.x -= 0.1 * m.kick; B.neck.rotation.x -= 0.15 * m.kick;
        B.head.rotation.x -= 0.12 * m.kick; B.head.rotation.z += hs * 0.35 * m.kick; B.head.rotation.y += hs * 0.2 * m.kick;
        B.shL.rotation.z -= 0.2 * m.kick; B.shR.rotation.z += 0.2 * m.kick;
      }
      // ---- 死亡：踉蹌、跪倒，再往一側倒下 ----
      if (m.dieK > 0) {
        var d = m.dieK, side = seed < 0.5 ? -1 : 1;
        var stag = sm(0, 0.2, d) * (1 - sm(0.28, 0.5, d)), kneel = sm(0.12, 0.5, d), fall = sm(0.42, 0.92, d);
        B.spine.rotation.x += -0.25 * stag + 0.3 * kneel - 0.2 * fall; B.chest.rotation.x += -0.15 * stag + 0.22 * kneel - 0.12 * fall;
        B.neck.rotation.x += -0.35 * stag + 0.3 * kneel; B.head.rotation.x += -0.2 * stag + 0.25 * kneel;
        B.head.rotation.z += side * (0.3 * stag + 0.3 * fall);
        B.jaw.rotation.x = SG.lerp(B.jaw.rotation.x, 0.3, kneel);
        B.shL.rotation.z -= 0.5 * stag + 0.25 * fall; B.shR.rotation.z += 0.5 * stag + 0.25 * fall;
        B.shL.rotation.x += 0.2 * kneel; B.shR.rotation.x += 0.2 * kneel;
        B.elL.rotation.x -= 0.4 * kneel; B.elR.rotation.x -= 0.4 * kneel;
        // 跪下：大腿直立、小腿與腳背貼地
        B.root.position.y -= 0.6 * kneel;
        ['L', 'R'].forEach(function (q) {
          B['hip' + q].rotation.x += 0.46 * kneel; B['kn' + q].rotation.x += 0.36 * kneel;
          B['ak' + q].rotation.x += 1.3 * kneel; B['ft' + q].rotation.x += 0.3 * kneel;
        });
        // 往一側倒下
        B.root.rotation.z = side * 1.42 * fall; B.root.position.y += 0.2 * fall;
        B.tail1.rotation.x += 0.2 * kneel;
      }
    }
  });

  /* 一條腿的步態：sw > 0 = 腿在前；lift = 往前收的那半個週期（離地） */
  function leg(B, k, p, w) {
    var sw = Math.sin(p), lift = Math.max(0, Math.cos(p)); lift = lift * lift * (3 - 2 * lift);
    var fw = Math.max(0, sw) * (1 - lift), bk = Math.max(0, -sw) * (1 - lift);
    B['hip' + k].rotation.x = (-0.42 * sw - 0.15 * lift) * w;
    B['kn' + k].rotation.x = (0.85 * lift - 0.12 * fw + 0.05 * bk) * w;
    B['ak' + k].rotation.x = (-0.55 * lift + 0.22 * bk) * w;
    B['ft' + k].rotation.x = (0.3 * lift - 0.5 * bk) * w;
  }
  /* 原地蹲低 d 公尺：髖、膝、跗關節依比例彎曲，腳掌留在原地 */
  function crouch(B, d) {
    B.root.position.y -= d;
    ['L', 'R'].forEach(function (q) {
      B['hip' + q].rotation.x -= 1.7 * d; B['kn' + q].rotation.x += 3.7 * d; B['ak' + q].rotation.x -= 2.0 * d;
    });
  }
  /* 往鏡頭方向的轉頭角度（相對於身體朝向） */
  function lookAngle(m) {
    var c = SG.cam.position, a = Math.atan2(c.x - (m.x || 0), c.z - (m.z || 0)) - (m.yaw || 0);
    a = ((a + PI) % TAU + TAU) % TAU - PI;
    return SG.clamp(a, -1.1, 1.1);
  }
})();
