/* 老酒館「紅心」：胖小丑開獎表演專用的場景。
 *
 *   pub.init(scene, renderer)   載入時建好（藏著）；著色器跟其他東西一起由 SG.perf.programs 預先編譯
 *   pub.root                    整個場景的群組；visible 由表演切換
 *   pub.light(on)               打光：上方暖色主光、天光、靶那側的輪廓光、壁爐與吧檯的點光、霧、環境反射；off 還原成目前場景的打光
 *   pub.update(dt, t, st)       st = { hush（其他燈暗下來、只剩鏢靶的霓虹）, cheer, flash }，都是 0..1
 *   pub.stand(body, footL, footR, size)   小丑現在站哪裡（肚子、兩隻腳的世界座標），給地板畫影子；不叫就沒有影子
 *   pub.spots、pub.shots        位置（Vector3）與好看的鏡位 { p, q, fov }
 *   pub.reset()                 燈光狀態回到剛載入的樣子；light(false) 會自己呼叫
 *
 * 場景：tools/pub 用 Blender 建模、四組燈（壁爐／吧檯／其他／鏢靶霓虹）各烘一次，存成兩種圖：
 *   主圖 rgb = 全部燈加起來的顏色（立方根）、a = 壁爐佔幾成；比例圖 rgb = 霓虹佔幾成（平方根）、a = 吧檯佔幾成。
 *   所以每一組燈都能自己變亮變暗（火光跳動、hush、歡呼），每個像素只查兩張圖。
 * 繪製次數：整間酒館 1（牆、傢俱、磚牆、天花板、地板合成一個網格，著色器依 kind 分開處理）、火焰＋光暈＋灰塵＋火星＋瓶身閃光 1，共 2 次。
 * 影子：酒館裡只有小丑會動，他的影子由地板的著色器直接算（shade），不用陰影圖，表演時整個關掉（dart_show.js 的 enter）。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, V3 = T.Vector3, TAU = Math.PI * 2, v = (x, y, z) => new V3(x, y, z);
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const pub = SG.pub = { on: false, built: false, root: null };
  pub.spots = { eye: v(0, 2.72, .25), board: v(0, 2.77, -4), oche: v(0, 0, .1), barrel: v(1.25, 1.55, -.55), barrelStand: v(2.15, 0, -1.15), beside: v(1.95, 0, -3), door: v(1.5, 0, 7.2), bar: v(-4.4, 1.78, .6), fire: v(5.9, .7, 1), table: v(-2.7, 1.25, 3), lamp: v(0, 4.2, -3.2) };
  pub.shots = {
    wide: { p: [3.0, 3.5, 6.4], q: [-.7, 1.95, -2.6], fov: 46 }, crane0: { p: [1.5, 1.95, -.2], q: [.6, 2.3, -4], fov: 40 }, crane1: { p: [2.6, 4.1, 5.6], q: [-.8, 1.7, -2.4], fov: 48 },
    bar: { p: [-.6, 2.6, 2.6], q: [-5.6, 2.3, -.4], fov: 42 }, door: { p: [-1.4, 2.2, .4], q: [1.8, 1.9, 7.6], fov: 44 }, fire: { p: [1.2, 2.5, 3.6], q: [5.8, 1.7, .6], fov: 42 }
  };
  let scene, R3, kept = null, lit = false, hush = 0, cheer = 0, flash = 0, clock = 0;

  /* ==================== 場景 ==================== */
  const U = { uTime: { value: 0 }, uW: { value: new T.Vector4(1, 1, 1, 1) }, uFlash: { value: 0 }, uHaze: { value: new T.Vector4(.05, .03, .016, .030) }, uAt: { value: [new T.Vector4(), new T.Vector4()] }, uGlow: { value: [new V3(), new V3()] }, uLive: { value: 0 }, uNeon: { value: 0 }, uWho: { value: new T.Vector4(0, 0, 0, 0) }, uFeet: { value: [new T.Vector4(), new T.Vector4()] }, uShade: { value: .6 } };
  /* uW = 壁爐、吧檯、其他、霓虹各開幾成；uAt / uGlow = 施法光與命中光（場景是烘好的，這兩盞要補算）；uWho = 小丑的 x、z、高度、大小（0 = 不在），uFeet = 兩隻腳的 x、高度、z */
  const FRAG = `
uniform sampler2D tAll0, tMix0, tAll1, tMix1, tBrick, tWood; uniform float uRange, uFlash, uLive, uShade, uTop, uNeon; uniform vec4 uW, uHaze, uTile, uWho; uniform vec4 uAt[2], uFeet[2]; uniform vec3 uGlow[2], uHueA, uHueB;
varying vec2 vUv; varying vec3 vAt; varying float vZ; varying vec2 vKind;
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
float sdBox(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
/* 烘好的四組燈照現在的比例加起來。neon = 霓虹那一組開幾成 */
vec3 lamps(vec4 a, vec4 m, float neon){
  vec3 c = a.rgb * a.rgb * a.rgb * uRange, n = m.rgb * m.rgb;
  float f = max(a.a * 2.0 - 1.0, 0.0), b = max(m.a * 2.0 - 1.0, 0.0), r = max(1.0 - f - b - dot(n * c, LUM) / (dot(c, LUM) + 1e-5), 0.004);
  return c * ((1.0 - n) * ((f * uW.x + b * uW.y + r * uW.z) / (f + b + r)) + n * neon);
}
/* 小丑的影子：主光從上面偏前方來，影子從腳底往後方拖一段；燈又多又近，邊緣是糊的，腳底貼地的地方最黑 */
float shade(){
  if (uWho.w <= 0.0) return 1.0;
  float s = uWho.w; vec2 q = vAt.xz - uWho.xy, ax = vec2(-0.30, -0.62) * s, d = q - ax * clamp(dot(q, ax) / dot(ax, ax), 0.0, 1.0); float k = 1.0 - smoothstep(0.18 * s, 0.74 * s, length(d));
  float o = 1.0 - k * k * (3.0 - 2.0 * k) * 0.92 * exp(-max(uWho.z, 0.0) * 0.8);
  for (int i = 0; i < 2; i++) { vec2 e = vAt.xz - uFeet[i].xz; float r = length(e) / (0.27 * s); o *= 1.0 - 0.55 * exp(-r * r * 1.3) * exp(-max(uFeet[i].y, 0.0) * 9.0 / s); }
  return mix(1.0, o, uShade);
}
/* 靶牆的磚：主圖只有平滑的光，磚縫、顏色、凹凸來自會重複的磚紋圖；鏢靶的霓虹用算的（離靶櫃越遠越弱，左青藍、右洋紅，跟鏢靶一致），磚面朝靶的那一側比較亮 */
vec3 brick(vec3 c, vec4 d){
  vec3 alb = d.r * d.r * uTile.y * mix(uHueA, uHueB, d.a), N = normalize(vec3((d.gb * 2.0 - 1.0) * uTile.z, 1.0));
  vec2 p = vAt.xy - vec2(0.0, 2.80), q = max(abs(p) - vec2(0.72, 0.80), 0.0), g = q * sign(p); float w = length(q), dr = sdBox(p + vec2(0.0, 0.10), vec2(1.32, 0.76));
  float dim = 1.0 - 0.46 * smoothstep(0.26, -0.10, dr);                                      // 靶櫃與門板的影子：糊的，往下偏
  c *= mix(1.0, clamp(dot(N, vec3(0.0, 0.58, 0.815)) * 1.227, 0.0, 2.2), 0.85) * dim;         // 上方來的暖光
  float glow = 0.90 * exp(-w * 3.1) + 0.13 * exp(-w * 0.85), side = smoothstep(-0.85, 0.85, p.x); vec3 L = normalize(vec3(-g / max(w, 0.05) * min(w * 4.0, 1.0), 0.62));
  vec3 ne = mix(vec3(0.030, 0.60, 1.0), vec3(1.0, 0.055, 0.50), side) * glow; float nl = clamp(dot(N, L) / L.z, 0.0, 2.6), sp = pow(clamp(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 26.0);
  return c * alb + ne * uNeon * (mix(alb, vec3(0.8), 0.30) * nl + 0.08 * sp) * mix(1.0, dim, 0.75);      // 磚縫收一點，讀獎項時旁邊才不會太花
}
void main(){
  vec3 dx = dFdx(vAt), dy = dFdy(vAt), c;                                                     // 分支裡不能自己算變化量，先算好
  if (vKind.x < 1.5) {                                                                        // 0 牆與傢俱、1 靶牆的磚
    vec4 a = texture2D(tAll0, vUv), m = texture2D(tMix0, vUv);
    if (vKind.x < 0.5) c = lamps(a, m, uW.w); else c = brick(lamps(a, m, 0.0), texture2DGradEXT(tBrick, vAt.xy / uTile.x, dx.xy / uTile.x, dy.xy / uTile.x));
  } else {                                                                                    // 2 天花板、3 地板
    c = lamps(texture2D(tAll1, vUv), texture2D(tMix1, vUv), uW.w);
    if (vKind.x > 2.5) { c *= shade(); if (vKind.y > 0.5) { vec3 t = texture2DGradEXT(tWood, vec2(vAt.z, -vAt.x) / 3.248, vec2(dx.z, -dx.x) / 3.248, vec2(dy.z, -dy.x) / 3.248).rgb; c *= t * t * uTop; } }      // 木紋：會重複的圖乘上烘好的光，近看才清楚
  }
  if (uLive > 0.0 && (vKind.x < 0.5 || vKind.x > 1.5)) {
    vec3 N = normalize(cross(dx, dy)), g = vec3(0.0);
    for (int i = 0; i < 2; i++) { vec3 d = uAt[i].xyz - vAt; float r2 = dot(d, d), k = r2 / (uAt[i].w * uAt[i].w), w = clamp(1.0 - k * k, 0.0, 1.0); g += uGlow[i] * abs(dot(N, d)) * inversesqrt(r2) * w * w / max(r2, 0.04); }
    c += (c * 1.3 + 0.010) * g * 0.3183;
  }
  c *= 1.0 + uFlash; float k = vZ * uHaze.w; gl_FragColor = vec4(mix(c, uHaze.rgb, 1.0 - exp(-k * k)), 1.0);
}`;
  const VERT = `
attribute vec2 _sway; attribute float kind; uniform float uTime; varying vec2 vUv, vKind; varying vec3 vAt; varying float vZ;
void main(){
  vec3 p = position; vKind = vec2(kind, _sway.x);
  // 吊燈：從掛點往下越遠擺得越多，每一盞的節奏不同（地板的 _sway.x 是「這裡是木地板」）
  if (kind < 0.5 && _sway.x > 0.0) { float k = _sway.x * 2.0, s = _sway.y * 50.0; p.x += k * 0.011 * sin(uTime * 1.13 + s) + k * 0.004 * sin(uTime * 2.3 + s * 1.7); p.z += k * 0.010 * sin(uTime * 0.97 + s * 2.1); }
  vUv = uv; vec4 w = modelMatrix * vec4(p, 1.0); vAt = w.xyz; vec4 e = viewMatrix * w; vZ = -e.z; gl_Position = projectionMatrix * e;
}`;
  const RAW = [T.LinearEncoding, T.LinearFilter];
  const tex = t => { t.encoding = RAW[0]; t.minFilter = t.magFilter = RAW[1]; t.generateMipmaps = false; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
  const tile = t => { t.encoding = T.LinearEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  let room = null;
  function buildRoom(glb) {
    const x = glb.scene.userData, B = x.brick, part = {}, KIND = ['PubSolid', 'PubBrick', 'PubCeil', 'PubFloor'];      // 順序 = 畫的順序：牆與傢俱先畫，地板、天花板大半被擋住的地方就不用算
    glb.scene.updateMatrixWorld(true); glb.scene.traverse(o => { if (o.isMesh) part[o.name] = o; });
    let nv = 0, ni = 0; KIND.forEach(k => { nv += part[k].geometry.attributes.position.count; ni += part[k].geometry.index.count; });
    const P = new Float32Array(nv * 3), UV = new Uint16Array(nv * 2), S = new Uint16Array(nv * 2), K = new Uint8Array(nv), I = new Uint16Array(ni); let v0 = 0, i0 = 0; if (nv > 65535) throw Error('酒館的頂點超過 65535，要改用 32 位元的編號');
    const put = (out, a, z) => { const D = a.data ? a.data.array : a.array, st = a.data ? a.data.stride : z, o = a.offset || 0; for (let i = 0; i < a.count; i++) for (let j = 0; j < z; j++) out[(v0 + i) * z + j] = D[i * st + o + j]; };      // GLB 裡的頂點欄位是交錯存放的
    KIND.forEach((k, q) => {
      const g = part[k].geometry, A = g.attributes, n = A.position.count, J = g.index.array; put(P, A.position, 3); put(UV, A.uv, 2); if (A._sway) put(S, A._sway, 2); K.fill(q, v0, v0 + n);
      for (let i = 0; i < J.length; i++) I[i0 + i] = J[i] + v0; v0 += n; i0 += J.length;
    });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('uv', new T.BufferAttribute(UV, 2, true)); g.setAttribute('_sway', new T.BufferAttribute(S, 2, true)); g.setAttribute('kind', new T.BufferAttribute(K, 1)); g.setIndex(new T.BufferAttribute(I, 1));
    const m = k => part[k].material, mat = new T.ShaderMaterial({
      name: 'PubRoom', side: T.DoubleSide, fog: false, extensions: { derivatives: true, shaderTextureLOD: true }, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: Object.assign({
        tAll0: { value: tex(m('PubSolid').map) }, tMix0: { value: tex(m('PubSolid').emissiveMap) }, tAll1: { value: tex(m('PubFloor').map) }, tMix1: { value: tex(m('PubFloor').emissiveMap) }, tBrick: { value: tile(m('PubBrick').normalMap) }, tWood: { value: tile(m('PubFloor').normalMap) },
        uRange: { value: x.range }, uTop: { value: x.wood }, uTile: { value: new T.Vector4(B.size, B.top, 1.6, 0) }, uHueA: { value: v(...B.c0) }, uHueB: { value: v(...B.c1) }
      }, U)
    });
    KIND.forEach(k => m(k).dispose()); room = new T.Mesh(g, mat); room.name = 'PubRoom'; room.frustumCulled = false; room.matrixAutoUpdate = false; pub.root.add(room);
  }

  /* ---------- 壁爐的火（三層火舌）、光暈、光束、灰塵、火星、瓶身閃光：全部是加色的小方片，一次畫完 ---------- */
  const LAMPS = [[-4.95, 3.35, -1.7, 1, 1], [-4.95, 3.35, .5, 1, 2], [-4.95, 3.35, 2.7, 1, 3], [-2.7, 3.35, 3.0, 2, 4], [4.1, 3.35, 4.5, 2, 5], [-2.9, 3.4, 6.35, 2, 6], [4.75, 3.45, -1.95, 2, 7], [1.5, 3.75, 6.5, 2, 8]];
  const SCONCE = [[5.55, 3.2, -4.1], [-4.62, 3.22, -4.1], [6.2, 3.3, 2.86], [6.2, 3.3, -.85], [.2, 3.25, 7.8], [2.82, 3.25, 7.8]], CANDLE = [[-2.7, 1.73, 3.02], [4.18, 1.73, 4.42], [-3.15, 1.73, 6.45]];
  let rs = 5; const rnd = () => (rs = rs * 16807 % 2147483647) / 2147483647, rr = (a, b) => a + (b - a) * rnd();
  let fire = null;
  function motes() {
    const C = [], Q = [], P = [], K = [], I = []; let n = 0;
    const put = (c, w, h, type, grp, seed, k) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(q => { C.push(c[0], c[1], c[2]); Q.push(q[0], q[1], w, h); P.push(type, grp, seed); K.push(k[0], k[1], k[2]); }); I.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; };
    // 火舌：固定在壁爐裡的三片（不面向鏡頭），q = 片上的位置與亂數
    [[6.06, .56, .92, .1], [5.93, .50, 1.02, .55], [5.80, .40, .70, .87]].forEach(f => { [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(c => { C.push(f[0], .17 + c[1] * f[2], 1.0 + c[0] * f[1]); Q.push(c[0], c[1], f[3], 0); P.push(5, 0, 0); K.push(0, 0, 0); }); I.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }); const nFire = I.length;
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
  if (kind.x > 4.5) { vQ = q.xy; vC = vec3(q.z, 0.0, 0.0); vK = 5.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); return; }      // 火舌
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
varying vec2 vQ; varying vec3 vC; varying float vK; uniform float uTime; uniform vec4 uW;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0)), f.x), f.y); }
float fb(vec2 p){ return ns(p) * 0.55 + ns(p * 2.07 + 3.1) * 0.29 + ns(p * 4.3 + 7.7) * 0.16; }
vec3 flame(){
  float s = vC.x * 37.0, t = uTime + s, y = vQ.y, x = vQ.x;
  x += (fb(vec2(x * 1.3 + s, y * 1.7 - t * 1.25)) - 0.5) * 1.15 * y;                  // 越往上越會甩
  float lick = fb(vec2(x * 2.6 + s, y * 1.25 - t * 1.75)), wide = 1.0 - pow(abs(x) * (1.02 + y * 0.75), 2.2);
  float f = wide * (0.62 + 0.75 * lick) - y * (0.70 + 0.55 * fb(vec2(x * 1.7 - s, t * 0.55))) - 0.22;
  f = smoothstep(0.0, 0.62, f) * smoothstep(0.0, 0.07, y);
  vec3 c = mix(vec3(0.85, 0.075, 0.006), vec3(1.0, 0.36, 0.035), smoothstep(0.05, 0.5, f)); c = mix(c, vec3(1.0, 0.68, 0.24), smoothstep(0.5, 1.0, f));
  return c * f * 1.15 * uW.x;
}
void main(){
  if (vK > 4.5) { gl_FragColor = vec4(flame(), 1.0); return; }
  float r = length(vQ), a;
  if (vK < 0.5) { a = max(0.0, 1.0 - r); a = a * a * (0.35 + 0.65 * a * a); }
  else if (vK < 1.5) { float y = 0.5 - vQ.y * 0.5, w = mix(0.26, 1.0, y), x = abs(vQ.x) / w; a = max(0.0, 1.0 - x * x); a = a * a * smoothstep(0.0, 0.10, y) * (1.0 - y) * (1.0 - y); }
  else if (vK < 3.5) a = smoothstep(1.0, 0.2, r);
  else { vec2 d = abs(vQ); a = max(0.0, 1.0 - r) * (0.012 / (d.x * d.y + 0.012)) ; a *= a; }
  gl_FragColor = vec4(vC * a, 1.0);
}` }));
    m.name = 'PubGlow'; m.frustumCulled = false; m.renderOrder = 21; pub.root.add(m);
    fire = new T.Mesh(new T.BufferGeometry(), m.material); fire.frustumCulled = false; for (const k in g.attributes) fire.geometry.setAttribute(k, g.attributes[k]); fire.geometry.setIndex(I.slice(0, nFire));      // 只有火舌：拍環境反射時用，不放進場景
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
    [room, fire].forEach(o => { const c = new T.Mesh(o.geometry, o.material); c.frustumCulled = false; g.add(c); }); g.add(ring); s.add(g); s.updateMatrixWorld(true);
    const who = U.uWho.value.w; U.uWho.value.w = 0; envs[i] = pm.fromScene(s, .02, .05, 60); U.uWho.value.w = who; if (pm._pingPongRenderTarget) pm._pingPongRenderTarget.dispose();      // 暫存只釋放、不要設成 null（見 duel.js）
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
    s.fog.color.setRGB(mix(.030, .055, k), mix(.016, .034, k), mix(.026, .018, k)); s.fog.density = .012; s.background.setRGB(.008, .006, .005); U.uHaze.value.set(s.fog.color.r, s.fog.color.g, s.fog.color.b, .030); U.uShade.value = mix(.34, .62, k);
    const w = h > .5 ? 1 : 0; if (w !== envOn) { envOn = w; s.environment = bakeEnv(w); }
    [e.spellLight, e.hitLight].forEach((q, i) => { const o = q && (q.L || q); if (!o || !o.isLight) { U.uGlow.value[i].set(0, 0, 0); return; } const I = o.visible ? o.intensity : 0; U.uAt.value[i].set(o.position.x, o.position.y, o.position.z, o.distance || 100); U.uGlow.value[i].set(o.color.r * I, o.color.g * I, o.color.b * I); }); U.uLive.value = U.uGlow.value[0].lengthSq() + U.uGlow.value[1].lengthSq() > 1e-4 ? 1 : 0;
  }
  pub.light = function (on) {
    const e = SG.env; if (!pub.built || !!on === lit) return; lit = !!on;
    if (!on) {
      e.fill.position.copy(kept.fill); e.fill.color.copy(kept.tone); e.moon.target.position.copy(kept.aim); e.moon.target.updateMatrixWorld(); e.torchLights.forEach((o, i) => { o.L.color.copy(kept.torch[i].c); o.L.position.copy(kept.torch[i].p); o.L.distance = kept.torch[i].d; });
      scene.environment = kept.map; envs.forEach(r => r && r.dispose()); envs = []; envOn = -1;
      SG.worlds.refresh(); e.torchLights.forEach((o, i) => { o.L.intensity = kept.torch[i].i; }); pub.reset(); return;      // 火把先放回原來的亮度，離場那一幀才不會黑一下
    }
    kept = { fill: e.fill.position.clone(), tone: e.fill.color.clone(), aim: e.moon.target.position.clone(), map: scene.environment, torch: e.torchLights.map(o => ({ c: o.L.color.clone(), p: o.L.position.clone(), d: o.L.distance, i: o.L.intensity })) };
    e.moon.target.position.set(0, 0, 1); e.moon.target.updateMatrixWorld(); e.moon.position.set(7, 30, 15); bakeEnv(0); bakeEnv(1); level(0); SG.cmat.light({ place: 'pub' });
  };

  /* ==================== 對外 ==================== */
  pub.init = function (s, r) {
    if (pub.built) return; const glb = SG.assets && SG.assets.models && SG.assets.models.pub; if (!glb) { console.warn('[pub] 沒有載入酒館的模型（assets/worlds/DartPub_v1.glb）'); return; }
    scene = s; R3 = r; pub.root = new T.Group(); pub.root.name = 'Pub'; pub.root.visible = false;
    buildRoom(glb); motes(); sign = neonSign(); scene.add(pub.root); pub.built = true;
  };
  pub.update = function (dt, t, st) {
    if (!lit) return; st = st || {}; hush = clamp(st.hush || 0, 0, 1); cheer = clamp(st.cheer || 0, 0, 1); flash = clamp(st.flash || 0, 0, 1); clock += dt; U.uTime.value = clock; level(hush);
  };
  pub.stand = function (body, a, b, size) { U.uWho.value.set((a.x + b.x) / 2 * .6 + body.x * .4, (a.z + b.z) / 2 * .6 + body.z * .4, Math.min(a.y, b.y), size); U.uFeet.value[0].set(a.x, a.y, a.z, 0); U.uFeet.value[1].set(b.x, b.y, b.z, 0); };
  pub.keep = o => o === pub.root;
  pub.reset = function () { hush = cheer = flash = 0; U.uWho.value.w = 0; };
})();
