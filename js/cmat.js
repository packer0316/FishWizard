/* 怪物材質：Three.js 的標準 PBR 材質（MeshStandardMaterial）加上自訂著色器片段。
 *   頂點屬性（sdf.js 產生）：color = 反照率（線性）、aM = (粗糙, 金屬, 自發光, 布料柔光)、aD = (細節 A 權重, 細節 B 權重, 細節強度, 環境遮蔽)
 *   細節貼圖：以「靜止姿勢的模型座標」做三平面投影，所以紋理黏在身上、跟著骨架動；
 *            R = 高度 → 螢幕空間凹凸（不需要切線，蒙皮後依然正確）、G = 明暗、B = 粗糙
 *   每隻怪物各有一份材質（uniforms 各自獨立），但著色器程式共用。
 *   uHit   = 受擊閃光（rgb, 強度）       uDiss = 溶解成魔法灰燼（邊緣光 rgb, 進度 0..1）
 *   uRim   = 輪廓光（rgb, 次方），夜景裡讓怪物從背景跳出來
 *   uTint  = 狀態調色（rgb, 強度），例如被幽魂的寒氣凍住、被龍焰燒焦
 *   uStone = 石化（0..1）：顏色褪成灰白的石頭、表面變粗糙、金屬感與自發光（眼睛、提燈）消失
 *   uCharK = 角色光的強度倍率（1 = 怪物；0 = 跟環境一起打光的道具，例如城牆石塊拼成的拉霸機）。
 *            角色光本身（主光＋補光，SG.CFG.charLight，每個場景可以另外給）是所有怪物共用的 uniform，只加在這個材質上，場景不受影響
 *   選項 footShadow：腳踩在地上的怪物用，貼近地面的影子補回陰影偏移量，影子才會接在腳底（見 depthMat）
 *   選項 wave：布料飄動（模型座標 y 在 y0 以下開始擺動）；tatter：下擺破爛的鏤空；
 *   charLight：角色光的倍率（預設 1；false = 不吃角色光，跟環境一起打光） */
