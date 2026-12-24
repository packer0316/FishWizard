/* 資源下載與打包（開發用；遊戲本身不需要 node）
 *
 *   cd tools && npm install && node fetch_assets.js
 *
 * 全部資源來自 Poly Haven（https://polyhaven.com），授權為 CC0：可商用、可修改、不需標示作者。
 * 下載到 tools/raw/，再壓縮、縮小、轉成 base64 寫進 assets/*.js。
 * 為什麼要轉成 .js：Chrome 用 file:// 開啟網頁時，WebGL 不能讀取本機圖檔（會被當成跨來源），
 * 但 data: URL 可以，所以雙擊 index.html 就能玩，不需要架伺服器。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');

const RAW = path.join(__dirname, 'raw');
const OUT = path.join(__dirname, '..', 'assets');
fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

function curl(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  console.log('  download', url);
  execFileSync('curl', ['--ssl-no-revoke', '-L', '-s', '-f', '-m', '600', '-o', file, url]);
  return file;
}
function api(id) {
  const f = path.join(RAW, 'api_' + id + '.json');
  curl('https://api.polyhaven.com/files/' + id, f);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

/* ---------- 材質：地面、城牆、怪物表面細節 ----------
 * size：輸出邊長；maps：要哪幾張（Diffuse 顏色、nor_gl 法線、arm = AO/粗糙/金屬） */
const TEXTURES = [
  { id: 'monastery_stone_floor', key: 'floor', size: 1024, maps: ['Diffuse', 'nor_gl', 'arm'] },
  { id: 'stone_brick_wall_001', key: 'wall', size: 1024, maps: ['Diffuse', 'nor_gl', 'arm'] },
  { id: 'mossy_cobblestone', key: 'cobble', size: 1024, maps: ['Diffuse', 'nor_gl'] },
  { id: 'forest_leaves_02', key: 'leaves', size: 512, maps: ['Diffuse', 'nor_gl'] },
  { id: 'roof_slates_02', key: 'roof', size: 512, maps: ['Diffuse', 'nor_gl', 'arm'] },
];

/* ---------- 模型：場景擺設 ---------- */
const MODELS = [
  // ratio = 保留的三角面比例、err = 簡化允許的誤差（相對於模型大小）。這些都是遠景小擺設，面數壓得很低
  { id: 'gothic_statue', key: 'statue', tex: 512, ratio: 0.16, err: 0.004 },
  { id: 'Lantern_01', key: 'lantern', tex: 512, ratio: 0.12, err: 0.01 },
  { id: 'stone_fire_pit', key: 'firepit', tex: 512, ratio: 0.2, err: 0.006 },
  { id: 'treasure_chest', key: 'chest', tex: 512, ratio: 0.06, err: 0.01 },
  { id: 'rock_moss_set_01', key: 'rocks', tex: 512, ratio: 0.05, err: 0.012 },
  { id: 'large_castle_door', key: 'door', tex: 512, ratio: 0.4 }
];
/* 模組化石造堡壘（城牆、圓塔、城門、步道…共 22 個模組，節點名稱保留，場景依名稱取用） */
const FORT = [
  { id: 'modular_fort_01', key: 'fort', tex: 1024, ratio: 1 }
];

/* ---------- 怪物表面細節：三張灰階打包成一張 RGB（R = 高度、G = 明暗、B = 粗糙）----------
 * 怪物的顏色由頂點色決定，這張只提供凹凸（螢幕空間凹凸貼圖）與明暗、粗糙的變化，
 * 所以同一張樹皮可以用在樹人身上，也可以染色後用在別的地方。 */
const DETAILS = [
  { id: 'bark_willow', key: 'bark' },
  { id: 'hessian_230', key: 'burlap' },
  { id: 'rough_linen', key: 'linen' },
  { id: 'brown_leather', key: 'leather' },
  { id: 'rock_face', key: 'rock' }
];

async function details() {
  const entries = [];
  const S = 512;
  for (const t of DETAILS) {
    console.log('detail', t.id);
    const files = api(t.id);
    const get = async (m) => {
      const f = curl(files[m]['1k'].jpg.url, path.join(RAW, t.id + '_' + m + '.jpg'));
      const { data } = await sharp(f).resize(S, S).greyscale().raw().toBuffer({ resolveWithObject: true });
      return data;
    };
    const H = await get('Displacement'), C = await get('Diffuse'), Rg = await get('Rough');
    // 明暗：拉到以 128 為中心（著色器用「除以平均值」的方式調變頂點色）
    let sum = 0; for (let i = 0; i < C.length; i++) sum += C[i];
    const mean = sum / C.length;
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < S * S; i++) {
      out[i * 3] = H[i];
      out[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(C[i] / mean * 128)));
      out[i * 3 + 2] = Rg[i];
    }
    const buf = await sharp(out, { raw: { width: S, height: S, channels: 3 } }).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
    entries.push(['det_' + t.key, 'data:image/jpeg;base64,' + buf.toString('base64')]);
  }
  writeJs('pack_detail.js', entries);
}

