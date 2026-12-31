/* 說明頁的開獎畫面：在遊戲裡把每隻 BOSS 的特殊表演演一次，停在最精彩的那一格拍下來，存成 assets/help/<種類>.jpg。
 *
 *   node tools/help_shots.js [種類 ...]                         不給種類 = 全部重拍
 *   node tools/help_shots.js --preview <資料夾> <種類> 秒 秒 …   挑秒數用：同一場表演在各個秒數各拍一張，存到 <資料夾>/<種類>_<秒>.jpg
 *
 * 用無頭 Chrome 開 index.html（環境變數 CHROME 可以指定 chrome.exe 的位置），每隻 BOSS 各開一次新頁面：
 *   亂數固定種子（每次拍出來一樣）→ 暫停遊戲 → 讓場面自然走一段時間（warmup 預設 10 秒） → 在中庭中央放這隻 BOSS、旁邊補幾隻指定的怪 →
 *   觸發表演（總倍率固定）→ 一格一格推進到指定的秒數 → 藏起介面（按鈕、金幣列），只留 3D 畫面與表演的倍率字 → 截圖、裁切、縮成 960×540。
 * 表演改了、畫面不對，就調下面 SHOTS 的秒數（t）、裁切框（crop：1280×720 畫面上的 x, y, 寬, 高；寬高比 16:9）重拍。 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const sharp = require('sharp');
const { startServer } = require('./serve');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'help');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
/* key：種類；T：總倍率；extra：補在 BOSS 附近的怪；z：BOSS 站的縱深；t：表演開始後第幾秒拍；crop：裁切框；
 * seed：亂數種子（場上其他怪物的站位跟著變；BOSS 被擋住時換一個）。渲染倍率、出怪規則改了，同樣的秒數拍出來也會不一樣，要重挑。 */
const SHOTS = [
  { key: 'clown', T: 120, extra: ['book', 'fairy', 'brownie', 'owl'], z: -8, t: 22.5, crop: [0, 0, 1280, 720] },   // 紅心豪賭：第一人稱舉鏢對著霓虹鏢靶，五秒倒數，小丑站在旁邊看
  { key: 'hippogriff', T: 150, extra: ['book', 'fairy', 'brownie', 'owl'], z: -8, t: 47.5, crop: [0, 0, 1280, 720] },   // 雲巔鬥法：最後一回合，兩道光在中間對撞
  { key: 'hydra', T: 300, extra: ['book', 'fairy', 'brownie', 'owl', 'gargoyle', 'book'], z: -10, t: 23.35, crop: [0, 0, 1280, 720] },
  { key: 'dragon', T: 150, extra: ['book', 'fairy', 'brownie', 'owl', 'gargoyle', 'book'], z: -10, t: 34.9, crop: [0, 0, 1280, 720] },   // 龍焰拉霸：最後一轉開出三個烈焰七
  { key: 'miser', T: 60, extra: ['book', 'fairy', 'brownie', 'owl', 'gargoyle', 'book'], z: -8, t: 21.3, crop: [0, 0, 1280, 720] },   // 斷頭抽牌：特寫翻開一張數字牌
  { key: 'giant', T: 60, extra: ['book', 'fairy', 'brownie', 'owl', 'book', 'fairy'], z: -8, t: 4.2, crop: [40, 20, 1200, 675], seed: 31 },
  { key: 'werewolf', T: 60, extra: ['book', 'fairy', 'brownie', 'owl', 'gargoyle', 'book'], z: -8, t: 2.783, crop: [298, 174, 560, 315], seed: 31 },   // 追上下一隻獵物前，側面保留尾巴與冷光殘影
  { key: 'treant', T: 40, extra: ['werewolf', 'cockatrice', 'brownie', 'book', 'owl', 'gargoyle'], z: -8.5, t: 2.25, crop: [320, 184, 640, 360], seed: 31 },
  { key: 'dryad', T: 40, extra: ['book', 'book', 'fairy', 'cockatrice', 'owl'], z: -6, yaw: -0.55, t: 1.57, crop: [398, 205, 496, 279], seed: 20, warmup: 7 },   // 站姿施法，讓兩側的魔藤襯出前伸的手
  { key: 'cockatrice', T: 40, extra: ['book', 'fairy', 'brownie', 'owl', 'gargoyle', 'book'], z: -5.6, t: 1.45, crop: [264, 185, 768, 432], seed: 31, warmup: 4 },
  { key: 'chest', T: 50, extra: [], z: -7, t: 4, crop: [0, 0, 1280, 720] },
  { key: 'wraith', T: 40, extra: ['book', 'fairy', 'owl', 'brownie', 'book', 'fairy'], z: -8, t: 2.9, crop: [90, 120, 1100, 619] }
];
const W = 960, H = 540;