(function () {
  'use strict';
  var SG = window.SG;

  var V_HEAD = `
attribute vec4 aM;
attribute vec4 aD;
varying vec4 vM;
varying vec4 vD;
varying vec3 vRest;
varying vec3 vRestN;
uniform float uTime;
uniform vec4 uWave;              // y0（開始擺動的高度）, y1（擺到最大的高度）, 幅度, 頻率
`;
  var V_BODY = `
vRest = position; vRestN = normal; vM = aM; vD = aD;
#ifdef WAVE
{
  float k = clamp((position.y - uWave.x) / (uWave.y - uWave.x), 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);   // 邊界可以反過來（y0 > y1），不能用 smoothstep
  float ph = uTime * uWave.w;
  transformed += vec3(sin(ph + position.y * 4.1 + position.x * 3.0) * 0.6 + sin(ph * 1.7 + position.z * 5.0) * 0.3,
                      sin(ph * 1.3 + position.x * 6.0) * 0.15,
                      cos(ph * 0.9 + position.y * 3.3 + position.x * 2.0) * 0.6) * (uWave.z * k);
}
#endif
`;

  var F_HEAD = `
varying vec4 vM;
varying vec4 vD;
varying vec3 vRest;
varying vec3 vRestN;
uniform sampler2D uDetA;
uniform sampler2D uDetB;
uniform sampler2D uNoiseT;
uniform vec4 uDetS;              // 細節 A 的尺度, B 的尺度, A 的凹凸高度（公尺）, B 的凹凸高度
uniform vec4 uHit;
uniform vec4 uDiss;
uniform vec4 uRim;
uniform vec4 uTint;
uniform float uStone;
uniform vec4 uTatter;            // 鏤空的高度範圍 y0..y1, 門檻, 尺度
uniform float uTime;
uniform float uScale;            // 這隻怪物的整體縮放（凹凸高度要跟著放大）
uniform float uCharK;
uniform vec4 uCharKey;           // 角色主光 rgb, 強度
uniform vec3 uCharDir;           // 主光方向（鏡頭座標，指向光源）
uniform float uCharSpec;         // 主光高光的比例
uniform vec4 uCharAmb;           // 角色補光 rgb, 強度
uniform vec4 uCharFill;          // 場景的正面補光 rgb, 強度（從鏡頭方向來）
vec3 triW(vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
vec3 triS(sampler2D t, vec3 p, vec3 w){
  return texture2D(t, p.yz).rgb * w.x + texture2D(t, p.zx).rgb * w.y + texture2D(t, p.xy).rgb * w.z;
}
float gH = 0.5, gTone = 1.0, gRough = 0.0, gAO = 1.0;
`;

  var F_DISCARD = `
#ifdef TATTER
{
  float k = clamp((vRest.y - uTatter.y) / (uTatter.x - uTatter.y), 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
  float n = texture2D(uNoiseT, vRest.xz * uTatter.w + vec2(vRest.y * 0.6, 0.0)).r * 0.7 + texture2D(uNoiseT, vRest.xy * uTatter.w * 2.3).g * 0.3;
  if (n < k * uTatter.z) discard;
}
#endif
if (uDiss.a > 0.0){
  float n = texture2D(uNoiseT, vRest.xy * 0.9 + vRest.z * 0.37).r * 0.65 + texture2D(uNoiseT, vRest.zy * 2.1).g * 0.35;
  if (n < uDiss.a * 1.15 - 0.08) discard;
}
`;

  var F_TINT = `
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uTint.rgb, uTint.a);
  if (uStone > 0.0) {
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.96, 0.93) * (lum * 0.75 + 0.07 * gTone), uStone);
  }
`;
  var F_COLOR = `
#include <color_fragment>
{
  vec3 w = triW(normalize(vRestN));
  vec3 dA = vD.x > 0.001 ? triS(uDetA, vRest * uDetS.x, w) : vec3(0.5, 0.502, 0.5);
  vec3 dB = vD.y > 0.001 ? triS(uDetB, vRest * uDetS.y, w) : vec3(0.5, 0.502, 0.5);
  float amt = vD.z;
  gH = (dA.r - 0.5) * vD.x * uDetS.z + (dB.r - 0.5) * vD.y * uDetS.w;
  float tone = 1.0 + ((dA.g / 0.502 - 1.0) * vD.x + (dB.g / 0.502 - 1.0) * vD.y) * amt;
  float cav = 1.0 + ((dA.r - 0.5) * vD.x + (dB.r - 0.5) * vD.y) * amt * 0.9;       // 溝縫較暗
  gTone = max(tone * cav, 0.05);
  gRough = ((dA.b - 0.5) * vD.x + (dB.b - 0.5) * vD.y) * amt * 0.5;
  gAO = vD.w;
  diffuseColor.rgb *= gTone;
  ${F_TINT}
}
`;

  var F_ROUGH = `float roughnessFactor = mix(clamp(vM.x + gRough, 0.04, 1.0), 0.88, uStone);`;
  var F_METAL = `float metalnessFactor = vM.y * (1.0 - uStone);`;

  // 螢幕空間凹凸：高度對螢幕座標的導數 → 擾動法線（與 three.js bumpMap 同一套公式）
  var F_BUMP_HEIGHT = `
{
  float H = gH * uScale;
  vec3 sp = -vViewPosition;
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 R1 = cross(sy, normal), R2 = cross(normal, sx);
  float det = dot(sx, R1);
  vec2 dH = vec2(dFdx(H), dFdy(H));
  vec3 gr = sign(det) * (dH.x * R1 + dH.y * R2);
  normal = normalize(abs(det) * normal - gr);
}
`;
  var F_AA = `
// 高光抗鋸齒：法線變化劇烈的地方把粗糙度調高，避免皮膚、鱗片上出現閃爍的亮點
{
  vec3 aaX = dFdx(normal), aaY = dFdy(normal);
  float aaV = min(0.35, 2.5 * (dot(aaX, aaX) + dot(aaY, aaY)));
  roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + aaV, 0.0, 1.0));
}
`;

  var F_BUMP = F_BUMP_HEIGHT + F_AA;
  var F_EMIS = `totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);`;

  // 正面補光：從鏡頭這一側（露台）照過來。每個角色材質都要有，自己寫著色器的（寶箱的木箱）也要接 SG.cmat.FILL
  var FILL = `if (uCharFill.a > 0.0) {
  IncidentLight cf; cf.direction = vec3(0.081, 0.044, 0.996); cf.color = uCharFill.rgb * uCharFill.a; cf.visible = true;
  RE_Direct( cf, geometry, material, reflectedLight );
}
`;
  // 角色光：走 three.js 同一套 PBR 光照（漫射＋高光），所以鱗片、皮革的光澤跟場景的燈一致；放在環境遮蔽之前，凹處一樣會暗
  var F_AO = `
if (uCharK > 0.0) {
  IncidentLight cl;
  cl.direction = uCharDir;
  cl.color = uCharKey.rgb * (uCharKey.a * uCharK);
  cl.visible = true;
  vec3 sp0 = reflectedLight.directSpecular;
  RE_Direct( cl, geometry, material, reflectedLight );
  reflectedLight.directSpecular = mix(sp0, reflectedLight.directSpecular, uCharSpec);
  RE_IndirectDiffuse( uCharAmb.rgb * (uCharAmb.a * uCharK), geometry, material, reflectedLight );
}
${FILL}reflectedLight.indirectDiffuse *= gAO;
reflectedLight.indirectSpecular *= gAO * gAO;
reflectedLight.directDiffuse *= mix(1.0, gAO, 0.45);
reflectedLight.directSpecular *= mix(1.0, gAO, 0.6);
`;

  /* 輪廓光的上限：破布、毛束、鱗片、樹皮的細邊只有一個像素寬，又剛好側對鏡頭，不封頂會被打到最亮，一動就閃（多重取樣也救不了）。
   * 寬的表面照樣有輪廓光 */
  const RIM_CAP = '0.30';

  var F_OUT = `
{
  vec3 Vv = normalize(vViewPosition);
  float NdV = clamp(dot(normal, Vv), 0.0, 1.0);
  float fr = min(pow(1.0 - NdV, uRim.w), ${RIM_CAP});
  outgoingLight += uRim.rgb * fr * gAO * (0.6 + vM.w * 1.5) + diffuseColor.rgb * vM.w * pow(1.0 - NdV, 2.0) * 0.12;
  outgoingLight += uHit.rgb * uHit.a * (0.35 + 0.65 * pow(1.0 - NdV, 1.5));
  if (uDiss.a > 0.0){
    float n = texture2D(uNoiseT, vRest.xy * 0.9 + vRest.z * 0.37).r * 0.65 + texture2D(uNoiseT, vRest.zy * 2.1).g * 0.35;
    float e = n - (uDiss.a * 1.15 - 0.08);
    outgoingLight += uDiss.rgb * (smoothstep(0.09, 0.0, e) * 6.0 + smoothstep(0.25, 0.0, e) * 0.8);
  }
}
#include <output_fragment>
`;

  var shared = null;
  function sharedUniforms() {
    if (!shared) {
      var c = SG.CFG.charLight;
      shared = {
        uNoiseT: { value: SG.assets.tex.noise },
        uCharKey: { value: new THREE.Vector4() },
        uCharDir: { value: new THREE.Vector3().fromArray(c.dir).normalize() },
        uCharSpec: { value: c.spec },
        uCharAmb: { value: new THREE.Vector4() },
        uCharFill: { value: new THREE.Vector4() }
      };
      charLight();
    }
    return shared;
  }
  /* 每個場景的角色光：o = { key, amb, fill }，格式都是 [r, g, b, 強度]，省略的用 SG.CFG.charLight（補光預設沒有）。
   * 場景的火光、補光不是真的燈，照不到怪物；這裡給的就是怪物在這個場景裡收到的光 */
  function charLight(o) {
    var s = sharedUniforms(), c = SG.CFG.charLight, on = SG.qs.get('char') !== '0' ? 1 : 0;
    [['uCharKey', 'key'], ['uCharAmb', 'amb'], ['uCharFill', 'fill']].forEach(function (k) {
      var v = o && o[k[1]] || c[k[1]] || [0, 0, 0, 0];
      s[k[0]].value.set(v[0], v[1], v[2], v[3] * on);
    });
    SG.cmat.place = o && o.place || '';                      // 現在是哪個場景：怪物的邊緣光用（js/matcap.js 的 MOOD）；頭像、大獎的專屬場地沒有
  }

  /* o = { detA, detB（細節貼圖名稱：bark/burlap/linen/leather/rock/skin/scales/feather/flat）,
   *       scaleA, scaleB（每公尺重複幾次）, bumpA, bumpB（凹凸高度，公尺）, rim: [r,g,b,次方],
   *       wave: [y0, y1, 幅度, 頻率], tatter: [y0, y1, 門檻, 尺度], side: THREE.DoubleSide, key（程式快取用） } */
  /* o.second = { detA, detB, scaleA, scaleB, bumpA, bumpB, rim, env }：第二組細節，頂點 aK = 1 的地方改用這一組。
   * 兩種表面（例如龍的鱗片與翼膜）用 SG.slotmat.pair 併成一塊幾何，一次畫完。
   * second.rest（Matrix4，選填）：身體的靜止座標 → 第二塊自己原本的座標。硬的配件（例如巨人的棍棒）併進身體時頂點換了座標，
   * 細節貼圖與溶解的雜訊仍然要照它原本的座標投影，紋理才不會跑位；陰影材質（depthMat）也會跟著用 */
  var REST2 = '\nif (aK > 0.5) { vRest = (uRest2 * vec4(position, 1.0)).xyz; vRestN = mat3(uRest2) * normal; }';
  function pairMat(sh, o, u) {
    var fs = sh.fragmentShader, n = 0, swap = function (a, b) { if (fs.indexOf(a) < 0) throw Error('cmat second：找不到 ' + a); fs = fs.split(a).join(b); n++; };
    swap('triS(uDetA, vRest * uDetS.x, w)', '(vK > 0.5 ? triS(uDetA2, vRest * uDetS2.x, w) : triS(uDetA, vRest * uDetS.x, w))');
    swap('triS(uDetB, vRest * uDetS.y, w)', '(vK > 0.5 ? triS(uDetB2, vRest * uDetS2.y, w) : triS(uDetB, vRest * uDetS.y, w))');
    swap('* uDetS.z +', '* (vK > 0.5 ? uDetS2.z : uDetS.z) +');
    swap('* uDetS.w;', '* (vK > 0.5 ? uDetS2.w : uDetS.w);');
    swap('uRim.w)', '(vK > 0.5 ? uRim2.w : uRim.w))');
    swap('uRim.rgb', '(vK > 0.5 ? uRim2.rgb : uRim.rgb)');
    swap('#include <common>', '#include <common>\nvarying float vK;\nuniform sampler2D uDetA2, uDetB2;\nuniform vec4 uDetS2, uRim2;\nuniform float uEnv2;');
    swap('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/envMapIntensity/g, '(vK > 0.5 ? uEnv2 : envMapIntensity)'));
    sh.fragmentShader = fs;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aK;\nvarying float vK;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aK;');
    if (u.uRest2) sh.vertexShader = sh.vertexShader.replace('attribute float aK;', 'attribute float aK;\nuniform mat4 uRest2;').replace('vRest = position; vRestN = normal;', '$&' + REST2);
  }

  function make(o) {
    o = o || {};
    var T = SG.assets.tex;
    var m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: o.side || THREE.FrontSide, envMapIntensity: o.env !== undefined ? o.env : 1 });
    var u = m.userData.u = {
      uDetA: { value: T['det_' + (o.detA || 'flat')] },
      uDetB: { value: T['det_' + (o.detB || 'flat')] },
      uDetS: { value: new THREE.Vector4(o.scaleA || 2, o.scaleB || 2, o.bumpA !== undefined ? o.bumpA : 0.01, o.bumpB !== undefined ? o.bumpB : 0.01) },
      uHit: { value: new THREE.Vector4(1.0, 0.85, 0.6, 0) },
      uDiss: { value: new THREE.Vector4(1.0, 0.7, 0.3, 0) },
      uRim: { value: new THREE.Vector4().fromArray(o.rim || [0.10, 0.14, 0.26, 3.0]) },
      uTint: { value: new THREE.Vector4(1, 1, 1, 0) },
      uStone: { value: 0 },
      uTatter: { value: new THREE.Vector4().fromArray(o.tatter || [0, 0, 0, 1]) },
      uWave: { value: new THREE.Vector4().fromArray(o.wave || [0, 0, 0, 0]) },
      uTime: { value: 0 },
      uScale: { value: 1 },
      uCharK: { value: o.charLight === false ? 0 : o.charLight !== undefined ? o.charLight : 1 }
    };
    if (o.second) {
      var s2 = o.second;
      u.uDetA2 = { value: T['det_' + (s2.detA || 'flat')] }; u.uDetB2 = { value: T['det_' + (s2.detB || 'flat')] };
      u.uDetS2 = { value: new THREE.Vector4(s2.scaleA || 2, s2.scaleB || 2, s2.bumpA !== undefined ? s2.bumpA : 0.01, s2.bumpB !== undefined ? s2.bumpB : 0.01) };
      u.uRim2 = { value: new THREE.Vector4().fromArray(s2.rim || [0.10, 0.14, 0.26, 3.0]) }; u.uEnv2 = { value: s2.env !== undefined ? s2.env : 1 };
      if (s2.rest) u.uRest2 = { value: s2.rest };
    }
    m.userData.footShadow = !!o.footShadow;
    if (o.wave) m.defines = Object.assign(m.defines || {}, { WAVE: '' });
    if (o.tatter) m.defines = Object.assign(m.defines || {}, { TATTER: '' });
    var key = 'cm|' + (o.wave ? 'w' : '') + (o.tatter ? 't' : '') + (o.side === THREE.DoubleSide ? 'd' : '') + (o.second ? '2' : '') + (u.uRest2 ? 'r' : '');
    m.customProgramCacheKey = function () { return key; };
    m.onBeforeCompile = function (sh) {
      var su = sharedUniforms();
      for (var k in u) sh.uniforms[k] = u[k];
      sh.uniforms.uNoiseT = su.uNoiseT;
      sh.uniforms.uCharKey = su.uCharKey; sh.uniforms.uCharDir = su.uCharDir; sh.uniforms.uCharSpec = su.uCharSpec; sh.uniforms.uCharAmb = su.uCharAmb; sh.uniforms.uCharFill = su.uCharFill;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + V_HEAD)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + V_BODY);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + F_HEAD)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + F_DISCARD)
        .replace('#include <color_fragment>', F_COLOR)
        .replace('#include <roughnessmap_fragment>', F_ROUGH)
        .replace('#include <metalnessmap_fragment>', F_METAL)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + F_BUMP)
        .replace('#include <emissivemap_fragment>', F_EMIS)
        .replace('#include <aomap_fragment>', F_AO)
        .replace('#include <output_fragment>', F_OUT);
      if (o.second) pairMat(sh, o, u);
    };
    return m;
  }

  /* 腳底的影子：影子的偏移量（env.js 的 bias、normalBias，防止表面自己投影到自己、冒出斑點）會把離地幾公分以內的影子整個吃掉，
   * 腳掌跟影子之間就斷開一截。這裡讓貼近地面的部分在陰影貼圖裡往光源靠回同樣的距離（再多 2 公分），離地越高補得越少，身上其他地方不受影響。
   * 只補背光面（FLIP_SIDED：陰影貼圖畫的是物體背光的那一面）；雙面材質畫的是受光面，補了會自己遮到自己 */
  function footPull() {
    var s = SG.env.moon.shadow, len = s.camera.far - s.camera.near;
    return -s.bias + (s.normalBias + 0.02) / len;
  }
  /* 陰影用的深度材質：要跟著溶解與鏤空一起消失，影子才不會留下一個實心的輪廓 */
  function depthMat(mat) {
    var u = mat.userData.u;
    var d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    if (mat.defines && mat.defines.WAVE !== undefined) d.defines = { WAVE: '' };
    if (mat.defines && mat.defines.TATTER !== undefined) d.defines = Object.assign(d.defines || {}, { TATTER: '' });
    var foot = !!mat.userData.footShadow, key = 'cmd|' + (mat.defines ? Object.keys(mat.defines).join('') : '') + (foot ? '|foot' : '') + (u.uRest2 ? '|rest' : '');
    d.customProgramCacheKey = function () { return key; };
    d.onBeforeCompile = function (sh) {
      sh.uniforms.uDiss = u.uDiss; sh.uniforms.uTatter = u.uTatter; sh.uniforms.uWave = u.uWave; sh.uniforms.uTime = u.uTime;
      sh.uniforms.uNoiseT = sharedUniforms().uNoiseT;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aM;\nattribute vec4 aD;\nvarying vec3 vRest;\nuniform float uTime;\nuniform vec4 uWave;\n')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + V_BODY.replace('vRestN = normal; vM = aM; vD = aD;', ''));
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nuniform sampler2D uNoiseT;\nuniform vec4 uDiss;\nuniform vec4 uTatter;\n')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + F_DISCARD);
      if (u.uRest2) {
        sh.uniforms.uRest2 = u.uRest2;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aK;\nuniform mat4 uRest2;').replace('vRest = position;', '$&' + REST2.replace(/ vRestN[^;]*;/, ''));
      }
      if (foot) {
        sh.uniforms.uFootPull = { value: footPull() };
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vGroundY;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvGroundY = (modelMatrix * vec4(transformed, 1.0)).y;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vGroundY;\nuniform float uFootPull;')
          .replace(/(float fragCoordZ = [^;]*;)/, '$1\n#ifdef FLIP_SIDED\nfragCoordZ -= uFootPull * (1.0 - smoothstep(0.12, 0.35, vGroundY));\n#endif');
      }
    };
    return d;
  }

  /* 點光源沒有影子，燈在角色另一側時光會穿過身體，把輪廓最邊緣（法線幾乎側對、甚至背對鏡頭）的像素照得極亮，看起來是一串白色雜點。
   * 材質加上 EDGE_CLEAN：只有「燈在身體後面」而且「在輪廓邊緣、或表面在一個像素內就轉彎（edgeSoft）」的像素淡掉點光源；
   * 其他地方受光不變。輪廓光在這種轉彎處也減半，不會畫成斷斷續續的虛線 */
  function edgeClean(chunk) {
    const info = 'getPointLightInfo( pointLight, geometry, directLight );';
    return `
#ifdef EDGE_CLEAN
  float edgeSoft = 1.0 - smoothstep(0.25, 0.70, length(fwidth(geometryNormal)));
#endif
` + chunk.replace(info, info + `
      #ifdef EDGE_CLEAN
        directLight.color *= mix(1.0, smoothstep(0.05, 0.25, dot(geometryNormal, geometry.viewDir)) * edgeSoft, smoothstep(0.0, 0.35, -dot(directLight.direction, geometry.viewDir)));
      #endif`);
  }
  /* 四倍多重取樣時，三角形只蓋到像素一角也會拿像素中心來算，法線等於算到三角形外面去了。EDGE_CLEAN 改在真正蓋到的範圍內取值 */
  function centroid(src) {
    return '#ifdef EDGE_CLEAN\n#define AT_EDGE centroid\n#else\n#define AT_EDGE\n#endif\n' + src
      .replace(/#include <(normal_pars_vertex|normal_pars_fragment)>/g, function (_, name) { return THREE.ShaderChunk[name].replace(/\bvarying\b/g, 'AT_EDGE varying'); })
      .replace(/\bvarying vec3 vViewPosition;/, 'AT_EDGE varying vec3 vViewPosition;');
  }

  /* GLB 保留原來的 UV、頂點色與各張 PBR 貼圖。只加遊戲的角色光和狀態，
   * 不用 SDF 的 aM/aD 取代粗糙度、金屬度或法線。 */
  function importedPBR(sh, u) {
    Object.assign(sh.uniforms, sharedUniforms(), u);
    sh.vertexShader = centroid(sh.vertexShader); sh.fragmentShader = centroid(sh.fragmentShader);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uHit, uTint, uRim, uCharKey, uCharAmb, uCharFill;
        uniform vec3 uCharDir;
        uniform float uStone, uCharK, uCharSpec;
        const float gTone = 1.0, gAO = 1.0;
      `)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + F_TINT)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.88, uStone);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - uStone;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + F_AA)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - uStone;')
      .replace('#include <lights_fragment_begin>', edgeClean(THREE.ShaderChunk.lights_fragment_begin))
      .replace('#include <aomap_fragment>', F_AO + '\n#include <aomap_fragment>')
      .replace('#include <output_fragment>', `
        float rimAngle = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float rimK = min(pow(rimAngle, uRim.w), ${RIM_CAP});
        #ifdef EDGE_CLEAN
          rimK *= mix(1.0, edgeSoft, 0.5);
        #endif
        outgoingLight += uRim.rgb * rimK;
        outgoingLight += uHit.rgb * uHit.a * (0.35 + 0.65 * pow(rimAngle, 1.5));
        #include <output_fragment>
      `);
  }

  SG.cmat = { FILL: FILL, make: make, depth: depthMat, importedPBR: importedPBR, charLight: function () { return sharedUniforms(); }, light: charLight };
})();
