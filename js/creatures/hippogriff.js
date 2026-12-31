/* 鷹嘴獸（神話裡的 Hippogriff，原創造型）：前半是鷹、後半是馬。肩高約 1.95 公尺、抬頭時頭頂約 2.8 公尺、翼展約 8.4 公尺；腳底 y = 0、+z 朝前。L = -x、R = +x（從正面看，L 在畫面左邊）。
 * 身上揹著馬鞍、兩側各三支卷軸、臀側兩大袋財寶，戴著胸甲、額飾與腳環（古舊的真金）。含全部裝備不到 1 萬面、一個蒙皮網格（畫面一次＋影子一次繪製）。
 *
 * 做法：
 *   雕塑（SDF）  身體、鷹腳、馬蹄、顱骨（含上喙）、下喙、馬鞍、袋子，各一塊（buildBody …）；頭在「頭部局部座標」裡雕（原點 = 頭頸關節、+z = 喙、+y = 頭頂），再放大 HS 倍裝上去。
 *   直接寫頂點    翅膀、尾巴、皮帶、金飾、卷軸、流蘇、爪子、頸羽與披在身上的長羽（Parts）：薄的、尖的東西才不會被格點磨掉，面數也省。皮帶與金飾貼著身體表面走、抄那裡的骨骼權重（Wrap），身體怎麼彎都不會懸空。
 *   皮膚          羽毛、毛皮、鱗片、眼睛、刻紋、繡花全部在著色器裡逐點算（skinHook），太細的紋路在遠處用 fwidth 淡掉。每個頂點帶兩組資料：
 *                 aS = (三個自己的座標, 部位)、aU = 部位各自的參數。部位：0 身體、1 上半顆頭、2 下喙、3 爪、4 眼、5 口腔、6 羽片、7 鷹腳的鱗、8 馬尾、9 皮革、10 布、11 黃金、12 寶石、13 卷軸、14 粗布袋、15 金幣堆。
 *                 羽片的 aU.x：0 三級飛羽、1 次級、2 初級、3 覆羽、4 披在身上的長羽、5 冠羽。
 *   眼睛          眼球與眼皮是同一個圓頂，全部在著色器裡逐像素畫：虹膜看哪裡、瞳孔大小、瞬膜（uEyeL／R、uEyeS）、上下眼皮開多少（uEyeT）。眼皮不要再做成多邊形的殼，拉近看會有鋸齒。
 *   嘴            張嘴看得到的都是實體：舌頭、上顎、收成黑洞的喉嚨、嘴角一片會撐開的皮膜；下巴與喉囊跟著下喙走。最多張 0.70 弧度，再大嘴角就會裂開。
 *
 *   鍊子          胸前、臀部的垂鍊與袋口的珍珠項鍊、金鍊：一節一根骨頭，每幀用物理算（chainPose），長度不變、不穿進身體與袋子；帶子永遠面向鏡頭，環扣在著色器裡逐點算。
 *
 * 動作：每個 clip 是「時間 → 一包數字」（Pose），不碰骨頭；animate 每幀：
 *   目標姿勢（clip ＋ 站姿翅膀 wb ＋ 威嚇 mn）→ 換 clip 時把差距與速度記下來讓它自己衰減（從任何姿勢接都不會跳）→ 疊上呼吸、狂怒、疲累、迎風、看著目標 → 頭部穩定（steady）
 *   → 四隻腳釘在世界座標反解（feet：身體移動、倒退、斜走、轉彎都不滑；離太遠會自己抬腳重踩）→ 眼睛先盯住、頭才跟過去（eyes）→ 翅膀一節追一節、羽尖被風推彎 → 尾巴、袋子、流蘇用彈簧拖著走（尾巴碰到地會往後拖）。
 *   一般玩法：走路、停步、m.act = 人立長嘯、m.dieK = 側倒。
 *
 * 表演介面：m.data.duel 存在時由表演接管姿勢，位置與朝向用 m.data.flight = { x, y, z, yaw, pitch, roll }。
 *   clip（def.clips 有每個的 dur、loop、at 關鍵秒數）、t 秒、mix 換動作的淡化秒數、k 強度、ph 步態相位（一個週期走 def.walkStride／gallopStride × size 公尺；可以倒著走）、
 *   flap 拍翅力道、bank 側傾、look 看哪裡（世界座標）、lookK、
 *   rage 0..1（< 0.3 高傲地抬頭，> 0.6 壓低身體、頭與肩同高瞪著你，不定時歪頭或假啄）、charge 聚雷的電光、hurt 疲累、gust 迎面強風、
 *   pin 0..1 盯著獵物（瞳孔縮小、不眨眼、眼皮壓低）、hand 爪掃用哪一隻（-1 左、1 右）、
 *   scrolls 6→0（外側先消失）、bagL／bagR 1→0（變扁）。
 *   近身的三招：strike 撲擊（俯衝的最後一刻）、peck 啄、claw 爪掃；at.grab／at.strike 是碰到人的那一刻。
 *   clips.fly.dur = 拍一次翅膀，t = 0 是往下拍的開始。storm 的 t 超過 dur 就一直維持噴吐。
 * 掛點：beak 喙尖、mouth 口、head、eyeL／R、chest 胸口、gem 胸甲寶石、saddle、scrollL／R 卷軸筒、bagL／R 袋口、clawL／R 中趾爪尖、hoofL／R 蹄尖、wingTipL／R、tail。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3;
  var PI = Math.PI, TAU = PI * 2, D2R = PI / 180;
  var sm = function (a, b, x) { return SG.smooth(a, b, x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var c01 = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };

  /* ---------- 向量小工具（陣列） ---------- */
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }
  /* 折線上的位置：pts = [[...], ...]，t = 0..1（每一段等分） */
  function along(pts, t) { var n = pts.length - 1, x = c01(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i; return pts[i].map(function (v, q) { return v + (pts[i + 1][q] - v) * f; }); }
  var UP = [0, 1, 0];

  /* ====================================================================
   * 比例（模型座標，公尺；右側 +x，左側鏡射）
   * ==================================================================== */
  var BP = { hips: [0, 1.55, -0.88], spine: [0, 1.60, -0.25], chest: [0, 1.60, 0.42], ribs: [0, 1.50, 0.35] };
  var NK = [[0, 1.68, 0.80, 0.41], [0, 1.97, 1.04, 0.315], [0, 2.22, 1.19, 0.246], [0, 2.43, 1.29, 0.168]];        // 頸：三節 ＋ 頭頸關節 [x, y, z, 半徑]
  var HD = NK[3].slice(0, 3), JAW = [0, -0.022, 0.085], HS = 1.2;                                                      // 頭部局部座標：原點 = 頭頸關節、+z 喙、+y 頭頂
  var LF = [[0.32, 1.52, 0.90], [0.375, 0.98, 0.66], [0.36, 0.125, 0.90]];                                      // 肩、肘、腕（鷹爪）
  var LH = [[0.21, 1.46, -1.02], [0.30, 1.07, -0.79], [0.275, 0.70, -1.25], [0.275, 0.275, -1.26], [0.275, 0.105, -1.14]];   // 髖、膝、飛節、球節、蹄冠
  var TL = [[0, 1.80, -1.31], [0, 1.74, -1.47], [0, 1.44, -1.60], [0, 1.10, -1.65], [0, 0.76, -1.645], [0, 0.36, -1.60]];    // 尾根 → 尾端
  /* 尾巴照長度重新分成 8 節：前兩節是尾骨（有肌肉），後六節是毛。TLP = 每一節的起點、TLL = 長度、TL0 = 靜止時往後斜多少、TDIR = 方向 */
  var TARC = (function () { var e = add(TL[5], [0, -0.27, 0.03]), p = TL.concat([e]), s = [0]; for (var i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2])); return { p: p, s: s, L: s[s.length - 1] }; })();
  function tailAt(d) { for (var i = 1; i < TARC.s.length - 1 && d > TARC.s[i]; i++); return lerp3(TARC.p[i - 1], TARC.p[i], (d - TARC.s[i - 1]) / (TARC.s[i] - TARC.s[i - 1])); }
  var TS = [0, 0.15, 0.33].concat([1, 2, 3, 4, 5, 6].map(function (i) { return 0.33 + (TARC.L - 0.33) * i / 6; })), TLP = TS.map(tailAt);
  var TLL = TLP.slice(1).map(function (q, i) { return Math.hypot(q[1] - TLP[i][1], q[2] - TLP[i][2]); }), TL0 = TLP.slice(1).map(function (q, i) { return Math.atan2(TLP[i][2] - q[2], TLP[i][1] - q[1]); }), TDIR = TL0.map(function (a) { return new THREE.Vector3(0, -Math.cos(a), -Math.sin(a)); });
  /* 翅膀：張開的靜止姿勢。a = 在翼面裡的方位（度，0 = 正外側、+ = 往後） */
  var WS = [0.27, 1.87, 0.60], WL = [0.78, 0.98, 0.62], WA0 = [20, -14, 6];
  var WP = (function () { var p = [WS], i, a; for (i = 0; i < 3; i++) { a = WA0[i] * D2R; p.push(add(p[i], [Math.cos(a), [0.05, 0.01, -0.01][i], -Math.sin(a)], WL[i])); } return p; })();     // 肩、肘、腕、指尖
  var NPRI = 9, NSEC = 9, NTER = 4;                                                                             // 初級、次級、三級飛羽
  function mir(p, s) { return s > 0 ? p.slice() : [-p[0]].concat(p.slice(1)); }

  /* ---------- 鷹爪的腳趾：b0 趾根 → b1 指節 → b2 爪根，爪順著往下彎成月牙，爪尖剛好碰地 ---------- */
  function toe(b0, d, L, R, claw, names) {
    var b1 = [b0[0] + d[0] * L[0], b0[1] + 0.012, b0[2] + d[2] * L[0]], b2 = [b1[0] + d[0] * L[1], b0[1] - 0.006, b1[2] + d[2] * L[1]];
    var y0 = b2[1] + R * 0.1, N = 6, x = 0, y = 0, q = [[0, 0]], c = [], i, a, z;
    for (i = 0; i < N; i++) { a = -0.35 + 1.95 * Math.pow((i + 0.5) / N, 1.1); x += Math.cos(a); y += Math.sin(a); q.push([x, y]); }
    z = Math.min(claw / N, (y0 - 0.006) / Math.max(0.4, y));
    for (i = 0; i <= N; i++) c.push([b2[0] + d[0] * q[i][0] * z, y0 - q[i][1] * z, b2[2] + d[2] * q[i][0] * z, R * 0.72 * Math.pow(1 - i / N, 0.75)]);
    return { b0: b0, b1: b1, b2: b2, claw: c, c2: c[N].slice(0, 3), R: R, d: d, a: Math.atan2(d[0], d[2]), names: names };
  }
  function toesOf(s) {
    var k = s < 0 ? 'L' : 'R', W = mir(LF[2], s), o = [];
    [[-0.40, 0.155, 0.12, 0.040], [0.05, 0.185, 0.145, 0.043], [0.50, 0.155, 0.12, 0.039]].forEach(function (q, i) {
      var a = s * q[0], d = [Math.sin(a), 0, Math.cos(a)];
      o.push(toe([W[0] + d[0] * 0.07, 0.052, W[2] + 0.035 + d[2] * 0.06], d, [q[1], q[2]], q[3], 0.17, ['dg' + (i + 1) + k, 'dt' + (i + 1) + k]));
    });
    var h = PI - s * 0.22, dh = [Math.sin(h), 0, Math.cos(h)];
    o.push(toe([W[0] + dh[0] * 0.05, 0.054, W[2] - 0.03 + dh[2] * 0.04], dh, [0.085, 0.07], 0.040, 0.19, ['dg4' + k, 'dt4' + k]));      // 後趾：爪最大
    return o;
  }
  var TOES = { '-1': toesOf(-1), '1': toesOf(1) };

  /* ---------- 骨架 ---------- */
  function rig(M) {
    M.bone('root', null, [0, 0, 0]).bone('hips', 'root', BP.hips).bone('spine', 'hips', BP.spine).bone('chest', 'spine', BP.chest).bone('ribs', 'chest', BP.ribs)
      .bone('n1', 'chest', NK[0].slice(0, 3)).bone('n2', 'n1', NK[1].slice(0, 3)).bone('n3', 'n2', NK[2].slice(0, 3)).bone('head', 'n3', HD).bone('jaw', 'head', add(HD, JAW, HS))
      .bone('rf1', 'n1', NK[0].slice(0, 3)).bone('rf2', 'n2', NK[1].slice(0, 3)).bone('rf3', 'n3', NK[2].slice(0, 3)).bone('crest', 'head', add(HD, [0, 0.16, -0.06], HS))          // rf = 頸羽（放大就豎起來）
      .bone('gem', 'chest', [0, 1.36, 1.24]);
    for (var i = 0; i < 5; i++) M.bone('tl' + i, i ? 'tl' + (i - 1) : 'hips', TL[i]);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (p) { return mir(p, s).slice(0, 3); }, j;
      M.bone('sh' + k, 'chest', X(LF[0])).bone('el' + k, 'sh' + k, X(LF[1])).bone('pa' + k, 'el' + k, X(LF[2]));
      TOES[s].forEach(function (t) { M.bone(t.names[0], 'pa' + k, t.b0).bone(t.names[1], t.names[0], t.b1); });
      ['hp', 'st', 'hk', 'fl', 'hf'].forEach(function (n, q) { M.bone(n + k, q ? ['hp', 'st', 'hk', 'fl'][q - 1] + k : 'hips', X(LH[q])); });
      // 翅膀：上臂、前臂、手 ＋ 控制飛羽方向的骨頭（ts 三級、s0..s3 次級、p0..p4 初級、q0..q2 初級的羽尖）
      M.bone('wa' + k, 'chest', X(WP[0])).bone('we' + k, 'wa' + k, X(WP[1])).bone('ww' + k, 'we' + k, X(WP[2]));
      M.bone('ts' + k, 'wa' + k, X(lerp3(WP[0], WP[1], 0.6)));
      for (j = 0; j < 4; j++) M.bone('s' + j + k, 'we' + k, X(lerp3(WP[1], WP[2], j / 3)));
      for (j = 0; j < 5; j++) M.bone('p' + j + k, 'ww' + k, X(lerp3(WP[2], WP[3], j / 4)));
      for (j = 0; j < 3; j++) { var f = feather(NTER + NSEC + j * (NPRI - 1) / 2); M.bone('q' + j + k, 'p' + j * 2 + k, X(add(f.root, f.dir, f.L * 0.52))); }
      // 裝備
      M.bone('bg' + k, 'hips', X(BAG.top)).bone('bb' + k, 'bg' + k, X(BAG.c)).bone('bt' + k, 'bg' + k, X(BAG.mouth));                       // 袋子：吊點、袋身、袋口的財寶
      for (j = 0; j < 3; j++) M.bone('sc' + j + k, 'spine', X(SCR[j].a));
      M.bone('ta' + k, 'chest', X([0.44, 1.40, 0.40])).bone('tb' + k, 'spine', X([0.40, 1.22, 0.02]));                                    // 流蘇
    });
    return M;
  }

  /* ---------- 飛羽：i = 0..21（三級 → 次級 → 初級，由內往外）→ 羽根、方向、長度、寬度、跟著哪幾根控制骨 ---------- */
  function priL(t) { return 1.24 + 0.82 * sm(0, 0.62, t) - 0.34 * sm(0.72, 1, t); }                      // 初級飛羽多長：第六、七根最長，最前面那根短一點
  function feather(i) {
    var o = { i: i }, t, b;
    if (i < NTER) { t = (i + 0.6) / NTER; o.kind = 0; o.root = lerp3(WP[0], WP[1], 0.22 + 0.78 * t); b = lerp(100, 94, t); o.L = lerp(0.72, 0.98, t); o.w = 0.25; o.ctl = [['ts', 1]]; }
    else if (i < NTER + NSEC) {
      t = (i - NTER + 0.4) / NSEC; o.kind = 1; o.root = lerp3(WP[1], WP[2], t); b = lerp(93, 74, t); o.L = lerp(1.02, 1.16, Math.sin(PI * (0.2 + 0.6 * t))); o.w = 0.205;
      var x = t * 3, j = Math.min(2, Math.floor(x)); o.ctl = [['s' + j, 1 - x + j], ['s' + (j + 1), x - j]];
    } else {
      t = (i - NTER - NSEC) / (NPRI - 1); o.kind = 2; o.root = lerp3(WP[2], WP[3], 0.04 + 0.96 * t); b = lerp(71, 13, Math.pow(t, 1.08));
      o.L = priL(t); o.w = lerp(0.205, 0.200, t);
      var y = t * 4, e = Math.min(3, Math.floor(y)); o.ctl = [['p' + e, 1 - y + e], ['p' + (e + 1), y - e]];
      var z = t * 2, g = Math.min(1, Math.floor(z)); o.tip = [['q' + g, 1 - z + g], ['q' + (g + 1), z - g]];
    }
    o.t = t; o.beta = b; b *= D2R; o.dir = [Math.cos(b), 0, -Math.sin(b)]; o.side = [Math.sin(b), 0, Math.cos(b)];                   // side = 往外（往前緣）
    return o;
  }
  var NF = NTER + NSEC + NPRI;
  /* ---------- 羽毛鏈：10 條，由內往外（0 三級、1..4 次級、5..9 初級）。每條 = 羽根（控制骨）→ 羽中 → 羽尖，彎的時候一節追一節，後緣才會柔軟地飄。
   * 初級的羽中、羽尖三條共用（q、r）；第幾根羽毛 u 落在哪兩條之間由 chainAt 決定，相鄰的羽毛權重是連續的，隔著肘、腕也不會裂開 ---------- */
  var CTL = ['ts', 's0', 's1', 's2', 's3', 'p0', 'p1', 'p2', 'p3', 'p4'];
  var MIDB = [[['xm0', 1]], [['xm1', 1]], [['xm2', 1]], [['xm3', 1]], [['xm4', 1]], [['q0', 1]], [['q0', 0.5], ['q1', 0.5]], [['q1', 1]], [['q1', 0.5], ['q2', 0.5]], [['q2', 1]]];
  var TIPB = MIDB.map(function (a) { return a.map(function (q) { return [q[0].replace('xm', 'xe').replace('q', 'r'), q[1]]; }); });
  var CHN = CTL.map(function (n, c) {
    var t = c < 1 ? 0 : c < 5 ? (c - 1) / 3 : (c - 5) / 4, b = c < 1 ? 97 : c < 5 ? lerp(93, 74, t) : lerp(71, 13, Math.pow(t, 1.08)), a = b * D2R;
    return { t: t, beta: b, root: c < 1 ? lerp3(WP[0], WP[1], 0.6) : c < 5 ? lerp3(WP[1], WP[2], t) : lerp3(WP[2], WP[3], t), dir: [Math.cos(a), 0, -Math.sin(a)], side: [Math.sin(a), 0, Math.cos(a)],
      L: c < 1 ? 0.88 : c < 5 ? lerp(1.02, 1.16, Math.sin(PI * (0.2 + 0.6 * t))) : priL(t), j1: c < 5 ? [0.38, 0.38, 0.41, 0.47, 0.54][c] : 0.52, j2: c < 5 ? [0.68, 0.68, 0.71, 0.76, 0.81][c] : 0.78 };
  });
  var UX = [[-3, 0], [0, 0], [4, 1], [12, 4.2], [13, 4.95], [14, 5.5], [21, 9]];
  function chainAt(u) { for (var i = 1; i < UX.length - 1 && u > UX[i][0]; i++); return lerp(UX[i - 1][1], UX[i][1], c01((u - UX[i - 1][0]) / (UX[i][0] - UX[i - 1][0]))); }
  /* 羽毛 u 上、沿羽軸 v 的那一點跟著哪幾根骨頭 */
  function plumeBones(u, v) {
    var x = chainAt(u), i = Math.min(8, Math.floor(x)), f = x - i, pr = sm(1.6, 4.6, x), m = sm(lerp(0.26, 0.38, pr), lerp(0.50, 0.66, pr), v), e = sm(lerp(0.56, 0.68, pr), lerp(0.84, 0.92, pr), v), o = {}, put = function (n, w) { if (w > 0.004) o[n] = (o[n] || 0) + w; };
    [[i, 1 - f], [i + 1, f]].forEach(function (q) { put(CTL[q[0]], q[1] * (1 - m)); MIDB[q[0]].forEach(function (z) { put(z[0], q[1] * z[1] * m * (1 - e)); }); TIPB[q[0]].forEach(function (z) { put(z[0], q[1] * z[1] * m * e); }); });
    return Object.keys(o).map(function (n) { return [n, o[n]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4);
  }
  /* 翼面靜止時的高低（相對於手臂）：後緣往下垂成一道弧、翼尖微微上翹；u 越大（越外側）疊得越下面。所有羽毛、覆羽都照同一個面放，才不會互相穿 */
  var LAY = 0.0030;
  function droop(u) { return u < 13 ? 0.060 + 0.040 * Math.sin(PI * c01((u + 1) / 14)) : lerp(0.060, -0.110, sm(12.5, 20, u)); }
  function sheet(u, v) { var D = droop(u); return armY(u) + 0.020 - LAY * u - D * v * v; }
  function armY(u) { u = Math.max(NTER - 0.4, Math.min(NF - 1, u)); return u < NTER + NSEC ? lerp(WP[1][1], WP[2][1], c01((u - NTER + 0.4) / NSEC)) : lerp(WP[2][1], WP[3][1], (u - NTER - NSEC) / (NPRI - 1)); }                 // 羽根那一點，手臂有多高

  /* ---------- 裝備的位置（右側） ---------- */
  var BAG = { top: [0.38, 1.70, -0.80], c: [0.635, 1.34, -0.80], mouth: [0.60, 1.60, -0.80] };
  var SCR = [0, 1, 2].map(function (i) { var z = -0.27 - 0.115 * i; return { a: [0.445, 1.20, z + 0.05], b: [0.575, 1.70 - 0.03 * i, z - 0.03], r: 0.05 }; });      // 三支卷軸：下端、上端、半徑

  /* ====================================================================
   * 直接寫頂點的零件。每個頂點多帶 aS、aT，告訴著色器「這是什麼、在它身上的哪裡」（部位編號見「皮膚」一節）
   * ==================================================================== */
  function Parts() { this.P = []; this.N = []; this.C = []; this.M = []; this.D = []; this.I = []; this.W = []; this.S = []; this.U = []; this.T = []; }
  Parts.prototype.v = function (o) {                       // o = { p, n, b（[[骨頭編號, 權重]…]）, S, U, c, m（[粗糙, 金屬, 自發光, 柔光]）, ao }
    var n = o.n, l = len(n) || 1, q, c = o.c || WHITE, m = o.m || MATTE, b = o.b, w = 0;
    this.P.push(o.p[0], o.p[1], o.p[2]); this.N.push(n[0] / l, n[1] / l, n[2] / l); this.C.push(c[0], c[1], c[2]);
    this.M.push(m[0], m[1] || 0, m[2] || 0, m[3] || 0); this.D.push(o.dA || 0, o.dB || 0, o.dA || o.dB ? 1 : 0, o.ao === undefined ? 1 : o.ao);
    for (q = 0; q < 4; q++) w += b[q] ? b[q][1] : 0;
    for (q = 0; q < 4; q++) { this.I.push(b[q] ? b[q][0] : 0); this.W.push(b[q] ? b[q][1] / w : 0); }
    this.S.push(o.S[0], o.S[1], o.S[2], o.S[3]); this.U.push(o.U ? o.U[0] : 0, o.U ? o.U[1] : 0, o.U ? o.U[2] : 0, o.U ? o.U[3] : 0);
    return this.P.length / 3 - 1;
  };
  var WHITE = [1, 1, 1], MATTE = [0.8, 0, 0, 0];
  Parts.prototype.tri = function (a, b, c) {               // 退化成一條線的不要
    var p = this.P, ax = p[b * 3] - p[a * 3], ay = p[b * 3 + 1] - p[a * 3 + 1], az = p[b * 3 + 2] - p[a * 3 + 2], bx = p[c * 3] - p[a * 3], by = p[c * 3 + 1] - p[a * 3 + 1], bz = p[c * 3 + 2] - p[a * 3 + 2];
    if (Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) > 1e-8) this.T.push(a, b, c);
  };
  Parts.prototype.geometry = function () {
    var g = new THREE.BufferGeometry(), F = function (a, n) { return new THREE.BufferAttribute(new Float32Array(a), n); };
    g.setAttribute('position', F(this.P, 3)); g.setAttribute('normal', F(this.N, 3)); g.setAttribute('color', F(this.C, 3)); g.setAttribute('aM', F(this.M, 4)); g.setAttribute('aD', F(this.D, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(this.I), 4)); g.setAttribute('skinWeight', F(this.W, 4)); g.setAttribute('aS', F(this.S, 4)); g.setAttribute('aU', F(this.U, 4));
    g.setIndex(this.T);
    return g;
  };
  /* 格線曲面：fn(i, j) → 頂點（不用給法線，照格線算）。o = { out（朝外的方向：向量或 p → 向量）, wrap（i 繞一圈接起來）, back（背面也要：v → 改過的頂點） } */
  Parts.prototype.grid = function (nu, nv, fn, o) {
    var G = [], i, j, W = nu + 1, s = 0, self = this, at = function (i, j) { return G[j * W + i].p; };
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) G.push(fn(i, j));
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
      var i1 = o.wrap ? (i === nu ? 1 : i + 1) : Math.min(nu, i + 1), i0 = o.wrap ? (i === 0 ? nu - 1 : i - 1) : Math.max(0, i - 1), e = G[j * W + i];
      var n = cross(sub(at(i1, j), at(i0, j)), sub(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1)))), l = len(n);
      e.g = l > 1e-9 ? mul(n, 1 / l) : null;
    }
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) { e = G[j * W + i]; if (!e.g) { var q = G[Math.min(nv, Math.max(0, j + (j ? -1 : 1))) * W + i]; e.g = q.g || UP; } var h = typeof o.out === 'function' ? o.out(e.p) : o.out; s += dot(e.g, h); }
    var sg = s < 0 ? -1 : 1, base = [];
    [1, -1].forEach(function (side) {
      if (side < 0 && !o.back) return;
      G.forEach(function (e, k) { var v = side < 0 ? o.back(opt(e, {})) : e; v.n = mul(e.g, sg * side); if (o.soft && e.n0) v.n = add(v.n, e.n0, o.soft * side); base[k] = self.v(v); });
      for (var j = 0; j < nv; j++) for (var i = 0; i < nu; i++) {
        var a = base[j * W + i], b = base[j * W + i + 1], c = base[j * W + W + i], d = base[j * W + W + i + 1];
        if (sg * side > 0) { self.tri(a, b, d); self.tri(a, d, c); } else { self.tri(a, d, b); self.tri(a, c, d); }
      }
    });
  };
  /* 沿著一串點拉出來的管子：pts = [[x, y, z, 半徑, (半徑 2)]…]；fn(k, i, t, 角度) 補上 { S, U, b… }；ref = 橫截面的「上」；cap = 尾端收口 */
  Parts.prototype.tube = function (pts, n, fn, o) {
    o = o || {};
    var K = pts.length - 1, ref = o.ref || UP, F = pts.map(function (p, k) {
      var T = norm(sub(pts[Math.min(K, k + 1)], pts[Math.max(0, k - 1)])), U = cross(ref, T); if (len(U) < 1e-3) U = cross([0, 0, 1], T); U = norm(U); return [U, cross(T, U)];
    });
    this.grid(n, K, function (i, k) {
      var a = TAU * i / n + (o.turn || 0), p = pts[k], r1 = p[3], r2 = p[4] === undefined ? p[3] : p[4], x = Math.cos(a) * r1, y = Math.sin(a) * r2, A = F[k][0], B = F[k][1];
      var v = fn(k, i, k / K, a); v.p = [p[0] + A[0] * x + B[0] * y, p[1] + A[1] * x + B[1] * y, p[2] + A[2] * x + B[2] * y];
      return v;
    }, { wrap: true, out: function (q) { var best = 1e9, c = pts[0]; pts.forEach(function (p) { var d = len(sub(q, p)); if (d < best) { best = d; c = p; } }); return sub(q, c); } });
  };

  /* ---------- 雕塑的材質：顏色都在著色器裡算，這裡只記粗糙度 ---------- */
  function mats(M) { return M.mat('skin', { color: [1, 1, 1], rough: 0.78 }); }
  function capsuleX(pts, kx) {                             // 左右壓扁的圓錐鏈（喙）
    var c = P.chain(pts.map(function (p) { return [p[0] / kx, p[1], p[2], p[3]]; }));
    return { d: function (x, y, z) { return c.d(x / kx, y, z) * kx; }, bb: [c.bb[0] * kx, c.bb[1], c.bb[2], c.bb[3] * kx, c.bb[4], c.bb[5]] };
  }

  /* ==================================================================== 身體（粗格點）：軀幹、脖子、大腿與上臂 */
  function buildBody() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.044, soft: 0.05, matSoft: 0.05, aoScale: 0.30, aoAmt: 0.9, dispMax: 0.02 })));
    var A = function (prim, bone, k, o) { M.add(prim, opt({ bone: bone, mat: 'skin', k: k, soft: 0.10 }, o || {})); }, i;
    // ---- 軀幹：胸深、腹收、臀圓。鷹的龍骨突胸往前鼓，馬的肚線往後上收 ----
    A(P.ellipsoid([0, 1.48, 0.36], [0.415, 0.49, 0.68]), 'ribs', 0, { soft: 0.14 });
    A(P.ellipsoid([0, 1.41, 0.92], [0.40, 0.40, 0.35], [0.25, 0, 0]), 'chest', 0.22, { soft: 0.12 });               // 龍骨突
    A(P.ellipsoid([0, 1.51, -0.34], [0.325, 0.36, 0.70], [-0.07, 0, 0]), 'spine', 0.25, { soft: 0.16 });              // 腹：往後上收
    A(P.ellipsoid([0, 1.77, 0.42], [0.17, 0.19, 0.46]), 'chest', 0.16, { soft: 0.14 });                               // 鬐甲
    A(P.ellipsoid([0, 1.70, -0.45], [0.225, 0.20, 0.60]), 'spine', 0.18, { soft: 0.16 });                             // 腰背
    A(P.ellipsoid([0, 1.64, -0.93], [0.315, 0.31, 0.46], [0.12, 0, 0]), 'hips', 0.2, { soft: 0.12 });                 // 臀
    A(P.cone([0, 1.74, -1.16], [0, 1.76, -1.38], 0.13, 0.06), 'hips', 0.10);                                          // 尾根
    // ---- 脖子 ----
    for (i = 0; i < 3; i++) A(P.cone(NK[i], NK[i + 1], NK[i][3], NK[i + 1][3]), 'n' + (i + 1), i ? 0.12 : 0.26, { soft: 0.09 });
    A(P.ellipsoid([0, 1.80, 0.70], [0.19, 0.25, 0.27], [-0.5, 0, 0]), 'n1', 0.16);                                    // 頸背接到鬐甲
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (p) { return mir(p, s); };
      // ---- 前：胸肌、肩胛、上臂（羽毛褲），手肘往後 ----
      A(P.ellipsoid(X([0.225, 1.48, 0.97]), [0.215, 0.30, 0.27], [0.2, 0, s * 0.18]), 'chest', 0.12);
      A(P.ellipsoid(X([0.285, 1.58, 0.72]), [0.150, 0.34, 0.24], [-0.42, 0, 0]), 'chest', 0.12);
      A(P.ellipsoid(X([0.345, 1.50, 0.80]), [0.135, 0.25, 0.20], [-0.1, 0, s * 0.10]), 'chest', 0.10, { soft: 0.12 });       // 三角肌：前肢上方寬厚的一塊
      A(P.cone(X([0.320, 1.44, 0.87]), X([0.372, 1.02, 0.68]), 0.205, 0.145), 'sh' + k, 0.12, { soft: 0.07 });
      A(P.ellipsoid(X([0.362, 1.20, 0.83]), [0.140, 0.24, 0.165], [0.25, 0, 0]), 'sh' + k, 0.08, { soft: 0.07 });
      A(P.cone(X([0.375, 1.00, 0.66]), X([0.366, 0.60, 0.768]), 0.132, 0.070), 'el' + k, 0.07, { soft: 0.05 });
      // ---- 後：臀大肌、股二頭（往下到膝外側）、半腱肌、膝、小腿（脛）、阿基里斯腱 ----
      A(P.ellipsoid(X([0.195, 1.55, -0.97]), [0.225, 0.335, 0.395], [0.15, 0, s * 0.12]), 'hips', 0.14, { soft: 0.10 });
      A(P.ellipsoid(X([0.24, 1.30, -0.965]), [0.182, 0.34, 0.285], [-0.42, 0, 0]), 'hp' + k, 0.12, { soft: 0.09 });
      A(P.chain([X([0.17, 1.55, -1.26, 0.125]), X([0.235, 1.24, -1.235, 0.112]), X([0.268, 0.98, -1.125, 0.066])]), 'hp' + k, 0.09, { soft: 0.07 });
      A(P.ellipsoid(X([0.27, 1.13, -0.80]), [0.115, 0.155, 0.125], [-0.4, 0, 0]), 'hp' + k, 0.07, { soft: 0.06 });      // 膝
      A(P.cone(X([0.295, 1.06, -0.83]), X([0.28, 0.745, -1.205]), 0.115, 0.054), 'st' + k, 0.07, { soft: 0.05 });
      A(P.ellipsoid(X([0.29, 0.965, -0.985]), [0.095, 0.18, 0.118], [0.80, 0, 0]), 'st' + k, 0.05, { soft: 0.05 });   // 腓腸肌
      A(P.cone(X([0.278, 0.93, -1.155]), X([0.275, 0.745, -1.315]), 0.030, 0.034), 'st' + k, 0.06, { soft: 0.04 });    // 腱 → 飛節尖
      A(P.ellipsoid(X([0.245, 1.70, -0.66]), [0.06, 0.07, 0.10], [0, s * 0.3, 0]), 'hips', 0.10);                      // 髖骨結節
    });
    M.build();
    return M;
  }

  /* ==================================================================== 鷹爪：脛（鱗片）、腳掌、四趾；爪是直接寫頂點的尖刺 */
  function buildFeet() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.0195, soft: 0.022, matSoft: 0.01, aoScale: 0.10, aoAmt: 1, dispMax: 0.006 })));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (p) { return mir(p, s); }, W = X(LF[2]);
      var A = function (prim, bone, kk, soft) { M.add(prim, { bone: bone, mat: 'skin', k: kk, soft: soft || 0.03 }); };
      A(P.chain([X([0.369, 0.76, 0.722, 0.058]), X([0.365, 0.50, 0.794, 0.056]), X([0.361, 0.26, 0.862, 0.050]), W.concat(0.054)]), 'el' + k, 0);
      A(P.chain([X([0.369, 0.72, 0.700, 0.026]), X([0.362, 0.30, 0.826, 0.024])]), 'el' + k, 0.02);                    // 後面的肌腱
      A(P.ellipsoid([W[0], 0.082, W[2] + 0.035], [0.066, 0.046, 0.075]), 'pa' + k, 0.05);
      TOES[s].forEach(function (t, i) {
        var R = t.R, p = t.names[0], e = t.names[1];
        A(P.cone([W[0] + t.d[0] * 0.02, 0.092, W[2] + t.d[2] * 0.03], add(t.b0, [0, 0.012, 0]), 0.042, R), 'pa' + k, 0.03);
        A(P.cone(t.b0, t.b1, R, R * 0.92), p, 0.02);
        A(P.ellipsoid(add(t.b1, [0, 0.004, 0]), [R * 1.02, R * 1.05, R * 1.1]), p, 0.012);                             // 趾節的肉墊
        A(P.cone(t.b1, t.b2, R * 0.92, R * 0.80), e, 0.016);
      });
    });
    M.build();
    return M;
  }

  /* ==================================================================== 馬的後腿下半：飛節、管骨、肌腱、球節、繫部、蹄 */
  function buildHoof() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.0225, soft: 0.022, matSoft: 0.006, aoScale: 0.10, aoAmt: 0.9, dispMax: 0.006 })));
    M.mat('hoof', { color: [1, 1, 1], rough: 0.42 });
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (p) { return mir(p, s); }, x = LH[2][0];
      var A = function (prim, bone, kk, o) { M.add(prim, opt({ bone: bone, mat: 'skin', k: kk, soft: 0.035 }, o || {})); };
      A(P.cone(X([0.288, 0.92, -1.005]), X([0.277, 0.735, -1.215]), 0.066, 0.054), 'st' + k, 0);
      A(P.cone(X([0.277, 0.83, -1.245]), X([x, 0.735, -1.318]), 0.026, 0.036), 'st' + k, 0.05, { soft: 0.025 });
      A(P.ellipsoid(X([x, 0.70, -1.248]), [0.062, 0.085, 0.074], [0.2, 0, 0]), 'hk' + k, 0.05);                         // 飛節
      A(P.cone(X([x, 0.745, -1.318]), X([x, 0.58, -1.298]), 0.036, 0.027), 'hk' + k, 0.05, { soft: 0.03 });             // 跟結節往下
      A(P.cone(X([x, 0.66, -1.245]), X([x, 0.31, -1.250]), 0.047, 0.039), 'hk' + k, 0.04);                              // 管骨
      A(P.cone(X([x, 0.60, -1.294]), X([x, 0.33, -1.290]), 0.025, 0.024), 'hk' + k, 0.025);                             // 屈腱
      A(P.ellipsoid(X([x, 0.285, -1.262]), [0.051, 0.056, 0.056]), 'fl' + k, 0.035);                                    // 球節
      A(P.cone(X([x, 0.27, -1.300]), X([x, 0.205, -1.300]), 0.028, 0.012), 'fl' + k, 0.03);                             // 距毛
      A(P.cone(X([x, 0.26, -1.245]), X([x, 0.125, -1.150]), 0.043, 0.050), 'fl' + k, 0.03);                             // 繫部
      A(P.ellipsoid(X([x, 0.118, -1.140]), [0.067, 0.028, 0.076], [0.25, 0, 0]), 'hf' + k, 0.03);                       // 蹄冠
      M.add(hoofPrim(X([x, 0, -1.125])), { bone: 'hf' + k, mat: 'hoof', k: 0.012, soft: 0.02 });
    });
    M.build();
    return M;
  }
  /* 蹄：上小下大的圓臺，前緣斜 50 度，後面收平 */
  function hoofPrim(c) {
    return { d: function (x, y, z) {
      x -= c[0]; y -= c[1]; z -= c[2];
      var f = c01(y / 0.12), cz = 0.016 - 0.055 * f, rx = 0.082 - 0.018 * f, rz = 0.098 - 0.026 * f, dz = z - cz, r = Math.sqrt(x * x / (rx * rx) + dz * dz / (rz * rz));
      var side = (r - 1) * 0.075, d = SG.SDF.smax(SG.SDF.smax(side, y - 0.118, 0.02), 0.003 - y, 0.008);
      return SG.SDF.smax(d, -(z + 0.085) - 0.0, 0.02);
    }, bb: [c[0] - 0.1, c[1], c[2] - 0.13, c[0] + 0.1, c[1] + 0.13, c[2] + 0.13] };
  }

  /* ==================================================================== 頭（局部座標：原點 = 頭頸關節、+z = 喙、+y = 頭頂）
   * 上半（顱骨＋上喙）與下喙各自封閉，張嘴時不會有面被拉長 */
  var EYE = [0.098, 0.090, 0.198], EYEN = norm([0.80, 0.07, 0.60]), EYER = 0.041, NOS = [0.046, 0.070, 0.338];
  /* 眼睛的座標：N = 眼睛正對的方向、V = 上、U = 前後軸（fw = 往喙的那一側是 +U 還是 -U） */
  var LTILT = 0.24, LUP = 0.66, LLO = 0.86;                                                                            // 眼裂平常前低後高斜幾弧度；上、下眼皮平常停在離正對方向幾弧度
  function eyeFrame(s) {
    var N = [s * EYEN[0], EYEN[1], EYEN[2]], U = norm(cross(UP, N)), V = cross(N, U);
    return { N: N, U: U, V: V, fw: s > 0 ? -1 : 1, c: [s * EYE[0], EYE[1], EYE[2]] };
  }
  var CAVU = [[0, -0.072, 0.285], [0.060, 0.066, 0.165]], CAVL = [[0, -0.022, 0.235], [0.046, 0.034, 0.180]];
  function headBase() {
    var H = new SG.SDF.Model({ cell: 0.0122, soft: 0.02, matSoft: 0.006, aoScale: 0.075, aoAmt: 1, dispMax: 0.004 });
    H.bone('head', null, [0, 0, 0]).bone('jaw', 'head', JAW);
    return mats(H).mat('beak', { color: [1, 1, 1], rough: 0.32 });
  }
  function buildSkull() {
    var H = headBase(), A = function (p, k, o) { H.add(p, opt({ bone: 'head', mat: 'skin', k: k }, o || {})); };
    A(P.sphere([0, 0, 0], 0.150), 0);                                                                       // 以關節為中心的球：頭怎麼轉都蓋得住脖子的末端
    A(P.ellipsoid([0, 0.085, 0.075], [0.128, 0.130, 0.180]), 0.09);                                         // 顱骨
    A(P.ellipsoid([0, 0.140, 0.135], [0.098, 0.068, 0.165], [0.06, 0, 0]), 0.06);                           // 平的頭頂
    A(P.cone([0, 0.070, 0.16], [0, 0.058, 0.285], 0.108, 0.070), 0.05);                                     // 往喙收窄
    A(P.ellipsoid([0, -0.050, 0.015], [0.108, 0.082, 0.105]), 0.06);                                        // 喉：停在口腔後面
    [-1, 1].forEach(function (s) {
      A(P.ellipsoid([s * 0.064, 0.018, 0.080], [0.066, 0.084, 0.120]), 0.05);                               // 頰
      A(P.chain([[s * 0.036, 0.097, 0.332, 0.012], [s * 0.078, 0.111, 0.288, 0.021], [s * 0.121, 0.132, 0.234, 0.025], [s * 0.145, 0.154, 0.170, 0.021], [s * 0.134, 0.164, 0.080, 0.014]]), 0.018);   // 眉骨：壓在眼睛上，兇狠的眼神靠它
      A(P.chain([[s * 0.080, -0.012, 0.150, 0.022], [s * 0.066, -0.009, 0.255, 0.017], [s * 0.050, 0.000, 0.335, 0.009]]), 0.026, { mat: 'beak' });     // 嘴角的蠟膜
    });
    // 上喙：喙基高而窄，稜線先平後陡、末端勾下來超過下喙
    A(capsuleX([[0, 0.052, 0.290, 0.076], [0, 0.056, 0.350, 0.068], [0, 0.046, 0.414, 0.056], [0, 0.012, 0.466, 0.041], [0, -0.042, 0.494, 0.027], [0, -0.094, 0.496, 0.015], [0, -0.136, 0.484, 0.008], [0, -0.152, 0.477, 0.005]], 0.74), 0.022, { mat: 'beak' });
    H.add(P.ellipsoid(CAVU[0], CAVU[1]), { bone: 'head', sub: true, k: 0.012, mat: 'skin', noSkin: true });
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid([s * 0.118, 0.088, 0.216], [0.044, 0.036, 0.050], [0, s * 0.60, 0]), { bone: 'head', sub: true, k: 0.010, mat: 'skin', noSkin: true });     // 眼窩
    });
    H.build();
    return H;
  }
  function buildJaw() {
    var H = headBase(), J = function (p, k, o) { H.add(p, opt({ bone: 'jaw', mat: 'beak', k: k }, o || {})); };
    [-1, 1].forEach(function (s) { J(P.chain([[s * 0.074, -0.044, 0.100, 0.026], [s * 0.055, -0.042, 0.240, 0.021], [s * 0.026, -0.036, 0.365, 0.015], [0, -0.034, 0.420, 0.012]]), 0.02); });
    J(P.ellipsoid([0, -0.060, 0.262], [0.051, 0.025, 0.160]), 0.025);
    J(P.ellipsoid([0, -0.082, 0.100], [0.088, 0.052, 0.125]), 0.04, { mat: 'skin' });                              // 下巴與喉囊：跟著下喙走，張嘴時才接得上脖子
    H.add(P.ellipsoid(CAVL[0], CAVL[1]), { bone: 'jaw', sub: true, k: 0.010, mat: 'skin', noSkin: true });
    H.build();
    return H;
  }

  /* ==================================================================== 馬鞍（皮件都貼著身體長：用身體的距離場往外推） */
  function buildSaddle(B) {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.0265, soft: 0.05, matSoft: 0.01, aoScale: 0.12, aoAmt: 0.9, dispMax: 0.01 }))), sx = SG.SDF.smax;
    var A = function (p, k, o) { M.add(p, opt({ bone: 'spine', mat: 'skin', k: k }, o || {})); };
    /* 鞍翼：身體表面往外 2.5～6 公分的一層殼，輪廓 = 側面看的水滴形 */
    A({ d: function (x, y, z) {
      var d = B.dist(x, y, z), ax = Math.abs(x), zc = -0.10 + 0.10 * c01((1.85 - y) / 0.6), hw = 0.255 - 0.09 * sm(1.62, 1.95, y), e = Math.hypot(Math.max(0, Math.abs(z - zc) - hw + 0.12), Math.max(0, 1.42 - y)) - 0.12;
      return sx(sx(Math.abs(d - 0.044) - 0.018, e, 0.02), 0.06 - ax, 0.03);
    }, bb: [-0.48, 1.26, -0.42, 0.48, 1.98, 0.24] }, 0);
    // 鞍座：前橋、低的座面、往上翹的後橋
    A(P.chain([[0, 2.035, 0.135, 0.050], [0, 1.965, 0.03, 0.075], [0, 1.935, -0.13, 0.095], [0, 1.965, -0.30, 0.085], [0, 2.045, -0.42, 0.045]]), 0.06);
    [-1, 1].forEach(function (s) {
      A(P.chain([[0, 2.055, 0.150, 0.045], [s * 0.10, 1.995, 0.140, 0.040], [s * 0.215, 1.86, 0.110, 0.034]]), 0.04);                           // 前橋
      A(P.chain([[0, 2.085, -0.440, 0.036], [s * 0.115, 2.065, -0.425, 0.036], [s * 0.215, 1.975, -0.375, 0.036], [s * 0.265, 1.86, -0.30, 0.034]]), 0.05);      // 後橋
      A(P.chain([[s * 0.09, 1.935, -0.05, 0.075], [s * 0.115, 1.935, -0.22, 0.080]]), 0.06);
    });
    M.build();
    return M;
  }

  /* ==================================================================== 大袋子（右側；左側鏡射）：鼓脹的粗布，下重上輕，貼著身體的那一面壓平；束口在上面 */
  function buildBag() {
    var M = mats(new SG.SDF.Model({ cell: 0.0255, soft: 0.10, matSoft: 0.01, aoScale: 0.12, aoAmt: 0.9, dispMax: 0.02 }).bone('bag', null, BAG.top).bone('low', 'bag', BAG.c)), c = BAG.c;
    var fold = function (x, y, z) {                          // 束口往下放射的皺褶，越往下越淡
      var a = Math.atan2(z - c[2], x - c[0]), k = sm(1.30, 1.56, y);
      return (0.013 * Math.sin(a * 9 + 2 * Math.sin(y * 9)) * k + 0.010 * N3(x * 5, y * 5, z * 5));
    };
    M.add(P.ellipsoid([c[0], 1.285, c[2]], [0.212, 0.215, 0.258]), { bone: 'low', mat: 'skin', disp: fold });
    M.add(P.ellipsoid([c[0] - 0.012, 1.41, c[2]], [0.172, 0.18, 0.205]), { bone: 'bag', mat: 'skin', k: 0.10, disp: fold });
    M.add(P.ellipsoid([c[0] + 0.05, 1.20, c[2] + 0.10], [0.13, 0.10, 0.12]), { bone: 'low', mat: 'skin', k: 0.08, disp: fold });                // 沉在底下的金塊把布撐出來
    M.add(P.cone([c[0] - 0.02, 1.52, c[2]], [BAG.mouth[0], 1.575, c[2]], 0.092, 0.088), { bone: 'bag', mat: 'skin', k: 0.07, disp: fold });       // 束口
    M.add(P.torus([BAG.mouth[0], 1.625, c[2]], 0.100, 0.026, [0, 0, 0.12]), { bone: 'bag', mat: 'skin', k: 0.05, disp: fold });                   // 往外翻的袋口
    M.add({ d: function (x) { return x - 0.440; }, bb: [0.2, 0.9, -1.2, 0.46, 1.8, -0.4] }, { bone: 'bag', mat: 'skin', sub: true, k: 0.06, noSkin: true });     // 靠身體的那一面
    M.build();
    return M;
  }

  /* ==================================================================== 羽毛、毛髮 */
  /* 一片羽毛（三欄的薄片，羽軸微微隆起）：root 羽根、dir 方向、nrm 朝外、L 長、w 寬；vs = 要切的列（0..1）、hw(v) = 寬度的輪廓、bend(v) = 往外翹多少、bones(v) */
  function plumeCard(X, root, dir, nrm, L, w, o) {
    var side = norm(cross(nrm, dir)), vs = o.vs || [0, 0.5, 1], out = cross(dir, side); if (dot(out, nrm) < 0) out = mul(out, -1);
    var lead = o.lead || side; if (dot(lead, side) < 0) side = mul(side, -1);
    X.grid(2, vs.length - 1, function (i, j) {
      var v = vs[j], a = i - 1, h = w * 0.5 * o.hw(v, a);
      return { p: add(add(add(root, dir, L * v), side, a * h + (o.shift ? o.shift(v) : 0)), out, (o.bend ? o.bend(v) : 0) + (a ? 0 : 0.035 * w) + (o.tilt || 0) * a),
        b: o.bones(v), S: [a, v, o.rnd || 0, 6], U: [o.kind, 1, L, o.pos || 0], m: [0.62, 0, 0, 0.12], ao: o.ao ? o.ao(v) : 1 };
    }, { out: nrm, n0: 0, back: o.two ? function (v) { v.U = [v.U[0], -1, v.U[2], v.U[3]]; v.ao = 0.9 * (v.ao === undefined ? 1 : v.ao); return v; } : null });
  }
  /* 一根飛羽：上面三欄（羽軸隆起）、下面一片平的，中間是有厚度的。像瓦片一樣斜著疊：外緣（前緣那側）高、內緣塞在隔壁那片下面 */
  function flight(X, id, s, i) {
    var f = feather(i), pr = f.kind === 2, t = f.t, emar = pr ? sm(0.05, 0.42, t) : 0, rnd = ((i * 37) % 23) / 23, L = f.L * (pr ? 1 : 1 + 0.07 * (rnd - 0.5)), vs = pr ? [lerp(0.14, 0.0, t) / L, 0.30, 0.44, 0.74, 0.90, 1] : [0.18, 0.46, 0.70, 0.86, 1];
    var gap = function (r) { var d = 0, n = 0; [-1, 1].forEach(function (q) { if (i + q < 0 || i + q >= NF) return; var g = feather(i + q); d += Math.abs(dot(sub(add(g.root, g.dir, r), add(f.root, f.dir, r)), f.side)); n++; }); return Math.max(0.05, d / n); };       // 跟隔壁隔多遠
    var hw = function (v, a) { var h = v < 0.4 ? 0.98 : 1.05; if (pr) { h = v < 0.4 ? 0.98 : 1.05; if (v > 0.40) h *= 1 - emar * (a > 0 ? 0.50 : 0.30); else if (a > 0) h *= 1 - 0.55 * sm(0.80, 1, t); if (v > 0.99) return 0.03; if (v > 0.86) h *= a > 0 ? 0.74 : 0.56; return h; } return v > 0.99 ? h * 0.52 : v > 0.85 ? h * 0.96 : h; };
    var at = function (a, v, up) {
      var h = f.w * 0.5 * hw(v, a), p = add(add(f.root, f.dir, L * v), f.side, a * h + (pr ? L * (0.085 * t * t - 0.030 * (1 - t)) * v * v : 0)), y = sheet(i + a * h / gap(L * v), v) + 0.072 * f.w * a * (1 - 0.3 * v) + (a ? 0 : 0.046 * f.w * (1 - 0.6 * v * v)) - (up > 0 ? 0 : 0.002 * (1 - v));
      return { p: mir([p[0], y, p[2]], s), b: id(plumeBones(i, v)), S: [a, v, rnd, 6], U: [f.kind, up, L, (i + 0.5) / NF], m: [0.62, 0, 0, 0.12], ao: up > 0 ? 1 : 0.9 };
    };
    X.grid(2, vs.length - 1, function (a, j) { return at(a - 1, vs[j], 1); }, { out: UP });
    X.grid(1, vs.length - 1, function (a, j) { return at(a * 2 - 1, vs[j], -1); }, { out: [0, -1, 0] });
  }
  /* 翅膀：手臂是有厚度的翼剖面，前緣是圓的（肌肉與一層層的小覆羽），從肩到腕是翼膜；後面接大覆羽（另外一排，疊在飛羽上）；最後是一根一根的飛羽 */
  function wing(X, BI, s) {
    var k = s < 0 ? 'L' : 'R', id = function (w) { return w.map(function (q) { return [BI[/^(chest|spine|hips)$/.test(q[0]) ? q[0] : q[0] + k], q[1]]; }); };
    var seg = [[0, -0.10], [0, 0.22], [0, 0.55], [0, 0.85], [1, 0.03], [1, 0.25], [1, 0.5], [1, 0.75], [1, 0.97], [2, 0.18], [2, 0.45], [2, 0.78], [2, 1]];
    var TH = [0.150, 0.175, 0.176, 0.168, 0.160, 0.152, 0.146, 0.144, 0.142, 0.118, 0.090, 0.060, 0.012], BT = [0.12, 0.15, 0.155, 0.146, 0.134, 0.122, 0.114, 0.112, 0.110, 0.090, 0.066, 0.042, 0.004];      // 骨頭上面、下面各多厚
    var R1 = [0.18, 0.24, 0.29, 0.31, 0.31, 0.31, 0.30, 0.29, 0.27, 0.25, 0.22, 0.17, 0.10], R2 = [0.28, 0.37, 0.44, 0.47, 0.48, 0.48, 0.47, 0.46, 0.44, 0.42, 0.38, 0.30, 0.19];                              // 中覆羽、大覆羽蓋到哪裡
    var lS = add(WP[0], [-0.02, 0, 0.17]), lW = add(WP[2], [0.03, -0.01, 0.105]), lH = add(WP[3], [0.10, -0.01, 0.02]);
    var arm = [[['chest', 0.75], ['wa', 0.25]], [['wa', 0.75], ['chest', 0.25]], [['wa', 1]], [['wa', 0.8], ['we', 0.2]], [['wa', 0.35], ['we', 0.65]], [['we', 1]], [['we', 1]], [['we', 1]], [['we', 0.5], ['ww', 0.5]], [['ww', 1]], [['ww', 0.85], ['p2', 0.15]], [['ww', 0.45], ['p3', 0.55]], [['p4', 1]]];
    var col = seg.map(function (q, i) {
      var x = q[0] + q[1], B = lerp3(WP[q[0]], WP[q[0] + 1], q[1]), beta = (q[0] === 0 ? lerp(102, 94, c01(q[1])) : q[0] === 1 ? lerp(93, 74, q[1]) : lerp(71, 13, Math.pow(c01(q[1]), 1.08))) * D2R;
      var u = q[0] === 0 ? (q[1] - 0.22) / 0.78 * 4 - 0.6 : q[0] === 1 ? q[1] * 9 + 3.6 : (q[1] - 0.04) / 0.96 * 8 + 13, F = feather(Math.max(0, Math.min(NF - 1, Math.round(u)))).L;
      var dx = (B[0] - lS[0]) / (lW[0] - lS[0]), lead = q[0] < 2 ? lerp3(lS, lW, c01(dx)) : lerp3(lW, lH, c01(q[1])); if (q[0] === 0 && q[1] < 0) lead = add(lS, [-0.08, 0, -0.01]);
      if (i === 12) { var T1 = feather(NF - 1); B = add(T1.root, T1.dir, 0.30); lead = add(add(T1.root, T1.dir, 0.42), T1.side, T1.w * 0.23); B[1] = sheet(NF - 1, 0.16) + 0.004; lead[1] = sheet(NF - 1, 0.22) + 0.006; }                 // 最後一欄：在最前面那根飛羽身上，往外 30 公分
      return { B: B, lead: lead, dir: [Math.cos(beta), 0, -Math.sin(beta)], th: TH[i], bt: BT[i], r1: R1[i], r2: R2[i], F: F, u: Math.max(-0.5, Math.min(21, u)), g: i, x: x, nr: Math.min(0.058, 0.36 * Math.hypot(lead[0] - B[0], lead[2] - B[2])) };
    });
    var blend = function (a, b, t) { return id(a.map(function (q) { return [q[0], q[1] * (1 - t)]; }).concat(b.map(function (q) { return [q[0], q[1] * t]; })).reduce(function (o, q) { var e = o.filter(function (z) { return z[0] === q[0]; })[0]; if (e) e[1] += q[1]; else o.push(q.slice()); return o; }, []).filter(function (q) { return q[1] > 0.01; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 4)); };
    var ctl = function (i, r) { return i === 0 ? [['chest', 0.7], ['wa', 0.3]] : i === 1 ? [['wa', 0.6], ['ts', 0.4]] : plumeBones(col[i].u, r / col[i].F); };
    var face = function (c, r) { return sheet(c.u, r / c.F); };             // 這一欄、離骨頭 r 遠的地方，飛羽的上表面有多高
    var nose = function (c) { return add(lerp3(c.lead, c.B, 0), UP, c.B[1] - c.lead[1] + 0.12 * (c.th - c.bt)); }, into = function (c, d) { var q = [c.B[0] - c.lead[0], 0, c.B[2] - c.lead[2]], l = Math.hypot(q[0], q[2]) || 1; return add(c.lead, q, Math.min(1, d / l)); };
    var top = function (i, j) {
      var c = col[i], p, w = [0, 0, 0, 0.5, 1][j], q;
      if (j === 0) p = nose(c); else if (j === 1) { q = into(c, c.nr); p = [q[0], c.B[1] + c.th * 0.70, q[2]]; } else if (j === 2) { q = lerp3(c.lead, c.B, 0.72); p = [q[0], c.B[1] + c.th, q[2]]; }
      else { q = add(c.B, c.dir, j === 3 ? c.r1 * 0.45 : c.r1); p = [q[0], j === 3 ? Math.max(c.B[1] + c.th * 0.74, face(c, c.r1 * 0.45) + 0.03) : face(c, c.r1) + 0.030, q[2]]; }
      return { p: mir(p, s), b: blend(arm[i], ctl(i, c.r1), w), S: [c.x * 5, [0, 0.12, 0.32, 0.64, 1][j], c.r1, 6], U: [3, 1, 4, c.x / 3], m: [0.7, 0, 0, 0.15], ao: [0.85, 1, 1, 1, 1][j], n0: j ? null : mir(mul(c.dir, -24), s) };
    };
    var over = function (i, j) { var c = col[i], r = j ? c.r2 : c.r1 * 0.80, q = add(c.B, c.dir, r); return { p: mir([q[0], face(c, r) + (j ? 0.013 : 0.018), q[2]], s), b: blend(arm[i], ctl(i, r), j ? 1 : 0.85), S: [c.x * 5, j, c.r2, 6], U: [3, 1, 1, c.x / 3], m: [0.7, 0, 0, 0.15], ao: j ? 1 : 0.62 }; };
    var bot = function (i, j) {
      var c = col[i], p, w = [0, 0, 0.25, 1][j], q, r = c.r2 * 0.88;
      if (j === 0) p = nose(c); else if (j === 1) { q = into(c, c.nr); p = [q[0], c.B[1] - c.bt * 0.62, q[2]]; } else if (j === 2) { q = add(c.B, c.dir, 0.05); p = [q[0], c.B[1] - c.bt, q[2]]; } else { q = add(c.B, c.dir, r); p = [q[0], face(c, r) - 0.030, q[2]]; }
      return { p: mir(p, s), b: blend(arm[i], ctl(i, r), w), S: [c.x * 5, [0, 0.10, 0.42, 1][j], c.r2, 6], U: [3, -1, 3, c.x / 3], m: [0.7, 0, 0, 0.15], ao: [0.85, 0.72, 0.66, 0.85][j], n0: j ? null : mir(mul(c.dir, 24), s) };
    };
    X.grid(col.length - 1, 4, top, { out: UP, soft: 1 });
    X.grid(col.length - 1, 1, over, { out: UP });
    X.grid(col.length - 1, 3, bot, { out: [0, -1, 0], soft: -1 });
    for (var i = 0; i < NF; i++) flight(X, id, s, i);
  }
  var GOLD = [0.34, 1, 0, 0], GEM = [0.10, 0, 0, 0], LEATHER = [0.55, 0, 0, 0.05], CLOTH = [0.9, 0, 0, 0.25], PAPER = [0.82, 0, 0, 0.1];

  /* 尖刺：a 根部 → b 尖端，r 根部半徑；bend 中段往外拱；S / U 由 tag(t) 給 */
  function thorn(X, pts, n, tag) {                         // pts = [[x, y, z, r]…]，最後一點是尖端
    X.tube(pts, n, tag);
  }
  /* 尾巴：一束厚實的長毛，尾端與兩側散成幾股 */
  function tailHair(X, BI) {
    // 離尾根 d 遠的地方跟著哪兩節走（關節上各一半，彎起來是順的）；sd = 跟旁邊那一束多少（- 左、+ 右）
    var bn = function (d, sd) {
      var i = 0; while (i < 7 && d > TS[i + 1]) i++; var f = c01((d - TS[i]) / (TS[i + 1] - TS[i])), o = f < 0.5 ? (i ? [[i - 1, 0.5 - f], [i, 0.5 + f]] : [[0, 1]]) : (i < 7 ? [[i, 1.5 - f], [i + 1, f - 0.5]] : [[7, 1]]);
      var k = Math.abs(sd || 0) * sm(TS[2] - 0.05, TS[4], d), n = sd < 0 ? 'va' : 'vb', r = [];
      o.forEach(function (q) { if (q[1] <= 0.004) return; r.push([BI['tz' + q[0]], q[1] * (1 - k)]); if (k > 0.004) r.push([BI[n + Math.max(0, Math.min(4, q[0] - 2))], q[1] * k]); });
      var m = {}; r.forEach(function (q) { m[q[0]] = (m[q[0]] || 0) + q[1]; }); return Object.keys(m).map(function (b) { return [+b, m[b]]; });
    };
    // 尾骨與最裡面那一束
    X.tube([[0, 0.052, 0.050], [0.26, 0.082, 0.072], [0.62, 0.114, 0.092], [1.02, 0.106, 0.084], [1.40, 0.050, 0.040]].map(function (r) { var p = tailAt(r[0]); return [p[0], p[1], p[2], r[1], r[2]]; }), 6, function (k, i, t, a) { return { b: bn(t * 1.4), S: [Math.sin(a) * 0.5 + 0.5 * Math.cos(a * 2), t * 0.76, 0.05, 8], m: [0.55, 0, 0, 0.3], ao: 0.5 + 0.3 * sm(0, 0.4, t) }; }, { ref: [0, 0, 1] });
    // 一束一束的長毛：[左右, 前後, 從哪裡長出來, 到哪裡, 扭轉的相位]，長短不一，末端收成尖
    var N = 6, RD = [0.034, 0.056, 0.066, 0.066, 0.055, 0.036, 0.003];
    [[-0.080, -0.045, 0.16, 1.62, 0.0], [0.084, -0.040, 0.20, 1.72, 1.9], [0.0, -0.075, 0.12, 1.80, 3.4], [-0.056, 0.060, 0.24, 1.86, 4.6], [0.060, 0.055, 0.28, 1.68, 0.9], [-0.115, 0.010, 0.36, 1.44, 2.6], [0.118, 0.005, 0.40, 1.52, 5.5]].forEach(function (q, n) {
      var L = [], i, d, p, w;
      for (i = 0; i <= N; i++) { d = lerp(q[2], Math.min(TARC.L, q[3]), i / N); p = tailAt(d); w = 0.030 * sm(0, 0.5, i / N); L.push([p[0] + q[0] * (1.10 - 0.32 * i / N) + w * Math.sin(q[4] + i * 1.35), p[1], p[2] + q[1] * (1 - 0.3 * i / N) + w * Math.cos(q[4] * 1.7 + i * 1.15), RD[i] * 1.2, RD[i] * 0.74]); }
      X.tube(L, 4, function (k, i, u, an) { var d = lerp(q[2], Math.min(TARC.L, q[3]), u); return { b: bn(d, SG.clamp(q[0] * 12, -0.92, 0.92)), S: [0.5 * Math.sin(an + n) + n * 1.37, d / TARC.L * 1.02, n / 8 + 0.1, 8], m: [0.55, 0, 0, 0.3], ao: 0.62 + 0.38 * Math.abs(Math.sin(an)) }; }, { ref: [0, 0, 1] });
    });
  }

  /* ==================================================================== 裝備 */
  /* 貼著身體的東西共用：從裡面往外找身體表面、抄最近的身體頂點的骨骼權重（身體怎麼彎，皮帶就怎麼彎，不會穿出來） */
  function Wrap(M) {
    var g = M.geometry.attributes, pos = g.position.array, si = g.skinIndex.array, sw = g.skinWeight.array, n = pos.length / 3;
    this.surf = function (c, d, o, maxT) {                 // c = 裡面的一點、d = 方向、o = 離表面多遠
      var lo = 0, hi = maxT || 1.2, m, i;
      for (i = 0; i < 18; i++) { m = (lo + hi) * 0.5; if (M.dist(c[0] + d[0] * m, c[1] + d[1] * m, c[2] + d[2] * m) < (o || 0)) lo = m; else hi = m; }
      return add(c, d, lo);
    };
    this.nrm = function (p) { var e = 0.012, f = function (x, y, z) { return M.dist(p[0] + x, p[1] + y, p[2] + z); }; return norm([f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)]); };
    this.skin = function (p) {
      var bi = [0, 0, 0], bd = [1e9, 1e9, 1e9], i, q, d, w = {}, x = p[0], y = p[1], z = p[2], dx, dy, dz;
      for (i = 0; i < n; i++) { dx = pos[i * 3] - x; dy = pos[i * 3 + 1] - y; dz = pos[i * 3 + 2] - z; d = dx * dx + dy * dy + dz * dz; if (d < bd[2]) { q = d < bd[0] ? 0 : d < bd[1] ? 1 : 2; bd.splice(q, 0, d); bi.splice(q, 0, i); bd.length = bi.length = 3; } }
      for (q = 0; q < 3; q++) { d = 1 / (bd[q] + 1e-4); for (i = 0; i < 4; i++) if (sw[bi[q] * 4 + i] > 0) w[si[bi[q] * 4 + i]] = (w[si[bi[q] * 4 + i]] || 0) + sw[bi[q] * 4 + i] * d; }
      return Object.keys(w).map(function (b) { return [+b, w[b]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4);
    };
  }
  /* 一條帶子：path = 表面上的點，hw 半寬、th 厚；截面是梯形（三個面）。S = [沿長度（公尺）, 橫向 -1..1, 半寬, 部位] */
  function strap(X, W, path, hw, th, o) {
    var K = path.length - 1, s = 0, L = path.map(function (p, i) { if (i) s += len(sub(p, path[i - 1])); return s; }), F = path.map(function (p, i) {
      var a = o.loop ? path[(i + 1) % K || (i === K ? 1 : 0)] : path[Math.min(K, i + 1)], b = o.loop ? path[i === 0 ? K - 1 : i - 1] : path[Math.max(0, i - 1)], n = o.nrm ? o.nrm(p) : W.nrm(p);
      return [norm(cross(sub(a, b), n)), n, o.bones || (o.skin || W.skin)(p)];
    });
    var C = [[-1.0, -0.004], [-0.86, 1], [0.86, 1], [1.0, -0.004]];
    X.grid(3, K, function (i, k) { var c = C[i], f = F[k], h = typeof hw === 'function' ? hw(k / K) : hw; return { p: add(add(path[k], f[0], c[0] * h), f[1], c[1] < 0 ? c[1] : th), b: f[2], S: [L[k], c[0], h, o.id], U: o.U || [1, 0, 0, 0], m: o.m, ao: i === 0 || i === 3 ? 0.5 : 1, dA: o.dA || 0 }; },
      { out: function (p) { var best = 0, bd = 1e9; path.forEach(function (q, i) { var d = len(sub(p, q)); if (d < bd) { bd = d; best = i; } }); return F[best][1]; } });
  }
  function gear(X, M, BI) {
    // 胸前的東西（胸甲、頸環前半、胸帶前端）跟著 gem 骨：低頭時被脖子往前下方推開，不會被頸羽吃掉
    var front = function (p, k) { var g = 0.92 * (k || sm(0.80, 1.08, p[2])), b = W.skin(p); return b.slice(0, 3).map(function (q) { return [q[0], q[1] * (1 - g)]; }).concat([[BI.gem, g * b.slice(0, 3).reduce(function (a, q) { return a + q[1]; }, 0)]]); };
    var W = new Wrap(M), i, L = { id: 9, m: LEATHER, dA: 0.6 }, G = { id: 11, m: GOLD };
    var path = function (n, fn, off) { var a = []; for (var i = 0; i <= n; i++) { var q = fn(i / n); a.push(W.surf(q[0], norm(q[1]), off)); } return a; };
    // ---- 鞍褥：貼著背的一塊厚布，四角略長；邊緣往內收，看得到厚度 ----
    var zs = [0.27, 0.262, 0.16, 0.0, -0.17, -0.34, -0.50, -0.612, -0.62], NA = 14;
    X.grid(NA, zs.length - 1, function (i, j) {
      var e = i === 0 || i === NA || j === 0 || j === zs.length - 1, u = i <= 1 ? (i ? 0.012 : 0) : i >= NA - 1 ? (i === NA ? 1 : 0.988) : (i - 1) / (NA - 2), a = (u - 0.5) * 2, z = zs[j], cz = Math.abs((z + 0.175) / 0.445);
      var ang = a * (1.86 + 0.10 * cz * cz), p = W.surf([0, 1.55, z], [Math.sin(ang), Math.cos(ang), 0], e ? -0.004 : 0.019), y = W.skin(p);
      return { p: p, b: y, S: [(z + 0.175), Math.abs(a) * 0.80, Math.min((1 - Math.abs(a)) * 0.80, 0.445 - Math.abs(z + 0.175)), 10], m: CLOTH, ao: e ? 0.4 : 1, U: [0, a > 0 ? 1 : -1, 0, 0] };
    }, { out: function (p) { return sub(p, [0, 1.5, p[2]]); } });
    // ---- 皮帶：肚帶、胸帶、臀帶、尾鞦、吊袋帶 ----
    strap(X, W, path(9, function (t) { var a = lerp(1.25, TAU - 1.25, t); return [[0, 1.5, 0.03], [Math.sin(a), Math.cos(a), 0]]; }, 0.004), 0.046, 0.013, L);
    [-1, 1].forEach(function (s) {
      strap(X, W, path(7, function (t) { var a = lerp(PI / 2, 0.16, Math.pow(t, 0.9)); return [[0, lerp(1.66, 1.42, Math.pow(t, 0.8)), lerp(0.16, 0.80, Math.pow(t, 0.7))], [s * Math.sin(a), 0, Math.cos(a)]]; }, 0.004), 0.036, 0.013, opt(L, { skin: front }));
      strap(X, W, path(12, function (t) { var a = lerp(PI / 2, PI, Math.pow(sm(0.20, 1.12, t) / sm(0.20, 1.12, 1), 0.9)); return [[0, lerp(1.62, 1.50, t), lerp(-0.52, -1.02, sm(0, 0.7, t))], [s * Math.sin(a), 0, Math.cos(a)]]; }, 0.012), 0.034, 0.012, L);          // 臀部鼓、轉得急：點要密，帶子才不會陷進肉裡斷成兩截
    });
    strap(X, W, path(4, function (t) { return [[0, 1.6, lerp(-0.50, -1.27, t)], [0, 1, 0]]; }, 0.004), 0.026, 0.012, L);
    strap(X, W, path(6, function (t) { var a = lerp(-1.0, 1.0, t); return [[0, 1.45, -0.80], [Math.sin(a), Math.cos(a), 0]]; }, 0.004), 0.040, 0.014, L);
    // ---- 頸環：一圈往下斜的金片 ----
    var nc = lerp3(NK[0], NK[1], 0.42), nt = norm(sub(NK[1], NK[0])), nu = norm(cross([1, 0, 0], nt)), ring = [];
    for (i = 0; i <= 14; i++) { var a = TAU * i / 14, d = norm(add(add([Math.sin(a), 0, 0], nu, -Math.cos(a)), nt, -0.10 - 0.16 * (0.5 + 0.5 * Math.cos(a)))); ring.push(W.surf(nc, d, 0.012)); }
    strap(X, W, ring, function (t) { return 0.046 + 0.022 * Math.pow(Math.abs(Math.cos(PI * t)), 2); }, 0.018, opt(G, { loop: true, skin: front, U: [2, 0, 0, 0] }));
    // ---- 胸甲飾：盾形金片，中央一顆大寶石 ----
    var gemB = [[BI.gem, 1]];
    X.grid(8, 5, function (i, j) {
      var e = i === 0 || i === 8 || j === 5 || j === 0, u = (i - 4) / 4, v = j / 5, hw = 0.235 * (1 - 0.80 * Math.pow(v, 1.8)) + 0.012, y = 1.555 - 0.36 * v - 0.055 * (1 - u * u) * (1 - v) + (e ? 0 : 0), ang = u * hw / 0.40;
      var p = W.surf([0, y, 0.82], norm([Math.sin(ang), 0, Math.cos(ang)]), e ? 0.004 : 0.026 + 0.012 * (1 - u * u));
      return { p: p, b: front(p, 1), S: [u * hw, 1.40 - y, Math.min((1 - Math.abs(u)) * hw, v * 0.36, (1 - v) * 0.36), 11], U: [3, 0, 0, 0], m: GOLD, ao: e ? 0.5 : 1 };
    }, { out: [0, 0, 1] });
    var gc = add(W.surf([0, 1.405, 0.82], [0, 0, 1], 0.03), [0, 0, 0]), gn = W.nrm(W.surf([0, 1.405, 0.82], [0, 0, 1], 0)); GEMP = add(gc, gn, 0.05);
    jewel(X, gc, gn, [0.060, 0.074, 0.040], gemB, 0, 9, true);
    // ---- 前腳腕、後腿球節、尾根的金環 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', S = function (p) { return mir(p, s); };
      band(X, S([0.362, 0.335, 0.841]), norm(S([0.007, 0.855, -0.24])), [0.064, 0.064, 0.062], 0.090, [[BI['el' + k], 1]], 4, null, 7);
      band(X, S([0.275, 0.355, -1.262]), [0, 1, 0.02], [0.055, 0.059, 0.053], 0.070, [[BI['hk' + k], 1]], 4, null, 6);
      // 流蘇：胸帶與肚帶上
      tassel(X, W.surf([0, 1.44, 0.42], norm([s, -0.05, 0.12]), 0.02), 0.20, [[BI['ta' + k], 1]]);
      tassel(X, W.surf([0, 1.30, 0.05], norm([s, -0.12, 0]), 0.02), 0.19, [[BI['tb' + k], 1]]);
    });
    band(X, lerp3(TL[0], TL[1], 0.72), norm(sub(TL[0], TL[1])), [0.074, 0.082, 0.078], 0.075, [[BI.tz0, 1]], 4, [0, 0, 1]);
    // ---- 卷軸與皮筒 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      SCR.forEach(function (q, j) {
        var a = mir(q.a, s), b = mir(q.b, s), T = norm(sub(b, a)), H = len(sub(b, a)), at = function (t, r) { return add(a, T, H * t).concat(r); }, sb = [[BI.spine, 1]], cb = [[BI['sc' + j + k], 1]], r = q.r;
        X.tube([at(-0.09, 0.034), at(-0.05, r + 0.014), at(0.52 - 0.05 * j, r + 0.018)], 6, function (e, i, t, an) { return { b: sb, S: [an * r, t * H * 0.62, t > 0.6 ? 0.0 : 0.03, 9], U: [2, t, 0, 0], m: LEATHER, dA: 0.6, ao: e ? 1 : 0.6 }; });
        X.tube([at(0.30, r), at(0.90, r), at(0.90, r * 0.36)], 6, function (e, i, t, an) { return { b: cb, S: [an / TAU, e < 2 ? 0.3 + 0.6 * e : 0.9, e < 2 ? 1 : 0.42, 13], U: [e === 2 ? 1 : 0, s * j, 0, 0], m: PAPER, ao: e === 0 ? 0.4 : e === 2 ? 0.6 : 1 }; });
        X.tube([at(0.895, r * 0.36), at(0.955, r * 0.62), at(1.015, 0.012)], 6, function (e, i, t, an) { return { b: cb, S: [an / TAU, 0.9, 0.42, 11], U: [0, 0, 0, 0], m: GOLD, ao: e ? 1 : 0.6 }; });          // 金頭另外接：跟紙共用頂點的話，部位編號會從 13 內插過 12（寶石），變成一圈紅藍條紋
        // 蠟封：貼在卷軸朝外的那一面
        var o = norm(sub([s, 0.1, 0.12], mul(T, dot([s, 0.1, 0.12], T)))), wc = add(add(a, T, H * 0.70), o, r + 0.001), u = cross(T, o), c0 = X.v({ p: add(wc, o, 0.010), n: o, b: cb, S: [0, 0, 0, 13], U: [2, 0, 0, 0], m: [0.35, 0, 0, 0] }), rg = [];
        for (var m = 0; m < 6; m++) { var an = TAU * m / 6; rg.push(X.v({ p: add(add(add(wc, u, Math.cos(an) * 0.030), T, Math.sin(an) * 0.032), o, -0.004), n: add(o, add(mul(u, Math.cos(an)), mul(T, Math.sin(an)))), b: cb, S: [Math.cos(an), Math.sin(an), 0, 13], U: [2, 0, 0, 0], m: [0.35, 0, 0, 0] })); }
        for (m = 0; m < 6; m++) X.tri(c0, rg[m], rg[(m + 1) % 6]);
      });
      // 綁住三支皮筒的寬皮帶
      var mid = SCR.map(function (q) { return add(lerp3(mir(q.a, s), mir(q.b, s), 0.22), [s * (q.r + 0.018), 0, 0]); }), f = add(mid[0], [-s * 0.07, 0, 0.09]), e = add(mid[2], [-s * 0.07, 0, -0.09]);
      strap(X, W, [f].concat(mid, [e]), 0.030, 0.010, opt(L, { nrm: function () { return norm([s, 0.25, 0]); }, bones: [[BI.spine, 1]] }));
    });
    // ---- 袋口的財寶、束口繩 ----
    [-1, 1].forEach(function (s) { hoard(X, BI, s); });
  }
  var GEMP = [0, 1.40, 1.30];
  /* 寶石：八角的檯面＋斜面。r = [寬, 高, 厚]；set = 外圈的金座 */
  function jewel(X, c, n, r, b, col, k, set) {
    var u = norm(cross(UP, n)); if (Math.abs(n[1]) > 0.9) u = norm(cross([0, 0, 1], n)); var v = cross(n, u), at = function (a, f, h) { return add(add(add(c, u, Math.cos(a) * r[0] * f), v, Math.sin(a) * r[1] * f), n, r[2] * h); }, i, j;
    if (set) X.grid(k, 2, function (i, j) { var a = TAU * i / k; return { p: at(a, [1.42, 1.32, 0.98][j], [-0.35, 0.36, 0.30][j]), b: b, S: [a * 0.06, j * 0.02, 0.02, 11], U: [0, 0, 0, 0], m: GOLD, ao: j === 1 ? 1 : 0.55 }; }, { wrap: true, out: n });
    var rows = [[1.0, 0.18], [0.86, 0.72], [0.52, 1.0]], cen = X.v({ p: at(0, 0, 1.02), n: n, b: b, S: [0, 0, 0, 12], U: [col, 0, 0, 0], m: GEM });
    for (i = 0; i < k; i++) {                              // 每個小平面用自己的法線，切割面才利
      var a0 = TAU * i / k, a1 = TAU * (i + 1) / k;
      for (j = 0; j < 2; j++) {
        var q = [at(a0, rows[j][0], rows[j][1]), at(a1, rows[j][0], rows[j][1]), at(a1, rows[j + 1][0], rows[j + 1][1]), at(a0, rows[j + 1][0], rows[j + 1][1])], m = norm(cross(sub(q[1], q[0]), sub(q[3], q[0]))), id = q.map(function (p, e) { return X.v({ p: p, n: m, b: b, S: [Math.cos(e === 0 || e === 3 ? a0 : a1) * rows[j + (e > 1 ? 1 : 0)][0], Math.sin(e === 0 || e === 3 ? a0 : a1) * rows[j + (e > 1 ? 1 : 0)][0], (i * 0.37) % 1, 12], U: [col, 0, 0, 0], m: GEM }); });
        X.tri(id[0], id[1], id[2]); X.tri(id[0], id[2], id[3]);
      }
      var t0 = X.v({ p: at(a0, 0.52, 1.0), n: n, b: b, S: [Math.cos(a0) * 0.52, Math.sin(a0) * 0.52, 0.5, 12], U: [col, 0, 0, 0], m: GEM }), t1 = X.v({ p: at(a1, 0.52, 1.0), n: n, b: b, S: [Math.cos(a1) * 0.52, Math.sin(a1) * 0.52, 0.5, 12], U: [col, 0, 0, 0], m: GEM });
      X.tri(cen, t0, t1);
    }
  }
  /* 一枚金幣：正反兩張方片，圓形、壓紋都在著色器裡；th = 厚度的一半 */
  function coin(X, c, u, v, R, b, th) {
    var n = cross(u, v); [1, -1].forEach(function (f) {
      var id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { return X.v({ p: add(add(add(c, u, q[0] * R), v, q[1] * R), n, f * th), n: mul(n, f), b: b, S: [q[0] * f, q[1], 0, 11], U: [8, 0, 0, 0], m: GOLD }); });
      if (f > 0) { X.tri(id[0], id[1], id[2]); X.tri(id[0], id[2], id[3]); } else { X.tri(id[0], id[2], id[1]); X.tri(id[0], id[3], id[2]); }
    });
  }
  /* 套在腿上、尾根上的金環：r = 三圈的半徑、h = 高 */
  function band(X, c, ax, r, h, b, pat, ref, n) {
    X.tube([[-0.5, r[0] - 0.010], [-0.36, r[0] + 0.003], [0.36, r[2] + 0.003], [0.5, r[2] - 0.010]].map(function (q) { return add(c, ax, q[0] * h).concat(q[1]); }), n || 8,
      function (k, i, t, a) { return { b: b, S: [a * r[1], (t - 0.5) * h, Math.min(t, 1 - t) * h, 11], U: [pat, 0, 0, 0], m: GOLD, ao: k === 0 || k === 3 ? 0.45 : 1 }; }, { ref: ref || [0, 0, 1] });
  }
  /* 流蘇：金的結＋散開的線 */
  function tassel(X, p, h, b) {
    X.tube([p.concat(0.006), add(p, UP, -0.028).concat(0.026), add(p, UP, -0.060).concat(0.017), add(p, UP, -h).concat(0.034)], 4, function (k, i, t, a) { var g = k < 2; return { b: b, S: [a * 0.02, k === 2 ? 0 : k === 3 ? 1 : 0.01 * k, 0.01, g ? 11 : 10], U: g ? [0, 0, 0, 0] : [2, 0, 0, 0], m: g ? GOLD : CLOTH, ao: k === 2 ? 0.6 : 1 }; }, { ref: [0, 0, 1] });
  }
  /* 袋口：一堆金幣（圓頂，錢幣在著色器裡畫）＋ 幾枚翹起來的、金杯、寶石、束口繩（珍珠項鍊與金鍊在「鍊子」一節） */
  function hoard(X, BI, s) {
    var k = s < 0 ? 'L' : 'R', c = mir(BAG.mouth, s), bt = [[BI['bt' + k], 1]], bg = [[BI['bg' + k], 1]], i;
    X.grid(7, 3, function (i, j) { var a = TAU * i / 7, r = [0.108, 0.088, 0.048, 0.0][j]; return { p: [c[0] + Math.cos(a) * r, c[1] + [0.0, 0.052, 0.088, 0.100][j], c[2] + Math.sin(a) * r * 1.05], b: bt, S: [Math.cos(a) * r, Math.sin(a) * r, s, 15], m: GOLD, ao: j === 0 ? 0.4 : 1 }; }, { wrap: true, out: UP });
    [[0.055, 0.085, 0.045, 0.5, 0.5], [-0.045, 0.098, -0.050, -0.6, 0.3], [0.075, 0.058, -0.050, 1.0, -0.3], [0.010, 0.108, 0.070, 0.2, 0.9]].forEach(function (q, m) {      // 翹起來的金幣
      var n = norm([s * q[3], 1, q[4]]), u = norm(cross(n, [0, 0, 1])); coin(X, [c[0] + s * q[0], c[1] + q[1], c[2] + q[2]], u, cross(n, u), 0.038, bt, 0.004);
    });
    if (s > 0) {                                           // 右袋：斜插著的金杯；左袋：金塊
      var g0 = [c[0] - 0.035, c[1] + 0.06, c[2] + 0.03], gt = norm([-0.18, 1, 0.28]);
      X.tube([[0.02, 0.012], [0.070, 0.014], [0.105, 0.046], [0.165, 0.050], [0.163, 0.040], [0.11, 0.026]].map(function (q) { return add(g0, gt, q[0]).concat(q[1]); }), 6, function (e, i, t, a) { return { b: bt, S: [a * 0.05, t * 0.2, 0.02, 11], U: [e > 3 ? 0 : 4, 0, 0, 0], m: GOLD, ao: e > 3 ? 0.35 : e < 2 ? 0.6 : 1 }; });
    } else {
      [[-0.02, 0.10, 0.02, 0.5], [0.05, 0.075, -0.01, -0.7]].forEach(function (q) {
        var p = [c[0] + s * q[0], c[1] + q[1], c[2] + q[2]], ax = norm([Math.sin(q[3]), 0.32, Math.cos(q[3])]);
        X.tube([[-0.06, 0.004], [-0.059, 0.034], [0.059, 0.030], [0.06, 0.004]].map(function (e) { return add(p, ax, e[0]).concat(e[1]); }), 4, function (e, i, t, a) { return { b: bt, S: [a * 0.03, t * 0.12, 0.012, 11], U: [0, 0, 0, 0], m: GOLD }; }, { turn: PI / 4 });
      });
    }
    [[-0.055, 0.082, 0.052, 0.027, 1], [0.020, 0.118, -0.030, 0.024, 2], [0.085, 0.045, 0.062, 0.022, 0], [-0.03, 0.10, -0.075, 0.020, 1]].forEach(function (q, m) {      // 寶石：八面體
      var p = [c[0] + s * q[0], c[1] + q[1], c[2] + q[2]], R = q[3], ax = [norm([0.4 * s, 1, 0.3 - 0.2 * m])], j; ax.push(norm(cross(ax[0], [0, 0, 1]))); ax.push(cross(ax[0], ax[1]));
      for (j = 0; j < 8; j++) {
        var e = [j & 1 ? 1 : -1, j & 2 ? 1 : -1, j & 4 ? 1 : -1], T = [add(p, ax[0], e[0] * R), add(p, ax[1], e[1] * R), add(p, ax[2], e[2] * R)], n = norm(add(add(mul(ax[0], e[0]), ax[1], e[1]), ax[2], e[2])), id = T.map(function (x, z) { return X.v({ p: x, n: n, b: bt, S: [z === 0 ? 1 : 0, z === 1 ? 1 : 0, (j * 0.29) % 1, 12], U: [q[4], 0, 0, 0], m: GEM }); });
        if (dot(cross(sub(T[1], T[0]), sub(T[2], T[0])), n) > 0) X.tri(id[0], id[1], id[2]); else X.tri(id[0], id[2], id[1]);
      }
    });
    // 束口的粗繩
    X.tube([[-0.02, 0.098], [0, 0.112], [0.02, 0.098]].map(function (q) { return [c[0] - s * 0.004, c[1] - 0.062 + q[0], c[2], q[1]]; }), 9, function (e, i, t, a) { return { b: bg, S: [a * 0.11, t - 0.5, 0.02, 14], U: [2, 0, 0, 0], m: MATTE, ao: e === 1 ? 1 : 0.6 }; }, { ref: [0, 0, 1] });
  }
  var DOME = [[0, 1], [0.58, 1], [1.04, 1.005], [1.36, 1.09], [1.80, 1.04]];                                            // 圓頂的剖面：[離正對方向幾弧度, 半徑是眼球的幾倍]
  /* 頭上的零件（頭部局部座標；骨頭編號直接用整隻的）：眼睛、舌頭、額飾 */
  function headBits(X, BI, H) {
    var hB = [[BI.head, 1]], jB = [[BI.jaw, 1]], O = function (p) { return p; };
    [-1, 1].forEach(function (s) {
      // 眼球與眼皮是同一個圓頂：中間是眼球，外圈鼓起來一點（眼皮的厚度）再收進眼窩。S = 從眼球中心往外的方向（x 往喙、y 上、z 正對），眼裂的形狀在著色器裡算
      var F = eyeFrame(s), n = 28, R = DOME, ring = R.map(function (q, j) {
        var r = []; for (var i = 0; i < (j ? n : 1); i++) { var b = TAU * i / n, a = q[0], x = Math.sin(a) * Math.cos(b), y = Math.sin(a) * Math.sin(b), z = Math.cos(a), d = add(add(mul(F.U, x), F.V, y), F.N, z); r.push(X.v({ p: add(F.c, d, EYER * q[1]), n: d, b: hB, S: [x * F.fw, y, z, 4], U: [s, 0, 0, 0], m: [0.08, 0, 0, 0] })); }
        return r;
      });
      for (var j = 1; j < R.length; j++) for (var i = 0; i < n; i++) { var e = (i + 1) % n, p = ring[j - 1], q = ring[j]; if (j === 1) X.tri(p[0], q[i], q[e]); else { X.tri(p[i], q[i], q[e]); X.tri(p[i], q[e], p[e]); } }
    });
    X.grid(4, 4, function (i, j) { var a = i / 2 - 1, z = [0.085, 0.16, 0.24, 0.31, 0.352][j]; return { p: O([a * [0.034, 0.033, 0.027, 0.017, 0.003][j], [-0.048, -0.037, -0.030, -0.023, -0.014][j] - 0.014 * a * a, z]), b: jB, S: [a, j / 4, 0, 5], m: [0.28, 0, 0, 0], ao: 0.45 + 0.14 * j }; }, { out: UP });
    // 嘴角的皮膜：上緣跟著上喙、下緣跟著下喙，中間往嘴角收 → 張嘴時撐開成一片弧形的皮，閉嘴時折在裡面
    var hj = function (k) { return [[BI.head, 1 - k], [BI.jaw, k]]; };
    [-1, 1].forEach(function (s) {
      X.grid(3, 4, function (i, j) {
        var v = j / 4, m = Math.sin(PI * v), z = lerp([0.310, 0.245, 0.180, 0.105][i], [0.208, 0.180, 0.145, 0.098][i], m), x = lerp([0.052, 0.067, 0.080, 0.090][i], [0.064, 0.074, 0.084, 0.090][i], m), y = lerp(-0.012, -0.046, v);
        return { p: O([s * x, y, z]), b: hj(sm(0, 1, v)), S: [i / 3, v, 1, 5], m: [0.4, 0, 0, 0], ao: 0.75 + 0.25 * (1 - m) };
      }, { out: [s, 0, 0.2], back: function (v) { v.S = [v.S[0], v.S[1], 1.2, 5]; v.ao *= 0.7; return v; } });
    });
    // 喉嚨：上顎 → 往裡面收成一個黑洞 → 下喙底
    X.grid(4, 4, function (i, j) { var a = i / 2 - 1, v = j / 4, m = Math.sin(PI * v); return { p: O([a * lerp(0.074, 0.030, m), lerp(-0.004, -0.066, v), lerp(0.200, 0.142, Math.sqrt(m))]), b: hj(v), S: [a, v, 2, 5], m: [0.4, 0, 0, 0], ao: 1 - 0.6 * m }; }, { out: [0, 0, 1] });
    // 額飾：沿著額頭的一片金葉、一顆小寶石；額帶繞過眼睛後面
    var W = new Wrap(H), surf = function (c, d, o) { return W.surf(c, norm(d), o, 0.5); };
    X.grid(4, 4, function (i, j) {
      var u = (i - 2) / 2, v = j / 4, e = Math.abs(u) === 1 || v === 0 || v === 1, z = lerp(0.045, 0.262, v), w = 0.052 * Math.sin(PI * (0.16 + 0.80 * Math.pow(v, 0.8))) + 0.006, p = surf([0, 0.06, z], [u * w, 0.13, 0], e ? 0.002 : 0.012);
      return { p: O(p), b: hB, S: [u * w, (v - 0.5) * 0.22, Math.min((1 - Math.abs(u)) * w, v * 0.2, (1 - v) * 0.2), 11], U: [3, 0, 0, 0], m: GOLD, ao: e ? 0.55 : 1 };
    }, { out: UP });
    var gp = surf([0, 0.06, 0.135], [0, 1, 0.06], 0.012); jewel(X, O(gp), norm([0, 1, 0.25]), [0.017, 0.024, 0.014], hB, 0, 6, false);
    [-1, 1].forEach(function (s) {
      var pts = [], i; for (i = 0; i <= 6; i++) { var a = lerp(0.30, 2.62, i / 6); pts.push(surf([0, 0.03, 0.062 - 0.02 * i / 6], [s * Math.sin(a), Math.cos(a), 0], 0.001)); }
      var F = pts.map(function (p) { return norm(sub(p, [0, 0.03, 0.05])); }), l = 0;
      X.grid(2, 6, function (i, j) { if (j && !i) l += len(sub(pts[j], pts[j - 1])); return { p: O(add(add(pts[j], [0, 0, 1], (i - 1) * 0.0125), F[j], i === 1 ? 0.010 : 0.001)), b: hB, S: [l, i - 1, 0.0125, 11], U: [6, 0, 0, 0], m: GOLD, ao: i === 1 ? 1 : 0.6 }; }, { out: function (p) { return sub(p, O([0, 0.03, 0.05])); } });
    });
    return W;
  }
  /* 脖子的羽毛跟著哪幾根骨頭動：中段（rf2）、上段（rf3）各分前（喉）、後（頸背）、左、右四塊，彎脖子時一邊蓬起來、一邊貼平（hacklePose） */
  var HKB = []; [[2, 1, 0.60], [3, 2, 0.55]].forEach(function (q) { var c = lerp3(NK[q[1]], NK[q[1] + 1], q[2]).slice(0, 3); ['F', 'B', 'L', 'R'].forEach(function (d) { HKB.push({ n: 'h' + q[0] + d, par: 'rf' + q[0], c: c }); }); });
  /* 一根披羽（六個點、四個三角形）：根部收成一點藏在皮膚底下，最寬在三分之一處，往下收尖。p 表面上的點、dir 垂下的方向、d 朝外、tipB 羽尖跟著哪幾根骨頭、bow 往外拱多少
   * S.x 是真正的橫向位置（± 1 = 最寬處的邊），外形在著色器裡修圓 */
  function hackle(X, p, dir, d, L, w, pos, rnd, W, tipB, bow) {
    var D = norm(dir), side = norm(cross(d, D)), out = cross(D, side); if (dot(out, d) < 0) { side = mul(side, -1); out = mul(out, -1); }
    var b0 = W.skin(p).slice(0, 2), s2 = b0.reduce(function (a, q) { return a + q[1]; }, 0), mix = function (k) { var m = {}; b0.forEach(function (q) { m[q[0]] = (m[q[0]] || 0) + q[1] / s2 * (1 - k); }); tipB.forEach(function (q) { m[q[0]] = (m[q[0]] || 0) + q[1] * k; }); return Object.keys(m).map(function (b) { return [+b, m[b]]; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 4); };
    var at = function (a, v, k) { var h = (bow === undefined ? 0.05 : bow) * v * (1 - v) + 0.016 * v + (a ? 0 : 0.004); return X.v({ p: add(add(add(p, D, L * v), side, a * w * 0.5), out, h), n: add(add(out, side, a * 0.45), D, 0.25 * (v - 0.4)), b: mix(k), S: [a, v, rnd, 6], U: [4, 1, L, pos], m: [0.62, 0, 0, 0.12], ao: 0.86 + 0.14 * Math.min(1, v * 1.4) }); };
    var r = at(0, 0, 0), a0 = at(-1, 0.34, 0.35), a1 = at(1, 0.34, 0.35), c0 = at(-0.74, 0.74, 0.88), c1 = at(0.74, 0.74, 0.88), t = at(0, 1, 1), f = dot(cross(D, side), out) > 0;
    [[r, a0, a1], [a0, c0, c1], [a0, c1, a1], [c0, t, c1]].forEach(function (q) { if (f) X.tri(q[0], q[1], q[2]); else X.tri(q[0], q[2], q[1]); });
  }
  /* 頸羽、胸前與羽毛褲的羽尖：輪廓才會毛毛的，不會像一顆光滑的球 */
  function ruff(X, M, BI, H) {
    var W = new Wrap(M);
    /* 繞著脖子的一圈：c 圓心、T 脖子的方向、n 幾根、bone = rf1（整圈一起）或 2、3（分前後左右） */
    var ringOf = function (c, T, n, turn, L, w, bone, lift, pos) {
      var u = norm(cross([0, 0, 1], T)), v = cross(T, u), i, a, d, j, ca, sa, tb;
      for (i = 0; i < n; i++) {
        j = (i * 0.618 + n * 0.1) % 1; a = TAU * (i + turn + 0.35 * (((i * 5) % 7) / 7 - 0.5)) / n; ca = Math.cos(a); sa = Math.sin(a); d = norm(add(mul(u, ca), v, sa));
        tb = bone === 1 ? [[BI.rf1, 1]] : [[BI['h' + bone + (ca > 0 ? 'L' : 'R')], ca * ca], [BI['h' + bone + (sa > 0 ? 'F' : 'B')], sa * sa]].filter(function (q) { return q[1] > 0.02; });
        var P0 = W.surf(add(c, T, 0.11 * (((i * 3) % 5) / 5 - 0.4)), d, -0.010), dr = norm(add(add(mul(T, -1), d, lift), cross(T, d), 0.16 * (j - 0.5))), Lh = L * (0.82 + 0.36 * ((i * 7 % 5) / 4)), un = W.skin(add(P0, dr, Lh)), us = un.reduce(function (z, q) { return z + q[1]; }, 0);
        tb = un.map(function (q) { return [q[0], 0.55 * q[1] / us]; }).concat(tb.map(function (q) { return [q[0], 0.45 * q[1]]; }));      // 羽尖一半貼著底下那塊皮膚走，彎脖子才不會整片翹起來
        hackle(X, P0, dr, d, Lh, w * (0.92 - 0.14 * j), pos, j, W, tb, 0.05);
      }
    };
    var T = function (i) { return norm(sub(NK[i + 1], NK[i])); };
    ringOf(lerp3(NK[2], NK[3], 0.86), T(2), 15, 0.5, 0.20, 0.080, 3, 0.15, 0.0);
    ringOf(lerp3(NK[2], NK[3], 0.45), T(2), 18, 0, 0.24, 0.086, 3, 0.13, 0.1);
    ringOf(lerp3(NK[1], NK[2], 0.98), T(1), 20, 0.5, 0.26, 0.092, 2, 0.12, 0.2);
    ringOf(lerp3(NK[1], NK[2], 0.52), T(1), 21, 0, 0.28, 0.100, 2, 0.11, 0.35);
    ringOf(lerp3(NK[1], NK[2], 0.08), T(1), 21, 0.5, 0.29, 0.108, 1, 0.10, 0.5);
    // 披羽：胸甲下面一排長羽垂在兩腿之間；肩頭到上臂外側兩排往後下方蓋住
    for (var i = 0; i < 13; i++) { var a = (i - 6) / 6, d = norm([Math.sin(a * 0.85), -0.35 - 0.12 * (i % 2), Math.cos(a * 0.85)]), p = W.surf([0, 1.42 + 0.05 * a * a, 0.86], d, -0.010), sk = W.skin(p); hackle(X, p, norm([Math.sin(a) * 0.16, -1, 0.10]), W.nrm(p), 0.32 + 0.07 * ((i * 3) % 4) / 3 - 0.05 * Math.abs(a), 0.120, 0.62, (i * 0.618) % 1, W, sk, 0.07); }
    [-1, 1].forEach(function (s) {
      [[1.55, 1.00, 0.30], [1.52, 0.91, 0.33], [1.51, 0.82, 0.35], [1.53, 0.73, 0.34], [1.57, 0.64, 0.32], [1.62, 0.56, 0.28], [1.31, 0.96, 0.32], [1.28, 0.88, 0.35], [1.27, 0.80, 0.36], [1.29, 0.72, 0.34], [1.34, 0.64, 0.31], [1.40, 0.56, 0.28]].forEach(function (q, i) {
        var p = W.surf([s * 0.10, q[0], q[1]], [s, 0, 0.12], -0.012), n = W.nrm(p), sk = W.skin(p); hackle(X, p, norm(sub([s * 0.05, -1, -0.34], mul(n, dot([s * 0.05, -1, -0.34], n) * 0.8))), n, q[2], 0.125, 0.72, (i * 0.618 + 0.2) % 1, W, sk, 0.03);
      });
    });
    // 羽毛褲：蓋住羽毛與鱗片脛的交界
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', c = mir([0.369, 0.71, 0.737], s), T2 = norm(mir([0.01, 0.855, -0.24], s)), u = [1, 0, 0], v = cross(T2, u), i, a, d;
      for (i = 0; i < 13; i++) { a = TAU * (i + 0.3) / 13; d = norm(add(mul(u, Math.cos(a)), v, Math.sin(a))); hackle(X, W.surf(add(c, T2, 0.05 * (i % 2)), d, -0.008, 0.4), norm(add(mul(T2, -1), d, 0.08)), d, 0.26 * (0.78 + 0.44 * ((i * 5 % 13) / 13)), 0.100, 0.8, i * 0.37 % 1, W, [[BI['el' + k], 1]], 0.02); }
    });
  }
  /* ==================================================================== 冠羽、眉羽、臉頰羽：一片一片真的羽毛，不是貼在頭上的花紋
   * 照角鵰、菲律賓鵰、長冠鷹的照片排：從眉毛上方就開始長，一排壓一排往後掠，越後面越長、越翹；中間往左右分開，正面看是一頂冠 */
  /* 一片羽毛：上面兩片折成屋脊（羽軸）、下面一片平的，末端收成尖。root 羽根、dir 方向、nrm 朝外、L 長、w 寬；o = { bone, pos 0 額頭 .. 1 後腦 .. 2 臉頰, rnd, up 先往外拱多少, dn 末端再彎回來多少, sw 往旁邊掃多少, short } */
  function quill(X, root, dir, nrm, L, w, o) {
    var d = norm(dir), side = norm(cross(nrm, d)), out = cross(d, side); if (dot(out, nrm) < 0) { side = mul(side, -1); out = mul(out, -1); }
    var vs = o.short ? [0, 0.42, 1] : [0, 0.30, 0.70, 1], hw = o.short ? [0.70, 1, 0] : [0.62, 1, 0.66, 0], K = vs.length - 1, R = [], k;
    var at = function (v) { return add(add(add(root, d, L * v), out, L * ((o.up || 0) * Math.sin(PI * Math.min(1, v * 0.9)) - (o.dn || 0) * v * v)), side, L * (o.sw || 0) * v * v); };
    for (k = 0; k <= K; k++) {
      var v = vs[k], p = at(v), T = norm(sub(at(Math.min(1, v + 0.05)), at(Math.max(0, v - 0.05)))), n = norm(sub(out, mul(T, dot(out, T)))), sd = norm(cross(n, T)), h = w * 0.5 * hw[k];
      var b = v < 0.2 ? [[o.par, 1]] : v < 0.6 ? [[o.par, 0.45], [o.bone, 0.55]] : [[o.bone, 1]], ao = o.ao === undefined ? 0.55 + 0.45 * Math.min(1, v * 1.6) : o.ao;
      var V = function (a, up) { return X.v({ p: add(add(p, sd, a * h), n, up > 0 ? (a ? 0 : 0.09 * w * hw[k]) : -0.02 * w), n: up > 0 ? add(n, sd, a * 0.28) : mul(n, -1), b: b, S: [a, v, o.rnd, 6], U: [5, up, L, o.pos], m: [0.62, 0, 0, 0.12], ao: up > 0 ? ao : ao * 0.75 }); };
      R.push(k === K ? (o.flat ? [V(0, 1)] : [V(0, 1), V(0, -1)]) : [V(-1, 1), V(0, 1), V(1, 1)].concat(o.flat ? [] : [V(-1, -1), V(1, -1)]));
    }
    var tri = function (a, b, c, up) {                       // 朝外的那一面照頂點法線決定繞向
      var q = function (i) { return [X.P[i * 3], X.P[i * 3 + 1], X.P[i * 3 + 2]]; }, m = cross(sub(q(b), q(a)), sub(q(c), q(a))), e = [X.N[a * 3], X.N[a * 3 + 1], X.N[a * 3 + 2]]; if (dot(m, e) < 0) X.tri(a, c, b); else X.tri(a, b, c);
    };
    for (k = 0; k < K; k++) {
      var A = R[k], C = R[k + 1];
      if (k === K - 1) { tri(A[0], A[1], C[0]); tri(A[1], A[2], C[0]); if (!o.flat) tri(A[3], A[4], C[1]); }
      else { (o.flat ? [[0, 1], [1, 2]] : [[0, 1], [1, 2], [3, 4]]).forEach(function (e) { tri(A[e[0]], A[e[1]], C[e[1]]); tri(A[e[0]], C[e[1]], C[e[0]]); }); }
    }
  }
  function crest(X, BI, W) {
    var hB = BI.head, c = [0, 0.05, 0.0];
    /* [x, z, 長, 寬, 抬多高, 往外張多少, 骨頭, 短的]；x = 0 的只有一片，其餘左右各一片 */
    var ROWS = [
      [0.046, 0.238, 0.110, 0.040, 0.14, 0.14, 'crF', 1], [0.080, 0.224, 0.125, 0.040, 0.20, 0.24, 'crF', 1],
      [0.064, 0.166, 0.170, 0.044, 0.44, 0.20, 'crF', 1], [0.106, 0.156, 0.175, 0.042, 0.42, 0.38, 'crF', 1],
      [0.060, 0.092, 0.250, 0.048, 0.70, 0.16, 'crF', 0], [0.100, 0.076, 0.230, 0.046, 0.66, 0.42, 'crF', 0],
      [0.000, 0.030, 0.310, 0.052, 0.80, 0.00, 'crest', 0], [0.038, 0.018, 0.320, 0.050, 0.86, 0.17, 'crest', 0], [0.080, 0.006, 0.280, 0.048, 0.74, 0.42, 'crest', 0],
      [0.020, -0.040, 0.370, 0.050, 0.78, 0.08, 'crest', 0], [0.060, -0.046, 0.340, 0.050, 0.68, 0.30, 'crest', 0], [0.098, -0.044, 0.270, 0.048, 0.48, 0.56, 'crest', 0],
      [0.000, -0.100, 0.330, 0.054, 0.42, 0.00, 'crest', 0], [0.050, -0.096, 0.310, 0.054, 0.34, 0.24, 'crest', 0]
    ];
    ROWS.forEach(function (r, i) {
      (r[0] ? [-1, 1] : [1]).forEach(function (s) {
        var j = (i * 7 + (s > 0 ? 3 : 0)) % 11 / 11, o0 = [0, 0.05, r[1] * 0.8], ro = W.surf(o0, norm([s * r[0], Math.sqrt(Math.max(0.002, 0.0225 - r[0] * r[0])), r[1] * 0.2]), -0.006), n = W.nrm(ro);
        var back = norm([s * r[5], 0, -1]), t = norm(sub(back, mul(n, dot(back, n)))), d = norm(add(t, n, r[4] * (0.80 + 0.40 * ((i * 5 + (s > 0 ? 4 : 1)) % 7 / 7))));
        quill(X, ro, add(d, [s, 0, 0], 0.10 * (j - 0.5)), n, r[2] * (0.86 + 0.46 * j), r[3] * (r[7] ? 0.92 : 0.76) * (1.08 - 0.16 * j), { par: hB, bone: BI[r[6]], rnd: j, pos: c01((0.24 - r[1]) / 0.34), up: 0.05 + 0.03 * j, dn: 0.14 + 0.14 * j, sw: s * 0.22 * (j - 0.35), short: r[7], flat: i < 2 });
      });
    });
    // 眉羽：順著眉骨往後上方挑出去；臉頰羽：蓋住臉跟脖子的交界，往後下方掃
    var SIDE = [
      [0.150, 0.146, 0.205, 0.130, 0.032, [0.26, 0.40, -1], 'crF', 0.2, 1], [0.152, 0.154, 0.150, 0.170, 0.036, [0.36, 0.46, -1], 'crF', 0.5, 1],
      [0.150, 0.118, 0.060, 0.165, 0.040, [0.34, 0.16, -1], 'ck', 1.5, 1], [0.145, 0.070, 0.050, 0.170, 0.042, [0.34, -0.06, -1], 'ck', 1.8, 1], [0.135, 0.022, 0.058, 0.175, 0.042, [0.34, -0.26, -1], 'ck', 2.0, 1],
      [0.115, -0.026, 0.060, 0.165, 0.042, [0.32, -0.50, -1], 'ck', 2.0, 1], [0.090, -0.064, 0.075, 0.150, 0.040, [0.26, -0.80, -1], 'ck', 2.0, 1]
    ];
    [-1, 1].forEach(function (s) {
      SIDE.forEach(function (r, i) {
        var o0 = [0, r[1], r[2] - 0.01], ro = W.surf(o0, [s, 0, 0], -0.005, 0.4), n = W.nrm(ro), j = (i * 5 + (s > 0 ? 2 : 0)) % 7 / 7;
        quill(X, ro, mir(r[5], s), norm(add(n, [s, 0.2, 0], 0.5)), r[3] * (0.9 + 0.2 * j), r[4], { par: hB, bone: r[6] === 'ck' ? BI['ck' + (s < 0 ? 'L' : 'R')] : BI[r[6]], rnd: j, pos: r[7], up: 0.06, dn: 0.04, short: r[8], flat: r[6] === 'ck' });
      });
    });
  }
  /* 爪 */
  function talons(X, BI) {
    [-1, 1].forEach(function (s) { TOES[s].forEach(function (t) {
      X.tube([0, 2, 4, 6].map(function (i) { return t.claw[i]; }), 5, function (k, i, u) { return { b: [[BI[t.names[1]], 1]], S: [u, 0, 0, 3], m: [0.26, 0, 0, 0], ao: k ? 1 : 0.5 }; });
    }); });
  }

  /* ==================================================================== 合併：雕出來的幾何補上 aS、aU（要在減面之後做） */
  function tag(g, fn) {
    var p = g.attributes.position.array, n = p.length / 3, S = new Float32Array(n * 4), U = new Float32Array(n * 4), aM = g.attributes.aM.array, aD = g.attributes.aD.array, i, r;
    for (i = 0; i < n; i++) { r = fn(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], aM[i * 4], i); S.set(r[0], i * 4); U.set(r[1], i * 4); if (r[2]) aM.set(r[2], i * 4); aD[i * 4] = r[3] || 0; aD[i * 4 + 1] = r[4] || 0; aD[i * 4 + 2] = r[3] || r[4] ? 1 : 0; }
    g.setAttribute('aS', new THREE.BufferAttribute(S, 4)); g.setAttribute('aU', new THREE.BufferAttribute(U, 4)); g.attributes.color.array.fill(1);
    return g;
  }
  function boneMask(g, BI, names) {                        // 每個頂點有多少權重在這幾根骨頭上
    var si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, set = {}; names.forEach(function (n) { set[BI[n]] = 1; });
    return function (i) { var w = 0; for (var q = 0; q < 4; q++) if (set[si[i * 4 + q]]) w += sw[i * 4 + q]; return w; };
  }
  /* 複製一份、鏡射到左邊（mx），骨頭編號換成 map[原編號]，整塊平移 off */
  function place(g, map, off, mx, sc) {
    var o = g.clone(), p = o.attributes.position.array, n = o.attributes.normal.array, si = o.attributes.skinIndex.array, sw = o.attributes.skinWeight.array, I = o.index.array, i, t;
    for (i = 0; i < p.length; i += 3) { if (sc) { p[i] *= sc; p[i + 1] *= sc; p[i + 2] *= sc; } if (mx) { p[i] *= -1; n[i] *= -1; } p[i] += off[0]; p[i + 1] += off[1]; p[i + 2] += off[2]; }
    for (i = 0; i < si.length; i++) si[i] = sw[i] > 0 ? map[si[i]] : map[0];
    if (mx) for (i = 0; i < I.length; i += 3) { t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; }
    return o;
  }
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

  /* ---------- 皮膚（逐點計算）----------
   * 顏色不存在頂點上：頂點少的時候花紋會糊成一塊一塊。頂點只記「這是什麼部位、在它身上的哪裡」（aS、aU），其餘在片段著色器裡算。
   *   aS.w = 部位：0 身體（羽毛 → 皮毛）、1 頭、2 下喙、3 爪、4 眼睛、5 舌頭、6 羽片、7 鷹腳的鱗、8 尾毛、9 皮革、10 布、11 黃金、12 寶石與珍珠、13 卷軸、14 粗布袋與繩、15 金幣堆
   *   身體的羽片排列：以頸背後上方的一點為圓心（FC），繞著它的角度 = 毛流的方向（頸 → 胸 → 腹 → 臀），離背中線的角度 = 橫向，所以一片壓一片、順著身體往後 */
  var MATOPT = { detA: 'leather', detB: 'burlap', scaleA: 2.6, scaleB: 3.6, bumpA: 0.0022, bumpB: 0.0045, rim: [0.075, 0.095, 0.125, 3.0], footShadow: true };
  function skinHook(mat) {
    var base = mat.onBeforeCompile, v3 = function (a) { return 'vec3(' + a.map(function (x) { return x.toFixed(4); }).join(',') + ')'; }, L = function (h) { return v3(SG.lin(h)); }, u = mat.userData.u;
    u.uFx = { value: new THREE.Vector4(0, 0, 0, 0) };        // 聚雷、狂怒、眨眼、時間
    u.uBag = { value: new THREE.Vector4(1, 1, 0, 0) };       // 左右袋的飽滿度
    u.uEyeL = { value: new THREE.Vector4(0.4, 0, 0, 0) }; u.uEyeR = { value: new THREE.Vector4(0.4, 0, 0, 0) }; u.uEyeS = { value: new THREE.Vector4(0.3, 0.16, 0, 0) }; u.uEyeT = { value: new THREE.Vector4(LUP, LLO, LTILT, 0) };       // 眼睛（EYE_GLSL）
    mat.onBeforeCompile = function (sh) {
      base(sh);
      ['uFx', 'uBag', 'uEyeL', 'uEyeR', 'uEyeS', 'uEyeT'].forEach(function (n) { sh.uniforms[n] = u[n]; });
      var f = sh.fragmentShader, swap = function (a, b) { if (f.split(a).length !== 2) throw Error('鷹嘴獸皮膚：著色器對不上 ' + a); f = f.split(a).join(b); };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;\nattribute vec4 aU;\nvarying vec4 vS;\nvarying vec4 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS; vU = aU;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n#if defined(USE_SKINNING) && !defined(MC_BAKE)\nif ((aS.w > 10.5 && aS.w < 11.5 && aU.x > 6.5 || aS.w > 11.5 && aS.w < 12.5 && aU.x > 3.5) && dot(aU.yzw, aU.yzw) > 1e-8) { vec3 so = (modelViewMatrix * (skinMatrix * vec4(aU.yzw, 0.0))).xyz, ct = mvPosition.xyz - so, tg = cross((modelViewMatrix * (skinMatrix * vec4(normal, 0.0))).xyz, so), sd = cross(tg, -ct); mvPosition.xyz = ct + sd * (length(so) / max(length(sd), 1e-6)); gl_Position = projectionMatrix * mvPosition; vNormal = normalize(cross(sd, tg)); }\n#endif');
      swap('float gH = 0.5, gTone = 1.0, gRough = 0.0, gAO = 1.0;', `float gH = 0.5, gTone = 1.0, gRough = 0.0, gAO = 1.0;
varying vec4 vS;
varying vec4 vU;
uniform vec4 uFx, uBag, uEyeL, uEyeR, uEyeS, uEyeT;
vec3 hpE = vec3(0.0);                      // 自發光
float hpR = 0.8, hpM = 0.0, hpS = 1.0;     // 粗糙度、金屬、鏡面反射的倍率（羽毛幾乎沒有鏡面，不壓的話掠射角會一整排亮點）
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nz(vec2 p){ return texture2D(uNoiseT, p).r; }
float fade(float px, float a, float b){ return 1.0 - smoothstep(a, b, px); }                        // px = 一個像素跨了幾格：太細就淡掉，遠看才不會閃
float line1(float x, float w, float px){ float e = abs(fract(x) - 0.5) * 2.0; return smoothstep(1.0 - w - px * 1.5, 1.0 - w * 0.3 + px * 0.5, e); }     // 每 1 一條縫
/* 一片壓一片的羽片（鱗片也用它）：q.x 橫向每 1 一片、q.y 沿毛流每 1 一排 → (離羽軸 -0.5..0.5, 沿羽片 0..1（1 = 尖端）, 亂數, 被上一排蓋住的陰影 0..1) */
float tipc(float l, float pt){ float a = min(1.0, abs(l) * 2.02); return mix(sqrt(1.0 - a * a), 1.0 - pow(a, 1.3), pt); }      // 羽尖的輪廓：pt = 0 圓、1 尖
vec4 plume(vec2 q, float ov, float jit, float pt){
  float r = floor(q.y), f = q.y - r;
  float x1 = q.x + 0.5 * mod(r - 1.0, 2.0), c1 = floor(x1), l1 = x1 - c1 - 0.5, j1 = h2(vec2(c1, r - 1.0));
  l1 += (j1 - 0.5) * 0.14 * jit;
  float e1 = ov * (1.0 - 0.6 * jit * fract(j1 * 7.7)) * tipc(l1, pt) * (1.0 - 0.22 * jit * h1(floor(l1 * 13.0) + j1 * 37.0));                      // 上一排的尖端蓋到哪裡
  if (f < e1) return vec4(l1, (f + 1.0) / (1.0 + ov), j1, 1.0);
  float x0 = q.x + 0.5 * mod(r, 2.0), c0 = floor(x0), l0 = x0 - c0 - 0.5, j0 = h2(vec2(c0, r));
  return vec4(l0 + (j0 - 0.5) * 0.14 * jit, f / (1.0 + ov), j0, smoothstep(0.0, 0.34, f - e1));
}
/* 翅膀的覆羽：每一排自己的寬度（前緣細、後排寬），上一排的羽尖壓在這一排上。回傳 (離羽軸 -0.5..0.5, 沿羽片 0..1, 亂數)；最後一排羽尖外面 y > 1 */
float cw(float r, float up){ return up > 0.5 ? (r < 0.5 ? 4.4 : r < 1.5 ? 3.3 : r < 2.5 ? 2.5 : r < 3.5 ? 1.9 : 1.5) : (r < 0.5 ? 2.6 : 1.7); }
vec3 cplume(float x, float y, float rows, float up, float r0){
  float r = floor(y), f = y - r;
  for (int k = 1; k >= 0; k--) {
    float q = r - float(k); if (q < -0.5 && r0 > 0.5) continue; float w = cw(max(q, 0.0) + r0, up), X = x * w + 0.37 * q, c = floor(X), l = X - c - 0.5, j = h2(vec2(c, q + 7.0)), len1 = 1.0 + (0.62 - 0.22 * j) * sqrt(max(0.0, 1.0 - 3.6 * l * l)), g = f + float(k);
    if (q >= rows - 1.0) len1 = 0.55 + 0.44 * sqrt(max(0.0, 1.0 - 3.6 * l * l)) - 0.08 * j;                               // 最後一排：收在薄片邊緣以內
    if (g < len1 || k == 0) return vec3(l, g / len1, j);
  }
  return vec3(0.0);
}
/* 斑駁：每格一個圓斑（蘋果灰） */
float dapple(vec2 p){
  vec2 g = floor(p), f = p - g; float m = 1.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = vec2(float(i), float(j)); float h = h2(g + c); vec2 o = c + 0.5 + 0.34 * vec2(cos(h * 40.0), sin(h * 40.0)) - f; m = min(m, length(o) / (0.40 + 0.22 * h)); }
  return 1.0 - smoothstep(0.35, 1.05, m);
}
/* 羽色：k 亂數、n 大塊的深淺、vent 腹側、v2 頸側、neck 頸、leg 前腿 → 背脊深石板灰、體側灰藍、頸胸暖灰白 */
vec3 plumage(float k, float n, float vent, float v2, float neck, float leg){
  vec3 c = mix(PLUME0, PLUME1, clamp(k * 0.75 + n * 0.45 - 0.1, 0.0, 1.0)); c = mix(c, mix(PLUME2, PLUME3, k), vent * 0.75);
  c = mix(c, mix(mix(PLUME4, PLUME5, k), mix(PLUME6, PLUME7, k), v2), neck * 0.94); return mix(c, mix(PLUME8, PLUME9, k), leg);
}
/* 電光：亂竄的細線（中間亮、兩側淡） */
float bolt(vec2 p, float t){
  float a = nz(p * 0.5 + vec2(t * 0.13, -t * 0.09)), b = nz(p * 1.15 - vec2(t * 0.17, t * 0.05) + 0.37), v = abs(a - b);
  return exp(-v * 38.0) + 0.30 * exp(-v * 11.0);
}`.replace(/PLUME(\d)/g, function (_, i) { return L([0x3a3e44, 0x65696f, 0x6e7276, 0x989589, 0x54534f, 0x766e60, 0x8f8470, 0xb5a78e, 0x595b5c, 0x87857d][+i]); }));
      swap('diffuseColor.rgb *= gTone;', `
  float id = vS.w, T = uFx.w; vec3 c = vec3(0.5); vec3 R = vRest; gTone = 1.0;
  hpR = vM.x; hpM = 0.0;
  if (id < 0.5) {
${BODY_GLSL(L)}
  } else if (id < 2.5) {
${HEAD_GLSL(L, v3)}
  } else if (id < 3.5) {                                                                                   // 爪：黑，尖端磨亮
    float s = vS.x; c = mix(${L(0x37322b)}, ${L(0x0d0c0c)}, smoothstep(0.0, 0.35, s)); c = mix(c, ${L(0x4a453d)}, smoothstep(0.8, 1.0, s) * 0.6);
    gH = 0.0; hpR = 0.30;
  } else if (id < 4.5) {
${EYE_GLSL(L)}
  } else if (id < 5.5) {                                                                                   // 口腔：0 舌頭、1 嘴角的皮膜（1.2 = 裡面）、2 喉嚨
    float k5 = vS.z, v = vS.y, w = nz(vec2(vS.x * 0.9 + k5, v * 0.8)), dp = 0.0; hpR = 0.24; gH = 0.0; hpS = 0.8;
    if (k5 < 0.5) { c = mix(${L(0x3a1716)}, ${L(0x8b4d48)}, smoothstep(0.05, 0.85, v)) * (0.72 + 0.55 * w); c *= 1.0 - 0.45 * exp(-vS.x * vS.x * 40.0) * smoothstep(0.95, 0.6, v); c = mix(c, ${L(0x2a0f10)}, smoothstep(0.72, 1.0, abs(vS.x)) * 0.6); dp = 1.0 - v; }
    else if (k5 < 1.5) { float e = abs(v - 0.5) * 2.0, fo = sin(vS.x * 26.0 + v * 7.0 + 4.0 * w); vec3 fl = mix(${L(0x4a1f1c)}, ${L(0x7c423a)}, w) * (1.0 + 0.14 * fo); c = k5 > 1.1 ? fl * 0.75 : mix(fl, mix(${L(0x5c4a26)}, ${L(0x94783f)}, w), smoothstep(0.42, 0.88, e)); c *= mix(0.55, 1.0, smoothstep(1.0, 0.6, vS.x)); dp = 0.35 * (1.0 - e); }
    else { dp = sin(v * 3.1416); c = mix(${L(0x5e2c29)} * (0.7 + 0.5 * w), ${L(0x080203)}, smoothstep(0.25, 0.85, dp)); }
    hpE = vec3(0.22, 0.48, 1.0) * uFx.x * uFx.x * dp * dp * (0.40 + 0.14 * sin(T * 31.0));
  } else if (id < 6.5) {
${FEATHER_GLSL(L)}
  } else if (id < 7.5) {
${SCALE_GLSL(L)}
  } else if (id < 8.5) {                                                                                   // 馬尾：一股一股的長毛
    float wv = 0.10 * sin(vS.y * 9.0 + vS.z * 40.0), s1 = nz(vec2((vS.x + wv) * 1.1 + vS.z * 3.0, vS.y * 0.30 + vS.z)), s2 = nz(vec2((vS.x + wv) * 3.7, vS.y * 0.42 + 0.3 + vS.z)), end = smoothstep(0.62, 1.02, vS.y); if (s2 * 0.6 + s1 * 0.4 < 0.60 * end - 0.12) discard;      // 越往末端越疏，分成一絡一絡
    c = mix(${L(0x1e2023)}, ${L(0x515457)}, smoothstep(0.30, 0.72, s1)); c = mix(c, ${L(0x8d939a)}, smoothstep(0.56, 0.76, s2) * 0.50 * smoothstep(1.1, 0.15, vS.y)); c *= 0.62 + 0.76 * s2;
    float pt8 = fade(fwidth(vS.x) * 6.0, 0.3, 1.2); gH = (0.012 * (s1 - 0.5) + 0.006 * (s2 - 0.5)) * pt8; hpR = 0.60; hpS = 0.6;
  } else if (id < 15.5) {
${GEAR_GLSL(L)}
  }
  diffuseColor.rgb = c * vColor.rgb;`);
      swap('normal = normalize(abs(det) * normal - gr);', 'gr *= min(1.0, 0.7 * abs(det) / max(length(gr), 1e-9)); normal = normalize(abs(det) * normal - gr);');
      swap('float metalnessFactor = vM.y * (1.0 - uStone);', 'float metalnessFactor = hpM * (1.0 - uStone);');
      swap('float roughnessFactor = mix(clamp(vM.x + gRough, 0.04, 1.0), 0.88, uStone);', 'float roughnessFactor = mix(clamp(hpR, 0.05, 1.0), 0.88, uStone);');
      swap('totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);', 'totalEmissiveRadiance += hpE * (1.0 - uStone);');
      swap('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= hpS; material.specularF90 = mix(hpS * hpS, 1.0, hpM);');
      sh.fragmentShader = f;
    };
    mat.customProgramCacheKey = function () { return 'cm|hippogriff'; };
    return mat;
  }

  /* 身體：頸胸是羽片，肋骨之後漸漸變成短毛；臀部有蘋果灰的斑，四肢往下變深 */
  function BODY_GLSL(L) { return `
    vec2 v = R.yz - vec2(2.9, -0.3); float ang = -atan(v.x, v.y), rho = length(v), ax = abs(R.x);
    float r0 = 1.63 - 0.24 * smoothstep(0.95, 1.55, ang) + 0.12 * smoothstep(1.7, 2.1, ang), th = atan(ax, r0 - rho);
    float neck = smoothstep(1.12, 0.62, ang); vec2 q = vec2(th * 5.6, ang * 25.0 - 2.0 * (ang - 0.9) * (ang - 0.9)); q += vec2(0.30, 0.55) * (vec2(nz(q * vec2(0.071, 0.033)), nz(q * vec2(0.11, 0.029) + 0.4)) - 0.5) * 2.0;
    float limb = vU.x, n0 = nz(R.zy * 0.9 + 0.3), n1 = nz(R.zy * 3.1 + R.x * 0.7);
    vec2 lc = vec2(ax - 0.37, R.z - 0.70 + 0.10 * (R.y - 0.8)); float la = abs(atan(lc.x, lc.y));
    bool lg = limb + (n1 - 0.5) * 0.5 > 0.5; if (lg) q = vec2(la * 2.9, (1.62 - R.y) * 11.0 + 0.9 * nz(vec2(la * 0.6, R.y)));
    float px = max(fwidth(th) * 5.7, fwidth(R.y) * 14.0 + fwidth(R.z) * 14.0), near = fade(px, 0.22, 0.60);
    float fur = smoothstep(1.20, 1.50, ang + (n1 - 0.5) * 0.35 - 0.25 * smoothstep(1.35, 0.95, R.y) * step(0.0, R.z)); fur = max(fur * (1.0 - limb), vU.y);
    // ---- 羽：頸羽窄而尖、胸腹寬而圓；每片色調不同，羽緣一線淺邊、羽軸一道深色 ----
    float vent = smoothstep(1.1, 2.4, th);
    vec4 p = plume(q, mix(0.80, 0.98, neck), 1.0, mix(0.55, 0.9, neck));
    vec3 cf = plumage(p.z, n0, vent, smoothstep(0.3, 1.9, th + (p.z - 0.5) * 0.5), neck, lg ? 1.0 : 0.0);
    cf *= 0.82 + 0.36 * n1;
    float ax2 = abs(p.x), tp = p.y + 0.8 * p.x * p.x, edge = smoothstep(0.80, 0.97, tp), shaft = (1.0 - smoothstep(0.015, 0.055, ax2)) * smoothstep(0.30, 0.6, p.y), strk = (1.0 - smoothstep(0.03, 0.17, ax2 + 0.12 * (1.0 - p.y))) * vent * (1.0 - neck) * step(0.3, p.z), barb = sin(p.y * 30.0 + ax2 * 24.0);
    vec3 cd = cf * (0.70 + 0.40 * smoothstep(0.25, 0.9, p.y)); cd = mix(cd, cf * 1.3 + ${L(0x9a8b70)} * 0.10 * (0.3 + vent), edge * 0.50); cd = mix(cd, cf * 0.34, strk * 0.6); cd = mix(cd, cf * 0.5, shaft * 0.5); cd *= 1.0 + 0.06 * barb * fade(px, 0.03, 0.10);
    cd *= mix(0.52, 1.0, p.w) * (1.0 - 0.22 * smoothstep(0.30, 0.52, ax2));
    cf = mix(cf * 0.86, cd, near);
    float hf = (0.007 * p.y - 0.022 * p.x * p.x) * near * fade(px, 0.08, 0.30);
    // ---- 毛 ----
    float st = nz(vec2(rho * 5.2, ang * 1.1 + 0.2)), st2 = nz(vec2(rho * 13.0 + R.x * 6.0, ang * 3.4)), top = smoothstep(1.15, 0.25, th);
    vec3 ck = mix(${L(0x4b4e52)}, ${L(0x25282b)}, top * 0.8); ck = mix(ck, ${L(0x757b80)}, smoothstep(1.7, 2.7, th) * 0.6);
    float da = dapple(R.zy * 13.0 + vec2(n0, n1) * 1.1) * smoothstep(1.55, 1.85, ang) * smoothstep(0.88, 1.12, R.y) * (1.0 - 0.5 * top) * fade(fwidth(R.z) * 13.0 + fwidth(R.y) * 13.0, 0.5, 1.4);
    ck = mix(ck, ${L(0x898c8f)}, da * 0.50);
    float leg = smoothstep(1.02, 0.66, R.y) * vU.y; ck = mix(ck, ${L(0x1c2025)}, leg * 0.92);
    ck *= 0.62 + 0.76 * mix(0.5, st, fade(px, 0.6, 2.0)); ck *= 0.72 + 0.56 * mix(0.5, st2, fade(px, 0.25, 0.9)); ck = mix(ck, ck * 1.5, smoothstep(0.62, 0.8, st2) * 0.5 * fade(px, 0.2, 0.7));
    c = mix(cf, ck, fur); gH = mix(hf, 0.0035 * (st2 - 0.5) * fade(px, 0.25, 0.9), fur); hpR = mix(0.86, 0.62, fur); hpS = mix(0.35, 0.65, fur);
    // ---- 蹄 ----
    if (vU.z > 0.0) {
      float hk = smoothstep(0.35, 0.65, vU.z), rg = nz(vec2(atan(R.x - sign(R.x) * 0.275, R.z + 1.13) * 1.6, R.y * 0.8)), gr = sin(R.y * 260.0 + rg * 6.0);
      vec3 ch = mix(${L(0x17171a)}, ${L(0x3e3a36)}, rg) * (0.94 + 0.10 * gr * fade(fwidth(R.y) * 41.0, 0.2, 0.6)); c = mix(c, ch, hk); hpR = mix(hpR, 0.40, hk); hpS = mix(hpS, 1.0, hk); gH = mix(gH, 0.0006 * gr * fade(fwidth(R.y) * 41.0, 0.15, 0.5), hk);
    }`; }

  /* 頭：額頂的細羽、頰上的過眼紋、蠟膜（暖黃）、喙（基部角質黃灰 → 尖端黑） */
  function HEAD_GLSL(L, v3) { return `
    vec3 h = vS.xyz; float ax = abs(h.x); bool jaw = id > 1.5; vec3 qh = vec3(ax, h.yz);
    float bk = vU.x, n1 = nz(h.zy * 5.0 + h.x * 3.0), rr = length(h.xy - vec2(0.0, 0.04)), th = atan(ax, h.y - 0.04);
    vec2 q = vec2(th * 6.4 * (0.55 + 1.5 * smoothstep(0.30, 0.0, h.z)), (0.34 - h.z) * 33.0 + (0.08 - h.y) * 6.0); float px = max(fwidth(q.x), fwidth(q.y)), near = fade(px, 0.25, 0.65);
    vec4 p = plume(q, 0.7, 1.0, 0.6);
    vec3 cf = mix(${L(0x605c55)}, ${L(0xb0a38d)}, smoothstep(0.45, 1.9, th)); cf *= 0.72 + 0.5 * p.z * near + 0.12 * n1;
    float es = length((qh - ${v3([EYE[0], EYE[1], EYE[2]])}) * vec3(0.6, 1.25, 1.0));
    float streak = (1.0 - smoothstep(0.016, 0.040, abs(h.y - 0.075 + (0.19 - h.z) * 0.34))) * smoothstep(0.21, 0.17, h.z) * smoothstep(-0.09, 0.06, h.z);           // 過眼紋
    cf = mix(cf, ${L(0x2b2d30)}, streak * 0.88 * step(0.06, ax));
    float brow = smoothstep(0.022, 0.0, abs(h.y - 0.158 + max(0.0, h.z - 0.17) * 0.42)) * smoothstep(0.045, 0.075, ax) * smoothstep(-0.02, 0.07, h.z) * smoothstep(0.31, 0.25, h.z); cf = mix(cf, ${L(0xc9bda6)}, brow * 0.62);      // 眉骨上緣一道淺色，襯出底下的眼睛
    cf = mix(cf, ${L(0x232324)}, (1.0 - smoothstep(0.040, 0.074, es)) * 0.94);
    vec3 cd = cf * (0.66 + 0.5 * smoothstep(0.35, 1.0, p.y)); cd = mix(cd, cf * 0.45, (1.0 - smoothstep(0.03, 0.09, abs(p.x))) * smoothstep(0.35, 0.7, p.y) * 0.5); cd *= mix(0.5, 1.0, p.w); cf = mix(cf * 0.9, cd, near);
    gH = (0.0030 * p.y - 0.011 * p.x * p.x) * near * fade(px, 0.08, 0.32); hpR = 0.84; hpS = 0.35;
    // ---- 喙 ----
    float cz = h.z + (h.y - 0.03) * 0.42 + (n1 - 0.5) * 0.020, cere = mix(smoothstep(0.315, 0.165, h.z + (n1 - 0.5) * 0.03), smoothstep(0.392, 0.335, cz), smoothstep(-0.005, 0.045, h.y)) * smoothstep(0.128, 0.098, h.y), tip = smoothstep(0.34, 0.45, h.z + max(0.0, 0.03 - h.y) * 0.55 + (n1 - 0.5) * 0.05), gr = nz(vec2(h.y * 9.0 + h.z * 5.0, h.x * 4.0 + h.z * 0.7));
    vec3 cb = mix(${L(0x4d4a45)}, ${L(0x101114)}, tip); cb *= 0.62 + 0.75 * gr; cb = mix(cb, mix(${L(0x7d6634)}, ${L(0xa98a4a)}, 0.3 + 0.7 * n1) * (0.66 + 0.45 * smoothstep(-0.05, 0.10, h.y)) * (0.80 + 0.3 * gr), cere * (jaw ? 0.0 : 1.0));      // 喙：基部是暗黃的蠟膜，往外石板灰，尖端黑
    if (jaw) cb = mix(cb, ${L(0x9b7d3c)}, smoothstep(0.24, 0.16, h.z) * 0.7);
    float bm = mix(smoothstep(0.35, 0.65, bk), smoothstep(-0.05, 0.05, bk - 0.62 + 0.30 * p.y * step(0.0, p.y) + 0.10 * abs(p.x)), jaw ? 0.0 : near);                    // 羽毛一片一片蓋在蠟膜上，交界順著羽尖 hpS = mix(hpS, 0.8, bm);
    float nos = length((qh - ${v3(NOS)}) * vec3(0.8, 1.2, 0.8)); { float nd = min(nos, length((qh - ${v3(add(NOS, [0, -0.008, 0.002]))}) * vec3(0.8, 1.0, 0.8))); cb *= mix(0.05, 1.0, smoothstep(0.0125, 0.0165, nd)) * mix(0.62, 1.0, smoothstep(0.014, 0.030, nd)); } hpS *= smoothstep(0.016, 0.032, nos);
    if (!jaw) { float com = 1.0 - smoothstep(0.0, 0.012, abs(h.y + 0.022)); cb *= 1.0 - 0.45 * com * step(0.13, h.z); }
    c = mix(cf, cb, bm); hpR = mix(hpR, mix(0.52, 0.34, tip) + 0.22 * (gr - 0.5), bm); gH = mix(gH, 0.0012 * (gr - 0.5), bm);
    // ---- 口腔 ----
    vec3 e = jaw ? (h - ${v3(CAVL[0])}) / ${v3(CAVL[1])} : (h - ${v3(CAVU[0])}) / ${v3(CAVU[1])}; float inn = 1.0 - smoothstep(1.02, 1.12, length(e));
    inn *= smoothstep(0.02, 0.06, h.z); c = mix(c, mix(${L(0x250e10)}, ${L(0x71403d)}, smoothstep(0.10, 0.34, h.z)), inn); hpR = mix(hpR, 0.42, inn); gH *= 1.0 - inn; hpS *= (1.0 - 0.75 * inn) * (jaw ? mix(1.0, 0.45, bm) : 1.0);                                 // 口腔與下喙的邊緣不要反出一排白光，遠看像牙齒
    hpE = vec3(0.22, 0.48, 1.0) * inn * uFx.x * uFx.x * pow(smoothstep(0.30, 0.04, h.z), 1.6) * (0.30 + 0.12 * sin(T * 31.0));                             // 聚雷：喉嚨深處透出電光`; }

  /* 眼睛：眼球與眼皮是同一個圓頂，S.xyz = 從眼球中心往外的方向（x = 往喙、y = 上、z = 正對）。
   * 眼裂 W：把方向攤平成「離正對方向幾弧度」的平面，順著眼裂轉正（x 往喙、y 上）。dl.x = 離眼緣幾弧度（負 = 眼睛裡面），dl.yz = 往外的方向，眼皮的明暗靠它：
   *   圓的開口 ∪ 前眼角的小尖角，再被上眼皮（壓低的眉線，幾乎是直的）與下眼皮（弧的）切掉，接角都是圓的。全部逐像素算，拉多近邊緣都是平滑的。
   * uEyeT = 上、下眼皮離正對方向幾弧度、眼裂斜多少；uEyeL／R.xy = 虹膜的中心（看哪裡），.zw = 鏡頭在哪個方向（虹膜在角膜後面，斜著看會錯開）；uEyeS = 瞳孔大小、發亮、（空）、瞬膜 */
  function EYE_GLSL(L) {
    var smin = function (o, a, b, k) { return '{ float hh = clamp(0.5 + 0.5 * (' + b + '.x - ' + a + '.x) / ' + k + ', 0.0, 1.0); ' + o + ' = mix(' + b + ', ' + a + ', hh); ' + o + '.x -= ' + k + ' * hh * (1.0 - hh); }'; };
    var smax = function (o, a, b, k) { return '{ float hh = clamp(0.5 + 0.5 * (' + a + '.x - ' + b + '.x) / ' + k + ', 0.0, 1.0); ' + o + ' = mix(' + b + ', ' + a + ', hh); ' + o + '.x += ' + k + ' * hh * (1.0 - hh); }'; };
    return `
    vec3 n = normalize(vS.xyz); float at = acos(clamp(n.z, -1.0, 1.0)), ct = cos(uEyeT.z), st = sin(uEyeT.z); vec2 Q = n.xy * (at / max(length(n.xy), 1e-4)), W = vec2(Q.x * ct - Q.y * st, Q.x * st + Q.y * ct);
    float gap = 0.5 * max(0.0, -uEyeT.x - uEyeT.y - 0.03), Up = uEyeT.x + gap, Lo = uEyeT.y + gap;                                    // 全閉：兩片剛好碰在一起，留一道縫，不要疊過頭
    vec3 dl, d2, up, lo; { vec2 g = W - vec2(-0.02, 0.0); float l = max(length(g), 1e-4); dl = vec3(l - 1.06, g / l); }
    { vec2 a0 = vec2(0.62, -0.10), ba = vec2(0.58, -0.20), g = W - a0; float h = clamp(dot(g, ba) / dot(ba, ba), 0.0, 1.0); g -= ba * h; float l = max(length(g), 1e-4); d2 = vec3(l - mix(0.36, 0.02, h), g / l); }
    ${smin('dl', 'dl', 'd2', '0.16')}
    up = vec3(W.y - Up + 0.13 * W.x * W.x, normalize(vec2(0.26 * W.x, 1.0))); lo = vec3(-W.y - Lo + 0.24 * W.x * W.x, normalize(vec2(0.48 * W.x, -1.0)));
    ${smax('dl', 'dl', 'up', '0.10')} ${smax('dl', 'dl', 'lo', '0.14')}
    float dd = dl.x, pa = max(fwidth(dd) * 0.8, 1e-4), open = 1.0 - smoothstep(-pa, pa, dd); vec2 dg = normalize(vec2(dl.y * ct + dl.z * st, -dl.y * st + dl.z * ct));
    vec3 eyeC = vec3(0.0), eyeE = vec3(0.0);
    if (open > 0.0) {
      vec3 g = vec3(0.0); vec4 eu = vU.x < 0.0 ? uEyeL : uEyeR; g.xy = eu.xy; g.z = sqrt(max(0.05, 1.0 - dot(g.xy, g.xy))); vec3 vd = vec3(eu.zw, 0.0); vd.z = sqrt(max(0.12, 1.0 - dot(vd.xy, vd.xy)));
      vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), g)), e2 = cross(g, e1); vec2 e = vec2(dot(n, e1), dot(n, e2)), pv = vec2(dot(vd, e1), dot(vd, e2)) / max(0.35, dot(vd, g));
      vec2 q = e - pv * 0.17 * (1.0 - dot(e, e));                                                          // 角膜後面 0.17 個半徑才是虹膜：斜著看，瞳孔往裡面陷
      float r = length(q), a = fwidth(r) * 1.1, an = atan(q.y, q.x), P = uEyeS.x, IR = 0.90;
      float f1 = nz(vec2(an * 0.955, r * 0.32)), f2 = nz(vec2(an * 2.86 + 0.3, r * 0.55 + 0.2)), fine = fade(a, 0.05, 0.16);
      float k = clamp((r - P) / (IR - P), 0.0, 1.0), pu = smoothstep(P - a, P + a, r), ir = 1.0 - smoothstep(IR - a, IR + 0.05 + a, r);
      // 虹膜：瞳孔邊一圈亮金 → 琥珀 → 外緣深橘褐，最外一圈黑；一絲一絲放射的纖維、幾塊深色的斑
      vec3 ic = mix(${L(0xffd05a)}, ${L(0xf08a12)}, smoothstep(0.0, 0.42, k)); ic = mix(ic, ${L(0x9a3606)}, smoothstep(0.45, 1.0, k));
      float fib = mix(1.0, 0.50 + 0.95 * mix(f1, f2, 0.6), fine); ic *= fib; ic *= 1.0 - 0.45 * smoothstep(0.58, 0.72, f1) * smoothstep(0.25, 0.7, k) * fine; ic *= 1.0 - 0.80 * smoothstep(0.80, 1.0, k); ic *= mix(0.45, 1.0, smoothstep(0.0, 0.07 + a, k));
      // 上眼皮落在眼球上的影子：從上緣往下罩，貼著眼緣再暗一圈；光從上面進來，虹膜的下半最亮
      float sh = smoothstep(0.04, -0.46, up.x), low = smoothstep(0.55, -0.60, q.y), rimD = smoothstep(0.0, -0.13, dd), lt = mix(0.14, 1.0, sh) * mix(0.62, 1.25, low) * mix(0.30, 1.0, rimD) * (1.0 - 0.85 * smoothstep(0.66, 1.06, W.x));
      eyeC = mix(vec3(0.003), ic * 0.60 * lt, ir * pu); eyeC = mix(eyeC, ${L(0x1b120c)} * lt, 1.0 - ir);
      eyeE = ic * ir * pu * lt * uEyeS.y * mix(1.0, 0.30, smoothstep(0.25, 0.95, k));
      // 聚雷：虹膜變成一絲絲藍白的電，瞳孔縮成一點、還是黑的；外緣照樣暗
      float ch = uFx.x; if (ch > 0.01) { float bz = 0.55 + 0.75 * f2 + 0.5 * pow(nz(vec2(an * 0.955 + T * 1.7, r * 0.4 - T * 2.6)), 3.0) * 3.0; vec3 ec = mix(vec3(0.42, 0.74, 1.0), vec3(0.02, 0.13, 0.62), smoothstep(0.0, 0.62, k)) * bz * mix(1.0, 0.22, smoothstep(0.10, 0.85, k)); eyeC *= 1.0 - 0.97 * ch * ir; eyeE = mix(eyeE, ec * ir * pu * mix(0.45, 1.0, sh) * mix(0.35, 1.0, rimD) * 0.95, ch); }
      // 角膜：一點銳利的反光（隨視角走，永遠有神）、上半圈淡淡的天光、下緣一線淚光
      vec3 vn = normalize(vNormal), vv = normalize(vViewPosition), rf = reflect(-vv, vn); float sp = dot(rf, normalize(vec3(-0.34, 0.40, 0.85))), sw = max(fwidth(sp), 0.004);
      float spot = smoothstep(0.970 - sw, 0.984 + sw, sp), fil = 0.35 * smoothstep(0.90, 1.0, dot(rf, normalize(vec3(0.55, -0.25, 0.80))));
      float occ = smoothstep(-0.03, -0.20, up.x) * smoothstep(0.0, -0.05, dd); eyeE += (vec3(1.0, 0.95, 0.86) * spot * 1.5 + vec3(0.30, 0.38, 0.52) * (0.10 * smoothstep(0.1, 0.9, rf.y) + 0.10 * fil)) * occ;
      eyeE += vec3(0.62, 0.56, 0.48) * 0.16 * exp(-pow((dd + 0.045) / 0.020, 2.0)) * smoothstep(0.35, 1.0, -dg.y) * fade(pa, 0.03, 0.08) * (1.0 - uEyeS.w);
      // 瞬膜：灰藍半透明的薄膜，從前上角往後掃過，邊緣一線亮
      float bl = uEyeS.w; if (bl > 0.01) { float x = -n.x * 0.8 - n.y * 0.55, ed = mix(-1.15, 1.15, bl), m = smoothstep(ed + 0.03 + a, ed - 0.03 - a, x), el = exp(-abs(x - ed) * 22.0); eyeC = mix(eyeC, ${L(0x8a8f92)} * (0.55 + 0.5 * f1) * lt, m * 0.88); eyeE *= 1.0 - 0.80 * m; eyeC += ${L(0xb9bcb8)} * el * 0.25 * lt * step(0.02, bl); }
    }
    // 眼皮：深色的裸皮。眼緣是一圈圓滾滾的邊（朝開口翻下去），外面順著眼緣幾道細皺；上眼皮多一道深的摺。明暗用 dl 直接算出凹凸的斜率，跟眼球的光同一個方向
    float w = nz(Q * 0.55 + vU.x * 0.31), w2 = nz(Q.yx * 1.7 + 0.4), nr = fade(pa, 0.015, 0.05), isUp = smoothstep(-0.25, 0.35, dg.y), t = max(dd, 0.0), ph = (t + 0.035 * (w - 0.5)) * 74.0;
    float fo = (t - 0.235 - 0.03 * (w - 0.5)) / 0.040, slope = 1.25 * exp(-t / 0.050) - 0.16 * cos(ph) * nr * smoothstep(0.05, 0.11, t) * smoothstep(0.75, 0.35, t) * (0.5 + w2) + 0.75 * fo * exp(-fo * fo) * isUp;
    vec3 sk = vec3(0.12, 0.84, 0.53), bn = normalize(n + vec3(-dg * slope, 0.0)); float rel = clamp((0.30 + 0.70 * clamp(dot(bn, sk) * 0.5 + 0.5, 0.0, 1.0)) / (0.30 + 0.70 * clamp(dot(n, sk) * 0.5 + 0.5, 0.0, 1.0)), 0.4, 1.7);
    vec3 lc = mix(${L(0x35302c)}, ${L(0x7a7065)}, 0.15 + 0.75 * w) * (0.85 + 0.3 * w2); lc = mix(${L(0x17110f)}, lc, smoothstep(0.015, 0.085, t)); lc *= rel * (1.0 - 0.55 * exp(-fo * fo * 1.6) * isUp) * (1.0 - 0.18 * nr * (0.5 + 0.5 * sin(ph)) * smoothstep(0.05, 0.11, t)); lc = mix(lc, ${L(0x1c1c1e)}, smoothstep(0.26, 0.60, t + 0.10 * (w2 - 0.5)));
    lc *= mix(1.0, 0.30, smoothstep(0.50, 1.15, Q.y));                                                    // 眉骨壓下來的影子
    float wet = exp(-pow((t - 0.030) / 0.020, 2.0)) * smoothstep(-0.1, 1.0, dot(bn, sk)) * smoothstep(-0.5, 0.9, -dg.y) * fade(pa, 0.03, 0.09);
    // hpS：眼皮是霧面的皮；眼球靠近眼緣也不反光，否則斜著看眼尾會有一塊白
    c = mix(lc + vec3(0.15, 0.135, 0.12) * wet, eyeC, open); hpE = eyeE * open; gH = 0.0; hpR = mix(mix(0.30, 0.58, smoothstep(0.03, 0.12, t)), 0.06, open); hpS = mix(mix(0.40, 0.10, smoothstep(0.03, 0.16, t)), 0.8 * smoothstep(0.02, -0.42, dd), open);`; }


  /* 羽片：S = (橫向 -1..1, 沿羽軸 0..1, 亂數)、U = (0 三級 1 次級 2 初級 3 覆羽 4 身上的羽尖, 上面 +1／下面 -1, 長度, 由內到外 0..1) */
  function FEATHER_GLSL(L) { return `
    float kd = vU.x, up = vU.y, len = vU.z, wp = vU.w, a = vS.x, s = vS.y;
    if (kd < 2.5) {
      float sd = floor(vS.z * 97.0), aa = abs(a), pri = step(1.5, kd);
      // 羽尖是圓的；羽枝裂開幾道斜的缺口
      float tipv = clamp((s - 0.82) / 0.18, 0.0, 1.0); if (pri < 0.5 && aa > mix(sqrt(1.0 - tipv * tipv), 1.0 - tipv, 0.35)) discard;
      float sl = s * len * 9.0 - aa * 0.55 + sd * 0.37 + sign(a) * 0.31, cid = floor(sl), cut = h1(cid + sd * 13.0);
      float gap = (1.0 - smoothstep(0.02, 0.10, abs(fract(sl) - 0.5) - 0.05 * (aa - 0.55))) * step(0.93, cut) * (1.0 - pri) * smoothstep(0.45, 0.60, aa - 0.25 * (cut - 0.7)) * smoothstep(0.35, 0.5, s);
      float pxs = fwidth(s) * len * 9.0; if (gap * fade(pxs, 0.10, 0.25) > 0.5) discard;
      vec3 cs = mix(${L(0x2b2f34)}, ${L(0x4c5157)}, vS.z * 0.6 + 0.3 * (1.0 - pri)), dk = ${L(0x0d1014)};
      if (up < 0.0) cs = mix(${L(0x484d53)}, ${L(0x64686b)}, vS.z);
      float bn = s * len * mix(5.2, 4.2, pri) + 0.25 * aa + sd * 0.13, bar = smoothstep(0.15, 0.75, sin(bn * 6.2832)) * smoothstep(0.2, 0.35, s) * (up < 0.0 ? 0.13 : 0.10);
      c = mix(cs, dk, bar);
      float tm = pri > 0.5 ? smoothstep(0.30, 0.72, s + (wp - 0.8) * 0.9) : smoothstep(0.76, 0.86, s); c = mix(c, dk, tm * mix(0.72, 0.94, pri) * (up < 0.0 ? 0.80 : 1.0));                 // 翼尖近黑、次級飛羽一道深色的末端帶
      c = mix(c, ${L(0x8d949a)}, smoothstep(0.80, 0.98, aa + 0.10 * (nz(vec2(s * len * 3.0 + sd, a)) - 0.5)) * smoothstep(0.15, 0.4, s) * (up < 0.0 ? 0.15 : 0.30 - 0.14 * tm)); if (pri < 0.5) c = mix(c, ${L(0x868c90)}, smoothstep(0.965, 0.99, s) * 0.4);
      float px = fwidth(a), sh = 1.0 - smoothstep(0.035, 0.075 + px, aa), bf = fade(max(pxs * 3.4, px * 3.4), 0.10, 0.32), bb = sin((s * len * 30.0 - aa * 3.4) * 6.2832);
      c *= 1.0 + 0.055 * bb * bf; c *= mix(0.72, 1.06, smoothstep(1.0, 0.35, aa)); c *= 0.80 + 0.45 * nz(vec2(a * 0.9 + sd, s * len * 0.35 + sd * 0.3)); c = mix(c, up > 0.0 ? ${L(0x23262a)} : ${L(0x8d8a80)}, sh * (up > 0.0 ? 0.75 : 0.0) * smoothstep(0.98, 0.6, s) * fade(px, 0.10, 0.45));
      c *= mix(0.55, 1.0, smoothstep(-1.0, -0.35, a * up));                                                                          // 被隔壁那片蓋住的一側較暗
      gH = (-0.006 * aa * aa + 0.0004 * bb * bf + 0.003 * sh) * fade(px, 0.06, 0.25); hpR = 0.74; hpS = 0.40;
      // 聚雷：電光沿著羽緣竄，越靠翼尖越強
      float ch = uFx.x; if (ch > 0.01) { float el = smoothstep(0.45, 1.0, wp) * smoothstep(0.35, 1.0, s) + 0.15 * s, bt = bolt(vec2(s * len * 0.9 + vS.z * 7.0, a * 0.16 + sd), T * 2.2); hpE += vec3(0.30, 0.56, 1.0) * ch * el * (1.25 * bt + 0.55 * exp(-(1.0 - aa) * 7.0)) * (0.7 + 0.3 * sin(T * 37.0 + sd * 2.0)); }
    } else if (kd < 3.5) {
      // 覆羽：一排壓一排，越往前緣越小（最前緣小到看不清，只剩柔軟的明暗）；最後一排的末端是一片片圓的，鏤空成連續的羽形
      float rows = vU.z, r0 = rows < 1.5 ? 4.0 : 0.0, y = (r0 > 0.5 ? s : pow(max(s, 0.002), 0.72)) * rows, px = max(fwidth(vS.x) * 2.4, fwidth(y)), near = fade(px, 0.22, 0.6);
      vec3 z0 = cplume(vS.x, y, rows, up > 0.0 ? 1.0 : 0.0, r0); if (y > rows - 1.0 && z0.y > 0.995) discard;                   // z0 = (離羽軸, 沿羽片 0..1, 亂數)；> 1 = 羽尖外面
      vec3 cs = mix(${L(0x363a40)}, ${L(0x6a6f75)}, smoothstep(0.15, 0.9, mix(0.5, z0.z, r0 > 0.5 ? 1.0 : 0.25 + 0.75 * smoothstep(0.6, 2.2, y)) * 0.6 + (r0 > 0.5 ? 0.42 : s * 0.40))); if (up < 0.0) cs = mix(${L(0x555b61)}, ${L(0x6e7171)}, z0.z); cs = mix(cs, ${L(0x1f242a)}, smoothstep(0.62, 1.0, wp) * smoothstep(0.35, 1.0, s) * 0.6);
      cs *= 0.80 + 0.4 * nz(vec2(vS.x * 0.21, s * 0.6));
      float ax2 = abs(z0.x), sf = r0 > 0.5 ? 1.0 : smoothstep(0.8, 1.8, y); vec3 cd = cs * (0.66 + 0.42 * smoothstep(0.2, 0.9, z0.y)); cd = mix(cd, cs * 1.4 + 0.008, smoothstep(0.80, 0.96, z0.y) * 0.45); cd = mix(cd, cs * 0.45, (1.0 - smoothstep(0.02, 0.06, ax2)) * smoothstep(0.3, 0.6, z0.y) * 0.45); cd *= (0.62 + 0.38 * smoothstep(0.0, 0.30, z0.y)) * (1.0 - 0.18 * smoothstep(0.3, 0.5, ax2));
      c = mix(cs * 0.88, cd, near * (0.35 + 0.65 * sf)); gH = (0.009 * z0.y * (1.0 - smoothstep(0.72, 0.98, z0.y)) - 0.024 * z0.x * z0.x) * fade(px, 0.08, 0.30) * sf; hpR = 0.80; hpS = 0.35;
      float ch = uFx.x; if (ch > 0.01) hpE += vec3(0.30, 0.56, 1.0) * ch * smoothstep(0.35, 1.0, wp) * 0.55 * bolt(vec2(vS.x * 0.16, s * 0.4), T * 2.0);
    } else {
      if (kd > 4.5) {                                                                                     // 冠羽、眉羽、臉頰羽：細長的柳葉形，中間一道柔的深色、兩側淺，顏色順著羽毛的方向一絲一絲；邊緣往羽尖裂開
        float aa = abs(a), sd = vS.z * 61.0, fr = clamp(wp, 0.0, 1.0), ck5 = clamp(wp - 1.0, 0.0, 1.0), ed = fwidth(a), n5 = nz(vec2(a * 1.1 + sd, s * 0.22 + sd * 0.3)), n6 = nz(vec2(a * 2.9 + sd * 0.7, s * 0.35 + sd));
        float sp5 = abs(a - (vS.z > 0.5 ? 0.42 : -0.42) - 0.10 * sin(sd)) - 0.16 * smoothstep(0.62, 0.92, s); if (sp5 < 0.0 && s > 0.62) discard;
        vec3 dk = mix(${L(0x48484a)}, ${L(0x24272c)}, fr), md = mix(${L(0x8c8474)}, ${L(0x5d6064)}, fr), lt = mix(${L(0xcabfa9)}, ${L(0xbcb8ad)}, fr); md = mix(md, ${L(0x9b907c)}, ck5); dk = mix(dk, ${L(0x6b655a)}, ck5);
        float core = (1.0 - smoothstep(0.10, 0.75, aa + 0.5 * (n5 - 0.5))) * smoothstep(1.05, 0.45, s);
        c = mix(md, lt, smoothstep(0.35, 0.95, 0.62 * aa + 0.50 * s + 0.45 * (n5 - 0.5)) * 0.75); c = mix(c, dk, core * 0.55); c *= 0.78 + 0.44 * mix(0.5, n6, fade(ed * 3.0, 0.3, 0.9));
        c *= (0.50 + 0.50 * smoothstep(0.0, 0.42, s)) * (0.84 + 0.32 * vS.z); if (up < 0.0) c *= 0.70;
        gH = (0.0025 * (1.0 - aa) + 0.0014 * (n6 - 0.5)) * fade(ed, 0.06, 0.25); hpR = 0.80; hpS = 0.40;
      } else {
        // 披羽：一根一根、末端收尖，跟身體表面畫的羽毛同一套顏色；邊緣有羽枝的細鋸齒
        float tr = smoothstep(0.55, 0.75, wp), aa = abs(a), pf = s < 0.34 ? mix(0.30, 1.0, smoothstep(0.0, 0.34, s)) : 1.0 - pow((s - 0.34) / 0.66, 2.1), bs = s * len * 26.0 - aa * 1.1 + vS.z * 9.0, px = max(fwidth(a) * 0.5, fwidth(s));
        if (aa > pf - 0.10 * h1(floor(bs * 1.3) + sign(a) * 5.0) * smoothstep(0.3, 0.6, s)) discard;
        float near = fade(px, 0.22, 0.6), rel = aa / max(pf, 0.05); vec4 p = vec4(a * 0.5, s, mix(0.5, vS.z, 0.38), smoothstep(0.0, 0.42, s));
        vec2 vh = R.yz - vec2(2.9, -0.3); float gh = -atan(vh.x, vh.y), th = atan(abs(R.x), 1.63 - 0.24 * smoothstep(0.95, 1.55, gh) + 0.12 * smoothstep(1.7, 2.1, gh) - length(vh));      // 跟 BODY_GLSL 同一套：這裡是頸背還是喉嚨
        vec3 cf = plumage(p.z, nz(R.zy * 0.9 + 0.3), smoothstep(1.1, 2.4, th), smoothstep(0.3, 1.9, th + (p.z - 0.5) * 0.4), smoothstep(1.12, 0.62, gh), smoothstep(0.76, 0.79, wp)); cf *= 0.86 + 0.28 * nz(R.zy * 3.1 + R.x * 0.7);
        float n7 = nz(vec2(a * 1.7 + vS.z * 7.0, s * 0.30 + vS.z * 3.0));                                          // 順著羽毛的方向一絲一絲
        vec3 cd = cf * (0.80 + 0.22 * smoothstep(0.10, 0.90, s)); cd = mix(cd, cf * 1.12 + ${L(0x9a8b70)} * 0.03, smoothstep(0.55, 1.0, max(rel * 0.92, s) + 0.25 * (n7 - 0.5)) * 0.42); cd = mix(cd, cf * 0.80, (1.0 - smoothstep(0.05, 0.40, aa)) * smoothstep(0.85, 0.45, s) * 0.35); cd *= 0.91 + 0.18 * mix(0.5, n7, fade(px, 0.03, 0.12)); cd *= mix(0.80, 1.0, p.w);
        c = mix(cf * 0.95, cd, near); gH = (0.006 * s - 0.010 * a * a) * near * fade(px, 0.08, 0.30); hpR = 0.84; hpS = 0.35;
      }
    }`; }

  /* 鷹腳：脛的正面是一片片橫的大鱗，其餘是細小的圓鱗；S = (沿腿／趾的長度, 離正面的角度, 1 = 腳趾) */
  function SCALE_GLSL(L) { return `
    float s = vS.x, an = vS.y, front = 1.0 - smoothstep(0.75, 1.0, an + 0.1 * sin(s * 90.0)); vec2 q = vec2(an * 5.5, s * 52.0); float px = max(fwidth(q.x), fwidth(q.y)), near = fade(px, 0.25, 0.7);
    vec4 p = plume(q, 0.35, 0.6, 0.0); float sc = s * mix(27.0, 34.0, vS.z), f = fract(sc), px2 = fwidth(sc), seam = line1(sc, 0.16, px2) * fade(px2, 0.25, 0.7);
    vec3 b0 = ${L(0x6f6040)}, b1 = ${L(0x3d362a)}; vec3 cr = mix(b1, b0, 0.45 + 0.5 * p.z) * mix(0.5, 1.05, p.w); cr = mix(mix(b1, b0, 0.6), cr, near); vec3 cf = mix(b0, ${L(0x84744d)}, 0.4 * h1(floor(sc))) * (0.72 + 0.4 * f); cf = mix(cf, ${L(0x2b2418)}, seam * 0.8);
    c = mix(cr, cf, front); float dirt = smoothstep(0.30, 0.02, R.y) * 0.5 + 0.25 * nz(R.zy * 4.0); c = mix(c, ${L(0x2e2b26)}, dirt * 0.8);
    gH = mix(0.0045 * (p.y - 2.0 * p.x * p.x) * near, 0.006 * (f * f * (1.0 - smoothstep(0.84, 1.0, f))) * fade(px2, 0.2, 0.6), front); hpR = 0.50;`; }

  /* 裝備：S.w = 9 皮革、10 布、11 黃金、12 寶石、13 卷軸、14 粗布與繩、15 金幣堆 */
  function GEAR_GLSL(L) { return `
    float n1 = nz(R.zy * 2.3 + R.x * 1.7), n2 = nz(R.yx * 6.1 + R.z * 3.0), kd = floor(vU.x + 0.5);
    if (id < 9.5) {                                                                                       // 皮革：深褐、邊緣磨亮、車縫線
      c = mix(${L(0x2a1a12)}, ${L(0x4d3222)}, 0.35 * n1 + 0.45 * dA.g); hpR = 0.50 + 0.30 * (dA.b - 0.5) + 0.12 * n2; gH = (dA.r - 0.5) * 0.0024 * vD.x;
      if (kd > 0.5 && kd < 1.5) { float w = vS.z, d = (1.0 - abs(vS.y)) * w, pd = fwidth(vS.y) * w, st = step(0.45, fract(vS.x * 62.0)) * (1.0 - smoothstep(0.0016, 0.0032 + pd, abs(d - 0.0095))) * fade(fwidth(vS.x) * 62.0, 0.25, 0.7); c = mix(c, ${L(0x9d8350)}, st); c *= mix(1.35, 1.0, smoothstep(0.0, 0.007, d)); gH -= 0.0020 * (1.0 - smoothstep(0.002, 0.006, abs(d - 0.0095)));
        float sg = abs(fract(vS.x / 0.115) - 0.5) * 0.115, rd = length(vec2(sg, vS.y * w)), md = 1.0 - smoothstep(0.0105, 0.0125 + pd, rd); c = mix(c, ${L(0xc79a45)}, md); hpM = md; hpR = mix(hpR, 0.32, md); gH = mix(gH, 0.007 * sqrt(max(0.0, 1.0 - rd * rd / 0.000156)), md);   // 一顆顆金釘
      } else if (kd > 1.5) { float t = vU.y, rm = smoothstep(0.93, 0.97, t); c *= 0.80 + 0.35 * n2; float bd = 1.0 - smoothstep(0.010, 0.014, abs(vS.y - 0.27)); c = mix(c, c * 1.5, bd * 0.6); c = mix(c, ${L(0xb88a3a)}, rm); hpM = rm; hpR = mix(hpR, 0.34, rm); }
      else {                                                                                              // 馬鞍：座面壓花、鞍翼邊的雙車線、前後橋的金包邊
        float ax = abs(R.x), zc = -0.10 + 0.10 * clamp((1.85 - R.y) / 0.6, 0.0, 1.0), hw = 0.255 - 0.09 * smoothstep(1.62, 1.95, R.y), d = 0.12 - length(vec2(max(0.0, abs(R.z - zc) - hw + 0.12), max(0.0, 1.42 - R.y))), fl = smoothstep(1.86, 1.80, R.y), pd = fwidth(d);
        float st = step(0.42, fract((R.y + R.z) * 34.0)) * (1.0 - smoothstep(0.0018, 0.0036 + pd, abs(abs(d - 0.026) - 0.007))) * fade(pd / 0.006, 0.4, 1.3); c = mix(c, ${L(0xa8894e)}, st * fl); gH -= 0.0025 * (1.0 - smoothstep(0.004, 0.010, abs(d - 0.026))) * fl;
        vec2 em = vec2(R.z + 0.10, R.y - 1.56) * 7.0; float el = abs(sin(em.x * 3.1 + 1.6 * sin(em.y * 2.3)) * cos(em.y * 2.9 - 1.3 * sin(em.x * 2.7))), ev = (1.0 - smoothstep(0.10, 0.24, el)) * smoothstep(0.045, 0.065, d) * fl; c *= 1.0 - 0.45 * ev; gH -= 0.0030 * ev;
        float seat = smoothstep(1.88, 1.93, R.y) * smoothstep(0.17, 0.11, ax); c = mix(c, c * 1.35, seat * 0.6); hpR -= 0.10 * seat;
        float pm = smoothstep(0.108, 0.120, R.z) * smoothstep(1.84, 1.90, R.y), cm = smoothstep(-0.405, -0.418, R.z) * smoothstep(1.84, 1.92, R.y), g = max(pm, cm); c = mix(c, ${L(0xb98b3b)} * (0.6 + 0.6 * n2), g); hpM = g; hpR = mix(hpR, 0.36 + 0.2 * n2, g);
      }
    } else if (id < 10.5) {
      if (kd > 1.5) { float a = nz(vec2(vS.x * 14.0, vS.y * 0.15)), px = fwidth(vS.x) * 160.0; c = mix(${L(0x3a0b10)}, ${L(0x7a5a22)}, step(0.5, fract(vS.x * 60.0)) * 0.7 * fade(px * 0.4, 0.3, 0.8) + 0.35 * (1.0 - fade(px * 0.4, 0.3, 0.8))); c *= 0.55 + 0.7 * a; gH = 0.003 * (a - 0.5); hpR = 0.7; }
      else {                                                                                              // 鞍褥：深酒紅的厚呢，金線繡邊
        float d = vS.z, pd = fwidth(d), al = abs(vS.x) > 0.36 - (0.80 - vS.y) ? vS.y : vS.x; vec2 w = vec2(vS.x, vS.y) * 150.0; float wv = sin(w.x * 3.1416) * sin(w.y * 3.1416);
        c = mix(${L(0x2c080d)}, ${L(0x4a1018)}, 0.3 + 0.5 * n1 + 0.12 * wv * fade(fwidth(w.x) + fwidth(w.y), 0.3, 0.9)); gH = 0.0012 * wv * fade(fwidth(w.x) + fwidth(w.y), 0.3, 0.9) + 0.004 * (n1 - 0.5); hpR = 0.92;
        float cx = al / 0.082, u = fract(cx) - 0.5, y = (d - 0.056) / 0.032; float vine = abs(y - 0.55 * sin(cx * 6.2832)), leaf = length(vec2((u - 0.25) * 2.3 - 0.35 * y, y - 0.2 * sign(sin(cx * 6.2832)))) - 0.42, lf2 = length(vec2((u + 0.25) * 2.3 + 0.35 * y, y + 0.2)) - 0.36;
        float ln = min(abs(d - 0.020), abs(d - 0.092)), au = max(max(1.0 - smoothstep(0.0035, 0.0055 + pd, ln), (1.0 - smoothstep(0.10, 0.16 + pd * 30.0, vine))), (1.0 - smoothstep(0.0, 0.06 + pd * 30.0, min(leaf, lf2)))) * step(d, 0.099); au *= mix(1.0, step(0.25, h2(floor(R.yz * 210.0))), 0.35);
        float th = sin((al * 700.0 + d * 260.0)); c = mix(c, ${L(0xa9803a)} * (0.75 + 0.2 * th * fade(fwidth(al) * 111.0, 0.2, 0.6)), au * 0.92); hpM = au * 0.75; hpR = mix(hpR, 0.46, au); gH += 0.0035 * au; }
    } else if (id < 11.5 && kd > 6.5) {
${CHAIN_GLSL(L)}
    } else if (id < 11.5) {
${GOLD_GLSL(L)}
    } else if (id < 12.5) {
      if (kd > 3.5) {                                                                                     // 珠鍊
${PEARL_GLSL(L)}
      } else {                                                                                            // 寶石：深處的顏色、切面反光、中央透亮
        vec3 g0 = kd < 0.5 ? ${L(0x0a2a78)} : kd < 1.5 ? ${L(0x7a0612)} : ${L(0x0b5a34)}, g1 = kd < 0.5 ? ${L(0x4f9be8)} : kd < 1.5 ? ${L(0xe0453a)} : ${L(0x4fd08a)}; vec3 vv = normalize(vViewPosition); float nv = max(0.0, dot(normalize(vNormal), vv)), r = length(vS.xy), k = h1(vS.z * 17.0 + 3.0);
        c = mix(g0, g1, 0.20 + 0.35 * k * nv) * (0.55 + 0.6 * k); hpE = g1 * pow(nv, 3.0) * (0.10 + 0.16 * k) * (1.0 - 0.5 * r); hpR = 0.08; hpM = 0.0; gH = 0.0;
        hpE += vec3(0.18, 0.42, 1.0) * uFx.x * (0.75 + 0.25 * sin(T * 23.0)) * exp(-r * r * 3.5) * step(kd, 0.5) * 0.85;
      }
    } else if (id < 13.5) {
      if (kd > 1.5) { float r = length(vS.xy); c = ${L(0x5c0d10)} * (0.8 + 0.5 * n2); float sg = abs(length(vS.xy) - 0.52) + 0.10 * sin(atan(vS.y, vS.x) * 5.0); gH = 0.004 * smoothstep(0.02, 0.14, abs(sg)); hpR = 0.34; c *= 0.75 + 0.35 * smoothstep(0.02, 0.12, abs(sg)); }
      else if (kd > 0.5) { float r = vS.z, sp = sin(r * 60.0 + vS.x * 6.2832); c = mix(${L(0x6e5836)}, ${L(0xb39d70)}, 0.5 + 0.5 * sp); }              // 端面：一圈圈捲起的紙邊
      else {                                                                                              // 羊皮紙：邊緣焦黃、有紋理；中段一條緞帶
        float y = vS.y, ed = smoothstep(0.80, 0.90, y) ; c = mix(${L(0xb6a077)}, ${L(0x8a6f44)}, 0.55 * n1 + 0.4 * n2 * n2); c = mix(c, ${L(0x5a4327)}, ed * 0.7 + 0.35 * smoothstep(0.62, 0.78, n2)); float lp = fract(vS.x * 1.0 + 0.06 * n1); c *= 1.0 - 0.55 * (1.0 - smoothstep(0.0, 0.035, abs(lp - 0.5)));
        float rb = 1.0 - smoothstep(0.026, 0.030, abs(y - 0.70)), rj = mod(vU.y + 3.0, 3.0); vec3 rc = rj < 0.5 ? ${L(0x4a0f18)} : rj < 1.5 ? ${L(0x15304f)} : ${L(0x1d3a24)}; c = mix(c, rc * (0.8 + 0.5 * n2), rb); hpR = mix(0.84, 0.42, rb); gH = 0.0014 * (n2 - 0.5) + 0.002 * rb; }
    } else if (id < 14.5) {
      if (kd > 1.5) { float tw = sin((vS.x * 1.0 + vS.y * 0.035) * 330.0), f = fade(fwidth(vS.x) * 52.0, 0.25, 0.7); c = ${L(0x6d5a3c)} * (0.75 + 0.3 * tw * f + 0.2 * n2); gH = 0.004 * tw * f; hpR = 0.9; }
      else {                                                                                              // 粗布袋：經緯線、補丁、底部的皮革包角、撐出來的硬塊
        float y = vS.z, full = R.x < 0.0 ? uBag.x : uBag.y; vec2 w = vec2(vS.x, R.y) * 190.0 + 1.4 * vec2(n2, n1); float f = fade(max(fwidth(w.x), fwidth(w.y)), 0.18, 0.55), wv = (sin(w.x * 3.1416) * 0.5 + sin(w.y * 3.1416) * 0.5) * f;
        c = mix(${L(0x57472f)}, ${L(0x86714c)}, 0.20 + 0.60 * n1 + 0.05 * wv) * (0.72 + 0.56 * dB.g) * (0.78 + 0.44 * n2); hpR = 0.94; gH = 0.0007 * wv + (dB.r - 0.5) * 0.004;
        float cr = nz(vec2(vS.x * 1.3, R.y * 0.55)) - 0.5; gH += cr * mix(0.050, 0.012, full); c *= 1.0 + cr * mix(1.5, 0.45, full);
        c *= mix(0.62, 1.0, smoothstep(0.0, 0.35, y)) ; float lt = 1.0 - smoothstep(0.200, 0.215, y + 0.03 * sin(vS.x * 11.0)); vec3 lc = mix(${L(0x2a1a12)}, ${L(0x533726)}, n1); c = mix(c, lc, lt); hpR = mix(hpR, 0.55, lt); gH = mix(gH, 0.004 + 0.002 * (n2 - 0.5), lt);
        float sq = abs(y + 0.03 * sin(vS.x * 11.0) - 0.185), st = step(0.45, fract(vS.x * 34.0)) * (1.0 - smoothstep(0.0035, 0.0075 + fwidth(y), sq)) * fade(fwidth(vS.x) * 34.0, 0.25, 0.7); c = mix(c, ${L(0xa38d5c)}, st);
      }
    } else {                                                                                              // 金幣堆：一枚枚重疊的圓片
      vec2 q = vS.xy * 21.0; float best = 0.0, hb = 0.0, rb = 1.0; vec2 g = floor(q); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = g + vec2(float(i), float(j)); float h = h2(o + vS.z * 3.0); vec2 d = o + 0.5 + 0.3 * vec2(cos(h * 50.0), sin(h * 50.0)) - q; float r = length(d) / 0.72, z = (1.0 - step(1.0, r)) * (0.2 + h + 0.35 * dot(d, vec2(cos(h * 90.0), sin(h * 90.0)))); if (z > best) { best = z; hb = h; rb = r; } }
      float f = fade(max(fwidth(q.x), fwidth(q.y)), 0.3, 1.0); c = ${L(0xb5852f)} * (0.55 + 0.7 * hb) * mix(1.0, 0.45, smoothstep(0.80, 0.95, rb) * f); c = mix(c, ${L(0x2c1c0a)}, (1.0 - step(0.01, best)) * 0.9 * f); hpM = 1.0; hpR = 0.30 + 0.2 * hb; gH = (0.010 * best - 0.004 * smoothstep(0.70, 0.80, rb) * (1.0 - smoothstep(0.80, 0.92, rb))) * f;
    }`; }
  /* 鍊子（matcap 版也用同一段，即時算）：7 = 金鍊，一個正著的環、一個側著的環輪流扣；8 = 金幣。vS.x 沿長度（公尺）、vS.y 橫向 -1..1。太小的時候（far）收成一條實心的線，遠看才不會閃 */
  function CHAIN_GLSL(L) { return `
      hpM = 0.95; hpR = 0.27; float occ = 1.0;
      if (kd < 7.5) {
        float x = vS.x / ${CHW.toFixed(4)}, v = vS.y, u = (fract(x / 3.0 + 0.5) - 0.5) * 3.0, far = smoothstep(0.20, 0.62, fwidth(x));
        float lr = length(vec2(max(abs(u) - 0.35, 0.0), v)) - 0.68, lb = length(vec2(max(0.45 - abs(u), 0.0), v)), dr = abs(lr) - 0.32, db = lb - 0.34;
        if (mix(min(dr, db), abs(v) - 0.66, far) > 0.0) discard;
        float bar = step(db, 0.0), q = mix(abs(lr) / 0.32, lb / 0.34, bar), h = sqrt(max(0.0, 1.0 - q * q));
        occ = mix(mix(0.30, 1.0, smoothstep(0.0, 0.42, db)), 0.72 + 0.28 * smoothstep(0.15, 0.6, abs(u)), bar) * mix(0.55, 1.0, h); occ = mix(occ, 0.80, far);
        c = mix(${L(0xc08d38)}, ${L(0xffd483)}, h); gH = ${(CHW * 0.32).toFixed(5)} * (h + 0.5 * bar) * (1.0 - far);
      } else {
        float r = length(vS.xy), an = atan(vS.y, vS.x), px = fwidth(r), near = 1.0 - smoothstep(0.06, 0.20, px); if (r > 1.0) discard;
        float rim = smoothstep(0.80, 0.85, r), bead = smoothstep(0.045, 0.02, length(vec2((fract(an * 4.4563) - 0.5) * 0.17, r - 0.74))), star = 0.30 + 0.20 * pow(abs(cos(an * 4.0)), 3.0), em = smoothstep(star + 0.03, star - 0.03, r), eye = smoothstep(0.13, 0.10, r);
        float hh = max(rim, max(bead * 0.8, em * (0.55 + 0.45 * (1.0 - r / star)))) - 0.9 * eye * em; occ = mix(0.80, mix(0.62, 1.0, clamp(hh, 0.0, 1.0)), near) * (1.0 - 0.35 * smoothstep(0.95, 1.0, r));
        c = mix(${L(0xb98634)}, ${L(0xf6c871)}, clamp(hh, 0.0, 1.0)); gH = 0.0030 * hh * near; hpR = 0.30;
      }
      c *= occ;`; }
  /* 珍珠：一顆一顆，中間鏤空 */
  function PEARL_GLSL(L) { return `
        float x = vS.x / 0.030, u = fract(x) - 0.5, v = vS.y * 0.55, far = smoothstep(0.20, 0.62, fwidth(x)), r = length(vec2(u, v)) * 2.0; if (mix(r - 1.02, abs(v) - 0.42, far) > 0.0) discard;
        float h = sqrt(max(0.0, 1.0 - r * r)); c = mix(${L(0x8a8078)}, ${L(0xd9d2c4)}, mix(h, 0.7, far)); c = mix(c, ${L(0xc9b0a6)}, 0.35 * (1.0 - h) * (1.0 - far)); gH = 0.0145 * h * (1.0 - far); hpR = 0.18; hpM = 0.0;`; }
  /* 黃金：底色 × 氧化 × 刻紋 × 磨痕。U.x：0 素面、2 頸環（一片片的飾板）、3 胸甲與額飾的渦卷、4 回紋、5 錢幣、6 小珠 */
  function GOLD_GLSL(L) { return `
      vec2 g = vS.xy; float d = vS.z, pd = max(fwidth(g.x), fwidth(g.y)), en = 0.0, rs = 0.0, rim = 1.0 - smoothstep(0.006, 0.010 + pd, d);
      if (kd > 1.5 && kd < 2.5) { float x = g.x / 0.128, u = (fract(x) - 0.5) * 0.128, y = g.y * d; float sm1 = 1.0 - smoothstep(0.002, 0.005 + pd, 0.064 - abs(u)), r = length(vec2(u, y)); en = max(sm1, (1.0 - smoothstep(0.0, 0.004 + pd, abs(r - 0.026))) * 0.9); en = max(en, (1.0 - smoothstep(0.0, 0.003 + pd, abs(abs(y) - d * 0.80))) * 0.8); float st = 0.5 + 0.5 * cos(atan(y, u) * 6.0); en = max(en, (1.0 - smoothstep(0.004, 0.018, r * (1.2 - 0.6 * st))) * 0.0 + step(r, 0.022) * smoothstep(0.45, 0.2, st) * 0.7); rs = 1.0 - smoothstep(0.012, 0.024, r); d = (1.0 - abs(g.y)) * d; rim = 1.0 - smoothstep(0.004, 0.008 + pd, d); en *= fade(pd / 0.012, 0.5, 1.6); }
      else if (kd > 2.5 && kd < 3.5) { vec2 q = vec2(abs(g.x), g.y) * 19.0; float w1 = q.x + 0.9 * sin(q.y * 1.35), w2 = q.y + 0.9 * sin(q.x * 1.7 + 0.6), e1 = abs(sin(w1 * 1.7) * cos(w2 * 1.5)); en = (1.0 - smoothstep(0.10, 0.30, e1)) * smoothstep(0.012, 0.018, d); en = max(en, 1.0 - smoothstep(0.0, 0.0035 + pd, abs(d - 0.013))); rs = smoothstep(0.35, 0.9, e1); en *= fade(pd * 19.0, 0.4, 1.3); }
      else if (kd > 3.5 && kd < 4.5) { float x = fract(g.x * 21.0), y = clamp((g.y + 0.028) / 0.056, 0.0, 1.0), k = min(min(abs(x - 0.5), abs(y - 0.5) * 1.4), abs(max(abs(x - 0.5), abs(y - 0.5)) - 0.36)); en = (1.0 - smoothstep(0.05, 0.12, k)) * fade(pd * 21.0, 0.3, 0.9); en = max(en, (1.0 - smoothstep(0.0, 0.0035 + pd, abs(d - 0.011))) * 0.8); }
      else if (kd > 4.5 && kd < 5.5) { float r = length(g); en = max(1.0 - smoothstep(0.03, 0.09, abs(r - 0.80)), (1.0 - smoothstep(0.05, 0.12, abs(length(g - vec2(0.1, 0.05)) - 0.34))) * 0.8); rs = 1.0 - r; }
      else if (kd > 5.5) { float x = fract(g.x / 0.021) - 0.5; float r = length(vec2(x * 0.021, g.y * 0.0125)) / 0.0085; en = smoothstep(0.75, 1.05, r); rs = 1.0 - min(1.0, r); rim = 0.0; en *= fade(pd / 0.021, 0.3, 0.9); }
      float wear = smoothstep(0.35, 0.75, n2 * 0.6 + n1 * 0.5), ox = smoothstep(0.52, 0.25, n1 * 0.7 + n2 * 0.35), sc = nz(vec2(g.x * 3.0 + g.y * 9.0, g.y * 0.9 - g.x * 0.4) + n1);
      c = mix(${L(0x9c7430)}, ${L(0xd2a857)}, wear); c = mix(c, ${L(0x4a3a1c)}, ox * 0.65); c = mix(c, ${L(0x20170a)}, clamp(en, 0.0, 1.0) * 0.86); c = mix(c, ${L(0xdcb768)}, rim * 0.6 * (1.0 - en));                   // 凸處磨亮、溝裡積垢
      hpM = 0.92 - 0.35 * max(ox * 0.6, en * 0.7); hpR = mix(0.34, 0.56, ox) + 0.16 * (sc - 0.5) + 0.25 * en; gH = 0.0026 * rs - 0.0030 * en + 0.003 * rim + 0.0012 * (n2 - 0.5);
      float ch = uFx.x; if (ch > 0.01) hpE += vec3(0.20, 0.46, 1.0) * ch * clamp(en, 0.0, 1.0) * (0.10 + 0.60 * bolt(vec2(R.x + R.z, R.y) * 7.0, T * 2.4)); /* 刻紋裡的電光：一段一段竄過去，不是整片亮 */`; }

  /* ==================================================================== 鍊子：胸前與臀部的垂鍊、袋口的珍珠項鍊與金鍊
   * 每一節一根骨頭，擺動由 chainPose 算（重量、慣性、風、碰到身體與袋子會被擋開）。
   * 外形是一條窄帶子，永遠轉過來面向鏡頭（著色器裡轉），環扣在著色器裡畫：每節只要兩個面，從哪邊看都有寬度。
   * 一條 = { nm 名字, k 哪一邊（1 右、-1 左、0 中間）, n 幾節, L 一節多長, hw 半寬, kind 7 金鍊／4 珍珠, par 掛在哪根骨頭底下, a / b 兩頭（b 沒有 = 自由垂下）, coin 末端金幣的半徑, r 離身體多遠, bag 是不是掛在袋子上 } */
  var CHAINS = [], CHW = 0.022;
  function chainsOf(M, G) {
    var W = new Wrap(M), out = [], S = function (y, z, a, o) { return W.surf([0, y, z], norm([Math.sin(a), 0, Math.cos(a)]), o); };
    var brst = function (t, s) { var a = lerp(PI / 2, 0.16, Math.pow(t, 0.9)); return S(lerp(1.66, 1.42, Math.pow(t, 0.8)), lerp(0.16, 0.80, Math.pow(t, 0.7)), s * a, 0.020); };         // 胸帶上的一點（跟 gear 的胸帶同一條）
    var hipb = function (t, s) { var a = lerp(PI / 2, PI, Math.pow(sm(0.20, 1.12, t) / sm(0.20, 1.12, 1), 0.9)); return S(lerp(1.62, 1.50, t), lerp(-0.52, -1.02, sm(0, 0.7, t)), s * a, 0.024); };      // 臀帶
    var plate = function (v, u, s) { var hw = 0.235 * (1 - 0.80 * Math.pow(v, 1.8)) + 0.012; return S(1.555 - 0.36 * v, 0.82, s * u * hw / 0.40, 0.034); };                                              // 胸甲的邊
    var only = function (n) { return [[n, 1]]; }, skin = function (p, body) {                 // 胸前的東西跟著 gem 骨（同 gear 的 front）：低頭時被脖子往前下方推開
      var b = W.skin(p).slice(0, 3), g = body ? 0 : 0.92 * sm(0.80, 1.08, p[2]); return b.map(function (q) { return [q[0], q[1] * (1 - g)]; }).concat([['gem', g * b.reduce(function (a, q) { return a + q[1]; }, 0)]]); };
    var put = function (o) { o.pa = o.a; o.wa = o.wa || skin(o.a); if (o.b) o.wb = o.wb || skin(o.b); out.push(o); };
    var LK = 3 * CHW;                                      // 一個環＋一個側著的環
    put({ nm: 'cc', k: 0, n: 3, L: LK, kind: 7, par: 'gem', a: plate(0.97, 0, 1), wa: only('gem'), coin: 0.052, r: 0.105 });
    [1, -1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', m = function (q) { return add(mir(BAG.mouth, s), [s * q[0], q[1], q[2]]); }, bt = only('bg' + k);                 // 勾在袋口的邊上：寶物掏空、往下沉時鍊子才不會從布面中間穿出來
      put({ nm: 'ca' + k, k: s, n: 6, L: LK, kind: 7, par: 'chest', a: plate(0.62, 0.96, s), wa: only('gem'), b: brst(0.60, s), r: 0.062 });          // 胸前：上面一道
      put({ nm: 'cb' + k, k: s, n: 7, L: 0.123, kind: 7, par: 'chest', a: plate(0.93, 0.8, s), wa: only('gem'), b: brst(0.38, s), r: 0.082 });      // 下面一道，比較長
      put({ nm: 'cd' + k, k: s, n: 2, L: LK, kind: 7, par: 'chest', a: brst(0.60, s), coin: 0.044, r: 0.062 });
      put({ nm: 'ch' + k, k: s, n: 5, L: 0.114, kind: 7, par: 'hips', a: hipb(0.52, s), b: hipb(0.93, s), r: 0.022 });                              // 臀帶下面
      put({ nm: 'cr' + k, k: s, n: 4, L: 0.1425, kind: 7, par: 'hips', a: W.surf([0, 1.45, -0.80], norm([s * Math.sin(0.72), Math.cos(0.72), 0]), 0.022), b: W.surf([0, 1.60, -1.17], norm([s * 0.10, 1, 0]), 0.018), r: 0.022 });      // 臀部上面
      put({ nm: 'cp' + k, k: s, n: 9, L: 0.060, hw: 0.0165, kind: 4, par: 'bg' + k, a: m([0.088, 0.062, 0.050]), wa: bt, b: m([0.080, 0.058, -0.078]), wb: bt, r: 0.018, bag: true });      // 珍珠項鍊
      put({ nm: 'cl' + k, k: s, n: 8, L: 0.098, kind: 7, par: 'bg' + k, a: m([0.090, 0.056, 0.076]), wa: bt, b: m([0.074, 0.052, -0.092]), wb: bt, r: 0.020, bag: true });      // 袋子上比較長的一圈金鍊
      put({ nm: 'cg' + k, k: s, n: 5, L: LK, kind: 7, par: 'bg' + k, a: m([0.056, 0.070, 0.098]), wa: bt, coin: 0.050, r: 0.020, bag: true });
    });
    bagShape(G);
    out.forEach(function (c) { c.hw = c.hw || CHW; var R = c.k < 0 && out.filter(function (e) { return e.nm === c.nm.slice(0, -1) + 'R'; })[0], mr = function (p) { return mir(p, -1); }; if (R) { c.J = R.J.map(mr); c.Z = R.Z.map(function (z) { return { n: mr(z.n), s: mr(z.s) }; }); } else drape(c, M); if (!c.bag) c.sk = c.Z.map(function (z) { return skin(z.s); }); });
    return out;
  }
  /* 袋子的外形：每個高度、每個方向離中軸多遠（給鍊子擋） */
  var BGY0 = 1.00, BGDY = 0.05, BGNY = 15, BGNA = 16, BGR = new Float32Array(BGNY * (BGNA + 1)), BMAX = 0;
  function bagShape(G) {
    var i, j, q, lo, hi, m, a, y; for (j = 0; j < BGNY; j++) for (i = 0; i <= BGNA; i++) { a = TAU * i / BGNA; y = BGY0 + BGDY * j; lo = 0; hi = 0.4; for (q = 0; q < 12; q++) { m = (lo + hi) / 2; if (G.dist(BAG.c[0] - 0.02 + Math.cos(a) * m, y, BAG.c[2] + Math.sin(a) * m) < 0) lo = m; else hi = m; } BGR[j * (BGNA + 1) + i] = lo; BMAX = Math.max(BMAX, lo); }
  }
  /* 這個高度、這個方向，袋子有多寬（a = 0 朝外側） */
  function bagR(y, a) {
    var v = (y - BGY0) / BGDY, u = a / TAU * BGNA, i, j, o; if (v < 0 || v >= BGNY - 1.001) return 0; if (u < 0) u += BGNA; i = Math.min(BGNA - 1, Math.floor(u)); j = Math.floor(v); u -= i; v -= j; o = j * (BGNA + 1) + i;
    return (BGR[o] * (1 - u) + BGR[o + 1] * u) * (1 - v) + (BGR[o + BGNA + 1] * (1 - u) + BGR[o + BGNA + 2] * u) * v;
  }
  /* 靜止時怎麼垂：放一條鍊子讓它自己掉到定位。順便記下每一節旁邊的身體表面（點與朝外的方向），動的時候拿來擋 */
  function drape(c, M) {
    var P = [], O = [], n = c.n, i, it, q, d, e, s = c.k || 1, D = c.b ? sub(c.b, c.a) : null;
    for (i = 0; i <= n; i++) { P.push(c.b ? add(add(c.a, D, i / n), [s * 0.05, -0.05, c.par === 'chest' || c.par === 'gem' ? 0.06 : -0.02], Math.sin(PI * i / n)) : add(c.a, [0, -1, 0], c.L * i)); O.push(P[i].slice()); }
    var push = function (p) {
      if (c.bag) { var x = (p[0] - s * (BAG.c[0] - 0.02)) * s, z = p[2] - BAG.c[2], h = Math.hypot(x, z), R = bagR(p[1], Math.atan2(z, x)); if (R > 0 && h < R + c.r) { e = (R + c.r) / Math.max(1e-4, h); p[0] = s * (BAG.c[0] - 0.02) + s * x * e; p[2] = BAG.c[2] + z * e; } return; }
      d = M.dist(p[0], p[1], p[2]); if (d < c.r) { var N = normAt(M, p); p[0] += N[0] * (c.r - d); p[1] += N[1] * (c.r - d); p[2] += N[2] * (c.r - d); }
    };
    for (it = 0; it < 56; it++) {
      for (i = 1; i <= n; i++) { if (c.b && i === n) continue; for (q = 0; q < 3; q++) { e = P[i][q]; P[i][q] += (e - O[i][q]) * 0.86; O[i][q] = e; } P[i][1] -= 0.0022; }
      for (var r = 0; r < 6; r++) for (i = 1; i <= n; i++) { d = sub(P[i], P[i - 1]); e = len(d); var w0 = i > 1 ? 1 : 0, w1 = c.b && i === n ? 0 : 1, g = (e - c.L) / Math.max(1e-6, e * (w0 + w1)); for (q = 0; q < 3; q++) { P[i - 1][q] += d[q] * g * w0; P[i][q] -= d[q] * g * w1; } }
      if (it % 2) for (i = 1; i <= n; i++) if (!(c.b && i === n)) push(P[i]);
    }
    c.J = P; c.Z = P.map(function (p, i) {
      if (c.bag) { var x = p[0] - s * (BAG.c[0] - 0.02), z = p[2] - BAG.c[2]; return { n: norm([x, 0.12, z]), s: p }; }
      var N = normAt(M, p); return { n: N, s: add(p, N, -M.dist(p[0], p[1], p[2])) };
    });
  }
  function normAt(M, p) { var e = 0.012, f = function (x, y, z) { return M.dist(p[0] + x, p[1] + y, p[2] + z); }; return norm([f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)]); }
  /* 外形：每個關節一排兩點，前後兩節各一半（彎起來是順的）。aU.yzw = 往旁邊偏了多少，著色器先扣掉再朝鏡頭攤開 */
  function chainGeo(X, BI) {
    CHAINS.forEach(function (c) {
      var n = c.n, P = c.J, row = [], j, T, N, w, b, pe = c.kind === 4, id = function (i) { return BI[c.nm + i]; };
      for (j = 0; j <= n; j++) {
        T = norm(sub(P[Math.min(n, j + 1)], P[Math.max(0, j - 1)])); N = c.Z[j].n; N = norm(add(N, T, -dot(N, T))); w = mul(cross(T, N), c.hw); b = j === 0 ? [[id(0), 1]] : j === n ? [[id(n - 1), 1]] : [[id(j - 1), 0.5], [id(j), 0.5]];
        row.push([-1, 1].map(function (e) { return X.v({ p: add(P[j], w, e), n: N, b: b, S: [j * c.L, e, 0, pe ? 12 : 11], U: [c.kind, w[0] * e, w[1] * e, w[2] * e], m: pe ? [0.2, 0, 0, 0] : GOLD }); }));
        if (j) { X.tri(row[j - 1][0], row[j - 1][1], row[j][1]); X.tri(row[j - 1][0], row[j][1], row[j][0]); }
      }
      if (c.coin) { T = norm(sub(P[n], P[n - 1])); coin(X, add(P[n], T, c.coin * 0.86), norm(w), T, c.coin, [[id(n - 1), 1]], 0.0035); }
    });
  }

  /* ==================================================================== 組裝 */
  function assemble(tm) {
    var t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
    var slim = SG.SDF.slim, M = buildBody(), BI = {}; lap('body');
    [-1, 1].forEach(function (s) { var k = s < 0 ? 'L' : 'R';
      // 羽中、羽尖：三級與次級五條、初級三條
      for (var j = 0; j < 5; j++) { var C = CHN[j]; M.bone('xm' + j + k, CTL[j] + k, mir(add(C.root, C.dir, C.L * C.j1), s)).bone('xe' + j + k, 'xm' + j + k, mir(add(C.root, C.dir, C.L * C.j2), s)); }
      if (s < 0) { for (j = 0; j < 8; j++) M.bone('tz' + j, j ? 'tz' + (j - 1) : 'hips', TLP[j]); [-1, 1].forEach(function (e) { for (var j = 0; j < 5; j++) M.bone((e < 0 ? 'va' : 'vb') + j, j ? (e < 0 ? 'va' : 'vb') + (j - 1) : 'tz1', add(TLP[2 + j], [0.06 * e, 0, 0])); }); }             // 尾巴
      for (j = 0; j < 3; j++) { var f = feather(NTER + NSEC + j * (NPRI - 1) / 2); M.bone('r' + j + k, 'q' + j + k, mir(add(f.root, f.dir, f.L * 0.78), s)); }
    });      // 羽毛鏈：身體雕好之後才加，烤好的模型才對得上
    var G = buildBag(); CHAINS = chainsOf(M, G); lap('chains');
    CHAINS.forEach(function (c) { for (var i = 0; i < c.n; i++) M.bone(c.nm + i, c.par, c.J[i]); });
    HKB.forEach(function (h) { M.bone(h.n, h.par, h.c); });
    M.bone('crF', 'head', add(HD, [0, 0.15, 0.20], HS)).bone('ckL', 'head', add(HD, [-0.10, 0.05, 0.13], HS)).bone('ckR', 'head', add(HD, [0.10, 0.05, 0.13], HS));      // 額頭的冠羽、左右臉頰的羽毛
    M.bones.forEach(function (b, i) { BI[b.name] = i; });
    var F = buildFeet(), H = buildHoof(); lap('legs');
    var U = buildSkull(), J = buildJaw(); lap('head');
    var S = buildSaddle(M); lap('gear');
    var X = new Parts(), tris = {}, mark = 0, part = function (n) { var c = X.T.length / 3; tris[n] = c - mark; mark = c; };
    gear(X, M, BI); part('gear'); chainGeo(X, BI); part('chains'); wing(X, BI, -1); wing(X, BI, 1); part('wings'); tailHair(X, BI); part('tail');
    var HX = new Parts(), W = headBits(HX, BI, U); tris.headBits = HX.T.length / 3; crest(HX, BI, W); tris.crest = HX.T.length / 3 - tris.headBits; ruff(X, M, BI, W); part('ruff'); talons(X, BI); part('talons'); lap('parts');
    // ---- 減面、補上 aS / aU ----
    var side = [-1, 1], g, fore, hind, toeW;
    g = slim(M.geometry, 'hippogriff', 'body'); fore = boneMask(g, BI, ['shL', 'elL', 'shR', 'elR']); hind = boneMask(g, BI, ['hpL', 'stL', 'hpR', 'stR']);
    var geos = [tag(g, function (x, y, z, r, i) { return [[0, 0, 0, 0], [fore(i), hind(i), 0, 0]]; })];
    g = slim(H.geometry, 'hippogriff', 'hoof');
    geos.push(tag(g, function (x, y, z, r) { return [[0, 0, 0, 0], [0, 1, c01((0.78 - r) / 0.36), 0]]; }));
    g = slim(F.geometry, 'hippogriff', 'feet');
    toeW = boneMask(g, BI, side.reduce(function (a, s) { TOES[s].forEach(function (t) { a.push(t.names[0], t.names[1]); }); return a; }, []));
    geos.push(tag(g, function (x, y, z, r, i) {
      var s = x < 0 ? -1 : 1;
      if (toeW(i) > 0.45 || y < 0.085) {                    // 腳趾：最近的那一根，S = (沿趾的長度, 離趾背的角度)
        var best = null, bd = 1e9; TOES[s].forEach(function (t) { var u = Math.max(-0.05, (x - t.b0[0]) * t.d[0] + (z - t.b0[2]) * t.d[2]), dx = x - t.b0[0] - t.d[0] * u, dz = z - t.b0[2] - t.d[2] * u, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = [u, Math.hypot(dx, dz), t]; } });
        return [[best[0], Math.atan2(best[1], y - best[2].b0[1] + 0.004), 1, 7], [0, 0, 0, 0]];
      }
      var k = c01((0.98 - y) / 0.855), cx = s * lerp(0.375, 0.36, k), cz = lerp(0.66, 0.90, k);
      return [[0.98 - y, Math.abs(Math.atan2(x - cx, z - cz)), 0, 7], [0, 0, 0, 0]];
    }));
    var loc = function (id) { return function (x, y, z, r) { return [[x, y, z, id], [c01((0.78 - r) / 0.46), 0, 0, 0]]; }; }, hm = [BI.head, BI.jaw];
    geos.push(place(tag(slim(U.geometry, 'hippogriff', 'skull'), loc(1)), hm, HD, false, HS), place(tag(slim(J.geometry, 'hippogriff', 'jaw'), loc(2)), hm, HD, false, HS), place(HX.geometry(), M.bones.map(function (b, i) { return i; }), HD, false, HS));
    geos.push(tag(slim(S.geometry, 'hippogriff', 'saddle'), function (x, y, z) { return [[x, y, z, 9], [0, 0, 0, 0], null, 0.6]; }));
    g = tag(slim(G.geometry, 'hippogriff', 'bag'), function (x, y, z) { return [[Math.atan2(z - BAG.c[2], x - BAG.c[0]) * 0.2, 0, c01((y - 1.05) / 0.60), 14], [0, 0, 0, 0], null, 0, 0.7]; });
    side.forEach(function (s) { var k = s < 0 ? 'L' : 'R'; geos.push(place(g, [BI['bg' + k], BI['bb' + k]], [0, 0, 0], s < 0)); });
    geos.push(X.geometry());
    ['body', 'hoof', 'feet', 'skull', 'jaw', 'headBits', 'saddle', 'bagL', 'bagR', 'parts'].forEach(function (n, i) { tris[n] = geos[i].index.count / 3; });
    var raw = { body: M, feet: F, hoof: H, skull: U, jaw: J, saddle: S, bag: G }, full = {}; Object.keys(raw).forEach(function (k) { full[k] = raw[k].stats.tris; });
    M.geometry = merge(geos); lap('merge');
    M.stats = { parts: tris, full: full, ms: tm, grid: M.stats.grid, verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3 };
    M.stats.totalTris = M.stats.tris; hullOf(M.geometry);
    return M;
  }

  /* 身體的輪廓：從 (0, HY, z) 這條軸往外，每個方向身體（含馬鞍、袋子、裝備）有多寬。羽毛、尾巴用它來知道有沒有碰到身體 */
  var HY = 1.42, HZ0 = -1.65, HDZ = 0.12, HNZ = 21, HNA = 13, HDA = PI / 12, HULL = new Float32Array(HNZ * HNA);
  function hullOf(g) {
    var P = g.attributes.position.array, S = g.attributes.aS.array, U = g.attributes.aU.array, I = g.index.array, i, j, k, a, b, c, n = 7;
    HULL.fill(0.05);
    var put = function (x, y, z) { x = Math.abs(x); y -= HY; var r = Math.hypot(x, y), u = Math.atan2(x, y) / HDA, v = (z - HZ0) / HDZ, iu = Math.floor(u), iv = Math.floor(v), e, o; for (e = 0; e < 4; e++) { var q = iu + (e & 1), w = iv + (e >> 1); if (w < 0 || w >= HNZ || q >= HNA) continue; o = w * HNA + q; if (r > HULL[o]) HULL[o] = r; } };        // 前後左右都記（寧可大一點）
    for (i = 0; i < I.length; i += 3) {
      a = I[i]; b = I[i + 1]; c = I[i + 2]; var id = Math.round(S[a * 4 + 3]); if (id !== 0 && id < 9 || id === 11 && (U[a * 4] === 1 || U[a * 4] > 6.5) || id === 12 && U[a * 4] === 4) continue; if (P[a * 3 + 1] < 0.98 || P[a * 3 + 2] > 0.95) continue;
      for (j = 0; j <= n; j++) for (k = 0; k <= n - j; k++) { var u = j / n, v = k / n, w = 1 - u - v; put(P[a * 3] * w + P[b * 3] * u + P[c * 3] * v, P[a * 3 + 1] * w + P[b * 3 + 1] * u + P[c * 3 + 1] * v, P[a * 3 + 2] * w + P[b * 3 + 2] * u + P[c * 3 + 2] * v); }
    }
  }
  /* 這一點（靜止姿勢的座標）插進身體多深（負 = 還差多遠才碰到） */
  function deep(x, y, z) {
    x = Math.abs(x); y -= HY; var r = Math.hypot(x, y), u = Math.min(HNA - 1.001, Math.atan2(x, y) / HDA), v = (z - HZ0) / HDZ; if (v < 0 || v >= HNZ - 1) return -1;
    var i = Math.floor(u), j = Math.floor(v); u -= i; v -= j; var o = j * HNA + i;
    return (HULL[o] * (1 - u) + HULL[o + 1] * u) * (1 - v) + (HULL[o + HNA] * (1 - u) + HULL[o + HNA + 1] * u) * v - r;
  }

  /* 掛點：[骨頭, 靜止姿勢下相對於關節的位置]。L = -x、R = +x（跟其他怪物一致：從正面看，L 在畫面左邊） */
  function anchors() {
    var A = {
      beak: ['head', mul([0, -0.10, 0.487], HS)], mouth: ['head', mul([0, -0.045, 0.36], HS)], head: ['head', mul([0, 0.06, 0.08], HS)], eyeL: ['head', mul([-EYE[0], EYE[1], EYE[2]], HS)], eyeR: ['head', mul(EYE, HS)],
      chest: ['chest', [0, -0.18, 0.80]], gem: ['gem', sub(GEMP, [0, 1.36, 1.24])], saddle: ['spine', [0, 0.42, 0.10]], tail: ['tz7', [0, -0.18, 0.02]]
    };
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', t = TOES[s][1], f = feather(NF - 1);
      A['scroll' + k] = ['spine', sub(mir(add(SCR[1].b, [0.04, 0.02, 0]), s), BP.spine)];
      A['bag' + k] = ['bg' + k, sub(mir(add(BAG.mouth, UP, 0.09), s), mir(BAG.top, s))];
      A['claw' + k] = [t.names[1], sub(t.c2, t.b1)];
      A['hoof' + k] = ['hf' + k, [0, -0.10, 0.09]];
      A['wingTip' + k] = ['r2' + k, mir(mul(f.dir, f.L * 0.22), s)];
    });
    return A;
  }
  var HIT = [['spine', 0.55, [0, -0.08, 0]], ['chest', 0.60, [0, -0.12, 0.25]], ['hips', 0.52, [0, -0.05, -0.05]], ['n2', 0.34, [0, 0.05, 0.05]], ['head', 0.36, [0, 0.02, 0.19]], ['elL', 0.24, [0, -0.3, 0.1]], ['elR', 0.24, [0, -0.3, 0.1]], ['stL', 0.24, [0, -0.2, -0.2]], ['stR', 0.24, [0, -0.2, -0.2]]];

  /* ==================================================================== 動作
   * 一個姿勢 = 一包數字（POSE），每個 clip 是「時間 → 姿勢」的函式，只寫數字、不碰骨頭；最後由 rigPose 一次套到骨架上。
   *   hx hy hz 骨盆位移、hp hw hr 骨盆俯仰／轉向／側傾、sp sw sr 腰、cp cw cr 胸（+p = 往前低頭）
   *   n1 n2 n3 三節脖子的俯仰、nw nr 脖子轉向／側傾、hdp hdw hdr 頭在「身體座標」裡的俯仰（0 = 喙水平；身體、脖子怎麼動，頭都維持對準）、jaw 張嘴、ruff 頸羽
   *   sh 肩胛聳起；inf 吸氣把胸口撐開；tp tw 尾巴往後翹／左右、lk 頭可以跟著 look 看多少、fa ha 前／後腳離地後跟著身體走（0 = 踩在地上、1 = 懸空）、spl 爪子張開
   *   翅膀（左 L 右 R）：u 舉起、s 往後掃、t 扭轉（+ = 前緣往下）、f 收合 0..1、e 肘／w 腕往上彎、n 羽毛展開、c 羽尖往上翹
   *   腳 0 左前、1 右前、2 左後、3 右後：x y z 離平常位置多遠（y = 離地）、t 腳跟抬起、c 趾彎、o 朝外、g 踩住（0 = 可以在地上滑）、r 腳掌側翻、d 趾頭一根一根敲（只有前腳）
   * ==================================================================== */
  var NM = 'hx hy hz hp hw hr sp sw sr cp cw cr n1 n2 n3 nw nr hdp hdw hdr jaw ruff tp tw lk fa ha spl sh inf'.split(' ');
  ['u', 's', 't', 'f', 'e', 'w', 'n', 'c'].forEach(function (a) { NM.push(a + 'L', a + 'R'); });
  var FT = ['x', 'y', 'z', 't', 'c', 'o', 'g', 'r', 'd']; for (var fi = 0; fi < 4; fi++) FT.forEach(function (a) { NM.push(a + fi); });
  var NOFF = {}; for (fi = 0; fi < 4; fi++) ['x', 'y', 'z', 'g'].forEach(function (a) { NOFF[a + fi] = 1; });        // 腳的位置由「踩腳」那一段自己接，不走一般的混合
  var MIX = NM.filter(function (n) { return !NOFF[n]; });
  function Pose() { for (var i = 0; i < NM.length; i++) this[NM[i]] = 0; }
  function env(a, b, c, d, x) { return sm(a, b, x) * (1 - sm(c, d, x)); }                                           // 起 → 停 → 落
  /* 快速發力、慢慢收：先花一小段時間加速（肌肉要一點時間才使得上力），提早一點點開始，到位的時間不變 */
  function eout(a, b, x) { a -= 0.18 * (b - a); x = c01((x - a) / (b - a)); var q = 1 - x; return 1 - q * q * q * (1 + 3 * x); }
  /* 越來越快地落下，最後一小段由腿吸收 */
  function ein(a, b, x) { b += 0.10 * (b - a); x = c01((x - a) / (b - a)); return x * x * x * (4 - 3 * x); }
  function hsh(n) { var x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }
  function wob(x) { return Math.sin(x) * 0.55 + Math.sin(x * 1.73 + 1.3) * 0.3 + Math.sin(x * 2.91 + 4.1) * 0.15; }   // 不規則的慢晃（-1..1）
  function wings(p, u, s, t, f, n) { p.uL = p.uR = u; p.sL = p.sR = s; p.tL = p.tR = t; p.fL = p.fR = f; p.nL = p.nR = n || 0; }
  /* 站著的底：頸子像鷹一樣微微後收、頭放平、翅膀半收微張 */
  function rest(p) {
    for (var i = 0; i < NM.length; i++) p[NM[i]] = 0;
    p.n1 = -0.04; p.n2 = 0.02; p.n3 = 0.06; p.lk = 1; p.g0 = p.g1 = p.g2 = p.g3 = 1;
    wings(p, 0.02, 0, 0.05, 0.80); p.cL = p.cR = 0.03;
    return p;
  }

  /* 對峙時的翅膀：像老鷹落地前煞車：整個張開、翼面朝前，從肩膀到翼尖往前兜成一道弧，最外側的手指被風頂得往上翹。各動作的翅膀都從這裡出發、回到這裡（wb = 這一刻還剩多少） */
  var SW = { u: 0.52, f: -0.64, t: -1.30, s: -0.22, e: -0.55, w: -0.60 };
  function wingBase(p, k) { if (k <= 0) return; for (var a in SW) { p[a + 'L'] += SW[a] * k; p[a + 'R'] += SW[a] * k; } }
  /* 威嚇（rage 高的時候）：重心壓低、肩胛聳起，脖子往前壓成 S 形、頭與肩同高往前探；不定時快速歪一下頭，或往前一啄做假動作。k = 0（高傲地抬頭）..1；各動作用 mn 說這一刻容許多少 */
  function menace(p, k, N) {
    if (k <= 0.001) return;
    var q = N.t - N.tk, br = Math.sin(N.breath);
    if (q > N.tn) { N.tk = N.t; q = 0; N.ti++; N.tn = 1.5 + 1.6 * hsh(N.ti + N.seed * 91); N.ty = hsh(N.ti * 3.3 + N.seed * 17); N.ts = hsh(N.ti * 5.7) < 0.5 ? -1 : 1; }
    p.hy -= 0.10 * k; p.hp += 0.045 * k; p.cp += 0.07 * k; p.hz -= 0.02 * k; p.sh += k;
    p.n1 += (0.74 + 0.02 * br) * k; p.n2 += 0.34 * k; p.n3 -= 0.50 * k; p.hdp += 0.10 * k; p.jaw += (0.10 + 0.03 * br) * k; p.hdr += 0.05 * wob(N.t * 0.8) * k;
    if (N.key === 'stance') { p.z0 += 0.17 * k; p.z1 -= 0.13 * k; p.x0 -= 0.02 * k; p.x1 += 0.02 * k; }
    var a, b;
    if (N.ty < 0.55) { a = env(0, 0.07, 0.26 + 0.4 * N.ty, 0.38 + 0.4 * N.ty, q) * k; p.hdr += 0.44 * N.ts * a; p.nr += 0.12 * N.ts * a; p.nw -= 0.10 * N.ts * a; p.hdp += 0.05 * a; }                      // 歪頭：一下就到，停住打量，再彈回來
    else { b = env(0, 0.07, 0.08, 0.13, q) * k; a = env(0.09, 0.18, 0.20, 0.52, q) * k; p.n1 += (-0.10 * b + 0.10 * a); p.n2 += -0.16 * b + 0.20 * a; p.n3 += -0.10 * b + 0.34 * a; p.hz += 0.09 * a - 0.03 * b; p.hy -= 0.04 * a; p.cp += 0.03 * a; p.hdp -= 0.06 * a; p.jaw += 0.42 * a; p.ruff += 0.4 * a; p.uL += 0.10 * a; p.uR += 0.10 * a; p.fL -= 0.08 * a; p.fR -= 0.08 * a; }    // 假啄：縮一下、彈出去、慢慢收
  }
  var C = {};
  /* 對峙：重心慢慢左右換、呼吸、尾巴甩；每隔幾秒一隻腳抬起來重新踩好 */
  C.stance = { dur: 4, loop: true, at: {}, wb: function () { return 1; }, mn: function () { return 1; }, hs: 0.7, fn: function (p, t, d, N) {
    var T = N.t, a = wob(T * 0.62), b = wob(T * 0.48 + 2.2), k = Math.floor(T / 3.3), r = (T - k * 3.3) / 0.52, i = Math.floor(hsh(k + N.seed * 57) * 4) & 3;
    var calm = 1 - sm(0.15, 0.40, N.rg), kq = Math.floor(T / 9.5), rq = T - kq * 9.5, rs = hsh(kq + N.seed * 23) < 0.5 ? 2 : 3, re = env(1.2, 2.0, 6.8, 7.5, rq) * calm, rk = rs === 2 ? 1 : -1, ht = Math.floor(T / 4.3 + 0.7), hq = T - (ht - 0.7) * 4.3 - 0.6, hz2 = env(0, 0.10, 0.9 + 0.9 * hsh(ht), 1.15 + 0.9 * hsh(ht), hq) * calm * (hsh(ht * 2.3) < 0.7 ? 1 : 0) * (hsh(ht * 7.1) < 0.5 ? -1 : 1);
    p.hx = 0.050 * a + 0.050 * rk * re; p.hr = 0.022 * a - 0.050 * rk * re; p.sr = -0.4 * p.hr; p.cr = -0.012 * a + 0.018 * rk * re; p.hw = 0.035 * b + 0.030 * rk * re; p.cw = -0.030 * b; p.hy = -0.024 - 0.010 * Math.sin(T * 1.55) - 0.014 * re; p.cp = 0.012 * Math.sin(T * 1.55 + 0.5) + 0.02 * wob(T * 0.31 + 5); p.hdr += 0.30 * hz2; p.nr += 0.10 * hz2; p.hz = 0.018 * wob(T * 0.41 + 1);
    if (re > 0.01 && i === rs) r = 9; p['t' + rs] += 0.52 * re; p['z' + rs] += 0.05 * re;
    p.n1 += 0.06 + 0.03 * Math.sin(T * 1.55 - 0.6) + 0.03 * b; p.n2 += 0.03; p.n3 += -0.05 - 0.03 * b;
    var w1 = 0.05 * wob(T * 0.9), w2 = 0.05 * wob(T * 0.9 - 0.7);
    p.uL = 0.14 + w1; p.uR = 0.06 + w2; p.fL = 0.70 + 0.05 * wob(T * 0.55 + 4); p.fR = 0.72 + 0.05 * wob(T * 0.55 + 5.2);
    var kr = Math.floor(T / 6.1 + 0.4), tr = T - (kr - 0.4) * 6.1 - 1.2 * hsh(kr), rl = env(0, 0.16, 0.30, 0.62, tr), rr = env(0.10, 0.26, 0.36, 0.70, tr), sk = Math.sin(tr * 34);                 // 偶爾抖一下、重新收好
    p.uL += (0.10 + 0.03 * sk) * rl; p.uR += (0.12 - 0.03 * sk) * rr; p.fL -= (0.16 + 0.02 * sk) * rl; p.fR -= (0.14 - 0.02 * sk) * rr; p.wL += 0.10 * rl; p.wR += 0.10 * rr; p.ruff += 0.35 * rl; p.eL = 0.03 + 0.4 * w1; p.eR = 0.03 + 0.4 * w2;
    p.tw = 0.12 * Math.sin(T * 1.05) + 0.40 * Math.pow(Math.max(0, Math.sin(T * 0.47)), 9) * Math.sin(T * 6.3);
    var rf = i < 2 ? (T - k * 3.3) / (0.95 + 0.5 * hsh(k * 1.9)) : 9, kd = Math.floor(T / 2.3 + 0.5), qd = T - (kd - 0.5) * 2.3, id = hsh(kd * 3.7 + N.seed * 11) < 0.5 ? 0 : 1; p['d' + id] = 0.42 * env(0.2, 0.35, 1.1, 1.3, qd) * (hsh(kd * 5.1) < 0.6 ? 1 : 0) * (id === i && rf < 1.2 ? 0 : 1);
    if (rf < 1) { var lf = env(0, 0.30, 0.62, 1, rf), gr = env(0.28, 0.45, 0.55, 0.80, rf), so = i ? 1 : -1; p['y' + i] = 0.24 * lf; p['z' + i] = 0.02 * lf + 0.10 * env(0.45, 0.72, 0.80, 1, rf); p['t' + i] = 0.75 * env(0, 0.25, 0.50, 0.86, rf); p['c' + i] = 0.30 * lf + 0.55 * gr; p.hx -= 0.055 * so * lf; p.cr -= 0.030 * so * lf; p.hy -= 0.012 * lf; r = 9; }
    if (r < 1) { p['y' + i] = (i < 2 ? 0.085 : 0.07) * Math.sin(PI * r); p['t' + i] = 0.35 * Math.sin(PI * r) * (1 - r); p['c' + i] = 0.3 * Math.sin(PI * r); p.hx += (i & 1 ? -1 : 1) * 0.02 * Math.sin(PI * r); }
  } };
  /* 步態：這隻腳著地的時機 off（一個週期 = 1）、踩著的比例 duty → 前後（0.5 = 最前）、抬腿的進度 */
  var GO = { u: 0, st: 0, sw: -1, f: 0 };
  function gait(c, off, duty) {
    var u = c - off; u -= Math.floor(u); GO.u = u;
    if (u < duty) { GO.st = u / duty; GO.sw = -1; GO.f = 0.5 - GO.st; }
    else { var b = (u - duty) / (1 - duty), v = -(1 - duty) / duty, x = Math.min(1, b / 0.93), E = 1 - 0.07 * v; GO.sw = b; GO.st = -1; GO.f = b > 0.93 ? 0.5 - v * (1 - b) : -0.5 + E * x * x * (3 - 2 * x) + 0.93 * v * (x * (1 - x) * (1 - x) - x * x * (1 - x)); }     // 離地與落地的瞬間速度跟地面一致
    return GO;
  }
  /* 走、跑時的一隻腳：S = 一個週期走幾公尺（向量，由實際的位移量出來；往後退、斜著走、原地轉身都對） */
  function gfoot(p, i, c, off, duty, N, lift, k) {
    var G = gait(c, off, duty), fore = i < 2, u = G.u, L = G.sw >= 0 ? Math.pow(Math.sin(PI * Math.pow(G.sw, fore ? 0.85 : 0.75)), G.sw > 0.6 ? 1.15 : 1.3) : 0;
    var peel = sm(duty - 0.16, duty + 0.05, u) * (1 - sm(duty + 0.10, duty + 0.55 * (1 - duty), u)), reach = env(duty + 0.35 * (1 - duty), duty + 0.7 * (1 - duty), duty + 0.8 * (1 - duty), 1, u);
    var q = duty * G.f * k, a = N.syw * q, c1 = Math.cos(a), s1 = Math.sin(a), c2 = Math.cos(a / 2) * q, s2 = Math.sin(a / 2) * q, H = LEG[i].home;                     // 邊走邊轉：落點先預留這一步會轉過去的角度，踩住之後才不會被拖著轉
    p['x' + i] = N.sx * c2 + N.sz * s2 + H.x * c1 + H.z * s1 - H.x; p['z' + i] = -N.sx * s2 + N.sz * c2 - H.x * s1 + H.z * c1 - H.z + (fore ? -0.02 : 0.04); p['o' + i] = a; p['y' + i] = lift * L * k;
    p['t' + i] = ((fore ? 0.62 : 0.55) * peel - 0.16 * reach) * k; p['c' + i] = (fore ? 0.75 : 0.9) * L * (1 - reach) * k;

    return G;
  }
  var WDUTY = 0.63, WOFF = [0.25, 0.75, 0, 0.5];
  C.walk = { dur: 1.4, loop: true, at: {}, wb: function (t, N) { return 0.55 * sm(0.35, 0.8, N.rg); }, mn: function () { return 0.92; }, hs: 1, fn: function (p, t, d, N) {
    var c = N.ph / TAU, a = N.ph, k = N.go, i;
    for (i = 0; i < 4; i++) gfoot(p, i, c, WOFF[i], WDUTY, N, i < 2 ? 0.20 : 0.15, k);
    // 四拍：臀部跟著後腳扭、胸跟著前腳扭，各差四分之一拍；每一步往下沉一點，脖子隨步伐點頭
    p.hw = 0.072 * Math.cos(a - 0.4) * k; p.cw = 0.066 * Math.cos(a - 0.4 - PI / 2) * k - p.hw * 0.8; p.sw = -p.hw * 0.2;
    p.hr = -0.048 * Math.sin(a - 0.2) * k; p.cr = -0.038 * Math.sin(a - 0.2 - PI / 2) * k - p.hr * 0.7; p.hx = 0.040 * Math.sin(a + 0.5) * k;
    p.hy = -0.034 + (0.020 * Math.cos(2 * a - 0.9)) * k; p.hp = 0.018 * Math.cos(2 * a + 0.6) * k; p.cp = -0.020 * Math.cos(2 * a + 0.2) * k;
    p.n1 += 0.10 + 0.045 * Math.cos(2 * a - 2.2) * k; p.n2 += 0.05 + 0.02 * Math.cos(2 * a - 2.8) * k; p.n3 += -0.07 - 0.03 * Math.cos(2 * a - 2.2) * k; p.nw = -0.4 * (p.hw + p.cw);
    var w = 0.030 * Math.sin(a - 0.6) * k;
    p.uL = 0.03 + w + 0.015 * Math.cos(2 * a) * k; p.uR = 0.03 - w + 0.015 * Math.cos(2 * a - 0.5) * k; p.fL = p.fR = 0.92 - 0.42 * sm(0.35, 0.8, N.rg); p.eL = 0.5 * w; p.eR = -0.5 * w;
    p.tw = 0.10 * Math.sin(a - 1.2) * k; p.tp = 0.10 * k;
  } };
  /* 奔馳：後腿蹬（弓起的背打開）→ 前腳接 → 騰空收攏。翅膀後掠貼著，隨每一躍微微張開保持平衡 */
  var GDUTY = 0.27, GOFF = [0.42, 0.55, 0, 0.13];
  C.gallop = { dur: 0.55, loop: true, at: {}, hs: 0.4, fn: function (p, t, d, N) {
    var c = N.ph / TAU, i, a = N.ph, push = Math.sin(a + 0.55), k = d.k === undefined ? 1 : clampK(d.k), k2 = 0.6 + 0.4 * k;
    for (i = 0; i < 4; i++) { var G = gfoot(p, i, c, GOFF[i], GDUTY, N, i < 2 ? 0.40 : 0.34, 1); if (i >= 2) p['z' + i] += 0.10; else if (G.sw >= 0) p['c' + i] += 0.3 * Math.sin(PI * G.sw); }
    p.sp = 0.17 * Math.cos(a - 5.3) * k2; p.hp = 0.11 * Math.cos(a - 2.3) * k2 + 0.02; p.cp = -0.06 * Math.cos(a - 2.0) * k2; p.hy = -0.10 + 0.085 * Math.cos(a - 5.5) * k2; p.hz = 0.04 * push;
    p.hw = 0.03 * Math.sin(a); p.hr = 0.025 * Math.sin(a + 1);
    p.n1 = 0.42 - 0.12 * Math.cos(a - 2.0); p.n2 = 0.22 - 0.06 * Math.cos(a - 2.4); p.n3 = -0.10 + 0.05 * Math.cos(a - 2.0); p.hdp = 0.14; p.lk = 0.75; p.jaw = 0.10 + 0.05 * push; p.ruff = -0.25;
    var fl = Math.cos(a - 1.2); p.uL = 0.20 + 0.10 * fl; p.uR = 0.20 + 0.10 * Math.cos(a - 1.5); p.sL = p.sR = 0.10; p.fL = 0.80 - 0.10 * fl; p.fR = 0.80 - 0.10 * Math.cos(a - 1.5); p.tL = p.tR = 0.10; p.eL = p.eR = 0.05 * fl;
    p.tp = 0.85; p.tw = 0.08 * Math.sin(a - 1);
  } };
  function clampK(k) { return k < 0 ? 0 : k > 1.3 ? 1.3 : k; }
  /* 刨地：重心移到左邊，右前爪抬高、往前扒下、往後拖，兩次；頭壓低瞪著你 */
  C.paw = { dur: 1.4, at: { scrape: [0.43, 0.93] }, wb: function () { return 1; }, mn: function (t) { return 1 - 0.55 * env(0, 0.22, 1.12, 1.4, t); }, fn: function (p, t, d, N) {
    var on = env(0, 0.22, 1.12, 1.4, t), i, y = 0, z = 0, tl = 0, cu = 0, dn = 0;
    [0, 0.5].forEach(function (o) {
      var a = t - o, up = env(o ? -0.06 : 0.02, 0.20, 0.27, 0.36, a), fw = sm(0.10, 0.32, a) * (1 - sm(0.36, 0.55, a)), dr = sm(0.36, 0.55, a) * (1 - sm(o ? 0.60 : 0.62, o ? 0.86 : 0.72, a));
      y += (0.36 - 0.04 * o) * up; z += 0.26 * fw - 0.30 * dr; cu += 0.80 * env(o ? -0.06 : 0.02, 0.17, 0.22, 0.31, a) - 0.20 * env(0.22, 0.30, 0.33, 0.38, a) + 0.45 * env(0.34, 0.39, 0.5, 0.6, a); tl += 0.35 * dr + 0.60 * env(o ? -0.06 : 0.02, 0.16, 0.20, 0.32, a) - 0.18 * env(0.24, 0.31, 0.33, 0.38, a); dn += env(0.27, 0.40, 0.46, 0.66, a);
    });
    y += 0.05 * env(0.98, 1.08, 1.14, 1.28, t);
    p.y1 = y; p.z1 = z; p.t1 = tl; p.c1 = cu; p.g1 = on > 0.02 ? 0 : 1; p.x1 = -0.03 * on;
    p.hx = -0.055 * on; p.hr = 0.025 * on; p.cr = 0.03 * on; p.hy = -0.03 * on; p.cp = 0.05 * on + 0.045 * dn; p.hz = 0.03 * dn; p.cw = 0.05 * on - 0.09 * dn;
    p.n1 = 0.34 * on + 0.06 * dn; p.n2 = 0.26 * on + 0.03 * dn; p.n3 = -0.10 * on + 0.06 * (1 - on); p.hdp = 0.10 * on; p.nw = -0.05 * on; p.ruff = 0.45 * on; p.jaw = 0.06 * on;
    wings(p, 0.10 + 0.10 * on, 0, 0.02, 0.70 - 0.05 * on); p.uR += 0.05 * dn; p.uL -= 0.03 * dn;
    p.tw = 0.30 * Math.sin(t * 7.5) * on; p.tp = 0.10 * on;
  } };
  /* 長嘯：頭往後仰吸氣 → 甩下來張喙，喉嚨顫動，慢慢抬起 */
  C.screech = { dur: 1.5, at: { open: 0.46 }, wb: function (t) { return 1 - 0.8 * env(0.36, 0.52, 1.12, 1.48, t); }, mn: function (t) { return 1 - env(0, 0.28, 1.05, 1.48, t); }, fn: function (p, t, d, N) {
    var a = env(0, 0.30, 0.36, 0.48, t), b = eout(0.36, 0.52, t) * (1 - sm(1.12, 1.48, t)), h = sm(0.5, 1.15, t) * b, q = b * Math.sin(N.t * 46) * 0.012;
    p.n1 = -0.30 * a + 0.36 * b - 0.12 * h; p.n2 = -0.22 * a + 0.20 * b - 0.10 * h; p.n3 = 0.10 * a - 0.10 * b + 0.06 * (1 - a - b); p.hdp = -0.55 * a + 0.12 * b - 0.18 * h + q; p.hdr = 0.05 * b * Math.sin(t * 9);
    p.inf = 1.0 * a - 0.5 * h; p.jaw = 0.10 * a + 0.82 * b + 2 * q; p.ruff = 0.35 * a + 1.0 * b; p.cp = -0.09 * a + 0.05 * b; p.hz = -0.07 * a + 0.07 * b; p.hy = -0.03 * a - 0.06 * b; p.hp = -0.02 * a + 0.02 * b;
    wings(p, 0.10 + 0.25 * a + 0.40 * b, 0.05 * a - 0.10 * b, -0.05 * b, 0.70 - 0.15 * a - 0.42 * b, 0.2 * b); p.uL += 0.03 * b * Math.sin(N.t * 9); p.uR += 0.03 * b * Math.sin(N.t * 9 + 1.3); p.eL = p.eR = 0.10 * b; p.lk = 1 - 0.75 * a - 0.25 * b;
    var i = N.side > 0 ? 1 : 0, o = 1 - i, lf = env(0.10, 0.28, 0.33, 0.45, t), q2 = i ? 1 : -1; p['y' + i] = 0.30 * lf; p['z' + i] = 0.10 * lf + 0.12 * sm(0.30, 0.44, t) * (1 - sm(1.15, 1.45, t)); p['t' + i] = 0.8 * env(0.10, 0.26, 0.30, 0.42, t); p['c' + i] = 0.65 * lf + 0.30 * b; p['c' + o] = 0.32 * b + 0.10 * a; p.hx = -0.05 * q2 * lf + 0.02 * q2 * b; p.cr = -0.04 * q2 * lf + 0.02 * q2 * b; p.spl = 0.4 * b;
    p.tp = 0.35 * b; p.tw = 0.15 * Math.sin(t * 5);
  } };
  /* 人立：先蹲（前身沉、後腿踩進身體下面）→ 後腿蹬直、胸口往上甩、雙翼張滿 → 前爪輪流抓空、長嘯 → 落下，前腳撐住、下沉、站穩 */
  C.rear = { dur: 1.9, at: { up: 0.74, land: 1.60 }, wb: function (t) { return 1 - env(0.20, 0.55, 1.45, 1.85, t); }, mn: function (t) { return 1 - env(0, 0.30, 1.55, 1.88, t); }, fn: function (p, t, d, N) {
    var K = d.k === undefined ? 1 : clampK(d.k), a = env(0, 0.24, 0.27, 0.46, t), b = eout(0.27, 0.80, t) * (1 - ein(1.18, 1.60, t)), l = env(1.52, 1.64, 1.66, 1.9, t), f = sm(0.30, 0.42, t) * (1 - sm(1.46, 1.60, t)), h = sm(0.7, 1.1, t) * b, B = b * (0.85 + 0.15 * K);
    p.hy = -0.17 * a - 0.02 * b - 0.17 * l + 0.03 * Math.sin(t * 5) * h; p.hz = -0.05 * a - 0.16 * b + 0.04 * l; p.hp = 0.07 * a - 0.92 * B + 0.09 * l; p.sp = 0.05 * a - 0.10 * b; p.cp = 0.05 * a - 0.08 * b + 0.05 * l; p.hr = 0.03 * Math.sin(t * 3.4) * b; p.hw = 0.06 * Math.sin(t * 2.6) * b;
    p.n1 = 0.22 * a - 0.02 * b + 0.22 * l; p.n2 = 0.16 * a + 0.20 * b + 0.10 * l; p.n3 = 0.05 + 0.26 * b; p.hdp = 0.15 * a - 0.22 * b + 0.12 * l; p.lk = 1 - 0.55 * b;
    p.jaw = 0.10 * a + 0.80 * env(0.50, 0.68, 1.12, 1.36, t) + 0.02 * Math.sin(N.t * 47) * h; p.ruff = 0.2 * a + b; p.fa = f;
    // 前腳：先往上收，再一左一右往前抓
    var q = (t - 0.60) * 10.4, w0 = sm(0.50, 0.74, t), w1 = sm(0.56, 0.80, t), f0 = f * sm(0.30, 0.46, t), f1 = f * sm(0.38, 0.56, t), dn = sm(1.24, 1.56, t), dn1 = sm(1.18, 1.50, t), qb = q * 0.93 + 2.7;
    p.y0 = (0.60 + 0.17 * Math.sin(q + 1.1) * w0) * f0 * (1 - 0.72 * dn); p.y1 = (0.66 + 0.17 * Math.sin(qb + 1.1) * w1) * f1 * (1 - 0.72 * dn1); p.z0 = (0.24 + 0.27 * Math.sin(q) * w0) * f0 + 0.10 * dn * f; p.z1 = (0.18 + 0.27 * Math.sin(qb) * w1) * f1 + 0.10 * dn1 * f; p.x0 = 0.07 * Math.sin(q - 0.5) * w0 * f0; p.x1 = -0.07 * Math.sin(qb - 0.5) * w1 * f1;
    p.t0 = (0.75 - 0.75 * Math.sin(q + 0.5) * w0) * f0 * (1 - 0.8 * dn); p.t1 = (0.75 - 0.75 * Math.sin(qb + 0.5) * w1) * f1 * (1 - 0.8 * dn1); p.c0 = (0.34 - 0.46 * Math.sin(q + 0.7) * w0) * f0; p.c1 = (0.34 - 0.46 * Math.sin(qb + 0.7) * w1) * f1; p.spl = 0.8 * f; p.cr = -0.05 * (Math.sin(q) * w0 - Math.sin(qb) * w1) * b;
    p.z2 = 0.14 * sm(0.04, 0.22, t) * (1 - sm(1.66, 1.88, t)); p.z3 = 0.20 * sm(0.10, 0.28, t) * (1 - sm(1.62, 1.84, t)); p.y2 = 0.05 * env(0.04, 0.12, 0.14, 0.22, t) + 0.05 * env(1.66, 1.76, 1.78, 1.88, t); p.y3 = 0.06 * env(0.10, 0.18, 0.20, 0.28, t) + 0.05 * env(1.62, 1.72, 1.74, 1.84, t);
    var w = env(0.26, 0.66, 1.22, 1.62, t), beat = Math.sin((t - 0.70) * 7.0) * h;
    wings(p, 0.06 + 0.30 * a + 0.72 * w - 0.10 * l, 0.12 * a - 0.10 * w, 0.05 - 0.30 * w, 0.75 - 0.30 * a - 0.75 * w + 0.15 * l, 0.35 * w); p.uL += 0.13 * beat; p.uR += 0.13 * Math.sin((t - 0.76) * 7.0) * h; p.eL = p.eR = 0.10 * w; p.wL = p.wR = 0.08 * w; p.cL = p.cR = 0.03 + 0.10 * w;
    p.tp = 0.25 * b; p.tw = 0.25 * Math.sin(t * 4.2) * b;
  } };
  /* 猛搧：後坐、雙翼高舉過頭（停在 at.wind）→ 整個身體往前頂、翅膀往前往下搧（at.beat）→ 慣性帶過頭再收回來 */
  C.gust = { dur: 1.6, at: { wind: 0.62, beat: 0.84 }, wb: function (t) { return 1 - env(0.05, 0.40, 1.15, 1.58, t); }, mn: function (t) { return 1 - env(0, 0.40, 1.10, 1.58, t); }, fn: function (p, t, d, N) {
    var K = d.k === undefined ? 1 : clampK(d.k), a = sm(0, 0.52, t) * (1 - ein(0.60, 0.84, t)), b = eout(0.70, 0.90, t) * (1 - sm(1.06, 1.58, t)), hold = env(0.38, 0.56, 0.64, 0.72, t), q = hold * (Math.sin(N.t * 34) * 0.012 + Math.sin(N.t * 21 + 1) * 0.008), br = hold * Math.sin(N.t * 5.2), r = env(1.0, 1.2, 1.3, 1.6, t);
    p.hz = -0.24 * a + 0.18 * b - 0.4 * q; p.hy = -0.21 * a - 0.09 * b - 0.010 * br; p.hp = -0.13 * a + 0.09 * b; p.cp = 0.05 * a + 0.09 * b + 0.016 * br + 0.5 * q; p.sp = -0.03 * a + 0.03 * b; p.sh = a;
    p.n1 = 0.74 * a + 0.36 * b - 0.02 * br; p.n2 = 0.40 * a + 0.20 * b; p.n3 = -0.52 * a - 0.10 * b; p.hdp = 0.08 * a + 0.06 * b + 0.8 * q; p.hdr = 0.5 * q; p.jaw = 0.13 * a + 0.55 * b + 0.03 * br; p.ruff = 0.6 * a + 0.5 * b;
    var u = 0.10 + (0.64 + 0.06 * K) * a - (0.40 + 0.10 * K) * b, b1 = eout(0.735, 0.92, t) * (1 - sm(1.10, 1.58, t)), b2 = eout(0.775, 0.95, t) * (1 - sm(1.14, 1.58, t)), wh = env(0.60, 0.70, 0.78, 0.92, t);      // b1、b2 = 肘、腕比肩晚一點；wh = 剛甩出去，後面的還拖著
    p.uL = u + q + 0.02 * wob(N.t * 2.1); p.uR = u - q + 0.02 * wob(N.t * 2.1 + 2); p.sL = p.sR = 0.20 * a - 0.78 * b; p.tL = p.tR = 0.05 - 0.78 * a - 0.84 * b - 0.30 * wh + 0.10 * r; p.fL = p.fR = 0.70 * (1 - a) * (1 - b) * (1 - env(0.5, 0.6, 0.9, 1.2, t)) + 0.05 * a + 0.10 * r; p.nL = p.nR = 0.45 * a + 0.35 * b;
    p.eL = p.eR = 0.14 * a + 0.05 * wh - 0.22 * b1; p.wL = p.wR = 0.16 * a + 0.06 * wh - 0.34 * b2; p.cL = 0.05 + 0.10 * a + 0.14 * wh - 0.10 * b2 + 0.05 * hold * Math.sin(N.t * 27); p.cR = 0.05 + 0.10 * a + 0.14 * wh - 0.10 * b2 + 0.05 * hold * Math.sin(N.t * 24 + 2);
    p.x0 = -0.07 * sm(0.09, 0.21, t) * (1 - sm(1.3, 1.5, t)); p.x1 = -p.x0; p.z0 = 0.16 * sm(0.09, 0.21, t) * (1 - sm(1.25, 1.5, t)); p.z1 = 0.05 * sm(0.20, 0.32, t) * (1 - sm(1.35, 1.55, t)); p.y0 = 0.05 * env(0.05, 0.14, 0.16, 0.25, t); p.y1 = 0.05 * env(0.16, 0.25, 0.27, 0.36, t); p.c0 = p.c1 = 0.35 * b; p.spl = 0.3 * (a + b);
    var i = N.side > 0 ? 1 : 0, o = 1 - i, q2 = i ? 1 : -1, lf = env(0.30, 0.52, 0.72, 0.86, t), fx = Math.sin(N.t * 4.3); p['y' + i] = (0.46 + 0.035 * fx) * lf; p['z' + i] = 0.20 * lf * (1 + 0.15 * Math.sin(N.t * 4.3 - 1)) + 0.22 * sm(0.70, 0.86, t) * (1 - sm(1.15, 1.45, t)) + 0.05 * sm(0.20, 0.32, t) * (1 - sm(1.35, 1.55, t)); p['y' + i] += 0.05 * env(1.12, 1.24, 1.30, 1.46, t); p['t' + i] = 0.85 * env(0.28, 0.48, 0.66, 0.80, t); p['c' + i] = (0.45 + 0.22 * fx) * lf * (1 - sm(0.68, 0.76, t)) + 0.40 * b; p['c' + o] = 0.22 * hold + 0.38 * b; p.hx = -0.075 * q2 * lf + 0.03 * q2 * b; p.cr = -0.05 * q2 * lf + 0.05 * q2 * b; p.cw = 0.07 * q2 * b;
    p.tp = 0.15 * a - 0.2 * b;
  } };
  /* 聚雷吐息：翅膀一節一節張滿、昂首吸氣（停在 at.fire 前）→ 頭往前甩出去張喙，之後一直撐著、用力得發抖 */
  C.storm = { dur: 1.3, at: { open: 0.45, fire: 1.12 }, wb: function (t) { return 1 - sm(0.02, 0.5, t); }, mn: function (t) { return 1 - sm(0, 0.5, t); }, fn: function (p, t, d, N) {
    var a = sm(0, 0.55, t), a2 = sm(0.18, 0.80, t), b = eout(1.10, 1.28, t), q = Math.sin(N.t * 41) * 0.006 + Math.sin(N.t * 27 + 1) * 0.006, m = a * (1 - b), sh = sm(0.6, 1.1, t) * (1 - b), aim = sm(0.55, 0.96, t) * (1 - b), up = m - aim * a;      // 先仰頭吸氣，聚雷的時候頭壓下來瞪著你
    p.inf = 1.1 * a2 * (1 - b) - 0.5 * b; p.hy = -0.03 * m - 0.07 * aim - 0.12 * b + 0.3 * q * b; p.hz = -0.12 * m + 0.12 * b + 0.8 * q * b; p.hp = -0.13 * m + 0.05 * b; p.cp = -0.10 * m + 0.05 * b; p.sp = -0.03 * m;
    p.n1 = -0.26 * up + 0.38 * aim + 0.44 * b; p.n2 = -0.12 * up + 0.20 * aim + 0.30 * b; p.n3 = 0.10 * up - 0.10 * aim - 0.12 * b + 0.06 * (1 - a); p.hdp = -0.30 * up + 0.05 * b + q; p.hdr = q; p.jaw = 0.10 * a2 * (1 - b) + 0.26 * aim + 0.80 * b + 1.5 * q * (b + 0.5 * aim); p.ruff = 0.7 * a2 + 0.3 * b; p.lk = 1 - 0.45 * up;
    wings(p, 0.10 + 0.52 * a2 - 0.16 * b, 0.10 * a - 0.24 * b, 0.05 - 0.98 * a2 + 0.10 * b, 0.70 * (1 - sm(0.02, 0.62, t)), 0.45 * a2);
    p.uL += q * 2 * (sh + b) + 0.03 * wob(N.t * 2.6) * a2; p.uR += -q * 2 * (sh + b) + 0.03 * wob(N.t * 2.6 + 1.7) * a2; p.eL = p.eR = -0.14 + 0.24 * sm(0.25, 0.8, t) - 0.05 * b; p.wL = p.wR = -0.45 + 0.62 * sm(0.40, 1.02, t) - 0.10 * b; p.cL = 0.03 + 0.16 * sm(0.55, 1.08, t) + 0.04 * sh * Math.sin(N.t * 25); p.cR = 0.03 + 0.16 * sm(0.55, 1.08, t) + 0.04 * sh * Math.sin(N.t * 22 + 2);
    p.x0 = -0.09 * sm(0.14, 0.26, t); p.x1 = 0.09 * sm(0.28, 0.40, t); var sg = N.side, ws = Math.sin(N.t * 2.3) * sm(0.5, 0.9, t) * (1 - b), l0 = env(0.08, 0.20, 0.24, 0.36, t), l1 = env(0.30, 0.44, 0.50, 0.64, t), l2 = env(0.98, 1.07, 1.10, 1.19, t); p.y0 = 0.15 * l0; p.t0 = 0.5 * l0; p.c0 = 0.45 * l0; p.y1 = 0.26 * l1; p.t1 = 0.75 * l1; p.c1 = 0.65 * l1; p.z1 = 0.10 * sm(0.36, 0.60, t);
    p[sg > 0 ? 'y1' : 'y0'] += 0.17 * l2; p[sg > 0 ? 'z1' : 'z0'] += 0.16 * sm(1.0, 1.16, t); p[sg > 0 ? 't1' : 't0'] += 0.5 * l2; p.c0 += (0.10 + 0.14 * Math.max(0, ws)) * sh + 0.38 * b; p.c1 += (0.10 + 0.14 * Math.max(0, -ws)) * sh + 0.38 * b; p.d0 = p.d1 = 0.25 * sh * (1 - b); p.hx = 0.045 * ws - 0.03 * (l1 - l0) - 0.03 * sg * l2; p.cr = 0.03 * ws; p.hr = -0.012 * ws; p.spl = 0.35 * a;
    p.tp = 0.25 * a2 + 0.15 * b; p.tw = 0.10 * Math.sin(N.t * 2.2);
  } };
  /* 飛：t = 一次拍翅。往下拍佔六成（慢、翅膀打平往前掃、羽毛張開），往上收得快（肘腕先折、羽尖拖在後面）；身體跟翅膀反方向起伏 */
  function stroke(c) { c -= Math.floor(c); return c < 0.58 ? Math.cos(PI * c / 0.58) : -Math.cos(PI * (c - 0.58) / 0.42); }                 // +1 = 最高、-1 = 最低
  C.fly = { dur: 0.74, loop: true, at: {}, hs: 0.6, fn: function (p, t, d, N) {
    var K = d.flap === undefined ? 1 : c01(d.flap / 1.3) * 1.3, c = t / 0.74, u = c - Math.floor(c), bk = d.bank || 0, A = 0.22 + 0.42 * K, wv = 0.05 * wob(N.t * 1.7);
    // 往下拍：手臂伸直、翼面前緣往下壓、往前掃、羽毛張開；到底以後手腕先折，手垂著被手臂帶上去，翼展縮掉一半；快到頂再把手甩開
    var dn = env(0.0, 0.16, 0.42, 0.58, u), up = env(0.50, 0.68, 0.86, 1.0, u), fl = env(0.88, 0.97, 0.99, 1.0, u) + 1 - sm(0, 0.14, u); if (fl > 1) fl = 1;
    p.uL = 0.18 + A * stroke(c + 0.05) * (1 + wv) + 0.12 * bk; p.uR = 0.18 + A * stroke(c + 0.03) * (1 - wv) - 0.12 * bk;
    p.sL = p.sR = 0.16 * up - 0.24 * dn; p.tL = p.tR = 0.02 + 0.30 * dn * K - 0.46 * up; p.fL = 0.03 + 0.40 * up; p.fR = 0.03 + 0.37 * up; p.nL = p.nR = 0.36 * dn - 0.30 * up;
    p.eL = p.eR = -0.32 * up + 0.05 * dn; p.wL = -0.50 * up + 0.12 * dn + 0.16 * fl; p.wR = -0.46 * up + 0.12 * dn + 0.16 * fl; p.cL = p.cR = 0.05 + 0.18 * dn * K - 0.20 * up;
    // 身體跟翅膀真正的位置反方向起伏（翅膀有慣性，跟著骨頭走才會對上），頭盡量不動
    var hb = N.first ? 0 : SG.clamp((N.wL[0] + N.wR[0]) * 0.5 - 0.18, -0.8, 0.8) / A, v = N.first ? 0 : SG.clamp(-(N.wL[1] + N.wR[1]) * 0.05, -1, 1);
    p.hy = -0.13 * K * hb; p.hp = -0.05 * K * v; p.cp = 0.05 * K * v; p.hw = -0.10 * bk; p.cw = -0.08 * bk;
    p.n1 = 0.34 - 0.06 * hb * K; p.n2 = 0.22; p.n3 = -0.06 + 0.05 * hb * K; p.hdp = 0.10; p.lk = 0.9; tuck(p, 1, 0.05 * v, N.t);
    p.tp = 1.05 + 0.14 * v; p.tw = -0.25 * bk;
  } };
  function tuck(p, k, v, T) {                                 // 飛行時的腳：前爪收在胸下，後腿往後伸
    p.fa = p.ha = k; p.y0 = (0.66 + v) * k; p.y1 = (0.60 - v) * k; p.z0 = -0.16 * k; p.z1 = -0.24 * k; p.t0 = p.t1 = 1.15 * k; p.c0 = p.c1 = 0.80 * k; if (T !== undefined) { var a = wob(T * 1.25), b = wob(T * 1.05 + 2.4); p.y0 += 0.035 * a * k; p.y1 += 0.035 * b * k; p.z0 += (0.05 * wob(T * 0.9 + 1) + 0.03) * k; p.z1 += 0.05 * wob(T * 0.8 + 4) * k; p.t0 += (0.16 * b - 0.08) * k; p.t1 += 0.16 * a * k; p.c0 += (0.20 * wob(T * 1.6) - 0.22) * k; p.c1 += (0.20 * wob(T * 1.45 + 3) - 0.12) * k; }
    p.y2 = (0.46 + v) * k; p.y3 = (0.38 - v) * k; p.z2 = -0.78 * k; p.z3 = -0.66 * k; p.t2 = p.t3 = 1.25 * k; p.c2 = p.c3 = 0.35 * k;
  }
  C.glide = { dur: 3, loop: true, at: {}, fn: function (p, t, d, N) {
    var T = N.t, bk = d.bank || 0, a = wob(T * 1.1);
    p.uL = 0.16 + 0.03 * a + 0.12 * bk; p.uR = 0.16 + 0.03 * wob(T * 1.1 + 2) - 0.12 * bk; p.nL = p.nR = 0.35; p.fL = p.fR = 0.02 + 0.03 * a; p.eL = p.eR = -0.05; p.wL = 0.07 + 0.012 * Math.sin(T * 17); p.wR = 0.07 + 0.012 * Math.sin(T * 15.5 + 1); p.cL = 0.14 + 0.03 * Math.sin(T * 23); p.cR = 0.14 + 0.03 * Math.sin(T * 21 + 2); p.tL = 0.02 - 0.12 * bk; p.tR = 0.02 + 0.12 * bk;
    p.n1 = 0.36; p.n2 = 0.22; p.n3 = -0.04; p.hdp = 0.08; p.hw = -0.08 * bk; p.hy = 0.02 * a; tuck(p, 1, 0.02 * a, T); p.tp = 1.05; p.tw = -0.25 * bk + 0.06 * a;
  } };
  /* 俯衝：翅膀往後收成箭頭，前爪往前伸、張開 */
  C.dive = { dur: 1, loop: true, at: {}, fn: function (p, t, d, N) {
    var T = N.t, r = sm(0.05, 0.45, t), q = Math.sin(T * 19);
    wings(p, 0.34 + 0.02 * q, 0.02, -0.10, 0.52, -0.3); p.uR += 0.02 * Math.sin(T * 17 + 1); p.eL = p.eR = -0.10; p.wL = p.wR = -0.20; p.cL = 0.05 + 0.03 * q; p.cR = 0.05 - 0.03 * q;
    p.n1 = 0.30; p.n2 = 0.16; p.n3 = 0.02; p.hdp = 0.02; p.jaw = 0.35 * r; p.ruff = 0.2; p.lk = 1;
    tuck(p, 1, 0); var r1 = sm(0.12, 0.60, t), s0 = Math.sin(T * 4.7), s1 = Math.sin(T * 4.4 + 2.5); p.y0 = lerp(0.5, 0.60 + 0.06 * Math.cos(T * 4.7), r1); p.y1 = lerp(0.5, 0.48 + 0.06 * Math.cos(T * 4.4 + 2.5), r); p.z0 = lerp(-0.05, 0.36 + 0.11 * s0, r1); p.z1 = lerp(-0.1, 0.56 + 0.11 * s1, r); p.x0 = -0.05 * r1; p.x1 = 0.05 * r; p.t0 = lerp(0.8, -0.10 - 0.25 * s0, r1); p.t1 = lerp(0.8, -0.30 - 0.25 * s1, r); p.c0 = lerp(0.5, 0.12 - 0.22 * s0, r1); p.c1 = lerp(0.5, 0.05 - 0.22 * s1, r); p.spl = r;
    p.hp = -0.05; p.tp = 1.25;
  } };
  /* 撲擊：俯衝的最後一刻：身體往後仰、兩翼往上張滿煞住、兩隻爪子伸到你面前抓 */
  C.strike = { dur: 0.6, at: { grab: 0.20 }, fn: function (p, t, d, N) {
    var a = eout(0, 0.20, t), g = env(0.12, 0.22, 0.30, 0.50, t), q = Math.sin(N.t * 23) * 0.02, b = eout(0.22, 0.42, t);
    wings(p, 0.30 + 0.56 * a - 0.34 * b, 0.10 - 0.22 * a - 0.20 * b, -0.10 - 0.72 * a, 0.45 * (1 - a), 0.45 * a); p.uL += q; p.uR -= q; p.eL = p.eR = 0.14 * a; p.wL = p.wR = 0.16 * a - 0.10 * b; p.cL = p.cR = 0.06 + 0.24 * a;
    p.hp = -0.20 * a; p.cp = -0.02 * a; p.n1 = 0.34 + 0.34 * a; p.n2 = 0.20 + 0.20 * a; p.n3 = 0.04; p.hdp = 0.10; p.jaw = 0.35 + 0.50 * a; p.ruff = 0.2 + 0.6 * a; p.lk = 1;
    tuck(p, 1, 0); var a1 = eout(0, 0.17, t), a0 = eout(0.05, 0.23, t), g1 = env(0.13, 0.20, 0.27, 0.44, t), g0 = env(0.18, 0.26, 0.33, 0.52, t), pl1 = sm(0.22, 0.44, t), pl0 = sm(0.29, 0.52, t), hk = sm(0.14, 0.24, t), k1 = Math.sin(N.t * 9.5) * hk, k0 = Math.sin(N.t * 9.0 + 2.3) * hk;
    p.y0 = 0.60 + 0.16 * a0 - 0.14 * pl0 + 0.07 * Math.cos(N.t * 9.0 + 2.3) * hk; p.y1 = 0.48 + 0.14 * a1 - 0.08 * pl1 + 0.07 * Math.cos(N.t * 9.5) * hk; p.z0 = 0.36 + 0.52 * a0 - 0.34 * pl0 + 0.12 * k0; p.z1 = 0.56 + 0.44 * a1 - 0.34 * pl1 + 0.12 * k1; p.x0 = -0.05 - 0.10 * a0 + 0.24 * g0; p.x1 = 0.05 + 0.10 * a1 - 0.24 * g1;
    p.t0 = -0.10 - 0.65 * a0 + 0.70 * g0 + 0.30 * pl0 - 0.25 * k0; p.t1 = -0.30 - 0.55 * a1 + 0.70 * g1 + 0.35 * pl1 - 0.25 * k1; p.c0 = 0.10 - 0.36 * a0 + 0.95 * g0 + 0.32 * pl0 - 0.28 * k0; p.c1 = 0.05 - 0.32 * a1 + 0.95 * g1 + 0.32 * pl1 - 0.28 * k1; p.spl = 1 - 0.6 * Math.max(g0, g1) * (1 - 0.5 * hk); p.cw = 0.10 * (a1 - a0) - 0.05 * (k1 - k0); p.cr = 0.05 * (k1 - k0);
    p.y2 = 0.30; p.y3 = 0.22; p.z2 = -0.30 + 0.35 * a; p.z3 = -0.20 + 0.35 * a; p.t2 = p.t3 = 0.7; p.tp = 0.9;
  } };
  /* 啄：脖子一縮 → 整個身體往前一衝、喙張開咬過來、「喀」地合上（at.strike）→ 立刻縮回去，翅膀往後甩保持平衡 */
  C.peck = { dur: 0.74, at: { strike: 0.26 }, wb: function (t) { return 1 - 0.65 * env(0.10, 0.22, 0.34, 0.66, t); }, mn: function (t) { return 1 - env(0, 0.12, 0.36, 0.70, t); }, fn: function (p, t, d, N) {
    var a = env(0, 0.10, 0.12, 0.22, t), b = eout(0.13, 0.26, t) * (1 - sm(0.34, 0.68, t)), s = N.side, st = env(0.12, 0.22, 0.24, 0.32, t);
    p.hz = -0.16 * a + 0.34 * b; p.hy = -0.10 * a - 0.06 * b; p.hp = -0.06 * a + 0.06 * b; p.cp = -0.04 * a + 0.07 * b; p.cw = -0.06 * s * b; p.sh = b;
    p.n1 = 0.30 * a + 0.66 * b; p.n2 = -0.10 * a + 0.34 * b; p.n3 = -0.50 * a - 0.12 * b + 0.06; p.nw = 0.10 * s * b; p.hdp = 0.10 * a - 0.04 * b; p.hdr = 0.30 * s * b - 0.12 * s * a; p.jaw = 0.75 * env(0.08, 0.18, 0.225, 0.262, t) + 0.10 * sm(0.4, 0.6, t); p.ruff = 0.4 * a + 0.7 * b; p.lk = 1 - 0.25 * b;
    wings(p, 0.10 * a + 0.26 * b, 0.10 * a + 0.34 * b, 0.30 * b, 0.20 - 0.12 * b, 0.2 * b); p.uL += 0.10 * s * b; p.uR -= 0.10 * s * b; p.eL = p.eR = 0.16 * b; p.wL = p.wR = 0.20 * b; p.cL = p.cR = 0.05;
    p.z0 = 0.26 * b; p.y0 = 0.15 * st; p.t0 = 0.6 * env(0.10, 0.18, 0.20, 0.28, t); p.z1 = 0.10 * b; p.c0 = 0.45 * st + 0.35 * b; p.c1 = 0.35 * b + 0.15 * a; p.hx = 0.04 * st; p.cr = 0.03 * st - 0.02 * b; p.spl = 0.4 * b; p.tp = 0.20 * b; p.tw = 0.25 * s * a;
  } };
  /* 爪掃：重心往後、半人立，一隻前爪高舉到外側 → 橫著掃過你面前（at.strike）→ 落地。d.hand = 哪一隻（-1 左、1 右）；翅膀一邊高一邊低，跟著轉身 */
  C.claw = { dur: 0.98, at: { strike: 0.40, land: 0.66 }, wb: function (t) { return 1 - env(0.04, 0.26, 0.56, 0.94, t); }, mn: function (t) { return 1 - env(0, 0.20, 0.62, 0.96, t); }, fn: function (p, t, d, N) {
    var s = d.hand || 1, i = s > 0 ? 1 : 0, o = 1 - i, a = env(0, 0.22, 0.28, 0.42, t), b = eout(0.29, 0.44, t) * (1 - sm(0.56, 0.92, t)), on = env(0, 0.20, 0.50, 0.68, t), l = env(0.60, 0.68, 0.72, 0.95, t), sw = sm(0.28, 0.45, t);
    p.hy = -0.10 * a - 0.05 * b - 0.12 * l; p.hz = -0.16 * a + 0.22 * b; p.hp = -0.34 * on + 0.08 * l; p.cp = -0.06 * a + 0.06 * b; p.hr = 0.08 * s * a - 0.05 * s * b; p.cw = 0.24 * s * a * -1 + 0.30 * s * b; p.hw = -0.08 * s * a + 0.12 * s * b;
    p.n1 = 0.16 * a + 0.36 * b; p.n2 = 0.16 * a + 0.24 * b; p.n3 = 0.10; p.hdp = 0.04; p.hdr = -0.16 * s * a + 0.20 * s * b; p.jaw = 0.25 * a + 0.75 * b; p.ruff = 0.5 * a + 0.8 * b; p.lk = 1 - 0.2 * b;
    p['g' + i] = on > 0.02 ? 0 : 1; var pl = env(0.43, 0.56, 0.58, 0.84, t), cl = env(0.40, 0.47, 0.58, 0.72, t), ar = env(0.27, 0.35, 0.36, 0.46, t); p['y' + i] = 1.22 * env(0.02, 0.23, 0.43, 0.67, t) + 0.20 * ar + 0.06 * b; p['z' + i] = 0.26 * a + 0.94 * b - 0.52 * pl; p['x' + i] = s * (0.40 * a * (1 - sw) + 0.10 * ar - 0.46 * sw * on); p['t' + i] = 1.05 * env(0.04, 0.18, 0.25, 0.36, t) - 0.75 * env(0.30, 0.38, 0.42, 0.50, t) + 0.70 * pl; p['c' + i] = 0.55 * env(0.04, 0.16, 0.24, 0.33, t) - 0.28 * env(0.27, 0.34, 0.39, 0.44, t) + 0.90 * cl; p['r' + i] = s * (-0.35 * a + 0.45 * b * (1 - pl)); p.spl = on * (1 - 0.6 * cl);
    p.hx = -s * 0.085 * on + s * 0.05 * l; p['z' + o] = -0.06 * on; p['c' + o] = 0.42 * on; p.z2 = 0.10 * on; p.z3 = 0.10 * on;
    wings(p, 0.10 + 0.62 * a + 0.34 * b, 0.10 * a - 0.10 * b, -0.40 * a - 0.62 * b, 0.55 * (1 - on), 0.35 * on); p.uL += (s > 0 ? 0.22 : -0.26) * b + 0.10 * s * a; p.uR += (s > 0 ? -0.26 : 0.22) * b - 0.10 * s * a; p.eL = p.eR = 0.10 * on; p.wL = p.wR = 0.12 * a - 0.10 * b; p.cL = p.cR = 0.05 + 0.14 * on;
    p.tp = 0.2 * on; p.tw = 0.4 * s * b;
  } };
  /* 蹬地起飛：蹲、翅膀高舉 → 後腿蹬直、翅膀拍下 → 腳收起 */
  C.leap = { dur: 0.8, at: { off: 0.46 }, wb: function (t) { return 1 - sm(0, 0.25, t); }, mn: function (t) { return 1 - sm(0, 0.30, t); }, fn: function (p, t, d, N) {
    var a = sm(0, 0.30, t) * (1 - sm(0.33, 0.48, t)), b = eout(0.34, 0.50, t), c = sm(0.50, 0.78, t), w = eout(0.38, 0.62, t);
    p.hy = -0.33 * a + 0.12 * b * (1 - c); p.hz = -0.10 * a + 0.05 * b * (1 - c); p.hp = 0.03 * a - 0.30 * b * (1 - c); p.cp = 0.05 * a - 0.08 * b * (1 - c);
    p.n1 = 0.20 * a + 0.16 * b + 0.14 * c; p.n2 = 0.12 * a + 0.12 * b + 0.10 * c; p.n3 = 0.05; p.hdp = 0.02;
    wings(p, 0.10 + 0.95 * sm(0.02, 0.32, t) - 1.35 * w + 1.05 * sm(0.58, 0.80, t), 0.10 * a - 0.28 * b * (1 - c), 0.05 - 0.22 * a + 0.25 * env(0.36, 0.44, 0.52, 0.66, t), 0.70 * (1 - sm(0.02, 0.26, t)) + 0.25 * env(0.55, 0.66, 0.70, 0.80, t), 0.35 * b * (1 - c)); p.eL = p.eR = 0.12 * a - 0.10 * b * (1 - c); p.wL = p.wR = 0.12 * a - 0.12 * c; p.cL = p.cR = 0.05 + 0.18 * b * (1 - c);
    var f = sm(0.38, 0.64, t), h = sm(0.45, 0.64, t); tuck(p, 1, 0); p.fa = f; p.ha = h; var f1 = sm(0.43, 0.76, t); p.y0 *= f; p.y1 *= f1; p.z0 *= f; p.z1 *= f1; p.t0 = 0.55 * env(0.36, 0.46, 0.50, 0.60, t) + 0.95 * f; p.t1 = 0.55 * env(0.40, 0.50, 0.56, 0.66, t) + 0.95 * f1; p.c0 = 0.50 * f; p.c1 = 0.60 * f1;
    var ex = env(0.42, 0.54, 0.58, 0.80, t); p.y2 = p.y2 * h * (1 - ex); p.y3 = p.y3 * h * (1 - ex); p.z2 *= h; p.z3 *= h; p.t2 = p.t3 = 0.75 * sm(0.36, 0.46, t) + 0.3 * h; p.c2 = p.c3 = 0.3 * h * (1 - ex);
    p.tp = 0.2 * a + 0.9 * c; p.ruff = 0.3 * a;
  } };
  /* 落地：身體往後仰、翅膀張到最大煞車、四隻腳往下伸 → 著地（at.touch）、整個沉下去 → 站起來收翅 */
  C.land = { dur: 1.0, at: { touch: 0.30 }, wb: function (t) { return sm(0.55, 0.98, t); }, mn: function (t) { return sm(0.45, 0.98, t); }, fn: function (p, t, d, N) {
    var a = sm(0, 0.16, t) * (1 - sm(0.24, 0.40, t)), g = sm(0.24, 0.33, t), b = eout(0.28, 0.44, t) * (1 - sm(0.50, 0.95, t));
    p.hy = 0.04 * a - 0.32 * b; p.hz = -0.06 * a + 0.05 * b; p.hp = -0.34 * a + 0.05 * b; p.cp = -0.10 * a + 0.10 * b; p.sp = 0.05 * b;
    p.n1 = 0.10 * a + 0.30 * b; p.n2 = 0.16 * a + 0.14 * b; p.n3 = 0.20 * a - 0.04 * b + 0.04; p.hdp = 0.10 * b; p.jaw = 0.25 * a + 0.15 * b; p.ruff = 0.5 * a + 0.2 * b;
    var w = 1 - sm(0.42, 0.92, t); wings(p, 0.06 + 0.66 * a + 0.26 * b * w + 0.10 * env(0.5, 0.6, 0.7, 0.95, t), -0.22 * a, 0.03 - 0.52 * a - 0.08 * b, 0.72 * (1 - w), 0.45 * w); p.eL = p.eR = 0.10 * a - 0.12 * b * w; p.wL = p.wR = 0.12 * a - 0.10 * b * w; p.cL = p.cR = 0.03 + 0.26 * a;
    p.fa = p.ha = 1 - g; var g9 = sm(0.27, 0.42, t), r1 = sm(0.02, 0.20, t), r0 = sm(0.08, 0.27, t); p.y0 = lerp(0.50, 0.26, r0) * (1 - g9); p.y1 = lerp(0.42, 0.08, r1) * (1 - g); p.z0 = lerp(0.02, 0.24, r0) * (1 - g9) + 0.10 * b * g9; p.z1 = lerp(0.06, 0.36, r1) * (1 - g); p.t0 = lerp(0.75, -0.30, r0) * (1 - g9); p.t1 = lerp(0.65, -0.35, r1) * (1 - g); p.c0 = lerp(0.45, -0.18, r0) * (1 - g9) + 0.38 * b; p.c1 = lerp(0.35, -0.20, r1) * (1 - g) + 0.32 * b; p.cr = 0.05 * env(0.24, 0.31, 0.34, 0.46, t); p.hx = 0.03 * env(0.24, 0.31, 0.34, 0.5, t); p.spl = 0.8 * (1 - g) + 0.4 * b; p.y2 = 0.05 * (1 - g); p.y3 = 0.10 * (1 - g); p.z2 = 0.22 * (1 - g); p.z3 = 0.12 * (1 - g); p.t2 = p.t3 = -0.10 * (1 - g);
    p.x0 = -0.07 * b; p.x1 = 0.07 * b; p.tp = 0.6 * a - 0.2 * b; p.lk = 0.8;
  } };
  /* 被擊中：頭跟胸口猛地往後彈、翅膀炸開、羽毛豎起，前腳撐住；在空中被打中，腳自然懸著 */
  C.hit = { dur: 0.7, at: { peak: 0.09 }, wb: function (t) { return 1 - env(0, 0.07, 0.25, 0.68, t); }, mn: function (t) { return 1 - env(0, 0.06, 0.25, 0.69, t); }, fn: function (p, t, d, N) {
    var K = d.k === undefined ? 1 : clampK(d.k), a = eout(0, 0.09, t) * (1 - sm(0.16, 0.62, t)) * K, b = env(0.14, 0.32, 0.40, 0.70, t) * K, s = N.side;
    p.hz = -0.20 * a + 0.03 * b; p.hy = -0.05 * a - 0.10 * b; p.hp = -0.13 * a + 0.05 * b; p.cp = -0.17 * a + 0.08 * b; p.cw = 0.16 * s * a; p.hr = 0.07 * s * a - 0.03 * s * b; p.cr = 0.06 * s * a;
    p.n1 = -0.42 * a + 0.24 * b; p.n2 = -0.36 * a + 0.16 * b; p.n3 = -0.10 * a + 0.05; p.nw = 0.22 * s * a; p.hdp = -0.62 * a + 0.28 * b; p.hdw = 0.40 * s * a - 0.12 * s * b; p.hdr = 0.35 * s * a - 0.12 * s * b; p.jaw = 0.62 * a + 0.12 * b; p.ruff = a; p.lk = 1 - 0.9 * c01(a + 0.4 * b);
    wings(p, 0.08 + 0.62 * a + 0.05 * b, 0.05 - 0.20 * a, -0.15 * a, 0.70 - 0.62 * a - 0.12 * b, 0.4 * a); p.uL += 0.16 * s * a; p.uR -= 0.16 * s * a; p.eL = p.eR = -0.10 * a; p.wL = p.wR = -0.14 * a; p.cL = p.cR = 0.03 - 0.12 * a; p.fL += 0.10 * s * b; p.fR -= 0.10 * s * b;
    var fi2 = s > 0 ? 1 : 0, lf = env(0.03, 0.12, 0.17, 0.34, t) * K * (1 - N.air), l3 = env(0.40, 0.48, 0.50, 0.62, t) * K * (1 - N.air); p.c0 = p.c1 = 0.35 * a; p['y' + fi2] = 0.28 * lf; p['z' + fi2] = 0.08 * lf - 0.10 * env(0.18, 0.32, 0.42, 0.62, t) * K; p['t' + fi2] = 0.7 * lf; p['c' + fi2] += 0.5 * lf; p['y' + (1 - fi2)] = 0.09 * l3; p['t' + (1 - fi2)] = 0.35 * l3; p.spl = 0.5 * a; p.tp = 0.22 * a;
    if (N.air > 0.01) { tuck(p, N.air, 0.1 * a); p.y0 -= 0.16 * N.air; p.z0 += 0.26 * N.air; p.z1 += 0.10 * N.air; p.z2 += 0.45 * N.air; p.z3 += 0.25 * N.air; p.t2 = p.t3 = 0.4 * N.air; }
  } };
  /* 踉蹌：重心一左一右、腳交替往後撐（腳跟著身體真正的位移走），翅膀亂張保持平衡，最後甩頭站穩 */
  C.stagger = { dur: 1.5, at: { steps: [0.20, 0.46, 0.74, 1.02] }, wb: function (t) { return sm(0.7, 1.45, t); }, mn: function (t) { return sm(1.05, 1.48, t); }, fn: function (p, t, d, N) {
    var K = d.k === undefined ? 1 : clampK(d.k), e = (1 - sm(0.75, 1.4, t)) * K, s = N.side, w = Math.sin(t * 6.4 + 0.2) * e, w2 = Math.sin(t * 6.4 - 0.7) * e, on = sm(0, 0.12, t), sh = env(0.88, 1.0, 1.22, 1.46, t);
    p.hx = 0.10 * s * w; p.hr = -0.11 * s * w * on; p.cr = -0.06 * s * w2; p.hw = 0.09 * s * w2; p.cw = -0.12 * s * w; p.hz = -0.14 * e * on; p.hy = -0.13 * e * on - 0.05 * Math.abs(w); p.hp = (-0.05 + 0.05 * Math.sin(t * 9)) * e; p.cp = 0.06 * e;
    p.n1 = 0.16 * e + 0.10 * w2 * s + 0.08 * sh; p.n2 = 0.14 * e + 0.08 * sh; p.n3 = 0.05; p.nw = 0.18 * s * w2; p.nr = -0.16 * s * w; p.hdp = 0.24 * e + 0.18 * sh; p.hdw = 0.16 * s * w2 + 0.34 * sh * Math.sin(t * 24); p.hdr = -0.20 * s * w + 0.30 * sh * Math.sin(t * 24 - 0.8); p.jaw = 0.22 * e + 0.05; p.ruff = 0.35 * e + 0.5 * sh; p.lk = 1 - 0.8 * c01(Math.max(e, sh));
    p.uL = 0.16 + 0.30 * e + 0.32 * s * w; p.uR = 0.16 + 0.30 * e - 0.32 * s * w; p.fL = 0.72 - 0.42 * e - 0.16 * s * w2; p.fR = 0.72 - 0.42 * e + 0.16 * s * w2; p.sL = p.sR = 0.10 * e; p.tL = -0.20 * s * w; p.tR = 0.20 * s * w; p.eL = -0.08 * e; p.eR = -0.08 * e;
    [[3, 0.20], [0, 0.46], [2, 0.74], [1, 1.02]].forEach(function (q) { var i = s > 0 ? q[0] : q[0] ^ 1, u = env(q[1] - 0.20, q[1] - 0.09, q[1] - 0.09, q[1], t); p['y' + i] = (i < 2 ? 0.22 : 0.15) * u; p['t' + i] = (i < 2 ? 0.75 : 0.35) * u; p['c' + i] = (i < 2 ? 0.55 : 0.4) * u; });
    p.x0 = -0.08 * e; p.x1 = 0.08 * e; p.x2 = -0.05 * e; p.x3 = 0.05 * e; p.tw = 0.45 * s * w; p.tp = 0.2 * e; p.spl = 0.3 * e;
  } };
  /* 緊急煞住：臀部坐下去、前腳往前撐著滑、身體側過來、翅膀張開煞車 */
  C.skid = { dur: 1.1, at: { stop: 0.72 }, wb: function (t) { return sm(0.70, 1.08, t); }, mn: function (t) { return sm(0.68, 1.08, t); }, fn: function (p, t, d, N) {
    var a = eout(0, 0.20, t) * (1 - sm(0.70, 1.08, t)), b = env(0.60, 0.76, 0.80, 1.1, t), s = N.side, q = a * Math.sin(N.t * 38) * 0.008;
    p.hy = -0.32 * a - 0.05 * b + q; p.hz = -0.24 * a + 0.05 * b; p.hp = -0.13 * a + 0.04 * b; p.cp = -0.02 * a; p.hr = 0.15 * s * a; p.cr = -0.05 * s * a; p.hw = 0.16 * s * a; p.cw = -0.18 * s * a;
    p.n1 = -0.10 * a + 0.16 * b; p.n2 = 0.05 * a + 0.08 * b; p.n3 = 0.15 * a; p.hdp = -0.06 * a + 0.06 * b; p.jaw = 0.45 * a; p.ruff = 0.8 * a;
    wings(p, 0.10 + 0.46 * a, -0.16 * a, 0.03 - 0.45 * a, 0.72 - 0.66 * a, 0.35 * a); p.uL += 0.18 * s * a; p.uR -= 0.18 * s * a; p.cL = p.cR = 0.03 + 0.20 * a; p.eL = p.eR = 0.08 * a;
    p.z0 = (0.46 + 0.10 * s) * a; p.z1 = (0.46 - 0.10 * s) * a; p.x0 = -0.10 * a; p.x1 = 0.10 * a; p.z2 = (0.34 + 0.06 * s) * a; p.z3 = (0.34 - 0.06 * s) * a; p.t0 = p.t1 = -0.14 * a; p.c0 = p.c1 = 0.30 * a; p.spl = 0.6 * a; p.t2 = p.t3 = 0.10 * a;
    p.g0 = p.g1 = p.g2 = p.g3 = t < 0.74 ? 0 : 1; p.y0 = 0.03 * env(0.72, 0.80, 0.82, 0.92, t); p.y1 = 0.03 * env(0.84, 0.92, 0.94, 1.04, t); p.y2 = 0.05 * env(0.78, 0.86, 0.88, 0.98, t); p.y3 = 0.05 * env(0.90, 0.98, 1.0, 1.09, t); p.tp = 0.4 * a; p.tw = -0.4 * s * a;
  } };
  /* 鞠躬：左前腳往前伸直，右前腳屈下、前臂貼地；胸口沉、頸子一節一節彎下、額頭朝向你；翅膀先微張再攏到背上。停住，再倒著起身 */
  C.bow = { dur: 3.2, at: { down: 1.05, hold: 1.25, up: 2.25 }, wb: function (t) { return 1 - env(0.30, 1.05, 2.45, 3.15, t); }, fn: function (p, t, d, N) {
    var dn = sm(0.18, 1.05, t), up = sm(2.25, 2.95, t), a = dn * (1 - up), n1 = sm(0.12, 0.85, t) * (1 - sm(2.45, 3.05, t)), n2 = sm(0.30, 1.05, t) * (1 - sm(2.35, 3.0, t)), n3 = sm(0.48, 1.25, t) * (1 - sm(2.25, 2.9, t)), h = env(1.1, 1.4, 2.0, 2.3, t), br = Math.sin(N.t * 1.5) * h;
    p.hz = -0.30 * a; p.hy = -0.13 * a + 0.006 * br; p.hp = 0.40 * a + 0.004 * br; p.sp = -0.03 * a; p.cp = 0.05 * a; p.hr = -0.05 * a; p.cr = 0.02 * a; p.hw = -0.04 * a;
    p.n1 = -0.08 * env(0, 0.14, 0.16, 0.4, t) + 0.36 * n1; p.n2 = 0.30 * n2; p.n3 = 0.05 + 0.30 * n3; p.hdp = 0.95 * n3 + 0.15 * n1; p.hdw = 0.05 * n2; p.lk = 1 - sm(0.2, 0.7, t) * (1 - sm(2.6, 3.0, t)); p.ruff = -0.30 * a;
    // 左前：往前伸；右前：往前一小步、放低
    p.z0 = 0.62 * sm(0.08, 0.50, t) * (1 - sm(2.70, 3.10, t)); p.y0 = 0.10 * env(0.08, 0.24, 0.30, 0.50, t) + 0.09 * env(2.70, 2.86, 2.92, 3.10, t); p.x0 = -0.03 * a; p.c0 = 0.3 * env(0.08, 0.2, 0.3, 0.45, t); p.t0 = 0.25 * env(0.08, 0.2, 0.25, 0.45, t) - 0.05 * a;
    p.z1 = 0.12 * sm(0.38, 0.62, t) * (1 - sm(2.42, 2.72, t)); p.y1 = 0.05 * env(0.38, 0.48, 0.52, 0.62, t) + 0.05 * env(2.42, 2.54, 2.58, 2.72, t); p.c1 = 0.10 * a; p.t1 = 0.12 * a;
    var fl = env(0.05, 0.40, 0.55, 1.10, t), cl = sm(0.55, 1.15, t) * (1 - sm(2.4, 3.0, t)), fu = env(2.45, 2.75, 2.8, 3.15, t);
    wings(p, 0.08 + 0.24 * fl + 0.16 * cl + 0.10 * fu, 0.04 * cl, 0.02 - 0.17 * cl, 0.74 - 0.34 * fl + 0.24 * cl - 0.12 * fu); p.uR -= 0.03 * fl; p.fR += 0.05 * fl; p.eL = p.eR = 0.06 * fl;
    p.tp = 0.05 + 0.18 * a; p.tw = 0.10 * Math.sin(t * 2.1);
  } };
  /* 起飛：回頭看你一眼 → 蹲、翅膀舉高 → 蹬地 → 第一下大拍翅 */
  C.takeoff = { dur: 1.2, at: { off: 0.80, beat: 0.86 }, wb: function (t) { return 1 - sm(0.22, 0.52, t); }, fn: function (p, t, d, N) {
    var g = env(0, 0.20, 0.30, 0.46, t), a = sm(0.30, 0.62, t) * (1 - sm(0.66, 0.82, t)), b = eout(0.68, 0.86, t), c = sm(0.90, 1.18, t), w = eout(0.74, 1.00, t);
    p.hy = -0.36 * a + 0.12 * b * (1 - c); p.hz = -0.12 * a + 0.05 * b * (1 - c); p.hp = 0.03 * a - 0.34 * b * (1 - c); p.cp = 0.05 * a - 0.08 * b * (1 - c); p.cw = 0.05 * g;
    p.n1 = -0.08 * g + 0.24 * a + 0.20 * b + 0.12 * c; p.n2 = 0.12 * a + 0.12 * b + 0.10 * c; p.n3 = 0.05; p.nw = 0.20 * g; p.hdw = 0.30 * g; p.hdr = 0.12 * g; p.hdp = 0.06 * g; p.ruff = 0.4 * a; p.lk = 1;
    wings(p, 0.08 + 1.05 * sm(0.28, 0.64, t) - 1.50 * w + 1.02 * sm(0.96, 1.20, t), 0.12 * a - 0.30 * b * (1 - c), 0.05 - 0.22 * a + 0.28 * env(0.72, 0.80, 0.90, 1.05, t), 0.72 * (1 - sm(0.24, 0.56, t)) + 0.25 * env(0.94, 1.06, 1.10, 1.20, t), 0.4 * b * (1 - c)); p.eL = p.eR = 0.14 * a - 0.12 * b * (1 - c); p.wL = p.wR = 0.12 * a - 0.12 * c; p.cL = p.cR = 0.05 + 0.24 * b * (1 - c);
    var f = sm(0.72, 0.98, t), h = sm(0.79, 0.96, t), ex = env(0.76, 0.88, 0.92, 1.16, t); tuck(p, 1, 0); p.fa = f; p.ha = h; var f1 = sm(0.77, 1.10, t); p.y0 *= f; p.y1 *= f1; p.z0 *= f; p.z1 *= f1; p.t0 = 0.55 * env(0.70, 0.80, 0.84, 0.94, t) + 0.95 * f; p.t1 = 0.55 * env(0.74, 0.84, 0.90, 1.0, t) + 0.95 * f1; p.c0 = 0.50 * f; p.c1 = 0.60 * f1; p.y2 *= h * (1 - ex); p.y3 *= h * (1 - ex); p.z2 *= h; p.z3 *= h; p.t2 = p.t3 = 0.75 * sm(0.70, 0.80, t) + 0.3 * h; p.c2 = p.c3 = 0.3 * h * (1 - ex);
    p.tp = 0.2 * a + 0.9 * c;
  } };
  /* 死亡（一般玩法）：身體一震 → 前腿軟掉、胸口往下沉 → 往一側倒、翅膀攤開 → 脖子最後落地 */
  C.die = { dur: 3.3, at: { knee: 0.75, fall: 1.42, neck: 1.72 }, fn: function (p, t, d, N) {
    var s = N.side, j = env(0, 0.08, 0.12, 0.4, t), k = ein(0.22, 0.85, t), f = ein(0.62, 1.42, t), b = env(1.42, 1.50, 1.52, 1.75, t), nk = ein(0.95, 1.72, t), r = sm(0.6, 1.3, t);
    p.hz = -0.10 * j - 0.05 * k; p.hy = -0.16 * k - 0.90 * f + 0.05 * b; p.hp = -0.10 * j + 0.30 * k * (1 - f); p.hx = -0.45 * s * f; p.hr = s * (0.10 * k + 1.26 * f - 0.05 * b); p.cr = 0.08 * s * f; p.cp = 0.08 * k * (1 - f); p.cw = -0.10 * s * k;
    p.n1 = -0.30 * j + 0.42 * k - 0.10 * f; p.n2 = -0.24 * j + 0.30 * k - 0.05 * f; p.n3 = 0.2 * k; p.nr = s * (-0.45 * k * (1 - nk) + 0.30 * nk); p.nw = 0.25 * s * k * (1 - f); p.hdp = -0.5 * j + 0.45 * k; p.hdr = s * 0.2 * k; p.jaw = 0.5 * j + 0.10 + 0.22 * nk; p.ruff = j; p.lk = 0;
    p.fa = p.ha = r; p.z0 = 0.30 * r; p.z1 = 0.10 * r; p.y0 = 0.30 * r; p.y1 = 0.45 * r; p.z2 = -0.05 * r; p.z3 = 0.25 * r; p.y2 = 0.22 * r; p.y3 = 0.36 * r; p.t0 = p.t1 = 0.7 * r; p.c0 = p.c1 = 0.5 * r; p.t2 = p.t3 = 0.5 * r;
    var o = sm(0.25, 0.9, t); wings(p, 0.05 + 0.45 * j + 0.10 * o, 0.05, 0, 0.72 - 0.5 * j - 0.30 * o, 0.1); var lo = s > 0 ? 'L' : 'R', hi = s > 0 ? 'R' : 'L';                          // 壓在下面的翅膀收著，上面那隻攤開、垂到地上
    p['f' + lo] = lerp(p['f' + lo], 0.95, f); p['u' + lo] = lerp(p['u' + lo], 0.35, f); var wf = ein(0.85, 1.72, t), wb2 = env(1.72, 1.80, 1.82, 2.1, t); p['f' + hi] = lerp(p['f' + hi], 0.34, f); p['u' + hi] = lerp(p['u' + hi], 1.42 - 0.07 * wb2, wf); p['e' + hi] = 0.30 * wf; p['w' + hi] = 0.26 * wf; p['c' + hi] = -0.10 * wf;
    p.tp = 0.2 * f;
  } };

  /* ==================================================================== 把姿勢套到骨架上 */
  var V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  var QA = new V3(), J0 = new V3(), J1 = new V3(), J2 = new V3(), J3 = new V3(), DD = new V3(), NV = new V3(), HV = new V3(), PV = new V3(), FX = new V3(), FY = new V3(), FZ = new V3(), TP = new V3(), AP = new V3(), AV = new V3();
  var QU = new Q4(), QL = new Q4(), QC = new Q4(), QF = new Q4(), QG = new Q4(), QI = new Q4(), QT = new Q4(), QID = new Q4(), MT = new THREE.Matrix4(), EU = new THREE.Euler(0, 0, 0, 'YXZ');
  var S = { hipsP: new V3(), hipsQ: new Q4(), spineP: new V3(), spineQ: new Q4(), chestP: new V3(), chestQ: new Q4() };
  function fk(pp, pq, b, op, oq) { op.copy(b.position).applyQuaternion(pq).add(pp); oq.copy(pq).multiply(b.quaternion); }
  function basis(n, a, b, out) { FY.subVectors(b, a).normalize(); FX.copy(n).addScaledVector(FY, -n.dot(FY)).normalize(); FZ.crossVectors(FX, FY); return out.setFromRotationMatrix(MT.makeBasis(FX, FY, FZ)); }       // y = a → b、x = 腿那個平面的法線
  function local(b, parentQ, q) { b.quaternion.copy(QI.copy(parentQ).invert()).multiply(q); }
  function v3(a, s) { return new V3(s * a[0], a[1], a[2]); }

  /* ---------- 腿的靜止資料：0 左前、1 右前、2 左後、3 右後 ---------- */
  var LEG = [0, 1, 2, 3].map(function (i) {
    var s = i & 1 ? 1 : -1, k = s < 0 ? 'L' : 'R', fore = i < 2, J = (fore ? LF : LH).map(function (p) { return v3(p, s); });
    var L = { i: i, s: s, fore: fore, J: J, l: J.slice(1).map(function (p, n) { return p.distanceTo(J[n]); }) }, n, t;
    if (fore) {
      L.b = ['sh' + k, 'el' + k, 'pa' + k]; L.pr = v3(BP.chest, 1); L.home = J[2];
      DD.subVectors(J[2], J[0]).normalize(); L.pole = new V3(s * 0.10, 0.05, -1).normalize();
      NV.crossVectors(L.pole, DD).normalize(); L.r = [basis(NV, J[0], J[1], new Q4()).invert(), basis(NV, J[1], J[2], new Q4()).invert()];
      L.toes = TOES[s].map(function (t) { return { n: t.names, a: t.a, c: Math.cos(t.a), ax: new V3(Math.cos(t.a), 0, -Math.sin(t.a)) }; });
      t = TOES[s][3]; var bak = function (p, r) { return [p[1] - LF[2][1], LF[2][2] - p[2], r]; };
      L.heel = { b0: bak(t.b0, t.R), b1: bak(t.b1, t.R * 0.9), b2: bak(add(t.b2, [0, -0.02, 0]), t.R * 0.6), c2: bak(t.c2, 0.003), base: 0 }; L.heel.base = soleNeed(L.heel, 0, 0, 0);
      t = TOES[s][1]; var rel = function (p, r) { return [p[1] - LF[2][1], p[2] - LF[2][2], r]; };
      L.sole = { b0: rel(t.b0, t.R), b1: rel(t.b1, t.R * 0.9), b2: rel(add(t.b2, [0, -0.02, 0]), t.R * 0.6), c2: rel(t.c2, 0.003), base: 0 }; L.sole.base = soleNeed(L.sole, 0, 0, 0);
    } else {
      L.b = ['hp' + k, 'st' + k, 'hk' + k, 'fl' + k, 'hf' + k]; L.pr = v3(BP.hips, 1); L.home = J[4];
      L.pole = new V3(0.10 * s, 0.12, 1).normalize(); NV.crossVectors(L.pole, DD.subVectors(J[3], J[0]).normalize()).normalize();
      L.r = [0, 1, 2, 3].map(function (n) { return basis(NV, J[n], J[n + 1], new Q4()).invert(); });
      // 膝與飛節是連動的（馬的後腿：一起彎、一起直）：彎多少 → 髖到球節有多遠，先列成一張表，解的時候反查
      var A = DD.subVectors(J[1], J[0]).clone(), B = J[2].clone().sub(J[1]), D = J[3].clone().sub(J[2]); L.a1 = A.angleTo(B); L.a2 = B.angleTo(D); L.tab = [];
      for (n = 0; n <= 60; n++) { t = lerp(-0.86, 1.15, n / 60); L.tab.push(hindLen(L, t, null)); }
    }
    return L;
  });
  /* 後腿的平面折線：q = 比站立多彎多少 → 髖到球節的距離；out = 各關節在「髖→球節」座標裡的 [沿線, 往前] */
  function hindLen(L, q, out) {
    var a = -(L.a1 + q), b = a + (L.a2 + q), x1 = L.l[0], x2 = x1 + L.l[1] * Math.cos(a), y2 = L.l[1] * Math.sin(a), x3 = x2 + L.l[2] * Math.cos(b), y3 = y2 + L.l[2] * Math.sin(b), d = Math.sqrt(x3 * x3 + y3 * y3);
    if (out) { var c = x3 / d, s = y3 / d; out[0] = x1 * c; out[1] = -x1 * s; out[2] = x2 * c + y2 * s; out[3] = -x2 * s + y2 * c; }
    return d;
  }
  function smx(a, b) { var h = Math.max(0.03 - Math.abs(a - b), 0) / 0.03; return Math.max(a, b) + h * h * 0.0075; }
  /* 腳掌往下傾 p、趾根彎 c1、趾節彎 c2 時，腕要比平放時高多少，腳底與爪尖才不會插進地面 */
  function soleNeed(K, p, c1, c2) {
    var s0 = Math.sin(p), k0 = Math.cos(p), s1 = Math.sin(p + c1), k1 = Math.cos(p + c1), s2 = Math.sin(p + c1 + c2), k2 = Math.cos(p + c1 + c2);
    var y0 = K.b0[0] * k0 - K.b0[1] * s0, y1 = y0 + (K.b1[0] - K.b0[0]) * k1 - (K.b1[1] - K.b0[1]) * s1, y2 = y1 + (K.b2[0] - K.b1[0]) * k2 - (K.b2[1] - K.b1[1]) * s2, y3 = y1 + (K.c2[0] - K.b1[0]) * k2 - (K.c2[1] - K.b1[1]) * s2;
    return smx(smx(smx(K.b0[2] - y0, K.b1[2] - y1), K.b2[2] - y2), K.c2[2] - y3) - K.base;
  }
  /* 前腳：T = 腕的位置（模型座標），QG = 腳掌平放時的朝向 */
  function limb(L, F, T, p, N, dt) {
    var i = L.i, s = F.q, A = sm(0.02, 0.20, p['h' + i]), n, k, h, t, vt, x, v, c = p['c' + i]; if (!s) s = F.q = new Float32Array(24);
    F.A = A; TV3[0] = T.x; TV3[1] = T.y; TV3[2] = T.z;
    if (N.first) { for (n = 0; n < 3; n++) { s[n * 3] = s[n * 3 + 2] = TV3[n]; s[n * 3 + 1] = 0; } for (n = 9; n < 24; n++) s[n] = 0; for (n = 0; n < 4; n++) s[14 + n * 2] = c; F.wa = undefined; return; }
    if (dt > 0) {
      k = Math.max(1, Math.ceil(dt / 0.017)); h = dt / k;
      for (n = 0; n < 3; n++) { t = TV3[n]; vt = SG.clamp((t - s[n * 3 + 2]) / dt, -11, 11); x = s[n * 3]; v = s[n * 3 + 1]; for (var j = 0; j < k; j++) { v += (LW * LW * (t - vt * (dt - h * (j + 1)) - x) + 2 * LZ * LW * (vt - v)) * h; x += v * h; } s[n * 3] = x; s[n * 3 + 1] = v; s[n * 3 + 2] = t; }
      spring(s, 10, SG.clamp(0.085 * (F.wv || 0), -0.75, 0.75), 17, 0.34, dt); spring(s, 12, SG.clamp(0.075 * (F.wu || 0), -0.5, 0.5), 16, 0.34, dt);
      for (n = 0; n < 4; n++) spring(s, 14 + n * 2, c + 0.34 * A * (F.bend || 0) * (1 - 0.75 * p.spl), TOEW[n], 0.52, dt);
      s[22] += dt;
    }
    T.x += SL(s[0] - TV3[0], 0.16) * A; T.y += SL(s[3] - TV3[1], 0.16) * A; T.z += SL(s[6] - TV3[2], 0.20) * A;
  }
  function SL(x, m) { return x / (1 + Math.abs(x) / m); }                                    // 越甩越遠會越來越難，不會撞到上限突然停住
  var TV3 = [0, 0, 0], LW = 17, LZ = 0.42, TOEW = [17, 24, 20, 13.5];
  function solveFore(B, L, T, p, F, N) {
    var A = F.A || 0, s = F.q, l0 = L.l[0], l1 = L.l[1], mx = l0 + l1 - 0.004 - 0.055 * A, so = 0.06 + 0.16 * A, i = L.i, c = p['c' + i], tl = p['t' + i] + SG.clamp(s[10], -0.8, 0.8) * A, sh = B[L.b[0]], n;
    // 肩胛會跟著滑：腳伸得越遠，肩膀往那邊送一點
    J0.copy(L.J[0]).sub(L.pr); AV.copy(T).sub(S.chestP).applyQuaternion(QI.copy(S.chestQ).invert()).sub(J0); var fz = AV.z * 0.17, fy = AV.y + 1.39; if (fz > 0.14) fz = 0.14; if (fz < -0.14) fz = -0.14; fy = fy > 0 ? Math.min(0.10, fy * 0.14) : Math.max(-0.05, fy * 0.3);
    sh.position.y += fy; sh.position.z += fz; J0.y += fy; J0.z += fz; J0.applyQuaternion(S.chestQ).add(S.chestP);
    DD.subVectors(T, J0); var d = DD.length() || 1e-6, dc = Math.max(d, Math.abs(l0 - l1) + 0.10);
    if (d > mx - so) dc = mx - so * Math.exp(-(d - mx + so) / so);                                                       // 快伸直時慢慢逼近，不會啪一聲打直
    DD.multiplyScalar(1 / d); J2.copy(J0).addScaledVector(DD, dc);
    var up = c01((AV.y + 1.32) / 0.80), low = c01((1.36 - d) / 0.45) * (1 - up); PV.set(L.s * (0.10 + 0.42 * up + 0.42 * low), 0.05 - 1.05 * up, -1 + 0.25 * up).normalize().applyQuaternion(S.chestQ);                        // 抬起來：手肘朝下、朝外；蹲低：手肘往外撐
    NV.crossVectors(PV, DD).normalize(); HV.crossVectors(DD, NV).normalize();
    var a = (l0 * l0 - l1 * l1 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l0 * l0 - a * a));
    J1.copy(J0).addScaledVector(DD, a).addScaledVector(HV, h);
    basis(NV, J0, J1, QU).multiply(L.r[0]); basis(NV, J1, J2, QL).multiply(L.r[1]);
    local(sh, S.chestQ, QU); local(B[L.b[1]], QU, QL);
    // 前臂這一刻甩多快：下一幀手腕就照這個速度落後
    var wa = Math.atan2(J2.z - J1.z, J1.y - J2.y), wl = Math.atan2(J2.x - J1.x, Math.hypot(J2.z - J1.z, J1.y - J2.y)), q = 1 - Math.exp(-32 * N.step); F.bend = c01((1.30 - dc) / 0.55);
    if (N.step > 0) { if (F.wa === undefined) { F.wv = F.wu = 0; } else { F.wv += (SG.clamp(wrap(wa - F.wa) / N.step, -14, 14) - F.wv) * q; F.wu += (SG.clamp((wl - F.wl) / N.step, -10, 10) - F.wu) * q; } F.wa = wa; F.wl = wl; }
    QF.copy(QG).multiply(QT.setFromEuler(EU.set(tl, 0.5 * SG.clamp(s[12], -0.5, 0.5) * A, SG.clamp(s[12], -0.5, 0.5) * A + p['r' + i]))); local(B[L.b[2]], QL, QF);
    for (n = 0; n < 4; n++) {                              // 腳趾：踩著時腳掌抬起來，趾還貼著地；懸空時往下勾，張開時（spl）往外撐
      var t = L.toes[n], g = 1 - sm(0.0, 0.10, p['h' + i] || 0); c = lerp(p['c' + i], s[14 + n * 2] + 0.07 * wob(N.t * (1.9 + 0.23 * n) + n * 1.9 + i * 3), A) - p['d' + i] * TAP(N.t * 9 + n * 1.15) * (n < 3 ? 1 : 0.3); var c1 = -tl * g * (t.c > 0 ? 1 : 0.3) + 0.55 * c * (n === 3 ? 0.8 : 1);
      B[t.n[0]].quaternion.setFromAxisAngle(t.ax, c1 - 0.10 * p.spl * (1 - g)).premultiply(QT.setFromAxisAngle(UPV, t.a * (n < 3 ? 0.30 * p.spl - 0.25 * c * (1 - g) : 0)));
      B[t.n[1]].quaternion.setFromAxisAngle(t.ax, 0.75 * c);
    }
  }
  /* 敲爪子：趾頭一根接一根抬起來再放下 */
  function TAP(x) { x = x / TAU; x -= Math.floor(x); return x < 0.45 ? Math.sin(PI * x / 0.45) : 0; }
  var UPV = new V3(0, 1, 0), TB = new Float32Array(4);
  /* 後腳：T = 蹄冠的位置，QG = 蹄平放時的朝向 */
  function solveHind(B, L, T, p) {
    var i = L.i, tl = p['t' + i], c = p['c' + i], n, k;
    QF.copy(QG).multiply(QT.setFromEuler(EU.set(tl, 0, 0)));                                                              // 蹄
    QC.copy(QG).multiply(QT.setFromEuler(EU.set(tl * 0.9 + 1.0 * c - 0.18 * (1 - sm(0, 0.05, p['h' + i] || 0)) * (1 - c01(tl * 3)), 0, 0)));        // 繫部：懸空時往後折，踩著時球節往下沉
    J3.copy(L.J[3]).sub(L.J[4]).applyQuaternion(QC).add(T);
    J0.copy(L.J[0]).sub(L.pr).applyQuaternion(S.hipsQ).add(S.hipsP);
    DD.subVectors(J3, J0); var d = DD.length() || 1e-6, tab = L.tab, q;
    if (d >= tab[2]) q = 2 * Math.exp(-(d - tab[2]) / Math.max(1e-3, tab[2] - tab[3])); else if (d <= tab[60]) q = 60; else { n = 2; while (n < 59 && tab[n + 1] > d) n++; q = n + (tab[n] - d) / (tab[n] - tab[n + 1]); }
    DD.multiplyScalar(1 / d); d = hindLen(L, lerp(-0.86, 1.15, q / 60), TB); J3.copy(J0).addScaledVector(DD, d);
    PV.copy(L.pole).applyQuaternion(S.hipsQ); NV.crossVectors(PV, DD).normalize(); HV.crossVectors(DD, NV).normalize();
    J1.copy(J0).addScaledVector(DD, TB[0]).addScaledVector(HV, TB[1]); J2.copy(J0).addScaledVector(DD, TB[2]).addScaledVector(HV, TB[3]);
    basis(NV, J0, J1, QU).multiply(L.r[0]); local(B[L.b[0]], S.hipsQ, QU);
    basis(NV, J1, J2, QL).multiply(L.r[1]); local(B[L.b[1]], QU, QL);
    basis(NV, J2, J3, QU).multiply(L.r[2]); local(B[L.b[2]], QL, QU);
    local(B[L.b[3]], QU, QC); local(B[L.b[4]], QC, QF);
  }

  /* ---------- 每一隻自己的狀態（m.data 重生時清空） ---------- */
  function spring(o, k, goal, w, z, dt) { var v = o[k + 1] + (goal - o[k]) * w * w * dt; v /= 1 + 2 * z * w * dt + w * w * dt * dt; o[k + 1] = v; o[k] += v * dt; }              // 隱式：再大的 dt 也不會爆
  function nerves(inst, m) {
    var D = m.data || (m.data = {}), N = D.hg, i;
    if (N) return N;
    N = D.hg = { t: (m.t || 0) + (m.seed || 0) * 40, last: m.t || 0, step: 0, seed: m.seed || 0, side: (m.seed || 0) < 0.5 ? -1 : 1, clip: null, ph: 0, go: 1, sx: 0, sz: 0, syw: 0, air: 0, first: true, mixT: 9, w: 10,
      cur: new Pose(), tgt: new Pose(), tmp: new Pose(), out: new Pose(), off: new Pose(), ofv: new Pose(), prev: new Pose(),
      F: [], wL: new Float32Array(8), wR: new Float32Array(8), aL: new Float32Array(90), aR: new Float32Array(90), hang: new Float32Array(24), sq: new Float32Array(4), look: { y: 0, p: 0, hy: 0, hp: 0, wait: 0, s: new Float32Array(4) },
      px: m.x || 0, py: m.y || 0, pz: m.z || 0, lph: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, yaw: m.yaw || 0, yr: 0, hv: new V3(), hp0: new V3(), blink: 0, bt: 2, breath: 0, eye: { L: new Float32Array(4), R: new Float32Array(4), p: new Float32Array(2), l: new Float32Array(6), wt: 0, n: 0, jx: 0, jy: 0 }, rest: 0, rg: 0, fs: null, lo: 1, imp: 0, impS: 0, wv: 0, wd: 0, ne: new Float32Array(6), npv: 0, nyv: 0, np0: 0, ny0: 0, bly: new Float32Array(2), tk: 0, tn: 1.2, ti: 0, ty: 1, ts: 1, hs: new V3(), hw: 0 };
    for (i = 0; i < 4; i++) N.F.push({ ex: 0, ez: 0, ey: 0, h: 0, off: 0, st: 0, sd: 0.3, e0x: 0, e0z: 0, e0y: 0, lift: 0, att: 0, to: 0 });
    return N;
  }
  function wrap(a) { return a - TAU * Math.round(a / TAU); }

  /* ---------- 動作選擇：對決中聽 m.data.duel；平常 = 走路、停下來人立長嘯、死亡 ---------- */
  var IDLE = { clip: 'walk', t: 0, k: 1 };
  function drive(m, N) {
    var D = m.data, d = D.duel, c;
    if (d && def.clips[d.clip]) { N.key = d.clip; N.d = d; N.ct = d.t || 0; N.mix = d.mix === undefined ? 0.25 : d.mix; N.phase = (d.clip === 'walk' || d.clip === 'gallop') ? (d.ph || 0) : 0; N.goT = 1; return; }
    N.d = IDLE; N.mix = 0.3; N.phase = m.ph || 0; N.goT = 1; N.ct = 0; N.key = 'walk';
    if (m.dieK > 0) { N.key = 'die'; N.ct = m.dieK * def.dieDur; N.mix = 0.12; }
    else if (m.act === 1) { N.key = 'rear'; N.ct = m.actT * def.actDur; }
    else if (m.moveK !== undefined && m.moveK < 0.25) N.key = 'stance';
  }

  /* 看哪裡：猛禽的看法：頭鎖在一個方向上不動，目標移出去一點才「喀」地跳過去（眼睛不會慢慢滑） */
  function lookAt(m, N, d, inst) {
    var K = N.look, s = K.s, dt = N.step, y = 0, p = 0, k = 0;
    if (d.look) {
      kit.anchor(def, inst, 'head', AV); AP.copy(d.look).sub(AV).applyQuaternion(QI.copy(inst.group.quaternion).invert());
      y = Math.atan2(AP.x, AP.z); p = Math.atan2(-AP.y, Math.hypot(AP.x, AP.z)); k = d.lookK === undefined ? 1 : d.lookK;
      if (Math.abs(y) > 2.2) y = 0; y = SG.clamp(y, -1.35, 1.35); p = SG.clamp(p, -0.9, 1.05);
    } else if (N.key === 'walk' || N.key === 'stance') {   // 平常走路：偶爾轉頭看一眼鏡頭
      var c = SG.cam.position, a = wrap(Math.atan2(c.x - (m.x || 0), c.z - (m.z || 0)) - (m.yaw || 0)), g = sm(-0.1, 0.35, Math.sin(N.t * 0.55 + N.seed * 9));
      y = SG.clamp(a, -1.0, 1.0) * g + 0.18 * wob(N.t * 0.7) * (1 - g); p = 0.06 * wob(N.t * 0.5 + 3); k = 0.9;
    }
    K.wait -= dt; var e = Math.max(Math.abs(y - K.hy), Math.abs(p - K.hp));
    if (e > 0.075 || K.wait <= 0 || N.first) { K.hy = y; K.hp = p; K.wait = 0.5 + 0.8 * hsh(Math.floor(N.t * 10)); }
    if (N.first || dt <= 0) { s[0] = K.hy; s[2] = K.hp; s[1] = s[3] = 0; }
    else { spring(s, 0, K.hy, 17, 0.78, dt); spring(s, 2, K.hp, 17, 0.82, dt); }
    K.y = s[0]; K.p = s[2]; K.k = k;
  }

  /* ---------- 眼神：眼球比頭先到（頭慢慢轉過去，眼睛早就盯住了），身體怎麼晃都鎖在同一點上，隔一下跳動一點點 ----------
   * 瞳孔：生氣縮小，出手前縮成針尖（d.pin），受傷放大；眼皮：生氣時上眼皮壓低、前緣更低，受傷半閉，吃痛的瞬間瞪大。盯著獵物時不眨眼 */
  var EF = { L: eyeFrame(-1), R: eyeFrame(1) }, EFV = {}, HP = new V3(), HQ = new Q4(), GD = new V3(), GC = new V3(), LQ = new Q4();
  ['L', 'R'].forEach(function (k) { var F = EF[k]; EFV[k] = { N: new V3().fromArray(F.N), U: new V3().fromArray(F.U), V: new V3().fromArray(F.V), c: new V3().fromArray(mul(F.c, HS)), fw: F.fw }; });
  function eyes(inst, m, N, d, O, B, chg, rage, hurt, kick, u) {
    var E = N.eye, dt = N.step, i, k, F, pp = S.chestP, pq = S.chestQ, key = N.key, first = N.first || dt <= 0, men = sm(0.30, 0.62, N.rg), T = N.ct;
    for (i = 0; i < 4; i++) { fk(pp, pq, B[NB[i]], HP, HQ); pp = GC.copy(HP); pq = LQ.copy(HQ); }                          // 頭在模型座標裡的位置與朝向
    var pin = d.pin || 0, dead = key === 'die' ? sm(0.9, 2.0, T) : 0, wide = Math.max(key === 'hit' ? env(0, 0.05, 0.22, 0.5, T) : 0, key === 'die' ? env(0, 0.05, 0.4, 0.9, T) : 0, c01(kick * 1.6)), calm = 1 - men;
    // 小跳動：隔 0.3～1.2 秒換一點點方向；平靜的時候左右看的幅度大一些
    E.wt -= dt; if (E.wt <= 0) { E.n++; E.wt = (0.25 + 0.9 * hsh(E.n * 1.7 + N.seed * 31)) * (1 + calm); E.jx = (hsh(E.n * 3.1) - 0.5) * lerp(0.05, 0.26, calm * (d.look ? 0.15 : 1)); E.jy = (hsh(E.n * 5.3 + 2) - 0.5) * lerp(0.03, 0.10, calm); }
    var has = d.look && (d.lookK === undefined ? 1 : d.lookK) > 0.05 && !dead, cv = SG.cam.position;
    QI.copy(inst.group.quaternion).invert(); LQ.copy(HQ).invert();
    for (i = 0; i < 2; i++) {
      k = i ? 'R' : 'L'; F = EFV[k]; var x, y, z, G = E[k];
      if (has) GD.copy(d.look).sub(inst.group.position).applyQuaternion(QI).multiplyScalar(1 / (m.size || 1)); else { x = N.look.hy * N.look.k * 0.9; y = N.look.hp * N.look.k; GD.set(Math.sin(x) * Math.cos(y), -Math.sin(y), Math.cos(x) * Math.cos(y)).multiplyScalar(12).add(HP); }
      GD.sub(HP).applyQuaternion(LQ).sub(F.c).normalize(); x = GD.dot(F.U) * F.fw; y = GD.dot(F.V); z = GD.dot(F.N);
      if (z < -0.1) { x = 0.40; y = 0; }
      x = SG.clamp(x * 0.86 + E.jx * F.fw * (i ? -1 : 1), -0.30, 0.44); y = SG.clamp(y - 0.09 * men + E.jy, -0.34, 0.26);
      if (first) { G[0] = x; G[2] = y; G[1] = G[3] = 0; } else { spring(G, 0, x, 48, 0.85, dt); spring(G, 2, y, 48, 0.85, dt); }
      GC.copy(cv).sub(inst.group.position).applyQuaternion(QI).multiplyScalar(1 / (m.size || 1)).sub(HP).applyQuaternion(LQ).sub(F.c).normalize();
      var far = GC.dot(F.N) < 0.05; if (u.uEyeL) (i ? u.uEyeR : u.uEyeL).value.set(G[0], G[2], far ? 0 : SG.clamp(GC.dot(F.U) * F.fw, -0.9, 0.9), far ? 0 : SG.clamp(GC.dot(F.V), -0.9, 0.9));
    }
    // 眨眼：瞬膜掃過去，眼皮跟著垂一下；盯著獵物（pin）、怒視時幾乎不眨
    N.bt -= dt * (pin > 0.2 ? 0.05 : 1 - 0.55 * men); if (N.bt < 0) N.bt = 2.2 + 3.4 * hsh(Math.floor(N.t * 7)); var bl = N.bt < 0.20 && dt > 0 ? Math.sin(PI * N.bt / 0.20) : 0;
    var pr = 0.50 - 0.035 * rage - 0.07 * pin - 0.08 * chg + 0.07 * hurt + 0.06 * wide * (1 - chg) + 0.012 * wob(N.t * 2.3) + 0.08 * dead, up, tl, lo;
    up = -0.05 * calm + 0.07 * men + 0.02 * pin + 0.36 * hurt - 0.34 * wide - 0.12 * chg + 0.86 * bl + 0.02 * wob(N.t * 1.3); tl = 0.03 * calm + 0.13 * men + 0.05 * pin - 0.12 * hurt - 0.16 * wide; lo = 0.10 * men + 0.05 * pin + 0.18 * hurt - 0.10 * wide + 0.40 * bl;
    if (dead) { up = lerp(up, 1.16, dead); lo = lerp(lo, 0.40, dead); }
    if (first) { E.p[0] = pr; E.l[0] = up; E.l[2] = lo; E.l[4] = tl; E.p[1] = E.l[1] = E.l[3] = E.l[5] = 0; } else { spring(E.p, 0, pr, 13, 0.8, dt); spring(E.l, 0, up, bl > 0.02 ? 70 : 26, 0.85, dt); spring(E.l, 2, lo, bl > 0.02 ? 70 : 22, 0.9, dt); spring(E.l, 4, tl, 20, 0.9, dt); }
    if (u.uEyeS) u.uEyeS.value.set(SG.clamp(E.p[0], 0.30, 0.64), (0.13 + 0.42 * rage + 0.30 * pin) * (1 - 0.45 * hurt) * (1 - dead), 0, Math.max(bl, dead * 0.7));
    if (u.uEyeT) u.uEyeT.value.set(LUP - E.l[0], LLO - E.l[2], LTILT + E.l[4], 0);
    return bl;
  }

  /* ---------- 踩腳：每隻腳踩下去就釘在世界座標的那一點，身體怎麼移動、轉身都不滑；離目標太遠就抬起來重新踩一步 ----------
   * F.ex / ez / ey = 現在的落點比「動作要它在的地方」差多少（世界座標、朝向）；抬起來的時候差距很快收掉 */
  function key2k(k) { return k === 'walk' ? 0.55 : k === 'gallop' ? 1.0 : 0.8; }
  function feet(inst, m, N, p, B) {
    var dt = N.step, sz = m.size || 1, cy = Math.cos(N.yaw), sy = Math.sin(N.yaw), gaitOn = N.key === 'walk' || N.key === 'gallop', ym = Math.max(0, (m.y || 0) / sz), air = c01(sm(0.16, 0.55, ym)), i, L, F, busyF = 0, busyA = 0;
    var tilt = Math.abs(inst.group.rotation.x) + Math.abs(inst.group.rotation.z); if (tilt > 0.5) air = Math.max(air, sm(0.5, 0.9, tilt));
    for (i = 0; i < 4; i++) if (N.F[i].st > 0) { busyA++; if (i < 2) busyF++; }
    var dx = m.x - N.lx, dz = m.z - N.lz, dyw = wrap((m.yaw || 0) - N.lyaw), spd = Math.hypot(N.vx, N.vz);
    for (i = 0; i < 4; i++) {
      L = LEG[i]; F = N.F[i];
      var x = p['x' + i], z = p['z' + i], y = p['y' + i], g = p['g' + i], att = Math.max(L.fore ? p.fa : p.ha, air); F.att = c01(att);
      // 動作要它在的地方這一幀移了多少（世界座標）→ 釘住的腳差距就要反過來補多少
      var wx = (x * cy + z * sy) * sz, wz = (-x * sy + z * cy) * sz, hx0 = L.home.x * sz, hz0 = L.home.z * sz, hwx = hx0 * cy + hz0 * sy, hwz = -hx0 * sy + hz0 * cy, tx = m.x + hwx + wx, tz = m.z + hwz + wz;
      if (N.first || att > 0.6 || dt <= 0 && F.tx === undefined) { F.ex = F.ez = F.ey = 0; F.off = 0; F.st = 0; }
      else if (dt > 0) {
        F.ex += F.tx - tx; F.ez += F.tz - tz; F.ey -= dyw + p['o' + i] - F.to;
        var up = y + F.off, lifted = up > 0.012 || g < 0.5, e = Math.hypot(F.ex, F.ez), r = lifted ? Math.exp(-(gaitOn ? 16 : 13) * dt) : 1;
        if (e > 1.6 * sz) r = 0;                                                                                          // 被搬到別的地方：直接放好
        F.ex *= r; F.ez *= r; F.ey *= lifted ? r : 1;
        if (F.st > 0) {                                                                                                   // 重新踩一步
          F.st = Math.min(1, F.st + dt / F.sd); var u = F.st, k = u * u * (3 - 2 * u), ax = F.vx * F.sd * 0.45, az = F.vz * F.sd * 0.45;
          F.ex = lerp(F.e0x, ax, k); F.ez = lerp(F.e0z, az, k); F.ey = F.e0y * (1 - k); F.lift = F.sh * Math.sin(PI * Math.pow(u, 0.85)); if (F.st >= 1) { F.st = 0; F.lift = 0; N.imp += 0.8; N.impS += L.home.x < 0 ? 0.8 : -0.8; }
        } else if (!lifted && !gaitOn) {
          var thr = (spd > 0.25 ? 0.10 : 0.055) * sz; if (N.key === 'stance' || spd > 0.25 || e > 0.2 * sz) if ((e > thr || Math.abs(F.ey) > 0.16) && busyA < 2 && !(L.fore && busyF)) {
            F.st = 1e-3; F.lift = 0; F.sd = SG.clamp(0.30 - 0.05 * spd, 0.17, 0.30); F.e0x = F.ex; F.e0z = F.ez; F.e0y = F.ey; F.vx = N.vx; F.vz = N.vz; F.sh = Math.min(0.20, 0.06 + 0.22 * e / sz); busyA++; if (L.fore) busyF++;
          }
        } else if (gaitOn && !lifted && e > 0.24 * sz) { r = Math.exp(-7 * dt); F.ex *= r; F.ez *= r; }                    // 位移跟步伐對不上（例如原地預覽）：慢慢跟回去
        F.off *= Math.exp(-15 * dt); if (F.off < 0.004) F.off = 0;
      }
      F.tx = tx; F.tz = tz; F.to = p['o' + i];
      // ---- 目標：地上的點 ----
      var h = y + F.off + (F.st > 0 ? F.lift : 0), ex = (F.ex * cy - F.ez * sy) / sz, ez = (F.ex * sy + F.ez * cy) / sz, tl = p['t' + i];
      if (F.st > 0) { tl += 0.35 * F.lift / 0.12; p['c' + i] += 2.2 * F.lift; }
      if (dt > 0 && att < 0.3) { if (F.hh > 0.03 && h <= 0.012) { N.imp += key2k(N.key); N.impS += (L.home.x < 0 ? 1 : -1) * key2k(N.key); F.hh = 0; } else F.hh = h > 0.012 ? Math.max(F.hh || 0, h) : 0; }
      p['t' + i] = tl; p['h' + i] = lerp(h, 0.3, att);
      TP.set(L.home.x + x + ex, L.home.y - 0.004 + h - Math.min(ym, 0.6), L.home.z + z + ez);
      QG.setFromEuler(EU.set(0, p['o' + i] + F.ey, 0));
      // 腳跟抬起來 = 繞著趾根／蹄尖轉：腕、蹄冠跟著往上往前，趾才釘在原地
      if (L.fore) { var K = L.sole, gg = 1 - sm(0, 0.10, h), c1 = (-tl * gg + 0.55 * p['c' + i]); TP.y += Math.max(soleNeed(K, tl, c1, 0.75 * p['c' + i]), soleNeed(L.heel, -tl, -0.3 * tl * gg + 0.44 * p['c' + i], 0.75 * p['c' + i])) * (1 - 0.4 * sm(0.05, 0.25, h)); AV.set(0, 0, K.b0[1] - (K.b0[0] * Math.sin(tl) + K.b0[1] * Math.cos(tl))).applyQuaternion(QG); TP.add(AV); }
      else { AV.set(0, 0.105 * Math.cos(tl) + 0.12 * Math.sin(Math.max(0, tl)) - 0.105 + 0.07 * Math.max(0, -Math.sin(tl)), 0.12 - 0.12 * Math.cos(tl) + 0.105 * Math.sin(tl)).applyQuaternion(QG); TP.add(AV); }
      // ---- 懸空：跟著胸口／骨盆走 ----
      if (att > 0.001) {
        var bp = L.fore ? S.chestP : S.hipsP, bq = L.fore ? S.chestQ : S.hipsQ; AP.copy(L.home).sub(L.pr); AP.x += x; AP.y += y; AP.z += z; AP.applyQuaternion(bq).add(bp);
        TP.lerp(AP, att); QG.slerp(bq, att);
      }
      if (L.fore) { limb(L, F, TP, p, N, dt); solveFore(B, L, TP, p, F, N); } else solveHind(B, L, TP, p);
    }
    N.lx = m.x; N.lz = m.z; N.lyaw = m.yaw || 0;
  }

  /* ---------- 翅膀：收合 = 上臂往後、前臂往前、手往後摺成 Z 字，整片轉成斜斜貼著背與體側，飛羽全部轉到往後的方向疊起來（三級在最外面、初級壓在最裡面） ---------- */
  var FA = 62 * D2R, FE = -121 * D2R, FW = 146 * D2R, FDIR = [95, 95, 96, 97, 98, 100, 101, 102, 103, 104], FP = { roof: 0.848, pit: 0.069, sw: 0.075, x: -0.018, y: -0.042, z: 0.058, hp: 0.021, hr: 0.099, cu: 0.037, b0: 0.109, cr: 0.564, d0: -0.062, d1: 0.054 };      // FP = 整疊收好之後：側傾、俯仰、在翼面裡再轉多少、肩膀移多少，前臂與手各自再壓向身體多少；cu、b0 = 從肩膀後面多遠開始順著背往下彎，cr = 橫向包住身體；d0 = 最裡面幾根往外撇（才不會過背中線）、d1 = 初級往裡面收
  /* 羽毛有多軟：air 空氣把它推彎多少（up = 往上收的時候只剩幾成，羽毛會張開漏風）、grav 自己的重量、flut 有風時的抖動、sway 停著時的飄動、fan 展開、curl 初級往上翹、roll 側轉跟隔壁接成同一面、same 同一組一起彎的程度
   * f0、f1 = 收到幾成開始把羽毛拉直；m0、m1 = 手肘、手腕的圓弧多寬；mg、mr = 羽毛、收好的整疊離身體多遠 */
  var SOFT = { air: 0.050, up: 0.55, grav: 0.065, flut: 0.006, sway: 0.020, fan: 1.7, curl: 0.6, cup: 1, roll: 1, same: 0.6, f0: 0, f1: 0.6, m0: 0.7, m1: 0.8, mg: 0.020, mr: -0.055 };
  var YF = CHN.map(function (C, c) { return FDIR[c] * D2R - C.beta * D2R - (c < 1 ? FA : c < 5 ? FA + FE : FA + FE + FW); });
  var AXS = [-1, 1].map(function (s) { return CHN.map(function (C) { return { side: new V3(C.side[0], 0, s * C.side[2]), dir: new V3(s * C.dir[0], 0, C.dir[2]) }; }); });        // side = 抬羽尖的軸（+ = 往上）
  var OFFC = [-1, 1].map(function (s) { return CHN.map(function (C, c) { return v3(sub(C.root, WP[c < 1 ? 0 : c < 5 ? 1 : 2]), s); }); });
  var RB = [0.22, 0.60, 0.92], PF = new Float32Array(50), FF = new Float32Array(10);                 // PF：每條鏈攤平來看的羽根位置、方向、側面方向（算隔壁離多遠用）
  var FLAT = [0, 4, 6.5, 9, 11.5, 13, 15, 17, 19, 21].map(function (u, c) { return (droop(u) + (4.5 - c) * 0.0015) / CHN[c].L; });                 // 收起來時把每條鏈靜止的弧度拉直（羽根有前有後，同一個弧度疊起來還是會互相穿），疊在一起才不會互相穿
  /* 收好的時候每條鏈在翼面裡的位置：back = 羽根在肩膀後面多遠、out = 離背脊那一邊多遠 */
  var REST = CHN.map(function (C, c) {
    var a = WA0[0] * D2R + FA, o = [Math.cos(a) * WL[0], Math.sin(a) * WL[0]], r = c < 1 ? 0.337 : 1, q = [o[0] * r, o[1] * r], b = WA0[1] * D2R + FA + FE, e = WA0[2] * D2R + FA + FE + FW, k = c < 1 ? 0 : c < 5 ? C.t : 1, h = c < 5 ? 0 : C.t;
    return { out: q[0] + Math.cos(b) * WL[1] * k + Math.cos(e) * WL[2] * h, back: q[1] + Math.sin(b) * WL[1] * k + Math.sin(e) * WL[2] * h };
  });
  /* 整疊順著背彎：每一段的斜度照「離肩膀多遠」算，羽根前後不同的羽毛才會落在同一個弧面上。o = [羽根, 羽中, 羽尖] 要再彎多少 */
  function hug(c, o) { var C = CHN[c], h = function (x) { x = Math.max(0, x - FP.b0); return -FP.cu * x * x; }, x0 = REST[c].back, a = x0 + C.L * C.j1, b = x0 + C.L * C.j2, e = x0 + C.L, s0 = (h(a) - h(x0)) / (a - x0), s1 = (h(b) - h(a)) / (b - a), s2 = (h(e) - h(b)) / (e - b); o[0] = s0; o[1] = s1 - s0; o[2] = s2 - s1; o[3] = h(x0); return o; }
  var HG = [0, 0, 0, 0], HGM = new Float32Array(10), HGT = new Float32Array(10);
  var WQ = [new Q4(), new Q4(), new Q4()], WPV = [new V3(), new V3(), new V3()], QM = new Q4(), QN = new Q4(), HM = new Float32Array(10), HT = new Float32Array(10), HR = new Float32Array(10), YW = new Float32Array(10), RC = new Float32Array(30), WN = new V3(), WD = new V3(), WS1 = new V3(), WV = new V3(), WC = new V3();
  var TLS = [0, 1, 1, 2, 2, 3, 3], TLW = [0.45, 0.45, 0.14, 0.12, 0.44, 0.44, 0.14], TLQ = [new Q4(), new Q4(), new Q4(), new Q4()];
  function tilt(i, q) { TLQ[i].setFromUnitVectors(UPV, WC.copy(UPV).applyQuaternion(q)); TLQ[i + 1].setFromUnitVectors(UPV, WC.copy(UPV).applyQuaternion(QM.copy(q).invert())); }       // [裡面那節看外面那節的翼面, 反過來]
  /* 手肘、手腕往上或往下折的時候，翼面是一道圓弧而不是一條折線：離關節 x 遠的地方該有多高 = 折的角度 × arch(x)。每條鏈照自己實際走過的位置去貼這道弧（JP：羽根抬多少、三段各彎多少、三段各側轉多少） */
  var JP = new Float32Array(70);
  function arch(x, m) { return x < -m ? 0 : x > m ? x : (x + m) * (x + m) / (4 * m); }
  function archS(x, m) { return x < -m ? 0 : x > m ? 1 : (x + m) / (2 * m); }
  function joint(c, A, m, dx, dz, turn, ang, own) {
    var C = CHN[c], o = c * 7, ca = Math.cos(ang), sa = Math.sin(ang), x0 = Math.cos(turn) * dx + Math.sin(turn) * dz, x1 = x0 + ca * C.L * C.j1, x2 = x0 + ca * C.L * C.j2, x3 = x0 + ca * C.L, h0 = arch(x0, m), h1 = arch(x1, m), h2 = arch(x2, m), h3 = arch(x3, m), a = (h1 - h0) / (C.L * C.j1), b = (h2 - h1) / (C.L * (C.j2 - C.j1)), e = (h3 - h2) / (C.L * (1 - C.j2));
    JP[o] += A * (h0 - own * x0); JP[o + 1] += A * (a - own * ca); JP[o + 2] += A * (b - a); JP[o + 3] += A * (e - b);
    JP[o + 4] += A * sa * (archS((x0 + x1) / 2, m) - own); JP[o + 5] += A * sa * (archS((x1 + x2) / 2, m) - own); JP[o + 6] += A * sa * (archS((x2 + x3) / 2, m) - own);
  }
  var DIN = [1, 0.75, 0.5, 0.25, 0, 0, 0, 0, 0, 0], CURL = [0, 0, 0, 0, 0, 0.05, 0.18, 0.32, 0.42, 0.48], CURM = [0, 0, 0, 0, 0, 0.35, 0.5, 0.7, 0.85, 1.0];
  var WE = [WP[1][0] - WP[0][0], WP[1][2] - WP[0][2]], WH = [WP[2][0] - WP[1][0], WP[2][2] - WP[1][2]];
  function lift(z, r) { var Z = CHN[z]; return HR[z] * r + HM[z] * Math.max(0, r - Z.j1 * Z.L) + HT[z] * Math.max(0, r - Z.j2 * Z.L); }
  /* 短的羽毛比較硬：長羽跟旁邊的短羽重疊的那一段要彎到一樣的位置，不然一彎就互相穿過去。KM、KT = 羽中、羽尖各彎多少倍 */
  function stiff(mix) {
    var M = [], T = [], c, d, C, D, f = function (c, r) { var C = CHN[c]; return M[c] * Math.max(0, r - C.j1 * C.L) + T[c] * Math.max(0, r - C.j2 * C.L); };
    M[8] = T[8] = 1;
    [7, 6, 5, 9].forEach(function (c) { d = c > 8 ? 8 : c + 1; C = CHN[c]; M[c] = SG.clamp(f(d, C.j2 * C.L) / ((C.j2 - C.j1) * C.L), 0, 1); T[c] = 0; T[c] = SG.clamp((f(d, C.L) - f(c, C.L)) / ((1 - C.j2) * C.L), 0, 1.2); });
    for (c = 9; c > 4; c--) { M[c] = lerp(1, M[c], mix); T[c] = lerp(1, T[c], mix); }
    [0.12, 0.42, 0.75, 1, 1].forEach(function (k, i) { M[4 - i] = lerp(M[5], 1, k); T[4 - i] = lerp(T[5], 1, k); });
    return [M, T];
  }
  var KMT = stiff(1);
  /* 張開時每條鏈靜止的弧度（弳；- = 往腹側捲、+ = 往背側翹）：羽根、羽中、羽尖。三級、次級像捧著風，翼尖那幾根被風頂得往上翹 */
  var CUP = [[-0.05, -0.06, -0.08, -0.09, -0.10, -0.10, -0.08, -0.05, -0.01, 0.03], [-0.16, -0.18, -0.21, -0.23, -0.23, -0.20, -0.12, 0.00, 0.12, 0.22], [-0.20, -0.22, -0.25, -0.26, -0.25, -0.20, -0.06, 0.12, 0.28, 0.42]];
  function even(a) { var p = a[0], q, c; a[0] = 0.6 * a[0] + 0.4 * a[1]; for (c = 1; c < 9; c++) { q = a[c]; a[c] = 0.25 * p + 0.5 * q + 0.25 * a[c + 1]; p = q; } a[9] = 0.6 * a[9] + 0.4 * p; }                 // 跟左右兩條取平均
  function near(a, i, n) { var m = 0, d = 0, k = n - i, c, x; for (c = i; c < n; c++) { m += a[c] / k; } for (c = i; c < n; c++) { x = c - i - (k - 1) / 2; d += x * a[c] * 12 / (k * (k * k - 1)); } for (c = i; c < n; c++) a[c] = lerp(a[c], m + d * (c - i - (k - 1) / 2), SOFT.same); }       // 同一組羽毛往一條直線靠攏：整片一起彎，不會一根彎一根不彎
  function bendQ(q, yaw, A, th, ro) { q.setFromAxisAngle(UPV, yaw); if (th) q.multiply(QM.setFromAxisAngle(A.side, th)); if (ro) q.multiply(QM.setFromAxisAngle(A.dir, ro)); return q; }
  /* 羽毛擱在身體上：照最後的位置看羽中、羽尖有沒有插進身體（輪廓表），有就順著往外彎。
   * 內側的羽毛疊在上面，所以從外往內算：裡面的至少要跟外面那一根彎得一樣多，才不會反過來穿過去；再往外的跟著彎一半，看起來是一整片在讓 */
  var PO = [new V3(), new V3(), new V3()], PQ = [new Q4(), new Q4(), new Q4()], BQS = new Q4(), BQH = new Q4(), RV = new V3(), OUT = new V3();
  /* 這一點（模型座標）插進身體多深；OUT = 往外的方向。身體會彎：腰以後看骨盆、腰以前看脊椎 */
  function depth(P, mg) {
    RV.copy(P).sub(S.hipsP).applyQuaternion(BQH); var z = RV.z + BP.hips[2], h = z < -0.55, x, y, l;
    if (!h) { RV.copy(P).sub(S.spineP).applyQuaternion(BQS); z = RV.z + BP.spine[2]; }
    x = RV.x; y = RV.y + (h ? BP.hips[1] : BP.spine[1]); var d = deep(x, y, z) + mg; if (d <= 0) return 0;
    l = Math.hypot(x, y - HY) || 1; OUT.set(x / l, (y - HY) / l, 0).applyQuaternion(h ? S.hipsQ : S.spineQ); return d;
  }
  function outward(P, N, r, mg) { var d = depth(P, mg); if (d <= 0) return 0; var c = OUT.dot(N), k = Math.abs(c); return SG.clamp(d / Math.max(0.35, k) / r, 0, 0.55) * (k < 0.35 ? c / 0.35 : c < 0 ? -1 : 1); }        // 要往上彎多少才會離開身體
  var LEAN = new Float32Array(3), QR0 = new Q4();
  function rest3(B, k, s, X, on) {
    var c, j, C, th, N = WN; LEAN.fill(0);
    for (c = 2; c >= 0; c--) {
      C = CHN[c]; var G = c < 1 ? 0 : 1, R = [B[CTL[c] + k], B['xm' + c + k], B['xe' + c + k]], L = [C.j1 * C.L, (C.j2 - C.j1) * C.L, (1 - C.j2) * C.L], pp = WPV[G], pq = WQ[G];
      for (j = 0; j < 3; j++) {
        fk(pp, pq, R[j], PO[j], PQ[j]); WD.copy(X[c].dir).multiplyScalar(L[j]).applyQuaternion(PQ[j]).add(PO[j]); N.set(0, 1, 0).applyQuaternion(PQ[j]);
        th = outward(WD, N, L[j], SOFT.mg) * on; if (c < 1) { WD.addScaledVector(WS1.copy(X[c].side).applyQuaternion(PQ[j]), -0.07 * (j < 2 ? 1 : 0.6)); var t2 = outward(WD, N, L[j], SOFT.mg) * on; if (Math.abs(t2) > Math.abs(th)) th = t2; }
        if (c < 2) { if (LEAN[j] * th < 0) th += 0.95 * LEAN[j]; else if (Math.abs(th) < 0.95 * Math.abs(LEAN[j])) th = 0.95 * LEAN[j]; } LEAN[j] = th;
        if (th) { R[j].quaternion.multiply(QM.setFromAxisAngle(X[c].side, th)); if (j < 2) R[j + 1].quaternion.multiply(QM.setFromAxisAngle(X[c].side, -0.55 * th)); fk(pp, pq, R[j], PO[j], PQ[j]); }
        pp = PO[j]; pq = PQ[j];
      }
      if (c === 2) for (j = 3; j < 5; j++) { var g = j === 3 ? 0.55 : 0.25; B['s' + (j - 1) + k].quaternion.multiply(QM.setFromAxisAngle(X[j].side, LEAN[0] * g)); B['xm' + j + k].quaternion.multiply(QM.setFromAxisAngle(X[j].side, (LEAN[1] - 0.55 * LEAN[0]) * g)); B['xe' + j + k].quaternion.multiply(QM.setFromAxisAngle(X[j].side, (LEAN[2] - 0.55 * LEAN[1]) * g)); }
    }
  }
  /* 收好的一整疊：身體彎了（低頭、鞠躬、倒地），整片翅膀繞著肩膀往外讓開，羽毛之間不動 */
  var RIDE = [[1, 'xm1', 'xe1'], [3, 'xm3', 'xe3'], [5, 'q0', 'r0'], [9, 'q2', 'r2']];
  function ride(B, k, X, fc) {
    var q, j, C, best = 0, d, L, pp, pq, i;
    for (i = 0; i < 2; i++) {
      best = 0; fk(S.chestP, S.chestQ, B['wa' + k], WPV[0], WQ[0]); fk(WPV[0], WQ[0], B['we' + k], WPV[1], WQ[1]); fk(WPV[1], WQ[1], B['ww' + k], WPV[2], WQ[2]);
      for (q = 0; q < 4; q++) {
        C = CHN[RIDE[q][0]]; var G = RIDE[q][0] < 5 ? 1 : 2; L = [C.j1 * C.L, (C.j2 - C.j1) * C.L, (1 - C.j2) * C.L]; pp = WPV[G]; pq = WQ[G];
        for (j = 0; j < 3; j++) { fk(pp, pq, B[(j ? RIDE[q][j] : CTL[RIDE[q][0]]) + k], PO[j], PQ[j]); pp = PO[j]; pq = PQ[j]; WD.copy(X[RIDE[q][0]].dir).multiplyScalar(L[j]).applyQuaternion(pq).add(pp); d = depth(WD, SOFT.mr); if (d > best) { best = d; WS1.copy(WD); WN.copy(OUT); } }
      }
      if (best <= 0) return;
      WS1.sub(WPV[0]); var ln = WS1.length() || 1; WC.crossVectors(WS1, WN); if (WC.lengthSq() < 1e-6) return; WC.normalize().applyQuaternion(QN.copy(S.chestQ).invert()); B['wa' + k].quaternion.premultiply(QM.setFromAxisAngle(WC, Math.min(0.5, best / ln * 1.05) * fc));
    }
  }
  function wingPose(B, k, s, p, N, dt, gust, sz) {
    var W = N['w' + k], A = N['a' + k], first = N.first || dt <= 0, u = p['u' + k], f = p['f' + k], n = p['n' + k] * SOFT.fan, c, j, fl = 1 - f, b, X = AXS[s > 0 ? 1 : 0], O = OFFC[s > 0 ? 1 : 0];
    // 肩 → 肘 → 腕：一節追一節，揮動時自然彎成鞭子；兩邊的快慢差一點點，不會像鏡子
    var q = s < 0 ? 1 : 0.94;
    if (first) { W[0] = W[2] = W[4] = u; W[1] = W[3] = W[5] = 0; W[6] = f; W[7] = 0; }
    else { spring(W, 0, u, 40 * q, 0.90, dt); spring(W, 2, W[0], 30 * q, 0.80, dt); spring(W, 4, W[2], 23 * q, 0.66, dt); spring(W, 6, f, 27 * q, 0.86, dt); }
    var e1 = SG.clamp((W[2] - W[0]) * 1.25, -0.50, 0.50), e2 = SG.clamp((W[4] - W[2]) * 1.30, -0.55, 0.55), fw = Math.max(0, W[6] * 0.6 + f * 0.4), ft = Math.max(0, W[6]), fp = c01(f), roof = Math.pow(fp, 1.5);
    var el = (p['e' + k] + e1) * (1 - 0.85 * f), wr = (p['w' + k] + e2) * (1 - 0.92 * f);
    b = B['wa' + k]; b.rotation.set(p['t' + k] * (1 - 0.5 * fp) + FP.pit * roof, s * (p['s' + k] * (1 - 0.6 * fp) + FA * f + FP.sw * roof), s * (W[0] * (1 - 0.35 * fp) - FP.roof * roof), 'ZXY'); b.position.x += s * FP.x * roof; b.position.y += 0.07 * p.sh + FP.y * roof; b.position.z += FP.z * roof; fk(S.chestP, S.chestQ, b, WPV[0], WQ[0]);
    b = B['we' + k]; b.rotation.set(FP.hp * roof, s * FE * fw, s * el); fk(WPV[0], WQ[0], b, WPV[1], WQ[1]);
    b = B['ww' + k]; b.rotation.set(FP.hr * roof, s * FW * ft, s * wr); b.position.y -= 0.020 * ft; fk(WPV[1], WQ[1], b, WPV[2], WQ[2]);
    // ---- 每條羽毛鏈：量它在空氣裡怎麼動 → 該彎多少 → 彈簧追過去。往下拍時空氣把羽尖往上推，往上收時往下拖；停著的時候被重力往下帶、微微地飄 ----
    var T = N.t, cy = Math.cos(N.yaw), sy = Math.sin(N.yaw), rx = (N.vx * cy - N.vz * sy) / sz, ry = N.vy / sz, rz = (N.vx * sy + N.vz * cy) / sz + 5 * gust, fc = sm(0.35, 0.85, f), am = 0, at = 0, cv = p['c' + k] * fl * SOFT.curl, cup = SOFT.cup * sm(0.55, 0.05, f);
    for (c = 0; c < 10; c++) {
      var C = CHN[c], G = c < 1 ? 0 : c < 5 ? 1 : 2, i = c * 9, y = YW[c] = s * (YF[c] * (c < 1 ? f : c < 5 ? fw : ft) + (c < 1 ? 0 : c < 5 ? 0.05 * n * (c - 2.5) : -n * (c - 6) * 0.075) * fl + (FP.d0 * DIN[c] + (c > 4 ? FP.d1 : 0)) * fc), D = X[c];
      WD.copy(D.dir).applyAxisAngle(UPV, y); WS1.set(D.side.x * s, 0, D.side.z * s).applyAxisAngle(UPV, y); WC.copy(O[c]).addScaledVector(WD, 0.62 * C.L).applyQuaternion(WQ[G]).add(WPV[G]); WD.applyQuaternion(WQ[G]); WS1.applyQuaternion(WQ[G]); WN.set(0, 1, 0).applyQuaternion(WQ[G]);
      if (first) WV.set(0, 0, 0); else WV.set((WC.x - A[i + 6]) / dt, (WC.y - A[i + 7]) / dt, (WC.z - A[i + 8]) / dt); A[i + 6] = WC.x; A[i + 7] = WC.y; A[i + 8] = WC.z; if (WV.lengthSq() > 900) WV.setLength(30); WV.x += rx; WV.y += ry; WV.z += rz;
      var vn = WV.dot(WN), st = Math.min(12, Math.max(0, -WV.dot(WD))), air = -SOFT.air * vn / (1 + 0.10 * Math.abs(vn)) * (1 - 0.7 * fc) * (vn > 0 ? SOFT.up : 1), pr = c > 4 ? 1 : 0, ph = T * (10.5 + 1.5 * pr) - c * 0.75 + (s > 0 ? 1.7 : 0), fa = (SOFT.flut * st + 4 * SOFT.flut * gust) * (1 - 0.6 * fc) * (pr ? 0.6 : 1), lz = T * 1.35 - c * 0.42 + (s > 0 ? 2.1 : 0), br = SOFT.sway * (1 - 0.35 * fc);
      var gm = -SOFT.grav * (WN.y - 0.45) * (pr ? 0.4 : 1), tm = air * (pr ? 0.7 : 1) + gm + fa * Math.sin(ph) + br * wob(lz) + cv * CURM[c] * 0.8, tt = 1.45 * air * (pr ? 0.8 : 1) + 1.5 * gm + 1.8 * fa * Math.sin(ph - 1.1) + 2.2 * br * wob(lz - 0.9) + cv * CURM[c] * 0.6, tl = SG.clamp(-0.16 * WS1.y - 0.014 * WV.dot(WS1), -0.16, 0.16) * (1 - 0.8 * fc) * (pr ? 0.3 : 1);
      if (first) { A[i] = tm; A[i + 2] = tt; A[i + 4] = tl; A[i + 1] = A[i + 3] = A[i + 5] = 0; }
      else { spring(A, i, tm, pr ? 20 : 14, 0.55, dt); spring(A, i + 2, tt + 0.6 * (tm - A[i]), pr ? 15 : 9.5, 0.42, dt); spring(A, i + 4, tl, 8, 0.45, dt); }
      HM[c] = SG.clamp(A[i] + CUP[1][c] * cup, -0.6, 0.6) * KMT[0][c]; HT[c] = SG.clamp(A[i + 2] + CUP[2][c] * cup, -0.8, 0.8) * KMT[1][c]; am += HM[c] / 10; at += HT[c] / 10;
      HR[c] = 0.45 * air * fl + cv * CURL[c] + CUP[0][c] * cup;
    }
    // 隔壁的羽毛不能差太多；收起來的時候整疊一起動，而且上面的永遠在上面
    for (j = 0; j < 2 + 8 * f; j++) { even(HM); even(HT); even(HR); }
    near(HM, 5, 10); near(HT, 5, 10); near(HR, 5, 10); near(HM, 0, 5); near(HT, 0, 5);
    for (c = 0; c < 10; c++) { HM[c] = lerp(HM[c], am * 0.25, 0.95 * fc); HT[c] = lerp(HT[c], at * 0.25, 0.95 * fc); HR[c] *= 1 - 0.95 * fc; }
    // 手肘、手腕兩邊是兩個不同的翼面：張開時照圓弧貼（joint），收起來時靠近關節的羽毛各往對面那個面偏一點（tilt）
    JP.fill(0);
    for (c = 0; c < 10; c++) {
      var ag = CHN[c].beta * D2R + s * YW[c], sg = 1 - fc, R0 = CHN[c].root;
      if (c < 5) joint(c, el * sg, SOFT.m0, R0[0] - WP[1][0], R0[2] - WP[1][2], c < 1 ? -FE * fw : 0, ag - (c < 1 ? FE * fw : 0), c < 1 ? 0 : 1);
      if (c > 0) joint(c, wr * sg, SOFT.m1, R0[0] - WP[2][0], R0[2] - WP[2][2], c < 5 ? -FW * ft : 0, ag - (c < 5 ? FW * ft : 0), c < 5 ? 0 : 1);
    }
    tilt(0, B['we' + k].quaternion); tilt(2, B['ww' + k].quaternion);
    for (c = 0; c < 10; c++) FF[c] = sm(SOFT.f0, SOFT.f1, c < 1 ? f : c < 5 ? fw : ft);
    // 每根羽毛側轉多少才會跟左右兩根接成同一個面（RC：羽根、羽中、羽尖三段）
    var aE = FE * fw, aW = FW * ft + aE, xW = WE[0] + Math.cos(aE) * WH[0] + Math.sin(aE) * WH[1], zW = WE[1] - Math.sin(aE) * WH[0] + Math.cos(aE) * WH[1];
    for (c = 0; c < 10; c++) { var R1 = CHN[c].root, g0 = c < 1 ? 0 : c < 5 ? aE : aW, P0 = WP[c < 1 ? 0 : c < 5 ? 1 : 2], ex = R1[0] - P0[0], ez = R1[2] - P0[2], an = CHN[c].beta * D2R + s * YW[c] + g0; j = c * 5; PF[j] = (c < 1 ? 0 : c < 5 ? WE[0] : xW) + Math.cos(g0) * ex + Math.sin(g0) * ez; PF[j + 1] = (c < 1 ? 0 : c < 5 ? WE[1] : zW) - Math.sin(g0) * ex + Math.cos(g0) * ez; PF[j + 2] = Math.cos(an); PF[j + 3] = -Math.sin(an); }
    for (c = 0; c < 10; c++) for (j = 0; j < 3; j++) {
      var a0 = Math.max(0, c - 1) * 5, b0 = Math.min(9, c + 1) * 5, r = RB[j] * CHN[c].L, gp = -(PF[b0] - PF[a0] + r * (PF[b0 + 2] - PF[a0 + 2])) * PF[c * 5 + 3] + (PF[b0 + 1] - PF[a0 + 1] + r * (PF[b0 + 3] - PF[a0 + 3])) * PF[c * 5 + 2];
      RC[c * 3 + j] = SG.clamp((lift(b0 / 5, r) - lift(a0 / 5, r)) / Math.max(0.10, gp) * SOFT.roll, -0.7, 0.7) * (1 - fc);
    }
    for (c = 0; c < 10; c++) { var ro = REST[c].out - 0.12, cw = FP.cr * Math.max(0, ro) * fc; hug(c, HG); HGM[c] = HG[1] * fc; HGT[c] = HG[2] * fc; b = B[CTL[c] + k]; b.position.y += JP[c * 7]; b.position.y -= 0.0085 * (c - 3) * fc + 0.5 * cw * Math.max(0, ro) - HG[3] * fc; bendQ(b.quaternion, YW[c], X[c], HR[c] + JP[c * 7 + 1] + HG[0] * fc + FLAT[c] * (c < 5 ? 0.36 : 0.5) * FF[c], -s * (RC[c * 3] + JP[c * 7 + 4] - cw)); if (TLW[c] * fc > 0.001) b.quaternion.premultiply(QN.set(0, 0, 0, 1).slerp(TLQ[TLS[c]], TLW[c] * fc)); }
    for (j = 0; j < 8; j++) { c = j < 5 ? j : 5 + (j - 5) * 2; var mid = B[(j < 5 ? 'xm' + j : 'q' + (j - 5)) + k], tip = B[(j < 5 ? 'xe' + j : 'r' + (j - 5)) + k], la = -s * A[c * 9 + 4]; bendQ(mid.quaternion, la * 0.5, X[c], HM[c] + JP[c * 7 + 2] + HGM[c] + FLAT[c] * FF[c] * (c < 5 ? 0.8 : 0.75), -s * (RC[c * 3 + 1] - RC[c * 3] + JP[c * 7 + 5] - JP[c * 7 + 4])); bendQ(tip.quaternion, la * 0.7, X[c], HT[c] + JP[c * 7 + 3] + HGT[c] + FLAT[c] * FF[c] * 0.55, -s * (RC[c * 3 + 2] - RC[c * 3 + 1] + JP[c * 7 + 6] - JP[c * 7 + 5])); }
    BQS.copy(S.spineQ).invert(); BQH.copy(S.hipsQ).invert();
    if (fc < 0.98) rest3(B, k, s, X, 1 - fc); // 讓開身體的那一下慢慢過去：最深的那一點換成別根羽毛時，方向會突然不一樣
    var RQ = N['rq' + k] || (N['rq' + k] = new Q4()), wq = B['wa' + k].quaternion; QR0.copy(wq); if (fc > 0.02) ride(B, k, X, fc);
    if (first) { if (N.first) RQ.copy(wq).multiply(QN.copy(QR0).invert()); } else RQ.slerp(wq.multiply(QN.copy(QR0).invert()), 1 - Math.exp(-24 * dt)); wq.copy(QR0).premultiply(RQ);
  }

  /* ---------- 尾巴、袋子、流蘇：被身體拖著走的東西。H = 骨盆在自己座標裡的加速度與速度（公尺、模型尺寸） ---------- */
  /* ---------- 尾巴：真的一束毛。尾骨那兩節有肌肉（舉尾、左右甩），後面全是毛：只有重量、慣性、風阻，被尾骨甩著走，一節拖一節。
   * 跟守財奴的鐵鍊一樣一節一根骨頭：中間一條 8 節（前兩節是尾骨）、左右各一條 5 節（掛在尾骨末端），輕重不同，甩起來會散開、停下來再收攏。
   * 在世界座標裡算（身體怎麼跑、怎麼轉、怎麼人立，毛自己會被甩出去）；碰到臀部、兩條後腿、袋子、地面會被擋開 ---------- */
  var HAIR = { drag: 0.42, stiff: 3.6, damp: 3.0, coh: 6.0, spread: 0.17, breeze: 0.5, flut: 0.30 };              // 風阻、硬度、阻尼、旁邊兩束靠攏的力量、最多散開多遠、微風、迎風的抖動
  /* 三條鏈：n = 幾節、at = 從中間那條的第幾個點開始、x = 往旁邊多遠、w = 風阻、k = 硬度的倍數 */
  var STR = [{ n: 8, at: 0, x: 0, w: 1, k: 1, r: [0.06, 0.08, 0.10, 0.105, 0.105, 0.09, 0.07, 0.045] }, { n: 5, at: 2, x: -0.075, w: 1.22, k: 0.75, r: [0.065, 0.065, 0.065, 0.055, 0.035] }, { n: 5, at: 2, x: 0.075, w: 0.86, k: 1.15, r: [0.065, 0.065, 0.065, 0.055, 0.035] }];
  var BEND = [1, 0.72, 0.82, 0.88, 0.915, 0.92, 0.92, 0.91];             // 每一節最多彎多少（cos）
  var CAPN = 11, CAPA = [], CAPB = [], CAPR = [0.30, 0.30, 0.17, 0.105, 0.065, 0.095, 0.17, 0.105, 0.065, 0.095, 0.15]; for (var ci = 0; ci < CAPN; ci++) { CAPA.push(new V3()); CAPB.push(new V3()); }
  var GE = new THREE.Euler(), GQ = new Q4(), GQI = new Q4(), T1 = new V3(), T2 = new V3(), T3 = new V3(), T4 = new V3(), T5 = new V3(), TRT = new V3(), WND = new V3(), HQW = new Q4(), HPW = new V3();
  function toWorld(v, m, sz) { return v.applyQuaternion(GQ).addScaledVector(T5.set(m.x || 0, m.y || 0, m.z || 0), 1 / sz); }
  /* 臀部兩側、兩條後腿（大腿、小腿、管骨、蹄） → 膠囊 */
  function capsules(B, m, sz) {
    var o = 0;
    [-1, 1].forEach(function (s) { var a = CAPA[o], b = CAPB[o]; toWorld(a.set(s * 0.17, 1.62 - BP.hips[1], -1.07 - BP.hips[2]).applyQuaternion(S.hipsQ).add(S.hipsP), m, sz); toWorld(b.set(s * 0.18, 1.22 - BP.hips[1], -1.02 - BP.hips[2]).applyQuaternion(S.hipsQ).add(S.hipsP), m, sz); o++; });
    ['L', 'R'].forEach(function (k) {
      var pp = S.hipsP, pq = S.hipsQ, i, P = CPV, Q = CPQ, n = ['hp', 'st', 'hk', 'fl', 'hf'];
      for (i = 0; i < 5; i++) { fk(pp, pq, B[n[i] + k], P[i], Q[i]); pp = P[i]; pq = Q[i]; }
      for (i = 0; i < 4; i++) { toWorld(CAPA[o].copy(P[i]), m, sz); toWorld(CAPB[o].copy(P[i + 1]), m, sz); o++; }
    });
    toWorld(CAPA[o].set(0, 1.74 - BP.hips[1], -1.12 - BP.hips[2]).applyQuaternion(S.hipsQ).add(S.hipsP), m, sz); toWorld(CAPB[o].set(0, 1.74 - BP.hips[1], -0.7 - BP.hips[2]).applyQuaternion(S.hipsQ).add(S.hipsP), m, sz);
  }
  var CPV = [], CPQ = []; for (ci = 0; ci < 5; ci++) { CPV.push(new V3()); CPQ.push(new Q4()); }
  /* 把一點推出所有膠囊與地面；回傳有沒有碰到 */
  function shove(P, r, from) {
    var i, hit = false; for (i = from; i < CAPN; i++) {
      T1.subVectors(CAPB[i], CAPA[i]); T2.subVectors(P, CAPA[i]); var t = SG.clamp(T2.dot(T1) / Math.max(1e-6, T1.lengthSq()), 0, 1); T2.addScaledVector(T1, -t); var d = T2.length(), R = CAPR[i] + r;
      if (d < R) { if (d < 1e-4) T2.copy(TRT).negate(); else T2.multiplyScalar(1 / d); P.addScaledVector(T2, R - d); hit = true; }
    }
    if (P.y < r * 0.6) { P.y = r * 0.6; hit = true; } return hit;
  }
  function tailDir(i, p, out) { var a = TL0[i] + SG.clamp(p.tp, -0.4, 1.45) * (i ? 1 : 0.75), w = p.tw * (i ? 1.15 : 0.8); return out.set(Math.sin(w), -Math.cos(a) * Math.cos(w), -Math.sin(a) * Math.cos(w)); }
  function tailPose(B, m, N, p, gust, inst) {
    var dt = N.step, sz = m.size || 1, H = N.hair, c, i, j, q, T = N.t, C, P, V;
    GE.copy(inst.group.rotation); GE.y = N.yaw; GQ.setFromEuler(GE); GQI.copy(GQ).invert(); HQW.copy(GQ).multiply(S.hipsQ);
    fk(S.hipsP, S.hipsQ, B.tz0, AV, QT); toWorld(HPW.copy(AV), m, sz); TRT.set(0, 0, 1).applyQuaternion(HQW); capsules(B, m, sz);
    if (!H) { H = N.hair = STR.map(function (C) { var a = { p: [], v: [] }; for (var i = 0; i <= C.n; i++) { a.p.push(new V3()); a.v.push(new V3()); } return a; }); H.root = new V3(); H.fresh = true; }
    var fresh = H.fresh || N.first || H.root.distanceToSquared(HPW) > 6; H.fresh = false;
    if (fresh) for (c = 0; c < 3; c++) { C = STR[c]; P = H[c].p; for (i = 0; i <= C.n; i++) { H[c].v[i].set(0, 0, 0); if (!i) P[0].copy(c ? H[0].p[C.at] : HPW).addScaledVector(T3.set(1, 0, 0).applyQuaternion(HQW), C.x); else P[i].copy(P[i - 1]).addScaledVector(i + C.at < 3 ? tailDir(i - 1 + C.at, p, T3).applyQuaternion(HQW) : T3.copy(TDIR[i - 1 + C.at]).applyQuaternion(GQ), TLL[i - 1 + C.at]); } }
    if (dt > 0) {
      var n = Math.max(1, Math.ceil(dt / 0.0112)), h = dt / n, s, k, vf = Math.hypot(N.vx, N.vz) / sz;
      T4.copy(H.root); if (fresh) T4.copy(HPW);
      for (s = 1; s <= n; s++) {
        H[0].p[0].lerpVectors(T4, HPW, s / n); var tm = T - dt + h * s;
        // 風：迎面的強風（gust）加上一點點亂流
        WND.set(0, 0, -7.5 * gust * (1 + 0.35 * wob(tm * 6.1))).applyQuaternion(GQ); WND.x += HAIR.breeze * wob(tm * 0.9); WND.z += HAIR.breeze * wob(tm * 0.73 + 2); if (gust) WND.y += 1.6 * gust * wob(tm * 7.7 + 1);
        for (c = 0; c < 3; c++) {
          C = STR[c]; P = H[c].p; V = H[c].v; if (c) P[0].copy(H[0].p[C.at]).addScaledVector(T3.set(1, 0, 0).applyQuaternion(HQW), C.x * 0.8);
          for (i = 1; i <= C.n; i++) {
            j = i - 1 + C.at; var L = TLL[j], X = P[i], v = V[i], tail01 = (j + 1) / 8;
            T3.copy(X); // 走這一步之前的位置
            v.y -= 9.8 * h;
            T1.subVectors(WND, v); var sp = T1.length(); v.addScaledVector(T1, SG.clamp(HAIR.drag * C.w * (0.55 + 0.75 * tail01) * sp * h, 0, 0.5));
            var fv = HAIR.flut * Math.min(sp, 12) * tail01 * h * 4; v.x += fv * Math.sin(tm * 13 - j * 1.35 + c * 2.1); v.y += 0.7 * fv * Math.sin(tm * 10.3 - j * 1.1 + c * 1.3 + 1); v.z += 0.6 * fv * Math.sin(tm * 11.7 - j * 1.2 + c * 0.7 + 2);
            // 想待的位置：尾骨 = 肌肉指定的方向（硬），毛 = 順著上一節（很軟）
            if (j < 2) { tailDir(j, p, T1).applyQuaternion(HQW); k = j ? 11 : 24; } else { T1.subVectors(P[i - 1], i > 1 ? P[i - 2] : H[0].p[1]).normalize(); if (j === 2) T1.lerp(T2.set(0, -1, 0), 0.35).normalize(); k = HAIR.stiff * C.k * (1.25 - 0.5 * tail01); }
            T1.multiplyScalar(L).add(P[i - 1]).sub(X); v.addScaledVector(T1, k * k * h); T2.subVectors(v, V[i - 1]); v.addScaledVector(T2, -Math.min(0.6, (j < 2 ? 1.5 * k : HAIR.damp) * h));
            if (c) { T1.copy(H[0].p[i + C.at]).addScaledVector(T2.set(1, 0, 0).applyQuaternion(HQW), C.x * (1 + 0.5 * tail01)).sub(X); v.addScaledVector(T1, HAIR.coh * HAIR.coh * h); }
            X.addScaledVector(v, h);
            for (q = 0; q < 2; q++) {
              if (j > 0) { var ht = shove(X, C.r[i - 1], 0); if (j > 1) { T5.copy(X).add(P[i - 1]).multiplyScalar(0.5); TRT.copy(T5); if (shove(T5, C.r[i - 1], 0)) { X.addScaledVector(T5.sub(TRT), 1.3); ht = true; } TRT.set(0, 0, 1).applyQuaternion(HQW); } if (ht && !q) v.multiplyScalar(0.985); }
              if (c) { T1.subVectors(X, H[0].p[i + C.at]); var ds = T1.length(), mx = HAIR.spread * (0.6 + 0.6 * tail01); if (ds > mx) X.addScaledVector(T1, mx / ds - 1); }
              T1.subVectors(X, P[i - 1]); T1.multiplyScalar(1 / Math.max(1e-5, T1.length()));
              if (j > 0) { T2.subVectors(P[i - 1], i > 1 ? P[i - 2] : H[0].p[1]).normalize(); var cs = T1.dot(T2), cm = BEND[j]; if (cs < cm) { T1.addScaledVector(T2, -cs); var sl = T1.length(); if (sl > 1e-4) T1.multiplyScalar(Math.sqrt(1 - cm * cm) / sl).addScaledVector(T2, cm); else T1.copy(T2); } }      // 一束毛不會像棍子一樣折斷：相鄰兩節最多彎這麼多
              X.copy(P[i - 1]).addScaledVector(T1, L);
              var fl = C.r[i - 1] * 0.6, dy = fl - P[i - 1].y; if (X.y < fl && dy > -L) { var hz = Math.hypot(T1.x, T1.z), gl = Math.sqrt(Math.max(0, L * L - dy * dy)); if (hz < 1e-3) { T1.copy(TRT).negate(); hz = Math.hypot(T1.x, T1.z) || 1; } X.set(P[i - 1].x + T1.x / hz * gl, fl, P[i - 1].z + T1.z / hz * gl); }                 // 碰到地：貼著地面滑，長度不變
            }
            T2.subVectors(X, T3).multiplyScalar(1 / h); if (T2.lengthSq() > 900) T2.setLength(30); v.copy(T2);
          }
        }
      }
    }
    H.root.copy(HPW);
    // 位置 → 骨頭的角度
    for (c = 0; c < 3; c++) {
      C = STR[c]; var pq = PQ[0].copy(c ? H.q2 : S.hipsQ); if (!H.q2) H.q2 = new Q4();
      for (i = 0; i < C.n; i++) {
        j = i + C.at; var bn = B[(c ? c < 2 ? 'va' : 'vb' : 'tz') + i];
        T1.subVectors(H[c].p[i + 1], H[c].p[i]).normalize().applyQuaternion(GQI).applyQuaternion(PQ[1].copy(pq).invert()); bn.quaternion.setFromUnitVectors(TDIR[j], T1); pq.multiply(bn.quaternion);
        if (!c && i === 1) H.q2.copy(pq);
      }
    }
  }
  function dangle(B, m, N, p, d, inst) {
    var dt = N.step, sz = m.size || 1, T = N.t, i, k, s, h, gust = d.gust || 0, cy = Math.cos(N.yaw), sy = Math.sin(N.yaw), first = N.first || dt <= 0;
    // 骨盆真正的速度（位置＋動作）→ 身體座標
    AP.set(0, 0, 0).add(S.hipsP); var gx = m.x / sz + AP.x * cy + AP.z * sy, gy = (m.y || 0) / sz + AP.y, gz = m.z / sz - AP.x * sy + AP.z * cy;
    if (first) { N.hp0.set(gx, gy, gz); N.hv.set(0, 0, 0); N.ax = N.ay = N.az = 0; }
    else {
      var ux = (gx - N.hp0.x) / dt, uy = (gy - N.hp0.y) / dt, uz = (gz - N.hp0.z) / dt; N.hp0.set(gx, gy, gz);
      if (ux * ux + uy * uy + uz * uz > 1600) { ux = N.hv.x; uy = N.hv.y; uz = N.hv.z; }
      var q = 1 - Math.exp(-22 * dt), nx = N.hv.x + (ux - N.hv.x) * q, ny = N.hv.y + (uy - N.hv.y) * q, nz = N.hv.z + (uz - N.hv.z) * q, ax = (nx - N.hv.x) / dt, ay = (ny - N.hv.y) / dt, az = (nz - N.hv.z) / dt; N.hv.set(nx, ny, nz);
      ax = SG.clamp(ax, -30, 30); ay = SG.clamp(ay, -30, 30); az = SG.clamp(az, -30, 30); N.ax = ax * cy - az * sy; N.az = ax * sy + az * cy; N.ay = ay;
    }
    var vf = N.hv.x * sy + N.hv.z * cy, vs = N.hv.x * cy - N.hv.z * sy, vy = N.hv.y, gp = inst.group.rotation.x + p.hp, gr = inst.group.rotation.z + p.hr;
    tailPose(B, m, N, p, gust, inst);
    // 袋子、流蘇：單擺，掛點往前衝它就往後甩
    var H = N.hang;
    for (s = -1; s <= 1; s += 2) {
      k = s < 0 ? 'L' : 'R'; var o = s < 0 ? 0 : 12, full = s < 0 ? (d.bagL === undefined ? 1 : d.bagL) : (d.bagR === undefined ? 1 : d.bagR), tx = SG.clamp(0.055 * N.az * (1.2 - 0.2 * full) - gp * 0.85, -0.7, 0.7), tz = -0.05 * N.ax - gr * 0.7;
      if (first) { H[o] = tx; H[o + 2] = tz; H[o + 4] = H[o + 8] = -gp; H[o + 6] = H[o + 10] = -gr; H[o + 1] = H[o + 3] = H[o + 5] = H[o + 7] = H[o + 9] = H[o + 11] = 0; }
      else { spring(H, o, tx, 8.5, 0.20, dt); spring(H, o + 2, tz, 8.5, 0.22, dt); spring(H, o + 4, 0.10 * N.az - gp + 0.5 * gust + 0.05 * vf, 11, 0.16, dt); spring(H, o + 6, -0.10 * N.ax - gr, 11, 0.16, dt); spring(H, o + 8, 0.10 * N.az - gp + 0.5 * gust + 0.05 * vf, 10, 0.15, dt); spring(H, o + 10, -0.10 * N.ax - gr, 10, 0.15, dt); }
      var bg = B['bg' + k], bb = B['bb' + k], bt = B['bt' + k], z = H[o + 2]; if (z * s < -0.02) z = -0.02 * s + (z + 0.02 * s) * 0.15;                       // 往身體那邊擺會被身體擋住
      if (H[o + 2] * s < -0.12) { H[o + 2] = -0.12 * s; H[o + 3] *= -0.3; }
      bg.rotation.set(SG.clamp(H[o], -0.6, 0.6), 0, z);
      if (first) { N.sq[s < 0 ? 0 : 2] = 0; N.sq[s < 0 ? 1 : 3] = 0; } else spring(N.sq, s < 0 ? 0 : 2, SG.clamp(N.ay * 0.010, -0.16, 0.16), 17, 0.25, dt);
      var q2 = N.sq[s < 0 ? 0 : 2], e = 1 - full; bb.scale.set((1 - 0.62 * e) * (1 + 0.5 * q2), (1 + 0.16 * e) * (1 - q2), (1 - 0.30 * e) * (1 + 0.5 * q2)); bb.position.y -= 0.05 * e + 0.05 * q2; bb.position.x -= s * 0.085 * e;
      bt.scale.setScalar(full < 0.02 ? 0.001 : 0.35 + 0.65 * full); bt.position.y -= 0.13 * e + 0.03 * q2; bt.position.x -= s * 0.03 * e;
      B['ta' + k].rotation.set(H[o + 4], 0, H[o + 6]); B['tb' + k].rotation.set(H[o + 8], 0, H[o + 10]);
    }
  }
  /* ---------- 鍊子怎麼動：每個關節是一個有重量的點，隔壁的距離固定。跟著身體的平移走（在跟著骨盆移動的座標裡算位置、速度是真正的速度，所以身體一衝、一停、一轉，鍊子就會甩），
   * 碰到身體（每個關節旁邊的那一小塊表面，跟著骨頭動）與袋子會被擋開、有摩擦。兩頭都掛著的是垂鍊，一頭的是吊鍊 ---------- */
  var CF = ['hips', 'spine', 'chest', 'gem', 'shL', 'shR', 'hpL', 'hpR', 'bgL', 'bgR', 'btL', 'btR'], CFI = {}, CM = new Float64Array(CF.length * 12), CQ = CF.map(function () { return new Q4(); }), CP = CF.map(function () { return new V3(); }), CREST = null;
  var CHP = { drag: 0.10, wind: 0.55, damp: 0.55, quad: 0.30, bend: 0.05, fric: 0.35, it: 4, vmax: 6.5 };              // 風阻、強風吹得動多少、阻尼、甩越快阻力越大、相鄰關節互相拖、碰到身體的摩擦、每一小步修幾次長度、最快甩多快
  CF.forEach(function (n, i) { CFI[n] = i; });
  /* 每條鍊子算之前先整理好：掛點與表面跟著哪幾根骨頭 */
  function chainSetup() {
    var bones = def.model.bones, rest = {}, up = {}; bones.forEach(function (b) { rest[b.name] = b.pos; up[b.name] = b.parent < 0 ? 'root' : bones[b.parent].name; }); CREST = CF.map(function (n) { return rest[n]; });
    var to = function (w) { var o = {}, t = 0; w.forEach(function (q) { var n = typeof q[0] === 'number' ? bones[q[0]].name : q[0], g = 0; while (CFI[n] === undefined && g++ < 40) { n = up[n]; if (!n || n === 'root') n = 'hips'; } o[CFI[n]] = (o[CFI[n]] || 0) + q[1]; t += q[1]; }); return Object.keys(o).map(function (k) { return [+k, o[k] / t]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2).map(function (q, i, A) { return [q[0], q[1] / A.reduce(function (s, e) { return s + e[1]; }, 0)]; }); };
    CHAINS.forEach(function (c) {
      c.fa = to(c.wa); c.fb = c.b ? to(c.wb) : null; c.pf = CFI[c.par]; c.fs = c.J.map(function (p, i) { if (c.bag) return [[c.pf, 1]]; return to(c.sk[i]); });
      c.rd = []; for (var i = 0; i < c.n; i++) c.rd.push(new V3().fromArray(norm(sub(c.J[i + 1], c.J[i]))));
      c.bn = c.rd.map(function (q, i) { return c.nm + i; }); c.side = c.k < 0 ? 0 : 1;
    });
  }
  function chainFrames(B, sz) {
    var i, p, q, r, e, o, s; fk(S.chestP, S.chestQ, B.gem, CP[3], CQ[3]); CP[0].copy(S.hipsP); CQ[0].copy(S.hipsQ); CP[1].copy(S.spineP); CQ[1].copy(S.spineQ); CP[2].copy(S.chestP); CQ[2].copy(S.chestQ);
    fk(S.chestP, S.chestQ, B.shL, CP[4], CQ[4]); fk(S.chestP, S.chestQ, B.shR, CP[5], CQ[5]); fk(S.hipsP, S.hipsQ, B.hpL, CP[6], CQ[6]); fk(S.hipsP, S.hipsQ, B.hpR, CP[7], CQ[7]);
    fk(S.hipsP, S.hipsQ, B.bgL, CP[8], CQ[8]); fk(S.hipsP, S.hipsQ, B.bgR, CP[9], CQ[9]); fk(CP[8], CQ[8], B.btL, CP[10], CQ[10]); fk(CP[9], CQ[9], B.btR, CP[11], CQ[11]);
    for (i = 0; i < CF.length; i++) {                      // → 骨盆為原點、世界方向的 3 × 4 矩陣（吃靜止姿勢的座標）
      p = CP[i].sub(AV2.copy(S.hipsP)).applyQuaternion(GQ); q = CQ[i].premultiply(GQ); r = CREST[i]; o = i * 12; s = i > 9 ? B[CF[i]].scale.x : 1;
      var x = q.x, y = q.y, z = q.z, w = q.w; CM[o] = (1 - 2 * (y * y + z * z)) * s; CM[o + 1] = 2 * (x * y - w * z) * s; CM[o + 2] = 2 * (x * z + w * y) * s; CM[o + 4] = 2 * (x * y + w * z) * s; CM[o + 5] = (1 - 2 * (x * x + z * z)) * s; CM[o + 6] = 2 * (y * z - w * x) * s; CM[o + 8] = 2 * (x * z - w * y) * s; CM[o + 9] = 2 * (y * z + w * x) * s; CM[o + 10] = (1 - 2 * (x * x + y * y)) * s;
      CM[o + 3] = p.x - CM[o] * r[0] - CM[o + 1] * r[1] - CM[o + 2] * r[2]; CM[o + 7] = p.y - CM[o + 4] * r[0] - CM[o + 5] * r[1] - CM[o + 6] * r[2]; CM[o + 11] = p.z - CM[o + 8] * r[0] - CM[o + 9] * r[1] - CM[o + 10] * r[2];
    }
  }
  function fit(X, a, b, L) { var x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], k = L / (Math.sqrt(x * x + y * y + z * z) || 1e-6); X[b] = X[a] + x * k; X[b + 1] = X[a + 1] + y * k; X[b + 2] = X[a + 2] + z * k; }        // b 放到離 a 剛好 L 的地方
  var AV2 = new V3(), CO = new Float64Array(3), CPL = new Float64Array(16 * 6), CX0 = new Float64Array(3);
  function cfAt(f, p, dir) {                            // 靜止姿勢的一點（dir = 1 時當方向）→ 現在在哪
    var x = 0, y = 0, z = 0, i, o, w, t = dir ? 0 : 1; for (i = 0; i < f.length; i++) { o = f[i][0] * 12; w = f[i][1]; x += w * (CM[o] * p[0] + CM[o + 1] * p[1] + CM[o + 2] * p[2] + t * CM[o + 3]); y += w * (CM[o + 4] * p[0] + CM[o + 5] * p[1] + CM[o + 6] * p[2] + t * CM[o + 7]); z += w * (CM[o + 8] * p[0] + CM[o + 9] * p[1] + CM[o + 10] * p[2] + t * CM[o + 11]); }
    CO[0] = x; CO[1] = y; CO[2] = z; return CO;
  }
  function chainPose(B, m, N, d, gust) {
    var dt = N.step, sz = m.size || 1, H = N.chn, ci, c, i, j, k, q, o, X, V, n, T = N.t; if (!CREST) chainSetup();
    chainFrames(B, sz); AV2.copy(S.hipsP); toWorld(AV2, m, sz); var wx = AV2.x, wy = AV2.y, wz = AV2.z;                       // 骨盆在世界的哪裡（模型尺寸）
    if (!H) { H = N.chn = CHAINS.map(function (c) { return { x: new Float64Array((c.n + 1) * 3), v: new Float64Array((c.n + 1) * 3), a: new Float64Array(6), tw: 0, tv: 0, bo: c.bn.map(function (q) { return B[q]; }) }; }); H.w = [wx, wy, wz]; H.fresh = true; }
    var ux = wx - H.w[0], uy = wy - H.w[1], uz = wz - H.w[2], fresh = H.fresh || N.first || ux * ux + uy * uy + uz * uz > 2.5; H.w[0] = wx; H.w[1] = wy; H.w[2] = wz; H.fresh = false;
    var ns = Math.max(1, Math.ceil(dt / 0.0112)), h = dt / ns, ivx = dt > 0 && !fresh ? ux / dt : 0, ivy = dt > 0 && !fresh ? uy / dt : 0, ivz = dt > 0 && !fresh ? uz / dt : 0, st, it;
    WND.set(0, 0, -7.5 * gust * (1 + 0.35 * wob(T * 6.1))).applyQuaternion(GQ); WND.x += 0.5 * wob(T * 0.9); WND.z += 0.5 * wob(T * 0.73 + 2); if (gust) WND.y += 1.4 * gust * wob(T * 7.7 + 1); var wnx = WND.x, wny = WND.y, wnz = WND.z, bd = CHP.bend, fr = CHP.fric * 0.5, wk = SG.clamp((CHP.drag + CHP.wind * gust) * h, 0, 0.4);
    for (ci = 0; ci < CHAINS.length; ci++) {
      c = CHAINS[ci]; var C = H[ci]; X = C.x; V = C.v; n = c.n; var A = C.a, L = c.L, two = !!c.b, last = two ? n - 1 : n, full = c.bag ? (c.side ? (d.bagR === undefined ? 1 : d.bagR) : (d.bagL === undefined ? 1 : d.bagL)) : 1, vis = c.bag ? (c.kind === 4 ? sm(0.48, 0.62, full) : sm(0.10, 0.24, full)) : 1;
      var a0x = A[0], a0y = A[1], a0z = A[2], b0x = A[3], b0y = A[4], b0z = A[5]; cfAt(c.fa, c.pa); A[0] = CO[0]; A[1] = CO[1]; A[2] = CO[2]; if (two) { cfAt(c.fb, c.b); A[3] = CO[0]; A[4] = CO[1]; A[5] = CO[2]; }
      if (fresh) { for (i = 0; i <= n; i++) { cfAt(c.fs[i], c.J[i]); X[i * 3] = CO[0]; X[i * 3 + 1] = CO[1]; X[i * 3 + 2] = CO[2]; V[i * 3] = V[i * 3 + 1] = V[i * 3 + 2] = 0; } a0x = A[0]; a0y = A[1]; a0z = A[2]; b0x = A[3]; b0y = A[4]; b0z = A[5]; C.tw = C.tv = 0; }
      if (!c.bag) for (i = 1; i <= last; i++) { o = i * 6; cfAt(c.fs[i], c.Z[i].s); CPL[o] = CO[0]; CPL[o + 1] = CO[1]; CPL[o + 2] = CO[2]; cfAt(c.fs[i], c.Z[i].n, 1); CPL[o + 3] = CO[0]; CPL[o + 4] = CO[1]; CPL[o + 5] = CO[2]; }
      else { q = CQ[c.pf]; var e1 = 1 - full, sq = N.sq[c.side * 2], bk = (1 - 0.46 * e1) * (1 + 0.5 * sq), bs = c.k, M0 = c.pf * 12, bx = CM[M0 + 3], by = CM[M0 + 7], bz = CM[M0 + 11]; }
      if (dt > 0 && vis > 0) for (st = 1; st <= ns; st++) {
        var f = st / ns; X[0] = a0x + (A[0] - a0x) * f; X[1] = a0y + (A[1] - a0y) * f; X[2] = a0z + (A[2] - a0z) * f; if (two) { o = n * 3; X[o] = b0x + (A[3] - b0x) * f; X[o + 1] = b0y + (A[4] - b0y) * f; X[o + 2] = b0z + (A[5] - b0z) * f; }
        V[0] = (A[0] - a0x) / dt + ivx; V[1] = (A[1] - a0y) / dt + ivy; V[2] = (A[2] - a0z) / dt + ivz;
        var O = C.o || (C.o = new Float64Array((n + 1) * 3)); for (i = 0; i < O.length; i++) O[i] = X[i];
        for (i = 1; i <= last; i++) {
          o = i * 3; V[o + 1] -= 9.8 * h; var dk = Math.min(0.5, (CHP.damp + CHP.quad * (Math.abs(V[o] - ivx) + Math.abs(V[o + 1] - ivy) + Math.abs(V[o + 2] - ivz))) * h); var vx = V[o], vy = V[o + 1], vz = V[o + 2]; vx += (ivx - vx) * dk + (wnx - vx) * wk; vy += (ivy - vy) * dk + (wny - vy) * wk; vz += (ivz - vz) * dk + (wnz - vz) * wk;
          if (i < last) { vx += (0.5 * (V[o - 3] + V[o + 3]) - vx) * bd; vy += (0.5 * (V[o - 2] + V[o + 4]) - vy) * bd; vz += (0.5 * (V[o - 1] + V[o + 5]) - vz) * bd; } V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; X[o] += (vx - ivx) * h; X[o + 1] += (vy - ivy) * h; X[o + 2] += (vz - ivz) * h;
        }
        for (it = 0; it < CHP.it; it++) {
          for (i = 1; i <= n; i++) {
            o = i * 3; var dx = X[o] - X[o - 3], dy = X[o + 1] - X[o - 2], dz = X[o + 2] - X[o - 1], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, w0 = i > 1 ? 1 : 0, w1 = i > last ? 0 : 1; if (!w0 && !w1) continue;
            var g = (l - L) / (l * (w0 + w1)); X[o - 3] += dx * g * w0; X[o - 2] += dy * g * w0; X[o - 1] += dz * g * w0; X[o] -= dx * g * w1; X[o + 1] -= dy * g * w1; X[o + 2] -= dz * g * w1;
          }
          if (it & 1) for (i = 1; i <= last; i++) {
            o = i * 3; var R = c.r + (c.coin && i === n ? 0.012 : 0), nx, ny, nz, dp;
            if (!c.bag) { k = i * 6; nx = CPL[k + 3]; ny = CPL[k + 4]; nz = CPL[k + 5]; dp = R - ((X[o] - CPL[k]) * nx + (X[o + 1] - CPL[k + 1]) * ny + (X[o + 2] - CPL[k + 2]) * nz); if (dp <= 0) continue; }
            else {                                         // 換到袋子的座標（靜止姿勢），看離中軸多遠
              var px = X[o] - bx, py = X[o + 1] - by, pz = X[o + 2] - bz, lx = CM[M0] * px + CM[M0 + 4] * py + CM[M0 + 8] * pz, ly = CM[M0 + 1] * px + CM[M0 + 5] * py + CM[M0 + 9] * pz, lz = CM[M0 + 2] * px + CM[M0 + 6] * py + CM[M0 + 10] * pz;
              var rx = (lx - bs * (BAG.c[0] - 0.02)) * bs, rz = lz - BAG.c[2]; var rm = 0.046 + 0.075 * sm(1.55, 1.66, ly); if (rx < rm) { dp = (rm - rx) * bs; X[o] += CM[M0] * dp; X[o + 1] += CM[M0 + 4] * dp; X[o + 2] += CM[M0 + 8] * dp; rx = rm; } if (ly < 1.4) ly = 1.34 + (ly - 1.34 + 0.05 * sq) / (1 - sq);
              var hr = Math.sqrt(rx * rx + rz * rz) || 1e-5; if (hr > BMAX * bk + R) continue; var an = Math.atan2(rz, rx), rb = bagR(ly, an); if (!rb) continue; rb *= bk; dp = rb + R - hr; if (dp <= 0) continue;
              var sl = (bagR(ly - 0.04, an) * bk - rb) / 0.04; sl = SG.clamp(sl, -1.5, 1.5); var nl = Math.sqrt(1 + sl * sl); dp /= nl; rx = rx / hr / nl * bs; rz = rz / hr / nl; var ry = sl / nl;        // 往下越寬的地方，表面朝上
              nx = CM[M0] * rx + CM[M0 + 1] * ry + CM[M0 + 2] * rz; ny = CM[M0 + 4] * rx + CM[M0 + 5] * ry + CM[M0 + 6] * rz; nz = CM[M0 + 8] * rx + CM[M0 + 9] * ry + CM[M0 + 10] * rz;
            }
            X[o] += nx * dp; X[o + 1] += ny * dp; X[o + 2] += nz * dp;
            var mx = X[o] - O[o], my = X[o + 1] - O[o + 1], mz = X[o + 2] - O[o + 2], mn = mx * nx + my * ny + mz * nz; X[o] -= (mx - mn * nx) * fr; X[o + 1] -= (my - mn * ny) * fr; X[o + 2] -= (mz - mn * nz) * fr;
          }
        }
        for (it = 0; it < (two ? 3 : 1); it++) { if (two) for (i = n - 1; i > 0; i--) fit(X, i * 3 + 3, i * 3, L); for (i = 1; i <= last; i++) fit(X, i * 3 - 3, i * 3, L); }
        for (i = 1; i <= last; i++) { o = i * 3; V[o] = (X[o] - O[o]) / h + ivx; V[o + 1] = (X[o + 1] - O[o + 1]) / h + ivy; V[o + 2] = (X[o + 2] - O[o + 2]) / h + ivz; var qx = V[o] - ivx, qy = V[o + 1] - ivy, qz = V[o + 2] - ivz, vr = qx * qx + qy * qy + qz * qz; if (vr > CHP.vmax * CHP.vmax) { vr = CHP.vmax / Math.sqrt(vr); V[o] = ivx + (V[o] - ivx) * vr; V[o + 1] = ivy + (V[o + 1] - ivy) * vr; V[o + 2] = ivz + (V[o + 2] - ivz) * vr; } }
        if (c.coin) { o = n * 3; var sw2 = (V[o] - ivx) * CM[c.pf * 12] + (V[o + 2] - ivz) * CM[c.pf * 12 + 8]; C.tv += (-90 * C.tw - 1.6 * C.tv + 26 * SG.clamp(sw2, -2, 2)) * h; C.tw = SG.clamp(C.tw + C.tv * h, -0.7, 0.7); }                     // 金幣會自己左右轉，轉到就閃一下
      }
      // 位置 → 骨頭
      q = CQI.copy(CQ[c.pf]).invert(); var pp = CP[c.pf];
      for (i = 0; i < n; i++) {
        var bn = C.bo[i]; o = i * 3; if (vis < 0.01) { bn.scale.setScalar(0.001); continue; }
        T1.set(X[o] - pp.x, X[o + 1] - pp.y, X[o + 2] - pp.z).applyQuaternion(q); if (vis < 1) { T2.set(A[0] - pp.x, A[1] - pp.y, A[2] - pp.z).applyQuaternion(q); T1.lerpVectors(T2, T1, vis); bn.scale.setScalar(vis); } bn.position.copy(T1);
        T2.set(X[o + 3] - X[o], X[o + 4] - X[o + 1], X[o + 5] - X[o + 2]).normalize().applyQuaternion(q); bn.quaternion.setFromUnitVectors(c.rd[i], T2); if (c.coin && i === n - 1) bn.quaternion.premultiply(QT2.setFromAxisAngle(T2, C.tw));
      }
    }
  }
  var CQI = new Q4(), QT2 = new Q4();
  /* 脖子的羽毛：彎的那一側被擠得蓬起來、另一側貼平；急停時慢半拍再晃回來；隨呼吸有一道波往下傳，迎風時輕輕打顫。
   * 平靜的時候隔一陣子會抖一次毛（猛禽真的會這樣）。H = 上下兩圈 × 前後左右，每一塊一個彈簧 */
  var HKD = [[0, 0, 1], [0, 0, -1], [-1, 0, 0], [1, 0, 0]];
  function hacklePose(B, N, O, rf, gust, rage, dt) {
    var H = N.hk || (N.hk = { v: new Float32Array(16), wait: 5 + 6 * hsh(N.seed * 13), t: 9 }), T = N.t, r, q, i = 0, calm = c01(1 - 2.2 * rage) * c01(1 - 2 * gust);
    if (dt > 0) { H.t += dt; H.wait -= dt * (N.key === 'walk' || N.key === 'stance' ? calm : 0); if (H.wait < 0) { H.wait = 8 + 9 * hsh(Math.floor(T * 5)); H.t = 0; } }
    var sh = env(0, 0.22, 0.75, 1.25, H.t) * calm, x = 0.55 * O.nw - O.nr;
    for (r = 0; r < 2; r++) {
      var pit = r ? O.n3 : O.n2 + 0.4 * O.n1, vp = SG.clamp(N.npv * 0.010, -0.05, 0.05), vy = SG.clamp(N.nyv * 0.012, -0.05, 0.05);
      for (q = 0; q < 4; q++, i += 2) {
        var bend = q === 0 ? pit : q === 1 ? -pit : q === 2 ? -x : x, lag = q === 0 ? -vp : q === 1 ? vp : q === 2 ? vy : -vy;
        var to = 0.050 * SG.clamp(bend, -0.2, 0.8) + 0.9 * lag + 0.007 * Math.sin(T * 1.9 - r * -0.9 + q * 0.5) + (0.010 * gust + 0.003 * rage) * Math.sin(T * 23 + q * 1.9 + r * 1.2) + sh * (0.030 + 0.016 * Math.sin(H.t * 46 + q * 1.57 + r * 0.8));
        if (N.first || dt <= 0) { H.v[i] = to; H.v[i + 1] = 0; } else spring(H.v, i, to, r ? 13 : 10, 0.36, dt);
        var b = B[HKB[r * 4 + q].n], k = SG.clamp(H.v[i], -0.010, 0.060); k *= 1.7; b.position.x += HKD[q][0] * k; b.position.y += 0.35 * k; b.position.z += HKD[q][2] * k;
      }
    }
  }
  /* 冠羽、臉頰羽：生氣、長嘯時整片豎起來、往兩旁張開；頭急停的時候慢半拍再晃回來 */
  function crestPose(B, N, rf, gust, ea, eb, fr) {
    var f = -0.30 * gust + 0.05 * Math.sin(N.t * 13) * gust + fr;
    B.crest.rotation.set(0.30 * rf + f + 1.2 * ea, 0.9 * eb, 0.5 * eb); B.crF.rotation.set(0.22 * rf + 0.6 * f + 0.7 * ea, 0.4 * eb, 0.3 * eb);
    B.ckL.rotation.set(0, 0.26 * rf - 0.10 * gust + 0.5 * eb, 0); B.ckR.rotation.set(0, -0.26 * rf + 0.10 * gust + 0.5 * eb, 0);
  }
  /* 猛禽的頭很穩：身體在下面晃，頭盡量停在（跟著前進的）同一個高度、同一條線上。量出頭被身體帶偏多少，用脖子補回來 */
  var NP = [new V3(), new V3(), new V3(), new V3()], NQ = [new Q4(), new Q4(), new Q4(), new Q4()], NB = ['n1', 'n2', 'n3', 'head'];
  function steady(N, B, O, k, dt) {
    var i, pp = S.chestP, pq = S.chestQ, H = N.hs, w = 0.9 * k; N.hw += (w - N.hw) * (1 - Math.exp(-4 * dt));
    B.n1.rotation.set(O.n1, O.nw * 0.36, O.nr * 0.4, 'YXZ'); B.n2.rotation.set(O.n2, O.nw * 0.36, O.nr * 0.35, 'YXZ'); B.n3.rotation.set(O.n3, O.nw * 0.28, O.nr * 0.25, 'YXZ');
    for (i = 0; i < 4; i++) { fk(pp, pq, B[NB[i]], NP[i], NQ[i]); pp = NP[i]; pq = NQ[i]; }
    var P = NP[3]; if (N.first || dt <= 0) { H.copy(P); return; }
    H.lerp(P, 1 - Math.exp(-(0.9 + 45 * Math.max(0, H.distanceTo(P) - 0.09)) * dt)); if (N.hw < 0.01) return;
    var ex = soft(H.x - P.x) * N.hw, ey = soft(H.y - P.y) * N.hw, ez = soft(H.z - P.z) * N.hw, y1 = P.y - NP[0].y, z1 = P.z - NP[0].z, y2 = P.y - NP[1].y, z2 = P.z - NP[1].z, y3 = P.y - NP[2].y, z3 = P.z - NP[2].z;
    var a = z1 * z1 + z2 * z2 + z3 * z3 + 0.01, b = -(z1 * y1 + z2 * y2 + z3 * y3), c = y1 * y1 + y2 * y2 + y3 * y3 + 0.01, D = a * c - b * b, u = (c * ey - b * ez) / D, v = (a * ez - b * ey) / D;                    // 三節脖子一起分攤（阻尼最小平方）
    O.n1 += SG.clamp(-z1 * u + y1 * v, -0.2, 0.2); O.n2 += SG.clamp(-z2 * u + y2 * v, -0.2, 0.2); O.n3 += SG.clamp(-z3 * u + y3 * v, -0.25, 0.25);
    O.nw += SG.clamp(ex / Math.max(0.3, 0.7 * z1), -0.2, 0.2);
  }
  function soft(x) { return x / (1 + Math.abs(x) * 3); }
  /* 肉：每一節都是有重量的。跟著動作走的時候不會慢（目標的速度也一起追，出手的時間點不變），急停的時候會多晃一下再穩住；從骨盆往頭越來越鬆，所以是一節追一節。
   * [哪個欄位, 多快, 多穩, 踩地／搧翅的力道傳過來多少] */
  var FLESH = [['hx', 13, 0.60], ['hy', 19, 0.50], ['hz', 17, 0.60], ['hp', 19, 0.58], ['hw', 14, 0.60], ['hr', 13, 0.48], ['sp', 17, 0.52], ['sw', 14, 0.55], ['sr', 13, 0.50], ['cp', 16, 0.48], ['cw', 14, 0.50], ['cr', 12.5, 0.45], ['n1', 15, 0.48], ['n2', 13.5, 0.44], ['n3', 12.5, 0.42], ['nw', 14, 0.50], ['nr', 12, 0.45], ['hdp', 19, 0.52], ['hdr', 15, 0.48], ['ruff', 16, 0.38], ['sh', 14, 0.55]];
  var LOOSE = { gallop: 0.45, fly: 0.45, dive: 0.5, glide: 0.8, strike: 0.6, peck: 0.6, claw: 0.7, walk: 0.7, die: 0.35 };
  function flesh(N, O, key, dt) {
    var F = N.fs, i, n = FLESH.length, g, x, v, t, h, k, s, vt; if (!F) F = N.fs = new Float32Array(n * 3);
    if (N.first || dt <= 0) { if (N.first) for (i = 0; i < n; i++) { F[i * 3] = F[i * 3 + 2] = O[FLESH[i][0]]; F[i * 3 + 1] = 0; } else for (i = 0; i < n; i++) O[FLESH[i][0]] += (F[i * 3] - F[i * 3 + 2]) * N.lo; return; }
    N.lo += ((LOOSE[key] === undefined ? 1 : LOOSE[key]) - N.lo) * (1 - Math.exp(-6 * dt)); s = Math.max(1, Math.ceil(dt / 0.017)); h = dt / s;
    // 踩到地：往下沉一下、往那一側傾一點
    if (N.imp) { F[4] -= 0.11 * N.imp; F[28] -= 0.10 * N.imp; F[16] += 0.12 * N.impS; F[34] += 0.16 * N.impS; F[58] += 1.4 * N.imp; N.imp = N.impS = 0; }
    for (i = 0; i < n; i++) {
      g = FLESH[i]; t = O[g[0]]; vt = SG.clamp((t - F[i * 3 + 2]) / dt, -12, 12); x = F[i * 3]; v = F[i * 3 + 1]; for (k = 0; k < s; k++) { v += (g[1] * g[1] * (t - vt * (dt - h * (k + 1)) - x) + 2 * g[2] * g[1] * (vt - v)) * h; x += v * h; }
      F[i * 3] = x; F[i * 3 + 1] = v; F[i * 3 + 2] = t; O[g[0]] = t + (x - t) * N.lo;
    }
  }
  var ORD = [5, 3, 1, 4, 2, 0];                            // 卷軸消失的順序（sc0L sc1L sc2L sc0R sc1R sc2R 各在第幾個之後不見）：外側（後面）的先

  var XYZ = ['x', 'y', 'z'], GEMD = [0.20, 0.10, 0.10];
  function animate(inst, m, dt) {
    kit.reset(inst);
    var B = inst.bones, N = nerves(inst, m), D = m.data, d, i, n, k, key;
    N.step = D.frozen ? 0 : SG.clamp(m.show || D.duel ? Math.max(dt || 0, (m.t || 0) - N.last) : (m.t || 0) - N.last, 0, 0.1); N.last = m.t || 0; dt = N.step; N.t += dt;
    drive(m, N); d = N.d; key = N.key; N.yaw = m.yaw || 0;
    // ---- 真正走了多遠（世界座標）→ 速度、步伐的長度與方向（倒著走、斜著走都由位移決定） ----
    var sz = m.size || 1, mx = (m.x || 0) - N.px, mz = (m.z || 0) - N.pz, my = (m.y || 0) - N.py, dp = N.phase - N.lph, cy = Math.cos(N.yaw), sy = Math.sin(N.yaw), base = key === 'gallop' ? def.gallopStride : def.walkStride;
    if (N.first || Math.hypot(mx, mz) > 2.5) { mx = mz = my = 0; dp = 0; }
    N.px = m.x || 0; N.py = m.y || 0; N.pz = m.z || 0; N.lph = N.phase; N.ph = N.phase;
    if (dt > 0) { var q = 1 - Math.exp(-12 * dt); N.vx += (mx / dt - N.vx) * q; N.vy += (my / dt - N.vy) * q; N.vz += (mz / dt - N.vz) * q; }
    if (N.first || (key !== N.clip && (key === 'gallop') !== (N.clip === 'gallop'))) { N.sx = 0; N.sz = base; N.syw = 0; }
    if (Math.abs(dp) > 1e-4 && Math.abs(dp) < 2) {         // 一個週期走幾公尺（模型尺寸）
      var gx = mx / sz / dp * TAU, gz = mz / sz / dp * TAU, lx = gx * cy - gz * sy, lz = gx * sy + gz * cy, ll = Math.hypot(lx, lz), mxs = base * 1.25; if (ll > mxs) { lx *= mxs / ll; lz *= mxs / ll; }
      q = 1 - Math.exp(-9 * Math.max(dt, Math.abs(dp) * 0.12)); N.sx += (lx - N.sx) * q; N.sz += (lz - N.sz) * q; N.syw += (SG.clamp(wrap(N.yaw - (N.pyaw === undefined ? N.yaw : N.pyaw)) / dp * TAU, -1.7, 1.7) - N.syw) * q;
    }
    N.go += (1 - N.go) * (1 - Math.exp(-5 * dt)); N.air = c01(sm(0.10, 0.5, (m.y || 0) / sz));
    // ---- 目標姿勢；換動作：把「現在的姿勢、速度」跟新動作的差距記下來，再讓差距自己衰減掉（從任何姿勢接都不會跳） ----
    var T = rest(N.tgt), cl = C[key], O = N.out, off = N.off, ofv = N.ofv, sw1 = false, v0;
    if (key !== N.clip && key === 'walk') N.go = N.clip === 'gallop' ? 1 : 0;
    N.rg = N.first ? d.rage || 0 : N.rg + ((d.rage || 0) - N.rg) * (1 - Math.exp(-4.5 * dt)); var men = sm(0.30, 0.62, N.rg); if (N.first) N.tk = N.t;
    cl.fn(T, N.ct, d, N); if (cl.wb) wingBase(T, cl.wb(N.ct, N)); if (cl.mn) menace(T, men * cl.mn(N.ct), N);
    if (N.first) { for (i = 0; i < NM.length; i++) off[NM[i]] = ofv[NM[i]] = 0; }
    else if (key !== N.clip) {                             // 差距從「照原來的速度再走這一幀」算起，這一幀就不再推進（否則會先往反方向跳一下）
      sw1 = true; var P2 = rest(N.tmp), h = 1 / 60; cl.fn(P2, N.ct + h, d, N); if (cl.wb) wingBase(P2, cl.wb(N.ct + h, N)); if (cl.mn) menace(P2, men * cl.mn(N.ct + h), N);
      for (i = 0; i < MIX.length; i++) { n = MIX[i]; v0 = (N.cur[n] - N.prev[n]) / Math.max(N.pdt || h, 1e-3); off[n] = N.cur[n] + v0 * dt - T[n]; ofv[n] = SG.clamp(v0 - (P2[n] - T[n]) / h, -14, 14); }
      for (i = 0; i < 4; i++) {                             // 踩著的腳：高度差慢慢放下（位置由踩腳那一段接）；懸空的腳：跟身體一樣從現在的位置接過去
        var F = N.F[i], was = N.cur['y' + i] + F.off + (F.st > 0 ? F.lift : 0), aa = F.att, a1; F.off = Math.max(0, was - T['y' + i]) * (1 - aa); F.st = 0;
        for (var j3 = 0; j3 < 3; j3++) { n = XYZ[j3] + i; a1 = j3 === 1 && T[n] > was ? 1 : aa; v0 = (N.cur[n] - N.prev[n]) / Math.max(N.pdt || h, 1e-3) * aa; off[n] = (N.cur[n] + v0 * dt - T[n]) * a1; ofv[n] = SG.clamp(v0 - (P2[n] - T[n]) / h, -9, 9) * a1; }
      }
      N.w = 5.2 / Math.max(0.05, N.mix);
    }
    var w = N.w, ed = Math.exp(-w * dt);
    for (i = 0; i < MIX.length; i++) { n = MIX[i]; if (dt > 0) { if (!sw1) { k = ofv[n] + w * off[n]; off[n] = (off[n] + k * dt) * ed; ofv[n] = (ofv[n] - w * k * dt) * ed; } N.prev[n] = N.cur[n]; } O[n] = N.cur[n] = T[n] + off[n]; }
    for (i = 0; i < 4; i++) { for (j3 = 0; j3 < 3; j3++) { n = XYZ[j3] + i; if (dt > 0) { if (!sw1) { k = ofv[n] + w * off[n]; off[n] = (off[n] + k * dt) * ed; ofv[n] = (ofv[n] - w * k * dt) * ed; } N.prev[n] = N.cur[n]; } O[n] = N.cur[n] = T[n] + off[n]; } O['g' + i] = T['g' + i]; }
    // 腳的位置沒有走混合：換動作時的落差交給踩腳那一段（差距記在 F.ex / ez）
    N.clip = key; if (dt > 0) N.pdt = dt;

    // ---- 疊上去的狀態：呼吸、狂怒、疲累、迎風、聚雷、受擊 ----
    var rage = d.rage || 0, hurt = d.hurt || 0, gust = d.gust || 0, chg = d.charge || 0, kick = m.kick > 0 ? m.kick : 0, alive = key === 'die' ? 1 - sm(0.8, 1.5, N.ct) : 1;
    if (kick && D.duel) kick *= 0.35;
    N.breath += dt * (1.7 + 1.9 * rage + 2.6 * hurt); var br = Math.sin(N.breath + 0.4 * Math.sin(N.breath)) * alive, ba = 0.022 + 0.012 * rage + 0.022 * hurt; O.uL += 0.010 * br; O.uR += 0.010 * Math.sin(N.breath - 0.25) * alive; O.hy += 0.004 * br;
    O.cp += 0.35 * ba * br; O.n1 -= 0.5 * ba * br; O.hy -= 0.045 * hurt; O.n1 += 0.24 * hurt; O.n2 += 0.16 * hurt; O.hdp += 0.14 * hurt + 0.03 * hurt * br; O.jaw += (0.13 + 0.05 * br) * hurt * alive; O.uL -= 0.20 * hurt; O.uR -= 0.24 * hurt; O.fL -= 0.10 * hurt; O.fR -= 0.12 * hurt; O.eL -= 0.10 * hurt; O.eR -= 0.10 * hurt;
    O.ruff += 0.42 * rage + 0.3 * chg - 0.45 * gust; var rw = rage * (cl.wb ? cl.wb(N.ct, N) : 0); O.uL += 0.12 * rw; O.uR += 0.12 * rw; O.fL -= 0.10 * rw; O.fR -= 0.10 * rw; O.tL -= 0.16 * rw; O.tR -= 0.16 * rw; O.eL -= 0.12 * rw; O.eR -= 0.12 * rw; O.n1 += 0.05 * rage; O.hdp += 0.03 * rage;
    O.cp += 0.05 * gust; O.hz += 0.05 * gust; O.uL += 0.02 * gust * Math.sin(N.t * 8.3); O.uR += 0.02 * gust * Math.sin(N.t * 7.7 + 1); O.cL += gust * (0.05 + 0.05 * Math.sin(N.t * 21)); O.cR += gust * (0.05 + 0.05 * Math.sin(N.t * 19 + 2)); O.jaw += 0.10 * chg;
    if (kick) { O.hz -= 0.30 * kick; O.n1 -= 0.8 * kick; O.n2 -= 0.5 * kick; O.hdp -= 0.6 * kick; O.jaw += 0.9 * kick; O.ruff += 1.6 * kick; O.uL += 0.5 * kick; O.uR += 0.5 * kick; O.fL -= 0.5 * kick; O.fR -= 0.5 * kick; }
    if (dt > 0 && !N.first && key !== 'fly' && key !== 'die') { var wv = SG.clamp((N.wL[1] + N.wR[1]) * 0.5, -9, 9), wd = SG.clamp(N.wL[1] - N.wR[1], -6, 6), qv = 1 - Math.exp(-20 * dt); N.wv += (wv - N.wv) * qv; N.wd += (wd - N.wd) * qv; } else { N.wv *= 0.9; N.wd *= 0.9; }
    O.hy -= 0.0085 * N.wv; O.cp += 0.0075 * N.wv; O.hp += 0.003 * N.wv; O.cr += 0.012 * N.wd; O.n1 -= 0.006 * N.wv;
    flesh(N, O, key, dt);
    lookAt(m, N, d, inst);
    var lk = O.lk * N.look.k; lk = lk < 0 ? 0 : lk; var ly = N.look.y * lk, lp = N.look.p * lk;
    if (lk > 0) { var bw = 0.10 * men * (cl.mn ? cl.mn(N.ct) : 0); O.hdp = lerp(O.hdp - bw, 0, lk * 0.85) + bw; O.nw += ly * 0.50; O.hdw = O.hdw * (1 - 0.6 * lk) + ly; O.hdp += lp; O.n1 += 0.16 * lp; O.n2 += 0.16 * lp; O.hdr -= 0.10 * ly; }

    // ---- 身體 ----
    var b = B.hips; b.rotation.set(O.hp, O.hw, O.hr, 'YXZ'); b.position.x += O.hx; b.position.y += O.hy; b.position.z += O.hz;
    B.spine.rotation.set(O.sp, O.sw, O.sr, 'YXZ'); B.chest.rotation.set(O.cp, O.cw, O.cr, 'YXZ');
    if (dt > 0 && !N.first) spring(N.bly, 0, SG.clamp(-0.0035 * N.ay, -0.035, 0.035), 21, 0.28, dt); var bl2 = N.bly[0], inf = O.inf * 0.055;
    B.ribs.scale.set(1 + ba * br * 1.5 + 0.01 + inf - 0.6 * bl2, 1 + ba * br * 1.1 + inf + bl2, 1 + 0.4 * ba * br + 0.5 * inf);
    fk(B.root.position, B.root.quaternion, b, S.hipsP, S.hipsQ); fk(S.hipsP, S.hipsQ, B.spine, S.spineP, S.spineQ); fk(S.spineP, S.spineQ, B.chest, S.chestP, S.chestQ);
    steady(N, B, O, cl.hs || 0, dt);
    // 脖子、頭：hdp / hdw 是相對於整隻的方向，先扣掉身體與脖子已經轉的
    B.n1.rotation.set(O.n1, O.nw * 0.36, O.nr * 0.4, 'YXZ'); B.n2.rotation.set(O.n2, O.nw * 0.36, O.nr * 0.35, 'YXZ'); B.n3.rotation.set(O.n3, O.nw * 0.28, O.nr * 0.25, 'YXZ');
    var pb = sm(0.15, 0.95, O.n1 + 0.4 * O.n2); B.gem.position.y -= GEMD[0] * pb; B.gem.position.z += GEMD[1] * pb; B.gem.rotation.x = GEMD[2] * pb;                       // 低頭：脖子把胸甲往前下方推
    var sp = O.hp + O.sp + O.cp + O.n1 + O.n2 + O.n3, sw = O.hw + O.sw + O.cw + O.nw, sr = O.hr + O.sr + O.cr + O.nr;
    if (key === 'die') { sp *= 1 - sm(0.7, 1.4, N.ct) * 0.8; sw *= 0.3; sr *= 1 - sm(0.6, 1.4, N.ct); }
    B.head.rotation.set(SG.clamp(O.hdp - sp, -1.25, 1.05), SG.clamp(O.hdw - sw, -0.85, 0.85), SG.clamp(O.hdr - sr * 0.8, -0.6, 0.6), 'YXZ');
    var jw = O.jaw - 0.045; if (jw > 0.34) jw = 0.34 + (jw - 0.34) * 0.62; B.jaw.rotation.x = SG.clamp(jw, -0.045, 0.70);
    var rf = SG.clamp(O.ruff, -0.5, 1.3), fr = 0.02 * Math.sin(N.t * 27) * (0.4 * rage + gust);
    B.rf1.scale.setScalar(1 + 0.10 * rf); B.rf2.scale.set(1 + 0.20 * rf + fr, 1 + 0.08 * rf, 1 + 0.20 * rf); B.rf3.scale.set(1 + 0.26 * rf - fr, 1 + 0.10 * rf, 1 + 0.22 * rf); var na = O.hp + O.cp + O.n1 + O.n2 + O.n3, ny = O.nw + O.cw + O.hw, NE = N.ne; if (dt > 0 && !N.first) { var q3 = 1 - Math.exp(-30 * dt); N.npv += (SG.clamp((na - N.np0) / dt, -9, 9) - N.npv) * q3; N.nyv += (SG.clamp((ny - N.ny0) / dt, -9, 9) - N.nyv) * q3; spring(NE, 0, -0.050 * N.npv + 0.0035 * N.ay, 15, 0.28, dt); spring(NE, 2, -0.055 * N.nyv, 13, 0.26, dt); } N.np0 = na; N.ny0 = ny;
    var ea = SG.clamp(NE[0], -0.20, 0.20), eb = SG.clamp(NE[2], -0.18, 0.18); B.rf1.rotation.set(0.35 * ea, 0.3 * eb, 0.35 * eb); B.rf2.rotation.set(0.65 * ea, 0.6 * eb, 0.5 * eb); B.rf3.rotation.set(-0.05 * rf - 0.10 * gust + 0.9 * ea, 0.9 * eb, 0.6 * eb); crestPose(B, N, rf, gust, ea, eb, fr); hacklePose(B, N, O, rf, gust, rage, dt);

    N.yr += ((dt > 0 ? wrap(N.yaw - (N.pyaw === undefined ? N.yaw : N.pyaw)) / dt : 0) - N.yr) * (1 - Math.exp(-10 * dt)); N.pyaw = N.yaw;
    if (N.first) { N.lx = m.x || 0; N.lz = m.z || 0; N.lyaw = N.yaw; }
    feet(inst, m, N, O, B);
    wingPose(B, 'L', -1, O, N, dt, gust, sz); wingPose(B, 'R', 1, O, N, dt, gust, sz);
    dangle(B, m, N, O, d, inst); chainPose(B, m, N, d, gust);
    var sc = d.scrolls === undefined ? 6 : d.scrolls; for (i = 0; i < 6; i++) { k = c01(sc - ORD[i]); if (k < 1) B['sc' + (i % 3) + (i < 3 ? 'L' : 'R')].scale.setScalar(Math.max(0.001, k)); }
    // ---- 皮膚的狀態 ----
    var u = inst.mesh.material.userData.u, bl = eyes(inst, m, N, d, O, B, chg, c01(rage), hurt, kick, u);
    if (u.uFx) { u.uFx.value.set(chg, c01(rage), bl, N.t % 1000); u.uBag.value.set(d.bagL === undefined ? 1 : d.bagL, d.bagR === undefined ? 1 : d.bagR, 0, 0); }
    N.first = false;
  }

  var def = kit.define('hippogriff', {
    height: 2.95, hit: HIT, anchors: {},
    stride: 2.88, walkStride: 1.78, gallopStride: 4.4,                                                                    // stride：世界座標（場上），跟 config 的 size 一起等比改；walk / gallopStride：模型尺寸、一個步態週期走幾公尺
    faceCam: 0.42, mass: 3.6, margin: 4.2, meander: 0.35, zBand: [0.06, 0.62], dieDur: 3.3, actEvery: [6, 10], actDur: 1.9, actHit: 0.36,
    clips: {},
    build: function () { def.model = assemble(def.tm = {}); def.anchors = anchors(); },
    spawn: function () { var inst = kit.instance(def.model, MATOPT); skinHook(inst.mesh.material); return inst; },
    onAct: function (m) { if (SG.game && SG.game.shake < 0.22) SG.game.shake = 0.22; },
    /* 體重大：起步、停步慢慢來 */
    move: function (m, dt) {
      var D = m.data, k = D.mk === undefined ? 1 : D.mk, v = D.mkV || 0, w = 5.5;
      if (dt > 0) { dt = Math.min(dt, 0.05); v += ((m.act ? 0 : 1) - k) * w * w * dt; v /= 1 + 2 * w * dt; k = c01(k + v * dt); }
      D.mk = m.moveK = k; D.mkV = v; m.y = 0;
    },
    animate: animate
  });
  Object.keys(C).forEach(function (k) { def.clips[k] = { dur: C[k].dur, loop: !!C[k].loop, at: C[k].at }; });
})();
