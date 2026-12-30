/* 守財奴的手：抽牌時手是特寫，原本專用的手部材質（V11 的 Carpal，1536 × 2048：指節皺紋、掌紋、血管、指甲）在省記憶體時被縮到只剩一百多格。
 * 這裡從 git 歷史拿回來，貼圖加寬一塊給手用，手臂順便放大：
 *   Miser_v13.glb（768 × 624）→ Miser_v14.glb（1280 × 688）。左邊照舊，右邊是手（左右手共用），下面一條是手臂（轉 90 度放）
 *   法線圖照同樣的排法，放進 assets/pack_props.js 的 tex_pc_miser_nor
 * 來源都從 git 歷史拿（專案裡只留做好的 V14）：V11 的手、V13 的身體與它的法線圖（做法在同一版的 tools/matcap/miser.js）
 * 執行：node tools/props/miser_hand.js */
'use strict';
const fs = require('fs'), path = require('path'), sharp = require('sharp'), { execFileSync } = require('child_process'), C = require('../cut_maps'), ROOT = path.join(__dirname, '../..');
const FROM = '4694f77:assets/models/miser/Miser_v13.glb', NOR = '4694f77:assets/pack_matcap.js', TO = 'assets/models/miser/Miser_v14.glb', FIRST = '2d482d1:assets/models/miser/Miser_v11.glb', PACK = path.join(ROOT, 'assets/pack_props.js'), show = f => execFileSync('git', ['show', f], { cwd: ROOT, maxBuffer: 1 << 28 });
const W = 1280, H = 688, HAND = [770, 0, 510, 688], ARM = [0, 627, 766, 61], NK = 0.75;      // 手、手臂的位置 [x, y, 寬, 高]；法線圖是顏色圖的 3/4
const s2l = x => x <= .04045 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4), l2s = x => x <= .0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - .055, u8 = x => Math.max(0, Math.min(255, Math.round(x * 255)));
const gunzip = b => b[0] === 0x1f ? require('zlib').gunzipSync(b) : b;

