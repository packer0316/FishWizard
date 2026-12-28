/* 渲染管線：場景先畫進 HDR（半精度浮點 + 4 倍多重取樣）的離屏緩衝，再做後製：
 *   1. Bloom：亮部萃取 → 6 層降採樣（13 點濾波）→ 逐層升採樣疊加（帳篷濾波），魔法光、火焰、月光才會有真實的光暈
 *   （換場的時候，泛光之前多一道 js/warp.js 的轉場：吸進黑洞，或像書頁一樣撕開；平常不跑）
 *   2. 合成：曝光、ACES 電影色調映射、色調（表演用的冷暖調色）、暗角、底片顆粒、閃白，最後轉 sRGB 輸出
 * 所有材質都輸出線性 HDR 值（renderer 不做色調映射），色彩管理全部在合成這一步。 */
(function () {
  'use strict';
  var SG = window.SG;

  var FS_VS = `
varying vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  // 亮部萃取（柔和門檻），順便做第一次 13 點降採樣
  var DOWN_FS = `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uPrefilter;
uniform vec4 uThresh;            // 門檻, 門檻 - 柔邊, 2 * 柔邊, 0.25 / 柔邊
varying vec2 vUv;
vec3 tap(vec2 o){ return texture2D(tSrc, vUv + o * uTexel).rgb; }
void main(){
  vec3 A = tap(vec2(-1.0, -1.0)), B = tap(vec2(1.0, -1.0)), C = tap(vec2(-1.0, 1.0)), D = tap(vec2(1.0, 1.0));
  vec3 E = tap(vec2(-2.0, -2.0)), F = tap(vec2(0.0, -2.0)), G = tap(vec2(2.0, -2.0));
  vec3 H = tap(vec2(-2.0, 0.0)), I = tap(vec2(0.0, 0.0)), J = tap(vec2(2.0, 0.0));
  vec3 K = tap(vec2(-2.0, 2.0)), L = tap(vec2(0.0, 2.0)), M = tap(vec2(2.0, 2.0));
  vec3 c = (A + B + C + D) * 0.125 + (E + G + K + M) * 0.03125 + (F + H + J + L) * 0.0625 + I * 0.125;
  if (uPrefilter > 0.5){
    if (any(isnan(c))) c = vec3(0.0);                        // 只要有一個無效的像素，泛光就會把它擴散成一大塊方格
    c = min(c, vec3(60.0));                                  // 避免單一超亮像素閃爍
    float br = max(c.r, max(c.g, c.b));
    float rq = clamp(br - uThresh.y, 0.0, uThresh.z);
    rq = uThresh.w * rq * rq;
    c *= max(rq, br - uThresh.x) / max(br, 1e-4);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

  var UP_FS = `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uScatter;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + vec2(-1.0, 0.0) * uTexel).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(1.0, 0.0) * uTexel).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, -1.0) * uTexel).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, 1.0) * uTexel).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  c += texture2D(tSrc, vUv + vec2(1.0, -1.0) * uTexel).rgb;
  c += texture2D(tSrc, vUv + vec2(-1.0, 1.0) * uTexel).rgb;
  c += texture2D(tSrc, vUv + vec2(1.0, 1.0) * uTexel).rgb;
  gl_FragColor = vec4(c / 16.0 * uScatter, 1.0);
}`;

  var COMP_FS = `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tNoise;
uniform float uExposure;
uniform float uBloom;
uniform vec4 uGrade;             // 調色目標 rgb, 強度
uniform vec4 uFlash;             // 閃光 rgb, 強度
uniform float uTime;
uniform float uVignette;
uniform float uGamma;           // 中間調：> 1 提亮暗部與中間調，白色不動（1 = 不調）
uniform vec2 uRes;
uniform float uFxaa;             // 1 = 場景沒有多重取樣，改在這裡做 FXAA
uniform float uSharp;            // 銳利化的強度（0 = 不做）：手機的畫面要放大到螢幕的解析度，會變軟
varying vec2 vUv;
vec3 aces(vec3 x){
  // ACES 電影色調（Narkowicz 近似 + 輸入矩陣，讓高光往白色收、暗部保留冷色）
  const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  x = IN * x;
  vec3 a = x * (x + 0.0245786) - 0.000090537;
  vec3 b = x * (0.983729 * x + 0.4329510) + 0.238081;
  return clamp(OUT * (a / b), 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 bl; float vig;
// 場景的一個取樣點 → 加泛光、曝光、調色、暗角、色調映射（FXAA 要在映射後的顏色上做，所以每個取樣點都走一遍）
vec3 look(vec2 uv){
  vec3 c = texture2D(tScene, uv).rgb + bl * uBloom;
  c *= uExposure;
  c = mix(c, c * uGrade.rgb, uGrade.a);
  c += uFlash.rgb * uFlash.a;
  return aces(c * vig);
}
float luma(vec3 c){ return sqrt(dot(c, vec3(0.299, 0.587, 0.114))); }
void main(){
  bl = texture2D(tBloom, vUv).rgb;
  // 暗角：四周壓暗一點，視線集中在廣場中央
  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  vig = 1.0 - uVignette * smoothstep(0.35, 1.05, length(q));
  vec3 c = look(vUv);
  if (uFxaa > 0.5){
    // FXAA：找出亮度變化的方向，沿著邊緣取樣混合，把鋸齒抹平
    vec2 px = 1.0 / uRes;
    vec3 cNW = look(vUv + vec2(-0.5, -0.5) * px), cNE = look(vUv + vec2(0.5, -0.5) * px);
    vec3 cSW = look(vUv + vec2(-0.5, 0.5) * px), cSE = look(vUv + vec2(0.5, 0.5) * px);
    vec3 cM = c;
    float lNW = luma(cNW), lNE = luma(cNE), lSW = luma(cSW), lSE = luma(cSE), lM = luma(c);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    if (lMax - lMin > max(0.03, lMax * 0.10)){
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
      float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * px;
      vec3 A = 0.5 * (look(vUv + dir * (1.0 / 3.0 - 0.5)) + look(vUv + dir * (2.0 / 3.0 - 0.5)));
      vec3 B = A * 0.5 + 0.25 * (look(vUv - dir * 0.5) + look(vUv + dir * 0.5));
      float lB = luma(B);
      c = (lB < lMin || lB > lMax) ? A : B;
    }
    // 銳利化：把跟四周的差距拉大一點，但不超過四周原本最亮與最暗的範圍，所以不會多出亮點或白邊
    if (uSharp > 0.0) {
      vec3 lo = min(cM, min(min(cNW, cNE), min(cSW, cSE))), hi = max(cM, max(max(cNW, cNE), max(cSW, cSE)));
      c = clamp(c + (c - 0.25 * (cNW + cNE + cSW + cSE)) * uSharp, lo, hi);
    }
  }
  c = pow(c, vec3(1.0 / uGamma));
  c = toSRGB(c);
  // 抖色（不到一個色階，只為了讓暗部漸層不出現色階斷層；肉眼看不到顆粒）
  float g = texture2D(tNoise, vUv * uRes / 256.0 + vec2(fract(uTime * 13.7), fract(uTime * 7.3))).b - 0.5;
  c += g * 0.006;
  gl_FragColor = vec4(c, 1.0);
}`;

  /* 去孤立亮點：角色一動，細邊、鱗片、毛束上只佔一個像素的亮點會忽隱忽現。亮度超過「周圍八格裡第二亮的」就壓到跟它一樣；
   * 兩格以上的光點、線條（火花、眼睛、法陣）旁邊一定有同樣亮的像素，不受影響。要在泛光之前做，不然亮點會先被暈開 */
  var CLEAN_FS = `
uniform sampler2D tSrc;
float peak(ivec2 p) { vec3 c = texelFetch(tSrc, p, 0).rgb; return max(c.r, max(c.g, c.b)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(tSrc, p, 0);
  float m = max(c.r, max(c.g, c.b)), first = 0.0, second = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    float v = peak(p + ivec2(x, y));
    second = max(second, min(first, v)); first = max(first, v);
  }
  float lim = second * 1.05 + 0.005;
  gl_FragColor = vec4(m > lim ? c.rgb * (lim / m) : c.rgb, c.a);
}`;

  var gfx = SG.gfx = {};

  gfx.init = function (canvas) {
    /* 手機、平板：iPhone 只回報「Apple GPU」，跟 Mac 分不出來，所以看裝置不看顯示卡（iPad 會自稱 Macintosh，要再看有沒有觸控）。
     * 一律走輕量設定，解析度也另外算（CFG.mobileW）。網址加 ?gpu=high / low / mobile 可以強制指定 */
    var force = SG.qs.get('gpu'), ua = navigator.userAgent;
    gfx.mobile = force ? force === 'mobile' : /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    // 手機只有一顆顯示卡，要求高效能沒有好處；舊版 iOS 要求了反而會讓骨架動畫只剩 20 FPS（WebKit 錯誤 276959）
    var R = gfx.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, alpha: false, stencil: false, powerPreference: gfx.mobile ? 'default' : 'high-performance' });
    R.outputEncoding = THREE.LinearEncoding;
    R.toneMapping = THREE.NoToneMapping;
    R.physicallyCorrectLights = true;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    /* 整合式顯示卡（內顯）：像素運算很貴，啟動時就切到輕量設定 ——
     * 陰影改成 4 點雙線性取樣（three.js 內建的柔邊陰影每個像素要取 16 點），抗鋸齒用 FXAA（由 main.js 的畫質階梯決定） */
    var gl = R.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    gfx.gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    gfx.lowGpu = gfx.mobile || (force ? force === 'low' :
      /Intel|UHD|Iris|Radeon\(TM\) Graphics|Radeon Graphics|Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Microsoft Basic/i.test(gfx.gpu) && !/Arc\(TM\) [AB]\d{3}/i.test(gfx.gpu));
    if (gfx.lowGpu) {
      R.shadowMap.type = THREE.BasicShadowMap;
      var one = 'shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );';
      if (THREE.ShaderChunk.shadowmap_pars_fragment.indexOf(one) >= 0) {
        THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(one, [
          'vec2 sST = shadowCoord.xy * shadowMapSize - 0.5; vec2 sFr = fract( sST ); vec2 sTx = 1.0 / shadowMapSize; vec2 sBase = ( floor( sST ) + 0.5 ) * sTx;',
          'shadow = mix( mix( texture2DCompare( shadowMap, sBase, shadowCoord.z ), texture2DCompare( shadowMap, sBase + vec2( sTx.x, 0.0 ), shadowCoord.z ), sFr.x ),',
          '              mix( texture2DCompare( shadowMap, sBase + vec2( 0.0, sTx.y ), shadowCoord.z ), texture2DCompare( shadowMap, sBase + sTx, shadowCoord.z ), sFr.x ), sFr.y );'
        ].join('\n'));
      }
    }
    R.autoClear = true;
    R.info.autoReset = false;
    SG.perf.shaders(); SG.perf.hook(R);
    /* 關閉陰影（開發面板）：不再為了影子把怪物、場景多畫一遍，陰影貼圖塗成「全都照得到」。
     * 著色器完全不變，所以開關的當下不用重新編譯、不會卡住 */
    var cast = R.shadowMap.render, none = [];
    gfx.shadows = true;
    R.shadowMap.render = function (lights, scene, camera) { cast.call(R.shadowMap, gfx.shadows ? lights : none, scene, camera); };
    gfx.setShadows = function (on) {
      var shadow = SG.env.moon.shadow, color = new THREE.Color(), alpha = R.getClearAlpha();
      gfx.shadows = !!on;
      shadow.needsUpdate = true;                             // 打開：下一幀馬上補畫，換過場景也不會留著舊影子
      if (on || !shadow.map) return;
      R.getClearColor(color);
      R.setClearColor(0xffffff, 1);
      R.setRenderTarget(shadow.map); R.clear(); R.setRenderTarget(null);
      R.setClearColor(color, alpha);
    };
    var scene = gfx.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    var tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    gfx.quad = new THREE.Mesh(tri, null);
    gfx.quad.frustumCulled = false;
    gfx.quadScene = new THREE.Scene(); gfx.quadScene.add(gfx.quad);
    gfx.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    gfx.mDown = new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: DOWN_FS, depthTest: false, depthWrite: false,
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uPrefilter: { value: 0 }, uThresh: { value: new THREE.Vector4() } } });
    gfx.mClean = new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: CLEAN_FS, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null } } });
    gfx.despeckle = SG.qs.get('despeckle') !== '0';   // 網址加 ?despeckle=0 可以關掉對照
    gfx.mUp = new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: UP_FS, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, transparent: true,
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uScatter: { value: 0.85 } } });
    gfx.mComp = new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: COMP_FS, depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: null }, tBloom: { value: null }, tNoise: { value: null },
        uExposure: { value: 1.65 }, uBloom: { value: 0.11 }, uGrade: { value: new THREE.Vector4(1, 1, 1, 0) },
        uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uTime: { value: 0 }, uVignette: { value: 0.15 }, uGamma: { value: 0.99 }, uRes: { value: new THREE.Vector2(1280, 720) }, uFxaa: { value: 0 }, uSharp: { value: +(SG.qs.get('sharp') || (gfx.mobile ? SG.CFG.mobileSharp : 0)) }
      } });
    gfx.bloomThreshold = 1.15; gfx.bloomKnee = 0.6;
    gfx.levels = [];
  };

  gfx.resize = function (w, h, msaa) {
    var R = gfx.renderer;
    R.setPixelRatio(1);
    R.setSize(w, h, false);
    if (gfx.hdr) { gfx.hdr.dispose(); gfx.clean.dispose(); }
    // msaa：true / 4 = 四倍多重取樣；false / 0 = 不做，改由合成階段的 FXAA 抗鋸齒（內顯上便宜很多）
    var samples = msaa === false || msaa === 0 ? 0 : (typeof msaa === 'number' ? msaa : 4);
    gfx.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, samples: samples });
    gfx.clean = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    gfx.samples = samples;
    gfx.mComp.uniforms.uFxaa.value = samples ? 0 : 1;
    gfx.levels.forEach(function (t) { t.dispose(); });
    gfx.levels = [];
    // 泛光鏈的第一層從 1/2 解析度開始（實測改成 1/4 只省 0.5ms，不值得犧牲細小光點的光暈）
    var sh0 = gfx.bloomShift || 1;
    var bw = Math.max(2, w >> sh0), bh = Math.max(2, h >> sh0);
    for (var i = 0; i < (sh0 > 1 ? 5 : 6); i++) {
      gfx.levels.push(new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
    }
    gfx.mComp.uniforms.uRes.value.set(w, h);
    gfx.w = w; gfx.h = h;
  };

  var pass = gfx.pass = function (mat, target) {
    gfx.quad.material = mat;
    gfx.renderer.setRenderTarget(target);
    gfx.renderer.render(gfx.quadScene, gfx.quadCam);
  };

  gfx.render = function (camera, time) {
    var R = gfx.renderer, L = gfx.levels, i, lit = gfx.hdr, warp = SG.warp.on ? SG.warp : null;
    if (warp) warp.before();
    if (!warp || warp.needScene()) {
      R.setRenderTarget(gfx.hdr);
      SG.perf.render(function () { R.render(gfx.scene, camera); });
    }
    if (warp) lit = warp.render(camera);
    if (gfx.despeckle) { gfx.mClean.uniforms.tSrc.value = lit.texture; pass(gfx.mClean, gfx.clean); lit = gfx.clean; }

    // Bloom：降採樣
    var d = gfx.mDown.uniforms, th = gfx.bloomThreshold, kn = th * gfx.bloomKnee + 1e-4;
    d.uThresh.value.set(th, th - kn, 2 * kn, 0.25 / kn);
    var src = lit.texture, sw = gfx.w, sh = gfx.h;
    for (i = 0; i < L.length; i++) {
      d.tSrc.value = src; d.uTexel.value.set(1 / sw, 1 / sh); d.uPrefilter.value = i === 0 ? 1 : 0;
      pass(gfx.mDown, L[i]);
      src = L[i].texture; sw = L[i].width; sh = L[i].height;
    }
    // 升採樣：由小到大，加色疊回上一層
    var u = gfx.mUp.uniforms;
    R.autoClear = false;
    for (i = L.length - 1; i > 0; i--) {
      u.tSrc.value = L[i].texture; u.uTexel.value.set(1 / L[i].width, 1 / L[i].height);
      pass(gfx.mUp, L[i - 1]);
    }
    R.autoClear = true;

    var c = gfx.mComp.uniforms;
    c.tScene.value = lit.texture; c.tBloom.value = L[0].texture; c.uTime.value = time;
    c.tNoise.value = SG.assets.tex.noise;
    pass(gfx.mComp, null);
  };
})();