/* ---------- 字型：Cinzel（SIL Open Font License），內嵌進 CSS ---------- */
function fonts() {
  const dir = path.join(__dirname, 'node_modules', '@fontsource', 'cinzel', 'files');
  const pick = (w) => fs.readFileSync(path.join(dir, 'cinzel-latin-' + w + '-normal.woff2')).toString('base64');
  const css = ['/* 自動產生（tools/fetch_assets.js）：Cinzel 字型，SIL Open Font License 1.1 */'];
  for (const w of [600, 800]) {
    css.push('@font-face{font-family:"Cinzel";font-weight:' + w + ';font-style:normal;font-display:block;src:url(data:font/woff2;base64,' + pick(w) + ') format("woff2");}');
  }
  const file = path.join(__dirname, '..', 'css', 'fonts.css');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, css.join('\n'));
  console.log('wrote', file);
}

function writeJs(name, entries) {
  const lines = ['/* 自動產生（tools/fetch_assets.js）：Poly Haven CC0 資源，base64 內嵌 */', '(function (A) {'];
  for (const [k, v] of entries) lines.push('A[' + JSON.stringify(k) + '] = ' + JSON.stringify(v) + ';');
  lines.push('})(window.ASSETS = window.ASSETS || {});');
  const file = path.join(OUT, name);
  fs.writeFileSync(file, lines.join('\n'));
  console.log('wrote', file, (fs.statSync(file).size / 1e6).toFixed(2) + 'MB');
}

async function textures() {
  const entries = [];
  for (const t of TEXTURES) {
    console.log('texture', t.id);
    const files = api(t.id);
    for (const m of t.maps) {
      const src = files[m]['1k'].jpg.url;
      const raw = curl(src, path.join(RAW, t.id + '_' + m + '.jpg'));
      const q = m === 'nor_gl' ? 90 : 82;
      const buf = await sharp(raw).resize(t.size, t.size).jpeg({ quality: q, mozjpeg: true }).toBuffer();
      const tag = m === 'Diffuse' ? 'col' : m === 'nor_gl' ? 'nrm' : 'arm';
      entries.push(['tex_' + t.key + '_' + tag, 'data:image/jpeg;base64,' + buf.toString('base64')]);
    }
  }
  writeJs('pack_tex.js', entries);
}

async function sky() {
  // 星空：只需要地平線以上的上半部（下半部會被城堡、森林與遠山擋住）
  console.log('sky');
  const files = api('rogland_clear_night');
  const raw = curl(files.tonemapped.url, path.join(RAW, 'rogland_clear_night_tm.jpg'));
  const meta = await sharp(raw).metadata();
  const top = Math.round(meta.height * 0.5);
  const buf = await sharp(raw, { limitInputPixels: false })
    .extract({ left: 0, top: 0, width: meta.width, height: top })
    .resize(4096, 1024).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  writeJs('pack_sky.js', [['sky_night', 'data:image/jpeg;base64,' + buf.toString('base64')]]);
}

async function models(LIST, packName) {
  LIST = LIST || MODELS; packName = packName || 'pack_models.js';
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { dedup, weld, simplify, prune, textureCompress, resample } = await import('@gltf-transform/functions');
  const { MeshoptSimplifier } = await import('meshoptimizer');
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const entries = [];
  for (const m of LIST) {
    console.log('model', m.id);
    const files = api(m.id);
    const g = files.gltf['1k'].gltf;
    const dir = path.join(RAW, m.id);
    fs.mkdirSync(dir, { recursive: true });
    const main = curl(g.url, path.join(dir, m.id + '.gltf'));
    for (const rel in g.include) {
      const f = path.join(dir, rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      curl(g.include[rel].url, f);
    }
    const doc = await io.read(main);
    await doc.transform(
      dedup(), prune(), weld(),
      ...(m.ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: m.ratio, error: m.err || 0.002 })] : []),
      textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [m.tex, m.tex], quality: 84 }),
      prune()
    );
    const glb = await io.writeBinary(doc);
    console.log('  ->', (glb.byteLength / 1e6).toFixed(2) + 'MB');
    entries.push(['glb_' + m.key, 'data:model/gltf-binary;base64,' + Buffer.from(glb).toString('base64')]);
  }
  writeJs(packName, entries);
  if (packName === 'pack_models.js') writeJs('pack_chest.js', entries.filter(([key]) => key === 'glb_chest'));
}

(async () => {
  const only = process.argv[2];
  if (!only || only === 'tex') await textures();
  if (only === 'sky') await sky();          // 天空已改為全程序化，預設不再產生 pack_sky.js
  if (!only || only === 'models') await models();
  if (!only || only === 'fort') await models(FORT, 'pack_fort.js');
  if (!only || only === 'detail') await details();
  if (!only || only === 'fonts') fonts();
  console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
