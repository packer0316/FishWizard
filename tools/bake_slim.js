/* 低面數版的怪物：從烤好的模型挑出該保留的面，存成 assets/pack_slim.js（只有面清單，頂點沿用原本的模型）。
 *
 *   node tools/bake_slim.js            重做（改了 RECIPE、或改了怪物的形體重烤 pack_sculpt.js 之後）
 *   node tools/bake_slim.js --check    只檢查有沒有過期，不寫檔（過期時結束碼是 1）
 *
 * 遊戲預設就用低面數版，網址加 ?low=0 用回原本的面數；格式與讀取在 js/sdf.js 的 slim()，兩邊要一起改。
 * 忘了重做也不會壞：對不上原本的模型時，遊戲自動用回原本的面數。
 *
 * 顏色與材質存在頂點上，頂點變少以後牙齒、眼睛的顏色會糊到旁邊，所以先用 split 分類，把邊界切開再減面。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { startServer } = require('./serve');
const { openGame } = require('./game_page');

const OUT = path.join(__dirname, '..', 'assets', 'pack_slim.js');

/* 每一塊用下面其中一種做法：
 *
 * 1. 雕出來的模型：faces = 最多幾面、times = 這一塊用幾次（沒寫 = 1）
 *      weight = 除了形狀，還要多在意法線、顏色、遮蔽、自發光（數字越大越不敢動）。顏色一定要夠高，皮帶、花紋、鬍子才不會糊掉
 *      keep(v) = 這個頂點不准動（眼睛、嘴巴）；v = { y, z, rough, emis, det1, det2, amt }
 *      split(v) = 要減到很少、顏色保不住時才用：先分類、把邊界切開，{ g: 哪一類, far: [離第 0 類的純色多遠, 第 1 類…] }。邊界會變成一格一格的，只適合牙齒、骨板這種本來就分明的
 *      pose = { bone: 第幾根骨頭, at: 軸的位置, angle }：先擺成這個姿勢再算誤差（嘴巴閉著的時候上下兩片貼在一起，看不出誤差）
 * 2. 薄片（翅膀、骨刺、牙、爪）：grid = [{ nu, nv, u: [要留的欄], v: [要留的列] }]，nu × nv 照抄 M.sheet 的格數
 *      翅膀攤平的時候幾乎是平的，用 1 的做法會被減到只剩幾面，一收起來就破；小牙齒則會整顆不見 */
