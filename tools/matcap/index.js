/* 雕塑怪的貼圖（給 js/matcap.js 用）：node tools/matcap [名字,名字…]
 * 打開遊戲 → 讀出雕塑怪的網格 → 攤平（unwrap.py，要先 pip install xatlas numpy，python 的位置可以用環境變數 MATCAP_PY 指定）
 * → 用原本的著色器把花紋畫進貼圖 → 寫成 assets/pack_matcap.js。改過這八隻的外形、花紋、顏色就要重跑。
 * 只寫名字 = 只重做那幾隻，其他沿用。配方在 recipe.js */
'use strict';
const fs = require('fs'), path = require('path'), sharp = require('sharp');
const { startServer } = require('../serve'), { openGame } = require('../game_page'), RECIPE = require('./recipe'), LAY = require('./layout'), { b64 } = require('./fold');
const OUT = process.env.MATCAP_OUT || path.join(__dirname, '../../assets/pack_matcap.js'), HEAD = '/* 由 tools/matcap 產生，不要手改 */\n';
const want = process.argv[2] ? process.argv[2].split(',') : Object.keys(RECIPE), only = want, t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(0) + ' 秒';
const u16 = (a, k) => b64(Uint16Array.from(a, x => Math.round(x * k)));

(async () => {
  const pack = fs.existsSync(OUT) ? JSON.parse((t => t.slice(t.indexOf('{"'), t.lastIndexOf('}') + 1))(fs.readFileSync(OUT, 'utf8'))) : { mc: {} };
  if (only.length) {
  const s = await startServer(0), port = (s.server || s).address().port;
  await openGame('http://127.0.0.1:' + port + '/index.html?dev=0&win=0&cycle=0&gpu=mobile&matcap=0', 'window.__built=[];window.SG_SCULPT_REC=(k,m)=>__built.push(m);', async run => {
    await run(fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8'));
    const fine = only.filter(k => RECIPE[k].fine);      // 精細烘焙（寶箱）
    if (fine.length) {
      await run(fs.readFileSync(path.join(__dirname, 'fine.js'), 'utf8'));
      for (const k of fine) { const u = {}; for (const n in RECIPE[k].fine) u[n] = 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, 'source', RECIPE[k].fine[n])).toString('base64'); await run(`__mc.fine.images(${JSON.stringify(u)})`); console.log(k, await run('__mc.fine.groups()'), sec()); }
    }
    const mesh = async (k, rules) => JSON.parse(await run(`JSON.stringify(__mc.mesh('${k}',${JSON.stringify(rules)}))`)), M = {}, L = {};
    for (const k of only) M[k] = await mesh(k, RECIPE[k].rules);
    const head = only.includes('hydra') && await run('SG.CREATURES.hydra.model.stats.head'), bits = head && await run('SG.CREATURES.hydra.model.stats.bits');
    await Promise.all(only.map(async k => {
      const n = Buffer.from(M[k].idx, 'base64').length / 12, c = RECIPE[k].copies ? { from: n - 9 * head, tris: head } : null;
      L[k] = await LAY.layout(k, M[k], RECIPE[k], c);
      if (c) { M.hydraHead = await mesh('hydraHead', '0'); L.hydraHead = LAY.near(M.hydraHead, M[k], L[k], c, bits); }
    }));
    for (const k in L) { console.log(k, L[k].note); const l = L[k]; await run(`__mc.setLay('${k}',${JSON.stringify({ map: b64(l.map), uv: b64(l.uv), idx: b64(l.idx), draw: b64(l.draw) })});1`); }
    const verts = {};
    for (const k of only) {
      const r = RECIPE[k], o = JSON.parse(await run(`JSON.stringify(__mc.${r.fine ? 'fine.bake' : 'finish'}('${k}',${JSON.stringify(r)}))`)), save = async (name, data, size, ch, q) => {
        const b = await sharp(Buffer.from(data, 'base64'), { raw: { width: size, height: size, channels: ch } }).webp(q).toBuffer(); pack['tex_mc_' + name] = 'data:image/webp;base64,' + b.toString('base64'); return (b.length / 1024).toFixed(0) + ' KB'; };
      const a = await save(k + '_col', o.map, r.size, 4, { quality: r.fine ? 92 : 88, alphaQuality: 100, smartSubsample: true }), n = o.nmap ? await save(k + '_nor', o.nmap, r.normal, r.fine ? 4 : 3, { quality: r.fine ? 87 : 90, alphaQuality: 85, smartSubsample: true }) : '';
      verts[k] = o.vert; if (o.near) verts.hydraHead = o.near; L[k].glowK = o.glowK;
      console.log(k, '顏色圖', r.size, a, n && '法線圖 ' + r.normal + ' ' + n, sec(), o.note || '');
    }
    for (const k in L) { const l = L[k]; pack.mc[k] = { print: M[k].print, map: u16(l.map, 1), uv: u16(l.uv, 65535), idx: u16(l.idx, 1), vert: verts[k], glowK: +(l.glowK || 0).toFixed(4) }; }
  });
  }
  fs.writeFileSync(OUT, HEAD + 'Object.assign(window.ASSETS=window.ASSETS||{},' + JSON.stringify(pack) + ');\n');
  console.log('寫好 assets/pack_matcap.js', (fs.statSync(OUT).size / 1048576).toFixed(2), 'MB', sec());
  process.exit(0);
})().catch(e => { console.error(e.message.slice(0, 3000)); process.exit(1); });
