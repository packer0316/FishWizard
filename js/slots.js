/* 龍焰石機（古龍死亡表演的吃角子老虎機）：城牆崩下來的石塊與建材，被魔法硬拼成一台三軸一線的老虎機。
 *   來源  古龍重擊地面的那一下，四周的城牆崩落：花崗岩、玄武岩、砂岩的方石，帶著灰縫的牆塊與磚牆、石柱的鼓石、
 *         鋪地的石板、屋頂的板岩、幾根老橡木樑、生鏽的鐵箍、銅火盆 —— 七十塊主要的石材加上三百顆碎石，
 *         沿著拋物線砸在中庭各處（劇本：先決定落點與落地時間，再倒推出手的速度），彈一下、滾一點、躺平
 *   組裝  碎石醒過來（魔力從四周收攏到石塊底下）→ 一塊塊浮起、抖落塵土、繞著弧線飛向場地中央、轉正、猛地撞進定位。
 *         嚴格由下往上蓋：地基 → 台座與出幣槽 → 柱腳、側牆、窗台 → 柱身與窗間石 → 三顆滾輪從上方落進去 →
 *         楣石 → 簷部與顯示石 → 承龍的頂板 → 龍焰爐口與裝飾。小碎石成串飛進石縫裡熔掉（或就地磨成發光的粉塵），場地最後是乾淨的
 *   造型  不是工廠做的機台，是廢墟拼成的：每一塊各有形狀、石材與顏色，接縫不齊、缺角、裂痕；把它們箍在一起的魔力從石縫與裂痕裡透出光
 *         （只有一部分會亮，呼吸般明滅），爐口的火盆與幾顆石頭是浮著的。寬 6.9、頂板高 5.2、深 3.5 公尺，正面朝 +z
 *           頂板    四塊大石板（其中一塊是裂成兩半再拼回去的），平的，古龍停在上面；後緣兩角各一簇水晶
 *           爐口    頂板前緣正中央一口浮著的鐵火盆（龍焰爐口），盆裡懸著一顆星核水晶；古龍往下噴火，熱沿著楣石與窗間石上的刻槽往下流到滾輪
 *           滾輪    三顆舊的淺色石灰岩鼓石（軸沿 x），每顆八格；窗口露出中獎線上那一格，上下兩格各露出一截。
 *                   圖案是畫上去再嵌進石面的（磨損的彩繪）：粗黑邊、飽和色，遠看也認得出來
 *           中獎線  左右兩根銅指針（從城門鉸鏈拆下來的）與窗間石上的銅釘，不在圖案上畫線
 *           顯示石  滾輪上方一塊黑曜石，中獎時浮出發光的倍率
 *           賠率表  台座前面斜靠著兩塊板岩，刻著七種圖案的賠率（每一場重畫）
 *           出幣槽  台座正中央的拱龕與底下的石槽
 *   材質  整座機台是「一個」蒙皮網格：每一塊石材一根骨頭（剛體），所以七十塊各自飛、各自撞，只要一次繪製。
 *         石材的差別全寫在頂點屬性裡（顏色、粗糙、金屬、細節貼圖的權重），著色器在怪物材質（cmat.js）上再加：
 *           每一塊的狀態（魔力的脈紋、燒成餘燼、灼熱、中獎色）、裂痕（穿過整塊石頭的斷面，存成頂點上的有號距離）、
 *           石縫的光（組裝後跟別塊貼著的面）、砌石的灰縫、滾輪上的圖案（高速時換成拉成一條條的模糊版）、
 *           刻字的鎏金貼圖（賠率表、符文、導焰槽）、只照機台的兩盞假燈（滾輪燈、爐火）
 *   滾輪  轉動是排好的劇本（先決定停在哪一格，再倒推角度）：往回一頓蓄力 → 高速（模糊）→ 減速、過頭一點再彈回來，石頭「喀」的一聲。
 *         前兩軸同圖案時，第三軸最後一秒一格一格地爬（聽牌）
 *
 *   SG.slots.init()                     建模型與貼圖（啟動時呼叫一次，著色器跟其他東西一起預先編譯）
 *   SG.slots.SYMS / .SIZE               七種圖案（低 → 高）{ key, name, c }；尺寸 { w, h, d }（h = 頂板上緣的高度）
 *   SG.slots.begin({ x, z, pay, seed }) 準備一場：機台中心、賠率表的字（七個字串）、亂數種子。還看不到任何東西
 *   SG.slots.rain(dur, o)               城牆崩落：石塊飛出來、落地，dur 秒內全部躺平。o.avoid = { x, z, r }（世界座標）：大石塊不落在這個圓裡
 *   SG.slots.assemble(dur)              碎石組成機台，dur 秒整完成並通電（ready）
 *   SG.slots.fire(k)                    龍焰正在灌進爐口（k 0..1，噴火時每幀呼叫；不呼叫就自己退掉）。.charge = 導焰槽充到哪裡（0..1）
 *   SG.slots.spin(stops, o)             三軸停在 stops = [a, b, c]（圖案編號）。o.at = 各軸幾秒後停（預設 [1.4, 2.1, 3.0]）；
 *                                       o.short = 第三軸差一格就停（要的圖案卡在中獎線上方），等 nudge()
 *   SG.slots.nudge()                    第三軸頓一下落進定位（約 0.25 秒）
 *   SG.slots.reelStopped(i) / .spinning 第 i 軸停了沒／還有沒有軸在動（等 nudge 時是 false）
 *   SG.slots.win(sym, text)             中獎線上的三格、指針與窗框亮起那個圖案的顏色並持續脈動，顯示石浮出 text；sym < 0 = 取消
 *   SG.slots.jackpot()                  最後的大獎：兩側排焰口狂噴、全部亮到最滿，直到 collapse
 *   SG.slots.collapse(dur)              熄滅、龜裂、崩成碎石、燒成餘燼；結束時自動隱藏
 *   SG.slots.hide()                     立刻收掉（中斷、清場），持續音也停掉
 *   SG.slots.update(dt)                 每幀呼叫
 *   SG.slots.on / .phase / .ready / .progress / .landed / .locked / .total / .rocks
 *   SG.slots.perch / intake / reel(i) / display / tray / center / focus (out)   世界座標的定位點（focus：崩落與組裝時鏡頭該看哪裡，沒事時回傳 null） */
