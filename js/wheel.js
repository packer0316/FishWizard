/* 星輝命輪（九頭蛇的大獎轉盤）：一座直徑將近七公尺的石輪，立在露台前、正對鏡頭。九格 —— 九頭蛇的九顆頭各變成一格。
 *   框架  一開始只有框架：外圈一塊塊風化的花崗岩砌成的石環、九根石條（輪輻）、正中央的輪轂與一圈符文帶。
 *         九個格子是鏤空的（連底板都沒有，看得到後面的庭院）。石環上每格之間釘著一顆銅釘（指針撥過去會彈一下）
 *   石板  九頭蛇的頭每被斬落一顆，就變成一塊扇形的板岩，嵌進其中一格（哪一格是亂數）。過程分三段：
 *           飛出  斬落的頭被拋向石輪上空，一路石化（鱗片褪成灰白的石頭）、脹大
 *           重鑄  飛到那一格的前上方時懸住：石化的頭碎裂、燒成綠色的餘燼，同一個位置一塊石板從餘燼裡凝出來
 *           嵌入  石板對正格子，往後一收、猛地撞進框架
 *         落定時石屑四濺、獎項的字烙上去（先是熾亮的，再冷卻成鎏金）。九格嵌滿，石輪才完整
 *   刻字  每一格刻著獎項（金幣數、乘倍、再轉一次），內圈刻著一圈如尼符文（古日耳曼字母，公有領域）與鍊金術的記號。
 *         獎項每一場都不一樣（跟押注與這場的總倍率有關），所以刻字不是雕在模型上，而是畫在貼圖裡的「鎏金貼花」：
 *         刻痕裡填了金箔（乘倍填紫晶、再轉一次填翠玉、符文填藍鋼），外圍一圈深色的刻痕、受光的那一側一道亮邊，
 *         金箔有磨損。貼花會受場景的燈光照亮（跟石面一樣），所以不會像貼紙
 *   發光  第二層加色混合的貼花，用的是同一張刻字貼圖當遮罩 —— 亮的就是字本身，邊緣是銳利的，
 *         光暈交給後製的 Bloom（不另外畫模糊的光暈，那樣字會糊掉）。
 *         平常都不亮；轉動時只有指針底下那一格亮，停下來時中獎的那一格大亮、其他格暗下去
 *   指針  石輪背後伸上來一座鍛鐵的哥德式尖拱，拱頂立著一枚八芒星、兩側是往內捲的鍛鐵卷飾；吊桿底下的叉頭用一根銷子
 *         吊著指針：鎏金的鐘形座伸出六根鷹爪，扣住一顆切過的星藍水晶（尖端朝下，壓在石環上），背後一彎新月把它抱在中間。
 *         水晶裡有一道往尖端流動的光芯，切面上偶爾閃一顆星芒，它的光映在底下的石環上；
 *         轉動、撥過銅釘時變亮，停下來時染上中獎那一格的顏色（金／紫晶／翠玉），下一轉開始才變回星藍
 *   摩擦  石輪兩側各有一塊銅煞車塊壓著石環的外緣：轉動時這兩處與指針噴出火花、石粉與碎石，轉得越快噴得越兇。
 *         石輪順時針轉，火花逆著轉動的方向往後甩（指針那裡往左、左邊的煞車塊往下、右邊的往上），像被石輪拖在後面的尾巴；
 *         從地面升起／沉下去時，貼地的地方也是石屑飛濺
 *
 * 轉動是排好的劇本（先決定停在哪一格，再倒推角度），不是物理模擬。
 *
 *   SG.wheel.init()                 建模型（啟動時呼叫一次，著色器跟其他東西一起預先編譯）
 *   SG.wheel.open(segs, empty)      畫上這一場的九格獎項、從地面升起。segs[i] = { type: 'coin'|'mul'|'spin', text, sub }；
 *                                   empty = true：只升起框架，九格是空的，等 fill() 一塊一塊嵌進來
 *   SG.wheel.fill(i, from, dur, seed)   一塊石板從世界座標 from 飛過來，嵌進第 i 格（dur 秒）。
 *                                   seed = 斬落的那顆頭（已經擺在場景裡的 Object3D，怪物的材質；userData.pivot = 翻滾的中心）：
 *                                   飛出時看到的是它，重鑄時溶掉、換成石板。沒有 seed 就只有石板
 *   SG.wheel.track(i)               第 i 格的石板還在飛的話，回傳 { pos, vel（世界座標）, ph（0 飛出 / 1 重鑄 / 2 嵌入）, u（0..1）}，鏡頭跟拍用
 *   SG.wheel.landed / .full()       已經嵌好幾塊、是不是九格都嵌滿了
 *   SG.wheel.slot(i, out)           第 i 格中心的世界座標
 *   SG.wheel.spin(i, dur, off)      轉到第 i 格停在指針底下（dur 秒；off = 停在格子裡的位置 -1..1，接近 ±1 就是差一點到隔壁）
 *   SG.wheel.light(i)               中獎的那一格亮起來（-1 = 取消）
 *   SG.wheel.close()                沉回地面
 *   SG.wheel.update(dt)             每幀呼叫
 *   SG.wheel.busy                   正在升起／轉動／下沉
 *   SG.wheel.center / .top(out) / .hub(out) / .tip(out)   石輪圓心（世界座標）、指針底下那一格、輪轂、指針尖端（放特效、標字、擺鏡頭用） */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, sm = SG.smooth;
  var W = SG.wheel = { busy: false, on: false, N: 9, landed: 0 };
  var N = W.N, STEP = Math.PI * 2 / N, PI = Math.PI, rnd = Math.random;
  var snd = { grind: null, spin: null, fric: null, roll: null, set: false, sw: false };   // 音效（sfx.js）的持續音：升起／下沉的磨石聲、轉動、摩擦、小鼓滾奏
  function wp(y) { return { x: 0, y: y === undefined ? CY : y, z: CZ }; }
  function stopSnd(f) { ['grind', 'spin', 'fric', 'roll'].forEach(function (k) { if (snd[k]) { snd[k].stop(f); snd[k] = null; } }); }
  /* 尺寸（公尺，石輪的軸是 z，正面朝 +z）：外緣、石環內緣、符文帶外緣（格子的內緣）、輪轂 */
  var R = 3.3, RI = 2.9, RB = 1.5, RH = 0.82;
  var ZP = 0.15, ZRIM = 0.3, ZBAR = 0.23, ZHUB = 0.3;         // 各部分正面的高度：石板、石環、石條、輪轂
  var LIFT = 0.03;                                          // 貼花浮在石面上多高（避開表面的起伏）
  var CY = 3.45, CZ = 8.2, TILT = -0.1;                     // 立在露台護牆外面：圓心的高度、z、往後仰的角度
  var RL = 2.26;                                            // 獎項的字在半徑多少的地方（也是每塊石板的中心）
  var PY = R + 0.42, PZ = ZRIM + 0.2, PTIP = 0.84;          // 指針：轉軸的位置、水晶尖端離轉軸多遠
  var STARC = [0.26, 0.62, 2.0];                            // 水晶的光：星藍（HDR、線性）
  var POOL_Y = (RI + R) / 2;                                // 水晶映在石環上的那片光，中心在半徑多少的地方
  var BARW = 0.075;                                         // 石條的半寬
  var BRK = 0.47;                                           // 煞車塊在水平線以上幾弧度（石輪兩側、露台火盆的上方）
  W.center = new THREE.Vector3(0, CY, CZ);

  /* ==================================================================== 模型 */
  /* 圓角圓柱（軸是 z）、圓角圓環 */
  function cyl(r, z0, z1, rad) {
    var zc = (z0 + z1) / 2, hz = (z1 - z0) / 2 - rad, rr = r - rad;
    return { d: function (x, y, z) {
      var qx = Math.sqrt(x * x + y * y) - rr, qz = Math.abs(z - zc) - hz, ox = qx > 0 ? qx : 0, oz = qz > 0 ? qz : 0;
      return Math.sqrt(ox * ox + oz * oz) + Math.min(Math.max(qx, qz), 0) - rad;
    }, bb: [-r, -r, z0, r, r, z1] };
  }
  function annulus(r0, r1, z0, z1, rad) {
    var rm = (r0 + r1) / 2, rw = (r1 - r0) / 2 - rad, zc = (z0 + z1) / 2, hz = (z1 - z0) / 2 - rad;
    return { d: function (x, y, z) {
      var qx = Math.abs(Math.sqrt(x * x + y * y) - rm) - rw, qz = Math.abs(z - zc) - hz, ox = qx > 0 ? qx : 0, oz = qz > 0 ? qz : 0;
      return Math.sqrt(ox * ox + oz * oz) + Math.min(Math.max(qx, qz), 0) - rad;
    }, bb: [-r1, -r1, z0, r1, r1, z1] };
  }
  /* 第 i 格中心的方向（i = 0 在正上方，順時針排）；石條與銅釘在兩格之間 */
  function ang(i) { return PI / 2 - i * STEP; }
  var SLAB = [0x595652, 0x33312f], RIMC = [0x8b8276, 0x4c453d];
  // 風化：有刻字的面只有淺淺的起伏（貼花浮在上面，起伏太大會穿出來）；石環與石條粗一點
  function flat(x, y, z) { return N3(x * 0.9 + 3, y * 0.9, z * 0.9) * 0.012 + N3(x * 4.3, y * 4.3, z * 4.3) * 0.006 + N3(x * 13, y * 13, z * 13) * 0.0022; }
  function worn(x, y, z) { return N3(x * 0.9 + 3, y * 0.9, z * 0.9) * 0.014 + N3(x * 4.3, y * 4.3, z * 4.3) * 0.011 + N3(x * 13, y * 13, z * 13) * 0.004; }
  function hammer(x, y, z) { return N3(x * 11, y * 11, z * 11) * 0.005; }       // 鍛打的痕跡
  function metals(M) {
    return M.mat('iron', { color: SG.lin(0x3b3834), rough: 0.6, metal: 0.85, det: 1, amt: 0.6 })
      .mat('bronze', { color: SG.lin(0x8c6a34), rough: 0.42, metal: 1.0, det: 1, amt: 0.5 });
  }
  function patina() { return kit.mottle(SG.lin(0x9a7638), SG.lin(0x47492f), 3.0, 2.0, 9); }

  /* 框架：石環、石條、輪轂、符文帶的底。九個格子是空的 */
  function frameModel() {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.058, aoScale: 0.3, matSoft: 0.02, dispMax: 0.1 });
    M.bone('root', null, [0, 0, 0]);
    M.mat('slab', { color: SG.lin(0x4c4a47), rough: 0.8, det: 1, amt: 1.0 })
      .mat('stone', { color: SG.lin(0x7d756a), rough: 0.9, det: 1, amt: 1.0 })
      .mat('bronze', { color: SG.lin(0x8c6a34), rough: 0.42, metal: 1.0, det: 1, amt: 0.5 });
    var slabCol = kit.mottle(SG.lin(SLAB[0]), SG.lin(SLAB[1]), 0.9, 2.0, 3);
    var rimCol = kit.mottle(SG.lin(RIMC[0]), SG.lin(RIMC[1]), 1.3, 2.2, 11);
    var pat = patina();
    var chip = function (x, y, z) {                           // 石環的外緣一塊塊崩掉
      var r = Math.sqrt(x * x + y * y), e = sm(R - 0.2, R, r) * sm(0.1, 0.26, Math.abs(z)) + sm(RI + 0.16, RI, r) * sm(0.2, 0.3, z) * 0.6;
      return flat(x, y, z) - Math.min(1, e) * Math.max(0, N3(x * 2.4 + 11, y * 2.4, z * 2.4) + 0.08) * 0.1;
    };
    var i, a, c, s, rm = (RB + RI) / 2, rp = (RI + R) / 2;
    M.add(cyl(RB, -ZP, ZP, 0.03), { mat: 'slab', color: slabCol, disp: flat });                             // 符文帶的底（只到格子的內緣）
    M.add(annulus(RI, R, -0.2, ZRIM, 0.06), { mat: 'stone', color: rimCol, disp: chip, k: 0.03 });          // 外圈的石環
    M.add(annulus(RB - 0.08, RB + 0.08, -ZP - 0.03, ZBAR, 0.04), { mat: 'stone', color: rimCol, disp: worn, k: 0.03 });   // 符文帶外緣的一道環
    M.add(cyl(RH, -ZP - 0.03, ZHUB, 0.05), { mat: 'stone', color: rimCol, disp: flat, k: 0.03 });           // 輪轂
    M.add(annulus(0.3, 0.42, 0.2, ZHUB + 0.09, 0.03), { mat: 'bronze', color: pat, k: 0.015 });             // 輪轂上的銅環與銅軸
    M.add(P.ellipsoid([0, 0, ZHUB], [0.2, 0.2, 0.16]), { mat: 'bronze', color: pat, k: 0.02 });
    for (i = 0; i < N; i++) {
      a = ang(i + 0.5); c = Math.cos(a); s = Math.sin(a);
      M.add(P.box([c * rm, s * rm, (ZBAR - ZP - 0.03) / 2], [(RI - RB) / 2 + 0.06, BARW, (ZBAR + ZP + 0.03) / 2], 0.04, [0, 0, a]), { mat: 'stone', color: rimCol, disp: worn, k: 0.03 });   // 格子之間的石條
      M.add(P.ellipsoid([c * rp, s * rp, ZRIM], [0.125, 0.125, 0.12]), { mat: 'bronze', color: pat, k: 0.012 });                                                          // 銅釘
    }
    // 石環是一塊塊石頭砌起來的：每一格兩道接縫（避開銅釘與格子正中央的記號）
    for (i = 0; i < N * 2; i++) {
      a = ang(i * 0.5 + 0.25); c = Math.cos(a); s = Math.sin(a);
      M.add(P.box([c * (rp + 0.05), s * (rp + 0.05), ZRIM + 0.03], [(R - RI) / 2 + 0.07, 0.034, 0.1], 0.01, [0, 0, a]), { mat: 'stone', sub: true, k: 0.035 });
    }
    // 石環上的幾道裂痕
    [[0.35, 0.05], [2.3, -0.04], [4.4, 0.06]].forEach(function (q) {
      var a0 = q[0], c0 = Math.cos(a0), s0 = Math.sin(a0), a1 = a0 + q[1], c1 = Math.cos(a1), s1 = Math.sin(a1);
      M.add(P.chain([[c0 * (RI - 0.05), s0 * (RI - 0.05), ZRIM, 0.014], [c1 * (RI + 0.2), s1 * (RI + 0.2), ZRIM, 0.022], [c0 * (R + 0.02), s0 * (R + 0.02), ZRIM - 0.03, 0.03]]), { mat: 'stone', sub: true, k: 0.02 });
    });
    M.build();
    return M;
  }

  /* 一塊石板：扇形的深色板岩，剛好嵌進兩根石條之間。模型的原點在石板的中心（半徑 RL 的地方），飛行時繞著自己轉 */
  function wedgeModel() {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.058, aoScale: 0.3, matSoft: 0.02, dispMax: 0.05 });
    M.bone('root', null, [0, 0, 0]);
    M.mat('slab', { color: SG.lin(0x4c4a47), rough: 0.8, det: 1, amt: 1.0 });
    var slabCol = kit.mottle(SG.lin(SLAB[0]), SG.lin(SLAB[1]), 0.9, 2.0, 3);
    var h = STEP / 2, ch = Math.cos(h), sh = Math.sin(h), r0 = RB + 0.05, r1 = RI + 0.03, rad = 0.035, gap = BARW - 0.015;
    M.add({ d: function (x, y, z) {
      y += RL;
      var r = Math.sqrt(x * x + y * y);
      var q1 = Math.max(r0 - r, r - r1) + rad, q2 = Math.abs(x) * ch - y * sh + gap + rad, q3 = Math.abs(z) - ZP + rad;
      var o1 = q1 > 0 ? q1 : 0, o2 = q2 > 0 ? q2 : 0, o3 = q3 > 0 ? q3 : 0;
      return Math.sqrt(o1 * o1 + o2 * o2 + o3 * o3) + Math.min(Math.max(q1, q2, q3), 0) - rad;
    }, bb: [-r1 * sh, r0 * ch - RL - 0.05, -ZP, r1 * sh, r1 - RL, ZP] }, { mat: 'slab', color: slabCol, disp: function (x, y, z) { return flat(x, y + RL, z); } });
    M.build();
    return M;
  }

  /* 指針的支架：兩根鍛鐵的立柱從石輪背後伸上來，在上方往前彎、合成一道哥德式的尖拱（兩邊各是一段弧，在拱頂交出一個尖），
   * 拱的內側各有兩枚尖齒。拱頂的吊架另外雕（hangerModel） */
  function archModel() {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.025, aoScale: 0.2, matSoft: 0.008, dispMax: 0.02 });
    M.bone('root', null, [0, 0, 0]);
    metals(M);
    var zb = -0.5, ya = R + 0.8, pat = patina();
    var B = [[0.85, R + 0.05, zb], [0.85, R + 0.62, zb + 0.3], [0.4, R + 0.62, PZ - 0.05], [0, ya, PZ]];   // 弧（三次貝茲曲線，右邊；左邊鏡射）
    function arc(t, sg, r) {
      var a = (1 - t) * (1 - t) * (1 - t), b = 3 * t * (1 - t) * (1 - t), c = 3 * t * t * (1 - t), d = t * t * t;
      return [sg * (B[0][0] * a + B[1][0] * b + B[2][0] * c + B[3][0] * d), B[0][1] * a + B[1][1] * b + B[2][1] * c + B[3][1] * d, B[0][2] * a + B[1][2] * b + B[2][2] * c + B[3][2] * d, r];
    }
    [-1, 1].forEach(function (sg) {
      var pts = [[sg * 0.85, R - 1.1, zb, 0.08]], i, p, q;
      for (i = 0; i <= 14; i++) pts.push(arc(i / 14, sg, 0.072 - 0.022 * i / 14));
      M.add(P.chain(pts), { mat: 'iron', disp: hammer, k: 0.02 });
      [[0.46, 0.2, 0.036], [0.72, 0.13, 0.028]].forEach(function (c) {                                                       // 尖拱內側的尖齒
        p = arc(c[0], sg, 0); q = arc(c[0] + 0.1, sg, 0);
        M.add(P.cone(p, [p[0] - sg * c[1] * 0.75, p[1] - c[1] * 0.7 + (q[1] - p[1]) * 0.6, p[2] + 0.04], c[2], 0.005), { mat: 'iron', k: 0.03 });
      });
      M.add(P.torus([sg * 0.85, R + 0.05, zb], 0.078, 0.026), { mat: 'bronze', color: pat, k: 0.008 });                     // 立柱上的銅箍（弧從這裡起）
      M.add(P.torus([sg * 0.85, R - 0.02, zb], 0.08, 0.014), { mat: 'bronze', color: pat, k: 0.006 });
    });
    M.build();
    return M;
  }

  /* 拱頂的吊架：細的鍛鐵件（網格比支架細三倍，卷飾、銷子這些小東西才雕得出來）。
   *   拱頂一顆銅結，上面立著一枚八芒星的尖飾；兩側各一道往內捲的鍛鐵卷飾，中間一道銅箍把它們跟吊桿束在一起；
   *   吊桿底下分成前後兩片的叉頭，一根銷子穿過指針頂端的環 —— 指針就繞著這根銷子擺動 */
  function hangerModel() {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.0115, aoScale: 0.07, matSoft: 0.004, dispMax: 0.008 });
    M.bone('root', null, [0, 0, 0]);
    metals(M);
    var ya = R + 0.8, yc = ya - 0.175, pat = patina(), fine = function (x, y, z) { return N3(x * 34, y * 34, z * 34) * 0.0018; }, i;
    M.add(P.ellipsoid([0, ya, PZ], [0.088, 0.068, 0.088]), { mat: 'bronze', color: pat });                  // 拱頂的銅結
    [-1, 1].forEach(function (sg) {
      M.add(P.torus([0, ya + sg * 0.05, PZ], 0.058, 0.016), { mat: 'iron', k: 0.006 });                     // 銅結上下各一道鐵箍
      // 卷飾：從拱的下緣起頭，往吊桿那一側捲進去，越捲越細，末端收成一顆小圓珠
      var pts = [], n = 30, r, a;
      for (i = 0; i <= n; i++) {
        r = 0.108 - 0.08 * i / n; a = 0.96 + i / n * 1.42 * PI * 2;
        pts.push([sg * (0.172 + Math.cos(a) * r), yc + Math.sin(a) * r, PZ - 0.05 + 0.03 * i / n, 0.02 - 0.009 * i / n]);
      }
      M.add(P.chain(pts), { mat: 'iron', disp: fine, k: 0.008 });
      M.add(P.sphere(pts[n], 0.021), { mat: 'iron', k: 0.004 });
    });
    // 尖飾：一枚八芒星（四長四短），立在一根車出珠節的短柱上
    var ys = ya + 0.275, star = SG.lin(0xcaa050);
    M.add(P.cone([0, ya + 0.05, PZ], [0, ys - 0.1, PZ], 0.03, 0.018), { mat: 'iron', k: 0.01 });
    M.add(P.ellipsoid([0, ya + 0.105, PZ], [0.04, 0.019, 0.04]), { mat: 'bronze', color: pat, k: 0.004 });
    for (i = 0; i < 8; i++) {
      var sa = i * PI / 4, sl = i % 2 ? 0.068 : 0.125;
      M.add(P.cone([0, ys, PZ], [Math.sin(sa) * sl, ys + Math.cos(sa) * sl, PZ], i % 2 ? 0.02 : 0.026, 0.0015), { mat: 'bronze', color: function (x, y, z, o) { o[0] = star[0]; o[1] = star[1]; o[2] = star[2]; }, k: 0.01 });
    }
    // 吊桿、束住卷飾的銅箍、叉頭與銷子
    M.add(P.cone([0, ya - 0.05, PZ], [0, PY + 0.15, PZ], 0.028, 0.025), { mat: 'iron', disp: fine, k: 0.008 });
    M.add(P.ellipsoid([0, yc, PZ - 0.012], [0.078, 0.026, 0.05]), { mat: 'bronze', color: pat, k: 0.006 });
    M.add(P.ellipsoid([0, PY + 0.16, PZ], [0.046, 0.024, 0.07]), { mat: 'iron', k: 0.006 });
    [-1, 1].forEach(function (sg) {
      M.add(P.chain([[0, PY + 0.15, PZ + sg * 0.05, 0.022], [0, PY + 0.09, PZ + sg * 0.064, 0.021], [0, PY - 0.035, PZ + sg * 0.064, 0.018]]), { mat: 'iron', disp: fine, k: 0.008 });
      M.add(P.sphere([0, PY, PZ + sg * 0.09], 0.03), { mat: 'bronze', color: pat, k: 0.003 });               // 銷子兩頭的銅帽
    });
    M.add(P.cone([0, PY, PZ - 0.09], [0, PY, PZ + 0.09], 0.016, 0.016), { mat: 'iron', k: 0.003 });
    M.build();
    return M;
  }

  /* 指針的鑲座（座標以銷子為原點，往下是 -y；整支繞著原點擺動）：
   *   頂端一個環套在銷子上 → 車出珠節的短頸 → 一口倒扣的鐘形座，罩住水晶的頂端；鐘口一圈繩紋箍，六顆小小的月光石嵌在上面 →
   *   六根鷹爪從鐘口伸出來，順著水晶的六道稜往下扣住它 → 背後一彎細細的新月，從短頸後面繞過去，兩個月牙尖朝下，把水晶抱在中間（月牙尖各收一顆圓珠）。
   *   鎏金：凸出來的地方是亮的金，凹處與常摸不到的地方露出發黑的銅 */
  var CR_TOP = -0.135, CR_GIRD = -0.28, CR_END = -0.57, CR_R0 = 0.058, CR_R1 = 0.118, CR_R2 = 0.084, CR_CH = 0.14;   // 水晶：頂、腰、收尖處的高度與半徑；稜上那道窄切面的半角。
  // 中段收得夠細，正面那個切面才會微微朝下：平常的鏡頭看過去，它反射到的是暗的地面，不是環境貼圖裡的那團火光（不然整面會泛一層粉紅）
  function mountModel() {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.0085, aoScale: 0.045, matSoft: 0.003, dispMax: 0.004 });
    M.bone('root', null, [0, 0, 0]);
    M.mat('gilt', { color: SG.lin(0xe2b452), rough: 0.34, metal: 1.0, det: 1, amt: 0.3 })
      .mat('moon', { color: SG.lin(0xa9d4ff), rough: 0.12, emis: 2.6 });
    var gilt = kit.mottle(SG.lin(0xe8ba56), SG.lin(0x7d5c2a), 15, 1.7, 5), k, a, c, s;
    M.add(P.torus([0, 0, 0], 0.041, 0.0155, [PI / 2, 0, 0]), { mat: 'gilt', color: gilt });                                    // 套在銷子上的環
    M.add(P.cone([0, -0.048, 0], [0, -0.105, 0], 0.02, 0.03), { mat: 'gilt', color: gilt, k: 0.008 });                        // 短頸
    M.add(P.ellipsoid([0, -0.074, 0], [0.043, 0.016, 0.043]), { mat: 'gilt', color: gilt, k: 0.005 });                        // 珠節
    M.add(P.ellipsoid([0, -0.158, 0], [0.088, 0.064, 0.088]), { mat: 'gilt', color: gilt, k: 0.008 });                        // 鐘形座
    M.add(P.box([0, -0.158 - 0.1, 0], [0.2, 0.1, 0.2], 0.001), { sub: true, k: 0.004 });                                       // 鐘口削平
    M.add(P.torus([0, -0.156, 0], 0.088, 0.0125), { mat: 'gilt', color: gilt, k: 0.004 });                                     // 鐘口的箍
    M.add(P.torus([0, -0.106, 0], 0.056, 0.009), { mat: 'gilt', color: gilt, k: 0.003 });
    for (k = 0; k < 6; k++) {
      a = k * PI / 3; c = Math.cos(a); s = Math.sin(a);
      // 鷹爪：沿著水晶的稜（腰以下水晶慢慢變細，爪尖咬進去一點）
      M.add(P.chain([[c * 0.078, -0.148, s * 0.078, 0.016], [c * 0.106, -0.19, s * 0.106, 0.0165], [c * 0.127, -0.25, s * 0.127, 0.015],
        [c * 0.128, -0.3, s * 0.128, 0.013], [c * 0.121, -0.345, s * 0.121, 0.0105], [c * 0.109, -0.385, s * 0.109, 0.005]]), { mat: 'gilt', color: gilt, k: 0.005 });
      a += PI / 6; c = Math.cos(a); s = Math.sin(a);
      M.add(P.sphere([c * 0.079, -0.133, s * 0.079], 0.0155), { mat: 'moon', k: 0.002 });                                      // 月光石
    }
    // 新月：兩個圓相減，壓成一片薄板；在水晶的背後（-z）
    var c1 = -0.315, r1 = 0.262, c2 = -0.358, r2 = 0.244, z0 = -0.052, hz = 0.015, rad = 0.011;
    M.add({ d: function (x, y, z) {
      var q = Math.max(Math.sqrt(x * x + (y - c1) * (y - c1)) - r1, r2 - Math.sqrt(x * x + (y - c2) * (y - c2))) + rad, qz = Math.abs(z - z0) - hz + rad;
      var o1 = q > 0 ? q : 0, o2 = qz > 0 ? qz : 0;
      return Math.sqrt(o1 * o1 + o2 * o2) + Math.min(Math.max(q, qz), 0) - rad;
    }, bb: [-r1, c1 - r1, z0 - hz, r1, c1 + r1, z0 + hz] }, { mat: 'gilt', color: gilt, k: 0.006 });
    var hy = (c1 + c2) / 2 - (r1 * r1 - r2 * r2) / (2 * (c1 - c2)), hx = Math.sqrt(r1 * r1 - (hy - c1) * (hy - c1));        // 兩個圓的交點 = 月牙尖
    [-1, 1].forEach(function (sg) { M.add(P.sphere([sg * (hx - 0.006), hy + 0.012, z0], 0.0165), { mat: 'gilt', color: gilt, k: 0.005 }); });
    M.build();
    return M;
  }

  /* 水晶：一顆切過的星藍水晶。六個大切面，六道稜各削出一道窄切面；上段（冠）收進鐘形座，中段微微收細，下段收成一個尖。
   * 每個切面各自一組頂點（法線就是面的法線，受光時一整面一起亮）；aE = 離這個切面邊緣多遠（公尺），著色器拿它畫稜線上的亮邊 */
  function crystalGeo() {
    var pos = [], nor = [], ae = [], rings = [], tip = [0, -PTIP, 0], i, k;
    [[CR_TOP, CR_R0], [CR_GIRD, CR_R1], [CR_END, CR_R2]].forEach(function (q) {
      var ring = [];
      for (k = 0; k < 6; k++) [-CR_CH, CR_CH].forEach(function (d) { var t = k * PI / 3 + d; ring.push([Math.cos(t) * q[1], q[0], Math.sin(t) * q[1]]); });
      rings.push(ring);
    });
    function face(pts, up) {
      var n = pts.length, cx = 0, cy = 0, cz = 0, nx = 0, ny = 0, nz = 0, j, p, q, l;
      for (j = 0; j < n; j++) {
        p = pts[j]; q = pts[(j + 1) % n]; cx += p[0] / n; cy += p[1] / n; cz += p[2] / n;
        nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
      }
      l = Math.sqrt(nx * nx + ny * ny + nz * nz); nx /= l; ny /= l; nz /= l;
      if ((up ? ny : nx * cx + nz * cz) < 0) { pts = pts.slice().reverse(); nx = -nx; ny = -ny; nz = -nz; }
      for (j = 0; j < n; j++) {
        p = pts[j]; q = pts[(j + 1) % n];
        var ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], el = Math.sqrt(ex * ex + ey * ey + ez * ez), wx = cx - p[0], wy = cy - p[1], wz = cz - p[2];
        var tx = wy * ez - wz * ey, ty = wz * ex - wx * ez, tz = wx * ey - wy * ex;
        pos.push(cx, cy, cz, p[0], p[1], p[2], q[0], q[1], q[2]);
        nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
        ae.push(Math.sqrt(tx * tx + ty * ty + tz * tz) / el, 0, 0);
      }
    }
    face(rings[0], true);
    for (i = 0; i < 2; i++) for (k = 0; k < 12; k++) face([rings[i][k], rings[i][(k + 1) % 12], rings[i + 1][(k + 1) % 12], rings[i + 1][k]]);
    for (k = 0; k < 12; k++) face([rings[2][k], rings[2][(k + 1) % 12], tip]);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aE', new THREE.Float32BufferAttribute(ae, 1));
    g.computeBoundingSphere();
    return g;
  }
  /* 水晶在高度 y 的半徑（往表面放星芒用） */
  function crystalR(y) {
    return y > CR_GIRD ? CR_R0 + (CR_R1 - CR_R0) * (CR_TOP - y) / (CR_TOP - CR_GIRD) : y > CR_END ? CR_R1 + (CR_R2 - CR_R1) * (CR_GIRD - y) / (CR_GIRD - CR_END) : CR_R2 * (y + PTIP) / (CR_END + PTIP);
  }

  /* 水晶的材質：表面是標準的 PBR（吃場景的月光、火光與環境反射，切面會一面一面地反光），裡面的東西全部算在自發光裡 ——
   *   光芯  沿著水晶的軸有一道細細的光，往尖端流動。視線先在切面上折射，再算折射後的那條線離軸多近：
   *         所以每個切面看到的光芯位置都不一樣（被切面折斷、錯開），鏡頭或指針一動就跟著變，看得出它在水晶「裡面」
   *   火彩  折射後的視線打到對面的切面再反射出去，剛好對到光源（背後的月亮、底下的火盆）的那幾面會閃一下
   *   雲霧  水晶裡淡淡的絮狀紋（有視差）
   *   稜線  切面的邊緣一道細細的亮邊；尖端是白熱的
   * uGlow = 整體的亮度（平常 1；撥過銅釘、轉動、中獎時變亮）、uCol = 光的顏色（平常是星藍，中獎時染上那一格的顏色） */
  var CRYSTAL_FS = [
    '{',
    '  vec3 cN = normalize(vNo), cV = normalize(vCo - vPo);',
    '  float cnv = clamp(dot(cN, cV), 0.0, 1.0), cfr = pow(1.0 - cnv, 4.0);',
    '  vec3 cD = refract(-cV, cN, 0.64);',
    '  float cs = clamp(-dot(vPo.xz, cD.xz) / (dot(cD.xz, cD.xz) + 1e-5), 0.0, 0.3);',
    '  vec3 cC = vPo + cD * cs;',
    '  float crad = length(cC.xz), ch = cC.y;',
    '  float calong = smoothstep(Y_TIP, Y_TIP + 0.09, ch) * smoothstep(Y_TOP + 0.02, Y_TOP - 0.1, ch);',
    '  float ctaper = clamp((ch - Y_TIP) / 0.27, 0.18, 1.0);',
    '  float cn = texture2D(uNoiseT, vec2(ch * 0.9 + uTime * 0.13, crad * 2.0 - uTime * 0.06)).r;',
    '  float cflow = 0.7 + 0.3 * sin(ch * 24.0 + uTime * 3.6 + cn * 5.0);',
    '  float cw = mix(0.011, 0.025, cn) * ctaper;',
    '  float ccore = exp(-crad * crad / (cw * cw)) * calong * cflow;',
    '  float chalo = exp(-crad * crad / (0.0042 * ctaper * ctaper)) * calong;',
    '  vec3 cX = vPo + cD * (2.0 * cs + 0.03);',
    '  float cac = (floor(atan(cX.z, cX.x) / 1.0471976) + 0.5) * 1.0471976;',
    '  vec3 cR = reflect(cD, normalize(vec3(-cos(cac), 0.1, -sin(cac))));',
    '  float cdl = dot(cR, normalize(vL1)), cb1 = pow(max(cdl, 0.0), 8.0), cb2 = pow(max(dot(cR, normalize(vL2)), 0.0), 10.0);',
    '  float cfac = mix(0.4, 1.7, smoothstep(-0.7, 0.75, cdl));',
    '  float cveil = smoothstep(0.5, 0.95, texture2D(uNoiseT, (vPo.xy + cD.xy * 0.06) * 2.6 + vec2(vPo.z * 1.7, uTime * 0.01)).g);',
    '  float cew = max(0.0032, fwidth(vE) * 1.25), cedge = 1.0 - smoothstep(0.0, cew, vE);',
    '  float ctip = smoothstep(Y_TIP + 0.16, Y_TIP, vPo.y);',
    '  vec3 chot = uCol * 1.33 + vec3(0.375);',
    '  vec3 cE = uCol * (0.045 + 0.24 * chalo + 0.2 * cveil) * cfac * (0.55 + 0.45 * uGlow);',
    '  cE += chot * ccore * (0.45 + 0.55 * uGlow);',
    '  cE += (chot * cb1 * 0.5 + vec3(1.7, 0.95, 0.4) * cb2 * 0.18) * (0.6 + 0.4 * uGlow);',
    '  cE += chot * ctip * ctip * 0.5 * uGlow;',
    '  cE *= 1.0 - 0.55 * cfr;',
    '  cE += mix(uCol, vec3(1.0), 0.5) * cedge * (0.3 + 0.5 * cfr) * (0.55 + 0.45 * uGlow);',
    '  totalEmissiveRadiance += cE;',
    '}'
  ].join('\n').replace(/Y_TIP/g, '(' + (-PTIP).toFixed(3) + ')').replace(/Y_TOP/g, '(' + CR_TOP.toFixed(3) + ')');
  function crystalMat() {
    var m = new THREE.MeshPhysicalMaterial({ color: 0x0a1c3c, roughness: 0.07, metalness: 0, ior: 2.0, specularIntensity: 0.7, envMapIntensity: 0.9 });
    var u = m.userData.u = {
      uTime: { value: 0 }, uGlow: { value: 1 }, uCol: { value: new THREE.Vector3().fromArray(STARC) }, uNoiseT: { value: SG.assets.tex.noise },
      uL1: { value: SG.env && SG.env.MOON_DIR ? SG.env.MOON_DIR.clone() : new THREE.Vector3(-0.42, 0.62, -0.66).normalize() },   // 背後的月亮
      uL2: { value: new THREE.Vector3(0.1, -0.72, 0.68).normalize() }                                                           // 底下露台的火盆
    };
    m.customProgramCacheKey = function () { return 'wheel-crystal'; };
    m.onBeforeCompile = function (sh) {
      for (var k in u) sh.uniforms[k] = u[k];
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aE;\nuniform vec3 uL1;\nuniform vec3 uL2;\nvarying vec3 vPo;\nvarying vec3 vNo;\nvarying vec3 vCo;\nvarying vec3 vL1;\nvarying vec3 vL2;\nvarying float vE;\n')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ mat3 cm = mat3(modelMatrix); vPo = position; vNo = normal; vE = aE; vCo = (cameraPosition - modelMatrix[3].xyz) * cm; vL1 = uL1 * cm; vL2 = uL2 * cm; }\n');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uNoiseT;\nuniform float uTime;\nuniform float uGlow;\nuniform vec3 uCol;\nvarying vec3 vPo;\nvarying vec3 vNo;\nvarying vec3 vCo;\nvarying vec3 vL1;\nvarying vec3 vL2;\nvarying float vE;\n')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + CRYSTAL_FS);
    };
    return m;
  }

  /* 水晶的光映在石環上：貼在石環正面、指針尖端附近的一片光。用「乘上去」的混合（原本的顏色 ×(1 + 光)），
   * 石頭原本的明暗、接縫、紋路都還在，只是被照亮、染藍 —— 看起來是光打在石頭上，不是一片霧浮在前面。只蓋石環，不蓋鏤空的格子 */
  function poolMat() {
    return new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec2 vP;\nvoid main(){ vP = position.xy + vec2(0.0, ' + POOL_Y.toFixed(3) + '); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uC;\nvarying vec2 vP;\nvoid main(){ float r = length(vP);\n' +
        '  float band = smoothstep(' + (RI - 0.01).toFixed(3) + ', ' + (RI + 0.07).toFixed(3) + ', r) * smoothstep(' + (R + 0.01).toFixed(3) + ', ' + (R - 0.07).toFixed(3) + ', r);\n' +
        '  vec2 q = (vP - vec2(0.0, ' + (PY - PTIP + 0.1).toFixed(3) + ')) / vec2(0.5, 0.3);\n' +
        '  gl_FragColor = vec4(uC * exp(-dot(q, q) * 2.4) * band, 1.0); }',
      transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
    });
  }

  /* 煞車塊（左右各一）：一塊銅塊壓在石環的外緣上，鍛鐵的臂從石輪背後繞出來托著它。sg = -1 左、+1 右 */
  function brakeModel(sg) {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.034, aoScale: 0.25, matSoft: 0.01, dispMax: 0.03 });
    M.bone('root', null, [0, 0, 0]);
    metals(M);
    var ex = sg * Math.cos(BRK), ey = Math.sin(BRK), a = Math.atan2(ey, ex);
    function at(r, z, rr) { return [ex * r, ey * r, z, rr]; }
    M.add(P.box([ex * (R + 0.125), ey * (R + 0.125), 0.06], [0.11, 0.3, 0.21], 0.035, [0, 0, a]), { mat: 'bronze', color: patina(), disp: hammer, k: 0.01 });   // 銅塊
    M.add(P.box([ex * (R + 0.26), ey * (R + 0.26), 0.06], [0.05, 0.36, 0.11], 0.02, [0, 0, a]), { mat: 'iron', disp: hammer, k: 0.02 });                       // 背板
    M.add(P.chain([at(R + 0.28, 0.06, 0.07), at(R + 0.5, -0.08, 0.075), at(R + 0.5, -0.46, 0.08), at(R - 0.9, -0.52, 0.085)]), { mat: 'iron', disp: hammer, k: 0.03 });   // 鐵臂
    M.build();
    return M;
  }

  /* ==================================================================== 貼花的幾何 */
  /* 一整面的平面投影（uv = 位置 / 直徑），只在有刻字的地方鋪面（透明的地方也要算光照，鋪得越少越省）；
   * aF = 這一塊的發光強度用第幾個（0..N-1 = 各格的字與石環上的記號、N = 符文帶、N+1 = 輪轂）
   * color（四個分量）= 每一格刻字的明暗與不透明度（石板還沒嵌進來的格子，字是看不見的）
   * aQ = 在長方形裡的位置（-1..1），給「字映在石面上的光」用；圓環用不到，填 9 */
  var NF = N + 2;
  function decalGeo() {
    var pos = [], nor = [], uv = [], af = [], col = [], aq = [], idx = [], i;
    function vert(x, y, z, f, qx, qy) {
      pos.push(x, y, z); nor.push(0, 0, 1); uv.push(x / (2 * R) * 0.98 + 0.5, y / (2 * R) * 0.98 + 0.5); af.push(f); col.push(1, 1, 1, 1);
      aq.push(qx === undefined ? 9 : qx, qy === undefined ? 9 : qy);
      return pos.length / 3 - 1;
    }
    function ring(r0, r1, seg, z, f) {
      for (var j = 0; j < seg; j++) {
        var b0 = PI * 2 * j / seg, b1 = PI * 2 * (j + 1) / seg, c0 = Math.cos(b0), s0 = Math.sin(b0), c1 = Math.cos(b1), s1 = Math.sin(b1);
        var p = vert(c0 * r0, s0 * r0, z, f), q = vert(c0 * r1, s0 * r1, z, f), u = vert(c1 * r1, s1 * r1, z, f), v = vert(c1 * r0, s1 * r0, z, f);
        idx.push(p, q, u, p, u, v);
      }
    }
    /* 一塊長方形：中心在半徑 r、方向 a；hr = 沿半徑方向的半長、ht = 沿切線方向的半寬 */
    function quad(r, a, hr, ht, z, f) {
      var ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, cx = ux * r, cy = uy * r;
      var p = vert(cx - ux * hr - vx * ht, cy - uy * hr - vy * ht, z, f, -1, -1), q = vert(cx + ux * hr - vx * ht, cy + uy * hr - vy * ht, z, f, 1, -1);
      var u = vert(cx + ux * hr + vx * ht, cy + uy * hr + vy * ht, z, f, 1, 1), v = vert(cx - ux * hr + vx * ht, cy - uy * hr + vy * ht, z, f, -1, 1);
      idx.push(p, q, u, p, u, v);
    }
    for (i = 0; i < N; i++) {                                 // 每一格 8 個頂點（字 4 個、石環上的記號 4 個），排在最前面：調明暗時照這個順序找
      quad(RL, ang(i), 0.5, 0.74, ZP + LIFT, i);
      quad((RI + R) / 2, ang(i), 0.17, 0.12, ZRIM + LIFT, i);
    }
    ring(RH + 0.03, RB - 0.1, 40, ZP + LIFT, N);
    ring(0.44, RH - 0.05, 24, ZHUB + LIFT, N + 1);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(af, 1));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute('aQ', new THREE.Float32BufferAttribute(aq, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
  /* 鎏金：受場景燈光照亮的金屬貼花（跟石面一起明暗，不會像貼紙）；一點點自發光，讓背光的地方也讀得出字 */
  function inlayMat(tex) {
    return new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, transparent: true, alphaTest: 0.02, depthWrite: false, roughness: 0.58, metalness: 0.2,
      envMapIntensity: 0.7, emissive: 0x202020, emissiveMap: tex });
  }
  /* 發光：拿同一張刻字貼圖當遮罩（亮的是金箔的部分，深色的刻痕不亮），顏色與強度每一塊各自給。
   * 邊緣跟字一樣銳利；光暈由後製的 Bloom 產生。另外在字的周圍加一圈很淡的光（發亮的字映在石面上，
   * 往長方形的邊緣淡到零）—— 它在字的後面，不會讓字變糊 */
  function glowMat(tex) {
    var f = [], c = [], i; for (i = 0; i < NF; i++) { f.push(0); c.push(new THREE.Vector3(1, 1, 1)); }
    return new THREE.ShaderMaterial({
      uniforms: { tG: { value: tex }, uF: { value: f }, uC: { value: c } },
      vertexShader: 'attribute float aF; attribute vec2 aQ; uniform float uF[' + NF + ']; uniform vec3 uC[' + NF + ']; varying vec2 vUv; varying vec2 vQ; varying vec3 vC;\n' +
        'void main(){ vUv = uv; vQ = aQ; int f = int(aF + 0.5); vC = uC[f] * uF[f]; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tG; varying vec2 vUv; varying vec2 vQ; varying vec3 vC;\n' +
        'void main(){ if (vC.r + vC.g + vC.b < 0.003) discard; vec4 t = texture2D(tG, vUv);\n' +
        '  float m = t.a * smoothstep(0.05, 0.1, max(t.r, max(t.g, t.b)));\n' +
        '  vec2 q = clamp(1.0 - vQ * vQ, 0.0, 1.0); float pool = q.x * q.x * q.y * q.y * 0.075;\n' +
        '  gl_FragColor = vec4(vC * (m + pool), 1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    });
  }

  /* ==================================================================== 貼圖：鎏金的刻字 */
  var INK = 1024;
  var FNUM = "'Cinzel','Trajan Pro','Palatino Linotype','Book Antiqua','Times New Roman',serif";
  var FZH = "'Noto Serif TC','Source Han Serif TC','PMingLiU','Microsoft JhengHei',serif";
  /* 刻痕裡填的東西：金幣 = 金箔、乘倍 = 紫晶、再轉一次 = 翠玉、符文與記號 = 藍鋼。LITE = 受光那一側的亮邊 */
  var TONE = { coin: '#e2b95c', mul: '#cba6f7', spin: '#88e0b2', deco: '#465060' };       // 符文帶就在露台的火光底下：用深色的藍鋼，淺色會過曝
  var LITE = { coin: '#fff3cc', mul: '#f6ebff', spin: '#e6fff2', deco: '#8794a6' };
  var EDGE = 'rgba(10,8,6,0.92)';
  /* 亮起來的顏色（HDR、線性） */
  var GLOWC = { coin: [1.0, 0.52, 0.08], mul: [0.74, 0.3, 1.0], spin: [0.14, 1.0, 0.42], deco: [0.28, 0.52, 1.0] };
  /* 如尼符文（古弗薩克字母）的筆畫：寬 0.6、高 1 的格子，原點在左下 */
  var RUNES = [
    [[[0.12, 0], [0.12, 1]], [[0.12, 0.62], [0.5, 1]], [[0.12, 0.3], [0.5, 0.68]]],                 // ᚠ
    [[[0.1, 0], [0.1, 1], [0.5, 0.62], [0.5, 0]]],                                                  // ᚢ
    [[[0.14, 0], [0.14, 1]], [[0.14, 0.76], [0.5, 0.5], [0.14, 0.24]]],                             // ᚦ
    [[[0.14, 0], [0.14, 1], [0.5, 0.7]], [[0.14, 0.66], [0.5, 0.36]]],                              // ᚨ
    [[[0.12, 0], [0.12, 1], [0.48, 0.74], [0.12, 0.5], [0.5, 0]]],                                  // ᚱ
    [[[0.48, 0.92], [0.12, 0.5], [0.48, 0.08]]],                                                    // ᚲ
    [[[0.08, 0.05], [0.52, 0.95]], [[0.08, 0.95], [0.52, 0.05]]],                                   // ᚷ
    [[[0.12, 0], [0.12, 1]], [[0.48, 0], [0.48, 1]], [[0.12, 0.66], [0.48, 0.34]]],                 // ᚺ
    [[[0.12, 0], [0.12, 1]], [[0.48, 0], [0.48, 1]], [[0.12, 1], [0.3, 0.6], [0.48, 1]]],           // ᛗ（簡化）
    [[[0.3, 0], [0.3, 1]], [[0.06, 0.62], [0.3, 1], [0.54, 0.62]]],                                 // ᛏ
    [[[0.3, 0], [0.3, 1]], [[0.06, 1], [0.3, 0.55], [0.54, 1]]],                                    // ᛉ
    [[[0.3, 0], [0.54, 0.25], [0.3, 0.5], [0.06, 0.25], [0.3, 0]], [[0.3, 0.5], [0.06, 1]], [[0.3, 0.5], [0.54, 1]]],   // ᛟ（上下顛倒也成立）
    [[[0.14, 0], [0.14, 1]], [[0.14, 1], [0.48, 0.78], [0.14, 0.52], [0.48, 0.26], [0.14, 0]]],     // ᛒ
    [[[0.12, 0.2], [0.48, 0.5], [0.12, 0.8], [0.48, 1]], [[0.12, 0.2], [0.48, 0]]],                 // ᛊ
    [[[0.3, 0], [0.3, 1]], [[0.1, 0.7], [0.5, 0.3]]],                                               // ᚾ
    [[[0.12, 0], [0.12, 1], [0.48, 0.66]]]                                                          // ᛚ
  ];
  W.RUNES = RUNES;                                          // 換場的轉場（warp.js、rift.js）也用這一套
  /* 在目前的座標系畫一個符號。kind：數字 = 第幾個如尼符文、'sun' 'moon' 'fire' 'water' 'air' 'earth' 'star' = 鍊金術與星象的記號。h = 高度（像素） */
  function sigil(g, kind, h) {
    var i, r = h * 0.42;
    g.beginPath();
    if (typeof kind === 'number') {
      RUNES[kind % RUNES.length].forEach(function (line) { line.forEach(function (p, j) { var x = (p[0] - 0.3) * h, y = (0.5 - p[1]) * h; if (j) g.lineTo(x, y); else g.moveTo(x, y); }); });
    } else if (kind === 'sun') { g.arc(0, 0, r, 0, PI * 2); g.moveTo(r * 0.2, 0); g.arc(0, 0, r * 0.2, 0, PI * 2); }
    else if (kind === 'moon') { g.arc(0, 0, r, PI * 0.35, PI * 1.65); g.quadraticCurveTo(-r * 0.25, 0, r * Math.cos(PI * 0.35), r * Math.sin(PI * 0.35)); }
    else if (kind === 'star') { for (i = 0; i < 4; i++) { var a = i * PI / 4; g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(-Math.cos(a) * r, -Math.sin(a) * r); } }
    else {
      var up = kind === 'fire' || kind === 'air' ? -1 : 1;                 // 火、風：尖端朝上；水、土：尖端朝下
      g.moveTo(0, up * r); g.lineTo(r * 0.92, -up * r * 0.62); g.lineTo(-r * 0.92, -up * r * 0.62); g.closePath();
      if (kind === 'air' || kind === 'earth') { g.moveTo(-r * 0.75, up * r * 0.12); g.lineTo(r * 0.75, up * r * 0.12); }
    }
    g.stroke();
  }
  /* 一格獎項的字（座標原點在這一格的字的中心、+y 朝輪心）。o = { type, text, sub }；px = 每公尺幾個像素 */
  function label(g, o, px, fill) {
    var big = o.type === 'mul' ? 0.62 : o.type === 'spin' ? 0.45 : 0.43, w, sc;
    g.font = '700 ' + Math.round(big * px) + 'px ' + (o.type === 'spin' ? FZH : FNUM);
    w = g.measureText(o.text).width; sc = Math.min(1, 1.3 * px / w);           // 太長就壓窄，不要頂到兩邊的石條
    g.save(); g.translate(0, o.sub ? -0.13 * px : 0); g.scale(sc, 1);
    if (fill) g.fillText(o.text, 0, 0); else g.strokeText(o.text, 0, 0);
    g.restore();
    if (o.sub) {
      g.font = '700 ' + Math.round(0.23 * px) + 'px ' + FNUM;
      if (fill) g.fillText(o.sub, 0, 0.29 * px); else g.strokeText(o.sub, 0, 0.29 * px);
    }
  }
  function hubStar(g, px) {
    var r0 = 0.47 * px, r1 = (RH - 0.08) * px, i;
    g.beginPath(); g.arc(0, 0, r1, 0, PI * 2); g.stroke();
    g.beginPath();
    for (i = 0; i < 8; i++) { var a = i * PI / 4, b = a + PI / 8; g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.moveTo(Math.cos(b) * r0 * 1.15, Math.sin(b) * r0 * 1.15); g.lineTo(Math.cos(b) * r1 * 0.78, Math.sin(b) * r1 * 0.78); }
    g.stroke();
  }
  /* 鎏金刻字的三層：外圍一圈深色的刻痕 → 受光那一側（右下）的亮邊 → 填色。
   * draw(fill, wide)：fill = false 是描邊（線寬加上 wide）、true 是填色。亮邊的方向固定在輪面上，所以把位移轉回目前的座標系 */
  function inlay(g, px, tone, draw) {
    var m = g.getTransform(), il = 1 / Math.hypot(m.a, m.b), ox = 0.011 * px, oy = 0.015 * px;
    g.fillStyle = g.strokeStyle = EDGE; draw(false, 0.05 * px);
    g.save(); g.translate((ox * m.a + oy * m.b) * il, (ox * m.c + oy * m.d) * il);
    g.fillStyle = g.strokeStyle = LITE[tone]; draw(true, 0); g.restore();
    g.fillStyle = g.strokeStyle = TONE[tone]; draw(true, 0);
  }
  /* 磨損：金箔上一點一點剝落的小洞與刮痕（畫一次，之後每次重畫刻字都拿來挖洞） */
  function wearMask() {
    var cv = document.createElement('canvas'); cv.width = cv.height = 1024;
    var g = cv.getContext('2d'), s = 20240611, i;
    function rn() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    for (i = 0; i < 15000; i++) { g.fillStyle = 'rgba(0,0,0,' + (0.25 + 0.6 * rn()).toFixed(2) + ')'; g.beginPath(); g.arc(rn() * 1024, rn() * 1024, 0.4 + rn() * rn() * 1.9, 0, PI * 2); g.fill(); }
    g.lineCap = 'round';
    for (i = 0; i < 260; i++) {
      var x = rn() * 1024, y = rn() * 1024, a = rn() * PI * 2, l = 6 + rn() * 34;
      g.strokeStyle = 'rgba(0,0,0,' + (0.3 + 0.4 * rn()).toFixed(2) + ')'; g.lineWidth = 0.5 + rn() * 0.9;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    return cv;
  }
  var BAND = ['sun', 0, 1, 'fire', 2, 3, 'moon', 4, 5, 'water', 6, 7, 'star', 8, 9, 'air', 10, 11, 'sun', 12, 13, 'earth', 14, 15];
  var cvInk, cvWear, texInk;
  function paint(segs) {
    var t0 = performance.now(), g = cvInk.getContext('2d'), px = INK * 0.98 / (2 * R), c = INK / 2, i;
    function at(r, a, fn) { g.save(); g.translate(c + Math.sin(a) * r * px, c - Math.cos(a) * r * px); g.rotate(a); fn(); g.restore(); }
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, INK, INK);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (i = 0; i < N; i++) (function (o, i) {
      // 這一格的字
      at(RL, i * STEP, function () { inlay(g, px, o.type, function (fill, wide) { g.lineWidth = wide; label(g, o, px, fill); }); });
      // 石環上、這一格正中央的記號（菱形）
      at((RI + R) / 2, i * STEP, function () {
        inlay(g, px, o.type, function (fill, wide) {
          g.lineWidth = wide; g.beginPath(); g.moveTo(0, -0.12 * px); g.lineTo(0.06 * px, 0); g.lineTo(0, 0.12 * px); g.lineTo(-0.06 * px, 0); g.closePath();
          if (fill) g.fill(); else g.stroke();
        });
      });
    })(segs[i], i);
    // 內圈的符文帶
    for (i = 0; i < BAND.length; i++) (function (kind) {
      at((RH + RB) / 2 - 0.03, i / BAND.length * PI * 2, function () { inlay(g, px, 'deco', function (fill, wide) { g.lineWidth = 0.045 * px + wide; sigil(g, kind, 0.36 * px); }); });
    })(BAND[i]);
    // 輪轂的星芒
    g.save(); g.translate(c, c);
    inlay(g, px, 'deco', function (fill, wide) { g.lineWidth = 0.03 * px + wide; hubStar(g, px); });
    g.restore();
    // 磨損
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(cvWear, 0, 0, INK, INK);
    g.globalCompositeOperation = 'source-over';
    texInk.needsUpdate = true;
    W.paintMs = Math.round(performance.now() - t0);
  }

  /* ==================================================================== 建立 */
  var group, disc, ptr, crystal, crystalU, pool, glowU, F, colA, warm = 0, types = [];
  var wd = [];                                                // 九塊石板：{ hold, mesh, u, have, fly, a（字的不透明度）, landT, dim }
  var st = { mode: 0, t: 0, th: 0, thP: 0, th0: 0, th1: 0, dur: 1, lit: -1, litT: 0, tick: 0, flick: 0, flickV: 0, spinT: 0, kick: 0, go: false, twk: 0.5 };
  /* 換成低面數版（assets/pack_slim.js；?low=0 = 原本的面數） */
  function low(M, part) { M.geometry = SG.SDF.slim(M.geometry, 'wheel', part); M.stats.tris = M.geometry.index.count / 3; return M; }
  W.init = function () {
    if (group) return;
    var t0 = performance.now(), M = low(frameModel(), 'frame'), WM = low(wedgeModel(), 'wedge'), A = low(archModel(), 'arch'), HG = low(hangerModel(), 'hanger'), MT = low(mountModel(), 'mount'), BL = low(brakeModel(-1), 'brakeL'), BR = low(brakeModel(1), 'brakeR'), i;
    W.stats = { tris: M.stats.tris + WM.stats.tris * N + A.stats.tris + HG.stats.tris + MT.stats.tris + BL.stats.tris + BR.stats.tris, pointer: A.stats.tris + HG.stats.tris + MT.stats.tris };
    group = new THREE.Group();
    // 石輪是道具：跟場景一起打光，不吃怪物的角色光（charLight: false）
    var stoneOpt = { detA: 'rock', scaleA: 1.3, bumpA: 0.024, rim: [0.14, 0.12, 0.1, 2.6], charLight: false }, ironOpt = { detA: 'rock', scaleA: 3, bumpA: 0.006, rim: [0.1, 0.12, 0.16, 2.8], charLight: false };
    disc = kit.prop(M, stoneOpt);
    disc.castShadow = false; disc.receiveShadow = false; SG.pcap.use('wheel/frame', disc);
    for (i = 0; i < N; i++) {
      var hold = new THREE.Group(), mesh = kit.prop(WM, stoneOpt);
      hold.rotation.z = -i * STEP;
      mesh.position.set(0, RL, 0); mesh.castShadow = false; mesh.receiveShadow = false; SG.pcap.use('wheel/wedge', mesh);
      hold.add(mesh); disc.add(hold);
      wd.push({ hold: hold, mesh: mesh, u: mesh.material.userData.u, have: true, fly: null, a: 1, landT: 9, dim: 1 });
    }
    cvInk = document.createElement('canvas'); cvInk.width = cvInk.height = INK;
    cvWear = wearMask();
    texInk = new THREE.CanvasTexture(cvInk); texInk.encoding = THREE.sRGBEncoding; texInk.minFilter = THREE.LinearMipmapLinearFilter; texInk.anisotropy = 4;
    var geo = decalGeo(), ink = new THREE.Mesh(geo, inlayMat(texInk)), glow = new THREE.Mesh(geo, glowMat(texInk));
    ink.frustumCulled = false; ink.renderOrder = 4; glow.frustumCulled = false; glow.renderOrder = 5;
    disc.add(ink); disc.add(glow);
    glowU = glow.material.uniforms; F = glowU.uF.value; colA = geo.attributes.color;
    group.add(disc);
    // 不跟著石輪轉的東西：指針的支架與吊架、兩側的煞車塊
    [A, BL, BR].forEach(function (m, i) { var o = kit.prop(m, ironOpt); o.castShadow = false; o.receiveShadow = false; group.add(o); SG.pcap.use(['wheel/arch', 'wheel/brakeL', 'wheel/brakeR'][i], o); });
    var fineOpt = { detA: 'rock', scaleA: 7, bumpA: 0.0025, rim: [0.1, 0.12, 0.16, 2.8], charLight: false }, hang = kit.prop(HG, fineOpt);
    hang.castShadow = false; hang.receiveShadow = false; group.add(hang); SG.pcap.use('wheel/hanger', hang);
    // 水晶映在石環上的光（貼在石環正面；畫在鎏金的刻字之後、發光的字之前）
    pool = new THREE.Mesh(new THREE.PlaneGeometry(1.8, R - RI + 0.06), poolMat());
    pool.position.set(0, POOL_Y, ZRIM + 0.035); pool.frustumCulled = false; pool.renderOrder = 4.5;
    group.add(pool);
    // 指針：鎏金的爪鑲座與新月，夾著一顆切面水晶（尖端朝下，壓在石環上）；整支繞著銷子擺動
    ptr = new THREE.Group();
    ptr.position.set(0, PY, PZ);
    var mount = kit.prop(MT, { detA: 'rock', scaleA: 11, bumpA: 0.001, rim: [0.3, 0.24, 0.14, 2.6], env: 1.7, charLight: false });
    mount.castShadow = false; mount.receiveShadow = false; SG.pcap.use('wheel/mount', mount, { env: 1.7 });
    crystal = new THREE.Mesh(crystalGeo(), crystalMat());
    crystal.frustumCulled = false;
    crystalU = crystal.material.userData.u; SG.pcap.light(crystal.material, { env: 0.9 }); SG.pcap.light(ink.material, { env: 0.7 });
    ptr.add(mount); ptr.add(crystal);
    group.add(ptr);
    group.rotation.x = TILT;
    group.position.set(0, -30, CZ);
    SG.gfx.scene.add(group);
    paint(demoSegs());
    setTypes(demoSegs());
    warm = 3;                                                 // 先擺在地底下畫幾幀：著色器跟其他東西一起編譯、貼圖也先上傳
    W.buildMs = Math.round(performance.now() - t0);
  };
  function demoSegs() { var a = []; for (var i = 0; i < N; i++) a.push(i % 4 === 1 ? { type: 'mul', text: '×2' } : i % 4 === 3 ? { type: 'spin', text: '再轉', sub: '+1' } : { type: 'coin', text: String((i + 1) * 500) }); return a; }
  function setTypes(segs) {
    var C = glowU.uC.value, i;
    types = segs.map(function (s) { return s.type; });
    for (i = 0; i < N; i++) C[i].fromArray(GLOWC[types[i]]);
    C[N].fromArray(GLOWC.deco); C[N + 1].fromArray(GLOWC.deco);
  }
  /* 把每一格刻字的明暗與不透明度寫進頂點色：字（前 4 個頂點）跟著石板出現；石環上的記號（後 4 個）一直都在，石板還沒來時是暗的 */
  function dimApply() {
    var a = colA.array, i, j, o, w, k;
    for (i = 0; i < N; i++) {
      w = wd[i]; o = i * 32;
      for (j = 0; j < 4; j++, o += 4) { a[o] = a[o + 1] = a[o + 2] = w.dim; a[o + 3] = w.a; }
      k = w.dim * (0.3 + 0.7 * w.a);
      for (j = 0; j < 4; j++, o += 4) { a[o] = a[o + 1] = a[o + 2] = k; a[o + 3] = 1; }
    }
    colA.needsUpdate = true;
  }

  /* ==================================================================== 動作 */
  var DROP = 2 * R + 1.8;                                     // 沉到地面以下多深（連指針的支架都藏進去）
  W.open = function (segs, empty) {
    if (!group) return;
    paint(segs); setTypes(segs);
    st.mode = 1; st.t = 0; st.th = st.thP = 0; st.lit = -1; st.litT = 0; st.flick = 0; st.flickV = 0; st.tick = 0; st.spinT = 0; st.kick = 0; st.go = false;
    for (var i = 0; i < NF; i++) F[i] = 0;
    wd.forEach(function (w) {
      drop(w);
      w.have = !empty; w.a = empty ? 0 : 1; w.landT = 9; w.dim = 1;
      w.mesh.visible = !empty; w.mesh.position.set(0, RL, 0); w.mesh.quaternion.identity(); w.mesh.scale.setScalar(1);
      w.u.uHit.value.w = 0; w.u.uDiss.value.w = 0;
    });
    W.landed = empty ? 0 : N;
    dimApply();
    disc.rotation.z = 0; group.position.z = CZ;
    group.visible = true; warm = 0;
    W.on = true; W.busy = true;
    SG.sfx.play('wheel.rise', wp(0)); stopSnd(0.1); snd.set = false;
    snd.grind = SG.sfx.loop('wheel.grind', { x: 0, y: 0.5, z: CZ, gain: 0.5, life: 6 });
  };
  W.full = function () { return W.landed >= N; };
  /* 飛到一半被收掉：斬落的頭還回池子 */
  function drop(w) { if (w.fly && w.fly.seed) w.fly.seed.visible = false; w.fly = null; }
  /* 一塊石板從 from（世界座標）飛過來，嵌進第 i 格。seed = 斬落的那顆頭（見檔頭） */
  W.fill = function (i, from, dur, seed) {
    var w = wd[i];
    if (!W.on || !w || w.have || w.fly) { if (seed) seed.visible = false; return; }
    var f = w.fly = {
      t: 0, dur: dur || 0.9, p0: from.clone(), pos: from.clone(), vel: new THREE.Vector3(), ph: 0, u: 0, acc: 0, acc2: 0, burst: false,
      ax: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), spin: (4.5 + rnd() * 2.5) * (rnd() < 0.5 ? -1 : 1),
      side: (rnd() - 0.5) * 1.0, seed: seed || null
    };
    if (seed) { f.q0 = seed.quaternion.clone(); f.s0 = seed.scale.x; f.pv = seed.userData.pivot || new THREE.Vector3(); f.su = seed.userData.u || null; }
    SG.sfx.play('whoosh', { x: from.x, y: from.y, z: from.z, gain: 0.8, pitch: 0.75 });
    w.mesh.visible = !seed; w.mesh.scale.setScalar(0.2);
    w.u.uHit.value.set(0.2, 1.0, 0.4, 0);
    w.u.uDiss.value.set(DISC[0], DISC[1], DISC[2], 0);
    flyStep(w, i, 0);
  };
  W.track = function (i) { var w = wd[i]; return w && w.fly ? w.fly : null; };
  /* 轉到第 i 格：順時針多轉幾圈再停。off = -1..1，停在格子裡偏哪一邊 */
  W.spin = function (i, dur, off) {
    var target = i * STEP + (off || 0) * STEP * 0.4, turns = 3 + Math.round(dur);
    // 順時針 = 角度往負的方向走；終點取「比現在少至少 turns 圈、又對得上第 i 格」的那個角度
    st.th0 = st.th; st.th1 = target + PI * 2 * Math.floor((st.th - turns * PI * 2 - target) / (PI * 2));
    st.dur = dur; st.t = 0; st.mode = 3; st.lit = -1; st.spinT = 1; st.go = false;
    SG.sfx.play('spin.windup', wp());
    W.busy = true;
  };
  W.light = function (i) { st.lit = i; st.litT = 0; };
  W.close = function () {
    if (!W.on || st.mode === 5) return;
    st.mode = 5; st.t = 0; W.busy = true;
    stopSnd(0.1); SG.sfx.play('rumble', wp(0)); snd.grind = SG.sfx.loop('wheel.grind', { x: 0, y: 0.5, z: CZ, gain: 0.4, life: 3 });
  };
  W.hide = function () { stopSnd(0.3); if (!group) return; wd.forEach(drop); st.mode = 0; W.on = false; W.busy = false; group.visible = false; group.position.y = -30; };
  /* 指針底下是第幾格 */
  W.at = function () { return ((Math.round(st.th / STEP) % N) + N) % N; };
  var V = new THREE.Vector3();
  W.top = function (out) { return group.localToWorld((out || V).set(0, RL, ZP + 0.2)); };
  W.hub = function (out) { return group.localToWorld((out || V).set(0, 0, ZHUB + 0.2)); };
  W.tip = function (out) { return group.localToWorld((out || V).set(0, PY - PTIP, ZRIM + 0.25)); };
  W.point = function (x, y, out) { return group.localToWorld((out || V).set(x, y, ZP + 0.2)); };
  W.slot = function (i, out) { var a = ang(i) + st.th; return group.localToWorld((out || V).set(Math.cos(a) * RL, Math.sin(a) * RL, ZP + 0.1)); };
  W.RISE = 2.0; W.SINK = 0.9;

  /* ---------- 石屑、火花、石粉 ---------- */
  var SPK = [3.2, 1.7, 0.45], HOT = [3.4, 3.0, 2.0], ICE = [1.6, 2.0, 3.0];
  /* 從 p 沿 (tx, ty) 的方向噴一束火花，(ox, oy) 是往外散的方向；sp = 速度；c = 顏色（不給就是橘色，夾幾顆白熱的） */
  function sparks(p, tx, ty, ox, oy, n, sp, c) {
    var fx = SG.fx, S = fx.S.SPARK;
    for (var i = 0; i < n; i++) {
      var a = 0.5 + 0.65 * rnd(), b = (rnd() - 0.3) * 0.75, s = sp * (0.45 + 0.85 * rnd()), w = 0.6 + 0.8 * rnd(), cc = c || (rnd() < 0.16 ? HOT : SPK);
      fx.emit(p.x + (rnd() - 0.5) * 0.12, p.y + (rnd() - 0.5) * 0.12, p.z + (rnd() - 0.3) * 0.3,
        (tx * a + ox * b) * s, (ty * a + oy * b) * s + 1.2, (rnd() - 0.25) * s * 0.45,
        0.35 + 0.55 * rnd(), 0.062 * w, 0.012, cc[0] * w, cc[1] * w, cc[2] * w, S, 10, 0.9, 0.05, 0, 0, 0, 0, 0.02, 1.2);
    }
  }
  /* 石粉：一團團灰褐色的煙塵 */
  function dust(p, vx, vy, n, size, spread) {
    var fx = SG.fx, S = fx.S.SMOKE;
    for (var i = 0; i < n; i++) {
      var sd = spread || 0.3, k = 0.16 + 0.06 * rnd();
      fx.emit(p.x + (rnd() - 0.5) * sd, p.y + (rnd() - 0.5) * sd, p.z + (rnd() - 0.2) * 0.4, vx * (0.4 + 0.8 * rnd()) + (rnd() - 0.5) * 0.8, vy * (0.4 + 0.8 * rnd()) + 0.3, 0.3 + rnd() * 0.6,
        0.9 + 0.7 * rnd(), size * 0.4, size * (1.1 + 0.7 * rnd()), k, k * 0.93, k * 0.84, S, -0.04, 1.6, 0, 0.2 + 0.14 * rnd(), 0, undefined, (rnd() - 0.5) * 0.9, 0.18, 1.4);
    }
  }
  /* 碎石：一顆顆深色的小石屑，會往下掉 */
  function chips(p, tx, ty, ox, oy, n, sp) {
    var fx = SG.fx, S = fx.S.SMOKE;
    for (var i = 0; i < n; i++) {
      var a = 0.3 + 0.8 * rnd(), b = (rnd() - 0.35) * 0.9, s = sp * (0.35 + 0.8 * rnd()), k = 0.07 + 0.05 * rnd(), z = 0.045 + 0.06 * rnd();
      fx.emit(p.x + (rnd() - 0.5) * 0.2, p.y + (rnd() - 0.5) * 0.2, p.z + (rnd() - 0.3) * 0.3, (tx * a + ox * b) * s, (ty * a + oy * b) * s + 1.5, (rnd() - 0.2) * s * 0.5,
        0.6 + 0.6 * rnd(), z, z * 0.8, k, k * 0.95, k * 0.88, S, 13, 0.25, 0, 0.92, 0, undefined, (rnd() - 0.5) * 6, 0.02, 1.0);
    }
  }
  /* 兩側煞車塊壓著石環的地方（世界座標）。石輪順時針轉（左邊的石環往上走、右邊的往下走）；
   * 火花、石屑逆著轉動的方向往後甩 —— 左邊往下、右邊往上（指針那裡往左），像被石輪拖在後面的尾巴，一眼看得出是順時針。
   * (TX, TY) = 噴的方向：逆著切線，再往外偏一點（不灑在刻字上；左邊往下的那一束也不會全被露台的火盆擋住）；(OX, OY) = 往外 */
  var SHOE = [new THREE.Vector3(), new THREE.Vector3()], OX = [-Math.cos(BRK), Math.cos(BRK)], OY = Math.sin(BRK), TX = [], TY = [];
  [0.5, 0.25].forEach(function (k, s) {
    var x = -Math.sin(BRK) + OX[s] * k, y = (s ? 1 : -1) * Math.cos(BRK) + OY * k, l = Math.sqrt(x * x + y * y);
    TX.push(x / l); TY.push(y / l);
  });
  function shoes() {
    for (var s = 0; s < 2; s++) {
      var sg = s ? 1 : -1;
      group.localToWorld(SHOE[s].set(sg * Math.cos(BRK) * (R + 0.02) + TX[s] * 0.3, Math.sin(BRK) * (R + 0.02) + TY[s] * 0.3, 0.12));
    }
  }

  /* ---------- 斬落的頭 → 石板：飛出（石化）→ 重鑄 → 嵌入 ---------- */
  var UA = 0.44, UB = 0.72;                                   // 三段的分界（佔整段飛行時間的比例）
  var DISC = [0.09, 0.45, 0.16], EMB = [0.5, 2.1, 0.75];      // 重鑄時邊緣的餘燼光、綠色的火星
  var P1 = new THREE.Vector3(), PA = new THREE.Vector3(), PB = new THREE.Vector3(), PW = new THREE.Vector3(), CTL = new THREE.Vector3(), NRM = new THREE.Vector3(),
    LAST = new THREE.Vector3(), PV = new THREE.Vector3(), QT = new THREE.Quaternion();
  function bez(a, b, c, e, out) { var b0 = (1 - e) * (1 - e), b1 = 2 * e * (1 - e), b2 = e * e; return out.set(a.x * b0 + b.x * b1 + c.x * b2, a.y * b0 + b.y * b1 + c.y * b2, a.z * b0 + b.z * b1 + c.z * b2); }
  /* 綠色的火星：從 p 附近半徑 r 的地方冒出來；inward > 0 = 往中心收（凝聚），否則四散 */
  function embers(p, n, r, sp, inward) {
    var fx = SG.fx;
    for (var j = 0; j < n; j++) {
      var x = rnd() - 0.5, y = rnd() - 0.5, z = rnd() - 0.5, l = Math.sqrt(x * x + y * y + z * z) || 1, k = inward ? -inward : sp * (0.4 + 0.9 * rnd()), w = 0.6 + 0.8 * rnd();
      x /= l; y /= l; z /= l;
      fx.emit(p.x + x * r, p.y + y * r, p.z + z * r, x * k, y * k + (inward ? 0 : 0.8), z * k, 0.28 + 0.36 * rnd(), 0.07 * w, 0.012, EMB[0] * w, EMB[1] * w, EMB[2] * w, fx.S.SPARK, inward ? 0 : 3, 1.1, 0.03, 0, 0, 0, 0, 0.02, 1.3);
    }
  }
  function flyStep(w, i, dt) {
    var f = w.fly, fx = SG.fx, sd = f.seed, L = SG.env && SG.env.hitLight, u, s, e, n, sc;
    f.t += dt; u = Math.min(1, f.t / f.dur); f.u = u;
    w.hold.updateWorldMatrix(true, false);
    P1.set(0, RL, 0).applyMatrix4(w.hold.matrixWorld);                       // 格子的中心
    NRM.set(0, 0, 1).transformDirection(w.hold.matrixWorld);
    PA.copy(P1).addScaledVector(NRM, 1.1); if (PA.y < 4.6) PA.y = 4.6;       // 格子的正前方（下半圈的格子在露台護牆後面：從護牆上方斜著插下去，不穿過巫師與火盆）
    PB.copy(PA).addScaledVector(NRM, 0.9); PB.y += 1.4; PB.x += f.side;      // 重鑄的地方：再往前、往上一點，懸在半空
    LAST.copy(f.pos);
    if (u < UA) {
      // ---- 飛出：拋向石輪上空（越過拱頂），越接近頂點越慢；斬落的頭一路石化、脹大 ----
      f.ph = 0; s = u / UA; e = s * s * s * (10 - 15 * s + 6 * s * s);          // 起步慢（石化看得清楚）、中段快、到頂點前慢下來
      CTL.copy(f.p0).lerp(PB, 0.7); CTL.y = Math.max(f.p0.y, PB.y) + 5.0;
      bez(f.p0, CTL, PB, e, PW);
      if (sd) {
        sc = f.s0 * (1 + 0.55 * sm(0.05, 0.9, s));
        sd.scale.setScalar(sc);
        sd.quaternion.setFromAxisAngle(f.ax, f.spin * e).multiply(f.q0);
        if (f.su) { e = sm(0.0, 0.34, s); f.su.uStone.value = e; f.su.uTint.value.set(3.0, 3.0, 2.9, e); f.su.uHit.value.set(0.35, 1.3, 0.5, 0.6 * Math.exp(-f.t * 7)); f.su.uScale.value = sc; f.su.uCharK.value = 1 - e; }   // 石化：鱗片的深綠褪成灰白的石頭（uTint 先提亮，不然深色的鱗片變成石頭還是一團黑）；怪物的角色光跟著退掉，石頭跟石輪一樣只照場景的光
      } else { w.mesh.scale.setScalar(0.2 + 0.35 * s); w.mesh.quaternion.setFromAxisAngle(f.ax, f.spin * (1 - e) + 1.4); }
    } else if (u < UB) {
      // ---- 重鑄：懸在半空。石化的頭碎裂、燒成餘燼；石板從同一個位置凝出來 ----
      f.ph = 1; s = (u - UA) / (UB - UA); e = s * s * (3 - 2 * s);
      PW.copy(PB); PW.y += 0.16 * Math.sin(s * PI);
      if (!f.burst) {
        f.burst = true;
        SG.sfx.play('slab.forge', PW);                     // 石頭的頭碎開、碎石聚攏成石板
        w.mesh.visible = true;
        if (fx && dt > 0) {
          embers(PW, 22, 0.25, 7, 0);
          chips(PW, 0, 0.4, 1, 0, 9, 5); chips(PW, 0, 0.4, -1, 0, 9, 5);
          dust(PW, 0, 0.5, 3, 1.0, 0.5);
          fx.glow(PW.x, PW.y, PW.z, 0.3, 1.9, 0.22, [0.6, 2.2, 0.9]);
          if (L) { L.position.set(PW.x, PW.y + 0.3, PW.z + 1.0); L.color.setRGB(0.4, 1.0, 0.5); fx.hitFlash(1.0); }
        }
      }
      if (sd) {
        sc = f.s0 * 1.55 * (1 + 0.18 * s);
        sd.scale.setScalar(sc);
        sd.quaternion.setFromAxisAngle(f.ax, f.spin + 0.5 * s).multiply(f.q0);
        if (f.su) { f.su.uStone.value = 1; f.su.uCharK.value = 0; f.su.uHit.value.w = 0; f.su.uDiss.value.set(DISC[0], DISC[1], DISC[2], sm(0, 0.8, s)); f.su.uScale.value = sc; }
        if (s > 0.82) sd.visible = false;
        w.u.uDiss.value.w = 1 - sm(0.08, 1, s);
        w.mesh.scale.setScalar(0.55 + 0.45 * (1 + 2.2 * Math.pow(e - 1, 3) + 1.2 * Math.pow(e - 1, 2)));       // 長到定位，略微超過再收回
      } else { w.mesh.scale.setScalar(0.55 + 0.45 * e); }
      w.mesh.quaternion.setFromAxisAngle(f.ax, 1.4 * (1 - e));
      if (fx && dt > 0) { f.acc2 += dt * 90; n = f.acc2 | 0; f.acc2 -= n; if (n) embers(PW, n, 1.1, 0, 3.6); }
    } else {
      // ---- 嵌入：對正格子，往後一收、猛地撞進去 ----
      f.ph = 2; s = (u - UB) / (1 - UB);
      if (sd) sd.visible = false;
      e = s < 0.24 ? -0.07 * Math.sin(s / 0.24 * PI) : Math.pow((s - 0.24) / 0.76, 2.4);
      bez(PB, PA, P1, e, PW);
      w.mesh.scale.setScalar(1); w.mesh.quaternion.identity();
      w.u.uDiss.value.w = 0;
    }
    f.pos.copy(PW);
    if (dt > 0) f.vel.subVectors(PW, LAST).divideScalar(dt);
    if (sd && sd.visible) { PV.copy(f.pv).multiplyScalar(sd.scale.x).applyQuaternion(sd.quaternion); sd.position.copy(PW).sub(PV); }   // 繞著顱骨中心翻滾
    w.mesh.position.copy(w.hold.worldToLocal(PV.copy(PW)));
    // 拖尾：綠色的火星與一點石粉（懸住重鑄的時候不拖）
    if (fx && dt > 0 && f.ph !== 1) {
      f.acc += dt * (f.ph ? 70 : 46);
      n = f.acc | 0; f.acc -= n;
      for (var j = 0; j < n; j++) {
        var q = rnd(), r = f.ph ? 0.5 : 0.3;
        fx.emit(LAST.x + (PW.x - LAST.x) * q + (rnd() - 0.5) * r, LAST.y + (PW.y - LAST.y) * q + (rnd() - 0.5) * r, LAST.z + (PW.z - LAST.z) * q + (rnd() - 0.5) * r,
          (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2, 0.3 + 0.35 * rnd(), 0.07, 0.012, EMB[0], EMB[1], EMB[2], fx.S.SPARK, 2, 1.2, 0.02, 0, 0, 0, 0, 0.02, 1.3);
      }
      if (rnd() < dt * (f.ph ? 14 : 9)) dust(PW, 0, 0.2, 1, f.ph ? 0.6 : 0.42, 0.3);
    }
    if (u >= 1) land(w, i);
  }
  function land(w, i) {
    var fx = SG.fx, G = SG.game, c = GLOWC[types[i]] || GLOWC.coin, j, a, L = SG.env && SG.env.hitLight;
    drop(w); w.have = true; w.landT = 0;
    w.mesh.visible = true; w.mesh.position.set(0, RL, 0); w.mesh.quaternion.identity(); w.mesh.scale.setScalar(1);
    w.u.uDiss.value.w = 0;
    w.u.uHit.value.set(c[0] + 0.15, c[1] + 0.15, c[2] + 0.1, 0.5);   // 撞進去的那一下，石板泛一層這一格獎項顏色的光，很快退掉（太亮會糊成一片）
    W.landed++;
    st.kick = 1;
    w.hold.updateWorldMatrix(true, false);
    P1.set(0, RL, ZP).applyMatrix4(w.hold.matrixWorld);
    SG.sfx.play('slab.land', P1);                                                                               // 嵌進來一塊
    if (W.landed >= W.N) SG.sfx.play('shimmer', { x: P1.x, y: P1.y, z: P1.z, delay: 0.25 });
    if (fx) {
      // 石板撞進框架：四周的縫擠出石粉與碎石，火星往外濺
      for (j = 0; j < 10; j++) {
        a = rnd() * PI * 2;
        PW.set(Math.cos(a) * 0.85, RL + Math.sin(a) * 0.55, ZP + 0.05).applyMatrix4(w.hold.matrixWorld);
        sparks(PW, Math.cos(a), Math.sin(a), 0, 0, 3, 7, rnd() < 0.5 ? null : [c[0] * 3, c[1] * 3, c[2] * 3]);
        chips(PW, Math.cos(a), Math.sin(a), 0, 0, 2, 5);
        if (j < 6) dust(PW, Math.cos(a) * 1.6, Math.sin(a) * 1.6, 1, 0.8, 0.25);
      }
      fx.glow(P1.x, P1.y, P1.z + 0.3, 0.4, 1.5, 0.18, [c[0] * 1.5, c[1] * 1.5, c[2] * 1.5]);
      if (L) { L.position.set(P1.x, P1.y, P1.z + 1.4); L.color.setRGB(c[0], c[1], c[2]); fx.hitFlash(1.1); }
    }
    if (G) G.shake = Math.max(G.shake, 0.6);
  }

  var TP = new THREE.Vector3(), GP = new THREE.Vector3(), PRE = 0.28, acc = [0, 0, 0, 0, 0];
  W.update = function (dt) {
    if (!group) return;
    if (warm > 0) { if (--warm === 0 && !W.on) group.visible = false; return; }
    if (!W.on) return;
    var fx = SG.fx, G = SG.game, i, k, e, n, s, w;
    st.t += dt;
    if (st.mode === 1 || st.mode === 5) {
      // ---- 升起／下沉：轟隆隆地鑽出地面（或沉回去），貼地的地方石屑飛濺 ----
      if (st.mode === 1) { k = Math.min(1, st.t / W.RISE); e = 1 - Math.pow(1 - k, 1.8); group.position.y = CY - DROP * (1 - e) + (k > 0.86 ? Math.sin((k - 0.86) / 0.14 * PI) * 0.05 : 0); }
      else { k = Math.min(1, st.t / W.SINK); e = k * k; group.position.y = CY - DROP * e; }
      if (G && k < 0.95) G.shake = Math.max(G.shake, st.mode === 1 ? 0.55 * (1 - k) + 0.14 : 0.22);
      var yc = group.position.y, hc = Math.abs(yc) < R ? Math.sqrt(R * R - yc * yc) : 0, mv = st.mode === 1 ? 1 - k : k;
      if (snd.grind) snd.grind.set({ gain: 0.3 + 0.7 * mv });
      if (st.mode === 1 && k >= 0.86 && !snd.set) { snd.set = true; SG.sfx.play('wheel.settle', wp()); if (snd.grind) { snd.grind.stop(0.35); snd.grind = null; } }   // 升到定位：頓一下
      if (fx && hc > 0 && k < 0.97) {
        acc[4] += dt * 46 * (0.25 + mv); n = acc[4] | 0; acc[4] -= n;
        for (i = 0; i < n; i++) {
          s = rnd() < 0.5 ? -1 : 1;
          GP.set(s * hc * (rnd() < 0.7 ? 1 : rnd()), 0.12, CZ + (rnd() - 0.4) * 0.5);
          if (rnd() < 0.3) dust(GP, s * 1.2, 2.4, 1, 1.5, 0.5);
          chips(GP, s * 0.5, 1, s, 0, 2, 7);
          if (st.mode === 1) sparks(GP, s * 0.35, 1, s, 0, 2, 9);
        }
      }
      if (k >= 1) { if (st.mode === 5) { W.hide(); return; } st.mode = 2; st.t = 0; W.busy = false; }
    } else if (st.mode === 3) {
      // ---- 轉動：一開始往回收一下蓄力，猛地甩出去，再慢慢慢下來 ----
      var u = (st.t - PRE) / st.dur;
      if (u < 0) st.th = st.th0 + 0.09 * Math.sin((st.t / PRE) * PI * 0.5);
      else {
        u = Math.min(1, u);
        var a0 = st.th0 + 0.09;
        st.th = a0 + (st.th1 - a0) * (1 - Math.pow(1 - u, 3.3));
        st.spinT = 1 - u;
        if (snd.roll) snd.roll.set({ gain: 0.4 + 0.6 * Math.min(1, u * 1.4) });                 // 越慢越緊張：滾奏越打越大聲
        if (!snd.sw && (1 - u) * st.dur <= 1.4) { snd.sw = true; SG.sfx.play('spin.swell', wp()); }   // 倒放鈸衝到頂，剛好在停下那一下
        if (!st.go) {                                         // 甩出去的那一下：兩側煞車塊炸出一大把火花與石屑
          st.go = true;
          if (fx) { shoes(); for (s = 0; s < 2; s++) { sparks(SHOE[s], TX[s], TY[s], OX[s], OY, 26, 14); chips(SHOE[s], TX[s], TY[s], OX[s], OY, 10, 8); dust(SHOE[s], OX[s] * 1.5, 1.2, 3, 1.0, 0.4); } }
          if (G) G.shake = Math.max(G.shake, 0.9);
          SG.sfx.play('spin.fling', wp()); stopSnd(0.05);
          snd.spin = SG.sfx.loop('spin.loop', { x: 0, y: CY, z: CZ, life: 8, fade: 0.03 }); snd.fric = SG.sfx.loop('friction.loop', { x: 0, y: CY, z: CZ, life: 8, fade: 0.03 });
          snd.roll = SG.sfx.loop('spin.roll', { x: 0, y: CY, z: CZ, gain: 0.3, life: 8, fade: 0.1 }); snd.sw = st.dur < 2;   // 小鼓滾奏；太短的轉就不放最後的衝頂音
        }
        if (u >= 1) {
          st.th = st.th1; st.mode = 2; st.t = 0; W.busy = false;
          SG.sfx.play('wheel.stop', wp()); stopSnd(0.12);
          if (fx) { shoes(); for (s = 0; s < 2; s++) { dust(SHOE[s], OX[s] * 1.2, 0.8, 3, 0.9, 0.4); chips(SHOE[s], TX[s], TY[s], OX[s], OY, 5, 3); } }
        }
      }
    }
    if (st.mode !== 1 && st.mode !== 5) group.position.y = CY;
    // 石板撞進來的那一下，整座石輪往後頓一下
    if (st.kick > 0.002) { st.kick *= Math.exp(-dt * 9); group.position.z = CZ - 0.09 * st.kick * Math.cos((1 - st.kick) * 9); } else if (st.kick) { st.kick = 0; group.position.z = CZ; }
    disc.rotation.z = st.th;

    // ---- 摩擦：轉得越快，兩側的煞車塊與指針噴的火花、石粉、碎石越多；鏡頭跟著微微震動 ----
    var om = dt > 0 ? Math.abs(st.th - st.thP) / dt : 0, fk = st.mode === 3 && st.go ? Math.min(1, om / 14) : 0;
    st.thP = st.th;
    if (snd.spin) snd.spin.set({ gain: Math.min(1, om / 10) * (0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.cos(st.th), 2)), pitch: 0.55 + 0.7 * Math.min(1, om / 45) });   // 轉越快越響、越高
    if (snd.fric) snd.fric.set({ gain: fk, pitch: 0.8 + 0.4 * Math.min(1, om / 45) });
    if (fk > 0.015 && fx) {
      shoes();
      acc[0] += dt * 90 * fk; n = acc[0] | 0; acc[0] -= n; if (n) sparks(SHOE[0], TX[0], TY[0], OX[0], OY, n, 6 + 9 * fk);
      acc[1] += dt * 75 * fk; n = acc[1] | 0; acc[1] -= n; if (n) sparks(SHOE[1], TX[1], TY[1], OX[1], OY, n, 6 + 9 * fk);
      acc[2] += dt * (5 + 11 * fk); n = acc[2] | 0; acc[2] -= n;
      for (i = 0; i < n; i++) { s = rnd() < 0.5 ? 0 : 1; dust(SHOE[s], TX[s] * 1.6 + OX[s] * 0.8, TY[s] * 1.4 + 0.5, 1, 0.75 + 0.4 * fk, 0.3); }
      acc[3] += dt * 38 * fk; n = acc[3] | 0; acc[3] -= n;
      for (i = 0; i < n; i++) { s = rnd() < 0.5 ? 0 : 1; chips(SHOE[s], TX[s], TY[s], OX[s], OY, 1, 4 + 6 * fk); }
      if (G) G.shake = Math.max(G.shake, 0.07 + 0.2 * fk);
      var L = SG.env && SG.env.hitLight;                      // 火花的光映在石環上（借用命中特效的那盞燈：轉盤期間玩家不能施法，它是閒著的）
      if (L) { L.position.set(SHOE[0].x - 0.3, SHOE[0].y + 0.4, SHOE[0].z + 0.9); L.color.setRGB(1.0, 0.55, 0.2); fx.hitFlash(0.42 * fk * (0.6 + 0.8 * rnd())); }
    }

    // ---- 指針：銅釘每撥過一顆就彈一下（彈簧），水晶刮出一把火星 ----
    var tk = Math.floor(st.th / STEP + 0.5);
    if (tk !== st.tick && st.mode === 3) {
      st.flickV += (tk < st.tick ? 1 : -1) * (5 + 9 * Math.min(1, st.spinT * 3));
      if (fx) { W.tip(TP); n = 2 + ((5 * fk) | 0); sparks(TP, -1, 0.15, 0, 1, n, 4 + 7 * fk, ICE); if (fk > 0.2) sparks(TP, -1, 0.15, 0, 1, 1 + ((3 * fk) | 0), 5 + 8 * fk); }
      SG.sfx.play('wheel.tick', { x: TP.x, y: TP.y, z: TP.z, gain: (0.4 + 0.6 * (1 - Math.min(1, om / 30))) * (st.spinT < 0.15 ? 1.25 : 1), pitch: 1 + 0.15 * (1 - Math.min(1, om / 8)) });   // 指針撥過一格（快的時候引擎會略過太密的）
    }
    st.tick = tk;
    st.flickV += (-st.flick * 260 - st.flickV * 16) * dt; st.flick += st.flickV * dt;
    st.flick = SG.clamp(st.flick, -0.5, 0.5);
    ptr.rotation.z = st.flick;

    // ---- 石板：飛行中的往前飛；剛嵌進來的把字烙上去（先是熾亮的，再冷卻成鎏金） ----
    var moved = false, dk, top = W.at(), now = performance.now() * 0.001, fade = st.mode === 1 ? sm(0.5, 1, st.t / W.RISE) : st.mode === 5 ? 1 - Math.min(1, st.t / W.SINK) : 1, tg;
    var spinning = st.mode === 3 && st.t > PRE;
    if (st.lit >= 0) st.litT += dt;
    for (i = 0; i < N; i++) {
      w = wd[i];
      if (w.fly) flyStep(w, i, dt);
      if (w.have && w.landT < 9) {
        w.landT += dt;
        w.u.uHit.value.w = w.landT < 1.2 ? 0.5 * Math.exp(-w.landT * 5) : 0;
        w.mesh.position.z = w.landT < 0.5 ? 0.07 * Math.exp(-w.landT * 11) * Math.cos(w.landT * 34) : 0;      // 撞進去之後彈一下
        if (w.landT >= 1.6) w.landT = 9;
      }
      dk = w.have ? Math.min(1, w.a + dt * 3.2) : 0;
      if (dk !== w.a) { w.a = dk; moved = true; }
      // 發光：轉動時只有指針底下那一格亮；停下來之後中獎的那一格大亮（亮到下一轉開始）；剛烙上去的字是熾亮的
      if (st.lit >= 0) tg = i === st.lit ? 2.0 + 1.5 * Math.exp(-st.litT * 3) + 0.25 * Math.sin(st.litT * 7) : 0;
      else tg = spinning && i === top ? 1.0 : 0;
      if (w.have && w.landT < 9) tg = Math.max(tg, 3.0 * Math.exp(-w.landT * 2.6));
      tg *= fade;
      F[i] += (tg - F[i]) * Math.min(1, dt * (tg > F[i] ? 45 : 13));
      // 刻字本身的明暗：中獎之後其他格暗下去；轉動時沒被指到的稍微暗一點
      dk = st.lit >= 0 ? (i === st.lit ? 1 : 0.4) : spinning ? (i === top ? 1 : 0.72) : 1;
      dk = w.dim + (dk - w.dim) * Math.min(1, dt * (dk > w.dim ? 30 : 9));
      if (Math.abs(dk - w.dim) > 0.0015) { w.dim = dk; moved = true; }
    }
    if (moved) dimApply();
    // 符文帶與輪轂：很淡的微光，石板還沒嵌滿時更暗；中獎的瞬間閃一下
    var spinK = st.mode === 3 ? Math.min(1, st.spinT * 2.5) : 0, win = st.lit >= 0 ? Math.exp(-st.litT * 2.6) : 0, full = W.landed >= N ? 1 : 0.35;
    F[N] += ((0.1 + 0.04 * Math.sin(now * 1.3) + 0.14 * spinK + 0.8 * win) * fade * full - F[N]) * Math.min(1, dt * 6);
    F[N + 1] += ((0.12 + 0.04 * Math.sin(now * 2.1) + 0.16 * spinK + 0.9 * win) * fade * full - F[N + 1]) * Math.min(1, dt * 6);

    // ---- 水晶：光芯平常緩緩呼吸；撥過銅釘、轉動時變亮；停下來的那一刻暴亮、染上中獎那一格的顏色（金／紫晶／翠玉），
    //      那一格亮多久它就染多久，下一轉開始才變回星藍。顏色換得很快：星藍跟金色是互補色，慢慢換的話中間會經過一段灰 ----
    var wk = st.lit >= 0 ? Math.exp(-st.litT * 0.9) : 0, tc = st.lit >= 0 ? GLOWC[types[st.lit]] : null, cc = crystalU.uCol.value, ck = Math.min(1, dt * 16);
    cc.x += ((tc ? tc[0] * 1.15 : STARC[0]) - cc.x) * ck;
    cc.y += ((tc ? tc[1] * 1.15 : STARC[1]) - cc.y) * ck;
    cc.z += ((tc ? tc[2] * 1.15 : STARC[2]) - cc.z) * ck;
    var gk = (1 + 0.14 * Math.sin(now * 1.6) + 0.06 * Math.sin(now * 4.3) + Math.min(1.1, Math.abs(st.flick) * 2.6) + 0.35 * spinK + 0.9 * Math.exp(-st.litT * 2.2) * (st.lit >= 0 ? 1 : 0)) * (0.25 + 0.75 * fade);
    crystalU.uGlow.value += (gk - crystalU.uGlow.value) * Math.min(1, dt * 16);
    crystalU.uTime.value = now % 1000;
    crystal.material.color.setRGB(cc.x * 0.03, cc.y * 0.03, cc.z * 0.035);       // 水晶本身的顏色跟著光走（不然中獎時金色的光透在藍色的水晶裡，會變成灰的）
    pool.material.uniforms.uC.value.copy(cc).multiplyScalar(1.25 * crystalU.uGlow.value * fade);
    // 星芒：水晶的切面上偶爾閃一下（剛中獎時密一點）
    if (fx && st.mode >= 2 && st.mode !== 5 && Math.abs(st.flick) < 0.03 && Math.abs(st.flickV) < 0.6) {      // 指針還在晃的時候不閃：星芒不會跟著擺，會被甩在半空中
      st.twk -= dt * (1 + 4 * wk);
      if (st.twk <= 0) { st.twk = 0.32 + 0.5 * trnd(); twinkle(cc); }
    }
  };
  /* 水晶朝鏡頭的那半邊，隨機一個切面上閃一顆四芒星。亂數用自己的一串（純裝飾，不去動遊戲那一串：說明頁的截圖靠固定種子重現場面） */
  var TW = new THREE.Vector3(), tws = 20261216;
  function trnd() { tws = tws * 16807 % 2147483647; return tws / 2147483647; }
  function twinkle(c) {
    var y = CR_GIRD + 0.03 - trnd() * 0.46, r = crystalR(y) + 0.02, a = (0.08 + 0.84 * trnd()) * PI, k = 0.55 + 0.6 * trnd(), s = 0.2 + 0.2 * trnd();
    ptr.updateWorldMatrix(true, false);
    ptr.localToWorld(TW.set(Math.cos(a) * r, y, Math.sin(a) * r));
    SG.fx.emit(TW.x, TW.y, TW.z, 0, 0, 0, 0.4 + 0.4 * trnd(), s * 0.3, s, (c.x + 0.9) * k, (c.y + 0.9) * k, (c.z + 0.9) * k, SG.fx.S.STAR, 0, 0, 0, 0, 0, (trnd() - 0.5) * 0.6, (trnd() - 0.5) * 1.2, 0.4, 1.7);
  }
})();
