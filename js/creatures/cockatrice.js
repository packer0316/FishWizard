/* 雞蛇（中世紀動物寓言集裡的 cockatrice：公雞的頭與前半身、龍的翅膀、蛇的尾巴；原創造型）：
 * 頭頂（含雞冠）約 1.5 公尺高，由喙尖到尾端約 3.2 公尺（場上再放大，見 config.js）。體型像一隻巨大、精瘦、兇狠的鬥雞接上一條粗壯的蛇尾。
 * 頭：鋸齒狀的大紅雞冠、下巴兩片紅肉垂、臉上裸露的紅皮、銳利下鉤的喙（平常微張）、壓低的眉骨底下一雙發亮的橘黃色眼睛（「石化凝視」的招牌）。
 * 頸與肩披著一層層往下垂的披針狀頸羽（墨綠 → 青銅 → 羽尖帶金），身體是墨綠近黑的羽毛；
 * 腰以後羽毛漸漸換成橄欖綠帶深色橫帶的蛇鱗、腹面較淺，尾根圍著一圈鏽紅色的蓑羽蓋住交界；尾巴背上一排小骨棘，末端一小撮骨刺。
 * 兩隻粗壯的鳥腳：覆羽的大腿、黃褐色帶橫向鱗板的跗蹠、往內後方翹的距、三前一後的趾與長爪。
 * 一對小型的皮膜翅膀平常收在身側，啼叫與受擊時張開。
 *
 * 做法：身體（軀幹、脖子、頸羽、大腿、尾巴、翼臂）用一般解析度雕；頭、腳各用更細的格點另外雕，眼珠再細一級；
 * 四者共用同一副骨架，合併成一個蒙皮網格（一次繪製）。翼膜與指骨是薄片網格，合併成另一個（一次繪製）。
 * 頸羽是一根根貼著表面的細長圓錐，綁在只用來縮放的 ruff1 / ruff2 骨上，啼叫時放大就會「炸開」。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3;
  var PI = Math.PI, TAU = PI * 2, D2R = PI / 180, clamp = SG.clamp;
  var sm = function (a, b, x) { return SG.smooth(a, b, x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var fract = function (x) { return x - Math.floor(x); };

  /* ---------- 向量小工具 ---------- */
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function mix3(a, b, t, out) { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; }
  function pr(p, r) { return [p[0], p[1], p[2], r]; }
  function sx(p, s) { return [p[0] * s, p[1], p[2]]; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }
  function hash(n) { var v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); }
  function segDist(p, a, b) {
    var bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
    var t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t;
    px -= bx * t; py -= by * t; pz -= bz * t;
    return Math.sqrt(px * px + py * py + pz * pz);
  }

  /* ---------- 骨架的關節位置（右 = +x；模型座標，公尺） ---------- */
  var BODY = [0, 0.82, -0.05], CHEST = [0, 0.95, 0.14];
  // 脖子的中心線：[x, y, z, 半徑]，最後一點 = 頭頸關節
  var NK = [[0, 1.03, 0.26, 0.15], [0, 1.13, 0.315, 0.12], [0, 1.22, 0.34, 0.102], [0, 1.30, 0.37, 0.092]];
  var HJ = NK[3].slice(0, 3);
  // 蛇尾的中心線：由尾根（藏在臀部裡）往後、往下，後半段貼著地面
  var TP = [[0, 0.80, -0.30, 0.21], [0, 0.69, -0.56, 0.185], [0, 0.49, -0.83, 0.155], [0, 0.28, -1.10, 0.125],
    [0, 0.125, -1.40, 0.098], [0, 0.085, -1.72, 0.074], [0, 0.058, -2.02, 0.05], [0, 0.035, -2.28, 0.022]];
  // 右腿：髖（大腿的轉軸）、跗關節（往後折的「膝蓋」）、腳掌、前三趾的趾根
  var HP = [0.15, 0.76, 0.03], KN = [0.17, 0.40, -0.13], FT = [0.17, 0.065, 0.0], TO = [0.17, 0.035, 0.03];
  /* 頭部座標：原點在頭頸關節，h(側, 上, 前)。頭與眼珠先照這個尺寸雕，雕完再以頭頸關節為中心放大 HS 倍（hs = 放大後的位置） */
  var HS = 1.4;
  function h(x, u, f) { return [x, HJ[1] + u, HJ[2] + f]; }
  function hc(x, u, f, r) { return [x, HJ[1] + u, HJ[2] + f, r]; }
  function hs(x, u, f) { return [x * HS, HJ[1] + u * HS, HJ[2] + f * HS]; }
  function scaleHead(geo) {
    var p = geo.attributes.position.array;
    for (var i = 0; i < p.length; i += 3) { p[i] *= HS; p[i + 1] = HJ[1] + (p[i + 1] - HJ[1]) * HS; p[i + 2] = HJ[2] + (p[i + 2] - HJ[2]) * HS; }
  }
  var EYE = [0.04, 0.043, 0.107], EYE_R = 0.0215;

  /* ---------- 翅膀：靜止姿勢是完全展開的水平翼面；收合、半張都由動畫轉骨頭得到（做法同古龍） ----------
   * 翼面內角度 θ（度）：0 = 往外、+90 = 往前、-90 = 往後。h = 肱骨、f = 前臂、k = 三根指骨 */
  var WING = { root: [0.215, 1.06, 0.12], lh: 0.27, lf: 0.31, lk: [0.54, 0.47, 0.38] };
  var REST = { h: -12, f: 22, k: [-6, -46, -88] };
  var FOLD = { h: -62, f: 118, k: [-56, -74, -90] };   // 收合：肱骨往後下、前臂折回肩膀、三根指骨往後下方攏成一把扇子
  var FROLL = -1.3;                                 // 收合時整片翼面繞身體長軸往下翻、貼著身側（弧度；正值 = 往上舉）
  function wingGeo(s) {
    var R0 = [s * WING.root[0], WING.root[1], WING.root[2]];
    var dir = function (deg) { var a = deg * D2R; return [s * Math.cos(a), 0, Math.sin(a)]; };
    var E = add(R0, dir(REST.h), WING.lh), W = add(E, dir(REST.f), WING.lf);
    var T = REST.k.map(function (a, i) { return add(W, dir(a), WING.lk[i]); });
    return { R0: R0, E: E, W: W, T: T, H: [s * 0.21, 0.9, -0.26] };
  }

  /* 骨架（身體、頭、腳、眼珠四個模型共用同一份，蒙皮索引才對得上） */
  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('body', 'root', BODY)
      .bone('chest', 'body', CHEST)
      .bone('neck1', 'chest', NK[0].slice(0, 3))
      .bone('ruff1', 'neck1', NK[0].slice(0, 3))             // 下半圈頸羽（葉骨，只拿來縮放）
      .bone('neck2', 'neck1', NK[1].slice(0, 3))
      .bone('ruff2', 'neck2', NK[1].slice(0, 3))             // 上半圈頸羽
      .bone('neck3', 'neck2', NK[2].slice(0, 3))
      .bone('head', 'neck3', HJ)
      .bone('jaw', 'head', hs(0, -0.008, 0.12))
      .bone('comb', 'head', hs(0, 0.085, 0.05))
      .bone('wat', 'jaw', hs(0, -0.04, 0.125));
    for (var i = 1; i <= 6; i++) M.bone('tail' + i, i === 1 ? 'body' : 'tail' + (i - 1), TP[i].slice(0, 3));
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', g = wingGeo(s);
      M.bone('hp' + k, 'body', sx(HP, s)).bone('kn' + k, 'hp' + k, sx(KN, s)).bone('ft' + k, 'kn' + k, sx(FT, s)).bone('to' + k, 'ft' + k, sx(TO, s))
        .bone('wg' + k, 'chest', g.R0).bone('we' + k, 'wg' + k, g.E);
      for (var f = 1; f <= 3; f++) M.bone('wf' + f + k, 'we' + k, g.W);
    });
    return M;
  }

  /* ---------- 顏色（線性）與材質 ---------- */
  var C = {
    ink: SG.lin(0x0d1311), green: SG.lin(0x143424), teal: SG.lin(0x114238), bronze: SG.lin(0x7a5720), gold: SG.lin(0xb98a32), rust: SG.lin(0x6e3216),
    olive: SG.lin(0x4c5529), ochre: SG.lin(0x857235), band: SG.lin(0x1c2114), belly: SG.lin(0xa8975f),
    leg: SG.lin(0x9a7c36), legDk: SG.lin(0x54411f), red: SG.lin(0xa81d17), redDk: SG.lin(0x5c0f10), redLt: SG.lin(0xc93c2b),
    beak: SG.lin(0xc4a55c), beakTip: SG.lin(0x3a2c1b), horn: SG.lin(0xb7a580), hornDk: SG.lin(0x3b3026)
  };
  function mats(M) {
    return M.mat('plume', { color: C.ink, rough: 0.5, metal: 0.22, det: 1, amt: 0.22, sheen: 0.12 })
      .mat('hackle', { color: C.green, rough: 0.4, metal: 0.38, det: 1, amt: 0.16, sheen: 0.15 })
      .mat('scale', { color: C.olive, rough: 0.5, det: 2, amt: 0.8, sheen: 0.05 })
      .mat('leg', { color: C.leg, rough: 0.55, det: 2, amt: 0.6 })
      .mat('claw', { color: SG.lin(0x1c1814), rough: 0.3 })
      .mat('horn', { color: C.horn, rough: 0.42 })
      .mat('comb', { color: C.red, rough: 0.52, sheen: 0.25 })
      .mat('beak', { color: C.beak, rough: 0.34 })
      .mat('mouth', { color: SG.lin(0x4a0d10), rough: 0.5 })
      .mat('tongue', { color: SG.lin(0x9a3a36), rough: 0.4 })
      .mat('eye', { color: [1.0, 0.5, 0.06], rough: 0.1, emis: 1.5 })
      .mat('memb', { color: SG.lin(0x5b4a2b), rough: 0.7, det: 1, amt: 0.6, sheen: 0.1 })
      .mat('membEdge', { color: SG.lin(0x7d3a22), rough: 0.64, det: 1, amt: 0.5, sheen: 0.14, emis: 0.02 })
      .mat('finger', { color: SG.lin(0x7a6c38), rough: 0.5 });
  }

  /* 蛇尾中心線上最近的一點：TQ.s = 由尾根算起的弧長、TQ.cos = 這一點在「腹面」的程度（1 = 正下方、-1 = 正背面） */
  var TS = [0], TQ = { s: 0, cos: 0 };
  (function () { for (var i = 0; i < TP.length - 1; i++) TS.push(TS[i] + Math.hypot(TP[i + 1][1] - TP[i][1], TP[i + 1][2] - TP[i][2])); })();
  function tq(x, y, z) {
    var best = 1e9, bi = 0, bt = 0, i, a, b, dy, dz, t;
    for (i = 0; i < TP.length - 1; i++) {
      a = TP[i]; b = TP[i + 1]; dy = b[1] - a[1]; dz = b[2] - a[2];
      t = ((y - a[1]) * dy + (z - a[2]) * dz) / (dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
      var py = a[1] + dy * t - y, pz = a[2] + dz * t - z, d = py * py + pz * pz;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    a = TP[bi]; b = TP[bi + 1]; dy = b[1] - a[1]; dz = b[2] - a[2];
    var l = Math.sqrt(dy * dy + dz * dz), ty = dy / l, tz = dz / l, qy = y - (a[1] + dy * bt), qz = z - (a[2] + dz * bt);
    TQ.s = TS[bi] + l * bt;
    TQ.cos = -(qy * -tz + qz * ty) / (Math.sqrt(x * x + qy * qy + qz * qz) + 1e-6);
    return TQ;
  }
  /* 弧長 s 處的中心線：位置、往尾端的切線、半徑、骨頭 */
  function tailAt(s) {
    for (var i = 0; i < TP.length - 2 && s > TS[i + 1]; i++);
    var a = TP[i], b = TP[i + 1], l = TS[i + 1] - TS[i], t = clamp((s - TS[i]) / l, 0, 1);
    return { y: lerp(a[1], b[1], t), z: lerp(a[2], b[2], t), r: lerp(a[3], b[3], t), ty: (b[1] - a[1]) / l, tz: (b[2] - a[2]) / l, bone: i ? 'tail' + i : 'body' };
  }

  /* 蛇鱗：橄欖綠與赭黃交雜、一道道深色橫帶；腹面是較淺的橫向腹鱗（接縫較暗） */
  var TMP = [0, 0, 0];
  function scaleCol(x, y, z, out) {
    tq(x, y, z);
    var n = N3(x * 6 + 2, y * 6, z * 6) * 0.5 + 0.5, n2 = N3(x * 17, y * 17 + 3, z * 17);
    mix3(C.olive, C.ochre, clamp(n * 1.4 - 0.2 + n2 * 0.15, 0, 1), out);
    var band = sm(0.05, 0.5, Math.sin(TQ.s * 20 + n2 * 1.3 + Math.abs(x) * 7));
    mix3(out, C.band, band * 0.78 * (1 - sm(0.25, 0.7, TQ.cos)), out);
    var ven = sm(0.35, 0.75, TQ.cos);
    if (ven > 0) {
      var f = fract(TQ.s * 15), seam = 1 - sm(0, 0.14, Math.min(f, 1 - f)), k = 1 - 0.45 * seam;
      out[0] += (C.belly[0] * k - out[0]) * ven; out[1] += (C.belly[1] * k - out[1]) * ven; out[2] += (C.belly[2] * k - out[2]) * ven;
    }
  }
  /* 身體的羽色：墨綠近黑、帶一點藍綠的光澤；背上夾著鏽紅與青銅色 */
  function plumeBase(x, y, z, out) {
    var n = N3(x * 7 + 3, y * 7, z * 7) * 0.5 + 0.5, n2 = N3(x * 23, y * 23 + 5, z * 23) * 0.5 + 0.5;
    mix3(C.ink, C.green, clamp(n * 1.5 - 0.25, 0, 1), out);
    mix3(out, C.teal, sm(0.55, 0.85, n2) * 0.45, out);
    mix3(out, C.rust, sm(0.92, 1.06, y) * sm(0.3, -0.1, z) * sm(0.35, 0.7, n2) * 0.6, out);
    mix3(out, C.bronze, sm(0.78, 0.95, n) * 0.2, out);
    return n;
  }
  /* 往後漸漸變成蛇鱗的顏色 */
  function plumeCol(x, y, z, out) {
    var n = plumeBase(x, y, z, out), tr = sm(-0.16, -0.46, z + (n - 0.5) * 0.14);
    if (tr > 0) { scaleCol(x, y, z, TMP); mix3(out, TMP, tr, out); }
  }
  function neckCol(x, y, z, out) {
    var n = N3(x * 30, y * 9, z * 30) * 0.5 + 0.5;
    mix3(C.ink, C.green, 0.2 + 0.6 * n, out);
  }
  /* 一根披針狀的羽毛：羽根墨黑 → 墨綠／藍綠 → 後半截青銅、羽尖帶金（warm > 0 = 尾根的蓑羽，偏鏽紅）；v = 每根不同的亂數 */
  function quillCol(base, L, warm, v) {
    v = v || 0;
    return function (x, y, z, out) {
      var dx = x - base[0], dy = y - base[1], dz = z - base[2], k = clamp(Math.sqrt(dx * dx + dy * dy + dz * dz) / L, 0, 1);
      var n = N3(x * 40 + 7, y * 12, z * 40) * 0.5 + 0.5;
      mix3(C.ink, v > 0.5 ? C.teal : C.green, sm(0.05, 0.4, k) * (0.7 + 0.3 * n), out);
      mix3(out, warm ? C.rust : C.bronze, sm(0.42 - 0.12 * v, 0.85, k) * (warm ? 0.9 : 0.55 + 0.4 * v), out);
      mix3(out, warm ? C.bronze : C.gold, sm(0.72, 1.0, k) * (0.3 + 0.35 * v), out);
    };
  }
  /* 雞冠、肉垂、臉皮：鮮紅帶暗紅的斑駁 */
  function redCol(x, y, z, out) {
    var n = N3(x * 38 + 1, y * 38, z * 38) * 0.5 + 0.5;
    mix3(C.red, C.redDk, sm(0.35, 0.9, n) * 0.6, out);
    mix3(out, C.redLt, sm(0.6, 0.2, n) * 0.35, out);
  }
  /* 腳：黃褐色的鱗板，關節與趾端較深 */
  function legCol(x, y, z, out) {
    var n = N3(x * 30 + 5, y * 30, z * 30) * 0.5 + 0.5;
    mix3(C.leg, C.legDk, clamp(clamp(n * 1.3 - 0.3, 0, 1) * 0.7 + sm(0.09, 0.0, y) * 0.35, 0, 1), out);
  }
  /* 角質（喙、距、骨刺）：基部的顏色 → 尖端的顏色 */
  function hornCol(base, L, c0, c1) {
    return function (x, y, z, out) {
      var dx = x - base[0], dy = y - base[1], dz = z - base[2];
      mix3(c0, c1, Math.pow(clamp(Math.sqrt(dx * dx + dy * dy + dz * dz) / L, 0, 1), 1.5), out);
    };
  }

  /* 由 o 沿單位向量 d 往前走，回傳碰到距離場表面的點（用來把羽毛貼在身體表面） */
  function hit(T, o, d, maxT) {
    var t = 0;
    for (var i = 0; i < 90 && t < maxT; i++) {
      var v = T.dist(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
      if (v < 0.002) break;
      t += Math.max(v * 0.8, 0.003);
    }
    return add(o, d, t);
  }
  /* 一圈披針狀的長羽：以 c 為圓心、(e1, e2) 為平面排一圈，每根貼著 T 的表面往 down 的方向垂下 L 公尺，羽尖翹離表面 lift */
  function ring(M, T, c, down, e1, e2, n, L, ra, lift, off, o, skip) {
    for (var i = 0; i < n; i++) {
      var a = (i + off) / n * TAU, rd = add(mul(e1, Math.cos(a)), e2, Math.sin(a));
      if (skip && skip(rd)) continue;
      var hv = hash(i * 7.13 + n + L * 31), l = L * (0.82 + 0.36 * hv), back = mul(rd, -1);
      var p0 = hit(T, add(c, rd, 0.8), back, 0.8);
      var p1 = hit(T, add(add(c, down, l * 0.5), rd, 0.8), back, 0.8);
      var p2 = hit(T, add(add(c, down, l), rd, 0.8), back, 0.8);
      var A = add(p0, rd, -ra * 0.45), Bm = add(p1, rd, ra * 0.2 + lift * 0.5), Ct = add(p2, rd, lift);
      M.add(P.chain([pr(A, ra), pr(Bm, ra * 0.82), pr(Ct, 0.006)]), opt(o, { color: quillCol(A, l, o.warm, hash(i * 3.71 + L * 17)) }));
    }
  }

  /* ==================================================================== 身體 */
  function buildBody() {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.019, soft: 0.05, matSoft: 0.012, aoScale: 0.13, aoAmt: 0.95, dispMax: 0.02 })));
    var T = new SG.SDF.Model({});                         // 只放軀幹、脖子、尾巴：拿來投影貼身的羽毛
    var fluff = function (x, y, z) { return N3(x * 11, y * 11, z * 11) * 0.007 + N3(x * 34, y * 34, z * 34) * 0.004; };
    var pl = function (bone, k, extra) { return opt({ bone: bone, mat: 'plume', k: k || 0, color: plumeCol, disp: fluff }, extra); };
    var torso = function (prim, o) { M.add(prim, o); T.add(prim, { k: o.k }); };
    var i;

    // ---- 軀幹：鬥雞的站姿，胸挺得高、背往尾巴斜下去 ----
    torso(P.ellipsoid([0, 0.86, -0.02], [0.245, 0.265, 0.41], [-0.3, 0, 0]), pl('body', 0));
    torso(P.ellipsoid([0, 0.94, 0.21], [0.225, 0.25, 0.215]), pl('chest', 0.12));                  // 飽滿的胸
    torso(P.ellipsoid([0, 1.03, 0.04], [0.2, 0.115, 0.27], [-0.25, 0, 0]), pl('chest', 0.1));       // 肩背
    torso(P.ellipsoid([0, 0.79, -0.33], [0.21, 0.21, 0.26]), pl('body', 0.12));                    // 臀：接蛇尾
    torso(P.ellipsoid([0, 0.68, -0.08], [0.17, 0.13, 0.3]), pl('body', 0.1));                      // 腹
    // ---- 脖子：幾乎直立，上段微微前探 ----
    var nk = function (bone, k) { return { bone: bone, mat: 'hackle', k: k, color: neckCol, disp: fluff, soft: 0.06 }; };
    torso(P.cone([0, 0.97, 0.2], NK[0], 0.19, NK[0][3]), pl('chest', 0.1));
    torso(P.cone(NK[0], NK[1], NK[0][3], NK[1][3]), nk('neck1', 0.06));
    torso(P.cone(NK[1], NK[2], NK[1][3], NK[2][3]), nk('neck2', 0.05));
    torso(P.cone(NK[2], NK[3], NK[2][3], NK[3][3]), nk('neck3', 0.05));
    // ---- 蛇尾：一節一骨，越往後越細 ----
    var scaly = kit.bumpy(13, 0.005, 2);
    for (i = 0; i < TP.length - 1; i++)
      torso(P.cone(TP[i], TP[i + 1], TP[i][3], TP[i + 1][3]), { bone: i ? 'tail' + i : 'body', mat: 'scale', color: scaleCol, disp: scaly, k: i ? 0.06 : 0.14, soft: 0.11 });

    // ---- 大腿：覆羽的「褲子」，下緣一圈羽尖蓋住跗關節（跗蹠與腳在細格點的模型裡） ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', H0 = sx(HP, s), K0 = sx(KN, s), ax = unit(sub(K0, H0));
      var th = function (kk, extra) { return opt({ bone: 'hp' + k, mat: 'plume', k: kk, color: plumeBase, disp: fluff, soft: 0.04 }, extra); };
      M.add(P.cone(add(H0, ax, 0.02), add(K0, ax, -0.04), 0.125, 0.052), th(0.08));
      M.add(P.ellipsoid([s * 0.17, 0.64, -0.03], [0.095, 0.15, 0.115], [0.42, 0, 0]), th(0.06));           // 腿肌
      var e1 = [1, 0, 0], e2 = cross(ax, e1), c0 = add(H0, ax, 0.27), c1 = add(K0, ax, 0.03);
      for (var j = 0; j < 6; j++) {
        var a = (j + 0.5) / 6 * TAU, rd = add(mul(e1, Math.cos(a)), e2, Math.sin(a));
        var A = add(c0, rd, 0.05), Bt = add(c1, rd, 0.068);
        M.add(P.cone(A, Bt, 0.03, 0.006), th(0.02, { color: quillCol(A, 0.13, 0) }));
      }
    });

    // ---- 頸羽：四圈披針狀的長羽，由後腦一路披到肩膀與胸口（先放下面的，上面的蓋在上面） ----
    var NP = [[0, 0.97, 0.2]].concat(NK), NL = [0];
    for (i = 0; i < NP.length - 1; i++) NL.push(NL[i] + len(sub(NP[i + 1], NP[i])));
    var neckAt = function (t) {
      var s = t * NL[NL.length - 1];
      for (var q = 0; q < NP.length - 2 && s > NL[q + 1]; q++);
      var a = NP[q], b = NP[q + 1];
      return { p: lerp3(a, b, clamp((s - NL[q]) / (NL[q + 1] - NL[q]), 0, 1)), t: unit(sub(b, a)) };
    };
    // [沿脖子的位置 0 根 → 1 頭, 根數, 長度, 羽根粗細, 羽尖翹起, 骨頭]
    [[0.18, 11, 0.31, 0.044, 0.03, 'ruff1'], [0.42, 10, 0.26, 0.04, 0.03, 'ruff1'], [0.66, 9, 0.21, 0.035, 0.028, 'ruff2'], [0.88, 8, 0.16, 0.03, 0.024, 'ruff2']].forEach(function (R, ri) {
      var q = neckAt(R[0]), e1 = [1, 0, 0], e2 = cross(q.t, e1);
      ring(M, T, q.p, mul(q.t, -1), e1, e2, R[1], R[2], R[3], R[4], ri * 0.5, { bone: R[5], mat: 'hackle', k: 0.012, soft: 0.03 },
        ri === 3 ? function (rd) { return rd[2] > 0.55; } : null);                                   // 最上面一圈：喉嚨前面留給肉垂
    });
    // ---- 尾根的蓑羽：一圈鏽紅色的長羽蓋住羽毛與鱗片的交界 ----
    var tt = unit(sub(TP[1], TP[0])), tc = add(TP[0], tt, 0.1);
    ring(M, T, tc, tt, [1, 0, 0], cross(tt, [1, 0, 0]), 11, 0.3, 0.04, 0.026, 0.25, { bone: 'body', mat: 'plume', k: 0.014, soft: 0.05, warm: 1 });
    ring(M, T, add(tc, tt, -0.14), tt, [1, 0, 0], cross(tt, [1, 0, 0]), 9, 0.22, 0.037, 0.022, 0.7, { bone: 'body', mat: 'plume', k: 0.014, soft: 0.05, warm: 1 },
      function (rd) { return rd[1] < -0.2; });

    // ---- 尾巴背上的一排骨棘，越往後越小；尾端一小撮骨刺 ----
    var total = TS[TS.length - 1];
    for (var s0 = 0.44; s0 < total - 0.16; s0 += 0.17) {
      var q = tailAt(s0), up = [0, -q.tz, q.ty], hgt = 0.11 * (1 - s0 / total) + 0.03;
      var base = [0, q.y + up[1] * q.r * 0.8, q.z + up[2] * q.r * 0.8], dir = unit([0, up[1] * 0.72 + q.ty * 0.7, up[2] * 0.72 + q.tz * 0.7]);
      M.add(P.cone(base, add(base, dir, q.r * 0.2 + hgt), Math.max(0.018, hgt * 0.34), 0.004), { bone: q.bone, mat: 'horn', color: hornCol(base, hgt + 0.03, C.hornDk, C.horn), k: 0.02, soft: 0.05 });
    }
    var tip = TP[7];
    [[0, 0.008, -0.17, 0.02], [0.075, 0.012, -0.11, 0.015], [-0.075, 0.012, -0.11, 0.015], [0, 0.06, -0.09, 0.013]].forEach(function (d) {
      M.add(P.cone(tip, add(tip, [d[0], d[1], d[2]]), d[3], 0.003), { bone: 'tail6', mat: 'horn', color: hornCol(tip, 0.16, C.hornDk, C.horn), k: 0.012, soft: 0.04 });
    });

    // ---- 翼臂：肱骨、前臂、腕關節、拇指爪（指骨與翼膜是薄片） ----
    var G = {}, armCol = function (x, y, z, out) {
      mix3(C.olive, C.ochre, N3(x * 9 + 4, y * 9, z * 9) * 0.5 + 0.5, out);
      mix3(out, C.band, sm(0.55, 0.9, N3(x * 23, y * 23, z * 23) * 0.5 + 0.5) * 0.5, out);
    };
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', g = G[s] = wingGeo(s);
      var arm = function (bone, kk) { return { bone: bone, mat: 'scale', color: armCol, k: kk, soft: 0.02 }; };
      M.add(P.sphere(g.R0, 0.06), { bone: 'wg' + k, mat: 'plume', color: plumeBase, k: 0.07, soft: 0.03 });
      M.add(P.cone(g.R0, g.E, 0.042, 0.032), arm('wg' + k, 0.03));
      M.add(P.sphere(g.E, 0.035), arm('we' + k, 0.02));
      M.add(P.cone(g.E, g.W, 0.032, 0.027), arm('we' + k, 0.02));
      M.add(P.sphere(g.W, 0.033), arm('we' + k, 0.02));
      var c0 = add(g.W, [s * 0.006, 0.006, 0.05]);
      M.add(P.cone(c0, add(g.W, [s * 0.012, -0.012, 0.125]), 0.019, 0.004), { bone: 'we' + k, mat: 'claw', k: 0.012, soft: 0.02 });
    });

    // ---- 翼膜與指骨（薄片，最後合併成一個網格） ----
    [-1, 1].forEach(function (s) { membrane(M, s, G[s]); });
    [-1, 1].forEach(function (s) { for (var f = 0; f < 3; f++) fingerTube(M, s, G[s], f); });
    var sheetTris = mergeSheets(M);
    M.build();
    M.stats.sheetTris = sheetTris;
    return M;
  }

  /* ==================================================================== 頭 */
  function buildHead() {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.0082, soft: 0.012, matSoft: 0.004, aoScale: 0.035, aoAmt: 0.9, dispMax: 0.006 })));
    var o = function (mat, k, extra) { return opt({ bone: 'head', mat: mat, k: k || 0 }, extra); };
    var pebble = function (x, y, z) { return N3(x * 95, y * 95, z * 95) * 0.002 + N3(x * 38, y * 38, z * 38) * 0.0016; };
    var down = function (x, y, z) { return N3(x * 60, y * 60, z * 60) * 0.0025; };
    var red = function (k, extra) { return opt({ bone: 'head', mat: 'comb', k: k, color: redCol, disp: pebble }, extra); };
    var crown = function (x, y, z, out) { var n = N3(x * 45, y * 45, z * 45) * 0.5 + 0.5; mix3(C.green, C.bronze, 0.15 + 0.5 * n, out); };
    var browCol = function (x, y, z, out) { mix3(C.ink, C.green, 0.3, out); };

    // 顱骨（頭頂與後腦覆羽）、紅色的裸臉、喉嚨
    H.add(P.ellipsoid(h(0, 0.04, 0.05), [0.066, 0.064, 0.082]), o('hackle', 0, { color: crown, disp: down }));
    H.add(P.ellipsoid(h(0, 0.022, 0.118), [0.047, 0.05, 0.06]), red(0.02));
    H.add(P.ellipsoid(h(0, -0.028, 0.09), [0.04, 0.036, 0.052]), red(0.02));
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid(h(s * 0.04, 0.004, 0.09), [0.025, 0.03, 0.04]), red(0.015));                                  // 臉頰
      H.add(P.ellipsoid(h(s * 0.061, -0.004, 0.042), [0.009, 0.021, 0.016], [0, 0, s * 0.2]), red(0.008));            // 耳垂
      H.add(P.ellipsoid(h(s * 0.048, 0.066, 0.1), [0.028, 0.014, 0.052], [0.44, -s * 0.3, 0]), o('plume', 0.012, { color: browCol }));   // 眉骨：壓在眼睛上，往喙的方向斜下去
    });
    // 眼窩（眼珠在更細的模型裡）
    [-1, 1].forEach(function (s) {
      H.add(P.sphere(h(s * EYE[0], EYE[1], EYE[2]), EYE_R + 0.002), { bone: 'head', mat: 'comb', sub: true, k: 0.005, noSkin: true, color: function (x, y, z, out) { mix3(C.redDk, C.ink, 0.4, out); } });
    });
    // 喙：上喙粗而下鉤，鉤尖蓋過下喙；下喙掛在下顎骨上。靜止姿勢是微張的（兩片之間留一道縫，張嘴時才不會拉出一片膜）
    var ub = h(0, 0.03, 0.16), lb = h(0, -0.03, 0.15);
    H.add(P.chain([hc(0, 0.03, 0.16, 0.036), hc(0, 0.026, 0.215, 0.029), hc(0, 0.01, 0.262, 0.019), hc(0, -0.014, 0.29, 0.009), hc(0, -0.036, 0.295, 0.003)]),
      o('beak', 0.006, { color: hornCol(ub, 0.16, C.beak, C.beakTip) }));
    H.add(P.chain([hc(0, 0.052, 0.15, 0.014), hc(0, 0.05, 0.21, 0.011), hc(0, 0.03, 0.262, 0.006)]), o('beak', 0.01, { color: hornCol(ub, 0.16, C.beak, C.beakTip) }));   // 喙脊
    H.add(P.chain([hc(0, -0.03, 0.15, 0.024), hc(0, -0.044, 0.205, 0.018), hc(0, -0.052, 0.25, 0.007)]),
      { bone: 'jaw', mat: 'beak', k: 0.004, color: hornCol(lb, 0.11, C.beak, C.beakTip) });
    H.add(P.ellipsoid(h(0, -0.012, 0.165), [0.022, 0.014, 0.03]), o('mouth', 0.004));                                   // 口腔深處
    H.add(P.cone(h(0, -0.028, 0.17), h(0, -0.034, 0.226), 0.0095, 0.0045), { bone: 'jaw', mat: 'tongue', k: 0.003 });
    // 雞冠：一片直立的肉質薄板（前低後高），上緣五個往後倒的尖齒，最後一瓣懸在後腦上方
    var cbCol = function (x, y, z, out) { redCol(x, y, z, out); mix3(out, C.redLt, sm(HJ[1] + 0.12, HJ[1] + 0.2, y) * 0.4, out); };
    var cb = function (k) { return { bone: 'comb', mat: 'comb', k: k, color: cbCol, disp: pebble }; };
    H.add(P.ellipsoid(h(0, 0.092, 0.04), [0.0135, 0.04, 0.125], [0.2, 0, 0]), cb(0.008));
    // [前後位置, 齒根高度, 齒長, 往後倒的角度]：每個齒是前後兩根圓錐併成的三角片
    [[0.148, 0.072, 0.052, 0.1], [0.105, 0.096, 0.08, 0.22], [0.058, 0.112, 0.096, 0.36], [0.01, 0.118, 0.098, 0.52], [-0.038, 0.112, 0.086, 0.7]].forEach(function (q) {
      var bs = h(0, q[1], q[0]), tip = h(0, q[1] + q[2] * Math.cos(q[3]), q[0] - q[2] * Math.sin(q[3]));
      H.add(P.cone(add(bs, [0, 0, 0.017]), tip, 0.0135, 0.0035), cb(0.004));
      H.add(P.cone(add(bs, [0, 0, -0.017]), tip, 0.0135, 0.0035), cb(0.004));
    });
    H.add(P.ellipsoid(h(0, 0.092, -0.1), [0.0125, 0.036, 0.05], [-0.5, 0, 0]), cb(0.012));
    // 肉垂：兩片，掛在下顎底下
    [-1, 1].forEach(function (s) {
      H.add(P.ellipsoid(h(s * 0.022, -0.098, 0.125), [0.014, 0.064, 0.04], [0.1, 0, -s * 0.1]), { bone: 'wat', mat: 'comb', k: 0.01, color: redCol, disp: pebble });
    });
    // 後腦的一圈短頸羽：蓋住頭與脖子兩個模型的交界
    for (var j = 0; j < 9; j++) {
      var a = (j - 4) / 4 * 2.2, d = [Math.sin(a), 0, -Math.cos(a)];
      var A = h(d[0] * 0.05, 0.018, 0.035 + d[2] * 0.06), B = add(A, [d[0] * 0.03, -0.115, d[2] * 0.035 - 0.025]);
      H.add(P.cone(A, B, 0.023, 0.005), o('hackle', 0.008, { color: quillCol(A, 0.12, 0) }));
    }
    H.build();
    scaleHead(H.geometry);
    return H;
  }

  /* ==================================================================== 眼珠 */
  /* 橘黃色的虹膜（發光）、小而圓的瞳孔、外圈一道深色的邊；顏色直接算在頂點上，所以格點要夠細 */
  function buildEyes() {
    var E = mats(rig(new SG.SDF.Model({ cell: 0.0052, fixed: true, soft: 0.01, matSoft: 0.002, aoScale: 0.012, aoAmt: 0.4, dispMax: 0.001 })));
    var cIn = [1.0, 0.6, 0.1], cOut = [0.92, 0.25, 0.03], cRim = [0.05, 0.02, 0.01];
    [-1, 1].forEach(function (s) {
      var c = h(s * EYE[0], EYE[1], EYE[2]), pd = unit([s * 0.9, 0.02, 0.43]);
      E.add(P.sphere(c, EYE_R), { bone: 'head', mat: 'eye', color: function (x, y, z, out) {
        var dx = x - c[0], dy = y - c[1], dz = z - c[2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, cs = (dx * pd[0] + dy * pd[1] + dz * pd[2]) / l;
        mix3(cIn, cOut, sm(0.95, 0.55, cs), out);
        mix3(out, cRim, sm(0.5, 0.3, cs), out);
        mix3(out, [0, 0, 0], sm(0.922, 0.944, cs), out);
      } });
    });
    E.build();
    scaleHead(E.geometry);
    return E;
  }

  /* ==================================================================== 腳 */
  function buildFeet() {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.0105, soft: 0.012, matSoft: 0.004, aoScale: 0.03, aoAmt: 0.9, dispMax: 0.005 })));
    // 跗蹠正面一片片橫向的鱗板
    var scute = function (x, y, z) { return (sm(0.1, 0.9, Math.abs(fract(y * 19) - 0.5) * 2) - 0.5) * 0.006 * sm(-0.02, 0.02, z + 0.06 - (0.4 - y) * 0.38) + N3(x * 70, y * 70, z * 70) * 0.0012; };
    var knob = function (x, y, z) { return N3(x * 80, y * 80, z * 80) * 0.0018; };
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', K0 = sx(KN, s), F0 = sx(FT, s), T0 = sx(TO, s), ax = unit(sub(F0, K0));
      var lg = function (bone, kk, extra) { return opt({ bone: bone, mat: 'leg', k: kk, color: legCol, disp: knob }, extra); };
      F.add(P.cone(add(K0, ax, -0.04), F0, 0.044, 0.038), lg('kn' + k, 0, { disp: scute }));                       // 跗蹠
      F.add(P.sphere(K0, 0.052), lg('kn' + k, 0.02));                                                              // 跗關節
      var sp0 = [s * 0.156, 0.19, -0.05];
      F.add(P.cone(sp0, [s * 0.095, 0.245, -0.15], 0.022, 0.003), { bone: 'kn' + k, mat: 'horn', k: 0.008, color: hornCol(sp0, 0.12, C.legDk, C.horn) });   // 距：往內後上方翹
      F.add(P.ellipsoid([F0[0], 0.047, 0.0], [0.048, 0.038, 0.055]), lg('ft' + k, 0.015));                          // 腳掌
      // 前三趾（外、中、內）：三節 + 彎爪
      [[-0.5, 0.16], [0, 0.21], [0.5, 0.165]].forEach(function (q) {
        var a = q[0] * s, L = q[1], d = [Math.sin(a), 0, Math.cos(a)], b0 = add(T0, d, 0.015);
        var p1 = add(b0, d, L * 0.42), p2 = add(b0, d, L * 0.76), p3 = add(b0, d, L);
        b0[1] = 0.038; p1[1] = 0.032; p2[1] = 0.027; p3[1] = 0.023;
        F.add(P.chain([pr(b0, 0.026), pr(p1, 0.022), pr(p2, 0.019), pr(p3, 0.0155)]), lg('to' + k, 0.008));
        F.add(P.sphere(p1, 0.0245), lg('to' + k, 0.006)); F.add(P.sphere(p2, 0.021), lg('to' + k, 0.006));         // 趾節
        F.add(P.chain([pr(p3, 0.014), pr(add(add(p3, d, 0.036), [0, 0.005, 0]), 0.0105), pr(add(add(p3, d, 0.074), [0, -0.018, 0]), 0.0025)]), { bone: 'to' + k, mat: 'claw', k: 0.004 });
      });
      // 後趾：往內後方
      var hd = unit([-s * 0.3, 0, -1]), h0 = add(F0, hd, 0.025), h1 = add(F0, hd, 0.085);
      h0[1] = 0.04; h1[1] = 0.022;
      F.add(P.cone(h0, h1, 0.023, 0.016), lg('ft' + k, 0.008));
      F.add(P.chain([pr(h1, 0.014), pr(add(add(h1, hd, 0.03), [0, 0.005, 0]), 0.01), pr(add(add(h1, hd, 0.058), [0, -0.015, 0]), 0.0025)]), { bone: 'ft' + k, mat: 'claw', k: 0.004 });
    });
    F.build();
    return F;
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

  var def = kit.define('cockatrice', {
    height: 1.6,
    // 命中球：第一顆（身體）是鎖定瞄準點；胸、脖子、頭、尾巴前段、兩條腿
    hit: [['body', 0.36, [0, 0.04, 0.06]], ['chest', 0.27, [0, 0.02, 0.1]], ['neck2', 0.16, [0, 0.02, 0]], ['head', 0.17, [0, 0.05, 0.13]],
      ['tail1', 0.21, [0, -0.1, -0.135]], ['tail2', 0.17, [0, -0.105, -0.135]], ['tail3', 0.14, [0, -0.08, -0.15]], ['tail4', 0.11, [0, -0.02, -0.16]], ['tail5', 0.09, [0, -0.013, -0.15]],
      ['knL', 0.1, [0, -0.12, 0.05]], ['knR', 0.1, [0, -0.12, 0.05]]],
    stride: 1.5,
    faceCam: 0.4,
    mass: 1.6,
    margin: 3.0,
    dieDur: 1.9,
    actEvery: [6, 10],
    actDur: 2.4,
    actHit: 0.4,
    /* 掛點：兩眼之間（石化凝視由這裡發出）、喙尖、胸口、尾端 */
    anchors: {
      eyes: ['head', [0, EYE[1] * HS, (EYE[2] + 0.02) * HS]],
      beak: ['head', [0, -0.03 * HS, 0.29 * HS]],
      chest: ['chest', [0, 0.0, 0.27]],
      tail: ['tail6', [0, -0.02, -0.36]]
    },

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var M = buildBody(); lap('body');
      var H = buildHead(); lap('head');
      var E = buildEyes(); lap('eyes');
      var F = buildFeet(); lap('feet');
      var body = M.stats.tris, sheetTris = M.stats.sheetTris;
      M.geometry = merge([M.geometry, H.geometry, E.geometry, F.geometry]);
      var tris = M.geometry.index.count / 3;
      M.stats = { verts: M.geometry.attributes.position.count, tris: tris, body: body, head: H.stats.tris, eyes: E.stats.tris, feet: F.stats.tris, sheetTris: sheetTris, totalTris: tris + sheetTris };
      def.model = M;
    },

    spawn: function () {
      var memb = SG.cmat.make({ detA: 'leather', scaleA: 2.6, bumpA: 0.003, env: 0.5, rim: [0.05, 0.04, 0.035, 3.5] });
      var inst = kit.instance(def.model, { detA: 'feather', detB: 'scales', scaleA: 5.5, scaleB: 6.5, bumpA: 0.001, bumpB: 0.004, rim: [0.05, 0.065, 0.09, 3.2] }, [memb]);
      inst.bones.wgL.rotation.order = 'ZXY';       // 翼根：先在翼面內掃動，再繞身體長軸翻起
      inst.bones.wgR.rotation.order = 'ZXY';
      return inst;
    },

    /* 平常啼叫的那一刻：眼睛亮一下 */
    onAct: function (m) {
      if (!SG.fx || !m.inst) return;
      var p = kit.anchor(def, m.inst, 'eyes', AV);
      SG.fx.glow(p.x, p.y, p.z, 0.25, 1.5, 0.4, [2.2, 1.3, 0.25]);
    },

    /* m.ph：步態相位、m.t：時間、m.moveK：0 = 停下、m.act / m.actT：昂首啼叫（0.4 是開始叫的那一刻）、m.kick：受擊、m.dieK：死亡進度 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, ph = m.ph, t = m.t, seed = m.seed || 0, i;
      var go = m.moveK === undefined ? 1 : m.moveK, s1 = Math.sin(ph);
      // ---- 腿：公雞式的闊步，抬腳時趾收攏 ----
      leg(B, 'L', ph, go); leg(B, 'R', ph + PI, go);
      // ---- 身體：雙腳都著地時最低；重心移向支撐腳、骨盆跟著跨步扭動 ----
      var rootDy = 0.025 * (Math.cos(2 * ph) - 1) * go, bx = 0;
      B.body.rotation.z = -0.045 * Math.cos(ph) * go;
      B.body.rotation.y = 0.07 * s1 * go;
      B.chest.rotation.y = -0.05 * s1 * go;
      B.chest.rotation.x = 0.012 * Math.sin(t * 1.6);
      // ---- 頭：先固定在空間中，腳一離地就一下子往前「頓」過去 ----
      var q = fract((ph - PI / 2) / PI), A = 0.075;
      var off = (q < 0.35 ? -A + 2 * A * sm(0, 0.35, q) : A - 2 * A * (q - 0.35) / 0.65) * go, bob = off / 0.34;
      // 不時把頭側過來，用一隻眼睛盯著鏡頭
      var la = lookAngle(m), sd = la >= 0 ? 1 : -1;
      var look = Math.pow(Math.max(0, Math.sin(t * 0.5 + seed * 9)), 3);
      var yawT = lerp(0.22 * Math.sin(t * 0.37 + seed * 20), clamp(la - sd * 1.15, -1.25, 1.25), look), roll = sd * 0.22 * look;
      var jaw = -0.1 + 0.16 * Math.pow(Math.max(0, Math.sin(t * 0.6 + seed * 4)), 8);
      var nk1 = 0.45 * bob, nk2 = 0.35 * bob, nk3 = 0.2 * bob, hdx = -bob + 0.03 * Math.sin(t * 0.9);
      // ---- 翅膀：平常收在身側，偶爾抖一下 ----
      var bal = Math.pow(Math.max(0, Math.sin(t * 0.41 + seed * 5)), 10);
      var open = 0.07 + 0.3 * bal, wroll = FROLL + 0.9 * bal, pitch = 0, ruff = 0.06 * bal, tailUp = 0, trem = 0;

      // ---- 特殊動作：壓低蓄力 → 挺身、伸長脖子、張喙啼叫、翅膀全開、頸羽炸開 → 收回 ----
      if (m.act === 1) {
        var k = m.actT;
        var cr = sm(0, 0.22, k) * (1 - sm(0.27, 0.4, k));
        var up = sm(0.3, 0.44, k) * (1 - sm(0.76, 1, k));
        var still = 1 - Math.max(cr, up);
        trem = up * Math.sin(t * 38);
        rootDy -= 0.09 * cr;
        ['L', 'R'].forEach(function (c) { B['hp' + c].rotation.x += 0.3 * cr; B['kn' + c].rotation.x -= 0.55 * cr; B['ft' + c].rotation.x += 0.25 * cr; });
        bx = 0.1 * cr - 0.1 * up;
        B.chest.rotation.x += 0.1 * cr - 0.22 * up;
        nk1 += -0.25 * cr + 0.22 * up; nk2 += 0.15 * cr + 0.2 * up; nk3 += 0.05 * up;
        hdx = hdx * still + 0.2 * cr - 0.62 * up;
        yawT *= still; roll *= still;
        jaw = lerp(jaw, 0.55, up) + 0.04 * trem;
        open = lerp(lerp(open, 0.3, cr), 1, up);
        wroll = lerp(lerp(wroll, FROLL + 0.7, cr), 0.5, up) + 0.2 * up * Math.sin(t * 11);
        pitch = -0.15 * up;
        ruff = Math.max(ruff, 0.3 * cr + up);
        tailUp = up;
      }
      // ---- 受擊：頭往後一縮、翅膀一揚 ----
      if (m.kick > 0) {
        var kk = Math.min(1, m.kick);
        nk1 -= 0.3 * kk; nk2 -= 0.15 * kk; hdx += 0.25 * kk;
        B.chest.rotation.x -= 0.06 * kk;
        open = Math.min(1, open + 0.6 * kk); wroll = lerp(wroll, 0.45, kk);
        ruff = Math.max(ruff, 0.5 * kk);
      }
      B.root.position.y += rootDy;
      B.body.rotation.x = bx;
      B.hpL.rotation.x -= bx; B.hpR.rotation.x -= bx;                  // 身體俯仰時腿留在原地
      B.neck1.rotation.x = nk1; B.neck2.rotation.x = nk2; B.neck3.rotation.x = nk3; B.head.rotation.x = hdx;
      B.neck2.rotation.y = yawT * 0.3; B.neck3.rotation.y = yawT * 0.3; B.head.rotation.y = yawT * 0.4; B.head.rotation.z = roll;
      B.jaw.rotation.x = jaw;
      // 雞冠與肉垂：跟著頭的動作晃
      B.comb.rotation.z = 0.05 * Math.sin(t * 2.3 + seed * 3) + 0.06 * trem;
      B.wat.rotation.x = -0.5 * bob + 0.05 * Math.sin(t * 2.7) + 0.12 * trem;
      B.wat.rotation.z = 0.06 * Math.sin(t * 2.1 + 1);
      // 頸羽炸開
      B.ruff1.scale.set(1 + 0.26 * ruff, 1 + 0.04 * ruff, 1 + 0.26 * ruff);
      B.ruff2.scale.set(1 + 0.34 * ruff, 1 + 0.04 * ruff, 1 + 0.34 * ruff);
      // ---- 蛇尾：左右擺動、波形往尾端傳；身體上下起伏時把尾巴抬回地面 ----
      var limpT = m.dieK > 0 ? sm(0.3, 0.85, m.dieK) : 0, ss = seed < 0.5 ? 1 : -1;
      for (i = 1; i <= 6; i++) {
        B['tail' + i].rotation.y = (ss * SCURVE[i - 1] + (0.1 + 0.02 * i) * Math.sin(ph - i * 0.75) * go + 0.07 * Math.sin(t * 0.8 - i * 0.6 + seed * 5) + (i > 4 ? 0.25 * trem : 0)) * (1 - limpT);
      }
      var TY = TP[1][1] - BODY[1], TZ = TP[1][2] - BODY[2];
      var drop = -(TY * Math.cos(bx) - TZ * Math.sin(bx) - TY + rootDy) / 0.95;        // 尾根關節掉了多少 → 換成尾巴要抬的角度
      B.tail1.rotation.x = -bx + drop + 0.12 * tailUp;
      B.tail2.rotation.x = 0.1 * tailUp; B.tail3.rotation.x = 0.06 * tailUp;
      B.tail4.rotation.x = -drop - 0.12 * tailUp;
      B.tail5.rotation.x = -0.16 * tailUp;

      // ---- 死亡：腿軟、往一側倒下，脖子垂地，翅膀攤開，尾巴抽動後癱直 ----
      if (m.dieK > 0) {
        var d = m.dieK, buck = sm(0, 0.35, d), fall = sm(0.1, 0.55, d), limp = sm(0.2, 0.8, d), side = seed < 0.5 ? -1 : 1;
        B.root.rotation.z += side * 1.22 * fall; B.root.position.y -= 0.05 * fall;
        ['L', 'R'].forEach(function (c) { B['hp' + c].rotation.x += 0.5 * buck; B['kn' + c].rotation.x -= 1.0 * buck; B['ft' + c].rotation.x += 0.3 * buck; B['to' + c].rotation.x += 0.8 * buck; });
        B.neck1.rotation.x += 0.45 * limp; B.neck2.rotation.x += 0.35 * limp; B.neck3.rotation.x += 0.2 * limp; B.head.rotation.x += 0.2 * limp;
        B.neck1.rotation.z += side * 0.3 * limp; B.neck2.rotation.z += side * 0.3 * limp; B.head.rotation.z += side * 0.25 * limp;
        B.jaw.rotation.x = lerp(B.jaw.rotation.x, 0.4, limp);
        var tw = Math.sin(d * 60) * sm(0.05, 0.2, d) * (1 - sm(0.45, 0.85, d));
        for (i = 1; i <= 6; i++) B['tail' + i].rotation.y += 0.22 * tw * Math.sin(i * 1.3 + d * 9);
        open = lerp(open, 0.7, buck); wroll = lerp(wroll, 0.25, buck); pitch += 0.15 * fall;
      }
      wingPose(B, -1, open, wroll, pitch);
      wingPose(B, 1, open, wroll, pitch);
    }
  });
  var AV = new THREE.Vector3();
  var SCURVE = [0.2, 0.22, -0.3, -0.45, -0.15, 0.5];        // 蛇尾拖在地上時的 S 形（各節的偏轉，弧度）

  /* 一條腿：sw = 前後擺動（> 0 往前）、lift = 抬腳（往前擺的那半個週期）。
   * 抬腳時大腿往後上方收、跗關節讓小腿往前折、趾收攏；著地時腳掌轉回水平 */
  function leg(B, k, p, go) {
    var sw = Math.sin(p), lift = Math.max(0, Math.cos(p)); lift = lift * lift * (3 - 2 * lift);
    var hp = (-0.38 * sw + 0.28 * lift) * go, kn = (-0.75 * lift + 0.12 * sw) * go;
    B['hp' + k].rotation.x = hp;
    B['kn' + k].rotation.x = kn;
    B['ft' + k].rotation.x = -(hp + kn) * (1 - 0.6 * lift) + 0.5 * lift * go;
    B['to' + k].rotation.x = 0.9 * lift * go;
  }
  /* 往鏡頭方向的轉頭角度（相對於身體朝向） */
  function lookAngle(m) {
    var c = SG.cam.position, a = Math.atan2(c.x - (m.x || 0), c.z - (m.z || 0)) - (m.yaw || 0);
    a = ((a + PI) % TAU + TAU) % TAU - PI;
    return clamp(a, -1.7, 1.7);
  }
  /* 翅膀姿勢：open 0 = 收合、1 = 全展；roll = 翼面繞身體長軸翻起的角度；pitch = 前緣上下 */
  function wingPose(B, s, open, roll, pitch) {
    var k = s < 0 ? 'L' : 'R';
    var dh = (lerp(FOLD.h, REST.h, open) - REST.h) * D2R, df = (lerp(FOLD.f, REST.f, open) - REST.f) * D2R;
    var wg = B['wg' + k];
    wg.rotation.x = pitch; wg.rotation.y = -s * dh; wg.rotation.z = s * roll;
    B['we' + k].rotation.y = -s * (df - dh);
    for (var i = 0; i < 3; i++) {
      var a = (lerp(FOLD.k[i], REST.k[i], open) - REST.k[i]) * D2R;
      B['wf' + (i + 1) + k].rotation.y = -s * (a - df);
    }
  }

  /* ---------- 翼膜：從腕關節放射出去的扇形參數化（u 繞一圈：三根指尖 → 臀側 → 翼根；v 從腕往外） ---------- */
  var cM0 = SG.lin(0x5b4a2b), cM1 = SG.lin(0x3b3220), cVein = SG.lin(0x7c4a2c), cEdge = SG.lin(0x7d3a22);
  function membrane(M, s, g) {
    var k = s < 0 ? 'L' : 'R', Hm = lerp3(g.R0, g.H, 0.5);
    var ribs = [[g.W, g.T[0], 'wf1' + k], [g.W, g.T[1], 'wf2' + k], [g.W, g.T[2], 'wf3' + k], [g.E, g.W, 'we' + k], [g.R0, g.E, 'wg' + k], [g.R0, Hm, 'chest'], [Hm, g.H, 'body']];
    var Bd = [g.T[0], g.T[1], g.T[2], g.H, g.R0];
    var KN2 = [0, 0.27, 0.54, 0.8, 1], SC = [0.3, 0.3, 0.42, -0.05];        // 各段在 u 上的範圍、外緣往腕部內凹的深度（比例）
    var ws = new Float32Array(ribs.length), col = [0, 0, 0];
    M.sheet(36, 8, function (u, v, out) {
      var i = 0; while (i < 3 && u > KN2[i + 1]) i++;
      var t = (u - KN2[i]) / (KN2[i + 1] - KN2[i]);
      var e = lerp3(Bd[i], Bd[i + 1], t), dw = sub(g.W, e), dl = len(dw);
      e = add(e, dw, SC[i] * 0.34 * Math.sin(PI * t) / dl);
      var p = lerp3(g.W, e, 0.04 + 0.96 * v);
      // 骨骼權重：離各根「肋」（指骨、臂骨、身體側邊）的距離三次方反比，取最大的 4 個
      var dmin = 1e9, dBody = 1e9, r;
      for (r = 0; r < ribs.length; r++) {
        var d = segDist(p, ribs[r][0], ribs[r][1]);
        ws[r] = 1 / (d * d * d + 2e-6);
        if (d < dmin) dmin = d;
        if (r >= 5 && d < dBody) dBody = d;
      }
      var top = [], used = {};
      for (var q = 0; q < 4; q++) {
        var bi = -1, bw = 0;
        for (r = 0; r < ribs.length; r++) if (!used[r] && ws[r] > bw) { bw = ws[r]; bi = r; }
        if (bi < 0) break;
        used[bi] = 1; top.push([ribs[bi][2], bw]);
      }
      out.bones = top;
      out.p = [p[0], p[1] - 0.035 * sm(0, 0.2, dmin), p[2]];                  // 膜在骨頭之間鬆弛下垂
      // 顏色：暗橄欖褐的皮膜、較淺的血管、自由邊緣偏紅
      var n = N3(p[0] * 4 + s * 3, p[2] * 4, 1.7) * 0.5 + 0.5;
      mix3(cM0, cM1, n, col);
      var vein = 1 - sm(0.0, 0.1, Math.abs(N3(p[0] * 5, p[2] * 5, s * 5.3) + 0.35 * N3(p[0] * 14, p[2] * 14, 9)));
      mix3(col, cVein, vein * 0.5, col);
      var edge = Math.max(i < 3 ? sm(0.8, 1, v) : 0, (1 - sm(0, 0.04, segDist(p, g.W, g.R0))) * 0.7);
      mix3(col, cEdge, edge * 0.7, col);
      out.color = col;
      out.mat = edge > 0.45 ? 'membEdge' : 'memb';
      out.ao = 0.7 + 0.3 * sm(0, 0.25, dBody);
    });
  }
  /* 指骨：沿著指骨的細長圓管（單面，法線朝外），中段有一個指節的隆起 */
  function fingerTube(M, s, g, i) {
    var k = s < 0 ? 'L' : 'R', a = g.W, b = g.T[i], L = len(sub(b, a));
    var T = unit(sub(b, a)), Nn = unit(cross([0, 1, 0], T)), Bn = cross(T, Nn);
    var r0 = [0.021, 0.019, 0.017][i], fb = 'wf' + (i + 1) + k;
    M.sheet(8, 10, function (u, v, out) {
      var ang = u * TAU, along = 0.02 + v * (L - 0.02);
      var rr = r0 * (1 - 0.62 * v) * (1 + 0.22 * Math.exp(-Math.pow((v - 0.45) / 0.06, 2)));
      if (v > 0.86) rr = Math.max(0.002, rr * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.86) / 0.14, 2))));
      var c = Math.cos(ang) * rr, sn = Math.sin(ang) * rr;
      out.p = [a[0] + T[0] * along + Nn[0] * c + Bn[0] * sn, a[1] + T[1] * along + Nn[1] * c + Bn[1] * sn, a[2] + T[2] * along + Nn[2] * c + Bn[2] * sn];
      out.mat = 'finger';
      out.bones = v < 0.1 ? [[fb, 0.5 + 5 * v], ['we' + k, 0.5 - 5 * v]] : [[fb, 1]];
      out.ao = 0.9;
    }, { oneSided: true });
  }
  /* 所有薄片合併成一個網格（一次繪製）；回傳三角形數 */
  function mergeSheets(M) {
    var list = M.sheets || [], names = ['position', 'normal', 'color', 'aM', 'aD', 'skinIndex', 'skinWeight'];
    var nv = 0, ni = 0;
    list.forEach(function (sh) { nv += sh.geometry.attributes.position.count; ni += sh.geometry.index.count; });
    var geo = new THREE.BufferGeometry();
    names.forEach(function (n) {
      var a0 = list[0].geometry.attributes[n], Arr = a0.array.constructor, arr = new Arr(nv * a0.itemSize), o = 0;
      list.forEach(function (sh) { var a = sh.geometry.attributes[n].array; arr.set(a, o); o += a.length; });
      geo.setAttribute(n, new THREE.BufferAttribute(arr, a0.itemSize));
    });
    var idx = new Uint32Array(ni), o = 0, base = 0;
    list.forEach(function (sh) {
      var I = sh.geometry.index.array, c = sh.geometry.attributes.position.count;
      for (var j = 0; j < I.length; j++) idx[o++] = I[j] + base;
      base += c; sh.geometry.dispose();
    });
    geo.setIndex(new THREE.BufferAttribute(nv > 65535 ? idx : new Uint16Array(idx), 1));
    geo.computeBoundingSphere();
    M.sheets = [{ geometry: geo, material: null }];
    return ni / 3;
  }
})();
