/* 巫師學生（取代傳統魚機的砲台）：站在廣場近端的露台上、背對鏡頭，身穿深紫色羊毛長袍，
 * 圍著深紫與銀灰條紋的學院圍巾（原創配色），右手握著深色木魔杖。
 * 身體會轉向瞄準點，持杖的手臂指向目標，每次施法朝不同方向揮杖（上劈、上挑、斜劈、橫掃…，連發時接成連招）。
 * SG.wizard.tip = 魔杖尖端的世界座標（光彈從這裡射出）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, CFG = SG.CFG;

  var W = SG.wizard = { tip: new THREE.Vector3(0, 1.5, CFG.wizard.z), castTier: 0, castSpread: false, yaw: 0, glow: 0, heat: 0, swing: -1, ready: false };
  var SCALE = 1.15;                                   // 比真人略大一點，畫面底部才看得清楚

  function sculpt() {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.014, soft: 0.03, matSoft: 0.006, aoScale: 0.07, dispMax: 0.025 });
    // ---- 骨架（不走路，只轉身、施法，所以腿不需要骨頭） ----
    M.bone('root', null, [0, 0, 0])
      .bone('pelvis', 'root', [0, 0.92, 0])
      .bone('spine', 'pelvis', [0, 1.08, 0])
      .bone('chest', 'spine', [0, 1.26, 0])
      .bone('neck', 'chest', [0, 1.42, 0])
      .bone('head', 'neck', [0, 1.5, 0.01]);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.bone('sh' + k, 'chest', [s * 0.19, 1.38, 0])
        .bone('el' + k, 'sh' + k, [s * 0.25, 1.11, -0.01])
        .bone('ha' + k, 'el' + k, [s * 0.28, 0.87, 0.02]);
    });

    // ---- 材質 ----
    var violet = SG.lin(0x43306a), violetDk = SG.lin(0x2a1d46), silver = SG.lin(0xa8aab4);
    M.mat('robe', { color: violet, rough: 0.88, det: 1, amt: 1.0, sheen: 0.55 })
      .mat('lining', { color: SG.lin(0x6e7080), rough: 0.6, det: 1, amt: 0.6, sheen: 0.4 })
      .mat('scarf', { color: violet, rough: 0.92, det: 1, amt: 1.0, sheen: 0.7 })
      .mat('skin', { color: SG.lin(0xc4967e), rough: 0.55, det: 2, amt: 0.5, sheen: 0.2 })
      .mat('hair', { color: SG.lin(0x2a1c14), rough: 0.55, det: 0, sheen: 0.6 })
      .mat('shoe', { color: SG.lin(0x18120e), rough: 0.4, det: 2, amt: 0.5 })
      .mat('clasp', { color: SG.lin(0xc8ccd6), rough: 0.3, metal: 0.9 });
    var tone = kit.mottle(violet, violetDk, 3.2, 1.4, 11);
    // 長袍的直向皺褶：x、z 方向高頻、y 方向低頻的雜訊；越靠近下擺越深
    var N = SG.SDF.noise3;
    var folds = function (x, y, z) { return (N(x * 15, y * 1.3, z * 15) * 0.6 + N(x * 31, y * 2.5, z * 31) * 0.25) * 0.016 * (1.25 - y * 0.6); };

    // ---- 長袍：上身 + 往下展開的裙襬 ----
    M.add(P.ellipsoid([0, 1.24, -0.005], [0.19, 0.19, 0.125]), { bone: 'chest', mat: 'robe', color: tone });
    [-1, 1].forEach(function (s) {
      M.add(P.ellipsoid([s * 0.15, 1.355, -0.005], [0.1, 0.065, 0.092]), { bone: 'chest', mat: 'robe', k: 0.06, color: tone });
    });
    M.add(P.ellipsoid([0, 1.06, 0], [0.16, 0.14, 0.11]), { bone: 'spine', mat: 'robe', k: 0.08, color: tone, disp: folds });
    M.add(P.cone([0, 1.0, -0.005], [0, 0.07, -0.02], 0.155, 0.31), { bone: 'pelvis', mat: 'robe', k: 0.1, color: tone, disp: folds });
    // 鞋尖從下擺露出來（施法站姿：右腳在前）
    M.add(P.ellipsoid([0.09, 0.045, 0.2], [0.05, 0.045, 0.1]), { bone: 'root', mat: 'shoe', k: 0.01 });
    M.add(P.ellipsoid([-0.1, 0.045, 0.1], [0.05, 0.045, 0.1], [0, -0.25, 0]), { bone: 'root', mat: 'shoe', k: 0.01 });
    // 放下來的兜帽：堆在後頸，內裡是銀灰色
    M.add(P.ellipsoid([0, 1.375, -0.115], [0.155, 0.07, 0.095]), { bone: 'chest', mat: 'robe', k: 0.04, color: tone, disp: kit.bumpy(18, 0.006, 3) });
    M.add(P.ellipsoid([0, 1.27, -0.145], [0.135, 0.1, 0.045], [-0.25, 0, 0]), { bone: 'chest', mat: 'robe', k: 0.05, color: tone });
    M.add(P.ellipsoid([0, 1.41, -0.1], [0.12, 0.032, 0.062]), { bone: 'chest', mat: 'lining', k: 0.02 });

    // ---- 袖子：寬大的喇叭袖，袖口挖空，手從裡面伸出來 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.add(P.cone([s * 0.18, 1.36, 0], [s * 0.25, 1.11, -0.01], 0.07, 0.072), { bone: 'sh' + k, mat: 'robe', k: 0.05, color: tone, disp: folds });
      M.add(P.cone([s * 0.25, 1.11, -0.01], [s * 0.275, 0.92, 0.015], 0.072, 0.1), { bone: 'el' + k, mat: 'robe', k: 0.03, color: tone, disp: folds });
      M.add(P.sphere([s * 0.282, 0.86, 0.02], 0.082), { bone: 'el' + k, mat: 'lining', sub: true, k: 0.015 });
      // 手：右手握拳（握魔杖）、左手半張
      M.add(P.ellipsoid([s * 0.28, 0.855, 0.02], [0.034, 0.048, 0.03]), { bone: 'ha' + k, mat: 'skin', k: 0.01 });
      M.add(P.cone([s * 0.277, 0.9, 0.02], [s * 0.28, 0.87, 0.02], 0.027, 0.03), { bone: 'ha' + k, mat: 'skin', k: 0.01 });   // 手腕
      if (s < 0) for (var f = 0; f < 4; f++) M.add(P.cone([-0.29, 0.83, 0.0 + f * 0.016], [-0.295, 0.795, 0.004 + f * 0.017], 0.009, 0.0075), { bone: 'haL', mat: 'skin', k: 0.006 });
    });

    // ---- 脖子與頭 ----
    M.add(P.cone([0, 1.36, 0], [0, 1.47, 0.012], 0.048, 0.043), { bone: 'neck', mat: 'skin', k: 0.02 });
    M.add(P.ellipsoid([0, 1.555, 0.015], [0.086, 0.108, 0.098]), { bone: 'head', mat: 'skin', k: 0.03 });
    M.add(P.ellipsoid([0, 1.495, 0.045], [0.066, 0.055, 0.07]), { bone: 'head', mat: 'skin', k: 0.04 });            // 下巴
    M.add(P.cone([0, 1.55, 0.11], [0, 1.52, 0.128], 0.01, 0.014), { bone: 'head', mat: 'skin', k: 0.01 });           // 鼻子
    [-1, 1].forEach(function (s) { M.add(P.ellipsoid([s * 0.088, 1.545, 0.0], [0.014, 0.03, 0.022]), { bone: 'head', mat: 'skin', k: 0.01 }); });
    // 頭髮：後腦、頭頂、兩側、瀏海；直向的髮絲起伏
    var strands = function (x, y, z) { return N(x * 70, y * 9, z * 70) * 0.004 + N(x * 24, y * 4, z * 24) * 0.006; };
    var hairC = kit.mottle(SG.lin(0x2a1c14), SG.lin(0x140d09), 22, 1.2, 4);
    M.add(P.ellipsoid([0, 1.587, -0.018], [0.096, 0.092, 0.1]), { bone: 'head', mat: 'hair', k: 0.01, disp: strands, color: hairC });
    M.add(P.ellipsoid([0, 1.632, 0.058], [0.082, 0.04, 0.062], [0.3, 0, 0]), { bone: 'head', mat: 'hair', k: 0.02, disp: strands, color: hairC });
    [-1, 1].forEach(function (s) { M.add(P.ellipsoid([s * 0.072, 1.56, -0.02], [0.034, 0.07, 0.08]), { bone: 'head', mat: 'hair', k: 0.02, disp: strands, color: hairC }); });
    M.add(P.ellipsoid([0, 1.5, -0.062], [0.075, 0.06, 0.048]), { bone: 'head', mat: 'hair', k: 0.02, disp: strands, color: hairC });

    // ---- 圍巾：在脖子繞一圈，一端甩到背後（深紫 + 銀灰條紋） ----
    var stripe = function (x, y, z, out) {
      var t = (y * 16 + 100) % 2, c = t < 1.25 ? violet : t < 1.45 ? violetDk : silver;
      out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
    };
    M.add(P.torus([0, 1.395, 0.0], 0.072, 0.032, [0.12, 0, 0]), { bone: 'chest', mat: 'scarf', k: 0.02, color: stripe, disp: kit.bumpy(30, 0.004, 7) });
    var strip = [[-0.05, 1.4, -0.11], [-0.07, 1.3, -0.2], [-0.085, 1.15, -0.185], [-0.095, 1.0, -0.165]];
    for (var i = 0; i < strip.length - 1; i++) {
      var a = strip[i], b = strip[i + 1], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      var ang = Math.atan2(b[2] - a[2], a[1] - b[1]);
      M.add(P.box(c, [0.056, Math.hypot(b[1] - a[1], b[2] - a[2]) / 2 + 0.012, 0.011], 0.009, [-ang, 0, 0.06]), { bone: 'chest', mat: 'scarf', k: 0.015, color: stripe, disp: kit.bumpy(40, 0.002, i) });
    }
    for (var f2 = 0; f2 < 6; f2++) M.add(P.cone([-0.135 + f2 * 0.016, 0.995, -0.165], [-0.137 + f2 * 0.016, 0.95, -0.16], 0.005, 0.003), { bone: 'chest', mat: 'scarf', k: 0.004, color: function (x, y, z, o) { o[0] = silver[0]; o[1] = silver[1]; o[2] = silver[2]; } });
    // 圍巾上的銀色校徽別針（原創：八角星）
    M.add(P.cone([-0.07, 1.27, -0.205], [-0.07, 1.27, -0.215], 0.016, 0.012), { bone: 'chest', mat: 'clasp', k: 0.004 });
    M.build();

    // ---- 魔杖：深色木頭，握柄有銀絲纏繞，尖端是一小粒水晶 ----
    var Wd = new SG.SDF.Model({ fixed: true, cell: 0.0045, aoScale: 0.02, dispMax: 0.003 });
    Wd.bone('root', null, [0, 0, 0]);
    Wd.mat('wood', { color: SG.lin(0x2c1c12), rough: 0.5, det: 1, amt: 0.8, sheen: 0.2 })
      .mat('silver', { color: SG.lin(0xc0c4cc), rough: 0.25, metal: 0.95 })
      .mat('gem', { color: SG.lin(0xbfe6ff), rough: 0.05, emis: 2.5 });
    Wd.add(P.cone([0, 0.07, 0], [0, -0.3, 0], 0.0105, 0.0055), { mat: 'wood', disp: kit.bumpy(90, 0.0008, 2) });
    Wd.add(P.cone([0, 0.085, 0], [0, -0.03, 0], 0.016, 0.0135), { mat: 'wood', k: 0.01 });
    Wd.add(P.sphere([0, 0.09, 0], 0.017), { mat: 'wood', k: 0.008 });
    [0.06, 0.03, 0.0, -0.035].forEach(function (y) { Wd.add(P.torus([0, y, 0], 0.0145, 0.0022), { mat: 'silver', k: 0.002 }); });
    Wd.add(P.ellipsoid([0, -0.306, 0], [0.0065, 0.012, 0.0065]), { mat: 'gem', k: 0.002 });
    Wd.build();
    return { body: M, wand: Wd };
  }

  var models = null, inst = null, wand = null;
  var TIP_LOCAL = new THREE.Vector3(0, -0.315, 0);
  var REST_DIR = new THREE.Vector3(0.09, -0.83, 0.02).normalize();   // 靜止姿勢：肩膀 → 杖尖
  var V = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), D = new THREE.Vector3();
  var RT = new THREE.Vector3(), UP = new THREE.Vector3(), AIM = new THREE.Vector3(), aimSet = false;

  /* ---- 揮杖動作 ----
   * 每次施法都是「朝某個方向揮一下」：上往下劈、下往上挑、四個斜向、左右橫掃（從巫師背後看，x 向右、y 向上）。
   * 揮杖的偏移量由三段彈簧接力傳下去：上臂追目標、前臂追上臂、手腕追前臂 —— 越末端越慢到、過頭越多，
   * 看起來就是手臂帶著魔杖甩出去的鞭打感；彈簧本身連續，所以不管多快連發、中途怎麼被打斷都不會跳動。
   * 連發時下一揮從上一揮停住的那一側揮回來（正對面 ±45°），自然接成連招，不會每發都重播同一個動作。
   * 擴散彈是另一種節奏：集氣時把魔杖舉起來（上、右上、左上輪流）、身體往後收，集滿的瞬間往正對面重重劈下去。 */
  var H = Math.SQRT1_2;
  var SWINGS = [
    { name: '下劈', d: [0, -1], w: 3 }, { name: '上挑', d: [0, 1], w: 1.2 },
    { name: '左斜劈', d: [-H, -H], w: 2.2 }, { name: '右斜劈', d: [H, -H], w: 2.2 },
    { name: '右上撩', d: [H, H], w: 1 }, { name: '左上撩', d: [-H, H], w: 1 },
    { name: '右橫掃', d: [1, 0], w: 0.6 }, { name: '左橫掃', d: [-1, 0], w: 0.6 }
  ];
  var PRE = 0.035, HOLD = 0.12, RELAX = 7;          // 起手往反方向收一下的時間、揮到底停住的時間、放鬆回瞄準姿勢的速率
  var E0 = 0.15, W0 = 0.26;                         // 平常手肘微彎、手腕下壓（兩者抵銷，杖尖仍落在瞄準線上）
  var arm = { x: 0, y: 0, vx: 0, vy: 0 }, fore = { x: 0, y: 0, vx: 0, vy: 0 }, wrist = { x: 0, y: 0, vx: 0, vy: 0 };
  var st = { on: false, dx: 0, dy: -1, t: 0, pre: 0, amp: 1 }, last = -1, last2 = -1, WT = [];
  var punch = 0, punchV = 0;                        // 每次施法身體往前頂一下
  var RAISE = [1, 4, 5], DOWN = { 1: 0, 4: 2, 5: 3 };   // 擴散彈集氣時舉杖的方向 → 出手時劈下去的方向（正對面）
  var chOn = false, chDir = 1, chK = 0;             // 是否正在集氣、這次舉杖的方向、收緊的程度（平滑過的 0..1）
  var rnd = SG.rng(20261215);
  /* 杖尖最近走過的位置（環狀緩衝，[x, y, z, 時間]）：fx.js 用它畫揮杖的光痕 */
  var TRAIL = 12, ti;
  W.trail = []; W.trailHead = 0;
  for (ti = 0; ti < TRAIL; ti++) W.trail.push({ x: 0, y: 0, z: 0, t: -1 });

  /* 二階彈簧的解析解（與幀率無關）：s 追 (tx, ty)；w = 角頻率，z = 阻尼比（< 1 會稍微衝過頭再回來） */
  function follow(s, tx, ty, w, z, dt) {
    if (!(dt > 0)) return;
    var wd = w * Math.sqrt(1 - z * z), zw = z * w, e = Math.exp(-zw * dt), c = Math.cos(wd * dt), sn = Math.sin(wd * dt);
    var a = s.x - tx, b = (s.vx + zw * a) / wd;
    s.x = tx + e * (a * c + b * sn); s.vx = e * ((b * wd - zw * a) * c - (a * wd + zw * b) * sn);
    a = s.y - ty; b = (s.vy + zw * a) / wd;
    s.y = ty + e * (a * c + b * sn); s.vy = e * ((b * wd - zw * a) * c - (a * wd + zw * b) * sn);
  }

  /* 選這一揮的方向。手還停在上一揮的位置：從那一側揮回來；已經回到瞄準姿勢：照權重抽一個（不連續重複） */
  function pick() {
    var L = Math.hypot(arm.x, arm.y), sum = 0, i;
    for (i = 0; i < SWINGS.length; i++) {
      var d = SWINGS[i].d, w;
      if (L > 0.3) w = -(d[0] * arm.x + d[1] * arm.y) / L > 0.6 ? (i === last2 ? 0.35 : 1) : 0;
      else w = i === last ? 0 : SWINGS[i].w;
      WT[i] = w; sum += w;
    }
    var r = rnd() * sum;
    for (i = 0; i < SWINGS.length - 1; i++) { r -= WT[i]; if (r <= 0 && WT[i] > 0) break; }
    return i;
  }

  W.build = function (scene) {
    var t0 = performance.now();
    models = sculpt();
    inst = kit.instance(models.body, { detA: 'linen', detB: 'skin', scaleA: 9, scaleB: 14, bumpA: 0.0016, bumpB: 0.0006, rim: [0.16, 0.14, 0.2, 3.2], wave: [0.62, 0.02, 0.022, 1.6], charLight: false });   // 角色光只給怪物
    wand = kit.prop(models.wand, { detA: 'bark', scaleA: 30, bumpA: 0.0006, rim: [0.1, 0.1, 0.14, 3], charLight: false });
    kit.attach(inst, 'haR', wand, [0.002, -0.012, 0], [0, 0, 0]);
    W.group = inst.group;
    W.group.scale.setScalar(SCALE);
    W.group.position.set(CFG.wizard.x, CFG.wizard.y || 0, CFG.wizard.z);
    W.group.rotation.y = Math.PI;
    scene.add(W.group);
    W.inst = inst; W.wand = wand;
    W.buildMs = Math.round(performance.now() - t0);
    W.stats = models.body.stats;
    W.ready = true;
    W.update(0);
  };

  /* 施法：朝一個新的方向揮杖。tier = 押注等級，等級越高揮得越開；spread = 擴散彈（集氣舉起來的魔杖往正對面劈下去，力道更大） */
  W.cast = function (tier, spread) {
    var i = spread ? DOWN[chDir] : pick(), d = SWINGS[i].d;
    last2 = last; last = i; W.swing = i;
    st.on = true; st.dx = d[0]; st.dy = d[1]; st.t = 0;
    st.pre = spread || Math.hypot(arm.x, arm.y) > 0.3 ? 0 : PRE;   // 從靜止出手才需要先往反方向收一下；連招中、集氣後手已經在另一側了
    st.amp = spread ? 1.3 : 1 + 0.1 * (tier || 0);
    punchV += spread ? 9 : 5.5;
    if (!spread) W.heat = Math.min(1, W.heat + 0.4);
    W.castTier = tier; W.castSpread = !!spread; W.glow = 1;
  };

  W.update = function (dt) {
    if (!W.ready) return;
    var G = SG.game, t = SG.time || 0, B = inst.bones;
    // 表演的電影鏡頭飛到法師前面時（鏡頭穿過、或法師已在鏡頭後方）把法師藏起來，免得近拍到法師的手臂
    W.group.visible = !(G && G.showcase) && !(SG.cam.shot && SG.cam.shot.w > 0.02 && SG.cam.position.z < CFG.wizard.z + 2.6);
    W.glow = Math.max(0, W.glow - dt * 3);
    W.heat = Math.max(0, W.heat - dt * 1.5);                  // 連發的熱度：越高，大臂擺得越小、動作越集中在手腕
    // 揮杖：這一刻的目標偏移 → 三段彈簧
    var tx = 0, ty = 0, charging = !!(G && G.charging);
    if (charging) {
      // 擴散彈集氣：魔杖舉向這次抽到的方向，越接近集滿舉得越高
      if (!chOn) { var prev = chDir; do { chDir = RAISE[(rnd() * 3) | 0]; } while (chDir === prev); st.on = false; }
      var cd = SWINGS[chDir].d, ck = 0.3 + 0.8 * SG.smooth(0, 1, G.charge);
      tx = cd[0] * ck; ty = cd[1] * ck;
    } else if (st.on) {
      st.t += dt;
      var k = st.t < st.pre ? -0.9 : st.t < st.pre + HOLD ? 1 : Math.exp(-(st.t - st.pre - HOLD) * RELAX);
      if (k > 0 && k < 0.01) st.on = false;
      else { tx = st.dx * st.amp * k; ty = st.dy * st.amp * k; }
    }
    // 單發：彈簧硬，一甩就到；連發：放軟一點，一揮剛好花掉一個施法間隔，收尾正好落在下一發出手的瞬間
    chOn = charging;
    chK = kit.damp(chK, charging ? 1 : 0, charging ? 12 : 20, dt);
    var heat = W.heat;
    follow(arm, tx, ty, SG.lerp(40, 30, heat), 0.6, dt);
    follow(fore, arm.x, arm.y, SG.lerp(58, 46, heat), 0.55, dt);
    follow(wrist, fore.x, fore.y, SG.lerp(64, 52, heat), 0.42, dt);
    punchV += (-punch * 320 - punchV * 18) * dt; punch += punchV * dt;
    punch = SG.clamp(punch, -0.3, 0.3);

    kit.reset(inst);
    // 轉身：朝向瞄準點（左右有角度上限）
    var aim = G ? G.aim : V.set(0, 1, -6);
    var dx = aim.x - W.group.position.x, dz = aim.z - W.group.position.z;
    var want = Math.atan2(dx, dz) - Math.PI;
    want = ((want + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    want = SG.clamp(want, -CFG.wizard.yawMax, CFG.wizard.yawMax);
    W.yaw = kit.damp(W.yaw, want, 10, dt || 1);
    W.group.rotation.y = Math.PI + W.yaw * 0.55;              // 下半身轉一部分，其餘由上半身扭轉
    var tw = W.yaw * 0.45;
    B.spine.rotation.y = tw * 0.45; B.chest.rotation.y = tw * 0.55;
    // 呼吸與重心
    var br = Math.sin(t * 1.7);
    B.chest.rotation.x = 0.02 * br - 0.04; B.spine.rotation.x = -0.03;
    B.pelvis.rotation.z = 0.015 * Math.sin(t * 0.6);
    // 身體跟著揮杖動：出手往前頂、往下劈時前傾、往上挑時挺起，左右揮時上身跟著扭過去；連發時整個人壓低一點
    B.spine.rotation.x += 0.45 * punch + 0.035 * heat - (arm.y < 0 ? 0.065 : 0.035) * arm.y - 0.06 * chK;      // 集氣時上身往後收
    B.chest.rotation.x -= 0.03 * arm.y;
    B.chest.rotation.y -= 0.11 * arm.x;
    B.chest.rotation.z += 0.035 * arm.x;
    B.pelvis.position.y -= 0.05 * Math.max(0, punch);
    // 左手：微微抬起保持平衡，揮杖時往反方向帶
    B.shL.rotation.set(-0.35 - 0.05 * br - 0.12 * heat + 0.14 * arm.y - 0.3 * chK, 0.1, -0.32 + 0.1 * arm.x);     // 集氣時左手也抬起來護著
    B.elL.rotation.x = -0.65 - 0.2 * heat - 0.6 * Math.max(0, punch) - 0.35 * chK;
    B.haL.rotation.x = -0.2;
    // 頭：看向目標（抵銷上身跟著揮杖的扭動）
    B.neck.rotation.x = 0.06; B.head.rotation.y = tw * 0.4 + 0.08 * arm.x; B.head.rotation.x = 0.03 * arm.y;
    W.group.updateMatrixWorld(true);

    // 持杖的手：讓「肩膀 → 杖尖」對準瞄準點（換算到胸口骨頭的座標系）
    var sh = B.shR;
    sh.parent.getWorldQuaternion(Q);
    V.setFromMatrixPosition(sh.matrixWorld);
    D.set(aim.x, aim.y, aim.z).sub(V);
    if (D.lengthSq() < 1e-4) D.set(0, 0, -1);
    D.normalize();
    // 瞄準方向也用趨近的：自動／鎖定模式換目標時手臂是掃過去的，不是瞬間跳過去
    if (!aimSet || !(dt > 0)) { AIM.copy(D); aimSet = true; }
    else AIM.lerp(D, 1 - Math.exp(-22 * dt)).normalize();
    D.copy(AIM);
    // 揮杖偏移：以瞄準方向為中心，往右（RT）／往上（UP）偏。上臂擺得小，前臂、手腕接著把角度放大
    RT.set(-D.z, 0, D.x);
    if (RT.lengthSq() < 1e-6) RT.set(1, 0, 0);
    RT.normalize(); UP.crossVectors(RT, D);
    var AS = SG.lerp(0.24, 0.09, heat), AE = SG.lerp(0.26, 0.14, heat), AW = SG.lerp(0.46, 0.3, heat);
    // 巫師站在露台上本來就是往下瞄：往下的那一半主要靠大臂和上身壓下去，手腕只帶一點，否則魔杖會垂向地板、像沒力氣
    D.addScaledVector(RT, arm.x * AS).addScaledVector(UP, arm.y * AS * (arm.y < 0 ? 1.25 : 1)).normalize();
    D.applyQuaternion(Q.invert());
    Q2.setFromUnitVectors(REST_DIR, D);
    sh.quaternion.copy(Q2);
    // 手肘：往上偏 = 彎起來（不會反折）；手腕接著甩
    B.elR.rotation.set(Math.min(-0.04, -E0 - fore.y * AE - 0.3 * chK), 0, -fore.x * AE * 0.8);                  // 集氣時手肘多彎一點，把魔杖收向身體
    B.haR.rotation.set(W0 - wrist.y * AW * (wrist.y < 0 ? 0.55 : 1), 0, -wrist.x * AW * 0.8);
    W.group.updateMatrixWorld(true);
    kit.uniforms(inst, 0, 0, t, SCALE);
    W.tip.copy(TIP_LOCAL).applyMatrix4(wand.matrixWorld);
    if (dt > 0) {
      W.trailHead = (W.trailHead + 1) % TRAIL;
      var tp = W.trail[W.trailHead];
      tp.x = W.tip.x; tp.y = W.tip.y; tp.z = W.tip.z; tp.t = t;
    }
  };
})();