(function () {
  'use strict';
  var SG = window.SG, N3 = SG.SDF.noise3, FBM = SG.SDF.fbm3, sm = SG.smooth, PI = Math.PI, TAU = PI * 2, rnd = Math.random;
  var W = SG.slots = { on: false, phase: 'idle', ready: false, progress: 0, landed: 0, locked: 0, total: 0, rocks: 0, spinning: false, charge: 0 };
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  /* 尺寸（公尺，機台自己的座標：x 向右、y 向上、z 朝鏡頭，原點在機台中心的地面） */
  var RY = 2.55, RZ = -0.22, RR = 1.2, RX = [-1.74, 0, 1.74], RHW = 0.70;   // 滾輪：軸的高度與 z、半徑、三軸的 x、半寬
  var NS = 8, PA = TAU / NS;                                               // 每軸八格
  var HT = 5.2, ZF = 1.14;                                                 // 頂板上緣、正面
  var NP = 76, NG = 14;                                                    // 著色器裡每塊石材／每個發光頻道的陣列長度
  var CH = { PAY: 1, COND: 8, RUNE: 9, NODE: 10, RUNE2: 11 };              // 發光頻道：1..7 賠率表的七列、導焰槽、符文、中獎線的銅釘
  W.SIZE = { w: 6.9, h: HT, d: 3.5 };
  W.SYMS = [
    { key: 'berry', name: '魔莓', c: [0.95, 0.3, 2.0] },
    { key: 'flask', name: '魔藥', c: [0.1, 1.4, 0.5] },
    { key: 'hat', name: '巫師帽', c: [0.22, 0.55, 2.1] },
    { key: 'crystal', name: '星晶', c: [0.1, 1.3, 1.5] },
    { key: 'bar', name: '符文條', c: [1.9, 1.2, 0.22] },
    { key: 'eye', name: '龍瞳', c: [1.0, 1.7, 0.12] },
    { key: 'seven', name: '烈焰七', c: [2.3, 0.34, 0.1] }
  ];
  /* 三條滾輪帶（每軸八格：七種圖案加一格重複的魔莓，三軸順序不同） */
  var STRIP = [[6, 0, 3, 1, 5, 0, 4, 2], [6, 2, 0, 4, 1, 5, 0, 3], [6, 1, 4, 0, 2, 5, 3, 0]];

  /* ==================================================================== 石材 */
  function mt(a, b, f, k, rough, metal, dA, amt, x) {
    var m = { a: SG.lin(a), b: SG.lin(b), f: f, k: k, rough: rough, metal: metal, dA: dA, dB: 0, amt: amt, ash: 0, brk: 0, moss: 0, streak: 0.25, vein: 0 }, q;
    if (x) for (q in x) m[q] = x[q];
    return m;
  }
  var MT = {
    granite: mt(0x8f887d, 0x554e46, 1.5, 2.2, 0.9, 0, 1, 1, { moss: 0.5 }),
    basalt: mt(0x4a4b52, 0x202126, 2.0, 2.0, 0.8, 0, 1, 0.8, { moss: 0.25 }),
    sand: mt(0xa89170, 0x6b573d, 1.1, 2.0, 0.95, 0, 1, 1, { moss: 0.4 }),
    lime: mt(0xbab19e, 0x7e7768, 1.3, 2.0, 0.9, 0, 1, 0.9, { moss: 0.5 }),
    wall: mt(0xa18d6e, 0x6c5a40, 0.9, 1.5, 0.95, 0, 1, 1, { ash: 1, moss: 0.4 }),
    brick: mt(0x86503c, 0x4f2f26, 2.2, 1.2, 0.92, 0, 0.8, 0.9, { brk: 1, moss: 0.35 }),
    slate: mt(0x566070, 0x2e333c, 1.0, 2.2, 0.7, 0, 0.6, 0.7, { moss: 0.3 }),
    marble: mt(0xd2c9b8, 0xa39884, 1.4, 1.8, 0.55, 0, 0.35, 0.5, { vein: 1, moss: 0.2 }),
    reel: mt(0xe9dfc9, 0xcbbea4, 1.1, 1.5, 0.62, 0, 0.3, 0.4, { streak: 0.06 }),
    obsid: mt(0x121118, 0x050508, 3, 2, 0.3, 0, 0.15, 0.3, { streak: 0 }),
    bronze: mt(0x8c6a34, 0x46503a, 3.0, 2.0, 0.46, 1, 0.35, 0.5, { streak: 0.1 }),
    iron: mt(0x4d3525, 0x231a15, 4.0, 2.0, 0.72, 0.7, 0.5, 0.7, { streak: 0.1 }),
    wood: mt(0x5e452e, 0x2e2013, 1.2, 1.8, 0.86, 0, 0.25, 0.4, { streak: 0.1 }),
    soot: mt(0x0e0c0b, 0x050404, 2, 1, 0.9, 0, 0.6, 0.5, { streak: 0 }),
    crystal: mt(0x1b4476, 0x0b2140, 2, 1, 0.1, 0, 0, 0, { streak: 0 })
  };
  var MKEY = Object.keys(MT), MOSS = SG.lin(0x47552b);
  function mid(k) { var i = MKEY.indexOf(k); return i < 0 ? 0 : i; }

  /* ==================================================================== 幾何
   * 全部的石材寫進同一組緩衝；每個頂點記著它屬於第幾塊（skinIndex）。座標是「組好之後」的位置（= 骨架的靜止姿勢） */
  var GB = { pos: [], nor: [], bn: [], sk: [], mi: [], fr: [], aU: [], aG: [], idx: [] }, pieces = [], cur = null;
  function piece(name, layer, o) {
    o = o || {};
    cur = { i: pieces.length, name: name, layer: layer, ins: o.ins || [0, 1, 0], c: o.c || null, hb: null, cyl: null, seed: pieces.length * 7.31 + 3.7, bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
      ncr: o.cr || 0, noSeam: !!o.noSeam, flo: o.flo || null, sb: o.sb, w: o.w || 1, glow: o.glow || 0, reel: o.reel === undefined ? -1 : o.reel, long: !!o.long, small: !!o.small, upr: !!o.upr, wake: 0 };
    pieces.push(cur);
    return cur;
  }
  function shape() { return { P: [], B: [], I: [], M: [], F: [], U: [], Gv: [], weld: [] }; }
  /* 把一個形體（局部座標）轉到機台座標、算法線（順便把三角形的繞向對齊「朝外」）、寫進總緩衝 */
  function flush(S, o) {
    var R = SG.SDF.euler(o.rot ? o.rot[0] : 0, o.rot ? o.rot[1] : 0, o.rot ? o.rot[2] : 0), c = o.c, P = S.P, B = S.B, n = P.length / 3, base = GB.pos.length / 3;
    var Q = new Float32Array(n * 3), NB = new Float32Array(n * 3), NR = new Float32Array(n * 3), I = S.I, i, j, x, y, z, t, a, b, d, bb = cur.bb;
    for (i = 0; i < n; i++) {
      j = i * 3; x = P[j]; y = P[j + 1]; z = P[j + 2];
      Q[j] = R[0] * x + R[1] * y + R[2] * z + c[0]; Q[j + 1] = R[3] * x + R[4] * y + R[5] * z + c[1]; Q[j + 2] = R[6] * x + R[7] * y + R[8] * z + c[2];
      x = B[j]; y = B[j + 1]; z = B[j + 2];
      NB[j] = R[0] * x + R[1] * y + R[2] * z; NB[j + 1] = R[3] * x + R[4] * y + R[5] * z; NB[j + 2] = R[6] * x + R[7] * y + R[8] * z;
      if (o.seam !== false) for (t = 0; t < 3; t++) { if (Q[j + t] < bb[t]) bb[t] = Q[j + t]; if (Q[j + t] > bb[t + 3]) bb[t + 3] = Q[j + t]; }
    }
    for (t = 0; t < I.length; t += 3) {
      a = I[t] * 3; b = I[t + 1] * 3; d = I[t + 2] * 3;
      var e1x = Q[b] - Q[a], e1y = Q[b + 1] - Q[a + 1], e1z = Q[b + 2] - Q[a + 2], e2x = Q[d] - Q[a], e2y = Q[d + 1] - Q[a + 1], e2z = Q[d + 2] - Q[a + 2];
      var nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      if (nx * nx + ny * ny + nz * nz < 1e-14) continue;
      if (nx * (NB[a] + NB[b] + NB[d]) + ny * (NB[a + 1] + NB[b + 1] + NB[d + 1]) + nz * (NB[a + 2] + NB[b + 2] + NB[d + 2]) < 0) { j = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = j; nx = -nx; ny = -ny; nz = -nz; }
      NR[a] += nx; NR[a + 1] += ny; NR[a + 2] += nz; NR[b] += nx; NR[b + 1] += ny; NR[b + 2] += nz; NR[d] += nx; NR[d + 1] += ny; NR[d + 2] += nz;
      GB.idx.push(base + I[t], base + I[t + 1], base + I[t + 2]);
    }
    for (t = 0; t < S.weld.length; t++) {                    // 位置相同的頂點（車削的接縫、極點）共用法線
      var g = S.weld[t]; x = y = z = 0;
      for (i = 0; i < g.length; i++) { x += NR[g[i] * 3]; y += NR[g[i] * 3 + 1]; z += NR[g[i] * 3 + 2]; }
      for (i = 0; i < g.length; i++) { NR[g[i] * 3] = x; NR[g[i] * 3 + 1] = y; NR[g[i] * 3 + 2] = z; }
    }
    for (i = 0; i < n; i++) {
      j = i * 3; x = NR[j]; y = NR[j + 1]; z = NR[j + 2]; t = Math.sqrt(x * x + y * y + z * z);
      if (t < 1e-9) { x = NB[j]; y = NB[j + 1]; z = NB[j + 2]; t = 1; }
      GB.pos.push(Q[j], Q[j + 1], Q[j + 2]); GB.nor.push(x / t, y / t, z / t); GB.bn.push(NB[j], NB[j + 1], NB[j + 2]);
      GB.sk.push(cur.i); GB.mi.push(S.M[i]); GB.fr.push(S.F[i] || 0);
      GB.aU.push(S.U[i * 4], S.U[i * 4 + 1], S.U[i * 4 + 2], S.U[i * 4 + 3]); GB.aG.push(S.Gv[i * 4], S.Gv[i * 4 + 1], 0, S.Gv[i * 4 + 3]);
    }
    if (!cur.c) cur.c = o.pv ? o.pv.slice() : c.slice();
  }
  /* 一條軸上的格線：均勻細分 + 圓角的位置 + 指定的切線（貼圖邊界、凹槽的邊要切在格線上才銳利） */
  function coords(h, seg, r, cuts) {
    var imp = [-h, h], a = [], out, i, j, n, v, ok;
    if (h > r * 1.7) imp.push(-(h - r), h - r);
    if (cuts) for (i = 0; i < cuts.length; i++) if (Math.abs(cuts[i]) < h - 0.012) imp.push(cuts[i]);
    n = Math.max(1, Math.round(2 * h / seg));
    for (i = 1; i < n; i++) {
      v = -h + 2 * h * i / n; ok = true;
      for (j = 0; j < imp.length; j++) if (Math.abs(imp[j] - v) < seg * 0.4) { ok = false; break; }
      if (ok) a.push(v);
    }
    a = a.concat(imp); a.sort(function (p, q) { return p - q; });
    out = [a[0]];
    for (i = 1; i < a.length; i++) if (a[i] - out[out.length - 1] > 0.006) out.push(a[i]);
    out[out.length - 1] = h;
    return out;
  }
  /* 石塊：圓角的方塊，表面依雜訊起伏、邊角一塊塊崩掉，可以用平面削掉一角（斷面）、往裡挖（拱龕、水槽）。
   * o = { mat | mf(x,y,z,n)：石材, c, h, rot, r 圓角, seg 格距, rough 起伏（數字或六個面 [+x,-x,+y,-y,+z,-z]）, chip 崩角的深度, clips: [[nx,ny,nz,d,起伏,是不是斷成兩半的斷面], …]（局部座標，n·p > d 的部分削掉）,
   *       carve(x,y,z,nx,ny,nz) → 往裡挖多深, cx/cy/cz 額外的格線, mask 發光遮罩（數字或函式）,
   *       tex: { rect:[x0,y0,x1,y1]（正面的局部座標）, at:[ax,ay,aw,ah]（貼圖上的像素）, ch 頻道（數字或函式 (x,y)）, path(x,y) → 導焰槽的進度 } } */
  var AW = 2048, AH = 1024;
  function box(o) {
    var h = o.h, r = Math.max(0.006, Math.min(o.r === undefined ? 0.035 : o.r, Math.min(h[0], h[1], h[2]) * 0.7)), mx = Math.max(h[0], h[1], h[2]);
    var seg = o.seg || cl(mx * 0.17, 0.09, 0.2), ro = o.rough === undefined ? 0.022 : o.rough, cd = o.chip === undefined ? 0.06 : o.chip, cw = o.chipW || 0.17, sd = cur.seed + (o.sd || 0);
    if (typeof ro === 'number') ro = [ro, ro, ro, ro, ro, ro];
    var tx = o.tex, cx = (o.cx || []).slice(), cy = (o.cy || []).slice();
    if (tx) { cx.push(tx.rect[0], tx.rect[0] - 0.03, tx.rect[2], tx.rect[2] + 0.03); cy.push(tx.rect[1], tx.rect[1] - 0.03, tx.rect[3], tx.rect[3] + 0.03); }
    var X = coords(h[0], seg, r, cx), Y = coords(h[1], seg, r, cy), Z = coords(h[2], seg, r, o.cz), nx = X.length, ny = Y.length, nz = Z.length;
    var S = shape(), P = S.P, map = {}, i, j, k, v;
    function V(a, b, c) { var key = (a * ny + b) * nz + c, q = map[key]; if (q === undefined) { q = map[key] = P.length / 3; P.push(X[a], Y[b], Z[c]); } return q; }
    function quad(a, b, c, d) { S.I.push(a, b, c, a, c, d); }
    for (j = 0; j < ny - 1; j++) for (k = 0; k < nz - 1; k++) { quad(V(nx - 1, j, k), V(nx - 1, j + 1, k), V(nx - 1, j + 1, k + 1), V(nx - 1, j, k + 1)); quad(V(0, j, k), V(0, j, k + 1), V(0, j + 1, k + 1), V(0, j + 1, k)); }
    for (i = 0; i < nx - 1; i++) for (k = 0; k < nz - 1; k++) { quad(V(i, ny - 1, k), V(i, ny - 1, k + 1), V(i + 1, ny - 1, k + 1), V(i + 1, ny - 1, k)); quad(V(i, 0, k), V(i + 1, 0, k), V(i + 1, 0, k + 1), V(i, 0, k + 1)); }
    for (i = 0; i < nx - 1; i++) for (j = 0; j < ny - 1; j++) { quad(V(i, j, nz - 1), V(i + 1, j, nz - 1), V(i + 1, j + 1, nz - 1), V(i, j + 1, nz - 1)); quad(V(i, j, 0), V(i, j + 1, 0), V(i + 1, j + 1, 0), V(i + 1, j, 0)); }
    var nv = P.length / 3, wood = o.mat === 'wood', la = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[2] >= h[1] ? 2 : 1, clips = o.clips || [];
    for (v = 0; v < nv; v++) {
      var x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      var qx = cl(x, -(h[0] - r), h[0] - r), qy = cl(y, -(h[1] - r), h[1] - r), qz = cl(z, -(h[2] - r), h[2] - r), dx = x - qx, dy = y - qy, dz = z - qz, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      var bx = dx / l, by = dy / l, bz = dz / l, fr = 0, d, e, s, am, u0 = 0, u1 = 0, u2 = 0, u3 = 0, g0 = o.ch || 0, g1 = -1, mk;
      x = qx + bx * r; y = qy + by * r; z = qz + bz * r;
      mk = o.mf ? o.mf(x, y, z, bx, by, bz) : o.mat;
      if (tx && bz > 0.85) {
        u0 = (tx.at[0] + (x - tx.rect[0]) / (tx.rect[2] - tx.rect[0]) * tx.at[2]) / AW; u1 = 1 - (tx.at[1] + (1 - (y - tx.rect[1]) / (tx.rect[3] - tx.rect[1])) * tx.at[3]) / AH;
        u2 = x > tx.rect[0] - 0.004 && x < tx.rect[2] + 0.004 && y > tx.rect[1] - 0.004 && y < tx.rect[3] + 0.004 ? 1 : 0;
        g0 = typeof tx.ch === 'function' ? tx.ch(x, y) : tx.ch || g0;
        if (tx.path) g1 = tx.path(x + o.c[0], y + o.c[1]);
      } else if (mk === 'wood') { u0 = (la === 0 ? x : la === 1 ? y : z) + sd; u1 = (la === 0 ? y + z * 1.37 : la === 1 ? x + z * 1.37 : x + y * 1.37) + sd * 0.3; u2 = 1; u3 = 4; }
      if (o.carve) { d = o.carve(x, y, z, bx, by, bz); if (d) { x -= bx * d; y -= by * d; z -= bz * d; } }
      var px = x + sd, py = y + sd * 0.37, pz = z - sd * 0.61;
      for (i = 0; i < clips.length; i++) {
        var c = clips[i]; s = c[0] * x + c[1] * y + c[2] * z - c[3];
        if (s > -0.12) s += N3(px * 1.9, py * 1.9, pz * 1.9) * (c[4] === undefined ? 0.05 : c[4]);
        if (s > 0) { x -= c[0] * s; y -= c[1] * s; z -= c[2] * s; bx = c[0]; by = c[1]; bz = c[2]; fr = c[5] ? 2 : 1; }
      }
      if (fr && u3 < 1) u2 = 0;
      am = bx * bx * (bx > 0 ? ro[0] : ro[1]) + by * by * (by > 0 ? ro[2] : ro[3]) + bz * bz * (bz > 0 ? ro[4] : ro[5]);
      if (fr) am = Math.max(am, 0.035);
      d = am * (N3(px * 0.8, py * 0.8, pz * 0.8) * 0.7 + N3(px * 2.4 + 5, py * 2.4, pz * 2.4) * 0.3 + N3(px * 6.5, py * 6.5 + 3, pz * 6.5) * 0.12);
      if (cd > 0 && !fr) {
        var ax = sm(h[0] - cw, h[0], Math.abs(P[v * 3])), ay = sm(h[1] - cw, h[1], Math.abs(P[v * 3 + 1])), az = sm(h[2] - cw, h[2], Math.abs(P[v * 3 + 2]));
        e = Math.min(1, ax * ay + ay * az + az * ax);
        if (e > 0) d -= e * Math.max(0, N3(px * 3.6 + 11, py * 3.6, pz * 3.6) + 0.1) * cd * (u2 > 0 && u3 < 1 ? 0.35 : 1);
      }
      P[v * 3] = x + bx * d; P[v * 3 + 1] = y + by * d; P[v * 3 + 2] = z + bz * d;
      S.B.push(bx, by, bz); S.M.push(mid(mk)); S.F.push(fr); S.U.push(u0, u1, u2, u3);
      S.Gv.push(g0, g1, 0, typeof o.mask === 'function' ? o.mask(x, y, z, bx, by, bz) : o.mask || 0);
    }
    if (!cur.hb) cur.hb = h.slice();
    flush(S, o);
  }
  /* 車削：輪廓 prof = [[半徑, 軸向位置, 崩角的權重, 標記], …]（從一端的極點繞過外表面到另一端），繞 o.axis 轉一圈。
   * 標記：'f' = 有凹槽的柱身、'r' = 滾輪的表面（配上圖案的貼圖座標；'r0' = 同一條帶子但不上圖案的邊）、石材名稱 = 這一段換別的石材 */
  function lathe(o) {
    var prof = o.prof, np = prof.length, n = o.n, ax = o.axis || 'y', S = shape(), P = S.P, k, s, i, ro = o.rough === undefined ? 0.012 : o.rough, cd = o.chip === undefined ? 0.05 : o.chip, sd = cur.seed + (o.sd || 0);
    var clips = o.clips || [], R0 = 0, hl = 0;
    for (k = 0; k < np; k++) { R0 = Math.max(R0, prof[k][0]); hl = Math.max(hl, Math.abs(prof[k][1])); }
    for (k = 0; k < np; k++) {
      var p0 = prof[Math.max(0, k - 1)], p1 = prof[Math.min(np - 1, k + 1)], dr = p1[0] - p0[0], da = p1[1] - p0[1], l = Math.sqrt(dr * dr + da * da) || 1, nr = da / l, na = -dr / l;
      var tag = prof[k][3], mk = tag && MT[tag] ? tag : o.mat, cwk = prof[k][2] || 0;
      for (s = 0; s <= n; s++) {
        var a = (s % n) / n * TAU, ca = Math.cos(a), sa = Math.sin(a), rad = prof[k][0], av = prof[k][1], x, y, z, bx, by, bz, fr = 0, d, q;
        if (o.flute && tag === 'f') rad -= o.flute[1] * Math.pow(0.5 - 0.5 * Math.cos(o.flute[0] * a), 1.6);
        if (ax === 'y') { x = rad * ca; y = av; z = rad * sa; bx = nr * ca; by = na; bz = nr * sa; }
        else if (ax === 'x') { x = av; y = rad * sa; z = rad * ca; bx = na; by = nr * sa; bz = nr * ca; }
        else { x = rad * ca; y = rad * sa; z = av; bx = nr * ca; by = nr * sa; bz = na; }
        var px = x + sd, py = y + sd * 0.37, pz = z - sd * 0.61;
        for (i = 0; i < clips.length; i++) {
          var c = clips[i]; q = c[0] * x + c[1] * y + c[2] * z - c[3];
          if (q > -0.1) q += N3(px * 2.3, py * 2.3, pz * 2.3) * (c[4] === undefined ? 0.04 : c[4]);
          if (q > 0) { x -= c[0] * q; y -= c[1] * q; z -= c[2] * q; bx = c[0]; by = c[1]; bz = c[2]; fr = c[5] ? 2 : 1; }
        }
        d = (fr ? Math.max(ro, 0.03) : ro) * (N3(px * 1.1, py * 1.1, pz * 1.1) * 0.7 + N3(px * 3.1 + 5, py * 3.1, pz * 3.1) * 0.3);
        if (cwk > 0 && !fr) d -= cwk * Math.max(0, N3(px * 3.4 + 11, py * 3.4, pz * 3.4) + 0.05) * cd;
        P.push(x + bx * d, y + by * d, z + bz * d); S.B.push(bx, by, bz); S.M.push(mid(mk)); S.F.push(fr);
        if (o.reel !== undefined && (tag === 'r' || tag === 'r0')) S.U.push((o.reel + (av + RHW) / (2 * RHW)) / 3, s / n + 0.5 / NS, tag === 'r' ? 1 : 0, o.reel + 1); else S.U.push(0, 0, 0, 0);
        S.Gv.push(o.ch || 0, -1, 0, typeof o.mask === 'function' ? o.mask(k, x, y, z) : o.mask || 0);
      }
      if (prof[k][0] < 1e-6) { var g = []; for (s = 0; s <= n; s++) g.push(k * (n + 1) + s); S.weld.push(g); } else S.weld.push([k * (n + 1), k * (n + 1) + n]);
    }
    for (k = 0; k < np - 1; k++) for (s = 0; s < n; s++) { var v0 = k * (n + 1) + s, v1 = v0 + n + 1; S.I.push(v0, v1, v1 + 1, v0, v1 + 1, v0 + 1); }
    if (!cur.hb) { cur.cyl = { ax: ax === 'x' ? 0 : ax === 'y' ? 1 : 2, R: R0, hl: hl }; cur.hb = ax === 'x' ? [hl, R0, R0] : ax === 'y' ? [R0, hl, R0] : [R0, R0, hl]; }
    flush(S, o);
  }
  /* 圓柱的輪廓（兩端倒角；tag = 側面的標記） */
  function cylProf(R, hl, r, na, tag) {
    var p = [[0, -hl, 0], [R * 0.55, -hl, 0], [R - r, -hl, 0.6], [R, -hl + r, 1, tag]], i;
    for (i = 1; i < na; i++) p.push([R, -hl + r + (2 * hl - 2 * r) * i / na, i === 1 || i === na - 1 ? 0.35 : 0, tag]);
    p.push([R, hl - r, 1, tag], [R - r, hl, 0.6], [R * 0.55, hl, 0], [0, hl, 0]);
    return p;
  }
  /* 水晶：六角柱，兩端收尖；每個切面各自一組頂點（受光時一整面一起亮） */
  function crystal(o) {
    var S = shape(), n = o.n || 6, R = o.R, h0 = o.h0, i, k, top = [], bot = [], a, T = [0, h0 + o.tip, 0], Bm = [0, -h0 - (o.tipB || 0), 0], m = mid(o.mat || 'crystal');
    for (i = 0; i < n; i++) { a = i / n * TAU + (o.tw || 0); top.push([Math.cos(a) * R * 0.86, h0, Math.sin(a) * R * 0.86]); bot.push([Math.cos(a) * R, -h0, Math.sin(a) * R]); }
    function face(pts) {
      var b = S.P.length / 3, cx = 0, cy = 0, cz = 0, j;
      for (j = 0; j < pts.length; j++) { cx += pts[j][0]; cy += pts[j][1]; cz += pts[j][2]; }
      var p = pts[0], q = pts[1], w = pts[2], nx = (q[1] - p[1]) * (w[2] - p[2]) - (q[2] - p[2]) * (w[1] - p[1]), ny = (q[2] - p[2]) * (w[0] - p[0]) - (q[0] - p[0]) * (w[2] - p[2]), nz = (q[0] - p[0]) * (w[1] - p[1]) - (q[1] - p[1]) * (w[0] - p[0]);
      if (nx * cx + ny * (cy / pts.length) * 0.3 + nz * cz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      for (j = 0; j < pts.length; j++) { S.P.push(pts[j][0], pts[j][1], pts[j][2]); S.B.push(nx / l, ny / l, nz / l); S.M.push(m); S.F.push(0); S.U.push(0, 0, 0, 0); S.Gv.push(o.ch || 0, -1, 0, o.mask === undefined ? 1 : o.mask); }
      for (j = 1; j < pts.length - 1; j++) S.I.push(b, b + j, b + j + 1);
    }
    for (i = 0; i < n; i++) { k = (i + 1) % n; face([bot[i], bot[k], top[k], top[i]]); face([top[i], top[k], T]); face([bot[k], bot[i], Bm]); }
    if (!cur.hb) cur.hb = [R, h0 + o.tip * 0.6, R];
    flush(S, o);
  }

  /* ==================================================================== 機台的每一塊
   * 座標 = 組好之後的位置。層（layer）= 組裝的順序：0 地基 → 1 台座、出幣槽、賠率表 → 2 柱腳、側牆、後板、窗台 → 3 柱身、窗間石 →
   * 4 滾輪 → 5 楣石 → 6 簷部與顯示石 → 7 橫樑 → 8 頂板 → 9 爐口與裝飾。ins = 這一塊從哪個方向插進定位（預設從正上方落下） */
  var LR, MATE = { li1: 'li2', li2: 'li1', ps3a: 'ps3b', ps3b: 'ps3a', lp2a: 'lp2b', lp2b: 'lp2a' }, NOCRK = { bronze: 1, iron: 1, wood: 1, crystal: 1, soot: 1 };
  function jit(a) { return (LR() - 0.5) * 2 * a; }
  function nrm(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function h1(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  /* 一塊方石：e = [x0, x1, y0, y1, z0, z1]；o.cut = [[sx, sy, sz, 深度, 起伏], …] 把那個方向的角敲掉 */
  function blk(name, layer, mat, e, o, po) {
    o = o || {}; po = po || {};
    if (po.ins) po.ins = nrm(po.ins);
    piece(name, layer, po);
    var h = [(e[1] - e[0]) / 2, (e[3] - e[2]) / 2, (e[5] - e[4]) / 2];
    o.mat = mat; o.c = [(e[0] + e[1]) / 2, (e[2] + e[3]) / 2, (e[4] + e[5]) / 2]; o.h = h;
    if (!o.rot) o.rot = [jit(0.012), jit(0.02), jit(0.012)];
    if (o.cut) o.clips = (o.clips || []).concat(o.cut.map(function (q) { var n = nrm(q); return [n[0], n[1], n[2], Math.abs(n[0]) * h[0] + Math.abs(n[1]) * h[1] + Math.abs(n[2]) * h[2] - q[3], q[4]]; }));
    box(o);
    return cur;
  }
  /* 附在目前這一塊上的小零件（鐵箍、銅飾） */
  function sub(mat, e, o) {
    o = o || {};
    o.mat = mat; o.c = [(e[0] + e[1]) / 2, (e[2] + e[3]) / 2, (e[4] + e[5]) / 2]; o.h = [(e[1] - e[0]) / 2, (e[3] - e[2]) / 2, (e[5] - e[4]) / 2];
    if (o.r === undefined) o.r = 0.01; if (o.rough === undefined) o.rough = 0.004; if (o.chip === undefined) o.chip = 0; if (!o.seg) o.seg = 0.3;
    box(o);
  }
  function build() {
    LR = SG.rng(7741);
    var i;
    /* ---- 0 地基：六塊大石，前面兩塊鋪地的石板當踏階 */
    blk('f1', 0, 'granite', [-3.45, -1.16, 0, 0.5, -1.75, 0.04], { rough: 0.035, chip: 0.09, cut: [[-1, 0.6, -1, 0.3, 0.1]] }, { cr: 1 });
    blk('f2', 0, 'basalt', [-1.13, 1.19, 0, 0.48, -1.72, 0.0], { rough: 0.03, chip: 0.07 });
    blk('f3', 0, 'wall', [1.22, 3.45, 0, 0.5, -1.74, 0.07], { rough: 0.025, chip: 0.1, cut: [[1, 0.7, -1, 0.34, 0.12]] }, { cr: 1 });
    blk('f4', 0, 'sand', [-3.42, -0.98, 0, 0.5, 0.07, 1.48], { rough: 0.035, chip: 0.1, cut: [[-1, 0.8, 1, 0.3, 0.1]] }, { cr: 1 });
    blk('f5', 0, 'granite', [-0.95, 0.97, 0, 0.5, 0.03, 1.8], { rough: 0.03, chip: 0.08 }, { cr: 1 });
    blk('f6', 0, 'brick', [1.0, 3.4, 0, 0.5, 0.1, 1.5], { rough: 0.018, chip: 0.1, cut: [[1, 0.9, 0.7, 0.36, 0.12]] });
    blk('st1', 0, 'slate', [-3.05, -1.0, 0, 0.19, 1.5, 1.96], { rough: 0.012, r: 0.02, chip: 0.05, rot: [0, 0.03, 0], cut: [[-1, 0, 1, 0.25, 0.08]] }, { cr: 1, ins: [0, 0.6, 1] });
    blk('st2', 0, 'lime', [1.03, 2.95, 0, 0.16, 1.52, 1.9], { rough: 0.012, r: 0.02, chip: 0.05, rot: [0, -0.04, 0] }, { ins: [0, 0.6, 1] });
    /* ---- 1 台座：後面兩塊（滾輪底下，矮一點）、前面三塊；中央那塊牆上有出幣的拱龕 */
    blk('p1', 1, 'lime', [-3.3, -0.42, 0.5, 1.25, -1.6, 0.3], { rough: 0.03, seg: 0.24, chip: 0.08 });
    blk('p2', 1, 'granite', [-0.38, 3.3, 0.5, 1.25, -1.62, 0.31], { rough: 0.03, seg: 0.24, chip: 0.08 }, { cr: 1 });
    blk('p3', 1, 'sand', [-3.3, -1.03, 0.5, 1.45, 0.35, 1.22], { rough: 0.03, chip: 0.09, cut: [[-1, 1, 1, 0.24, 0.09]] }, { cr: 1 });
    blk('p4', 1, 'brick', [1.01, 3.28, 0.5, 1.45, 0.35, 1.24], { rough: 0.015, chip: 0.08, cut: [[1, 1, 0.5, 0.3, 0.1]] }, { cr: 1 });
    function nicheIn(x, y) { var yy = y + 0.12; return yy < 0 ? 0.42 - Math.abs(x) : 0.42 - Math.sqrt(x * x + yy * yy); }
    blk('p5', 1, 'wall', [-1.0, 0.98, 0.5, 1.45, 0.35, 1.2], { rough: 0.015, chip: 0.05, seg: 0.075, rot: [0, 0, 0],
      carve: function (x, y, z, bx, by, bz) { return bz > 0.85 ? 0.32 * sm(0, 0.06, nicheIn(x, y)) : 0; },
      mf: function (x, y, z, bx, by, bz) { return bz > 0.85 && nicheIn(x, y) > 0.05 ? 'soot' : 'wall'; } });
    function trayIn(x, z) { return Math.min(0.6 - Math.abs(x), 0.17 - Math.abs(z)); }
    blk('tray', 1, 'lime', [-0.74, 0.74, 0.5, 0.92, 1.23, 1.77], { rough: 0.012, chip: 0.05, seg: 0.1, rot: [0, 0, 0], cx: [-0.6, -0.56, 0.56, 0.6], cz: [-0.17, -0.13, 0.13, 0.17],
      carve: function (x, y, z, bx, by, bz) { return by > 0.85 ? 0.27 * sm(0, 0.04, trayIn(x, z)) : 0; },
      mf: function (x, y, z, bx, by, bz) { return by > 0.85 && trayIn(x, z) > 0.03 ? 'soot' : 'lime'; } }, { ins: [0, 0.5, 1] });
    piece('payL', 1, { ins: nrm([0, 0.4, 1]) });
    box({ mat: 'slate', c: [-1.74, 0.955, 1.365], h: [0.76, 0.45, 0.04], rot: [-0.17, 0, 0.012], r: 0.012, rough: 0.006, chip: 0.045, chipW: 0.1, seg: 0.13, cy: [0.203, 0.217, -0.007, 0.007, -0.217, -0.203],
      tex: { rect: [-0.72, -0.42, 0.72, 0.42], at: [0, 0, 800, 470], ch: function (x, y) { return CH.PAY + cl(Math.floor((0.42 - y) / 0.21), 0, 3); } } });
    piece('payR', 1, { ins: nrm([0, 0.4, 1]), cr: 1 });
    box({ mat: 'slate', c: [1.72, 0.945, 1.375], h: [0.76, 0.44, 0.04], rot: [-0.17, 0, -0.02], r: 0.012, rough: 0.006, chip: 0.045, chipW: 0.1, seg: 0.13, cy: [0.1297, 0.1437, -0.1437, -0.1297],
      tex: { rect: [-0.72, -0.41, 0.72, 0.41], at: [0, 480, 800, 470], ch: function (x, y) { return CH.PAY + 4 + cl(Math.floor((0.41 - y) / (0.82 / 3)), 0, 2); } } });
    /* ---- 2 柱腳、側牆下段、後板、窗台 */
    blk('lp0', 2, 'granite', [-3.36, -2.46, 1.45, 1.95, 0.27, 1.18], { rough: 0.03, chip: 0.08 });
    blk('rp0', 2, 'brick', [2.46, 3.35, 1.45, 2.05, 0.27, 1.17], { rough: 0.015, chip: 0.09, cut: [[1, -0.2, 1, 0.16, 0.08]] });
    blk('sl1', 2, 'wall', [-3.3, -2.5, 1.25, 2.9, -1.5, 0.24], { rough: 0.02, chip: 0.1, cut: [[-1, 1, -1, 0.3, 0.12]] }, { cr: 1 });
    blk('sr1', 2, 'granite', [2.5, 3.3, 1.25, 3.1, -1.5, 0.25], { rough: 0.05, chip: 0.12 }, { cr: 2 });
    blk('bk1', 2, 'slate', [-2.5, 0.04, 1.26, 4.62, -1.63, -1.47], { rough: 0.012, chip: 0.06, r: 0.02, seg: 0.3, cut: [[-1, 1, 0, 0.5, 0.12]] }, { cr: 1, ins: [0, 0.5, -1] });
    blk('bk2', 2, 'slate', [0.08, 2.5, 1.26, 4.6, -1.64, -1.48], { rough: 0.012, chip: 0.06, r: 0.02, seg: 0.3 }, { cr: 2, ins: [0, 0.5, -1] });
    piece('si1', 2, { ins: nrm([0, 0.5, 1]) });                // 窗台：兩根老橡木樑，各箍著兩道鐵條；上緣釘一條銅飾
    box({ mat: 'wood', c: [-1.335, 1.6, 0.96], h: [1.245, 0.15, 0.22], rot: [0, 0.004, 0.003], r: 0.025, rough: 0.012, chip: 0.05, seg: 0.16 });
    sub('iron', [-2.2, -2.1, 1.44, 1.765, 0.73, 1.195]); sub('iron', [-0.62, -0.52, 1.44, 1.765, 0.73, 1.195]);
    sub('bronze', [-2.05, -0.68, 1.745, 1.778, 1.1, 1.2], { rough: 0.006 });
    piece('si2', 2, { ins: nrm([0, 0.5, 1]) });
    box({ mat: 'wood', c: [1.255, 1.595, 0.94], h: [1.325, 0.145, 0.22], rot: [0, -0.005, -0.004], r: 0.025, rough: 0.012, chip: 0.05, seg: 0.16 });
    sub('iron', [0.45, 0.56, 1.44, 1.755, 0.71, 1.175]); sub('iron', [2.0, 2.11, 1.44, 1.755, 0.71, 1.175]);
    sub('bronze', [0.62, 1.94, 1.735, 1.768, 1.08, 1.18], { rough: 0.006 });
    /* ---- 3 柱身、側牆上段、窗間石 */
    var FL = [16, 0.022], LC = nrm([0.6, 0.15, 0.78]);
    piece('lp1', 3);                                           // 左柱：三段石灰岩的柱鼓（中間那段裂成兩半，用鐵箍箍著），頂上一塊砂岩
    lathe({ mat: 'lime', axis: 'y', n: 20, prof: cylProf(0.42, 0.40, 0.03, 3, 'f'), flute: FL, c: [-2.9, 2.35, 0.72], rough: 0.012, chip: 0.06 });
    piece('lp2a', 3, { sb: 1 });
    lathe({ mat: 'lime', axis: 'y', n: 20, prof: cylProf(0.42, 0.375, 0.03, 3, 'f'), flute: FL, c: [-2.9, 3.125, 0.72], rough: 0.012, chip: 0.06, clips: [[LC[0], LC[1], LC[2], -0.014, 0.03, 1]] });
    lathe({ mat: 'iron', axis: 'y', n: 20, prof: [[0.41, -0.05, 0], [0.45, -0.042, 0], [0.45, 0.042, 0], [0.41, 0.05, 0]], c: [-2.9, 3.16, 0.72], rough: 0.003, chip: 0 });
    piece('lp2b', 3, { sb: 1 });
    lathe({ mat: 'lime', axis: 'y', n: 20, prof: cylProf(0.42, 0.375, 0.03, 3, 'f'), flute: FL, c: [-2.9, 3.125, 0.72], rough: 0.012, chip: 0.06, clips: [[-LC[0], -LC[1], -LC[2], -0.014, 0.03, 1]] });
    piece('lp3', 3, { cr: 1 });
    lathe({ mat: 'lime', axis: 'y', n: 20, prof: cylProf(0.42, 0.26, 0.03, 2, 'f'), flute: FL, c: [-2.9, 3.76, 0.72], rough: 0.012, chip: 0.07, clips: [[0.55, 0.7, 0.45, 0.4, 0.05]] });
    blk('lp4', 3, 'sand', [-3.36, -2.44, 4.02, 4.62, 0.26, 1.18], { rough: 0.03, chip: 0.1, cut: [[-1, 1, 1, 0.2, 0.08]] }, { cr: 1 });
    blk('rp1', 3, 'basalt', [2.48, 3.3, 2.05, 2.72, 0.3, 1.14], { rough: 0.03, chip: 0.08 });          // 右柱：玄武岩、牆塊、一截大理石柱，頂上一塊花崗岩
    blk('rp2', 3, 'wall', [2.5, 3.33, 2.72, 3.42, 0.28, 1.15], { rough: 0.02, chip: 0.09, cut: [[1, 1, 1, 0.2, 0.08]] }, { cr: 1 });
    piece('rp3', 3);
    lathe({ mat: 'marble', axis: 'y', n: 20, prof: cylProf(0.4, 0.29, 0.03, 2, 'f'), flute: [14, 0.02], c: [2.9, 3.71, 0.72], rough: 0.008, chip: 0.05, clips: [[0.5, 0.75, 0.43, 0.38, 0.05]] });
    blk('rp4', 3, 'granite', [2.44, 3.36, 4.0, 4.62, 0.26, 1.18], { rough: 0.035, chip: 0.1 }, { cr: 1 });
    function ventIn(y, z) { return 0.27 - Math.sqrt((y - 0.1) * (y - 0.1) + (z + 0.1) * (z + 0.1)); }      // 側牆上的排焰口
    [-1, 1].forEach(function (s) {
      blk(s < 0 ? 'sl2' : 'sr2', 3, s < 0 ? 'sand' : 'brick', s < 0 ? [-3.28, -2.52, 2.9, 4.62, -1.48, 0.22] : [2.52, 3.26, 3.1, 4.62, -1.46, 0.2], { rough: s < 0 ? 0.03 : 0.016, chip: 0.1, seg: 0.1, rot: [0, 0, 0],
        carve: function (x, y, z, bx) { return bx * s > 0.85 ? 0.2 * sm(0, 0.08, ventIn(y, z)) : 0; },
        mf: function (x, y, z, bx) { return bx * s > 0.85 && ventIn(y, z) > 0.04 ? 'soot' : s < 0 ? 'sand' : 'brick'; },
        mask: function (x, y, z, bx) { return bx * s > 0.85 ? sm(0.02, 0.14, ventIn(y, z)) : 0; } }, { cr: 1 });
    });
    [-0.87, 0.87].forEach(function (x, j) {                    // 窗間石：兩軸之間的玄武岩立石，正面刻著導焰槽，中獎線的高度釘一顆銅釘
      blk('mu' + j, 3, 'basalt', [x - 0.15, x + 0.15, 1.75, 3.35, 0.38, 1.15], { rough: 0.008, chip: 0.04, chipW: 0.08, r: 0.018, seg: 0.1, rot: [0, 0, jit(0.006)],
        tex: { rect: [-0.13, -0.78, 0.13, 0.78], at: [800, 120, 96, 576], ch: CH.COND, path: function (wx, wy) { return 0.45 + 0.5 * (3.35 - wy) / 0.8; } } }, { ins: [0, 0.35, 1] });
      sub('bronze', [x - 0.075, x + 0.075, RY - 0.075, RY + 0.075, 1.145, 1.19], { r: 0.02, mask: 1, ch: CH.NODE, seg: 0.08 });
    });
    /* ---- 4 滾輪：三顆舊的淺色石灰岩鼓石，兩端嵌著銅軸 */
    var rp = [[0, -RHW, 0], [0.2, -RHW, 0, 'bronze'], [0.26, -RHW, 0, 'bronze'], [0.3, -RHW, 0], [RR - 0.07, -RHW, 0.4, 'r0'], [RR, -RHW + 0.05, 1, 'r'], [RR, -0.36, 0.1, 'r'], [RR, 0, 0, 'r'], [RR, 0.36, 0.1, 'r'],
      [RR, RHW - 0.05, 1, 'r'], [RR - 0.07, RHW, 0.4, 'r0'], [0.3, RHW, 0], [0.26, RHW, 0, 'bronze'], [0.2, RHW, 0, 'bronze'], [0, RHW, 0]];
    for (i = 0; i < 3; i++) {
      piece('reel' + i, 4, { ins: nrm([0, 1, 0.15]), reel: i, cr: 2, noSeam: true });
      lathe({ mat: 'reel', axis: 'x', n: 48, prof: rp, c: [RX[i], RY, RZ], reel: i, rough: 0.004, chip: 0.035 });
    }
    /* ---- 5 楣石：一整條石灰岩斜斜地斷成兩截，正面用一根鐵扒釘釘著 */
    var LN = nrm([0.9, 0.42, 0.08]), LD = LN[0] * 0.5 + LN[1] * 3.575 + LN[2] * 0.945;
    function lclip(cx, sg) { return [sg * LN[0], sg * LN[1], sg * LN[2], sg * (LD - (LN[0] * cx + LN[1] * 3.575 + LN[2] * 0.945)) - 0.018, 0.035, 1]; }
    function ltex(x0, x1) {
      var cx = (x0 + x1) / 2;
      return { rect: [x0 - cx + 0.02, -0.2, x1 - cx - 0.02, 0.2], at: [800 + (x0 + 0.02 + 2.56) / 5.12 * 1248, 0, (x1 - x0 - 0.04) / 5.12 * 1248, 110], ch: CH.COND,
        path: function (wx) { return 0.35 + 0.2 * Math.min(1, Math.abs(Math.abs(wx) - 1.28) / 1.25); } };
    }
    blk('li1', 5, 'lime', [-2.56, 0.75, 3.35, 3.8, 0.72, 1.17], { rot: [0, 0, 0], rough: 0.014, chip: 0.06, seg: 0.13, clips: [lclip(-0.905, 1)], tex: ltex(-2.56, 0.75) }, { cr: 1, ins: [0, 0.5, 1], long: true });
    blk('li2', 5, 'lime', [0.25, 2.56, 3.35, 3.8, 0.72, 1.17], { rot: [0, 0, 0], rough: 0.014, chip: 0.06, seg: 0.13, clips: [lclip(1.405, -1)], tex: ltex(0.25, 2.56) }, { ins: [0, 0.5, 1], long: true });
    piece('cramp', 5, { ins: nrm([0, 0.2, 1]), small: true, noSeam: true });
    sub('iron', [0.2, 0.8, 3.53, 3.61, 1.165, 1.205]); sub('iron', [0.2, 0.275, 3.49, 3.65, 1.16, 1.215]); sub('iron', [0.725, 0.8, 3.49, 3.65, 1.16, 1.215]);
    /* ---- 6 簷部：左邊一塊磚牆、中央的花崗岩（前面嵌著黑曜石的顯示石）、右邊兩塊；顯示石上方一塊斷掉的牛腿托著爐口 */
    function gtex(wx, cx) { return { rect: [wx - 0.12 - cx, -0.39, wx + 0.12 - cx, 0.39], at: [900, 120, 96, 312], ch: CH.COND, path: function (x, wy) { return 0.05 + 0.3 * (4.62 - wy) / 0.82; } }; }
    blk('en1', 6, 'brick', [-2.44, -1.12, 3.8, 4.62, 0.2, 1.13], { rot: [0, 0, 0], rough: 0.014, chip: 0.09, cut: [[-1, 1, 1, 0.22, 0.1]], tex: gtex(-1.28, -1.78) }, { cr: 1, ins: [0, 0.6, 1] });
    blk('en2', 6, 'granite', [-1.1, 1.1, 3.8, 4.62, 0.2, 0.82], { rough: 0.03, seg: 0.25 });
    blk('disp', 6, 'obsid', [-1.08, 1.08, 3.84, 4.4, 0.84, 1.12], { rough: 0.003, chip: 0.04, chipW: 0.07, r: 0.015, seg: 0.18, rot: [0, 0, 0.004] }, { ins: [0, 0.3, 1], cr: 1 });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { sub('bronze', [q[0] * 1.03 - 0.08, q[0] * 1.03 + 0.08, 4.12 + q[1] * 0.25 - 0.06, 4.12 + q[1] * 0.25 + 0.06, 1.1, 1.145], { rough: 0.005 }); });
    blk('corb', 6, 'lime', [-0.52, 0.52, 4.42, 4.62, 0.84, 1.66], { rough: 0.02, chip: 0.07, cut: [[0, -1, 1, 0.16, 0.05]] }, { ins: [0, 0.5, 1], cr: 1 });
    blk('sh1', 6, 'sand', [-1.08, -0.56, 4.42, 4.62, 0.84, 1.12], { rough: 0.02, chip: 0.06 }, { small: true, ins: [0, 0.5, 1] });
    blk('sh2', 6, 'basalt', [0.56, 1.08, 4.42, 4.62, 0.84, 1.13], { rough: 0.02, chip: 0.06 }, { small: true, ins: [0, 0.5, 1] });
    blk('en3', 6, 'granite', [1.12, 1.86, 3.8, 4.62, 0.22, 1.14], { rot: [0, 0, 0], rough: 0.03, chip: 0.09, tex: gtex(1.28, 1.49) }, { ins: [0, 0.6, 1] });
    blk('en4', 6, 'wall', [1.88, 2.44, 3.8, 4.62, 0.2, 1.12], { rough: 0.02, chip: 0.1, cut: [[1, 1, 1, 0.2, 0.08]] }, { cr: 1 });
    /* ---- 7 橫樑：前後各一根老橡木橫跨整座機台（鐵箍），兩側各墊一塊石頭 */
    piece('bmF', 7, { ins: nrm([0, 0.7, 1]), long: true });
    box({ mat: 'wood', c: [-0.04, 4.75, 0.97], h: [3.5, 0.13, 0.17], rot: [0, 0.003, 0.004], r: 0.03, rough: 0.014, chip: 0.06, seg: 0.2 });
    [-3.22, -1.5, 1.62, 3.14].forEach(function (x) { sub('iron', [x - 0.05, x + 0.05, 4.61, 4.895, 0.79, 1.155]); });
    piece('bmB', 7, { ins: nrm([0, 0.7, -1]), long: true });
    box({ mat: 'wood', c: [0.05, 4.75, -1.44], h: [3.46, 0.13, 0.16], rot: [0, -0.004, -0.003], r: 0.03, rough: 0.014, chip: 0.06, seg: 0.2 });
    [-3.1, 3.2].forEach(function (x) { sub('iron', [x - 0.05, x + 0.05, 4.61, 4.895, -1.615, -1.265]); });
    blk('sfL', 7, 'basalt', [-3.3, -2.52, 4.62, 4.88, -1.26, 0.78], { rough: 0.03, chip: 0.08, seg: 0.25 });
    blk('sfR', 7, 'lime', [2.52, 3.3, 4.62, 4.88, -1.26, 0.78], { rough: 0.03, chip: 0.08, seg: 0.25 });
    /* ---- 8 頂板：四塊大石板，頂面是平的（古龍停在上面）；右邊那塊斷成兩片 */
    var TR = [0.03, 0.03, 0.006, 0.02, 0.03, 0.03], PN = nrm([0.5, 0, 0.87]), PD = PN[0] * 2.2 + PN[2] * -0.2;
    function pclip(cx, cz, sg) { return [sg * PN[0], 0, sg * PN[2], sg * (PD - PN[0] * cx - PN[2] * cz) - 0.016, 0.04, 1]; }
    blk('ps1', 8, 'slate', [-3.32, -1.24, 4.88, HT, -1.72, 1.14], { rot: [0, jit(0.01), 0], rough: TR, chip: 0.07, chipW: 0.14, seg: 0.22, cut: [[-1, 0, 1, 0.3, 0.1]] }, { cr: 1 });
    blk('ps2', 8, 'granite', [-1.21, 1.06, 4.88, HT, -1.7, 1.12], { rot: [0, jit(0.01), 0], rough: TR, chip: 0.07, chipW: 0.14, seg: 0.22 }, { cr: 1 });
    blk('ps3a', 8, 'sand', [1.09, 3.3, 4.88, HT, -1.72, 0.55], { rot: [0, 0, 0], rough: TR, chip: 0.07, chipW: 0.14, seg: 0.2, clips: [pclip(2.195, -0.585, 1)] });
    blk('ps3b', 8, 'sand', [1.09, 3.3, 4.88, HT, -0.95, 1.14], { rot: [0, 0, 0], rough: TR, chip: 0.07, chipW: 0.14, seg: 0.2, clips: [pclip(2.195, 0.095, -1)], cut: [[1, 0, 1, 0.26, 0.1]] });
    /* ---- 9 爐口（浮在牛腿上方的鐵火盆，盆裡懸著星核水晶）、後緣兩角的水晶、前緣兩角的小石、中獎線的銅指針、幾顆浮著的符文石 */
    piece('bowl', 9, { ins: nrm([0, 1, 0.5]), flo: [0.03, 1.1, 0.6], noSeam: true, upr: true });
    lathe({ mat: 'iron', axis: 'y', n: 22, prof: [[0, -0.22, 0], [0.2, -0.2, 0], [0.4, -0.06, 0], [0.5, 0.14, 0], [0.53, 0.2, 0, 'bronze'], [0.53, 0.24, 0, 'bronze'], [0.46, 0.24, 0, 'bronze'], [0.43, 0.12, 0, 'soot'], [0.28, -0.04, 0, 'soot'], [0, -0.1, 0, 'soot']],
      c: [0, 4.92, 1.62], rough: 0.006, chip: 0, mask: function (k) { return k >= 7 ? 1 : 0; } });
    piece('core', 9, { flo: [0.05, 1.7, 2.1], noSeam: true, upr: true, small: true });
    crystal({ c: [0, 5.12, 1.62], R: 0.12, h0: 0.08, tip: 0.2, tipB: 0.15, ch: CH.RUNE2 });
    [[-2.95, -1.38, 1], [2.92, -1.42, -1]].forEach(function (q, j) {
      piece('cx' + j, 9, { upr: true, noSeam: true });
      box({ mat: 'granite', c: [q[0], HT + 0.06, q[1]], h: [0.32, 0.07, 0.26], rot: [0, jit(0.4), 0], r: 0.03, rough: 0.03, chip: 0.06, seg: 0.12 });
      crystal({ c: [q[0], HT + 0.36, q[1]], R: 0.15, h0: 0.26, tip: 0.22, tipB: 0.04, rot: [0.1 * q[2], 0, 0.08], ch: CH.RUNE2 });
      crystal({ c: [q[0] + 0.2 * q[2], HT + 0.24, q[1] + 0.1], R: 0.1, h0: 0.16, tip: 0.15, tipB: 0.03, rot: [0.3, 0, -0.45 * q[2]], ch: CH.RUNE2, tw: 0.5 });
      crystal({ c: [q[0] - 0.17 * q[2], HT + 0.2, q[1] + 0.16], R: 0.085, h0: 0.12, tip: 0.13, tipB: 0.03, rot: [0.5, 0, 0.4 * q[2]], ch: CH.RUNE2, tw: 0.2 });
    });
    blk('fb0', 9, 'granite', [-3.22, -2.82, HT, HT + 0.27, 0.7, 1.1], { rough: 0.03, chip: 0.1, seg: 0.1, cut: [[1, 1, 0, 0.12, 0.04], [-1, 1, 1, 0.1, 0.04]] }, { small: true });
    blk('fb1', 9, 'lime', [2.86, 3.24, HT, HT + 0.31, 0.72, 1.1], { rough: 0.03, chip: 0.1, seg: 0.1, cut: [[-1, 1, 0, 0.13, 0.04], [1, 1, 1, 0.1, 0.04]] }, { small: true });
    [-1, 1].forEach(function (s, j) {
      piece('pt' + j, 9, { ins: nrm([s, 0, 0.5]), flo: [0.012, 2.2, j * 2], noSeam: true, small: true, upr: true });
      box({ mat: 'bronze', c: [s * 2.58, RY, 1.21], h: [0.24, 0.15, 0.06], rot: [0, 0, 0], r: 0.012, rough: 0.004, chip: 0.01, seg: 0.06, clips: [[-s * 0.5, 0.866, 0, 0.12, 0], [-s * 0.5, -0.866, 0, 0.12, 0]],
        mask: function (x) { return sm(0, 0.2, -s * x); }, ch: CH.NODE });
    });
    [[-3.9, 2.25, 0.95, 0.23], [-3.82, 3.9, 0.35, 0.19], [3.86, 1.95, 0.9, 0.2], [3.92, 3.35, 0.6, 0.24], [3.8, 4.55, -0.45, 0.17]].forEach(function (q, j) {
      piece('fl' + j, 9, { ins: nrm([q[0] > 0 ? 1 : -1, 0.3, 0.2]), flo: [0.07 + 0.03 * (j % 3), 0.7 + 0.23 * j, j * 1.9], noSeam: true, small: true, upr: true });
      box({ mat: ['basalt', 'granite', 'slate', 'lime', 'basalt'][j], c: [q[0], q[1], q[2]], h: [q[3], q[3] * 1.25, q[3] * 0.6], rot: [jit(0.12), jit(0.45), jit(0.2)], r: 0.03, rough: 0.03, chip: 0.07, seg: 0.09,
        cut: [[1, 1, 0.3, q[3] * 0.5, 0.05], [-1, -1, 0.2, q[3] * 0.4, 0.05]], tex: { rect: [-q[3] * 0.72, -q[3] * 0.72, q[3] * 0.72, q[3] * 0.72], at: [1100 + 128 * j, 120, 128, 128], ch: CH.RUNE } });
    });
  }

  /* 幾何收尾：石縫（跟別塊貼著的地方）、裂痕的斷面、每個頂點的顏色與風化，然後包成一個 BufferGeometry */
  function finish() {
    var n = GB.pos.length / 3, pos = GB.pos, bn = GB.bn, col = new Float32Array(n * 3), aM = new Float32Array(n * 4), aD = new Float32Array(n * 4), aC = new Float32Array(n * 4), aW = new Float32Array(n * 2),
      aG = new Float32Array(GB.aG), sk = new Uint16Array(n * 4), sw = new Float32Array(n * 4), i, j, k, p, q, m, x, y, z;
    pieces.forEach(function (p) {
      var h = p.hb, r = SG.rng(p.i * 977 + 13), b = p.bb, mx = Math.max(h[0], h[1], h[2]), la = h[0] === mx ? 0 : h[1] === mx ? 1 : 2, kk;
      p.vol = p.cyl ? Math.PI * p.cyl.R * p.cyl.R * 2 * p.cyl.hl : 8 * h[0] * h[1] * h[2];
      p.size = Math.pow(p.vol, 1 / 3);
      p.nb = [];
      if (!p.noSeam) pieces.forEach(function (o) {
        if (o !== p && !o.noSeam && MATE[p.name] !== o.name && b[0] < o.bb[3] + 0.08 && b[3] > o.bb[0] - 0.08 && b[1] < o.bb[4] + 0.08 && b[4] > o.bb[1] - 0.08 && b[2] < o.bb[5] + 0.08 && b[5] > o.bb[2] - 0.08) p.nb.push(o);
      });
      p.crk = [];
      for (kk = 0; kk < p.ncr; kk++) {
        var a = r() * TAU, nn = [Math.cos(a), (r() - 0.5) * 0.8, Math.sin(a)], e, pn, pe;
        if (p.reel >= 0) nn = [r() < 0.5 ? 1 : -1, (r() - 0.5) * 0.9, (r() - 0.5) * 0.9];
        else if (mx > 2.1 * (h[0] + h[1] + h[2] - mx) / 2) { nn[la] = (r() < 0.5 ? 1.6 : -1.6); }                // 長條形的石材：裂痕橫過短邊
        nn = nrm(nn);
        var rv = [r() - 0.5, r() - 0.5, r() - 0.5];
        e = nrm([nn[1] * rv[2] - nn[2] * rv[1], nn[2] * rv[0] - nn[0] * rv[2], nn[0] * rv[1] - nn[1] * rv[0]]);
        pn = Math.abs(nn[0]) * h[0] + Math.abs(nn[1]) * h[1] + Math.abs(nn[2]) * h[2]; pe = Math.abs(e[0]) * h[0] + Math.abs(e[1]) * h[1] + Math.abs(e[2]) * h[2];
        p.crk.push({ n: nn, d: (r() - 0.5) * 0.7 * pn, e: e, e0: r() < (p.reel >= 0 ? 0 : 0.45) ? -pe * 3 : (r() - 0.75) * pe * 0.8, f: Math.max(0.03, pe * 0.3) });
      }
    });
    for (i = 0; i < n; i++) {
      j = i * 3; x = pos[j]; y = pos[j + 1]; z = pos[j + 2]; p = pieces[GB.sk[i]]; m = MT[MKEY[GB.mi[i]]];
      var bx = bn[j], by = bn[j + 1], bz = bn[j + 2], fr = GB.fr[i], sd = p.seed, c = p.c, seam = fr === 2 ? 1 : 0, d, dx, dy, dz;
      for (k = 0; k < p.nb.length && seam < 1; k++) {
        q = p.nb[k].bb; dx = Math.max(q[0] - x, 0, x - q[3]); dy = Math.max(q[1] - y, 0, y - q[4]); dz = Math.max(q[2] - z, 0, z - q[5]); d = dx * dx + dy * dy + dz * dz;
        if (d < 0.0049) seam = Math.max(seam, 1 - Math.sqrt(d) / 0.07);
      }
      aG[i * 4 + 2] = seam;
      var rx = x - c[0], ry = y - c[1], rz = z - c[2], nc = NOCRK[MKEY[GB.mi[i]]] ? 0 : 1;
      for (k = 0; k < 2; k++) {
        var ck = p.crk[k];
        if (!ck) { aC[i * 4 + k * 2] = 1; continue; }
        aC[i * 4 + k * 2] = ck.n[0] * rx + ck.n[1] * ry + ck.n[2] * rz - ck.d + 0.07 * N3(x * 0.9 + sd + k * 7, y * 0.9, z * 0.9 - sd);
        aC[i * 4 + k * 2 + 1] = nc * sm(ck.e0 - ck.f, ck.e0 + ck.f, ck.e[0] * rx + ck.e[1] * ry + ck.e[2] * rz);
      }
      // 顏色：石材的兩個色調依雜訊混合；每一塊再各自偏亮或偏暗一點
      var t = cl(N3((x + sd) * m.f * 0.5, (y - sd) * m.f * 0.5, (z + sd * 0.5) * m.f * 0.5) * 0.5 + 0.5 + N3(x * m.f * 2.1, y * m.f * 2.1 + sd, z * m.f * 2.1) * 0.2, 0, 1), tv = 0.84 + 0.3 * h1(p.i), cr, cg, cb, w;
      t = Math.pow(t, m.k);
      if (m.vein) t = Math.max(t, 1 - sm(0, 0.05, Math.abs(N3(x * 1.3 + sd, y * 1.3, z * 1.3 + 4)))) ;
      cr = lerp(m.a[0], m.b[0], t) * tv; cg = lerp(m.a[1], m.b[1], t) * tv; cb = lerp(m.a[2], m.b[2], t) * tv;
      if (fr) { cr = lerp(cr, m.a[0] * 1.2, 0.55); cg = lerp(cg, m.a[1] * 1.2, 0.55); cb = lerp(cb, m.a[2] * 1.2, 0.55); }
      w = 1 + (1 - Math.max(Math.abs(bx), Math.abs(by), Math.abs(bz))) * 0.5;                                 // 稜角磨得比較亮
      w *= 1 - m.streak * (1 - Math.abs(by)) * Math.max(0, N3(x * 3.7 + sd, y * 0.3, z * 3.7 - sd) * 0.9 + 0.25) * 0.6;   // 直的面上雨水沖出來的條痕
      w *= 0.82 + 0.18 * sm(0, 0.6, y);                                                                       // 靠近地面的地方比較髒
      cr *= w; cg *= w; cb *= w;
      w = m.moss * sm(0.5, 0.78, N3(x * 0.8 + 31, y * 0.8, z * 0.8 + sd) * 0.5 + 0.5) * (0.3 + 0.7 * Math.max(0, by)) * (fr ? 0.2 : 1) * 0.7;   // 青苔
      cr = lerp(cr, MOSS[0], w); cg = lerp(cg, MOSS[1], w); cb = lerp(cb, MOSS[2], w);
      if (by > 0.5 && !m.metal) { w = 0.1 * by; cr = lerp(cr, 0.42, w); cg = lerp(cg, 0.39, w); cb = lerp(cb, 0.33, w); }   // 頂面積的灰
      col[j] = cr; col[j + 1] = cg; col[j + 2] = cb;
      aM[i * 4] = cl(m.rough + (t - 0.5) * 0.12 + (fr ? 0.05 : 0), 0.05, 1); aM[i * 4 + 1] = m.metal;
      w = MKEY[GB.mi[i]] === 'wood';
      aD[i * 4] = w ? 0 : m.dA; aD[i * 4 + 1] = w ? 1 : 0; aD[i * 4 + 2] = m.amt; aD[i * 4 + 3] = cl(1 - 0.45 * seam, 0.4, 1) * (0.8 + 0.2 * sm(0, 0.5, y));
      aW[i * 2] = m.ash; aW[i * 2 + 1] = m.brk;
      sk[i * 4] = GB.sk[i]; sw[i * 4] = 1;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(GB.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aM', new THREE.BufferAttribute(aM, 4)); g.setAttribute('aD', new THREE.BufferAttribute(aD, 4));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(GB.aU, 4)); g.setAttribute('aG', new THREE.BufferAttribute(aG, 4)); g.setAttribute('aC', new THREE.BufferAttribute(aC, 4)); g.setAttribute('aW', new THREE.BufferAttribute(aW, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(sk, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(GB.idx, 1) : new THREE.Uint16BufferAttribute(GB.idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 80);
    W.tris = GB.idx.length / 3; W.verts = n;
    GB = null;
    return g;
  }
  /* 碎石：兩種形狀（石塊、石片），各用一個 InstancedMesh。同時有三百顆，低面數版一顆 32 面（原本 80） */
  function rubbleGeo(kind) {
    var g = SG.SDF.low ? new THREE.OctahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, 1), P = g.attributes.position, n = P.count, col = new Float32Array(n * 3), aM = new Float32Array(n * 4), aD = new Float32Array(n * 4), i, x, y, z, d, t, mx;
    for (i = 0; i < n; i++) {
      x = P.getX(i); y = P.getY(i); z = P.getZ(i);
      d = 1 + 0.26 * N3(x * 1.3 + kind * 9, y * 1.3, z * 1.3) + 0.1 * N3(x * 3.1, y * 3.1 + kind * 5, z * 3.1);
      mx = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)); d *= lerp(1, 0.8 / mx, 0.6);                     // 往方塊靠：有稜有角
      if (kind) { y *= 0.42; x *= 1.15; }
      P.setXYZ(i, x * d, y * d, z * d);
      t = 0.8 + 0.3 * N3(x * 2.2 + 3, y * 2.2, z * 2.2);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = t; aM[i * 4] = 0.92; aD[i * 4] = 1; aD[i * 4 + 2] = 1; aD[i * 4 + 3] = 1;
    }
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aM', new THREE.BufferAttribute(aM, 4)); g.setAttribute('aD', new THREE.BufferAttribute(aD, 4));
    return g;
  }

  /* ==================================================================== 貼圖
   * 圖案：粗黑邊、飽和色的彩繪（畫在 [-1, 1] 的方框裡）。m = true 時只畫發光用的遮罩（圖案的內部塗白） */
  var OUT = '#1c120a';
  function symPaint(g, id, m) {
    function F(st) { g.fillStyle = m ? '#fff' : st; g.fill(); }
    function O(w) { if (m) return; g.lineWidth = w || 0.16; g.strokeStyle = OUT; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); }
    function LG(x0, y0, x1, y1, a, b, c) { var q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, a); if (c) { q.addColorStop(0.5, b); q.addColorStop(1, c); } else q.addColorStop(1, b); return q; }
    function RG(x, y, r0, r1, a, b, c) { var q = g.createRadialGradient(x, y, r0, x, y, r1); q.addColorStop(0, a); if (c) { q.addColorStop(0.55, b); q.addColorStop(1, c); } else q.addColorStop(1, b); return q; }
    function poly(p) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); g.closePath(); }
    function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath(); }
    function fl(st, a) { if (m) return; g.save(); g.globalAlpha = a === undefined ? 1 : a; g.fillStyle = st; g.fill(); g.restore(); }
    function star(x, y, r, st) { if (m) return; g.beginPath(); for (var i = 0; i < 8; i++) { var a = i * PI / 4 - PI / 2, q = i % 2 ? r * 0.3 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fillStyle = st || '#fff'; g.fill(); }
    function tongue(x, y, w, h, lean) { g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 1.25, y - h * 0.55, x + lean, y - h); g.quadraticCurveTo(x + w * 0.5 + lean * 0.4, y - h * 0.5, x + w, y); g.closePath(); }
    var i, P;
    switch (id) {
      case 0:                                                  // 魔莓：一對紫色的莓果
        if (!m) {
          g.beginPath(); g.moveTo(0.1, -0.88); g.quadraticCurveTo(-0.28, -0.5, -0.42, 0.0); g.moveTo(0.1, -0.88); g.quadraticCurveTo(0.44, -0.45, 0.48, 0.1);
          g.lineCap = 'round'; g.lineWidth = 0.22; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 0.09; g.strokeStyle = '#4a9a2c'; g.stroke();
        }
        g.beginPath(); g.moveTo(0.1, -0.9); g.quadraticCurveTo(0.5, -1.08, 0.9, -0.7); g.quadraticCurveTo(0.42, -0.5, 0.1, -0.9); g.closePath(); O(0.14); F(LG(0.1, -0.95, 0.85, -0.6, '#8fe043', '#2f8a22'));
        [[-0.43, 0.42, 0.52], [0.5, 0.5, 0.45]].forEach(function (b) {
          g.beginPath(); g.arc(b[0], b[1], b[2], 0, TAU); O(0.17); F(RG(b[0] - b[2] * 0.3, b[1] - b[2] * 0.35, b[2] * 0.08, b[2] * 1.15, '#e9a2ff', '#a53df0', '#4f1596'));
          g.beginPath(); g.ellipse(b[0] - b[2] * 0.36, b[1] - b[2] * 0.4, b[2] * 0.2, b[2] * 0.3, -0.6, 0, TAU); fl('#fff', 0.75);
          star(b[0] + b[2] * 0.3, b[1] + b[2] * 0.25, b[2] * 0.24, 'rgba(255,240,255,0.85)');
        });
        break;
      case 1:                                                  // 魔藥：圓底燒瓶，半瓶翠綠的藥水
        g.beginPath(); g.moveTo(-0.18, -0.72); g.lineTo(-0.18, -0.3); g.bezierCurveTo(-0.9, -0.05, -0.88, 0.94, 0, 0.94); g.bezierCurveTo(0.88, 0.94, 0.9, -0.05, 0.18, -0.3); g.lineTo(0.18, -0.72); g.closePath();
        O(0.17); F('#d5f2e4');
        g.save(); g.clip(); g.fillStyle = m ? '#fff' : LG(0, 0.05, 0, 0.94, '#63f595', '#17b455', '#0a6e36'); g.fillRect(-1, 0.06, 2, 1);
        if (!m) { g.fillStyle = '#b6ffd0'; g.beginPath(); g.ellipse(0, 0.06, 0.66, 0.07, 0, 0, TAU); g.fill(); }
        g.restore();
        rr(-0.29, -0.82, 0.58, 0.15, 0.05); O(0.13); F('#d5f2e4');
        rr(-0.16, -1.0, 0.32, 0.2, 0.05); O(0.13); F('#a8743c');
        if (!m) {
          g.fillStyle = 'rgba(255,255,255,0.8)'; [[-0.2, 0.5, 0.09], [0.16, 0.34, 0.06], [0.05, 0.68, 0.05], [0.3, 0.6, 0.04]].forEach(function (b) { g.beginPath(); g.arc(b[0], b[1], b[2], 0, TAU); g.fill(); });
          g.beginPath(); g.ellipse(-0.42, 0.2, 0.07, 0.3, 0.35, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fill();
        }
        break;
      case 2:                                                  // 巫師帽：彎尖的藍帽子，金色帽帶
        g.beginPath(); g.moveTo(-0.62, 0.5); g.quadraticCurveTo(-0.3, -0.35, 0.1, -0.93); g.quadraticCurveTo(0.5, -1.0, 0.76, -0.6); g.quadraticCurveTo(0.44, -0.72, 0.3, -0.54); g.quadraticCurveTo(0.5, 0.0, 0.64, 0.5); g.closePath();
        O(0.17); F(LG(-0.6, 0, 0.7, 0, '#6f9dff', '#3152d8', '#1b2684'));
        g.beginPath(); g.ellipse(0, 0.6, 0.98, 0.3, 0, 0, TAU); O(0.17); F(LG(0, 0.3, 0, 0.9, '#5d8bff', '#1f2e96'));
        g.beginPath(); g.moveTo(-0.57, 0.36); g.quadraticCurveTo(0, 0.6, 0.6, 0.36); g.lineTo(0.63, 0.53); g.quadraticCurveTo(0, 0.79, -0.61, 0.53); g.closePath(); O(0.1); F('#f6c935');
        rr(-0.13, 0.44, 0.26, 0.26, 0.04); O(0.09); F('#fff0a0');
        star(0.02, -0.1, 0.2, '#ffe45c'); star(0.3, 0.14, 0.1, '#ffe45c'); star(-0.26, 0.16, 0.08, '#ffe45c');
        break;
      case 3:                                                  // 星晶：多切面的青色晶石
        [[-0.84, 0.56, 0.2, 0.34, -0.3], [0.84, 0.52, 0.18, 0.3, 0.3]].forEach(function (b) {
          g.save(); g.translate(b[0], b[1]); g.rotate(b[4]); poly([[0, -b[3]], [b[2], -b[3] * 0.35], [b[2], b[3] * 0.4], [0, b[3]], [-b[2], b[3] * 0.4], [-b[2], -b[3] * 0.35]]); O(0.13); F(LG(-b[2], 0, b[2], 0, '#9af2ff', '#1c9cc2')); g.restore();
        });
        P = [[0, -0.97], [0.58, -0.42], [0.58, 0.38], [0, 0.97], [-0.58, 0.38], [-0.58, -0.42]];
        poly(P); O(0.17); F('#35cfe6');
        if (!m) {
          [[[0, -0.97], [-0.58, -0.42], [0, -0.3], '#dcfcff'], [[0, -0.97], [0.58, -0.42], [0, -0.3], '#7fe9f7'], [[-0.58, -0.42], [0, -0.3], [0, 0.3], [-0.58, 0.38], '#62e2f3'], [[0.58, -0.42], [0, -0.3], [0, 0.3], [0.58, 0.38], '#1fa6cb'],
            [[0, 0.97], [-0.58, 0.38], [0, 0.3], '#2fb9da'], [[0, 0.97], [0.58, 0.38], [0, 0.3], '#0b6f97']].forEach(function (f) { var c = f.pop(); poly(f); g.fillStyle = c; g.fill(); g.lineWidth = 0.03; g.strokeStyle = 'rgba(8,60,80,0.55)'; g.stroke(); });
          poly(P); g.lineWidth = 0.05; g.strokeStyle = OUT; g.stroke();
          star(-0.24, -0.5, 0.2, 'rgba(255,255,255,0.95)');
        }
        break;
      case 4:                                                  // 符文條：金色的 BAR 牌
        rr(-0.8, -0.93, 1.6, 0.16, 0.06); O(0.12); F(LG(0, -0.93, 0, -0.77, '#ffe27a', '#c9861a'));
        rr(-0.8, 0.77, 1.6, 0.16, 0.06); O(0.12); F(LG(0, 0.77, 0, 0.93, '#ffe27a', '#c9861a'));
        rr(-0.97, -0.6, 1.94, 1.2, 0.16); O(0.17); F(LG(0, -0.6, 0, 0.6, '#fff0a0', '#f2ae22', '#a8640e'));
        rr(-0.84, -0.46, 1.68, 0.92, 0.08); if (!m) { g.fillStyle = '#2b1309'; g.fill(); g.lineWidth = 0.04; g.strokeStyle = '#6a3a10'; g.stroke(); }
        g.save(); g.scale(0.01, 0.01); g.font = '900 78px "Arial Black", Impact, "Segoe UI Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (!m) { g.lineWidth = 9; g.strokeStyle = '#120904'; g.lineJoin = 'round'; g.strokeText('BAR', 0, 4); }
        g.fillStyle = m ? '#fff' : LG(0, -32, 0, 34, '#fff6b8', '#ffc12e', '#e07f0c'); g.fillText('BAR', 0, 4); g.restore();
        if (!m) { g.fillStyle = '#5a3208'; [[-0.905, 0], [0.905, 0]].forEach(function (b) { g.beginPath(); g.arc(b[0], b[1], 0.035, 0, TAU); g.fill(); }); }
        break;
      case 5:                                                  // 龍瞳：黃綠色的豎瞳
        g.beginPath(); g.moveTo(-0.98, 0.1); g.quadraticCurveTo(-0.1, -1.12, 0.98, -0.08); g.quadraticCurveTo(0.1, 1.05, -0.98, 0.1); g.closePath();
        if (!m) { g.lineJoin = 'round'; g.lineWidth = 0.36; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 0.2; g.strokeStyle = '#b8431a'; g.stroke(); }
        F(RG(0, 0, 0.05, 0.95, '#fffbb0', '#d6ee22', '#4f8a00'));
        if (!m) {
          g.save(); g.clip(); g.strokeStyle = 'rgba(70,110,0,0.5)'; g.lineWidth = 0.025;
          for (i = 0; i < 22; i++) { var a = i / 22 * TAU; g.beginPath(); g.moveTo(Math.cos(a) * 0.2, Math.sin(a) * 0.3); g.lineTo(Math.cos(a) * 1.0, Math.sin(a) * 1.0); g.stroke(); }
          g.restore();
          g.beginPath(); g.moveTo(0, -0.68); g.bezierCurveTo(0.24, -0.3, 0.24, 0.3, 0, 0.64); g.bezierCurveTo(-0.24, 0.3, -0.24, -0.3, 0, -0.68); g.closePath();
          g.lineWidth = 0.09; g.strokeStyle = '#ff9a1e'; g.stroke(); g.fillStyle = '#0b0705'; g.fill();
          g.beginPath(); g.ellipse(-0.3, -0.26, 0.1, 0.15, -0.5, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.9)'; g.fill();
        }
        break;
      default:                                                 // 烈焰七：紅色的大 7，背後竄著火
        [[-0.5, -0.5, 0.22, 0.5, -0.1], [-0.08, -0.52, 0.24, 0.48, 0.1], [0.36, -0.52, 0.22, 0.45, 0.16], [0.7, -0.4, 0.16, 0.36, 0.14], [-0.62, 0.12, 0.15, 0.4, -0.14], [0.04, 0.42, 0.14, 0.4, -0.12]].forEach(function (b) {
          tongue(b[0], b[1], b[2], b[3], b[4]); O(0.14); F(LG(0, b[1], 0, b[1] - b[3], '#ffe85a', '#ff8a1e'));
        });
        P = [[-0.7, -0.6], [0.76, -0.6], [0.76, -0.24], [0.24, 0.96], [-0.3, 0.96], [0.2, -0.18], [-0.36, -0.18], [-0.4, 0.02], [-0.7, 0.02]];
        poly(P); O(0.18); F(LG(0, -0.6, 0, 0.96, '#ff8636', '#ee2a1c', '#a50d12'));
        if (!m) { g.save(); g.clip(); g.lineWidth = 0.1; g.strokeStyle = '#ffd35a'; g.lineJoin = 'round'; g.stroke(); g.restore(); poly(P); g.lineWidth = 0.045; g.strokeStyle = OUT; g.stroke(); }
    }
  }

  /* 滾輪帶：三欄（三軸）× 八格。顏色（象牙色的舊石面 + 彩繪的圖案）放 RGB、發光遮罩放 A；另外做一張沿著轉動方向抹開的，高速時換上去 */
  var SW = 1024, SH = 2048, tSym, tSymB;
  function stripTex(d, w, h, aniso) {
    var t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
    t.encoding = THREE.sRGBEncoding; t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  }
  function paintStrip() {
    var cv = document.createElement('canvas'), mk = document.createElement('canvas'), g, gm, rn = SG.rng(99), r, k, i, x, y, CW = SW / 3, CHH = SH / NS;
    cv.width = mk.width = SW; cv.height = mk.height = SH; g = cv.getContext('2d'); gm = mk.getContext('2d');
    g.fillStyle = '#e6dbc3'; g.fillRect(0, 0, SW, SH);
    for (i = 0; i < 700; i++) { g.globalAlpha = 0.03 + 0.05 * rn(); g.fillStyle = rn() < 0.55 ? '#b39662' : '#fff8e6'; g.beginPath(); g.arc(rn() * SW, rn() * SH, 8 + rn() * 60, 0, TAU); g.fill(); }
    g.fillStyle = '#4a3a22';
    for (i = 0; i < 2400; i++) { g.globalAlpha = 0.08 + 0.14 * rn(); g.beginPath(); g.arc(rn() * SW, rn() * SH, 0.5 + rn() * 1.4, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    gm.fillStyle = '#000'; gm.fillRect(0, 0, SW, SH);
    for (r = 0; r < 3; r++) {
      var x0 = r * CW, eg = g.createLinearGradient(x0, 0, x0 + CW, 0);
      eg.addColorStop(0, 'rgba(84,62,34,0.5)'); eg.addColorStop(0.09, 'rgba(84,62,34,0)'); eg.addColorStop(0.91, 'rgba(84,62,34,0)'); eg.addColorStop(1, 'rgba(84,62,34,0.5)');
      g.fillStyle = eg; g.fillRect(x0, 0, CW, SH);
      for (k = 0; k < NS; k++) {
        var y0 = (NS - 1 - k) * CHH, id = STRIP[r][k], s = CHH * 0.44;
        g.fillStyle = 'rgba(70,52,30,0.3)'; g.fillRect(x0 + CW * 0.07, y0 - 1.5, CW * 0.86, 3);                 // 兩格之間一道淺淺的刻痕
        g.save(); g.translate(x0 + CW / 2, y0 + CHH / 2); g.scale(s * 0.897, s); symPaint(g, id, false); g.restore();
        gm.save(); gm.translate(x0 + CW / 2, y0 + CHH / 2); gm.scale(s * 0.897, s); symPaint(gm, id, true); gm.restore();
      }
    }
    for (i = 0; i < 1300; i++) {                               // 彩繪剝落的小點（露出底下的石頭）
      g.globalAlpha = 0.35 + 0.4 * rn(); g.fillStyle = rn() < 0.7 ? '#e2d6bc' : '#b9a67e'; x = rn() * SW; y = rn() * SH;
      g.beginPath(); g.ellipse(x, y, 0.8 + rn() * 2.6, 0.6 + rn() * 1.8, rn() * PI, 0, TAU); g.fill();
    }
    g.strokeStyle = '#3a2a18'; g.lineCap = 'round';
    for (i = 0; i < 16; i++) {                                 // 髮絲般的細裂紋
      g.globalAlpha = 0.25 + 0.25 * rn(); g.lineWidth = 0.8 + rn() * 0.9; x = rn() * SW; y = rn() * SH; g.beginPath(); g.moveTo(x, y);
      for (k = 0; k < 7; k++) { x += (rn() - 0.5) * 60; y += 18 + rn() * 40; g.lineTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
    var a = g.getImageData(0, 0, SW, SH).data, b = gm.getImageData(0, 0, SW, SH).data, out = new Uint8Array(SW * SH * 4), o, q;
    for (y = 0; y < SH; y++) for (x = 0, o = (SH - 1 - y) * SW * 4, q = y * SW * 4; x < SW; x++, o += 4, q += 4) { out[o] = a[q]; out[o + 1] = a[q + 1]; out[o + 2] = a[q + 2]; out[o + 3] = b[q]; }
    tSym = stripTex(out, SW, SH, 4);
    // 抹開的版本：縮成一半，沿著帶子的方向（頭尾相接）做兩次方框模糊
    var bw = SW >> 1, bh = SH >> 1, sc = document.createElement('canvas'), gs, L = 30, c, src = new Float32Array(bh), tmp = new Float32Array(bh), dst, pass, sum;
    sc.width = bw; sc.height = bh; gs = sc.getContext('2d');
    gs.drawImage(cv, 0, 0, bw, bh); a = gs.getImageData(0, 0, bw, bh).data; gs.drawImage(mk, 0, 0, bw, bh); b = gs.getImageData(0, 0, bw, bh).data;
    out = new Uint8Array(bw * bh * 4);
    for (x = 0; x < bw; x++) for (c = 0; c < 4; c++) {
      dst = c < 3 ? a : b;
      for (y = 0; y < bh; y++) src[y] = dst[(y * bw + x) * 4 + (c < 3 ? c : 0)];
      for (pass = 0; pass < 2; pass++) {
        for (sum = 0, y = -L; y <= L; y++) sum += src[(y + bh) % bh];
        for (y = 0; y < bh; y++) { tmp[y] = sum / (2 * L + 1); sum += src[(y + L + 1) % bh] - src[(y - L + bh) % bh]; }
        src.set(tmp);
      }
      for (y = 0; y < bh; y++) out[((bh - 1 - y) * bw + x) * 4 + c] = src[y];
    }
    tSymB = stripTex(out, bw, bh, 2);
  }

  /* 刻字的貼圖：賠率表（每一場重畫）、楣石與窗間石上的導焰槽、符文。RGB = 顏料／刻痕的顏色，A = 有畫的地方。
   * 版面以 2048×1024 為單位（跟幾何上的貼圖座標一致），實際的畫布縮成 PS 倍 */
  var PS = 0.75, pcv, pg, tPanel, GRV = '#150c06';
  function paintPanel(pay) {
    var g = pg, i, r;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pcv.width, pcv.height); g.setTransform(PS, 0, 0, PS, 0, 0);
    function row(x0, y0, w, h, id) {
      var s = h * 0.4, j, tx = pay && pay[id] !== undefined ? String(pay[id]) : '';
      for (j = 0; j < 3; j++) { g.save(); g.translate(x0 + h * 0.56 + j * h * 0.92, y0 + h / 2); g.scale(s, s); symPaint(g, id, false); g.restore(); }
      g.font = 'bold ' + Math.round(h * 0.62) + 'px Georgia, "Times New Roman", serif'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = h * 0.1; g.strokeStyle = '#120b06'; g.strokeText(tx, x0 + w - 22, y0 + h / 2 + 3); g.fillStyle = '#f6d98a'; g.fillText(tx, x0 + w - 22, y0 + h / 2 + 3);
      g.fillStyle = 'rgba(214,170,90,0.55)'; g.fillRect(x0 + 14, y0 + h - 3, w - 28, 3);
    }
    for (r = 0; r < 4; r++) row(0, r * 117.5, 800, 117.5, 6 - r);
    for (r = 0; r < 3; r++) row(0, 480 + r * 156.67, 800, 156.67, 2 - r);
    g.strokeStyle = GRV; g.fillStyle = GRV; g.lineCap = 'round'; g.lineJoin = 'round';
    function X(wx) { return 800 + (wx + 2.56) / 5.12 * 1248; }
    function ln(w, p) { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (var k = 2; k < p.length; k += 2) g.lineTo(p[k], p[k + 1]); g.stroke(); }
    // 楣石：一道橫的導焰槽，從簷部的兩道直槽接下來（x = ±1.28），往下通到兩根窗間石（x = ±0.87）
    ln(10, [X(-2.36), 56, X(2.36), 56]);
    [-1.28, 1.28].forEach(function (wx) { ln(10, [X(wx), 0, X(wx), 56]); });
    [-0.87, 0.87].forEach(function (wx) { ln(10, [X(wx), 56, X(wx), 110]); });
    for (i = -7; i <= 7; i++) { var tx = X(i * 0.31 + 0.1); ln(5, i % 2 ? [tx, 56, tx + 9, 34] : [tx, 56, tx - 9, 80]); }
    [-2.36, 2.36].forEach(function (wx) { var cx = X(wx); g.beginPath(); g.moveTo(cx, 36); g.lineTo(cx + 18, 56); g.lineTo(cx, 76); g.lineTo(cx - 18, 56); g.closePath(); g.fill(); });
    // 窗間石：直槽通到中獎線高度的銅釘（菱形的釘座），再往下是一截細槽
    ln(10, [848, 120, 848, 372]); ln(7, [848, 372, 880, 408, 848, 444, 816, 408, 848, 372]); ln(5, [848, 444, 848, 690]);
    for (i = 0; i < 5; i++) ln(4, [848, 162 + i * 46, i % 2 ? 870 : 826, 148 + i * 46]);
    for (i = 0; i < 4; i++) ln(3, [848, 500 + i * 50, i % 2 ? 866 : 830, 512 + i * 50]);
    // 簷部的直槽
    ln(10, [948, 120, 948, 432]);
    for (i = 0; i < 4; i++) ln(5, [926, 170 + i * 66, 948, 192 + i * 66, 970, 170 + i * 66]);
    // 符文（浮石上的）
    var SG6 = [[[0.5, 0.12, 0.5, 0.88], [0.5, 0.3, 0.78, 0.12], [0.5, 0.56, 0.78, 0.38]], [[0.3, 0.88, 0.3, 0.12, 0.72, 0.4, 0.3, 0.62]], [[0.25, 0.2, 0.75, 0.86], [0.75, 0.2, 0.25, 0.86], [0.5, 0.06, 0.5, 0.3]],
      [[0.5, 0.1, 0.2, 0.48, 0.5, 0.9, 0.8, 0.48, 0.5, 0.1], [0.5, 0.32, 0.5, 0.68]], [[0.28, 0.88, 0.28, 0.12, 0.72, 0.5, 0.72, 0.12], [0.72, 0.5, 0.72, 0.88]], [[0.5, 0.1, 0.5, 0.9], [0.22, 0.34, 0.5, 0.62, 0.78, 0.34]]];
    SG6.forEach(function (gl, j) { gl.forEach(function (p) { ln(11, p.map(function (v, k) { return k % 2 ? 120 + v * 128 : 1100 + j * 128 + v * 128; })); }); });
    tPanel.needsUpdate = true;
  }
  /* 顯示石上的倍率：小畫布，中獎時才畫 */
  var dcv, dg, tDisp, dispMesh;
  function paintDisplay(text) {
    dg.clearRect(0, 0, 256, 72);
    if (text) {
      dg.font = 'bold 60px Georgia, "Times New Roman", serif'; dg.textAlign = 'center'; dg.textBaseline = 'middle';
      var w = dg.measureText(text).width, k = Math.min(1, 236 / w);
      dg.save(); dg.translate(128, 39); dg.scale(k, 1); dg.fillStyle = '#fff'; dg.fillText(text, 0, 0); dg.restore();
    }
    tDisp.needsUpdate = true;
  }

  /* ==================================================================== 材質：怪物材質（cmat）再往上加
   * 每一塊的狀態放在兩個陣列裡（用骨頭編號去查）：uPE = (魔力的脈紋, 燒成餘燼的進度, 灼熱, 中獎色)、uPF = (石縫的光, 刻字顯現的程度)
   * uGl = 各個發光頻道的顏色（rgb）與導焰槽充到哪裡（w）；uRS = 各軸 (模糊, 圖案的光, 中獎那一格的 v, 旁邊的格子壓暗)、uRC = 各軸的中獎色
   * uVL0 / uVL1 = 只照機台的兩盞假燈（在機台座標裡算）：滾輪前面的一排燈（x 方向是一條線）、爐口的火 */
  var V2H = `
attribute vec4 aU;
attribute vec4 aG;
attribute vec4 aC;
attribute vec2 aW;
uniform vec4 uPE[NPC];
uniform vec4 uPF[NPC];
uniform vec4 uGl[NGC];
varying vec4 vPE;
varying vec4 vPF;
varying vec4 vU;
varying vec4 vGl;
varying vec4 vG2;
varying vec4 vC;
varying vec3 vLp;
varying vec3 vLN;
`;
  var V2B = `
{
  int pc = int(skinIndex.x + 0.5);
  vPE = uPE[pc]; vPF = vec4(uPF[pc].xy, aW); vU = aU; vC = aC;
  vGl = uGl[int(aG.x + 0.5)]; vG2 = vec4(aG.y, aG.z, aG.w, aG.x);
  vLN = objectNormal;
}
`;
  var F2H = `
varying vec4 vPE;
varying vec4 vPF;
varying vec4 vU;
varying vec4 vGl;
varying vec4 vG2;
varying vec4 vC;
varying vec3 vLp;
varying vec3 vLN;
uniform sampler2D tSym;
uniform sampler2D tSymB;
uniform sampler2D tPanel;
uniform vec4 uRS[3];
uniform vec3 uRC[3];
uniform vec3 uSeamC;
uniform vec3 uArcC;
uniform vec3 uHotC;
uniform vec3 uWinC;
uniform vec4 uVL0;
uniform vec3 uVC0;
uniform vec4 uVL1;
uniform vec3 uVC1;
vec3 sE = vec3(0.0);
float sInk = 0.0, sCrk = 0.0, sCg = 0.0, sSeam = 0.0, sSeamA = 0.0;
`;
  var F2C = `
{
  vec3 P = vRest;
  float lm = texture2D(uNoiseT, P.xy * 0.083 + P.zx * 0.071 + 0.37).r;        // 很低頻：哪幾段石縫／裂痕會漏光
  float isReel = step(0.5, vU.w) * step(vU.w, 3.5) * step(0.5, vU.z);
#ifdef PC_BAKED
  sCrk = sCg = pcMask;              // 花紋已經畫進貼圖（js/propcap.js），透明度 = 裂痕
#else
  vec3 aN = abs(normalize(vRestN));
  vec4 nz = texture2D(uNoiseT, P.xy * 0.37 + P.z * 0.23);
  // 舊：大片的髒污、細的顆粒（滾輪的面另外畫，不吃這個）
  diffuseColor.rgb *= (0.62 + 0.62 * nz.r) * (0.86 + 0.28 * nz.b);
  // 砌石：一層層的方石／磚，灰縫凹下去
  float ms = max(vPF.z, vPF.w);
  if (ms > 0.02) {
    vec2 q = aN.y > 0.7 ? P.xz : (aN.x > aN.z ? P.zy : P.xy);
    q += (nz.rg - 0.5) * 0.035;
    vec2 sz = vPF.w > vPF.z ? vec2(0.25, 0.085) : vec2(0.56, 0.28);
    float row = floor(q.y / sz.y);
    vec2 g = vec2(q.x / sz.x + 0.5 * mod(row, 2.0), q.y / sz.y);
    vec2 d = (0.5 - abs(fract(g) - 0.5)) * sz;
    float mw = vPF.w > vPF.z ? 0.012 : 0.017;
    float aa = max(fwidth(q.x), fwidth(q.y));
    float mo = (1.0 - smoothstep(mw * 0.45, mw + aa, min(d.x, d.y))) * ms * clamp(mw * 2.2 / (aa + 0.0005), 0.0, 1.0);
    float hs = fract(sin(dot(floor(g), vec2(12.9898, 78.233))) * 43758.5453);
    diffuseColor.rgb *= 1.0 + (hs - 0.5) * 0.62 * ms;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.16) * (0.7 + 0.6 * nz.g) * gTone, mo * 0.85);
    gH -= mo * 0.014;
  }
  // 木紋
  if (vU.w > 3.5) {
    float gr = texture2D(uNoiseT, vec2(vU.x * 0.045, vU.y * 0.9)).r * 0.7 + texture2D(uNoiseT, vec2(vU.x * 0.13 + 0.3, vU.y * 2.7)).g * 0.3;
    diffuseColor.rgb *= 0.55 + 0.9 * gr;
    gH += (gr - 0.5) * 0.012;
  }
  // 裂痕：頂點上存的是到斷面的有號距離，過零的地方就是裂縫
  float jg = (nz.g - 0.5) * 0.09 + (texture2D(uNoiseT, P.zy * 1.9 + P.x * 1.3).r - 0.5) * 0.03;
  float f1 = fwidth(vC.x), f2 = fwidth(vC.z), d1c = abs(vC.x + jg), d2c = abs(vC.z - jg);
  float c1 = (1.0 - smoothstep(0.003, 0.009 + f1, d1c)) * vC.y;
  float c2 = (1.0 - smoothstep(0.002, 0.007 + f2, d2c)) * vC.w;
  sCrk = max(c1, c2) * (1.0 - 0.55 * isReel);
  diffuseColor.rgb *= 1.0 - 0.86 * sCrk;
  gH -= sCrk * 0.03;
  sCg = max((1.0 - smoothstep(0.0, 0.004 + f1, d1c)) * vC.y, (1.0 - smoothstep(0.0, 0.003 + f2, d2c)) * vC.w) * (1.0 - isReel);
#endif
#ifndef PC_BAKING
  // 漏光：裂痕只有中間細細的一條、而且只有幾段；石縫也是
  float gk = smoothstep(0.5, 0.64, lm);
  sSeamA = smoothstep(0.5, 0.97, vG2.y); sSeamA *= sSeamA;
  float fl = clamp(vPF.x - 1.0, 0.0, 1.0);
  sSeam = sSeamA * mix(0.05 + 0.95 * smoothstep(0.47, 0.6, lm), 1.0, fl);
  sCg *= mix(gk, 1.0, fl);
  if (vU.z > 0.003) {
    if (vU.w < 0.5) {
      // 刻字：賠率表（彩繪）、導焰槽與符文（刻痕）
      vec4 tp = texture2D(tPanel, vU.xy);
      float a = tp.a * vU.z * vPF.y;
      float pf = vG2.x < -0.5 ? 1.0 : smoothstep(vG2.x - 0.05, vG2.x + 0.01, vGl.w);
      float gm = vG2.w > 7.5 ? a : a * smoothstep(0.03, 0.22, max(tp.r, max(tp.g, tp.b)));
      diffuseColor.rgb = mix(diffuseColor.rgb, tp.rgb * (0.7 + 0.3 * gTone), a);
      // 賠率表：彩繪自己的顏色亮起來（圖案才不會被洗成一片白）；刻痕（導焰槽、符文）才用頻道的顏色
      sE += (vG2.w > 7.5 ? vGl.rgb : tp.rgb * max(vGl.r, max(vGl.g, vGl.b))) * gm * pf;
      sInk = a;
      if (vG2.w > 7.5) gH -= a * 0.008;
    } else if (vU.w < 3.5) {
      // 滾輪：整條帶子（舊石面 + 彩繪的圖案）；轉得快就換成抹開的版本
      vec4 rs = vU.w < 1.5 ? uRS[0] : (vU.w < 2.5 ? uRS[1] : uRS[2]);
      vec3 rc = vU.w < 1.5 ? uRC[0] : (vU.w < 2.5 ? uRC[1] : uRC[2]);
      vec4 sy = texture2D(tSym, vU.xy);
      if (rs.x > 0.01) sy = mix(sy, texture2D(tSymB, vU.xy), rs.x);
      float dv = abs(fract(vU.y - rs.z + 0.5) - 0.5) * 8.0;
      float cell = 1.0 - smoothstep(0.4, 0.52, dv);
      vec3 base = sy.rgb * (0.8 + 0.2 * gTone) * (1.0 - rs.w * (1.0 - cell) * 0.6);
      diffuseColor.rgb = mix(diffuseColor.rgb, base, vU.z);
      sE += (sy.rgb * sy.a * 0.34 + rc * (1.0 - sy.a) * 0.12) * (rs.y * cell * vU.z);
    }
  }
#endif
}
`;
  var F2P = `
roughnessFactor = mix(mix(roughnessFactor, 0.5, sInk * 0.6), 1.0, sCrk);
`;
  var F2E = `
{
  float tw = 0.78 + 0.22 * sin(uTime * 2.3 + vRest.y * 1.7 + vRest.x * 0.9) + 0.16 * sin(uTime * 7.1 + vRest.x * 5.0 + vRest.z * 3.0);
  vec3 e = sE + vGl.rgb * vG2.z;
  e += uSeamC * ((sSeam + sCg * 1.6) * vPF.x * tw);
  if (vPE.x > 0.003) {
    // 被魔力托起來：石頭裡的脈紋、輪廓上一圈光
    float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
    float vn = texture2D(uNoiseT, vRest.xy * 0.45 + vRest.z * 0.31 + uTime * 0.03).r;
    float v2 = texture2D(uNoiseT, vRest.zy * 0.21 - vRest.x * 0.17 - uTime * 0.02).g;
    vn = (1.0 - smoothstep(0.0, 0.016, abs(vn - 0.5))) * smoothstep(0.5, 0.66, v2);     // 細細的幾條脈紋，不是整面
    e += uArcC * vPE.x * (vn * 1.0 + fr * 0.4 + sCg * 2.2 + sCrk * 0.6 + 0.004);
  }
  e += uHotC * vPE.z * (vG2.z * 1.4 + sCg * 1.8 + sSeamA * (0.012 + 0.42 * smoothstep(0.56, 0.74, texture2D(uNoiseT, vRest.xy * 1.9 + vRest.z * 1.4).r)) + 0.008);
  e += uWinC * vPE.w * (sSeamA * 1.0 + sCg * 1.2 + 0.03);
  totalEmissiveRadiance += e;
}
`;
  var F2L = `
{
  vec3 Nl = inverseTransformDirection(normal, viewMatrix);      // 機台沒有轉向：世界方向 = 機台方向（用凹凸之後的法線，石面的紋理才照得出來）
  vec3 L0 = vec3(clamp(vLp.x, -uVL0.x, uVL0.x), uVL0.y, uVL0.z) - vLp;
  float d0 = dot(L0, L0);
  vec3 L1 = uVL1.xyz - vLp;
  float d1 = dot(L1, L1);
  vec3 irr = uVC0 * (max(dot(Nl, L0) * inversesqrt(d0), 0.0) / (1.0 + d0 * uVL0.w)) + uVC1 * ((max(dot(Nl, L1) * inversesqrt(d1), 0.0) * 0.8 + 0.2) / (1.0 + d1 * uVL1.w));
  reflectedLight.directDiffuse += irr * diffuseColor.rgb * (1.0 - metalnessFactor);
}
`;
  var U = null, PE, PF, GLv, RSv, RCv;
  function patch(src, a, b, name) { if (src.indexOf(a) < 0) console.warn('slots: shader anchor not found: ' + name); return src.replace(a, b); }
  function makeMat() {
    var m = SG.cmat.make({ detA: 'rock', detB: 'bark', scaleA: 0.62, scaleB: 1.1, bumpA: 0.03, bumpB: 0.012, rim: [0.04, 0.055, 0.1, 3.0], charLight: false }), base = m.onBeforeCompile;
    PE = new Float32Array(NP * 4); PF = new Float32Array(NP * 4); GLv = new Float32Array(NG * 4); RSv = new Float32Array(12); RCv = new Float32Array(9);
    U = { uPE: { value: PE }, uPF: { value: PF }, uGl: { value: GLv }, uRS: { value: RSv }, uRC: { value: RCv }, tSym: { value: tSym }, tSymB: { value: tSymB }, tPanel: { value: tPanel },
      uSeamC: { value: new THREE.Vector3(0.24, 0.5, 1.8) }, uArcC: { value: new THREE.Vector3(0.55, 0.5, 2.4) }, uHotC: { value: new THREE.Vector3(2.6, 1.0, 0.22) }, uWinC: { value: new THREE.Vector3(1, 1, 1) },
      uVL0: { value: new THREE.Vector4(2.0, 3.7, 2.6, 0.14) }, uVC0: { value: new THREE.Vector3() }, uVL1: { value: new THREE.Vector4(0, 5.15, 1.62, 0.45) }, uVC1: { value: new THREE.Vector3() } };
    m.userData.u.uDiss.value.set(1.7, 0.5, 0.08, 0);
    m.customProgramCacheKey = function () { return 'slots-rock'; };
    m.onBeforeCompile = function (sh) {
      base(sh);
      for (var k in U) sh.uniforms[k] = U[k];
      var v = sh.vertexShader, f = sh.fragmentShader;
      v = patch(v, '#include <common>', '#include <common>\n' + V2H.replace(/NPC/g, NP).replace(/NGC/g, NG), 'v-common');
      v = patch(v, '#include <begin_vertex>', '#include <begin_vertex>\n' + V2B, 'v-begin');
      v = patch(v, '#include <skinning_vertex>', '#include <skinning_vertex>\nvLp = transformed;', 'v-skin');
      f = patch(f, '#include <common>', '#include <common>\n' + F2H, 'f-common');
      f = f.split('uDiss.a').join('vPE.y');
      f = patch(f, 'float roughnessFactor = mix(', F2C + '\nfloat roughnessFactor = mix(', 'f-color');
      f = patch(f, 'float metalnessFactor = vM.y * (1.0 - uStone);', 'float metalnessFactor = vM.y * (1.0 - uStone);\n' + F2P, 'f-pbr');
      f = patch(f, 'totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);', 'totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);\n' + F2E, 'f-emis');
      f = patch(f, 'reflectedLight.indirectDiffuse *= gAO;', F2L + '\nreflectedLight.indirectDiffuse *= gAO;', 'f-light');
      sh.vertexShader = v; sh.fragmentShader = f;
    };
    return m;
  }
  /* 陰影用的深度材質：每一塊燒掉的進度也要跟著 */
  function makeDepth(m) {
    var d = SG.cmat.depth(m), base = d.onBeforeCompile;
    d.customProgramCacheKey = function () { return 'slots-depth'; };
    d.onBeforeCompile = function (sh) {
      base(sh);
      sh.uniforms.uPE = U.uPE;
      sh.vertexShader = patch(patch(sh.vertexShader, '#include <common>', '#include <common>\nuniform vec4 uPE[' + NP + '];\nvarying float vDs;\n', 'd-common'), '#include <begin_vertex>', '#include <begin_vertex>\nvDs = uPE[int(skinIndex.x + 0.5)].y;\n', 'd-begin');
      sh.fragmentShader = patch(sh.fragmentShader, '#include <common>', '#include <common>\nvarying float vDs;\n', 'df-common').split('uDiss.a').join('vDs');
    };
    return d;
  }

  /* ==================================================================== 建立（啟動時一次） */
  var group = null, mesh, mat, dmat, skel, rmat, rubM = [], rocks = [], warm = 0, RN = [170, 130];
  var Q0 = new THREE.Quaternion(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), VA = new THREE.Vector3(), VB = new THREE.Vector3(), VC = new THREE.Vector3(), SC = new THREE.Vector3(),
    AXX = new THREE.Vector3(1, 0, 0), AXY = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0), M4 = new THREE.Matrix4(), COL = new THREE.Color();
  var HEATK = { bowl: 1, corb: 0.6, en1: 0.4, en3: 0.4, li1: 0.35, li2: 0.35, mu0: 0.45, mu1: 0.45, sl2: 0.6, sr2: 0.6, bmF: 0.15 };
  var WINK = { mu0: 1, mu1: 1, li1: 1, li2: 1, si1: 0.8, si2: 0.8, pt0: 1, pt1: 1, lp1: 0.6, lp2a: 0.6, lp2b: 0.6, lp3: 0.6, rp1: 0.6, rp2: 0.6, rp3: 0.6, lp0: 0.5, rp0: 0.5 };
  W.init = function () {
    if (group) return;
    var t0 = performance.now(), geo, bn = [], inv = [], k, i;
    build(); geo = SG.SDF.slim(finish(), 'slots', 'body'); W.tris = geo.index.count / 3; W.verts = geo.attributes.position.count;
    paintStrip();
    pcv = document.createElement('canvas'); pcv.width = Math.round(2048 * PS); pcv.height = Math.round(1024 * PS); pg = pcv.getContext('2d');
    tPanel = new THREE.CanvasTexture(pcv); tPanel.encoding = THREE.sRGBEncoding; tPanel.minFilter = THREE.LinearMipmapLinearFilter; tPanel.anisotropy = 4;
    paintPanel(['×2', '×3', '×5', '×8', '×12', '×20', '×50']);
    dcv = document.createElement('canvas'); dcv.width = 256; dcv.height = 72; dg = dcv.getContext('2d');
    tDisp = new THREE.CanvasTexture(dcv); tDisp.encoding = THREE.sRGBEncoding;
    group = new THREE.Group();
    mat = makeMat(); dmat = makeDepth(mat);
    pieces.forEach(function (p) {
      var b = new THREE.Bone();
      b.position.set(p.c[0], p.c[1], p.c[2]); b.matrixAutoUpdate = false; b.updateMatrix(); group.add(b); bn.push(b); inv.push(new THREE.Matrix4().makeTranslation(-p.c[0], -p.c[1], -p.c[2]));
      p.bone = b; p.cv = new THREE.Vector3(p.c[0], p.c[1], p.c[2]); p.pos = p.cv.clone(); p.q = new THREE.Quaternion(); p.sc = 1; p.st = 4;
      p.qr = new THREE.Quaternion(); p.p2 = new THREE.Vector3(); p.ax = new THREE.Vector3(1, 0, 0); p.a0 = new THREE.Vector3(); p.b1 = new THREE.Vector3(); p.c1 = new THREE.Vector3(); p.d = new THREE.Vector3();
      p.sax = new THREE.Vector3(0, 1, 0); p.insV = new THREE.Vector3(p.ins[0], p.ins[1], p.ins[2]); p.jv = new THREE.Vector3(); p.jt = 9; p.vel = new THREE.Vector3(); p.av = new THREE.Vector3();
      p.heatK = HEATK[p.name] || 0; p.winK = WINK[p.name] || 0; p.gl = h1(p.i * 3.3 + 1) < 0.38 ? 0.1 : 0.5 + 0.5 * h1(p.i * 7.7 + 2); p.fl = 0; p.arc = 0; p.metal = /^(bowl|cramp|pt)/.test(p.name); p.wood = /^(si|bm)/.test(p.name);
      p.big = true;
    });
    skel = new THREE.Skeleton(bn, inv);
    mesh = new THREE.SkinnedMesh(geo, mat); mesh.bind(skel, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.customDepthMaterial = dmat;
    group.add(mesh);
    // 機台前面的兩盞假燈（F2L）改在頂點上算
    SG.pcap.use('slots', mesh, { fine: true, names: pieces.map(function (p) { return p.name; }), vhead: 'uniform vec4 uVL0, uVL1; uniform vec3 uVC0, uVC1;', vert: `
{ vec3 Nl = normalize(objectNormal), L0 = vec3(clamp(vLp.x, -uVL0.x, uVL0.x), uVL0.y, uVL0.z) - vLp, L1 = uVL1.xyz - vLp; float d0 = dot(L0, L0), d1 = dot(L1, L1);
  vLamp += uVC0 * (max(dot(Nl, L0) * inversesqrt(d0), 0.0) / (1.0 + d0 * uVL0.w)) + uVC1 * ((max(dot(Nl, L1) * inversesqrt(d1), 0.0) * 0.8 + 0.2) / (1.0 + d1 * uVL1.w)); }` });
    rmat = SG.cmat.make({ detA: 'rock', scaleA: 1.2, bumpA: 0.03, rim: [0.04, 0.055, 0.1, 3.0], charLight: false });   // 城牆的石塊：跟環境一起打光，不吃角色光
    var PAL = ['granite', 'sand', 'lime', 'basalt', 'brick', 'slate', 'wall', 'granite', 'lime'], rr = SG.rng(4411);
    for (k = 0; k < 2; k++) {
      var im = new THREE.InstancedMesh(rubbleGeo(k), rmat, RN[k]);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
      for (i = 0; i < RN[k]; i++) {
        var mm = MT[PAL[Math.floor(rr() * PAL.length)]], tv = 0.75 + 0.5 * rr(), s = 0.16 + 0.34 * Math.pow(rr(), 1.8), sx = s * (0.8 + 0.5 * rr()), sy = s * (0.7 + 0.5 * rr()), sz = s * (0.8 + 0.5 * rr());
        im.setColorAt(i, COL.setRGB(mm.a[0] * tv, mm.a[1] * tv, mm.a[2] * tv));
        rocks.push({ k: k, i: i, s: [sx, sy, sz], hb: k ? [sx * 0.95, sy * 0.36, sz * 0.82] : [sx * 0.8, sy * 0.8, sz * 0.8], cyl: null, size: 2 * s * (k ? 0.6 : 0.8), big: false, pos: new THREE.Vector3(), q: new THREE.Quaternion(), sc: 0, st: 0,
          qr: new THREE.Quaternion(), p2: new THREE.Vector3(), ax: new THREE.Vector3(1, 0, 0), b1: new THREE.Vector3(), d: new THREE.Vector3(), mode: 0, ph: rr() * TAU });
        im.setMatrixAt(i, M4.makeScale(0, 0, 0));
      }
      im.instanceColor.needsUpdate = true;
      rubM.push(im); group.add(im); SG.pcap.use('rubble/' + k, im);
    }
    dispMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.5), new THREE.MeshBasicMaterial({ map: tDisp, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    dispMesh.position.set(0, 4.12, 1.14); dispMesh.renderOrder = 5; dispMesh.frustumCulled = false;
    group.add(dispMesh);
    paintDisplay('×50');
    W.total = pieces.length; W.rocks = pieces.length + rocks.length;
    for (i = 0; i < pieces.length; i++) { PF[i * 4] = 0.6; PF[i * 4 + 1] = 1; }
    group.position.set(0, -40, -6.5);
    SG.gfx.scene.add(group);
    warm = 3;                                                  // 先擺在地底下畫幾幀：著色器跟其他東西一起編譯、貼圖也先上傳
    W.buildMs = Math.round(performance.now() - t0);
  };

  /* ==================================================================== 劇本與執行 */
  var S = { t: 0, pt: 0, T: 1, cx: 0, cz: -6.5, rn: Math.random, avoid: null, swirl: 1, order: [], breach: [], foc: new THREE.Vector3(), focT: new THREE.Vector3(), focOn: 0,
    fireReq: 0, fireIn: 0, charge: 0, lamp: 0, power: 0, seam: 0, heat: 0, beat: 0, win: -1, winT: 0, winC: [1, 1, 1], jack: 0, jackT: 0, sndT: 0, hitT: 0, dustT: 0, emb: 0, dirty: false, tremble: 0, press: 0 };
  var reels = [0, 1, 2].map(function (i) { return { i: i, th: 0, pth: 0, mode: 0, t: 0, cell: 0, stopped: true, wait: false, blur: 0 }; });
  var snd = { spin: null, vent: null }, PN = {};
  var SPK = [3.2, 1.7, 0.45], HOTC = [3.4, 3.0, 2.0], ARC = [0.7, 0.75, 2.6], FIRE = [2.6, 1.0, 0.22], BK = 0.16, WN = 30, ZN = 10, CG = 0.12, CP = 1.6;
  var HOV = [[-4.1, 2.9, 0.6], [-3.75, 1.5, 0.4], [-3.95, 4.6, -0.2], [4.15, 2.6, 0.3], [3.7, 1.3, 0.5], [4.05, 4.0, 0], [-3.7, 3.3, -0.8], [3.75, 3.0, -0.9]];

  /* 石頭（機台的一塊或碎石）擺成姿態 q 時，中心離它的最低點多高：把形狀投影到 y 軸 */
  function support(r, q) {
    var x = q.x, y = q.y, z = q.z, w = q.w, a = 2 * (x * y + w * z), b = 1 - 2 * (x * x + z * z), c = 2 * (y * z - w * x), h = r.hb, cy = r.cyl, k;
    if (cy) { k = cy.ax === 0 ? a : cy.ax === 1 ? b : c; return Math.abs(k) * cy.hl + Math.sqrt(Math.max(0, 1 - k * k)) * cy.R; }
    return Math.abs(a) * h[0] + Math.abs(b) * h[1] + Math.abs(c) * h[2];
  }
  /* 躺在地上的姿態：面積越大的面越容易朝下，再隨便轉個方向 */
  function restQuat(r, rn, out) {
    var h = r.hb, c = r.cyl, ax, sg = rn() < 0.5 ? 1 : -1, w0, w1, w2, t;
    if (r.upr) { out.setFromAxisAngle(AXY, rn() * TAU); return; }
    if (c) ax = r.sb !== undefined || rn() < (c.hl < c.R * 0.9 ? 0.6 : 0.1) ? c.ax : (c.ax + 1) % 3;
    else if (r.sb !== undefined) ax = r.sb;
    else { w0 = Math.pow(h[1] * h[2], 2.5); w1 = Math.pow(h[0] * h[2], 2.5); w2 = Math.pow(h[0] * h[1], 2.5); t = rn() * (w0 + w1 + w2); ax = t < w0 ? 0 : t < w0 + w1 ? 1 : 2; }
    VA.set(ax === 0 ? sg : 0, ax === 1 ? sg : 0, ax === 2 ? sg : 0);
    out.setFromUnitVectors(VA, DOWN);
    QA.setFromAxisAngle(AXY, rn() * TAU); out.premultiply(QA);
    if (c && ax !== c.ax) { VA.set(c.ax === 0 ? 1 : 0, c.ax === 1 ? 1 : 0, c.ax === 2 ? 1 : 0); QA.setFromAxisAngle(VA, rn() * TAU); out.multiply(QA); }
  }
  /* 躺著時在地面上佔的長方形（排位置用） */
  function footprint(r, q, x, z) {
    var X = q.x, Y = q.y, Z = q.z, Q = q.w, C = [[1 - 2 * (Y * Y + Z * Z), 2 * (X * Y + Q * Z), 2 * (X * Z - Q * Y)], [2 * (X * Y - Q * Z), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z + Q * X)], [2 * (X * Z + Q * Y), 2 * (Y * Z - Q * X), 1 - 2 * (X * X + Y * Y)]],
      h = r.hb, a0 = Math.abs(C[0][1]), a1 = Math.abs(C[1][1]), a2 = Math.abs(C[2][1]), v = a0 > a1 ? (a0 > a2 ? 0 : 2) : (a1 > a2 ? 1 : 2), j = (v + 1) % 3, k = (v + 2) % 3, l = Math.sqrt(C[j][0] * C[j][0] + C[j][2] * C[j][2]) || 1;
    return { x: x, z: z, ux: C[j][0] / l, uz: C[j][2] / l, a: h[j], b: h[k] };
  }
  function obbOv(A, B, pad) {
    var dx = B.x - A.x, dz = B.z - A.z, m = 1e9, k, ax, az, o;
    for (k = 0; k < 4; k++) {
      if (k === 0) { ax = A.ux; az = A.uz; } else if (k === 1) { ax = -A.uz; az = A.ux; } else if (k === 2) { ax = B.ux; az = B.uz; } else { ax = -B.uz; az = B.ux; }
      o = A.a * Math.abs(ax * A.ux + az * A.uz) + A.b * Math.abs(az * A.ux - ax * A.uz) + B.a * Math.abs(ax * B.ux + az * B.uz) + B.b * Math.abs(az * B.ux - ax * B.uz) + pad - Math.abs(dx * ax + dz * az);
      if (o <= 0) return 0;
      if (o < m) m = o;
    }
    return m;
  }
  function inObb(o, x, z, m) { var dx = x - o.x, dz = z - o.z; return Math.abs(dx * o.ux + dz * o.uz) < o.a + m && Math.abs(dz * o.ux - dx * o.uz) < o.b + m; }
  function setBone(p) { var b = p.bone; b.position.copy(p.pos); b.quaternion.copy(p.q); b.scale.setScalar(p.sc); b.updateMatrix(); }
  function setRock(r) { SC.set(r.s[0] * r.sc, r.s[1] * r.sc, r.s[2] * r.sc); M4.compose(r.pos, r.q, SC); rubM[r.k].setMatrixAt(r.i, M4); S.dirty = true; }
  function put(r) { if (r.big) setBone(r); else setRock(r); }

  /* ---------- 粒子、聲音、震動 ---------- */
  function dustAt(x, y, z, n, size, sp) {
    var fx = SG.fx, i, a, s, k;
    for (i = 0; i < n; i++) {
      a = rnd() * TAU; s = sp * (0.3 + 0.9 * rnd()); k = 0.27 + 0.12 * rnd();
      fx.emit(x + Math.cos(a) * size * 0.3, y + rnd() * 0.25, z + Math.sin(a) * size * 0.3, Math.cos(a) * s, 0.25 + rnd() * 0.7, Math.sin(a) * s, 0.9 + rnd() * 0.9, size * 0.45, size * (1.1 + 0.8 * rnd()),
        k, k * 0.9, k * 0.77, fx.S.SMOKE, -0.04, 1.6, 0, 0.24 + 0.16 * rnd(), 0, undefined, (rnd() - 0.5) * 0.9, 0.16, 1.4);
    }
  }
  function chipsAt(x, y, z, n, sp, dx, dy, dz) {
    var fx = SG.fx, i, k, s, w;
    for (i = 0; i < n; i++) {
      k = 0.07 + 0.05 * rnd(); s = sp * (0.35 + 0.8 * rnd()); w = 0.04 + 0.06 * rnd();
      fx.emit(x + (rnd() - 0.5) * 0.3, y + rnd() * 0.2, z + (rnd() - 0.5) * 0.3, (dx + (rnd() - 0.5) * 1.6) * s, (dy + 0.4 + rnd()) * s, (dz + (rnd() - 0.5) * 1.6) * s, 0.6 + 0.6 * rnd(), w, w * 0.8,
        k, k * 0.95, k * 0.88, fx.S.SMOKE, 13, 0.25, 0, 0.92, 0, undefined, (rnd() - 0.5) * 6, 0.02, 1.0);
    }
  }
  function sparksAt(x, y, z, n, sp, c, dx, dy, dz, spread) {
    var fx = SG.fx, i, s, w, cc;
    for (i = 0; i < n; i++) {
      s = sp * (0.4 + 0.9 * rnd()); w = 0.6 + 0.8 * rnd(); cc = c || (rnd() < 0.16 ? HOTC : SPK);
      fx.emit(x, y, z, (dx + (rnd() - 0.5) * spread) * s, (dy + (rnd() - 0.5) * spread) * s + 0.8, (dz + (rnd() - 0.5) * spread) * s, 0.3 + 0.5 * rnd(), 0.06 * w, 0.012,
        cc[0] * w, cc[1] * w, cc[2] * w, fx.S.SPARK, 9, 0.9, 0.05, 0, 0, 0, 0, 0.02, 1.2);
    }
  }
  /* 借用命中特效的那盞點光源閃一下（表演期間玩家不能施法，它是閒著的） */
  function flash(x, y, z, c, k) { var L = SG.env && SG.env.hitLight; if (!L || S.t - S.hitT < 0.1) return; S.hitT = S.t; L.position.set(x, y, z); L.color.setRGB(c[0], c[1], c[2]); SG.fx.hitFlash(k); }
  function shake(k) { var G = SG.game; if (G) G.shake = Math.max(G.shake || 0, k); }
  function stopSnd(f) { if (snd.spin) { snd.spin.stop(f || 0.1); snd.spin = null; } if (snd.vent) { snd.vent.stop(f || 0.15); snd.vent = null; } }

  /* ---------- 準備：全部歸零、藏起來（藏 = 骨頭縮成一個點） ---------- */
  function resetAll() {
    var i, p;
    for (i = 0; i < pieces.length; i++) { p = pieces[i]; PN[p.name] = p; p.st = 0; p.sc = 0; p.pos.copy(p.cv); p.q.identity(); p.arc = p.fl = p.burn = p.rev = p.wake = 0; p.jt = 9; setBone(p); }
    for (i = 0; i < rocks.length; i++) { p = rocks[i]; p.st = 0; p.sc = 0; p.fall = false; setRock(p); }
    PE.fill(0); PF.fill(0); GLv.fill(0); RSv.fill(0);
    for (i = 0; i < 3; i++) { p = reels[i]; p.cell = [1, 4, 6][i]; p.th = p.pth = p.cell * PA; p.mode = 0; p.stopped = true; p.wait = false; p.blur = 0; }
    S.fireReq = S.fireIn = S.charge = S.lamp = S.power = S.seam = S.heat = S.beat = S.jack = S.tremble = S.press = 0; S.win = -1; S.focOn = 0; S.pt = 0;
    U.uVC0.value.set(0, 0, 0); U.uVC1.value.set(0, 0, 0); U.uSeamC.value.set(0.24, 0.5, 1.8);
    W.ready = false; W.spinning = false; W.waiting = false; W.progress = 0; W.landed = 0; W.locked = 0; W.charge = 0;
    dispMesh.visible = false;
    stopSnd(0.08);
  }
  W.begin = function (o) {
    o = o || {};
    if (!group) W.init();
    warm = 0;
    resetAll();
    S.cx = o.x || 0; S.cz = o.z === undefined ? -6.5 : o.z; S.rn = SG.rng(o.seed === undefined ? 12345 : o.seed); S.t = 0;
    group.position.set(S.cx, 0, S.cz); group.visible = false;
    if (o.pay) {
      paintPanel(o.pay);
      var R = SG.gfx && SG.gfx.renderer;                       // 這張貼圖不小（含 mipmap）：現在就上傳，不要拖到機台第一次現身的那一幀
      if (R && R.initTexture) R.initTexture(tPanel);
    }
    W.on = true; W.phase = 'idle';
  };
  W.hide = function () {
    if (!group) return;
    resetAll();
    group.visible = false; W.on = false; W.phase = 'idle';
  };

  /* ---------- 落點：每一塊躺在哪、朝哪。大的先排，彼此不疊、不壓在機台的位置上；碎石有四成落在大石塊旁邊 ---------- */
  function scatter() {
    var rn = S.rn, fx0 = -11.5 - S.cx, fx1 = 11.5 - S.cx, fz0 = -15 - S.cz, fz1 = 1.5 - S.cz, obs = [], MB = { x: 0, z: 0.1, ux: 1, uz: 0, a: 4.4, b: 2.7 }, av = S.avoid, i, j, p, o, best, bo, ov, t, x, z, d;
    var ord = pieces.slice().sort(function (a, b) { return b.vol - a.vol; });
    for (i = 0; i < ord.length; i++) {
      p = ord[i]; restQuat(p, rn, p.qr); p.hr = support(p, p.qr); best = null; bo = 1e9;
      for (t = 0; t < 60; t++) {
        o = footprint(p, p.qr, lerp(fx0 + 0.6, fx1 - 0.6, rn()), lerp(fz0 + 0.6, fz1 - 0.6, rn()));
        ov = obbOv(o, MB, 0);
        if (av) { d = Math.sqrt((o.x + S.cx - av.x) * (o.x + S.cx - av.x) + (o.z + S.cz - av.z) * (o.z + S.cz - av.z)) - av.r - Math.max(o.a, o.b); if (d < 0) ov -= d; }
        for (j = 0; j < obs.length && ov < bo; j++) ov += obbOv(o, obs[j], 0.12);
        if (ov < bo) { bo = ov; best = o; if (ov === 0) break; }
      }
      obs.push(best); p.p2.set(best.x, p.hr, best.z);
    }
    for (i = 0; i < rocks.length; i++) {
      p = rocks[i]; restQuat(p, rn, p.qr); p.hr = support(p, p.qr); x = 0; z = 3;
      for (t = 0; t < 10; t++) {
        if (rn() < 0.4) { o = obs[Math.floor(rn() * obs.length)]; d = Math.max(o.a, o.b) * (0.75 + 0.7 * rn()) + 0.3; j = rn() * TAU; x = o.x + Math.cos(j) * d; z = o.z + Math.sin(j) * d; }
        else { x = lerp(fx0, fx1, rn()); z = lerp(fz0, fz1, rn()); }
        x = cl(x, fx0, fx1); z = cl(z, fz0, fz1);
        for (j = 0, ov = false; j < obs.length && !ov; j++) ov = inObb(obs[j], x, z, p.size * 0.4);
        if (!ov) break;
      }
      p.p2.set(x, p.hr, z);
    }
  }

  /* ---------- 崩落 ----------
   * 每一顆：t0 從城牆的缺口飛出來 → tL 砸在地上（拋物線，先決定落點再倒推初速）→ 往前滾一小段、彈一下、晃兩下 → tL + tR 躺平。
   * 姿態：落地的那一刻比躺平的姿態「還差 ph0 弧度」（一個稜角先著地），飛行中以 w 的角速度翻滾，落地後順著同一個方向倒下去。
   * 中心的高度永遠不低於 support()：不論怎麼翻，最低的那個角剛好貼著地 */
  function planRain(dur) {
    var rn = S.rn, BR = S.breach, all = pieces.concat(rocks), i, j, r, b, tot, t, dx, dz, dist, T, sx, sy, sz, roll;
    BR.length = 0;
    [-1, 1].forEach(function (s) { [-0.8, -8.1, -15.4].forEach(function (z) { BR.push({ x: s * 16.7 - S.cx, y: 3 + 4 * rn(), z: z + (rn() - 0.5) * 2.5 - S.cz, nx: -s, nz: 0 }); }); });
    [-8.5, 0, 8.5].forEach(function (x) { BR.push({ x: x + (rn() - 0.5) * 3 - S.cx, y: 3.5 + 4 * rn(), z: -24.5 - S.cz, nx: 0, nz: 1 }); });
    BR.forEach(function (q) { q.t = dur * 0.15 * rn(); q.done = false; });
    BR[Math.floor(rn() * BR.length)].t = 0;
    for (i = 0; i < all.length; i++) {
      r = all[i];
      for (j = 0, tot = 0; j < BR.length; j++) { b = BR[j]; dx = r.p2.x - b.x; dz = r.p2.z - b.z; b.w = 1 / (dx * dx + dz * dz + 40); tot += b.w; }
      for (j = 0, t = rn() * tot; j < BR.length - 1; j++) { t -= BR[j].w; if (t <= 0) break; }
      b = BR[j];
      sx = b.x + (b.nz ? (rn() - 0.5) * 3.4 : b.nx * 0.3); sz = b.z + (b.nx ? (rn() - 0.5) * 3.4 : b.nz * 0.3); sy = Math.max(1, b.y + (rn() - 0.5) * 3.2);
      dx = r.p2.x - sx; dz = r.p2.z - sz; dist = Math.sqrt(dx * dx + dz * dz) || 1; dx /= dist; dz /= dist;
      roll = Math.min(dist * 0.3, (0.5 + 1.3 * rn()) * (r.big ? 0.8 + 0.25 * r.size : 1.3));
      r.p1x = r.p2.x - dx * roll; r.p1z = r.p2.z - dz * roll;
      T = dur * cl(0.2 + 0.014 * dist, 0.24, 0.42);
      r.t0 = b.t + dur * 0.24 * Math.pow(rn(), 1.4); r.tR = dur * (0.13 + 0.07 * rn());
      if (r.t0 + T + r.tR > dur * 0.985) r.t0 = Math.max(0, dur * 0.985 - T - r.tR);
      r.tL = r.t0 + T; r.tR = Math.min(r.tR, dur * 0.985 - r.tL);
      r.ax.set(dz, 0, -dx);
      r.ph0 = r.long ? 0.35 + 0.5 * rn() : 0.6 + 1.1 * rn(); r.w = (3 + 5 * rn()) / Math.max(0.6, r.size); r.hop = (0.1 + 0.3 * rn()) * (r.size < 0.7 ? 1.3 : 0.55);
      QA.setFromAxisAngle(r.ax, -r.ph0); QB.multiplyQuaternions(QA, r.qr); r.p1y = support(r, QB);
      r.s0x = sx; r.s0y = sy; r.s0z = sz; r.vx = (r.p1x - sx) / T; r.vz = (r.p1z - sz) / T; r.vy = (r.p1y - sy) / T + 6.5 * T;
      r.st = 0; r.sc = 0; r.land = false; r.tr = 0;
    }
  }
  function rainPose(r, t) {
    var u, e, s;
    if (t < r.tL) {
      u = t - r.t0;
      r.pos.set(r.s0x + r.vx * u, r.s0y + r.vy * u - 6.5 * u * u, r.s0z + r.vz * u);
      QA.setFromAxisAngle(r.ax, -r.ph0 - r.w * (r.tL - t));
    } else {
      u = Math.min(1, (t - r.tL) / Math.max(0.05, r.tR)); e = 1 - Math.pow(1 - u, 2.2);
      r.pos.set(lerp(r.p1x, r.p2.x, e), r.hr + r.hop * (1 - u) * Math.abs(Math.sin(u * TAU)), lerp(r.p1z, r.p2.z, e));
      QA.setFromAxisAngle(r.ax, -r.ph0 * (0.85 * Math.pow(1 - u, 3) + 0.15 * (1 - u) * (1 - u) * Math.cos(3 * PI * u)));
    }
    r.q.multiplyQuaternions(QA, r.qr);
    s = support(r, r.q); if (r.pos.y < s) r.pos.y = s;
  }
  /* 城牆的一個缺口崩開：一大團塵、一把碎石 */
  function breachFx(b) {
    var fx = SG.fx, x = b.x + S.cx, z = b.z + S.cz, i, k, a, sp;
    for (i = 0; i < 12; i++) {
      k = 0.3 + 0.13 * rnd(); sp = 1.5 + 3.5 * rnd(); a = (rnd() - 0.5) * 3.2;
      fx.emit(x + (b.nz ? a : 0), b.y + (rnd() - 0.5) * 3, z + (b.nx ? a : 0), b.nx * sp + (rnd() - 0.5), 0.2 + rnd() * 1.2, b.nz * sp + (rnd() - 0.5), 1.3 + rnd() * 1.2, 0.9, 2.2 + rnd() * 1.6,
        k, k * 0.9, k * 0.77, fx.S.SMOKE, -0.03, 1.2, 0, 0.3 + 0.18 * rnd(), 0, undefined, (rnd() - 0.5) * 0.8, 0.12, 1.4);
    }
    chipsAt(x, b.y, z, 12, 5, b.nx * 1.2, 0.2, b.nz * 1.2);
    SG.sfx.play('stone.crash', { x: x, y: b.y, z: z, gain: 1, pitch: 0.75 + 0.2 * rnd() });
    shake(0.4);
  }
  function impactFx(r) {
    var x = r.pos.x + S.cx, z = r.pos.z + S.cz, sz = r.size, l = Math.sqrt(r.vx * r.vx + r.vz * r.vz) || 1, dx = r.vx / l, dz = r.vz / l;
    if (!r.big) {
      if (rnd() < 0.5) dustAt(x, 0.05, z, 1, 0.3 + sz, 0.8);
      if (rnd() < 0.35) chipsAt(x, 0.1, z, 1, 2.2, dx, 0.3, dz);
      if (S.t - S.sndT > 0.07) { S.sndT = S.t; SG.sfx.play('fall.light', { x: x, y: 0.3, z: z, gain: 0.3 + 0.3 * rnd(), pitch: 1.1 + 0.5 * rnd() }); }
      return;
    }
    dustAt(x, 0.05, z, Math.min(7, 2 + Math.round(sz * 2.2)), 0.35 + sz * 0.7, 0.8 + sz * 0.9);
    chipsAt(x, 0.15, z, Math.min(8, 2 + Math.round(sz * 3)), 2.6 + sz, dx * 0.8, 0.5, dz * 0.8);
    sparksAt(x, 0.15, z, Math.min(5, Math.round(sz * 2.5)), 3.5, null, dx * 0.6, 0.5, dz * 0.6, 1.4);
    SG.sfx.play(sz > 1.5 ? 'fall.heavy' : sz > 0.9 ? 'slab.land' : 'stone.crash', { x: x, y: 0.5, z: z, gain: cl(0.35 + sz * 0.42, 0.3, 1.25), pitch: cl(1.25 - sz * 0.22, 0.7, 1.3) });
    shake(cl(sz * 0.3, 0.1, 0.75));
    S.focT.lerp(VA.set(x, 1.2, z), 0.3);
  }
  W.rain = function (dur, o) {
    if (!W.on) return;
    dur = Math.max(0.8, dur || 2.2);
    S.avoid = o && o.avoid || null;
    scatter(); planRain(dur);
    W.phase = 'rain'; S.pt = 0; S.T = dur; W.landed = 0; group.visible = true;
    S.focT.set(S.cx, 1.2, S.cz); S.foc.copy(S.focT); S.focOn = 1;
    SG.sfx.play('rumble', { x: S.cx, y: 2, z: S.cz, gain: 0.9 });
  };
  function updRain(dt) {
    var t = S.pt, fx = SG.fx, i, r, b, k, n = pieces.length + rocks.length;
    for (i = 0; i < S.breach.length; i++) { b = S.breach[i]; if (!b.done && t >= b.t) { b.done = true; breachFx(b); } }
    for (i = 0; i < n; i++) {
      r = i < pieces.length ? pieces[i] : rocks[i - pieces.length];
      if (r.st === 2 || t < r.t0) continue;
      if (r.st === 0) { r.st = 1; r.sc = 1; }
      if (t >= r.tL + r.tR) { if (!r.land) { r.land = true; W.landed++; } r.pos.copy(r.p2); r.q.copy(r.qr); r.st = 2; put(r); continue; }
      rainPose(r, t);
      if (!r.land && t >= r.tL) { r.land = true; W.landed++; impactFx(r); }
      else if (r.big && r.size > 0.9 && t < r.tL && (r.tr -= dt) <= 0) {                                 // 大石塊飛的時候拖著一道塵
        r.tr = 0.085; k = 0.17 + 0.06 * rnd();
        fx.emit(r.pos.x + S.cx, r.pos.y, r.pos.z + S.cz, r.vx * 0.12, 0.3, r.vz * 0.12, 0.6 + 0.5 * rnd(), r.size * 0.4, r.size * 1.1, k, k * 0.93, k * 0.84, fx.S.SMOKE, 0, 1.4, 0, 0.14, 0, undefined, rnd() - 0.5, 0.1, 1.4);
      }
      put(r);
    }
    if (t >= S.T) { W.phase = 'rubble'; S.pt = 0; }
  }

  /* ---------- 組裝 ----------
   * 每一塊：tW 醒過來（魔力收攏、脈紋亮起）→ tA 離地 → 沿著一條往旁邊繞的弧線飛到定位點外面（d）、一路轉正 → 懸一下 → 往後一縮、猛地撞進去（tB）。
   * 順序照層數由下往上，越後面的間隔越短、飛得越快。碎石排在它要去的那一塊後面：飛進石縫裡熔掉，或是就地磨成粉、化成光點被吸過去 */
  function planAsm(dur) {
    var rn = S.rn, ord = pieces.slice().sort(function (a, b) { return a.layer - b.layer || a.i - b.i; }), n = ord.length, i, p, s, F, dx, dz, dist, hL, app, top, sw, k, r, tp, m, b;
    S.order = ord; S.swirl = rn() < 0.5 ? 1 : -1;
    for (i = 0; i < n; i++) {
      p = ord[i]; s = i / (n - 1); F = dur * lerp(0.22, 0.13, s) * (0.92 + 0.16 * rn());
      p.tB = dur * (0.24 + 0.69 * Math.pow(s, 0.72)); p.tA = Math.max(dur * (0.015 + 0.03 * s), p.tB - F); p.tW = Math.max(0, p.tA - 0.3);
      hL = 0.7 + 0.45 * p.size + 0.5 * rn(); app = 0.8 + 0.3 * p.size + 0.4 * rn();
      p.a0.set(p.p2.x, p.p2.y + hL, p.p2.z);
      p.d.copy(p.cv).addScaledVector(p.insV, app);
      dx = p.d.x - p.a0.x; dz = p.d.z - p.a0.z; dist = Math.sqrt(dx * dx + dz * dz) || 1; dx /= dist; dz /= dist;
      sw = S.swirl * (1 + 2 * rn()) * Math.min(1, dist / 6);
      top = Math.max(p.a0.y, p.d.y) + 1 + 1.6 * rn();
      p.b1.set(p.a0.x + dx * dist * 0.3 - dz * sw, top, p.a0.z + dz * dist * 0.3 + dx * sw);
      p.c1.set(p.d.x - dx * dist * 0.12 - dz * sw * 0.5 + p.insV.x * 1.2, Math.max(p.d.y + 0.5, top * 0.5 + p.d.y * 0.5) + p.insV.y, p.d.z - dz * dist * 0.12 + dx * sw * 0.5 + p.insV.z * 1.2);
      p.sax.set(rn() - 0.5, rn() - 0.5, rn() - 0.5).normalize(); p.spin = (rn() - 0.5) * (p.long ? 1.2 : 3.2);
      p.st = 2; p.sc = 1; p.wake = 0; p.arc = 0; p.fl = 0; p.rev = 0; p.jt = 9; p.tr = 0; p.pos.copy(p.p2); p.q.copy(p.qr); setBone(p);
    }
    m = rocks.slice().sort(function (a, b) { return (a.p2.x * a.p2.x + a.p2.z * a.p2.z) - (b.p2.x * b.p2.x + b.p2.z * b.p2.z); });
    for (i = 0; i < m.length; i++) {
      r = m[i]; tp = ord[Math.min(n - 10, Math.floor(i / m.length * (n - 9)))];
      r.mode = i >= m.length - HOV.length ? 2 : rn() < 0.26 ? 1 : 0;                                       // 0 飛進石縫、1 就地磨成粉、2 留下來浮在機台旁邊
      r.tB = Math.min(dur * 0.935, tp.tB + 0.04 + 0.5 * rn()); r.tA = Math.max(0.02, r.tB - (0.45 + 0.4 * rn()));
      if (r.mode === 1) { r.tA = Math.max(0.02, tp.tB - 0.35 * rn()); r.tB = r.tA + 0.4; r.d.copy(tp.cv); }
      else if (r.mode === 2) { k = HOV[i - (m.length - HOV.length)]; r.d.set(k[0], k[1], k[2]); r.tB = dur * (0.8 + 0.12 * rn()); r.tA = r.tB - 1.1; }
      else {
        b = tp.bb; r.d.set(lerp(b[0], b[3], rn()), lerp(b[1], b[4], rn()), lerp(b[2], b[5], rn()));
        k = Math.floor(rn() * 3); if (k === 0) r.d.x = rn() < 0.5 ? b[0] : b[3]; else if (k === 1) r.d.y = rn() < 0.3 ? b[1] : b[4]; else r.d.z = rn() < 0.35 ? b[2] : b[5];
      }
      dx = r.d.x - r.p2.x; dz = r.d.z - r.p2.z; dist = Math.sqrt(dx * dx + dz * dz) || 1;
      r.b1.set(r.p2.x + dx * 0.5 - dz / dist * S.swirl * (0.5 + 2 * rn()), Math.max(r.p2.y, r.d.y) + 1 + 1.8 * rn() + dist * 0.1, r.p2.z + dz * 0.5 + dx / dist * S.swirl * (0.5 + 2 * rn()));
      r.st = 2; r.sc = 1; r.fall = false; r.pos.copy(r.p2); r.q.copy(r.qr); r.sp = (rn() - 0.5) * 9; setRock(r);
    }
  }
  function asmPose(p, t) {
    var u = (t - p.tA) / (p.tB - p.tA), k, e, a, b, c, d;
    if (u < 0.16) { e = sm(0, 0.16, u); p.pos.set(p.p2.x + Math.sin(t * 23 + p.seed) * 0.012 * (1 - e), lerp(p.p2.y, p.a0.y, e), p.p2.z + Math.cos(t * 19 + p.seed) * 0.012 * (1 - e)); }
    else if (u < 0.8) {
      k = (u - 0.16) / 0.64; e = lerp(k, k * k * (3 - 2 * k), 0.75); a = (1 - e) * (1 - e) * (1 - e); b = 3 * e * (1 - e) * (1 - e); c = 3 * e * e * (1 - e); d = e * e * e;
      p.pos.set(p.a0.x * a + p.b1.x * b + p.c1.x * c + p.d.x * d, p.a0.y * a + p.b1.y * b + p.c1.y * c + p.d.y * d, p.a0.z * a + p.b1.z * b + p.c1.z * c + p.d.z * d);
    } else if (u < 0.88) { p.pos.copy(p.d); p.pos.y += Math.sin((u - 0.8) / 0.08 * PI) * 0.03; }
    else { k = (u - 0.88) / 0.12; e = k < 0.3 ? -0.1 * Math.sin(PI * k / 0.3) : Math.pow((k - 0.3) / 0.7, 2.4); p.pos.lerpVectors(p.d, p.cv, e); }
    k = sm(0.08, 0.78, u);
    p.q.slerpQuaternions(p.qr, Q0, k);
    a = p.spin * Math.sin(PI * k) * (1 - 0.4 * k);
    if (Math.abs(a) > 0.001) { QA.setFromAxisAngle(p.sax, a); p.q.multiply(QA); }
    if (p.reel >= 0) { QA.setFromAxisAngle(AXX, reels[p.reel].th + (1 - k) * (1 - k) * 9); p.q.multiply(QA); }      // 滾輪一邊飛一邊轉，到位時剛好停在起始的那一格
  }
  function wakeFx(p) {
    SG.fx.gather(p.pos.x + S.cx, p.pos.y, p.pos.z + S.cz, 0.5 + p.size * 0.8, 0.32, ARC, p.small ? 3 : 6, { size: 0.07 });
  }
  function liftFx(p) {
    var x = p.pos.x + S.cx, z = p.pos.z + S.cz;
    dustAt(x, 0.05, z, p.small ? 1 : 2, 0.3 + p.size * 0.5, 0.6);
    if (!p.small) chipsAt(x, p.pos.y, z, 3, 0.9, 0, -0.2, 0);
    if (p.size > 1.1 && S.t - S.sndT > 0.12) { S.sndT = S.t; SG.sfx.play('stone.creak', { x: x, y: 1, z: z, gain: 0.5, pitch: 0.8 + 0.4 * rnd() }); }
  }
  function lockFx(p) {
    var fx = SG.fx, I = p.insV, h = p.hb, e = Math.abs(I.x) * h[0] + Math.abs(I.y) * h[1] + Math.abs(I.z) * h[2], x = p.cv.x - I.x * e + S.cx, y = Math.max(0.05, p.cv.y - I.y * e), z = p.cv.z - I.z * e + S.cz, sz = p.size, n, i, a, b, l, ux, uy, uz, s, w, c;
    n = p.small ? 4 : Math.min(14, 6 + Math.round(sz * 4));
    for (i = 0; i < n; i++) {                                 // 火花沿著接合面往四周噴
      ux = rnd() - 0.5; uy = rnd() - 0.5; uz = rnd() - 0.5; a = ux * I.x + uy * I.y + uz * I.z; ux -= I.x * a; uy -= I.y * a; uz -= I.z * a; l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l;
      b = (0.3 + 0.7 * rnd()) * Math.max(h[0], h[1], h[2]) * 0.7; s = 2.5 + 4.5 * rnd(); w = 0.6 + 0.8 * rnd(); c = rnd() < 0.45 ? ARC : rnd() < 0.2 ? HOTC : SPK;
      fx.emit(x + ux * b, y + uy * b, z + uz * b, ux * s + I.x * 0.8, uy * s + I.y * 0.8 + 0.8, uz * s + I.z * 0.8, 0.3 + 0.45 * rnd(), 0.06 * w, 0.012, c[0] * w, c[1] * w, c[2] * w, fx.S.SPARK, 9, 0.9, 0.05, 0, 0, 0, 0, 0.02, 1.2);
    }
    dustAt(x, y, z, p.small ? 1 : Math.min(4, 2 + Math.round(sz)), 0.3 + sz * 0.45, 0.9 + sz * 0.5);
    if (!p.small) chipsAt(x, y, z, Math.min(5, 2 + Math.round(sz * 1.5)), 2.2, 0, 0.2, 0.4);
    fx.glow(x, y, z, 0.3 + sz * 0.5, 0.9 + sz * 1.3, 0.2, [ARC[0] * 0.8, ARC[1] * 0.8, ARC[2] * 0.8]);
    if (sz > 0.8) flash(x, y + 0.3, z + 1.2, [0.5, 0.6, 1], cl(0.35 + sz * 0.3, 0.4, 1));
    shake(p.small ? 0.06 : cl(0.1 + sz * 0.2, 0.12, 0.5));
    a = { x: x, y: y, z: z, gain: cl(0.35 + sz * 0.35, 0.3, 1.05), pitch: cl(1.3 - sz * 0.25, 0.72, 1.35) };
    if (p.metal) SG.sfx.play(sz > 0.6 ? 'bronze.thud' : 'bronze.tick', a);
    else if (p.name === 'core' || p.name.slice(0, 2) === 'cx') SG.sfx.play('shimmer', a);
    else SG.sfx.play(sz > 1.5 ? 'slab.land' : sz > 0.75 ? 'dice.thud' : 'whack', a);
  }
  function lock(p) {
    var i, q, d, k;
    p.st = 4; p.pos.copy(p.cv); p.q.identity(); p.arc = 1; p.fl = 1; W.locked++;
    lockFx(p);
    for (i = 0; i < pieces.length; i++) {                     // 旁邊已經就位的石塊被震得一跳
      q = pieces[i];
      if (q === p || q.st !== 4) continue;
      d = q.cv.distanceTo(p.cv);
      if (d < 2.6) { k = (1 - d / 2.6) * 0.035 * Math.min(1.5, p.size) / Math.max(0.7, q.size); q.jv.copy(p.insV).multiplyScalar(-k); q.jt = 0; q.fl = Math.max(q.fl, 0.35 * (1 - d / 2.6)); }
    }
  }
  W.assemble = function (dur) {
    if (!W.on) return;
    dur = Math.max(1.5, dur || 5.2);
    if (W.phase === 'idle') scatter();                         // 沒有先崩落：石塊直接出現在地上
    planAsm(dur);
    W.phase = 'assemble'; S.pt = 0; S.T = dur; W.locked = 0; W.landed = W.rocks; W.progress = 0; W.ready = false; group.visible = true; S.seam = 0.75; S.beat = 0;
    S.focT.set(S.cx, 1, S.cz); S.foc.copy(S.focT); S.focOn = 1;
    SG.sfx.play('stone.creak', { x: S.cx, y: 1, z: S.cz, gain: 0.8, pitch: 0.7 });
  };
  function updAsm(dt) {
    var t = S.pt, dur = S.T, ord = S.order, n = ord.length, fx = SG.fx, i, p, r, u, e, k, fu = -1, fly = null, a, b, c;
    for (i = 0; i < n; i++) {
      p = ord[i];
      if (p.st === 4) continue;
      if (!p.wake && t >= p.tW) { p.wake = 1; wakeFx(p); }
      if (p.wake) p.arc = Math.min(1, p.arc + dt / 0.3);
      if (t >= p.tB) { lock(p); continue; }
      if (t < p.tA) continue;
      if (p.st !== 3) { p.st = 3; liftFx(p); }
      asmPose(p, t);
      u = (t - p.tA) / (p.tB - p.tA); if (u > fu) { fu = u; fly = p; }
      if ((p.tr -= dt) <= 0) {                                 // 飛的時候拖著幾點魔力的光
        p.tr = p.small ? 0.11 : 0.06; k = 0.5 + rnd();
        fx.emit(p.pos.x + S.cx + (rnd() - 0.5) * p.size * 0.6, p.pos.y - rnd() * p.size * 0.4, p.pos.z + S.cz + (rnd() - 0.5) * p.size * 0.6, 0, -0.4, 0, 0.35 + 0.3 * rnd(), 0.07 * k, 0.015, ARC[0] * k, ARC[1] * k, ARC[2] * k, fx.S.GLOW, 0.6, 0.5, 0, 0, 0, 0, 0, 0.04, 1.2);
      }
      setBone(p);
    }
    for (i = 0; i < rocks.length; i++) {
      r = rocks[i];
      if ((r.st !== 2 && r.st !== 3) || t < r.tA) continue;
      u = Math.min(1, (t - r.tA) / (r.tB - r.tA));
      if (r.mode === 1) {                                      // 就地磨成粉：抖、縮小，化成幾點光被吸過去
        if (r.st === 2) { r.st = 3; dustAt(r.p2.x + S.cx, 0.05, r.p2.z + S.cz, 1, 0.3 + r.size, 0.5); }
        r.sc = 1 - u; r.pos.set(r.p2.x + (rnd() - 0.5) * 0.03, r.p2.y * r.sc + 0.02, r.p2.z + (rnd() - 0.5) * 0.03);
        if (rnd() < dt * 9) {
          k = 0.5 + 0.3 * rnd(); e = 0.6 + rnd();
          fx.emit(r.p2.x + S.cx, 0.2, r.p2.z + S.cz, (r.d.x - r.p2.x) / k, (r.d.y - 0.2) / k, (r.d.z - r.p2.z) / k, k, 0.07 * e, 0.02, ARC[0] * e, ARC[1] * e, ARC[2] * e, fx.S.SPARK, 0, 0, 0.03, 0, 0, 0, 0, 0.1, 1);
        }
        if (u >= 1) { r.st = 4; r.sc = 0; }
      } else {
        r.st = 3; e = u * u * (3 - 2 * u); a = (1 - e) * (1 - e); b = 2 * e * (1 - e); c = e * e;
        r.pos.set(r.p2.x * a + r.b1.x * b + r.d.x * c, r.p2.y * a + r.b1.y * b + r.d.y * c, r.p2.z * a + r.b1.z * b + r.d.z * c);
        QA.setFromAxisAngle(r.ax, r.sp * dt); r.q.premultiply(QA);
        if (r.mode === 0) {
          r.sc = u > 0.82 ? Math.max(0, 1 - (u - 0.82) / 0.18) : 1;
          if (u >= 1) { r.st = 4; r.sc = 0; if (rnd() < 0.6) sparksAt(r.d.x + S.cx, r.d.y, r.d.z + S.cz, 2, 2.2, rnd() < 0.6 ? ARC : SPK, 0, 0.2, 0.3, 1.6); }
        } else if (u >= 1) r.st = 5;
      }
      setRock(r);
    }
    if (fly) S.focT.set(S.cx + fly.pos.x * 0.5, lerp(1 + W.progress * 2.6, fly.pos.y, 0.5), S.cz + fly.pos.z * 0.5);
    W.progress += (cl(W.locked / n, 0, 1) - W.progress) * (1 - Math.exp(-dt * 6));
    // 通電：全部就位之後，導焰槽與滾輪燈閃幾下、滾輪抖一下
    k = cl((t - dur * 0.94) / (dur * 0.06), 0, 1);
    if (k > 0) {
      if (!S.beat) { SG.sfx.play('zap', { x: S.cx, y: 3, z: S.cz + 1, gain: 1 }); for (i = 0; i < 2; i++) sparksAt(S.cx + (i ? 2.34 : -2.34), RY, S.cz + 1.25, 6, 3, ARC, i ? -0.5 : 0.5, 0.3, 0.6, 1.4); }
      S.beat = k; S.lamp = k * (Math.sin(t * 61) > -0.25 ? 1 : 0.25); S.power = k;
      for (i = 0; i < 3; i++) reels[i].th = reels[i].cell * PA + 0.06 * Math.sin(t * 43 + i * 2) * (1 - k);
    }
    if (t >= dur) {
      for (i = 0; i < n; i++) if (ord[i].st !== 4) lock(ord[i]);
      for (i = 0; i < rocks.length; i++) { r = rocks[i]; if (r.st !== 5) { if (r.mode === 2) { r.st = 5; r.pos.copy(r.d); } else { r.st = 4; r.sc = 0; } setRock(r); } }
      for (i = 0; i < 3; i++) reels[i].th = reels[i].pth = reels[i].cell * PA;
      for (i = 0; i < n; i++) ord[i].fl = Math.max(ord[i].fl, 0.8);
      W.phase = 'ready'; W.ready = true; W.progress = 1; S.pt = 0; S.lamp = 1; S.power = 1; S.seam = 1; S.beat = 0; S.focOn = 0;
      SG.sfx.play('slab.forge', { x: S.cx, y: 3, z: S.cz, gain: 1 }); SG.sfx.play('wheel.settle', { x: S.cx, y: 1, z: S.cz, gain: 0.8 });
      shake(0.55);
      fx.nova(S.cx, 5.1, S.cz + 1.62, 1.3, ARC, { n: 0.6, puff: false });
      for (i = 0; i < 14; i++) dustAt(S.cx + (rnd() - 0.5) * 6.4, 0.6 + rnd() * 4.2, S.cz + 1.2, 1, 0.3, 0.3);
      flash(S.cx, 3, S.cz + 3, [0.6, 0.7, 1], 1.2);
    }
  }

  /* ---------- 就位的石塊：被震到的餘震、浮著的上下飄、滾輪的角度 ---------- */
  function updLocked(dt) {
    var i, p, k, tr = S.tremble;
    for (i = 0; i < pieces.length; i++) {
      p = pieces[i];
      if (p.st !== 4) continue;
      p.pos.copy(p.cv);
      if (p.jt < 0.6) { p.jt += dt; p.pos.addScaledVector(p.jv, Math.exp(-9 * p.jt) * Math.cos(34 * p.jt)); }
      if (p.flo) p.pos.y += p.flo[0] * Math.sin(S.t * p.flo[1] + p.flo[2]);
      if (tr > 0) p.pos.set(p.pos.x + (rnd() - 0.5) * tr, p.pos.y + (rnd() - 0.5) * tr, p.pos.z + (rnd() - 0.5) * tr);
      if (p.reel >= 0) p.q.setFromAxisAngle(AXX, reels[p.reel].th);
      else if (p.flo && p.small) p.q.setFromAxisAngle(AXY, 0.12 * Math.sin(S.t * p.flo[1] * 0.6 + p.flo[2]));
      p.arc = Math.max(0, p.arc - dt / 0.45); p.fl = Math.max(0, p.fl - dt / 0.6); p.rev = Math.min(1, p.rev + dt / 0.5);
      setBone(p);
    }
    for (i = 0; i < rocks.length; i++) {                       // 留下來的幾顆小石頭，在機台旁邊慢慢繞
      p = rocks[i];
      if (p.st !== 5 || p.fall) continue;
      k = S.t * 0.7 + p.ph;
      p.pos.set(p.d.x + Math.cos(k) * 0.3, p.d.y + Math.sin(k * 1.3) * 0.13, p.d.z + Math.sin(k) * 0.2);
      QA.setFromAxisAngle(p.ax, dt * 0.6); p.q.premultiply(QA);
      setRock(p);
    }
  }
  /* 每幀把狀態寫進著色器 */
  function writeU(dt) {
    var i, p, j, c, k, a = 0, pulse = 0, hot, R, wc = S.winC, t = S.t;
    if (S.win >= 0) { S.winT += dt; a = sm(0, 0.15, S.winT); pulse = 0.7 + 0.3 * Math.sin(S.winT * 9); }
    hot = S.jack ? Math.min(0.6, S.jackT * 0.7) : 0;
    for (i = 0; i < pieces.length; i++) {
      p = pieces[i]; j = i * 4;
      PE[j] = p.arc; PE[j + 1] = p.burn;
      PE[j + 2] = Math.max(p.heatK * (p.name === 'bowl' ? S.fireIn * 0.9 + S.charge * 0.5 : S.charge * 0.7), hot * (0.7 + 0.3 * Math.sin(t * 5 + i)), S.heat);
      PE[j + 3] = a * pulse * p.winK;
      PF[j] = p.st === 4 || p.st === 5 ? p.gl * S.seam + p.fl * 2.2 : 0; PF[j + 1] = p.rev;
    }
    mat.userData.u.uTime.value = t;
    // 發光頻道：賠率表的七列、導焰槽、符文、水晶、中獎線的銅釘與指針
    for (i = 0; i < 7; i++) { c = W.SYMS[6 - i].c; k = S.power * (S.win === 6 - i ? 0.3 + a * (0.9 + 0.7 * pulse) : (S.win >= 0 ? 0.12 : 0.3)); j = (CH.PAY + i) * 4; GLv[j] = c[0] * k; GLv[j + 1] = c[1] * k; GLv[j + 2] = c[2] * k; }
    j = CH.COND * 4; k = 0.3 + 0.75 * S.charge + 0.16 * Math.sin(t * 13) * S.charge;
    if (S.beat > 0) { GLv[j] = ARC[0] * 1.5; GLv[j + 1] = ARC[1] * 1.5; GLv[j + 2] = ARC[2] * 1.5; GLv[j + 3] = Math.sin(t * 47) > 0 ? S.beat * 1.2 : -1; }
    else { GLv[j] = FIRE[0] * k; GLv[j + 1] = FIRE[1] * k; GLv[j + 2] = FIRE[2] * k; GLv[j + 3] = S.charge * 1.14 - 0.07; }
    j = CH.RUNE * 4; k = (0.75 + 0.35 * Math.sin(t * 1.6)) * Math.max(S.power, S.seam * 0.6); GLv[j] = 0.5 * k; GLv[j + 1] = 0.85 * k; GLv[j + 2] = 2.3 * k;
    j = CH.RUNE2 * 4; k = (1 + 0.35 * Math.sin(t * 2.1) + 0.15 * Math.sin(t * 9.3)) * Math.max(S.power, S.seam * 0.5); c = S.fireIn * 1.6 + hot * 2;
    GLv[j] = 0.45 * k + FIRE[0] * c; GLv[j + 1] = 0.8 * k + FIRE[1] * c; GLv[j + 2] = 2.5 * k + FIRE[2] * c;
    j = CH.NODE * 4;
    if (a > 0) { k = a * (1.4 + 1.6 * pulse); GLv[j] = wc[0] * k; GLv[j + 1] = wc[1] * k; GLv[j + 2] = wc[2] * k; }
    else { k = S.power * 0.5; GLv[j] = 1.6 * k; GLv[j + 1] = k; GLv[j + 2] = 0.3 * k; }
    // 滾輪：轉速 → 模糊；中獎 → 那一格從裡面亮起來、旁邊的格子暗下去
    for (i = 0; i < 3; i++) {
      R = reels[i]; j = i * 4;
      k = dt > 0 ? Math.abs(R.th - R.pth) / dt : 0; R.blur += (sm(2.5, 8.5, k) - R.blur) * Math.min(1, dt * 18); R.pth = R.th;
      RSv[j] = R.blur; RSv[j + 1] = a * (0.9 + 0.5 * pulse); RSv[j + 2] = (R.cell + 0.5) / NS; RSv[j + 3] = a;
      RCv[i * 3] = wc[0]; RCv[i * 3 + 1] = wc[1]; RCv[i * 3 + 2] = wc[2];
    }
    // 假燈：滾輪前面那一排（通電後才亮；中獎時偏向圖案的顏色）、爐口的火
    k = S.lamp * 2.4;
    U.uVC0.value.set(k * (1 + a * 0.25 * wc[0]), k * (0.86 + a * 0.25 * wc[1]), k * (0.62 + a * 0.25 * wc[2]));
    k = S.fireIn * 5.5 * (0.8 + 0.2 * Math.sin(t * 31)) + hot * 4;
    U.uVC1.value.set(k, k * 0.42, k * 0.1);
    k = cl(hot * 1.6, 0, 1); U.uSeamC.value.set(lerp(0.24, 2.4, k), lerp(0.5, 1.25, k), lerp(1.8, 0.3, k));
    if (dispMesh.visible) { c = Math.max(wc[0], wc[1], wc[2], 0.01); k = (1.5 + 0.7 * pulse) * a / c; dispMesh.material.color.setRGB(wc[0] * k + 0.25 * a, wc[1] * k + 0.25 * a, wc[2] * k + 0.25 * a); }
  }

  /* ---------- 滾輪 ----------
   * 一次轉動的角度是時間的函數（排好的）：往回一頓（tw）→ 加速（ta）→ 等速 → 減速（td）到 tf。
   * 沒有聽牌：tf 就是停的時刻，帶著一點餘速撞上定位、過頭再彈回來。
   * 聽牌（前兩軸同圖案時的第三軸）：tf 之後再一格一格地爬 nc 格（每一格都頓一下），越爬越慢，T 才停。
   * 先決定 tf 時要在哪個角度（對準某一格），再倒推等速段的轉速 */
  function gdet(k) { return k - CG * Math.sin(TAU * k); }
  function cellOf(i, sym) { var c = [], k; for (k = 0; k < NS; k++) if (STRIP[i][k] === sym) c.push(k); return c.length ? c[Math.floor(S.rn() * c.length)] : 0; }
  function reelTheta(R, t) {
    var thS = R.th0 - BK, t1 = R.tw + R.ta, t2 = R.tf - R.td, u, a;
    if (t < R.tw) return R.th0 - BK * Math.sin(PI / 2 * t / R.tw);
    if (t < t1) { u = t - R.tw; return thS + 0.5 * R.om0 / R.ta * u * u; }
    a = thS + 0.5 * R.om0 * R.ta;
    if (t < t2) return a + R.om0 * (t - t1);
    a += R.om0 * (t2 - t1);
    if (t < R.tf) { u = t - t2; return a + R.om0 * u + 0.5 * (R.vE - R.om0) / R.td * u * u; }
    if (R.nc) {
      if (t < R.T) return R.thF + PA * gdet(R.nc * (1 - Math.pow(1 - (t - R.tf) / R.tc, CP)));
      u = t - R.T; return R.thEnd + 0.014 * Math.exp(-ZN * u) * Math.sin(WN * u);
    }
    u = t - R.tf; return R.thF + R.vE / WN * Math.exp(-ZN * u) * Math.sin(WN * u);
  }
  W.spin = function (stops, o) {
    if (!W.ready || !stops) return;
    o = o || {};
    var at = o.at || [1.4, 2.1, 3.0], i, R, T, k, K, tc, nc, thS, vE, tf, nom, base, x = S.cx, z = S.cz + ZF;
    for (i = 0; i < 3; i++) {
      R = reels[i]; T = Math.max(0.5, at[i] === undefined ? 1.4 + 0.8 * i : at[i]);
      tc = i === 2 && stops[0] === stops[1] ? cl(T - Math.max(0.5, at[1]) - 0.12, 0, 1.15) : 0; if (tc < 0.32) tc = 0;
      nc = tc > 0.85 ? 4 : tc > 0 ? 3 : 0; tf = T - tc;
      k = Math.min(1, tf / 0.95);                              // 時間太短：蓄力、加速、減速一起縮短
      R.tw = 0.18 * k; R.ta = 0.22 * k; R.td = 0.42 * k; R.tf = tf; R.tc = tc; R.nc = nc; R.T = T;
      R.cell = cellOf(i, stops[i]); R.short = !!(o.short && i === 2);
      R.th = ((R.th % TAU) + TAU) % TAU; R.pth = R.th; R.th0 = R.th; thS = R.th - BK;
      vE = nc ? PA * (1 - CG * TAU) * nc * CP / tc : 2.2;
      K = tf - R.tw - R.ta / 2 - R.td / 2;
      nom = thS + 11 * K + vE * R.td / 2; base = (R.cell - (R.short ? 1 : 0) - nc) * PA;
      R.thF = base + TAU * Math.round((nom - base) / TAU);
      R.om0 = (R.thF - thS - vE * R.td / 2) / K;
      if (R.om0 < 8) { R.thF += TAU; R.om0 = (R.thF - thS - vE * R.td / 2) / K; }
      R.thEnd = R.thF + nc * PA; R.vE = vE; R.t = 0; R.mode = 1; R.stopped = false; R.wait = false; R.tick = 0; R.clunk = false;
    }
    W.spinning = true; W.waiting = false; S.win = -1; dispMesh.visible = false;
    SG.sfx.play('spin.windup', { x: x, y: RY, z: z, gain: 0.8, pitch: 1.2 });
    SG.sfx.play('spin.fling', { x: x, y: RY, z: z, gain: 0.7, delay: 0.16 });
    if (snd.spin) snd.spin.stop(0.05);
    snd.spin = SG.sfx.loop('spin.loop', { x: x, y: RY, z: z, gain: 0.75, pitch: 1.1, fade: 0.2, life: Math.max(reels[0].T, reels[1].T, reels[2].T) + 1.5 });
    ['mu0', 'mu1', 'si1', 'si2'].forEach(function (nm) { PN[nm].fl = Math.max(PN[nm].fl, 0.5); });
    dustAt(x, 1.8, z + 0.1, 3, 0.4, 0.6);
    shake(0.2);
  };
  W.nudge = function () {
    var R = reels[2];
    if (!W.ready || !R.wait) return;
    R.wait = false; R.mode = 5; R.t = 0; R.thN = R.thEnd; R.thEnd += PA; R.stopped = false; R.clunk = false; W.spinning = true; W.waiting = false;
    SG.sfx.play('stone.creak', { x: S.cx + RX[2], y: RY, z: S.cz + ZF, gain: 0.9, pitch: 1.3 });
  };
  W.reelStopped = function (i) { var R = reels[i | 0]; return !R || R.stopped; };
  /* 一軸停下來的那一下：石頭「喀」的一聲，兩側的石縫噴出火花與石粉，窗框跟著一震 */
  function stopFx(R, heavy) {
    var x = S.cx + RX[R.i], z = S.cz + ZF, k, p = PN['reel' + R.i];
    SG.sfx.play('wheel.stop', { x: x, y: RY, z: z, gain: heavy ? 1.15 : 0.9, pitch: heavy ? 0.8 : 0.95 + 0.07 * R.i });
    SG.sfx.play(heavy ? 'slab.land' : 'dice.thud', { x: x, y: RY, z: z, gain: heavy ? 0.95 : 0.6, pitch: heavy ? 0.75 : 0.9 });
    shake(heavy ? 0.6 : 0.28);
    for (k = -1; k <= 1; k += 2) sparksAt(x + k * 0.76, RY + (rnd() - 0.5) * 1.1, z + 0.02, heavy ? 9 : 5, 3.2, null, k * 0.35, 0.15, 0.9, 1.1);
    dustAt(x, RY - 0.78, z + 0.05, heavy ? 3 : 2, 0.32, 0.6); chipsAt(x, RY - 0.72, z + 0.05, heavy ? 5 : 3, 1.8, 0, 0.2, 0.7);
    ['mu0', 'mu1', 'li1', 'li2', 'si1', 'si2'].forEach(function (nm) { var q = PN[nm]; q.fl = Math.max(q.fl, heavy ? 0.9 : 0.5); q.jv.set(0, -0.012, 0); q.jt = 0; });
    p.jv.set(0, heavy ? -0.03 : -0.018, 0); p.jt = 0;
    flash(x, RY, z + 1.5, [1, 0.6, 0.25], heavy ? 0.9 : 0.5);
  }
  function updReels(dt) {
    var i, R, k, u, fast = 0, any = false;
    for (i = 0; i < 3; i++) {
      R = reels[i];
      if (R.mode === 1) {
        R.t += dt; R.th = reelTheta(R, R.t);
        if (R.nc && R.t >= R.tf && R.t < R.T) {
          k = Math.floor(R.nc * (1 - Math.pow(1 - (R.t - R.tf) / R.tc, CP)) + 0.5);
          if (k > R.tick) { R.tick = k; SG.sfx.play('wheel.tick', { x: S.cx + RX[i], y: RY, z: S.cz + ZF, gain: 0.8, pitch: 0.85 + 0.09 * k }); PN.mu1.fl = Math.max(PN.mu1.fl, 0.3); PN.pt1.fl = 0.5; }
        }
        if (R.t < R.tf && R.t > R.tw) fast++;
        if (!R.clunk && R.t >= R.T) { R.clunk = true; stopFx(R, false); }
        if (R.t >= R.T + 0.1 && !R.stopped) { R.stopped = true; if (R.short) R.wait = true; }
        if (R.t >= R.T + 0.5) { R.th = R.thEnd; R.mode = 0; }
        if (!R.stopped) any = true;
      } else if (R.mode === 5) {
        R.t += dt; u = R.t / 0.25;
        if (u < 0.28) R.th = R.thN - 0.07 * Math.sin(PI * u / 0.28);
        else if (u < 1) R.th = R.thN + PA * Math.pow((u - 0.28) / 0.72, 2.4);
        else { k = R.t - 0.25; R.th = R.thEnd + 0.06 * Math.exp(-ZN * k) * Math.sin(WN * k); if (!R.clunk) { R.clunk = true; R.short = false; stopFx(R, true); } }
        if (R.t >= 0.35) R.stopped = true;
        if (R.t >= 0.8) { R.th = R.thEnd; R.mode = 0; }
        if (!R.stopped) any = true;
      }
    }
    if (snd.spin) { if (fast) snd.spin.set({ gain: 0.35 + 0.2 * fast, pitch: 1 + 0.06 * fast }); else { snd.spin.stop(0.18); snd.spin = null; } }
    W.spinning = any; W.waiting = reels[2].wait;
  }

  /* ---------- 中獎、龍焰、大獎 ---------- */
  W.win = function (sym, text) {
    var c;
    if (!group) return;
    if (sym === undefined || sym === null || sym < 0 || !W.SYMS[sym]) { S.win = -1; dispMesh.visible = false; return; }
    c = W.SYMS[sym].c; S.win = sym; S.winT = 0; S.winC = c; U.uWinC.value.set(c[0], c[1], c[2]);
    paintDisplay(text ? String(text) : ''); dispMesh.visible = !!text && W.ready;
    if (W.ready) { sparksAt(S.cx - 2.34, RY, S.cz + 1.25, 7, 3.2, c, 0.6, 0.3, 0.6, 1.5); sparksAt(S.cx + 2.34, RY, S.cz + 1.25, 7, 3.2, c, -0.6, 0.3, 0.6, 1.5); }
  };
  W.fire = function (k) { S.fireReq = Math.max(S.fireReq, cl(k === undefined ? 1 : k, 0, 1)); };
  W.jackpot = function () {
    if (!W.ready || S.jack) return;
    S.jack = 1; S.jackT = 0;
    SG.sfx.play('boom', { x: S.cx, y: 3, z: S.cz, gain: 0.9 });
    snd.vent = SG.sfx.loop('fire.loop', { x: S.cx, y: 3.5, z: S.cz, gain: 0.8, pitch: 0.85, fade: 0.25, life: 14 });
    shake(0.8);
    pieces.forEach(function (p) { p.fl = Math.max(p.fl, 1); });
    S.press = 1;
    var fx = SG.fx, i;
    for (i = -1; i <= 1; i += 2) {                             // 兩側排焰口：一團火炸出去，火星橫著掃過半個中庭
      fx.nova(S.cx + i * 3.6, 3.9, S.cz - 0.75, 4.6, FIRE, { n: 1.3 });
      sparksAt(S.cx + i * 3.3, 3.9, S.cz - 0.75, 80, 17, null, i, 0.12, 0, 0.9);
    }
  };
  /* ---------- 龍焰灌進機台：爐口的火，與兩側排焰口噴出去的火柱 ----------
   * S.press = 機台裡的「壓力」：火灌進來就升（越充越高），火停了慢慢洩掉；排焰口的火柱跟著它走。
   * 大獎（S.jack）：兩道火柱噴到六七公尺外，火星橫著掃過半個中庭。
   * 亮度有層次：靠噴口的一小團白熱，外圍大片的火舌暗一些、偏紅。
   * （石縫竄火、頂上的火羽、地面的火都試過，使用者嫌太多：只要兩側排焰口加強就好。） */
  function cnt(r) { var n = Math.floor(r); return n + (rnd() < r - n ? 1 : 0); }
  function fireFx(dt) {
    var fx = SG.fx, FL = fx.S.FLAME, SP = fx.S.SPARK, t = S.t, J = S.jack, i, k, n, a, s, sp, x, y, z, w, P, want, big, dr;
    want = J ? 1 : S.fireIn * (0.45 + 0.55 * S.charge);
    S.press += (want - S.press) * Math.min(1, dt * (want > S.press ? 5 : 1.5));
    P = S.press;
    w = J ? 1 : S.fireIn;
    if (w > 0.15) {                                            // 爐口：火在盆裡翻滾，餘燼往上竄
      S.emb += dt * 46 * w;
      while (S.emb >= 1) {
        S.emb -= 1; k = rnd() * TAU; s = rnd() * 0.3;
        if (rnd() < 0.55) fx.emit(S.cx + Math.cos(k) * s, 5.0, S.cz + 1.62 + Math.sin(k) * s, (rnd() - 0.5) * 0.8, 1.2 + rnd() * 1.6, (rnd() - 0.5) * 0.8, 0.28 + rnd() * 0.25, 0.3, 0.6 + rnd() * 0.3, FIRE[0] * 0.9, FIRE[1] * 0.9, FIRE[2] * 0.9, fx.S.FLAME, -1.5, 1.5, 0, 0, 0, rnd() * TAU, (rnd() - 0.5) * 4, 0.05, 1.8);
        else fx.emit(S.cx + Math.cos(k) * s, 5.05, S.cz + 1.62 + Math.sin(k) * s, (rnd() - 0.5) * 2.4, 2 + rnd() * 3, (rnd() - 0.5) * 2.4, 0.5 + rnd() * 0.5, 0.05, 0.01, SPK[0], SPK[1], SPK[2], fx.S.SPARK, 2, 1, 0.04, 0, 0, 0, 0, 0.02, 1.2);
      }
    }
    // ---- 兩側的排焰口：火柱往外噴（壓力越高噴得越遠）；大獎時是兩道又長又粗的火 ----
    if (P > 0.04) for (i = -1; i <= 1; i += 2) {
      x = S.cx + i * 3.26; y = 3.9; z = S.cz - 0.75; big = J ? 1 : 0; dr = J ? 1.05 : 1.3;
      a = J ? 1 + 0.3 * Math.sin(S.jackT * 9.1 + i) * Math.sin(S.jackT * 3.7) : P * (0.8 + 0.2 * Math.sin(t * 17 + i * 2));
      for (n = cnt(dt * (J ? 120 : 92) * a); n > 0; n--) {      // 外圍的火舌：沿著噴的方向拉長，慢下來就往上飄、散掉
        sp = (J ? 11 + rnd() * 8 : (7 + rnd() * 6.5) * (0.6 + 0.4 * P));
        fx.emit(x, y + (rnd() - 0.5) * 0.28, z + (rnd() - 0.5) * 0.28, i * sp, (rnd() - 0.32) * 0.24 * sp + 0.4, (rnd() - 0.5) * 0.3 * sp, (J ? 0.45 : 0.38) + rnd() * (J ? 0.38 : 0.32),
          0.36 + 0.2 * big, (J ? 1.7 + rnd() * 1.1 : (1.35 + rnd() * 0.95) * (0.65 + 0.35 * P)), FIRE[0] * 0.58, FIRE[1] * 0.58, FIRE[2] * 0.58, FL, -1.1, dr, 0.085, 0, 0, rnd() * TAU, (rnd() - 0.5) * 4, 0.05, 2.0);
      }
      for (n = cnt(dt * (J ? 46 : 30) * a); n > 0; n--) {       // 噴口那一小團白熱
        sp = (J ? 9 : 6.5) * (0.6 + 0.6 * rnd());
        fx.emit(x, y + (rnd() - 0.5) * 0.18, z + (rnd() - 0.5) * 0.18, i * sp, (rnd() - 0.4) * 0.8, (rnd() - 0.5) * 0.8, 0.14 + rnd() * 0.12, 0.24, (J ? 0.95 : 0.75) + rnd() * 0.25, HOTC[0] * 0.8, HOTC[1] * 0.8, HOTC[2] * 0.8, FL, 0, 2.4, 0.05, 0, 0, rnd() * TAU, (rnd() - 0.5) * 5, 0.03, 2.2);
      }
      for (n = cnt(dt * (J ? 150 : 84) * a); n > 0; n--) {      // 火星：噴得比火遠，拋物線落地
        sp = (J ? 9 + rnd() * 13 : (6 + rnd() * 9) * (0.6 + 0.4 * P)); k = rnd() < 0.14 ? HOTC : SPK;
        fx.emit(x, y + (rnd() - 0.5) * 0.3, z + (rnd() - 0.5) * 0.3, i * sp, (rnd() - 0.25) * (J ? 7 : 4.5), (rnd() - 0.5) * (J ? 6 : 3.5), (J ? 0.7 : 0.45) + rnd() * (J ? 0.9 : 0.6), 0.065, 0.012, k[0], k[1], k[2], SP, 4.5, 0.7, 0.05, 0, 0, 0, 0, 0.02, 1.2);
      }
    }
  }
  function updReady(dt) {
    var fx = SG.fx, i, k, s, p, w, x, z;
    S.fireIn += (S.fireReq - S.fireIn) * Math.min(1, dt * 9); S.fireReq = 0;
    if (S.fireIn > 0.3) S.charge = Math.min(1, S.charge + dt * S.fireIn / 0.7); else S.charge = Math.max(0, S.charge - dt / 2.6);
    if (S.jack) { S.jackT += dt; S.charge = 1; shake(0.14); }
    W.charge = S.charge;
    updReels(dt);
    fireFx(dt);
    if ((S.dustT -= dt) <= 0) {                                // 石縫裡偶爾掉一點粉
      S.dustT = 0.12 + 0.3 * rnd(); p = pieces[Math.floor(rnd() * pieces.length)];
      if (p.st === 4 && !p.noSeam) { k = 0.2 + 0.06 * rnd(); fx.emit(S.cx + p.cv.x + (rnd() - 0.5) * p.hb[0] * 1.6, p.cv.y - p.hb[1], S.cz + Math.max(p.cv.z + p.hb[2], 0.8), 0, -0.1, 0.05, 0.9 + rnd() * 0.6, 0.05, 0.16, k, k * 0.93, k * 0.84, fx.S.SMOKE, 1.4, 1, 0, 0.2, 0, undefined, 0, 0.1, 1.4); }
    }
  }

  /* ---------- 崩解：光熄了、裂痕燒得通紅，從上面開始一塊塊鬆脫、摔下去，燒成餘燼 ---------- */
  W.collapse = function (dur) {
    var rn = S.rn, i, p, top, l;
    if (!W.on || W.phase === 'collapse') return;
    if (W.phase !== 'ready' && W.phase !== 'assemble') { W.hide(); return; }
    stopSnd(0.2);
    dur = Math.max(0.6, dur || 2.2);
    W.ready = false; W.spinning = false; W.waiting = false; W.phase = 'collapse'; S.pt = 0; S.T = dur; S.win = -1; S.jack = 0; S.focOn = 0; S.fireReq = 0; dispMesh.visible = false;
    for (i = 0; i < 3; i++) reels[i].mode = 0;
    for (i = 0; i < pieces.length; i++) {
      p = pieces[i];
      if (p.st !== 4) { p.st = 0; p.sc = 0; setBone(p); continue; }                                        // 還沒組上去的：直接消失
      top = cl((p.cv.y + p.hb[1]) / HT, 0, 1.1);
      p.tRel = dur * (0.05 + 0.34 * (1 - top) + 0.07 * rn()); p.tBurn = p.tRel + dur * (0.16 + 0.14 * rn()); p.burn = 0;
      VA.set(p.cv.x, 0, p.cv.z - 0.1); l = VA.length() || 1;
      p.vel.set(VA.x / l * (0.5 + 1.8 * rn()) + (rn() - 0.5), 0.3 + 1.8 * rn() * top, VA.z / l * (0.5 + 1.8 * rn()) + (rn() - 0.5) + 0.6);
      p.av.set(rn() - 0.5, rn() - 0.5, rn() - 0.5).normalize(); p.avs = (1 + 4 * rn()) / Math.max(0.7, p.size); p.hit = 0;
    }
    for (i = 0; i < rocks.length; i++) { p = rocks[i]; if (p.st === 5) { p.fall = true; p.vy = 0; } else if (p.sc > 0) { p.sc = 0; p.st = 4; setRock(p); } }
    SG.sfx.play('stone.crash', { x: S.cx, y: 3, z: S.cz, gain: 1.1, pitch: 0.7 }); SG.sfx.play('rumble', { x: S.cx, y: 1, z: S.cz, gain: 1 });
    SG.sfx.play('fall.heavy', { x: S.cx, y: 1, z: S.cz, gain: 1, delay: dur * 0.3 }); SG.sfx.play('scorch', { x: S.cx, y: 2, z: S.cz, gain: 0.9, delay: dur * 0.45 });
    shake(0.9);
  };
  function updCollapse(dt) {
    var t = S.pt, dur = S.T, k = t / dur, fx = SG.fx, i, p, s, list = [], x, z, e;
    S.lamp = Math.max(0, S.lamp - dt * 6); S.power = Math.max(0, S.power - dt * 5); S.seam = Math.max(0, S.seam - dt * 3); S.fireIn = Math.max(0, S.fireIn - dt * 4); S.charge = Math.max(0, S.charge - dt * 2); S.press = Math.max(0, S.press - dt * 3);
    S.heat = sm(0, 0.3, k) * 0.9; S.tremble = 0.02 * sm(0, 0.25, k);
    for (i = 0; i < pieces.length; i++) {
      p = pieces[i];
      if (p.st === 4 && t >= p.tRel) {
        p.st = 5; x = p.cv.x + S.cx; z = p.cv.z + S.cz;
        dustAt(x, p.cv.y, z, p.small ? 1 : 2, 0.3 + p.size * 0.5, 0.8); if (!p.small) sparksAt(x, p.cv.y, z, 3, 3, null, 0, 0.3, 0, 2);
      }
      if (p.st !== 5) continue;
      p.vel.y -= 13 * dt; p.pos.addScaledVector(p.vel, dt);
      QA.setFromAxisAngle(p.av, p.avs * dt); p.q.premultiply(QA);
      s = support(p, p.q);
      if (p.pos.y < s) {
        p.pos.y = s;
        if (p.vel.y < -1.5 && p.hit < 2) {
          p.hit++; x = p.pos.x + S.cx; z = p.pos.z + S.cz;
          dustAt(x, 0.05, z, p.small ? 1 : 2, 0.4 + p.size * 0.6, 1 + p.size * 0.6);
          if (!p.small && S.t - S.sndT > 0.06) { S.sndT = S.t; SG.sfx.play(p.size > 1.4 ? 'slab.land' : 'stone.crash', { x: x, y: 0.5, z: z, gain: cl(0.3 + p.size * 0.3, 0.3, 0.9), pitch: cl(1.2 - p.size * 0.2, 0.7, 1.3) }); shake(cl(p.size * 0.22, 0.1, 0.5)); }
        }
        p.vel.y = p.vel.y < 0 ? -p.vel.y * 0.2 : p.vel.y; p.vel.x *= 0.72; p.vel.z *= 0.72; p.avs *= 0.6;
      }
      p.burn = sm(p.tBurn, Math.min(dur * 0.98, p.tBurn + dur * 0.3), t);
      if (p.burn > 0.05 && p.burn < 0.95) list.push(p);
      setBone(p);
    }
    S.emb += dt * Math.min(260, list.length * 14);
    while (S.emb >= 1 && list.length) {                        // 燒著的石塊往上飄的餘燼
      S.emb -= 1; p = list[Math.floor(rnd() * list.length)]; e = 0.6 + 0.8 * rnd();
      fx.emit(p.pos.x + S.cx + (rnd() - 0.5) * p.hb[0] * 1.6, p.pos.y + (rnd() - 0.5) * p.hb[1] * 1.6, p.pos.z + S.cz + (rnd() - 0.5) * p.hb[2] * 1.6, (rnd() - 0.5) * 1.2, 0.8 + rnd() * 2.2, (rnd() - 0.5) * 1.2, 0.6 + rnd() * 0.7, 0.06 * e, 0.012,
        SPK[0] * e, SPK[1] * e, SPK[2] * e, rnd() < 0.2 ? fx.S.GLOW : fx.S.SPARK, -1.5, 1.1, 0.03, 0, 0, 0, 0, 0.05, 1.3);
    }
    if (!list.length) S.emb = 0;
    for (i = 0; i < rocks.length; i++) {
      p = rocks[i];
      if (!p.fall) continue;
      p.vy -= 13 * dt; p.pos.y += p.vy * dt; if (p.pos.y < p.hr) { p.pos.y = p.hr; p.vy = 0; }
      p.sc = 1 - sm(0.45, 0.9, k); setRock(p);
    }
    if (t >= dur) W.hide();
  }

  /* ---------- 每幀 ---------- */
  W.update = function (dt) {
    if (!group) return;
    if (warm > 0) { if (--warm === 0 && !W.on) { resetAll(); group.visible = false; group.position.set(S.cx, 0, S.cz); } return; }
    if (!W.on) return;
    S.t += dt; S.pt += dt;
    if (W.phase === 'rain') updRain(dt); else if (W.phase === 'assemble') updAsm(dt); else if (W.phase === 'ready') updReady(dt); else if (W.phase === 'collapse') updCollapse(dt);
    if (!W.on) return;
    updLocked(dt); writeU(dt);
    if (S.dirty) { rubM[0].instanceMatrix.needsUpdate = true; rubM[1].instanceMatrix.needsUpdate = true; S.dirty = false; }
    S.foc.lerp(S.focT, 1 - Math.exp(-dt * 5));
  };

  /* ---------- 定位點（世界座標） ---------- */
  W.perch = function (out) { return out.set(S.cx, HT, S.cz - 0.28); };
  W.intake = function (out) { return out.set(S.cx, 5.02, S.cz + 1.62); };
  W.reel = function (i, out) { return out.set(S.cx + RX[cl(i | 0, 0, 2)], RY, S.cz + RZ + RR); };
  W.display = function (out) { return out.set(S.cx, 4.12, S.cz + 1.13); };
  W.tray = function (out) { return out.set(S.cx, 0.98, S.cz + 1.5); };
  W.center = function (out) { return out.set(S.cx, 2.6, S.cz); };
  W.focus = function (out) { return W.on && S.focOn ? out.copy(S.foc) : null; };
})();
