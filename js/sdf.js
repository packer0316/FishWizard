/* SDF 雕塑系統：寫實怪物的身體都是「雕」出來的。平常讀預先烤好的結果（assets/pack_sculpt.js），沒有對應的才在載入時現場雕。
 *
 *   1. 用有號距離場（SDF）的基本形體拼出身體：圓錐膠囊（四肢、肌肉、樹枝）、橢球、圓角方塊、圓環，
 *      部件之間用平滑聯集（smin）融合，所以肩膀、手肘、樹根分岔處都是連續的有機曲面，看不到拼接縫。
 *      部件可以挖空（眼窩、嘴、兜帽內部），也可以加位移（樹皮的溝紋、布料的皺褶、肌肉的起伏）。
 *   2. Surface Nets 把距離場轉成網格：粗格點先篩掉離表面很遠的區塊，只在表面附近細算；
 *      頂點再沿梯度投影回真正的表面，法線取距離場的梯度（平滑、沒有面片感）。
 *   3. 每個頂點用距離場算環境遮蔽（腋下、兜帽裡、樹皮溝縫自然變暗），
 *      並依「離哪些部件最近」自動算出骨骼權重（最多 4 根）與材質（顏色、粗糙、金屬、自發光、細節貼圖）。
 *   4. 產生 THREE.SkinnedMesh 用的幾何；每隻怪物各有一副骨架，動畫由程式逐幀轉動骨頭。
 *
 * 座標：模型空間 y 向上、腳底 y = 0、+z 是正面；單位是公尺。 */
