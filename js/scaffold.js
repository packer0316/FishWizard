/* 魔法處刑台（斷頭台）：貪財哥布林死亡表演的道具。被魔法從地底召喚出來，木材與鐵件穿過地上的裂縫升起、一件件拼上去。
 *   造型  寫實：風化的深色橡木（沿著長軸的木紋、乾裂、朝上的面被曬成灰白、貼地的下半段潮濕發黑、鐵件底下流出的鏽水痕），
 *         發黑的鐵箍、螺栓、角鐵，斑駁的鏽。
 *           木台   架高的木板台（十五片木板、四面裙板），左前方三階木梯
 *           立柱   兩根方柱，內側刻著刀槽（刀與鐵塊的舌片卡在裡面滑），正面刻著一列符文；後方與外側各有一根斜撐，底下壓著縱向的地檻
 *           橫樑   架在立柱頂上；上面兩個鐵滑輪，鐵鍊從刀頂的吊環往上穿過橫樑、繞過兩個滑輪，垂在右柱外側（末端一個大鐵環）
 *           刀     斜刃的鋼刀（左低右高、刃口磨亮的一條斜面、幾個缺口、舊刀身的暗斑與鏽點），上方是加重的鐵塊
 *           頸枷   兩片式：下片固定，上片沿著立柱內側滑下來鎖住；上片頂上有鐵蓋（刀落下時鐵塊撞在這裡停住）
 *           鐵環   兩根立柱正面低處各一個（拴鍊子）；籃子 頸枷前方台面上的柳條籃（接頭）
 *         魔法：立柱正面的符文在召喚的最後由下往上點亮（核心是餘燼金、往外暈成紫，亮度有層次，不是一片死白）
 *   召喚  地面先裂開（不規則的裂縫沿著裂開的路徑長出去、透出金紫色的光、冒煙塵）→ 兩根立柱從裂縫衝上來 → 裙板、台面、地檻、斜撐、
 *         木梯依序升起 → 橫樑從台子後方升起、越過柱頂、砸進榫頭 → 鐵件（滑輪、頸枷、刀、鐵鍊、鐵環、籃子）由魔力的粒子凝聚成形、
 *         頸枷沿著刀槽滑下來 → 符文點燃。每一件就位前魔力的粒子先收攏到接頭，就位時重重一頓：塵土、木屑、鐵的火花（全部是粒子，沒有圓環或波紋）
 *   材質  整座台子是「一個」蒙皮網格：每一件一根骨頭（剛體），一次繪製。怪物材質（cmat.js）加上：木紋貼圖（沿木材長軸）、乾裂、鏽水痕、
 *         鐵鏽、刀身的磨痕與暗斑、柳條的編織、符文（刻痕＋發光）、每一件各自的狀態（召喚的魔力、燒成灰燼的進度與餘燼、落地的閃光）
 *   尺寸  （台子自己的座標：原點在台子中心的地面、+z 朝正面）台面 y = 0.55；立柱內緣間距 1.10、高出台面 4.30；橫樑底 y = 4.85。
 *         頸枷孔中心 = 台面 + neckH（孔半徑 0.13）；刀口中點在撞擊時停在頸枷中心下方 0.16（鐵塊壓在上片的鐵蓋上）；
 *         行程 = min(2.5, 3.92 - 撞擊時的刀口高度)（neckH ≤ 1.03 時都是 2.5）
 *
 *   SG.scaffold.init()                      建模型與貼圖並預熱（著色器、陰影、貼圖上傳；開場時呼叫一次最好）
 *   SG.scaffold.begin({ x, z, yaw, neckH, scale }) 準備一場：位置、朝向（0 = 正面朝 +z）、頸枷在台體局部的高度（預設 0.85）、整台縮放倍率（預設 1）。藏在地底，等 summon
 *   SG.scaffold.openGate(open, fold)        拽上台時暫時移開上下枷板，兩參數為 0~1 的打開、收窄程度
 *   SG.scaffold.summon(dur)                 召喚（預設 3.6 秒），結束時 phase = 'built'、ready = true
 *   SG.scaffold.lock(dur)                   頸枷上片滑下來鎖住（預設 0.45 秒），結束時 phase = 'locked'、locked = true
 *   SG.scaffold.drop()                      放刀：等加速落下，回傳幾秒後撞擊（約 0.36 秒）。撞擊的那一幀：impacted = true、impactT 從 0 開始計時，
 *                                           並呼叫 SG.scaffold.onImpact(pos)（有設定的話；pos = 刀口中點的世界座標）；之後 phase = 'chopped'
 *   SG.scaffold.dissolve(dur)               整座崩成灰燼與餘燼、沉進地裡（預設 2.4 秒），結束時自動 hide()
 *   SG.scaffold.hide()                      立刻收掉
 *   SG.scaffold.edge(x, z, out)             台面的邊緣：out.y = 台面的世界高度、out.d = 離最近的邊多遠（台面內是正的、外面是負的）、out.nx / nz = 那一邊朝外的方向；台子沒立好傳回 null
 *   SG.scaffold.floorAt(x, z)               世界座標 (x, z) 的落腳高度：台子立好（ready）之後，台面範圍內 = 台面的世界高度，其餘 = 0（地面）
 *   SG.scaffold.update(dt)                  每幀呼叫（不會自己跑：要由表演的 update 叫，建議跟 SG.slots.update 放在一起，表演結束後崩解才跑得完；同一幀叫兩次只算一次）
 *   SG.scaffold.on / phase / ready / locked / impacted / impactT / progress / travel / dropTime
 *   SG.scaffold.anchors                     世界座標的定位點（THREE.Vector3，每幀更新；物件本身不換，可以直接拿著用）：
 *                                           lunette（頸枷孔中心）、kneel（跪的位置，台面上）、ringL / ringR（鐵環中心）、blade（刀口中點，跟著刀動）、
 *                                           top（橫樑中心）、basket（籃子裡，頭落下的位置）、deckY（台面的世界高度，數字）
 *   選用：SG.scaffold.onClunk(name, pos, k)  召喚時每一件重重就位、頸枷鎖上的那一幀呼叫（給音效對時；k = 輕重 0..1）
 *         SG.scaffold.shakeK                 鏡頭震動的倍率（預設 1；0 = 不震） */
