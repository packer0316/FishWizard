/* GLB 貼圖：解開成一般圖檔 → 自己壓縮 → 包回 GLB。只換圖片，網格、骨架、動畫、材質設定原樣搬過去。
 *
 *   node tools/glb_textures.js unpack [GLB 名稱 ...]          解到 tools/raw/glb_textures/<GLB 名稱>/，另附 _清單.csv
 *   node tools/glb_textures.js pack [GLB 名稱 ...]            包回去，存到 tools/raw/glb_textures/_packed/（不動 assets）
 *   node tools/glb_textures.js pack --apply [GLB 名稱 ...]    包好、檢查通過後直接蓋掉 assets 裡的 GLB
 *
 * 名稱例如 Miser_v11；不給 = 全部。
 * 對應靠檔名開頭的編號（00_、01_…），所以編號不能改；副檔名可以換（png / jpg / webp），刪掉的圖 = 沿用原圖。
 * 已經解開過的資料夾不會重解（怕蓋掉壓好的圖），要重來加 --force。 */
'use strict';
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'raw', 'glb_textures');
const PACKED = path.join(OUT, '_packed');
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const WEBP = 'EXT_texture_webp';
const mb = n => (n / 1048576).toFixed(1);
const vram = (w, h) => w * h * 4 * 4 / 3;                    // RGBA8 + mipmap

function findGlbs(names) {
  const all = [];
  for (const top of ['models', 'worlds']) (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.glb$/i.test(e.name)) all.push({ name: e.name.slice(0, -4), file: p, world: top === 'worlds' });
    }
  })(path.join(ROOT, 'assets', top));
  const miss = names.filter(n => !all.some(g => g.name === n));
  if (miss.length) throw new Error('找不到 ' + miss.join('、') + '；可用的有 ' + all.map(g => g.name).join('、'));
  return names.length ? all.filter(g => names.includes(g.name)) : all;
}

function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'glTF' || b.readUInt32LE(4) !== 2) throw new Error(file + ' 不是 glTF 2.0 的 GLB');
  const jl = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + jl)), o = 20 + jl;
  if (b.toString('latin1', o + 4, o + 7) !== 'BIN') throw new Error(file + ' 沒有內嵌的 BIN 區塊');
  return { json, bin: b.subarray(o + 8, o + 8 + b.readUInt32LE(o)), bytes: b.length };
}
const viewBytes = (g, i) => { const v = g.json.bufferViews[i], s = v.byteOffset || 0; return g.bin.subarray(s, s + v.byteLength); };

/* 每張圖被材質拿去做什麼用 */
function usages(json) {
  const use = json.images.map(() => new Set());
  const mark = (info, tag) => {
    if (!info) return;
    const t = json.textures[info.index];
    use[t.source !== undefined ? t.source : t.extensions[WEBP].source].add(tag);
  };
  for (const m of json.materials || []) {
    const p = m.pbrMetallicRoughness || {};
    mark(p.baseColorTexture, 'basecolor'); mark(p.metallicRoughnessTexture, 'orm'); mark(m.occlusionTexture, 'orm');
    mark(m.normalTexture, 'normal'); mark(m.emissiveTexture, 'emissive');
  }
  return use.map(s => ({ tag: s.size ? [...s].sort().join('-') : 'unused' }));
}
/* 這張圖的透明度有沒有作用。樹葉、蕨類是在遊戲程式裡才開透明裁切，GLB 的 alphaMode 看不出來，所以直接看圖裡有沒有透明的像素 */
const needAlpha = async (tag, bytes) => /basecolor|emissive/.test(tag) && !(await sharp(bytes).stats()).isOpaque;
const baseName = (json, i, tag) => String(i).padStart(2, '0') + '_' + String(json.images[i].name || 'image').replace(/[^\w.-]+/g, '_') + '_' + tag;

const NOTE = { basecolor: 'jpg / png / webp 都可以', normal: '法線：用 png 或高品質，不要重壓縮', orm: '粗糙度／金屬度／AO：RGB 各自獨立，不要調色', emissive: 'jpg / png / webp 都可以' };
function suggest(w, h, world) {                              // 場景最長邊 2048；角色在畫面上小，1536 以上的減半；其餘不動
  const L = Math.max(w, h), k = world ? (L > 2048 ? 2048 / L : 1) : (L >= 1536 ? 0.5 : 1);
  return [Math.round(w * k), Math.round(h * k)];
}

