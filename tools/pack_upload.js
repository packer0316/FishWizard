/* 打包要上傳到平台的遊戲：挑出遊戲檔案、把 GLB 壓縮好，再實際開一次確認能玩。每次上傳都用這支產生的資料夾，不要直接傳專案資料夾。
 * 平常直接點兩下根目錄的「上傳平台.bat」就好，它會呼叫這支再上傳（tools/upload_platform.js）；要自己手動上傳時才單獨執行：
 *
 *   node tools/pack_upload.js <輸出資料夾>            打包工作資料夾目前的內容（含還沒 commit 的）
 *   node tools/pack_upload.js <輸出資料夾> <commit>   打包某個版本，例如 main
 *
 * GLB 用 gzip 壓縮，檔名與路徑不變，遊戲下載後由 js/gunzip.js 解開（平台會自動壓 .js，但不壓 .glb）。專案裡的 GLB 不會被改動。
 * 輸出資料夾必須是空的或還不存在。雕塑網格或頭像過期、檔案超過平台上限、遊戲開不起來，都會報錯，結束碼是 1。 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { startServer } = require('./serve');
const { openGame } = require('./game_page');

const ROOT = path.join(__dirname, '..');
const MAX_FILE = 20971520, MAX_TOTAL = 209715200, MAX_FILES = 2000;           // 平台上限（platform_guide 的 uploadLimits）
const SKIP = /^tools\/|(?:^|\/)\.|\.(?:md|cmd|bat)$/i;                            // 開發工具、點檔、平台不收的檔案
const git = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 1 << 28 });
const mb = n => (n / 1048576).toFixed(1) + ' MB';

/* 要上傳的檔案 → [{ name, data }]，GLB 已壓縮 */
function collect(ref) {
  const list = ref ? git('ls-tree', '-r', '-z', '--name-only', ref) : git('ls-files', '-z', '-co', '--exclude-standard');
  const names = [...new Set(list.toString('utf8').split('\0'))].filter(n => n && !SKIP.test(n) && (ref || fs.existsSync(path.join(ROOT, n))));
  return names.map(name => {
    const raw = ref ? git('cat-file', 'blob', ref + ':' + name) : fs.readFileSync(path.join(ROOT, name));
    if (!/\.glb$/i.test(name)) return { name, data: raw, before: raw.length };
    const data = zlib.gzipSync(raw, { level: 9 });
    if (!zlib.gunzipSync(data).equals(raw)) throw new Error(name + ' 壓縮後還原不一致');
    return { name, data, before: raw.length, glb: true };
  });
}

/* 實際開一次打包好的遊戲 → 有問題就丟出例外 */
async function tryOut(dir) {
  const site = await startServer(0, dir);
  try {
    const watch = `window.__w = []; (function () { var o = console.warn; console.warn = function () { __w.push([].join.call(arguments, ' ')); o.apply(console, arguments); }; })();`;
    const warns = await openGame(site.url + 'index.html', watch, run => run('__w'));
    const stale = warns.filter(w => /^\[(?:sdf|slim|portraits|matcap|propcap)\]/.test(w));
    if (stale.length) throw new Error('預先做好的檔案過期了（玩家載入會變慢）：\n  ' + stale.join('\n  '));
  } finally { await site.close(); }
}

/* 打包到 dir（空的或還不存在的資料夾）並試開；ref 沒給 = 工作資料夾目前的內容 */
async function pack(dir, ref) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error('輸出資料夾不是空的：' + dir);
  const files = collect(ref), glb = files.filter(f => f.glb), sum = (l, k) => l.reduce((a, f) => a + (k ? f.before : f.data.length), 0);
  if (!files.some(f => f.name === 'js/gunzip.js')) throw new Error('這個版本還沒有解壓 GLB 的程式（js/gunzip.js），壓縮後會打不開，請改用較新的版本');
  const big = files.filter(f => f.data.length > MAX_FILE);
  if (big.length) throw new Error('超過平台單檔上限 20 MB：' + big.map(f => f.name + ' ' + mb(f.data.length)).join('、'));
  if (files.length > MAX_FILES || sum(files) > MAX_TOTAL) throw new Error('超過平台總量上限：' + files.length + ' 檔、' + mb(sum(files)));
  for (const f of files) {
    const to = path.join(dir, f.name);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, f.data);
  }
  console.log(`打包好 ${files.length} 檔、${mb(sum(files))} → ${dir}`);
  console.log(`  GLB ${glb.length} 個：${mb(sum(glb, true))} 壓成 ${mb(sum(glb))}`);
  await tryOut(dir);
  console.log('試開通過：遊戲正常載入，雕塑網格與頭像都是最新的');
}

module.exports = { pack };

if (require.main === module) (async function () {
  const [out, ref] = process.argv.slice(2);
  if (!out) throw new Error('用法：node tools/pack_upload.js <輸出資料夾> [commit]');
  await pack(path.resolve(out), ref);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
