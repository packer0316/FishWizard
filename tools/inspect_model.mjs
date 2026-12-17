// 下載 Poly Haven 模型（1k glTF）並列出節點、網格、材質與包圍盒：node inspect_model.mjs <id>
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { getBounds } from '@gltf-transform/functions';
const DIR = path.dirname(fileURLToPath(import.meta.url)), RAW = path.join(DIR, 'raw');
const curl = (url, file) => { if (fs.existsSync(file) && fs.statSync(file).size > 0) return file; execFileSync('curl', ['--ssl-no-revoke', '-L', '-s', '-f', '-m', '600', '-o', file, url]); return file; };
const id = process.argv[2];
const files = JSON.parse(fs.readFileSync(curl('https://api.polyhaven.com/files/' + id, path.join(RAW, 'api_' + id + '.json')), 'utf8'));
const g = files.gltf['1k'].gltf, dir = path.join(RAW, id);
fs.mkdirSync(dir, { recursive: true });
const main = curl(g.url, path.join(dir, id + '.gltf'));
for (const rel in g.include) { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); curl(g.include[rel].url, f); }
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(main);
const r = doc.getRoot();
console.log('materials:', r.listMaterials().map(m => m.getName()).join(', '));
for (const n of r.listNodes()) {
  const m = n.getMesh(); if (!m) continue;
  const b = getBounds(n), f = v => v.map(x => x.toFixed(2)).join(',');
  let tris = 0; m.listPrimitives().forEach(p => tris += (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3);
  console.log(n.getName().padEnd(34), 'tris', String(tris).padStart(6), 'min', f(b.min), 'max', f(b.max), 'size', f(b.max.map((x, i) => x - b.min[i])), 'mats', m.listPrimitives().map(p => p.getMaterial().getName()).join('/'));
}
