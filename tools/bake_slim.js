/* 低面數版的怪物與道具：從烤好的模型挑出該保留的面，存成 assets/pack_slim.js（只有面清單，頂點沿用原本的模型）。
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

/* 貪婪寶箱的鐵件只有幾公釐厚：側面與貼著木板的背面都看不到，只留朝外的那一面。board(part) = 木板那一塊，keep(part) = 整塊都要留 */
const uvOf = (p, v) => [p.uv[v * 2], p.uv[v * 2 + 1]], thick = c => Math.min(...c.size) > 0.0105 && Math.max(...c.size) < 0.1, bar = c => { const [, b, a] = c.size.slice().sort((x, y) => x - y); return a > 0.4 && b < 0.08; };
const proud = (p, v, c) => [0, 1, 2].map(q => { const x = p.position[v * 3 + q]; return c.size[q] < 0.0135 ? c.at[q] + (x - c.at[q]) * 3 : x; });      // 鐵片只比木板高幾公釐：厚度方向的誤差算三倍，不然會被壓進木頭裡
function plates(board, keep) {
  return (p, parts) => {
    const at = i => [0, 1, 2].map(q => p.position[i * 3 + q]), sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
    const face = (a, b, c) => { const u = sub(b, a), v = sub(c, a); return unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); };
    const wood = [], out = [], each = (c, fn) => { for (let t = 0; t < c.index.length; t += 3) fn([0, 1, 2].map(q => c.verts[c.index[t + q]])); };
    parts.filter(board).forEach(c => each(c, i => { const [a, b, d] = i.map(at); wood.push([a, sub(b, a), sub(d, a), face(a, b, d)]); }));
    const outward = (x, n) => {                                              // 跟附近的木板有多同向。箱子的邊邊離兩、三片木板一樣近，只看最近的那片會把整條鐵邊丟掉
      const l = wood.map(([a, u, v, m]) => {
        const w = sub(x, a), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), D = uu * vv - uv * uv || 1e-12, s = Math.max(0, Math.min(1, (vv * wu - uv * wv) / D)), t = Math.max(0, Math.min(1 - s, (uu * wv - uv * wu) / D));
        return [Math.hypot(...sub(x, a.map((e, i) => e + u[i] * s + v[i] * t))), dot(m, n)];
      }), near = Math.min(...l.map(e => e[0]));
      return Math.max(...l.filter(e => e[0] < near + 0.012).map(e => e[1]));
    };
    for (const c of parts) { const all = board(c) || keep(c); each(c, i => { const [a, b, d] = i.map(at); if (all || outward(a.map((e, q) => (e + b[q] + d[q]) / 3), face(a, b, d)) >= 0.4) out.push(...i); }); }
    return Uint32Array.from(out);
  };
}

/* 每一塊用下面其中一種做法：
 *
 * 1. 雕出來的模型：faces = 最多幾面、times = 這一塊用幾次（沒寫 = 1）
 *      weight = 除了形狀，還要多在意法線、顏色、遮蔽、自發光（數字越大越不敢動）。顏色一定要夠高，皮帶、花紋、鬍子才不會糊掉
 *      keep(v) = 這個頂點不准動（眼睛、嘴巴）；v = { y, z, rough, emis, det1, det2, amt }
 *      split(v) = 要減到很少、顏色保不住時才用：先分類、把邊界切開，{ g: 哪一類, far: [離第 0 類的純色多遠, 第 1 類…] }。邊界會變成一格一格的，只適合牙齒、骨板這種本來就分明的
 *      pose = { bone: 第幾根骨頭, at: 軸的位置, angle }：先擺成這個姿勢再算誤差（嘴巴閉著的時候上下兩片貼在一起，看不出誤差）
 * 2. 薄片（翅膀、骨刺、牙、爪）：grid = [{ nu, nv, u: [要留的欄], v: [要留的列] }]，nu × nv 照抄 M.sheet 的格數
 *      翅膀攤平的時候幾乎是平的，用 1 的做法會被減到只剩幾面，一收起來就破；小牙齒則會整顆不見
 * 3. 道具（寶箱的木箱、骰子、命輪、拉霸石機）：有寫 crease 或 parts 的就是，欄位說明在下面的 hard()。處刑台是方塊組成的，直接在 js/scaffold.js 裡少切幾面 */