async function unpack(glbs, force) {
  fs.mkdirSync(OUT, { recursive: true });
  const rows = []; let now = 0, then = 0;
  for (const g of glbs) {
    const dir = path.join(OUT, g.name), glb = readGlb(g.file), use = usages(glb.json), skip = fs.existsSync(dir) && !force;
    if (skip) console.log(g.name.padEnd(13), '已經解開過，沒有重解（要重來加 --force）');
    else fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < glb.json.images.length; i++) {
      const im = glb.json.images[i], bytes = viewBytes(glb, im.bufferView), md = await sharp(bytes).metadata();
      const f = baseName(glb.json, i, use[i].tag) + '.' + EXT[im.mimeType];
      if (!skip) fs.writeFileSync(path.join(dir, f), bytes);
      const s = suggest(md.width, md.height, g.world), a = vram(md.width, md.height), b = vram(s[0], s[1]);
      now += a; then += b;
      rows.push([g.name, f, use[i].tag, md.width + 'x' + md.height, Math.round(bytes.length / 1024), mb(a), s[0] + 'x' + s[1], mb(b),
        await needAlpha(use[i].tag, bytes) ? '要保留透明（不能用 jpg）' : '不需要', use[i].tag.split('-').map(t => NOTE[t] || '沒有材質使用').join('；')]);
    }
    if (!skip) console.log(g.name.padEnd(13), String(glb.json.images.length).padStart(2), '張 →', path.relative(ROOT, dir));
  }
  rows.sort((a, b) => b[5] - a[5]);
  const csv = [['GLB', '檔名', '用途', '目前尺寸', '檔案 KB', '顯示記憶體 MB', '建議尺寸', '改後 MB', '透明', '注意']].concat(rows).map(r => r.map(c => '"' + c + '"').join(',')).join('\r\n');
  fs.writeFileSync(path.join(OUT, '_清單.csv'), '\ufeff' + csv);
  console.log('共', rows.length, '張；顯示記憶體', mb(now), 'MB，照建議尺寸縮完約', mb(then), 'MB');
}

