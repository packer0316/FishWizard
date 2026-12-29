/* 角色 GLB 減面：黑袍幽魂、布朗尼家精、雞蛇、樹精、古樹人、月夜狼人、小雪怪。
 *
 *   node tools/slim_glb.js [wraith] [brownie] [cockatrice] [dryad] [treant] [werewolf] [snowling]      不寫名字 = 全部
 *
 * 只挑出要留的面，頂點沿用原本的（位置、法線、切線、貼圖座標、骨架權重都不變），所以貼圖不必重烤；骨架、動畫、材質、貼圖原封不動搬過去。
 * 例外是幽魂的斗篷（bake: true）：貼圖切成 886 小塊，每一條切線都會卡住輪廓。這種要先不管貼圖減面，再重新攤平、把原本的顏色與凹凸烤到同樣大小的新貼圖。
 * 來源是減面前的模型，從 git 歷史取出（assets 裡只留最新版）。做出來的檔名是新的一版，換檔時要一起改 js/preload.js、tools/serve.js、README.md，再重烤頭像。
 * 減面的作法與配方的寫法見 tools/bake_slim.js 的 hard()。這裡另外有：
 *   plump = 細的地方（細枝、手指、耳尖、雞冠）不要先塌掉，單位公尺；身體很圓、貼圖有臉的模型只能給很小，不然五官會歪
 *   beside: [[材質…], 距離] = 貼著發光眼睛嘴巴的皮膚不要動，不然會鼓起來把它們蓋住
 *   mend = 減完有面翻過去（看起來是破洞）時，鎖住附近重減幾輪；適合光滑的身體，毛茸茸的會把面數用光
 *   only = 同名網格裡只處理這種材質
 * 實際畫出來的面數不等於檔案裡的：js/slotmat.js 合併時會把雙面零件多複製一份背面（狼人、小雪怪、樹精），目標要扣掉這些。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const sharp = require('sharp');
const { reduce } = require('./bake_slim');
const { Near } = require('./slim_worlds/wizard');

const ROOT = path.join(__dirname, '..');
const SRC = '418d217';                                                      // 減面之前的最後一版

/* 每個網格（用材質名稱認，同材質的網格各自算）幾面；weight 的單位是公尺（同 hard()）：skin = 骨架權重，動起來才會跟原本一樣 */
const soft = { normal: 0.012, uv: 0.15, color: 0.02, skin: 0.12 }, metal = { normal: 0.004, uv: 0.02, color: 0.01, skin: 0.05 }, iron = { weight: { normal: 0, uv: 0.02, color: 0.01, skin: 0.05 }, weld: true, crease: 40 }, steps = [0.25, 0.5, 1];      // iron：原本一面一面各自打平的鐵件，頂點全是拆開的，要先併起來才減得動
const RECIPE = {
  wraith: { from: 'assets/models/wraith/Wraith_v3.glb', to: 'assets/models/wraith/Wraith_v4.glb', mesh: {
    HandRMesh: { faces: 560, weight: soft }, HandLMesh: { faces: 560, weight: soft },
    HoodedMantleMesh: { faces: 4250, weight: { ...soft, uv: 0 }, weld: true, bake: true },
    Lantern_RingMesh: { ...iron, faces: 84 }, Lantern_IronMesh: { ...iron, faces: 660 }, Lantern_FlameMesh: { ...iron, faces: 40, crease: 80 },
    EclipseBroochMesh: { ...iron, faces: 230 }, ApparitionMesh: { faces: 60, weight: metal }, BaldricMesh: { faces: 1500, weight: metal } } },
  brownie: { from: 'assets/models/brownie/Brownie_v2.glb', to: 'assets/models/brownie/Brownie_v4.glb', mesh: {
    OakenSkin: { faces: 890, weight: soft, plump: 0.006 }, HearthFace: { faces: 1130, weight: soft }, ChestnutLocks: { faces: 500, weight: soft }, HearthFlax: { faces: 850, weight: soft },
    LanternMetal: { ...iron, faces: 660, gain: c => c.size[1] > 0.1 || c.size[1] < 0.005 ? 4 : 1 }, LanternFlame: { faces: 30, weight: metal } } },
  cockatrice: { from: 'assets/models/cockatrice/Cockatrice_v2.glb', to: 'assets/models/cockatrice/Cockatrice_v3.glb', mesh: {
    Verdigris_Mantle: { faces: 5760, weight: soft, steps, plump: 0.012, beside: [['Basilisk_Amber', 'Jet_Pupil'], 0.03] }, Basilisk_Amber: { faces: 160, weight: metal }, Jet_Pupil: { faces: 76, weight: metal } } },
  dryad: { from: 'assets/models/dryad/Treant_v4.glb', to: 'assets/models/dryad/Treant_v5.glb', mesh: {
    Chestnut_Bark: { faces: 7440, weight: soft, steps, mend: 3, plump: 0.03, beside: [['VerdantEyes', 'VerdantSmile'], 0.05] } } },
  treant: { from: 'assets/models/treant/Treant_v3.glb', to: 'assets/models/treant/Treant_v4.glb', mesh: {
    OldGrowth: { faces: 6020, weight: soft, plump: q => 0.02 + 0.06 * Math.min(1, Math.max(0, (q[1] - 3.4) / 0.3)), beside: [['Watchfire'], 0.05] }, Astrolabe: { faces: 500, weight: metal }, Watchfire: { faces: 180, weight: metal }, SawnIvory: { faces: 180, weight: metal }, Horologium: { faces: 520, weight: metal }, WinterBark: { faces: 360, weight: metal } } },
  werewolf: { from: 'assets/models/werewolf/Werewolf_v2.glb', to: 'assets/models/werewolf/Werewolf_v3.glb', mesh: {
    MoonHunterMesh: { faces: 4300, weight: soft, steps, plump: 0.008, beside: [['Amber'], 0.03], only: 'CoffeePelt' }, BrushTailMesh: { faces: 560, weight: soft, only: 'CoffeePelt' }, OldIvory: { faces: 200, weight: metal }, ObsidianClaw: { faces: 140, weight: metal }, Tongue: { faces: 40, weight: metal }, Maw: { faces: 40, weight: metal } } },
  snowling: { from: 'assets/models/snowling/Snowling_v2.glb', to: 'assets/models/snowling/Snowling_v3.glb', mesh: {
    'Snowling • Pelt': { faces: 3410, weight: soft, steps, plump: 0.004, beside: [['Amber • catchlight'], 0.03] }, Fingertips: { faces: 166, weight: metal } } }
};

