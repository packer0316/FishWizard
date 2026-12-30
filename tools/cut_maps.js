/* 角色 GLB 砍貼圖、砍材質：每隻只留一張圖，材質只留「看起來真的不一樣」的幾種。
 *
 *   node tools/cut_maps.js [miser] [wraith] …      不寫名字 = 全部
 *
 * 做法（網格、骨架、動畫原封不動）：
 *   顏色圖   一隻的所有顏色圖拼成一張；at = 固定放在哪裡，free = 自己找空位塞（大圖沒用到的空白處也算空位）
 *   法線圖   拿掉。凹凸先畫進顏色圖：凹的地方變暗、凸的邊緣變亮，朝上的面亮一點（夜景的光都從上方來）
 *   粗糙金屬環境遮蔽圖   拿掉。粗糙、金屬取表面平均，每種材質一個固定值；環境遮蔽乘進顏色圖
 *   vertex   小零件（鐵鍊、繩子、木杖）連圖都不要，顏色記在頂點上
 *   glow     跟身體一樣大的發光圖（石像鬼的裂紋）收進顏色圖的透明度，著色器再用 [紅, 次方, 綠, 次方] 還原顏色（js/slotmat.js 的 S.glow）
 *   metal    木頭與鐵件混在同一張圖（貪婪寶箱的木箱）：哪裡是鐵收進透明度，粗糙度木頭、鐵件各一個值（js/creatures/chest.js）
 *   材質     相近的合併成一種（to）；發光、半透明這種程式會單獨控制的，名字一定要保留
 * 單面材質裡混進雙面的零件時，把那些三角形複製一份反過來（畫面跟雙面一樣）。
 * 配方在 cut_maps.json。來源是減面後的模型（tools/slim_glb.js 做的那一版，或 git 歷史裡的）；輸出是新的一版，換檔時要一起改 js/preload.js、tools/serve.js、README.md，再重烤頭像。 */
'use strict';
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const ROOT = path.join(__dirname, '..');
const RECIPE = require('./cut_maps.json');

const ARR = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const toLin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4), toS = c => c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
const LIN = Float32Array.from({ length: 256 }, (_, i) => toLin(i / 255)), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };

function open(buf) {
  const n = buf.readUInt32LE(12), J = JSON.parse(buf.toString('utf8', 20, 20 + n)), bin = buf.subarray(28 + n);
  // 原樣（不還原正規化）攤平成緊密排列
  const read = i => {
    const a = J.accessors[i], v = J.bufferViews[a.bufferView], T = ARR[a.componentType], k = SIZE[a.type], b = T.BYTES_PER_ELEMENT, st = v.byteStride || k * b, o = (v.byteOffset || 0) + (a.byteOffset || 0), out = Buffer.alloc(a.count * k * b);
    for (let q = 0; q < a.count; q++) bin.copy(out, q * k * b, o + q * st, o + q * st + k * b);
    return new T(out.buffer.slice(out.byteOffset, out.byteOffset + out.length));
  };
  const floats = i => { const a = J.accessors[i], d = read(i), m = a.normalized ? { 5121: 255, 5123: 65535 }[a.componentType] : 1; return Float32Array.from(d, x => x / m); };
  const source = t => { const x = J.textures[t.index]; return x.source !== undefined ? x.source : x.extensions.EXT_texture_webp.source; };
  const blob = s => { const v = J.bufferViews[J.images[s].bufferView]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  return { J, bin, read, floats, source, blob };
}

/* 面積平均縮放（跟顯示卡做縮圖層級一樣，遠看不會變）。放大用內插 */
function resize(s, w, h, W, H, k) {
  if (w === W && h === H) return s;
  const axis = (n, N) => Array.from({ length: N }, (_, i) => {
    if (N > n) { const x = clamp((i + 0.5) * n / N - 0.5, 0, n - 1), a = Math.floor(x); return [[a, 1 - x + a], [Math.min(n - 1, a + 1), x - a]]; }
    const a = i * n / N, b = (i + 1) * n / N, l = []; for (let q = Math.floor(a); q < Math.min(n, Math.ceil(b - 1e-9)); q++) l.push([q, (Math.min(b, q + 1) - Math.max(a, q)) / (b - a)]); return l;
  });
  const X = axis(w, W), Y = axis(h, H), out = new Float32Array(W * H * k);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const [j, q] of Y[y]) for (const [i, p] of X[x]) for (let c = 0; c < k; c++) out[(y * W + x) * k + c] += s[(j * w + i) * k + c] * p * q;
  return out;
}
/* kind：color = 線性 RGBA（顏色先乘 alpha 再平均）、data = 0～1 原值、normal = -1～1 */
async function load(blob, kind) {
  const { data, info } = await sharp(blob).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), w = info.width, h = info.height, d = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h * 4; i++) d[i] = i % 4 === 3 ? data[i] / 255 : kind === 'color' ? LIN[data[i]] : kind === 'normal' ? data[i] / 127.5 - 1 : data[i] / 255;
  return { d, w, h, kind, alpha: d.some((x, i) => i % 4 === 3 && x < 0.995) };
}
function scaled(t, W, H) {
  if (!t.alpha) return resize(t.d, t.w, t.h, W, H, 4);
  const p = t.d.slice(); for (let i = 0; i < p.length; i += 4) for (let c = 0; c < 3; c++) p[i + c] *= p[i + 3];
  const a = resize(p, t.w, t.h, W, H, 4), u = resize(t.d, t.w, t.h, W, H, 4);
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) a[i + c] = a[i + 3] > 0.01 ? a[i + c] / a[i + 3] : u[i + c];
  return a;
}
const sample = (t, u, v, c) => { const x = ((Math.floor(u * t.w) % t.w) + t.w) % t.w, y = ((Math.floor(v * t.h) % t.h) + t.h) % t.h; return t.d[(y * t.w + x) * 4 + c]; };