function sniff(b) {
  if (b.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/* 讀進壓好的圖並檢查；回傳 { 圖片編號: { bytes, mime } } */
async function collect(g, glb, use, warn, bad) {
  const dir = path.join(OUT, g.name), rep = {};
  if (!fs.existsSync(dir)) { bad.push('沒有資料夾 ' + path.relative(ROOT, dir) + '，請先 unpack'); return rep; }
  const files = fs.readdirSync(dir).filter(f => fs.statSync(path.join(dir, f)).isFile());
  const strange = files.filter(f => !/^\d+_/.test(f));
  if (strange.length) warn.push('檔名開頭沒有編號，略過：' + strange.join('、'));
  for (let i = 0; i < glb.json.images.length; i++) {
    const want = baseName(glb.json, i, use[i].tag), hit = files.filter(f => /^\d+_/.test(f) && parseInt(f, 10) === i);
    if (!hit.length) { warn.push(want + '：資料夾裡沒有，沿用原圖'); continue; }
    if (hit.length > 1) { bad.push('編號 ' + i + ' 有兩個以上的檔案，請只留一個：' + hit.join('、')); continue; }
    if (!hit[0].startsWith(want)) { bad.push(hit[0] + '：跟 GLB 裡的第 ' + i + ' 張（' + want + '）對不起來'); continue; }
    const bytes = fs.readFileSync(path.join(dir, hit[0])), old = viewBytes(glb, glb.json.images[i].bufferView);
    if (bytes.equals(old)) continue;
    const mime = bytes.length > 12 ? sniff(bytes) : null;
    if (!mime) { bad.push(hit[0] + '：只支援 png / jpg / webp'); continue; }
    let md, od;
    try { md = await sharp(bytes).metadata(); await sharp(bytes).stats(); od = await sharp(old).metadata(); }        // stats 會整張解碼，壞檔在這裡抓出來
    catch (e) { bad.push(hit[0] + '：圖檔打不開（' + e.message + '）'); continue; }
    if (md.space === 'cmyk') { bad.push(hit[0] + '：是 CMYK，請存成 RGB'); continue; }
    if (od.hasAlpha && !md.hasAlpha && await needAlpha(use[i].tag, old)) { bad.push(hit[0] + '：透明度不見了，這張要用 png 或 webp'); continue; }
    if (Math.abs(md.width / md.height / (od.width / od.height) - 1) > 0.02) warn.push(hit[0] + '：長寬比變了 ' + od.width + 'x' + od.height + ' → ' + md.width + 'x' + md.height);
    if (bytes.length > old.length) warn.push(hit[0] + '：檔案比原本大');
    rep[i] = { bytes, mime, saved: vram(od.width, od.height) - vram(md.width, md.height) };
  }
  return rep;
}

/* 依原本的先後順序重排 BIN，每段對齊 4 位元組；換掉的圖用新的內容 */
function build(glb, rep) {
  const json = JSON.parse(JSON.stringify(glb.json)), byView = {}, parts = [];
  for (const i in rep) byView[json.images[i].bufferView] = rep[i].bytes;
  let at = 0;
  json.bufferViews.map((v, i) => i).sort((a, b) => (json.bufferViews[a].byteOffset || 0) - (json.bufferViews[b].byteOffset || 0)).forEach(i => {
    const data = byView[i] || viewBytes(glb, i), pad = (4 - data.length % 4) % 4;
    json.bufferViews[i].byteOffset = at; json.bufferViews[i].byteLength = data.length;
    parts.push(data, Buffer.alloc(pad)); at += data.length + pad;
  });
  json.buffers[0].byteLength = at;
  for (const i in rep) {
    const im = json.images[i]; im.mimeType = rep[i].mime;
    if (rep[i].mime !== 'image/webp') continue;
    json.textures.forEach(t => { if (t.source === +i) { delete t.source; t.extensions = Object.assign({}, t.extensions, { [WEBP]: { source: +i } }); } });
    for (const k of ['extensionsUsed', 'extensionsRequired']) if (!(json[k] = json[k] || []).includes(WEBP)) json[k].push(WEBP);
  }
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(20), bh = Buffer.alloc(8);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + at, 8);
  head.writeUInt32LE(js.length, 12); head.write('JSON', 16, 'latin1');
  bh.writeUInt32LE(at, 0); bh.write('BIN\0', 4, 'latin1');
  return Buffer.concat([head, js, bh].concat(parts));
}

/* 包好的檔案重新讀一次：圖片以外的資料必須跟原本一模一樣 */
function verify(src, file, rep) {
  const out = readGlb(file), imgs = new Set(src.json.images.map(i => i.bufferView));
  const strip = j => { const c = JSON.parse(JSON.stringify(j)); for (const k of ['images', 'textures', 'buffers', 'bufferViews', 'extensionsUsed', 'extensionsRequired']) delete c[k]; return JSON.stringify(c); };
  if (strip(src.json) !== strip(out.json)) throw new Error('節點／材質／動畫的設定不一致');
  src.json.bufferViews.forEach((v, i) => { if (!imgs.has(i) && !viewBytes(src, i).equals(viewBytes(out, i))) throw new Error('第 ' + i + ' 段網格／動畫資料不一致'); });
  src.json.images.forEach((im, i) => { if (!viewBytes(out, im.bufferView).equals(rep[i] ? rep[i].bytes : viewBytes(src, im.bufferView))) throw new Error('第 ' + i + ' 張圖不一致'); });
}

async function pack(glbs, apply) {
  fs.mkdirSync(PACKED, { recursive: true });
  let failed = 0;
  for (const g of glbs) {
    const glb = readGlb(g.file), warn = [], bad = [], rep = await collect(g, glb, usages(glb.json), warn, bad), n = Object.keys(rep).length;
    if (!bad.length) {
      const file = path.join(PACKED, g.name + '.glb'), data = build(glb, rep);
      fs.writeFileSync(file, data);
      verify(glb, file, rep);
      const saved = Object.values(rep).reduce((s, r) => s + r.saved, 0);
      console.log(g.name.padEnd(13), '換了', String(n).padStart(2), '張', mb(glb.bytes) + ' → ' + mb(data.length) + ' MB（' + data.length + ' bytes），顯示記憶體省', mb(saved), 'MB');
      if (data.length > 20971520) warn.push('超過平台單檔上限 20 MiB');
      if (apply && n) { fs.copyFileSync(file, g.file); console.log('  已蓋掉', path.relative(ROOT, g.file)); }
    } else { failed++; console.log(g.name.padEnd(13), '沒有包：'); bad.forEach(t => console.log('  ✗', t)); }
    warn.forEach(t => console.log('  !', t));
  }
  if (failed) process.exitCode = 1;
}

(async function () {
  const argv = process.argv.slice(2), cmd = argv.shift(), names = argv.filter(a => !a.startsWith('--'));
  if (cmd === 'unpack') await unpack(findGlbs(names), argv.includes('--force'));
  else if (cmd === 'pack') await pack(findGlbs(names), argv.includes('--apply'));
  else throw new Error('用法：node tools/glb_textures.js unpack|pack [--apply|--force] [GLB 名稱 ...]');
})().catch(function (e) { console.error(e.message || e); process.exit(1); });
