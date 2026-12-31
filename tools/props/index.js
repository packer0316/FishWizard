/* 大獎道具的貼圖（給 js/propcap.js 用）：node tools/props [名字,名字…]
 * 打開遊戲 → 讀出道具的網格 → 攤平（tools/matcap/unwrap.py，要先 pip install xatlas numpy，python 的位置可以用環境變數 MATCAP_PY 指定）
 * → 用原本的著色器把花紋畫進貼圖 → 寫成 assets/pack_props.js。改過道具的外形、花紋、顏色就要重跑。
 * 只寫名字 = 只重做那幾張，其他沿用。配方在 recipe.js。PC_RAW=資料夾 會另外存下沒壓縮的圖 */
'use strict';
const fs = require('fs'), path = require('path'), sharp = require('sharp'), { startServer } = require('../serve'), { openGame } = require('../game_page'), RECIPE = require('./recipe'), { python } = require('../matcap/layout'), { un, b64 } = require('../matcap/fold');
const OUT = path.join(__dirname, '../../assets/pack_props.js'), HEAD = '/* 由 tools/props 產生，不要手改 */\n', want = process.argv[2] ? process.argv[2].split(',') : Object.keys(RECIPE), t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(0) + ' 秒';
(async () => {
  const pack = fs.existsSync(OUT) ? JSON.parse((t => t.slice(t.indexOf('{"'), t.lastIndexOf('}') + 1))(fs.readFileSync(OUT, 'utf8'))) : { pc: {} }, s = await startServer(0), port = (s.server || s).address().port;
  await openGame('http://127.0.0.1:' + port + '/index.html?dev=0&win=0&cycle=0&gpu=mobile&props=0', '', async run => {
    await run(fs.readFileSync(path.join(__dirname, '../matcap/page.js'), 'utf8')); await run(fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8'));
    const M = {}, flat = want.filter(k => !RECIPE[k].direct); for (const k of flat) M[k] = JSON.parse(await run(`JSON.stringify(__pc.mesh(${JSON.stringify(RECIPE[k].part)}))`)); console.log('讀好網格', sec());
    const lays = await Promise.all(flat.map(async k => { const m = M[k], r = RECIPE[k], o = (await python({ [k]: { size: r.size, pad: r.pad || 2, pos: m.pos, nor: m.nor, idx: m.idx, grp: m.grp, scale: m.scale, flat: -1, cost: r.cost || 8, bend: r.bend || .8 } }))[k]; console.log(k, `${un(o.idx, Uint32Array).length / 3} 面、${o.charts} 塊、用掉 ${(o.use * 100).toFixed(0)}%、每公尺 ${o.density.toFixed(0)} 格、頂點 ${o.verts[0]}→${o.verts[1]}`, sec()); return o; }));
    for (const k of want) {
      const r = RECIPE[k], o = lays[flat.indexOf(k)]; if (o) {
      const map = un(o.map, Uint32Array), uv = un(o.uv, Float32Array), idx = un(o.idx, Uint32Array), keys = Object.keys(r.part), st = M[k].start, own = v => { let i = st.length - 1; while (st[i] > v) i--; return i; };
      for (let i = 0; i < keys.length; i++) {
        const loc = new Map(), mp = [], u = [], ix = []; for (let t = 0; t < idx.length; t += 3) { if (own(map[idx[t]]) !== i) continue; for (let c = 0; c < 3; c++) { const v = idx[t + c]; let q = loc.get(v); if (q === undefined) { q = mp.length; loc.set(v, q); mp.push(map[v] - st[i]); u.push(uv[v * 2], uv[v * 2 + 1]); } ix.push(q); } }
        if (mp.length > 65535) throw Error(keys[i] + ' 頂點太多');
        await run(`__pc.set('${keys[i]}',${JSON.stringify({ map: b64(Uint32Array.from(mp)), uv: b64(Float32Array.from(u)), idx: b64(Uint32Array.from(ix)) })});1`);
        pack.pc[keys[i]] = { print: M[k].prints[keys[i]], map: b64(Uint16Array.from(mp)), uv: b64(Uint16Array.from(u, x => Math.round(x * 65535))), idx: b64(Uint16Array.from(ix)) };
      } }
      const b = JSON.parse(await run(`JSON.stringify(__pc.finish('${k}',${JSON.stringify(Object.assign({}, r, { ao: r.ao && r.ao.source }))}))`)); if (b.err.length) throw Error(JSON.stringify(b.err).slice(0, 1500));
      const save = async (name, data, size, q) => { const im = sharp(Buffer.from(data, 'base64'), { raw: { width: size, height: size, channels: 4 } }), z = await im.clone().webp(q).toBuffer(); pack['tex_pc_' + name] = 'data:image/webp;base64,' + z.toString('base64'); if (process.env.PC_RAW) { await im.clone().removeAlpha().png().toFile(path.join(process.env.PC_RAW, name + '.png')); await im.clone().extractChannel(3).png().toFile(path.join(process.env.PC_RAW, name + '_a.png')); } return (z.length / 1024).toFixed(0) + ' KB'; };
      console.log(k, '顏色', r.size, await save(k + '_col', b.map, r.size, { quality: 86, alphaQuality: 90, smartSubsample: true, exact: true }), '法線', r.normal, await save(k + '_nor', b.nor, r.normal, { quality: 88, alphaQuality: 90, smartSubsample: true, exact: true }), '有面的格子', (b.used * 100).toFixed(0) + '%', sec());
    }
    const e = await run('JSON.stringify(window.__errs||[])'); if (e !== '[]') console.log('畫面錯誤', e.slice(0, 2000));
  });
  fs.writeFileSync(OUT, HEAD + 'Object.assign(window.ASSETS=window.ASSETS||{},' + JSON.stringify(pack) + ');\n'); console.log('寫好 assets/pack_props.js', (fs.statSync(OUT).size / 1048576).toFixed(2), 'MB', sec()); process.exit(0);
})().catch(e => { console.error(e.message.slice(0, 3000)); process.exit(1); });
