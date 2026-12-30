/* 預先烤好雕塑網格：把 js/sdf.js 現場雕的怪物與表演道具存成 assets/pack_sculpt.js，載入時直接讀，不用每次重雕。
 *
 *   node tools/bake_sculpts.js            重烤（改了 js/creatures/、js/dice.js、js/wheel.js 的形體，或 js/sdf.js 的演算法之後）
 *   node tools/bake_sculpts.js --check    只檢查有沒有過期，不寫檔（上傳平台之前跑；過期時結束碼是 1）
 *
 * 用無頭 Chrome 開遊戲（環境變數 CHROME 可以指定 chrome.exe 的位置），收下每個模型雕好的頂點，量化、壓縮後寫檔，最後重開一次遊戲確認全部讀得到。
 * 忘了重烤也不會顯示舊的外形：指紋對不上的模型會現場雕，只是載入變慢。格式說明在 js/sdf.js 的 unpack()，兩邊要一起改。 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { startServer } = require('./serve');
const { openGame } = require('./game_page');

const OUT = path.join(__dirname, '..', 'assets', 'pack_sculpt.js');
const FIELDS = { pos: Float32Array, nrm: Float32Array, col: Float32Array, aM: Float32Array, aD: Float32Array, sIdx: Uint16Array, sW: Float32Array, idx: Uint32Array, cells: Int32Array };
/* 量化的精細度：位置 = 一格的幾分之一、法線 = 1 的幾分之一、顏色與材質 = 該通道範圍的幾分之一、權重 = 1 的幾分之一 */
const PRECISION = { pos: 128, nrm: 1024, col: 1023, mat: 255, weight: 255 };

