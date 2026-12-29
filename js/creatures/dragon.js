/* 古龍（歐洲傳說的四足有翼龍，原創造型）：鼻尖到尾端約 13.1 公尺、肩高約 3.4 公尺、翼展約 16.3 公尺，頭在 S 形長頸上約 4.9 公尺高（角尖 5.9）。
 * 體型是「會飛的掠食者」而不是走獸：深而窄的龍骨突胸腔（翼根與肩上是大塊的飛行肌）往後收成細腰，
 * 四肢修長 —— 後腿趾行（大腿／小腿／長蹠骨三段分明、猛禽般的大爪），前腿只有肩、肘、腕三個關節，明顯往後頂的手肘、三指一拇的大爪掌；
 * 細長的 S 形頸、鞭子般越來越細的長尾巴，尾端是箭鏃形的骨刃。
 * 頭是長楔形的爬蟲顱骨：往前收窄的長吻、吻端隆起的鼻孔、壓在眼睛上方一路往後接到角的眉骨、
 * 開到耳後的大嘴與一整排上下交錯的牙、兩對往後掠的環紋長角、顴骨與下顎的骨刺。
 * 背上是炭黑如黑曜石的鱗片，往腹部漸變成暗銅赭色的橫向腹甲；眼睛是熔岩般的琥珀橙色，嘴裡與喉部甲片之間透出餘燼的光
 *（吸氣、噴火時會變亮：材質多一個 uGlow）。
 *
 * 做法：分三種精度雕（共用同一副骨架），再加上薄片，最後合併：
 *   身體  粗格點：軀幹、脖子、尾巴、四肢（到腕／蹠球為止）、翼臂。
 *   頭    細格點：顱骨、上下顎、角。        手腳  細格點：爪掌、腳趾與爪、尾端的骨刃。
 *   薄片  背棘、牙齒、頭上的小骨刺（圓錐管，併進主網格）；翼膜與指骨（另一個網格；鱗片、血管、皺褶、透光在著色器裡算，見 wingSkin）。
 *
 * 動作：
 *   腿用 IK（模型座標）：腳掌目標點 → 蹠骨方向 → 兩節骨的解析解，腳一定踩在 y = 0，走路不滑步；步態是四拍慢走，停下來時腳留在原地。
 *   腳趾有自己的骨頭（toesOf）：離地是「腳跟先起、趾最後離地」；腳掌的高度由 soleNeed 依傾角與趾的彎度算出來，爪尖不會插進地面。
 *   翅膀：骨頭只管手臂與指骨；翼膜一片一根「膜骨」（mb0～mb6），每幀照骨頭現在的位置算出來（membranePose），收攏時自動往內打褶。收翼的姿勢寫在 TUCK。
 *   指骨是弧形：wf 是筆直的指骨、wt（弓骨）推開中段，弧度寫在 BOW；膜的中段用 mc、md 跟著推。左右各有一串彈簧（springs）：落腳、張收翅膀時手臂先動，前臂、指尖慢半拍跟上再回彈。
 *   翅膀的厚度靠上緣：翼根到手腕是一條看得見粗細的肌腱（leadCord，骨頭 mf 每幀拉在兩端之間），它與手臂之間是黑色厚皮，後緣也有一圈深色厚邊。
 *   翼膜的頂點色不是顏色而是資料：r = 離後緣幾公尺、g = 離上緣幾公尺、b = 1 是手臂前面那一片；著色器靠它畫厚邊與黑皮。
 *   膜長在手臂上：格線的一欄、一列正好走在前臂與上臂的軸心（BOWF、BOWH），那裡的膜跟著手臂的骨頭轉，離開手臂才交給膜骨；少了這個，翅膀一扭膜就會穿過前臂。
 *   前腿的 ua / fa 是肌肉的葉骨：手肘彎、撐體重、張爪時會鼓起（只在地面動作用，飛行時不動）。
 *   地面：m.ph 步態（四拍慢走，前腳落地在 ph = π/2 + nπ）、m.moveK、m.act / m.actT（人立張翼噴火）、m.kick、m.dieK、m.data.fireAim。
 *   飛行（表演用）：m.data.fly 有值時不看步態與 act，改用下面的欄位（都是 0..1 的連續混合，可以同時有值）：
 *     air    0 = 站在地上、1 = 在空中（腿收起、翅膀張開）          ph / amp  拍翅相位（cos(ph) = 翼尖高度，0..π 是下拍）／幅度（0 = 滑翔）
 *     hover  0 = 往前飛的流線姿勢、1 = 懸停（翅膀前後划、腿與尾巴垂下）   fold  俯衝收翼          flare  降落前張翼煞車、腿往下伸
 *     slam   0.5 = 前腿與胸口往下砸、雙翼往上後甩；1 = 落地後四肢深蹲、頭壓低、雙翼往外拍在地上（腳在 y = 0）
 *     perch  蹲在平台上（平台頂面 = 模型的 y = 0）：後腿深蹲、爪尖抓著石面，前爪扣住前緣（hold）、雙翼張開、翼面朝前（吸氣時往上撐、噴火時往前壓）、尾巴從後面垂下去
 *     inhale 吸氣（頭頸後收、胸腔鼓起、餘燼變亮）   fire 噴火（頸往目標伸、嘴大張、頭微顫）   roar 咆哮   jaw 額外張嘴
 *     aim / aimK  嘴要對準的世界座標點／對準的程度。整條脖子一起彎（各節繞同一根軸、不扭轉），頭保持水平。
 *     hold   （可省略）perch 時四隻腳的位置 [左前, 右前, 左後, 右後]，各是 [x, y, z, 朝外的方向]（模型座標、大小 1）：前爪的指關節卡在那一點的邊緣上
 *     clench 0..1 前爪再握緊一點（落地、跺腳的瞬間）；噴火、咆哮時本來就會握緊
 *   perch 與 slam = 1 會蓋過 air（不管 air 是多少都當成在地上）。perch > 0 時死亡（m.dieK）是癱在平台上，不會往下沉。
 *   身體中心（第一顆命中球）在大小 1 時離腳底 2.62 公尺。
 * 掛點：mouth、head（head → mouth = 火焰的方向）、chest、throat、tail、wtipL / wtipR、footFL / FR / HL / HR（L = 模型的 -x 側）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3;
  var PI = Math.PI, TAU = PI * 2, D2R = PI / 180;
  var sm = function (a, b, x) { return SG.smooth(a, b, x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var c01 = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };

  /* ---------- 小工具：向量（陣列） ---------- */
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function segDist(p, a, b) {
    var bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
    var t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t;
    px -= bx * t; py -= by * t; pz -= bz * t;
    return Math.sqrt(px * px + py * py + pz * pz);
  }
  function mix3(a, b, t, out) { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; }
  /* 平滑的單峰：a、b 兩端是 0（速度也是 0）、正中間是 1 */
  function hump(a, b, x) { var s = Math.sin(PI * c01((x - a) / (b - a))); return s * s; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }

  /* ---------- 脖子（S 形，六節）與尾巴（八節）的中心線：[x, y, z, 半徑, 骨名]；脖子最後一點 = 頭頸關節 ---------- */
  var NK = [[0, 2.80, 1.50, 0.50, 'neck1'], [0, 2.92, 2.06, 0.41, 'neck2'], [0, 3.30, 2.50, 0.34, 'neck3'], [0, 3.84, 2.72, 0.295, 'neck4'],
    [0, 4.36, 2.86, 0.26, 'neck5'], [0, 4.74, 3.14, 0.235, 'neck6'], [0, 4.86, 3.56, 0.215, 'head']];
  var TP = [[0, 2.52, -1.40, 0.50, 'hips'], [0, 2.47, -1.85, 0.44, 'tail1'], [0, 2.32, -2.55, 0.36, 'tail2'], [0, 2.10, -3.25, 0.29, 'tail3'],
    [0, 1.86, -3.95, 0.23, 'tail4'], [0, 1.62, -4.65, 0.18, 'tail5'], [0, 1.42, -5.35, 0.135, 'tail6'], [0, 1.30, -6.0, 0.095, 'tail7'],
    [0, 1.25, -6.6, 0.065, 'tail8'], [0, 1.27, -7.1, 0.04]];
  var NN = 6, NT = 8;
  /* ---------- 頭部座標系：原點在頭頸關節，頭往下傾 HA 弧度；hp(側, 上, 前) → 模型座標 ---------- */
  var HN = NK[NN].slice(0, 3), HA = 0.30, HC = Math.cos(HA), HS = Math.sin(HA), HR = [HA, 0, 0];
  function hp(x, u, f) { return [x, HN[1] + u * HC - f * HS, HN[2] + u * HS + f * HC]; }
  function hc(x, u, f, r) { return hp(x, u, f).concat(r); }
  function hoff(x, u, f) { var p = hp(x, u, f); return [p[0] - HN[0], p[1] - HN[1], p[2] - HN[2]]; }
  var JAW = [0, -0.09, 0.12];                         // 下顎的鉸鏈（頭部座標）：在眼睛後面，嘴才張得開

  /* ---------- 關節（右側 +x；左側鏡射） ---------- */
  var BP = { hips: [0, 2.56, -1.1], spine: [0, 2.62, -0.15], chest: [0, 2.62, 0.7], ribs: [0, 2.5, 0.75] };
  var LF = [[0.56, 2.36, 1.12], [0.70, 1.40, 0.62], [0.74, 0.14, 1.30]];                          // 肩、肘、腕（腕以下就是爪掌，中間沒有別的關節）
  var LH = [[0.50, 2.44, -1.18], [0.66, 1.56, -0.60], [0.70, 0.98, -1.52], [0.72, 0.17, -1.14]];  // 髖、膝、跗、蹠球
  var BODY_C = [0, 2.62, -0.05];                      // 身體中心（第一顆命中球）

  /* ---------- 腳趾：每根兩節會動的骨頭（基節、末節＋爪）；拇指與後趾只有一節。a = 往外張的角度、b0 趾根 → b1 指節 → b2 爪根 → c2 爪尖；L = 兩節的長度、爪彎多少弧度 ---------- */
  function toe(b0, d, L, R, up, names) {
    var b1 = [b0[0] + d[0] * L[0], b0[1] + up * 0.35, b0[2] + d[2] * L[0]], b2 = [b1[0] + d[0] * L[1], b0[1] + up * 0.95, b1[2] + d[2] * L[1]];
    // 爪：起點的方向 = 最後一節指骨的方向（a0，微微往上），越往爪尖彎得越多，總共彎 L[2] 弧度；長度取到爪尖剛好碰地。粗細從指尖的粗度往爪尖收尖
    var y0 = b2[1] + R * 0.06, a0 = Math.atan2(b2[1] - b1[1], L[1]), N = 10, x = 0, y = 0, q = [[0, 0]], claw = [], i, a, z;
    for (i = 0; i < N; i++) { a = L[2] * Math.pow((i + 0.5) / N, 1.25) - a0; x += Math.cos(a); y += Math.sin(a); q.push([x, y]); }
    z = (y0 - 0.014) / y;
    for (i = 0; i <= N; i++) claw.push([b2[0] + d[0] * q[i][0] * z, y0 - q[i][1] * z, b2[2] + d[2] * q[i][0] * z, Math.max(0.004, R * 0.63 * (1 - Math.pow(i / N, 1.4)))]);
    return { b0: b0, b1: b1, b2: b2, claw: claw, c2: claw[N].slice(0, 3), pad: [b2[0] - d[0] * 0.07, 0.012 + R * 0.5, b2[2] - d[2] * 0.07], pd0: [b1[0] + d[0] * 0.03, 0.014 + R * 0.62, b1[2] + d[2] * 0.03],
      R: R, d: d, a: Math.atan2(d[0], d[2]), names: names };
  }
  /* 一側的所有腳趾：f = 前腳三指、th = 拇指、h = 後腳三趾、hk = 後趾（不會動，跟著腳掌） */
  function toesOf(s) {
    var k = s < 0 ? 'L' : 'R', Pm = [s * LF[2][0], LF[2][1], LF[2][2]], B = [s * LH[3][0], LH[3][1], LH[3][2]], i, a, d, o = { f: [], h: [] };
    for (i = 0; i < 3; i++) { a = s * (-0.44 + i * 0.44); d = [Math.sin(a), 0, Math.cos(a)]; o.f.push(toe([Pm[0] + d[0] * 0.16, 0.108, Pm[2] + 0.05 + d[2] * 0.15], d, [0.25, 0.21, 1.2], 0.1, 0.059, ['dg' + (i + 1) + k, 'dt' + (i + 1) + k])); }
    o.th = toe([Pm[0] - s * 0.12, 0.105, Pm[2] + 0.02], [-s * 0.8, 0, 0.6], [0.15, 0.12, 1.2], 0.08, 0.028, ['th' + k, 'th' + k]);
    for (i = 0; i < 3; i++) { a = s * (-0.36 + i * 0.36); d = [Math.sin(a), 0, Math.cos(a)]; o.h.push(toe([B[0] + d[0] * 0.15, 0.105, B[2] + 0.07 + d[2] * 0.15], d, [0.31, 0.25, 1.2], 0.096, 0.061, ['tf' + (i + 1) + k, 'tg' + (i + 1) + k])); }
    o.hk = toe([B[0] - s * 0.04, 0.1, B[2] - 0.1], norm([-s * 0.3, 0, -1]), [0.13, 0.1, 1.2], 0.066, 0.026, ['ft' + k, 'ft' + k]);
    return o;
  }
  var TOES = { '-1': toesOf(-1), '1': toesOf(1) };

  /* ---------- 身體中心線（頭 → 脖子 → 身體 → 尾巴）：[y, z, 半徑]；給顏色、腹甲、背棘用 ---------- */
  var CL = [], CLB = [];
  (function () {
    var i;
    for (i = NN; i >= 0; i--) { CL.push([NK[i][1], NK[i][2], NK[i][3]]); CLB.push(i === NN ? 'head' : NK[i][4]); }
    CL.push([2.5, 0.72, 0.88], [2.62, -0.42, 0.46], [2.56, -1.2, 0.5]); CLB.push('chest', 'spine', 'hips');
    for (i = 1; i < TP.length; i++) { CL.push([TP[i][1], TP[i][2], TP[i][3]]); CLB.push(TP[Math.min(i, NT)][4]); }
  })();
  var I_NB = NN, I_T1 = NN + 4;                       // 中心線上：脖根、尾巴第一節的索引
  var CLS = [0], CLP = [0];                           // 累積弧長、腹甲相位（每片甲的長度隨粗細變化）
  (function () {
    var s = 0, ph = 0;
    for (var i = 0; i < CL.length - 1; i++) {
      var a = CL[i], b = CL[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      s += l; ph += l / Math.max(0.1, 0.3 * (a[2] + b[2]) * 0.5);
      CLS.push(s); CLP.push(ph);
    }
  })();
  var Q = { i: 0, t: 0, cy: 0, cz: 0, ty: 0, tz: 0, r: 0, s: 0, ph: 0, cos: 0 };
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
    Q.i = bi; Q.t = bt; Q.cy = a[0] + dy * bt; Q.cz = a[1] + dz * bt; Q.ty = dy / l; Q.tz = dz / l;
    Q.r = a[2] + (b[2] - a[2]) * bt; Q.s = CLS[bi] + l * bt; Q.ph = CLP[bi] + (CLP[bi + 1] - CLP[bi]) * bt;
    var qy = y - Q.cy, qz = z - Q.cz;
    Q.cos = (qy * Q.tz - qz * Q.ty) / (Math.sqrt(x * x + qy * qy + qz * qz) + 1e-6);
    return Q;
  }
  /* 腹甲：把中心線切細，用距離加權平均找每一點的背腹（k：1 = 正腹面）與相位（ph：每 1 一片）。挑最近的一點會在彎曲處突然跳過一段，甲片的線就折來折去 */
  var FL = [];
  (function () {
    var n = CL.length, g = function (i) { return i < 0 ? [2 * CL[0][0] - CL[1][0], 2 * CL[0][1] - CL[1][1], CL[0][2]] : i >= n ? CL[n - 1] : CL[i]; }, i, j, q, ph = 0;
    for (i = 0; i < n - 1; i++) for (j = 0; j < 8; j++) {
      var a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), t = j / 8, p = [];
      for (q = 0; q < 3; q++) p.push(0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t));
      FL.push(p);
    }
    FL.forEach(function (p, i) {
      var a = FL[Math.max(0, i - 1)], b = FL[Math.min(FL.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (i) ph += Math.hypot(p[0] - a[0], p[1] - a[1]) / Math.max(0.07, 0.36 * p[2]);
      var g = 1 / (l * Math.max(0.07, 0.36 * p[2])); p.push(ph, (b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[0] - a[0]) * g, (b[1] - a[1]) * g);
    });
  })();
  function ventral(x, y, z, out) {
    var best = 1e9, i, p, d, w, W = 0, cy = 0, cz = 0, ph = 0, ty = 0, tz = 0, gy = 0, gz = 0;
    for (i = 0; i < FL.length; i++) { p = FL[i]; d = (y - p[0]) * (y - p[0]) + (z - p[1]) * (z - p[1]); if (d < best) best = d; }
    for (i = 0; i < FL.length; i++) { p = FL[i]; d = (y - p[0]) * (y - p[0]) + (z - p[1]) * (z - p[1]); w = Math.exp((best - d) / (0.3 * p[2] * p[2])); W += w; cy += w * p[0]; cz += w * p[1]; ph += w * p[3]; ty += w * p[4]; tz += w * p[5]; gy += w * p[6]; gz += w * p[7]; }
    cy = y - cy / W; cz = z - cz / W; d = Math.hypot(ty, tz);
    out[0] = (cy * tz - cz * ty) / (d * Math.sqrt(x * x + cy * cy + cz * cz) + 1e-6); out[1] = ph / W; out[2] = gy / W; out[3] = gz / W;                                 // 後兩個：相位沿著中心線往 y、z 增加多快
    return out;
  }
  /* 中心線上弧長 s 的位置、切線（往尾巴）與骨頭 */
  function clAt(s) {
    for (var i = 0; i < CL.length - 2 && s > CLS[i + 1]; i++);
    var a = CL[i], b = CL[i + 1], t = SG.clamp((s - CLS[i]) / (CLS[i + 1] - CLS[i]), 0, 1), l = CLS[i + 1] - CLS[i];
    return { y: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), r: lerp(a[2], b[2], t), ty: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l, bone: CLB[t < 0.5 ? i : i + 1] };
  }

  /* ---------- 翅膀：靜止姿勢是完全展開的水平翼面；收合、半張、拍動都由動畫轉骨頭得到 ----------
   * 翼面內角度 θ（度）：0 = 往外、+90 = 往前、-90 = 往後。h = 肱骨、f = 前臂、k = 四根指骨（wfN = 指骨本身、wtN = 弓骨：和 wfN 同方向、往旁邊推一段，指骨中段跟著它走就彎成弧形） */
  var WING = { root: [0.48, 3.22, 0.85], lh: 1.9, lf: 2.2, lk: [4.0, 3.7, 3.4, 3.0], hip: [0.42, 2.74, -1.5] };
  var REST = { h: -18, f: 28, k: [-10, -42, -74, -104] };
  var FOLD = { h: -72, f: 78, k: [-102, -108, -114, -121] };
  var FROLL = 1.36, FPITCH = -0.26;                    // 收合時整片翼面繞身體長軸翻起的角度、前緣往下壓的角度（弧度）
  function wingGeo(s) {
    var R0 = [s * WING.root[0], WING.root[1], WING.root[2]];
    var dir = function (deg) { var a = deg * D2R; return [s * Math.cos(a), 0, Math.sin(a)]; };
    var E = add(R0, dir(REST.h), WING.lh), W = add(E, dir(REST.f), WING.lf);
    var T = REST.k.map(function (a, i) { return add(W, dir(a), WING.lk[i]); });
    var Mid = T.map(function (t) { return lerp3(W, t, 0.5); });
    return { R0: R0, E: E, W: W, T: T, Mid: Mid, H: [s * WING.hip[0], WING.hip[1], WING.hip[2]] };
  }
  var GW = { '-1': wingGeo(-1), '1': wingGeo(1) };
  /* 翼膜不跟著骨頭做一般的蒙皮（收翼時一邊被手指拉、一邊被身體拉，會塌成平板、互相穿過去），改成一片膜一根「膜骨」：
   * 每片膜由三個角決定（腕 W、四個指尖 T0～T3、肘 E、翼根 R0、臀 H），每幀用這三點現在的位置算出整片膜的變形（membranePose），邊緣一定貼著指骨與手臂。
   * 膜骨 0～2 = 四根指骨之間、3 = 小指到臀、4、5 = 手臂後面到身體、6 = 手臂前面的小片。最後一個數字 = 收起來時褶子多深
   * 指骨是彎的，膜的中段也要跟著推過去：mc、md = 同一片膜骨再加上兩側指骨的弓度（BOW 的那段位移），按 LAM 混進去 */
  var PANEL = [['W', 'T0', 'T1', 3.4], ['W', 'T1', 'T2', 3.4], ['W', 'T2', 'T3', 3.4], ['W', 'T3', 'H', 1.6], ['W', 'E', 'H', 0.7], ['E', 'R0', 'H', 0.7], ['R0', 'E', 'W', 0.7]];
  var PNAME = PANEL.map(function (q, i) { return 'mb' + i; }).concat(['mc0', 'mc1', 'mc2', 'mc3', 'md0', 'md1', 'md2', 'mf']);
  function panelBones(M) { [-1, 1].forEach(function (s) { PNAME.forEach(function (n) { M.bone(n + (s < 0 ? 'L' : 'R'), 'chest', [0, 0, 0]); }); }); }
  /* 指骨的弧度：r = 沿著指骨的位置（0 腕、1 指尖），中段推出去最多，靠指尖那半彎得比較急 */
  /* 翅膀上緣（翼根 → 手腕）那條粗肌腱：LEAD(x) = 走到比例 x 時，往手臂那一側內凹多少公尺；mf = 它的骨頭，每幀拉在兩個關節之間，粗細不隨長度變 */
  function LEAD(x) { return x <= 0 || x >= 1 ? 0 : 1.04 * x * (1 - x) * (1.25 - 0.5 * x); }
  function LAM(r) { return r <= 0 || r >= 1 ? 0 : Math.min(1, r * (1 - r) * (1 + 0.6 * r) * 3.04); }

  /* ---------- 骨架（三個精度的模型與薄片共用同一份，蒙皮索引才對得上） ---------- */
  function rig(M) {
    var i;
    M.bone('root', null, [0, 0, 0])
      .bone('hips', 'root', BP.hips)
      .bone('spine', 'hips', BP.spine)
      .bone('chest', 'spine', BP.chest)
      .bone('ribs', 'chest', BP.ribs);                         // 呼吸時縮放胸腔（葉骨，沒有子骨）
    for (i = 0; i < NN; i++) M.bone(NK[i][4], i ? NK[i - 1][4] : 'chest', NK[i].slice(0, 3));
    M.bone('head', NK[NN - 1][4], HN).bone('jaw', 'head', hp(JAW[0], JAW[1], JAW[2]));
    for (i = 1; i <= NT; i++) M.bone(TP[i][4], TP[i - 1][4], TP[i].slice(0, 3));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', g = GW[s], X = function (p) { return [s * p[0], p[1], p[2]]; };
      M.bone('sh' + k, 'chest', X(LF[0])).bone('el' + k, 'sh' + k, X(LF[1])).bone('pa' + k, 'el' + k, X(LF[2]))
        .bone('hp' + k, 'hips', X(LH[0])).bone('kn' + k, 'hp' + k, X(LH[1])).bone('ak' + k, 'kn' + k, X(LH[2])).bone('ft' + k, 'ak' + k, X(LH[3]))
        .bone('wg' + k, 'chest', g.R0).bone('we' + k, 'wg' + k, g.E);
      TOES[s].f.forEach(function (d) { M.bone(d.names[0], 'pa' + k, d.b0).bone(d.names[1], d.names[0], d.b1); });
      M.bone('th' + k, 'pa' + k, TOES[s].th.b0).bone('ua' + k, 'sh' + k, X(lerp3(LF[0], LF[1], 0.52))).bone('fa' + k, 'el' + k, X(lerp3(LF[1], LF[2], 0.24))).bone('tw' + k, 'el' + k, X(lerp3(LF[1], LF[2], 0.6)));      // tw：前臂後半段，只繞著前臂轉、不會彎；ua、fa：上臂與前臂的肌肉（葉骨，縮放 = 鼓起）
      TOES[s].h.forEach(function (d) { M.bone(d.names[0], 'ft' + k, d.b0).bone(d.names[1], d.names[0], d.b1); });
      for (var f = 1; f <= 4; f++) M.bone('wf' + f + k, 'we' + k, g.W).bone('wt' + f + k, 'wf' + f + k, g.Mid[f - 1]);
    });
    return M;
  }

  /* ---------- 材質與顏色 ---------- */
  var cD0 = SG.lin(0x201e1c), cD1 = SG.lin(0x3a342d), cSide = SG.lin(0x4a3c2b), cB1 = SG.lin(0x5c4326);
  var cScar = SG.lin(0x857a6c), cDust = SG.lin(0x4c463d);
  function mats(M) {
    return M.mat('scale', { color: cD0, rough: 0.54, det: 1, amt: 0.8, sheen: 0.05 })
      .mat('limb', { color: cD1, rough: 0.58, det: 1, amt: 0.85 })
      .mat('horn', { color: SG.lin(0x3a332b), rough: 0.5, det: 2, amt: 0.9 })
      .mat('claw', { color: SG.lin(0x171513), rough: 0.3, det: 2, amt: 0.4 })
      .mat('tooth', { color: SG.lin(0xc4b592), rough: 0.35, det: 2, amt: 0.3 })
      .mat('eye', { color: [1.0, 0.42, 0.06], rough: 0.1, emis: 3.6 })
      .mat('maw', { color: [0.2, 0.036, 0.016], rough: 0.5, emis: 0.3 })
      .mat('tongue', { color: [0.3, 0.07, 0.045], rough: 0.4, emis: 0.2 })
      .mat('nostril', { color: SG.lin(0x100c0a), rough: 0.7 })
      // 翼膜與指骨的顏色、鱗片、血管、皺褶由 wingSkin 逐點算；這裡只給粗糙度，emis = 1 的地方是自由邊緣（最薄），amt = 1 是指骨、0.5 是上緣的肌腱
      .mat('memb', { color: SG.lin(0x3a2620), rough: 0.5, amt: 0, sheen: 0.06 })
      .mat('membEdge', { color: SG.lin(0x5a2418), rough: 0.46, amt: 0, sheen: 0.1, emis: 1 })
      .mat('finger', { color: SG.lin(0x2a2520), rough: 0.44, amt: 1, sheen: 0.04 })
      .mat('cord', { color: SG.lin(0x2a2520), rough: 0.44, amt: 0.5, sheen: 0.04 });
  }
  var SCARS = [];                                    // 舊傷疤：[ax,ay,az, bx,by,bz, 寬]（表面上的線段，雕完身體後再找）
  function scarK(x, y, z) {
    var k = 0;
    for (var i = 0; i < SCARS.length; i++) {
      var S = SCARS[i], d = segDist([x, y, z], [S[0], S[1], S[2]], [S[3], S[4], S[5]]);
      if (d < S[6]) k = Math.max(k, 1 - d / S[6]);
    }
    return k;
  }
  /* 身體顏色：背部炭黑斑駁 → 側面暗銅褐。腹面的橫甲由著色器逐點畫（bellySkin）：減面之後頂點太疏，畫在頂點上會變成一塊一塊的亮斑 */
  function bodyCol(x, y, z, out) {
    clq(x, y, z);
    var n = N3(x * 1.7 + 3, y * 1.7, z * 1.7) * 0.5 + 0.5, n2 = N3(x * 5, y * 5 + 7, z * 5);
    var side = sm(-0.5, 0.2, Q.cos);
    mix3(cD0, cD1, SG.clamp(n * 1.5 - 0.3 + n2 * 0.2, 0, 1), out);
    var r = out[0], g = out[1], b = out[2];
    var sk = side * 0.55;
    out[0] = r + (cSide[0] - r) * sk; out[1] = g + (cSide[1] - g) * sk; out[2] = b + (cSide[2] - b) * sk;
    var sc = scarK(x, y, z);
    if (sc > 0) mix3(out, cScar, sc * 0.65, out);
  }
  /* 位移：大塊的風化起伏 */
  function bodyDisp(x, y, z) { return N3(x * 2.1, y * 2.1, z * 2.1) * 0.012 + N3(x * 6.5, y * 6.5, z * 6.5) * 0.004; }
  /* 四肢：深色斑駁，腳掌沾灰 */
  function limbCol(x, y, z, out) {
    var n = N3(x * 2.3 + 11, y * 2.3, z * 2.3) * 0.5 + 0.5;
    mix3(cD0, cD1, SG.clamp(n * 1.6 - 0.25, 0, 1), out);
    var low = 1 - sm(0.05, 0.6, y);
    if (low > 0) mix3(out, cDust, low * 0.5, out);
  }
  /* 頭：上面黑、下顎內側銅色、嘴唇邊的鱗片較淺；一道斜過口鼻的舊傷疤 */
  function headCol(x, y, z, out) {
    var dy = y - HN[1], dz = z - HN[2], u = dy * HC + dz * HS, f = -dy * HS + dz * HC;
    var n = N3(x * 3 + 5, y * 3, z * 3) * 0.5 + 0.5;
    mix3(cD0, cD1, SG.clamp(n * 1.5 - 0.3, 0, 1), out);
    var ven = sm(-0.17, -0.26, u) * sm(0.0, 0.3, f);
    if (ven > 0) mix3(out, cB1, ven * 0.8, out);
    var lip = (1 - sm(0.0, 0.07, Math.abs(u + 0.09))) * sm(0.3, 0.5, f) * 0.4;
    if (lip > 0) mix3(out, cSide, lip, out);
    var d = segDist([x, u, f], [0.07, 0.17, 0.8], [0.16, 0.0, 1.25]);
    if (d < 0.035) mix3(out, cScar, (1 - d / 0.035) * 0.6, out);
  }
  /* 角與骨刺：基部深、尖端是風化的骨色，帶一圈圈的生長紋 */
  var cH0 = SG.lin(0x26211c), cH1 = SG.lin(0x9a8a70);
  function hornCol(base, L, fq) {
    fq = fq || 42;
    return function (x, y, z, out) {
      var dx = x - base[0], dy = y - base[1], dz = z - base[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      mix3(cH0, cH1, Math.pow(SG.clamp(d / L, 0, 1), 1.4), out);
      var ring = 0.5 + 0.5 * Math.sin(d * fq);
      out[0] *= 1 - 0.1 * ring; out[1] *= 1 - 0.1 * ring; out[2] *= 1 - 0.1 * ring;
    };
  }
  function hornDisp(base, fq, amp) { fq = fq || 42; amp = amp || 0.005; return function (x, y, z) { var dx = x - base[0], dy = y - base[1], dz = z - base[2]; return amp * Math.sin(Math.sqrt(dx * dx + dy * dy + dz * dz) * fq); }; }

  /* 從模型內部的點 c 沿方向 d 往外找表面 */
  function surf(M, c, d, maxT) {
    var lo = 0, hi = maxT;
    for (var it = 0; it < 22; it++) { var mid = (lo + hi) * 0.5; if (M.dist(c[0] + d[0] * mid, c[1] + d[1] * mid, c[2] + d[2] * mid) < 0) lo = mid; else hi = mid; }
    return [c[0] + d[0] * lo, c[1] + d[1] * lo, c[2] + d[2] * lo];
  }
  /* 尖刺（薄片圓錐管，單面）：a = 基部中心、b = 尖端、r = 基部半徑。
   * o = { bone, mat, col(x,y,z,out), nu, nv, flat（側向壓扁的比例）, ref（決定壓扁方向）, bend（[x,y,z] 尖端額外彎出去的量） } */
  function spike(X, a, b, r, o) {
    var T = norm(sub(b, a)), L = len(sub(b, a)), ref = o.ref || (Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    var Nn = norm(cross(ref, T)), Bn = cross(T, Nn), col = [0, 0, 0], fl = o.flat || 1, bd = o.bend || [0, 0, 0];
    X.sheet(o.nu || 6, o.nv || 3, function (u, v, out) {
      var ang = u * TAU, rr = Math.max(0.0035, r * Math.pow(1 - v, 0.8)), c = Math.cos(ang) * rr, sn = Math.sin(ang) * rr * fl, al = v * L, w = v * v;
      out.p = [a[0] + T[0] * al + Nn[0] * c + Bn[0] * sn + bd[0] * w, a[1] + T[1] * al + Nn[1] * c + Bn[1] * sn + bd[1] * w, a[2] + T[2] * al + Nn[2] * c + Bn[2] * sn + bd[2] * w];
      out.mat = o.mat || 'horn';
      out.bones = [[o.bone, 1]];
      out.ao = 0.5 + 0.5 * sm(0, 0.5, v);
      if (o.col) { o.col(out.p[0], out.p[1], out.p[2], col); out.color = col; }
    }, { oneSided: true });
  }
  /* 每個頂點在身上的哪裡，給 bellySkin 用：aS = [背腹 k（四肢、頭、骨刺、翅膀 = -1）, 甲片相位的常數項, 相位往 y、z 增加多快]。
   * 相位 = 常數項 + 變化率 · 靜止座標：連方向一起存，減面之後三角形很大，甲片的線也不會折 */
  function tagBelly(g, from, n) {
    var P0 = g.attributes.position.array, A = g.attributes.aM.array, a = new Float32Array(g.attributes.position.count * 4), o = [0, 0, 0, 0], q = [0, 0, 0, 0], h = 0.03, i, x, y, z, gy, gz, w, d, lm;
    for (i = 0; i < a.length; i += 4) a[i] = -1;
    for (i = from; i < from + n; i++) {
      x = P0[i * 3]; y = P0[i * 3 + 1]; z = P0[i * 3 + 2]; ventral(x, y, z, o);
      gy = (ventral(x, y + h, z, q)[1] - ventral(x, y - h, z, q)[1]) / (2 * h); gz = (ventral(x, y, z + h, q)[1] - ventral(x, y, z - h, q)[1]) / (2 * h);
      d = Math.hypot(gy - o[2], gz - o[3]); lm = 0.4 * Math.hypot(o[2], o[3]);                      // 彎曲處的內側離好幾段一樣近，差分會算出亂轉的方向：不可以跟中心線差太多
      if (d > lm) { lm /= d; gy = o[2] + (gy - o[2]) * lm; gz = o[3] + (gz - o[3]) * lm; }
      w = c01((0.58 - A[i * 4]) / 0.04);                                                           // 軀幹的粗糙度 0.54、四肢 0.58，交界處是中間值
      a[i * 4] = o[0] * w - (1 - w); a[i * 4 + 1] = o[1] - gy * y - gz * z; a[i * 4 + 2] = gy; a[i * 4 + 3] = gz;
    }
    g.setAttribute('aS', new THREE.BufferAttribute(a, 4));
  }
  /* 把幾份幾何（屬性格式相同、共用骨架）合併成一份 */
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

  /* ==================================================================== 身體（粗格點） */
  function buildBody(X) {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.058, soft: 0.05, matSoft: 0.015, aoScale: 0.32, aoAmt: 0.9, dispMax: 0.04 })));
    var i, SOFT_B = 0.22, SOFT_L = 0.08;
    var body = function (o) { o.mat = o.mat || 'scale'; o.color = o.color || bodyCol; o.disp = o.disp || bodyDisp; o.soft = o.soft || SOFT_B; return o; };

    // ---- 軀幹：深而窄的胸腔與龍骨突、往上收的細腰、窄臀；肩上是翼肌隆起 ----
    // 胸口的輪廓是一條從喉嚨斜斜下來、到兩隻前腳中間才最低的弧線：胸骨往後收、前端翹起接到頸下的肌肉，脖子底下才不會折一個角、掛一包
    M.add(P.ellipsoid([0, 2.54, 0.6], [0.67, 0.86, 1.04]), body({ bone: 'ribs' }));
    M.add(P.ellipsoid([0, 2.02, 0.52], [0.33, 0.5, 0.98], [-0.36, 0, 0]), body({ bone: 'ribs', k: 0.34 }));             // 胸骨龍骨突
    M.add(P.ellipsoid([0, 2.62, -0.42], [0.46, 0.46, 0.84]), body({ bone: 'spine', k: 0.36, soft: 0.26 }));              // 腰
    M.add(P.ellipsoid([0, 2.56, -1.2], [0.54, 0.5, 0.62]), body({ bone: 'hips', k: 0.3 }));                             // 骨盆
    M.add(P.ellipsoid([0, 3.0, -0.3], [0.27, 0.2, 1.4]), body({ bone: 'spine', k: 0.25, soft: 0.26 }));                  // 背肌
    [-1, 1].forEach(function (s) {
      M.add(P.ellipsoid([s * 0.35, 3.1, 0.8], [0.32, 0.27, 0.56]), body({ bone: 'chest', k: 0.22, soft: 0.15 }));         // 翼肌
      M.add(P.ellipsoid([s * 0.3, 2.74, -1.15], [0.26, 0.3, 0.42]), body({ bone: 'hips', k: 0.2, soft: 0.18 }));          // 臀肌
    });
    // ---- 脖子：細長的 S 形，一節一骨 ----
    M.add(P.cone([0, 2.64, 0.9], NK[0], 0.68, NK[0][3]), body({ bone: 'chest', k: 0.36 }));
    M.add(P.cone([0, 2.56, 1.62], [0, 2.24, 0.96], 0.42, 0.56), body({ bone: 'chest', k: 0.34, soft: 0.26 }));          // 頸下到胸骨的肌肉
    for (i = 0; i < NN; i++) M.add(P.cone(NK[i], NK[i + 1], NK[i][3], NK[i + 1][3]), body({ bone: NK[i][4], k: i < 2 ? 0.24 : 0.14, soft: i < 2 ? 0.24 : 0.17 }));
    // ---- 尾巴：越往後越細的長鞭，一節一骨 ----
    for (i = 0; i < TP.length - 1; i++) M.add(P.cone(TP[i], TP[i + 1], TP[i][3], TP[i + 1][3]), body({ bone: TP[Math.min(i, NT)][4], k: i ? 0.1 : 0.3, soft: i > 4 ? 0.12 : 0.2 }));
    // ---- 喉部：比脖子略凸出一點點（橫甲長在這上面） ----
    var THR = [];
    for (i = 0; i <= NN; i++) {
      var a = NK[Math.max(0, i - 1)], b = NK[Math.min(NN, i + 1)], tl = Math.hypot(b[1] - a[1], b[2] - a[2]), ty = (b[1] - a[1]) / tl, tz = (b[2] - a[2]) / tl, rr = NK[i][3];
      THR.push([0, NK[i][1] - tz * rr * 0.5, NK[i][2] + ty * rr * 0.5, rr * 0.54]);
    }
    for (i = 0; i < NN; i++) M.add(P.cone(THR[i], THR[i + 1], THR[i][3], THR[i + 1][3]), body({ bone: NK[i][4], k: 0.12, soft: 0.17 }));

    var lo = { mat: 'limb', color: limbCol, disp: kit.bumpy(4, 0.01, 3), soft: SOFT_L };
    var L = function (o) { return opt(lo, o); };
    var hsp = function (a, b, r, bone) { spike(X, a, b, r, { bone: bone, col: hornCol(a, len(sub(b, a))), nu: 6, nv: 3 }); };
    // ---- 前腿：胸肌、肩、往後頂的手肘（肘後一根骨刺）、修長的前臂（爪掌在細格點模型裡） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', Xs = function (p) { return [s * p[0], p[1], p[2]]; };
      var S = Xs(LF[0]), E = Xs(LF[1]), W = Xs(LF[2]);
      M.add(P.ellipsoid([s * 0.36, 2.22, 1.04], [0.29, 0.5, 0.46], [-0.4, 0, s * 0.2]), body({ bone: 'ribs', k: 0.26, soft: 0.15 }));        // 胸肌
      var at = function (a, b, t, x, y, z) { return add(lerp3(a, b, t), [s * x, y, z]); }, UA = [0.48, 0, 0], FA = [-0.495, 0, 0];
      M.add(P.ellipsoid([s * 0.59, 2.52, 1.05], [0.28, 0.52, 0.43], [0.3, 0, -s * 0.1]), L({ bone: 'sh' + k, k: 0.24, soft: 0.14 }));       // 肩
      M.add(P.cone(S, E, 0.27, 0.165), L({ bone: 'sh' + k, k: 0.14 }));
      M.add(P.ellipsoid(at(S, E, 0.2, 0.13, 0.04, 0.06), [0.16, 0.4, 0.23], [0.4, 0, -s * 0.08]), L({ bone: 'sh' + k, k: 0.07 }));           // 三角肌：蓋在肩外側，下緣收進上臂
      M.add(P.ellipsoid(at(S, E, 0.5, 0.01, 0, -0.15), [0.165, 0.43, 0.17], UA), L({ bone: 'ua' + k, k: 0.06 }));                            // 三頭肌長頭（後側）
      M.add(P.ellipsoid(at(S, E, 0.58, 0.12, 0, -0.04), [0.1, 0.32, 0.14], UA), L({ bone: 'ua' + k, k: 0.045 }));                            // 三頭肌外側頭
      M.add(P.ellipsoid(at(S, E, 0.56, 0.01, 0, 0.14), [0.145, 0.35, 0.14], UA), L({ bone: 'ua' + k, k: 0.05 }));                            // 二頭肌（前側）
      M.add(P.sphere(E, 0.168), L({ bone: 'el' + k, k: 0.07 }));
      M.add(P.sphere(add(E, [0, 0.03, -0.11]), 0.105), L({ bone: 'el' + k, k: 0.05 }));                                                      // 肘尖
      M.add(P.cone(E, lerp3(E, W, 0.5), 0.17, 0.134), L({ bone: 'el' + k, k: 0.06 }));
      M.add(P.cone(lerp3(E, W, 0.5), lerp3(E, W, 0.8), 0.134, 0.112), L({ bone: 'tw' + k, k: 0.06 }));                                       // 後半段前臂：跟著手掌轉一半
      M.add(P.cone(lerp3(E, W, 0.8), W, 0.112, 0.136), L({ bone: 'tw' + k, k: 0.05 }));
      M.add(P.ellipsoid(at(E, W, 0.2, 0.075, 0.02, 0.08), [0.13, 0.43, 0.14], FA), L({ bone: 'fa' + k, k: 0.05 }));                          // 前臂伸肌（前外側）：近肘處厚、往腕收成腱
      M.add(P.ellipsoid(at(E, W, 0.27, -0.045, 0, -0.09), [0.13, 0.46, 0.12], FA), L({ bone: 'fa' + k, k: 0.05 }));                          // 前臂屈肌（後內側）
      M.add(P.cone(at(E, W, 0.42, 0.03, 0, 0.1), at(E, W, 0.95, 0.01, 0.03, 0.085), 0.055, 0.045), L({ bone: 'tw' + k, k: 0.045 }));         // 伸肌腱
      M.add(P.sphere(at(E, W, 0.87, 0.02, 0.0, -0.075), 0.066), L({ bone: 'tw' + k, k: 0.05 }));                                             // 腕後外側的骨突
      hsp(add(E, [0, 0.02, -0.08]), add(E, [s * 0.05, 0.2, -0.52]), 0.085, 'el' + k);
    });
    // ---- 後腿：趾行。粗壯的大腿、小腿肚、往後折的跗關節（關節後一根骨刺）、細長的蹠骨（腳趾在細格點模型裡） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', Xs = function (p) { return [s * p[0], p[1], p[2]]; };
      var Hh = Xs(LH[0]), K = Xs(LH[1]), A = Xs(LH[2]), F = Xs(LH[3]);
      M.add(P.ellipsoid(add(lerp3(Hh, K, 0.42), [s * 0.05, 0.05, -0.06]), [0.33, 0.72, 0.56], [-0.58, 0, -s * 0.1]), L({ bone: 'hp' + k, k: 0.28, soft: 0.13 }));   // 大腿
      M.add(P.cone(Hh, K, 0.34, 0.24), L({ bone: 'hp' + k, k: 0.15 }));
      M.add(P.sphere(K, 0.225), L({ bone: 'kn' + k, k: 0.1 }));
      M.add(P.cone(K, A, 0.23, 0.145), L({ bone: 'kn' + k, k: 0.12 }));
      M.add(P.ellipsoid(add(lerp3(K, A, 0.3), [0, 0.03, -0.08]), [0.18, 0.4, 0.24], [1.0, 0, 0]), L({ bone: 'kn' + k, k: 0.1 }));            // 小腿肚
      M.add(P.sphere(A, 0.16), L({ bone: 'ak' + k, k: 0.06 }));
      M.add(P.cone(A, F, 0.145, 0.15), L({ bone: 'ak' + k, k: 0.05 }));
      hsp(add(A, [0, 0.02, -0.07]), add(A, [s * 0.02, 0.24, -0.42]), 0.08, 'ak' + k);
    });
    // ---- 翼臂（SDF）：肱骨、前臂、腕關節、拇指爪；指骨與翼膜是薄片 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', g = GW[s], wo = { mat: 'limb', color: limbCol, soft: 0.05 };
      M.add(P.sphere(g.R0, 0.25), { bone: 'wg' + k, mat: 'scale', color: bodyCol, k: 0.24, soft: 0.06 });
      // 手臂不是直棍：沿著骨頭往前緣拱一點，靠近關節的那一半是肌肉、往下收成細細的腱
      var along = function (a, b, deg) { var c = Math.cos(deg * D2R), sn = Math.sin(deg * D2R); return function (t, off, up) { var p = lerp3(a, b, t); return [p[0] - s * sn * off, p[1] + up, p[2] + c * off]; }; };
      var hu = along(g.R0, g.E, REST.h), fo = along(g.E, g.W, REST.f), tube = function (f, list) { return P.chain(list.map(function (q) { return f(q[0], q[1], q[2]).concat(q[3]); })); };
      M.add(tube(hu, [[0, 0, 0, 0.2], [0.2, 0.05, 0.03, 0.19], [0.42, 0.08, 0.04, 0.15], [0.66, 0.06, 0.03, 0.112], [0.88, 0.01, 0.01, 0.105], [1, 0, 0, 0.125]]), opt(wo, { bone: 'wg' + k, k: 0.08 }));
      M.add(P.ellipsoid(hu(0.36, 0.13, 0.03), [0.43, 0.13, 0.13], [0, -s * REST.h * D2R, 0]), opt(wo, { bone: 'wg' + k, k: 0.08 }));      // 肱二頭肌（前緣）
      M.add(P.ellipsoid(hu(0.44, -0.07, 0.02), [0.52, 0.11, 0.12], [0, -s * REST.h * D2R, 0]), opt(wo, { bone: 'wg' + k, k: 0.09 }));     // 肱三頭肌（後緣）
      M.add(P.sphere(g.E, 0.135), opt(wo, { bone: 'we' + k, k: 0.05 }));
      M.add(P.cone(g.E, add(g.E, [s * 0.02, 0.03, -0.2]), 0.1, 0.05), opt(wo, { bone: 'we' + k, k: 0.07 }));                               // 肘尖
      M.add(tube(fo, [[0, 0, 0, 0.125], [0.14, 0.06, 0.02, 0.14], [0.32, 0.11, 0.03, 0.125], [0.52, 0.12, 0.03, 0.095], [0.74, 0.08, 0.02, 0.078], [0.92, 0.02, 0.01, 0.085], [1, 0, 0, 0.1]]), opt(wo, { bone: 'we' + k, k: 0.05 }));
      M.add(P.ellipsoid(fo(0.25, 0.14, 0.04), [0.42, 0.1, 0.11], [0, -s * (REST.f + 5) * D2R, 0]), opt(wo, { bone: 'we' + k, k: 0.08 }));   // 前臂的伸肌
      M.add(P.sphere(g.W, 0.13), opt(wo, { bone: 'we' + k, k: 0.06 }));
      REST.k.forEach(function (a, i) { M.add(P.sphere(add(g.W, [s * Math.cos(a * D2R) * 0.11, 0.015, Math.sin(a * D2R) * 0.11]), 0.095 - 0.006 * i), opt(wo, { bone: 'we' + k, k: 0.05 })); });      // 指節
      var th0 = add(g.W, [s * 0.02, 0.02, 0.12]), th1 = add(g.W, [s * 0.04, 0.03, 0.36]);
      M.add(P.cone(th0, th1, 0.08, 0.055), opt(wo, { bone: 'we' + k, k: 0.04 }));
      hsp(th1, add(g.W, [s * 0.03, -0.1, 0.66]), 0.055, 'we' + k);
    });
    // ---- 背的兩側各一排低矮的骨板 ----
    [-1, 1].forEach(function (s) {
      for (var z = 1.3; z > -1.75; z -= 0.34) {
        var p0 = surf(M, [s * 0.1, 2.6, z], norm([s * 0.5, 1, 0]), 1.5);
        M.add(P.ellipsoid(sub(p0, [s * 0.01, 0.025, 0]), [0.085, 0.05, 0.13], [0, 0, -s * 0.46]), body({ bone: z > 0.3 ? 'chest' : z > -0.7 ? 'spine' : 'hips', k: 0.035, soft: 0.2 }));
      }
    });
    // ---- 沿著背脊找表面，插上一排往後掠的背棘（薄片） ----
    var total = CLS[CLS.length - 1], s0 = 0.42;
    while (s0 < total - 0.7) {
      var c = clAt(s0), h, gap, kk;
      if (s0 < CLS[I_NB]) { kk = s0 / CLS[I_NB]; h = 0.17 + 0.2 * kk; gap = 0.26 + 0.05 * kk; }
      else if (s0 < CLS[I_T1]) { kk = (s0 - CLS[I_NB]) / (CLS[I_T1] - CLS[I_NB]); h = 0.52 - 0.14 * kk; gap = 0.36; }
      else { kk = (s0 - CLS[I_T1]) / (total - CLS[I_T1]); h = 0.38 * (1 - kk) + 0.07; gap = 0.33 - 0.15 * kk; }
      var up = [0, -c.tz, c.ty];
      var base = surf(M, [0, c.y, c.z], up, c.r * 1.9 + 0.4);
      var dir = norm([0, up[1] * 0.74 + c.ty * 0.68, up[2] * 0.74 + c.tz * 0.68]);
      spike(X, sub(base, mul(dir, 0.07)), add(base, dir, h), Math.max(0.04, 0.3 * h), { bone: c.bone, col: hornCol(base, h), nu: 6, nv: 3, flat: 0.42, ref: [1, 0, 0], bend: [0, c.ty * h * 0.25 - up[1] * h * 0.1, c.tz * h * 0.25 - up[2] * h * 0.1] });
      s0 += gap;
    }
    // 傷疤：左腹側三道平行的爪痕、右臀一道、脖子右側一道
    for (i = 0; i < 3; i++) {
      var A1 = surf(M, [0, 2.7, 0.75 - i * 0.16], norm([-1, 0.45, 0]), 2), B1 = surf(M, [0, 2.4, -0.1 - i * 0.16], norm([-1, 0.0, 0]), 2);
      SCARS.push(A1.concat(B1, [0.04]));
    }
    var A2 = surf(M, [0, 2.7, -0.9], norm([1, 0.6, 0]), 2), B2 = surf(M, [0, 2.45, -1.55], norm([1, 0.15, 0]), 2);
    SCARS.push(A2.concat(B2, [0.045]));
    var A3 = surf(M, [0, 3.75, 2.6], norm([1, 0.2, 0.1]), 1.5), B3 = surf(M, [0, 3.3, 2.36], norm([1, -0.1, 0.2]), 1.5);
    SCARS.push(A3.concat(B3, [0.04]));

    // ---- 翼膜與指骨（薄片，共用骨架；之後合併成一個網格） ----
    M.build();
    panelBones(M);
    [-1, 1].forEach(function (s) { membrane(M, s, GW[s]); });
    [-1, 1].forEach(function (s) { for (var f = 0; f < 4; f++) fingerTube(M, s, GW[s], f); });
    [-1, 1].forEach(function (s) { leadCord(M, s, GW[s]); });
    return M;
  }

  /* ==================================================================== 頭（細格點；頭部座標見 hp） */
  function lipX(f) { return f < 0.95 ? lerp(0.25, 0.178, (f - 0.5) / 0.45) : f < 1.38 ? lerp(0.178, 0.128, (f - 0.95) / 0.43) : lerp(0.128, 0.092, (f - 1.38) / 0.24); }
  function buildHead(X) {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.030, soft: 0.028, matSoft: 0.008, aoScale: 0.14, aoAmt: 0.95, dispMax: 0.02 })));
    var hb = kit.bumpy(7, 0.007, 4);
    var hd = { bone: 'head', mat: 'scale', color: headCol, disp: hb };
    var Hd = function (k, o) { var r = opt(hd, o); r.k = k; return r; };
    var J = function (k, o) { var r = Hd(k, o); r.bone = 'jaw'; return r; };
    var hE = function (x, u, f, r, rot) { return P.ellipsoid(hp(x, u, f), r, rot || HR); };

    // 後頸：比身體模型的脖子末端粗一點點，蓋住兩個模型的交界
    H.add(P.cone(lerp3(NK[NN - 1], HN, 0.5), HN, 0.25, 0.25), { bone: NK[NN - 1][4], mat: 'scale', color: bodyCol, disp: bodyDisp, soft: 0.08 });
    // 顱骨與後枕
    H.add(hE(0, 0.07, 0.16, [0.285, 0.2, 0.34]), Hd(0.08));
    H.add(hE(0, 0.1, 0.44, [0.2, 0.15, 0.22]), Hd(0.08));                                                   // 額頭（低而平，沒有哺乳類那種隆起）
    [-1, 1].forEach(function (s) {
      // 上顎：左右各一條往前收攏的圓錐鏈 = 扁而寬的楔形長吻
      H.add(P.chain([hc(s * 0.115, 0.045, 0.5, 0.15), hc(s * 0.088, 0.025, 0.95, 0.105), hc(s * 0.062, 0.012, 1.38, 0.078), hc(s * 0.042, 0.002, 1.62, 0.062)]), Hd(0.06));
      H.add(hE(s * 0.2, 0.2, 0.47, [0.095, 0.058, 0.26], [HA, s * 0.2, -s * 0.28]), Hd(0.06));               // 眉骨：壓在眼睛上方，往後接到角
      H.add(hE(s * 0.265, 0.0, 0.34, [0.08, 0.065, 0.25], [HA, s * 0.16, 0]), Hd(0.08));                     // 顴骨
      H.add(hE(s * 0.29, -0.07, 0.18, [0.075, 0.15, 0.16]), Hd(0.08, { soft: 0.07 }));                        // 咬肌（連到下顎角）
      H.add(hE(s * 0.076, 0.07, 1.56, [0.052, 0.045, 0.088]), Hd(0.035));                                    // 隆起的鼻孔
    });
    H.add(P.chain([hc(0, 0.2, 0.42, 0.075), hc(0, 0.135, 0.9, 0.055), hc(0, 0.09, 1.35, 0.045), hc(0, 0.068, 1.6, 0.04)]), Hd(0.07));   // 鼻樑
    H.add(hE(0, -0.012, 1.69, [0.07, 0.062, 0.07]), Hd(0.05));                                              // 吻端：微微往下勾
    // 下顎：兩條往前收攏的下頜骨＋中間的喉皮
    [-1, 1].forEach(function (s) {
      H.add(P.chain([hc(s * 0.26, -0.15, 0.1, 0.085), hc(s * 0.192, -0.188, 0.5, 0.07), hc(s * 0.12, -0.186, 1.0, 0.058), hc(s * 0.066, -0.174, 1.42, 0.052), hc(s * 0.03, -0.158, 1.6, 0.048)]), J(0.05));
      H.add(hE(s * 0.275, -0.21, 0.13, [0.07, 0.12, 0.13]), J(0.06));                                         // 下顎角
    });
    H.add(hE(0, -0.2, 0.62, [0.18, 0.05, 0.56]), J(0.07, { soft: 0.04 }));
    H.add(hE(0, -0.17, 1.6, [0.062, 0.055, 0.07]), J(0.04));                                                // 下巴
    // 嘴縫（挖空；挖出來的面是發著微光的口腔）、鼻孔、眼窩
    H.add(hE(0, -0.092, 0.98, [0.34, 0.042, 0.8]), { sub: true, k: 0.02, mat: 'maw', noSkin: true });
    [-1, 1].forEach(function (s) {
      H.add(P.sphere(hp(s * 0.108, 0.08, 1.62), 0.027), { sub: true, k: 0.012, mat: 'nostril', noSkin: true });
      H.add(P.sphere(hp(s * 0.27, 0.1, 0.55), 0.072), { sub: true, k: 0.025, mat: 'scale', color: headCol, noSkin: true });
    });
    // 眼睛、舌頭（在挖空之後加，才不會被挖掉）
    [-1, 1].forEach(function (s) {
      H.add(hE(s * 0.232, 0.102, 0.55, [0.042, 0.036, 0.062], [HA + 0.1, -s * 0.3, 0]), { bone: 'head', mat: 'eye' });   // 杏仁形、上緣被眉骨蓋住
    });
    H.add(hE(0, -0.158, 0.85, [0.075, 0.03, 0.5]), { bone: 'jaw', mat: 'tongue', k: 0.01 });
    // 角：主角從眉骨後端往後上方掠、尖端微微下彎；副角從顴骨後端往後外方（表面有一圈圈的生長紋）
    [-1, 1].forEach(function (s) {
      var a0 = hp(s * 0.17, 0.24, 0.1), b0 = hp(s * 0.29, 0.05, 0.02);
      H.add(P.chain([hc(s * 0.17, 0.24, 0.1, 0.11), hc(s * 0.27, 0.39, -0.28, 0.094), hc(s * 0.38, 0.51, -0.7, 0.073), hc(s * 0.47, 0.58, -1.1, 0.05), hc(s * 0.53, 0.58, -1.44, 0.028), hc(s * 0.56, 0.54, -1.66, 0.011)]),
        { bone: 'head', mat: 'horn', color: hornCol(a0, 1.9), disp: hornDisp(a0), k: 0.06 });
      H.add(P.chain([hc(s * 0.29, 0.05, 0.02, 0.08), hc(s * 0.45, 0.06, -0.26, 0.062), hc(s * 0.6, 0.02, -0.56, 0.042), hc(s * 0.69, -0.07, -0.84, 0.014)]),
        { bone: 'head', mat: 'horn', color: hornCol(b0, 1.05), disp: hornDisp(b0), k: 0.05 });
    });
    H.build();

    // ---- 薄片：頭上的小骨刺與牙齒 ----
    var sp = function (bone, a, b, r, o) { spike(X, a, b, r, opt({ bone: bone, col: hornCol(a, len(sub(b, a)) * 1.1, 60), nu: 6, nv: 3 }, o)); };
    [-1, 1].forEach(function (s) {
      for (var i = 0; i < 3; i++) sp('head', hp(s * (0.21 + 0.02 * i), 0.235, 0.62 - i * 0.16), hp(s * (0.29 + 0.03 * i), 0.37 + 0.02 * i, 0.44 - i * 0.2), 0.045);   // 眉上的一排小刺
      sp('head', hp(s * 0.32, 0.0, 0.2), hp(s * 0.6, -0.02, -0.1), 0.058);                                // 顴骨後端的骨刺
      sp('head', hp(s * 0.335, -0.08, 0.12), hp(s * 0.56, -0.16, -0.14), 0.052);
      [[0.295, -0.24, 0.12, 0.5, -0.4, -0.16, 0.055], [0.22, -0.25, 0.4, 0.36, -0.43, 0.18, 0.047], [0.16, -0.235, 0.72, 0.25, -0.4, 0.55, 0.04], [0.11, -0.22, 1.05, 0.16, -0.35, 0.92, 0.032]].forEach(function (q) {
        sp('jaw', hp(s * q[0], q[1], q[2]), hp(s * q[3], q[4], q[5]), q[6]);                                 // 下顎的一排骨刺
      });
    });
    sp('jaw', hp(0, -0.2, 1.56), hp(0, -0.37, 1.42), 0.04);                                                  // 下巴的骨刺
    sp('head', hp(0, 0.1, 1.46), hp(0, 0.24, 1.36), 0.042);                                                  // 鼻端的小角
    [0.72, 0.94, 1.16].forEach(function (f) { sp('head', hp(0, 0.2 - (f - 0.6) * 0.14, f), hp(0, 0.29 - (f - 0.6) * 0.14, f - 0.13), 0.034); });   // 鼻樑上的骨突
    sp('head', hp(0, 0.26, 0.0), hp(0, 0.44, -0.42), 0.06);                                                  // 後枕正中的骨刺
    // 牙：上排從上唇往下、下排從下顎往上，前後錯開（交錯咬合）；各有一對特別長的獠牙
    var tooth = function (bone, a, b, r) { spike(X, a, b, r, { bone: bone, mat: 'tooth', nu: 5, nv: 2 }); };
    [-1, 1].forEach(function (s) {
      [[1.6, 0.085, 0.02], [1.5, 0.12, 0.025], [1.38, 0.19, 0.034], [1.24, 0.11, 0.024], [1.1, 0.13, 0.026], [0.96, 0.17, 0.031], [0.82, 0.1, 0.022], [0.69, 0.09, 0.02], [0.56, 0.075, 0.018], [0.44, 0.06, 0.016]].forEach(function (q) {
        var x = lipX(q[0]) - 0.008;
        tooth('head', hp(s * x, -0.035, q[0]), hp(s * (x + 0.012), -0.045 - q[1], q[0] + 0.012), q[2]);
      });
      [[1.52, 0.15, 0.03], [1.31, 0.095, 0.022], [1.17, 0.105, 0.023], [1.03, 0.14, 0.028], [0.89, 0.09, 0.02], [0.76, 0.08, 0.018], [0.63, 0.07, 0.016], [0.5, 0.06, 0.015]].forEach(function (q) {
        var x = lipX(q[0]) + 0.012;
        tooth('jaw', hp(s * (x - 0.014), -0.15, q[0]), hp(s * (x + 0.004), -0.135 + q[1], q[0] - 0.012), q[2]);
      });
    });
    return H;
  }

  /* ==================================================================== 手、腳、尾刃（細格點） */
  /* 一根指頭：兩節平順的指骨＋指腹的肉墊＋順著指頭長出去的月牙形爪 */
  /* 爪：沿著 t.claw 的弧線拉出來的曲面（不進雕塑：格子抓不到細尖，會磨短）。截面上下厚、左右窄，根部埋在指尖裡 */
  function talon(X, t) {
    var C = t.claw, N = C.length - 1, side = norm([t.d[2], 0, -t.d[0]]), col = [0, 0, 0], cf = hornCol(t.b2, len(sub(t.c2, t.b2)) * 0.66, 40);
    X.sheet(10, N, function (u, v, out) {
      var i = Math.min(N, Math.round(v * N)), c = C[i], T = norm(sub(C[Math.min(N, i + 1)], C[Math.max(0, i - 1)])), B = cross(T, side), a = u * TAU, x = Math.cos(a) * c[3] * 0.88, y = Math.sin(a) * c[3] * 1.06;
      out.p = [c[0] + side[0] * x + B[0] * y, c[1] + side[1] * x + B[1] * y, c[2] + side[2] * x + B[2] * y];
      out.mat = 'claw'; out.bones = [[t.names[1], 1]]; out.ao = 0.45 + 0.55 * sm(0, 0.3, v);
      cf(out.p[0], out.p[1], out.p[2], col); out.color = col;
    }, { oneSided: true });
  }
  function digit(F, X, t) {
    var o = function (bone) { return { bone: bone, mat: 'limb', color: limbCol, k: 0.02 }; }, R = t.R, p = t.names[0], e = t.names[1];
    F.add(P.cone(t.b0, t.b1, R, R * 0.94), o(p));
    F.add(P.cone(t.b1, t.b2, R * 0.94, R * 0.68), o(e));
    F.add(P.sphere(t.b1, R * 0.98), o(p));
    F.add(P.cone(t.pd0, t.pad, R * 0.62, R * 0.5), { bone: e, mat: 'limb', color: limbCol, k: 0.05 });
    talon(X, t);
  }
  function buildFine(X) {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.036, soft: 0.03, matSoft: 0.008, aoScale: 0.1, aoAmt: 1, dispMax: 0.012 })));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', Xs = function (p) { return [s * p[0], p[1], p[2]]; };
      var lo = { mat: 'limb', color: limbCol, k: 0.03 }, put = function (t) { digit(F, X, t); };
      // ---- 前爪：三根張開的粗指＋內側一根對生的拇指，月牙形的大爪順著指尖彎下去 ----
      var Pm = Xs(LF[2]), pa = 'pa' + k;
      F.add(P.cone(lerp3(Xs(LF[1]), Pm, 0.86), Pm, 0.128, 0.155), opt(lo, { bone: 'tw' + k, k: 0 }));         // 腕：比前臂末端粗一點，蓋住交界
      F.add(P.ellipsoid(add(Pm, [0, -0.028, 0.1]), [0.215, 0.105, 0.21]), opt(lo, { bone: pa }));                 // 掌
      F.add(P.ellipsoid(add(Pm, [0, -0.065, -0.05]), [0.13, 0.07, 0.12]), opt(lo, { bone: pa, k: 0.05 }));        // 掌根的肉墊
      TOES[s].f.forEach(put); put(TOES[s].th);
      // ---- 後腳：三根往前的長趾（猛禽般的大爪）＋一根往後的後趾 ----
      var A = Xs(LH[2]), B = Xs(LH[3]), ft = 'ft' + k;
      F.add(P.cone(lerp3(A, B, 0.45), B, 0.16, 0.166), opt(lo, { bone: 'ak' + k, k: 0 }));                   // 蹠骨下半：蓋住交界
      F.add(P.ellipsoid(add(B, [0, -0.06, 0.07]), [0.21, 0.11, 0.22]), opt(lo, { bone: ft }));
      TOES[s].h.forEach(put); put(TOES[s].hk);
    });
    // ---- 尾端：箭鏃形的骨刃（水平），兩側各兩根倒刺 ----
    var e = TP[TP.length - 1], sz = e[2], sy = e[1], tb = TP[NT][4], sp0 = [0, sy, sz + 0.2], spc = hornCol(sp0, 1.0, 50);
    var ho = { bone: tb, mat: 'horn', color: spc, k: 0.05 };
    F.add(P.cone(lerp3(TP[NT], e, 0.3), e, 0.062, 0.05), { bone: tb, mat: 'scale', color: bodyCol });
    F.add(P.ellipsoid([0, sy, sz - 0.3], [0.3, 0.045, 0.42]), ho);
    F.add(P.cone([0, sy, sz - 0.5], [0, sy - 0.03, sz - 0.9], 0.07, 0.01), ho);
    [-1, 1].forEach(function (s) {
      F.add(P.cone([s * 0.12, sy, sz - 0.3], [s * 0.5, sy - 0.02, sz - 0.05], 0.06, 0.01), ho);
      F.add(P.cone([s * 0.1, sy, sz - 0.02], [s * 0.36, sy, sz + 0.18], 0.05, 0.01), ho);
    });
    F.build();
    return F;
  }

  /* 腳掌往下傾 p、趾根彎 c1、趾節彎 c2（弧度，+ = 往下勾）時，掌關節要比平放時高多少，腳底與爪尖才不會插進地面 */
  function smax(a, b) { var h = Math.max(0.05 - Math.abs(a - b), 0) / 0.05; return Math.max(a, b) + h * h * 0.0125; }
  function soleNeed(K, p, c1, c2) {
    var s0 = Math.sin(p), k0 = Math.cos(p), s1 = Math.sin(p + c1), k1 = Math.cos(p + c1), s2 = Math.sin(p + c1 + c2), k2 = Math.cos(p + c1 + c2);
    var y0 = K.b0[0] * k0 - K.b0[1] * s0, y1 = y0 + (K.b1[0] - K.b0[0]) * k1 - (K.b1[1] - K.b0[1]) * s1, y2 = y1 + (K.b2[0] - K.b1[0]) * k2 - (K.b2[1] - K.b1[1]) * s2, y3 = y2 + (K.c2[0] - K.b2[0]) * k2 - (K.c2[1] - K.b2[1]) * s2;
    var m = Math.max(K.palm[2] - (K.palm[0] * k0 - K.palm[1] * s0), K.back[2] - (K.back[0] * k0 - K.back[1] * s0));
    return smax(smax(smax(smax(m, K.b0[2] - y0), K.b1[2] - y1), K.b2[2] - y2), K.c2[2] - y3) - K.base;
  }

  /* ---------- 四條腿的靜止資料（IK 用）：0 = 左前、1 = 右前、2 = 左後、3 = 右後（左 = -x） ---------- */
  var V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  var LEG = [[-1, LF, ['sh', 'el', 'pa'], 'chest', -1], [1, LF, ['sh', 'el', 'pa'], 'chest', -1], [-1, LH, ['hp', 'kn', 'ak', 'ft'], 'hips', 1], [1, LH, ['hp', 'kn', 'ak', 'ft'], 'hips', 1]].map(function (d) {
    var s = d[0], k = s < 0 ? 'L' : 'R', J = d[1].map(function (p) { return new V3(s * p[0], p[1], p[2]); });
    var L = { s: s, sg: d[4], fore: d[4] < 0, names: d[2].map(function (n) { return n + k; }), J: J, foot: J[J.length - 1], len: [], rq: [], pr: new V3().fromArray(BP[d[3]]), fp: new V3() };
    for (var i = 0; i < J.length - 1; i++) {
      var y = J[i + 1].clone().sub(J[i]); L.len.push(y.length()); y.normalize();
      var x = new V3(1, 0, 0); x.addScaledVector(y, -x.dot(y)).normalize();
      L.rq.push(new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new V3().crossVectors(x, y))).invert());
    }
    L.m0 = J[J.length - 2].clone().sub(L.foot).normalize();    // 靜止時蹠球 → 跗關節（掌 → 肘）的方向
    // 腳趾：轉軸（水平、垂直於趾的方向）；腳底輪廓：正中間那根趾的側面（相對於掌關節的 [y, z, 半徑]）＋掌底、後緣
    var to = TOES[s], mid = L.fore ? to.f[1] : to.h[1], O = d[1][J.length - 1], rel = function (p, r) { return [p[1] - O[1], p[2] - O[2], r]; };
    L.toes = (L.fore ? to.f : to.h).map(function (d, i) { return { n: d.names, ax: new V3(Math.cos(d.a), 0, -Math.sin(d.a)), a: d.a, c: Math.cos(d.a), i: i }; });
    L.th = L.fore ? { n: to.th.names[0], ax: new V3(0.6, 0, s * 0.8) } : null;
    L.sole = { b0: rel(mid.b0, mid.R), b1: rel(mid.b1, mid.R * 0.98), b2: rel(mid.pad, mid.R * 0.5), c2: rel(mid.c2, 0.006), palm: L.fore ? [-0.03, 0.2, 0.1] : [-0.06, 0.12, 0.105], back: L.fore ? [-0.065, -0.05, 0.068] : rel(to.hk.c2, 0.006), base: 0 };
    L.sole.base = soleNeed(L.sole, 0, 0, 0);
    L.ua = 'ua' + k; L.fa = 'fa' + k; L.tw = 'tw' + k; L.fe = J[2].clone().sub(J[1]).normalize(); L.bend0 = J[1].clone().sub(J[0]).angleTo(J[2].clone().sub(J[1]));      // 靜止時手肘彎的角度
    return L;
  });

  var def = kit.define('dragon', {
    height: 5.0,
    // 命中球：第一顆（身體中心）是鎖定瞄準點；胸、臀、脖子每節中點、頭、尾巴前段、四肢上段、翼臂
    hit: [['spine', 0.78, [0, 0, 0.1]], ['chest', 0.86, [0, -0.15, 0.05]], ['hips', 0.62, [0, 0, -0.15]]]
      .concat([0, 1, 2, 3, 4, 5].map(function (i) { var a = NK[i], b = NK[i + 1]; return [a[4], (a[3] + b[3]) * 0.5 * 1.05, [0, (b[1] - a[1]) * 0.5, (b[2] - a[2]) * 0.5]]; }))
      .concat([['head', 0.36, hoff(0, 0.02, 0.35)], ['head', 0.26, hoff(0, -0.04, 1.1)]])
      .concat([1, 2, 3, 4, 5].map(function (i) { var a = TP[i], b = TP[i + 1]; return [a[4], (a[3] + b[3]) * 0.5 * 1.1, [0, (b[1] - a[1]) * 0.5, (b[2] - a[2]) * 0.5]]; }))
      .concat([['shL', 0.36, [-0.04, -0.6, -0.2]], ['shR', 0.36, [0.04, -0.6, -0.2]], ['hpL', 0.42, [-0.06, -0.45, 0.25]], ['hpR', 0.42, [0.06, -0.45, 0.25]],
        ['weL', 0.42, [-0.95, 0, 0.5]], ['weR', 0.42, [0.95, 0, 0.5]]]),
    stride: 2.4,
    faceCam: 0.28,
    mass: 4,
    margin: 8.8,
    meander: 0.35,
    zBand: [0.08, 0.48],
    dieDur: 2.8,
    actEvery: [6, 10],
    actDur: 3.8,
    actHit: 0.35,
    breath: true,                 // 平常的特殊動作會噴火（fx.js 只讓有這個旗標的噴）
    anchors: {
      mouth: ['head', hoff(0, -0.2, 1.55)],
      head: ['head', hoff(0, 0.02, 0.45)],
      chest: ['ribs', [0, -0.3, 0.85]],
      throat: ['neck1', [0, -0.34, 0.28]],
      tail: [TP[NT][4], [0, 0, -1.4]],
      wtipL: ['wf1L', sub(GW[-1].T[0], GW[-1].W)],
      wtipR: ['wf1R', sub(GW[1].T[0], GW[1].W)],
      footFL: ['paL', [0, -0.12, 0.3]], footFR: ['paR', [0, -0.12, 0.3]],
      footHL: ['ftL', [0, -0.15, 0.3]], footHR: ['ftR', [0, -0.15, 0.3]]
    },
    bodyCenter: BODY_C,

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var X = mats(rig(new SG.SDF.Model({})));                 // 只拿來放「併進主網格」的薄片（背棘、骨刺、牙、爪）
      SCARS.length = 0;
      var M = buildBody(X); lap('body');
      var H = buildHead(X); lap('head');
      var F = buildFine(X); lap('fine');
      var slim = SG.SDF.slim, spikes = merge(X.sheets.map(function (sh) { return sh.geometry; }));
      var geos = [slim(M.geometry, 'dragon', 'body'), slim(H.geometry, 'dragon', 'head'), slim(F.geometry, 'dragon', 'fine'), slim(spikes, 'dragon', 'spikes')];
      var st = { body: M.stats.tris, head: H.stats.tris, fine: F.stats.tris, spikes: spikes.index.count / 3 };
      mergeSheets(M);
      var wing = M.sheets[0].geometry = slim(M.sheets[0].geometry, 'dragon', 'wing'), sheetTris = wing.index.count / 3;
      var nBody = geos[0].attributes.position.count;
      M.geometry = merge(geos);
      geos.forEach(function (g) { g.dispose(); });
      st.verts = M.geometry.attributes.position.count; st.tris = M.geometry.index.count / 3; st.sheetTris = sheetTris; st.totalTris = st.tris + sheetTris;
      M.stats = st;
      // 翼膜與身體併成一塊，一次畫完。翼膜（aK = 0）排在前面、身體（aK = 1）在後面：分開畫的時候就是這個順序，兩者剛好一樣深的像素是身體蓋過翼膜
      var skip = SG.slotmat.on ? M.sheets[0].geometry.attributes.position.count : 0;
      if (SG.slotmat.on) { M.geometry = SG.slotmat.pair(M.sheets[0].geometry, M.geometry); M.sheets = []; }
      tagBelly(M.geometry, skip, nBody);
      lap('merge');
      def.model = M;
      def.wing = GW;
    },

    spawn: function () {
      var memb = { detA: 'leather', detB: 'scales', env: 0.8, rim: [0.05, 0.04, 0.045, 3.2] };
      var body = { detA: 'scales', detB: 'rock', scaleA: 1.9, scaleB: 1.6, bumpA: 0.007, bumpB: 0.01, rim: [0.1, 0.12, 0.2, 3.0] };
      if (SG.slotmat.on) memb.second = body;
      var inst = SG.slotmat.on ? kit.instance(def.model, memb) : kit.instance(def.model, body, [SG.cmat.make(memb)]);
      inst.bones.wgL.rotation.order = 'ZXY';       // 翼根：先在翼面內掃動，再繞身體長軸翻起
      inst.bones.wgR.rotation.order = 'ZXY';
      PNAME.forEach(function (n) { inst.bones[n + 'L'].matrixAutoUpdate = inst.bones[n + 'R'].matrixAutoUpdate = false; });
      if (inst.extras[0]) pleatHook(inst.extras[0].material, false);
      inst.glow = glowHook(inst.mesh.material);
      return inst;
    },

    onAct: function (m) {
      m.data.breathT = m.t;
      if (SG.game && SG.game.shake < 0.3) SG.game.shake = 0.3;
      if (SG.fx && SG.fx.dragonBreath) SG.fx.dragonBreath(m);
    },

    /* 走在地上：起步、停步比其他怪物慢（體重大）。moveK 用臨界阻尼彈簧追，速度才不會突然歸零 */
    move: function (m, dt) {
      var D = m.data, k = D.mk === undefined ? 1 : D.mk, v = D.mkV || 0, w = 4.6;
      if (dt > 0) { dt = Math.min(dt, 0.05); v += ((m.act ? 0 : 1) - k) * w * w * dt; v /= 1 + 2 * w * dt; k = c01(k + v * dt); }
      D.mk = m.moveK = k; D.mkV = v;
      m.y = 0;
    },

    animate: function (inst, m, dt) { animate(inst, m, dt); }
  });

  /* 餘燼的亮度（口腔；喉部甲片的接縫只有吸氣、噴火時才亮）可以整隻調：材質多一個 uGlow（眼睛不受影響）。這隻龍的主材質因此用自己的著色器程式 */
  /* 膜被壓扁、打褶時，法線不能照一般蒙皮的算法轉（褶子的兩面會跟平的一樣亮），要用餘因子矩陣 */
  function pleatNormal(sh, pair) {
    sh.vertexShader = sh.vertexShader.replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\n' + (pair ? 'if (aK < 0.5) ' : '') +
      '{ mat3 pm = mat3(skinMatrix); objectNormal = mat3(cross(pm[1], pm[2]), cross(pm[2], pm[0]), cross(pm[0], pm[1])) * normal; }');
  }
  /* 翼膜與指骨的皮膚：用靜止時的位置（翼面是平的，x、z 就是攤開的翅膀）算每一點離骨頭多遠、在哪兩根指骨之間，不需要另外的貼圖。
   *   骨頭附近是鱗片，往外一片一片散掉變成光滑的皮；皮上有從手腕往外分岔的血管、橫著拉在指骨之間的彈性皺褶、靠手腕的放射狀褶子；
   *   越靠骨頭越厚，中間與邊緣薄，光從背後照過來會透出血色（gThin）。gH、gRough、gTone 與一般怪物材質共用後面的凹凸與光照 */
  function wingSkin(sh, pair) {
    var g = GW[1], LE = leadOf(g), mf = add(lerp3(g.E, g.W, 0.42), armNear(lerp3(g.E, g.W, 0.42), g.E, g.W, BOWF, 1).o), mh = add(lerp3(g.R0, g.E, 0.42), armNear(lerp3(g.R0, g.E, 0.42), g.R0, g.E, BOWH, 1).o), v2 = function (p) { return 'vec2(' + p[0].toFixed(3) + ', ' + p[2].toFixed(3) + ')'; }, col = function (h) { return 'vec3(' + SG.lin(h).map(function (x) { return x.toFixed(4); }).join(', ') + ')'; };
    var on = pair ? 'if (vK < 0.5) ' : '', f = sh.fragmentShader, swap = function (a, b) { if (f.indexOf(a) < 0) throw Error('古龍翅膀：著色器少了 ' + a); f = f.replace(a, function () { return b; }); };
    swap('float gH = 0.5', `
float gThin = 0.0, gRim = 0.0, gDark = 0.0;
float wSeg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
float gH = 0.5`);
    swap('diffuseColor.rgb *= gTone;', `diffuseColor.rgb *= gTone;
  ${on}{
    vec2 q = vec2(abs(vRest.x), vRest.z), r = q - ${v2(g.W)}, fu = vec2(0.0);
    float rho = length(r), dF = 9.0, cr, al, dd;
    ${g.T.map(function (t) { var d = norm(sub(t, g.W)); return `cr = ${d[0].toFixed(4)} * r.y - (${d[2].toFixed(4)}) * r.x; al = ${d[0].toFixed(4)} * r.x + (${d[2].toFixed(4)}) * r.y; dd = al > 0.0 ? abs(cr) : rho; if (dd < dF) { dF = dd; fu = vec2(cr, al); }`; }).join(' ')}
    float dA = min(min(wSeg(q, ${v2(g.E)}, ${v2(mf)}), wSeg(q, ${v2(mf)}, ${v2(g.W)})), min(wSeg(q, ${v2(g.R0)}, ${v2(mh)}), wSeg(q, ${v2(mh)}, ${v2(g.E)}))), bone = min(min(dF, dA), vColor.g * 0.8);
    float px = length(fwidth(q)), F = step(0.25, vD.z), six = vColor.b * (1.0 - F), edge = clamp(vM.z, 0.0, 1.0), under = vRestN.y < 0.0 ? 1.0 : 0.0;
    vec3 n1 = texture2D(uNoiseT, q * 0.17 + 0.3).rgb, n2 = texture2D(uNoiseT, q * 0.71).rgb, L = texture2D(uDetA, q * 0.85 + n1.rg * 0.3).rgb;
    float th = atan(r.y, r.x);
    // 血管：主幹順著指骨的方向從手腕往外，細的在中間亂走
    float t1 = abs(texture2D(uNoiseT, vec2(th * 0.62, rho * 0.075) + n2.rg * 0.035).r - 0.5), t2 = abs(texture2D(uNoiseT, q * 0.33 + n2.gr * 0.05).g - 0.5);
    float ves = max(1.0 - smoothstep(0.004, 0.022 + px * 0.4, t1), 0.6 * (1.0 - smoothstep(0.002, 0.016 + px * 0.4, t2))) * smoothstep(0.02, 0.18, dF) * clamp(1.3 - px * 14.0, 0.0, 1.0);
    // 彈性皺褶：橫著拉在兩根指骨之間（靠骨頭處最深）；手腕附近是放射狀的褶子
    float w1 = 0.5 + 0.5 * sin(rho * 31.0 + n1.r * 26.0 + n2.g * 7.0), w2 = 0.5 + 0.5 * sin(th * 52.0 + n1.g * 14.0);
    float a1 = (0.3 + 0.7 * (1.0 - smoothstep(0.08, 0.75, dF))) * smoothstep(0.3, 0.65, n1.b * 0.3 + n2.r * 0.7) * clamp(1.4 - px * 16.0, 0.0, 1.0), a2 = 1.0 - smoothstep(0.5, 2.4, rho);
    // 鱗片：指骨上繞著圓管排，膜上順著最近的那根骨頭排
    vec2 le = q - ${v2(g.R0)}; float lx = dot(le, ${v2(LE.d)}), lu = clamp(lx / ${LE.L.toFixed(3)}, 0.0, 1.0);
    vec2 us = F > 0.5 && vD.z < 0.75 ? vec2(atan(vRest.y - ${g.W[1].toFixed(3)}, dot(le, ${v2(LE.n)}) - 1.04 * lu * (1.0 - lu) * (1.25 - 0.5 * lu)) * 0.15915, lx * 1.7) : F > 0.5 ? vec2(atan(vRest.y - ${g.W[1].toFixed(3)}, fu.x) * 0.15915, fu.y * 1.7) : dF < dA ? fu * 2.0 : q.yx * 2.0;
    vec3 Sc = texture2D(uDetB, us).rgb;
    float band = 1.0 - smoothstep(0.02, 0.44, bone + (n2.b - 0.5) * 0.1 + (n2.r - 0.5) * 0.42), sc = F > 0.5 ? 1.0 : smoothstep(0.3, 0.62, band * (0.55 + 0.75 * Sc.r));
    float mus = exp(-dF * 5.5) + exp(-dA * 4.0) + exp(-vColor.g * 6.0);               // 靠骨頭、靠上緣的肉比較厚
    // 後緣：膜的邊不是切斷的，收成一圈深色的厚邊（rim），內側有一道陰影；鱗片皮疊在膜上，交界處也有陰影
    float de = vColor.r + (n2.r - 0.5) * 0.05 + (n2.b - 0.5) * 0.02, rim = (1.0 - F) * (1.0 - smoothstep(0.045, 0.095, de)), lip = (1.0 - F) * (1.0 - smoothstep(0.08, 0.3, de)) * (1.0 - rim);
    // 顏色
    float mot = clamp(n1.g * 0.65 + n2.r * 0.5 - 0.08, 0.0, 1.0);
    vec3 skin = mix(mix(${col(0x2a1d18)}, ${col(0x4a342a)}, mot), mix(${col(0x3b231c)}, ${col(0x674336)}, mot), 0.35 + 0.65 * under);
    skin = mix(skin, ${col(0x5c2a1f)}, edge * 0.5);
    skin *= (1.0 - 0.5 * clamp(mus, 0.0, 1.0)) * (1.0 - 0.45 * lip) * (1.0 - 0.45 * band * (1.0 - sc));
    skin = mix(skin, ${col(0x1d1614)} * (0.6 + 0.7 * mot), six * 0.9);
    skin = mix(skin, ${col(0x2c0f10)}, ves * 0.6);
    skin *= (0.62 + 0.76 * L.r) * (1.0 - 0.42 * a1 * (1.0 - w1)) * (1.0 - 0.36 * a2 * (1.0 - w2));
    vec3 plate = mix(${col(0x1b1817)}, ${col(0x3f372e)}, clamp(n2.g * 1.5 - 0.3, 0.0, 1.0)) * (0.5 + 1.0 * Sc.r);
    plate *= 1.0 - 0.5 * (1.0 - F) * (exp(-dF * dF * 34.0) + exp(-vColor.g * vColor.g * 34.0));     // 骨頭、肌腱旁邊的陰影：它們是凸起來的
    plate *= mix(1.0, 0.2 + 0.3 * smoothstep(0.1, 0.5, vColor.g), six) * (F > 0.5 ? (vD.z < 0.75 ? 0.26 : 0.6) : 1.0);      // 上緣是黑色的厚皮，往手臂才慢慢變回鱗片的顏色
    diffuseColor.rgb = mix(mix(skin, plate, sc), ${col(0x1a1312)} * (0.55 + 0.9 * L.r), rim * 0.92);
    diffuseColor.rgb *= 1.0 - 0.62 * (1.0 - F) * (1.0 - smoothstep(0.07, 0.3, dA));                                              // 手臂壓在膜上的陰影
    gTone = 0.6 + 0.8 * mix(L.r, Sc.r, sc);
    float soft = 1.0 - smoothstep(0.05, 0.6, band);                                  // 高度的交界要慢慢換，一片一片的硬邊會冒出亮點
    gH = (1.0 - F) * soft * ((L.r - 0.5) * 0.006 + a1 * w1 * 0.018 + a2 * w2 * 0.016 + (1.0 - smoothstep(0.0, 0.05, t1)) * smoothstep(0.02, 0.18, dF) * 0.012) + (Sc.r - 0.5) * 0.007 * (F > 0.5 ? 1.0 : smoothstep(0.1, 0.7, band)) + (1.0 - F) * (mus * 0.045 + 0.02 * smoothstep(0.08, 0.65, band) + 0.012 * (1.0 - smoothstep(0.0, 0.14, de)));
    gRough = mix((L.b - 0.5) * 0.3 + (n1.r - 0.5) * 0.34 - ves * 0.05, 0.05 - 0.1 * (Sc.r - 0.5), sc) + 0.35 * rim;
    gRim = rim; gDark = max(six * (1.0 - 0.5 * smoothstep(0.15, 0.6, vColor.g)), F * (vD.z < 0.75 ? 1.0 : 0.45));
    gThin = (1.0 - F) * (1.0 - sc) * (1.0 - rim) * (1.0 - 0.85 * six) * smoothstep(0.04, 0.7, bone) * (1.0 - 0.72 * ves) * (0.35 + 0.9 * n2.r) * (0.7 + 0.5 * edge) * (0.45 + 0.55 * mix(1.0, w1, a1)) * mix(1.0, 0.45 + 0.55 * w2, a2);
  }`);
    // 膜很薄，擋不住從背後來的光：凹凸會把背光的表面扳成朝著燈，冒出一點一點的亮點。以沒有凹凸的面為準，真的背對燈的地方就不受光
    var LB = '#include <lights_fragment_begin>', chunk = THREE.ShaderChunk.lights_fragment_begin;
    ['getPointLightInfo( pointLight, geometry, directLight );', 'getDirectionalLightInfo( directionalLight, geometry, directLight );'].forEach(function (i) {
      if (chunk.indexOf(i) < 0) throw Error('古龍翅膀：找不到 ' + i);
      chunk = chunk.replace(i, i + ' ${on}directLight.color *= smoothstep(-0.02, 0.22, dot(geometryNormal, directLight.direction));'.replace('${on}', on));
    });
    swap(LB, chunk);
    // 邊緣不再自己發光，改成透光
    var em = 'totalEmissiveRadiance += vColor.rgb * vM.z';
    swap(em, 'totalEmissiveRadiance += vColor.rgb * ' + (pair ? '(vK < 0.5 ? 0.0 : vM.z)' : '0.0'));
    var ao = 'reflectedLight.indirectDiffuse *= gAO;';
    swap(ao, `
  ${on}{                                                                             // 皮上的油光：用比較平滑的表面算，翼面起伏時會跟著流動，不會碎成亮點
    reflectedLight.directSpecular *= 1.0 - 0.72 * gDark;                              // 上緣的黑皮、指骨：反光壓低，火光下才不會變成褐色
    vec3 sn = normalize(geometryNormal + 0.55 * (geometry.normal - geometryNormal));
    float sg = pow(max(0.0, dot(sn, normalize(geometry.viewDir + uCharDir))), 26.0) * uCharKey.a * uCharK * 0.05;
    #if NUM_DIR_LIGHTS > 0
      sg += pow(max(0.0, dot(sn, normalize(geometry.viewDir + directionalLights[0].direction))), 34.0) * step(0.0, dot(geometryNormal, directionalLights[0].direction)) * 0.05;
    #endif
    reflectedLight.directSpecular += uCharKey.rgb * (sg * (0.55 + 0.9 * (gTone - 0.6)) * (1.0 - 0.9 * gRim) * (1.0 - 0.6 * gDark) * (1.0 - uStone));
  }
  if (gThin > 0.0) {                                                                 // 透光：光打在背面，血色從這一面透出來
    vec3 tr = uCharKey.rgb * (uCharKey.a * uCharK * 0.5 * max(0.0, dot(-geometry.normal, uCharDir)));
    #if NUM_DIR_LIGHTS > 0
      tr += directionalLights[0].color * (max(0.0, dot(-geometry.normal, directionalLights[0].direction)) * 0.8 + 0.7 * pow(max(0.0, dot(-geometry.viewDir, directionalLights[0].direction)), 6.0));
    #endif
    #if NUM_POINT_LIGHTS > 0
      IncidentLight tl;
      #pragma unroll_loop_start
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        getPointLightInfo(pointLights[i], geometry, tl);
        tr += tl.color * max(0.0, dot(-geometry.normal, tl.direction));
      }
      #pragma unroll_loop_end
    #endif
    reflectedLight.directDiffuse += tr * ${col(0x84402a)} * (0.13 * gThin * (1.0 - uStone));
  }
` + ao);
    sh.fragmentShader = f;
  }
  function pleatHook(mat, pair) {
    var base = mat.onBeforeCompile;
    mat.onBeforeCompile = function (sh) { base(sh); pleatNormal(sh, pair); wingSkin(sh, pair); };
    mat.customProgramCacheKey = function () { return 'cm|dragonwing'; };
  }
  /* 腹面的橫甲：一片壓一片，後緣翹起、接縫積垢；從喉嚨一路排到尾巴，邊界乾淨地接到側面的鱗片。吸氣、噴火時（uGlow > 1）喉嚨與胸口的甲縫透出火光 */
  function bellySkin(sh) {
    var f = sh.fragmentShader, L = function (h) { return 'vec3(' + SG.lin(h).map(function (x) { return x.toFixed(4); }).join(',') + ')'; }, swap = function (a, b) { if (f.indexOf(a) < 0) throw Error('古龍腹甲：著色器少了 ' + a); f = f.replace(a, function () { return b; }); };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;\nvarying vec4 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS;');
    swap('#include <common>', '#include <common>\nvarying vec4 vS;\nfloat gSeam = 0.0;');
    swap('diffuseColor.rgb *= gTone;', `
  if (vS.x > 0.02) {
    float k = vS.x, ven = smoothstep(0.5, 0.58, k), hp = vS.y + dot(vS.zw, vRest.yz) - 0.06 * vRest.x * vRest.x * dot(vS.zw, vS.zw), f0 = fract(hp), e = min(f0, 1.0 - f0), aa = fwidth(hp) * 1.2;
    diffuseColor.rgb = mix(diffuseColor.rgb, ${L(0x54483a)}, smoothstep(0.05, 0.5, k) * 0.5);                       // 靠近腹面的鱗片漸漸變淺，接得起來
    if (ven > 0.0) {
      vec3 nz = texture2D(uNoiseT, vRest.zx * 0.4 + vRest.y * 0.23).rgb;
      float seam = (1.0 - smoothstep(0.03, 0.075 + aa, e)) * clamp(0.75 / max(aa * 4.0, 0.01) - 0.35, 0.0, 1.0);
      vec3 bel = mix(${L(0x5d4f3c)}, ${L(0x85765c)}, clamp(nz.r * 1.5 - 0.25, 0.0, 1.0)) * (0.74 + 0.4 * f0);
      bel = mix(bel, ${L(0x1f1914)}, seam * 0.75);
      diffuseColor.rgb = mix(diffuseColor.rgb, bel, ven);
      gTone = mix(gTone, mix(1.0, gTone, 0.22), ven);
      gH = mix(gH, gH * 0.15 + 0.017 * f0 * f0 * (1.0 - smoothstep(0.88, 1.0, f0)), ven);
      gRough += 0.06 * ven;
      gSeam = ven * smoothstep(0.7, 1.5, vRest.z) * (exp(-e * e * 260.0) + 0.22 * exp(-e * 11.0)) * (0.35 + 0.9 * nz.g) * smoothstep(0.55, 0.85, k);
    }
  }
  diffuseColor.rgb *= gTone;`);
    // 鱗片邊緣的高度是突然跳的，斜率設上限；反光也設上限，擦著光的背脊、肩膀才不會冒出一塊死白的亮斑
    var on = SG.slotmat.on ? 'vK > 0.5 && ' : '';
    swap('normal = normalize(abs(det) * normal - gr);', 'if (' + on + 'vM.z < 0.05) gr *= min(1.0, 0.7 * abs(det) / max(length(gr), 1e-9));\n  normal = normalize(abs(det) * normal - gr);');
    swap('reflectedLight.indirectDiffuse *= gAO;', 'if (' + on + 'vM.z < 0.05 && vM.x > 0.51) { vec3 hs = reflectedLight.directSpecular; reflectedLight.directSpecular = hs / (1.0 + max(hs.r, max(hs.g, hs.b)) * 1.9); }\nreflectedLight.indirectDiffuse *= gAO;');
    sh.fragmentShader = f;
  }
  function glowHook(mat) {
    var u = mat.userData && mat.userData.u, base = mat.onBeforeCompile;
    if (!u || !base) return null;
    u.uGlow = { value: 1 };
    mat.onBeforeCompile = function (sh) {
      base(sh);
      if (SG.slotmat.on) { pleatNormal(sh, true); wingSkin(sh, true); }
      var f = sh.fragmentShader, a = 'uniform float uStone;', b = 'totalEmissiveRadiance += vColor.rgb * ' + (SG.slotmat.on ? '(vK < 0.5 ? 0.0 : vM.z)' : 'vM.z');      // 併成一塊時 wingSkin 已經把翼膜（vK = 0）的自發光關掉
      if (f.indexOf(a) < 0 || f.indexOf(b) < 0) throw Error('古龍：著色器找不到自發光');
      sh.uniforms.uGlow = u.uGlow;
      sh.fragmentShader = f.replace(a, a + '\nuniform float uGlow;').replace(b, 'totalEmissiveRadiance += vec3(1.0, 0.27, 0.035) * (gSeam * 0.55 * max(0.0, uGlow - 1.1) * (1.0 - uStone));\n' + b + ' * (vM.z < 2.5 ? uGlow : 1.0)');
      bellySkin(sh);
    };
    mat.customProgramCacheKey = function () { return 'cm|dragon'; };
    return u.uGlow;
  }

  /* ====================================================================
   * 動畫
   * ==================================================================== */
  var XAX = new V3(1, 0, 0), YAX = new V3(0, 1, 0), ZAX = new V3(0, 0, 1);
  var QT = new Q4(), QI = new Q4(), VT = new V3(), VU = new V3(), EU = new THREE.Euler(), MT = new THREE.Matrix4();
  var S = { rp: new V3(), rq: new Q4(), hipsP: new V3(), hipsQ: new Q4(), spineP: new V3(), spineQ: new Q4(), chestP: new V3(), chestQ: new Q4(),
    up: new V3(), grav: new V3(), qg: new Q4() };
  /* 根骨：依序疊加「繞某個支點（模型座標 0, py, pz）轉」，身體才不會因為俯仰而整隻甩出去 */
  function rootTurn(axis, ang, py, pz) {
    if (!ang) return;
    QT.setFromAxisAngle(axis, ang); VT.set(0, py, pz);
    S.rp.sub(VT).applyQuaternion(QT).add(VT); S.rq.premultiply(QT);
  }
  function chainFK(pp, pq, bone, op, oq) { op.copy(bone.position).applyQuaternion(pq).add(pp); oq.copy(pq).multiply(bone.quaternion); }

  /* ---------- 姿勢表：脖子六節＋頭的俯仰（+ = 往下）、尾巴八節的俯仰（+ = 往上） ---------- */
  var NPOSE = {
    walk: [0.08, 0.06, 0.02, -0.03, -0.05, -0.04, -0.01],
    cruise: [0.19, 0.38, 0.24, 0.02, -0.30, -0.40, -0.22],
    hover: [0.05, 0.07, 0.08, 0.08, 0.07, 0.06, 0.08],
    dive: [0.22, 0.44, 0.30, 0.04, -0.34, -0.44, -0.20],
    flare: [-0.10, -0.06, 0.04, 0.10, 0.12, 0.10, 0.16],
    slamUp: [0.12, 0.20, 0.16, 0.06, -0.08, -0.12, -0.05],
    slamDn: [0.24, 0.26, 0.14, -0.02, -0.22, -0.28, -0.14],
    perch: [0.02, 0.02, 0.03, 0.04, 0.04, 0.03, 0.06],
    inhale: [-0.26, -0.20, -0.10, 0.06, 0.16, 0.20, 0.12],
    fire: [0.10, 0.20, 0.14, 0.0, -0.14, -0.20, -0.08],
    roar: [-0.18, -0.12, 0.04, 0.10, 0.06, -0.10, -0.38],
    dead: [0.50, 0.46, 0.36, 0.20, 0.0, -0.20, -0.30],
    deadPerch: [0.40, 0.42, 0.40, 0.30, 0.16, 0.06, 0.10]
  };
  var TPOSE = {
    cruise: [0.20, 0.10, 0.03, 0, -0.05, -0.09, -0.10, -0.12],
    hover: [-0.08, -0.12, -0.14, -0.12, -0.08, -0.02, 0.04, 0.08],
    flare: [-0.15, -0.15, -0.12, -0.10, -0.05, 0, 0.05, 0.10],
    slamUp: [0.22, 0.18, 0.12, 0.08, 0.04, 0, 0, 0],
    slamDn: [0.14, 0.08, 0.0, -0.06, -0.08, -0.04, 0.06, 0.12],
    perch: [-0.06, -0.20, -0.42, -0.36, -0.18, 0.0, 0.18, 0.26],
    dead: [-0.02, -0.04, -0.04, -0.02, 0.02, 0.06, 0.08, 0.06],
    deadPerch: [-0.10, -0.26, -0.46, -0.36, -0.14, 0.0, 0.06, 0.06]
  };
  /* 翅膀的姿勢：[open（0 收合、1 全展）, roll（翼面往上抬）, pitch（前緣往下）, sweep（翼根在翼面內往前）, hand（外翼相對內翼往上折）, curl（指尖往上捲）, tuck（收攏貼在身側，見 TUCK）] */
  var WPOSE = {
    fold: [0, FROLL, FPITCH, 0, 0, 0, 1],
    glide: [1, 0.08, -0.02, 0, 0.07, 0.06, 0],
    hover: [1, 0.22, -0.08, 0.06, 0.05, 0.03, 0],
    dive: [0.3, 0.5, 0.06, -0.08, 0.0, 0.0, 0],
    flare: [1, 0.46, -0.5, 0.16, -0.2, -0.18, 0],
    slamUp: [0.8, 1.05, -0.2, -0.25, 0.15, 0.1, 0],
    slamDn: [0.92, -0.19, 0.1, 0.05, -0.05, 0.1, 0],
    perch: [0.74, 0.2, -0.95, 0.06, -0.16, -0.34, 0],
    act: [0.82, 0.5, -0.14, 0.0, 0.1, 0.08, 0],
    dead: [0.46, -0.25, 0.16, -0.08, -0.18, -0.22, 0],
    deadPerch: [0.34, -0.2, 0.16, 0, -0.16, -0.2, 0]
  };
  var nx = [0, 0, 0, 0, 0, 0, 0], ny = [0, 0, 0, 0, 0, 0, 0], tx = [0, 0, 0, 0, 0, 0, 0, 0], ty = [0, 0, 0, 0, 0, 0, 0, 0];
  function wingVars() { return { p: [0, 0, 0, 0, 0, 0, 0], eZ: 0, lag: [0, 0, 0, 0], fan: [0, 0, 0, 0], curl: [0, 0, 0, 0], air: [0, 0, 0, 0, 0, 0, 0], sway: 0, dip: 0, fore: 0 }; }
  var WG = wingVars(), WGS = wingVars();
  /* 翅膀的彈簧（左右各一串：手臂 → 前臂 → 指骨，一節帶一節，欠阻尼所以會多晃一兩下）；x、v 各四個：手臂、前臂、指骨、翼面抬起的角度 */
  function springs(st, dt, drive, roll) {
    if (!st.x) { st.x = [0, 0, 0, roll]; st.v = [0, 0, 0, 0]; }
    var x = st.x, v = st.v, n = Math.max(1, Math.ceil(dt / 0.012)), h = Math.min(dt, 0.1) / n;
    for (; n > 0 && h > 0; n--) for (var i = 0; i < 4; i++) {
      var w = SPR[i], to = i === 0 ? drive : i === 3 ? roll : x[i - 1];
      v[i] += (w * w * (to - x[i]) - 2 * (i === 3 ? 0.42 : 0.24) * w * v[i]) * h; x[i] += v[i] * h;
    }
    return x;
  }
  var SPR = [11, 14, 18, 10], SP0 = {};
  function mixA(a, b, w) { if (w <= 0) return; for (var i = 0; i < a.length; i++) a[i] += (b[i] - a[i]) * w; }
  function addA(a, b, w) { if (!w) return; for (var i = 0; i < a.length; i++) a[i] += b[i] * w; }

  /* ---------- 腿的目標（模型座標）：p = 掌／蹠球關節的位置、mh = 掌 → 腕（蹠球 → 跗）的方向、pole = 肘／膝朝哪邊、
   * hand = 0..1 手掌改用自己的朝向 hq（不跟著前臂轉）、fc = 每根指頭另外加的彎度（內、中、外、拇指）
   * flat = 0..1 腳掌貼平地面、toe = 腳掌相對於蹠骨的彎曲（+ = 往下勾）、out = 腳尖外八、grip = 腳掌前端往下壓 ---------- */
  function newT() { return { p: new V3(), mh: new V3(), pole: new V3(), flat: 0, toe: 0, out: 0, grip: 0, soft: 0, c1: 0, c2: 0, spread: 0, loose: 0, tense: 0, hand: 0, hq: new Q4(), fc: [0, 0, 0, 0] }; }
  var TG = [newT(), newT(), newT(), newT()], TA = newT(), TB = newT();
  function mixT(a, b, w) {
    if (w <= 0) return;
    a.p.lerp(b.p, w); a.mh.lerp(b.mh, w); a.pole.lerp(b.pole, w);
    a.flat += (b.flat - a.flat) * w; a.toe += (b.toe - a.toe) * w; a.out += (b.out - a.out) * w; a.grip += (b.grip - a.grip) * w;
    a.c1 += (b.c1 - a.c1) * w; a.c2 += (b.c2 - a.c2) * w; a.spread += (b.spread - a.spread) * w; a.loose += (b.loose - a.loose) * w; a.tense += (b.tense - a.tense) * w;
    if (b.hand > 0) { if (a.hand > 0) a.hq.slerp(b.hq, w); else a.hq.copy(b.hq); }
    a.hand += (b.hand - a.hand) * w;
    for (var i = 0; i < 4; i++) a.fc[i] += (b.fc[i] - a.fc[i]) * w;
  }
  /* 站在模型的 y = 0 上：x, z = 腳的位置、lean = 蹠骨往後倒的角度、po = 肘／膝往外撐的程度 */
  function groundT(T, L, x, y, z, lean, po, out, grip) {
    T.p.set(L.s * x, y, z); T.mh.set(0, Math.cos(lean), -Math.sin(lean)); T.pole.set(L.s * po, 0, L.fore ? -1 : 1);
    T.flat = 1; T.toe = 0; T.out = out; T.grip = grip || 0; T.soft = 0; T.c1 = T.c2 = T.spread = T.loose = T.tense = T.hand = 0; T.fc[0] = T.fc[1] = T.fc[2] = T.fc[3] = 0;
    return T;
  }
  /* 前爪扣住平台的邊緣：(ex, ez) = 指關節卡住的那一點（在邊緣上，模型座標）、yaw = 邊緣朝外的方向、sq = 0..1 握多緊。
   * 掌根拱起來撐在頂面上，指根往下斜、第二個指關節剛好越過稜線，末節貼著正面往下、爪尖摳進去；拇指壓在頂面上反扣 */
  function gripT(T, L, ex, ey, ez, yaw, po, sq) {
    var K = L.sole, p = 0.1 + 0.05 * sq, c1 = 0.22 + 0.03 * sq, c2 = 1.2 + 0.02 * sq, a = p + c1, dy = K.b1[0] - K.b0[0], dz = K.b1[1] - K.b0[1];
    var z1 = K.b0[1] * Math.cos(p) + K.b0[0] * Math.sin(p) + dz * Math.cos(a) + dy * Math.sin(a), y1 = K.b0[0] * Math.cos(p) - K.b0[1] * Math.sin(p) + dy * Math.cos(a) - dz * Math.sin(a), r = 0.105 - z1;
    groundT(T, L, L.s * (ex + Math.sin(yaw) * r), ey + 0.05 - y1, ez + Math.cos(yaw) * r, 0.5, po, L.s * yaw, p);
    T.c1 = c1; T.c2 = c2; T.spread = 0.28; T.tense = 0.4 + 0.6 * sq; T.fc[3] = (0.16 - 0.7 * c1 - 0.6 * c2) / 0.8;
    return T;
  }
  /* 相對於身體（肩／髖關節）：off = 掌／蹠球相對於關節的位置（父骨的座標系）、mh、po 同上；gk = 0..1 多少順著重力垂下 */
  var P0 = new V3(), QG = new Q4();
  function bodyT(T, L, pp, pq, ox, oy, oz, mx, my, mz, po, toe, gk) {
    P0.copy(L.J[0]).sub(L.pr).applyQuaternion(pq).add(pp);
    QG.copy(pq);
    if (gk > 0) QG.premultiply(QT.set(0, 0, 0, 1).slerp(S.qg, gk));
    T.p.set(L.s * ox, oy, oz).applyQuaternion(QG).add(P0);
    T.mh.set(0, my, mz).applyQuaternion(QG); T.mh.x += L.s * mx;
    T.pole.set(L.s * po, 0, L.fore ? -1 : 1).applyQuaternion(QG);
    T.flat = 0; T.toe = toe; T.out = 0; T.grip = 0; T.c1 = T.c2 = T.spread = T.loose = T.tense = T.hand = 0; T.fc[0] = T.fc[1] = T.fc[2] = T.fc[3] = 0;
    return T;
  }
  /* 懸空的前腿：肩 → 腕的距離 dist、從水平往下的角度 el（弧度）；toe 越小手腕越往上翹 */
  function armT(T, L, pp, pq, ox, dist, el, po, toe, gk) { return bodyT(T, L, pp, pq, ox, -Math.sin(el) * dist, Math.cos(el) * dist, 0, 0, 1, po, toe, gk); }
  /* 手掌的朝向（接在 armT、bodyT 後面用，相對於胸口）：out = 往外幾弧度、up = 指尖往上抬、roll = 外側（小指側）抬高 */
  function hand(T, L, out, up, roll) { T.hq.copy(QG).multiply(QT.setFromEuler(EU.set(-up, L.s * out, L.s * roll, 'YXZ'))); T.hand = 1; return T; }
  /* 指頭先後張開：op(i) = 第 i 根張開多少；張開後輪流收放，像在抓東西。k0 = 還沒張開時多彎 */
  function fingers(T, k0, o0, o1, o2, o3, t, ph, amp) {
    T.fc[0] = lerp(k0, 0.12, o0) + amp * Math.sin(t * 2.7 + ph); T.fc[1] = lerp(k0 * 0.8, -0.08, o1) + amp * Math.sin(t * 2.7 + ph - 0.8);
    T.fc[2] = lerp(k0 * 1.1, 0.06, o2) + amp * Math.sin(t * 2.7 + ph - 1.6); T.fc[3] = lerp(k0, 0, o3) + amp * Math.sin(t * 2.7 + ph + 0.9);
    return T;
  }
  function claws(T, c1, c2, spread, loose) { T.c1 = c1; T.c2 = c2; T.spread = spread; T.loose = loose; return T; }
  /* 蹲在平台上的四隻腳。F.hold（可以沒有）= 每條腿 [x, y, z, 朝外的方向]（模型座標）：前爪扣在那一點的邊緣上，後腳踩在那裡。hold = 還有多少力氣 */
  function perchT(T, L, j, nyp, F, t, sq, hold) {
    var H = F.hold ? F.hold[j] : null, i, u, q;
    if (!L.fore) {                                                            // 後腳：趾根抬起、趾節弓起來，爪尖抓進石面
      var c1 = (-0.2 - 0.06 * sq) * hold, c2 = (0.5 + 0.12 * sq) * hold;
      if (H) groundT(T, L, L.s * H[0], H[1], H[2], 0.78, 0.8, L.s * H[3], 0); else groundT(T, L, 0.8, 0, -0.74, 0.78, 0.8, 0.34, 0);
      T.p.y += nyp + soleNeed(L.sole, 0, c1, c2) - 0.04 * hold; T.c1 = c1; T.c2 = c2; T.spread = 0.12;
      return T;
    }
    if (!H) return groundT(T, L, 0.68, nyp + 0.04, 1.0, 0.5, 0.45, 0.2, 0.2);
    sq = (0.35 + 0.65 * sq) * hold;
    gripT(T, L, H[0], H[1], H[2], H[3], 0.45, sq);
    // 平靜的時候不是一直死抓著：每隔幾秒手指一根一根鬆開、重新扣緊；用力的時候整隻微微發抖
    u = (t * 0.24 + j * 0.47) % 1; q = 1 - c01((sq - 0.4) * 5);
    for (i = 0; i < 3; i++) T.fc[i] += [0, 0, -0.045][i] - (0.42 * hump(0.1 + 0.05 * i, 0.24 + 0.05 * i, u) - 0.05 * hump(0.23 + 0.05 * i, 0.32 + 0.05 * i, u)) * q * hold + 0.012 * sq * Math.sin(t * 29 + i * 1.7 + j) - 0.25 * (1 - hold);
    return T;
  }
  /* 解一條腿：髖／肩 → 膝／肘 → 跗／腕 → 蹠球／掌，全部在同一個平面上（平面由目標與 pole 決定），各節繞平面的法線彎，沒有扭轉 */
  var L0 = new V3(), L1 = new V3(), L2 = new V3(), L3 = new V3(), NV = new V3(), MH = new V3(), DD = new V3(), HV = new V3();
  var QA = new Q4(), QB = new Q4(), QC = new Q4(), QF = new Q4(), FX = new V3(), FY = new V3(), FZ = new V3();
  function frame(n, a, b, rq, out) {
    FY.subVectors(b, a).normalize(); FX.copy(n).addScaledVector(FY, -n.dot(FY)).normalize(); FZ.crossVectors(FX, FY);
    return out.setFromRotationMatrix(MT.makeBasis(FX, FY, FZ)).multiply(rq);
  }
  function solveLeg(B, L, pp, pq, T) {
    var l0 = L.len[0], l1 = L.len[1], l2 = L.fore ? 0 : L.len[2];               // 前腿只有兩節：前臂直接接到腕，沒有蹠骨
    L0.copy(L.J[0]).sub(L.pr).applyQuaternion(pq).add(pp);
    DD.subVectors(T.p, L0);
    NV.crossVectors(T.pole, DD).multiplyScalar(L.sg).normalize();
    L2.copy(T.p);
    if (l2) { MH.copy(T.mh).addScaledVector(NV, -T.mh.dot(NV)).normalize(); L2.addScaledVector(MH, l2); }
    DD.subVectors(L2, L0);
    var D = DD.length() || 1e-6, Dc = SG.clamp(D, Math.abs(l0 - l1) + 0.06, l0 + l1 - 0.004);
    DD.multiplyScalar(1 / D);
    if (T.soft > 0.001 && D > l0 + l1 - 0.004 - T.soft) Dc = l0 + l1 - 0.004 - T.soft * Math.exp(-(D - (l0 + l1 - 0.004 - T.soft)) / T.soft);
    if (Dc !== D) L2.copy(L0).addScaledVector(DD, Dc);
    var a = (l0 * l0 - l1 * l1 + Dc * Dc) / (2 * Dc), h = Math.sqrt(Math.max(0, l0 * l0 - a * a));
    HV.copy(T.pole).addScaledVector(DD, -T.pole.dot(DD)).addScaledVector(NV, -T.pole.dot(NV)).normalize();
    L1.copy(L0).addScaledVector(DD, a).addScaledVector(HV, h);
    L3.copy(L2);
    frame(NV, L0, L1, L.rq[0], QA); frame(NV, L1, L2, L.rq[1], QB);
    if (l2) { L3.addScaledVector(MH, -l2); frame(NV, L2, L3, L.rq[2], QC); } else QC.copy(QB);
    B[L.names[0]].quaternion.copy(QI.copy(pq).invert()).multiply(QA);
    B[L.names[1]].quaternion.copy(QI.copy(QA).invert()).multiply(QB);
    if (l2) B[L.names[2]].quaternion.copy(QI.copy(QB).invert()).multiply(QC);
    QF.copy(QC).multiply(QT.setFromAxisAngle(XAX, T.toe));                   // 懸空：腳掌跟著蹠骨（前腿跟著前臂；0 = 站立時的角度，前臂水平往前時就是掌心朝前、手腕上抬）
    if (T.hand > 0) QF.slerp(T.hq, T.hand);
    if (T.flat > 0) QF.slerp(QT.setFromEuler(EU.set(T.grip, L.s * T.out, 0, 'YXZ')), T.flat);
    B[L.names[L.names.length - 1]].quaternion.copy(QI.copy(QC).invert()).multiply(QF);
    L.fp.copy(L3);
    // 腳趾：基節彎 c1、末節彎 c2；張開 / 併攏；放鬆時每根各有一點自己的彎度
    for (var i = 0; i < L.toes.length; i++) {
      var o = L.toes[i], w = T.loose * (0.16 * Math.sin(o.i * 2.1 + L.s) + 0.05 * Math.sin(T.time * 1.7 + o.i * 1.3 + L.s));
      B[o.n[0]].quaternion.setFromAxisAngle(o.ax, (T.c1 < 0 ? T.c1 * o.c : T.c1) + 0.6 * T.fc[i] + w).premultiply(QT.setFromAxisAngle(YAX, o.a * T.spread));
      B[o.n[1]].quaternion.setFromAxisAngle(o.ax, T.c2 + T.fc[i] + w * 0.8);
    }
    if (L.fore && T.flex) {
      var bend = Math.acos(SG.clamp((Dc * Dc - l0 * l0 - l1 * l1) / (2 * l0 * l1), -1, 1)) - L.bend0, bu = 1 + (0.13 * SG.clamp(bend / 0.75, -0.6, 1) + 0.03 * T.tense) * T.flex, fu = 1 + (0.05 * SG.clamp(bend / 0.75, -0.5, 1) + 0.09 * T.tense) * T.flex;
      B[L.ua].scale.set(bu, 1, bu); B[L.fa].scale.set(fu, 1, fu);
    }
    if (L.fore) {                                                              // 手掌繞前臂轉了多少 → 前半段分兩成、後半段分六成
      var hq = B[L.names[2]].quaternion, tw = 2 * Math.atan2(hq.x * L.fe.x + hq.y * L.fe.y + hq.z * L.fe.z, hq.w);
      if (tw > PI) tw -= TAU; else if (tw < -PI) tw += TAU;
      B[L.fa].quaternion.setFromAxisAngle(L.fe, tw * 0.2); B[L.tw].quaternion.setFromAxisAngle(L.fe, tw * 0.6);
    }
    if (L.th) B[L.th.n].quaternion.setFromAxisAngle(L.th.ax, 0.7 * T.c1 + 0.6 * T.c2 + 0.8 * T.fc[3]).premultiply(QT.setFromAxisAngle(YAX, -L.s * 0.7 * Math.max(0, T.spread)));
  }
  /* 站在地上的腿：解完之後看腳底與爪尖有沒有低於地面，有的話把腳抬高剛好的量再解一次 */
  function solveGround(B, L, pp, pq, T) {
    solveLeg(B, L, pp, pq, T);
    var dy = soleNeed(L.sole, -Math.asin(SG.clamp(FY.set(0, 0, 1).applyQuaternion(QF).y, -1, 1)), T.c1, T.c2) + L.foot.y - L.fp.y;
    if (dy > 0.002) { T.p.y += dy; solveLeg(B, L, pp, pq, T); }
  }
  /* 甩出去的曲線：a 開始、w 走完 0 → 1，衝過頭一點再彈回來 */
  function snap(k, a, w) { var x = (k - a) / w; return sm(0, 1, x) + 0.17 * hump(0.45, 2.1, x) - 0.05 * hump(1.9, 3.6, x); }
  /* 步態：p = 這條腿的相位（落地在 p = π/2）；duty = 著地佔一個週期的比例。G.f = 沿行進方向的位置（+0.5 最前 … -0.5 最後）、G.st / G.sw = 著地／擺盪的進度（不在那個階段時是 -1） */
  var GA = { f: 0, st: 0, sw: 0, u: 0 };
  function gait(p, duty) {
    var u = (p - PI * 0.5) / TAU; u -= Math.floor(u); GA.u = u;
    if (u < duty) { GA.st = u / duty; GA.sw = -1; GA.f = 0.5 - GA.st; }
    else {                                                                    // 擺盪：離地與落地的瞬間速度跟地面一致（Hermite），腳不會突然往前彈
      var b = (u - duty) / (1 - duty), v = -(1 - duty) / duty;
      GA.sw = b; GA.st = -1; GA.f = -0.5 + b * b * (3 - 2 * b) + v * (b * (1 - b) * (1 - b) - b * b * (1 - b));
    }
    return GA;
  }
  /* 慢走的步態（側對步序：左後 → 左前 → 右後 → 右前，四拍）：每條腿相對於 m.ph 的相位。前腳落地在 ph = π/2 + nπ（腳步聲 sfx.js 看這個） */
  var WALK_DUTY = 0.69, HLEAD = 1.4, LPH = [0, PI, HLEAD, HLEAD + PI], SWC = TAU * (1 + WALK_DUTY) / 2;   // SWC = 擺盪中點的相位

  /* 往鏡頭方向的轉頭角度（相對於身體朝向） */
  function lookAngle(m) {
    var c = SG.cam.position, a = Math.atan2(c.x - (m.x || 0), c.z - (m.z || 0)) - (m.yaw || 0);
    a = ((a + PI) % TAU + TAU) % TAU - PI;
    return SG.clamp(a, -1.0, 1.0);
  }

  var F0 = {};
  /* m.ph：步態相位、m.t：時間、m.moveK：0 = 停下、m.act/m.actT：噴火、m.kick：受擊、m.dieK：死亡進度、m.data.fly：飛行（見檔頭） */
  function animate(inst, m, dt) {
    kit.reset(inst);
    var B = inst.bones, t = m.t, seed = m.seed || 0, D = m.data || F0, F = D.fly || null, fly = !!F, i, j, q, L, T;
    var go = fly ? 0 : (m.moveK === undefined ? 1 : m.moveK), ph = fly ? 0 : m.showcase && !go ? 0.8 : m.ph;
    var air = 0, hov = 0, fold = 0, flare = 0, slam = 0, perch = 0, inh = 0, fire = 0, roar = 0, jawX = 0, amp = 0, wph = 0, aimW = 0, aim = null;
    if (fly) {
      air = c01(F.air || 0); hov = c01(F.hover || 0); fold = c01(F.fold || 0); flare = c01(F.flare || 0); slam = c01(F.slam || 0); perch = c01(F.perch || 0);
      inh = c01(F.inhale || 0); fire = c01(F.fire || 0); roar = c01(F.roar || 0); jawX = c01(F.jaw || 0); amp = c01(F.amp || 0); wph = F.ph || 0;
      if (F.aim && F.aimK > 0) { aim = F.aim; aimW = c01(F.aimK); }
      // 拍翅的幅度、懸停的程度由表演一段一段給，換段時可能一幀就變掉（開始俯衝的那一刻）：慢慢跟上，翅膀才不會瞬移
      var ease = D.fAmp === undefined ? 1 : 1 - Math.exp(-Math.max(0, dt || 0) * 11);
      amp = D.fAmp = lerp(D.fAmp || 0, amp, ease); hov = D.fHov = lerp(D.fHov || 0, hov, ease);
    }
    var sUp = sm(0, 0.5, slam) * (1 - sm(0.5, 1, slam)), sDn = sm(0.5, 1, slam);
    var gP = perch, gD = sDn * (1 - gP), aw = air * (1 - gP) * (1 - sDn);       // 三種「在地上」：站、砸地後伏低（gD）、蹲在平台上（gP）；aw = 在空中
    var die = m.dieK > 0 ? m.dieK : 0, dP = fly && gP > 0 ? 1 : 0;              // dP = 死在平台上
    var kick = m.kick > 0 ? m.kick : 0;
    // 重力方向（模型座標）：整隻被表演轉過（俯仰、側傾）時，垂著的腿與尾巴要順著真正的「下」
    var g = inst.group;
    S.up.set(0, 1, 0).applyQuaternion(QI.copy(g.quaternion).invert());
    S.grav.copy(S.up).negate();
    S.qg.setFromUnitVectors(VT.set(0, -1, 0), S.grav);

    // ================= 身體 =================
    var br = Math.sin(t * 1.15), br2 = Math.sin(t * 1.15 - 0.9);
    var fa = amp * aw * (1 - 0.9 * fold), cw = Math.cos(wph), sw = Math.sin(wph);     // fa = 拍翅的力道
    S.rp.set(0, 0, 0); S.rq.set(0, 0, 0, 1);
    var rx = 0, ry = 0, rzz = 0, yF = 0, rF = 0, pB = 0, bF = 0;
    var aF = ph - PI * 0.5, aH = aF + HLEAD;                                  // 左前、左後腳的相位（0 = 落地）
    if (go > 0) {
      // 走路的重心：肩與臀各自在腳落地後沉一下、撐過去時抬起（前後差半拍，所以軀幹會微微前後搖）；重心移到撐地的那一側
      bF = -0.05 * Math.cos(2 * (aF - 0.5)) * go;
      var bH = -0.045 * Math.cos(2 * (aH - 0.5)) * go;
      pB = (bH - bF) / 1.9;
      rootTurn(XAX, pB, BP.hips[1], BP.hips[2]);
      ry += bH - 0.06 * go; rzz += 0.025 * Math.cos(2 * (aF - 1.6)) * go;
      rx = (0.05 * Math.cos(aF - SWC) + 0.05 * Math.cos(aH - SWC)) * go;
    }
    // 飛行：身體被每一下往下拍抬起來（比翼根慢一點），上拍時往下沉；胸口跟著起伏
    ry += -lerp(0.1, 0.17, hov) * Math.cos(wph - 0.55) * fa;
    rootTurn(XAX, (-0.035 * Math.sin(wph - 0.2) * fa) + 0.012 * Math.sin(t * 0.7) * aw, BODY_C[1], BODY_C[2]);
    // 蹲在平台上：後半身坐低、前半身略高；砸地：整隻壓低、胸口更低
    var idle = Math.sin(t * 0.8 + seed * 5);
    ry += (-0.86 + 0.015 * br) * gP + -1.0 * gD;
    rootTurn(XAX, -0.15 * gP + 0.1 * gD + 0.1 * sUp, LH[0][1], LH[0][2]);
    rzz += 0.12 * gP;
    // 骨盆與肩帶：跟著各自那一對腳轉（腳往前伸的那一側往前送、懸空的那一側往下垂），中間的差由脊椎扭過去
    var yH = 0.085 * Math.cos(aH - 0.2) * go, rH = 0.055 * Math.cos(aH - SWC) * go;
    yF = 0.07 * Math.cos(aF - 0.2) * go; rF = 0.05 * Math.cos(aF - SWC) * go;
    B.hips.rotation.y = yH; B.hips.rotation.z = rH;
    B.spine.rotation.y = (yF - yH) * 0.5; B.spine.rotation.x = 0; B.spine.rotation.z = (rF - rH) * 0.5;
    B.chest.rotation.y = (yF - yH) * 0.5; B.chest.rotation.z = (rF - rH) * 0.5;
    B.chest.rotation.x = -0.012 * br - 0.03 * aw * (1 - hov) - 0.04 * Math.sin(wph + 0.3) * fa - 0.1 * inh + 0.04 * fire - 0.08 * roar + 0.1 * sUp + 0.06 * gD;
    B.spine.rotation.x += -0.02 * aw + 0.03 * Math.sin(wph - 0.9) * fa + 0.08 * hov * aw - 0.06 * inh + 0.12 * sUp + 0.05 * gD + 0.1 * gP;
    if (gP > 0 && fly && m.data.fly.hold) { var tw0 = m.data.fly.hold[0][3] * gP * (1 - 0.5 * die); B.spine.rotation.y += 0.12 * tw0; B.chest.rotation.y += 0.18 * tw0; }     // 扣著平台邊緣：胸口轉向邊緣那一面
    B.hips.rotation.x = 0.03 * Math.sin(wph - 1.3) * fa + 0.1 * hov * aw + 0.06 * gP;
    var rs = 0.018 * br + 0.075 * inh - 0.02 * fire + 0.03 * roar + 0.02 * Math.max(0, -sw) * fa;
    B.ribs.scale.set(1 + rs, 1 + rs * 1.25, 1 + rs * 0.6);
    // 咆哮、噴火：全身發抖
    var shud = (roar * 0.7 + fire * 0.35) * Math.sin(t * 43 + seed * 9) + roar * 0.4 * Math.sin(t * 29.3);
    B.chest.rotation.z += 0.006 * shud; B.spine.rotation.y += 0.004 * shud;

    // ================= 脖子與頭 =================
    for (i = 0; i < 7; i++) { nx[i] = NPOSE.walk[i] * (fly ? 0.4 : 0.6 + 0.4 * go); ny[i] = 0; }
    if (aw > 0) { mixA(nx, NPOSE.cruise, aw * (1 - hov)); mixA(nx, NPOSE.hover, aw * hov); mixA(nx, NPOSE.dive, aw * fold); }
    mixA(nx, NPOSE.flare, flare * (1 - gP)); mixA(nx, NPOSE.slamUp, sUp); mixA(nx, NPOSE.slamDn, gD); mixA(nx, NPOSE.perch, gP);
    mixA(nx, NPOSE.fire, fire * 0.85); mixA(nx, NPOSE.roar, roar * 0.9); addA(nx, NPOSE.inhale, inh * (1 - 0.6 * fire));
    var look = 0, jaw = -0.07 + 0.08 * Math.pow(Math.max(0, Math.sin(t * 0.55 + seed * 4)), 6);
    if (!fly) {
      // 走路：S 形頸隨步伐擺動；不時轉頭看向鏡頭
      look = lookAngle(m) * (0.55 + 0.45 * Math.sin(t * 0.21 + seed * 9));
      for (i = 0; i < 7; i++) ny[i] = look * [0.08, 0.14, 0.17, 0.17, 0.15, 0.14, 0.15][i] - yF * [0.05, 0.1, 0.17, 0.2, 0.2, 0.18, 0.1][i] + 0.035 * Math.sin(aF - 0.7 - i * 0.55) * go * (1 - i / 9);
      // 頭抵銷身體的起伏與俯仰（慢半拍），所以是脖子在吸收步伐、頭幾乎平穩地往前送
      nx[0] += 0.5 * bF + 0.012 * br; nx[1] += 0.3 * bF; nx[3] -= 0.35 * bF; nx[4] -= 0.35 * bF;
      nx[2] -= 0.4 * pB; nx[5] -= 0.4 * pB; nx[6] += 0.022 * Math.cos(2 * (aF - 1.1)) * go;
      ny[6] += 0.05 * Math.sin(t * 0.5); nx[6] += 0.03 * Math.sin(t * 0.4);
    } else {
      // 飛行、棲息：頭抵銷身體的起伏；棲著時慢慢左右張望
      var calm = 1 - Math.max(fire, roar, inh * 0.6), scan = Math.sin(t * 0.37 + seed * 7) * 0.5 + Math.sin(t * 0.23 + seed * 3) * 0.3;
      for (i = 0; i < 7; i++) {
        nx[i] += 0.022 * Math.sin(wph - 0.5 - i * 0.32) * fa * (i < 4 ? 1 : -0.9) + 0.012 * Math.sin(t * 0.9 - i * 0.4) * calm;
        ny[i] = (0.11 * gP + 0.05 * aw * hov + 0.04 * (1 - aw - gP)) * scan * calm * (0.6 + 0.12 * i) + 0.01 * Math.sin(t * 0.6 + i * 0.7);
      }
      nx[6] += 0.03 * Math.sin(t * 0.47 + seed * 2) * calm;
    }
    // 咆哮：頭左右甩一下；噴火：整條脖子繃著微微顫
    ny[4] += 0.05 * roar * Math.sin(t * 2.6); ny[6] += 0.06 * roar * Math.sin(t * 2.6 - 0.7);
    nx[6] += 0.012 * shud; ny[6] += 0.01 * (roar + fire) * Math.sin(t * 37.1);
    jaw = lerp(jaw, 0.28, inh * (1 - fire)); jaw = lerp(jaw, 0.74 + 0.03 * Math.sin(t * 31), fire); jaw = lerp(jaw, 0.86 + 0.04 * Math.sin(t * 23), roar);
    jaw += 0.5 * jawX;

    // ================= 尾巴 =================
    for (i = 0; i < NT; i++) {
      tx[i] = 0.015 * Math.sin(t * 0.7 - i * 0.5);
      ty[i] = -(0.045 + 0.02 * i) * Math.cos(aH - 0.2 - i * 0.5) * go + (0.045 + 0.008 * i) * Math.sin(t * 0.5 - i * 0.45 + seed * 3);
    }
    if (go > 0) for (i = 0; i < NT; i++) tx[i] += (0.012 + 0.003 * i) * Math.cos(2 * (aH - 0.9 - i * 0.4)) * go;       // 臀部每沉一下，沿著尾巴傳到尾端
    if (aw > 0) { mixA(tx, TPOSE.cruise, aw * (1 - hov)); mixA(tx, TPOSE.hover, aw * hov); }
    mixA(tx, TPOSE.flare, flare * (1 - gP)); mixA(tx, TPOSE.slamUp, sUp); mixA(tx, TPOSE.slamDn, gD); mixA(tx, TPOSE.perch, gP);
    for (i = 0; i < NT; i++) {
      // 拍翅的反作用一路甩到尾端（越後面越慢、越大）；懸停與棲息時慢慢左右擺
      tx[i] += (0.03 + 0.008 * i) * Math.sin(wph - 0.9 - i * 0.42) * fa;
      ty[i] += (0.03 + 0.012 * i) * Math.sin(t * 0.9 - i * 0.6 + seed * 4) * (aw * (0.4 + 0.6 * hov) + gP * 0.8) + 0.02 * roar * Math.sin(t * 9 - i);
    }

    // ================= 翅膀 =================
    var W = WG.p;
    for (i = 0; i < 7; i++) W[i] = WPOSE.fold[i];
    WG.sway = 0.012 * br; WG.dip = 0.35 * bF;
    for (i = 0; i < 7; i++) WG.air[i] = 0;
    if (aw > 0) { mixA(W, WPOSE.glide, aw * (1 - hov)); mixA(W, WPOSE.hover, aw * hov); mixA(W, WPOSE.dive, aw * fold); }
    // 砸地：身體一碰地就停住，翅膀慢一點才拍到地上（不能一幀就從上面跳到下面）
    var wsl = slam;
    if (fly && D.wsl !== undefined && slam > D.wsl) wsl = D.wsl + (slam - D.wsl) * (1 - Math.exp(-Math.max(0, dt || 0) * 15));
    if (fly) D.wsl = wsl;
    mixA(W, WPOSE.slamUp, sm(0, 0.5, wsl)); mixA(W, WPOSE.slamDn, sm(0.5, 1, wsl) * (1 - gP)); mixA(W, WPOSE.perch, gP); mixA(W, WPOSE.flare, flare);
    WG.eZ = 0;
    for (i = 0; i < 4; i++) { WG.lag[i] = WG.fan[i] = 0; WG.curl[i] = W[5] * c01(W[0]) * (1 - c01(W[6])); }
    if (fa > 0.001) {
      // 拍翅：翼根帶頭（cos），外翼、指尖依序慢半拍；下拍時前緣往下壓、整片張滿，上拍時腕與肘折起來、前緣翻上
      var up = Math.pow(Math.max(0, -Math.sin(wph + 0.15)), 0.8), dn = Math.max(0, sw);
      W[1] += lerp(0.6, 0.72, hov) * cw * fa + 0.1 * hov * fa;
      W[0] -= lerp(0.34, 0.46, hov) * up * fa;
      W[2] += (lerp(0.2, 0.36, hov) * dn - lerp(0.16, 0.5, hov) * up) * fa;
      W[3] += -lerp(0.08, 0.34, hov) * Math.cos(wph - 0.25) * fa;
      W[4] += lerp(0.3, 0.36, hov) * Math.sin(wph - 0.55) * fa;
      WG.eZ = 0.12 * Math.sin(wph - 0.3) * fa; for (i = 0; i < 7; i++) WG.air[i] = (1.7 * dn - 0.8 * up) * fa;          // 下拍時空氣把膜往上頂、上拍時往下壓
      for (i = 0; i < 4; i++) { WG.curl[i] += 0.24 * Math.sin(wph - 0.95 - 0.14 * i) * fa; WG.lag[i] = 0.16 * (i / 3) * Math.sin(wph - 0.75) * fa; }
    }
    // 滑翔、棲息時翼面微微起伏；咆哮：雙翼張開抖動
    W[1] += 0.02 * Math.sin(t * 1.3) * aw * (1 - amp) + 0.04 * idle * gP + 0.16 * roar * (1 - aw) + 0.012 * shud;
    W[0] += 0.03 * Math.sin(t * 0.6 + 1) * gP + 0.22 * roar * (1 - aw) * (1 - 0.6 * gD);
    W[4] += 0.03 * Math.sin(t * 1.1 + 2) * (aw * (1 - amp) + gP);
    if (gP > 0) {                                                              // 蹲在平台上：吸氣時雙翼往上往後撐開，噴火時往前壓、被後座力震得發抖
      W[0] += (0.1 * inh - 0.06 * fire) * gP; W[1] += (0.2 * inh - 0.1 * fire + 0.012 * Math.sin(t * 33) * fire) * gP;
      W[3] += (-0.12 * inh + 0.16 * fire) * gP; W[4] += (0.1 * inh - 0.1 * fire) * gP;
    }

    // ================= 地面的特殊動作：人立張翼 → 頭往後收 → 低頭張大嘴噴火、橫掃 =================
    //   時間軸（k = actT）：0–.1 蹲、重心往後坐 → 前腳一先一後離地、整個上半身抬起來、吸氣 → .31–.38 甩頸噴出（後座力）
    //   → 邊噴邊掃（胸口跟著轉）→ .79 起往前落下，兩隻前腳先後踩地 → 胸口一沉、收翅
    var rear = 0, rearL = 0, rearR = 0, kA = 0, aA = 0, swA = 0, drop0 = 0, softA = 0;                    // kA = 動作進度、aA = 前爪張開的總量（落下、死亡時收掉）、drop0 = 正在落下
    if (!fly && m.act === 1) {
      var k = m.actT, alive = 1 - sm(0, 0.4, die);
      var pull = sm(0.08, 0.27, k) * (1 - sm(0.29, 0.365, k)) * alive, fr = sm(0.31, 0.38, k) * (1 - sm(0.79, 0.89, k)) * alive;
      var crouch = sm(0, 0.075, k) * (1 - sm(0.08, 0.2, k)), drop = sm(0.76, 0.905, k), lk = c01((k - 0.865) / 0.135);
      var imp = 0.75 * sm(0, 0.5, lk) * (1 - sm(0.42, 1, lk)), rec = sm(0.325, 0.385, k) * (1 - sm(0.385, 0.56, k));
      var swp = Math.sin((sm(0.36, 0.84, k) - 0.5) * 2.2), swL = Math.sin((sm(0.33, 0.8, k) - 0.5) * 2.2);          // 胸口先轉、頭後到
      rear = sm(0.05, 0.27, k) * (1 + 0.1 * hump(0.19, 0.4, k)) * (1 - Math.pow(drop, 1.6)) * alive;
      // 先離地的是正要抬的那隻前腳；落地時也是牠先著地
      if (D !== F0 && (D.lead === undefined || k < 0.03)) D.lead = Math.cos(aF - SWC) > 0 ? -1 : 1;
      var l1 = sm(0.045, 0.2, k) * (1 - sm(0.775, 0.9, k)) * alive, l2 = sm(0.07, 0.25, k) * (1 - sm(0.8, 0.93, k)) * alive;
      rearL = (D.lead || -1) < 0 ? l1 : l2; rearR = (D.lead || -1) < 0 ? l2 : l1;
      var hold = Math.sin(t * 2.0) * rear;
      rootTurn(XAX, -0.33 * rear + 0.05 * crouch + 0.05 * imp - 0.03 * rec + 0.05 * fr * sm(0.4, 0.78, k) + 0.012 * hold, LH[0][1], LH[0][2]);
      ry += -0.17 * rear - 0.12 * crouch - 0.15 * imp - 0.03 * rec; rzz += -0.26 * rear - 0.1 * crouch - 0.09 * rec;
      rx += (D.lead || -1) * -0.07 * (sm(0.02, 0.1, k) * (1 - sm(0.12, 0.26, k)));                                // 抬第一隻腳前，重心先移到另一側
      B.spine.rotation.x += -0.09 * rear + 0.05 * crouch + 0.03 * imp; B.chest.rotation.x += -0.07 * rear - 0.1 * pull + 0.1 * fr - 0.04 * rec + 0.05 * imp;
      B.spine.rotation.y += 0.05 * swL * fr; B.chest.rotation.y += 0.07 * swL * fr; B.chest.rotation.z += 0.008 * Math.sin(t * 39) * fr;
      addA(nx, NPOSE.inhale, pull); mixA(nx, NPOSE.fire, fr * 0.8);
      for (i = 0; i < 7; i++) nx[i] += 0.07 * rear + 0.03 * fr - 0.02 * crouch;
      nx[0] += 0.1 * crouch + 0.08 * imp; nx[1] += 0.06 * crouch + 0.05 * imp; nx[4] -= 0.07 * imp; nx[5] -= 0.08 * imp; nx[6] -= 0.05 * rec;
      jaw = lerp(jaw, 0.25, pull) + 0.68 * fr;
      kA = k; aA = (1 - sm(0.76, 0.89, k)) * alive; drop0 = drop; softA = sm(0, 0.07, k) * (1 - sm(0.92, 0.99, k));
      if (D.fireAim) { aim = D.fireAim; aimW = fr; }
      else for (i = 0; i < 7; i++) ny[i] += (0.05 * swL + 0.07 * swp + 0.027 * lookAngle(m)) * fr + 0.004 * Math.sin(t * 34 + i) * fr;
      for (i = 0; i < 7; i++) ny[i] -= look * [0.08, 0.14, 0.17, 0.17, 0.15, 0.14, 0.15][i] * c01(rear);
      // 尾巴撐住平衡：根部往上折、不插進地面；胸口往哪邊轉，尾巴慢半拍往另一邊
      for (i = 0; i < NT; i++) { tx[i] += [0.2, 0.13, 0.08, 0.04, 0.02, 0, -0.01, -0.02][i] * rear - 0.012 * imp; ty[i] -= 0.035 * Math.sin((sm(0.38 + 0.015 * i, 0.88, k) - 0.5) * 2.2) * fr; }
      // 翅膀：翼根先抬、再張開、外翼最後甩開；噴出的瞬間往前壓一下；落地時先張著緩衝再收
      var wa = WPOSE.act, wo = sm(0.09, 0.29, k) * (1 - sm(0.85, 0.985, k)) * alive, wr = sm(0.05, 0.24, k) * (1 - sm(0.87, 1, k)) * alive, wh = sm(0.17, 0.36, k) * (1 - sm(0.8, 0.95, k)) * alive;
      W[0] = lerp(W[0], wa[0], wo); W[1] = lerp(W[1], wa[1], wr); W[2] = lerp(W[2], wa[2], wo); W[3] = lerp(W[3], wa[3], wo); W[4] += (wa[4] - W[4]) * wh - 0.22 * wo * (1 - wh); W[5] += (wa[5] - W[5]) * wh; W[6] *= 1 - wr;
      var beat = hump(0.29, 0.5, k), brake = hump(0.75, 0.93, k);
      W[1] += (-0.2 * beat + 0.16 * brake + 0.06 * Math.sin(t * 2.1)) * wo; W[3] += 0.12 * beat * wo; W[4] += (0.06 * Math.sin(t * 2.1 - 0.9) - 0.12 * brake) * wo;
      for (i = 0; i < 4; i++) WG.curl[i] = W[5] * (1 - c01(W[6])) + (-0.3 * wo * (1 - wh) + 0.14 * beat + 0.05 * Math.sin(t * 2.1 - 1.5 - 0.2 * i)) * wo;
      swA = swL * fr; rs = 0.07 * pull; B.ribs.scale.x += rs; B.ribs.scale.y += rs * 1.25;
      if (inst.glow) inst.glow.value = 1 + 1.2 * pull + 1.8 * fr;
    } else if (inst.glow) inst.glow.value = 1 + 1.5 * inh + (2.2 + 0.4 * Math.sin(t * 27)) * fire + 0.8 * roar;
    // ---- 受擊：脖子往後一縮 ----
    if (kick > 0) { nx[0] -= 0.1 * kick; nx[1] -= 0.08 * kick; nx[2] -= 0.05 * kick; nx[6] -= 0.12 * kick; B.chest.rotation.x -= 0.04 * kick; W[1] += 0.08 * kick * (aw + gP); }

    // ================= 死亡 =================
    var buck = 0, fall = 0, limp = 0, side = seed < 0.5 ? -1 : 1;
    if (die > 0) {
      buck = sm(0, 0.45, die); fall = sm(0.08, 0.6, die); limp = sm(0.25, 0.85, die);
      if (dP) {
        // 癱在平台上：身體往前趴下去（不往下沉、不翻倒），脖子與頭垂到前緣外面，雙翼垮下來
        ry += -0.42 * fall * gP; rootTurn(XAX, 0.26 * fall * gP, LH[0][1], LH[0][2]); rootTurn(ZAX, side * 0.1 * fall * gP, 0.9, 0);
        mixA(nx, NPOSE.deadPerch, limp); mixA(tx, TPOSE.deadPerch, limp); mixA(W, WPOSE.deadPerch, fall);
        for (i = 0; i < 7; i++) ny[i] = ny[i] * (1 - limp) + side * 0.05 * limp;
      } else {
        // 腿軟跪倒、往一側翻倒、脖子垂地、翅膀半張癱下
        rootTurn(ZAX, side * 0.42 * fall, 1.7, 0); ry += -1.42 * fall; rootTurn(XAX, 0.04 * fall, BODY_C[1], 0);
        mixA(nx, NPOSE.dead, limp); mixA(tx, TPOSE.dead, limp); mixA(W, WPOSE.dead, fall);
        for (i = 0; i < 7; i++) ny[i] = ny[i] * (1 - limp) + side * [0.14, 0.14, 0.1, 0.06, 0.04, 0.02, 0.0][i] * limp;
        for (i = 0; i < NT; i++) ty[i] += side * 0.05 * limp;
      }
      jaw = lerp(jaw, 0.34, limp);
      B.ribs.scale.set(1, 1, 1);
      if (inst.glow) inst.glow.value *= 1 - 0.8 * limp;
    }

    // ---- 套用：根骨、脖子、尾巴、下顎 ----
    S.rp.x += rx; S.rp.y += ry; S.rp.z += rzz;
    B.root.position.copy(S.rp); B.root.quaternion.copy(S.rq);
    for (i = 0; i < NN; i++) { q = B[NK[i][4]]; q.rotation.x = nx[i]; q.rotation.y = ny[i]; }
    B.head.rotation.x = nx[6]; B.head.rotation.y = ny[6]; B.head.rotation.z = die > 0 && !dP ? side * 0.3 * limp : -0.8 * rF;
    B.jaw.rotation.x = Math.min(1.05, jaw);
    for (i = 0; i < NT; i++) { q = B[TP[i + 1][4]]; q.rotation.x = tx[i]; q.rotation.y = ty[i]; }
    // ---- 翅膀：左右各走各的（各自的步伐、呼吸、彈簧） ----
    var tuck = c01(W[6]), alv = 1 - fall, still = gP * (1 - fire) * alv;
    for (j = 0; j < 2; j++) {
      var sd = j ? 1 : -1, P7 = WGS.p, bt = t * 1.15 - 0.5 - j * 0.7;
      for (i = 0; i < 7; i++) { P7[i] = W[i]; WGS.air[i] = WG.air[i]; }
      // 這一側的前腳落地 → 肩膀一沉，翅膀的重量往下墜再彈回來
      var st = aF - j * PI, hit = Math.pow(Math.abs(Math.cos((st - 0.25) * 0.5)), 16) - 0.2, X = springs(D === F0 ? SP0 : (D.wsp || (D.wsp = [{}, {}]))[j], D === F0 ? 0 : dt || 0, 0.105 * hit * go, P7[1]);
      if (D === F0) { X[0] = X[1] = X[2] = 0; X[3] = P7[1]; }
      var d0 = X[0], d1 = X[1] - X[0], d2 = X[2] - X[1], ro = SG.clamp((X[3] - P7[1]) * (1 - tuck) * (1 - 0.7 * fa), -0.45, 0.45);
      // 每隔幾秒抖一下、重新收好；左右錯開
      var cy1 = (t / (gP > 0 ? 6.5 : 7.5) + seed * 3 + j * 0.37) % 1, ruf = hump(0, 0.17, cy1) * alv * (fly && gP <= 0 ? 0 : 1) * (1 - rear) * (1 - roar), shk = ruf * Math.sin(cy1 * 95);
      P7[6] -= 0.24 * ruf * tuck;
      WGS.sway = WG.sway + 0.6 * d0 + 0.05 * ruf + 0.012 * shk + 0.02 * Math.sin(st - 0.9) * go;
      WGS.dip = WG.dip + 1.0 * d0 - 0.05 * ruf + 0.012 * br * (j ? 1 : 0.7);
      WGS.fore = 1.5 * d1 - 0.1 * ruf + 0.012 * Math.sin(bt);
      // 站在機台上：吸吐一次，翅膀從翼根到指尖依序撐開、放鬆
      var own = Math.sin(t * 0.63 + j * 2.3 + seed * 6);
      P7[0] += (0.045 * Math.sin(bt) + 0.03 * own - 0.09 * ruf) * still; P7[1] += (0.07 * Math.sin(bt + 0.3) + 0.05 * own * sd + 0.12 * ruf + 0.02 * shk) * still + own * rear * 0.02;
      P7[2] += 0.05 * Math.sin(bt - 0.6) * still; P7[3] += (0.05 * Math.sin(t * 0.8 + j * 1.9) - 0.05 * ruf) * still; P7[4] += (0.09 * Math.sin(bt - 0.7) + 0.05 * shk) * still;
      WGS.eZ = WG.eZ + 0.05 * Math.sin(bt - 0.4) * still;
      if (die > 0 && !dP) P7[1] -= sd * side * 0.37 * fall;            // 壓在下面的那一側翅膀攤平在地上、朝上的那一側垮下來蓋著身體
      for (i = 0; i < 4; i++) {
        var w1 = Math.sin(bt - 1.0 - 0.45 * i), w2 = Math.sin(t * 2.7 - 0.8 * i - j * 1.3);
        WGS.lag[i] = WG.lag[i] + ro * (0.3 + 0.12 * i) + (0.035 * w1 + 0.012 * w2) * still + (0.55 * d2 * (1 - 0.15 * i) - 0.05 * shk + 0.012 * Math.sin(bt - 0.4 * i)) * tuck;
        WGS.fan[i] = WG.fan[i] + (0.03 * Math.sin(bt - 0.6 * i) + 0.02 * w2) * still + (-1.6 * d2 * (1 + 0.12 * i) + (0.10 - 0.075 * i) * ruf + [0.03, -0.015, 0.02, -0.03][i] + 0.012 * Math.sin(bt - 0.5 * i)) * tuck;
        WGS.curl[i] = WG.curl[i] + ro * 0.7 + (0.13 * w1 + 0.04 * w2 + 0.1 * shk) * still + (1.2 * d2 + 0.12 * shk + 0.025 * Math.sin(bt - 0.7)) * tuck;
      }
      // 翼膜被風鼓起來又放鬆，從翼尖往身體傳
      for (i = 0; i < 7; i++) WGS.air[i] += (-0.7 + 0.75 * Math.sin(t * 1.9 - 0.75 * i - j * 1.1) + 0.2 * Math.sin(t * 4.3 - 1.4 * i)) * (still + 0.6 * rear * alv) + 6 * d2 * tuck;
      wingPose(B, sd, WGS);
      membranePose(B, sd, WGS.air);
    }

    // ================= 腿（IK） =================
    chainFK(S.rp, S.rq, B.hips, S.hipsP, S.hipsQ);
    chainFK(S.hipsP, S.hipsQ, B.spine, S.spineP, S.spineQ);
    chainFK(S.spineP, S.spineQ, B.chest, S.chestP, S.chestQ);
    var size = m.size || 1, stS = WALK_DUTY * def.stride / size, vx = 0, vz = 1, spd = Math.hypot(m.vx || 0, m.vz || 0);
    if (!fly && spd <= 0.05 && D.gdir) { vx = D.gdir[0]; vz = D.gdir[1]; }      // 停著：腳留在剛剛踩的地方，步伐方向不能跳掉
    if (!fly && spd > 0.05) { var cy = Math.cos(m.yaw || 0), sy = Math.sin(m.yaw || 0); vx = (m.vx * cy - m.vz * sy) / spd; vz = (m.vx * sy + m.vz * cy) / spd; if (D !== F0) { if (!D.gdir) D.gdir = [0, 1]; D.gdir[0] = vx; D.gdir[1] = vz; } }
    var lagL = Math.sin(wph - 1.2) * fa;
    for (j = 0; j < 4; j++) {
      L = LEG[j]; T = TG[j];
      var fore = L.fore, pp = fore ? S.chestP : S.hipsP, pq = fore ? S.chestQ : S.hipsQ, nxp = L.foot.x * L.s, nyp = L.foot.y, nzp = fore ? 1.2 : -1.16;
      var lean0 = fore ? 0.63 : 0.44;
      // ---- 站／走：腳踩在 y = 0。著地時腳相對於身體往後退（速度剛好抵銷身體前進），離地後抬起來往前擺 ----
      groundT(T, L, nxp, nyp, nzp, lean0, fore ? 0.22 : 0.16, fore ? 0.14 : 0.1, 0);
      if (!fly) {
        // 停下來時不把腳拉回立正的位置（那樣會滑）：相位跟著速度停住，著地的腳釘在原地、懸空的腳就地放下；再起步時從同一個姿勢接著走
        // 離地是滾動的：腳跟先起來、趾還平貼著地（c1 = -傾角）→ 趾最後離地、放鬆微彎 → 落地前腳尖微翹、趾伸直張開
        var G = gait(ph + LPH[j], WALK_DUTY), up1 = 1 - Math.pow(1 - go, 3), u = G.u, dn = WALK_DUTY;
        var peel = sm(dn - 0.17, dn + 0.09, u), reach = sm(dn + 0.13, dn + 0.26, u), land = sm(dn + 0.25, 1, u);
        var tilt = lerp(lerp((fore ? 0.54 : 0.6) * peel, fore ? -0.12 : -0.04, reach), 0, land) * up1, free = sm(dn - 0.02, dn + 0.1, u);
        var c1 = lerp(-tilt, lerp(-0.04, -0.1, reach) * (1 - land) * up1, free), c2 = (fore ? 0.4 : 0.3) * sm(dn - 0.01, dn + 0.13, u) * (1 - reach) * up1;
        var lean = lerp(lean0, lerp(lean0 + 0.1 - 0.17 * Math.min(1, u / dn) - (fore ? 0.52 : 0.5) * sm(dn - 0.24, dn + 0.03, u), lean0 + 0.1, sm(dn + 0.08, dn + 0.28, u)), up1);
        var lift = G.sw >= 0 ? Math.pow(Math.sin(PI * Math.pow(G.sw, 0.8)), 1.5) * up1 : 0;
        TA.p.set(L.s * nxp + vx * stS * G.f, nyp + (fore ? 0.014 : 0.007) + soleNeed(L.sole, tilt, c1, c2) + (fore ? 0.14 : 0.13) * lift, nzp + vz * stS * G.f);
        TA.mh.set(0, Math.cos(lean), -Math.sin(lean));
        T.tense = G.st >= 0 ? 0.6 * hump(-0.2, 1, G.st) * go : 0;
        T.grip = tilt; T.c1 = c1; T.c2 = c2; T.spread = (0.07 * sm(0, 0.12, u) * (1 - peel) - 0.3 * peel * (1 - reach)) * up1;
        T.p.copy(TA.p); T.mh.copy(TA.mh);
      }
      // ---- 人立：前腳離地，縮在胸前（一隻往前探） ----
      if (fore && (j === 0 ? rearL : rearR) > 0) {
        // 吸氣：雙臂收到胸前、爪子半彎蓄力；噴火：手臂先往外撐開 → 手腕甩起來 → 爪子由內往外一根一根彈開（都稍微衝過頭再回來），
        // 之後手臂跟著橫掃慢慢划、爪子輪流收放。兩隻高低、快慢、角度都不同；手掌略朝外，不跟著前臂往內轉
        var hiF = L.s === (D.lead || -1), rw = j === 0 ? rearL : rearR, lg = hiF ? 0 : 0.016, pd = Math.sin(t * 1.7 + (hiF ? 0 : 2.2)), pd2 = Math.sin(t * 1.7 + (hiF ? 0 : 2.2) - 0.9);
        var ca = snap(kA, 0.3 + lg, 0.075) * aA, cw2 = snap(kA, 0.318 + lg, 0.065) * aA, tr = Math.sin(t * 31 + j) * ca, side2 = L.s * swA;      // side2 > 0 = 頭正掃向這隻手的外側
        if (hiF) { armT(TA, L, pp, pq, 0.44 + 0.4 * ca + 0.05 * pd * ca + 0.05 * side2, 1.2 + 0.4 * ca + 0.04 * pd2 * ca, 0.84 - 0.24 * ca - 0.07 * pd * ca, 0.26 - 0.16 * ca, 0.5, 0.8); hand(TA, L, 0.12 + 0.2 * cw2 + 0.09 * pd2 * ca, 0.3 + 0.32 * cw2 + 0.06 * pd * ca + 0.008 * tr, 0.05 + 0.1 * cw2 + 0.06 * pd2 * ca); }
        else { armT(TA, L, pp, pq, 0.42 + 0.42 * ca + 0.05 * pd * ca + 0.05 * side2, 1.1 + 0.3 * ca + 0.04 * pd2 * ca, 1.1 - 0.1 * ca - 0.07 * pd * ca, 0.26 - 0.16 * ca, 0.5, 0.8); hand(TA, L, 0.08 + 0.18 * cw2 + 0.09 * pd2 * ca, 0.2 + 0.32 * cw2 + 0.06 * pd * ca + 0.008 * tr, 0.08 + 0.12 * cw2 + 0.06 * pd2 * ca); }
        claws(TA, 0.1 - 0.12 * cw2, 0.42 - 0.2 * cw2 + 0.015 * tr, 0.06 + 0.5 * cw2, 0.2); TA.tense = 0.3 + 0.7 * c01(ca);
        fingers(TA, 0.27, snap(kA, 0.322 + lg, 0.06) * aA, snap(kA, 0.334 + lg, 0.06) * aA, snap(kA, 0.346 + lg, 0.06) * aA, snap(kA, 0.328 + lg, 0.06) * aA, t, hiF ? 0 : 1.9, 0.04 + 0.06 * ca);
        var pl = 0.3 * hump(0, 0.6, rw) * (1 - drop0), tl = sm(0.16, 0.85, rw);
        T.c1 *= 1 - tl; T.c2 *= 1 - tl; TA.c1 *= tl; TA.c2 *= tl; TA.loose *= tl; for (i = 0; i < 4; i++) TA.fc[i] *= tl;                    // 趾先貼著地，離地後才彎
        mixT(T, TA, rw); T.flat = 1 - tl; T.grip += pl; T.c1 -= pl;
      }
      if (fore && softA > 0) T.soft = Math.max(0.14 * softA, 0.3 * sm(0, 0.6, j === 0 ? rearL : rearR));
      if (fly) {
        // ---- 空中：往前飛時四肢收起來貼著身體；懸停時順著重力垂下；跟著拍翅慢半拍晃 ----
        if (aw > 0) {
          if (fore) { claws(bodyT(TA, L, pp, pq, 0.04, -0.9 + 0.04 * lagL, 0.55 - 0.05 * lagL, 0, 0, 1, 0.25, 1.25, 0), 0.25, 0.5, -0.25, 0.6); claws(bodyT(TB, L, pp, pq, 0.26, -1.6, 0.5 + 0.08 * lagL, 0, 0, 1, 0.1, 0.8, 0.75), 0.12, 0.45, 0, 0.6); }
          else { bodyT(TA, L, pp, pq, 0.12, -0.7 + 0.05 * lagL, -1.75, 0, 0.2, 0.98, 0.2, 0.6, 0); bodyT(TB, L, pp, pq, 0.14, -2.0, -0.1 + 0.12 * lagL, 0, 0.8, -0.6, 0.2, 0.4, 0.75); }
          mixT(TA, TB, hov * (1 - fold));
          mixT(T, TA, aw);
          // 空中噴火、吸氣：前爪往前抬起、手腕上翹、爪子張開
          var fw = aw * (1 - fold) * Math.max(fire, 0.6 * inh);
          if (fore && fw > 0) {
            var ff = c01(fire), lo = L.s < 0 ? 0 : 1, qd = Math.sin(t * 1.7 + 2.2 * lo), qd2 = Math.sin(t * 1.7 + 2.2 * lo - 0.9);
            claws(hand(armT(TA, L, pp, pq, 0.5 + 0.2 * ff + 0.05 * qd, 1.45 + 0.02 * lagL + 0.04 * qd2, 0.8 + 0.2 * lo - 0.07 * qd * ff, 0.12, 0.5, 0.5), L, 0.16 + 0.14 * ff + 0.09 * qd2 * ff, 0.25 + 0.27 * ff - 0.08 * lo + 0.07 * qd * ff, 0.08 + 0.08 * ff), 0.1 - 0.12 * ff, 0.42 - 0.2 * ff + 0.015 * Math.sin(t * 31 + j) * ff, 0.06 + 0.5 * ff, 0.2);
            mixT(T, fingers(TA, 0.35, ff, ff, ff, ff, t, 1.9 * lo, 0.05 + 0.08 * ff), fw);
          }
        }
        // ---- 降落前：四肢往下、往前伸，爪張開 ----
        if (flare > 0) mixT(T, fore ? claws(bodyT(TA, L, pp, pq, 0.4, -1.7, 0.95, 0, 0, 1, 0.1, 0.12, 0.6), 0.02, 0.24, 0.4, 0.25) : bodyT(TA, L, pp, pq, 0.2, -2.2, 0.5, 0, 0.7, -0.71, 0.3, -0.45, 0.6), flare * (1 - gP) * (1 - gD));
        // ---- 砸地前：前腿打直往下砸，後腿收在後面 ----
        if (sUp > 0) mixT(T, fore ? claws(bodyT(TA, L, pp, pq, 0.34, -1.95, 0.6, 0, 0, 1, 0.12, 0, 0), 0.02, 0.24, 0.4, 0.2) : bodyT(TA, L, pp, pq, 0.18, -1.3, -1.2, 0, 0.5, 0.86, 0.35, 0.3, 0), sUp);
        // ---- 砸地後：四肢深蹲撐在地上，肘與膝往外張 ----
        if (gD > 0) mixT(T, fore ? groundT(TA, L, 1.02, nyp, 1.5, 0.85, 0.95, 0.4, 0) : groundT(TA, L, 0.98, nyp, -1.0, 0.8, 0.75, 0.3, 0), gD);
        // ---- 蹲在平台上：後腳收到身體底下、膝往外張；前爪往前扣住平台前緣 ----
        if (gP > 0) mixT(T, perchT(TA, L, j, nyp, F, t, Math.max(fire, roar, c01(F.clench || 0), c01(kick)), 1 - limp), gP);
      }
      // ---- 死亡（地面）：四肢癱軟收攏 ----
      if (die > 0 && !dP) mixT(T, fore ? claws(bodyT(TA, L, pp, pq, 0.3, -0.75, 0.75, 0, 0, 1, 0.9, 1.1, 0), 0.2, 0.4, 0, 0.6) : bodyT(TA, L, pp, pq, 0.36, -0.7, 0.55, 0, 0.5, -0.86, 0.9, 0.5, 0), buck);
      T.time = t; T.flex = fly ? gP : 1;
      if (fly || die > 0) solveLeg(B, L, pp, pq, T); else solveGround(B, L, pp, pq, T);
    }

    // ================= 瞄準：把嘴對準目標 =================
    if (aim && aimW > 0.001) aimNeck(inst, B, aim, aimW * (1 - limp));
    if (fire > 0 || roar > 0) {                                                 // 對準之後再加一點點顫動（火柱跟著微微晃）
      B.head.quaternion.multiply(QT.setFromEuler(EU.set(0.008 * fire * Math.sin(t * 33), 0.007 * fire * Math.sin(t * 27.7), 0, 'XYZ')));
    }
  }

  /* 把嘴對準世界座標 target（火焰就是沿著「頭 → 嘴」這條射線噴的）。
   * 每一輪：量出嘴現在的射線，求「整條脖子當成剛體繞著關節的加權中心轉多少，射線會通過目標」，
   * 再把這個旋轉（繞同一根軸）按比例分給脖子各節與頭 —— 整條脖子在同一個平面上均勻地彎，沒有哪一節特別折、也不會扭成麻花。
   * 最後把頭轉回水平（兩眼連線不歪），這一點點扭轉分散在脖子的後半段。w = 0..1 對準的程度（與原本的動作之間球面內插） */
  var AIM_W = [0.10, 0.14, 0.17, 0.17, 0.16, 0.14, 0.12], AIM_C = [], AIM_TW = [0, 0, 0.08, 0.22, 0.42, 0.68, 1], AIM_MAX = 2.6;
  (function () { var c = 0; for (var i = 0; i < 7; i++) { c += AIM_W[i]; AIM_C.push(c); } })();
  var AB = [], AP = [], AQ = [], AQ0 = [], AOFF = [];
  (function () { for (var i = 0; i < 8; i++) { AP.push(new V3()); AQ.push(new Q4()); AQ0.push(new Q4()); AOFF.push(new V3()); } })();
  var A_HEAD = new V3(), A_MOUTH = new V3(), AT = new V3(), AA = new V3(), ABm = new V3(), AD = new V3(), AC = new V3(), AN = new V3(), E1 = new V3(), E2 = new V3(), AL = new V3(), AX = new V3();
  function wrapA(a) { return ((a + PI) % TAU + TAU) % TAU - PI; }
  /* 平面上：射線（起點 m、方向 d）綁在繞 c 轉的剛體上，要轉多少，射線才會通過 t。t 比射線還靠近 c（沒有解）時就取垂足 */
  function swing(mx, my, dx, dy, cx, cy, tx2, ty2) {
    var l = Math.hypot(dx, dy); if (l < 1e-6) return 0;
    dx /= l; dy /= l;
    var s = (cx - mx) * dx + (cy - my) * dy, fx = mx + dx * s - cx, fy = my + dy * s - cy;
    var e = Math.sqrt(Math.max(0, (tx2 - cx) * (tx2 - cx) + (ty2 - cy) * (ty2 - cy) - fx * fx - fy * fy));
    return wrapA(Math.atan2(ty2 - cy, tx2 - cx) - Math.atan2(fy + dy * e, fx + dx * e));
  }
  function aimFK() {
    for (var i = 0; i < 7; i++) AP[i + 1].copy(AOFF[i + 1]).applyQuaternion(AQ[i]).add(AP[i]);
    AA.copy(A_HEAD).applyQuaternion(AQ[6]).add(AP[6]); ABm.copy(A_MOUTH).applyQuaternion(AQ[6]).add(AP[6]);
    AD.subVectors(ABm, AA).normalize();
  }
  function aimNeck(inst, B, target, w) {
    var g = inst.group, i, it, sum = 0;
    if (!AB.length || AB[0] !== B.neck1) {                                        // 這個實例的骨頭
      AB.length = 0;
      for (i = 0; i < NN; i++) AB.push(B[NK[i][4]]);
      AB.push(B.head);
      A_HEAD.fromArray(def.anchors.head[1]); A_MOUTH.fromArray(def.anchors.mouth[1]);
    }
    // 目標 → 模型座標
    AT.copy(target).sub(g.position).applyQuaternion(QI.copy(g.quaternion).invert()).multiplyScalar(1 / (g.scale.x || 1));
    // 脖子現在的姿勢（模型座標）：AP[i] = 第 i 節的關節、AQ[i] = 朝向；AP[7] 用不到
    AP[0].copy(AB[0].position).applyQuaternion(S.chestQ).add(S.chestP);
    for (i = 0; i < 7; i++) {
      AQ[i].copy(i ? AQ[i - 1] : S.chestQ).multiply(AB[i].quaternion); AQ0[i].copy(AB[i].quaternion);
      if (i < 6) AOFF[i + 1].copy(AB[i + 1].position);
    }
    AOFF[7].set(0, 0, 0);
    for (it = 0; it < 5; it++) {
      aimFK();
      AC.set(0, 0, 0);
      for (i = 0; i < 7; i++) AC.addScaledVector(AP[i], AIM_W[i]);
      // 旋轉平面：包含嘴的方向與「往目標」的方向
      AX.subVectors(AT, AA);
      AN.crossVectors(AD, AX);
      if (AN.lengthSq() < 1e-8) break;
      AN.normalize(); E1.copy(AD); E2.crossVectors(AN, E1);
      var ang = swing(AA.dot(E1), AA.dot(E2), 1, 0, AC.dot(E1), AC.dot(E2), AT.dot(E1), AT.dot(E2));
      ang = SG.clamp(ang, sum - AIM_MAX, AIM_MAX - sum); sum += Math.abs(ang);               // 脖子能彎的總量有限
      if (Math.abs(ang) < 1e-4) { if (it > 0) break; else continue; }
      for (i = 0; i < 7; i++) AQ[i].premultiply(QT.setFromAxisAngle(AN, ang * AIM_C[i]));
      if (it === 2) {
        // 頭轉回水平：繞著嘴的方向扭，分散在脖子後半段
        aimFK();
        AL.set(1, 0, 0).applyQuaternion(AQ[6]);
        var a = AL.dot(S.up), b = VU.crossVectors(AD, AL).dot(S.up), hl = Math.hypot(a, b);
        if (b > 0.02) { var tw = -Math.atan2(a, b) * 0.85 * sm(0.12, 0.45, hl); for (i = 2; i < 7; i++) AQ[i].premultiply(QT.setFromAxisAngle(AD, tw * AIM_TW[i])); }
      }
    }
    // 寫回各節的局部旋轉，與原本的動作按 w 球面內插
    for (i = 0; i < 7; i++) {
      QT.copy(i ? AQ[i - 1] : S.chestQ).invert().multiply(AQ[i]);
      AB[i].quaternion.copy(AQ0[i]).slerp(QT, w);
      if (w < 1) AQ[i].copy(i ? AQ[i - 1] : S.chestQ).multiply(AB[i].quaternion);     // 後面幾節的父骨朝向要用內插後的
    }
  }

  /* 翅膀姿勢。P.p = [open, roll, pitch, sweep, hand, curl, tuck]、sway = 收著的翅膀跟著身體起伏的晃動、eZ = 前臂相對於肱骨往上折、lag[i] = 第 i 根指骨整根往上、fan[i] = 在翼面內往前緣、curl[i] = 指骨往上捲、
   * dip / fore = 收著的翅膀整個往下沉、前臂跟著慢半拍沉、air[i] = 第 i 片膜被空氣頂起來的程度（負 = 垂得更深） */
  var BOW = { n: [0.13, 0.115, 0.1, 0.085], fn: [0.115, 0.12, 0.12, 0.115], fu: [-0.05, -0.045, -0.035, -0.025] };      // 指骨的弓度（佔指骨長度）：n = 張開時往前緣、fn / fu = 收攏時往上緣、往身體外側
  var BV = [new V3(), new V3(), new V3(), new V3()];
  var WK = { '-1': [], '1': [] }, QE = new Q4();
  (function () {
    [-1, 1].forEach(function (s) { REST.k.forEach(function (a) { var r = a * D2R; WK[s].push(new V3(-Math.sin(r), 0, s * Math.cos(r))); }); });
  })();
  /* 收攏貼在身側的姿勢（右側的方向，左側鏡射）：手肘往後貼著背，手腕折回肩膀上方，四根指骨併攏、往後斜斜垂到臀部外側。up = 手臂那一段翼面的背面朝哪（朝內） */
  var TUCK = { h: [0.17, 0.09, -0.98], f: [0.02, 0.38, 0.92], up: [-0.98, 0.2, 0], k: [[0.03, -0.26, -0.965], [0.07, -0.34, -0.935], [0.10, -0.43, -0.90], [0.13, -0.52, -0.84]] };
  var TQ = {};
  function dirQ(d0, d1, u1) {                          // 靜止時朝 d0、背面朝上的一段 → 朝 d1、背面朝 u1
    var a = new V3().fromArray(d0).normalize(), b = new V3().fromArray(d1).normalize(), u = new V3().fromArray(u1);
    u.addScaledVector(b, -u.dot(b)).normalize();
    var m0 = new THREE.Matrix4().makeBasis(a, YAX, new V3().crossVectors(a, YAX)), m1 = new THREE.Matrix4().makeBasis(b, u, new V3().crossVectors(b, u));
    return new Q4().setFromRotationMatrix(m1.multiply(m0.transpose()));
  }
  [-1, 1].forEach(function (s) {
    var g = GW[s], X = function (p) { return [s * p[0], p[1], p[2]]; }, hn = cross(TUCK.k[0], TUCK.k[3]);
    var h = dirQ(sub(g.E, g.R0), X(TUCK.h), X(TUCK.up)), f = dirQ(sub(g.W, g.E), X(TUCK.f), X(TUCK.up));
    TQ[s] = { h: h, f: h.clone().invert().multiply(f), k: TUCK.k.map(function (d, i) { return f.clone().invert().multiply(dirQ(sub(g.T[i], g.W), X(d), X(hn))); }) };
  });
  function wingPose(B, s, P) {
    var k = s < 0 ? 'L' : 'R', p = P.p, open = SG.clamp(p[0], 0, 1.04), ax = WK[s];
    var dh = (lerp(FOLD.h, REST.h, open) - REST.h) * D2R + p[3], df = (lerp(FOLD.f, REST.f, open) - REST.f) * D2R;
    var wg = B['wg' + k], we = B['we' + k];
    wg.rotation.x = p[2]; wg.rotation.y = -s * dh; wg.rotation.z = s * p[1];
    we.rotation.y = -s * (df - dh); we.rotation.z = s * P.eZ; we.rotation.x = p[2] * 0.25 * open;
    for (var i = 0; i < 4; i++) {
      var a = (lerp(FOLD.k[i], REST.k[i], open) - REST.k[i]) * D2R, wf = B['wf' + (i + 1) + k];
      wf.rotation.y = -s * (a - df); wf.rotation.z = s * p[4] * open;
    }
    var tk = c01(p[6]), Q = TQ[s];
    if (tk > 0) {
      wg.quaternion.slerp(QT.setFromAxisAngle(ZAX, s * P.sway).multiply(QE.setFromAxisAngle(XAX, P.dip)).multiply(Q.h), tk);
      we.quaternion.slerp(QT.copy(Q.f).multiply(QE.setFromAxisAngle(YAX, s * P.fore)), tk);
      for (i = 0; i < 4; i++) B['wf' + (i + 1) + k].quaternion.slerp(Q.k[i], tk);
    }
    // 指骨：捲起來 = 整根轉一半、中段往反方向推，兩端不動的弧形
    for (i = 0; i < 4; i++) {
      wf = B['wf' + (i + 1) + k]; var c = P.curl[i], r = REST.k[i] * D2R, L = WING.lk[i], bn = L * lerp(BOW.n[i], BOW.fn[i], tk), bu = L * (BOW.fu[i] * tk - 0.2 * c), wt = B['wt' + (i + 1) + k], M0 = GW[s].Mid[i], W0 = GW[s].W;
      wf.quaternion.multiply(QT.setFromAxisAngle(YAX, -s * P.fan[i])).multiply(QT.setFromAxisAngle(ax[i], P.lag[i] + 0.5 * c));
      BV[i].set(-s * Math.sin(r) * bn, bu, Math.cos(r) * bn);
      wt.position.set(M0[0] - W0[0] + BV[i].x, M0[1] - W0[1] + BV[i].y, M0[2] - W0[2] + BV[i].z);
    }
  }

  /* 翼膜：用三個角現在的位置算出每片膜的變形，寫進膜骨（都在胸口的座標裡）。
   * 膜越收攏（面積比 r 越小）多出來的布就越多：垂度從往下鬆弛翻成往內（身體那一側）打褶。air = 空氣把膜往上頂的程度 */
  var LM = { R0: new V3(), E: new V3(), W: new V3(), T0: new V3(), T1: new V3(), T2: new V3(), T3: new V3(), H: new V3() }, PN = {};
  var PQ = new Q4(), PQ2 = new Q4(), PE1 = new V3(), PE2 = new V3(), PE3 = new V3();
  [-1, 1].forEach(function (s) {
    var g = GW[s], R = { R0: g.R0, E: g.E, W: g.W, T0: g.T[0], T1: g.T[1], T2: g.T[2], T3: g.T[3], H: g.H }, v = function (n) { return new V3().fromArray(R[n]); };
    PN[s] = PANEL.map(function (q) {
      var A = v(q[0]), a = v(q[1]).sub(A), b = v(q[2]).sub(A), n = new V3().crossVectors(a, b), area = n.length();
      return { inv: new THREE.Matrix4().makeBasis(a, b, n.normalize()).setPosition(A).invert(), area: area };
    });
    var le = leadOf(g);
    PN[s].lead = le.L; PN[s].linv = new THREE.Matrix4().makeBasis(new V3().fromArray(le.d), new V3(0, 1, 0), new V3().fromArray(le.n)).setPosition(new V3().fromArray(g.R0)).invert();
  });
  function bowBone(b, from, v) { var e = b.matrix.copy(from.matrix).elements; e[12] += v.x; e[13] += v.y; e[14] += v.z; b.matrixWorldNeedsUpdate = true; }
  function membranePose(B, s, air) {
    var k = s < 0 ? 'L' : 'R', g = GW[s], wg = B['wg' + k], we = B['we' + k], i, q, n, l, r, bone;
    LM.R0.copy(wg.position); PQ.copy(wg.quaternion);
    LM.E.copy(we.position).applyQuaternion(PQ).add(LM.R0); PQ.multiply(we.quaternion);
    LM.W.copy(B['wf1' + k].position).applyQuaternion(PQ).add(LM.E);
    for (i = 0; i < 4; i++) {
      PQ2.copy(PQ).multiply(B['wf' + (i + 1) + k].quaternion); n = LM['T' + i];
      n.fromArray(g.T[i]).sub(PE1.fromArray(g.W)).applyQuaternion(PQ2).add(LM.W); BV[i].applyQuaternion(PQ2);          // 弓度也轉到胸口的座標
    }
    LM.H.fromArray(g.H); LM.H.x -= BP.hips[0]; LM.H.y -= BP.hips[1]; LM.H.z -= BP.hips[2];                  // 臀：骨盆的座標 → 脊椎 → 胸口
    LM.H.sub(B.spine.position).applyQuaternion(PQ.copy(B.spine.quaternion).invert()).sub(B.chest.position).applyQuaternion(PQ.copy(B.chest.quaternion).invert());
    for (i = 0; i < 7; i++) {
      q = PANEL[i]; n = PN[s][i]; bone = B['mb' + i + k];
      PE1.subVectors(LM[q[1]], LM[q[0]]); PE2.subVectors(LM[q[2]], LM[q[0]]); PE3.crossVectors(PE1, PE2);
      l = PE3.length() || 1e-6; r = Math.min(1, l / n.area);
      PE3.multiplyScalar((1 - q[3] * (1 - r) - air[i] * r) / l);
      bone.matrix.makeBasis(PE1, PE2, PE3).setPosition(LM[q[0]]).multiply(n.inv);
      bone.matrixWorldNeedsUpdate = true;
      if (i < 4) bowBone(B['mc' + i + k], bone, BV[i]);
      if (i < 3) bowBone(B['md' + i + k], bone, BV[i + 1]);
    }
    PE1.subVectors(LM.W, LM.R0); l = PE1.lengthSq() || 1e-6; PE2.subVectors(LM.E, LM.R0); PE2.addScaledVector(PE1, -PE2.dot(PE1) / l).normalize();
    PE3.crossVectors(PE1, PE2).multiplyScalar(s / Math.sqrt(l)); PE1.multiplyScalar(1 / PN[s].lead);
    bone = B['mf' + k]; bone.matrix.makeBasis(PE1, PE3, PE2).setPosition(LM.R0).multiply(PN[s].linv); bone.matrixWorldNeedsUpdate = true;
  }

  /* 上緣的直線：d = 翼根 → 手腕、n = 往手肘那一側、L = 長度、x / D = 手肘落在哪裡、離這條線多遠 */
  function leadOf(g) {
    var v = sub(g.W, g.R0), L = len(v), d = mul(v, 1 / L), e = sub(g.E, g.R0), x = e[0] * d[0] + e[2] * d[2], n = sub(e, mul(d, x)), D = len(n);
    return { L: L, d: d, n: mul(n, 1 / D), x: x, D: D };
  }
  /* 手臂往前緣拱的弧度（骨頭上的比例、往前、往上），和雕塑的 hu / fo 一致；膜要長在手臂的軸心上，不是貼著關節之間的直線 */
  var ARM = [0.04, 0.24];                              // 離手臂多近算是手臂的皮、多遠算是膜（公尺）
  var BOWH = [[0, 0, 0], [0.2, 0.05, 0.03], [0.42, 0.08, 0.04], [0.66, 0.06, 0.03], [0.88, 0.01, 0.01], [1, 0, 0]], BOWF = [[0, 0, 0], [0.14, 0.06, 0.02], [0.32, 0.11, 0.03], [0.52, 0.12, 0.03], [0.74, 0.08, 0.02], [0.92, 0.02, 0.01], [1, 0, 0]];
  function armBow(T, x) { for (var i = 0; i < T.length - 2 && x > T[i + 1][0]; i++); var a = T[i], b = T[i + 1], t = c01((x - a[0]) / (b[0] - a[0])); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function armNear(p, a, b, T, s) {                    // 離一節手臂多遠：d = 離直線、o = 軸心在那裡拱出去多少（世界方向）
    var x = b[0] - a[0], z = b[2] - a[2], l = Math.sqrt(x * x + z * z), t = c01(((p[0] - a[0]) * x + (p[2] - a[2]) * z) / (l * l)), w = armBow(T, t), dx = p[0] - a[0] - x * t, dz = p[2] - a[2] - z * t;
    return { d: Math.sqrt(dx * dx + dz * dz), o: [-s * Math.abs(z) / l * (z < 0 ? -1 : 1) * w[0], w[1], Math.abs(x) / l * w[0]] };
  }
  /* ---------- 翼膜：從腕關節放射出去的扇形參數化（u 繞一圈：四根指尖 → 臀部 → 翼根；v 從腕往外） ---------- */
  function membrane(M, s, g) {
    var k = s < 0 ? 'L' : 'R', f;
    var ribs = [];                                     // 撐著膜的線：四根指骨、前臂、肱骨、身體側邊（算鬆弛下垂與陰影用）
    for (f = 0; f < 4; f++) ribs.push([g.W, g.Mid[f]], [g.Mid[f], g.T[f]]);
    ribs.push([g.E, g.W], [g.R0, g.E], [g.R0, g.H]);
    var Bd = [g.T[0], g.T[1], g.T[2], g.T[3], g.H, g.R0];
    var KN = [0, 14 / 80, 27 / 80, 39 / 80, 59 / 80, 1], SC = [0.46, 0.42, 0.4, 0.62, -0.08];   // 各段在 u 上的範圍、外緣往腕部內凹的深度
    var LE = leadOf(g), pb = function (i) { return 'mb' + i + k; };
    M.sheet(80, 16, function (u, v, out) {
      var i = 0; while (i < 4 && u > KN[i + 1]) i++;
      var t = (u - KN[i]) / (KN[i + 1] - KN[i]);
      var e = lerp3(Bd[i], Bd[i + 1], t), dw = sub(g.W, e), dl = len(dw);
      e = add(e, mul(dw, SC[i] * Math.sin(PI * t) / dl));
      var p = lerp3(g.W, e, 0.035 + 0.965 * v), six = false;
      if (i === 4) {                                     // 手臂前後：格線對齊手臂，第 66 欄 = 前臂、第 9 列（從第 66 欄到翼根）= 上臂，折線才不會斜切過三角形
        e = lerp3(g.H, g.R0, 0.9 * t);
        var tE = 7 / 21, vE = 9 / 16, Q = t < tE ? lerp3(lerp3(g.W, g.H, 0.035 + 0.965 * vE), g.E, t / tE) : lerp3(g.E, g.R0, (t - tE) / (1 - tE));
        p = v < vE ? lerp3(g.W, Q, 0.035 + 0.965 * v / vE) : lerp3(Q, e, (v - vE) / (1 - vE));
        six = t > tE - 1e-6 && v < vE + 1e-6;
      }
      // 骨骼：每片膜跟著自己的膜骨，中段再照兩側指骨的弓度推過去（指骨上的點完全跟著指骨與它的弓骨）
      // 上緣那一片（手臂前面）：自由邊往手臂內凹，越靠手臂推得越少
      var dLead = 1;
      if (six) {
        var lv = sub(p, g.R0), lx = lv[0] * LE.d[0] + lv[2] * LE.d[2], ld = Math.max(0, lv[0] * LE.n[0] + lv[2] * LE.n[2]), lD = Math.max(0.02, LE.D * (lx < LE.x ? lx / LE.x : (LE.L - lx) / (LE.L - LE.x))), lc = LEAD(lx / LE.L) * (1 - c01(ld / lD));
        p = add(p, mul(LE.n, lc)); dLead = Math.min(1, Math.max(0, ld + lc - LEAD(lx / LE.L)));
      }
      var dmin = 1e9, dBody = 1e9, r;
      for (r = 0; r < ribs.length; r++) {
        var d = segDist(p, ribs[r][0], ribs[r][1]);
        if (d < dmin) dmin = d;
        if (r >= 10 && d < dBody) dBody = d;
      }
      if (i < 4) {
        var near = t < 1e-6 ? i : t > 1 - 1e-6 ? i + 1 : -1, la = LAM((0.035 + 0.965 * v) * (1 - SC[i] * Math.sin(PI * t) / dl));
        if (near >= 0 && near < 4) out.bones = [['wf' + (near + 1) + k, 1 - la], ['wt' + (near + 1) + k, la]];
        else if (i < 3) out.bones = [[pb(i), 1 - la], ['mc' + i + k, la * (1 - t)], ['md' + i + k, la * t]];
        else { var j4 = 0.5 * sm(0.3, 1, t); out.bones = [[pb(3), (1 - la * (1 - t)) * (1 - j4)], ['mc3' + k, la * (1 - t)], [pb(4), (1 - la * (1 - t)) * j4]]; }
        out.bones = out.bones.filter(function (q) { return q[1] > 1e-5; });
      } else if (six) out.bones = [[t > 1 - 1e-6 ? 'mf' + k : pb(6), 1]];
      else {
        // 手臂後面兩片（4、5）與小指那片（3）：共用邊的兩側慢慢混過去，不會在背上折出一塊硬板。
        // 從臀往手臂畫一條線穿過這一點：q = 落在手臂的哪裡（0 腕、1 肘、2 翼根）、f = 離臀多遠（1 = 在手臂上）。摺線放得很圓：膜貼著骨頭靠下面的 ARM，不靠折線
        var hit = function (a, b) { var ax = a[0] - g.H[0], az = a[2] - g.H[2], bx = b[0] - a[0], bz = b[2] - a[2], px = p[0] - g.H[0], pz = p[2] - g.H[2], de = px * bz - pz * bx || 1e-9; return [(ax * pz - az * px) / de, (px * px + pz * pz) / Math.max(1e-9, ((ax * bz - az * bx) / de) * (px * px + pz * pz))]; };
        var h4 = hit(g.W, g.E), h5 = hit(g.E, g.R0), q = h4[0] <= 1 ? Math.max(0, h4[0]) : 1 + Math.min(1, Math.max(0, h5[0])), f5 = c01(h4[0] <= 1 ? h4[1] : h5[1]), dl5 = 0.6 + 0.38 * Math.sqrt(1 - f5);
        var w5 = sm(1 - dl5, 1 + dl5, q), w3 = 0.5 * (1 - sm(0, 1.3, q));
        out.bones = [[pb(3), w3], [pb(4), (1 - w3) * (1 - w5)], [pb(5), (1 - w3) * w5]].filter(function (q) { return q[1] > 1e-5; });
      }
      // 手臂附近的膜是長在手臂上的皮：移到手臂的軸心、跟著手臂的骨頭轉，離開手臂才慢慢交給膜骨。不這樣做，翅膀一扭膜就會從前臂中間穿過去
      if (i >= 3) {
        var nf = armNear(p, g.E, g.W, BOWF, s), nh = armNear(p, g.R0, g.E, BOWH, s), da = Math.min(nf.d, nh.d);
        var aw = (1 - sm(ARM[0], ARM[1], da)) * (i === 3 ? sm(0.25, 0.8, t) : t > 1 - 1e-6 && six ? 0 : 1), hs = sm(-0.14, 0.14, nf.d - nh.d);
        p = add(add(p, nf.o, 1 - sm(ARM[0], ARM[1], nf.d)), nh.o, 1 - sm(ARM[0], ARM[1], nh.d));
        if (aw > 1e-4) out.bones = out.bones.map(function (q) { return [q[0], q[1] * (1 - aw)]; }).concat([['we' + k, aw * (1 - hs)], ['wg' + k, aw * hs]]).filter(function (q) { return q[1] > 1e-5; });
        if (out.bones.length > 4) { out.bones.sort(function (x, y) { return y[1] - x[1]; }); out.bones.length = 4; var sum = out.bones.reduce(function (x, q) { return x + q[1]; }, 0); out.bones.forEach(function (q) { q[1] /= sum; }); }
        dmin = Math.min(dmin, da);
      }
      // 膜在骨頭之間鬆弛下垂（翼面法線的下方）
      var sag = 0.17 * sm(0, 1.0, dmin) * (six ? sm(0, 0.4, dLead) : 1);
      out.p = [p[0], p[1] - sag, p[2]];
      // 頂點色在翅膀上不是顏色，是給 wingSkin 用的距離（公尺，最多 1）：r = 離後緣、g = 離上緣；b = 1 是手臂前面那片厚肉
      out.color = [i < 4 ? Math.min(1, 0.965 * (1 - v) * len(sub(g.W, e))) : 1, dLead, six ? 1 : 0];
      out.mat = i < 4 && v > 0.88 ? 'membEdge' : 'memb';
      out.ao = 0.55 + 0.45 * sm(0, 0.9, dBody);
    });
  }
  /* 指骨：沿著指骨的細長圓管（單面，法線朝外），中段與後段各有一個指節的隆起；弧度由 wf、wt 兩根骨頭混出來 */
  function fingerTube(M, s, g, i) {
    var k = s < 0 ? 'L' : 'R', a = g.W, b = g.T[i], L = len(sub(b, a));
    var T = norm(sub(b, a)), Nn = norm(cross([0, 1, 0], T)), Bn = cross(T, Nn);
    var r0 = [0.108, 0.099, 0.09, 0.083][i], fb = 'wf' + (i + 1) + k, tb = 'wt' + (i + 1) + k;
    M.sheet(8, 16, function (u, v, out) {
      var ang = u * TAU, along = 0.1 + v * (L - 0.1);
      var rr = r0 * (1 - 0.64 * v) * (1 + 0.24 * Math.exp(-Math.pow((v - 0.5) / 0.045, 2)) + 0.16 * Math.exp(-Math.pow((v - 0.75) / 0.04, 2)));
      if (v > 0.86) rr = Math.max(0.006, rr * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.86) / 0.14, 2))));   // 尖端不收成一點（法線才不會是 0）
      var c = Math.cos(ang) * rr, sn = Math.sin(ang) * rr, la = LAM(along / L), we = v < 0.1 ? 0.5 - 5 * v : 0;
      out.p = [a[0] + T[0] * along + Nn[0] * c + Bn[0] * sn, a[1] + T[1] * along + Nn[1] * c + Bn[1] * sn, a[2] + T[2] * along + Nn[2] * c + Bn[2] * sn];
      out.mat = 'finger'; out.color = [1, 1, 0];
      out.bones = [[fb, (1 - la) * (1 - we)], [tb, la * (1 - we)], ['we' + k, we]].filter(function (q) { return q[1] > 1e-5; });
      out.ao = 0.9;
    }, { oneSided: true });
  }
  /* 上緣的肌腱：靠肩膀是一束肌肉，往手腕收成粗腱，外面包著跟手臂一樣的厚皮 */
  function leadCord(M, s, g) {
    var k = s < 0 ? 'L' : 'R', LE = leadOf(g), at = function (x) { return add(add(g.R0, mul(LE.d, LE.L * x)), mul(LE.n, LEAD(x))); };
    M.sheet(8, 12, function (u, v, out) {
      var ang = u * TAU, x = 0.03 + 0.95 * v, c = at(x), T = norm(sub(at(Math.min(1, x + 0.02)), at(Math.max(0, x - 0.02)))), Nn = norm(cross([0, 1, 0], T)), Bn = cross(T, Nn);
      var r = 0.072 + 0.1 * Math.pow(1 - x, 2.4) + 0.03 * Math.pow(x, 5);
      out.p = add(add(c, mul(Nn, 1.12 * r * Math.cos(ang))), mul(Bn, 0.9 * r * Math.sin(ang)));
      out.mat = 'cord'; out.color = [1, 1, 0]; out.ao = 0.9;
      var a = 0.5 * (1 - sm(0, 0.16, v)), b = 0.5 * sm(0.86, 1, v);
      out.bones = [['mf' + k, 1 - a - b], ['wg' + k, a], ['we' + k, b]].filter(function (q) { return q[1] > 1e-5; });
    }, { oneSided: true });
  }
  /* 所有薄片合併成一個網格（一次繪製） */
  function mergeSheets(M) {
    var list = M.sheets || [];
    var geo = merge(list.map(function (sh) { return sh.geometry; }));
    list.forEach(function (sh) { sh.geometry.dispose(); });
    M.sheets = [{ geometry: geo, material: null }];
  }
})();
