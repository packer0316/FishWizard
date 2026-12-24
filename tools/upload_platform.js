/* 打包、壓縮 GLB、上傳到金碟遊樂場。平常點兩下根目錄的「上傳平台.bat」執行。
 *
 *   1. 選要上傳的版本：工作資料夾目前的內容，或 main 最新的 commit
 *   2. 打包並試開（tools/pack_upload.js），過不了就停在這裡，不會動到線上版本
 *   3. 確認後登入、上傳。平台不用審核，傳完立刻上線
 *   4. 核對線上版本就是剛傳的那份，並抽一個 GLB 下載回來比對
 *
 * 密碼不寫在任何專案檔案裡：第一次執行時輸入，可以選擇由 Windows 加密後記在 %LOCALAPPDATA%\ChineseFish，
 * 只有這台電腦的這個 Windows 帳號解得開。執行「上傳平台.bat --forget」可以清除。
 * 平台一個帳號同時只能登入一處，所以上傳會讓瀏覽器裡的登入失效，重新登入即可。 */
'use strict';
const { execFileSync, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { pack } = require('./pack_upload');

const GAME_ID = '90560a4287029831099407b30d1d0c07', SLUG = 'wizard-wars-1';
// 測試時可以用 GS_TEST_BASE 指到本機的模擬平台；只接受 127.0.0.1，避免把密碼送到別的地方
const BASE = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.GS_TEST_BASE || '') ? process.env.GS_TEST_BASE : 'https://goldsaucer.ovan929.chatgpt.site';
const SAVED = path.join(process.env.LOCALAPPDATA || os.homedir(), 'ChineseFish', 'goldsaucer.json');
const ROOT = path.join(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 詢問 ---------- */
let lines = null;
function ask(question, hidden) {
  process.stdout.write(question);
  if (!process.stdin.isTTY) {                          // 測試時從管線讀
    if (!lines) lines = readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]();
    return lines.next().then(x => { console.log(); if (x.done) throw new Error('沒有輸入，已取消'); return x.value.trim(); });
  }
  if (!hidden) return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
    rl.once('line', s => { rl.close(); resolve(s.trim()); });
  });
  return new Promise((resolve, reject) => {            // 密碼：畫面上只顯示 *
    const input = process.stdin; let text = '';
    const end = (fn, v) => { input.off('data', key); input.setRawMode(false); input.pause(); console.log(); fn(v); };
    const key = chunk => {
      for (const c of chunk.toString('utf8')) {
        if (c === '\r' || c === '\n') return end(resolve, text);
        if (c === '\u0003') return end(reject, new Error('已取消'));
        if (c === '\b' || c === '\u007f') { if (text) { text = text.slice(0, -1); process.stdout.write('\b \b'); } }
        else if (c >= ' ') { text += c; process.stdout.write('*'); }
      }
    };
    input.setRawMode(true); input.resume(); input.on('data', key);
  });
}
const yes = s => /^y/i.test(s);

/* ---------- 帳號密碼（Windows DPAPI 加密） ---------- */
function dpapi(script, text) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference = 'Stop'; $t = [Console]::In.ReadToEnd().Trim(); " + script], { input: text, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0 || !r.stdout.trim()) throw new Error('Windows 加密功能無法使用');
  return r.stdout.trim();
}
const seal = s => dpapi('ConvertTo-SecureString $t -AsPlainText -Force | ConvertFrom-SecureString', Buffer.from(s, 'utf8').toString('base64'));
const unseal = s => Buffer.from(dpapi("[Net.NetworkCredential]::new('', (ConvertTo-SecureString $t)).Password", s), 'base64').toString('utf8');
function forget() { fs.rmSync(SAVED, { force: true }); }
function load() {
  try { const s = JSON.parse(fs.readFileSync(SAVED, 'utf8')); return { username: s.username, password: unseal(s.secret), saved: true }; }
  catch (e) { return null; }
}
function save(who) {
  fs.mkdirSync(path.dirname(SAVED), { recursive: true });
  fs.writeFileSync(SAVED, JSON.stringify({ username: who.username, secret: seal(who.password) }));
}

/* ---------- 平台 API ---------- */
let cookie = '';
async function api(p, { method, json, form } = {}) {
  const headers = { origin: BASE, referer: BASE + '/studio', 'user-agent': 'Mozilla/5.0' };
  if (cookie) headers.cookie = cookie;
  if (json !== undefined) headers['content-type'] = 'application/json';
  const body = form || (json !== undefined ? JSON.stringify(json) : undefined);
  const r = await fetch(BASE + p, { method: method || (body ? 'POST' : 'GET'), headers, body });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error('平台回應 HTTP ' + r.status + '（' + p.replace(/[0-9a-f]{32}/g, '…') + '）' + text.slice(0, 400)), { status: r.status });
  const set = r.headers.getSetCookie();
  return { data: text ? JSON.parse(text) : null, set };
}
async function login() {
  for (let i = 0, who = load(); i < 3; i++, who = null) {
    if (!who) {
      const name = os.userInfo().username, username = await ask('平台帳號（直接按 Enter = ' + name + '）：') || name;
      who = { username, password: await ask('平台密碼（輸入時只會顯示 *）：', true) };
      if (!who.password) { console.log('沒有輸入密碼'); continue; }
    }
    try {
      const r = await api('/api/auth/login', { json: { username: who.username, password: who.password, rememberDevice: false, autoLogin: false } });
      cookie = r.set.map(c => c.split(';')[0]).join('; ');
      if (!cookie) throw new Error('登入後沒有收到平台的登入憑證');
      console.log('已登入：' + who.username);
      if (!who.saved && yes(await ask('要記住密碼嗎？由 Windows 加密，只有這台電腦的你解得開 (Y/N)：'))) {
        try { save(who); console.log('已記住，下次不用再輸入'); } catch (e) { console.log('沒有記住：' + e.message); }
      }
      return;
    } catch (e) {
      if (![400, 401, 403, 422].includes(e.status)) throw e;
      console.log('登入失敗，請確認帳號密碼。' + e.message);
      if (who.saved) { forget(); console.log('已清除先前記住的密碼'); }
    }
  }
  throw new Error('登入失敗，已停止。線上版本沒有變動');
}

