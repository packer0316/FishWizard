/* 寶箱的精細烘焙，在遊戲頁面裡跑（tools/matcap/index.js 送進去，排在 page.js 後面）。
 *
 * 其他雕塑怪是把低面數模型「看起來的樣子」畫進貼圖；寶箱改成每一格貼圖都回到源頭重新算，所以貼圖比低面數模型多出很多細節：
 *   木箱  從 Poly Haven「treasure_chest」（CC0）2K 的顏色、法線、粗糙／金屬原圖取樣（tools/matcap/source）
 *   肉    把這一格推回雕塑原本的曲面（js/creatures/chest.js 的距離場），取真正的法線、顏色、凹處陰影，
 *         再加上雕塑網格放不下的細紋：舌乳頭、牙齦的直紋、血管、牙齒的裂紋、皮膚的疣粒與關節皺褶、虹膜的放射紋
 * 產出兩張圖：
 *   顏色圖  透明度在木箱上 = 金屬（0.25 = 木頭、1 = 鐵；不用 0，存檔時全透明的格子顏色會壞掉）、在肉上 = 自發光（1 = 不發光、0.4 = 最亮）
 *   法線圖  標準的藍色法線圖，透明度 = 粗糙度 */
(function () {
  const SG = window.SG, T = THREE, R = SG.gfx.renderer, mc = window.__mc, N3 = SG.SDF.noise3, F = mc.fine = {};
  const cl = (x, a, b) => x < a ? a : x > b ? b : x, sm = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t, lin = h => SG.lin(h);
  const s2l = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }), l2s = x => x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055, u8 = x => cl(Math.round(x * 255), 0, 255);
  const LIFT = 0.15, HINGE = [0, 0.4205 + LIFT, -0.2571];

  /* ---------- 哪些三角形看得到：箱蓋開四種角度，從四面八方各拍一次，每個三角形畫成自己的編號 ---------- */
  function seen(g) {
    const I = g.index.array, n = I.length / 3, A = g.attributes, S = A.skinIndex.array, W = A.skinWeight.array, lid = SG.CREATURES.chest.model.boneIdx.lid, Z = 900, best = new Float32Array(n);
    const pos = new Float32Array(n * 9), col = new Uint8Array(n * 9), m = new T.ShaderMaterial({ vertexShader: 'attribute vec3 aC; varying vec3 vC; void main(){ vC = aC; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }' });
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { col[t * 9 + k * 3] = (t + 1) & 255; col[t * 9 + k * 3 + 1] = (t + 1) >> 8; }
    const mesh = new T.Mesh(undefined, m), sc = new T.Scene(), cam = new T.OrthographicCamera(-0.95, 0.95, 0.95, -0.95, 0.1, 10), rt = new T.WebGLRenderTarget(Z, Z), px = new Uint8Array(Z * Z * 4), cnt = new Uint32Array(n + 1), keep = R.getRenderTarget(), kc = R.getClearColor(new T.Color()), ka = R.getClearAlpha();
    mesh.frustumCulled = false; sc.add(mesh); R.setClearColor(0, 0);
    for (const open of [0.12, 0.37, 0.8, 1.3, 1.95]) {
      const cs = Math.cos(-open), sn = Math.sin(-open);
      for (let i = 0; i < n * 3; i++) { const v = I[i]; let w = 0; for (let q = 0; q < 4; q++) if (S[v * 4 + q] === lid) w += W[v * 4 + q]; const x = A.position.array[v * 3], y = A.position.array[v * 3 + 1], z = A.position.array[v * 3 + 2], dy = y - HINGE[1], dz = z - HINGE[2]; pos[i * 3] = x; pos[i * 3 + 1] = mix(y, HINGE[1] + dy * cs - dz * sn, w); pos[i * 3 + 2] = mix(z, HINGE[2] + dy * sn + dz * cs, w); }
      const b = new T.BufferGeometry(); b.setAttribute('position', new T.BufferAttribute(pos.slice(), 3)); b.setAttribute('aC', new T.BufferAttribute(col, 3, true)); mesh.geometry.dispose(); mesh.geometry = b;      // 每個姿勢用新的幾何：遊戲關掉了每次繪製的計數，改舊的不會重新上傳
      for (const el of [-0.15, 0.15, 0.45, 0.8, 1.25]) for (let a = 0; a < 16; a++) {
        const y = a / 16 * Math.PI * 2 + el; cam.position.set(Math.sin(y) * Math.cos(el) * 4, 0.45 + Math.sin(el) * 4, Math.cos(y) * Math.cos(el) * 4); cam.lookAt(0, 0.45, 0); cam.updateMatrixWorld();
        R.setRenderTarget(rt); R.clear(); R.render(sc, cam); R.readRenderTargetPixels(rt, 0, 0, Z, Z, px); cnt.fill(0);
        for (let i = 0; i < px.length; i += 4) { const id = px[i] | px[i + 1] << 8; if (id <= n) cnt[id]++; }
        for (let t = 0; t < n; t++) if (cnt[t + 1] > best[t]) best[t] = cnt[t + 1];
      }
    }
    R.setRenderTarget(keep); R.setClearColor(kc, ka); rt.dispose(); mesh.geometry.dispose(); m.dispose();
    return best;
  }

  /* ---------- 雕塑：箱身、箱蓋兩個距離場 ---------- */
  let MODS = null;
  const mods = () => MODS || (MODS = window.__built.filter(m => m.boneIdx.tg1 !== undefined).slice(0, 2).map(M => { M.names = []; for (const k in M.matIdx) M.names[M.matIdx[k]] = k; M.near0 = new Map();
    // 雕塑本身的起伏是給粗網格看的，逐格重算會太粗：舌頭、牙齦、肉收小一點
    M.parts.forEach(p => { const k = { tongue: 0.30, gum: 0.45, flesh: 0.6 }[M.names[p.mat]], d = p.disp; if (k && d) p.disp = (x, y, z) => d(x, y, z) * k; }); return M; }));
  const near = (M, x, y, z) => { const q = 0.02, i = Math.floor(x / q), j = Math.floor(y / q), k = Math.floor(z / q), id = (i + 100) * 40000 + (j + 100) * 200 + k + 100; let c = M.near0.get(id); if (!c) M.near0.set(id, c = M.near((i + 0.5) * q, (j + 0.5) * q, (k + 0.5) * q, 0.115, [])); return c; };
  const boxD = (x, y, z) => { const a = Math.abs(x) - 0.47, b = Math.abs(y - 0.36) - 0.205, c = Math.abs(z) - 0.255; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0); };      // 木箱外殼：只拿來算腿、肚子、舌頭的遮蔽

  /* ---------- 細胞狀花紋：[到最近的點, 到第二近的點, 那個點的亂數] ---------- */
  const W3 = [0, 0, 0], H = (a, b, c) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483647); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };
  function cell(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = 9, b = 9, id = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const h = H(X + i, Y + j, Z + k), dx = X + i + (h & 1023) / 1023 - x, dy = Y + j + (h >>> 10 & 1023) / 1023 - y, dz = Z + k + (h >>> 20 & 1023) / 1023 - z, d = dx * dx + dy * dy + dz * dz; if (d < a) { b = a; a = d; id = h; } else if (d < b) b = d; }
    W3[0] = Math.sqrt(a); W3[1] = Math.sqrt(b); W3[2] = (id >>> 5 & 1023) / 1023; return W3;
  }
  const ridge = (x, y, z) => 1 - Math.abs(N3(x, y, z));
  const vein = (x, y, z, f) => { const w = N3(x * f * 0.6 + 9, y * f * 0.6, z * f * 0.6) * 0.5; return sm(0.90, 0.985, ridge(x * f + w, y * f + w, z * f - w)); };

  const mid = z => { const x = 0.11 + 0.06 * sm(-0.11, 0.37, z); return 0.15 + (x - 0.15) * 1.65; };      // 舌頭中線（同 chest.js 的 tgCol）
  /* ---------- 每種材質的細紋高度（公尺）---------- */
  const KNEE = [0.585, 0.27, 0.25], ANK = [0.67, 0.07, 0.31], HIP = [0.33, 0.18, 0.15];
  /* 腿上的位置：沿著骨頭多遠 → 關節附近一圈圈的皺褶 */
  function fold(x, y, z) {
    const X = Math.abs(x), Z = Math.abs(z), ax = KNEE[0] - HIP[0], ay = KNEE[1] - HIP[1], az = KNEE[2] - HIP[2], bx = ANK[0] - KNEE[0], by = ANK[1] - KNEE[1], bz = ANK[2] - KNEE[2], dx = X - KNEE[0], dy = y - KNEE[1], dz = Z - KNEE[2], la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
    const s = (dx * ax + dy * ay + dz * az) / la, u = (dx * bx + dy * by + dz * bz) / lb, e = Math.hypot(X - ANK[0], y - ANK[1], Z - ANK[2]), n = N3(x * 14, y * 14, z * 14) * 1.6 + N3(x * 40, y * 40, z * 40) * 0.5;
    const k = Math.exp(-(dx * dx + dy * dy + dz * dz) / 0.0085) * (X > 0.4 ? 1 : 0), f = Math.exp(-e * e / 0.0032);
    return k * (Math.abs(Math.sin((u - s) * 95 + n)) - 0.6) + f * (Math.abs(Math.sin(u * 150 + n)) - 0.6);
  }
  const HGT = {
    flesh: (x, y, z) => vein(x, y, z, 10) * 0.0016 + N3(x * 75, y * 75, z * 75) * 0.0008,
    maw: (x, y, z) => vein(x, y, z, 12) * 0.0012 + N3(x * 60, y * 60, z * 60) * 0.0008,
    gum: (x, y, z) => N3(x * 34, y * 10, z * 34) * 0.0026 + N3(x * 85, y * 24, z * 85) * 0.0005,
    tongue: (x, y, z) => { const c = cell(x * 105, y * 105, z * 105), a = 1 - sm(0.05, 0.7, c[0]); return a * (c[2] > 0.88 ? 0.0011 : 0.0006) + N3(x * 16, y * 16, z * 16) * 0.0022 - sm(0.018, 0.0, Math.abs(x - mid(z))) * 0.0045; },
    tooth: (x, y, z) => N3(x * 170, y * 14, z * 170) * 0.0008 - sm(0.955, 0.995, ridge(x * 46, y * 12, z * 46 + 5)) * 0.0011,
    eye: () => 0, pupil: () => 0,
    hide: (x, y, z) => { const c = cell(x * 50, y * 50, z * 50), a = sm(0.02, 0.26, c[1] - c[0]), d = 1 - c[0], e = c[2] > 0.8 ? 1.5 : 1, f = cell(x * 125, y * 125, z * 125), b = sm(0.02, 0.3, f[1] - f[0]); return a * (0.0017 + d * 0.0021 * e) + b * 0.0007 + fold(x, y, z) * 0.0042 + N3(x * 18, y * 18, z * 18) * 0.002; },
    claw: (x, y, z) => N3(x * 130, y * 40, z * 130) * 0.0012,
    gold: (x, y, z) => N3(x * 90, y * 90, z * 90) * 0.0007
  };

  /* ---------- 每種材質的顏色與粗糙。c = 雕塑給的底色 → 改寫 c、回傳粗糙度 ---------- */
  const C1 = lin(0xb8898a), C2 = lin(0x2a070d), PLAQ = lin(0x5a3a1c), CRACK = lin(0x2c1a0e), HI = lin(0x7a5c46), LO = lin(0x150d0a), HORN = lin(0x6b5840), SORE = lin(0x5a2a24), SORE2 = lin(0x9c2430);
  const to = (c, d, t) => { for (let i = 0; i < 3; i++) c[i] += (d[i] - c[i]) * t; }, mul = (c, k) => { c[0] *= k; c[1] *= k; c[2] *= k; };
  const LOOK = {
    flesh: (x, y, z, c) => { const v = vein(x, y, z, 10), n = N3(x * 24, y * 24, z * 24); mul(c, 1.15 + n * 0.35); to(c, C2, v * 0.65); return 0.34 + n * 0.10; },
    maw: (x, y, z, c) => { const v = vein(x, y, z, 12), n = N3(x * 20, y * 20, z * 20); mul(c, 1.1 + n * 0.4); to(c, C2, v * 0.5); return 0.36 + n * 0.10; },
    gum: (x, y, z, c) => { const s = N3(x * 34, y * 10, z * 34), n = N3(x * 9, y * 9, z * 9), v = vein(x, y, z, 17); mul(c, 1.0 + s * 0.22 + n * 0.22); to(c, C1, sm(0.1, 0.8, s) * 0.16); to(c, C2, v * 0.38); return 0.29 + 0.07 * n; },
    tongue: (x, y, z, c) => { const p = cell(x * 105, y * 105, z * 105), a = 1 - sm(0.05, 0.7, p[0]), n = N3(x * 9, y * 9, z * 9), v = vein(x, y, z, 13), e = sm(0.03, 0.075, Math.abs(x - mid(z))); mul(c, 0.90 + a * 0.16 + n * 0.16 + e * 0.12); if (p[2] > 0.88) to(c, SORE2, a * 0.35); to(c, C2, v * 0.22); return 0.31 + n * 0.07; },
    tooth: (x, y, z, c) => { const t = sm(0.42, 0.74, c[2] / Math.max(c[0], 1e-4)), s = N3(x * 170, y * 14, z * 170), k = sm(0.955, 0.995, ridge(x * 46, y * 12, z * 46 + 5)), n = N3(x * 34, y * 26, z * 34); mul(c, 1.02 - 0.16 * Math.max(0, s)); to(c, PLAQ, (1 - t) * (0.55 + 0.35 * n)); to(c, CRACK, k * 0.55); return mix(0.42, 0.26, t) + 0.05 * s; },
    hide: (x, y, z, c) => { const p = cell(x * 50, y * 50, z * 50), e = sm(0.02, 0.24, p[1] - p[0]), r = p[2], q = cell(x * 125, y * 125, z * 125), b = sm(0.02, 0.3, q[1] - q[0]), n = N3(x * 8, y * 8, z * 8), f = fold(x, y, z); mul(c, 0.98 + r * 0.26 + n * 0.28); to(c, HI, e * (0.20 + 0.12 * r) * (1 - p[0]) * 1.4); to(c, SORE, sm(0.2, 0.7, n) * 0.35); to(c, LO, (1 - e) * 0.52 + (1 - b) * 0.14); if (f < 0) mul(c, 1 + f * 0.9); return mix(0.78, 0.46, e) + 0.06 * n; },
    claw: (x, y, z, c) => { const s = N3(x * 130, y * 40, z * 130); to(c, HORN, 0.25 + 0.35 * Math.max(0, s)); return 0.30 + 0.08 * s; },
    gold: (x, y, z, c) => { const n = N3(x * 45, y * 45, z * 45); mul(c, 0.85 + 0.25 * n); return 0.30 + 0.12 * Math.max(0, n); }
  };
  /* 眼珠：琥珀色，外圈一道深色的邊，往瞳孔收的放射紋 */
  const ED = [0, 0.447, 0.894];
  function eye(M, x, y, z, c) {
    const s = x < 0 ? -1 : 1, dx = x - s * 0.2, dy = y - (0.427 + 0.02 + LIFT), dz = z + 0.04, al = dx * ED[0] + dy * ED[1] + dz * ED[2], u = dx, v = dy * ED[2] - dz * ED[1], rr = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - al * al)) / 0.031, an = Math.atan2(v, u);
    const f = N3(Math.cos(an) * 7, Math.sin(an) * 7, rr * 1.2) * 0.5 + N3(Math.cos(an) * 16, Math.sin(an) * 16, rr * 2.5) * 0.5, k = sm(0.55, 0.9, rr), b = 0.80 + 0.55 * f, h = v / 0.031, slit = al < 0 ? 0 : sm(1.0, 0.55, Math.abs(u) / 0.031 / Math.max(0.02, 0.26 * (1 - h * h / 0.62)));
    c[0] = mix(0.95, 0.10, k) * b; c[1] = mix(mix(0.50, 0.30, sm(0.15, 0.6, rr)), 0.015, k) * b * (0.9 + 0.35 * f); c[2] = mix(0.05, 0.004, k) * b; for (let i = 0; i < 3; i++) c[i] *= 1 - 0.985 * slit;
    return al < 0 ? 0.3 : 1.2;
  }

  const g = [0, 0, 0], q = [0, 0, 0], E = 0.0011;
  function grad(M, x, y, z) {
    const a = M.dist(x + E, y - E, z - E), b = M.dist(x - E, y - E, z + E), c = M.dist(x - E, y + E, z - E), d = M.dist(x + E, y + E, z + E), dx = a - b - c + d, dy = -a - b + c + d, dz = -a + b - c + d, l = Math.hypot(dx, dy, dz) || 1;
    g[0] = dx / l; g[1] = dy / l; g[2] = dz / l; return (a + b + c + d) / 4;
  }
  /* 一格肉。P、N = 低面數模型上的位置與法線；out = [顏色 3, 法線 3, 粗糙, 自發光倍率, 自發光色 3] */
  const wt = new Float32Array(12), cs = Array.from({ length: 12 }, () => [0, 0, 0]);
  function meat(M, P, N, out) {
    let x = P[0], y = P[1], z = P[2]; M.cand = near(M, x, y, z);
    for (let i = 0; i < 4; i++) { const d = grad(M, x, y, z), s = cl(d, -0.008, 0.008); x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; }
    if (Math.hypot(x - P[0], y - P[1], z - P[2]) > 0.03) { x = P[0]; y = P[1]; z = P[2]; }
    grad(M, x, y, z);
    if (g[0] * N[0] + g[1] * N[1] + g[2] * N[2] < 0.1) { g[0] = N[0]; g[1] = N[1]; g[2] = N[2]; }
    const nx = g[0], ny = g[1], nz = g[2];
    // 材質的比重
    const L = M.cand; let dm = 1e9; wt.fill(0);
    const D = []; for (const i of L) { const p = M.parts[i]; if (p.mat < 0) { D.push(9); continue; } let d = p.prim.d(x, y, z); if (p.disp) d -= p.disp(x, y, z); d = Math.abs(d); D.push(d); if (d < dm) dm = d; }
    let ws = 0; for (const c of cs) c[0] = c[1] = c[2] = 0;
    L.forEach((i, j) => { const w = Math.exp(-(D[j] - dm) / 0.0016); if (w < 0.004 || D[j] === 9) return; const p = M.parts[i], m = p.mat, C = p.color ? (p.color(x, y, z, q), q) : M.mats[m].color; wt[m] += w; ws += w; for (let k = 0; k < 3; k++) cs[m][k] += C[k] * w; });
    // 凹處陰影：大範圍（跟原本一樣 7 公分）與貼著表面的小縫
    const outer = wt[M.matIdx.hide] + wt[M.matIdx.claw] > ws * 0.5 || (wt[M.matIdx.tongue] > ws * 0.5 && z > 0.27); let o1 = 0, o2 = 0;
    for (let s = 1; s <= 4; s++) { const t = 0.0175 * s; let d = M.dist(x + nx * t, y + ny * t, z + nz * t); if (outer) d = Math.min(d, boxD(x + nx * t, y + ny * t, z + nz * t)); o1 += (t - Math.max(d, 0)) / t / s; }
    for (let s = 1; s <= 2; s++) { const t = 0.006 * s, d = M.dist(x + nx * t, y + ny * t, z + nz * t); o2 += (t - Math.max(d, 0)) / t / 2; }
    let ao = Math.max(0.10, 1 - 1.25 * o1 / 2.0833), as = Math.max(0.25, 1 - 0.9 * Math.max(0, o2));
    if (outer) ao *= mix(1, 0.45, sm(0.19, 0.15, y) * sm(0.05, -0.08, Math.max(Math.abs(x) - 0.47, Math.abs(z) - 0.26)));       // 箱底下面照不到光
    // 細紋與顏色
    let hx = 0, hy = 0, hz = 0, ro = 0, em = 0; const c = [0, 0, 0], ec = [0, 0, 0];
    for (let m = 0; m < M.names.length; m++) {
      const w = wt[m] / ws; if (w < 0.01) continue; const nm = M.names[m], h = HGT[nm], C = cs[m].map(v => v / wt[m]); let r = 0.1;
      if (nm === 'eye' || nm === 'pupil') { const e = eye(M, x, y, z, C); em += w * e; for (let k = 0; k < 3; k++) ec[k] += C[k] * w * e; r = 0.14; }
      else {
        r = LOOK[nm](x, y, z, C); const a = h(x + E, y - E, z - E), b = h(x - E, y - E, z + E), d = h(x - E, y + E, z - E), f = h(x + E, y + E, z + E), k = w / (4 * E); hx += (a - b - d + f) * k; hy += (-a - b + d + f) * k; hz += (-a + b - d + f) * k; }
      ro += r * w; for (let k = 0; k < 3; k++) c[k] += C[k] * w;
    }
    const dn = hx * nx + hy * ny + hz * nz; let gx = hx - dn * nx, gy = hy - dn * ny, gz = hz - dn * nz; const gl = Math.hypot(gx, gy, gz), lim = gl > 0.9 ? 0.9 / gl : 1;
    let ax = nx - gx * lim, ay = ny - gy * lim, az = nz - gz * lim; const l = Math.hypot(ax, ay, az), oc = mix(1, ao, 0.88) * mix(1, as, 0.55);
    for (let k = 0; k < 3; k++) { out[k] = Math.max(0, c[k]) * oc; out[8 + k] = ec[k]; }
    out[3] = ax / l; out[4] = ay / l; out[5] = az / l; out[6] = mix(cl(ro, 0.1, 0.95), 0.85, (1 - oc) * 0.6); out[7] = em;
  }

  /* ---------- 木箱：原圖取樣 ---------- */
  let IMG = null;
  F.images = async function (urls) {
    IMG = {}; for (const k in urls) { const im = new Image(); im.src = urls[k]; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { colorSpace: 'srgb' }); x.drawImage(im, 0, 0); IMG[k] = { w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data }; if (k === 'diff') { const s = document.createElement('canvas'); s.width = s.height = 128; const y = s.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(im, 0, 0, 128, 128); IMG.soft = { w: 128, h: 128, d: y.getImageData(0, 0, 128, 128).data }; } } return 1; };
  function tap(m, u, v, out, srgb) {
    const X = u * m.w - 0.5, Y = v * m.h - 0.5, x = Math.floor(X), y = Math.floor(Y), a = X - x, b = Y - y;
    out[0] = out[1] = out[2] = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const w = (i ? a : 1 - a) * (j ? b : 1 - b), o = (cl(y + j, 0, m.h - 1) * m.w + cl(x + i, 0, m.w - 1)) * 4; for (let k = 0; k < 3; k++) out[k] += w * (srgb ? s2l[m.d[o + k]] : m.d[o + k] / 255); }
  }
  const t0 = [0, 0, 0], t1 = [0, 0, 0], t2 = [0, 0, 0], t3 = [0, 0, 0];
  function wood(uv, P, N, fr, out) {
    tap(IMG.diff, uv[0], uv[1], t0, true); tap(IMG.nor, uv[0], uv[1], t1); tap(IMG.arm, uv[0], uv[1], t2); tap(IMG.soft, uv[0], uv[1], t3, true);
    const me = t2[2], x = (t1[0] * 2 - 1), y = -(t1[1] * 2 - 1), nz = Math.max(0.2, t1[2] * 2 - 1), k = mix(1.6, 1.05, me);        // 木紋的凹凸加強，金屬少一點
    let a = N[0] * nz + (fr[0] * x + fr[3] * y) * k, b = N[1] * nz + (fr[1] * x + fr[4] * y) * k, c = N[2] * nz + (fr[2] * x + fr[5] * y) * k; const l = Math.hypot(a, b, c) || 1;
    const L = v => v[0] * 0.3 + v[1] * 0.6 + v[2] * 0.1, r = L(t0) / Math.max(L(t3), 1e-4), con = Math.pow(cl(r, 0.25, 1.35), mix(0.6, 0.35, me)) / Math.max(1, Math.pow(r / 1.35, 0.8)), ao = mix(1, t2[0], 0.75), cav = mix(1, sm(0.72, 1.0, nz), 0.35);
    // 木頭：深一點的老橡木色，凹縫更暗；鐵件：洗亮一點，生鏽的地方保留橘褐色
    // 遠看才有的大塊變化：每片木板深淺不同、手摸得到的地方磨亮、靠近地面與四個邊角積灰變暗
    const X = Math.abs(P[0]), Y = P[1] - LIFT, big = N3(P[0] * 3.1 + 4, P[1] * 9, P[2] * 9) * 0.22 + N3(P[0] * 9, P[1] * 21, P[2] * 21) * 0.12, dirt = mix(0.52, 1, sm(0.0, 0.17, Y)) * mix(0.66, 1, sm(0.485, 0.36, X)), warm = cl(0.5 + big * 1.6, 0, 1), mac = mix((1 + big) * dirt, 1, me);
    const G = [mix(mix(0.62, 0.86, warm), 1.45, me), mix(mix(0.52, 0.70, warm), 1.42, me), mix(mix(0.49, 0.56, warm), 1.42, me)];
    for (let i = 0; i < 3; i++) out[i] = t0[i] * con * ao * cav * G[i] * mac;
    out[3] = a / l; out[4] = b / l; out[5] = c / l; out[6] = cl(mix(t2[1] * 0.88, t2[1] * 0.80, me), 0.26, 0.95); out[7] = 0; out[8] = cl(me, 0, 1);
  }

  /* ---------- 分組：0 木箱、1 看不到的、2 肉、3 牙齒、4 只露出一小部分的或箱底（箱子內壁）、5 眼睛、6 木箱的背後 ---------- */
  F.groups = function () {
    const geo = SG.CREATURES.chest.model.geometry, I = geo.index.array, A = geo.attributes, n = I.length / 3, s = seen(geo), G = mc.grp = new Uint8Array(n), sum = [0, 0, 0, 0, 0, 0, 0], PX = 900 / 1.9;
    const M = mods(), low = SG.CREATURES.chest.model.stats.lower;
    for (let t = 0; t < n; t++) {
      const v = [0, 1, 2].map(k => I[t * 3 + k]), box = A.aD.array[v[0] * 4 + 3] > 1.5; let k = box ? 0 : 2;
      if (!box) { const p = [0, 1, 2].map(c => (A.position.array[v[0] * 3 + c] + A.position.array[v[1] * 3 + c] + A.position.array[v[2] * 3 + c]) / 3), m = M[t < low ? 0 : 1]; let b = 9, w = ''; for (const q of m.parts) { if (q.mat < 0) continue; const d = Math.abs(q.prim.d(p[0], p[1], p[2])); if (d < b) { b = d; w = m.names[q.mat]; } } if (/tooth|claw|gold/.test(w)) k = 3; if (/eye|pupil/.test(w)) k = 5; }
      const P = A.position.array, e = [0, 1, 2].map(c => P[v[1] * 3 + c] - P[v[0] * 3 + c]), f = [0, 1, 2].map(c => P[v[2] * 3 + c] - P[v[0] * 3 + c]), X = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], ar = Math.hypot(X[0], X[1], X[2]) / 2 * PX * PX;
      if (s[t] < 2) k = 1; else if (box && (s[t] < ar * 0.3 || -X[1] / 2 * PX * PX > ar * 0.9)) k = 4; else if (box && -X[2] / 2 * PX * PX > ar * 0.8) k = 6;
      G[t] = k; sum[k]++;
    }
    return '木箱 ' + sum[0] + '、看不到 ' + sum[1] + '、肉 ' + sum[2] + '、牙 ' + sum[3] + '、次要 ' + sum[4] + '、眼睛 ' + sum[5];
  };

  /* ---------- 烘 ---------- */
  F.bake = function (key, r) {
    const Q = 13, N = r.size, f = r.ss || 2, S = N * f, L = mc.lay[key], geo = SG.CREATURES[key].model.geometry, A = geo.attributes, D = L.draw, n = D.length / 3, low = SG.CREATURES[key].model.stats.lower, M = mods();
    const nLow = Math.max.apply(null, Array.from(geo.index.array.subarray(0, low * 3))) + 1, at = (a, v, k) => [0, 1, 2].slice(0, k).map(c => a.array[v * a.itemSize + c]), sub = (a, b) => a.map((x, i) => x - b[i]), X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const pos = new Float32Array(n * 9), nor = new Float32Array(n * 9), uv = new Float32Array(n * 6), ext = new Float32Array(n * 9), tris = [];
    for (let t = 0; t < n; t++) {
      const w = [0, 1, 2].map(k => D[t * 3 + k]), v = w.map(i => L.map[i]), kind = A.aD.array[v[0] * 4 + 3], box = kind > 1.5, p = v.map(i => at(A.position, i, 3)), a = w.map(i => [L.uv[i * 2], L.uv[i * 2 + 1]]), b = v.map(i => at(A.aM, i, 2));
      v.forEach((i, k) => { const s = kind > 2.5 ? -1 : 1; for (let c = 0; c < 3; c++) { pos[t * 9 + k * 3 + c] = p[k][c]; nor[t * 9 + k * 3 + c] = A.normal.array[i * 3 + c] * s; } uv[t * 6 + k * 2] = a[k][0]; uv[t * 6 + k * 2 + 1] = a[k][1]; ext[t * 9 + k * 3] = box ? b[k][0] : 0; ext[t * 9 + k * 3 + 1] = box ? b[k][1] : 0; ext[t * 9 + k * 3 + 2] = t; });
      const e1 = sub(p[1], p[0]), e2 = sub(p[2], p[0]); tris.push({ box, m: v[0] < nLow ? 0 : 1, e1, e2, a: [a[1][0] - a[0][0], a[1][1] - a[0][1], a[2][0] - a[0][0], a[2][1] - a[0][1]], b: [b[1][0] - b[0][0], b[1][1] - b[0][1], b[2][0] - b[0][0], b[2][1] - b[0][1]] });
    }
    const G = new T.BufferGeometry(); [['position', pos, 3], ['aN', nor, 3], ['aBuv', uv, 2], ['aX', ext, 3]].forEach(o => G.setAttribute(o[0], new T.BufferAttribute(o[1], o[2])));
    const shot = what => { const m = new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, vertexShader: 'attribute vec3 aN, aX; attribute vec2 aBuv; varying vec3 v; void main(){ v = ' + what + '; gl_Position = vec4(aBuv * 2.0 - 1.0, 0.0, 1.0); }', fragmentShader: 'varying vec3 v; void main(){ gl_FragColor = vec4(v, 1.0); }' }), mesh = new T.Mesh(G, m), sc = new T.Scene(), rt = new T.WebGLRenderTarget(S, S, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false }), k = R.getRenderTarget(), kc = R.getClearColor(new T.Color()), ka = R.getClearAlpha(), px = new Float32Array(S * S * 4); m.blending = T.NoBlending; mesh.frustumCulled = false; sc.add(mesh); R.setClearColor(0, 0); R.setRenderTarget(rt); R.clear(); R.render(sc, new T.Camera()); R.readRenderTargetPixels(rt, 0, 0, S, S, px); R.setRenderTarget(k); R.setClearColor(kc, ka); rt.dispose(); m.dispose(); return px; };
    const pP = shot('position'), pN = shot('aN'), pX = shot('aX'), out = new Float32Array(11), acc = new Float32Array(N * N * Q), cnt = new Float32Array(N * N), T0 = performance.now(), p = [0, 0, 0], nn = [0, 0, 0], fr = [0, 0, 0, 0, 0, 0], ff = [0, 0, 0, 0, 0, 0];
    /* 切線方向：跟遊戲裡的著色器同一套算法（法線 × 位置對貼圖座標的變化），這樣解回來才會一樣 */
    const frame = (t, d, o) => { const a = X(t.e2, nn), b = X(nn, t.e1); let tt = 0, bb = 0; for (let c = 0; c < 3; c++) { o[c] = a[c] * d[0] + b[c] * d[2]; o[c + 3] = a[c] * d[1] + b[c] * d[3]; tt += o[c] * o[c]; bb += o[c + 3] * o[c + 3]; } const k = 1 / Math.sqrt(Math.max(tt, bb, 1e-20)); for (let c = 0; c < 6; c++) o[c] *= k; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4; if (pP[i + 3] < 0.5) continue;
      const t = tris[Math.round(pX[i + 2])]; let l = Math.hypot(pN[i], pN[i + 1], pN[i + 2]) || 1; for (let c = 0; c < 3; c++) { p[c] = pP[i + c]; nn[c] = pN[i + c] / l; }
      out.fill(0);
      if (t.box) { frame(t, t.b, fr); wood([pX[i], pX[i + 1]], p, nn, fr, out); } else meat(M[t.m], p, nn, out);
      frame(t, t.a, ff); let tt = 0, bb = 0, tb = 0, nt = 0, nb = 0, z = 0; for (let c = 0; c < 3; c++) { tt += ff[c] * ff[c]; bb += ff[c + 3] * ff[c + 3]; tb += ff[c] * ff[c + 3]; nt += out[3 + c] * ff[c]; nb += out[3 + c] * ff[c + 3]; z += out[3 + c] * nn[c]; }
      const dt = Math.max(tt * bb - tb * tb, 1e-6), a = (nt * bb - nb * tb) / dt, b = (nb * tt - nt * tb) / dt; z = Math.max(z, 0.12); l = Math.hypot(a, b, z);
      const o = (y / f | 0) * N + (x / f | 0), q = o * Q; cnt[o]++; acc[q] += out[0]; acc[q + 1] += out[1]; acc[q + 2] += out[2]; acc[q + 3] += a / l; acc[q + 4] += b / l; acc[q + 5] += z / l; acc[q + 6] += out[6];
      if (t.box) { acc[q + 7] += out[8]; acc[q + 12]++; } else { acc[q + 8] += out[8]; acc[q + 9] += out[9]; acc[q + 10] += out[10]; }
    }
    for (let o = 0; o < N * N; o++) if (cnt[o]) for (let c = 0; c < Q; c++) acc[o * Q + c] /= cnt[o];
    // 顏色圖的透明度：木箱 = 金屬；肉 = 自發光（同 page.js 的 finish）
    let K = 0; const gl = new Float32Array(N * N), xx = new Float32Array(N * N);
    for (let o = 0; o < N * N; o++) { const q = o * Q, e = Math.max(acc[q + 8], acc[q + 9], acc[q + 10]); if (e < 0.004) continue; xx[o] = cl(Math.max(acc[q], acc[q + 1], acc[q + 2]), 0.25, 1); gl[o] = e / xx[o]; const w = Math.min(1, e / 0.03); for (let c = 0; c < 3; c++) acc[q + c] += (acc[q + 8 + c] / e * xx[o] - acc[q + c]) * w; K = Math.max(K, gl[o]); }
    for (let o = 0; o < N * N; o++) acc[o * Q + 11] = acc[o * Q + 12] > 0.5 ? 0.25 + 0.75 * acc[o * Q + 7] : gl[o] ? 1 - 0.6 * Math.pow(gl[o] / K, 1 / 2.2) : 1;
    mc.grow(acc, cnt, N, Q);
    const col = new Uint8Array(N * N * 4), nm = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, o = (N - 1 - y) * N + x, q = i * Q, v = [acc[q + 3], acc[q + 4], acc[q + 5]], l = Math.hypot(v[0], v[1], v[2]) || 1, ro = acc[q + 6], sp = Math.min(1, 2 * (1 - l) / l);
      for (let c = 0; c < 3; c++) { col[o * 4 + c] = u8(l2s(Math.max(0, acc[q + c]))); nm[o * 4 + c] = u8(v[c] / l * 0.5 + 0.5); }
      col[o * 4 + 3] = u8(acc[q + 11]);
      nm[o * 4 + 3] = u8(cl(Math.pow(ro * ro * ro * ro + sp, 0.25), 0.05, 1));       // 太細、縮小時被平均掉的起伏 → 反光變霧
    }
    const vert = new Uint8Array(L.map.length * 4); L.map.forEach((v, i) => { vert[i * 4] = u8(A.aM.array[v * 4]); vert[i * 4 + 1] = A.aD.array[v * 4 + 3] > 1.5 ? 0 : u8(A.aM.array[v * 4 + 1]); vert[i * 4 + 2] = 255; });
    return { map: mc.b64(col), nmap: mc.b64(nm), vert: mc.b64(vert), glowK: K, note: ((performance.now() - T0) / 1000).toFixed(0) + ' 秒' };
  };
})();
1;
