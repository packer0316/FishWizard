/* 老酒館「紅心」：胖小丑開獎表演專用的場景與觀眾。
 *
 *   pub.init(scene, renderer)   載入時建好（藏著）；著色器跟其他東西一起由 SG.perf.programs 預先編譯
 *   pub.root                    整個場景的群組；visible 由表演切換
 *   pub.light(on)               打光：上方暖色主光、天光、靶那側的輪廓光、壁爐與吧檯的點光、霧、環境反射；off 還原成目前場景的打光
 *   pub.update(dt, t, st)       st = { hush（其他燈暗下來、只剩鏢靶的霓虹）, cheer, flash, warm }，都是 0..1
 *   pub.crowd                   mood(名稱)、look(世界座標|null)、show(on)、toast()；名稱見 MOOD
 *   pub.spots、pub.shots        位置（Vector3）與好看的鏡位 { p, q, fov }
 *   pub.reset()                 觀眾、燈光狀態回到剛載入的樣子；light(false) 會自己呼叫
 *
 * 場景：tools/pub 用 Blender 建模、四組燈（壁爐／吧檯／其他／鏢靶霓虹）各烘一次，存成兩種圖：
 *   主圖 rgb = 全部燈加起來的顏色（立方根）、a = 壁爐佔幾成；比例圖 rgb = 霓虹佔幾成（平方根）、a = 吧檯佔幾成。
 *   所以每一組燈都能自己變亮變暗（火光跳動、hush、歡呼），每個像素只查兩張圖。
 * 繪製次數：地板 1、天花板 1、靶牆的磚 1、其餘 1、火焰 1、光暈＋灰塵＋火星＋瓶身閃光 1、觀眾的接地暗影與酒杯 2，加上觀眾本身。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, V3 = T.Vector3, TAU = Math.PI * 2, v = (x, y, z) => new V3(x, y, z);
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const pub = SG.pub = { on: false, built: false, root: null };
  pub.spots = { eye: v(0, 2.72, .25), board: v(0, 2.77, -4), oche: v(0, 0, .1), barrel: v(1.25, 1.55, -.55), barrelStand: v(2.15, 0, -1.15), beside: v(1.95, 0, -3), door: v(1.5, 0, 7.2), bar: v(-4.4, 1.78, .6), fire: v(5.9, .7, 1), table: v(-2.7, 1.25, 3), lamp: v(0, 4.2, -3.2) };
  pub.shots = {
    wide: { p: [3.0, 3.5, 6.4], q: [-.7, 1.95, -2.6], fov: 46 }, crane0: { p: [1.5, 1.95, -.2], q: [.6, 2.3, -4], fov: 40 }, crane1: { p: [2.6, 4.1, 5.6], q: [-.8, 1.7, -2.4], fov: 48 },
    bar: { p: [-.6, 2.6, 2.6], q: [-5.6, 2.3, -.4], fov: 42 }, door: { p: [-1.4, 2.2, .4], q: [1.8, 1.9, 7.6], fov: 44 }, crowd: { p: [.2, 2.9, -3.1], q: [-.2, 1.7, 4], fov: 54 }, fire: { p: [1.2, 2.5, 3.6], q: [5.8, 1.7, .6], fov: 42 }
  };
  let scene, R3, kept = null, lit = false, hush = 0, cheer = 0, flash = 0, clock = 0;

  /* ==================== 場景 ==================== */
  const U = { uTime: { value: 0 }, uW: { value: new T.Vector4(1, 1, 1, 1) }, uFlash: { value: 0 }, uHaze: { value: new T.Vector4(.05, .03, .016, .030) }, uAt: { value: [new T.Vector4(), new T.Vector4()] }, uGlow: { value: [new V3(), new V3()] }, uLive: { value: 0 }, uNeon: { value: 0 } };
  /* uW = 壁爐、吧檯、其他、霓虹各開幾成；uAt / uGlow = 施法光與命中光（場景是烘好的，這兩盞要補算） */
  const LIT = `
uniform sampler2D tAll, tMix; uniform float uRange, uFlash, uLive; uniform vec4 uW, uHaze; uniform vec4 uAt[2]; uniform vec3 uGlow[2];
varying vec2 vUv; varying vec3 vAt; varying float vZ;
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
vec3 pubLit(){
  vec4 a = texture2D(tAll, vUv), m = texture2D(tMix, vUv);
  vec3 c = a.rgb * a.rgb * a.rgb * uRange, n = m.rgb * m.rgb;
  float f = max(a.a * 2.0 - 1.0, 0.0), b = max(m.a * 2.0 - 1.0, 0.0), r = max(1.0 - f - b - dot(n * c, LUM) / (dot(c, LUM) + 1e-5), 0.004);
  c *= (1.0 - n) * ((f * uW.x + b * uW.y + r * uW.z) / (f + b + r)) + n * uW.w;
  if (uLive > 0.0) {
    vec3 N = normalize(cross(dFdx(vAt), dFdy(vAt))), g = vec3(0.0);
    for (int i = 0; i < 2; i++) { vec3 d = uAt[i].xyz - vAt; float r2 = dot(d, d), k = r2 / (uAt[i].w * uAt[i].w), w = clamp(1.0 - k * k, 0.0, 1.0); g += uGlow[i] * abs(dot(N, d)) * inversesqrt(r2) * w * w / max(r2, 0.04); }
    c += (c * 1.3 + 0.010) * g * 0.3183;
  }
  return c * (1.0 + uFlash);
}
vec3 haze(vec3 c){ float k = vZ * uHaze.w; return mix(c, uHaze.rgb, 1.0 - exp(-k * k)); }
`;
  const VERT = `
#ifdef SWAY
attribute vec2 _sway; uniform float uTime;
#endif
varying vec2 vUv; varying vec3 vAt; varying float vZ;
#ifdef FLOOR
attribute vec2 _sway; varying float vWood;
varying vec3 vShadow; uniform mat4 uShadowMat;
#endif
void main(){
  vec3 p = position;
#ifdef SWAY
  // 吊燈：從掛點往下越遠擺得越多，每一盞的節奏不同
  if (_sway.x > 0.0) { float k = _sway.x * 2.0, s = _sway.y * 50.0; p.x += k * 0.011 * sin(uTime * 1.13 + s) + k * 0.004 * sin(uTime * 2.3 + s * 1.7); p.z += k * 0.010 * sin(uTime * 0.97 + s * 2.1); }
#endif
  vUv = uv; vec4 w = modelMatrix * vec4(p, 1.0); vAt = w.xyz;
#ifdef FLOOR
  vWood = _sway.x; vShadow = (uShadowMat * vec4(w.x, w.y + 0.03, w.z, 1.0)).xyz; vShadow.z -= 0.0006;
#endif
  vec4 e = viewMatrix * w; vZ = -e.z; gl_Position = projectionMatrix * e;
}`;
  /* 地板：角色的影子。燈又多又近，影子邊緣是糊的，離壁爐近的地方比較淡 */
  const SHADE = () => SG.lit.MOON + `
uniform float uShade, uTop; uniform sampler2D tWood; varying float vWood;
/* 木紋：會重複的圖乘上烘好的光，近看才清楚 */
vec3 wood(){ vec3 t = texture2D(tWood, vec2(vAt.z, -vAt.x) / 3.248).rgb; return mix(vec3(1.0), t * t * uTop, step(0.5, vWood)); }
float softShadow(){
  float t = 5.0 / uShadowSize, s = 0.0; vec3 q = vShadow; if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  s += hit(q.xy + vec2(-0.94, -0.40) * t, q.z); s += hit(q.xy + vec2(0.94, -0.77) * t, q.z); s += hit(q.xy + vec2(-0.09, -0.93) * t, q.z); s += hit(q.xy + vec2(0.34, 0.29) * t, q.z);
  s += hit(q.xy + vec2(-0.91, 0.45) * t, q.z); s += hit(q.xy + vec2(-0.38, -0.27) * t, q.z); s += hit(q.xy + vec2(0.44, -0.97) * t, q.z); s += hit(q.xy + vec2(0.53, 0.94) * t, q.z);
  return mix(1.0, s * 0.125 * 0.55 + moonlit() * 0.45, uShade);
}
`;
  /* 靶牆的磚：主圖只有平滑的光，磚縫、顏色、凹凸來自會重複的磚紋圖；鏢靶的霓虹用算的（離靶櫃越遠越弱，左青藍、右洋紅，跟鏢靶一致），磚面朝靶的那一側比較亮 */
  const BRICK = `
uniform sampler2D tBrick; uniform vec4 uTile; uniform vec3 uHueA, uHueB; uniform float uNeon;
vec3 brick(){
  vec4 a = texture2D(tAll, vUv), m = texture2D(tMix, vUv), d = texture2D(tBrick, vAt.xy / uTile.x);
  vec3 c = a.rgb * a.rgb * a.rgb * uRange, n = m.rgb * m.rgb; float f = max(a.a * 2.0 - 1.0, 0.0), b = max(m.a * 2.0 - 1.0, 0.0), r = max(1.0 - f - b - dot(n * c, LUM) / (dot(c, LUM) + 1e-5), 0.004);
  c *= (1.0 - n) * ((f * uW.x + b * uW.y + r * uW.z) / (f + b + r));                        // 霓虹以外的燈
  vec3 alb = d.r * d.r * uTile.y * mix(uHueA, uHueB, d.a), N = normalize(vec3((d.gb * 2.0 - 1.0) * uTile.z, 1.0));
  vec2 p = vAt.xy - vec2(0.0, 2.80), q = max(abs(p) - vec2(0.72, 0.80), 0.0), g = q * sign(p); float w = length(q), dr = sdBox(p + vec2(0.0, 0.10), vec2(1.32, 0.76));
  float shade = 1.0 - 0.46 * smoothstep(0.26, -0.10, dr);                                    // 靶櫃與門板的影子：糊的，往下偏
  c *= mix(1.0, clamp(dot(N, vec3(0.0, 0.58, 0.815)) * 1.227, 0.0, 2.2), 0.85) * shade;       // 上方來的暖光
  float glow = 0.90 * exp(-w * 3.1) + 0.13 * exp(-w * 0.85), side = smoothstep(-0.85, 0.85, p.x); vec3 L = normalize(vec3(-g / max(w, 0.05) * min(w * 4.0, 1.0), 0.62));
  vec3 ne = mix(vec3(0.030, 0.60, 1.0), vec3(1.0, 0.055, 0.50), side) * glow; float nl = clamp(dot(N, L) / L.z, 0.0, 2.6), sp = pow(clamp(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 26.0);
  c = c * alb + ne * uNeon * (mix(alb, vec3(0.8), 0.30) * nl + 0.08 * sp) * mix(1.0, shade, 0.75);      // 磚縫收一點，讀獎項時旁邊才不會太花
  return c * (1.0 + uFlash);
}
`, SD = 'float sdBox(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }';
  const RAW = [T.LinearEncoding, T.LinearFilter];
  const tex = t => { t.encoding = RAW[0]; t.minFilter = t.magFilter = RAW[1]; t.generateMipmaps = false; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
  let shade = { value: .6 }, meshes = [];
  function buildRoom(glb) {
    const x = glb.scene.userData, page = {}; const tile = t => { t.encoding = T.LinearEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }, B = x.brick;
    let grain = null; glb.scene.traverse(o => { if (o.name === 'PubFloor') grain = tile(o.material.normalMap); });
    glb.scene.updateMatrixWorld(true);
    glb.scene.children.slice().forEach(o => {
      const name = o.name, m = o.material, k = m.name, floor = name === 'PubFloor', brick = name === 'PubBrick', P = page[k] || (page[k] = { a: tex(m.map), b: tex(m.emissiveMap) });
      const mat = new T.ShaderMaterial({
        name, side: T.DoubleSide, fog: false, extensions: { derivatives: true }, defines: Object.assign({}, floor ? { FLOOR: 1 } : {}, name === 'PubSolid' ? { SWAY: 1 } : {}),
        uniforms: Object.assign({ tAll: { value: P.a }, tMix: { value: P.b }, uRange: { value: x.range }, uShade: shade }, U, floor ? Object.assign({ tWood: { value: grain }, uTop: { value: x.wood } }, SG.lit.moon) : brick ? { tBrick: { value: tile(m.normalMap) }, uTile: { value: new T.Vector4(B.size, B.top, 1.6, 0) }, uHueA: { value: v(...B.c0) }, uHueB: { value: v(...B.c1) } } : {}),
        vertexShader: VERT, fragmentShader: LIT + (floor ? SHADE() : brick ? SD + BRICK : '') + `void main(){ vec3 c = ${brick ? 'brick' : 'pubLit'}(); ${floor ? 'c *= softShadow() * wood();' : ''} gl_FragColor = vec4(haze(c), 1.0); }`
      });
      const mesh = new T.Mesh(o.geometry, mat); mesh.name = name; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; if (floor) { mesh.renderOrder = 10; mesh.onBeforeRender = SG.lit.moonFeed; } if (name === 'PubCeil') mesh.renderOrder = 9;
      pub.root.add(mesh); meshes.push(mesh); m.dispose();
    });
  }

  /* ---------- 壁爐的火：三層火舌，加色 ---------- */
  function fire() {
    const P = [], Q = [], I = []; [[6.06, .56, .92, .1], [5.93, .50, 1.02, .55], [5.80, .40, .70, .87]].forEach((q, i) => { [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(c => { P.push(q[0], .17 + c[1] * q[2], 1.0 + c[0] * q[1]); Q.push(c[0], c[1], q[3]); }); const b = i * 4; I.push(b, b + 1, b + 2, b, b + 2, b + 3); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('q', new T.Float32BufferAttribute(Q, 3)); g.setIndex(I);
    const m = new T.Mesh(g, new T.ShaderMaterial({
      name: 'PubFire', transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false, uniforms: U,
      vertexShader: 'attribute vec3 q; varying vec3 vQ; void main(){ vQ = q; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
varying vec3 vQ; uniform float uTime; uniform vec4 uW;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0)), f.x), f.y); }
float fb(vec2 p){ return ns(p) * 0.55 + ns(p * 2.07 + 3.1) * 0.29 + ns(p * 4.3 + 7.7) * 0.16; }
void main(){
  float s = vQ.z * 37.0, t = uTime + s, y = vQ.y, x = vQ.x;
  x += (fb(vec2(x * 1.3 + s, y * 1.7 - t * 1.25)) - 0.5) * 1.15 * y;                  // 越往上越會甩
  float lick = fb(vec2(x * 2.6 + s, y * 1.25 - t * 1.75)), wide = 1.0 - pow(abs(x) * (1.02 + y * 0.75), 2.2);
  float f = wide * (0.62 + 0.75 * lick) - y * (0.70 + 0.55 * fb(vec2(x * 1.7 - s, t * 0.55))) - 0.22;
  f = smoothstep(0.0, 0.62, f) * smoothstep(0.0, 0.07, y);
  vec3 c = mix(vec3(0.85, 0.075, 0.006), vec3(1.0, 0.36, 0.035), smoothstep(0.05, 0.5, f)); c = mix(c, vec3(1.0, 0.68, 0.24), smoothstep(0.5, 1.0, f));
  gl_FragColor = vec4(c * f * 1.15 * uW.x, 1.0);
}` }));
    m.name = 'PubFire'; m.frustumCulled = false; m.renderOrder = 20; pub.root.add(m);
  }

  /* ---------- 光暈、光束、灰塵、火星、瓶身閃光：全部是面向鏡頭的小方片，一次畫完 ---------- */
  const LAMPS = [[-4.95, 3.35, -1.7, 1, 1], [-4.95, 3.35, .5, 1, 2], [-4.95, 3.35, 2.7, 1, 3], [-2.7, 3.35, 3.0, 2, 4], [4.1, 3.35, 4.5, 2, 5], [-2.9, 3.4, 6.35, 2, 6], [4.75, 3.45, -1.95, 2, 7], [1.5, 3.75, 6.5, 2, 8]];
  const SCONCE = [[5.55, 3.2, -4.1], [-4.62, 3.22, -4.1], [6.2, 3.3, 2.86], [6.2, 3.3, -.85], [.2, 3.25, 7.8], [2.82, 3.25, 7.8]], CANDLE = [[-2.7, 1.73, 3.02], [4.18, 1.73, 4.42], [-3.15, 1.73, 6.45]];
  let rs = 5; const rnd = () => (rs = rs * 16807 % 2147483647) / 2147483647, rr = (a, b) => a + (b - a) * rnd();
  function motes() {
    const C = [], Q = [], P = [], K = [], I = []; let n = 0;
    const put = (c, w, h, type, grp, seed, k) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(q => { C.push(c[0], c[1], c[2]); Q.push(q[0], q[1], w, h); P.push(type, grp, seed); K.push(k[0], k[1], k[2]); }); I.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; };
    LAMPS.forEach(l => { const g = l[3] === 1; put([l[0], l[1] + (g ? .06 : .14), l[2]], g ? .62 : .80, g ? .62 : .80, 0, l[3], l[4], g ? [.34, .22, .10] : [.32, .125, .025]); put([l[0], l[1] - 1.0, l[2]], g ? .95 : 1.1, 1.05, 1, l[3], l[4], g ? [.050, .034, .016] : [.034, .017, .006]); });
    SCONCE.forEach((s, i) => put(s, .52, .52, 0, 2, 11 + i, [.24, .095, .02])); CANDLE.forEach((s, i) => put(s, .30, .30, 0, 4, 21 + i, [.42, .19, .05]));
    put([5.75, .62, 1.0], 1.25, 1.05, 0, 0, 31, [.26, .075, .012]);
    for (let i = 0; i < 130; i++) { const s = rr(.006, .017); put([rr(-4.2, 4.6), rr(.6, 4.4), rr(-3.6, 6.4)], s, s, 2, 2, rnd(), [.85, .55, .28]); }
    for (let i = 0; i < 26; i++) { const s = rr(.008, .018); put([rr(5.6, 6.0), .3, rr(.65, 1.35)], s, s, 3, 0, rnd(), [1.6, .55, .10]); }
    [1.68, 2.36, 2.98, 3.56].forEach((y, r) => { for (let i = 0; i < 13; i++) put([-6.05, y + rr(.18, .42), -2.8 + 6.6 * (i + rnd()) / 13], .10, .10, 4, 1, rnd(), [1, .82, .55]); });
    for (let i = 0; i < 8; i++) put([-3.55 + rr(-.7, .7), rr(4.05, 4.5), -3.98], .09, .09, 4, 2, rnd(), [1, .80, .45]);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(C, 3)); g.setAttribute('q', new T.Float32BufferAttribute(Q, 4)); g.setAttribute('kind', new T.Float32BufferAttribute(P, 3)); g.setAttribute('tint', new T.Float32BufferAttribute(K, 3)); g.setIndex(I);
    const m = new T.Mesh(g, new T.ShaderMaterial({
      name: 'PubGlow', transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide, uniforms: U,
      vertexShader: `
attribute vec4 q; attribute vec3 kind, tint; uniform float uTime; uniform vec4 uW; varying vec2 vQ; varying vec3 vC; varying float vK;
void main(){
  vec3 p = position; vec2 s = q.zw; float t = uTime, a = 1.0, g = kind.y;
  a = g < 0.5 ? uW.x : g < 1.5 ? uW.y : g < 2.5 ? uW.z : 0.35 + 0.65 * uW.z;
  if (kind.x < 1.5 && kind.z < 9.0) { float k = 5.26 - p.y, h = floor(kind.z + 0.5) / 8.0 * 50.0; p.x += k * 0.011 * sin(t * 1.13 + h); p.z += k * 0.010 * sin(t * 0.97 + h * 2.1); }
  if (g > 3.5) a *= 0.82 + 0.18 * sin(t * 9.0 + kind.z * 5.0) * sin(t * 5.3 + kind.z);
  if (kind.x > 1.5 && kind.x < 2.5) {                      // 灰塵：慢慢飄、忽明忽暗
    float h = kind.z * 91.0; p += vec3(sin(t * 0.13 + h) * 0.5 + sin(t * 0.31 + h * 2.0) * 0.16, sin(t * 0.10 + h * 1.7) * 0.4, cos(t * 0.12 + h * 1.3) * 0.5);
    a *= 0.10 + 0.55 * pow(0.5 + 0.5 * sin(t * 0.7 + h * 3.0), 3.0); a += uW.w * 0.05 * smoothstep(-1.0, -3.6, p.z);
  } else if (kind.x > 2.5 && kind.x < 3.5) {               // 火星：竄上煙囪
    float u = fract(t * (0.35 + 0.4 * kind.z) + kind.z * 7.0); p.y += u * 1.15; p.z += sin(u * 9.0 + kind.z * 40.0) * 0.10 * u; p.x += 0.15 * u; a *= smoothstep(0.0, 0.1, u) * (1.0 - u) * 1.4;
  } else if (kind.x > 3.5) { a *= pow(max(0.0, sin(t * (0.35 + 0.5 * kind.z) + kind.z * 50.0)), 26.0); }
  vec4 e = viewMatrix * vec4(p, 1.0);
  if (kind.x > 0.5 && kind.x < 1.5) { vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz; e.xyz += normalize(cross(up, normalize(-e.xyz))) * q.x * s.x + up * q.y * s.y; } else e.xy += q.xy * s;
  a *= smoothstep(0.6, kind.x > 1.5 ? 2.6 : 1.6, -e.z);                        // 貼到鏡頭前就淡掉
  vQ = q.xy; vC = tint * a; vK = kind.x; gl_Position = projectionMatrix * e;
}`,
      fragmentShader: `
varying vec2 vQ; varying vec3 vC; varying float vK;
void main(){
  float r = length(vQ), a;
  if (vK < 0.5) { a = max(0.0, 1.0 - r); a = a * a * (0.35 + 0.65 * a * a); }
  else if (vK < 1.5) { float y = 0.5 - vQ.y * 0.5, w = mix(0.26, 1.0, y), x = abs(vQ.x) / w; a = max(0.0, 1.0 - x * x); a = a * a * smoothstep(0.0, 0.10, y) * (1.0 - y) * (1.0 - y); }
  else if (vK < 3.5) a = smoothstep(1.0, 0.2, r);
  else { vec2 d = abs(vQ); a = max(0.0, 1.0 - r) * (0.012 / (d.x * d.y + 0.012)) ; a *= a; }
  gl_FragColor = vec4(vC * a, 1.0);
}` }));
    m.name = 'PubGlow'; m.frustumCulled = false; m.renderOrder = 21; pub.root.add(m);
  }

  /* ==================== 打光 ==================== */
  let envs = [], pm = null, envOn = -1, sign = null;
  function neonSign() {                                    // 給環境反射看的鏢靶：左青藍、右洋紅的燈環
    const g = new T.RingGeometry(.58, .80, 28, 1), m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { k: { value: 1 } }, vertexShader: 'varying float x; void main(){ x = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float x; uniform float k; void main(){ gl_FragColor = vec4(mix(vec3(0.04, 0.65, 1.0), vec3(1.0, 0.07, 0.55), smoothstep(-0.25, 0.25, x)) * k, 1.0); }' });
    const o = new T.Mesh(g, m); o.position.copy(pub.spots.board); o.position.z += .1; o.visible = false; pub.root.add(o); return o;      // 平常不顯示；放在 root 底下，載入時才會一起編譯
  }
  function bakeEnv(i) {
    if (envs[i]) return envs[i].texture;
    if (!pm) pm = new T.PMREMGenerator(R3);
    const s = new T.Scene(), g = new T.Group(), ring = new T.Mesh(sign.geometry, sign.material), keep = U.uW.value.clone(); ring.position.copy(sign.position); g.position.set(-.4, -2.3, .6); weights(i, 0, 0); ring.material.uniforms.k.value = i ? 5 : 2;
    meshes.concat(pub.root.getObjectByName('PubFire')).forEach(o => { const c = new T.Mesh(o.geometry, o.material); c.frustumCulled = false; g.add(c); }); g.add(ring); s.add(g); s.updateMatrixWorld(true);
    const sh = shade.value; shade.value = 0; envs[i] = pm.fromScene(s, .02, .05, 60); shade.value = sh; if (pm._pingPongRenderTarget) pm._pingPongRenderTarget.dispose();      // 暫存只釋放、不要設成 null（見 duel.js）
    U.uW.value.copy(keep); return envs[i].texture;
  }
  /* 四組燈現在各開幾成。h = hush、f = 火光跳動、c = 歡呼 */
  function weights(h, f, c) { const k = 1 - h; U.uW.value.set((mix(.60, 1.02, k)) * (1 + f), mix(.14, 1, k) * (1 + .10 * c), mix(.115, 1, k) * (1 + .16 * c), mix(8, 1.15, k)); U.uNeon.value = mix(.46, .070, k); }
  const flick = t => .075 * Math.sin(t * 7.3) * Math.sin(t * 2.9 + 1) + .055 * Math.sin(t * 13.1 + 2) + .04 * Math.sin(t * 3.7);
  function level(h) {
    const e = SG.env, k = 1 - h, f = flick(clock), s = scene;
    weights(h, f, cheer); U.uFlash.value = flash * 1.6;
    // 主光從上面偏前方照下來（暖）；hush 時留一點，臉才看得清楚、膚色不會整片變紫
    e.moon.color.setRGB(1, mix(.66, .71, k), mix(.44, .40, k)); e.moon.intensity = mix(.95, 2.7, k) * (1 + .12 * cheer + flash);
    e.hemi.color.setRGB(mix(.40, .62, k), mix(.33, .44, k), mix(.36, .27, k)); e.hemi.groundColor.setRGB(mix(.16, .24, k), mix(.08, .13, k), mix(.08, .06, k)); e.hemi.intensity = mix(.42, .95, k);
    // 補光從靶那一側的左邊來：平常是暖的，hush 時變成青藍的輪廓光
    e.fill.position.set(-9, 6, -15); e.fill.color.setRGB(mix(.10, 1, k), mix(.60, .62, k), mix(1, .42, k)); e.fill.intensity = mix(1.5, 1.2, k);
    const L = e.torchLights, set = (i, x, y, z, r, g, b, I, d) => { const o = L[i] && L[i].L; if (!o) return; o.position.set(x, y, z); o.color.setRGB(r, g, b); o.intensity = I; o.distance = d; };
    set(0, 1.35, 3.35, -3.3, 1, mix(.14, .50, k), mix(.52, .52, k), mix(5.0, 2.4, k), 5.5);                 // 靶的右緣：洋紅
    set(1, 5.0, 1.15, 1.0, 1, .38, .10, 13 * mix(.55, 1, k) * (1 + f * 1.6), 7.5); set(2, -4.7, 3.2, .6, 1, .66, .34, 9.5 * mix(.10, 1, k), 7.5);
    s.fog.color.setRGB(mix(.030, .055, k), mix(.016, .034, k), mix(.026, .018, k)); s.fog.density = .012; s.background.setRGB(.008, .006, .005); U.uHaze.value.set(s.fog.color.r, s.fog.color.g, s.fog.color.b, .030); shade.value = mix(.34, .62, k);
    const w = h > .5 ? 1 : 0; if (w !== envOn) { envOn = w; s.environment = bakeEnv(w); }
    [e.spellLight, e.hitLight].forEach((q, i) => { const o = q && (q.L || q); if (!o || !o.isLight) { U.uGlow.value[i].set(0, 0, 0); return; } const I = o.visible ? o.intensity : 0; U.uAt.value[i].set(o.position.x, o.position.y, o.position.z, o.distance || 100); U.uGlow.value[i].set(o.color.r * I, o.color.g * I, o.color.b * I); }); U.uLive.value = U.uGlow.value[0].lengthSq() + U.uGlow.value[1].lengthSq() > 1e-4 ? 1 : 0;
  }
  pub.light = function (on) {
    const e = SG.env; if (!pub.built || !!on === lit) return; lit = !!on;
    if (!on) {
      e.fill.position.copy(kept.fill); e.fill.color.copy(kept.tone); e.moon.target.position.copy(kept.aim); e.moon.target.updateMatrixWorld(); e.torchLights.forEach((o, i) => { o.L.color.copy(kept.torch[i].c); o.L.position.copy(kept.torch[i].p); o.L.distance = kept.torch[i].d; });
      scene.environment = kept.map; envs.forEach(r => r && r.dispose()); envs = []; envOn = -1;
      SG.worlds.refresh(); e.torchLights.forEach((o, i) => { o.L.intensity = kept.torch[i].i; }); e.moon.shadow.needsUpdate = true; pub.reset(); return;      // 火把先放回原來的亮度，離場那一幀才不會黑一下
    }
    kept = { fill: e.fill.position.clone(), tone: e.fill.color.clone(), aim: e.moon.target.position.clone(), map: scene.environment, torch: e.torchLights.map(o => ({ c: o.L.color.clone(), p: o.L.position.clone(), d: o.L.distance, i: o.L.intensity })) };
    e.moon.target.position.set(0, 0, 1); e.moon.target.updateMatrixWorld(); e.moon.position.set(7, 30, 15); bakeEnv(0); bakeEnv(1); level(0); e.moon.shadow.needsUpdate = true; SG.cmat.light();
  };

  /* ==================== 觀眾 ====================
   * 直接用場上那些怪物的模型另外生一隻，不經過 SG.game（不佔場上的名額、不計數）；圖都是共用的，不增加貼圖。
   * at = 站（坐）的位置、yaw = 面向、size = 大小（自己定，跟場上那一隻放大縮小無關）、foot = 腳底暗影的半徑、mug = 哪一隻手拿啤酒、sway/bob = 平常晃多少、jump = 歡呼跳多高、act = 歡呼時做一次特殊動作 */
  const CAST = [
    { key: 'brownie', at: [-5.50, 1.02, .95], yaw: 1.50, size: 1.47, sway: .05, bob: .010, jump: .22, act: 1, mug: 'L' },           // 酒保：站在吧檯後的木箱上
    { key: 'owl', at: [-6.02, 4.52, -1.30], yaw: 1.35, size: 1.2, sway: .02, bob: 0, jump: .12, perch: 1 },               // 酒櫃頂上
    { key: 'werewolf', at: [-3.72, 0, 3.42], yaw: 2.62, size: 0.975, foot: 0.6, sway: .045, bob: .010, jump: .34, act: 1, mug: 'R' },            // 吧檯尾端
    { key: 'snowling', at: [-1.95, .74, 3.75], yaw: 2.85, size: 1.25, sway: .09, bob: .02, jump: .46, mug: 'R' },
    { key: 'treant', at: [-1.05, 0, 6.35], yaw: 3.0, size: 0.66, foot: 0.44, sway: .03, bob: .006, jump: .10, act: 1 },
    { key: 'pumpkin', at: [3.2, .74, 5.2], yaw: 3.5, size: 0.9, sway: .10, bob: .02, jump: .5 },
    { key: 'wraith', at: [5.15, .05, 5.25], yaw: 3.6, size: 1.33, foot: 0.62, sway: .03, bob: .03, jump: .16 },                        // 角落戴兜帽的那一位
    { key: 'chest', at: [5.15, 0, 3.05], yaw: 3.75, size: 0.885, foot: 0.46, sway: .03, bob: .010, jump: .30, act: 1 }                  // 壁爐邊的寶箱怪
  ];
  /* 心情：lean = 往前（−）往後（＋）仰、low = 縮下去、rate = 動作快慢、jump = 一直跳、shake = 抖、turn = 左右張望 */
  const MOOD = {
    idle: { lean: 0, low: 0, rate: 1, jump: 0, shake: 0, turn: .35, sway: 1 }, hush: { lean: .13, low: .02, rate: .35, jump: 0, shake: 0, turn: 0, sway: .25 }, gasp: { lean: -.20, low: -.03, rate: .25, jump: 0, shake: .12, turn: 0, sway: .1 },
    cheer: { lean: -.05, low: 0, rate: 1.7, jump: 1, shake: 0, turn: .1, sway: 1.6 }, groan: { lean: .26, low: .13, rate: .45, jump: 0, shake: 0, turn: .5, sway: .5 }, laugh: { lean: -.12, low: .03, rate: 1.3, jump: .12, shake: 1, turn: .15, sway: 1.3 }
  };
  const crowd = pub.crowd = { list: [], name: 'idle', on: true }, now = Object.assign({}, MOOD.idle), aim = v(0, 2.77, -4); let looking = false, since = 9, toasting = 9, blobs = null;
  function actor(o, i) {
    const C = SG.CREATURES[o.key], def = SG.TYPE_BY_KEY[o.key]; if (!C || !def || !C.ready) return null;
    const inst = C.spawn(), seed = (i * .381966 + .17) % 1, m = { active: true, id: -1 - i, def, C, inst, hw: [], state: 0, x: o.at[0], y: o.at[1], z: o.at[2], yaw: o.yaw, size: o.size, x0: o.at[0], z0: o.at[2], x1: o.at[0], z1: o.at[2] - 1, u: .5, du: 0, meA: 0, meF: 0, mePh: 0,
      fly: null, alt: 0, altA: 0, altF: 1, offX: 0, offY: 0, offZ: 0, lift: 0, ph: seed * TAU, t: seed * 10, seed, hitT: 0, kick: 0, kickV: 0, moveK: 0, act: 0, actT: 0, actCD: 99, dieT: 0, dieDur: 1, dieK: 0, diss: 0, dieBet: 0, winMul: -1, held: false, cull: false, show: null, vx: 0, vz: 0, kx: 0, kz: 0, data: {} };
    SG.kit.tint(inst, 1, 1, 1, 0); SG.kit.stone(inst, 0); SG.kit.uniforms(inst, 0, 0, 0, 1, [1, .85, .6], [1, .7, .3]); if (C.init) C.init(m);
    inst.group.visible = true; crowd.root.add(inst.group); return { o, m, seed, arm: armOf(o, inst), lag: .05 + seed * .35, yaw: o.yaw, hop: 0, hopV: 0 };
  }
  function buildCrowd() {
    crowd.root = new T.Group(); crowd.root.name = 'PubCrowd'; pub.root.add(crowd.root);
    CAST.forEach((o, i) => { try { const a = actor(o, i); if (a) crowd.list.push(a); } catch (err) { console.warn('[pub] 觀眾 ' + o.key + '：' + err.message); } });
    buildMugs();
    // 接地的暗影：站在地上的才有
    const P = [], Q = [], I = []; crowd.list.forEach(a => { if (a.o.at[1] > .05) return; const n = P.length / 3, r = a.o.foot || .5; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(q => { P.push(a.o.at[0] + q[0] * r, .016, a.o.at[2] + q[1] * r); Q.push(q[0], q[1]); }); I.push(n, n + 2, n + 1, n, n + 3, n + 2); });
    if (!I.length) return; const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('q', new T.Float32BufferAttribute(Q, 2)); g.setIndex(I);
    blobs = new T.Mesh(g, new T.ShaderMaterial({ name: 'PubBlob', transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute vec2 q; varying vec2 vQ; void main(){ vQ = q; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vQ; void main(){ float a = max(0.0, 1.0 - dot(vQ, vQ)); gl_FragColor = vec4(0.004, 0.002, 0.001, a * a * 0.78); }' })); blobs.name = 'PubBlob'; blobs.frustumCulled = false; blobs.renderOrder = 11; crowd.root.add(blobs);
  }
  crowd.mood = function (n) { if (!MOOD[n]) n = 'idle'; if (n === crowd.name && since < .4) return; crowd.name = n; since = 0; crowd.list.forEach(a => { a.fired = a.hopped = false; }); };
  crowd.look = function (p) { looking = !!p; if (p) aim.copy(p); };
  crowd.show = function (on) { crowd.on = on !== false; if (crowd.root) crowd.root.visible = crowd.on; };
  crowd.toast = function () { toasting = 0; };
  /* 灰林鴞平常都在飛，沒有停著的動作：翅膀收到身側、身體立直（歡呼時張開拍幾下） */
  let spread = 0; const pq = new T.Quaternion(), pz = new T.Quaternion(), PZ = v(0, 0, 1), PY = v(0, 1, 0);
  function perch(B, open, t) {
    spread += (open - spread) * .2; const f = 1 - spread, b = Math.sin(t * 1.7) * .02, l = (o, a, x) => { o.rotation[a] = mix(o.rotation[a], x, f); };
    ['L', 'R'].forEach((q, i) => {
      const s = i ? 1 : -1; pz.setFromAxisAngle(PZ, s * (-1.4 + b)); pq.setFromAxisAngle(PY, s * 1.7); B['sh' + q].quaternion.slerp(pz.multiply(pq), f); B['sh' + q].scale.setScalar(mix(1, .8, f));      // 先往後收、再往下貼著身側
      l(B['el' + q], 'y', s * -2.3); l(B['wr' + q], 'y', s * 1.3); l(B['tp' + q], 'y', 0); ['el', 'wr', 'tp'].forEach(n => l(B[n + q], 'z', 0));
    });
    B.body.rotation.x = mix(B.body.rotation.x, -.62, f); B.body.rotation.z *= .3; B.head.rotation.x = .40; B.neck.rotation.x = .22; B.legs.rotation.x = .62; B.tail.rotation.x = mix(.25, -.35, f);
  }
  /* 手上的啤酒杯：動作播完之後，把拿杯子那隻手臂改成「上臂、前臂兩節」去構目標點；平常端在胸前、偶爾喝一口，乾杯與歡呼舉高 */
  const mugs = { mesh: null, n: 0 }, A = v(), B = v(), C2 = v(), E = v(), G = v(), D = v(), F = v(), S = v(), N2 = v(), q0 = new T.Quaternion(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), MX = new T.Matrix4(), ONE = v(1, 1, 1);
  function armOf(o, inst) {
    if (!o.mug) return null; const b = {}; inst.group.traverse(x => { if (x.isBone) b[x.name] = x; }); const s = '_' + o.mug, a = { up: b['UpperArm' + s], fore: b['Forearm' + s], hand: b['Hand' + s], head: b.Head, i: mugs.n };
    if (!a.up || !a.fore || !a.hand || !a.head) return null; mugs.n++; return a;
  }
  function buildMugs() {
    if (!mugs.n) return; const P = [], NN = [], K = [], I = [], ring = (pr, seg, col, flip) => { const b = P.length / 3; pr.forEach((q, j) => { const e = pr[Math.min(j + 1, pr.length - 1)], d = pr[Math.max(j - 1, 0)], nx = e[1] - d[1], ny = d[0] - e[0], l = Math.hypot(nx, ny) || 1; for (let i = 0; i <= seg; i++) { const a = i / seg * TAU; P.push(Math.cos(a) * q[0], q[1], Math.sin(a) * q[0]); NN.push(Math.cos(a) * nx / l, ny / l, Math.sin(a) * nx / l); K.push(...(q[2] || col)); } }); for (let j = 0; j < pr.length - 1; j++) for (let i = 0; i < seg; i++) { const n = b + j * (seg + 1) + i; I.push(n, n + seg + 1, n + 1, n + 1, n + seg + 1, n + seg + 2); } };
    ring([[.070, -.13, [.50, .19, .03]], [.076, -.10, [.85, .36, .05]], [.074, .06, [1, .50, .09]], [.074, .085, [1, .86, .62]]], 10); ring([[.080, .085], [.082, .118], [.055, .148], [0, .152]], 10, [1, .90, .74]);
    { const b = P.length / 3, H = [[.07, .06], [.135, .055], [.145, -.05], [.07, -.085]]; H.forEach(h => { [[-.012, 0], [0, .014], [.012, 0], [0, -.014]].forEach(e => { P.push(h[0] + e[1] * .7, h[1] + e[1], e[0]); NN.push(e[1] * 40, e[1] * 40, e[0] * 60); K.push(.80, .62, .40); }); }); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { const n = b + j * 4 + i, m = b + j * 4 + (i + 1) % 4; I.push(n, m, n + 4, m, m + 4, n + 4); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(NN, 3)); g.setAttribute('tint', new T.Float32BufferAttribute(K, 3)); g.setIndex(I);
    const m = mugs.mesh = new T.InstancedMesh(g, new T.ShaderMaterial({ name: 'PubMug', fog: false, side: T.DoubleSide, uniforms: U,
      vertexShader: 'attribute vec3 tint; varying vec3 vC, vN, vE; void main(){ vC = tint; vec4 e = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalMatrix * mat3(instanceMatrix) * normal; vE = e.xyz; gl_Position = projectionMatrix * e; }',
      fragmentShader: 'varying vec3 vC, vN, vE; uniform vec4 uW; void main(){ vec3 n = normalize(vN), e = normalize(-vE); n *= sign(dot(n, e)); vec3 u = normalize((viewMatrix * vec4(0.3, 1.0, 0.35, 0.0)).xyz); float d = 0.5 + 0.5 * dot(n, u), r = 1.0 - dot(n, e), s = pow(max(dot(n, normalize(u + e)), 0.0), 40.0); vec3 c = vC * vec3(1.0, 0.76, 0.50) * (0.10 + 0.80 * d * d + r * r * 0.22) + vec3(1.0, 0.74, 0.44) * s * 0.7; gl_FragColor = vec4(c * (0.22 + 0.78 * uW.z), 1.0); }' }), mugs.n);
    m.name = 'PubMug'; m.frustumCulled = false; crowd.root.add(m);
  }
  /* 把 bone 轉到「子骨頭在 to 那個方向」，k = 轉幾成 */
  function swing(bone, from, to, k) { q0.setFromUnitVectors(from, to); if (k < 1) q0.slerp(q1.identity(), 1 - k); bone.getWorldQuaternion(q1); q0.multiply(q1); bone.parent.getWorldQuaternion(q2).invert(); bone.quaternion.copy(q2.multiply(q0)); bone.updateMatrixWorld(true); }
  function hold(a, i, t, w) {
    const r = a.arm, m = a.m, side = a.o.mug === 'R' ? -1 : 1, sy = Math.sin(m.yaw), cy = Math.cos(m.yaw); A.setFromMatrixPosition(r.up.matrixWorld); B.setFromMatrixPosition(r.fore.matrixWorld); C2.setFromMatrixPosition(r.hand.matrixWorld); const l1 = A.distanceTo(B), l2 = B.distanceTo(C2), L = l1 + l2;
    const cyc = 7.5 + a.seed * 5, u = (t + a.seed * 31) % cyc, sip = crowd.name === 'idle' && toasting > 2 ? smooth(0, .55, u) * (1 - smooth(1.7, 2.3, u)) : 0, tst = smooth(a.lag * .5, a.lag * .5 + .3, toasting) * (1 - smooth(1.5, 2.1, toasting)), high = Math.max(tst, clamp(w.jump, 0, 1) * (.8 + .2 * Math.sin(t * 9 + i * 2)));
    r.sip = (r.sip || 0) + (sip - (r.sip || 0)) * .25; r.high = (r.high || 0) + (high - (r.high || 0)) * .25; const f = mix(.50, .42, r.high), h = mix(-.30 - w.low * .8, .66, r.high) + .02 * Math.sin(t * 1.7 + i * 3), z = mix(-.10, .12, r.high);     // 往前、往上、往外各幾成手臂長
    G.set(A.x + (sy * f + cy * side * z) * L, A.y + h * L, A.z + (cy * f - sy * side * z) * L);
    if (r.sip > .01) { D.setFromMatrixPosition(r.head.matrixWorld); D.x += sy * L * .34; D.z += cy * L * .34; D.y += L * .02; G.lerp(D, r.sip); }
    D.subVectors(G, A); let d = clamp(D.length(), Math.abs(l1 - l2) * 1.05, L * .985); D.normalize(); const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), e = Math.sqrt(Math.max(0, 1 - c * c)); N2.set(cy * side * .75, -1, -sy * side * .75); N2.addScaledVector(D, -N2.dot(D)).normalize();      // 手肘朝下、朝外
    E.copy(A).addScaledVector(D, c * l1).addScaledVector(N2, e * l1); const k = m.act ? .35 : 1; r.k = (r.k === undefined ? 1 : r.k) + (k - (r.k === undefined ? 1 : r.k)) * .15;
    S.subVectors(B, A).normalize(); F.subVectors(E, A).normalize(); swing(r.up, S, F, r.k); B.setFromMatrixPosition(r.fore.matrixWorld); C2.setFromMatrixPosition(r.hand.matrixWorld); G.copy(A).addScaledVector(D, d); S.subVectors(C2, B).normalize(); F.subVectors(G, B).normalize(); swing(r.fore, S, F, r.k);
    // 杯子握在手掌前面一點；喝的時候往嘴巴傾斜
    B.setFromMatrixPosition(r.fore.matrixWorld); C2.setFromMatrixPosition(r.hand.matrixWorld); F.subVectors(C2, B).normalize(); const s = .8 + .5 * m.size * .3; C2.addScaledVector(F, l2 * .28); C2.y += .03; AX.set(-r.sip * .85, m.yaw + side * 1.2, .05 * Math.sin(t * 2.1 + i) + (r.high * .12) * Math.sin(t * 8 + i), 'YXZ'); q0.setFromEuler(AX); MX.compose(C2, q0, S.copy(ONE).multiplyScalar(s)); mugs.mesh.setMatrixAt(r.i, MX); mugs.mesh.instanceMatrix.needsUpdate = true;
  }
  const AX = new T.Euler(0, 0, 0, 'YXZ');
  function moveCrowd(dt, t) {
    if (!crowd.on || !dt && since) return; since += dt; toasting += dt; const M = MOOD[crowd.name];
    crowd.list.forEach((a, i) => {
      const m = a.m, o = a.o, C = m.C, k = smooth(0, .22, since - a.lag) * 1, w = a.w || (a.w = Object.assign({}, MOOD.idle)), r = 1 - Math.exp(-dt * 7);
      if (k > 0) for (const n in w) w[n] += (M[n] - w[n]) * r;
      // 歡呼：各跳各的，落地會壓一下
      a.hopV -= 9.5 * dt; a.hop += a.hopV * dt; if (a.hop <= 0) { a.hop = 0; if (a.hopV < -1) a.sq = 1; a.hopV = 0; if (w.jump > .05 && k > 0) { const p = (since * (1.5 + a.seed) + a.seed * 3) % 1; if (p < .4 || !a.hopped) a.hopV = Math.sqrt(2 * 9.5 * o.jump * w.jump) * (.75 + .5 * ((i * 7 + (since * 3 | 0)) % 5) / 5); if (a.hopV > 0) a.hopped = true; } } a.sq = (a.sq || 0) * Math.exp(-dt * 9);
      if (o.act && C.actDur) { if (crowd.name === 'cheer' && !a.fired && since > a.lag + .1) { a.fired = true; if (!m.act) { m.act = 1; m.actT = 0; } } if (m.act) { m.actT += dt / C.actDur * (crowd.name === 'cheer' ? 1 : 2.4); if (m.actT >= 1) { m.act = 0; m.actT = 0; } } }
      const adt = dt * w.rate; m.t += adt; m.ph += adt * 1.1;
      // 看靶：身體轉一點，其他交給上身前傾；沒有指定就隨意張望
      const to = looking ? Math.atan2(aim.x - m.x, aim.z - m.z) : o.yaw + w.turn * (Math.sin(t * .23 + i * 2.1) * .6 + Math.sin(t * .61 + i * 4.7) * .3); let dy = ((to - a.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; if (looking) dy = clamp(to - o.yaw, -.9, .9) + o.yaw - a.yaw; a.yaw += dy * Math.min(1, dt * 3.2); m.yaw = a.yaw;
      const ph = t * (1.35 + a.seed * .5) + a.seed * 20, laugh = w.shake * Math.sin(t * (22 + a.seed * 6)) * .028, tst = toasting < 1.4 ? Math.sin(Math.min(1, toasting / 1.4) * Math.PI) : 0;
      m.y = o.at[1] + a.hop - w.low * m.size * .55; const g = m.inst.group, s = m.size * (1 + .012 * Math.sin(ph * 1.3)), q = 1 - .12 * a.sq - w.low * .5 + .05 * Math.max(0, a.hopV) * .3;
      g.position.set(m.x, m.y + Math.abs(Math.sin(ph)) * o.bob * w.sway, m.z); AX.set(w.lean * (.75 + a.seed * .5) + laugh - tst * .10, m.yaw, o.sway * w.sway * Math.sin(ph) + laugh * .6); g.rotation.copy(AX); g.scale.set(s * (2 - q), s * q, s * (2 - q));
      C.animate(m.inst, m, adt || dt * .001); if (o.perch) perch(m.inst.bones, a.hop > .02 ? 1 : 0, t); g.updateMatrixWorld(true); if (a.arm) hold(a, i, t, w); SG.kit.uniforms(m.inst, 0, 0, m.t, m.size);
    });
  }

  /* ==================== 對外 ==================== */
  pub.init = function (s, r) {
    if (pub.built) return; const glb = SG.assets && SG.assets.models && SG.assets.models.pub; if (!glb) { console.warn('[pub] 沒有載入酒館的模型（assets/worlds/DartPub_v1.glb）'); return; }
    scene = s; R3 = r; pub.root = new T.Group(); pub.root.name = 'Pub'; pub.root.visible = false;
    buildRoom(glb); fire(); motes(); sign = neonSign(); buildCrowd(); scene.add(pub.root); pub.built = true;
  };
  pub.update = function (dt, t, st) {
    if (!lit) return; st = st || {}; hush = clamp(st.hush || 0, 0, 1); cheer = clamp(st.cheer || 0, 0, 1); flash = clamp(st.flash || 0, 0, 1); clock += dt; U.uTime.value = clock; level(hush); moveCrowd(dt, clock);
  };
  pub.keep = o => o === pub.root;
  pub.reset = function () { hush = cheer = flash = 0; crowd.name = 'idle'; since = toasting = 9; looking = false; crowd.show(true); crowd.list.forEach(a => { a.hop = a.hopV = a.sq = 0; a.w = null; a.yaw = a.o.yaw; a.m.act = a.m.actT = 0; a.fired = a.hopped = false; }); };
})();