const RECIPE = {
  'hydra.body': { faces: 4500, weight: { normal: 0.01, color: 0.6, ao: 0.01 }, pure: 0.24,
    split: v => ({ g: v.det2 > (v.z > -2.2 ? 0.85 : 0.5) ? 1 : 0, far: [v.det2, 1 - v.det2] }) },                       // 鱗片、骨板
  'hydra.feet': { faces: 800, weight: { normal: 0.02, color: 0.05, ao: 0.02 } },
  'hydra.head': { faces: 510, times: 9, weight: { normal: 0.03, color: 0.03, ao: 0.02 }, pure: 0.12, pose: { bone: 1, at: [0, -0.085, 0.07], angle: 0.45 },
    split: v => ({                                                                                                          // 鱗片、牙齒、眼睛、口腔
      g: v.y > 0 && v.emis > 0.5 ? 2 : v.y <= 0 && v.emis > 0.13 ? 3 : v.det2 > 0.5 && v.amt < 0.55 ? 1 : 0,
      far: [v.emis * 2 + (v.det2 > 0.3 && v.amt < 0.7 ? 1 - v.amt : 0), Math.abs(v.rough - 0.3) * 2 + v.emis + Math.abs(v.amt - 0.25), Math.abs(2.2 - v.emis), Math.abs(0.42 - v.emis) * 0.6]
    }) },

  'giant.body': { faces: 3300, weight: { normal: 0.01, color: 1, ao: 0.01 } },
  'giant.head': { faces: 3100, weight: { normal: 0.01, color: 0.35, ao: 0.01 }, keep: v => v.rough < 0.56 },               // 眼睛、嘴唇、牙齒
  'giant.hands': { faces: 1300, weight: { normal: 0.02, color: 0.3, ao: 0.02 } },
  'giant.feet': { faces: 1000, weight: { normal: 0.02, color: 0.1, ao: 0.03 } },
  'giant.nails': { grid: [{ nu: 16, nv: 10, u: [0, 2, 4, 6, 8, 12, 16], v: [0, 3, 6, 9, 10] }] },
  'giant.club': { faces: 800, weight: { normal: 0.02, color: 0.3, ao: 0.02 } },

  'dragon.body': { faces: 3200, weight: { normal: 0.01, color: 0.6, ao: 0.01, emis: 0.6 } },                               // 自發光 = 喉部與胸前的餘燼
  'dragon.head': { faces: 2500, weight: { normal: 0.02, color: 0.35, ao: 0.02, emis: 0.3 }, pose: { bone: 12, at: [0, 4.739, 3.648], angle: 0.45 }, keep: v => v.emis > 0.5 },
  'dragon.fine': { faces: 950, weight: { normal: 0.02, color: 0.2, ao: 0.02 } },
  'dragon.spikes': { grid: [
    { nu: 6, nv: 3, u: [0, 2, 4, 6], v: [0, 2, 3] },                                                                         // 背棘、骨刺
    { nu: 5, nv: 2, u: [0, 2, 3, 5], v: [0, 2] },                                                                            // 牙
    { nu: 10, nv: 10, u: [0, 2, 4, 6, 8, 10], v: [0, 3, 6, 8, 10] }] },                                                      // 爪
  'dragon.wing': { grid: [
    { nu: 80, nv: 16, u: [0, 2, 5, 8, 11, 14, 15, 18, 21, 24, 27, 28, 31, 34, 37, 39, 40, 44, 48, 52, 56, 59, 60, 64, 69, 75, 80], v: [0, 3, 7, 11, 13, 15, 16] },   // 翼膜
    { nu: 8, nv: 16, u: [0, 2, 4, 6, 8], v: [0, 6, 8, 10, 13, 15, 16] }] },                                                  // 指骨

  // 小隻的怪物：場上看起來很小，但一次會出好幾隻
  'fairy.body': { faces: 650, weight: { normal: 0.02, color: 0.2, ao: 0.02 } },
  'fairy.head': { faces: 1050, weight: { normal: 0.02, color: 0.2, ao: 0.02, emis: 0.1 }, keep: v => v.rough < 0.44 && v.det1 < 0.6 },      // 眼睛、嘴唇
  'fairy.detail': { faces: 500, weight: { normal: 0.02, color: 0.2, ao: 0.02, emis: 0.1 } },
  'fairy.leaves': { grid: [{ nu: 2, nv: 3, u: [0, 2], v: [0, 1, 3] }, { nu: 2, nv: 4, u: [0, 2], v: [0, 2, 4] }] },        // 上身的葉片、裙襬
  'fairy.wings': { grid: [{ nu: 16, nv: 5, u: [0, 2, 4, 6, 8, 10, 12, 14, 16], v: [0, 2, 3, 5] }] },

  'book.body': { faces: 1700, weight: { normal: 0.02, color: 0.3, ao: 0.02 } },
  'book.clasp': { faces: 200, weight: { normal: 0.02, color: 0.2, ao: 0.02 } },
  'book.pages': { grid: [{ nu: 2, nv: 6, u: [0, 1, 2], v: [0, 1, 2, 3, 4, 5, 6] }, { nu: 6, nv: 5, u: [0, 2, 3, 4, 5, 6], v: [0, 2, 4, 5] }] },   // 扣帶、鬆脫的書頁

  'owl.body': { faces: 1000, weight: { normal: 0.02, color: 0.4, ao: 0.02 } },
  'owl.detail': { faces: 750, weight: { normal: 0.02, color: 0.3, ao: 0.02 }, keep: v => v.y > 0.3 && v.rough < 0.5 },     // 眼睛、嘴
  'owl.wings': { grid: [
    { nu: 64, nv: 8, u: Array.from({ length: 65 }, (_, i) => i), v: [0, 2, 3, 5, 8] },                                      // 翅膀：每一欄都是羽毛的尖端或縫隙，不能少；沿著羽毛方向幾乎是直的，可以少
    { nu: 24, nv: 6, u: Array.from({ length: 25 }, (_, i) => i), v: [0, 3, 6] }] }                                          // 尾羽
};

const TYPES = { position: Float32Array, normal: Float32Array, color: Float32Array, aM: Float32Array, aD: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, index: Uint32Array };
const INIT = `window.__slim = {};
  window.SG_SLIM_REC = function (key, geo, hash) { __slim[key] = { hash: hash, geo: geo }; };
  window.__b64 = function (a) { var u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), s = ''; for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };`;

