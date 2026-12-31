/* 在遊戲頁面裡跑（tools/matcap/index.js 送進去）：讀出雕塑怪的網格、把花紋畫進貼圖、拍 matcap */
window.__mc = (function () {
  const SG = window.SG, T = THREE, R = SG.gfx.renderer, mc = {};
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const un = (s, C) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new C(u.buffer); };
  const geoOf = key => key === 'hydraHead' ? SG.CREATURES.hydra.headModel.geometry : SG.CREATURES[key].model.geometry;

  /* 每一塊三角形屬於哪一組（決定貼圖解析度分配）。part(名字, 頂點) → 組別 */
  mc.mesh = function (key, rules) {
    const M = SG.CREATURES[key === 'hydraHead' ? 'hydra' : key].model, g = geoOf(key), A = g.attributes, I = g.index.array, n = I.length / 3, grp = new Uint8Array(n), pick = new Function('v', 'a', 'bone', 't', 'n', 'return ' + rules);
    const at = nm => A[nm] ? A[nm].array : null, S = at('skinIndex'), W = at('skinWeight'), a = { P: at('position'), K: at('aK'), S: at('aS'), D: at('aD'), U: at('aU'), M: at('aM') };
    const bone = v => { let b = 0; for (let q = 1; q < 4; q++) if (W[v * 4 + q] > W[v * 4 + b]) b = q; return M.bones[S[v * 4 + b]].name; };
    for (let t = 0; t < n; t++) grp[t] = pick(I[t * 3], a, bone, t, n);
    return { pos: b64(new Float32Array(A.position.array)), nor: b64(new Float32Array(A.normal.array)), idx: b64(new Uint32Array(I)), grp: b64(grp), aS: A.aS ? b64(new Float32Array(A.aS.array)) : null, print: SG.mcap.print(g) };
  };

  function regroup(g, map, uv, idx) {
    const out = new T.BufferGeometry();
    for (const nm in g.attributes) { const s = g.attributes[nm], k = s.itemSize, d = new Float32Array(map.length * k); for (let i = 0; i < map.length; i++) for (let q = 0; q < k; q++) d[i * k + q] = s.array[map[i] * k + q]; out.setAttribute(nm, new T.BufferAttribute(d, k)); }
    out.setAttribute('aBuv', new T.BufferAttribute(uv, 2)); out.setIndex(new T.BufferAttribute(idx, 1));
    return out;
  }
  const HEAD = `uniform int uPass; uniform float uRelief;\n`;
  const TAIL = `
{
  float occ = mix(1.0, gAO, 0.8);
  vec3 c = diffuseColor.rgb * occ;
  if (uPass == 0) { c *= clamp(1.0 + uRelief * dot(normal - geometryNormal, vec3(-0.30, 0.80, 0.52)), 0.45, 1.6); gl_FragColor = vec4(c, bakeCut > 0.5 ? 0.0 : diffuseColor.a); }
  else if (uPass == 1) {
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), N = geometryNormal; vec2 s0 = dFdx(vBuv), s1 = dFdy(vBuv);
    float sg = dot(cross(q0, q1), N) < 0.0 ? -1.0 : 1.0;
    vec3 a = cross(q1, N), b = cross(N, q0), Tn = sg * (a * s0.x + b * s1.x), Bn = sg * (a * s0.y + b * s1.y);
    float k = inversesqrt(max(max(dot(Tn, Tn), dot(Bn, Bn)), 1e-20)); Tn *= k; Bn *= k;
    // 解 normal = x·T + y·B + z·N（T、B 不一定垂直）
    float tt = dot(Tn, Tn), bb = dot(Bn, Bn), tb = dot(Tn, Bn), nt = dot(normal, Tn), nb = dot(normal, Bn), D = max(tt * bb - tb * tb, 1e-6);
    gl_FragColor = vec4(normalize(vec3((nt * bb - nb * tb) / D, (nb * tt - nt * tb) / D, max(dot(normal, N), 0.05))), 1.0);
  }
  else if (uPass == 2) gl_FragColor = vec4(roughnessFactor, metalnessFactor, SPEC, 1.0);
  else gl_FragColor = vec4(totalEmissiveRadiance, THIN_OUT);
  return;
}
`;
  /* 把一隻的花紋畫進 size × size 的貼圖。lay = 攤平的結果，pass = 0 顏色 1 凹凸 2 粗糙／金屬 3 自發光 → 浮點 RGBA */
  mc.lay = {};
  mc.setLay = (key, l) => { mc.lay[key] = { map: un(l.map, Uint32Array), uv: un(l.uv, Float32Array), idx: un(l.idx, Uint32Array), draw: un(l.draw, Uint32Array) }; };
  mc.bake = function (key, size, o) {
    const who = key === 'hydraHead' ? 'hydra' : key, def = SG.CREATURES[who], inst = mc.inst && mc.inst[who] || (mc.inst = mc.inst || {}, mc.inst[who] = def.spawn()), src = inst.mats[0], L = mc.lay[key], g = regroup(geoOf(key), L.map, L.uv, L.draw);
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: T.DoubleSide }), P = { uPass: { value: 0 }, uRelief: { value: o.relief || 0 } };
    m.defines = Object.assign({ MC_BAKE: '' }, src.defines); m.blending = T.NoBlending; m.depthTest = m.depthWrite = false;
    m.customProgramCacheKey = () => 'mcbake-' + who;
    m.onBeforeCompile = sh => {
      src.onBeforeCompile(sh, R); Object.assign(sh.uniforms, P);
      sh.vertexShader = ('attribute vec2 aBuv; varying vec2 vBuv;\n' + sh.vertexShader).replace('void main() {', 'void main() {\n#ifndef USE_SKINNING\nmat4 skinMatrix = mat4(1.0);\n#endif\n');
      const e = sh.vertexShader.lastIndexOf('}');
      sh.vertexShader = sh.vertexShader.slice(0, e) + 'vBuv = aBuv; gl_Position = vec4(aBuv * 2.0 - 1.0, 0.0, 1.0);\n}';
      const at = '#include <lights_physical_fragment>'; if (sh.fragmentShader.indexOf(at) < 0) throw Error('找不到光照');
      sh.fragmentShader = '#undef DOUBLE_SIDED\n#undef FLIP_SIDED\nvarying vec2 vBuv; float bakeCut = 0.0;\n' + HEAD + sh.fragmentShader.replace(/\bdiscard;/g, '{ bakeCut = 1.0; }').replace(at, TAIL.replace('mix(1.0, gAO, 0.8)', o.occ || 'mix(1.0, gAO, 0.8)').replace('SPEC', o.spec || '1.0').replace('THIN_OUT', o.thin || '0.0') + at);
    };
    const mesh = new T.Mesh(g, m), scene = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    mesh.frustumCulled = false; scene.add(mesh); (o.set || (() => {}))(src.userData.u, inst);
    const rt = new T.WebGLRenderTarget(size, size, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false }), keep = { t: R.getRenderTarget(), a: R.autoClear, c: R.getClearColor(new T.Color()), ca: R.getClearAlpha() };
    const gap = new T.WebGLRenderTarget(size, size, { type: T.FloatType, depthBuffer: false }), out = {};
    R.setClearColor(0, -1); R.autoClear = true;
    for (const p of o.passes) { P.uPass.value = p; R.setRenderTarget(rt); R.clear(); R.render(scene, cam); const px = new Float32Array(size * size * 4); R.readRenderTargetPixels(rt, 0, 0, size, size, px); out[p] = px; }
    // 哪些格子真的有面：另外畫一次純白
    const w = new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, vertexShader: 'attribute vec2 aBuv; void main(){ gl_Position = vec4(aBuv*2.-1.,0.,1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.); }' });
    mesh.material = w; R.setClearColor(0, 0); R.setRenderTarget(gap); R.clear(); R.render(scene, cam); const hit = new Float32Array(size * size * 4); R.readRenderTargetPixels(gap, 0, 0, size, size, hit); out.hit = hit;
    R.setRenderTarget(keep.t); R.autoClear = keep.a; R.setClearColor(keep.c, keep.ca); rt.dispose(); gap.dispose(); g.dispose(); w.dispose();
    return out;
  };
  /* 一隻的成品：先用兩倍大小畫，再縮小、補邊。回傳 { map: RGBA8, nmap: RGB8, vert: 每個頂點 [粗糙, 金屬, 反光倍率, 發光種類], glow } */
  const lin2s = x => x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055, u8 = x => Math.max(0, Math.min(255, Math.round(x * 255)));
  function shrink(src, hit, S, f, k, w) {                       // f × f 格平均成一格；w = 要不要算這一格
    const N = S / f, out = new Float32Array(N * N * k), n = new Float32Array(N * N);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; if (hit[i * 4] < 0.5 || w && !w(i)) continue; const o = (y / f | 0) * N + (x / f | 0); n[o]++; for (let c = 0; c < k; c++) out[o * k + c] += src[i * 4 + c]; }
    for (let o = 0; o < N * N; o++) if (n[o]) for (let c = 0; c < k; c++) out[o * k + c] /= n[o];
    return { d: out, n };
  }
  function grow(d, n, N, k) {                                   // 沒有面的格子抄附近的，縮圖層級才不會滲進雜色
    let ok = Array.from(n, x => x > 0 ? 1 : 0), left = ok.filter(x => !x).length;
    for (let r = 0; r < 12 && left; r++) {
      const nx = ok.slice();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (ok[i]) continue; let c = 0; const s = new Float32Array(k); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b, j = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N || !ok[j]) continue; c++; for (let q = 0; q < k; q++) s[q] += d[j * k + q]; } if (c) { for (let q = 0; q < k; q++) d[i * k + q] = s[q] / c; nx[i] = 1; left--; } }
      ok = nx;
    }
    const m = new Float32Array(k); let c = 0; for (let i = 0; i < N * N; i++) if (n[i]) { c++; for (let q = 0; q < k; q++) m[q] += d[i * k + q]; }
    for (let i = 0; i < N * N; i++) if (!ok[i]) for (let q = 0; q < k; q++) d[i * k + q] = m[q] / c;
  }
  /* 每個頂點的 [粗糙, 金屬, 反光倍率, 旗標]：在相鄰三角形裡、靠近這個頂點的地方取樣。
   * 古龍的後兩格是貼圖透明度的意思：(0, 1) 眼睛、(1, 1) 口腔（吸氣、噴火時變亮）、(1, 0) 翼膜（多透光）、(0, 0) 腹甲的縫（噴火時才亮） */
  function verts(L, B, hot, S, key) {
    const nv = L.map.length, V = new Float32Array(nv * 4), c = new Float32Array(nv), I = L.idx, out = new Uint8Array(nv * 4), kind = new Uint8Array(nv);
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) for (const w of [0.8, 0.5]) {
      const p = [I[t + k], I[t + (k + 1) % 3], I[t + (k + 2) % 3]], e = (1 - w) / 2, u = [0, 1].map(q => L.uv[p[0] * 2 + q] * w + L.uv[p[1] * 2 + q] * e + L.uv[p[2] * 2 + q] * e), i = Math.min(S - 1, u[1] * S | 0) * S + Math.min(S - 1, u[0] * S | 0);
      if (B.hit[i * 4] < 0.5) continue; c[p[0]]++; for (let q = 0; q < 3; q++) V[p[0] * 4 + q] += B[2][i * 4 + q];
      if (hot) { const e1 = B[3][i * 4], e2 = hot[i * 4]; kind[p[0]] |= e1 > 0.004 ? e2 > e1 * 1.5 + 0.01 ? 3 : 2 : 0; }
    }
    for (let v = 0; v < nv; v++) { for (let q = 0; q < 3; q++) out[v * 4 + q] = u8(c[v] ? V[v * 4 + q] / c[v] : [0.8, 0, 1][q]); if (hot) { out[v * 4 + 2] = kind[v] & 1 || c[v] && V[v * 4 + 2] / c[v] < 0.5 ? 255 : 0; out[v * 4 + 3] = kind[v] & 2 ? 255 : 0; } }
    return b64(out);
  }
  mc.finish = function (key, r) {
    const f = 2, S = r.size * f, set = r.set ? new Function('u', 'inst', r.set) : null, B = mc.bake(key, S, { passes: r.normal ? [0, 1, 2, 3] : [0, 2, 3], relief: r.normal ? 0 : r.relief, spec: r.spec, thin: r.thin, occ: r.occ, set }), N = r.size, L = mc.lay[key];
    const hot = r.set2 ? mc.bake(key, S, { passes: [3], spec: r.spec, thin: r.thin, set: new Function('u', 'inst', r.set2) })[3] : null; if (hot && set) set(mc.inst[key].mats[0].userData.u, mc.inst[key]);
    const cut = i => B[0][i * 4 + 3] <= 0.001, col = shrink(B[0], B.hit, S, f, 4, i => !cut(i)), out = {}, px = new Uint8Array(N * N * 4), cover = r.cutout ? shrink(B[0], B.hit, S, f, 4) : null;
    let K = 0, a = null;
    if (r.glow) {                                               // 自發光 → 透明度
      a = new Float32Array(N * N).fill(0); const E = shrink(B[3], B.hit, S, f, 4), H = hot && shrink(hot, B.hit, S, f, 4), x = new Float32Array(N * N), g = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { let e = Math.max(E.d[i * 4], E.d[i * 4 + 1], E.d[i * 4 + 2]); const seam = H && e < 0.004 ? Math.max(0, H.d[i * 4] - E.d[i * 4]) : 0; if (seam > 0.004) { x[i] = -1; g[i] = seam; continue; } if (e < 0.004) continue;
        x[i] = Math.min(1, Math.max(0.25, col.d[i * 4], col.d[i * 4 + 1], col.d[i * 4 + 2])); g[i] = e / x[i]; const w = Math.min(1, e / 0.03); for (let c = 0; c < 3; c++) col.d[i * 4 + c] += (E.d[i * 4 + c] / e * x[i] - col.d[i * 4 + c]) * w; K = Math.max(K, g[i]); }
      out.seamK = 0.55; for (let i = 0; i < N * N; i++) a[i] = E.d[i * 4 + 3] > 0.002 ? Math.pow(Math.min(1, E.d[i * 4 + 3]), 1 / 2.2) : x[i] < 0 ? Math.pow(Math.min(1, g[i] / 0.55), 1 / 2.2) : g[i] ? Math.pow(g[i] / K, 1 / 2.2) : 0;
    }
    if (cover) grow(cover.d, cover.n, N, 4);                       // 鏤空的透明度也要補邊，否則貼圖塊邊緣會被挖出一排小洞
    const keepA = new Float32Array(N * N); for (let i = 0; i < N * N; i++) keepA[i] = cover ? cover.d[i * 4 + 3] : a ? 1 - 0.6 * a[i] : r.alpha ? col.d[i * 4 + 3] : 1;
    if (r.roughA) { const q = shrink(B[2], B.hit, S, f, 4, i => !cut(i)); for (let i = 0; i < N * N; i++) col.d[i * 4 + 3] = q.d[i * 4]; }
    grow(col.d, col.n, N, 4); if (r.roughA) for (let i = 0; i < N * N; i++) keepA[i] = Math.max(0.04, col.d[i * 4 + 3]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, o = (N - 1 - y) * N + x; for (let c = 0; c < 3; c++) px[o * 4 + c] = u8(lin2s(Math.max(0, col.d[i * 4 + c]))); px[o * 4 + 3] = u8(r.alpha && !a ? Math.max(0.03, col.d[i * 4 + 3]) : keepA[i]); }       // 圖檔第一列在上面
    out.map = b64(px); out.glowK = K;
    if (r.normal) {
      const M = r.normal, n = shrink(B[1], B.hit, S, S / M, 3), q = new Uint8Array(M * M * 3); grow(n.d, n.n, M, 3); const ch = r.charge && mc.bake(key, S, { passes: [3], spec: r.spec, thin: r.thin, set: new Function('u', 'inst', r.charge) })[3], C = ch && shrink(ch, B.hit, S, S / M, 3), C0 = ch && shrink(B[3], B.hit, S, S / M, 3);
      for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = y * M + x, o = (M - 1 - y) * M + x, v = [n.d[i * 3], n.d[i * 3 + 1], n.d[i * 3 + 2]], l = Math.hypot(...v) || 1; q[o * 3] = u8(v[0] / l * 0.5 + 0.5); q[o * 3 + 1] = u8(v[1] / l * 0.5 + 0.5); q[o * 3 + 2] = C ? u8(Math.max(0, C.d[i * 3 + 2] - C0.d[i * 3 + 2])) : u8(Math.sqrt(Math.min(1, 2 * (1 - l) / l))); }       // 藍色：聚雷的電光；其他的 = 縮小時被平均掉的起伏，拿來把反光變霧
      out.nmap = b64(q);
    }
    out.vert = verts(L, B, hot, S, key); if (r.copies) out.near = verts(mc.lay.hydraHead, B, hot, S, key);
    return out;
  };
  mc.un = un; mc.b64 = b64; mc.shrink = shrink; mc.grow = grow; mc.TAIL = TAIL; mc.HEAD = HEAD;      // tools/props 也用
  return mc;
})();
1;