const ARR = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function open(buf) {
  const n = buf.readUInt32LE(12), json = JSON.parse(buf.toString('utf8', 20, 20 + n)), bin = buf.subarray(28 + n);
  const read = i => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = ARR[a.componentType], k = SIZE[a.type]; if (!T) throw new Error('沒處理過的欄位格式'); const o = (v.byteOffset || 0) + (a.byteOffset || 0), w = k * T.BYTES_PER_ELEMENT; if (v.byteStride && v.byteStride !== w) { const b = Buffer.alloc(a.count * w); for (let j = 0; j < a.count; j++) bin.copy(b, j * w, o + j * v.byteStride, o + j * v.byteStride + w); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); } return new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * k * T.BYTES_PER_ELEMENT)); };
  return { json, bin, read };
}
/* 每根骨頭在綁定姿勢的位置：反矩陣的平移 */
function jointAt(ibm) {
  const out = [];
  for (let i = 0; i < ibm.length; i += 16) { const m = ibm.subarray(i, i + 16), t = [m[12], m[13], m[14]], s = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]; out.push([0, 1, 2].map(c => -(m[c * 4] * t[0] + m[c * 4 + 1] * t[1] + m[c * 4 + 2] * t[2]) / s)); }
  return out;
}

/* 重新攤平貼圖，把原模型的顏色與凹凸烤過去。at = 原模型的欄位，I = 原模型的面，out = 減面的結果；回傳新的欄位、面與兩張貼圖 */
const add = (a, b, k) => a.map((x, i) => x + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const pick = (A, k, v, w) => Array.from({ length: k }, (_, c) => v.reduce((s, i, q) => s + A[i * k + c] * w[q], 0));      // 三角形裡某一點的欄位值
async function rebake(at, I, out, color, bump, size) {
  const W = await import(pathToFileURL(path.join(__dirname, 'slim_worlds/node_modules/watlas/dist/watlas.js'))); await W.Initialize();
  const V = out.raw.v, n0 = V.length, mm = 1000, take = (A, k, s) => Float32Array.from({ length: n0 * k }, (_, i) => A[V[i / k | 0] * k + i % k] * s);
  const atlas = new W.Atlas(); atlas.addMesh({ vertexPositionData: take(at.POSITION, 3, mm), vertexCount: n0, vertexPositionStride: 12, vertexNormalData: take(at.NORMAL, 3, 1), vertexNormalStride: 12, indexData: Uint32Array.from(out.raw.d), indexCount: out.raw.d.length });
  atlas.generate({ normalDeviationWeight: 0.6, roundnessWeight: 0.01, straightnessWeight: 3, normalSeamWeight: 0, maxCost: 24, maxIterations: 6 }, { resolution: size, padding: 2, bilinear: true, bruteForce: true, texelsPerUnit: 0, blockAlign: false });
  if (atlas.atlasCount !== 1) throw new Error('貼圖超過一張');
  const m = atlas.getMesh(0), d = new Uint32Array(m.indexCount), n = m.vertexCount, from = new Uint32Array(n), uv = new Float32Array(n * 2), use = new Float32Array(1); m.getIndexArray(d); atlas.getUtilization(use);
  for (let i = 0; i < n; i++) { const x = m.getVertex(i); from[i] = V[x.xref]; uv.set([x.uv[0] / atlas.width, x.uv[1] / atlas.height], i * 2); }
  console.log(`  重新攤平：${atlas.chartCount} 塊，用掉 ${(use[0] * 100).toFixed(0)}% 的 ${size}×${size}`);
  // 切線：每面算、頂點平均
  const at3 = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]], P = at.POSITION, sum = Array.from({ length: n }, () => [0, 0, 0]), hand = new Float64Array(n), tan = new Float32Array(n * 4);
  for (let t = 0; t < d.length; t += 3) {
    const [a, b, c] = d.subarray(t, t + 3), e = add(at3(P, from[b]), at3(P, from[a]), -1), f = add(at3(P, from[c]), at3(P, from[a]), -1), u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1], s = Math.sign(u1 * v2 - u2 * v1);
    for (const i of [a, b, c]) { sum[i] = add(sum[i], e.map((x, k) => x * v2 - f[k] * v1), s); hand[i] += s; }
  }
  for (let i = 0; i < n; i++) { const N = at3(at.NORMAL, from[i]); tan.set([...unit(add(sum[i], N, -dot(sum[i], N))), hand[i] < 0 ? -1 : 1], i * 4); }
  // 烤圖：每格 3×3 個取樣點，找原模型上最近的地方，讀顏色與凹凸
  const load = async b => { const r = await sharp(b).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: r.data, w: r.info.width, h: r.info.height }; }, src = [await load(color), await load(bump)];
  const read = (t, u, v) => { const x = u * t.w - 0.5, y = v * t.h - 0.5, X = Math.floor(x), Y = Math.floor(y), o = [0, 0, 0]; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const w = (i ? x - X : 1 - x + X) * (j ? y - Y : 1 - y + Y), k = ((((Y + j) % t.h) + t.h) % t.h * t.w + (((X + i) % t.w) + t.w) % t.w) * 3; for (let c = 0; c < 3; c++) o[c] += t.d[k + c] * w; } return o; };
  const near = new Near(P.map(x => x * mm), at.NORMAL, I), SS = 3, R = size * SS, hit = new Float32Array(size * size), sums = [new Float64Array(size * size * 3), new Float64Array(size * size * 3)]; near.pen = 400; let far = 0, all = 0;
  for (let t = 0; t < d.length; t += 3) {
    const tri = Array.from(d.subarray(t, t + 3)), F = tri.map(i => from[i]), Q = tri.map(i => [uv[i * 2] * R, uv[i * 2 + 1] * R]), D = (Q[1][0] - Q[0][0]) * (Q[2][1] - Q[0][1]) - (Q[1][1] - Q[0][1]) * (Q[2][0] - Q[0][0]); if (Math.abs(D) < 1e-9) continue;
    const lim = k => [Math.max(0, Math.floor(Math.min(...Q.map(q => q[k])))), Math.min(R - 1, Math.ceil(Math.max(...Q.map(q => q[k]))))], [x0, x1] = lim(0), [y0, y1] = lim(1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ax = x + 0.5 - Q[0][0], ay = y + 0.5 - Q[0][1], b = (ax * (Q[2][1] - Q[0][1]) - ay * (Q[2][0] - Q[0][0])) / D, c = (ay * (Q[1][0] - Q[0][0]) - ax * (Q[1][1] - Q[0][1])) / D, w = [1 - b - c, b, c]; if (Math.min(...w) < -1e-6) continue;
      const N = unit(pick(at.NORMAL, 3, F, w)), h = near.find(pick(P, 3, F, w).map(e => e * mm), N); if (!h) continue;
      const o = [I[h.t], I[h.t + 1], I[h.t + 2]], g = pick(at.TEXCOORD_0, 2, o, h.b), nm = read(src[1], g[0], g[1]).map(e => e / 127.5 - 1), on = unit(pick(at.NORMAL, 3, o, h.b)), ot = unit(pick(at.TANGENT, 4, o, h.b).slice(0, 3)), ob = cross(on, ot).map(e => e * at.TANGENT[o[0] * 4 + 3]);
      const world = unit([0, 1, 2].map(k => ot[k] * nm[0] + ob[k] * nm[1] + on[k] * nm[2])), nt = unit(pick(tan, 4, tri, w).slice(0, 3)), nb = cross(N, nt).map(e => e * tan[tri[0] * 4 + 3]), det = dot(nt, cross(nb, N)) || 1;
      const local = unit([dot(world, cross(nb, N)) / det, dot(world, cross(N, nt)) / det, Math.max(0.05, dot(world, cross(nt, nb)) / det)]), at0 = Math.floor(y / SS) * size + Math.floor(x / SS), rgb = read(src[0], g[0], g[1]);
      hit[at0]++; all++; if (h.d > 900) far++; for (let k = 0; k < 3; k++) { sums[0][at0 * 3 + k] += rgb[k]; sums[1][at0 * 3 + k] += local[k]; }
    }
  }
  console.log(`  烤圖：${all} 個取樣點，離原表面超過 3 公分的 ${far} 個`);
  const img = sums.map((s, q) => { const b = Buffer.alloc(size * size * 3); for (let i = 0; i < size * size; i++) if (hit[i]) { const c = [0, 1, 2].map(k => s[i * 3 + k] / hit[i]), o = q ? unit(c).map(e => 127.5 + 127.5 * e) : c; o.forEach((e, k) => { b[i * 3 + k] = Math.round(e); }); } return b; });
  for (let step = 0, had = Uint8Array.from(hit, x => x ? 1 : 0); step < 24; step++) {      // 邊緣往外長，縮小時才不會混到底色
    const next = had.slice();
    for (let i = 0; i < size * size; i++) if (!had[i]) { const X = i % size, Y = i / size | 0, l = []; for (let y = Math.max(0, Y - 1); y <= Math.min(size - 1, Y + 1); y++) for (let x = Math.max(0, X - 1); x <= Math.min(size - 1, X + 1); x++) if (had[y * size + x]) l.push(y * size + x); if (l.length) { next[i] = 1; for (const b of img) for (let k = 0; k < 3; k++) b[i * 3 + k] = Math.round(l.reduce((s, j) => s + b[j * 3 + k], 0) / l.length); } }
    had = next;
  }
  const webp = (b, o) => sharp(b, { raw: { width: size, height: size, channels: 3 } }).webp(o).toBuffer();
  return { v: Array.from(from), d: Array.from(d), uv, tan, color: await webp(img[0], { quality: 92 }), bump: await webp(img[1], { nearLossless: true, quality: 60 }) };
}

