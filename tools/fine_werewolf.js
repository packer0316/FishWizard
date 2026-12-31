/* 月夜狼人的精細貼圖：從最早的 2048 原圖重新烘一次（之前的一張只有 384×432，近看毛都糊了）。
 *
 *   node tools/fine_werewolf.js [輸出檔]      不寫 = assets/models/werewolf/Werewolf_v4.glb
 *
 * 外形、骨架、面數、頂點色都不變，只換貼圖座標和貼圖：
 *   形狀     tools/original_assets/models/werewolf/Werewolf_v4.glb（減面後的模型，只拿形狀；不要刪）
 *   原圖     git 裡最早的 Werewolf_v1.glb：毛色、毛流的凹凸、粗糙與凹處陰影，各 2048×2048
 *   攤平     原本的貼圖座標切得很碎，六成空間是空的，所以重新攤一次；頭放大 HEAD 倍，臉才夠清楚
 *   顏色圖   毛色 × 凹處陰影 × 毛流的明暗；眼睛、白色塊（單色的零件用）排在最下面一條
 *   法線圖   毛流的凹凸，光球圖照它查（js/matcap.js），毛才有光澤
 * 直接做成要用的大小（兩張圖約 12 MB 顯示卡記憶體），不經過 tools/shrink_textures.js。重做之後要改 js/preload.js 的大小、重拍頭像。 */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { pathToFileURL } = require('url'), sharp = require('sharp');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2] || path.join(ROOT, 'assets/models/werewolf/Werewolf_v4.glb');
const AREA = 1024 * 1024, STRIP = 96, SS = 3, HEAD = 1.55, EYE = [176, 88], PAD = 3;
const LOOK = { cavity: 0.55, top: 0.25, ao: 0.68, bump: 1.04 };

const ARR = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function open(b) {
  const n = b.readUInt32LE(12), J = JSON.parse(b.toString('utf8', 20, 20 + n)), bin = b.subarray(28 + n);
  const read = i => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], T = ARR[a.componentType], k = N[a.type], w = k * T.BYTES_PER_ELEMENT, st = v.byteStride || w, o = (v.byteOffset || 0) + (a.byteOffset || 0), r = Buffer.alloc(a.count * w); for (let q = 0; q < a.count; q++) bin.copy(r, q * w, o + q * st, o + q * st + w); return new T(r.buffer.slice(r.byteOffset, r.byteOffset + r.length)); };
  return { J, read, blob: i => { const v = J.bufferViews[J.images[i].bufferView]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); } };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }), toS = c => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const raw = async s => { const r = await s.removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: r.data, w: r.info.width, h: r.info.height }; };
/* 三角形每一邊的貼圖方向：u、v 增加時在空間裡往哪裡走 */
function frame(p, t) { const e = sub(p[1], p[0]), f = sub(p[2], p[0]), a = t[1][0] - t[0][0], b = t[1][1] - t[0][1], c = t[2][0] - t[0][0], d = t[2][1] - t[0][1], q = a * d - b * c; if (Math.abs(q) < 1e-14) return null; return { u: [0, 1, 2].map(k => (e[k] * d - f[k] * b) / q), v: [0, 1, 2].map(k => (f[k] * a - e[k] * c) / q) }; }

/* 毛流的凹凸程度：法線往外散開 = 凸起、往內收 = 凹下去，粗細兩種加起來 */
async function relief(buf, w, h) {
  const out = new Float32Array(w * h);
  for (const [r, k] of [[1, 1], [2.2, 1.6], [4.5, 2.6]]) { const { data: d } = await sharp(buf).removeAlpha().blur(r).raw().toBuffer({ resolveWithObject: true }); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X0 = y * w + Math.max(0, x - 1), X1 = y * w + Math.min(w - 1, x + 1), Y0 = Math.max(0, y - 1) * w + x, Y1 = Math.min(h - 1, y + 1) * w + x; out[y * w + x] += k * ((d[X1 * 3] - d[X0 * 3]) - (d[Y1 * 3 + 1] - d[Y0 * 3 + 1])) / 255; } }
  return out;
}