/* 開一次遊戲，收下每一塊原本的網格 */
function collect(url, full) {
  return openGame(url, INIT, async run => {
    const parts = {};
    for (const key of await run('Object.keys(__slim)')) {
      const p = parts[key] = { hash: await run(`__slim['${key}'].hash`) };
      if (!full) continue;
      const raw = await run(`(function () { var g = __slim['${key}'].geo, o = { index: __b64(new Uint32Array(g.index.array)) }; Object.keys(g.attributes).forEach(function (n) { o[n] = __b64(g.attributes[n].array); }); return o; })()`);
      for (const n in TYPES) { const b = Buffer.from(raw[n], 'base64'); p[n] = new TYPES[n](b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
    }
    return parts;
  });
}

const read = (p, i) => ({ y: p.position[i * 3 + 1], z: p.position[i * 3 + 2], rough: p.aM[i * 4], emis: p.aM[i * 4 + 2], det1: p.aD[i * 4], det2: p.aD[i * 4 + 1], amt: p.aD[i * 4 + 2] });

/* 依分類把頂點拆開：同一個位置在兩類的交界上會變成兩個頂點，各自抄自己那一類「純色」的鄰居 */
function separate(p, recipe) {
  const n = p.position.length / 3, P = p.position, group = [], far = [], members = [];
  for (let i = 0; i < n; i++) {
    const s = recipe.split(read(p, i));
    group[i] = s.g; far[i] = s.far; (members[s.g] = members[s.g] || []).push(i);
  }
  const donor = (v, g) => {
    if (group[v] === g && far[v][g] < 0.02) return v;
    let best = v, bd = Infinity;
    for (const i of members[g]) {
      const dx = P[i * 3] - P[v * 3];
      if (Math.abs(dx) >= bd) continue;
      const d = Math.hypot(dx, P[i * 3 + 1] - P[v * 3 + 1], P[i * 3 + 2] - P[v * 3 + 2]) + recipe.pure * far[i][g];
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const seen = new Map(), at = [], from = [], kind = [], index = new Uint32Array(p.index.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(q => group[p.index[t + q]]), g = a === b || a === c ? a : b === c ? b : Math.max(a, b, c);
    for (let q = 0; q < 3; q++) {
      const v = p.index[t + q], id = v * 8 + g;
      if (!seen.has(id)) { seen.set(id, at.length); at.push(v); from.push(donor(v, g)); kind.push(g); }
      index[t + q] = seen.get(id);
    }
  }
  return { at, from, kind, index };
}

const b64 = a => Buffer.from(new Uint16Array(a).buffer).toString('base64');

/* 薄片：每一張的頂點連號、一列一列排（js/sdf.js 的 sheet），照 grid 挑出要留的行列 */
function thin(p, recipe) {
  const I = p.index, map = new Map(), v = [], d = [], put = i => { if (!map.has(i)) { map.set(i, v.length); v.push(i); } d.push(map.get(i)); };
  for (let t = 0, base = 0; t < I.length;) {
    const back = I[t + 1] !== base + 1, W = (back ? I[t + 1] : I[t + 2]) - base, top = n => { let m = 0; for (let k = t; k < t + n; k++) m = Math.max(m, I[k]); return m; };      // back = 雙面薄片的背面，面的方向相反
    const g = recipe.grid.find(q => { const n = q.nu * q.nv * 6, next = base + W * (q.nv + 1); return q.nu === W - 1 && t + n <= I.length && top(n) === next - 1 && (t + n === I.length || I[t + n] === next); });
    if (I[t] !== base || !g) throw new Error(`薄片的格數對不上：nu = ${W - 1}`);
    for (let j = 1; j < g.v.length; j++) for (let i = 1; i < g.u.length; i++) {
      const [a, b, c, e] = [[j - 1, i - 1], [j - 1, i], [j, i - 1], [j, i]].map(q => base + g.v[q[0]] * W + g.u[q[1]]);
      (back ? [a, c, b, b, c, e] : [a, b, c, b, e, c]).forEach(put);
    }
    t += g.nu * g.nv * 6; base += W * (g.nv + 1);
  }
  return { pack: { h: p.hash, v: b64(v), d: b64(d) }, faces: d.length / 3, verts: v.length };
}

function reduce(simplifier, p, recipe) {
  if (p.position.length / 3 > 65535) throw new Error('頂點超過 65535，格式放不下');
  if (recipe.grid) return thin(p, recipe);
  const n = p.position.length / 3, all = Array.from({ length: n }, (_, i) => i);
  const s = recipe.split ? separate(p, recipe) : { at: all, from: all, kind: null, index: p.index }, m = s.at.length;
  const pos = new Float32Array(m * 3), attr = new Float32Array(m * 8), lock = new Uint8Array(m), W = recipe.weight, K = recipe.pose;
  s.at.forEach((v, i) => {
    let x = p.position[v * 3], y = p.position[v * 3 + 1], z = p.position[v * 3 + 2];
    if (K) {
      let w = 0;
      for (let q = 0; q < 4; q++) if (p.skinIndex[v * 4 + q] === K.bone) w += p.skinWeight[v * 4 + q];
      const dy = y - K.at[1], dz = z - K.at[2], c = Math.cos(K.angle), k = Math.sin(K.angle);
      y += w * (dy * c - dz * k - dy); z += w * (dy * k + dz * c - dz);
    }
    pos.set([x, y, z], i * 3);
    const c = s.from[i] * 3;
    if (recipe.keep && recipe.keep(read(p, v))) lock[i] = 1;
    attr.set([p.normal[v * 3], p.normal[v * 3 + 1], p.normal[v * 3 + 2], Math.sqrt(p.color[c]), Math.sqrt(p.color[c + 1]), Math.sqrt(p.color[c + 2]), s.kind ? s.kind[i] : p.aM[v * 4 + 2], p.aD[v * 4 + 3]], i * 8);
  });
  const [out, err] = simplifier.simplifyWithAttributes(s.index, pos, 3, attr, 8, [W.normal, W.normal, W.normal, W.color, W.color, W.color, s.kind ? 0 : W.emis || 0, W.ao], lock, recipe.faces * 3, 1);
  const map = new Map(), v = [], c = [], d = [];
  for (const i of out) { if (!map.has(i)) { map.set(i, v.length); v.push(s.at[i]); c.push(s.from[i]); } d.push(map.get(i)); }
  const pack = { h: p.hash, v: b64(v), d: b64(d) };
  if (c.some((x, i) => x !== v[i])) pack.c = b64(c);
  return { pack, faces: d.length / 3, verts: v.length, error: err * simplifier.getScale(pos, 3) };
}

if (require.main === module) (async function () {
  const site = await startServer();
  try {
    if (process.argv.includes('--check')) {
      const parts = await collect(site.url + 'index.html', false), sandbox = {};
      new Function('window', fs.readFileSync(OUT, 'utf8'))(sandbox);
      const old = Object.keys(RECIPE).filter(k => !parts[k] || !sandbox.ASSETS.slim[k] || sandbox.ASSETS.slim[k].h !== parts[k].hash);
      if (old.length) { console.error('過期，請執行 node tools/bake_slim.js：' + old.join('、')); process.exitCode = 1; } else console.log(`檢查通過：${Object.keys(RECIPE).length} 塊都對得上`);
      return;
    }
    const { MeshoptSimplifier } = await import('meshoptimizer');
    await MeshoptSimplifier.ready;
    MeshoptSimplifier.useExperimentalFeatures = true;
    const parts = await collect(site.url + 'index.html', true), pack = {}, sum = {};
    for (const key in RECIPE) {
      if (!parts[key]) throw new Error('遊戲裡沒有這一塊：' + key);
      const r = reduce(MeshoptSimplifier, parts[key], RECIPE[key]), name = key.split('.')[0], k = RECIPE[key].times || 1;
      pack[key] = r.pack; sum[name] = sum[name] || [0, 0];
      sum[name][0] += parts[key].index.length / 3 * k; sum[name][1] += r.faces * k;
      console.log(`${key}：${parts[key].index.length / 3} → ${r.faces} 面${k > 1 ? ` × ${k}` : ''}${r.error === undefined ? '' : `，誤差約 ${(r.error * 100).toFixed(1)} 公分`}`);
    }
    const js = '/* 由 tools/bake_slim.js 產生，不要手改 */\nwindow.ASSETS=window.ASSETS||{};window.ASSETS.slim=' + JSON.stringify(pack) + ';\n';
    fs.writeFileSync(OUT, js);
    for (const n in sum) console.log(`${n} 合計 ${sum[n][0]} → ${sum[n][1]} 面`);
    console.log(`→ assets/pack_slim.js ${js.length} 位元組`);
  } finally { await site.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