(function () {
  'use strict';
  var SG = window.SG;
  var LOD = parseFloat((location.search.match(/[?&]lod=([\d.]+)/) || [])[1]) || (SG.CFG && SG.CFG.meshLod) || 1;

  /* ---------- 3D Simplex 雜訊（Stefan Gustavson 的公開實作） ---------- */
  var grad3 = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1];
  var perm = new Uint8Array(512), pm12 = new Uint8Array(512);
  (function () {
    var r = SG.rng(1337), p = [];
    for (var i = 0; i < 256; i++) p[i] = i;
    for (i = 255; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = p[i]; p[i] = p[j]; p[j] = t; }
    for (i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm12[i] = perm[i] % 12; }
  })();
  var F3 = 1 / 3, G3 = 1 / 6;
  function noise3(x, y, z) {
    var s = (x + y + z) * F3, i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
    var t = (i + j + k) * G3, x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
    var i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; } else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; } else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; } else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; } else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    var x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3, x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    var x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
    var ii = i & 255, jj = j & 255, kk = k & 255, n = 0, t0, g;
    t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0; if (t0 > 0) { g = pm12[ii + perm[jj + perm[kk]]] * 3; t0 *= t0; n += t0 * t0 * (grad3[g] * x0 + grad3[g + 1] * y0 + grad3[g + 2] * z0); }
    t0 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1; if (t0 > 0) { g = pm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3; t0 *= t0; n += t0 * t0 * (grad3[g] * x1 + grad3[g + 1] * y1 + grad3[g + 2] * z1); }
    t0 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2; if (t0 > 0) { g = pm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3; t0 *= t0; n += t0 * t0 * (grad3[g] * x2 + grad3[g + 1] * y2 + grad3[g + 2] * z2); }
    t0 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3; if (t0 > 0) { g = pm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3; t0 *= t0; n += t0 * t0 * (grad3[g] * x3 + grad3[g + 1] * y3 + grad3[g + 2] * z3); }
    return 32 * n;
  }
  function fbm3(x, y, z, oct) { var s = 0, a = 0.5, f = 1; for (var i = 0; i < (oct || 4); i++) { s += a * noise3(x * f, y * f, z * f); a *= 0.5; f *= 2.03; } return s; }

  /* ---------- 旋轉：歐拉角（先 x、再 y、再 z）→ 3x3（列優先，局部 → 模型） ---------- */
  function euler(rx, ry, rz) {
    var cx = Math.cos(rx || 0), sx = Math.sin(rx || 0), cy = Math.cos(ry || 0), sy = Math.sin(ry || 0), cz = Math.cos(rz || 0), sz = Math.sin(rz || 0);
    // R = Rz * Ry * Rx
    return [
      cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
      sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
      -sy, cy * sx, cy * cx
    ];
  }

  /* ---------- 基本形體：d(x, y, z) 回傳有號距離；bb = 包圍盒 ---------- */
  var P = {};
  P.sphere = function (c, r) {
    return { d: function (x, y, z) { x -= c[0]; y -= c[1]; z -= c[2]; return Math.sqrt(x * x + y * y + z * z) - r; },
      bb: [c[0] - r, c[1] - r, c[2] - r, c[0] + r, c[1] + r, c[2] + r] };
  };
  /* 橢球（iq 的近似距離）；rot = 歐拉角（選填） */
  P.ellipsoid = function (c, r, rot) {
    var M = rot ? euler(rot[0], rot[1], rot[2]) : null, rx = r[0], ry = r[1], rz = r[2];
    var R = Math.max(rx, ry, rz);
    return { d: function (x, y, z) {
      x -= c[0]; y -= c[1]; z -= c[2];
      if (M) { var a = M[0] * x + M[3] * y + M[6] * z, b = M[1] * x + M[4] * y + M[7] * z, e = M[2] * x + M[5] * y + M[8] * z; x = a; y = b; z = e; }
      var px = x / rx, py = y / ry, pz = z / rz, k0 = Math.sqrt(px * px + py * py + pz * pz);
      var qx = px / rx, qy = py / ry, qz = pz / rz, k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    }, bb: [c[0] - R, c[1] - R, c[2] - R, c[0] + R, c[1] + R, c[2] + R] };
  };
  /* 圓錐膠囊：a 端半徑 ra、b 端半徑 rb（iq sdRoundCone）。四肢、手指、樹枝、尾巴都用它 */
  P.cone = function (a, b, ra, rb) {
    var bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
    var l2 = bax * bax + bay * bay + baz * baz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
    var R = Math.max(ra, rb);
    return { d: function (x, y, z) {
      var pax = x - a[0], pay = y - a[1], paz = z - a[2];
      var yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
      var qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
      var x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
      var k = (rr > 0 ? 1 : rr < 0 ? -1 : 0) * rr * rr * x2;
      if ((zz > 0 ? 1 : -1) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
      if ((yy > 0 ? 1 : -1) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
    }, bb: [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R] };
  };
  /* 圓角方塊：h = 半尺寸，rad = 圓角；rot = 歐拉角 */
  P.box = function (c, h, rad, rot) {
    var M = rot ? euler(rot[0], rot[1], rot[2]) : null, hx = h[0] - rad, hy = h[1] - rad, hz = h[2] - rad;
    var R = Math.sqrt(h[0] * h[0] + h[1] * h[1] + h[2] * h[2]);
    return { d: function (x, y, z) {
      x -= c[0]; y -= c[1]; z -= c[2];
      if (M) { var a = M[0] * x + M[3] * y + M[6] * z, b = M[1] * x + M[4] * y + M[7] * z, e = M[2] * x + M[5] * y + M[8] * z; x = a; y = b; z = e; }
      var qx = Math.abs(x) - hx, qy = Math.abs(y) - hy, qz = Math.abs(z) - hz;
      var ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - rad;
    }, bb: [c[0] - R, c[1] - R, c[2] - R, c[0] + R, c[1] + R, c[2] + R] };
  };
  /* 圓環：躺在局部 xz 平面，大半徑 Rr、管半徑 r */
  P.torus = function (c, Rr, r, rot) {
    var M = rot ? euler(rot[0], rot[1], rot[2]) : null, R = Rr + r;
    return { d: function (x, y, z) {
      x -= c[0]; y -= c[1]; z -= c[2];
      if (M) { var a = M[0] * x + M[3] * y + M[6] * z, b = M[1] * x + M[4] * y + M[7] * z, e = M[2] * x + M[5] * y + M[8] * z; x = a; y = b; z = e; }
      var q = Math.sqrt(x * x + z * z) - Rr;
      return Math.sqrt(q * q + y * y) - r;
    }, bb: [c[0] - R, c[1] - R, c[2] - R, c[0] + R, c[1] + R, c[2] + R] };
  };
  /* 沿折線的一串圓錐膠囊（尾巴、脖子、樹根）：pts = [[x,y,z,r], ...] */
  P.chain = function (pts) {
    var segs = [];
    for (var i = 0; i < pts.length - 1; i++) segs.push(P.cone(pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]));
    var bb = segs[0].bb.slice();
    segs.forEach(function (s) { for (var k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], s.bb[k]); bb[k + 3] = Math.max(bb[k + 3], s.bb[k + 3]); } });
    return { d: function (x, y, z) { var d = 1e9; for (var i = 0; i < segs.length; i++) { var v = segs[i].d(x, y, z); if (v < d) d = v; } return d; }, bb: bb };
  };

  function smin(a, b, k) { if (k <= 0) return a < b ? a : b; var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  function smax(a, b, k) { return -smin(-a, -b, k); }

  /* ====================================================================
   * 模型
   * ==================================================================== */
  function Model(o) {
    o = o || {};
    this.cell = (o.cell || 0.03) * (o.fixed ? 1 : LOD);   // 網格解析度（公尺）；LOD = 全域的粗細倍率（?lod=，預設 CFG.meshLod）
    this.soft = o.soft || 0.06;            // 骨骼權重的柔和程度（越大，關節處的過渡越寬）
    this.matSoft = o.matSoft || 0.012;     // 材質交界的柔和程度
    this.aoScale = o.aoScale || 0.12;      // 環境遮蔽的取樣距離
    this.aoAmt = o.aoAmt !== undefined ? o.aoAmt : 1;
    this.dispMax = o.dispMax || 0.02;
    this.parts = []; this.bones = []; this.boneIdx = {}; this.mats = []; this.matIdx = {};
  }
  /* 骨頭：name、父骨名稱（根骨給 null）、靜止姿勢的關節位置（模型座標） */
  Model.prototype.bone = function (name, parent, pos) {
    this.boneIdx[name] = this.bones.length;
    this.bones.push({ name: name, parent: parent === null ? -1 : this.boneIdx[parent], pos: pos.slice() });
    return this;
  };
  /* 材質：color（十六進位或線性 [r,g,b]）、rough、metal、emis（自發光倍數）、det（0 無、1 細節貼圖 A、2 細節貼圖 B）、amt（細節強度）、sheen（布料邊緣柔光） */
  Model.prototype.mat = function (name, m) {
    var c = typeof m.color === 'number' ? SG.lin(m.color) : m.color;
    this.matIdx[name] = this.mats.length;
    this.mats.push({ color: c, rough: m.rough !== undefined ? m.rough : 0.8, metal: m.metal || 0, emis: m.emis || 0, det: m.det || 0, amt: m.amt !== undefined ? m.amt : 1, sheen: m.sheen || 0 });
    return this;
  };
  /* 部件：o = { bone, mat, k（與之前部件的平滑融合半徑）, sub（挖空）, disp(x,y,z)（往外的位移）, color(x,y,z,out)（覆寫顏色）, soft（這個部件的骨骼權重柔和度） } */
  Model.prototype.add = function (prim, o) {
    o = o || {};
    this.parts.push({ prim: prim, bone: o.bone !== undefined ? this.boneIdx[o.bone] : 0, mat: o.mat !== undefined ? this.matIdx[o.mat] : -1,
      k: o.k || 0, sub: !!o.sub, disp: o.disp || null, color: o.color || null, soft: o.soft || 0, w: o.w !== undefined ? o.w : 1, noSkin: !!o.noSkin });
    return this;
  };

  /* 距離場。this.cand = 只算這些部件（附近的部件清單，大幅加速）；沒有就全部算 */
  Model.prototype.dist = function (x, y, z) {
    var ps = this.parts, L = this.cand, n = L ? L.length : ps.length, d = 1e9, first = true;
    for (var i = 0; i < n; i++) {
      var p = ps[L ? L[i] : i], v = p.prim.d(x, y, z);
      if (p.disp) v -= p.disp(x, y, z);
      if (p.sub) d = smax(d, -v, p.k);
      else if (first) { d = v; first = false; }
      else d = smin(d, v, p.k);
    }
    return d;
  };

  /* 包圍盒與點 (x,y,z) 的距離在 r 以內的部件 → out */
  Model.prototype.near = function (x, y, z, r, out) {
    var ps = this.parts; out.length = 0;
    for (var i = 0; i < ps.length; i++) {
      var b = ps[i].prim.bb;
      var dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]);
      if (dx * dx + dy * dy + dz * dz <= r * r) out.push(i);
    }
    return out;
  };

  /* 頂點資料 → 幾何（現場雕的、烤好的都走這裡） */
  function finish(model, r) {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(r.nrm, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(r.col, 3));
    geo.setAttribute('aM', new THREE.BufferAttribute(r.aM, 4));
    geo.setAttribute('aD', new THREE.BufferAttribute(r.aD, 4));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(r.sIdx, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(r.sW, 4));
    geo.setIndex(new THREE.BufferAttribute(r.idx, 1));
    geo.computeBoundingSphere();
    model.geometry = geo;
    model.stats = { verts: r.pos.length / 3, tris: r.idx.length / 3, grid: r.grid };
  }

  /* 現場雕：把距離場轉成網格。很慢（全部怪物與道具合計約 4～5 秒），平常由下面的 build() 直接讀預先烤好的結果。
   * 改了這裡的演算法，指紋會全部不同，要重跑 node tools/bake_sculpts.js */
  Model.prototype.sculpt = function () {
    var self = this, h = this.cell, ps = this.parts;
    var maxK = 0; ps.forEach(function (p) { if (p.k > maxK) maxK = p.k; });
    var CAND = [];
    var bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    ps.forEach(function (p) { if (p.sub) return; for (var k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], p.prim.bb[k]); bb[k + 3] = Math.max(bb[k + 3], p.prim.bb[k + 3]); } });
    var pad = 2 * h + this.dispMax;
    for (var k = 0; k < 3; k++) { bb[k] -= pad; bb[k + 3] += pad; }
    var nx = Math.ceil((bb[3] - bb[0]) / h) + 1, ny = Math.ceil((bb[4] - bb[1]) / h) + 1, nz = Math.ceil((bb[5] - bb[2]) / h) + 1;
    var x0 = bb[0], y0 = bb[1], z0 = bb[2];
    var N = nx * ny * nz, val = new Float32Array(N);
    var IDX = function (i, j, k) { return i + nx * (j + ny * k); };

    // 1. 取樣距離場：先以 4x4x4 的區塊中心粗篩，遠離表面的區塊整塊填同一個值
    var B = 4, margin = B * h * 0.87 + 2 * h + this.dispMax;
    for (var bk = 0; bk < nz; bk += B) for (var bj = 0; bj < ny; bj += B) for (var bi = 0; bi < nx; bi += B) {
      var ei = Math.min(bi + B, nx), ej = Math.min(bj + B, ny), ek = Math.min(bk + B, nz);
      var bcx = x0 + (bi + (ei - bi - 1) * 0.5) * h, bcy = y0 + (bj + (ej - bj - 1) * 0.5) * h, bcz = z0 + (bk + (ek - bk - 1) * 0.5) * h;
      this.cand = this.near(bcx, bcy, bcz, margin * 2 + maxK + this.dispMax, CAND);
      var dc = CAND.length ? this.dist(bcx, bcy, bcz) : 1;
      var i, j, kk;
      if (Math.abs(dc) > margin) {
        for (kk = bk; kk < ek; kk++) for (j = bj; j < ej; j++) for (i = bi; i < ei; i++) val[IDX(i, j, kk)] = dc;
      } else {
        for (kk = bk; kk < ek; kk++) for (j = bj; j < ej; j++) for (i = bi; i < ei; i++) val[IDX(i, j, kk)] = this.dist(x0 + i * h, y0 + j * h, z0 + kk * h);
      }
    }

    // 2. Surface Nets：每個跨越表面的格子放一個頂點（各邊交點的平均）
    var cellV = new Int32Array(N).fill(-1), pos = [], cells = [];            // cells：每個頂點在哪一格（烤檔用它還原面，不用存索引）
    var EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    var cv = new Float32Array(8), cx = [0, 1, 0, 1, 0, 1, 0, 1], cy = [0, 0, 1, 1, 0, 0, 1, 1], cz = [0, 0, 0, 0, 1, 1, 1, 1];
    for (kk = 0; kk < nz - 1; kk++) for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var mask = 0;
      for (var c = 0; c < 8; c++) { cv[c] = val[IDX(i + cx[c], j + cy[c], kk + cz[c])]; if (cv[c] < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      var sx = 0, sy = 0, sz = 0, n = 0;
      for (var e = 0; e < 12; e++) {
        var a = EDGES[e][0], b = EDGES[e][1];
        if ((cv[a] < 0) === (cv[b] < 0)) continue;
        var t = cv[a] / (cv[a] - cv[b]);
        sx += cx[a] + (cx[b] - cx[a]) * t; sy += cy[a] + (cy[b] - cy[a]) * t; sz += cz[a] + (cz[b] - cz[a]) * t; n++;
      }
      cellV[IDX(i, j, kk)] = cells.length;
      cells.push(IDX(i, j, kk));
      pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (kk + sz / n) * h);
    }

    // 3. 頂點沿梯度投影回表面（兩次牛頓步），法線 = 梯度方向
    var nv = pos.length / 3, nrm = new Float32Array(nv * 3), g = [0, 0, 0], ep = h * 0.3;
    /* 四面體取樣：4 次就同時得到梯度方向（g）與該點的距離（4 個值的平均，回傳） */
    function grad(x, y, z) {
      var a = self.dist(x + ep, y - ep, z - ep), b = self.dist(x - ep, y - ep, z + ep);
      var c = self.dist(x - ep, y + ep, z - ep), d = self.dist(x + ep, y + ep, z + ep);
      var dx = a - b - c + d, dy = -a - b + c + d, dz = -a + b - c + d;
      var l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      g[0] = dx / l; g[1] = dy / l; g[2] = dz / l;
      return (a + b + c + d) * 0.25;
    }
    var vR = Math.max(this.aoScale, this.soft * 6, this.matSoft * 10) + 3 * h + maxK + this.dispMax;
    for (var v = 0; v < nv; v++) {
      var px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2];
      this.cand = this.near(px, py, pz, vR, CAND);
      for (var it = 0; it < 2; it++) {
        var dd = grad(px, py, pz);
        var st = Math.max(-h * 0.7, Math.min(h * 0.7, dd));
        px -= g[0] * st; py -= g[1] * st; pz -= g[2] * st;
      }
      pos[v * 3] = px; pos[v * 3 + 1] = py; pos[v * 3 + 2] = pz;
      grad(px, py, pz);
      nrm[v * 3] = g[0]; nrm[v * 3 + 1] = g[1]; nrm[v * 3 + 2] = g[2];
    }

    // 4. 面：每條跨越表面的格線，由共用它的 4 個格子組成一個四邊形；方向對齊梯度，對角線取短的那條
    var idx = [];
    function quad(a, b, c, d) {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      // 四邊形法線（對角線外積）與頂點法線比對方向
      var ax = pos[c * 3] - pos[a * 3], ay = pos[c * 3 + 1] - pos[a * 3 + 1], az = pos[c * 3 + 2] - pos[a * 3 + 2];
      var bx = pos[d * 3] - pos[b * 3], by = pos[d * 3 + 1] - pos[b * 3 + 1], bz = pos[d * 3 + 2] - pos[b * 3 + 2];
      var qx = ay * bz - az * by, qy = az * bx - ax * bz, qz = ax * by - ay * bx;
      var mx = nrm[a * 3] + nrm[b * 3] + nrm[c * 3] + nrm[d * 3], my = nrm[a * 3 + 1] + nrm[b * 3 + 1] + nrm[c * 3 + 1] + nrm[d * 3 + 1], mz = nrm[a * 3 + 2] + nrm[b * 3 + 2] + nrm[c * 3 + 2] + nrm[d * 3 + 2];
      if (qx * mx + qy * my + qz * mz < 0) { var tt = b; b = d; d = tt; }
      var l1 = ax * ax + ay * ay + az * az, l2 = bx * bx + by * by + bz * bz;
      if (l1 < l2) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d);
    }
    for (kk = 0; kk < nz; kk++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var s0 = val[IDX(i, j, kk)] < 0;
      if (i < nx - 1 && j > 0 && kk > 0 && s0 !== (val[IDX(i + 1, j, kk)] < 0))
        quad(cellV[IDX(i, j - 1, kk - 1)], cellV[IDX(i, j, kk - 1)], cellV[IDX(i, j, kk)], cellV[IDX(i, j - 1, kk)]);
      if (j < ny - 1 && i > 0 && kk > 0 && s0 !== (val[IDX(i, j + 1, kk)] < 0))
        quad(cellV[IDX(i - 1, j, kk - 1)], cellV[IDX(i, j, kk - 1)], cellV[IDX(i, j, kk)], cellV[IDX(i - 1, j, kk)]);
      if (kk < nz - 1 && i > 0 && j > 0 && s0 !== (val[IDX(i, j, kk + 1)] < 0))
        quad(cellV[IDX(i - 1, j - 1, kk)], cellV[IDX(i, j - 1, kk)], cellV[IDX(i, j, kk)], cellV[IDX(i - 1, j, kk)]);
    }

    // 5. 頂點屬性：環境遮蔽、骨骼權重、材質
    var col = new Float32Array(nv * 3), aM = new Float32Array(nv * 4), aD = new Float32Array(nv * 4);
    var sIdx = new Uint16Array(nv * 4), sW = new Float32Array(nv * 4);
    var np = ps.length, di = new Float32Array(np), bw = new Float32Array(this.bones.length), tmpC = [0, 0, 0];
    var aoS = this.aoScale, aoAmt = this.aoAmt, soft = this.soft, ms = this.matSoft, mats = this.mats;
    var LIST = [];
    for (v = 0; v < nv; v++) {
      px = pos[v * 3]; py = pos[v * 3 + 1]; pz = pos[v * 3 + 2];
      var nx_ = nrm[v * 3], ny_ = nrm[v * 3 + 1], nz_ = nrm[v * 3 + 2];
      this.cand = this.near(px, py, pz, vR, LIST);
      // 環境遮蔽：沿法線往外走幾步，看距離場是否「比走的距離還近」（附近有別的表面擋住）
      var occ = 0, wsum = 0;
      for (var s = 1; s <= 4; s++) {
        var stp = aoS * s / 4, dd2 = this.dist(px + nx_ * stp, py + ny_ * stp, pz + nz_ * stp);
        occ += (stp - Math.max(dd2, 0)) / stp / s; wsum += 1 / s;
      }
      var ao = Math.max(0.12, 1 - aoAmt * 1.25 * occ / wsum);
      // 各部件的距離（挖空的部件取絕對值：頂點在牠挖出來的面上時，牠才是最近的）
      var dmin = 1e9;
      di.fill(1e9);
      for (var q0 = 0; q0 < LIST.length; q0++) {
        var p = LIST[q0], pp = ps[p], dv = pp.prim.d(px, py, pz);
        if (pp.disp) dv -= pp.disp(px, py, pz);
        dv = Math.abs(dv);
        di[p] = dv; if (dv < dmin && !pp.noSkin) dmin = dv;
      }
      // 骨骼權重：依距離的指數衰減累加到各骨頭，取最大的 4 根
      bw.fill(0);
      for (p = 0; p < np; p++) { if (ps[p].noSkin) continue; var sf = ps[p].soft || soft; bw[ps[p].bone] += Math.exp(-(di[p] - dmin) / sf) * ps[p].w; }
      var top = [-1, -1, -1, -1], tw = [0, 0, 0, 0];
      for (var bi2 = 0; bi2 < bw.length; bi2++) {
        var w = bw[bi2]; if (w <= 1e-5) continue;
        for (var q = 0; q < 4; q++) if (w > tw[q]) { for (var r = 3; r > q; r--) { top[r] = top[r - 1]; tw[r] = tw[r - 1]; } top[q] = bi2; tw[q] = w; break; }
      }
      var tsum = tw[0] + tw[1] + tw[2] + tw[3] || 1;
      for (q = 0; q < 4; q++) { sIdx[v * 4 + q] = top[q] < 0 ? 0 : top[q]; sW[v * 4 + q] = tw[q] / tsum; }
      // 材質：同樣依距離加權，但交界更銳利
      var cr = 0, cg = 0, cb = 0, ro = 0, me = 0, em = 0, wa = 0, wb = 0, am = 0, sh = 0, ws = 0, dminM = 1e9;
      for (p = 0; p < np; p++) if (ps[p].mat >= 0 && di[p] < dminM) dminM = di[p];
      for (p = 0; p < np; p++) {
        pp = ps[p]; if (pp.mat < 0) continue;
        var wm = Math.exp(-(di[p] - dminM) / ms); if (wm < 1e-4) continue;
        var M = mats[pp.mat], C = M.color;
        if (pp.color) { pp.color(px, py, pz, tmpC); C = tmpC; }
        cr += C[0] * wm; cg += C[1] * wm; cb += C[2] * wm; ro += M.rough * wm; me += M.metal * wm; em += M.emis * wm;
        if (M.det === 1) wa += wm; else if (M.det === 2) wb += wm;
        am += M.amt * wm; sh += M.sheen * wm; ws += wm;
      }
      ws = ws || 1;
      col[v * 3] = cr / ws; col[v * 3 + 1] = cg / ws; col[v * 3 + 2] = cb / ws;
      aM[v * 4] = ro / ws; aM[v * 4 + 1] = me / ws; aM[v * 4 + 2] = em / ws; aM[v * 4 + 3] = sh / ws;
      aD[v * 4] = wa / ws; aD[v * 4 + 1] = wb / ws; aD[v * 4 + 2] = am / ws; aD[v * 4 + 3] = ao;
    }

    this.cand = null;
    finish(this, { pos: new Float32Array(pos), nrm: nrm, col: col, aM: aM, aD: aD, sIdx: sIdx, sW: sW,
      idx: nv > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), grid: [nx, ny, nz] });
    if (window.SG_SCULPT_REC) this.lattice = { cells: cells, org: [x0, y0, z0] };
    return this;
  };

  /* ====================================================================
   * 預先烤好的網格：assets/pack_sculpt.js（node tools/bake_sculpts.js 產生）
   *   用「形體的指紋」查表：參數、部件、骨頭、材質、位移與顏色函式、雕塑演算法本身，任何一樣改了指紋就不同，
   *   查不到就退回現場雕 —— 所以改了怪物忘了重烤，外形仍然是對的，只是載入變慢（主控台會提醒）。
   *   網址加 ?bake=0 = 不讀烘焙檔，全部現場雕（比較用）。?lod= 改了網格粗細，指紋不同，也會現場雕。
   * ==================================================================== */
  var bakeOn = !/[?&]bake=0/.test(location.search), missed = 0;
  var TXT = new Map();                                // 函式原始碼 → 雜湊（同一個函式只算一次）
  function Hash() { this.a = 0x811c9dc5 | 0; this.b = 0x1b873593 | 0; }
  Hash.prototype.int = function (v) { this.a = Math.imul(this.a ^ v, 0x01000193); this.a ^= this.a >>> 15; this.b = Math.imul(this.b ^ v, 0x5bd1e995); this.b ^= this.b >>> 13; };
  Hash.prototype.num = function (v) { this.int(Math.round(v * 1e6) | 0); };       // 取到小數第 6 位：各家瀏覽器的 sin、exp 最後幾個位元不一樣，不能影響指紋
  Hash.prototype.fn = function (f) {
    var h = TXT.get(f);
    if (h === undefined) {
      var s = f.toString().replace(/\s+/g, ' ');       // 換行格式（CRLF／LF）不影響
      h = 0x811c9dc5 | 0;
      for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
      TXT.set(f, h);
    }
    this.int(h);
  };
  Hash.prototype.hex = function () { return ('0000000' + (this.a >>> 0).toString(16)).slice(-8) + ('0000000' + (this.b >>> 0).toString(16)).slice(-8); };
  // 函式會用到外面的變數與共用函式，光看原始碼不夠：另外在部件的包圍盒裡取幾個點實際算一次
  var PROBE = [[0.5, 0.5, 0.5], [0.13, 0.81, 0.67], [0.87, 0.23, 0.91], [0.31, 0.07, 0.19], [0.71, 0.93, 0.37], [0.03, 0.43, 0.97], [0.59, 0.61, 0.05], [0.97, 0.37, 0.53]];
  Model.prototype.fingerprint = function () {
    var h = new Hash(), c = [0, 0, 0], k;
    [Model.prototype.sculpt, Model.prototype.dist, Model.prototype.near, smin, smax, noise3, fbm3].forEach(function (f) { h.fn(f); });
    [this.cell, this.soft, this.matSoft, this.aoScale, this.aoAmt, this.dispMax, this.parts.length, this.bones.length, this.mats.length].forEach(function (v) { h.num(v); });
    this.bones.forEach(function (b) { h.int(b.parent); for (k = 0; k < 3; k++) h.num(b.pos[k]); });
    this.mats.forEach(function (m) { for (k = 0; k < 3; k++) h.num(m.color[k]); h.num(m.rough); h.num(m.metal); h.num(m.emis); h.num(m.det); h.num(m.amt); h.num(m.sheen); });
    this.parts.forEach(function (p) {
      var b = p.prim.bb;
      for (k = 0; k < 6; k++) h.num(b[k]);
      h.int(p.bone); h.int(p.mat); h.num(p.k); h.int(p.sub ? 1 : 0); h.num(p.soft); h.num(p.w); h.int(p.noSkin ? 1 : 0);
      h.fn(p.prim.d);
      if (p.disp) h.fn(p.disp);
      if (p.color) h.fn(p.color);
      PROBE.forEach(function (q) {
        var x = b[0] + (b[3] - b[0]) * q[0], y = b[1] + (b[4] - b[1]) * q[1], z = b[2] + (b[5] - b[2]) * q[2];
        h.num(p.prim.d(x, y, z));
        if (p.disp) h.num(p.disp(x, y, z));
        if (p.color) { c[0] = c[1] = c[2] = 0; p.color(x, y, z, c); h.num(c[0]); h.num(c[1]); h.num(c[2]); }
      });
    });
    return h.hex();
  };

  /* 解開一個烤好的網格。編碼在 tools/bake_sculpts.js 的 encode，兩邊要一起改：
   *   n = 頂點數、t = 索引數、g = 取樣格點、o = 格點原點、h = 一格多大、d = 資料（base64）
   *   資料依序是 頂點所在的格子、面的旗標，再來是各通道：位置 3、法線 2（八面體投影）、顏色 3、aM 4、aD 4、骨頭編號 4、權重 4
   *   c = 每個通道 [最小值, 每一階的大小, 幾個位元組, 是否存差值]；只有 [最小值] = 整個通道都是同一個值，不佔資料
   *   多位元組的整數分開排：低位元組一整排、高位元組一整排（這樣 gzip 壓得最小） */
  function unpack(m) {
    var bin = atob(m.d), at = 0, n = m.n, h = m.h, nx = m.g[0], nxy = nx * m.g[1], v, k;
    function plane(bytes, delta) {
      var out = new Int32Array(n), last = 0, mask = bytes === 1 ? 255 : 65535, j, z;
      for (j = 0; j < bytes; j++) for (z = 0; z < n; z++) out[z] |= bin.charCodeAt(at++) << (8 * j);
      if (delta) for (z = 0; z < n; z++) { var d = out[z]; out[z] = last = (last + ((d >>> 1) ^ -(d & 1))) & mask; }      // 差值正負交錯編號，超出範圍就繞回來
      return out;
    }
    function fill(arr, size, first, chans) {
      for (var q = 0; q < chans; q++) {
        var c = m.c[first + q], lo = c[0], step = c[1], p = c.length > 1 ? plane(c[2], c[3]) : null;
        for (v = 0; v < n; v++) arr[v * size + q] = p ? lo + p[v] * step : lo;
      }
      return arr;
    }
    // 格子由小到大排，存的是跟前一個頂點隔幾格；放不下兩個位元組的（跨到下一大塊空白）另外列在 j
    var cells = plane(2, 0), flags = plane(2, 0), at0 = 0, jump = 0;
    for (v = 0; v < n; v++) { var gap = cells[v]; if (gap === 65535) gap = m.j[jump++]; cells[v] = at0 += gap; }
    var pos = fill(new Float32Array(n * 3), 3, 0, 3), oct = fill(new Float32Array(n * 2), 2, 3, 2), nrm = new Float32Array(n * 3);
    for (v = 0; v < n; v++) {
      var ce = cells[v];
      pos[v * 3] = m.o[0] + (ce % nx + pos[v * 3]) * h;               // 位置存的是「在格子裡的哪裡」
      pos[v * 3 + 1] = m.o[1] + (Math.floor(ce % nxy / nx) + pos[v * 3 + 1]) * h;
      pos[v * 3 + 2] = m.o[2] + (Math.floor(ce / nxy) + pos[v * 3 + 2]) * h;
      var x = oct[v * 2], y = oct[v * 2 + 1], z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) { var ox = x; x = (1 - Math.abs(y)) * (ox < 0 ? -1 : 1); y = (1 - Math.abs(ox)) * (y < 0 ? -1 : 1); }
      var l = Math.sqrt(x * x + y * y + z * z);
      nrm[v * 3] = x / l; nrm[v * 3 + 1] = y / l; nrm[v * 3 + 2] = z / l;
    }
    var col = fill(new Float32Array(n * 3), 3, 5, 3), aM = fill(new Float32Array(n * 4), 4, 8, 4), aD = fill(new Float32Array(n * 4), 4, 12, 4);
    var sIdx = fill(new Uint16Array(n * 4), 4, 16, 4), sW = fill(new Float32Array(n * 4), 4, 20, 4);
    for (v = 0; v < n; v++) {
      var s = sW[v * 4] + sW[v * 4 + 1] + sW[v * 4 + 2] + sW[v * 4 + 3];
      for (k = 0; k < 4; k++) sW[v * 4 + k] /= s;
    }
    /* 面：sculpt() 第 4 步的四邊形，第三個角一定是「自己這一格」的頂點，另外三個角是隔壁格。
     * 旗標每個軸（x、y、z）3 個位元：有沒有面、b 與 d 有沒有對調（朝向）、對角線切哪一邊。順序跟現場雕的一樣 */
    var at3 = new Int32Array(nxy * m.g[2]).fill(-1), idx = n > 65535 ? new Uint32Array(m.t) : new Uint16Array(m.t), w = 0;
    for (v = 0; v < n; v++) at3[cells[v]] = v;
    var U = [nx, 1, 1], V = [nxy, nxy, nx];                         // 每個軸的四邊形往回跨的兩個方向：a = 自己 - U - V、b = 自己 - V、d = 自己 - U
    for (v = 0; v < n; v++) for (k = 0; k < 3; k++) {
      var f = flags[v] >> (3 * k); if (!(f & 1)) continue;
      var me = cells[v], A = at3[me - U[k] - V[k]], B = at3[me - V[k]], D = at3[me - U[k]], tmp;
      if (f & 2) { tmp = B; B = D; D = tmp; }
      if (f & 4) { idx[w++] = A; idx[w++] = B; idx[w++] = v; idx[w++] = A; idx[w++] = v; idx[w++] = D; }
      else { idx[w++] = A; idx[w++] = B; idx[w++] = D; idx[w++] = B; idx[w++] = v; idx[w++] = D; }
    }
    return { pos: pos, nrm: nrm, col: col, aM: aM, aD: aD, sIdx: sIdx, sW: sW, idx: idx, grid: m.g };
  }

  /* 轉成網格 → this.geometry、this.stats。有烤好的就讀，沒有就現場雕 */
  Model.prototype.build = function () {
    var rec = window.SG_SCULPT_REC, pack = bakeOn && window.ASSETS && window.ASSETS.sculpt;      // SG_SCULPT_REC：烘焙工具用來收結果
    var key = pack || rec ? this.fingerprint() : '', m = pack && pack[key];
    if (m) finish(this, unpack(m));
    else {
      this.sculpt();
      if (pack && LOD === (SG.CFG && SG.CFG.meshLod)) {
        missed++;
        console.warn('[sdf] 有 ' + missed + ' 個模型沒有烤好的網格，改用現場雕（載入會變慢）。請執行 node tools/bake_sculpts.js');
      }
    }
    SG.SDF.built.push(key);
    if (rec) rec(key, this, !!m);
    return this;
  };

  /* ====================================================================
   * 薄片網格（翅膀、翼膜、披風下擺、葉片）：用 (u, v) 參數產生，屬性格式與雕塑網格相同，所以共用骨架與材質。
   *   fn(u, v, out) 寫入 out = { p: [x,y,z], bones: [[骨名, 權重], ...], mat: 材質名, ao }
   *   雙面：同一張網格再加一份反向的，法線朝外
   * ==================================================================== */
  Model.prototype.sheet = function (nu, nv, fn, o) {
    o = o || {};
    var self = this, P = [], C = [], AM = [], AD = [], SI = [], SW = [], I = [];
    var out = { p: [0, 0, 0], bones: null, mat: null, ao: 1, color: null }, grid = [];
    for (var j = 0; j <= nv; j++) for (var i = 0; i <= nu; i++) {
      out.bones = null; out.mat = null; out.ao = 1; out.color = null;
      fn(i / nu, j / nv, out);
      grid.push({ p: out.p.slice(), bones: out.bones, mat: out.mat, ao: out.ao, color: out.color ? out.color.slice() : null });
    }
    var W = nu + 1;
    function nrmAt(i, j) {
      var a = grid[j * W + Math.min(i + 1, nu)].p, b = grid[j * W + Math.max(i - 1, 0)].p;
      var c = grid[Math.min(j + 1, nv) * W + i].p, d = grid[Math.max(j - 1, 0) * W + i].p;
      var ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      return [nx / l, ny / l, nz / l];
    }
    var NR = [];
    for (var side = 0; side < (o.oneSided ? 1 : 2); side++) {
      var base = P.length / 3;
      for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
        var gp = grid[j * W + i], n = nrmAt(i, j), sgn = side ? -1 : 1;
        // 雙面的背面稍微往法線反方向偏移，避免 z-fighting
        P.push(gp.p[0] - n[0] * side * 0.002, gp.p[1] - n[1] * side * 0.002, gp.p[2] - n[2] * side * 0.002);
        NR.push(n[0] * sgn, n[1] * sgn, n[2] * sgn);
        var M = self.mats[self.matIdx[gp.mat]], col = gp.color || M.color;
        C.push(col[0], col[1], col[2]);
        AM.push(M.rough, M.metal, M.emis, M.sheen);
        AD.push(M.det === 1 ? 1 : 0, M.det === 2 ? 1 : 0, M.amt, gp.ao);
        var bs = gp.bones || [[o.bone || self.bones[0].name, 1]], tot = 0;
        for (var q = 0; q < 4; q++) tot += bs[q] ? bs[q][1] : 0;
        for (q = 0; q < 4; q++) { SI.push(bs[q] ? self.boneIdx[bs[q][0]] : 0); SW.push(bs[q] ? bs[q][1] / tot : 0); }
      }
      for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
        var a = base + j * W + i, b = a + 1, c = a + W, d = c + 1;
        if (side) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(NR, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    geo.setAttribute('aM', new THREE.Float32BufferAttribute(AM, 4));
    geo.setAttribute('aD', new THREE.Float32BufferAttribute(AD, 4));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    geo.setIndex(I);
    geo.computeBoundingSphere();
    (this.sheets = this.sheets || []).push({ geometry: geo, material: o.material || null });
    return geo;
  };

  /* ====================================================================
   * 實例：每隻怪物一副新骨架；幾何與材質程式共用
   *   回傳 { group, mesh, bones: {名稱: THREE.Bone}, rest: {名稱: Vector3}, list }
   * ==================================================================== */
  Model.prototype.instance = function (material, sheetMats) {
    var self = this, bones = [], byName = {}, rest = {};
    this.bones.forEach(function (b, i) {
      var bone = new THREE.Bone();
      bone.name = b.name;
      var pp = b.parent >= 0 ? self.bones[b.parent].pos : [0, 0, 0];
      bone.position.set(b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]);
      if (b.parent >= 0) bones[b.parent].add(bone);
      bones.push(bone); byName[b.name] = bone; rest[b.name] = bone.position.clone();
    });
    var group = new THREE.Group();
    var mesh = new THREE.SkinnedMesh(this.geometry, material);
    mesh.add(bones[0]);
    group.add(mesh);
    group.updateMatrixWorld(true);
    if (!this.boneInverses) {
      this.boneInverses = bones.map(function (b) { return new THREE.Matrix4().copy(b.matrixWorld).invert(); });
    }
    var skel = new THREE.Skeleton(bones, this.boneInverses.map(function (m) { return m.clone(); }));
    mesh.bind(skel, new THREE.Matrix4());
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    var extras = [];
    (this.sheets || []).forEach(function (s, i) {
      var m2 = new THREE.SkinnedMesh(s.geometry, (sheetMats && sheetMats[i]) || material);
      mesh.add(m2);
      m2.bind(skel, new THREE.Matrix4());
      m2.castShadow = true; m2.receiveShadow = true; m2.frustumCulled = false;
      extras.push(m2);
    });
    return { group: group, mesh: mesh, extras: extras, bones: byName, rest: rest, list: bones, skeleton: skel };
  };

  /* ====================================================================
   * 低面數版：assets/pack_slim.js（node tools/bake_slim.js 產生）。只存「保留哪些面」，頂點沿用原本的模型，所以檔案很小、不佔額外的顯示卡記憶體。
   *   有資料的怪物預設就用；網址加 ?low=0 = 用回原本的面數（比較用）。原本的模型改過、對不上時也會自動用回原本的，主控台會提醒。
   * ==================================================================== */
  var slimOn = !/[?&]low=0/.test(location.search);
  function geoHash(g) {
    var p = g.attributes.position.array, I = g.index.array, h = 0x811c9dc5 | 0, i;
    for (i = 0; i < p.length; i++) h = Math.imul(h ^ (Math.round(p[i] * 1e4) | 0), 0x01000193);
    for (i = 0; i < I.length; i += 7) h = Math.imul(h ^ I[i], 0x01000193);
    return (h >>> 0).toString(16);
  }
  /* geo → 面數少的那一份（只留用得到的頂點）；關掉了、沒有資料就原樣傳回 */
  function slim(geo, name, part) {
    var key = name + '.' + part, rec = window.SG_SLIM_REC, m = window.ASSETS && window.ASSETS.slim && window.ASSETS.slim[key];
    if (rec) rec(key, geo, geoHash(geo));
    if (!slimOn || !m) return geo;
    if (m.h !== geoHash(geo)) { if (bakeOn && LOD === (SG.CFG && SG.CFG.meshLod)) console.warn('[slim] ' + key + ' 的模型改過了，低面數版對不上。請執行 node tools/bake_slim.js'); return geo; }
    // v = 用到的頂點；c = 顏色與材質改抄哪個頂點的（牙齒、眼睛的邊界要切乾淨，不能漸層過去；沒有就是抄自己）；d = 面
    var u16 = function (t) { var s = atob(t), a = new Uint16Array(s.length / 2); for (var i = 0; i < a.length; i++) a[i] = s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8; return a; };
    var V = u16(m.v), from = m.c ? u16(m.c) : V, idx = u16(m.d), out = new THREE.BufferGeometry();
    Object.keys(geo.attributes).forEach(function (nm) {
      var a = geo.attributes[nm], n = a.itemSize, arr = new a.array.constructor(V.length * n), src = nm === 'color' || nm === 'aM' || nm === 'aD' ? from : V, i, q;
      for (i = 0; i < V.length; i++) for (q = 0; q < n; q++) arr[i * n + q] = a.array[(nm === 'aD' && q === 3 ? V : src)[i] * n + q];      // aD 的第 4 個是遮蔽，跟著位置走
      out.setAttribute(nm, new THREE.BufferAttribute(arr, n));
    });
    if (m.n) {                                            // n = 重算過的法線（道具：平面要平、稜角要利），每個分量一個位元組
      var bn = atob(m.n), N = out.attributes.normal.array, k, x, y, z, l;
      for (k = 0; k < V.length; k++) {
        x = bn.charCodeAt(k * 3) << 24 >> 24; y = bn.charCodeAt(k * 3 + 1) << 24 >> 24; z = bn.charCodeAt(k * 3 + 2) << 24 >> 24; l = Math.sqrt(x * x + y * y + z * z) || 1;
        N[k * 3] = x / l; N[k * 3 + 1] = y / l; N[k * 3 + 2] = z / l;
      }
    }
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }

  // built：雕過（或讀過）的模型的指紋，依序；main.js 用它記下每種怪物由哪幾塊組成，頭像靠這個判斷有沒有過期
  SG.SDF = { built: [], P: P, Model: Model, noise3: noise3, fbm3: fbm3, euler: euler, smin: smin, smax: smax, slim: slim, low: slimOn };
})();
