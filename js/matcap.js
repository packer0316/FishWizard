/* 角色的光影：全部改查「光球圖」（matcap），不再對每個像素計算燈光。網址加 ?matcap=0 就整個關掉，回到原本逐像素計算的畫法（對照用）。
 *
 *   光球圖   對著一顆球拍下現在這個場景的光（月光、天光、環境反射、角色光、正面補光），角色身上每一點照法線的方向去查。
 *            一張 256 × 256，全部的怪物與主角共用。換場景、換燈光、鏡頭轉了方向才重拍一次，平常不花時間，新場景也不用另外做圖。
 *            橫的四格是材質：霧面、亮面、鐵、黃金；直的四格是角色光的強度（主角沒有角色光；家精、狼人等比較強）
 *   法線圖   只有大隻的有：古龍、九頭蛇、鷹嘴獸、守財奴、山丘巨人
 *   鍊子     鷹嘴獸的金鍊、金幣、珍珠是即時算的（貼圖放不下那麼細的環扣），而且那條窄帶子永遠轉過來面向鏡頭
 *   表演燈   （火光、法術光、命中光）和角色自己帶的燈（提燈、綠心、主角的暖火光）在頂點上算，沒亮的時候跳過
 *
 * 雕塑怪（書、妖精、灰林鴞、寶箱、巨人、古龍、九頭蛇、鷹嘴獸）：花紋原本是每個像素即時算的，由 tools/matcap 畫成貼圖（assets/pack_matcap.js），
 *            模型載入後換成有貼圖座標的版本。改過這些怪物的外形或花紋要重跑那支，不然會自動退回原本的畫法，並在主控台提醒。
 * GLB 怪物與主角：貼圖照舊，只把算光的那一段換掉。
 *
 *   邊緣光   也畫在光球圖裡（下面的 MOOD）：每個場景一組，背光、側光各一種顏色，再加一點色調。所有怪物共用，畫怪物的時候不用另外算；
 *            主角、大獎道具用的是最下面那一列，沒有邊緣光；第一人稱的手自己加（js/propcap.js 的 rim、js/darts.js 的 DartHand）。
 *            網址加 ?rim=0 回到沒有場景邊緣光的樣子（對照用）
 *
 * 身上不再接影子（地上的影子照舊）。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, M = SG.mcap = { on: SG.qs.get('matcap') !== '0' };
  /* 模型的指紋：外形改過就對不上 */
  M.print = function (g) { const p = g.attributes.position.array, I = g.index.array; let h = p.length * 31 + I.length; for (let i = 0; i < p.length; i += 7) h = (h * 33 + Math.round(p[i] * 2000)) | 0; for (let i = 0; i < I.length; i += 11) h = (h * 33 + I[i]) | 0; return h >>> 0; };
  if (!M.on) return;

  /* ==================== 每個場景的邊緣光 ==================== */
  /* tone = 身上整體的色調（紅、綠、藍的倍率）；back = 背光（月亮、夕陽、霧光）、side = 側光（火把、路燈）：[顏色, 亮度, 光從哪裡來 x 右 y 上 z 前]。
   * 光在怪物背後（z 是負的），邊緣才會亮；兩邊的顏色一冷一暖，輪廓才立體。M.rim = 全部一起調亮調暗（開發面板的「邊緣光」） */
  const MOOD = M.MOOD = {
    castle:   { tone: [1.05, 0.96, 0.87], back: [0x4f86ff, 1.05, [-0.55, 0.60, -0.60]], side: [0xff7020, 0.80, [0.90, -0.10, -0.40]] },
    square:   { tone: [1.05, 1.02, 0.94], back: [0xffd88a, 1.15, [-0.70, 0.65, -0.30]], side: [0x6fb8ff, 0.65, [0.85, 0.30, -0.45]] },
    shrine:   { tone: [0.76, 0.94, 1.22], back: [0x58b4ff, 0.85, [-0.45, 0.65, -0.60]], side: [0xff5fae, 0.60, [0.90, 0.05, -0.40]] },
    hall:     { tone: [1.10, 0.97, 0.80], back: [0xff7a22, 0.80, [0.45, 0.35, -0.80]], side: [0x4f78ff, 0.50, [-0.90, 0.30, -0.30]] },
    veilmoor: { tone: [0.93, 0.86, 1.16], back: [0x9a48ff, 1.00, [-0.45, 0.60, -0.65]], side: [0x3cffa8, 0.40, [0.90, -0.15, -0.40]] },
    library:  { tone: [1.08, 1.00, 0.82], back: [0xffc258, 1.05, [0.30, 0.65, -0.70]], side: [0xff7a30, 0.50, [-0.90, 0.10, -0.40]] },
    street:   { tone: [0.82, 1.05, 1.00], back: [0x30f0c0, 0.65, [-0.35, 0.55, -0.75]], side: [0xffa038, 0.65, [0.90, 0.15, -0.40]] },
    // 大獎的專屬場地。酒館：左後方是鏢靶的霓虹，右邊是壁燈與壁爐；石臺：夕陽在左後方，右邊是冷的天光
    pub:      { tone: [1, 1, 1], back: [0x2aa8ff, 0.90, [-0.80, 0.45, -0.40]], side: [0xff3a86, 0.75, [0.90, 0.10, -0.40]] },
    duel:     { tone: [1, 1, 1], back: [0xff9a3c, 1.00, [-0.50, 0.55, -0.65]], side: [0x5a9cff, 0.55, [0.90, 0.10, -0.40]] }
  };
  M.rim = SG.qs.get('rim') === '0' ? 0 : 1;
  /* 頭像沒有自己的一組：四周一圈淡淡的冷光，跟以前一樣 */
  const PLAIN = { tone: [1, 1, 1], back: [0x5c688a, 0.2, [0, 0, 0]], side: [0, 0, [0, 0, 0]] };
  const mood = () => M.rim > 0 && MOOD[SG.duel && SG.duel.on ? 'duel' : SG.cmat.place] || PLAIN;
  const RU = { uTone: { value: new T.Vector3() }, uRimL: { value: [new T.Vector3(), new T.Vector3()] }, uRimC: { value: [new T.Vector3(), new T.Vector3()] }, uRimK: { value: 1 } };      // 光球圖與第一人稱的手（js/propcap.js）共用
  /* 球上每一點的邊緣光。N = 法線（鏡頭座標）。L = 光的方向；全是 0 = 不分方向的一圈 */
  const RIM = `
uniform vec3 uTone, uRimL[2], uRimC[2];
vec3 rimAt(vec3 N) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec3 L = uRimL[i];
    if (dot(L, L) < 0.01) { s += uRimC[i] * min(pow(1.0 - N.z, 3.0), 0.30) / 0.30; continue; }
    float at = smoothstep(0.05, 0.85, dot(N.xy, L.xy) + 0.5 * max(0.0, -L.z));                    // 光在正後方時整圈都亮，偏一邊就只亮那一邊
    s += uRimC[i] * at * (0.9 * (1.0 - smoothstep(0.02, 0.50, N.z)) + 0.1 * (1.0 - N.z));      // 最亮的邊有一段寬度：只剩一個像素寬的話，一動就會閃
  }
  return s;
}
`;

  /* ==================== 光球圖 ==================== */
  const CELL = 64, COLS = [[0.8, 0], [0.35, 0], [0.5, 1], [0.28, 1]], ROWS = [0, 1, 1.3, 2.25];      // 直的：粗糙、金屬；橫的：角色光的倍率（cmat.js 的 uCharK）
  const rowOf = k => { let b = 0; ROWS.forEach((v, i) => { if (Math.abs(v - k) < Math.abs(ROWS[b] - k)) b = i; }); return b; };
  const ball = new T.WebGLRenderTarget(CELL * COLS.length, CELL * ROWS.length, { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
  const U = {
    uMcap: { value: ball.texture }, uMcStage: { value: 0 },
    uMcSun: { value: new T.Vector3() }, uMcSunC: { value: new T.Vector3() },                                                                      // 月光（太陽）的方向與顏色：只有古龍的翼膜透光用
    uMcAt: { value: Array.from({ length: 5 }, () => new T.Vector4()) }, uMcLamp: { value: Array.from({ length: 5 }, () => new T.Vector3()) }      // 表演燈：鏡頭座標與照射範圍、顏色 × 亮度
  };

  let studio = null;
  function build() {
    const scene = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sun = new T.DirectionalLight(), fill = new T.DirectionalLight(), sky = new T.HemisphereLight();
    scene.add(sun, sun.target, fill, fill.target, sky);
    ROWS.forEach(function (k, row) {
      const g = new T.BufferGeometry(), pos = [], ball = [], kind = [], idx = [];
      COLS.forEach((c, i) => {
        [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(p => { pos.push((i + p[0]) / 2 - 1, (row + p[1]) / 2 - 1, 0); ball.push((p[0] * 2 - 1) / 0.96, (p[1] * 2 - 1) / 0.96); kind.push(c[0], c[1]); });
        idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('aBall', new T.Float32BufferAttribute(ball, 2)); g.setAttribute('aKind', new T.Float32BufferAttribute(kind, 2)); g.setIndex(idx);
      const m = new T.MeshStandardMaterial({ depthTest: false, depthWrite: false, fog: false }), u = {
        uTone: RU.uTone, uRimL: RU.uRimL, uRimC: RU.uRimC, uCharK: { value: k }, uStone: { value: 0 }, uHit: { value: new T.Vector4() }, uTint: { value: new T.Vector4(1, 1, 1, 0) }, uRim: { value: new T.Vector4(0, 0, 0, 3) } };
      m.customProgramCacheKey = () => 'mcap-ball';
      m.onBeforeCompile = function (sh) {
        SG.cmat.importedPBR(sh, u);
        const e = sh.vertexShader.lastIndexOf('}');
        sh.vertexShader = 'attribute vec2 aBall, aKind; varying vec2 vBall, vKind;\n' + sh.vertexShader.slice(0, e) + 'vBall = aBall; vKind = aKind; gl_Position = vec4(position.xy, 0.0, 1.0);\n}';
        let f = sh.fragmentShader;
        f = put(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = vKind.x;');
        f = put(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vKind.y;');
        f = put(f, '#include <normal_fragment_begin>', 'float faceDirection = 1.0, br = dot(vBall, vBall); vec3 normal = br < 1.0 ? vec3(vBall, sqrt(1.0 - br)) : vec3(vBall * inversesqrt(br), 0.0), geometryNormal = normal;');
        f = f.replace(SMOOTH, '');
        // 霧面、亮面：顏色 = 漫射（底色 1）、透明度 = 反光；金屬：整個都是反光
        // 邊緣光算在反光那一份（底色再暗也看得到）。反光只存得下亮度，顏色靠漫射帶：所以漫射的色相要往邊緣光靠
        f = put(f, '#include <dithering_fragment>', `
  const vec3 W = vec3(0.3, 0.6, 0.1);
  vec3 dif = totalDiffuse, spc = totalSpecular, rim = vec3(0.0);
  if (uCharK > 0.0) { dif *= uTone; spc *= uTone; rim = rimAt(normal); }
  if (vKind.y > 0.5) gl_FragColor = vec4(dif + spc + rim * 1.3, 0.0);
  else {
    float ld = max(dot(dif, W), 0.0001); vec3 add = dif * (dot(spc, W) / ld) + rim, hue = dif * 0.25 + add;
    gl_FragColor = vec4(hue * ((ld + 0.5 * dot(rim, W)) / max(dot(hue, W), 0.0001)), dot(add, W));
  }`);
        sh.fragmentShader = 'varying vec2 vBall, vKind;\n' + RIM + f;
      };
      const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh);
    });
    return { scene, cam, sun, fill, sky };
  }
  const put = (src, a, b) => { if (src.indexOf(a) < 0) throw Error('matcap：著色器少了 ' + a); return src.replace(a, () => b); };
  const SMOOTH = /\{\s*vec3 aaX = dFdx\(normal\)[\s\S]*?roughnessFactor = sqrt[^;]*;\s*\}/;      // cmat.js 的 F_AA：高光抗鋸齒，查圖用不到

  const now = new Float32Array(48), was = new Float32Array(48).fill(-99), V = new T.Vector3();
  let env = null;
  /* 每一幀畫之前：表演燈換成鏡頭座標；光有變才重拍 */
  M.update = function (cam) {
    const e = SG.env;
    if (!e || !e.moon) return;
    let i = 0, sum = 0;
    [e.spellLight, e.hitLight, e.torchLights[0].L, e.torchLights[1].L, e.torchLights[2].L].forEach(function (l, j) {
      const k = l.visible ? l.intensity : 0;
      sum += k; if (!k) { U.uMcLamp.value[j].set(0, 0, 0); return; }
      V.copy(l.position).applyMatrix4(cam.matrixWorldInverse);
      U.uMcAt.value[j].set(V.x, V.y, V.z, l.distance || 1000); U.uMcLamp.value[j].set(l.color.r, l.color.g, l.color.b).multiplyScalar(k / Math.PI);
    });
    U.uMcStage.value = sum;
    const light = (l, k) => { now[i++] = l.r * k; now[i++] = l.g * k; now[i++] = l.b * k; }, c = SG.cmat.charLight();
    [e.moon, e.fill].forEach(l => { light(l.color, l.visible ? l.intensity : 0); V.copy(l.position).sub(l.target.position).normalize(); now[i++] = V.x; now[i++] = V.y; now[i++] = V.z; });
    V.copy(e.moon.position).sub(e.moon.target.position).transformDirection(cam.matrixWorldInverse); U.uMcSun.value.copy(V); U.uMcSunC.value.set(now[0], now[1], now[2]);
    light(e.hemi.color, e.hemi.intensity); light(e.hemi.groundColor, e.hemi.intensity);
    [c.uCharKey, c.uCharAmb, c.uCharFill].forEach(u => { const v = u.value; now[i++] = v.x * v.w; now[i++] = v.y * v.w; now[i++] = v.z * v.w; });
    now[i++] = cam.quaternion.x; now[i++] = cam.quaternion.y; now[i++] = cam.quaternion.z; now[i++] = cam.quaternion.w;
    const md = mood(); now[i++] = M.rim * 9; [md.tone, [md.back[1], md.side[1]], [md.back[0] / 4e6, md.side[0] / 4e6]].forEach(a => a.forEach(v => { now[i++] = v; }));
    let same = env === SG.gfx.scene.environment;
    for (let j = 0; same && j < i; j++) same = Math.abs(now[j] - was[j]) < 0.015 + 0.02 * Math.abs(was[j]);
    if (same) return;
    M.shoot(e, SG.gfx.scene.environment, cam);
    if (SG.gfx.renderer.collect) return;                      // 載入時的空跑只是為了編譯著色器，還沒真的畫出來
    was.set(now); env = SG.gfx.scene.environment;
  };
  M.shots = 0; M.ball = ball;
  /* 拍一張：e = 燈（同 SG.env 的格式）。別的地方也會借去拍（js/portraits.js 的頭像打光不同），所以拍完都當作過期，下一幀 update 會照場景重拍 */
  M.shoot = function (e, map, cam) {
    const s = studio || (studio = build()), R = SG.gfx.renderer, rt = R.getRenderTarget();
    env = null;
    [[s.sun, e.moon], [s.fill, e.fill]].forEach(p => { const on = p[1] && p[1].visible; p[0].intensity = on ? p[1].intensity : 0; if (on) { p[0].color.copy(p[1].color); p[0].position.copy(p[1].position); p[0].target.position.copy(p[1].target.position); } });
    s.sky.color.copy(e.hemi.color); s.sky.groundColor.copy(e.hemi.groundColor); s.sky.intensity = e.hemi.intensity;
    s.scene.environment = map; s.cam.quaternion.copy(cam.quaternion);
    const md = mood(), rL = RU.uRimL.value, rC = RU.uRimC.value; RU.uTone.value.fromArray(md.tone); RU.uRimK.value = md === PLAIN ? 0 : M.rim;
    [md.back, md.side].forEach((r, j) => { rC[j].fromArray(SG.lin(r[0])).multiplyScalar(r[1] * (md === PLAIN ? 1 : M.rim)); rL[j].fromArray(r[2]); if (rL[j].lengthSq() > 0) rL[j].transformDirection(cam.matrixWorldInverse); });
    R.setRenderTarget(ball); R.render(s.scene, s.cam); R.setRenderTarget(rt);
    M.shots++;
  };

  /* ==================== 共用的著色器 ==================== */
  const LIGHT = `
uniform sampler2D uMcap;
uniform vec2 uMc;                          // 第幾列、亮度
varying vec3 vLamp;
/* 底色、粗糙、金屬、反光倍率、法線、看過去的方向 → 顏色 */
vec3 mcap(vec3 base, float rough, float metal, float spec, float row, vec3 N, vec3 V) {
  vec3 x = normalize(vec3(V.z, 0.0, -V.x)), y = cross(V, x);
  vec2 at = vec2(dot(x, N), dot(y, N)), w = fwidth(at);
  vec2 q = at * (0.48 - 0.24 * min(row, 1.0) * smoothstep(0.25, 0.65, w.x + w.y)) + vec2(0.5, 0.5 + row);      // 毛束、爪子的窄縫一個像素內就轉彎，剛好掃到最亮的邊緣光，一動就閃：往球的中間靠（主角、道具沒有邊緣光，不動）
  float k = clamp((0.8 - rough) / 0.45, 0.0, 1.0);                                     // 三次方：照反光最亮處的實際亮度混，直接混會亮好幾倍
  vec4 s = mix(texture2D(uMcap, q * 0.25), texture2D(uMcap, vec2(q.x + 1.0, q.y) * 0.25), k * k * k);
  if (rough < 0.28) s.a = mix(s.a, 0.25 * s.a + 0.8 * smoothstep(0.13, 0.05, length(at - vec2(0.08, 0.20))), clamp((0.28 - rough) / 0.06, 0.0, 1.0));      // 眼睛那麼滑的：一個小亮點
  vec3 c = s.rgb * (base + spec * s.a / max(dot(s.rgb, vec3(0.3, 0.6, 0.1)), 0.001));
#ifdef MC_BOX                             // 鐵件的粗糙度逐格不同：鐵、黃金兩格之間要漸變，不能一刀切
  if (metal > 0.02) c = mix(c, base * mix(texture2D(uMcap, vec2(q.x + 2.0, q.y) * 0.25).rgb, texture2D(uMcap, vec2(q.x + 3.0, q.y) * 0.25).rgb, smoothstep(0.55, 0.28, rough)), metal);
#else
  if (metal > 0.02) c = mix(c, base * texture2D(uMcap, vec2(q.x + (rough < 0.4 ? 3.0 : 2.0), q.y) * 0.25).rgb, metal);
#endif
#ifdef MC_BOX
  return c * uMc.y + base * vLamp * (1.0 - 0.55 * metal);      // 鐵件不該整片被表演燈照白
#else
  return c * uMc.y + base * vLamp;
#endif
}
`;
  const LAMP = `
uniform float uMcStage;
uniform vec4 uMcAt[5];
uniform vec3 uMcLamp[5];
varying vec3 vLamp;
vec3 lamps(vec3 p, vec3 n) {
  vec3 s = vec3(0.0);
  if (uMcStage > 0.0) for (int i = 0; i < 5; i++) {
    vec3 d = uMcAt[i].xyz - p; float r = max(dot(d, d), 0.01), k = r / (uMcAt[i].w * uMcAt[i].w), f = clamp(1.0 - k * k, 0.0, 1.0);
    s += uMcLamp[i] * (max(dot(n, d) * inversesqrt(r), 0.0) * f * f / r);
  }
  return s;
}
`;
  const row = k => { const r = rowOf(k); return { value: new T.Vector2(r, k > 0 ? 1 + (k - ROWS[r]) * 0.7 : 1) }; };

  /* ==================== GLB 怪物、主角 ==================== */
  // 角色自己帶的燈：[認得出來的 uniform, 原本逐像素的那一段, 頂點上改成（鏡頭座標的位置, 範圍², 顏色）]
  const OWN = [
    ['uLanternPos', /vec3 wrRay[\s\S]*?\(1\.-uStone\);/, '(viewMatrix * vec4(uLanternPos, 1.0)).xyz, 0.33 * uScale * uScale, vec3(0.023, 0.17, 0.245) * uLanternPower', 'uniform vec3 uLanternPos; uniform float uLanternPower;'],
    ['uGlowPos', /vec3 trRay[\s\S]*?\(1\.-uStone\);/, '(viewMatrix * vec4(uGlowPos, 1.0)).xyz, 0.78 * uScale * uScale, vec3(0.092, 0.285, 0.028) * uGlowPower', 'uniform vec3 uGlowPos; uniform float uGlowPower;'],
    ['uFlameWorld', /vec3 rayToFire[\s\S]*?\(1\.-uStone\);/, '(viewMatrix * uFlameWorld[3]).xyz, 0.22 * uScale * uScale, vec3(0.76, 0.29, 0.07) * uFire', 'uniform mat4 uFlameWorld; uniform float uFire;']
  ];
  function glb(mat, u) {
    const base = mat.onBeforeCompile, key = mat.customProgramCacheKey(), mc = row(u.uCharK.value);
    const lone = !mc.value.x;                                 // 主角：光球上沒有邊緣光，留著自己的輪廓光
    mat.customProgramCacheKey = () => key + '|mc' + (lone ? '1' : '');
    mat.onBeforeCompile = function (sh, r) {
      base.call(mat, sh, r);
      Object.assign(sh.uniforms, U, { uMc: mc });
      if (!lone) {
        sh.fragmentShader = sh.fragmentShader.replace(/float rimK = [\s\S]*?#endif/, '').replace('outgoingLight += uRim.rgb * rimK;', '');
        if (/rimK/.test(sh.fragmentShader)) throw Error('matcap：輪廓光沒有拿乾淨');
      }
      let f = sh.fragmentShader, v = sh.vertexShader, own = '', ownHead = '';
      const a = f.indexOf('#include <lights_physical_fragment>'), z = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', b = f.indexOf(z);
      if (a < 0 || b < a) throw Error('matcap：找不到算光的那一段');
      const ao = f.indexOf('vec4 sC, sP, sE, sL;') >= 0 ? 'if (sP.z > 0.0) mcC *= (sORM.r - 1.0) * sP.z + 1.0;' : '';
      f = f.slice(0, a) + `
#ifdef EDGE_CLEAN
  float edgeSoft = 1.0 - smoothstep(0.25, 0.70, length(fwidth(geometryNormal)));
#endif
vec3 mcC = mcap(diffuseColor.rgb, roughnessFactor, metalnessFactor, 1.0, uMc.x, normal, normalize(vViewPosition)); ${ao}
vec3 outgoingLight = mcC + totalEmissiveRadiance;` + f.slice(b + z.length);
      f = f.replace(SMOOTH, '');
      OWN.forEach(o => {
        if (!sh.uniforms[o[0]]) return;
        if (!o[1].test(f)) throw Error('matcap：找不到角色自己的燈 ' + o[0]);
        f = f.replace(o[1], 'outgoingLight += vOwn * sqrt(max(vec3(0.004), diffuseColor.rgb)) * (1.0 - uStone);');
        f = 'varying vec3 vOwn;\n' + f; ownHead = o[3] + (/uniform float[^;]*uScale/.test(v) ? '' : ' uniform float uScale;') + '\nvarying vec3 vOwn;\nvec3 own(vec3 p, vec3 n, vec3 at, float far, vec3 c) { vec3 d = at - p; float r = max(dot(d, d), 0.00001), k = max(0.0, 1.0 - r / max(far, 0.001)); return c * (max(dot(n, d) * inversesqrt(r), 0.0) * k * k); }\n';
        own = `vOwn = own(mvPosition.xyz, mcN, ${o[2]});`;
      });
      if (sh.uniforms.uWarmAt) {                              // 主角的暖火光（wizard.js 的 WARM）
        ownHead = 'uniform vec4 uWarmAt;\n';
        own = 'if (uWarmAt.w > 0.0) { vec3 d = (viewMatrix * vec4(uWarmAt.xyz, 1.0)).xyz - mvPosition.xyz; float r = dot(d, d); vLamp += vec3(1.0, 0.54, 0.23) * (0.3183 * uWarmAt.w * max(dot(mcN, d) * inversesqrt(r), 0.0) / max(r, 0.2)); }';
      }
      const off = '#undef USE_SHADOWMAP\n#undef USE_ENVMAP\n#undef USE_TRANSMISSION\n';
      ['bsdfs', 'cube_uv_reflection_fragment', 'envmap_common_pars_fragment', 'envmap_physical_pars_fragment', 'lights_pars_begin', 'lights_physical_pars_fragment', 'transmission_pars_fragment', 'shadowmap_pars_fragment', 'iridescence_fragment', 'clearcoat_pars_fragment', 'iridescence_pars_fragment'].forEach(n => { f = f.replace('#include <' + n + '>', ''); });
      sh.fragmentShader = off + LIGHT + f;
      sh.vertexShader = off + LAMP + ownHead + put(v, '#include <project_vertex>', `#include <project_vertex>
vec3 mcN = normalize(transformedNormal);${/attribute float aSlot;/.test(v) ? '\nif ((int(aSlot + 0.5) & 1) == 1) mcN = -mcN;' : ''}
vLamp = lamps(mvPosition.xyz, mcN); ${own}`);
    };
  }

  /* ==================== 雕塑怪 ==================== */
  const VS = `
#include <common>
#include <skinning_pars_vertex>
#include <fog_pars_vertex>
attribute vec4 aMc;
varying vec2 vUv2;
varying vec4 vMc;
varying vec3 vNormal, vViewPosition, vRest;
#ifdef MC_LIVE
attribute vec4 aLive;
varying vec4 vLive;
varying vec4 vElb;
/* 手肘的皺褶（胖小丑的袖子）：從上臂、前臂兩根骨頭算出彎了多少、往哪一邊彎。內側上下各擠出一坨、正中間陷下去，兩側往外撐；摺線是像素上畫的 */
const vec3 EA = vec3(0.74104, -0.67094, 0.02003), EF = vec3(0.70219, -0.70219, 0.12038), ED = vec3(0.72363, -0.68855, 0.07040), EP = vec3(0.57954, 1.16359, -0.00839);
float elbowBulge(float s, float co) { float a = abs(s), i = smoothstep(-0.5, 0.9, co); return 0.034 * i * exp(-pow((a - 0.064) / 0.034, 2.0)) - 0.018 * i * exp(-pow(s / 0.020, 2.0)) + 0.018 * (1.0 - co * co) * exp(-pow(s / 0.060, 2.0)); }
#endif
#ifdef MC_EYE
attribute vec4 aEye;
varying vec4 vEye;
#endif
#ifdef MC_PLEAT
uniform vec3 uMcSun, uMcSunC;
varying vec3 vBack;
#endif
${LAMP}
void main() {
  vec3 objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
#ifdef MC_LIVE
  vElb = vec4(0.0);
  if (aLive.z > 0.5 && abs(aLive.w) < 0.1) {
    vec3 f = vec3(position.x < 0.0 ? -1.0 : 1.0, 1.0, 1.0), A = EA * f, F = EF * f, D = ED * f, q = position - EP * f; mat3 X = mat3(boneMatX), Y = mat3(boneMatY);
    vec3 u = normalize(X * A), v = normalize(Y * F); float s = aLive.y * 0.4, k = smoothstep(0.35, 1.75, acos(clamp(dot(u, v), -1.0, 1.0)));
    if (k > 0.002) {
      vec3 c1 = v * X, c2 = -u * Y; c1 -= A * dot(c1, A); c2 -= F * dot(c2, F); q -= D * dot(q, D);
      vElb = vec4(k, s, dot(normalize(q), normalize(mix(normalize(c1), normalize(c2), smoothstep(-0.05, 0.05, s)))), 0.0);
    }
  }
#endif
#ifdef MC_PLEAT
  { mat3 pm = mat3(skinMatrix); objectNormal = mat3(cross(pm[1], pm[2]), cross(pm[2], pm[0]), cross(pm[0], pm[1])) * normal; }
#endif
  vNormal = normalize(normalMatrix * objectNormal);
  vec3 transformed = position;
#ifdef MC_LIVE
  if (vElb.x > 0.0) transformed += normal * (vElb.x * elbowBulge(vElb.y, vElb.z));
#endif
  #include <skinning_vertex>
  #include <project_vertex>
#ifdef MC_LIFT
  vec4 lp = projectionMatrix * (mvPosition + vec4(0.0, 0.0, step(0.5, aMc.w) * MC_LIFT, 0.0)); gl_Position.z = lp.z * gl_Position.w / lp.w;
#endif
#ifdef MC_EYE                             // 鍊子：aEye.xyz = 往旁邊的方向、w = 半寬 × 10。先收回中線，再朝鏡頭攤開
  if (abs(aEye.w) > 0.02 && abs(aEye.w) < 0.6) {
    vec3 so = (modelViewMatrix * (skinMatrix * vec4(aEye.xyz, 0.0))).xyz * (aEye.w * 0.1), ct = mvPosition.xyz - so, tg = cross((modelViewMatrix * vec4(objectNormal, 0.0)).xyz, so), sd = cross(tg, -ct);
    mvPosition.xyz = ct + sd * (length(so) / max(length(sd), 1e-6)); gl_Position = projectionMatrix * mvPosition; vNormal = normalize(cross(sd, tg));
  }
#endif
  vViewPosition = -mvPosition.xyz; vRest = position; vUv2 = uv; vMc = aMc;
#ifdef MC_LIVE
  vLive = aLive;
#endif
#ifdef MC_EYE
  vEye = aEye;
#endif
  vLamp = lamps(mvPosition.xyz, vNormal);
#ifdef MC_PLEAT
  vBack = uMcSunC * (0.8 * max(0.0, -dot(vNormal, uMcSun)) + 0.7 * pow(max(0.0, dot(normalize(mvPosition.xyz), uMcSun)), 6.0));      // 光打在翼膜的背面，從這一面透出來
#endif
  #include <fog_vertex>
}`;
  const FS = (head, thin, eye, live, gold, pearl, dragon) => `
#include <common>
#include <fog_pars_fragment>
varying vec2 vUv2;
varying vec4 vMc;                          // 粗糙、金屬、反光倍率、旗標
varying vec3 vNormal, vViewPosition, vRest;
uniform sampler2D uMap, uNoiseT;
uniform vec4 uHit, uDiss, uTint;
uniform float uStone, uGlowK;
#ifdef MC_NMAP
uniform sampler2D uNmap;
#endif
#ifdef MC_EMBER
uniform float uGlow, uEye;
varying vec3 vBack;
${dragon}
#endif
#ifdef MC_EYE
varying vec4 vEye;
uniform vec4 uFx, uEyeL, uEyeR, uEyeS, uEyeT;
float nz(vec2 p){ return texture2D(uNoiseT, p).r; }
float fade(float px, float a, float b){ return 1.0 - smoothstep(a, b, px); }
#endif
#ifdef MC_LIVE                            // 胖小丑：頭髮、眼睛、荷葉邊即時算，近看才利
varying vec4 vElb;                        // 手肘：彎多少、離手肘多遠、朝內側多少
varying vec4 vLive;                       // 著色器要的座標、哪一種（0 查圖、0.25 髮根那一團、0.5 髮片、0.75 荷葉邊、1 眼睛，負的 = 左眼）
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float nz(vec2 p){ return texture2D(uNoiseT, p).r; }
#endif
${LIGHT}${head}
#ifdef MC_BOX
#define METAL metal
#else
#define METAL vMc.y
#endif
void main() {
  float ash = 1.0;
  if (uDiss.a > 0.0) {
    ash = texture2D(uNoiseT, vRest.xy * 0.9 + vRest.z * 0.37).r * 0.65 + texture2D(uNoiseT, vRest.zy * 2.1).g * 0.35 - (uDiss.a * 1.15 - 0.08);
    if (ash < 0.0) discard;
  }
  vec3 normal = normalize(vNormal), V = normalize(vViewPosition), totalEmissiveRadiance = vec3(0.0);
${thin}
#ifdef MC_LIVE
  float lk = abs(vLive.w); bool still = lk < 0.1 || abs(lk - 0.75) < 0.1; vec4 t = vec4(0.5);      // still = 查圖的部位
  if (still) t = texture2D(uMap, vUv2);
#else
  vec4 t = texture2D(uMap, vUv2);
#endif
  vec3 base = t.rgb;
  float rough = vMc.x, spec = vMc.z, row = uMc.x;
#ifdef MC_EYE
  float gem = floor(vMc.w * 3.0 + 0.5);    // 0 查圖、1 金鍊、2 金幣、3 珍珠
#else
  const float gem = 0.0;
#endif
#ifdef MC_CUT
  if (t.a < 0.5 && gem < 0.5) discard;
#elif defined(MC_LIVE)
  rough = t.a;                            // 紅鼻頭、嘴唇亮，白粉霧：逐格記
  if (still && vLive.x > 0.5) { float wf = 1.0 - smoothstep(0.0004, 0.0010, length(fwidth(vRest))); if (wf > 0.0) base *= 1.0 + 0.3 * wf * (nz(vec2((vRest.x + vRest.z) * 40.0 + vRest.y * 9.0, (vRest.y + vRest.x * 0.15) * 260.0)) - 0.5); }      // 布的織紋：貼圖放不下，近看才出現
#else
  float g = clamp((1.0 - t.a) / 0.6, 0.0, 1.0); g = g > 0.01 ? pow(g, 2.2) : 0.0;
  totalEmissiveRadiance = base * (g * uGlowK);
#endif
#ifdef MC_BOX                             // 寶箱：木箱那幾塊的透明度是金屬，不是自發光
  float wood = step(0.5, vMc.w), metal = mix(vMc.y, clamp((t.a - 0.25) / 0.75, 0.0, 1.0), wood);
  totalEmissiveRadiance *= (1.0 - wood) * (1.0 - vMc.y);
#endif
#ifdef MC_EMBER
  float wing = vMc.z * (1.0 - vMc.w);      // 透明度在翼膜上 = 多透光；在眼睛、口腔 = 自發光；其他地方 = 腹甲的縫，噴火時才亮
  spec = 1.0 - 0.6 * wing;
  totalEmissiveRadiance = totalEmissiveRadiance * vMc.w * mix(1.0, uGlow, vMc.z) + vec3(1.0, 0.27, 0.035) * (g * 0.55 * max(0.0, uGlow - 1.1) * (1.0 - vMc.w) * (1.0 - vMc.z)) + vBack * MC_BLOOD * (0.13 * g * wing);
  { vec3 ec, ee; float aa = length(fwidth(vRest)); vec2 ey = dragonEye(vRest, aa, uNoiseT, ec, ee); base = mix(base, ec * 0.5, ey.x); totalEmissiveRadiance = totalEmissiveRadiance * (1.0 - ey.x) + ee * uEye; rough = mix(rough, 0.2, ey.x); }      // 眼睛（公式在 dragon.js 的 EYE_GLSL）
#endif
#ifdef MC_NMAP
#ifdef MC_BOX
  vec4 nt = texture2D(uNmap, vUv2); rough = nt.a;      // 標準的藍色法線圖，透明度 = 粗糙度（tools/matcap/fine.js）
#else
  vec3 nt = texture2D(uNmap, vUv2).xyz;
#endif
#if !defined(MC_EYE) && !defined(MC_BOX)
#ifdef MC_EMBER
  if (vMc.y < 0.5)                         // 古龍的金飾不變霧：超過 0.4 會換成鐵的光球
#endif
  rough = sqrt(sqrt(rough * rough * rough * rough + nt.z * nt.z));      // 太細、法線圖放不下的起伏 → 反光變霧
#endif
  {
    vec3 mapN = vec3(nt.xy * 2.0 - 1.0, 0.0); mapN.z = sqrt(max(0.04, 1.0 - dot(mapN.xy, mapN.xy)));
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vUv2), s1 = dFdy(vUv2);
    vec3 a = cross(q1, normal), b = cross(normal, q0), Tn = a * s0.x + b * s1.x, Bn = a * s0.y + b * s1.y;
    float d = max(dot(Tn, Tn), dot(Bn, Bn)), k = d == 0.0 ? 0.0 : inversesqrt(d);
    normal = normalize(Tn * (mapN.x * k) + Bn * (mapN.y * k) + normal * mapN.z);
  }
#endif
#ifdef MC_LIVE
  if (lk > 0.1) {
${live}
  } else if (vElb.x > 0.01) {              // 手肘的皺褶：摺線從彎進去的那一點放射出去，越靠內側越深；袖子被擠在一起，摺縫裡暗
    float d = (1.0 - vElb.z) * 0.066, s = vElb.y, r = length(vec2(s, d)), n = nz(vec2(vRest.z * 3.0 + vRest.x * 1.5, vRest.y * 3.0)) - 0.5, near = 1.0 - smoothstep(0.050, 0.175, r), an = atan(s, d + 0.012) * 3.2 + 1.5 * n + s * 20.0;
    float w = abs(sin(an)), w2 = abs(sin(an * 1.9 + 1.0)); w = 1.0 - (1.0 - w) * (1.0 - w); w2 = 1.0 - (1.0 - w2) * (1.0 - w2);
    float k = vElb.x * near * (0.35 + 0.65 * smoothstep(-0.8, 0.6, vElb.z)), a = abs(s), i = smoothstep(-0.5, 0.9, vElb.z);
    float H = k * (0.020 * w + 0.006 * w2) + vElb.x * (0.034 * i * exp(-pow((a - 0.064) / 0.034, 2.0)) - 0.018 * i * exp(-pow(s / 0.020, 2.0)) + 0.018 * (1.0 - vElb.z * vElb.z) * exp(-pow(s / 0.060, 2.0)));
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), r1 = cross(q1, normal), r2 = cross(normal, q0); float det = dot(q0, r1), sc = length(q0) / max(length(dFdx(vRest)), 1e-6); vec3 gr = sign(det) * sc * (dFdx(H) * r1 + dFdy(H) * r2);
    gr *= min(1.0, 1.1 * abs(det) / max(length(gr), 1e-9)); normal = normalize(abs(det) * normal - gr);
    base *= (1.0 - 0.62 * k * (1.0 - w) * (1.0 - w)) * (1.0 - 0.22 * k * (1.0 - w2)) * (1.0 - 0.60 * vElb.x * i * exp(-pow(s / 0.020, 2.0)) * exp(-pow(d / 0.06, 2.0)));
  }
#endif
#ifdef MC_EYE
  totalEmissiveRadiance = vec3(0.30, 0.56, 1.0) * (nt.z * uFx.x * (0.75 + 0.25 * sin(uFx.w * 31.0 + vRest.y * 9.0)) * mix(1.0, 0.22 + 1.15 * pow(0.5 + 0.5 * sin(abs(vRest.x) * 3.0 + uFx.w * 13.0), 3.0), smoothstep(0.45, 0.9, abs(vRest.x))));      // 聚雷：電光在哪裡，記在法線圖的藍色；一波一波從翅尖往身體流
  if (abs(vEye.w) > 0.5) {
    vec3 c = vec3(0.5), hpE = vec3(0.0); float gH = 0.0, hpR = 0.06, hpS = 0.8, T = uFx.w; vec4 vS = vec4(vEye.xyz, 4.0), vU = vec4(vEye.w, 0.0, 0.0, 0.0);
${eye}
    base = c; totalEmissiveRadiance = hpE; rough = max(hpR, 0.35); spec = hpS; normal = normalize(vNormal + V * 0.7);
  }
  if (gem > 0.5) {                         // 鍊子、金幣、珍珠
    vec3 c = vec3(0.5); float gH = 0.0, hpR = 0.3, hpM = 0.0, kd = 6.0 + gem; vec4 vS = vec4(gem > 1.5 && gem < 2.5 ? vUv2.x * 2.0 - 1.0 : vUv2.x, vUv2.y * 2.0 - 1.0, 0.0, 0.0);
    if (gem < 2.5) {
${gold}
    } else {
${pearl}
    }
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), N = normalize(vNormal), r1 = cross(q1, N), r2 = cross(N, q0); float det = dot(q0, r1); vec3 gr = sign(det) * (dFdx(gH) * r1 + dFdy(gH) * r2);
    gr *= min(1.0, 0.7 * abs(det) / max(length(gr), 1e-9)); normal = normalize(abs(det) * N - gr); base = c; rough = hpR; spec = 1.0; totalEmissiveRadiance = vec3(0.0);
  }
#endif
  base = mix(base, base * uTint.rgb, uTint.a);
  if (uStone > 0.0) base = mix(base, vec3(0.92, 0.96, 0.93) * (dot(base, vec3(0.3, 0.55, 0.15)) * 0.75 + 0.07), uStone);
  vec3 outgoingLight = mcap(base, mix(rough, 0.88, uStone), METAL * (1.0 - uStone), spec, row, normal, V) + totalEmissiveRadiance * (1.0 - uStone);
  float side = 1.0 - clamp(dot(normal, V), 0.0, 1.0);
  outgoingLight += uHit.rgb * (uHit.a * (0.35 + 0.65 * pow(side, 1.5)));
  if (uDiss.a > 0.0) outgoingLight += uDiss.rgb * (smoothstep(0.09, 0.0, ash) * 6.0 + smoothstep(0.25, 0.0, ash) * 0.8);
  gl_FragColor = vec4(outgoingLight, 1.0);
  #include <fog_fragment>
}`;

  const un = (s, A) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new A(u.buffer); };
  M.parts = { U, LIGHT, LAMP, SMOOTH, row, un, RIM, RU };      // 大獎道具也用同一套（js/propcap.js）
  function geometry(key, g) {
    const P = (window.ASSETS.mc || {})[key];
    if (!P || P.print !== M.print(g)) { console.warn('[matcap] ' + key + ' 的模型跟貼圖對不上，先用原本的畫法。請重跑 node tools/matcap'); return null; }
    const map = un(P.map, Uint16Array), n = map.length, A = g.attributes, out = new T.BufferGeometry(), at = name => A[name] ? A[name].array : null;
    const pick = (src, size, C, k) => { const d = new C(n * size); for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) d[i * size + j] = src[map[i] * size + j] * k; return d; };
    const set = (name, d, size, norm) => out.setAttribute(name, new T.BufferAttribute(d, size, norm)), col = at('color'), aM = at('aM'), aD = at('aD'), aK = at('aK'), aS = at('aS'), aU = at('aU');
    const nor = new Int8Array(n * 4), mc = un(P.vert, Uint8Array), uv = un(P.uv, Uint16Array), c01 = x => Math.max(0, Math.min(1, x));
    for (let i = 0; i < n; i++) {
      const v = map[i], flip = key === 'chest' && aD[v * 4 + 3] > 2.5 ? -127 : 127;                       // 木箱的背面：法線原本在著色器裡才反過來
      for (let j = 0; j < 3; j++) nor[i * 4 + j] = Math.round(A.normal.array[v * 3 + j] * flip);
      if (key === 'chest') mc[i * 4 + 3] = aD[v * 4 + 3] > 1.5 ? 255 : 0;
      if ((key === 'fairy' || key === 'book') && aK[v] > 0.5) {                                           // 翅膀、燙金：自己的公式要用的資料
        mc[i * 4 + 3] = 255;
        if (key === 'fairy') for (let j = 0; j < 3; j++) mc[i * 4 + j] = Math.round(c01(col[v * 3 + j]) * 255);
        else for (let j = 0; j < 2; j++) uv[i * 2 + j] = Math.round(c01(aM[v * 4 + j]) * 65535);
      }
    }
    set('position', pick(at('position'), 3, Float32Array, 1), 3); set('normal', nor, 4, true); set('uv', uv, 2, true); set('aMc', mc, 4, true);
    if (A.skinIndex) { set('skinIndex', pick(at('skinIndex'), 4, Uint8Array, 1), 4); set('skinWeight', pick(at('skinWeight'), 4, Uint16Array, 65535), 4, true); }
    if (key === 'clown') {      // 即時算的部位：座標＋哪一種；頂點顏色（遮蔽）放在旗標那一格
      const L = new Int16Array(n * 4), k = x => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
      for (let i = 0; i < n; i++) {
        const v = map[i], s = v * 4, id = Math.round(aS[s + 3]); mc[i * 4 + 3] = Math.round(c01(col[v * 3]) * 255);
        if (id === 8) { L[i * 4] = k(aS[s] / 2); L[i * 4 + 1] = k(aS[s + 1]); L[i * 4 + 2] = k(aS[s + 2]); L[i * 4 + 3] = k(aU[s] > 0.5 ? 0.5 : 0.25); }
        else if (id === 5) { const l = Math.hypot(aS[s], aS[s + 1], aS[s + 2]) || 1; for (let j = 0; j < 3; j++) L[i * 4 + j] = k(aS[s + j] / l); L[i * 4 + 3] = aU[s] < 0 ? -32767 : 32767; }
        else if (id === 11) { L[i * 4] = 32767; L[i * 4 + 1] = k(aS[s + 1]); L[i * 4 + 2] = k(aS[s + 2] / 4); L[i * 4 + 3] = k(0.75); }
        else if (id === 0 || id === 9) { L[i * 4] = 32767; if (id === 0 && aU[s + 3] > 0.5) { L[i * 4 + 1] = k(aU[s + 2] / 0.4); L[i * 4 + 2] = 32767; } }      // 布料：織紋；袖子另外記離手肘多遠
      }
      set('aLive', L, 4, true);
    }
    if (key === 'hippogriff') {
      const eye = new Int8Array(n * 4);
      for (let i = 0; i < n; i++) { const v = map[i] * 4; if (Math.round(aS[v + 3]) !== 4) continue; const l = Math.hypot(aS[v], aS[v + 1], aS[v + 2]) || 1; for (let j = 0; j < 3; j++) eye[i * 4 + j] = Math.round(aS[v + j] / l * 127); eye[i * 4 + 3] = aU[v] < 0 ? -127 : 127; }
      for (let i = 0; i < n; i++) {        // 鍊子（7）、金幣（8）、珍珠（寶石的 4）：貼圖座標改放「沿長度、橫向」，旗標記是哪一種
        const v = map[i] * 4, id = Math.round(aS[v + 3]), k = id === 11 && aU[v] > 6.5 ? (aU[v] < 7.5 ? 1 : 2) : id === 12 && aU[v] > 3.5 ? 3 : 0; if (!k) continue;
        mc[i * 4 + 1] = k < 3 ? 242 : 0; mc[i * 4 + 3] = k * 85; uv[i * 2] = Math.round(c01(k === 2 ? aS[v] * 0.5 + 0.5 : aS[v]) * 65535); uv[i * 2 + 1] = Math.round((aS[v + 1] * 0.5 + 0.5) * 65535);
        const l = Math.hypot(aU[v + 1], aU[v + 2], aU[v + 3]); if (k !== 2 && l > 0) { for (let j = 0; j < 3; j++) eye[i * 4 + j] = Math.round(aU[v + 1 + j] / l * 127); eye[i * 4 + 3] = Math.round(l * 1270); }
      }
      set('aEye', eye, 4, true);
    }
    let order = un(P.idx, Uint16Array);
    if (key === 'clown') {      // 先畫擋在前面的（臉、手、領子），最後才畫頭髮（外層先）：後面的像素就不用白算
      const near = [5, 9, 9, 1, 1, 0, 9, 1, 9, 2, 7, 3, 4, 3, 2, 3, 3, 6], src = order, tri = Array.from({ length: src.length / 3 }, (x, t) => t), at3 = at('position'), r = tri.map(t => { const v = map[src[t * 3]], id = Math.round(aS[v * 4 + 3]); return id === 8 ? near[8] - Math.abs(at3[v * 3]) * 0.6 - at3[v * 3 + 2] : near[id]; });
      tri.sort((a, b) => r[a] - r[b] || a - b); order = new Uint16Array(src.length); tri.forEach((t, i) => { for (let j = 0; j < 3; j++) order[i * 3 + j] = src[t * 3 + j]; });
    }
    out.setIndex(new T.BufferAttribute(order, 1)); out.userData = Object.assign({}, g.userData, { mc: key, glowK: P.glowK });
    return out;
  }
  const TRAIT = { dragon: { MC_PLEAT: '', MC_EMBER: '', MC_BLOOD: 'vec3(' + SG.lin(0x84402a).map(x => x.toFixed(4)).join() + ')' }, hippogriff: { MC_CUT: '', MC_EYE: '' }, clown: { MC_LIVE: '' }, chest: { MC_BOX: '' }, book: { MC_LIFT: '0.006' }, fairy: {}, owl: {}, giant: {}, hydra: {} };
  const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i + a.length); if (i < 0 || j < 0) throw Error('matcap：著色器對不上 ' + a); return s.slice(i + a.length, j); };
  function sculpt(mesh, key) {
    const mat = mesh.material, u = mat.userData.u, base = mat.onBeforeCompile, X = SG.assets.tex, mc = row(u.uCharK ? u.uCharK.value : 1), nmap = X['tex_mc_' + key + '_nor'], D = Object.assign({}, TRAIT[key], nmap ? { MC_NMAP: '' } : {});
    u.uMap = { value: X['tex_mc_' + key + '_col'] }; if (nmap) u.uNmap = { value: nmap };
    u.uGlowK = u.uGlowK || { value: 1 }; const own = u.uGlowK, glowK = { value: mesh.geometry.userData.glowK };
    ['uDetA', 'uDetB', 'uDetA2', 'uDetB2'].forEach(k => { if (u[k]) u[k].value = null; });      // 鱗片、皮革這些細紋已經畫進貼圖，不用再送到顯示卡
    mat.vertexColors = false; mat.defines = Object.assign({}, D);
    mat.customProgramCacheKey = () => 'mc|' + Object.keys(D).join() + (key === 'fairy' ? 'wing' : '');
    mat.onBeforeCompile = function (sh, r) {
      base.call(mat, sh, r);                                  // 先照原本的跑一次：uniform 都接好，妖精翅膀、燙金、鷹眼的公式也從這裡拿
      const f = sh.fragmentShader;
      Object.assign(sh.uniforms, U, { uMc: mc, uMap: u.uMap, uNmap: u.uNmap, uGlowK: glowK });
      let head = '', thin = '', eye = '', live = '', gold = '', pearl = '', dragon = '';
      if (key === 'dragon') dragon = between(f, '// [龍眼\n', '// 龍眼]');
      if (key === 'clown') {
        const part = (a, b) => between(f, '} else if (id < ' + a + ') {', '\n  } else if (id < ' + b + ')'), code = s => s.slice(s.indexOf('\n') + 1);
        live = `    vec3 c = vec3(0.5), R = vRest; float gH = 0.0, hpR = 0.8, hpM = 0.0, hpS = 1.0;
    if (lk < 0.6) { vec4 vS = vec4(vLive.x * 2.0, vLive.yz, 8.0), vU = vec4(step(0.35, lk), 0.0, 0.0, 0.0);
${code(part('8.5', '9.5'))}
      vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), N = normalize(vNormal), r1 = cross(q1, N), r2 = cross(N, q0); float det = dot(q0, r1); vec3 gr = sign(det) * (dFdx(gH) * r1 + dFdy(gH) * r2);
      gr *= min(1.0, 0.7 * abs(det) / max(length(gr), 1e-9)); normal = normalize(abs(det) * N - gr); base = c * vMc.w; rough = hpR; spec = 1.0;
      normal = (normal - V * dot(normal, V)) * 0.75; normal += V * sqrt(1.0 - dot(normal, normal));      // 頭髮不要邊緣光（使用者指定）：只查光球中間四分之三，最外圈才有邊緣光
    } else if (lk > 0.9) { vec4 vS = vec4(vLive.xyz, 5.0), vU = vec4(vLive.w, 0.0, 0.0, 0.0);
${code(part('6.0', '7.5'))}
      base = c * vMc.w; rough = hpR; spec = hpS; normal = normalize(vNormal);
    } else { float v1 = vLive.y, tk = vLive.z * 4.0;
${between(f, '// [紅邊\n', '// 紅邊]')}
    }`;
      }
      if (key === 'fairy') { sh.uniforms.uGlowOwn = own; }
      if (key === 'fairy' || key === 'book') {
        const code = between(f, 'if (THIN) {\n', '\n} else {'), out = between(f, 'if (THIN) {\n' + (key === 'fairy' ? 'if (uFade' : 'gl_FragColor'), '\nreturn;');
        head = between(f, '#define THIN (vK > 0.5)\nvarying float vK;\n', '#include <packing>');
        thin = `  if (vMc.w > 0.5) {
    vec4 diffuseColor = vec4(1.0), vM = vec4(vUv2, 0.0, 0.0); vec3 vColor = vMc.rgb;
${code}
    vec3 totalDiffuse = mcap(diffuseColor.rgb, 0.8, 0.0, 0.0, uMc.x, normal, V), totalSpecular = mcap(vec3(0.0), ${key === 'fairy' ? '0.35' : '0.36'}, 0.0, ${key === 'fairy' ? 'mix(0.12, 0.8, gVein)' : '1.0'}, uMc.x, normal, V), outgoingLight = ${key === 'fairy' ? 'totalDiffuse' : 'mcap(diffuseColor.rgb, 0.36, 0.85, 1.0, uMc.x, normal, V)'} + totalEmissiveRadiance;
${key === 'fairy' ? 'if (uFade' : 'gl_FragColor'}${out}
    return;
  }`;
      }
      if (key === 'hippogriff') { eye = between(f, '} else if (id < 4.5) {\n', '\n  } else if (id < 5.5)'); gold = between(f, '} else if (id < 11.5 && kd > 6.5) {\n', '\n    } else if (id < 11.5) {'); pearl = between(f, '// 珠鍊\n', '\n      } else {'); }
      sh.vertexShader = VS;
      sh.fragmentShader = FS(head, thin, eye, live, gold, pearl, dragon);
      if (key === 'fairy') sh.fragmentShader = sh.fragmentShader.replace('uniform float uStone, uGlowK;', 'uniform float uStone, uGlowK, uGlowOwn;').replace('base * (g * uGlowK)', 'base * (g * uGlowK * uGlowOwn)');
    };
    const d = mesh.customDepthMaterial;
    if (d && (key === 'fairy' || key === 'book')) {           // 翅膀、燙金不投影
      const old = d.onBeforeCompile, dk = d.customProgramCacheKey();
      d.customProgramCacheKey = () => dk + '|mc';
      d.onBeforeCompile = function (sh, r) { old.call(d, sh, r); sh.vertexShader = put(put(sh.vertexShader, 'attribute float aK;', 'attribute vec4 aMc;'), 'if (aK > 0.5)', 'if (aMc.w > 0.5)'); };
    }
  }

  /* ==================== 接到每一種角色上 ==================== */
  function dress(inst) {
    const g = inst.mesh.geometry.userData.mc;
    inst.group.traverse(o => { if (o.isMesh && !o.userData.shadowOnly) o.receiveShadow = false; });
    if (g) { sculpt(inst.mesh, g); return inst; }
    inst.mats.forEach(m => { if (m.isMeshStandardMaterial && !m.userData.mc) { m.userData.mc = true; glb(m, m.userData.u); } });
    return inst;
  }
  // 主角的法線圖、粗糙金屬圖不用了：合併材質之前先拿掉，就不會佔顯示卡的記憶體
  const flat = root => root.traverse(o => { [].concat(o.material || []).forEach(m => { if (!m.isMeshStandardMaterial) return; if (m.roughnessMap) { m.roughness = 0.8; m.metalness = 0; } m.normalMap = m.roughnessMap = m.metalnessMap = m.aoMap = null; }); });
  Object.keys(SG.CREATURES).forEach(function (key) {
    const def = SG.CREATURES[key], build = def.build, spawn = def.spawn;
    if (TRAIT[key]) {
      def.build = function () {
        const out = build.apply(def, arguments), g = geometry(key, def.model.geometry);
        def.mc = !!g; if (!g) return out;
        const near = key === 'hydra' && geometry('hydraHead', def.headModel.geometry);
        def.model.geometry = g; if (near) { near.userData.mc = 'hydra'; near.userData.glowK = g.userData.glowK; def.headModel.geometry = near; }
        return out;
      };
      if (def.headProp) { const head = def.headProp; def.headProp = function () { const o = head.apply(def, arguments); if (o && o.geometry.userData.mc && !o.userData.mc) { o.userData.mc = true; sculpt(o, 'hydra'); } return o; }; }
    }
    def.spawn = function () { const inst = spawn.apply(def, arguments); return TRAIT[key] && !def.mc ? inst : dress(inst); };
  });
  // 守財奴的法線圖（砍貼圖時拿掉的，從舊模型找回來）：合併材質之前裝上去
  const miser = SG.CREATURES.miser, mbuild = miser.build;
  miser.build = function () {
    const nor = SG.assets.tex.tex_pc_miser_nor;
    if (nor) SG.assets.models.miser.scene.traverse(o => { const m = o.isMesh && o.material; if (m && /^(Cloth|Skin|Iron)$/.test(m.name)) { m.normalMap = nor; m.normalScale.set(1, -1); } });
    return mbuild.apply(miser, arguments);
  };
  const W = SG.wizard, wbuild = W.build;
  W.build = function () { flat(SG.assets.models.wizard.scene); wbuild.apply(W, arguments); dress(W.inst); };
  const render = SG.gfx.render;
  SG.gfx.render = function (cam) { cam.updateMatrixWorld(); M.update(cam); return render.apply(SG.gfx, arguments); };
})();
