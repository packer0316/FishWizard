/* 預先拍好怪物頭像：把 js/portraits.js 現場拍的圖存成 assets/pack_portraits.js，載入時直接讀，不用每次重拍。
 *
 *   node tools/bake_portraits.js                  全部重拍（換了怪物模型、材質、姿勢，或改了 portraits.js 的 VIEW 之後）
 *   node tools/bake_portraits.js --check          真的重拍一次、跟存檔比，不寫檔（上傳平台之前跑；過期時結束碼是 1）
 *   node tools/bake_portraits.js --sheet <檔案>   另外把全部頭像排成一張圖，方便檢查
 *
 * 雕塑外形也改了的話，先跑 bake_sculpts.js 再跑這支（頭像的記號裡有雕塑的指紋）。 */
'use strict';
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { startServer } = require('./serve');
const { openGame } = require('./game_page');

const OUT = path.join(__dirname, '..', 'assets', 'pack_portraits.js');
const WEBP = { nearLossless: true, quality: 60, effort: 6 };      // 近無損：一般有損壓縮（q92）會讓南瓜這種鮮豔的邊緣糊掉，只省 200 KB
const LIMIT = 0.1;                                    // --check：超過這個百分比的像素明顯不同（>16/255）就算過期。同一台電腦重拍是 0，只改眼睛顏色約 0.3

/* 拍動翅膀、書頁的姿勢由亂數決定，挑過好看的種子（沒列的用 20261224）；想換姿勢就改數字重拍，用 --sheet 看結果 */
const POSE = { book: 7, fairy: 2, owl: 7 };

/* 亂數固定種子：姿勢裡有隨機的相位，每次拍出來才會一樣。portraits.js 每拍一隻之前會呼叫 SG_RESEED 重設，
 * 不然場景、特效的程式多用了幾次亂數，後面的怪物姿勢就全變了，--check 會誤報 */
const SEED = `(function () { var s; window.SG_RESEED = function (key) { s = ${JSON.stringify(POSE)}[key] || 20261224; }; SG_RESEED(); Math.random = function () { s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();`;

/* 現場拍一輪 → [{ key, name, sig, webp }]。頭像是大特寫，用原本逐像素算光的畫法拍（matcap=0），細節比較多；
 * FINE 裡的相反：烘好的貼圖才是細節最多的（寶箱，tools/matcap/fine.js），用平常的畫法拍 */
const FINE = ['chest'];
async function shoot(base) {
  const take = q => openGame(base + 'index.html?portraits=live' + q, SEED, run =>
    run('SG.TYPES.filter(function (t) { return SG.portraits.url[t.key]; }).map(function (t) { return { key: t.key, name: t.name, sig: SG.portraits.sig(t.key), png: SG.portraits.url[t.key] }; })'));
  const [list, now] = await Promise.all([take('&matcap=0'), take('')]);
  list.forEach((p, i) => { if (FINE.includes(p.key)) list[i] = now.find(q => q.key === p.key); });
  for (const p of list) p.webp = await sharp(Buffer.from(p.png.split(',')[1], 'base64')).webp(WEBP).toBuffer();
  return list;
}

/* 兩張圖有多少 % 的像素明顯不同（顏色先乘透明度：全透明的地方底色是什麼都沒差） */
async function differ(a, b) {
  const [A, B] = await Promise.all([a, b].map(x => sharp(x).ensureAlpha().raw().toBuffer()));
  if (A.length !== B.length) return 100;
  let n = 0;
  for (let i = 0; i < A.length; i += 4) {
    let d = Math.abs(A[i + 3] - B[i + 3]);
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(A[i + k] * A[i + 3] - B[i + k] * B[i + 3]) / 255);
    if (d > 16) n++;
  }
  return n / (A.length / 4) * 100;
}

function stored() {
  const box = {};
  new Function('window', fs.readFileSync(OUT, 'utf8'))(box);
  return box.ASSETS.portraits;
}

async function sheet(list, file) {
  const S = 256, cols = 8, rows = Math.ceil(list.length / cols);
  await sharp({ create: { width: cols * S, height: rows * S, channels: 3, background: '#3a3346' } })
    .composite(list.map((p, i) => ({ input: p.webp, left: i % cols * S, top: Math.floor(i / cols) * S }))).png().toFile(file);
}

module.exports = { shoot, differ, stored };

if (require.main === module) (async function () {
  const site = await startServer(), argv = process.argv.slice(2), at = argv.indexOf('--sheet');
  try {
    const list = await shoot(site.url);
    if (!list.length) throw new Error('沒有拍到任何頭像');
    if (at >= 0) await sheet(list, path.resolve(argv[at + 1]));
    if (argv.includes('--check')) {
      const old = stored(), bad = [];
      for (const p of list) {
        const o = old[p.key], pct = o ? await differ(Buffer.from(o.url.split(',')[1], 'base64'), p.webp) : 100;
        if (!o || o.sig !== p.sig || pct > LIMIT) bad.push(p.name + (o ? '（' + (o.sig !== p.sig ? '記號不符，' : '') + pct.toFixed(1) + '% 不同）' : '（沒有存檔）'));
      }
      if (bad.length) { console.error('頭像過期，請重拍：' + bad.join('、')); process.exitCode = 1; }
      else console.log('檢查通過：' + list.length + ' 張頭像都是最新的');
      return;
    }
    const pack = {};
    list.forEach(p => { pack[p.key] = { sig: p.sig, url: 'data:image/webp;base64,' + p.webp.toString('base64') }; });
    const js = '/* 由 tools/bake_portraits.js 產生，不要手改 */\nwindow.ASSETS=window.ASSETS||{};window.ASSETS.portraits=' + JSON.stringify(pack) + ';\n';
    fs.writeFileSync(OUT, js);
    const live = await openGame(site.url + 'index.html', '', run => run('SG.portraits.live'));
    if (live.length) throw new Error('寫好了，但遊戲沒有用到這幾張：' + live.join('、'));
    console.log('拍好 ' + list.length + ' 張頭像 → assets/pack_portraits.js ' + js.length + ' 位元組，遊戲已確認全部讀得到');
  } finally { await site.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