(async () => {
  const g = open(fs.readFileSync(path.join(__dirname, 'original_assets/models/werewolf/Werewolf_v4.glb'))), old = open(execFileSync('git', ['show', 'b1b1185:assets/models/werewolf/Werewolf_v1.glb'], { cwd: ROOT, maxBuffer: 1 << 28 })), J = g.J;
  const image = n => old.blob(old.J.textures.find(t => t.name === n).source), COL = await raw(sharp(image('DarkWalnut'))), NOR = await raw(sharp(image('FurFlow'))), ORM = await raw(sharp(image('Weathering'))), REL = await relief(image('FurFlow'), NOR.w, NOR.h), TINT = old.J.materials.find(m => m.name === 'CoffeePelt').pbrMetallicRoughness.baseColorFactor;
  const boxH = 576;                                         // V4 的圖是 512×576，毛在上面的 512×512

  /* 重新攤平：頭那幾根骨頭的頂點先放大，分到的格子就比較多 */
  const prims = J.meshes.flatMap(m => m.primitives), big = prims.filter(p => J.materials[p.material].name === 'CoffeePelt' && J.accessors[p.indices].count > 600), bones = J.skins[0].joints.map(i => J.nodes[i].name), HEADS = ['Head', 'Jaw', 'Ear_L', 'Ear_R'].map(n => bones.indexOf(n));
  const ibm = g.read(J.skins[0].inverseBindMatrices).subarray(HEADS[0] * 16, HEADS[0] * 16 + 16), PIV = [0, 1, 2].map(c => -(ibm[c * 4] * ibm[12] + ibm[c * 4 + 1] * ibm[13] + ibm[c * 4 + 2] * ibm[14]) / (ibm[0] ** 2 + ibm[1] ** 2 + ibm[2] ** 2));
  const W = await import(pathToFileURL(path.join(__dirname, 'slim_worlds/node_modules/watlas/dist/watlas.js'))); await W.Initialize();
  const atlas = new W.Atlas(), src = big.map(p => { const a = p.attributes, s = {}; for (const k in a) s[k] = g.read(a[k]); s.ix = Uint32Array.from(g.read(p.indices)); s.n = s.POSITION.length / 3; return s; });
  /* 舊的接縫把同一個位置拆成好幾個頂點，先併起來再攤，才不會沿著舊接縫切碎 */
  for (const s of src) {
    const P = Float32Array.from(s.POSITION); for (let i = 0; i < s.n; i++) { let w = 0; for (let k = 0; k < 4; k++) if (HEADS.includes(s.JOINTS_0[i * 4 + k])) w += s.WEIGHTS_0[i * 4 + k]; for (let c = 0; c < 3; c++) P[i * 3 + c] = 1000 * (P[i * 3 + c] + (P[i * 3 + c] - PIV[c]) * (HEAD - 1) * w); }
    const at = new Map(), Q = [], id = []; for (let i = 0; i < s.n; i++) { const k = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 10)).join(); if (!at.has(k)) { at.set(k, Q.length / 3); Q.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } id.push(at.get(k)); }
    s.flat = s.ix.filter((_, i) => { const t = i - i % 3, a = id[s.ix[t]], b = id[s.ix[t + 1]], c = id[s.ix[t + 2]]; return a !== b && b !== c && a !== c; });
    atlas.addMesh({ vertexPositionData: new Float32Array(Q), vertexCount: Q.length / 3, vertexPositionStride: 12, indexData: s.flat.map(i => id[i]), indexCount: s.flat.length });
  }
  atlas.generate({ normalDeviationWeight: 0.4, roundnessWeight: 0.01, straightnessWeight: 2, normalSeamWeight: 0, maxCost: 40, maxIterations: 8 }, { resolution: 0, padding: PAD, bilinear: true, bruteForce: true, texelsPerUnit: 0.26, blockAlign: false });
  if (atlas.atlasCount !== 1) throw Error('貼圖超過一張');
  const use = new Float32Array(1); atlas.getUtilization(use); console.log(`攤平：${atlas.chartCount} 塊，用掉 ${(use[0] * 100).toFixed(0)}% 的 ${atlas.width}×${atlas.height}`);
  const K = Math.sqrt(AREA / atlas.width / atlas.height), SIZE = Math.ceil(atlas.width * K / 4) * 4, BODY = Math.ceil(atlas.height * K / 4) * 4, H = BODY + STRIP;
  src.forEach((s, m) => { const q = atlas.getMesh(m), ix = new Uint32Array(q.indexCount), had = new Map(), px = []; q.getIndexArray(ix); s.from = []; s.ix2 = new Uint32Array(ix.length);
    if (ix.length !== s.flat.length) throw Error('面數對不上');
    /* 每個角記得原本是哪個頂點：法線、權重、顏色都一樣的才共用 */
    const key = i => ['NORMAL', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0', 'TEXCOORD_0'].map(k => { const w = s[k].length / s.n; return Array.from(s[k].subarray(i * w, i * w + w), x => k === 'TEXCOORD_0' ? '' : Math.round(x * 1000)); }).join('|');
    ix.forEach((v, i) => { const o = s.flat[i], k = v + '/' + key(o); if (!had.has(k)) { const w = q.getVertex(v); had.set(k, s.from.length); s.from.push(o); px.push(w.uv[0] * K, w.uv[1] * K); } s.ix2[i] = had.get(k); }); s.px = Float32Array.from(px); });

  /* 烘：每格 SS×SS 個取樣點，換算回原本的貼圖座標去讀 2048 原圖 */
  const n = SIZE * H, sumC = new Float64Array(n * 3), sumN = new Float64Array(n * 3), hit = new Uint32Array(n); let area = 0, uvA = 0;
  const bil = (t, u, v, k, f) => { const x = u * t.w - 0.5, y = v * t.h - 0.5, X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, at = (i, j) => { const e = t.d[(clamp(Y + j, 0, t.h - 1) * t.w + clamp(X + i, 0, t.w - 1)) * 3 + k]; return f ? f[e] : e; }; return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b; };
  for (const s of src) for (let t = 0; t < s.ix2.length; t += 3) {
    const V = [0, 1, 2].map(k => s.ix2[t + k]), F = [0, 1, 2].map(k => s.flat[t + k]), p = F.map(i => Array.from(s.POSITION.subarray(i * 3, i * 3 + 3))), nn = F.map(i => Array.from(s.NORMAL.subarray(i * 3, i * 3 + 3))), ou = F.map(i => [s.TEXCOORD_0[i * 2], s.TEXCOORD_0[i * 2 + 1] * boxH / 512]), nu = V.map(i => [s.px[i * 2], s.px[i * 2 + 1]]);
    const A = frame(p, ou), Q = nu.map(q => [q[0] * SS, q[1] * SS]), D = (Q[1][0] - Q[0][0]) * (Q[2][1] - Q[0][1]) - (Q[1][1] - Q[0][1]) * (Q[2][0] - Q[0][0]); if (Math.abs(D) < 1e-6) continue;
    area += Math.hypot(...cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2; uvA += Math.abs(D) / 2 / SS / SS;
    const e1 = sub(p[1], p[0]), e2 = sub(p[2], p[0]), a1 = nu[1].map((x, k) => x - nu[0][k]), a2 = nu[2].map((x, k) => x - nu[0][k]);
    const lim = (k, m) => [Math.max(0, Math.floor(Math.min(Q[0][k], Q[1][k], Q[2][k]))), Math.min(m * SS - 1, Math.ceil(Math.max(Q[0][k], Q[1][k], Q[2][k])))], [x0, x1] = lim(0, SIZE), [y0, y1] = lim(1, BODY);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ax = x + 0.5 - Q[0][0], ay = y + 0.5 - Q[0][1], b = (ax * (Q[2][1] - Q[0][1]) - ay * (Q[2][0] - Q[0][0])) / D, c = (ay * (Q[1][0] - Q[0][0]) - ax * (Q[1][1] - Q[0][1])) / D, a = 1 - b - c; if (a < -1e-5 || b < -1e-5 || c < -1e-5) continue;
      const u = ou[0][0] * a + ou[1][0] * b + ou[2][0] * c, v = ou[0][1] * a + ou[1][1] * b + ou[2][1] * c, o = Math.floor(y / SS) * SIZE + Math.floor(x / SS), Ns = unit([0, 1, 2].map(k => nn[0][k] * a + nn[1][k] * b + nn[2][k] * c));
      let w = Ns;
      if (A) { const T = unit(add(A.u, Ns, -dot(A.u, Ns))), Bt = unit(add(add(A.v, Ns, -dot(A.v, Ns)), T, -dot(A.v, T))), mx = (bil(NOR, u, v, 0) / 127.5 - 1) * LOOK.bump, my = (bil(NOR, u, v, 1) / 127.5 - 1) * LOOK.bump, mz = bil(NOR, u, v, 2) / 127.5 - 1; w = unit([0, 1, 2].map(k => T[k] * mx - Bt[k] * my + Ns[k] * mz)); }
      const rx = clamp(Math.floor(u * NOR.w), 0, NOR.w - 1), ry = clamp(Math.floor(v * NOR.h), 0, NOR.h - 1), shade = clamp(1 + LOOK.cavity * REL[ry * NOR.w + rx] + LOOK.top * (w[1] - Ns[1]), 0.35, 1.9) * (1 + LOOK.ao * (bil(ORM, u, v, 0) / 255 - 1));
      for (let k = 0; k < 3; k++) sumC[o * 3 + k] += bil(COL, u, v, k, LIN) * TINT[k] * shade;
      /* 遊戲裡的切線方向是用螢幕上的變化率算的（slotmat.js 的 slotNormal），這裡照同一個式子反推要存什麼值，畫出來才剛好是 w */
      const h1 = cross(e2, Ns), h2 = cross(Ns, e1), T = h1.map((x, k) => x * a1[0] + h2[k] * a2[0]), Bi = h1.map((x, k) => x * a1[1] + h2[k] * a2[1]), z = Math.max(0.2, dot(w, Ns)), wt = add(w, Ns, -dot(w, Ns));
      const tt = dot(T, T), bb = dot(Bi, Bi), tb = dot(T, Bi), q = tt * bb - tb * tb, m = Math.sqrt(Math.max(tt, bb)), wu = dot(wt, T), wv = dot(wt, Bi); let nx = 0, ny = 0; if (q > 0.04 * tt * bb) { nx = (wu * bb - wv * tb) / q * m; ny = (wv * tt - wu * tb) / q * m; const l = Math.hypot(nx, ny); if (l > 1.2) { nx *= 1.2 / l; ny *= 1.2 / l; } }
      sumN[o * 3] += nx; sumN[o * 3 + 1] -= ny; sumN[o * 3 + 2] += z; hit[o]++;
    }
  }
  console.log(`解析度：每公尺 ${Math.sqrt(uvA / area).toFixed(0)} 格（V4 縮圖後是 85）`);
  const col = Buffer.alloc(n * 3), nor = Buffer.alloc(n * 3), had = new Uint8Array(n), fc = new Float32Array(n * 3), fn = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) if (hit[i]) { had[i] = 1; const q = unit([sumN[i * 3], sumN[i * 3 + 1], sumN[i * 3 + 2]]); for (let k = 0; k < 3; k++) { fc[i * 3 + k] = sumC[i * 3 + k] / hit[i]; fn[i * 3 + k] = q[k]; } }
  /* 空白處由近到遠補滿，縮小時邊緣才不會混到黑色 */
  let ring = []; for (let i = 0; i < n; i++) if (had[i]) ring.push(i);
  while (ring.length) { const next = new Map(); for (const i of ring) { const X = i % SIZE, Y = i / SIZE | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = X + dx, y = Y + dy, j = y * SIZE + x; if (x < 0 || y < 0 || x >= SIZE || y >= H || had[j]) continue; const e = next.get(j) || [0, 0, 0, 0, 0, 0, 0]; for (let k = 0; k < 3; k++) { e[k] += fc[i * 3 + k]; e[k + 3] += fn[i * 3 + k]; } e[6]++; next.set(j, e); } } ring = []; next.forEach((e, j) => { for (let k = 0; k < 3; k++) { fc[j * 3 + k] = e[k] / e[6]; fn[j * 3 + k] = e[k + 3] / e[6]; } had[j] = 1; ring.push(j); }); }
  for (let i = 0; i < n; i++) { const q = unit([fn[i * 3], fn[i * 3 + 1], fn[i * 3 + 2]]); for (let k = 0; k < 3; k++) { col[i * 3 + k] = Math.round(clamp(toS(fc[i * 3 + k]), 0, 255)); nor[i * 3 + k] = Math.round(127.5 + 127.5 * q[k]); } }
  /* 最下面一條：眼睛、白色塊 */
  const eye = await raw(sharp(image('HuntsmanIris')).resize(EYE[0], EYE[1], { fit: 'fill', kernel: 'lanczos3' })), EX = 8, EY = BODY + 4, WX = SIZE - 24, WY = BODY + STRIP / 2;
  for (let y = -4; y < EYE[1] + 4; y++) for (let x = -8; x < EYE[0] + 8; x++) { const o = (EY + y) * SIZE + EX + x, i = clamp(y, 0, EYE[1] - 1) * EYE[0] + clamp(x, 0, EYE[0] - 1); if (EX + x < 0) continue; for (let k = 0; k < 3; k++) { col[o * 3 + k] = eye.d[i * 3 + k]; nor[o * 3 + k] = k === 2 ? 255 : 128; } }
  for (let y = -16; y < 16; y++) for (let x = -16; x < 16; x++) for (let k = 0; k < 3; k++) { col[((WY + y) * SIZE + WX + x) * 3 + k] = 255; nor[((WY + y) * SIZE + WX + x) * 3 + k] = k === 2 ? 255 : 128; }
  const img = b => sharp(b, { raw: { width: SIZE, height: H, channels: 3 } }), webp = [await img(col).webp({ quality: 88, smartSubsample: true, effort: 6 }).toBuffer(), await img(nor).webp({ quality: 86, smartSubsample: true, effort: 6 }).toBuffer()];

  /* 寫檔：換掉毛皮的欄位，其他零件只改貼圖座標；沒用到的不寫 */
  const views = [], accs = [], bin = [], seen = new Map(); let at = 0;
  const view = b => { const p = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: at, byteLength: b.length }); bin.push(b, Buffer.alloc(p)); at += b.length + p; return views.length - 1; };
  const put = (d, type, extra) => { accs.push(Object.assign({ bufferView: view(Buffer.from(d.buffer, d.byteOffset, d.byteLength)), componentType: +Object.keys(ARR).find(k => ARR[k] === d.constructor), count: d.length / N[type], type }, extra)); return accs.length - 1; };
  const box = P => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); } return { min: lo, max: hi }; };
  const keep = i => { if (!seen.has(i)) { const a = J.accessors[i], o = {}; for (const k of ['normalized', 'min', 'max']) if (a[k] !== undefined) o[k] = a[k]; seen.set(i, put(g.read(i), a.type, o)); } return seen.get(i); };
  for (const p of prims) {
    const s = src[big.indexOf(p)], a = p.attributes, name = J.materials[p.material].name;
    if (s) {
      const pick = (A, k) => { const o = new A.constructor(s.from.length * k); s.from.forEach((f, i) => { for (let c = 0; c < k; c++) o[i * k + c] = A[f * k + c]; }); return o; }, P = pick(s.POSITION, 3), uv = new Float32Array(s.px.length); for (let i = 0; i < uv.length; i++) uv[i] = s.px[i] / (i % 2 ? H : SIZE);
      p.attributes = { POSITION: put(P, 'VEC3', box(P)), NORMAL: put(pick(s.NORMAL, 3), 'VEC3'), JOINTS_0: put(pick(s.JOINTS_0, 4), 'VEC4'), WEIGHTS_0: put(pick(s.WEIGHTS_0, 4), 'VEC4'), TEXCOORD_0: put(uv, 'VEC2'), COLOR_0: put(pick(s.COLOR_0, s.COLOR_0.length / s.n), s.COLOR_0.length / s.n === 4 ? 'VEC4' : 'VEC3') };
      p.indices = put(s.from.length < 65536 ? Uint16Array.from(s.ix2) : s.ix2, 'SCALAR');
    } else {
      const uv = a.TEXCOORD_0 !== undefined && g.read(a.TEXCOORD_0); p.indices = keep(p.indices); for (const k in a) if (k !== 'TEXCOORD_0') a[k] = keep(a[k]);
      if (uv) { if (name === 'Amber') { const e = old.read(old.J.meshes.flatMap(m => m.primitives).find(q => old.J.materials[q.material].name === 'Amber').attributes.TEXCOORD_0); if (e.length !== uv.length) throw Error('眼睛的頂點對不上'); for (let i = 0; i < uv.length; i += 2) { uv[i] = (EX + clamp(e[i], 0.003, 0.997) * EYE[0]) / SIZE; uv[i + 1] = (EY + clamp(e[i + 1], 0.005, 0.995) * EYE[1]) / H; } } else for (let i = 0; i < uv.length; i += 2) { uv[i] = WX / SIZE; uv[i + 1] = WY / H; } a.TEXCOORD_0 = put(uv, 'VEC2'); }
    }
  }
  J.skins.forEach(s => { s.inverseBindMatrices = keep(s.inverseBindMatrices); });
  delete J.animations;                                      // 動作全部即時算（js/creatures/werewolf.js），模型附的 11 段用不到
  J.images = webp.map((b, i) => ({ bufferView: view(b), mimeType: 'image/webp', name: ['werewolf_color', 'werewolf_fur'][i] })); J.textures = [0, 1].map(i => ({ extensions: { EXT_texture_webp: { source: i } } })); delete J.samplers;
  J.materials.find(m => m.name === 'CoffeePelt').normalTexture = { index: 1 };
  J.accessors = accs; J.bufferViews = views; J.buffers = [{ byteLength: at }];
  let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const h = Buffer.alloc(20), t = Buffer.alloc(8), body = Buffer.concat(bin);
  h.write('glTF', 0, 'latin1'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + body.length, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16, 'latin1'); t.writeUInt32LE(body.length, 0); t.write('BIN\0', 4, 'latin1');
  fs.writeFileSync(OUT, Buffer.concat([h, js, t, body]));
  console.log(`${path.basename(OUT)} ${28 + js.length + body.length} bytes；顏色圖 ${SIZE}×${H} ${(webp[0].length / 1024).toFixed(0)} KB、法線圖 ${(webp[1].length / 1024).toFixed(0)} KB；頂點 ${src.map(s => s.n + ' → ' + s.from.length).join('、')}`);
})().catch(e => { console.error(e); process.exitCode = 1; });
