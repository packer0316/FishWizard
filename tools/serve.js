/* 巫師戰紀的本機預覽。node tools/serve.js [--open]，Ctrl+C 停止。 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream');
const { spawn } = require('node:child_process');

const ROOT = fs.realpathSync(path.join(__dirname, '..'));
const HOST = '127.0.0.1';
const PORT = 8765;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg'
};
const GAME_FILES = [
  /^\/assets\/worlds\/(?:Moonkeep_v4|Square_v3|Shrine_v4|AstrolabeHall_v3|Veilmoor_v4|RoyalLibrary_v3|Street_v2|CloudTerrace_v1|DartPub_v1)\.glb$/,
  /^\/tools\/lit_worlds\/source\/\w+\.(?:glb|js)$/,      // 本機開發預覽與 ?lit=0 使用的原始場景及貼圖
  /^\/(?:index\.html|cover\.jpg|css\/[\w-]+\.css)$/,
  /^\/(?:js\/(?:creatures\/)?|lib\/)[\w-]+(?:\.min)?\.js$/,
  /^\/assets\/(?:pack_\w+\.js|audio\/bgm\.mp3|help\/\w+\.jpg)$/,
  /^\/assets\/ui\/(?:fonts\.js|\w+\.png)$/,
  /^\/assets\/models\/miser\/Miser_v14\.glb$/,
  /^\/assets\/models\/wraith\/Wraith_v5\.glb$/,
  /^\/assets\/models\/treant\/Treant_v5\.glb$/,
  /^\/assets\/models\/dryad\/Treant_v7\.glb$/,
  /^\/assets\/models\/gargoyle\/Gargoyle_v4\.glb$/,
  /^\/assets\/models\/werewolf\/Werewolf_v4\.glb$/,
  /^\/assets\/models\/snowling\/Snowling_v4\.glb$/,
  /^\/assets\/models\/pumpkin\/Pumpkin_v4\.glb$/,
  /^\/assets\/models\/wizard\/PlayerWizard_v6\.glb$/,
  /^\/assets\/models\/brownie\/Brownie_v5\.glb$/,
  /^\/assets\/models\/cockatrice\/Cockatrice_v4\.glb$/
];

// 只允許遊戲頁面和執行時資源。先驗證原始路徑，避免 URL 正規化吃掉 ../。
function publicPath(url, root) {
  let name;
  try { name = decodeURIComponent(url.split('?')[0]); } catch { return null; }
  if (name === '/') name = '/index.html';
  if (!GAME_FILES.some(rule => rule.test(name))) return null;
  return path.join(root, name);
}

// Chrome 播放或拖曳背景音樂時只要求一段位元組。
function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

async function serve(req, res, root) {
  const port = req.socket.localPort;
  const fail = status => { res.writeHead(status); res.end(); };
  if (req.headers.host !== HOST + ':' + port && req.headers.host !== 'localhost:' + port) return fail(403);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return fail(405);
  }
  if (req.url === '/favicon.ico') return fail(204);
  const file = publicPath(req.url, root);
  if (!file) return fail(404);
  try {
    // 排除指向其他檔案的符號連結和 Windows 目錄接合點。
    if (path.relative(file, await fs.promises.realpath(file)) !== '') return fail(404);
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) return fail(404);
    const size = stat.size;
    const tag = '"' + size + '-' + stat.mtimeMs + '"';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('ETag', tag);
    if (req.headers['if-none-match'] === tag) return fail(304);
    res.setHeader('Content-Type', MIME[path.extname(file)]);
    res.setHeader('Accept-Ranges', 'bytes');
    let range;
    if (req.headers.range) {
      range = byteRange(req.headers.range, size);
      if (!range) { res.setHeader('Content-Range', 'bytes */' + size); return fail(416); }
      res.statusCode = 206;
      res.setHeader('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + size);
    }
    res.setHeader('Content-Length', range ? range.end - range.start + 1 : size);
    if (req.method === 'HEAD') return res.end();
    pipeline(fs.createReadStream(file, range), res, () => {}); // 換頁或跳播也會關閉檔案
  } catch { fail(404); }
}

// 工具呼叫不帶埠號時，用系統分配的臨時埠，避免搶占遊戲視窗的連線。root 可以指定別的遊戲資料夾（pack_upload.js 用來試開打包好的那份）。
function startServer(port = 0, root = ROOT) {
  root = fs.realpathSync.native(root);                  // native 會把 JAOREN~1 這種短檔名展開；不展開的話，下面的 realpath 檢查會把每個檔案都擋掉
  const server = http.createServer((req, res) => serve(req, res, root));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      const url = 'http://' + HOST + ':' + server.address().port + '/';
      const close = () => new Promise(done => {
        server.close(done);
        server.closeAllConnections?.();
      });
      resolve({ url, close, server });
    });
  });
}

function openBrowser({ url, server }) {
  const win = process.platform === 'win32';
  const manual = () => console.warn('請用瀏覽器開啟 ' + url);
  if (!win) {
    const child = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore' });
    child.on('error', manual);
    child.unref();
    return;
  }

  // 以本機伺服器收到首頁請求作為開啟成功的依據。Windows 網址關聯失效時再直接啟動瀏覽器。
  let opened = false, triedFallback = false;
  function fallback() {
    if (opened || triedFallback || !server.listening) return;
    triedFallback = true;
    const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const browser = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
      .flatMap(name => roots.map(root => path.join(root, name))).find(file => fs.existsSync(file));
    if (!browser) return manual();
    const child = spawn(browser, [url], { stdio: 'ignore', detached: true });
    child.on('error', manual);
    child.unref();
  }
  const timer = setTimeout(fallback, 6000);
  timer.unref();
  function onPage(req) {
    if (req.method !== 'GET' || !/^\/(?:index\.html)?(?:\?|$)/.test(req.url)) return;
    opened = true;
    clearTimeout(timer);
    server.off('request', onPage);
    console.log('瀏覽器已連線。');
  }
  server.on('request', onPage);
  // start 的第一組引號是視窗標題。網址僅由固定的 127.0.0.1 與本機埠號組成。
  const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '""', url],
    { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' });
  child.on('error', fallback);
  child.on('exit', code => { if (code !== 0) fallback(); });
  child.unref();
}

function watchLauncher(site) {
  const parent = process.ppid;
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(watch);
    site.close();
  }
  // 若終端機被強制關閉、沒送出關閉訊號，仍會在一秒內結束該視窗的服務。
  const watch = setInterval(() => {
    try { process.kill(parent, 0); } catch (e) { if (e.code === 'ESRCH') stop(); }
  }, 1000);
  watch.unref();
  for (const signal of ['SIGINT', 'SIGBREAK', 'SIGHUP', 'SIGTERM']) process.once(signal, stop);
}

async function launch() {
  // 每個啟動視窗只管理自己的伺服器，關閉時不影響其他視窗。
  for (let p = PORT; p < PORT + 10; p++) {
    let site;
    try {
      site = await startServer(p);
    } catch (e) {
      if (e.code === 'EADDRINUSE' || e.code === 'EACCES') continue;
      throw e;
    }
    if (process.argv.includes('--watch-parent')) watchLauncher(site);
    console.log('巫師戰紀已啟動。遊戲期間請保留此視窗，關閉視窗即可停止伺服器。');
    console.log(site.url);
    if (process.argv.includes('--open')) openBrowser(site);
    return;
  }
  throw new Error('本機預覽連接埠已全數占用。');
}

module.exports = { startServer };
if (require.main === module) launch().catch(e => { console.error(e.message); process.exitCode = 1; });
