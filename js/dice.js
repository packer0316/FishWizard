/* 巨石骰寶的骰子（山丘巨人的表演用）。
 *   點數骰：風化的花崗岩，邊角崩缺；點是鑿出來的凹洞，一點、四點塗紅，其餘塗黑（跟中式骰子一樣）
 *   倍數骰：古銅鑄的，六面刻著 ×2 ×3 ×4 ×5 ×6 ×10（×10 的對面是 ×2），字是古典的襯線數字（跟星輝命輪的刻字同一套字體），
 *     V 形的刻槽、刻痕裡是深色的銅鏽（不搶朝上那一面的光）；×10 擺在 +X，
 *     所以 ×3 ×4 ×5 ×6 朝上（字擺正）時，×10 都在字的左右兩側——倍數骰往左右搖晃，鏡頭兩面都看得到
 *   每一面另外貼一片「發光貼花」（加色混合，點或數字的形狀），開獎時朝上的那一面亮起來
 *
 * 骰子的運動是排好的劇本，不是物理模擬：先決定結果（哪一面朝上、最後停在哪、往哪個方向滾），再倒推回去——
 *   最後一兩下「繞著貼地的那條邊翻過去」→ 邊先著地 → 空中翻滾 → 從巨人砸地的地方飛出來。
 *   倍數骰的最後一下會立在邊上搖晃（倒向哪一面都有可能），再倒下去。
 *
 *   SG.dice.init()                     建模型、貼圖（啟動時呼叫一次）
 *   SG.dice.acquire() / release(set)   取得 / 歸還一組三顆骰子（0、1 = 點數骰，2 = 倍數骰）
 *   SG.dice.planRoll(die, o)           點數骰的劇本（落地後滾兩圈）
 *   SG.dice.planTeeter(die, o)         倍數骰的劇本（落地後立在邊上搖晃）
 *   SG.dice.pose(die, t)               依劇本擺好 t 秒時的位置與姿勢 */