const sleep = ms => new Promise(r => setTimeout(r, ms));
/* 拍一場：times = 要拍的秒數（遞增）；out(t) = 存檔路徑 */
async function capture(baseUrl, job, times, out) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const profile = path.join(os.tmpdir(), 'help-shots-' + port + '-' + process.pid);
  const url = baseUrl + 'index.html?dev=0&scale=1.5';   // 渲染放大 1.5 倍，裁切放大後才不糊
  const chrome = spawn(CHROME, ['--headless=new', '--disable-extensions', '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
  try {
    let target = null;
    for (let i = 0; i < 60 && !target; i++) {
      await sleep(200);
      try { target = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(t => t.type === 'page'); } catch (e) { /* Chrome 還沒起來 */ }
    }
    if (!target) throw new Error('連不上 Chrome（' + CHROME + '）');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const pending = new Map();
    ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const run = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    // 可以重設種子的亂數（每次拍出來的場面一樣）；遊戲一建立就暫停，畫面照畫、模擬不走，由下面一格一格推進
    await send('Page.addScriptToEvaluateOnNewDocument', { source:
      'window.__seed=function(n){var s=n|0;Math.random=function(){s=s+0x6D2B79F5|0;var t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};};__seed(1);' +
      'var __pz=setInterval(function(){if(window.SG){SG.paused=true;clearInterval(__pz);}},0);' });
    await send('Page.navigate', { url });
    for (let i = 0; i < 300; i++) { if (await run("!!(window.SG && SG.ready && document.querySelector('#loading.hide'))").catch(() => false)) break; await sleep(200); }
    await sleep(800);
    // 準備好場面、觸發表演（同一次呼叫裡做完，中間不會插進別的幀）
    await run(`(function(){
      SG.paused = true; __seed(${job.seed || 20261216});
      var G = SG.game, i;
      document.getElementById('hud').style.visibility = 'hidden';
      SG.overlay.banner = function () {};            // 表演標題不拍（說明頁上已經寫了）
      // 疊加層（飄字、金幣）平常跟著畫面的真實時間走；這裡改成跟模擬一起推進，等截圖時不動，拍出來才每次一樣
      var od = SG.overlay.draw; SG.overlay.draw = function () { od(0); };
      window.__step = function () { SG.step(1 / 60); od(1 / 60); };
      for (i = 0; i < ${(job.warmup ?? 10) * 60}; i++) __step();
      var m = G.spawn(SG.TYPE_BY_KEY[${JSON.stringify(job.key)}], { u: 0.5, z0: ${job.z}, z1: ${job.z}, dir: 1 });
      var P = [[0.3, -5.5], [0.7, -5], [0.42, -3.2], [0.62, -8.5], [0.25, -9], [0.78, -9.5]];
      ${JSON.stringify(job.extra)}.forEach(function (k, j) { G.spawn(SG.TYPE_BY_KEY[k], { u: P[j % 6][0], z0: P[j % 6][1], z1: P[j % 6][1], dir: j % 2 ? 1 : -1 }); });
      for (i = 0; i < 30; i++) __step();
      // 有指定取景角度的角色，先停下再轉向（弧度），避免移動時自動轉回側面。
      var yaw = ${job.yaw ?? 'null'};
      if (yaw !== null) { m.moveK = 0; m.yaw = yaw; }
      SG.shows.trigger(m, 100, ${job.T});
      window.__sh = SG.shows.list[SG.shows.list.length - 1]; window.__n = 0;
    })()`);
    for (const t of times) {
      const info = await run(`(function(){
        var s = window.__sh;
        while (window.__n < Math.round(${t} * 60) && SG.shows.list.indexOf(s) >= 0) { __step(); window.__n++; }
        var r = document.querySelector('canvas').getBoundingClientRect();
        return { t: s.t, rect: [r.left, r.top, r.width, r.height], errors: SG.errors };
      })()`);
      if (info.errors.length) throw new Error(job.key + '：遊戲出錯 ' + info.errors.join(' / '));
      await sleep(400);                              // 讓畫面畫完這一格
      const [rx, ry, rw] = info.rect, k = rw / 1280, c = job.crop;
      const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: rx + c[0] * k, y: ry + c[1] * k, width: c[2] * k, height: c[3] * k, scale: W / (c[2] * k) } });
      await sharp(Buffer.from(shot.result.data, 'base64')).resize(W, H, { fit: 'cover' }).jpeg({ quality: 84, mozjpeg: true }).toFile(out(t));
      console.log(job.key.padEnd(11), 't=' + info.t.toFixed(2), '→', path.relative(ROOT, out(t)));
    }
    ws.close();
  } finally {
    chrome.kill();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome 可能還鎖著，下次再清 */ }
  }
}

async function shoot(baseUrl) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--preview') {
    const dir = path.resolve(argv[1]), job = SHOTS.find(j => j.key === argv[2]), times = argv.slice(3).map(Number);
    if (!job || !times.length) throw new Error('用法：--preview <資料夾> <種類> 秒 秒 …');
    fs.mkdirSync(dir, { recursive: true });
    await capture(baseUrl, job, times, t => path.join(dir, job.key + '_' + t + '.jpg'));
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const job of SHOTS) if (!argv.length || argv.includes(job.key)) await capture(baseUrl, job, [job.t], () => path.join(OUT, job.key + '.jpg'));
}

(async function () {
  const site = await startServer();
  try { await shoot(site.url); } finally { await site.close(); }
})().catch(function (e) { console.error(e.message || e); process.exit(1); });
