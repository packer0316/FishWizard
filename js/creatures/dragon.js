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
 *   地面：m.ph 步態（四拍慢走，前腳落地在 ph = π/2 + nπ）、m.moveK、m.act / m.actT（前腳撐地、張翼噴火）、m.kick、m.dieK、m.data.fireAim。
 *   飛行（表演用）：m.data.fly 有值時不看步態與 act，改用下面的欄位（都是 0..1 的連續混合，可以同時有值）：
 *     air    0 = 站在地上、1 = 在空中（腿收起、翅膀張開）          ph / amp  拍翅相位（cos(ph) = 翼尖高度，0..π 是下拍）／幅度（0 = 滑翔）
 *     hover  0 = 往前飛的流線姿勢、1 = 懸停（翅膀前後划、腿與尾巴垂下）   fold  俯衝收翼          flare  降落前張翼煞車、腿往下伸
 *     slam   0.5 = 前腿與胸口往下砸、雙翼往上後甩；1 = 落地後四肢深蹲、頭壓低、雙翼往外拍在地上（腳在 y = 0）
 *     perch  蹲在平台上（平台頂面 = 模型的 y = 0）：後腿深蹲、爪尖抓著石面，前爪扣住前緣（hold）、雙翼張開、翼面朝前（吸氣時往上撐、噴火時往前壓）、尾巴從後面垂下去
 *     inhale 吸氣（頭頸後收、胸腔鼓起、餘燼變亮）   fire 噴火（頸往目標伸、嘴大張、頭微顫）   roar 咆哮   jaw 額外張嘴
 *     aim / aimK  嘴要對準的世界座標點／對準的程度。整條脖子一起彎（各節繞同一根軸、不扭轉），頭保持水平。
 *     hold   （可省略）perch 時四隻腳的位置 [左前, 右前, 左後, 右後]，各是 [x, y, z, 朝外的方向]（模型座標、大小 1）：前爪的指關節卡在那一點的邊緣上
 *     clench 0..1 前爪再握緊一點（落地、跺腳的瞬間）；噴火、咆哮時本來就會握緊
 *     crouch 起跳前壓低蓄力      gy  剛離地時腳底離地多高（模型大小 1）：腿照高度蹬直、離地後才收   thud 重重落地的力道（給一次就好，這裡讀完歸零）
 *     look / lookK  要看的世界座標點／程度：頭先轉、脖子後到、看定了就鎖住（跟 aim 不同，aim 是把嘴精準對準）
 *     蹲在平台上才有的：rise 前半身撐起來   low 壓低往前探   lean 重心移到哪一側（-1..1）   pride 昂首   stomp 舉起裡側的前爪（歸零 = 砸下去）
 *   上面的欄位只是「目標」。真正的動作由「生命感」那一段帶過去：脖子七節與尾巴八節各有重量與彈性、視線會跳著看、呼吸與重心會變、
 *   換狀態的那一幀不會整隻換姿勢（carry）。所以改姿勢表時要看動起來的樣子，不要只看單張。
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
    var total = CLS[CLS.length - 1], s0 = CRINET[0].spine, ci = 1;            // 頸甲那一段：一片甲一根，從中央那道日芒的尖端後面長出來
    while (s0 < total - 0.7) {
      var c = clAt(s0), h, gap, kk;
      if (s0 < CLS[I_NB]) { kk = s0 / CLS[I_NB]; h = 0.17 + 0.2 * kk; gap = 0.26 + 0.05 * kk; }
      else if (s0 < CLS[I_T1]) { kk = (s0 - CLS[I_NB]) / (CLS[I_T1] - CLS[I_NB]); h = 0.52 - 0.14 * kk; gap = 0.36; }
      else { kk = (s0 - CLS[I_T1]) / (total - CLS[I_T1]); h = 0.38 * (1 - kk) + 0.07; gap = 0.33 - 0.15 * kk; }
      var up = [0, -c.tz, c.ty];
      var base = surf(M, [0, c.y, c.z], up, c.r * 1.9 + 0.4);
      var dir = norm([0, up[1] * 0.74 + c.ty * 0.68, up[2] * 0.74 + c.tz * 0.68]);
      spike(X, sub(base, mul(dir, 0.07)), add(base, dir, h), Math.max(0.04, 0.3 * h), { bone: c.bone, col: hornCol(base, h), nu: 6, nv: 3, flat: 0.42, ref: [1, 0, 0], bend: [0, c.ty * h * 0.25 - up[1] * h * 0.1, c.tz * h * 0.25 - up[2] * h * 0.1] });
      s0 = ci < CRINET.length ? CRINET[ci++].spine : ci++ === CRINET.length ? 3.36 : s0 + gap;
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

  /* ====================================================================
   * 日蝕君王的飾品：黑色的身體是被遮住的太陽，金飾是日冕。只有一種圖案：黑曜石圓盤＋一圈血橙亮環＋長短交錯的放射金芒；只用金、黑曜石、亮環三種材質。
   *   日冕王冠（頭）、日芒頸甲（脖子背側，一節一片）、日芒頸圈＋日蝕胸章＋小垂片（脖根）、腕甲與踝環（四肢）、尾冕（尾刃根部）、翼爪金套。
   * 貼著身體的抄附近皮膚的骨骼權重（Fit.skin），身體怎麼彎就怎麼彎；硬的（王冠、腕甲、尾冕）只綁一根骨頭。會晃的只有胸章與八片垂片：一件一根骨頭，擺動在 regaliaPose。
   * 併在身體同一個網格的最後面，不多一次繪製。頂點資料 aS = [-(10 + 種類), u, v, 離邊緣幾公尺]：種類 0 金、1 日蝕圓盤（u, v = 盤面座標，1 = 盤緣）、1.4 王冠後面那片大的（霧面：太滑會映出一整片白光，就不黑了）；著色器的寫法在 REGALIA_GLSL。
   * 頸甲蓋住的那一段，背棘改成從每片甲的中央尖端後面長出來（CRINET 的 spine）。 */
  var RGOLD = [0.33, 0.78, 0, 0], ROBS = [0.34, 0, 0, 0], RCRN = [0.46, 0, 0, 0], RGC = SG.lin(0xb98a3c), ROC = SG.lin(0x0b0908);
  function rot2(u, v, a) { var c = Math.cos(a), s = Math.sin(a); return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; }
  function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function Forge(BI) { this.BI = BI; this.p = []; this.n = []; this.b = []; this.s = []; this.k = []; this.a = []; this.i = []; this.w = {}; }
  /* 頂點 v = { p 位置, b 骨頭 [[名稱或編號, 權重]…], s: [u, v, 離邊緣], ao } */
  Forge.prototype.vert = function (v, n, kind) { this.p.push(v.p); this.n.push(n); this.b.push(v.b); this.s.push(v.s || [0, 0, 0.05]); this.k.push(kind || 0); this.a.push(v.ao === undefined ? 1 : v.ao); return this.p.length - 1; };
  /* 平的一面（切面分明）：q = 三或四個頂點照順序繞；out = 朝外的大概方向 */
  Forge.prototype.face = function (q, out, kind) {
    var n = norm(cross(sub(q[1].p, q[0].p), sub(q[q.length - 1].p, q[0].p))), f = dot3(n, out) < 0, T = this, id;
    if (f) { n = mul(n, -1); q = q.slice().reverse(); }
    id = q.map(function (v) { return T.vert(v, n, kind); });
    this.i.push(id[0], id[1], id[2]); if (q.length > 3) this.i.push(id[0], id[2], id[3]);
  };
  /* 一圈（或一段弧）的帶子：rows[j](k) → 頂點，k = 0..n；每一列之間是分明的折線、沿著圈是平滑的。out(p) = 朝外 */
  Forge.prototype.band = function (n, rows, out, kind) {
    for (var j = 0; j < rows.length - 1; j++) {
      var A = [], B = [], N = [], k, q, id = [];
      for (k = 0; k <= n; k++) { A.push(rows[j](k)); B.push(rows[j + 1](k)); }
      var closed = len(sub(A[0].p, A[n].p)) < 1e-4;
      for (k = 0; k <= n; k++) { var a = k ? k - 1 : closed ? n - 1 : 0, b = k < n ? k + 1 : closed ? 1 : n; q = norm(cross(sub(add(A[b].p, B[b].p), add(A[a].p, B[a].p)), sub(B[k].p, A[k].p))); if (dot3(q, out(A[k].p, k, j)) < 0) q = mul(q, -1); N.push(q); }
      for (k = 0; k <= n; k++) id.push([this.vert(A[k], N[k], kind), this.vert(B[k], N[k], kind)]);
      for (k = 0; k < n; k++) {
        var c = norm(cross(sub(A[k + 1].p, A[k].p), sub(B[k].p, A[k].p))); if (len(sub(A[k + 1].p, A[k].p)) < 0.004) c = norm(cross(sub(B[k + 1].p, B[k].p), sub(B[k].p, A[k].p)));
        var sa = len(sub(A[k + 1].p, A[k].p)) > 0.004, sb = len(sub(B[k + 1].p, B[k].p)) > 0.004, w = dot3(c, N[k]) >= 0;          // 收成一點的那一頭少一個三角形
        if (sa) this.i.push(id[k][0], id[k + (w ? 1 : 0)][w ? 0 : 1], id[k + (w ? 0 : 1)][w ? 1 : 0]);
        if (sb) this.i.push(id[k][1], id[k + 1][w ? 0 : 1], id[k + 1][w ? 1 : 0]);
      }
    }
  };
  /* 日芒（實心的稜形）：o 根部中心、d 方向、N 正面朝哪、L 長、w 半寬、t 半厚。中間有一條脊、兩側是薄刃，兩段收成尖；bend = 尖端額外彎出去多少（向量）、mid = 中段多寬（0 = 不分段，直接收尖）、front = 只要正面（貼著身體的）、tip = 尖端自己的骨骼權重 */
  Forge.prototype.ray = function (o, d, N, L, w, t, bones, q) {
    q = q || {}; var x = norm(cross(d, N)), z = cross(x, d), T = this, bend = q.bend || [0, 0, 0], S = q.mid ? [[0, 1], [0.48, q.mid]] : [[0, 1]], tip = { p: add(add(o, d, L), bend), b: q.tip || bones, s: [L, 0, 0], ao: 1 };
    var at = function (j, a) { var r = S[j][0], k = S[j][1], c = add(add(o, d, L * r), bend, r * r); return { p: a === 0 ? add(c, x, w * k) : a === 1 ? add(c, z, t * k) : a === 2 ? add(c, x, -w * k) : add(c, z, -t * k), b: bones, s: [L * r, (a === 0 ? 1 : a === 2 ? -1 : 0) * w, a % 2 ? w * k : 0], ao: j || !q.mid ? 1 : 0.7 }; };
    [[0, 1], [1, 2], [2, 3], [3, 0]].forEach(function (e, i) {
      if (i > 1 && q.front) return;
      var out = add(mul(x, i === 0 || i === 3 ? 1 : -1), z, i < 2 ? 2 : -2), j = 0;
      for (; j < S.length - 1; j++) T.face([at(j, e[0]), at(j, e[1]), at(j + 1, e[1]), at(j + 1, e[0])], out);
      T.face([at(j, e[0]), at(j, e[1]), tip], out);
    });
  };
  /* 日蝕圓盤：c 中心、N 朝外、U 盤面的上；R 黑盤的半徑、f 金框寬、h 盤面鼓多高、n 幾邊；back = 背面封起來；deep = 金框外緣往後包多深 */
  Forge.prototype.eclipse = function (c, N, U, R, f, h, n, bones, o) {
    o = o || {}; var X = norm(cross(U, N)), T = this, at = function (r, z, k) { return add(add(c, rot2(U, X, TAU * k / n), r), N, z); }, out = function () { return N; };
    var ob = function (r, z) { return function (k) { var a = TAU * k / n; return { p: at(R * r, z, k), b: bones, s: [Math.sin(a) * r, Math.cos(a) * r, 0.1], ao: 1 }; }; };
    this.band(n, o.flat ? [ob(0, h), ob(1, 0)] : [ob(0, h), ob(0.55, h * 0.78), ob(1, 0)], out, 1);
    if (!o.flat) this.soften();
    var gd = function (r, z, d, ao) { return function (k) { return { p: at(r, z, k), b: bones, s: [TAU * k / n * R, r - R, d], ao: ao }; }; }, G = [gd(R * 0.985, -0.004, 0.02, 0.5), gd(R + f * (o.wide ? 0.2 : 0.4), f * (o.wide ? 0.34 : 0.45), 0, 1)];
    if (o.wide) G.push(gd(R + f * 0.72, f * 0.30, 0.022, 1));
    G.push(gd(R + f, o.wide ? -f * 0.1 : -(o.deep || 0), 0, o.wide ? 1 : 0.6)); if (o.wide) G.push(function (k) { var v = gd(R + f * 0.98, 0, 0.03, 0.55)(k); v.p = add(v.p, N, -o.deep(TAU * k / n)); return v; });
    this.band(n, G, function (p, k, j) { var d = rot2(U, X, TAU * k / n); return j ? add(d, N, j === 1 && o.wide ? 3 : 0.3) : add(N, d, -0.6); });
  };
  /* 剛做好的盤面：兩圈之間的折線抹平，看起來是一整顆磨圓的黑曜石 */
  Forge.prototype.soften = function () { var m = {}, i, k; for (i = 0; i < this.p.length; i++) if (this.k[i] === 1) { k = this.p[i].map(function (v) { return Math.round(v * 1e4); }).join(); (m[k] = m[k] || []).push(i); } for (k in m) { var n = [0, 0, 0], T = this; m[k].forEach(function (j) { n = add(n, T.n[j]); }); n = norm(n); m[k].forEach(function (j) { T.n[j] = n; }); } };
  Forge.prototype.geometry = function () {
    var n = this.p.length, G = new THREE.BufferGeometry(), F = function (k) { return new Float32Array(n * k); }, P = F(3), N = F(3), C = F(3), A = F(4), D = F(4), W = F(4), I = new Uint16Array(n * 4), S = this.S = F(4), T = this, i;
    for (i = 0; i < n; i++) {
      var ob = this.k[i] >= 1, b = this.b[i], s = b.reduce(function (a, q) { return a + q[1]; }, 0);
      P.set(this.p[i], i * 3); N.set(this.n[i], i * 3); C.set(ob ? ROC : RGC, i * 3); A.set(ob ? this.k[i] > 1 ? RCRN : ROBS : RGOLD, i * 4); D[i * 4 + 3] = this.a[i];
      b.forEach(function (q, j) { I[i * 4 + j] = typeof q[0] === 'number' ? q[0] : T.BI[q[0]]; W[i * 4 + j] = q[1] / s; });
      S[i * 4] = -10 - this.k[i]; S.set(this.s[i], i * 4 + 1);
    }
    [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aM', A, 4], ['aD', D, 4], ['skinIndex', I, 4], ['skinWeight', W, 4]].forEach(function (q) { G.setAttribute(q[0], new THREE.BufferAttribute(q[1], q[2])); });
    G.setIndex(new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    return G;
  };
  /* 量身：K = 雕塑模型。只看附近的部件與頂點（at 換地方），載入才不會變慢 */
  function Fit(K) {
    var g = K.geometry.attributes, pos = g.position.array, si = g.skinIndex.array, sw = g.skinWeight.array, near = [], cand = [];
    this.at = function (c, r) { K.near(c[0], c[1], c[2], r, cand); near.length = 0; for (var i = 0; i < pos.length; i += 3) { var x = pos[i] - c[0], y = pos[i + 1] - c[1], z = pos[i + 2] - c[2]; if (x * x + y * y + z * z < r * r) near.push(i / 3); } return this; };
    var dist = this.dist = function (x, y, z) { K.cand = cand; var d = K.dist(x, y, z); K.cand = null; return d; };
    this.surf = function (c, d, o, max) { var lo = 0, hi = max || 1.1, m, i; for (i = 0; i < 15; i++) { m = (lo + hi) / 2; if (dist(c[0] + d[0] * m, c[1] + d[1] * m, c[2] + d[2] * m) < 0) lo = m; else hi = m; } return add(c, d, lo + (o || 0)); };
    this.nrm = function (p) { var e = 0.02; return norm([dist(p[0] + e, p[1], p[2]) - dist(p[0] - e, p[1], p[2]), dist(p[0], p[1] + e, p[2]) - dist(p[0], p[1] - e, p[2]), dist(p[0], p[1], p[2] + e) - dist(p[0], p[1], p[2] - e)]); };
    this.lift = function (p, h) { var i, d; for (i = 0; i < 3; i++) { d = dist(p[0], p[1], p[2]) - h; p = add(p, this.nrm(p), -d); } return p; };       // 拉到離表面剛好 h 的地方
    this.skin = function (p) {
      var bi = [0, 0, 0], bd = [1e9, 1e9, 1e9], q, d, w = {}, i, j;
      for (j = 0; j < near.length; j++) { i = near[j]; var x = pos[i * 3] - p[0], y = pos[i * 3 + 1] - p[1], z = pos[i * 3 + 2] - p[2]; d = x * x + y * y + z * z; if (d < bd[2]) { q = d < bd[0] ? 0 : d < bd[1] ? 1 : 2; bd.splice(q, 0, d); bi.splice(q, 0, i); bd.length = bi.length = 3; } }
      for (q = 0; q < 3; q++) { d = 1 / (bd[q] + 1e-4); for (i = 0; i < 4; i++) if (sw[bi[q] * 4 + i] > 0) w[si[bi[q] * 4 + i]] = (w[si[bi[q] * 4 + i]] || 0) + sw[bi[q] * 4 + i] * d; }
      var l = Object.keys(w).map(function (b) { return [+b, w[b]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4), s = l.reduce(function (a, b) { return a + b[1]; }, 0); return l.map(function (b) { return [b[0], b[1] / s]; });
    };
  }
  /* 頸甲：一片片馬鞍形的甲片，前片壓後片，往頭的方向漸小。s = 前緣離頭多遠（中心線的弧長）、L = 多長；背棘 spine 從每片的脊上長出來 */
  var CRINET = [], CRA = 1.24;
  (function () { for (var i = 0, s = 0.46, L; i < 6; i++) { L = 0.335 + 0.032 * i; CRINET.push({ s: s, L: L, spine: s + L * 0.60 }); s += L; } })();
  var GORGET = { c: [0, 2.86, 1.80], U: [0, 0.93, -0.367], T: [0, 0.367, 0.93] };
  var HANG = [];                                       // 會晃的：{ n 骨頭, p 掛點, d 垂下的方向, o 朝外, x 左右, L 到重心多長, w 掛點的骨骼權重, q 底下的皮膚點 [位置, 權重, 靜止時跟掛點的夾角] }
  function regalia(M, H, F) {
    var fb = new Fit(M), fh = new Fit(H), ff = new Fit(F), HB = [['head', 1]], X1 = [1, 0, 0], i, s, G;
    HANG.length = 0;
    var hang = function (name, p, d, o, L, skins) {
      M.bone(name, 'neck1', p); HANG.push({ n: name, p: p, d: d, o: o, x: norm(cross(d, o)), L: L, w: fb.skin(p).map(function (q) { return [M.bones[q[0]].name, q[1]]; }), q: skins.map(function (e) { var r = sub(e, p); return [e, fb.skin(e).map(function (q) { return [M.bones[q[0]].name, q[1]]; }), Math.atan2(dot3(r, o), dot3(r, d))]; }) });
    };
    // ---- 掛點（骨頭先加好，後面才查得到編號） ----
    var gp = function (a, off, h) { var c = add(GORGET.c, GORGET.T, off), d = rot2(GORGET.U, X1, a); return fb.surf(c, d, h || 0); };
    fb.at([0, 2.7, 1.8], 1.25);
    var mdP = gp(PI, -0.02, 0.055), mdN, mdD;
    (function () { var a = fb.surf([0, 2.7, 1.62], [0, -1, 0]), b = fb.surf([0, 2.75, 1.95], [0, -1, 0]); mdD = norm(sub(a, b)); mdN = norm([0, -mdD[2], mdD[1]]); if (mdN[2] < 0) mdN = mul(mdN, -1); a = rot2(mdD, mdN, 0.24); mdN = rot2(mdN, mdD, -0.24); mdD = a; })();          // 胸口朝下斜：胸章的下緣墊高一點，才會面向前方
    var under = [[0, 0.25], [0, 0.45], [0, 0.65], [0, 0.88], [-0.22, 0.4], [0.22, 0.4], [-0.2, 0.7], [0.2, 0.7]].map(function (q) { var z = mdP[2] + mdD[2] * q[1]; return fb.surf([q[0], 2.75, z], [0, -1, 0], 0); });
    hang('eclipse', mdP, mdD, mdN, 0.44, under);
    var PEND = [];
    [1, -1].forEach(function (s) { [0.44, 0.74, 1.04].forEach(function (a, i) {
      var an = PI - s * a, p = gp(an, -0.085, 0.022), q = gp(an, -0.40, 0.022), d = norm(sub(q, p)), n = fb.nrm(p), o = norm(sub(n, mul(d, dot3(n, d)))), k = (s < 0 ? 'L' : 'R') + i;
      hang('pend' + k, p, d, o, 0.16, [gp(an, -0.24, 0), gp(an, -0.36, 0), gp(an, -0.46, 0)]); PEND.push({ n: 'pend' + k, p: p, d: d, o: o, L: 0.40 - 0.03 * i });
    }); });
    G = new Forge(M.boneIdx);

    // ==================== 頭：日冕王冠 ====================
    var CO = hp(0, 0.17, 0.0), lean = 0.52, CU = sub(hp(0, Math.cos(lean), -Math.sin(lean)), HN), CN = sub(hp(0, Math.sin(lean), Math.cos(lean)), HN), RC = 0.40, A0 = 1.86;
    var arc = function (a, r, z) { return add(add(CO, rot2(CU, X1, a), r), CN, z || 0); }, NC = 10, ca = function (k) { return lerp(-A0, A0, k / NC); };
    // 頭後面的半輪黑日：前後兩片
    [1, -1].forEach(function (f) { G.band(NC, [function (k) { return { p: arc(ca(k), 0.004, 0.02 * f), b: HB, s: [0, 0, 0.1] }; }, function (k) { var a = ca(k); return { p: arc(a, RC - 0.03, 0.012 * f), b: HB, s: [Math.sin(a), Math.cos(a), 0.1] }; }], function () { return mul(CN, f); }, 1.4); });
    // 金框：半圈，截面是三角稜
    var rim = function (r, z, d, ao) { return function (k) { return { p: arc(ca(k), r, z), b: HB, s: [ca(k) * RC, r - RC, d], ao: ao }; }; };
    G.band(NC, [rim(RC - 0.045, 0.006, 0, 0.6), rim(RC, 0.045, 0.045, 1), rim(RC + 0.045, 0, 0, 1), rim(RC - 0.02, -0.04, 0.02, 0.8)], function (p, k, j) { return add(rot2(CU, X1, ca(k)), CN, [3, 1, -1, -3][j]); });
    // 日芒：[圈上的角度, 長, 半寬]，左右對稱；一律從金框往外、往後仰成一個錐面，尖端再往後彎。角穿過圈的那一段空著，角自己就是日冕的一道。最長的一根不超過大角的尖端
    var cone = 0.32, out = function (a) { return norm(add(rot2(CU, X1, a), CN, -Math.tan(cone))); };
    [[0, 0.52, 0.082], [0.17, 0.30, 0.046], [0.35, 0.46, 0.070], [1.12, 0.48, 0.068], [1.38, 0.28, 0.044], [1.64, 0.38, 0.054]].forEach(function (q) {
      (q[0] ? [1, -1] : [1]).forEach(function (s) { var d = out(s * q[0]); G.ray(arc(s * q[0], RC), d, add(CN, rot2(CU, X1, s * q[0]), Math.tan(cone)), q[1], q[2], q[2] * 0.62, HB, { mid: q[1] > 0.45 ? 0.62 : 0, bend: mul(CN, -0.16 * q[1]) }); });
    });
    // 細環：把日芒串起來
    var hoop = function (r, z, d, ao) { return function (k) { var a = lerp(-A0, A0, k / 9), p = add(arc(a, RC), out(a), 0.165 + r); return { p: add(p, CN, z), b: HB, s: [a * 0.6, r, d], ao: ao }; }; };
    G.band(9, [hoop(-0.034, -0.012, 0, 0.9), hoop(0, 0.038, 0.03, 1), hoop(0.034, -0.012, 0, 1), hoop(-0.034, -0.012, 0, 0.8)], function (p, k, j) { return add(mul(rot2(CU, X1, lerp(-A0, A0, k / 9)), [-1, 1, 0][j]), CN, j === 2 ? -1 : 0.6); });
    // 額頭的小日蝕，兩條貼著顱骨的金帶接到角根
    fh.at(hp(0, 0.2, 0.3), 0.75);
    var fc = fh.surf(hp(0, 0, 0.43), sub(hp(0, 1, 0), HN), 0.012), fn = fh.nrm(fc), fu = norm(sub(sub(hp(0, 0, -1), HN), mul(fn, dot3(sub(hp(0, 0, -1), HN), fn))));
    G.eclipse(add(fc, fn, 0.012), fn, fu, 0.066, 0.026, 0.022, 8, HB, { flat: true, deep: 0.05 });
    [[PI, 0.17, 0.026], [PI - 0.62, 0.10, 0.02], [PI + 0.62, 0.10, 0.02]].forEach(function (q) { var d = rot2(fu, norm(cross(fu, fn)), q[0]), o = add(fc, d, 0.085), e = fh.lift(add(o, d, q[1]), 0.008); G.ray(add(o, fn, 0.006), norm(sub(e, o)), fn, len(sub(e, o)), q[2], 0.02, HB, { front: true }); });
    [1, -1].forEach(function (s) {
      var pts = [[0.055, 0.40], [0.10, 0.33], [0.135, 0.25]].map(function (q) { return fh.lift(fh.surf(hp(s * q[0], 0.05, q[1]), sub(hp(0, 1, 0), HN)), 0.0); }), nm = pts.map(function (p) { return fh.nrm(p); }), sd = pts.map(function (p, i) { return norm(cross(sub(pts[Math.min(2, i + 1)], pts[Math.max(0, i - 1)]), nm[i])); });
      var rw = function (x, h, d) { return function (k) { return { p: add(add(pts[k], sd[k], x), nm[k], h), b: HB, s: [k * 0.1, x, d] }; }; };
      G.band(2, [rw(-0.036, -0.012, 0), rw(0, 0.026, 0.036), rw(0.036, -0.012, 0)], function (p, k) { return nm[k]; });
      // 角環：根部一道長的（套住金框與角的交會處）、中段一道短的
      var hz = [[0.17, 0.24, 0.1, 0.11], [0.27, 0.39, -0.28, 0.094], [0.38, 0.51, -0.7, 0.073], [0.47, 0.58, -1.1, 0.05]], horn = function (t) { var i = Math.min(2, Math.floor(t)), a = hz[i], b = hz[i + 1], f = t - i; return hc(s * lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f), lerp(a[3], b[3], f)); };
      [[0.30, 0.98, 0.020, 6], [1.84, 2.12, 0.018, 5]].forEach(function (q) {
        var ax = norm(sub(horn(q[1]), horn(q[0]))), u = norm(cross(ax, X1)), v = cross(ax, u), n = q[3], w = q[1] - q[0];
        var row = function (t, h, d, ao) { return function (k) { var c = horn(q[0] + w * t), a = TAU * k / n; return { p: add(c, rot2(u, v, a), c[3] + h), b: HB, s: [a * 0.1, t * w * 0.4, d], ao: ao }; }; };
        G.band(n, w > 0.5 ? [row(0, 0, 0, 0.5), row(0.10, q[2] * 1.4, 0.02, 1), row(0.86, q[2] * 0.9, 0.02, 1), row(1, 0, 0, 0.6)] : [row(0, 0, 0, 0.6), row(0.5, q[2] * 1.6, 0.03, 1), row(1, 0, 0, 0.6)], function (p, k) { return rot2(u, v, TAU * k / n); });
      });
    });

    // ==================== 脖子背側：日芒頸甲 ====================
    // 每一片是硬的一整塊（同一組骨頭權重，不跟著肉一起皺），離皮膚五公分以上；後緣翹高、有立面，壓在下一片上面；兩側的下緣也有立面。脖子彎的時候是甲片跟甲片之間開合
    var CU = [-1, -0.80, -0.44, 0, 0.44, 0.80, 1];
    CRINET.forEach(function (q, qi) {
      var c = clAt(q.s + q.L / 2), n = 6, over = 0.10, sk = {}, B; fb.at([0, c.y, c.z], c.r + 0.6);
      var at = function (a, ds, h) { var e = clAt(q.s + ds); return fb.surf([0, e.y, e.z], rot2([0, -e.tz, e.ty], X1, a), h, 0.95); };
      [[0, 0.3], [0, 0.7], [-0.8, 0.5], [0.8, 0.5]].forEach(function (o) { fb.skin(at(o[0], q.L * o[1], 0)).forEach(function (w) { sk[w[0]] = (sk[w[0]] || 0) + w[1]; }); });
      B = Object.keys(sk).map(function (w) { return [+w, sk[w]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4);
      // t = 前後的比例；兩側的角磨圓
      var P = function (t, u, h, d, ao) { var rd = 1 - Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6))), ds = (q.L + over) * lerp(0.30 * rd, 1 - 0.24 * rd, t); return { p: at(CRA * u, ds, h), b: B, s: [u, t, d], ao: ao }; };
      var row = function (t, h, d, ao, ridge, low) { return function (k) { var u = CU[k], e = Math.abs(u) > 0.99; return P(t, u, h + (e && !low ? 0.008 : 0) - (low || 0) * sm(0.35, 1, Math.abs(u)) + (ridge || 0) * Math.max(0, 1 - Math.abs(u) * 3.2), e ? 0 : d, ao); }; };
      G.band(n, (qi ? [row(0, 0.030, 0.03, 0.8)] : [row(0, 0.016, 0.03, 0.10), row(0.13, 0.058, 0.03, 0.45, 0.012)]).concat([row(0.90, 0.096, 0, 1, 0.034), row(1, 0.088, 0.02, 0.85, 0.028), row(1.0, 0.012, 0.05, 0.16, 0, 0.032)]), function (p, k, j) { return add([p[0], p[1] - c.y, p[2] - c.z], [0, c.ty, c.tz], [-0.6, 0, 0.4, 5][j + (qi ? 1 : 0)]); }, 0.1);
      [-1, 1].forEach(function (s) {                                       // 兩側下緣的立面
        var e = (qi ? [[0, 0.038]] : [[0, 0.016], [0.13, 0.066]]).concat([[0.90, 0.104], [1, 0.096]]).map(function (v) { return [P(v[0], s, v[1], 0, 0.8), P(v[0], s * 1.0, -0.02, 0.05, 0.14)]; }), o = rot2([0, -c.tz, c.ty], X1, s * (CRA + 1.2));
        G.band(e.length - 1, [function (k) { return e[k][0]; }, function (k) { return e[k][1]; }], function () { return o; });
      });
    });

    // ==================== 脖根：日芒頸圈、肩上的日蝕扣、胸章、垂片 ====================
    fb.at([0, 2.7, 1.7], 1.3);
    var NG = 14, gv = function (off, h, d, ao) { return function (k) { var a = TAU * k / NG, p = gp(a, off, h); return { p: p, b: fb.skin(p), s: [a * 0.5, off, d], ao: ao }; }; };
    G.band(NG, [gv(0.100, -0.030, 0.05, 0.14), gv(0.095, 0.060, 0, 0.95), gv(0.058, 0.090, 0.035, 1), gv(-0.053, 0.088, 0.035, 1), gv(-0.095, 0.058, 0, 0.95), gv(-0.100, -0.030, 0.05, 0.14)], function (p, k, j) { return add(sub(p, GORGET.c), GORGET.T, [9, 0, 0, 0, -9][j]); }, 0.3);
    // 背側：貼著肩背往後放射的長日芒
    [[0.30, 0.46, 0.085], [0.66, 0.30, 0.07], [1.02, 0.44, 0.085]].forEach(function (q) { [1, -1].forEach(function (s) {
      var pv = function (a, off, h, d, ao) { var p = gp(s * a, off, h); return { p: p, b: fb.skin(p), s: [a * 0.5, off, d], ao: ao }; }, w = q[2] / 0.5, o = function (p) { return sub(p, GORGET.c); };
      var a = pv(q[0] - w, -0.06, 0.052, 0, 0.7), m = pv(q[0], -0.06, 0.092, 0.08, 1), b = pv(q[0] + w, -0.06, 0.052, 0, 0.7), a2 = pv(q[0] - w * 0.55, -0.06 - q[1] * 0.5, 0.048, 0, 0.95), m2 = pv(q[0], -0.06 - q[1] * 0.5, 0.078, 0.045, 1), b2 = pv(q[0] + w * 0.55, -0.06 - q[1] * 0.5, 0.048, 0, 0.95), t = pv(q[0], -0.06 - q[1], 0.036, 0, 1);
      var dn = function (v, a, off) { return pv(a, off, -0.03, 0.05, 0.14); }, ad = dn(a, q[0] - w, -0.06), bd = dn(b, q[0] + w, -0.06), a2d = dn(a2, q[0] - w * 0.55, -0.06 - q[1] * 0.5), b2d = dn(b2, q[0] + w * 0.55, -0.06 - q[1] * 0.5), td = dn(t, q[0], -0.06 - q[1]), oa = sub(a.p, m.p), ob = sub(b.p, m.p);
      G.face([a, a2, a2d, ad], oa); G.face([a2, t, td, a2d], oa); G.face([b, b2, b2d, bd], ob); G.face([b2, t, td, b2d], ob);          // 立面
      G.face([a, m, m2, a2], o(m.p)); G.face([m, b, b2, m2], o(m.p)); G.face([a2, m2, t], o(m2.p)); G.face([m2, b2, t], o(m2.p));
    }); });
    [1, -1].forEach(function (s) {
      var a = s * 1.52, c = gp(a, -0.02, 0), n = fb.nrm(c), u = norm(sub(GORGET.U, mul(n, dot3(GORGET.U, n)))), x = norm(cross(u, n)), sk = {}, b;
      for (var m = 0; m < 7; m++) fb.skin(m ? add(c, rot2(u, x, TAU * m / 6), 0.16) : c).forEach(function (q) { sk[q[0]] = (sk[q[0]] || 0) + q[1]; });          // 圓盤是硬的：用盤底下那一塊皮膚的平均；芒尖各自跟著腳下的皮膚
      b = Object.keys(sk).map(function (q) { return [+q, sk[q]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4);
      c = add(c, n, 0.108); G.eclipse(c, n, u, 0.150, 0.052, 0.050, 10, b, { deep: 0.13, flat: true });
      for (var k = 0; k < 10; k++) { var an = TAU * (k + 0.5) / 10, d = rot2(u, x, an), L = k % 2 ? 0.14 : 0.25, o = add(add(c, d, 0.165), n, -0.008), e = add(o, d, L), g = fb.dist(e[0], e[1], e[2]); e = add(e, n, -Math.max(-0.05, Math.min(0.10, g - 0.014))); G.ray(o, norm(sub(e, o)), n, len(sub(e, o)), 0.050, 0.034, b, { front: true, tip: fb.skin(e) }); }
    });
    // 胸章：掛在頸圈正下方，全身最大的日蝕。一整塊厚的：金環的外壁往後包到胸口（兩側胸口往後彎，包得比較深），日芒的根部埋在金環裡、順著胸口往後彎
    (function () {
      var B = [['eclipse', 1]], q = HANG[0], up = mul(q.d, -1), x = norm(cross(up, q.o)), n = 12, c = add(add(q.p, q.d, 0.40), q.o, 0.02), k;
      G.eclipse(c, q.o, up, 0.225, 0.092, 0.075, 14, B, { wide: true, deep: function (a) { return 0.155 + 0.09 * Math.pow(Math.sin(a), 2) - 0.075 * Math.cos(a); } });
      for (k = 1; k < n; k++) {
        var a = TAU * k / n, d = rot2(up, x, a), sd = Math.abs(Math.sin(a)), L = k % 2 ? 0.20 : k === n / 2 ? 0.40 : 0.34, bk = 0.10 - 0.16 * Math.cos(a) + 0.62 * sd, e = norm(add(mul(d, Math.cos(bk)), q.o, -Math.sin(bk))), N = norm(add(mul(q.o, Math.cos(bk)), d, Math.sin(bk)));
        G.ray(add(add(c, d, 0.262), q.o, -0.022), e, N, L, k % 2 ? 0.058 : 0.078, 0.046, B, { mid: k % 2 ? 0 : 0.6, bend: mul(q.o, -0.05 * sd), front: k !== n / 2 });
      }
      // 吊環：上寬下窄的一塊金片，兩頭都埋進去
      var v = function (y, w, z, d) { return { p: add(add(add(q.p, q.d, y), x, w), q.o, z), b: B, s: [w, y, d] }; };
      G.face([v(-0.07, -0.10, 0.00, 0), v(-0.07, 0, 0.045, 0.06), v(0.15, 0, 0.075, 0.06), v(0.15, -0.06, 0.02, 0)], q.o); G.face([v(-0.07, 0, 0.045, 0.06), v(-0.07, 0.10, 0.00, 0), v(0.15, 0.06, 0.02, 0), v(0.15, 0, 0.075, 0.06)], q.o);
    })();
    // 垂片：長菱形，正面一條脊
    PEND.forEach(function (q) { var x = norm(cross(q.d, q.o)), B = [[q.n, 1]], v = function (y, w, z, d) { return { p: add(add(add(q.p, q.d, y), x, w), q.o, z), b: B, s: [w, y, d] }; }, a = v(-0.03, 0, 0.012, 0), b = v(q.L, 0, 0.006, 0), m = v(q.L * 0.36, 0, 0.044, 0.06), l = v(q.L * 0.36, -0.078, 0.002, 0), r = v(q.L * 0.36, 0.078, 0.002, 0); G.face([a, l, m], q.o); G.face([a, r, m], q.o); G.face([l, m, b], q.o); G.face([r, m, b], q.o); });

    // ==================== 四肢：腕甲、踝環、手背與腳背的三道日芒 ====================
    [1, -1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', Xs = function (p) { return [s * p[0], p[1], p[2]]; };
      [[fb, Xs(LF[1]), Xs(LF[2]), [0.53, 0.77], 'pa' + k, TOES[s].f, 0.02], [ff, Xs(LH[2]), Xs(LH[3]), [0.47, 0.70], 'ft' + k, TOES[s].h, 0.03]].forEach(function (q) {
        var fit = q[0], a = q[1], b = q[2], ax = norm(sub(b, a)), u = norm(cross(X1, ax)), v = X1, n = q[4][0] === 'p' ? 8 : 7; if (u[2] < 0) u = mul(u, -1);
        fit.at(lerp3(a, b, 0.65), 0.6);
        var La = len(sub(b, a)), z0 = q[3][0] * La, z1 = q[3][1] * La, sk = {}, B, R = 0, cen = function (z) { return add(a, ax, z); };
        [0.15, 0.5, 0.85].forEach(function (f) { for (var i = 0; i < 12; i++) { var c = cen(lerp(z0, z1, f)), p = fit.surf(c, rot2(u, v, TAU * i / 12), 0, 0.4); R = Math.max(R, len(sub(p, c))); if (f === 0.5) fit.skin(p).forEach(function (w) { sk[w[0]] = (sk[w[0]] || 0) + w[1]; }); } });
        B = Object.keys(sk).map(function (w) { return [+w, sk[w]]; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 4); R += 0.022;
        var row = function (z, h, d, ao) { return function (i) { var an = TAU * i / n; return { p: add(cen(z), rot2(u, v, an), (R + h) / Math.cos(PI / n * 0.5)), b: B, s: [i / n, (z - z0) / (z1 - z0), d], ao: ao }; }; }, rm = 0.036;
        G.band(n, [row(z0, -0.045, 0.05, 0.10), row(z0 + 0.008, rm, 0, 1), row(z0 + 0.052, 0, 0.03, 0.8), row(z1 - 0.052, 0, 0.03, 0.8), row(z1 - 0.008, rm, 0, 1), row(z1, -0.045, 0.05, 0.10)], function (p, i, j) { return add(rot2(u, v, TAU * i / n), ax, [-9, 0.3, 0, -0.3, 9][j]); }, 0.2);
      });
    });

    // ==================== 尾刃根部的日冕環、翼爪的金套 ====================
    (function () {
      var c = lerp3(TP[NT], TP[NT + 1], 0.42), ax = norm(sub(TP[NT], TP[NT + 1])), u = norm(cross(ax, X1)), B = [[TP[NT][4], 1]], n = 8, row = function (z, r, d, ao) { return function (k) { return { p: add(add(c, ax, z), rot2(u, X1, TAU * k / n), r), b: B, s: [k * 0.05, z, d], ao: ao }; }; };
      G.band(n, [row(0.10, 0.058, 0, 0.6), row(0, 0.118, 0.03, 1), row(-0.09, 0.05, 0, 0.6)], function (p, k) { return rot2(u, X1, TAU * k / n); });
      for (var k = 0; k < n; k++) { var a = TAU * (k + 0.5) / n, d = norm(add(rot2(u, X1, a), ax, -0.42)), t = norm(add(ax, rot2(u, X1, a), 0.42)); G.ray(add(c, rot2(u, X1, a), 0.085), d, t, k % 2 ? 0.22 : 0.36, 0.046, 0.026, B); }
      [1, -1].forEach(function (s) { var g = GW[s], a = add(g.W, [s * 0.04, 0.03, 0.36]), b = add(g.W, [s * 0.03, -0.1, 0.66]), d = norm(sub(b, a)), x = norm(cross(d, [0, 1, 0])), z = cross(x, d), B2 = [['we' + (s < 0 ? 'L' : 'R'), 1]], L = len(sub(b, a)) + 0.05, m = 5;
        var rw = function (y, r, e, ao) { return function (k) { return { p: add(add(a, d, y), rot2(x, z, TAU * k / m), r), b: B2, s: [k * 0.05, y, e], ao: ao }; }; };
        G.band(m, [rw(0.02, 0.045, 0, 0.6), rw(0.06, 0.070, 0.02, 1), rw(L, 0.001, 0.01, 1)], function (p, k) { return rot2(x, z, TAU * k / m); }); });
    })();
    return G;
  }

  /* 護甲底下與四周的皮膚：越靠近越暗（寫進頂點的遮蔽值，烘進貼圖）。會晃的胸章與垂片不算 */
  function underGold(geos, gear, M) {
    var P = gear.attributes.position.array, I = gear.index.array, SI = gear.attributes.skinIndex.array, pts = [], hangs = HANG.map(function (h) { return M.boneIdx[h.n]; }), i, k;
    for (i = 0; i < I.length; i += 3) {
      if (hangs.indexOf(SI[I[i] * 4]) >= 0) continue;
      var q = [0, 1, 2].map(function (j) { return [P[I[i + j] * 3], P[I[i + j] * 3 + 1], P[I[i + j] * 3 + 2]]; });
      pts.push(q[0], mul(add(add(q[0], q[1]), q[2]), 1 / 3)); for (k = 0; k < 3; k++) pts.push(mul(add(q[k], q[(k + 1) % 3]), 0.5));
    }
    geos.forEach(function (g) {
      var A = g.attributes.position, D = g.attributes.aD, x, y, z, b, d, j;
      for (var v = 0; v < A.count; v++) { x = A.getX(v); y = A.getY(v); z = A.getZ(v); b = 0.0256; for (j = 0; j < pts.length; j++) { d = pts[j]; d = (d[0] - x) * (d[0] - x) + (d[1] - y) * (d[1] - y) + (d[2] - z) * (d[2] - z); if (d < b) b = d; } if (b < 0.0256) D.setW(v, D.getW(v) * lerp(0.34, 1, sm(0.03, 0.16, Math.sqrt(b)))); }
    });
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
      var gear = regalia(M, H, F), gearGeo = gear.geometry(); regaliaBones(M); lap('regalia');
      var geos = [slim(M.geometry, 'dragon', 'body'), slim(H.geometry, 'dragon', 'head'), slim(F.geometry, 'dragon', 'fine'), slim(spikes, 'dragon', 'spikes'), gearGeo];
      underGold(geos.slice(0, 3), gearGeo, M);
      var st = { body: M.stats.tris, head: H.stats.tris, fine: F.stats.tris, spikes: spikes.index.count / 3, regalia: gearGeo.index.count / 3 };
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
      M.geometry.attributes.aS.array.set(gear.S, M.geometry.attributes.aS.array.length - gear.S.length);      // 飾品排在最後面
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
      eyeHalos(inst);
      return inst;
    },

    onAct: function (m) {
      m.data.breathT = m.t;
      if (SG.game && SG.game.shake < 0.3) SG.game.shake = 0.3;
      if (SG.fx && SG.fx.dragonBreath) SG.fx.dragonBreath(m);
    },

    /* 走在地上：起步、停步比其他怪物慢（體重大）。moveK 用臨界阻尼彈簧追，速度才不會突然歸零 */
    move: function (m, dt) {
      var D = m.data, k = D.mk === undefined ? 1 : D.mk, v = D.mkV || 0, w = 3.9, K = m.showcase || D.fly ? null : mind(m, D, dt);
      if (dt > 0) { dt = Math.min(dt, 0.05); v += ((K ? K.go : m.act ? 0 : 1) - k) * w * w * dt; v /= 1 + 2 * w * dt; k = c01(k + v * dt); }
      D.mk = m.moveK = k; D.mkV = v;
      m.y = 0;
    },
    /* 每一步都是「蹬出去 → 滑過去」，不是等速；步子快慢也會慢慢變。腳的位置照實際走的距離算，不會滑 */
    advance: function (m, mdt) {
      var D = m.data, k = D.mk === undefined ? 1 : D.mk;
      return m.moveK > 1e-3 ? m.du * mdt / m.moveK * k * (D.mind ? D.mind.sp : 1) * (1 + 0.2 * Math.cos(2 * (m.ph - PI * 0.5) - 2.2)) : 0;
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
    diffuseColor.rgb *= 1.0 - 0.2 * (1.0 - F) * (1.0 - smoothstep(0.1, 0.45, dA));                                               // 手臂壓在膜上的陰影（很淡：太深會把交界描成一條黑線）
    gTone = 0.6 + 0.8 * mix(L.r, Sc.r, sc);
    float soft = 1.0 - smoothstep(0.05, 0.6, band);                                  // 高度的交界要慢慢換，一片一片的硬邊會冒出亮點
    gH = (1.0 - F) * soft * ((L.r - 0.5) * 0.006 + a1 * w1 * 0.018 + a2 * w2 * 0.016 + (1.0 - smoothstep(0.0, 0.05, t1)) * smoothstep(0.02, 0.18, dF) * 0.012) + (Sc.r - 0.5) * 0.007 * (F > 0.5 ? 1.0 : smoothstep(0.1, 0.7, band)) + (1.0 - F) * (mus * 0.045 + 0.02 * smoothstep(0.08, 0.65, band) + 0.012 * (1.0 - smoothstep(0.0, 0.14, de)));
    gRough = mix((L.b - 0.5) * 0.3 + (n1.r - 0.5) * 0.34 - ves * 0.05, 0.05 - 0.1 * (Sc.r - 0.5), sc) + 0.35 * rim;
    gRim = rim; gDark = max(six * (1.0 - 0.5 * smoothstep(0.15, 0.6, vColor.g)), F * (vD.z < 0.75 ? 1.0 : 0.45));
    gThin = (1.0 - F) * (1.0 - sc) * (1.0 - rim) * (1.0 - 0.85 * six) * smoothstep(0.04, 0.7, bone) * (1.0 - 0.72 * ves) * (0.35 + 0.9 * n2.r) * (0.7 + 0.5 * edge) * (0.45 + 0.55 * mix(1.0, w1, a1)) * mix(1.0, 0.45 + 0.55 * w2, a2);
    // 跟身體接起來：離手臂、肩膀、腰側、手腕多遠（bd），邊界用雜訊扯得參差不齊。底色慢慢換，鱗片一片一片散掉
    float bd = F > 0.5 ? (vD.z < 0.75 ? min(lx * 0.22 - 0.17, (${LE.L.toFixed(3)} - lx) * 0.4 - 0.05) : rho * 0.5 - 0.06) : min(min(dA - 0.13, rho * 0.8 - 0.1), wSeg(q, vec2(0.50, 1.10), vec2(0.45, -1.50)) - 0.05);
    vec3 n3 = texture2D(uNoiseT, q * 0.38 + 0.57).rgb, Sb = texture2D(uDetB, q.yx * 1.9).rgb;
    bd += ((n3.g - 0.5) * 0.55 + (n2.r - 0.5) * 0.30) * (1.0 - 0.4 * F) + 0.30 * six * (1.0 - smoothstep(0.02, 0.36, vColor.g)) * smoothstep(0.5, 1.9, lx);      // 上緣那條黑皮：從肩膀往外慢慢變黑
    float jn = 1.0 - smoothstep(-0.02, 0.56, bd), js = smoothstep(0.30, 0.66, (1.0 - smoothstep(0.04, 0.78, bd)) * (0.56 + 0.86 * Sb.r)), jw = (1.0 - F) * (1.0 - smoothstep(0.35, 1.0, bd));
    js *= (1.0 - F) * (1.0 - 0.5 * six);
    float bt = max((1.0 + (Sb.g / 0.502 - 1.0) * 0.85) * (1.0 + (Sb.r - 0.5) * 0.765), 0.05);
    vec3 bc = mix(${col(0x201e1c)}, ${col(0x3a342d)}, clamp(n1.g * 1.6 - 0.25, 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))) * vec3(1.12, 0.97, 0.86), 0.45 * jw);
    diffuseColor.rgb = mix(diffuseColor.rgb, bc * mix(vec3(1.0), vec3(0.86, 0.95, 1.14), max(F, six)) * (F > 0.5 ? 0.95 + 0.65 * Sc.r : mix(0.62 + 0.76 * L.r, bt, js) * (1.0 + 0.4 * six)), jn);       // 上緣背著光、反光又壓低，要亮一點才跟肩膀接得起來
    gTone = mix(gTone, bt, js); gH = mix(gH, (Sb.r - 0.5) * 0.007 + 0.03 * jn, js); gRough = mix(gRough, 0.12 + (Sb.b - 0.5) * 0.425, max(js, jn * F));
    gDark *= 1.0 - jn; gThin *= 1.0 - max(jn, js);
  }${pair ? ` else if (vS.x > -5.0 && abs(vRest.x) > 0.2 && abs(vRest.y - ${g.W[1].toFixed(3)}) < 0.62) {      // 手臂這一側：離肩膀越遠越接近翅膀的深色，一塊一塊慢慢換
    vec2 q = vec2(abs(vRest.x), vRest.z);
    float dA = min(min(wSeg(q, ${v2(g.E)}, ${v2(mf)}), wSeg(q, ${v2(mf)}, ${v2(g.W)})), min(wSeg(q, ${v2(g.R0)}, ${v2(mh)}), wSeg(q, ${v2(mh)}, ${v2(g.E)})));
    vec3 n1 = texture2D(uNoiseT, q * 0.17 + 0.3).rgb, n3 = texture2D(uNoiseT, q * 0.38 + 0.57).rgb;
    float ar = smoothstep(0.75, 2.9, q.x + (n3.g - 0.5) * 1.6 + (n1.r - 0.5) * 0.8) * (1.0 - smoothstep(0.3, 0.42, dA));
    ar = max(ar, 0.8 * (1.0 - smoothstep(0.12, 0.62, length(vec3(q.x - 0.72, vRest.y - 3.40, q.y - 0.86) * vec3(0.8, 1.0, 1.0)) + (n3.g - 0.5) * 0.5 + (n1.r - 0.5) * 0.3)));      // 上緣那條黑皮插進肩膀的地方
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.63, 0.62), ar);
  }` : ''}`);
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
  /* 眼睛：不用頂點的顏色（減面後金色會暈到眼皮外面），照離眼睛中心的位置一點一點算：杏仁形的眼眶、整顆金色（沒有瞳孔）。js/matcap.js 也用這一段（標記不能刪） */
  function EYE_GLSL() {
    var c = hp(0.232, 0.102, 0.55), e = new THREE.Euler(HA + 0.1, -0.3, 0, 'XYZ'), F = new THREE.Vector3(0, 0, 1).applyEuler(e), U = new THREE.Vector3(0, 1, 0).applyEuler(e), v = function (a) { return 'vec3(' + a.map(function (x) { return x.toFixed(5); }).join(',') + ')'; };
    return `// [龍眼
/* p = 靜止時的位置、aa = 一個像素多大。c 顏色、e 自發光（眼睛本身；外面一圈是照在皮膚上的金光）、回傳 x = 眼睛裡面、y = 眼眶（要變黑的皮） */
vec2 dragonEye(vec3 p, float aa, sampler2D nt, out vec3 c, out vec3 e) {
  c = e = vec3(0.0); p.x = abs(p.x); p -= ${v(c)};
  if (dot(p, p) > 0.09) return vec2(0.0);
  float u = dot(p, ${v(F.toArray())}) / 0.062, w = dot(p, ${v(U.toArray())}) / 0.036, px = aa / 0.036, a = 1.0 - u * u;
  float d = min(0.60 * a - 0.10 * u - w, w + 0.80 * a - 0.05 * u), on = smoothstep(-0.5 * px, 0.5 * px + 0.02, d) * step(abs(u), 1.0);
  float r = length(vec2((u - 0.04) * 1.45, w * 0.95));
  c = mix(vec3(1.0, 0.47, 0.018), vec3(0.90, 0.33, 0.008), smoothstep(0.15, 1.05, r));
  float lit = smoothstep(0.0, 0.22 + px, d);
  c *= lit; e = c * mix(0.95, 0.62, smoothstep(0.2, 1.1, r)) * on;
  vec2 g = vec2(u * 0.62, w * 0.36) / 1.05; e += vec3(0.80, 0.30, 0.03) * (0.11 / max(1.0, uEye) * (1.0 - on) * exp(-dot(g, g)) * smoothstep(-0.16, -0.03, dot(p, ${v(F.clone().cross(U).negate().toArray())})));
  return vec2(on, 1.0 - smoothstep(0.0, 0.85, max(0.0, -d)));
}
// 龍眼]`;
  }
  /* 飾品的表面（併在 bellySkin 裡，只有 vS.x < -5 的地方）。金：古金，凸稜磨亮、離邊緣一公分多一道刻線、凹處與低處積垢；日蝕：黑曜石，盤緣一圈血橙亮環，平常暗、吸氣噴火（uGlow）才亮，中間亮、兩邊淡 */
  function REGALIA_GLSL(L) { return `
  if (vS.x < -5.0) {
    vec3 za = texture2D(uNoiseT, vRest.yz * 0.55 + vRest.x * 0.41).rgb, zb = texture2D(uNoiseT, vRest.zx * 2.7 + vRest.y * 1.9).rgb;
    gTone = 1.0; gRough = 0.0; gH = 0.0;
    if (vS.x < -10.5) {
      float r = length(vS.yz), px = fwidth(r), e = abs(r - 0.83), ring = 1.0 - smoothstep(0.045, 0.080 + px, e);
      diffuseColor.rgb = mix(${L(0x0c0a09)} * (0.6 + 0.9 * za.r), ${L(0x3c1007)}, ring);
      gSeam = ring * max(0.0, 0.88 - 8.0 * e) + 0.13 * exp(-e * e * 70.0);
    } else {
      // 種類（小數第一位）：0 一般的金件、1 頸甲（y 左右 -1..1、z 前後 0..1）、2 腕甲踝環（y 繞一圈 0..1、z 寬 0..1）、3 頸圈（公尺）
      float kd = floor((-vS.x - 10.0) * 10.0 + 0.5), d = vS.w, pd = max(fwidth(vS.y), fwidth(vS.z)), wear = smoothstep(0.30, 0.75, za.g * 0.55 + zb.r * 0.5), ox = smoothstep(0.56, 0.26, za.r * 0.7 + zb.g * 0.35);
      float rim = 1.0 - smoothstep(0.004, 0.009 + pd, d), hi = 0.0, lo = 0.0, dent = texture2D(uNoiseT, vRest.yz * 1.1 + vRest.x * 0.8).g, sc = smoothstep(0.74, 0.80, texture2D(uNoiseT, vec2(vRest.z * 5.0 + vRest.x * 4.0, vRest.y * 0.45 + vRest.x * 0.2)).g);
      vec3 deep = ${L(0x8e5c16)}, gold = ${L(0xd2932a)}, shine = ${L(0xf0bb4c)}, dirt = ${L(0x1d1207)}, c = mix(deep, gold, 0.35 + 0.65 * wear);
      gH = 0.0045 * (dent - 0.5) + 0.0010 * (zb.g - 0.5);                                 // 錘打的痕跡
      if (kd < 0.5) {
        float en = (1.0 - smoothstep(0.0025, 0.0055 + pd, abs(d - 0.020))) * (1.0 - smoothstep(0.008, 0.03, pd));
        lo = en * 0.85; hi = rim * 0.8; gH += 0.0018 * rim - 0.0030 * en;
      } else if (kd < 1.5) {                                                              // 頸甲：從中央往後放射的凹稜，後緣與兩側一圈亮金鑲邊，鑲邊上一排鉚釘
        float u = vS.y, t = vS.z, f = u / mix(0.40, 1.0, t) * 3.0, vv = abs(fract(f) - 0.5) * 2.0, fld = (1.0 - smoothstep(0.70, 0.74, t)) * (1.0 - smoothstep(0.80, 0.86, abs(u))), edge = max(1.0 - smoothstep(0.012, 0.030, abs(t - 0.750)), 1.0 - smoothstep(0.012, 0.034, abs(abs(u) - 0.865)) * step(t, 0.75));
        edge = max(1.0 - smoothstep(0.012, 0.030, abs(t - 0.750)) , (1.0 - smoothstep(0.012, 0.034, abs(abs(u) - 0.865))) * step(t, 0.75));
        gH += fld * 0.013 * sqrt(clamp(vv, 0.0, 1.0)) - 0.005 * edge;
        lo = max(edge * 0.9, fld * (1.0 - smoothstep(0.10, 0.42, vv)) * 0.85); hi = max(fld * smoothstep(0.70, 1.0, vv) * 0.55, (1.0 - fld) * 0.45);
        vec2 q = vec2((fract(u * 5.0) - 0.5) / 5.0 * 0.44, (t - 0.825) * 0.52); float r = length(q), dome = max(0.0, 1.0 - r * r / 0.00036);
        gH += 0.010 * sqrt(dome); hi = max(hi, smoothstep(0.2, 0.9, dome)); lo = max(lo * (1.0 - step(0.02, dome)), (1.0 - smoothstep(0.003, 0.010, abs(r - 0.0215))) * 0.85); hi = max(hi, rim); float un = 1.0 - smoothstep(0.10, 0.34, t); lo = max(lo, un * 0.75); hi *= 1.0 - un;
      } else if (kd < 2.5) {                                                              // 腕甲、踝環：黑鋼的環身、錘打紋、金鉚釘；兩端的捲邊是金的
        float t = vS.z, b = smoothstep(0.24, 0.27, t) * (1.0 - smoothstep(0.73, 0.76, t));
        vec3 st = mix(${L(0x50463a)}, ${L(0xab957a)}, smoothstep(0.25, 0.8, zb.r * 0.6 + dent * 0.5)); st = mix(st, ${L(0x6e4322)}, ox * 0.45);
        vec2 q = vec2((fract(vS.y * 8.0) - 0.5) * 0.135, (t - 0.5) * 0.24); float r = length(q), dome = max(0.0, 1.0 - r * r / 0.00100), rv = step(0.02, dome);
        lo = max((1.0 - smoothstep(0.015, 0.045, abs(t - 0.25))), (1.0 - smoothstep(0.015, 0.045, abs(t - 0.75)))) * 0.9;
        c = mix(c, st, b * (1.0 - rv)); gH += b * 0.006 * (dent - 0.5) + 0.013 * sqrt(dome); hi = max((1.0 - b) * 0.45, smoothstep(0.2, 0.9, dome)); lo = max(lo, b * (1.0 - smoothstep(0.003, 0.012, abs(r - 0.036))) * 0.9); hi = max(hi, rim);
        hi *= 1.0 - b * (1.0 - rv);
      } else {                                                                            // 頸圈：菱形的暗紅琺瑯、之間一顆金珠；上下兩道斜面是絞繩紋
        float x = (fract(vS.y / 0.17453) - 0.5) * 0.17453, y = vS.z, lz = abs(x) / 0.058 + abs(y - 0.002) / 0.040, rp = abs(fract(vS.y * 26.0 + y * 9.0) - 0.5) * 2.0, bv = smoothstep(0.054, 0.060, abs(y));
        float inl = 1.0 - smoothstep(0.64, 0.70, lz), fr = (1.0 - smoothstep(0.94, 1.0, lz)) * (1.0 - inl), rb = length(vec2(0.0873 - abs(x), y - 0.002)), dome = max(0.0, 1.0 - rb * rb / 0.00024);
        gH += (1.0 - bv) * (0.007 * fr + 0.010 * sqrt(dome) + 0.004 * inl) + bv * 0.009 * sqrt(rp);
        lo = max((1.0 - bv) * (1.0 - fr) * (1.0 - inl) * (1.0 - step(0.02, dome)) * 0.62, bv * (1.0 - smoothstep(0.05, 0.40, rp)) * 0.85); hi = max(max(fr, step(0.05, dome)) * (1.0 - bv) * 0.8, bv * smoothstep(0.6, 1.0, rp) * 0.7);
        c = mix(c, ${L(0x3a0a06)} * (0.7 + 0.8 * za.r), inl * (1.0 - bv)); hi *= 1.0 - inl * (1.0 - bv);
      }
      c = mix(c, shine, clamp(hi, 0.0, 1.0) * (0.45 + 0.40 * wear)); c = mix(c, shine, sc * 0.35 * (1.0 - lo)); c = mix(c, deep * 0.55, ox * 0.38 * (1.0 - hi)); c = mix(c, dirt, clamp(lo, 0.0, 1.0) * 0.86);
      diffuseColor.rgb = c * mix(0.22, 1.0, vD.w); gRough = 0.05 * ox + 0.05 * (zb.b - 0.5);
    }
  }`; }
  /* 腹面的橫甲：一片壓一片，後緣翹起、接縫積垢；從喉嚨一路排到尾巴，邊界乾淨地接到側面的鱗片。吸氣、噴火時（uGlow > 1）喉嚨與胸口的甲縫透出火光 */
  function bellySkin(sh) {
    var EYEC = 'vec3(' + hp(0.232, 0.102, 0.55).map(function (x) { return x.toFixed(4); }).join(',') + ')', f = sh.fragmentShader, L = function (h) { return 'vec3(' + SG.lin(h).map(function (x) { return x.toFixed(4); }).join(',') + ')'; }, swap = function (a, b) { if (f.indexOf(a) < 0) throw Error('古龍腹甲：著色器少了 ' + a); f = f.replace(a, function () { return b; }); };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;\nvarying vec4 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS;');
    swap('#include <common>', '#include <common>\nvarying vec4 vS;\nfloat gSeam = 0.0, gEyeOn = 0.0; vec3 gEyeE = vec3(0.0);\nuniform float uEye;\n' + EYE_GLSL());
    swap('diffuseColor.rgb *= gTone;', REGALIA_GLSL(L) + `
  {
    vec3 ec, ee; vec2 ey = dragonEye(vRest, length(fwidth(vRest)), uNoiseT, ec, ee); float t0 = clamp(vM.z / 3.6, 0.0, 1.0) * step(length(vec3(abs(vRest.x), vRest.yz) - ${EYEC}), 0.4);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${L(0x0b0a0c)}, max(ey.y * 0.92, smoothstep(0.0, 0.25, t0)));          // 眼眶：把暈出來的金色蓋掉
    gEyeOn = step(0.0001, t0);
    #ifndef MC_BAKE
    diffuseColor.rgb = mix(diffuseColor.rgb, ec * 0.5, ey.x); gEyeE = ee; gEyeOn = max(gEyeOn, ey.x); gTone = mix(gTone, 1.0, ey.x); gH = mix(gH, 0.5, ey.x);
    #endif
  }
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
    swap('reflectedLight.indirectDiffuse *= gAO;', 'if (' + on + 'vM.z < 0.05 && vM.x > 0.51) { vec3 hs = reflectedLight.directSpecular; reflectedLight.directSpecular = hs / (1.0 + max(hs.r, max(hs.g, hs.b)) * 1.9); }\nif (vS.x < -5.0) { vec3 hs = reflectedLight.directSpecular; reflectedLight.directSpecular = hs / (1.0 + max(hs.r, max(hs.g, hs.b)) * 0.45); }\nreflectedLight.indirectDiffuse *= gAO;');
    sh.fragmentShader = f;
  }
  function glowHook(mat) {
    var u = mat.userData && mat.userData.u, base = mat.onBeforeCompile;
    if (!u || !base) return null;
    u.uGlow = { value: 1 }; u.uEye = { value: 1 };
    mat.onBeforeCompile = function (sh) {
      base(sh);
      if (SG.slotmat.on) { pleatNormal(sh, true); wingSkin(sh, true); }
      var f = sh.fragmentShader, a = 'uniform float uStone;', b = 'totalEmissiveRadiance += vColor.rgb * ' + (SG.slotmat.on ? '(vK < 0.5 ? 0.0 : vM.z)' : 'vM.z');      // 併成一塊時 wingSkin 已經把翼膜（vK = 0）的自發光關掉
      if (f.indexOf(a) < 0 || f.indexOf(b) < 0) throw Error('古龍：著色器找不到自發光');
      sh.uniforms.uGlow = u.uGlow; sh.uniforms.uEye = u.uEye;
      sh.fragmentShader = f.replace(a, a + '\nuniform float uGlow;').replace(b, 'totalEmissiveRadiance += vec3(1.0, 0.27, 0.035) * (gSeam * 0.55 * max(0.0, uGlow - 1.1) * (1.0 - uStone)) + gEyeE * (uEye * (1.0 - uStone));\n' + b + ' * (vM.z < 2.5 ? uGlow : 1.0) * (1.0 - gEyeOn)');
      bellySkin(sh);
    };
    mat.customProgramCacheKey = function () { return 'cm|dragon'; };
    return u.uGlow;
  }

  var EYEGLOW = null;
  function eyeHalos(inst) {
    if (!EYEGLOW) { var c = document.createElement('canvas'), g, r; c.width = c.height = 64; g = c.getContext('2d'); r = g.createRadialGradient(32, 32, 0, 32, 32, 32); [1, 0.57, 0.23, 0.09, 0.03, 0].forEach(function (a, i) { r.addColorStop(i / 5, 'rgba(255,255,255,' + a + ')'); }); g.fillStyle = r; g.fillRect(0, 0, 64, 64); EYEGLOW = new THREE.CanvasTexture(c); }
    inst.eyes = [-1, 1].map(function (s) {
      var h = kit.halo(inst, inst.bones.head, new THREE.SpriteMaterial({ map: EYEGLOW, color: new THREE.Color(0.80, 0.30, 0.03), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), [0.35, 0.3, 0.65, 0.07]);
      h.position.fromArray(hoff(s * 0.292, 0.104, 0.565)); h.frustumCulled = false; h.side = s; h.base = [0, 0, 0]; h.view = eyeView; return h;
    });
  }
  /* 光暈是永遠面對鏡頭的圓片：眼睛側過去還是圓的，就會像一顆球浮在臉外面。所以跟著眼睛的朝向變扁、變淡，正面看只剩皮膚上的光。畫之前由 fx.js、portraits.js 呼叫 */
  var EV = new THREE.Vector3(), EW = new THREE.Vector3();
  function eyeView(cam) {
    var b = this.base, f; this.position.x = this.side * 0.27; this.updateWorldMatrix(true, false);
    EV.set(this.side * Math.cos(0.3), 0, Math.sin(0.3)).transformDirection(this.parent.matrixWorld); f = EV.dot(EW.setFromMatrixPosition(this.matrixWorld).sub(cam.position).negate().normalize());
    this.scale.set(b[0] * (0.3 + 0.7 * c01(f)), b[1], 1); this.material.opacity = b[2] * sm(0, 0.3, f) * (0.2 + 0.8 * sm(0.45, 0.95, f)); this.position.x = this.side * lerp(0.245, 0.292, sm(0.3, 0.8, f));
  }
  /* 眼睛多亮：平常微微呼吸，吸氣、噴火、吼叫時更亮，死掉就熄滅 */
  function eyeLight(inst, t, k, hot) {
    if (!inst.eyes) return;
    var u = inst.mesh.material.userData.u, f = 0.93 + 0.07 * Math.sin(t * 2.3);
    if (u && u.uEye) u.uEye.value = k * f * (1 + 0.45 * hot);
    inst.eyes.forEach(function (h) { var b = h.base; b[0] = 0.56 * (1 + 0.35 * hot); b[1] = 0.34 * (1 + 0.3 * hot); b[2] = k * f * (0.20 + 0.30 * hot); h.scale.set(b[0], b[1], 1); h.material.opacity = b[2]; });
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
    walk: [0.24, 0.16, 0.02, -0.10, -0.12, -0.06, 0.0],
    proud: [-0.06, -0.14, -0.08, 0.14, 0.26, 0.24, 0.04],
    agony: [-0.34, -0.30, -0.12, 0.08, 0.10, -0.12, -0.46],
    coil: [-0.44, -0.05, 0.32, 0.47, 0.36, 0.20, 0.10],                       // 蓄力：脖根往後倒、上半段往前勾，像眼鏡蛇要攻擊那樣收成 S 形
    bellow: [0.24, 0.20, 0.10, 0.0, -0.10, -0.16, -0.12],
    spew: [-0.22, 0.33, 0.40, 0.52, 0.34, 0.02, -0.02],                          // 棲在機台上往下噴：彎在脖子前半段、頭往前探；靠近頭的幾節不能再彎，不然張開的下顎會插進脖子
    regal: [0.20, 0.06, -0.16, -0.08, 0.20, 0.30, 0.14],
    crouch: [0.18, 0.20, 0.06, -0.08, -0.17, -0.18, -0.06],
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
    dead: [0.50, 0.44, 0.28, 0.04, -0.18, -0.32, -0.38],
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
    mantle: [0.4, 0.66, -0.18, -0.04, 0.05, 0.08, 0],
    launch: [0.8, 0.98, -0.12, -0.12, 0.12, 0.06, 0],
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
  function newT() { return { p: new V3(), mh: new V3(), pole: new V3(), flat: 0, toe: 0, out: 0, grip: 0, soft: 0, c1: 0, c2: 0, spread: 0, loose: 0, tense: 0, hand: 0, hq: new Q4(), fc: [0, 0, 0, 0], sho: new V3() }; }
  var TG = [newT(), newT(), newT(), newT()], TA = newT(), TB = newT();
  function mixT(a, b, w) {
    if (w <= 0) return;
    a.p.lerp(b.p, w); a.mh.lerp(b.mh, w); a.pole.lerp(b.pole, w);
    a.flat += (b.flat - a.flat) * w; a.toe += (b.toe - a.toe) * w; a.out += (b.out - a.out) * w; a.grip += (b.grip - a.grip) * w;
    a.c1 += (b.c1 - a.c1) * w; a.c2 += (b.c2 - a.c2) * w; a.spread += (b.spread - a.spread) * w; a.loose += (b.loose - a.loose) * w; a.tense += (b.tense - a.tense) * w;
    if (b.hand > 0) { if (a.hand > 0) a.hq.slerp(b.hq, w); else a.hq.copy(b.hq); }
    a.hand += (b.hand - a.hand) * w; a.sho.multiplyScalar(1 - w);
    for (var i = 0; i < 4; i++) a.fc[i] += (b.fc[i] - a.fc[i]) * w;
  }
  /* 站在模型的 y = 0 上：x, z = 腳的位置、lean = 蹠骨往後倒的角度、po = 肘／膝往外撐的程度 */
  function groundT(T, L, x, y, z, lean, po, out, grip) {
    T.p.set(L.s * x, y, z); T.sho.set(0, 0, 0); T.mh.set(0, Math.cos(lean), -Math.sin(lean)); T.pole.set(L.s * po, 0, L.fore ? -1 : 1);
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
    T.p.set(L.s * ox, oy, oz).applyQuaternion(QG).add(P0); T.sho.set(0, 0, 0);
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
    L0.copy(L.J[0]).sub(L.pr).add(T.sho); B[L.names[0]].position.copy(L0); L0.applyQuaternion(pq).add(pp);          // sho = 肩胛在胸廓上滑動（前腿撐地時往上頂、往前伸時往前送）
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
  /* 飛行、俯衝、砸地時整隻是斜的：照世界座標看，腳最低的地方不可以低於地板，低多少就把腳抬多少 */
  function offFloor(B, L, pp, pq, T, g) {
    for (var it = 0; it < 2; it++) {
      var s = g.scale.x || 1, y = FX.copy(L.fp).applyQuaternion(g.quaternion).y * s + g.position.y;
      if (y > 1.3 * s) return;
      var dy = soleNeed(L.sole, -Math.asin(SG.clamp(FY.set(0, 0, 1).applyQuaternion(QF).applyQuaternion(g.quaternion).y, -1, 1)), T.c1, T.c2) + L.foot.y - y / s;
      if (dy < 0.002) return;
      T.p.copy(L.fp).addScaledVector(S.up, dy); T.soft = 0; solveLeg(B, L, pp, pq, T);
    }
  }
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

  /* ====================================================================
   * 生命感：上面的姿勢表只決定「要擺成什麼樣子」，這一段決定「怎麼過去」。整隻不再照同一條時間曲線一起動：
   *   看    頭鎖在世界裡的一個方向上不動，要看別的東西就很快地轉過去（saccade）。頭先到、脖子後到（aimNeck 的 lead）；身體怎麼晃，頭都是穩的
   *   脖子  一節一根彈簧，脖根先動、頭最後到、稍微衝過頭再回來；胸口的加速度會把它往反方向甩（neckDyn）
   *   尾巴  八節質點在世界座標裡追著姿勢跑：越靠尾端越慢、越晃，轉彎、急停、落地都會甩，碰到地面會停（tailSim）
   *   體重  每一腳落地、每一次重摔，肩與臀各自往下沉再撐回來（bob）；喘氣的快慢看剛剛有沒有出力（ex）
   *   個性  走一段就停下來、把頭抬高掃視全場，再慢條斯理往前走（mind）。停下來的次數、看誰、看多久都不固定
   * 全部存在 m.data.life（每次出場都是新的）。dt = 0、第一格、瞬間移動：直接站到定點，不會甩。
   * ==================================================================== */
  function spr(o, k, goal, w, z, h, push) { var v = (o[k + 1] + h * (w * w * (goal - o[k]) + (push || 0))) / (1 + 2 * z * w * h + w * w * h * h); o[k + 1] = v; o[k] += v * h; }      // 隱式積分：dt 再大也不會爆
  function newLife() {
    return { on: false, bp: 0, ex: 0, X: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], Y: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bF: [0, 0], bH: [0, 0], pr: [0, 0], jw: [0, 0], sh: [0, 0], shT: 0, shG: 0, u: [0, 0, 0, 0],
      pos: new V3(), vel: new V3(), q: new Q4(), om: new V3(), la: new V3(), aa: new V3(), hp: new V3(), gt: new V3(), tw: [0, 0], bob: 0, wob: [0, 0],
      G: { on: false, yaw: 0, pit: 0, lr: 0, lp: 0, s: 1, dur: 0.3, fy: 0, fp: 0, amp: 0, lead: 0, lt: 0, tilt: [0, 0], tT: 0, w: [0, 0], Y: [0, 0], Q: [0, 0], vy: 0, vp: 0 }, tail: null };
  }
  var LP = new V3(), LQ = new Q4(), LV = new V3(), LW = new V3(), LQI = new Q4();
  /* 胸口在世界裡的加速度 la、角加速度 aa（轉成胸口的座標，低通過） */
  function feel(N, g, dt) {
    LP.copy(S.chestP).multiplyScalar(g.scale.x || 1).applyQuaternion(g.quaternion).add(g.position); LQ.copy(g.quaternion).multiply(S.chestQ);
    if (!N.on || LP.distanceToSquared(N.pos) > 9) { N.pos.copy(LP); N.q.copy(LQ); N.vel.set(0, 0, 0); N.om.set(0, 0, 0); N.la.set(0, 0, 0); N.aa.set(0, 0, 0); if (N.tail) N.tail.on = false; return; }
    if (dt <= 0) return;
    var k = 1 - Math.exp(-dt * 22), s;
    LQI.copy(LQ).invert();
    LV.subVectors(LP, N.pos).divideScalar(dt); LW.subVectors(LV, N.vel).divideScalar(dt).clampLength(0, 50).applyQuaternion(LQI); N.la.lerp(LW, k); N.vel.copy(LV); N.pos.copy(LP);
    QT.copy(N.q).invert().premultiply(LQ); s = (QT.w < 0 ? -2 : 2) / dt;
    LV.set(QT.x * s, QT.y * s, QT.z * s); LW.subVectors(LV, N.om).divideScalar(dt).clampLength(0, 60).applyQuaternion(LQI); N.aa.lerp(LW, k); N.om.copy(LV); N.q.copy(LQ);
  }
  /* 脖子七節（第七節 = 頭）：x = 俯仰、y = 左右。nx、ny 進來是目標，出去是現在的角度 */
  var NW = [13.5, 13, 12, 11, 10.2, 9.6, 11], NZ = [0.74, 0.68, 0.6, 0.55, 0.5, 0.46, 0.52];
  function neckDyn(N, dt, stiff) {
    var i, s, n = Math.max(1, Math.ceil(dt / 0.0085)), h = dt / n, X = N.X, Y = N.Y, ax, ay, v0, w;
    if (!N.on) { for (i = 0; i < 7; i++) { X[i * 2] = nx[i]; Y[i * 2] = ny[i]; X[i * 2 + 1] = Y[i * 2 + 1] = 0; } return; }
    var px = SG.clamp(0.26 * N.la.y - 0.3 * N.la.z, -9, 9), py = SG.clamp(-0.26 * N.la.x, -7, 7);
    for (s = 0; s < n && h > 0; s++) {
      ax = 0.5 * N.aa.x; ay = 0.5 * N.aa.y;
      for (i = 0; i < 7; i++) {
        w = NW[i] * stiff;
        v0 = X[i * 2 + 1]; spr(X, i * 2, nx[i], w, NZ[i], h, px - 0.3 * ax); ax += SG.clamp((X[i * 2 + 1] - v0) / h, -60, 60) * 0.55;
        v0 = Y[i * 2 + 1]; spr(Y, i * 2, ny[i], w * 0.9, NZ[i], h, py - 0.3 * ay); ay += SG.clamp((Y[i * 2 + 1] - v0) / h, -60, 60) * 0.55;
      }
    }
    for (i = 0; i < 7; i++) { nx[i] = X[i * 2]; ny[i] = Y[i * 2]; }
  }
  /* 看著世界裡的 P：方向差得多就跳過去（眨眼的時間，稍微低頭劃一道弧），跳到之後穩穩鎖住。by = 身體朝向；結果放在 N.gt，回傳要用多少 */
  function gaze(N, P, by, k, dt, down, chin) {
    var G = N.G, yw, pt, rel, cur, err, e, q, dip = 0, ds;
    spr(G.w, 0, P ? k : 0, 5.5, 1, dt); spr(G.tilt, 0, G.tT * (P ? 1 : 0), 4.2, 0.8, dt);
    if (!P) {                                                                    // 暫時沒東西看：眼睛停在原來那個點，角度跟著身體更新，等一下才接得回來（不然落地後頭會彈一下）
      G.on = G.w[0] > 0.02 && G.on; if (!G.on) return 0;
      LV.copy(N.gt).sub(N.hp); G.yaw = Math.atan2(LV.x, LV.z); G.pit = Math.atan2(-LV.y, Math.hypot(LV.x, LV.z)); G.s = 1; G.Y[1] = G.Q[1] = 0; return c01(G.w[0]);
    }
    LV.copy(P).sub(N.hp); ds = Math.hypot(LV.x, LV.z); yw = Math.atan2(LV.x, LV.z); pt = SG.clamp(Math.atan2(-LV.y, ds) + chin + N.wob[1], -0.9, down); rel = wrapA(yw - by + N.wob[0]); if (G.on && Math.abs(rel) > 2.4 && rel * wrapA(G.yaw - by) < 0) rel = -rel; rel = SG.clamp(rel, -1.95, 1.95);          // 東西在正後方：一直從同一邊回頭看，不要左右翻
    if (!G.on) { G.on = true; G.yaw = by + rel; G.pit = pt; G.s = 1; G.Y[0] = rel; G.Q[0] = pt; G.Y[1] = G.Q[1] = 0; }
    else if (G.s < 1 && Math.hypot(rel - G.lr, pt - G.lp) > 0.04) G.s = 1;                       // 轉到一半換了目標：從現在的角度重新起步
    G.lr = rel; G.lp = pt;
    cur = SG.clamp(wrapA(G.yaw - by), -2.6, 2.6); err = Math.hypot(rel - cur, pt - G.pit);
    if (G.s >= 1 && err > 0.2) { G.s = 0; G.fy = cur; G.fp = G.pit; G.vy = G.Y[1]; G.vp = G.Q[1]; G.amp = Math.min(1.6, err); G.dur = down > 1.05 ? 0.26 + 0.27 * G.amp : 0.38 + 0.48 * G.amp; G.lt = Math.max(G.lt, Math.min(1, 1.1 / (0.6 + err))); G.tT = SG.clamp((rel - cur) * -0.14 + (Math.random() - 0.5) * 0.22, -0.24, 0.24); }
    if (G.s < 1) {
      G.s = Math.min(1, G.s + dt / G.dur); e = G.s * G.s * G.s * (10 + G.s * (6 * G.s - 15)); dip = Math.sin(PI * G.s); dip *= 0.13 * dip * Math.min(1, G.amp);
      ds = G.s * G.s * G.s; ds = (G.s - ds * (6 - G.s * (8 - 3 * G.s))) * G.dur;                  // 起步時帶著原本的轉速
      q = cur; cur = G.fy + (rel - G.fy) * e + G.vy * ds; e = G.fp + (pt - G.fp) * e + G.vp * ds + dip;
      if (dt > 0) { G.Y[1] = SG.clamp((cur - q) / dt, -4, 4); G.Q[1] = SG.clamp((e - G.pit) / dt, -3, 3); } G.pit = e; ds = Math.hypot(LV.x, LV.z);
    } else { G.Y[0] = cur; G.Q[0] = G.pit; q = down > 1.05 ? 14 : 8; spr(G.Y, 0, rel, q, 1, dt); spr(G.Q, 0, pt, q, 1, dt); cur = G.Y[0]; G.pit = G.Q[0]; G.lt *= Math.exp(-dt * 2.3); }
    G.lead += (G.lt - G.lead) * (1 - Math.exp(-dt * 16));
    G.yaw = by + cur; e = G.pit; ds = Math.max(9, ds);
    N.gt.set(Math.sin(G.yaw) * Math.cos(e), -Math.sin(e), Math.cos(G.yaw) * Math.cos(e)).multiplyScalar(ds).add(N.hp);
    return c01(G.w[0]);
  }
  /* 尾巴：TT = 照姿勢擺的位置（世界座標），p = 真正的位置。TW、TZ = 每一節追得多快、多快停下來 */
  var TT = [], TQP = [], TL = [], TR = [], TW = [0, 13, 11, 9.4, 8, 6.9, 6, 5.3, 4.8], TZ = 0.3, TF = [], TV = new V3(), TU = new V3(), TW3 = new V3(), TU2 = new V3(), QT2 = new Q4(), TQ0 = new Q4(), TQ1 = new Q4();
  (function () { for (var i = 0; i <= NT; i++) { TT.push(new V3()); TQP.push(new Q4()); if (i < NT) { var a = TP[i + 1], b = TP[i + 2]; TR.push(new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2])); TL.push(TR[i].length()); TR[i].normalize(); } TF.push(Math.max((TP[i + 1] || TP[NT + 1])[3] * 0.8, i >= NT - 1 ? 0.42 : i === NT - 2 ? 0.3 : 0)); } })();          // TF = 每一節的中心最低離地多少（尾刃與尾冕比較寬）
  var TT2 = new V3();
  function tailSim(N, g, B, dt, floor, k) {
    var sc = g.scale.x || 1, Z = N.tail || (N.tail = { on: false, p: [], v: [], o: [], q: [] }), i, s, n, h, q, d, w;
    if (!Z.p.length) for (i = 0; i <= NT; i++) { Z.p.push(new V3()); Z.v.push(new V3()); Z.o.push(new V3()); Z.q.push(new Q4()); }
    TQ0.copy(g.quaternion).multiply(S.hipsQ);
    TT[0].copy(B.tail1.position).applyQuaternion(S.hipsQ).add(S.hipsP).multiplyScalar(sc).applyQuaternion(g.quaternion).add(g.position);
    for (i = 0; i < NT; i++) {
      q = B[TP[i + 1][4]]; TQP[i].copy(i ? TQP[i - 1] : TQ0).multiply(q.quaternion);
      TT[i + 1].copy(TR[i]).applyQuaternion(TQP[i]).multiplyScalar(TL[i] * sc).add(TT[i]);
    }
    if (!Z.on || !N.on || TT[0].distanceToSquared(Z.p[0]) > 9) { for (i = 0; i <= NT; i++) { Z.p[i].copy(TT[i]); Z.o[i].copy(TT[i]); Z.v[i].set(0, 0, 0); if (i < NT) Z.q[i].copy(B[TP[i + 1][4]].quaternion); } Z.on = true; return; }
    if (dt > 0) {
      n = Math.max(1, Math.ceil(dt / 0.0085)); h = dt / n;
      for (s = 1; s <= n; s++) {
        Z.p[0].lerpVectors(Z.o[0], TT[0], s / n);
        for (i = 1; i <= NT; i++) {
          w = TW[i] * k; TU.subVectors(TT[i], Z.o[i]); TV.copy(Z.o[i]).addScaledVector(TU, s / n); TU.divideScalar(dt);                             // 目標現在的位置、目標的速度
          TW3.copy(Z.p[i]);
          Z.v[i].addScaledVector(TV.sub(Z.p[i]), h * w * w).addScaledVector(TU, h * 2 * TZ * w).divideScalar(1 + h * (2 * TZ * w + 0.35) + h * h * w * w);
          TV.copy(Z.p[i]).addScaledVector(Z.v[i], h).sub(Z.p[i - 1]); d = TV.length() || 1e-6; Z.p[i].copy(Z.p[i - 1]).addScaledVector(TV, TL[i - 1] * sc / d);
          TV.subVectors(Z.p[i], Z.p[i - 1]).normalize(); TU2.subVectors(TT[i], TT[i - 1]).normalize(); d = Math.acos(SG.clamp(TV.dot(TU2), -1, 1));
          if (d > 0.95) { QT.setFromUnitVectors(TU2, TV); QT2.set(0, 0, 0, 1).slerp(QT, 0.95 / d); Z.p[i].copy(Z.p[i - 1]).addScaledVector(TU2.applyQuaternion(QT2), TL[i - 1] * sc); }
          q = floor + TF[i] * sc; if (Z.p[i].y < q) Z.p[i].y += (q - Z.p[i].y) * 0.6;
          Z.v[i].subVectors(Z.p[i], TW3).divideScalar(h).clampLength(0, 30);
        }
      }
      for (i = 0; i <= NT; i++) Z.o[i].copy(TT[i]);
    }
    // 寫回骨頭：從姿勢的方向轉到真正的方向（最小的旋轉，不扭），離姿勢太遠就拉回來；最後還是低於地面的，那一節往上抬
    TT2.copy(TT[0]);
    for (i = 0; i < NT; i++) {
      q = B[TP[i + 1][4]]; TQ1.copy(TQ0).multiply(q.quaternion); TV.copy(TR[i]).applyQuaternion(TQ1); TU.subVectors(Z.p[i + 1], Z.p[i]).normalize();
      d = Math.acos(SG.clamp(TV.dot(TU), -1, 1)); QT.setFromUnitVectors(TV, TU); if (d > 0.55) QT.slerp(QI.set(0, 0, 0, 1), 1 - 0.55 / d);
      TQ1.premultiply(QT); TQP[i].copy(Z.q[i]); q.quaternion.copy(Z.q[i].rotateTowards(QI.copy(TQ0).invert().multiply(TQ1), 7.5 * dt)); TQ1.copy(TQ0).multiply(q.quaternion);
      TV.copy(TR[i]).applyQuaternion(TQ1); s = TL[i] * sc; d = (floor + TF[i + 1] * sc - TT2.y) / s;
      if (TV.y < d) { d = Math.min(d, TV.y + 0.6, 0.9); w = Math.hypot(TV.x, TV.z) || 1e-6; h = Math.sqrt(1 - d * d) / w; TU.set(TV.x * h, d, TV.z * h); TQ1.premultiply(QT.setFromUnitVectors(TV, TU)); q.quaternion.copy(TQP[i].rotateTowards(QI.copy(TQ0).invert().multiply(TQ1), 12 * dt)); Z.q[i].copy(q.quaternion); TQ1.copy(TQ0).multiply(q.quaternion); TV.copy(TR[i]).applyQuaternion(TQ1); }
      TT2.addScaledVector(TV, s); TQ0.copy(TQ1);          // 肌肉甩不了那麼快：一節每秒最多轉 7.5 弧度
    }
  }
  /* 倒下時頭擱在地上，不要插進地板：低於地面多少，脖子前段就往上抬多少（min = 離地高度，世界座標） */
  function layHead(B, g, min) {
    var sc = g.scale.x || 1, it, i, b, d, m = def.anchors.mouth[1];
    for (it = 0; it < 4; it++) {
      LP.copy(S.chestP); LQ.copy(S.chestQ);
      for (i = 0; i < 7; i++) { b = i < NN ? B[NK[i][4]] : B.head; LV.copy(b.position).applyQuaternion(LQ); LP.add(LV); LQ.multiply(b.quaternion); if (i === 2) LW.copy(LP); }
      LV.fromArray(m).applyQuaternion(LQ).add(LP); d = Math.max(min - LV.y * sc - g.position.y, min + 0.25 * sc - LP.y * sc - g.position.y) / sc;
      if (d <= 0) return;
      i = Math.min(0.5, d / Math.max(0.8, Math.hypot(LV.x - LW.x, LV.z - LW.z)));
      B[NK[2][4]].quaternion.multiply(QT.setFromAxisAngle(XAX, -i * 0.6)); B[NK[3][4]].quaternion.multiply(QT.setFromAxisAngle(XAX, -i * 0.4));
    }
  }
  /* 換狀態（走 → 起飛、俯衝 → 砸地、落在平台上）的那一幀：不要整隻一下子換成新姿勢，從剛剛的樣子在 dur 秒內帶過去 */
  function carry(N, B, key, dur, dt) {
    var c = N.cr || (N.cr = { b: Object.keys(B).map(function (k) { return B[k]; }), p: [], o: [], rp: new V3(), ro: new V3(), key: key, t: 1, d: 1 }), i, n = c.b.length, w;
    if (!c.p.length) for (i = 0; i < n; i++) { c.p.push(new Q4()); c.o.push(new Q4()); }
    else {
      if (key !== c.key && N.on) { for (i = 0; i < n; i++) c.o[i].copy(c.p[i]).multiply(QT.copy(c.b[i].quaternion).invert()); c.ro.subVectors(c.rp, B.root.position); c.t = 0; c.d = dur; }
      if (c.t < c.d) { c.t += dt; w = 1 - sm(0, 1, c.t / c.d); if (w > 0) { for (i = 0; i < n; i++) c.b[i].quaternion.premultiply(QT.set(0, 0, 0, 1).slerp(c.o[i], w)); B.root.position.addScaledVector(c.ro, w); } }
    }
    c.key = key;
    for (i = 0; i < n; i++) c.p[i].copy(c.b[i].quaternion);
    c.rp.copy(B.root.position);
  }
  /* 平常在場上的個性：什麼時候停下來、看哪裡。K.st：0 = 走、1 = 停下來睥睨全場 */
  var CHIN = 0.45;                          // 看玩家的時候下巴收多少：嘴尖不對準鏡頭，壓低眉骨、從下往上盯（對準的話頭會仰起來，看到的是下巴）
  var PA = 0;                               // 小怪在頭的哪個方向（從頭的位置量，不是從身體中心：頭在前面六公尺，身體旁邊的東西已經在頭的後面）
  function preyAt(m, o) { var x = o.x - m.x - Math.sin(m.yaw) * 5 * (m.size || 1), z = o.z - m.z - Math.cos(m.yaw) * 5 * (m.size || 1); PA = wrapA(Math.atan2(x, z) - m.yaw); return Math.hypot(x, z); }
  function mind(m, D, dt) {
    var K = D.mind || (D.mind = { st: 0, t: 0, next: 3 + 5 * Math.random(), dur: 0, go: 1, pr: 0, k: '', gt: 0, ox: 0, oy: 0, tg: null, tid: 0, P: new V3(), sp: 1.12, spT: 1.15 }), G = SG.game, i, o, d, best;
    K.t += dt; K.since = (K.since || 0) + dt;
    if (m.act) { if (K.k !== 'act') { K.st = 0; K.t = 0; K.next = 5 + 6 * Math.random(); K.k = 'act'; K.tg = null; K.ox = K.oy = 0; } K.gt = 0.2; }          // 做動作的時候眼睛盯著正前方
    else if (!K.st) { K.next -= dt; if (K.next <= 0 && m.u > 0.14 && m.u < 0.84 && m.actCD > 1) { K.st = 1; K.t = 0; K.dur = 3.7 + 1.6 * Math.random(); m.actCD = Math.max(m.actCD, K.dur + 2); K.gt = 0; K.k = 'halt'; K.seq = 0; K.sd = Math.random() < 0.5 ? -1 : 1; } }
    else if (K.t > K.dur) { K.st = 0; K.t = 0; K.next = 8 + 8 * Math.random(); K.gt = 0; }
    K.go = m.act || K.st ? 0 : 1; K.pr = K.st ? sm(0.2, 1.1, K.t) * (1 - sm(K.dur - 0.9, K.dur, K.t)) : 0;
    if (Math.random() < dt * 0.5) K.spT = 1.0 + 0.3 * Math.random();
    K.sp += (K.spT - K.sp) * (1 - Math.exp(-dt * 1.2));
    if ((K.gt -= dt) <= 0) {                                                    // 換一個東西看：多半看前方；玩家、腳邊的小怪各看幾眼
      d = Math.random(); o = K.k; K.ox = (Math.random() - 0.5) * 0.7; K.oy = (Math.random() - 0.5) * 1.2; K.tg = null;
      if (K.st) { K.seq = (K.seq || 0) + 1; K.k = K.seq === 2 ? 'player' : 'ahead'; if (K.k === 'ahead') { K.ox = (K.seq === 1 ? 1 : -1) * K.sd * (0.45 + 0.25 * Math.random()); K.oy = 0.5 + 0.6 * Math.random(); } }      // 停下來睥睨全場：先望一邊、瞄玩家一眼、再望另一邊
      else K.k = o !== 'player' && K.since > 6 && d < 0.34 ? 'player' : d < 0.66 ? 'prey' : 'ahead';
      if (K.k === 'player') K.since = 0;
      if (K.k === 'prey' && G && G.monsters) for (i = 0, best = 100; i < G.monsters.length; i++) {
        o = G.monsters[i]; if (o === m || !o.active || o.state !== 0 || (o.size || 1) > 2.2) continue;
        d = preyAt(m, o); if (Math.abs(PA) > 0.95) continue;
        if (d > 3.5 && d < best && d < 12) { best = d; K.tg = o; K.tid = o.id; }
      }
      if (K.k === 'prey' && !K.tg) K.k = 'ahead';
      K.gt = K.k === 'player' ? 0.75 + 0.55 * Math.random() : K.st ? 1.0 + 0.5 * Math.random() : K.k === 'prey' ? 1.0 + 1.1 * Math.random() : 1.4 + 1.9 * Math.random();
    }
    if (K.tg && (!K.tg.active || K.tg.id !== K.tid || preyAt(m, K.tg) < 2.6 || Math.abs(PA) > 1.15)) { K.tg = null; K.k = 'ahead'; }
    if (K.k === 'player') {                                                       // 瞄玩家：頭不轉到正對著鏡頭（剩下的角度用眼睛看），側著臉斜眼看過來
      d = lookAngle(m); o = Math.abs(d); o = m.yaw + (d < 0 ? -1 : 1) * (o < 0.4 ? o : 0.4 + (o - 0.4) * 0.72); d = Math.hypot(SG.cam.position.x - m.x, SG.cam.position.z - m.z);
      K.P.set(m.x + Math.sin(o) * d, SG.cam.position.y * 0.7, m.z + Math.cos(o) * d);
    }
    else if (K.tg) K.P.set(K.tg.x, 0.9 * (K.tg.size || 1) + K.tg.y, K.tg.z);
    else K.P.set(m.x + Math.sin(m.yaw + K.ox) * 14, (3.6 + K.oy) * (m.size || 1), m.z + Math.cos(m.yaw + K.ox) * 14);
    return K;
  }

  var F0 = {}, AIMF = new V3(), JAWF = 1.0, AOFK = 0.76;                       // 棲在機台上噴火：嘴張多大（弧度）、頭抬多少讓火從上下顎中間出去（張得越大要抬越多，下顎才不會撞到脖子）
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
    var N = D === F0 ? newLife() : D.life || (D.life = newLife()), h = D === F0 ? 0 : Math.min(Math.max(0, dt || 0), 0.05), K = !fly && D.mind && !m.showcase ? D.mind : null;
    var crouch0 = 0, rise = 0, low = 0, stomp = 0, leanP = 0, gyF = 0, prd = K ? K.pr : 0, ext = 0, wide = 0, gdF = 0, flapK = 0, cA = 0, cB = 0, cF = 0, cg = 0;
    if (fly) { crouch0 = c01(F.crouch || 0); rise = c01(F.rise || 0); low = c01(F.low || 0); stomp = c01(F.stomp || 0); leanP = F.lean || 0; gyF = Math.max(0, F.gy || 0); prd = c01(F.pride || 0); ext = c01(F.ext || 0); wide = c01(F.wide || 0); gdF = c01(F.gd || 0); flapK = c01(F.flap || 0); cg = (1 - sm(0, 1, fire)) * perch; cA = sm(0, 0.40, F.chg || 0) * cg; cB = sm(0.28, 0.95, F.chg || 0) * cg; cF = sm(0.84, 0.99, F.chg || 0) * cg; }      // F.chg = 蓄力走到哪裡（0 → 1）
    if (fly && F.thud) { N.bF[1] -= F.thud; N.bH[1] -= F.thud * 0.85; F.thud = 0; }
    if (!N.on) { N.bp = t * 1.15; N.pr[0] = prd; }
    spr(N.pr, 0, prd, 3.4, 0.85, h); var pr = N.pr[0];
    var sUp = sm(0, 0.5, slam) * (1 - sm(0.5, 1, slam)), sDn = Math.max(gdF, sm(0.5, 1, slam));
    wide = Math.max(wide, sDn * (1 - perch));
    var gP = perch, gD = sDn * (1 - gP), aw = air * (1 - gP) * (1 - sDn);       // 三種「在地上」：站、砸地後伏低（gD）、蹲在平台上（gP）；aw = 在空中
    var die = m.dieK > 0 ? m.dieK : 0, dP = fly && gP > 0 ? 1 : 0;              // dP = 死在平台上
    var kick = m.kick > 0 ? m.kick : 0;
    // 重力方向（模型座標）：整隻被表演轉過（俯仰、側傾）時，垂著的腿與尾巴要順著真正的「下」
    var g = inst.group;
    S.up.set(0, 1, 0).applyQuaternion(QI.copy(g.quaternion).invert());
    S.grav.copy(S.up).negate();
    S.qg.setFromUnitVectors(VT.set(0, -1, 0), S.grav);

    // ================= 身體 =================
    // 呼吸：吸得快、吐得慢；剛出過力（噴火、飛行）喘得又快又深，再慢慢平復
    var eff = fly ? Math.max(aw * 0.7, fire, roar) : m.act ? 1 : 0; N.ex += (eff - N.ex) * (1 - Math.exp(-h * (eff > N.ex ? 1.4 : 0.22))); N.bp += h * (1.05 + 1.7 * N.ex);
    var bt0 = N.bp, br = Math.sin(bt0 + 0.42 * Math.sin(bt0)) * (1 + 0.9 * N.ex);
    var awW = Math.max(aw, flapK), fa = amp * awW * (1 - 0.9 * fold), cw = Math.cos(wph), sw = Math.sin(wph);     // fa = 拍翅的力道；awW：起跳時腳還在地上，翅膀已經往下拍了
    N.bob += (aw - N.bob) * (N.on ? 1 - Math.exp(-h * 1.5) : 1); var fb = Math.min(fa, N.bob * amp);                       // 身體被拍翅抬起來：離地之後才慢慢出現
    S.rp.set(0, 0, 0); S.rq.set(0, 0, 0, 1);
    var rx = 0, ry = 0, rzz = 0, yF = 0, rF = 0, pB = 0, bF = 0;
    var aF = ph - PI * 0.5, aH = aF + HLEAD;                                  // 左前、左後腳的相位（0 = 落地）
    if (go > 0) {
      // 走路的重心：肩與臀各自在腳落地後沉一下、撐過去時抬起（前後差半拍，所以軀幹會微微前後搖）；重心移到撐地的那一側
      bF = -0.05 * Math.cos(2 * (aF - 0.5)) * go + N.bF[0];
      var bH = -0.045 * Math.cos(2 * (aH - 0.5)) * go + N.bH[0];
      pB = (bH - bF) / 1.9;
      rootTurn(XAX, pB, BP.hips[1], BP.hips[2]);
      ry += bH - 0.05 * go; rzz += 0.035 * Math.cos(2 * (aF - 1.6)) * go;
      rx = (0.085 * Math.cos(aF - SWC) + 0.085 * Math.cos(aH - SWC)) * go;
    } else if (N.on) { bF = N.bF[0]; ry += N.bH[0]; rootTurn(XAX, SG.clamp((N.bH[0] - N.bF[0]) / 1.9, -0.2, 0.2), BP.hips[1], BP.hips[2]); }
    spr(N.bF, 0, 0, 8.4, 0.3, h); spr(N.bH, 0, 0, 7.6, 0.32, h);
    // 站著不動也不是定格：每隔幾秒把重心換到另一邊
    if ((N.shT -= h) <= 0) { N.shT = 1.8 + 2.4 * Math.random(); N.shG = (N.shG > 0 ? -1 : 1) * (0.45 + 0.55 * Math.random()); }
    var stand = fly ? gP + gD * 0.5 : 1 - go; spr(N.sh, 0, N.shG * stand, 2.1, 0.9, h); var shf = N.sh[0];
    rx += 0.085 * shf + 0.16 * leanP * gP; if (shf || leanP) rootTurn(ZAX, 0.03 * shf + 0.09 * leanP * gP, 0.4, 0);
    // 昂首：前胸抬高、四肢撐直。起飛前的蹲伏：整隻往下壓、重心往後坐
    if (!fly) { ry += 0.085 * pr; rootTurn(XAX, -0.06 * pr, LH[0][1], LH[0][2]); }
    // 起跳：身體從最低的地方一路加速往上，直到四條腿蹬直（ext = 1）；胸口先抬、後腿最後離地。砸地後的蹲伏站得比較開、壓得比較低（wide）
    if (crouch0 > 0) { ry -= lerp(0.66, 0.95, wide) * crouch0; rzz -= 0.16 * crouch0; rootTurn(XAX, 0.05 * crouch0, LH[0][1], LH[0][2]); }
    if (ext > 0) { ry += lerp(0.18, 0.28, wide) * ext; rzz += 0.10 * ext; rootTurn(XAX, -0.24 * ext, LH[0][1], LH[0][2]); }
    // 飛行：身體被每一下往下拍抬起來（比翼根慢一點），上拍時往下沉；胸口跟著起伏
    ry += -lerp(0.13, 0.3, hov) * Math.cos(wph - 0.55) * fb;
    rootTurn(XAX, (-lerp(0.035, 0.075, hov) * Math.sin(wph - 0.2) * fb) + 0.012 * Math.sin(t * 0.7) * aw, BODY_C[1], BODY_C[2]);
    // 蹲在平台上：後半身坐低、前半身略高；砸地：整隻壓低、胸口更低
    var idle = Math.sin(t * 0.8 + seed * 5);
    ry += (-0.86 + 0.02 * br + 0.3 * rise + 0.07 * pr - 0.14 * low) * gP - (0.55 * (1 - crouch0) + 0.32 * c01(F && F.imp || 0)) * gD;
    rootTurn(XAX, (-0.15 - 0.2 * rise - 0.05 * pr + 0.11 * low) * gP + (0.06 * (1 - crouch0) + 0.05 * c01(F && F.imp || 0)) * gD + 0.1 * sUp, LH[0][1], LH[0][2]);
    rzz += (0.12 - 0.12 * rise + 0.1 * low - 0.62 * sm(0, 0.6, fire)) * gP - 0.38 * cA - 0.26 * cB;
    // 蓄力：整隻往後坐、胸口抬起來；憋住的時候越抖越厲害
    if (cA > 0) { ry += -0.20 * cA + 0.17 * cB + 0.006 * cB * Math.sin(t * 47); rx += 0.012 * cB * Math.sin(t * 39 + 1); rootTurn(XAX, -0.06 * cA - 0.07 * cB, LH[0][1], LH[0][2]); }
    // 骨盆與肩帶：跟著各自那一對腳轉（腳往前伸的那一側往前送、懸空的那一側往下垂），中間的差由脊椎扭過去
    var yH = 0.135 * Math.cos(aH - 0.2) * go, rH = 0.075 * Math.cos(aH - SWC) * go + 0.05 * shf;
    yF = 0.115 * Math.cos(aF - 0.2) * go; rF = 0.07 * Math.cos(aF - SWC) * go - 0.03 * shf;
    B.hips.rotation.y = yH; B.hips.rotation.z = rH;
    B.spine.rotation.y = (yF - yH) * 0.5; B.spine.rotation.x = 0; B.spine.rotation.z = (rF - rH) * 0.5;
    B.chest.rotation.y = (yF - yH) * 0.5; B.chest.rotation.z = (rF - rH) * 0.5;
    B.chest.rotation.x = -0.018 * br - 0.05 * pr - 0.03 * aw * (1 - hov) - 0.04 * Math.sin(wph + 0.3) * fa - 0.1 * inh + 0.04 * fire - 0.08 * roar + 0.1 * sUp + 0.06 * gD;
    B.spine.rotation.x += -0.02 * aw + 0.03 * Math.sin(wph - 0.9) * fa + 0.08 * hov * aw - 0.06 * inh + 0.12 * sUp + 0.05 * gD + 0.1 * gP;
    if (gP > 0 && fly && m.data.fly.hold) { var tw0 = m.data.fly.hold[0][3] * gP * (1 - 0.5 * die); B.spine.rotation.y += 0.12 * tw0; B.chest.rotation.y += 0.18 * tw0; }     // 扣著平台邊緣：胸口轉向邊緣那一面
    B.hips.rotation.x = 0.03 * Math.sin(wph - 1.3) * fa + 0.1 * hov * aw + 0.06 * gP;
    var rs = 0.028 * br + 0.075 * inh - 0.02 * fire + 0.03 * roar + 0.02 * Math.max(0, -sw) * fa + 0.03 * cA + 0.055 * cB;
    B.chest.rotation.x -= 0.05 * cA + 0.05 * cB;
    B.ribs.scale.set(1 + rs, 1 + rs * 1.25, 1 + rs * 0.6);
    // 咆哮、噴火：全身發抖
    var shud = (roar * 0.7 + fire * 0.35 + cB * 0.8) * Math.sin(t * 43 + seed * 9) + roar * 0.4 * Math.sin(t * 29.3);
    B.chest.rotation.z += 0.006 * shud; B.spine.rotation.y += 0.004 * shud;

    // ================= 脖子與頭 =================
    for (i = 0; i < 7; i++) { nx[i] = NPOSE.walk[i] * (fly ? 0.4 : 1); ny[i] = 0; }
    if (!fly) mixA(nx, NPOSE.proud, 0.34 + 0.66 * pr);                          // 貴族的架子：平常走路就挺著脖子、下巴微收
    if (aw > 0) { mixA(nx, NPOSE.cruise, aw * (1 - hov)); mixA(nx, NPOSE.hover, aw * hov); mixA(nx, NPOSE.dive, aw * fold); }
    mixA(nx, NPOSE.flare, flare * (1 - gP)); mixA(nx, NPOSE.slamUp, sUp); mixA(nx, NPOSE.slamDn, gD); mixA(nx, NPOSE.perch, gP);
    if (fly) { mixA(nx, NPOSE.crouch, crouch0); mixA(nx, NPOSE.proud, pr * 0.8 * (1 - aw) * (1 - gP)); mixA(nx, NPOSE.regal, (0.45 + 0.55 * pr) * gP); }
    mixA(nx, NPOSE.fire, fire * 0.85 * (1 - gP)); mixA(nx, NPOSE.spew, sm(0, 0.6, fire) * gP); mixA(nx, NPOSE.roar, roar * 0.9 * (1 - gP)); mixA(nx, NPOSE.bellow, roar * gP); addA(nx, NPOSE.inhale, inh * (1 - 0.6 * fire) * (1 - gP)); mixA(nx, NPOSE.coil, inh * (1 - fire) * gP * (F && F.chg > 0 ? 0.62 * cA + 0.38 * cB : 1)); if (cF > 0) { nx[0] -= 0.05 * cF; nx[1] -= 0.05 * cF; nx[6] -= 0.05 * cF; }
    var look = 0, jaw = -0.07 + 0.08 * Math.pow(Math.max(0, Math.sin(t * 0.55 + seed * 4)), 6);
    if (!fly) {
      // 走路：S 形頸隨步伐擺動；不時轉頭看向鏡頭
      look = K ? 0 : lookAngle(m) * (0.55 + 0.45 * Math.sin(t * 0.21 + seed * 9));                 // 有 mind 的時候由 gaze 決定看哪裡
      for (i = 0; i < 7; i++) ny[i] = look * [0.08, 0.14, 0.17, 0.17, 0.15, 0.14, 0.15][i] - yF * [0.05, 0.1, 0.17, 0.2, 0.2, 0.18, 0.1][i] + 0.035 * Math.sin(aF - 0.7 - i * 0.55) * go * (1 - i / 9);
      // 頭抵銷身體的起伏與俯仰（慢半拍），所以是脖子在吸收步伐、頭幾乎平穩地往前送
      // 每踏一步，脖根跟著往前壓、再抬回來（大型四足動物的點頭）
      var nod = Math.cos(2 * (aF - 0.75)) * go;
      nx[0] += 0.5 * bF + 0.016 * br + 0.05 * nod; nx[1] += 0.3 * bF + 0.035 * nod; nx[3] -= 0.35 * bF; nx[4] -= 0.35 * bF + 0.03 * nod; nx[5] -= 0.045 * nod;
      nx[2] -= 0.4 * pB; nx[5] -= 0.4 * pB; nx[6] += 0.022 * Math.cos(2 * (aF - 1.1)) * go;
      ny[6] += 0.05 * Math.sin(t * 0.5); nx[6] += 0.03 * Math.sin(t * 0.4);
    } else {
      // 飛行、棲息：頭抵銷身體的起伏；棲著時慢慢左右張望
      var calm = 1 - Math.max(fire, roar, inh * 0.6), scan = F.look ? 0 : Math.sin(t * 0.37 + seed * 7) * 0.5 + Math.sin(t * 0.23 + seed * 3) * 0.3;
      for (i = 0; i < 7; i++) {
        nx[i] += 0.022 * Math.sin(wph - 0.5 - i * 0.32) * fa * (i < 4 ? 1 : -0.9) + 0.012 * Math.sin(t * 0.9 - i * 0.4) * calm;
        ny[i] = (0.11 * gP + 0.05 * aw * hov + 0.04 * (1 - aw - gP)) * scan * calm * (0.6 + 0.12 * i) + 0.01 * Math.sin(t * 0.6 + i * 0.7);
      }
      nx[6] += 0.03 * Math.sin(t * 0.47 + seed * 2) * calm;
    }
    // 咆哮：頭左右甩一下；噴火：整條脖子繃著微微顫
    ny[4] += 0.05 * roar * Math.sin(t * 2.6); ny[6] += 0.06 * roar * Math.sin(t * 2.6 - 0.7);
    nx[6] += 0.012 * shud; ny[6] += 0.01 * (roar + fire) * Math.sin(t * 37.1);
    jaw = lerp(jaw, 0.28, inh * (1 - fire)); if (cA > 0) jaw = lerp(jaw, 0.16 + 0.42 * cB + 0.02 * cB * Math.sin(t * 37), Math.max(cA, inh * (1 - fire))); jaw = lerp(jaw, lerp(0.74, JAWF, gP) + 0.03 * Math.sin(t * 31), fire); jaw = lerp(jaw, 0.86 + 0.04 * Math.sin(t * 23), roar);
    jaw += 0.5 * jawX * (1 - gP * fire);

    // ================= 尾巴 =================
    for (i = 0; i < NT; i++) {
      tx[i] = 0.015 * Math.sin(t * 0.7 - i * 0.5);
      ty[i] = -(0.06 + 0.022 * i) * Math.cos(aH - 0.2 - i * 0.5) * go + (0.045 + 0.008 * i) * Math.sin(t * 0.5 - i * 0.45 + seed * 3);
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
    WG.sway = 0.018 * br; WG.dip = 0.35 * bF;
    for (i = 0; i < 7; i++) WG.air[i] = 0;
    if (awW > 0) { mixA(W, WPOSE.glide, awW * (1 - hov)); mixA(W, WPOSE.hover, awW * hov); mixA(W, WPOSE.dive, aw * fold); }
    // 砸地：身體一碰地就停住，翅膀慢一點才拍到地上（不能一幀就從上面跳到下面）
    var wsl = slam;
    if (fly && D.wsl !== undefined && slam > D.wsl) wsl = D.wsl + (slam - D.wsl) * (1 - Math.exp(-Math.max(0, dt || 0) * 15));
    if (fly) D.wsl = wsl;
    mixA(W, WPOSE.slamUp, sm(0, 0.5, wsl)); mixA(W, WPOSE.slamDn, sm(0.5, 1, wsl) * (1 - gP)); mixA(W, WPOSE.perch, gP); mixA(W, WPOSE.flare, flare);
    if (!fly) mixA(W, WPOSE.mantle, 0.62 * sm(0.45, 1, pr)); else mixA(W, WPOSE.launch, crouch0 * (1 - flapK));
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
      W[0] += (0.1 * inh - 0.06 * fire) * gP + 0.07 * cB; W[1] += 0.13 * cA + 0.12 * cB + 0.014 * cB * Math.sin(t * 36) + (0.2 * inh - 0.16 * fire + 0.012 * Math.sin(t * 33) * fire) * gP;
      W[3] += (-0.12 * inh + 0.2 * fire) * gP - 0.08 * cB; W[4] += (0.1 * inh - 0.1 * fire) * gP;
      W[0] += (0.16 * rise + 0.08 * pr) * gP; W[1] += (0.34 * rise + 0.17 * pr - 0.1 * low) * gP; W[2] += (0.32 * rise + 0.12 * pr) * gP;
    }

    // ================= 地面的特殊動作：四隻腳撐在地上噴火（參考科莫多巨蜥、獅子威嚇：頭低、肩高、前腿站開） =================
    //   時間軸（k = actT）：0–.27 吸氣：重心往後坐、脖子後收、雙翼舉起，後面那隻前腳提起來 → .27–.33 往前重重踏下去、五爪張開
    //   → .35 胸口壓低、脖子甩出去噴火（後座力把身體往後頂）→ 邊噴邊掃：頭掃向哪邊，重心就壓在另一邊的前腿，那邊的手肘彎得比較深
    //   → .80 收火、撐起身體 → .90 踏出去的那隻腳收回來
    var brace = 0, lunge = 0, kA = 0, swA = 0, stepA = 0;                       // brace = 作勢的總量（翅膀、視線用）、lunge = 胸口壓低、前腿撐住、stepA = 往前踏的那隻腳現在踏出去多少
    if (!fly && m.act === 1) {
      var k = m.actT, alive = 1 - sm(0, 0.4, die);
      var pull = sm(0.08, 0.27, k) * (1 - sm(0.29, 0.365, k)) * alive, fr = sm(0.31, 0.38, k) * (1 - sm(0.79, 0.89, k)) * alive;
      var gat = sm(0.03, 0.25, k) * (1 - sm(0.275, 0.36, k)) * alive, rec = sm(0.35, 0.39, k) * (1 - sm(0.39, 0.6, k)) * alive, lead = D.lead || -1;      // gat = 往後坐、蓄力；rec = 後座力
      var swp = Math.sin((sm(0.36, 0.84, k) - 0.5) * 2.2), swL = Math.sin((sm(0.33, 0.8, k) - 0.5) * 2.2);          // 胸口先轉、頭後到
      brace = sm(0.05, 0.25, k) * (1 - sm(0.84, 0.97, k)) * alive; lunge = sm(0.285, 0.375, k) * (1 - sm(0.79, 0.94, k)) * alive;
      // 往前踏的是比較後面的那隻前腳
      if (D !== F0 && (D.lead === undefined || k < 0.03)) D.lead = lead = Math.cos(aF - SWC) > 0 ? -1 : 1;
      stepA = sm(0.10, 0.315, k) * (1 - sm(0.90, 0.985, k)) * alive;
      if (D !== F0 && D.stompK < 0.325 && k >= 0.325 && N.on) { N.bF[1] -= 2.6; N.bH[1] -= 0.7; }                       // 踏下去的那一下：肩膀往下一沉
      D.stompK = k;
      rootTurn(XAX, -0.13 * gat + 0.075 * lunge - 0.035 * rec, LH[0][1], LH[0][2]);
      ry += -0.10 * gat - 0.34 * lunge; rzz += -0.30 * gat + 0.16 * lunge - 0.13 * rec + 0.012 * Math.sin(t * 37) * fr;
      rx += -lead * 0.13 * sm(0.03, 0.13, k) * (1 - sm(0.25, 0.33, k)) * alive;                                       // 提起一隻腳之前，重心先移到另一隻腳
      B.spine.rotation.x += -0.05 * gat + 0.05 * lunge; B.chest.rotation.x += -0.07 * gat - 0.1 * pull + 0.09 * lunge - 0.04 * rec;
      // 頭掃過去，重心壓在另一側的前腿：胸口平移、往那一側傾
      B.spine.rotation.y += lead * 0.07 * swL * fr; B.chest.rotation.y += lead * 0.10 * swL * fr; rx -= lead * 0.15 * swL * fr; B.chest.rotation.z += lead * 0.05 * swL * fr + 0.008 * Math.sin(t * 39) * fr;
      addA(nx, NPOSE.inhale, pull); mixA(nx, NPOSE.fire, fr * 0.8);
      nx[0] -= 0.10 * lunge; nx[1] -= 0.06 * lunge; nx[5] -= 0.03 * rec; nx[6] -= 0.05 * rec;
      jaw = lerp(jaw, 0.25, pull) + 0.68 * fr;
      kA = k;
      if (D.fireAim) { aim = D.fireAim; aimW = fr; }
      else if (D !== F0 && !m.showcase) { var fa1 = m.yaw + (D.lead || -1) * (0.5 * swp) + 0.22 * lookAngle(m), fr1 = (7.4 + 2.4 * sm(0.36, 0.7, k)) * (m.size || 1); aim = AIMF.set(m.x + Math.sin(fa1) * fr1, 0.5 + 0.3 * Math.sin(t * 3.1), m.z + Math.cos(fa1) * fr1); aimW = 0.86 * sm(0.30, 0.405, k) * (1 - sm(0.78, 0.92, k)) * alive;
        if (K) K.P.set(aim.x, lerp(0.5, 3.0 * (m.size || 1), 1 - sm(0.27, 0.40, k) * (1 - sm(0.74, 0.9, k))), aim.z); }          // 視線一路跟著要噴的方向：吸氣時先盯住，噴完從那裡再抬起來，中間不用甩頭
      else for (i = 0; i < 7; i++) ny[i] += (0.05 * swL + 0.07 * swp + 0.027 * lookAngle(m)) * fr + 0.004 * Math.sin(t * 34 + i) * fr;
      for (i = 0; i < 7; i++) ny[i] -= look * [0.08, 0.14, 0.17, 0.17, 0.15, 0.14, 0.15][i] * brace;
      // 尾巴平衡：胸口壓低時往上舉，頭往哪邊掃、尾巴慢半拍往另一邊
      for (i = 0; i < NT; i++) { tx[i] += [0.13, 0.09, 0.06, 0.03, 0.01, 0, -0.01, -0.02][i] * lunge; ty[i] -= (D.lead || -1) * 0.06 * Math.sin((sm(0.38 + 0.015 * i, 0.88, k) - 0.5) * 2.2) * fr; }
      // 翅膀：翼根先抬、再張開、外翼最後甩開；噴出的瞬間往前壓一下；落地時先張著緩衝再收
      var wa = WPOSE.act, wo = sm(0.09, 0.29, k) * (1 - sm(0.85, 0.985, k)) * alive, wr = sm(0.05, 0.24, k) * (1 - sm(0.87, 1, k)) * alive, wh = sm(0.17, 0.36, k) * (1 - sm(0.8, 0.95, k)) * alive;
      W[0] = lerp(W[0], wa[0], wo); W[1] = lerp(W[1], wa[1], wr); W[2] = lerp(W[2], wa[2], wo); W[3] = lerp(W[3], wa[3], wo); W[4] += (wa[4] - W[4]) * wh - 0.22 * wo * (1 - wh); W[5] += (wa[5] - W[5]) * wh; W[6] *= 1 - wr;
      var beat = hump(0.29, 0.5, k), brake = hump(0.75, 0.93, k);
      W[1] += (-0.2 * beat + 0.16 * brake + 0.06 * Math.sin(t * 2.1)) * wo; W[3] += 0.12 * beat * wo; W[4] += (0.06 * Math.sin(t * 2.1 - 0.9) - 0.12 * brake) * wo;
      for (i = 0; i < 4; i++) WG.curl[i] = W[5] * (1 - c01(W[6])) + (-0.3 * wo * (1 - wh) + 0.14 * beat + 0.05 * Math.sin(t * 2.1 - 1.5 - 0.2 * i)) * wo;
      swA = lead * swL * fr; rs = 0.07 * pull; B.ribs.scale.x += rs; B.ribs.scale.y += rs * 1.25;
      if (inst.glow) inst.glow.value = 1 + 1.2 * pull + 1.8 * fr;
    } else if (inst.glow) inst.glow.value = 1 + 1.5 * inh + (1.7 + 0.35 * Math.sin(t * 31)) * cB + (2.2 + 0.4 * Math.sin(t * 27)) * fire + 0.8 * roar;
    // ---- 受擊：脖子往後一縮 ----
    if (kick > 0) { nx[0] -= 0.1 * kick; nx[1] -= 0.08 * kick; nx[2] -= 0.05 * kick; nx[6] -= 0.12 * kick; B.chest.rotation.x -= 0.04 * kick; W[1] += 0.08 * kick * (aw + gP); }

    // ================= 死亡 =================
    var buck = 0, fall = 0, limp = 0, side = seed < 0.5 ? -1 : 1;
    if (die > 0) {
      var ag = sm(0, 0.055, die) * (1 - sm(0.13, 0.27, die)); buck = sm(0.05, 0.42, die); fall = sm(0.10, 0.48, die); limp = sm(0.15, 0.50, die);
      mixA(nx, NPOSE.agony, ag); W[0] += 0.22 * ag; W[1] += 0.34 * ag; W[2] += 0.2 * ag; jaw = Math.max(jaw, 0.85 * ag);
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
    chainFK(S.rp, S.rq, B.hips, S.hipsP, S.hipsQ); chainFK(S.hipsP, S.hipsQ, B.spine, S.spineP, S.spineQ); chainFK(S.spineP, S.spineQ, B.chest, S.chestP, S.chestQ);
    feel(N, g, h); neckDyn(N, h, 1 + 0.35 * fire + 0.55 * fire * gP);
    if (!N.on) N.jw[0] = jaw; spr(N.jw, 0, jaw, 21, 0.5, h); jaw = Math.max(-0.075, N.jw[0]);
    for (i = 0; i < NN; i++) { q = B[NK[i][4]]; q.rotation.x = nx[i]; q.rotation.y = ny[i]; }
    B.head.rotation.x = nx[6]; B.head.rotation.y = ny[6]; B.head.rotation.z = die > 0 && !dP ? side * 0.3 * limp : -0.8 * rF;
    B.jaw.rotation.x = Math.min(1.05, jaw);
    for (i = 0; i < NT; i++) { q = B[TP[i + 1][4]]; q.rotation.x = tx[i]; q.rotation.y = ty[i]; }
    tailSim(N, g, B, h, fly && F.gy === undefined && (gP > 0 || air <= 0 && slam <= 0) ? -99 : 0, die > 0 ? 1 - 0.35 * limp : 1);
    // ---- 翅膀：左右各走各的（各自的步伐、呼吸、彈簧） ----
    var tuck = c01(W[6]), alv = 1 - fall, still = gP * (1 - fire) * alv;
    for (j = 0; j < 2; j++) {
      var sd = j ? 1 : -1, P7 = WGS.p, bt = bt0 - 0.5 - j * 0.7;
      for (i = 0; i < 7; i++) { P7[i] = W[i]; WGS.air[i] = WG.air[i]; }
      // 這一側的前腳落地 → 肩膀一沉，翅膀的重量往下墜再彈回來
      var st = aF - j * PI, hit = Math.pow(Math.abs(Math.cos((st - 0.25) * 0.5)), 16) - 0.2, X = springs(D === F0 ? SP0 : (D.wsp || (D.wsp = [{}, {}]))[j], D === F0 ? 0 : dt || 0, 0.105 * hit * go + SG.clamp(-0.007 * N.la.y, -0.25, 0.25), P7[1]);
      if (D === F0) { X[0] = X[1] = X[2] = 0; X[3] = P7[1]; }
      var d0 = X[0], d1 = X[1] - X[0], d2 = X[2] - X[1], ro = SG.clamp((X[3] - P7[1]) * (1 - tuck) * (1 - 0.7 * fa), -0.45, 0.45);
      // 每隔幾秒抖一下、重新收好；左右錯開
      var cy1 = (t / (gP > 0 ? 6.5 : 7.5) + seed * 3 + j * 0.37) % 1, ruf = hump(0, 0.17, cy1) * alv * (fly && gP <= 0 ? 0 : 1) * (1 - brace) * (1 - roar), shk = ruf * Math.sin(cy1 * 95);
      P7[6] -= 0.24 * ruf * tuck;
      WGS.sway = WG.sway + 0.6 * d0 + 0.05 * ruf + 0.012 * shk + 0.02 * Math.sin(st - 0.9) * go;
      WGS.dip = WG.dip + 1.0 * d0 - 0.05 * ruf + 0.012 * br * (j ? 1 : 0.7);
      WGS.fore = 1.5 * d1 - 0.1 * ruf + 0.012 * Math.sin(bt);
      // 站在機台上：吸吐一次，翅膀從翼根到指尖依序撐開、放鬆
      var own = Math.sin(t * 0.63 + j * 2.3 + seed * 6);
      P7[0] += (0.045 * Math.sin(bt) + 0.03 * own - 0.09 * ruf) * still; P7[1] += (0.07 * Math.sin(bt + 0.3) + 0.05 * own * sd + 0.12 * ruf + 0.02 * shk) * still + own * brace * 0.02;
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
      for (i = 0; i < 7; i++) WGS.air[i] += (-0.7 + 0.75 * Math.sin(t * 1.9 - 0.75 * i - j * 1.1) + 0.2 * Math.sin(t * 4.3 - 1.4 * i)) * (still + 0.6 * brace * alv) + 6 * d2 * tuck;
      wingPose(B, sd, WGS);
      membranePose(B, sd, WGS.air);
    }

    // ================= 腿（IK） =================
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
        TA.p.set(L.s * nxp + vx * stS * G.f, nyp + (fore ? 0.014 : 0.007) + soleNeed(L.sole, tilt, c1, c2) + (fore ? 0.3 : 0.2) * lift, nzp + vz * stS * G.f);
        TA.mh.set(0, Math.cos(lean), -Math.sin(lean));
        T.tense = G.st >= 0 ? 0.6 * hump(-0.2, 1, G.st) * go : 0;
        T.grip = tilt; T.c1 = c1; T.c2 = c2; T.spread = (0.07 * sm(0, 0.12, u) * (1 - peel) - 0.3 * peel * (1 - reach)) * up1;
        T.p.copy(TA.p); T.mh.copy(TA.mh);
        if (fore) T.sho.set(0, (0.055 * hump(-0.1, 1.05, G.st < 0 ? -1 : G.st) - 0.02 * lift) * go, 0.11 * G.f * go);
        if (h > 0 && N.on && u < N.u[j] - 0.5 && go > 0.2) { if (fore) N.bF[1] -= 0.5 * go; else N.bH[1] -= 0.42 * go; }                  // 這隻腳剛踩下去：重量壓上來
        N.u[j] = u;
      } else {
        if (wide > 0) mixT(T, fore ? groundT(TA, L, 1.02, nyp, 1.5, 0.85, 0.95, 0.4, 0) : groundT(TA, L, 0.98, nyp, -1.0, 0.8, 0.75, 0.3, 0), wide);      // 砸地後：四肢深蹲撐在地上，肘與膝往外張；起跳時腳釘在同一個地方
        if (gyF > 0) T.p.y -= gyF;                                                  // 剛離地：腳還往原來的地面伸，腿一路蹬到直
        if (ext > 0 || gyF > 0) { T.soft = fore ? 0.28 : 0.16; T.grip = Math.max(T.grip, 0.75 * sm(0.55, 1, ext), Math.min(1, gyF * 1.3)); T.c1 = -0.5 * T.grip * (1 - sm(0, 0.5, gyF)); }      // 腳跟先起來，趾最後離地
      }
      // ---- 噴火：前腳撐地 ----
      if (!fly && kA > 0 && alive > 0) {
        if (fore) {
          var ld = L.s === (D.lead || -1), on = sm(0.31, 0.335, kA);
          if (ld) {
            // 提起來：手腕先離地、放鬆垂著（指尖最後離開）→ 往前伸的時候手腕翹起、五爪張開 → 整掌拍在地上
            var hi = sm(0.07, 0.21, kA) * (1 - Math.pow(sm(0.255, 0.325, kA), 1.6)) * alive, rl = sm(0.05, 0.13, kA) * (1 - sm(0.15, 0.24, kA)) * alive, op = sm(0.16, 0.26, kA) * (1 - sm(0.31, 0.335, kA)) * alive, bk = hump(0.90, 0.985, kA) * alive;
            T.p.x = lerp(T.p.x, L.s * (nxp + 0.17), stepA); T.p.z = lerp(T.p.z, nzp + 0.42, stepA); T.p.y += 0.74 * hi + 0.13 * bk;
            T.grip = lerp(T.grip, 0.62, rl) - 0.42 * op + 0.35 * bk; T.c1 = lerp(T.c1, 0.1, rl) - 0.06 * op - 0.2 * bk; T.c2 = lerp(T.c2, 0.42, rl) + 0.12 * op; T.spread += 0.42 * op; T.sho.set(0, 0.05 * hi, 0.12 * stepA);
          } else { T.p.x += L.s * 0.05 * lunge; T.sho.set(0, 0.06 * gat, 0); }
          // 撐住：手肘往外頂、指節拱起來、爪尖扣進地面；重心壓過來的那一側更用力
          var ldw = c01(0.55 - 0.45 * L.s * swA) * lunge * (ld ? on : 1);
          T.pole.x += L.s * 0.42 * lunge; T.out += 0.10 * lunge; T.c1 -= 0.10 * ldw; T.c2 += 0.30 * ldw; T.spread += (0.10 + 0.12 * ldw) * lunge; T.tense = Math.max(T.tense, 0.85 * ldw);
          T.sho.y += 0.05 * ldw;                                                    // 撐住的那一側，肩胛往上頂
          for (i = 0; i < 4; i++) T.fc[i] += 0.02 * Math.sin(t * 27 + i * 1.7 + j * 2) * ldw;
        } else { T.pole.x += L.s * 0.18 * lunge; T.c1 -= 0.06 * lunge; T.c2 += 0.2 * lunge; T.tense = Math.max(T.tense, 0.5 * lunge); }
      }
      if (fly) {
        var awL = gyF > 0 ? aw * (fore ? sm(0.2, 2.4, gyF) : sm(0.5, 3.4, gyF)) : aw;
        // ---- 空中：往前飛時四肢收起來貼著身體；懸停時順著重力垂下；跟著拍翅慢半拍晃 ----
        if (awL > 0) {
          if (fore) { claws(bodyT(TA, L, pp, pq, 0.14, -0.9 + 0.04 * lagL, 0.55 - 0.05 * lagL, 0, 0, 1, 0, 1.25, 0), 0.25, 0.5, -0.25, 0.6); claws(bodyT(TB, L, pp, pq, 0.30, -1.6, 0.5 + 0.08 * lagL, 0, 0, 1, -0.05, 0.8, 0.75), 0.12, 0.45, 0, 0.6); }
          else { bodyT(TA, L, pp, pq, 0.12, -0.7 + 0.05 * lagL, -1.75, 0, 0.2, 0.98, 0.2, 0.6, 0); bodyT(TB, L, pp, pq, 0.14, -2.0, -0.1 + 0.12 * lagL, 0, 0.8, -0.6, 0.2, 0.4, 0.75); claws(TA, 0.22, 0.45, -0.25, 0.5); claws(TB, 0.26, 0.5, -0.25, 0.5); }          // 懸空的腳趾也是放鬆微彎，不是攤平張開
          mixT(TA, TB, hov * (1 - fold));
          mixT(T, TA, awL);
          // 空中吸氣、噴火：前腳收在肩膀正前方、手腕放鬆垂下、爪子半握，噴的時候跟著後座力繃一下；左右錯開慢慢晃
          // 手掌跟著前臂走：手肘往外撐、手腕往胸口收就會變成內八，所以手肘貼著身側（po 小於 0）、手腕比手肘再外面一點
          var fw = awL * (1 - fold) * Math.max(fire, 0.8 * inh);
          if (fw > 0) {
            var ff = c01(fire), lo = L.s < 0 ? 0 : 1, qd = Math.sin(t * 1.7 + 2.2 * lo), qd2 = Math.sin(t * 1.7 + 2.2 * lo - 0.9), jt = 0.02 * ff * Math.sin(t * 31 + j * 2);
            if (fore) claws(bodyT(TA, L, pp, pq, 0.29 + 0.02 * qd2, -1.10 - 0.10 * lo + 0.05 * lagL + 0.03 * qd, 0.62 + 0.12 * lo - 0.05 * lagL, 0, 0, 1, -0.08, 0.98 + 0.10 * qd2, 0.35), 0.42 + 0.08 * ff + jt, 0.78 + 0.10 * ff + 0.04 * qd2, -0.30, 0.45);
            else { bodyT(TA, L, pp, pq, 0.13, -1.72 + 0.06 * qd, -0.62 + 0.16 * lo + 0.10 * lagL, 0, 0.62, -0.78, 0.25, 0.55 + 0.06 * qd2, 0.55); claws(TA, 0.34, 0.62 + 0.03 * qd2, -0.3, 0.4); }
            TA.tense = 0.3 * ff; mixT(T, TA, fw);
          }
        }
        // ---- 降落前：四肢往下、往前伸，爪張開 ----
        if (flare > 0) mixT(T, fore ? claws(bodyT(TA, L, pp, pq, 0.4, -1.7, 0.95, 0, 0, 1, 0.1, 0.12, 0.6), 0.02, 0.24, 0.4, 0.25) : bodyT(TA, L, pp, pq, 0.2, -2.2, 0.5, 0, 0.7, -0.71, 0.3, -0.45, 0.6), flare * (1 - gP) * (1 - gD));
        // ---- 砸地前：前腿打直往下砸，後腿收在後面 ----
        if (sUp > 0 && !gdF) mixT(T, fore ? claws(bodyT(TA, L, pp, pq, 0.34, -1.95, 0.6, 0, 0, 1, 0.12, 0, 0), 0.02, 0.24, 0.4, 0.2) : bodyT(TA, L, pp, pq, 0.18, -1.3, -1.2, 0, 0.5, 0.86, 0.35, 0.3, 0), sUp);
        // ---- 蹲在平台上：後腳收到身體底下、膝往外張；前爪往前扣住平台前緣 ----
        if (gP > 0) mixT(T, perchT(TA, L, j, nyp, F, t, Math.max(fire, roar, 0.95 * cB, c01(F.clench || 0), c01(kick)), 1 - limp), gP);
        if (gP > 0 && fore) {
          var in1 = F.hold ? (F.hold[0][0] > F.hold[1][0] ? 1 : 0) : 0, rz = sm(0.12 + (j === in1 ? 0 : 0.14), 0.8 + (j === in1 ? 0 : 0.14), rise) * gP * (1 - limp), qa = Math.sin(t * 1.6 + j * 2.1);
          if (rz > 0) mixT(T, fingers(claws(hand(armT(TA, L, pp, pq, 0.56 + 0.05 * qa, 1.36 + 0.05 * qa, 0.55 + 0.22 * j - 0.06 * qa, 0.1, 0.5, 0.5), L, 0.22 + 0.06 * qa, 0.42 + 0.05 * qa, 0.12), 0, 0.26, 0.5, 0.2), 0.27, 1, 1, 1, 1, t, 1.9 * j, 0.07), rz);
          if (stomp > 0 && j === in1) { T.p.y += 1.15 * stomp; T.p.z += 0.34 * stomp; T.c1 -= 0.25 * stomp; T.c2 *= 1 - 0.7 * stomp; T.spread += 0.35 * stomp; T.grip -= 0.35 * stomp; }          // 舉起一隻前爪，等著往機台上跺
        }
      }
      // ---- 死亡（地面）：四肢癱軟收攏 ----
      if (die > 0 && !dP) mixT(T, fore ? claws(bodyT(TA, L, pp, pq, 0.3, -0.75, 0.75, 0, 0, 1, 0.9, 1.1, 0), 0.2, 0.4, 0, 0.6) : bodyT(TA, L, pp, pq, 0.36, -0.7, 0.55, 0, 0.5, -0.86, 0.9, 0.5, 0), buck);
      T.time = t; T.flex = fly ? gP : 1; if (fore && gP > 0) T.soft = Math.max(T.soft, 0.16 * Math.max(cA, fire) * gP);          // 往後坐的時候手臂不要整隻拉到打直，不然一開火手肘會彈一下
      if (fly || die > 0) { solveLeg(B, L, pp, pq, T); if (fly && gP <= 0) offFloor(B, L, pp, pq, T, g); } else solveGround(B, L, pp, pq, T);
    }

    // ================= 瞄準：把嘴對準目標 =================
    if (D !== F0 && !m.showcase) {
      var gk = (K ? 0.84 : fly && F.look ? (F.lookK === undefined ? 1 : F.lookK) * (1 - inh * 0.7) : 0) * (1 - Math.max(fire, roar)) * (1 - sm(0, 0.05, die));
      N.wob[0] = K ? (0.05 * Math.sin(t * 0.83 + seed * 5) + 0.025 * Math.sin(t * 1.9 + seed * 11)) * (1 - brace) : 0; N.wob[1] = K ? 0.03 * Math.sin(t * 1.13 + seed * 3) * (1 - brace) : 0;
      var mug = K ? K.k === 'player' : fly && F.look && F.mug;
      if (!N.on) neckEnd(N, B, g);
      gk = gaze(N, gk > 0.01 ? (K ? K.P : F.look) : null, g.rotation.y, gk, h, K ? mug ? 1.0 : 0.72 : 1.1, mug ? CHIN : 0) * (1 - (aim ? aimW : 0));
      AIMR.N = N; AIMR.k = N.on ? 1 - Math.exp(-h * 11) : 1; AIMR.fire = false;
      if (gk > 0.004) { aimNeck(inst, B, N.gt, gk, N.G.lead); B.head.quaternion.multiply(QT.setFromAxisAngle(ZAX, N.G.tilt[0] * gk)); }
    }
    eyeLight(inst, t, (1 - sm(0.25, 0.8, die)) * (1 - inst.mesh.material.userData.u.uStone.value), c01(Math.max(fire, roar, inh, F && F.chg > 0 ? cB : 0)));
    AIMR.fire = true;
    if (aim && aimW > 0.001) { AOF = gP * (fire * AOFK + (1 - fire) * 0.64 * Math.max(cB, 0.5 * cA)); aimNeck(inst, B, aim, aimW * (1 - limp), 0); AOF = 0; }
    AIMR.N = null;
    if (fire > 0 || roar > 0) {                                                 // 對準之後再加一點點顫動（火柱跟著微微晃）
      B.head.quaternion.multiply(QT.setFromEuler(EU.set(0.008 * fire * Math.sin(t * 33), 0.007 * fire * Math.sin(t * 27.7), 0, 'XYZ')));
    }
    if (die > 0 && !dP && fall > 0) layHead(B, g, 0.16);
    if (D !== F0) { i = fly ? gP > 0 ? 3 : (F.slam || 0) > (N.cr && N.cr.key === 2 ? 0 : 0.97) ? 2 : 1 : 0; carry(N, B, i, i === 1 && N.cr && N.cr.key === 2 ? 0 : [0.3, 0.3, 0.07, 0.12][i], h); neckEnd(N, B, g); N.on = true; }
    regaliaPose(inst, m, dt);
  }
  /* 頭現在的世界位置（下一格算「往哪看」用） */
  function neckEnd(N, B, g) {
    LP.copy(S.chestP); LQ.copy(S.chestQ);
    for (var i = 0; i < 7; i++) { var b = i < NN ? B[NK[i][4]] : B.head; LV.copy(b.position).applyQuaternion(LQ); LP.add(LV); LQ.multiply(b.quaternion); }
    N.hp.copy(LP).multiplyScalar(g.scale.x || 1).applyQuaternion(g.quaternion).add(g.position);
  }

  /* 飾品的擺動（胸章與垂片，一件一根骨頭）：在所有姿勢都定案之後才算，只看骨頭與 inst.group 現在的位置，跟走路、飛行、表演的寫法無關。
   * 每件是一根掛在皮膚上的擺：a = 離開皮膚往外盪、b = 左右晃。受力 = 重力減掉掛點的加速度；背後的皮帶把它往身上拉（pull、tie），平常貼著胸口，跨步、落地、甩身的時候才慢半拍離開再落回去；
   * 底下的皮膚點（HANG 的 q）每幀跟著骨頭算，擺不可以低過它們，不會穿進胸口。第一幀、瞬移、dt = 0：直接停在平衡的位置 */
  var RG = null, RP = new V3(), RV = new V3(), RF = new V3(), RS = new V3(), RQ = new Q4(), RQ2 = new Q4(), RQ3 = new Q4();
  function regaliaBones(M) {
    var need = {}, add1 = function (i) { for (; i >= 0; i = M.bones[i].parent) need[i] = 1; };
    HANG.forEach(function (h) { h.w.concat.apply(h.w, h.q.map(function (q) { return q[1]; })).forEach(function (w) { add1(M.boneIdx[w[0]]); }); }); add1(M.boneIdx.neck1);
    var ids = Object.keys(need).map(Number).sort(function (a, b) { return a - b; }), at = {};
    RG = { list: ids.map(function (i, k) { var b = M.bones[i]; at[b.name] = k; return { n: b.name, par: b.parent < 0 ? -1 : ids.indexOf(b.parent), r: new V3().fromArray(b.pos), p: new V3(), q: new Q4(), s: new V3() }; }), n1: 0 };
    RG.n1 = at.neck1;
    var W = function (l) { return l.map(function (w) { return [at[w[0]], w[1]]; }); }, v = function (a) { return new V3().fromArray(a); };
    RG.hang = HANG.map(function (h) { return { n: h.n, p: v(h.p), w: W(h.w), d: v(h.d), o: v(h.o), x: v(h.x), z: new V3().crossVectors(v(h.d), v(h.x)), L: h.L, big: h.L > 0.3, q: h.q.map(function (q) { return { p: v(q[0]), w: W(q[1]), a: q[2] }; }) }; });
  }
  /* 皮膚上的一點現在在哪（模型座標） */
  function skinAt(p, w, out) {
    out.set(0, 0, 0);
    for (var i = 0; i < w.length; i++) { var b = RG.list[w[i][0]]; out.addScaledVector(RV.copy(p).sub(b.r).multiply(b.s).applyQuaternion(b.q).add(b.p), w[i][1]); }
    return out;
  }
  function regaliaPose(inst, m, dt) {
    if (!RG) return;
    var B = inst.bones, g = inst.group, T = inst.regalia, first = !T, i, j, k, h, t, b, w, n, s = g.scale.y || 1;
    if (!T) T = inst.regalia = RG.hang.map(function () { return { at: new V3(), v: new V3(), acc: new V3(), a: 0, b: 0, va: 0, vb: 0 }; });
    dt = dt > 0 ? Math.min(dt, 0.05) : 0;
    for (i = 0; i < RG.list.length; i++) {
      b = RG.list[i]; w = B[b.n]; b.s.copy(w.scale);
      if (b.par < 0) { b.p.copy(w.position); b.q.copy(w.quaternion); } else { n = RG.list[b.par]; b.p.copy(w.position).applyQuaternion(n.q).add(n.p); b.q.copy(n.q).multiply(w.quaternion); }
    }
    for (i = 0; i < T.length; i++) {
      h = RG.hang[i]; t = T[i]; skinAt(h.p, h.w, RP);
      // 掛點的方向：附近幾根骨頭的平均
      RQ.set(0, 0, 0, 0); n = RG.list[h.w[0][0]].q;
      for (j = 0; j < h.w.length; j++) { b = RG.list[h.w[j][0]].q; k = h.w[j][1] * (b.dot(n) < 0 ? -1 : 1); RQ.set(RQ.x + b.x * k, RQ.y + b.y * k, RQ.z + b.z * k, RQ.w + b.w * k); }
      RQ.normalize();
      // 世界座標的加速度
      RF.copy(RP).multiply(g.scale).applyQuaternion(g.quaternion).add(g.position);
      var wy = RF.y, fresh = first || !dt || RF.distanceToSquared(t.at) > 4 * dt * 60 * s;      // 一幀跑超過 2 公尺 = 換場、瞬移
      if (fresh) { t.v.set(0, 0, 0); t.acc.set(0, 0, 0); if (first || dt) t.at.copy(RF); }
      else { RS.copy(RF).sub(t.at).multiplyScalar(1 / dt); t.at.copy(RF); RV.copy(RS).sub(t.v).multiplyScalar(1 / dt); t.v.copy(RS); if (t.on) t.acc.lerp(RV.clampLength(0, 26), 1 - Math.exp(-dt * 16)); }
      t.on = !fresh;
      RF.set(0, -9.8, 0).sub(t.acc).applyQuaternion(RQ2.copy(g.quaternion).multiply(RQ).invert());
      var fd = RF.dot(h.d), fo = RF.dot(h.o), fx = RF.dot(h.x), lo = -0.04, hi = h.big ? 0.42 : 0.9, tie = h.big ? 14 : 7, pull = h.big ? 6.5 : 3.6, L = h.L * s, ca, sa;
      // 皮膚擋住的角度
      RQ2.copy(RQ).invert();
      for (j = 0; j < h.q.length; j++) {
        skinAt(h.q[j].p, h.q[j].w, RS).sub(RP).applyQuaternion(RQ2); ca = RS.dot(h.d); sa = RS.dot(h.o);
        if (ca > 0.05) lo = Math.max(lo, Math.atan2(sa, ca) - h.q[j].a);          // 比靜止時鼓出來多少，就要抬高多少
      }
      lo = Math.min(lo, 1.2);
      // 伏低、砸地：胸章的下緣不可以盪進地板（地面 y = 0）
      var low = h.big && wy < 1.4 * s, dy = 0, oy = 0;
      if (low) {
        dy = RS.copy(h.d).applyQuaternion(RQ).applyQuaternion(g.quaternion).y * s; oy = RV.copy(h.o).applyQuaternion(RQ).applyQuaternion(g.quaternion).y * s;
        for (; hi > lo && wy + Math.cos(hi) * dy + Math.sin(hi) * oy < 0.02; ) hi -= 0.04;
      }
      hi = Math.max(hi, lo + (low ? 0.01 : 0.05));
      if (fresh && (first || dt)) { t.a = SG.clamp((fo - pull) / (Math.max(0.5, fd) + tie), lo, hi); t.b = SG.clamp(Math.atan2(fx * 0.5, Math.max(3, fd) + 5), -0.4, 0.4); t.va = t.vb = 0; }
      else for (j = dt > 0.02 ? 2 : dt ? 1 : 0, k = dt / (j || 1); j > 0; j--) {
        t.va += ((fo * Math.cos(t.a) - fd * Math.sin(t.a) - tie * t.a - pull) / L - (h.big ? 3.0 : 4.6) * t.va) * k; t.a += t.va * k;
        t.vb += ((fx * 0.5 * Math.cos(t.b) - Math.max(3, fd) * Math.sin(t.b) - 5 * t.b) / L - (h.big ? 3.2 : 4.4) * t.vb) * k; t.b += t.vb * k;
        if (t.b > 0.4) { t.b = 0.4; t.vb *= -0.2; } else if (t.b < -0.4) { t.b = -0.4; t.vb *= -0.2; }
        if (t.a < lo) { t.a = lo; if (t.va < 0) t.va *= -0.18; } else if (t.a > hi) { t.a = hi; if (t.va > 0) t.va *= -0.18; }
      }
      b = B[h.n]; n = RG.list[RG.n1]; RQ3.copy(n.q).invert();
      if (low) { k = 0.02 - wy - Math.cos(t.a) * dy - Math.sin(t.a) * oy; if (k > 0) RP.add(RS.set(0, Math.min(k / s, 0.08), 0).applyQuaternion(RQ2.copy(g.quaternion).invert())); }          // 還是碰到：整塊往上滑一點
      b.position.copy(RP).sub(n.p).applyQuaternion(RQ3);
      b.quaternion.copy(RQ3).multiply(RQ).multiply(RQ2.setFromAxisAngle(h.x, t.a)).multiply(RQ2.setFromAxisAngle(h.z, t.b));
    }
  }

  /* 把嘴對準世界座標 target（火焰就是沿著「頭 → 嘴」這條射線噴的）。
   * 每一輪：量出嘴現在的射線，求「整條脖子當成剛體繞著關節的加權中心轉多少，射線會通過目標」，
   * 再把這個旋轉（繞同一根軸）按比例分給脖子各節與頭 —— 整條脖子在同一個平面上均勻地彎，沒有哪一節特別折、也不會扭成麻花。
   * 最後把頭轉回水平（兩眼連線不歪），這一點點扭轉分散在脖子的後半段。w = 0..1 對準的程度（與原本的動作之間球面內插） */
  var AIM_W = [0.10, 0.14, 0.17, 0.17, 0.16, 0.14, 0.12], AIM_TW = [0, 0, 0.08, 0.22, 0.42, 0.68, 1], AIM_MAX = 2.6;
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
  var AOF = 0, AX2 = new THREE.Vector3();
  function aimFK() {
    for (var i = 0; i < 7; i++) AP[i + 1].copy(AOFF[i + 1]).applyQuaternion(AQ[i]).add(AP[i]);
    AA.copy(A_HEAD).applyQuaternion(AQ[6]).add(AP[6]); ABm.copy(A_MOUTH).applyQuaternion(AQ[6]).add(AP[6]);
    AD.subVectors(ABm, AA).normalize();
    if (AOF) AD.applyAxisAngle(AX2.copy(XAX).applyQuaternion(AQ[6]), AOF);          // 火從上下顎的中間出來：頭抬起來一點，讓張開的嘴正對目標
  }
  var AIM_H = [0, 0.02, 0.06, 0.14, 0.22, 0.28, 0.28], AW = [], ACU = [];         // 剛開始轉頭時：幾乎都由頭與脖子前段轉
  var AIMR = { N: null, k: 1, fire: false };                                       // 頭轉正要扭多少：跟著時間慢慢變，不要一幀跳過去
  function aimNeck(inst, B, target, w, lead) {
    var g = inst.group, i, it, sum = 0;
    for (i = 0; i < 7; i++) { AW[i] = lerp(AIM_W[i], AIM_H[i], lead || 0); ACU[i] = (i ? ACU[i - 1] : 0) + AW[i]; }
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
      for (i = 0; i < 7; i++) AC.addScaledVector(AP[i], AW[i]);
      // 旋轉平面：包含嘴的方向與「往目標」的方向
      AX.subVectors(AT, AA);
      AN.crossVectors(AD, AX);
      if (AN.lengthSq() < 1e-8) { if (it > 2) break; AN.copy(E2.set(AD.y, AD.z, AD.x)).cross(AD); }
      AN.normalize(); E1.copy(AD); E2.crossVectors(AN, E1);
      var ang = swing(AA.dot(E1), AA.dot(E2), 1, 0, AC.dot(E1), AC.dot(E2), AT.dot(E1), AT.dot(E2));
      ang = SG.clamp(ang, sum - AIM_MAX, AIM_MAX - sum); sum += Math.abs(ang);               // 脖子能彎的總量有限
      if (Math.abs(ang) < 1e-4 && it > 2) break;
      for (i = 0; i < 7; i++) AQ[i].premultiply(QT.setFromAxisAngle(AN, ang * ACU[i]));
      if (it === 2) {
        // 頭轉回水平：繞著嘴的方向扭，分散在脖子後半段
        aimFK();
        AL.set(1, 0, 0).applyQuaternion(AQ[6]);
        var a = AL.dot(S.up), b = VU.crossVectors(AD, AL).dot(S.up), hl = Math.hypot(a, b);
        if (hl > 0.12) { var tw = -Math.atan2(a, b) * 0.85 * sm(0.12, 0.45, hl) * sm(-0.1, 0.55, b / hl); if (AIMR.N) { i = lead === undefined || AIMR.fire ? 1 : 0; AIMR.N.tw[i] += (tw - AIMR.N.tw[i]) * AIMR.k; tw = AIMR.N.tw[i]; } for (i = 2; i < 7; i++) AQ[i].premultiply(QT.setFromAxisAngle(AD, tw * AIM_TW[i])); }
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