/* 算誤差時用的位置：把表面沿法線往外撐 by(位置) 公尺。平面不受影響，細枝、手指、耳尖變粗，就不會最先塌掉。同位置的頂點（貼圖切線、硬邊）用平均法線，才不會撐開裂縫 */
function plump(P, N, by) {
  const at = new Map(), n = P.length / 3, id = new Int32Array(n), sum = [], out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 1e5)).join(); if (!at.has(k)) { at.set(k, sum.length); sum.push([0, 0, 0]); } id[i] = at.get(k); for (let c = 0; c < 3; c++) sum[id[i]][c] += N[i * 3 + c]; }
  for (let i = 0; i < n; i++) { const m = sum[id[i]], l = Math.hypot(...m) || 1, q = P.subarray(i * 3, i * 3 + 3), d = typeof by === 'function' ? by(q) : by; for (let c = 0; c < 3; c++) out[i * 3 + c] = q[c] + m[c] / l * d; }
  return out;
}
/* 貼著 names 這幾種材質、距離 d 公尺以內的頂點不動（發光的眼睛嘴巴浮在皮膚上，皮膚一鼓起來就會把它蓋住） */
function beside(g, P, names, d) {
  const L = []; for (const m of g.json.meshes) for (const q of m.primitives) if (names.includes(g.json.materials[q.material].name)) L.push(...g.read(q.attributes.POSITION));
  const out = new Uint8Array(P.length / 3); for (let i = 0; i < out.length; i++) for (let j = 0; j < L.length; j += 3) if (Math.hypot(P[i * 3] - L[j], P[i * 3 + 1] - L[j + 1], P[i * 3 + 2] - L[j + 2]) < d) { out[i] = 1; break; }
  console.log(`  鎖住 ${out.reduce((a, b) => a + b, 0)} 個頂點`); return out;
}
/* 減面後翻過去的面（跟頂點法線反向；單面材質看起來是一個破洞）：把那附近原本的頂點鎖進 hold，下一輪重減。原本就反向的、太小的不管。回傳找到幾個 */
function mend(P, N, src, d, hold) {
  const at = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]], bad = []; let all = 0;
  const own = new Set(); for (let t = 0; t < src.length; t += 3) own.add([src[t], src[t + 1], src[t + 2]].sort((a, b) => a - b).join());
  for (let t = 0; t < d.length; t += 3) {
    const v = [d[t], d[t + 1], d[t + 2]], p = v.map(i => at(P, i)), x = cross(add(p[1], p[0], -1), add(p[2], p[0], -1)), l = Math.hypot(...x), n = v.reduce((s, i) => add(s, at(N, i), 1 / 3), [0, 0, 0]); all += l / 2;
    if (l && dot(x, n) / l < -0.1 && !own.has(v.sort((a, b) => a - b).join())) bad.push({ p, a: l / 2 });
  }
  const big = bad.filter(b => b.a > all * 1e-4);
  for (const b of big) { const c = b.p.reduce((s, q) => add(s, q, 1 / 3), [0, 0, 0]), r = Math.max(...b.p.map(q => Math.hypot(...add(q, c, -1)))); for (let i = 0; i < hold.length; i++) if (Math.hypot(P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]) <= r) hold[i] = 1; }
  return big.length;
}