(async () => {
  const now = C.open(gunzip(show(FROM))), old = C.open(gunzip(show(FIRST))), J = now.J, bin = Buffer.from(now.bin), mat = n => old.J.materials.find(m => m.name === n);
  const base = await C.load(now.blob(now.source({ index: 0 })), 'color'), bw = base.w, bh = base.h, col = new Float32Array(W * H * 4), pack = JSON.parse((t => t.slice(t.indexOf('{"'), t.lastIndexOf('}') + 1))(fs.readFileSync(PACK, 'utf8')));
  const mc = JSON.parse((t => t.slice(t.indexOf('{"'), t.lastIndexOf('}') + 1))(show(NOR).toString('utf8'))), w2 = Math.round(W * NK), h2 = Math.round(H * NK), nor = new Float32Array(w2 * h2 * 4);
  const paste = (dst, dw, dh, d, w, h, X, Y, map) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (X + x >= dw || Y + y >= dh) continue; for (let c = 0; c < 4; c++) dst[((Y + y) * dw + X + x) * 4 + c] = map ? map(d, (y * w + x) * 4, c) : d[(y * w + x) * 4 + c]; } };
  const edge = (d, w, h, x1, y1) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!d[(y * w + x) * 4 + 3]) for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = d[(Math.min(y, y1 - 1) * w + Math.min(x, x1 - 1)) * 4 + c]; };
  const turn = (d, w, h, f) => { const o = new Float32Array(d.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) o[(x * h + y) * 4 + c] = f ? f(d, (y * w + x) * 4, c) : d[(y * w + x) * 4 + c]; return o; };      // 轉置：橫的變直的
  // 顏色
  paste(col, W, H, base.d, bw, bh, 0, 0);
  for (const [name, R, t] of [['Skin_Hands', HAND, false], ['Aged_Skin', ARM, true]]) {
    const m = mat(name), k = m.pbrMetallicRoughness.baseColorFactor, a = await C.load(old.blob(old.source(m.pbrMetallicRoughness.baseColorTexture)), 'color'), b = await C.load(old.blob(old.source(m.normalTexture)), 'normal'), g = m.normalTexture.scale || 1, [w, h] = t ? [R[3], R[2]] : [R[2], R[3]];
    // 皺紋裡面暗一點：法線圖的起伏換成高低，比旁邊低的地方壓暗（近看才有深度）
    let d = C.resize(a.d, a.w, a.h, w, h, 4); const nn = C.resize(b.d, b.w, b.h, w, h, 4), hgt = new Float32Array(w * h);
    for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) hgt[y * w + x] = hgt[(y - 1) * w + x] * .9 + nn[(y * w + x) * 4 + 1];
    for (let y = 0; y < h; y++) { let v = 0; const row = new Float32Array(w); for (let x = 0; x < w; x++) { v = v * .9 - nn[(y * w + x) * 4]; row[x] = v; } for (let x = 0; x < w; x++) hgt[y * w + x] = (hgt[y * w + x] + row[x]) * .5; }
    for (let i = 0; i < w * h; i++) { const c = Math.max(.55, Math.min(1.12, 1 + hgt[i] * .55)); for (let q = 0; q < 3; q++) d[i * 4 + q] *= k[q] * c; d[i * 4 + 3] = 1; }
    if (t) d = turn(d, w, h); paste(col, W, H, d, R[2], R[3], R[0], R[1]);
    const nw = Math.round(w * NK), nh = Math.round(h * NK); let q = C.resize(b.d, b.w, b.h, nw, nh, 4); for (let i = 0; i < nw * nh; i++) { q[i * 4] *= g; q[i * 4 + 1] *= g; q[i * 4 + 3] = 1; }
    if (t) q = turn(q, nw, nh, (s, i, c) => c === 0 ? -s[i + 1] : c === 1 ? -s[i] : s[i + c]);      // 轉置之後，兩個方向對調、正負相反
    paste(nor, w2, h2, q, t ? nh : nw, t ? nw : nh, Math.round(R[0] * NK), Math.round(R[1] * NK));
  }
  const flip = await sharp(Buffer.from(mc.tex_mc_miser_nor.split(',')[1], 'base64')).flip().png().toBuffer(), nb = await C.load(flip, 'normal'), nw = Math.round(bw * NK), nh = Math.round(bh * NK), nd = C.resize(nb.d, nb.w, nb.h, nw, nh, 4); for (let i = 0; i < nw * nh; i++) nd[i * 4 + 3] = 1;
  paste(nor, w2, h2, nd, nw, nh, 0, 0);
  for (const [d, w, h, k] of [[col, W, H, 1], [nor, w2, h2, NK]]) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 3]) continue; const X = x < HAND[0] * k - 1 ? Math.min(x, Math.round(bw * k) - 1) : x, Y = y < ARM[1] * k - 1 ? Math.min(y, Math.round(bh * k) - 1) : y, j = (Y * w + X) * 4; for (let c = 0; c < 4; c++) d[i + c] = d[j + c]; }
  const px = Buffer.alloc(W * H * 3), pn = Buffer.alloc(w2 * h2 * 3); for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = u8(l2s(Math.max(0, col[i * 4 + c])));
  for (let i = 0; i < w2 * h2; i++) { const v = [nor[i * 4], nor[i * 4 + 1], Math.max(.05, nor[i * 4 + 2])], l = Math.hypot(...v) || 1; for (let c = 0; c < 3; c++) pn[i * 3 + c] = u8(v[c] / l * .5 + .5); }
  const img = await sharp(px, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 88, smartSubsample: true }).toBuffer(), nimg = await sharp(pn, { raw: { width: w2, height: h2, channels: 3 } }).flip().webp({ quality: 90, smartSubsample: true }).toBuffer();
  if (process.env.PC_RAW) { fs.writeFileSync(path.join(process.env.PC_RAW, 'miser_col.webp'), img); fs.writeFileSync(path.join(process.env.PC_RAW, 'miser_nor.webp'), nimg); }
  // 貼圖座標：手、手臂回到原本 V11 的座標再放進新的位置，其他照比例縮
  const seen = new Set(), rng = (g, i, c) => { const d = g.floats(i); let a = 9, b = -9; for (let k = c; k < d.length; k += 2) { a = Math.min(a, d[k]); b = Math.max(b, d[k]); } return [a, b]; }, node = (g, n) => g.J.meshes[g.J.nodes.find(x => x.name === n).mesh].primitives[0].attributes.TEXCOORD_0;
  const fit = n => [0, 1].map(c => { const a = rng(now, node(now, n), c), b = rng(old, node(old, n), c), s = (b[1] - b[0]) / (a[1] - a[0]); return [s, b[0] - a[0] * s]; }), fh = fit('HandL'), fa = fit('ArmL');
  for (const nd of J.nodes) { if (nd.mesh === undefined) continue; for (const p of J.meshes[nd.mesh].primitives) {
    const i = p.attributes.TEXCOORD_0; if (i === undefined || seen.has(i)) continue; seen.add(i); const d = now.floats(i), v = J.bufferViews[J.accessors[i].bufferView], o = (v.byteOffset || 0) + (J.accessors[i].byteOffset || 0), kind = /^(Hand|Wrist)[LR]$/.test(nd.name) ? 1 : /^Arm[LR]$/.test(nd.name) ? 2 : 0;
    for (let k = 0; k < d.length; k += 2) { let x = d[k], y = d[k + 1]; if (!kind) { x *= bw / W; y *= bh / H; } else { const f = kind === 1 ? fh : fa, u = x * f[0][0] + f[0][1], q = y * f[1][0] + f[1][1], R = kind === 1 ? HAND : ARM; if (kind === 1) { x = (R[0] + u * R[2]) / W; y = (R[1] + q * R[3]) / H; } else { x = (R[0] + (.5 + q * (R[2] - 1))) / W; y = (R[1] + (.5 + u * (R[3] - 1))) / H; } } bin.writeFloatLE(x, o + k * 4); bin.writeFloatLE(y, o + k * 4 + 4); } } }
  const iv = J.images[0].bufferView, out = []; let at = 0; J.bufferViews.forEach((v, i) => { const b = i === iv ? img : bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); v.byteOffset = at; v.byteLength = b.length; out.push(b); at += b.length; const pad = (4 - at % 4) % 4; if (pad) { out.push(Buffer.alloc(pad)); at += pad; } }); J.buffers[0].byteLength = at;
  let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const hd = Buffer.alloc(20), bh2 = Buffer.alloc(8); hd.write('glTF', 0); hd.writeUInt32LE(2, 4); hd.writeUInt32LE(28 + js.length + at, 8); hd.writeUInt32LE(js.length, 12); hd.write('JSON', 16); bh2.writeUInt32LE(at, 0); bh2.write('BIN\0', 4);
  fs.writeFileSync(path.join(ROOT, TO), Buffer.concat([hd, js, bh2, ...out]));
  pack.tex_pc_miser_nor = 'data:image/webp;base64,' + nimg.toString('base64'); fs.writeFileSync(PACK, '/* 由 tools/props 產生，不要手改 */\nObject.assign(window.ASSETS=window.ASSETS||{},' + JSON.stringify(pack) + ');\n');
  console.log(TO, fs.statSync(path.join(ROOT, TO)).size, '顏色', (img.length / 1024).toFixed(0) + ' KB', '法線', `${w2}×${h2}`, (nimg.length / 1024).toFixed(0) + ' KB');
})().catch(e => { console.error(e); process.exit(1); });
