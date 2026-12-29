/* 貪婪寶箱（會咬人的寶箱，原創造型）：一口包鐵的舊橡木箱，約 0.96 × 0.52 × 0.62 公尺（場上再放大，見 config.js）。
 * 箱子本身是真的 —— 用的就是城門旁那口寶箱的模型（Poly Haven「treasure_chest」，CC0；箱身、箱蓋、提把、鎖扣是分開的零件）。
 * 住在裡面的東西把它當殼背著走，像寄居蟹：箱口一圈暗紅的牙齦與參差的長牙，一條又厚又長的舌頭從嘴角垂出來，
 * 箱口的暗處有兩顆發著琥珀光的眼睛；四條粗短、帶爪的腿從箱底往兩側撐開，嘴裡深處卡著幾枚金幣（誘餌）。
 * 平常箱蓋半開，走路時一開一合地喀喀作響；不時把箱蓋掀到最大、舌頭甩出來，再「啪」地咬合。
 *
 * 做法：
 *   箱子  寶箱模型的五個零件合併成兩個不蒙皮的網格，分別掛在 body、lid 兩根骨頭上（lid 的關節就是箱蓋的鉸鏈）。
 *         材質沿用模型原本的貼圖，另外接上怪物材質那一套參數（受擊閃光、溶解、狀態調色），所以死亡、被表演定住時跟其他怪物一樣。
 *         合併開著時（slotmat.js 的 SG.slotmat.on）木箱直接併進肉的蒙皮網格，同一支著色器分兩條路，整隻只畫一次（見 boxSkin、boxed）。
 *   肉    雕塑（SDF）。箱身裡的（口腔、下排牙、舌頭、眼睛、腿）與箱蓋裡的（上顎、上排牙）分成兩個模型雕 ——
 *         靜止姿勢是闔上的，雕在一起的話上下兩排牙會融成一片；雕完再合併成一個蒙皮網格。
 *   腿    髖 la → 膝 lb → 踝 lf 三個關節。先決定腳掌踩在哪裡（著地時釘在地上、跟身體前進的速度剛好抵銷），
 *         再反推髖與膝的角度，所以箱身怎麼搖、怎麼沉、怎麼往前撲，腳掌都平貼著地，不會插進地面也不會滑。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, sm = SG.smooth;
  var PI = Math.PI, TAU = PI * 2;
  var rng = SG.rng(4711);

  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }
  function mix3(a, b, t, out) { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; }

  /* ---------- 尺寸（公尺）。箱子座標：箱底 y = 0、正面（鎖扣）+z、鉸鏈在背面上緣 ---------- */
  var LIFT = 0.15;                                  // 腿把箱底撐離地面多高
  var HINGE = [0, 0.4205, -0.2571];                 // 鉸鏈（箱子座標；寶箱模型裡箱蓋零件的原點）
  var RIM = 0.427;                                  // 箱口的高度
  var IX = 0.425, IZ = 0.212;                       // 箱子內側的半寬、半深
  var AJAR = 0.37;                                  // 平常箱蓋開多大（弧度）
  function c(x, y, z) { return [x, y + LIFT, z]; }
  /* 寶箱模型的零件：掛在哪根骨頭、零件原點在箱子座標的位置 */
  var GLB = [['treasure_chest_bottom', 'body', [0, 0.0165, 0]], ['treasure_chest_handle_left', 'body', [-0.4682, 0.294, 0]], ['treasure_chest_handle_right', 'body', [0.4682, 0.294, 0]],
    ['treasure_chest_lid', 'lid', HINGE], ['treasure_chest_lock', 'lid', [0, 0.4223, 0.2578]]];
  var LEGS = [['FL', -1, 1], ['FR', 1, 1], ['BL', -1, -1], ['BR', 1, -1]];
  /* 腿的關節（模型座標，右前腿；其他三條是鏡像）：髖、膝、踝 */
  var HIP = [0.33, 0.03 + LIFT, 0.15], KNEE = [0.585, 0.12 + LIFT, 0.25], ANKLE = [0.67, 0.07, 0.31];
  function leg3(p, L) { return [L[1] * p[0], p[1], L[2] * p[2]]; }
  /* 舌頭的中心線（箱子座標）：[x, y, z, 半徑]。由口腔底部往上翻過箱口右前方的邊，垂在箱子外面，舌尖微微往回捲 */
  var TG = [[0.11, 0.26, -0.11, 0.05], [0.12, 0.35, 0.03, 0.056], [0.14, 0.455, 0.165, 0.05], [0.155, 0.462, 0.272, 0.045], [0.165, 0.37, 0.345, 0.039], [0.17, 0.25, 0.372, 0.03], [0.165, 0.17, 0.356, 0.017]];
  var TGB = ['tg1', 'tg1', 'tg2', 'tg3', 'tg4', 'tg4'];   // 每一段跟哪根骨頭
  var TX0 = 0.15, TK = 1.65;                        // 舌頭是扁的：雕的時候以 x = TX0 為中心橫向拉寬 TK 倍
  function tx(x) { return TX0 + (x - TX0) * TK; }
  /* 把一個形體沿 z 拉寬 k 倍（以 z0 為中心） */
  function deep(prim, z0, k) {
    var b = prim.bb;
    return { d: function (x, y, z) { return prim.d(x, y, z0 + (z - z0) / k); }, bb: [b[0], b[1], z0 + (b[2] - z0) * k, b[3], b[4], z0 + (b[5] - z0) * k] };
  }
  /* 把一個形體沿 x 拉寬 k 倍（以 x0 為中心） */
  function wide(prim, x0, k) {
    var b = prim.bb;
    return { d: function (x, y, z) { return prim.d(x0 + (x - x0) / k, y, z); }, bb: [x0 + (b[0] - x0) * k, b[1], b[2], x0 + (b[3] - x0) * k, b[4], b[5]] };
  }

  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('body', 'root', c(0, 0, 0))
      .bone('lid', 'body', c(HINGE[0], HINGE[1], HINGE[2]))
      .bone('tg1', 'body', c(tx(TG[0][0]), TG[0][1], TG[0][2]))
      .bone('tg2', 'tg1', c(tx(TG[2][0]), TG[2][1], TG[2][2]))
      .bone('tg3', 'tg2', c(tx(TG[3][0]), TG[3][1], TG[3][2]))
      .bone('tg4', 'tg3', c(tx(TG[4][0]), TG[4][1], TG[4][2]));
    LEGS.forEach(function (L) {
      M.bone('la' + L[0], 'body', leg3(HIP, L))
        .bone('lb' + L[0], 'la' + L[0], leg3(KNEE, L))
        .bone('lf' + L[0], 'lb' + L[0], leg3(ANKLE, L));
    });
    return M;
  }
  var FLESH = SG.lin(0x4b1a20), FLESH_DK = SG.lin(0x1c090c), GUM = SG.lin(0x7e2c34), TONGUE = SG.lin(0x7c2b3a), TIP = SG.lin(0x9c4a56), GROOVE = SG.lin(0x4a1522);
  var HIDE = SG.lin(0x3d2824), HIDE_DK = SG.lin(0x1d1412);
  function mats(M) {
    return M.mat('flesh', { color: FLESH, rough: 0.52, det: 1, amt: 0.6 })
      .mat('maw', { color: FLESH_DK, rough: 0.56, det: 1, amt: 0.5 })
      .mat('gum', { color: GUM, rough: 0.44, det: 1, amt: 0.4 })
      .mat('tongue', { color: TONGUE, rough: 0.42, det: 1, amt: 0.5, sheen: 0.1 })
      .mat('tooth', { color: SG.lin(0xcfc096), rough: 0.3 })
      .mat('eye', { color: [1.0, 0.5, 0.07], rough: 0.14, emis: 1.25 })
      .mat('pupil', { color: SG.lin(0x070403), rough: 0.1 })
      .mat('hide', { color: HIDE, rough: 0.62, det: 2, amt: 1.0 })
      .mat('claw', { color: SG.lin(0x1a1613), rough: 0.3 })
      .mat('gold', { color: [1.0, 0.72, 0.26], rough: 0.3, metal: 1, emis: 0.05 });
  }
  var fleshCol = kit.mottle(FLESH, FLESH_DK, 9, 2.0, 2), hideCol = kit.mottle(HIDE, HIDE_DK, 7, 2.2, 5);
  /* 牙：基部泛黃、帶一點牙垢，尖端較白 */
  function toothCol(base, L) {
    var c0 = SG.lin(0x8a7448), c1 = SG.lin(0xe6dcc0);
    return function (x, y, z, out) { mix3(c0, c1, SG.clamp(Math.abs(y - base) / L * 1.3, 0, 1), out); };
  }
  /* 一排牙：沿著箱口的 U 形（左側 → 正面 → 右側）排，長短粗細不一；dir = +1 往上長（下排）、-1 往下長（上排）。
   * 越靠近鉸鏈的越短（箱蓋半開時那裡的縫很窄）；skip(x, z) 回傳 true 的位置不長牙（留給舌頭） */
  function teeth(M, bone, y0, dir, phase, skip, shortK) {
    var path = [], i, x, z;
    for (z = -0.12; z < IZ - 0.02; z += 0.012) path.push([-IX + 0.012, z]);
    for (x = -IX + 0.03; x < IX - 0.03; x += 0.012) path.push([x, IZ - 0.012]);
    for (z = IZ - 0.02; z > -0.12; z -= 0.012) path.push([IX - 0.012, z]);
    var step = 5.4, pos = phase * step;
    while (pos < path.length - 1) {
      var q = path[Math.round(pos)];
      pos += step * (0.8 + rng() * 0.45);
      if (skip && skip(q[0], q[1])) continue;
      var reach = (q[1] - HINGE[2]) / 0.47, L = (0.022 + 0.068 * reach) * (0.6 + rng() * 0.5), r = 0.0135 + 0.007 * rng() + 0.004 * reach;
      if (shortK) L *= shortK(q[0], q[1]);
      var lean = [(rng() - 0.5) * 0.02 - q[0] * 0.035, (rng() - 0.5) * 0.02 - (q[1] > 0 ? 0.02 : 0)];
      var b = c(q[0], y0 - dir * 0.012, q[1]), t = c(q[0] + lean[0], y0 + dir * L, q[1] + lean[1]);
      M.add(P.cone(b, t, r, 0.0035), { bone: bone, mat: 'tooth', k: 0.006, color: toothCol(b[1], L) });
    }
  }
  /* 獠牙：比一般的牙長得多、微微往內彎 */
  function fang(M, bone, x, z, y0, dir, L, r) {
    var b = c(x, y0 - dir * 0.014, z), mid = c(x - x * 0.03, y0 + dir * L * 0.55, z - 0.012), t = c(x - x * 0.1, y0 + dir * L, z - 0.03);
    M.add(P.chain([b.concat(r), mid.concat(r * 0.62), t.concat(0.004)]), { bone: bone, mat: 'tooth', k: 0.008, color: toothCol(b[1], L) });
  }
  /* 牙齦：沿著箱口內緣的一圈肉 */
  function gum(M, bone, y) {
    var pts = [], i, z, x, ridge = function (px, py, pz) { return N3(px * 38, py * 38, pz * 38) * 0.004; };
    for (z = -0.19; z <= IZ - 0.02; z += 0.045) pts.push(c(-IX + 0.012, y, z).concat(0.026));
    for (x = -IX + 0.05; x <= IX - 0.05; x += 0.045) pts.push(c(x, y, IZ - 0.012).concat(0.026));
    for (z = IZ - 0.02; z >= -0.19; z -= 0.045) pts.push(c(IX - 0.012, y, z).concat(0.026));
    for (i = 0; i < pts.length - 1; i += 6) M.add(P.chain(pts.slice(i, i + 7)), { bone: bone, mat: 'gum', k: 0.02, disp: ridge });
  }

  /* ==================================================================== 箱身裡的：口腔、下排牙、舌頭、眼睛、腿 */
  function buildLower() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.0125, soft: 0.03, matSoft: 0.006, aoScale: 0.07, dispMax: 0.012 })));
    var wet = function (x, y, z) { return N3(x * 22, y * 22, z * 22) * 0.006; };
    // 口腔：塞滿箱身的肉，中間凹下去一個坑
    M.add(P.box(c(0, 0.235, 0), [IX, 0.19, IZ], 0.03), { bone: 'body', mat: 'flesh', color: fleshCol, disp: wet });
    M.add(P.ellipsoid(c(0, 0.5, 0.01), [0.37, 0.235, 0.165]), { bone: 'body', mat: 'maw', sub: true, k: 0.04 });
    gum(M, 'body', RIM + 0.004);
    teeth(M, 'body', RIM + 0.012, 1, 0.3, function (x, z) { return (z > 0.1 && x > 0.02 && x < 0.28) || (z > 0.15 && Math.abs(Math.abs(x) - 0.36) < 0.035); });
    fang(M, 'body', -0.36, IZ - 0.014, RIM + 0.012, 1, 0.135, 0.026);
    fang(M, 'body', 0.36, IZ - 0.014, RIM + 0.012, 1, 0.12, 0.025);
    // 喉嚨深處卡著的金幣（誘餌）
    [[-0.15, 0.285, 0.02, 0.5, 0.3], [-0.07, 0.28, 0.07, -0.3, 0.9], [-0.22, 0.3, 0.06, 0.9, -0.4], [-0.03, 0.276, -0.01, 0.2, 0.2], [-0.12, 0.305, 0.05, 1.2, 0.5], [-0.27, 0.32, 0.0, -0.7, 0.3], [-0.2, 0.31, -0.02, 0.4, -0.8], [-0.1, 0.29, -0.06, -0.5, -0.3]].forEach(function (q) {
      M.add(P.ellipsoid(c(q[0], q[1], q[2]), [0.037, 0.0065, 0.037], [q[3] * 0.4, 0, q[4] * 0.4]), { bone: 'body', mat: 'gold', k: 0.002 });
    });
    // 眼睛：箱口暗處的兩個肉突，上面各一顆琥珀色的眼珠（虹膜外圈較暗、直瞳），朝前上方盯著；厚重的眉骨往中間壓低
    var ED = [0, 0.447, 0.894];                                    // 視線的方向（前上方，剛好對著遊戲鏡頭）
    [-1, 1].forEach(function (s) {
      var ex = s * 0.2, ez = -0.05, E = c(ex, RIM + 0.02, ez + 0.01), R = 0.031;
      var iris = function (x, y, z, out) {
        var dx = x - E[0], dy = y - E[1], dz = z - E[2], al = dx * ED[0] + dy * ED[1] + dz * ED[2];
        var rr = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - al * al)) / R;
        var k = sm(0.35, 0.8, rr);
        out[0] = 1.0 - 0.75 * k; out[1] = 0.5 - 0.42 * k; out[2] = 0.07 - 0.05 * k;
      };
      M.add(P.ellipsoid(c(ex, RIM - 0.035, ez - 0.012), [0.06, 0.075, 0.06]), { bone: 'body', mat: 'flesh', k: 0.035, color: fleshCol });
      M.add(P.sphere(E, R), { bone: 'body', mat: 'eye', k: 0.002, color: iris });
      M.add(P.ellipsoid([E[0], E[1] + ED[1] * (R - 0.004), E[2] + ED[2] * (R - 0.004)], [0.0055, 0.019, 0.008], [-0.46, 0, 0]), { bone: 'body', mat: 'pupil', k: 0.0015 });
      M.add(P.ellipsoid(c(ex + s * 0.004, RIM + 0.047, ez - 0.012), [0.046, 0.019, 0.04], [0.5, 0, s * 0.42]), { bone: 'body', mat: 'flesh', k: 0.012, color: fleshCol });   // 眉骨
      M.add(P.ellipsoid(c(ex, RIM - 0.002, ez + 0.03), [0.038, 0.014, 0.022]), { bone: 'body', mat: 'flesh', k: 0.012, color: fleshCol });                             // 下眼瞼
    });
    // 舌頭：又扁又寬，表面一粒粒的舌乳頭，中間一道深色的溝；越往舌尖顏色越淺
    var pap = function (x, y, z) { return N3(x * 48, y * 48, z * 48) * 0.0028 + N3(x * 15, y * 15, z * 15) * 0.005; };
    var tgCol = function (x, y, z, out) {
      mix3(TONGUE, TIP, sm(0.2, 0.42, z) * 0.7, out);
      mix3(out, FLESH, sm(0.1, 0.7, N3(x * 26, y * 26, z * 26)) * 0.3, out);
      var cx = tx(0.11 + 0.06 * sm(-0.11, 0.37, z));                 // 舌頭中線的 x（大致）
      mix3(out, GROOVE, sm(0.022, 0.004, Math.abs(x - cx)) * 0.55, out);
    };
    for (var i = 0; i < TG.length - 1; i++) {
      var a = TG[i], b = TG[i + 1];
      M.add(wide(P.cone(c(a[0], a[1], a[2]), c(b[0], b[1], b[2]), a[3], b[3]), TX0, TK), { bone: TGB[i], mat: 'tongue', k: i ? 0.03 : 0.05, disp: pap, color: tgCol, soft: 0.05 });
    }
    // 肚子：從箱底往下鼓出來的一團肉，腿就長在這上面
    M.add(P.ellipsoid(c(0, -0.012, 0), [0.4, 0.085, 0.19]), { bone: 'body', mat: 'hide', color: hideCol, disp: kit.bumpy(14, 0.008, 3) });
    // 腿：往兩側撐開的粗短爬蟲腿，膝蓋高過箱底，腳掌三趾帶爪
    LEGS.forEach(function (L) {
      var k = L[0], sx = L[1], sz = L[2], la = 'la' + k, lb = 'lb' + k, lf = 'lf' + k, o = { mat: 'hide', color: hideCol, disp: kit.bumpy(16, 0.006, 7), soft: 0.035 };
      var H = c(sx * 0.33, 0.02, sz * 0.15), K = leg3(KNEE, L), A = leg3(ANKLE, L), F = [sx * 0.7, 0.035, sz * 0.33];
      M.add(P.cone(H, K, 0.085, 0.066), opt(o, { bone: la, k: 0.05 }));
      M.add(P.sphere(K, 0.07), opt(o, { bone: lb, k: 0.03 }));
      M.add(P.cone(K, A, 0.062, 0.046), opt(o, { bone: lb, k: 0.03 }));
      M.add(P.ellipsoid(F, [0.062, 0.035, 0.066]), opt(o, { bone: lf, k: 0.03 }));
      for (var t = -1; t <= 1; t++) {
        var an = Math.atan2(sx, sz * 0.9) + t * 0.55, d = [Math.sin(an), Math.cos(an)];
        var t0 = [F[0] + d[0] * 0.04, 0.03, F[2] + d[1] * 0.04], t1 = [F[0] + d[0] * 0.105, 0.024, F[2] + d[1] * 0.105];
        M.add(P.cone(t0, t1, 0.03, 0.022), opt(o, { bone: lf, k: 0.015 }));
        M.add(P.cone(t1, [F[0] + d[0] * 0.165, 0.006, F[2] + d[1] * 0.165], 0.018, 0.004), { bone: lf, mat: 'claw', k: 0.008 });
      }
    });
    M.build();
    return M;
  }
  /* ==================================================================== 箱蓋裡的：上顎、上排牙 */
  function buildUpper() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.0125, soft: 0.03, matSoft: 0.006, aoScale: 0.07, dispMax: 0.012 })));
    // 上顎：一道道橫向的皺褶
    var ruga = function (x, y, z) { return Math.sin(z * 60 + N3(x * 8, y * 8, z * 8) * 2) * 0.006 + N3(x * 22, y * 22, z * 22) * 0.005; };
    // 箱蓋是拱形的：肉也照著拱形填（橫躺的膠囊，前後方向拉寬），再把箱口以下的部分削平、中間挖出上顎的凹陷
    M.add(deep(P.cone(c(-0.3, RIM - 0.02, 0), c(0.3, RIM - 0.02, 0), 0.132, 0.132), 0, 1.6), { bone: 'lid', mat: 'flesh', color: fleshCol, disp: ruga });
    M.add(P.box(c(0, RIM - 0.21, 0), [0.6, 0.2, 0.4], 0.01), { bone: 'lid', mat: 'flesh', sub: true, k: 0.02, color: fleshCol });
    M.add(P.ellipsoid(c(0, 0.385, 0.0), [0.36, 0.115, 0.165]), { bone: 'lid', mat: 'maw', sub: true, k: 0.04 });
    gum(M, 'lid', RIM - 0.006);
    teeth(M, 'lid', RIM - 0.012, -1, 0.8, function (x, z) { return z > 0.15 && Math.abs(Math.abs(x) - 0.27) < 0.035; },
      function (x, z) { return z > 0.1 && x > 0.0 && x < 0.3 ? 0.45 : 1; });     // 舌頭上方的牙短一些
    fang(M, 'lid', -0.27, IZ - 0.012, RIM - 0.012, -1, 0.125, 0.025);
    fang(M, 'lid', 0.27, IZ - 0.012, RIM - 0.012, -1, 0.1, 0.024);
    M.build();
    return M;
  }

  /* ---------- 寶箱模型 ---------- */
  /* 把幾個零件合併成一個幾何（各自先平移 off），省幾次繪製 */
  function mergeParts(list) {
    var nv = 0, ni = 0, hasT = true;
    list.forEach(function (q) { nv += q.g.attributes.position.count; ni += q.g.index.count; if (!q.g.attributes.tangent) hasT = false; });
    var pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), tan = hasT ? new Float32Array(nv * 4) : null;
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), vo = 0, io = 0;
    list.forEach(function (q) {
      var a = q.g.attributes, n = a.position.count, i;
      for (i = 0; i < n; i++) {
        var j = vo + i;
        pos[j * 3] = a.position.getX(i) + q.off[0]; pos[j * 3 + 1] = a.position.getY(i) + q.off[1]; pos[j * 3 + 2] = a.position.getZ(i) + q.off[2];
        nor[j * 3] = a.normal.getX(i); nor[j * 3 + 1] = a.normal.getY(i); nor[j * 3 + 2] = a.normal.getZ(i);
        uv[j * 2] = a.uv.getX(i); uv[j * 2 + 1] = a.uv.getY(i);
        if (tan) { tan[j * 4] = a.tangent.getX(i); tan[j * 4 + 1] = a.tangent.getY(i); tan[j * 4 + 2] = a.tangent.getZ(i); tan[j * 4 + 3] = a.tangent.getW(i); }
      }
      for (i = 0; i < q.g.index.count; i++) idx[io + i] = q.g.index.getX(i) + vo;
      vo += n; io += q.g.index.count;
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (tan) g.setAttribute('tangent', new THREE.BufferAttribute(tan, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  /* 寶箱模型的材質（每隻一份）：原本的貼圖，加上怪物材質的受擊閃光、溶解、狀態調色、輪廓光 */
  var G_DISCARD = [
    'if (uDiss.a > 0.0){',
    '  float n = texture2D(uNoiseT, vRest.xy * 2.2 + vRest.z * 0.9).r * 0.65 + texture2D(uNoiseT, vRest.zy * 4.6).g * 0.35;',
    '  if (n < uDiss.a * 1.15 - 0.08) discard;',
    '}'].join('\n');
  var G_OUT = [
    '{',
    '  vec3 Vv = normalize(vViewPosition);',
    '  float NdV = clamp(dot(normal, Vv), 0.0, 1.0);',
    '  outgoingLight += uRim.rgb * min(pow(1.0 - NdV, uRim.w), 0.30) * 0.6;',   // 封頂：鐵件、木板的細邊不要閃（同 cmat.js 的 RIM_CAP）
    '  outgoingLight += uHit.rgb * uHit.a * (0.35 + 0.65 * pow(1.0 - NdV, 1.5));',
    '  if (uDiss.a > 0.0){',
    '    float n = texture2D(uNoiseT, vRest.xy * 2.2 + vRest.z * 0.9).r * 0.65 + texture2D(uNoiseT, vRest.zy * 4.6).g * 0.35;',
    '    float e = n - (uDiss.a * 1.15 - 0.08);',
    '    outgoingLight += uDiss.rgb * (smoothstep(0.09, 0.0, e) * 6.0 + smoothstep(0.25, 0.0, e) * 0.8);',
    '  }',
    '}',
    '#include <output_fragment>'].join('\n');
  var G_TINT = 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uTint.rgb, uTint.a);\n' +
    'if (uStone > 0.0) { float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.96, 0.93) * (lum * 0.75 + 0.07), uStone); }';
  var G_RIM = [0.10, 0.12, 0.2, 3.0];
  function woodMat(src) {
    var m = src.clone();
    var u = m.userData.u = {
      uHit: { value: new THREE.Vector4(1.0, 0.85, 0.6, 0) }, uDiss: { value: new THREE.Vector4(1.0, 0.7, 0.3, 0) }, uTint: { value: new THREE.Vector4(1, 1, 1, 0) },
      uRim: { value: new THREE.Vector4().fromArray(G_RIM) }, uStone: { value: 0 }, uTime: { value: 0 }, uScale: { value: 1 },
      uTatter: { value: new THREE.Vector4(0, 0, 0, 1) }, uWave: { value: new THREE.Vector4(0, 0, 0, 0) }
    };
    m.customProgramCacheKey = function () { return 'chest|wood'; };
    m.onBeforeCompile = function (sh) {
      for (var k in u) sh.uniforms[k] = u[k];
      sh.uniforms.uNoiseT = { value: SG.assets.tex.noise };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nuniform sampler2D uNoiseT;\nuniform vec4 uHit;\nuniform vec4 uDiss;\nuniform vec4 uTint;\nuniform vec4 uRim;\nuniform float uStone;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + G_DISCARD)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + G_TINT)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.88, uStone);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - uStone;')
        .replace('#include <output_fragment>', G_OUT);
    };
    return m;
  }

  /* ---------- 合併（SG.slotmat.on）：木箱併進肉的網格，畫面一次、影子一次 ----------
   * 木箱用不到雕塑的頂點欄位，借來放自己的資料，不必多加欄位：
   *   aM.xy = 貼圖座標；color = 相對於所掛骨頭的座標（溶解的雜訊照這個取，跟分開畫的時候同一處先消失）；aD.w = 2 正面、3 背面（肉的這一格是環境遮蔽，最大 1）
   * 木箱原本是雙面、肉是單面：把木箱的三角形複製一份反過來。法線不跟著反，在著色器裡才反 —— 陰影的取樣點是照頂點法線往外推的，反了位置就不一樣 */
  function boxSkin(M, g, bone) {
    var b = M.boneIdx[bone], o = M.bones[b].pos, a = g.attributes, n = a.position.count, I = g.index, c = I.count, i, j, k;
    var pos = new Float32Array(n * 6), nor = new Float32Array(n * 6), loc = new Float32Array(n * 6), aM = new Float32Array(n * 8), aD = new Float32Array(n * 8);
    var si = new Uint16Array(n * 8), sw = new Float32Array(n * 8), idx = new Uint32Array(c * 2);
    for (i = 0; i < n * 2; i++) {
      j = i % n;
      for (k = 0; k < 3; k++) {
        loc[i * 3 + k] = a.position.array[j * 3 + k];
        pos[i * 3 + k] = loc[i * 3 + k] + o[k];
        nor[i * 3 + k] = a.normal.array[j * 3 + k];
      }
      aM[i * 4] = a.uv.array[j * 2]; aM[i * 4 + 1] = a.uv.array[j * 2 + 1];
      aD[i * 4 + 3] = i < n ? 2 : 3;
      si[i * 4] = b; sw[i * 4] = 1;
    }
    // 每個三角形的正、反面排在一起：模型有幾片面疊在同一個位置，誰蓋過誰看的是先後順序，要跟原本一樣
    // 低面數版只給大片的箱壁做背面（箱子溶解時看得到內側）：鐵件貼在木板上，裡面又塞滿了肉，它們的背面看不到
    var low = SG.SDF.low, w = 0, P = pos, v3 = function (q) { return P[I.getX(q) * 3 + k]; };
    for (i = 0; i < c; i += 3) {
      for (k = 0; k < 3; k++) idx[w++] = I.getX(i + k);
      if (low) {
        var e = [0, 0, 0, 0, 0, 0]; for (k = 0; k < 3; k++) { e[k] = v3(i + 1) - v3(i); e[k + 3] = v3(i + 2) - v3(i); }
        if (Math.hypot(e[1] * e[5] - e[2] * e[4], e[2] * e[3] - e[0] * e[5], e[0] * e[4] - e[1] * e[3]) < 0.03) continue;
      }
      for (k = 0; k < 3; k++) idx[w++] = n + I.getX(i + 2 - k);
    }
    if (low) idx = idx.slice(0, w);
    var out = new THREE.BufferGeometry();
    [['position', pos, 3], ['normal', nor, 3], ['color', loc, 3], ['aM', aM, 4], ['aD', aD, 4], ['skinIndex', si, 4], ['skinWeight', sw, 4]].forEach(function (q) { out.setAttribute(q[0], new THREE.BufferAttribute(q[1], q[2])); });
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }
  function swap(src, a, b) { if (src.indexOf(a) < 0) throw new Error('chest 著色器找不到 ' + a); return src.replace(a, function () { return b; }); }
  /* 肉的材質（cmat.make）加上木箱那條路。要在 cmat 換掉各個片段之前先包一層：木箱走自己的公式（同 woodMat），else 裡留給 cmat 換成肉的 */
  function boxed(inst, src) {
    var mat = inst.mesh.material, u = mat.userData.u, base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    u.uBoxMap = { value: src.map }; u.uBoxNor = { value: src.normalMap }; u.uBoxOrm = { value: src.roughnessMap };
    u.uBoxK = { value: new THREE.Vector4(src.normalScale.x, src.normalScale.y, src.roughness, src.metalness) };
    u.uBoxRim = { value: new THREE.Vector4().fromArray(G_RIM) };
    mat.customProgramCacheKey = function () { return key + '|chest'; };
    mat.onBeforeCompile = function (sh, r) {
      sh.vertexShader = swap(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nif (aD.w > 1.5) vRest = color;');
      var f = sh.fragmentShader;
      f = swap(f, '#include <common>', '#include <common>\n#define BOX (vD.w > 1.5)\nuniform sampler2D uBoxMap, uBoxNor, uBoxOrm;\nuniform vec4 uBoxK, uBoxRim;');
      f = swap(f, '#include <clipping_planes_fragment>', 'if (BOX) {\n' + G_DISCARD + '\n} else {\n#include <clipping_planes_fragment>\n}');
      f = swap(f, '#include <color_fragment>', 'if (BOX) {\ndiffuseColor *= texture2D(uBoxMap, vM.xy);\n' + G_TINT + '\n} else {\n#include <color_fragment>\n}');
      f = swap(f, '#include <metalnessmap_fragment>', [
        '#include <metalnessmap_fragment>',
        'if (BOX) {',
        '  vec4 t = texture2D(uBoxOrm, vM.xy);',
        '  roughnessFactor = mix(uBoxK.z * t.g, 0.88, uStone);',
        '  metalnessFactor = uBoxK.w * t.b * (1.0 - uStone);',
        '}'].join('\n'));
      f = swap(f, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vD.w > 2.5) geometryNormal = normal = -normal;');
      f = swap(f, '#include <normal_fragment_maps>', [
        'if (BOX) {',                                            // 同 three.js 的 perturbNormal2Arb
        '  vec3 mapN = texture2D(uBoxNor, vM.xy).xyz * 2.0 - 1.0;',
        '  mapN.xy *= uBoxK.xy;',
        '  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);',
        '  vec2 st0 = dFdx(vM.xy), st1 = dFdy(vM.xy);',
        '  vec3 q1perp = cross(q1, normal), q0perp = cross(normal, q0);',
        '  vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;',
        '  float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : (vD.w > 2.5 ? -1.0 : 1.0) * inversesqrt(det);',
        '  normal = normalize(T * (mapN.x * k) + B * (mapN.y * k) + normal * mapN.z);',
        '} else {', '#include <normal_fragment_maps>', '}'].join('\n'));
      ['emissivemap_fragment', 'aomap_fragment'].forEach(function (n) { f = swap(f, '#include <' + n + '>', 'if (!BOX) {\n#include <' + n + '>\n}'); });       // 木箱沒有自發光、角色光、環境遮蔽
      f = swap(f, '#include <output_fragment>', 'if (!BOX) {\n#include <output_fragment>\n} else {\n' + G_OUT.replace(/uRim/g, 'uBoxRim') + '\n}');
      sh.fragmentShader = f;
      base.call(mat, sh, r);
    };
    // 影子：木箱的溶解一樣照自己的座標；補腳底影子的那一段只給肉用（高度當成 9 公尺 = 不補），木箱原本就沒有
    var d = inst.mesh.customDepthMaterial, dBase = d.onBeforeCompile, dKey = d.customProgramCacheKey();
    d.customProgramCacheKey = function () { return dKey + '|chest'; };
    d.onBeforeCompile = function (sh, r) {
      dBase.call(d, sh, r);
      var v = swap(sh.vertexShader, '#include <common>', '#include <common>\nattribute vec3 color;');
      v = swap(v, 'vRest = position;', 'vRest = aD.w > 1.5 ? color : position;');
      sh.vertexShader = swap(v, 'vGroundY = (modelMatrix * vec4(transformed, 1.0)).y;', 'vGroundY = aD.w > 1.5 ? 9.0 : (modelMatrix * vec4(transformed, 1.0)).y;');
    };
    return inst;
  }

  /* ---------- 腿：腳掌踩定，反推髖與膝 ----------
   * 對角步態（左前＋右後、右前＋左後輪流），DUTY = 一個步態週期裡腳踩在地上的比例；略大於一半，換腳時四隻腳都著地。
   * 座標都是模型座標（root 不動，y = 0 就是地面）。 */
  var DUTY = 0.58, STEP = 0.095, SOLE = 0.007, T3 = THREE;     // STEP = 腳抬多高；SOLE = 腳掌墊高多少（雕出來的爪尖比 y = 0 低一點點）
  var IK = LEGS.map(function (L) {
    var v = function (p) { return new T3.Vector3().fromArray(leg3(p, L)); };
    var h = v(HIP), k = v(KNEE), a = v(ANKLE), d0 = k.clone().sub(h), d1 = a.clone().sub(k), n = new T3.Vector3().crossVectors(d0, d1).normalize();
    var toe = new T3.Vector3(L[1], 0, L[2] * 0.9).normalize();                          // 腳趾的方向（斜斜朝外）
    return { hip: h.clone().sub(new T3.Vector3(0, LIFT, 0)), ankle: a, l0: d0.length(), l1: d1.length(), sg: L[1] * L[2],
      r0: basis(d0, n, new T3.Quaternion()).invert(), r1: basis(d1, n, new T3.Quaternion()).invert(), axis: new T3.Vector3(toe.z, 0, -toe.x) };
  });
  var MB, BX, BY;
  function basis(dir, n, out) {                      // 骨頭的方向 + 彎曲平面的法線 → 朝向
    MB = MB || new T3.Matrix4(); BX = BX || new T3.Vector3(); BY = BY || new T3.Vector3();
    BX.copy(dir).normalize(); BY.crossVectors(n, BX).normalize();
    return out.setFromRotationMatrix(MB.makeBasis(BX, BY, n));
  }
  var AT = new T3.Vector3(), HP = new T3.Vector3(), DV = new T3.Vector3(), PL = new T3.Vector3(), NV = new T3.Vector3(), KP = new T3.Vector3(), SH = new T3.Vector3();
  var QA = new T3.Quaternion(), QB = new T3.Quaternion(), QF = new T3.Quaternion(), QI = new T3.Quaternion();
  /* 腳踝要在 AT、腳掌往下傾 tilt（弧度，趾尖朝下為正）：設定第 i 條腿的三個關節 */
  function solveLeg(B, i, tilt) {
    var q = IK[i], nm = LEGS[i][0], body = B.body;
    HP.copy(q.hip).applyQuaternion(body.quaternion).add(body.position);
    DV.subVectors(AT, HP);
    var D = Math.min(DV.length(), q.l0 + q.l1 - 0.002), a = (q.l0 * q.l0 - q.l1 * q.l1 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, q.l0 * q.l0 - a * a));
    DV.normalize();
    PL.set(LEGS[i][1] * 0.25, 1, 0); PL.addScaledVector(DV, -PL.dot(DV)).normalize();       // 膝蓋往上、往外拱
    KP.copy(DV).multiplyScalar(a).addScaledVector(PL, h);                                    // 髖 → 膝
    SH.copy(DV).multiplyScalar(D).sub(KP);                                                   // 膝 → 踝
    NV.crossVectors(KP, SH).normalize();
    basis(KP, NV, QA).multiply(q.r0); basis(SH, NV, QB).multiply(q.r1);
    QF.setFromAxisAngle(q.axis, tilt);
    B['la' + nm].quaternion.copy(QI.copy(body.quaternion).invert()).multiply(QA);
    B['lb' + nm].quaternion.copy(QI.copy(QA).invert()).multiply(QB);
    B['lf' + nm].quaternion.copy(QI.copy(QB).invert()).multiply(QF);
  }
  /* go = 走動的程度 0..1、drop = 死亡時趴下去的程度。要在箱身的位置與角度都決定之後呼叫 */
  function legs(B, m, D, ph, go, drop) {
    var reach = DUTY * def.stride / (m.size || 1.7), vx = 0, vz = 1, sp = Math.hypot(m.vx || 0, m.vz || 0);
    // 步伐沿著真正前進的方向（牠會側著身子讓臉朝鏡頭，不一定是正前方）。停下來時記住剛才的方向，腳留在原地
    if (sp > 0.05) {
      var cy = Math.cos(m.yaw || 0), sy = Math.sin(m.yaw || 0);
      vx = (m.vx * cy - m.vz * sy) / sp; vz = (m.vx * sy + m.vz * cy) / sp;
      D.stepX = vx; D.stepZ = vz;
    } else if (D.stepX !== undefined) { vx = D.stepX; vz = D.stepZ; }
    var up = (1 - Math.pow(1 - go, 3)) * (1 - drop);                                         // 停步、倒下時，懸空的腳就地放下
    for (var i = 0; i < 4; i++) {
      var u = ph / TAU + (i === 0 || i === 3 ? 0 : 0.5) - (1 - DUTY) / 2, f, lift = 0, tilt = 0; u -= Math.floor(u);
      if (u < DUTY) f = 0.5 - u / DUTY;                                                      // 著地：等速往後，剛好抵銷身體前進
      else {
        var s = (u - DUTY) / (1 - DUTY);
        f = s * s * (3 - 2 * s) - 0.5;
        lift = Math.pow(Math.sin(PI * s), 0.9);
        tilt = s < 0.72 ? 0.36 * Math.sin(PI * s / 0.72) : -0.16 * Math.sin(PI * (s - 0.72) / 0.28);      // 離地時趾尖垂下、落地前微翹
      }
      AT.copy(IK[i].ankle);
      AT.x += vx * reach * f + LEGS[i][1] * 0.05 * drop; AT.z += vz * reach * f; AT.y += SOLE + STEP * lift * up;
      solveLeg(B, i, tilt * up);
    }
  }

  var def = kit.define('chest', {
    height: 0.85,
    hit: [['body', 0.36, [0, 0.27, 0]], ['body', 0.3, [-0.27, 0.25, 0]], ['body', 0.3, [0.27, 0.25, 0]], ['lid', 0.27, [0, 0.07, 0.27]]],
    stride: 0.72,                                  // 一個步態週期前進幾公尺（腿短，步子不能太大，否則腳搆不到地）
    mass: 1.3,
    margin: 2.2,
    faceCam: 0.7,
    dieDur: 1.5,
    actEvery: [5, 9],
    actDur: 1.7,
    actHit: 0.6,
    /* 掛點：嘴（箱口正中央）、舌尖、箱蓋前緣 */
    anchors: { mouth: ['body', [0, 0.47, 0.03]], tongue: ['tg4', [0.02, -0.19, 0.01]], lid: ['lid', [0, 0.05, 0.5]] },

    build: function () {
      var A = buildLower(), B = buildUpper(), slim = SG.SDF.slim;                        // 低面數版（assets/pack_slim.js；?low=0 = 原本的面數）
      var GA = slim(A.geometry, 'chest', 'lower'), GB = slim(B.geometry, 'chest', 'upper'), lower = GA.index.count / 3, upper = GB.index.count / 3;
      A.geometry = merge([GA, GB]);
      A.stats = { verts: A.geometry.attributes.position.count, tris: A.geometry.index.count / 3, lower: lower, upper: upper };
      def.model = A;
      // 寶箱模型：箱身 + 兩個提把、箱蓋 + 鎖扣，各合併成一個幾何（座標改成相對於所掛的骨頭）
      var src = SG.assets.models.chest, by = {}, groups = { body: [], lid: [] };
      if (!src) throw new Error('chest model missing');
      src.traverse(function (o) { if (o.isMesh) by[o.name] = o; });
      GLB.forEach(function (q) {
        var o = by[q[0]];
        if (!o) throw new Error('chest part missing: ' + q[0]);
        var bone = q[1] === 'lid' ? HINGE : [0, 0, 0];
        groups[q[1]].push({ g: o.geometry, off: [q[2][0] - bone[0], q[2][1] - bone[1], q[2][2] - bone[2]] });
        def.wood = o.material;
      });
      def.box = { body: slim(mergeParts(groups.body), 'chest', 'box'), lid: slim(mergeParts(groups.lid), 'chest', 'boxlid') };
      A.stats.box = (def.box.body.index.count + def.box.lid.index.count) / 3;
      if (SG.slotmat.on) A.geometry = merge([A.geometry, boxSkin(A, def.box.body, 'body'), boxSkin(A, def.box.lid, 'lid')]);
    },

    spawn: function () {
      var inst = kit.instance(def.model, { detA: 'skin', detB: 'leather', scaleA: 8, scaleB: 5, bumpA: 0.0016, bumpB: 0.004, rim: [0.10, 0.07, 0.07, 3.0], footShadow: true });
      if (SG.slotmat.on) return boxed(inst, def.wood);
      var wood = woodMat(def.wood), depth = SG.cmat.depth(wood);
      ['body', 'lid'].forEach(function (b) {
        var mesh = new THREE.Mesh(def.box[b], wood);
        mesh.customDepthMaterial = depth;
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
        kit.attach(inst, b, mesh, [0, 0, 0]);
      });
      return inst;
    },

    /* 平常的特殊動作在咬合的那一刻：嘴邊濺出幾點金色的火花 */
    onAct: function (m) {
      if (!SG.fx || !m.inst) return;
      var p = kit.anchor(def, m.inst, 'lid', V);
      SG.fx.burst(p.x, p.y, p.z, 10, 1.5, 5, 0.4, 0.06, [2.6, 1.9, 0.6], 8, 0.03, 1.5);
      if (SG.game && SG.game.shake < 0.12) SG.game.shake = 0.12;
    },

    /* m.ph：步態相位、m.t：時間、m.act / m.actT：掀蓋 → 咬合、m.kick：受擊、m.dieK：死亡進度
     * 表演用（shows.js 寫入）：m.data.open = 箱蓋的角度（弧度；有設定就蓋過平常的開合）、m.data.rattle = 發抖的幅度 0..1、m.data.tongue = 舌頭往上甩的程度 0..1 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, ph = m.ph, t = m.t, D = m.data || {}, seed = m.seed || 0;
      var go = m.moveK === undefined ? 1 : m.moveK, sn = Math.sin(ph);
      // ---- 箱身：隨步伐左右搖、前後點，每一步沉一下 ----
      var body = B.body;
      body.position.y += (-0.018 * (0.5 - 0.5 * Math.cos(2 * ph)) + 0.006 * Math.sin(t * 1.7)) * go;
      body.rotation.z = 0.07 * sn * go;
      body.rotation.x = 0.035 * Math.sin(2 * ph + 0.6) * go + 0.012 * Math.sin(t * 1.7);
      body.rotation.y = 0.05 * sn * go;
      // ---- 箱蓋：半開著喘氣，每走一步喀地合一下 ----
      var chomp = Math.pow(Math.max(0, Math.sin(2 * ph + 1.0)), 3) * go;
      var open = AJAR + 0.05 * Math.sin(t * 1.7 + seed * 6) - 0.16 * chomp, lash = 0, lunge = 0;
      // ---- 平常的特殊動作：箱蓋掀到最大、舌頭甩出來 → 「啪」地咬合 → 回到半開 ----
      if (m.act === 1) {
        var k = m.actT, up = sm(0, 0.3, k), snap = sm(0.56, 0.6, k), back = sm(0.7, 1, k);
        open = SG.lerp(SG.lerp(open, 1.3 + 0.05 * Math.sin(k * 60), up), 0.04, snap);
        open = SG.lerp(open, AJAR, back);
        lash = up * (1 - snap);
        lunge = snap * (1 - back) - 0.6 * up * (1 - snap);
      }
      if (D.tongue) lash = Math.max(lash, D.tongue);
      if (D.open !== undefined) open = D.open;
      if (m.kick > 0) { open += 0.45 * m.kick; body.rotation.x -= 0.14 * m.kick; }
      body.rotation.x += 0.16 * lunge;
      body.position.z += 0.05 * lunge;
      if (D.rattle) {
        var rt = D.rattle;
        body.rotation.z += 0.07 * rt * Math.sin(t * 61); body.rotation.x += 0.05 * rt * Math.sin(t * 47 + 1);
        body.position.y += 0.012 * rt * Math.abs(Math.sin(t * 53));
        open += 0.05 * rt * Math.sin(t * 71);
      }
      // ---- 舌頭：垂在嘴角晃；掀蓋時整條往上甩、舌尖捲起來 ----
      var sway = Math.sin(t * 1.9 + seed * 4), sway2 = Math.sin(t * 1.9 + seed * 4 - 0.9);
      B.tg1.rotation.x = -0.45 * lash; B.tg1.rotation.z = -0.25 * lash;
      B.tg2.rotation.x = -0.8 * lash + 0.04 * sway; B.tg2.rotation.z = 0.1 * sway * (1 - lash) + 0.1 * sn * go + 0.3 * lash * Math.sin(t * 7);
      B.tg3.rotation.x = -0.3 * lash + 0.07 * sway2 - 0.12 * chomp; B.tg3.rotation.z = 0.14 * sway2 + 0.12 * sn * go + 0.3 * lash * Math.sin(t * 7 - 0.8);
      B.tg4.rotation.x = 0.55 * lash + 0.12 * Math.sin(t * 1.9 + seed * 4 - 1.8) + 0.3 * lash * Math.sin(t * 9); B.tg4.rotation.z = 0.16 * sway2 + 0.3 * lash * Math.sin(t * 7 - 1.6);
      // ---- 死亡：腿一軟趴下去，箱蓋整個往後翻開，舌頭癱在外面 ----
      var drop = 0;
      if (m.dieK > 0) {
        var d = m.dieK, flop = sm(0.05, 0.5, d), side = seed < 0.5 ? -1 : 1;
        drop = sm(0, 0.35, d);
        open = SG.lerp(open, 1.95 + 0.12 * Math.exp(-d * 9) * Math.sin(d * 40), flop);
        body.position.y -= (LIFT - 0.045) * drop;
        body.rotation.z += side * 0.16 * drop; body.rotation.x -= 0.08 * drop;
        B.tg2.rotation.x += 0.12 * flop; B.tg3.rotation.x += 0.35 * flop; B.tg4.rotation.x += 0.3 * flop;
      }
      B.lid.rotation.x = -Math.max(0, open);
      legs(B, m, D, ph, go, drop);                                 // 最後才解腿：箱身這一幀的位置已經定了
    }
  });
  var V = new THREE.Vector3();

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
})();