/* 每個格子（像素中心）落在哪個三角形：cb(格子編號, 重心座標, 三角形編號) */
function raster(uv, ix, W, H, cb) {
  for (let t = 0; t < ix.length; t += 3) {
    const Q = [0, 1, 2].map(k => [uv[ix[t + k] * 2] * W, uv[ix[t + k] * 2 + 1] * H]), D = (Q[1][0] - Q[0][0]) * (Q[2][1] - Q[0][1]) - (Q[1][1] - Q[0][1]) * (Q[2][0] - Q[0][0]); if (Math.abs(D) < 1e-9) continue;
    const lim = (k, n) => [Math.max(0, Math.floor(Math.min(Q[0][k], Q[1][k], Q[2][k]))), Math.min(n - 1, Math.ceil(Math.max(Q[0][k], Q[1][k], Q[2][k])))], [x0, x1] = lim(0, W), [y0, y1] = lim(1, H);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ax = x + 0.5 - Q[0][0], ay = y + 0.5 - Q[0][1], b = (ax * (Q[2][1] - Q[0][1]) - ay * (Q[2][0] - Q[0][0])) / D, c = (ay * (Q[1][0] - Q[0][0]) - ax * (Q[1][1] - Q[0][1])) / D;
      if (b > -1e-4 && c > -1e-4 && b + c < 1.0001) cb(y * W + x, [1 - b - c, b, c], t);
    }
  }
}
function blur(s, w, h, r) {                                                  // 高斯模糊，k = 2（法線的 x、y）
  const R = Math.ceil(r * 2.5), g = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * r * r))), sum = g.reduce((a, b) => a + b); let a = s, b;
  for (const dir of [0, 1]) { b = new Float32Array(a.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let q = -R; q <= R; q++) { const X = dir ? x : clamp(x + q, 0, w - 1), Y = dir ? clamp(y + q, 0, h - 1) : y, k = g[q + R] / sum; b[(y * w + x) * 2] += a[(Y * w + X) * 2] * k; b[(y * w + x) * 2 + 1] += a[(Y * w + X) * 2 + 1] * k; } a = b; }
  return a;
}
/* 凹凸 → 明暗：各種粗細的凸起程度加起來（凸 > 0、凹 < 0） */
function relief(n, w, h) {
  const xy = new Float32Array(w * h * 2), out = new Float32Array(w * h); for (let i = 0; i < w * h; i++) { xy[i * 2] = n[i * 4]; xy[i * 2 + 1] = n[i * 4 + 1]; }
  for (const r of [0, 1, 2, 4]) {
    const s = r ? blur(xy, w, h, r) : xy, k = r || 0.6;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const at = (X, Y, c) => s[(clamp(Y, 0, h - 1) * w + clamp(X, 0, w - 1)) * 2 + c]; out[y * w + x] += k * ((at(x + 1, y, 0) - at(x - 1, y, 0)) / 2 - (at(x, y + 1, 1) - at(x, y - 1, 1)) / 2); }
  }
  return out;
}
/* 沒有值的格子用附近的平均補滿（先縮小再放大），縮圖層級才不會混到雜色 */
function fill(d, ok, w, h, k) {
  if (ok.every(Boolean) || w * h <= 1) return;
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), s = new Float32Array(W * H * k), n = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = Math.min(H - 1, y >> 1) * W + Math.min(W - 1, x >> 1); if (ok[i]) { n[o]++; for (let c = 0; c < k; c++) s[o * k + c] += d[i * k + c]; } }
  for (let i = 0; i < W * H; i++) if (n[i]) for (let c = 0; c < k; c++) s[i * k + c] /= n[i];
  fill(s, Array.from(n, x => x > 0), W, H, k);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = Math.min(H - 1, y >> 1) * W + Math.min(W - 1, x >> 1); if (!ok[i]) for (let c = 0; c < k; c++) d[i * k + c] = s[o * k + c]; }
}
const grow = (m, w, h, r) => { let a = m; for (let q = 0; q < r; q++) { const b = a.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!a[y * w + x] && (x && a[y * w + x - 1] || x < w - 1 && a[y * w + x + 1] || y && a[y * w - w + x] || y < h - 1 && a[y * w + w + x])) b[y * w + x] = 1; a = b; } return a; };

