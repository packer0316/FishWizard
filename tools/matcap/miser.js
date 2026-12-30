/* 守財奴的法線圖：砍貼圖的時候（tools/cut_maps.js）拿掉了，從 git 歷史裡的舊模型找回來，照現在那張大圖的排法放回去。
 * 臉、手、鐵件用原本的；衣服、麻袋、繩子原本就沒有，從顏色圖推：花紋、織線比旁邊亮的地方當成凸的。
 * 大小是顏色圖的一半。圖檔上下顛倒存（遊戲載入單張圖會翻一次，模型的貼圖座標不翻） */
'use strict';
const fs = require('fs'), path = require('path'), sharp = require('sharp'), { execFileSync } = require('child_process');
const C = require('../cut_maps'), JOB = require('../cut_maps.json').miser, ROOT = path.join(__dirname, '../..');
const WEAVE = 2.6, FLAT = 9;                                                 // 織紋的強度；比這更大片的明暗不算凹凸（格）

module.exports = async function () {
  const old = C.open(execFileSync('git', ['show', JOB.rev + ':' + JOB.from], { cwd: process.env.CUT_GIT || ROOT, maxBuffer: 1 << 28 })), now = C.open(fs.readFileSync(path.join(ROOT, JOB.to)));
  const [W, H] = JOB.size, n = W * H, out = new Float32Array(n * 4), done = new Uint8Array(n), cloth = new Uint8Array(n), prims = g => g.J.meshes.flatMap(m => m.primitives), A = prims(old), B = prims(now);
  for (let i = 0; i < n; i++) out[i * 4 + 2] = out[i * 4 + 3] = 1;
  const seen = new Set();
  for (let i = 0; i < A.length; i++) {
    const m = old.J.materials[A[i].material]; if (A[i].attributes.TEXCOORD_0 === undefined || B[i].attributes.TEXCOORD_0 === undefined) continue;
    const u = old.floats(A[i].attributes.TEXCOORD_0), v = now.floats(B[i].attributes.TEXCOORD_0), ix = now.read(B[i].indices), hit = [];
    C.raster(v, ix, W, H, q => hit.push(q));
    if (!m.normalTexture) { if (!JOB.parts[m.name].vertex) hit.forEach(q => { cloth[q] = 1; }); continue; }
    // 舊貼圖座標 → 新的位置：每一軸是 位移 + 倍率
    const box = [0, 1].map(c => { let a = 0, b = 0; for (let k = 0; k < u.length / 2; k++) { if (u[k * 2 + c] < u[a * 2 + c]) a = k; if (u[k * 2 + c] > u[b * 2 + c]) b = k; } const S = [W, H][c], s = (v[b * 2 + c] - v[a * 2 + c]) * S / (u[b * 2 + c] - u[a * 2 + c]); return [v[a * 2 + c] * S - u[a * 2 + c] * s, s]; });
    const [x0, w] = box[0].map(Math.round), [y0, h] = box[1].map(Math.round), t = await C.load(old.blob(old.source(m.normalTexture)), 'normal'), d = C.resize(t.d, t.w, t.h, w, h, 4), k = m.normalTexture.scale === undefined ? 1 : m.normalTexture.scale;
    if (!seen.has(m.name)) { seen.add(m.name); console.log('  守財奴', m.name, `${t.w}×${t.h} → [${x0}, ${y0}, ${w}, ${h}]`); }
    hit.forEach(q => { const X = Math.min(w - 1, Math.max(0, q % W - x0)), Y = Math.min(h - 1, Math.max(0, (q / W | 0) - y0)), o = (Y * w + X) * 4; out[q * 4] = d[o] * k; out[q * 4 + 1] = d[o + 1] * k; out[q * 4 + 2] = Math.max(0.05, d[o + 2]); done[q] = 1; });
  }
  // 織紋：亮度減掉附近的平均（只算同一塊布裡面的格子）
  const img = await C.load(now.blob(now.source({ index: 0 })), 'data'), L = Float32Array.from({ length: n }, (_, i) => 0.35 * img.d[i * 4] + 0.55 * img.d[i * 4 + 1] + 0.1 * img.d[i * 4 + 2]), S = new Float64Array((W + 1) * (H + 1)), N = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = y * W + x, o = (y + 1) * (W + 1) + x + 1; for (const [T, a] of [[S, cloth[q] * L[q]], [N, cloth[q]]]) T[o] = a + T[o - 1] + T[o - W - 1] - T[o - W - 2]; }
  const sum = (T, x, y) => { const a = Math.max(0, x - FLAT), b = Math.min(W, x + FLAT + 1), c = Math.max(0, y - FLAT), d = Math.min(H, y + FLAT + 1); return T[d * (W + 1) + b] - T[c * (W + 1) + b] - T[d * (W + 1) + a] + T[c * (W + 1) + a]; };
  const high = (x, y) => L[y * W + x] - sum(S, x, y) / sum(N, x, y);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const q = y * W + x; if (done[q] || !cloth[q] || !cloth[q - 1] || !cloth[q + 1] || !cloth[q - W] || !cloth[q + W]) continue;
    const dx = (high(x + 1, y) - high(x - 1, y)) * WEAVE, dy = (high(x, y + 1) - high(x, y - 1)) * WEAVE, l = Math.hypot(dx, dy, 1); out[q * 4] = -dx / l; out[q * 4 + 1] = dy / l; out[q * 4 + 2] = 1 / l;
  }
  const w = W / 2, h = H / 2, s = C.resize(out, W, H, w, h, 4), px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) { const v = [s[i * 4], s[i * 4 + 1], s[i * 4 + 2]], l = Math.hypot(...v) || 1; for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.round((v[c] / l * 0.5 + 0.5) * 255); }
  return sharp(px, { raw: { width: w, height: h, channels: 3 } }).flip().webp({ quality: 90, smartSubsample: true }).toBuffer();
};