/* 埋在地面下的面丟掉 */
const buried = p => { const out = []; for (let i = 0; i < p.index.length; i += 3) { const t = [p.index[i], p.index[i + 1], p.index[i + 2]]; if (Math.max(...t.map(v => p.position[v * 3 + 1])) > -0.13) out.push(...t); } return Uint32Array.from(out); };

const RECIPE = {
  'hydra.body': { faces: 3310, weight: { normal: 0.03, color: 0, ao: 0.02 } },                                              // 顏色、腹甲、嘴巴都由著色器逐點算，減面只要顧形狀
  'hydra.feet': { faces: 690, weight: { normal: 0.02, color: 0.05, ao: 0.02 } },
  'hydra.skull': { faces: 200, times: 9, weight: { normal: 0.03, color: 0, ao: 0.02 } },                                    // 身上的九顆頭：上半、下顎各自減面
  'hydra.jaw': { faces: 100, times: 9, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'hydra.skullNear': { faces: 1100, weight: { normal: 0.03, color: 0, ao: 0.02 } },                                         // 斬落後拉近看的那一顆
  'hydra.jawNear': { faces: 500, weight: { normal: 0.03, color: 0, ao: 0.02 } },

  // 鷹嘴獸：花紋（羽、毛、鱗、皮革、金飾）都由著色器逐點算，減面只要顧形狀；布塊、羽片、金飾是直接寫頂點的，不在這裡
  'hippogriff.body': { faces: 1700, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'hippogriff.skull': { faces: 760, weight: { normal: 0.03, color: 0, ao: 0.02 } },                                        // 臉會拉得很近
  'hippogriff.jaw': { faces: 170, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'hippogriff.feet': { faces: 620, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'hippogriff.hoof': { faces: 330, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'hippogriff.saddle': { faces: 520, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'hippogriff.bag': { faces: 190, times: 2, weight: { normal: 0.03, color: 0, ao: 0.02 } },

  'giant.body': { faces: 1900, weight: { normal: 0.01, color: 1, ao: 0.01 } },
  'giant.head': { faces: 1950, weight: { normal: 0.01, color: 0.35, ao: 0.01 }, keep: v => v.rough < 0.56 },               // 眼睛、嘴唇、牙齒
  'giant.hands': { faces: 750, weight: { normal: 0.02, color: 0.3, ao: 0.02 } },
  'giant.feet': { faces: 500, weight: { normal: 0.02, color: 0.1, ao: 0.03 } },
  'giant.nails': { grid: [{ nu: 16, nv: 10, u: [0, 2, 4, 6, 8, 16], v: [0, 4, 8, 10] }] },
  'giant.club': { faces: 500, weight: { normal: 0.02, color: 0.3, ao: 0.02 } },

  'dragon.body': { faces: 3200, weight: { normal: 0.02, color: 0.25, ao: 0.02 } },                                           // 腹甲由著色器逐點算，減面主要顧形狀
  'dragon.head': { faces: 2500, weight: { normal: 0.02, color: 0.35, ao: 0.02, emis: 0.3 }, pose: { bone: 12, at: [0, 4.739, 3.648], angle: 0.45 }, keep: v => v.emis > 0.5 },
  'dragon.fine': { faces: 950, weight: { normal: 0.02, color: 0.2, ao: 0.02 } },
  'dragon.spikes': { grid: [
    { nu: 6, nv: 3, u: [0, 2, 4, 6], v: [0, 2, 3] },                                                                         // 背棘、骨刺
    { nu: 5, nv: 2, u: [0, 2, 3, 5], v: [0, 2] },                                                                            // 牙
    { nu: 10, nv: 10, u: [0, 2, 4, 6, 8, 10], v: [0, 3, 6, 8, 10] }] },                                                      // 爪
  'dragon.wing': { grid: [
    { nu: 80, nv: 16, u: [0, 3, 6, 9, 12, 14, 17, 20, 24, 27, 30, 33, 36, 39, 44, 49, 54, 59, 61, 63, 66, 70, 75, 80], v: [0, 3, 6, 9, 12, 14, 16] },   // 翼膜：14、27、39 = 指骨、59 = 腕到臀、66 = 前臂，這幾欄與第 9 列（上臂）一定要留
    { nu: 8, nv: 12, u: [0, 2, 4, 6, 8], v: [0, 3, 6, 9, 12] },                                                              // 上緣的肌腱
    { nu: 8, nv: 16, u: [0, 2, 4, 6, 8], v: [0, 3, 6, 8, 10, 12, 14, 16] }] },                                                  // 指骨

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
    { nu: 24, nv: 6, u: Array.from({ length: 25 }, (_, i) => i), v: [0, 3, 6] }] },                                         // 尾羽

  // 道具（做法 3）
  'chest.lower': { faces: 2720, weight: { normal: 0.02, color: 0.35, ao: 0.02 } },                                         // 牙齦、舌頭、牙
  'chest.upper': { faces: 1000, weight: { normal: 0.02, color: 0.35, ao: 0.02 } },
  'chest.box': { faces: 1870, crease: 55, weld: true, min: () => 4, weight: { normal: 0.004, color: 0, extra: [0.15, 0.15] }, extra: uvOf, shape: proud,
    trim: plates(c => c.size[0] > 0.8 && c.size[1] > 0.4 && c.size[2] > 0.4, thick), gain: c => bar(c) ? 8 : c.faces === 247 ? 2 : !thick(c) ? 1 : c.size[2] > 0.08 ? 3 : 2 },   // 包邊的鐵條；247 面那一塊 = 正面的鎖扣；提環很細，要多留
  'chest.boxlid': { faces: 1400, crease: 55, weld: true, min: () => 4, weight: { normal: 0.004, color: 0, extra: [0.15, 0.15] }, extra: uvOf, shape: proud,
    trim: plates(c => c.size[0] > 0.8 && c.size[1] > 0.18 && c.size[2] > 0.4, c => thick(c) && c.faces < 40 || c.faces === 491) },               // 491 面那一塊 = 鎖
  'dice.stone': { faces: 2000, times: 2, crease: 55, weight: { normal: 0.02, color: 0.8, ao: 0.03, extra: [0.12] }, extra: (p, v) => [p.aD[v * 4 + 2]] },
  'dice.gold': { faces: 2960, crease: 50, weight: { normal: 0.025, color: 0.6, ao: 0.03, extra: [0.1] }, extra: (p, v) => [p.aD[v * 4 + 2]] },
  'wheel.frame': { faces: 4620, crease: (p, v) => p.aM[v * 4 + 1] > 0.5 ? 75 : 50, weight: { normal: 0.05, color: 0.2, ao: 0.03 },             // 銅件是圓的，稜線要放寬
    shape: (p, v) => {                                                                                                      // 中央的飛龍放大來算、看不到的背面壓扁
      const x = p.position[v * 3], y = p.position[v * 3 + 1], z = p.position[v * 3 + 2], r = Math.hypot(x, y), t = Math.max(0, Math.min(1, (r - 0.42) / 0.8)), k = 1.5 - 0.5 * t * t * (3 - 2 * t);
      return [x * k, y * k, k > 1 ? z * k : z < -0.1 && r < 2.9 ? -0.1 + (z + 0.1) * 0.2 : z];
    } },
  'wheel.wedge': { faces: 150, times: 9, crease: 50, weight: { normal: 0.03, color: 0.05, ao: 0.02 } },
  'wheel.arch': { faces: 900, crease: 65, weight: { normal: 0.03, color: 0.02, ao: 0.01 } },
  'wheel.hanger': { faces: 900, crease: 65, weight: { normal: 0.01, color: 0.01, ao: 0.005 } },
  'wheel.mount': { faces: 1200, crease: 65, weight: { normal: 0.008, color: 0.01, ao: 0.005 } },
  'wheel.brakeL': { faces: 360, crease: 50, weight: { normal: 0.02, color: 0.02, ao: 0.01 } },
  'wheel.brakeR': { faces: 360, crease: 50, weight: { normal: 0.02, color: 0.02, ao: 0.01 } },
  'slots.body': { faces: 23400, crease: 45, weight: { normal: 0.03, color: 0.3, ao: 0.05, extra: [2, 2, 1, 0.6, 0.15, 0.15] },
    extra: (p, v) => { const k = p.aU[v * 4 + 3] < 3.5 ? 1 : 0.02; return [p.aU[v * 4] * k, p.aU[v * 4 + 1] * k, p.aU[v * 4 + 2], p.aG[v * 4 + 2], p.aC[v * 4 + 1], p.aC[v * 4 + 3]]; },   // 賠率表的貼圖座標、發光的縫
    gain: c => c.size[0] > 0.8 && Math.hypot(c.at[0], c.at[1] - 4.7, c.at[2] - 1.6) < 0.45 ? 3 : c.faces === 3916 ? 1.6 : 1,   // 頂上的火盆、出幣口
    keep: (p, v, c) => {                                                                                                    // 滾輪兩端的銅軸：每 30 度留一點，不然圓孔會變成一顆星星
      if (c.faces !== 1248) return false;
      const y = p.position[v * 3 + 1] - 2.55, z = p.position[v * 3 + 2] + 0.22, r = Math.hypot(y, z), a = Math.atan2(y, z) / Math.PI * 6;
      return r > 0.15 && r < 0.34 && Math.abs(a - Math.round(a)) < 0.06;
    } },

  // 對決場景（js/duel.js）：石頭的細節都在著色器裡，減面只顧輪廓與稜線；手離鏡頭最近，形狀多留一點
  'duel.arch': { trim: buried, faces: 640, crease: 38, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'duel.monoA': { trim: buried, faces: 300, times: 3, crease: 38, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'duel.monoB': { trim: buried, faces: 235, times: 4, crease: 38, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'duel.fallen': { trim: buried, faces: 160, times: 2, crease: 38, weight: { normal: 0.03, color: 0, ao: 0.02 } },
  'duel.kerb': { trim: buried, faces: 30, times: 15, crease: 38, weight: { normal: 0.02, color: 0, ao: 0.01 } },
  'duel.hand': { faces: 1240, weight: { normal: 0.02, color: 0, ao: 0.02 } }
};

const TYPES = { skinIndex: Uint16Array, index: Uint32Array };                       // 其餘的欄位都是 Float32Array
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
      for (const n in raw) { const b = Buffer.from(raw[n], 'base64'); p[n] = new (TYPES[n] || Float32Array)(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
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

/* 道具（轉盤、骰子、拉霸機、處刑台、木箱）：大片的平面加上稜角，常常由好幾塊不相連的零件組成。跟怪物不同的地方：
 *   - 每一塊零件各自減面，全部共用同一個「容許誤差」（二分法找到剛好放得進 faces 的那個），最少留 min 面。整個一起減的話，面數一不夠，大塊的方材就會先塌成一片
 *   - 誤差用公尺算：weight 的單位是「這個欄位差 1 等於形狀差幾公尺」
 *   - 減完之後法線照新的面重算（面積大的面說了算），夾角超過 crease 度的稜線把頂點拆開，存在 n（每個分量一個位元組）。
 *     沿用原本圓角上的法線的話，一片平面會從這頭到那頭慢慢變色，看起來像充氣的
 * 其他可以寫的：gain(part) = 這塊零件重要幾倍、min(part) = 最少幾面、extra(p, v) = 還要在意的其他欄位、shape(p, v) = 算誤差時改用的位置（看不到的背面可以壓扁）、
 *   swap(part) = 直接給面（[頂點…]）、skip(part) = 整塊不要。part = { bone, faces, verts, size: [寬, 高, 深], at: 中心 } */
function partsOf(p) {
  const P = p.position, I = p.index, n = P.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), find = x => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, bone = i => p.skinIndex ? p.skinIndex[i * 4] : 0;
  const same = new Map();
  for (let i = 0; i < n; i++) { const k = [bone(i), ...[0, 1, 2].map(q => Math.round(P[i * 3 + q] * 1e5))].join(); if (same.has(k)) up[find(i)] = find(same.get(k)); else same.set(k, i); }
  for (let t = 0; t < I.length; t += 3) { up[find(I[t])] = find(I[t + 1]); up[find(I[t + 1])] = find(I[t + 2]); }
  const parts = new Map();
  for (let t = 0; t < I.length; t += 3) { const r = find(I[t]); if (!parts.has(r)) parts.set(r, { bone: bone(r), index: [], id: new Map(), verts: [] }); const c = parts.get(r); for (let q = 0; q < 3; q++) { const v = I[t + q]; if (!c.id.has(v)) { c.id.set(v, c.verts.length); c.verts.push(v); } c.index.push(c.id.get(v)); } }
  for (const c of parts.values()) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    c.verts.forEach(v => { for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], P[v * 3 + q]); hi[q] = Math.max(hi[q], P[v * 3 + q]); } });
    c.faces = c.index.length / 3; c.size = [0, 1, 2].map(q => hi[q] - lo[q]); c.at = [0, 1, 2].map(q => (hi[q] + lo[q]) / 2);
  }
  return [...parts.values()];
}
function hard(simplifier, p, recipe) {
  const P = p.position, W = recipe.weight, more = recipe.extra ? recipe.extra(p, 0).length : 0, K = 8 + more, kept = [];
  const w = [W.normal, W.normal, W.normal, W.color, W.color, W.color, W.emis || 0, W.ao || 0].concat(W.extra || []);
  if (recipe.weld) {                                                       // 同位置、同貼圖座標的頂點併成一個：原本為了硬邊拆開的頂點會把鐵件的輪廓卡住，減不下去（法線反正會照 crease 重算）
    const seen = new Map(), to = Uint32Array.from({ length: P.length / 3 }, (_, i) => { const k = [0, 1, 2].map(q => Math.round(P[i * 3 + q] * 1e5)).concat([0, 1].map(q => Math.round(p.uv[i * 2 + q] * 2e3))).join(); if (!seen.has(k)) seen.set(k, i); return seen.get(k); });
    p = Object.assign({}, p, { index: p.index.map(i => to[i]) });
  }
  if (recipe.trim) p = Object.assign({}, p, { index: recipe.trim(p, partsOf(p)) });
  const parts = partsOf(p).filter(c => !(recipe.skip && recipe.skip(c)));
  for (const c of parts) {
    const m = c.verts.length;
    c.pos = new Float32Array(m * 3); c.attr = new Float32Array(m * K); c.lock = new Uint8Array(m); c.idx = new Uint32Array(c.index);
    c.verts.forEach((v, i) => {
      c.pos.set(recipe.shape ? recipe.shape(p, v, c) : P.subarray(v * 3, v * 3 + 3), i * 3);
      const q = p.color ? [0, 1, 2].map(e => Math.sqrt(Math.max(0, p.color[v * 3 + e]))) : [0, 0, 0];
      c.attr.set([p.normal[v * 3], p.normal[v * 3 + 1], p.normal[v * 3 + 2], ...q, p.aM ? p.aM[v * 4 + 2] : 0, p.aD ? p.aD[v * 4 + 3] : 0].concat(more ? recipe.extra(p, v) : []), i * K);
      if (recipe.keep && recipe.keep(p, v, c)) c.lock[i] = 1;
    });
    c.ext = simplifier.getScale(c.pos, 3); c.w = w.map(x => x / c.ext); c.gain = recipe.gain ? recipe.gain(c) : 1; c.min = Math.min(c.faces, recipe.min ? recipe.min(c) : 12);
    c.fixed = recipe.swap && recipe.swap(c, p);
  }
  const cut = (c, e) => {                                                  // 分幾次、一次比一次放寬：直接給很大的誤差，細長的木板會卡在半路（再減就有面會翻過來）
    if (c.fixed) return c.fixed;
    let idx = c.idx;
    for (const k of recipe.steps || [1]) idx = simplifier.simplifyWithAttributes(idx, c.pos, 3, c.attr, K, c.w, c.lock, c.min * 3, e * k / c.gain / c.ext, [])[0];
    return Array.from(idx, i => c.verts[i]);
  };
  const all = e => parts.map(c => cut(c, e)), count = a => a.reduce((s, x) => s + x.length / 3, 0);
  let lo = 0, hi = 0.5, out = all(hi);
  if (count(out) > recipe.faces) throw new Error(`就算誤差放到 ${hi} 公尺也還有 ${count(out)} 面（${parts.length} 塊零件），放不進 ${recipe.faces}`);
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2, a = all(mid); if (count(a) > recipe.faces) lo = mid; else { hi = mid; out = a; } }
  const tri = [].concat(...out);
  if (!recipe.crease) {                                                    // 有法線貼圖的模型（木箱）：貼圖是照原本的法線畫的，不能重算
    const id = new Map(), d = tri.map(i => { if (!id.has(i)) id.set(i, id.size); return id.get(i); });
    return { pack: { h: p.hash, v: b64([...id.keys()]), d: b64(d) }, raw: { v: [...id.keys()], d }, faces: tri.length / 3, verts: id.size, error: hi, parts: parts.length };
  }
  // 法線
  const F = tri.length / 3, fn = new Float32Array(F * 3), pull = new Float32Array(F * 3), at = new Map(), good = [];
  const keyOf = i => [0, 1, 2].map(q => Math.round(P[i * 3 + q] * 1e4)).join() + (p.skinIndex ? ',' + p.skinIndex[i * 4] : ''), sub = (a, b) => [0, 1, 2].map(q => P[a * 3 + q] - P[b * 3 + q]), len = a => Math.hypot(a[0], a[1], a[2]) || 1e-12;
  for (let f = 0; f < F; f++) {
    const c = tri.slice(f * 3, f * 3 + 3), u = sub(c[1], c[0]), v = sub(c[2], c[0]), x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(x[0], x[1], x[2]);
    if (l < 1e-9) continue;
    good.push(f); fn.set(x.map(e => e / l), f * 3);
    c.forEach((i, q) => {
      const s = sub(c[(q + 1) % 3], i), t = sub(c[(q + 2) % 3], i), k = keyOf(i);
      pull[f * 3 + q] = Math.acos(Math.max(-1, Math.min(1, (s[0] * t[0] + s[1] * t[1] + s[2] * t[2]) / len(s) / len(t)))) * l;
      if (!at.has(k)) at.set(k, []);
      at.get(k).push(f * 3 + q);
    });
  }
  const map = new Map(), v = [], d = [], nn = [], creaseOf = typeof recipe.crease === 'function' ? recipe.crease : () => recipe.crease;
  for (const f of good) for (let q = 0; q < 3; q++) {
    const i = tri[f * 3 + q], s = [0, 0, 0], cos = Math.cos(creaseOf(p, i) * Math.PI / 180);
    for (const o of at.get(keyOf(i))) {
      const g = (o / 3) | 0;
      if (fn[f * 3] * fn[g * 3] + fn[f * 3 + 1] * fn[g * 3 + 1] + fn[f * 3 + 2] * fn[g * 3 + 2] >= cos) for (let e = 0; e < 3; e++) s[e] += fn[g * 3 + e] * pull[o];
    }
    const l = len(s), z = s.map(e => Math.round(e / l * 127)), k = i + ':' + z;
    if (!map.has(k)) { map.set(k, v.length); v.push(i); nn.push(...z); }
    d.push(map.get(k));
  }
  return { pack: { h: p.hash, v: b64(v), n: Buffer.from(new Int8Array(nn).buffer).toString('base64'), d: b64(d) }, raw: { v, d, n: nn.map(e => e / 127) }, faces: d.length / 3, verts: v.length, error: hi, parts: parts.length };
}

function reduce(simplifier, p, recipe) {
  if (p.position.length / 3 > 65535) throw new Error('頂點超過 65535，格式放不下');
  if (recipe.grid) return thin(p, recipe);
  if (recipe.crease || recipe.parts) return hard(simplifier, p, recipe);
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

module.exports = { RECIPE, reduce };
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
