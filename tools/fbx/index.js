/* 把程式雕塑的怪物輸出成 FBX（模型、骨架、貼圖、動作）：node tools/fbx [hippogriff]
 *   開遊戲 → 重新攤平貼圖座標（tools/matcap 的工具，要 xatlas、numpy：環境變數 MATCAP_PY 可以指定 python）→ 用原本的著色器畫貼圖
 *   → 逐幀錄下每個動作的骨架 → Blender 組成 FBX（build.py，環境變數 BLENDER 可以指定位置）
 *   --cache 路徑  中間檔放哪裡（預設系統暫存的 fbx-<名字>）　--build  沿用上次的中間檔，只重組 FBX　--out 路徑  預設 tools/outputFBX
 * 只讀遊戲的檔案，不會改到遊戲。 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process'), sharp = require('sharp');
const { startServer } = require('../serve'), { openGame } = require('../game_page'), LAY = require('../matcap/layout'), { b64 } = require('../matcap/fold');
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };

/* 每一隻的設定
 *   rules、scale  貼圖怎麼分配（跟 tools/matcap/recipe.js 同一種寫法）；眼球、鍊子各自成一組、放大，不然瞳孔與環扣會糊
 *   strip         著色器裡跟視角有關、不該烘死的那一行（開頭的字）
 *   clips         v = 遊戲裡的前進速度（公尺／秒）、y = 離地高度（影響尾巴、流蘇怎麼飄）、from = 從哪個動作接過來、mix = 幾秒內接完 */
const WHO = {
  hippogriff: {
    name: 'Hippogriff', size: 2048, seed: 0.3, strip: 'float occ = smoothstep(-0.03, -0.20, up.x)',
    rules: '(function(p,k){return p===4&&a.U[v*4+1]<.5?2:p===11&&k>6.5||p===12&&k>3.5?3:p===1||p===2||p===4||p===5?1:0;})(Math.round(a.S[v*4+3]),a.U[v*4])', scale: [1, 2.1, 7, 3],
    clips: {
      walk: { v: 1.78 / 1.4 }, gallop: { v: 4.4 / 0.55 }, fly: { v: 7, y: 3 }, glide: { v: 8, y: 3 }, dive: { v: 11, y: 3 },
      strike: { from: 'dive', v: 9, y: 3 }, land: { from: 'glide', mix: 0.2 }, skid: { from: 'gallop', mix: 0.08 }, hit: { mix: 0.05 }, die: { mix: 0.12 }
    }
  }
};
const key = A.find((a, i) => !a.startsWith('--') && !/^--(cache|out)$/.test(A[i - 1] || '')) || 'hippogriff', W = WHO[key];
if (!W) { console.error('還沒有 ' + key + ' 的設定，目前有：' + Object.keys(WHO).join('、')); process.exit(1); }
const CACHE = path.resolve(opt('cache', path.join(os.tmpdir(), 'fbx-' + key))), OUT = path.resolve(opt('out', path.join(__dirname, '../outputFBX'))), BL = process.env.BLENDER || 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe', TEX = path.join(OUT, 'textures');
const t0 = Date.now(), say = (...x) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3) + ' 秒', ...x);

async function grab() {
  const s = await startServer(0), port = (s.server || s).address().port;
  await openGame('http://127.0.0.1:' + port + '/index.html?dev=0&win=0&cycle=0&gpu=mobile&matcap=0', '', async run => {
    const json = async e => JSON.parse(await run('JSON.stringify(' + e + ')'));
    for (const f of ['../matcap/page.js', 'page.js']) await run(fs.readFileSync(path.join(__dirname, f), 'utf8'));
    const mesh = await json(`__mc.mesh('${key}',${JSON.stringify(W.rules)})`), model = await json(`__fbx.model('${key}')`);
    const [L, rec] = await Promise.all([LAY.layout(key, mesh, { size: W.size, pad: 6, scale: W.scale }), json(`__fbx.record('${key}',${JSON.stringify(W.clips)},${W.seed})`)]);
    say(L.note); say('動作', rec.info.length, '個，共', rec.info.reduce((a, x) => a + x[1], 0), '幀');
    await run(`__mc.setLay('${key}',${JSON.stringify({ map: b64(L.map), uv: b64(L.uv), idx: b64(L.idx), draw: b64(L.draw) })});1`);
    const px = {}; for (const p of [0, 1, 2, 3]) { px[p] = Buffer.from(await run(`__fbx.paint('${key}',${W.size},${p},${JSON.stringify({ strip: W.strip, set: rec.eyes })})`), 'base64'); say('貼圖', ['顏色', '法線', '粗糙、金屬', '發光'][p]); }
    // 眼睛自己的亮度加進顏色（發光只有眼睛有，不另外出一張）
    const N = W.size * W.size, lin = x => (x /= 255) <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4), srgb = x => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) if (px[3][i * 3 + c]) px[0][i * 4 + c] = srgb(lin(px[0][i * 4 + c]) + lin(px[3][i * 3 + c]));
    const one = c => { const o = Buffer.alloc(N); for (let i = 0; i < N; i++) o[i] = px[2][i * 3 + c]; return o; }, raw = ch => ({ raw: { width: W.size, height: W.size, channels: ch } });
    await Promise.all([['BaseColor', px[0], 4], ['Normal', px[1], 3], ['Roughness', one(0), 1], ['Metallic', one(1), 1]].map(([n, d, ch]) => sharp(d, raw(ch)).toColourspace(ch === 1 ? 'b-w' : 'srgb').png({ compressionLevel: 9 }).toFile(path.join(TEX, W.name + '_' + n + '.png'))));
    const tracks = {}, truth = []; for (const [n, f] of rec.info) { tracks[n] = await json(`__fbx.track('${n}')`); for (const at of [0, Math.floor(f * 0.37), Math.floor(f * 0.7), f - 1]) truth.push({ clip: n, frame: at, pos: await run(`__fbx.truth('${key}','${n}',${at})`) }); }
    fs.writeFileSync(path.join(CACHE, 'model.json'), JSON.stringify({ name: W.name, model, map: b64(Uint32Array.from(L.map)), uv: b64(L.uv), idx: b64(Uint32Array.from(L.idx)), tracks }));
    fs.writeFileSync(path.join(CACHE, 'truth.json'), JSON.stringify(truth));
  });
  say('中間檔', CACHE);
}
(async () => {
  fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(TEX, { recursive: true });
  if (!A.includes('--build')) await grab();
  const r = spawnSync(BL, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(__dirname, 'build.py'), '--', path.join(CACHE, 'model.json'), TEX, path.join(OUT, W.name + '.fbx')], { encoding: 'utf8', maxBuffer: 1 << 28 });
  (r.stdout || '').split('\n').filter(l => /^>>|Error|Traceback|^  File/.test(l)).forEach(l => console.log(l)); if (r.status) { console.error((r.stderr || String(r.error)).slice(-3000)); process.exit(1); }
  say('寫好', path.join(OUT, W.name + '.fbx'), (fs.statSync(path.join(OUT, W.name + '.fbx')).size / 1048576).toFixed(1), 'MB');
  process.exit(0);
})().catch(e => { console.error(e.message.slice(0, 3000)); process.exit(1); });