function filesIn(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => {
    const full = path.join(e.parentPath, e.name), bytes = fs.readFileSync(full);
    return { path: path.relative(dir, full).replace(/\\/g, '/'), bytes, size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  }).sort((a, b) => a.path < b.path ? -1 : 1);
}
async function upload(files) {
  const start = (await api('/api/games/' + GAME_ID + '/uploads', { json: { files: files.map(f => ({ path: f.path, size: f.size, sha256: f.sha256 })) } })).data;
  const vid = start.versionId, limit = Math.floor(start.maxRequestBytes * 0.9), total = files.reduce((a, f) => a + f.size, 0);
  try {
    let batch = [], size = 0, sent = 0;
    const flush = async () => {
      if (!batch.length) return;
      const form = new FormData();
      for (const f of batch) { form.append('path', f.path); form.append('file', new Blob([f.bytes])); }
      await api('/api/uploads/' + vid + '/files', { form });
      sent += size; batch = []; size = 0;
      console.log('  上傳中 ' + Math.round(sent / total * 100) + '%');
    };
    for (const f of files) { if (batch.length && size + f.size > limit) await flush(); batch.push(f); size += f.size; }
    await flush();
    const v = (await api('/api/uploads/' + vid + '/complete', { json: {} })).data.version;
    if (!v || v.status !== 'approved') throw new Error('平台沒有核准這個版本：' + JSON.stringify(v && v.status));
    return vid;
  } catch (e) {
    await api('/api/uploads/' + vid, { method: 'DELETE' }).catch(() => {});       // 丟掉傳到一半的版本
    throw new Error(e.message + '\n上傳沒有完成，線上仍是原本的版本');
  }
}
async function verify(vid, files) {
  let live = null;
  for (let i = 0; i < 10; i++) {
    live = (await api('/api/games/' + SLUG)).data.versionId;
    if (live === vid) break;
    await sleep(2000);
  }
  if (live !== vid) throw new Error('上傳完成，但線上還不是新版本（目前 ' + live + '，剛上傳 ' + vid + '）。請稍後到平台確認');
  const glb = files.filter(f => /\.glb$/i.test(f.path)).sort((a, b) => a.size - b.size)[0];
  if (glb) {
    const r = await fetch(BASE + '/play-content/' + vid + '/' + glb.path, { headers: cookie ? { cookie } : {} });
    const got = crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');
    if (!r.ok || got !== glb.sha256) throw new Error('新版本已上線，但線上的 ' + glb.path + ' 跟上傳的不一樣（HTTP ' + r.status + '），遊戲可能打不開，請盡快處理');
  }
  console.log('核對通過：線上就是剛上傳的版本，壓縮的 GLB 也完整');
}

(async function () {
  if (process.argv.includes('--forget')) { forget(); console.log('已清除記住的密碼'); return; }
  const dirty = git('status', '--porcelain').split('\n').filter(Boolean).length;
  console.log('要上傳哪個版本？');
  console.log('  1. 工作資料夾目前的內容' + (dirty ? '（有 ' + dirty + ' 個檔案還沒 commit，會一起上傳）' : '（跟目前的 commit 相同）'));
  console.log('  2. main 最新的 commit：' + git('log', '-1', '--format=%h %s', 'main'));
  const pick = await ask('請輸入 1 或 2：');
  if (pick !== '1' && pick !== '2') throw new Error('沒有選擇版本，已取消');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-upload-'));
  try {
    console.log('\n打包中，約需 10～30 秒…');
    await pack(path.join(tmp, 'game'), pick === '2' ? 'main' : undefined);
    const files = filesIn(path.join(tmp, 'game'));
    console.log('\n上傳後會立刻上線，所有玩家都會玩到新版本。');
    if (!yes(await ask('確定要上傳嗎？(Y/N)：'))) { console.log('已取消，線上版本沒有變動'); return; }
    await login();
    const vid = await upload(files);
    console.log('上傳完成，版本 ' + vid.slice(0, 8));
    await verify(vid, files);
    console.log('\n遊戲網址：' + BASE + '/g/' + SLUG);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error('\n' + e.message); process.exitCode = 1; }).finally(() => process.stdin.unref && process.stdin.unref());
