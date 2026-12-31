/* 雲海斷崖上的鬥法石臺：開獎「第一人稱對決」專用的場景、右手與魔杖、羊皮紙卷軸、散落的財寶、羽毛。
 *
 *   duel.init(scene, renderer)   載入時建好（藏著）；著色器跟其他東西一起由 SG.perf.programs 預先編譯
 *   duel.root                    整個場景的群組；visible 由主線切換
 *   duel.light(on)               打光：主光＝夕陽（逆光）、天光、正面補光、火盆、霧、環境反射；off 還原成目前場景的打光
 *   duel.update(dt, t, st)       st = { wind, storm, flash, rune（都是 0..1）, runeCol:[r,g,b], reach, foe }；reach = 玩家的火沿著地上的符文漫了多遠（0 = 沒有、1 = 到牠腳下），foe = 牠的電從另一頭漫過來多遠
 *   duel.sun                     太陽方向（從場地指向太陽）
 *   duel.hand                    set(姿勢)、aim、charge、strain、push、update(dt, cam, wind)、tip；sync(cam)＝鏡頭定案後重算杖尖
 *   duel.scroll                  take() → { mid, head, write, launch, pose, at, set, free }，最多同時兩支
 *   duel.loot                    burst(從哪裡, 幾個, { aim(落點, 0..1) → 飛幾秒, big, gems, size, span, spin })、vacuum、clear；duel.feathers.burst(pos, n, vel)
 *   duel.fires                   火盆的位置（世界座標）
 *   duel.reset()                 財寶、卷軸、羽毛、手、天候全部回到剛載入的樣子；light(false) 會自己呼叫
 *
 * 繪製次數：天空＋雲海 1、地面 1、岩石 1（影子 1）、草 1、火焰與薄霧 1、手 1、卷軸 0～2、財寶 0～2、羽毛 0～1。
 *
 * 做法：
 *   天空    現成的雲景全景圖只取明暗，重新上色成灰藍雨雲＋地平線的金橘光；倒影、霧色、環境反射都用同一支函式，光才會一致
 *   雲海    同一個著色器裡，往下看的視線走 10 層高度找出雲面（沒有實體面，也不用可見的抖動顆粒）；岩石的下緣用同一張高度圖沒入雲裡
 *   石面    岩石是 SDF 雕塑，紋理、青苔、水痕、刻紋逐點算；中央的符文環是刻痕，缺角、錯位、亮度各自呼吸
 *   財寶    每個只有一張面向鏡頭的方片，著色器裡對真正的立體形狀求交點（錢幣、寶石、戒指、金杯、珠鍊、金塊），所以面數很少、輪廓卻是準的
 *   握杖        照真人拿魔杖的樣子：拇指貼在杖的左側、指甲朝外，食指從右上方往前伸、指尖搭在拇指對面，杖夾在兩指與虎口之間，其餘三指往掌心收；手腕打直，杖與前臂夾 35～40 度。關節座標在 HAND，改了要重烤（tools/bake_sculpts.js、bake_slim.js）
 *   第一人稱手  骨架在鏡頭座標裡算，畫的當下才乘上鏡頭矩陣，鏡頭怎麼晃都不會慢一幀；深度壓到最前面一小段，不會被近裁切面切掉、也不會插進場景 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, V3 = T.Vector3, TAU = Math.PI * 2;
  const duel = SG.duel = { on: false, built: false, size: 12.5, eye: new V3(0, 1.7, 7.5) };      // eye = 玩家的眼睛；改了要連 tools/lit_worlds/duel.js 的 EYE 一起改、重烘
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

  /* ==================== 天空與雲海 ==================== */
  const SUN_AZ = -.205;                                                // 夕陽在正後方偏左
  const dirOf = (az, el) => new V3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  duel.sun = dirOf(SUN_AZ, .30);                                       // 打光用的方向：比畫面上的太陽高一點，影子才不會長到整片地都是黑的
  const U = {
    uTime: { value: 0 }, uWind: { value: .4 }, uStorm: { value: .4 }, uFlash: { value: 0 }, uFlashAz: { value: .7 },
    uRune: { value: .3 }, uRuneCol: { value: new V3(.36, .62, 1) }, uReach: { value: new T.Vector2() }, uFire: { value: 1 }, uBake: { value: 0 },      // uBake：烘焙工具用，會動的雲氣先不畫
    tNight: { value: null }, tPuff: { value: null }, tCloud: { value: null }, tNoise: { value: null }, tRock: { value: null }, tRune: { value: null }, tAO: { value: null }
  };
  const bind = (s, more) => Object.assign(s, U, more);
  const f = x => { const s = String(+x.toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; };

  /* duelHaze(水平方向)：地平線的顏色＝遠處空氣的顏色。duelSky(方向, 模糊程度)：上半球的天空。
   * seaH(位置, 模糊程度)：雲面高度；seaCol：那一點的雲色 */
  const SKY = `
uniform sampler2D tNight, tCloud, tNoise, tPuff;
uniform float uTime, uWind, uStorm, uFlash, uFlashAz;
const vec2 SUN2 = vec2(${f(Math.sin(SUN_AZ))}, ${f(-Math.cos(SUN_AZ))});
float sunSide(vec2 h){ return max(dot(h, SUN2), 0.0); }
vec3 duelHaze(vec2 h){
  float s = dot(h, SUN2) * 0.5 + 0.5; s *= s; float n = s * s; n *= n * n;
  vec3 c = mix(vec3(0.044, 0.060, 0.090), vec3(0.098, 0.100, 0.122), s);
  c = mix(c, vec3(0.66, 0.285, 0.105), n * 0.86);
  if (uFlash > 0.0) c += vec3(0.10, 0.13, 0.20) * uFlash * (0.5 + 0.5 * cos(atan(h.x, -h.y) - uFlashAz));
  return c * mix(vec3(1.0), vec3(0.46, 0.56, 0.74), uStorm);
}
vec3 duelSky(vec3 d, float lod){
  float az = atan(d.x, -d.z) - ${f(SUN_AZ)}, el = asin(clamp(d.y, 0.0, 1.0));
  az -= 6.2831853 * floor(az / 6.2831853 + 0.5);
  vec2 q = vec2(az * 1.5, el * 2.6);
  vec2 w = textureLod(tCloud, q * vec2(0.42, 0.5) + vec2(uTime * 0.0022, 0.3), lod * 0.5 + 1.0).rg - 0.5;
  float e2 = 0.9 * tanh(el / 0.9);
  vec2 uv = vec2(0.292 + az * 0.31831 + 0.008 * w.x, 0.4335 + 0.62 * e2 + 0.012 * w.y * smoothstep(0.02, 0.2, el));
  vec3 t = textureLod(tNight, uv, lod).rgb;
  float L = dot(t, vec3(0.42, 0.24, 0.34)); L = L * L * 1.35;
  // 全景圖放大後的細節：雲的邊緣再碎一層
  float n1 = textureLod(tCloud, q * vec2(0.95, 1.1) + w * 0.10 + vec2(uTime * 0.0035, 0.0), lod).r, n2 = textureLod(tCloud, q * vec2(2.9, 3.4) + w * 0.3, lod).g;
  L *= 0.62 + 0.52 * n1 + 0.26 * n2;
  float s = d.x * SUN2.x + d.z * SUN2.y, glow = exp(-length(vec2(az * 0.92, el * 1.75)) * 2.5), wide = exp(-abs(az) * 1.05) * exp(-el * 8.6);
  vec3 lo = mix(vec3(0.0125, 0.0190, 0.0320), vec3(0.070, 0.044, 0.044), wide);
  vec3 md = mix(vec3(0.050, 0.068, 0.100), vec3(0.40, 0.170, 0.080), wide);
  vec3 hi = mix(vec3(0.165, 0.190, 0.240), vec3(1.20, 0.53, 0.180), wide); hi += vec3(0.20, 0.105, 0.060) * glow;
  vec3 c = mix(lo, md, smoothstep(0.015, 0.16, L)); c = mix(c, hi, smoothstep(0.13, 0.52, L));
  c *= mix(vec3(1.0), vec3(0.30, 0.40, 0.60), uStorm * (1.0 - 0.45 * wide));
  // 地平線裂開的一道金光：上緣是雲底，參差不齊
  float gap = 0.052 + 0.05 * (n1 - 0.5) + 0.03 * w.x, band = smoothstep(gap + 0.035, gap - 0.03, el) * exp(-az * az * 0.55);
  vec3 bandC = mix(vec3(0.98, 0.37, 0.115), vec3(1.45, 0.74, 0.27), exp(-abs(az) * 3.4)) * (0.55 + 0.75 * L + 0.5 * n1) * (1.0 - 0.38 * uStorm);
  c = mix(c, bandC, band * 0.78);
  c += vec3(0.95, 0.38, 0.11) * glow * glow * 0.42;
  // 半掩的太陽
  vec2 sp = vec2(az, el - 0.050); float sr = length(sp);
  if (sr < 0.34) {                                                     // 離太陽遠的地方亮度不到 1/2000，不用算
  float veil = smoothstep(0.38, 0.62, textureLod(tCloud, vec2(az * 1.1, el * 7.5) + vec2(uTime * 0.002, 0.45), lod).r + (el - 0.050) * 5.0);
  c += vec3(1.0, 0.58, 0.22) * (2.4 * smoothstep(0.023, 0.018, sr) * veil + 0.85 * exp(-sr * 22.0) * (0.35 + 0.65 * veil));
  }
  // 光束：從太陽往外散，越遠越淡
  if (sr < 2.2) {
  float ra = atan(sp.y, sp.x), rays = textureLod(tNoise, vec2(ra * 0.55 + 0.11, 0.37 + uTime * 0.0016), 1.5).r * 0.65 + textureLod(tNoise, vec2(ra * 1.7, 0.71 - uTime * 0.0021), 2.0).g * 0.35;
  c += vec3(0.92, 0.50, 0.22) * smoothstep(0.42, 0.78, rays) * exp(-sr * 2.6) * smoothstep(0.03, 0.16, sr) * 0.36;
  }
  // 遠方的閃電：只照亮那一帶的雲
  if (uFlash > 0.0) { float fd = abs(sin(0.5 * (atan(d.x, -d.z) - uFlashAz))); c += vec3(0.62, 0.74, 1.0) * uFlash * (0.10 + 1.5 * L + 0.35 * n1) * exp(-fd * 4.4) * exp(-el * 1.5); }
  return c;
}
float seaBase(float r){ return -6.9 + 2.5 * smoothstep(26.0, 13.0, r) + 1.4 * smoothstep(40.0, 160.0, r); }
/* 雲丘的高度：大團（幾十公尺）疊小團（幾公尺）。x = 高度，y = 在自己那一團裡多高（0 = 凹縫、1 = 圓頂） */
vec2 seaH2(vec2 p, float lod){
  float r = length(p); vec2 dr = uTime * vec2(-0.0010, 0.0017) * (0.6 + 0.9 * uWind);
  float a = textureLod(tCloud, p * 0.0052 + dr, lod + 1.5).r, big = textureLod(tPuff, p * 0.0041 + dr * 0.9 + a * 0.05, lod - 1.2).r, sm = 0.55, k = 1.0 - smoothstep(2.0, 4.2, lod);
  if (k > 0.01) sm = mix(sm, textureLod(tPuff, p.yx * 0.0155 - dr * 1.7 + a * 0.10, lod + 0.5).r, k);
  return vec2(seaBase(r) + (a - 0.5) * 5.0 + (big - 0.55) * (4.6 + 5.0 * smoothstep(30.0, 150.0, r)) + (sm - 0.55) * 3.4, big * 0.62 + sm * 0.38 + (a - 0.5) * 0.35);
}
float seaH(vec2 p, float lod){ return seaH2(p, lod).x; }
/* 雲面的顏色：凹縫藍灰、圓頂被夕陽照成暖灰。往太陽那邊看，朝著我們的那一面在陰影裡，只有上緣透光（thin）
 * y = 看到的那一點有多高（雲丘的前面半截比頂上暗） */
vec3 seaCol(vec2 p, float y, vec2 dir, float lod, float thin){
  vec2 h = seaH2(p, lod); float h1 = seaH2(p + SUN2 * 3.6, lod + 0.4).x, lit = smoothstep(-1.7, 1.9, (h.x - h1) * 1.25), s = dot(dir, SUN2) * 0.5 + 0.5, s2 = s * s * s;
  float top = clamp(h.y * 1.35 - 0.22 + (y - h.x) * 0.16, 0.0, 1.0); top = top * top * (3.0 - 2.0 * top);
  vec3 shade = mix(vec3(0.0200, 0.0295, 0.0500), vec3(0.082, 0.102, 0.145), top);
  vec3 sun = mix(vec3(0.185, 0.178, 0.196), vec3(0.50, 0.270, 0.155), s2);
  vec3 c = mix(shade, sun, (0.16 + 0.84 * lit) * (0.06 + 0.94 * top) * mix(0.90, 0.78, s2));
  c += vec3(0.72, 0.31, 0.110) * s2 * s2 * thin * (0.2 + 0.8 * top) * 0.32;
  c += vec3(0.18, 0.22, 0.32) * uFlash * (0.2 + 0.8 * top);
  return c * mix(vec3(1.0), vec3(0.52, 0.62, 0.80), uStorm);
}
`;

  function skyMesh() {
    const m = new T.ShaderMaterial({
      name: 'DuelSky', side: T.BackSide, depthWrite: false, fog: false, uniforms: bind({}),
      vertexShader: 'varying vec3 ray; void main(){ ray = position; vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = c.xyww; }',
      fragmentShader: `
varying vec3 ray; const float SUNA = ${f(SUN_AZ)};
${SKY}
/* 雲海上的山：一層一層站在不同距離的圓柱面上，稜線與溝壑都是雜訊算的，所以沒有面數、近看也不會變成三角錐。
 * D = 距離、A = 高度、sd = 種子、cut = 太陽那一側壓低多少（留出夕陽） */
float peak(float m, float D, float A, float sd, float az, float cut){
  float a = textureLod(tCloud, vec2(m * 0.0032 + sd, sd * 0.71), 0.0).r, j1 = 1.0 - abs(textureLod(tCloud, vec2(m * 0.0050 + sd * 3.1, sd), 1.0).g * 2.0 - 1.0), j2 = 1.0 - abs(textureLod(tNoise, vec2(m * 0.040 + sd, 0.3), 0.0).r * 2.0 - 1.0);
  float k = smoothstep(0.47, 0.80, a); k *= mix(1.0, 1.0 - exp(-pow((az - SUNA - 0.04) * 3.2, 2.0)), cut);
  return A * k * (0.50 + 0.52 * smoothstep(0.45, 1.0, j1) + 0.13 * (j2 - 0.5)) - 7.0;
}
float crag(vec2 q, float sd){ float a = 1.0 - abs(textureLod(tCloud, vec2(q.x * 0.0125 + q.y * 0.004, q.y * 0.0060) + sd, 0.0).g * 2.0 - 1.0), b = 1.0 - abs(textureLod(tNoise, vec2(q.x * 0.036 - q.y * 0.008, q.y * 0.015) + sd, 0.0).r * 2.0 - 1.0); return a * 0.72 + b * 0.38; }
void range(vec3 o, vec3 d, float D, float A, float sd, float cut, vec3 haze, float tMax, inout vec3 c){
  float aa = dot(d.xz, d.xz), bb = dot(o.xz, d.xz), t = (-bb + sqrt(max(bb * bb - aa * (dot(o.xz, o.xz) - D * D), 0.0))) / aa; vec3 q = o + d * t; if (q.y > A * 1.09 - 6.9 || q.y < -9.0 || t > tMax) return;      // 山最高就到這裡（peak 的上限）
  float az = atan(q.x, -q.z), m = az * D, sc = 150.0 / D, H = peak(m * sc, D, A, sd, az, cut), px = t * 0.0013, al = smoothstep(-px, px, H - q.y); if (al <= 0.0) return;
  vec2 g = vec2(m, q.y) * sc * 1.25; float dp = H - q.y, sg = sign(SUNA - az + 0.001), e = 2.0, c0 = crag(g, sd), dl = (crag(g + vec2(e * sg, 0.0), sd) - c0), lit = smoothstep(-0.13, 0.16, dl) * (0.35 + 0.65 * c0);
  float strata = textureLod(tNoise, vec2(g.x * 0.004, g.y * 0.085 + c0 * 0.22 + sd), 0.0).g, near = exp(-abs(az - SUNA) * 1.1);
  vec3 dark = mix(vec3(0.022, 0.030, 0.046), vec3(0.050, 0.048, 0.060), near), sun = mix(vec3(0.115, 0.125, 0.150), vec3(0.46, 0.225, 0.120), near);
  vec3 k = mix(dark, sun, lit * 0.80) * (0.60 + 0.75 * strata); k += sun * smoothstep(3.0 + 2.0 * c0, 0.0, dp * sc) * 0.35 * near;
  k = mix(k, haze, 1.0 - exp(-t * 0.0062));
  float n = textureLod(tCloud, vec2(m * 0.011 + uTime * 0.0022, q.y * 0.030 + sd), 1.0).r, foot = smoothstep(6.0, -4.5, q.y * 0.9 - (n - 0.45) * 8.0);      // 山腳埋在雲裡
  k = mix(k, haze * 0.85, foot * 0.7); c = mix(c, k, al * (1.0 - foot * foot * foot));
}
void main(){
  vec3 d = normalize(ray), o = cameraPosition, c; vec2 h = normalize(d.xz + 1e-5);
  float slope = -d.y, tSea = 1e6;
  vec3 haze = duelHaze(h);
  if (slope < 0.004) { c = duelSky(d, 0.0); c = mix(c, haze, smoothstep(0.016, -0.004, d.y) * 0.9); }
  else {
    // 由上往下切十層，每層依「埋在雲裡多深」給一點不透明度，邊緣才是軟的
    float hf = min(4.8, 80.0 * slope), yc = -5.6 + 0.9 * smoothstep(0.16, 0.03, slope), ya = min(o.y - 0.02, yc + hf), yb = min(yc - hf, ya - 0.3), T = 1.0, ta = 0.0, ya2 = 0.0, wa = 0.0, th = 0.0;
    for (int i = 0; i < 10; i++) {
      float y = mix(ya, yb, (float(i) + 0.5) / 10.0), t = (o.y - y) / slope, dl = clamp(log2(t * 0.0036 / (0.02 + slope)), 0.0, 6.0);
      float a = smoothstep(-0.2, 1.15, seaH(o.xz + d.xz * t, dl) - y), w = T * a;
      ta += w * t; ya2 += w * y; wa += w; th += w * (1.0 - a); T *= 1.0 - a; if (T < 0.03) break;
    }
    ta += T * (o.y - yb) / slope; ya2 += T * yb; float t = ta / (wa + T); vec2 p = o.xz + d.xz * t; float dl = clamp(log2(t * 0.0036 / (0.02 + slope)), 0.0, 6.0); tSea = t;
    c = seaCol(p, ya2 / (wa + T), h, dl, smoothstep(0.35, 0.9, th));
    float an = atan(d.x, -d.z) - SUNA, pl = dot(textureLod(tNight, vec2(0.292 + an * 0.31831, 0.4335 - 0.62 * tanh(asin(slope) / 0.9)), 1.0).rgb, vec3(0.42, 0.24, 0.34));
    c *= mix(1.0, 0.40 + 1.9 * pl, smoothstep(25.0, 110.0, t));                    // 遠處再疊上全景圖下半張的雲霧，大片的明暗才自然
    c = mix(c, haze, 1.0 - exp(-t * (0.0046 + 0.0014 * uStorm))); c = mix(haze, c, smoothstep(0.004, 0.022, slope));
  }
  if (abs(d.y) < 0.36) { range(o, d, 280.0, 74.0, 0.37, 0.75, haze, tSea, c); range(o, d, 165.0, 47.0, 0.81, 1.0, haze, tSea, c); range(o, d, 88.0, 25.0, 0.13, 1.0, haze, tSea, c); }
  gl_FragColor = vec4(c, 1.0);
}`
    });
    const mesh = new T.Mesh(new T.BoxGeometry(2, 2, 2), m);
    mesh.name = 'DuelSky'; mesh.frustumCulled = false; mesh.renderOrder = 50;      // 實景先寫深度，只在沒被遮住的地方畫天空
    return mesh;
  }

  /* ==================== 貼圖：符文環、柱腳的陰影 ==================== */
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  /* 把畫好的圖模糊（縮小再放大，不用 ctx.filter：iPhone 不支援） */
  function blurOf(src, k) {
    const a = canvas(Math.max(2, src.width / k | 0), Math.max(2, src.height / k | 0)), b = canvas(src.width, src.height), x = a.getContext('2d'), y = b.getContext('2d');
    x.imageSmoothingQuality = y.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, a.width, a.height); y.drawImage(a, 0, 0, b.width, b.height); return b;
  }
  /* 單通道：清楚的筆畫一半、模糊的光暈一半，一格貼圖就能分出刻痕與溢出來的光 */
  function encode(src, soft, out) {
    const w = src.width, h = src.height, a = src.getContext('2d').getImageData(0, 0, w, h).data, b = soft.getContext('2d').getImageData(0, 0, w, h).data, o = out || new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4; o[y * w + x] = (a[i] + b[i]) >> 1; }
    return o;
  }
  function redTex(data, w, h, repeat) {
    const t = new T.DataTexture(data, w, h, T.RedFormat, T.UnsignedByteType);
    t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.wrapS = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }
  /* 雲團：圓頂一顆一顆擠在一起、中間是凹縫（四種大小疊起來），比一般的雜訊像積雲。四邊接得起來，256² 單通道 */
  function puffTex() {
    const S = 256, o = new Float32Array(S * S), R = SG.rng(2024); let lo = 9, hi = -9;
    [[5, .50], [10, .27], [21, .15], [43, .08]].forEach(([n, w]) => {
      const c = Array.from({ length: n * n }, () => [R(), R(), .62 + R() * .38]);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S * n, v = y / S * n, i = Math.floor(u), j = Math.floor(v); let m = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = c[((j + b + n) % n) * n + (i + a + n) % n], dx = i + a + q[0] - u, dy = j + b + q[1] - v, d = 1 - (dx * dx + dy * dy) / 1.05; if (d > 0) m = Math.max(m, Math.sqrt(d) * q[2]); }
        o[y * S + x] += m * w;
      }
    });
    for (const x of o) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    const t = redTex(Uint8Array.from(o, x => (x - lo) / (hi - lo) * 255), S, S, true); t.wrapT = T.RepeatWrapping; return t;
  }
  /* 符文環：三分之一圈的長條，自創的筆畫。手工鑿的，粗細與角度都不整齊 */
  function runeTex() {
    const W = 1536, H = 192, c = canvas(W, H), g = c.getContext('2d'), R = SG.rng(4711);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    const wob = (y, w, amp) => { g.lineWidth = w; g.beginPath(); for (let x = -8; x <= W + 8; x += 24) g.lineTo(x, y + amp * Math.sin(x / W * TAU * 3 + y) + amp * .6 * Math.sin(x / W * TAU * 11 + y * 2)); g.stroke(); };
    wob(17, 5, 1.2); wob(31, 2.4, 1); wob(152, 2.4, 1); wob(168, 5.5, 1.3);
    for (let i = 0; i < 48; i++) { const x = (i + .5) * W / 48, big = i % 4 === 0; g.lineWidth = big ? 3.4 : 2; g.beginPath(); g.moveTo(x, 172); g.lineTo(x + (R() - .5) * 3, big ? 188 : 181); g.stroke(); }
    // 字形：六個格點上走幾筆，保證有主幹
    const GX = [-17, 0, 17], n = 21;
    for (let i = 0; i < n; i++) {
      const x = (i + .5) * W / n + (R() - .5) * 6, top = 46 + R() * 4, bot = 138 - R() * 4, mid = (top + bot) / 2, s = .86 + R() * .24, P = (a, b) => [x + GX[a] * s, b === 0 ? top : b === 1 ? mid - 12 : b === 2 ? mid + 14 : bot];
      g.lineWidth = 6.2 + R() * 1.6;
      const st = (R() * 3) | 0, line = (a, b) => { g.beginPath(); g.moveTo(...a); g.lineTo(b[0] + (R() - .5) * 3, b[1] + (R() - .5) * 3); g.stroke(); };
      line(P(st, 0), P(st, 3));
      const o = st === 1 ? (R() < .5 ? 0 : 2) : 2 - st, k = (R() * 6) | 0;
      if (k === 0) { line(P(st, 0), P(o, 1)); line(P(o, 1), P(st, 2)); }
      else if (k === 1) { line(P(o, 0), P(st, 1)); line(P(st, 2), P(o, 3)); }
      else if (k === 2) { g.beginPath(); g.arc(x, mid, 15 * s, 0, TAU); g.stroke(); }
      else if (k === 3) { line(P(st, 1), P(o, 0)); line(P(st, 2), P(o, 1)); }
      else if (k === 4) { line(P(st, 3), P(o, 2)); line(P(o, 2), P(o, 0)); }
      else { line(P(0, 1), P(2, 1)); line(P(st, 3), P(o, 2)); }
      if (R() < .4) { g.beginPath(); g.arc(P(o, 3)[0], bot - 4, 4.5, 0, TAU); g.fill(); }
      if (i % 7 === 3) { g.lineWidth = 3; g.beginPath(); g.arc((i + 1) * W / n, mid, 7, 0, TAU); g.stroke(); }
    }
    return redTex(encode(c, blurOf(c, 12)), W, H, true);
  }

  /* ==================== 石頭：把所有零件收進同一個幾何 ====================
   * aK = (明暗, 青苔, 種類, 遮蔽)；種類 0 岩石、3 炭火、4 遠山。aC = (刻紋 u, 刻紋 v, 刻紋強度, 紋理尺度) */
  function Pile() { this.p = []; this.n = []; this.k = []; this.c = []; this.i = []; }
  Pile.prototype.put = function (geo, m, o) {
    const P = geo.attributes.position, N = geo.attributes.normal, D = geo.attributes.aD, I = geo.index, base = this.p.length / 3, v = new V3(), n = new V3(), nm = new T.Matrix3().getNormalMatrix(m), flip = m.determinant() < 0;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); const lx = v.x, ly = v.y, lz = v.z; v.applyMatrix4(m); n.fromBufferAttribute(N, i); const front = n.z; n.applyMatrix3(nm).normalize();
      this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z);
      this.k.push(o.tone || 1, o.moss === undefined ? .6 : o.moss, o.kind || 0, D ? .3 + .7 * D.getW(i) : (o.ao ? o.ao(lx, ly, lz) : 1));
      this.c.push(o.carve ? o.carve.u + ly / 9.3 : 0, o.carve ? .5 + (lx - (o.carve.x || 0)) / o.carve.w : 0, o.carve ? o.carve.amt * smooth(.45, .8, front) : 0, o.scale || 1);
    }
    const id = I ? I.array : Array.from({ length: P.count }, (_, i) => i);
    for (let i = 0; i < id.length; i += 3) flip ? this.i.push(base + id[i], base + id[i + 2], base + id[i + 1]) : this.i.push(base + id[i], base + id[i + 1], base + id[i + 2]);
  };
  Pile.prototype.done = function () {
    const g = new T.BufferGeometry(), n = this.p.length / 3, nb = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) nb[i * 4 + q] = Math.round(this.n[i * 3 + q] * 127);
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new T.BufferAttribute(nb, 4, true));
    g.setAttribute('aK', new T.BufferAttribute(new Float32Array(this.k), 4)); g.setAttribute('aC', new T.BufferAttribute(new Float32Array(this.c), 4));
    g.setIndex(new T.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g;
  };
  /* 一堆三角形 → 幾何：夾角大的稜線保持銳利，石塊才不會像泥巴 */
  function facets(tris, crease) {
    const F = tris.length / 3, fn = [], at = new Map(), key = v => Math.round(v[0] * 500) + ',' + Math.round(v[1] * 500) + ',' + Math.round(v[2] * 500);
    for (let i = 0; i < F; i++) { const [a, b, c] = tris.slice(i * 3, i * 3 + 3), u = b.map((x, q) => x - a[q]), v = c.map((x, q) => x - a[q]); fn.push([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); [a, b, c].forEach(p => { const k = key(p); at.has(k) ? at.get(k).push(i) : at.set(k, [i]); }); }
    const P = [], N = [], cos = Math.cos(crease), len = a => Math.hypot(...a) || 1e-9;
    for (let i = 0; i < F; i++) for (let q = 0; q < 3; q++) { const s = [0, 0, 0], a = fn[i], la = len(a); at.get(key(tris[i * 3 + q])).forEach(j => { const b = fn[j]; if ((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / la / len(b) >= cos) for (let e = 0; e < 3; e++) s[e] += b[e]; }); const l = len(s); P.push(...tris[i * 3 + q]); N.push(s[0] / l, s[1] / l, s[2] / l); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); return g;
  }
  /* 一圈一圈的點 → 三角形。rows 由上往下、每圈從上面看是順時針 → 面朝外 */
  const gridTris = (rows, closed) => { const t = []; for (let j = 0; j + 1 < rows.length; j++) { const A = rows[j], B = rows[j + 1], n = A.length; for (let i = 0; i < (closed ? n : n - 1); i++) { const e = (i + 1) % n; t.push(A[i], A[e], B[i], A[e], B[e], B[i]); } } return t; };

  /* 巨石：圓角方塊再啃掉幾角、整面鼓起與風蝕的溝。座標：y 向上、腳在 y=0、+z 是正面 */
  function sculpt(key, cell, make) {
    const M = new SG.SDF.Model({ fixed: true, cell: cell, aoScale: cell * 9, matSoft: .02, dispMax: cell * 2.4 }), P = SG.SDF.P;
    M.bone('root', null, [0, 0, 0]).mat('s', { color: [.5, .5, .5] });
    make((prim, o) => M.add(prim, Object.assign({ mat: 's' }, o)), P);
    M.build(); return SG.SDF.slim(M.geometry, 'duel', key);
  }
  const N3 = SG.SDF.noise3;
  /* 石面：一片一片剝落的平臺（雜訊切成階梯）加少量細顆粒。單純的平滑雜訊會像融掉的蠟 */
  const wear = (a, s, d) => (x, y, z) => { const n = N3(x * s + d, y * s * .7, z * s) * 2.2 + .37, q = Math.floor(n), e = n - q; return a * ((q + smooth(.38, .62, e)) / 2.2 - .2) + a * 2.4 * N3(x * .62 + d * 1.7, y * .55, z * .62) + a * .22 * N3(x * s * 3.6, y * s * 3 + d, z * s * 3.6); };
  /* 鑿出來的石塊：小圓角方塊，再沿著稜角斜斜削掉幾片（削面是平的，稜線才利）。c 中心、h 半尺寸、r 旋轉 */
  function hew(add, P, c, h, r, seed, n, a, k) {
    const R = SG.rng(seed); add(P.box(c, h, .045, r), { disp: wear(a || .07, 1.15, seed * .37), k: k === undefined ? .02 : k });
    for (let i = 0; i < n; i++) {
      const sx = i % 2 ? 1 : -1, sz = (i >> 1) % 2 ? 1 : -1, d = .13 + R() * R() * .30, L = .5, y = c[1] + (R() * 2 - 1) * h[1] * .95, H = .25 + R() * h[1] * .42, q = .5 + R() * .6, dx = Math.sin(q) * sx, dz = Math.cos(q) * sz;
      add(P.box([c[0] + sx * h[0] + dx * (L - d) - (r[2] || 0) * (y - c[1]), y, c[2] + sz * h[2] + dz * (L - d) + (r[0] || 0) * (y - c[1])], [L, H, L], .02, [(R() - .5) * .5, Math.atan2(dx, dz), (R() - .5) * .35]), { sub: true, k: .015 });
    }
  }
  const cut = (add, P, c, h, r, k) => add(P.box(c, h, .02, r), { sub: true, k: k || .015, disp: wear(.05, 1.6, c[0] + 5) });
  const STONES = {
    // 高聳的立石：兩側往上收，頂端斜斜斷掉一角
    monoA: () => sculpt('monoA', .085, (add, P) => {
      hew(add, P, [0, 2.9, 0], [.90, 3.25, .54], [0, 0, 0], 31, 7, .05);
      cut(add, P, [-1.84, 4.6, 0], [1, 4, 2], [0, .06, -.085]); cut(add, P, [1.86, 4.9, 0], [1, 4, 2], [0, -.09, .105]); cut(add, P, [.2, 5.2, -1.50], [2, 3, 1], [.05, -.08, 0]); cut(add, P, [0, 5.2, 1.52], [2, 3, 1], [-.055, .05, 0]);
      cut(add, P, [-.70, 6.42, 0], [1.6, .7, 2], [.10, .12, .50]); cut(add, P, [.85, 6.30, .1], [.6, .5, 2], [-.1, 0, -.62]); cut(add, P, [.98, 3.4, .62], [.42, .75, .36], [.25, .7, .12]);
      hew(add, P, [.05, -.02, .08], [1.12, .30, .86], [.02, .10, .02], 7, 4, .045);
    }),
    // 攔腰折斷的：斷面是一階一階的
    monoB: () => sculpt('monoB', .08, (add, P) => {
      hew(add, P, [0, 1.45, 0], [.80, 2.0, .58], [0, 0, 0], 52, 6, .05);
      cut(add, P, [-.70, 3.42, 0], [.72, .80, 2], [.05, .1, .10]); cut(add, P, [.30, 3.78, 0], [1.2, .55, 2], [-.12, 0, -.30]); cut(add, P, [1.82, 2.6, 0], [1, 3, 2], [0, .05, .07]); cut(add, P, [.98, 2.75, .45], [.34, .75, .5], [.1, .5, .16]); cut(add, P, [-1.86, 2.4, 0], [1, 3, 2], [0, -.05, -.06]);
      hew(add, P, [-.05, -.04, .02], [1.06, .28, .88], [0, -.12, .02], 9, 4, .045);
    }),
    // 石門：兩根墩子扛一塊過梁，過梁裂過、往一邊沉
    arch: () => sculpt('arch', .095, (add, P) => {
      hew(add, P, [-1.75, 2.35, 0], [.66, 2.55, .60], [0, .08, -.02], 14, 6, .055); hew(add, P, [1.75, 2.25, .04], [.60, 2.45, .62], [.015, -.10, .035], 23, 6, .055);
      hew(add, P, [-1.02, 5.36, .02], [1.62, .50, .70], [.02, .03, -.035], 35, 5, .055); hew(add, P, [1.62, 5.20, .05], [1.02, .47, .66], [-.03, -.05, -.10], 41, 4, .055);
      cut(add, P, [-2.72, 5.9, 0], [.5, .5, 2], [.1, .1, .75]); cut(add, P, [2.75, 5.72, .4], [.5, .42, .7], [.3, .5, -.5]); cut(add, P, [.35, 5.98, .5], [.55, .22, .5], [.2, .2, -.12]);
      hew(add, P, [-1.75, -.04, 0], [.98, .28, .94], [0, .15, .01], 5, 4, .045); hew(add, P, [1.78, -.04, .05], [.95, .26, .96], [0, -.12, 0], 6, 4, .045);
    }),
    // 倒在地上的一截，斷成兩塊
    fallen: () => sculpt('fallen', .08, (add, P) => {
      hew(add, P, [-1.12, .40, 0], [1.10, .52, .62], [.10, .06, .05], 61, 4, .05); hew(add, P, [1.28, .30, .22], [.88, .48, .58], [-.16, -.30, -.09], 71, 4, .05);
      cut(add, P, [.14, .8, .1], [.16, .9, 1.2], [.1, .22, .25]); cut(add, P, [-2.25, 1.05, .2], [.5, .42, 1], [.2, .3, .5]);
    }),
    // 石臺邊緣的矮石
    kerb: () => sculpt('kerb', .05, (add, P) => { hew(add, P, [0, .15, 0], [.84, .33, .35], [.02, 0, .01], 81, 3, .03); cut(add, P, [.86, .52, .2], [.30, .2, .4], [.2, .4, .5]); })
  };

  const rimAt = a => {                                                   // 石臺的邊：不規則，有幾處崩掉一大口。a = 從正後方往右量
    const n = N3(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 4.2) * .75 + N3(Math.cos(a) * 4.1, Math.sin(a) * 4.1, 1.2) * .42, bite = (c, w, d) => d * Math.exp(-Math.pow(Math.atan2(Math.sin(a - c), Math.cos(a - c)) / w, 2));
    return 12.45 + n - bite(.52, .16, 1.25) - bite(-1.85, .2, 1.1) - bite(2.55, .14, .8);
  };
  duel.rim = rimAt;
  const FIRES = duel.fires = [new V3(-7.7, 1.33, -5.6), new V3(8.5, 1.33, -4.2), new V3(9.0, 1.33, 5.6)];

  function buildRocks() {
    const pile = new Pile(), R = SG.rng(90210), M4 = (x, y, z, ry, s, rx, rz) => new T.Matrix4().compose(new V3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), Array.isArray(s) ? new V3(...s) : new V3(s, s, s));
    const spots = [], geo = {}; Object.keys(STONES).forEach(k => { geo[k] = STONES[k](); });      // spots = 柱腳：畫地上的陰影用
    const stand = (k, x, z, face, s, o, rx, rz) => { pile.put(geo[k], M4(x, o.y || 0, z, face, s, rx, rz), o); spots.push([x, z, o.spot || 1.5]); };
    const face = (x, z, off) => Math.atan2(-x, -z) + (off || 0);         // 正面朝場地中心，各自歪一點
    // 後半圈：左邊留一道缺口給夕陽
    stand('arch', 5.6, -9.6, face(5.6, -9.6, .16), 1, { tone: .98, spot: 2.4 }, 0, .015);
    stand('monoA', -7.9, -8.1, face(-7.9, -8.1, .1), [1.05, 1.06, 1.05], { tone: 1.05, carve: { u: .1, w: 1.25, amt: .9 } }, -.05, .055);
    stand('monoB', -10.6, -3.6, face(-10.6, -3.6, -.2), 1.12, { tone: .92, carve: { u: .4, w: 1.2, amt: .8 } }, .03, -.05);
    stand('monoA', 10.3, -5.6, face(10.3, -5.6, -.14), [-.92, .80, .95], { tone: .94, carve: { u: .7, w: 1.25, amt: .9 } }, -.10, .02);
    stand('monoB', 11.0, .6, face(11, .6, .25), [-1, .92, 1], { tone: 1.06 }, .05, .08);
    stand('monoB', -1.0, -11.2, face(-1, -11.2, .5), [.8, .55, .9], { tone: .95 }, -.05, .1);
    stand('fallen', -9.6, 2.9, 1.15, 1, { tone: 1.0, spot: 1.9 }); stand('fallen', 8.3, 9.0, -.5, [-.9, .9, .9], { tone: .9, spot: 1.7 });
    // 玩家背後：回頭、從場外拍過來都要有東西
    stand('monoA', -6.6, 9.9, face(-6.6, 9.9, -.1), [.95, .70, 1], { tone: .97, carve: { u: .25, w: 1.25, amt: .8 } }, .06, -.04); stand('monoB', 3.6, 11.3, face(3.6, 11.3, .2), 1.05, { tone: 1.03 }, -.03, .05);
    // 邊緣的矮石：東倒西歪、缺了幾塊
    [[-2.62, 0], [-2.34, .1], [-2.05, 0], [-1.52, -.1], [-1.28, .05], [-.60, 0], [-.40, .12], [.28, 0], [.80, -.05], [1.18, .1], [1.72, 0], [1.98, .08], [2.24, -.1], [2.82, 0], [3.08, .05]].forEach(([a, w], i) => {
      const r = rimAt(a) - .62 - (i % 3) * .1, x = Math.sin(a) * r, z = -Math.cos(a) * r, off = i % 5 === 2;
      pile.put(geo.kerb, M4(x, off ? -.10 : -.04, z, -a + w + (off ? .35 : 0), [i % 2 ? 1 : -.94, .9 + R() * .35, .95], off ? .22 : 0, (R() - .5) * .1), { tone: .9 + R() * .2, moss: .8 }); spots.push([x, z, .8]);
    });
    // 碎石：二十面體壓扁、扭歪
    const ico = new T.IcosahedronGeometry(1, 0).attributes.position;
    const chip = seed => { const t = []; for (let i = 0; i < ico.count; i++) { const v = [ico.getX(i), ico.getY(i), ico.getZ(i)], q = 1 + .42 * N3(v[0] * 1.1 + seed, v[1] * 1.1, v[2] * 1.1); t.push([v[0] * q, v[1] * q * .62, v[2] * q * .85]); } return facets(t.filter((_, i) => { const b = i - i % 3; return Math.max(t[b][1], t[b + 1][1], t[b + 2][1]) > -.12; }), .5); };
    const chips = [chip(1.3), chip(5.1), chip(9.7)];
    [[-7.0, -6.5, .34], [-6.2, -7.4, .16], [-8.8, -6.2, .22], [3.6, -8.3, .42], [4.5, -8.0, .2], [7.0, -7.9, .28], [2.3, -9.7, .24], [-3.1, -10.4, .3], [9.8, -3.0, .26], [9.2, 2.0, .2], [-9.2, -.6, .3], [-8.1, 4.3, .22], [6.9, 8.0, .24], [9.2, 7.4, .3], [-5.2, 8.7, .2], [2.2, 10.0, .22], [-10.6, .9, .2], [-5.8, -4.6, .09]].forEach(([x, z, s], i) => {
      pile.put(chips[i % 3], M4(x, s * .22, z, i * 2.4, s, (i % 4 - 1.5) * .12, 0), { tone: .88 + (i % 5) * .06, moss: .35 }); if (s > .19) spots.push([x, z, s * 1.5]);
    });
    // 懸崖：從邊緣往下，一層一層的岩架
    const N = 44, rows = [], lev = [[.02, 0], [-.62, .30], [-1.7, -.35], [-3.3, .75], [-5.6, .9], [-9.5, 2.6]];
    lev.forEach(([y, out], j) => { const row = []; for (let i = 0; i < N; i++) { const a = i / N * TAU, r0 = rimAt(a), c = Math.cos(a), s = Math.sin(a), big = Math.round((N3(s * 2.6, c * 2.6, j * .35) * 1.5 + .2) * 2) / 2, w = j ? big * .62 * Math.min(1, j * .5) + N3(s * 7, c * 7, j) * .22 : 0, r = r0 + out + w; row.push([s * r, y + (j ? N3(s * 4, c * 4, j * 2 + 9) * .24 : -.03 - .10 * Math.max(0, N3(s * 3.1, c * 3.1, 2.2))), -c * r]); } rows.push(row); });
    pile.put(facets(gridTris(rows, true), .62), new T.Matrix4(), { tone: .86, moss: .5, ao: (x, y) => 1 - .35 * smooth(-.3, -3, y) });
    // 石火盆：短石柱托著石盆，盆口缺一塊
    const prof = [[.02, 1.17, 3], [.30, 1.12, 3], [.37, 1.24, 0], [.47, 1.24, 0], [.46, 1.11, 0], [.17, .80, 0], [.19, .27, 0], [.33, .16, 0], [.36, 0, 0]];
    FIRES.forEach((p, k) => {
      const B = 7, up = prof.map(q => { const o = []; for (let i = 0; i < B; i++) { const a = i / B * TAU + .2, n = 1 + .06 * N3(Math.cos(a) * 2 + k * 3, q[1] * 3, Math.sin(a) * 2), cut = q[1] > 1.2 && i === (k * 3 + 2) % B ? .13 : 0; o.push([Math.sin(a) * q[0] * n, q[1] - cut, -Math.cos(a) * q[0] * n]); } return o; });
      const m = M4(p.x, 0, p.z, k, 1.05, .02, -.02);
      pile.put(facets(gridTris(up.slice(0, 3), true), 1.4), m, { kind: 3 }); pile.put(facets(gridTris(up.slice(2), true), .7), m, { tone: .9, moss: .4, ao: (x, y) => .7 + .3 * smooth(0, .3, y) }); spots.push([p.x, p.z, .8]);
    });
    return { geo: pile.done(), spots: spots };
  }

  /* 柱腳、碎石底下的接觸陰影：一張 128² 的小圖，涵蓋 28 公尺見方 */
  function aoTex(spots) {
    const S = 128, c = canvas(S, S), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
    spots.forEach(([x, z, r]) => { const px = (x + 14) / 28 * S, py = S - (z + 14) / 28 * S, rr = r * 1.35 / 28 * S, q = g.createRadialGradient(px, py, 0, px, py, rr); q.addColorStop(0, 'rgba(0,0,0,.86)'); q.addColorStop(.5, 'rgba(0,0,0,.6)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.beginPath(); g.arc(px, py, rr, 0, TAU); g.fill(); });
    const a = g.getImageData(0, 0, S, S).data, o = new Uint8Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) o[y * S + x] = a[((S - 1 - y) * S + x) * 4];
    return redTex(o, S, S, false);
  }

  const WV = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = mat3(modelMatrix) * objectNormal;'); };
  /* 高度 → 擾動法線（螢幕導數，跟怪物材質同一套公式）；後面接高光抗鋸齒 */
  const BUMP = (H, k) => `
{
  vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp), R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1);
  vec2 dH = vec2(dFdx(${H}), dFdy(${H})); vec3 gr = sign(det) * (dH.x * R1 + dH.y * R2);
  normal = normalize(abs(det) * normal - gr * ${k || '1.0'});
}
{ vec3 aaX = dFdx(normal), aaY = dFdy(normal); float aaV = min(0.45, 3.0 * (dot(aaX, aaX) + dot(aaY, aaY))); roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + aaV, 0.0, 1.0)); }`;
  /* 遠處的空氣：跟天空同一支函式；山腳、崖底沒入雲海 */
  const AIR = sea => `
{
  vec3 e = vW - cameraPosition; float dist = length(e); vec2 h = normalize(e.xz + 1e-5);
  ${sea ? `if (vW.y < -0.4 && uBake < 0.5) {
    float lod = clamp(log2(dist * 0.02), 0.0, 5.0), hh = seaH(vW.xz, lod);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, seaCol(vW.xz, vW.y + 0.6, h, lod, 0.0), smoothstep(1.5, -1.0, vW.y - hh));
  }` : ''}
  float fa = 1.0 - exp(-max(dist - 5.0, 0.0) * (0.0042 + 0.0014 * uStorm));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, duelHaze(h), fa);
}`;

  function rockMat() {
    const m = new T.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.customProgramCacheKey = () => 'duel-rock';
    m.onBeforeCompile = s => {
      bind(s.uniforms); WV(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK, aC; varying vec4 vK, vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aK; vC = aC;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW, vWN; varying vec4 vK, vC; uniform sampler2D tRock, tRune; uniform float uRune, uFire, uBake; uniform vec3 uRuneCol; float gH = 0.0, gR = 0.8, gGlow = 0.0, gHot = 0.0; vec3 gBake = vec3(0.0);
${SKY}`).replace('#include <map_fragment>', `
{
  vec3 n = normalize(vWN), w = pow(abs(n), vec3(5.0)); w /= w.x + w.y + w.z; vec3 q = vW * 0.36 * vC.w;
  vec3 a = texture2D(tRock, q.zy).rgb * w.x + texture2D(tRock, q.xz).rgb * w.y + texture2D(tRock, q.xy).rgb * w.z;
  vec3 q2 = q * 3.9 + 0.37; vec3 b = texture2D(tRock, q2.zy).rgb * w.x + texture2D(tRock, q2.xz).rgb * w.y + texture2D(tRock, q2.xy).rgb * w.z;
  vec2 side = abs(n.x) > abs(n.z) ? vW.zy : vW.xy;
  vec3 g = texture2D(tNoise, side * 0.11 * vC.w + 0.3).rgb;
  float streak = texture2D(tNoise, vec2(side.x * 0.55 * vC.w, side.y * 0.045 * vC.w)).r, strata = texture2D(tNoise, vec2(side.x * 0.03, vW.y * 0.42 * vC.w + g.r * 0.25)).g;
  a = mix(a, max(a, vec3(0.40, 0.36, 0.40)), 0.75);                                                      // 貼圖上有個很深的洞，每隔三公尺重複一次會露餡
  // 一片一片剝落：雜訊切成階梯，邊緣是一道崖。大片、小片兩層；網格減面之後，石頭的手感全靠這裡
  vec2 fp = w.y > 0.55 ? vW.xz : side; vec3 s1 = texture2D(tNoise, fp * vec2(0.115, 0.085) + 0.21).rgb, s2 = texture2D(tNoise, fp * vec2(0.34, 0.25) + 0.63).rgb;
  float t1 = s1.r * 7.0 + (b.r - 0.5) * 0.35 + (a.r - 0.5) * 0.5, t2 = s2.g * 6.0 + (b.r - 0.5) * 0.4, f1 = fract(t1), f2 = fract(t2), e1 = smoothstep(0.40, 0.60, f1), e2 = smoothstep(0.36, 0.64, f2);
  float flake = (floor(t1) + e1) * 0.042 + (floor(t2) + e2) * 0.014, lip = (1.0 - abs(e1 * 2.0 - 1.0)) + 0.5 * (1.0 - abs(e2 * 2.0 - 1.0));
  float px = max(length(dFdx(vW)), length(dFdy(vW))), kF = smoothstep(0.022, 0.005, px), kM = smoothstep(0.075, 0.016, px);      // 比像素還細的凹凸淡掉，不然會變成顆粒
  gH = (a.r - 0.5) * 0.10 * kM + (b.r - 0.5) * 0.030 * kF + (strata - 0.5) * 0.10 * (1.0 - w.y) * kM + flake * kM; gH /= vC.w;
  float tone = vK.x * (0.42 + 1.12 * a.g) * (0.66 + 0.68 * b.g);
  vec3 c = mix(vec3(0.150, 0.142, 0.134), vec3(0.205, 0.190, 0.168), smoothstep(0.35, 0.68, g.r)) * tone;
  c *= 0.86 + 0.30 * fract(floor(t1) * 0.37 + 0.2); c = mix(c, c * 1.30 + 0.012, lip * 0.30 * smoothstep(0.35, 0.7, b.g));      // 每一片新舊不同；崩口的稜線顏色淺
  c *= mix(1.0, 0.52, smoothstep(0.50, 0.66, streak) * (1.0 - w.y));                                      // 雨水流下來的痕跡
  c = mix(c, vec3(0.27, 0.26, 0.225) * (0.5 + b.g), smoothstep(0.60, 0.72, g.g + (b.r - 0.5) * 0.35) * 0.42);   // 地衣
  float crev = smoothstep(0.42, 0.24, a.r); c *= 1.0 - 0.42 * crev; gR = 0.80 + 0.22 * (a.b - 0.5) + 0.1 * crev;
  float moss = smoothstep(0.52, 0.86, n.y * 0.75 + (0.62 - a.r) * 0.55 + (g.b - 0.5) * 0.35 + 0.30 * smoothstep(1.0, 0.0, vW.y) * step(-0.2, vW.y)) * vK.y;
  c = mix(c, mix(vec3(0.034, 0.046, 0.017), vec3(0.075, 0.082, 0.028), b.g), moss); gH += moss * 0.012 * b.r * kF; gR = mix(gR, 0.97, moss);
  if (vC.z > 0.01 && vK.z < 0.5) {                                                                        // 立石上的刻文：風化到只剩一部分
    float e = texture2D(tRune, vec2(vC.x, vC.y)).r, m = vC.z * smoothstep(0.0, 0.06, vC.y) * smoothstep(1.0, 0.94, vC.y) * smoothstep(0.70, 1.6, vW.y) * smoothstep(5.4, 4.2, vW.y) * smoothstep(0.32, 0.50, g.b * 0.6 + a.r * 0.5);
    float cut = smoothstep(0.42, 0.74, e) * m; gH -= cut * 0.03 * kF; c *= 1.0 - 0.62 * cut; gGlow = (cut + 0.22 * smoothstep(0.1, 0.5, e) * m) * 0.30;
  }
  if (vK.z > 2.5 && vK.z < 3.5) { float k = smoothstep(0.35, 0.7, b.r * 0.7 + a.g * 0.4); c = vec3(0.012); gBake = vec3(0.0, 0.15 + 1.5 * k * k, 1.0); gHot = gBake.y * uFire * (0.75 + 0.35 * sin(uTime * 2.3 + vW.x * 9.0 + vW.z * 7.0)); }
  gBake.x = gGlow; diffuseColor.rgb = c * vK.w;
}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR, 0.3, 1.0);')
        .replace('#include <normal_fragment_maps>', BUMP('gH'))
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uRuneCol * gGlow * uRune * (0.7 + 0.3 * sin(uTime * 1.1 + vW.x)) + vec3(1.5, 0.42, 0.07) * gHot;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vK.w; reflectedLight.indirectSpecular *= vK.w * vK.w; { float mx = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b)); reflectedLight.directSpecular *= min(1.0, 0.6 / (mx + 1e-4)); }')
        .replace('#include <fog_fragment>', AIR(true));
    };
    return m;
  }

  /* ---------- 地面 ---------- */
  function floorGeo() {
    const N = 64, P = [], I = [], ring = r => { for (let i = 0; i < N; i++) { const a = i / N * TAU, q = typeof r === 'number' ? r : rimAt(a) + .06, s = Math.sin(a), c = Math.cos(a); P.push(s * q, q > 11 ? -.02 - .12 * Math.max(0, N3(s * 3.1, c * 3.1, 2.2)) : 0, -c * q); } };
    P.push(0, 0, 0); ring(5.5); ring(10.6); ring(null);
    for (let i = 0; i < N; i++) { const e = (i + 1) % N; I.push(0, 1 + e, 1 + i); for (let j = 0; j < 2; j++) { const a = 1 + j * N + i, b = 1 + j * N + e, c = a + N, d = b + N; I.push(a, b, c, b, d, c); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
  }
  function floorMat() {
    const X = SG.assets.tex, m = new T.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.customProgramCacheKey = () => 'duel-floor';
    m.onBeforeCompile = s => {
      bind(s.uniforms, { tFC: { value: X.tex_floor_col }, tFN: { value: X.tex_floor_nrm }, tFA: { value: X.tex_floor_arm } }); WV(s);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW, vWN; uniform sampler2D tRock, tRune, tFC, tFN, tFA, tAO; uniform float uRune, uBake; uniform vec3 uRuneCol; vec3 gBake = vec3(0.0); float gH = 0.0, gR = 0.8, gWet = 0.0, gAO = 1.0; vec2 gN = vec2(0.0); vec3 gGlow = vec3(0.0);
${SKY}
float h1(float x){ return fract(sin(x * 91.7 + 3.1) * 4375.85); }
/* 中央的石板：一圈一圈切成扇形，縫不直、大小不一。傳回 (離縫多遠, 編號, 這圈的內徑, 外徑) */
vec4 slabs(vec2 p, vec3 w){
  float r = length(p) + (w.x - 0.5) * 0.16, a = atan(p.x, p.y) / 6.2831853 + 0.5 + (w.y - 0.5) * 0.05 / max(r, 1.0), r0, r1, n, c;
  if (r < 1.25) { r0 = 0.0; r1 = 1.25; n = 1.0; c = 0.0; } else if (r < 2.45) { r0 = 1.25; r1 = 2.45; n = 9.0; c = 1.0; } else if (r < 3.74) { r0 = 2.45; r1 = 3.74; n = 13.0; c = 2.0; }
  else if (r < 4.98) { r0 = 3.74; r1 = 4.98; n = 19.0; c = 3.0; } else { r0 = 4.98; r1 = 5.55; n = 41.0; c = 4.0; }
  float k = a * n + h1(c), id = mod(floor(k), n), f = fract(k), da = min(f, 1.0 - f) * 6.2831853 / n * r; if (n < 2.0) da = 9.0;
  float dr = min(r0 > 0.0 ? r - r0 : 9.0, r1 - r), d = min(dr, da), e = max(0.0, 0.05 - abs(dr - da)); d -= e * e * 5.0;
  return vec4(d, id + c * 57.0, r0, r1);
}`).replace('#include <map_fragment>', `
{
  vec2 p = vW.xz; float r = length(p), px = max(length(dFdx(p)), length(dFdy(p))), aa = atan(p.x, -p.y);
  vec3 w0 = texture2D(tNoise, p * 0.043 + 0.17).rgb, w1 = texture2D(tNoise, p * 0.21 + 0.4).rgb;
  vec2 fu = mat2(0.955, 0.296, -0.296, 0.955) * p / 2.6;
  vec3 fc = texture2D(tFC, fu).rgb, fa = texture2D(tFA, fu).rgb; vec2 fn = texture2D(tFN, fu).xy * 2.0 - 1.0;
  vec3 k1 = texture2D(tRock, p * 0.31).rgb, k2 = texture2D(tRock, p * 1.27 + 0.3).rgb;
  float inC = smoothstep(5.55 + 0.012 + px, 5.55 - 0.012 - px, r + (w1.x - 0.5) * 0.16);
  vec4 sl = slabs(p, w1); float hs = h1(sl.y), hs2 = h1(sl.y + 11.3);
  // 外圍：不規則石板貼圖。中央：打磨過的扇形石板，表面用岩石的細節
  vec3 base = vec3(0.178, 0.168, 0.155);
  vec3 cIn = base * (0.70 + 0.55 * hs) * (0.45 + 1.06 * k1.g) * (0.70 + 0.60 * k2.g) * mix(vec3(0.94, 0.98, 1.06), vec3(1.06, 1.0, 0.92), hs2);
  vec3 cOut = base * 1.06 * (0.24 + 2.1 * pow(max(dot(fc, vec3(0.33)), 0.0), 0.8)) * (0.68 + 0.62 * w0.r) * (0.75 + 0.5 * k2.g);
  float jw = 0.016 + 0.030 * w1.z * w1.z + 0.05 * smoothstep(0.60, 0.80, k1.r * 0.6 + w1.y * 0.5);        // 縫：有的地方崩角變寬
  float seamIn = smoothstep(jw + 0.014 + px, jw - px * 0.4, sl.x) * inC, seamOut = smoothstep(0.42, 0.16, fa.r) * (1.0 - inC), seam = max(seamIn, seamOut);
  vec3 c = mix(cOut, cIn, inC);
  // 起伏用螢幕導數算法線，比一個像素還細的凹凸會變成 2×2 的顆粒、虛線 → 依像素蓋到多大一塊地淡掉（kF 細紋、kM 中等）
  float kF = smoothstep(0.0125, 0.003, px), kM = smoothstep(0.065, 0.010, px);
  gH = mix((k2.r - 0.5) * 0.014 * kF, (k1.r - 0.5) * 0.034 * kM + (k2.r - 0.5) * 0.013 * kF + smoothstep(0.10, 0.0, sl.x) * -0.014 * kM, inC) - seamIn * 0.030 * kM;
  gN = mix(fn * vec2(1.0, -1.0) * 0.85, (vec2(hs, hs2) - 0.5) * 0.055, inC);
  gR = mix(0.55 + 0.42 * fa.g, 0.66 + 0.42 * (k1.b - 0.5) + 0.16 * (k2.b - 0.5), inC);
  // 裂縫：雜訊的等高線，粗細不一，會斷
  float cr = abs(texture2D(tNoise, p * 0.057 + 0.61).r - 0.5) * 2.0, crw = 0.016 * smoothstep(0.45, 0.7, w1.x); float crack = smoothstep(crw + 0.012, crw * 0.3, cr) * step(0.0001, crw);
  c *= 1.0 - 0.72 * crack; gH -= crack * 0.03 * kF;
  // 符文環
  float dead = smoothstep(0.30, 0.44, w0.g * 0.55 + w1.r * 0.45 + 0.05 * hs), worn = smoothstep(0.24, 0.52, k1.r * 0.5 + w1.b * 0.5);
  float slip = (hs - 0.5) * 0.05 * step(3.0, sl.y / 57.0), rv = (r + slip - 3.80) / 1.12; vec2 ru = vec2((aa + slip * 0.35) / 6.2831853 * 3.0, 1.0 - rv);
  float e = texture2D(tRune, ru).r * step(0.0, rv) * step(rv, 1.0);
  // 內圈：斷斷續續的七芒星，跟兩道細圓
  float cc = 3.52 * 0.6235, ph = acos(clamp(cc / max(r, cc), 0.0, 1.0)), sg = 6.2831853 / 7.0;
  float s1 = abs(mod(aa - ph + sg * 0.5, sg) - sg * 0.5), s2 = abs(mod(aa + ph + sg * 0.5, sg) - sg * 0.5), star = min(s1, s2) * r * sin(ph) + step(3.52, r) + step(r, cc + 0.02);
  float wob = (w1.x - 0.5) * 0.05, ringA = abs(r + wob - 3.56), ringB = abs(r - wob - 1.52), ln = min(min(star, ringA), ringB);
  float lw = 0.013 + 0.008 * w1.z, thin = smoothstep(lw + px * 0.8 + 0.006, lw - px * 0.5, ln), haloL = exp(-ln * 13.0) * step(r, 3.8);
  float broken = step(0.16, h1(sl.y + 3.7)), dim = 0.35 + 0.65 * step(0.34, h1(sl.y + 7.9));
  float carve = max(smoothstep(0.42, 0.74, e), thin) * dead * broken * (0.45 + 0.55 * worn), vein = max(smoothstep(0.66, 0.98, e), smoothstep(lw * 0.62 + px * 0.8, 0.0, ln)) * mix(0.75, smoothstep(0.24, 0.62, k2.r * 0.55 + k1.b * 0.45), kF);
  c *= 1.0 - 0.60 * carve; gH -= carve * 0.014 * smoothstep(0.013, 0.004, px); gR = mix(gR, 0.9, carve);
  float flow = texture2D(tNoise, vec2(aa * 0.9, r * 0.35 - uTime * 0.05)).r, br = (0.55 + 0.45 * sin(uTime * 1.15 + aa * 2.0 + hs * 6.28)) * (0.55 + 0.9 * flow);
  float still = dead * broken * dim * (1.0 - 0.8 * seam), live = still * mix(br, 1.0, uRune * uRune * 0.6), halo = 0.16 * carve + (0.20 * smoothstep(0.02, 0.5, e) + 0.15 * haloL) * dead * broken * (0.3 + 1.3 * k1.g);
  // 光從溝底透出來：中間一絲最亮、溝壁暗、外面一層淡淡的暈；顏色壓飽和，亮起來才不會變成粉筆線
  vec3 rcol = uRuneCol * uRuneCol * vec3(0.9) + uRuneCol * 0.10;
  gGlow = (mix(rcol, uRuneCol, 0.30) * vein * carve * 1.5 + rcol * halo) * live * (0.08 * uRune + 1.75 * uRune * uRune);
  // 青苔、縫裡的泥
  float mossy = smoothstep(0.46, 0.62, w0.b * 0.55 + w1.g * 0.35 + seam * 0.30 + smoothstep(6.0, 11.5, r) * 0.10 - inC * 0.05), soil = seam * 0.8;
  c = mix(c, vec3(0.034, 0.029, 0.022) * (0.6 + k2.g), soil);
  float mo = mossy * clamp(seam * 1.3 + smoothstep(0.52, 0.66, w1.g * 0.6 + k1.r * 0.45), 0.0, 1.0); c = mix(c, mix(vec3(0.036, 0.047, 0.018), vec3(0.082, 0.088, 0.032), k2.g), mo * 0.9); gR = mix(gR, 0.97, mo); gH += mo * 0.010 * k2.r * kF;
  // 積水：低處才有，邊緣是一圈濕痕
  float low = w0.r * 0.62 + texture2D(tNoise, p * 0.095 + 0.77).g * 0.40 - 0.10 * (k1.r - 0.5) - 0.06 * mo + 0.035 * seam;
  gWet = smoothstep(0.560, 0.578, low); float damp = smoothstep(0.47, 0.565, low);
  c *= 1.0 - 0.50 * damp - 0.15 * gWet; gR = mix(gR, 0.34, damp * 0.75 * (1.0 - mo)); gR = mix(gR, 0.07, gWet); gH *= 1.0 - gWet * 0.97; gN *= 1.0 - gWet * 0.97; gGlow *= 1.0 - 0.35 * gWet; gBake = vec3(vec2(vein * carve * 1.5, halo) * still * (1.0 - 0.35 * gWet), hs);
  gAO = texture2D(tAO, p / 28.0 + 0.5).r * mix(1.0, 0.55 + 0.45 * fa.r, 1.0 - inC) * (1.0 - 0.45 * seam);
  diffuseColor.rgb = c;
}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR, 0.06, 1.0);')
        .replace('#include <normal_fragment_maps>', `normal = normalize(normal + mat3(viewMatrix) * vec3(gN.x, 0.0, gN.y));` + BUMP('gH') + `
if (gWet > 0.01) { vec2 rp = vW.xz * 1.9 + uTime * vec2(0.05, 0.11); vec2 rn = (texture2D(tNoise, rp).rg + texture2D(tNoise, rp * 2.3 - uTime * 0.13).gb - 1.0) * (0.02 + 0.05 * uWind); normal = normalize(mix(normal, mat3(viewMatrix) * normalize(vec3(rn.x, 1.0, rn.y)), gWet)); }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;')
        .replace('#include <aomap_fragment>', `
reflectedLight.indirectDiffuse *= gAO; reflectedLight.directDiffuse *= 0.35 + 0.65 * gAO; reflectedLight.indirectSpecular *= gAO * (1.0 - gWet); { vec3 sp = reflectedLight.directSpecular * (0.3 + 0.7 * gAO); float mx = max(sp.r, max(sp.g, sp.b)); reflectedLight.directSpecular = sp * min(1.0, mix(0.70, 0.48, gWet) / (mx + 1e-4)); }      // 壓亮度、不動色相：逐通道截會變成死白
if (gWet > 0.01) {
  vec3 V = normalize(vW - cameraPosition), wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz), rr = reflect(V, wn); rr.y = abs(rr.y);
  float fr = 0.03 + 0.97 * pow(1.0 - clamp(dot(-V, wn), 0.0, 1.0), 5.0);
  totalEmissiveRadiance += min(duelSky(normalize(rr), 1.5), vec3(1.5)) * fr * gWet * (0.4 + 0.6 * gAO);
}`)
        .replace('#include <fog_fragment>', AIR(false) + `
if (uBake < 0.5) { // 雲從崖邊漫上來，貼著地面流
  float r = length(vW.xz); vec2 q = vW.xz * 0.07 + uTime * vec2(0.010, 0.006) * (0.5 + uWind);
  float n = textureLod(tCloud, q, 0.0).r * 0.65 + textureLod(tCloud, q * 2.7 + 0.3, 0.0).g * 0.35, lap = smoothstep(9.2, 13.4, r + (n - 0.5) * 7.0) * (0.45 + 0.35 * uWind) + smoothstep(0.52, 0.80, n) * smoothstep(3.0, 9.0, r) * 0.16;
  vec2 h = normalize(vW.xz - cameraPosition.xz + 1e-5);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(0.115, 0.135, 0.17), duelHaze(h) * 0.9, 0.55) * (0.65 + 0.7 * n), clamp(lap, 0.0, 0.8));
}`);
    };
    return m;
  }

  /* ---------- 草：石縫與矮石腳邊的枯草。一叢一張方片，貼圖只取葉子的疏密，越靠兩側、越往上越稀 ---------- */
  function grassGeo() {
    const R = SG.rng(313), P = [], Q = [], W = [], I = [], tuft = (x, z, s, lush) => {
      const t = R() * TAU, row = (R() * 4) | 0, u0 = .06 + R() * .62, tone = .7 + R() * .5, b = P.length / 3, h = s * (.75 + R() * .5);
      [[-1, 0], [1, 0], [-1, 1], [1, 1]].forEach(q => { P.push(x + Math.cos(t) * q[0] * s * .62, -.02 + q[1] * h, z + Math.sin(t) * q[0] * s * .62); Q.push(u0 + (q[0] * .5 + .5) * .24, (row + .03 + q[1] * .95) / 4); W.push(q[0], q[1], tone, lush); }); I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    };
    // 一簇一簇長：先挑地點，每處三到六叢，高矮不一
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU + (R() - .5) * .28, r = i % 4 === 3 ? 6.4 + R() * 3 : rimAt(a) - .35 - R() * 1.1, n = 2 + (R() * 4 | 0); for (let k = 0; k < n; k++) { const q = R() * TAU, d = R() * .55; tuft(Math.sin(a) * r + Math.cos(q) * d, -Math.cos(a) * r + Math.sin(q) * d, (i % 4 === 3 ? .20 : .30) + R() * R() * .34, .35 + R() * .65); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(Q, 2)); g.setAttribute('aW', new T.Float32BufferAttribute(W, 4)); g.setAttribute('normal', new T.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I); return g;
  }
  function grassMat() {
    const m = new T.MeshStandardMaterial({ roughness: 1, side: T.DoubleSide });
    m.customProgramCacheKey = () => 'duel-grass';
    m.onBeforeCompile = s => {
      bind(s.uniforms, { tTuft: { value: SG.assets.tex.det_veilmoor_Tuft } }); WV(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aW; varying vec4 vG; varying vec2 vQ; uniform float uTime, uWind;').replace('#include <begin_vertex>', `#include <begin_vertex>
vG = aW; vQ = uv; { float g = sin(uTime * 2.1 + position.x * 0.7 + position.z * 0.5) * 0.5 + sin(uTime * 4.7 + position.x * 2.1) * 0.22, k = aW.y * aW.y * (0.10 + 0.34 * uWind + g * (0.05 + 0.13 * uWind)); transformed.xz += vec2(0.88, 0.47) * k; transformed.y -= k * 0.45; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vWN; varying vec4 vG; varying vec2 vQ; uniform sampler2D tTuft;\n' + SKY)
        .replace('#include <map_fragment>', `
{ vec4 gt = texture2D(tTuft, vQ, -0.9); float thin = 0.30 + 0.34 * vG.x * vG.x + 0.10 * vG.y; if (gt.g < thin) discard;
  diffuseColor.rgb = mix(vec3(0.020, 0.024, 0.011), mix(vec3(0.085, 0.066, 0.034), vec3(0.052, 0.060, 0.026), vG.w), vG.y) * vG.z * (0.55 + 0.9 * gt.r); }`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), geometryNormal = normal;')
        .replace('#include <emissivemap_fragment>', '{ vec2 h = normalize(vW.xz - cameraPosition.xz); totalEmissiveRadiance += vec3(1.0, 0.45, 0.16) * pow(sunSide(h), 6.0) * vG.y * vG.y * diffuseColor.rgb * 2.4; }')
        .replace('#include <fog_fragment>', AIR(false));
    };
    return m;
  }

  /* ---------- 空氣：火盆的火焰（被風吹斜）、崖邊翻上來的薄霧。同一個網格、預乘透明度：火焰只加光、霧會遮後面 ---------- */
  function airMesh() {
    const P = [], C = [], A = [], I = [], quad = (x, y, z, w, h, seed, kind) => { const b = P.length / 3;[[-1, 0], [1, 0], [-1, 1], [1, 1]].forEach(q => { P.push(x, y, z); C.push(q[0], q[1]); A.push(w, h, seed, kind); }); I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); };
    const R = SG.rng(77);
    [[-2.75, 1], [-2.2, 0], [-1.62, 1.2], [-1.05, .4], [-.52, 1.4], [-.16, .8], [.18, 1.6], [.55, .2], [1.0, 1], [1.5, .6], [2.05, 1.2], [2.6, .3]].forEach(([a, o], i) => { const r = 13.6 + o * 1.4; quad(Math.sin(a) * r, -2.1 - R() * .5, -Math.cos(a) * r, 5.0 + R() * 2.2, 2.7 + R() * .8, i * .371 + .1, 1); });
    FIRES.forEach((p, k) => { quad(p.x, p.y - .16, p.z, .56, 1.22, k * .37 + .2, 0); quad(p.x + .07, p.y - .16, p.z - .05, .38, .86, k * .37 + .7, 0); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(C, 2)); g.setAttribute('aP', new T.Float32BufferAttribute(A, 4)); g.setIndex(I);
    const m = new T.ShaderMaterial({
      name: 'DuelAir', transparent: true, depthWrite: false, fog: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: bind({}),
      vertexShader: `attribute vec4 aP; varying vec2 vUv2; varying vec3 vP, vD; uniform float uTime, uWind;
void main(){
  vUv2 = vec2(uv.x * 0.5 + 0.5, uv.y); vP = vec3(aP.z, aP.w, 1.0);
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0])), p = position;
  if (aP.w > 0.5) { float k = fract(uTime * (0.012 + 0.010 * uWind) + aP.z * 2.7); vP.z = smoothstep(0.0, 0.25, k) * smoothstep(1.0, 0.6, k); vec2 inw = -normalize(position.xz); p.xz += inw * (k * 4.2 - 1.2) + vec2(-inw.y, inw.x) * (k - 0.5) * 2.4; p.y += 0.9 * sin(k * 3.14159); }
  else p += vec3(0.62, 0.0, 0.26) * uv.y * uv.y * (0.35 + uWind) * aP.y * (0.8 + 0.25 * sin(uTime * 3.1 + aP.z * 20.0));
  p += right * uv.x * aP.x * 0.5 * (aP.w > 0.5 ? 2.0 : 1.45) + vec3(0.0, uv.y * aP.y, 0.0); vD = p - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: `varying vec2 vUv2; varying vec3 vP, vD; uniform float uFire;
${SKY}
void main(){
  vec2 q = vUv2;
  if (vP.y > 0.5) {
    float n = textureLod(tCloud, vec2(q.x * 0.42 + vP.x + uTime * 0.008, q.y * 0.30 - uTime * 0.004), 0.0).r * 0.62 + textureLod(tCloud, vec2(q.x * 1.2 - vP.x, q.y * 0.8 + uTime * 0.010), 0.0).g * 0.38;
    float ex = 1.0 - abs(q.x * 2.0 - 1.0), a = smoothstep(0.34, 0.78, n + ex * 0.42 - 0.30 - q.y * 0.22) * smoothstep(0.0, 0.45, ex) * smoothstep(1.0, 0.45, q.y) * smoothstep(0.0, 0.2, q.y);
    a *= vP.z * 0.62 * smoothstep(2.0, 8.0, length(vD));
    vec2 h = normalize(vD.xz); float s = sunSide(h); vec3 c = mix(vec3(0.13, 0.155, 0.20), vec3(0.95, 0.52, 0.25), s * s * s * s * (0.35 + 0.65 * q.y)) * (0.62 + 0.75 * n) + vec3(0.2, 0.25, 0.36) * uFlash;
    gl_FragColor = vec4(c * a, a); return;
  }
  float t = uTime * 1.55 + vP.x * 10.0;
  float n1 = textureLod(tNoise, vec2(q.x * 0.45 + vP.x, q.y * 0.32 - t * 0.42), 0.0).r, n2 = textureLod(tNoise, vec2(q.x * 1.05 - vP.x, q.y * 0.75 - t * 0.85), 0.0).g, n3 = textureLod(tNoise, vec2(q.x * 2.3 + vP.x * 3.0, q.y * 1.6 - t * 1.5), 0.0).r;
  float x = (q.x - 0.5) * 2.0 + (n1 - 0.5) * 1.3 * q.y * (0.4 + q.y), prof = pow(max(1.0 - q.y, 0.0), 0.62) * (0.62 + 0.2 * sin(t * 2.1 + vP.x * 20.0) * q.y);
  float f = 1.0 - abs(x) / (prof + 0.001) + (n2 * 0.62 + n3 * 0.38 - 0.52) * (0.55 + 1.9 * q.y);
  float heat = smoothstep(0.0, 0.5, f) * smoothstep(0.0, 0.07, q.y) * smoothstep(1.0, 0.82, q.y), core = smoothstep(0.3, 1.05, f) * (1.0 - q.y * 0.75);
  vec3 c = mix(vec3(0.85, 0.10, 0.01), vec3(1.0, 0.42, 0.07), smoothstep(0.05, 0.5, core)); c = mix(c, vec3(1.0, 0.84, 0.5), smoothstep(0.5, 0.95, core));
  gl_FragColor = vec4(c * heat * (0.5 + core) * 1.85 * uFire, heat * 0.25);
}`
    });
    const mesh = new T.Mesh(g, m); mesh.name = 'DuelAir'; mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.castShadow = mesh.receiveShadow = false; return mesh;
  }

  /* ==================== 光影烘好的石臺（平常用這個） ====================
   * 岩石與地面的光照、陰影、水窪反光由 tools/lit_worlds 先算好（assets/worlds/CloudTerrace_v1.glb），每個像素查一張圖。反光照玩家眼睛的位置算：對決幾乎都站在那裡，只轉頭，所以看起來跟即時算的一樣。
   * 會動的疊上去：符文與炭火的亮度、暴風與閃電的明暗、施法的光、火盆的閃爍、怪物的影子、貼地的雲氣、漫到崖壁的雲海。
   * 上面的 rockMat、floorMat 是原始版，只有烘焙工具與 ?lit=0 會用。改了石頭、地面、打光（duel.light）、眼睛的位置，都要重跑 node tools/lit_worlds duel。
   * 岩石圖的 a：1 → .75 是刻文多亮、.75 → .5 是炭火多亮。地面圖的 a：夕陽被擋住時剩幾成。符文圖：r = 溝底的光、g = 外圍的暈、b = 哪一塊石板（各自呼吸用） */
  const BAKED = { storm: .3, fire: .84 }, STAGE = {
    uSun: { value: 1 }, uAmb: { value: new V3(1, 1, 1) }, uView: { value: new T.Vector4(1, 1, 1, 0) }, uFlick: { value: new V3() }, uStage: { value: 0 }, uAt: { value: [new T.Vector4(), new T.Vector4()] }, uGlow: { value: [new V3(), new V3()] }
  };
  const AWAY = [.64, .70, .84, 2.5];                                    // 數字是跟即時版比平均亮度量出來的（場外 40 個鏡位）
  duel.BAKED = BAKED; duel.uniforms = U;                                 // 給烘焙工具
  function litMat(floor, map, info, glow) {
    const page = floor ? 1 : 0, m = new T.ShaderMaterial({
      name: floor ? 'DuelFloorLit' : 'DuelRocksLit', fog: false,
      uniforms: bind({ tLit: { value: map }, uRange: { value: info.range[page] }, uAlbedo: { value: info.albedo }, uMax: { value: new V3().fromArray(info.glow) }, uShade: { value: new V3().fromArray(info.shade) }, tGlow: { value: glow || null } }, Object.assign({}, STAGE, SG.lit.moon)),
      vertexShader: `attribute vec3 lit; varying vec3 vLit, vW;
${floor ? 'varying vec3 vShadow; uniform mat4 uShadowMat;' : ''}
void main(){
  vLit = lit; vW = position; gl_Position = projectionMatrix * (viewMatrix * vec4(position, 1.0));
${floor ? '  vShadow = (uShadowMat * vec4(position.x, position.y + 0.04, position.z, 1.0)).xyz; vShadow.z -= 0.0005;' : ''}
}`,
      fragmentShader: `varying vec3 vLit, vW; uniform sampler2D tLit, tGlow, tRock; uniform float uRange, uAlbedo, uStage, uSun, uRune, uFire; uniform vec3 uMax, uShade, uAmb, uFlick, uRuneCol, uGlow[2]; uniform vec4 uAt[2], uView; uniform vec2 uReach;
${SKY}${floor ? SG.lit.MOON : ''}
float fires(){ vec3 x = vW.x - vec3(${FIRES.map(p => f(p.x)).join(', ')}), z = vW.z - vec3(${FIRES.map(p => f(p.z)).join(', ')}); return 1.0 + dot(uFlick, 1.0 / (1.0 + 0.3 * (x * x + z * z))); }
vec3 spells(vec3 c, vec3 n){                                         // 施法光、對撞光：底色用烘好的顏色反推
  vec3 g = vec3(0.0);
  for (int i = 0; i < 2; i++) { vec3 d = uAt[i].xyz - vW; float r2 = dot(d, d), k = r2 / (uAt[i].w * uAt[i].w), fall = clamp(1.0 - k * k, 0.0, 1.0); g += uGlow[i] * max(dot(n, d) * inversesqrt(r2), 0.0) * fall * fall / max(r2, 0.01); }
  return (c * uAlbedo + 0.012) * g * 0.3183;
}
void main(){
  vec4 t = texture2D(tLit, vLit.xy / vLit.z); vec3 c = t.rgb * t.rgb * t.rgb * uRange;
${floor ? `
  float a = t.a * 2.0 - 1.0; vec3 dim = a + a * (1.0 - a) * uShade;         // 夕陽被擋住時每個顏色剩幾成：少的是暖光，影子偏藍
  c *= (uAmb * dim + uSun * (1.0 - dim) * moonlit()) * fires();
  vec2 p = vW.xz; float r = length(p);
  if (uView.a > 0.0) c *= uView.rgb / (1.0 + uView.a * dot(c, vec3(0.2126, 0.7152, 0.0722))) * (1.0 + uView.a * 0.36 * (texture2D(tRock, p * 1.27 + 0.3).g - 0.45));      // 場外的鏡頭：烘進去的夕陽反光是從玩家眼睛看的，壓下來；離地面近、圖不夠細，疊一層石頭的細紋
  if (uStage > 0.0) c += spells(c, vec3(0.0, 1.0, 0.0));
  if (r < 5.7) {
    vec3 g = textureLod(tGlow, vec2(p.x, -p.y) * ${f(1 / 11.6)} + 0.5, log2(max(length(vW - cameraPosition) * 0.09, 1.0))).rgb;
    if (g.r + g.g > 0.006) {
      float aa = atan(p.x, -p.y), flow = textureLod(tNoise, vec2(aa * 0.9, r * 0.35 - uTime * 0.05), 1.0).r, br = (0.55 + 0.45 * sin(uTime * 1.15 + aa * 2.0 + g.b * 6.28)) * (0.55 + 0.9 * flow);
      vec3 rc = uRuneCol * uRuneCol * 0.9 + uRuneCol * 0.10;
      c += (mix(rc, uRuneCol, 0.30) * g.r * uMax.x + rc * g.g * uMax.y) * mix(br, 1.0, uRune * uRune * 0.6) * (0.08 * uRune + 1.75 * uRune * uRune);
      if (uReach.x + uReach.y > 0.01) {                                // 兩邊的魔法沿著刻痕漫開：火從玩家腳下往前、電從牠那邊過來；前緣參差、最亮
        float n = textureLod(tNoise, p * 0.13 + vec2(0.0, uTime * 0.05), 0.0).r, side = (5.6 - p.y) / 11.2 + (n - 0.5) * 0.30, a = uReach.x * 1.16 - 0.06 - side, b = side - 1.06 + uReach.y * 1.16, ln = g.r * uMax.x, hz = g.g * uMax.y, fl = 0.55 + 0.9 * flow;
        float fa = smoothstep(0.0, 0.16, a) * (0.55 + 1.3 * exp(-max(a, 0.0) * 7.0)) * smoothstep(0.0, 0.12, uReach.x), fb = smoothstep(0.0, 0.16, b) * (0.55 + 1.3 * exp(-max(b, 0.0) * 7.0)) * smoothstep(0.0, 0.12, uReach.y);
        c += (vec3(1.25, 0.48, 0.085) * ln * 1.7 + vec3(0.62, 0.17, 0.022) * hz * 1.7) * fa * fl + (vec3(0.22, 0.52, 1.25) * ln * 1.7 + vec3(0.05, 0.16, 0.52) * hz * 1.7) * fb * fl;
      }
    }
  }
  if (r > 3.0) {                                                       // 雲從崖邊漫上來，貼著地面流
    vec2 q = p * 0.07 + uTime * vec2(0.010, 0.006) * (0.5 + uWind);
    float n = textureLod(tCloud, q, 0.0).r * 0.65 + textureLod(tCloud, q * 2.7 + 0.3, 0.0).g * 0.35, lap = smoothstep(9.2, 13.4, r + (n - 0.5) * 7.0) * (0.45 + 0.35 * uWind) + smoothstep(0.52, 0.80, n) * smoothstep(3.0, 9.0, r) * 0.16;
    if (lap > 0.004) c = mix(c, mix(vec3(0.115, 0.135, 0.17), duelHaze(normalize(p - cameraPosition.xz + 1e-5)) * 0.9, 0.55) * (0.65 + 0.7 * n), min(lap, 0.8));
  }` : `
  c *= uAmb * fires(); float g = (1.0 - t.a) * 4.0;
  if (uStage > 0.0) c += spells(c, normalize(cross(dFdx(vW), dFdy(vW))));
  if (g > 1.03) c += vec3(1.5, 0.42, 0.07) * (g - 1.0) * uMax.z * uFire * (0.75 + 0.35 * sin(uTime * 2.3 + vW.x * 9.0 + vW.z * 7.0));
  else if (g > 0.02) c += uRuneCol * g * uMax.y * uRune * (0.7 + 0.3 * sin(uTime * 1.1 + vW.x));
  if (vW.y < -0.4) {                                                   // 崖壁沒入雲海：雲會動，照天空同一張高度圖現算（只有場外的鏡頭看得到）
    vec3 e = vW - cameraPosition; float dist = length(e), lod = clamp(log2(dist * 0.02), 0.0, 5.0), k = smoothstep(1.5, -1.0, vW.y - seaH(vW.xz, lod)); vec2 h = normalize(e.xz + 1e-5);
    if (k > 0.004) c = mix(c, mix(seaCol(vW.xz, vW.y + 0.6, h, lod, 0.0), duelHaze(h), 1.0 - exp(-max(dist - 5.0, 0.0) * (0.0042 + 0.0014 * uStorm))), k);
  }`}
  gl_FragColor = vec4(c, 1.0);
}`
    });
    m.extensions.derivatives = true; return m;
  }
  function buildLit(put) {
    const glb = SG.assets.models.duel.scene, info = glb.userData;
    const set = (t, mip) => { t.encoding = T.LinearEncoding; t.generateMipmaps = !!mip; t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.magFilter = T.LinearFilter; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.anisotropy = 1; return t; };
    glb.children.slice().forEach(o => {
      const floor = o.name === 'LitFloor', g = o.geometry; if (!floor && o.name !== 'LitSolid') return;
      g.setAttribute('lit', g.attributes._lit); g.deleteAttribute('_lit');
      const m = put(new T.Mesh(g, litMat(floor, set(o.material.map), info, floor ? set(o.material.emissiveMap, true) : null)), floor ? 'DuelFloor' : 'DuelRocks', floor ? 10 : 0, !floor, false);
      m.onBeforeRender = feed;
    });
  }
  /* 畫之前：施法光（杖尖）與對撞光目前的位置、亮度，還有怪物影子的矩陣 */
  function feed(r, s, cam) {
    const e = SG.env, p = cam.position, m = cam.matrixWorld.elements, away = smooth(.6, 1.6, p.distanceTo(duel.eye)); let sum = 0;
    // 場外的鏡頭低低地朝著夕陽拍時，地面本來就會反光；其他角度平均只有一半亮，而且比較不黃
    const face = -(m[8] * duel.sun.x + m[10] * duel.sun.z) / (Math.hypot(m[8], m[10]) * Math.hypot(duel.sun.x, duel.sun.z) + 1e-6), k = away * (1 - smooth(.72, 1, face) * smooth(9, 6, p.y));
    STAGE.uView.value.set(mix(1, AWAY[0], k), mix(1, AWAY[1], k), mix(1, AWAY[2], k), AWAY[3] * k);
    [e.spellLight, e.hitLight].forEach((l, i) => { const k = l.visible ? l.intensity : 0; sum += k; STAGE.uAt.value[i].set(l.position.x, l.position.y, l.position.z, l.distance || 1000); STAGE.uGlow.value[i].set(l.color.r * k, l.color.g * k, l.color.b * k); });
    STAGE.uStage.value = sum; SG.lit.moonFeed();
  }

  /* ==================== 打光 ==================== */
  let R3, scene, pm = null, envRT = null, kept = null;
  /* 環境反射：每次進場現烘一張（跟全場同尺寸，著色器才不用重新編譯），離場就丟掉，平常不佔記憶體 */
  function bakeEnv() {
    if (envRT) return envRT.texture;
    if (!pm) pm = new T.PMREMGenerator(R3);
    const s = new T.Scene(), box = new T.Mesh(new T.SphereGeometry(40, 24, 12), new T.ShaderMaterial({
      side: T.BackSide, uniforms: bind({}), vertexShader: 'varying vec3 r; void main(){ r = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 r;\n${SKY}\nvoid main(){ vec3 d = normalize(r); vec2 h = normalize(d.xz + 1e-5); vec3 c = d.y > 0.0 ? min(duelSky(d, 3.0), vec3(4.0)) : mix(duelHaze(h), mix(vec3(0.075, 0.07, 0.066), vec3(0.30, 0.17, 0.09), pow(sunSide(h), 6.0) * smoothstep(-0.7, -0.1, d.y)), smoothstep(-0.02, -0.12, d.y)); c += vec3(3.2, 1.6, 0.6) * smoothstep(0.978, 0.992, dot(d, vec3(${[duel.sun.x, duel.sun.y, duel.sun.z].map(f).join(',')}))); gl_FragColor = vec4(c, 1.0); }`
    }));
    s.add(box);
    const flash = U.uFlash.value; U.uFlash.value = 0; envRT = pm.fromScene(s, .012); U.uFlash.value = flash;
    if (pm._pingPongRenderTarget) pm._pingPongRenderTarget.dispose();     // 烘焙用的暫存，留著白佔 6 MB。只釋放、不要設成 null，不然下次會整組重建、舊的平面一直累積
    box.geometry.dispose(); box.material.dispose();
    return envRT.texture;
  }
  const FIRE_I = [15, 14, 11], HEMI = 1.05, FILL = .95, AMB = [.3, .26, .74], TINT = [.62, 1, 1.48]; let lit = false;      // 烘好的石臺：AMB = 天光隨暴風變暗、遠方閃電、近處閃電各影響多少；TINT = 閃電的顏色
  duel.light = function (on) {
    const e = SG.env; if (!duel.built || !!on === lit) return; lit = !!on;
    if (!on) {
      e.fill.position.copy(kept.fill); e.moon.target.position.copy(kept.aim); e.moon.target.updateMatrixWorld(); e.torchLights.forEach((o, i) => { o.L.color.copy(kept.torch[i].c); o.L.distance = kept.torch[i].d; });
      scene.environment = kept.map; if (envRT) { envRT.dispose(); envRT = null; }
      SG.worlds.refresh(); e.torchLights.forEach((o, i) => { o.L.intensity = kept.torch[i].i; }); e.moon.shadow.needsUpdate = true;      // 火把的亮度由 env.update 每幀算，先放回去，離場那一幀才不會黑一下
      duel.reset(); return;
    }
    kept = { fill: e.fill.position.clone(), aim: e.moon.target.position.clone(), map: scene.environment, torch: e.torchLights.map(o => ({ c: o.L.color.clone(), d: o.L.distance, i: o.L.intensity })) };
    e.moon.target.position.set(0, 0, -2); e.moon.target.updateMatrixWorld(); e.moon.position.copy(duel.sun).multiplyScalar(52).add(e.moon.target.position);
    e.moon.color.setRGB(1, .54, .22); e.moon.intensity = 4.1;
    e.hemi.color.setRGB(.36, .48, .74); e.hemi.groundColor.setRGB(.15, .14, .15); e.hemi.intensity = HEMI;
    e.fill.position.set(5, 7, 16); e.fill.color.setRGB(.60, .74, 1); e.fill.intensity = FILL;
    e.torchLights.forEach((o, i) => { const p = FIRES[i]; if (p) { o.L.position.set(p.x + .15, p.y + .55, p.z); o.L.color.setRGB(1, .48, .19); o.L.distance = 12; } o.L.intensity = p ? FIRE_I[i] : 0; });
    scene.fog.color.setRGB(.10, .115, .145); scene.fog.density = .0045; scene.background.setRGB(.06, .075, .11);
    scene.environment = bakeEnv(); e.moon.shadow.needsUpdate = true; SG.cmat.light();      // 石臺自己有補光燈，角色光用預設值
  };

  let farT = 3, farF = 0;
  duel.update = function (dt, t, st) {
    st = st || {};
    U.uTime.value = t; U.uWind.value = st.wind === undefined ? .4 : st.wind; U.uStorm.value = st.storm === undefined ? .4 : st.storm; U.uRune.value = st.rune === undefined ? .3 : st.rune;
    if (st.runeCol) U.uRuneCol.value.fromArray(st.runeCol); U.uReach.value.set(st.reach || 0, st.foe || 0);
    // 遠方偶爾的閃電：亮一下、暗、再亮一下
    farT -= dt; if (farT < 0) { farT = mix(7, 2.6, U.uStorm.value) * (.6 + Math.random()); farF = 1; U.uFlashAz.value = SUN_AZ + .7 + (Math.random() - .5) * 2.6; }
    farF = Math.max(0, farF - dt * 2.6); const near = st.flash || 0, far = farF > 0 ? (farF > .72 ? 1 : farF > .55 ? .15 : farF / .55 * .8) * (.18 + .30 * U.uStorm.value) : 0;
    if (near > .02 && U.uFlash.value < .02) U.uFlashAz.value = .55;
    U.uFlash.value = Math.max(near, far);
    if (lit) {
      const e = SG.env; e.fill.intensity = FILL + near * 2.6; e.hemi.intensity = (HEMI + U.uFlash.value * .9) * (1 - .3 * U.uStorm.value); e.moon.intensity = 4.1 * (1 - .45 * U.uStorm.value);
      const S = U.uStorm.value, sky = 1 + AMB[0] * ((1 - .3 * S) / (1 - .3 * BAKED.storm) - 1), bolt = AMB[1] * U.uFlash.value + AMB[2] * near;      // 烘的時候是 BAKED.storm、沒有閃電：之後的明暗照比例乘（數字是跟即時版比出來的）
      STAGE.uSun.value = .95 * (1 - .45 * S) / (1 - .45 * BAKED.storm); STAGE.uAmb.value.set(sky + bolt * TINT[0], sky + bolt * TINT[1], sky + bolt * TINT[2]);
      FIRES.forEach((p, i) => { const w = .84 + .09 * Math.sin(t * 9.1 + i * 2.7) + .08 * Math.sin(t * 22.3 + i * 5.1); e.torchLights[i].L.intensity = FIRE_I[i] * w; STAGE.uFlick.value.setComponent(i, w / BAKED.fire - 1); });
    }
    if (duel.scroll) duel.scroll.update(dt, t); if (duel.loot) duel.loot.update(dt, t); if (duel.feathers) duel.feathers.update(dt, t);
  };

  /* ==================== 第一人稱的右手、袖子、魔杖 ====================
   * 模型座標：魔杖沿著 -z 穿過原點（握住的地方），+y 是手背，+x 是小指那一側，+z 往手腕、往玩家自己。單位是公尺。
   * 骨頭不用 THREE.Skeleton：十一個矩陣直接送進著色器，全部是「鏡頭座標」，畫的當下再乘鏡頭的矩陣。 */
  const B_FORE = 0, B_HAND = 1, B_I1 = 2, B_I2 = 3, B_T1 = 4, B_T2 = 5, B_F1 = 6, B_F2 = 7, B_WAND = 8, B_HEM = 9, BONES = 10;
  /* 拿法（照實拍的握杖照片）：杖夾在拇指與食指中間——拇指貼在左側、指甲朝外，食指從右上方往前伸、指尖搭在拇指對面，虎口是一個 V 字；
   * 其餘三指往掌心收、包住握把，尾端從小指側的掌根露出來。手腕幾乎打直，杖跟前臂夾大約三十幾度，不是一直線。
   * 關節照真人的骨長排，每根手指只在自己的平面裡彎：FA = 那個平面離杖幾度 */
  const FA = { mid: 38, rng: 42, pky: 47 }, FU = n => n === 'idx' ? new V3(.77, -.52, .37).normalize() : new V3(Math.cos(FA[n] * Math.PI / 180), 0, Math.sin(FA[n] * Math.PI / 180));      // 手指彎曲的轉軸
  const HAND = {
    wrist: [-.044, .024, .074], fore: new V3(-.32, -.27, .91).normalize(),
    idx: [[-.0020, .0285, -.0080, .0112], [.0150, .0245, -.0480, .0094], [.0202, .0090, -.0690, .0083], [.0163, .0000, -.0840, .0073]],
    mid: [[0.0055, 0.03, 0.004, 0.0116], [0.0261, -0.0058, -0.0223, 0.0098], [0.0102, -0.0201, -0.002, 0.0086], [-0.0012, -0.0185, 0.0125, 0.0076]],
    rng: [[0.019, 0.0285, 0.0195, 0.0109], [0.0341, -0.0105, 0.0028, 0.0092], [0.017, -0.0208, 0.0217, 0.0081], [0.0051, -0.0176, 0.0349, 0.0072]],
    pky: [[0.031, 0.024, 0.035, 0.0097], [0.0442, -0.0072, 0.0227, 0.008], [0.0307, -0.0162, 0.0353, 0.007], [0.0191, -0.0139, 0.0461, 0.0063]],
    thb: [[-.0350, .0030, .0090, .0124], [-.0238, .0050, -.0240, .0102], [-.0172, .0042, -.0540, .0085]], cmc: [-.0517, .0150, .0467],
    tip: [0, 0, -.338]
  };
  function handGeo() {
    const H = HAND, M = new SG.SDF.Model({ fixed: true, cell: .0027, soft: .004, matSoft: .003, aoScale: .016, aoAmt: .9, dispMax: .003 }), P = SG.SDF.P;
    M.bone('fore', null, [0, 0, 0]);['hand', 'i1', 'i2', 't1', 't2', 'f1', 'f2'].forEach(n => M.bone(n, 'fore', [0, 0, 0])); M.mat('s', { color: [.5, .5, .5] });
    const add = (p, bone, k, o) => M.add(p, Object.assign({ bone: bone, mat: 's', k: k }, o)), W = H.wrist, mv = (p, v, s) => p.map((x, i) => x + v.getComponent(i) * s), at = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t).slice(0, 3);
    const fw = new V3(.574, 0, -.819), ra = new V3(-.819, 0, -.574), up = new V3(0, 1, 0);          // 掌骨往前、往拇指側、往手背
    const far = mv(W, H.fore, .13), side = new V3().crossVectors(H.fore, up).normalize();
    // 手腕：橫切面是扁的（兩根骨頭並排），小指側有一顆突起的尺骨頭
    [-1, 1].forEach(s => add(P.cone(mv(W, side, s * .0115), mv(far, side, s * .014), .0165, .024), 'fore', .012));
    add(P.sphere(mv(mv(mv(W, ra, -.019), up, .0065), H.fore, .010), .0088), 'fore', .010);
    // 掌骨：從手腕扇開，指根那一排拱起來
    [['idx', .0130, .0120], ['mid', .0040, .0122], ['rng', -.0050, .0112], ['pky', -.0135, .0100]].forEach(([n, r, w]) => { const m = H[n][0]; add(P.cone(mv(mv(W, ra, r), fw, .012), [m[0], m[1] - .0035, m[2]], w + .0025, w), 'hand', .010); });
    add(P.cone([-.032, .0195, .056], [.004, .0205, .012], .0135, .0120), 'hand', .012);              // 掌心的厚度
    add(P.cone([-.022, .0185, .080], [.023, .0180, .046], .0145, .0118), 'hand', .011);              // 小指側的掌緣：握把的尾端就靠在這裡
    // 拇指根部：大魚際包著掌骨，跟食指之間拉著一片虎口的皮
    add(P.cone(H.cmc, H.thb[0], .0158, .0122), 'hand', .010); add(P.sphere([-.0440, .0080, .0350], .0150), 'hand', .012);
    add(P.cone([-.0400, .0225, .0350], [-.0170, .0225, .0070], .0125, .0088), 'hand', .010); add(P.cone([-.0315, .0110, .0180], [-.0120, .0200, .0020], .0088, .0062), 'hand', .008);
    const digit = (n, b1, b2, k) => {
      const j = H[n], th = n === 'thb', u = th ? new V3(.10, .99, 0).normalize() : FU(n), L = j.length - 1, pal = i => new V3(...at(j[i], j[i + 1], 1)).sub(new V3(...j[i])).normalize().cross(u);      // 這一節的指腹朝哪
      for (let i = 0; i < L; i++) {
        const b = i ? b2 : b1, a = j[i], c = j[i + 1], q = pal(i), last = i === L - 1;
        add(P.cone(a, at(a, c, last ? .82 : 1), a[3] * (i ? .97 : 1), c[3] * (last ? 1 : .95)), b, i ? k : .006);
        if (!th || i) add(P.sphere(a, a[3] * (i ? 1.05 : 1)), i ? b2 : 'hand', i ? .003 : .005);                                                      // 關節比骨幹粗一點
        if (!last) add(P.ellipsoid(mv(at(a, c, .52), q, a[3] * .22), [a[3] * .84, a[3] * .84, a[3] * .84]), b, .005);                                  // 指節之間的肉墊
        else { add(P.sphere(mv(at(a, c, .74), q, c[3] * .16), c[3] * 1.05), b, .004); add(P.sphere(mv(at(a, c, .97), q, -c[3] * .02), c[3] * .86), b, .004); }      // 指腹飽滿、指尖收小
      }
      if (!th) add(P.sphere([j[0][0], j[0][1] + .0024, j[0][2]], j[0][3] * .98), 'hand', .006);                                                       // 握拳時突起來的指根關節
    };
    digit('idx', 'i1', 'i2', .0026); digit('mid', 'f1', 'f2', .0020); digit('rng', 'f1', 'f2', .0020); digit('pky', 'f1', 'f2', .0020); digit('thb', 't1', 't2', .003);
    // 肌腱：從手腕中央散開，到指根關節
    ['idx', 'mid', 'rng', 'pky'].forEach((n, i) => { const m = H[n][0], b = mv(mv(mv(W, ra, .006 - i * .004), fw, .006), up, .0125); add(P.chain([[...b, .0022], [(b[0] + m[0]) / 2, m[1] + .0095 - i * .0006, (b[2] + m[2]) / 2, .0024], [m[0] - fw.x * .006, m[1] + .0105, m[2] - fw.z * .006, .0030]]), 'hand', .006); });
    M.build(); return SG.SDF.slim(M.geometry, 'duel', 'hand');
  }
  /* 指甲：中心、法線（朝外）、往指尖的方向、半寬、半長 */
  const NAILS = ['idx', 'mid', 'rng', 'pky', 'thb'].map(n => {
    const j = HAND[n], L = j.length - 1, a = new V3(...j[L - 1]), b = new V3(...j[L]), d = b.clone().sub(a).normalize(), N = n === 'thb' ? new V3(-.96, .28, 0) : new V3().crossVectors(FU(n), d), r = j[L][3]; N.addScaledVector(d, -N.dot(d)).normalize();
    return { c: b.clone().addScaledVector(d, r * .05).addScaledVector(N, r * .88), n: N, d: d, w: r * (n === 'thb' ? .80 : .74), l: r * (n === 'thb' ? 1.02 : .96) };
  });
  /* 指節的皺紋：中心、沿著手指的方向、寬度 */
  const CREASE = [['idx', 1, 1], ['mid', 1, 1], ['rng', 1, .8], ['idx', 2, .7], ['thb', 1, 1]].map(([n, i, k]) => { const j = HAND[n], a = new V3(...j[i - 1]), b = new V3(...j[i + 1]); const d = b.sub(a).normalize(), o = n === 'thb' ? new V3(-.96, .28, 0) : new V3().crossVectors(FU(n), d); return { c: new V3(...j[i]), d: d, o: o.normalize(), k: k }; });
  /* 皮膚下血色比較重的地方：指根與指節的骨頭 */
  const RUDDY = [['idx', 0], ['mid', 0], ['rng', 0], ['pky', 0], ['idx', 1], ['mid', 1], ['rng', 1], ['thb', 1]].map(([n, i]) => new V3(...HAND[n][i]));

  /* 袖子、襯衫袖口、魔杖：參數曲面。kind：1 羊毛外層、2 銀灰滾邊、3 內裡、4 襯衫、5 木頭、6 銀 */
  function handParts() {
    const G = { p: [], n: [], k: [], w: [], i: [] }, sub = (a, b) => a.map((x, i) => x - b[i]), cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], F = HAND.fore, W = HAND.wrist;
    /* nu 一圈（首尾相接）、nv 段；fn(u, v) → { p, k:[種類, 遮蔽, u, v], w:[[骨頭, 權重], …] }；back = 面朝內 */
    const tube = (nu, nv, fn, back) => {
      const g = [], base = G.p.length / 3, e = 1e-3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, o = fn(u, v), a = fn(u + e, v).p, b = fn(u - e, v).p, c = fn(u, Math.min(1, v + e)).p, d = fn(u, Math.max(0, v - e)).p; let n = cross(sub(a, b), sub(c, d)); const l = Math.hypot(...n) || 1; n = n.map(x => x / l * (back ? -1 : 1));
        G.p.push(...o.p); G.n.push(...n); G.k.push(...o.k); const s = [0, 0, 0, 0, 0, 0, 0, 0]; o.w.forEach((q, m) => { s[m] = q[0]; s[4 + m] = q[1]; }); G.w.push(s);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; back ? G.i.push(a, c, b, b, c, d) : G.i.push(a, b, c, b, d, c); }
    };
    // 前臂的座標系：F 往手肘，S 往右，Q 往上（扣掉手的側傾，重力才會往下拉）
    const down = new V3(.50, -.866, 0), Q = down.clone().negate().addScaledVector(F, down.dot(F)).normalize(), S = new V3().crossVectors(Q, F).normalize(), axis = t => [W[0] + F.x * t, W[1] + F.y * t, W[2] + F.z * t];
    const ring = (t, a, r, sag) => { const c = axis(t), x = Math.cos(a), y = Math.sin(a); return [0, 1, 2].map(q => { const f = q === 0 ? 'x' : q === 1 ? 'y' : 'z'; return c[q] + S[f] * x * r + Q[f] * (y * r - sag); }); };
    /* 寬袖：袖口往外撐、下緣垂得最低；越往手肘越合身。斜斜的大皺褶加上細皺褶 */
    const sleeve = (u, v, off) => {
      const a = u * TAU, t = .040 + .32 * v, low = Math.pow(Math.max(0, -Math.sin(a)), 1.4), flare = Math.pow(1 - v, 1.8);
      const fold = Math.sin(a * 5 + v * 5.5 + .6) * .55 + Math.sin(a * 8 - v * 9 + 2.1) * .30 + Math.sin(a * 2 + v * 19) * .55;
      const r = .043 + .010 * v + flare * (.018 + .034 * low) + fold * (.0034 + .0050 * flare + .0060 * Math.sin(Math.PI * v)) + (off || 0);
      return ring(t - .016 * flare * low - .004 * Math.sin(a * 5 + .6) * flare, a, r, flare * .006);
    };
    const hemW = v => { const k = Math.pow(1 - v, 1.7); return [[B_FORE, 1 - k * .85], [B_HEM, k * .85]]; };
    tube(26, 9, (u, v) => { const x = v < .112 ? v / .112 * .062 : .062 + (v - .112) / .888 * .938; return { p: sleeve(u, x), k: [v < .1112 ? 2 : 1, .72 + .28 * smooth(-1, .3, Math.sin(u * TAU)), u, x], w: hemW(x) }; }, false);
    tube(26, 3, (u, v) => ({ p: v < .34 ? sleeve(u, v * .02, -.0035 * v / .34) : sleeve(u, .02 + (v - .333) * .55, -.006), k: [3, .75 - .62 * v, u, v], w: hemW(v * .35) }), true);
    // 襯衫袖口：從袖子裡露出一截，包著手腕
    tube(16, 3, (u, v) => { const a = u * TAU, r = v < .34 ? .0315 + .004 * v / .34 : .0355 + .006 * (v - .33); const p = ring(v < .34 ? .022 : .022 + (v - .333) * .10, a, r + Math.sin(a * 6 + v * 3) * .0009, 0); return { p: p, k: [4, .95 - .6 * Math.max(0, v - .34), u, v], w: [[B_FORE, 1]] }; }, false);
    // 魔杖：手削的木頭，不是正圓、有一點彎；握把刻螺紋，兩道銀箍
    const R = [[.0815, .0004, 6], [.0800, .0062, 6], [.0745, .0086, 6], [.0680, .0074, 6], [.0665, .0092, 5], [.050, .0104, 5], [.022, .0101, 5], [-.004, .0096, 5], [-.0860, .0088, 5], [-.0880, .0110, 6], [-.0970, .0110, 6], [-.0990, .0080, 5], [-.118, .0074, 5], [-.132, .0079, 5], [-.146, .0068, 5], [-.170, .0062, 5], [-.206, .0060, 5], [-.226, .0049, 5], [-.285, .0038, 5], [-.332, .0027, 5], [-.338, .0003, 5]];
    tube(8, R.length - 1, (u, v) => { const x = clamp(v, 0, 1) * (R.length - 1), i = Math.min(R.length - 2, x | 0), q = x - i, z = mix(R[i][0], R[i + 1][0], q), r = mix(R[i][1], R[i + 1][1], q), a = u * TAU, far = smooth(-.05, -.34, z), rr = r * (1 + (R[Math.round(x)][2] === 5 ? .07 * Math.sin(a * 3 + z * 60) : 0)); return { p: [Math.cos(a) * rr + far * .0052 * Math.sin(z * 17), Math.sin(a) * rr + far * .0045 * Math.sin(z * 23 + 1) - .0028 * far, z], k: [R[Math.round(x)][2], .62 + .38 * smooth(-.05, -.13, z), u, z], w: [[B_WAND, 1]] }; }, true);
    return G;
  }
  function buildHand() {
    const g = handGeo(), G = handParts(), n0 = g.attributes.position.count, n = n0 + G.p.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 4), SI = new Uint8Array(n * 4), SW = new Float32Array(n * 4), I = [];
    P.set(g.attributes.position.array.subarray(0, n0 * 3)); N.set(g.attributes.normal.array.subarray(0, n0 * 3)); P.set(G.p, n0 * 3); N.set(G.n, n0 * 3); K.set(G.k, n0 * 4);
    for (let i = 0; i < n0; i++) { K[i * 4 + 1] = g.attributes.aD.getW(i); for (let q = 0; q < 4; q++) { SI[i * 4 + q] = g.attributes.skinIndex.array[i * 4 + q]; SW[i * 4 + q] = g.attributes.skinWeight.array[i * 4 + q]; } }
    G.w.forEach((s, i) => { for (let q = 0; q < 4; q++) { SI[(n0 + i) * 4 + q] = s[q]; SW[(n0 + i) * 4 + q] = s[4 + q]; } });
    const gi = g.index.array; for (let i = 0; i < gi.length; i++) I.push(gi[i]); G.i.forEach(i => I.push(n0 + i));
    const o = new T.BufferGeometry(); o.setAttribute('position', new T.BufferAttribute(P, 3)); o.setAttribute('normal', new T.BufferAttribute(N, 3)); o.setAttribute('aK', new T.BufferAttribute(K, 4)); o.setAttribute('aSI', new T.BufferAttribute(SI, 4)); o.setAttribute('aSW', new T.BufferAttribute(SW, 4)); o.setIndex(I);
    o.boundingSphere = new T.Sphere(new V3(), 2);
    const X = SG.assets.tex, uB = { value: Array.from({ length: BONES }, () => new T.Matrix4()) }, uGlow = { value: new T.Vector4(1, .62, .26, 0) };
    const v = a => `vec3(${[a.x, a.y, a.z].map(f).join(',')})`, m = new T.MeshStandardMaterial({ roughness: 1, metalness: 1, side: T.FrontSide });
    m.customProgramCacheKey = () => 'duel-hand';
    m.onBeforeCompile = s => {
      bind(s.uniforms, { uB: uB, uGlow: uGlow, tSkin: { value: X.det_skin }, tCloth: { value: X.det_linen }, tBark: { value: X.det_bark } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aK, aSI, aSW; varying vec4 vK; varying vec3 vR, vRN; uniform mat4 uB[${BONES}];`)
        .replace('#include <beginnormal_vertex>', 'mat4 bm = uB[int(aSI.x)] * aSW.x + uB[int(aSI.y)] * aSW.y + uB[int(aSI.z)] * aSW.z + uB[int(aSI.w)] * aSW.w; vec3 objectNormal = mat3(bm) * normal; vK = aK; vR = position; vRN = normal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = (bm * vec4(position, 1.0)).xyz;')
        // 手永遠在最前面：深度壓進最前面的 5%，不會被近裁切面切掉，也不會插進怪物或石頭裡
        .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = (-1.0 + 0.10 * clamp((-mvPosition.z - 0.04) / 1.4, 0.0, 1.0)) * gl_Position.w;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vK; varying vec3 vR, vRN; uniform sampler2D tSkin, tCloth, tBark, tNoise; uniform vec4 uGlow; uniform float uTime;
float gH = 0.0, gR = 0.6, gM = 0.0, gE = 0.0, gSheen = 0.0; vec3 gSub = vec3(0.0);
vec3 tri(sampler2D t, vec3 p, vec3 w){ return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
void nail(vec3 c, vec3 n, vec3 d, float w, float l, inout vec3 col){
  vec3 q = vR - c, s = cross(n, d); float u = dot(q, s) / w, v = dot(q, d) / l, h = dot(q, n) / w; if (h < -1.1 || abs(v) > 1.7 || abs(u) > 1.5) return;
  float e = pow(abs(u), 2.6) + pow(abs(v + 0.05), 2.8 - 0.8 * step(0.0, v)), a = smoothstep(1.04, 0.90, e) * smoothstep(-0.95, -0.55, h), rim = smoothstep(1.55, 1.05, e) * (1.0 - a) * smoothstep(-0.95, -0.4, h);
  vec3 plate = mix(vec3(0.435, 0.262, 0.205), vec3(0.49, 0.335, 0.27), smoothstep(-0.55, -0.85, v)); plate = mix(plate, vec3(0.50, 0.405, 0.32), smoothstep(0.66, 0.80, v)); plate *= 0.96 + 0.05 * sin(u * 34.0);
  col = mix(col, plate, a); col *= 1.0 - 0.52 * rim; gR = mix(gR, 0.38, a); gH += a * 0.00045 - rim * 0.0006; gSub *= 1.0 - a * 0.7;
}
float crease(vec3 c, vec3 d, vec3 o, float k){ vec3 q = vR - c; k *= smoothstep(0.05, 0.75, dot(normalize(vRN), o)); float v = dot(q, d); if (length(q) > 0.016) return 0.0; float n = texture2D(tNoise, q.xy * 22.0).r - 0.5; float l = abs(v + n * 0.0040), l2 = abs(v - 0.0026 + n * 0.0052); return k * (0.55 * smoothstep(0.0010, 0.0001, l) + 0.40 * smoothstep(0.0008, 0.0001, l2) * step(0.45, n + 0.7) + 0.45 * exp(-v * v * 45000.0)); }`)
        .replace('#include <map_fragment>', `
#ifdef PC_BAKED                              // 花紋已經畫進貼圖（js/propcap.js）；只剩魔杖蓄力的光要即時算
{
  pcT = texture2D(uPcMap, vPcUv); pcN = texture2D(uPcNor, vPcUv); diffuseColor.rgb = pcT.rgb; gR = pcN.b; gM = clamp((pcN.a - 0.2) * 1.25, 0.0, 1.0); gSub = vec3(0.30, 0.070, 0.030) * step(vK.x, 0.5);
  if (vK.x > 4.5 && vK.x < 5.5 && uGlow.w > 0.0) { float z = vK.w; gE = max(smoothstep(-0.300, -0.338, z) * uGlow.w, uGlow.w * 0.30 * smoothstep(0.62, 0.72, texture2D(tNoise, vec2(vK.z * 7.0, z * 2.6)).r + 0.12 * sin(uTime * 7.0 + z * 40.0)) * smoothstep(-0.14, -0.33, z)); }
}
#else
{
  vec3 n = normalize(vRN), w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; vec3 c; float kd = vK.x;
  if (kd < 0.5) {
    vec3 a = tri(tSkin, vR * 21.0, w), b = tri(tNoise, vR * 14.0, w), b2 = tri(tNoise, vR * 46.0 + 0.3, w);
    c = vec3(0.345, 0.218, 0.160) * (0.84 + 0.32 * a.g); c = mix(c, vec3(0.360, 0.160, 0.115), smoothstep(0.45, 0.72, b.r) * 0.36);
    c = mix(c, vec3(0.24, 0.17, 0.155), smoothstep(0.58, 0.70, b.g) * 0.22 * smoothstep(0.02, 0.06, vR.z));                       // 手背透出來的青筋
    float rd = ${RUDDY.map(q => `exp(-dot(vR - ${v(q)}, vR - ${v(q)}) * 9000.0)`).join(' + ')}; c = mix(c, c * vec3(1.16, 0.80, 0.72), min(rd, 1.0) * 0.55);                  // 骨節泛紅
    c *= 0.92 + 0.16 * b2.r; gR = 0.60 + 0.20 * (a.b - 0.5) + 0.10 * b2.g; gH = (a.r - 0.5) * 0.00024 + (b2.r - 0.5) * 0.00042 + (b.g - 0.5) * 0.0012; gSub = vec3(0.30, 0.070, 0.030);
    float cr = ${CREASE.map(q => `crease(${v(q.c)}, ${v(q.d)}, ${v(q.o)}, ${f(q.k)})`).join(' + ')}; c *= 1.0 - 0.30 * cr; c = mix(c, c * vec3(1.10, 0.86, 0.80), smoothstep(0.02, 0.4, cr)); gH -= cr * 0.00055;
    ${NAILS.map(q => `nail(${v(q.c)}, ${v(q.n)}, ${v(q.d)}, ${f(q.w)}, ${f(q.l)}, c);`).join('\n    ')}
    c *= mix(vec3(1.0, 0.72, 0.62), vec3(1.0), smoothstep(0.25, 0.9, vK.y));                                                      // 指縫：光在皮膚裡繞一圈，陰影偏紅
  } else if (kd < 4.5) {
    vec2 q = vec2(vK.z * 5.0, vK.w * 5.6); float shirt = step(3.5, kd), lining = step(2.5, kd) * (1.0 - shirt), trim = step(1.5, kd) * step(kd, 2.5);
    vec3 a = texture2D(tCloth, q * (1.0 + shirt * 1.2)).rgb, b = texture2D(tNoise, q * 0.6).rgb, z = texture2D(tNoise, q * vec2(5.0, 6.0)).rgb;
    c = mix(vec3(0.034, 0.0225, 0.046), vec3(0.054, 0.037, 0.068), b.r) * (0.62 + 0.76 * a.g) * (0.86 + 0.28 * z.r);
    vec3 silver = mix(vec3(0.165, 0.165, 0.178), vec3(0.285, 0.285, 0.300), a.g);
    // 滾邊：細密的織紋，中間一道暗線的藤蔓；太大的花紋近看像毛衣
    float ez = vK.w / 0.062, vine = abs(ez - 0.50 - 0.17 * sin(vK.z * 138.0)), wv = 0.86 + 0.14 * sin(vK.z * 1150.0) * sin(vK.w * 2600.0); c = mix(c, silver * wv * (0.82 + 0.36 * z.g) * (1.0 - 0.40 * smoothstep(0.075, 0.035, vine)) * (1.0 - 0.45 * smoothstep(0.06, 0.03, abs(abs(ez - 0.5) - 0.40))), trim); c = mix(c, vec3(0.021, 0.014, 0.026) * (0.6 + 0.8 * a.g), lining); c = mix(c, vec3(0.255, 0.240, 0.208) * (0.66 + 0.62 * a.g), shirt);
    float band = step(kd, 1.5) * smoothstep(0.004, 0.0, abs(vK.w - 0.082)); c = mix(c, silver * 0.6, band);                       // 滾邊上面再繡一道細線
    gR = 0.92 - 0.12 * trim; gH = (a.r - 0.5) * 0.0011 + (z.r - 0.5) * 0.0005; gSheen = (1.0 - lining) * (0.35 + 0.35 * trim);
  } else if (kd < 5.5) {
    float z = vK.w; vec3 a = texture2D(tBark, vec2(vK.z * 0.5, z * 3.2)).rgb, b = texture2D(tNoise, vec2(vK.z * 2.0, z * 1.6)).rgb, g2 = texture2D(tNoise, vec2(vK.z * 7.0, z * 2.6)).rgb;
    c = mix(vec3(0.030, 0.0135, 0.0075), vec3(0.108, 0.050, 0.024), smoothstep(0.30, 0.72, b.r * 0.55 + g2.g * 0.5)) * (0.66 + 0.6 * a.g); gR = 0.52 + 0.22 * (g2.r - 0.3); gH = (g2.r - 0.5) * 0.00045 + (a.r - 0.5) * 0.0005;
    float grip = smoothstep(-0.085, -0.081, z) * smoothstep(0.066, 0.062, z), sp = abs(fract(vK.z * 2.0 + z * 46.0) - 0.5), cut = smoothstep(0.13, 0.05, sp) * grip; gH -= cut * 0.0012; c *= 1.0 - 0.62 * cut;      // 握把的螺旋刻痕
    float rg = smoothstep(0.0011, 0.0004, min(abs(z + 0.129), min(abs(z + 0.122), abs(z + 0.209)))); gH -= rg * 0.0008; c *= 1.0 - 0.55 * rg;
    gE = smoothstep(-0.300, -0.338, z) * uGlow.w; gE = max(gE, uGlow.w * 0.30 * smoothstep(0.62, 0.72, g2.r + 0.12 * sin(uTime * 7.0 + z * 40.0)) * smoothstep(-0.14, -0.33, z));                 // 蓄力時木紋從杖尖往回透光
  } else {
    float z = vK.w; vec3 b = texture2D(tNoise, vec2(vK.z * 3.0, z * 24.0)).rgb; c = mix(vec3(0.34, 0.335, 0.32), vec3(0.66, 0.65, 0.61), smoothstep(0.3, 0.65, b.r)); gM = 1.0; gR = 0.30 + 0.25 * b.g;
    float dk = smoothstep(0.0009, 0.0003, min(abs(z + 0.0900), abs(z + 0.0950))) * step(z, 0.0) + 0.6 * smoothstep(0.16, 0.06, abs(fract(vK.z * 9.0 + (z + 0.0925) * 60.0) - 0.5)) * smoothstep(0.0024, 0.0018, abs(z + 0.0925)); gH -= dk * 0.0004; c *= 1.0 - 0.55 * dk;
  }
  diffuseColor.rgb = c;
}
#endif`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR, 0.12, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gM;')
        .replace('#include <normal_fragment_maps>', '/*PC_NORMAL*/' + BUMP('gH') + '/*PC_END*/')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uGlow.rgb * gE * 2.6;')
        // 杖尖的燈離手只有一個手掌遠，亮度要封頂，手才不會燒白
        .replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometry, directLight );', 'getPointLightInfo( pointLight, geometry, directLight ); directLight.color /= 1.0 + max(directLight.color.r, max(directLight.color.g, directLight.color.b)) * 0.55;'))
        .replace('#include <aomap_fragment>', `
{
  vec3 V = normalize(vViewPosition); float nv = clamp(dot(normal, V), 0.0, 1.0), fz = pow(1.0 - nv, 3.0);
  reflectedLight.indirectDiffuse *= vK.y; reflectedLight.indirectSpecular *= vK.y * vK.y * (1.0 - 0.75 * gSheen); reflectedLight.directDiffuse *= 0.45 + 0.55 * vK.y; reflectedLight.directSpecular = min(reflectedLight.directSpecular * vK.y, vec3(vK.x < 0.5 ? 0.16 : vK.x > 5.5 ? 1.1 : 0.32));
  #if NUM_DIR_LIGHTS > 0
    vec3 L0 = directionalLights[0].direction, C0 = directionalLights[0].color; float back = clamp(dot(normal, L0) * 0.6 + 0.4, 0.0, 1.0) - clamp(dot(normal, L0), 0.0, 1.0);
    reflectedLight.directDiffuse += C0 * gSub * back * 0.22 * vK.y;                                                              // 皮膚透光：明暗交界帶一點紅
    reflectedLight.directDiffuse += (C0 * clamp(dot(normal, L0) * 0.5 + 0.5, 0.0, 1.0) * 0.10 + vec3(0.05, 0.06, 0.08)) * gSheen * fz * (diffuseColor.rgb * 2.0 + 0.05);      // 羊毛邊緣的絨光
  #endif
}`).replace('#include <fog_fragment>', '');
    };
    const mesh = new T.Mesh(o, m); mesh.name = 'DuelHand'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = -20; mesh.matrixAutoUpdate = false;
    mesh.onBeforeRender = (r, s, cam) => { if (hand.free) return; mesh.matrixWorld.copy(cam.matrixWorld); };
    // 手只算一盞燈：夕陽。天光、火光查光球圖，杖尖的光 = 烘好的受光圖 × 亮度。
    // 光球圖只有朝鏡頭的那半顆，手在畫面角落，被夕陽照到的邊緣剛好在另外半顆：扣掉光球圖裡錯的那份夕陽（sunB），換成對的（sunN）
    SG.pcap.use('hand', mesh, { front: true, env: 0.55, dull: 0.2, tip: true, patch: s => 'uniform vec3 uMcSun, uMcSunC, uTip;\n' + s.replace('totalSpecular = vec3(0.0);', `totalSpecular = vec3(0.0);
{
  vec3 V = normalize(vViewPosition), Hv = normalize(V + uMcSun); float sunD = dot(normal, uMcSun), sunN = clamp(sunD, 0.0, 1.0), sunB = clamp(dot(vec3(normal.xy, abs(normal.z)), uMcSun), 0.0, 1.0), ao = 0.45 + 0.55 * vK.y;
  vec3 skinBase = diffuseColor.rgb * (1.0 - metalnessFactor);
  totalDiffuse += uMcSunC * (skinBase * ((sunN - sunB) * ao * RECIPROCAL_PI) + gSub * ((clamp(sunD * 0.6 + 0.4, 0.0, 1.0) - sunN) * 0.22 * vK.y)) + skinBase * uTip * pcT.a;      // 皮膚透光：明暗交界帶一點紅
  float nv = clamp(dot(normal, V), 0.02, 1.0), nh = clamp(dot(normal, Hv), 0.0, 1.0), vh = clamp(dot(V, Hv), 0.0, 1.0), a = roughnessFactor * roughnessFactor, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0;
  vec3 f0 = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
  totalSpecular = min(uMcSunC * (f0 + (1.0 - f0) * pow(1.0 - vh, 5.0)) * (sunN * a2 / (d * d) * 0.5 * RECIPROCAL_PI / max(mix(2.0 * sunN * nv, sunN + nv, a), 0.02) * vK.y), vec3(vK.x < 0.5 ? 0.16 : vK.x > 5.5 ? 1.1 : 0.32));
}`) });
    return { mesh: mesh, uB: uB.value, glow: uGlow.value, tris: I.length / 3 };
  }

  /* ---------- 姿勢 ----------
   * g = 握把的位置（鏡頭座標，視角 55 度時的構圖）、w = 杖指的方向、d = 手背朝向、a = 有多少比例改成瞄準 hand.aim（抬高 up 弧度）
   * f = 彈簧的快慢、z = 阻尼（小於 1 會甩過頭再回來）、e = 手肘；keys = 分段的中繼目標 [到第幾秒為止, 覆寫]，揮杖的預備、甩出、收勢就靠它 */
  const POSE = {
    hide: { g: [.34, -.52, -.50], w: [-.10, .35, -.93], d: [.42, .85, .2], f: 9, z: 1 },
    rest: { g: [.285, -.222, -.57], w: [-.62, .12, -.77], d: [.46, .84, .28], f: 9, z: .9 },
    salute: { g: [.050, -.196, -.545], w: [-.02, 1, -.10], d: [.78, .05, -.45], e: [.30, -.60, -.28], f: 11, z: .82, keys: [[.20, { g: [.22, -.20, -.56], w: [-.30, .55, -.78], d: [.6, .75, .1] }]] },
    // flick 甩到右邊收住：杖要跟視線錯開，不然會縮成一個點
    flick: { g: [.268, -.166, -.60], w: [-.38, .34, -.86], d: [.50, .80, .30], e: [.40, -.60, -.14], f: 12, z: .70, keys: [[.13, { g: [.055, -.140, -.49], w: [-.12, .96, .22], d: [.72, .2, -.66], f: 17, z: 1 }], [.32, { g: [.205, -.170, -.60], w: [.90, .10, -.42], d: [.10, .96, .15], f: 24, z: .72 }]] },
    ready: { g: [.262, -.165, -.575], w: [-.54, .34, -.77], d: [.50, .80, .30], a: .25, up: .30, f: 11, z: .74 },
    charge: { g: [.268, -.150, -.53], w: [-.44, .60, -.67], d: [.52, .70, .48], a: .20, up: .36, f: 9, z: .85 },
    // cock 往右後方收住：牠撲到眼前時用，杖尖的光讓開牠的臉，接著順勢甩出去
    cock: { g: [.310, -.130, -.52], w: [.10, .80, -.59], d: [.62, .55, .56], a: .05, up: .36, f: 13, z: .80 },
    cast: { g: [.238, -.150, -.62], w: [-.42, .26, -.87], d: [.50, .82, .26], e: [.42, -.48, -.16], a: .40, up: .20, f: 13, z: .66, keys: [[.075, { g: [.290, -.085, -.47], up: .60, f: 30, z: 1 }], [.20, { g: [.180, -.120, -.79], up: .02, f: 38, z: .75 }]] },
    hold: { g: [.250, -.155, -.58], w: [-.46, .28, -.84], d: [.50, .82, .28], e: [.42, -.48, -.14], a: .35, up: .22, f: 17, z: .72 },
    guard: { g: [.245, -.090, -.53], w: [-.93, .32, -.18], d: [.22, .80, .52], e: [.58, -.42, -.36], f: 21, z: .72 },
    hurt: { g: [.330, -.215, -.50], w: [-.06, .62, -.78], d: [.60, .62, .50], f: 15, z: .52, keys: [[.10, { g: [.36, -.12, -.43], w: [.25, .82, -.48], f: 30, z: .8 }]] },
    lower: { g: [.290, -.270, -.56], w: [-.48, -.42, -.77], d: [.40, .90, -.10], f: 6, z: 1 }
  };
  const Q1 = new T.Quaternion(), Q2 = new T.Quaternion(), Q3 = new T.Quaternion(), M1 = new T.Matrix4(), M2 = new T.Matrix4(), M3 = new T.Matrix4(), a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), a5 = new V3(), ONE = new V3(1, 1, 1), REF = Math.tan(27.5 * Math.PI / 180);
  const hand = duel.hand = {
    aim: new V3(0, 2, -2), charge: 0, strain: 0, push: 0, tip: new V3(), pose: 'hide', t: 9, mesh: null, free: false,
    set(p) { if (!POSE[p] || p === hand.pose) return; hand.pose = p; hand.t = 0; },
    show(on) { shown = !!on; if (H) H.mesh.visible = shown; },
    snap() { hand.t = 9; jump = true; },                                 // 直接站定在目前姿勢，不走彈簧
    sync(cam) { if (H) hand.tip.set(...HAND.tip).applyMatrix4(H.uB[B_WAND]).applyMatrix4(cam.matrixWorld); }
  };
  let H = null, shown = true, jump = true, stand = true;
  const S0 = { p: new V3(.3, -.46, -.42), v: new V3(), q: new T.Quaternion(), w: new V3(), hem: new V3(), hemV: new V3(), lagQ: new T.Quaternion(), wx: 0, wy: 0, wvx: 0, wvy: 0, camQ: new T.Quaternion(), camP: new V3(), have: false, sq: 0, sqV: 0, ch: 0, st: 0, pu: 0 };
  /* 目標的姿態：杖的方向＋手背 → 四元數 */
  function lookQ(w, d, out) { const z = a3.copy(w).normalize().negate(), x = a4.crossVectors(a5.copy(d), z).normalize(), y = a5.crossVectors(z, x); M1.makeBasis(x, y, z); return out.setFromRotationMatrix(M1); }
  const tgt = { g: new V3(), w: new V3(), d: new V3() }, elbow = new V3(), camInv = new T.Matrix4();
  hand.update = function (dt, cam, wind) {
    if (!H) return; dt = Math.min(dt, .1); hand.t += dt; const t = U.uTime.value, S = S0, def = POSE[hand.pose]; let key = null;
    if (def.keys) for (const k of def.keys) if (hand.t < k[0]) { key = k[1]; break; }
    const pick = n => key && key[n] !== undefined ? key[n] : def[n], fq = pick('f') || 10, ze = pick('z') || .8, aimK = pick('a') || 0;
    S.ch += (hand.charge - S.ch) * (1 - Math.exp(-dt * 10)); S.st += (hand.strain - S.st) * (1 - Math.exp(-dt * 9)); S.pu += (hand.push - S.pu) * (1 - Math.exp(-dt * 8)); wind = wind || 0;
    const fk = mix(1, Math.tan(cam.fov * Math.PI / 360) / REF, .8);      // 視角變寬，手跟著往外移，構圖才不會跑掉
    camInv.copy(cam.matrixWorld).invert();
    tgt.g.fromArray(pick('g')); tgt.w.fromArray(pick('w')).normalize(); tgt.d.fromArray(pick('d'));
    // 呼吸、風、蓄力與角力的顫抖（幾個不成比例的頻率疊起來，不會看出週期）
    const br = Math.sin(t * 1.55), tr = S.st * S.st * .0042 + S.ch * S.ch * .0013, shake = q => Math.sin(t * 31.7 + q * 2.1) * .5 + Math.sin(t * 47.3 + q * 4.7) * .32 + Math.sin(t * 19.1 + q) * .3;
    tgt.g.y += br * .0034 + shake(1) * tr; tgt.g.x += Math.sin(t * .83 + 1) * .0024 + shake(2) * tr + wind * .0022 * Math.sin(t * 5.3); tgt.g.z += shake(3) * tr * .7 - S.pu * .055 + (S.pu < 0 ? .012 : 0) * S.pu; tgt.g.y += S.pu * .012;
    tgt.g.x *= fk; tgt.g.y *= fk;
    if (aimK) { a1.copy(hand.aim).applyMatrix4(camInv).sub(tgt.g).normalize(); const up = pick('up') || 0; a1.y += up * -a1.z; a1.x += up * .10; tgt.w.lerp(a1.normalize(), aimK).normalize(); }
    tgt.w.x += Math.sin(t * 1.1) * .010 + shake(4) * tr * 5; tgt.w.y += Math.sin(t * .9 + 2) * .011 + shake(5) * tr * 5;
    lookQ(tgt.w, tgt.d, Q1);
    // 轉頭時手慢半拍；鏡頭一下子跳很遠（切鏡）就不拖
    cam.getWorldQuaternion(Q2); a1.setFromMatrixPosition(cam.matrixWorld);
    if (S.have) { Q3.copy(Q2).invert().multiply(S.camQ); const ang = 2 * Math.acos(Math.min(1, Math.abs(Q3.w))); if (ang < .5 && a1.distanceTo(S.camP) < 1) { S.lagQ.premultiply(Q3.slerp(M1q, .62)); } else S.lagQ.identity(); }
    S.camQ.copy(Q2); S.camP.copy(a1); S.have = true; S.lagQ.slerp(M1q, 1 - Math.exp(-dt * 9)); { const ang = 2 * Math.acos(Math.min(1, Math.abs(S.lagQ.w))); if (ang > .16) S.lagQ.slerp(M1q, 1 - .16 / ang); }
    // 位置、姿態各一條彈簧，切成小步才穩
    if (jump) { S.p.copy(tgt.g); S.q.copy(Q1); S.v.set(0, 0, 0); S.w.set(0, 0, 0); jump = false; stand = true; }
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      S.v.addScaledVector(a1.subVectors(tgt.g, S.p), fq * fq * h).multiplyScalar(Math.exp(-2 * ze * fq * h)); S.p.addScaledVector(S.v, h);
      Q3.copy(S.q).invert().premultiply(Q1); if (Q3.w < 0) Q3.set(-Q3.x, -Q3.y, -Q3.z, -Q3.w); const s = Math.hypot(Q3.x, Q3.y, Q3.z), an = 2 * Math.atan2(s, Q3.w), fr = fq * 1.08; if (s > 1e-6) S.w.addScaledVector(a1.set(Q3.x, Q3.y, Q3.z).multiplyScalar(1 / s), an * fr * fr * h);
      S.w.multiplyScalar(Math.exp(-2 * (ze + .04) * fr * h)); const wl = S.w.length(); if (wl > 1e-6) S.q.premultiply(Q3.setFromAxisAngle(a1.copy(S.w).multiplyScalar(1 / wl), wl * h)).normalize();
      // 杖尖比手慢半拍；袖口更慢
      a1.copy(S.w).applyQuaternion(Q3.copy(S.q).invert()); S.wvx += ((-a1.x * .016 - S.wx) * 900 - S.wvx * 34) * h; S.wvy += ((-a1.y * .016 - S.wy) * 900 - S.wvy * 34) * h; S.wx += S.wvx * h; S.wy += S.wvy * h;
      S.hemV.addScaledVector(a1.copy(S.v).multiplyScalar(-.050).sub(S.hem), 210 * h).multiplyScalar(Math.exp(-13 * h)); S.hem.addScaledVector(S.hemV, h);
    }
    S.hem.clampLength(0, .035);
    const squeeze = clamp((key ? .6 : 0) + S.st * .8 + S.ch * .5, 0, 1); S.sq += (squeeze - S.sq) * (1 - Math.exp(-dt * 14));
    build(wind, t, fk, dt); hand.sync(cam); H.glow.w = S.ch * S.ch * 1.0 + S.st * .25;
  };
  const M1q = new T.Quaternion();                                        // 單位四元數（別改它）
  const at0 = new V3(), P3 = p => at0.set(p[0], p[1], p[2]), AX = { i: FU('idx'), t: new V3(.08, .99, 0).normalize(), f: FU('rng') };      // 負的角度 = 握緊
  function pivot(out, base, p, axis, ang) { M2.makeTranslation(p[0], p[1], p[2]); M3.makeRotationAxis(axis, ang); out.multiplyMatrices(base, M2).multiply(M3); M2.makeTranslation(-p[0], -p[1], -p[2]); out.multiply(M2); return out; }
  function build(wind, t, fk, dt) {
    const S = S0, B = H.uB, hm = B[B_HAND]; Q2.copy(S.lagQ).multiply(S.q); a1.copy(S.p).applyQuaternion(S.lagQ); hm.compose(a1, Q2, ONE);
    // 手肘大致固定在畫面外的右下方：手腕轉、前臂只跟一部分
    const wr = P3(HAND.wrist).applyMatrix4(hm), e = (POSE[hand.pose].e || [.36, -.50, -.10]); elbow.lerp(a2.set(e[0] * fk, e[1] * fk, e[2]), stand ? 1 : 1 - Math.exp(-dt * 7.7)); stand = false; a2.copy(HAND.fore).applyQuaternion(Q2); a3.subVectors(elbow, wr).normalize();
    Q3.setFromUnitVectors(a2, a3); const an = 2 * Math.acos(Math.min(1, Math.abs(Q3.w))), lim = .75; Q1.identity(); Q1.slerp(Q3, an > lim ? lim / an : 1); Q1.multiply(Q2);
    a4.set(...HAND.wrist).applyQuaternion(Q1); a5.subVectors(wr, a4); B[B_FORE].compose(a5, Q1, ONE);
    a5.add(S.hem); a5.x += .0030 * wind * Math.sin(t * 6.1); a5.y += .0022 * Math.sin(t * 1.55 - .7) + .003 * wind * Math.sin(t * 8.3 + 1); B[B_HEM].compose(a5, Q1, ONE);
    // 沒用力的時候手指鬆鬆地搭著，偶爾重新握一下；蓄力、出手時收緊
    const s = S.sq, J = HAND, r = 1 - s, g1 = .5 + .5 * Math.sin(t * .83), g2 = .5 + .5 * Math.sin(t * .83 - .9);
    pivot(B[B_I1], hm, J.idx[0], AX.i, .050 * r * g1 - .012 * s); pivot(B[B_I2], B[B_I1], J.idx[1], AX.i, .10 * r * g1 - .030 * s);
    pivot(B[B_T1], hm, J.thb[0], AX.t, .030 * r - .010 * s); pivot(B[B_T2], B[B_T1], J.thb[1], AX.t, .045 * r - .050 * s);
    pivot(B[B_F1], hm, J.mid[0], AX.f, .035 * r * g2 - .010 * s); pivot(B[B_F2], B[B_F1], J.mid[1], AX.f, .075 * r * g2 - .025 * s);
    M3.makeRotationFromEuler(E1.set(S.wx, S.wy, 0)); B[B_WAND].multiplyMatrices(hm, M3);
  }
  const E1 = new T.Euler();
  /* 回到剛載入時的樣子：下一場的第一幀直接站定，不會從上一場的姿勢彈過來 */
  hand.reset = function () {
    const S = S0; hand.pose = 'hide'; hand.t = 9; hand.charge = hand.strain = hand.push = 0; jump = true; S.have = false; S.sq = S.sqV = S.ch = S.st = S.pu = S.wx = S.wy = S.wvx = S.wvy = 0;
    [S.v, S.w, S.hem, S.hemV].forEach(v => v.set(0, 0, 0)); S.lagQ.identity(); if (H) H.glow.w = 0;
  };

  /* ==================== 羊皮紙卷軸 ====================
   * 一支一個網格：紙、兩捲沒攤完的紙、兩根木軸（金頭）、緞帶與蠟封。形狀由一條「脊線」決定：NS 個點，每一點有位置（uC）與紙高的方向（uB，長度＝半高），紙沿著它長出來。
   *   launch(o)   排好路線：從鞍旁竄出來 → 先甩向另一邊、翻過頭頂 → 從 side 那一側貼著鏡頭掃進來 → 最後一段路就是攤開後的弧（兩頭近、中間遠，把視野包住）
   *   pose(…)     紙帶像蛇一樣順著路線走，後面那一捲邊走邊放紙；到位時繃緊，波從頭傳到尾、兩頭彈一下，之後只剩風吹的起伏
   *   at(x, y)    紙面上某一點的世界座標（x、y 都是 -1..1），火星、火舌從這裡出來
   * 種類（aS.x）：0 紙、1 捲起來的紙、2 木軸、3 緞帶、4 蠟封。aS.y = 哪一頭（-1 左、1 右）；position 只拿來放形狀參數，不是座標。
   * 片段著色器裡的花紋用「設計尺寸」（半寬 QW、半高 QH）算，跟實際放多大無關。 */
  const NS = 9, QW = .74, QH = .30, PAPER_H = .53, ARC = { x: 1.17, near: 1.45, far: 2.20, y: .10 };      // ARC：玩家眼前的弧，兩頭與中間各離眼睛多遠
  const scrolls = [];
  /* 金頭的輪廓：[高度, 半徑, 法線的上下分量]，設計尺寸 */
  const KNOB = [[.318, .0125, 0], [.322, .0215, -.7], [.330, .0215, .6], [.334, .0120, .3], [.342, .0120, -.3], [.348, .0215, -.75], [.358, .0290, -.25], [.369, .0285, .35], [.380, .0195, .8], [.386, .0090, .6], [.391, .0100, .1], [.399, .0055, .8], [.404, .0004, 1]];
  function scrollGeo() {
    const S = [], I = [], P = [], grid = (nu, nv, fn) => { const b = S.length / 4; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const o = fn(i / nu, j / nv, j); S.push(o[0], o[1], o[2], o[3]); P.push(o[4] || 0, o[5] || 0, o[6] || 0); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; I.push(a, a + 1, c, a + 1, c + 1, c); } };
    grid(44, 8, (u, v) => [0, 0, u * 2 - 1, v * 2 - 1]);
    const CAP = [[-1, .25], [-1, 1], [1, 1], [1, .25]]; [-1, 1].forEach(s => { grid(16, 1, (u, v) => [1, s, u, v * 2 - 1, 1]); [0, 2].forEach(k => grid(16, 1, (u, v, j) => [1, s, u, CAP[k + j][0], CAP[k + j][1], 1])); });
    const rod = KNOB.map(k => [-k[0], k[1], -k[2]]).reverse().concat(KNOB); [-1, 1].forEach(s => grid(12, rod.length - 1, (u, v, j) => [2, s, u, 0, rod[j][0], rod[j][1], rod[j][2]]));
    grid(12, 1, (u, v) => [3, 0, u, v * 2 - 1]); grid(9, 2, (u, v) => [4, 0, u, v]);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new T.Float32BufferAttribute(S, 4)); g.setIndex(I); g.boundingSphere = new T.Sphere(new V3(), 30); return g;
  }
  function scrollMat(u) {
    const X = SG.assets.tex, m = new T.MeshStandardMaterial({ roughness: 1, metalness: 1, side: T.DoubleSide });
    m.customProgramCacheKey = () => 'duel-scroll'; m.userData.u = u;
    m.onBeforeCompile = s => {
      bind(s.uniforms, u); s.uniforms.tPage = { value: X.tex_manuscript_col }; s.uniforms.tBark = { value: X.det_bark };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aS; varying vec4 vS; varying vec3 vL; uniform vec4 uSt; uniform float uTime, uSway; uniform vec3 uC[${NS}], uB[${NS}];
vec3 cr(vec3 a, vec3 b, vec3 c, vec3 d, float t){ return b + 0.5 * t * ((c - a) + t * ((2.0 * a - 5.0 * b + 4.0 * c - d) + t * (3.0 * (b - c) + d - a))); }
vec3 dr(vec3 a, vec3 b, vec3 c, vec3 d, float t){ return 0.5 * ((c - a) + t * (2.0 * (2.0 * a - 5.0 * b + 4.0 * c - d) + 3.0 * t * (3.0 * (b - c) + d - a))); }
/* 脊線上的一點：位置、往右的切線（沒有正規化）、紙高的方向 */
void spine(float s, out vec3 P, out vec3 D, out vec3 B){
  s = clamp(s, 0.0, ${f(NS - 1.001)}); int i = int(s); float t = s - float(i); vec3 b = uC[i], c = uC[i + 1], a = i > 0 ? uC[i - 1] : 2.0 * b - c, d = i < ${NS - 2} ? uC[i + 2] : 2.0 * c - b;
  P = cr(a, b, c, d, t); D = dr(a, b, c, d, t); B = mix(uB[i], uB[i + 1], t * t * (3.0 - 2.0 * t));
}
/* 紙離開脊線多遠：風吹的波、上下緣往外翹、破角捲得更多 */
float bil(vec2 q){
  float e = smoothstep(0.80, 1.0, abs(q.x)), c = abs(q.y), z = (0.052 * sin(q.x * 6.0 + uTime * 1.5 + q.y * 0.6) + 0.026 * sin(q.x * 13.0 - uTime * 2.3 + q.y * 1.6)) * (1.0 - e) * (0.35 + uSway);
  z += c * c * c * (0.150 + 0.075 * sin(q.x * 3.1 + uTime * 0.7 + q.y) + 0.030 * sin(q.x * 11.0 + q.y * 3.0)) * (1.0 - 0.75 * e); return z + 0.030 * q.y * sin(q.x * 3.3 + 0.8) * (1.0 - e);
}`)
        .replace('#include <beginnormal_vertex>', `
float op = uSt.x; vec3 pp, objectNormal, sP, sD, sB; vS = aS; float sd = aS.y;
spine(aS.x < 0.5 ? (aS.z * 0.5 + 0.5) * ${f(NS - 1)} : aS.x < 2.5 ? (sd * 0.5 + 0.5) * ${f(NS - 1)} : ${f((NS - 1) / 2)}, sP, sD, sB);
float hh = length(sB), hk = hh / ${f(PAPER_H)}, dl = max(length(sD), 1e-4); vec3 tD = sD / dl, tB = sB / hh, tN = normalize(cross(tD, tB) + vec3(0.0, 1e-6, 0.0));
float R = mix(0.066, 0.088, op) * hk;
if (aS.x < 0.5) {
  vec2 q = aS.zw; float amp = hk * op, h0 = bil(q), hx = (bil(q + vec2(0.01, 0.0)) - h0) * 100.0 * amp, hy = (bil(q + vec2(0.0, 0.01)) - h0) * 100.0 * amp;
  pp = sP + sB * q.y * (1.0 + 0.012 * sin(q.x * 11.0) + 0.008 * sin(q.x * 27.0 + 1.0)) + tN * h0 * amp;
  objectNormal = normalize(tN - tD * hx / (dl * ${f((NS - 1) / 2)}) - tB * hy / hh); vL = vec3(q.x * op * ${f(QW)}, q.y * ${f(QH)}, 0.0);
} else if (aS.x < 1.5) {
  float a = aS.z * 6.2831853, rr = position.x * (1.0 + 0.05 * sin(a * 2.0 + sd)); vec2 c = vec2(cos(a), sin(a)); vec3 o = tD * c.x + tN * c.y;
  pp = sP + tN * R * 0.94 + o * R * rr + sB * aS.w * (0.985 + 0.010 * sin(a * 3.0)); objectNormal = position.y > 0.5 ? tB * aS.w : o; vL = vec3(c.x * rr * 0.044, aS.w * ${f(QH)}, c.y * rr * 0.044);
} else if (aS.x < 2.5) {
  float a = aS.z * 6.2831853, k = ${f(PAPER_H / QH)} * hk; vec2 c = vec2(cos(a), sin(a)); vec3 o = tD * c.x + tN * c.y;
  pp = sP + tN * R * 0.94 + o * position.y * k * 1.12 + tB * position.x * k; objectNormal = normalize(o * (1.0 - abs(position.z)) + tB * position.z + o * 0.05); vL = vec3(c.x * position.y, position.x, c.y * position.y);
} else {
  float a = aS.z * 6.2831853, k = 1.0 - smoothstep(0.0, 0.10, op); vec2 c = vec2(cos(a), sin(a)); vec3 l, n;
  if (aS.x < 3.5) { l = vec3(sign(c.x) * 0.041 * smoothstep(0.0, 0.25, abs(c.x)) + c.x * 0.0475, 0.03 + aS.w * 0.022 + 0.003 * sin(a * 2.0), 0.044 + c.y * 0.0475); n = normalize(vec3(c.x * 0.5, 0.0, c.y)); }
  else { float r = aS.w < 0.25 ? 0.0 : (0.034 + 0.0035 * sin(a * 3.0 + 1.0) + 0.002 * sin(a * 7.0)) * (aS.w > 0.75 ? 1.0 : 0.86); l = vec3(cos(a) * r + 0.012, 0.03 + sin(a) * r, 0.093 + (aS.w > 0.75 ? 0.0 : 0.0075)); n = aS.w > 0.75 ? normalize(vec3(cos(a), sin(a), 0.5)) : vec3(0.0, 0.0, 1.0); }
  pp = sP + (tD * l.x + tB * l.y + tN * l.z) * k * hk * 1.55; objectNormal = tD * n.x + tB * n.y + tN * n.z; vL = l;
}`)
        .replace('#include <begin_vertex>', 'vec3 transformed = pp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vS; varying vec3 vL; uniform vec4 uSt; uniform sampler2D tText, tPage, tBark, tNoise; uniform float uTime, uKind; float gH = 0.0, gR = 0.8, gM = 0.0; vec3 gE = vec3(0.0);`)
        .replace('#include <map_fragment>', `
{
  vec3 c; float op = uSt.x, ink = uSt.y, burn = uSt.z, body = uSt.w;
  if (vS.x < 1.5) {
    bool flat0 = vS.x < 0.5; vec2 q = flat0 ? vec2(vL.x / ${f(QW)}, vS.w) : vec2(vS.y * (0.94 + 0.39 * vS.z), vS.w);
    vec2 uv = q * 0.5 + 0.5; vec3 n = texture2D(tNoise, q * vec2(0.62, 0.27) + 0.2).rgb, n2 = texture2D(tNoise, q * vec2(2.6, 1.05) + 0.7).rgb, fb = texture2D(tNoise, vL.xy * vec2(2.0, 9.0)).rgb;
    // 邊緣破損、焦黑：紙邊不是直線，缺角
    float ey = (1.0 - abs(q.y)) * ${f(QH)}, tear = 0.004 + 0.020 * smoothstep(0.52, 0.72, n2.r) + 0.034 * smoothstep(0.60, 0.74, n.g); if (flat0 && ey < tear) discard;
    float ed = flat0 ? ey - tear : 1.0;
    // 燒掉：從四周往中間，邊上一圈餘燼
    if (burn > 0.0) { float b = 1.08 - 0.42 * max(min(abs(q.x), 1.0) * 0.9, abs(q.y)) + (n.r - 0.5) * 1.1 + (n2.g - 0.5) * 0.45 - burn * 1.95; if (b < 0.0) discard; gE += vec3(1.55, 0.52, 0.10) * smoothstep(0.030, 0.0, b) + vec3(0.62, 0.13, 0.018) * smoothstep(0.11, 0.015, b); ed = min(ed, b * 0.10); }
    vec3 pg = pow(texture2D(tPage, vec2(uv.x * 0.96 + 0.02, uv.y * 0.40 + 0.30), 5.0).rgb, vec3(1.0)), fine = texture2D(tNoise, q * vec2(9.0, 3.8) + 0.3).rgb, fib = texture2D(tNoise, q * vec2(17.0, 21.0) + 0.1).rgb; if (!flat0) fb = mix(vec3(0.5), fb, 0.22);
    vec3 paper = mix(vec3(0.400, 0.250, 0.115), vec3(0.640, 0.455, 0.245), smoothstep(0.30, 0.68, n.r * 0.7 + n2.b * 0.35)) * (0.86 + 0.26 * fb.g) * (0.86 + 0.28 * fine.r) * (0.88 + 0.24 * fib.g) * mix(vec3(1.0), pg * 1.9, 0.18);
    paper *= 1.0 - 0.22 * smoothstep(0.55, 0.70, n2.g); paper = mix(paper, vec3(0.21, 0.125, 0.060), smoothstep(0.60, 0.70, n.b) * 0.35);                 // 水漬、茶色斑
    float scorch = smoothstep(0.050, 0.004, ed + (n2.b - 0.5) * 0.020); paper = mix(paper, vec3(0.115, 0.058, 0.026), scorch * 0.80); paper = mix(paper, vec3(0.012, 0.008, 0.006), smoothstep(0.012, 0.001, ed));
    gR = 0.86; gH = (n2.r - 0.5) * 0.0050 + (fb.r - 0.5) * 0.0012 + (fine.g - 0.5) * 0.0024 + (fib.r - 0.5) * 0.0011; c = paper;
    if (flat0) {
      bool face = gl_FrontFacing; float side = 1.0 - smoothstep(0.86, 0.98, abs(vS.z)) * op; c *= 0.46 + 0.54 * side;                                       // 快捲進去的地方照不到光
      if (face) {
        // 飾邊：兩道細線與四角的卷草，畫在紙上、褪了色
        vec2 b2 = vec2((1.0 - abs(q.x)) * ${f(QW)}, (1.0 - abs(q.y)) * ${f(QH)}); float bd = min(b2.x - 0.115, b2.y - 0.052), ln = smoothstep(0.0030, 0.0012, abs(bd)) + 0.7 * smoothstep(0.0020, 0.0006, abs(bd - 0.011)); vec2 cn = b2 - vec2(0.115, 0.052) - 0.035; float cr = length(cn); ln += 0.8 * smoothstep(0.0028, 0.001, abs(cr - 0.024 - 0.008 * sin(atan(cn.y, cn.x) * 3.0))) * step(bd, 0.09);
        ln *= step(-0.004, bd) * smoothstep(0.25, 0.5, n2.b + 0.1); c = mix(c, vec3(0.20, 0.085, 0.035), min(ln, 1.0) * 0.62);
        // 字：由中間往兩邊燒出來。剛燒到的地方發亮，冷了變成浮在紙上的金字：四周一圈焦黑、右下有影子
        float e = texture2D(tText, uv).r, es = texture2D(tText, uv + vec2(-0.0075, 0.0210)).r, sharp = smoothstep(0.50, 0.60, e), rim = smoothstep(0.24, 0.38, e) * (1.0 - sharp), halo = smoothstep(0.02, 0.45, e);
        float fr = ink * 1.32 - abs(q.x) - (n2.r - 0.5) * 0.16, on = smoothstep(0.0, 0.03, fr) * (1.0 - smoothstep(0.0, 0.17, burn)), hot = on * exp(-max(fr, 0.0) * 4.2) * (1.0 - smoothstep(0.93, 1.0, ink)) + on * (1.0 - smoothstep(0.80, 1.0, ink)) * 0.35, cold = 1.0 - min(hot, 1.0);
        c = mix(c, c * vec3(0.50, 0.32, 0.20), halo * on * 0.65); c *= 1.0 - 0.62 * smoothstep(0.30, 0.62, es) * on * (1.0 - sharp);                       // 字的四周燙黃、底下的影子
        c = mix(c, vec3(0.040, 0.017, 0.010), rim * on * 0.92);
        vec3 gold = mix(vec3(0.66, 0.235, 0.034), vec3(1.0, 0.575, 0.150), smoothstep(-0.62, 0.55, q.y + (fine.r - 0.5) * 0.25)) * (0.80 + 0.40 * n2.b); float mt = sharp * on * cold;
        c = mix(c, gold, sharp * on); gM = mt * 0.90; gR = mix(gR, 0.30 + 0.16 * fine.b, mt); gH += smoothstep(0.30, 0.86, e) * on * 0.0170 - rim * on * 0.0020;
        float core = smoothstep(0.62, 0.95, e); gE += (mix(vec3(0.62, 0.090, 0.006), vec3(1.30, 0.37, 0.040), core) * (sharp + rim * 0.5) + vec3(0.36, 0.060, 0.006) * halo * halo) * hot; gE += gold * mt * (0.20 + 0.05 * sin(uTime * 2.0 + q.x * 5.0));
      } else c *= 0.72;
    } else { float lr = length(vL.xz) * 22.7; c *= 0.74 + 0.22 * n.b; if (lr < 0.93) c *= 0.35 + 0.65 * smoothstep(0.2, 0.7, abs(fract(lr * 7.0 + vS.z) - 0.5) * 2.0); }      // 捲紙的兩端看得到一層一層
  } else if (vS.x < 2.5) {
    float ay = abs(vL.y), gold = smoothstep(0.3175, 0.3195, ay); vec3 b = texture2D(tBark, vec2(vS.z * 0.5, vL.y * 2.2)).rgb, n = texture2D(tNoise, vec2(vS.z * 2.0, vL.y * 9.0)).rgb; c = mix(vec3(0.095, 0.042, 0.020) * (0.6 + 0.9 * b.g), vec3(0.78, 0.50, 0.17) * (0.62 + 0.62 * n.r), gold); gM = gold; gR = mix(0.46, 0.27 + 0.25 * n.g, gold); gH = (b.r - 0.5) * 0.0010 * (1.0 - gold);
    if (burn > 0.0) { float bb = 0.95 + (n.r - 0.5) * 0.8 - burn * 1.45; if (bb < 0.0) discard; gE += vec3(2.3, 0.86, 0.20) * smoothstep(0.12, 0.0, bb); }
  } else if (vS.x < 3.5) { vec3 n = texture2D(tNoise, vec2(vS.z * 3.0, vS.w * 0.4)).rgb; c = mix(vec3(0.060, 0.030, 0.092), vec3(0.115, 0.062, 0.165), n.g) * (0.75 + 0.5 * smoothstep(0.0, 1.0, abs(vS.w))); gR = 0.42; }
  else { vec2 q = (vL.xy - vec2(0.012, 0.03)) / 0.030; float r = length(q), a = atan(q.y, q.x), n = texture2D(tNoise, q * 0.4).r, mk = min(abs(r - 0.72), min(abs(q.x) + step(0.55, abs(q.y)), abs(abs(q.y) - 0.28 + abs(q.x) * 0.5) + step(0.45, abs(q.x)))); float st = smoothstep(0.09, 0.03, mk); c = vec3(0.235, 0.020, 0.016) * (0.75 + 0.5 * n) * (1.0 - 0.35 * st); gR = 0.34 + 0.1 * n; gH = -st * 0.0016 + n * 0.0014; }
  diffuseColor.rgb = c * body;
}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gM;').replace('#include <normal_fragment_maps>', BUMP('gH'))
        // 卷軸永遠背對夕陽：正面自己要有一點亮度，字才讀得到（像紙透光）；背光時透出暖色
        .replace('#include <emissivemap_fragment>', `
if (vS.x < 1.5) { float key = dot(normal, normalize(vec3(-0.62, 0.42, 0.66))), up = vS.x < 0.5 ? smoothstep(0.55, 0.95, abs(vS.w)) : 0.0; diffuseColor.rgb *= mix(0.42, 1.20, smoothstep(0.18, 0.97, key)) * (1.0 - 0.30 * up * uSt.x); }      // 摺痕、弧面的明暗：光從左上來；翹起來的邊壓暗底下
` + 'totalEmissiveRadiance += gE + (vS.x < 1.5 ? (diffuseColor.rgb * vec3(0.52, 0.42, 0.30) * (0.35 + 0.65 * uSt.x) + vec3(0.20, 0.080, 0.018) * smoothstep(0.55, 1.0, abs(vS.w)) * step(vS.x, 0.5)) * (1.0 - gM) : vec3(0.0));')
        .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.9));')
        .replace('#include <fog_fragment>', '');
    };
    return m;
  }
  const TW = 896, TH = 360, TFONT = "'Cinzel','Trajan Pro','Palatino Linotype','Book Antiqua','Times New Roman',serif";
  let tcv = null, tcg = null;
  /* 字畫進單通道貼圖：清楚一半、光暈一半。數字太長就壓窄，不縮小高度。後面一圈放射的光芒（尖的長短交錯），細的地方只會燙成焦線 */
  function writeText(s, o) {
    if (!tcv) { tcv = canvas(TW, TH); tcg = tcv.getContext('2d', { willReadFrequently: true }); }
    const g = tcg, mul = o.kind === 'mul', cx = TW / 2, cy = TH / 2; let txt = String(o.text), half = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, TW, TH); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const wide = (t, size) => { g.font = '900 ' + size + 'px ' + TFONT; return g.measureText(t).width; };
    const draw = (t, size, x, y, sx) => { g.setTransform(sx || 1, 0, 0, 1, x, y); g.font = '900 ' + size + 'px ' + TFONT; g.fillText(t, 0, 0); g.strokeStyle = '#fff'; g.lineWidth = size * .022; g.lineJoin = 'round'; g.strokeText(t, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); };
    const rays = w => {                                                    // 光芒從字的外圍開始，不碰到字
      const N = 40, a0 = w + 26, b0 = 122; g.fillStyle = 'rgba(255,255,255,0.62)';
      for (let i = 0; i < N; i++) {
        const a = (i + .5) / N * TAU, c = Math.cos(a), n = Math.sin(a), r0 = 1 / Math.sqrt(c * c / (a0 * a0) + n * n / (b0 * b0)), lim = Math.min(Math.abs(c) > .01 ? 322 / Math.abs(c) : 1e4, Math.abs(n) > .01 ? 134 / Math.abs(n) : 1e4), r1 = r0 + (lim - r0) * (i % 2 ? .52 : .96); if (lim - r0 < 14) continue;
        const w2 = i % 2 ? 2.6 : 4.4; g.beginPath(); g.moveTo(cx + c * r0 - n * w2, cy + n * r0 + c * w2); g.lineTo(cx + c * r1, cy + n * r1); g.lineTo(cx + c * r0 + n * w2, cy + n * r0 - c * w2); g.fill();
      }
      g.fillStyle = '#fff';
    };
    if (mul) { const num = txt.replace(/^[×xX]/, ''), a = 306, x = 112, w = wide(num, a), tot = x + 34 + w, k = Math.min(1, 560 / tot), x0 = (TW - tot * k) / 2; half = tot * k / 2; rays(half); g.lineCap = 'butt'; g.strokeStyle = '#fff'; g.lineWidth = 32 * k; [[-1, 1], [1, 1]].forEach(q => { g.beginPath(); g.moveTo(x0 + 56 * k - q[0] * 50 * k, cy + 18 - 50 * k); g.lineTo(x0 + 56 * k + q[0] * 50 * k, cy + 18 + 50 * k); g.stroke(); }); draw(num, a * k, x0 + (x + 34) * k, cy + 101 * k, 1); }
    else { const size = txt.length > 9 ? 176 : txt.length > 7 ? 192 : 222, w = wide(txt, size), sx = Math.min(1, 690 / w), x0 = (TW - w * sx) / 2; half = w * sx / 2; rays(half); draw(txt, size, x0, cy + size * .33, sx); }
    encode(tcv, blurOf(tcv, 12), s.tex.image.data); s.tex.needsUpdate = true;
  }
  const sA = new V3(), sB = new V3(), sC = new V3(), sD = new V3(), sQ = new T.Quaternion(), UPV = new V3(0, 1, 0);
  /* 排路線。o = { from 鞍旁的位置, eye 眼睛, fwd 往前的水平方向, side 從哪一側掃進來（1 右、-1 左） } */
  function launch(s, o) {
    const E = s.eye.copy(o.eye), F = s.fwd.copy(o.fwd), R = s.right.set(-F.z, 0, F.x), k = s.side = o.side, at = (r, y, d) => new V3(E.x + R.x * r + F.x * d, E.y + y, E.z + R.z * r + F.z * d), arc = x => at(x * ARC.x, ARC.y, ARC.far - (ARC.far - ARC.near) * x * x);
    sA.subVectors(o.from, E); const r = sA.dot(R), d = sA.dot(F), pts = [o.from.clone(), at(mix(r, -k * 1.5, .55), Math.max(1.5, sA.y + .7), Math.max(2.6, d * .74)), at(-k * .55, 1.55, Math.max(2.2, d * .5)), at(k * .95, 1.05, 2.15), at(k * 1.42, .24, 1.10)];
    let L = 0; for (let i = 0; i < 40; i++) L += arc(i / 20 - 1).distanceTo(arc((i + 1) / 20 - 1)); [1, .5, 0, -.5, -1].forEach(x => pts.push(arc(k * x)));
    s.path = new T.CatmullRomCurve3(pts, false, 'centripetal'); s.path.arcLengthDivisions = 160; s.len = s.path.getLength(); s.arc = L; s.fly = s.len - L; s.mid.copy(arc(0)); s.head.copy(o.from); s.seed = rnd() * 9;
  }
  /* u 秒數、F 飛多久；push 0..1 慢慢往眼前靠、fall 0..1 燒斷之後兩頭垂下去 */
  function pose(s, u, F, push, fall) {
    const k = clamp(u / F, 0, 1), run = (1 - Math.pow(1 - k, 1.75)) * s.len, op = smooth(.04, .86, k), lay = Math.max(.12, s.arc * op), w = Math.max(0, u - F * .90), snap = .32 * Math.exp(-w * 4.6) * smooth(0, .05, w), rec = 1 + .085 * Math.exp(-w * 5.2) * Math.sin(w * 19), near = .42 * push;
    s.st.x = op;
    for (let i = 0; i < NS; i++) {
      const fr = s.side > 0 ? i / (NS - 1) : 1 - i / (NS - 1), di = run - fr * lay, a = clamp(di / s.len, 0, 1), C = s.C[i], B = s.B[i], x = i / (NS - 1) * 2 - 1, q = clamp(di / s.fly, 0, 1);
      s.path.getPointAt(a, C); s.path.getTangentAt(a, sA); if (di < 0) C.addScaledVector(sA, di);
      // 紙高的方向：世界的上方去掉沿著走的那一份，還在飛的時候繞著路線扭，到弧上扭完
      B.copy(UPV).addScaledVector(s.right, .35 * (1 - q)).addScaledVector(sA, -sA.dot(B)); if (B.lengthSq() < 1e-3) B.copy(s.right); B.normalize().applyQuaternion(sQ.setFromAxisAngle(sA, s.side * 3.9 * (1 - smooth(.15, 1.0, q)) + .30 * (1 - q) * Math.sin(di * 2.2 - u * 11)));
      sB.copy(sA).multiplyScalar(s.side > 0 ? -1 : 1); sC.crossVectors(sB, B).normalize();                                     // 紙的正面
      B.multiplyScalar(PAPER_H * mix(.42, 1, smooth(.10, 1.0, q)));
      if (w > 0) { C.addScaledVector(sC, snap * Math.sin(fr * 8.5 - w * 26) * (1 - .55 * x * x)); sD.subVectors(C, s.mid); C.addScaledVector(s.right, sD.dot(s.right) * (rec - 1)); C.addScaledVector(s.fwd, -near); C.y += .016 * Math.sin(u * 1.6 + s.seed); }
      if (fall > 0) { const m = x * x * x * x; C.y -= 1.5 * fall * fall * m; C.addScaledVector(s.right, .30 * fall * x * m); }
      if (i === (s.side > 0 ? 0 : NS - 1)) s.head.copy(C);
    }
  }
  const scroll = duel.scroll = {
    take() {
      const s = scrolls.find(q => !q.used) || scrolls[0]; if (!s) return null; s.used = true; s.group.visible = true; s.st.set(0, 0, 0, 1); s.u.uSway.value = 0; return s;
    },
    update() {},
    clear() { scrolls.forEach(s => s.free()); }
  };
  function buildScrolls(root) {
    const g = scrollGeo();
    for (let i = 0; i < 2; i++) {
      const s = { used: false, group: new T.Group(), st: new T.Vector4(0, 0, 0, 1), tex: redTex(new Uint8Array(TW * TH), TW, TH, false), C: [], B: [], eye: new V3(), fwd: new V3(0, 0, -1), right: new V3(1, 0, 0), mid: new V3(), head: new V3(), side: 1 };
      for (let k = 0; k < NS; k++) { s.C.push(new V3((k / (NS - 1) - .5) * 1.4, 1.6, 0)); s.B.push(new V3(0, .5, 0)); }
      s.u = { uSt: { value: s.st }, uSway: { value: 0 }, uKind: { value: 0 }, tText: { value: s.tex }, uC: { value: s.C }, uB: { value: s.B } };
      const m = new T.Mesh(g, scrollMat(s.u)); m.name = 'DuelScroll'; SG.pcap.light(m.material); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.renderOrder = -10; s.mesh = m; s.group.add(m); s.group.visible = false;
      s.write = o => { s.u.uKind.value = o.kind === 'mul' ? 1 : 0; writeText(s, o); return s; };
      s.launch = o => { launch(s, o); return s; }; s.pose = (u, F, push, fall) => { pose(s, u, F, push || 0, fall || 0); return s; };
      s.at = (x, y, out) => { const t = clamp((x * .5 + .5) * (NS - 1), 0, NS - 1.001), i = t | 0, k = t - i; return out.lerpVectors(s.C[i], s.C[i + 1], k).addScaledVector(sD.lerpVectors(s.B[i], s.B[i + 1], k), y); };
      s.set = o => { if (o.ink !== undefined) s.st.y = clamp(o.ink, 0, 1); if (o.burn !== undefined) s.st.z = clamp(o.burn, 0, 1); if (o.sway !== undefined) s.u.uSway.value = o.sway; s.group.visible = s.used && s.st.z < 1; return s; };
      s.free = () => { s.used = false; s.group.visible = false; };
      root.add(s.group); scrolls.push(s);
    }
    return g.index.count / 3;
  }

  /* ==================== 財寶 ====================
   * 每個只有一張面向鏡頭的方片；著色器把視線換到物體自己的座標，對真正的形狀求交點，再把深度寫回去，所以會互相遮擋、輪廓是圓的。
   * 種類：0 金幣、1 寶石、2 戒指、3 金杯、4 珠鍊、5 金塊。落地、彈跳、滾動、打轉停下都在 CPU 算，停住之後就不再更新。 */
  const MAXL = 520, items = [], REST = [0, .95, .06, 1.52, 0, 0], HIGH = [.085, .50, .13, .40, .085, .30], BOUNCE = [.44, .40, .46, .30, .12, .20];
  let L = null;
  /* iP = 位置與大小、iQ = 姿態（變成火星之後改存拖尾的方向與長度）、iK = (種類, 個體差異, 變成火星多少, 是不是火星) */
  const LOOT_V = `attribute vec4 iP, iQ, iK; varying vec3 vWp; varying vec4 vP, vQ, vK4; varying vec2 vS;
void main(){
  vP = iP; vQ = iQ; vK4 = iK; vS = position.xy; vec3 to = cameraPosition - iP.xyz; float d = max(length(to), iP.w * 1.2); to /= d;
  float px = d * 0.0085 / projectionMatrix[1][1];                      // 火星的半徑：不管多近，畫面上都只有三、四個像素
  if (iK.w > 0.5) { vec3 tail = iQ.xyz; float L = length(tail), cap = px * 7.0; tail *= min(1.0, cap / max(L, 1e-4)); vec3 ax = L > 1e-4 ? normalize(tail) : vec3(0.0, 1.0, 0.0), sd = normalize(cross(ax, to) + vec3(1e-5)); vWp = iP.xyz + sd * position.x * px + ax * px * position.y - tail * (0.5 - 0.5 * position.y); }
  else { vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), to) + vec3(1e-5, 0.0, 0.0)), u = cross(to, r); float R = mix(iP.w, min(iP.w, px), iK.z); vP.w = R; vWp = iP.xyz + (r * position.x + u * position.y) * R * d / sqrt(max(d * d - R * R, 0.01)); }
  gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.0); }`;
  const LOOT_F = `varying vec3 vWp; varying vec4 vP, vQ, vK4; varying vec2 vS; uniform mat4 uVP;
