/* 九頭蛇（希臘神話的勒拿九頭蛇，原創造型）：沒有翅膀的沼澤巨獸。含尾巴全長約 10 公尺、肩高約 2 公尺，抬起的頭最高約 4.7 公尺。
 * 身體像巨蜥與鱷魚的混合：低伏、寬厚的軀幹，四條往外撐的粗短腿，背上一排排帶稜的骨甲（像鱷魚）與兩排骨刺，一條拖在地上的粗尾巴（尾脊一排骨刺）。
 * 肩上隆起一團肉丘，九條蛇一般的 S 形脖子從那裡成扇形長出來：中間那條最粗最長，兩側逐漸變短變細，前後錯成兩排、高低各不相同。
 * 頭是毒蛇式的扁寬三角形：眉骨突出、後腦往後掠的角與骨刺、上唇兩根長毒牙＋上下兩排牙、分岔的舌頭；喉嚨深處透出毒綠色的微光，眼睛是琥珀綠的直瞳。
 * 背面是墨綠近黑的鱗片，往兩側漸漸變成橄欖色；腹面與脖子的下側是骨白色的橫向腹甲；腳與肚子底下沾著乾掉的泥。
 *
 * 頭的編號（表演用）：0 = 正中央（最大）；之後依離中央由近到遠、左右交替：
 *   1 左內、2 右內、3 左、4 右、5 左、6 右、7 左外、8 右外（左 = -x）。def.headCount = 9。
 *
 * 做法：
 *   身體  一個粗格點的 SDF 模型：軀幹、四肢、尾巴、九條脖子（圓錐鏈，跟肩上的肉丘平滑融合）。脖子的末端是平的切口（平常藏在頭裡，頭被斬落才看得到）。
 *   腳    四隻腳掌與前臂、小腿的下半另外用細格點雕（buildFeet）；爪子不進雕塑，是沿著弧線拉出來的曲面（talon），尖端才不會被格點磨掉。
 *   頭    上半（buildSkull）與下顎（buildJaw）是兩個各自封閉的雕塑，張嘴時才不會有面被拉成一片連在一起。只雕一次（細格點、放在原點的「頭部局部座標」：
 *         原點 = 頭頸關節、+z = 吻端、+y = 頭頂），建好後把頂點複製九份，各自「縮放 + 旋轉 + 平移」到九條脖子的末端，蒙皮索引改寫成那顆頭自己的骨頭（hdN / jwN）。
 *   角、牙、骨刺、眼睛、舌頭、嘴角的皮  不進雕塑，直接寫頂點（Parts、thorn、headParts）：尖端才會利，面數也省。
 *   皮膚  顏色、腹甲、背甲、嘴唇的鱗、口腔、眼睛都在著色器裡逐點算（skinHook），不畫在頂點上：面數少，畫在頂點上會糊成一塊一塊。
 *         每個頂點多帶一組 aS，記著這一點在身上的哪裡（tagHead、tagBody）。
 *   最後全部合併成一個蒙皮網格（一次繪製）。
 *
 * 骨架：root / hips / spine / chest / ribs、四條腿各 3 節（肩肘腕／髖膝踝，腕與踝帶著整個腳掌）＋四根腳趾各 2 節、尾巴 5 節、每條脖子 4 節（nN_0..nN_3）＋ 頭 hdN ＋ 下顎 jwN。
 *
 * 腿：腳踩在地上不動、身體從腳上面走過去（gait 決定每隻腳現在踩在哪，solveLeg 反推肩肘／髖膝的角度）。離地是腳跟先起、趾最後離地。
 *
 * 脖子的動態：每一節先算「想去」的角度，再用彈簧追過去（neckSpring），根部先動、頭慢半拍、停下來會多甩一點；每顆頭各有自己的情緒
 *   （mood：東張西望、看鏡頭、嘶吼、空咬、甩頭、跟隔壁互嗆），太靠近會互相讓開（apart）。狀態存在 m.data.nerve，重生時跟著 m.data 清空。
 *
 * 動作：m.act / m.actT = 九首齊嘯（0→0.3 蓄勢後收、0.3→0.8 扇形張開嘶吼、0.8→1 收回）。
 * 表演用的欄位（陣列可以不存在，元素沒有值就當成 0）：
 *   m.data.hs[i]  0..1  第 i 顆頭的攻擊進度（0→0.35 往後收、0.35→0.5 往前下方竄出並張大嘴、0.5→1 停住再收回）
 *   m.data.hy[i]  弧度  第 i 顆頭額外的水平轉向（約 ±0.9；分配到脖子各節與頭，加起來剛好是這個角度；正值 = 轉向 +x，也就是偶數編號那一側）
 *                       要讓第 i 顆頭對準世界座標的目標：hy = 繞回 ±π( atan2(tx - m.x, tz - m.z) - m.yaw ) - def.headYaw[i]
 *   m.data.fallT  秒    從最後一顆頭被斬落起算的時間：踉蹌 → 前膝撐不住、胸口著地 → 後半身垮下來 → 尾巴落地 → 完全不動（fallPose；跟死亡的倒地是同一套，但還沒化成灰）。
 *                       def.fallAt = [胸口, 臀部, 尾巴] 著地的秒數（表演照著放聲音與塵土）
 *   m.data.hk[i]  0..1  第 i 顆頭被斬落之後的進度，0 → 1 走 def.hkDur 秒：> 0 頭就消失、露出斷面，脖子往後一仰、抽打翻捲、越來越弱，最後癱軟垂下；
 *                       到 1 之後偶爾還會抽搐一下。旁邊的頭會嚇一跳（startle）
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

  /* ---------- 皮膚（逐點計算，見 skinHook）----------
   * 顏色不存在頂點上：頂點少的時候，斑紋、眼睛、嘴唇會糊成一塊一塊的。頂點只多帶一組 aS，告訴著色器「這一點在身上的哪裡」：
   *   aS.w = 0  軀幹、四肢、脖子：x = 背腹（-1 正背面、1 正腹面）、y 與頂點色 = 腹甲的相位（每 1 一片，相位 = y ＋ 頂點色 · 靜止座標，
   *              也就是連「往哪個方向增加多少」一起存，面很大也不會折線）、z = 離脖子斷面多遠（只有末端的圓頂 > 0；軀幹與尾巴 = -3）、aM.y = 離背脊正中多遠（除以身體半徑；九頭蛇沒有金屬，這一格拿來用）
   *          1  頭（上半）、2 下顎：xyz = 頭部局部座標、頂點色 = 這顆頭的深淺
   *          3  角、棘、牙、爪：直接用頂點色；x = 0 尖端 … 1 根部
   *          4  眼睛：xy = 眼球上的座標（-1..1）
   *          5  口腔的軟組織（舌頭、嘴角的皮）：頂點色 */
  var cHornA = SG.lin(0x1b1c17), cHornB = SG.lin(0x9a9176), cClA = SG.lin(0x100e0a), cClB = SG.lin(0x857b5e), cToothA = SG.lin(0x6e6040), cToothB = SG.lin(0xd6cba6), cTongue = SG.lin(0x3a1214), cWeb = SG.lin(0x2a1213);
  /* 骨板、骨刺：基部深、頂端是風化的骨色 */
  function hornCol(base, L, c0, c1) {
    c0 = c0 || cHornA; c1 = c1 || cHornB;
    return function (x, y, z, out) {
      var k = c01(Math.sqrt((x - base[0]) * (x - base[0]) + (y - base[1]) * (y - base[1]) + (z - base[2]) * (z - base[2])) / L);
      mix3(c0, c1, Math.pow(k, 1.3), out);
    };
  }

  /* 沿著一條中心線的位置：把線切細，用距離加權平均（不是挑最近的一點 —— 彎曲處的內側會突然跳過一段，腹甲的線就會折來折去）。
   * F = [[x, y, z, 半徑, 弧長, 相位, 腹面方向 x, y, z, 相位沿著線的變化率 x, y, z]…] → out = [中心 x, y, z, 弧長, 相位, 腹面方向 x, y, z, 半徑, 變化率 x, y, z] */
  function softAt(F, x, y, z, out) {
    var best = 1e9, i, k, d = softAt.d, a, w, W = 0;
    for (i = 0; i < F.length; i++) { a = F[i]; d[i] = (x - a[0]) * (x - a[0]) + (y - a[1]) * (y - a[1]) + (z - a[2]) * (z - a[2]); if (d[i] < best) best = d[i]; }
    for (k = 0; k < 12; k++) out[k] = 0;
    for (i = 0; i < F.length; i++) {
      a = F[i]; w = Math.exp(-(d[i] - best) / (0.35 * a[3] * a[3])); if (w < 1e-4) continue;
      W += w; out[0] += a[0] * w; out[1] += a[1] * w; out[2] += a[2] * w; out[3] += a[4] * w; out[4] += a[5] * w; out[5] += a[6] * w; out[6] += a[7] * w; out[7] += a[8] * w; out[8] += a[3] * w; out[9] += a[9] * w; out[10] += a[10] * w; out[11] += a[11] * w;
    }
    for (k = 0; k < 12; k++) out[k] /= W;
    return out;
  }
  softAt.d = new Float32Array(200);
  function fineLine(pts, vent, per, scute) {                   // pts：[x, y, z, 半徑]；vent(切線) = 腹面方向；兩端各往外延長一段，端點附近才不會被平均往中間拉
    var n = pts.length, F = [], s = 0, ph = 0, i, j, q, get = function (k) { return k < 0 ? pts[0].map(function (v, e) { return 2 * v - pts[1][e]; }) : k >= n ? pts[n - 1].map(function (v, e) { return 2 * v - pts[n - 2][e]; }) : pts[k]; };
    for (i = -1; i < n; i++) for (j = 0; j < per; j++) {
      var a = get(i - 1 < -1 ? -1 : i - 1), b = get(i), c = get(i + 1), d = get(i + 2 > n ? n : i + 2), t = j / per, p = [];
      for (q = 0; q < 4; q++) p.push(0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t));
      p[3] = Math.max(0.08, p[3]); F.push(p);
    }
    for (i = 0; i < F.length; i++) {
      if (i) { var l = len(sub(F[i], F[i - 1])); s += l; ph += l / scute((F[i][3] + F[i - 1][3]) * 0.5); }
      F[i][4] = s; F[i][5] = ph;
    }
    var s0 = F[per][4];
    for (i = 0; i < F.length; i++) { F[i][4] -= s0; var T = norm(sub(F[Math.min(F.length - 1, i + 1)], F[Math.max(0, i - 1)])), v = vent(T, i), g = 1 / scute(F[i][3]); F[i][6] = v[0]; F[i][7] = v[1]; F[i][8] = v[2]; F[i][9] = T[0] * g; F[i][10] = T[1] * g; F[i][11] = T[2] * g; }
    return F;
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

  /* ==================================================================== 直接寫頂點的小零件：角、棘、牙、眼睛、舌頭
   * 這些東西又細又尖，雕塑的格點抓不到，減面時也最先不見；直接寫就能剛好用最少的面 */
  function Parts() { this.P = []; this.N = []; this.C = []; this.M = []; this.D = []; this.I = []; this.W = []; this.S = []; this.T = []; }
  Parts.prototype.v = function (p, n, c, mt, bones, s, ao) {
    var l = len(n) || 1, q;
    this.P.push(p[0], p[1], p[2]); this.N.push(n[0] / l, n[1] / l, n[2] / l); this.C.push(c[0], c[1], c[2]);
    this.M.push(mt[0], 0, mt[1] || 0, 0); this.D.push(0, mt[2] ? 1 : 0, mt[2] || 0, ao === undefined ? 1 : ao);
    for (q = 0; q < 4; q++) { this.I.push(bones[q] ? bones[q][0] : 0); this.W.push(bones[q] ? bones[q][1] : 0); }
    this.S.push(s[0], s[1], s[2], s[3]);
    return this.P.length / 3 - 1;
  };
  Parts.prototype.tri = function (a, b, c) { this.T.push(a, b, c); };
  Parts.prototype.geometry = function () {
    var g = new THREE.BufferGeometry(), F = function (a, n) { return new THREE.BufferAttribute(new Float32Array(a), n); };
    g.setAttribute('position', F(this.P, 3)); g.setAttribute('normal', F(this.N, 3)); g.setAttribute('color', F(this.C, 3)); g.setAttribute('aM', F(this.M, 4)); g.setAttribute('aD', F(this.D, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(this.I), 4)); g.setAttribute('skinWeight', F(this.W, 4)); g.setAttribute('aS', F(this.S, 4));
    g.setIndex(this.T);
    return g;
  };
  /* 尖刺：a 根部中心 → b 尖端、r 根部半徑。o = { bones, n 邊數、seg 段數、bend 中段往外拱多少（向量）、flat 左右壓扁、ref 壓扁的方向、c0 / c1 根部與尖端的顏色、rough, det, pow 收尖的快慢, ao 根部的遮蔽 } */
  function thorn(X, a, b, r, o) {
    var n = o.n || 4, S = o.seg || 1, bend = o.bend || [0, 0, 0], ref = o.ref || UP, fl = o.flat || 1, rings = [], j, i, c = [0, 0, 0], c0 = o.c0 || cHornA, c1 = o.c1 || cHornB, mt = [o.rough || 0.5, 0, o.det === undefined ? 0.5 : o.det];
    var at = function (t) { var h = 4 * t * (1 - t); return [a[0] + (b[0] - a[0]) * t + bend[0] * h, a[1] + (b[1] - a[1]) * t + bend[1] * h, a[2] + (b[2] - a[2]) * t + bend[2] * h]; };
    for (j = 0; j < S; j++) {
      var t = j / S, p = at(t), T = norm(sub(at(Math.min(1, t + 0.05)), at(Math.max(0, t - 0.05)))), U = norm(cross(ref, T)), V = cross(T, U), rr = r * Math.pow(1 - t, o.pow || 0.8), ring = [];
      mix3(c0, c1, Math.pow(t, 0.9), c);
      for (i = 0; i < n; i++) {
        var g = TAU * (i + 0.5) / n, x = Math.cos(g), y = Math.sin(g), nr = [U[0] * x / fl + V[0] * y, U[1] * x / fl + V[1] * y, U[2] * x / fl + V[2] * y];
        ring.push(X.v([p[0] + (U[0] * x * fl + V[0] * y) * rr, p[1] + (U[1] * x * fl + V[1] * y) * rr, p[2] + (U[2] * x * fl + V[2] * y) * rr], add(nr, T, r / len(sub(b, a))), c, mt, o.bones, [1 - t, 0, 0, 3], j ? 1 : o.ao || 0.5));
      }
      rings.push(ring);
    }
    var tipT = norm(sub(b, at(0.9)));
    for (i = 0; i < n; i++) {
      var k = (i + 1) % n;
      for (j = 0; j < S - 1; j++) { X.tri(rings[j][i], rings[j][k], rings[j + 1][k]); X.tri(rings[j][i], rings[j + 1][k], rings[j + 1][i]); }
      // 尖端每一面各一個頂點，光影才不會在尖端糊成一團
      var L = rings[S - 1], q0 = L[i] * 3, q1 = L[k] * 3;
      X.tri(L[i], L[k], X.v(b, add([X.N[q0] + X.N[q1], X.N[q0 + 1] + X.N[q1 + 1], X.N[q0 + 2] + X.N[q1 + 2]], tipT, 0.4), c1, mt, o.bones, [0, 0, 0, 3], 1));
    }
  }

  /* ==================================================================== 身體 */
  function mats(M) {
    return M.mat('scale', { color: 0x2c3d2b, rough: 0.5, det: 1, amt: 0.85 })
      .mat('limb', { color: 0x2c3d2b, rough: 0.6, det: 1, amt: 0.85 })
      .mat('claw', { color: cClA, rough: 0.34, det: 2, amt: 0.3 });
  }
  function buildBody(X) {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.068, soft: 0.05, matSoft: 0.05, aoScale: 0.34, aoAmt: 0.9, dispMax: 0.03 })));

    /* 位移：只有大塊的肌肉起伏；鱗片與腹甲都在著色器裡算 */
    var dc = [NaN, NaN, NaN, 0];
    function trunkDisp(x, y, z) {
      if (x === dc[0] && y === dc[1] && z === dc[2]) return dc[3];
      dc[0] = x; dc[1] = y; dc[2] = z; dc[3] = N3(x * 1.7, y * 1.7, z * 1.7) * 0.02;
      return dc[3];
    }
    var lumpy = kit.bumpy(2.6, 0.014, 5);
    var body = function (o) { o.mat = 'scale'; o.disp = trunkDisp; o.soft = o.soft || 0.22; return o; };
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
      var p = K.pts;
      for (j = 0; j < K.n; j++)
        M.add(P.cone(p[j], p[j + 1], p[j][3], p[j + 1][3]), { bone: K.b[j >> 1], mat: 'scale', disp: lumpy, k: j > 1 ? 0.06 : j ? 0.1 : 0.18, soft: j > 1 ? 0.1 : 0.13 });
    });

    // ---- 前腿：上臂往外下方撐、手肘朝後外（前臂下半與腳掌在 buildFeet） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', lo = { mat: 'limb', disp: kit.bumpy(3.6, 0.012, 3), soft: 0.08 };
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
      var k = s < 0 ? 'L' : 'R', lo = { mat: 'limb', disp: kit.bumpy(3.6, 0.012, 7), soft: 0.08 };
      var Lg = function (o) { return opt(lo, o); };
      M.add(P.ellipsoid([s * 1.12, 1.24, -1.20], [0.48, 0.62, 0.62], [-0.3, 0, s * 0.5]), Lg({ bone: 'hp' + k, k: 0.3, soft: 0.13 }));
      M.add(P.cone([s * 0.98, 1.40, -1.30], [s * 1.46, 0.9, -0.92], 0.42, 0.29), Lg({ bone: 'hp' + k, k: 0.2 }));
      M.add(P.sphere([s * 1.47, 0.9, -0.9], 0.245), Lg({ bone: 'kn' + k, k: 0.1 }));
      var Xh = function (p) { return [s * p[0], p[1], p[2]]; };
      M.add(P.cone(Xh(LH[1]), Xh(lerp3(LH[1], LH[2], 0.72)), 0.275, 0.158), Lg({ bone: 'kn' + k, k: 0.1 }));
      M.add(P.ellipsoid([s * 1.5, 0.72, -1.14], [0.205, 0.27, 0.215], [0.6, 0, 0]), Lg({ bone: 'kn' + k, k: 0.1 }));          // 小腿肌
    });

    // ---- 棘：背上兩排往後掠的骨棘（內排大、外排小）、尾巴一排尾脊、每條脖子背面一排短棘。各自獨立、根部埋在肉裡 ----
    function surf(c, d, maxT) {
      var lo = 0, hi = maxT;
      for (var it = 0; it < 20; it++) { var mid = (lo + hi) * 0.5; if (M.dist(c[0] + d[0] * mid, c[1] + d[1] * mid, c[2] + d[2] * mid) < 0) lo = mid; else hi = mid; }
      return [c[0] + d[0] * lo, c[1] + d[1] * lo, c[2] + d[2] * lo];
    }
    var BI = M.boneIdx;
    [-1, 1].forEach(function (s) {
      for (var z = 0.5, n = 0; z > -1.95; z -= 0.41, n++) {
        var g = 0.8 + 0.25 * Math.sin(PI * c01((z + 1.95) / 2.45)) + 0.06 * Math.sin(n * 5.1 + s), bn = [[BI[z > 0.4 ? 'chest' : z > -0.8 ? 'spine' : 'hips'], 1]];
        var d0 = norm([s * 0.28, 1, 0]), p0 = surf([s * 0.17, 1.5, z], d0, 1.6);
        thorn(X, add(p0, d0, -0.05), add(p0, [s * 0.05, 0.24 * g, -0.2 * g]), 0.115 * g, { bones: bn, n: 4, seg: 2, bend: [0, 0.02, 0.03], flat: 0.55, ref: [0, 1, 0.3], c0: cHornA, c1: cHornB });
        var d1 = norm([s * 0.85, 1, 0]), p1 = surf([s * 0.3, 1.5, z - 0.2], d1, 1.8);
        thorn(X, add(p1, d1, -0.04), add(p1, [s * 0.11 * g, 0.12 * g, -0.13 * g]), 0.085 * g, { bones: bn, n: 4, flat: 0.6, ref: [s * 0.8, 0.6, 0.3] });
      }
    });
    for (i = 1; i < TP.length - 1; i++) {
      var a = TP[i], b = TP[i + 1], n2 = i < 4 ? 3 : 2;
      for (j = 0; j < n2; j++) {
        var t = (j + 0.5) / n2, r = lerp(a[3], b[3], t), c = [0, lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
        var tn = norm(sub(b, a)), up = norm([0, -tn[2], tn[1]]), base = add(c, up, r * 0.86), hgt = 0.1 + r * 0.5;
        thorn(X, base, add(add(base, up, hgt), tn, hgt * 0.75), Math.max(0.05, r * 0.3), { bones: [[BI[a[4]], 1]], n: 4, flat: 0.45, ref: up });
      }
    }
    NECK.forEach(function (K) {
      for (var q = 0; q < 6; q++) {
        var s = lerp(0.34, 0.95, q / 5) * K.S[K.n], k = 0;
        while (k < K.n - 1 && s > K.S[k + 1]) k++;
        var f = (s - K.S[k]) / K.L[k], A = K.pts[k], B = K.pts[k + 1], rr = lerp(A[3], B[3], f), V = mul(K.V[k], -1), T = K.T[k], c = lerp3(A, B, f), h = (0.44 - 0.03 * q) * rr + 0.035;
        var bs = add(c, V, rr * 0.88), e = k & 1 ? f * 0.5 + 0.5 : f * 0.5, j0 = k >> 1, w = c01(e - 0.5) * 0.9;           // 靠近下一個關節就跟著下一節一起動
        thorn(X, bs, add(add(bs, V, h), T, -h * 0.95), rr * 0.24, { bones: j0 < 3 ? [[BI[K.b[j0]], 1 - w], [BI[K.b[j0 + 1]], w]] : [[BI[K.b[3]], 1]], n: 3, flat: 0.55, ref: V });
      }
    });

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
        var lo = function (bone, kk, more) { return opt({ mat: 'limb', disp: kit.bumpy(3.6, 0.012, q[4]), bone: bone, k: kk }, more || {}); };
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

  /* ==================================================================== 頭（局部座標：原點 = 頭頸關節、+z = 吻端、+y = 頭頂）
   * 上半（顱骨、上顎）與下顎是兩個各自封閉的模型，沒有共用的面：張嘴時下顎整塊轉開，不會有東西被拉長黏在一起。
   * 口腔 = 從兩邊各挖掉一個橢球（CAVU、CAVL）；著色器用同一個橢球判斷哪裡是嘴巴裡面，嘴唇的邊緣才會乾淨 */
  var CAVU = [[0, -0.1, 0.30], [0.2, 0.085, 0.715]], CAVL = [[0, -0.088, 0.30], [0.158, 0.07, 0.655]], CAVZ = 0.262;                                  // 喉嚨的後壁要在脖子末端的圓頂（半徑 0.25）前面，圓頂才不會從嘴巴裡穿出來
  var EYE = [0.198, 0.07, 0.505], EYEN = [0.9, 0.1, 0.42], EYER = 0.05, NOS = [0.074, 0.056, 1.01];
  function cavity(C) {
    var e = P.ellipsoid(C[0], C[1]);
    return { d: function (x, y, z) { return SG.SDF.smax(e.d(x, y, z), CAVZ - z, 0.05); }, bb: e.bb };
  }
  function headBase() {
    var H = new SG.SDF.Model({ cell: 0.0165, soft: 0.02, matSoft: 0.01, aoScale: 0.1, aoAmt: 1, dispMax: 0.012 });
    return H.bone('head', null, [0, 0, 0]).bone('jaw', 'head', JAW_L).mat('scale', { color: 0x2c3d2b, rough: 0.5, det: 1, amt: 0.85 });
  }
  function buildSkull() {
    var H = headBase(), hb = kit.bumpy(9, 0.004, 4), A = function (p, k, o) { H.add(p, opt({ bone: 'head', mat: 'scale', k: k }, o || {})); };
    A(P.sphere([0, 0, 0], 0.262), 0);                                                                       // 以關節為中心的球：頭怎麼轉都蓋得住脖子的末端
    A(P.ellipsoid([0, 0.045, 0.24], [0.235, 0.145, 0.34]), 0.08, { disp: hb });                             // 顱骨：寬而扁
    A(P.chain([[0, 0.17, 0.12, 0.045], [0, 0.165, 0.36, 0.06], [0, 0.105, 0.70, 0.045], [0, 0.07, 0.95, 0.032]]), 0.08);              // 頭頂到鼻端的中脊
    A(P.ellipsoid([0, 0.0, 0.985], [0.085, 0.07, 0.075]), 0.05);                                            // 鈍的吻端
    [-1, 1].forEach(function (s) {
      A(P.chain([[s * 0.115, 0.03, 0.40, 0.125], [s * 0.088, 0.015, 0.70, 0.092], [s * 0.058, 0.004, 0.93, 0.068]]), 0.06);            // 吻部
      A(P.ellipsoid([s * 0.225, -0.012, 0.17], [0.125, 0.125, 0.225], [0, s * 0.25, 0]), 0.09);             // 毒腺與咬肌：三角形頭的兩個後角
      A(P.chain([[s * 0.242, -0.012, 0.56, 0.036], [s * 0.272, -0.006, 0.38, 0.048], [s * 0.285, 0.0, 0.16, 0.05]]), 0.05);             // 顴骨：從眼睛下面往後拉
      A(P.chain([[s * 0.128, 0.128, 0.72, 0.03], [s * 0.19, 0.15, 0.55, 0.048], [s * 0.236, 0.158, 0.41, 0.054], [s * 0.235, 0.15, 0.22, 0.045]]), 0.045);   // 眉骨：壓在眼睛上的一道稜
      A(P.chain([[s * 0.128, 0.122, 0.72, 0.03], [s * 0.088, 0.078, 0.92, 0.03]]), 0.05);                   // 眼前到鼻孔的稜線
      A(P.chain([[s * 0.262, -0.062, 0.20, 0.04], [s * 0.225, -0.066, 0.46, 0.038], [s * 0.172, -0.066, 0.72, 0.036], [s * 0.108, -0.062, 0.92, 0.035], [s * 0.03, -0.058, 1.01, 0.034]]), 0.035);   // 上唇：一道厚邊，牙齒從這裡長出來
      A(P.ellipsoid([s * 0.138, -0.052, 0.845], [0.044, 0.05, 0.062]), 0.03);                               // 毒牙的牙鞘
      A(P.ellipsoid([s * 0.064, 0.05, 0.985], [0.038, 0.032, 0.05]), 0.03);                                 // 隆起的鼻孔
      A(P.chain([[s * 0.222, 0.03, 0.59, 0.018], [s * 0.247, 0.026, 0.5, 0.021], [s * 0.256, 0.046, 0.41, 0.02]]), 0.02);            // 下眼瞼
    });
    H.add(cavity(CAVU), { bone: 'head', sub: true, k: 0.018, mat: 'scale', noSkin: true });
    [-1, 1].forEach(function (s) {
      H.add(P.sphere([s * NOS[0], NOS[1], NOS[2]], 0.021), { bone: 'head', sub: true, k: 0.01, mat: 'scale', noSkin: true });
      H.add(P.ellipsoid([s * 0.232, 0.072, 0.505], [0.055, 0.04, 0.075], [0, s * 0.2, 0]), { bone: 'head', sub: true, k: 0.018, mat: 'scale', noSkin: true });
    });
    H.build();
    return H;
  }
  function buildJaw() {
    var H = headBase(), J = function (p, k, o) { H.add(p, opt({ bone: 'jaw', mat: 'scale', k: k }, o || {})); };
    [-1, 1].forEach(function (s) {
      J(P.chain([[s * 0.225, -0.115, 0.06, 0.082], [s * 0.198, -0.15, 0.34, 0.062], [s * 0.146, -0.152, 0.66, 0.05], [s * 0.086, -0.146, 0.88, 0.045], [s * 0.025, -0.138, 0.965, 0.043]]), 0.04);      // 下頜骨
      J(P.ellipsoid([s * 0.225, -0.165, 0.09], [0.065, 0.085, 0.12]), 0.05);                                // 下顎角
    });
    J(P.ellipsoid([0, -0.17, 0.44], [0.17, 0.052, 0.46]), 0.06);                                            // 下巴底
    J(P.ellipsoid([0, -0.18, 0.2], [0.19, 0.085, 0.24]), 0.08);                                             // 喉
    J(P.ellipsoid([0, -0.152, 0.945], [0.062, 0.05, 0.062]), 0.04);
    H.add(cavity(CAVL), { bone: 'jaw', sub: true, k: 0.018, mat: 'scale', noSkin: true });
    H.build();
    return H;
  }
  /* 牙、角、眼睛、舌頭、嘴角的皮（頭部局部座標；骨頭 0 = 頭、1 = 下顎） */
  function lipX(z) { var k = (z - 0.30) / 0.715; return 0.2 * Math.sqrt(Math.max(0, 1 - k * k)) + 0.018; }
  function lipLX(z) { var k = (z - 0.30) / 0.655; return 0.158 * Math.sqrt(Math.max(0, 1 - k * k)) + 0.016; }
  function headParts() {
    var X = new Parts(), hB = [[0, 1]], jB = [[1, 1]];
    var tooth = function (b, a, e, r, o) { thorn(X, a, e, r, opt({ bones: b, n: 3, c0: cToothA, c1: cToothB, rough: 0.28, det: 0, ao: 0.6 }, o || {})); };
    var horn = function (b, a, e, r, o) { thorn(X, a, e, r, opt({ bones: b }, o || {})); };
    [-1, 1].forEach(function (s) {
      // 毒牙：從牙鞘彎下來、尖端往後勾
      tooth(hB, [s * 0.142, -0.07, 0.86], [s * 0.152, -0.36, 0.735], 0.036, { n: 5, seg: 3, bend: [s * 0.01, -0.01, 0.045], pow: 0.7 });
      [[0.95, 0.075, 0.018], [0.745, 0.07, 0.018], [0.66, 0.095, 0.022], [0.565, 0.07, 0.018], [0.475, 0.082, 0.019], [0.39, 0.055, 0.016], [0.31, 0.045, 0.015]].forEach(function (q) {
        var x = lipX(q[0]); tooth(hB, [s * x, -0.083, q[0]], [s * (x + 0.004), -0.09 - q[1], q[0] - 0.022], q[2]);
      });
      [[0.9, 0.115, 0.022, 1], [0.79, 0.06, 0.016], [0.70, 0.08, 0.018], [0.61, 0.058, 0.016], [0.52, 0.065, 0.016], [0.42, 0.05, 0.015]].forEach(function (q) {
        var x = lipLX(q[0]); tooth(jB, [s * x, -0.112, q[0]], [s * (x + 0.006), -0.104 + q[1], q[0] - 0.02], q[2]);
      });
      // 角：主角從後腦往後上方掠；副角在後面外側；顴骨與下顎角各一根
      horn(hB, [s * 0.135, 0.15, 0.13], [s * 0.255, 0.33, -0.44], 0.062, { n: 5, seg: 3, bend: [s * 0.02, 0.05, 0.02] });
      horn(hB, [s * 0.215, 0.10, 0.09], [s * 0.4, 0.17, -0.27], 0.05, { n: 4, seg: 2, bend: [s * 0.02, 0.02, 0] });
      horn(hB, [s * 0.292, -0.01, 0.10], [s * 0.475, -0.02, -0.15], 0.045, { n: 4, seg: 1 });
      horn(jB, [s * 0.25, -0.18, 0.08], [s * 0.385, -0.285, -0.12], 0.04, { n: 4, seg: 1 });
      horn(jB, [s * 0.165, -0.195, 0.4], [s * 0.225, -0.3, 0.24], 0.032, { n: 3 });
      horn(jB, [s * 0.11, -0.185, 0.68], [s * 0.145, -0.27, 0.56], 0.026, { n: 3 });
      // 眉上的小刺
      horn(hB, [s * 0.212, 0.195, 0.44], [s * 0.262, 0.29, 0.29], 0.034, { n: 4 });
      horn(hB, [s * 0.17, 0.182, 0.57], [s * 0.2, 0.25, 0.46], 0.027, { n: 3 });
    });
    horn(hB, [0, 0.195, 0.2], [0, 0.34, -0.1], 0.042, { n: 4 });                                            // 頭頂正中一前一後
    horn(hB, [0, 0.185, 0.04], [0, 0.34, -0.3], 0.048, { n: 4 });
    horn(hB, [0, 0.092, 0.93], [0, 0.175, 0.855], 0.03, { n: 4 });                                          // 鼻端的小角
    // 眼睛：露在眼窩外的那一面球冠；瞳孔、虹膜在著色器裡畫
    [-1, 1].forEach(function (s) {
      var N = norm([s * EYEN[0], EYEN[1], EYEN[2]]), U = norm(cross(UP, N)), V = cross(N, U), sg = s > 0 ? -1 : 1, ce = [s * EYE[0], EYE[1], EYE[2]], ring = [];
      var put = function (a, b) {                                                                            // a = 離視軸的角度、b = 方位
        var x = Math.sin(a) * Math.cos(b), y = Math.sin(a) * Math.sin(b), z = Math.cos(a), n = [U[0] * x + V[0] * y + N[0] * z, U[1] * x + V[1] * y + N[1] * z, U[2] * x + V[2] * y + N[2] * z];
        return X.v(add(ce, n, EYER), n, [1, 1, 1], [0.1, 0, 0], hB, [x * sg, y, z, 4], 1);
      };
      var c = put(0, 0), i;
      [0.75, 1.45].forEach(function (a) { var r = []; for (i = 0; i < 6; i++) r.push(put(a, TAU * i / 6)); ring.push(r); });
      for (i = 0; i < 6; i++) { var k = (i + 1) % 6; X.tri(c, ring[0][i], ring[0][k]); X.tri(ring[0][i], ring[1][i], ring[1][k]); X.tri(ring[0][i], ring[1][k], ring[0][k]); }
    });
    // 舌頭：平躺在口底、前端分叉往上翹
    (function () {
      var st = [[0.27, -0.13, 0.048], [0.46, -0.122, 0.046], [0.66, -0.108, 0.034]], row = [], m = [0.24, 0, 0];
      st.forEach(function (q) { row.push([[-q[2], q[1] - 0.008, q[0]], [0, q[1] + 0.012, q[0]], [q[2], q[1] - 0.008, q[0]]].map(function (p, i) { return X.v(p, [(i - 1) * 0.6, 1, 0], cTongue, m, jB, [0, 0, 0, 5], lerp(0.35, 0.9, (q[0] - 0.27) / 0.4)); })); });
      for (var j = 0; j < 2; j++) for (var i = 0; i < 2; i++) { X.tri(row[j][i], row[j + 1][i], row[j + 1][i + 1]); X.tri(row[j][i], row[j + 1][i + 1], row[j][i + 1]); }
      [-1, 1].forEach(function (s) {
        var e = X.v([s * 0.052, -0.04, 0.9], [s * 0.3, 1, -0.3], cTongue, m, jB, [0, 0, 0, 5], 1), o = s < 0 ? row[2][0] : row[2][2];
        if (s < 0) X.tri(row[2][1], o, e); else X.tri(o, row[2][1], e);
        if (s < 0) X.tri(o, row[2][1], e); else X.tri(row[2][1], o, e);                                      // 背面
      });
    })();
    // 嘴角的皮：上下唇的最後面各接一邊、中間往裡凹，張嘴時只有這一小片會伸展（本來就是軟的），閉嘴時收在嘴唇裡面
    [-1, 1].forEach(function (s) {
      var zs = [0.2, 0.4], rows = [0, 0.5, 1].map(function (h) {
        return zs.map(function (z, i) {
          var x = lerp(lipX(z) - 0.004, lipLX(z) + 0.012, h), dip = 4 * h * (1 - h);
          return [s * (x - 0.05 * dip * i), lerp(-0.075, -0.115, h), z - 0.11 * dip * i, h];
        });
      });
      [1, -1].forEach(function (side) {
        var id = rows.map(function (r) { return r.map(function (p) { return X.v([p[0] - s * 0.002 * (side < 0 ? 1 : 0), p[1], p[2]], [s * side, 0, 0.35 * side], cWeb, [0.3, 0, 0], [[0, 1 - p[3]], [1, p[3]]], [0, 0, 0, 5], 0.55); }); });
        for (var j = 0; j < 2; j++) for (var i = 0; i < 1; i++) {
          var a = id[j][i], b = id[j][i + 1], c = id[j + 1][i], d = id[j + 1][i + 1];
          if (s * side > 0) { X.tri(a, b, d); X.tri(a, d, c); } else { X.tri(a, d, b); X.tri(a, c, d); }
        }
      });
    });
    return X;
  }

  /* 雕出來的幾何補上 aS（這一點在身上的哪裡，說明見「皮膚」）；要在減面之後做 */
  function tagHead(g, w) {
    var p = g.attributes.position.array, n = p.length / 3, a = new Float32Array(n * 4);
    for (var i = 0; i < n; i++) { a[i * 4] = p[i * 3]; a[i * 4 + 1] = p[i * 3 + 1]; a[i * 4 + 2] = p[i * 3 + 2]; a[i * 4 + 3] = w; }
    g.setAttribute('aS', new THREE.BufferAttribute(a, 4)); g.attributes.color.array.fill(1);
    return g;
  }
  var FT = null, OUT = new Float64Array(12);
  function fine() {                                        // 軀幹（胸口 → 尾端）與九條脖子的細分中心線
    if (FT) return;
    FT = fineLine(CL.map(function (q) { return [0, q[0], q[1], q[2]]; }), function (T) { return norm([0, T[2], -T[1]]); }, 6, function (r) { return Math.max(0.13, 0.26 * r); });
    NECK.forEach(function (K) {
      var v = null;
      K.fl = fineLine(K.pts, function (T) { v = norm(sub(v || K.V[0], mul(T, dot(v || K.V[0], T)))); return v; }, 4, function () { return Math.max(0.12, 0.48 * (K.ctl[0][3] + K.ctl[4][3]) * 0.5); });
    });
  }
  function belly(F, x, y, z) {                             // → [背腹 -1..1, 弧長, 相位, 半徑]
    var o = softAt(F, x, y, z, OUT), a = x - o[0], b = y - o[1], c = z - o[2];
    return [(a * o[5] + b * o[6] + c * o[7]) / ((Math.sqrt(a * a + b * b + c * c) + 1e-6) * (Math.sqrt(o[5] * o[5] + o[6] * o[6] + o[7] * o[7]) + 1e-6)), o[3], o[4], o[8]];
  }
  function tagBody(g, M) {
    fine();
    var p = g.attributes.position.array, nr = g.attributes.normal.array, n = p.length / 3, a = new Float32Array(n * 4), si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, am = g.attributes.aM.array, ca = g.attributes.color.array, own = {}, wn = new Float32Array(HEADS), i, q;
    NECK.forEach(function (K) { K.b.concat([K.hd, K.jw]).forEach(function (b) { own[M.boneIdx[b]] = K.i; }); });
    for (i = 0; i < n; i++) {
      var x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], bk = -1, bw = 0, w2 = 0, limb = c01((am[i * 4] - 0.5) / 0.1), T = belly(FT, x, y, z), line = FT;
      wn.fill(0);
      for (q = 0; q < 4; q++) { var o = own[si[i * 4 + q]]; if (o !== undefined) wn[o] += sw[i * 4 + q]; }
      for (q = 0; q < HEADS; q++) if (wn[q] > bw) { w2 = bw; bw = wn[q]; bk = q; } else if (wn[q] > w2) w2 = wn[q];
      var c = lerp(T[0], Math.min(T[0], 0.1), sm(1.6, 2.05, y)), ph = T[2], e = -3, t = sm(0.3, 0.7, bw), end = null;
      if (t > 0) {
        var K = NECK[bk], J = K.J, Tl = K.T[K.n - 1], N = belly(K.fl, x, y, z);
        c = lerp(c, lerp(Math.min(N[0], 0.2), N[0], sm(0.25, 0.75, N[1])), t) - 1.2 * w2;                    // 脖根跟肩膀、跟別條脖子交界的地方不畫腹甲，兩套相位才不會混在一起
        e = lerp(-3, -1, sm(0.05, 0.4, bw)); if (t > 0.5) { ph = N[2]; line = K.fl; }
        if (Math.hypot(x - J[0], y - J[1], z - J[2]) < 0.5) { e = (x - J[0]) * Tl[0] + (y - J[1]) * Tl[1] + (z - J[2]) * Tl[2]; if (e > -0.3) end = K; }
      }
      am[i * 4 + 1] = x / T[3];
      a[i * 4] = lerp(c, Math.min(c, 0.05), limb); a[i * 4 + 2] = e;
      var h = 0.03, gx = (belly(line, x + h, y, z)[2] - belly(line, x - h, y, z)[2]) / (2 * h), gy = (belly(line, x, y + h, z)[2] - belly(line, x, y - h, z)[2]) / (2 * h), gz = (belly(line, x, y, z + h)[2] - belly(line, x, y, z - h)[2]) / (2 * h);
      // 變化率不可以跟中心線的方向差太多：彎曲處的內側離好幾段一樣近，差分會算出亂轉的方向，腹甲的線就捲成漩渦
      softAt(line, x, y, z, OUT);
      var tx = OUT[9], ty = OUT[10], tz = OUT[11], dv = Math.hypot(gx - tx, gy - ty, gz - tz), lm = 0.4 * Math.hypot(tx, ty, tz);
      if (dv > lm) { lm /= dv; gx = tx + (gx - tx) * lm; gy = ty + (gy - ty) * lm; gz = tz + (gz - tz) * lm; }
      ca[i * 3] = gx; ca[i * 3 + 1] = gy; ca[i * 3 + 2] = gz; a[i * 4 + 1] = ph - gx * x - gy * y - gz * z;
      if (end) {                                             // 脖子的末端（平常藏在頭裡）：圓頭壓成平的切口；aS.x、aM.y 改成在切面上的位置（往腹面、往旁邊，半徑 = 1），著色器才畫得出脊骨與氣管。側面的 aS.x 本來就等於這個值，接得起來
        var Q = [x - J[0], y - J[1], z - J[2]], s = end.hs, R = HR0 * s, bw2 = end.V[end.n - 1], nt = nr[i * 3] * Tl[0] + nr[i * 3 + 1] * Tl[1] + nr[i * 3 + 2] * Tl[2], nl;
        am[i * 4 + 1] = dot(Q, cross(bw2, Tl)) / R;
        if (e <= 0) continue;
        a[i * 4] = dot(Q, bw2) / R; a[i * 4 + 2] = e / s;
        for (q = 0; q < 3; q++) { p[i * 3 + q] -= Tl[q] * e * 0.7; nr[i * 3 + q] += Tl[q] * nt * 2.3; }
        nl = Math.hypot(nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2]) || 1; for (q = 0; q < 3; q++) nr[i * 3 + q] /= nl;
      }
    }
    g.setAttribute('aS', new THREE.BufferAttribute(a, 4));
    return g;
  }
  /* 腳上的爪是薄片，跟雕出來的腳合在一起：用細節貼圖的種類分開（鱗片 = 1） */
  function tagFeet(g, M) {
    var keep = g.attributes.color.array.slice(), a, c, d = g.attributes.aD.array;
    tagBody(g, M); a = g.attributes.aS.array; c = g.attributes.color.array;
    for (var i = 0; i < a.length / 4; i++) if (d[i * 4] < 0.5) { a[i * 4] = 0; a[i * 4 + 3] = 3; c.set(keep.subarray(i * 3, i * 3 + 3), i * 3); }
    return g;
  }
  /* 把頭的幾何複製一份到第 K 條脖子的末端：縮放、旋轉、平移，蒙皮索引改成這顆頭自己的骨頭 */
  function placeHead(g, M, K) {
    var n = g.attributes.position.count, out = g.clone();
    var pa = out.attributes.position.array, na = out.attributes.normal.array, si = out.attributes.skinIndex.array, ca = out.attributes.color.array, w = out.attributes.aS.array;
    var tone = 0.9 + 0.2 * (((K.i * 37) % 11) / 10);                     // 每顆頭的深淺略有不同
    var X = K.X, U = K.U, D = K.d, J = K.J, s = K.hs, map = [M.boneIdx[K.hd], M.boneIdx[K.jw]];
    for (var i = 0; i < n; i++) {
      var x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2];
      pa[i * 3] = J[0] + (X[0] * x + U[0] * y + D[0] * z) * s; pa[i * 3 + 1] = J[1] + (X[1] * x + U[1] * y + D[1] * z) * s; pa[i * 3 + 2] = J[2] + (X[2] * x + U[2] * y + D[2] * z) * s;
      x = na[i * 3]; y = na[i * 3 + 1]; z = na[i * 3 + 2];
      na[i * 3] = X[0] * x + U[0] * y + D[0] * z; na[i * 3 + 1] = X[1] * x + U[1] * y + D[1] * z; na[i * 3 + 2] = X[2] * x + U[2] * y + D[2] * z;
      if (w[i * 4 + 3] < 2.5) { ca[i * 3] *= tone; ca[i * 3 + 1] *= tone; ca[i * 3 + 2] *= tone; }
      for (var q = 0; q < 4; q++) si[i * 4 + q] = map[si[i * 4 + q]] || map[0];
    }
    return out;
  }
  /* 把幾個幾何（屬性格式相同、共用骨架）合併成一個 */
  function merge(geos) {
    var names = Object.keys(geos[0].attributes), nv = 0, ni = 0;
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

  var MATOPT = { detA: 'scales', detB: 'rock', scaleA: 2.3, scaleB: 1.6, bumpA: 0.0075, bumpB: 0.01, rim: [0.07, 0.09, 0.09, 3.0] };
  /* 皮膚：在 cmat 的材質上改寫顏色、凹凸、粗糙度與自發光。vS = aS（這一點在身上的哪裡） */
  function skinHook(mat) {
    var base = mat.onBeforeCompile, v3 = function (a) { return 'vec3(' + a.map(function (x) { return x.toFixed(4); }).join(',') + ')'; }, L = function (h) { return v3(SG.lin(h)); };
    mat.onBeforeCompile = function (sh) {
      base(sh);
      var f = sh.fragmentShader, swap = function (a, b) { if (f.split(a).length !== 2) throw Error('九頭蛇皮膚：著色器對不上 ' + a); f = f.split(a).join(b); };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;\nvarying vec4 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS;');
      swap('#include <common>', `#include <common>
varying vec4 vS;
vec3 hyE = vec3(0.0);                      // 自發光
float hyR = -1.0;                          // 指定的粗糙度（-1 = 照頂點的）
float hyEll(vec3 p, vec3 c, vec3 r){ vec3 q = (p - c) / r; float a = length(q), b = length(q / r); return a * (a - 1.0) / max(b, 1e-4); }
float hyLine(float x, float w){ float e = abs(fract(x) - 0.5) * 2.0, a = fwidth(x) * 1.5; return smoothstep(1.0 - w - a, 1.0 - w * 0.3 + a * 0.5, e) * clamp(0.6 / max(a, 0.01) - 0.4, 0.0, 1.0); }   // 每 1 一條縫；遠看細到不到一個像素就淡掉，才不會閃`);
      swap('triS(uDetA, vRest * uDetS.x, w)', 'triS(uDetA, vRest * (uDetS.x * (vS.w > 0.5 ? 1.5 : 1.0)), w)');
      swap('diffuseColor.rgb *= gTone;', `
  if (vS.w < 2.5) {
    float hyP = vS.y + dot(vColor.rgb, vRest);
    vec3 cB0 = ${L(0x2b352e)}, cB1 = ${L(0x506157)}, cSide = ${L(0x787e60)}, cBel = ${L(0x9c9377)}, cSeam = ${L(0x4a4534)}, c;
    if (vS.w < 0.5) {
      float k = vS.x, ven = smoothstep(0.5, 0.62, k);
      c = mix(cB0, cB1, smoothstep(-0.95, -0.3, k));
      c = mix(c, cSide, smoothstep(-0.35, 0.5, k) * 0.85) * (0.9 + 0.2 * texture2D(uNoiseT, vRest.zy * 0.35 + vRest.x * 0.2).r);
      // 每片鱗：尖端磨亮、縫裡積垢（同一個底色，不另外加花紋）
      c *= 0.74 + 0.5 * smoothstep(0.42, 0.85, dA.r);
      // 背上一排排帶稜的骨甲（像鱷魚的背）：往兩側漸漸變回細鱗
      float arm = smoothstep(-0.25, -0.62, k) * smoothstep(-2.0, -2.8, vS.z);
      if (arm > 0.0) {
        vec2 g = vec2(vM.y / 0.215, hyP * 1.5); g.y += 0.5 * step(0.5, fract(floor(g.x) * 0.5)); vec2 d2 = abs(fract(g) - 0.5) * 2.0, aa = fwidth(g) * 2.0;
        float ed = max(d2.x, d2.y), px = max(aa.x, aa.y), wide = clamp(1.4 - px * 1.6, 0.0, 1.0), near = clamp(1.3 - px * 7.0, 0.0, 1.0), pl = 1.0 - smoothstep(0.72 - px, 0.98, ed), keel = pow(1.0 - d2.x, 1.5) * pl;
        arm *= wide;
        c *= mix(1.0, 0.45 + 0.6 * pl + 0.5 * keel, arm); gTone = mix(gTone, 0.75 + 0.25 * gTone, arm);
        gH = mix(gH, (gH * 0.3 + 0.02 * pl + 0.022 * keel) * near, arm); gRough += 0.16 * arm * (1.0 - near);      // 遠看時縫比一個像素還細：凹凸要收掉，不然整片都是黑白碎點
      }
      float seam = hyLine(hyP, 0.12), f0 = fract(hyP);
      vec3 bel = mix(cSide, cBel, smoothstep(0.5, 0.8, k)) * (0.8 + 0.3 * f0);                                 // 每片腹甲後緣亮、前緣藏在上一片底下
      bel = mix(bel, cSeam, seam * 0.7);
      c = mix(c, bel, ven);
      gTone = mix(gTone, mix(1.0, gTone, 0.14), ven);
      gH = mix(gH, gH * 0.12 + 0.014 * (f0 * f0 * (1.0 - smoothstep(0.86, 1.0, f0))), ven);
      gRough += mix(-0.02, 0.04, ven);
      float mud = smoothstep(0.75, 0.08, vRest.y) * 0.7; c = mix(c, ${L(0x3a352b)}, mud); gRough += 0.2 * mud;       // 腳與肚子底下的乾泥
      // 脖子的斷面（平常藏在頭裡）：邊緣不整齊；外圈一層皮，裡面是一束束暗紅的肌肉，中間偏上是脊骨、偏下是氣管
      if (vS.z > -0.04) {
        vec2 cp = vec2(vM.y, -vS.x) * 0.25;
        float nz = texture2D(uNoiseT, vRest.xy * 1.7 + vRest.z).r, n2 = texture2D(uNoiseT, cp * 3.1).r, n3 = texture2D(uNoiseT, cp * 9.0 + 0.3).r, cutK = smoothstep(0.0, 0.02, vS.z + (nz - 0.5) * 0.09);
        vec2 b = cp - vec2(0.0, 0.05); b.x = abs(b.x); float w = (n3 - 0.5) * 0.02;
        float vert = min(length(b * vec2(0.85, 1.1)) - 0.04, min(length(vec2(max(b.x - 0.075, 0.0), b.y - 0.03 - b.x * 0.35)) - 0.011, length(vec2(b.x, max(abs(b.y - 0.07) - 0.03, 0.0))) - 0.012)) + w;      // 脊椎骨：椎體＋兩側的橫突＋往背上的棘突
        float bone = 1.0 - smoothstep(-0.004, 0.006, vert), pith = 1.0 - smoothstep(0.008, 0.016, length(b - vec2(0.0, 0.03)) + w), ra = length((cp + vec2(0.0, 0.1)) * vec2(0.75, 1.15)) + w, pipe = 1.0 - smoothstep(0.04, 0.05, ra), hole = 1.0 - smoothstep(0.026, 0.038, ra);
        vec3 m = mix(${L(0x3a120e)}, ${L(0x140404)}, smoothstep(0.3, 0.7, n2)) * (0.7 + 0.6 * n3);
        m = mix(m, ${L(0x5a4234)}, smoothstep(0.215, 0.24, length(cp) + w) * 0.5);
        m = mix(m, mix(${L(0x5e4c38)}, ${L(0x3a1510)}, smoothstep(0.35, 0.7, n2)), bone); m = mix(m, ${L(0x120404)}, max(pith, hole)); m = mix(m, ${L(0x4a221a)}, pipe * (1.0 - hole) * 0.8);
        c = mix(c, m, cutK); gH = mix(gH, 0.02 * n2 + 0.012 * bone - 0.012 * pith - 0.03 * hole, cutK); gTone = mix(gTone, 1.0, cutK); gRough = mix(gRough, 0.1 * bone - 0.06, cutK);
      }
    } else {
      vec3 p = vS.xyz; float ax = abs(p.x); bool jaw = vS.w > 1.5; vec3 q = vec3(ax, p.yz);
      c = mix(cSide, cB1, smoothstep(-0.04, 0.05, p.y)) * vColor.rgb; c = mix(c, cB0, smoothstep(0.05, 0.17, p.y) * 0.85);
      c = mix(c, cB0, (1.0 - smoothstep(0.02, 0.06, abs(p.y - 0.045 + (0.5 - p.z) * 0.12))) * smoothstep(0.52, 0.42, p.z) * smoothstep(-0.05, 0.15, p.z) * 0.8);   // 眼睛後面一道深色的過眼紋
      // 唇鱗：沿著嘴邊一片片較大的鱗
      float band = jaw ? smoothstep(-0.185, -0.17, p.y) : smoothstep(-0.018, -0.03, p.y); band *= smoothstep(0.02, 0.12, p.z);
      float lz = p.z * 14.0 + (jaw ? 0.5 : 0.0), ls = hyLine(lz, 0.14), lf = fract(lz) - 0.5;
      vec3 lip = mix(cSide, cBel, jaw ? 0.3 : 0.26) * (1.05 - 0.4 * abs(lf));
      lip = mix(lip, cB0, ls * 0.7);
      c = mix(c, lip, band * 0.85);
      gTone = mix(gTone, 1.0 + (gTone - 1.0) * 0.25, band);
      gH = mix(gH * 0.8, gH * 0.2 + 0.005 * (1.0 - 4.0 * lf * lf), band);
      if (jaw) { float un = smoothstep(-0.165, -0.2, p.y); c = mix(c, cBel * 0.8, un * 0.85); }
      float so = length((q - ${v3([EYE[0] + 0.02, EYE[1], EYE[2]])}) * vec3(1.0, 1.3, 0.8)); c *= mix(0.22, 1.0, smoothstep(0.046, 0.078, so));      // 眼窩
      c *= mix(0.12, 1.0, smoothstep(0.016, 0.034, length(q - ${v3(NOS)})));                                    // 鼻孔
      float cutK = smoothstep(-0.19, -0.215, p.z); c = mix(c, ${L(0x3a0f0d)} * (0.6 + 0.8 * gTone), cutK);              // 後面的斷面（平常藏在脖子裡）
      // 口腔
      float cd = jaw ? hyEll(p, ${v3(CAVL[0])}, ${v3(CAVL[1])}) : hyEll(p, ${v3(CAVU[0])}, ${v3(CAVU[1])});
      float inn = (1.0 - smoothstep(0.002, 0.014, cd)) * smoothstep(0.24, 0.255, p.z), deep = smoothstep(0.75, 0.3, p.z);
      float gum = (1.0 - smoothstep(0.012, 0.03, cd)) * smoothstep(0.02, 0.1, p.z), hole = length(vec2(ax, (p.y + 0.1) * 1.3));
      deep = max(deep, 1.0 - smoothstep(0.262, 0.3, p.z));
      vec3 fl = mix(${L(0x583130)}, ${L(0x1d0c0d)}, deep);
      float rg = sin(p.z * 95.0 + ax * 22.0);
      fl *= 0.9 + 0.12 * rg * (1.0 - deep);
      c = mix(c, ${L(0x4a2624)}, gum * 0.8); c = mix(c, fl, inn);
      gTone = mix(gTone, 1.0, max(inn, gum)); gH = mix(gH, 0.0012 * rg, max(inn, gum));
      hyR = mix(clamp(vM.x + gRough + 0.02, 0.05, 1.0), 0.32, max(inn, gum * 0.7));
      float back = 1.0 - smoothstep(0.25, 0.32, p.z); c = mix(c, ${L(0x1a0b0c)}, back * smoothstep(0.24, 0.17, ax) * smoothstep(0.1, 0.16, p.z) * step(-0.17, p.y) * (jaw ? step(-0.14, p.y) : step(p.y, 0.0)));
      float gd = length((p - vec3(0.0, -0.1, 0.25)) * vec3(1.0, 1.0, 0.75)); hyE = vec3(0.1, 0.3, 0.05) * max(inn, gum) * (0.34 * exp(-gd * gd * 190.0) + 0.045 * exp(-gd * gd * 30.0));         // 只有喉嚨深處透出毒綠的光，越往外越暗
    }
    diffuseColor.rgb = c;
  } else if (vS.w > 3.5 && vS.w < 4.5) {
    // 眼睛：直立的瞳孔、放射狀的虹膜、深色的邊
    vec2 e = vS.xy; float r = length(e), sl = abs(e.x) / max(0.02, 0.17 * sqrt(max(0.0, 1.0 - e.y * e.y * 1.3))), ir = 1.0 - smoothstep(0.7, 0.9, r), a = fwidth(e.x) * 3.0;
    float pu = smoothstep(0.75, 1.15 + a, sl), st = 0.8 + 0.2 * sin(atan(e.y, e.x) * 26.0);
    vec3 ic = mix(vec3(1.0, 0.82, 0.14), vec3(0.24, 0.42, 0.04), smoothstep(0.1, 0.75, r)) * st;
    float lid = mix(0.25, 1.0, smoothstep(0.62, 0.05, e.y));                                                   // 上緣在眉骨的陰影裡
    diffuseColor.rgb = mix(vec3(0.006), ic * 0.3 * lid, ir * pu); hyE = ic * ir * pu * lid * mix(1.35, 0.12, smoothstep(0.1, 0.78, r));
    gTone = 1.0; gH = 0.0;
  }
  diffuseColor.rgb *= gTone;`);
      swap('normal = normalize(abs(det) * normal - gr);', 'gr *= min(1.0, 0.6 * abs(det) / max(length(gr), 1e-9)); normal = normalize(abs(det) * normal - gr);');      // 鱗片邊緣的高度是突然跳的，斜率不設上限就會冒出一排一排的白點
      swap('float metalnessFactor = vM.y * (1.0 - uStone);', 'float metalnessFactor = 0.0;');
      swap('float roughnessFactor = mix(clamp(vM.x + gRough, 0.04, 1.0), 0.88, uStone);', 'float roughnessFactor = mix(hyR >= 0.0 ? hyR : clamp(vM.x + gRough, 0.04, 1.0), 0.88, uStone);');
      swap('totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);', 'totalEmissiveRadiance += (vColor.rgb * vM.z + hyE) * (1.0 - uStone);');
      sh.fragmentShader = f;
    };
    mat.customProgramCacheKey = function () { return 'cm|hydra'; };
    return mat;
  }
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
    dieDur: 5.0,
    actEvery: [7, 11],
    actDur: 3.0,
    actHit: 0.4,
    fallAt: [2.55, 3.4, 4.0],                                // 倒地時胸口、臀部、尾巴著地的時間（秒，從 0 = 最後一顆頭被斬落起算）
    hkDur: 1.7,                                              // 斬落一顆頭之後，斷頸掙扎到癱軟幾秒（表演用：hk 從 0 走到 1 的時間）

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var X = new Parts(), M = buildBody(X); lap('body');
      var U = buildSkull(), L = buildJaw(); lap('head');
      var F = buildFeet(); lap('feet');
      var slim = SG.SDF.slim, body = M.stats.tris, bits = headParts().geometry();
      var geos = [tagBody(slim(M.geometry, 'hydra', 'body'), M), tagFeet(slim(merge([F.geometry].concat(F.sheets.map(function (sh) { return sh.geometry; }))), 'hydra', 'feet'), M), X.geometry()];
      var head = merge([tagHead(slim(U.geometry, 'hydra', 'skull'), 1), tagHead(slim(L.geometry, 'hydra', 'jaw'), 2), bits]);                              // 身上的九顆頭
      U.geometry = merge([tagHead(slim(U.geometry, 'hydra', 'skullNear'), 1), tagHead(slim(L.geometry, 'hydra', 'jawNear'), 2), bits]);                     // 斬落後拉近看的那一顆：形體細一點
      NECK.forEach(function (K) { geos.push(placeHead(head, M, K)); });
      M.stats = { body: geos[0].index.count / 3, feet: geos[1].index.count / 3, spines: geos[2].index.count / 3, head: head.index.count / 3, bits: bits.index.count / 3, near: U.geometry.index.count / 3, grid: M.stats.grid, ms: tm };
      M.geometry = merge(geos); lap('merge');
      M.stats.verts = M.geometry.attributes.position.count; M.stats.tris = M.stats.totalTris = M.geometry.index.count / 3;
      def.model = M;
      def.headModel = U;
    },

    spawn: function () { var inst = kit.instance(def.model, MATOPT); skinHook(inst.mesh.material); return inst; },

    headProp: function (m, i) {
      var K = NECK[i], b = m.inst && m.inst.bones[K.hd], o = null, j, s = K.hs, X = K.X, U = K.U, D = K.d, u;
      if (!b || !def.headModel) return null;
      for (j = 0; j < HPOOL.length; j++) if (!HPOOL[j].visible) { o = HPOOL[j]; break; }
      if (!o) {
        if (HPOOL.length >= 6) return null;
        o = kit.prop(def.headModel, MATOPT);
        skinHook(o.material);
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
      var go = m.moveK === undefined ? 1 : m.moveK, kick = m.kick > 0 ? m.kick : 0, tf = (D.fallT || 0) + (m.dieK > 0 ? m.dieK * def.dieDur : 0), dk = Math.max(m.dieK > 0 ? m.dieK : 0, c01(tf / def.dieDur));
      var hsA = D.hs, hyA = D.hy, hkA = D.hk;
      var actK = m.act === 1 ? m.actT : -1, back = 0, push = 0, L, T;
      if (actK >= 0) { back = sm(0, 0.26, actK) * (1 - sm(0.28, 0.4, actK)); push = sm(0.29, 0.4, actK) * (1 - sm(0.78, 0.98, actK)); }      // 齊嘯：重心先往後坐，再往前頂
      // ---- 身體：像蜥蜴一樣左右扭動（伸出去的那隻腳，同一側的肩、髖往前送），重心移到踩著的那一側，每一步下沉；呼吸時胸腔起伏；站著時重心也慢慢晃 ----
      var N = nerves(inst, m, dt), Tm = N.t, calm = 1 - sm(0, 1.1, tf), st = (1 - go) * calm;                   // calm：平常的小動作還剩多少。一開始倒下就慢慢停掉，著地時已經是 0，屍體才不會自己搖、自己抽
      var sF = Math.sin(ph - 0.6), sH = Math.sin(ph - 0.6 + HLEAD), yF = 0.095 * sF * go, yH = 0.1 * sH * go;
      B.root.position.set(0.045 * Math.cos(ph - 0.6) * go + 0.05 * Math.sin(Tm * 0.8) * st, -0.05 * (0.5 - 0.5 * Math.cos(2 * ph)) * go - 0.05 * back - 0.05 * push - 0.02 * (0.5 + 0.5 * Math.sin(Tm * 1.15)) * st, -0.16 * back + 0.12 * push - 0.9 * kick);
      B.root.rotation.x = -0.05 * back + 0.03 * push - 0.3 * kick;
      B.hips.rotation.y = yH + 0.02 * Math.sin(Tm * 0.62) * st; B.hips.rotation.z = -0.03 * Math.cos(ph - 0.6 + HLEAD) * go;
      B.spine.rotation.y = (yF - yH) * 0.4;
      B.chest.rotation.y = (yF - yH) * 0.6 + 0.045 * Math.sin(Tm * 0.71 + 1.1) * st; B.chest.rotation.z = -0.03 * Math.cos(ph - 0.6) * go - B.hips.rotation.z;
      var br = Math.sin(t * 1.35) * (1 - sm(1.0, def.fallAt[1], tf));                                            // 呼吸越來越弱，倒下之後只剩最後一口氣（P.sigh）
      B.ribs.scale.set(1 + 0.026 * br + 0.03 * back, 1 + 0.03 * br + 0.03 * back, 1 + 0.014 * br);
      // ---- 尾巴：拖在地上左右掃，波動往尾端傳、越往尾端甩得越開；偶爾抽一鞭，齊嘯時翹起來甩 ----
      for (i = 1; i <= 5; i++) {
        var bt = B['tail' + i], fl = Math.pow(Math.max(0, Math.sin(Tm * 0.83 - i * 0.2)), 7) * Math.sin(Tm * 5.2 - i * 0.8);
        bt.rotation.y = -(0.08 + 0.04 * i) * Math.sin(ph - 0.6 + HLEAD - i * 0.7) * go + ((0.03 + 0.03 * i) * Math.sin(Tm * 0.95 - i * 0.75) * (1 - 0.5 * go) + 0.05 * i * fl) * calm + 0.045 * i * push * Math.sin(Tm * 6 - i * 0.7);
        bt.rotation.x = 0.012 * Math.sin(t * 0.6 - i * 0.5) * calm + (i < 3 ? 0.02 : 0.05) * push;
      }
      // ---- 死亡：踉蹌 → 前膝撐不住、胸口著地 → 後半身垮下來、往一側歪 → 尾巴落地、吐出最後一口氣（fallPose）。腳留在地上往外滑，腿跟著摺起來 ----
      var P = null, fall = 0;
      if (tf > 0) {
        P = fallPose(tf); fall = P.f; var sd = seed < 0.5 ? -1 : 1, pitch = (0.62 * P.f - 0.54 * P.h) / 2.8;                             // 前、後各自往下掉：胸口在 z = 1.6、臀部在 z = -1.2
        B.root.position.y += -0.62 * P.f + 1.6 * pitch; B.root.position.x += sd * P.x; B.root.position.z += P.z;
        B.root.rotation.x += pitch + P.nod; B.root.rotation.z += sd * P.roll;
        B.chest.rotation.y += sd * P.twist; B.hips.rotation.y -= sd * 0.7 * P.twist; B.chest.rotation.x += 0.4 * P.nod;
        for (i = 1; i <= 5; i++) { B['tail' + i].rotation.x += -pitch * (i === 1 ? 0.62 : i < 4 ? 0.14 : 0) + (i === 1 ? 0.1 : i === 2 ? -0.06 : 0) * P.h + P.tail[i - 1]; B['tail' + i].rotation.y += sd * P.whip * (0.03 + 0.035 * i); }
        B.ribs.scale.x *= 1 - 0.05 * P.sigh; B.ribs.scale.y *= 1 - 0.09 * P.sigh;
        if (N.step > 0) def.fallAt.forEach(function (at, n) { if (N.fallT < at && tf >= at) thump(N, [0.16, 0.1, 0][n]); });                // 著地的震動傳到每一條脖子：只要微微一震，九條同時彈起來會像木偶
      }
      N.fallT = tf; N.rest = sm(def.fallAt[1], def.fallAt[2] + 0.5, tf);                                       // rest：1 = 全身都落地了，脖子不再調整

      // ---- 四條腿：先決定每隻腳踩在哪、腳掌與腳趾的姿勢，再反推關節 ----
      fk(B.root.position, B.root.quaternion, B.hips, S.hipsP, S.hipsQ); fk(S.hipsP, S.hipsQ, B.spine, S.spineP, S.spineQ); fk(S.spineP, S.spineQ, B.chest, S.chestP, S.chestQ);
      var stS = DUTY * def.stride / (m.size || 1), vx = 0, vz = 1, spd = Math.hypot(m.vx || 0, m.vz || 0);       // 踩著的那段時間身體走多遠（模型座標）
      if (spd > 0.05) { var cy = Math.cos(m.yaw || 0), sy = Math.sin(m.yaw || 0); vx = (m.vx * cy - m.vz * sy) / spd; vz = (m.vx * sy + m.vz * cy) / spd; if (m.data) { if (!D.gdir) D.gdir = [0, 1]; D.gdir[0] = vx; D.gdir[1] = vz; } }
      else if (D.gdir) { vx = D.gdir[0]; vz = D.gdir[1]; }                                                     // 停著：腳留在剛剛踩的地方，步伐方向不能跳掉
      for (j = 0; j < 4; j++) {
        L = LEG[j]; T = TG;
        stepT(T, L, ph + LPH[j], go * (1 - Math.max(sm(0, 0.3, m.dieK > 0 ? m.dieK : 0), sm(0, 0.9, tf))), stS, vx, vz);                                        // 倒下時正抬著的腳也放回地上
        // 齊嘯：腳趾一根一根扣進地面，撐住往前頂的身體；平常站著時偶爾動一動
        var br4 = Math.max(0.5 * back, push);
        for (i = 0; i < 4; i++) {
          var gr = actK >= 0 ? Math.max(0.45 * back, sm(0.29 + 0.018 * i, 0.37 + 0.018 * i, actK) * (1 - sm(0.8, 0.97, actK))) : 0;
          T.fc[i] = (0.3 * gr + 0.012 * gr * Math.sin(t * 31 + i * 1.9 + j) + 0.05 * Math.max(0, Math.sin(t * 0.8 + j * 1.7 - i * 0.5)) * (1 - go)) * (1 - fall) + fall * (0.16 + 0.08 * Math.sin(i * 2.1 + j));
        }
        T.c1 -= 0.16 * br4 * (1 - fall); T.spread += 0.16 * br4;
        T.flop = 0;
        if (P) {                                                                                               // 前後腿各跟著自己那一端的下沉；歪向的那一側前腳先往外搶一步、想撐住
          var df = c01(L.fore ? P.f : P.h), near = L.s === sd ? 1 : 0;
          T.p.x += L.s * (0.34 + 0.14 * near) * df; T.p.z += (L.fore ? (near ? 0.12 : 0.36) : near ? 0.1 : -0.34) * df; T.out += (0.3 + 0.2 * near) * df; T.flop = df * df; T.c1 *= 1 - df; T.c2 *= 1 - df;
          if (L.fore && near) { T.p.y += 0.22 * P.step; T.p.x += L.s * 0.28 * P.set; T.p.z += 0.1 * P.set; T.tilt += 0.35 * P.step; }
        }
        br4 = Math.max(T.fc[0], T.fc[1], T.fc[2], T.fc[3]);                                                    // 彎得最多的那根趾決定腳要墊多高
        T.p.y += soleNeed(L.sole, T.tilt, T.c1 + 0.4 * br4, T.c2 + br4);
        solveLeg(B, L, L.fore ? S.chestP : S.hipsP, L.fore ? S.chestQ : S.hipsQ, T);
      }

      // ---- 九條脖子：先算每一節「想去」的角度，再用彈簧追過去（neckSpring）：根部先動、頭慢半拍，停下來會多甩一點 ----
      var look = lookAngle(m), X = TGT;
      N.sink = P ? 0.62 * Math.max(0, fallPose(tf + 0.16).f - P.f) : 0; if (P) P = fallPose(tf);          // fallPose 每次都寫在同一個物件上，算完「等一下」要再算回現在
      for (i = 0; i < HEADS; i++) {
        var K = NECK[i], rk = K.rank, s = K.side, H = N.H[i], p0 = K.p0, fast = 0;
        var dead = hkA ? c01(hkA[i] || 0) : 0, tc = dead * HKDUR;                                          // tc = 斬落之後幾秒
        if (dead > 0 && !H.cut) { H.cut = 1e-3; if (N.step > 0) startle(N, i); }                             // 剛被斬落：旁邊的頭嚇一跳
        if (dead >= 1) H.cut += N.step;
        var h = hsA ? c01(hsA[i] || 0) : 0, yx = hyA ? (hyA[i] || 0) : 0;
        var coil = sm(0, 0.3, h) * (1 - sm(0.35, 0.46, h)), lunge = sm(0.35, 0.48, h) * (1 - sm(0.62, 1, h));
        var pull = 0, roar = 0, fold = dk > 0 ? sm(K.dieT, K.dieT + 0.32, c01(tf / 3)) : 0;
        if (actK >= 0) { var dl = K.delay + 0.016 * rk; pull = sm(0, 0.26, actK) * (1 - sm(0.27 + dl, 0.36 + dl, actK)); roar = sm(0.28 + dl, 0.38 + dl, actK) * (1 - sm(0.8, 0.96, actK)); }   // 齊嘯：中間的先，往兩側傳
        // 斷頸：猛地往後一仰（rec）→ 像被砍斷的蛇身一樣抽打、翻捲，越來越弱（thr）→ 沒了力氣，整條垂下來（gone）
        var rec = 0, thr = 0, gone = 0;
        if (dead > 0) { rec = sm(0, 0.07, tc) * (1 - sm(0.16, 0.4, tc)); thr = sm(0.04, 0.16, tc) * (1 - sm(0.62, 1.5, tc)); gone = c01((tc - 0.62) / 1.0); gone *= gone * (2 - gone); }
        var limp = Math.max(gone, fold), live = 1 - limp;
        thr = Math.max(thr, dk > 0 && !dead ? 0.55 * sm(0, 0.05, dk) * (1 - fold) : 0);                       // 整隻死亡時，還活著的頭也掙扎
        var busy = Math.max(coil, lunge, pull, roar), idle = dead > 0 || dk > 0 ? 0 : 1 - 0.8 * busy;
        mood(N, i, idle > 0.5, look);
        // 平常的小動作：1 嘶吼（往後一縮、張大嘴抖）、2 空咬一口（後收 → 竄出 → 喀一聲合上）、3 甩頭
        var e = H.ev ? c01(H.et / H.el) : 0, hiss = 0, ec = 0, el = 0, bite = 0, shake = 0;
        if (H.ev === 1) hiss = sm(0, 0.22, e) * (1 - sm(0.72, 1, e)) * idle;
        else if (H.ev === 2) { ec = sm(0, 0.3, e) * (1 - sm(0.38, 0.5, e)) * idle; el = sm(0.38, 0.5, e) * (1 - sm(0.58, 0.95, e)) * idle; bite = sm(0.12, 0.42, e) * (1 - sm(0.52, 0.56, e)) * idle; }
        else if (H.ev === 3) shake = Math.sin(PI * e) * Math.sin(e * 21) * idle;
        var w = H.ph, ht = Math.sin(w * 0.23 + p0 * 3.1) * idle, sy = 0, sp = 0, f1 = 11.5 + (i * 5 % 9) * 0.45, tw = dead >= 1 ? calm * 0.2 * Math.exp(-H.cut / 2.6) * Math.pow(Math.max(0, Math.sin(Tm * 2.3 + p0)), 5) : 0;
        var lie = P && limp > 0 ? sm(0.1, 0.75, P.f) : 0; if (lie > 0) drape(K, K.ctl[0][1] - 0.6 * P.f + K.ctl[0][0] * sd * P.roll + N.H[i].off);
        for (j = 0; j < 4; j++) {
          // 蛇行的波從脖根往頭傳；頭的高低另外慢慢起伏；走路時跟著腳步晃
          var y1 = WY[j] * Math.sin(w + p0 - j * 0.95) * idle - 0.035 * Math.sin(ph - 0.6 - j * 0.5) * go, p1 = WP[j] * Math.sin(w * 0.71 + p0 * 1.9 - j * 0.8) * idle + WH[j] * ht + 0.028 * Math.cos(2 * ph + i * 0.9 - j * 0.6) * go;
          sy += y1; sp += p1;
          X[j * 2] = (p1 + COIL[j] * (coil + 0.5 * ec + 0.45 * hiss) + LUNGE[j] * (lunge + 0.4 * el) + PULL[j] * 1.5 * pull + ROAR[j] * roar + (H.np + H.ap) * 0.22 + REC[j] * rec - (j < 2 ? 1.1 * kick : 0)) * live
            + (0.05 + 0.1 * j) * thr * Math.sin(tc * f1 * 0.83 - j * 1.05 + p0 * 1.7);
          X[j * 2 + 1] = (y1 + (H.ny * 0.6 + H.ay) * HYW[j] + yx * HYW[j] + s * rk * (ROARY[j] * roar - 0.018 * pull) + 0.03 * (j + 1) * roar * Math.sin(Tm * 3.3 + p0 - j * 0.8) + 0.03 * j * hiss * Math.sin(Tm * 9 + p0)) * live
            + (0.07 + 0.13 * j) * thr * Math.sin(tc * f1 - j * 1.1 + p0) + j * tw * Math.sin(Tm * 17 - j);
          X[12 + j] = lerp(LIMP[j] * K.limpK, LY[j], lie) * limp * (1 - H.lift);
          if (lie > 0) X[j * 2 + 1] += 0.26 * lie * limp * Math.sin(i * 2.4 + j * 1.9) * (j ? 1 : 0.4);          // 平躺在地上的脖子左右彎一點，不會九條都筆直
        }
        // 頭：脖子怎麼扭，頭大致維持對準牠在看的地方（蛇的穩頭），轉頭時頭先到、脖子才跟上
        X[8] = (-0.55 * sp + 0.62 * H.gp - 0.1 * (coil + ec) - 0.36 * (lunge + 0.4 * el) - 0.12 * pull - 0.5 * roar - 0.9 * kick - 0.22 * hiss + 0.025 * roar * Math.sin(Tm * 27 + i * 2)) * live + 0.25 * limp;
        X[9] = (-0.6 * sy + 0.5 * H.gy + yx * 0.1 + 0.3 * shake + 0.07 * roar * Math.sin(Tm * 3.3 + p0 - 2.6)) * live;
        X[10] = (H.gr * idle + 0.2 * shake - 0.35 * sy) * live;
        X[11] = 0.045 + 0.02 * Math.sin(Tm * 1.4 + i * 1.3) * live + ((0.6 + 0.05 * Math.sin(Tm * 31 + i)) * hiss + 0.55 * bite + 0.3 * coil + 0.95 * lunge + 0.18 * pull + (0.84 + 0.05 * Math.sin(Tm * 33 + i * 2)) * roar) * live + 0.32 * limp;
        fast = Math.max(coil, lunge, 0.7 * pull, 0.6 * roar, ec, el, 1.2 * thr, rec);
        neckSpring(H, X, N.step, fast, limp, N.rest);
        X = H.x;
        for (j = 0; j < 4; j++) rv(B[K.b[j]], K.A[0] * X[j * 2] + K.O[0] * X[12 + j], X[j * 2 + 1], K.A[1] * X[j * 2] + K.O[1] * X[12 + j]);
        rv(B[K.hd], K.X[0] * X[8] + K.d[0] * X[10], K.X[1] * X[8] + X[9] + K.d[1] * X[10], K.X[2] * X[8] + K.d[2] * X[10]);
        if (dead > 0) B[K.hd].scale.setScalar(0.02);
        rv(B[K.jw], K.X[0] * X[11], K.X[1] * X[11], K.X[2] * X[11]);
        X = TGT;
      }
    }
  });

  // 各節的分配（脖根 → 頂端）：蛇行的左右與俯仰、高低起伏、額外轉向、齊嘯張開、攻擊的後收與竄出、齊嘯的後收與前探、斷頸的後仰、癱軟
  var WY = [0.06, 0.11, 0.16, 0.19], WP = [0.04, 0.075, 0.11, 0.13], WH = [0.1, 0.05, -0.09, -0.07], HYW = [0.3, 0.3, 0.2, 0.1], ROARY = [0.05, 0.04, 0.02, 0];
  var COIL = [-0.3, -0.26, 0.24, 0.22], LUNGE = [0.44, 0.38, -0.1, -0.1], PULL = [-0.22, -0.18, 0.1, 0.12], ROAR = [0.16, 0.08, -0.1, -0.16];
  var REC = [-0.24, -0.3, -0.26, -0.2], LIMP = [0.8, 0.65, 0.5, 0.35], HKDUR = def.hkDur;
  /* ---------- 脖子的動態：每一隻各存一份（m.data 重生時清空） ----------
   * 每顆頭 16 個彈簧：0..7 = 四節的俯仰、轉向，8..10 = 頭的俯仰、轉向、側傾，11 = 下顎，12..15 = 四節的癱軟。x = 現在的角度、v = 角速度 */
  var ND = 16, TGT = new Float32Array(ND), ROW = [7, 5, 3, 1, 0, 2, 4, 6, 8], POS = [];                         // ROW = 由左到右的頭；POS = 第 i 顆頭排在第幾個
  ROW.forEach(function (h, k) { POS[h] = k; });
  var SW = [13, 13, 11.5, 11.5, 10.5, 10.5, 9.5, 9.5, 15, 15, 12, 26, 8.5, 8, 7.5, 7], SZ = [0.75, 0.7, 0.62, 0.56, 0.54, 0.48, 0.48, 0.42, 0.62, 0.6, 0.6, 0.65, 0.62, 0.58, 0.54, 0.5];   // 每個彈簧的快慢與阻尼（越往頭越軟、越會甩）
  function nerves(inst, m, dt) {
    var D = m.data || (m.data = {}), N = D.nerve, i, H;
    if (!N) {
      N = D.nerve = { t: m.t || 0, last: m.t || 0, step: 0, heat: 0, sink: 0, fallT: 0, rest: 0, H: [] };                // sink：身體正在倒下、馬上會再往下多少（脖子要先知道，才不會插進地面）
      for (i = 0; i < HEADS; i++) N.H.push({ x: new Float32Array(ND), v: new Float32Array(ND), on: false, ph: (m.t || 0) * NECK[i].w, r: 1 + Math.floor(((m.seed || 0) * 977 + i * 131.7) * 7919) % 2147483000, gy: 0, gp: 0, gr: 0, ny: 0, np: 0, wait: 0.3 + 0.37 * ((i * 7) % 9), ev: 0, et: 0, el: 1, cut: 0, ay: 0, ap: 0, lift: 0, off: 0 });
    }
    // 自己的時鐘：表演的主角照真的時間走（全場放慢時牠不跟著慢）；平常跟著 m.t（被定身就停）
    N.step = D.frozen ? 0 : SG.clamp(m.show ? dt : (m.t || 0) - N.last, 0, 0.1); N.last = m.t || 0; N.t += N.step;
    N.heat *= Math.exp(-0.25 * N.step);                                                                       // 激動的程度：有頭被斬就變高，動作變快
    for (i = 0; i < HEADS; i++) {
      H = N.H[i]; H.ph += N.step * NECK[i].w * (2.3 + 1.5 * N.heat); H.wait -= N.step; if (H.ev && (H.et += N.step) >= H.el) H.ev = 0;
      H.ny += (H.gy - H.ny) * (1 - Math.exp(-3.2 * N.step)); H.np += (H.gp - H.np) * (1 - Math.exp(-3.2 * N.step));   // 脖子慢慢跟上頭看的方向
    }
    if (N.step > 0) apart(inst, m, N);
    return N;
  }
  /* 倒地：t = 從斬落最後一顆頭起算幾秒。f、h = 胸口、臀部往下掉了多少（1 = 貼地），roll、x、twist = 往一側歪，nod = 前後點頭，step、set = 搶著撐住的那隻前腳，tail = 尾巴每節的俯仰，sigh = 最後一口氣。
   * 節奏：腿不是突然消失，是越來越撐不住。前膝先彎、想再站起來、撐不住，才慢慢跪下去；後腿多撐一會兒，被前半身拖著往一側倒。
   *   兩段下沉互相重疊（胸口還沒著地，臀部已經開始往下），中間沒有整隻停住的空檔。每段都是起頭慢、後面快，全長約一秒：這麼大的東西一瞬間就貼地，會像斷線的木偶。
   *   身體是軟的，著地時往下壓一點、慢慢攤平，不會彈起來。尾巴落地之後所有數值都停住 */
  var FP = { f: 0, h: 0, roll: 0, x: 0, z: 0, twist: 0, nod: 0, step: 0, set: 0, whip: 0, sigh: 0, tail: [0, 0, 0, 0, 0] };
  function bump(a, b, x) { var u = c01((x - a) / (b - a)), q = Math.sin(PI * u); return q * q; }
  function ring(t, w, k) { return t <= 0 ? 0 : Math.sin(t * w) * Math.exp(-t * k); }
  function drop(t, t0, t1, d0, b) {                                                 // t0 開始往下、t1 著地（d0 → 1），著地後身體的肉往下壓 b、0.7 秒內鬆開
    if (t <= t0) return d0;
    if (t < t1) { t = (t - t0) / (t1 - t0); return d0 + (1 - d0) * Math.pow(t, 2.1); }
    return 1 + b * bump(0, 0.7, t - t1);
  }
  function fallPose(t) {
    var A = def.fallAt, p = FP, i, u;
    var sagF = 0.3 * sm(0.22, 0.88, t) - 0.13 * sm(0.95, 1.5, t), sagH = 0.1 * sm(0.1, 0.65, t) + 0.12 * sm(1.35, 2.3, t);               // 踉蹌：前膝彎下去、想撐起來
    p.f = drop(t, 1.3, A[0], sagF, 0.035); p.h = drop(t, A[0] - 0.4, A[1], sagH, 0.03);
    p.step = bump(0.42, 0.95, t); p.set = sm(0.45, 0.92, t);
    p.nod = -0.08 * bump(0, 0.75, t) + 0.045 * bump(0.6, 1.6, t) + 0.03 * bump(A[0] - 0.45, A[0] + 0.5, t);
    p.roll = -0.08 * bump(0.02, 0.9, t) + 0.09 * sm(0.45, 1.2, t) - 0.03 * sm(1.1, 1.6, t) + 0.05 * sm(1.5, A[0], t) + 0.1 * sm(A[0] - 0.3, A[1] + 0.05, t) - 0.02 * sm(A[1], A[1] + 0.7, t);
    p.x = -0.14 * bump(0, 0.85, t) + 0.25 * sm(0.42, 1.2, t) - 0.05 * sm(1.1, 1.6, t) + 0.12 * sm(1.4, A[0] + 0.1, t);
    p.z = -0.07 * bump(0, 0.75, t) + 0.17 * sm(1.3, A[0] + 0.2, t);
    p.twist = -0.1 * bump(0.05, 0.95, t) + 0.13 * sm(0.5, 1.4, t) - 0.03 * sm(A[1], A[1] + 0.8, t);
    p.whip = sm(0.3, 1.1, t) * Math.sin((t - 0.3) * 3.1) * (1 - sm(A[0], A[2], t));
    p.sigh = 0.6 * sm(A[0] - 0.05, A[0] + 0.5, t) - 0.35 * sm(A[1] - 0.3, A[1] + 0.35, t) + 0.6 * sm(A[2], A[2] + 1.0, t);                 // 著地時胸腔被壓扁 → 吸最後一口氣 → 慢慢吐完，不再起伏
    for (i = 0; i < 5; i++) {                                                       // 前半身跪下去時尾巴翹起來，臀部著地後一節接一節放下
      u = t - 0.06 * i; p.tail[i] = 0.06 * sm(1.4, A[0], u) * (1 - Math.pow(c01((u - A[1] + 0.15) / (A[2] - 0.24 - A[1] + 0.15)), 1.8));
    }
    return p;
  }
  /* 癱在地上的脖子：從脖根的高度 h 一節一節算要垂多少 —— 先落到地面，剩下的平躺在地上（一律用同一組角度的話，脖子會拱在半空，像腳一樣撐著身體） */
  var LY = [0, 0, 0, 0], LYM = [1.2, 0.95, 0.8, 0.8];
  function drape(K, h) {
    for (var j = 0, sum = 0, a, b, l, e, w, c = K.ctl; j < 4; j++) {
      a = (c[j + 1][2] - c[j][2]) * K.O[0] - (c[j + 1][0] - c[j][0]) * K.O[1]; b = c[j + 1][1] - c[j][1]; l = Math.hypot(a, b);      // 這一節在「往外倒」的平面上的長度與仰角
      e = Math.atan2(b, a) - sum; w = -Math.asin(SG.clamp((h - c[j + 1][3] - 0.04) / l, -0.25, 0.94));
      LY[j] = SG.clamp(e - w, -0.7, LYM[j]); sum += LY[j]; h += l * Math.sin(e - LY[j]);
    }
  }
  function thump(N, k) {
    for (var i = 0, j, H; i < HEADS; i++) {
      H = N.H[i];
      for (j = 0; j < 4; j++) { H.v[12 + j] -= k * (1.1 + 0.5 * j) * (0.7 + 0.6 * ((i * 5 % 9) / 8)); H.v[j * 2 + 1] += k * 0.9 * (i % 2 ? 1 : -1) * (0.4 + 0.3 * j); }
    }
  }
  /* 癱軟的脖子碰到地面：gap = 最低的一點離地多高（用上一幀的位置算；body 正在往下掉的話先扣掉）。
   * 插進去多少就抬回多少 —— 抬多少角度剛好夠，要看每一節離末端多遠（arm）；修過頭的話會彈起來、再掉下去，看起來就是一直抽搐 */
  function land(inst, sz, N, H, K) {
    var B = inst.bones, e = B[K.hd].matrixWorld.elements, x = e[12], z = e[14], gap = e[13] / sz - 0.26 * K.hs, fell = N.fallT > 0, near = gap, arm = 0, fix = N.step * (1 - N.rest), j, p;
    if (fell) for (j = 2; j < 4; j++) near = Math.min(near, B[K.b[j]].matrixWorld.elements[13] / sz - 0.85 * K.ctl[j][3]);
    gap = near - N.sink;
    H.lift = SG.clamp(H.lift - gap * (gap < 0 ? 12 : fell ? 2.5 : 0.2) * fix, 0, 0.6);
    H.off = N.fallT > def.fallAt[0] - 0.12 ? SG.clamp(H.off + gap * 3.5 * fix, 0, 0.9) : 0;
    if (near > 0.12) return;
    var brake = Math.exp(-28 * (1 - Math.max(near, 0) / 0.12) * N.step), rub = Math.exp(-7 * N.step);          // 快碰到了：先煞住；貼著地：左右滑動也被磨掉
    for (j = 0; j < 4; j++) { p = B[K.b[j]].matrixWorld.elements; arm += H.x[12 + j] * Math.hypot(x - p[12], z - p[14]) / sz; }
    for (j = 12; j < 16; j++) if (H.v[j] > 0) H.v[j] = near < 0 ? 0 : H.v[j] * brake;
    for (j = 0; j < 8; j++) H.v[j] *= rub;
    if (near < 0) for (p = Math.max(0.85, 1 + 0.8 * near / Math.max(arm, 0.8)), j = 12; j < 16; j++) H.x[j] *= p;
  }
  /* 頭跟頭太近就互相讓開 */
  var HC = new Float32Array(HEADS * 3), PX = new Float32Array(HEADS), PZ = new Float32Array(HEADS);
  function apart(inst, m, N) {
    var sz = m.size || 1, cy = Math.cos(m.yaw || 0), sy = Math.sin(m.yaw || 0), kd = 1 - Math.exp(-10 * N.step), i, j, H, K, e;
    for (i = 0; i < HEADS; i++) {
      K = NECK[i]; H = N.H[i]; e = inst.bones[K.hd].matrixWorld.elements; PX[i] = PZ[i] = 0;
      var f = H.cut ? 0 : 0.42 * K.hs;                                                                        // 頭的中心：從頭頸關節往吻端
      HC[i * 3] = e[12] + (e[0] * K.d[0] + e[4] * K.d[1] + e[8] * K.d[2]) * f; HC[i * 3 + 1] = e[13] + (e[1] * K.d[0] + e[5] * K.d[1] + e[9] * K.d[2]) * f; HC[i * 3 + 2] = e[14] + (e[2] * K.d[0] + e[6] * K.d[1] + e[10] * K.d[2]) * f;
      if (H.x[12] > 0.3 && N.rest < 1) land(inst, sz, N, H, K);
    }
    for (i = 0; i < HEADS; i++) for (j = 0; j < i; j++) {
      if (N.H[i].cut || N.H[j].cut) continue;
      var dx = (HC[i * 3] - HC[j * 3]) / sz, dy = (HC[i * 3 + 1] - HC[j * 3 + 1]) / sz, dz = (HC[i * 3 + 2] - HC[j * 3 + 2]) / sz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4, D0 = 0.72 * (NECK[i].hs + NECK[j].hs), k = 1 - d / D0;
      if (k <= 0) continue;
      k *= 1.5 / d;
      var lx = (dx * cy - dz * sy) * k, lp = ((dx * sy + dz * cy) * 0.6 - dy * 0.8) * k;                      // 轉到身體的座標：往旁邊、往前後上下
      PX[i] += lx; PX[j] -= lx; PZ[i] += lp; PZ[j] -= lp;
    }
    for (i = 0; i < HEADS; i++) { H = N.H[i]; H.ay += (SG.clamp(PX[i], -1, 1) - H.ay) * kd; H.ap += (SG.clamp(PZ[i], -0.7, 0.7) - H.ap) * kd; }
  }
  function chance(H) { H.r = H.r * 16807 % 2147483647; return H.r / 2147483647; }
  function act(H, ev, sec) { H.ev = ev; H.et = 0; H.el = sec; }
  /* 每顆頭自己決定現在要做什麼：東張西望、看鏡頭、嘶吼、空咬、甩頭、跟隔壁的頭互相嗆 */
  function mood(N, i, free, look) {
    var H = N.H[i], K = NECK[i], a, o, k;
    if (!free) { H.gy *= 0.94; H.gp *= 0.94; H.gr *= 0.94; H.ev = 0; H.wait = Math.min(H.wait, 0.15 + 0.08 * i); return; }
    if (H.wait > 0 || N.step <= 0) return;
    a = chance(H); H.gr = (chance(H) - 0.5) * 0.44; H.wait = (0.5 + 1.7 * chance(H)) / (1 + N.heat);
    if (a < 0.44) { H.gy = (chance(H) - 0.5) * 1.15; H.gp = lerp(-0.32, 0.26, chance(H)); }
    else if (a < 0.62) { H.gy = SG.clamp(look - K.yaw0, -0.9, 0.9); H.gp = 0.1; H.wait += 0.6; }
    else if (a < 0.76) { act(H, 1, 0.9 + 0.5 * chance(H)); H.gy = (chance(H) - 0.5) * 0.7; H.gp = -0.1; }
    else if (a < 0.87) { act(H, 2, 0.62); H.gy = (chance(H) - 0.5) * 0.6; H.gp = 0.08; H.wait += 0.4; }
    else if (a < 0.92) act(H, 3, 0.55);
    else {
      k = POS[i] + (chance(H) < 0.5 ? -1 : 1); o = N.H[ROW[k]]; if (!o || o.cut || o.ev) return;
      a = NECK[ROW[k]].J[0] > K.J[0] ? 1 : -1;
      H.gy = 0.75 * a; o.gy = -0.75 * a; H.gp = o.gp = 0; act(H, 1, 1.1); act(o, 2, 0.75); H.wait = o.wait = 1.2;
    }
  }
  /* 有一顆頭被斬落：其他頭往旁邊一縮、轉過去看，靠得近的反應大 */
  function startle(N, c) {
    N.heat = 1;
    for (var i = 0; i < HEADS; i++) {
      var H = N.H[i], d = POS[i] - POS[c], k = 1 / Math.abs(d), s = d > 0 ? 1 : -1, j;
      if (i === c || H.cut) continue;
      for (j = 0; j < 3; j++) { H.v[j * 2] -= 1.5 * k; H.v[j * 2 + 1] += 1.7 * k * s; }
      H.v[8] -= 2.2 * k; H.gy = -s * (0.25 + 0.4 * k); H.gp = -0.1; H.wait = 0.35 + 0.3 * chance(H);
      if (k > 0.4) act(H, 1, 0.8);
    }
  }
  /* 阻尼彈簧，一步最多 1/90 秒。fast = 動作有多猛（跟得比較緊）；limp = 癱軟：癱軟的角度不可以甩過頭太多（會插進地面）；rest = 全身落地了：不再被拉往任何姿勢，停在當下的位置 */
  function neckSpring(H, X, dt, fast, limp, rest) {
    var q, k, n, x = H.x, v = H.v, w, z, dx, pull = 1 - rest;
    if (!H.on) { H.on = true; x.set(X); return; }
    if (dt <= 0) return;
    n = Math.ceil(dt * 90); dt /= n;
    for (q = 0; q < ND; q++) {
      w = SW[q]; z = SZ[q]; if (q < 11) { w *= 1 + 0.9 * fast; z = lerp(z, 0.8, limp); } z = lerp(z, 1.3, rest);
      for (k = 0; k < n; k++) { dx = (X[q] - x[q]) * pull; v[q] += (w * w * dx - 2 * z * w * v[q]) * dt; x[q] += v[q] * dt; }
      if (q > 11 && x[q] > X[q] * 1.06 + 0.002 && v[q] > 0) v[q] *= -0.25;                                       // 垂到底：碰到地，輕輕彈一下
    }
  }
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
  var J0 = new V3(), J1 = new V3(), J2 = new V3(), DD = new V3(), NV = new V3(), HV = new V3(), PV = new V3(), FX = new V3(), FY = new V3(), FZ = new V3();
  var QU = new Q4(), QL = new Q4(), QF = new Q4(), QI = new Q4(), QT = new Q4(), MT = new THREE.Matrix4(), EU = new THREE.Euler(0, 0, 0, 'YXZ');
  var S = { hipsP: new V3(), hipsQ: new Q4(), spineP: new V3(), spineQ: new Q4(), chestP: new V3(), chestQ: new Q4() };
  var TG = { p: new V3(), out: 0, tilt: 0, c1: 0, c2: 0, spread: 0, flop: 0, fc: [0, 0, 0, 0] };
  function basis(n, a, b, out) {                                                 // y = a → b、x = 腿那個平面的法線
    FY.subVectors(b, a).normalize(); FX.copy(n).addScaledVector(FY, -n.dot(FY)).normalize(); FZ.crossVectors(FX, FY);
    return out.setFromRotationMatrix(MT.makeBasis(FX, FY, FZ));
  }
  var LEG = [[-1, LF, ['sh', 'el', 'pa'], [0, 1.6, 0.9]], [1, LF, ['sh', 'el', 'pa'], [0, 1.6, 0.9]], [-1, LH, ['hp', 'kn', 'ft'], [0, 1.5, -1.3]], [1, LH, ['hp', 'kn', 'ft'], [0, 1.5, -1.3]]].map(function (d, n) {
    var s = d[0], k = s < 0 ? 'L' : 'R', J = d[1].map(function (p) { return new V3(s * p[0], p[1], p[2]); }), to = n < 2 ? TOES[s].f : TOES[s].h, md = to[1], O = d[1][2];
    var L = { s: s, fore: n < 2, n: d[2].map(function (q) { return q + k; }), J: J, pr: new V3().fromArray(d[3]), l0: J[0].distanceTo(J[1]), l1: J[1].distanceTo(J[2]) };
    // 肘／膝往哪邊彎：靜止時的方向
    DD.subVectors(J[2], J[0]).normalize(); L.pole = J[1].clone().sub(J[0]); L.pole.addScaledVector(DD, -L.pole.dot(DD)).normalize();
    L.flop = new V3(n < 2 ? 0 : 0.35 * s, -0.62, n < 2 ? -1 : 1);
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
    PV.copy(L.pole); if (T.flop > 0) { PV.multiplyScalar(1 - T.flop).addScaledVector(L.flop, T.flop); PV.y -= L.flop.y * T.flop * (1 - SG.clamp((J0.y - 0.62) / 0.4, -0.7, 1)); }            // 倒在地上的腿沒有力氣撐，肘／膝往外、往下攤平
    NV.crossVectors(PV, DD).normalize(); HV.crossVectors(DD, NV).normalize();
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
