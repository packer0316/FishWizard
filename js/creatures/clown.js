/* 狂歡胖小丑（BOSS）：老馬戲團的胖小丑，肚子就是一面鏢靶。平常一邊丟五顆球雜耍、一邊搖搖擺擺地走。
 *   座標：模型公尺，腳底 y = 0、+z 朝前、L = −x、R = +x，連帽子約 2.05 高。
 *   身體、頭、手套、鞋是雕出來的（sdf.js）；荷葉領、帽子、頭髮、球、鈕釦、袋子、眼睛、牙齒直接寫頂點。全部併成一塊網格、一份材質。
 *   花紋全部在著色器裡逐點算（aS、aU 記「這是什麼、在它身上的哪裡」），再由 tools/matcap 烘成貼圖。
 *   動作：每個 clip 是一張關鍵姿勢表 → 一包數字；換 clip 用慣性化接續；手腳用反解；肚子、下巴、荷葉領、頭髮、袋子是彈簧。
 *   球是真的拋物線：接住 → 往下帶 → 拋出（五球瀑布式），手永遠追著球走；被打中時球偏掉，手忙腳亂地救回來。
 *   m.data.duel = { clip, t, mix, k, ph, look, lookK, mood, moodK, hold, balls, hat, bag, belly }（大獎表演用；約定見 js/dart_show.js） */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, sm = SG.smooth, slim = SG.SDF.slim;
  var PI = Math.PI, TAU = PI * 2, D2R = PI / 180, V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function c01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.hypot(a[0], a[1], a[2]); }
  function norm(a) { return mul(a, 1 / (len(a) || 1)); }
  function pr(p, r) { return [p[0], p[1], p[2], r]; }
  function mir(p, s) { return s < 0 ? [-p[0], p[1], p[2]] : p; }
  function opt(a, b) { var r = {}, k; for (k in a) r[k] = a[k]; for (k in b) r[k] = b[k]; return r; }
  function hsh(n) { var x = Math.sin(n * 91.345 + 3.1) * 47453.5453; return x - Math.floor(x); }
  function gau(x, y, z, r) { return Math.exp(-(x * x + y * y + z * z) / (r * r)); }

  /* ==================================================================== 比例（右側；左側鏡射） */
  var HC = [0, 1.668, 0.012];                                                   // 頭的中心
  var BC = [0, 0.985, 0.135], BR = [0.462, 0.415, 0.452];                       // 肚子：中心、半徑
  var SH = [0.335, 1.385, -0.015], ADIR = norm([0.74, -0.67, 0.02]), FDIR = norm([0.70, -0.70, 0.12]);
  var EL = add(SH, ADIR, 0.330), WR = add(EL, FDIR, 0.290), FAM = add(EL, FDIR, 0.165);       // 肩、肘、腕、前臂中段（扭轉用）
  var L0 = 0.330, L1 = 0.290;
  var HF = FDIR, HT = norm(sub([0, 0, 1], mul(HF, HF[2]))), HN = cross(HF, HT);  // 手：指尖方向、拇指側、掌心方向（右手，靜止姿勢）
  var HIP = [0.185, 0.780, -0.010], KN = [0.222, 0.445, 0.030], AN = [0.232, 0.128, -0.030];
  var PV = [0, 0.860, -0.020], TOE = [0.232, 0.050, 0.110];                     // 骨盆、腳掌彎的地方
  var EYE = [0.0375, 0.020, 0.0800], ER = 0.0185;                               // 右眼球（相對於頭的中心）、半徑
  var JAWP = [0, -0.020, -0.010], MY = -0.066;                                  // 下巴的轉軸、嘴的高度（相對於頭的中心）
  var NOSE = [0, -0.012, 0.1390], NR = 0.0285;
  var HATP = [0.031, 0.115, -0.013], HATU = norm([0.225, 0.970, -0.090]);       // 帽子：帽口中心（相對於頭的中心）、朝上的方向（歪戴）
  var PDIR = [Math.cos(0.28), 0, Math.sin(0.28)], PBY = 0.7585;                 // 飛鏢袋掛在右腰側的哪個方向、那裡的皮帶有多高
  var POU = [PDIR[0] * 0.440, 0.706, PDIR[2] * 0.440], PHK = [PDIR[0] * 0.446, PBY, PDIR[2] * 0.446], HGR = 1.13;      // 袋口（就在皮帶正下方）、掛在皮帶上的支點、手的放大倍率
  var RB = 0.070;                                                               // 雜耍球的半徑
  var FING = ['i', 'm', 'r'];                                                   // 食指、中指、無名指＋小指（一起動）
  function hp(f, t, n) { var k = HGR; return [WR[0] + (HF[0] * f + HT[0] * t + HN[0] * n) * k, WR[1] + (HF[1] * f + HT[1] * t + HN[1] * n) * k, WR[2] + (HF[2] * f + HT[2] * t + HN[2] * n) * k]; }
  /* 手指（手的座標：f 往指尖、t 往拇指側、n 往掌心）：指根、三節的長度、粗細 */
  var FG = [
    { n: 'i', f: 0.100, t: 0.0375, L: [0.050, 0.032, 0.026], r: 0.0122, a: 0.260 },
    { n: 'm', f: 0.105, t: 0.0125, L: [0.056, 0.036, 0.027], r: 0.0126, a: 0.060 },
    { n: 'r', f: 0.101, t: -0.0125, L: [0.051, 0.033, 0.026], r: 0.0121, a: -0.150 },
    { n: 'r', f: 0.091, t: -0.0360, L: [0.041, 0.027, 0.023], r: 0.0110, a: -0.320 }];
  var FREST = [0.16, 0.20, 0.14];                                               // 靜止時三個關節彎多少
  var TH = [[0.026, 0.024, 0.012, 0.0185], [0.057, 0.060, 0.024, 0.0165], [0.087, 0.081, 0.031, 0.0148], [0.112, 0.091, 0.035, 0.0125]];      // 拇指：四個點
  function fingerPts(g) {
    var a = 0, p = [g.f, g.t, -0.004], out = [p], i;
    for (i = 0; i < 3; i++) { a += FREST[i]; var c = Math.cos(a), s = Math.sin(a), h = g.a; p = [p[0] + g.L[i] * c * Math.cos(h), p[1] + g.L[i] * c * Math.sin(h), p[2] + g.L[i] * s]; out.push(p); }
    return out;
  }

  function rig(M) {
    M.bone('root', null, [0, 0, 0]).bone('pelvis', 'root', PV).bone('spine', 'pelvis', [0, 0.990, -0.050]).bone('belly', 'spine', [0, 0.985, 0.020]).bone('chest', 'spine', [0, 1.225, -0.040]);
    M.bone('neck', 'chest', [0, 1.455, -0.030]).bone('head', 'neck', [0, 1.560, -0.012]);
    var H = function (p) { return add(HC, p); };
    M.bone('jaw', 'head', H(JAWP)).bone('chin2', 'head', H([0, -0.120, 0.000])).bone('lipU', 'head', H([0, -0.050, 0.110])).bone('hat', 'head', H(HATP)).bone('tongue', 'jaw', H([0, -0.088, 0.030]));
    ['F', 'B', 'S', 'D'].forEach(function (k, i) { M.bone('rf' + k, 'chest', [[0, 1.485, 0.200], [0, 1.500, -0.200], [-0.24, 1.490, 0], [0.24, 1.490, 0]][i]); });      // 荷葉領：前、後、左、右
    M.bone('pouch', 'pelvis', POU);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (p) { return mir(p, s); }, HX = function (p) { return X(H(p)); };
      M.bone('mc' + k, 'head', HX([0.042, MY, 0.092])).bone('ck' + k, 'head', HX([0.058, -0.026, 0.080])).bone('br' + k, 'head', HX([0.040, 0.050, 0.095]));
      M.bone('ey' + k, 'head', HX(EYE)).bone('lu' + k, 'head', HX(EYE)).bone('ll' + k, 'head', HX(EYE)).bone('hr' + k, 'head', HX([0.092, 0.010, -0.030]));
      M.bone('sh' + k, 'chest', X(SH)).bone('el' + k, 'sh' + k, X(EL)).bone('fa' + k, 'el' + k, X(FAM)).bone('ha' + k, 'fa' + k, X(WR));
      FING.forEach(function (n) { var g = FG[n === 'i' ? 0 : n === 'm' ? 1 : 2], q = fingerPts(g); if (n === 'r') { var q2 = fingerPts(FG[3]); q = q.map(function (p, i) { return mul(add(p, q2[i]), 0.5); }); } M.bone(n + '0' + k, 'ha' + k, X(hp(q[0][0], q[0][1], q[0][2]))).bone(n + '1' + k, n + '0' + k, X(hp(q[1][0], q[1][1], q[1][2]))); });
      M.bone('t0' + k, 'ha' + k, X(hp(TH[0][0], TH[0][1], TH[0][2]))).bone('t1' + k, 't0' + k, X(hp(TH[1][0], TH[1][1], TH[1][2])));
      M.bone('hip' + k, 'pelvis', X(HIP)).bone('kn' + k, 'hip' + k, X(KN)).bone('ft' + k, 'kn' + k, X(AN)).bone('to' + k, 'ft' + k, X(TOE));
    });
    for (var i = 0; i < 5; i++) M.bone('b' + i, 'root', [0, 0, 0]);
    return M;
  }

  /* ==================================================================== 直接寫頂點的零件（格式同 hippogriff.js） */
  var WHITE = [1, 1, 1], UP = [0, 1, 0];
  function Parts() { this.P = []; this.N = []; this.C = []; this.M = []; this.D = []; this.I = []; this.W = []; this.S = []; this.U = []; this.T = []; }
  Parts.prototype.v = function (o) {                       // o = { p, n, b（[[骨頭編號, 權重]…]）, S, U, ao, w（布紋 0..1） }
    var n = o.n, l = len(n) || 1, q, b = o.b, w = 0;
    this.P.push(o.p[0], o.p[1], o.p[2]); this.N.push(n[0] / l, n[1] / l, n[2] / l); this.C.push(1, 1, 1); this.M.push(0.8, 0, 0, 0);
    this.D.push(o.dA || 0, o.w || 0, 1, o.ao === undefined ? 1 : o.ao);
    for (q = 0; q < 4; q++) w += b[q] ? b[q][1] : 0;
    for (q = 0; q < 4; q++) { this.I.push(b[q] ? b[q][0] : 0); this.W.push(b[q] ? b[q][1] / w : 0); }
    this.S.push(o.S[0], o.S[1], o.S[2], o.S[3]); this.U.push(o.U ? o.U[0] : 0, o.U ? o.U[1] : 0, o.U ? o.U[2] : 0, o.U ? o.U[3] : 0);
    return this.P.length / 3 - 1;
  };
  Parts.prototype.tri = function (a, b, c) {
    var p = this.P, u = [0, 1, 2].map(function (q) { return p[b * 3 + q] - p[a * 3 + q]; }), v = [0, 1, 2].map(function (q) { return p[c * 3 + q] - p[a * 3 + q]; });
    if (len(cross(u, v)) > 1e-8) this.T.push(a, b, c);
  };
  Parts.prototype.geometry = function () {
    var g = new THREE.BufferGeometry(), F = function (a, n) { return new THREE.BufferAttribute(new Float32Array(a), n); };
    g.setAttribute('position', F(this.P, 3)); g.setAttribute('normal', F(this.N, 3)); g.setAttribute('color', F(this.C, 3)); g.setAttribute('aM', F(this.M, 4)); g.setAttribute('aD', F(this.D, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(this.I), 4)); g.setAttribute('skinWeight', F(this.W, 4)); g.setAttribute('aS', F(this.S, 4)); g.setAttribute('aU', F(this.U, 4));
    g.setIndex(this.T);
    return g;
  };
  /* 格線曲面：fn(i, j) → 頂點（法線照格線算）。o = { out（朝外：向量或 p → 向量）, wrap（i 繞一圈）, back（背面也要：每個頂點改一改再放一份） } */
  Parts.prototype.grid = function (nu, nv, fn, o) {
    var G = [], i, j, W = nu + 1, s = 0, self = this, at = function (i, j) { return G[j * W + i].p; }, e;
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) G.push(fn(i, j));
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
      var i1 = o.wrap ? (i === nu ? 1 : i + 1) : Math.min(nu, i + 1), i0 = o.wrap ? (i === 0 ? nu - 1 : i - 1) : Math.max(0, i - 1);
      e = G[j * W + i]; var n = cross(sub(at(i1, j), at(i0, j)), sub(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1)))), l = len(n); e.g = l > 1e-9 ? mul(n, 1 / l) : null;
    }
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) { e = G[j * W + i]; if (!e.g) e.g = G[Math.min(nv, Math.max(0, j + (j ? -1 : 1))) * W + i].g || UP; s += dot(e.g, typeof o.out === 'function' ? o.out(e.p) : o.out); }
    var sg = s < 0 ? -1 : 1, base = [];
    [1, -1].forEach(function (side) {
      if (side < 0 && !o.back) return;
      G.forEach(function (e, k) { var v = side < 0 ? o.back(opt(e, {})) : e; v.n = mul(e.g, sg * side); if (v.n0) v.n = v.n0; base[k] = self.v(v); });
      for (var j = 0; j < nv; j++) for (var i = 0; i < nu; i++) {
        var a = base[j * W + i], b = base[j * W + i + 1], c = base[j * W + W + i], d = base[j * W + W + i + 1];
        if (sg * side > 0) { self.tri(a, b, d); self.tri(a, d, c); } else { self.tri(a, d, b); self.tri(a, c, d); }
      }
    });
  };
  /* 沿著一串點拉出來的管子：pts = [[x, y, z, 半徑, (半徑 2)]…]；fn(k, i, t, 角度) 補上 { S, U, b… }；ref = 橫截面的「上」 */
  Parts.prototype.tube = function (pts, n, fn, o) {
    o = o || {};
    var K = pts.length - 1, ref = o.ref || UP, F = pts.map(function (p, k) {
      var T = norm(sub(pts[Math.min(K, k + 1)], pts[Math.max(0, k - 1)])), U = cross(ref, T); if (len(U) < 1e-3) U = cross([0, 0, 1], T); U = norm(U); return [U, cross(T, U)];
    });
    this.grid(n, K, function (i, k) {
      var a = TAU * i / n + (o.turn || 0), p = pts[k], r1 = p[3], r2 = p[4] === undefined ? p[3] : p[4], x = Math.cos(a) * r1, y = Math.sin(a) * r2, A = F[k][0], B = F[k][1], v = fn(k, i, k / K, a);
      v.p = [p[0] + A[0] * x + B[0] * y, p[1] + A[1] * x + B[1] * y, p[2] + A[2] * x + B[2] * y];
      return v;
    }, { wrap: true, out: o.out || function (q) { var best = 1e9, c = pts[0]; pts.forEach(function (p) { var d = len(sub(q, p)); if (d < best) { best = d; c = p; } }); return sub(q, c); } });
  };
  /* 旋轉體：軸 A（單位向量）、中心 c；prof = [[沿軸, 半徑]…]；warp(p, i, k) 可以再推一推（壓扁、凹陷） */
  Parts.prototype.lathe = function (c, A, prof, n, fn, o) {
    o = o || {};
    var U = norm(cross(o.ref || [0, 0, 1], A)), W = cross(A, U), K = prof.length - 1, inv = o.inside ? -1 : 1;
    this.grid(n, K, function (i, k) {
      var a = TAU * i / n, q = prof[k], x = Math.cos(a) * q[1], y = Math.sin(a) * q[1], v = fn(k, i, a), p = [c[0] + A[0] * q[0] + U[0] * x + W[0] * y, c[1] + A[1] * q[0] + U[1] * x + W[1] * y, c[2] + A[2] * q[0] + U[2] * x + W[2] * y];
      v.p = o.warp ? o.warp(p, k, a) : p; return v;
    }, { wrap: true, out: o.out || function (p) { var d = sub(p, c), h = dot(d, A); return mul(sub(d, mul(A, h)), inv); } });
  };
  Parts.prototype.ball = function (c, r, nu, nv, fn, o) {                       // 球：fn(方向) → { S, U, b… }
    o = o || {}; var A = o.axis || UP, U = norm(cross(Math.abs(A[1]) > 0.9 ? [0, 0, 1] : UP, A)), W = cross(A, U), t0 = o.from || 0, t1 = o.to || PI;
    this.grid(nu, nv, function (i, j) {
      var a = TAU * i / nu, t = lerp(t0, t1, j / nv), s = Math.sin(t), d = [0, 1, 2].map(function (q) { return A[q] * Math.cos(t) + (U[q] * Math.cos(a) + W[q] * Math.sin(a)) * s; }), v = fn(d); v.p = [c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r]; v.n0 = d; return v;
    }, { wrap: true, out: function (p) { return sub(p, c); } });
  };

  /* ==================================================================== 雕出來的幾何補上 aS、aU（在減面之後做） */
  function tag(g, fn) {                                    // fn(x, y, z, i, ao) → [aS, aU, 細節 A, 布紋]
    var p = g.attributes.position.array, n = p.length / 3, S = new Float32Array(n * 4), U = new Float32Array(n * 4), aD = g.attributes.aD.array, i, r;
    for (i = 0; i < n; i++) { r = fn(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], i, aD[i * 4 + 3]); S.set(r[0], i * 4); U.set(r[1], i * 4); aD[i * 4] = r[2] || 0; aD[i * 4 + 1] = r[3] || 0; aD[i * 4 + 2] = 1; }
    g.setAttribute('aS', new THREE.BufferAttribute(S, 4)); g.setAttribute('aU', new THREE.BufferAttribute(U, 4)); g.attributes.color.array.fill(1);
    return g;
  }
  function boneMask(g, BI, names) {
    var si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, set = {}; names.forEach(function (n) { set[BI[n]] = 1; });
    return function (i) { var w = 0; for (var q = 0; q < 4; q++) if (set[si[i * 4 + q]]) w += sw[i * 4 + q]; return w; };
  }
  /* 鏡射到左邊：骨頭換成左側的 */
  function mirror(g, M) {
    var o = g.clone(), p = o.attributes.position.array, n = o.attributes.normal.array, si = o.attributes.skinIndex.array, I = o.index.array, i, t, map = M.bones.map(function (b, i) { return /R$/.test(b.name) ? M.boneIdx[b.name.replace(/R$/, 'L')] : i; });
    for (i = 0; i < p.length; i += 3) { p[i] *= -1; n[i] *= -1; }
    for (i = 0; i < si.length; i++) si[i] = map[si[i]];
    for (i = 0; i < I.length; i += 3) { t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; }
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

  /* ==================================================================== 雕塑 */
  function mats(M) { return M.mat('m', { color: [1, 1, 1], rough: 0.8 }); }
  function sculptor(o) { var M = mats(rig(new SG.SDF.Model(o))); M.A = function (prim, bone, k, x) { M.add(prim, opt({ bone: bone, mat: 'm', k: k || 0 }, x || {})); }; return M; }

  /* 身體：梨形大肚、垂下來的胸、寬鬆的連身衣（袖子、褲管在手腕、腳踝收緊鼓起來）、襪子 */
  function buildBody() {
    var M = sculptor({ cell: 0.0235, soft: 0.045, matSoft: 0.03, aoScale: 0.20, aoAmt: 0.85, dispMax: 0.02 }), A = M.A;
    // 布的皺褶：袖子、褲管一道道橫的（關節與收口最深），收口附近變成直的抓皺
    var tube = function (a, b, n0, n1) {
      var d = norm(sub(b, a)), u = norm(cross(d, [0, 0, 1])), v = cross(d, u);
      return function (x, y, z) {
        var s = x < 0 ? -1 : 1, q = sub([Math.abs(x), y, z], a), t = dot(q, d), an = Math.atan2(dot(q, u), dot(q, v)), g = sm(n0, n1, t);
        var h = N3(t * 17 + 0.9 * Math.sin(an + s) + 5 * s, an * 1.1 + 3 * s, 1.7), r = 1 - Math.abs(h) * 2.2; return 0.012 * r * (1 - 0.7 * g) + 0.011 * g * Math.sin(an * 11 + 2.5 * h) - 0.004;
      };
    };
    var fArm = tube(SH, EL, 9, 10), fFore = tube(EL, WR, 0.13, 0.24), fLeg = tube(HIP, KN, 9, 10), fShin = tube(KN, AN, 0.08, 0.17);
    var sag = function (x, y, z) { return 0.010 * (1 - Math.abs(N3(x * 3.2, y * 13, z * 3.2 + 4)) * 2.2) - 0.004; };
    A(P.ellipsoid(BC, BR), 'belly', 0, { soft: 0.085, disp: function (x, y, z) { return -0.012 * Math.exp(-((x * x + (y - 0.945) * (y - 0.945)) / 0.0016)); } });      // 肚臍一個窩
    A(P.ellipsoid([0, 0.800, 0.000], [0.385, 0.215, 0.330]), 'pelvis', 0.14, { soft: 0.07, disp: sag });
    A(P.ellipsoid([0, 1.115, -0.080], [0.375, 0.290, 0.255]), 'spine', 0.16, { soft: 0.10, disp: sag });
    A(P.ellipsoid([0, 1.275, -0.010], [0.345, 0.205, 0.235]), 'chest', 0.14, { soft: 0.07 });
    A(P.cone([-0.25, 1.375, -0.02], [0.25, 1.375, -0.02], 0.125, 0.125), 'chest', 0.10);
    A(P.cone([0, 1.36, -0.03], [0, 1.425, -0.03], 0.155, 0.105), 'chest', 0.09);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', X = function (p) { return mir(p, s); };
      A(P.ellipsoid(X([0.155, 1.225, 0.175]), [0.165, 0.125, 0.135], [0, s * 0.25, 0]), 'chest', 0.07, { soft: 0.06 });                 // 垂下來的胸
      A(P.ellipsoid(X([0.150, 0.800, -0.185]), [0.205, 0.195, 0.185]), 'pelvis', 0.09, { soft: 0.06 });                                  // 屁股
      A(P.ellipsoid(X([0.300, 1.040, -0.060]), [0.150, 0.170, 0.190]), 'spine', 0.10, { soft: 0.08 });                                   // 腰間的肥肉
      // ---- 袖子 ----
      A(P.sphere(X(add(SH, [0.010, 0.004, 0])), 0.138), 'sh' + k, 0.085, { soft: 0.045 });
      A(P.cone(X(SH), X(EL), 0.130, 0.108), 'sh' + k, 0.05, { disp: fArm });
      A(P.chain([pr(X(EL), 0.108), pr(X(add(EL, FDIR, 0.10)), 0.112), pr(X(FAM), 0.104)]), 'el' + k, 0.035, { disp: fFore });
      A(P.chain([pr(X(FAM), 0.104), pr(X(add(EL, FDIR, 0.225)), 0.084), pr(X(add(EL, FDIR, 0.262)), 0.052)]), 'fa' + k, 0.02, { disp: fFore, soft: 0.05 });
      // ---- 褲管 ----
      A(P.cone(X([0.180, 0.800, 0]), X(KN), 0.205, 0.160), 'hip' + k, 0.07, { soft: 0.05, disp: fLeg });
      A(P.chain([pr(X(KN), 0.160), pr(X([0.227, 0.350, 0.012]), 0.150), pr(X([0.230, 0.275, -0.005]), 0.092)]), 'kn' + k, 0.05, { disp: fShin });
      A(P.cone(X([0.230, 0.300, -0.008]), X([0.232, 0.120, -0.028]), 0.074, 0.062), 'kn' + k, 0.012);                                    // 襪子
    });
    M.build();
    return M;
  }

  /* 頭（相對於頭的中心）：大臉頰、蒜頭鼻、眉骨、法令紋、會張開的嘴（靜止時微張，閉嘴靠下巴轉上去） */
  function buildHead() {
    var M = sculptor({ cell: 0.0064, soft: 0.012, matSoft: 0.004, aoScale: 0.055, aoAmt: 0.95, dispMax: 0.004 }), H = function (p) { return add(HC, p); };
    var A = function (prim, k, x) { M.A(prim, 'head', k, x); }, E = function (c, r, rot) { return P.ellipsoid(H(c), r, rot); }, lump = function (x, y, z) { return 0.0018 * N3(x * 26, y * 26, z * 26); };
    A(E([0, 0.040, -0.012], [0.100, 0.098, 0.116]), 0, { disp: lump });
    A(E([0, -0.030, 0.030], [0.094, 0.098, 0.082]), 0.035, { disp: lump });
    A(P.cone(H([0, -0.10, -0.03]), H([0, -0.215, -0.030]), 0.088, 0.105), 0.05);                                                          // 脖子
    A(E([0, -0.128, 0.022], [0.096, 0.044, 0.074]), 0.030);                                                                              // 雙下巴
    A(E([0, -0.166, 0.012], [0.112, 0.040, 0.082]), 0.020);
    A(E([0, -0.103, 0.080], [0.036, 0.024, 0.028]), 0.020);                                                                              // 下巴
    [-1, 1].forEach(function (s) {
      var X = function (p) { return mir(p, s); };
      A(E(X([0.067, -0.068, 0.028]), [0.050, 0.052, 0.056]), 0.030, { disp: lump });                                                      // 下垂的腮
      A(E(X([0.058, -0.026, 0.078]), [0.036, 0.031, 0.032]), 0.018);                                                                      // 蘋果肌
      A(P.cone(H(X([0.014, 0.046, 0.107])), H(X([0.062, 0.052, 0.084])), 0.0135, 0.0125), 0.016);                                         // 眉骨
      A(P.cone(H(X([0.018, 0.022, 0.098])), H(X([0.050, 0.004, 0.096])), 0.006, 0.006), 0.010);                                           // 眼袋的上緣
      A(P.sphere(H(X(EYE)), ER + 0.0030), 0.007, { sub: true });                                                                          // 眼窩
      A(P.cone(H(X([0.025, 0.021, 0.106])), H(X([0.052, 0.019, 0.100])), 0.0105, 0.0095), 0.006, { sub: true });                           // 眼睛的開口
      A(P.chain([H(X([0.029, -0.022, 0.113])).concat(0.0035), H(X([0.050, -0.048, 0.106])).concat(0.0048), H(X([0.060, -0.080, 0.086])).concat(0.0035)]), 0.012, { sub: true });      // 法令紋
      A(E(X([0.109, -0.006, -0.014]), [0.010, 0.030, 0.020], [0, s * -0.35, 0]), 0.010);                                                    // 耳朵
      A(E(X([0.0185, -0.024, 0.121]), [0.010, 0.0085, 0.010]), 0.007);                                                                    // 鼻翼
    });
    A(P.cone(H([0, 0.034, 0.104]), H([0, -0.008, 0.124]), 0.0115, 0.0155), 0.014);                                                         // 鼻樑
    A(P.sphere(H(NOSE), NR), 0.0030);                                                                                                     // 紅鼻頭
    // ---- 嘴 ----
    A(E([0, -0.050, 0.092], [0.044, 0.020, 0.024]), 0.016);                                                                              // 上唇
    A(E([0, -0.083, 0.088], [0.038, 0.013, 0.022]), 0.010);                                                                              // 下唇
    A(E([0, MY, 0.070], [0.0455, 0.0115, 0.052]), 0.005, { sub: true });                                                                  // 口腔
    A(E([0, MY - 0.004, 0.045], [0.036, 0.022, 0.040]), 0.008, { sub: true });
    M.build();
    return M;
  }
  /* 臉的骨頭：依位置算權重（雕塑時全部綁在頭上） */
  function faceSkin(g, M) {
    var p = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, BI = M.boneIdx, i, q;
    for (i = 0; i < p.length / 3; i++) {
      var x = p[i * 3], y = p[i * 3 + 1] - HC[1], z = p[i * 3 + 2] - HC[2], ax = Math.abs(x), W = {}, rest = 1, k = x < 0 ? 'L' : 'R';
      var put = function (n, w) { w = Math.min(rest, Math.max(0, w)); if (w > 0.004) { W[n] = (W[n] || 0) + w; rest -= w; } };
      var neck = sm(-0.140, -0.205, y); put('neck', neck);
      put('chin2', 0.75 * sm(-0.108, -0.135, y) * sm(-0.05, 0.03, z));
      var inX = 1 - sm(0.038, 0.062, ax), top = lerp(MY + 0.034, MY + 0.0035, inX), bot = lerp(MY - 0.045, MY - 0.0035, inX), jw = sm(top, bot, y) * sm(-0.050, 0.035, z) * (1 - sm(0.085, 0.112, ax) * 0.5);
      var c = 0.80 * gau(ax - 0.0445, (y - MY) * 0.9, (z - 0.090) * 0.7, 0.0235); put('mc' + k, c);
      put('lipU', y > MY ? 0.72 * Math.exp(-Math.pow((y + 0.046) / 0.016, 2) - x * x / 0.0009) * sm(0.075, 0.095, z) : 0);
      put('ck' + k, 0.78 * gau(ax - 0.060, y + 0.022, z - 0.088, 0.0330));
      put('br' + k, 0.85 * Math.exp(-Math.pow((ax - 0.042) / 0.034, 2) - Math.pow((y - 0.056) / 0.021, 2)) * sm(0.040, 0.070, z));
      put('jaw', jw * rest); put('head', rest);
      var L = Object.keys(W).map(function (n) { return [BI[n], W[n]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4), t = 0; L.forEach(function (e) { t += e[1]; });
      for (q = 0; q < 4; q++) { si[i * 4 + q] = L[q] ? L[q][0] : 0; sw[i * 4 + q] = L[q] ? L[q][1] / t : 0; }
    }
    return g;
  }

  /* 右手（白手套）：手掌、四指、拇指、捲起來的袖口。左手鏡射 */
  function buildHand() {
    var M = sculptor({ cell: 0.0060, soft: 0.0060, matSoft: 0.004, aoScale: 0.030, aoAmt: 0.9, dispMax: 0.003 }), G = HGR, A = M.A;
    var ax = SG.SDF.P;
    A(P.cone(hp(-0.032, 0, 0), hp(0.014, 0, 0), 0.0290 * G, 0.0260 * G), 'haR', 0);
    A(P.sphere(hp(0.044, 0.025, 0.013), 0.0205 * G), 'haR', 0.016); A(P.cone(hp(0.030, -0.021, 0.009), hp(0.066, -0.027, 0.008), 0.0180 * G, 0.0165 * G), 'haR', 0.016);
    FG.forEach(function (g, i) {
      var q = fingerPts(g), X = q.map(function (p) { return hp(p[0], p[1], p[2]); }), r = g.r * G;
      A(P.cone(hp(0.018, g.t * 0.60, 0.000), X[0], 0.0190 * G, r * 1.22), 'haR', 0.012);
      A(P.cone(X[0], X[1], r * 1.12, r * 1.02), g.n + '0R', 0.0042);
      A(P.chain([pr(X[1], r * 1.08), pr(X[2], r * 0.98), pr(X[3], r * 0.90)]), g.n + '1R', 0.0030);
    });
    var T = TH.map(function (p) { return hp(p[0], p[1], p[2]).concat(p[3] * G); });
    A(P.sphere(T[0].slice(0, 3), T[0][3]), 'haR', 0.016);
    A(P.cone(T[0].slice(0, 3), T[1].slice(0, 3), T[0][3], T[1][3]), 't0R', 0.010);
    A(P.chain([T[1], T[2], T[3]]), 't1R', 0.005);
    FG.length && A(P.cone(hp(-0.040, 0, 0), hp(-0.026, 0, 0), 0.0385 * G, 0.0350 * G), 'haR', 0.004);
    M.build();
    return M;
  }

  /* 右鞋：翹頭大皮鞋 */
  function buildShoe() {
    var M = sculptor({ cell: 0.0135, soft: 0.018, matSoft: 0.006, aoScale: 0.07, aoAmt: 0.9, dispMax: 0.003 }), A = M.A, X = function (x, y, z) { return [AN[0] + x, AN[1] + y, AN[2] + z]; };
    A(P.ellipsoid(X(0, -0.060, -0.045), [0.066, 0.056, 0.078]), 'ftR', 0);
    A(P.cone(X(0, -0.030, -0.012), X(0, 0.040, -0.006), 0.064, 0.066), 'ftR', 0.030);
    A(P.cone(X(0, -0.052, 0.010), X(0.004, -0.066, 0.150), 0.064, 0.056), 'ftR', 0.030);
    A(P.ellipsoid(X(0.006, -0.056, 0.245), [0.096, 0.063, 0.108]), 'toR', 0.030);
    A(P.chain([X(0.008, -0.058, 0.310).concat(0.054), X(0.010, -0.030, 0.372).concat(0.033), X(0.011, 0.018, 0.396).concat(0.017)]), 'toR', 0.022);
    A(P.box(X(0, -0.112, -0.050), [0.060, 0.016, 0.064], 0.014), 'ftR', 0.004);
    A(P.box(X(0.004, -0.116, 0.080), [0.056, 0.012, 0.110], 0.011), 'ftR', 0.006);
    A(P.ellipsoid(X(0.006, -0.117, 0.225), [0.108, 0.012, 0.132]), 'toR', 0.008);
    M.build();
    return M;
  }

  /* ==================================================================== 直接寫頂點的零件 */
  /* 眼球、眼皮、牙齒、舌頭 */
  function faceParts(X, BI) {
    var H = function (p) { return add(HC, p); };
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', c = H(mir(EYE, s)), i;
      X.ball(c, ER, 11, 5, function (d) { return { b: [[BI['ey' + k], 1]], S: [d[0], d[1], d[2], 5], U: [s, 0, 0, 0], ao: 0.9 }; }, { axis: [0, 0, 1], to: PI * 0.62 });
      // 上下眼皮：貼著眼球的殼，邊緣有厚度（往裡折一排）
      [1, -1].forEach(function (u) {
        var nu = 8, nv = 3;
        X.grid(nu, nv, function (i, j) {
          var a = lerp(-1.15, 1.15, i / nu), e = u > 0 ? lerp(0.40, 0.24, Math.abs(a) / 1.15) : lerp(-0.34, -0.12, Math.abs(a) / 1.15), t = j === 0 ? e : lerp(e, u > 0 ? 1.45 : -1.25, (j - 1) / (nv - 1)), r = j === 0 ? ER + 0.0004 : ER + 0.0026;
          var d = [Math.sin(a) * Math.cos(t), Math.sin(t), Math.cos(a) * Math.cos(t)];
          return { p: add(c, d, r), b: [[BI[(u > 0 ? 'lu' : 'll') + k], 1]], S: [0, j === 0 ? 1 : 0, u, 3], U: [0, 0, 1, 0], ao: j === 0 ? 0.6 : j === nv ? 0.6 : 1 };
        }, { out: function (p) { return sub(p, c); } });
      });
    });
    // 牙齒：上排、下排各一條弧（每顆的分界在著色器裡畫）
    [1, -1].forEach(function (u) {
      X.grid(12, 2, function (i, j) {
        var t = i / 12 * 2 - 1, a = t * 1.12, v = j / 2, rx = 0.0355, rz = 0.040, y = u > 0 ? MY + 0.0135 - 0.0145 * v : MY - 0.0150 + 0.0115 * v;
        return { p: H([Math.sin(a) * rx, y, 0.050 + Math.cos(a) * rz + (j === 1 ? 0.0015 : 0)]), b: [[BI[u > 0 ? 'head' : 'jaw'], 1]], S: [t, v, u, 7], ao: 0.85 - 0.25 * Math.abs(t) };
      }, { out: function (p) { return [p[0], 0, p[2] - HC[2] - 0.03]; } });
    });
    X.grid(6, 5, function (i, j) {                         // 舌頭
      var x = i / 6 * 2 - 1, v = j / 5, tip = Math.pow(v, 4), w = 0.0235 * Math.sqrt(1 - Math.pow(Math.max(0, v - 0.45) / 0.56, 2) * 0.72);
      return { p: H([x * w, MY - 0.0145 + 0.0065 * (1 - x * x) * (1 - 0.6 * tip) - 0.0025 * Math.exp(-x * x * 14) * (1 - tip) - 0.004 * v * v, 0.028 + 0.062 * v - 0.0085 * x * x * tip]), b: [[BI.tongue, 1]], S: [x, v, 1, 4], ao: 0.75 };
    }, { out: UP });
  }

  /* 帽子：壓凹的小禮帽，紅帽帶上插一支飛鏢、一張撲克牌。離開頭之後看得到裡面 */
  function hatParts(X, BI) {
    var c = add(HC, HATP), A = HATU, U = norm(cross([0, 0, 1], A)), W = cross(A, U), b = [[BI.hat, 1]];
    var at = function (a, h, r) { return add(add(add(c, A, h), U, Math.cos(a) * r), W, Math.sin(a) * r); };
    var dent = function (p, k, a) { var h = dot(sub(p, c), A), q = sm(0.03, 0.15, h); return add(add(p, W, -0.013 * q * Math.pow(Math.max(0, Math.cos(a - 0.9)), 3)), U, 0.012 * q * Math.sin(h * 26 + a)); };
    var brim = function (p, k, a) { var d = sub(p, c), h = dot(d, A), r = len(sub(d, mul(A, h))), q = sm(0.085, 0.140, r); return h < 0.03 ? add(p, A, q * (0.018 * Math.pow(Math.abs(Math.cos(a)), 2) - 0.010 * Math.pow(Math.abs(Math.sin(a)), 2) + 0.006 * Math.sin(a * 3 + 1))) : dent(p, k, a); };
    var prof = [[-0.002, 0.084], [-0.006, 0.112], [0.001, 0.142], [0.006, 0.143], [0.004, 0.112], [0.010, 0.0875], [0.045, 0.0850], [0.110, 0.0880], [0.163, 0.0985], [0.174, 0.0950], [0.169, 0.055], [0.166, 0.0]];
    var hatA = [0.55, 0.55, 1, 1, 0.62, 0.62], hatK = function (k) { return k < 3 ? 2 : k < 6 ? 1 : k < 7 ? 0.5 : 0; }, hatOut = function (p) { var d = sub(p, c), h = dot(d, A); return h > 0.15 ? A : h < 0.0 ? mul(A, -1) : sub(d, mul(A, h)); };
    // 帽簷單獨一圈、分得細（大特寫時邊緣才是圓的）；帽身分得粗
    X.lathe(c, A, prof.slice(0, 5), 28, function (k, i, a) { return { b: b, S: [i / 28, prof[k][0], hatK(k), 13], U: [prof[k][1], 0, 0, 0], ao: hatA[k], w: 0.6 }; }, { warp: brim, out: function (p) { var d = sub(p, c), h = dot(d, A); return h < 0.0 ? mul(A, -1) : A; } });
    X.lathe(c, A, [[0.0015, 0.124]].concat(prof.slice(5)), 14, function (k, i, a) { k += 4; return { b: b, S: [i / 14, prof[k][0], hatK(k), 13], U: [prof[k][1], 0, 0, 0], ao: k < 6 ? hatA[k] : 1, w: 0.6 }; }, { warp: brim, out: hatOut });
    var inn = [[-0.002, 0.084], [0.060, 0.080], [0.128, 0.082], [0.132, 0.0]];                                                            // 裡面：紅緞襯裡
    X.lathe(c, A, inn, 12, function (k, i) { return { b: b, S: [i / 12, k / 3, 3, 13], ao: 0.75 - 0.18 * k }; }, { inside: true, out: function (p) { var d = sub(p, c), h = dot(d, A); return h > 0.12 ? mul(A, -1) : mul(sub(d, mul(A, h)), -1); } });
    // 飛鏢：從帽帶斜插上去；撲克牌塞在旁邊
    var d0 = at(0.55, 0.016, 0.094), dd = norm(add(add(A, U, 0.42), W, 0.10)), dp = function (t) { return add(d0, dd, t); };
    X.tube([[0, 0.0013], [0.040, 0.0016], [0.041, 0.0052], [0.092, 0.0060], [0.096, 0.0034], [0.150, 0.0030]].map(function (q) { return pr(dp(q[0]), q[1]); }), 5, function (k) { return { b: b, S: [0, [0, 0.040, 0.041, 0.092, 0.096, 0.15][k], 0, 16] }; });
    for (var f = 0; f < 2; f++) (function (f) {
      var n = norm(f ? cross(dd, U) : cross(dd, cross(dd, U))), sd = cross(dd, n);
      X.grid(2, 2, function (i, j) { var x = i - 1, v = j / 2, w = [0.008, 0.024, 0.019][j]; return { p: add(add(dp(0.128 + 0.052 * v), sd, x * w), n, 0.0006), b: b, S: [x, v, 1 + f, 16] }; }, { out: n, back: function (v) { v.p = add(v.p, n, -0.0012); return v; } });
    })(f);
    var ca = at(1.62, 0.012, 0.0905), cn = norm(sub(ca, add(c, A, 0.012))), cu = norm(add(add(A, cross(cn, A), 0.34), cn, 0.05)), cs = cross(cu, cn);
    X.grid(2, 2, function (i, j) { var x = i - 1, v = j / 2; return { p: add(add(add(ca, cu, v * 0.082), cs, x * 0.027), cn, 0.003 + 0.006 * v * v + 0.003 * (1 - x * x)), b: b, S: [x, v * 2 - 1, 0, 15] }; }, { out: cn, back: function (v) { v.p = add(v.p, cn, -0.0014); v.S = [v.S[0], v.S[1], 1, 15]; return v; } });
  }

  /* 頭髮：兩側炸開的橘紅亂髮（裡面一團實心＋外面一絡一絡鏤空的髮片）＋後腦一圈；頭頂是禿的。髮片只往外、往後長，不可以蓋到臉 */
  function hairParts(X, BI) {
    var v0 = X.P.length / 3, card = function (p0, d, L, w, dr, rnd, tw, b, b1) {
      var sd = norm(cross(d, tw)), nn = cross(sd, d), rad = norm(add(d, nn, 0.30)), rad2 = norm(add(d, nn, -0.30));
      X.grid(1, 3, function (i, j) { var x = i * 2 - 1, t = j / 3; return { p: add(add(add(add(p0, d, L * t), nn, dr * L * t * t), UP, -0.20 * L * t * t), sd, x * w * (0.62 + 0.62 * t)), b: t < 0.3 ? b : b1, S: [x, t, rnd, 8], U: [1, 0, 0, 0], ao: 0.45 + 0.55 * t, n0: rad }; }, { out: nn, back: function (v) { v.n0 = rad2; return v; } });
    };
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', c = add(HC, mir([0.106, 0.022, -0.046], s)), b = [[BI['hr' + k], 0.8], [BI.head, 0.2]], b1 = [[BI['hr' + k], 1]], i, n = 0, ax = norm([s, 0.10, -0.30]), prof = [], K = 5;
      for (i = 0; i <= K; i++) prof.push([-Math.cos(PI * i / K) * 0.058, Math.sin(PI * i / K) * 0.072]);
      X.lathe(c, ax, prof, 9, function (k, i, a) { return { b: b1, S: [i / 9, k / K, 0.3, 8], U: [0, 0, 0, 0], ao: 0.30 + 0.30 * k / K }; }, { warp: function (p, k, a) { var q = sub(p, c), m = 1 + 0.26 * N3(q[0] * 21 + 7 * s, q[1] * 21, q[2] * 21); return add(c, q, m); }, out: function (p) { return sub(p, c); } });
      // 太陽穴前面：貼著往外梳，蓋住裡面那一團（絕不往臉的方向長）
      for (i = 0; i < 4; i++) { var fy = lerp(-0.056, 0.060, i / 3), fd = norm([s * 0.86, 0.10 + fy * 5.5, -0.34]); card(add(c, [-s * 0.004, fy * 0.80, 0.046 - 9 * fy * fy]), fd, 0.120 + 0.030 * hsh(i * 2.3 + s), 0.036, -0.10, hsh(i * 4.7 + s * 5), [0, 0.12, 1], b, b1); }
      for (i = 0; i < 44; i++) {
        var y = 1 - 2 * (i + 0.5) / 44, th = i * 2.39996 + s, r = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(th) * r, y, Math.sin(th) * r];
        if (dot(d, ax) < 0.12 || d[2] > 0.42 || d[1] > 0.72) continue;
        n++; d = norm(add(d, [s * 0.15, 0.10, -0.12]));
        card(add(c, [d[0] * 0.050, d[1] * 0.064, d[2] * 0.058]), d, 0.105 + 0.070 * hsh(i * 3.7 + s), 0.036 + 0.014 * hsh(i * 5.1 + s), 0.5 * (hsh(i * 7.7) - 0.5), hsh(i * 1.7 + s * 3), norm([hsh(i) - 0.5, hsh(i + 9) - 0.5, hsh(i + 17) - 0.5]), b, b1);
      }
    });
    // 後腦：從左耳繞到右耳
    var bh = [[BI.head, 1]], q = [], i, j; for (j = 0; j <= 6; j++) { var a = lerp(-1.25, 1.25, j / 6), m = 1 + 0.25 * N3(j * 1.7, 3.3, 0.4); q.push([HC[0] + Math.sin(a) * 0.104, HC[1] - 0.034 + 0.010 * Math.cos(a), HC[2] - 0.014 - Math.cos(a) * 0.106, 0.034 * m, 0.048 * m]); }
    X.tube(q, 6, function (k, i, t) { return { b: bh, S: [t * 2, i / 6, 0.6, 8], U: [0, 0, 0, 0], ao: 0.62 }; });
    for (j = 0; j < 7; j++) { var e = lerp(-1.02, 1.02, j / 6), o = [Math.sin(e), 0, -Math.cos(e)], dd = norm([o[0] * 0.75, -0.42 + 0.5 * (hsh(j * 2.9) - 0.4), o[2] * 0.75]); card([HC[0] + o[0] * 0.112, HC[1] - 0.030 - 0.014 * (j % 2), HC[2] - 0.014 + o[2] * 0.112], dd, 0.095 + 0.040 * hsh(j * 4.1), 0.044, 0.35 * (hsh(j * 3.3) - 0.5), hsh(j * 6.1 + 2), norm([o[0] * 0.5, 1, o[2] * 0.5]), bh, bh); }
    // 髮根黏在頭皮上，離頭皮越遠越跟著彈簧晃：整團一起移的話，頭一抖就會露出一條縫
    for (i = v0; i < X.P.length / 3; i++) {
      var x = X.P[i * 3], hk = x < 0 ? BI.hrL : BI.hrR; if (X.I[i * 4] !== hk && X.I[i * 4 + 1] !== hk) continue;
      var far = len([x / 0.098, (X.P[i * 3 + 1] - HC[1]) / 0.160, (X.P[i * 3 + 2] - HC[2] + 0.010) / 0.118]) - 1, wt = Math.pow(c01((far - 0.18) / 1.15), 1.25);
      for (q = 0; q < 4; q++) { X.I[i * 4 + q] = q ? BI.head : hk; X.W[i * 4 + q] = q === 0 ? wt : q === 1 ? 1 - wt : 0; }
    }
  }

  /* 荷葉邊：一圈 = 褶數 × 4 個點；o = { c 中心, A 軸, r0/r1 內外半徑, n 褶數, h 褶的高度, drop 外緣往下垂, base(方向, 半徑, 褶高) → 沿軸抬多少（領子用：永遠浮在身體表面上）, over + gap(v, 褶) → 疊在另一圈上面，離它多高 }；回傳這一圈每一點的半徑與高度 */
  function frill(X, o) {
    var U = norm(cross([0, 0, 1], o.A)), W = cross(o.A, U), Q = o.q || 4, nu = o.n * Q, nv = o.nv || 2, seed = o.seed || 0, H = [], i, j, t;
    var dir = function (a) { return add(mul(U, Math.cos(a)), W, Math.sin(a)); }, amp = function (v) { return o.h * (0.20 + 0.80 * v); }, R = function (i, v) { var j1 = hsh(Math.floor((i % nu) / Q) * 3.1 + seed); return lerp(o.r0, o.r1 * (0.94 + 0.12 * j1), v); };
    if (o.base) for (j = 0; j <= nv; j++) {
      var row = []; for (i = 0; i < nu; i++) row.push(o.base(dir(TAU * i / nu), R(i, j / nv), amp(j / nv)));
      for (t = 0; t < 3; t++) row = row.map(function (h, i) { return Math.max(h * 0.5 + (row[(i + 1) % nu] + row[(i + nu - 1) % nu]) * 0.25, h - 0.010); });
      H.push(row);
    }
    var sheet = { R: [], Y: [], n: nu }, rad = function (k, v) { return R(k, v) * (1 - 0.030 * v * (1 - Math.sin(TAU * k / Q)) * 0.5); }, below = function (k, r) {      // 下面那一圈在半徑 r 的地方有多高
      var S = o.over, a, b, j; for (j = 1; j < S.R.length - 1 && r > S.R[j][k]; j++); a = S.R[j - 1][k]; b = S.R[j][k]; return lerp(S.Y[j - 1][k], S.Y[j][k], c01((r - a) / (b - a)));
    };
    for (j = 0; j <= nv; j++) { sheet.R.push([]); sheet.Y.push([]); for (i = 0; i < nu; i++) { var s1 = Math.sin(TAU * i / Q), rr = rad(i, j / nv); sheet.R[j].push(rr); sheet.Y[j].push(o.over ? below(i, rr) + o.gap(j / nv, s1) : (o.base ? H[j][i] : -o.drop * (j / nv) * (j / nv)) + s1 * amp(j / nv) * (0.80 + 0.40 * hsh(Math.floor(i / Q) * 3.1 + seed))); } }
    if (o.over) for (i = 0; i < nu; i++) for (j = 1; j <= nv; j++) for (t = 1; t < o.over.R.length - 1; t++) {      // 下面那一圈的折點也要蓋得過
      var k1 = o.over.R[t][i], ra = sheet.R[j - 1][i], rb = sheet.R[j][i]; if (k1 <= ra || k1 >= rb) continue; var u1 = (k1 - ra) / (rb - ra), lack = o.over.Y[t][i] + 0.012 - lerp(sheet.Y[j - 1][i], sheet.Y[j][i], u1); if (lack > 0) { sheet.Y[j - 1][i] += lack; sheet.Y[j][i] += lack; }
    }
    X.grid(nu, nv, function (i, j) {
      var a = TAU * i / nu, v = j / nv, k = i % nu, f = Math.floor(k / Q), j1 = hsh(f * 3.1 + seed), ph = TAU * k / Q, sn = Math.sin(ph), r = sheet.R[j][k], y = sheet.Y[j][k], an = a + (j1 - 0.5) * 0.05 * v;
      if (o.keep && i < nu && j && (j === nv ? k % Q !== 1 : k % Q === 3)) o.keep(add(add(o.c, dir(an), r), o.A, y), o.b(an, v, r));
      return { p: add(add(o.c, dir(an), r), o.A, y), b: o.b(an, v, r), S: [i / Q, v, o.id || 0, 11], U: [0, 0, 0, 0], ao: (0.50 + 0.50 * v) * (0.76 + 0.24 * sn), w: 0.8 };
    }, { wrap: true, out: o.flat ? mul(o.A, -1) : o.A, back: o.flat ? null : function (v) { v.p = add(v.p, o.A, -0.004); v.ao *= 0.60; return v; } });
    return sheet;
  }
  var COL = [];                                            // 領子上要檢查的點：{ p 靜止時的位置, w 前後左右四根骨頭的權重, c 胸口的權重 }
  function frills(X, BI, W3) {
    /* 兩層荷葉領：同一個中心、同一條軸、褶子對著褶子，上層每一點都墊在下層上面。權重只看方向與離脖子多遠，兩層一樣，
     * 所以不管骨頭怎麼動，上下永遠隔著同樣的距離，不會互相穿過（以前兩層褶數不同、權重不同，站著就穿了） */
    var CC = [0, 1.446, -0.014], AX = norm([0, 1, 0.20]), R0 = 0.112, R1 = 0.372, U = norm(cross([0, 0, 1], UP));
    var ring = function (a, v, r) {                              // 前後左右四根骨頭
      var x = U[0] * Math.cos(a), z = cross(UP, U)[2] * Math.sin(a), e = c01((r - R0) / (R1 - R0)), w = 0.10 + 0.80 * e * e, F = Math.max(0, z), B = Math.max(0, -z), S = Math.max(0, -x), D = Math.max(0, x), t = F * F + B * B + S * S + D * D, L = [[BI.rfF, F * F], [BI.rfB, B * B], [BI.rfS, S * S], [BI.rfD, D * D]].filter(function (e) { return e[1] > 1e-4; }).slice(0, 3);
      return L.map(function (e) { return [e[0], e[1] / t * w]; }).concat([[BI.chest, 1 - w]]);
    };
    // 下層鋪在肩膀與胸口上（軸往前傾，前面低、後面高），上層托著雙下巴
    var low = frill(X, { c: CC, A: AX, r0: R0, r1: R1, n: 11, h: 0.036, nv: 3, b: ring, seed: 1, id: 0, keep: function (p, b) { var w = [0, 0, 0, 0], c = 0; b.forEach(function (e) { var q = [BI.rfF, BI.rfB, BI.rfS, BI.rfD].indexOf(e[0]); if (q < 0) c += e[1]; else w[q] += e[1]; }); COL.push({ p: av(p), w: w, c: c }); }, base: function (d, r, am) {
      var v = (r - R0) / (R1 - R0), y = 0.03 * v - 0.10 * v * v, clr = 0.010 + am * 0.95, i, p, e; for (i = 0; i < 40; i++) { p = add(add(CC, d, r), AX, y); e = W3.dist(p); if (e > clr) break; y += Math.max(0.0015, (clr - e) * 0.7); } return y;
    } });
    frill(X, { c: CC, A: AX, r0: 0.106, r1: 0.262, n: 11, h: 0.030, nv: 2, b: ring, seed: 1, id: 1, over: low, gap: function (v, sn) { return lerp(0.034, 0.024, v) + 0.007 * v * sn; } });
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', w = add(WR, FDIR, -0.030);
      frill(X, { c: mir(w, s), A: mir(FDIR, s), r0: 0.044, r1: 0.096, n: 8, q: 3, nv: 1, h: 0.013, drop: -0.012, b: function (a, v) { return [[BI['fa' + k], 1 - 0.20 - 0.35 * v], [BI['ha' + k], 0.20 + 0.35 * v]]; }, seed: 9 + s, id: 2 });
      frill(X, { c: mir([0.230, 0.262, -0.008], s), A: [0, -1, 0], r0: 0.072, r1: 0.138, n: 9, q: 3, nv: 1, h: 0.014, drop: -0.020, b: function () { return [[BI['kn' + k], 1]]; }, seed: 13 + s, id: 2, flat: true });
    });
  }

  /* 金鈕釦、皮帶、飛鏢袋、鞋尖的鈴鐺、雜耍球 */
  function gear(X, BI, W) {
    var i;
    // ---- 鈕釦：肚子撐得快爆開；正中央那顆就是紅心 ----
    [[1.300, 0.0270, 0], [1.195, 0.0270, 0], [1.090, 0.0270, 0], [0.985, 0.0350, 1], [0.880, 0.0270, 0]].forEach(function (q) {
      var p = W.surf([0, q[0], 0.0], [0, 0, 1], 0), n = W.nrm(p), b = W.skin(p), r = q[1];
      X.lathe(add(p, n, -0.005), n, [[0, r], [0.012, r * 1.02], [0.0125, r * 0.72], [0.017, 0]], q[2] ? 12 : 9, function (k, i, a) { return { b: b, S: [Math.cos(a) * [1, 1, 0.74, 0][k], Math.sin(a) * [1, 1, 0.74, 0][k], q[2], 12], ao: k ? 1 : 0.6 }; }, { ref: UP, out: function (x) { return add(sub(x, p), n, 0.02); } });
    });
    // ---- 皮帶：壓在肚子底下，後面高、前面低 ----
    var nb = 22;
    X.grid(nb, 3, function (i, j) {
      var a = TAU * i / nb, y = lerp(0.735, 0.800, 0.5 - 0.5 * Math.sin(a)) + 0.0, d = [Math.cos(a), 0, Math.sin(a)], h = [-0.026, -0.024, 0.024, 0.026][j], p = W.surf([0, y + h, 0], d, (j === 0 || j === 3) ? -0.006 : 0.010);
      return { p: p, b: W.skin(p), S: [i / nb, j / 3, 0, 17], U: [0, 0, 0, 0], ao: 0.75, dA: 1 };
    }, { wrap: true, out: function (p) { return [p[0], 0, p[2]]; } });
    // ---- 飛鏢袋：兩條皮環套在皮帶上，縮口的皮袋掛在正下方；背面照著大腿的形狀壓平，貼在褲管上。露出三支飛鏢的尾翼 ----
    var pb = [[BI.pouch, 1]], pc = add(POU, [0, -0.004, 0]), pt = [-PDIR[2], 0, PDIR[0]], pr0 = dot(pc, PDIR), bk = {};
    var bodyR = function (y) { var k = Math.round(y * 500); if (bk[k] === undefined) bk[k] = dot(W.surf([0, y, 0], PDIR, 0), PDIR); return bk[k]; };
    var hug = function (p, k, a, fr) {
      var q = sub(p, pc), h = q[1], m = fr ? 1 + 0.10 * Math.sin(a * 5) : 1, r = dot(q, PDIR) * m, t = dot(q, pt) * m * 1.05, e; r *= r < 0 ? 0.72 : 0.94;
      e = add(add([0, p[1], 0], PDIR, pr0 + r + (bodyR(p[1]) + 0.050 - pr0) * sm(-0.020, -0.110, h)), pt, t); q = W.dist(e); return q < 0.004 ? add(e, PDIR, 0.004 - q) : e;
    };
    var prof = [[-0.218, 0.0], [-0.213, 0.045], [-0.184, 0.075], [-0.126, 0.085], [-0.064, 0.068], [-0.031, 0.045], [-0.013, 0.055], [0.006, 0.066]];
    X.lathe(pc, UP, prof, 10, function (k, i) { return { b: pb, S: [i / 10, k / 7, 1, 17], ao: k === 5 ? 0.55 : k < 2 ? 0.7 : 0.88, dA: 1 }; }, { warp: function (p, k, a) { return hug(p, k, a, k >= 6); }, out: function (p) { return p[1] < pc[1] - 0.2 ? [0, -1, 0] : sub([p[0], 0, p[2]], mul(PDIR, bodyR(p[1]) + 0.050)); } });
    X.lathe(pc, UP, [[0.006, 0.066], [-0.030, 0.042], [-0.090, 0.050], [-0.092, 0.0]], 10, function (k, i) { return { b: pb, S: [i / 10, k / 3, 2, 17], ao: [0.8, 0.45, 0.2, 0.15][k], dA: 1 }; }, { warp: function (p, k, a) { var q = hug(p, k, a, k === 0); return k > 1 ? add(q, PDIR, 0.010) : q; }, inside: true });
    // 皮環：從皮帶後面翻過來，包住皮帶，下端收進袋口後面；跟著皮帶走，袋子拿走了環還在
    [-1, 1].forEach(function (s) {
      var l = 0.041 * s, wb = W.skin(W.surf([pt[0] * l, PBY, pt[2] * l], PDIR, 0.01)), Y = [0.796, 0.7895, PBY, 0.7275, 0.694], F = [-0.006, 0.0125, 0.0150, 0.0130, 0.004];
      X.grid(1, 4, function (i, j) { var u = l + (i - 0.5) * 0.034; return { p: W.surf([pt[0] * u, Y[j], pt[2] * u], PDIR, F[j]), b: wb, S: [2 + j / 4, i, 0, 17], ao: [0.55, 0.9, 1, 0.8, 0.4][j], dA: 1 }; }, { out: PDIR });
    });
    // 束口繩打結後垂下來的兩截
    [-1, 1].forEach(function (s) {
      var o = hug(add(add(pc, [0, -0.031, 0]), PDIR, 0.050), 5, 0), L = [[0, 0.004, 0.0042], [0.022, 0.012 + 0.004 * s, 0.0036], [0.062 + 0.012 * s, 0.026, 0.0052]];
      X.tube(L.map(function (q) { var p = add(add(o, pt, s * (0.005 + q[0] * 0.30)), UP, -q[0]); return pr(add(p, PDIR, q[1]), q[2]); }), 3, function (k) { return { b: pb, S: [3 + k / 2, 0.5, 0, 17], ao: 0.9, dA: 1 }; });
    });
    [[0.012, 0.018, 0.25], [-0.020, 0.004, -0.10], [0.014, -0.020, 0.05]].forEach(function (q, n) {
      var o = add(pc, [q[0], -0.055, q[1]]), dd = norm([q[2], 1, q[1] * 6]);
      X.tube([pr(o, 0.0035), pr(add(o, dd, 0.075), 0.0035)], 4, function (k) { return { b: pb, S: [0, 0.12, 0, 16] }; });
      for (var f = 0; f < 2; f++) (function (f) { var nn = f ? norm(cross(dd, [0, 0, 1])) : norm(cross(dd, [1, 0, 0])), sd = cross(dd, nn); X.grid(1, 2, function (i, j) { var x = i * 2 - 1, w = [0.006, 0.023, 0.018][j]; return { p: add(add(o, dd, 0.062 + 0.026 * j), sd, x * w), b: pb, S: [x, j / 2, 4, 16] }; }, { out: nn, back: function (v) { v.p = add(v.p, nn, -0.001); return v; } }); })(f);
    });
    // ---- 鞋尖的鈴鐺 ----
    [-1, 1].forEach(function (s) { X.ball(mir([AN[0] + 0.0115, AN[1] + 0.046, AN[2] + 0.395], s), 0.0235, 7, 4, function (d) { return { b: [[BI['to' + (s < 0 ? 'L' : 'R')], 1]], S: [d[0], d[1], 2, 12] }; }); });
    // ---- 雜耍球 ----
    for (i = 0; i < 5; i++) (function (i) { X.ball([0, 0, 0], RB, 9, 6, function (d) { return { b: [[BI['b' + i], 1]], S: [d[0], d[1], d[2], 14], U: [i, 0, 0, 0] }; }); })(i);
  }
  /* 手套的根部留在袖子裡、跟著前臂，過了手腕才漸漸跟著手轉：彎手腕時是布在彎，不會整隻手套從袖子旁邊戳出來 */
  function cuffSkin(g, BI) {
    var p = g.attributes.position.array, A = g.attributes.skinIndex, W = g.attributes.skinWeight, si = A.array, sw = W.array, nz = W.normalized ? (sw instanceof Uint8Array ? 255 : 65535) : 1, i, e, f, w, lo, o, x, y, z, a, r;
    for (i = 0; i < p.length / 3; i++) {
      f = ((p[i * 3] - WR[0]) * HF[0] + (p[i * 3 + 1] - WR[1]) * HF[1] + (p[i * 3 + 2] - WR[2]) * HF[2]) / HGR; w = 1 - sm(-0.020, 0.036, f); if (w < 0.004) continue;
      // 開口加寬，整圈包住袖子的末端，不會露出歪一邊的袖管
      x = p[i * 3] - WR[0]; y = p[i * 3 + 1] - WR[1]; z = p[i * 3 + 2] - WR[2]; a = x * HF[0] + y * HF[1] + z * HF[2]; x -= HF[0] * a; y -= HF[1] * a; z -= HF[2] * a; r = Math.sqrt(x * x + y * y + z * z); if (r > 1e-4) { o = 0.0175 * (1 - sm(-0.014, 0.026, f)) * Math.min(1, r / 0.030) / r; p[i * 3] += x * o; p[i * 3 + 1] += y * o; p[i * 3 + 2] += z * o; }
      for (lo = 0, e = 1; e < 4; e++) if (sw[i * 4 + e] < sw[i * 4 + lo]) lo = e; for (o = 0, e = 0; e < 4; e++) if (e !== lo) o += sw[i * 4 + e]; for (e = 0; e < 4; e++) if (e !== lo) sw[i * 4 + e] = sw[i * 4 + e] / (o || 1) * nz * (1 - w); si[i * 4 + lo] = BI.faR; sw[i * 4 + lo] = nz * w;
    }
  }
  /* 袖子：權重照「離手肘多遠」重新分，彎的時候是一段弧，不是一條折線。骨頭的順序固定成上臂、前臂，著色器靠它知道彎了多少、內側在哪一邊
   * （js/matcap.js 的「手肘的皺褶」）；aU.z = 離手肘多遠、aU.w = 1 */
  function big(x, y) { return y[1] - x[1]; }
  function armSkin(g, BI) {
    var p = g.attributes.position.array, W = g.attributes.skinWeight, si = g.attributes.skinIndex.array, sw = W.array, U = g.attributes.aU.array, one = W.normalized ? (sw instanceof Uint8Array ? 255 : 65535) : 1, D = norm(add(ADIR, FDIR)), i, e;
    for (i = 0; i < p.length / 3; i++) {
      var k = p[i * 3] < 0 ? 'L' : 'R', sh = BI['sh' + k], el = BI['el' + k], fa = BI['fa' + k], a = 0, f = 0, m = 0, L = [];
      for (e = 0; e < 4; e++) { var b = si[i * 4 + e], w = sw[i * 4 + e] / one; if (b === sh) a += w; else if (b === el) f += w; else if (b === fa) m += w; else if (w > 0) L.push([b, w]); }
      var sum = a + f + m; if (sum < 0.02) continue;
      var s = dot(sub([Math.abs(p[i * 3]), p[i * 3 + 1], p[i * 3 + 2]], EL), D), t = sm(-0.085, 0.085, s), far = f + m, r;
      L.push([fa, far > 0 ? sum * t * m / far : 0]); L.sort(big); L = [[sh, sum * (1 - t)], [el, sum * t * (far > 0 ? f / far : 1)]].concat(sum > 0.6 ? L.slice(0, 2) : L); if (sum <= 0.6) L = L.sort(big).slice(0, 4); r = L.reduce(function (q, x) { return q + x[1]; }, 0);
      for (e = 0; e < 4; e++) { si[i * 4 + e] = L[e] ? L[e][0] : 0; sw[i * 4 + e] = L[e] ? L[e][1] / r * one : 0; }
      U[i * 4 + 2] = s; U[i * 4 + 3] = sum > 0.6 && Math.abs(s) < 0.24 ? 1 : 0;
    }
  }
  /* 沿著雕好的身體表面找點、法線、權重 */
  function Wrap(M) {
    var g = M.geometry, p = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, n = p.length / 3;
    M.cand = null;
    return {
      dist: function (q) { return M.dist(q[0], q[1], q[2]); },
      surf: function (o, d, off) { var t = 1.2, i, v; d = norm(d); for (i = 0; i < 90; i++) { v = M.dist(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < 0.0006) break; t -= Math.max(0.0006, v * 0.8); } return add(o, d, t + (off || 0)); },
      nrm: function (q) { var e = 0.006, D = function (x, y, z) { return M.dist(q[0] + x, q[1] + y, q[2] + z); }; return norm([D(e, 0, 0) - D(-e, 0, 0), D(0, e, 0) - D(0, -e, 0), D(0, 0, e) - D(0, 0, -e)]); },
      skin: function (q) { var b = 1e9, k = 0, i, d; for (i = 0; i < n; i++) { d = (p[i * 3] - q[0]) * (p[i * 3] - q[0]) + (p[i * 3 + 1] - q[1]) * (p[i * 3 + 1] - q[1]) + (p[i * 3 + 2] - q[2]) * (p[i * 3 + 2] - q[2]); if (d < b) { b = d; k = i; } } return [0, 1, 2, 3].map(function (e) { return [si[k * 4 + e], sw[k * 4 + e]]; }).filter(function (e) { return e[1] > 0; }); }
    };
  }

  /* ==================================================================== 組裝 */
  function assemble(tm) {
    var t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
    var B = buildBody(); lap('body'); var H = buildHead(); lap('head'); var G = buildHand(); lap('hand'); var F = buildShoe(); lap('shoe');
    var BI = B.boneIdx, X = new Parts(), W = Wrap(B);
    faceParts(X, BI); hatParts(X, BI); hairParts(X, BI); frills(X, BI, W); gear(X, BI, W); lap('parts');
    var body = slim(B.geometry, 'clown', 'body'), head = slim(H.geometry, 'clown', 'head'), hand = slim(G.geometry, 'clown', 'hand'), shoe = slim(F.geometry, 'clown', 'shoe');
    var arm = boneMask(body, BI, ['shL', 'elL', 'faL', 'shR', 'elR', 'faR']), leg = boneMask(body, BI, ['hipL', 'knL', 'hipR', 'knR']);
    tag(body, function (x, y, z, i) { return [[0, 0, 0, 0], [arm(i), leg(i), 0, 0], 0, 1]; }); armSkin(body, BI);
    faceSkin(head, H);
    tag(head, function (x, y, z, i, ao) {
      var hx = x, hy = y - HC[1], hz = z - HC[2], e = Math.pow(hx / 0.047, 2) + Math.pow((hy - MY + (hz < 0.06 ? 0.003 : 0)) / 0.0165, 2), e2 = Math.pow(hx / 0.044, 2) + Math.pow((hy - MY + 0.004) / 0.031, 2) + Math.pow((hz - 0.045) / 0.047, 2), inM = (hz < 0.112 && e < 1.0 && hz > -0.01) || e2 < 1.0 ? 1 : 0;      // 口腔裡面（嘴縫那一片＋裡面那一團，上顎、下顎都算）
      return [[inM, 0, 0, 3], [0, 0, 0, 0], 0, 0];
    });
    var tagHand = function (x, y, z) { var q = sub([x, y, z], WR), k = 1 / HGR; return [[dot(q, HF) * k, dot(q, HT) * k, dot(q, HN) * k, 9], [0, 0, 0, 0], 0, 0.7]; };
    tag(hand, tagHand); cuffSkin(hand, BI);
    tag(shoe, function (x, y, z) { return [[x - AN[0], y - AN[1], z - AN[2], 10], [0, 0, 0, 0], 1, 0]; });
    var parts = X.geometry(), sizes = { body: body, head: head, hand: hand, shoe: shoe, parts: parts };
    var g = merge([body, head, hand, mirror(hand, B), shoe, mirror(shoe, B), parts]);
    tm.faces = {}; Object.keys(sizes).forEach(function (k) { tm.faces[k] = sizes[k].index.count / 3; }); tm.faces.all = g.index.count / 3; tm.verts = g.attributes.position.count;
    B.geometry = g; B.boneInverses = null; lap('merge');
    return B;
  }

  /* ==================================================================== 皮膚（逐點計算；烘進貼圖之後遊戲裡就不再算）
   *   aS.w = 部位：0 連身衣與背心、3 臉（白粉妝；眼皮也是）、4 舌頭、5 眼球、7 牙齒、8 頭髮、9 手套、10 皮鞋、11 荷葉布、12 黃金、13 帽子、14 雜耍球、15 撲克牌、16 飛鏢、17 皮帶與皮袋 */
  var MATOPT = { detA: 'leather', detB: 'linen', scaleA: 5.0, scaleB: 7.0, bumpA: 0.0016, bumpB: 0.0012, rim: [0.085, 0.10, 0.125, 3.0], footShadow: true };
  function skinHook(mat) {
    var base = mat.onBeforeCompile, v3 = function (a) { return 'vec3(' + a.map(function (x) { return x.toFixed(5); }).join(',') + ')'; }, L = function (h) { return v3(SG.lin(h)); };
    mat.onBeforeCompile = function (sh) {
      base(sh);
      var f = sh.fragmentShader, swap = function (a, b) { if (f.split(a).length !== 2) throw Error('小丑皮膚：著色器對不上 ' + a); f = f.split(a).join(b); };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;\nattribute vec4 aU;\nvarying vec4 vS;\nvarying vec4 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS; vU = aU;');
      swap('float gH = 0.5, gTone = 1.0, gRough = 0.0, gAO = 1.0;', `float gH = 0.5, gTone = 1.0, gRough = 0.0, gAO = 1.0;
varying vec4 vS;
varying vec4 vU;
vec3 hpE = vec3(0.0);                      // 自發光
float hpR = 0.8, hpM = 0.0, hpS = 1.0;     // 粗糙度、金屬、鏡面反射的倍率
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nz(vec2 p){ return texture2D(uNoiseT, p).r; }
float fade(float px, float a, float b){ return 1.0 - smoothstep(a, b, px); }                        // px = 一個像素跨了幾格：太細就淡掉，遠看才不會閃
float seam(float d, float w, float px){ return 1.0 - smoothstep(w - px * 0.5, w + px * 1.2, abs(d)); }     // 一條寬 2w 的線
float crack(vec2 p, float w){ vec2 q = p + 0.09 * vec2(nz(p * 1.7), nz(p * 1.7 + 0.5)); float a = abs(nz(q) - 0.5), b = abs(nz(q * 1.9 + 0.31) - 0.5); return max(1.0 - smoothstep(0.0, w, a), 0.8 * (1.0 - smoothstep(0.0, w * 0.8, b))); }
/* 點陣數字：鏢靶外圈的 20 格 */
float bit(float n, vec2 p){ vec2 c = floor(p); if (c.x < 0.0 || c.x > 2.0 || c.y < 0.0 || c.y > 4.0) return 0.0; return mod(floor(n / exp2((2.0 - c.x) + 3.0 * c.y)), 2.0); }
float glyph(float d){ return d < 0.5 ? 31599.0 : d < 1.5 ? 11415.0 : d < 2.5 ? 29671.0 : d < 3.5 ? 29647.0 : d < 4.5 ? 23497.0 : d < 5.5 ? 31183.0 : d < 6.5 ? 31215.0 : d < 7.5 ? 29257.0 : d < 8.5 ? 31727.0 : 31695.0; }
float number(float n, vec2 p){ if (n < 9.5) return bit(glyph(n), p + vec2(1.5, 2.5)); return max(bit(glyph(floor(n / 10.0)), p + vec2(3.6, 2.5)), bit(glyph(mod(n, 10.0)), p + vec2(-0.4, 2.5))); }
float board20(float i){ return i < 0.5 ? 20.0 : i < 1.5 ? 1.0 : i < 2.5 ? 18.0 : i < 3.5 ? 4.0 : i < 4.5 ? 13.0 : i < 5.5 ? 6.0 : i < 6.5 ? 10.0 : i < 7.5 ? 15.0 : i < 8.5 ? 2.0 : i < 9.5 ? 17.0 : i < 10.5 ? 3.0 : i < 11.5 ? 19.0 : i < 12.5 ? 7.0 : i < 13.5 ? 16.0 : i < 14.5 ? 8.0 : i < 15.5 ? 11.0 : i < 16.5 ? 14.0 : i < 17.5 ? 9.0 : i < 18.5 ? 12.0 : 5.0; }`);
      swap('diffuseColor.rgb *= gTone;', `
  float id = vS.w; vec3 c = vec3(0.5), R = vRest; gTone = 1.0; float weave = (dB.r - 0.5), wv = dB.g / 0.502; gH = 0.0; hpM = 0.0;
  if (id < 1.5) {
${CLOTH_GLSL(L, v3)}
  } else if (id < 3.5) {
${FACE_GLSL(L, v3)}
  } else if (id < 4.5) {                                                                                   // 舌頭
    float n4 = nz(vec2(vS.x * 0.8, vS.y * 1.3)); c = mix(${L(0x4a1518)}, ${L(0xa04a4a)}, smoothstep(0.1, 0.9, vS.y)) * (0.75 + 0.5 * n4); c *= 1.0 - 0.45 * exp(-vS.x * vS.x * 60.0); hpR = 0.28; gH = 0.0006 * n4;
  } else if (id < 6.0) {                                                                                   // 眼球：泛黃帶血絲的眼白、綠褐色虹膜
    vec3 d = normalize(vS.xyz); float a = acos(clamp(d.z, -1.0, 1.0)), an = atan(d.y, d.x), pe = fwidth(a);
    float ve = 1.0 - smoothstep(0.0, 0.045, abs(nz(vec2(an * 0.55, a * 0.35)) - 0.5)); c = mix(${L(0xd9d0bd)}, ${L(0xb98f78)}, smoothstep(0.75, 1.35, a) * 0.8); c = mix(c, ${L(0x9a2f24)}, ve * smoothstep(0.62, 1.1, a) * 0.55);
    float ir = nz(vec2(an * 1.27, a * 0.4)), ri = 0.565; vec3 ci = mix(${L(0x5f7a3a)}, ${L(0xa8b05c)}, ir) * (0.55 + 0.75 * smoothstep(0.2, 0.5, a)); ci = mix(ci, ${L(0x8a5a22)}, 1.0 - smoothstep(0.24, 0.38, a + ir * 0.08));
    ci = mix(ci, ${L(0x14170d)}, smoothstep(0.44, ri, a)); ci = mix(${L(0x040404)}, ci, smoothstep(0.215 - pe, 0.235 + pe, a)); c = mix(ci, c, smoothstep(ri - pe, ri + 0.03 + pe, a)); hpR = 0.10; hpS = 1.3;
    float hl = 1.0 - smoothstep(0.075, 0.105, length(vec2(d.x * vU.x + 0.17, d.y - 0.20))); c = mix(c, vec3(1.0, 0.97, 0.90), hl);            // 眼神光
  } else if (id < 7.5) {                                                                                   // 牙齒：黃板牙，左上一顆金牙
    float n7 = 8.0, tx = vS.x * (vS.z > 0.0 ? 4.6 : 5.2) + 0.5, ti = floor(tx), tf = abs(fract(tx) - 0.5) * 2.0, v7 = vS.z > 0.0 ? vS.y : 1.0 - vS.y; float gap = smoothstep(0.80, 1.0, tf + 0.25 * smoothstep(0.7, 1.0, v7));
    c = mix(${L(0xcdbf94)}, ${L(0xa38a55)}, clamp(h1(ti + 3.0) * 0.7 + 0.5 * smoothstep(0.55, 0.0, v7), 0.0, 1.0)); c = mix(c, ${L(0x5a1f1c)}, smoothstep(0.16, 0.02, v7)); hpR = 0.26;
    if (vS.z > 0.0 && ti > -2.5 && ti < -1.5) { c = ${L(0xe0a93a)}; hpM = 1.0; hpR = 0.22; } c = mix(c, ${L(0x1c0b09)}, gap * 0.88); hpM *= 1.0 - gap; gH = -0.002 * gap;
  } else if (id < 8.5) {
${HAIR_GLSL(L)}
  } else if (id < 9.5) {
${GLOVE_GLSL(L)}
  } else if (id < 10.5) {
${SHOE_GLSL(L)}
  } else if (id < 11.5) {                                                                                  // 荷葉布：洗舊的白，外緣一圈紅邊，褶子裡積灰
    float v1 = vS.y, n1 = nz(vec2(vS.x * 0.23, v1 * 0.5) + vS.z * 0.37), n2 = nz(R.xz * 3.1 + R.y); c = mix(${L(0xcfc2a4)}, ${L(0x8d7751)}, clamp(smoothstep(0.35, 0.8, n1) * 0.55 + 0.55 * (1.0 - v1) + 0.35 * smoothstep(0.5, 0.75, n2), 0.0, 1.0)); c *= 0.80 + 0.24 * wv; float fd1 = 0.5 + 0.5 * sin(vS.x * 6.28318); c *= mix(0.62, 1.0, smoothstep(0.0, 0.55, fd1));
    #ifndef MC_BAKE                           // 烘焙時不畫紅邊，遊戲裡即時加上去（js/matcap.js 的 MC_LIVE），近看才利；下面註解的那一段就是即時版
    float pb = fwidth(v1), tr = smoothstep(0.895 - pb, 0.905 + pb, v1); vec3 tc = vS.z > 1.5 ? ${L(0xb08a34)} : mix(${L(0xa81f1a)}, ${L(0x6d1512)}, n1); c = mix(c, tc, tr); c *= 1.0 - 0.5 * seam(v1 - 0.885, 0.012, pb);
#endif
    /*
    // [紅邊
      float pb = fwidth(v1), sh = clamp(dot(base, vec3(0.5, 0.4, 0.1)) * 2.2, 0.25, 1.3); vec3 tc = (tk > 1.5 ? ${L(0xb08a34)} : ${L(0x8f1a16)}) * sh;
      base = mix(base, tc, smoothstep(0.895 - pb, 0.905 + pb, v1)); base *= 1.0 - 0.5 * (1.0 - smoothstep(0.012 - pb * 0.5, 0.012 + pb * 1.2, abs(v1 - 0.885)));
    // 紅邊]
    */
    hpR = 0.86; hpS = 0.5; gH = 0.0010 * weave + 0.0015 * n1;
  } else if (id < 12.5) {                                                                                  // 黃金：0 金鈕釦、1 肚臍上的紅寶石鈕釦（紅心）、2 鈴鐺
    vec2 q = vS.xy; float r1 = length(q), n1 = nz(R.xy * 7.0 + R.z * 5.0); c = mix(${L(0xf6cd6a)}, ${L(0xb98534)}, smoothstep(0.35, 0.7, n1) * 0.8); hpM = 0.72; hpR = 0.26 + 0.25 * n1; hpS = 1.0;
    if (vS.z < 0.5) { float st = smoothstep(0.24, 0.28, abs(fract(atan(q.y, q.x) / 6.28318 * 8.0) - 0.5)); c *= mix(1.0, 0.72, st * smoothstep(0.85, 0.5, r1) * smoothstep(0.12, 0.2, r1)); c = mix(c, ${L(0x2a1606)}, (1.0 - smoothstep(0.07, 0.11, min(length(q - vec2(0.16, 0.0)), length(q + vec2(0.16, 0.0))))) * 0.9); gH = 0.002 * st; }
    else if (vS.z < 1.5) { float g1 = 1.0 - smoothstep(0.72, 0.78, r1); c = mix(c, mix(${L(0xc0141a)}, ${L(0x5e0408)}, smoothstep(0.1, 0.7, r1)), g1); c += ${L(0xff3a26)} * g1 * 0.35 * smoothstep(0.6, 0.0, length(q - vec2(-0.2, 0.25))); hpM *= 1.0 - g1; hpR = mix(hpR, 0.12, g1); }
    else { c = mix(c, ${L(0x1a0d04)}, max(seam(vS.y + 0.25, 0.05, fwidth(vS.y)), 1.0 - smoothstep(0.16, 0.2, length(vS.xy + vec2(0.0, 0.25))))); }
    c = mix(c, c * 0.35, smoothstep(0.80, 1.0, r1) * step(vS.z, 1.5) * 0.7);
  } else if (id < 13.5) {
${HAT_GLSL(L)}
  } else if (id < 14.5) {                                                                                  // 雜耍球：四片皮革縫起來，兩色相間；每顆顏色不同
    vec3 d = normalize(vS.xyz); float k = floor(vU.x + 0.5), a4 = atan(d.z, d.x) / 6.28318 * 4.0 + 0.10 * sin(d.y * 3.0), f4 = abs(fract(a4) - 0.5), ds = (0.5 - f4) * 1.57 * length(d.xz), px = fwidth(d.x) + fwidth(d.y) + fwidth(d.z), odd = mod(floor(a4) + 8.0, 2.0), n1 = nz(d.xy * 0.6 + d.z * 0.3 + k * 0.21), n2 = nz(d.yz * 1.9 + k * 0.4);
    vec3 A = k < 0.5 ? ${L(0xd42a1c)} : k < 1.5 ? ${L(0xf0b428)} : k < 2.5 ? ${L(0x2f7fc4)} : k < 3.5 ? ${L(0xe5651c)} : ${L(0x7fb03a)}; c = mix(${L(0xe8dab4)}, A, odd); c *= 0.80 + 0.38 * n1; c = mix(c, ${L(0x6b5334)}, smoothstep(0.58, 0.80, n2) * 0.42);
    float sm1 = seam(ds, 0.022, px * 0.5), st = step(0.5, fract(acos(clamp(d.y, -1.0, 1.0)) * 7.0)) * seam(ds - 0.075, 0.016, px * 0.5) * fade(px, 0.05, 0.16); c = mix(c, ${L(0x241409)}, sm1 * 0.85); c = mix(c, ${L(0xf0e2bc)}, st * 0.75); gH = -0.0030 * sm1 + 0.0012 * st + (dA.r - 0.5) * 0.0014; hpR = 0.50 + 0.2 * n2; hpS = 0.8;
  } else if (id < 15.5) {                                                                                  // 撲克牌：紅心 A；背面菱格
    vec2 q = vec2(vS.x, vS.y * 1.45); float px = fwidth(q.x) + fwidth(q.y); c = ${L(0xe4d9bf)} * (0.8 + 0.3 * nz(q * 0.31));
    vec2 h = q * vec2(1.0, 1.0) * 2.1; h.y += 0.15; float ht = pow(h.x * h.x + h.y * h.y - 0.55, 3.0) - h.x * h.x * h.y * h.y * h.y; vec2 hc = (q - vec2(-0.68, 1.02)) * 7.5; float ht2 = pow(hc.x * hc.x + hc.y * hc.y - 0.55, 3.0) - hc.x * hc.x * hc.y * hc.y * hc.y;
    if (vS.z < 0.5) { c = mix(c, ${L(0xb3161a)}, max(step(ht, 0.0), step(ht2, 0.0))); } else { vec2 g = q * 4.0; float ck = step(0.5, fract((g.x + g.y) * 0.5)) * step(0.5, fract((g.x - g.y) * 0.5)); c = mix(${L(0x8e1c1c)}, ${L(0xd9c9a0)}, ck * 0.8); }
    c = mix(c, ${L(0xe4d9bf)}, smoothstep(0.86, 0.90, max(abs(vS.x), abs(vS.y)))); hpR = 0.5;
  } else if (id < 16.5) {                                                                                  // 飛鏢：鋼針、滾花黃銅桶身、紅尾翼
    if (vS.z > 0.5) { float v6 = vS.y, k6 = floor(vS.z + 0.5); c = k6 < 1.5 ? ${L(0xc22018)} : k6 < 2.5 ? ${L(0xb51c16)} : ${L(0xd8a92e)}; if (k6 > 3.5) { vec2 g = vec2(vS.x * 1.5, v6 * 2.0); c = mod(floor(g.x + g.y) + floor(g.x - g.y), 2.0) < 0.5 ? ${L(0xc02a86)} : ${L(0x0f5f74)}; c = mix(c, ${L(0x63d3ee)}, max(smoothstep(0.80, 0.90, abs(vS.x)), smoothstep(0.90, 0.96, v6))); } else c = mix(c, ${L(0xf0e2bc)}, seam(abs(vS.x) - (0.42 + 0.3 * v6), 0.07, fwidth(vS.x)) * 0.9); c *= 0.75 + 0.3 * v6; hpR = 0.38; }
    else { float s6 = vS.y; bool bar = s6 > 0.0405 && s6 < 0.094; c = s6 < 0.0405 ? ${L(0xb8bcc0)} : bar ? ${L(0xd9a94a)} : ${L(0x1e1b18)}; hpM = s6 < 0.094 ? 1.0 : 0.0; hpR = 0.28; if (bar) { float kn = sin(s6 * 1600.0); c *= 0.8 + 0.25 * kn; gH = 0.0006 * kn; } }
  } else {
${LEATHER_GLSL(L)}
  }
  diffuseColor.rgb = c * vColor.rgb;`);
      swap('normal = normalize(abs(det) * normal - gr);', 'gr *= min(1.0, 0.7 * abs(det) / max(length(gr), 1e-9)); normal = normalize(abs(det) * normal - gr);');
      swap('float metalnessFactor = vM.y * (1.0 - uStone);', 'float metalnessFactor = hpM * (1.0 - uStone);');
      swap('float roughnessFactor = mix(clamp(vM.x + gRough, 0.04, 1.0), 0.88, uStone);', 'float roughnessFactor = mix(clamp(hpR, 0.05, 1.0), 0.88, uStone);');
      swap('totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);', 'totalEmissiveRadiance += hpE * (1.0 - uStone);');
      swap('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= hpS; material.specularF90 = mix(hpS * hpS, 1.0, hpM);');
      sh.fragmentShader = f;
    };
    mat.customProgramCacheKey = function () { return 'cm|clown'; };
    return mat;
  }

  /* 連身衣（紅、象牙白菱格，格線縫金線）＋背心（墨綠色絨布，肚子上印著一面磨損的鏢靶）。
   * 袖子、褲管各照自己的軸展開，菱格順著手腳走；左右的顏色錯開（小丑服的左右不對稱） */
  function CLOTH_GLSL(L, v3) {
    var AB = norm(cross(ADIR, [0, 0, 1])), AC = cross(ADIR, AB), LD = norm(sub(AN, HIP)), LB = norm(cross(LD, [0, 0, 1])), LC = cross(LD, LB);
    return `
    float sd = R.x < 0.0 ? -1.0 : 1.0; vec3 M3 = vec3(abs(R.x), R.yz); bool isA = vU.x > 0.5, isL = !isA && vU.y > 0.5; vec2 g; float vv = 0.0, px, tor = 0.0;
    float n0 = nz(R.xy * 0.7 + R.z * 0.31), n1 = nz(R.xy * 2.3 + R.zx * 0.9), n2 = nz(R.zy * 5.1 + R.x * 2.7);
    if (isA) { vec3 p = M3 - ${v3(SH)}; vv = dot(p, ${v3(ADIR)}); vec3 q = p - ${v3(ADIR)} * vv; g = vec2(atan(dot(q, ${v3(AB)}), dot(q, ${v3(AC)})) / 6.28318 * 5.0 + (sd > 0.0 ? 0.5 : 0.0), vv / 0.185); px = length(fwidth(q)) / 0.14 + fwidth(vv) / 0.185; }
    else if (isL) { vec3 p = M3 - ${v3(HIP)}; vv = dot(p, ${v3(LD)}); vec3 q = p - ${v3(LD)} * vv; g = vec2(atan(dot(q, ${v3(LB)}), dot(q, ${v3(LC)})) / 6.28318 * 7.0 + (sd > 0.0 ? 0.5 : 0.0), vv / 0.215); px = length(fwidth(q)) / 0.16 + fwidth(vv) / 0.215; }
    else { g = vec2(atan(R.x, -R.z) / 6.28318 * 16.0, R.y / 0.225); px = length(fwidth(R)) / 0.17; tor = 1.0; }
    g += 0.05 * vec2(n1 - 0.5, n0 - 0.5);
    vec2 d2 = vec2(g.x + g.y, g.x - g.y), fd = abs(fract(d2) - 0.5); float ck = mod(floor(d2.x) + floor(d2.y), 2.0), e = 0.5 - max(fd.x, fd.y);
    vec3 red = mix(${L(0xa5281f)}, ${L(0x661d17)}, smoothstep(0.32, 0.72, n0)), ivo = mix(${L(0xcdbb93)}, ${L(0x94794d)}, smoothstep(0.40, 0.74, n0 * 0.6 + n1 * 0.4));
    float mk = clamp((abs(ck - 0.5) * 2.0), 0.0, 1.0); c = ck > 0.5 ? red : ivo; vec3 av = (red + ivo) * 0.5; c = mix(c, av, smoothstep(0.35, 1.1, px));
    float br = seam(e, 0.020, px * 0.7) * fade(px, 0.12, 0.5); c = mix(c, ${L(0xb98c36)}, br * 0.85); gH = 0.0030 * br;
    c *= 0.72 + 0.34 * wv; c *= 0.80 + 0.34 * n2;
    // 皺褶：關節與收口附近的橫紋（只有明暗與凹凸）
    float wr = isA ? exp(-pow((vv - 0.33) / 0.07, 2.0)) + 0.9 * smoothstep(0.50, 0.60, vv) : isL ? exp(-pow((vv - 0.34) / 0.09, 2.0)) + 0.9 * smoothstep(0.42, 0.52, vv) : 0.35 * smoothstep(0.86, 0.76, R.y);
    float fo = nz(vec2(g.x * 0.16 + n0 * 0.3, vv * 3.3 + g.y * 0.30)); c *= 1.0 - 0.42 * wr * smoothstep(0.55, 0.30, fo); gH += 0.010 * wr * (fo - 0.5);
    // 髒：袖口、褲腳、膝蓋、腋下、坐出來的一塊
    float dt = isA ? smoothstep(0.40, 0.60, vv) * 0.8 : isL ? smoothstep(0.30, 0.52, vv) * 0.8 + 0.5 * exp(-pow((vv - 0.33) / 0.06, 2.0)) * step(0.0, R.z) : 0.6 * smoothstep(0.95, 0.75, R.y); dt *= smoothstep(0.34, 0.66, n1 * 0.5 + n2 * 0.5); c = mix(c, c * ${L(0x8a7350)}, clamp(dt, 0.0, 0.85));
    // 袖子、褲管跟身體接起來的縫
    float jn = isL || (!isA && vU.y > vU.x) ? vU.y : vU.x, js = seam(jn - 0.5, 0.05, fwidth(jn) * 0.5); c = mix(c, ${L(0x3a1a10)}, js * 0.75); gH -= 0.004 * js;
    hpR = 0.82; hpS = 0.55;
    // ---- 補丁：左膝一塊藍、右手肘一塊綠，粗線縫 ----
    if (isL && sd < 0.0 || isA && sd > 0.0) { vec2 pp = isL ? vec2(R.x + 0.235, R.y - 0.455) : vec2(R.z - 0.02, vv - 0.30); float fr = isL ? step(0.02, R.z) : step(0.0, M3.y - 1.10); pp.x += 0.2 * pp.y; float bx = max(abs(pp.x) / 0.066, abs(pp.y) / 0.058) + 0.06 * (n1 - 0.5), in1 = (1.0 - smoothstep(0.97, 1.0, bx)) * fr;
      vec3 pc = isL ? ${L(0x35637a)} : ${L(0x6f7d34)}; pc *= (0.7 + 0.5 * n2) * (0.75 + 0.3 * wv); pc = mix(pc, pc * 1.7, step(0.72, fract((pp.x + pp.y) * 55.0)) * 0.35 * fade(px, 0.1, 0.35)); c = mix(c, pc, in1); float sc = seam(bx - 0.90, 0.035, px * 2.0) * step(0.45, fract((pp.x - pp.y) * 62.0)) * fr; c = mix(c, ${L(0xe6d8ae)}, sc * 0.9 * fade(px, 0.15, 0.5)); gH = mix(gH, 0.002 + 0.002 * sc, in1); }
    // ---- 襪子：紅白橫條 ----
    if (isL && R.y < 0.272) { float s5 = R.y / 0.036, p5 = fwidth(s5); c = mix(mix(${L(0xd6c8a8)}, ${L(0xab1f1a)}, smoothstep(-p5, p5, abs(fract(s5) - 0.5) - 0.25)), av, smoothstep(0.5, 1.2, p5)); float rb = sin(atan(M3.x - 0.231, R.z + 0.02) * 44.0); c *= (0.78 + 0.25 * n1) * (0.92 + 0.08 * rb); gH = 0.0008 * rb; hpR = 0.9; }
    // ---- 背心 ----
    if (tor > 0.5) {
      float ph = atan(abs(R.x), R.z + 0.02), yb = 0.745 + 0.030 * smoothstep(0.0, 0.5, ph) - 0.05 * smoothstep(0.35, 0.0, abs(ph - 0.30)), ed = min(min((1.42 - ph) * 0.42, R.y - yb), (0.030 + ph * 0.52) * 0.8 + (1.36 - R.y) * 0.55), p5 = length(fwidth(R)), vk = smoothstep(-p5, p5, ed);
      if (vk > 0.0) {
        vec3 cv = mix(${L(0x24584f)}, ${L(0x12332f)}, smoothstep(0.3, 0.75, n0)); cv *= 0.80 + 0.28 * n2; cv = mix(cv, ${L(0x5d7a62)}, smoothstep(0.60, 0.80, n1) * 0.35); cv *= 0.86 + 0.16 * wv; float gh = 0.0;
        // 鏢靶：從正面看是正圓（往外稍微照布面攤開）
        vec2 q = vec2(R.x, R.y - ${BC[1].toFixed(4)}) * vec2(1.0, 1.0); float r = length(q); r *= 1.0 + 1.15 * r * r; float an = atan(q.x, q.y) / 6.28318 * 20.0 + 0.5, wi = mod(floor(an) + 20.0, 20.0), wf = fract(an), od = mod(wi, 2.0), pr = p5 * 1.0;
        float worn = nz(q * 2.1 + 0.17) * 0.6 + n2 * 0.4, rough = 0.0035 * (n2 - 0.5); r += rough;
        if (r < 0.352) {
          vec3 blk = ${L(0x1d1a18)}, crm = ${L(0xd6c08c)}, rd = ${L(0xb5241b)}, gr = ${L(0x2f7d49)}; vec3 cb = mix(crm, blk, 1.0 - od); vec3 cr = mix(gr, rd, 1.0 - od);
          float dbl = smoothstep(0.247 - pr, 0.247 + pr, r) * (1.0 - smoothstep(0.280 - pr, 0.280 + pr, r)), trb = smoothstep(0.146 - pr, 0.146 + pr, r) * (1.0 - smoothstep(0.174 - pr, 0.174 + pr, r)); cb = mix(cb, cr, max(dbl, trb)); cb = mix(cb, blk * 0.9, smoothstep(0.280 - pr, 0.280 + pr, r));
          cb = mix(cb, gr, 1.0 - smoothstep(0.052 - pr, 0.052 + pr, r)); cb = mix(cb, rd, 1.0 - smoothstep(0.031 - pr, 0.031 + pr, r));
          // 分格的鐵絲、外圈的數字
          float ew = min(wf, 1.0 - wf) / 20.0 * 6.28318 * r, wire = seam(ew, 0.0013, pr * 0.6) * step(0.052, r) * step(r, 0.280); wire = max(wire, seam(r - 0.280, 0.0014, pr * 0.6)); wire = max(wire, max(seam(r - 0.247, 0.0012, pr * 0.6), max(seam(r - 0.174, 0.0012, pr * 0.6), max(seam(r - 0.146, 0.0012, pr * 0.6), seam(r - 0.052, 0.0012, pr * 0.6)))));
          cb = mix(cb, ${L(0xb9ab86)}, wire * 0.75 * fade(pr, 0.002, 0.008)); float na = (wi) / 20.0 * 6.28318; vec2 nc = vec2(sin(na), cos(na)) * 0.306 / (1.0 + 1.15 * 0.0936), nq = (q - nc) / 0.0062; if (r > 0.284) cb = mix(cb, ${L(0xe2d3a4)}, number(board20(wi), nq) * 0.92);
          cb = mix(cb, ${L(0xb08a38)}, smoothstep(0.332 - pr, 0.334 + pr, r)); gh = 0.002 * wire + 0.003 * smoothstep(0.330, 0.336, r);
          cb *= 0.74 + 0.40 * n1; cb *= 0.80 + 0.24 * wv; cb = mix(cb, mix(crm * 0.55, cb, 0.35), smoothstep(0.56, 0.70, worn) * 0.75);                       // 印上去的顏料磨掉了
          vec2 hg = q * 34.0; vec2 hi = floor(hg), hf = fract(hg) - 0.5; float hh = h2(hi); float hole = (1.0 - smoothstep(0.07, 0.13, length(hf + 0.35 * vec2(hh - 0.5, h1(hh * 77.0) - 0.5)))) * step(0.80, hh) * step(r, 0.30) * fade(pr * 34.0, 0.15, 0.5); cb = mix(cb, ${L(0x120c08)}, hole * 0.9); gh -= 0.002 * hole;       // 以前射中的洞
          float eb = 1.0 - smoothstep(0.346 - pr, 0.348 + pr, r); cv = mix(cv, cb, eb);
        }
        // 門襟：上下一條縫，釦子撐出來的放射狀皺紋
        float bs = (R.y - 0.985) / 0.105, bf = fract(bs), gw = R.y < 0.865 ? 0.0016 : 0.0016 + (0.0110 - 0.010 * abs(R.y - 1.03)) * pow(max(0.0, sin(bf * 3.14159)), 0.75), zip = 1.0 - smoothstep(gw - p5 * 0.6, gw + p5, abs(R.x)); vec3 un = mix(${L(0x0a0706)}, ${L(0xb9a27c)} * (0.75 + 0.35 * n2), smoothstep(gw, gw - 0.0045, abs(R.x)) * step(0.004, gw)); cv = mix(cv, un, zip * 0.95); cv *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.0045 + p5, abs(abs(R.x) - gw - 0.002))) * (1.0 - zip); gh -= 0.005 * zip;      // 釦子之間撐開，看得到裡面的汗衫
        vec2 bq = vec2(R.x, R.y - (0.985 + 0.105 * clamp(floor(bs + 0.5), -1.0, 3.0))); float bl = length(bq), ba = atan(bq.y, abs(bq.x)), ra = nz(vec2(ba * 0.62 + 0.2, 0.31 + R.y * 0.2)); float te = smoothstep(0.030, 0.045, bl) * smoothstep(0.15, 0.05, bl) * smoothstep(1.2, 0.5, abs(ba)); cv *= 1.0 - 0.50 * te * smoothstep(0.52, 0.36, ra); gh += 0.007 * te * (ra - 0.5);
        float tk = 1.0 - smoothstep(0.013 - p5, 0.013 + p5, abs(ed - 0.013)); float tw = 0.75 + 0.25 * sin((R.x + R.y + R.z) * 330.0) * fade(p5 * 330.0, 1.0, 3.0); cv = mix(cv, mix(${L(0xc6963c)}, ${L(0x7d5a22)}, n1) * tw, tk); gh += 0.0030 * tk;                  // 金色滾邊
        c = mix(c, cv, vk); gH = mix(gH, gh, vk); hpR = mix(hpR, 0.80, vk); c *= mix(0.55, 1.0, smoothstep(-0.020, 0.0, ed) + step(0.0, -ed - 0.020));
      }
    }
    // 飛鏢袋壓在褲管上的接觸陰影
    { vec2 q = vec2(dot(R, vec3(${-Math.sin(0.28)}, 0.0, ${Math.cos(0.28)})) / 0.150, (R.y - ${(POU[1] - 0.128).toFixed(4)}) / 0.170); c *= 1.0 - 0.88 * smoothstep(1.05, 0.40, length(q)) * step(0.12, dot(R, vec3(${Math.cos(0.28)}, 0.0, ${Math.sin(0.28)}))); }
    gH += 0.0011 * weave;`;
  }

  /* 臉：底下是曬紅的老皮膚與鬍渣，上面一層沒塗勻、乾裂的白粉；黑菱形、大紅嘴、紅鼻頭 */
  function FACE_GLSL(L, v3) { return `
    vec3 h = R - ${v3(HC)}; float ax = abs(h.x), n1 = nz(h.xy * 2.6 + h.z), n2 = nz(h.xy * 7.3 + h.zx * 2.0), n3 = nz(h.yz * 17.0 + h.x * 13.0), px = length(fwidth(h)), lid = vU.z;
    // ---- 皮膚 ----
    vec3 sk = mix(${L(0xb97a5c)}, ${L(0x8e4e3a)}, smoothstep(0.35, 0.75, n1)); sk = mix(sk, ${L(0xa8483a)}, exp(-pow((ax - 0.062) / 0.030, 2.0) - pow((h.y + 0.024) / 0.030, 2.0)) * 0.55); sk *= 0.82 + 0.36 * n2;
    float beard = smoothstep(-0.040, -0.085, h.y - 0.25 * max(0.0, ax - 0.06)) * smoothstep(-0.24, -0.15, h.y) * smoothstep(-0.05, 0.02, h.z), stub = 0.0; { vec2 sp = vec2(h.x + 0.6 * h.z * sign(h.x), h.y + 0.25 * h.z) * 330.0, si = floor(sp), sf = fract(sp) - 0.5; float hs = h2(si); stub = (1.0 - smoothstep(0.12, 0.30, length((sf + 0.5 * vec2(hs - 0.5, h1(hs * 91.0) - 0.5)) * vec2(1.4, 0.8)))) * step(0.35, hs); } sk = mix(sk, sk * ${L(0x8c8f90)} * 1.5, beard * 0.55); sk = mix(sk, ${L(0x2a2220)}, beard * stub * 0.60 * fade(px, 0.0008, 0.003));
    // ---- 白粉 ----
    float az = atan(ax, h.z + 0.030), edge = min(min((1.30 - az) * 0.055, 0.092 - h.y + 0.03 * n1), (h.y + 0.122) * 0.9 + 0.012 * n2); float cov = smoothstep(-0.010, 0.012, edge + 0.034 * (n1 - 0.5) + 0.012 * (n2 - 0.5));
    float thin = smoothstep(0.50, 0.80, n1 * 0.50 + n2 * 0.50) * (0.50 + 0.40 * beard) + beard * (0.16 + 0.34 * stub);                                       // 塗得薄的地方透出膚色與鬍渣
    float fl = abs(sin((h.y - 0.015 * cos(h.x * 26.0) + 0.004 * n1) * 285.0)); float fore = (1.0 - smoothstep(0.0, 0.30, fl)) * smoothstep(0.058, 0.070, h.y) * smoothstep(0.112, 0.094, h.y) * smoothstep(0.075, 0.05, ax);                   // 抬頭紋裡積粉、裂開
    vec2 cr2 = vec2(ax - 0.060, h.y - 0.018); float crow = (1.0 - smoothstep(0.0, 0.32, abs(sin(atan(cr2.y, cr2.x) * 7.0 + 0.6)))) * smoothstep(0.004, 0.010, length(cr2)) * smoothstep(0.034, 0.018, length(cr2)) * step(0.0, cr2.x);              // 魚尾紋
    float ck = crack(h.xy * 4.2 + h.z * 2.0, 0.020) * (0.45 + 0.55 * smoothstep(0.4, 0.7, n1)); ck = max(ck, max(fore, crow));
    vec3 wh = mix(${L(0xe6dfd0)}, ${L(0xc3b8a4)}, smoothstep(0.35, 0.80, n1)); wh *= 0.90 + 0.16 * n2; float wk = cov * (1.0 - 0.70 * clamp(thin, 0.0, 1.0)) * (1.0 - 0.72 * ck * fade(px, 0.0012, 0.006)); if (lid > 0.5) wk = max(wk, 0.82);
    c = mix(sk, wh, wk); gH = 0.0011 * cov * (1.0 - ck) + 0.0005 * (n3 - 0.5) + 0.0010 * (n2 - 0.5) - 0.0014 * max(fore, crow) * fade(px, 0.0015, 0.006); hpR = mix(0.48, 0.80, wk); hpS = mix(0.85, 0.5, wk);
    // ---- 臉頰的腮紅 ----
    c = mix(c, ${L(0xc4402f)}, (1.0 - smoothstep(0.012, 0.034, length(vec2(ax - 0.066, h.y + 0.022) + 0.006 * (n1 - 0.5)))) * 0.55 * cov);
    // ---- 眼睛的黑菱形 ----
    vec2 ey = vec2(ax - ${EYE[0].toFixed(4)}, h.y - ${EYE[1].toFixed(4)}); float up = step(0.0, ey.y), dm = pow(abs(ey.x) / 0.0200, 0.85) + pow(abs(ey.y) / mix(0.055, 0.064, up), 0.85) + 0.16 * (n2 - 0.5), ew = clamp(px / 0.018, 0.04, 0.5); float dk = (1.0 - smoothstep(1.0 - ew, 1.0 + ew + 0.10, dm)) * step(0.045, h.z); dk *= 0.93 - 0.55 * smoothstep(0.62, 0.78, n2 * 0.6 + n1 * 0.4); c = mix(c, ${L(0x141114)}, dk); hpR = mix(hpR, 0.62, dk);
    float rimE = exp(-pow((length(ey * vec2(0.82, 1.35)) - 0.0145) / 0.0030, 2.0)) * step(0.06, h.z) * (1.0 - lid); c = mix(c, ${L(0x6e2620)}, rimE * 0.55);
    if (lid > 0.5) { c = mix(c, ${L(0x8d3a33)}, smoothstep(0.35, 0.95, vS.y) * 0.8); }
    // ---- 眉：畫上去的細拱眉 ----
    float bx = ax - 0.046, by = h.y - (0.0795 - 9.0 * bx * bx + 0.10 * bx); c = mix(c, ${L(0x7a2412)}, (1.0 - smoothstep(0.0022, 0.0046 + px, abs(by) + 0.0012 * n3)) * smoothstep(0.030, 0.024, abs(bx)) * 0.9 * step(0.03, h.z));
    // ---- 大紅嘴：往臉頰上勾 ----
    float my = ${MY.toFixed(4)} - 0.001 + 5.6 * ax * ax, hw = 0.0230 * pow(max(0.0, 1.0 - pow(ax / 0.082, 2.0)), 0.55) + 0.0016, md = abs(h.y - my) - hw + 0.0030 * (n2 - 0.5) + 0.05 * max(0.0, ax - 0.082), fz = step(0.03, h.z) * step(ax, 0.085);
    c = mix(c, ${L(0x1a1012)}, (1.0 - smoothstep(0.0016, 0.0032 + px, md)) * fz * 0.85); float ml = (1.0 - smoothstep(-0.0006 - px, 0.0006 + px, md)) * fz; float vl = abs(fract(h.x * 210.0 + n1 * 2.0) - 0.5) * 2.0;
    c = mix(c, mix(${L(0xb8161a)}, ${L(0x7c0d12)}, smoothstep(0.4, 0.8, n1)) * (0.80 + 0.30 * n2) * (1.0 - 0.18 * smoothstep(0.7, 1.0, vl) * fade(px, 0.0008, 0.003)), ml * (1.0 - 0.45 * ck * smoothstep(0.5, 0.7, n1))); hpR = mix(hpR, 0.36, ml); hpS = mix(hpS, 0.9, ml);
    // ---- 口腔 ----
    float im = smoothstep(0.45, 0.75, vS.x); c = mix(c, mix(${L(0x6a1f1e)}, ${L(0x120405)}, smoothstep(0.090, 0.050, h.z)), im); hpR = mix(hpR, 0.35, im);
    // ---- 紅鼻頭：漆皮，頂端磨出底色 ----
    float nd = length(h - ${v3(NOSE)}), nk = 1.0 - smoothstep(${(NR + 0.0008).toFixed(4)}, ${(NR + 0.0020).toFixed(4)}, nd); nk *= step(0.118, h.z + 0.4 * ax); vec3 nr = mix(${L(0xd0201a)}, ${L(0x8a100e)}, smoothstep(0.4, 0.8, n1)); nr = mix(nr, ${L(0xd9603a)}, smoothstep(0.62, 0.75, n2) * 0.5); c = mix(c, nr, nk); gH = mix(gH, 0.0006 * (n2 - 0.5), nk); hpR = mix(hpR, 0.20, nk); hpS = mix(hpS, 1.15, nk);
    c = mix(c, c * 0.30, exp(-pow((nd - ${(NR + 0.0022).toFixed(4)}) / 0.0022, 2.0)) * 0.7);`; }

  /* 頭髮：燒焦似的橘紅，髮根深、髮尾亮。每一絡從髮根連到髮尾、越來越細（鏤空的邊界是算出來的平滑曲線，近看不會有鋸齒或碎片） */
  function HAIR_GLSL(L) { return `
    float t = vS.y, rn = vS.z, x8 = vS.x, u8, L8 = 1.0, sh8 = 0.0;
    if (vU.x > 0.5) {
      u8 = x8 * 4.6 + 0.85 * sin(t * 5.2 + rn * 40.0 + x8 * 0.8) * t + 0.30 * sin(t * 12.0 + rn * 17.0 + x8 * 2.0) + rn * 60.0; float i8 = floor(u8), f8 = fract(u8) - 0.5;
      float ax8 = abs(x8), q8; L8 = (0.66 + 0.36 * h1(i8 + 5.0)) * (1.0 - 0.38 * ax8 * ax8 * ax8); q8 = t / L8; float hw = 0.52 * sqrt(max(0.0, 1.0 - q8 * q8 * (0.8 + 0.2 * q8))) - 0.10 * smoothstep(0.80, 1.0, ax8); if (abs(f8) > hw || ax8 > 0.985) discard; sh8 = abs(f8) * 2.0;
    } else { u8 = x8 * 30.0 + 0.35 * sin(t * 11.0 + x8 * 12.566); sh8 = abs(fract(u8) - 0.5) * 2.0; t = 0.02 + 0.22 * t; float tp = mix(-0.030, 0.022, h1(floor(u8) + 3.0)); if (vS.z < 0.5 && sh8 > 1.0 - smoothstep(tp - 0.030, tp, R.z - (${HC[2].toFixed(4)}))) discard; }      // 靠臉那一側收成一絡一絡的髮尖，不要露出多邊形的硬邊
    float s1 = h1(floor(u8) + 11.0), k8 = u8 * 5.0 + 1.2 * sin(t * 9.0 + s1 * 6.0), s2 = mix(h1(floor(k8)), h1(floor(k8) + 1.0), smoothstep(0.0, 1.0, fract(k8)));
    c = mix(${L(0x4a1708)}, ${L(0xa23c12)}, smoothstep(0.02, 0.70, t)); c = mix(c, ${L(0xd4742a)}, s2 * (0.16 + 0.50 * t)); c = mix(c, ${L(0x5c1c0a)}, s1 * 0.50); c *= (0.80 + 0.40 * s2) * (1.0 - 0.45 * sh8 * sh8); hpR = 0.58; hpS = 0.6; gH = 0.004 * (1.0 - sh8 * sh8) + 0.002 * s2;`; }

  /* 手套：白棉布，手背三條凸線，指尖與掌心弄髒，袖口捲邊一顆小鈕釦 */
  function GLOVE_GLSL(L) { return `
    vec3 h = vS.xyz; float n1 = nz(h.xy * 7.3 + h.z * 5.0 + 0.37), n2 = nz(h.xy * 17.0 + h.zx * 9.0), px = length(fwidth(h)); c = mix(${L(0xcdc4b0)}, ${L(0xb3a78f)}, smoothstep(0.32, 0.76, n1)); c *= 0.82 + 0.24 * n2; c *= 0.85 + 0.18 * wv;
    float palm = smoothstep(-0.006, 0.012, h.z), tip = smoothstep(0.185, 0.222, h.x) + smoothstep(0.092, 0.112, h.y) * step(h.x, 0.14); c = mix(c, ${L(0x7c6748)}, clamp(palm * smoothstep(0.42, 0.70, n1) * 0.60 + tip * 0.38 * smoothstep(0.30, 0.62, n2), 0.0, 0.8));
    float bk = smoothstep(-0.008, -0.016, h.z) * smoothstep(0.012, 0.024, h.x) * smoothstep(0.094, 0.080, h.x), ln = min(abs(h.y - 0.0015 - 0.05 * (h.x - 0.05)), min(abs(h.y - 0.0215 - 0.14 * (h.x - 0.05)), abs(h.y + 0.0195 + 0.10 * (h.x - 0.05)))), rl = (1.0 - smoothstep(0.0014, 0.0034, ln)) * bk; c = mix(c, c * 0.45, (smoothstep(0.0018, 0.0030, ln) * (1.0 - smoothstep(0.0034, 0.0062, ln))) * bk * 0.75); gH = 0.0030 * rl + 0.0008 * weave + 0.0012 * (n1 - 0.5);
    float cu = smoothstep(-0.0195, -0.0235, h.x); c = mix(c, c * 0.42, seam(h.x + 0.0205, 0.0018, px) * 0.8); c = mix(c, c * 0.9, cu); hpR = 0.84; hpS = 0.5;`; }

  /* 皮鞋：鞋頭、鞋跟紅棕，中間奶油色，鞋帶，厚鞋底，滿是刮痕 */
  function SHOE_GLSL(L) { return `
    vec3 h = vS.xyz; float n1 = nz(h.xz * 1.9 + h.y), n2 = nz(h.zy * 7.0 + h.x * 5.0), px = length(fwidth(h)); vec3 ox = mix(${L(0x8a2a17)}, ${L(0x4d150d)}, smoothstep(0.3, 0.75, n1)), cr = mix(${L(0xd3bd8c)}, ${L(0x9c8253)}, smoothstep(0.35, 0.8, n1));
    float cap = 0.168 - 0.9 * h.x * h.x * 10.0 + 0.012 * sin(h.x * 150.0), hc = h.z - cap, hb = -0.030 - 0.35 * (h.y + 0.05) - h.z + 0.010 * sin(h.y * 170.0); float k = max(smoothstep(-px, px, hc), smoothstep(-px, px, hb)); c = mix(cr, ox, k); float st = max(seam(hc + 0.006, 0.0014, px), seam(hb + 0.006, 0.0014, px)); c = mix(c, ${L(0x1f120a)}, st * 0.75); float ho = (1.0 - smoothstep(0.0020, 0.0032, length(vec2(hc - 0.010, mod(h.x + 0.10, 0.012) - 0.006)))) * fade(px, 0.0015, 0.004) * step(-0.07, h.y); c = mix(c, ${L(0x1f120a)}, ho * 0.8);
    float tz = h.z * 26.0, lf = abs(fract(tz) - 0.5), lace = (1.0 - smoothstep(0.16, 0.24, lf)) * smoothstep(0.030, 0.026, abs(h.x)) * smoothstep(0.012, 0.022, h.z) * smoothstep(0.142, 0.128, h.z) * step(-0.045, h.y); c = mix(c, c * 0.45, (1.0 - smoothstep(0.24, 0.40, lf)) * smoothstep(0.034, 0.028, abs(h.x)) * smoothstep(0.010, 0.020, h.z) * smoothstep(0.145, 0.130, h.z) * step(-0.045, h.y)); c = mix(c, ${L(0xb3221b)} * (0.8 + 0.3 * n2), lace); 
    float sl = 1.0 - smoothstep(-0.103 - px, -0.103 + px, h.y); c = mix(c, mix(${L(0x3a281a)}, ${L(0x5c4228)}, n1) * (0.85 + 0.15 * sin((h.x + h.z) * 700.0) * fade(px * 700.0, 1.0, 3.0)), sl); c = mix(c, ${L(0x120b06)}, seam(h.y + 0.1015, 0.0016, px) * 0.8);
    float scf = smoothstep(0.62, 0.78, n2) * smoothstep(0.10, 0.30, h.z + 0.4 * n1); c = mix(c, ${L(0xa88862)}, scf * 0.45 * (1.0 - sl)); c *= 0.80 + 0.30 * n2; gH = -0.0016 * st + 0.0030 * lace + 0.0012 * (dA.r - 0.5) - 0.002 * sl; hpR = mix(0.34 + 0.25 * n2, 0.8, max(sl, lace)); hpS = 0.9;`; }

  /* 帽子：磨得發亮的黑紫色絨氈，紅緞帽帶，裡面是紅襯裡 */
  function HAT_GLSL(L) { return `
    float k = vS.z, h = vS.y, n1 = nz(R.xy * 2.1 + R.z), n2 = nz(vec2(vS.x * 2.0, h * 6.0) + n1 * 0.2), n3 = nz(R.xz * 11.0 + R.y * 7.0), px = length(fwidth(R)); c = mix(${L(0x3b2f45)}, ${L(0x1d1824)}, smoothstep(0.3, 0.75, n1)); c = mix(c, ${L(0x6d5f68)}, smoothstep(0.55, 0.8, n3) * 0.35); hpR = 0.62; hpS = 0.8; gH = 0.0010 * (n3 - 0.5);
    float bd = step(0.0095, h) * (1.0 - smoothstep(0.044 - px, 0.044 + px, h)) * step(k, 1.5) * step(vU.x, 0.1); c = mix(c, mix(${L(0xb0201a)}, ${L(0x6e100e)}, smoothstep(0.35, 0.7, n2)) * (0.85 + 0.2 * sin(h * 900.0) * fade(px * 900.0, 1.0, 3.0)), bd); c = mix(c, ${L(0xc79a3e)}, max(seam(h - 0.0125, 0.0014, px), seam(h - 0.0415, 0.0014, px)) * bd); hpR = mix(hpR, 0.42, bd); gH += 0.0025 * bd;
    float tp = smoothstep(0.158, 0.166, h) * (1.0 - smoothstep(0.176, 0.180, h)) * step(k, 0.4); c = mix(c, c * 1.5, tp * 0.5); c = mix(c, ${L(0xa88a4a)}, smoothstep(0.136, 0.141, vU.x) * step(k, 2.5) * 0.65);
    if (k > 2.5) { c = mix(${L(0x7e1712)}, ${L(0x2a0806)}, smoothstep(0.0, 0.8, h)) * (0.8 + 0.4 * n1); hpR = 0.5; }`; }

  /* 皮帶、飛鏢袋：老皮革，壓線、金釦環、縮口繩 */
  function LEATHER_GLSL(L) { return `
    float k = vS.z, n1 = nz(R.xy * 2.7 + R.z * 1.3), n2 = nz(R.zy * 8.0 + R.x * 6.0), px = length(fwidth(R)); c = mix(${L(0x7a4a26)}, ${L(0x3a2010)}, smoothstep(0.30, 0.75, n1)); c = mix(c, ${L(0xa8743f)}, smoothstep(0.58, 0.78, n2) * 0.45); hpR = 0.46 + 0.25 * n1; hpS = 0.8; gH = (dA.r - 0.5) * 0.003;
    if (k < 0.5 && vS.x > 2.9) { c = mix(${L(0xcaa85e)}, ${L(0x7d5c2a)}, step(0.5, fract(R.y * 90.0 + R.z * 60.0))) * (0.75 + 0.4 * n1); hpR = 0.8; }                       // 束口繩
    else if (k < 0.5 && vS.x > 1.5) {                                          // 套在皮帶上的皮環：兩側車線、中間一顆銅釘
      float v = abs(vS.y - 0.5), rv = length(vec2((vS.y - 0.5) * 0.034, R.y - ${PBY.toFixed(4)})); c = mix(c * 0.62, ${L(0xd8b878)}, seam(v - 0.36, 0.030, fwidth(v)) * step(0.42, fract(R.y * 110.0)) * 0.75); c *= 1.0 - 0.45 * smoothstep(0.44, 0.50, v);
      float rk = 1.0 - smoothstep(0.0074, 0.0084, rv); c *= 1.0 - 0.45 * (1.0 - smoothstep(0.0084, 0.0120, rv)) * (1.0 - rk); c = mix(c, mix(${L(0xe8b750)}, ${L(0x8f6424)}, n1), rk); hpM = rk; hpR = mix(hpR, 0.30, rk); gH += 0.003 * rk * (1.0 - rv / 0.0084); }
    else if (k < 0.5) { float v = vS.y; c = mix(c, ${L(0xd8b878)}, max(seam(v - 0.42, 0.018, fwidth(v)), seam(v - 0.58, 0.018, fwidth(v))) * step(0.4, fract(vS.x * 90.0)) * 0.0 + max(seam(v - 0.38, 0.014, fwidth(v)), seam(v - 0.62, 0.014, fwidth(v))) * step(0.45, fract(vS.x * 80.0)) * 0.7);
      vec2 b = vec2(R.x * 1.0, R.y - 0.735) / vec2(0.052, 0.040); float mb = max(abs(b.x), abs(b.y)), bk = step(0.1, R.z) * (1.0 - smoothstep(0.96, 1.0, mb)), hole = 1.0 - smoothstep(0.58, 0.62, mb); c = mix(c, mix(mix(${L(0xe8b750)}, ${L(0x8f6424)}, n1), c * 0.6, hole), bk); hpM = bk * (1.0 - hole); hpR = mix(hpR, 0.30, hpM); gH += 0.004 * hpM; }
    else if (k < 1.5) { float h = R.y - ${POU[1].toFixed(4)}, fo = nz(vec2(vS.x * 2.2, 0.3 + h * 0.6)); c *= 0.72 + 0.6 * fo; gH += 0.010 * (fo - 0.5) * smoothstep(-0.16, -0.03, h); float cd = 1.0 - smoothstep(0.0055, 0.0075, abs(h + 0.031)); c = mix(c, mix(${L(0xcaa85e)}, ${L(0x7d5c2a)}, step(0.5, fract(vS.x * 30.0 + h * 60.0))), cd); gH += 0.004 * cd; float rim = smoothstep(-0.004, 0.0, h); c = mix(c, ${L(0xb2221b)}, rim * 0.8);
      vec2 q = vec2(fract(vS.x + 0.06) - 0.5, (h + 0.120) * 2.1); float r = length(q) / 0.145, w = atan(q.x, q.y) / 6.28318 * 10.0; vec3 cb = mod(floor(w + 10.0), 2.0) < 0.5 ? ${L(0xd6c08c)} : ${L(0x241a14)}; cb = mix(cb, ${L(0xb5241b)}, max(smoothstep(0.80, 0.84, r), 1.0 - smoothstep(0.22, 0.26, r))); c = mix(c, cb * (0.7 + 0.5 * n1), (1.0 - smoothstep(0.98, 1.02, r)) * (0.85 - 0.6 * smoothstep(0.5, 0.7, n2))); }
    else { c = ${L(0x2a170c)} * (0.7 + 0.5 * n1); hpR = 0.9; }`; }

  /* ==================================================================== 姿勢：一包數字 ====================================================================
   *   身體：px py pz（骨盆的位移）pp pw pr（骨盆 前傾／轉／側傾）sp sw sr（腰）cp cw cr（胸）hp hw hr（頭，相對於胸）yaw（整個人轉身）tx tz（整個人倒下）bel（肚子鼓起）lk（聽 look 的程度）
   *   手：[L|R] + x y z（手腕，胸口座標；x 一律「往外」為正，左右寫法相同）fx fy fz（指尖方向）nx ny nz（掌心方向）e（手肘往外抬）g（1 = 不跟著胸口動）h（1 = 跟著頭動）c（手指彎）i（食指另外加）s（張開）t（拇指彎）o（拇指對掌）u（聳肩）
   *   腳：[l|r] + x z（往外、往前）y（離地）o（外八）t（踮腳尖）；air = 腳離地跟著身體
   *   臉：jaw（張嘴）smi（嘴角 上+ 下-）upl（上唇掀起）pk（嘟嘴）bL bR（眉高）bi（眉頭 + 八字／- 生氣）uL uR（眼皮：1 閉、- 瞪大）lw（下眼皮推高）ck（臉頰鼓起）gx gy（眼珠）ton（吐舌）
   *   道具：hk（帽子在左手）hn（1 = 帽子倒過來坐在左手掌心）hy（帽子彈起）*/
  var AK = ['x', 'y', 'z', 'fx', 'fy', 'fz', 'nx', 'ny', 'nz', 'e', 'g', 'h', 'c', 'i', 's', 't', 'o', 'u'], FK = ['x', 'z', 'y', 'o', 't'];
  var REST = { px: 0, py: -0.015, pz: 0, pp: 0.03, pw: 0, pr: 0, sp: -0.02, sw: 0, sr: 0, cp: -0.02, cw: 0, cr: 0, hp: 0.05, hw: 0, hr: 0, yaw: 0, tx: 0, tz: 0, bel: 0, lk: 1, air: 0,
    jaw: 0.04, smi: 0.25, upl: 0, pk: 0, bL: 0, bR: 0, bi: 0, uL: 0.06, uR: 0.06, lw: 0.15, ck: 0.1, gx: 0, gy: 0, ton: 0, hk: 0, hn: 0, hy: 0, sq: 0 };
  var ARM0 = { x: 0.590, y: 0.930, z: 0.090, fx: -0.05, fy: -0.95, fz: 0.25, nx: -0.97, ny: 0.05, nz: -0.15, e: 0, g: 0, h: 0, c: 0.32, i: -0.06, s: 0.1, t: 0.2, o: 0.25, u: 0 }, FOOT0 = { x: 0, z: 0, y: 0, o: 0.36, t: 0 };
  ['L', 'R'].forEach(function (k) { AK.forEach(function (a) { REST[k + a] = ARM0[a]; }); }); ['l', 'r'].forEach(function (k) { FK.forEach(function (a) { REST[k + a] = FOOT0[a]; }); });
  var NM = Object.keys(REST), FACE = ['jaw', 'smi', 'upl', 'pk', 'bL', 'bR', 'bi', 'uL', 'uR', 'lw', 'ck', 'ton'], MIX = NM.filter(function (n) { return ['lx', 'lz', 'rx', 'rz', 'ly', 'ry'].indexOf(n) < 0; });
  function rest(o) { for (var i = 0; i < NM.length; i++) o[NM[i]] = REST[NM[i]]; return o; }

  /* ---------- 關鍵姿勢表 → 每個頻道一條曲線 ----------
   * keys = [[秒, 緩動, { 頻道: 值, R: [x,y,z], Rf: [..], Rn: [..], A…（兩手一起）, l…／r…（腳）}]…]。每一列只動它有寫的頻道，從上一列的時間開始動（第四個數字 = 改從這一秒開始）；沒寫到的停在原來的值 */
  function soft(t, a) { return t - a * Math.sin(PI * t) / PI; }                 // 起步軟一點：第一格不會突然跳出去（表演會用 1.3～1.7 倍速播）
  var EASE = {
    s: function (t) { return t * t * (3 - 2 * t); }, i: function (t) { return t * t; }, I: function (t) { return t * t * t; }, o: function (t) { t = 1 - soft(t, 0.5); return 1 - t * t; }, O: function (t) { t = 1 - soft(t, 0.65); return 1 - t * t * t * t; }, l: function (t) { return t; },
    b: function (t) { t = soft(t, 0.72) - 1; return 1 + t * t * (2.9 * t + 1.9); }, a: function (t) { return t * t * (2.6 * t - 1.6); }, e: function (t) { if (t >= 1) return 1; t = soft(t, 0.6); return 1 - Math.exp(-6.5 * t) * Math.cos(t * 13); }, x: function (t) { return t >= 1 ? 1 : 0; } };
  function expand(o) {
    var r = {}, k, v, put = function (p, a, v) { a.forEach(function (n, i) { r[p + n] = v[i]; }); };
    for (k in o) {
      v = o[k];
      if (Array.isArray(v)) { var sides = k[0] === 'A' ? ['L', 'R'] : [k[0]], q = k.slice(1); sides.forEach(function (s) { put(s, q === 'f' ? ['fx', 'fy', 'fz'] : q === 'n' ? ['nx', 'ny', 'nz'] : ['x', 'y', 'z'], v); }); }
      else if (k[0] === 'A' && k.length === 2) { r['L' + k[1]] = v; r['R' + k[1]] = v; }
      else if (k === 'b') { r.bL = r.bR = v; } else if (k === 'lid') { r.uL = r.uR = v; } else if (k === 'fo') { r.lo = r.ro = v; } else if (k === 'fx') { r.lx = r.rx = v; } else if (k === 'fy') { r.ly = r.ry = v; } else if (k === 'ft') { r.lt = r.rt = v; }
      else { if (!(k in REST)) throw Error('小丑動作：沒有這個頻道 ' + k); r[k] = v; }
    }
    return r;
  }
  function compile(c) {
    var tr = {}, base = expand(c.base || {}), n, last = 0;
    (c.keys || []).forEach(function (K) { var o = expand(K[2]), n, t0 = K[3] !== undefined ? K[3] : last; for (n in o) (tr[n] = tr[n] || []).push([t0, K[0], o[n], EASE[K[1]]]); last = K[0]; });
    c.B = base; c.T = [];
    for (n in tr) c.T.push([n, tr[n], n in base ? base[n] : REST[n]]);
    return c;
  }
  function evaluate(c, t, p) {
    var n, i, k, K, v, q, B = c.B;
    for (n in B) p[n] = B[n];
    for (i = 0; i < c.T.length; i++) {
      K = c.T[i][1]; v = c.T[i][2];
      for (k = 0; k < K.length; k++) { q = K[k]; if (t <= q[0] && q[1] > q[0]) break; if (t < q[1]) { v += (q[2] - v) * q[3]((t - q[0]) / (q[1] - q[0])); break; } v = q[2]; }
      p[c.T[i][0]] = v;
    }
    return p;
  }
  function env(a, b, c, d, t) { return sm(a, b, t) * (1 - sm(c, d, t)); }
  function wob(t) { return Math.sin(t) * 0.6 + Math.sin(t * 1.71 + 1.3) * 0.4; }
  /* 拿著飛鏢：尖端朝 D、掌心朝 N → 手的指尖方向、掌心方向 */
  var DGA = 0.42, DGB = Math.sqrt(1 - 0.42 * 0.42);        // 尖端方向 = DGA·指尖 − DGB·拇指側
  function dartHand(D, N) { D = norm(D); N = norm(sub(N, mul(D, dot(N, D)))); var E = cross(D, N); /* 指尖 = a·D + b·E' */ return { f: add(mul(D, DGA), E, -DGB), n: N }; }

  /* ==================================================================== 骨架工具 */
  var ORG = new V3(), IDQ = new Q4(), QT = new Q4(), QI = new Q4(), QA = new Q4(), QB = new Q4(), QC = new Q4(), MT = new THREE.Matrix4(), EU = new THREE.Euler(0, 0, 0, 'YXZ');
  var FX = new V3(), FY = new V3(), FZ = new V3(), J0 = new V3(), J1 = new V3(), J2 = new V3(), DD = new V3(), NV = new V3(), HV = new V3(), PO = new V3(), AP = new V3(), AV = new V3(), YAX = new V3(0, 1, 0), XAX = new V3(1, 0, 0), ZAX = new V3(0, 0, 1);
  function av(a) { return new V3(a[0], a[1], a[2]); }
  function fk(pp, pq, b, op, oq) { op.copy(b.position).applyQuaternion(pq).add(pp); oq.copy(pq).multiply(b.quaternion); }
  function basis(n, a, b, out) { FY.subVectors(b, a).normalize(); FX.copy(n).addScaledVector(FY, -n.dot(FY)).normalize(); FZ.crossVectors(FX, FY); return out.setFromRotationMatrix(MT.makeBasis(FX, FY, FZ)); }
  function mirQ(q) { q.y = -q.y; q.z = -q.z; return q; }   // 左右鏡射一個旋轉
  function mirV(v) { v.x = -v.x; return v; }
  /* 手的座標：F（指尖）、N（掌心）→ 旋轉。右手的 T = N × F */
  function handQ(fx, fy, fz, nx, ny, nz, out) {
    FX.set(fx, fy, fz).normalize(); FZ.set(nx, ny, nz); FZ.addScaledVector(FX, -FZ.dot(FX)); if (FZ.lengthSq() < 1e-6) FZ.set(0, 1, 0.01).addScaledVector(FX, -FX.y); FZ.normalize(); FY.crossVectors(FZ, FX);
    return out.setFromRotationMatrix(MT.makeBasis(FX, FY, FZ));
  }
  var RH = handQ(HF[0], HF[1], HF[2], HN[0], HN[1], HN[2], new Q4()).invert(), vF = av(HF), vT = av(HT), vN = av(HN), vFD = av(FDIR);
  var SV = av(SH), ARMP = (function () {
    var pole = new V3(0.72, -0.30, -0.62), d = av(sub(WR, SH)).normalize(), n = pole.clone(); n.addScaledVector(d, -n.dot(d)).normalize(); n = new V3().crossVectors(n, d).normalize();
    return { pole: pole, r0: basis(n, av(SH), av(EL), new Q4()).invert(), r1: basis(n, av(EL), av(WR), new Q4()).invert() };
  })();
  var S = {}; ['pelvis', 'spine', 'chest', 'neck', 'head', 'belly'].forEach(function (n) { S[n] = { p: new V3(), q: new Q4() }; });
  var HD0 = av([0, 1.560, -0.012]), CH0 = av([0, 1.225, -0.040]);

  /* ---------- 碰撞：身體是幾顆橢球（跟雕塑用的同一組），跟著各自的骨頭動 ---------- */
  var BOD = [['belly', BC, BR], ['chest', [0, 1.275, -0.010], [0.345, 0.205, 0.235]], ['chest', [0.155, 1.225, 0.175], [0.165, 0.125, 0.135]], ['chest', [-0.155, 1.225, 0.175], [0.165, 0.125, 0.135]],
    ['spine', [0, 1.115, -0.080], [0.375, 0.290, 0.255]], ['spine', [0.300, 1.040, -0.060], [0.150, 0.170, 0.190]], ['spine', [-0.300, 1.040, -0.060], [0.150, 0.170, 0.190]], ['pelvis', [0, 0.800, 0], [0.385, 0.215, 0.330]],
    ['pelvis', [0.150, 0.800, -0.185], [0.205, 0.195, 0.185]], ['pelvis', [-0.150, 0.800, -0.185], [0.205, 0.195, 0.185]]].map(function (q) { return { b: q[0], c: q[1], r: q[2] }; });
  /* 領子還要讓開肩膀與上臂（舉手時會頂上來） */
  var BOD2 = BOD.concat([-1, 1].reduce(function (a, s) { var k = s < 0 ? 'L' : 'R', B1 = function (b, p, r) { return { b: b + k, c: mir(p, s), r: [r, r, r] }; }; return a.concat([B1('sh', add(SH, [0.010, 0.004, 0]), 0.128), B1('sh', add(SH, ADIR, 0.115), 0.108), B1('sh', add(SH, ADIR, 0.230), 0.090), B1('el', EL, 0.075), B1('el', add(EL, FDIR, 0.10), 0.075), B1('el', add(EL, FDIR, 0.19), 0.065)]); }, []));
  var BORG = { shL: mir(SH, -1), shR: SH, elL: mir(EL, -1), elR: EL, pelvis: PV, spine: [0, 0.990, -0.050], chest: [0, 1.225, -0.040], belly: [0, 0.985, 0.020] }, BSC = new V3(1, 1, 1), BK = 0.10, CN = new V3(), CL = new V3(), CG = new V3(), CI = new Q4();
  /* 點 p（模型座標）離身體表面多遠：負的 = 在裡面；CN = 往外的方向。*/
  function bodyDist(p, L) {
    L = L || BOD; var best = 9, i, last = '', o; for (i = 0; i < L.length; i++) {
      var e = L[i], r = e.r; if (e.b !== last) { last = e.b; o = BORG[last]; CI.copy(S[last].q).invert(); CL.copy(p).sub(S[last].p).applyQuaternion(CI); if (last === 'belly') CL.divide(BSC); }
      var x = (CL.x + o[0] - e.c[0]) / r[0], y = (CL.y + o[1] - e.c[1]) / r[1], z = (CL.z + o[2] - e.c[2]) / r[2], k0 = Math.sqrt(x * x + y * y + z * z), gx = x / r[0], gy = y / r[1], gz = z / r[2], k1 = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-6, d = k0 < 0.12 ? -Math.min(r[0], r[2]) : k0 * (k0 - 1) / k1, h = (d - best) / BK;
      if (h >= 1) continue; CG.set(gx, gy, gz); if (last === 'belly') CG.divide(BSC); CG.normalize().applyQuaternion(S[last].q);      // 圓滑地融在一起（跟雕塑時一樣），接縫處才不會低估
      if (h <= -1) { best = d; CN.copy(CG); } else { h = 0.5 - 0.5 * h; best = best + (d - best) * h - BK * h * (1 - h); CN.lerp(CG, h).normalize(); }
    }
    return best;
  }
  /* 手上會碰到身體的點（手的座標 f、t、n，半徑）：腕、掌根、掌側、四個指根；手指的中節與指尖照現在彎的角度算 */
  var HPT = [[-0.010, 0, 0, 0.036], [0.042, 0.022, 0.008, 0.026], [0.045, -0.020, 0.006, 0.024], [0.100, 0.0375, 0, 0.0145], [0.105, 0.0125, 0, 0.0145], [0.101, -0.0125, 0, 0.0140], [0.091, -0.036, 0, 0.0130]].map(function (p) { return p.map(function (x) { return x * HGR; }); });
  var HTP = [0, 1, 2, 3, 4, 5, 6, 7].map(function () { return [0, 0, 0, 0]; }), HF3 = new V3(), HT3 = new V3(), HN3 = new V3(), CPT = new V3(), CAX = new V3(), CARM = new V3(), CQ2 = new Q4();
  function tips(q) {
    for (var i = 0; i < 4; i++) { var g = FG[i], n = Math.min(i, 2) * 2, a = FREST[0] + q[n], f = g.f + g.L[0] * Math.cos(a), h = -0.004 + g.L[0] * Math.sin(a), A = HTP[i * 2], T = HTP[i * 2 + 1], c = Math.cos(g.a), s = Math.sin(g.a), w = g.L[0] * Math.cos(a);
      A[0] = (g.f + w * c) * HGR; A[1] = (g.t + w * s) * HGR; A[2] = h * HGR; A[3] = g.r * HGR; a += FREST[1] + q[n + 1]; w += g.L[1] * Math.cos(a); h += g.L[1] * Math.sin(a); a += FREST[2]; w += g.L[2] * Math.cos(a); h += g.L[2] * Math.sin(a); T[0] = (g.f + w * c) * HGR; T[1] = (g.t + w * s) * HGR; T[2] = h * HGR; T[3] = g.r * HGR; }
  }
  /* 手腕 W、指尖方向 F、掌心方向 Nn（模型座標）→ 推到身體外面。掌根整隻推開；手指頂到就順著肚皮轉手腕 */
  function handOut(W, F, Nn, side, q) {
    var it, i, P, d, turn = 0; tips(q); F.normalize();
    for (it = 0; it < 8; it++) {
      var hit = false; Nn.addScaledVector(F, -Nn.dot(F)).normalize(); HT3.crossVectors(Nn, F).multiplyScalar(side);
      for (i = 0; i < 15; i++) {
        P = i < 7 ? HPT[i] : HTP[i - 7]; CARM.copy(F).multiplyScalar(P[0]).addScaledVector(HT3, P[1]).addScaledVector(Nn, P[2]); CPT.copy(W).add(CARM); d = P[3] + 0.007 - bodyDist(CPT); if (d <= 0) continue; hit = true;
        if (i < 3 || turn > 0.9) { W.addScaledVector(CN, d); continue; }
        var L = CARM.length(), a = Math.min(0.22, 0.62 * d / L); CAX.crossVectors(CARM, CN); if (CAX.lengthSq() < 1e-8) { W.addScaledVector(CN, d); continue; } CAX.normalize(); CQ2.setFromAxisAngle(CAX, a); F.applyQuaternion(CQ2); Nn.applyQuaternion(CQ2); HT3.applyQuaternion(CQ2); turn += a; W.addScaledVector(CN, d * 0.42);
      }
      if (!hit) break;
    }
  }
  /* 手腕彎多少（弧度）：WB.x = 往掌心或手背彎、WB.y = 往拇指或小指偏。D = 前臂方向、F = 指尖方向、Nn = 掌心朝向 */
  var WB = { x: 0, y: 0 }, WT = new V3(), WA = new V3(), WQ = new Q4(), WL = { x: [0.62, 1.05], y: [0.26, 0.50] };       // [自在的範圍, 極限]
  function wristBend(D, F, Nn) { WT.crossVectors(Nn, F).normalize(); WB.x = Math.atan2(-D.dot(Nn), D.dot(F)); WB.y = Math.asin(Math.max(-1, Math.min(1, D.dot(WT)))); return WB; }
  function softLim(x, L) { var a = Math.abs(x), r = L[1] - L[0]; return a <= L[0] ? x : (x < 0 ? -1 : 1) * (L[0] + r * (1 - Math.exp(-(a - L[0]) / r))); }
  function wristFit(D, F, Nn) {
    F.normalize(); Nn.addScaledVector(F, -Nn.dot(F)).normalize(); wristBend(D, F, Nn); WB.rx = WB.x; WB.ry = WB.y; var x = softLim(WB.x, WL.x), y = softLim(WB.y, WL.y); if (Math.abs(x - WB.x) + Math.abs(y - WB.y) < 1e-4) return;
    WA.copy(F).multiplyScalar(Math.cos(y) * Math.cos(x)).addScaledVector(Nn, -Math.cos(y) * Math.sin(x)).addScaledVector(WT, Math.sin(y)); WQ.setFromUnitVectors(WA, D); F.applyQuaternion(WQ); Nn.applyQuaternion(WQ); WB.x = x; WB.y = y;
  }
  /* 手肘、前臂頂到身體：繞著「肩 → 腕」那條線往外轉。袖子是軟的，允許壓進去一點 */
  var EPT = new V3(), ETV = new V3(), EJ = new V3(), EF = new V3(), EN = new V3();
  function elbowCost(DDv, HVv, J0v, J2v, a, h, s, an) {
    ETV.copy(HVv).applyAxisAngle(DDv, an); EJ.copy(J0v).addScaledVector(DDv, a).addScaledVector(ETV, h); var i, c = 0, d;
    for (i = 0; i < 4; i++) { if (i === 0) EPT.copy(EJ); else if (i === 1) EPT.copy(EJ).lerp(J2v, 0.35); else if (i === 2) EPT.copy(EJ).lerp(J2v, 0.68); else EPT.copy(EJ).lerp(J0v, 0.40); if (s < 0) EPT.x = -EPT.x; d = (i === 2 ? 0.080 : 0.088) - bodyDist(EPT); if (d > 0) c += d * d; }
    EPT.copy(J2v).sub(EJ).normalize(); wristBend(EPT, EF, EN); d = Math.max(0, Math.abs(WB.x) - 0.50); c += WK * d * d; d = Math.max(0, Math.abs(WB.y) - 0.20); c += WK * d * d;
    return c + 0.00035 * an * an + (EJ.y > J0v.y + 0.10 ? 0.02 * (EJ.y - J0v.y - 0.10) : 0);
  }
  var WK = 0.0045;                                          // 手腕太彎，手肘願意讓多少
  function elbowOut(DDv, HVv, J0v, J1v, J2v, a, h, s, N, k) {
    var i, b = 0, bc = elbowCost(DDv, HVv, J0v, J2v, a, h, s, 0), c, st, st0; if (bc > 1e-6) { for (i = -6; i <= 6; i++) { if (!i) continue; c = elbowCost(DDv, HVv, J0v, J2v, a, h, s, i * 0.24); if (c < bc) { bc = c; b = i * 0.24; } } st0 = b; for (st = 0.12; st > 0.02; st *= 0.5) { for (i = -1; i <= 1; i += 2) { c = elbowCost(DDv, HVv, J0v, J2v, a, h, s, b + i * st); if (c < bc) { bc = c; b += i * st; break; } } } }
    b *= 1 - N.jw[k].w; if (s > 0 && N.th) b *= 1 - N.th.w; var w = N.sw[k]; w = N.first ? b : w + (b - w) * (1 - Math.exp(-22 * N.step)); N.sw[k] = w; if (Math.abs(w) > 1e-4) { HVv.applyAxisAngle(DDv, w); J1v.copy(J0v).addScaledVector(DDv, a).addScaledVector(HVv, h); }
  }

  /* ---------- 手臂：肩 → 肘 → 腕。左手整個鏡射成右手來解，再鏡射回去 ---------- */
  var HANDS = { L: { p: new V3(), q: new Q4() }, R: { p: new V3(), q: new Q4() } }, SP0 = new V3(), W0 = new V3(), HQ0 = new Q4(), CQ = new Q4(), CP = new V3(), QU = new Q4(), QL = new Q4();
  var RT = new V3(), RD = new V3(), RT2 = new V3(), RP = { f: 0.1335, t: 0.0270, n: 0.0732 };
  /* 右手拿著鏢，鏢尖要剛好落在世界上的某一點（插桌面、拔飛鏢）：d.reach = { p 鏢尖, dir 鏢尖朝向（可省略）, off 鏢尖離捏住的地方多遠（世界公尺） }，N.rk = 有幾成照它 */
  function reach(N, W, F, Nn) {
    var r = N.d.reach, g = N.grp, sz = N.sz, k = N.rk; QI.copy(g.quaternion).invert(); RT.copy(r.p).sub(g.position).applyQuaternion(QI).multiplyScalar(1 / sz); F.normalize(); Nn.normalize();
    if (r.dir) { RD.copy(r.dir).applyQuaternion(QI); var h = dartHand([RD.x, RD.y, RD.z], [Nn.x, Nn.y, Nn.z]); F.lerp(RD.fromArray(h.f), k).normalize(); Nn.lerp(RD.fromArray(h.n), k); }
    Nn.addScaledVector(F, -Nn.dot(F)).normalize(); RT2.crossVectors(Nn, F); var o = (r.off === undefined ? 0.13 : r.off) / sz;      // 右手的 T = N × F
    RT.addScaledVector(F, -DGA * o - RP.f * HGR).addScaledVector(RT2, DGB * o - RP.t * HGR).addScaledVector(Nn, -RP.n * HGR); W.lerp(RT, k);
  }
  /* 把鏢丟到桌上的手臂（右手）：手肘往外抬高當軸 → 前臂往上收、手腕慢半拍往後翹 → 手肘先往下帶，前臂甩下來，手腕最後才甩過去 → 放手 → 餘勢：手腕往下折、手指張開 → 彈回來。
   * 每一條都是「開始抬手之後幾秒 → 值」，由身體往手指一節比一節晚：el 上臂方向（往外、往上、往前）、fo 前臂仰角、dv 手腕往拇指側翹、ex 手腕往掌心折（負 = 往手背翹）、ro 掌心轉向前下方。第四個數字 1 = 跟放手那一刻的前臂仰角比
   * 放手那一刻的仰角不是寫死的：手肘在哪、桌上那一點在哪，解出「鏢尖正好指著那一點」的角度，所以鏢順著甩的方向直直飛過去，不必在空中轉彎 */
  var THR = { REL: 0.50, K: {
    e0: [[0.04, 0.55], [0.34, 0.80], [0.50, 0.82], [0.60, 0.80], [0.86, 0.72]], e1: [[0.04, -0.68], [0.34, -0.10], [0.41, -0.12], [0.50, -0.36], [0.60, -0.33], [0.72, -0.36], [0.90, -0.60]], e2: [[0.04, 0.48], [0.34, 0.42], [0.50, 0.36], [0.58, 0.34], [0.80, 0.06]],
    fo: [[0.04, 22], [0.28, 80], [0.385, 100], [0.50, 0, 1], [0.565, -8, 1], [0.64, -4, 1], [0.86, 40, 1]], dv: [[0.02, 0], [0.12, -16], [0.36, 24], [0.455, 27], [0.50, -10], [0.55, -14], [0.64, -10], [0.86, 4]],
    ex: [[0.02, 6], [0.12, 30], [0.36, -50], [0.44, -48], [0.50, 0], [0.56, 38], [0.65, 29], [0.84, -20]], ro: [[0.04, 10], [0.36, 34], [0.44, 28], [0.50, 0], [0.57, 55], [0.65, 64], [0.86, 40]] } };
  function pchip(P, t, add) {                              // 平滑、不會衝過頭的曲線
    var n = P.length, i, v = function (q) { return q[1] + (q[2] ? add : 0); }; if (t <= P[0][0]) return v(P[0]); if (t >= P[n - 1][0]) return v(P[n - 1]);
    for (i = 0; t > P[i + 1][0]; i++); var sl = function (j) { return (v(P[j + 1]) - v(P[j])) / (P[j + 1][0] - P[j][0]); }, m = function (j) { if (j <= 0 || j >= n - 1) return 0; var a = sl(j - 1), b = sl(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
    return herm(v(P[i]), m(i), v(P[i + 1]), m(i + 1), P[i + 1][0] - P[i][0], t - P[i][0]);
  }
  var TS = new V3(), TE = new V3(), TU = new V3(), TN = new V3(), TA = new V3(), TB = new V3(), TC = new V3(), TD = new V3();
  function throwArm(N, J0, W, F, Nn) {                     // J0 = 肩膀；算出手腕、指尖、掌心；N.th.e = 手肘；N.d.rel = 放手那一刻鏢尖在世界上的 { p, dir }
    var H = N.th, r = N.d.reach, g = N.grp, sz = N.sz, K = THR.K, t = H.t, D2 = PI / 180; QI.copy(g.quaternion).invert(); TS.copy(r.p).sub(g.position).applyQuaternion(QI).multiplyScalar(1 / sz);
    TE.set(pchip(K.e0, t), pchip(K.e1, t), pchip(K.e2, t)).normalize().multiplyScalar(L0).applyQuaternion(CQ).add(J0); (H.e || (H.e = new V3())).copy(TE);
    // 甩的平面：穿過桌上那一點；鏢捏在掌心這一側，所以平面往掌心偏一點
    TS.sub(TE); var ds = Math.hypot(TS.x, TS.z), nn = RP.n * HGR, sd = nn / ds, cd = Math.sqrt(1 - sd * sd), h = TS.y, a = ds * cd, dx = TS.x / ds, dz = TS.z / ds; TU.set(cd * dx + sd * dz, 0, cd * dz - sd * dx); TN.set(-TU.z, 0, TU.x);
    var o = (r.off === undefined ? 0.13 : r.off) / sz, ff = DGA * o + RP.f * HGR, ft = DGB * o - RP.t * HGR, dr = pchip(K.dv, THR.REL) * D2, lo = -0.7, hi = 1.25, i, f, m, q, cx, sx, u, v, pu, pv;
    for (i = 0; i < 16; i++) { m = (lo + hi) / 2; q = m + dr; cx = Math.cos(q); sx = Math.sin(q); pu = L1 * Math.cos(m) + cx * ff + sx * ft; pv = L1 * Math.sin(m) + sx * ff - cx * ft; u = DGA * cx + DGB * sx; v = DGA * sx - DGB * cx; if (u * (h - pv) - v * (a - pu) > 0) lo = m; else hi = m; }
    var rp = N.d.rel || (N.d.rel = { p: new V3(), dir: new V3() }); rp.fo = m / D2; rp.pitch = Math.atan2(v, u) / D2;
    rp.dir.copy(TU).multiplyScalar(u).setY(v).applyQuaternion(g.quaternion).normalize(); rp.p.copy(TU).multiplyScalar(pu).setY(pv).addScaledVector(TN, nn).add(TE).multiplyScalar(sz).applyQuaternion(g.quaternion).add(g.position);
    // 現在這一刻
    f = pchip(K.fo, t, rp.fo) * D2; var dv = pchip(K.dv, t) * D2, ex = pchip(K.ex, t) * D2, ro = pchip(K.ro, t) * D2;
    TA.copy(TU).multiplyScalar(Math.cos(f)).setY(Math.sin(f)); TB.copy(TU).multiplyScalar(-Math.sin(f)).setY(Math.cos(f)); W.copy(TE).addScaledVector(TA, L1);
    TC.copy(TN).multiplyScalar(Math.cos(ro)).addScaledVector(TB, -Math.sin(ro)); TD.copy(TB).multiplyScalar(Math.cos(ro)).addScaledVector(TN, Math.sin(ro));      // 掌心、拇指側
    TA.multiplyScalar(Math.cos(dv)).addScaledVector(TD, Math.sin(dv)); F.copy(TA).multiplyScalar(Math.cos(ex)).addScaledVector(TC, Math.sin(ex)); Nn.copy(TC).multiplyScalar(Math.cos(ex)).addScaledVector(TA, -Math.sin(ex));
  }
  var TW = new V3(), TF = new V3(), TM = new V3(), KW = new V3(), KF = new V3(), KQN = new V3();
  function solveArm(B, k, p, N) {
    var s = k === 'L' ? -1 : 1, G = function (n) { return p[k + n]; };
    // 目標：胸口座標 → 模型座標（可以改成跟著頭、或固定在模型座標）
    var tgt = function (sx, vec, dir, out) {                // vec 是「靜止姿勢的模型座標」
      out.set(sx * vec[0], vec[1], vec[2]); var g = G('g'), h = G('h');
      AP.copy(out); if (!dir) AP.sub(CH0); AP.applyQuaternion(S.chest.q); if (!dir) AP.add(S.chest.p);
      if (h > 0.001) { AV.copy(out); if (!dir) AV.sub(HD0); AV.applyQuaternion(S.head.q); if (!dir) AV.add(S.head.p); AP.lerp(AV, h); }
      if (g > 0.001) { AV.copy(out).applyQuaternion(N.yq); AP.lerp(AV, g); }
      return out.copy(AP);
    };
    tgt(s, [G('x'), G('y'), G('z')], false, W0);
    var F = tgt(s, [G('fx'), G('fy'), G('fz')], true, J1).clone(), Nn = tgt(s, [G('nx'), G('ny'), G('nz')], true, J2).clone();
    var J = N.jw[k]; if (J.w > 0.001) { W0.lerp(J.p, J.w); F.normalize().lerp(J.f, J.w); Nn.normalize().lerp(J.n, J.w); }                       // 雜耍的手
    F.normalize(); Nn.normalize(); handOut(W0, F, Nn, s, N.fg[k]);
    if (s > 0 && N.rk > 0.001 && N.d.reach) reach(N, W0, F, Nn);
    if (s < 0) { mirV(W0); mirV(F); mirV(Nn); }
    CQ.copy(S.chest.q); CP.copy(S.chest.p); if (s < 0) { mirQ(CQ); mirV(CP); }
    var TH = s > 0 && N.th && N.th.w > 0.001 && N.d.reach ? N.th : null, toss = function (sh) { throwArm(N, sh, TW, TF, TM); W0.lerpVectors(KW, TW, TH.w); F.lerpVectors(KF, TF, TH.w).normalize(); Nn.lerpVectors(KQN, TM, TH.w).normalize(); };
    if (TH) { KW.copy(W0); KF.copy(F); KQN.copy(Nn); toss(J0.copy(SV).sub(CH0).applyQuaternion(CQ).add(CP)); }
    // 肩膀跟著手抬、往前送
    var b = B['sh' + k]; AP.copy(W0).sub(CP).applyQuaternion(QI.copy(CQ).invert()).add(CH0);
    var up = 0.055 * G('u') + 0.060 * sm(1.35, 1.80, AP.y), fw = 0.050 * sm(0.30, 0.62, AP.z), inn = 0.045 * sm(0.30, 0.0, AP.x) * sm(0.1, 0.4, AP.z);
    SP0.copy(SV).add(AV.set(-inn - 0.02 * sm(1.6, 1.9, AP.y), up, fw)); b.position.set(s * SP0.x, SP0.y, SP0.z).sub(CH0);
    J0.copy(SP0).sub(CH0).applyQuaternion(CQ).add(CP); if (TH) toss(J0);
    DD.subVectors(W0, J0); var d = DD.length() || 1e-6, mx = L0 + L1 - 0.004, so = 0.03, dc = Math.max(d, 0.13); if (d > mx - so) dc = mx - so * Math.exp(-(d - mx + so) / so);
    DD.multiplyScalar(1 / d); J2.copy(J0).addScaledVector(DD, dc);
    PO.copy(ARMP.pole).applyQuaternion(CQ).applyAxisAngle(DD, -G('e')); if (J.w > 0.001 && J.e) { AV.copy(J.e); if (s < 0) mirV(AV); PO.normalize().lerp(AV.sub(J0).normalize(), J.w); } if (TH) PO.normalize().lerp(AV.copy(TH.e).sub(J0).normalize(), TH.w); NV.crossVectors(PO, DD).normalize(); HV.crossVectors(DD, NV).normalize();
    var a = (L0 * L0 - L1 * L1 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, L0 * L0 - a * a)); J1.copy(J0).addScaledVector(DD, a).addScaledVector(HV, h);
    EF.copy(F).normalize(); EN.copy(Nn).addScaledVector(EF, -Nn.dot(EF)).normalize();
    if (h > 0.02) { elbowOut(DD, HV, J0, J1, J2, a, h, s, N, k); NV.crossVectors(HV, DD).normalize(); }
    basis(NV, J0, J1, QU).multiply(ARMP.r0); basis(NV, J1, J2, QL).multiply(ARMP.r1);
    wristFit(AV.copy(J2).sub(J1).normalize(), F, Nn); N.wr[k][0] = WB.rx; N.wr[k][1] = WB.ry;
    handQ(F.x, F.y, F.z, Nn.x, Nn.y, Nn.z, HQ0).multiply(RH);
    var put = function (bn, q) { bn.quaternion.copy(q); if (s < 0) mirQ(bn.quaternion); };
    put(b, QA.copy(CQ).invert().multiply(QU)); put(B['el' + k], QA.copy(QU).invert().multiply(QL));
    // 前臂的扭轉分一半給前臂中段，袖口才不會擰成一條
    QA.copy(QL).invert().multiply(HQ0); if (QA.w < 0) { QA.x *= -1; QA.y *= -1; QA.z *= -1; QA.w *= -1; }
    var tw = 2 * Math.atan2(QA.x * vFD.x + QA.y * vFD.y + QA.z * vFD.z, QA.w); QB.setFromAxisAngle(vFD, tw * 0.6);
    put(B['fa' + k], QB); put(B['ha' + k], QC.copy(QB).invert().multiply(QA));
    var H = HANDS[k]; H.p.copy(J2); H.q.copy(HQ0); if (s < 0) { mirV(H.p); mirQ(H.q); }
    fingers(B, k, p, N);
  }
  /* 手指：食、中、無名＋小指各兩節，拇指兩節。hold = 'dart' 'mug' 'bag' 時改用固定的握法 */
  var GRIPS = {
    dart: { i0: 0.534, i1: 0.421, m0: 0.314, m1: 0.730, r0: 0.62, r1: 0.80, s: -0.13, to: 1.378, t0: 0.060, t1: 0.009 },      // 數值解出來的：食指、中指、拇指的指腹剛好貼著鏢身
    mug: { i0: 1.15, i1: 1.35, m0: 1.18, m1: 1.40, r0: 1.18, r1: 1.42, s: -0.13, to: 0.85, t0: 0.30, t1: 0.55 },
    bag: { i0: 1.05, i1: 1.25, m0: 1.05, m1: 1.30, r0: 1.05, r1: 1.30, s: -0.13, to: 0.90, t0: 0.25, t1: 0.65 } };
  var FAX = [FG[0].a, FG[1].a, (FG[2].a + FG[3].a) / 2].map(function (a) { return vT.clone().multiplyScalar(Math.cos(a)).addScaledVector(vF, -Math.sin(a)); });      // 每根手指彎的軸（跟著手指張開的角度）
  function fingers(B, k, p, N) {
    var s = k === 'L' ? -1 : 1, G = function (n) { return p[k + n]; }, c = G('c') - 0.10, sp = G('s'), H = N.hold[k], q = N.fg[k];
    var ci = c + G('i'), v = [1.30 * ci, 1.70 * ci, 1.30 * c, 1.75 * c, 1.34 * (c + 0.03), 1.80 * (c + 0.03), sp * 0.30 - 0.11, 0.2 + G('o') * 0.95 - 0.2, (G('t') - 0.2) * 0.55, (G('t') - 0.2) * 1.10], i;
    var fist = sm(0.66, 0.95, G('c')); if (fist > 0) { v[7] = lerp(v[7], 1.25, fist); v[8] = lerp(v[8], 0.20, fist); v[9] = lerp(v[9], 0.75, fist); }                   // 握拳：拇指蓋在手指外面
    if (H.w > 0.001) { var P0 = GRIPS[H.n], a = [P0.i0, P0.i1, P0.m0, P0.m1, P0.r0, P0.r1, P0.s, P0.to, P0.t0, P0.t1]; for (i = 0; i < 10; i++) v[i] = lerp(v[i], a[i], H.w); }
    var X = N.hx && N.hx[k], xm = 0, xr = 0; if (X && X.w > 0) { for (i = 0; i < 10; i++) v[i] = lerp(v[i], X.v[i], X.w); xm = (X.v[10] || 0) * X.w; xr = (X.v[11] || 0) * X.w; }      // 動作自己指定每一節手指；最後兩個 = 中指、無名指另外往旁邊張開多少
    var W = N.jw[k], g = N.jh[s > 0 ? 1 : 0], rt = 24; if (W.w > 0.001 && g.sp !== undefined) { var ju = [1.30 * g.i, 1.55 * g.i, 1.30 * g.m, 1.60 * g.m, 1.34 * g.r, 1.65 * g.r, g.sp * 0.30 - 0.11, g.to * 0.95, g.tb * 0.55, g.tb * 1.10]; for (i = 0; i < 10; i++) v[i] = lerp(v[i], ju[i], W.w); rt = lerp(24, 90, W.w); } if (s > 0 && N.th) rt = lerp(rt, 60, N.th.w);      // 丟球：手指要跟得上那一抖
    for (i = 0; i < 10; i++) q[i] = N.first ? v[i] : q[i] + (v[i] - q[i]) * (1 - Math.exp(-rt * N.step));
    var put = function (n, qa) { var b = B[n + k]; b.quaternion.copy(qa); if (s < 0) mirQ(b.quaternion); }, cur = function (a, x) { return QA.setFromAxisAngle(x, -a); };
    put('i0', cur(q[0], FAX[0]).premultiply(QB.setFromAxisAngle(vN, q[6]))); put('i1', cur(q[1], FAX[0])); put('m0', cur(q[2], FAX[1]).premultiply(QB.setFromAxisAngle(vN, q[6] * 0.05 + xm))); put('m1', cur(q[3], FAX[1])); put('r0', cur(q[4], FAX[2]).premultiply(QB.setFromAxisAngle(vN, -q[6] * 0.9 + xr))); put('r1', cur(q[5], FAX[2]));
    put('t0', QA.setFromAxisAngle(vF, q[7]).multiply(QB.setFromAxisAngle(vN, -q[8]))); put('t1', QA.setFromAxisAngle(vN, -q[9]));
  }

  /* ---------- 腿（左腿鏡射成右腿來解） ---------- */
  var LEGP = (function () { var a = av(HIP), b = av(KN), c = av(AN), pole = new V3(0.30, 0, 1), d = c.clone().sub(a).normalize(), n = pole.clone(); n.addScaledVector(d, -n.dot(d)).normalize(); n = new V3().crossVectors(n, d).normalize(); return { l0: a.distanceTo(b), l1: b.distanceTo(c), r0: basis(n, a, b, new Q4()).invert(), r1: basis(n, b, c, new Q4()).invert() }; })();
  var PVV = av(PV), HIPV = av(HIP), LT = [0, 1].map(function () { return { p: new V3(), o: 0, t: 0, c: 0, roll: 0 }; }), DUTY = 0.62;
  /* 腳掌往下傾 t、前半折 c 時，踝要多高鞋底才不會插進地裡 */
  function soleUp(t, c) {
    var a = AN[1], s = Math.sin(t), k = Math.cos(t), s2 = Math.sin(t + c), k2 = Math.cos(t + c), dz = TOE[2] - AN[2];
    return Math.max(a * k - 0.115 * s, a * k + dz * s, -((TOE[1] - a) * k - dz * s - TOE[1] * k2 - 0.21 * s2)) - a;
  }
  function solveLeg(B, i, pp, pq, T) {
    var k = i ? 'R' : 'L', s = i ? 1 : -1, l0 = LEGP.l0, l1 = LEGP.l1, mx = l0 + l1 - 0.003, so = 0.03; CQ.copy(pq); CP.copy(pp); if (s < 0) { mirQ(CQ); mirV(CP); } W0.copy(T.p); if (s < 0) mirV(W0);
    J0.copy(HIPV).sub(PVV).applyQuaternion(CQ).add(CP); DD.subVectors(W0, J0); var d = DD.length() || 1e-6, dc = Math.max(d, 0.20); if (d > mx - so) dc = mx - so * Math.exp(-(d - mx + so) / so);
    DD.multiplyScalar(1 / d); J2.copy(J0).addScaledVector(DD, dc); QF.setFromEuler(EU.set(T.t, T.o, T.roll, 'YXZ'));                 // 這裡已經鏡射成右腿了：T.o 往外為正，左右一樣
    // 膝蓋朝哪：在骨盆與腳尖之間，偏腳尖；髖關節往內轉不過去，膝蓋不會朝到另一條腿那邊
    var py = Math.atan2(2 * (CQ.x * CQ.z + CQ.w * CQ.y), 1 - 2 * (CQ.x * CQ.x + CQ.y * CQ.y)), kr = T.o - py; kr -= TAU * Math.round(kr / TAU); kr = py + SG.clamp(0.10 + 0.72 * kr, -0.02, 0.66);
    PO.set(Math.sin(kr) + 0.12 * Math.cos(kr), 0.10, Math.cos(kr) - 0.12 * Math.sin(kr)); if (T.air > 0) PO.lerp(AP.set(0.35, 0.1, 1).applyQuaternion(CQ), T.air);
    NV.crossVectors(PO, DD).normalize(); HV.crossVectors(DD, NV).normalize(); var a = (l0 * l0 - l1 * l1 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l0 * l0 - a * a)); J1.copy(J0).addScaledVector(DD, a).addScaledVector(HV, h);
    basis(NV, J0, J1, QU).multiply(LEGP.r0); basis(NV, J1, J2, QL).multiply(LEGP.r1);
    var put = function (bn, q) { bn.quaternion.copy(q); if (s < 0) mirQ(bn.quaternion); };
    put(B['hip' + k], QA.copy(CQ).invert().multiply(QU)); put(B['kn' + k], QA.copy(QU).invert().multiply(QL)); if (T.air > 0) QF.slerp(QB.copy(CQ).multiply(QC.setFromEuler(EU.set(T.t, T.oa * 0.6, 0, 'YXZ'))), T.air);
    put(B['ft' + k], QA.copy(QL).invert().multiply(QF)); B['to' + k].rotation.x = T.c;
  }
  var QF = new Q4();
  /* 走路時一隻腳（u = 這隻腳的相位 0..1，0 = 腳跟落地）→ 前後 -0.5..0.5、離地、傾斜、折彎。胖子的鴨子步：腳外八、抬得低、整隻「啪」一聲踩平 */
  function step(u, go, T) {
    u -= Math.floor(u); var up = 1 - Math.pow(1 - go, 3), f, sw = -1;
    if (u < DUTY) f = 0.5 - u / DUTY; else { var b = (u - DUTY) / (1 - DUTY), v = -(1 - DUTY) / DUTY; sw = b; f = -0.5 + b * b * (3 - 2 * b) + v * (b * (1 - b) * (1 - b) - b * b * (1 - b)); }
    var peel = sm(DUTY - 0.20, DUTY + 0.05, u) * (1 - sm(DUTY + 0.08, DUTY + 0.24, u)), heel = u < DUTY ? 1 - sm(0, 0.10, u) : sm(DUTY + 0.18, 0.98, u), lift = sw >= 0 ? Math.pow(Math.sin(PI * Math.pow(sw, 0.85)), 1.4) : 0;
    T.f = f; T.sw = sw; T.y = 0.085 * lift * up; T.t = (0.48 * peel - 0.36 * heel) * up; T.c = -0.48 * peel * (sw < 0 ? 1 : 1 - sm(0, 0.35, sw)) * up; T.lift = lift * up;
    return T;
  }

  /* ==================================================================== 雜耍：五顆球照節拍走（siteswap）。每一拍輪一隻手拋，數字 = 這顆球幾拍之後再被拋：5 = 基本的瀑布、單數換手、雙數回到同一隻手、數字越大丟越高、0 = 空拍
   * 球一離手，路線就固定了：自己走拋物線，不跟著身體轉、不跟著身體晃；是手去追球，不是球來找手 */
  var GR = 6.2, TAU5 = 0.32, DW = 0.42, SIDEZ = 0.32;
  /* 丟球的手臂：從肩膀往外一節一節傳。手肘垂在身側幾乎不動，前臂往上送，手腕慢半拍甩上去，手指最後放開；掌心一直朝上，前臂不扭轉。
   * 每個關節是一條「時間 → 角度」的曲線，四個點（角度用度、速度用弧度／秒）：
   *   c 接到球的那一刻 [角度, 速度]、b 最低點 [接到之後幾秒, 角度]、r 放開的那一刻 [角度, 速度]、t 餘勢的頂點 [放開之後幾秒, 角度]、h 空手等球時的角度；lead = 比別人早幾秒動（越靠近身體的越早）
   *   d 丟得比較高（A = 1）時：低點再低幾度、放開時快幾成、餘勢再高幾度；A 是負的 = 丟得比較低，動作就小 */
  var DEG = Math.PI / 180, EMP = 2 * TAU5 - DW, JABD = 31 * DEG, JC = {
    up: { c: [4, -0.5], b: [0.15, 0], r: [10, 0.9], t: [0.05, 11.5], h: 4, lead: 0.07, d: [-7, 0.8, 12] },          // 上臂往前帶
    fo: { c: [9, -2.6], b: [0.16, -15], r: [31, 5.6], t: [0.055, 41], h: 11, lead: 0, d: [-9, 0.45, 15] },           // 前臂抬起
    wr: { c: [-6, -1.5], b: [0.24, -30], r: [0, 7.5], t: [0.05, 22], h: -6, lead: 0, d: [-4, 0.2, 6] },            // 手腕（相對前臂）：前臂往上衝的時候先被留在後面，最後才甩上去
    ya: { c: [-10, -0.2], b: [0.08, -10.5], r: [22, 0.7], t: [0.05, 23.5], h: -3, lead: 0, d: [0, 0, 0] } };           // 往內側舀：外側接、內側放（兩點差 20 公分，上去的球才不會撞到下來的球）
  var SWAY = 2.0;                                          // 走路時身體左右搖，前臂慢慢往反方向擺一點，手在空中才穩（2.0 ≈ 抵掉八成）
  function herm(p0, v0, p1, v1, D, x) { var u = c01(x / Math.max(D, 1e-4)), u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * D * v0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * D * v1; }
  function track(K, held, x, E, A, A2) {                   // x = 放開之後幾秒（握著的時候是負的）、E = 這次空手多久、A = 這一拋多用力、A2 = 下一拋；回傳弧度
    x += K.lead; if (held && x >= 0) held = false; else if (!held && x > E) { held = true; x = x - E - DW; A = A2; }
    var rv = K.r[1] * (1 + K.d[1] * A), low = K.b[1] + K.d[0] * A;
    if (held) { var a = DW + x; return a < K.b[0] ? herm(K.c[0] * DEG, K.c[1], low * DEG, 0, K.b[0], a) : herm(low * DEG, 0, K.r[0] * DEG, rv, DW - K.b[0], a - K.b[0]); }
    var tt = Math.min(K.t[0] * (1 + 0.4 * Math.max(0, A)), E * 0.3), rem = E - tt, d = E - x, top = K.t[1] + K.d[2] * A * (E > 0.5 ? 1 : 0.45), back = Math.min(0.30, rem * 0.5); if (x < tt) return herm(K.r[0] * DEG, rv, top * DEG, 0, tt, x);
    if (rem < 0.28) return herm(top * DEG, 0, K.c[0] * DEG, K.c[1], rem, x - tt);
    return x < tt + back ? herm(top * DEG, 0, K.h * DEG, 0, back, x - tt) : d > 0.14 ? K.h * DEG : herm(K.h * DEG, 0, K.c[0] * DEG, K.c[1], 0.14, 0.14 - d);
  }
  /* 一隻手臂在某一刻的樣子（右手；左手鏡射）：o.e 手肘、o.w 手腕、o.f 指尖方向、o.n 掌心方向、o.b 球心。肩膀用當下真正的位置，所以身體搖的時候整隻手臂跟著平移，不會扭 */
  var JO = [0, 1].map(function () { return { e: new V3(), w: new V3(), f: new V3(), n: new V3(), b: new V3(), sh: new V3() }; });
  function jarm(h, held, x, E, fd, A, A2) {
    var o = JO[h], s = h ? 1 : -1, up = track(JC.up, held, x, E, A, A2), fo = track(JC.fo, held, x, E, A, A2), wr = track(JC.wr, held, x, E, A, A2), ya = track(JC.ya, held, x, E, A, A2) + SG.clamp(s * SWAY * (o.sh.x - s * SV.x), -0.3, 0.3), hy = ya + 0.05, p = fo + wr;
    o.e.set(Math.sin(JABD) * s, -Math.cos(JABD) * Math.cos(up), Math.cos(JABD) * Math.sin(up)).multiplyScalar(L0).add(o.sh);
    o.w.set(-Math.sin(ya) * Math.cos(fo) * s, Math.sin(fo), Math.cos(ya) * Math.cos(fo)).multiplyScalar(L1).add(o.e);
    o.f.set(-Math.sin(hy) * Math.cos(p) * s, Math.sin(p), Math.cos(hy) * Math.cos(p)); o.n.set(Math.sin(hy) * Math.sin(p) * s, Math.cos(p), -Math.cos(hy) * Math.sin(p));
    o.b.copy(o.w).addScaledVector(o.f, fd).addScaledVector(o.n, RB + 0.012 + 0.014 * (fd - 0.093) / 0.065); return o;
  }
  var JTS = 0.82;                                          // 雜耍的快慢（1 = 原速）：這麼大的人，球要丟得沉一點，手腕、手指的動作才看得清楚
  /* 花式：平常一直是 5，隔幾拍插一段。每一段接在 5 後面、走完又回到 5，十位數 1 = 這顆先在肚子上頂一下。特技 = 連續五顆丟到最高，然後兩手空出來四拍 */
  var AMP = [0, 0, 0, -0.45, -0.2, 0, 0.35, 0.7, 0.8, 1], FUN = [[6, 4], [17, 4, 4], [6, 6, 3], [17, 5, 3], [6, 4, 5], [7, 4, 4]], BIG = [9, 9, 9, 9, 9, 0, 0, 0, 0], BUMP = 1.14, BUMPP = new V3(0, 1.334, 0.497);
  function ampOf(v) { return v > 10 ? 0 : AMP[v]; }
  function beat(J, k) { return J.z + k * TAU5; }
  function value(J, k) {                                   // 第 k 拍拋什麼（接到球的那一刻才決定，手才知道要用多少力）
    while (J.v.length <= k) {
      if (!J.q.length) {
        if (J.want) { J.want = false; J.sp = beat(J, J.v.length); J.n5 = 0; J.q = BIG.slice(); }
        else if (J.calm || ++J.n5 < J.gap) J.q = [5];
        else { J.n5 = 0; J.gap = 5 + Math.floor(5 * hsh(J.v.length + J.z)); J.fun = (J.fun + 1 + Math.floor(2 * hsh(J.v.length * 1.7 + J.z))) % FUN.length; J.q = FUN[J.fun].slice(); }
      }
      J.v.push(J.q.shift());
    }
    return J.v[k];
  }
  function peek(J, k) { var q = J.q[k - J.v.length]; return k < J.v.length ? J.v[k] : q === undefined ? 5 : q; }
  function gapAfter(J, k) { var e = 2; while (e < 20 && peek(J, k + e) === 0) e += 2; return e * TAU5 - DW; }                      // 第 k 拍拋出去之後，這隻手空多久
  var JQ = new Q4(), JQI = new Q4(), JSH = new V3(), JE = new V3();                                                                // JQ = 身體座標 → 球的座標（跟著身體走，但是不跟著轉）
  function catchAt(J, h, out) { var o = JO[h]; JSH.copy(o.sh); o.sh.copy(J.sm[h]); out.copy(jarm(h, true, -DW, EMP, 0.093, 0, 0).b).add(J.off[h]); o.sh.copy(JSH); return out; }       // 這隻手平常接球的地方（身體座標）
  function jugInit(J, t) {
    J.b = []; J.h = [0, 1].map(function () { return { t: t - 0.2, A: 0, k: 0, e: new V3() }; }); J.on = true; J.off = J.off || [new V3(), new V3()]; J.hs = J.hs || [{}, {}]; J.sm = [JO[0].sh.clone(), JO[1].sh.clone()];
    J.cool = 0; J.panic = 0; J.z = t + 0.10; J.v = []; J.q = []; J.n5 = 0; J.gap = 6; J.fun = Math.floor(hsh(t) * FUN.length); J.sp = undefined; J.yaw = undefined; J.dip = J.rise = 0; J.star = null;
    for (var k = 0; k < 5; k++) { var h = k & 1, b = J.b[k] = { k: k, n: 5, hand: h, to: h, held: false, tc: 0, t0: beat(J, k - 5), T: 5 * TAU5 - DW, p0: new V3(), p1: new V3(), pv: new V3(), via: 0, sd: new V3(0, 0, h ? SIDEZ : -SIDEZ).applyQuaternion(JQ), dl: new V3(), u0: 0, p: new V3(), sp: new V3(hsh(k) * 4 - 2, 3 + hsh(k + 9) * 3, 0), rot: 0 };
      b.p0.copy(jarm(1 - h, true, 0, EMP, 0.158, 0, 0).b).applyQuaternion(JQ); catchAt(J, h, b.p1).applyQuaternion(JQ); }
  }
  function airPos(b, t, out) {                              // 拋物線；頂肚子的那顆是兩段；dl = 被打中時的偏移，落地前慢慢加上去
    var a = t - b.t0, u = a / b.T, p = b.p0, q = b.p1, T = b.T, x = u; if (b.via) { if (a < BUMP) { q = b.pv; T = BUMP; } else { p = b.pv; a -= BUMP; T -= BUMP; } x = a / T; }
    out.lerpVectors(p, q, x); out.y += 0.5 * GR * a * (T - a); if (!b.via) out.addScaledVector(b.sd, u * (1 - u)); return out.addScaledVector(b.dl, u > b.u0 ? sm(b.u0, 1, u) : 0);
  }
  var HP3 = [new V3(), new V3()], HV3 = [new V3(), new V3()], HFR = [0, 0], HS3 = [0, 1].map(function () { return { held: false, a: 0, r: 0, c: 9, d: 9 }; });      // HS3：握著 → a 接到之後幾秒、r 還有幾秒要放；空手 → c 放掉之後幾秒、d 還有幾秒要接
  /* gq = 身體現在的朝向（inst.group.quaternion）、still = 整個人正在轉圈（肩膀的位置先不要學）；回傳兩手的位置 HP3、追球的偏移 HV3、空檔 HFR */
  function juggle(J, t, dt, gq, still) {
    var i, h, b, n, guard, v, A, yaw = Math.atan2(2 * (gq.x * gq.z + gq.w * gq.y), 1 - 2 * (gq.x * gq.x + gq.y * gq.y)), dy = J.yaw === undefined ? 0 : wrapA(yaw - J.yaw);
    if (Math.abs(dy) > 0.35) { QT.setFromAxisAngle(YAX, dy); for (i = 0; i < 5; i++) { b = J.b[i]; [b.p0, b.p1, b.pv, b.sd, b.dl].forEach(function (p) { p.applyQuaternion(QT); }); } dy = 0; J.w = 0; }      // 一格就換了方向 = 被搬到別的地方：整組跟著搬
    J.yaw = yaw; if (dt > 0) J.w = (J.w || 0) + (dy / dt - (J.w || 0)) * (1 - Math.exp(-6 * dt)); var lead = SG.clamp(J.w || 0, -1.2, 1.2);
    JQ.copy(gq); JQI.copy(gq).invert(); J.cool = Math.max(0, J.cool - dt); J.panic *= Math.exp(-2.2 * dt);
    if (!still) for (h = 0; h < 2; h++) J.sm[h].lerp(JO[h].sh, 1 - Math.exp(-2 * dt));
    for (i = 0; i < 5; i++) { b = J.b[i]; guard = 0;
      while (guard++ < 4) {
        if (!b.held && t >= b.t0 + b.T) {                    // 接到：記下手追出去多遠，等一下帶回來
          b.held = true; b.tc = b.t0 + b.T; b.hand = b.to; b.n = value(J, b.k); n = J.h[b.hand]; J.caught = (J.caught || 0) + 1;
          n.e.copy(b.p1).add(b.dl).applyQuaternion(JQI).sub(jarm(b.hand, true, -DW, EMP, 0.093, 0, 0).b).sub(J.off[b.hand]);
        } else if (b.held && t >= beat(J, b.k)) {             // 拋出去：落點現在就決定
          v = b.n; A = ampOf(v); n = J.h[b.hand]; b.held = false; b.t0 = beat(J, b.k); b.via = v > 10 ? 1 : 0; v %= 10; b.T = v * TAU5 - DW; b.to = v & 1 ? 1 - b.hand : b.hand; b.A = v === 7 ? 0.7 : A; b.u0 = 0; b.dl.set(0, 0, 0); n.t = b.t0; n.A = A; n.k = b.k; b.hop = false;
          b.p0.copy(jarm(b.hand, true, 0, gapAfter(J, b.k), 0.158, A, 0).b).add(J.off[b.hand]).applyQuaternion(JQ); catchAt(J, b.to, b.p1); b.p1.x += 0.030 * (hsh(b.t0) - 0.5); b.p1.z += 0.030 * (hsh(b.t0 + 7) - 0.5);
          b.p1.applyQuaternion(JQ).applyAxisAngle(YAX, lead * b.T * 0.8); b.pv.copy(BUMPP).applyQuaternion(JQ).applyAxisAngle(YAX, lead * BUMP * 0.8); b.sd.set(0, 0, b.to !== b.hand ? (b.hand ? -SIDEZ : SIDEZ) : 0).applyQuaternion(JQ);
          b.k += v; b.sp.set(hsh(b.t0) * 5 - 2.5, 4 + 4 * hsh(b.t0 + 3), 0); J.thrown = (J.thrown || 0) + 1;
        } else break;
      }
      if (!b.held && dt > 0) { JE.copy(b.p1).applyQuaternion(JQI).sub(catchAt(J, b.to, AV)); v = JE.length(); if (v > 0.18) b.p1.addScaledVector(JE.applyQuaternion(JQ), (0.18 / v - 1) * (1 - Math.exp(-4 * dt))); }      // 差太遠、手真的搆不到（走路突然轉向）才慢慢修
    }
    J.dip = J.rise = 0; J.star = null;
    for (h = 0; h < 2; h++) {
      var nt = 1e9, held = null, next = null, a = J.h[h], Z = HS3[h], ch = HV3[h].set(0, 0, 0), E, A2 = 0, lift = function (x) { return sm(-0.09, 0.03, x) * (1 - sm(0.08, 0.34, x)); };
      for (i = 0; i < 5; i++) { b = J.b[i]; if (b.held && b.hand === h && beat(J, b.k) < nt) { nt = beat(J, b.k); held = b; } }
      if (!held) for (i = 0; i < 5; i++) { b = J.b[i]; if (!b.held && b.to === h && b.t0 + b.T < nt) { nt = b.t0 + b.T; next = b; } }
      Z.held = !!held; A = a.A; if (held) { A = ampOf(held.n); E = gapAfter(J, held.k); Z.a = t - held.tc; Z.r = nt - t; Z.c = Z.d = 9; } else { Z.c = t - a.t; Z.d = nt - t; Z.a = 9; Z.r = 9; E = Z.c + Z.d; A2 = next ? ampOf(peek(J, next.k)) : 0; }
      Z.free = !held && E >= 0.6; HFR[h] = !Z.free ? 0 : sm(0.06, 0.32, Z.c) * sm(0.02, 0.30, Z.d);
      if (held) { ch.copy(a.e).multiplyScalar(1 - sm(0, 0.22, Z.a)); if (A > 0) { J.dip += A * env(-0.36, -0.17, -0.13, 0.0, -Z.r); J.rise += A * lift(-Z.r); } }
      else if (next) ch.copy(next.p1).add(next.dl).applyQuaternion(JQI).sub(jarm(h, true, -DW, EMP, 0.093, 0, 0).b).sub(J.off[h]).multiplyScalar(1 - sm(0, Math.min(0.28, E), Z.d));      // 手追到球會落下來的地方，接到再帶回來
      if (a.A > 0) J.rise += a.A * lift(t - a.t);
      jugHand(Z, J.hs[h]); jarm(h, !!held, held ? -Z.r : Z.c, E, J.hs[h].fd, A, A2); HP3[h].copy(JO[h].b).add(ch); if (held) held.p.copy(HP3[h]);
    }
    for (i = 0; i < 5; i++) { b = J.b[i]; if (b.held) continue; airPos(b, t, b.p).applyQuaternion(JQI); b.rot += dt; v = (t - b.t0) / b.T; if (b.via && !b.hop && t - b.t0 > BUMP) { b.hop = true; J.bump = 1; } if (b.A > 0.3 && v < 0.85 && (!J.star || b.p.y > J.star.y)) J.star = b.p; }
  }
  /* 丟球時的一隻手：張開等球 → 球落進掌心、手順勢往下沉、手指包住 → 手腕往後翹著往內側舀 → 手腕往上一抖，小指、中指、食指依序鬆開，球從指尖滾出去 → 手指還朝著球的方向伸直 → 放鬆、翻過去接下一顆
   *   pitch 指尖抬多高（弧度）、roll 掌心往內側斜多少、yaw 指尖往內側偏多少、fd 球離手腕多遠（掌心 → 指尖）、i m r 三組手指彎多少、sp 張開、to tb 拇指 */
  function jugHand(Z, o) {
    var k; if (Z.held) {
      var a = Z.a, r = Z.r;
      o.fd = lerp(0.093, 0.158, 1 - sm(0, 0.085, r));
      k = sm(-0.01, 0.075, a); o.r = lerp(0.10, 0.46, k) * sm(0.012, 0.105, r); o.m = lerp(0.08, 0.44, k) * sm(0.0, 0.078, r); o.i = lerp(0.04, 0.40, k) * sm(-0.012, 0.055, r); o.sp = lerp(0.95, 0.50, k); o.to = lerp(0.15, 0.62, k) * sm(0.0, 0.07, r); o.tb = lerp(-0.1, 0.42, k) * sm(0.0, 0.07, r);
    } else {
      var c = Z.c, d = Z.d, up = 1 - sm(0.05, 0.19, c), rl = sm(0.05, 0.20, c), pre = 1 - sm(0.02, 0.17, d);
      o.fd = lerp(0.158, 0.093, rl);
      k = rl * (1 - pre); o.r = -0.03 * up + 0.30 * k + 0.10 * pre * rl; o.m = -0.04 * up + 0.25 * k + 0.08 * pre * rl; o.i = -0.05 * up + 0.16 * k + 0.04 * pre * rl; o.sp = lerp(0.62, lerp(0.30, 0.95, pre), rl); o.to = lerp(0.0, 0.15, rl); o.tb = lerp(-0.25, -0.1, rl);
    }
    return o;
  }
  /* 被打中：還在空中的球全部偏掉，手得追過去救 */
  function fumble(J, t, k) {
    J.cool = 0.9; J.panic = 1;
    for (var i = 0; i < 5; i++) { var b = J.b[i], u = (t - b.t0) / b.T; if (b.held || u > 0.80 || b.via) continue; b.u0 = Math.max(0, u); var s = b.to ? 1 : -1, r = hsh(t * 7 + i); b.dl.set(s * (0.13 * r - 0.03) * k * 1.4, (0.16 * hsh(t + i * 3) - 0.02) * k, (0.06 * hsh(t * 3 + i) - 0.01) * k).applyQuaternion(JQ); }
  }

  /* ==================================================================== 彈簧 */
  function spring(a, i, to, w, z, dt) { var n = Math.max(1, Math.ceil(dt * w / 0.35)), h = dt / n, q; for (q = 0; q < n; q++) { a[i + 1] += (w * w * (to - a[i]) - 2 * z * w * a[i + 1]) * h; a[i] += a[i + 1] * h; } return a[i]; }
  /* 掛在 (p, q) 上的一團肉：f = 頻率、z = 阻尼、k = 對加速度的反應；回傳在 (p, q) 座標裡的偏移 */
  function jiggle(o, p, q, dt, first, f, z, k, mx, g) {
    if (!o.p) { o.p = new V3(); o.v = new V3(); o.x = [0, 0, 0, 0, 0, 0]; o.d = new V3(); o.a = new V3(); }
    if (first || dt <= 0) { if (first) { o.p.copy(p); o.v.set(0, 0, 0); o.x.fill(0); } }
    else {
      AV.copy(p).sub(o.p).multiplyScalar(1 / dt); o.p.copy(p); if (AV.lengthSq() > 900) AV.copy(o.v); AP.copy(AV).sub(o.v).multiplyScalar(1 / dt); o.v.copy(AV); o.a.lerp(AP, 1 - Math.exp(-30 * dt));
      AP.copy(o.a); AP.y += g || 0; AP.applyQuaternion(QI.copy(q).invert()); var w = f * TAU, a = [AP.x, AP.y, AP.z];
      for (var i = 0; i < 3; i++) { o.x[i * 2 + 1] += SG.clamp(-a[i] * k, -14, 14) * dt; spring(o.x, i * 2, 0, w, z, dt); if (Math.abs(o.x[i * 2]) > mx) { o.x[i * 2] = SG.clamp(o.x[i * 2], -mx, mx); o.x[i * 2 + 1] *= 0.5; } }
    }
    return o.d.set(o.x[0], o.x[2], o.x[4]);
  }

  /* ==================================================================== 動作 ====================================================================
   * 每個都照喜劇的節奏：預備（往反方向縮）→ 誇張的一下 → 停住讓人看懂 → 餘震。at = 關鍵的那一刻（秒） */
  var BELLY = { A: [0.300, 1.250, 0.385], Af: [-0.82, -0.18, 0.50], An: [-0.35, -0.75, -0.55], Ac: 0.22, As: 0.35, Ae: 0.25 };         // 兩手擱在肚子上
  var SIDES = { A: [0.470, 1.040, 0.380], Af: [-0.45, -0.20, 0.87], An: [-0.86, -0.07, -0.50], Ac: 0.18, As: 0.6, Ae: 0.35 };           // 捧著肚子兩側
  var HANG = { A: [0.590, 0.930, 0.090], Af: [-0.05, -0.95, 0.25], An: [-0.97, 0.05, -0.15], Ac: 0.32, As: 0.1, Ae: 0 };
  var PENG = { A: [0.640, 1.075, 0.020], Af: [0.72, -0.35, 0.45], An: [-0.35, -0.93, 0.05], Ac: 0.06, As: 0.7, Ae: 0.15 };              // 企鵝手：往兩側翹
  var WIDE = { A: [0.830, 1.560, 0.160], Af: [0.78, 0.55, 0.25], An: [-0.05, -0.25, 0.96], Ac: 0.02, As: 1.0, Ae: 0.2 };
  var VICT = { A: [0.500, 1.930, 0.080], Af: [0.30, 0.94, 0.12], An: [-0.20, 0.0, 1.0], Ac: 0.02, As: 1.0, Ae: 0.1 };
  var BACK = J({ A: [0.170, 1.030, -0.360], Af: [-0.90, -0.30, -0.15], An: [0.10, 0.15, -1.0], Ac: 0.35, Ae: 0.1 }, { L: [0.155, 1.075, -0.350], R: [0.185, 1.000, -0.430] });      // 背在後面：右手疊在左手外面，不可以交叉在同一個地方
  function J() { var r = {}, i, k; for (i = 0; i < arguments.length; i++) for (k in arguments[i]) r[k] = arguments[i][k]; return r; }
  function one(o, s) { var r = {}, k; for (k in o) r[k[0] === 'A' ? s + k.slice(1) : k] = o[k]; return r; }                             // 兩手的姿勢 → 只給一隻手
  function dg(D, N, s) { var h = dartHand(D, N), r = {}; r[(s || 'R') + 'f'] = h.f; r[(s || 'R') + 'n'] = h.n; return r; }
  var C = {};

  /* 站著：兩手擱在肚子上，重心左右換，手指在肚皮上打拍子，偶爾拍兩下 */
  C.idle = { dur: 6, loop: true, at: {}, base: BELLY, keys: [], fn: function (p, t, N) {
    var a = wob(N.t * 0.8), b = wob(N.t * 0.55 + 2); p.px = 0.030 * a; p.pr = 0.035 * a; p.sr = -0.030 * a; p.cr = -0.02 * a; p.hr = 0.05 * b; p.hw += 0.10 * b; p.pw = 0.04 * b; p.Lc += 0.10 * Math.max(0, Math.sin(N.t * 9)); p.Rc += 0.10 * Math.max(0, Math.sin(N.t * 9 + 1.6));
    var q = env(3.0, 3.12, 3.16, 3.24, t) + env(3.42, 3.52, 3.56, 3.66, t); p.Lz += 0.09 * q; p.Rz += 0.09 * q; p.Ly += 0.05 * q; p.Ry += 0.05 * q; p.rt = 0.25 * Math.max(0, Math.sin(N.t * 4.2)) * sm(0.2, 0.7, a) * 0; p.smi = 0.35 + 0.15 * b;
  }, hits: [3.22, 3.64] };

  /* 走：外八的鴨子步，大肚子左右甩；手上沒球時兩手像企鵝 */
  C.walk = { dur: 1.6, loop: true, at: {}, base: PENG, keys: [], jug: true, walk: true, fn: function (p, t, N) {
    var a = N.ph, k = N.go, s = Math.sin(a - 0.35), c2 = Math.cos(2 * a - 0.55);                                                          // s = +1：重心在右腳
    p.px = 0.078 * s * k; p.pr = -0.105 * Math.sin(a - 0.95) * k; p.sr = 0.060 * Math.sin(a - 1.2) * k; p.cr = 0.060 * Math.sin(a - 1.5) * k; p.hr = 0.045 * Math.sin(a - 2.0) * k;
    p.py = -0.030 - 0.022 * c2 * k; p.pw = 0.20 * Math.cos(a) * k; p.sw = -0.14 * Math.cos(a - 0.2) * k; p.cw = -0.14 * Math.cos(a - 0.35) * k; p.hw = 0.08 * Math.cos(a - 0.5) * k; p.pp = -0.015 + 0.025 * c2 * k; p.sp = -0.05; p.cp = 0.015 * Math.cos(2 * a - 1.4) * k; p.hp = 0.06 + 0.03 * Math.cos(2 * a - 2.0) * k;
    p.Ly += (0.05 * s + 0.02 * c2) * k; p.Ry += (-0.05 * s + 0.02 * c2) * k; p.Lz += 0.06 * Math.cos(a) * k; p.Rz -= 0.06 * Math.cos(a) * k; p.smi = 0.45; p.pk = 0; heave(p, N, 0); } };
  function heave(p, N, toe) {                              // 要丟高：先沉下去、肚子往前，再整個人往上送；toe = 踮腳尖
    var J = N.J, d, r; if (!J.on) return; d = Math.min(1, J.dip); r = Math.min(1, J.rise); p.py += -0.060 * d + 0.030 * r; p.sp += 0.07 * d - 0.05 * r; p.cp += 0.03 * d - 0.06 * r; p.lt += 0.34 * toe * r; p.rt += 0.34 * toe * r; p.jaw += 0.12 * r; p.bL += 0.5 * r; p.bR += 0.5 * r;
  }
  C.juggle = { dur: 1.6, loop: true, at: {}, base: BELLY, keys: [], jug: true, fn: function (p, t, N) {
    var a = (N.J.on ? N.tj - N.J.z : N.t * JTS) * TAU / (TAU5 * 2), b = wob(N.t * 0.7); p.px = 0.020 * Math.sin(a) + 0.02 * b; p.pr = 0.018 * Math.sin(a - 0.3); p.cr = -0.018 * Math.sin(a - 0.6); p.py = -0.030 - 0.012 * Math.cos(2 * a); p.sp = -0.05; p.smi = 0.5; heave(p, N, 1); } };
  /* 場上的特技：五顆依序丟得老高（0.45 起、每 0.32 秒一顆）→ 趁空檔踮腳轉一整圈 → 張手亮相、對你咧嘴一笑 → 抬頭一看，手忙腳亂地全部接回來（2.91 起）。時間是球的時間，由 J.sp（第一顆丟高的那一刻）對齊，見 drive */
  C.spin = { dur: 4.4, at: { up: 0.45, turn: 1.86, pose: 2.44 }, base: BELLY, jug: true, keys: [
    [0.30, 's', { hp: -0.10, smi: 0.1, pk: 0.4, b: 0.1 }], [1.10, 's', { hp: -0.40, sp: -0.06, cp: -0.05, smi: 0.4, pk: 0, b: 0.9, jaw: 0.3 }], [1.70, 'l', {}],
    [1.88, 's', J({ yaw: -0.38, py: -0.085, sp: 0.02, cw: -0.22, hp: -0.15 }, { A: [0.60, 1.20, 0.20], Af: [0.60, 0.05, 0.75], An: [-0.1, -0.95, 0.1] })],
    [2.06, 's', J({ py: 0.055, ft: 0.62, air: 1, A: [0.16, 1.36, 0.40], Af: [-0.80, 0.25, 0.35], An: [-0.3, -0.1, -0.95], Ac: 0.35 }, { rx: -0.10, rz: 0.02, ly: 0.20, lx: -0.12, lz: 0.10, jaw: 0.1, smi: 0.7 })],
    [2.46, 's', { yaw: 6.38, py: 0.045 }, 1.88], [2.70, 's', J(WIDE, { yaw: TAU, py: -0.050, ft: 0, air: 0, rx: 0, rz: 0, ly: 0, lx: 0.06, lz: 0, hp: 0.0, cp: -0.12, sp: -0.10, smi: 1, jaw: 0.75, b: 0.9, cw: 0, lk: 1.3 }), 2.30],
    [2.80, 'l', {}], [2.98, 's', J(BELLY, { hp: -0.40, jaw: 0.5, smi: -0.1, b: 1, lid: -0.8, py: -0.07, lk: 0.2 })], [3.70, 's', { hp: -0.15 }], [4.15, 's', { hp: 0.05, jaw: 0.1, smi: 0.5, b: 0, lid: 0.06, lx: 0, sp: -0.05, cp: -0.02, py: -0.03, lk: 1 }], [4.4, 's', {}]], fn: function (p, t, N) { heave(p, N, 1); }, hits: [2.50] };

  /* 五顆球依序砸在頭上：抬頭找球 → 咚咚咚咚 → 以為沒事了、睜開一隻眼往上看 → 咚 */
  C.bonk = { dur: 3.9, at: { b0: 0.70, b1: 1.04, b2: 1.36, b3: 1.66, b4: 2.75 }, base: J(BELLY, { A: [0.40, 1.24, 0.44], Af: [-0.25, 0.15, 0.95], An: [-0.15, 1, -0.1], Ac: 0.2 }), keys: [
    [0.30, 's', { hp: -0.62, jaw: 0.35, smi: -0.2, b: 1, lid: -0.7, gy: 0.8, py: -0.03 }], [0.66, 'l', { hp: -0.66 }], [0.76, 'o', { hp: 0.30, jaw: 0.0, smi: -0.7, lid: 1.0, b: -0.6, bi: 0.5, lw: 0.9, py: -0.09, Au: 1, gy: 0 }],
    [1.02, 's', { hp: 0.02, lid: 0.8 }], [1.10, 'o', { hp: 0.34, hr: 0.20, py: -0.10 }], [1.34, 's', { hp: 0.05 }], [1.42, 'o', { hp: 0.36, hr: -0.20, py: -0.11 }], [1.64, 's', { hp: 0.08 }], [1.72, 'o', { hp: 0.40, hr: 0.10, py: -0.12 }],
    [2.05, 's', { hp: 0.10, hr: 0.0, py: -0.04, Au: 0.2, uR: 1, uL: 0.9 }], [2.30, 'b', { uL: -0.6, bL: 1, gy: 0.9, hp: -0.18, hr: -0.14, smi: 0.1 }], [2.55, 's', { uR: -0.4, bR: 0.8, hp: -0.40, hr: 0, smi: 0.7, jaw: 0.2 }], [2.72, 'l', { hp: -0.42 }],
    [2.82, 'o', { hp: 0.48, lid: 1, smi: -0.8, jaw: 0.0, py: -0.14, Au: 1, gy: 0, b: -0.7 }], [3.10, 'e', { hp: 0.12, hr: 0.12, py: -0.03, Au: 0 }], [3.9, 's', J(one(HANG, 'L'), one(HANG, 'R'), { hp: 0.25, hr: 0.05, uL: 0.45, uR: 0.6, jaw: 0.25, smi: -0.1, b: 0.2, bi: 0.3 })]], fn: function (p, t, N) { var w = sm(2.95, 3.3, t); p.tz = 0; p.pr += 0.05 * Math.sin(t * 5.2) * w; p.px += 0.05 * Math.sin(t * 5.2 - 0.5) * w; p.hr += 0.10 * Math.sin(t * 5.2 - 1.3) * w; }, balls: 'bonk' };

  /* 慢慢轉頭：眼珠先瞄過去 → 頭跟過去 → 嘴角一點一點往上咧 → 眉毛挑兩下 */
  C.grin = { dur: 3.0, at: { grin: 1.55 }, base: J(HANG, { hp: 0.26, hr: 0.04, uL: 0.5, uR: 0.5, smi: -0.1, lk: 0, jaw: 0.1 }), keys: [
    [0.35, 's', { lid: 0.2, gx: 0 }], [0.55, 'b', { lk: 0.12, lid: -0.1, b: 0.2, jaw: 0 }], [1.35, 's', { lk: 1.0, hp: 0.10, hr: -0.10, smi: 0.2, lid: 0.12, py: -0.03 }], [1.60, 's', { smi: 0.75, lw: 0.6 }], [2.0, 's', { smi: 1.15, jaw: 0.24, upl: 0.8, ck: 0.8, lw: 0.75, hr: -0.17, b: -0.15, bi: -0.7, cp: 0.05, sp: 0.03 }],
    [2.14, 'b', { bL: 1.0, bR: 1.0 }], [2.26, 's', { bL: -0.1, bR: -0.1 }], [2.40, 'b', { bL: 1.0, bR: 1.0 }], [2.56, 's', { bL: 0.1, bR: 0.0 }], [2.3, 's', one(BELLY, 'L'), 1.6]] };

  /* 拉開腰間的袋子、往前伸到鏡頭上（袋口朝前） */
  /* 右手往下抓住袋口（at.grab）→ 提起來 → 左手過來抓住另一邊（at.left）→ 兩手把袋口拉開 → 往前遞。袋子跟著拳頭，見 dart_show.js 的 nestStep */
  C.openbag = { dur: 4.4, at: { grab: 0.62, left: 1.18, open: 1.45 }, base: J(HANG, { smi: 1, jaw: 0.15, upl: 0.5, lw: 0.6, bi: -0.5 }), keys: [
    [0.25, 's', { hw: 0.45, hp: 0.45, lk: 0.1, pr: -0.04, cw: 0.10, gx: 0.4 }], [0.50, 's', { R: [0.515, 0.800, 0.150], Rf: [-0.20, -0.97, 0.05], Rn: [-0.92, 0.18, -0.10], Rc: 0.22, Rs: 0.4, Rg: 1, cr: 0.13, pr: -0.10, sr: 0.05, py: -0.04 }], [0.62, 's', { Rc: 0.80, Rs: 0, Rt: 0.5, Ro: 0.6 }],
    [0.76, 's', { cr: 0.06, pr: -0.04, sr: 0, py: -0.015, R: [0.500, 0.900, 0.300], Rf: [-0.30, -0.70, 0.60] }], [0.90, 's', { hw: 0, hp: 0.15, lk: 1, b: 0.7, cr: 0, pr: 0 }, 0.70],
    [1.12, 's', { R: [0.190, 1.250, 0.650], Rf: [-0.45, 0.10, 0.88], Rn: [-0.88, -0.10, -0.42], Re: 0.35, L: [0.300, 1.200, 0.560], Lf: [-0.45, 0.10, 0.88], Ln: [-0.88, -0.10, -0.42], Lc: 0.15, Lg: 1, Le: 0.35, pp: 0.08, sp: 0.06, cp: 0.08, hp: 0.10 }, 0.76],
    [1.24, 's', { A: [0.150, 1.230, 0.670], Lc: 0.80, Lt: 0.5, Lo: 0.6, hp: -0.02, pz: -0.05 }], [1.54, 'b', { A: [0.285, 1.260, 0.720], pp: 0.03, Af: [-0.30, 0.42, 0.85], An: [-0.93, 0.05, -0.30], Ac: 0.80, jaw: 0.7, smi: 1.1, b: 1, lid: -0.3, hp: -0.12, cp: 0.12 }],
    [1.95, 's', { A: [0.292, 1.310, 0.775], pp: 0.02, sp: 0.10, cp: 0.24, hp: -0.20, pz: -0.10 }], [2.4, 'l', { A: [0.294, 1.320, 0.785], hp: -0.10, lk: 0.9 }], [2.85, 's', { hr: 0.14, bR: 0.9, jaw: 0.35, ck: 0.8 }], [3.3, 's', { hr: 0.05, bR: 0.2, jaw: 0.8, py: 0.01 }], [4.4, 'l', {}]] };

  /* 掏袋子：從頭到尾正身站著，袋子提在胸前。袋子是 darts.js 的那一個，跟著左手（dart_show.js 的 late）
   *   dig   左手提著、右手伸進去掏：眼睛看別的地方亂摸 → 掏出橡皮雞，愣住、往後丟 → 再掏 → 抽出飛鏢高高舉起 */
  var HOLD = { x: 0.225, y: 1.215, z: 0.635, f: [-0.30, -0.15, 0.95], n: [-0.88, -0.35, -0.35] };
  var HOLDL = { L: [HOLD.x, HOLD.y, HOLD.z], Lf: HOLD.f, Ln: HOLD.n, Lc: 0.62, Lt: 0.5, Lo: 0.6, Lg: 1, Le: 0.35 }, DOWN = { Rf: [-0.10, -0.98, 0.14], Rn: [-0.80, 0.05, -0.55] };
  C.dig = { dur: 4.7, at: { deep: 0.98, grab: 1.12, out: 1.36, squeak: 1.62, release: 2.34, in1: 2.80, grab2: 3.18, out2: 3.52 }, base: J(HOLDL, DOWN, { R: [0.060, 1.300, 0.640], Rc: 0.05, Rg: 1, Re: 0.85, pp: 0.04, sp: 0.04, cp: 0.08, hp: 0.20, lk: 0.1, smi: 0.8, b: 0.5 }), keys: [
    [0.16, 'b', { R: [0.045, 1.170, 0.655], cp: 0.11, cr: 0.07 }], [0.34, 's', { hw: 0.42, hp: -0.12, hr: 0.16, gx: 0.5, gy: 0.5, ton: 0.9, jaw: 0.2, smi: 0.2, b: 0.7 }], [0.78, 's', { hw: 0.30, hr: 0.22, uL: 0.4 }],
    [0.98, 'i', { R: [0.040, 1.090, 0.665], cp: 0.15, cr: 0.11, uL: 0.85, uR: 0.7, hw: 0.36, py: -0.04 }], [1.12, 'o', { Rc: 0.55, uL: -0.7, uR: -0.7, b: 1, ton: 0, jaw: 0.5, hw: 0.08, hp: 0.06, hr: 0, gx: 0, gy: 0, smi: 0.8, py: -0.01 }],
    [1.36, 'b', { R: [0.275, 1.500, 0.470], Rf: [-0.50, 0.55, 0.65], Rn: [-0.80, 0.10, -0.55], Rc: 0.5, Re: 0.3, Rg: 0, cp: 0.02, cr: 0, sp: 0, hw: 0.12, hp: 0.04, smi: 1, jaw: 0.35 }],
    [1.56, 's', { smi: -0.35, jaw: 0, lid: 0.35, b: -0.1, gx: 0.25 }], [1.62, 'o', { Rc: 0.75, lid: -0.5, b: 1 }], [1.80, 's', { Rc: 0.5, lid: 0.4, b: -0.1 }], [1.98, 's', { hw: 0, hp: 0.0, lk: 1, gx: 0 }], [2.06, 'b', { bR: 0.9 }],
    [2.18, 's', { R: [0.260, 1.330, 0.430], cp: 0.06, cw: -0.12, py: -0.03 }], [2.34, 'i', { R: [0.375, 1.700, 0.060], Rf: [0.05, 0.62, -0.78], Rn: [-0.20, 0.78, 0.60], cw: 0.12, cp: -0.06, Rc: 0.05, py: -0.01, Re: 0.7, lk: 0.6 }],
    [2.46, 'o', { R: [0.385, 1.640, -0.100], Rf: [0.05, 0.10, -1.0], Rn: [-0.10, 1, 0.1], Rs: 0.9, smi: 0.3, bR: 0.3 }], [2.66, 's', J(DOWN, { R: [0.110, 1.440, 0.600], Rs: 0.4, Rg: 1, Re: 0.85, cw: 0, cp: 0.08, hp: 0.20, lk: 0.1, smi: 0.9, lid: 0 })],
    [2.80, 'b', { R: [0.045, 1.160, 0.655], cp: 0.12, cr: 0.08, hp: 0.10, hw: -0.24, hr: -0.14, gx: -0.5, uL: 0.6, ton: 0.6 }], [3.06, 'i', { R: [0.040, 1.090, 0.665], cp: 0.15, py: -0.05 }], [3.18, 'o', { Rc: 0.55, ton: 0, uL: -0.5, uR: -0.5, gx: 0, hw: 0, hr: 0, smi: 1.1, jaw: 0.35, b: 1, py: -0.07 }],
    [3.52, 'i', { R: [0.330, 1.990, 0.200], Rg: 0, Rf: [-0.15, 0.96, 0.22], Rn: [-0.72, 0.05, 0.70], Re: 0.2, pp: -0.02, sp: -0.10, cp: -0.12, cr: 0, hp: -0.42, hw: 0.18, py: 0.050, ft: 0.52, jaw: 0.95, smi: 1, lid: -0.5, lk: 0.3, L: [0.22, 1.16, 0.56] }],
    [3.70, 'e', { py: 0.0, ft: 0, R: [0.340, 1.950, 0.180] }], [4.00, 's', { L: [0.42, 1.06, 0.40], pr: 0.05, cr: 0.06, hp: -0.38 }], [4.40, 's', { hp: -0.05, lk: 1, jaw: 0.55, R: [0.360, 1.890, 0.220] }], [4.7, 's', { py: -0.02 }]],
    fn: function (p, t, N) { var q = env(0.14, 0.24, 0.92, 1.0, t) + env(2.78, 2.86, 3.02, 3.10, t), a = N.t; p.Rx += 0.026 * Math.sin(a * 17) * q; p.Ry += 0.045 * Math.sin(a * 23 + 1) * q; p.Rz += 0.022 * Math.sin(a * 13 + 2) * q; p.Rc += 0.35 * Math.max(0, Math.sin(a * 19)) * q; p.Ru = (p.Ru || 0) + 0.6 * Math.max(0, Math.sin(a * 23 + 1)) * q; p.cr += 0.022 * Math.sin(a * 17) * q; p.py += 0.008 * Math.sin(a * 23) * q; p.Rx += 0.006 * Math.sin(t * 60) * env(3.5, 3.54, 3.6, 3.9, t); } };

  /* 把飛鏢丟到桌上：抬手翹腕 → 甩下去 → 放手（at.rel），鏢自己飛過去釘住 → 手腕折下去再彈回來。右手由 throwArm 算，這裡的表只管身體、表情、手指；o = 從第幾秒開始抬手 */
  function thr(N, t, up) { var q = N.th0 || (N.th0 = {}); q.t = up ? Math.max(t, 0.22 + 0.35 * t) : t; q.w = up ? env(0.04, 0.30, 0.66, 0.92, t) : env(0, 0.18, 0.66, 0.92, t); N.th = q; }      // up = 手本來就舉著，不必先放下來再抬
  var DN = dartHand([-0.05, -1, 0.10], [-0.95, 0.0, -0.30]);
  function tossKeys(o, L) { return [
    [o + 0.30, 'o', J({ R: [0.370, 1.700, 0.280], Rf: DN.f, Rn: DN.n, Rg: 0, Re: 0.45, Rc: 0.4, cp: -0.08, sp: -0.05, cw: 0.15, cr: 0.03, hp: 0.10, b: 0.7, jaw: 0.3, py: 0.012, lk: 0.6 }, L ? { hw: 0.10 } : {})], [o + 0.38, 's', { cp: -0.11, cw: 0.18, jaw: 0.38 }],
    [o + 0.53, 's', J({ cp: 0.10, sp: 0.05, pp: 0.04, cw: -0.06, cr: 0.02, hp: 0.10, py: -0.035, pz: -0.03, b: -0.6, jaw: 0, smi: 0.3, lid: 0.7 }, L ? { L: [0.290, 1.225, 0.605] } : {}), o + 0.36], [o + 0.54, 's', { Rc: 0.0, Rs: 0.9, R: [0.420, 1.440, 0.440], Rf: [-0.1, 0.30, 0.95], Rn: [-0.6, -0.75, 0.2] }, o + 0.495],
    [o + 0.66, 'o', { cp: 0.15, py: -0.05, lid: 0.2 }], [o + 0.90, 'b', J({ R: [0.330, 1.500, 0.430], Rf: [-0.15, 0.62, 0.77], Rn: [-0.65, -0.45, 0.6], Rs: 0.7, smi: 1, cp: 0.04, sp: 0.02, pp: 0.05, cw: 0, cr: 0, b: 0.5, py: -0.02, pz: 0 }, L ? { L: [0.255, 1.205, 0.625], hw: 0 } : {})]]; }
  C.stick = { dur: 1.2, at: { rel: 0.50 }, base: J(one(BELLY, 'L'), { R: [0.330, 1.450, 0.420], Rf: DN.f, Rn: DN.n, Rc: 0.4, Re: 0.45, smi: 0.7, lk: 0.6 }), keys: tossKeys(0).concat([[1.2, 's', {}]]), fn: function (p, t, N) { thr(N, t); } };
  /* 從桌面拔一支飛鏢：眼睛先盯上、手張開伸過去 → 捏住 → 卡住、使勁 → 啵一聲拔起來 → 舉到眼前，得意地看你一眼。袋子、桌上的鏢由表演指定（d.reach） */
  C.take = { dur: 1.7, at: { grab: 0.52, out: 0.74, show: 1.08 }, base: J(one(BELLY, 'L'), { R: [0.330, 1.450, 0.420], Rf: [-0.10, 0.10, 0.98], Rn: [-0.75, -0.65, 0.1], Rc: 0.1, Rs: 0.7, smi: 0.7, lk: 0.8 }), keys: [
    [0.20, 's', { R: [0.400, 1.620, 0.440], Rf: DN.f, Rn: DN.n, b: 0.8, hp: 0.10, smi: 1, lw: 0.4, Rc: 0.42, Ri: -0.26, Rs: 0.2 }], [0.50, 's', { R: [0.523, 1.418, 0.598], cp: 0.22, sp: 0.09, pp: 0.05, hp: 0.10, cw: 0.10, cr: 0.06, py: -0.05, pz: -0.05, Rc: 0.62, Ri: -0.30, Rs: 0 }], [0.56, 'l', { Rc: 0.66, Ri: -0.25 }],
    [0.72, 's', { py: -0.075, lid: 0.7, b: -0.5, smi: 0.1, upl: 0.6, Ru: 0.6 }], [0.90, 'O', { R: [0.400, 1.700, 0.420], cp: -0.06, sp: -0.02, pp: 0.02, cw: 0, cr: 0, py: 0.02, pz: 0, hp: 0.0, lid: -0.2, b: 1, upl: 0, smi: 1, jaw: 0.35, Ru: 0 }],
    [1.12, 's', J({ R: [0.370, 1.740, 0.360], cp: 0.02, py: -0.02, jaw: 0.1, smi: 1.1, bL: -0.2, bR: 0.9, lid: 0.1, lw: 0.6, hr: 0.10 }, { Rf: [-0.15, 0.96, 0.22], Rn: [-0.72, 0.05, 0.70], Rc: 0.55 })], [1.7, 's', {}]], fn: function (p, t, N) { N.rk = env(0.16, 0.44, 0.74, 0.90, t); p.Ry += 0.004 * Math.sin(t * 90) * env(0.56, 0.60, 0.72, 0.74, t); } };

  /* 提著袋子插飛鏢（袋子跟著左手，見 dart_show.js 的 late）。o = 從第幾秒開始舉高
   *   brag   一手提袋、一手高舉飛鏢，笑得發抖
   *   stickB 把手上這一支丟到桌上
   *   draw   右手伸進袋子摸 → 抽出一支 → 丟到桌上 */
  var BAGL = J(HOLDL, { L: [0.255, 1.205, 0.625] });
  C.brag = { dur: 3.0, loop: true, at: {}, base: J(BAGL, { L: [0.420, 1.060, 0.400], R: [0.360, 1.890, 0.220], Rf: [-0.15, 0.96, 0.22], Rn: [-0.72, 0.05, 0.70], Rc: 0.55, Re: 0.2, Rg: 0, pr: 0.05, cr: 0.06, pp: -0.02, sp: -0.10, cp: -0.10, hp: -0.05, lk: 0.6, jaw: 0.6, smi: 1.1, py: -0.02 }), keys: [], fn: function (p, t, N) {
    var a = N.t * TAU * 4.3, h = Math.pow(0.5 + 0.5 * Math.sin(a), 0.7); p.cp += 0.030 * h; p.py -= 0.010 * h; p.jaw += 0.25 - 0.22 * h; p.Ru = 0.45 * h; p.hp += 0.03 * h - 0.10; p.hr += 0.05 * wob(N.t * 1.6); p.lid = 0.45; p.ck = 1; if (h > 0.96 && N.hh < 0.96) N.shake = 0.8; N.hh = h; } };
  C.stickB = { dur: 1.2, at: { rel: 0.50 }, base: J(BAGL, { R: [0.370, 1.850, 0.170], Rf: [-0.15, 0.96, 0.22], Rn: [-0.72, 0.05, 0.70], Rc: 0.4, Re: 0.30, smi: 0.7, lk: 0.6 }), keys: tossKeys(0, 1).concat([[1.2, 's', { R: [0.300, 1.440, 0.560] }]]), fn: function (p, t, N) { thr(N, t, 1); } };
  C.draw = { dur: 1.72, at: { dip: 0.10, grab: 0.34, out: 0.50, rel: 1.02 }, base: J(BAGL, DOWN, { R: [0.110, 1.440, 0.600], Rc: 0.05, Rg: 1, Re: 0.85, pp: 0.04, sp: 0.04, cp: 0.08, hp: 0.25, lk: 0.1, smi: 0.9, b: 0.5 }), keys: [
    [0.12, 's', { R: [0.060, 1.330, 0.640], hw: -0.20, hp: 0.30 }], [0.26, 'b', { R: [0.040, 1.090, 0.665], cp: 0.14, cr: 0.08, uL: 0.6, uR: 0.5, gx: -0.3, ton: 0.5 }], [0.34, 'o', { Rc: 0.55, uL: 0, uR: 0, ton: 0, gx: 0, b: 1, jaw: 0.3 }],
    [0.54, 'O', { R: [0.200, 1.560, 0.520], cp: 0.02, cr: 0, hp: 0.05, hw: 0.10, jaw: 0.5, smi: 1.1 }]].concat(tossKeys(0.52, 1), [[1.72, 's', { R: [0.300, 1.440, 0.560] }]]), fn: function (p, t, N) { var q = env(0.12, 0.18, 0.30, 0.36, t), a = N.t; p.Rx += 0.020 * Math.sin(a * 23) * q; p.Ry += 0.030 * Math.sin(a * 29 + 1) * q; thr(N, t - 0.52); } };

  /* 袋子空了：左手把袋子提高、右手抓住袋底 → 左手放開，袋子軟軟地垂下來、袋口朝下 → 抖三下，什麼都沒有 → 右手往肩後一丟。袋子是軟的，跟著手甩，見 dart_show.js 的 softBag */
  C.empty = { dur: 2.20, at: { grab: 0.36, drop: 0.46, s0: 0.80, s1: 1.02, s2: 1.24, release: 1.76 }, base: J(one(BELLY, 'R'), BAGL, { smi: 0.1, jaw: 0.2, b: 0.6, lk: 0.1, hp: 0.10 }), keys: [
    [0.16, 's', { R: [0.300, 1.150, 0.500], Rf: [-0.35, -0.25, 0.90], Rn: [-0.70, 0.65, -0.1], Rc: 0.10, Rs: 0.5, Re: 0.2, hp: 0.28, hw: 0.10 }], [0.32, 's', { L: [0.130, 1.480, 0.500], Lf: [-0.40, 0.05, 0.91], Le: 0.5, R: [0.200, 1.150, 0.520], Rf: [-0.38, -0.02, 0.92], Rn: [-0.60, 0.80, 0.0] }], [0.40, 's', { Rc: 0.80, Rs: 0, Rt: 0.5, Ro: 0.6 }],
    [0.48, 's', { Lc: 0.05, Ls: 0.8, L: [0.170, 1.500, 0.480] }], [0.66, 's', { R: [0.310, 1.640, 0.440], Rf: [-0.30, 0.25, 0.92], Rn: [-0.80, -0.55, -0.10], Re: 0.5, hw: 0.26, hp: -0.02, bi: 0.4, lid: -0.3 }, 0.42], [0.86, 's', { L: [0.420, 1.160, 0.400], Lf: [-0.20, 0.00, 0.98], Ln: [-0.45, 0.88, 0.05], Lc: 0.10, Ls: 0.5, Lg: 0, Le: 0.1, hp: 0.10 }, 0.48],
    [1.18, 'l', { b: 1, jaw: 0.45 }], [1.42, 's', J({ L: [0.500, 1.180, 0.360], Lf: [0.30, 0.05, 0.93], Ln: [-0.10, 1, 0.05], Lu: 0.8, Ru: 0.4 }, { hw: 0, hr: 0.10, hp: 0, lk: 1, smi: -0.4, jaw: 0.2 })],
    [1.56, 's', { R: [0.350, 1.440, 0.440], cw: 0.10, Rf: [-0.15, 0.35, 0.92], Lu: 0.1, Ru: 0, hr: 0 }], [1.76, 'i', { R: [0.400, 1.740, 0.060], Rf: [0.05, 0.62, -0.78], Rn: [-0.20, 0.78, 0.60], cw: -0.12, cp: -0.06, Re: 0.7 }], [1.80, 'l', { Rc: 0.05 }], [1.92, 'o', { R: [0.410, 1.640, -0.100], Rf: [0.05, 0.10, -1.0], Rn: [-0.10, 1, 0.1], Rs: 0.9 }], [2.20, 's', { cw: 0, cp: 0 }]],
    fn: function (p, t, N) { var q = env(0.72, 0.80, 1.24, 1.36, t), a = Math.sin((t - 0.74) * TAU / 0.22); p.Ry += 0.050 * a * q; p.Rz += 0.012 * a * q; p.py -= 0.012 * a * q; p.cp += 0.02 * a * q; } };

  /* 全身亂摸：胸口、口袋、袖子、屁股後面、掀起肚子看底下……沒有 */
  C.search = { dur: 3.6, loop: true, at: {}, base: J(BELLY, { smi: -0.2, bi: 0.4, b: 0.3, lk: 0.2 }), keys: [
    [0.20, 'b', { L: [0.150, 1.300, 0.360], Lf: [-0.75, 0.35, 0.40], Ln: [-0.15, -0.25, -0.95], R: [0.500, 0.880, 0.250], Rf: [-0.35, -0.85, 0.30], Rn: [-0.90, 0.25, -0.35], hp: 0.35, hw: 0.30, cw: 0.10, gx: 0.3 }], [0.38, 's', { Lz: 0.42, Rx: 0.560 }], [0.50, 's', { Lz: 0.36, Rx: 0.500 }],
    [0.78, 'b', { R: [0.150, 1.300, 0.360], Rf: [-0.75, 0.35, 0.40], Rn: [-0.15, -0.25, -0.95], L: [0.500, 0.880, 0.250], Lf: [-0.35, -0.85, 0.30], Ln: [-0.90, 0.25, -0.35], hw: -0.30, cw: -0.10, gx: -0.3 }], [0.95, 's', { Rz: 0.42, Lx: 0.560 }], [1.08, 's', { Rz: 0.36, Lx: 0.500 }],
    [1.36, 'b', { A: [0.440, 0.930, -0.260], Af: [-0.55, -0.70, -0.45], An: [-0.50, 0.15, 0.85], hw: 0.55, hp: 0.10, cw: 0.35, pw: 0.18, lid: -0.4 }], [1.62, 's', { hw: 0.60 }], [1.86, 's', { hw: -0.55, cw: -0.35, pw: -0.18 }], [2.10, 's', { hw: -0.60 }],
    [2.42, 'b', { A: [0.520, 0.860, 0.260], Af: [-0.50, -0.05, 0.86], An: [-0.55, 0.83, -0.10], hw: 0, cw: 0, pw: 0, hp: 0.62, cp: 0.12, py: -0.05, Ac: 0.15 }], [2.62, 'b', { Ay: 0, bel: 0.5, A: [0.510, 0.930, 0.280], hp: 0.62, jaw: 0.3 }], [2.90, 'l', {}], [3.05, 'i', { A: [0.560, 0.880, 0.270], bel: 0, hp: 0.30 }],
    [3.32, 'b', J({ A: [0.560, 1.180, 0.310], Af: [0.55, 0.05, 0.83], An: [-0.1, 1, 0], Ac: 0.05, As: 0.9, Au: 1 }, { hp: 0.0, hr: 0.14, smi: -0.8, lid: 0, lk: 1, bi: 1, b: 0.8, cp: 0, py: -0.02, jaw: 0 })], [3.6, 's', { Au: 0.2, hr: 0, gx: 0 }]].map(function (k) { delete k[2].Ay; return k; }), hits: [3.05] };

  /* 摘下帽子 → 往上一提、輕輕一拋，帽子在空中翻個身，左手從外側接住帽頂，帽口斜斜朝著右手 → 探頭看一眼、右手懸在帽口上 → 順著帽口的方向伸進去掏 → 直直抽出來，手上一支金鏢 → 帽子拋回頭上
   *   HATG = 左手捏住帽簷的姿勢（頭的座標）；HATC = 帽口中心、帽口往帽頂的方向（身體座標）；TRAY = 左手托住帽頂；HATP2、HATQ2 = 這時帽子相對於左手的位置、方向
   *   這幾組數字連同 HGL（左手：捏帽簷、托帽頂）、HGR2（右手：手指併攏、拇指收進掌心）的每一節手指，都是用實際的網格解出來的：手指貼著帽子、不穿過去。帽口內徑只有 15 公分、深 13 公分，手張開會穿出去；要改就要重解 */
  var HATG = { x: 0.2618, y: 1.7679, z: 0.0513, f: [-0.8033, 0.5869, 0.1010], n: [-0.4669, -0.8716, -0.1494] };
  var HATC = { p: [0.0029, 1.4238, 0.5601], d: norm([-0.8498, -0.2711, 0.4521]) }, TRAY = { L: [0.2348, 1.3542, 0.5857], Lf: [-0.4792, 0.1323, 0.8676], Ln: [-0.8461, 0.1956, -0.4959] };
  var HATP2 = [0.09093, -0.23061, 0.02423], HATQ2 = [-0.18862, 0.69838, -0.37474, -0.57988], HLIFT = [0.030, 0.150, 0.080];
  var HGL = { brim: [0.367, 1.186, 0.548, 1.112, 0.238, 0.901, -0.247, 1.015, 0.294, -0.069], tray: [0.088, 0.578, 0.083, 0.645, 0.095, 0.453, -0.096, -0.171, 0.104, 0.429], open: [-0.05, 0.12, -0.05, 0.12, -0.05, 0.12, 0.05, -0.30, -0.10, -0.10] }, HGR2 = [0.450, 1.199, 0.369, 1.139, 0.465, 0.971, -0.250, 1.385, 0.565, 0.066], HGV = [[], []];
  function inHat(k) { return add(add(HATC.p, HATC.d, -k), [0.0184, -0.0305, 0.0164]); }             // 右手腕：離帽口多遠（沿著帽口的方向）；0.08 = 指尖快碰到帽底，0.26 = 整隻手在外面
  function onHat(x, y, z) { return { L: [HATG.x + x, HATG.y + y, HATG.z + z], Lf: HATG.f, Ln: HATG.n }; }        // 左手捏著帽簷，離戴好的位置多遠
  var HDIP = { Rf: HATC.d, Rn: [-0.4763, 0.7622, -0.4383] };
  C.hatdart = { dur: 3.86, at: { off: 0.50, dip: 1.42, grab: 1.82, out: 1.99, on: 3.04 }, base: J(BELLY, { smi: 0.3 }), keys: [
    [0.18, 'b', { b: 1, lid: -0.5, jaw: 0.4, R: [0.300, 1.560, 0.300], Rf: [-0.15, 0.98, 0.1], Rn: [-0.95, 0.1, -0.2], Rc: 0.55, Ri: -0.75, hp: -0.05 }], [0.44, 's', J(onHat(0, 0, 0), { Lh: 1, Lc: 0.35, Lt: 0.6, Lo: 0.5, Le: 0.83, hk: 0, jaw: 0.1, smi: 0.8 })], [0.50, 'x', { hk: 1 }],
    // 往上提、拋出去；左手順著帽簷往外滑開（手指不張開，張開會戳到帽身），繞一個弧到帽頂那一側接住
    [0.62, 's', onHat(HLIFT[0], HLIFT[1], HLIFT[2])], [0.82, 's', { Lx: 0.500 }], [1.10, 's', { Lx: TRAY.L[0] }, 0.90], [1.10, 's', { Ly: TRAY.L[1], Lz: TRAY.L[2] }, 0.70], [1.00, 's', { Lf: TRAY.Lf, Ln: TRAY.Ln, Lh: 0, Le: 0.15, hp: 0.36, hw: 0.02, lk: 0.1, Lc: 0.10, Ls: 0.5, Lt: 0.2, Lo: 0.25 }, 0.70], [1.10, 's', { hn: 1 }, 0.62],
    // 右手等帽子翻好才靠過去，沿著帽口的方向直直進去、直直出來
    [0.88, 's', J(HDIP, { R: [0.420, 1.500, 0.400], Rc: 0.12, Ri: 0, Rs: 0.35, Re: 0.20, Rg: 0 }), 0.50], [1.14, 's', { R: inHat(0.300) }], [1.22, 's', { R: inHat(0.285), hp: 0.44, b: 0.8, lid: 0.1, cp: 0.05 }],
    [1.42, 's', { R: inHat(0.095), ton: 0.7, lid: 0.4, cp: 0.10, cr: 0.05, hr: 0.06, hp: 0.30, hw: -0.12, b: 0.2 }], [1.54, 's', { R: inHat(0.128), hr: 0.13 }], [1.66, 's', { R: inHat(0.086), hr: 0.02 }], [1.76, 's', { R: inHat(0.100), ton: 0, lid: -0.3, b: 1, hw: 0, Rc: 0.62 }], [1.88, 's', { R: inHat(0.300) }],
    [2.04, 'O', J({ R: [0.370, 1.665, 0.370], Rc: 0.35, Re: 0.3, cp: -0.08, cr: 0, hr: 0, hp: -0.36, hw: 0.14, jaw: 0.9, smi: 1, lid: -0.8, b: 1, py: 0.02 }, dg([-0.15, 0.55, 0.85], [-0.85, 0.2, 0.1]))],
    // 身體一沉一挺把帽子拋回頭頂，左手從外側滑進來捏住帽簷，往下戴好再滑開
    [2.32, 's', { py: -0.05, cp: 0.02 }, 2.16], [2.46, 's', { hp: -0.30, py: 0.00, cp: -0.08 }], [2.62, 's', { Lx: 0.430 }, 2.42], [2.80, 's', { Ly: HATG.y + HLIFT[1] + 0.004, Lz: HATG.z + HLIFT[2], Lf: HATG.f, Ln: HATG.n, Lh: 1, Le: 0.83, Lc: 0.35, Lt: 0.6, Lo: 0.5, Ls: 0.1 }, 2.44], [2.86, 's', { Lx: HATG.x + HLIFT[0] }, 2.66], [2.86, 's', { hn: 0 }, 2.42],
    [3.02, 's', J(onHat(0, 0, 0), { hp: 0.05, hw: 0, py: -0.02 })], [3.04, 'x', { hk: 0 }], [3.20, 's', onHat(0.140, 0.032, 0.000), 3.04],
    [3.26, 'o', { hp: 0.16, jaw: 0.2, lid: 0.3, py: -0.05 }], [3.70, 'b', J(one(BELLY, 'L'), { Lh: 0, Lt: 0.2, Lo: 0.25, hp: 0.0, lk: 1, lid: 0.05, py: -0.02, R: [0.340, 1.620, 0.400] })], [3.86, 's', {}]],
    fn: function (p, t, N) {
      var q = env(1.38, 1.46, 1.68, 1.78, t), a = N.t, x = 0.008 * Math.sin(a * 21) * q, y = 0.008 * Math.sin(a * 27 + 1) * q, i, s = env(0.72, 1.00, 2.50, 2.70, t), o = env(0.76, 0.86, 0.98, 1.10, t) + env(2.38, 2.45, 2.52, 2.68, t), g = 0.10 * q * Math.sin(a * 19);
      p.Rx += x; p.Ry += y; p.Lx -= x; p.Ly += y;                                        // 掏的時候兩手跟帽子一起晃，手才不會撞穿帽子
      for (i = 0; i < 10; i++) { HGV[0][i] = lerp(lerp(HGL.brim[i], HGL.tray[i], s), HGL.open[i], o); HGV[1][i] = HGR2[i] + (i < 6 ? g : 0); }
      N.hx = { L: { v: HGV[0], w: env(0.26, 0.42, 3.22, 3.42, t) }, R: { v: HGV[1], w: env(0.88, 1.12, 1.80, 1.88, t) } }; } };

  /* 請你拿：單手平伸、手心向上，另一手按在胸口，身體微微一鞠 */
  C.present = { dur: 1.6, hold: true, at: { out: 0.62 }, base: J(BELLY, { smi: 0.6 }), keys: [
    [0.24, 's', { R: [0.240, 1.300, 0.330], Rf: [-0.60, 0.50, 0.50], Rn: [-0.60, 0.30, -0.70], cp: -0.04, py: 0.0, b: 0.6 }], [0.62, 'b', J(one({ A: [0.075, 1.330, 0.345], Af: [-0.80, 0.25, 0.10], An: [-0.10, -0.20, -0.95], Ac: 0.12, As: 0.2 }, 'L'), { R: [0.215, 1.215, 0.640], Rf: [-0.12, 0.05, 0.99], Rn: [-0.05, 0.99, 0.0], Rc: 0.12, Rs: 0.5, Re: 0, pp: 0.12, sp: 0.10, cp: 0.12, hp: -0.12, hr: 0.10, py: -0.06, pz: -0.05, smi: 1.05, jaw: 0.12, upl: 0.5, lw: 0.6, ck: 0.7, rz: 0.08 })], [1.6, 's', {}]], fn: function (p, t, N) { p.Ry += 0.008 * Math.sin(N.t * 2.4); p.hr += 0.03 * wob(N.t); } };

  C.snap = { dur: 1.3, at: { snap: 0.55 }, base: J(BELLY, { smi: 0.5 }), keys: [
    [0.34, 's', { R: [0.330, 1.560, 0.360], Rf: [-0.20, 0.93, 0.30], Rn: [-0.80, 0.05, 0.55], Rc: 0.50, Ri: -0.15, Ro: 1.0, Rt: 0.6, Re: 0.4, b: 0.6, hr: 0.08, cr: -0.02, smi: 0.8 }], [0.50, 'l', { Ry: 1.545 }], [0.58, 'O', { R: [0.390, 1.640, 0.320], Rc: 0.62, Ri: -0.62, Rt: 0.05, Ro: 0.35, Rf: [0.05, 0.98, 0.15], hr: -0.10, jaw: 0.2, lw: 0.6, uL: 0.95, smi: 1.1, py: 0.01 }], [0.86, 'l', {}], [1.0, 's', { uL: 0.06 }], [1.3, 's', { py: -0.02 }]] };

  /* 站在靶旁：兩手背在後面、踮著腳探頭，忍不住偷笑 */
  C.watch = { dur: 5, loop: true, at: {}, base: J(BACK, { smi: 0.5, b: 0.4, cp: 0.06, sp: 0.05, pp: 0.04, lk: 1.15 }), keys: [], fn: function (p, t, N) { var a = wob(N.t * 0.9), h = Math.max(0, Math.sin(N.t * 1.7)); p.pr = 0.05 * a; p.px = 0.045 * a; p.cr = 0.05 * a; p.hr = 0.10 * a + 0.05; p.lt = p.rt = 0.30 * h * h; p.py = -0.02 + 0.035 * h * h; p.smi = 0.45 + 0.35 * sm(0.2, 0.9, wob(N.t * 0.5)); p.gx = 0; } };

  C.shush = { dur: 1.7, hold: true, at: { shush: 0.55 }, base: J(BELLY, { smi: 0.2 }), keys: [
    [0.28, 's', { R: [0.260, 1.450, 0.330], Rf: [-0.35, 0.90, 0.20], Rn: [-0.90, -0.30, -0.10], Rc: 0.75, Ri: -0.88, Rt: 0.6, Ro: 0.8, b: 0.7, hw: -0.12, Re: 0.55 }], [0.40, 'l', { R: [0.150, 1.440, 0.330] }], [0.55, 'b', { R: [0.028, 1.392, 0.232], Rf: [-0.14, 0.985, -0.03], Rn: [-0.96, -0.20, -0.15], Rh: 1, Re: 0.30, pk: 1, smi: -0.1, lid: -0.35, b: 1, hp: 0.12, hw: 0, cp: 0.10, sp: 0.06, py: -0.07, Au: 0.8, jaw: 0.10 }], [1.0, 's', { hw: 0.10 }], [1.35, 's', { hw: -0.10, uL: 0.95 }], [1.5, 's', { uL: -0.3 }], [1.7, 's', { hw: 0 }]] };

  /* 不敢看：兩手啪一下把眼睛整個遮住、縮成一團發抖（0～1.3）→ 忍不住，左手往外挪開一點，一隻眼睛瞪大了偷看 → 又嚇得遮回去 */
  /* 遮眼：手從兩側伸過來，蓋住眼睛的是手指（不是掌心）；偷看時手不動，食指往上、其他手指往下張開，眼睛從縫裡露出來。每一節手指都是數值解出來的：[合起來, 張開]，順序同 N.hx */
  var COVER = { Ah: 1, Ac: 0.12, At: 0.3, Ao: 0.5, R: [0.236, 1.625, 0.193], Rf: [-0.904, 0.407, 0.127], Rn: [-0.781, -0.055, -0.623], Re: 0.83, L: [0.239, 1.661, 0.208], Lf: [-0.950, 0.307, 0.061], Ln: [-0.767, -0.289, -0.573], Le: 0.53 };
  var CVF = { R: [[0.177, 0.196, 0.175, 0.320, 0.065, 0.232, -0.289, 0.854, 0.468, 0.339, -0.009, 0.000], [0.141, 0.417, -0.035, 0.572, 0.193, 0.336, 0.002, 0.854, 0.468, 0.339, -0.233, -0.328]], L: [[0.256, 0.016, 0.281, 0.241, 0.202, 0.232, -0.289, 0.800, 0.134, 0.165, 0.024, 0.000], [0.032, 0.532, -0.023, 0.647, 0.127, 0.446, -0.007, 0.800, 0.134, 0.165, -0.281, -0.204]] }, CVV = { R: new Float32Array(12), L: new Float32Array(12) }, CVH = { R: { w: 1, v: CVV.R }, L: { w: 1, v: CVV.L } };
  C.cringe = { dur: 3.6, loop: true, at: { peek: 1.35 }, base: J(COVER, { Au: 1, py: -0.10, pp: 0.05, sp: 0.10, cp: 0.12, hp: 0.10, fx: -0.05, fo: -0.05, smi: -0.9, jaw: 0.30, upl: 0.6, b: 0.6, bi: 1, lk: 0.7, lid: 0.95 }), keys: [
    [0.0, 'l', {}], [1.12, 'l', {}], [1.22, 's', { hp: 0.07, smi: -0.5 }], [1.36, 'b', { uR: -0.7, bR: 1, hw: -0.05, hr: -0.03, jaw: 0.14 }, 1.18], [1.52, 'b', { uL: -0.7, bL: 1 }, 1.36], [1.62, 's', { hw: 0.03, hr: 0.02 }, 1.40], [2.02, 'l', { gx: -0.18 }, 1.80], [2.34, 'l', { gx: 0.18 }], [2.52, 's', { uL: 0.95, uR: 0.95, bL: 0.6, bR: 0.6, hw: -0.04, hr: 0, hp: 0.13, jaw: 0.35, smi: -0.9, gx: 0 }, 2.40], [3.6, 's', { hw: 0, hp: 0.10 }]],
    fn: function (p, t, N) {
      var q = 0.0045 * Math.sin(N.t * 43), s, i, k, b; p.px += q; p.hr += 2 * q; p.Lx += q * 0.4; p.Rx += q * 0.4;
      for (s = 0; s < 2; s++) { k = s ? 'R' : 'L'; var a = CVF[k], o = env(s ? 1.16 : 1.34, s ? 1.34 : 1.50, 2.40 + 0.03 * s, 2.50 + 0.03 * s, t), v = CVV[k]; for (i = 0; i < 12; i++) v[i] = lerp(a[0][i], a[1][i], o); b = 0.6 * o * (1 - o); v[0] -= b; v[2] -= b; v[4] -= b; }      // 先張開一隻手，另一隻再跟著；開合的途中手指抬起來一點，不擦到臉
      N.hx = CVH; if (t > 1.1 && t < 2.5) N.bt = Math.max(N.bt, 0.4); } };                    // 偷看的時候不眨眼

  /* 跳起來歡呼：蹲 → 跳（兩拳往上）→ 落地肚子彈 → 再揮兩拳 */
  C.cheer = { dur: 2.2, at: { jump: 0.34, land: 0.86 }, base: J(BELLY, { smi: 1 }), keys: [
    [0.26, 's', J({ A: [0.52, 0.96, 0.06], Af: [-0.1, -0.7, -0.6], An: [-0.9, 0, 0.1], Ac: 1.05 }, { py: -0.170, pp: 0.12, sp: 0.10, cp: 0.10, hp: 0.0, lid: 0.7, smi: 0.4, fx: 0.03 })], [0.40, 'i', { py: 0.05, ft: 0.75, pp: -0.05, sp: -0.10, cp: -0.12, hp: -0.25, lid: -0.4, smi: 1, jaw: 1, b: 1 }], [0.44, 's', J(VICT, { Ac: 1.05, As: 0 }), 0.24],
    [0.60, 'o', { py: 0.300, fy: 0.300, fx: 0.09, ft: 0.55 }], [0.86, 'i', { py: -0.02, fy: 0, ft: -0.05, fx: 0.04 }], [0.96, 'o', { py: -0.150, pp: 0.10, cp: 0.06, hp: 0.05, A: [0.56, 1.70, 0.12] }], [1.18, 'b', { py: 0.0, pp: 0, ft: 0, sp: -0.08, cp: -0.10, hp: -0.18, A: [0.48, 1.93, 0.08] }], [1.40, 's', { A: [0.52, 1.68, 0.16], pr: 0.07, cr: 0.06, py: -0.04 }], [1.58, 'b', { A: [0.48, 1.93, 0.08], py: 0.01, pr: 0.02 }], [1.78, 's', { A: [0.52, 1.68, 0.16], pr: -0.07, cr: -0.06, py: -0.04 }], [1.96, 'b', { A: [0.48, 1.93, 0.08], py: 0.01, pr: 0, cr: 0 }], [2.2, 's', { jaw: 0.7, fx: 0, py: -0.015 }]], hits: [0.88, 1.20] };

  C.despair = { dur: 2.6, hold: true, at: { grab: 0.40 }, base: J(BELLY, { smi: -0.4 }), keys: [
    [0.16, 's', { hp: -0.25, jaw: 0.6, lid: -0.8, b: 1, py: 0.0 }], [0.40, 'b', { A: [0.185, 1.655, 0.110], Af: [-0.40, 0.90, -0.15], An: [-0.93, -0.35, -0.20], Ah: 1, Ac: 0.35, As: 0.7, Ae: 0.7, jaw: 0.9, smi: -0.9, bi: 1, hp: -0.12, lid: -0.4 }], [0.70, 'l', {}],
    [1.35, 's', { py: -0.150, pp: 0.12, sp: 0.18, cp: 0.20, hp: 0.32, fx: -0.03, lid: 0.85, jaw: 0.45, smi: -1.2, b: 0.6, lw: 0.6 }], [2.6, 's', { py: -0.16 }]], fn: function (p, t, N) { var k = sm(1.0, 1.5, t); p.hw += 0.20 * Math.sin(N.t * 4.4) * k; p.py += 0.010 * Math.sin(N.t * 9) * k; p.Lu = p.Ru = 0.3 * Math.max(0, Math.sin(N.t * 9)) * k; } };

  /* 捧腹大笑：吸一口氣 → 往後仰 → 笑彎了腰，肚子一直抖 */
  C.laugh = { dur: 3.0, loop: true, at: { ha: 0.25 }, base: J(SIDES, { smi: 1.15, ck: 1, lw: 1, lid: 0.55, upl: 0.8, b: 0.5, lk: 0.5 }), keys: [
    [0.0, 'l', { hp: -0.10, cp: -0.06, sp: -0.05, jaw: 0.75 }], [0.85, 's', { hp: -0.38, cp: -0.14, sp: -0.12, jaw: 1, pz: 0.03 }], [1.5, 's', { hp: -0.30 }], [2.2, 's', { hp: 0.10, cp: 0.16, sp: 0.12, pp: 0.12, pz: -0.05, jaw: 0.85, py: -0.06, hr: 0.10 }], [3.0, 's', { hp: -0.10, cp: -0.06, sp: -0.05, pp: 0.03, jaw: 0.75, pz: 0, py: -0.015, hr: 0 }]], fn: function (p, t, N) {
    var a = N.t * TAU * 4.3, h = Math.pow(0.5 + 0.5 * Math.sin(a), 0.7); p.cp += 0.035 * h; p.py -= 0.010 * h; p.jaw -= 0.22 * h; p.Lu = p.Ru = 0.45 * h; p.hp += 0.03 * h; p.hr += 0.05 * wob(N.t * 1.6); p.pr = 0.04 * wob(N.t * 1.3); if (h > 0.96 && N.hh < 0.96) N.shake = 1.0; N.hh = h; } };

  /* 搞笑地瞄準：閉一隻眼、吐舌頭，屁股翹起來，左手比遠近 */
  C.aim = { dur: 3.2, loop: true, at: {}, base: J({ R: [0.205, 1.600, 0.330], Re: 0.75, Rc: 0.3, L: [0.300, 1.500, 0.530], Lf: [-0.10, 0.75, 0.65], Ln: [-0.45, -0.55, 0.65], Lc: 0.85, Lt: -0.5, Lo: -0.3, Le: 0.2, pp: 0.20, sp: 0.02, cp: 0.04, hp: -0.06, pz: -0.09, py: -0.06, hr: 0.12, uL: 1, lw: 0.5, bL: -0.5, bR: 0.7, ton: 1, jaw: 0.12, smi: 0.3, rz: 0.12, lz: -0.10, lt: 0.35, cw: 0.16, pw: -0.05 }, dg([-0.05, 0.05, 1], [-0.85, 0.0, 0.0])), keys: [], fn: function (p, t, N) {
    var a = Math.sin(N.t * TAU / 3.2), b = Math.sin(N.t * TAU / 1.6 + 0.6); p.Rx += 0.012 * a; p.Ry += 0.010 * b; p.Rz += 0.045 * Math.max(0, b); p.pr = 0.05 * a; p.px = 0.03 * a; p.py += 0.012 * b; p.hp += 0.02 * b; p.ton = 0.8 + 0.3 * a; } };
  /* 背對靶、往肩後一丟（這時的 +z 是背對靶的方向，由表演轉好）：吹個口哨 → 手往下帶 → 從肩膀上往後甩 → 僵住聽聲音 */
  C.throwback = { dur: 2.8, at: { wind: 0.95, release: 1.28 }, base: J(one(BELLY, 'L'), { R: [0.260, 1.330, 0.430], Re: 0.3, smi: 0.4, lk: 0.6 }, dg([-0.2, 0.75, 0.65], [-0.85, 0.0, -0.2])), keys: [
    [0.35, 's', { pk: 1, smi: -0.1, lid: 0.45, b: 0.6, hr: 0.10 }], [0.70, 's', { pk: 1, hr: -0.08 }], [0.98, 's', J({ R: [0.420, 0.990, 0.480], py: -0.09, cp: 0.14, sp: 0.10, hp: 0.05, cw: -0.10, pk: 0, smi: 0.4, uL: 0.05, uR: 0.05 }, dg([-0.1, -0.35, 0.93], [-0.9, 0.0, -0.2]))], [1.14, 'i', J({ R: [0.420, 1.520, 0.360], cp: -0.02 }, dg([-0.05, 0.98, 0.20], [-0.9, 0.1, -0.1]))],
    [1.28, 'l', J({ R: [0.370, 1.760, 0.030], cp: -0.16, sp: -0.12, hp: 0.12, py: 0.02, cw: 0.12, Re: 0.6 }, dg([-0.02, 0.45, -0.90], [-0.9, 0.2, 0.1]))], [1.42, 'o', { R: [0.380, 1.660, -0.120], Rf: [0.05, 0.05, -1], Rn: [-0.15, 0.98, 0.1], Rc: 0, Rs: 1, b: 1, lid: -0.5, smi: -0.1, pk: 0.4 }], [1.5, 's', { gx: 0.9 }], [1.95, 'l', {}], [2.15, 's', { hw: 0.55, hp: 0.05, gx: 0.6, bL: 0.2 }], [2.45, 's', { smi: 1, pk: 0, lw: 0.6 }], [2.8, 's', {}]] };
  /* 肚子彈球：把飛鏢往上一拋 → 吸氣縮肚 → 肚子一頂 */
  C.bellybounce = { dur: 2.4, at: { toss: 0.50, bump: 1.25 }, base: J(one(PENG, 'L'), { R: [0.240, 1.260, 0.500], Rf: [-0.15, 0.10, 0.98], Rn: [-0.1, 0.99, -0.1], Rc: 0.12, smi: 0.6 }), keys: [
    [0.34, 's', { Ry: 1.130, py: -0.05, hp: 0.10 }], [0.50, 'i', { Ry: 1.420, py: 0.01, hp: -0.15 }], [0.72, 'o', J({ A: [0.740, 1.360, -0.060], Af: [0.75, 0.35, -0.1], An: [-0.1, -0.2, 0.95], Ac: 0.05, As: 1 }, { hp: -0.42, jaw: 0.4, b: 1, lid: -0.3 })], [1.05, 's', { pz: -0.14, pp: 0.20, sp: 0.16, cp: 0.10, hp: -0.02, bel: -0.45, py: -0.09, jaw: 0, ck: 1, pk: 0.5, lid: -0.1, A: [0.660, 1.300, -0.200] }],
    [1.25, 'I', { pz: 0.17, pp: -0.22, sp: -0.14, cp: -0.10, bel: 0.55, py: 0.015, hp: 0.12, ft: 0.35, jaw: 0.5, pk: 0, smi: 0.8, lid: 0.6 }], [1.55, 'e', { bel: 0.05, pz: 0.05, ft: 0, py: -0.03 }], [1.85, 's', J(one(SIDES, 'L'), one(SIDES, 'R'), { pz: 0, pp: 0.03, sp: -0.02, cp: -0.03, hp: 0, smi: 1.1, jaw: 0.4, lid: 0.1, ck: 0.7, lk: 1.2 })], [2.4, 's', {}]], hits: [1.25] };
  /* 打噴嚏：啊——啊——（憋住）——哈啾！ */
  C.sneeze = { dur: 2.9, at: { ah0: 0.25, ah1: 0.75, burst: 1.62 }, base: J(one(BELLY, 'L'), { R: [0.290, 1.420, 0.400], Re: 0.3, lk: 0.3 }, dg([-0.1, 0.35, 0.93], [-0.85, 0.0, -0.1])), keys: [
    [0.14, 's', { upl: 0.8, lid: 0.55, b: 0.8, bi: 0.7 }], [0.40, 'b', { hp: -0.20, cp: -0.05, jaw: 0.35, py: 0.0 }], [0.55, 's', { hp: -0.10, jaw: 0.15 }], [0.90, 'b', { hp: -0.38, cp: -0.12, sp: -0.06, jaw: 0.65, py: 0.02, lid: 0.8, b: 1 }], [1.02, 's', { hp: -0.32, jaw: 0.4 }], [1.34, 's', { hp: -0.58, cp: -0.20, sp: -0.14, jaw: 1, py: 0.04, ft: 0.35, lid: 0.95, L: [0.40, 1.42, 0.30], Lf: [0.2, 0.9, 0.3], Ln: [-0.5, 0, 0.85], Lc: 0.05, Ls: 1, R: [0.390, 1.600, 0.200] }], [1.56, 'l', { hp: -0.62 }],
    [1.64, 'I', J({ hp: 0.42, cp: 0.40, sp: 0.30, pp: 0.32, pz: -0.20, py: -0.12, ft: 0, jaw: 0.35, pk: 1, lid: 1, b: -0.8, R: [0.300, 1.300, 0.620], Rc: 0, Rs: 1 }, { L: [0.60, 1.05, -0.10], Lf: [0.4, -0.3, -0.8] })], [1.95, 'e', { cp: 0.30, hp: 0.36 }], [2.25, 's', { cp: 0.02, sp: 0, pp: 0.03, pz: 0, py: -0.02, hp: 0.0, jaw: 0.1, pk: 0, smi: -0.3, lid: 0.35, b: 0.4, upl: 0, L: [0.62, 0.95, 0.12], Lf: [0, -1, 0.2], R: [0.300, 1.300, 0.420], Rf: [-0.2, 0.3, 0.9], Rn: [-0.6, -0.6, 0.3], Rs: 0.3, Rc: 0.3 }],
    [2.48, 'b', { R: [0.075, 1.470, 0.245], Rf: [-0.60, 0.80, 0.05], Rn: [-0.35, -0.2, -0.9], Rh: 1, Rc: 0.7, Ri: -0.5, uL: 0.8, uR: 0.8 }], [2.62, 's', { Rx: 0.02, hr: 0.12 }], [2.9, 's', { smi: 0.6, lid: 0.05, b: 0 }]], fn: function (p, t) { var q = env(1.2, 1.4, 1.55, 1.6, t); p.hp += 0.02 * Math.sin(t * 55) * q; p.cp += 0.01 * Math.sin(t * 47) * q; }, hits: [1.66] };
  /* 屁股撞牆（背後就是牆）：左右看看沒人注意 → 彎腰 → 頂！ → 若無其事 */
  C.butt = { dur: 2.4, at: { wind: 0.85, bump: 1.10 }, base: J(BACK, { smi: 0.3, pk: 0.3 }), keys: [
    [0.22, 's', { gx: -0.9, hw: -0.30, lk: 0 }], [0.45, 's', { gx: 0.9, hw: 0.30 }], [0.62, 's', { gx: 0, hw: 0, b: -0.3, smi: 0.8 }], [0.90, 's', J({ A: [0.52, 1.10, 0.36], Af: [-0.1, 0.1, 0.95], An: [-0.5, -0.85, 0], Ac: 0.7 }, { pz: 0.13, pp: 0.10, sp: 0.05, cp: 0.10, py: -0.06, bel: 0.1, lid: 0.3 })], [1.10, 'I', { pz: -0.24, pp: 0.62, sp: 0.10, cp: 0.05, hp: -0.42, py: -0.07, smi: 0.9, jaw: 0.3, lid: 0.95, b: 0.8, A: [0.60, 1.28, 0.30] }],
    [1.32, 'e', { pz: -0.10, pp: 0.40 }], [1.60, 's', { lid: 0, uL: -0.3, uR: -0.3, hw: 0.5, hp: -0.10, gx: 0.6, jaw: 0.1 }], [1.95, 's', J(BACK, { pz: 0, pp: 0.02, sp: -0.04, cp: -0.04, hp: -0.06, py: -0.01, hw: 0, gx: 0, pk: 1, smi: -0.1, lid: 0.35, b: 0.9 })], [2.4, 's', { hr: 0.08 }]], hits: [1.12] };
  /* 從耳朵後面變出一支飛鏢 → 遞出去 */
  C.give = { dur: 2.4, at: { out: 1.02, offer: 1.62 }, base: J(BELLY, { smi: 0.4 }), keys: [
    [0.28, 's', { R: [0.300, 1.470, 0.370], Rf: [-0.15, 0.95, 0.2], Rn: [-0.4, 0.05, 0.9], Rc: 0.02, Rs: 0.9, b: 0.5, hw: 0.08 }], [0.52, 's', { Rn: [-0.6, 0.1, -0.75] }], [0.80, 's', { R: [0.225, 1.640, 0.030], Rf: [-0.45, 0.60, -0.55], Rn: [-0.85, -0.3, 0.3], Rh: 1, Re: 0.8, Rc: 0.35, ton: 0.5, uR: 0.9, hr: -0.12, hw: -0.05 }], [0.94, 'l', { Rc: 0.55 }],
    [1.06, 'O', J({ R: [0.350, 1.690, 0.200], ton: 0, uR: -0.5, uL: -0.5, jaw: 0.6, smi: 1, b: 1, hr: 0.05, Rc: 0.35 }, dg([0.05, 0.95, 0.30], [-0.9, 0.05, 0.1]))], [1.32, 'l', { Rh: 0 }], [1.62, 'b', J({ R: [0.215, 1.290, 0.620], Rh: 0, Re: 0.1, cp: 0.12, sp: 0.08, pp: 0.08, pz: -0.03, hp: -0.10, lk: 1.1, lid: 0.05, jaw: 0.15, lw: 0.6, py: -0.05 }, dg([-0.80, 0.25, 0.35], [-0.35, -0.45, 0.85]))], [2.4, 's', {}]] };

  /* 舉杯：握把在掌心、杯口朝上（手指往內繞著握把，拇指在上） */
  var MUG = { Rf: [-0.86, 0.05, 0.50], Rn: [-0.50, 0.02, -0.86], Rc: 0.75 };
  C.toast = { dur: 1.9, at: { clink: 0.72 }, base: J(one(BELLY, 'L'), MUG, { R: [0.330, 1.225, 0.440], smi: 0.9 }), keys: [
    [0.40, 's', { R: [0.380, 1.300, 0.360], cp: -0.08, cw: 0.10, b: 0.8, jaw: 0.4, py: 0 }], [0.72, 'i', J(one({ A: [0.78, 1.50, 0.05], Af: [0.7, 0.6, 0.2], An: [0, -0.2, 0.95], Ac: 0.1, As: 0.8 }, 'L'), { R: [0.215, 1.560, 0.590], cp: 0.10, sp: 0.08, pp: 0.05, cw: -0.06, hp: -0.12, jaw: 0.95, smi: 1.1, upl: 0.6, ck: 0.8, lw: 0.6 })], [0.86, 'o', { R: [0.225, 1.530, 0.550] }], [1.1, 'e', { R: [0.220, 1.550, 0.570] }], [1.9, 's', {}]] };
  C.drink = { dur: 2.9, at: { sip: 0.50, ah: 1.85 }, base: J(one(BELLY, 'L'), MUG, { R: [0.330, 1.225, 0.440], smi: 0.6 }), keys: [
    [0.48, 's', { R: [0.215, 1.500, 0.330], Rf: [-0.80, 0.25, 0.10], Rn: [-0.35, -0.1, -0.93], Rh: 1, Re: 0.6, pk: 0.7, jaw: 0.25, hp: 0.02 }], [1.50, 's', { R: [0.215, 1.560, 0.350], Rf: [-0.75, -0.25, 0.10], Rn: [-0.35, -0.75, -0.55], hp: -0.62, cp: -0.12, sp: -0.08, lid: 0.9, ck: 1, b: 0.5 }], [1.68, 's', { hp: -0.50 }], [1.92, 'o', { R: [0.320, 1.260, 0.430], Rf: MUG.Rf, Rn: MUG.Rn, Rh: 0, Re: 0, hp: 0.05, cp: 0.03, sp: 0, jaw: 0.95, pk: 0, smi: 0.4, upl: 0.4, lid: 0.55 }], [2.3, 's', { jaw: 0.1, smi: 1, lid: 0.2 }], [2.9, 's', { ck: 0.3 }]], fn: function (p, t) { p.bel = 0.35 * sm(0.6, 1.6, t); var g = env(0.6, 0.7, 1.45, 1.6, t); p.hp += 0.03 * Math.sin(t * 17) * g; }, hits: [1.92] };
  /* 一屁股坐進錢堆：兩手亂揮往後倒 → 坐下 → 肚子抖三抖 → 樂不可支。k = 坐的高度（骨盆，模型公尺；沒給 = 坐在地上） */
  C.sit = { dur: 2.0, hold: true, at: { land: 0.62 }, base: J(BELLY, { smi: 0.6 }), keys: [
    [0.18, 's', J(WIDE, { cp: -0.10, pp: -0.12, hp: -0.2, lid: -0.8, jaw: 0.7, b: 1, ry: 0.10, rz: 0.10, pz: -0.05 })], [0.40, 's', { A: [0.70, 1.72, 0.10], Af: [0.5, 0.85, 0], pz: -0.15 }], [0.62, 'I', { py: -0.500, pz: -0.22, pp: -0.16, sp: 0.06, cp: 0.10, hp: 0.10, lx: 0.12, rx: 0.12, lz: 0.42, rz: 0.42, fy: 0.02, ft: -0.55, fo: 0.60 }], [0.70, 'o', { ry: 0.14, ly: 0.12, lid: 0.9 }], [0.86, 'i', { ry: 0.02, ly: 0.02 }],
    [0.84, 'o', J({ A: [0.640, 0.985, 0.150], Af: [0.55, -0.60, 0.50], An: [-0.45, -0.88, 0], Ac: 0.05 }, { cp: 0.05 }), 0.56], [1.35, 's', J({ A: [0.560, 1.330, 0.420], Af: [0.20, 0.70, 0.65], An: [-0.35, 0.60, -0.70], Ac: 0.1, As: 0.9 }, { lid: 0.1, jaw: 0.9, smi: 1.1, hp: -0.20, cp: -0.05, lw: 0.6, ck: 0.8 })], [2.0, 's', {}]], fn: function (p, t, N, d) { if (d.k !== undefined && d.k !== null) p.py = lerp(p.py, d.k - PV[1], sm(0.40, 0.62, t)); var q = sm(1.2, 1.6, t); p.pr += 0.05 * wob(N.t * 2.2) * q; p.hr += 0.08 * wob(N.t * 2.2 - 0.5) * q; p.Ly += 0.05 * Math.sin(N.t * 5) * q; p.Ry += 0.05 * Math.sin(N.t * 5 + 2) * q; }, hits: [0.62, 0.86] };
  /* 暈：整個人畫圈，眼珠各轉各的 */
  C.dizzy = { dur: 3.0, loop: true, at: {}, base: J(PENG, { smi: 0.1, jaw: 0.35, ton: 0.8, bi: 0.6, b: 0.4, uL: 0.35, uR: 0.15, lk: 0 }), keys: [], fn: function (p, t, N) { var a = N.t * TAU / 1.5; p.px = 0.07 * Math.cos(a); p.pz = 0.05 * Math.sin(a); p.pr = -0.09 * Math.cos(a); p.pp = 0.03 + 0.07 * Math.sin(a); p.cr = 0.05 * Math.cos(a - 0.8); p.cp = 0.05 * Math.sin(a - 0.8); p.hr = 0.20 * Math.cos(a - 1.5); p.hp = 0.05 + 0.20 * Math.sin(a - 1.5); p.gx = Math.cos(a * 2.1); p.gy = Math.sin(a * 2.1); N.cross = 1; p.Ly += 0.06 * Math.sin(a); p.Ry -= 0.06 * Math.sin(a); p.py = -0.04; } };
  C.bow = { dur: 2.4, at: { low: 0.95 }, base: J(BELLY, { smi: 0.8 }), keys: [
    [0.30, 's', J({ R: [0.60, 1.60, 0.26], Rf: [0.45, 0.85, 0.2], Rn: [-0.2, 0, 0.98], Rc: 0.05, cp: -0.10, hp: -0.12, py: 0.02 }, one({ A: [0.55, 1.45, 0.20], Af: [0.4, 0.85, 0.2], An: [-0.2, 0, 0.98] }, 'L'))], [0.95, 's', { pp: 0.48, sp: 0.28, cp: 0.28, hp: 0.20, pz: -0.20, py: -0.07, R: [0.060, 1.160, 0.480], Rf: [-0.90, -0.15, 0.2], Rn: [-0.1, -0.2, -0.95], L: [0.80, 1.34, -0.16], Lf: [0.8, 0.35, -0.45], Ln: [-0.1, 0.95, 0.1], lid: 0.8, rz: 0.10, lz: -0.12, lt: 0.3, lk: 0 }], [1.30, 'l', {}], [1.95, 'b', J(BELLY, { pp: 0.03, sp: -0.04, cp: -0.05, hp: 0, pz: 0, py: -0.01, lid: 0.05, rz: 0, lz: 0, lt: 0, lk: 1, smi: 1 })], [2.4, 's', {}]] };

  /* 倒下（場上）：抬頭 → 球一顆顆砸在頭上 → 暈頭轉向轉一圈 → 一屁股坐下 → 往後倒 → 飛起來的帽子慢慢落下，剛好蓋住臉 */
  C.die = { dur: 3.6, at: { b0: 0.40, b1: 0.62, b2: 0.82, b3: 1.00, b4: 1.16, sit: 2.12, down: 2.62, hat: 3.10 }, base: J(BELLY, { A: [0.40, 1.24, 0.44], Af: [-0.25, 0.15, 0.95], An: [-0.15, 1, -0.1], Ac: 0.2, lk: 0 }), keys: [
    [0.20, 's', { hp: -0.62, jaw: 0.5, b: 1, lid: -0.8, smi: -0.4, gy: 0.8 }], [0.46, 'o', { hp: 0.30, lid: 1, smi: -0.8, jaw: 0, py: -0.09, Au: 1, gy: 0 }], [0.60, 's', { hp: 0.05 }], [0.68, 'o', { hp: 0.32, hr: 0.22 }], [0.80, 's', { hp: 0.08 }], [0.88, 'o', { hp: 0.34, hr: -0.2 }], [0.98, 's', { hp: 0.1 }], [1.06, 'o', { hp: 0.36, hr: 0.15 }], [1.14, 's', { hp: 0.12 }], [1.22, 'o', { hp: 0.38, hr: 0 }],
    [1.35, 's', J(PENG, { Au: 0, uL: 0.2, uR: 0.5, jaw: 0.5, ton: 1, smi: 0.1, bi: 0.6 })], [1.98, 's', { yaw: -6.10, py: -0.03, hp: -0.10 }], [2.12, 'I', { yaw: -TAU, py: -0.500, pz: -0.22, pp: -0.10, sp: 0.06, cp: 0.10, hp: 0.25, lx: 0.10, rx: 0.12, lz: 0.40, rz: 0.42, fy: 0.02, ft: -0.55, fo: 0.60, hy: 0 }],
    [2.30, 'l', { hy: 0.02 }], [2.40, 's', { hp: -0.2, b: 1, lid: 0.3 }], [2.62, 'I', J({ tx: -1.30, sp: -0.05, cp: -0.05, pp: -0.10, hp: -0.12, hr: 0.18, py: -0.61, pz: -0.30 }, { A: [0.78, 1.36, -0.12], Af: [0.75, 0.6, -0.1], An: [0, 0.2, 0.97], Ac: 0.15, As: 0.6, lz: 0.40, rz: 0.36, ly: 0.02, ry: 0.02, lid: 1, jaw: 0.6 }), 2.22], [2.72, 'o', { ly: 0.20, ry: 0.26 }], [2.95, 'i', { ly: 0.01, ry: 0.01, hr: 0.10 }], [3.6, 's', {}]], fn: function (p, t, N) { var w = env(1.25, 1.5, 1.9, 2.1, t), a = t * 9; p.pr += 0.13 * Math.sin(a) * w; p.px += 0.06 * Math.sin(a) * w; p.hr += 0.2 * Math.sin(a - 1) * w; if (t > 1.25) N.cross = 1 - sm(2.5, 2.7, t); }, balls: 'bonk', hits: [2.12, 2.64] };

  Object.keys(C).forEach(function (k) { compile(C[k]); });

  /* ==================================================================== 表情：疊在任何動作上 ==================================================================== */
  var MOOD = {
    happy: { jaw: 0.35, smi: 1.0, upl: 0.6, b: 0.6, lw: 0.6, ck: 0.8, lid: 0.0, bi: 0.1, pk: 0 }, sly: { jaw: 0.12, smi: 1.1, upl: 0.6, bL: -0.3, bR: 0.9, bi: -0.7, uL: 0.35, uR: 0.2, lw: 0.7, ck: 0.6, pk: 0 },
    shock: { jaw: 0.85, smi: -0.3, upl: 0.2, b: 1.0, bi: 0.5, lid: -0.9, lw: 0, ck: 0, pk: 0.3 }, sad: { jaw: 0.12, smi: -1.1, upl: 0, b: 0.3, bi: 1.0, lid: 0.35, lw: 0.4, ck: 0, pk: 0.2 },
    strain: { jaw: 0.10, smi: -0.5, upl: 1.0, b: -0.8, bi: -0.8, lid: 0.8, lw: 1.0, ck: 0.9, pk: 0 }, drunk: { jaw: 0.25, smi: 0.7, upl: 0.2, bL: 0.6, bR: -0.1, bi: 0.4, uL: 0.45, uR: 0.65, lw: 0.4, ck: 0.5, ton: 0.4, pk: 0 } };
  Object.keys(MOOD).forEach(function (k) { MOOD[k] = expand(MOOD[k]); });

  /* ---------- 選動作：表演中聽 m.data.duel；平常 = 走（一邊雜耍）、特技、倒下 ---------- */
  var FIELD = { clip: 'walk', t: 0, balls: 1 };
  function drive(m, N) {
    var d = m.data.duel;
    if (d && C[d.clip]) { N.key = d.clip; N.d = d; N.ct = d.t || 0; N.mix = d.mix === undefined ? 0.22 : d.mix; N.ph = d.clip === 'walk' ? d.ph || 0 : m.ph || 0; N.goT = 1; return; }
    N.d = FIELD; N.mix = 0.30; N.ph = m.ph || 0; N.ct = N.t; N.key = 'walk'; N.goT = m.moveK === undefined ? 1 : m.moveK;
    if (m.dieK > 0) { N.key = 'die'; N.ct = m.dieK * C.die.dur; N.mix = 0.12; } else if (m.act === 1 && (N.first || !N.J.on)) { N.key = 'spin'; N.ct = m.actT * C.spin.dur; }
    else {                                                 // 特技：先記著，等球的節拍輪到了才開始丟高；動作的時間照球的時間走
      var J = N.J; if (m.act === 1 && !N.act) { J.want = true; J.sp = undefined; } N.act = m.act === 1; var ct = J.on && J.sp !== undefined ? N.tj + N.step * JTS - J.sp + C.spin.at.up : -1;
      J.calm = m.actCD < 2.5; if (ct >= 0 && ct < C.spin.dur) { N.key = 'spin'; N.ct = ct; N.mix = 0.25; } else if (N.goT < 0.2) N.key = 'juggle'; m.data.actK = N.act ? c01(ct / C.spin.dur) : undefined;
    }
  }
  var HATQ = new Q4(), HATM = { q: new Q4(), p: new V3() }, HATM2 = { q: new Q4(), p: new V3() };                       // 帽子相對於左手（在摘帽那一刻的姿勢量出來的）
  (function () {
    var q = handQ(-HATG.f[0], HATG.f[1], HATG.f[2], -HATG.n[0], HATG.n[1], HATG.n[2], new Q4());                                           // 左手：T = -(N × F)，這裡用鏡射來算才會跟手臂一致
    q = mirQ(handQ(HATG.f[0], HATG.f[1], HATG.f[2], HATG.n[0], HATG.n[1], HATG.n[2], new Q4()).multiply(RH)); var w = new V3(-HATG.x, HATG.y, HATG.z), h = av(add(HC, HATP));
    HATM.q.copy(q).invert(); HATM.p.copy(h).sub(w).applyQuaternion(HATM.q);
    HATM2.p.fromArray(HATP2); HATM2.q.fromArray(HATQ2).normalize();                                                                       // 帽頂坐在掌心
  })();
  /* 拋帽子：hn 0 → 1 = 從頭頂上方翻到左手接住的地方（1 → 0 = 拋回去）。在空中不跟著手走，手才讓得開；結果放 AP（位置）、QA（方向） */
  var HAIR = { p0: av(add(sub(add(HC, HATP), [0, 1.560, -0.012]), [-HLIFT[0], HLIFT[1], HLIFT[2]])), p1: av(sub(HATC.p, [0, 1.225, -0.040])), q1: mirQ(handQ(TRAY.Lf[0], TRAY.Lf[1], TRAY.Lf[2], TRAY.Ln[0], TRAY.Ln[1], TRAY.Ln[2], new Q4()).multiply(RH)).multiply(HATM2.q), a: new V3(), q: new Q4() };
  function hatToss(k) {
    var a = Math.sin(PI * k); AP.copy(HAIR.p0).applyQuaternion(S.head.q).add(S.head.p); HAIR.a.copy(HAIR.p1).applyQuaternion(S.chest.q).add(S.chest.p); AP.lerp(HAIR.a, k); AP.y += 0.08 * a * a; AP.z += 0.14 * a;
    QA.copy(S.head.q).slerp(HAIR.q.copy(S.chest.q).multiply(HAIR.q1), k);
  }
  function nerves(inst, m) {
    var N = inst.nerve;
    if (!N || N.owner !== m || N.id !== m.id) {              // 位子與模型都是重複使用的：同一個 m 重新出場也要從頭來，不要接著上一隻倒地的姿勢
      N = inst.nerve = { owner: m, id: m.id, first: true, last: m.t || 0, t: (m.seed || 0) * 40, seed: m.seed || 0, clip: '', cur: rest({}), prev: rest({}), off: {}, ofv: {}, tgt: {}, tmp: {}, out: {}, w: 12, go: 1, bt: 1.5, hh: 0, shake: 0, cross: 0, crossK: 0, hk: 0, step: 0, pdt: 1 / 60,
        J: {}, jk: 0, jw: { L: { w: 0, p: new V3(), f: new V3(), n: new V3() }, R: { w: 0, p: new V3(), f: new V3(), n: new V3() } }, jh: [{}, {}], sw: { L: 0, R: 0 }, wr: { L: [0, 0], R: [0, 0] }, hold: { L: { n: 'dart', w: 0 }, R: { n: 'dart', w: 0 } }, fg: { L: new Float64Array(10), R: new Float64Array(10) }, yq: new Q4(), F: [{ ex: 0, ez: 0, ey: 0, st: 0, off: 0 }, { ex: 0, ez: 0, ey: 0, st: 0, off: 0 }],
        look: [0, 0, 0, 0], eye: [[0, 0, 0, 0], [0, 0, 0, 0]], jx: 0, jy: 0, jt: 0, n: 0, bel: {}, chin: {}, rf: [{}, {}, {}, {}], hr: [{}, {}], pou: {}, hat: {}, bk: [0, 1, 2, 3, 4].map(function () { return { p: new V3(), v: new V3() }; }), px: m.x || 0, pz: m.z || 0, lyaw: m.yaw || 0, hits: {}, lct: -1, belP: 0, sq: [0, 0] };
      for (var i = 0; i < NM.length; i++) N.off[NM[i]] = N.ofv[NM[i]] = 0;
    }
    return N;
  }

  /* ---------- 腳：踩著的腳釘在世界座標；離目標太遠就抬起來重新踩一步 ----------
   * 轉彎照真人的走法：抬起來的那隻腳先往要去的方向擺（踩著的這段時間身體會轉過去，落地時就先轉一半）；
   * 踩著的腳相對骨盆最多往外 47 度、往內 2 度，身體再轉就以前腳掌當支點、腳跟離地跟著轉，不會讓腿扭過頭 */
  var STP = { f: 0, y: 0, t: 0, c: 0, sw: -1, lift: 0 }, TOEIN = -0.04, TOEOUT = 0.82, BALL = 0.14;
  function wrapA(a) { return a - TAU * Math.round(a / TAU); }
  function feet(m, N, p, cl) {
    var dt = N.step, sz = m.size || 1, yaw = (m.yaw || 0) + p.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw), i, F, T, busy = N.F[0].st > 0 || N.F[1].st > 0, walking = !!cl.walk && N.go > 0.05, lead = 0;
    if (N.first || N.ywl === undefined) { N.ywl = yaw; N.yr = 0; N.phl = N.ph; N.phr = 0; }
    if (dt > 0) {
      var kr = 1 - Math.exp(-7 * dt), dph = N.ph - N.phl; N.yr += (SG.clamp(wrapA(yaw - N.ywl) / dt, -6, 6) - N.yr) * kr; if (dph >= 0 && dph < 1) N.phr += (dph / dt - N.phr) * kr; N.ywl = yaw; N.phl = N.ph;
      lead = walking ? SG.clamp(N.yr * 0.5 * DUTY * TAU / Math.max(1.2, N.phr), -0.42, 0.42) : 0;
    }
    for (i = 0; i < 2; i++) {
      var k = i ? 'r' : 'l', s = i ? 1 : -1; F = N.F[i]; T = LT[i];
      var x = s * (AN[0] + p[k + 'x']), z = AN[2] + 0.02 + p[k + 'z'], y = p[k + 'y'], o = p[k + 'o'], t = p[k + 't'], c = t > 0 ? -t * 0.95 : 0, air = p.air;
      if (walking) { var u = N.ph / TAU - (i ? 0.5 : 0); step(u, N.go, STP); var L = DUTY * def.walkStride * STP.f * N.go; x += N.gx * L; z += N.gz * L; y += STP.y; t += STP.t; c += STP.c; }
      if (N.first || F.lt === undefined || air > 0.5) F.dt = F.dc = 0; else if (N.swc) { F.dt = F.lt - t; F.dc = F.lc - c; } else { var q1 = Math.exp(-14 * dt); F.dt *= q1; F.dc *= q1; } t += F.dt; c += F.dc; F.lt = t; F.lc = c;      // 走到一半換動作：腳跟踮多高慢慢放下，不然腿一下子構不到、整個人會頓一下
      // 動作要它在的地方（世界座標）；踩著的時候，差距反過來補
      var tx = m.x + (x * cy + z * sy) * sz, tz = m.z + (-x * sy + z * cy) * sz, tyw = yaw + s * o;
      if (N.first || air > 0.5) { F.ex = F.ez = F.ey = 0; F.st = 0; F.off = 0; F.pv = 0; }
      else if (dt > 0) {
        F.ex += F.tx - tx; F.ez += F.tz - tz; F.ey += F.to - tyw; F.ey -= TAU * Math.round(F.ey / TAU);
        var lifted = y > 0.012, e = Math.hypot(F.ex, F.ez), r = lifted ? Math.exp(-(walking ? 15 : 12) * dt) : 1; if (e > 1.4 * sz) r = 0; F.ex *= r; F.ez *= r; F.ey = lifted ? lead + (F.ey - lead) * r : F.ey * r;
        if (F.st > 0) { F.st = Math.min(1, F.st + dt / F.sd); var q = F.st, w = 1 - q * q * (3 - 2 * q); F.ex = F.e0x * w; F.ez = F.e0z * w; F.ey = F.e0y * w; F.lift = F.sh * Math.sin(PI * Math.pow(q, 0.85)); if (F.st >= 1) { F.st = 0; F.lift = 0; } }
        else if (!lifted && !walking && !busy && (e > 0.045 * sz || Math.abs(F.ey) > 0.16)) { F.st = 1e-3; F.sd = 0.26; F.e0x = F.ex; F.e0z = F.ez; F.e0y = F.ey; F.sh = Math.min(0.12, 0.04 + 0.25 * e / sz); F.lift = 0; busy = true; }
        else if (walking && !lifted && e > 0.20 * sz) { r = Math.exp(-6 * dt); F.ex *= r; F.ez *= r; }
        // 腿轉到底了：以前腳掌為支點轉過去
        var pel = yaw + p.pw, rel = s * wrapA(tyw + F.ey - pel), o0 = o - s * p.pw, over = rel - SG.clamp(rel, Math.min(TOEIN, o0), Math.max(TOEOUT, o0)), pv = 0;
        if (over) { var a0 = tyw + F.ey, a1 = a0 - s * over; if (!lifted && !(F.st > 0)) { F.ex += BALL * sz * (Math.sin(a0) - Math.sin(a1)); F.ez += BALL * sz * (Math.cos(a0) - Math.cos(a1)); pv = Math.min(1, Math.abs(over) / dt / 1.6); } F.ey -= s * over; }
        F.pv = (F.pv || 0) + (pv - (F.pv || 0)) * (1 - Math.exp(-(pv > (F.pv || 0) ? 16 : 7) * dt));
        F.off *= Math.exp(-14 * dt); if (F.off < 0.003) F.off = 0;
      }
      F.tx = tx; F.tz = tz; F.to = tyw; F.y = y; var lf = F.st > 0 ? F.lift : 0, ex = F.ex, ez = F.ez, my = m.yaw || 0, cm = Math.cos(my), smy = Math.sin(my), rx = x * Math.cos(p.yaw) + z * Math.sin(p.yaw), rz = -x * Math.sin(p.yaw) + z * Math.cos(p.yaw);
      T.o = o + s * (F.ey + p.yaw); T.oa = o; T.t = t + 1.8 * lf + 0.20 * (F.pv || 0); T.c = c - 1.2 * lf - 0.19 * (F.pv || 0); T.air = Math.max(air, 0); T.roll = 0; T.up = y + F.off + lf;
      T.p.set(rx + (ex * cm - ez * smy) / sz, AN[1] + T.up + soleUp(T.t, T.c), rz + (ex * smy + ez * cm) / sz);
      // 踮腳尖時繞著腳掌轉：踝往上也往前
      if (T.t > 0) { var ff = 0.14 * (1 - Math.cos(T.t)) + 0.10 * Math.sin(T.t) * 0.55, dir = s * T.o; T.p.x += Math.sin(dir) * ff; T.p.z += Math.cos(dir) * ff; }
    }
  }
  /* 腿不夠長 → 骨盆放低到兩隻腳都踩得到 */
  function dropFor(pp, pq) {
    var d = 0, i, rc = LEGP.l0 + LEGP.l1 - 0.018; for (i = 0; i < 2; i++) { J0.copy(HIPV).sub(PVV); if (!i) J0.x *= -1; J0.applyQuaternion(pq).add(pp).sub(LT[i].p); if (LT[i].air > 0.5) continue; var o = J0.y - Math.sqrt(Math.max(0.02, rc * rc - J0.x * J0.x - J0.z * J0.z)); o = o > 0.02 ? o : o > -0.02 ? (o + 0.02) * (o + 0.02) / 0.08 : 0; d = Math.max(d, o); }
    return Math.min(d, 0.4);
  }

  /* ---------- 領子：四根骨頭（前後左右）各自往外挪，直到每個褶子都浮在身體上面 ---------- */
  var RFN = ['F', 'B', 'S', 'D'], RFO = [[0, 1.485, 0.200], [0, 1.500, -0.200], [-0.24, 1.490, 0], [0.24, 1.490, 0]].map(av), RFT = [0, 1, 2, 3].map(function () { return new V3(); }), KP = new V3(), KQ = new V3(), KN2 = new V3();
  function collar(B) {
    var i, q, it, b, c, d, z, hit; ['shL', 'shR', 'elL', 'elR'].forEach(function (k) { S[k] = S[k] || { p: new V3(), q: new Q4() }; }); fk(S.chest.p, S.chest.q, B.shL, S.shL.p, S.shL.q); fk(S.chest.p, S.chest.q, B.shR, S.shR.p, S.shR.q); fk(S.shL.p, S.shL.q, B.elL, S.elL.p, S.elL.q); fk(S.shR.p, S.shR.q, B.elR, S.elR.p, S.elR.q); CQ2.copy(S.chest.q).invert();
    for (q = 0; q < 4; q++) RFT[q].set(0, 0, 0);
    for (i = 0; i < COL.length; i++) { c = COL[i]; KP.copy(c.p).sub(CH0).multiplyScalar(c.c); for (q = 0; q < 4; q++) if (c.w[q]) { b = B['rf' + RFN[q]]; KP.addScaledVector(KQ.copy(c.p).sub(RFO[q]).applyQuaternion(b.quaternion).add(b.position), c.w[q]); } (c.x = c.x || new V3()).copy(KP); c.s = c.w[0] * c.w[0] + c.w[1] * c.w[1] + c.w[2] * c.w[2] + c.w[3] * c.w[3]; }
    for (it = 0; it < 5; it++) {
      hit = false; for (i = 0; i < COL.length; i++) {
        c = COL[i]; KP.copy(c.x); for (q = 0; q < 4; q++) if (c.w[q]) KP.addScaledVector(RFT[q], c.w[q]); KQ.copy(KP).applyQuaternion(S.chest.q).add(S.chest.p); d = 0.010 - bodyDist(KQ, BOD2); if (d <= 0) continue; hit = true;
        KN2.copy(CN).applyQuaternion(CQ2); z = 0.75 * d / c.s; for (q = 0; q < 4; q++) if (c.w[q]) RFT[q].addScaledVector(KN2, z * c.w[q]);
      }
      if (!hit) break;
    }
    for (q = 0; q < 4; q++) B['rf' + RFN[q]].position.add(RFT[q].clampLength(0, 0.16));
  }
  /* 下巴、腮幫子離胸口太近（低頭、駝背）→ 整顆頭往上往前挪，領子才塞得下。jaw = 嘴張開多少 */
  var CHIN = [[0, -0.108, 0.086, 0], [0.070, -0.098, 0.052, 1], [-0.070, -0.098, 0.052, 1]], CHR = 0.080;
  function chinUp(B, jaw) {
    var i, it, d, any = false; for (it = 0; it < 4; it++) { var hit = false; for (i = 0; i < 3; i++) { var c = CHIN[i]; KP.set(HC[0] + c[0], HC[1] + c[1] - (c[3] ? 0.4 : 1) * 0.030 * Math.max(0, jaw), HC[2] + c[2]).sub(HD0).applyQuaternion(S.head.q).add(S.head.p); d = CHR - bodyDist(KP); if (d > 0.0005) { S.head.p.addScaledVector(CN, Math.min(d, 0.06)); hit = any = true; } } if (!hit) break; }
    if (any) { KP.copy(S.head.p).sub(S.neck.p).applyQuaternion(CQ2.copy(S.neck.q).invert()); B.head.position.copy(KP); }
  }

  /* ---------- 臉 ---------- */
  function face(B, p, N, look) {
    var i, k, s, dt = N.step, jaw = -0.185 + 0.60 * p.jaw + 0.02 * p.pk, sq = N.chinY || 0;
    N.bt -= dt; if (N.bt < 0) N.bt = 1.8 + 3.2 * hsh(Math.floor(N.t * 7)); var bl = N.bt < 0.17 && dt > 0 ? Math.sin(PI * N.bt / 0.17) : 0;
    B.jaw.rotation.x = jaw + 0.10 * sq; B.jaw.position.z += 0.004 * p.pk;
    B.lipU.position.y += 0.0055 * p.upl + 0.0025 * Math.max(0, p.smi) - 0.002 * p.pk + 0.006 * p.jaw; B.lipU.position.z += 0.007 * p.pk - 0.003 * Math.max(0, p.smi);
    B.tongue.position.z += 0.046 * p.ton; B.tongue.position.y += 0.006 * p.ton; B.tongue.rotation.x = 0.35 * p.ton; if (p.ton < 0.02) B.tongue.position.z -= 0.012;
    B.chin2.position.y += 0.010 * sq - 0.010 * Math.max(0, p.jaw); B.chin2.rotation.x = 0.35 * jaw; B.chin2.scale.setScalar(1 + 0.10 * Math.max(0, p.jaw));
    for (i = 0; i < 2; i++) {
      k = i ? 'R' : 'L'; s = i ? 1 : -1; var sp = Math.max(0, p.smi), sn = Math.max(0, -p.smi), b = p['b' + k], u = p['u' + k], j = B['mc' + k].position;
      j.x += s * (0.0105 * sp - 0.0150 * p.pk + 0.002 * sn - 0.004 * p.jaw); j.y += 0.0145 * sp - 0.0130 * sn - 0.0145 * (jaw + 0.185) - 0.004 * p.upl * 0; j.z += -0.0055 * sp + 0.009 * p.pk;
      j = B['ck' + k]; j.position.y += 0.0085 * sp + 0.004 * p.ck - 0.003 * p.jaw + 0.5 * (N.ckY || 0); j.position.x += s * (0.003 * sp + 0.007 * p.ck); j.position.z += 0.0035 * sp + 0.004 * p.ck; j.scale.setScalar(1 + 0.12 * p.ck + 0.05 * sp);
      j = B['br' + k]; j.position.y += 0.0105 * b + 0.002 * p.bi; j.position.x += s * -0.003 * Math.max(0, -p.bi); j.rotation.z = s * (-0.34 * p.bi); j.position.z += 0.002 * Math.max(0, -b);
      // 眼珠：看的方向；上眼皮跟著眼珠上下
      var E = N.eye[i], gx = SG.clamp(look.x + p.gx * 0.42 + N.jx, -0.55, 0.55), gy = SG.clamp(look.y - p.gy * 0.34 + N.jy, -0.36, 0.42); if (N.crossK > 0.01) { var a = N.t * (i ? 7.3 : -6.1) + i; gx = lerp(gx, 0.38 * Math.cos(a), N.crossK); gy = lerp(gy, 0.30 * Math.sin(a), N.crossK); }
      if (N.first || dt <= 0) { E[0] = gx; E[2] = gy; E[1] = E[3] = 0; } else { spring(E, 0, gx, 46, 0.85, dt); spring(E, 2, gy, 46, 0.85, dt); }
      B['ey' + k].rotation.set(E[2], E[0], 0, 'YXZ');
      if (bl > 0) u = Math.max(u, bl); var up = u >= 0 ? 0.62 * u : 0.40 * u; B['lu' + k].rotation.x = up + 0.45 * E[2] * (1 - c01(u)) - 0.02; B['lu' + k].rotation.z = s * -0.10 * p.bi * (1 - c01(u)); B['ll' + k].rotation.x = -(0.05 + 0.24 * p.lw + 0.10 * c01(u) - 0.16 * c01(-u)) + 0.25 * E[2] * (1 - c01(u));
    }
  }

  /* ---------- 球 ---------- */
  var HEADTOP = new V3(), BT = new V3();
  function ballsUpdate(B, m, N, p, d, cl, inst) {
    var vis = d.balls === undefined ? (d === FIELD ? 1 : 0) : d.balls, i, b, J = N.J, on = !!cl.jug && vis > 0.02, dt = N.step * JTS, t = N.tj = (N.tj === undefined ? N.t : N.tj) + dt, k = m.kick > 0 && !m.data.duel ? m.kick : 0;
    if (cl.balls === 'bonk') { bonkBalls(B, m, N, d, cl, vis); return; }
    N.bonk = false;
    if (on) {
      for (i = 0; i < 2; i++) JO[i].sh.set(i ? SV.x : -SV.x, SV.y, SV.z).sub(CH0).applyQuaternion(S.chest.q).add(S.chest.p);
      JQ.copy(inst.group.quaternion); if (!J.on) jugInit(J, t);
      if (k > 0.25 && J.cool <= 0 && N.key !== 'spin') fumble(J, t, 1);
      juggle(J, t, dt, inst.group.quaternion, N.key === 'spin' && N.ct > 1.7 && N.ct < 2.9); if (J.bump) { J.bump = 0; N.shake += 1.1; }
      N.jk = N.first ? 1 : Math.min(1, N.jk + dt / 0.21);
    } else { N.jk = N.first ? 0 : Math.max(0, N.jk - dt / 0.20); if (N.jk <= 0) J.on = false; }
    for (i = 0; i < 2; i++) {
      var W = N.jw[i ? 'R' : 'L'], s = i ? 1 : -1; if (!J.on || !HP3) { W.w = 0; continue; }
      var o3 = JO[i], g = Object.assign(N.jh[i], J.hs[i]), fr = 1 - HFR[i]; W.w = sm(0, 1, N.jk) * fr;
      W.f.copy(o3.f); W.n.copy(o3.n); W.p.copy(o3.w).add(HV3[i]); (W.e || (W.e = new V3())).copy(o3.e); var ry = HS3[i].free ? wrapA(p.yaw) * sm(0, 0.12, HS3[i].c) * sm(0, 0.14, HS3[i].d) : 0; if (ry) { W.p.applyAxisAngle(YAX, ry); W.e.applyAxisAngle(YAX, ry); W.f.applyAxisAngle(YAX, ry); W.n.applyAxisAngle(YAX, ry); }      // 丟完最高的那顆就轉圈：空著的手跟著身體轉，不要留在原地再追上去
      BT.copy(W.p); handOut(BT, FX.copy(W.f), FZ.copy(W.n), s, N.fg[i ? 'R' : 'L']); BT.sub(W.p).multiplyScalar(HS3[i].held ? sm(0, 0.12, HS3[i].a) : sm(0, 0.12, HS3[i].d)); J.off[i].lerp(BT, N.first ? 1 : 1 - Math.exp(-30 * dt)); W.p.add(J.off[i]);
    }
    // 位置（球跟著 root，不跟著身體晃）
    var hi = -1; N.top = null;
    for (i = 0; i < 5; i++) {
      b = B['b' + i]; if (!J.on) { b.scale.setScalar(0.0001); b.position.set(0, 1.2, 0); continue; }
      var x = J.b[i]; if (x.held) { var w = N.jw[x.hand ? 'R' : 'L']; x.p.copy(HP3[x.hand]).add(J.off[x.hand]); } b.position.copy(x.p); b.scale.setScalar(Math.max(0.0001, vis * sm(0, 0.6, N.jk))); b.rotation.set(x.rot * x.sp.x, x.rot * x.sp.y, i); if (!x.held && x.p.y > hi) { hi = x.p.y; N.top = x.p; }
    }
  }
  /* 球一顆顆砸在頭上 → 彈開 → 落地彈兩下、滾走 */
  function bonkBalls(B, m, N, d, cl, vis) {
    var t = N.ct, i, at = cl.at, K = N.bonkB, sz = 1; if (!N.bonk) {
      N.bonk = true; N.J.on = false; N.jk = 0; K = N.bonkB = []; for (i = 0; i < 5; i++) { var J = N.J.b && N.wasJug ? N.J.b[i].p : null; K.push({ p: J ? J.clone() : new V3((i - 2) * 0.12, 1.7 + 0.25 * i, 0.45), t0: t, i: i }); }
      K.sort(function (a, b) { return a.p.y - b.p.y; }); K.forEach(function (q, n) { q.t1 = at['b' + n]; var a = hsh(n * 3.7 + 1) * TAU, r = 0.75 + 0.5 * hsh(n + 5); q.v = new V3(Math.cos(a) * r, 1.5 + 0.5 * hsh(n + 2), Math.sin(a) * r * 0.6 + 0.35); });
    }
    N.jw.L.w = Math.max(0, N.jw.L.w - N.step * 5); N.jw.R.w = Math.max(0, N.jw.R.w - N.step * 5);
    for (i = 0; i < 5; i++) {
      var q = K[i], b = B['b' + q.i], T = q.t1 - q.t0, s;
      HEADTOP.set((i - 2) * 0.018, 0.30 + 0.02, 0.055); var top = AP.set(0.0, 1.98, 0.03);
      if (t < q.t1) { s = c01((t - q.t0) / Math.max(0.05, T)); BT.lerpVectors(q.p, top, s); BT.y += 0.5 * GR * (s * T) * (T - s * T); }
      else {
        s = t - q.t1; var y0 = top.y, vy = q.v.y, tf = (vy + Math.sqrt(vy * vy + 2 * GR * (y0 - RB))) / GR, y, h = s, run = s;
        if (s < tf) y = y0 + vy * s - 0.5 * GR * s * s; else { h = s - tf; var v2 = 2.3; y = RB; for (var n = 0; n < 4; n++) { var T2 = 2 * v2 / GR; if (h < T2) { y = RB + v2 * h - 0.5 * GR * h * h; break; } h -= T2; v2 *= 0.5; } run = tf + (1 - Math.exp(-(s - tf) * 1.1)) / 1.1; }
        BT.set(top.x + q.v.x * run, y, top.z + q.v.z * run);
      }
      b.position.copy(BT); b.rotation.set(t * 5 + i, t * 3, i); b.scale.setScalar(Math.max(0.0001, vis));
    }
  }

  /* ==================================================================== 每一幀 ==================================================================== */
  var LK = { x: 0, y: 0 }, HANDW = new V3(), KPREV = 0;
  function animate(inst, m, dt) {
    kit.reset(inst);
    var B = inst.bones, D = m.data || (m.data = {}), N = nerves(inst, m), d, i, n, k, s, sz = m.size || 1;
    N.step = D.frozen ? 0 : SG.clamp(m.show || D.duel ? Math.max(dt || 0, (m.t || 0) - N.last) : (m.t || 0) - N.last, 0, 0.1); N.last = m.t || 0; dt = N.step; N.t += dt; N.cross = 0; N.shake *= Math.exp(-20 * dt);
    drive(m, N); d = N.d; var key = N.key, cl = C[key];
    N.go += (N.goT - N.go) * (1 - Math.exp(-9 * dt)); if (N.first) N.go = N.goT;
    // 走的方向（身體座標）
    var mx = (m.x || 0) - N.px, mz = (m.z || 0) - N.pz, my = m.yaw || 0, cy = Math.cos(my), sy = Math.sin(my), dist = Math.hypot(mx, mz); N.px = m.x || 0; N.pz = m.z || 0;
    if (N.gx === undefined) { N.gx = 0; N.gz = 1; } if (dist > 1e-4 && dist < 1) { var q0 = 1 - Math.exp(-8 * dt); N.gx += ((mx * cy - mz * sy) / dist - N.gx) * q0; N.gz += ((mx * sy + mz * cy) / dist - N.gz) * q0; }

    // ---- 目標姿勢；換動作：把現在的姿勢與速度跟新動作的差距記下來，讓差距自己衰減掉 ----
    var T = rest(N.tgt), O = N.out, off = N.off, ofv = N.ofv, w, ed, sw1 = false, v0;
    evaluate(cl, N.ct, T); N.rk = 0; N.hx = null; N.th = null; if (cl.fn) cl.fn(T, N.ct, N, d);
    if (N.first) { for (i = 0; i < NM.length; i++) off[NM[i]] = ofv[NM[i]] = 0; }
    else if (key !== N.clip) {
      sw1 = true; N.wasJug = !!(C[N.clip] && C[N.clip].jug && N.J.on); var P2 = rest(N.tmp), h1 = 1 / 60; var rk = N.rk, th = N.th; evaluate(cl, N.ct + h1, P2); if (cl.fn) cl.fn(P2, N.ct + h1, N, d); N.rk = rk; N.th = th;
      for (i = 0; i < MIX.length; i++) { n = MIX[i]; if (n === 'yaw' || n === 'hk' || n === 'hn') { off[n] = ofv[n] = 0; continue; } v0 = (N.cur[n] - N.prev[n]) / Math.max(N.pdt, 1e-3); off[n] = N.cur[n] + v0 * dt - T[n]; ofv[n] = SG.clamp(v0 - (P2[n] - T[n]) / h1, -12, 12); }
      for (i = 0; i < 2; i++) N.F[i].off = Math.max(0, (N.F[i].y || 0) + (N.F[i].off || 0) + (N.F[i].st > 0 ? N.F[i].lift : 0) - T[(i ? 'r' : 'l') + 'y']) * (N.first ? 0 : 1);
      N.w = 5.0 / Math.max(0.04, N.mix); N.hits = {}; N.lct = N.ct - 1e-4;
    }
    w = N.w; ed = Math.exp(-w * dt);
    for (i = 0; i < NM.length; i++) { n = NM[i]; if (off[n] === undefined) off[n] = ofv[n] = 0; if (dt > 0) { if (!sw1) { k = ofv[n] + w * off[n]; off[n] = (off[n] + k * dt) * ed; ofv[n] = (ofv[n] - w * k * dt) * ed; } N.prev[n] = N.cur[n]; } O[n] = N.cur[n] = T[n] + off[n]; }
    if (dt > 0) N.pdt = dt; N.clip = key; N.crossK += (N.cross - N.crossK) * (1 - Math.exp(-6 * dt)); if (N.first) N.crossK = N.cross;
    // 動作裡的撞擊點 → 肚子抖一下
    if (cl.hits) cl.hits.forEach(function (h, i) { if (N.lct < h && N.ct >= h) N.shake += 1; }); if (N.ct < N.lct - 0.2) N.lct = N.ct; else N.lct = N.ct;

    // ---- 疊上去：表情、呼吸、受擊 ----
    var mood = d.mood && MOOD[d.mood], mk = mood ? (d.moodK === undefined ? 1 : d.moodK) : 0; N.mk = N.first ? mk : N.mk + (mk - N.mk) * (1 - Math.exp(-11 * dt)); if (mood) N.mood = mood; if (N.mood && N.mk > 0.002) for (n in N.mood) O[n] = lerp(O[n], N.mood[n], N.mk);
    var kick = m.kick > 0 && !D.duel ? Math.min(1, m.kick) : 0, dead = key === 'die', br = Math.sin(N.t * 1.9) * (dead ? 1 - sm(2.6, 3.4, N.ct) : 1);
    O.cp -= 0.012 * br; O.Lu += 0.10 * br; O.Ru += 0.10 * br; O.bel += 0.10 * br;
    if (N.J.on && key !== 'spin') { var pan = N.J.panic || 0; O.hp -= 0.10; if (pan > 0.02) { ['bL', 'bR'].forEach(function (n) { O[n] = lerp(O[n], 1, pan); }); O.uL = lerp(O.uL, -0.8, pan); O.uR = lerp(O.uR, -0.8, pan); O.jaw = lerp(O.jaw, 0.55, pan); O.smi = lerp(O.smi, -0.4, pan); O.px += 0.05 * pan * Math.sin(N.t * 13); O.pr += 0.07 * pan * Math.sin(N.t * 13 - 0.6); O.cr -= 0.05 * pan * Math.sin(N.t * 13 - 1.0); O.py -= 0.04 * pan; } }
    if (kick) { O.cp -= 0.16 * kick; O.sp -= 0.08 * kick; O.hp -= 0.14 * kick; O.pz -= 0.05 * kick; O.uL = lerp(O.uL, 0.9, kick * 0.6); O.uR = lerp(O.uR, 0.9, kick * 0.6); O.jaw = Math.max(O.jaw, 0.5 * kick); O.smi -= 0.8 * kick; if (KPREV < 0) KPREV = 0; }
    if (kick > 0.3 && !N.kk) N.shake += 1.2; N.kk = kick > 0.3;

    // ---- 手指的握法 ----
    var hold = d.hold && GRIPS[d.hold] ? d.hold : null; ['L', 'R'].forEach(function (k) { var H = N.hold[k], w = hold && (k === 'R' || hold === 'bag' || d.holdL) ? 1 : 0; if (w) H.n = hold; H.w = N.first ? w : H.w + (w - H.w) * (1 - Math.exp(-(k === 'R' && N.th && N.th.w > 0.5 ? 55 : 16) * dt)); });      // 丟出去的那一刻，手指馬上放開

    // ---- 腳 → 骨盆 → 上半身 ----
    N.swc = sw1 && dt > 0; feet(m, N, O, cl);
    N.yq.setFromAxisAngle(YAX, O.yaw); QA.setFromEuler(EU.set(O.tx, 0, O.tz, 'YXZ')).premultiply(N.yq);
    var b = B.pelvis; b.rotation.set(O.pp, O.pw, O.pr, 'YXZ'); b.quaternion.premultiply(QA); AP.set(O.px, O.py, O.pz).applyQuaternion(N.yq); b.position.add(AP);
    fk(ORG, IDQ, b, S.pelvis.p, S.pelvis.q); var drop = dropFor(S.pelvis.p, S.pelvis.q); b.position.y -= drop; S.pelvis.p.y -= drop;
    B.spine.rotation.set(O.sp, O.sw, O.sr, 'YXZ'); B.chest.rotation.set(O.cp, O.cw, O.cr, 'YXZ'); fk(S.pelvis.p, S.pelvis.q, B.spine, S.spine.p, S.spine.q); fk(S.spine.p, S.spine.q, B.chest, S.chest.p, S.chest.q);
    solveLeg(B, 0, S.pelvis.p, S.pelvis.q, LT[0]); solveLeg(B, 1, S.pelvis.p, S.pelvis.q, LT[1]);

    // ---- 肚子（在世界座標裡算加速度）；球與手要讓開它，所以先算 ----
    QB.copy(inst.group.quaternion); var wp = function (v, out) { return out.copy(v).applyQuaternion(QB).addScaledVector(inst.group.position, 1 / sz); }, gh = QC, first = N.first;
    if (d.belly !== undefined && d.belly !== N.belD) { N.shake += SG.clamp((d.belly || 0) - (N.belD || 0), 0, 3); N.belD = d.belly; }
    fk(S.spine.p, S.spine.q, B.belly, S.belly.p, S.belly.q); wp(S.belly.p, HANDW); gh.copy(QB).multiply(S.spine.q);
    if (!N.bel.x) N.bel.x = [0, 0, 0, 0, 0, 0]; if (N.shake > 0.5 && dt > 0) { N.bel.x[3] -= 0.85 * Math.min(2, N.shake); N.bel.x[5] += 0.35 * Math.min(2, N.shake); N.shake = 0; }
    var e = jiggle(N.bel, HANDW, gh, dt, first, 2.5, 0.15, 1.05, 0.085, 0), bl = O.bel; b = B.belly; b.position.add(e); b.rotation.set(-1.5 * e.y, 1.6 * e.x, -0.7 * e.x); b.scale.set(1 + 0.05 * bl - 0.8 * e.y, 1 + 0.035 * bl + 1.0 * e.y, 1 + 0.10 * bl + 0.9 * e.z - 0.4 * e.y);
    fk(S.spine.p, S.spine.q, B.belly, S.belly.p, S.belly.q); BSC.copy(B.belly.scale);

    // ---- 球（決定手要去哪裡） ----
    ballsUpdate(B, m, N, O, d, cl, inst);

    // ---- 看哪裡：頭轉一部分，眼睛先到 ----
    var ly = 0, lp = 0, lk = 0, hx = 0; fk(S.chest.p, S.chest.q, B.neck, S.neck.p, S.neck.q); 
    if (d.look) { AP.copy(d.look).sub(inst.group.position).applyQuaternion(QI.copy(inst.group.quaternion).invert()).multiplyScalar(1 / sz); lk = (d.lookK === undefined ? 1 : d.lookK) * O.lk; }
    else if (d === FIELD && !dead) {
      var c = SG.cam.position, gl = N.J.on && key !== 'spin' ? sm(0.35, 0.75, Math.sin(N.t * 0.62 + N.seed * 9)) : 1; AP.set(c.x, c.y, c.z).sub(inst.group.position).applyQuaternion(QI.copy(inst.group.quaternion).invert()).multiplyScalar(1 / sz); lk = 0.95 * O.lk; if (m.y > 200) { AP.set(1.0, 1.95, 3.4); gl = 1; }      // 高空＝正在拍頭像：看著鏡頭，不要低頭找遊戲的相機
      N.watch = (N.watch || 0) + ((N.J.on && N.J.star && key !== 'spin' ? 1 : 0) - (N.watch || 0)) * (1 - Math.exp(-9 * dt)); if (N.J.on && N.J.star) (N.star || (N.star = new V3())).copy(N.J.star); if (N.watch > 0.01 && N.star) gl *= 1 - N.watch;
      if (N.top && gl < 1 && key !== 'spin') { AV.set(0.25 * N.top.x, 2.30, 0.95); if (N.watch > 0.01) AV.lerp(HANDW.set(0.6 * N.star.x, SG.clamp(N.star.y + 0.05, 1.7, 3.6), 0.95), N.watch); AP.lerp(AV, 1 - gl); O.smi = lerp(O.smi, O.smi * 0.6, 1 - gl); O.hp += 0.02; if (gl > 0.6 && !(N.J.panic > 0.1)) { O.smi = lerp(O.smi, 1.05, (gl - 0.6) * 2.5); O.jaw = lerp(O.jaw, 0.22, (gl - 0.6) * 2.5); } }
    }
    if (lk > 0.01) { AV.copy(AP).sub(S.neck.p); AV.y -= 0.20; AV.applyQuaternion(QI.copy(S.chest.q).invert()); ly = Math.atan2(AV.x, AV.z); lp = Math.atan2(-AV.y, Math.hypot(AV.x, AV.z)); if (Math.abs(ly) > 2.4) ly = 0; ly = SG.clamp(ly, -1.15, 1.15); lp = SG.clamp(lp, -0.85, 0.85); }
    var l = N.look, hw = O.hw * (1 - 0.5 * c01(lk)) + ly * lk * 0.80, hpT = O.hp * (1 - 0.35 * c01(lk)) + lp * lk * 0.80; if (N.first || dt <= 0) { if (N.first) { l[0] = ly * lk; l[2] = lp * lk; l[1] = l[3] = 0; } } else { spring(l, 0, ly * lk, 11, 0.85, dt); spring(l, 2, lp * lk, 11, 0.85, dt); }
    hw = O.hw * (1 - 0.4 * c01(lk)) + l[0] * 0.80; var hpp = O.hp * (1 - 0.25 * c01(lk)) + l[2] * 0.80, dizzy = d.dizzy || 0;
    B.neck.rotation.set(0.35 * hpp, 0.40 * hw, 0.40 * O.hr, 'YXZ'); B.head.rotation.set(0.65 * hpp, 0.60 * hw, 0.60 * O.hr - 0.10 * hw, 'YXZ'); B.head.position.z += 0.02 * sm(0, 0.6, hpp);
    fk(S.chest.p, S.chest.q, B.neck, S.neck.p, S.neck.q); fk(S.neck.p, S.neck.q, B.head, S.head.p, S.head.q); chinUp(B, O.jaw);
    // 眼睛：剩下的角度
    N.jt -= dt; if (N.jt < 0) { N.n++; N.jt = 0.3 + 1.1 * hsh(N.n * 1.7); N.jx = (hsh(N.n * 3.1) - 0.5) * 0.10; N.jy = (hsh(N.n * 5.3) - 0.5) * 0.06; }
    LK.x = LK.y = 0; if (lk > 0.01) { AV.copy(AP).sub(S.head.p); AV.y -= 0.12; AV.applyQuaternion(QI.copy(S.head.q).invert()); LK.x = SG.clamp(Math.atan2(AV.x, AV.z), -0.6, 0.6) * c01(lk * 1.4); LK.y = SG.clamp(Math.atan2(-AV.y, Math.hypot(AV.x, AV.z)), -0.45, 0.5) * c01(lk * 1.4); }

    // ---- 手 ----
    N.grp = inst.group; N.sz = sz; solveArm(B, 'L', O, N); solveArm(B, 'R', O, N);

    // ---- 其他會晃的：下巴、荷葉領、頭髮、帽子、袋子 ----
    QB.copy(inst.group.quaternion);
    wp(S.head.p, HANDW); gh.copy(QB).multiply(S.head.q); e = jiggle(N.chin, HANDW, gh, dt, first, 4.2, 0.20, 0.9, 0.018, 0); B.chin2.position.addScaledVector(e, 1); N.chinY = e.y * 10; N.ckY = e.y * 0.5;
    for (i = 0; i < 2; i++) { k = i ? 'R' : 'L'; e = jiggle(N.hr[i], HANDW, gh, dt, first, 3.6, 0.22, 1.0, 0.045, 0); B['hr' + k].position.addScaledVector(e, 0.7); B['hr' + k].rotation.set(e.z * 5, 0, -e.y * 5 * (i ? 1 : -1)); }
    wp(S.chest.p, HANDW); gh.copy(QB).multiply(S.chest.q); ['F', 'B', 'S', 'D'].forEach(function (k, i) { e = jiggle(N.rf[i], HANDW, gh, dt, first, 3.4 + 0.25 * i, 0.20, 1.1, 0.055, 0); b = B['rf' + k]; b.position.addScaledVector(e, 1); if (k === 'F') b.rotation.x = -2.2 * e.y + 0.12 * sm(0.10, 0.6, hpp); else if (k === 'B') b.rotation.x = 2.2 * e.y; else b.rotation.z = (k === 'S' ? -2.2 : 2.2) * e.y; }); collar(B);
    // 袋子：掛在皮帶上的鐘擺（拿在手上的是 darts.js 的那一個）
    wp(S.pelvis.p, HANDW); gh.copy(QB).multiply(S.pelvis.q); e = jiggle(N.pou, HANDW, gh, dt, first, 1.7, 0.18, 1.0, 0.10, 0); b = B.pouch; EU.setFromQuaternion(S.pelvis.q, 'YXZ'); pouchHang(B, b, -EU.x * 0.6 - e.z * 2.2, -EU.z * 0.6 + e.x * 2.2);
    if (d.bag === 0) b.scale.setScalar(0.0001);
    // 帽子：坐在頭上、拿在左手、被震得跳起來
    b = B.hat; e = jiggle(N.hat, wp(S.head.p, HANDW), gh.copy(QB).multiply(S.head.q), dt, first, 5.0, 0.25, 0.5, 0.02, 0); b.position.y += Math.max(0, e.y) + O.hy; b.rotation.set(e.z * 3, 0, -e.x * 3);
    if (O.hk > 0.5) { var H = HANDS.L, hn = c01(O.hn); QA.copy(H.q).multiply(QT.copy(HATM.q).slerp(HATM2.q, hn)); AP.copy(hn < 0.5 ? HATM.p : HATM2.p).applyQuaternion(H.q).add(H.p); if (hn > 0 && hn < 1) hatToss(hn); AP.sub(S.head.p).applyQuaternion(QI.copy(S.head.q).invert()); b.position.copy(AP); b.quaternion.copy(QI.multiply(QA)); }
    if (dead && N.ct > 1.98) hatFly(B, N);
    if (d.hat === 0) b.scale.setScalar(0.0001);
    face(B, O, N, LK);
    N.first = false;
  }
  /* 袋子掛在皮帶上晃：支點是皮帶，不是袋口。只能往外盪；大腿頂過來就被推開，盪回來就靠在大腿上 */
  var PHV = av(PHK), PV0 = av(POU).sub(PHV), PHL = PHV.clone().sub(av(PV)), PSM = [[-0.09, 0.052], [-0.17, 0.052]].map(function (q) { return new V3(PDIR[0] * 0.424, POU[1] + q[0], PDIR[2] * 0.424).sub(PHV); }), PHQ = new Q4(), PHP = new V3(), PHA = new V3(), PHB = new V3(), PT = new V3(-PDIR[2], 0, PDIR[0]), PD = av(PDIR), PD0 = null;
  function thighGap(h, x) {                                  // 袋子上的一點到大腿骨（髖→膝）的距離
    PHB.set(0, -1, 0); PHB.copy(LEGV).applyQuaternion(h.quaternion); PHA.copy(x).sub(h.position); var l = LEGV.length(), t = SG.clamp(PHA.dot(PHB) / (l * l), 0, 1); return PHA.addScaledVector(PHB, -t).length();
  }
  var LEGV = av(KN).sub(av(HIP)), HIPL = av(HIP).sub(av(PV));
  function pouchHang(B, b, fore, out) {
    var i, h = B.hipR, need = 0, g; if (!PD0) { var h0 = { quaternion: new Q4(), position: HIPL }; PD0 = PSM.map(function (v) { return thighGap(h0, PHP.copy(PHL).add(v)); }); }
    for (i = 0; i < 2; i++) { g = PD0[i] - thighGap(h, PHP.copy(PHL).add(PSM[i])); need = Math.max(need, g / -PSM[i].y); }
    fore = SG.clamp(fore, -0.30, 0.30); g = SG.clamp(out, -0.2, 0.40) - need; g = need + (g > 0.06 ? g : 0.06 * Math.exp((g - 0.06) / 0.06)); g = Math.min(g, 0.62);
    PHQ.setFromAxisAngle(PT, g); b.quaternion.setFromAxisAngle(PD, fore).premultiply(PHQ); b.position.add(PHP.copy(PV0).applyQuaternion(b.quaternion).sub(PV0));
  }
  /* 倒下時的帽子：坐下的那一刻飛起來 → 在空中翻一圈半 → 慢慢飄下來蓋在臉上 */
  var HF0 = new V3(), HF1 = new V3(), HFQ = new Q4();
  function hatFly(B, N) {
    var t0 = 2.10, t1 = C.die.at.hat, u = c01((N.ct - t0) / (t1 - t0)), b = B.hat; if (u <= 0) return;
    if (N.hat0t !== N.owner) { N.hat0t = N.owner; N.hat0 = b.position.clone().applyQuaternion(S.head.q).add(S.head.p); }
    HF1.set(0, 0.085, 0.175).applyQuaternion(S.head.q).add(S.head.p); HF0.lerpVectors(N.hat0, HF1, sm(0.05, 1, u)); HF0.y += 1.15 * 4 * u * (1 - u) * (1 - 0.25 * u);
    QA.copy(S.head.q).multiply(QB.setFromEuler(EU.set(1.48, 0.0, 0.10, 'YXZ'))); HFQ.setFromAxisAngle(XAX, -TAU * 1.0 * (1 - sm(0, 0.92, u))).premultiply(IDQ); QA.multiply(HFQ);
    if (u >= 1) { var q = N.ct - t1; HF0.y += 0.02 * Math.exp(-q * 9) * Math.abs(Math.cos(q * 20)); }
    b.position.copy(HF0).sub(S.head.p).applyQuaternion(QI.copy(S.head.q).invert()); b.quaternion.copy(QI.multiply(QA));
  }

  /* ==================================================================== 掛點 ==================================================================== */
  var PIN = { f: 0.1335, t: 0.0270, n: 0.0732 }, MUGP = { f: 0.088, t: 0.0, n: 0.040 };        // 拇指與食指捏住的那一點、握把中心（手的座標）
  function handPt(q) { return sub(hp(q.f, q.t, q.n), WR); }
  function anchors() {
    var a = {}, H = add(HC, [0, 0, 0]), hd = [0, 1.560, -0.012], X = mir; ['L', 'R'].forEach(function (k, i) {
      var s = i ? 1 : -1; a['hand' + k] = ['ha' + k, X(handPt({ f: 0.075, t: 0, n: 0.035 }), s)]; a['pinch' + k] = ['ha' + k, X(handPt(PIN), s)]; a['eye' + k] = ['ey' + k, [0, 0, ER]]; a['foot' + k] = ['ft' + k, [0, -AN[1], 0.12]];
    });
    a.mouth = ['head', sub(add(H, [0, MY, 0.105]), hd)]; a.nose = ['head', sub(add(H, add(NOSE, [0, 0, NR])), hd)]; a.head = ['head', sub(H, hd)]; a.hat = ['hat', [0, 0, 0]]; a.belly = ['belly', sub([0, BC[1], BC[2] + BR[2]], [0, 0.985, 0.020])]; a.pouch = ['pouch', [0, 0, 0]];
    return a;
  }
  /* 手上道具的座標系（世界）：dart：原點 = 捏住的點、−z = 飛鏢尖端朝向、+y = 上；mug：原點 = 握把中心、+y = 杯口、−z = 手指尖的方向（杯身在這一側） */
  var GM = new THREE.Matrix4(), gX = new V3(), gY = new V3(), gZ = new V3();
  function grip(inst, k, out, kind) {
    var s = k === 'L' ? -1 : 1, N = inst.nerve, mug = (kind || (N && N.d && N.d.hold)) === 'mug', F = gX.fromArray(mir(HF, s)).clone(), T = gY.fromArray(mir(HT, s)).clone(), Nn = gZ.fromArray(mir(HN, s)).clone(), o = handPt(mug ? MUGP : PIN);
    if (mug) { gY.copy(T); gZ.copy(F).negate(); } else { gZ.copy(F).multiplyScalar(-DGA).addScaledVector(T, DGB); gY.copy(F).multiplyScalar(DGB).addScaledVector(T, DGA); }
    gX.crossVectors(gY, gZ); GM.makeBasis(gX, gY, gZ).setPosition(s * o[0], o[1], o[2]); out.multiplyMatrices(inst.bones['ha' + k].matrixWorld, GM);
    // 去掉縮放
    var e = out.elements; for (var c = 0; c < 3; c++) { var L = Math.hypot(e[c * 4], e[c * 4 + 1], e[c * 4 + 2]) || 1; e[c * 4] /= L; e[c * 4 + 1] /= L; e[c * 4 + 2] /= L; }
    return out;
  }

  var HIT = [['belly', 0.52, [0, 0, 0.10]], ['chest', 0.42, [0, 0.08, 0.02]], ['head', 0.24, [0, 0.12, 0.02]], ['pelvis', 0.42, [0, -0.06, 0]], ['knL', 0.20, [0, -0.08, 0]], ['knR', 0.20, [0, -0.08, 0]], ['elL', 0.17, [0, -0.08, 0.05]], ['elR', 0.17, [0, -0.08, 0.05]]];
  var def = kit.define('clown', {
    height: 2.05, hit: HIT, anchors: {}, clips: {}, grip: grip,
    walkStride: 0.74,                                                             // 模型尺寸、一個步態週期（兩步）走幾公尺；stride（場上的世界座標）照設定的 size 算，見最下面
    faceCam: 0.42, mass: 2.4, margin: 2.2, meander: 0.35, zBand: [0.10, 0.70], dieDur: 3.6, actEvery: [8, 13], actDur: (4.4 + 0.9) / JTS, actHit: 0.64,
    build: function () { def.model = assemble(def.tm = {}); def.anchors = anchors(); },
    spawn: function () { var inst = kit.instance(def.model, MATOPT); skinHook(inst.mesh.material); return inst; },
    /* 體重大：起步、停步慢慢來 */
    move: function (m, dt) {
      var D = m.data, k = D.mk === undefined ? 1 : D.mk, v = D.mkV || 0, w = 6.5;
      if (dt > 0) { dt = Math.min(dt, 0.05); v += ((m.act ? 0 : 1) - k) * w * w * dt; v /= 1 + 2 * w * dt; k = c01(k + v * dt); }
      D.mk = m.moveK = k; D.mkV = v; m.y = 0;
    },
    animate: animate
  });
  Object.defineProperty(def, 'stride', { get: function () { var t = SG.TYPE_BY_KEY && SG.TYPE_BY_KEY.clown; return def.walkStride * ((t && t.size) || 1.6); } });       // 設定裡把牠放大、縮小時，步幅跟著變，腳才不會滑
  Object.keys(C).forEach(function (k) { def.clips[k] = { dur: C[k].dur, loop: !!C[k].loop, at: C[k].at }; });
})();