/* 砍圖前的模型。rev = 從 git 那一版拿；slim = 減面工具做的中間版（沒有進版本庫），沒有就現做一份，用完刪掉 */
function source(name, job) {
  if (job.rev) return execFileSync('git', ['show', `${job.rev}:${job.from}`], { cwd: process.env.CUT_GIT || ROOT, maxBuffer: 1 << 28 });
  const file = path.join(ROOT, job.from), had = fs.existsSync(file); if (!had) execFileSync(process.execPath, [path.join(__dirname, 'slim_glb.js'), name], { cwd: ROOT, stdio: 'inherit' });
  const b = fs.readFileSync(file); if (!had) fs.unlinkSync(file); return b;
}

async function build(name) {
  const job = RECIPE[name], text = source(name, job);
  const pack = job.key && text.toString('utf8').match(new RegExp(`"${job.key}"\\] = "data:model/gltf-binary;base64,([^"]+)"`)), raw = pack ? Buffer.from(pack[1], 'base64') : text, g = open(raw), J = g.J, [W, H] = job.size;
  const cache = new Map(), tex = async (t, kind) => { if (!t) return null; const s = g.source(t), k = s + kind; if (!cache.has(k)) cache.set(k, await load(g.blob(s), kind)); return cache.get(k); };
  const at = new Map(), F = i => { if (!at.has(i)) at.set(i, g.floats(i)); return at.get(i); };

  /* 每一種原材質：用到它的三角形、貼圖、放到哪裡 */
  const parts = [];
  for (let i = 0; i < J.materials.length; i++) {
    const m = J.materials[i], p = m.pbrMetallicRoughness || {}, r = job.parts[m.name]; if (!r) throw Error(name + ' 沒寫怎麼處理：' + m.name);
    const prims = [...new Set(J.meshes.flatMap(x => x.primitives))].filter(q => q.material === i);
    const col = await tex(p.baseColorTexture, 'color'), emi = m.emissiveTexture && await tex(m.emissiveTexture, 'color'), nor = await tex(m.normalTexture, 'normal'), orm = await tex(p.metallicRoughnessTexture, 'data'), ao = await tex(m.occlusionTexture, 'data');
    const cf = (p.baseColorFactor || [1, 1, 1]).slice(0, 3), part = { m, name: m.name, r, prims, col, emi, nor, orm, ao, cf, img: col || emi, rough: p.roughnessFactor === undefined ? 1 : p.roughnessFactor, metal: p.metallicFactor === undefined ? 1 : p.metallicFactor, area: 0 };
    // 粗糙、金屬的表面平均
    let R = 0, M = 0;
    for (const q of prims) { const P = F(q.attributes.POSITION), uv = q.attributes.TEXCOORD_0 !== undefined && F(q.attributes.TEXCOORD_0), ix = g.read(q.indices);
      for (let t = 0; t < ix.length; t += 3) { const v = [ix[t], ix[t + 1], ix[t + 2]], X = v.map(a => P.subarray(a * 3, a * 3 + 3)), e = sub(X[1], X[0]), f = sub(X[2], X[0]), A = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2; part.area += A;
        if (orm) { for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) { const u = [0, 1].map(c => v.reduce((s, a, k) => s + uv[a * 2 + c] * w[k], 0)); R += A / 4 * sample(orm, u[0], u[1], 1); M += A / 4 * sample(orm, u[0], u[1], 2); } } else { R += A; M += A; } } }
    part.rough *= R / part.area; part.metal *= M / part.area; parts.push(part);
  }

  /* 拼圖：先放固定位置的，算出用到的格子；其餘由大到小塞進空位 */
  const px = new Float32Array(W * H * 4), ok = new Uint8Array(W * H), busy = new Uint8Array(W * H), pad = job.pad === undefined ? 4 : job.pad;
  const uvOf = (part, q) => { const uv = F(q.attributes.TEXCOORD_0).slice(), s = part.r.wrap; if (s) for (let i = 0; i < uv.length; i += 2) uv[i] = (uv[i] - s[0]) / s[1]; return uv; };
  const paint = part => {
    const [X, Y, w, h] = part.box, glowing = !!part.emi && !job.glow, base = scaled(part.img, w, h), n = w * h, hit = new Uint8Array(n), light = new Float32Array(n), cnt = new Uint16Array(n), bump = part.nor && !glowing && scaled(part.nor, w, h), ao = part.ao && scaled(part.ao, w, h);
    const scale = part.m.normalTexture && part.m.normalTexture.scale !== undefined ? part.m.normalTexture.scale : 1, edge = bump && relief(bump, w, h);
    for (const q of part.prims) {
      const uv = uvOf(part, q), ix = g.read(q.indices), P = F(q.attributes.POSITION), N = F(q.attributes.NORMAL);
      raster(uv, ix, w, h, (i, b, t) => {
        hit[i] = 1; if (!bump) return;
        const v = [ix[t], ix[t + 1], ix[t + 2]], p = v.map(a => P.subarray(a * 3, a * 3 + 3)), U = v.map(a => uv.subarray(a * 2, a * 2 + 2)), e = sub(p[1], p[0]), f = sub(p[2], p[0]), a1 = U[1][0] - U[0][0], b1 = U[1][1] - U[0][1], a2 = U[2][0] - U[0][0], b2 = U[2][1] - U[0][1], s = Math.sign(a1 * b2 - a2 * b1) || 1;
        const nn = unit([0, 1, 2].map(c => v.reduce((z, a, k) => z + N[a * 3 + c] * b[k], 0))), T = unit(e.map((x, c) => (x * b2 - f[c] * b1) * s)), B = unit(e.map((x, c) => (f[c] * a1 - x * a2) * s)), nx = bump[i * 4] * scale, ny = bump[i * 4 + 1] * scale, nz = Math.max(0.05, bump[i * 4 + 2]);
        const o = unit([0, 1, 2].map(c => T[c] * nx - B[c] * ny + nn[c] * nz)); light[i] += o[1] - nn[1]; cnt[i]++;
      });
    }
    const K = Object.assign({ cavity: 0.5, top: 0.45, ao: 0.6 }, job.shade, part.r.shade), field = new Float32Array(n * 3), near = grow(hit, w, h, 3), aoK = part.ao ? K.ao * (part.m.occlusionTexture.strength === undefined ? 1 : part.m.occlusionTexture.strength) : 0;
    for (let i = 0; i < n; i++) if (hit[i]) { const k = clamp(1 + (edge ? K.cavity * scale * edge[i] : 0) + (cnt[i] ? K.top * light[i] / cnt[i] : 0), 0.3, 2) * (ao ? 1 + aoK * (ao[i * 4] - 1) : 1); for (let c = 0; c < 3; c++) field[i * 3 + c] = glowing ? 1 : k * part.cf[c] * (part.r.gain || 1); }
    fill(field, Array.from(hit), w, h, 3);
    const full = part.r.full || !part.r.at;                                   // 塞空位的小圖整塊都算數；大圖只算有用到的地方，跟別人共用時各畫各的
    for (let y = -pad; y < h + pad; y++) for (let x = -pad; x < w + pad; x++) {
      const inside = x >= 0 && y >= 0 && x < w && y < h, i = clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1), o = (Y + y) * W + X + x;
      if (X + x < 0 || Y + y < 0 || X + x >= W || Y + y >= H || !inside && !full || !full && !near[i] || !full && ok[o] === 2 && !hit[i]) continue;
      for (let c = 0; c < 3; c++) px[o * 4 + c] = base[i * 4 + c] * field[i * 3 + c]; px[o * 4 + 3] = base[i * 4 + 3];
      if (job.metal) px[o * 4 + 3] = 1 - 0.6 * (part.iron || (part.iron = scaled(part.orm, w, h)))[i * 4 + 2];
      if (job.glow && part.emi) px[o * 4 + 3] = 1 - 0.6 * toS((part.lit || (part.lit = scaled(part.emi, w, h)))[i * 4 + 2]);
      ok[o] = hit[i] ? 2 : 1; busy[o] = 1;
    }
  };
  const place = (w, h, who) => {                                              // 找得到的第一個空位（由上而下）
    const S = new Int32Array((W + 1) * (H + 1)), b = grow(busy, W, H, 1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) S[(y + 1) * (W + 1) + x + 1] = b[y * W + x] + S[y * (W + 1) + x + 1] + S[(y + 1) * (W + 1) + x] - S[y * (W + 1) + x];
    for (let y = 0; y + h <= H; y++) for (let x = 0; x + w <= W; x++) if (S[(y + h) * (W + 1) + x + w] - S[y * (W + 1) + x + w] - S[(y + h) * (W + 1) + x] + S[y * (W + 1) + x] === 0) return [x, y];
    const big = [0.25, 0.5, 1, 2, 4].map(r => { for (let q = Math.min(W, H); q > 4; q--) { const A = Math.round(q * Math.sqrt(r)), B = Math.round(q / Math.sqrt(r)); for (let y = 0; y + B <= H; y += 2) for (let x = 0; x + A <= W; x += 2) if (S[(y + B) * (W + 1) + x + A] - S[y * (W + 1) + x + A] - S[(y + B) * (W + 1) + x] + S[y * (W + 1) + x] === 0) return A + '×' + B; } });
    throw Error(name + ' 塞不下 ' + who + ' ' + w + '×' + h + '，最大的空位 ' + big.join('、'));
  };
  for (const p of parts.filter(p => p.r.at)) { p.box = p.r.at; paint(p); }
  for (const p of parts.filter(p => p.r.free).sort((a, b) => b.r.free[1] * 1e4 + b.r.free[0] - a.r.free[1] * 1e4 - a.r.free[0])) { const [w, h] = p.r.free, [x, y] = place(w + pad * 2, h + pad * 2, p.name); p.box = [x + pad, y + pad, w, h]; paint(p); }

  /* 木頭與鐵件混在同一張圖：[木頭的平均粗糙, 鐵件的平均粗糙] */
  const split = p => { const s = [0, 0], n = [0, 0], t = p.orm; for (const q of p.prims) raster(uvOf(p, q), g.read(q.indices), t.w, t.h, i => { const k = t.d[i * 4 + 2] > 0.5 ? 1 : 0; s[k] += t.d[i * 4 + 1]; n[k]++; }); return s.map((x, k) => +(x / n[k]).toFixed(3)); };

  /* 新的材質 */
  const mats = [], idx = {}, tint = {};
  for (const n in job.mats) {
    const r = job.mats[n] || {}, own = parts.filter(p => p.r.to === n), like = parts.find(p => p.name === (r.like || n)), A = own.reduce((s, p) => s + p.area, 0), avg = k => own.reduce((s, p) => s + p[k] * p.area, 0) / A; if (!own.length) throw Error(name + ' 沒人用 ' + n);
    const mapped = own.some(p => p.box), glows = like && like.m.emissiveFactor && !r.dark, m = { name: n, pbrMetallicRoughness: { metallicFactor: +(r.metal === undefined ? avg('metal') : r.metal).toFixed(3), roughnessFactor: +(r.rough === undefined ? avg('rough') : r.rough).toFixed(3) } };
    if (mapped && own.some(p => p.box && p.col)) m.pbrMetallicRoughness.baseColorTexture = { index: 0 };
    if (glows) { m.emissiveFactor = like.m.emissiveFactor; if (like.m.extensions) m.extensions = like.m.extensions; if (like.emi && job.glow) m.extras = { glow: job.glow }; if (like.emi) m.emissiveTexture = { index: 0 }; if (like.emi && !job.glow || !like.box) m.pbrMetallicRoughness.baseColorFactor = [...like.cf, 1]; }
    if (job.metal) { m.pbrMetallicRoughness.metallicFactor = m.pbrMetallicRoughness.roughnessFactor = 1; m.extras = { metal: split(own[0]) }; }
    if (!glows && own.length === 1 && !own[0].box && !own[0].r.vertex) m.pbrMetallicRoughness.baseColorFactor = [...own[0].cf, 1];
    if (like && like.m.alphaMode) { m.alphaMode = like.m.alphaMode; if (like.m.alphaCutoff !== undefined) m.alphaCutoff = like.m.alphaCutoff; }
    if (r.double === undefined ? own.every(p => p.m.doubleSided) : r.double) m.doubleSided = true;
    idx[n] = mats.push(m) - 1; tint[n] = { factor: m.pbrMetallicRoughness.baseColorFactor, mapped, color: own.some(p => p.prims.some(q => q.attributes.COLOR_0 !== undefined)) || own.some(p => !p.box) && own.length > 1 || own.some(p => p.r.vertex) };
    if (mapped && own.some(p => !p.box)) tint[n].swatch = true;
    console.log(`  ${n} ← ${own.map(p => p.name + (p.box ? ' [' + p.box.slice(2).join('×') + ']' : p.r.vertex ? '（頂點）' : '（單色）')).join('、')}；粗糙 ${m.pbrMetallicRoughness.roughnessFactor} 金屬 ${m.pbrMetallicRoughness.metallicFactor}${m.doubleSided ? ' 雙面' : ''}`);
  }
  let white = null;
  if (Object.values(tint).some(t => t.swatch)) { const [x, y] = place(8, 8, '白色塊'); for (let j = y; j < y + 8; j++) for (let i = x; i < x + 8; i++) { px.fill(1, (j * W + i) * 4, (j * W + i) * 4 + 4); ok[j * W + i] = busy[j * W + i] = 1; } white = [(x + 4) / W, (y + 4) / H]; }

  /* 新的欄位 */
  const fresh = [], made = new Map(), put = (key, f) => { if (!made.has(key)) { const [d, type, extra] = f(); fresh.push(Object.assign({ d, type }, extra)); made.set(key, fresh.length - 1); } return { fresh: made.get(key) }; };
  for (const p of parts) for (const q of p.prims) {
    const a = q.attributes, two = p.m.doubleSided && !mats[idx[p.r.to]].doubleSided, t = tint[p.r.to], n = J.accessors[a.POSITION].count, ix = g.read(q.indices), out = {}, key = [p.name, a.POSITION, a.TEXCOORD_0, a.COLOR_0, q.indices].join();
    const dup = (d, k, neg) => { if (!two) return d; const o = new d.constructor(d.length * 2); o.set(d); o.set(neg ? d.map(x => -x) : d, d.length); return o; };
    for (const k of ['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0']) if (a[k] !== undefined) out[k] = two ? put(k + key, () => [dup(g.read(a[k]), 0, k === 'NORMAL'), J.accessors[a[k]].type, { normalized: J.accessors[a[k]].normalized, box: k === 'POSITION' }]) : a[k];
    if (t.mapped) out.TEXCOORD_0 = put('uv' + key, () => {
      const o = new Float32Array(n * 2); if (!p.box) { for (let i = 0; i < n; i++) o.set(white, i * 2); return [dup(o), 'VEC2']; }
      const uv = uvOf(p, q), [X, Y, w, h] = p.box, lo = 0.5, live = new Set(ix); for (let i = 0; i < n; i++) { const e = [clamp(uv[i * 2] * w, lo, w - lo), clamp(uv[i * 2 + 1] * h, lo, h - lo)]; if (live.has(i) && (Math.abs(e[0] - uv[i * 2] * w) > 1.2 || Math.abs(e[1] - uv[i * 2 + 1] * h) > 1.2)) throw Error(p.name + ' 貼圖座標超出 0～1，要用 vertex 或 wrap'); o[i * 2] = (X + e[0]) / W; o[i * 2 + 1] = (Y + e[1]) / H; } return [dup(o), 'VEC2'];
    });
    if (t.color) out.COLOR_0 = put('color' + key, () => {
      const had = a.COLOR_0 !== undefined && F(a.COLOR_0), k = had && SIZE[J.accessors[a.COLOR_0].type], o = new Float32Array(n * 3).fill(1), wt = new Float32Array(n), f = p.box || t.factor ? [1, 1, 1] : p.cf.map(x => x * (p.r.gain || 1));
      if (!p.box && p.img) {                                                  // 貼圖顏色記到頂點：附近的取樣點平均，靠近哪個頂點就算給誰多一點
        o.fill(0); const uv = F(a.TEXCOORD_0), S = 12; for (let e = 0; e < ix.length; e += 3) { const v = [ix[e], ix[e + 1], ix[e + 2]]; for (let i = 0; i < S; i++) for (let j = 0; j < S - i; j++) { const b = [(i + 1 / 3) / S, (j + 1 / 3) / S]; b.push(1 - b[0] - b[1]); const u = [0, 1].map(c => v.reduce((s, x, z) => s + uv[x * 2 + c] * b[z], 0)); v.forEach((x, z) => { const w = b[z] ** 3; wt[x] += w; for (let c = 0; c < 3; c++) o[x * 3 + c] += w * sample(p.img, u[0], u[1], c); }); } }
        for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = wt[i] ? o[i * 3 + c] / wt[i] : 1;
      }
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] *= f[c] * (had ? had[i * k + c] : 1); return [dup(o), 'VEC3'];
    });
    q.indices = two ? put('ix' + key, () => { const o = new (n * 2 > 65535 ? Uint32Array : Uint16Array)(ix.length * 2); o.set(ix); for (let i = 0; i < ix.length; i += 3) o.set([n + ix[i], n + ix[i + 2], n + ix[i + 1]], ix.length + i); return [o, 'SCALAR']; }) : q.indices;
    q.attributes = out; q.material = idx[p.r.to];
  }

  /* 存檔：沒動到的整段照抄，其他的重新排 */
  const used = new Set(), mark = i => typeof i === 'number' && used.add(i); J.meshes.forEach(m => m.primitives.forEach(q => { Object.values(q.attributes).forEach(mark); mark(q.indices); if (q.targets) throw Error('沒處理過變形'); }));
  (J.skins || []).forEach(s => mark(s.inverseBindMatrices)); (J.animations || []).forEach(x => x.samplers.forEach(s => { mark(s.input); mark(s.output); }));
  const whole = new Map(); J.accessors.forEach((a, i) => { whole.set(a.bufferView, (whole.get(a.bufferView) !== false) && used.has(i)); });
  const chunks = [], views = [], accs = [], vmap = new Map(), amap = new Map(); let len = 0;
  const add = (b, v) => { while (len % 4) { chunks.push(Buffer.alloc(1)); len++; } const o = Object.assign({ buffer: 0, byteOffset: len, byteLength: b.length }, v); chunks.push(b); len += b.length; return views.push(o) - 1; };
  const bytes = d => Buffer.from(d.buffer, d.byteOffset, d.byteLength);
  J.accessors.forEach((a, i) => {
    if (!used.has(i)) return; const c = Object.assign({}, a), v = J.bufferViews[a.bufferView]; if (a.sparse) throw Error('沒處理過稀疏欄位');
    if (whole.get(a.bufferView)) { if (!vmap.has(a.bufferView)) { const e = {}; for (const k of ['byteStride', 'target']) if (v[k] !== undefined) e[k] = v[k]; vmap.set(a.bufferView, add(g.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), e)); } c.bufferView = vmap.get(a.bufferView); }
    else { delete c.byteOffset; c.bufferView = add(bytes(g.read(i)), v.target ? { target: v.target } : {}); }
    amap.set(i, accs.push(c) - 1);
  });
  const newAt = fresh.map(f => {
    const k = SIZE[f.type], c = { bufferView: add(bytes(f.d), { target: f.type === 'SCALAR' ? 34963 : 34962 }), componentType: +Object.keys(ARR).find(x => f.d instanceof ARR[x]), count: f.d.length / k, type: f.type }; if (f.normalized) c.normalized = true;
    if (f.box) { const m = fn => Array.from({ length: k }, (_, e) => { let r = f.d[e]; for (let i = e; i < f.d.length; i += k) r = fn(r, f.d[i]); return r; }); c.min = m(Math.min); c.max = m(Math.max); } return accs.push(c) - 1;
  });
  const to = i => typeof i === 'number' ? amap.get(i) : newAt[i.fresh];
  J.meshes.forEach(m => m.primitives.forEach(q => { for (const k in q.attributes) q.attributes[k] = to(q.attributes[k]); q.indices = to(q.indices); }));
  (J.skins || []).forEach(s => { s.inverseBindMatrices = to(s.inverseBindMatrices); }); (J.animations || []).forEach(x => x.samplers.forEach(s => { s.input = to(s.input); s.output = to(s.output); }));
  fill(px, Array.from(ok), W, H, 4);
  const alpha = !!(job.glow || job.metal) || parts.some(p => p.box && p.img.alpha), save = async (d, a) => { const b = Buffer.alloc(W * H * (a ? 4 : 3)); for (let i = 0; i < W * H; i++) { for (let c = 0; c < 3; c++) b[i * (a ? 4 : 3) + c] = Math.round(255 * clamp(toS(clamp(d[i * 4 + c], 0, 1)), 0, 1)); if (a) b[i * 4 + 3] = Math.round(255 * clamp(ok[i] ? d[i * 4 + 3] : 1, 0, 1)); } return sharp(b, { raw: { width: W, height: H, channels: a ? 4 : 3 } }).webp({ quality: 93, alphaQuality: 100, smartSubsample: true, effort: 6, exact: true }).toBuffer(); };
  const pics = [[name + '_color', await save(px, alpha)]];
  const sampler = (J.textures[0] || {}).sampler, smp = J.samplers;
  J.images = pics.map(([n, b]) => ({ name: n, mimeType: 'image/webp', bufferView: add(b, {}) })); J.textures = pics.map((_, i) => Object.assign({ extensions: { EXT_texture_webp: { source: i } } }, sampler !== undefined ? { sampler } : {})); if (smp) J.samplers = smp;
  J.materials = mats; J.accessors = accs; J.bufferViews = views; while (len % 4) { chunks.push(Buffer.alloc(1)); len++; } J.buffers = [{ byteLength: len }];
  const ext = [...new Set(['EXT_texture_webp', ...mats.flatMap(m => Object.keys(m.extensions || {}))])]; J.extensionsUsed = ext; J.extensionsRequired = ['EXT_texture_webp'];
  let t = Buffer.from(JSON.stringify(J)); if (t.length % 4) t = Buffer.concat([t, Buffer.alloc(4 - t.length % 4, 32)]);
  const h = Buffer.alloc(20), b = Buffer.alloc(8); h.write('glTF', 0, 'latin1'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + t.length + len, 8); h.writeUInt32LE(t.length, 12); h.write('JSON', 16, 'latin1'); b.writeUInt32LE(len, 0); b.write('BIN\0', 4, 'latin1');
  const file = Buffer.concat([h, t, b, ...chunks]); fs.writeFileSync(path.join(ROOT, job.to), pack ? text.toString('utf8').replace(pack[1], () => file.toString('base64')) : file);
  if (process.env.PREVIEW) for (const [n, x] of pics) await sharp(x).png().toFile(path.join(process.env.PREVIEW, n + '.png'));
  const mb = (w, h) => w * h * 16 / 3 / 1048576, old = [...new Set(parts.flatMap(p => [p.col, p.emi, p.nor, p.orm, p.ao]).filter(Boolean).map(t => t))], was = new Map(); for (const [k, t] of cache) was.set(parseInt(k), t);
  console.log(`${name}：材質 ${parts.length} → ${mats.length}，貼圖 ${was.size} → ${pics.length} 張，${[...was.values()].reduce((s, t) => s + mb(t.w, t.h), 0).toFixed(1)} → ${mb(W, H).toFixed(1)} MB，${job.to}（${raw.length} → ${file.length} 位元組）`);
}

module.exports = { open, raster, resize, load };                             // tools/matcap 找回守財奴的法線圖時借用
if (require.main === module) (async () => { const names = process.argv.slice(2); for (const n of names.length ? names : Object.keys(RECIPE)) await build(n); })().catch(e => { console.error(e); process.exitCode = 1; });