async function build(S, name) {
  const job = RECIPE[name], g = open(execFileSync('git', ['show', `${SRC}:${job.from}`], { cwd: ROOT, maxBuffer: 1 << 28 })), J = g.json, joints = jointAt(g.read(J.skins[0].inverseBindMatrices)), fresh = new Map(), swap = new Map(), sum = [0, 0];
  for (const m of J.meshes) for (const q of m.primitives) {
    const mat = J.materials[q.material].name, r = [job.mesh[m.name], job.mesh[mat]].find(x => x && (!x.only || x.only === mat)), had = J.accessors[q.indices].count / 3; sum[0] += had;
    if (!r) { sum[1] += had; continue; }
    const at = {}; for (const k in q.attributes) at[k] = g.read(q.attributes[k]);
    const w = r.weight, p = { position: at.POSITION, normal: at.NORMAL, color: at.COLOR_0, index: Uint32Array.from(g.read(q.indices)), uv: !r.bake && at.TEXCOORD_0 || new Float32Array(at.POSITION.length / 3 * 2) };
    const at3 = v => { const s = [0, 0, 0]; for (let k = 0; k < 4; k++) { const e = at.WEIGHTS_0[v * 4 + k], b = joints[at.JOINTS_0[v * 4 + k]]; if (e) for (let c = 0; c < 3; c++) s[c] += e * b[c]; } return s; };
    const fat = r.plump && plump(at.POSITION, at.NORMAL, r.plump), hold = r.beside ? beside(g, at.POSITION, ...r.beside) : new Uint8Array(at.POSITION.length / 3);
    const cut = () => reduce(S, p, Object.assign({ parts: !r.crease, extra: (p, v) => [p.uv[v * 2], p.uv[v * 2 + 1], ...at3(v)], min: r.min || (() => 4) }, fat && { shape: (p, v) => fat.subarray(v * 3, v * 3 + 3) }, { keep: (p, v) => hold[v] }, r, { weight: { normal: w.normal, color: w.color, extra: [w.uv, w.uv, w.skin, w.skin, w.skin] } }));
    let out = cut(); for (let k = 0, b; k < (r.mend || 0) && (b = mend(at.POSITION, at.NORMAL, p.index, out.raw.d.map(i => out.raw.v[i]), hold)); k++) { console.log(`  ${b} 個面翻過去，鎖住附近重減`); out = cut(); }
    const pics = r.bake && [J.materials[q.material].pbrMetallicRoughness.baseColorTexture, J.materials[q.material].normalTexture].map(t => J.textures[t.index].extensions.EXT_texture_webp.source), blob = i => { const v = J.bufferViews[J.images[i].bufferView]; return g.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
    const nu = r.bake && await rebake(at, p.index, out, blob(pics[0]), blob(pics[1]), 256), N = !nu && out.raw.n; if (nu) { out.raw = nu; swap.set(pics[0], nu.color).set(pics[1], nu.bump); }
    const V = out.raw.v;
    for (const k in q.attributes) { const a = J.accessors[q.attributes[k]], n = SIZE[a.type], s = at[k], d = new s.constructor(V.length * n); const own = nu ? { TEXCOORD_0: nu.uv, TANGENT: nu.tan }[k] : N && k === 'NORMAL' && N; if (own) { d.set(own); fresh.set(q.attributes[k], d); continue; } V.forEach((v, i) => { for (let c = 0; c < n; c++) d[i * n + c] = s[v * n + c]; }); fresh.set(q.attributes[k], d); }
    fresh.set(q.indices, Uint16Array.from(out.raw.d)); sum[1] += out.faces;
    console.log(`  ${m.name} ${mat}：${had} → ${out.faces} 面，${at.POSITION.length / 3} → ${V.length} 點，誤差 ${(out.error * 100).toFixed(2)} 公分`);
  }
  // 重新排列：換掉的欄位寫新的，其餘照抄
  J.accessors.forEach((a, i) => { if (!fresh.has(i) && J.bufferViews[a.bufferView].byteStride) fresh.set(i, g.read(i)); });      // 交錯排列的欄位也攤開：js/portraits.js 直接讀陣列，遇到交錯的會讀錯
  const used = new Set(); J.accessors.forEach((a, i) => { if (!fresh.has(i)) used.add(a.bufferView); }); (J.images || []).forEach((x, i) => { if (!swap.has(i)) used.add(x.bufferView); });
  const chunks = [], views = [], map = new Map(); let len = 0;
  const put = (b, v) => { while (len % 4) { chunks.push(Buffer.alloc(1)); len++; } const o = { buffer: 0, byteOffset: len, byteLength: b.length }; if (v && v.target) o.target = v.target; if (v && v.byteStride) o.byteStride = v.byteStride; chunks.push(b); len += b.length; return views.push(o) - 1; };
  J.bufferViews.forEach((v, i) => { if (used.has(i)) map.set(i, put(g.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), v)); });
  J.accessors.forEach((a, i) => {
    const d = fresh.get(i); if (!d) { a.bufferView = map.get(a.bufferView); return; }
    const k = SIZE[a.type]; a.count = d.length / k; a.componentType = d instanceof Uint8Array ? 5121 : d instanceof Uint16Array ? 5123 : 5126; delete a.byteOffset;
    if (a.min) { a.min = a.min.map((_, c) => { let m = Infinity; for (let j = c; j < d.length; j += k) m = Math.min(m, d[j]); return m; }); a.max = a.max.map((_, c) => { let m = -Infinity; for (let j = c; j < d.length; j += k) m = Math.max(m, d[j]); return m; }); }
    a.bufferView = put(Buffer.from(d.buffer, d.byteOffset, d.byteLength), { target: k === 1 ? 34963 : 34962 });
  });
  (J.images || []).forEach((x, i) => { x.bufferView = swap.has(i) ? put(swap.get(i)) : map.get(x.bufferView); });
  J.bufferViews = views; while (len % 4) { chunks.push(Buffer.alloc(1)); len++; } J.buffers = [{ byteLength: len }];
  let t = Buffer.from(JSON.stringify(J)); if (t.length % 4) t = Buffer.concat([t, Buffer.alloc(4 - t.length % 4, 32)]);
  const h = Buffer.alloc(20), b = Buffer.alloc(8); h.write('glTF', 0, 'latin1'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + t.length + len, 8); h.writeUInt32LE(t.length, 12); h.write('JSON', 16, 'latin1'); b.writeUInt32LE(len, 0); b.write('BIN\0', 4, 'latin1');
  const file = Buffer.concat([h, t, b, ...chunks]);
  fs.writeFileSync(path.join(ROOT, job.to), file);
  console.log(`${name}：${sum[0]} → ${sum[1]} 面，${job.to}（${file.length} 位元組）`);
}

if (require.main === module) (async function () {
  const { MeshoptSimplifier } = await import('meshoptimizer');
  await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
  const names = process.argv.slice(2).filter(n => RECIPE[n]);
  for (const n of names.length ? names : Object.keys(RECIPE)) await build(MeshoptSimplifier, n);
})().catch(e => { console.error(e); process.exitCode = 1; });
