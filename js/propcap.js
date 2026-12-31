/* 大獎道具的光影（斷頭台、撲克牌、拉霸機、星輝命輪、鷹嘴獸的手與卷軸、魔藤、金幣、血）。網址加 ?props=0 回到原本的畫法（對照用）。
 * 原本每個像素現算燈光與花紋，改成查圖。畫面由三樣東西疊起來：
 *   花紋      木紋、石縫、鏽、刮痕、凹凸、自己擋住自己的陰影：先畫好存成貼圖（node tools/props → assets/pack_props.js）
 *             每個道具兩張：顏色（透明度 = 裂縫，會透光的地方）、法線（藍 = 粗糙、透明度 = 金屬）
 *   第一層光  「光影」：js/matcap.js 對著球拍下來的場景光球圖，跟怪物、主角同一張，換場景會自動跟著變
 *   第二層光  「材質」：一張材質光球（下面的 ball），四個色版各是一種光：
 *             紅 = 亮點、綠 = 上半邊柔和的天光、藍 = 左右下緣的暖橘邊光、透明度 = 金屬的橫向反光帶
 *             一次查圖就拿到四種；顏色跟著場景的燈
 *   金屬     （斷頭台的鋼刀、轉盤的銅件）另外一張金屬光球（metalBall）：上面亮、地平線以下暗、窗戶形的亮點、下緣暖邊，
 *             乘在第一層的反射上，明暗才分得開；越粗糙查越模糊的那一層。凹凸全靠法線圖
 * 會動的東西（符文、滾輪、賠率表、裂縫透光、燒毀溶解、受擊閃光）都留在原本的著色器裡，這裡只換掉「花紋」和「算光」兩段。
 *
 * 用法（在各道具的程式裡，網格建好之後）：SG.pcap.use('scaffold', mesh, { … })
 *   名字是 '貼圖/零件'：同一張貼圖可以放好幾個零件（wheel/frame、wheel/wedge…）；o.flat = 不用花紋貼圖，只換光；
 *   o.uv = 貼圖座標直接用算式算（本來就有參數座標的東西：飛鏢、皮袋），不用攤平，也不用另外存網格資料
 *   o.fine = 近看的細紋（石頭的顆粒）不烘，另外疊一張細節貼圖，特寫才不會糊（o.deep = 凹凸加深幾倍）
 * 著色器裡的兩個記號：#ifndef PC_BAKED = 已經畫進貼圖、不用再算；#ifndef PC_BAKING = 會動的，烘的時候跳過 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, P = SG.pcap = { on: SG.qs.get('props') !== '0' && SG.qs.get('matcap') !== '0', list: {} };
  const put = (s, a, b) => { if (s.indexOf(a) < 0) throw Error('propcap：著色器少了 ' + a); return s.replace(a, () => b); };

  /* ==================== 第二層：材質光球 ==================== */
  const KEY = new T.Vector3().fromArray(SG.CFG.charLight.dir).normalize().add(new T.Vector3(0, 0, 1)).normalize();      // 亮點的位置：角色主光與視線的正中間
  function ball() {
    const S = 128, d = new Uint8Array(S * S * 4), sm = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let u = ((x + .5) / S * 2 - 1) / .97, v = ((y + .5) / S * 2 - 1) / .97; const r0 = Math.hypot(u, v), k = Math.min(1, 1 / Math.max(r0, 1e-6)); u *= k; v *= k;
      const r = Math.min(1, r0), e = u * .82 + v * .57, f = -u * .57 + v * .82, eu = (u - KEY.x) * .82 + (v - KEY.y) * .57, ev = -(u - KEY.x) * .57 + (v - KEY.y) * .82;      // 亮點稍微拉長、斜放：像一扇窗，不是正圓
      const q = eu * eu / 1.5 + ev * ev * 1.25, hot = Math.exp(-q / .0042) + .42 * Math.exp(-q / .024) + .10 * Math.exp(-q / .11) + .16 * Math.exp(-((u - .42) * (u - .42) + (v + .30) * (v + .30)) / .010);
      const sky = Math.pow(Math.max(0, .5 + .5 * v), 1.6) * (.55 + .45 * Math.exp(-q / .5)), warm = Math.pow(r, 5) * sm(.35, -.55, v) * sm(.05, .75, Math.abs(u) + .12) * (.72 + .28 * sm(-.2, .6, u));
      const band = Math.exp(-Math.pow((v - .10 - .10 * u) / .13, 2)) * (.55 + .45 * Math.exp(-Math.pow((u + .3) / .5, 2))) + .75 * Math.pow(r, 6) * sm(-.1, .7, v) + .25 * Math.exp(-Math.pow((f + .52) / .10, 2)) * sm(-.9, .3, e);
      const o = (y * S + x) * 4; [hot, sky, warm, band].forEach((n, i) => { d[o + i] = Math.round(255 * Math.max(0, Math.min(1, n))); });
    }
    const t = new T.DataTexture(d, S, S, T.RGBAFormat); t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  /* 金屬光球：紅 = 亮點、綠 = 周圍環境的明暗（0.5 = 不變）、藍 = 下緣的暖邊 */
  function metalBall() {
    const S = 128, d = new Uint8Array(S * S * 4), sm = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let u = ((x + .5) / S * 2 - 1) / .97, v = ((y + .5) / S * 2 - 1) / .97; const r0 = Math.hypot(u, v), k = Math.min(1, 1 / Math.max(r0, 1e-6)); u *= k; v *= k;
      const r = Math.min(1, r0), hz = v + .10 * u + .05 * Math.sin(u * 5.0 + 1.0);                                   // 地平線有點斜、有點彎，不要像尺畫的
      const e = (u - KEY.x) * .88 + (v - KEY.y) * .47, f = -(u - KEY.x) * .47 + (v - KEY.y) * .88;
      const hot = Math.exp(-(e * e / 1.9 + f * f * 1.4) / .006) + .40 * Math.exp(-(e * e / 2.6 + f * f) / .034) + .30 * Math.exp(-Math.pow((r - .90) / .05, 2)) * sm(.15, .85, v) * sm(.9, -.2, u) + .10 * Math.exp(-Math.pow((v + .30 + .25 * u) / .07, 2)) * sm(.95, .2, Math.abs(u)) + .22 * Math.exp(-((u - .55) * (u - .55) / .012 + (v + .18) * (v + .18) / .05));
      const sky = .32 + .42 * sm(-.02, .40, hz) - .30 * sm(.62, 1.0, v) * (1 - .6 * Math.exp(-Math.pow((u + .3) / .3, 2))), low = .25 + .13 * sm(-.30, -.85, v) + .14 * Math.pow(r, 6);
      const env = low + (sky - low) * sm(-.42, .16, hz), warm = Math.pow(r, 4) * sm(.15, -.6, v) * (.45 + .55 * sm(-.3, .7, u)) + .20 * Math.exp(-Math.pow((hz + .16) / .07, 2));
      const o = (y * S + x) * 4; [hot, env, warm, 1].forEach((n, i) => { d[o + i] = Math.round(255 * Math.max(0, Math.min(1, n))); });
    }
    const t = new T.DataTexture(d, S, S, T.RGBAFormat); t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  const U = { uShine: { value: null }, uMetal: { value: null }, uShK: { value: new T.Vector3() }, uShS: { value: new T.Vector3() }, uShW: { value: new T.Vector3() }, uTip: { value: new T.Vector3() } };
  /* 顏色跟著場景：主光 = 月光（或夕陽），天光 = 半球光的上半，暖邊 = 火光色配上半球光的下半 */
  P.update = function () {
    const e = SG.env, c = SG.cmat.charLight(); if (!e || !e.moon) return;
    const m = e.moon, k = m.visible ? m.intensity : 0, a = c.uCharKey.value, f = c.uCharFill.value, h = e.hemi, s = h.color, g = h.groundColor, hi = h.intensity;
    U.uShK.value.set(m.color.r * k * .30 + a.x * a.w * .22 + f.x * f.w * .3, m.color.g * k * .30 + a.y * a.w * .22 + f.y * f.w * .3, m.color.b * k * .30 + a.z * a.w * .22 + f.z * f.w * .3);
    U.uShS.value.set(s.r * hi + .02, s.g * hi + .022, s.b * hi + .03).multiplyScalar(.5);
    const w = .06 + .5 * (g.r + g.g + g.b) / 3 * hi + .08 * (U.uShK.value.x + U.uShK.value.y); U.uShW.value.set(1.0 * w, .47 * w, .16 * w);
    // 杖尖與對撞的光照到手有多亮（哪裡會亮已經烘在手的貼圖裡）；離手太近，亮度要封頂
    const t = U.uTip.value.set(0, 0, 0); [e.spellLight, e.hitLight].forEach(l => { if (!l.visible || !l.intensity) return; const d = Math.max(.55, l.position.distanceTo(SG.cam.position) - .5); let q = l.intensity / (d * d); q /= (1 + q * .55) * Math.PI; t.x += l.color.r * q; t.y += l.color.g * q; t.z += l.color.b * q; });
  };
  const SHINE = `
uniform sampler2D uMetal, uShine;          // uShine： 紅 亮點、綠 天光、藍 暖邊、透明度 金屬反光帶
uniform vec3 uShK, uShS, uShW;
uniform vec4 uPcK;                         // 第幾列光球、亮度、環境反射的倍率、材質光球的強度
vec3 shine(vec3 base, float rough, float metal, vec3 N, vec3 V) {
  vec3 x = normalize(vec3(V.z, 0.0, -V.x)), y = cross(V, x);
  vec4 s = texture2D(uShine, vec2(dot(x, N), dot(y, N)) * 0.485 + 0.5);
  float g = clamp(1.0 - rough, 0.0, 1.0), g2 = g * g;
  vec3 d = uShK * (s.r * (0.05 + 1.6 * g2)) + uShS * (s.g * (0.03 + 0.22 * g2)) + uShW * (s.b * (0.30 + 0.9 * g));
  return d * (uPcK.w * (1.0 - metal));
}
/* 整個道具的光。金屬：第一層的反射 × 金屬光球的明暗，再加亮點、暖邊；表演燈照到只有反光，不會整面變亮 */
vec3 propLight(vec3 base, float rough, float metal, vec3 N, vec3 V) {
  vec3 c = mcap(base, rough, 0.0, uPcK.z * PC_DULL, uPcK.x, N, V) + shine(base, rough, metal, N, V) * PC_DULL;
  if (metal > 0.02) {
    vec3 x = normalize(vec3(V.z, 0.0, -V.x)), y = cross(V, x); vec2 q = vec2(dot(x, N), dot(y, N));
    vec3 s = texture2D(uMetal, q * 0.485 + 0.5, rough * 5.0 - 0.3).rgb, e = texture2D(uMcap, (q * 0.48 + vec2(rough < 0.4 ? 3.5 : 2.5, 0.5 + uPcK.x)) * 0.25).rgb;
    float g = clamp(1.0 - rough, 0.0, 1.0), h = mix(1.0, 2.0 * s.g, uPcK.w);
    vec3 m = e * (uPcK.y * uPcK.z * h * h) + (uShK * (s.r * (0.2 + 4.2 * g * g)) + uShW * (s.b * (0.8 + 2.0 * g))) * uPcK.w + vLamp * (0.10 + 0.9 * s.r * g + 0.25 * s.g * s.g);
    c = mix(c, base * m, metal);
  }
  return c;
}
`;

  /* ==================== 換掉算光的那一段 ==================== */
  const CUT = ['bsdfs', 'cube_uv_reflection_fragment', 'envmap_common_pars_fragment', 'envmap_physical_pars_fragment', 'lights_pars_begin', 'lights_physical_pars_fragment', 'transmission_pars_fragment', 'shadowmap_pars_fragment', 'iridescence_fragment', 'clearcoat_pars_fragment', 'iridescence_pars_fragment'];
  const OFF = '#undef USE_SHADOWMAP\n#undef USE_ENVMAP\n#undef USE_TRANSMISSION\n#undef USE_IRIDESCENCE\n#undef USE_CLEARCOAT\n#undef USE_SHEEN\n';
  const SHOW = SG.qs.get('shine') === null ? 1 : +SG.qs.get('shine');      // 對照用：?shine=0 = 只有第一層光
  /* 近看的細紋：照最正對的那一面查一次細節貼圖（原本三面各查一次）。大花紋已經在貼圖裡 */
  const FINE = `vec3 pcA = abs(vRestN), pcX = dFdx(vRest) * uDetS.x, pcY = dFdy(vRest) * uDetS.x, pcP = vRest * uDetS.x; vec3 dA = vec3(0.5, 0.502, 0.5), dB = dA;
  float pcM = max(pcA.x, max(pcA.y, pcA.z)), pcK = clamp((2.0 * pcM + min(pcA.x, min(pcA.y, pcA.z)) - pcA.x - pcA.y - pcA.z) * 5.0, 0.0, 1.0);      // 兩面一樣正的地方（稜線）淡掉，換面才不會有黑點
  if (vD.x > 0.01) dA = mix(dA, pcA.x > max(pcA.y, pcA.z) ? texture2DGradEXT(uDetA, pcP.yz, pcX.yz, pcY.yz).rgb : pcA.y > pcA.z ? texture2DGradEXT(uDetA, pcP.zx, pcX.zx, pcY.zx).rgb : texture2DGradEXT(uDetA, pcP.xy, pcX.xy, pcY.xy).rgb, pcK);
  `;
  const TRI = ['vec3 w = triW(normalize(vRestN));', 'diffuseColor.rgb *= gTone;'], ROUGH = 'float roughnessFactor = mix(clamp(vM.x + gRough, 0.04, 1.0), 0.88, uStone);', METAL = 'float metalnessFactor = vM.y * (1.0 - uStone);',
    EMIS = 'totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);';
  const NMAP = `
{
  vec3 mapN = vec3(pcN.xy * 2.0 - 1.0, 0.0); mapN.z = sqrt(max(0.04, 1.0 - dot(mapN.xy, mapN.xy)));
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vPcUv), s1 = dFdy(vPcUv);
  vec3 a = cross(q1, normal), b = cross(normal, q0), Tn = a * s0.x + b * s1.x, Bn = a * s0.y + b * s1.y;
  float d = max(dot(Tn, Tn), dot(Bn, Bn)), k = d == 0.0 ? 0.0 : inversesqrt(d);
  normal = normalize(Tn * (mapN.x * k) + Bn * (mapN.y * k) + normal * mapN.z);
}
`;
  /* 第一人稱的手加邊緣光：顏色、方向跟怪物同一組（js/matcap.js 的 MOOD）。手貼在畫面角落，邊緣要照實際看過去的方向算，不能只看法線朝不朝鏡頭 */
  const HANDS = { hand: 1.1 };
  const EDGE = k => `
if (uRimK > 0.0) {
  vec3 V = normalize(vViewPosition), x = normalize(vec3(V.z, 0.0, -V.x)), y = cross(V, x), n = normalize(mix(geometryNormal, normal, 0.3));      // 布紋的凹凸只留一點，邊緣才不會變成顆粒
  totalDiffuse += rimAt(vec3(dot(x, n), dot(y, n), clamp(dot(V, n), 0.0, 1.0))) * (${k.toFixed(3)} * mix(0.3, 1.0, smoothstep(0.02, 0.15, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)))));      // 魔杖那麼深的只留一點
}
`;
  /* o：rim 邊緣光的強度（預設沒有）、row 角色光倍率（預設照材質的 uCharK）、env 環境反射倍率、shine 材質光球強度、dull 金屬以外的反光倍率、tip = 完全不算表演燈，改用烘好的受光圖（顏色圖的透明度）乘上杖尖的亮度、front = 光的方向照鏡頭正前方查（一直貼在畫面角落的東西，例如手），vert 加在頂點的程式（道具自己的燈寫進 vLamp；vhead 是它要用的宣告）、patch(片段程式) 最後再改一次 */
  function relight(mat, o, baked) {
    const M = SG.mcap.parts, base = mat.onBeforeCompile, key = mat.customProgramCacheKey(), u = mat.userData.u, r = M.row(o.row !== undefined ? o.row : u && u.uCharK ? u.uCharK.value : 0).value;
    const pc = { value: new T.Vector4(r.x, r.y, o.env === undefined ? 1 : o.env, (o.shine === undefined ? 1 : o.shine) * SHOW) }; mat.userData.pc = pc.value;
    if (!U.uShine.value) { U.uShine.value = ball(); U.uMetal.value = metalBall(); }
    mat.customProgramCacheKey = () => key + '|pc' + (baked ? 'b' : '') + (o.fine ? 'f' + (o.deep || 1) : '') + (o.front ? 'h' : '') + (o.tip ? 't' : '') + (o.rim ? 'e' + o.rim : '') + (o.dull === undefined ? '' : 'd' + o.dull);
    if (baked) { mat.vertexColors = false; mat.defines = Object.assign({}, mat.defines, { PC_BAKED: '' }); }
    mat.onBeforeCompile = function (sh, R) {
      base.call(mat, sh, R);
      Object.assign(sh.uniforms, M.U, U, o.rim ? M.RU : null, { uPcK: pc, uMc: { value: r } }, baked || {});
      let f = sh.fragmentShader, v = sh.vertexShader;
      const a = f.indexOf('#include <lights_physical_fragment>'), z = '#include <transmission_fragment>', b = f.indexOf(z); if (a < 0 || b < a) throw Error('propcap：找不到算光的那一段');
      f = f.slice(0, a) + `
vec3 pcV = ${o.front ? 'vec3(0.0, 0.0, 1.0)' : 'normalize(vViewPosition)'};
vec3 totalDiffuse = propLight(diffuseColor.rgb, roughnessFactor, metalnessFactor, normal, pcV), totalSpecular = vec3(0.0);
` + (o.rim ? EDGE(o.rim) : '') + f.slice(b + z.length);
      f = f.replace(M.SMOOTH, '');
      if (f.indexOf(TRI[0]) >= 0) {                           // 怪物材質（cmat.js）：三個方向各查一次細節貼圖的那一段
        const i = f.indexOf(TRI[0]), j = f.indexOf(TRI[1], i);
        f = f.slice(0, i) + (baked ? 'pcT = texture2D(uPcMap, vPcUv); pcN = texture2D(uPcNor, vPcUv); pcMask = pcT.a; diffuseColor.rgb = pcT.rgb;\n#ifdef USE_COLOR\ndiffuseColor.rgb *= vColor;\n#endif\ngH = gRough = 0.0;\n' + (o.fine ? FINE + f.slice(f.indexOf('float amt = vD.z;', i), j) + 'gAO = 1.0; gH *= ' + (o.deep || 1).toFixed(2) + '; ' : '') : 'gH = gRough = 0.0; gAO = vD.w; diffuseColor.rgb *= mix(1.0, gAO, 0.8);\n') + f.slice(j + (baked && !o.fine ? TRI[1].length : 0));
        const n0 = f.indexOf('{\n  float H = gH * uScale;'), n1 = f.indexOf('normal = normalize(abs(det) * normal - gr);\n}', n0); if (n0 < 0 || n1 < 0) throw Error('propcap：找不到凹凸的那一段');
        const end = n1 + 'normal = normalize(abs(det) * normal - gr);\n}'.length;
        if (baked) {
          f = f.slice(0, n0) + NMAP + f.slice(o.fine ? n0 : end);
          f = put(put(f, ROUGH, 'float roughnessFactor = mix(clamp(pcN.b + gRough, 0.04, 1.0), 0.88, uStone);'), METAL, 'float metalnessFactor = clamp((pcN.a - 0.2) * 1.25, 0.0, 1.0) * (1.0 - uStone);');
          f = f.replace(EMIS, '');
        } else if (!o.bump) f = f.slice(0, n0) + f.slice(end);
      } else if (baked) f = f.replace(/\/\*PC_NORMAL\*\/[\s\S]*?\/\*PC_END\*\//, NMAP);
      CUT.forEach(n => { f = f.replace('#include <' + n + '>', ''); });
      if (o.patch) f = o.patch(f);
      sh.fragmentShader = OFF + '#define PC_DULL ' + (o.dull === undefined ? 1 : o.dull).toFixed(2) + '\n' + M.LIGHT + SHINE + (o.rim ? 'uniform float uRimK;\n' + M.RIM : '') + 'vec4 pcT = vec4(0.0), pcN = vec4(0.5, 0.5, 0.8, 0.2); float pcMask = 0.0;\n' + (baked ? 'varying vec2 vPcUv; uniform sampler2D uPcMap, uPcNor;\n' : '') + f;
      if (baked) v = v.replace('vM = aM; vD = aD;', o.fine ? 'vM = vec4(0.0); vD = aD;' : 'vM = vec4(0.0); vD = vec4(0.0, 0.0, 0.0, 1.0);');
      sh.vertexShader = OFF + M.LAMP + (o.vhead || '') + '\n' + (baked ? (o.uv ? '' : 'attribute vec2 aPcUv; ') + 'varying vec2 vPcUv;\n' : '') + put(v, '#include <project_vertex>', `#include <project_vertex>
vec3 pcN0 = normalize(transformedNormal);
#ifdef DOUBLE_SIDED
if (dot(pcN0, mvPosition.xyz) > 0.0) pcN0 = -pcN0;
#endif
vLamp = ${o.tip ? 'vec3(0.0)' : 'lamps(mvPosition.xyz, pcN0)'}; ${baked ? 'vPcUv = ' + (o.uv || 'aPcUv') + ';' : ''} ${o.vert || ''}`);
    };
    mat.needsUpdate = true;
  }

  /* ==================== 換成有貼圖座標的網格 ==================== */
  function geometry(key, g, fine) {
    const D = (window.ASSETS.pc || {})[key];
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    if (!D || D.print !== SG.mcap.print(g)) { console.warn('[propcap] ' + key + ' 的模型跟貼圖對不上，花紋先用原本的畫法。請重跑 node tools/props'); return null; }
    const un = SG.mcap.parts.un, map = un(D.map, Uint16Array), n = map.length, out = new T.BufferGeometry();
    for (const k in g.attributes) {
      if (k === 'color' || k === 'aM' || k === 'aD' && !fine || k === 'uv') continue;      // 已經畫進貼圖
      const s = g.attributes[k]; if (s.isInstancedBufferAttribute) { out.setAttribute(k, s); continue; }
      const z = s.itemSize, C = k === 'normal' ? Int8Array : s.array.constructor, z2 = k === 'normal' ? 4 : z, d = new C(n * z2), m = k === 'normal' ? 127 : 1;
      for (let i = 0; i < n; i++) for (let j = 0; j < z; j++) d[i * z2 + j] = s.array[map[i] * z + j] * m;
      out.setAttribute(k, new T.BufferAttribute(d, z2, k === 'normal' ? true : s.normalized));
    }
    out.setAttribute('aPcUv', new T.BufferAttribute(un(D.uv, Uint16Array), 2, true)); out.setIndex(new T.BufferAttribute(un(D.idx, Uint16Array), 1));
    out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox; out.userData = g.userData; return out;
  }
  const done = new Map();
  P.use = function (key, mesh, o) {
    o = Object.assign(HANDS[key] ? { rim: HANDS[key] } : {}, o); P.list[key] = { mesh: mesh, o: o, geo: mesh.geometry };
    if (!P.on) return mesh;
    const page = key.split('/')[0], X = SG.assets.tex, tex = !o.flat && X['tex_pc_' + page + '_col'];
    let baked = null;
    if (tex) { const k = mesh.geometry.uuid + key; let g = o.uv ? mesh.geometry : done.get(k); if (g === undefined) { g = geometry(key, mesh.geometry, o.fine); done.set(k, g); } if (g) { mesh.geometry = g; baked = { uPcMap: { value: tex }, uPcNor: { value: X['tex_pc_' + page + '_nor'] } }; } }
    const m = mesh.material; mesh.receiveShadow = false;
    if (m.userData.pc) return mesh;                           // 好幾個網格共用同一份材質
    if (baked && m.userData.u) (o.fine ? ['uDetB'] : ['uDetA', 'uDetB']).forEach(n => { if (m.userData.u[n]) m.userData.u[n].value = null; });
    relight(m, o, baked); return mesh;
  };
  P.light = (mat, o) => { if (P.on && !mat.userData.pc) relight(mat, Object.assign({}, o)); return mat; };      // 只換光（沒有網格要換的）
  if (P.on) { const render = SG.gfx.render; SG.gfx.render = function () { P.update(); return render.apply(SG.gfx, arguments); }; }
})();
