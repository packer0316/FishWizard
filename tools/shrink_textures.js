/* 怪物貼圖、墓園天空的圖縮小，省手機的顯示卡記憶體。
 *
 *   node tools/shrink_textures.js          從 tools/original_assets 讀原圖，縮好寫進 assets
 *
 * 一律讀原始檔，重跑幾次都不會越縮越糊。改過怪物外形或花紋（tools/matcap、tools/cut_maps.js 會把原尺寸的圖寫進 assets）之後：
 * 先把新的 assets/pack_matcap.js 或怪物 GLB 複製到 tools/original_assets 的同一個位置，再跑這支，最後把印出來的檔案大小填回 js/preload.js。
 * 寶箱、胖小丑不縮（要高質感，直接做成要用的大小），兩邊放同一份。
 * 守財奴不在這裡：牠的圖（含手部材質與法線圖）由 tools/props/miser_hand.js 直接做成要用的大小。
 * 月夜狼人不在這裡：縮過的圖被嫌糊，由 tools/fine_werewolf.js 從最早的 2048 原圖重烘。
 * 樹精不在這裡：整隻重雕過，貼圖由 tools/dryad 直接烤成要用的大小。
 * 場景的圖不在這裡，大小由 tools/lit_worlds/worlds.js 的 pages 決定。 */
'use strict';
const fs = require('fs'), path = require('path'), sharp = require('sharp');
const FROM = path.join(__dirname, 'original_assets'), TO = path.join(__dirname, '..', 'assets'), K = 0.75;      // 怪物貼圖長寬縮成 75%；256 以下的（書、妖精）不動
const COLOR = { quality: 85, alphaQuality: 80, smartSubsample: true, effort: 6 }, NORMAL = { quality: 88, smartSubsample: true, effort: 6 }, EXACT = { lossless: true, effort: 6 };
const MODELS = ['brownie/Brownie_v5', 'cockatrice/Cockatrice_v4', 'gargoyle/Gargoyle_v4', 'pumpkin/Pumpkin_v4', 'snowling/Snowling_v4', 'treant/Treant_v5', 'wraith/Wraith_v5'];
/* 墓園：Night 縮小，Distant（三層山稜線，存在三個通道）寬度減半，其餘只換格式。存資料的圖用無損 */
const SKY = { Night: [1280, 640, { quality: 88, smartSubsample: true, effort: 6 }], Distant: [2048, 256, EXACT], Cloud: [0, 0, EXACT], Tuft: [0, 0, { lossless: true, exact: true, effort: 6 }], Moon: [0, 0, { quality: 90, effort: 6 }] };
const even = x => Math.max(4, Math.round(x * K / 4) * 4), log = [];

/* 顏色與透明度分開縮：怪物的透明度存的是發光、金屬，不是透不透明。同一串 sharp 裡連續兩次 extractChannel，後一次會蓋掉前一次，所以分兩步 */
async function fit(name, buf, w, h, opt) {
  const m = await sharp(buf).metadata(); w = w || m.width; h = h || m.height;
  let px = await sharp(buf).removeAlpha().resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer(), ch = 3;
  if (m.hasAlpha) {
    const full = await sharp(buf).extractChannel(3).raw().toBuffer(), a = await sharp(full, { raw: { width: m.width, height: m.height, channels: 1 } }).resize(w, h, { fit: 'fill', kernel: 'mitchell' }).extractChannel(0).raw().toBuffer(), out = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { out[i * 4] = px[i * 3]; out[i * 4 + 1] = px[i * 3 + 1]; out[i * 4 + 2] = px[i * 3 + 2]; out[i * 4 + 3] = a[i]; }
    px = out; ch = 4;
  }
  const r = await sharp(px, { raw: { width: w, height: h, channels: ch } }).webp(opt).toBuffer();
  log.push(`${name} ${m.width}×${m.height} ${(buf.length / 1024).toFixed(0)} KB → ${w}×${h} ${(r.length / 1024).toFixed(0)} KB`);
  return r;
}
/* GLB 只換掉唯一的那張圖，其他位元組照搬 */
async function model(f) {
  const g = fs.readFileSync(path.join(FROM, 'models', f + '.glb')), n = g.readUInt32LE(12), J = JSON.parse(g.slice(20, 20 + n)), B = g.slice(28 + n), v = J.bufferViews[J.images[0].bufferView], at = v.byteOffset || 0;
  if (J.images.length !== 1 || J.bufferViews.some(o => (o.byteOffset || 0) > at)) throw new Error(f + '：圖不是只有一張，或不在檔案最後');
  const src = B.slice(at, at + v.byteLength), m = await sharp(src).metadata(), r = await fit(f, src, even(m.width), even(m.height), COLOR), bin = Buffer.concat([B.slice(0, at), r, Buffer.alloc((4 - r.length % 4) % 4)]);
  v.byteLength = r.length; J.buffers[0].byteLength = bin.length;
  let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
  const h = Buffer.alloc(20), b = Buffer.alloc(8);
  h.write('glTF', 0, 'latin1'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + bin.length, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16, 'latin1'); b.writeUInt32LE(bin.length, 0); b.write('BIN\0', 4, 'latin1');
  fs.writeFileSync(path.join(TO, 'models', f + '.glb'), Buffer.concat([h, js, b, bin]));
}
async function pack(file, re, each) {
  let s = fs.readFileSync(path.join(FROM, file), 'utf8').replace(/"tex_mc_miser_nor":"[^"]*",?/, '').replace(',}', '}');
  for (const m of [...s.matchAll(re)]) { const r = await each(m[1], Buffer.from(m[2], 'base64')); if (r) s = s.replace(m[0], () => m[0].replace(/data:image\/\w+;base64,[^"]+/, () => 'data:image/webp;base64,' + r.toString('base64'))); }
  fs.writeFileSync(path.join(TO, file), s);
}
(async () => {
  await Promise.all([
    pack('pack_matcap.js', /"(tex_mc_\w+)":"data:image\/webp;base64,([^"]+)"/g, async (k, b) => { const m = await sharp(b).metadata(); return m.width > 256 && !/_(chest|clown)_/.test(k) && fit(k, b, even(m.width), even(m.height), /_nor$/.test(k) ? NORMAL : COLOR); }),
    pack('pack_veilmoor.js', /A\["det_veilmoor_(\w+)"\]="data:image\/\w+;base64,([^"]+)"/g, (k, b) => SKY[k] && fit('墓園 ' + k, b, ...SKY[k])),
    ...MODELS.map(model)]);
  console.log(log.join('\n') + '\n\n檔案大小（填回 js/preload.js）：');
  ['pack_matcap.js', 'pack_veilmoor.js', ...MODELS.map(f => 'models/' + f + '.glb')].forEach(f => console.log('  assets/' + f, fs.statSync(path.join(TO, f)).size));
})().catch(e => { console.error(e); process.exitCode = 1; });
