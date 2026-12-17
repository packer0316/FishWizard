/* 石像鬼（哥德式教堂屋簷上的滴水嘴獸活了過來，原創造型）：軀幹加頭約 1.45 公尺、翼展約 3.5 公尺。
 * 整隻是風化的灰石：凸起的稜角被磨成淺色、凹縫積著黑垢，側面有雨水沖刷出來的深色直向水痕，朝上的凹處長著青苔、零星的地衣，
 * 底面積著黑垢，身上有裂紋與崩缺（左角斷了半截、右耳尖缺了一塊、肩頭與膝蓋各掉了一角，露出顏色較淺的新斷面）。
 * 駝背、肋骨分明的類人軀幹，長手臂、三指利爪；後腿是獸足，收在腹下；一條粗尾巴拖在後面保持平衡。
 * 頭：厚重的眉骨壓著深陷的眼窩（眼底一點暗暗的琥珀色餘光）、短而寬的口鼻、張開咆哮的嘴與獠牙、一對往後彎的角、尖耳。
 * 蝙蝠般的翅膀是厚重的石質皮膜（薄片網格），外緣有破損的缺口。
 *
 * 做法：靜止姿勢就是滑翔的姿勢（身體前傾接近水平、雙翼平展）。分三種精度雕：
 *   身體  粗格點：軀幹、四肢、尾巴、翼臂。
 *   頭    細格點：五官、牙、角、耳。
 *   手腳  細格點：手指、腳趾與爪。
 * 加上翼膜與指骨的薄片，全部共用同一副骨架、合併成一個蒙皮網格（一次繪製）。
 * 石頭的顏色是依「這個點朝上還是朝下」（距離場的梯度）決定的：朝上長苔、側面流水痕、朝下積垢。
 *
 * 飛行：沉重緩慢的大幅拍翅（下拍快、上拍慢，翼尖比翼根慢半拍）與短暫的滑翔交替；
 * 死亡：四肢與翅膀僵直收攏（變回石像），翻滾著墜地，落地時揚起一陣石粉。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, FBM = SG.SDF.fbm3;
  var PI = Math.PI, TAU = PI * 2, D2R = PI / 180;
  var sm = function (a, b, x) { return SG.smooth(a, b, x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var fract = function (x) { return x - Math.floor(x); };

  /* ---------- 向量小工具 ---------- */
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function pr(p, r) { return [p[0], p[1], p[2], r]; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }
  function mix3(a, b, t, out) { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; }
  function segDist(p, a, b) {
    var bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
    var t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t;
    px -= bx * t; py -= by * t; pz -= bz * t;
    return Math.sqrt(px * px + py * py + pz * pz);
  }

  /* ---------- 身體座標系：原點在軀幹中央，脊椎往前上方仰 BA 弧度；bp(側, 背側, 前) → 模型座標 ---------- */
  var BA = 0.27, BC = Math.cos(BA), BS = Math.sin(BA), BO = [0, 0.58, -0.12], BR = [-BA, 0, 0];
  function bp(x, u, f) { return [x, BO[1] + u * BC + f * BS, BO[2] - u * BS + f * BC]; }
  /* ---------- 頭部座標系：原點在頭頸關節，臉往下傾 HA 弧度；下顎繞著鉸鏈多張開 JA 弧度（靜止姿勢就是咆哮的嘴） ---------- */
  var HJ = [0, 0.86, 0.44], HA = 0.22, HC = Math.cos(HA), HS = Math.sin(HA), HR = [HA, 0, 0];
  function hp(x, u, f) { return [x, HJ[1] + u * HC - f * HS, HJ[2] + u * HS + f * HC]; }
  function hc(x, u, f, r) { return hp(x, u, f).concat(r); }
  function hoff(x, u, f) { var p = hp(x, u, f); return [p[0] - HJ[0], p[1] - HJ[1], p[2] - HJ[2]]; }
  var JU = -0.06, JF = 0.0, JA = 0.38, JC = Math.cos(JA), JS = Math.sin(JA), JR = [HA + JA, 0, 0];
  function jq(x, u, f) { var du = u - JU, df = f - JF; return hp(x, JU + du * JC - df * JS, JF + du * JS + df * JC); }

  /* ---------- 關節（右側，+x；左側鏡射） ---------- */
  var NB = [0, 0.775, 0.25];                                              // 頸根
  var SH = [0.27, 0.66, 0.17], EL = [0.37, 0.40, 0.30], WR = [0.33, 0.27, 0.60];   // 手臂往前下方探
  var HP = [0.15, 0.43, -0.45], KN = [0.24, 0.225, -0.13], AK = [0.20, 0.20, -0.52], BL = [0.20, 0.11, -0.68];   // 後腿收在腹下，腳掌垂在後面
  var TP = [[0, 0.455, -0.56, 0.128], [0, 0.43, -0.82, 0.102], [0, 0.42, -1.08, 0.077], [0, 0.43, -1.32, 0.054], [0, 0.455, -1.52, 0.034]];
  /* 翅膀：靜止姿勢是完全展開的水平翼面。翼面內角度 θ（度）：0 = 往外、+90 = 往前、-90 = 往後 */
  var WING = { root: [0.15, 0.82, 0.0], lh: 0.38, lf: 0.45, lk: [0.90, 0.95, 0.88, 0.74], hip: [0.17, 0.56, -0.50] };
  var REST = { h: -20, f: 30, k: [-8, -40, -75, -112] };
  var FOLD = { h: -74, f: 104, k: [-86, -101, -115, -129] };              // 完全收攏
  function wingGeo(s) {
    var R0 = [s * WING.root[0], WING.root[1], WING.root[2]];
    var dir = function (deg) { var a = deg * D2R; return [s * Math.cos(a), 0, Math.sin(a)]; };
    var E = add(R0, dir(REST.h), WING.lh), W = add(E, dir(REST.f), WING.lf);
    var T = REST.k.map(function (a, i) { return add(W, dir(a), WING.lk[i]); });
    return { R0: R0, E: E, W: W, T: T, H: [s * WING.hip[0], WING.hip[1], WING.hip[2]] };
  }
  var GW = { '-1': wingGeo(-1), '1': wingGeo(1) };

  /* 骨架（三個精度的模型共用同一份，蒙皮索引才對得上） */
  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('body', 'root', BO)
      .bone('hips', 'body', [0, 0.50, -0.40])
      .bone('chest', 'body', [0, 0.62, 0.02])
      .bone('neck', 'chest', NB)
      .bone('head', 'neck', HJ)
      .bone('jaw', 'head', hp(0, JU, JF))
      .bone('tail1', 'hips', TP[0].slice(0, 3))
      .bone('tail2', 'tail1', TP[1].slice(0, 3))
      .bone('tail3', 'tail2', TP[2].slice(0, 3))
      .bone('tail4', 'tail3', TP[3].slice(0, 3));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', g = GW[s], X = function (p) { return [s * p[0], p[1], p[2]]; };
      M.bone('sh' + k, 'chest', X(SH)).bone('el' + k, 'sh' + k, X(EL)).bone('ha' + k, 'el' + k, X(WR))
        .bone('hp' + k, 'hips', X(HP)).bone('kn' + k, 'hp' + k, X(KN)).bone('ak' + k, 'kn' + k, X(AK))
        .bone('wg' + k, 'chest', g.R0).bone('we' + k, 'wg' + k, g.E);
      for (var i = 1; i <= 4; i++) M.bone('wf' + i + k, 'we' + k, g.W);
    });
    return M;
  }

  /* ---------- 材質 ---------- */
  /* 配色：中等深淺、帶一點暖色底的灰石（月光偏藍，原本偏冷的灰會被照成冰藍色的塑膠；
   * 也不能太深太褐 —— 夜裡會變成一團黑影、又跟暖色的城牆混在一起）。明暗跟著形體走，遠看才讀得出雕刻：
   * 凸起的稜角（指節、肋骨、眉骨、肌肉的隆起）被風雨磨成淺色，凹縫與遮蔽的底面結了黑垢；
   * 點綴是凹處的橄欖綠青苔與零星的橘黃地衣 */
  var ST0 = SG.lin(0x6b665f), ST1 = SG.lin(0x47433e), WASH = SG.lin(0xa69e90), RAIN = SG.lin(0x25221f), SOOT = SG.lin(0x13110f);
  var MOSS = SG.lin(0x4a5729), LICH = SG.lin(0xa29d84), OCHRE = SG.lin(0xb07526), FRESH = SG.lin(0xb2a183);
  function mats(M) {
    return M.mat('stone', { color: ST0, rough: 0.9, det: 1, amt: 1.0 })
      .mat('horn', { color: SG.lin(0x3a342d), rough: 0.7, det: 2, amt: 0.8 })
      .mat('claw', { color: SG.lin(0x221e1b), rough: 0.5, det: 2, amt: 0.5 })
      .mat('tooth', { color: SG.lin(0xb3a383), rough: 0.6, det: 2, amt: 0.5 })
      .mat('tongue', { color: SG.lin(0x4a3b33), rough: 0.9, det: 2, amt: 0.6 })
      .mat('maw', { color: SG.lin(0x0f0c0a), rough: 0.96 })
      .mat('socket', { color: SG.lin(0x0a0807), rough: 1 })
      .mat('eye', { color: [1.0, 0.36, 0.04], rough: 0.4, emis: 0.75 })
      .mat('chip', { color: FRESH, rough: 0.95, det: 1, amt: 0.7 })
      .mat('memb', { color: SG.lin(0x3e3730), rough: 0.92, det: 1, amt: 0.9 });
  }
  /* 裂紋：三維雜訊的零值面切過表面，就是一條條彎曲的細線；只出現在某些區塊 */
  function crack(x, y, z) {
    var m = sm(0.05, 0.42, N3(x * 1.3 + 20, y * 1.3, z * 1.3));
    if (m <= 0) return 0;
    return m * (1 - sm(0.0, 0.05, Math.abs(N3(x * 3.4 + 4, y * 3.4, z * 3.4 + 9))));
  }
  /* 這個模型的石頭顏色與表面起伏。shape() 每個頂點只算一次：
   *   uv = 表面朝上的程度（距離場梯度的 y 分量）
   *   cv = 凸起的程度（距離場的拉普拉斯 ÷ 2，約等於 1 / 曲率半徑；凹縫是負的）。E = 取樣間距，決定看多大的起伏 */
  function stoneKit(M, E) {
    var ux = NaN, uy = NaN, uz = NaN, uv = 0, cv = 0, dx = NaN, dy = NaN, dz = NaN, dv = 0;
    function shape(x, y, z) {
      if (x === ux && y === uy && z === uz) return;
      var yp = M.dist(x, y + E, z), ym = M.dist(x, y - E, z);
      uv = SG.clamp((yp - ym) / (2 * E), -1, 1);
      cv = (M.dist(x + E, y, z) + M.dist(x - E, y, z) + yp + ym + M.dist(x, y, z + E) + M.dist(x, y, z - E) - 6 * M.dist(x, y, z)) / (2 * E * E);
      ux = x; uy = y; uz = z;
    }
    function up(x, y, z) { shape(x, y, z); return uv; }
    function col(x, y, z, out) {
      var n = FBM(x * 2.3 + 1, y * 2.3, z * 2.3, 3) * 0.5 + 0.5, sp = N3(x * 21, y * 21 + 3, z * 21);
      mix3(ST0, ST1, SG.clamp((n - 0.5) * 2.2 + 0.45 + sp * 0.12, 0, 1), out);
      shape(x, y, z);
      var ny = uv, cx = sm(6, 22, cv), cc = sm(-3, -14, cv);
      // 凸起的稜角被磨成淺色、朝上的面被雨沖淡一點（都是斑駁的，不是一整片）
      mix3(out, WASH, SG.clamp(cx * (0.45 + 0.35 * n) + sm(0.2, 0.9, ny) * 0.18, 0, 0.75), out);
      // 雨水沖刷的水痕：直立的面上一道道往下流的深色
      var streak = sm(0.1, 0.45, N3(x * 8 + 5, y * 0.9, z * 8)) * (1 - sm(0.3, 0.9, Math.abs(ny)));
      mix3(out, RAIN, streak * 0.5 * (1 - cx), out);
      // 凹縫與遮蔽的底面結了黑垢；裂紋
      mix3(out, SOOT, Math.max(cc * 0.6, sm(-0.15, -0.85, ny) * 0.5), out);
      mix3(out, SOOT, crack(x, y, z) * 0.6, out);
      // 青苔長在朝上的凹處（積得住水）；灰白與橘黃的地衣一塊一塊
      var moss = sm(0.3, 0.85, ny) * Math.max(cc, 0.35) * sm(0.42, 0.6, FBM(x * 3.0 + 7, y * 3.0, z * 3.0, 3) * 0.5 + 0.5);
      mix3(out, MOSS, moss * 0.85, out);
      mix3(out, LICH, sm(-0.3, 0.4, ny) * sm(0.52, 0.66, N3(x * 6 + 3, y * 6, z * 6)) * 0.35, out);
      mix3(out, OCHRE, sm(0.2, 0.7, ny) * sm(0.7, 0.78, N3(x * 13 + 31, y * 13, z * 13)) * 0.32, out);
    }
    function mk(a1, a2) {
      return function (x, y, z) {
        if (x === dx && y === dy && z === dz) return dv * a1;
        dv = N3(x * 4.5 + 3, y * 4.5, z * 4.5) * 0.006 + N3(x * 13, y * 13, z * 13 + 5) * 0.0025 * a2 - crack(x, y, z) * 0.005;
        dx = x; dy = y; dz = z;
        return dv * a1;
      };
    }
    return { col: col, up: up, disp: mk(1, 1), fine: mk(0.5, 1) };
  }
  /* 角：基部深、往尖端變淺，一圈圈的生長紋 */
  function hornCol(base, L) {
    var c0 = SG.lin(0x2e2924), c1 = SG.lin(0x7d7263);
    return function (x, y, z, out) {
      var d = len(sub([x, y, z], base)), ring = 0.5 + 0.5 * Math.sin(d * 95);
      mix3(c0, c1, Math.pow(SG.clamp(d / L, 0, 1), 1.3), out);
      out[0] *= 1 - 0.07 * ring; out[1] *= 1 - 0.07 * ring; out[2] *= 1 - 0.07 * ring;
    };
  }
  function hornDisp(base) { return function (x, y, z) { return 0.0028 * Math.sin(len(sub([x, y, z], base)) * 95); }; }

  /* 從模型內部的點 c 沿方向 d 往外找表面 */
  function surf(M, c, d, maxT) {
    var lo = 0, hi = maxT;
    for (var it = 0; it < 20; it++) { var mid = (lo + hi) * 0.5; if (M.dist(c[0] + d[0] * mid, c[1] + d[1] * mid, c[2] + d[2] * mid) < 0) lo = mid; else hi = mid; }
    return add(c, d, lo);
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

  /* ==================================================================== 身體 */
  function buildBody() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.0215, soft: 0.03, matSoft: 0.008, aoScale: 0.12, aoAmt: 0.95, dispMax: 0.02 })));
    var K = stoneKit(M, 0.03), i;
    var st = function (bone, k, extra) { return opt({ bone: bone, mat: 'stone', k: k || 0, color: K.col, disp: K.disp }, extra); };
    var bE = function (x, u, f, r, rot) { return P.ellipsoid(bp(x, u, f), r, rot || BR); };
    /* 胸廓兩側一根根的肋骨（位移）：只在側面與腹側，背上沒有 */
    var ribs = function (x, y, z) {
      var qy = y - BO[1], qz = z - BO[2], u = qy * BC - qz * BS, f = qy * BS + qz * BC;
      return K.disp(x, y, z) + 0.007 * Math.sin(f * 44 + u * 9) * sm(0.09, 0.2, Math.abs(x)) * sm(0.12, -0.08, u) * sm(-0.12, 0.0, f);
    };

    // ---- 軀幹：深而窄的胸廓、隆起的駝背、收進去的腰、骨盆 ----
    M.add(bE(0, 0.0, 0.16, [0.275, 0.235, 0.30]), st('chest', 0, { disp: ribs, soft: 0.06 }));
    M.add(bE(0, 0.17, 0.11, [0.225, 0.14, 0.24]), st('chest', 0.1, { soft: 0.06 }));                // 駝背
    M.add(bE(0, -0.03, -0.14, [0.18, 0.16, 0.24]), st('body', 0.12, { soft: 0.07 }));                // 腰腹
    M.add(bE(0, -0.01, -0.37, [0.195, 0.165, 0.19]), st('hips', 0.12, { soft: 0.06 }));              // 骨盆
    [-1, 1].forEach(function (s) {
      M.add(bE(s * 0.115, -0.15, 0.25, [0.125, 0.08, 0.14]), st('chest', 0.05, { soft: 0.06 }));     // 胸肌
      M.add(bE(s * 0.10, 0.02, -0.44, [0.115, 0.125, 0.125]), st('hips', 0.07, { soft: 0.06 }));     // 臀
      M.add(P.ellipsoid([s * 0.15, 0.80, 0.0], [0.115, 0.075, 0.15]), st('chest', 0.07, { soft: 0.05 }));   // 翼根的肌肉
      M.add(P.cone([s * 0.05, 0.80, 0.22], [s * 0.24, 0.70, 0.16], 0.075, 0.06), st('chest', 0.07, { soft: 0.05 }));   // 斜方肌：頸根 → 肩
    });
    // ---- 脊椎：沿著背的弧線一節一節凸出來 ----
    var dorsal = [0, BC, -BS];
    for (i = 0; i < 11; i++) {
      var f = 0.32 - i * 0.082, p = surf(M, bp(0, 0, f), dorsal, 0.6);
      M.add(P.sphere(add(p, dorsal, -0.012), 0.03 - i * 0.0008), st(f > 0.02 ? 'chest' : f > -0.25 ? 'body' : 'hips', 0.022, { soft: 0.06 }));
    }
    // ---- 尾巴：粗壯、越往後越細，末端一片矛頭狀的石片 ----
    M.add(P.cone(bp(0, 0.0, -0.40), TP[0], 0.15, TP[0][3]), st('hips', 0.1, { soft: 0.06 }));
    for (i = 0; i < 4; i++) M.add(P.cone(TP[i], TP[i + 1], TP[i][3], TP[i + 1][3]), st('tail' + (i + 1), 0.05, { soft: 0.07 }));
    M.add(P.ellipsoid([0, 0.475, -1.63], [0.075, 0.022, 0.10], [-0.12, 0, 0]), st('tail4', 0.03));
    M.add(P.cone([0, 0.48, -1.68], [0, 0.495, -1.80], 0.03, 0.007), st('tail4', 0.03));

    // ---- 手臂：三角肌、二頭與三頭肌、肘後的骨刺、粗前臂（手在細格點模型裡） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (q) { return [s * q[0], q[1], q[2]]; };
      var S = X(SH), E = X(EL), W = X(WR), fa = unit(sub(W, E)), ua = unit(sub(E, S));
      M.add(P.ellipsoid(add(S, [s * 0.025, 0.01, 0]), [0.10, 0.105, 0.10]), st('sh' + k, 0.07, { soft: 0.035 }));       // 三角肌
      M.add(P.cone(S, E, 0.082, 0.062), st('sh' + k, 0.06));
      M.add(P.ellipsoid(add(lerp3(S, E, 0.5), [0, 0.0, 0.045]), [0.055, 0.10, 0.055], [0.45, 0, s * 0.3]), st('sh' + k, 0.04));   // 二頭肌
      M.add(P.sphere(add(E, ua, 0.012), 0.062), st('el' + k, 0.04));
      M.add(P.cone(add(E, [0, 0.0, -0.03]), add(E, [s * 0.02, 0.02, -0.14]), 0.034, 0.006), st('el' + k, 0.03));        // 肘後的骨刺
      M.add(P.cone(E, add(W, fa, -0.05), 0.066, 0.05), st('el' + k, 0.05));
      M.add(P.ellipsoid(add(E, fa, 0.11), [0.052, 0.062, 0.095], [-0.45, 0, 0]), st('el' + k, 0.04));                  // 前臂肌
    });
    // ---- 後腿：粗壯的大腿、往後折的小腿、跗骨（腳趾在細格點模型裡） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (q) { return [s * q[0], q[1], q[2]]; };
      var Hh = X(HP), Kk = X(KN), A = X(AK), B = X(BL), ff = unit(sub(B, A));
      M.add(P.cone(Hh, Kk, 0.12, 0.072), st('hp' + k, 0.08, { soft: 0.04 }));
      M.add(P.ellipsoid(add(lerp3(Hh, Kk, 0.45), [s * 0.02, 0.02, 0.02]), [0.075, 0.12, 0.10], [-0.95, 0, 0]), st('hp' + k, 0.06, { soft: 0.04 }));   // 大腿肌
      M.add(P.sphere(add(Kk, [0, 0.0, 0.01]), 0.06), st('kn' + k, 0.05));                                            // 膝
      M.add(P.cone(Kk, A, 0.072, 0.048), st('kn' + k, 0.05));
      M.add(P.ellipsoid(add(lerp3(Kk, A, 0.35), [0, 0.03, 0]), [0.05, 0.06, 0.10]), st('kn' + k, 0.04));                 // 小腿肚
      M.add(P.sphere(A, 0.052), st('ak' + k, 0.03));
      M.add(P.cone(add(A, [0, 0.03, -0.02]), add(A, [0, 0.09, -0.10]), 0.03, 0.006), st('ak' + k, 0.03));               // 跗關節後的骨刺
      M.add(P.cone(A, add(B, ff, -0.05), 0.048, 0.043), st('ak' + k, 0.04));
    });
    // ---- 翼臂：肱骨、前臂、腕關節與拇指爪（指骨與翼膜是薄片） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', g = GW[s], o = { mat: 'stone', color: K.col, disp: K.fine, soft: 0.025 };
      M.add(P.sphere(g.R0, 0.075), opt(o, { bone: 'wg' + k, k: 0.06 }));
      M.add(P.cone(g.R0, g.E, 0.058, 0.042), opt(o, { bone: 'wg' + k, k: 0.04 }));
      M.add(P.sphere(g.E, 0.05), opt(o, { bone: 'we' + k, k: 0.03 }));
      M.add(P.cone(g.E, g.W, 0.042, 0.034), opt(o, { bone: 'we' + k, k: 0.03 }));
      M.add(P.sphere(g.W, 0.046), opt(o, { bone: 'we' + k, k: 0.03 }));
      var t0 = add(g.W, [s * 0.01, 0.01, 0.04]), t1 = add(g.W, [s * 0.02, 0.02, 0.12]);
      M.add(P.cone(t0, t1, 0.026, 0.018), opt(o, { bone: 'we' + k, k: 0.02 }));
      M.add(P.cone(t1, add(g.W, [s * 0.015, -0.02, 0.2]), 0.017, 0.004), { bone: 'we' + k, mat: 'claw', k: 0.01, soft: 0.025 });
    });
    // ---- 崩缺：左肩、右膝、尾巴中段各掉了一角，露出顏色較淺的新斷面 ----
    var chip = { mat: 'chip', sub: true, k: 0.004, noSkin: true };
    M.add(P.box([-0.375, 0.745, 0.16], [0.05, 0.05, 0.06], 0.004, [0.5, 0.3, 0.75]), chip);
    M.add(P.box([0.31, 0.19, -0.07], [0.04, 0.04, 0.04], 0.004, [0.3, 0.6, 0.4]), chip);
    M.add(P.box([0.1, 0.47, -0.95], [0.035, 0.05, 0.05], 0.004, [0.2, 0.5, 0.9]), chip);
    M.add(P.box([0.2, 0.9, -0.05], [0.04, 0.035, 0.06], 0.004, [0.4, 0.2, 0.5]), chip);

    // ---- 翼膜與指骨（薄片） ----
    [-1, 1].forEach(function (s) { membrane(M, s, GW[s]); });
    [-1, 1].forEach(function (s) { for (var q = 0; q < 4; q++) fingerTube(M, s, GW[s], q); });
    M.build();
    return M;
  }

  /* ==================================================================== 頭 */
  function buildHead() {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.013, soft: 0.014, matSoft: 0.004, aoScale: 0.05, aoAmt: 1, dispMax: 0.012 })));
    var K = stoneKit(H, 0.018);
    var o = function (k, extra) { return opt({ bone: 'head', mat: 'stone', k: k || 0, color: K.col, disp: K.fine }, extra); };
    var j = function (k, extra) { return o(k, opt({ bone: 'jaw' }, extra)); };
    var hE = function (x, u, f, r, rot) { return P.ellipsoid(hp(x, u, f), r, rot || HR); };
    var jE = function (x, u, f, r) { return P.ellipsoid(jq(x, u, f), r, JR); };

    // 脖子：粗短，由駝背前緣往前上方伸出去；喉部
    H.add(P.cone([0, 0.75, 0.20], hp(0, -0.01, 0.0), 0.158, 0.122), { bone: 'neck', mat: 'stone', color: K.col, disp: K.fine });
    [-1, 1].forEach(function (s) { H.add(P.cone([s * 0.1, 0.76, 0.2], hp(s * 0.075, -0.02, 0.0), 0.09, 0.068), { bone: 'neck', mat: 'stone', k: 0.05, color: K.col, disp: K.fine }); });   // 頸側的肌肉：把下顎角和肩膀接起來
    H.add(hE(0, -0.085, -0.03, [0.07, 0.06, 0.09]), o(0.05, { bone: 'neck', soft: 0.03 }));
    // 顱骨
    H.add(hE(0, 0.05, 0.05, [0.118, 0.108, 0.14]), o(0.05));
    H.add(hE(0, -0.01, -0.01, [0.108, 0.10, 0.11]), o(0.05));
    // 眉間（兩側的眉骨要等眼窩挖好再加，才壓得住眼睛）
    H.add(hE(0, 0.082, 0.165, [0.06, 0.04, 0.05]), o(0.03));
    [-1, 1].forEach(function (s) {
      H.add(hE(s * 0.098, -0.002, 0.12, [0.044, 0.04, 0.07]), o(0.04));                                  // 顴骨
      H.add(hE(s * 0.086, -0.055, 0.035, [0.04, 0.062, 0.056]), o(0.04));                                // 下顎角
      H.add(hE(s * 0.058, -0.034, 0.205, [0.036, 0.034, 0.075]), o(0.03));                               // 上唇兩側
    });
    // 口鼻：短而寬；鼻頭
    H.add(hE(0, -0.008, 0.215, [0.082, 0.055, 0.095]), o(0.05));
    H.add(hE(0, 0.02, 0.292, [0.047, 0.035, 0.035]), o(0.03));
    H.add(P.chain([hc(0, 0.075, 0.2, 0.03), hc(0, 0.045, 0.27, 0.028)]), o(0.03));                        // 鼻樑
    // 下顎（張開 JA 弧度）：寬厚的下巴，底下一根往下的石刺
    H.add(jE(0, -0.092, 0.13, [0.074, 0.03, 0.125]), j(0.04, { soft: 0.02 }));
    H.add(jE(0, -0.1, 0.235, [0.046, 0.034, 0.036]), j(0.03));
    H.add(P.cone(jq(0, -0.118, 0.235), jq(0, -0.2, 0.255), 0.022, 0.006), j(0.02));
    // 嘴（挖空）、鼻孔、眼窩
    H.add(P.ellipsoid(hp(0, -0.097, 0.17), [0.066, 0.047, 0.125], [HA + JA * 0.5, 0, 0]), { mat: 'maw', sub: true, k: 0.012, noSkin: true });
    [-1, 1].forEach(function (s) {
      H.add(P.sphere(hp(s * 0.022, 0.012, 0.328), 0.0115), { mat: 'socket', sub: true, k: 0.008, noSkin: true });
      H.add(P.sphere(hp(s * 0.058, 0.038, 0.202), 0.026), { mat: 'socket', sub: true, k: 0.014, noSkin: true });
    });
    // 眉骨：又厚又突出，內低外高（怒目），壓住眼窩的上半；眼睛是深陷在底下的一點餘光
    [-1, 1].forEach(function (s) {
      H.add(hE(s * 0.07, 0.08, 0.178, [0.07, 0.03, 0.05], [HA + 0.15, s * 0.25, s * 0.32]), o(0.02));
      H.add(P.sphere(hp(s * 0.057, 0.035, 0.18), 0.018), { bone: 'head', mat: 'eye' });
    });
    // 牙：上下各一對獠牙，中間與兩側是短牙
    var tooth = function (bone) { return { bone: bone, mat: 'tooth', k: 0.006 }; };
    [-1, 1].forEach(function (s) {
      H.add(P.cone(hp(s * 0.05, -0.052, 0.268), hp(s * 0.054, -0.145, 0.284), 0.02, 0.005), tooth('head'));
      H.add(P.cone(hp(s * 0.02, -0.056, 0.298), hp(s * 0.02, -0.098, 0.303), 0.013, 0.004), tooth('head'));
      [0.2, 0.135].forEach(function (f) { H.add(P.cone(hp(s * 0.058, -0.056, f), hp(s * 0.058, -0.098, f), 0.013, 0.004), tooth('head')); });
      H.add(P.cone(jq(s * 0.043, -0.072, 0.222), jq(s * 0.047, 0.005, 0.236), 0.018, 0.005), tooth('jaw'));
      H.add(P.cone(jq(s * 0.055, -0.072, 0.15), jq(s * 0.055, -0.03, 0.15), 0.013, 0.004), tooth('jaw'));
    });
    H.add(jE(0, -0.076, 0.13, [0.032, 0.014, 0.085]), { bone: 'jaw', mat: 'tongue', k: 0.008 });
    // 角：從頭頂兩側往後上方彎；左角斷了半截
    var hb = hp(0.075, 0.13, 0.03), hbL = hp(-0.075, 0.13, 0.03);
    H.add(P.chain([hc(0.075, 0.13, 0.03, 0.042), hc(0.125, 0.215, -0.07, 0.036), hc(0.158, 0.255, -0.2, 0.028), hc(0.172, 0.245, -0.33, 0.018), hc(0.166, 0.195, -0.43, 0.006)]),
      { bone: 'head', mat: 'horn', k: 0.03, color: hornCol(hb, 0.55), disp: hornDisp(hb) });
    H.add(P.chain([hc(-0.075, 0.13, 0.03, 0.042), hc(-0.125, 0.215, -0.07, 0.037), hc(-0.146, 0.243, -0.15, 0.034)]),
      { bone: 'head', mat: 'horn', k: 0.03, color: hornCol(hbL, 0.55), disp: hornDisp(hbL) });
    H.add(P.box(hp(-0.155, 0.262, -0.168), [0.07, 0.07, 0.03], 0.003, [HA + 0.1, 0.45, 0.2]), { mat: 'chip', sub: true, k: 0.003, noSkin: true });
    H.add(P.box(hp(-0.118, 0.275, -0.152), [0.03, 0.05, 0.03], 0.003, [HA - 0.5, -0.5, 0.3]), { mat: 'chip', sub: true, k: 0.003, noSkin: true });
    // 耳朵：扁而尖，貼著頭側往後上方張開；右耳尖缺了一塊
    // ed = 耳朵的長軸（往外、往上、往後）、en = 耳面的法線（朝外前方）、ew = 耳朵的寬軸
    [-1, 1].forEach(function (s) {
      var ec = hp(s * 0.148, 0.08, -0.06), er = [0.641, -s * 0.668, 0];
      var ed = [s * 0.496, 0.598, -0.629], en = [s * 0.785, 0, 0.619], ew = [-s * 0.37, 0.801, 0.469];
      H.add(P.ellipsoid(ec, [0.022, 0.048, 0.1], er), o(0.02));
      H.add(P.cone(add(ec, ed, 0.04), add(ec, ed, 0.16), 0.024, 0.005), o(0.015));
      H.add(P.ellipsoid(add(add(ec, en, 0.024), ed, 0.012), [0.014, 0.027, 0.07], er), { mat: 'stone', color: K.col, sub: true, k: 0.01, noSkin: true });
      if (s > 0) H.add(P.sphere(add(add(ec, ed, 0.075), ew, 0.052), 0.026), { mat: 'chip', sub: true, k: 0.003, noSkin: true });
    });
    // 眉骨上掉了一小塊
    H.add(P.box(hp(0.125, 0.12, 0.185), [0.028, 0.022, 0.03], 0.003, [0.5, 0.4, 0.3]), { mat: 'chip', sub: true, k: 0.003, noSkin: true });
    H.build();
    return H;
  }

  /* ==================================================================== 手與腳 */
  /* 一根指頭：兩節指骨 + 兩個指節 + 兩段式的彎爪。dir(curl) = 往掌心彎 curl 弧度後的方向 */
  function digit(F, bone, K, X, b0, dir, L, R, C) {
    var o = { bone: bone, mat: 'stone', color: K.col, disp: K.fine };
    var b1 = add(b0, dir(C[0]), L[0]), b2 = add(b1, dir(C[1]), L[1]), c1 = add(b2, dir(C[2]), L[2] * 0.5), c2 = add(c1, dir(C[2] + 0.5), L[2] * 0.5);
    F.add(P.chain([X(pr(b0, R)), X(pr(b1, R * 0.92)), X(pr(b2, R * 0.78))]), opt(o, { k: 0.012 }));
    F.add(P.sphere(X(b0), R * 1.14), opt(o, { k: 0.012 }));
    F.add(P.sphere(X(b1), R * 1.0), opt(o, { k: 0.01 }));
    F.add(P.chain([X(pr(b2, R * 0.66)), X(pr(c1, R * 0.48)), X(pr(c2, 0.003))]), { bone: bone, mat: 'claw', k: 0.006 });
  }
  function hand(F, s, K) {
    var bone = 'ha' + (s < 0 ? 'L' : 'R');
    var X = function (p) { return p.length > 3 ? [s * p[0], p[1], p[2], p[3]] : [s * p[0], p[1], p[2]]; };
    var f = unit(sub(WR, EL)), n0 = [0, -1, 0.15], n = unit(sub(n0, mul(f, dot(n0, f)))), t = cross(f, n);     // f 往指尖、n 掌心（朝下）、t 小指側（朝外）
    var Q = function (af, at, an) { return [WR[0] + f[0] * af + t[0] * at + n[0] * an, WR[1] + f[1] * af + t[1] * at + n[1] * an, WR[2] + f[2] * af + t[2] * at + n[2] * an]; };
    var o = function (k) { return { bone: bone, mat: 'stone', k: k, color: K.col, disp: K.fine }; };
    F.add(P.cone(X(Q(-0.08, 0, 0)), X(Q(0.03, 0, 0)), 0.058, 0.054), o(0));                               // 手腕：比前臂末端粗一點，蓋住兩個模型的交界
    F.add(P.cone(X(Q(0.03, -0.022, 0)), X(Q(0.125, -0.028, -0.004)), 0.044, 0.038), o(0.02));             // 手掌（兩條並排 = 扁的）
    F.add(P.cone(X(Q(0.03, 0.022, 0)), X(Q(0.125, 0.03, -0.004)), 0.044, 0.038), o(0.02));
    for (var i = 0; i < 3; i++) {
      var fan = (i - 1) * 0.3, cf = Math.cos(fan), sf = Math.sin(fan), g = [f[0] * cf + t[0] * sf, f[1] * cf + t[1] * sf, f[2] * cf + t[2] * sf];
      var dir = (function (g) { return function (c) { return add(mul(g, Math.cos(c)), n, Math.sin(c)); }; })(g);
      digit(F, bone, K, X, Q(0.135, (i - 1) * 0.04, -0.004), dir, [0.075, 0.058, 0.085], 0.0235, [0.22 + i * 0.06, 0.8, 1.35]);
    }
    var tg = unit(add(add(mul(f, 0.55), t, -0.75), n, 0.2)), td = function (c) { return add(mul(tg, Math.cos(c)), n, Math.sin(c)); };
    digit(F, bone, K, X, Q(0.045, -0.05, 0.008), td, [0.06, 0.045, 0.075], 0.0225, [0.1, 0.55, 1.1]);     // 拇指
  }
  function foot(F, s, K) {
    var bone = 'ak' + (s < 0 ? 'L' : 'R');
    var X = function (p) { return p.length > 3 ? [s * p[0], p[1], p[2], p[3]] : [s * p[0], p[1], p[2]]; };
    var f = unit(sub(BL, AK)), n = [0, f[2], -f[1]], t = [1, 0, 0];                                        // f 往趾尖（後下方）、n 腳底（前下方）
    if (n[1] > 0) n = mul(n, -1);
    var Q = function (af, at, an) { return [BL[0] + f[0] * af + t[0] * at + n[0] * an, BL[1] + f[1] * af + t[1] * at + n[1] * an, BL[2] + f[2] * af + t[2] * at + n[2] * an]; };
    var o = function (k) { return { bone: bone, mat: 'stone', k: k, color: K.col, disp: K.fine }; };
    F.add(P.cone(X(Q(-0.1, 0, 0)), X(Q(-0.01, 0, 0)), 0.047, 0.05), o(0));                                 // 跗骨末端
    F.add(P.ellipsoid(X(Q(0.0, 0, 0.004)), [0.058, 0.04, 0.05]), o(0.02));                                 // 腳掌
    for (var i = 0; i < 3; i++) {
      var fan = (i - 1) * 0.3, cf = Math.cos(fan), sf = Math.sin(fan), g = [f[0] * cf + t[0] * sf, f[1] * cf + t[1] * sf, f[2] * cf + t[2] * sf];
      var dir = (function (g) { return function (c) { return add(mul(g, Math.cos(c)), n, Math.sin(c)); }; })(g);
      digit(F, bone, K, X, Q(0.03, (i - 1) * 0.04, 0.0), dir, [0.07, 0.05, 0.095], 0.0245, [0.45, 1.0, 1.5]);
    }
    var bd = function (c) { return add(mul(f, -Math.cos(c) * 0.5), n, -Math.sin(c) * 0.3 - 0.6); };          // 後趾（懸爪）：往上、往後翹
    F.add(P.chain([X(pr(Q(-0.05, -0.03, -0.03), 0.02)), X(pr(add(Q(-0.05, -0.03, -0.03), unit(bd(0)), 0.05), 0.012)), X(pr(add(Q(-0.05, -0.03, -0.03), unit(bd(0.6)), 0.09), 0.003))]),
      { bone: bone, mat: 'claw', k: 0.008 });
  }
  function buildLimbs() {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.014, soft: 0.012, matSoft: 0.004, aoScale: 0.04, aoAmt: 1, dispMax: 0.008 })));
    var K = stoneKit(F, 0.015);
    [-1, 1].forEach(function (s) { hand(F, s, K); foot(F, s, K); });
    F.build();
    return F;
  }

  /* ==================================================================== 翅膀（薄片） */
  /* 翼膜：從腕關節放射出去的扇形（u 繞一圈：四根指尖 → 臀側 → 翼根；v 從腕往外）。外緣在指骨之間內凹，另外有幾個撕裂的缺口 */
  var cM0 = SG.lin(0x3c3732), cM1 = SG.lin(0x25221f), cEdge = SG.lin(0x8e8676), cMoss = SG.lin(0x3f4828);   // 翼膜比身體深、破邊與指骨比較淺：看得出翅膀的骨架
  var NOTCH = { '-1': [[0.30, 0.03, 0.16], [0.47, 0.022, 0.09], [0.70, 0.035, 0.10]], '1': [[0.11, 0.025, 0.10], [0.455, 0.03, 0.18], [0.64, 0.025, 0.07]] };   // [u 的位置, 半寬, 深度（公尺）]
  function membrane(M, s, g) {
    var k = s < 0 ? 'L' : 'R', Hm = lerp3(g.R0, g.H, 0.45);
    var ribs = [[g.W, g.T[0], 'wf1' + k], [g.W, g.T[1], 'wf2' + k], [g.W, g.T[2], 'wf3' + k], [g.W, g.T[3], 'wf4' + k],
      [g.E, g.W, 'we' + k], [g.R0, g.E, 'wg' + k], [g.R0, Hm, 'chest'], [Hm, g.H, 'hips']];
    var Bd = [g.T[0], g.T[1], g.T[2], g.T[3], g.H, g.R0];
    var KT = [0, 0.2, 0.38, 0.55, 0.82, 1], SC = [0.10, 0.12, 0.12, 0.10, -0.03];     // 各段在 u 上的範圍、外緣往腕部內凹的深度
    var nt = NOTCH[s], ws = new Float32Array(ribs.length), col = [0, 0, 0];
    M.sheet(48, 8, function (u, v, out) {
      var i = 0; while (i < 4 && u > KT[i + 1]) i++;
      var t = (u - KT[i]) / (KT[i + 1] - KT[i]);
      var e = lerp3(Bd[i], Bd[i + 1], t), dw = sub(g.W, e), dl = len(dw), dep = SC[i] * Math.sin(PI * t), torn = 0, q;
      if (i < 4) {
        for (q = 0; q < nt.length; q++) {
          var nk = Math.max(0, 1 - Math.abs(u - nt[q][0]) / nt[q][1]);                 // 缺口：V 字形往腕部撕進去
          dep += nt[q][2] * nk;
          if (nk > torn) torn = nk;
        }
        dep += 0.02 * N3(u * 31, s * 3.1, 1.5) * Math.sin(PI * t);                    // 邊緣參差不齊
      }
      e = add(e, dw, dep / dl);
      var p = lerp3(g.W, e, 0.04 + 0.96 * v);
      // 骨骼權重：離各根「肋」（指骨、臂骨、身體側邊）的距離三次方反比，取最大的 4 個
      var dmin = 1e9, dBody = 1e9, r;
      for (r = 0; r < ribs.length; r++) {
        var d = segDist(p, ribs[r][0], ribs[r][1]);
        ws[r] = 1 / (d * d * d + 2e-5);
        if (d < dmin) dmin = d;
        if (r >= 6 && d < dBody) dBody = d;
      }
      var top = [], used = {};
      for (q = 0; q < 4; q++) {
        var bi = -1, bw = 0;
        for (r = 0; r < ribs.length; r++) if (!used[r] && ws[r] > bw) { bw = ws[r]; bi = r; }
        if (bi < 0) break;
        used[bi] = 1; top.push([ribs[bi][2], bw]);
      }
      out.bones = top;
      out.p = [p[0], p[1] - 0.05 * sm(0, 0.32, dmin), p[2]];                           // 膜在骨頭之間微微下垂
      // 顏色：深灰的石質皮膜、磨白的外緣、幾塊青苔（變化的尺度要比薄片的格點大，不然會被拉成一條條的）
      var n = FBM(p[0] * 1.7 + s * 3, p[2] * 1.7, 1.7, 2) * 0.5 + 0.5;
      mix3(cM0, cM1, SG.clamp(n * 1.6 - 0.3, 0, 1), col);
      mix3(col, cMoss, sm(0.55, 0.75, FBM(p[0] * 2.2 + 11, p[2] * 2.2, s * 2.0, 2) * 0.5 + 0.5) * 0.45, col);
      var edge = Math.max(i < 4 ? sm(0.86, 1, v) : 0, torn * sm(0.6, 1, v));
      mix3(col, cEdge, edge * 0.65, col);
      out.color = col;
      out.mat = 'memb';
      out.ao = 0.55 + 0.45 * sm(0, 0.4, dBody);
    });
  }
  /* 指骨：沿著指骨的細長圓管（單面，法線朝外），中段有一個指節的隆起 */
  function fingerTube(M, s, g, i) {
    var k = s < 0 ? 'L' : 'R', a = g.W, b = g.T[i], L = len(sub(b, a));
    var T = unit(sub(b, a)), Nn = unit(cross([0, 1, 0], T)), Bn = cross(T, Nn);
    var r0 = [0.032, 0.029, 0.027, 0.025][i], fb = 'wf' + (i + 1) + k, col = [0, 0, 0];
    M.sheet(6, 8, function (u, v, out) {
      var ang = u * TAU, along = 0.03 + v * (L - 0.03);
      var rr = r0 * (1 - 0.6 * v) * (1 + 0.25 * Math.exp(-Math.pow((v - 0.45) / 0.05, 2)));
      if (v > 0.86) rr = Math.max(0.004, rr * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.86) / 0.14, 2))));   // 尖端不收成一點（法線才不會是 0）
      var c = Math.cos(ang) * rr, sn = Math.sin(ang) * rr;
      out.p = [a[0] + T[0] * along + Nn[0] * c + Bn[0] * sn, a[1] + T[1] * along + Nn[1] * c + Bn[1] * sn, a[2] + T[2] * along + Nn[2] * c + Bn[2] * sn];
      mix3(ST0, WASH, 0.3 + 0.25 * N3(out.p[0] * 9, out.p[2] * 9, i), col);
      out.color = col; out.mat = 'stone';
      out.bones = v < 0.1 ? [[fb, 0.5 + 5 * v], ['we' + k, 0.5 - 5 * v]] : [[fb, 1]];
      out.ao = 0.9;
    }, { oneSided: true });
  }

  /* ==================================================================== 定義 */
  var def = kit.define('gargoyle', {
    height: 1.4,
    // 命中球：第一顆（軀幹中央）是鎖定瞄準點；胸、臀、頭、兩邊的翼臂與翼腕、尾巴
    hit: [['body', 0.36, [0, 0.03, 0.08]], ['chest', 0.3, [0, 0.03, 0.14]], ['hips', 0.27, [0, -0.03, -0.06]], ['head', 0.18, [0, 0.02, 0.1]],
      ['weL', 0.24, [-0.2, 0, 0.08]], ['weR', 0.24, [0.2, 0, 0.08]], ['wf2L', 0.34, [-0.36, 0, -0.24]], ['wf2R', 0.34, [0.36, 0, -0.24]], ['tail2', 0.13, [0, 0, -0.14]]],
    stride: 2.0,
    mass: 1.3,
    margin: 2.2,
    faceCam: 0.6,
    dieDur: 1.5,
    anchors: { head: ['head', hoff(0, 0.03, 0.12)], mouth: ['head', hoff(0, -0.09, 0.27)], chest: ['chest', [0, 0, 0.12]] },

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var M = buildBody(); lap('body');
      var H = buildHead(); lap('head');
      var F = buildLimbs(); lap('limbs');
      var geos = [M.geometry, H.geometry, F.geometry], sheetTris = 0;
      (M.sheets || []).forEach(function (sh) { geos.push(sh.geometry); sheetTris += sh.geometry.index.count / 3; });
      var body = M.stats.tris;
      M.geometry = merge(geos);
      geos.forEach(function (g) { g.dispose(); });
      M.sheets = [];
      M.stats = { verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3, body: body, head: H.stats.tris, limbs: F.stats.tris, sheetTris: sheetTris };
      M.stats.totalTris = M.stats.tris;
      def.model = M;
    },

    spawn: function () {
      var inst = kit.instance(def.model, { detA: 'rock', detB: 'rock', scaleA: 1.5, scaleB: 4.2, bumpA: 0.01, bumpB: 0.003, rim: [0.085, 0.085, 0.1, 3.0] });
      inst.bones.wgL.rotation.order = 'ZXY';       // 翼根：先在翼面內掃動，再繞身體長軸上下拍
      inst.bones.wgR.rotation.order = 'ZXY';
      return inst;
    },

    /* 飛行：拍翅與滑翔交替；下拍時身體被往上提、上拍時往下沉 */
    init: function (m) { flightInit(m); },
    move: function (m, dt) {
      var d = m.data;
      if (d.fp === undefined) flightInit(m);
      d.moved = true;
      d.mt -= dt;
      if (d.mt <= 0) { d.mode = d.mode ? 0 : 1; d.mt = d.mode ? 0.9 + Math.random() * 0.9 : 2.4 + Math.random() * 2.6; }
      d.glide = kit.damp(d.glide, d.mode, 2.2, dt);
      d.fp += dt * 1.25 * (1 - 0.6 * d.glide);
      d.h = SG.clamp(d.h + (d.mode ? -0.28 : 0.2) * dt, -0.35, 0.35);
      d.lookT -= dt;
      if (d.lookT <= 0) { d.lookOn = !d.lookOn; d.lookT = d.lookOn ? 1.6 + Math.random() * 1.6 : 2 + Math.random() * 3.5; }
      d.look = kit.damp(d.look, d.lookOn ? 1 : 0, 3, dt);
      var p = fract(d.fp), bob = 0.1 * (p < 0.4 ? Math.sin(p / 0.4 * PI) : -0.55 * Math.sin((p - 0.4) / 0.6 * PI)) * (1 - d.glide);
      var base = m.showcase ? m.y : m.alt + Math.sin(m.t * m.altF * TAU * 0.25 + m.seed * 6) * m.altA + (m.offY || 0) + d.h;
      m.y = base + bob;
    },

    /* m.data.fp：拍翅相位（move 推進；沒有 move 的場合 —— 頭像 —— 改用 m.ph）、m.kick：受擊、m.dieK：死亡進度 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, d = m.data, t = m.t, seed = m.seed || 0, i;
      if (d.fp === undefined) flightInit(m);
      var live = d.moved === true;
      var p = live ? fract(d.fp) : fract(m.ph / TAU), gl = live ? d.glide : 0, look = live ? d.look : 0.6, fk = 1 - gl;
      var a = stroke(p), aT = stroke(fract(p + 0.91)), aB = stroke(fract(p + 0.84));     // 翼尖、下半身都比翼根慢半拍
      var up = p < 0.4 ? 0 : Math.sin((p - 0.4) / 0.6 * PI);                             // 上拍時翅膀微收
      var vel = p < 0.4 ? Math.sin(p / 0.4 * PI) : -0.66 * Math.sin((p - 0.4) / 0.6 * PI);
      var flap = a * fk, fold = up * fk;
      var open = 1 - 0.3 * fold - 0.03 * gl, roll = 0.1 + 0.06 * gl + 0.6 * flap, pitch = 0.13 * vel * fk, tip = (aT - a) * 0.45 * fk + 0.05 * gl;

      // ---- 身體：下拍時胸口被往上提，下半身與腿被甩著走 ----
      B.body.rotation.x = -0.03 - 0.06 * vel * fk + 0.05 * gl;
      B.body.rotation.z = 0.03 * Math.sin(t * 0.7 + seed * 9);
      B.chest.rotation.x = -0.04 * flap;
      B.hips.rotation.x = 0.07 * aB * fk;
      ['L', 'R'].forEach(function (q, j) {
        var s = j ? 1 : -1, w = Math.sin(t * 1.1 + seed * 5 + j * 1.7);
        B['hp' + q].rotation.x = 0.08 * aB * fk + 0.04 * w;
        B['kn' + q].rotation.x = -0.1 * aB * fk + 0.05 * w;
        B['ak' + q].rotation.x = 0.12 * aB * fk - 0.08 * w;
        B['sh' + q].rotation.x = 0.1 * aB * fk + 0.05 * Math.sin(t * 0.8 + j * 2.1 + seed * 4);
        B['sh' + q].rotation.z = s * (0.04 + 0.03 * w);
        B['el' + q].rotation.x = -0.1 - 0.12 * aB * fk;
        B['ha' + q].rotation.x = 0.15 * Math.sin(t * 1.4 + j * 2.6 + seed * 3);
      });
      for (i = 1; i <= 4; i++) {
        var bt = B['tail' + i];
        bt.rotation.x = -0.06 * stroke(fract(p + 0.9 - 0.1 * i)) * fk + 0.02 * Math.sin(t * 0.9 - i * 0.6);
        bt.rotation.y = 0.09 * Math.sin(t * 0.8 - i * 0.7 + seed * 6);
      }
      // ---- 頭：抵銷身體的俯仰，不時轉過來盯著鏡頭；下顎偶爾張大咆哮 ----
      var cam = SG.cam.position, la = Math.atan2(cam.x - m.x, cam.z - m.z) - (m.yaw || 0);
      la = ((la + PI) % TAU + TAU) % TAU - PI;
      B.body.rotation.z += -0.2 * Math.sin(la) * (1 - 0.4 * gl);                         // 朝鏡頭那一側微微傾斜：翼面轉向鏡頭
      la = SG.clamp(la, -1.2, 1.2);
      var lp = -Math.atan2(cam.y - m.y - 0.9 * m.size, Math.hypot(cam.x - m.x, cam.z - m.z)) * 0.45;
      var yaw = lerp(0.3 * Math.sin(t * 0.33 + seed * 20), la, look);
      B.neck.rotation.y = yaw * 0.45; B.head.rotation.y = yaw * 0.55;
      B.neck.rotation.x = -B.body.rotation.x * 0.6 + 0.03 * Math.sin(t * 0.6 + seed * 3);
      B.head.rotation.x = -B.body.rotation.x * 0.4 + lp * look;
      B.head.rotation.z = -B.body.rotation.z * 0.7;
      var roar = Math.pow(Math.max(0, Math.sin(t * 0.55 + seed * 7)), 6);
      B.jaw.rotation.x = -0.16 + 0.34 * roar;
      // ---- 受擊：身體一仰、翅膀一揚 ----
      if (m.kick > 0) {
        B.body.rotation.x -= 0.35 * m.kick; B.head.rotation.x -= 0.2 * m.kick; B.jaw.rotation.x += 0.2 * m.kick;
        roll += 0.3 * m.kick; open -= 0.1 * m.kick;
      }
      // ---- 死亡：四肢與翅膀僵直收攏（變回石像），翻滾著墜地 ----
      if (m.dieK > 0) {
        var k = m.dieK, f = sm(0, 0.25, k), side = seed < 0.5 ? -1 : 1, fall = SG.clamp((k - 0.08) / 0.62, 0, 1), q2 = fall * fall;
        open = lerp(open, 0.06, f); roll = lerp(roll, 1.05, f); pitch = lerp(pitch, 0, f); tip = lerp(tip, 0, f);
        ['L', 'R'].forEach(function (q, j) {
          var s = j ? 1 : -1;
          B['sh' + q].rotation.x = lerp(B['sh' + q].rotation.x, -0.35, f); B['sh' + q].rotation.z = lerp(B['sh' + q].rotation.z, -s * 0.18, f);
          B['el' + q].rotation.x = lerp(B['el' + q].rotation.x, -1.15, f); B['ha' + q].rotation.x = lerp(B['ha' + q].rotation.x, 0.5, f);
          B['hp' + q].rotation.x = lerp(B['hp' + q].rotation.x, -0.35, f); B['kn' + q].rotation.x = lerp(B['kn' + q].rotation.x, 0.45, f);
          B['ak' + q].rotation.x = lerp(B['ak' + q].rotation.x, -0.5, f);
        });
        for (i = 1; i <= 4; i++) { B['tail' + i].rotation.x = lerp(B['tail' + i].rotation.x, -0.28, f); B['tail' + i].rotation.y = lerp(B['tail' + i].rotation.y, side * 0.3, f); }
        B.neck.rotation.x = lerp(B.neck.rotation.x, 0.3, f); B.head.rotation.x = lerp(B.head.rotation.x, 0.25, f);
        B.neck.rotation.y *= 1 - f; B.head.rotation.y *= 1 - f; B.head.rotation.z *= 1 - f;
        B.jaw.rotation.x = lerp(B.jaw.rotation.x, 0.05, f);
        B.body.rotation.z = lerp(B.body.rotation.z, 0, f) + side * 2.7 * q2;
        B.body.rotation.x = lerp(B.body.rotation.x, 0, f) + 1.9 * fall;
        B.root.position.y = -((m.y || 0) / (m.size || 1) + 0.22) * q2;
        // 落地：揚起一陣石粉
        if (fall >= 1 && !d.landed && m.state === 1 && SG.fx && SG.game) {
          d.landed = true;
          if (m.inst.group.visible) SG.fx.smoke(m.x, 0.15, m.z, 6, 1.8, 0.8 * m.size, [0.15, 0.15, 0.14], 0.45, 0.7, 1.3);
          if (m.inst.group.visible) SG.fx.burst(m.x, 0.2, m.z, 10, 1.5, 5, 0.5, 0.07, [0.5, 0.48, 0.42], 12, 0.03, 3);
          if (SG.game.shake < 0.25) SG.game.shake = 0.25;
        }
      }
      wingPose(B, -1, open, roll, pitch, tip);
      wingPose(B, 1, open, roll, pitch, tip);
    }
  });

  /* 拍翅曲線：+1 = 最高點、-1 = 最低點；下拍佔 40%（快）、上拍佔 60%（慢） */
  function stroke(p) { return p < 0.4 ? Math.cos(p / 0.4 * PI) : -Math.cos((p - 0.4) / 0.6 * PI); }
  function flightInit(m) {
    var d = m.data;
    d.fp = m.seed * 7; d.mode = 0; d.mt = 1.5 + m.seed * 2.5; d.glide = 0; d.h = 0;
    d.look = 0; d.lookOn = false; d.lookT = 1 + m.seed * 4; d.moved = false; d.landed = false;
  }
  /* 翅膀姿勢：open 0 = 收攏、1 = 全展；roll = 翼面繞身體長軸往上抬的角度；pitch = 前緣往下壓；tip = 外翼相對於內翼再往上翹的角度 */
  function wingPose(B, s, open, roll, pitch, tip) {
    var k = s < 0 ? 'L' : 'R';
    var dh = (lerp(FOLD.h, REST.h, open) - REST.h) * D2R, df = (lerp(FOLD.f, REST.f, open) - REST.f) * D2R;
    var wg = B['wg' + k], we = B['we' + k];
    wg.rotation.x = pitch; wg.rotation.y = -s * dh; wg.rotation.z = s * roll;
    we.rotation.y = -s * (df - dh); we.rotation.z = s * tip * 0.45;
    for (var i = 0; i < 4; i++) {
      var a = (lerp(FOLD.k[i], REST.k[i], open) - REST.k[i]) * D2R, wf = B['wf' + (i + 1) + k];
      wf.rotation.y = -s * (a - df); wf.rotation.z = s * tip * (0.55 + 0.12 * i);
    }
  }
})();
