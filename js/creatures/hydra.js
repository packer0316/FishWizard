/* 九頭蛇（希臘神話的勒拿九頭蛇，原創造型）：沒有翅膀的沼澤巨獸。含尾巴全長約 10 公尺、肩高約 2 公尺，抬起的頭最高約 4.7 公尺。
 * 身體像巨蜥與鱷魚的混合：低伏、寬厚的軀幹，四條往外撐的粗短腿，背上兩排低矮的骨板，一條拖在地上的粗尾巴（尾脊一排三角骨板）。
 * 肩上隆起一團肉丘，九條蛇一般的 S 形脖子從那裡成扇形長出來：中間那條最粗最長，兩側逐漸變短變細，前後錯成兩排、高低各不相同。
 * 頭是毒蛇式的扁寬三角形：眉骨突出、後腦一排往後掠的短骨刺、上唇兩根長毒牙；嘴縫裡透出毒綠色的微光，眼睛是發亮的淡黃綠色。
 * 背面是墨綠近黑的鱗片，帶橄欖色的橫斑；腹面與脖子的下側是病態的淡黃綠色橫向腹甲；腳與肚子底下沾著乾掉的泥。
 *
 * 頭的編號（表演用）：0 = 正中央（最大）；之後依離中央由近到遠、左右交替：
 *   1 左內、2 右內、3 左、4 右、5 左、6 右、7 左外、8 右外（左 = -x）。def.headCount = 9。
 *
 * 做法：
 *   身體  一個粗格點的 SDF 模型：軀幹、四肢、尾巴、九條脖子（圓錐鏈，跟肩上的肉丘平滑融合）、骨板。
 *   腳    四隻腳掌與前臂、小腿的下半另外用細格點雕（buildFeet）；爪子不進雕塑，是沿著弧線拉出來的曲面（talon），尖端才不會被格點磨掉。
 *   頭    只雕一次（細格點、放在原點的「頭部局部座標」：原點 = 頭頸關節、+z = 吻端、+y = 頭頂），
 *         建好後把頂點複製九份，各自「縮放 + 旋轉 + 平移」到九條脖子的末端，蒙皮索引改寫成那顆頭自己的骨頭（hdN / jwN）。
 *   最後全部合併成一個蒙皮網格（一次繪製）。
 *
 * 骨架：root / hips / spine / chest / ribs、四條腿各 3 節（肩肘腕／髖膝踝，腕與踝帶著整個腳掌）＋四根腳趾各 2 節、尾巴 5 節、每條脖子 4 節（nN_0..nN_3）＋ 頭 hdN ＋ 下顎 jwN。
 *
 * 腿：腳踩在地上不動、身體從腳上面走過去（gait 決定每隻腳現在踩在哪，solveLeg 反推肩肘／髖膝的角度）。離地是腳跟先起、趾最後離地。
 *
 * 動作：m.act / m.actT = 九首齊嘯（0→0.3 蓄勢後收、0.3→0.8 扇形張開嘶吼、0.8→1 收回）。
 * 表演用的欄位（陣列可以不存在，元素沒有值就當成 0）：
 *   m.data.hs[i]  0..1  第 i 顆頭的攻擊進度（0→0.35 往後收、0.35→0.5 往前下方竄出並張大嘴、0.5→1 停住再收回）
 *   m.data.hy[i]  弧度  第 i 顆頭額外的水平轉向（約 ±0.9；分配到脖子各節與頭，加起來剛好是這個角度；正值 = 轉向 +x，也就是偶數編號那一側）
 *                       要讓第 i 顆頭對準世界座標的目標：hy = 繞回 ±π( atan2(tx - m.x, tz - m.z) - m.yaw ) - def.headYaw[i]
 *   m.data.down   0..1  癱倒在地（跟死亡的姿勢一樣，但還沒化成灰）：九顆頭都斬完、轉盤還在轉的那段時間
 *   m.data.hk[i]  0..1  第 i 顆頭被斬落的進度（頭縮掉、露出暗紅的斷面，脖子癱軟垂下；1 = 不再有任何動作）
 * def.headYaw[i] = 靜止時第 i 顆頭的朝向（相對於身體正前方，弧度；+ = 往 +x）。
 * 掛點：mouth0..8（吻端）、head0..8（顱骨中心）、chest（胸口）、tail（尾端）。
 * def.headProp(m, i) = 一顆「斬落的頭」（表演用）：跟第 i 顆頭同一個模型、同樣的材質，擺在牠此刻的位置與朝向，
 *                      之後由表演自己移動它（石化、溶掉…）；用完把 visible 設成 false 就還回池子裡。
 *                      userData.pivot = 顱骨中心（局部座標，翻滾時繞著它轉）、userData.u = 材質的 uniforms。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3;
  var PI = Math.PI, TAU = PI * 2;
  var sm = function (a, b, x) { return SG.smooth(a, b, x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var c01 = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };

  /* ---------- 向量小工具 ---------- */
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function mix3(a, b, t, out) { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; }
  function segDist(p, a, b) {
    var bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
    var t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t;
    px -= bx * t; py -= by * t; pz -= bz * t;
    return Math.sqrt(px * px + py * py + pz * pz);
  }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }

  /* ====================================================================
   * 九條脖子的中心線：[x, y, z, 半徑] × 5（脖根 → 三個關節 → 頭頸關節）。右側（+x）的四條；左側鏡射後再加一點不對稱。
   * 前後錯成兩排：中央、第 2、第 4 圈在後排（高）、第 1、第 3 圈在前排（往前探、較低）。
   * ==================================================================== */
  var HEADS = 9, HR0 = 0.25;                                 // HR0 = 頭部局部座標裡脖子末端的半徑（頭的縮放 = 末端半徑 / HR0）
  var NK_C = [[0, 2.20, 1.35, 0.50], [0, 3.02, 1.98, 0.39], [0, 3.95, 1.72, 0.32], [0, 4.62, 2.12, 0.27], [0, 4.74, 2.72, 0.25]];
  var NK_R = [
    [[0.40, 2.10, 1.85, 0.44], [0.80, 2.50, 2.58, 0.35], [1.02, 3.26, 2.78, 0.29], [1.08, 3.84, 3.04, 0.245], [1.00, 3.88, 3.58, 0.225]],
    [[0.64, 2.15, 1.25, 0.42], [1.24, 2.98, 1.14, 0.33], [1.76, 3.74, 1.40, 0.275], [1.94, 4.28, 1.88, 0.23], [1.84, 4.36, 2.42, 0.21]],
    [[0.84, 1.90, 1.70, 0.38], [1.54, 2.04, 2.32, 0.30], [2.04, 2.54, 2.76, 0.25], [2.24, 3.00, 3.16, 0.21], [2.16, 3.00, 3.64, 0.195]],
    [[0.90, 1.95, 1.00, 0.36], [1.76, 2.40, 0.82, 0.28], [2.46, 3.02, 1.06, 0.235], [2.78, 3.50, 1.52, 0.195], [2.72, 3.56, 2.02, 0.18]]
  ];
  var RANK = [0, 1, 1, 2, 2, 3, 3, 4, 4], SIDE = [1, -1, 1, -1, 1, -1, 1, -1, 1];
  // 每條脖子頂端額外的位移（由脖根往上線性加上去）：左右才不會像照鏡子
  var NK_D = [[0.08, 0, 0], [-0.05, 0.34, -0.30], [0.05, -0.12, 0.12], [-0.15, -0.10, -0.10], [0, 0.10, -0.08], [-0.04, 0.34, -0.12], [0.06, -0.14, 0.14], [-0.25, -0.20, 0], [0.04, 0.16, -0.12]];
  var UP = [0, 1, 0], HUB = [0, 2.0, 1.4];
  var JAW_L = [0, -0.085, 0.07], MOUTH_L = [0, -0.07, 1.04], SKULL_L = [0, 0.03, 0.32];      // 頭部局部座標：下顎的軸、吻端、顱骨中心

  /* Catmull-Rom：通過 b、c 之間的中點（四個分量一起算） */
  function crMid(a, b, c, d) { return [0, 1, 2, 3].map(function (q) { return (-a[q] + 9 * b[q] + 9 * c[q] - d[q]) / 16; }); }
  var NECK = [];
  (function () {
    for (var i = 0; i < HEADS; i++) {
      var rk = RANK[i], s = SIDE[i], src = rk ? NK_R[rk - 1] : NK_C, D = NK_D[i], k;
      var ctl = src.map(function (q, j) { return [q[0] * s + D[0] * j / 4, q[1] + D[1] * j / 4, q[2] + D[2] * j / 4, q[3]]; });
      // 左右也帶一點蛇形：前排（奇數圈）先往外再往內、後排相反，從正面、背面看才不會像九根直直的手指
      var hv0 = sub(ctl[4], ctl[0]), h0 = norm([hv0[0], 0, hv0[2] || 1e-3]), sg = (rk ? rk % 2 ? 1 : -1 : -0.5) * s, LAT = [0, 0.2, -0.15, 0.08, 0];
      ctl.forEach(function (q, j) { q[0] += h0[2] * LAT[j] * sg; q[2] -= h0[0] * LAT[j] * sg; });
      // 細分：每一節骨頭切成兩段圓錐，五個控制點連成一條平滑的 S 形
      var ex = function (a, b) { return [0, 1, 2, 3].map(function (q) { return 2 * a[q] - b[q]; }); };
      var pts = [];
      for (k = 0; k < 4; k++) {
        pts.push(ctl[k]);
        pts.push(crMid(k ? ctl[k - 1] : ex(ctl[0], ctl[1]), ctl[k], ctl[k + 1], k < 3 ? ctl[k + 2] : ex(ctl[4], ctl[3])));
      }
      pts.push(ctl[4]);
      var NSG = pts.length - 1, T = [], V = [], S = [0], L = [];
      for (k = 0; k < NSG; k++) { var dv = sub(pts[k + 1], pts[k]); L.push(len(dv)); T.push(norm(dv)); S.push(S[k] + L[k]); }
      // 腹面的方向：脖根朝前（略朝外），沿著脖子一段一段投影到垂直於切線的平面上（頂端往前伸的那一段就會朝下）
      var v0 = [s * 0.15 * (rk ? 1 : 0), -0.25, 1];
      for (k = 0; k < NSG; k++) { v0 = norm(sub(v0, mul(T[k], dot(v0, T[k])))); V.push(v0); }
      var J = ctl[4].slice(0, 3), hv = sub(J, ctl[0]), h = norm([hv[0], 0, hv[2]]);
      var d = norm([T[NSG - 1][0] * 0.6, T[NSG - 1][1] - 0.2, T[NSG - 1][2]]);     // 頭的朝向：順著最後一段，略往下、少往外
      var X = norm(cross(UP, d)), U = cross(d, X), hs = ctl[4][3] / HR0;
      var o = rk ? norm([J[0] - HUB[0], 0, J[2] - HUB[2]]) : norm([0.5, 0, 0.87]);
      var avgR = (ctl[0][3] + ctl[4][3]) * 0.5;
      NECK.push({
        i: i, rank: rk, side: s, ctl: ctl, pts: pts, n: NSG, T: T, V: V, S: S, L: L, J: J, hs: hs, d: d, X: X, U: U,
        yaw0: Math.atan2(d[0], d[2]),                       // 靜止時頭朝向的方位（相對於身體正前方，弧度；+ = 往 +x）
        A: [h[2], -h[0]],                                   // 俯仰軸（水平，垂直於脖子的走向）：正角度 = 往前倒
        O: [o[2], -o[0]],                                   // 癱軟時往外倒的軸
        scute: Math.max(0.2, 0.64 * avgR),                  // 腹甲每一片的長度
        b: ['n' + i + '_0', 'n' + i + '_1', 'n' + i + '_2', 'n' + i + '_3'], hd: 'hd' + i, jw: 'jw' + i,
        w: 0.5 + 0.047 * ((i * 7) % 9), p0: i * 2.399, delay: 0.008 * ((i * 5) % 9),
        dieT: 0.08 + 0.1 * (4 - rk), limpK: 1 - 0.1 * rk
      });
    }
  })();
  /* 頭部局部座標 → 模型座標的位移（相對於頭頸關節） */
  function hx(K, v) { return [(K.X[0] * v[0] + K.U[0] * v[1] + K.d[0] * v[2]) * K.hs, (K.X[1] * v[0] + K.U[1] * v[1] + K.d[1] * v[2]) * K.hs, (K.X[2] * v[0] + K.U[2] * v[1] + K.d[2] * v[2]) * K.hs]; }

  /* ---------- 尾巴的中心線：[x, y, z, 半徑, 骨名] ---------- */
  var TP = [[0, 1.50, -1.95, 0.66, 'hips'], [0, 1.36, -2.65, 0.55, 'tail1'], [0, 1.02, -3.50, 0.43, 'tail2'], [0, 0.70, -4.35, 0.32, 'tail3'],
    [0, 0.46, -5.20, 0.22, 'tail4'], [0, 0.30, -5.95, 0.135, 'tail5'], [0, 0.20, -6.50, 0.06]];
  /* ---------- 軀幹 → 尾巴的中心線（側視，x = 0）：[y, z, 半徑]；給顏色、腹甲用。第一段沿著胸口往上，所以胸前也算腹面 ---------- */
  var CL = [[2.30, 1.90, 0.60], [1.60, 1.00, 0.95], [1.45, -0.15, 0.98], [1.50, -1.40, 0.82]].concat(TP.slice(1).map(function (q) { return [q[1], q[2], q[3]]; }));
  var CLB = ['chest', 'chest', 'spine', 'hips', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail5'];
  var CLS = [0], CLP = [0];
  (function () {
    var s = 0, ph = 0;
    for (var i = 0; i < CL.length - 1; i++) {
      var a = CL[i], b = CL[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      s += l; ph += l / Math.max(0.2, 0.3 * (a[2] + b[2]) * 0.5);
      CLS.push(s); CLP.push(ph);
    }
  })();
  var Q = { cy: 0, cz: 0, ty: 0, tz: 0, r: 0, s: 0, ph: 0, cos: 0 };
  /* 最近的中心線點；Q.cos = 這一點在「下方」的程度（1 = 正腹面、-1 = 正背面） */
  function clq(x, y, z) {
    var best = 1e9, bi = 0, bt = 0, i, a, b, dy, dz, t;
    for (i = 0; i < CL.length - 1; i++) {
      a = CL[i]; b = CL[i + 1]; dy = b[0] - a[0]; dz = b[1] - a[1];
      t = ((y - a[0]) * dy + (z - a[1]) * dz) / (dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
      var py = a[0] + dy * t - y, pz = a[1] + dz * t - z, d = py * py + pz * pz;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    a = CL[bi]; b = CL[bi + 1]; dy = b[0] - a[0]; dz = b[1] - a[1];
    var l = Math.sqrt(dy * dy + dz * dz);
    Q.cy = a[0] + dy * bt; Q.cz = a[1] + dz * bt; Q.ty = dy / l; Q.tz = dz / l;
    Q.r = a[2] + (b[2] - a[2]) * bt; Q.s = CLS[bi] + l * bt; Q.ph = CLP[bi] + (CLP[bi + 1] - CLP[bi]) * bt;
    var qy = y - Q.cy, qz = z - Q.cz;
    Q.cos = (qy * Q.tz - qz * Q.ty) / (Math.sqrt(x * x + qy * qy + qz * qz) + 1e-6);
    return Q;
  }
  /* 脖子：最近的中心線點。Q.cos = 在腹面的程度、Q.s = 由脖根算起的弧長、Q.ph = 腹甲相位 */
  function nq(K, x, y, z) {
    var Pn = K.pts, best = 1e9, bk = 0, bt = 0, k, a, b, dx, dy, dz, t, px, py, pz, d;
    for (k = 0; k < K.n; k++) {
      a = Pn[k]; b = Pn[k + 1]; dx = b[0] - a[0]; dy = b[1] - a[1]; dz = b[2] - a[2];
      t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
      px = x - a[0] - dx * t; py = y - a[1] - dy * t; pz = z - a[2] - dz * t; d = px * px + py * py + pz * pz;
      if (d < best) { best = d; bk = k; bt = t; }
    }
    a = Pn[bk]; b = Pn[bk + 1];
    px = x - lerp(a[0], b[0], bt); py = y - lerp(a[1], b[1], bt); pz = z - lerp(a[2], b[2], bt);
    var V = K.V[bk], vx = V[0], vy = V[1], vz = V[2], W, f;
    if (bt < 0.3 && bk > 0) { W = K.V[bk - 1]; f = 0.5 - bt / 0.6; vx += (W[0] - vx) * f; vy += (W[1] - vy) * f; vz += (W[2] - vz) * f; }
    else if (bt > 0.7 && bk < K.n - 1) { W = K.V[bk + 1]; f = (bt - 0.7) / 0.6; vx += (W[0] - vx) * f; vy += (W[1] - vy) * f; vz += (W[2] - vz) * f; }
    Q.cos = (px * vx + py * vy + pz * vz) / ((Math.sqrt(px * px + py * py + pz * pz) + 1e-6) * Math.sqrt(vx * vx + vy * vy + vz * vz));
    Q.s = K.S[bk] + K.L[bk] * bt; Q.ph = Q.s / K.scute; Q.r = lerp(a[3], b[3], bt);
    return Q;
  }

  /* ---------- 顏色 ---------- */
  var cD0 = SG.lin(0x18231b), cD1 = SG.lin(0x2c3d2b), cOl = SG.lin(0x55613a), cSide = SG.lin(0x435033);   // 夜景裡太深會只剩剪影
  var cB0 = SG.lin(0xa3a47a), cB1 = SG.lin(0x6c7049), cMud = SG.lin(0x4a4436), cHornA = SG.lin(0x1c1d16), cHornB = SG.lin(0x6a6850), cPlA = SG.lin(0x10160f), cPlB = SG.lin(0x353a2a), cFlesh = SG.lin(0x47100d), cClA = SG.lin(0x100e0a), cClB = SG.lin(0x857b5e);
  var TMP = [0, 0, 0];
  /* 鱗片的底色：背面墨綠斑駁＋橄欖色橫斑 → 側面較淺 → 腹面淡黃綠的橫甲（接縫較暗）；用 Q（clq / nq 的結果） */
  function scaleCol(x, y, z, bandLen, seedK, out, v0, v1) {
    var n = N3(x * 1.3 + 3, y * 1.3, z * 1.3) * 0.5 + 0.5, n2 = N3(x * 4.2, y * 4.2 + 7, z * 4.2);
    mix3(cD0, cD1, c01(n * 1.5 - 0.3 + n2 * 0.2), out);
    var band = sm(0.5, 0.9, 0.5 + 0.5 * Math.sin(Q.s * TAU / bandLen + seedK + n * 3.2 + n2 * 0.8)) * sm(0.15, -0.45, Q.cos);
    mix3(out, cOl, band * 0.6, out);
    var ven = sm(v0, v1, Q.cos), side = sm(-0.45, 0.3, Q.cos);
    mix3(out, cSide, side * (1 - ven) * 0.5, out);
    if (ven > 0) {
      var f = Q.ph - Math.floor(Q.ph), seam = 1 - sm(0, 0.16, Math.min(f, 1 - f)), sd = 1 - 0.5 * seam;
      mix3(cB0, cB1, c01(n * 1.3 - 0.15), TMP);
      mix3(TMP, cSide, sm(0.55, 0.9, 0.5 + 0.5 * Math.sin(Q.s * TAU / (bandLen * 1.3) + seedK * 2.3 + n2)) * 0.55, TMP);      // 腹面每隔一段有一道深色橫帶
      TMP[0] *= sd; TMP[1] *= sd; TMP[2] *= sd;
      mix3(out, TMP, ven, out);
    }
  }
  function mud(x, y, z, out, top) {
    var g = sm(top, 0.08, y) * (0.45 + 0.55 * (N3(x * 3 + 5, y * 3, z * 3) * 0.5 + 0.5));
    if (g > 0) mix3(out, cMud, Math.min(1, g) * 0.75, out);
  }
  function trunkCol(x, y, z, out) { clq(x, y, z); Q.cos = lerp(Q.cos, Math.min(Q.cos, 0.2), sm(1.65, 2.15, y)); scaleCol(x, y, z, 1.35, x * 0.8, out, 0.42, 0.76); mud(x, y, z, out, 0.95); }
  function neckCol(K) {
    var J = K.J, Tl = K.T[K.n - 1];
    return function (x, y, z, out) {
      nq(K, x, y, z); Q.cos = lerp(Math.min(Q.cos, 0.3), Q.cos, sm(0.2, 0.9, Q.s));
      scaleCol(x, y, z, 0.8 + 0.06 * K.i, K.i * 1.7, out, 0.6, 0.86);
      // 脖子末端的圓頂平常藏在頭裡面；頭被斬落（縮掉）之後露出來，就是暗紅色的斷面
      var e = (x - J[0]) * Tl[0] + (y - J[1]) * Tl[1] + (z - J[2]) * Tl[2];
      if (e > 0.01) mix3(out, cFlesh, sm(0.01, 0.07, e), out);
    };
  }
  function limbCol(x, y, z, out) {
    var n = N3(x * 2.3 + 11, y * 2.3, z * 2.3) * 0.5 + 0.5;
    mix3(cD0, cD1, c01(n * 1.6 - 0.25), out);
    mix3(out, cSide, sm(0.2, 0.9, N3(x * 5, y * 5 + 3, z * 5) * 0.5 + 0.5) * 0.3, out);
    mud(x, y, z, out, 0.8);
  }
  /* 骨板、骨刺：基部深、頂端是風化的骨色 */
  function hornCol(base, L, c0, c1) {
    c0 = c0 || cHornA; c1 = c1 || cHornB;
    return function (x, y, z, out) {
      var k = c01(Math.sqrt((x - base[0]) * (x - base[0]) + (y - base[1]) * (y - base[1]) + (z - base[2]) * (z - base[2])) / L);
      mix3(c0, c1, Math.pow(k, 1.3), out);
    };
  }

  /* ---------- 四條腿的關節（右側；左側鏡射）與腳趾 ---------- */
  var LF = [[1.0, 1.5, 1.05], [1.5, 0.86, 0.80], [1.58, 0.2, 1.14]];            // 肩、肘、腕
  var LH = [[0.92, 1.45, -1.35], [1.46, 0.9, -0.92], [1.56, 0.2, -1.44]];       // 髖、膝、踝
  /* 一根腳趾：b0 趾根、d 方向（水平）、L = [第一節, 第二節] 長、R 粗細。趾節中間拱起來、趾尖往下壓；
   * 爪順著最後一節的方向接出去，越往爪尖彎得越多（月牙），長度取到爪尖剛好碰地 */
  function toe(b0, d, L, R, names) {
    var b1 = [b0[0] + d[0] * L[0], b0[1] + 0.03, b0[2] + d[2] * L[0]], b2 = [b1[0] + d[0] * L[1], b0[1] - 0.008, b1[2] + d[2] * L[1]];
    var y0 = b2[1] + R * 0.04, a0 = Math.atan2(b2[1] - b1[1], L[1]), N = 8, x = 0, y = 0, q = [[0, 0]], claw = [], i, a, z;
    for (i = 0; i < N; i++) { a = 1.3 * Math.pow((i + 0.5) / N, 1.35) - a0; x += Math.cos(a); y += Math.sin(a); q.push([x, y]); }
    z = (y0 - 0.012) / y;
    for (i = 0; i <= N; i++) claw.push([b2[0] + d[0] * q[i][0] * z, y0 - q[i][1] * z, b2[2] + d[2] * q[i][0] * z, Math.max(0.005, R * 0.6 * (1 - Math.pow(i / N, 1.6)))]);
    return { b0: b0, b1: b1, b2: b2, claw: claw, c2: claw[N].slice(0, 3), R: R, d: d, a: Math.atan2(d[0], d[2]), names: names };
  }
  function toesOf(s) {
    var k = s < 0 ? 'L' : 'R', o = { f: [], h: [] };
    [[-0.52, 0.19, 0.15, 0.080], [-0.07, 0.23, 0.18, 0.088], [0.38, 0.23, 0.18, 0.087], [0.85, 0.19, 0.15, 0.078]].forEach(function (q, i) {
      var a = s * q[0], d = [Math.sin(a), 0, Math.cos(a)];
      o.f.push(toe([s * LF[2][0] + d[0] * 0.19, 0.115, LF[2][2] + 0.19 + d[2] * 0.19], d, [q[1], q[2]], q[3], ['dg' + (i + 1) + k, 'dt' + (i + 1) + k]));
    });
    [[-0.44, 0.21, 0.16, 0.082], [-0.02, 0.27, 0.2, 0.090], [0.40, 0.28, 0.21, 0.089], [0.84, 0.21, 0.16, 0.079]].forEach(function (q, i) {
      var a = s * q[0], d = [Math.sin(a), 0, Math.cos(a)];
      o.h.push(toe([s * LH[2][0] + d[0] * 0.19, 0.115, LH[2][2] + 0.25 + d[2] * 0.2], d, [q[1], q[2]], q[3], ['tf' + (i + 1) + k, 'tg' + (i + 1) + k]));
    });
    return o;
  }
  var TOES = { '-1': toesOf(-1), '1': toesOf(1) };

  /* ---------- 骨架 ---------- */
  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('hips', 'root', [0, 1.5, -1.3])
      .bone('spine', 'hips', [0, 1.5, -0.2])
      .bone('chest', 'spine', [0, 1.6, 0.9])
      .bone('ribs', 'chest', [0, 1.55, 0.9]);                // 呼吸時縮放胸腔（葉骨）
    for (var i = 1; i <= 5; i++) M.bone('tail' + i, i === 1 ? 'hips' : 'tail' + (i - 1), TP[i].slice(0, 3));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      var X = function (p) { return [s * p[0], p[1], p[2]]; };
      M.bone('sh' + k, 'chest', X(LF[0])).bone('el' + k, 'sh' + k, X(LF[1])).bone('pa' + k, 'el' + k, X(LF[2]))
        .bone('hp' + k, 'hips', X(LH[0])).bone('kn' + k, 'hp' + k, X(LH[1])).bone('ft' + k, 'kn' + k, X(LH[2]));
      TOES[s].f.forEach(function (t) { M.bone(t.names[0], 'pa' + k, t.b0).bone(t.names[1], t.names[0], t.b1); });
      TOES[s].h.forEach(function (t) { M.bone(t.names[0], 'ft' + k, t.b0).bone(t.names[1], t.names[0], t.b1); });
    });
    NECK.forEach(function (K) {
      for (var j = 0; j < 4; j++) M.bone(K.b[j], j ? K.b[j - 1] : 'chest', K.ctl[j].slice(0, 3));
      M.bone(K.hd, K.b[3], K.J).bone(K.jw, K.hd, add(K.J, hx(K, JAW_L)));
    });
    return M;
  }

  /* ==================================================================== 身體 */
  function mats(M) {
    return M.mat('scale', { color: cD0, rough: 0.5, det: 1, amt: 0.85, sheen: 0.05 })
      .mat('limb', { color: cD1, rough: 0.56, det: 1, amt: 0.9 })
      .mat('plate', { color: cHornA, rough: 0.6, det: 2, amt: 0.9 })
      .mat('claw', { color: cClA, rough: 0.34, det: 2, amt: 0.3 });
  }
  function buildBody() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.068, soft: 0.05, matSoft: 0.02, aoScale: 0.34, aoAmt: 0.9, dispMax: 0.05 })));

    /* 位移：大塊的起伏＋腹面的橫向甲片（中間隆起、接縫凹下） */
    var dc = [NaN, NaN, NaN, 0];
    function trunkDisp(x, y, z) {
      if (x === dc[0] && y === dc[1] && z === dc[2]) return dc[3];
      clq(x, y, z);
      var d = N3(x * 1.7, y * 1.7, z * 1.7) * 0.022 + N3(x * 5.5, y * 5.5, z * 5.5) * 0.006;
      var ven = sm(0.35, 0.7, Q.cos);
      if (ven > 0) { var f = Q.ph - Math.floor(Q.ph), e = Math.min(f, 1 - f); d += ven * (0.012 * Math.sqrt(Math.sin(PI * f)) - 0.016 * (1 - sm(0, 0.14, e))); }
      dc[0] = x; dc[1] = y; dc[2] = z; dc[3] = d;
      return d;
    }
    var lumpy = kit.bumpy(2.6, 0.014, 5);
    var body = function (o) { o.mat = 'scale'; o.color = trunkCol; o.disp = trunkDisp; o.soft = o.soft || 0.22; return o; };
    var i, j;

    // ---- 軀幹：寬而扁，肚子離地不高；胸前厚、腰略收、臀寬 ----
    M.add(P.ellipsoid([0, 1.60, 1.00], [1.12, 0.86, 1.05]), body({ bone: 'ribs' }));
    M.add(P.ellipsoid([0, 1.36, 1.72], [0.84, 0.60, 0.55]), body({ bone: 'ribs', k: 0.3 }));                    // 胸口
    M.add(P.ellipsoid([0, 1.40, -0.15], [1.22, 0.86, 1.25]), body({ bone: 'spine', k: 0.4, soft: 0.28 }));       // 腹
    M.add(P.ellipsoid([0, 1.50, -1.40], [0.98, 0.72, 0.95]), body({ bone: 'hips', k: 0.4 }));
    M.add(P.ellipsoid([0, 2.02, 1.42], [1.12, 0.70, 0.78]), body({ bone: 'chest', k: 0.35 }));                   // 肩上的肉丘：脖子從這裡長出來
    M.add(P.ellipsoid([0, 2.00, 0.30], [0.62, 0.34, 1.30]), body({ bone: 'spine', k: 0.35, soft: 0.28 }));       // 背肌
    [-1, 1].forEach(function (s) {
      M.add(P.ellipsoid([s * 0.78, 1.92, 1.06], [0.50, 0.44, 0.62]), body({ bone: 'chest', k: 0.3, soft: 0.16 }));   // 肩
      M.add(P.ellipsoid([s * 0.62, 1.82, -1.32], [0.46, 0.40, 0.56]), body({ bone: 'hips', k: 0.3, soft: 0.16 }));   // 臀
    });
    // ---- 尾巴 ----
    for (i = 0; i < TP.length - 1; i++) M.add(P.cone(TP[i], TP[i + 1], TP[i][3], TP[i + 1][3]), body({ bone: TP[i][4], k: i ? 0.14 : 0.4, soft: 0.2 }));

    // ---- 九條脖子：一節一骨；第一節跟肉丘大幅融合 ----
    NECK.forEach(function (K) {
      var col = neckCol(K), p = K.pts;
      for (j = 0; j < K.n; j++)
        M.add(P.cone(p[j], p[j + 1], p[j][3], p[j + 1][3]), { bone: K.b[j >> 1], mat: 'scale', color: col, disp: lumpy, k: j > 1 ? 0.06 : j ? 0.1 : 0.18, soft: j > 1 ? 0.1 : 0.13 });
    });

    // ---- 前腿：上臂往外下方撐、手肘朝後外（前臂下半與腳掌在 buildFeet） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', lo = { mat: 'limb', color: limbCol, disp: kit.bumpy(3.6, 0.012, 3), soft: 0.08 };
      var Lg = function (o) { return opt(lo, o); };
      M.add(P.ellipsoid([s * 1.14, 1.34, 1.02], [0.42, 0.56, 0.46], [0.1, 0, s * 0.55]), Lg({ bone: 'sh' + k, k: 0.3, soft: 0.13 }));
      M.add(P.cone([s * 1.06, 1.44, 1.02], [s * 1.5, 0.86, 0.80], 0.36, 0.26), Lg({ bone: 'sh' + k, k: 0.2 }));
      M.add(P.sphere([s * 1.52, 0.87, 0.78], 0.235), Lg({ bone: 'el' + k, k: 0.1 }));
      var Xf = function (p) { return [s * p[0], p[1], p[2]]; };
      M.add(P.cone(Xf(LF[1]), Xf(lerp3(LF[1], LF[2], 0.72)), 0.25, 0.155), Lg({ bone: 'el' + k, k: 0.1 }));
      M.add(P.ellipsoid([s * 1.55, 0.70, 0.90], [0.205, 0.26, 0.215], [-0.45, 0, 0]), Lg({ bone: 'el' + k, k: 0.1 }));       // 前臂肌
    });
    // ---- 後腿：粗大的大腿、膝蓋朝前外 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', lo = { mat: 'limb', color: limbCol, disp: kit.bumpy(3.6, 0.012, 7), soft: 0.08 };
      var Lg = function (o) { return opt(lo, o); };
      M.add(P.ellipsoid([s * 1.12, 1.24, -1.20], [0.48, 0.62, 0.62], [-0.3, 0, s * 0.5]), Lg({ bone: 'hp' + k, k: 0.3, soft: 0.13 }));
      M.add(P.cone([s * 0.98, 1.40, -1.30], [s * 1.46, 0.9, -0.92], 0.42, 0.29), Lg({ bone: 'hp' + k, k: 0.2 }));
      M.add(P.sphere([s * 1.47, 0.9, -0.9], 0.245), Lg({ bone: 'kn' + k, k: 0.1 }));
      var Xh = function (p) { return [s * p[0], p[1], p[2]]; };
      M.add(P.cone(Xh(LH[1]), Xh(lerp3(LH[1], LH[2], 0.72)), 0.275, 0.158), Lg({ bone: 'kn' + k, k: 0.1 }));
      M.add(P.ellipsoid([s * 1.5, 0.72, -1.14], [0.205, 0.27, 0.215], [0.6, 0, 0]), Lg({ bone: 'kn' + k, k: 0.1 }));          // 小腿肌
    });

    // ---- 骨板：背上兩排（內排大、外排小）低矮的龍骨狀骨板；尾巴上一排三角形的尾脊 ----
    function surf(c, d, maxT) {
      var lo = 0, hi = maxT;
      for (var it = 0; it < 20; it++) { var mid = (lo + hi) * 0.5; if (M.dist(c[0] + d[0] * mid, c[1] + d[1] * mid, c[2] + d[2] * mid) < 0) lo = mid; else hi = mid; }
      return [c[0] + d[0] * lo, c[1] + d[1] * lo, c[2] + d[2] * lo];
    }
    var plates = [];
    [-1, 1].forEach(function (s) {
      for (var z = 0.72, n = 0; z > -2.0; z -= 0.44, n++) {
        var bn = z > 0.4 ? 'chest' : z > -0.8 ? 'spine' : 'hips';
        var p0 = surf([s * 0.2, 1.5, z], norm([s * 0.32, 1, 0]), 1.6);
        plates.push([P.ellipsoid(add(p0, [0, -0.035, 0]), [0.12, 0.1, 0.2], [0, 0, -s * 0.3]), bn, p0, 0.16]);
        var p1 = surf([s * 0.3, 1.5, z - 0.2], norm([s * 0.85, 1, 0]), 1.8);
        plates.push([P.ellipsoid(add(p1, [0, -0.03, 0]), [0.1, 0.075, 0.16], [0, 0, -s * 0.72]), bn, p1, 0.13]);
      }
    });
    for (i = 1; i < TP.length - 1; i++) {
      var a = TP[i], b = TP[i + 1], n2 = i < 3 ? 2 : 1;
      for (j = 0; j < n2; j++) {
        var t = (j + 0.5) / n2, r = lerp(a[3], b[3], t), c = [0, lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
        var tn = norm(sub(b, a)), up = norm([0, -tn[2], tn[1]]), base = add(c, up, r * 0.8), hgt = 0.12 + r * 0.62;
        plates.push([P.cone(base, add(add(base, up, hgt), tn, hgt * 0.5), Math.max(0.07, r * 0.36), 0.02), a[4], base, hgt, 1]);
      }
    }
    plates.forEach(function (q) { M.add(q[0], { bone: q[1], mat: 'plate', color: hornCol(add(q[2], [0, -0.05, 0]), q[3] + 0.05, cPlA, q[4] ? cHornB : cPlB), k: 0.05, soft: 0.2 }); });

    M.build();
    return M;
  }

  /* ==================================================================== 腳：前臂與小腿的下半、腳掌、腳趾、爪 */
  /* 爪：沿著 t.claw 的弧線拉出來的曲面。截面上下厚、左右窄，根部埋在趾尖裡 */
  function talon(X, t) {
    var C = t.claw, N = C.length - 1, side = norm([t.d[2], 0, -t.d[0]]), col = [0, 0, 0], cf = hornCol(t.b2, len(sub(t.c2, t.b2)) * 0.85, cClA, cClB);
    X.sheet(8, N, function (u, v, out) {
      var i = Math.min(N, Math.round(v * N)), c = C[i], T = norm(sub(C[Math.min(N, i + 1)], C[Math.max(0, i - 1)])), B = cross(T, side), a = u * TAU, x = Math.cos(a) * c[3] * 0.86, y = Math.sin(a) * c[3] * 1.05;
      out.p = [c[0] + side[0] * x + B[0] * y, c[1] + side[1] * x + B[1] * y, c[2] + side[2] * x + B[2] * y];
      out.mat = 'claw'; out.bones = [[t.names[1], 1]]; out.ao = 0.45 + 0.55 * sm(0, 0.35, v);
      cf(out.p[0], out.p[1], out.p[2], col); out.color = col;
    }, { oneSided: true });
  }
  function buildFeet() {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.036, soft: 0.03, matSoft: 0.008, aoScale: 0.11, aoAmt: 1, dispMax: 0.014 })));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (p) { return [s * p[0], p[1], p[2]]; };
      [[LF, 'el', 'pa', TOES[s].f, 3, 0.19, 0.25, 0.8], [LH, 'kn', 'ft', TOES[s].h, 7, 0.25, 0.31, -0.8]].forEach(function (q) {
        var J1 = X(q[0][1]), J2 = X(q[0][2]), lb = q[1] + k, fb = q[2] + k, cz = q[5], lz = q[6], x = J2[0], z = J2[2];
        var lo = function (bone, kk, more) { return opt({ mat: 'limb', color: limbCol, disp: kit.bumpy(3.6, 0.012, q[4]), bone: bone, k: kk }, more || {}); };
        // 前臂／小腿的下半：上端比身體那一段細一點（藏在裡面）、下端粗一點，兩個表面在中段平順地交叉過去
        F.add(P.cone(lerp3(J1, J2, 0.42), J2, 0.192, 0.17), lo(lb, 0, { soft: 0.07 }));
        // 腳掌：腳背從腕／踝斜斜降到趾根，腳跟有一塊圓墊
        F.add(P.cone(J2, [x, 0.15, z + cz], 0.165, 0.11), lo(fb, 0.07, { soft: 0.06 }));
        F.add(P.ellipsoid([x + s * 0.02, 0.11, z + cz], [0.235, 0.1, lz * 0.88]), lo(fb, 0.06));
        F.add(P.ellipsoid([x, 0.085, z - 0.05], [0.15, 0.082, 0.14]), lo(fb, 0.05));
        q[3].forEach(function (t) {
          var R = t.R, p = t.names[0], e = t.names[1];
          F.add(P.cone([x + t.d[0] * 0.05, 0.225, z + 0.09 + t.d[2] * 0.04], add(t.b0, [0, 0.032, 0]), 0.045, R * 0.72), lo(fb, 0.045));     // 掌骨：腳背上看得到一根根的稜
          F.add(P.cone(t.b0, t.b1, R, R * 0.9), lo(p, 0.028));
          F.add(P.cone(t.b1, t.b2, R * 0.9, R * 0.7), lo(e, 0.02));
          F.add(P.sphere(add(t.b1, [0, 0.008, 0]), R * 0.98), lo(p, 0.02));                                                             // 趾節
          F.add(P.cone([t.b0[0], 0.066, t.b0[2]], [t.b1[0], 0.062, t.b1[2]], R * 0.72, R * 0.7), lo(p, 0.035));                         // 趾底的肉墊：整根趾頭壓在地上，不是只有爪尖碰地
          F.add(P.cone([t.b1[0], 0.062, t.b1[2]], [t.b2[0] - t.d[0] * 0.02, 0.055, t.b2[2] - t.d[2] * 0.02], R * 0.7, R * 0.6), lo(e, 0.035));
          talon(F, t);
        });
      });
    });
    F.build();
    return F;
  }

  /* ==================================================================== 頭（局部座標：原點 = 頭頸關節、+z = 吻端、+y = 頭頂） */
  function buildHead() {
    var H = new SG.SDF.Model({ cell: 0.032, soft: 0.022, matSoft: 0.009, aoScale: 0.1, aoAmt: 0.9, dispMax: 0.012 });
    H.bone('head', null, [0, 0, 0]).bone('jaw', 'head', JAW_L);
    H.mat('scale', { color: cD0, rough: 0.5, det: 1, amt: 0.85, sheen: 0.05 })
      .mat('horn', { color: cHornA, rough: 0.55, det: 2, amt: 0.8 })
      .mat('tooth', { color: SG.lin(0xd2caa2), rough: 0.3, det: 2, amt: 0.25 })
      .mat('eye', { color: [0.78, 1.0, 0.2], rough: 0.12, emis: 2.2 })
      .mat('maw', { color: [0.1, 0.44, 0.06], rough: 0.45, emis: 0.42 })
      .mat('nostril', { color: SG.lin(0x080b08), rough: 0.7 });
    /* 頭的顏色：頭頂墨綠、下面淡黃綠；上唇一排較淺的唇鱗；眼睛後面一道深色的過眼紋 */
    function headCol(x, y, z, out) {
      var n = N3(x * 3 + 5, y * 3, z * 3) * 0.5 + 0.5, n2 = N3(x * 9, y * 9 + 3, z * 9);
      mix3(cD0, cD1, c01(n * 1.5 - 0.3 + n2 * 0.2), out);
      mix3(out, cOl, sm(0.5, 0.85, N3(x * 2.2 + 9, y * 2.2, z * 2.2) * 0.5 + 0.5) * sm(0.02, 0.1, y) * 0.5, out);
      var ax = Math.abs(x);
      var lip = (1 - sm(0.0, 0.05, Math.abs(y + 0.04))) * sm(0.2, 0.4, z) * 0.45;
      if (lip > 0) mix3(out, cSide, lip, out);
      var st = segDist([ax, y, z], [0.24, 0.05, 0.42], [0.3, -0.02, 0.02]);
      if (st < 0.06) mix3(out, cD0, (1 - st / 0.06) * 0.8, out);
      var ven = sm(-0.15, -0.23, y);                                       // 只有下巴、喉嚨的底面是淡色；下唇的側面跟頭頂一樣深
      if (ven > 0) { mix3(cB0, cB1, c01(n * 1.3 + 0.1), TMP); mix3(out, TMP, ven * 0.9, out); }
    }
    /* 口腔：嘴唇邊緣是近黑的肉色，往裡面是暗綠，只有喉嚨深處透出毒綠的光（自發光 = 顏色 × 材質的 emis） */
    var cMawIn = [0.1, 0.5, 0.06], cMawMid = [0.02, 0.07, 0.022], cMawLip = [0.016, 0.02, 0.014];
    function mawCol(x, y, z, out) {
      var w = lerp(0.3, 0.1, sm(0.2, 0.98, z)), e = w - Math.abs(x);
      mix3(cMawLip, cMawMid, sm(0.01, 0.09, e) * sm(1.0, 0.86, z), out);
      mix3(out, cMawIn, sm(0.07, 0.2, e) * sm(0.72, 0.3, z), out);
    }
    var hb = kit.bumpy(8, 0.007, 4);
    var hd = { bone: 'head', mat: 'scale', color: headCol };
    var Hd = function (o) { return opt(hd, o); };
    var Jw = function (o) { var r = opt(hd, o); r.bone = 'jaw'; return r; };

    H.add(P.sphere([0, 0, 0], 0.262), Hd({}));                                                              // 以關節為中心的球：頭怎麼轉都蓋得住脖子的末端
    H.add(P.ellipsoid([0, 0.035, 0.30], [0.27, 0.155, 0.36]), Hd({ k: 0.1, disp: hb }));                    // 顱骨：寬而扁
    H.add(P.ellipsoid([0, 0.0, 0.68], [0.185, 0.105, 0.34]), Hd({ k: 0.14, disp: hb }));                    // 吻部
    H.add(P.ellipsoid([0, -0.005, 0.94], [0.115, 0.075, 0.11]), Hd({ k: 0.1 }));                            // 鈍的吻端
    H.add(P.ellipsoid([0, -0.045, 0.45], [0.25, 0.05, 0.40]), Hd({ k: 0.07 }));                             // 上顎的唇板（往前收窄）
    H.add(P.ellipsoid([0, -0.045, 0.76], [0.165, 0.05, 0.27]), Hd({ k: 0.07 }));
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid([s * 0.215, -0.005, 0.17], [0.14, 0.125, 0.23], [0, s * 0.3, 0]), Hd({ k: 0.1 }));                    // 毒腺：三角形頭的兩個後角
      H.add(P.ellipsoid([s * 0.18, 0.118, 0.50], [0.10, 0.042, 0.20], [0.12, s * 0.22, -s * 0.28]), Hd({ k: 0.05 }));          // 眉骨（壓在眼睛上）
      H.add(P.chain([[s * 0.15, 0.085, 0.66, 0.05], [s * 0.085, 0.06, 0.93, 0.04]]), Hd({ k: 0.05 }));                         // 眼前到鼻孔的稜線
    });
    // 下顎
    H.add(P.ellipsoid([0, -0.155, 0.50], [0.19, 0.06, 0.46]), Jw({ k: 0.08 }));
    H.add(P.ellipsoid([0, -0.15, 0.90], [0.10, 0.055, 0.09]), Jw({ k: 0.06 }));                             // 下巴
    H.add(P.ellipsoid([0, -0.19, 0.22], [0.19, 0.09, 0.27]), Jw({ k: 0.12, soft: 0.05 }));                  // 喉
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid([s * 0.2, -0.11, 0.13], [0.12, 0.10, 0.20]), Jw({ k: 0.08 }));                      // 下顎角
    });
    // 嘴縫（挖空；挖出來的面是發著毒綠微光的口腔）、鼻孔、眼窩
    H.add(P.ellipsoid([0, -0.092, 0.64], [0.38, 0.032, 0.52]), { bone: 'head', sub: true, k: 0.02, mat: 'maw', color: mawCol, noSkin: true });
    [-1, 1].forEach(function (s) {
      H.add(P.sphere([s * 0.068, 0.04, 1.035], 0.03), { bone: 'head', sub: true, k: 0.012, mat: 'nostril', noSkin: true });
      H.add(P.sphere([s * 0.232, 0.062, 0.50], 0.072), { bone: 'head', sub: true, k: 0.02, mat: 'scale', color: headCol, noSkin: true });
    });
    // 眼睛、毒牙、上排的小牙（在挖空之後加）
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid([s * 0.204, 0.062, 0.50], [0.05, 0.05, 0.068], [0, s * 0.2, 0]), { bone: 'head', mat: 'eye' });
      H.add(P.chain([[s * 0.158, -0.055, 0.84, 0.04], [s * 0.164, -0.19, 0.80, 0.026], [s * 0.166, -0.31, 0.73, 0.007]]), { bone: 'head', mat: 'tooth', k: 0.01 });
      [[0.186, 0.63, 0.1, 0.026], [0.192, 0.46, 0.085, 0.024]].forEach(function (q) {
        H.add(P.cone([s * q[0], -0.07, q[1]], [s * (q[0] + 0.004), -0.07 - q[2], q[1] - 0.02], q[3], 0.006), { bone: 'head', mat: 'tooth', k: 0.008 });
      });
    });
    // 後腦一排往後掠的短骨刺、下顎角各一根
    [0, -0.14, 0.14, -0.25, 0.25].forEach(function (x) {
      var ax = Math.abs(x), b0 = [x, 0.14 - ax * 0.25, 0.10], b1 = [x * 1.32, 0.31 - ax * 0.5, -0.26 + ax * 0.36];
      H.add(P.cone(b0, b1, 0.058, 0.013), { bone: 'head', mat: 'horn', color: hornCol(b0, 0.36), k: 0.04 });
    });
    [-1, 1].forEach(function (s) {
      var b0 = [s * 0.31, -0.03, 0.10];
      H.add(P.cone(b0, [s * 0.46, 0.0, -0.15], 0.05, 0.012), { bone: 'head', mat: 'horn', color: hornCol(b0, 0.28), k: 0.04 });
    });
    H.build();
    return H;
  }

  /* 把頭的幾何複製一份到第 K 條脖子的末端：縮放、旋轉、平移，蒙皮索引改成這顆頭自己的骨頭 */
  function placeHead(H, M, K) {
    var g = H.geometry, n = g.attributes.position.count, out = g.clone();
    var pa = out.attributes.position.array, na = out.attributes.normal.array, ca = out.attributes.color.array, si = out.attributes.skinIndex.array;
    var X = K.X, U = K.U, D = K.d, J = K.J, s = K.hs, map = [M.boneIdx[K.hd], M.boneIdx[K.jw]];
    var tone = 0.9 + 0.2 * (((K.i * 37) % 11) / 10);                     // 每顆頭的深淺略有不同
    for (var i = 0; i < n; i++) {
      var x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2];
      pa[i * 3] = J[0] + (X[0] * x + U[0] * y + D[0] * z) * s; pa[i * 3 + 1] = J[1] + (X[1] * x + U[1] * y + D[1] * z) * s; pa[i * 3 + 2] = J[2] + (X[2] * x + U[2] * y + D[2] * z) * s;
      x = na[i * 3]; y = na[i * 3 + 1]; z = na[i * 3 + 2];
      na[i * 3] = X[0] * x + U[0] * y + D[0] * z; na[i * 3 + 1] = X[1] * x + U[1] * y + D[1] * z; na[i * 3 + 2] = X[2] * x + U[2] * y + D[2] * z;
      if (out.attributes.aM.array[i * 4 + 2] < 0.5) { ca[i * 3] *= tone; ca[i * 3 + 1] *= tone; ca[i * 3 + 2] *= tone; }
      for (var q = 0; q < 4; q++) si[i * 4 + q] = map[si[i * 4 + q]] || map[0];
    }
    return out;
  }
  /* 把幾個幾何（屬性格式相同、共用骨架）合併成一個 */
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

  /* ---------- 命中球與掛點（由脖子的表算出來） ---------- */
  var HIT = [['spine', 1.15, [0, -0.05, 0.0]], ['chest', 1.1, [0, -0.05, 0.25]], ['hips', 0.95, [0, 0, -0.1]]];
  var ANCH = { chest: ['chest', [0, -0.3, 0.9]], tail: ['tail5', [0, -0.1, -0.5]] };
  NECK.forEach(function (K) {
    var p = K.ctl;
    HIT.push([K.b[1], (p[1][3] + p[2][3]) * 0.5 + 0.1, mul(sub(p[2], p[1]), 0.5)]);
    HIT.push([K.b[2], (p[2][3] + p[3][3]) * 0.5 + 0.1, mul(sub(p[3], p[2]), 0.6)]);
    HIT.push([K.hd, 0.42 * K.hs, hx(K, [0, -0.02, 0.45])]);
    ANCH['mouth' + K.i] = [K.hd, hx(K, MOUTH_L)];
    ANCH['head' + K.i] = [K.hd, hx(K, SKULL_L)];
  });
  HIT.push(['tail1', 0.56, [0, -0.15, -0.4]], ['tail2', 0.44, [0, -0.15, -0.42]], ['tail3', 0.33, [0, -0.12, -0.42]]);

  var MATOPT = { detA: 'scales', detB: 'rock', scaleA: 2.3, scaleB: 1.6, bumpA: 0.008, bumpB: 0.01, rim: [0.09, 0.19, 0.16, 2.8] };
  var HPOOL = [], HM = new THREE.Matrix4();                   // 斬落的頭（表演用）的池子
  var def = kit.define('hydra', {
    height: 4.7,
    headCount: HEADS,
    headYaw: NECK.map(function (K) { return K.yaw0; }),
    hit: HIT,
    anchors: ANCH,
    stride: 1.65,
    faceCam: 0.5,
    mass: 5,
    margin: 6.8,
    meander: 0.3,
    zBand: [0.1, 0.46],
    dieDur: 3.0,
    actEvery: [7, 11],
    actDur: 3.0,
    actHit: 0.4,

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var M = buildBody(); lap('body');
      var H = buildHead(); lap('head');
      var F = buildFeet(); lap('feet');
      var slim = SG.SDF.slim, body = M.stats.tris;
      var geos = [slim(M.geometry, 'hydra', 'body'), slim(merge([F.geometry].concat(F.sheets.map(function (sh) { return sh.geometry; }))), 'hydra', 'feet')];
      var HL = { geometry: slim(H.geometry, 'hydra', 'head') };               // 身上的九顆頭；斬落後拉近看的那一顆（headProp）維持原本的面數
      NECK.forEach(function (K) { geos.push(placeHead(HL, M, K)); });
      M.geometry = merge(geos); lap('merge');
      M.stats = { verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3, body: body, head: H.stats.tris, grid: M.stats.grid, ms: tm };
      M.stats.totalTris = M.stats.tris;
      def.model = M;
      def.headModel = H;
    },

    spawn: function () { return kit.instance(def.model, MATOPT); },

    headProp: function (m, i) {
      var K = NECK[i], b = m.inst && m.inst.bones[K.hd], o = null, j, s = K.hs, X = K.X, U = K.U, D = K.d, u;
      if (!b || !def.headModel) return null;
      for (j = 0; j < HPOOL.length; j++) if (!HPOOL[j].visible) { o = HPOOL[j]; break; }
      if (!o) {
        if (HPOOL.length >= 6) return null;
        o = kit.prop(def.headModel, MATOPT);
        o.castShadow = false; o.receiveShadow = false;
        o.userData.pivot = new THREE.Vector3(SKULL_L[0], SKULL_L[1], SKULL_L[2]);
        o.userData.u = o.material.userData.u;
        SG.gfx.scene.add(o); HPOOL.push(o);
      }
      // 頭部局部座標 → 骨頭的座標（三個軸 X / U / d，乘上這顆頭的大小）→ 世界座標
      HM.set(X[0] * s, U[0] * s, D[0] * s, 0, X[1] * s, U[1] * s, D[1] * s, 0, X[2] * s, U[2] * s, D[2] * s, 0, 0, 0, 0, 1).premultiply(b.matrixWorld);
      HM.decompose(o.position, o.quaternion, o.scale);
      u = o.userData.u;
      u.uHit.value.w = 0; u.uDiss.value.w = 0; u.uStone.value = 0; u.uTint.value.w = 0; u.uScale.value = o.scale.x; u.uCharK.value = 1;
      o.visible = true;
      return o;
    },

    /* 平常的齊嘯：九張嘴各噴出一小團毒霧 */
    onAct: function (m) {
      var fx = SG.fx, G = SG.game, hk = m.data && m.data.hk;
      if (G && G.shake < 0.28) G.shake = 0.28;
      if (!fx || !m.inst) return;
      for (var i = 0; i < HEADS; i++) {
        if (hk && hk[i] >= 1) continue;
        kit.anchor(def, m.inst, 'mouth' + i, AV);
        fx.glow(AV.x, AV.y, AV.z, 0.3, 1.5 * m.size, 0.3, [0.35, 1.5, 0.3]);
        fx.smoke(AV.x, AV.y, AV.z, 2, 0.8, 0.55 * m.size, [0.07, 0.16, 0.05], 0.32, 0.5, 1.2);
      }
    },

    /* 體重大：起步、停步都慢慢來（臨界阻尼彈簧），懸空的腳才不會在起步那一刻突然彈起來 */
    move: function (m, dt) {
      var D = m.data, k = D.mk === undefined ? 1 : D.mk, v = D.mkV || 0, w = 4.6;
      if (dt > 0) { dt = Math.min(dt, 0.05); v += ((m.act ? 0 : 1) - k) * w * w * dt; v /= 1 + 2 * w * dt; k = c01(k + v * dt); }
      D.mk = m.moveK = k; D.mkV = v;
      m.y = 0;
    },

    /* m.ph：步態相位、m.t：時間、m.moveK：0 = 停下、m.act / m.actT：齊嘯、m.kick：受擊、m.dieK：死亡進度；m.data.hs / hy / hk 見檔頭 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, ph = m.ph, t = m.t, seed = m.seed || 0, D = m.data || {}, i, j;
      var go = m.moveK === undefined ? 1 : m.moveK, kick = m.kick > 0 ? m.kick : 0, dk = Math.max(m.dieK > 0 ? m.dieK : 0, D.down || 0);
      var hsA = D.hs, hyA = D.hy, hkA = D.hk;
      var actK = m.act === 1 ? m.actT : -1, back = 0, push = 0, L, T;
      if (actK >= 0) { back = sm(0, 0.26, actK) * (1 - sm(0.28, 0.4, actK)); push = sm(0.29, 0.4, actK) * (1 - sm(0.78, 0.98, actK)); }      // 齊嘯：重心先往後坐，再往前頂
      // ---- 身體：像蜥蜴一樣左右扭動（伸出去的那隻腳，同一側的肩、髖往前送），重心移到踩著的那一側，每一步下沉；呼吸時胸腔起伏 ----
      var sF = Math.sin(ph - 0.6), sH = Math.sin(ph - 0.6 + HLEAD), yF = 0.075 * sF * go, yH = 0.08 * sH * go;
      B.root.position.set(0.035 * Math.cos(ph - 0.6) * go, -0.04 * (0.5 - 0.5 * Math.cos(2 * ph)) * go - 0.03 * back - 0.05 * push, -0.1 * back + 0.09 * push);
      B.root.rotation.x = -0.03 * back + 0.025 * push;
      B.hips.rotation.y = yH; B.hips.rotation.z = -0.025 * Math.cos(ph - 0.6 + HLEAD) * go;
      B.spine.rotation.y = (yF - yH) * 0.4;
      B.chest.rotation.y = (yF - yH) * 0.6; B.chest.rotation.z = -0.03 * Math.cos(ph - 0.6) * go - B.hips.rotation.z;
      var br = Math.sin(t * 1.0);
      B.ribs.scale.set(1 + 0.016 * br, 1 + 0.022 * br, 1 + 0.01 * br);
      // ---- 尾巴：拖在地上左右掃，波動往尾端傳 ----
      for (i = 1; i <= 5; i++) {
        var bt = B['tail' + i];
        bt.rotation.y = -(0.07 + 0.03 * i) * Math.sin(ph - 0.6 + HLEAD - i * 0.65) * go + 0.05 * Math.sin(t * 0.45 - i * 0.5);
        bt.rotation.x = 0.012 * Math.sin(t * 0.6 - i * 0.5);
      }
      // ---- 死亡：腿軟跪倒、肚子貼地、身體往一側歪（腳留在地上往外滑，腿跟著摺起來） ----
      var fall = 0;
      if (dk > 0) {
        fall = sm(0.05, 0.5, dk); var sd = seed < 0.5 ? -1 : 1;
        B.root.position.y -= 0.6 * fall; B.root.rotation.z += sd * 0.1 * fall; B.root.rotation.x += 0.05 * fall;
        B.tail1.rotation.x += 0.1 * fall; B.tail2.rotation.x -= 0.06 * fall;
      }

      // ---- 四條腿：先決定每隻腳踩在哪、腳掌與腳趾的姿勢，再反推關節 ----
      fk(B.root.position, B.root.quaternion, B.hips, S.hipsP, S.hipsQ); fk(S.hipsP, S.hipsQ, B.spine, S.spineP, S.spineQ); fk(S.spineP, S.spineQ, B.chest, S.chestP, S.chestQ);
      var stS = DUTY * def.stride / (m.size || 1), vx = 0, vz = 1, spd = Math.hypot(m.vx || 0, m.vz || 0);       // 踩著的那段時間身體走多遠（模型座標）
      if (spd > 0.05) { var cy = Math.cos(m.yaw || 0), sy = Math.sin(m.yaw || 0); vx = (m.vx * cy - m.vz * sy) / spd; vz = (m.vx * sy + m.vz * cy) / spd; if (m.data) { if (!D.gdir) D.gdir = [0, 1]; D.gdir[0] = vx; D.gdir[1] = vz; } }
      else if (D.gdir) { vx = D.gdir[0]; vz = D.gdir[1]; }                                                     // 停著：腳留在剛剛踩的地方，步伐方向不能跳掉
      for (j = 0; j < 4; j++) {
        L = LEG[j]; T = TG;
        stepT(T, L, ph + LPH[j], go * (1 - sm(0, 0.3, dk)), stS, vx, vz);                                        // 倒下時正抬著的腳也放回地上
        // 齊嘯：腳趾一根一根扣進地面，撐住往前頂的身體；平常站著時偶爾動一動
        var br4 = Math.max(0.5 * back, push);
        for (i = 0; i < 4; i++) {
          var gr = actK >= 0 ? Math.max(0.45 * back, sm(0.29 + 0.018 * i, 0.37 + 0.018 * i, actK) * (1 - sm(0.8, 0.97, actK))) : 0;
          T.fc[i] = (0.3 * gr + 0.012 * gr * Math.sin(t * 31 + i * 1.9 + j) + 0.05 * Math.max(0, Math.sin(t * 0.8 + j * 1.7 - i * 0.5)) * (1 - go)) * (1 - fall) + fall * (0.16 + 0.08 * Math.sin(i * 2.1 + j));
        }
        T.c1 -= 0.16 * br4 * (1 - fall); T.spread += 0.16 * br4;
        if (fall > 0) { T.p.x += L.s * 0.2 * fall; T.out += 0.22 * fall; T.c1 *= 1 - fall; T.c2 *= 1 - fall; }
        br4 = Math.max(T.fc[0], T.fc[1], T.fc[2], T.fc[3]);                                                    // 彎得最多的那根趾決定腳要墊多高
        T.p.y += soleNeed(L.sole, T.tilt, T.c1 + 0.4 * br4, T.c2 + br4);
        solveLeg(B, L, L.fore ? S.chestP : S.hipsP, L.fore ? S.chestQ : S.hipsQ, T);
      }

      // ---- 九條脖子 ----
      var look = lookAngle(m);
      for (i = 0; i < HEADS; i++) {
        var K = NECK[i], rk = K.rank, s = K.side;
        var dead = hkA ? c01(hkA[i] || 0) : 0;
        var limp = Math.max(sm(0, 0.6, dead), dk > 0 ? sm(K.dieT, K.dieT + 0.32, dk) : 0), live = 1 - limp;
        var h = hsA ? c01(hsA[i] || 0) : 0, yx = hyA ? (hyA[i] || 0) : 0;
        var coil = sm(0, 0.3, h) * (1 - sm(0.35, 0.46, h)), lunge = sm(0.35, 0.48, h) * (1 - sm(0.62, 1, h));
        var pull = 0, roar = 0;
        if (actK >= 0) { var dl = K.delay; pull = sm(0, 0.26, actK) * (1 - sm(0.28 + dl, 0.4 + dl, actK)); roar = sm(0.3 + dl, 0.42 + dl, actK) * (1 - sm(0.8, 0.96, actK)); }
        var busy = Math.max(coil, lunge, pull, roar), calm = 1 - 0.65 * busy;
        var lw = Math.pow(Math.max(0, Math.sin(t * 0.21 + i * 0.7 + seed * 5)), 2) * (1 - busy);          // 幾顆頭輪流看向鏡頭
        var hiss = Math.pow(Math.max(0, Math.sin(t * 0.37 + i * 1.9 + seed * 7)), 12) * (1 - busy);        // 偶爾張嘴嘶吼
        var swing = dead > 0 && dead < 1 ? 0.07 * Math.sin(dead * 24) * (1 - dead) : 0;                    // 斷頸垂下時晃兩下
        for (j = 0; j < 4; j++) {
          var w1 = Math.sin(t * K.w + K.p0 - j * 0.75), w2 = Math.sin(t * K.w * 0.63 + K.p0 * 1.9 - j * 0.55);
          var yaw = (0.085 + 0.02 * j) * w1 * calm + look * lw * LOOKW[j] + yx * HYW[j] + s * rk * (ROARY[j] * roar - 0.012 * pull);
          var pit = (0.055 + 0.015 * j) * w2 * calm + COIL[j] * coil + LUNGE[j] * lunge + PULL[j] * pull + ROAR[j] * roar;
          if (j === 0) pit += 0.025 * Math.cos(2 * ph + i * 1.3) * go;
          if (j < 2) pit -= 0.09 * kick;
          yaw *= live; pit *= live;
          var lp = LIMP[j] * limp * K.limpK + swing;
          rv(B[K.b[j]], K.A[0] * pit + K.O[0] * lp, yaw, K.A[1] * pit + K.O[1] * lp);
        }
        var hp = (0.05 * Math.sin(t * 0.5 + i) - 0.1 * coil - 0.36 * lunge - 0.12 * pull - 0.5 * roar - 0.12 * kick - 0.14 * hiss) * live + 0.25 * limp;
        var hyw = (look * lw * 0.3 + yx * 0.1 + 0.06 * Math.sin(t * 0.6 + i * 2.2) * calm) * live;
        rv(B[K.hd], K.X[0] * hp, K.X[1] * hp + hyw, K.X[2] * hp);
        if (dead > 0) B[K.hd].scale.setScalar(lerp(1, 0.02, sm(0, 0.3, dead)));
        var jaw = 0.02 + (0.5 * hiss + 0.3 * coil + 0.95 * lunge + 0.18 * pull + (0.84 + 0.05 * Math.sin(t * 33 + i * 2)) * roar) * live + 0.32 * limp;
        rv(B[K.jw], K.X[0] * jaw, K.X[1] * jaw, K.X[2] * jaw);
      }
    }
  });

  // 各節的分配（脖根 → 頂端）：看鏡頭、額外轉向、齊嘯張開、攻擊的後收與竄出、齊嘯的後收與前探、癱軟
  var LOOKW = [0.06, 0.16, 0.24, 0.24], HYW = [0.3, 0.3, 0.2, 0.1], ROARY = [0.05, 0.04, 0.02, 0];
  var COIL = [-0.3, -0.26, 0.24, 0.22], LUNGE = [0.44, 0.38, -0.1, -0.1], PULL = [-0.22, -0.18, 0.1, 0.12], ROAR = [0.16, 0.08, -0.1, -0.16];
  var LIMP = [0.8, 0.65, 0.5, 0.35];
  var AV = new THREE.Vector3(), QA = new THREE.Vector3();
  /* 以「旋轉向量」（軸 × 角度）設定骨頭的旋轉：脖子朝四面八方長，俯仰軸各不相同，不能直接用歐拉角 */
  function rv(b, x, y, z) {
    var a = Math.sqrt(x * x + y * y + z * z);
    if (a < 1e-6) return;
    b.quaternion.setFromAxisAngle(QA.set(x / a, y / a, z / a), a);
  }
  /* ---------- 腿：靜止資料。0 = 左前、1 = 右前、2 = 左後、3 = 右後（左 = -x） ---------- */
  var V3 = THREE.Vector3, Q4 = THREE.Quaternion, YAX = new V3(0, 1, 0);
  var DUTY = 0.68, HLEAD = 2.5, LPH = [0, PI, HLEAD, HLEAD + PI];                // 每隻腳踩在地上的時間比例；後腳比同側前腳早多少（弧度）
  var J0 = new V3(), J1 = new V3(), J2 = new V3(), DD = new V3(), NV = new V3(), HV = new V3(), FX = new V3(), FY = new V3(), FZ = new V3();
  var QU = new Q4(), QL = new Q4(), QF = new Q4(), QI = new Q4(), QT = new Q4(), MT = new THREE.Matrix4(), EU = new THREE.Euler(0, 0, 0, 'YXZ');
  var S = { hipsP: new V3(), hipsQ: new Q4(), spineP: new V3(), spineQ: new Q4(), chestP: new V3(), chestQ: new Q4() };
  var TG = { p: new V3(), out: 0, tilt: 0, c1: 0, c2: 0, spread: 0, fc: [0, 0, 0, 0] };
  function basis(n, a, b, out) {                                                 // y = a → b、x = 腿那個平面的法線
    FY.subVectors(b, a).normalize(); FX.copy(n).addScaledVector(FY, -n.dot(FY)).normalize(); FZ.crossVectors(FX, FY);
    return out.setFromRotationMatrix(MT.makeBasis(FX, FY, FZ));
  }
  var LEG = [[-1, LF, ['sh', 'el', 'pa'], [0, 1.6, 0.9]], [1, LF, ['sh', 'el', 'pa'], [0, 1.6, 0.9]], [-1, LH, ['hp', 'kn', 'ft'], [0, 1.5, -1.3]], [1, LH, ['hp', 'kn', 'ft'], [0, 1.5, -1.3]]].map(function (d, n) {
    var s = d[0], k = s < 0 ? 'L' : 'R', J = d[1].map(function (p) { return new V3(s * p[0], p[1], p[2]); }), to = n < 2 ? TOES[s].f : TOES[s].h, md = to[1], O = d[1][2];
    var L = { s: s, fore: n < 2, n: d[2].map(function (q) { return q + k; }), J: J, pr: new V3().fromArray(d[3]), l0: J[0].distanceTo(J[1]), l1: J[1].distanceTo(J[2]) };
    // 肘／膝往哪邊彎：靜止時的方向
    DD.subVectors(J[2], J[0]).normalize(); L.pole = J[1].clone().sub(J[0]); L.pole.addScaledVector(DD, -L.pole.dot(DD)).normalize();
    NV.crossVectors(L.pole, DD).normalize();
    L.r0 = basis(NV, J[0], J[1], new Q4()).invert(); L.r1 = basis(NV, J[1], J[2], new Q4()).invert();
    L.toes = to.map(function (t) { return { n: t.names, a: t.a, c: Math.cos(t.a), ax: new V3(Math.cos(t.a), 0, -Math.sin(t.a)) }; });
    // 腳底的輪廓（相對於腕／踝的 [y, z, 半徑]）：soleNeed 用
    var rel = function (p, r) { return [p[1] - O[1], p[2] - O[2], r]; };
    L.sole = { b0: rel(md.b0, md.R), b1: rel(md.b1, md.R * 0.9), b2: rel(add(md.b2, [0, -0.05, 0]), md.R * 0.55), c2: rel(md.c2, 0.006), palm: [-0.1, L.fore ? 0.26 : 0.34, 0.098], back: [-0.115, -0.08, 0.08], base: 0 };
    L.sole.base = soleNeed(L.sole, 0, 0, 0);
    return L;
  });
  /* 骨頭在模型座標的位置與朝向（父 → 子） */
  function fk(pp, pq, b, op, oq) { op.copy(b.position).applyQuaternion(pq).add(pp); oq.copy(pq).multiply(b.quaternion); }
  /* 腳掌往下傾 p、趾根彎 c1、趾節彎 c2（弧度，+ = 往下勾）時，腕／踝要比平放時高多少，腳底與爪尖才不會插進地面 */
  function smax(a, b) { var h = Math.max(0.05 - Math.abs(a - b), 0) / 0.05; return Math.max(a, b) + h * h * 0.0125; }
  function soleNeed(K, p, c1, c2) {
    var s0 = Math.sin(p), k0 = Math.cos(p), s1 = Math.sin(p + c1), k1 = Math.cos(p + c1), s2 = Math.sin(p + c1 + c2), k2 = Math.cos(p + c1 + c2);
    var y0 = K.b0[0] * k0 - K.b0[1] * s0, y1 = y0 + (K.b1[0] - K.b0[0]) * k1 - (K.b1[1] - K.b0[1]) * s1, y2 = y1 + (K.b2[0] - K.b1[0]) * k2 - (K.b2[1] - K.b1[1]) * s2, y3 = y1 + (K.c2[0] - K.b1[0]) * k2 - (K.c2[1] - K.b1[1]) * s2;
    var m = Math.max(K.palm[2] - (K.palm[0] * k0 - K.palm[1] * s0), K.back[2] - (K.back[0] * k0 - K.back[1] * s0));
    return smax(smax(smax(smax(m, K.b0[2] - y0), K.b1[2] - y1), K.b2[2] - y2), K.c2[2] - y3) - K.base;
  }
  /* 步態：p = 這隻腳的相位 → u 週期進度、st 踩著的進度（-1 = 懸空）、sw 擺盪的進度、f 前後位置（0.5 = 最前、-0.5 = 最後） */
  var GA = { u: 0, st: 0, sw: 0, f: 0 };
  function gait(p) {
    var u = (p - PI * 0.5) / TAU; u -= Math.floor(u); GA.u = u;
    if (u < DUTY) { GA.st = u / DUTY; GA.sw = -1; GA.f = 0.5 - GA.st; }
    else {                                                                      // 離地與落地的瞬間速度跟地面一致（Hermite），腳不會突然往前彈
      var b = (u - DUTY) / (1 - DUTY), v = -(1 - DUTY) / DUTY;
      GA.sw = b; GA.st = -1; GA.f = -0.5 + b * b * (3 - 2 * b) + v * (b * (1 - b) * (1 - b) - b * b * (1 - b));
    }
    return GA;
  }
  /* 走路時一隻腳的目標。停下來（go → 0）時不把腳拉回立正的位置：著地的釘在原地、懸空的就地放下，再起步時接著走 */
  function stepT(T, L, p, go, stS, vx, vz) {
    var G = gait(p), up = 1 - Math.pow(1 - go, 3), u = G.u, fo = L.fore, K = L.sole;
    var peel = sm(DUTY - 0.19, DUTY + 0.08, u), reach = sm(DUTY + 0.06, DUTY + 0.25, u), land = sm(DUTY + 0.25, 1, u), free = sm(DUTY - 0.02, DUTY + 0.1, u);
    var tilt = lerp(lerp((fo ? 0.54 : 0.56) * peel, -0.12, reach), 0, land) * up, lift = G.sw >= 0 ? Math.pow(Math.sin(PI * Math.pow(G.sw, 0.8)), 1.5) * up : 0;
    T.tilt = tilt; T.out = L.s * (fo ? 0.04 : 0.1);
    T.c1 = lerp(-tilt, lerp(0.02, -0.12, reach) * (1 - land) * up, free);
    T.c2 = 0.28 * sm(DUTY - 0.01, DUTY + 0.13, u) * (1 - reach) * up;
    T.spread = (0.09 * sm(0, 0.1, u) * (1 - peel) - 0.22 * peel * (1 - reach)) * up;                           // 踩實的時候腳趾被壓開，離地後併攏
    // 腳跟抬起來時整個腳掌繞著趾根轉，腕／踝要跟著往前移，趾才會釘在原地
    var dz = K.b0[1] - (K.b0[0] * Math.sin(tilt) + K.b0[1] * Math.cos(tilt)), nz = L.J[2].z + (fo ? 0.03 : 0.06);
    T.p.set(L.J[2].x + vx * stS * G.f + L.s * 0.07 * lift, L.J[2].y + 0.006 + (fo ? 0.14 : 0.12) * lift, nz + vz * stS * G.f + dz);
  }
  /* 解一條腿：肩／髖 → 肘／膝 → 腕／踝在同一個平面上，腳掌平行地面（再加上 tilt、out），最後是腳趾 */
  function solveLeg(B, L, pp, pq, T) {
    var l0 = L.l0, l1 = L.l1, mx = l0 + l1 - 0.004, so = 0.05, i, o;
    J0.copy(L.J[0]).sub(L.pr).applyQuaternion(pq).add(pp);
    DD.subVectors(T.p, J0);
    var d = DD.length() || 1e-6, dc = Math.max(d, Math.abs(l0 - l1) + 0.06);
    if (d > mx - so) dc = mx - so * Math.exp(-(d - mx + so) / so);              // 快伸直時慢慢逼近，膝蓋不會啪一聲打直
    DD.multiplyScalar(1 / d); J2.copy(J0).addScaledVector(DD, dc);
    NV.crossVectors(L.pole, DD).normalize(); HV.crossVectors(DD, NV).normalize();
    var a = (l0 * l0 - l1 * l1 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l0 * l0 - a * a));
    J1.copy(J0).addScaledVector(DD, a).addScaledVector(HV, h);
    basis(NV, J0, J1, QU).multiply(L.r0); basis(NV, J1, J2, QL).multiply(L.r1);
    B[L.n[0]].quaternion.copy(QI.copy(pq).invert()).multiply(QU);
    B[L.n[1]].quaternion.copy(QI.copy(QU).invert()).multiply(QL);
    QF.setFromEuler(EU.set(T.tilt, T.out, 0, 'YXZ'));
    B[L.n[2]].quaternion.copy(QI.copy(QL).invert()).multiply(QF);
    for (i = 0; i < 4; i++) {
      o = L.toes[i];
      B[o.n[0]].quaternion.setFromAxisAngle(o.ax, (T.c1 < 0 ? T.c1 * o.c : T.c1) + 0.4 * T.fc[i]).premultiply(QT.setFromAxisAngle(YAX, o.a * T.spread));
      B[o.n[1]].quaternion.setFromAxisAngle(o.ax, T.c2 + T.fc[i]);
    }
  }
  /* 往鏡頭方向的轉頭角度（相對於身體朝向） */
  function lookAngle(m) {
    var c = SG.cam.position, a = Math.atan2(c.x - (m.x || 0), c.z - (m.z || 0)) - (m.yaw || 0);
    a = ((a + PI) % TAU + TAU) % TAU - PI;
    return SG.clamp(a, -1.0, 1.0);
  }
})();