(function () {
  'use strict';
  var SG = window.SG, N3 = SG.SDF.noise3, sm = SG.smooth, PI = Math.PI, TAU = PI * 2, rnd = Math.random;
  var D = SG.scaffold = { on: false, phase: 'idle', ready: false, locked: false, impacted: false, impactT: -1, progress: 0, travel: 2.5, dropTime: 0.36, neckH: 0.85, shakeK: 1, onImpact: null, onClunk: null };
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function h1(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

  /* ==================================================================== 尺寸（公尺，台子自己的座標） */
  var DH = 0.55, DX = 1.75, DZ0 = -2.05, DZ1 = 1.05;                        // 台面高、台子的範圍
  var UX = 0.66, UW = 0.11, UD = 0.12, UB = 0.40, UT = DH + 4.30;            // 立柱：中心 x、半寬、半深、底、頂
  var CBH = 0.15, CBY = UT + CBH, CBW = 1.02, CBD = 0.15;                    // 橫樑
  var GZ0 = 0.04, GZ1 = 0.095, GD = 0.035, BZ = 0.0675;                      // 刀槽（立柱內側）、刀所在的平面
  var LW = 0.549, LH = 0.24, LR = 0.13, LZ = -0.005, LHD = 0.04, CAPH = 0.025, LOPEN = 0.5;   // 頸枷
  var BW = 0.58, SL = 0.30, BH = 0.46, MB = 0.425, MT = 0.725, MZ0 = 0.02, MZ1 = 0.115, CUT = 0.16;   // 刀：半寬、斜度、高、鐵塊上下緣、鐵塊前後
  var RA = 0.10, RB = 0.075, XB = 1.04, YA = CBY + CBH + RA + 0.03, YB = YA + RA - RB;   // 滑輪
  var RGY = DH + 0.42, BKZ = 0.52, NH0 = 0.85;                               // 鐵環的高度、籃子的 z、建模時的頸枷高度
  var STRAPS = [DH + 0.22, DH + 1.6, DH + 2.9, UT - 0.17];                   // 立柱上的鐵箍
  var RUNE_Y0 = DH + 0.62, RUNE_Y1 = DH + 4.0;                               // 符文帶
  var PITCH = 0.056, NLINK = 120;                                            // 鐵鍊：節距、最多幾節

  /* ==================================================================== 材質（線性色） */
  var MAT = {
    oak: { a: SG.lin(0x5d4834), b: SG.lin(0x2a1f15), g: SG.lin(0x6c665c), r: 0.84, m: 0, k: 1 },
    plank: { a: SG.lin(0x654e37), b: SG.lin(0x33261a), g: SG.lin(0x7a7363), r: 0.88, m: 0, k: 1 },
    iron: { a: SG.lin(0x302e2c), b: SG.lin(0x151413), r: 0.58, m: 0.72, k: 5, d: 1 },
    steel: { a: SG.lin(0xa9acb0), b: SG.lin(0x7a7d82), r: 0.3, m: 1, k: 4, d: 0.3 },
    wick: { a: SG.lin(0x8e6d3f), b: SG.lin(0x4c3722), r: 0.9, m: 0, k: 3, e: 1 }
  };

  /* ==================================================================== 幾何（全部寫進同一組緩衝；每個頂點記著它屬於第幾件） */
  var LOW = SG.SDF.low;                                                      // 低面數版（預設）；?low=0 = 原本的面數。整座台子連鐵鍊不到 7,000 面
  var GB = { pos: [], nor: [], col: [], am: [], ad: [], aw: [], sk: [], idx: [] }, pieces = [], cur = null;
  function piece(name, o) {
    o = o || {};
    cur = { i: pieces.length, name: name, bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], seed: pieces.length * 7.31 + 3.7, tone: 0.84 + 0.3 * h1(pieces.length * 3.7 + 1.3),
      pv: o.pv || null, sum: o.sum || null, iron: !!o.iron, joints: o.joints || null };
    pieces.push(cur);
    return cur;
  }
  function shape() { return { P: [], B: [], U: [], K: [], X: [], I: [], weld: [] }; }
  /* 一個頂點的顏色與材質參數（世界座標＝台子座標、基準法線、木紋座標） */
  function paint(mk, x, y, z, nx, ny, nz, gu, gv, ex, o) {
    var m = MAT[mk], sd = cur.seed, n1 = N3(x * 1.3 + sd, y * 1.3, z * 1.3) * 0.5 + 0.5, n2 = N3(x * 5.3, y * 5.3 + sd, z * 5.3) * 0.5 + 0.5;
    var k = cl(n1 * 0.85 + n2 * 0.3 - 0.15, 0, 1), t = cur.tone * (o.tone || 1), r = lerp(m.a[0], m.b[0], k) * t, g = lerp(m.a[1], m.b[1], k) * t, b = lerp(m.a[2], m.b[2], k) * t;
    var ao = 1, w4 = 0, kind = m.k, w;
    if (m.k === 1) {
      w = cl(ny, 0, 1) * 0.42 + 0.16 * n2;                                    // 朝上的面曬成灰白
      r = lerp(r, m.g[0], w); g = lerp(g, m.g[1], w); b = lerp(b, m.g[2], w);
      w = 1 - 0.42 * sm(0.55, 0.0, y);                                        // 貼地的下半段潮濕發黑
      r *= w; g *= w; b *= w * 0.96;
      if (o.rune && nz > 0.7) kind = 2;
      if (o.stain) w4 = o.stain(x, y, z);
    } else if (m.k === 5) w4 = 0.35 + 0.65 * cl(n1 * 1.2 - 0.1, 0, 1);       // 鐵：鏽的多寡
    else if (m.k === 4 || m.k === 3) w4 = ex;                                 // 刀：刃口的斜面；柳條：籃緣
    if (o.ao) ao = o.ao(x, y, z, nx, ny, nz);
    ao *= 1 - 0.3 * sm(0.4, 0.0, y);
    GB.col.push(r, g, b);
    GB.am.push(cl(m.r + (n2 - 0.5) * 0.12, 0.05, 1), m.m, 0, 0);
    GB.ad.push(m.d || 0, m.e || 0, m.d ? 0.75 : m.e ? 0.55 : 0, ao);
    GB.aw.push(gu, gv, kind, w4);
  }
  /* 形體（局部座標）→ 台子座標、算法線（三角形的繞向對齊「朝外」）、寫進總緩衝 */
  function flush(S, o) {
    var R = SG.SDF.euler(o.rot ? o.rot[0] : 0, o.rot ? o.rot[1] : 0, o.rot ? o.rot[2] : 0), c = o.c || [0, 0, 0], P = S.P, B = S.B, n = P.length / 3, base = GB.pos.length / 3;
    var Q = new Float32Array(n * 3), NB = new Float32Array(n * 3), NR = new Float32Array(n * 3), I = S.I, i, j, t, a, b, d, x, y, z, bb = cur.bb;
    for (i = 0; i < n; i++) {
      j = i * 3; x = P[j]; y = P[j + 1]; z = P[j + 2];
      Q[j] = R[0] * x + R[1] * y + R[2] * z + c[0]; Q[j + 1] = R[3] * x + R[4] * y + R[5] * z + c[1]; Q[j + 2] = R[6] * x + R[7] * y + R[8] * z + c[2];
      x = B[j]; y = B[j + 1]; z = B[j + 2];
      NB[j] = R[0] * x + R[1] * y + R[2] * z; NB[j + 1] = R[3] * x + R[4] * y + R[5] * z; NB[j + 2] = R[6] * x + R[7] * y + R[8] * z;
      for (t = 0; t < 3; t++) { if (Q[j + t] < bb[t]) bb[t] = Q[j + t]; if (Q[j + t] > bb[t + 3]) bb[t + 3] = Q[j + t]; }
    }
    for (t = 0; t < I.length; t += 3) {
      a = I[t] * 3; b = I[t + 1] * 3; d = I[t + 2] * 3;
      var e1x = Q[b] - Q[a], e1y = Q[b + 1] - Q[a + 1], e1z = Q[b + 2] - Q[a + 2], e2x = Q[d] - Q[a], e2y = Q[d + 1] - Q[a + 1], e2z = Q[d + 2] - Q[a + 2];
      var nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      if (nx * nx + ny * ny + nz * nz < 1e-16) continue;
      if (nx * (NB[a] + NB[b] + NB[d]) + ny * (NB[a + 1] + NB[b + 1] + NB[d + 1]) + nz * (NB[a + 2] + NB[b + 2] + NB[d + 2]) < 0) { j = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = j; nx = -nx; ny = -ny; nz = -nz; }
      NR[a] += nx; NR[a + 1] += ny; NR[a + 2] += nz; NR[b] += nx; NR[b + 1] += ny; NR[b + 2] += nz; NR[d] += nx; NR[d + 1] += ny; NR[d + 2] += nz;
      GB.idx.push(base + I[t], base + I[t + 1], base + I[t + 2]);
    }
    for (t = 0; t < S.weld.length; t++) {
      var g = S.weld[t]; x = y = z = 0;
      for (i = 0; i < g.length; i++) { x += NR[g[i] * 3]; y += NR[g[i] * 3 + 1]; z += NR[g[i] * 3 + 2]; }
      for (i = 0; i < g.length; i++) { NR[g[i] * 3] = x; NR[g[i] * 3 + 1] = y; NR[g[i] * 3 + 2] = z; }
    }
    for (i = 0; i < n; i++) {
      j = i * 3; x = NR[j]; y = NR[j + 1]; z = NR[j + 2]; t = Math.sqrt(x * x + y * y + z * z);
      if (t < 1e-9) { x = NB[j]; y = NB[j + 1]; z = NB[j + 2]; t = Math.sqrt(x * x + y * y + z * z) || 1; }
      GB.pos.push(Q[j], Q[j + 1], Q[j + 2]); GB.nor.push(x / t, y / t, z / t); GB.sk.push(cur.i);
      paint(S.K[i], Q[j], Q[j + 1], Q[j + 2], NB[j], NB[j + 1], NB[j + 2], S.U[i * 2], S.U[i * 2 + 1], S.X[i] || 0, o);
    }
  }
  /* 一條軸上的格線：均勻細分 + 圓角的位置 + 指定的切線（刀槽的邊要切在格線上才銳利） */
  function coords(h, seg, r, cuts) {
    var imp = [-h, h], a = [], out, i, j, n, v, ok;
    if (h > r * 1.7) imp.push(-(h - r), h - r);
    if (cuts) for (i = 0; i < cuts.length; i++) if (Math.abs(cuts[i]) < h - 0.004) imp.push(cuts[i]);
    n = Math.max(1, Math.round(2 * h / seg));
    for (i = 1; i < n; i++) {
      v = -h + 2 * h * i / n; ok = true;
      for (j = 0; j < imp.length; j++) if (Math.abs(imp[j] - v) < seg * 0.4) { ok = false; break; }
      if (ok) a.push(v);
    }
    a = a.concat(imp); a.sort(function (p, q) { return p - q; });
    out = [a[0]];
    for (i = 1; i < a.length; i++) if (a[i] - out[out.length - 1] > 0.003) out.push(a[i]);
    out[out.length - 1] = h;
    return out;
  }
  /* 方材：圓角的方塊，表面微微起伏、稜角磨損崩缺；可以往裡挖（刀槽）。
   * o = { c, h（半尺寸）, rot, mat, r 圓角, seg 格距, rough 起伏, chip 崩角深度, cuts: { x, y, z } 額外格線（局部座標）, carve(x,y,z,bx,by,bz) → 挖多深,
   *       rune（正面刻符文）, stain(x,y,z) → 鏽水痕, ao(x,y,z,nx,ny,nz), tone } */
  function box(o) {
    if (LOW) return plainBox(o);
    var h = o.h, r = Math.max(0.002, Math.min(o.r === undefined ? 0.012 : o.r, Math.min(h[0], h[1], h[2]) * 0.6)), mx = Math.max(h[0], h[1], h[2]);
    var seg = o.seg || cl(mx * 0.12, 0.05, 0.13), ro = o.rough === undefined ? 0.003 : o.rough, cd = o.chip === undefined ? (o.mat === 'iron' || o.mat === 'steel' ? 0.0015 : 0.008) : o.chip, sd = cur.seed + (o.sd || 0);
    var cu = o.cuts || {}, X = coords(h[0], seg, r, cu.x), Y = coords(h[1], seg, r, cu.y), Z = coords(h[2], seg, r, cu.z), nx = X.length, ny = Y.length, nz = Z.length;
    var S = shape(), P = S.P, map = {}, i, j, k, v;
    function V(a, b, c) { var key = (a * ny + b) * nz + c, q = map[key]; if (q === undefined) { q = map[key] = P.length / 3; P.push(X[a], Y[b], Z[c]); } return q; }
    function quad(a, b, c, d) { S.I.push(a, b, c, a, c, d); }
    for (j = 0; j < ny - 1; j++) for (k = 0; k < nz - 1; k++) { quad(V(nx - 1, j, k), V(nx - 1, j + 1, k), V(nx - 1, j + 1, k + 1), V(nx - 1, j, k + 1)); quad(V(0, j, k), V(0, j, k + 1), V(0, j + 1, k + 1), V(0, j + 1, k)); }
    for (i = 0; i < nx - 1; i++) for (k = 0; k < nz - 1; k++) { quad(V(i, ny - 1, k), V(i, ny - 1, k + 1), V(i + 1, ny - 1, k + 1), V(i + 1, ny - 1, k)); quad(V(i, 0, k), V(i + 1, 0, k), V(i + 1, 0, k + 1), V(i, 0, k + 1)); }
    for (i = 0; i < nx - 1; i++) for (j = 0; j < ny - 1; j++) { quad(V(i, j, nz - 1), V(i + 1, j, nz - 1), V(i + 1, j + 1, nz - 1), V(i, j + 1, nz - 1)); quad(V(i, j, 0), V(i, j + 1, 0), V(i + 1, j + 1, 0), V(i + 1, j, 0)); }
    var nv = P.length / 3, la = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[2] >= h[1] ? 2 : 1, metal = o.mat === 'iron' || o.mat === 'steel';
    for (v = 0; v < nv; v++) {
      var x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      var qx = cl(x, -(h[0] - r), h[0] - r), qy = cl(y, -(h[1] - r), h[1] - r), qz = cl(z, -(h[2] - r), h[2] - r), dx = x - qx, dy = y - qy, dz = z - qz, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      var bx = dx / l, by = dy / l, bz = dz / l, d, e;
      x = qx + bx * r; y = qy + by * r; z = qz + bz * r;
      var gu = (la === 0 ? x : la === 1 ? y : z) + sd * 1.3, gv = (la === 0 ? y + z * 1.37 : la === 1 ? x + z * 1.37 : x + y * 1.37) + sd * 0.37;
      if (o.carve) { d = o.carve(x, y, z, bx, by, bz); if (d) { x -= bx * d; y -= by * d; z -= bz * d; } }
      var px = x + sd, py = y + sd * 0.37, pz = z - sd * 0.61;
      d = ro * (N3(px * 2.1, py * 2.1, pz * 2.1) * 0.7 + N3(px * 7.3 + 5, py * 7.3, pz * 7.3) * 0.3);
      if (!metal) d += ro * 0.8 * N3(px * 0.6, py * 0.6, pz * 0.6);
      if (cd > 0) {                                                            // 稜角：磨圓、一段段崩缺
        var ax = sm(h[0] - 0.05, h[0], Math.abs(P[v * 3])), ay = sm(h[1] - 0.05, h[1], Math.abs(P[v * 3 + 1])), az = sm(h[2] - 0.05, h[2], Math.abs(P[v * 3 + 2]));
        e = Math.min(1, ax * ay + ay * az + az * ax);
        if (e > 0) d -= e * Math.max(0, N3(px * 9.1 + 11, py * 9.1, pz * 9.1) + 0.25) * cd;
      }
      P[v * 3] = x + bx * d; P[v * 3 + 1] = y + by * d; P[v * 3 + 2] = z + bz * d;
      S.B.push(bx, by, bz); S.U.push(gu, gv); S.K.push(o.mat); S.X.push(0);
    }
    flush(S, o);
  }
  /* 低面數版的方材：六個面各自平整、稜角是利的，只在長邊上切幾刀（跟 box 用同一套起伏與崩角，所以邊緣還是歪歪扭扭的）。
   * lcut = 低面數版才加的格線（鏽水痕的上下緣要切在格線上，顏色才不會糊開）、open = 看不到的面不做（'-y' = 底面）、cutOn = 刀槽在哪一面，其他的面不必切 */
  function plainBox(o) {
    var h = o.h, r = Math.max(0.002, Math.min(o.r === undefined ? 0.012 : o.r, Math.min(h[0], h[1], h[2]) * 0.6)), metal = o.mat === 'iron' || o.mat === 'steel', sd = cur.seed + (o.sd || 0);
    var ro = o.rough === undefined ? 0.003 : o.rough, cd = o.chip === undefined ? (metal ? 0.0015 : 0.008) : o.chip, la = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[2] >= h[1] ? 2 : 1, S = shape(), k = o.cuts || {}, l = o.lcut || {};
    var G = [0, 1, 2].map(function (a) {
      var c = [-h[a], h[a]].concat(k['xyz'[a]] || [], l['xyz'[a]] || []), n = Math.max(1, Math.round(2 * h[a] / (o.lseg || 1.15))), i;
      if (!(l['xyz'[a]])) for (i = 1; i < n; i++) c.push(-h[a] + 2 * h[a] * (i + 0.24 * N3(i * 2.7 + sd, a * 3.1, sd)) / n);
      return c.filter(function (v) { return Math.abs(v) <= h[a]; }).sort(function (p, q) { return p - q; });
    });
    function put(g, bn) {                                                      // g = 格線上的位置；凹凸與崩角的算法同 box
      var q = [0, 1, 2].map(function (a) { return cl(g[a], -(h[a] - r), h[a] - r); }), d = [g[0] - q[0], g[1] - q[1], g[2] - q[2]], m = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1;
      var b = [d[0] / m, d[1] / m, d[2] / m], x = q[0] + b[0] * r, y = q[1] + b[1] * r, z = q[2] + b[2] * r, e, w;
      S.U.push((la === 0 ? x : la === 1 ? y : z) + sd * 1.3, (la === 0 ? y + z * 1.37 : la === 1 ? x + z * 1.37 : x + y * 1.37) + sd * 0.37);
      if (o.carve) { e = o.carve(x, y, z, b[0], b[1], b[2]); if (e) { x -= b[0] * e; y -= b[1] * e; z -= b[2] * e; } }
      var px = x + sd, py = y + sd * 0.37, pz = z - sd * 0.61;
      w = ro * (N3(px * 2.1, py * 2.1, pz * 2.1) * 0.7 + N3(px * 7.3 + 5, py * 7.3, pz * 7.3) * 0.3);
      if (!metal) w += ro * 0.8 * N3(px * 0.6, py * 0.6, pz * 0.6);
      e = (Math.abs(b[0]) > 0.1) + (Math.abs(b[1]) > 0.1) + (Math.abs(b[2]) > 0.1);
      if (e > 1) w -= Math.max(0, N3(px * 9.1 + 11, py * 9.1, pz * 9.1) + 0.25) * cd;
      S.P.push(x + b[0] * w, y + b[1] * w, z + b[2] * w); S.B.push(bn[0], bn[1], bn[2]); S.K.push(o.mat); S.X.push(0);
    }
    for (var a = 0; a < 3; a++) for (var s = -1; s <= 1; s += 2) {
      var side = (s < 0 ? '-' : '+') + 'xyz'[a], line = function (e) { return o.cutOn && o.cutOn !== side && k['xyz'[e]] ? [-h[e], h[e]] : G[e]; }, A = line((a + 1) % 3), B = line((a + 2) % 3), b0 = S.P.length / 3, bn = [0, 0, 0], i, j, g = [0, 0, 0], t;
      if (o.open && o.open.indexOf(side) >= 0) continue;
      bn[a] = s; g[a] = s * h[a];
      for (i = 0; i < A.length; i++) for (j = 0; j < B.length; j++) { g[(a + 1) % 3] = A[i]; g[(a + 2) % 3] = B[j]; put(g, bn); }
      for (i = 0; i < A.length - 1; i++) for (j = 0; j < B.length - 1; j++) { t = b0 + i * B.length + j; S.I.push(t, t + B.length, t + B.length + 1, t, t + B.length + 1, t + 1); }
    }
    flush(S, o);
  }
  /* 擠出的板子：輪廓 pts（局部 x-y，任一繞向）沿 z 擠出 ±hd（頸枷的兩片） */
  function extrude(o) {
    var pts = o.pts, n = pts.length, hd = o.hd, S = shape(), P = S.P, i, j, s, b0, tri, sd = cur.seed;
    var contour = pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    if (THREE.ShapeUtils.isClockWise(contour)) { contour.reverse(); pts = pts.slice().reverse(); }
    tri = THREE.ShapeUtils.triangulateShape(contour, []);
    function vtx(x, y, z, bx, by, bz) {
      var d = 0.0015 * N3(x * 3.1 + sd, y * 3.1, z * 3.1);
      P.push(x + bx * d, y + by * d, z + bz * d); S.B.push(bx, by, bz); S.U.push(x + sd, y + z * 1.37 + sd * 0.4); S.K.push(o.mat); S.X.push(0);
    }
    for (s = -1; s <= 1; s += 2) {
      b0 = P.length / 3;
      for (i = 0; i < n; i++) vtx(pts[i][0], pts[i][1], s * hd, 0, 0, s);
      for (i = 0; i < tri.length; i++) S.I.push(b0 + tri[i][0], b0 + tri[i][1], b0 + tri[i][2]);
    }
    for (i = 0; i < n; i++) {
      j = (i + 1) % n;
      var ex = pts[j][0] - pts[i][0], ey = pts[j][1] - pts[i][1], l = Math.sqrt(ex * ex + ey * ey) || 1, bx = ey / l, by = -ex / l;
      b0 = P.length / 3;
      vtx(pts[i][0], pts[i][1], -hd, bx, by, 0); vtx(pts[j][0], pts[j][1], -hd, bx, by, 0); vtx(pts[j][0], pts[j][1], hd, bx, by, 0); vtx(pts[i][0], pts[i][1], hd, bx, by, 0);
      S.I.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    }
    flush(S, o);
  }
  /* 車削：prof = [[半徑, 軸向位置], …]（從一端繞到另一端），繞 o.axis（'y' 或 'z'）轉一圈；ex(k) = 每一圈的額外標記 */
  function lathe(o) {
    var prof = LOW && o.lprof || o.prof, np = prof.length, n = LOW && o.ln || o.n || 16, ax = o.axis || 'y', S = shape(), P = S.P, k, s, sd = cur.seed, rr = o.rough || 0;
    for (k = 0; k < np; k++) {
      var p0 = prof[Math.max(0, k - 1)], p1 = prof[Math.min(np - 1, k + 1)], dr = p1[0] - p0[0], da = p1[1] - p0[1], l = Math.sqrt(dr * dr + da * da) || 1, nr = da / l, na = -dr / l;
      for (s = 0; s <= n; s++) {
        var a = (s % n) / n * TAU + (o.a0 || 0), ca = Math.cos(a), sa = Math.sin(a), rad = prof[k][0], av = prof[k][1], x, y, z, bx, by, bz;
        if (rr) rad += rr * N3(ca * 2.3 + sd, sa * 2.3, av * 9.0) * Math.min(1, rad * 20);
        if (ax === 'y') { x = rad * ca; y = av; z = rad * sa; bx = nr * ca; by = na; bz = nr * sa; }
        else { x = rad * ca; y = rad * sa; z = av; bx = nr * ca; by = nr * sa; bz = na; }
        P.push(x, y, z); S.B.push(bx, by, bz); S.U.push(a * (o.ur || 0.3), av); S.K.push(o.mat); S.X.push(o.ex ? o.ex(k) : 0);
      }
    }
    for (k = 0; k < np - 1; k++) for (s = 0; s < n; s++) {
      var i0 = k * (n + 1) + s, i1 = i0 + 1, i2 = i0 + n + 2, i3 = i0 + n + 1;
      S.I.push(i0, i1, i2, i0, i2, i3);
    }
    for (k = 0; k < np; k++) {
      if (prof[k][0] < 1e-6) { var g = []; for (s = 0; s <= n; s++) g.push(k * (n + 1) + s); S.weld.push(g); }
      else S.weld.push([k * (n + 1), k * (n + 1) + n]);
    }
    flush(S, o);
  }
  /* 圓環（鐵環、吊環）：在 x-y 平面上、繞 z 軸，用 rot 轉方向 */
  function torus(o) {
    var prof = [], i, m = LOW ? 4 : o.m || 8;
    for (i = 0; i <= m; i++) { var a = i / m * TAU; prof.push([o.R + o.r * Math.cos(a), o.r * Math.sin(a)]); }
    lathe({ c: o.c, rot: o.rot, prof: prof, n: o.n || 20, ln: Math.max(6, Math.round((o.n || 20) * 0.45)), axis: 'z', mat: 'iron' });
  }
  /* 螺栓頭：六角、微微隆起；ax = 朝外的方向（'x'、'-x'、'y'、'z'、'-z'） */
  function bolt(c, ax, s) {
    s = s || 1;
    var rot = ax === 'z' ? [PI / 2, 0, 0] : ax === '-z' ? [-PI / 2, 0, 0] : ax === 'x' ? [0, 0, -PI / 2] : ax === '-x' ? [0, 0, PI / 2] : ax === '-y' ? [PI, 0, 0] : [0, 0, 0];
    lathe({ c: c, rot: rot, axis: 'y', n: 6, ln: s < 0.7 ? 3 : 6, lprof: [[0.0175 * s, -0.002], [0, 0.014 * s]], mat: 'iron', a0: h1(c[0] * 13 + c[1] * 7) * 1.2, prof: [[0, -0.002], [0.017 * s, -0.002], [0.017 * s, 0.008 * s], [0.012 * s, 0.012 * s], [0, 0.013 * s]] });
  }
  /* 鋼刀：斜刃（左低右高）、刃口磨出一條斜面、上緣平；原點 = 刃口中點、刀面朝 ±z */
  function bladeGeo(c) {
    if (LOW) return plainBlade(c);
    var S = shape(), P = S.P, NX = 46, rows = [0, 0.012, 0.045, 0.075, 0.25, -1], th = [0.0007, 0.0028, 0.0058, 0.006, 0.006, 0.006], nr = rows.length, i, r, s;
    var nk = [[-0.31, 0.007, 0.022], [0.07, 0.004, 0.016], [0.38, 0.009, 0.028], [-0.04, 0.003, 0.01], [0.22, 0.0025, 0.012]];
    function edge(x) { var y = SL * x / (2 * BW), k; for (k = 0; k < nk.length; k++) { var q = (x - nk[k][0]) / nk[k][2]; if (Math.abs(q) < 1) y += nk[k][1] * (1 - q * q); } return y; }
    var cols = NX + 1;
    for (s = -1; s <= 1; s += 2) for (r = 0; r < nr; r++) for (i = 0; i <= NX; i++) {
      var x = -BW + 2 * BW * i / NX, ye = edge(x), y = rows[r] < 0 ? BH : rows[r] === 0 ? ye : lerp(ye + rows[r], BH, r === 4 ? 0.2 : 0);
      if (r > 0 && r < 4) y = Math.max(y, ye + rows[r]);
      P.push(x, y, s * th[r]); S.B.push(0, r === 0 ? -1 : 0, s); S.U.push(x, y); S.K.push('steel'); S.X.push(r < 2 ? 1 : r === 2 ? 0.5 : 0);
    }
    var F = 0, Bk = nr * cols;
    for (s = 0; s < 2; s++) for (r = 0; r < nr - 1; r++) for (i = 0; i < NX; i++) {
      var o0 = s * Bk + r * cols + i;
      S.I.push(o0, o0 + 1, o0 + cols + 1, o0, o0 + cols + 1, o0 + cols);
    }
    // 刃口（前後兩面在底下接起來）、兩端、上緣
    var b0 = P.length / 3;
    for (i = 0; i <= NX; i++) { var xe = -BW + 2 * BW * i / NX; P.push(xe, edge(xe) - 0.0004, 0); S.B.push(0, -1, 0); S.U.push(xe, 0); S.K.push('steel'); S.X.push(1); }
    for (i = 0; i < NX; i++) { S.I.push(F + i, F + i + 1, b0 + i + 1, F + i, b0 + i + 1, b0 + i); S.I.push(Bk + i, b0 + i, b0 + i + 1, Bk + i, b0 + i + 1, Bk + i + 1); }
    for (r = 0; r < nr - 1; r++) {
      var aL = r * cols, bL = Bk + r * cols, aR = r * cols + NX, bR = Bk + r * cols + NX;
      S.I.push(aL, aL + cols, bL + cols, aL, bL + cols, bL); S.I.push(aR, bR, bR + cols, aR, bR + cols, aR + cols);
    }
    var tF = (nr - 1) * cols, tB = Bk + (nr - 1) * cols;
    for (i = 0; i < NX; i++) S.I.push(tF + i, tB + i, tB + i + 1, tF + i, tB + i + 1, tF + i + 1);
    // 兩端與上緣的面不跟刀面共用法線：另外補一圈頂點太麻煩，這裡讓 flush 平均（刀很薄，看不出來）
    flush(S, { c: c });
  }

  /* 低面數版的刀：只留兩個最大的缺口；刀面、斜面、兩端、上緣各用自己的頂點，刀面才會是平的 */
  function plainBlade(c) {
    var S = shape(), P = S.P, xs = [-BW, -0.333, -0.31, -0.287, 0.02, 0.35, 0.38, 0.41, BW], n = xs.length, s, r, i, b;
    function ye(i) { return SL * xs[i] / (2 * BW) + (i === 2 ? 0.007 : i === 6 ? 0.009 : 0); }
    function v(x, y, z, bx, by, bz, ex) { P.push(x, y, z); S.B.push(bx, by, bz); S.U.push(x, y); S.K.push('steel'); S.X.push(ex); }
    function strip(b) { for (var i = 0; i < n - 1; i++) S.I.push(b + i, b + i + 1, b + n + i + 1, b + i, b + n + i + 1, b + n + i); }
    for (s = -1; s <= 1; s += 2) for (r = 0; r < 2; r++) {                      // r = 0：磨出來的斜面、1：刀面
      b = P.length / 3;
      for (i = 0; i < n; i++) v(xs[i], ye(i) + (r ? 0.045 : 0), s * (r ? 0.0058 : 0.0004), 0, r ? 0 : -0.1, s, r ? 0.5 : 1);
      for (i = 0; i < n; i++) v(xs[i], r ? BH : ye(i) + 0.045, s * 0.006, 0, r ? 0 : -0.1, s, r ? 0 : 0.5);
      strip(b);
    }
    b = P.length / 3; v(-BW, BH, -0.006, 0, 1, 0, 0); v(BW, BH, -0.006, 0, 1, 0, 0); v(BW, BH, 0.006, 0, 1, 0, 0); v(-BW, BH, 0.006, 0, 1, 0, 0); S.I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    for (s = -1; s <= 1; s += 2) { i = s < 0 ? 0 : n - 1; b = P.length / 3; v(xs[i], ye(i), 0, s, 0, 0, 0); v(xs[i], BH, -0.006, s, 0, 0, 0); v(xs[i], BH, 0.006, s, 0, 0, 0); S.I.push(b, b + 1, b + 2); }
    flush(S, { c: c });
  }

  /* ==================================================================== 建模 */
  var NHA0 = DH + NH0, E_UP0 = NHA0 - CUT + 2.5;                              // 建模時：頸枷中心的高度、刀口（升起）的高度
  function upStain(ux) {                                                     // 立柱：鐵箍與橫樑底下流下來的鏽水痕
    return function (x, y, z) {
      if (Math.abs(x - ux) > 0.2) return 0;
      var s = 0, i, dy;
      for (i = 0; i < STRAPS.length; i++) { dy = STRAPS[i] - 0.035 - y; if (dy > 0 && dy < 0.6) s = Math.max(s, Math.pow(1 - dy / 0.6, 1.4)); }
      dy = UT - y; if (dy > 0 && dy < 0.5) s = Math.max(s, 0.8 * Math.pow(1 - dy / 0.5, 1.4));
      dy = RGY + 0.05 - y; if (dy > 0 && dy < 0.35 && z > 0.05) s = Math.max(s, 0.7 * (1 - dy / 0.35));
      return s;
    };
  }
  function build() {
    var s, i, j, k, x, y, z;
    /* ---- 立柱 ×2 ---- */
    for (s = -1; s <= 1; s += 2) {
      var ux = s * UX, cy = (UB + UT) / 2;
      piece(s < 0 ? 'upL' : 'upR', { sum: { m: 'rise', t0: s < 0 ? 0.04 : 0.09, t1: s < 0 ? 0.33 : 0.38, k: 1 }, joints: [[ux, 0.02, 0]] });
      box({ c: [ux, cy, 0], h: [UW, (UT - UB) / 2, UD], mat: 'oak', r: 0.016, chip: 0.013, rough: 0.0035, rune: true, seg: 0.11,
        cuts: { z: [GZ0, GZ0 + 0.006, GZ1 - 0.006, GZ1] }, lcut: { y: [DH + 0.002, STRAPS[0], STRAPS[1] - 0.45, STRAPS[1] - 0.03, STRAPS[2] - 0.45, STRAPS[2] - 0.03, UT - 0.6, UT - 0.2].map(function (v) { return v - cy; }) },
        cutOn: s < 0 ? '+x' : '-x', open: '-y',
        carve: (function (s) { return function (x, y, z, bx) { return bx * s < -0.7 && z > GZ0 + 0.003 && z < GZ1 - 0.003 && y + cy > DH ? GD : 0; }; })(s),
        stain: upStain(ux),
        ao: (function (s) { return function (x, y, z) { var a = 1; if (Math.abs(x) < UX - UW + 0.004 && z > GZ0 && z < GZ1) a = 0.5; if (y < DH + 0.3) a *= 0.72 + 0.28 * cl((y - DH) / 0.3, 0, 1); if (y > UT - 0.25) a *= 0.86; return a; }; })(s) });
      for (i = 0; i < STRAPS.length; i++) {                                    // 鐵箍：包住正面、外側、背面（內側有刀槽）
        y = STRAPS[i];
        box({ c: [ux - s * 0.004, y, UD + 0.005], h: [UW + 0.004, 0.034, 0.005], open: '-z', mat: 'iron', r: 0.003, rough: 0.0012 });
        box({ c: [ux - s * 0.004, y, -UD - 0.005], h: [UW + 0.004, 0.034, 0.005], open: '+z', mat: 'iron', r: 0.003, rough: 0.0012 });
        box({ c: [ux + s * (UW + 0.005), y, 0], h: [0.005, 0.034, UD + 0.01], open: s < 0 ? '+x' : '-x', mat: 'iron', r: 0.003, rough: 0.0012 });
        bolt([ux - 0.06, y, UD + 0.01], 'z'); bolt([ux + 0.06, y, UD + 0.01], 'z');
        bolt([ux + s * (UW + 0.01), y, 0], s > 0 ? 'x' : '-x');
      }
      // 柱頂的角鐵（正面）與柱腳的角鐵
      box({ c: [ux, UT - 0.2, UD + 0.006], h: [0.042, 0.2, 0.006], open: '-z', mat: 'iron', r: 0.003, rough: 0.0012 });
      bolt([ux, UT - 0.08, UD + 0.012], 'z'); bolt([ux, UT - 0.3, UD + 0.012], 'z');
      box({ c: [ux, DH + 0.29, UD + 0.006], h: [0.042, 0.13, 0.006], open: '-z', mat: 'iron', r: 0.003, rough: 0.0012 });
      box({ c: [ux, DH + 0.166, UD + 0.11], h: [0.042, 0.006, 0.1], open: '-y', mat: 'iron', r: 0.003, rough: 0.0012 });
      bolt([ux, DH + 0.34, UD + 0.012], 'z'); bolt([ux, DH + 0.172, UD + 0.15], 'y');
      // 頸枷上片的導軌（刀槽後面一條鐵片）
      box({ c: [s * (UX - UW - 0.004), DH + 1.1, 0.005], h: [0.004, 0.6, 0.022], mat: 'iron', r: 0.002, rough: 0.001 });
    }
    /* ---- 裙板（四面，帶角柱） ---- */
    var SKT = 0.0225;
    piece('skB', { sum: { m: 'rise', t0: 0.17, t1: 0.36, k: 0.6 } });
    for (j = 0; j < 2; j++) box({ c: [0, 0.135 + j * 0.24, DZ0 + SKT], h: [DX, 0.115, SKT], mat: 'plank', r: 0.008, sd: j * 3.1 });
    for (s = -1; s <= 1; s += 2) box({ c: [s * (DX - 0.07), 0.245, DZ0 + 0.09], h: [0.07, 0.245, 0.07], mat: 'oak', r: 0.012, sd: s });
    piece('skF', { sum: { m: 'rise', t0: 0.2, t1: 0.39, k: 0.6 } });
    for (j = 0; j < 2; j++) box({ c: [0, 0.135 + j * 0.24, DZ1 - SKT], h: [DX, 0.115, SKT], mat: 'plank', r: 0.008, sd: j * 2.3 + 5 });
    for (s = -1; s <= 1; s += 2) { box({ c: [s * (DX - 0.07), 0.245, DZ1 - 0.09], h: [0.07, 0.245, 0.07], mat: 'oak', r: 0.012, sd: s + 4 }); bolt([s * (DX - 0.2), 0.37, DZ1 + 0.002], 'z'); bolt([s * (DX - 0.2), 0.13, DZ1 + 0.002], 'z'); }
    for (i = -1; i <= 1; i += 2) { bolt([i * 0.6, 0.37, DZ1 + 0.002], 'z'); bolt([i * 0.6, 0.13, DZ1 + 0.002], 'z'); }
    for (s = -1; s <= 1; s += 2) {
      piece(s < 0 ? 'skL' : 'skR', { sum: { m: 'rise', t0: s < 0 ? 0.22 : 0.24, t1: s < 0 ? 0.41 : 0.43, k: 0.6 } });
      for (j = 0; j < 2; j++) box({ c: [s * (DX - SKT), 0.135 + j * 0.24, (DZ0 + DZ1) / 2], h: [SKT, 0.115, (DZ1 - DZ0) / 2 - 0.14], mat: 'plank', r: 0.008, sd: j * 1.7 + s * 3 });
      box({ c: [s * (DX - 0.07), 0.245, (DZ0 + DZ1) / 2], h: [0.06, 0.245, 0.06], mat: 'oak', r: 0.012 });
    }
    /* ---- 台面木板（十五片，三片一組由後往前升起） ---- */
    var NPL = 15, pw = (DZ1 - DZ0) / NPL;
    for (k = 0; k < 5; k++) {
      piece('dk' + k, { sum: { m: 'rise', t0: 0.3 + k * 0.045, t1: 0.46 + k * 0.045, k: 0.5 } });
      for (j = 0; j < 3; j++) {
        i = k * 3 + j; z = DZ0 + pw * (i + 0.5); var dy = (h1(i * 5.1) - 0.5) * 0.006, len = DX + 0.02 - h1(i * 2.7) * 0.03;
        box({ c: [(h1(i * 3.3) - 0.5) * 0.02, DH - 0.03 + dy, z], h: [len, 0.03, pw / 2 - 0.0045], rot: [0, 0, (h1(i * 1.9) - 0.5) * 0.004], mat: 'plank', r: 0.006, chip: 0.01, rough: 0.0025, sd: i * 2.13,
          tone: 0.85 + 0.3 * h1(i * 9.7), open: '-y', ao: function (x, y, z, nx, ny) { return Math.abs(ny) < 0.5 ? 0.42 : 1; } });
        for (x = -1.2; x < 1.3; x += 0.8) { bolt([x, DH + dy + 0.001, z - pw * 0.28], 'y', 0.55); bolt([x, DH + dy + 0.001, z + pw * 0.28], 'y', 0.55); }
      }
    }
    /* ---- 地檻（立柱底下的縱向方材，壓在台面上） ---- */
    for (s = -1; s <= 1; s += 2) {
      piece(s < 0 ? 'siL' : 'siR', { sum: { m: 'rise', t0: s < 0 ? 0.47 : 0.5, t1: s < 0 ? 0.6 : 0.63, k: 0.55 } });
      box({ c: [s * UX, DH + 0.08, -0.62], h: [0.105, 0.08, 0.98], mat: 'oak', r: 0.014, chip: 0.012 });
      bolt([s * UX, DH + 0.162, -1.5], 'y'); bolt([s * UX, DH + 0.162, -0.3], 'y');
    }
    /* ---- 斜撐：後方（立柱背面 → 地檻後端）、外側（立柱外側 → 台面） ---- */
    for (s = -1; s <= 1; s += 2) {
      var tY = DH + 2.1, tZ = -UD - 0.05, bY = DH + 0.17, bZ = -1.42, ddy = tY - bY, ddz = tZ - bZ, L = Math.sqrt(ddy * ddy + ddz * ddz), ang = Math.atan2(ddz, ddy);
      piece(s < 0 ? 'brRL' : 'brRR', { sum: { m: 'slide', t0: s < 0 ? 0.52 : 0.55, t1: s < 0 ? 0.68 : 0.71, k: 0.6, dir: [0, ddy / L, ddz / L], len: 3.6 }, joints: [[s * UX, tY, tZ], [s * UX, bY, bZ]] });
      box({ c: [s * UX, (tY + bY) / 2, (tZ + bZ) / 2], h: [0.07, L / 2 + 0.05, 0.06], rot: [ang, 0, 0], mat: 'oak', r: 0.012, chip: 0.012 });
      box({ c: [s * UX, tY - 0.02, -UD - 0.006], h: [0.045, 0.14, 0.006], open: '+z', mat: 'iron', r: 0.003, rough: 0.0012 });
      bolt([s * UX, tY + 0.06, -UD - 0.012], '-z'); bolt([s * UX, tY - 0.1, -UD - 0.012], '-z');
      var sX = s * (UX + UW), sY = DH + 1.5, fX = s * 1.5, fY = DH + 0.02, ddx = sX - fX, ddy2 = sY - fY, L2 = Math.sqrt(ddx * ddx + ddy2 * ddy2), ang2 = Math.atan2(-ddx, ddy2);
      piece(s < 0 ? 'brSL' : 'brSR', { sum: { m: 'slide', t0: s < 0 ? 0.56 : 0.58, t1: s < 0 ? 0.7 : 0.72, k: 0.55, dir: [ddx / L2, ddy2 / L2, 0], len: 2.7 }, joints: [[sX, sY, -0.06], [fX, fY, -0.06]] });
      box({ c: [(sX + fX) / 2, (sY + fY) / 2, -0.06], h: [0.06, L2 / 2 + 0.03, 0.06], rot: [0, 0, ang2], mat: 'oak', r: 0.012, chip: 0.012 });
      box({ c: [s * (UX + UW + 0.006), sY + 0.02, -0.06], h: [0.006, 0.12, 0.045], open: s < 0 ? '+x' : '-x', mat: 'iron', r: 0.003, rough: 0.0012 });
      bolt([s * (UX + UW + 0.012), sY + 0.09, -0.06], s > 0 ? 'x' : '-x');
    }
    /* ---- 木梯（左前方，三階） ---- */
    piece('steps', { sum: { m: 'rise', t0: 0.58, t1: 0.72, k: 0.5 } });
    var SX = -1.23, SHW = 0.35, sa = Math.atan2(0.86, 0.55), sL = Math.sqrt(0.86 * 0.86 + 0.55 * 0.55);
    for (s = -1; s <= 1; s += 2) box({ c: [SX + s * (SHW - 0.022), 0.25, DZ1 + 0.43], h: [0.022, 0.1, sL / 2 + 0.03], rot: [PI / 2 - sa, 0, 0], mat: 'oak', r: 0.008 });
    for (i = 0; i < 3; i++) {
      var ty = DH - (i + 1) * 0.1375 - 0.022, tz = DZ1 + 0.13 + i * 0.27;
      box({ c: [SX, ty, tz], h: [SHW, 0.022, 0.135], mat: 'plank', r: 0.007, chip: 0.012, sd: i * 3.3, tone: 0.9 + 0.15 * i });
      bolt([SX - SHW + 0.03, ty + 0.023, tz], 'y', 0.6); bolt([SX + SHW - 0.03, ty + 0.023, tz], 'y', 0.6);
    }
    /* ---- 橫樑 ---- */
    piece('cb', { sum: { m: 'arc', t0: 0.6, t1: 0.82, k: 1 }, joints: [[-UX, UT, 0], [UX, UT, 0]] });
    box({ c: [0, CBY, 0], h: [CBW, CBH, CBD], mat: 'oak', r: 0.016, chip: 0.014, rough: 0.0035, seg: 0.11, stain: function () { return 0; } });
    for (s = -1; s <= 1; s += 2) {
      box({ c: [s * UX, CBY + CBH + 0.005, 0], h: [0.15, 0.005, CBD + 0.004], open: '-y', mat: 'iron', r: 0.003, rough: 0.0012 });
      box({ c: [s * UX, CBY + 0.02, CBD + 0.006], h: [0.15, 0.04, 0.006], open: '-z', mat: 'iron', r: 0.003, rough: 0.0012 });
      bolt([s * UX - 0.1, CBY + CBH + 0.01, 0.07], 'y'); bolt([s * UX + 0.1, CBY + CBH + 0.01, -0.07], 'y');
      bolt([s * UX - 0.1, CBY + 0.02, CBD + 0.012], 'z'); bolt([s * UX + 0.1, CBY + 0.02, CBD + 0.012], 'z');
    }
    box({ c: [0, CBY - CBH - 0.004, BZ], h: [0.05, 0.004, 0.05], mat: 'iron', r: 0.002, rough: 0.001 });      // 鐵鍊穿過的孔（上下各一片鐵）
    box({ c: [0, CBY + CBH + 0.004, BZ], h: [0.05, 0.004, 0.05], mat: 'iron', r: 0.002, rough: 0.001 });
    /* ---- 滑輪 A（橫樑中央）、B（右端伸出去） ---- */
    piece('paBr', { iron: true, sum: { m: 'mat', t0: 0.76, t1: 0.86, k: 0.3 } });
    box({ c: [0.09, CBY + CBH + 0.006, BZ], h: [0.16, 0.006, 0.055], mat: 'iron', r: 0.003, rough: 0.001 });
    for (s = -1; s <= 1; s += 2) box({ c: [RA, (CBY + CBH + YA + 0.05) / 2, BZ + s * 0.034], h: [0.045, (YA + 0.05 - CBY - CBH) / 2, 0.005], mat: 'iron', r: 0.004, rough: 0.001 });
    lathe({ c: [RA, YA, BZ], axis: 'z', n: 10, ln: 5, mat: 'iron', prof: [[0, -0.05], [0.014, -0.05], [0.014, 0.05], [0, 0.05]] });
    bolt([-0.04, CBY + CBH + 0.012, BZ], 'y'); bolt([0.22, CBY + CBH + 0.012, BZ], 'y');
    var WPROF = function (R) { return [[0, -0.022], [0.035, -0.022], [0.04, -0.013], [R - 0.02, -0.012], [R + 0.012, -0.017], [R + 0.014, -0.008], [R - 0.012, 0], [R + 0.014, 0.008], [R + 0.012, 0.017], [R - 0.02, 0.012], [0.04, 0.013], [0.035, 0.022], [0, 0.022]]; };
    var WLOW = function (R) { return [[0, -0.02], [R + 0.012, -0.017], [R - 0.012, 0], [R + 0.012, 0.017], [0, 0.02]]; };
    piece('paW', { iron: true, pv: [RA, YA, BZ], sum: { m: 'mat', t0: 0.78, t1: 0.88, k: 0.2 } });
    lathe({ c: [RA, YA, BZ], axis: 'z', n: 22, ln: 12, mat: 'iron', prof: WPROF(RA), lprof: WLOW(RA) });
    piece('pbBr', { iron: true, sum: { m: 'mat', t0: 0.77, t1: 0.87, k: 0.3 } });
    box({ c: [0.9, CBY + CBH + 0.006, BZ], h: [0.13, 0.006, 0.05], mat: 'iron', r: 0.003, rough: 0.001 });
    for (s = -1; s <= 1; s += 2) box({ c: [XB, (CBY + CBH + YB + 0.04) / 2, BZ + s * 0.03], h: [0.035, (YB + 0.04 - CBY - CBH) / 2, 0.005], mat: 'iron', r: 0.004, rough: 0.001 });
    lathe({ c: [XB, YB, BZ], axis: 'z', n: 10, ln: 5, mat: 'iron', prof: [[0, -0.045], [0.012, -0.045], [0.012, 0.045], [0, 0.045]] });
    bolt([0.82, CBY + CBH + 0.012, BZ], 'y');
    piece('pbW', { iron: true, pv: [XB, YB, BZ], sum: { m: 'mat', t0: 0.79, t1: 0.89, k: 0.2 } });
    lathe({ c: [XB, YB, BZ], axis: 'z', n: 20, ln: 10, mat: 'iron', prof: WPROF(RB), lprof: WLOW(RB) });
    /* ---- 頸枷：下片（固定）、上片（鎖的時候滑下來） ---- */
    var hole = [], hn = LOW ? 9 : 18;
    for (i = 0; i <= hn; i++) { var a = -i / hn * PI; hole.push([LR * Math.cos(a), LR * Math.sin(a)]); }
    var lo = [[-LW, -LH], [LW, -LH], [LW, 0]].concat(hole).concat([[-LW, 0]]);
    piece('lunLo', { sum: { m: 'drop', t0: 0.7, t1: 0.85, k: 0.45, h: 2.2 }, joints: [[0, NHA0 - LH, 0]] });
    extrude({ c: [0, NHA0, LZ], pts: lo, hd: LHD, mat: 'oak' });
    for (s = -1; s <= 1; s += 2) {
      box({ c: [s * (LW - 0.05), NHA0 - LH / 2, LZ + LHD + 0.004], h: [0.024, LH / 2 + 0.004, 0.004], open: '-z', mat: 'iron', r: 0.002, rough: 0.001 });
      box({ c: [s * (LW - 0.05), NHA0 - LH / 2, LZ - LHD - 0.004], h: [0.024, LH / 2 + 0.004, 0.004], open: '+z', mat: 'iron', r: 0.002, rough: 0.001 });
      bolt([s * (LW - 0.05), NHA0 - 0.06, LZ + LHD + 0.008], 'z', 0.8); bolt([s * (LW - 0.05), NHA0 - LH + 0.05, LZ + LHD + 0.008], 'z', 0.8);
    }
    var up = [[-LW, LH], [LW, LH], [LW, 0]].concat(hole.map(function (p) { return [p[0], -p[1]]; })).concat([[-LW, 0]]);
    piece('lunUp', { sum: { m: 'drop', t0: 0.74, t1: 0.88, k: 0.4, h: 1.8 }, joints: [[0, NHA0 + LOPEN, 0]] });
    extrude({ c: [0, NHA0, LZ], pts: up, hd: LHD, mat: 'oak' });
    box({ c: [0, NHA0 + LH + CAPH / 2, 0.004], h: [LW - 0.02, CAPH / 2, 0.054], mat: 'iron', r: 0.004, rough: 0.0012 });
    for (s = -1; s <= 1; s += 2) {
      box({ c: [s * (LW - 0.05), NHA0 + LH / 2, LZ + LHD + 0.004], h: [0.024, LH / 2 + 0.004, 0.004], open: '-z', mat: 'iron', r: 0.002, rough: 0.001 });
      bolt([s * (LW - 0.05), NHA0 + 0.06, LZ + LHD + 0.008], 'z', 0.8); bolt([s * (LW - 0.05), NHA0 + LH - 0.05, LZ + LHD + 0.008], 'z', 0.8);
      bolt([s * 0.3, NHA0 + LH + CAPH + 0.001, 0.004], 'y', 0.8);
    }
    /* ---- 刀與鐵塊 ---- */
    piece('blade', { iron: true, sum: { m: 'mat', t0: 0.8, t1: 0.93, k: 0.5 } });
    bladeGeo([0, E_UP0, BZ]);
    box({ c: [0, E_UP0 + (MB + MT) / 2, (MZ0 + MZ1) / 2], h: [0.545, (MT - MB) / 2, (MZ1 - MZ0) / 2], mat: 'iron', r: 0.008, rough: 0.0018, chip: 0.003 });
    for (s = -1; s <= 1; s += 2) box({ c: [s * 0.5625, E_UP0 + (MB + MT) / 2, BZ], h: [0.0175, (MT - MB) / 2 - 0.01, 0.022], mat: 'iron', r: 0.003, rough: 0.001 });
    for (i = 0; i < 5; i++) for (j = 0; j < 2; j++) bolt([-0.4 + i * 0.2, E_UP0 + MB + 0.07 + j * 0.16, MZ1 + 0.002], 'z', 0.9);
    torus({ c: [0, E_UP0 + MT + 0.035, BZ], R: 0.03, r: 0.009, m: 6, n: 14 });
    box({ c: [0, E_UP0 + MT + 0.005, BZ], h: [0.03, 0.008, 0.025], mat: 'iron', r: 0.003, rough: 0.001 });
    /* ---- 鐵環（兩根立柱正面低處） ---- */
    for (s = -1; s <= 1; s += 2) {
      piece(s < 0 ? 'ringL' : 'ringR', { iron: true, sum: { m: 'mat', t0: 0.83 + (s + 1) * 0.01, t1: 0.92 + (s + 1) * 0.01, k: 0.25 } });
      box({ c: [s * UX, RGY, UD + 0.005], h: [0.036, 0.046, 0.005], open: '-z', mat: 'iron', r: 0.003, rough: 0.001 });
      bolt([s * UX - 0.022, RGY + 0.03, UD + 0.01], 'z', 0.6); bolt([s * UX + 0.022, RGY - 0.03, UD + 0.01], 'z', 0.6);
      torus({ c: [s * UX, RGY - 0.012, UD + 0.026], R: 0.019, r: 0.0075, m: 6, n: 12, rot: [0, PI / 2, 0] });
      torus({ c: [s * UX, RGY - 0.08, UD + 0.032], R: 0.062, r: 0.012, m: 7, n: 22, rot: [0, s * 0.55, 0] });
    }
    /* ---- 柳條籃 ---- */
    piece('basket', { sum: { m: 'mat', t0: 0.85, t1: 0.96, k: 0.2 } });
    lathe({ c: [0, DH, BKZ], axis: 'y', n: 30, ln: 16, mat: 'wick', rough: 0.004, ur: 0.29,
      lprof: [[0.205, 0], [0.25, 0.14], [0.285, 0.265], [0.314, 0.292], [0.287, 0.309], [0.242, 0.14], [0.2, 0.024], [0, 0.024]],
      prof: [[0, 0], [0.19, 0], [0.215, 0.012], [0.25, 0.14], [0.285, 0.265], [0.306, 0.282], [0.316, 0.3], [0.305, 0.32], [0.285, 0.308], [0.278, 0.275], [0.242, 0.14], [0.21, 0.032], [0.19, 0.024], [0, 0.024]],
      ex: function (k) { return LOW ? k === 3 || k === 4 ? 1 : 0 : k >= 5 && k <= 9 ? 1 : 0; } });
  }

  /* 把總緩衝變成 BufferGeometry */
  function finish() {
    var g = new THREE.BufferGeometry(), n = GB.pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), i;
    for (i = 0; i < n; i++) { si[i * 4] = GB.sk[i]; sw[i * 4] = 1; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(GB.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(GB.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(GB.col, 3));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(GB.am, 4));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(GB.ad, 4));
    g.setAttribute('aW', new THREE.Float32BufferAttribute(GB.aw, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(GB.idx, 1) : new THREE.Uint16BufferAttribute(GB.idx, 1));
    g.computeBoundingSphere();
    D.verts = n; D.tris = GB.idx.length / 3;
    GB = null;
    return g;
  }

  /* 鐵鍊的一節：長圓形的環（中心線兩段直線 + 兩個半圓），沿著中心線掃一圈圓截面 */
  function linkGeo() {
    var ls = 0.018, rb = 0.019, rw = 0.0085, NS = 18, NC = 6, pts = [], i, j, P = [], Nn = [], C = [], AM = [], AD = [], I = [];
    for (i = 0; i < NS; i++) {
      var u = i / NS * (2 * PI * rb + 4 * ls), x, y, tx, ty, a, L1 = 2 * ls, L2 = PI * rb;
      if (u < L1) { x = rb; y = -ls + u; tx = 0; ty = 1; }
      else if (u < L1 + L2) { a = (u - L1) / rb; x = rb * Math.cos(a); y = ls + rb * Math.sin(a); tx = -Math.sin(a); ty = Math.cos(a); }
      else if (u < 2 * L1 + L2) { x = -rb; y = ls - (u - L1 - L2); tx = 0; ty = -1; }
      else { a = PI + (u - 2 * L1 - L2) / rb; x = rb * Math.cos(a); y = -ls + rb * Math.sin(a); tx = -Math.sin(a); ty = Math.cos(a); }
      pts.push([x, y, tx, ty]);
    }
    if (LOW) {                                                                 // 低面數版：六邊形的環、三角形的截面（粗一點，看起來才一樣重）。同時出現將近一百節，每一節都要省
      var q = 0.924, e = 0.383;
      pts = [[rb, -ls, e, q], [rb, ls, -e, q], [0, ls + rb, -1, 0], [-rb, ls, -e, -q], [-rb, -ls, e, -q], [0, -ls - rb, 1, 0]];
      NS = 6; NC = 3; rw *= 1.2;
    }
    for (i = 0; i < NS; i++) for (j = 0; j < NC; j++) {
      var p = pts[i], b = j / NC * TAU, nx = p[3], ny = -p[2], cb = Math.cos(b), sb = Math.sin(b);   // (nx, ny) = 中心線往外的法線
      var ox = nx * cb, oy = ny * cb, oz = sb;
      P.push(p[0] + ox * rw, p[1] + oy * rw, oz * rw); Nn.push(ox, oy, oz);
      var t = 0.75 + 0.5 * h1(i * 3.1 + j * 7.7);
      C.push(0.05 * t, 0.032 * t, 0.022 * t); AM.push(0.72, 0.45, 0, 0); AD.push(1, 0, 0.8, 0.85 + 0.15 * cb);
      var i1 = (i + 1) % NS, j1 = (j + 1) % NC;
      I.push(i * NC + j, i1 * NC + j, i1 * NC + j1, i * NC + j, i1 * NC + j1, i * NC + j1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(AM, 4)); g.setAttribute('aD', new THREE.Float32BufferAttribute(AD, 4));
    g.setIndex(I);
    return g;
  }

  /* ==================================================================== 貼圖（Canvas 程序化） */
  function phash(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function pn(x, y, px, py) {                                               // 可無縫拼接的值雜訊（週期 px、py）
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py, x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
    var a = phash(x0, y0), b = phash(x1, y0), c = phash(x0, y1), d = phash(x1, y1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function pf(x, y, px, py, oct) { var s = 0, a = 0.5, f = 1, i; for (i = 0; i < oct; i++) { s += a * pn(x * f, y * f, px * f, py * f); a *= 0.5; f *= 2; } return s; }
  function dataTex(cv, srgb) {
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    return t;
  }
  /* 風化橡木：u = 沿著木紋（一張 = 1.6 公尺）、v = 橫越木紋（一張 = 0.42 公尺）。
   * R = 明暗（年輪的晚材是深色細線、纖維、木髓線的斑點、節眼）、G = 高度（風化後早材被沖蝕、晚材凸起；裂縫最低）、B = 乾裂 */
  function oakTex() {
    var S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
    var g = cv.getContext('2d'), id = g.createImageData(S, S), d = id.data, rn = SG.rng(9137), cr = [], kn = [], i, x, y, u, v;
    for (i = 0; i < 11; i++) cr.push({ v: rn(), u: rn(), len: 0.18 + 0.55 * rn(), w: 0.0018 + 0.0035 * rn(), ph: rn() * TAU, amp: 0.002 + 0.006 * rn(), f: 1 + Math.floor(rn() * 3) });
    for (i = 0; i < 2; i++) kn.push({ u: rn(), v: rn(), r: 0.025 + 0.03 * rn() });
    for (y = 0; y < S; y++) {
      v = y / S;
      for (x = 0; x < S; x++) {
        u = x / S;
        var w1 = pf(u * 3, v * 4, 3, 4, 3), w2 = pf(u * 9 + 3.3, v * 2, 9, 2, 2), kw = 0, kc = 0, k, c;
        for (k = 0; k < kn.length; k++) {
          c = kn[k]; var du = u - c.u, dv = v - c.v; du -= Math.round(du); dv -= Math.round(dv); du *= 0.26;
          var dd = Math.sqrt(du * du + dv * dv), q = Math.exp(-dd * dd / (c.r * c.r * 4));
          kw += q * 0.9 * Math.sign(dv || 1) * c.r * 8; kc = Math.max(kc, Math.exp(-dd * dd / (c.r * c.r * 0.35)));
        }
        var ring = v * 46 + (w1 - 0.5) * 3.2 + (w2 - 0.5) * 0.6 + kw * 6;
        var ph = ring - Math.floor(ring), late = Math.pow(Math.max(0, 1 - Math.abs(ph - 0.82) * 5), 1.6);
        var fib = pn(u * 6, v * 180, 6, 180), fib2 = pn(u * 24 + 7, v * 320, 24, 320);
        var ray = pn(u * 64, v * 30, 64, 30); ray = ray > 0.86 ? (ray - 0.86) * 4 : 0;
        var tone = 0.6 - 0.3 * late + (fib - 0.5) * 0.24 + (fib2 - 0.5) * 0.12 + (w2 - 0.5) * 0.22 + ray * 0.25 - kc * 0.4;
        var ht = 0.5 + 0.28 * late - 0.1 * (1 - late) * fib + (fib2 - 0.5) * 0.1 + kc * 0.15;
        var ck = 0;
        for (k = 0; k < cr.length; k++) {
          c = cr[k]; var a = u - c.u; a -= Math.floor(a);
          if (a > c.len) continue;
          var tp = Math.pow(Math.sin(PI * a / c.len), 0.6), cv0 = c.v + c.amp * Math.sin(u * TAU * c.f + c.ph) + 0.0015 * Math.sin(u * TAU * 23 + c.ph), dv2 = v - cv0;
          dv2 -= Math.round(dv2);
          var wd = c.w * tp; if (wd <= 0) continue;
          ck = Math.max(ck, cl(1 - Math.abs(dv2) / wd, 0, 1) * Math.min(1, tp * 1.5));
        }
        var o = (y * S + x) * 4;
        d[o] = cl(tone * 255, 0, 255); d[o + 1] = cl((ht * (1 - ck)) * 255, 0, 255); d[o + 2] = cl(ck * 255, 0, 255); d[o + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
    return dataTex(cv, false);
  }
  /* 符文帶：96 × 4096，左柱用下半、右柱用上半（每格約 1.6 公釐）。R = 刻痕、G = 發光的核心、B = 外暈（模糊過的筆畫） */
  function runeTex() {
    var W = 96, H = 4096, rn = SG.rng(5150), cvs = [0, 1, 2].map(function () { var c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); return c; });
    var glyphs = [], half, y, gap = [[0.255, 0.325], [0.64, 0.71]];
    function bad(rv) { for (var i = 0; i < gap.length; i++) if (rv > gap[i][0] - 0.02 && rv < gap[i][1] + 0.02) return true; return false; }
    for (half = 0; half < 2; half++) {
      for (y = 0.02; y < 0.97;) {
        if (bad(y)) { y += 0.012; continue; }
        var hgt = 0.03 + 0.012 * rn();
        if (bad(y + hgt)) { y += 0.012; continue; }
        glyphs.push({ half: half, rv: y + hgt / 2, s: hgt, seed: rn() });
        y += hgt + 0.012 + 0.008 * rn();
      }
    }
    function px(rv, half) { return H - (half * 0.5 + rv * 0.5) * H; }   // 畫布 y（翻轉之後 v = 0 在底部）
    function draw(g0, lw, blur) {
      var g = g0, tmp = null;
      if (blur) { tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; g = tmp.getContext('2d'); }   // 模糊：整張畫完再一次模糊（每一筆各自模糊很慢）
      g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = lw;
      glyphs.forEach(function (G) {
        var r = SG.rng(Math.floor(G.seed * 1e6)), cy = px(G.rv, G.half), hh = G.s * 0.5 * H * 0.5, hw = Math.min(30, hh * 0.85), cx = W / 2, k, n, t;
        g.beginPath();
        var two = r() < 0.25;
        if (two) { g.moveTo(cx - hw * 0.45, cy - hh); g.lineTo(cx - hw * 0.45, cy + hh); g.moveTo(cx + hw * 0.45, cy - hh); g.lineTo(cx + hw * 0.45, cy + hh); }
        else { g.moveTo(cx, cy - hh); g.lineTo(cx, cy + hh); }
        n = 1 + Math.floor(r() * 3);
        for (k = 0; k < n; k++) {
          var yy = cy + (r() * 1.6 - 0.8) * hh, sd = r() < 0.5 ? -1 : 1, dy = (r() < 0.5 ? -1 : 1) * hh * (0.35 + 0.4 * r()), x0 = two ? cx + sd * hw * 0.45 : cx;
          t = r();
          if (t < 0.6) { g.moveTo(x0, yy); g.lineTo(cx + sd * hw, yy + dy); }
          else if (t < 0.8) { g.moveTo(x0, yy); g.lineTo(cx + sd * hw, yy + dy * 0.5); g.lineTo(x0, yy + dy); }
          else { g.moveTo(cx - hw, yy); g.lineTo(cx + hw, yy + dy * 0.4); }
        }
        g.stroke();
        if (r() < 0.3) { g.beginPath(); g.arc(cx + (r() - 0.5) * hw, cy + (r() - 0.5) * hh, hw * (0.22 + 0.15 * r()), 0, TAU); g.stroke(); }
        if (r() < 0.35) { g.beginPath(); g.arc(cx + (r() < 0.5 ? -1 : 1) * hw * 0.75, cy + (r() - 0.5) * hh * 1.4, lw * 0.9, 0, TAU); g.fill(); }
      });
      // 兩側的邊線（一段段，避開鐵箍）
      g.beginPath();
      [0, 1].forEach(function (half) {
        var segs = [[0.0, gap[0][0] - 0.01], [gap[0][1] + 0.01, gap[1][0] - 0.01], [gap[1][1] + 0.01, 1.0]];
        segs.forEach(function (sg) { [8, W - 8].forEach(function (xx) { g.moveTo(xx, px(sg[0] + 0.004, half)); g.lineTo(xx, px(sg[1] - 0.004, half)); }); });
      });
      g.lineWidth = lw * 0.55; g.stroke();
      if (tmp) { g0.filter = 'blur(' + blur + 'px)'; g0.drawImage(tmp, 0, 0); g0.filter = 'none'; }
    }
    draw(cvs[0].getContext('2d'), 6.5, 0);
    draw(cvs[1].getContext('2d'), 2.4, 0.6);
    draw(cvs[2].getContext('2d'), 7, 7);
    var out = document.createElement('canvas'); out.width = W; out.height = H;
    var go = out.getContext('2d'), od = go.createImageData(W, H), A = cvs[0].getContext('2d').getImageData(0, 0, W, H).data, B = cvs[1].getContext('2d').getImageData(0, 0, W, H).data, C = cvs[2].getContext('2d').getImageData(0, 0, W, H).data, i;
    for (i = 0; i < W * H * 4; i += 4) { od.data[i] = A[i]; od.data[i + 1] = B[i]; od.data[i + 2] = Math.min(255, C[i] * 1.6); od.data[i + 3] = 255; }
    go.putImageData(od, 0, 0);
    var t = dataTex(out, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }
  /* 地上的裂縫：512 × 512 張在 6.4 × 6.4 公尺上。R = 裂開的深色、G = 透出的光（核心＋柔邊）、B = 沿著裂開的路徑離起點多遠（0..1） */
  var CRS = 6.4, CRZ = -0.5, crackPts = [];
  function crackTex() {
    var S = 512, rn = SG.rng(2718), segs = [], roots = [[-UX, 0], [UX, 0], [0, -0.5], [-DX, DZ0], [DX, DZ0], [-DX, DZ1], [DX, DZ1], [0, -2.6], [-1.23, 1.7], [1.1, 1.3], [-1.0, -1.3], [1.0, -1.4]], MAXD = 3.0;
    function grow(x, z, a, d, w, depth) {
      var n = 5 + Math.floor(rn() * 9), i;
      for (i = 0; i < n; i++) {
        var l = 0.06 + 0.12 * rn(), nx = x + Math.cos(a) * l, nz = z + Math.sin(a) * l;
        if (Math.abs(nx) > CRS / 2 - 0.15 || Math.abs(nz - CRZ) > CRS / 2 - 0.15) return;
        segs.push({ x0: x, z0: z, x1: nx, z1: nz, d0: d, d1: d + l, w: w });
        x = nx; z = nz; d += l; w *= 0.9; a += (rn() - 0.5) * 0.9;
        if (depth < 3 && rn() < 0.22) grow(x, z, a + (rn() < 0.5 ? -1 : 1) * (0.5 + 0.6 * rn()), d, w * 0.75, depth + 1);
      }
    }
    roots.forEach(function (r) { var k, n = 3 + Math.floor(rn() * 3), a0 = rn() * TAU; for (k = 0; k < n; k++) grow(r[0], r[1], a0 + k * TAU / n + (rn() - 0.5) * 0.8, 0, 4.5 + rn() * 2, 0); });
    var cv = [0, 1, 2].map(function () { var c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.lineCap = 'round'; return c; });
    function P(x, z) { return [(x / CRS + 0.5) * S, ((z - CRZ) / CRS + 0.5) * S]; }
    var gB = cv[2].getContext('2d');
    segs.slice().sort(function (a, b) { return b.d0 - a.d0; }).forEach(function (s) {          // 距離：寬筆畫、近的蓋在遠的上面
      var a = P(s.x0, s.z0), b = P(s.x1, s.z1), v = Math.round(cl(s.d0 / MAXD, 0, 1) * 255);
      gB.strokeStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; gB.lineWidth = s.w * 2.6 + 9; gB.beginPath(); gB.moveTo(a[0], a[1]); gB.lineTo(b[0], b[1]); gB.stroke();
    });
    var gR = cv[0].getContext('2d'), gG = cv[1].getContext('2d');
    segs.forEach(function (s) {
      var a = P(s.x0, s.z0), b = P(s.x1, s.z1);
      gR.strokeStyle = '#fff'; gR.lineWidth = Math.max(0.8, s.w); gR.beginPath(); gR.moveTo(a[0], a[1]); gR.lineTo(b[0], b[1]); gR.stroke();
      crackPts.push([(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, s.d0 / MAXD, s.w]);
    });
    // 柔邊：先畫在另一張畫布上，整張模糊一次再貼回來（每一筆各自模糊會慢上幾十倍）
    var tmp = document.createElement('canvas'); tmp.width = tmp.height = S; var gT = tmp.getContext('2d'); gT.lineCap = 'round';
    segs.forEach(function (s) { var a = P(s.x0, s.z0), b = P(s.x1, s.z1); gT.strokeStyle = '#fff'; gT.lineWidth = s.w * 1.6 + 3; gT.beginPath(); gT.moveTo(a[0], a[1]); gT.lineTo(b[0], b[1]); gT.stroke(); });
    gG.filter = 'blur(5px)'; gG.globalAlpha = 0.55; gG.drawImage(tmp, 0, 0);
    gG.filter = 'none'; gG.globalAlpha = 1;
    segs.forEach(function (s) { var a = P(s.x0, s.z0), b = P(s.x1, s.z1); gG.strokeStyle = '#fff'; gG.lineWidth = Math.max(0.6, s.w * 0.45); gG.beginPath(); gG.moveTo(a[0], a[1]); gG.lineTo(b[0], b[1]); gG.stroke(); });
    var out = document.createElement('canvas'); out.width = out.height = S;
    var go = out.getContext('2d'), od = go.createImageData(S, S), A = cv[0].getContext('2d').getImageData(0, 0, S, S).data, B = cv[1].getContext('2d').getImageData(0, 0, S, S).data, C = cv[2].getContext('2d').getImageData(0, 0, S, S).data, i;
    for (i = 0; i < S * S * 4; i += 4) { od.data[i] = A[i]; od.data[i + 1] = B[i]; od.data[i + 2] = C[i]; od.data[i + 3] = 255; }
    go.putImageData(od, 0, 0);
    var t = dataTex(out, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* ==================================================================== 著色器（在怪物材質上加） */
  var NP = 32;
  var V_H = `
attribute vec4 aW;
uniform vec4 uPc[NPC];
varying vec4 vW;
varying vec4 vPc;
`;
  var V_B = `
vW = aW; vPc = uPc[int(skinIndex.x + 0.5)];
`;
  var F_H = `
varying vec4 vW;
varying vec4 vPc;
uniform sampler2D tOak;
uniform sampler2D tRune;
uniform vec4 uRune;          // 點燃到哪裡（0..1，由下往上）、亮度、閃爍、刻痕的深淺
uniform vec4 uRuneR;         // 符文帶的 y0、1/(y1-y0)、立柱內緣的 x、1/柱寬
uniform vec3 uRuneC0;        // 符文核心：餘燼金
uniform vec3 uRuneC1;        // 符文外暈：紫
uniform vec3 uArcC;          // 召喚的魔力色
uniform vec3 uEmbC;          // 燒成灰燼時的餘燼色
vec3 sE = vec3(0.0);
float sMet = 0.0, sCrk = 0.0;
`;
  var F_C = `
{
  vec3 P = vRest;
  float kind = vW.z;
#ifdef PC_BAKED
  // 花紋已經畫進貼圖（js/propcap.js），透明度 = 裂縫。近看再疊回木紋貼圖比較細的那一層：清楚的減掉模糊的
  sCrk = pcMask;
  if (kind < 2.5) {
    vec2 ou = vec2(vW.x * 0.625, vW.y * 2.38); vec4 ok = texture2D(tOak, ou), lo = texture2D(tOak, ou, 3.0);
    diffuseColor.rgb *= (0.42 + 1.03 * ok.r) / (0.42 + 1.03 * lo.r) * (1.0 - 0.95 * ok.b) / (1.0 - 0.85 * lo.b) * (1.0 + 1.1 * (ok.g - lo.g));
    sCrk = max(sCrk * 0.6, ok.b);
  }
#else
  vec4 nz = texture2D(uNoiseT, P.xy * 0.29 + P.z * 0.21);
  if (kind < 2.5) {
    // 橡木：木紋貼圖沿著木材的長軸（vW.x = 沿長軸的公尺數、vW.y = 繞著橫截面的公尺數），兩個尺度疊起來避免重複
    vec4 ok = texture2D(tOak, vec2(vW.x * 0.625, vW.y * 2.38));
    vec4 o2 = texture2D(tOak, vec2(vW.x * 0.23 + 0.37, vW.y * 0.9 + 0.53));
    diffuseColor.rgb *= 0.42 + 1.05 * ok.r * (0.82 + 0.36 * o2.r);
    sCrk = max(ok.b, o2.b * 0.85);
    diffuseColor.rgb *= 1.0 - 0.85 * sCrk;
    gH += (ok.g - 0.5) * 0.004 - sCrk * 0.006;
    gRough += sCrk * 0.12 - ok.g * 0.06;
    // 鐵件流下來的鏽水痕（vW.w：離上方的鐵件多近）
    float st = vW.w * smoothstep(0.3, 0.8, texture2D(uNoiseT, vec2(vW.y * 1.9 + P.z * 0.3, P.y * 0.11)).r * 0.75 + nz.b * 0.35);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.03, 0.012), st * 0.78);
  } else if (kind < 3.5) {                             // 柳條：在下面，會跟著近看的距離算
  } else if (kind < 4.5) {
    // 鋼刀：沿刀身的磨痕、舊刀身的暗斑與鏽點、磨亮的刃口斜面（vW.w = 1）
    float bev = vW.w;
    float brush = texture2D(uNoiseT, vec2(vW.x * 0.35, vW.y * 14.0)).r * 0.6 + texture2D(uNoiseT, vec2(vW.x * 0.9 + 0.3, vW.y * 31.0)).b * 0.4;
    float pat = smoothstep(0.42, 0.72, nz.g * 0.65 + texture2D(uNoiseT, P.xy * 2.1 + 0.2).r * 0.55);
    float rs = smoothstep(0.66, 0.8, texture2D(uNoiseT, P.xy * 4.3 + 0.61).r) * (1.0 - bev);
    diffuseColor.rgb *= (0.6 + 0.62 * brush) * mix(1.0, 0.62, smoothstep(0.02, 0.4, vW.y));   // 越靠上（離刃口越遠）越暗、越舊
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.1, 0.095), pat * 0.6 * (1.0 - bev));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.06, 0.02), rs * 0.85);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.79, 0.8), bev * 0.45);
    gRough += pat * 0.22 - bev * 0.14 + rs * 0.45 + (brush - 0.5) * 0.2 + smoothstep(0.05, 0.4, vW.y) * 0.08;
    sMet = -rs * 0.75;
    gH += (brush - 0.5) * 0.0006 - rs * 0.0015;
  } else {
    // 鐵：發黑的鐵上斑駁的鏽（vW.w = 這一件生鏽的程度）
    float r = smoothstep(0.42, 0.74, nz.r * 0.65 + texture2D(uNoiseT, P.zy * 1.9 + P.x * 1.3).g * 0.5) * vW.w;
    float r2 = smoothstep(0.55, 0.85, texture2D(uNoiseT, P.xy * 5.1 + P.z * 3.0).r) * vW.w;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.052, 0.017) * (0.55 + 0.9 * nz.b), max(r, r2 * 0.8));
    gRough += max(r, r2) * 0.32;
    sMet = -max(r, r2) * 0.6;
    gH -= r2 * 0.002;
  }
#endif
#ifndef PC_BAKING
  if (kind > 2.5 && kind < 3.5) {
    // 柳條：橫向的編條一上一下繞過直立的骨條；vW.w = 籃緣（斜纏的粗條）
    float su = vW.x / 0.034, sv = vW.y / (vW.w > 0.5 ? 0.012 : 0.024);
    if (vW.w > 0.5) su += sv * 0.55;
    float row = floor(sv), ov = mod(floor(su) + row, 2.0);
    float wv = abs(fract(sv) - 0.5) * 2.0, strand = 1.0 - wv * wv;
    float hump = 1.0 - pow(abs(fract(su) - 0.5) * 2.0, 2.0);
    float hgt = strand * (0.55 + 0.45 * mix(hump, 1.0 - hump, ov));
    float rt = fract(sin(row * 12.9898 + floor(su * 0.25) * 4.1) * 43758.5453);
    diffuseColor.rgb *= (0.4 + 0.75 * hgt) * (0.8 + 0.4 * rt) * (1.0 - 0.55 * smoothstep(0.8, 1.0, wv));
    gH += hgt * 0.004;
    gRough += (1.0 - hgt) * 0.1;
  }
  // 符文：刻在立柱的正面，點燃之後發光（核心金、外暈紫）
  if (kind > 1.5 && kind < 2.5) {
    float rv = (P.y - uRuneR.x) * uRuneR.y;
    vec2 ru = vec2((abs(P.x) - uRuneR.z) * uRuneR.w, rv * 0.5 + (P.x > 0.0 ? 0.5 : 0.0));
    if (rv > 0.0 && rv < 1.0) {
      vec3 rt = texture2D(tRune, ru).rgb;
      diffuseColor.rgb *= 1.0 - uRune.w * rt.r;
      gH -= rt.r * 0.003;
      float lit = 1.0 - smoothstep(uRune.x - 0.06, uRune.x, rv);
      float fr = exp(-abs(rv - uRune.x) * 24.0) * step(rv, uRune.x + 0.03);
      float tw = 0.8 + 0.2 * sin(uTime * 2.7 + rv * 37.0) * sin(uTime * 1.3 + rv * 11.0);
      sE += (uRuneC0 * rt.g * (0.8 + 2.5 * fr) + uRuneC1 * rt.b * rt.b * (0.07 + 1.0 * fr)) * (lit * uRune.y * uRune.z * tw);
    }
  }
#endif
}
`;
  var F_P = `
metalnessFactor = clamp(metalnessFactor + sMet, 0.0, 1.0);
`;
  var F_E = `
{
  // 召喚中被魔力托著：輪廓一圈紫光、木頭裡細細的脈紋、裂縫透光
  float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  if (vPc.y > 0.003) {
    float vn = texture2D(uNoiseT, vRest.xy * 0.55 + vRest.z * 0.37 + uTime * 0.04).r;
    vn = (1.0 - smoothstep(0.0, 0.018, abs(vn - 0.5))) * smoothstep(0.45, 0.62, texture2D(uNoiseT, vRest.zy * 0.3 - uTime * 0.02).g);
    sE += uArcC * vPc.y * (fr * 0.5 + vn * 0.9 + sCrk * 1.6 + 0.01);
  }
  // 燒成灰燼：裂縫透出餘燼、表面一塊塊燒紅
  if (vPc.z > 0.003) {
    float hot = smoothstep(0.5, 0.78, texture2D(uNoiseT, vRest.xy * 1.7 + vRest.z * 1.3 + uTime * 0.05).r);
    sE += uEmbC * vPc.z * (sCrk * 2.2 + hot * 0.45 + 0.02);
  }
  sE += uArcC * vPc.w * (0.03 + fr * 0.6 + sCrk * 0.8);                    // 落定的那一下：輪廓與裂縫閃一下（不整片染色）
  totalEmissiveRadiance += sE;
}
`;
  var U = null, PC = null;
  function patch(src, a, b, name) { if (src.indexOf(a) < 0) console.warn('scaffold: shader anchor not found: ' + name); return src.replace(a, b); }
  function makeMat(tOak, tRune) {
    var m = SG.cmat.make({ detA: 'rock', detB: 'burlap', scaleA: 7.0, scaleB: 9.0, bumpA: 0.0015, bumpB: 0.002, rim: [0.035, 0.045, 0.08, 3.0], charLight: 0.55 }), base = m.onBeforeCompile;
    PC = new Float32Array(NP * 4);
    U = { uPc: { value: PC }, tOak: { value: tOak }, tRune: { value: tRune }, uRune: { value: new THREE.Vector4(0, 0, 1, 0.72) },
      uRuneR: { value: new THREE.Vector4(RUNE_Y0, 1 / (RUNE_Y1 - RUNE_Y0), UX - UW + 0.033, 1 / (2 * UW - 0.066)) },
      uRuneC0: { value: new THREE.Vector3(2.0, 0.84, 0.16) }, uRuneC1: { value: new THREE.Vector3(0.42, 0.07, 1.2) },
      uArcC: { value: new THREE.Vector3(0.55, 0.32, 1.9) }, uEmbC: { value: new THREE.Vector3(2.6, 0.75, 0.16) } };
    m.customProgramCacheKey = function () { return 'scaffold-wood'; };
    m.onBeforeCompile = function (sh) {
      base(sh);
      for (var k in U) sh.uniforms[k] = U[k];
      var v = sh.vertexShader, f = sh.fragmentShader;
      v = patch(v, '#include <common>', '#include <common>\n' + V_H.replace('NPC', NP), 'v-common');
      v = patch(v, '#include <begin_vertex>', '#include <begin_vertex>\n' + V_B, 'v-begin');
      f = patch(f, '#include <common>', '#include <common>\n' + F_H, 'f-common');
      f = f.split('uDiss.a').join('vPc.x');
      f = patch(f, 'smoothstep(0.09, 0.0, e) * 6.0 + smoothstep(0.25, 0.0, e) * 0.8', 'smoothstep(0.05, 0.0, e) * 4.5 + smoothstep(0.18, 0.0, e) * 0.28', 'f-diss-band');   // 溶解邊緣的光收窄、調暗（大面的鋼刀上不會變成一整片紫）
      f = dissNoise(f);
      f = patch(f, 'diffuseColor.rgb *= gTone;', 'diffuseColor.rgb *= gTone;\n' + F_C, 'f-color');
      f = patch(f, 'float metalnessFactor = vM.y * (1.0 - uStone);', 'float metalnessFactor = vM.y * (1.0 - uStone);\n' + F_P, 'f-metal');
      f = patch(f, 'totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);', 'totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);\n' + F_E, 'f-emis');
      sh.vertexShader = v; sh.fragmentShader = f;
    };
    return m;
  }
  /* 溶解的雜訊加密：怪物材質的尺度是給一兩公尺的身體用的，在平整的刀面、木板上會變成一大片一起出現 */
  function dissNoise(f) {
    var a = 'texture2D(uNoiseT, vRest.xy * 0.9 + vRest.z * 0.37).r * 0.65 + texture2D(uNoiseT, vRest.zy * 2.1).g * 0.35';
    if (f.indexOf(a) < 0) console.warn('scaffold: dissolve noise anchor not found');
    return f.split(a).join('texture2D(uNoiseT, vRest.xy * 2.3 + vRest.z * 0.9).r * 0.65 + texture2D(uNoiseT, vRest.zy * 4.7).g * 0.35');
  }
  function makeDepth(m) {                                                    // 陰影：每一件燒掉的進度也要跟著
    var d = SG.cmat.depth(m), base = d.onBeforeCompile;
    d.customProgramCacheKey = function () { return 'scaffold-depth'; };
    d.onBeforeCompile = function (sh) {
      base(sh);
      sh.uniforms.uPc = U.uPc;
      sh.vertexShader = patch(patch(sh.vertexShader, '#include <common>', '#include <common>\nuniform vec4 uPc[' + NP + '];\nvarying float vDs;\n', 'd-common'), '#include <begin_vertex>', '#include <begin_vertex>\nvDs = uPc[int(skinIndex.x + 0.5)].x;\n', 'd-begin');
      sh.fragmentShader = dissNoise(patch(sh.fragmentShader, '#include <common>', '#include <common>\nvarying float vDs;\n', 'df-common').split('uDiss.a').join('vDs'));
    };
    return d;
  }
  /* 地上的裂縫：預乘透明度（顏色 = 透出的光、alpha = 裂開的深色），不吃燈光 */
  function makeCrackMat(t) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      uniforms: { tCrack: { value: t }, uP: { value: new THREE.Vector4() }, uC0: { value: new THREE.Vector3(2.4, 1.2, 0.3) }, uC1: { value: new THREE.Vector3(0.5, 0.14, 1.2) }, uTime: { value: 0 }, tNoise: { value: SG.assets.tex.noise } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
uniform sampler2D tCrack; uniform sampler2D tNoise; uniform vec4 uP; uniform vec3 uC0; uniform vec3 uC1; uniform float uTime;
varying vec2 vUv;
void main(){
  vec4 t = texture2D(tCrack, vUv);
  float vis = 1.0 - smoothstep(uP.x - 0.05, uP.x, t.b);                    // 裂縫沿著裂開的路徑長出去
  float fr = exp(-abs(t.b - uP.x) * 26.0) * step(t.b, uP.x + 0.02);       // 正在裂開的那一段比較亮
  float fl = 0.75 + 0.25 * texture2D(tNoise, vUv * 3.0 + vec2(uTime * 0.05, -uTime * 0.03)).r;
  float g = t.g;
  vec3 c = mix(uC1, uC0, smoothstep(0.35, 0.85, g)) * g * (1.0 + fr * 2.0) * fl;   // 核心金、往外淡成紫
  float a = clamp(t.r * 0.9 + g * 0.25, 0.0, 1.0) * vis * uP.z;
  gl_FragColor = vec4(c * vis * uP.y, a);
}`
    });
  }

  /* ==================================================================== 建立 */
  var group = null, mesh, mat, dmat, crack, crackMat, chain, chainMat, skel, warm = 0, tOak, tRune, tCrack;
  var V0 = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), E0 = new THREE.Euler(), M4 = new THREE.Matrix4(), SCV = new THREE.Vector3(), AXZ = new THREE.Vector3(0, 0, 1);
  var PN = {};
  D.init = function () {
    if (group) return;
    var t0 = performance.now(), geo, bn = [], inv = [], R = SG.gfx && SG.gfx.renderer;
    GB = { pos: [], nor: [], col: [], am: [], ad: [], aw: [], sk: [], idx: [] };
    build(); geo = finish();
    var t1 = performance.now(); tOak = oakTex(); var t2 = performance.now(); tRune = runeTex(); var t3 = performance.now(); tCrack = crackTex();
    D.prof = { geo: Math.round(t1 - t0), oak: Math.round(t2 - t1), rune: Math.round(t3 - t2), crack: Math.round(performance.now() - t3) };
    group = new THREE.Group();
    mat = makeMat(tOak, tRune); dmat = makeDepth(mat);
    pieces.forEach(function (p) {
      var c = p.pv || [(p.bb[0] + p.bb[3]) / 2, (p.bb[1] + p.bb[4]) / 2, (p.bb[2] + p.bb[5]) / 2], b = new THREE.Bone();
      b.position.set(c[0], c[1], c[2]); b.matrixAutoUpdate = false; b.updateMatrix(); group.add(b); bn.push(b); inv.push(new THREE.Matrix4().makeTranslation(-c[0], -c[1], -c[2]));
      p.bone = b; p.cv = new THREE.Vector3(c[0], c[1], c[2]); p.pos = new THREE.Vector3(); p.q = new THREE.Quaternion(); p.sc = 0; p.st = 0; p.k = 0;
      p.qr = new THREE.Quaternion(); p.ax = new THREE.Vector3(); p.vel = new THREE.Vector3(); p.top = p.bb[4]; p.arc = 0; p.fl = 0; p.burn = 0; p.heat = 0;
      PN[p.name] = p;
    });
    if (pieces.length > NP) console.warn('scaffold: too many pieces ' + pieces.length);
    skel = new THREE.Skeleton(bn, inv);
    mesh = new THREE.SkinnedMesh(geo, mat); mesh.bind(skel, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.customDepthMaterial = dmat;
    group.add(mesh);
    SG.pcap.use('scaffold', mesh, { names: pieces.map(function (p) { return p.name; }) });
    // 鐵鍊：實例化的鍊節（每一節的鏽色略有不同）
    chainMat = SG.cmat.make({ detA: 'rock', scaleA: 14, bumpA: 0.0012, rim: [0.03, 0.04, 0.07, 3.0], charLight: 0.55 });
    chain = new THREE.InstancedMesh(linkGeo(), chainMat, NLINK);
    chain.instanceMatrix.setUsage(THREE.DynamicDrawUsage); chain.frustumCulled = false; chain.castShadow = true; chain.receiveShadow = true;
    chain.customDepthMaterial = SG.cmat.depth(chainMat);
    for (var i = 0; i < NLINK; i++) { var tt = 0.75 + 0.5 * h1(i * 1.37); chain.setColorAt(i, new THREE.Color(tt * (1 + 0.4 * h1(i * 5.1)), tt, tt * 0.9)); chain.setMatrixAt(i, M4.makeScale(0, 0, 0)); }
    chain.instanceColor.needsUpdate = true;
    SG.pcap.use('chain', chain, { flat: true });
    group.add(chain);
    // 地上的裂縫
    crackMat = makeCrackMat(tCrack);
    crack = new THREE.Mesh(new THREE.PlaneGeometry(CRS, CRS), crackMat);
    crack.rotation.x = -PI / 2; crack.position.set(0, 0.012, CRZ); crack.renderOrder = 2; crack.frustumCulled = false;
    group.add(crack);
    group.position.set(0, -60, -6.5);
    SG.gfx.scene.add(group);
    // 預熱：先擺在地底下畫幾幀（著色器、陰影的深度材質、貼圖一起編譯上傳），畫過就自己藏起來，不靠 update 有沒有被呼叫
    warm = 3;
    mesh.onAfterRender = function () { if (warm > 0 && --warm === 0) { mesh.onAfterRender = function () {}; if (!D.on) { group.visible = false; group.position.y = 0; } } };
    if (R) { [tOak, tRune, tCrack].forEach(function (t) { R.initTexture(t); }); if (SG.ready) R.compile(SG.gfx.scene, SG.cam); }
    resetAll();
    group.visible = true; crack.visible = true;                              // 預熱的那幾幀要看得到（擺在地底 60 公尺）
    for (i = 0; i < pieces.length; i++) { pieces[i].sc = 1; setBone(pieces[i]); }
    chainVis(true);
    D.buildMs = Math.round(performance.now() - t0);
  };

  /* ==================================================================== 狀態 */
  var S = { t: 0, pt: 0, T: 1, x: 0, z: -6.5, yaw: 0, scale: 1, nhA: NHA0, eImp: 0, eUp: 0, e: 0, ev: 0, g: 40, lun: 1, lunT: 0, rune: 0, runeA: 0, runeK: 0, flick: 1, cr: [0, 0, 0], crC: 0,
    chainK: 0, chainTot: 0, la0: 0, chainOff: 0, dustT: 0, emb: 0, impT: -1, bounce: 0, lastTime: -1, mote: 0, dis: null, shook: 0 };
  var A = D.anchors = { lunette: new THREE.Vector3(), kneel: new THREE.Vector3(), ringL: new THREE.Vector3(), ringR: new THREE.Vector3(), blade: new THREE.Vector3(), top: new THREE.Vector3(), basket: new THREE.Vector3(), deckY: DH };
  var ARC = [0.75, 0.45, 2.4], GOLD = [2.4, 1.25, 0.32], SPK = [3.0, 1.6, 0.45], EMB = [2.6, 0.8, 0.18];
  // 定位點、粒子和打光使用與台體相同的局部到世界變換，含尚未顯示的召喚階段。
  function W(x, y, z, out) { return out.set(x, y, z).applyMatrix4(group.matrix); }
  function setBone(p) { var b = p.bone; b.position.copy(p.cv).add(p.pos); b.quaternion.copy(p.q); b.scale.setScalar(p.sc); b.updateMatrix(); }
  function shake(k) { var G = SG.game; if (G && D.shakeK > 0) G.shake = Math.max(G.shake || 0, k * D.shakeK); }
  function flash(x, y, z, c, k) { var L = SG.env && SG.env.hitLight; if (!L) return; W(x, y, z, V0); L.position.copy(V0); L.color.setRGB(c[0], c[1], c[2]); SG.fx.hitFlash(k); }
  function chainVis(v) { chain.visible = v; }
  function resetAll() {
    var i, p;
    S.open = S.fold = 0;
    for (i = 0; i < pieces.length; i++) { p = pieces[i]; p.st = 0; p.sc = 0; p.k = 0; p.pos.set(0, 0, 0); p.q.identity(); p.arc = p.fl = p.burn = p.heat = 0; p.clunked = false; p.gathered = false; setBone(p); }
    PC.fill(0);
    U.uRune.value.x = 0; U.uRune.value.y = 0;
    S.rune = 0; S.runeA = 0; S.runeFl = false; S.silent = false; S.cr[0] = S.cr[1] = S.cr[2] = 0; S.chainK = 0; S.impT = -1; S.bounce = 0; S.dis = null; S.ev = 0; S.lun = 1;
    crackMat.uniforms.uP.value.set(0, 0, 0, 0); crack.visible = false;
    D.ready = false; D.locked = false; D.impacted = false; D.impactT = -1; D.progress = 0;
    for (i = 0; i < NLINK; i++) chain.setMatrixAt(i, M4.makeScale(0, 0, 0));
    chain.instanceMatrix.needsUpdate = true; chainVis(false);
    mat.userData.u.uDiss.value.set(0.9, 0.5, 2.6, 0);
  }

  /* ==================================================================== API */
  D.floorAt = function (x, z) {
    if (!D.on || !D.ready) return 0;
    var dx = x - S.x, dz = z - S.z, c = Math.cos(S.yaw), s = Math.sin(S.yaw), lx = (dx * c - dz * s) / S.scale, lz = (dx * s + dz * c) / S.scale;
    return Math.abs(lx) < DX && lz > DZ0 && lz < DZ1 ? DH * S.scale : 0;
  };
  D.edge = function (x, z, out) {
    if (!D.on || !D.ready) return null;
    var dx = x - S.x, dz = z - S.z, c = Math.cos(S.yaw), s = Math.sin(S.yaw), lx = (dx * c - dz * s) / S.scale, lz = (dx * s + dz * c) / S.scale;
    var side = DX - Math.abs(lx), front = DZ1 - lz, back = lz - DZ0, nx = 0, nz = 0, d;
    if (side < front && side < back) { d = side; nx = lx < 0 ? -1 : 1; } else if (front < back) { d = front; nz = 1; } else { d = back; nz = -1; }
    out.d = d * S.scale; out.y = DH * S.scale; out.nx = nx * c + nz * s; out.nz = nz * c - nx * s;
    return out;
  };
  D.begin = function (o) {
    o = o || {};
    if (!group) D.init();
    warm = 0; mesh.onAfterRender = function () {};
    resetAll();
    S.x = o.x || 0; S.z = o.z === undefined ? -6.5 : o.z; S.yaw = o.yaw || 0;
    S.scale = o.scale > 0 ? o.scale : 1;
    D.neckH = o.neckH === undefined ? NH0 : cl(o.neckH, 0.4, 1.3);
    S.nhA = DH + D.neckH;
    S.eImp = S.nhA - CUT;
    D.travel = Math.max(0.6, Math.min(2.5, 3.92 - S.eImp));
    S.eUp = S.eImp + D.travel; S.e = S.eUp; S.ev = 0;
    S.g = 2 * D.travel / (D.dropTime * D.dropTime);
    // 鐵鍊的總長：刀升起時，從吊環到滑輪 A、繞過兩個滑輪、垂到右柱外側（末端離地約 1.75 公尺）
    S.la0 = YA - (S.eUp + MT + 0.06);
    S.chainTot = S.la0 + RA * PI / 2 + (XB - RA) + RB * PI / 2 + (YB - 1.75);
    group.position.set(S.x, 0, S.z); group.rotation.set(0, S.yaw, 0);
    group.scale.setScalar(S.scale); group.updateMatrix(); group.visible = false;
    S.t = 0; S.pt = 0;
    D.on = true; D.phase = 'ready';
    updAnchors();
  };
  D.hide = function () {
    if (!group) return;
    resetAll();
    group.visible = false; D.on = false; D.phase = 'idle';
  };

  /* ---------- 召喚 ---------- */
  D.summon = function (dur) {
    if (!D.on) D.begin({});
    dur = Math.max(1.2, dur || 3.6);
    resetAll();
    S.T = dur; S.pt = 0; D.phase = 'summon'; group.visible = true; crack.visible = true;
    mat.userData.u.uDiss.value.set(0.9, 0.5, 2.6, 0);
    pieces.forEach(function (p) {
      var s = p.sum; p.st = 1; p.sc = 0; p.clunked = false; p.gathered = false;
      p.t0 = s.t0 * dur; p.t1 = s.t1 * dur;
      p.tilt = new THREE.Vector3((h1(p.i * 3.1) - 0.5) * 0.12, (h1(p.i * 5.7) - 0.5) * 0.3, (h1(p.i * 7.3) - 0.5) * 0.12);
    });
  };
  /* 一件在召喚中的姿態：k = 0..1（t0 → t1） */
  function sumPose(p, k, dt) {
    var s = p.sum, m = s.m, e, i, y;
    p.pos.set(0, 0, 0); p.q.identity(); p.sc = 1;
    var aura = 0, diss = 0;
    if (m === 'rise') {
      var depth = p.top + 0.15, lift = s.k > 0.8 ? 0.07 : 0.04;
      if (k < 0.8) { e = 1 - Math.pow(1 - k / 0.8, 3); y = lerp(-depth, lift, e); E0.set(p.tilt.x * (1 - e), p.tilt.y * (1 - e) * 0.3, p.tilt.z * (1 - e)); p.q.setFromEuler(E0); }
      else { e = (k - 0.8) / 0.2; y = lift * (1 - e * e); }
      p.pos.y = y; aura = 1;
    } else if (m === 'slide') {
      var dd = s.len, ov = 0.06;
      if (k < 0.8) { e = 1 - Math.pow(1 - k / 0.8, 3); y = lerp(-dd, ov, e); }
      else { e = (k - 0.8) / 0.2; y = ov * (1 - e * e); }
      p.pos.set(s.dir[0] * y, s.dir[1] * y, s.dir[2] * y); aura = 1;
      E0.set(p.tilt.x * (1 - Math.min(1, k * 1.25)), 0, p.tilt.z * (1 - Math.min(1, k * 1.25))); p.q.setFromEuler(E0);
    } else if (m === 'arc') {
      // 從台子後方的地底升起、越過柱頂、往前移到正上方，最後砸進榫頭
      if (k < 0.8) {
        var u = k / 0.8, a = 1 - u, b0 = a * a * a, b1 = 3 * a * a * u, b2 = 3 * a * u * u, b3 = u * u * u;
        p.pos.set(0, b0 * -5.6 + b1 * 1.9 + b2 * 1.1 + b3 * 0.32, b0 * -2.6 + b1 * -2.6 + b2 * -0.5 + b3 * 0);
        E0.set(0.5 * a * a, 0, 0.14 * Math.sin(u * PI) - 0.06 * a); p.q.setFromEuler(E0);
      } else { e = (k - 0.8) / 0.2; p.pos.y = 0.32 * (1 - e * e); }
      aura = 1;
    } else if (m === 'drop') {
      var hh = s.h, op = p.name === 'lunUp' ? LOPEN : 0;
      if (k < 0.35) { diss = 1 - k / 0.35; p.pos.y = hh + op + 0.04 * Math.sin(k * 30); }
      else { e = (k - 0.35) / 0.65; p.pos.y = op + hh * (1 - e * e); }
      aura = 1;
    } else {                                                                  // 'mat'：由魔力的粒子凝聚成形，最後落定
      if (k < 0.72) { diss = 1 - sm(0, 0.72, k); p.pos.y = 0.06 + 0.02 * Math.sin(k * 14); }
      else { e = (k - 0.72) / 0.28; p.pos.y = 0.06 * (1 - e * e); }
      aura = 1;
      if (p.name === 'blade') p.pos.y += S.e - E_UP0;
    }
    if (p.name === 'lunLo' || p.name === 'lunUp') p.pos.y += S.nhA - NHA0;
    p.arc = aura; PC[p.i * 4] = diss;
  }
  function jointsOf(p) {
    if (p.joints) return p.joints;
    return [[p.cv.x, Math.max(p.bb[1], 0.02), p.cv.z]];
  }
  /* 就位前：魔力的粒子收攏到接頭 */
  function gatherAt(p) {
    var js = jointsOf(p), i, big = p.sum.k > 0.8;
    for (i = 0; i < js.length; i++) {
      W(js[i][0], js[i][1] + (p.name === 'lunLo' || p.name === 'lunUp' ? S.nhA - NHA0 : 0), js[i][2], V0);
      SG.fx.gather(V0.x, V0.y, V0.z, big ? 0.9 : 0.55, 0.3, rnd() < 0.5 ? ARC : GOLD, big ? 12 : 6, { size: 0.08 });
    }
  }
  /* 就位：重重一頓 */
  function clunk(p) {
    var js = jointsOf(p), i, k = p.sum.k, fx = SG.fx, iron = p.iron;
    for (i = 0; i < js.length; i++) {
      W(js[i][0], js[i][1] + (p.name === 'lunLo' || p.name === 'lunUp' ? S.nhA - NHA0 : 0), js[i][2], V0);
      if (!iron) { dustAt(V0.x, V0.y, V0.z, Math.round(3 + 6 * k), 0.35 + 0.5 * k, 0.6 + 0.8 * k); chipsAt(V0.x, V0.y + 0.05, V0.z, Math.round(3 + 6 * k), 1.5 + 2 * k); }
      sparksAt(V0.x, V0.y, V0.z, iron ? 8 : Math.round(2 + 5 * k), 2.2 + 2 * k, iron ? SPK : GOLD);
      motes(V0.x, V0.y + 0.1, V0.z, Math.round(3 + 5 * k), 0.5 + 0.4 * k);
    }
    if (k > 0.45) shake(0.12 + 0.35 * (k - 0.45));
    p.fl = 1;
    if (D.onClunk) { W(js[0][0], js[0][1], js[0][2], V1); try { D.onClunk(p.name, V1, k); } catch (e) { console.error(e); } }
  }
  function updSummon(dt) {
    var t = S.pt, T = S.T, k = t / T, i, p, fx = SG.fx;
    D.progress = cl(k, 0, 1);
    // 地面的裂縫：先裂開、透光，最後慢慢合上
    S.cr[0] = sm(0, 0.3, k); S.cr[1] = sm(0, 0.12, k) * (1 - 0.55 * sm(0.75, 1, k)); S.cr[2] = sm(0, 0.08, k);
    if (!S.silent && rnd() < dt * 60 * (1 - sm(0.5, 0.8, k))) {             // 裂縫裡冒出來的煙塵與火星
      var c = crackPts[Math.floor(rnd() * crackPts.length)], cc = rnd() < 0.55 ? GOLD : ARC;
      if (c[2] < S.cr[0]) {
        W(c[0], 0.03, c[1], V0);
        if (rnd() < 0.5) dustAt(V0.x, 0.02, V0.z, 1, 0.3, 0.3);
        fx.emit(V0.x, 0.05, V0.z, (rnd() - 0.5) * 0.5, 0.6 + rnd() * 1.6, (rnd() - 0.5) * 0.5, 0.5 + rnd() * 0.6, 0.05 + 0.04 * rnd(), 0.01,
          cc[0], cc[1], cc[2], rnd() < 0.3 ? fx.S.GLOW : fx.S.SPARK, -0.4, 1.2, 0.02, 0, 0, 0, 0, 0.1, 1.1);
      }
    }
    for (i = 0; i < pieces.length; i++) {
      p = pieces[i];
      if (t < p.t0) { p.sc = 0; setBone(p); PC[i * 4 + 1] = 0; continue; }
      var pk = cl((t - p.t0) / (p.t1 - p.t0), 0, 1);
      if (!p.gathered && t >= p.t1 - 0.3) { p.gathered = true; if (!S.silent) gatherAt(p); }
      if (pk < 1) {
        sumPose(p, pk, dt);
        if ((p.sum.m === 'rise' || p.sum.m === 'slide' || p.sum.m === 'arc') && rnd() < dt * 30) groundDust(p);
        if (p.sum.m === 'mat' || p.sum.m === 'drop') { if (rnd() < dt * 40 * PC[i * 4]) matSpark(p); }
      } else {
        if (!p.clunked) { p.clunked = true; sumPose(p, 1, dt); if (!S.silent) clunk(p); }
        p.pos.set(0, 0, 0); p.q.identity(); p.sc = 1; PC[i * 4] = 0;
        if (p.name === 'lunLo' || p.name === 'lunUp') p.pos.y = S.nhA - NHA0 + (p.name === 'lunUp' ? LOPEN : 0);
        if (p.name === 'blade') p.pos.y = S.e - E_UP0;
        p.arc = Math.max(0, p.arc - dt * 2.5);
      }
      p.fl = Math.max(0, p.fl - dt * 5);
      PC[i * 4 + 1] = p.arc * 0.8; PC[i * 4 + 3] = p.fl;
      if (p.name === 'paW' || p.name === 'pbW') wheelRot(p);
      setBone(p);
    }
    // 鐵鍊：刀成形之後，一節節從吊環往上凝聚
    var bp = PN.blade;
    S.chainK = sm(bp.t0 + (bp.t1 - bp.t0) * 0.4, bp.t1 + 0.1 * T, t);
    // 符文由下往上點亮
    S.rune = sm(0.86, 1.0, k); S.runeA = sm(0.85, 0.9, k);
    if (S.rune > 0 && S.rune < 1 && !S.silent) runeSparks(dt);
    if (k >= 0.86 && !S.runeFl && !S.silent) { S.runeFl = true; flash(0, DH + 1.6, 0.5, [1.0, 0.6, 0.25], 0.7); }
    if (t >= T) {
      D.phase = 'built'; D.ready = true; D.progress = 1; S.pt = 0; S.crT = 0;
      for (i = 0; i < pieces.length; i++) { p = pieces[i]; p.st = 2; PC[i * 4] = 0; }
    }
  }
  function wheelRot(p) {
    var R = p.name === 'paW' ? RA : RB;
    Q0.setFromAxisAngle(AXZ, -(S.chainOff || 0) / R);
    p.q.premultiply(Q0);
  }

  /* ---------- 鎖上頸枷 ---------- */
  D.openGate = function (open, fold) {
    S.open = cl(open, 0, 1); S.fold = cl(fold, 0, 1);
  };
  D.lock = function (dur) {
    S.open = S.fold = 0;
    if (!D.on) return;
    if (D.phase === 'summon' || D.phase === 'ready') finishSummon();
    if (D.locked || D.phase === 'lock') return;
    S.lunT = Math.max(0.15, dur || 0.45); S.pt = 0; D.phase = 'lock'; S.lun = 1;
  };
  function finishSummon() {
    if (D.phase === 'ready') D.summon(1.2);
    S.silent = true; S.pt = S.T; updSummon(0); S.silent = false;
    var i; for (i = 0; i < pieces.length; i++) { pieces[i].arc = 0; PC[i * 4 + 1] = 0; }
    S.rune = 1; S.runeA = 1; S.chainK = 1;
  }
  function updLock(dt) {
    var k = cl(S.pt / S.lunT, 0, 1);
    S.lun = 1 - k * k;
    if (k >= 1 && D.phase === 'lock') {
      D.phase = 'locked'; D.locked = true; S.bounce = 1;
      var y = S.nhA, i, fx = SG.fx;
      for (i = -1; i <= 1; i += 2) {
        W(i * (LW - 0.04), y, 0.05, V0);
        dustAt(V0.x, V0.y, V0.z, 3, 0.25, 0.5); chipsAt(V0.x, V0.y, V0.z, 3, 1.4);
        sparksAt(V0.x, V0.y + LH, V0.z, 5, 2.0, SPK);
      }
      shake(0.18);
      if (D.onClunk) { W(0, y, 0, V1); try { D.onClunk('lunette', V1, 0.5); } catch (e) { console.error(e); } }
    }
  }

  /* ---------- 放刀 ---------- */
  D.drop = function () {
    if (!D.on) return 0;
    if (D.phase === 'summon' || D.phase === 'ready') finishSummon();
    if (D.phase === 'lock') { S.pt = S.lunT; updLock(0); }
    if (D.phase === 'drop' || D.impacted) return 0;
    D.phase = 'drop'; S.pt = 0; S.ev = 0; S.e = S.eUp;
    return Math.sqrt(2 * (S.eUp - S.eImp) / S.g);
  };
  function updDrop(dt) {
    var fx = SG.fx;
    if (D.phase === 'drop') {
      S.ev += S.g * dt; S.e -= S.ev * dt;
      if (rnd() < dt * 50) {                                                  // 刀槽裡刮出來的火星
        var sd = rnd() < 0.5 ? -1 : 1;
        W(sd * (UX - UW - 0.01), S.e + MB + rnd() * 0.3, BZ, V0);
        fx.emit(V0.x, V0.y, V0.z, -sd * 0.5 + (rnd() - 0.5), 0.5 + rnd() * 1.5, (rnd() - 0.5) * 0.8 + 0.6, 0.25 + 0.25 * rnd(), 0.04, 0.008, SPK[0], SPK[1], SPK[2], fx.S.SPARK, 9, 1.2, 0.04, 0, 0, 0, 0, 0.02, 1.2);
      }
      if (S.e <= S.eImp) {
        S.e = S.eImp; S.ev = 0; D.impacted = true; D.impactT = 0; D.phase = 'chopped'; S.bounce = 1; S.impT = 0;
        impactFx();
        if (D.onImpact) { try { D.onImpact(A.blade); } catch (e) { console.error(e); } }
      }
    }
    if (D.impactT >= 0) D.impactT += dt;
  }
  function impactFx() {
    var fx = SG.fx, i, y = S.eImp + MB, sd;
    updAnchors();
    for (i = 0; i < 26; i++) {                                                 // 鐵塊砸在鐵蓋上：火花往兩側噴
      sd = rnd() < 0.5 ? -1 : 1; W(sd * rnd() * 0.5, y, 0.07, V0);
      var s = 2 + 4 * rnd(), w = 0.6 + 0.8 * rnd(), c = rnd() < 0.2 ? [3.4, 3.0, 2.2] : SPK;
      fx.emit(V0.x, V0.y, V0.z, sd * s * (0.5 + rnd()), s * (0.2 + 0.6 * rnd()), s * (0.3 + 0.5 * rnd()), 0.3 + 0.4 * rnd(), 0.032 * w, 0.006, c[0] * w, c[1] * w, c[2] * w, fx.S.SPARK, 9, 1.0, 0.025, 0, 0, 0, 0, 0.02, 1.2);
    }
    W(0, S.eImp, 0.1, V0);
    chipsAt(V0.x, V0.y, V0.z, 10, 2.2);
    dustAt(V0.x, V0.y - 0.1, V0.z, 5, 0.35, 0.7);
    W(0, y, 0.1, V0); dustAt(V0.x, V0.y, V0.z, 4, 0.3, 0.8);
    flash(0, y, 1.1, [1.0, 0.62, 0.32], 0.62);
    shake(0.55);
  }

  /* ---------- 崩成灰燼 ---------- */
  D.dissolve = function (dur) {
    if (!D.on || D.phase === 'dissolve') return;
    if (D.phase === 'ready') { D.hide(); return; }
    if (D.phase === 'summon') finishSummon();
    dur = Math.max(0.8, dur || 2.4);
    D.phase = 'dissolve'; S.pt = 0; S.T = dur; D.ready = false;
    mat.userData.u.uDiss.value.set(2.6, 0.8, 0.18, 0);
    crack.visible = true;
    pieces.forEach(function (p) {
      var top = cl(p.top / (CBY + 0.4), 0, 1);
      p.d0 = dur * (0.03 + 0.5 * (1 - top) + 0.07 * rnd()); p.d1 = Math.min(dur * 0.97, p.d0 + dur * 0.42);
      p.drift = new THREE.Vector3((rnd() - 0.5) * 0.25, 0, (rnd() - 0.5) * 0.25);
      p.ax.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); p.spin = (0.12 + 0.25 * rnd()) * (p.sum.k > 0.8 ? 0.6 : 1);
      p.base = p.pos.clone(); p.qb = p.q.clone();
    });
  };
  function updDissolve(dt) {
    var t = S.pt, T = S.T, k = t / T, i, p, list = [], fx = SG.fx, e;
    S.runeA = 1 - sm(0, 0.3, k); S.rune = 1;
    S.cr[0] = 1; S.cr[1] = sm(0, 0.15, k) * (1 - sm(0.75, 1, k)) * 0.8; S.cr[2] = sm(0, 0.15, k) * (1 - sm(0.7, 1, k));
    for (i = 0; i < pieces.length; i++) {
      p = pieces[i];
      var b = cl((t - p.d0) / (p.d1 - p.d0), 0, 1);
      p.burn = b; p.heat = b > 0 ? Math.min(1, b * 4) * (1 - sm(0.75, 1, b)) : 0;
      if (b > 0) {
        e = b * b;
        p.pos.copy(p.base).addScaledVector(p.drift, e); p.pos.y -= 0.9 * e;
        Q0.setFromAxisAngle(p.ax, p.spin * e); p.q.copy(p.qb).premultiply(Q0);
        if (b > 0.05 && b < 0.95) list.push(p);
      }
      PC[i * 4] = sm(0.05, 1, b); PC[i * 4 + 2] = p.heat; PC[i * 4 + 1] = 0; PC[i * 4 + 3] = 0;
      setBone(p);
    }
    // 鐵鍊跟著橫樑一起燒掉
    S.chainK = 1 - sm(PN.cb.d0, PN.cb.d0 + (PN.cb.d1 - PN.cb.d0) * 0.6, t);
    S.emb += dt * Math.min(240, list.length * 22);
    while (S.emb >= 1 && list.length) {                                        // 燒著的木頭往上飄的餘燼、灰燼
      S.emb -= 1; p = list[Math.floor(rnd() * list.length)];
      var bb = p.bb, x = lerp(bb[0], bb[3], rnd()) + p.pos.x, y = lerp(bb[1], bb[4], rnd()) + p.pos.y, z = lerp(bb[2], bb[5], rnd()) + p.pos.z;
      if (y < 0.02) continue;
      W(x, y, z, V0);
      if (rnd() < 0.62) {
        var w = 0.6 + 0.8 * rnd();
        fx.emit(V0.x, V0.y, V0.z, (rnd() - 0.5) * 0.9, 0.7 + rnd() * 1.8, (rnd() - 0.5) * 0.9, 0.6 + rnd() * 0.9, 0.055 * w, 0.01, EMB[0] * w, EMB[1] * w, EMB[2] * w, rnd() < 0.25 ? fx.S.GLOW : fx.S.SPARK, -1.2, 1.1, 0.03, 0, 0, 0, 0, 0.05, 1.3);
      } else {
        var g = 0.05 + 0.05 * rnd();
        fx.emit(V0.x, V0.y, V0.z, (rnd() - 0.5) * 0.5, 0.2 + rnd() * 0.5, (rnd() - 0.5) * 0.5, 1.0 + rnd() * 0.8, 0.05 + 0.05 * rnd(), 0.16 + 0.1 * rnd(), g, g * 0.95, g * 0.9, fx.S.SMOKE, -0.05, 1.2, 0, 0.32, 0, undefined, (rnd() - 0.5) * 2, 0.1, 1.4);
      }
    }
    if (!list.length) S.emb = 0;
    if (t >= T) D.hide();
  }

  /* ---------- 粒子 ---------- */
  function dustAt(x, y, z, n, size, sp) {
    var fx = SG.fx, i, a, s, k;
    for (i = 0; i < n; i++) {
      a = rnd() * TAU; s = sp * (0.3 + 0.9 * rnd()); k = 0.2 + 0.1 * rnd();
      fx.emit(x + Math.cos(a) * size * 0.3, y + rnd() * 0.15, z + Math.sin(a) * size * 0.3, Math.cos(a) * s, 0.2 + rnd() * 0.6, Math.sin(a) * s, 0.8 + rnd() * 0.8, size * 0.45, size * (1.1 + 0.7 * rnd()),
        k, k * 0.9, k * 0.78, fx.S.SMOKE, -0.04, 1.6, 0, 0.24 + 0.14 * rnd(), 0, undefined, (rnd() - 0.5) * 0.9, 0.16, 1.4);
    }
  }
  function chipsAt(x, y, z, n, sp) {
    var fx = SG.fx, i, k, s, w;
    for (i = 0; i < n; i++) {
      k = 0.05 + 0.05 * rnd(); s = sp * (0.35 + 0.8 * rnd()); w = 0.025 + 0.035 * rnd();
      fx.emit(x + (rnd() - 0.5) * 0.2, y, z + (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 2 * s, (0.5 + rnd()) * s, (rnd() - 0.5) * 2 * s, 0.5 + 0.6 * rnd(), w, w * 0.8,
        k * 1.2, k * 0.9, k * 0.6, fx.S.SMOKE, 12, 0.3, 0, 0.95, 0, undefined, (rnd() - 0.5) * 8, 0.02, 1.0);
    }
  }
  function sparksAt(x, y, z, n, sp, c) {
    var fx = SG.fx, i, s, w;
    for (i = 0; i < n; i++) {
      s = sp * (0.4 + 0.9 * rnd()); w = 0.6 + 0.8 * rnd();
      fx.emit(x, y, z, (rnd() - 0.5) * 2 * s, (0.3 + rnd()) * s, (rnd() - 0.5) * 2 * s, 0.25 + 0.4 * rnd(), 0.05 * w, 0.01, c[0] * w, c[1] * w, c[2] * w, fx.S.SPARK, 9, 1.0, 0.05, 0, 0, 0, 0, 0.02, 1.2);
    }
  }
  function motes(x, y, z, n, R) {                                             // 魔力的光點：慢慢飄散、熄滅（金與紫）
    var fx = SG.fx, i, c, w;
    for (i = 0; i < n; i++) {
      c = rnd() < 0.5 ? ARC : GOLD; w = 0.5 + rnd();
      fx.emit(x + (rnd() - 0.5) * R, y + (rnd() - 0.5) * R * 0.5, z + (rnd() - 0.5) * R, (rnd() - 0.5) * 0.6, 0.3 + rnd() * 0.6, (rnd() - 0.5) * 0.6, 0.5 + rnd() * 0.6, 0.07 * w, 0.01,
        c[0] * w, c[1] * w, c[2] * w, rnd() < 0.3 ? fx.S.STAR : fx.S.GLOW, -0.2, 1.5, 0, 0, 0, rnd() * 1.5, 1.5, 0.1, 1.1);
    }
  }
  function groundDust(p) {                                                    // 正在穿過地面：地面一圈冒塵土與碎土塊
    var bb = p.bb, x = lerp(bb[0], bb[3], rnd()) + p.pos.x, z = lerp(bb[2], bb[5], rnd()) + p.pos.z, top = p.top + p.pos.y, bot = bb[1] + p.pos.y;
    if (top < 0.05 || bot > 0.02) return;
    W(x, 0.02, z, V0);
    dustAt(V0.x, 0.02, V0.z, 1, 0.35, 0.5);
    if (rnd() < 0.6) chipsAt(V0.x, 0.04, V0.z, 1, 1.4);
    if (rnd() < 0.4) { var fx = SG.fx, c = rnd() < 0.5 ? GOLD : ARC; fx.emit(V0.x, 0.05, V0.z, (rnd() - 0.5) * 0.4, 1 + rnd() * 1.5, (rnd() - 0.5) * 0.4, 0.4 + rnd() * 0.4, 0.05, 0.01, c[0], c[1], c[2], fx.S.SPARK, -0.5, 1.2, 0.03, 0, 0, 0, 0, 0.05, 1.1); }
  }
  function matSpark(p) {                                                      // 正在凝聚成形：表面閃著紫金色的光點
    var bb = p.bb, x = lerp(bb[0], bb[3], rnd()) + p.pos.x, y = lerp(bb[1], bb[4], rnd()) + p.pos.y, z = lerp(bb[2], bb[5], rnd()) + p.pos.z, fx = SG.fx, c = rnd() < 0.55 ? ARC : GOLD, w = 0.6 + 0.6 * rnd();
    W(x, y, z, V0);
    fx.emit(V0.x, V0.y, V0.z, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, 0.35 + 0.3 * rnd(), 0.06 * w, 0.01, c[0] * w, c[1] * w, c[2] * w, rnd() < 0.3 ? fx.S.STAR : fx.S.GLOW, 0, 1, 0, 0, 0, rnd(), 1, 0.2, 1.0);
  }
  function runeSparks(dt) {                                                   // 點燃的前緣噴出金色火星
    var fx = SG.fx, n = Math.round(dt * 90), i, s, y;
    for (i = 0; i < n; i++) {
      s = rnd() < 0.5 ? -1 : 1; y = RUNE_Y0 + (RUNE_Y1 - RUNE_Y0) * S.rune;
      W(s * (UX + (rnd() - 0.5) * 0.14), y + (rnd() - 0.5) * 0.06, UD + 0.02, V0);
      var w = 0.6 + 0.7 * rnd(), c = rnd() < 0.7 ? GOLD : ARC;
      fx.emit(V0.x, V0.y, V0.z, (rnd() - 0.5) * 0.7, 0.2 + rnd() * 0.8, 0.3 + rnd() * 0.6, 0.35 + 0.4 * rnd(), 0.05 * w, 0.008, c[0] * w, c[1] * w, c[2] * w, rnd() < 0.3 ? fx.S.GLOW : fx.S.SPARK, -0.3, 1.5, 0.03, 0, 0, 0, 0, 0.05, 1.2);
    }
  }

  /* ---------- 鐵鍊：沿著吊環 → 滑輪 A → 水平 → 滑輪 B → 垂下來的路徑排鍊節 ---------- */
  var CP = new THREE.Vector3(), CT = new THREE.Vector3(), XA = new THREE.Vector3(), YA_ = new THREE.Vector3(), ZA = new THREE.Vector3();
  function chainAt(s, la, out, tan) {
    var hook = YA - la, L1 = la, L2 = RA * PI / 2, L3 = XB - RA, L4 = RB * PI / 2, a;
    if (s < L1) { out.set(0, hook + s, BZ); tan.set(0, 1, 0); return; }
    s -= L1;
    if (s < L2) { a = PI - s / RA; out.set(RA + RA * Math.cos(a), YA + RA * Math.sin(a), BZ); tan.set(Math.sin(a), -Math.cos(a), 0); return; }
    s -= L2;
    if (s < L3) { out.set(RA + s, YA + RA, BZ); tan.set(1, 0, 0); return; }
    s -= L3;
    if (s < L4) { a = PI / 2 - s / RB; out.set(XB + RB * Math.cos(a), YB + RB * Math.sin(a), BZ); tan.set(Math.sin(a), -Math.cos(a), 0); return; }
    s -= L4;
    out.set(XB + RB, YB - s, BZ); tan.set(0, -1, 0);
  }
  function updChain() {
    if (S.chainK <= 0.001) { if (chain.visible) chainVis(false); return; }
    if (!chain.visible) chainVis(true);
    var la = YA - (S.e + MT + 0.06), n = Math.min(NLINK, Math.floor(S.chainTot / PITCH)), i, vis, sc;
    S.chainOff = la - S.la0;
    var lim = S.chainK * n;
    for (i = 0; i < n; i++) {
      var s = (i + 0.5) * PITCH;
      chainAt(s, la, CP, CT);
      vis = D.phase === 'dissolve' ? (n - i) <= lim : i < lim;
      sc = vis ? 1 : 0;
      if (i === n - 1) sc *= 1.7;                                              // 最後一節：大鐵環
      YA_.copy(CT);
      if (i & 1) ZA.set(0, 0, 1); else ZA.set(-CT.y, CT.x, 0);
      XA.crossVectors(YA_, ZA).normalize(); ZA.crossVectors(XA, YA_);
      M4.makeBasis(XA, YA_, ZA); M4.scale(SCV.set(sc, sc, sc)); M4.setPosition(CP);
      chain.setMatrixAt(i, M4);
    }
    chain.count = n;
    chain.instanceMatrix.needsUpdate = true;
    // 鍊節凝聚或燒掉的那一節冒光點
    if (D.phase === 'summon' && S.chainK < 1 && rnd() < 0.5) { chainAt((Math.floor(lim) + 0.5) * PITCH, la, CP, CT); W(CP.x, CP.y, CP.z, V0); matDot(V0, ARC); }
    if (D.phase === 'dissolve' && S.chainK > 0 && S.chainK < 1 && rnd() < 0.6) { chainAt((n - Math.floor(lim) + 0.5) * PITCH, la, CP, CT); W(CP.x, CP.y, CP.z, V0); matDot(V0, EMB); }
  }
  function matDot(v, c) { var fx = SG.fx, w = 0.7 + 0.6 * rnd(); fx.emit(v.x, v.y, v.z, (rnd() - 0.5) * 0.4, 0.2 + rnd() * 0.5, (rnd() - 0.5) * 0.4, 0.4 + 0.3 * rnd(), 0.06 * w, 0.01, c[0] * w, c[1] * w, c[2] * w, fx.S.GLOW, -0.2, 1, 0, 0, 0, 0, 0, 0.1, 1.1); }

  /* ---------- 定位點 ---------- */
  function updAnchors() {
    W(0, S.nhA, 0, A.lunette);
    W(0, DH, -0.55, A.kneel);
    W(-UX, RGY - 0.08, UD + 0.032, A.ringL); W(UX, RGY - 0.08, UD + 0.032, A.ringR);
    W(0, S.e, BZ, A.blade);
    W(0, CBY, 0, A.top);
    W(0, DH + 0.1, BKZ, A.basket);
    A.deckY = DH * S.scale;
  }

  /* ---------- 每幀 ---------- */
  D.update = function (dt) {
    if (!group || !D.on) return;
    var tm = SG.time || 0;
    if (tm === S.lastTime && tm !== 0) return;                                // 同一幀叫兩次只算一次
    S.lastTime = tm;
    S.t += dt; S.pt += dt;
    var i, p;
    if (D.phase === 'summon') updSummon(dt);
    else if (D.phase === 'lock') updLock(dt);
    else if (D.phase === 'dissolve') updDissolve(dt);
    if (!D.on) return;
    if (D.phase === 'drop' || D.phase === 'chopped') updDrop(dt);
    if (D.phase === 'built' || D.phase === 'locked' || D.phase === 'chopped' || D.phase === 'lock' || D.phase === 'drop') {
      // 組好之後：裂縫慢慢合上、符文呼吸般明滅、偶爾冒一點火星
      S.crT = (S.crT || 0) + dt;
      S.cr[1] = Math.max(0, S.cr[1] - dt * 0.35); S.cr[2] = Math.max(0, S.cr[2] - dt * 0.4);
      if (S.cr[2] <= 0) crack.visible = false;
      for (i = 0; i < pieces.length; i++) { p = pieces[i]; if (p.arc > 0) { p.arc = Math.max(0, p.arc - dt * 2.5); PC[i * 4 + 1] = p.arc * 0.8; } if (p.fl > 0) { p.fl = Math.max(0, p.fl - dt * 5); PC[i * 4 + 3] = p.fl; } }
      if ((S.mote -= dt) <= 0) {
        S.mote = 0.25 + 0.4 * rnd(); var s = rnd() < 0.5 ? -1 : 1, fx = SG.fx, w = 0.5 + 0.6 * rnd();
        W(s * UX + (rnd() - 0.5) * 0.1, RUNE_Y0 + rnd() * (RUNE_Y1 - RUNE_Y0), UD + 0.02, V0);
        fx.emit(V0.x, V0.y, V0.z, (rnd() - 0.5) * 0.2, 0.25 + rnd() * 0.3, 0.1 + rnd() * 0.15, 0.9 + rnd() * 0.8, 0.045 * w, 0.008, GOLD[0] * w, GOLD[1] * w, GOLD[2] * w, fx.S.GLOW, -0.15, 0.8, 0, 0, 0, 0, 0, 0.2, 1.1);
      }
      // 雙手和耳朵先通過，接著下枷從兩臂間升起，向兩側展開。立柱與吊環不動。
      p = PN.lunLo; p.pos.set(0, S.nhA - NHA0 - 0.8435 * S.open, 0); setBone(p);
      if (S.fold > 0) { p.bone.scale.x *= 1 - 0.437 * S.fold; p.bone.updateMatrix(); }
      p = PN.lunUp; p.pos.set(0, S.nhA - NHA0 + LOPEN * S.lun + 0.917 * S.open, 0);
      if (S.bounce > 0) { S.bounce = Math.max(0, S.bounce - dt * 7); }
      if (D.phase === 'locked' || D.phase === 'chopped' || D.phase === 'drop') p.pos.y += 0.008 * Math.sin((1 - S.bounce) * PI * 2) * S.bounce * (D.impactT >= 0 && D.impactT < 0.3 ? 0 : 1);
      setBone(p);
      p = PN.blade; p.pos.set(0, S.e - E_UP0, 0);
      if (D.impactT >= 0 && D.impactT < 0.25) p.pos.y += 0.012 * Math.sin(D.impactT * 60) * Math.exp(-D.impactT * 18);   // 撞擊時刀身震一下
      setBone(p);
      p = PN.paW; p.q.identity(); wheelRot(p); setBone(p);
      p = PN.pbW; p.q.identity(); wheelRot(p); setBone(p);
    }
    // 符文、裂縫、材質參數
    S.flick = 0.85 + 0.1 * Math.sin(S.t * 3.1) + 0.05 * Math.sin(S.t * 7.7 + 1.3);
    U.uRune.value.set(S.rune, S.runeA, S.flick, 0.72);
    crackMat.uniforms.uP.value.set(S.cr[0], S.cr[1], S.cr[2], 0); crackMat.uniforms.uTime.value = S.t;
    if (D.phase === 'dissolve') crackMat.uniforms.uC0.value.set(2.6, 0.9, 0.2), crackMat.uniforms.uC1.value.set(0.9, 0.12, 0.05);
    else crackMat.uniforms.uC0.value.set(2.4, 1.2, 0.3), crackMat.uniforms.uC1.value.set(0.5, 0.14, 1.2);
    mat.userData.u.uTime.value = S.t; chainMat.userData.u.uTime.value = S.t;
    updChain();
    updAnchors();
  };
})();