/* 開一次遊戲，回傳每個模型的 { key, hit（讀到烤好的）, verts, tris, cell, grid }；raw = 連頂點資料一起拿 */
function visit(url, raw) {
  // 雕好的當下就複製一份：怪物程式之後會改這些頂點（例如放大頭部）、再合併成一整隻
  const init = `window.__rec = [];
    window.SG_SCULPT_REC = function (key, model, hit) {
      var g = model.geometry, a = g.attributes, r = { key: key, hit: hit, cell: model.cell, grid: model.stats.grid, verts: model.stats.verts, tris: model.stats.tris,
        from: (new Error().stack.match(/\\/([\\w-]+)\\.js(?!.*sdf\\.js)/g) || []).map(function (x) { return x.slice(1, -3); }).filter(function (x) { return x !== 'sdf'; })[0] || '?' };
      if (${!!raw}) r.data = { pos: a.position.array.slice(), nrm: a.normal.array.slice(), col: a.color.array.slice(), aM: a.aM.array.slice(), aD: a.aD.array.slice(),
        sIdx: a.skinIndex.array.slice(), sW: a.skinWeight.array.slice(), idx: new Uint32Array(g.index.array), cells: new Int32Array(model.lattice.cells) }, r.org = model.lattice.org;
      __rec.push(r);
    };
    window.__b64 = function (arr) { var u = new Uint8Array(arr.buffer), s = '', i; for (i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };`;
  return openGame(url, init, async run => {
    const list = await run('__rec.map(function (r) { return { key: r.key, from: r.from, hit: r.hit, cell: r.cell, grid: r.grid, org: r.org, verts: r.verts, tris: r.tris }; })');
    if (raw) for (let i = 0; i < list.length; i++) {
      const d = await run(`(function () { var d = __rec[${i}].data, o = {}; Object.keys(d).forEach(function (k) { o[k] = __b64(d[k]); }); return o; })()`);
      list[i].data = {};
      for (const k in FIELDS) { const b = Buffer.from(d[k], 'base64'); list[i].data[k] = new FIELDS[k](b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
    }
    return list;
  });
}

/* 每個檔案各有幾塊：giant 6、hydra 3 … */
function tally(list) {
  const by = {};
  list.forEach(m => { by[m.from] = (by[m.from] || 0) + 1; });
  return Object.keys(by).map(k => k + ' ' + by[k]).join('、');
}

/* 一個模型 → 量化、分位元組排列（解碼與格式說明在 js/sdf.js 的 unpack） */
function encode(m) {
  const D = m.data, n = m.verts, [nx, ny] = m.grid, nxy = nx * ny, cells = D.cells, bytes = [], c = [], jumps = [];
  const split = (z, count) => { const out = Buffer.alloc(n * count); for (let b = 0; b < count; b++) for (let i = 0; i < n; i++) out[b * n + i] = z[i] >>> (8 * b); return out; };
  function channel(arr, size, k, step) {               // 直接存、存差值，哪個壓得小用哪個
    let lo = Infinity, hi = -Infinity;
    for (let v = 0; v < n; v++) { const x = arr[v * size + k]; if (x < lo) lo = x; if (x > hi) hi = x; }
    if (!(hi - lo > 1e-6)) { c.push([+lo.toPrecision(7)]); return; }
    const st = Math.max(step(hi - lo), (hi - lo) / 65535), q = new Int32Array(n), z = new Int32Array(n);
    for (let v = 0; v < n; v++) q[v] = Math.round((arr[v * size + k] - lo) / st);
    const count = (hi - lo) / st < 255.5 ? 1 : 2, shift = 32 - 8 * count;
    for (let v = 0, last = 0; v < n; v++) { const d = (q[v] - last) << shift >> shift; last = q[v]; z[v] = (d << 1) ^ (d >> 31); }
    const a = split(q, count), b = split(z, count), delta = zlib.gzipSync(b).length < zlib.gzipSync(a).length;
    c.push([+lo.toPrecision(9), +st.toPrecision(9), count, delta ? 1 : 0]);
    bytes.push(delta ? b : a);
  }

  // 格子與面：每個四邊形的第三個角是自己這一格的頂點，所以記在那個頂點上就好
  const gap = new Int32Array(n), flags = new Int32Array(n), at = new Map(), U = [nx, 1, 1], V = [nxy, nxy, nx];
  for (let v = 0; v < n; v++) { at.set(cells[v], v); const g = cells[v] - (v ? cells[v - 1] : 0); if (g >= 65535) { gap[v] = 65535; jumps.push(g); } else gap[v] = g; }
  for (let i = 0; i < D.idx.length; i += 6) {
    const q = D.idx.subarray(i, i + 6), cut = q[0] === q[3] && q[2] === q[4], a = q[0], b = q[1], me = cut ? q[2] : q[4], d = q[5];
    let axis = -1, swap = 0;
    for (let k = 0; k < 3; k++) if (at.get(cells[me] - U[k] - V[k]) === a) {
      const B = at.get(cells[me] - V[k]), E = at.get(cells[me] - U[k]);
      if (B === b && E === d) { axis = k; swap = 0; } else if (B === d && E === b) { axis = k; swap = 1; }
    }
    if (axis < 0) throw new Error('四邊形對不回格子：' + m.key + ' #' + i / 6);
    flags[me] |= (1 | swap << 1 | (cut ? 4 : 0)) << (3 * axis);
  }
  bytes.push(split(gap, 2), split(flags, 2));

  const local = new Float32Array(n * 3), oct = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) {
    const e = cells[v], ijk = [e % nx, Math.floor(e % nxy / nx), Math.floor(e / nxy)];
    for (let k = 0; k < 3; k++) local[v * 3 + k] = (D.pos[v * 3 + k] - m.org[k]) / m.cell - ijk[k];
    let x = D.nrm[v * 3], y = D.nrm[v * 3 + 1]; const z = D.nrm[v * 3 + 2], s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    x /= s; y /= s;
    if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox < 0 ? -1 : 1); y = (1 - Math.abs(ox)) * (y < 0 ? -1 : 1); }
    oct[v * 2] = x; oct[v * 2 + 1] = y;
  }
  const P = PRECISION;
  for (let k = 0; k < 3; k++) channel(local, 3, k, () => 1 / P.pos);
  for (let k = 0; k < 2; k++) channel(oct, 2, k, () => 1 / P.nrm);
  for (let k = 0; k < 3; k++) channel(D.col, 3, k, r => r / P.col);
  for (let k = 0; k < 4; k++) channel(D.aM, 4, k, r => r / P.mat);
  for (let k = 0; k < 4; k++) channel(D.aD, 4, k, r => r / P.mat);
  for (let k = 0; k < 4; k++) channel(D.sIdx, 4, k, () => 1);
  for (let k = 0; k < 4; k++) channel(D.sW, 4, k, () => 1 / P.weight);
  const out = { n, t: D.idx.length, g: m.grid, o: m.org, h: m.cell, c, d: Buffer.concat(bytes).toString('base64') };
  if (jumps.length) out.j = jumps;
  return out;
}

module.exports = { visit, encode, PRECISION };

if (require.main === module) (async function () {
  const site = await startServer(), check = process.argv.includes('--check');
  try {
    if (!check) {
      const list = await visit(site.url + 'index.html?bake=0&matcap=0', true), pack = {};
      if (!list.length) throw new Error('沒有收到任何模型');
      list.forEach(m => { pack[m.key] = encode(m); });
      const js = '/* 由 tools/bake_sculpts.js 產生，不要手改 */\nwindow.ASSETS=window.ASSETS||{};window.ASSETS.sculpt=' + JSON.stringify(pack) + ';\n';
      fs.writeFileSync(OUT, js);
      const sum = k => list.reduce((a, m) => a + m[k], 0);
      console.log(`烤好 ${list.length} 個模型（${sum('verts')} 頂點、${sum('tris')} 面）→ assets/pack_sculpt.js ${js.length} 位元組，gzip 後 ${zlib.gzipSync(js).length}`);
      console.log('  來源：' + tally(list));
    }
    const seen = await visit(site.url + 'index.html?matcap=0', false), miss = seen.filter(m => !m.hit);
    if (miss.length) { console.error(`${miss.length}／${seen.length} 個模型沒有對應的烘焙檔：` + tally(miss)); process.exitCode = 1; }
    else console.log(`檢查通過：${seen.length} 個模型都讀到烤好的網格`);
  } finally { await site.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