(function () {
  'use strict';
  var SG = window.SG, P = SG.SDF.P, kit = SG.kit, N3 = SG.SDF.noise3, sm = SG.smooth;
  var D = SG.dice = {};
  var HS = 0.6, HG = 0.68;                                   // 點數骰、倍數骰的半邊長（公尺）

  /* ---- 六個面：法線 n、字的「上」u、字的「右」r = u × n ---- */
  var FACES = [[[0, 1, 0], [0, 0, -1]], [[0, -1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]]]
    .map(function (f) { var n = f[0], u = f[1]; return { n: n, u: u, r: [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]] }; });
  var PIPS = D.PIPS = [1, 6, 2, 5, 3, 4];                    // 點數骰各面的點數（對面相加是 7）
  var MULS = D.MULS = [3, 4, 5, 6, 10, 2];                   // 倍數骰各面的倍數
  D.FACES = FACES;
  function fp(f, h, a, b, o) { var F = FACES[f]; o = o || 0; return [F.n[0] * (h + o) + F.r[0] * a + F.u[0] * b, F.n[1] * (h + o) + F.r[1] * a + F.u[1] * b, F.n[2] * (h + o) + F.r[2] * a + F.u[2] * b]; }

  /* ---- 點的排列（單位：q = 0.52 h） ---- */
  var PIPXY = { 1: [[0, 0]], 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, 0], [1, -1]], 4: [[-1, 1], [1, 1], [-1, -1], [1, -1]],
    5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], 6: [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]] };
  function pipR(v, h) { return v === 1 ? 0.24 * h : 0.165 * h; }  // 凹洞的半徑（一點特別大）

  /* ---- 倍數骰的字：古典的襯線數字（粗細分明、有襯線），不是圓頭的單線字 ----
   * 字體用系統的襯線字（Palatino / Book Antiqua / Times…，都沒有就用瀏覽器預設的襯線字）；乘號自己畫：兩筆一粗一細、末端外擴的斜十字。
   * drawMul 把「×N」畫在 2D 畫布上；模型上的刻痕（mulField → carve）與發光貼花（atlas）都從它來，所以兩者的形狀一定對得上。 */
  var FNUM = "'Cinzel','Trajan Pro','Palatino Linotype','Book Antiqua','Times New Roman',serif";
  /* 中心 (cx, cy)，E = 骰子的邊長換成的像素；用目前的 fillStyle 填滿 */
  function drawMul(g, n, cx, cy, E) {
    var txt = String(n), F = 100, m, wd, H, wc, gap, tot, k, x0;
    g.font = '700 ' + F + 'px ' + FNUM; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    m = g.measureText(txt); wd = m.width; H = m.actualBoundingBoxAscent || F * 0.7;
    wc = H * 0.5; gap = H * 0.14; tot = wc + gap + wd;
    k = Math.min(0.47 * E / H, 0.72 * E / tot);             // 字高不超過邊長的 47%、整串不超過 72%
    F *= k; H *= k; wc *= k; gap *= k; tot *= k;
    x0 = cx - tot / 2;
    // 乘號：「＼」那一筆粗、「／」那一筆細（跟襯線字的 X 一樣），中間收窄、兩端外擴
    [[1, 0.06, 0.084], [-1, 0.032, 0.054]].forEach(function (q) {
      var L = wc * 0.7, w0 = q[1] * H, w1 = q[2] * H;
      g.save(); g.translate(x0 + wc / 2, cy + H * 0.03); g.rotate(q[0] * Math.PI / 4);
      g.beginPath(); g.moveTo(-L, -w1); g.lineTo(0, -w0); g.lineTo(L, -w1); g.lineTo(L, w1); g.lineTo(0, w0); g.lineTo(-L, w1); g.closePath(); g.fill();
      g.restore();
    });
    g.font = '700 ' + F.toFixed(2) + 'px ' + FNUM;
    g.fillText(txt, x0 + wc + gap, cy + H / 2);
  }
  /* 一維的距離變換（Felzenszwalb）：d[q] = min over p of (q - p)^2 + f[p] */
  function dt1(f, d, v, z, n) {
    var k = 0, q, s;
    v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (q = 1; q < n; q++) {
      for (;;) { s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); if (s > z[k]) break; k--; }
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    for (k = 0, q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  }
  /* 每一格到最近的「mask == on」那一格的距離平方 */
  function edt(mask, N, on) {
    var D = new Float64Array(N * N), f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1), x, y;
    for (x = 0; x < N * N; x++) D[x] = mask[x] === on ? 0 : 1e12;
    for (x = 0; x < N; x++) { for (y = 0; y < N; y++) f[y] = D[y * N + x]; dt1(f, d, v, z, N); for (y = 0; y < N; y++) D[y * N + x] = d[y]; }
    for (y = 0; y < N; y++) { for (x = 0; x < N; x++) f[x] = D[y * N + x]; dt1(f, d, v, z, N); for (x = 0; x < N; x++) D[y * N + x] = d[x]; }
    return D;
  }
  /* 「×n」的有號距離場（公尺，字的裡面是負的）。d(a, b) = 面上 (右, 上) 那一點的距離（面中心為原點）；box = 字的範圍 [a0, b0, a1, b1] */
  var FN = 192;
  function mulField(n, h) {
    var N = FN, s = h * 0.94, px = N / (2 * s), cv = document.createElement('canvas'), g, im, i, x, y, a0 = N, a1 = 0, b0 = N, b1 = 0;
    cv.width = cv.height = N; g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    drawMul(g, n, N / 2, N / 2, 2 * h * px);
    im = g.getImageData(0, 0, N, N).data;
    var ins = new Uint8Array(N * N), F = new Float32Array(N * N);
    for (i = 0; i < N * N; i++) if (im[i * 4 + 3] > 127) { ins[i] = 1; x = i % N; y = (i / N) | 0; if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
    var dIn = edt(ins, N, 1), dOut = edt(ins, N, 0);
    for (i = 0; i < N * N; i++) F[i] = (ins[i] ? 0.5 - Math.sqrt(dOut[i]) : Math.sqrt(dIn[i]) - 0.5) / px;
    return {
      d: function (a, b) {
        var fx = (a + s) * px - 0.5, fy = (s - b) * px - 0.5;
        fx = fx < 0 ? 0 : fx > N - 1.001 ? N - 1.001 : fx; fy = fy < 0 ? 0 : fy > N - 1.001 ? N - 1.001 : fy;
        var ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, o = iy * N + ix;
        return (F[o] * (1 - tx) + F[o + 1] * tx) * (1 - ty) + (F[o + N] * (1 - tx) + F[o + N + 1] * tx) * ty;
      },
      box: [(a0 - 3) / px - s, s - (b1 + 4) / px, (a1 + 4) / px - s, s - (b0 - 3) / px]
    };
  }
  /* 把距離場刻進第 f 面：V 形的刻槽（細的筆畫淺、粗的筆畫深，最深 CUT，槽底是平的），像鑿子鑿出來的銘文 */
  var CUT = 0.034, CUTK = 0.85, FAT = 0.006;                 // 最深多少、槽壁的斜率（每往下 1 往內收多少）、字稍微加粗一點（細的筆畫才刻得出來）
  function carve(f, h, fld) {
    var Fc = FACES[f], n = Fc.n, r = Fc.r, u = Fc.u, inv = 1 / Math.sqrt(1 + CUTK * CUTK), B = fld.box, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    [B[0], B[2]].forEach(function (a) { [B[1], B[3]].forEach(function (b) { [-CUT - 0.03, 0.05].forEach(function (w) {
      var p = fp(f, h, a, b, w);
      for (var i = 0; i < 3; i++) { if (p[i] < bb[i]) bb[i] = p[i]; if (p[i] > bb[i + 3]) bb[i + 3] = p[i]; }
    }); }); });
    return { d: function (x, y, z) {
      var a = x * r[0] + y * r[1] + z * r[2], b = x * u[0] + y * u[1] + z * u[2], q = h - (x * n[0] + y * n[1] + z * n[2]);   // q = 在這一面底下多深
      var v = (fld.d(a, b) - FAT + CUTK * (q > 0 ? q : 0)) * inv;
      return Math.max(v, q - CUT, -q - 0.04);
    }, bb: bb };
  }

  /* ==================================================================== 模型 */
  function stoneModel(h) {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.032, aoScale: 0.14, matSoft: 0.008, dispMax: 0.1 });
    M.bone('root', null, [0, 0, 0]);
    M.mat('stone', { color: SG.lin(0x8e867b), rough: 0.88, det: 1, amt: 1.0 })
      .mat('ink', { color: SG.lin(0x15110e), rough: 0.8, det: 1, amt: 0.4 })
      .mat('red', { color: SG.lin(0x7a1a12), rough: 0.7, det: 1, amt: 0.4 });
    var mott = kit.mottle(SG.lin(0x9a9184), SG.lin(0x5c554c), 2.4, 2.2, 5);
    // 表面：輕微的起伏；邊角：一塊塊崩掉
    var chip = function (x, y, z) {
      var e = h - 0.17, ax = sm(e, h, Math.abs(x)), ay = sm(e, h, Math.abs(y)), az = sm(e, h, Math.abs(z));
      var edge = Math.min(1, ax * ay + ay * az + az * ax);
      return N3(x * 3.1 + 2, y * 3.1, z * 3.1) * 0.008 + N3(x * 11, y * 11, z * 11) * 0.003 - edge * Math.max(0, N3(x * 4.5 + 11, y * 4.5, z * 4.5) + 0.12) * 0.09;
    };
    M.add(P.box([0, 0, 0], [h, h, h], 0.12), { mat: 'stone', color: mott, disp: chip });
    for (var f = 0; f < 6; f++) {
      var v = PIPS[f], r = pipR(v, h), q = 0.52 * h;
      PIPXY[v].forEach(function (p) { M.add(P.sphere(fp(f, h, p[0] * q, p[1] * q, r * 0.38), r), { mat: v === 1 || v === 4 ? 'red' : 'ink', sub: true, k: 0.02 }); });
    }
    M.build();
    return M;
  }
  function goldModel(h) {
    var M = new SG.SDF.Model({ fixed: true, cell: 0.022, aoScale: 0.12, matSoft: 0.006, dispMax: 0.06 });
    M.bone('root', null, [0, 0, 0]);
    M.mat('bronze', { color: SG.lin(0x8c6a34), rough: 0.42, metal: 1.0, det: 1, amt: 0.55 })
      .mat('ink', { color: SG.lin(0x3a2812), rough: 0.62, metal: 0.6, det: 1, amt: 0.3 });
    var patina = kit.mottle(SG.lin(0x9a7638), SG.lin(0x4a4a30), 2.8, 2.0, 9);
    var wear = function (x, y, z) {
      var e = h - 0.14, ax = sm(e, h, Math.abs(x)), ay = sm(e, h, Math.abs(y)), az = sm(e, h, Math.abs(z));
      var edge = Math.min(1, ax * ay + ay * az + az * ax);
      return N3(x * 6, y * 6, z * 6) * 0.004 - edge * Math.max(0, N3(x * 5 + 3, y * 5, z * 5)) * 0.035;
    };
    M.add(P.box([0, 0, 0], [h, h, h], 0.1), { mat: 'bronze', color: patina, disp: wear });
    for (var f = 0; f < 6; f++) M.add(carve(f, h, mulField(MULS[f], h)), { mat: 'ink', sub: true, k: 0.006 });
    M.build();
    return M;
  }

  /* ==================================================================== 發光貼花 */
  /* 6 格的貼圖（3 x 2）：點數骰畫發光的點，倍數骰畫發光的數字（字的邊緣要銳利，解析度高一點） */
  function atlas(gold, h) {
    var CELL = gold ? 384 : 256;
    var cv = document.createElement('canvas'); cv.width = CELL * 3; cv.height = CELL * 2;
    var g = cv.getContext('2d'), s = h * 0.94;
    g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
    for (var f = 0; f < 6; f++) {
      var ox = (f % 3) * CELL, oy = Math.floor(f / 3) * CELL;
      var X = function (a) { return ox + CELL / 2 + a / s * CELL / 2; }, Y = function (b) { return oy + CELL / 2 - b / s * CELL / 2; }, px = CELL / 2 / s;
      g.save(); g.beginPath(); g.rect(ox, oy, CELL, CELL); g.clip();
      if (!gold) {
        var v = PIPS[f], r = pipR(v, h), q = 0.52 * h, red = v === 1 || v === 4;
        PIPXY[v].forEach(function (p) {
          var cx = X(p[0] * q), cy = Y(p[1] * q), R = r * px;
          var gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * 1.7);
          gr.addColorStop(0, red ? 'rgba(255,120,80,1)' : 'rgba(255,220,140,1)');
          gr.addColorStop(0.45, red ? 'rgba(255,60,30,0.95)' : 'rgba(255,170,60,0.95)');
          gr.addColorStop(0.62, red ? 'rgba(160,20,8,0.35)' : 'rgba(170,90,20,0.35)');
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R * 1.7, 0, Math.PI * 2); g.fill();
        });
      } else {
        // 亮的是字本身（邊緣銳利），外面只有薄薄一圈暖光；光暈交給後製的 Bloom —— 自己畫一大圈模糊的光，字會糊成圓滾滾的泡泡字
        var E2 = 2 * h * px, cx = ox + CELL / 2, cy = oy + CELL / 2, gr = g.createLinearGradient(0, cy - 0.26 * E2, 0, cy + 0.26 * E2);
        gr.addColorStop(0, 'rgb(255,234,180)'); gr.addColorStop(1, 'rgb(255,178,66)');
        g.shadowColor = 'rgba(255,140,30,0.6)'; g.shadowBlur = CELL * 0.028; g.fillStyle = 'rgba(255,150,40,0.55)';
        drawMul(g, MULS[f], cx, cy, E2);
        g.shadowColor = 'rgba(0,0,0,0)'; g.shadowBlur = 0; g.fillStyle = gr;
        drawMul(g, MULS[f], cx, cy, E2);
      }
      g.restore();
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4;
    return tex;
  }
  /* 六片貼花合成一個幾何：每片貼在面外 2 公分（避開表面的起伏），aF = 第幾面 */
  function decalGeo(h) {
    var pos = [], uv = [], af = [], idx = [], s = h * 0.94;
    for (var f = 0; f < 6; f++) {
      var u0 = (f % 3) / 3, u1 = u0 + 1 / 3, vt = 1 - Math.floor(f / 3) / 2, vb = vt - 0.5, b = f * 4;
      [[-1, -1, u0, vb], [1, -1, u1, vb], [1, 1, u1, vt], [-1, 1, u0, vt]].forEach(function (c) {
        var p = fp(f, h, c[0] * s, c[1] * s, 0.02);
        pos.push(p[0], p[1], p[2]); uv.push(c[2], c[3]); af.push(f);
      });
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(af, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
  function decalMat(tex, col) {
    return new THREE.ShaderMaterial({
      uniforms: { tG: { value: tex }, uCol: { value: new THREE.Vector3().fromArray(col) }, uF: { value: [0, 0, 0, 0, 0, 0] } },
      vertexShader: 'attribute float aF; uniform float uF[6]; varying vec2 vUv; varying float vI;\n' +
        'void main(){ vUv = uv; vI = uF[int(aF + 0.5)]; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tG; uniform vec3 uCol; varying vec2 vUv; varying float vI;\n' +
        'void main(){ if (vI < 0.0005) discard; vec3 c = texture2D(tG, vUv).rgb; gl_FragColor = vec4(c * c * uCol * vI, 1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    });
  }

  /* 換成低面數版（assets/pack_slim.js；?low=0 = 原本的面數） */
  function lowPoly(M, part) { M.geometry = SG.SDF.slim(M.geometry, 'dice', part); M.stats.tris = M.geometry.index.count / 3; return M; }

  /* ==================================================================== 一組骰子 */
  var sets = [], A = {};
  D.init = function () {
    if (A.stone) return;
    var t0 = performance.now();
    A.stone = lowPoly(stoneModel(HS), 'stone'); A.gold = lowPoly(goldModel(HG), 'gold');
    A.stoneDec = decalGeo(HS); A.goldDec = decalGeo(HG);
    A.stoneTex = atlas(false, HS); A.goldTex = atlas(true, HG);
    D.buildMs = Math.round(performance.now() - t0);
    D.stats = { stone: A.stone.stats.tris, gold: A.gold.stats.tris };
    var s = makeSet();                                       // 先放一組在場景裡（看不見的地方），啟動時跟其他東西一起編譯著色器
    s.warm = 2;
  };
  function makeSet() {
    var group = new THREE.Group(), dice = [], low = SG.SDF.low;                // 低面數版的表面沒有起伏了，改用凹凸紋理補：紋理放大、加深
    for (var i = 0; i < 3; i++) {
      var gold = i === 2;
      // 輪廓光偏暖、偏強：骰子在夜裡的輪廓要清楚（骰子本身發光，邊緣被自己的光勾出來）
      var mesh = kit.prop(gold ? A.gold : A.stone, gold ? { detA: 'rock', scaleA: low ? 1.5 : 3, bumpA: low ? 0.011 : 0.004, rim: [0.30, 0.20, 0.08, 2.4], env: 1.4, charLight: false }
        : { detA: 'rock', scaleA: low ? 1.15 : 1.6, bumpA: low ? 0.022 : 0.014, rim: [0.24, 0.17, 0.09, 2.4], charLight: false });   // 骰子是道具：跟場景一起打光，不吃怪物的角色光
      var dec = new THREE.Mesh(gold ? A.goldDec : A.stoneDec, decalMat(gold ? A.goldTex : A.stoneTex, gold ? [3.2, 2.3, 1.1] : [2.6, 1.9, 1.2]));
      SG.pcap.use(gold ? 'dice/gold' : 'dice/stone', mesh, { env: gold ? 1.4 : 1, fine: true, deep: gold ? 1.1 : 1 });
      dec.frustumCulled = false; dec.renderOrder = 5;
      mesh.add(dec);
      mesh.position.set(0, -30, 0);
      group.add(mesh);
      dice.push({ mesh: mesh, dec: dec, u: mesh.material.userData.u, F: dec.material.uniforms.uF.value, gold: gold, h0: gold ? HG : HS, h: gold ? HG : HS, plan: null });
    }
    SG.gfx.scene.add(group);
    var set = { group: group, dice: dice, used: false, warm: 0 };
    sets.push(set);
    return set;
  }
  D.acquire = function () {
    var s = null;
    for (var i = 0; i < sets.length; i++) if (!sets[i].used) { s = sets[i]; break; }
    if (!s) s = makeSet();
    s.used = true; s.warm = 0; s.group.visible = true;
    s.dice.forEach(function (d) { d.plan = null; d.mesh.visible = false; d.u.uDiss.value.w = 0; d.u.uHit.value.w = 0; for (var f = 0; f < 6; f++) d.F[f] = 0; });
    return s;
  };
  D.release = function (s) { if (!s) return; s.used = false; s.group.visible = false; };
  /* 預先編譯用的那組：啟動時看得見（著色器跟著一起編譯），之後就收起來 */
  D.update = function () {
    for (var i = 0; i < sets.length; i++) { var s = sets[i]; if (s.warm > 0 && --s.warm === 0 && !s.used) s.group.visible = false; }
  };

  /* ==================================================================== 劇本 */
  var Y = new THREE.Vector3(0, 1, 0), QA = new THREE.Quaternion(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
  var V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
  function vec(a) { return new THREE.Vector3(a[0], a[1], a[2]); }
  /* 第 face 面朝上、字的「上」朝世界的水平方向 U（通常是離開鏡頭的方向，從鏡頭看字才是正的） */
  D.orient = function (face, U, out) {
    var F = FACES[face];
    M1.makeBasis(vec(F.r), vec(F.u), vec(F.n)).transpose();
    M2.makeBasis(V1.crossVectors(U, Y), U, Y).multiply(M1);
    return (out || new THREE.Quaternion()).setFromRotationMatrix(M2);
  };
  /* 第 face 面在姿勢 Q 下的世界方向 */
  D.faceDir = function (face, Q, out) { return (out || new THREE.Vector3()).copy(vec(FACES[face].n)).applyQuaternion(Q); };
  D.adjacent = function (a, b) { var n = FACES[a].n, m = FACES[b].n; return Math.abs(n[0] * m[0] + n[1] * m[1] + n[2] * m[2]) < 0.5; };
  /* 第 face 面朝上、字擺正時，在字左右兩側的兩個面 */
  D.lateral = function (face) { var r = FACES[face].r, out = []; for (var j = 0; j < 6; j++) { var n = FACES[j].n; if (Math.abs(n[0] * r[0] + n[1] * r[1] + n[2] * r[2]) > 0.5) out.push(j); } return out; };

  /* 「繞著貼地的邊翻」的一段：base = 角度 0 時的中心與姿勢，roll = 往哪邊翻；phi(τ) 回傳角度（弧度） */
  function tip(t0, dur, C, Q, roll, h, phi) {
    var A = new THREE.Vector3().crossVectors(Y, roll).normalize();
    var E = C.clone().addScaledVector(roll, h).addScaledVector(Y, -h);
    return { t0: t0, t1: t0 + dur, kind: 'tip', C: C.clone(), Q: Q.clone(), A: A, E: E, phi: phi };
  }
  function tipAt(s, phi, pos, quat) {
    QA.setFromAxisAngle(s.A, phi);
    quat.copy(s.Q).premultiply(QA);
    pos.copy(s.C).sub(s.E).applyQuaternion(QA).add(s.E);
  }
  function back90(C, Q, roll, h, outC, outQ) {             // 往回推一格：中心退 2h、姿勢倒轉 90 度
    var A = V2.crossVectors(Y, roll).normalize();
    QA.setFromAxisAngle(A, -Math.PI / 2);
    outQ.copy(Q).premultiply(QA);
    outC.copy(C).addScaledVector(roll, -2 * h);
  }
  var DEG = Math.PI / 180;
  function air(plan, o, touch) {                            // 空中：拋物線 + 繞著接近滾動軸的方向翻滾，著地的瞬間剛好接上
    var s = plan.segs[0];
    var Ax = new THREE.Vector3().crossVectors(Y, o.roll).normalize();
    var B = Ax.clone().add(new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.6, Math.random() - 0.5).multiplyScalar(0.9)).normalize();
    var seg = { t0: o.t0, t1: o.tT, kind: 'air', from: o.from.clone(), to: new THREE.Vector3(), Qt: new THREE.Quaternion(), B: B, spin: o.spin || 11, apex: o.apex || 3 };
    tipAt(s, touch, seg.to, seg.Qt);
    plan.segs.unshift(seg);
  }
  function finishPlan(die, plan, o) {
    var last = plan.segs[plan.segs.length - 1];
    plan.end = last.t1;
    plan.restPos = new THREE.Vector3(); plan.restQ = new THREE.Quaternion();
    tipAt(last, last.phi(1), plan.restPos, plan.restQ);
    die.h = die.h0 * (o.scale || 1);
    die.mesh.scale.setScalar(o.scale || 1);
    die.u.uScale.value = o.scale || 1;
    die.plan = plan;
    return plan;
  }
  /* 點數骰：o = { from, t0, tT, apex, spin, rest（停的位置）, face, U, roll（水平單位向量，要跟 U 平行或垂直：骰子只能沿著邊翻）, scale }
   * 著地時邊先碰地（已經翻了 38 度），翻完這一格，再整整翻一格，晃兩下停住 */
  D.planRoll = function (die, o) {
    var h = die.h0 * (o.scale || 1), Qf = D.orient(o.face, o.U), Cf = new THREE.Vector3(o.rest.x, h, o.rest.z);
    var C1 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), C0 = new THREE.Vector3(), Q0 = new THREE.Quaternion();
    back90(Cf, Qf, o.roll, h, C1, Q1); back90(C1, Q1, o.roll, h, C0, Q0);
    var t = o.tT, p0 = 38 * DEG, segs = [];
    segs.push(tip(t, 0.13, C0, Q0, o.roll, h, function (k) { return p0 + (90 * DEG - p0) * (0.55 * k + 0.45 * k * k); })); t += 0.13;
    segs.push(tip(t, 0.36, C1, Q1, o.roll, h, function (k) { var x = 2 * k - 1; return 45 * DEG * (1 + 0.35 * x + 0.65 * x * x * x); })); t += 0.36;
    segs.push(tip(t, 0.26, C1, Q1, o.roll, h, function (k) { return (90 - 7 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k) * (1 - k)) * DEG; })); t += 0.26;
    var plan = { segs: segs, ev: [{ t: o.tT, k: 'land' }, { t: o.tT + 0.13, k: 'thud' }, { t: o.tT + 0.49, k: 'thud' }, { t: t, k: 'rest' }] };
    air(plan, o, p0);
    return finishPlan(die, plan, o);
  };
  /* 倍數骰：o 同上，另外 face = 結果那一面、other = 另一個候選面（必須相鄰）、fwd = 結果是不是「翻過去」的那一面、hang = 搖晃幾秒
   * 邊先著地 → 往上翻到快要平衡的角度 → 在 45 度附近前後搖晃 → 倒向結果那一面 → 彈兩下停住 */
  D.planTeeter = function (die, o) {
    var h = die.h0 * (o.scale || 1), Qf = D.orient(o.face, o.U), Cf = new THREE.Vector3(o.rest.x, h, o.rest.z);
    var C0 = Cf.clone(), Q0 = Qf.clone(), roll;
    if (o.fwd) {                                             // 結果在「翻過去」那一面：翻之前朝上的是 other，翻完 other 朝前（+roll）
      roll = D.faceDir(o.other, Qf).setY(0).normalize();
      back90(Cf, Qf, roll, h, C0, Q0);
    } else roll = D.faceDir(o.other, Qf).setY(0).normalize().negate();   // 結果在原本朝上的那一面：other 在背面（-roll），差一點翻上來
    o.roll = roll;
    var t = o.tT, p0 = 14 * DEG, hang = o.hang || 0.7, ph = o.fwd ? Math.PI : 0, segs = [];
    var hangPhi = function (k) { return (44.5 + 1.9 * Math.sin(Math.PI * 2 * 1.75 * k + ph)) * DEG; };
    var pEnd = hangPhi(1), pTo = o.fwd ? 90 * DEG : 0;
    segs.push(tip(t, 0.3, C0, Q0, roll, h, function (k) { return p0 + (44.5 * DEG - p0) * (1 - (1 - k) * (1 - k)); })); t += 0.3;
    segs.push(tip(t, hang, C0, Q0, roll, h, hangPhi)); t += hang;
    segs.push(tip(t, 0.23, C0, Q0, roll, h, function (k) { return pEnd + (pTo - pEnd) * k * k; })); t += 0.23;
    var sg = o.fwd ? -1 : 1;
    segs.push(tip(t, 0.3, C0, Q0, roll, h, function (k) { return pTo + sg * 8 * DEG * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k) * (1 - k); })); t += 0.3;
    var plan = { segs: segs, ev: [{ t: o.tT, k: 'land' }, { t: o.tT + 0.3, k: 'hang' }, { t: o.tT + 0.53 + hang, k: 'thud' }, { t: t, k: 'rest' }], hangT: [o.tT + 0.3, o.tT + 0.3 + hang] };
    air(plan, o, p0);
    return finishPlan(die, plan, o);
  };

  /* 依劇本擺好姿勢；回傳 'wait'（還沒出發）、'air'、'tip'、'rest' */
  D.pose = function (die, t) {
    var plan = die.plan, m = die.mesh;
    if (!plan || t < plan.segs[0].t0) { m.visible = false; return 'wait'; }
    m.visible = true;
    if (t >= plan.end) { m.position.copy(plan.restPos); m.quaternion.copy(plan.restQ); return 'rest'; }
    for (var i = 0; i < plan.segs.length; i++) {
      var s = plan.segs[i];
      if (t >= s.t1) continue;
      var k = (t - s.t0) / (s.t1 - s.t0);
      if (s.kind === 'air') {
        m.position.lerpVectors(s.from, s.to, k); m.position.y += 4 * s.apex * k * (1 - k);
        QA.setFromAxisAngle(s.B, -s.spin * (s.t1 - t));
        m.quaternion.copy(s.Qt).premultiply(QA);
        return 'air';
      }
      tipAt(s, s.phi(k), m.position, m.quaternion);
      return 'tip';
    }
    return 'rest';
  };
})();
