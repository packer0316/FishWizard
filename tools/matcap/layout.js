/* 雕塑怪：讀出網格 → 重複的面合起來 → 攤平（unwrap.py）→ 每個新頂點的貼圖座標 */
'use strict';
const path = require('path'), { spawn } = require('child_process'), F = require('./fold'), un = F.un, b64 = F.b64;
const PY = process.env.MATCAP_PY || 'python';

exports.python = python;
function python(job) {
  return new Promise((ok, no) => {
    const p = spawn(PY, [path.join(__dirname, 'unwrap.py')]); let s = '', e = '';
    p.stdout.on('data', d => { s += d; }); p.stderr.on('data', d => { e += d; }); p.on('error', no);
    p.on('close', c => c ? no(Error('unwrap.py：' + e.slice(-800))) : ok(JSON.parse(s))); p.stdin.end(JSON.stringify(job));
  });
}
exports.layout = async function (key, m, r, copies) {
  const f = F.split(m, copies), o = (await python({ [key]: Object.assign(f.job, { size: r.size, pad: r.pad || 2, scale: r.scale, flat: r.flat === undefined ? -1 : r.flat, cost: r.cost || 8, bend: r.bend || 0.8 }) }))[key], l = F.merge(m, f, o), n = l.idx.length / 3;
  // 攤平的翅膀四面共用：只畫左邊朝上的那一面；其他重複的面也不重畫
  const P = un(m.pos, Float32Array), I = un(m.idx, Uint32Array), G = un(m.grp, Uint8Array), draw = [];
  for (let t = 0; t < n; t++) {
    if (!l.own[t]) continue;
    if (G[t] === r.flat) { const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(q => P[I[t * 3 + k] * 3 + q])), up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if (a[0] + b[0] + c[0] > 0 || up <= 0) continue; }
    draw.push(l.idx[t * 3], l.idx[t * 3 + 1], l.idx[t * 3 + 2]);
  }
  return { map: l.map, uv: l.uv, idx: l.idx, draw: Uint32Array.from(draw), note: `攤平 ${f.keep.length}/${n} 面、${o.charts} 塊、用掉 ${(o.use * 100).toFixed(0)}%、每公尺 ${o.density.toFixed(0)} 格、頂點 ${o.verts[0]}→${l.map.length}` };
};

/* 九頭蛇斬落後拉近看的那顆頭（面比較多）：照身上那顆頭的貼圖座標投影過去，不另外佔貼圖。
 * 兩邊都用頭部的局部座標（aS）對位；牙齒、角、眼睛、舌頭（tail 個三角形）兩邊是同一份，直接照抄 */
exports.near = function (m, low, lay, copies, tail) {
  const S = un(m.aS, Float32Array), I = un(m.idx, Uint32Array), n = I.length / 3, LS = un(low.aS, Float32Array), LI = un(low.idx, Uint32Array), U = lay.uv, J = lay.idx, at = (A, v) => [A[v * 4], A[v * 4 + 1], A[v * 4 + 2]], sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const T = []; for (let t = copies.from; t < copies.from + copies.tris - tail; t++) { const v = [0, 1, 2].map(k => LI[t * 3 + k]), p = v.map(i => at(LS, i)), e = sub(p[1], p[0]), f = sub(p[2], p[0]); T.push({ w: LS[v[0] * 4 + 3], p, e, f, uv: [0, 1, 2].map(k => [U[J[t * 3 + k] * 2], U[J[t * 3 + k] * 2 + 1]]) }); }
  const bary = (o, q) => { const d = sub(q, o.p[0]), a = dot(o.e, o.e), b = dot(o.e, o.f), c = dot(o.f, o.f), x = dot(d, o.e), y = dot(d, o.f), D = a * c - b * b || 1e-12, u = (c * x - b * y) / D, v = (a * y - b * x) / D; return [u, v]; };
  const made = new Map(), M = [], UV = [], idx = new Uint32Array(n * 3);
  for (let t = 0; t < n; t++) {
    const v = [0, 1, 2].map(k => I[t * 3 + k]); let uv;
    if (t >= n - tail) { const s = copies.from + copies.tris - (n - t); uv = [0, 1, 2].map(k => [U[J[s * 3 + k] * 2], U[J[s * 3 + k] * 2 + 1]]); }
    else {
      const p = v.map(i => at(S, i)), c = [0, 1, 2].map(q => (p[0][q] + p[1][q] + p[2][q]) / 3), w = S[v[0] * 4 + 3], pn = [(p[1][1] - p[0][1]) * (p[2][2] - p[0][2]) - (p[1][2] - p[0][2]) * (p[2][1] - p[0][1]), (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2]), (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0])], pl = Math.hypot(...pn) || 1; let best = null, bd = 1e9;
      for (const o of T) { if (o.w !== w) continue; const [a, b] = bary(o, c), u1 = Math.max(0, a), u2 = Math.max(0, b), s = Math.max(1, u1 + u2), q = [0, 1, 2].map(i => o.p[0][i] + o.e[i] * u1 / s + o.f[i] * u2 / s), on = [o.e[1] * o.f[2] - o.e[2] * o.f[1], o.e[2] * o.f[0] - o.e[0] * o.f[2], o.e[0] * o.f[1] - o.e[1] * o.f[0]], d = Math.hypot(...sub(q, c)) + 0.03 * (1 - dot(on, pn) / ((Math.hypot(...on) || 1) * pl)); if (d < bd) { bd = d; best = o; } }
      uv = p.map(q => { const [a, b] = bary(best, q); return [0, 1].map(i => best.uv[0][i] + (best.uv[1][i] - best.uv[0][i]) * a + (best.uv[2][i] - best.uv[0][i]) * b); });
    }
    uv.forEach((q, k) => { const x = Math.round(Math.min(1, Math.max(0, q[0])) * 65535), y = Math.round(Math.min(1, Math.max(0, q[1])) * 65535), id = v[k] + '/' + x + '/' + y; let i = made.get(id); if (i === undefined) { i = M.length; made.set(id, i); M.push(v[k]); UV.push(x / 65535, y / 65535); } idx[t * 3 + k] = i; });
  }
  return { map: Uint32Array.from(M), uv: Float32Array.from(UV), idx, draw: idx, note: `近看的頭 ${n} 面、頂點 ${M.length}` };
};