${SKY}
vec3 rot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float seg(vec2 p, vec2 a, vec2 b, float r){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
/* 需要步進的形狀；回傳距離，m = 0 金屬、1 寶石、2 珍珠 */
float shape(vec3 p, float ty, out float m){
  m = 0.0;
  if (ty < 2.5) { float a = length(vec2(length(p.xz) - 0.66, p.y)) - 0.105 - 0.03 * smoothstep(0.2, 0.66, p.x); vec3 g = abs(p - vec3(0.80, 0.0, 0.0)); float b = max((g.x + g.y + g.z) * 0.62 - 0.155, max(g.y, g.z) - 0.17); if (b < a) { m = 1.0; return b; } return a; }
  if (ty < 3.5) {
    vec2 q = vec2(length(p.xz), p.y); float d = seg(q, vec2(0.0, -0.80), vec2(0.40, -0.83), 0.035); d = min(d, seg(q, vec2(0.0, -0.8), vec2(0.0, -0.1), 0.062)); d = min(d, length(vec2(q.x, (q.y + 0.42) * 1.3)) - 0.135);
    float bowl = abs(length(vec2(q.x, max(0.32 - q.y, 0.0) + 0.0)) - 0.44) - 0.028; bowl = max(bowl, abs(q.y - 0.36) - 0.50); d = min(d, bowl); float band = length(vec2(q.x - 0.47, q.y - 0.30)) - 0.040; d = min(d, band);
    float a = atan(p.z, p.x), k = 1.0471976; a = mod(a + k * 0.5, k) - k * 0.5; vec3 g = vec3(q.x * cos(a) - 0.49, q.y - 0.52, q.x * sin(a)); float b = length(g * vec3(1.0, 0.8, 1.0)) - 0.065; if (b < d) { m = 1.0; return b * 0.8; } return d * 0.85;
  }
  float a = atan(p.z, p.x), rr = 0.70 + 0.10 * sin(a * 2.0 + 0.6) + 0.05 * sin(a * 3.0), n = 28.0, k = 6.2831853 / n; float id = floor(a / k + 0.5); float ca = a - id * k, r = length(p.xz); vec3 g = vec3(r * cos(ca) - rr, p.y, r * sin(ca)); float sz = mod(id, 7.0) < 0.5 ? 0.082 : 0.066; m = mod(id, 7.0) < 0.5 ? 0.0 : 2.0; float d = length(g) - sz;
  vec3 h = abs(p - vec3(0.42, 0.0, 0.62)); float e = max(max(h.x + h.z * 0.6, h.z + h.x * 0.6) - 0.15, h.y - 0.075); if (e < d) { m = 1.0; return e * 0.7; } return d * 0.75;
}
/* 凸多面體：寶石（圓明亮式切割）、金塊 */
bool facets(vec3 o, vec3 d, float ty, inout vec2 t, out vec3 n0, out vec3 n1){
  n0 = vec3(0.0, 1.0, 0.0); n1 = n0; int N = ty < 2.0 ? 18 : 6;
  for (int i = 0; i < 18; i++) {
    if (i >= N) break; vec4 pl; float fi = float(i);
    if (ty < 2.0) { if (i < 8) { float a = (fi + 0.5) * 0.7853982; pl = vec4(cos(a) * 0.62, 0.785, sin(a) * 0.62, 0.70); } else if (i < 16) { float a = (fi - 8.0) * 0.7853982; pl = vec4(cos(a) * 0.69, -0.724, sin(a) * 0.69, 0.60); } else pl = i == 16 ? vec4(0.0, 1.0, 0.0, 0.42) : vec4(0.0, -1.0, 0.0, 0.82); }
    else { if (i == 0) pl = vec4(0.0, 1.0, 0.0, 0.26); else if (i == 1) pl = vec4(0.0, -1.0, 0.0, 0.26); else if (i < 4) { float s = i == 2 ? 1.0 : -1.0; pl = vec4(s * 0.94, 0.34, 0.0, 0.78); } else { float s = i == 4 ? 1.0 : -1.0; pl = vec4(0.0, 0.38, s * 0.925, 0.36); } }
    float den = dot(d, pl.xyz), k = (pl.w - dot(o, pl.xyz)) / (abs(den) < 1e-5 ? 1e-5 : den);
    if (den < 0.0) { if (k > t.x) { t.x = k; n0 = pl.xyz; } } else if (k < t.y) { t.y = k; n1 = -pl.xyz; }
  }
  return t.y > t.x && t.y > 0.0;
}
float face(vec2 p){ float r = length(p), a = atan(p.y, p.x); float h = smoothstep(0.80, 0.86, r) - smoothstep(0.97, 1.0, r); h += 0.7 * (smoothstep(0.70, 0.67, abs(r - 0.70) + 0.66)); float k = 1.2566371; float b = mod(a + 0.6283185, k) - 0.6283185; float s = r * cos(b) + abs(r * sin(b)) * 1.35; h += 0.85 * smoothstep(0.47, 0.41, s); h -= 0.5 * smoothstep(0.17, 0.13, r); return h; }
vec3 world(vec3 d, float lod){ vec2 h = normalize(d.xz + 1e-5); vec3 g = mix(vec3(0.060, 0.056, 0.052), duelHaze(h) * 0.55, smoothstep(-0.5, 0.0, d.y)); vec3 c = d.y > 0.0 ? min(duelSky(d, lod), vec3(1.7)) : g; c += vec3(2.6, 1.5, 0.62) * smoothstep(0.965, 0.995, dot(d, vec3(${[duel.sun.x, duel.sun.y, duel.sun.z].map(f).join(',')}))); c += vec3(0.62, 0.72, 0.92) * smoothstep(0.72, 0.99, dot(d, vec3(0.28, 0.42, 0.862))); return c; }
void main(){
  float ty = floor(vK4.x + 0.5), sd = vK4.y, glow = vK4.z; vec3 rd = normalize(vWp - cameraPosition), wo = cameraPosition;
  if (vK4.w > 0.5) { float y = vS.y * 0.5 + 0.5, w = mix(0.25, 1.0, y * y), r = length(vec2(vS.x / w, max(0.0, y - 0.86) * 7.0)), a = smoothstep(1.0, 0.0, r); a *= a * mix(0.05, 1.0, y * y * y); if (a < 0.03) discard; gl_FragColor = vec4((vec3(1.5, 0.62, 0.13) + vec3(1.5, 1.2, 0.7) * a * a) * a, 0.0); gl_FragDepth = gl_FragCoord.z; return; } vec4 iq = vec4(-vQ.xyz, vQ.w);
  vec3 o = rot(iq, wo - vP.xyz) / vP.w, d = rot(iq, rd); float b = dot(o, d), t0 = max(0.0, -b - 1.02); o += d * t0; vec3 n = vec3(0.0, 1.0, 0.0), n1 = n; float t = -1.0, m = 0.0, exitT = 0.0;
  if (ty < 0.5) {
    float hh = 0.085, A = dot(d.xz, d.xz), B = dot(o.xz, d.xz), C = dot(o.xz, o.xz) - 1.0, D = B * B - A * C; if (D < 0.0) discard;
    float sy = d.y > 0.0 ? -1.0 : 1.0, tc = (sy * hh - o.y) / (abs(d.y) < 1e-5 ? 1e-5 : d.y), ts = (-B - sqrt(D)) / max(A, 1e-6); vec3 p = o + d * tc;
    if (tc > 0.0 && dot(p.xz, p.xz) < 1.0) { t = tc; vec2 e = vec2(0.02, 0.0); float px = vP.w * 0.0 + length(fwidth(vWp)) / vP.w, h0 = face(p.xz); vec2 g = vec2(face(p.xz + e.xy) - h0, face(p.xz + e.yx) - h0) / 0.02; n = normalize(vec3(-g.x * 0.055, 1.0, -g.y * 0.055) * vec3(1.0 - smoothstep(0.03, 0.12, px), 1.0, 1.0 - smoothstep(0.03, 0.12, px))); n.y *= sy; }
    else { p = o + d * ts; if (abs(p.y) > hh) discard; t = ts; n = normalize(vec3(p.x, 0.0, p.z)); n = normalize(n + vec3(-p.z, 0.0, p.x) * 0.25 * sin(atan(p.z, p.x) * 60.0) * (1.0 - smoothstep(0.01, 0.04, length(fwidth(vWp)) / vP.w))); }
  } else if (ty < 1.5 || ty > 4.5) { vec2 tt = vec2(-1e3, 1e3); if (!facets(o, d, ty, tt, n, n1) || tt.x < 0.0) discard; t = tt.x; exitT = tt.y; m = ty < 1.5 ? 1.0 : 0.0; }
  else {
    float s = 0.0, h = 1.0; for (int i = 0; i < 40; i++) { h = shape(o + d * s, ty, m); if (h < 0.003 || s > 2.2) break; s += h; } if (h > 0.02) discard; t = s; vec3 p = o + d * s; float q; vec2 e = vec2(0.006, 0.0);
    n = normalize(vec3(shape(p + e.xyy, ty, q) - shape(p - e.xyy, ty, q), shape(p + e.yxy, ty, q) - shape(p - e.yxy, ty, q), shape(p + e.yyx, ty, q) - shape(p - e.yyx, ty, q)));
  }
  if (ty > 4.5 && abs(n.y) > 0.9) {                                        // 金塊：上下兩面有一圈凹框、中間一枚圓印、鑄出來的起伏
    vec3 p = o + d * t; float px = length(fwidth(vWp)) / vP.w, k = 1.0 - smoothstep(0.02, 0.09, px); vec2 h = n.y > 0.0 ? vec2(0.736, 0.282) : vec2(0.92, 0.385), e2 = h - abs(p.xz); float m1 = min(e2.x, e2.y), s = (m1 - 0.065) / 0.020, rr = length(p.xz), s2 = (rr - 0.155) / 0.018;
    vec2 g = (e2.x < e2.y ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.z))) * exp(-s * s) * 0.75 + p.xz / max(rr, 0.01) * exp(-s2 * s2) * 0.6; g = g * k + (textureLod(tNoise, p.xz * 0.7 + sd * 5.0, 1.0).rg - 0.5) * 0.55; n = normalize(vec3(g.x, n.y, g.y));
  }
  vec3 lp = o + d * t, wp = vP.xyz + rot(vQ, lp) * vP.w, N = rot(vQ, n); if (dot(N, rd) > 0.0) N = normalize(N - rd * dot(N, rd) * 1.02); vec3 R = reflect(rd, N); float nv = clamp(dot(-rd, N), 0.0, 1.0), fr = pow(1.0 - nv, 5.0);
  float ground = 0.45 + 0.55 * smoothstep(0.0, 0.10, wp.y); float occ = mix(ground, 1.0, 0.5 + 0.5 * N.y) * (0.55 + 0.45 * smoothstep(-0.6, 0.35, R.y)); vec3 c, amb = mix(vec3(0.055, 0.050, 0.046), vec3(0.17, 0.20, 0.27), N.y * 0.5 + 0.5) + vec3(0.16, 0.18, 0.21) * max(dot(N, vec3(0.28, 0.42, 0.862)), 0.0);
  float ruby = step(sd, 0.38), emer = step(0.68, sd); vec3 tint = mix(mix(vec3(0.085, 0.190, 0.640), vec3(0.660, 0.060, 0.075), ruby), vec3(0.070, 0.480, 0.230), emer);
  if (m < 0.5) {                                                          // 金屬：反射暖一點，再墊一層金色的底，背光時才不會像黑石頭；轉到正對鏡頭的一瞬間閃一下
    vec3 F0 = ty > 4.5 ? vec3(1.0, 0.68, 0.24) : mix(vec3(1.0, 0.66, 0.205), vec3(0.98, 0.56, 0.155), sd); float worn = textureLod(tNoise, lp.xz * 0.6 + sd * 7.0, 1.0).r; F0 *= 0.74 + 0.42 * worn;
    float wrap = 0.5 + 0.5 * dot(N, normalize(vec3(0.20, 0.62, 0.76))), gl = pow(max(dot(N, normalize(vec3(0.0, 0.45, 0.0) - rd)), 0.0), 70.0);
    c = world(R, 2.0) * mix(F0, vec3(1.0), fr * 0.6) * vec3(1.32, 1.08, 0.86) + F0 * vec3(0.335, 0.265, 0.200) * (0.30 + 0.95 * wrap * wrap) + vec3(1.5, 1.02, 0.42) * gl;
  }
  else if (m < 1.5) {
    c = world(R, 1.5) * (0.06 + 0.94 * fr); vec3 r2 = refract(d, n, 1.0 / 1.75); vec3 ow = lp - n * 0.01; float path = 0.6; vec3 e1 = -n;
    if (ty < 1.5) { vec2 t2 = vec2(-1e3, 1e3); vec3 na, nb; facets(ow, r2, ty, t2, na, nb); path = t2.y; e1 = nb; vec3 hp = ow + r2 * t2.y; vec3 r3 = refract(r2, nb, 1.75); if (dot(r3, r3) < 0.1) { r3 = reflect(r2, nb); vec2 t3 = vec2(-1e3, 1e3); vec3 nc, nd; facets(hp + nb * 0.01, r3, ty, t3, nc, nd); path += t3.y; vec3 r4 = refract(r3, nd, 1.75); r3 = dot(r4, r4) < 0.1 ? reflect(r3, nd) : r4; } r2 = r3; } else r2 = refract(r2, normalize(vec3(-n.x, n.y, -n.z) + 0.001), 1.2) + r2;
    vec3 iw = rot(vQ, normalize(r2)); iw.y = abs(iw.y) * 0.8 + 0.15; vec3 inn = world(normalize(iw), 1.0); float cutf = 0.35 + 1.5 * fract(sin(dot(floor(e1 * 9.0 + 0.5), vec3(12.99, 78.23, 37.7))) * 437.5); c += (inn * 1.7 + 0.16) * pow(tint, vec3(0.40 + 0.50 * path)) * (1.0 - fr) * cutf + tint * (0.05 + 0.10 * cutf); c += vec3(1.1) * pow(max(dot(N, normalize(vec3(0.0, 0.45, 0.0) - rd)), 0.0), 90.0);
  } else { c = mix(vec3(0.62, 0.58, 0.53), vec3(0.70, 0.60, 0.60), fr) * (amb * 1.25 + vec3(0.30, 0.17, 0.09) * max(dot(N, normalize(vec3(SUN2.x, 0.5, SUN2.y))), 0.0)) + world(R, 3.0) * (0.05 + 0.5 * fr); }
  c = min(c * occ, vec3(1.9)) + vec3(0.25, 0.3, 0.42) * uFlash * (0.3 + 0.7 * max(N.y, 0.0)) * (m < 0.5 ? vec3(1.0, 0.75, 0.4) : vec3(1.0));
  c = mix(c, vec3(1.9, 0.92, 0.24) * (0.35 + 0.65 * nv), glow); float dist = length(wp - cameraPosition); c = mix(c, duelHaze(normalize(rd.xz)), 1.0 - exp(-max(dist - 5.0, 0.0) * 0.0050));
  gl_FragColor = vec4(c, 1.0); vec4 cp = uVP * vec4(wp, 1.0); gl_FragDepth = clamp(cp.z / cp.w * 0.5 + 0.5, 0.0, 1.0);
}`;
  const GN = 150, GS = .11, heap = new Float32Array(GN * GN), cell = (x, z) => { const i = Math.floor(x / GS + GN / 2), j = Math.floor(z / GS + GN / 2); return i < 0 || j < 0 || i >= GN || j >= GN ? -1 : j * GN + i; };
  const heapAt = (x, z) => { const c = cell(x, z); return c < 0 ? 0 : heap[c]; };
  /* 停住的東西把腳下墊高一點，後面掉下來的才會堆在上面 */
  function settle(o, s) { const n = Math.max(0, Math.round(o.r / GS - .3)); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const c = cell(o.p.x + i * GS, o.p.z + j * GS); if (c >= 0) heap[c] = Math.max(0, heap[c] + s * o.r * HIGH[o.ty] * (o.ty === 0 ? .95 : .7)); } }
  const UP = new V3(0, 1, 0), vA = new V3(), vB = new V3(), vC = new V3(), qA = new T.Quaternion(), qB = new T.Quaternion(), rnd = Math.random;
  function wake(o, p, v, ty, r, delay, spin) {
    if (o.on && o.sleep) settle(o, -1);
    o.on = true; o.sleep = false; o.mode = 0; o.ty = ty; o.r = r; o.sd = rnd(); o.p.copy(p); o.v.copy(v); o.q.set(rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5).normalize(); o.w.set(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(spin || 26); o.delay = delay; o.n = 0; o.id = ++L.serial; o.jit = rnd();
  }
  function step(o, dt) {
    const c = o.ty, r = o.r, rim2 = o.p.x * o.p.x + o.p.z * o.p.z; let gy = heapAt(o.p.x, o.p.z);
    if (rim2 > 110 && Math.sqrt(rim2) > rimAt(Math.atan2(o.p.x, -o.p.z)) - .05) gy = -99;                           // 滾出崖邊就掉下去
    if (o.mode === 0) {
      o.v.y -= 9.8 * dt; o.p.addScaledVector(o.v, dt); const wl = o.w.length(); if (wl > .01) o.q.premultiply(qA.setFromAxisAngle(vA.copy(o.w).multiplyScalar(1 / wl), wl * dt)).normalize();
      vA.copy(UP).applyQuaternion(o.q); const lie = Math.abs(vA.y), hh = c === 0 ? r * (Math.sqrt(1 - lie * lie) * .96 + .085 * lie) : r * mix(.62, HIGH[c], lie);
      if (o.p.y < gy + hh && o.v.y < 0) {
        o.p.y = gy + hh; const hit = -o.v.y; o.n++; o.v.y = hit * BOUNCE[c] * (.8 + .4 * rnd()); const fr = c === 4 ? .35 : .74; o.v.x = o.v.x * fr + (rnd() - .5) * hit * .16; o.v.z = o.v.z * fr + (rnd() - .5) * hit * .16;
        // 從堆上往低處滑
        const sx = heapAt(o.p.x + GS, o.p.z) - heapAt(o.p.x - GS, o.p.z), sz = heapAt(o.p.x, o.p.z + GS) - heapAt(o.p.x, o.p.z - GS); o.v.x -= sx * 5; o.v.z -= sz * 5;
        o.w.set(o.v.z / r * .8, (rnd() - .5) * 9, -o.v.x / r * .8).multiplyScalar(.6 + .5 * rnd()); if (L.onHit && hit > 1.2) L.onHit(o, hit);
        if (o.v.y < .55) {
          const sp = Math.hypot(o.v.x, o.v.z); vA.copy(UP).applyQuaternion(o.q); if (vA.y < 0 && c !== 1) { vA.negate(); o.q.multiply(qA.setFromAxisAngle(vB.set(1, 0, 0), Math.PI)); }
          o.th = Math.acos(clamp(vA.y, -1, 1)); o.ph = Math.atan2(vA.z, vA.x); o.spin = rnd() * TAU; o.flat = 0;
          if (c === 0 && sp > .55 && o.jit < .42) { o.mode = 1; o.head = Math.atan2(o.v.z, o.v.x); o.sp = Math.min(sp * 1.25, 2.6); o.turn = (rnd() < .5 ? -1 : 1) * (.35 + rnd() * .7); } else { o.mode = 2; if (c === 0) o.th = Math.max(o.th, .22 + rnd() * .5); o.vx = o.v.x; o.vz = o.v.z; }
        }
      }
      if (o.p.y < -9 || o.p.z > duel.eye.z + 1.8) o.on = false; return;                      // 掉下懸崖、從玩家旁邊飛過去的：收掉
    }
    if (o.mode === 1) {                                                  // 金幣立著滾：越慢轉得越彎，最後倒下
      o.sp *= Math.exp(-dt * .62); o.head += o.turn * dt * (.5 + 1.1 / (o.sp + .25)); o.p.x += Math.cos(o.head) * o.sp * dt; o.p.z += Math.sin(o.head) * o.sp * dt; o.spin += o.sp / r * dt; const lean = clamp(o.turn * .16 / (o.sp + .3), -.5, .5);
      if (gy < -9) { o.mode = 0; o.v.set(Math.cos(o.head) * o.sp, 0, Math.sin(o.head) * o.sp); o.w.set(0, 0, 0); return; }
      o.th = Math.PI / 2 - Math.abs(lean); o.ph = o.head + (lean > 0 ? Math.PI / 2 : -Math.PI / 2); o.p.y = gy + r * Math.sin(o.th); if (o.sp < .34) { o.mode = 2; o.vx = Math.cos(o.head) * o.sp; o.vz = Math.sin(o.head) * o.sp; }
    } else {                                                             // 打轉著倒平：越平轉得越快、聲音越密
      const goal = c === 0 ? 0 : REST[c]; o.flat += dt; o.vx *= Math.exp(-dt * 5); o.vz *= Math.exp(-dt * 5); o.p.x += o.vx * dt; o.p.z += o.vz * dt;
      if (c === 0) { o.th *= Math.exp(-dt * 2.7); o.ph += dt * Math.min(46, 7.5 / Math.sqrt(o.th + .012)); o.th -= dt * .02; o.p.y = gy + r * (Math.sin(Math.max(o.th, 0)) + .085); }
      else { const k = 1 - Math.exp(-dt * 11); o.th += (goal - o.th) * k; o.th += Math.sin(o.flat * 24) * .10 * Math.exp(-o.flat * 7) * dt * 24; o.p.y += (gy + r * HIGH[c] - o.p.y) * k; }
      if ((c === 0 && o.th < .035) || (c > 0 && o.flat > .7)) {
        const g1 = heapAt(o.p.x + GS, o.p.z) - heapAt(o.p.x - GS, o.p.z), g2 = heapAt(o.p.x, o.p.z + GS) - heapAt(o.p.x, o.p.z - GS), tilt = Math.min(.42, Math.hypot(g1, g2) / (2 * GS) * .8); if (c === 0) { o.th = .015 + tilt; if (tilt > .03) o.ph = Math.atan2(-g2, -g1); o.p.y = gy + r * (.085 + Math.sin(tilt) * .5); }
        o.sleep = true; settle(o, 1);
      }
    }
    qA.setFromUnitVectors(UP, vA.set(Math.sin(o.th) * Math.cos(o.ph), Math.cos(o.th), Math.sin(o.th) * Math.sin(o.ph))); o.q.copy(qA).multiply(qB.setFromAxisAngle(UP, o.spin));
  }
  /* 飛向目標的路：先飄起來散開，再繞著彎加速過去 */
  function path(o, k, out) { const e = k * k * (3 - 2 * k), s = Math.sin(Math.min(1, k * 1.05) * Math.PI), a = o.jit * 40, w = .35 + .55 * o.sd; return out.set(mix(o.p.x, L.to.x, e) + Math.cos(a + k * 5) * s * w, mix(o.p.y, L.to.y, e) + s * (.5 + .7 * o.sd) + .13 * (1 - e), mix(o.p.z, L.to.z, e) + Math.sin(a + k * 5) * s * w); }
  const loot = duel.loot = {
    onHit: null, count: 0,
    burst(pos, n, o) {
      if (!L) return; const gems = o.gems === undefined ? .3 : o.gems, big = o.big === undefined ? .2 : o.big, size = o.size || 1, span = o.span === undefined ? .5 : o.span, free = items.filter(q => !q.on), old = items.filter(q => q.on).sort((a, b) => a.id - b.id); let rare = o.rare === undefined ? 5 : o.rare;
      for (let i = 0; i < n; i++) {
        const it = free.pop() || old.shift(); if (!it) break; let ty = 0, r = .084 + rnd() * .030;
        if (rnd() < big) { ty = [5, 5, 5, 3, 4, 2][(rnd() * 6) | 0]; if (ty !== 5 && rare-- <= 0) ty = 5; r = [0, 0, .100, .235, .260, .165][ty] * (.9 + rnd() * .25); } else if (rnd() < gems) { ty = 1; r = .062 + rnd() * rnd() * .070; }      // 金杯、珠鍊、戒指要逐步逼近才算得出形狀，貼近鏡頭很吃顯示卡：每次最多 rare 個
        const p = vC.set(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(.36).add(pos), t = o.aim(vB, i / n); vA.subVectors(vB, p).multiplyScalar(1 / t); vA.y += 4.9 * t;
        wake(it, p, vA, ty, r * size, rnd() * span, o.spin);
      }
      L.dirty = true;
    },
    vacuum(target, k) { if (!L) return; L.vac = clamp(k, 0, 1); L.to.copy(target); L.dirty = true; if (k >= 1) loot.clear(); },
    clear() { if (!L) return; items.forEach(o => { o.on = false; }); heap.fill(0); L.vac = 0; L.dirty = true; L.mesh.visible = L.blob.visible = false; loot.count = 0; },
    update(dt, t) {
      if (!L) return; let live = L.dirty; const sub = dt > .02 ? 2 : 1;
      for (const o of items) { if (!o.on || o.sleep) continue; live = true; if (o.delay > 0) { o.delay -= dt; continue; } for (let i = 0; i < sub && o.on && !o.sleep; i++) step(o, dt / sub); }
      if (!live && !L.vac) return; L.dirty = false; let n = 0; const A = L.a, B = L.b, C = L.c, put = (x, y, z, r, qx, qy, qz, qw, ty, sd, g, sp) => { const i = n++ * 4; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = r; B[i] = qx; B[i + 1] = qy; B[i + 2] = qz; B[i + 3] = qw; C[i] = ty; C[i + 1] = sd; C[i + 2] = g; C[i + 3] = sp; };
      // 先放實體、再放火星：火星是疊加的光，要畫在後面
      for (let pass = 0; pass < (L.vac ? 2 : 1); pass++) for (const o of items) {
        if (!o.on || o.delay > 0) continue; const k = L.vac ? clamp(L.vac * 1.55 - o.jit * .55, 0, 1) : 0, g = smooth(0, .16, k), spark = k > .16; if (spark !== (pass === 1)) continue;
        if (!spark) { put(o.p.x, o.p.y + k * .8, o.p.z, o.r, o.q.x, o.q.y, o.q.z, o.q.w, o.ty, o.sd, g, 0); continue; }
        if (k >= 1) continue; path(o, k, vA); path(o, k - .035, vB); vB.subVectors(vA, vB); put(vA.x, vA.y, vA.z, .02, vB.x, vB.y, vB.z, 0, o.ty, o.sd, 1, 1);
      }
      loot.count = n; L.geo.instanceCount = L.bgeo.instanceCount = n; L.mesh.visible = L.blob.visible = n > 0; ['iP', 'iQ', 'iK'].forEach(k => { L.geo.attributes[k].needsUpdate = true; });
    }
  };
  function buildLoot(root) {
    const inst = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.instanceCount = 0; g.boundingSphere = new T.Sphere(new V3(), 30); return g; };
    const a = new Float32Array(MAXL * 4), b = new Float32Array(MAXL * 4), c = new Float32Array(MAXL * 4), iP = new T.InstancedBufferAttribute(a, 4), iQ = new T.InstancedBufferAttribute(b, 4), iK = new T.InstancedBufferAttribute(c, 4);[iP, iQ, iK].forEach(q => q.setUsage(T.DynamicDrawUsage));
    const geo = inst(), bgeo = inst(); geo.setAttribute('iP', iP); geo.setAttribute('iQ', iQ); geo.setAttribute('iK', iK); bgeo.setAttribute('iP', iP); bgeo.setAttribute('iK', iK);
    const uVP = { value: new T.Matrix4() }, m = new T.ShaderMaterial({ name: 'DuelLoot', fog: false, uniforms: bind({ uVP: uVP }), vertexShader: LOOT_V, fragmentShader: LOOT_F, side: T.DoubleSide, transparent: true, depthWrite: true, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }); m.userData.onePass = true;
    const mesh = new T.Mesh(geo, m); mesh.name = 'DuelLoot'; mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.onBeforeRender = (r, s, cam) => { uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); };
    const bm = new T.ShaderMaterial({
      name: 'DuelLootShade', transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec4 iP, iK; varying vec2 q; varying float a; void main(){ q = position.xy; float h = max(iP.y, 0.0), r = iP.w * (iK.x > 3.5 && iK.x < 4.5 ? 1.15 : 1.35) + h * 0.35; a = 0.72 * exp(-h * 3.4) * (1.0 - iK.z) * step(-0.05, iP.y); gl_Position = projectionMatrix * viewMatrix * vec4(iP.x + position.x * r, 0.006, iP.z - position.y * r, 1.0); }',
      fragmentShader: 'varying vec2 q; varying float a; void main(){ float r = length(q); gl_FragColor = vec4(0.012, 0.010, 0.012, a * smoothstep(1.0, 0.25, r)); }'
    });
    const blob = new T.Mesh(bgeo, bm); blob.name = 'DuelLootShade'; blob.frustumCulled = false; blob.renderOrder = 55; mesh.visible = blob.visible = false; root.add(mesh, blob);
    for (let i = 0; i < MAXL; i++) items.push({ on: false, sleep: false, p: new V3(), v: new V3(), q: new T.Quaternion(), w: new V3() });
    L = { mesh: mesh, blob: blob, geo: geo, bgeo: bgeo, a: a, b: b, c: c, serial: 0, vac: 0, to: new V3(), dirty: false, get onHit() { return loot.onHit; } };
  }

  /* ==================== 羽毛 ====================
   * 軌跡是時間的函式，全部在著色器裡算：先被氣流甩出去，再左右搖著飄下來，落地後平躺、慢慢淡掉 */
  const MAXF = 54; let FE = null;
  function buildFeathers(root) {
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]); g.boundingSphere = new T.Sphere(new V3(), 30);
    const a = new Float32Array(MAXF * 4).fill(-99), b = new Float32Array(MAXF * 4), c = new Float32Array(MAXF * 4), at = n => { const q = new T.InstancedBufferAttribute(n, 4); q.setUsage(T.DynamicDrawUsage); return q; }; g.setAttribute('iA', at(a)); g.setAttribute('iB', at(b)); g.setAttribute('iC', at(c)); g.instanceCount = MAXF;
    const uDrift = { value: 0 }, m = new T.ShaderMaterial({
      name: 'DuelFeather', side: T.DoubleSide, fog: false, uniforms: bind({ uDrift: uDrift }),
      vertexShader: `attribute vec4 iA, iB, iC; varying vec2 q; varying vec3 vN, vW, vC; uniform float uTime, uDrift;
mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); } mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); } mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void main(){
  float t = uTime - iA.w, sd = iB.w; q = position.xy; vC = vec3(iC.z, sd, 1.0 - smoothstep(iC.y - 0.8, iC.y, t));
  vec3 p = iA.xyz + iB.xyz * (1.0 - exp(-2.6 * t)) / 2.6; float fall = 0.62 * (t - (1.0 - exp(-2.0 * t)) * 0.5), sw = t * 2.3 + sd * 40.0, am = 0.34 * smoothstep(0.1, 1.2, t); p.y -= fall; p.x += sin(sw) * am + (uDrift - iC.w) * 0.55; p.z += cos(sw * 0.83 + sd * 9.0) * am * 0.7; p.y += 0.07 * cos(sw * 2.0) * smoothstep(0.3, 1.0, t);
  float land = smoothstep(0.30, 0.02, p.y); p.y = max(p.y, 0.014 + 0.004 * sd); if (p.y < 0.05) { }
  float L = iC.x, W = L * 0.17; vec3 o = vec3(q.x * W, 0.0, q.y * L * 0.5); o.y = (0.10 * q.y * q.y - 0.05) * L * mix(1.0, 0.35, land) - abs(q.x) * W * 0.16; vec3 n = normalize(vec3(q.x * 0.28, 1.0, -0.4 * q.y));
  mat3 R = ry(sd * 50.0 + t * (1.0 - land) * (sd - 0.5) * 3.0) * rx(mix(0.5 * cos(sw) + 0.9 * exp(-t * 1.5) * sin(t * 13.0), 0.02, land)) * rz(mix(0.75 * sin(sw + 0.6) + 2.0 * exp(-t * 1.4) * sin(t * 11.0 + sd * 9.0), 0.03, land)); p += R * o; vN = R * n; vW = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (t < 0.0 || t > iC.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: `varying vec2 q; varying vec3 vN, vW, vC;
${SKY}
void main(){
  float y = q.y, s = y * 0.5 + 0.5, n = textureLod(tNoise, vec2(q.x * 0.6 + vC.y * 7.0, y * 1.7 + abs(q.x) * 1.2), 0.0).r, barb = textureLod(tNoise, vec2(vC.y * 3.0, (y - abs(q.x) * 0.55) * 5.0), 0.0).g;
  float w = 0.92 * pow(max(sin(3.14159 * pow(s, 0.72)), 0.0), 0.62) * (q.x > 0.0 ? 0.92 : 0.68); w *= 1.0 - 0.35 * smoothstep(0.60, 0.72, barb) * smoothstep(0.15, 0.7, s); w = max(w, 0.035 * step(s, 0.16)); if (abs(q.x) > w || vC.z * 1.2 < n + 0.1) discard;
  vec3 c = mix(vec3(0.075, 0.080, 0.090), vec3(0.32, 0.325, 0.33), smoothstep(0.25, 0.85, vC.x + 0.35 * (n - 0.5))); c *= 0.72 + 0.5 * barb; c = mix(c, c * 0.45, smoothstep(0.55, 0.95, s) * step(vC.x, 0.75)); c = mix(c, vec3(0.42, 0.40, 0.36), smoothstep(0.055, 0.02, abs(q.x)) * (1.0 - s * 0.6)); c = mix(c, vec3(0.46), smoothstep(0.32, 0.12, s) * 0.5);
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 L = vec3(${[duel.sun.x, duel.sun.y, duel.sun.z].map(f).join(',')}); float nl = dot(N, L);
  vec3 lit = vec3(1.0, 0.58, 0.28) * (max(nl, 0.0) * 1.5 + max(-nl, 0.0) * 0.75) + mix(vec3(0.16, 0.14, 0.13), vec3(0.34, 0.41, 0.55), N.y * 0.5 + 0.5) * 1.1 + vec3(0.30, 0.36, 0.46) * max(dot(N, vec3(0.28, 0.42, 0.862)), 0.0) + vec3(0.6, 0.7, 1.0) * uFlash;
  gl_FragColor = vec4(c * lit, 1.0);
}`
    });
    const mesh = new T.Mesh(g, m); mesh.name = 'DuelFeathers'; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; root.add(mesh); FE = { mesh: mesh, g: g, a: a, b: b, c: c, i: 0, drift: uDrift, until: -1 };
  }
  duel.feathers = {
    /* vel：數字＝往四面八方的速度，Vector3＝整體往那個方向 */
    burst(pos, n, vel) {
      if (!FE) return; const t = U.uTime.value, k = typeof vel === 'number' ? vel : 1.2, v = vel && vel.isVector3 ? vel : null;
      for (let i = 0; i < n; i++) { const j = FE.i++ % MAXF, life = 5.5 + rnd() * 2.5; FE.a.set([pos.x + (rnd() - .5) * .5, pos.y + (rnd() - .5) * .5, pos.z + (rnd() - .5) * .5, t + rnd() * .12], j * 4); FE.b.set([(rnd() - .5) * 2 * k + (v ? v.x : 0), (rnd() - .15) * 1.3 * k + (v ? v.y : 0), (rnd() - .5) * 2 * k + (v ? v.z : 0), rnd()], j * 4); FE.c.set([.16 + rnd() * rnd() * .24, life, rnd(), FE.drift.value], j * 4); FE.until = t + 9; }
      ['iA', 'iB', 'iC'].forEach(q => { FE.g.attributes[q].needsUpdate = true; }); FE.mesh.visible = true;
    },
    clear() { if (!FE) return; FE.a.fill(-99); FE.g.attributes.iA.needsUpdate = true; FE.mesh.visible = false; FE.until = -1; FE.i = 0; },
    update(dt, t) { if (!FE) return; FE.drift.value += dt * U.uWind.value; if (FE.mesh.visible && t > FE.until) FE.mesh.visible = false; }
  };

  /* ==================== 穿雲：進出這個場景的轉場 ====================
   * 牠帶起來的風暴雲把鏡頭捲進去，在雲裡飛一段，再從雲頂衝出來。全部是 3D 的：一片一片的雲立在鏡頭前面不同的距離，
   * 鏡頭往前飛就迎面掠過、轉頭與側傾都會跟著動；分成牠後面與牠前面兩次畫，所以牠真的在雲裡。
   *   veil.begin({ …起始值 })     veil.end()
   *   veil.grow  0..1 雲從 src（世界座標的一點）往外湧出來，1 = 整個畫面都是雲
   *   veil.top   雲頂在世界的哪個高度：低於雲頂的地方才有雲（null = 沒有上限）
   *   veil.split 牠離鏡頭多遠（前後兩次的分界）；veil.thick 0..1 牠前面的雲有多濃，1 = 連牠都看不見
   *   veil.speed 雲自己迎面吹過來的速度（公尺／秒，負的 = 往後退）；鏡頭自己的移動會另外算進去
   *   veil.tun   0..1 牠（src）前面的雲被撞開多少；veil.floor = 地面的高度，雲貼到地面會變淡
   *   veil.edge  一路往下穿過雲層（離場用）：雲從畫面下緣湧上來、也從下緣散開。up = 蓋到畫面的哪裡（-1 下緣、1 上緣），dn = 散到哪裡；遠的先湧上來、近的先散。
   *              veil.rise = 雲往上掠過的速度（公尺／秒）。用了它就不看 top
   *   veil.warm  0..1 夜裡的冷色 → 夕陽的暖色；veil.bolt(強度) 牠背後的雲裡閃一下電 */
  const veil = duel.veil = { on: false, grow: 1, src: new V3(), top: null, split: 9, thick: 0, speed: 0, warm: 0, k: 1, tun: 0, floor: null, edge: false, up: 9, dn: -9, rise: 0 };
  const VU = { uEdge: { value: new V3(9, -9, 0) }, uM: { value: new T.Matrix3() }, uInv: { value: new T.Vector2() }, uGo: { value: new V3() }, uSrc: { value: new V3() }, uTop: { value: 99 }, uThick: { value: 0 }, uWarm: { value: 0 }, uSunP: { value: new V3() }, uBolt: { value: new V3() }, uK: { value: 1 }, uTun: { value: 0 }, uFloor: { value: -99 } };
  const VEIL_F = `
varying vec2 vN; uniform sampler2D tCloud, tPuff; uniform mat3 uM; uniform vec2 uInv; uniform vec3 uGo, uSrc, uSunP, uBolt; uniform float uTop, uThick, uWarm, uK, uSplit, uTun, uFloor; uniform vec3 uEdge;
const float GAP = 3.4;
/* 平滑取樣（B-spline，四次查圖）：近的雲把貼圖放得很大，直接查會看到方塊狀的硬邊 */
float soft(sampler2D t, vec2 p, float lod){
  vec2 s = vec2(textureSize(t, int(lod))), q = p * s - 0.5, f = fract(q), g = 1.0 - f; q -= f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3, a = w0 + w1, b = w2 + w3, u = (q - 0.5 + w1 / a) / s, v = (q + 1.5 + w3 / b) / s;
  return (textureLod(t, u, lod).r * a.x + textureLod(t, vec2(v.x, u.y), lod).r * b.x) * a.y + (textureLod(t, vec2(u.x, v.y), lod).r * a.x + textureLod(t, v, lod).r * b.x) * b.y;
}
/* 雲的厚薄：大團疊中團疊小團，圓頂一顆一顆擠在一起 */
float puff(vec2 p, float lod, float a){
  float b = textureLod(tPuff, p * 0.030 + a * 0.10, lod).r, c = textureLod(tPuff, p.yx * 0.088 - a * 0.16, lod).r, e = textureLod(tPuff, p * 0.27 + c * 0.05, lod).r;
  return a * 0.52 + b * 0.48 + c * 0.30 + e * 0.07;
}
void main(){
  vec3 r = uM * vec3(vN * uInv, -1.0); r.xy /= max(-r.z, 0.22);
  vec3 cool = vec3(0.185, 0.230, 0.315), coolD = vec3(0.0100, 0.0140, 0.0255), hot = vec3(1.12, 0.57, 0.235), hotD = vec3(0.150, 0.078, 0.066);
  float sd = length((r.xy - uSunP.xy) * vec2(0.8, 1.0)), glow = uWarm * exp(-sd * 1.15) * uSunP.z, up = clamp(r.y * 0.55 + 0.5, 0.0, 1.0);
  vec3 lit = mix(cool * (0.55 + 0.75 * up), mix(vec3(0.330, 0.255, 0.315), hot, clamp(glow * 1.6, 0.0, 1.0)), uWarm), dark = mix(coolD, mix(vec3(0.030, 0.030, 0.054), hotD, glow), uWarm);
  float q = length((r.xy - uSrc.xy) * vec2(0.72, 1.0)), bd = length((r.xy - uBolt.xy) * vec2(1.0, 0.8));
  vec3 bolt = vec3(0.62, 0.78, 1.15) * uBolt.z * (0.05 + 1.9 * exp(-bd * 3.4));
  vec3 C = vec3(0.0); float T = 1.0;
  float n0 = floor(uGo.z / GAP), fr = uGo.z / GAP - n0;
#ifdef BACK
  const int N = 5; float z0 = uSplit;
#else
  const int N = 4; float z0 = 0.0;
#endif
  float i0 = max(ceil(z0 / GAP + fr - 0.02), 1.0);
  for (int i = 0; i < N; i++) {
    float id = i0 + float(i), z = (id - fr) * GAP; if (z < z0) continue;
#ifndef BACK
    if (z > uSplit) break;
#endif
    float key = id + n0, h1 = fract(sin(key * 12.9898) * 43758.5453), h2 = fract(sin(key * 78.233) * 12543.123);
    vec2 w = r.xy * z, p = w + uGo.xy; p.x *= h1 < 0.5 ? -1.0 : 1.0; p += vec2(h1, h2) * 173.0;
    // 高過雲頂就沒有雲；湧出來的時候離源頭越遠越晚到，遠的那幾片先滿
    float high = clamp((uTop - w.y) * 0.24, -1.6, 1.0), out1 = clamp((uSrc.z * 3.5 - 0.35 - q - 0.018 * (22.0 - z)) * 1.5, -1.6, 1.0), ef = clamp(z / 26.0, 0.0, 1.0) - 0.35; if (uEdge.z > 0.5) high = clamp(min(uEdge.x - vN.y + 0.45 * ef, vN.y - uEdge.y + 0.45 * ef) * 1.5, -1.6, 1.0); float have = min(high, out1);
    float lod = clamp(1.8 - z * 0.45, 0.0, 1.8), a = uEdge.z > 0.5 ? soft(tCloud, p * 0.0125, 1.0) : textureLod(tCloud, p * 0.0125, 1.0).r, n = puff(p, lod, a), d = smoothstep(0.62, 0.86, n + have * 0.40 - 0.10) * mix(smoothstep(uFloor, uFloor + 3.5, w.y), 1.0, uThick); if (d < 0.004) continue;
    float m = puff(p + vec2(0.25, 0.80), lod + 0.4, a), edge = clamp((n - m) * 4.4 + 0.34, 0.0, 1.0), crown = smoothstep(0.52, 1.02, n); if (uEdge.z > 0.5) { float ex = (n - m) * 5.5; edge = 0.42 + 0.86 * ex / (1.0 + abs(ex)); crown = smoothstep(0.42, 1.06, n); }      // 不要夾死：夾死的暗處會是一塊平的、邊緣筆直的色塊
    float al = d * (uEdge.z > 0.5 && z0 > 0.0 ? 1.0 - smoothstep(4.0, 4.95, (z - z0) / GAP) : 1.0) * smoothstep(0.3, 2.6, z) * mix(0.70, 0.94, clamp(have, 0.0, 1.0));
#ifndef BACK
    al *= 1.0 - uTun * exp(-q * q * 2.6);                                                                                  // 牠撞開的雲：正前方那一團比較薄，看得到牠
#endif
    vec3 c = mix(dark, lit, edge * (0.30 + 0.70 * crown)); c += lit * (1.0 - d) * d * (0.25 + 1.5 * glow);              // 薄的邊緣透光
    c += bolt * (0.35 + 0.65 * crown) * (0.5 + 0.8 * edge);
    c = mix(c, mix(dark, lit, 0.36) + bolt * 0.5, 1.0 - exp(-z * 0.017));                                                        // 遠的那幾片泡在霧裡
    if (uEdge.z > 0.5) c = mix(c, mix(dark, lit, 0.46), 0.12);                                                            // 整個人在雲裡：暗處不要黑成一個洞
    C += T * al * c; T *= 1.0 - al; if (T < 0.02) break;
  }
  float far = mix(smoothstep(uFloor, uFloor + 3.5, r.y * uSplit), 1.0, uThick) * clamp((uTop - r.y * 26.0) * 0.12 + 0.2, 0.0, 1.0) * clamp((uSrc.z * 3.5 - 0.9 - q) * 1.6, 0.0, 1.0);
  if (uEdge.z > 0.5) far = clamp(min(uEdge.x - vN.y + 0.30, vN.y - uEdge.y + 0.38) * 1.2 + 0.2, 0.0, 1.0);
  vec3 mist = mix(dark, lit, 0.40 + 0.5 * glow) + bolt * 0.6;
#ifdef BACK
  float bg = far;
#else
  float bg = uThick;
#endif
  C += T * bg * mist; T *= 1.0 - bg;
  gl_FragColor = vec4(C * uK, (1.0 - T) * uK);
}`;
  /* 雲很柔，用小圖算就好：先把前後兩層各算成一張 640 寬的小圖（veil.render，鏡頭定案之後、畫場景之前），畫面上只貼圖，
   * 每個像素查一次。直接整個畫面算的話，內顯每幀要多 2 ms */
  let VB, VF, vPrev = null, VQ = null;
  const VW = 640, VH = 360;
  function buildVeil(s) {
    const geo = new T.PlaneGeometry(2, 2), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const make = back => {
      const rt = new T.WebGLRenderTarget(VW, VH, { type: T.HalfFloatType, depthBuffer: false }), uSplit = { value: 9 }, q = new T.Scene();
      const calc = new T.Mesh(geo, new T.ShaderMaterial({
        name: back ? 'DuelVeilBackCalc' : 'DuelVeilFrontCalc', defines: back ? { BACK: 1 } : {}, depthWrite: false, depthTest: false, fog: false, blending: T.NoBlending, uniforms: Object.assign({ tCloud: U.tCloud, tPuff: U.tPuff, uSplit: uSplit }, VU),
        vertexShader: 'varying vec2 vN; void main(){ vN = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: VEIL_F
      })); calc.frustumCulled = false; q.add(calc);
      const o = new T.Mesh(geo, new T.ShaderMaterial({
        name: 'DuelVeil', transparent: true, depthWrite: false, depthTest: back, fog: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { tV: { value: rt.texture }, uSplit: uSplit },
        // 後面那一層放在牠背後的深度上：比牠遠的東西（場景）才會被蓋住
        vertexShader: 'varying vec2 vU; uniform float uSplit; void main(){ vU = position.xy * 0.5 + 0.5; vec4 c = projectionMatrix * vec4(0.0, 0.0, -uSplit, 1.0); gl_Position = vec4(position.xy, ' + (back ? 'c.z / c.w' : '0.0') + ', 1.0); }',
        fragmentShader: 'varying vec2 vU; uniform sampler2D tV; void main(){ gl_FragColor = textureLod(tV, vU, 0.0); }'
      }));
      o.name = back ? 'DuelVeilBack' : 'DuelVeilFront'; o.frustumCulled = false; o.castShadow = o.receiveShadow = false; o.renderOrder = back ? 48 : 990; o.visible = false; o.userData.fx = true; s.add(o); o.uS = uSplit; o.rt = rt; o.q = q; return o;
    };
    VB = make(true); VF = make(false); VQ = cam; veilDraw();                 // 先畫一次：著色器與貼圖在載入時就準備好
  }
  function veilDraw() {
    const t = R3.getRenderTarget(), a = R3.autoClear; R3.autoClear = false;
    [VB, VF].forEach(o => { R3.setRenderTarget(o.rt); R3.clear(true, false, false); R3.render(o.q, VQ); });
    R3.setRenderTarget(t); R3.autoClear = a;
  }
  veil.render = function (cam) { if (veil.on) { cam.updateMatrixWorld(); veilFrame(cam); veilDraw(); } };
  const vR = new V3(), vF = new V3(), vD = new V3(), vP = new V3(), vM4 = new T.Matrix4();
  /* 鏡頭定案之後才算：把鏡頭的轉動、側傾、移動都換成雲的移動。鏡頭切換（跳了一大段）不算移動，雲才不會跳 */
  function veilFrame(cam) {
    const e = cam.matrixWorld.elements, P = cam.projectionMatrix.elements;
    vF.set(-e[8], 0, -e[10]); if (vF.lengthSq() < 1e-4) vF.set(-e[4], 0, -e[6]); vF.normalize(); vR.set(-vF.z, 0, vF.x);           // 水平的前方、右方
    const row = (x, y, z) => [e[0] * x + e[1] * y + e[2] * z, e[4] * x + e[5] * y + e[6] * z, e[8] * x + e[9] * y + e[10] * z], a = row(vR.x, 0, vR.z), b = row(0, 1, 0), c = row(-vF.x, 0, -vF.z);
    VU.uM.value.set(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); VU.uInv.value.set(1 / P[0], 1 / P[5]);
    vP.set(e[12], e[13], e[14]); const yaw = Math.atan2(vF.x, -vF.z), g = VU.uGo.value;
    if (vPrev) {
      vD.subVectors(vP, vPrev.p); let dy = yaw - vPrev.yaw; dy -= TAU * Math.round(dy / TAU);
      if (vD.length() < 3 && Math.abs(dy) < .3) { g.x += vD.dot(vR) + dy * 9; g.y += vD.y; g.z += vD.dot(vF); }
      vPrev.p.copy(vP); vPrev.yaw = yaw;
    } else vPrev = { p: vP.clone(), yaw: yaw };
    const at = (out, x, y, z) => { const l = x * vR.x + z * vR.z, f = Math.max(.15, x * vF.x + z * vF.z); out.x = l / f; out.y = y / f; return f; };
    at(VU.uSrc.value, veil.src.x - vP.x, veil.src.y - vP.y, veil.src.z - vP.z); VU.uSrc.value.z = veil.grow >= 1 ? 40 : veil.grow;
    const sx = Math.sin(SUN_AZ), sz = -Math.cos(SUN_AZ); at(VU.uSunP.value, sx, .05, sz); VU.uSunP.value.z = Math.max(0, sx * vF.x + sz * vF.z);
    VU.uEdge.value.set(veil.up, veil.dn, veil.edge ? 1 : 0); VU.uTop.value = veil.top === null || veil.edge ? 99 : veil.top - vP.y; VU.uThick.value = veil.thick; VU.uTun.value = veil.tun; VU.uFloor.value = veil.floor === null ? -99 : veil.floor - vP.y; VU.uWarm.value = veil.warm; VU.uK.value = veil.k; VB.uS.value = VF.uS.value = veil.split;
  }
  veil.begin = function (o) { Object.assign(veil, { grow: 1, top: null, split: 9, thick: 0, speed: 0, warm: 0, k: 1, tun: 0, floor: null, edge: false, up: 9, dn: -9, rise: 0 }, o); veil.on = true; vPrev = null; VU.uBolt.value.set(0, 0, 0); VB.visible = VF.visible = true; };
  veil.end = function () { veil.on = false; if (VB) VB.visible = VF.visible = false; veil.world(true); };
  veil.bolt = function (k, x, y) { VU.uBolt.value.set(x || 0, y || 0, k); };
  veil.update = function (dt) { if (!veil.on) return; VU.uGo.value.z += veil.speed * dt; VU.uGo.value.y -= veil.rise * dt; const b = VU.uBolt.value; b.z = b.z > .02 ? b.z * Math.exp(-dt * 11) : 0; };
  /* 整個人都在雲裡的時候，石臺、天空、草都看不到：先不要畫 */
  veil.world = function (on) { if (duel.root) duel.root.children.forEach(o => { if (/^Duel(Sky|Air|Grass|Floor|Rocks)/.test(o.name)) o.visible = on; }); };

  /* ==================== 建立 ==================== */
  duel.keep = o => o === duel.root;                                      // 沒有放在 duel.root 外面的東西
  /* 收乾淨：財寶、卷軸、羽毛、手、天候都回到剛載入的樣子。duel.light(false) 會自己呼叫；下一場的環境反射是照天候烘的，留著上一場的暴風會變暗 */
  duel.reset = function () {
    veil.world(true); duel.loot.clear(); duel.scroll.clear(); duel.feathers.clear(); hand.reset(); farT = 3; farF = 0;
    U.uTime.value = 0; U.uWind.value = .4; U.uStorm.value = .4; U.uFlash.value = 0; U.uFlashAz.value = .7; U.uRune.value = .3; U.uRuneCol.value.set(.36, .62, 1); U.uReach.value.set(0, 0);
  };
  duel.init = function (s, renderer) {
    if (duel.built) return; scene = s; R3 = renderer; const X = SG.assets.tex, root = duel.root = new T.Group(); root.name = 'Duel'; root.visible = false;
    U.tNight.value = X.det_veilmoor_Night; U.tCloud.value = X.det_veilmoor_Cloud; U.tNoise.value = X.noise; U.tRock.value = X.det_rock; U.tPuff.value = puffTex();
    const stats = duel.stats = {}, tris = m => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, add = (m, name, order, cast, recv) => { m.name = name; m.renderOrder = order; m.castShadow = !!cast; m.receiveShadow = !!recv; root.add(m); stats[name] = tris(m); return m; };
    if (SG.lit.on) buildLit(add);
    else { const rocks = buildRocks(); U.tRune.value = runeTex(); U.tAO.value = aoTex(rocks.spots); add(new T.Mesh(rocks.geo, rockMat()), 'DuelRocks', 0, true, true); add(new T.Mesh(floorGeo(), floorMat()), 'DuelFloor', 10, false, true); }
    add(new T.Mesh(grassGeo(), SG.pcap.light(grassMat(), { shine: 0 })), 'DuelGrass', 1, false, true);
    add(skyMesh(), 'DuelSky', 50); add(airMesh(), 'DuelAir', 60);
    H = buildHand(); H.mesh.visible = shown; root.add(H.mesh); hand.mesh = H.mesh; hand.bones = H.uB; stats.DuelHand = H.tris; H.uB.forEach(m => m.identity());
    stats.scroll = buildScrolls(root); buildLoot(root); buildFeathers(root); stats.loot = MAXL * 4; stats.feathers = MAXF * 4;
    root.children.forEach(o => { if (o.isMesh && o !== H.mesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    scene.add(root); buildVeil(scene); duel.built = true;
  };
})();
