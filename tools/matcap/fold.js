/* 重複的面共用同一塊貼圖：左右對稱的翅膀、九顆一樣的頭。
 *   split(網格) → { keep: 要攤平的三角形, twin: 每個三角形照抄哪一個（-1 = 自己）, corner: 三個角各對到哪個角 }
 *   merge(網格, split 的結果, 攤平的結果) → { map, uv, idx } */
'use strict';
const un = (s, C) => { const b = Buffer.from(s, 'base64'); return new C(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

function split(m, copies) {
  const P = un(m.pos, Float32Array), I = un(m.idx, Uint32Array), G = un(m.grp, Uint8Array), n = I.length / 3, twin = new Int32Array(n).fill(-1), corner = new Uint8Array(n * 3), q = x => Math.round(x * 2500), seen = new Map(), keep = [];
  const name = (v, s) => q(P[v * 3] * s) + ',' + q(P[v * 3 + 1]) + ',' + q(P[v * 3 + 2]);
  for (let t = 0; t < n; t++) {
    if (copies && t >= copies.from + copies.tris) { const o = copies.from + (t - copies.from) % copies.tris; twin[t] = o; for (let c = 0; c < 3; c++) corner[t * 3 + c] = c; continue; }
    let hit = null;
    for (const s of [1, -1]) {
      const k = [0, 1, 2].map(c => name(I[t * 3 + c], s)), key = G[t] + '|' + k.slice().sort().join('|'), o = seen.get(key);
      if (!o || new Set(k).size < 3) continue;
      const c = k.map(x => o.k.indexOf(x)), even = (c[0] + 1) % 3 === c[1];      // 頂點順序相同 = 朝同一邊；左右鏡射過的剛好相反
      if (even === (s > 0)) { hit = [o.t, c]; break; }                           // 正反面不共用：羽毛的底面顏色跟正面不一樣
    }
    if (hit) { twin[t] = hit[0]; hit[1].forEach((c, i) => { corner[t * 3 + i] = c; }); continue; }
    const k = [0, 1, 2].map(c => name(I[t * 3 + c], 1)); seen.set(G[t] + '|' + k.slice().sort().join('|'), { t, k }); keep.push(t);
  }
  const idx = new Uint32Array(keep.length * 3), grp = new Uint8Array(keep.length); keep.forEach((t, i) => { idx.set(I.subarray(t * 3, t * 3 + 3), i * 3); grp[i] = G[t]; });
  return { keep, twin, corner, job: { pos: m.pos, nor: m.nor, idx: b64(idx), grp: b64(grp) } };
}

/* 攤平後的三角形順序：照組別重排過，所以用「舊頂點三個一組」對回去 */
function merge(m, f, lay) {
  const I = un(m.idx, Uint32Array), G = un(m.grp, Uint8Array), n = I.length / 3, map = un(lay.map, Uint32Array), uv = un(lay.uv, Float32Array), J = un(lay.idx, Uint32Array), scale = Math.max(...G) + 1, order = [];
  for (let g = 0; g < scale; g++) f.keep.forEach(t => { if (G[t] === g) order.push(t); });
  if (order.length * 3 !== J.length) throw Error('攤平後的面數對不上');
  const at = new Float32Array(n * 6); order.forEach((t, i) => { for (let c = 0; c < 3; c++) { const v = J[i * 3 + c]; if (map[v] !== I[t * 3 + c]) throw Error('攤平後的頂點對不上'); at[t * 6 + c * 2] = uv[v * 2]; at[t * 6 + c * 2 + 1] = uv[v * 2 + 1]; } });
  for (let t = 0; t < n; t++) if (f.twin[t] >= 0) for (let c = 0; c < 3; c++) { const o = f.twin[t] * 6 + f.corner[t * 3 + c] * 2; at[t * 6 + c * 2] = at[o]; at[t * 6 + c * 2 + 1] = at[o + 1]; }
  const made = new Map(), M = [], U = [], out = new Uint32Array(n * 3);
  for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) { const v = I[t * 3 + c], x = Math.round(at[t * 6 + c * 2] * 65535), y = Math.round(at[t * 6 + c * 2 + 1] * 65535), k = v + '/' + x + '/' + y; let i = made.get(k); if (i === undefined) { i = M.length; made.set(k, i); M.push(v); U.push(x / 65535, y / 65535); } out[t * 3 + c] = i; }
  return { map: Uint32Array.from(M), uv: Float32Array.from(U), idx: out, own: Uint8Array.from(f.twin, x => x < 0 ? 1 : 0) };
}
module.exports = { split, merge, un, b64 };
