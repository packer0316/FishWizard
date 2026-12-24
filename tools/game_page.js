/* 用無頭 Chrome 開一次遊戲，等載入完成後執行 fn(run)。bake_sculpts.js、bake_portraits.js 共用。
 *   openGame(網址, 遊戲程式之前先執行的腳本, async run => { const v = await run('頁面裡的運算式'); … return 結果; })
 * 環境變數 CHROME 可以指定 chrome.exe 的位置。遊戲載入失敗或畫面上有錯誤訊息就丟出例外。 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function openGame(url, init, fn) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-bake-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-extensions', '--no-first-run', '--user-data-dir=' + profile, '--remote-debugging-port=0',
    '--window-size=640,360', 'about:blank'], { stdio: 'ignore' });
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
    await sleep(100);
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
    const target = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(t => t.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map();
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const run = async expression => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.error || r.result.exceptionDetails) throw new Error(JSON.stringify(r.error || r.result.exceptionDetails));
      return r.result.result.value;
    };
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: init });
    await send('Page.navigate', { url });
    let state = null;
    for (let i = 0; i < 450; i++) {
      state = await run('window.SG ? { ready: !!SG.ready, errors: SG.errors || [] } : null').catch(() => null);
      if (state && (state.ready || state.errors.length)) break;
      await sleep(200);
    }
    if (!state || !state.ready || state.errors.length) throw new Error('遊戲沒有正常載入：' + JSON.stringify(state));
    const result = await fn(run);
    await send('Browser.close');
    return result;
  } finally {
    await sleep(300);
    chrome.kill();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome 可能還鎖著，留在暫存資料夾 */ }
  }
}

module.exports = { openGame };
