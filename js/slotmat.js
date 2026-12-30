/* 合併材質：一隻怪物（或一個場景）的好幾種材質，用同一支著色器一次畫完（顯示卡一次只能用一種材質畫，材質越多、每幀的繪製次數就越多）。
 *
 *   原本：臉、手、衣服、鐵鍊…各是一種材質，各畫一次。
 *   合併：每個頂點記住自己屬於第幾格（aSlot），每一格的顏色、粗糙度、金屬感、法線強度、自發光存在 uniform 陣列；
 *         貼圖一律維持原尺寸，不放大、不多佔記憶體：大小相同的疊成一張「貼圖陣列」，其他的各用一個貼圖單元，每一格記住用哪個單元的第幾層。
 *         數值與公式都沿用原本的材質，畫面不變。手機一支著色器最多 16 個單元，環境、影子、雜訊、骨架用掉 4 個，剩 12 個，超過會直接報錯。
 *
 *   SG.slotmat.unify(root, cfg, cast)   GLB：把 root 底下的材質換成一種。perf.mergeRig 收到 slots 設定時會呼叫，一般不用自己叫。cfg（寫在怪物定義的 slots）：
 *       skip:   ['材質名']              不合併（半透明的不會合併，不用寫；要合併就寫在 blend）
 *       double: true                    整隻當雙面畫（大部分本來就是雙面、其餘是封閉形體時用）。'cull' = 同樣用雙面畫，但原本單面的部位在著色器裡丟掉背面
 *                                       不寫 = 整隻單面，原本雙面的部位把三角形複製一份反過來 —— 結果跟雙面一樣，只多一點面數
 *       unlit:  ['材質名']              不受光的部位（直接輸出 顏色 × 貼圖 ＋ 自發光）；GLB 裡標成不受光的會自動認出來
 *       fade:   ['材質名']              不受光、自發光全黑時整塊消失（燈火、會發光的眼睛：原本是加色混合，熄掉就看不見）
 *       blend:  ['材質名']              半透明的部位（小雪怪的毛邊）也一起合併：同一次繪製裡身體先畫、它們後畫，整隻改用預乘 alpha 混合。會寫深度、不投影
 *       solidShadow: true               有鏤空的部位時，影子照外形投實心的，不看貼圖的透明度：影子跟其他怪物用同一支著色器（家精用：原本只有牠用專用的那支，安卓手機回報看不到牠的影子）
 *   SG.slotmat.bind(mat)                每隻怪物複製出自己的材質、寫好 onBeforeCompile 與 customProgramCacheKey 之後呼叫；不是合併材質就什麼都不做
 *   SG.slotmat.bindDepth(depth, mat)    有鏤空（alphaTest）的部位時，陰影材質也要接上
 *   SG.slotmat.slot(mat, '原材質名')    執行中改某一格：.color(r,g,b)  .emissive(r,g,b)（已乘上強度）  .glow(k)（原本的自發光 × k）  .rough(v)  .metal(v)；沒有這一格回傳 null
 *   SG.slotmat.pair(geoA, geoB, bone)   SDF 怪物：兩塊幾何併成一塊，aK = 0 / 1，配合 cmat.make 的 second 選項；bone = geoB 不蒙皮時掛在第幾根骨頭
 *   SG.slotmat.over(inst, o)            SDF 怪物：第二塊（aK = 1）是半透明的薄片（妖精的翅膀、魔法書的燙金），用自己的公式算，跟身體一次畫完
 *
 *   場景（不蒙皮、不會動的東西），都要在 perf.mergeStatic 之前呼叫：
 *   SG.slotmat.scene(root, [設定…])     同一類的受光材質合成一種。設定：pick(網格) 要不要合、tag(材質) 給 hook 用的編號（著色器裡是 sTag，頂點是 vTag）、
 *                                       hook + key 共用的 onBeforeCompile 與程式名稱；環境反射強度、要不要接收影子每一格各自記住。
 *                                       moves = 會隨風動（不進共用的影子與深度）；glass = 半透明材質的名稱：跟著共用貼圖，但另外畫一次；
 *                                       order = 繪製順序。鏤空的樹葉不在共用的深度裡，要排在建築前面（-0.5）先畫，被葉子擋住的牆面才不會白算光照
 *   SG.slotmat.tint(網格們, 材質)       只差顏色的：顏色寫進頂點，共用同一個材質
 *   SG.slotmat.flats(parent, 網格們, o)  不受光的（MeshBasicMaterial，實例化、加色、鏤空都可以）合成一個網格。o.opaque = 全部不透明；o.code = { 材質名: 改 diffuseColor 的 GLSL }
 * 預設開啟；網址加 ?merge=0 關掉對照（模型一樣，只是每種材質各畫一次）。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, UNITS = 12;
  const q = SG.qs.get('merge');
  const S = SG.slotmat = { on: SG.perf.on && q !== '0', sets: Object.create(null), ORDER: 3.5 };
  let serial = 0;

  /* ---------- 貼圖陣列：大小相同的圖疊成一張 ---------- */
  function stack(texs, srgb) {
    const R = SG.gfx.renderer, gl = R.getContext(), W = texs[0].image.width, H = texs[0].image.height, TA = gl.TEXTURE_2D_ARRAY;
    const arr = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(TA, arr);
    gl.texStorage3D(TA, Math.floor(Math.log2(Math.max(W, H))) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, W, H, texs.length);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    texs.forEach((t, i) => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!t.flipY); gl.texSubImage3D(TA, 0, 0, 0, i, W, H, 1, gl.RGBA, gl.UNSIGNED_BYTE, t.image); });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(TA);
    gl.texParameteri(TA, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(TA, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(TA, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(TA, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const an = Math.max.apply(null, texs.map(t => t.anisotropy || 1)), ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext && an > 1) gl.texParameterf(TA, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(an, R.capabilities.getMaxAnisotropy()));
    R.resetState();                                           // 上面直接動了顯示卡的狀態，讓 three.js 重新認識
    const out = new T.DataArrayTexture(null, W, H, texs.length);   // version 保持 0：three.js 只會拿來用，不會自己上傳
    const p = R.properties.get(out);
    p.__webglTexture = arr; p.__webglInit = true;
    return out;
  }
  /* 一池貼圖（色彩格式相同）→ 貼圖單元。回傳 { units: [貼圖], code: [每張圖的編號 = 單元 × 64 + 層] } */
  function pack(texs, srgb) {
    const by = new Map(), units = [], code = [];
    texs.forEach((t, i) => { const k = t.image.width + 'x' + t.image.height + 'a' + t.anisotropy + (t.wrapS === T.RepeatWrapping && t.wrapT === T.RepeatWrapping ? '' : '|' + i); by.has(k) ? by.get(k).push(i) : by.set(k, [i]); });
    by.forEach(function (ids) {
      ids.forEach((i, l) => { code[i] = units.length * 64 + l; });
      units.push(ids.length > 1 ? stack(ids.map(i => texs[i]), srgb) : texs[ids[0]]);
    });
    return { units: units, code: code };
  }

  /* ---------- GLB：把一隻怪物的材質合成一種 ---------- */
  S.unify = function (root, cfg, cast) {
    cfg = cfg || {};
    const meshes = [], mats = [], skip = cfg.skip || [], unlit = cfg.unlit || [], fade = cfg.fade || [], blend = cfg.blend || [];
    root.traverse(m => { if (m.isMesh && !Array.isArray(m.material) && (cfg.pick ? cfg.pick(m) : (!m.material.transparent || blend.indexOf(m.material.name) >= 0) && skip.indexOf(m.material.name) < 0)) meshes.push(m); });
    const thin = m => blend.indexOf(m.material.name) >= 0;
    meshes.filter(thin).forEach(m => { meshes.push(meshes.splice(meshes.indexOf(m), 1)[0]); m.parent.add(m); });      // 排到最後，合併後的三角形才會畫在身體上面
    if (blend.length) { const seq = []; root.traverse(m => { if (meshes.indexOf(m) >= 0) seq.push(thin(m)); }); if (seq.lastIndexOf(false) > seq.indexOf(true)) throw Error('slotmat：半透明的部位沒有排在最後'); }
    meshes.forEach(m => { if (mats.indexOf(m.material) < 0) mats.push(m.material); });
    if (mats.length < 2) return null;
    unlit.concat(fade, blend, skip).forEach(n => { if (!mats.some(m => m.name === n) && skip.indexOf(n) < 0) throw Error('slotmat：沒有這種材質 ' + n); });
    const N = mats.length, key = 'slot' + (++serial), set = S.sets[key] = { key: key, names: mats.map(m => m.name), n: N, masked: false, fade: fade.length > 0, blend: blend.length > 0, cull: cfg.double === 'cull' && mats.some(m => m.side !== T.DoubleSide),
      vc: !cfg.pick || meshes.some(m => m.material.vertexColors && m.geometry.attributes.color),
      tan: meshes.some(m => m.geometry.attributes.tangent && m.material.normalMap) };   // 有的模型附切線、有的沒有：法線貼圖的算法不同，兩種都要跟原本一樣
    set.col = new Float32Array(N * 4);                        // 顏色 rgb、粗糙度
    set.pbr = new Float32Array(N * 4);                        // 金屬、法線強度、環境遮蔽強度、鏤空門檻
    set.emi = new Float32Array(N * 4);                        // 自發光 rgb、旗標（1 不受光、2 不投影、4 法線貼圖的 y 反向、8 只有單面、16 熄掉就消失、32 半透明、64 不接收影子、128 發光藏在顏色圖的透明度裡）
    set.ext = cfg.pick ? new Float32Array(N * 4) : null;      // 場景才有：環境反射強度、編號
    set.lay = new Float32Array(N * 4).fill(-1);               // 顏色、法線、粗糙金屬、自發光各用哪一張（單元 × 64 + 層）；-1 = 沒有
    const srgb = [], linear = [];
    function layer(L, t) {
      if (!t) return -1;
      if (t.offset.x || t.offset.y || t.repeat.x !== 1 || t.repeat.y !== 1 || t.rotation) throw Error('slotmat 不支援貼圖位移：' + t.name);
      const i = L.findIndex(o => o.source === t.source);
      return i < 0 ? L.push(t) - 1 : i;
    }
    mats.forEach(function (m, i) {
      const c = m.color, flat = !m.isMeshStandardMaterial || unlit.indexOf(m.name) >= 0 || fade.indexOf(m.name) >= 0, k = i * 4;
      if (m.roughnessMap !== m.metalnessMap && m.roughnessMap && m.metalnessMap && m.roughnessMap.source !== m.metalnessMap.source) throw Error('slotmat：粗糙與金屬要同一張圖 ' + m.name);
      const orm = m.roughnessMap || m.metalnessMap || m.aoMap || null, nor = m.normalMap;
      if (m.aoMap && m.aoMap.source !== orm.source) throw Error('slotmat：環境遮蔽要跟粗糙同一張圖 ' + m.name);
      const flipY = nor && m.normalScale.y * m.normalScale.x < 0;
      set.col.set([c.r, c.g, c.b, m.roughness === undefined ? 1 : m.roughness], k);
      set.pbr.set([m.metalness || 0, nor ? m.normalScale.x : 0, orm && m.aoMap ? m.aoMapIntensity : 0, m.alphaTest || 0], k);
      const e = m.emissive, ei = e ? m.emissiveIntensity : 0;
      set.emi.set([e ? e.r * ei : 0, e ? e.g * ei : 0, e ? e.b * ei : 0, (flat ? 1 : 0) + ((cast && !cast(m)) || blend.indexOf(m.name) >= 0 ? 2 : 0) + (blend.indexOf(m.name) >= 0 ? 32 : 0) + (flipY ? 4 : 0) + (m.side !== T.DoubleSide ? 8 : 0) + (fade.indexOf(m.name) >= 0 ? 16 : 0) + (cfg.pick && !meshes.find(o => o.material === m).receiveShadow ? 64 : 0) + (m.userData.glow ? 128 : 0)], k);
      if (m.userData.glow) set.glow = m.userData.glow;
      if (set.ext) set.ext.set([m.envMapIntensity, cfg.tag ? cfg.tag(m) : 0], k);
      set.lay.set([layer(srgb, m.map), layer(linear, nor), layer(linear, orm), layer(srgb, m.userData.glow ? null : m.emissiveMap)], k);
      // 只有環境遮蔽、沒有粗糙金屬圖（或反過來）的情形：目前的模型沒有，遇到就擋下來，不要默默畫錯
      if (orm && !m.roughnessMap) throw Error('slotmat：只有環境遮蔽圖 ' + m.name);
      if (m.alphaTest > 0) set.masked = true;
    });
    set.recv = !!cfg.pick && meshes.some(m => m.receiveShadow) && meshes.some(m => !m.receiveShadow);
    set.has = { map: false, normal: false, orm: false, emissive: false };
    const S1 = pack(srgb, true), L1 = pack(linear, false);
    for (let i = 0; i < N; i++) ['map', 'normal', 'orm', 'emissive'].forEach(function (kind, j) {
      const v = set.lay[i * 4 + j];
      if (v < 0) return;
      set.has[kind] = true;
      set.lay[i * 4 + j] = (j === 0 || j === 3 ? S1 : L1).code[v];
    });
    set.pool = { S: S1.units, L: L1.units };
    if (S1.units.length + L1.units.length > UNITS) throw Error('slotmat：貼圖單元 ' + (S1.units.length + L1.units.length) + ' 個，超過 ' + UNITS + ' 個（手機會畫不出來）');

    const mat = new T.MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: set.vc, side: cfg.double ? T.DoubleSide : T.FrontSide });
    mat.name = 'Merged'; mat.userData.slotKey = key; mat.userData.slotMasked = set.masked && !cfg.solidShadow; mat.userData.slotBlend = set.blend;
    meshes.forEach(function (m) {
      const i = mats.indexOf(m.material), two = !cfg.double && m.material.side === T.DoubleSide;
      m.userData.noCast = !!(cast && !cast(m.material)) || thin(m);
      m.geometry = slotGeo(m.geometry, i, two, m.material.vertexColors, set.tan, !!m.material.normalMap, set.vc);
      m.material = mat;
    });
    return mat;
  };

  function floats(a, n, size) {                               // 任何格式 → 浮點數，取前 size 個分量
    const out = new Float32Array(n * size), get = ['getX', 'getY', 'getZ', 'getW'];
    for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) out[i * size + j] = a[get[j]](i);
    return out;
  }
  /* 頂點加上 aSlot（格號 × 4，有切線 + 2，複製出來的背面再 + 1）；沒有頂點色的補白色、沒有貼圖座標的補 0；two = 複製一份反過來的三角形 */
  function slotGeo(g, i, two, vc, tan, nor, tint) {
    const at = g.attributes, n = at.position.count, k = two ? 2 : 1, out = new T.BufferGeometry();
    const src = { position: floats(at.position, n, 3), normal: floats(at.normal, n, 3), uv: at.uv ? floats(at.uv, n, 2) : new Float32Array(n * 2) };
    if (tint) src.color = at.color && vc ? floats(at.color, n, 3) : new Float32Array(n * 3).fill(1);
    if (at.color && vc && at.color.itemSize === 4) for (let v = 0; v < n; v++) if (at.color.getW(v) < 0.999) throw Error('slotmat：頂點色有透明度');
    const own = tan && nor && !!at.tangent;
    if (tan) {
      src.aTan = own ? floats(at.tangent, n, 4) : new Float32Array(n * 4);
      if (!own) for (let v = 0; v < n; v++) src.aTan[v * 4] = src.aTan[v * 4 + 3] = 1;
    }
    for (const name in src) {
      const s = src[name], size = s.length / n, d = new Float32Array(s.length * k);
      d.set(s);
      if (two) for (let v = 0; v < s.length; v++) d[s.length + v] = name === 'normal' || name === 'aTan' ? -s[v] : s[v];
      out.setAttribute(name, new T.BufferAttribute(d, size));
    }
    ['skinIndex', 'skinWeight'].forEach(function (name) {
      if (!at[name]) return;
      if (!two) { out.setAttribute(name, at[name]); return; }
      const s = floats(at[name], n, 4), d = name === 'skinIndex' ? new Uint16Array(n * 8) : new Float32Array(n * 8);
      d.set(s); d.set(s, n * 4);
      out.setAttribute(name, new T.BufferAttribute(d, 4));
    });
    const slot = new Float32Array(n * k).fill(i * 4 + (own ? 2 : 0));
    if (two) for (let v = 0; v < n; v++) slot[n + v] = slot[v] + 1;
    out.setAttribute('aSlot', new T.BufferAttribute(slot, 1));
    const c = g.index ? g.index.count : n, ix = new Uint32Array(c * k);
    for (let v = 0; v < c; v++) ix[v] = g.index ? g.index.getX(v) : v;
    if (two) for (let v = 0; v < c; v += 3) { ix[c + v] = n + ix[v]; ix[c + v + 1] = n + ix[v + 2]; ix[c + v + 2] = n + ix[v + 1]; }
    out.setIndex(new T.BufferAttribute(ix, 1));
    out.userData = g.userData;
    return out;
  }

  /* ---------- 著色器 ----------
 * 格號用一般的 varying 傳，不要加 flat：同一個三角形的三個頂點本來就是同一格，內插出來還是同一個數字。
 * 加了 flat，Windows 的 Chrome（Direct3D）會替每個三角形多跑一段幾何著色器，實測怪物的顯示卡時間變成 1.6 倍（iPhone 的 Metal 也要另外改寫索引） */
  /* 兩池貼圖：S = 顏色與自發光（sRGB）、L = 法線與粗糙金屬。編號在一個三角形裡都一樣，所以可以用判斷式挑，縮圖層級照樣算得對 */
  function decl(set, pools) {
    return pools.filter(p => set.pool[p].length).map(function (p) {
      const U = set.pool[p], one = (t, i) => t.isDataArrayTexture ? `texture(t${p}${i}, vec3(vSUv, float(c & 63)))` : `texture2D(t${p}${i}, vSUv)`;
      return U.map((t, i) => t.isDataArrayTexture ? `uniform highp sampler2DArray t${p}${i};` : `uniform sampler2D t${p}${i};`).join('\n') +
        `\nvec4 tex${p}(float code) {\n  int c = int(code + 0.5), u = c >> 6;\n` + U.map((t, i) => i < U.length - 1 ? `  if (u == ${i}) return ${one(t, i)};\n` : `  return ${one(t, i)};\n`).join('') + '}';
    }).join('\n');
  }
  const kindKey = set => ['S', 'L'].map(p => set.pool[p].map(t => t.isDataArrayTexture ? 'a' : 't').join('')).join('_') + Object.keys(set.has).map(k => set.has[k] ? 1 : 0).join('') + set.n + (set.masked ? 'm' : '') + (set.tan ? 'T' : '') + (set.cull ? 'c' : '') + (set.fade ? 'f' : '') + (set.blend ? 'b' : '') + (set.ext ? 'e' : '') + (set.vc ? '' : 'n') + (set.recv ? 'r' : '') + (set.glow ? 'g' + set.glow : '');
  function common(set) {
    return `
varying vec2 vSUv;
varying float vSlot;
uniform vec4 uSlotCol[${set.n}], uSlotPbr[${set.n}], uSlotEmi[${set.n}], uSlotLay[${set.n}]${set.ext ? `, uSlotExt[${set.n}]` : ''};`;
  }

  // slots.double = 'cull'：單面的部位丟掉看不到的那一面。放在 main 的第一行，後面的光照都不用算
  const cull = (set, sh, face) => { if (set.cull) sh.fragmentShader = sh.fragmentShader.replace('void main() {', `void main() {
if (${face} && (int(uSlotEmi[int(vSlot + 0.5) >> 2].w + 0.5) & 8) != 0) discard;`); };

  /* 發光藏在顏色圖的透明度裡（石像鬼的裂紋，tools/cut_maps.js 做的）：少一張跟身體一樣大的發光圖。
   * 透明度 1 = 不發光、0.4 = 最亮（不用到 0，有的瀏覽器會把全透明的顏色清成黑的）。a = [紅的倍率, 次方, 綠的倍率, 次方]，藍 = 原值 */
  S.glow = (a, alpha) => `{ float g = pow(clamp((1.0 - ${alpha}) / 0.6, 0.0, 1.0), 2.2); totalEmissiveRadiance *= vec3(${a[0].toFixed(3)} * pow(g, ${a[1].toFixed(3)}), ${a[2].toFixed(3)} * pow(g, ${a[3].toFixed(3)}), g); }`;

  S.bind = function (mat) {
    const set = S.sets[mat.userData && mat.userData.slotKey];
    if (!set) return mat;
    // 每隻各有一份參數（眼睛、燈火的亮度會各自變），貼圖共用
    const u = { uSlotCol: { value: set.col.slice() }, uSlotPbr: { value: set.pbr.slice() }, uSlotEmi: { value: set.emi.slice() }, uSlotLay: { value: set.lay } };
    if (set.ext) u.uSlotExt = { value: set.ext };
    ['S', 'L'].forEach(p => set.pool[p].forEach((t, i) => { u['t' + p + i] = { value: t }; }));
    Object.defineProperty(mat, 'slotU', { value: u, configurable: true });
    mat.uniforms = u;                                         // perf.warm 從這裡找到要先上傳的貼圖
    if (set.blend) {                                          // 在每隻自己的材質上才設：合併網格時（perf.mergeRig）要當成一般材質處理
      mat.transparent = true; mat.depthWrite = true;
      mat.blending = T.CustomBlending; mat.blendEquation = T.AddEquation; mat.blendSrc = T.OneFactor; mat.blendDst = T.OneMinusSrcAlphaFactor;
    }
    const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + '|slot' + kindKey(set);
    mat.onBeforeCompile = function (sh, r) {
      if (base) base.call(mat, sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSlot;\nvarying vec2 vSUv;\nvarying float vSlot;' + (set.ext ? `\nuniform vec4 uSlotExt[${set.n}];` : '') + (set.tan ? '\nattribute vec4 aTan;\nvarying vec3 vSTan, vSBit;' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSUv = uv; vSlot = aSlot;' + (set.ext ? '\nfloat vTag = uSlotExt[int(aSlot + 0.5) >> 2].y;' : ''));
      // 接收影子的取樣點會沿法線推開一點。雙面材質的背面是用正面的法線推，複製出來的背面也要一樣
      const bias = 'inverseTransformDirection( transformedNormal, viewMatrix )', shadow = T.ShaderChunk.shadowmap_vertex;
      if (shadow.indexOf(bias) < 0) throw Error('slotmat：找不到影子的法線偏移');
      sh.vertexShader = sh.vertexShader.replace('#include <shadowmap_vertex>', shadow.replace(bias, 'inverseTransformDirection( (int(aSlot + 0.5) & 1) == 1 ? -transformedNormal : transformedNormal, viewMatrix )'));
      if (set.tan) sh.vertexShader = sh.vertexShader.replace('#include <normal_vertex>', `#include <normal_vertex>
{
  vec3 ot = aTan.xyz;
  #ifdef USE_SKINNING
    ot = vec4(skinMatrix * vec4(ot, 0.0)).xyz;
  #endif
  vSTan = normalize((modelViewMatrix * vec4(ot, 0.0)).xyz);
  vSBit = normalize(cross(vNormal, vSTan) * aTan.w);
}`);
      const f = sh.fragmentShader, need = ['map_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment', 'normal_fragment_maps', 'emissivemap_fragment', 'aomap_fragment', 'output_fragment'];
      need.forEach(n => { if (f.indexOf('#include <' + n + '>') < 0) throw Error('slotmat：著色器少了 ' + n); });
      /* 不受光的部位原本是另一支著色器：沒有光照、輪廓光、受擊閃光、調色、石化，只有溶解的亮邊。
       * 所以換掉的位置要在受擊閃光之後、溶解亮邊之前（importedPBR 先加受擊，各怪物再加亮邊）；找不到受擊那一行才放在最後 */
      const unlitCode = '\nif ((sFlag & 1) != 0) outgoingLight = sBase + totalEmissiveRadiance;\n', hitLine = /outgoingLight \+= uHit\.rgb[^;]*;/, afterHit = hitLine.test(f);
      sh.fragmentShader = f
        .replace('#include <common>', `#include <common>${common(set)}
${decl(set, ['S', 'L'])}
${set.tan ? 'varying vec3 vSTan, vSBit;' : ''}
vec4 sC, sP, sE, sL; vec3 sBase, sORM = vec3(1.0); float sFace = 1.0${set.glow ? ', sGlow = 1.0' : ''}; int sFlag = 0, sCode = 0;${set.ext ? ' float sEnv = 1.0, sTag = 0.0;' : ''}
vec3 slotNormal(vec3 eye, vec3 N, vec3 mapN, float face) {      // 同 three.js 的 perturbNormal2Arb
  vec3 q0 = dFdx(eye), q1 = dFdy(eye);
  vec2 st0 = dFdx(vSUv), st1 = dFdy(vSUv);
  vec3 q1perp = cross(q1, N), q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B)), scale = det == 0.0 ? 0.0 : face * inversesqrt(det);
  return normalize(T * (mapN.x * scale) + B * (mapN.y * scale) + N * mapN.z);
}`)
        .replace('#include <map_fragment>', `
{
  sCode = int(vSlot + 0.5); int i = sCode >> 2;
  sFace = (sCode & 1) == 1 ? -1.0 : 1.0;
  sC = uSlotCol[i]; sP = uSlotPbr[i]; sE = uSlotEmi[i]; sL = uSlotLay[i]; sFlag = int(sE.w + 0.5);${set.ext ? ' sEnv = uSlotExt[i].x; sTag = uSlotExt[i].y;' : ''}${set.fade ? '\n  if ((sFlag & 16) != 0 && sE.r + sE.g + sE.b < 0.002) discard;' : ''}
  diffuseColor.rgb *= sC.rgb;
  ${!set.has.map ? '' : set.glow ? 'if (sL.x >= 0.0) { vec4 t = texS(sL.x); if ((sFlag & 128) != 0) { sGlow = t.a; t.a = 1.0; } diffuseColor *= t; }' : 'if (sL.x >= 0.0) diffuseColor *= texS(sL.x);'}
  sBase = diffuseColor.rgb${set.vc ? ' * vColor' : ''};                          // 調色、石化之前的顏色，給不受光的部位用
  ${set.has.orm ? 'if (sL.z >= 0.0) sORM = texL(sL.z).rgb;' : ''}
}`)
        .replace('#include <alphatest_fragment>', (set.masked ? 'if (diffuseColor.a < sP.w) discard;' : '') + (set.blend ? 'if ((sFlag & 32) != 0 && diffuseColor.a < 0.06) discard;' : ''))   // 幾乎全透明的點不要寫深度，後面的毛才看得到
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sC.w * sORM.g;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sP.x * sORM.b;')
        .replace('#include <normal_fragment_maps>', set.has.normal ? `
if (sL.y >= 0.0) {
  vec3 mapN = texL(sL.y).xyz * 2.0 - 1.0;
  mapN.xy *= vec2(sP.y, (sFlag & 4) != 0 ? -sP.y : sP.y);
  ${set.tan ? `if ((sCode & 2) != 0) {
    float fd = 1.0;
    #ifdef DOUBLE_SIDED
      fd = faceDirection;
    #endif
    normal = normalize(mat3(normalize(vSTan) * fd, normalize(vSBit) * fd, normal) * mapN);
  } else` : ''} normal = slotNormal(-vViewPosition, normal, mapN, faceDirection * sFace);
}` : '')
        .replace('#include <emissivemap_fragment>', `
totalEmissiveRadiance = sE.rgb;
${set.has.emissive ? 'if (sL.w >= 0.0) totalEmissiveRadiance *= texS(sL.w).rgb;' : ''}${set.glow ? 'if ((sFlag & 128) != 0) ' + S.glow(set.glow, 'sGlow') : ''}`)
        .replace('#include <aomap_fragment>', `
if (sP.z > 0.0) {
  float ambientOcclusion = (sORM.r - 1.0) * sP.z + 1.0;
  reflectedLight.indirectDiffuse *= ambientOcclusion;
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometry.normal, geometry.viewDir)), ambientOcclusion, material.roughness);
}`)
        .replace(afterHit ? hitLine : '#include <output_fragment>', s => afterHit ? s + unlitCode : unlitCode + s);
      if (set.blend) sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = (sFlag & 32) != 0 ? vec4(gl_FragColor.rgb * diffuseColor.a, diffuseColor.a) : vec4(gl_FragColor.rgb, 1.0);');
      if (set.ext) sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', T.ShaderChunk.envmap_physical_pars_fragment.replace(/envMapIntensity/g, 'sEnv'));
      if (set.recv) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace(/\breceiveShadow\b/g, '(receiveShadow && (sFlag & 64) == 0)'));
      cull(set, sh, '!gl_FrontFacing');
    };
    return mat;
  };

  /* 陰影：不投影的部位縮到看不見；有鏤空的部位照貼圖挖洞。只有整隻自己投影（有鏤空）時才用得到 */
  S.bindDepth = function (depth, mat) {
    const set = S.sets[mat.userData && mat.userData.slotKey], u = mat.slotU;
    if (!set || !mat.userData.slotMasked) return depth;
    const base = depth.onBeforeCompile, key = depth.customProgramCacheKey();
    depth.customProgramCacheKey = () => key + '|slot' + kindKey(set);
    depth.onBeforeCompile = function (sh, r) {
      if (base) base.call(depth, sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float aSlot;\nvarying vec2 vSUv;\nvarying float vSlot;\nuniform vec4 uSlotEmi[${set.n}];`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSUv = uv; vSlot = aSlot;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nif ((int(uSlotEmi[int(aSlot + 0.5) >> 2].w + 0.5) & 2) != 0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>${common(set)}\n${decl(set, ['S'])}`)
        .replace('#include <map_fragment>', `
{
  int i = int(vSlot + 0.5) >> 2;
  if (uSlotPbr[i].w > 0.0 && uSlotLay[i].x >= 0.0 && texS(uSlotLay[i].x).a < uSlotPbr[i].w) discard;
}`);
      cull(set, sh, 'gl_FrontFacing');                        // 影子畫的是背面，丟掉的是另一面
    };
    return depth;
  };

  S.slot = function (mat, name) {
    const set = S.sets[mat && mat.userData && mat.userData.slotKey], i = set ? set.names.indexOf(name) : -1;
    if (i < 0 || !mat.slotU) return null;
    const c = mat.slotU.uSlotCol.value, p = mat.slotU.uSlotPbr.value, e = mat.slotU.uSlotEmi.value, k = i * 4;
    return {
      color: function (r, g, b) { c[k] = r; c[k + 1] = g; c[k + 2] = b; },
      emissive: function (r, g, b) { e[k] = r; e[k + 1] = g; e[k + 2] = b; },
      glow: function (s) { for (let j = 0; j < 3; j++) e[k + j] = set.emi[k + j] * s; },
      rough: function (v) { c[k + 3] = v; },
      metal: function (v) { p[k] = v; }
    };
  };

  /* ---------- 場景 ---------- */
  /* 同一類的受光材質合成一種。合完的網格仍然各自獨立，接著由 perf.mergeStatic 接成一個 */
  S.scene = function (root, list) {
    if (!S.on) return;
    list.forEach(function (cfg) {
      const meshes = [], casts = new Map();
      root.traverse(m => { if (m.isMesh && !Array.isArray(m.material) && m.material.isMeshStandardMaterial && (!m.material.transparent || m.material.name === cfg.glass) && m.visible && cfg.pick(m)) { meshes.push(m); m.userData.side = m.material.side; casts.set(m.material, casts.get(m.material) || m.castShadow); } });
      const first = meshes[0] && meshes[0].material, panes = meshes.filter(m => m.material.transparent), pane = panes[0] && panes[0].material, mat = S.unify(root, Object.assign({}, cfg, { pick: m => meshes.indexOf(m) >= 0, double: cfg.double !== false }), m => casts.get(m));
      if (!mat) return;
      const set = S.sets[mat.userData.slotKey];
      mat.name = cfg.key; mat.userData.moves = !!cfg.moves; mat.alphaToCoverage = first.alphaToCoverage;
      if (cfg.hook) mat.onBeforeCompile = cfg.hook;
      mat.customProgramCacheKey = () => 'scene-' + cfg.key;
      if (pane) {
        const clear = mat.clone();
        clear.transparent = true; clear.opacity = pane.opacity; clear.depthWrite = pane.depthWrite; clear.userData.onePass = true;
        clear.name = pane.name; clear.onBeforeCompile = mat.onBeforeCompile; clear.customProgramCacheKey = mat.customProgramCacheKey;
        S.bind(clear);
        panes.forEach(m => { m.material = clear; });
      }
      S.bind(mat);
      const recv = meshes.some(m => m.receiveShadow);
      let depth = null;
      if (set.masked) {                                       // 有鏤空：影子由它自己投，照貼圖挖洞
        depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
        depth.customProgramCacheKey = () => 'scene-depth';
        S.bindDepth(depth, mat);
      }
      meshes.forEach(function (m) {
        m.receiveShadow = recv;
        if (cfg.order) m.renderOrder = cfg.order;
        if (depth && panes.indexOf(m) < 0) { m.castShadow = Array.from(casts.values()).some(Boolean); m.customDepthMaterial = depth; }
      });
    });
  };

  S.tint = function (meshes, mat) {
    if (!S.on) return;
    mat.vertexColors = true;
    const recv = meshes.some(m => m.receiveShadow);
    meshes.forEach(function (m) {
      const g = m.geometry, n = g.attributes.position.count, out = new T.BufferGeometry(), c = new Float32Array(n * 3), k = m.material.color;
      for (const name in g.attributes) out.setAttribute(name, g.attributes[name]);
      for (let i = 0; i < n; i++) k.toArray(c, i * 3);
      out.setAttribute('color', new T.BufferAttribute(c, 3));
      out.setIndex(g.index); out.userData = g.userData;
      m.geometry = out; m.material = mat; m.receiveShadow = recv;
    });
  };

  /* 不受光的東西合成一個網格。每一種材質的顏色直接接到原本的 material.color，所以閃爍、變色照舊改原本的材質就好。
   * 預設用預乘 alpha 混合：不透明的蓋掉後面，加色的疊上去，同一次繪製裡照順序畫（不透明的先）。
   * o.order = 繪製順序。材質沒有標成 transparent，所以會跟不透明的東西排在一起；要排在天空後面，加色的邊緣才不會蓋出黑邊 */
  S.flats = function (parent, meshes, o) {
    if (!S.on) return null;
    o = o || {};
    const add = m => m.material.blending === T.AdditiveBlending;
    meshes = meshes.filter(m => !add(m)).concat(meshes.filter(add));
    parent.updateMatrixWorld(true);
    const inv = parent.matrixWorld.clone().invert(), mats = [], maps = [], pos = [], uv = [], col = [], slot = [], idx = [], pass = [];
    const M = new T.Matrix4(), I = new T.Matrix4(), V = new T.Vector3(), C = new T.Color();
    meshes.forEach(function (m) {
      const at = m.geometry.attributes, n = at.position.count, ix = m.geometry.index;
      let k = mats.indexOf(m.material);
      if (k < 0) k = mats.push(m.material) - 1;
      for (let c = 0; c < (m.isInstancedMesh ? m.count : 1); c++) {
        M.multiplyMatrices(inv, m.matrixWorld);
        C.setRGB(1, 1, 1);
        if (m.isInstancedMesh) { m.getMatrixAt(c, I); M.multiply(I); if (m.instanceColor) m.getColorAt(c, C); }
        const base = slot.length;
        for (let v = 0; v < n; v++) {
          V.fromBufferAttribute(at.position, v).applyMatrix4(M);
          pos.push(V.x, V.y, V.z); uv.push(at.uv ? at.uv.getX(v) : 0, at.uv ? at.uv.getY(v) : 0); col.push(C.r, C.g, C.b); slot.push(k);
        }
        for (let v = 0; v < (ix ? ix.count : n); v++) idx.push(base + (ix ? ix.getX(v) : v));
        // 每一面的用途（perf.js 的 passes）跟著接起來
        const bits = m.geometry.userData.passes ? atob(m.geometry.userData.passes) : '';
        for (let f = 0; f < (ix ? ix.count : n) / 3; f++) pass.push(bits ? (bits.charCodeAt(f >> 1) >> (4 * (f & 1))) & 15 : 7);
      }
      m.removeFromParent();
    });
    const N = mats.length, par = new Float32Array(N * 4), tinted = col.some(x => x !== 1);
    mats.forEach(function (m, i) {
      let t = -1;
      if (m.map) { t = maps.indexOf(m.map); if (t < 0) t = maps.push(m.map) - 1; }
      par.set([m.alphaTest || 0, m.fog === false ? 0 : 1, m.blending === T.AdditiveBlending ? 1 : 0, t], i * 4);
    });
    const g = new T.BufferGeometry();
    [['position', pos, 3], ['uv', uv, 2], ['aFlat', slot, 1]].concat(tinted ? [['color', col, 3]] : []).forEach(q => g.setAttribute(q[0], new T.Float32BufferAttribute(q[1], q[2])));
    g.setIndex(idx);
    if (pass.some(f => f !== 7)) {
      let s = '';
      for (let f = 0; f < pass.length; f += 2) s += String.fromCharCode(pass[f] | (pass[f + 1] || 0) << 4);
      g.userData.passes = btoa(s);
    }
    const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: tinted }), u = { uFlatCol: { value: mats.map(m => m.color) }, uFlatPar: { value: par } };
    maps.forEach((t, i) => { u['uFlat' + i] = { value: t }; });
    mat.name = o.name || 'Flats'; mat.uniforms = u;           // perf.warm 從 uniforms 找到要先上傳的貼圖
    if (!o.opaque) {
      mat.blending = T.CustomBlending; mat.blendEquation = T.AddEquation; mat.blendSrc = T.OneFactor; mat.blendDst = T.OneMinusSrcAlphaFactor;
    }
    mat.customProgramCacheKey = () => 'flats-' + mat.name;
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFlat;\nvarying vec3 vFlat, vFlatPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = vec3(uv, aFlat); vFlatPos = (modelMatrix * vec4(position, 1.0)).xyz;');
      const code = Object.keys(o.code || {}).map(name => mats.map((m, i) => m.name === name ? `if (fk == ${i}) {\n${o.code[name]}\n}` : '').join('')).join('\n');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vFlat, vFlatPos;\nuniform vec3 uFlatCol[${N}];\nuniform vec4 uFlatPar[${N}];\n${maps.map((t, i) => `uniform sampler2D uFlat${i};`).join('\n')}`)
        .replace('#include <map_fragment>', `int fk = int(vFlat.z + 0.5);\nvec4 fp = uFlatPar[fk];\nint fm = int(fp.w + 0.5);\ndiffuseColor.rgb = uFlatCol[fk];\nif (fp.w > -0.5) {\n${maps.map((t, i) => `  if (fm == ${i}) diffuseColor *= texture2D(uFlat${i}, vFlat.xy);`).join('\n')}\n}\n${code}`)
        .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < fp.x) discard;')
        .replace('#include <fog_fragment>', T.ShaderChunk.fog_fragment.replace('fogFactor )', 'fogFactor * fp.y )'))
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + (o.opaque ? '' : 'gl_FragColor = fp.z > 0.5 ? vec4(gl_FragColor.rgb * diffuseColor.a, 0.0) : vec4(gl_FragColor.rgb, 1.0);'));
    };
    const mesh = new T.Mesh(g, mat);
    mesh.name = mat.name; mesh.frustumCulled = false; mesh.renderOrder = o.order || 0;
    parent.add(mesh);
    return mesh;
  };

  /* ---------- SDF 怪物：兩塊幾何併成一塊 ---------- */
  S.pair = function (a, b, bone) {
    const out = new T.BufferGeometry(), na = a.attributes.position.count, nb = b.attributes.position.count;
    Object.keys(a.attributes).forEach(function (name) {
      const A = a.attributes[name], s = A.itemSize, B = b.attributes[name], int = name === 'skinIndex';
      const d = new (int ? Uint16Array : Float32Array)((na + nb) * s);
      d.set(floats(A, na, s));
      if (B) d.set(floats(B, nb, s), na * s);
      else if (int && bone !== undefined) for (let i = 0; i < nb; i++) d[(na + i) * s] = bone;
      else if (name === 'skinWeight' && bone !== undefined) for (let i = 0; i < nb; i++) d[(na + i) * s] = 1;
      else throw Error('slotmat.pair：第二塊缺少 ' + name);
      out.setAttribute(name, new T.BufferAttribute(d, s));
    });
    const k = new Float32Array(na + nb); k.fill(1, na);
    out.setAttribute('aK', new T.BufferAttribute(k, 1));
    const ia = a.index, ib = b.index, ca = ia ? ia.count : na, cb = ib ? ib.count : nb, ix = new Uint32Array(ca + cb);
    for (let i = 0; i < ca; i++) ix[i] = ia ? ia.getX(i) : i;
    for (let i = 0; i < cb; i++) ix[ca + i] = na + (ib ? ib.getX(i) : i);
    out.setIndex(new T.BufferAttribute(ix, 1));
    return out;
  };

  /* ---------- SDF 怪物：身體（aK = 0）+ 半透明的薄片（aK = 1） ----------
   * 同一次繪製裡三角形照順序畫：身體在前、薄片在後，薄片就能疊在身體上。整隻改用「預乘 alpha」混合，身體輸出 alpha = 1 = 完全蓋掉。
   * 混合的東西排在不透明的場景之後畫。renderOrder 3.5 = 在地面的魔法陣、血跡（1～3）之後，薄片才不會擋掉它們；在火焰、粒子、光束（5 以上）之前，它們才能照舊蓋在牠上面。
   * 薄片會寫進深度，所以牠後面的粒子會被擋掉一點；拆開畫才不會，但要多一次繪製。
   * o = { key, uniforms, head（全域宣告）, color, rough, metal, out（最後要自己寫 gl_FragColor，預乘 alpha）, env（環境反射強度）, lift（深度往鏡頭拉近幾公尺，貼花用） }
   * 薄片不投影，也不受溶解、調色、石化影響 —— 跟原本各自獨立的材質一樣 */
  S.over = function (inst, o) {
    const mat = inst.mats[0], depth = inst.mesh.customDepthMaterial, base = mat.onBeforeCompile, key = mat.customProgramCacheKey(), dBase = depth.onBeforeCompile, dKey = depth.customProgramCacheKey();
    const swap = (src, a, b) => { if (src.indexOf(a) < 0) throw Error('slotmat.over：找不到 ' + a); return src.replace(a, () => b); };
    mat.transparent = true; mat.depthWrite = true;
    mat.blending = T.CustomBlending; mat.blendEquation = T.AddEquation; mat.blendSrc = T.OneFactor; mat.blendDst = T.OneMinusSrcAlphaFactor;
    inst.mesh.renderOrder = S.ORDER;
    mat.uniforms = o.uniforms;                                // perf.warm 從這裡找到要先上傳的貼圖
    mat.customProgramCacheKey = () => key + '|over-' + o.key;
    mat.onBeforeCompile = function (sh, r) {
      Object.assign(sh.uniforms, o.uniforms);
      sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', '#include <common>\nattribute float aK;\nvarying float vK;'), '#include <begin_vertex>', '#include <begin_vertex>\nvK = aK;');
      if (o.lift) sh.vertexShader = swap(sh.vertexShader, '#include <project_vertex>', `#include <project_vertex>\nvec4 lp = projectionMatrix * (mvPosition + vec4(0.0, 0.0, aK * ${o.lift.toFixed(4)}, 0.0));\ngl_Position.z = lp.z * gl_Position.w / lp.w;`);
      let f = swap(sh.fragmentShader, '#include <common>', `#include <common>\n#define THIN (vK > 0.5)\nvarying float vK;\n${o.head || ''}`);
      f = swap(f, '#include <color_fragment>', `if (THIN) {\n${o.color}\n} else {\n#include <color_fragment>\n}`);
      f = swap(f, '#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nif (THIN) { roughnessFactor = ${o.rough}; metalnessFactor = ${o.metal}; }`);
      ['clipping_planes_fragment', 'normal_fragment_maps', 'emissivemap_fragment', 'aomap_fragment'].forEach(n => { f = swap(f, `#include <${n}>`, `if (!THIN) {\n#include <${n}>\n}`); });
      f = swap(f, '#include <output_fragment>', `if (THIN) {\n${o.out}\nreturn;\n}\n#include <output_fragment>`);
      if (o.env !== undefined) f = swap(f, '#include <envmap_physical_pars_fragment>', T.ShaderChunk.envmap_physical_pars_fragment.replace(/envMapIntensity/g, `(vK > 0.5 ? ${o.env.toFixed(3)} : envMapIntensity)`));
      sh.fragmentShader = f;
      base.call(mat, sh, r);
    };
    depth.customProgramCacheKey = () => dKey + '|over';
    depth.onBeforeCompile = function (sh, r) {
      dBase.call(depth, sh, r);
      sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', '#include <common>\nattribute float aK;'), '#include <project_vertex>', '#include <project_vertex>\nif (aK > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
    };
    return inst;
  };
})();
