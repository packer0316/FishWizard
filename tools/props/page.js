/* 在遊戲頁面裡跑（tools/props/index.js 送進去，排在 tools/matcap/page.js 後面）：讀出道具的網格、把花紋畫進貼圖 */
window.__pc = (function () {
  const SG = window.SG, T = THREE, R = SG.gfx.renderer, mc = window.__mc, un = mc.un, b64 = mc.b64, pc = { lay: {} }, L = k => SG.pcap.list[k];
  /* 一張貼圖裡所有零件串成一個網格；groups = 不同倍率各一組 */
  pc.mesh = function (parts) {
    const pos = [], nor = [], idx = [], rate = [], own = [], prints = {}; let base = 0;
    Object.keys(parts).forEach((key, pi) => {
      const g = L(key).geo, P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index ? g.index.array : null, A = g.attributes, names = L(key).o.names, f = typeof parts[key] === 'number' ? () => parts[key] : new Function('n', 'c', 'w', 'a', 'return ' + parts[key]);
      if (!I) { const n = P.length / 3, q = new Uint16Array(n); for (let i = 0; i < n; i++) q[i] = i; g.setIndex(new T.BufferAttribute(q, 1)); }
      const J = g.index.array; prints[key] = SG.mcap.print(g);
      for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(N[i]); }
      for (let t = 0; t < J.length; t += 3) {
        const v = [J[t], J[t + 1], J[t + 2]], p = v.map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), e = [0, 1, 2].map(q => p[1][q] - p[0][q]), h = [0, 1, 2].map(q => p[2][q] - p[0][q]), n = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]], l = Math.hypot(...n) || 1;
        const s = f(n.map(x => x / l), [0, 1, 2].map(q => (p[0][q] + p[1][q] + p[2][q]) / 3), names ? names[Math.round(A.skinIndex.array[v[0] * 4])] : '', (nm, q) => A[nm].array[v[0] * A[nm].itemSize + q]);
        idx.push(base + v[0], base + v[1], base + v[2]); rate.push(+s.toFixed(3)); own.push(pi);
      }
      base += P.length / 3;
    });
    const scale = [...new Set(rate)], grp = Uint8Array.from(rate, x => scale.indexOf(x)); if (scale.length > 255) throw Error('倍率太多種');
    return { pos: b64(Float32Array.from(pos)), nor: b64(Float32Array.from(nor)), idx: b64(Uint32Array.from(idx)), grp: b64(grp), scale, prints, start: Object.keys(parts).map((k, i, a) => a.slice(0, i).reduce((s, q) => s + L(q).geo.attributes.position.count, 0)) };
  };
  pc.set = (key, l) => { pc.lay[key] = { map: un(l.map, Uint32Array), uv: un(l.uv, Float32Array), idx: un(l.idx, Uint32Array) }; };
  function regroup(g, lay) {
    const out = new T.BufferGeometry();
    for (const nm in g.attributes) { const s = g.attributes[nm]; if (s.isInstancedBufferAttribute) continue; const k = s.itemSize, d = new Float32Array(lay.map.length * k); for (let i = 0; i < lay.map.length; i++) for (let q = 0; q < k; q++) d[i * k + q] = s.array[lay.map[i] * k + q] / (s.normalized ? s.array instanceof Uint8Array ? 255 : s.array instanceof Int8Array ? 127 : s.array instanceof Uint16Array ? 65535 : 1 : 1); out.setAttribute(nm, new T.BufferAttribute(d, k)); }
    out.setAttribute('aBuv', new T.BufferAttribute(lay.uv, 2)); out.setIndex(new T.BufferAttribute(lay.idx, 1)); return out;
  }
  /* 貼圖座標用算式算的：網格照原樣，只補上固定的欄位（例如 aDa：普通、金的各畫一次） */
  function plain(g, add) {
    const out = new T.BufferGeometry(), n = g.attributes.position.count; for (const k in g.attributes) if (!g.attributes[k].isInstancedBufferAttribute) out.setAttribute(k, g.attributes[k]);
    for (const k in add) { const d = new Float32Array(n * add[k].length); for (let i = 0; i < n; i++) d.set(add[k], i * add[k].length); out.setAttribute(k, new T.BufferAttribute(d, add[k].length)); } out.setIndex(g.index); return out;
  }
  const rtOf = (S, type) => new T.WebGLRenderTarget(S, S, { type: type || T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: type !== undefined });
  /* 零件互相擋住的光：從四面八方各拍一張深度，看每一格被擋掉多少 */
  function shade(key, re, S, geoUv) {
    const e = L(key), g = e.geo, names = e.o.names, keep = [], I = g.index.array, sk = g.attributes.skinIndex.array, ok = v => re.test(names[Math.round(sk[v * 4])]);
    for (let t = 0; t < I.length; t += 3) if (ok(I[t])) keep.push(I[t], I[t + 1], I[t + 2]);
    const o = new T.BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setIndex(keep); o.computeBoundingSphere(); const box = new T.Box3().setFromBufferAttribute(g.attributes.position), C = box.getCenter(new T.Vector3()), rad = box.getSize(new T.Vector3()).length() / 2 + .1;
    const D = 1024, deep = new T.WebGLRenderTarget(D, D, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), sum = new T.WebGLRenderTarget(S, S, { type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false });
    const dm = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(gl_FragCoord.z); }' });
    const um = new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneFactor, uniforms: { t: { value: deep.texture }, m: { value: new T.Matrix4() }, d: { value: new T.Vector3() }, k: { value: 1 }, far: { value: rad * 2 } },
      vertexShader: 'attribute vec2 aBuv; varying vec3 p, n; void main(){ p = position; n = normal; gl_Position = vec4(aBuv*2.-1.,0.,1.); }',
      fragmentShader: 'varying vec3 p, n; uniform sampler2D t; uniform mat4 m; uniform vec3 d; uniform float k, far; void main(){ vec3 N = normalize(n); float c = dot(N, d); if (c <= 0.02) discard; vec4 q = m * vec4(p + N * .035, 1.); vec2 u = q.xy * .5 + .5; float z = q.z * .5 + .5, v = 0.; for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1) - .5, float(i >> 1) - .5) * (1.6 / 1024.); v += step(z - .012 / far, texture2D(t, u + o).r) * .25; } gl_FragColor = vec4(v * c * k, c * k, 0., 0.); }' });
    const s1 = new T.Scene(), s2 = new T.Scene(), a = new T.Mesh(o, dm), b = new T.Mesh(geoUv, um), cam = new T.OrthographicCamera(-rad, rad, rad, -rad, 0, rad * 2); a.frustumCulled = b.frustumCulled = false; s1.add(a); s2.add(b);
    const cc = R.getClearColor(new T.Color()), ca = R.getClearAlpha(), ac = R.autoClear, rt = R.getRenderTarget(); R.autoClear = false; R.setRenderTarget(sum); R.setClearColor(0, 0); R.clear();
    const N = 160; for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), th = i * 2.399963, d = new T.Vector3(Math.cos(th) * r, y, Math.sin(th) * r); if (y < -.55) continue;
      cam.position.copy(C).addScaledVector(d, rad); cam.up.set(Math.abs(d.y) > .95 ? 1 : 0, Math.abs(d.y) > .95 ? 0 : 1, 0); cam.lookAt(C); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      R.setRenderTarget(deep); R.setClearColor(0xffffff, 1); R.clear(); R.render(s1, cam); um.uniforms.m.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); um.uniforms.d.value.copy(d); um.uniforms.k.value = y > 0 ? 1 : 1 + y * 1.2; R.setRenderTarget(sum); R.render(s2, cam); }
    const px = new Uint16Array(S * S * 4); R.readRenderTargetPixels(sum, 0, 0, S, S, px); R.setRenderTarget(rt); R.autoClear = ac; R.setClearColor(cc, ca);
    const h = x => { const s = x & 1023, e = x >> 10 & 31; return e ? Math.pow(2, e - 15) * (1 + s / 1024) : s / 16777216; }, out = new Float32Array(S * S); for (let i = 0; i < S * S; i++) { const w = h(px[i * 4 + 1]); out[i] = w > .5 ? h(px[i * 4]) / w : 1; }
    [deep, sum, dm, um, o].forEach(x => x.dispose()); return out;
  }
  /* 畫花紋。0 顏色、1 凹凸、2 粗糙金屬、3 裂縫 */
  pc.finish = function (page, r) {
    const f = 2, S = r.size * f, keys = Object.keys(r.part), rt = rtOf(S), gap = rtOf(S), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 10), P = { uPass: { value: 0 }, uRelief: { value: 0 } }, scene = new T.Scene();
    const TAIL = mc.TAIL.replace('mix(1.0, gAO, 0.8)', 'mix(1.0, ' + (r.occ || 'gAO') + ', 0.8)').replace('SPEC', '1.0').replace('vec4(totalEmissiveRadiance, THIN_OUT)', 'vec4(' + (r.mask || '0.0') + ')');
    const undo = keys.map(k => L(k).o.bake && L(k).o.bake());
    const at = '#include <lights_physical_fragment>', items = [].concat(...keys.map(key => (L(key).o.uv ? L(key).o.vary || [{}] : [null]).map(add => {
      const e = L(key), src = e.mesh.material, uv = e.o.uv || 'aBuv', g = add ? plain(e.geo, add) : regroup(e.geo, pc.lay[key]), m = new T.MeshStandardMaterial({ vertexColors: src.vertexColors, roughness: src.roughness, metalness: src.metalness, side: T.DoubleSide });
      m.defines = Object.assign({}, src.defines, { PC_BAKING: '' }); m.blending = T.NoBlending; m.depthTest = m.depthWrite = false; m.customProgramCacheKey = () => 'pcbake-' + key;
      m.onBeforeCompile = sh => {
        src.onBeforeCompile(sh, R); Object.assign(sh.uniforms, P); let v = sh.vertexShader;
        v = ((e.mesh.isInstancedMesh ? '#define instanceMatrix mat4(1.0)\n' : '') + 'attribute vec2 aBuv; varying vec2 vBuv;\n' + (/skinIndex/.test(v) ? 'attribute vec4 skinIndex, skinWeight;\n' : '') + v).replace('void main() {', 'void main() {\nmat4 skinMatrix = mat4(1.0);\n'); const z = v.lastIndexOf('}'); sh.vertexShader = v.slice(0, z) + 'vBuv = ' + uv + '; gl_Position = vec4(vBuv * 2.0 - 1.0, 0.0, 1.0);\n}';
        if (sh.fragmentShader.indexOf(at) < 0) throw Error('找不到光照'); sh.fragmentShader = '#undef DOUBLE_SIDED\n#undef FLIP_SIDED\nvarying vec2 vBuv; float bakeCut = 0.0;\n' + mc.HEAD + (e.o.fine ? sh.fragmentShader.replace('triS(uDetA, vRest * uDetS.x, w)', 'vec3(0.5, 0.502, 0.5)') : sh.fragmentShader).replace(/\bdiscard;/g, '{ bakeCut = 1.0; }').replace(at, TAIL + at);
      };
      const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh); return { key, mesh, m, g, w: new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, vertexShader: (e.o.uvHead || 'attribute vec2 aBuv;') + ' void main(){ gl_Position = vec4(' + uv + '*2.-1.,0.,1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.); }' }) };
    })));
    const keep = { t: R.getRenderTarget(), a: R.autoClear, c: R.getClearColor(new T.Color()), ca: R.getClearAlpha() }, B = {}, read = t => { const px = new Float32Array(S * S * 4); R.readRenderTargetPixels(t, 0, 0, S, S, px); return px; };
    R.setClearColor(0, -1); R.autoClear = true;
    for (const p of [0, 1, 2, 3]) { P.uPass.value = p; R.setRenderTarget(rt); R.clear(); R.render(scene, cam); B[p] = read(rt); }
    items.forEach(i => { i.mesh.material = i.w; }); R.setClearColor(0, 0); R.setRenderTarget(gap); R.clear(); R.render(scene, cam); B.hit = read(gap); R.setRenderTarget(keep.t); R.autoClear = keep.a; R.setClearColor(keep.c, keep.ca);
    if (r.ao) items.forEach(i => { const names = L(i.key).o.names, re = new RegExp(r.ao), a = shade(i.key, re, S, i.g), sk = i.g.attributes.skinIndex.array, mv = new Float32Array(sk.length / 4); for (let v = 0; v < mv.length; v++) mv[v] = re.test(names[Math.round(sk[v * 4])]) ? 1 : 0;
      i.g.setAttribute('aStay', new T.BufferAttribute(mv, 1)); const m = new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, vertexShader: 'attribute vec2 aBuv; attribute float aStay; varying float s; void main(){ s = aStay; gl_Position = vec4(aBuv*2.-1.,0.,1.); }', fragmentShader: 'varying float s; void main(){ gl_FragColor = vec4(s); }' });
      i.mesh.material = m; R.setRenderTarget(gap); R.setClearColor(0, 0); R.clear(); R.render(scene, cam); const st = read(gap); R.setRenderTarget(keep.t); R.setClearColor(keep.c, keep.ca);
      for (let q = 0; q < S * S; q++) if (st[q * 4] > .5) { const v = a[q], k = Math.pow(Math.min(1, .16 + 1.02 * v), 1.05); for (let c = 0; c < 3; c++) B[0][q * 4 + c] *= k; B[2][q * 4] = B[2][q * 4] + (1 - B[2][q * 4]) * (1 - v) * .5; } });
    items.forEach(i => { i.g.dispose(); i.m.dispose(); i.w.dispose(); }); rt.dispose(); gap.dispose(); undo.forEach(u => u && u());
    const N = r.size, col = mc.shrink(B[0], B.hit, S, f, 4), msk = mc.shrink(B[3], B.hit, S, f, 4), px = new Uint8Array(N * N * 4), u8 = x => Math.max(0, Math.min(255, Math.round(x * 255))), l2s = x => x <= .0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - .055;
    for (let i = 0; i < N * N; i++) col.d[i * 4 + 3] = msk.d[i * 4]; mc.grow(col.d, col.n, N, 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, o = (N - 1 - y) * N + x; for (let c = 0; c < 3; c++) px[o * 4 + c] = u8(l2s(Math.max(0, col.d[i * 4 + c]))); px[o * 4 + 3] = u8(col.d[i * 4 + 3]); }
    const M = r.normal, nn = mc.shrink(B[1], B.hit, S, S / M, 3), rm = mc.shrink(B[2], B.hit, S, S / M, 2), q = new Uint8Array(M * M * 4); mc.grow(nn.d, nn.n, M, 3); mc.grow(rm.d, rm.n, M, 2);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = y * M + x, o = (M - 1 - y) * M + x, v = [nn.d[i * 3], nn.d[i * 3 + 1], nn.d[i * 3 + 2]], l = Math.hypot(...v) || 1, rough = Math.sqrt(Math.sqrt(Math.min(1, Math.pow(rm.d[i * 2], 4) + 1.6 * Math.max(0, 1 - l) / l)));      // 縮小時被平均掉的起伏，換成粗糙
      q[o * 4] = u8(v[0] / l * .5 + .5); q[o * 4 + 1] = u8(v[1] / l * .5 + .5); q[o * 4 + 2] = u8(rough); q[o * 4 + 3] = u8(.2 + .8 * rm.d[i * 2 + 1]); }
    let used = 0; for (let i = 0; i < N * N; i++) if (col.n[i]) used++; return { map: b64(px), nor: b64(q), used: used / N / N, err: SG.errors || [] };
  };
  return pc;
})();
1;
