/* 小丑大獎「紅心豪賭」的鏢靶與道具：電子鏢靶、靶櫃、飛鏢、第一人稱的手、皮袋、搞笑道具、啤酒杯、潑酒、金幣。
 *
 *   darts.init(scene, renderer)  載入時建好（藏著）；著色器跟其他東西一起由 SG.perf.programs 預先編譯
 *   darts.show(on)、darts.reset()、darts.update(dt, t)
 *   darts.C、R、RING            靶心（世界座標，靶面朝 +z）、雙倍圈外緣半徑、各圈的邊界（佔 R 的比例）
 *   board   set(prizes, bull, outer)、reveal(k)、at(i, ring, du, dv, out)、hit、glow、used、pick(k)、burst(k)、shake(k)；
 *           瞇牌：dark(k, 快慢)、peek(格號, 揭開到哪, 白色多少)、charge(k)、text(格號)、clear(格號, 點)
 *   chalk   write(side, lines, o)：靶櫃左右門內側的 LED 小螢幕，由上往下刷出來
 *   dart(i) 0..8；hand 第一人稱右手；bag、bag.inside；gag('chicken'|'teeth')；mug(0|1)；splash(k)；coins
 *
 * 做法：
 *   電子鏢靶    一個網格、一份材質，畫一次。塑膠分區的小方孔、蛛網框、霓虹線、數字、LED 字全部在著色器裡算，再近都不會糊；
 *              字是距離場（自己的筆畫字型，不靠裝置上的字體），所以霓虹的光暈就是同一張距離場往外衰減，不靠後製
 *   霓虹的光    不加燈：LED 燈環照在每一點有多亮直接算（neon），靶櫃、門、插著的飛鏢都吃得到，左青藍、右洋紅
 *   飛鏢        實例化，9 支加手上那一支共畫一次；抖動、彎曲在頂點著色器
 *   第一人稱手  骨架在鏡頭座標裡算，用自己固定的視角投影（鏡頭收緊時手不會跟著放大），深度壓到最前面一小段
 *   光影        查 js/matcap.js、js/propcap.js 的光球圖，跟怪物同一套 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, V3 = T.Vector3, TAU = Math.PI * 2, rnd = Math.random;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const f = x => { const s = String(+(+x).toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; }, v3 = a => `vec3(${a.map(f).join(',')})`, lin = h => v3(SG.lin(h));
  const D = SG.darts = { root: null, built: false, on: false, C: new V3(0, 2.77, -4), R: .5 };
  const MM = .5 / 170;                                                    // 比賽規格的 1 公釐 = 幾單位（雙倍圈外緣 170 公釐 = 0.5）
  D.RING = { b: 6.35 / 170, o: 15.9 / 170, t0: 99 / 170, t1: 107 / 170, d0: 162 / 170, d1: 1, edge: 225.5 / 170 };
  const ORDER = D.ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

  /* ==================== 筆畫字型 → 距離場 ====================
   * 每個字是幾條折線（字高 1、原點左下）；粗的當獎項，細的當數字圈的霓虹管 */
  const arc = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: (n || 14) + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / (n || 14)) * Math.PI / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  const GLYPH = {
    0: { w: .56, s: [arc(.28, .5, .28, .5, 90, 450, 26)] }, 1: { w: .30, s: [[[.02, .80], [.24, 1], [.24, 0]]] },
    2: { w: .55, s: [arc(.27, .72, .27, .28, 165, -28, 14).concat([[0, 0], [.55, 0]])] }, 3: { w: .55, s: [arc(.27, .755, .24, .245, 150, -80, 14).concat(arc(.265, .265, .285, .265, 82, -155, 16))] },
    4: { w: .60, s: [[[.40, 1], [0, .27], [.60, .27]], [[.43, .62], [.43, 0]]] }, 5: { w: .55, s: [[[.50, 1], [.08, 1], [.045, .55]].concat(arc(.26, .325, .29, .325, 138, -148, 18))] },
    6: { w: .56, s: [[[.44, 1], [.26, .80], [.10, .56]].concat(arc(.28, .30, .28, .30, 158, 518, 24))] }, 7: { w: .54, s: [[[0, 1], [.54, 1], [.17, 0]]] },
    8: { w: .56, s: [arc(.28, .755, .235, .245, -90, 270, 22), arc(.28, .265, .28, .265, 90, 450, 24)] }, 9: { w: .56, s: [arc(.28, .70, .28, .30, -22, 338, 24).concat([[.46, .44], [.30, .20], [.12, 0]])] },
    ',': { w: .10, s: [[[.08, .04], [.0, -.16]]] }, '.': { w: .06, s: [[[.03, .02], [.031, .021]]] }, '×': { w: .46, s: [[[0, .17], [.46, .63]], [[.46, .17], [0, .63]]] },
    '+': { w: .46, s: [[[0, .42], [.46, .42]], [[.23, .19], [.23, .65]]] }, '-': { w: .36, s: [[[0, .42], [.36, .42]]] }, '=': { w: .42, s: [[[0, .55], [.42, .55]], [[0, .30], [.42, .30]]] },
    K: { w: .52, s: [[[0, 1], [0, 0]], [[.50, 1], [.02, .42]], [[.16, .58], [.52, 0]]] }, M: { w: .68, s: [[[0, 0], [0, 1], [.34, .42], [.68, 1], [.68, 0]]] }, B: { w: .52, s: [[[0, 0], [0, 1], [.24, 1]].concat(arc(.24, .765, .23, .235, 90, -90, 10), [[0, .53]]), [[.24, .53]].concat(arc(.25, .265, .27, .265, 90, -90, 10), [[0, 0]])] },
    ' ': { w: .24, s: [] },
    '萬': { w: .92, t: .60, s: [[[0, .92], [.92, .92]], [[.29, 1.06], [.29, .80]], [[.63, 1.06], [.63, .80]], [[.20, .72], [.72, .72], [.72, .42], [.20, .42], [.20, .72]], [[.20, .57], [.72, .57]], [[.46, .72], [.46, .10]], [[.04, -.06], [.04, .28], [.88, .28], [.88, .0], [.76, -.05]], [[.24, .08], [.62, .11]], [[.56, .20], [.70, .04]]] }
  };
  GLYPH.X = GLYPH.x = GLYPH['×']; GLYPH.k = GLYPH.K; GLYPH['，'] = GLYPH[','];
  const GAP = .235;                                                       // 字距（含筆畫的粗細）
  const textW = s => [...s].reduce((w, c) => w + (GLYPH[c] || GLYPH[' ']).w, 0) + (s.length - 1) * GAP;
  const known = s => [...s].every(c => GLYPH[c]);

  /* 圖集：單通道，128 = 筆畫的邊緣，往裡面變大、往外變小（往外延伸的那一段就是霓虹的光暈）。
   * 上面 22 格是獎項（20 格＋紅心、綠心），中間兩排是數字圈，最下面是木櫃的雕花 */
  const AW = 1024, AH = 1024, CELL = 160, atlas = new Uint8Array(AW * AH), NUMY = 640, NW = 100, CRY = 848, RANGE = 22;
  let atlasTex = null;
  function stroke(x0, y0, w, h, pts, r, range) {                          // r = 筆畫的半寬（可以是每個點各自的）
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], ra = r.length ? r[k] : r, rb = r.length ? r[k + 1] : r, R = Math.max(ra, rb) + range, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1e-6;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), i1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + R)), j0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), j1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + R));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const t = clamp(((i + .5 - ax) * dx + (j + .5 - ay) * dy) / L, 0, 1), d = Math.hypot(i + .5 - ax - dx * t, j + .5 - ay - dy * t) - (ra + (rb - ra) * t), v = 128 - d / range * 127, o = (y0 + j) * AW + x0 + i;
        if (v > atlas[o]) atlas[o] = Math.min(255, v);
      }
    }
  }
  const blank = (x0, y0, w, h) => { for (let j = 0; j < h; j++) atlas.fill(0, (y0 + j) * AW + x0, (y0 + j) * AW + x0 + w); };
  function put(x0, y0, w, h, s, cx, cy, size, half, range) {              // 一行字，(cx, cy) = 正中央，size = 字高
    let x = cx - textW(s) * size / 2;
    for (const c of s) { const g = GLYPH[c] || GLYPH[' ']; g.s.forEach(p => stroke(x0, y0, w, h, p.map(q => [x + q[0] * size, cy + (q[1] - .5) * size]), half * size * (g.t || 1), range)); x += (g.w + GAP) * size; }
  }
  /* 小飛鏢的圖案：斜斜一支，尖端朝右上 */
  function icon(x0, y0, w, h, cx, cy, s, range) {
    const P = (u, v) => [cx + (u - v) * s * .7071, cy + (u + v) * s * .7071], line = (a, b, ra, rb) => stroke(x0, y0, w, h, [a, b], [ra * s, rb * s], range);
    line(P(1.0, 0), P(.52, 0), .012, .040); line(P(.52, 0), P(.0, 0), .092, .105); line(P(.0, 0), P(-.36, 0), .044, .044);
    [-1, 1].forEach(q => { line(P(-.36, .02 * q), P(-.56, .21 * q), .04, .075); line(P(-.56, .21 * q), P(-.98, .25 * q), .075, .06); line(P(-.46, .04 * q), P(-.90, .12 * q), .06, .08); }); line(P(-.36, 0), P(-.90, 0), .06, .06);
  }
  /* 每個字的左右邊界（0..1，圖集那一格的橫向）；逗號、小數點跟左邊那個字算一起。瞇牌時由右往左一個字一個字露出來 */
  function cutsOf(s, widths, gap) {
    const out = []; let x = CELL / 2 - (widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1)) / 2;
    [...s].forEach((c, k) => { const l = (x - gap / 2) / CELL, r = (x + widths[k] + gap / 2) / CELL; if (/[,.]/.test(c) && out.length) out[out.length - 1][1] = r; else out.push([l, r]); x += widths[k] + gap; });
    return out;
  }
  /* 把一格獎項的字畫進圖集，回傳字的外框（圖集格數）[寬, 高]，.cuts = 每個字的邊界 */
  function drawPrize(i, p) {
    const x0 = (i % 6) * CELL, y0 = (i / 6 | 0) * CELL, W = CELL, c = W / 2, s = String(!p || p.text === undefined ? '' : p.text).replace(/^[xX✕]/, '×'); blank(x0, y0, W, W); if (!p || p.kind === 'none' || !s) return [1, 1];
    const wide = 122;
    if (!known(s)) {                                                      // 字型裡沒有的字（萬、億…）：用畫布寫，一圈一圈描邊當成距離場的近似
      const cv = document.createElement('canvas'); cv.width = cv.height = W; const g = cv.getContext('2d', { willReadFrequently: true }), F = "px 'Microsoft JhengHei','PingFang TC','Noto Sans TC',sans-serif"; let z = 80; g.font = '900 ' + z + F; z *= Math.min(1, (wide - 4) / g.measureText(s).width); g.font = '900 ' + z + F;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const tw = g.measureText(s).width;
      for (let q = 20; q >= 0; q--) { const v = Math.round(128 - q / RANGE * 127 + (q ? 0 : 60)); g.strokeStyle = g.fillStyle = `rgb(${v},${v},${v})`; g.lineWidth = q * 2; if (q) g.strokeText(s, c, c); else g.fillText(s, c, c); }
      const d = g.getImageData(0, 0, W, W).data; for (let j = 0; j < W; j++) for (let q = 0; q < W; q++) atlas[(y0 + W - 1 - j) * AW + x0 + q] = d[(j * W + q) * 4]; return Object.assign([tw, z], { cuts: cutsOf(s, [...s].map(c => g.measureText(c).width), 0) });
    }
    const half = p.kind === 'mul' ? .115 : .105, fit = H => Math.min(H, wide / (textW(s) + half * 2)), box = z => Object.assign([(textW(s) + half * 2) * z, (1 + half * 2) * z], { cuts: cutsOf(s, [...s].map(c => (GLYPH[c] || GLYPH[' ']).w * z), GAP * z) });
    if (p.kind === 'dart') { const z = fit(52); put(x0, y0, W, W, s, c, 48, z, half, RANGE); icon(x0, y0, W, W, c + 1, 107, 37, RANGE); const w = Math.max(box(z)[0], 74) / CELL / 2; return Object.assign([Math.max(box(z)[0], 62), 118], { cuts: [[.5 - w, .5], [.5, .5 + w]] }); }
    const z = fit(p.kind === 'mul' ? 84 : 78); put(x0, y0, W, W, s, c, c, z, half, RANGE); return box(z);
  }
  function atlasInit() {
    ORDER.forEach((n, i) => { put((i % 10) * NW, NUMY + (i / 10 | 0) * NW, NW, NW, String(n), NW / 2, NW / 2, 52, .05, RANGE); });
    // 冠頂的雕花（右半邊，左半邊鏡射）：一道大渦卷接一道小渦卷，外側翻出葉子
    const spiral = (cx, cy, r0, r1, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = (a0 + (a1 - a0) * t) * Math.PI / 180, r = r0 * Math.pow(r1 / r0, t); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
    const taper = (p, a, b) => p.map((_, i) => mix(a, b, i / (p.length - 1))), W = 512, H = 160, S = (p, a, b) => stroke(0, CRY, W, H, p, taper(p, a, b), 14);
    S([[0, 22], [60, 20], [130, 26]].concat(spiral(176, 84, 62, 9, -128, 560, 70)), 9, 5); S(spiral(300, 62, 46, 7, 150, -470, 56), 8, 4.5); S([[214, 128], [250, 112], [276, 92]], 4, 8); S([[338, 88], [392, 74], [440, 44], [486, 26]], 8, 2.5);
    [[118, 30, 96, 74, 60, 104], [70, 24, 52, 66, 22, 96], [236, 40, 262, 26, 300, 12], [330, 24, 372, 18, 424, 10], [372, 80, 396, 98, 436, 92], [232, 118, 246, 138, 286, 146], [142, 138, 116, 148, 82, 136]].forEach(q => S([[q[0], q[1]], [q[2], q[3]], [q[4], q[5]]], 9, 2.5));
    S([[0, 60], [0, 104], [0, 140]], 15, 3); S([[4, 66], [22, 96], [40, 122]], 9, 3); S(arc(0, 46, 16, 16, 0, 90, 8), 7, 7);
    atlasTex = new T.DataTexture(atlas, AW, AH, T.RedFormat); atlasTex.minFilter = atlasTex.magFilter = T.LinearFilter; atlasTex.generateMipmaps = false; atlasTex.unpackAlignment = 1; atlasTex.needsUpdate = true;
  }

  /* ==================== 共用的著色器 ==================== */
  const arr = (n, F) => ({ value: Array.from({ length: n }, F) }), v4s = n => arr(n, () => new T.Vector4());
  const CYAN = [.015, .62, 1.0], MAG = [1.0, .022, .36], GOLD = [1.0, .50, .035], LIME = [.30, 1.0, .03], ICE = [.42, .93, 1.0];
  const U = {
    uT: { value: 0 }, tNoise: { value: null }, tAtlas: { value: null }, tScreen: { value: null }, tLeather: { value: null }, tLinen: { value: null }, tSkin: { value: null }, tBurlap: { value: null },
    uC: { value: D.C }, uPick: { value: 1 }, uRingC: { value: new T.Vector4(0, 0, 0, 0) }, uRingP: { value: new T.Vector4(0, 0, 0, 0) },     // 燈環：要變成哪個顏色與比例；已經亮到第幾格、繞圈的速度、閃爍、亮度
    uBurst: { value: 0 }
  };
  const GL = `
uniform sampler2D tNoise; uniform float uT, uPick, uBurst; uniform vec3 uC; uniform vec4 uRingC, uRingP;
const vec3 CY = ${v3(CYAN)}, MG = ${v3(MAG)}, GD = ${v3(GOLD)}, LM = ${v3(LIME)}, IC = ${v3(ICE)};
float nz(vec2 p){ return texture2D(tNoise, p).r; }
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 gN;
/* 燈環在這個角度的顏色：左青藍、右洋紅，慢慢轉；事件發生時整圈往那個顏色靠 */
vec3 ringTint(float s){ return mix(mix(CY, MG, smoothstep(-0.75, 0.75, s + 0.35 * sin(uT * 0.6))), uRingC.rgb, uRingC.a) * (uPick * (1.0 + uRingP.w + uBurst * 0.8)); }
/* 霓虹照在這一點的光：離燈環最近的那一段當成光源，距離平方衰減；燈環裡面、靶面前方的東西（插著的飛鏢）另外吃到靶面的光，左右兩側不同色 */
vec3 neon(vec3 p, vec3 N, vec3 V, vec3 base, float rough, float metal, float occ){
  vec3 q = p - uC; float r = length(q.xy); if (uPick <= 0.0 || r > 2.4 || q.z > 2.4) return vec3(0.0);
  vec2 e = q.xy / max(r, 1e-4); vec3 L = vec3(e * (0.720 - r), 0.120 - q.z); float d = length(L); L /= max(d, 1e-3);
  float att = 1.0 / (1.0 + d * d * 26.0) * smoothstep(2.4, 0.6, max(r, q.z)), nl = max(dot(N, L) * 0.75 + 0.25, 0.0), g = mix(90.0, 6.0, sqrt(rough)), sp = pow(max(dot(N, normalize(L + V)), 0.0), g) * (g + 8.0) * 0.03;
  vec3 c = ringTint(e.x), f0 = mix(vec3(0.04), base, metal), o = c * att * (base * (1.0 - 0.85 * metal) * nl * 4.2 + f0 * sp * 2.2);
  float in1 = smoothstep(0.80, 0.55, r) * exp(-max(q.z, 0.0) * 1.7) * step(-0.02, q.z);
  if (in1 > 0.0) { float s = dot(N, normalize(vec3(-1.0, 0.25, -0.35))), t = dot(N, normalize(vec3(1.0, -0.15, -0.35)));
    o += in1 * uPick * (ringTint(-0.9) * max(s, 0.0) + ringTint(0.9) * max(t, 0.0)) * (base * (1.0 - 0.6 * metal) * 0.7 + f0 * 1.1 * (0.3 + 0.7 * (1.0 - rough))); }
  return o * occ;
}
`;
  const BUMP = `
{
  vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp), R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1);
  vec2 dH = vec2(dFdx(gH), dFdy(gH)); vec3 gr = sign(det) * (dH.x * R1 + dH.y * R2);
  normal = normalize(abs(det) * normal - gr);
}`, SOFT = `
{ vec3 aaX = dFdx(normal), aaY = dFdy(normal); float aaV = min(0.45, 3.0 * (dot(aaX, aaX) + dot(aaY, aaY))); roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + aaV, 0.0, 1.0)); }`;
  /* 一份材質：surf 是著色器片段，要寫 c（底色）、gR 粗糙、gM 金屬、gH 高低（世界單位）、gE 自發光、gO 遮蔽。
   * bake = 貼圖裡的名字（'dartkit/dart' 這種，花紋由 node tools/props 畫好）：網格建好之後要呼叫 wear(mesh)；live = 有烘好的圖時還要即時算的片段
   *   烘的時候 gK 存進顏色圖的透明度（平常是遮蔽 gO；飛鏢是霓虹邊），讀回來也叫 gK
   * o：u 自己的參數、vhead / vnorm / vert / vend 頂點、head 片段宣告、surf、post（算完光之後）、lamp（吃霓虹，預設吃）、light（給 pcap 的設定） */
  function material(key, o) {
    const m = new T.MeshStandardMaterial(Object.assign({ roughness: 1, metalness: 1, side: T.FrontSide }, o.mat)), lamp = o.lamp !== false;
    m.customProgramCacheKey = () => 'darts-' + key;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, o.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK; varying vec4 vK; varying vec3 vWp, vLp, vLn;\n' + (o.vhead || ''))
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvK = aK; vLp = position; vLn = normal;\n' + (o.vnorm || ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vert || ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * ' + (o.inst ? 'instanceMatrix * ' : '') + 'vec4(transformed, 1.0)).xyz;\n' + (o.vend || ''));
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vK; varying vec3 vWp, vLp, vLn; float gH = 0.0, gR = 0.7, gM = 0.0, gO = 1.0, gK = -1.0; vec3 gE = vec3(0.0);\n' + GL + (o.head || ''))
        .replace('#include <map_fragment>', (o.bake ? '#ifdef PC_BAKED\n{ pcT = texture2D(uPcMap, vPcUv); pcN = texture2D(uPcNor, vPcUv); vec3 c = pcT.rgb; gK = clamp((pcT.a - 0.2) * 1.25, 0.0, 1.0); gR = pcN.b; gM = clamp((pcN.a - 0.2) * 1.25, 0.0, 1.0);\n' + (o.live || 'gO = gK;') + '\ndiffuseColor.rgb = max(c, vec3(0.0)); }\n#else\n' : '') + '{ vec3 c = vec3(0.5);\n' + o.surf + '\ndiffuseColor.rgb = max(c, vec3(0.0)); }' + (o.bake ? '\n#endif' : ''))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR, 0.06, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gM;')
        .replace('#include <normal_fragment_maps>', o.flat ? '' : '/*PC_NORMAL*/' + BUMP + '/*PC_END*/' + SOFT)
        .replace('#include <emissivemap_fragment>', `gN = normalize((vec4(normal, 0.0) * viewMatrix).xyz); totalEmissiveRadiance += gE;\n${lamp ? (o.self ? 'if (!(' + o.self + ')) ' : '') + 'totalEmissiveRadiance += neon(vWp, gN, normalize(cameraPosition - vWp), diffuseColor.rgb, roughnessFactor, metalnessFactor, gO);\n' : ''}
#ifndef PC_BAKING
diffuseColor.rgb *= gO;
#endif`)
        .replace('#include <output_fragment>', (o.post || '') + '\n#include <output_fragment>');
      if (o.nofog) s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', '');
    };
    const PL = 'vec3 totalDiffuse = propLight(diffuseColor.rgb, roughnessFactor, metalnessFactor, normal, pcV), totalSpecular = vec3(0.0);';
    const lit = Object.assign({ env: .8 }, o.light, o.self ? { patch: s => { if (s.indexOf(PL) < 0) { console.warn('[darts] 光球圖的接點改過了，靶面會多算一份反光'); return s; } return s.replace(PL, `vec3 totalDiffuse, totalSpecular = vec3(0.0);
  if (${o.self}) { float sh = max(dot(normal, vec3(-0.30, 0.70, 0.648)), 0.0); sh *= sh; sh *= sh; totalDiffuse = diffuseColor.rgb * (0.05 + 0.10 * max(normal.y * 0.6 + 0.4, 0.0) + 0.45 * metalnessFactor * sh) + vec3(0.020, 0.015, 0.011) * sh * sh; } else totalDiffuse = propLight(diffuseColor.rgb, roughnessFactor, metalnessFactor, normal, pcV);`); } } : null);
    if (!o.bake) return SG.pcap.light(m, lit);
    m.userData.wear = [o.bake, Object.assign(lit, o.pc)]; return m;
  }
  const wear = mesh => { const w = mesh.material.userData.wear; SG.pcap.use(w[0], mesh, w[1]); return mesh; };

  /* ---------- 堆面用的小工具：p 位置、n 法線、k = (種類, 遮蔽, u, v)、x = 額外四個數 ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
  function Pile() { this.p = []; this.n = []; this.k = []; this.x = []; this.i = []; this.any = false; }
  Pile.prototype = {
    v(p, n, k, x) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.k.push(k[0], k[1], k[2], k[3]); if (x) this.any = true; x = x || [0, 0, 0, 0]; this.x.push(x[0], x[1], x[2], x[3]); return this.p.length / 3 - 1; },
    tri(a, b, c) { this.i.push(a, b, c); },
    /* 一片平面四邊形（四個點逆時針）：每個點 [x, y, z]，uv 對應四個 [u, v] */
    face(P, kind, ao, uv, x) { const n = unit(cross(sub(P[1], P[0]), sub(P[3], P[0]))), b = P.map((p, i) => this.v(p, n, [kind, ao, uv[i][0], uv[i][1]], x)); this.i.push(b[0], b[1], b[2], b[0], b[2], b[3]); },
    /* 參數曲面：fn(u, v) → { p, k, x, n }，法線沒給就用差分；flip = 反面 */
    surf(nu, nv, fn, flip) {
      const b = this.p.length / 3, e = 1e-3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, o = fn(u, v); let n = o.n; if (!n) n = unit(cross(sub(fn(Math.min(1, u + e), v).p, fn(Math.max(0, u - e), v).p), sub(fn(u, Math.min(1, v + e)).p, fn(u, Math.max(0, v - e)).p))).map(q => flip ? -q : q);
        this.v(o.p, n, o.k, o.x);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; if (flip) this.i.push(a, c, a + 1, a + 1, c, c + 1); else this.i.push(a, a + 1, c, a + 1, c + 1, c); }
    },
    /* 沿著一圈角點（同一個平面、逆時針、z = 0 朝 +z）長出線板：prof = [[往外多遠, 高度]…]，斜接；M = 這一塊的座標轉換 */
    mould(cs, prof, kind, ao, M, open) {
      const N = cs.length, V = new V3();
      const dir = i => unit([cs[(i + 1) % N][0] - cs[i][0], cs[(i + 1) % N][1] - cs[i][1], 0]);
      for (let i = 0; i < (open ? N - 1 : N); i++) {
        const j = (i + 1) % N, d = dir(i), o = [d[1], -d[0]], dp = open && i === 0 ? d : dir((i + N - 1) % N), dn = open && j === N - 1 ? d : dir(j), m0 = unit([dp[1] + d[1], -dp[0] - d[0], 0]), m1 = unit([dn[1] + d[1], -dn[0] - d[0], 0]), k0 = 1 / Math.max(.3, m0[0] * o[0] + m0[1] * o[1]), k1 = 1 / Math.max(.3, m1[0] * o[0] + m1[1] * o[1]), L = Math.hypot(cs[j][0] - cs[i][0], cs[j][1] - cs[i][1]); let s = 0;
        for (let q = 0; q < prof.length - 1; q++) {
          const A = prof[q], B = prof[q + 1], w = Math.hypot(B[0] - A[0], B[1] - A[1]), P = [[cs[i][0] + m0[0] * k0 * A[0], cs[i][1] + m0[1] * k0 * A[0], A[1]], [cs[j][0] + m1[0] * k1 * A[0], cs[j][1] + m1[1] * k1 * A[0], A[1]], [cs[j][0] + m1[0] * k1 * B[0], cs[j][1] + m1[1] * k1 * B[0], B[1]], [cs[i][0] + m0[0] * k0 * B[0], cs[i][1] + m0[1] * k0 * B[0], B[1]]].map(p => { if (!M) return p; V.set(p[0], p[1], p[2]).applyMatrix4(M); return [V.x, V.y, V.z]; });
          this.face([P[3], P[2], P[1], P[0]], kind, ao, [[i * 1.7, s + w], [i * 1.7 + L, s + w], [i * 1.7 + L, s], [i * 1.7, s]]); s += w;
        }
      }
    },
    geo() {
      const P = this.p, N = this.n, I = this.i;                             // 面的正反一律照法線排
      for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, q = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]); if (q[0] * (N[a] + N[b] + N[c]) + q[1] * (N[a + 1] + N[b + 1] + N[c + 1]) + q[2] * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('aK', new T.Float32BufferAttribute(this.k, 4)); if (this.any) g.setAttribute('aX', new T.Float32BufferAttribute(this.x, 4)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
    }
  };
  const LEN = .42;                                                         // 飛鏢的長度
  const V1 = new V3(), V2 = new V3(), V4 = new V3(), Q1 = new T.Quaternion(), Q2 = new T.Quaternion(), M1 = new T.Matrix4(), M2 = new T.Matrix4(), ONE = new V3(1, 1, 1), EU = new T.Euler();

  /* ==================== 電子鏢靶、靶櫃、LED 小螢幕（一個網格、一份材質） ====================
   * 種類：0 靶面　1 鏢盤側面　2 LED 燈環　3 燈環的座　4 櫃子內襯　5 木頭　6 冠頂雕花　7 角落的圓形小螢幕　8 金屬　9 門上的 LED 螢幕 */
  const B = D.board = {}, CH = D.chalk = {}, SEG = TAU / 20, RL = .720, BADGE = [[-.625, .625], [.625, .625]], KIND = { none: 0, coin: 1, mul: 2, dart: 3 }, RINGS = { s: 0, T: 1, S: 2, D: 3, O: 4, B: 5 };
  const BU = {
    uSegA: v4s(22), uSegB: v4s(22), uSegC: v4s(22),                       // A：通電 0..1、常亮、斷電、命中的閃光　B：種類、常亮在哪一圈、閃在哪一圈、亂數　C：字的位置與縮放
    uHit: { value: new T.Vector4(0, 0, 9, 0) }, uHitC: { value: new V3() }, uJolt: { value: new V3() }, uLine: { value: 1 }, uScr: { value: new T.Vector4(0, 0, 0, 0) }, uShN: { value: 0 }, uSh: v4s(9),
    uPeek: { value: new T.Vector4(-1, -9, 0, 0) }                         // 瞇牌：哪一格、揭開到哪裡（字的橫座標，右邊已經看得到）、全靶熄燈多少、那一格先用白色（1 = 看不出是金額還是乘倍）
  };
  let board = null, air = null, scrTex = null, scrCtx = null; const prizes = [], boxes = []; let revealK = 0, chargeK = -1, darkTo = 0, darkV = 5;

  /* 把字塞進那一格最大能放的地方：字保持接近正立，中心、大小、微傾一起找 */
  function fitCell(i, w, h) {
    const a = i * SEG, X = Math.sin(a), Y = Math.cos(a), up = a > Math.PI * 1.5 ? a - TAU : a > Math.PI / 2 ? a - Math.PI : a; let best = [0, 134, 0, .1];      // up = 離正立差多少（下半圈的格子也是頭朝上）
    for (const tilt of [0, .12, -.12, .24, -.24]) for (let r = 122; r <= 148; r += 2) {
      const cs = Math.cos(tilt * up), sn = Math.sin(tilt * up);
      const ok = s => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(q => { const u = q[0] * w / 2 * s, v = q[1] * h / 2 * s, x = X * r + u * cs + v * sn, y = Y * r - u * sn + v * cs, rr = Math.hypot(x, y); let d = Math.atan2(x, y) - a; d -= Math.round(d / TAU) * TAU; return rr > 109.5 && rr < 160 && rr * Math.sin(SEG / 2 - Math.abs(d)) > 2.2; });
      let lo = 0, hi = 1; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
      const q = lo * (1 - Math.abs(tilt * up) * .5); if (q > best[0]) best = [q, r, tilt * up, lo];
    }
    return best;
  }
  B.set = function (list, bull, outer) {
    for (let i = 0; i < 22; i++) {
      let p = (i < 20 ? list && list[i] : i === 20 ? bull : outer) || { kind: 'none', text: '' };
      if (p.kind === 'coin' && p.n >= 1e5 && p.n % 100 === 0 && p.n < 1e8) p = { kind: 'coin', n: p.n, text: +(p.n / 1e4).toFixed(2) + '萬' };      // 六位數以上在格子裡太小：改寫成幾萬（金額不變）
      const old = prizes[i], same = old && old.kind === p.kind && old.text === p.text; prizes[i] = { kind: p.kind, text: p.text, n: p.n };
      const A = BU.uSegA.value[i], Bv = BU.uSegB.value[i], C = BU.uSegC.value[i]; A.set(same ? A.x : 0, 0, 0, 0); Bv.set(KIND[p.kind] || 0, -1, -1, rnd()); if (same) continue;
      const wh = boxes[i] = drawPrize(i, p); if (i < 20) { const q = fitCell(i, wh[0], wh[1]), a = i * SEG, s = Math.max(.02, q[3]); C.set(Math.sin(a) * q[1], Math.cos(a) * q[1], Math.cos(q[2]) / s / CELL, Math.sin(q[2]) / s / CELL); } else { const s = Math.min(52 / wh[0], 46 / wh[1], .56); C.set(0, 0, 1 / s / CELL, 0); }
    }
    atlasTex.needsUpdate = true; B.reveal(revealK);
  };
  B.reveal = function (k) { revealK = clamp(k, 0, 1); for (let i = 0; i < 22; i++) { const at = i < 20 ? i / 20 * .84 : .86 + (i - 20) * .03; BU.uSegA.value[i].x = clamp((revealK - at) / (i < 20 ? .13 : .11), 0, 1); } };
  B.at = function (i, ring, du, dv, out) {
    out = out || new V3(); du = du || 0; dv = dv || 0; const z = { s: [15.9, 99], T: [99, 107], S: [107, 162], D: [162, 170], O: [6.35, 15.9] }[ring];
    if (!z) return out.set(du * 4.4 * MM, dv * 4.4 * MM, 0).add(D.C);
    const a = i * SEG + du * SEG / 2, r = ((z[0] + z[1]) / 2 + dv * (z[1] - z[0]) / 2) * MM; return out.set(Math.sin(a) * r, Math.cos(a) * r, 0).add(D.C);
  };
  const mid = { s: 57, T: 103, S: 134, D: 166, O: 11, B: 0 }, HC = { 1: ICE, 2: GOLD, 3: LIME, 0: CYAN };
  const slot = (i, ring) => ring === 'B' ? 20 : ring === 'O' ? 21 : i, shakeV = new V3(); let ringHold = 0, ringA = 0; const ringTo = [0, 0, 0];
  const tone = (c, hold) => { ringTo[0] = c[0]; ringTo[1] = c[1]; ringTo[2] = c[2]; ringHold = hold; };
  B.tone = tone;                                                          // 燈環暫時變成某個顏色（線性 [r,g,b]、幾秒）
  B.hit = function (i, ring) {
    const q = slot(i, ring), k = HC[KIND[(prizes[q] || {}).kind] || 0]; BU.uSegA.value[q].w = 1; BU.uSegB.value[q].z = RINGS[ring];
    BU.uHit.value.set(ring === 'B' ? 0 : i * SEG, mid[ring], 0, ring === 'B' ? 1.5 : 1); BU.uHitC.value.fromArray(k); tone(k === ICE ? CYAN : k, 1.1); shakeV.set((rnd() - .5) * .3, (rnd() - .5) * .3, -1).multiplyScalar(ring === 'B' ? 1.5 : 1); B.jolt = 1;
  };
  B.glow = function (i, ring, k) { const q = slot(i, ring); BU.uSegA.value[q].y = k; BU.uSegB.value[q].y = k > 0 ? RINGS[ring] : -1; };
  B.used = function (i, ring) { const q = i === 'B' || i === 'O' ? slot(0, i) : slot(i, ring); usedTo[q] = 1; }; const usedTo = new Float32Array(22);
  B.pick = k => { U.uPick.value = Math.max(0, k); };
  B.burst = k => { U.uBurst.value = Math.max(0, k); };
  /* 瞇牌（表演在 dart_show.js 的 PH.peek）：dark = 所有獎項熄燈；peek = 只有這一格從右往左露出來；charge = 燈環當蓄力表（−1 = 不用） */
  B.dark = (k, v) => { darkTo = clamp(k, 0, 1); darkV = v || 5; };
  B.peek = (q, edge, white) => { const p = BU.uPeek.value; p.x = q; p.y = edge; p.w = white; };
  B.charge = k => { chargeK = k; };
  B.slot = slot;
  /* 這一格的字：世界座標的中心 p、寬 w、高 h（公尺）、每個字的邊界 cuts */
  B.text = function (q) { const c = BU.uSegC.value[q], k = Math.hypot(c.z, c.w) * CELL, b = boxes[q] || [1, 1]; return { p: q < 20 ? new V3(c.x * MM, c.y * MM, 0).add(D.C) : new V3(BADGE[q - 20][0], BADGE[q - 20][1], 0).add(D.C), w: b[0] / k * MM, h: b[1] / k * MM, cuts: b.cuts || [[.2, .8]] }; };
  /* 靶面上一點離這格的字多遠（公釐，在字裡面 = 0） */
  B.clear = function (q, p) { const c = BU.uSegC.value[q], b = boxes[q] || [1, 1], x = (p.x - D.C.x) / MM - c.x, y = (p.y - D.C.y) / MM - c.y, k = Math.hypot(c.z, c.w) * CELL; return Math.hypot(Math.max(0, Math.abs(x * c.z - y * c.w) * CELL - b[0] / 2), Math.max(0, Math.abs(x * c.w + y * c.z) * CELL - b[1] / 2)) / k; };
  B.shake = k => { shakeV.set((rnd() - .5) * .6, (rnd() - .5) * .6, -1).multiplyScalar(k); B.jolt = 1; };
  B.cells = prizes; B.jolt = 0;
  function boardReset() { usedTo.fill(0); for (let i = 0; i < 22; i++) { const a = BU.uSegA.value[i]; a.y = a.z = a.w = 0; BU.uSegB.value[i].y = BU.uSegB.value[i].z = -1; } BU.uHit.value.set(0, 0, 9, 0); B.jolt = 0; BU.uJolt.value.set(0, 0, 0); ringHold = ringA = 0; U.uRingC.value.w = 0; U.uRingP.value.set(0, 0, 0, 0); B.pick(1); B.burst(0); B.reveal(0); chargeK = -1; darkTo = 0; BU.uPeek.value.set(-1, -9, 0, 0); }
  function boardUpdate(dt, t) {
    for (let i = 0; i < 22; i++) { const a = BU.uSegA.value[i]; a.w = Math.max(0, a.w - dt * (a.w > .5 ? 1.5 : .75)); a.z += (usedTo[i] - a.z) * Math.min(1, dt * 5); }
    const h = BU.uHit.value; if (h.w > 0) { h.z += dt; if (h.z > 2.4) h.w = 0; }
    ringHold = Math.max(0, ringHold - dt); ringA += ((ringHold > 0 ? .92 : 0) - ringA) * Math.min(1, dt * (ringHold > 0 ? 14 : 2.5)); U.uRingC.value.set(ringTo[0], ringTo[1], ringTo[2], ringA);
    U.uRingP.value.set(chargeK >= 0 ? clamp(chargeK, .002, .998) : revealK, chargeK >= 0 ? 1 : 0, 0, ringA * .5); { const p = BU.uPeek.value; p.z += (darkTo - p.z) * (1 - Math.exp(-dt * darkV * 2)); if (Math.abs(darkTo - p.z) < .004) p.z = darkTo; if (air) air.visible = p.z < .9 && board.visible; }
    if (B.jolt > 0) { B.jolt = Math.max(0, B.jolt - dt * 2.6); const w = Math.sin(t * 62) * B.jolt * B.jolt; BU.uJolt.value.copy(shakeV).multiplyScalar(w * .011); } else BU.uJolt.value.set(0, 0, 0);
    if (U.uBurst.value > 0) { const q = U.uBurst.value * .006; BU.uJolt.value.x += Math.sin(t * 71) * q; BU.uJolt.value.y += Math.cos(t * 83) * q; }
    const s = BU.uScr.value; s.x = Math.min(1.2, s.x + dt * .95); s.y = Math.min(1.2, s.y + dt * .95);
  }

  /* ---------- LED 小螢幕：每面 256×512，字與光暈一起畫好，刷出來的效果在著色器 ---------- */
  const SW = 256, SH = 512, SANS = "'Microsoft JhengHei','PingFang TC','Noto Sans TC',sans-serif", css = c => { const g = c.map(x => Math.round(255 * Math.pow(clamp(x, 0, 1), 1 / 2.2))); return `rgb(${g[0]},${g[1]},${g[2]})`; };
  function digits(g, s, cx, cy, size, half) {                             // 數字用跟靶面同一套筆畫
    let x = cx - textW(s) * size / 2; g.lineCap = g.lineJoin = 'round';
    for (const c of s) { const q = GLYPH[c] || GLYPH[' ']; g.lineWidth = half * 2 * size * (q.t || 1); q.s.forEach(p => { g.beginPath(); p.forEach((o, k) => { const X = x + o[0] * size, Y = cy - (o[1] - .5) * size; k ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); }); x += (q.w + GAP) * size; }
  }
  CH.write = function (side, lines, o) {
    o = o || {}; const g = scrCtx, x0 = side < 0 ? 0 : SW, n = (lines = [].concat(lines || []).map(String)).length, y0 = 64, rowH = Math.min(150, (SH - 104) / Math.max(1, n)); if (!g) return;
    g.save(); g.beginPath(); g.rect(x0, 0, SW, SH); g.clip(); g.fillStyle = '#000'; g.fillRect(x0, 0, SW, SH); g.translate(x0, 0); g.textAlign = 'center'; g.textBaseline = 'middle';
    const cols = o.colors || [side < 0 ? CYAN : MAG, GOLD, LIME, ICE];
    lines.forEach((s, k) => {
      const cl = o.color || cols[k % cols.length], col = css(cl), lite = css(cl.map(x => mix(x, 1, .34))), m = /^(\D*?)\s*([×xX+\-]?[\d,.]+[萬KM]?)$/.exec(s), y = y0 + rowH * (k + .5) + (SH - 104 - rowH * n) / 2;
      g.shadowColor = col; g.shadowBlur = 18; g.fillStyle = g.strokeStyle = col;
      const text = (q, cy, z) => { g.font = '900 ' + z + 'px ' + SANS; const w = g.measureText(q).width; if (w > SW - 40) g.font = '900 ' + z * (SW - 40) / w + 'px ' + SANS; g.fillText(q, SW / 2, cy); };
      const num = (q, cy, z) => { q = q.replace(/^[xX]/, '×'); z = Math.min(z, (SW - 46) / (textW(q) + .24)); digits(g, q, SW / 2, cy, z, .10); g.shadowBlur = 0; g.strokeStyle = lite; digits(g, q, SW / 2, cy, z, .050); };
      if (m && m[1]) { text(m[1], y - rowH * .24, Math.min(40, rowH * .30)); num(m[2], y + rowH * .18, Math.min(62, rowH * .40)); } else if (m) num(m[2], y, Math.min(78, rowH * .52)); else text(s, y, Math.min(54, rowH * .44));
    });
    g.restore(); scrTex.needsUpdate = true; BU.uScr.value[side < 0 ? 'x' : 'y'] = o.now ? 1.2 : 0;
  };
  CH.clear = side => CH.write(side, [], { now: true });

  /* ---------- 造型 ---------- */
  function boardGeo() {
    const P = new Pile(), rd = 225.5 * MM, n = 56;
    // 靶面：中心一點加兩圈（圈越多，震動時越平順；其實是平的）
    const c = P.v([0, 0, 0], [0, 0, 1], [0, 1, 0, 0]), ring = (r, z, nx, nz, kind, ao) => { const b = P.p.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * TAU, s = Math.sin(a), q = Math.cos(a); P.v([s * r, q * r, z], unit([s * nx, q * nx, nz]), [kind, ao, a, 0]); } return b; };
    const join = (a, b) => { for (let i = 0; i < n; i++) P.i.push(a + i, b + i, b + i + 1, a + i, b + i + 1, a + i + 1); };
    const r0 = ring(219 * MM, 0, 0, 1, 0, 1); for (let i = 0; i < n; i++) P.tri(c, r0 + i + 1, r0 + i); const tri = P.i; for (let i = tri.length - n * 3; i < tri.length; i += 3) { const x = tri[i + 1]; tri[i + 1] = tri[i + 2]; tri[i + 2] = x; }
    join(ring(219 * MM, 0, .3, 1, 1, 1), ring(rd - .004, -.006, 1, 1, 1, 1)); join(ring(rd - .004, -.006, 1, 1, 1, 1), ring(rd, -.024, 1, .1, 1, .9)); join(ring(rd, -.024, 1, 0, 1, .9), ring(rd, -.16, 1, 0, 1, .35));
    // LED 燈環：霧面燈罩（半圓截面）＋後面的金屬座
    const tr = .024; P.surf(72, 5, (u, v) => { const a = u * TAU, q = mix(-.15, Math.PI + .15, v), e = [Math.sin(a), Math.cos(a)], cr = -Math.cos(q), cz = Math.sin(q); return { p: [e[0] * (RL + cr * tr), e[1] * (RL + cr * tr), .046 + cz * tr], n: [e[0] * cr, e[1] * cr, cz], k: [2, 1, a, v] }; }, true);
    const prof = [[-.030, .010], [-.030, .040], [-.024, .046], [.024, .046], [.030, .040], [.034, -.02], [.034, -.15]];
    for (let q = 0; q < prof.length - 1; q++) { const A = prof[q], b = prof[q + 1], N = unit([-(b[1] - A[1]) * -1, 0, (b[0] - A[0])]), nn = [(A[1] - b[1]) * (q < 2 ? 1 : -1) * (q < 2 ? -1 : 1), b[0] - A[0]]; const nx = q < 2 ? -Math.abs(b[1] - A[1]) : Math.abs(A[1] - b[1]) * (q > 2 ? 1 : 0), nz = Math.abs(b[0] - A[0]); join(ring(RL + A[0], A[1], nx || 0, nz || .001, 3, .9), ring(RL + b[0], b[1], nx || 0, nz || .001, 3, q === 5 ? .4 : .9)); }
    P.surf(n, 1, (u, v) => { const a = u * TAU; return { p: [Math.sin(a) * (RL - .030), Math.cos(a) * (RL - .030), mix(-.15, .010, v)], n: [-Math.sin(a), -Math.cos(a), 0], k: [3, mix(.25, .8, v), a, v] }; });
    // 櫃子：內襯、外框線板、外側
    const I = .755, O = .865, zb = -.155; P.face([[-I, -I, zb], [I, -I, zb], [I, I, zb], [-I, I, zb]], 4, .8, [[-I, -I], [I, -I], [I, I], [-I, I]]);
    const sq = s => [[-s, -s], [s, -s], [s, s], [-s, s]]; P.mould(sq(I), [[0, zb], [0, .030], [.010, .050], [.024, .056], [.036, .046], [.046, .046], [.056, .060], [.084, .066], [.102, .058], [O - I, .036], [O - I, -.29]], 5, .95);
    P.mould(sq(I + .041), [[-.004, .047], [.004, .047]], 10, 1);           // 線板凹槽裡一條細霓虹
    // 底下的托架：一條線板
    P.face([[-O - .03, -O - .035, .085], [O + .03, -O - .035, .085], [O + .03, -O, .085], [-O - .03, -O, .085]], 5, .9, [[0, 0], [1.8, 0], [1.8, .04], [0, .04]]); P.face([[-O - .03, -O, .085], [O + .03, -O, .085], [O + .03, -O, -.28], [-O - .03, -O, -.28]], 5, .8, [[0, .1], [1.8, .1], [1.8, .4], [0, .4]]); P.face([[-O - .03, -O - .035, -.28], [O + .03, -O - .035, -.28], [O + .03, -O - .035, .085], [-O - .03, -O - .035, .085]], 5, .4, [[0, .5], [1.8, .5], [1.8, .8], [0, .8]]);
    // 冠頂：中間高、兩肩捲下來
    const top = x => { const q = Math.abs(x) / .9; return O + .035 + .175 * (1 - smooth(.10, .95, q)) + .030 * Math.exp(-Math.pow(q / .10, 2)) + .018 * Math.exp(-Math.pow((q - .90) / .06, 2)); };
    // 沿著弧線挑點：彎的地方密、直的地方疏，誤差不到 1.5 公釐
    const pick = (fn, a, b, tol) => { const N = 240, X = [], E = 1e-9; for (let i = 0; i <= N; i++) X.push(mix(a, b, i / N)); const keep = new Set([0, N]), cut = (i, j) => { let w = tol, k = -1; for (let q = i + 1; q < j; q++) { const t = (q - i) / (j - i + E), d = Math.abs(fn(X[q]) - mix(fn(X[i]), fn(X[j]), t)); if (d > w) { w = d; k = q; } } if (k > 0) { keep.add(k); cut(i, k); cut(k, j); } }; const m = N / 2; keep.add(m); cut(0, m); cut(m, N); return [...keep].sort((p, q) => p - q).map(i => X[i]); };
    const TX = pick(top, -.9, .9, .0015), nx = TX.length - 1, tx = u => TX[Math.min(nx, Math.round(u * nx))];
    P.surf(nx, 1, (u, v) => { const x = tx(u), t = top(x); return { p: [x, mix(O, t, v), .040], n: [0, 0, 1], k: [6, 1, x, (mix(O, t, v) - O) / .23] }; });
    P.surf(nx, 3, (u, v) => { const x = tx(u), t = top(x), e = .004, s = (top(x + e) - top(x - e)) / (2 * e), N = unit([-s, 1, 0]), q = [[0, .040], [.004, .058], [.018, .060], [.022, -.12]][Math.round(v * 3)]; return { p: [x + N[0] * q[0], t + N[1] * q[0], q[1]], n: v < .5 ? unit([N[0] * .3, N[1] * .3, 1]) : [N[0], N[1], .15], k: [5, 1, x, .3 + v * .1] }; });
    // 角落的兩個圓形小螢幕：左上 = 紅心、右上 = 綠心
    BADGE.forEach((b, i) => { const R = .108, bz = .002; P.surf(24, 1, (u, v) => { const a = u * TAU, r = v * R; return { p: [b[0] + Math.sin(a) * r, b[1] + Math.cos(a) * r, bz], n: [0, 0, 1], k: [7 + i * .1, 1, Math.sin(a) * v, Math.cos(a) * v] }; }, true); P.surf(24, 4, (u, v) => { const a = u * TAU, q = [[R, bz], [R + .004, bz + .012], [R + .012, bz + .015], [R + .019, bz + .006], [R + .020, -.15]][Math.round(v * 4)], m = [[-1, .3], [-.5, 1], [.4, 1], [1, .5], [1, 0]][Math.round(v * 4)]; return { p: [b[0] + Math.sin(a) * q[0], b[1] + Math.cos(a) * q[0], q[1]], n: unit([Math.sin(a) * m[0], Math.cos(a) * m[0], m[1]]), k: [8, 1, a, v] }; }, true); });
    // 兩扇門：外緣往前開一點；上緣是 S 形弧線，鑲 LED 螢幕
    [-1, 1].forEach(s => {
      const W = .625, y0 = -.80, M = new T.Matrix4().makeRotationY(-s * .20).setPosition(s * (O + .012), 0, .030), at = (x, y, z) => { V1.set(s * x, y, z).applyMatrix4(M); return [V1.x, V1.y, V1.z]; }, nr = (x, y, z) => { V1.set(s * x, y, z).transformDirection(M); return [V1.x, V1.y, V1.z]; }, fl = s < 0;
      const tp = x => { const q = clamp(x / W, 0, 1); return .835 - .235 * smooth(.12, .92, q) - .02 * Math.sin(q * 6.28); }, sx0 = .062, sx1 = W - .062, sy0 = y0 + .075, sy1 = .525;
      const quad = (x0, x1, a, b, nn) => P.surf(nn || 1, 1, (u, v) => { const x = mix(x0, x1, u), y = mix(typeof a === 'function' ? a(x) : a, typeof b === 'function' ? b(x) : b, v); return { p: at(x, y, .0), n: nr(0, 0, 1), k: [5, .9, y, x + 3 * (s + 2)] }; }, fl);
      quad(0, W, y0, sy0); quad(0, sx0, sy0, sy1); quad(sx1, W, sy0, sy1); quad(0, W, sy1, tp, 8);
      const edge = [[0, 0], [.004, .014], [.016, .016], [.020, .004], [.020, -.045]];      // 門邊的圓線：下、外、上
      const path = [[0, y0, 0, -1], [W, y0, 0, -1], [W, y0, 1, 0], [W, tp(W), 1, 0]]; for (let q = 0; q <= 8; q++) { const x = W * (1 - q / 8), e = .003, d = (tp(x + e) - tp(x - e)) / (2 * e), N = unit([-d, 1, 0]); path.push([x, tp(x), N[0], N[1]]); }
      for (let q = 0; q < path.length - 1; q++) { if (path[q][0] === path[q + 1][0] && path[q][1] === path[q + 1][1]) continue; P.surf(1, 4, (u, v) => { const A = path[q], b = path[q + 1], e = edge[Math.round(v * 4)], nx = mix(A[2], b[2], u), ny = mix(A[3], b[3], u), m = [[.0, 1], [-.4, 1], [.4, 1], [1, .5], [1, 0]][Math.round(v * 4)]; return { p: at(mix(A[0], b[0], u) + nx * e[0], mix(A[1], b[1], u) + ny * e[0], e[1]), n: nr(...unit([nx * m[0], ny * m[0], m[1]])), k: [5, .95, mix(A[1], b[1], u) + mix(A[0], b[0], u), e[0] * 3 + 7] }; }, !fl); }
      P.face(fl ? [at(sx1, sy0, -.006), at(sx0, sy0, -.006), at(sx0, sy1, -.006), at(sx1, sy1, -.006)] : [at(sx0, sy0, -.006), at(sx1, sy0, -.006), at(sx1, sy1, -.006), at(sx0, sy1, -.006)], 9 + (s > 0 ? .1 : 0), 1, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      const cs = fl ? [[-sx1, sy0], [-sx0, sy0], [-sx0, sy1], [-sx1, sy1]] : [[sx0, sy0], [sx1, sy0], [sx1, sy1], [sx0, sy1]]; P.mould(cs, [[-.004, -.006], [.0, .010], [.010, .013], [.016, .006], [.020, .0]], 8, .9, M);
      [-.52, .40].forEach(y => P.surf(7, 1, (u, v) => { const a = u * TAU; return { p: [s * (O + .008) + Math.cos(a) * .013, y + mix(-.055, .055, v), .040 + Math.sin(a) * .013], n: [Math.cos(a), 0, Math.sin(a)], k: [8, 1, a, v] }; }, true));
    });
    return P.geo();
  }

  const HEAD = `
uniform sampler2D tAtlas, tScreen; uniform vec4 uSegA[22], uSegB[22], uSegC[22], uHit, uScr, uSh[9]; uniform vec3 uHitC; uniform vec4 uPeek; uniform float uLine; uniform int uShN;
const float W20 = ${f(SEG)}, MM = ${f(MM)};
vec3 kindCol(float k){ return k < 0.5 ? CY * 0.6 : k < 1.5 ? IC : k < 2.5 ? GD : LM; }
/* 小方孔：1 = 孔、0 = 塑膠格子；看不清楚的距離就收成平均值，不會閃 */
float gHF = 1.0;
float holes(vec2 p, float pitch, float px){ gHF = smoothstep(pitch * 0.42, pitch * 0.14, px); vec2 g = abs(fract(p / pitch) - 0.5) * pitch; float d = max(g.x, g.y), a = pitch * 0.335; return mix(0.45, smoothstep(a + px * 0.6 + 0.12, a - px * 0.6 - 0.12, d), smoothstep(pitch * 0.62, pitch * 0.22, px)); }
/* 一條霓虹線：線心、近暈、遠暈。離遠了線比一個像素細，亮度照比例降，不會斷斷續續 */
vec3 tube(float d, float w, float px, vec3 col, float k){ float core = clamp((w - d) / max(px, 0.05) + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / max(px, 0.05)); return k * (core * (col * 1.5 + 0.16) + col * (exp(-d * d / 5.0) * 0.30 + exp(-d / 6.0) * 0.075)); }
/* 電流：貼著線的細光 */
vec3 spark(float d, float px, vec3 col, float k){ float core = clamp((0.62 - d) / max(px, 0.05) + 0.5, 0.0, 1.0); return k * (core * (col * 1.3 + 0.25) + col * exp(-d * d / 2.2) * 0.55 + col * exp(-d * d / 14.0) * 0.16); }
/* 沿著線跑的電流：離命中點「走線的距離」（先沿著圈、再沿著輻射線），每條線快慢不一樣，所以不是一個圓 */
float surge(float path, float id){ float x = uHit.z * (760.0 + 520.0 * h1(id)) - path - 40.0 * h1(id + 7.0); return x < 0.0 ? 0.0 : uHit.w * smoothstep(0.0, 34.0, x) * (exp(-x / 34.0) * 3.4 + exp(-x / 130.0) * 0.55) * smoothstep(2.0, 0.7, uHit.z) * (0.72 + 0.28 * h1(floor(uT * 40.0) + id)); }
/* 過載時亂竄的電弧 */
float arcs(vec2 m, float r, float a){ float s = 0.0; for (int j = 0; j < 4; j++) { float q = float(j), tk = floor(uT * (9.0 + q * 2.3)) + q * 17.0, a0 = h1(tk) * 6.2832; float wob = (nz(vec2(r * 0.0042 + h1(tk + 3.0), tk * 0.137)) - 0.5) * 1.5 + (nz(vec2(r * 0.016, tk * 0.31)) - 0.5) * 0.42, da = a - a0 - wob * smoothstep(0.0, 60.0, r); da = (fract(da / 6.2832 + 0.5) - 0.5) * 6.2832; float d = abs(da) * r; s += (exp(-d * d / 2.6) * 2.4 + 2.6 / (d + 3.0)) * step(h1(tk + 5.0) * 150.0, r) * step(r, 60.0 + h1(tk + 9.0) * 190.0) * step(0.35, h1(tk + 11.0)); } return s; }
float field(vec2 uv, vec2 cell, float w){ vec2 q = clamp(uv, vec2(0.01), vec2(0.99)); float v = texture2D(tAtlas, (cell + q * w) / 1024.0).r; vec2 o = max(abs(uv - 0.5) - 0.49, 0.0); return v * step(o.x + o.y, 0.0); }
/* LED 字：v = 距離場、sw = 一個像素等於距離場的多少 */
vec3 led(float v, float sw, vec3 col, float dotk){ float body = smoothstep(0.5 - sw, 0.5 + sw, v), core = smoothstep(0.52, 0.66, v), h = clamp(v * 2.0, 0.0, 1.0); return (col * 1.25 + vec3(0.42) * core) * body * dotk + col * (h * h * h * 0.30 * (1.0 - body)); }
vec3 kindBack(float k){ return k < 1.5 ? vec3(0.004, 0.050, 0.105) : k < 2.5 ? vec3(0.150, 0.046, 0.004) : vec3(0.018, 0.105, 0.006); }
void prize(int i, vec2 loc, float px, float hole, float along, inout vec3 e, inout float text){
  vec4 A = uSegA[i], S = uSegB[i], C = uSegC[i]; if (A.x <= 0.0 || S.x < 0.5) return;
  float on = 1.0 - A.z, t = A.x, y = 1.0 - t * 1.25;                          // 通電：先亂閃，再由上往下（沿著格子）刷出來
  float fl = 1.0, seen = 1.0, band = 0.0; if (t < 1.0) { fl = t < 0.999 ? step(0.32, h1(floor(uT * 26.0) + S.w * 91.0)) * 0.7 + 0.3 : 1.0; seen = smoothstep(y - 0.02, y + 0.02, along - h2(floor(loc / 5.2) + S.w * 37.0) * 0.24 + 0.12); band = exp(-(along - y) * (along - y) * 81.0) * smoothstep(0.0, 0.1, t); }
  vec2 d = loc - C.xy; vec2 uv = vec2(d.x * C.z - d.y * C.w, d.x * C.w + d.y * C.z) + 0.5; float s = length(C.zw) * 160.0;     // s = 一公釐等於圖集幾格
  float v = field(uv, vec2(mod(float(i), 6.0), floor(float(i) / 6.0)) * 160.0, 160.0), sw = clamp(px * s / ${f(RANGE * 2)} * 0.75, 0.012, 0.2);
  float me = step(abs(float(i) - uPeek.x), 0.5), nw = me * uPeek.w, ed = uPeek.y + 0.016 * (h1(floor(uv.y * 30.0) + floor(uT * 15.0) * 3.0) - 0.5), open = mix(1.0, smoothstep(ed - 0.006, ed + 0.006, uv.x), me), show = open * mix(1.0 - uPeek.z, 1.0, me);
  if (uPeek.z + nw > 0.001) {                                              // 熄燈的格子剩下雜訊；正在瞇的那一格，雜訊的邊緣有一條亮線，往左退
    float sn = h2(floor(loc / 2.55) + floor(uT * 17.0) * vec2(7.13, 3.31)); e += vec3(0.30, 0.42, 0.55) * sn * sn * (0.3 + 0.9 * hole) * mix(0.045 * uPeek.z, 0.16 * (1.0 - open), me) * on;
    e += vec3(1.0, 0.90, 0.66) * nw * exp(-abs(uv.x - ed) * 95.0) * smoothstep(0.62, 0.44, abs(uv.y - 0.5)) * step(ed, 1.0) * 1.1 * (0.6 + 0.6 * hole); }
  vec3 col = mix(kindCol(S.x), vec3(1.0, 0.93, 0.80), nw), lit = mix(kindBack(S.x), vec3(0.040, 0.044, 0.056), nw) * (0.75 + 0.5 * hole);
  float up = 1.0 + 1.1 * A.y * (0.75 + 0.25 * sin(uT * 7.0)) + 2.2 * A.w * A.w;
  e += (lit * up * seen * fl + led(v, sw, col, mix(0.80, 1.14, hole)) * seen * fl * (1.0 + 0.7 * A.w)) * mix(0.045, 1.0, on) * show + col * band * (0.5 + 0.7 * hole) * on * show;
  text = v * seen * on * show;
}`;
  const FACE = `
  vec2 m = vLp.xy / MM; float r = length(m), px = 0.7 * length(vec2(length(dFdx(m)), length(dFdy(m)))), a = atan(m.x, m.y), ca = floor(a / W20 + 0.5), da = a - ca * W20, id = mod(ca, 20.0), od = mod(id, 2.0); int i = int(id + 0.5);
  float half1 = W20 * 0.5 - abs(da), dl = r * sin(max(half1, 0.0)), side = da > 0.0 ? 1.0 : 0.0, line = mod(id + side + 19.0, 20.0);
  vec4 A = uSegA[i]; vec3 zc = od < 0.5 ? MG : CY, e = vec3(0.0); float zone = r < 6.35 ? 5.0 : r < 15.9 ? 4.0 : r < 99.0 ? 0.0 : r < 107.0 ? 1.0 : r < 162.0 ? 2.0 : r < 170.0 ? 3.0 : 9.0;
  float pw = uPick * (1.0 - 0.62 * uPeek.z), live = uLine * pw * mix(0.16, 1.0, max(A.x, A.w)), on = 1.0 - A.z * 0.9;
  vec2 g = vec2(r * sin(da), r * cos(da)); float hole = holes(zone == 3.0 || zone == 1.0 ? vec2(da * 104.0 * (zone == 3.0 ? 1.6 : 1.0), r) : g, 2.55, px), dw = min(dl, zone == 9.0 ? 99.0 : min(min(abs(r - 99.0), abs(r - 107.0)), min(abs(r - 162.0), abs(r - 170.0))));
  gR = 0.42; gM = 0.0;
  if (r < 170.0) {                                                           // 塑膠分區
    vec3 dark = od < 0.5 ? vec3(0.0050, 0.0062, 0.0105) : vec3(0.0175, 0.0225, 0.0390); c = dark;
    float wall = smoothstep(0.6, 4.5, dw);
    if (zone == 1.0 || zone == 3.0) { c = zc * 0.055 + 0.004; float q = zone == 1.0 ? (r - 103.0) / 4.0 : (r - 166.0) / 4.0, bk = (1.0 - 0.45 * q * q) * (0.55 + 0.45 * smoothstep(W20 * 0.5, 0.0, abs(da))); e += zc * bk * mix(0.55, 1.15, hole) * (0.05 + 0.42 * live) * on; }
    else if (zone >= 4.0) { zc = zone > 4.5 ? MG : CY; if (zone < 4.5) hole = holes(m, 2.55, px); else hole = holes(m, 2.2, px); c = zc * 0.05; on = 1.0 - uSegA[zone > 4.5 ? 20 : 21].z * 0.9; e += zc * mix(0.6, 1.15, hole) * (0.14 + 0.42 * live) * on * (0.7 + 0.3 * wall); }
    else { e += (od < 0.5 ? vec3(0.012, 0.003, 0.022) : vec3(0.002, 0.012, 0.024)) * live * wall * (0.5 + hole); }
    c *= mix(1.25, 0.35, hole); gH = -0.0022 * hole * gHF; gO = mix(0.75, 1.0, wall);
    float text = 0.0; if (zone == 2.0) { prize(i, m, px, hole, (r - 107.0) / 55.0, e, text); if (abs(float(i) - uPeek.x) < 0.5) e += vec3(1.0, 0.93, 0.80) * uPeek.w * (0.62 * exp(-dw * 0.62) + 0.012) * (0.5 + 0.6 * hole); }
    // 命中與常亮：只亮那一小塊
    vec4 Bq = zone > 3.5 ? uSegB[zone > 4.5 ? 20 : 21] : uSegB[i], Aq = zone > 3.5 ? uSegA[zone > 4.5 ? 20 : 21] : A; vec3 hc = Bq.x < 0.5 ? zc : kindCol(Bq.x);
    float inner = 0.55 + 0.45 * wall, fl = Aq.w * Aq.w * (0.8 + 0.2 * sin(uT * 55.0));
    if (abs(Bq.z - zone) < 0.5) e += (hc * 1.15 + 0.10 * fl) * fl * inner * mix(0.62, 1.2, hole) * (1.0 - 0.75 * smoothstep(0.35, 0.6, text)); else if (zone < 3.5) e += hc * fl * 0.10 * hole;
    if (abs(Bq.y - zone) < 0.5) e += hc * Aq.y * (0.34 + 0.10 * sin(uT * 6.0)) * inner * mix(0.6, 1.2, hole) * (1.0 - 0.6 * smoothstep(0.35, 0.6, text));
    // 插著的飛鏢擋住的影子
    float sh = 1.0; for (int j = 0; j < 9; j++) { if (j >= uShN) break; vec4 q = uSh[j]; vec2 ab = q.zw - q.xy, ap = m - q.xy; float u = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0), dd = length(ap - ab * u); sh *= 1.0 - 0.75 * smoothstep(3.0 + 9.0 * u, 0.6, dd) * (1.0 - 0.8 * u); } e *= sh; gO *= sh;
  } else if (r < 174.6) { c = vec3(0.20, 0.21, 0.24); gM = 0.9; gR = 0.30; gH = 0.004 * smoothstep(2.3, 0.6, abs(r - 172.3)); }
  else if (r < 187.0) { float n2 = 96.0; vec2 pol = vec2(a * 181.0, r); hole = holes(pol, 3.0, px); c = vec3(0.060, 0.064, 0.080) * mix(1.5, 0.12, hole); gH = -0.0025 * hole * gHF; gR = 0.5; }
  else {                                                                     // 數字圈：亮面黑壓克力
    c = vec3(0.0055, 0.0065, 0.0095); gR = 0.34; gH = 0.003 * smoothstep(187.6, 188.6, r);
    vec2 cc = vec2(sin(ca * W20), cos(ca * W20)) * 202.0, uv = (m - cc) / 37.0 + 0.5; float v = field(uv, vec2(mod(id, 10.0) * 100.0, 640.0 + floor(id / 10.0) * 100.0), 100.0), sw = clamp(px * 0.06 * 0.75, 0.014, 0.2);
    vec3 nc = mix(IC, zc, 0.28); float k = (0.26 + 0.60 * live) * (1.0 + 1.6 * A.w + 0.8 * A.y) * mix(0.28, 1.0, on); float body = smoothstep(0.5 - sw, 0.5 + sw, v), h = clamp(v * 2.0, 0.0, 1.0); e += k * ((nc * 1.05 + 0.16) * body + nc * h * h * h * 0.26 * (1.0 - body));
    float tick = abs(half1) * 188.5; e += nc * 0.5 * live * smoothstep(0.55 + px * 0.5, 0.25 - px * 0.2, abs(tick)) * smoothstep(1.6, 1.0, abs(r - 189.6));
  }
  // 蛛網框：凸起的黑色金屬條，中間嵌一條霓虹
  float rk = abs(r - 99.0), rn = 1.0; if (abs(r - 107.0) < rk) { rk = abs(r - 107.0); rn = 2.0; } if (abs(r - 162.0) < rk) { rk = abs(r - 162.0); rn = 3.0; } if (abs(r - 172.3) < rk) { rk = abs(r - 172.3); rn = 4.0; } if (abs(r - 15.9) < rk) { rk = abs(r - 15.9); rn = 5.0; } if (abs(r - 6.35) < rk) { rk = abs(r - 6.35); rn = 6.0; }
  float rad = r > 15.9 && r < 174.0 ? dl : 99.0, bar = min(rad, rk);
  if (r < 174.0) { float q = smoothstep(1.15 + px * 0.5, 0.75 - px * 0.3, bar); c = mix(c, vec3(0.055, 0.060, 0.075), q); gM = max(gM, q * 0.85); gR = mix(gR, 0.34, q); gH = max(gH, mix(gH, 0.0035 * smoothstep(1.2, 0.35, bar), q)); e *= 1.0 - 0.8 * q; }
    
  float ss = smoothstep(-0.8, 0.8, m.x / max(r, 0.01)); vec3 lc = mix(CY, MG, ss), rc = rn < 4.5 ? mix(MG, CY, ss) : MG; float base = 0.13 * min(pw, 1.0) + 0.46 * live;
  if (rad < 24.0) e += tube(rad, 0.34, px, lc, base * mix(1.0, 0.45, A.z));
  if (r < 190.0) { float cw = rn == 4.0 ? 0.75 : 0.34; e += tube(rk, cw, px, rc, base * (rn == 4.0 ? 1.5 : 0.9)); }
  if (r > 187.0) e += tube(abs(r - 216.6), 0.45, px, lc, base * 0.7);
  if (uHit.w > 0.0) { float back = abs((fract((ca * W20 + da - uHit.x) / 6.2832 + 0.5) - 0.5) * 6.2832), spoke = abs((fract(((ca + (da < 0.0 ? -0.5 : 0.5)) * W20 - uHit.x) / 6.2832 + 0.5) - 0.5) * 6.2832), path = abs(r - uHit.y) + back * max(r, 24.0), pathS = abs(r - uHit.y) + spoke * max(r, 24.0); if (rad < 14.0) e += spark(rad, px, uHitC, surge(pathS, line) * smoothstep(12.0, 60.0, r)); if (rk < 14.0 && r < 190.0) e += spark(rk, px, uHitC, surge(path, rn + 31.0)); }
  if (uBurst > 0.0) { float ov = uBurst * (0.6 + 1.8 * step(0.45, h1(floor(uT * 22.0) + line * 3.0))); if (rad < 14.0) e += spark(rad, px, lc, ov * smoothstep(6.0, 50.0, r)); if (rk < 14.0 && r < 190.0) e += spark(rk, px, rc, ov * 0.8); }
  if (uBurst > 0.0) { float s = arcs(m, r, a) * uBurst; e += s * mix(CY, vec3(0.8, 0.9, 1.0), 0.45) + GD * exp(-r / (10.0 + 20.0 * uBurst)) * uBurst * 2.0; float k2 = h1(id * 3.1 + floor(uT * 13.0)); if (zone < 3.5) e += kindCol(floor(k2 * 3.0) + 1.0) * step(0.55, k2) * uBurst * 0.22 * (0.5 + hole); }
  gE = e;`;
  const WOOD = `
  { vec2 w = vK.zw; float g1 = nz(vec2(w.x * 0.16 + w.y * 0.9, w.y * 1.35 + 0.31)), g2 = nz(vec2(w.x * 0.55, w.y * 7.5)), rings = 0.5 + 0.5 * sin((w.y * 46.0 + g1 * 15.0) + nz(w * vec2(0.3, 1.1)) * 5.0), pore = smoothstep(0.60, 0.86, nz(vec2(w.x * 1.3, w.y * 21.0)));
    c = mix(${lin(0x170a07)}, ${lin(0x3e1c10)}, 0.25 + 0.45 * rings + 0.35 * (g2 - 0.5)); c *= 1.0 - 0.55 * pore; gR = 0.62 + 0.20 * g2 + 0.15 * pore; gH = -0.0009 * pore + 0.0006 * rings; gO = vK.y; }`;
/* 分成兩份著色器（一個網格、兩組面）：自己會發光的（靶面、燈環、圓螢幕、門上的螢幕）不查霓虹也不查光球圖；木頭與金屬才查。合成一份會因為太大而慢一倍 */
  const SURF_LED = `
  float kd = floor(vK.x + 0.001);
  if (kd < 0.5) {${FACE}
  } else if (kd < 1.5) { c = vec3(0.010, 0.011, 0.014); gR = 0.38; gO = vK.y; gH = 0.0; }
  else if (kd < 2.5) {                                                       // LED 燈環：60 顆燈在霧面燈罩後面
    float s = vK.z / 6.28318 * 60.0, id = floor(s), q = abs(fract(s) - 0.5), v = sin(vK.w * 3.14159), pw = length(vec2(dFdx(s), dFdy(s)));
    float hot = mix(0.62, exp(-q * q * 14.0), smoothstep(1.2, 0.4, pw)), e1 = sin(vK.z), run = 0.0;
    float off = 0.0; if (uRingP.x > 0.001 && uRingP.x < 0.999) { float h = uRingP.x * 60.0 / 0.97, full = smoothstep(h + 1.0, h, id); run = full * 0.45 + exp(-abs(id - h) * 0.55) * 1.6; if (uRingP.y > 0.5) { off = 0.80 * (1.0 - full); run *= 1.35; } }
    if (uHit.w > 0.0) { float d = abs((fract((vK.z - uHit.x) / 6.2832 + 0.5) - 0.5) * 6.2832) * 235.0 + 60.0; run += surge(d, 3.0) * 1.3; }
    if (uBurst > 0.0) run += uBurst * 2.0 * step(0.5, h1(id + floor(uT * 24.0) * 7.0));
    vec3 tint = ringTint(e1); c = vec3(0.10); gR = 0.45; gE = (tint * (0.22 + 0.80 * hot) + 0.10 * uPick * hot * hot * hot) * (0.45 + 0.65 * v * v) * (0.80 + 0.20 * sin(vK.z * 3.0 - uT * 1.7)) * (1.0 - off) * (1.0 - 0.72 * uPeek.z) + tint * run * hot; }
  else if (kd < 7.5) {                                                       // 圓形小螢幕：紅心、綠心的獎項
    int i = fract(vK.x) > 0.05 ? 21 : 20; vec2 p = vK.zw * 36.7; float rr = length(vK.zw), px = 0.7 * length(vec2(length(dFdx(p)), length(dFdy(p)))), hole = holes(p, 1.5, px), text = 0.0; c = vec3(0.004, 0.005, 0.008); gR = 0.2; vec3 e = vec3(0.0), zc = i == 20 ? MG : CY;
    prize(i, p, px, hole, 0.5 + 0.5 * vK.w, e, text); float on = (0.25 + 0.75 * uPick) * mix(1.0, 0.25, uSegA[i].z) * (1.0 - 0.75 * uPeek.z * step(0.5, abs(float(i) - uPeek.x))), d = abs(rr - 0.86) * 36.7; e += tube(d, 0.8, px, zc, on * (0.7 + uSegA[i].w * 1.6)); d = abs(rr - 0.74) * 36.7; e += zc * 0.10 * on * smoothstep(0.75, 0.2, rr) * hole; if (i == 20) e += tube(d, 0.4, px, zc, on * 0.4); gE = e; }
  else {                                                       // 門上的 LED 螢幕
    float s = fract(vK.x) > 0.05 ? 1.0 : 0.0, k = s < 0.5 ? uScr.x : uScr.y; vec2 uv = vK.zw, q = vec2((s + uv.x) * 0.5, uv.y), gp = uv * vec2(80.0, 205.0); float pw = max(fwidth(gp.x), fwidth(gp.y)); vec2 gl = abs(fract(gp) - 0.5); float dotk = mix(1.0, 1.75 * smoothstep(0.56, 0.26, length(gl)), smoothstep(0.8, 0.3, pw));
    vec3 tx = texture2D(tScreen, pw < 0.5 ? mix(q, (floor(gp) + 0.5) / vec2(80.0, 205.0) * vec2(0.5, 1.0) + vec2(s * 0.5, 0.0), 0.0) : q).rgb; float line = 1.0 - k * 1.05, seen = smoothstep(line - 0.01, line + 0.01, uv.y), scan = k < 1.15 ? exp(-abs(uv.y - line) * 46.0) : 0.0; vec3 zc = s < 0.5 ? CY : MG;
    float fr = max(abs(uv.x - 0.5) * 0.5 - 0.225, (abs(uv.y - 0.5) - 0.478) * 1.25), glow = exp(-abs(fr) * 160.0) * 0.6 + smoothstep(0.0022 + fwidth(fr), 0.0008, abs(fr)) * 0.9;
    c = vec3(0.004, 0.005, 0.008); gR = 0.24; float pk = (0.35 + 0.65 * uPick) * (1.0 - 0.985 * uPeek.z); gE = ((tx * tx * 1.7 + tx * 0.25) * seen * (0.93 + 0.07 * sin(uv.y * 40.0 - uT * 5.0)) + zc * (scan * 0.9 + glow * 0.55) + zc * 0.018 * (0.6 + 0.8 * uv.y)) * dotk * pk; }
`;
  const SURF_BOX = `
  float kd = floor(vK.x + 0.001);
  if (kd < 3.5) { c = vec3(0.045, 0.048, 0.058); gM = 0.85; gR = 0.34; gO = vK.y; }
  else if (kd < 4.5) {                                                       // 內襯：黑色吸音板，直條溝
    float x = vK.z * 17.0, w = fract(x), pw = fwidth(x), gv = smoothstep(0.10 + pw, 0.02, min(w, 1.0 - w)) * smoothstep(0.7, 0.2, pw); c = vec3(0.020, 0.021, 0.027) * (0.8 + 0.4 * nz(vK.zw * 1.7)); gR = 0.72; gO = (1.0 - 0.75 * gv) * smoothstep(0.775, 0.66, max(abs(vK.z), abs(vK.w))); gH = -0.004 * gv; }
  else if (kd < 5.5) {${WOOD}
  } else if (kd < 6.5) {${WOOD}
    vec2 q = vec2(abs(vK.z) / 0.84 * 512.0, clamp(vK.w, 0.0, 1.0) * 160.0); float v = q.x < 511.0 ? texture2D(tAtlas, vec2(q.x + 0.5, 848.5 + q.y) / 1024.0).r : 0.0, h = smoothstep(0.30, 0.72, v); gH += 0.013 * h; gO = mix(0.35 + 0.35 * smoothstep(0.42, 0.12, v), 1.0, smoothstep(0.36, 0.56, v)); c *= mix(0.75, 1.35, h); gR = mix(gR, 0.28, h); }
  else if (kd < 8.5) { c = vec3(0.075, 0.080, 0.095); gM = 0.92; gR = 0.30 + 0.12 * nz(vLp.xy * 3.0); gO = vK.y; }
  else { c = vec3(0.02); gR = 0.4; gE = ringTint(vLp.x / 0.8) * 0.55; }`;

  /* 空氣裡的光暈：一片加色的圓片，只在靶前面；燈環的柔光、命中那一塊的爆亮、過載時往外衝的光束 */
  const AIR_V = `varying vec2 q; uniform vec3 uJolt; uniform vec4 uHit; uniform float uBurst; varying float vOut; void main(){ q = position.xy; float r = length(q), big = uBurst > 0.0 ? 1.0 : 0.0, r2 = clamp(r, big > 0.0 || uHit.w > 0.0 ? 0.0 : 0.44, big > 0.0 ? 1.55 : 1.08); vOut = big > 0.0 ? 1.55 : 1.08; q *= r2 / max(r, 1e-4); r = r2; gl_Position = projectionMatrix * modelViewMatrix * vec4(vec3(q, position.z) + uJolt * 0.35 + vec3(0.0, 0.0, 0.16 * smoothstep(0.80, 1.30, r)), 1.0); }`, AIR_F = GL + `
uniform vec4 uHit; uniform vec3 uHitC; varying vec2 q; varying float vOut;
void main(){
  float r = length(q), a = atan(q.x, q.y), d = abs(r - 0.722), ed = smoothstep(vOut, vOut > 1.2 ? 0.9 : 0.78, r) * (uHit.w > 0.0 || uBurst > 0.0 ? 1.0 : smoothstep(0.44, 0.60, r)); vec3 c = ringTint(q.x / max(r, 1e-3)) * (exp(-d * d * 260.0) * 0.050 + exp(-d * 9.0) * 0.055) * (r < 0.722 ? 0.55 : 1.0);
  if (uHit.w > 0.0) { vec2 h = vec2(sin(uHit.x), cos(uHit.x)) * uHit.y * ${f(MM)}; float k = length(q - h), t = uHit.z; c += uHitC * uHit.w * (exp(-k * k * 150.0) * 0.50 + exp(-k * 7.5) * 0.16) * exp(-t * 3.4) * smoothstep(0.0, 0.03, t); }
  if (uBurst > 0.0) { float n = nz(vec2(a * 0.95, uT * 0.05)) * nz(vec2(a * 2.3 + 0.4, uT * 0.09 + 0.3)), ray = smoothstep(0.24, 0.62, n * 1.7); c += (mix(GD, mix(CY, MG, smoothstep(-0.8, 0.8, sin(a))), smoothstep(0.1, 0.8, r)) * ray * exp(-r * 1.5) * mix(0.34, 1.15, smoothstep(0.35, 0.80, r)) + GD * exp(-r * 7.0) * 0.45) * uBurst; }
  gl_FragColor = vec4(c * ed, 1.0);
}`;
  function airInit() {
    const g = new T.RingGeometry(.001, 1.55, 40, 6), m = new T.ShaderMaterial({ uniforms: Object.assign({}, U, { uHit: BU.uHit, uHitC: BU.uHitC, uJolt: BU.uJolt }), vertexShader: AIR_V, fragmentShader: AIR_F, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    air = new T.Mesh(g, m); air.name = 'DartAir'; air.position.set(D.C.x, D.C.y, D.C.z + .085); air.renderOrder = 6; D.root.add(air);
  }

  function boardInit() {
    const cv = document.createElement('canvas'); cv.width = SW * 2; cv.height = SH; scrCtx = cv.getContext('2d', { willReadFrequently: true }); scrTex = new T.CanvasTexture(cv); scrTex.minFilter = T.LinearMipmapLinearFilter; scrTex.anisotropy = 4; U.tScreen.value = scrTex; scrCtx.fillStyle = '#000'; scrCtx.fillRect(0, 0, SW * 2, SH);
    const vt = { u: BU, vhead: 'uniform vec3 uJolt;', vert: 'if (aK.x < 1.5) transformed += uJolt * (1.0 + 0.4 * sin(position.x * 9.0)); else transformed += uJolt * 0.35;', light: { env: .55 } };
    const led = material('board-led', Object.assign({ head: HEAD, surf: SURF_LED, self: 'true', lamp: false }, vt)), box = material('board-box', Object.assign({ head: 'uniform sampler2D tAtlas;', surf: SURF_BOX, bake: 'dartboard', live: 'gO = gK; if (vK.x > 9.5) gE = ringTint(vLp.x / 0.8) * 0.55;' }, vt)), g = boardGeo(), I = g.index.array, K = g.attributes.aK, lit = [], dull = [];
    for (let i = 0; i < I.length; i += 3) { const k = K.getX(I[i]); (k < 2.5 || k > 6.6 && k < 7.5 || k > 8.6 && k < 9.5 ? lit : dull).push(I[i], I[i + 1], I[i + 2]); }
        const part = (ix, mat) => { const m = new Map(), id = [], o = new T.BufferGeometry(); ix.forEach(v => { if (!m.has(v)) m.set(v, m.size); id.push(m.get(v)); }); for (const k in g.attributes) { const a = g.attributes[k], z = a.itemSize, d = new Float32Array(m.size * z); m.forEach((n, v) => { for (let q = 0; q < z; q++) d[n * z + q] = a.array[v * z + q]; }); o.setAttribute(k, new T.BufferAttribute(d, z)); } o.setIndex(id); o.boundingSphere = g.boundingSphere; return new T.Mesh(o, mat); };
    board = part(lit, led); const frame = part(dull, box); frame.name = 'DartBoardFrame'; frame.receiveShadow = frame.castShadow = false; frame.renderOrder = -9; board.add(frame); wear(frame); board.name = 'DartBoard'; board.position.copy(D.C); board.receiveShadow = board.castShadow = false; board.renderOrder = -10; D.root.add(board);      // 最先畫：貼近時整個畫面都是它，後面的酒館就不用算
    B.mesh = board; B.set([], null, null); boardReset(); CH.write(-1, [], { now: true }); CH.write(1, [], { now: true }); airInit();
  }

  /* ==================== 第一人稱的右手 ====================
   * 跟 js/duel.js 的手同一個人（膚色、紫色羊毛袖、銀灰滾邊），另外雕一隻：手指分開、每節都有骨頭，才能捏鏢、也能張開。
   * 模型座標（公尺）：手腕在原點，手指往 -z、手背 +y、小指側 +x、前臂往 +z。
   * 拿法照職業選手的照片：拇指與食指捏在鏢身重心，中指托住前段，無名指、小指自然半彎；手背朝自己、鏢尖朝靶 */
  const RAD = Math.PI / 180, FING = ['idx', 'mid', 'rng', 'pky'], B_FORE = 0, B_HAND = 1, B_F = { idx: 2, mid: 5, rng: 8, pky: 11, thb: 14 }, B_HEM = 17, BONES = 18, HSC = .150 / LEN;      // HSC = 手上的飛鏢（15 公分）是世界裡的幾倍
  const HD = (() => {
    // 每根手指：指根位置、張開幾度（往拇指側為正）、放鬆時各關節彎幾度、三節長度、四個半徑
    const F = { idx: [[-.0265, .0030, -.0880], 7, [10, 13, 8], [.0440, .0255, .0165], [.0110, .0094, .0083, .0072]], mid: [[-.0045, .0055, -.0910], 1, [12, 15, 9], [.0480, .0295, .0172], [.0113, .0097, .0085, .0075]], rng: [[.0163, .0030, -.0855], -6, [15, 17, 10], [.0440, .0275, .0172], [.0105, .0090, .0080, .0070]], pky: [[.0345, -.0030, -.0755], -14, [18, 18, 10], [.0350, .0195, .0155], [.0093, .0079, .0070, .0062]] }, o = { ax: {}, nl: {} };
    for (const n of FING) { const q = F[n], s = q[1] * RAD, ax = new V3(Math.cos(s), 0, -Math.sin(s)); let a = 0, p = q[0].slice(); const j = [[...p, q[4][0]]]; for (let i = 0; i < 3; i++) { a += q[2][i] * RAD; p = [p[0] - Math.sin(s) * Math.cos(a) * q[3][i], p[1] - Math.sin(a) * q[3][i], p[2] - Math.cos(s) * Math.cos(a) * q[3][i]]; j.push([...p, q[4][i + 1]]); } o[n] = j; o.ax[n] = ax; }
    const c = [-.0195, -.0085, -.0230], d0 = new V3(-.66, -.32, -.68).normalize(), d1 = new V3(-.50, -.23, -.835).normalize(), m = c.map((x, i) => x + d0.getComponent(i) * .0465), i1 = m.map((x, i) => x + d1.getComponent(i) * .0335), tp = i1.map((x, i) => x + d1.getComponent(i) * .0215);
    o.thb = [[...c, .0150], [...m, .0122], [...i1, .0103], [...tp, .0088]]; const nl = new V3(-.62, .78, .1); nl.addScaledVector(d1, -nl.dot(d1)).normalize(); o.nl.thb = nl; o.ax.thb = d1.clone().cross(nl).normalize(); return o;
  })();
  const dirOf = (n, i) => new V3(HD[n][i + 1][0] - HD[n][i][0], HD[n][i + 1][1] - HD[n][i][1], HD[n][i + 1][2] - HD[n][i][2]).normalize(), nailN = (n, i) => new V3().crossVectors(HD.ax[n], dirOf(n, i)).normalize();      // 指背朝哪
  function handGeo() {
    const M = new SG.SDF.Model({ fixed: true, cell: .0027, soft: .0036, matSoft: .003, aoScale: .016, aoAmt: .9, dispMax: .003 }), P = SG.SDF.P, H = HD;
    M.bone('fore', null, [0, 0, 0]); ['hand', 'idx1', 'idx2', 'idx3', 'mid1', 'mid2', 'mid3', 'rng1', 'rng2', 'rng3', 'pky1', 'pky2', 'pky3', 'thb1', 'thb2', 'thb3'].forEach(n => M.bone(n, 'fore', [0, 0, 0])); M.mat('s', { color: [.5, .5, .5] });
    const add = (p, bone, k, o) => M.add(p, Object.assign({ bone: bone, mat: 's', k: k }, o)), mv = (p, v, s) => p.slice(0, 3).map((x, i) => x + v.getComponent(i) * s), at = (a, b, t) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t);
    // 手腕：扁的，小指側有一顆突起的尺骨頭
    [-1, 1].forEach(s => add(P.cone([s * .0125, .0005, -.004], [s * .0150, 0, .13], .0168, .0245), 'fore', .012)); add(P.sphere([.0205, .0085, .013], .0085), 'fore', .010);
    // 掌骨扇開、指根那一排微微拱起；掌心的肉、小指側的掌緣（小魚際）
    [['idx', -.0135, .0128], ['mid', -.0045, .0130], ['rng', .0050, .0120], ['pky', .0135, .0106]].forEach(q => { const m = H[q[0]][0]; add(P.cone([q[1], .0010, -.010], [m[0], m[1] - .0030, m[2] + .003], q[2] + .0030, q[2]), 'hand', .010); });
    add(P.cone([-.008, -.0100, -.030], [.004, -.0085, -.074], .0150, .0125), 'hand', .012); add(P.cone([.0195, -.0110, -.018], [.0300, -.0095, -.058], .0140, .0112), 'hand', .011);
    [['idx', 'mid'], ['mid', 'rng'], ['rng', 'pky']].forEach(q => { const a = H[q[0]][0], b = H[q[1]][0]; add(P.sphere([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - .0045, (a[2] + b[2]) / 2 - .006], .0092), 'hand', .008); });      // 指縫的蹼
    // 大魚際：包著拇指掌骨的那一大塊；虎口的皮
    const t0 = H.thb[0], t1 = H.thb[1]; add(P.cone(t0, at(t0, t1, .96), .0168, .0128), 'thb1', .010); add(P.cone([-.0100, -.0110, -.0200], at(t0, t1, .55), .0165, .0145), 'hand', .012); add(P.cone(at(t0, t1, .55), [-.0245, -.0030, -.066], .0105, .0085), 'hand', .012); add(P.cone(at(t0, t1, .80), [-.0270, -.0035, -.0750], .0072, .0062), 'hand', .010);
    const digit = (n, k) => {
      const j = H[n], th = n === 'thb', i0 = th ? 1 : 0;
      for (let i = i0; i < 3; i++) {
        const b = n + (i + 1), a = j[i], c = j[i + 1], q = nailN(n, i).negate(), last = i === 2;
        add(P.cone(a, at(a, c, last ? .86 : 1), a[3] * (i > i0 ? .97 : 1), c[3] * (last ? 1.02 : .96)), b, i > i0 ? k : .006); if (i > i0) add(P.sphere(a, a[3] * 1.045), b, .003);
        if (!last) { add(P.ellipsoid(mv(at(a, c, .52), q, a[3] * .24), [a[3] * .84, a[3] * .84, a[3] * .84]), b, .005); }
        else { add(P.sphere(mv(at(a, c, .66), q, c[3] * .20), c[3] * 1.05), b, .004); add(P.sphere(mv(at(a, c, .97), q, -c[3] * .04), c[3] * .87), b, .004); }
      }
      if (!th) { add(P.sphere([j[0][0], j[0][1] + .0010, j[0][2]], j[0][3] * 1.0), 'hand', .006); }
    };
    FING.forEach(n => digit(n, .0024)); digit('thb', .003);
    ['idx', 'mid', 'rng', 'pky'].forEach((n, i) => { const m = H[n][0], x = -.006 + i * .0045; add(P.chain([[x, .0135, -.010, .0020], [(x + m[0]) / 2, (m[1] + .0225) / 2 + .001, m[2] * .55, .0022], [m[0], m[1] + .0092, m[2] + .008, .0028]]), 'hand', .006); });      // 肌腱
    M.build(); return SG.SDF.slim(M.geometry, 'darts', 'hand');
  }
  /* 指甲的大小：w 半寬、a 往指根多長、b 往指尖多長（c 是指尖那顆球的中心，n 朝外、d 往指尖） */
  const NAIL = FING.concat('thb').map(n => { const r = HD[n][3][3], th = n === 'thb'; return { b: B_F[n] + 2, c: new V3(...HD[n][3]), n: nailN(n, 2), d: dirOf(n, 2), r: r, w: r * (th ? .80 : .78), la: r * (th ? 1.02 : .98), lb: r * (th ? .58 : .62), th: th }; });
  const CREASE = [['idx', 1, 1], ['mid', 1, 1], ['rng', 1, .9], ['pky', 1, .8], ['idx', 2, .8], ['mid', 2, .7], ['rng', 2, .6], ['thb', 2, 1]].map(([n, i, k]) => ({ c: new V3(...HD[n][i]), d: dirOf(n, i - 1).add(dirOf(n, i)).normalize(), o: nailN(n, i), k: k }));
  const RUDDY = [['idx', 0], ['mid', 0], ['rng', 0], ['pky', 0], ['idx', 1], ['mid', 1], ['rng', 1], ['pky', 1], ['thb', 2], ['idx', 3], ['thb', 3]].map(([n, i]) => new V3(...HD[n][i]));

  /* 真的指甲：先量那一塊皮膚的高低，用平滑的曲面貼上去再墊高一點，兩側與根部往下埋進肉裡，前端翹出指尖並有厚度 */
  function nails(P, W, g) {
    const A = g.attributes.position.array, I = g.index.array, h = new V3();
    for (const q of NAIL) {
      const S = new V3().crossVectors(q.d, q.n).normalize(); let tr; const grab = () => { tr = []; for (let i = 0; i < I.length; i += 3) { const t = [0, 1, 2].map(k => { h.fromArray(A, I[i + k] * 3).sub(q.c); return [h.dot(S), h.dot(q.d), h.dot(q.n)]; }); if (t.some(p => Math.hypot(p[0], p[1], p[2]) < q.r * 3)) tr.push(t); } }; grab();
      const top = (x, y) => { let z = -1; for (const t of tr) { const [p0, p1, p2] = t, d = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1]); if (Math.abs(d) < 1e-14) continue; const u = ((p1[1] - p2[1]) * (x - p2[0]) + (p2[0] - p1[0]) * (y - p2[1])) / d, v = ((p2[1] - p0[1]) * (x - p2[0]) + (p0[0] - p2[0]) * (y - p2[1])) / d; if (u < 0 || v < 0 || u + v > 1) continue; z = Math.max(z, u * p0[2] + v * p1[2] + (1 - u - v) * p2[2]); } return z; };
      // 最小平方：高度 = 1, x, y, x², y²（座標除以半徑）
      const Z = [], N5 = 5, M = Array.from({ length: N5 }, () => new Array(N5 + 1).fill(0)), bas = (x, y) => [1, x, y, x * x, y * y];
      for (let i = -5; i <= 5; i++) for (let j = 0; j <= 9; j++) { const x = i / 5 * q.w * .96, y = -q.la + (q.la + q.r * .34) * j / 9, z = top(x, y); if (z < 0) continue; const f = bas(x / q.r, y / q.r), k = z / q.r; Z.push([f, k]); for (let m = 0; m < N5; m++) { for (let n = 0; n < N5; n++) M[m][n] += f[m] * f[n]; M[m][N5] += f[m] * k; } }
      for (let m = 0; m < N5; m++) { let p = m; for (let n = m + 1; n < N5; n++) if (Math.abs(M[n][m]) > Math.abs(M[p][m])) p = n; [M[m], M[p]] = [M[p], M[m]]; for (let n = 0; n < N5; n++) if (n !== m) { const k = M[n][m] / M[m][m]; for (let o = m; o <= N5; o++) M[n][o] -= k * M[m][o]; } }
      const C = M.map((r, i) => r[N5] / r[i]); C[4] = clamp(C[4], -.10, -.03); const fit = (x, y) => bas(x / q.r, y / q.r).reduce((t, k, i) => t + k * C[i], 0) - .50 * Math.pow(Math.max(0, y / q.r - .10), 2), ends = U => [-q.la * (1 - .34 * Math.pow(U, 2.6)), q.lb * (1 - .78 * Math.pow(U, 2.2))];
      // 皮膚跟著同一個曲面修順，指甲才能跟它齊平（不會高出一塊）；指甲底下的皮膚再壓低一點，不會穿出來
      { const nn = g.attributes.normal.array, v3 = new V3(); for (let i = 0; i < A.length; i += 3) {
        h.fromArray(A, i).sub(q.c); const x = h.dot(S), y = h.dot(q.d), z = h.dot(q.n) / q.r; if (z < .15 || Math.abs(x) > q.w * 1.3 || y < -q.la - q.r || y > q.r * .8) continue;
        const U = Math.min(1, Math.abs(x) / q.w), [y0, y1] = ends(U), v = (y - y0) / (y1 - y0), k = smooth(1.28, 1.0, Math.abs(x) / q.w) * smooth(-q.la - q.r * 1.0, -q.la - q.r * .45, y) * smooth(.62, .30, y / q.r), ins = smooth(1.0, .78, U) * smooth(.24, .46, v), F = fit(x, y); let zz = z + (F - z) * k; zz = Math.min(zz, F + .4 - (.4 + .11) * ins);
        h.copy(q.n).multiplyScalar((zz - z) * q.r); for (let m = 0; m < 3; m++) A[i + m] += h.getComponent(m);
        v3.copy(q.n).addScaledVector(S, -(C[1] + 2 * C[3] * x / q.r)).addScaledVector(q.d, -(C[2] + 2 * C[4] * y / q.r)).normalize(); h.fromArray(nn, i).lerp(v3, k).normalize().toArray(nn, i);
      } grab(); }
      const at = (u, v, dz, back) => {
        const U = Math.abs(u), [y0, y1] = ends(U), y = y0 + (y1 - y0) * v - (back || 0) * q.r, x = u * q.w * (.95 + .05 * v);
        const side = smooth(mix(.88, .82, smooth(.7, 1, v)), 1, U), root = smooth(.13, 0, v), z0 = fit(x, y) + mix(.004, .020, smooth(.08, .5, v)), e = Math.max(side, root), sk = e > 0 ? top(x, y) / q.r : 0, z = z0 + (Math.min(z0 - .10, Math.max(sk > 0 ? sk : -9, z0 - .42) - .09) - z0) * e - (dz || 0);      // 邊緣沉到那一點的皮膚底下
        return h.copy(q.c).addScaledVector(S, x).addScaledVector(q.d, y).addScaledVector(q.n, z * q.r).toArray();
      };
      const nu = q.th ? 12 : 8, nv = q.th ? 7 : 4, w = [q.b, 0, 0, 0, 1, 0, 0, 0]; P.surf(nu, nv, (u, v) => ({ p: at(u * 2 - 1, v), k: [5, 1, u * 2 - 1, v] })); for (let i = 0; i < (nu + 1) * (nv + 1); i++) W.push(w);
      // 前端的厚度，與指甲底下的陰影
      P.surf(nu, 2, (u, v) => ({ p: v < .51 ? at(u * 2 - 1, 1, v * 2 * .030) : at(u * 2 - 1, 1, .030 + (v * 2 - 1) * .30, (v * 2 - 1) * .34), k: [5, v < .51 ? 1 : 1 - (v * 2 - 1) * .75, u * 2 - 1, 1 + v] })); for (let i = 0; i < (nu + 1) * 3; i++) W.push(w);
    }
  }

  /* 袖子與襯衫袖口。種類：0 皮膚　1 羊毛外層　2 銀灰滾邊　3 內裡　4 襯衫　5 指甲 */
  function handParts(P, g) {
    const W = [];      // 每個頂點兩根骨頭的權重
    nails(P, W, g);
    const down = new V3(.25, -.968, 0), Qv = down.clone().negate(), Sv = new V3().crossVectors(Qv, new V3(0, 0, 1)).normalize();
    const ring = (t, a, r, sag) => { const x = Math.cos(a), y = Math.sin(a), q = y * r - sag; return [Sv.x * x * r + Qv.x * q, Sv.y * x * r + Qv.y * q, t]; };
    const sleeve = (u, v, off) => {
      const a = u * TAU, t = .046 + .32 * v, low = Math.pow(Math.max(0, -Math.sin(a)), 1.4), flare = Math.pow(1 - v, 1.8), fold = Math.sin(a * 5 + v * 5.5 + .6) * .55 + Math.sin(a * 8 - v * 9 + 2.1) * .30 + Math.sin(a * 2 + v * 19) * .55;
      const r = .043 + .010 * v + flare * (.012 + .022 * low) + fold * (.0030 + .0040 * flare + .0060 * Math.sin(Math.PI * v)) + (off || 0); return ring(t - .012 * flare * low - .004 * Math.sin(a * 5 + .6) * flare, a, r, flare * .004);
    };
    const hem = v => { const k = Math.pow(1 - v, 1.7) * .85; return [B_FORE, B_HEM, 0, 0, 1 - k, k, 0, 0]; }, tube = (nu, nv, fn, back) => { P.surf(nu, nv, (u, v) => { const o = fn(u, v); return { p: o.p, k: o.k }; }, back); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) W.push(fn(i / nu, j / nv).w); };
    tube(26, 9, (u, v) => { const x = v < .112 ? v / .112 * .062 : .062 + (v - .112) / .888 * .938; return { p: sleeve(u, x), k: [v < .1112 ? 2 : 1, .72 + .28 * smooth(-1, .3, Math.sin(u * TAU)), u, x], w: hem(x) }; });
    tube(26, 3, (u, v) => ({ p: v < .34 ? sleeve(u, v * .02, -.0035 * v / .34) : sleeve(u, .02 + (v - .333) * .55, -.006), k: [3, .75 - .62 * v, u, v], w: hem(v * .35) }), true);
    // 襯衫跟著外套甩一半，往袖子裡面收小：外套的內裡怎麼晃都蓋在它外面
    tube(16, 3, (u, v) => { const a = u * TAU, r = v < .34 ? .0325 + .004 * v / .34 : .0365 - .0065 * (v - .33); return { p: ring(v < .34 ? .026 : .026 + (v - .333) * .085, a, r + Math.sin(a * 6 + v * 3) * .0009, 0), k: [4, .95 - .6 * Math.max(0, v - .34), u, v], w: [B_FORE, B_HEM, 0, 0, .58, .42, 0, 0] }; });
    return W;
  }
  const HU = { uB: arr(BONES, () => new T.Matrix4()), uHF: { value: 1 } };      // uHF：手用自己固定的視角，鏡頭收緊時手不會跟著放大
  /* 手與手上的飛鏢共用的投影：視角換算、深度壓到最前面，不會被近裁切面切掉，也不會插進別的東西 */
  const HPROJ = 'gl_Position.xy *= uHF; gl_Position.z = (-1.0 + 0.10 * clamp((-mvPosition.z - 0.04) / 1.4, 0.0, 1.0)) * gl_Position.w;';
  const vv = a => `vec3(${f(a.x)},${f(a.y)},${f(a.z)})`;
  function buildHand() {
    const g = handGeo(), S = new Pile(), W = handParts(S, g), n0 = g.attributes.position.count, n = n0 + S.p.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 4), SI = new Uint8Array(n * 4), SW = new Float32Array(n * 4), I = [], A = g.attributes;
    const sg = S.geo(); P.set(A.position.array.subarray(0, n0 * 3)); N.set(A.normal.array.subarray(0, n0 * 3)); P.set(sg.attributes.position.array, n0 * 3); N.set(sg.attributes.normal.array, n0 * 3); K.set(sg.attributes.aK.array, n0 * 4);
    for (let i = 0; i < n0; i++) { K[i * 4 + 1] = A.aD.getW(i); for (let q = 0; q < 4; q++) { SI[i * 4 + q] = A.skinIndex.array[i * 4 + q]; SW[i * 4 + q] = A.skinWeight.array[i * 4 + q]; } }
    W.forEach((s, i) => { for (let q = 0; q < 4; q++) { SI[(n0 + i) * 4 + q] = s[q]; SW[(n0 + i) * 4 + q] = s[4 + q]; } }); for (let i = 0; i < g.index.count; i++) I.push(g.index.array[i]); for (let i = 0; i < sg.index.count; i++) I.push(n0 + sg.index.array[i]);
    const o = new T.BufferGeometry(); [['position', P, 3], ['normal', N, 3], ['aK', K, 4], ['aSI', SI, 4], ['aSW', SW, 4]].forEach(q => o.setAttribute(q[0], new T.BufferAttribute(q[1], q[2]))); o.setIndex(I); o.boundingSphere = new T.Sphere(new V3(), 2);
    const m = material('hand', { bake: 'darthand',
      u: HU, lamp: false, nofog: true, vhead: `attribute vec4 aSI, aSW; uniform mat4 uB[${BONES}]; uniform float uHF;`,
      vnorm: 'mat4 bm = uB[int(aSI.x)] * aSW.x + uB[int(aSI.y)] * aSW.y + uB[int(aSI.z)] * aSW.z + uB[int(aSI.w)] * aSW.w; objectNormal = mat3(bm) * normal;', vert: 'transformed = (bm * vec4(position, 1.0)).xyz;', vend: HPROJ,
      head: `
uniform sampler2D tSkin, tLinen;
vec3 tri(sampler2D t, vec3 p, vec3 w){ return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
void nail(vec3 c, vec3 n, vec3 d, float w, float l, inout vec3 col){
  vec3 q = vLp - c, s = cross(n, d); float u = dot(q, s) / w, v = dot(q, d) / l, h = dot(q, n) / w; if (h < 0.1 || abs(v) > 1.8 || abs(u) > 1.6) return;
  float e = pow(abs(u), 2.6) + pow(abs(v), 2.6), k = smoothstep(0.9, 0.3, v) * smoothstep(0.1, 0.4, h), rim = smoothstep(1.42, 1.02, e) * k, fold = smoothstep(1.0, 1.45, e) * smoothstep(2.3, 1.5, e) * k;
  col *= mix(vec3(1.0), vec3(0.70, 0.58, 0.54), rim); col = mix(col, col * vec3(1.12, 0.90, 0.86), fold * 0.8); gH += fold * 0.00030; gR = mix(gR, 0.50, fold * 0.5);
}
float crease(vec3 c, vec3 d, vec3 o, float k){ vec3 q = vLp - c; k *= smoothstep(0.05, 0.75, dot(normalize(vLn), o)); float v = dot(q, d); if (length(q) > 0.016) return 0.0; float n = texture2D(tNoise, q.xy * 22.0).r - 0.5; float l = abs(v + n * 0.0040), l2 = abs(v - 0.0026 + n * 0.0052); return k * (0.55 * smoothstep(0.0010, 0.0001, l) + 0.40 * smoothstep(0.0008, 0.0001, l2) * step(0.45, n + 0.7) + 0.45 * exp(-v * v * 45000.0)); }`,
      surf: `
  vec3 n = normalize(vLn), w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; float kd = vK.x;
  if (kd < 0.5) {
    vec3 a = tri(tSkin, vLp * 21.0, w), b = tri(tNoise, vLp * 14.0, w), b2 = tri(tNoise, vLp * 46.0 + 0.3, w);
    c = vec3(0.345, 0.218, 0.160) * (0.84 + 0.32 * a.g); c = mix(c, vec3(0.360, 0.160, 0.115), smoothstep(0.45, 0.72, b.r) * 0.36);
    c = mix(c, vec3(0.24, 0.17, 0.155), smoothstep(0.58, 0.70, b.g) * 0.22 * smoothstep(-0.070, -0.02, vLp.z));
    float rd = ${RUDDY.map(q => `exp(-dot(vLp - ${vv(q)}, vLp - ${vv(q)}) * 9000.0)`).join(' + ')}; c = mix(c, c * vec3(1.16, 0.80, 0.72), min(rd, 1.0) * 0.55);
    c *= 0.92 + 0.16 * b2.r; gR = 0.60 + 0.20 * (a.b - 0.5) + 0.10 * b2.g; gH = (a.r - 0.5) * 0.00018 + (b2.r - 0.5) * 0.00026 + (b.g - 0.5) * 0.0010;
    float cr = ${CREASE.map(q => `crease(${vv(q.c)}, ${vv(q.d)}, ${vv(q.o)}, ${f(q.k)})`).join(' + ')}; c *= 1.0 - 0.30 * cr; c = mix(c, c * vec3(1.10, 0.86, 0.80), smoothstep(0.02, 0.4, cr)); gH -= cr * 0.00055;
    ${NAIL.map(q => `nail(${vv(q.c.clone().addScaledVector(q.d, (q.lb - q.la) / 2))}, ${vv(q.n)}, ${vv(q.d)}, ${f(q.w)}, ${f((q.la + q.lb) / 2)}, c);`).join('\n    ')}
    c *= mix(vec3(1.0, 0.72, 0.62), vec3(1.0), smoothstep(0.25, 0.9, vK.y)); gO = 0.35 + 0.65 * vK.y;
  } else if (kd > 4.5) {
    // 指甲：粉紅的甲床、根部淡色的月牙、前端一道白邊；直的細紋很淡，表面光滑
    float u = vK.z, v = vK.w, z = texture2D(tNoise, vec2(u * 0.9, v * 0.10) + vLp.xy * 3.0).r - 0.5, wb = texture2D(tNoise, vec2(vLp.x * 26.0 + 0.37, vLp.y * 9.0)).g - 0.5, tip = smoothstep(0.885, 1.02, v + wb * 0.10 + 0.05 * u) * smoothstep(1.0, 0.45, abs(u + 0.12)), moon = smoothstep(0.31, 0.22, v + 0.30 * u * u);
    c = mix(vec3(0.440, 0.232, 0.180), vec3(0.482, 0.280, 0.220), smoothstep(0.95, 0.2, abs(u))); c = mix(c, vec3(0.545, 0.395, 0.325), moon * 0.62); c = mix(c, c * vec3(1.02, 0.88, 0.85), smoothstep(0.16, 0.0, abs(v - 0.86)) * 0.35);
    c = mix(c, vec3(0.500, 0.375, 0.295), tip * 0.60); c *= 0.99 + 0.012 * z + 0.007 * sin(u * 31.0 + z * 4.0); c *= mix(1.0, 0.62, smoothstep(0.80, 0.95, abs(u))) * mix(0.66, 1.0, smoothstep(0.02, 0.13, v));
    if (v > 1.001) c = mix(mix(c, vec3(0.400, 0.270, 0.205), 0.7), vec3(0.23, 0.125, 0.095), smoothstep(1.42, 1.62, v)); gR = 0.26; gH = 0.000007 * sin(u * 31.0 + z * 4.0); gO = vK.y;
  } else {
    vec2 q = vec2(vK.z * 5.0, vK.w * 5.6); float shirt = step(3.5, kd), lining = step(2.5, kd) * (1.0 - shirt), trim = step(1.5, kd) * step(kd, 2.5);
    vec3 a = texture2D(tLinen, q * (1.0 + shirt * 1.2)).rgb, b = texture2D(tNoise, q * 0.6).rgb, z = texture2D(tNoise, q * vec2(5.0, 6.0)).rgb;
    c = mix(vec3(0.034, 0.0225, 0.046), vec3(0.054, 0.037, 0.068), b.r) * (0.62 + 0.76 * a.g) * (0.86 + 0.28 * z.r); vec3 silver = mix(vec3(0.165, 0.165, 0.178), vec3(0.285, 0.285, 0.300), a.g);
    float ez = vK.w / 0.062, vine = abs(ez - 0.50 - 0.17 * sin(vK.z * 138.0)), wv = 0.86 + 0.14 * sin(vK.z * 1150.0) * sin(vK.w * 2600.0); c = mix(c, silver * wv * (0.82 + 0.36 * z.g) * (1.0 - 0.40 * smoothstep(0.075, 0.035, vine)) * (1.0 - 0.45 * smoothstep(0.06, 0.03, abs(abs(ez - 0.5) - 0.40))), trim); c = mix(c, vec3(0.021, 0.014, 0.026) * (0.6 + 0.8 * a.g), lining); c = mix(c, vec3(0.255, 0.240, 0.208) * (0.66 + 0.62 * a.g), shirt);
    float band = step(kd, 1.5) * smoothstep(0.004, 0.0, abs(vK.w - 0.082)); c = mix(c, silver * 0.6, band); gR = 0.92 - 0.12 * trim; gH = ((a.r - 0.5) * 0.0011 + (z.r - 0.5) * 0.0005) * (1.0 - 0.85 * shirt); gO = vK.y;
  }`,
      // 手自己算光（鏡頭座標固定的一組光），不跟著場景的光球圖變暗：左上方的酒館暖燈是主光，底色跟 duel 那隻手同一組；
      // 前方鏢靶的霓虹只在兩側勾一點邊。中間亮、往輪廓暗下去，明暗交界帶一點紅
      post: `{
  vec3 V = normalize(vViewPosition), A = diffuseColor.rgb; float nk = step(4.5, vK.x), skin = 1.0 - step(0.5, vK.x) + nk, shirt = step(3.5, vK.x) - nk, nv = clamp(dot(normal, V), 0.0, 1.0), ao = gO;
  vec3 L1 = normalize(vec3(-0.42, 0.66, 0.62)), L2 = normalize(vec3(0.70, 0.30, 0.65)); float d1 = dot(normal, L1), k1 = clamp(d1, 0.0, 1.0), wr = clamp(d1 * 0.6 + 0.4, 0.0, 1.0);
  vec3 lit = vec3(1.30, 0.86, 0.58) * mix(k1, wr, 0.22) + vec3(0.17, 0.098, 0.062) * clamp(dot(normal, L2) * 0.7 + 0.3, 0.0, 1.0) + mix(vec3(0.070, 0.036, 0.026), vec3(0.17, 0.112, 0.082), normal.y * 0.5 + 0.5);
  A *= 1.0 + 0.9 * shirt; outgoingLight = A * lit * mix(ao, 1.0, 0.6 * shirt); outgoingLight += (skin - 0.5 * nk) * vec3(0.30, 0.070, 0.030) * (wr - k1) * 0.62 * ao;
  float g = mix(70.0, 9.0, sqrt(roughnessFactor)), s1 = pow(clamp(dot(normal, normalize(L1 + V)), 0.0, 1.0), g) * (g + 8.0) * 0.012; outgoingLight += vec3(1.0, 0.86, 0.68) * min(s1 * (0.20 + 0.5 * pow(1.0 - nv, 4.0)) * (1.0 + 0.9 * nk), 0.16 + 0.12 * nk) * ao * mix(0.5, 1.0, skin);
  outgoingLight *= mix(0.40, 1.0, smoothstep(0.05, 0.80, nv));
  float fz = pow(1.0 - nv, 2.6) * smoothstep(0.55, 0.95, vK.y) * (1.0 - 0.6 * nk); outgoingLight += (ringTint(-0.9) * clamp(-normal.x * 1.2 + 0.1, 0.0, 1.0) + ringTint(0.9) * clamp(normal.x * 1.2 + 0.1, 0.0, 1.0)) * fz * mix(0.16, 0.20, skin) * ao; }`,
      light: { front: true, env: .62, dull: .3 }
    });
    const mesh = new T.Mesh(o, m); mesh.name = 'DartHand'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = -20; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.onBeforeRender = (r, s, cam) => { mesh.matrixWorld.copy(cam.matrixWorld); }; return wear(mesh);
  }

  /* ---------- 手指的姿勢（度）：食、中、無名、小指 = [左右張開, 三個關節]；拇指 = [根部三軸, 兩個關節] ---------- */
  const PINCH = { p: new V3(-.0330, -.0440, -.1080), u: new V3(.42, -.90, -.10).normalize() };      // 捏住的點、鏢尖的方向（手的座標）
  const GRIPS = {
    pinch: { idx: [7.3, 12.6, 52.3, 40], mid: [9, 39.1, 17, 8], rng: [3, 47, 31, 14], pky: [2, 47, 38, 16], thb: [17.1, 22.9, 45, 18.2, 16] },
    open: { idx: [3, 4, 3, 1], mid: [1, 13, 7, 3], rng: [0, 20, 14, 7], pky: [-3, 22, 18, 9], thb: [4, 4, 6, 2, 0] },
    relax: { idx: [3, 14, 26, 12], mid: [3, 26, 28, 14], rng: [1, 34, 32, 16], pky: [0, 36, 36, 16], thb: [6, 8, 14, 8, 8] },
    fist: { idx: [-4, 66, 84, 48], mid: [-1, 70, 86, 50], rng: [4, 72, 84, 50], pky: [8, 70, 82, 48], thb: [20, 30, 40, 34, 52] }
  };
  const hq = new T.Quaternion(), hm2 = new T.Matrix4(), hv = new V3(), YA = new V3(0, 1, 0);
  function pivot(out, base, p, q) { hm2.makeRotationFromQuaternion(q); hv.set(p[0], p[1], p[2]); const e = hv.clone().applyMatrix4(hm2); hm2.setPosition(hv.x - e.x, hv.y - e.y, hv.z - e.z); return out.multiplyMatrices(base, hm2); }
  function fingers(B, a, g2) {                                            // 依角度算出 15 節手指的矩陣
    for (const n of FING) { const q = a[n], j = HD[n], b = B_F[n], ax = HD.ax[n]; hq.setFromAxisAngle(YA, q[0] * RAD).multiply(Q1.setFromAxisAngle(ax, -q[1] * RAD)); pivot(B[b], B[B_HAND], j[0], hq); pivot(B[b + 1], B[b], j[1], hq.setFromAxisAngle(ax, -q[2] * RAD)); pivot(B[b + 2], B[b + 1], j[2], hq.setFromAxisAngle(ax, -q[3] * RAD)); }
    const q = a.thb, j = HD.thb, b = B_F.thb, ax = HD.ax.thb; hq.setFromEuler(EU.set(q[0] * RAD, q[1] * RAD, q[2] * RAD)); pivot(B[b], B[B_HAND], j[0], hq); pivot(B[b + 1], B[b], j[1], hq.setFromAxisAngle(ax, -q[3] * RAD)); pivot(B[b + 2], B[b + 1], j[2], hq.setFromAxisAngle(ax, -q[4] * RAD));
  }

  /* ---------- 整隻手的姿勢 ----------
   * g = 捏住的那一點（鏡頭座標、公尺）、w = 鏢尖的方向、d = 手背朝向、a = 有幾成改成瞄準 hand.aim、e = 手肘、s = 手指、sf = 手指變化的快慢
   * f = 彈簧快慢、z = 阻尼（小於 1 會甩過頭再回來）、wp = 照著世界上的 hand.at { p 鏢尖, dir 鏢尖朝向 } 擺：lift 往鏢尾拉多遠、side up back 離它往右、往上、往回多遠、tilt 往右歪多少，lock = 黏多緊、
   * keys = [到第幾秒為止, 覆寫]，投擲的收、甩、餘勢就靠它 */
  const POSES = {
    hide: { g: [.20, -.46, -.40], w: [-.30, .45, -.84], d: [.5, .3, .8], e: [.40, -.66, -.10], s: 'pinch', f: 9, z: 1 },
    rise: { g: [.112, -.040, -.40], w: [-.62, .16, -.77], d: [.62, .30, .72], e: [.30, -.42, -.10], s: 'pinch', f: 8.5, z: .78 },
    hold: { g: [.150, -.066, -.41], w: [-.34, .12, -.93], d: [.80, .22, .55], e: [.30, -.40, -.12], a: .35, s: 'pinch', f: 8, z: .9 },
    aim: { g: [.142, -.072, -.41], w: [-.10, .05, -.99], d: [.82, .20, .53], e: [.25, -.38, -.16], a: .93, s: 'pinch', f: 9, z: .92 },
    cock: { g: [.112, -.030, -.290], w: [-.10, .26, -.96], d: [.80, .05, .60], e: [.23, -.32, -.24], a: .72, s: 'pinch', f: 17, z: .92 },
    throw: { g: [.052, .000, -.66], w: [-.02, -.52, -.85], d: [.52, .80, .30], e: [.21, -.36, -.24], a: .10, s: 'open', sf: 24, f: 17, z: .86, keys: [[.078, { g: [.088, .036, -.50], w: [-.06, .02, -1], d: [.58, .34, .74], a: .70, s: 'pinch', f: 34, z: .85 }]] },
    open: { g: [.056, -.034, -.63], w: [-.02, -.60, -.80], d: [.50, .82, .28], e: [.24, -.40, -.20], s: 'open', sf: 12, f: 8, z: .9 },
    reach: { g: [.16, -.20, -.44], w: [-.30, -.60, -.70], d: [.70, .60, .30], wp: { lift: .10, side: .10, up: .05, back: .10 }, e: [.30, -.46, -.06], s: 'open', sf: 8, f: 7.5, z: .95, keys: [[.26, { s: 'relax' }]] },      // 手張開伸過去
    grab: { g: [.16, -.20, -.44], w: [-.30, -.60, -.70], d: [.70, .60, .30], wp: { lift: 0 }, e: [.30, -.46, -.06], s: 'pinch', sf: 24, f: 20, z: 1, lock: 16 },                                                                      // 兩指捏住
    pull: { g: [.16, -.20, -.44], w: [-.30, -.60, -.70], d: [.70, .60, .30], wp: { lift: .30, back: .16, side: .04, tilt: .30 }, e: [.30, -.46, -.06], s: 'pinch', f: 13, z: .72, keys: [[.13, { wp: { lift: .012, tilt: .10 }, f: 30, z: 1 }]] },      // 先扳一下，再整支拔起來
    cheer: { g: [.135, .030, -.46], w: [-.72, .10, -.68], d: [.68, .10, .72], e: [.26, -.40, -.18], s: 'fist', sf: 14, f: 13, z: .55, keys: [[.16, { g: [.15, -.12, -.44], s: 'fist', f: 14, z: 1 }]] }
  };
  const H = D.hand = {
    aim: new V3(0, 2.77, -4), focus: 0, tip: new V3(), dir: new V3(0, 0, -1), state: 'hide', t: 9, mesh: null, _d: null,
    get dart() { return this._d; }, set dart(k) { if (this._d && !k) { carry.t = .3; carry.k = HS.k; } this._d = k || null; if (k) carry.gold = k === 'gold' ? 1 : 0; },
    set(s) { if (!POSES[s] || s === this.state) return; this.state = s; this.t = 0; },
    show(on) { this.on = !!on; if (this.mesh) this.mesh.visible = this.on; if (!on) handDart(false); },
    snap() { this.t = 9; HS.jump = true; },
    at: null,
    /* 捏住桌上的第 i 支：從這一刻起它就在手上。鏢翼的角度先跟桌上那支一樣，再慢慢轉回手上習慣的角度 */
    grip(i, kind) {
      if (this.mesh && darts[i]) { const F = HU.uHF.value; dartMesh.getMatrixAt(i, hM); const x = h1.setFromMatrixColumn(hM, 0).normalize(), y = h2.setFromMatrixColumn(hM, 1).normalize(), v = h3.setFromMatrixColumn(dartM, 0); v.x *= F; v.y *= F; v.applyQuaternion(HS.camQ).normalize(); const a = -Math.atan2(v.dot(y), v.dot(x)), q = Math.PI / 2; HS.roll += a - Math.round(a / q) * q; }
      this.dart = kind;
    }
  };
  /* 手上那支鏢變成世界裡的飛鏢：從看起來一樣大的地方接手，再長回原本的大小，畫面上不會跳一下 */
  const carry = { t: 0, k: 1, gold: 0 }, REACH = 1.05, HFOV = 44;
  const HS = { p: new V3(), v: new V3(), q: new T.Quaternion(), w: new V3(), hem: new V3(), hemV: new V3(), lagQ: new T.Quaternion(), camQ: new T.Quaternion(), camP: new V3(), have: false, jump: true, stand: true, fo: 0, fv: 0, a: null, sv: 0, k: 1, roll: .35 };
  const idQ = new T.Quaternion(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion(), h1 = new V3(), h2 = new V3(), h3 = new V3(), elbow = new V3(), cInv = new T.Matrix4(), hM = new T.Matrix4(), hB = new T.Matrix4(), tg = { g: new V3(), w: new V3(), d: new V3() }, dartM = new T.Matrix4();
  const cloneG = g => { const o = {}; for (const n in g) o[n] = g[n].slice(); return o; };
  /* 鏢尖方向 w ＋手背方向 d → 手的姿態：先把模型裡的（鏢向、手背）排成一組直角座標，再轉到想要的那一組 */
  function frame(w, d, out) { const z = h1.copy(w).normalize(), x = h2.crossVectors(d, z).normalize(), y = h3.crossVectors(z, x); return out.makeBasis(x, y, z); }
  const restInv = frame(PINCH.u, YA, new T.Matrix4()).clone().transpose();
  const handQ = (w, d, out) => out.setFromRotationMatrix(frame(w, d, hB).multiply(restInv));
  H.update = function (dt, cam) {
    if (!this.mesh) return; dt = Math.min(dt, .1); this.t += dt; const S = HS, t = U.uT.value, P = POSES[this.state]; let key = null; if (P.keys) for (const k of P.keys) if (this.t < k[0]) { key = k[1]; break; }
    const pick = (n, d) => key && key[n] !== undefined ? key[n] : P[n] !== undefined ? P[n] : d, fq = pick('f', 10), ze = pick('z', .8), foc = clamp(this.focus, 0, 1); S.fo += (foc - S.fo) * (1 - Math.exp(-dt * 6));
    // 視角：手固定用 44 度，專心瞄準時只收一點點
    HU.uHF.value = Math.tan(cam.fov * RAD / 2) / Math.tan((HFOV - 5 * S.fo) * RAD / 2); const F = HU.uHF.value;
    tg.g.fromArray(pick('g')); tg.w.fromArray(pick('w')).normalize(); tg.d.fromArray(pick('d'));
    // 呼吸與極輕微的手抖（幾個不成比例的頻率疊起來）；屏息時幾乎停住
    const br = mix(1, .28, S.fo), am = this.state === 'aim' || this.state === 'hold' ? 1 : .5; tg.g.y += (Math.sin(t * 1.55) * .0030 + Math.sin(t * 9.7) * .00022 + Math.sin(t * 14.9 + 1) * .00016) * br * am; tg.g.x += (Math.sin(t * .83 + 1) * .0022 + Math.sin(t * 11.3) * .00020) * br * am; tg.g.z += Math.sin(t * 1.1 + 2) * .0018 * br;
    if (this.state === 'aim') { tg.g.x += .010 * S.fo; tg.g.y -= .004 * S.fo; tg.g.z += .012 * Math.sin(t * 2.1) * S.fo * .35 + .016 * S.fo; }      // 專心時手往視線靠，前後極輕的試投
    const ak = pick('a', 0); if (ak) { cInv.copy(cam.matrixWorld).invert(); h1.copy(this.aim).applyMatrix4(cInv); h1.x /= F; h1.y /= F; h1.sub(tg.g).normalize(); h1.y += .035; tg.w.lerp(h1.normalize(), ak).normalize(); }
    const wp = this.at && pick('wp', null);
    if (wp) {                                                             // 世界座標 → 手的座標：手上的鏢長 .15，世界上的鏢長 .42，照同一個比例縮，畫面上兩支一樣大
      const A = this.at, D0 = A.dir; cInv.copy(cam.matrixWorld).invert(); h1.setFromMatrixPosition(cam.matrixWorld); h2.copy(A.p).sub(h1).setY(0).normalize(); const fx = h2.x, fz = h2.z, l = .150 + (wp.lift || 0), s = wp.side || 0, b = wp.back || 0, tl = wp.tilt || 0;
      h1.copy(A.p).addScaledVector(D0, -l); h1.x += -fz * s - fx * b; h1.z += fx * s - fz * b; h1.y += wp.up || 0; h1.applyMatrix4(cInv).multiplyScalar(HSC); tg.g.set(h1.x, h1.y, h1.z * F);
      h1.copy(D0); h1.x += fz * tl; h1.z -= fx * tl; h1.transformDirection(cInv); tg.w.set(h1.x, h1.y, h1.z * F).normalize(); h1.set(-fz * .87 + fx * .5, .30, fx * .87 + fz * .5).transformDirection(cInv); tg.d.set(h1.x, h1.y, h1.z * F);
    } else S.roll += (.35 - S.roll) * (1 - Math.exp(-dt * 5));
    handQ(tg.w, tg.d, q1);
    // 轉頭時手慢半拍；切鏡就不拖
    cam.getWorldQuaternion(q2); h1.setFromMatrixPosition(cam.matrixWorld);
    if (S.have) { q3.copy(q2).invert().multiply(S.camQ); const an = 2 * Math.acos(Math.min(1, Math.abs(q3.w))); if (an < .5 && h1.distanceTo(S.camP) < 1) S.lagQ.premultiply(q3.slerp(idQ, .62)); else S.lagQ.identity(); }
    S.camQ.copy(q2); S.camP.copy(h1); S.have = true; S.lagQ.slerp(idQ, 1 - Math.exp(-dt * 9)); { const an = 2 * Math.acos(Math.min(1, Math.abs(S.lagQ.w))), lim = mix(.12, .03, S.fo); if (an > lim) S.lagQ.slerp(idQ, 1 - lim / an); }
    if (wp) S.lagQ.identity();
    const goal = GRIPS[pick('s', 'pinch')], sf = pick('sf', 11);
    if (S.jump) { S.p.copy(tg.g); S.q.copy(q1); S.v.set(0, 0, 0); S.w.set(0, 0, 0); S.a = cloneG(goal); S.jump = false; S.stand = true; }
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      S.v.addScaledVector(h1.subVectors(tg.g, S.p), fq * fq * h).multiplyScalar(Math.exp(-2 * ze * fq * h)); S.p.addScaledVector(S.v, h);
      q3.copy(S.q).invert().premultiply(q1); if (q3.w < 0) q3.set(-q3.x, -q3.y, -q3.z, -q3.w); const s = Math.hypot(q3.x, q3.y, q3.z), an = 2 * Math.atan2(s, q3.w), fr = fq * 1.08; if (s > 1e-6) S.w.addScaledVector(h1.set(q3.x, q3.y, q3.z).multiplyScalar(1 / s), an * fr * fr * h);
      S.w.multiplyScalar(Math.exp(-2 * (ze + .04) * fr * h)); const wl = S.w.length(); if (wl > 1e-6) S.q.premultiply(q3.setFromAxisAngle(h1.copy(S.w).multiplyScalar(1 / wl), wl * h)).normalize();
      S.hemV.addScaledVector(h1.copy(S.v).multiplyScalar(-.045).sub(S.hem), 210 * h).multiplyScalar(Math.exp(-13 * h)); S.hem.addScaledVector(S.hemV, h);
    }
    // 袖口慢半拍：沿著手臂可以滑，往旁邊最多只能晃到貼著襯衫
    h3.subVectors(elbow, S.p).normalize(); { const al = clamp(S.hem.dot(h3), -.016, .016); S.hem.addScaledVector(h3, -S.hem.dot(h3)).clampLength(0, .0105).addScaledVector(h3, al); } { const lk = wp ? pick('lock', 0) : 0; if (lk) { const r = 1 - Math.exp(-dt * lk); S.p.lerp(tg.g, r); S.q.slerp(q1, r); S.v.multiplyScalar(1 - r); S.w.multiplyScalar(1 - r); } }
    // 手指：食指、拇指先放開，其餘三指慢一點跟上
    FING.concat('thb').forEach((m, i) => { const r = 1 - Math.exp(-dt * sf * (m === 'idx' || m === 'thb' ? 1.15 : 1 - i * .10)); for (let k = 0; k < S.a[m].length; k++) S.a[m][k] += (goal[m][k] - S.a[m][k]) * r; });
    this.pose(cam, t, dt, F); this.sync(cam);
  };
  H.pose = function (cam, t, dt, F) {
    const S = HS, B = HU.uB.value, hm = B[B_HAND]; q2.copy(S.lagQ).multiply(S.q); h1.copy(S.p).applyQuaternion(S.lagQ); h2.copy(PINCH.p).applyQuaternion(q2); hm.compose(h1.sub(h2), q2, ONE);
    // 手肘大致固定在畫面外的右下方：手腕彎、前臂只跟一部分
    const e = POSES[this.state].e; elbow.lerp(h2.fromArray(e), S.stand ? 1 : 1 - Math.exp(-dt * 11)); S.stand = false; h2.setFromMatrixPosition(hm); h3.subVectors(elbow, h2).normalize(); q3.setFromUnitVectors(h1.set(0, 0, 1).applyQuaternion(q2), h3); const an = 2 * Math.acos(Math.min(1, Math.abs(q3.w))), lim = 1.05; q1.identity().slerp(q3, an > lim ? lim / an : 1).multiply(q2); B[B_FORE].compose(h2, q1, ONE);
    h2.add(S.hem); h2.y += .0020 * Math.sin(t * 1.55 - .7); B[B_HEM].compose(h2, q1, ONE); fingers(B, S.a);
    // 手上的鏢：握點在鏢身中間
    dartM.multiplyMatrices(hm, hM.makeRotationZ(HS.roll).premultiply(gripM).scale(h1.set(HSC, HSC, HSC)));
  };
  const GRIPZ = .150 * HSC, gripM = new T.Matrix4();
  { const z = PINCH.u.clone().negate(), x = new V3(0, 0, 1).cross(z).normalize(), y = z.clone().cross(x); gripM.makeBasis(x, y, z).setPosition(PINCH.p.clone().addScaledVector(PINCH.u, GRIPZ)); }
  H.sync = function (cam) {
    if (!this.mesh) return; const F = HU.uHF.value; h1.setFromMatrixPosition(dartM); h2.set(0, 0, LEN).applyMatrix4(dartM); const far = Math.max(1, REACH / Math.max(.1, -h1.z)), at = v => { v.x *= F; v.y *= F; return v; };
    at(h1); at(h2); this.near = (this.near || new V3()).copy(h1).applyMatrix4(cam.matrixWorld); HS.k = clamp(HSC * far, .3, 1); h1.multiplyScalar(far).applyMatrix4(cam.matrixWorld); h2.multiplyScalar(far).applyMatrix4(cam.matrixWorld); this.tip.copy(h1); this.dir.subVectors(h1, h2).normalize(); if (this.on) handDart(!!this._d);
  };
  function handDart(on) { const i = NDART; dartMesh.setMatrixAt(i, on ? dartM : HID); dartMesh.instanceMatrix.needsUpdate = true; aDa.setXYZW(i, carry.gold, 0, 1, 0); aDb.setXYZW(i, 0, 0, 0, 0); }
  H.reset = function () { this.state = 'hide'; this.at = null; HS.roll = .35; this.t = 9; this.focus = 0; this._d = null; HS.jump = true; HS.have = false; HS.fo = 0; [HS.v, HS.w, HS.hem, HS.hemV].forEach(v => v.set(0, 0, 0)); HS.lagQ.identity(); this.show(false); carry.t = 0; };
  function handInit() { H.mesh = buildHand(); D.root.add(H.mesh); HS.a = cloneG(GRIPS.pinch); H.reset(); }

  /* ==================== 飛鏢（實例化）：鏢尖在原點、鏢身往 +z ==================== */
  const NDART = 9, darts = [];
  let dartMesh = null, aDa = null, aDb = null;
  function dartGeo() {
    const P = new Pile(), nr = 10;      // [z, 半徑, 種類]：0 鋼針　1 滾花鏢身　2 光滑的環　3 鏢桿　4 鏢翼
    const L = [[0, .0004, 0], [.016, .0031, 0], [.074, .0034, 0], [.075, .0064, 2], [.090, .0118, 2], [.0905, .0128, 1], [.104, .0140, 1], [.1045, .0124, 2], [.108, .0124, 2], [.1085, .0142, 1], [.150, .0146, 1], [.1505, .0126, 2], [.154, .0126, 2], [.1545, .0146, 1], [.196, .0138, 1], [.1965, .0122, 2], [.214, .0092, 2], [.215, .0074, 3], [.230, .0062, 3], [.298, .0066, 3], [.330, .0030, 3]];
    for (let q = 0; q < L.length - 1; q++) {
      const A = L[q], C = L[q + 1], s = (A[1] - C[1]), l = Math.hypot(C[0] - A[0], s) || 1, nz = s / l, n1 = (C[0] - A[0]) / l, kd = C[2] === A[2] ? A[2] : 2, b = P.p.length / 3;
      for (let i = 0; i <= nr; i++) { const a = i / nr * TAU, x = Math.cos(a), y = Math.sin(a); P.v([x * A[1], y * A[1], A[0]], [x * n1, y * n1, nz], [kd, 1, i / nr, A[0]]); P.v([x * C[1], y * C[1], C[0]], [x * n1, y * n1, nz], [kd, 1, i / nr, C[0]]); }
      for (let i = 0; i < nr; i++) { const a = b + i * 2; P.i.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    }
    const prof = [[.302, .004], [.334, .049], [.352, .058], [.400, .060], [.420, .051]];      // 鏢翼的外緣
    for (let w = 0; w < 4; w++) { const a = w * Math.PI / 2 + Math.PI / 4, x = Math.cos(a), y = Math.sin(a), n = [-y, x, 0]; for (const s of [1, -1]) { const b = P.p.length / 3; prof.forEach(q => { [0, 1].forEach(e => P.v([x * q[1] * e + n[0] * s * .0006, y * q[1] * e + n[1] * s * .0006, q[0]], n.map(o => o * s), [4, 1, q[1] * e, q[0]])); }); for (let k = 0; k < prof.length - 1; k++) { const j = b + k * 2; if (s > 0) P.i.push(j, j + 2, j + 3, j, j + 3, j + 1); else P.i.push(j, j + 3, j + 2, j, j + 1, j + 3); } } }
    return P.geo();
  }
  const DART_SURF = `
  float kd = floor(vK.x + 0.5), gold = vDa.x, z = vK.w, an = vK.z * 6.28318, dEdge = 0.0, dBand = 0.0; float pz = fwidth(z); vec3 dPaint = vec3(0.0);
  if (kd < 0.5) { c = vec3(0.62, 0.64, 0.67); gM = 1.0; gR = 0.22; }
  else if (kd < 1.5) {                                                       // 滾花：兩組斜紋交叉出來的小菱形
    vec2 q = vec2(an * 0.0143 * 1.0, z) * 620.0; float d1 = abs(fract((q.x + q.y) * 0.5) - 0.5), d2 = abs(fract((q.x - q.y) * 0.5) - 0.5), k = smoothstep(1.0, 0.35, pz * 620.0), gr = max(smoothstep(0.16, 0.02, d1), smoothstep(0.16, 0.02, d2)) * k;
#ifdef PC_BAKING
    { vec3 e1 = abs(z - vec3(0.0905, 0.1040, 0.1085)), e2 = abs(z - vec3(0.1500, 0.1545, 0.1960)); float en = min(min(min(e1.x, e1.y), e1.z), min(min(e2.x, e2.y), e2.z)); gr *= 0.45 * smoothstep(0.0006, 0.0016, en); }
#endif

    c = mix(vec3(0.33, 0.34, 0.37), vec3(0.95, 0.60, 0.17), gold); c *= 1.0 - 0.72 * gr; gM = 1.0; gR = mix(0.34, 0.24, gold) + 0.2 * gr; gH = -0.0006 * gr; }
  else if (kd < 2.5) { c = mix(vec3(0.50, 0.52, 0.56), vec3(1.0, 0.70, 0.24), gold); gM = 1.0; gR = 0.20; float bd = smoothstep(0.0045, 0.0030, abs(z - 0.1062)) + smoothstep(0.0045, 0.0030, abs(z - 0.1522)); dBand = bd; if (bd > 0.0) { vec3 q = mix(sin(an) < 0.0 ? CY : MG, GD, gold); c = q * 0.10; gM = 0.2; gE = q * bd * (0.55 + 0.6 * vDa.y); } }
  else if (kd < 3.5) { c = mix(vec3(0.018, 0.019, 0.024), vec3(0.055, 0.030, 0.010), gold); gR = 0.26; gM = 0.1; float s = smoothstep(0.004, 0.001, abs(z - 0.226)) + smoothstep(0.004, 0.001, abs(z - 0.303)); c = mix(c, mix(vec3(0.5), vec3(1.0, 0.66, 0.2), gold), s); gM = mix(gM, 1.0, s); }
  else {                                                                     // 鏢翼：深色半透明感的塑膠，小丑的菱格紋，邊緣一圈霓虹
    float x = vK.z, lim = z < 0.334 ? mix(0.006, 0.050, clamp((z - 0.302) / 0.032, 0.0, 1.0)) : z < 0.352 ? mix(0.050, 0.058, (z - 0.334) / 0.018) : z < 0.400 ? 0.0595 : mix(0.060, 0.051, (z - 0.400) / 0.020), ed = min(lim - x, 0.420 - z), px = max(fwidth(x), pz);
    vec2 q = vec2(x - 0.001, z - 0.362) / vec2(0.0215, 0.031); vec2 d = vec2(q.x + q.y, q.x - q.y); float ck = mod(floor(d.x) + floor(d.y), 2.0), ln = min(abs(fract(d.x + 0.5) - 0.5), abs(fract(d.y + 0.5) - 0.5));
    vec3 A = mix(MG, vec3(1.0, 0.46, 0.05), gold), Bc = mix(CY, vec3(0.05, 0.02, 0.0), gold); c = ck > 0.5 ? A * 0.16 : mix(vec3(0.010, 0.012, 0.022), vec3(0.012, 0.007, 0.004), gold); gR = 0.50;
    vec3 ec = mix(sin(an) + x > 0.02 ? CY : CY, GD, gold); float core = clamp((0.0021 - ed) / max(px, 0.0002) + 0.5, 0.0, 1.0) * min(1.0, 0.0042 / max(px, 0.0002) + 0.3);
    gE = ec * (core * 1.05 + exp(-ed * 210.0) * 0.34) + 0.10 * core + (ck > 0.5 ? A : Bc * 0.35) * 0.13 + mix(MG, GD, gold) * smoothstep(0.10, 0.03, ln) * 0.10; gE *= 0.72 + 0.7 * vDa.y;
    dEdge = core * 1.05 + exp(-ed * 210.0) * 0.34; dPaint = (ck > 0.5 ? A : Bc * 0.35) * 0.13 + mix(MG, GD, gold) * smoothstep(0.10, 0.03, ln) * 0.10; }
#ifdef PC_BAKING
  gK = 0.0; if (kd > 3.5) { c = dPaint; gK = min(1.0, dEdge / 1.39); } else gK = min(dBand, 1.0);
#endif
  if (vDa.y > 0.0) gE += mix(CY, GD, gold) * vDa.y * 0.10 * pow(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 2.0);`,
    DART_LIVE = `
  if (vK.x > 3.5) { gE = (c + mix(CY, GD, vDa.x) * (gK * 1.39) + 0.10 * smoothstep(0.55, 0.80, gK)) * (0.72 + 0.7 * vDa.y); c *= 1.15; } else if (gK > 0.0) { vec3 q = mix(vK.z > 0.5 ? CY : MG, GD, vDa.x); gE = q * gK * (0.55 + 0.6 * vDa.y); c = mix(c, q * 0.10, gK); gM *= 1.0 - 0.8 * gK; }
  if (vDa.y > 0.0) gE += mix(CY, GD, vDa.x) * vDa.y * 0.10 * pow(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 2.0);`,
    /* 飛鏢在貼圖（1024）裡的位置：普通的在左半、金的在右半；上面一條是鏢身（鏢針、鏢桿壓短，滾花拉長），下面一塊是鏢翼 */
    DART_UV = '((aK.x < 3.5 ? vec2(4.0 + (aK.w < 0.0745 ? aK.w / 0.0745 * 30.0 : aK.w < 0.2145 ? 32.0 + (aK.w - 0.0745) / 0.14 * 400.0 : 434.0 + (aK.w - 0.2145) / 0.1155 * 68.0), 4.0 + aK.z * 224.0) : vec2(4.0 + (aK.w - 0.302) / 0.118 * 256.0, 238.0 + aK.z / 0.0605 * 122.0)) + vec2(512.0 * aDa.x, 0.0)) / 1024.0';
  function dartInit() {
    const n = NDART + 1, g = dartGeo(); aDa = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); aDb = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('aDa', aDa); g.setAttribute('aDb', aDb);
    const m = material('dart', { bake: 'dartkit/dart', live: DART_LIVE, pc: { uv: DART_UV, uvHead: 'attribute vec4 aK, aDa;', vary: [{ aDa: [0, 0, 0, 0] }, { aDa: [1, 0, 0, 0] }] }, inst: true, u: HU, head: 'varying vec4 vDa;', surf: DART_SURF, vhead: 'attribute vec4 aDa, aDb; varying vec4 vDa; uniform float uHF;', vend: 'if (aDa.z > 0.5) { mvPosition = instanceMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition; vWp = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz; ' + HPROJ + ' }', vert: 'vDa = aDa; { float b = position.z / 0.42; transformed.xy += aDb.xy * b * b * 0.42; }', post: 'if (vK.x > 3.5) { vec3 r = outgoingLight - totalEmissiveRadiance; outgoingLight = totalEmissiveRadiance + min(r, diffuseColor.rgb * 1.4 + 0.022); }', light: { env: .95 } });
    { const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old(s, r); s.vertexShader = s.vertexShader.replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nif (aDa.z > 0.5) transformedNormal = mat3(instanceMatrix) * objectNormal;'); }; }      // 手上那支鏢的矩陣是鏡頭座標
    dartMesh = new T.InstancedMesh(g, m, n); dartMesh.name = 'Darts'; dartMesh.frustumCulled = false; dartMesh.castShadow = dartMesh.receiveShadow = false; wear(dartMesh); D.root.add(dartMesh);
    for (let i = 0; i < NDART; i++) darts.push(new Dart(i)); for (let i = 0; i < n; i++) dartMesh.setMatrixAt(i, HID); D.dartGeo = g;
  }
  const HID = new T.Matrix4().makeScale(0, 0, 0), UP = new V3(0, 1, 0);
  /* 一支飛鏢。插住以後：打到的瞬間上下抖（快、會停）、再慢慢微幅晃；wobble(k) = 搖搖欲墜，k 越大垂得越低 */
  function Dart(i) { this.i = i; this.on = false; this.gold = 0; this.tip = new V3(); this.dir = new V3(0, 0, -1); this.roll = 0; this.scale = 1; this.lit = 0; this.stuck = false; this.t = 9; this.wob = 0; this.wobA = 0; this.fall = 0; this.vy = 0; this.spin = 0; this.ph = rnd() * TAU; this.m = new T.Matrix4(); this.rx = this.ry = 0; this.grow = 1; }
  Dart.prototype = {
    show(on, kind) { this.on = !!on; if (kind) this.gold = kind === 'gold' ? 1 : 0; if (!on) { this.stuck = false; this.wob = this.wobA = this.fall = 0; this.lit = 0; } this.put(); return this; },
    pose(p, d, roll, scale) { if (carry.t > 0 && !scale) { this.grow = carry.k; carry.t = 0; } this.stuck = false; this.fall = 0; this.wob = this.wobA = 0; this.t = 9; this.rx = this.ry = 0; this.tip.copy(p); this.dir.copy(d).normalize(); this.roll = roll || 0; this.scale = scale || this.grow; this.put(); return this; },
    stick(p, d) { this.grow = 1; this.tip.copy(p); this.dir.copy(d).normalize(); this.scale = 1; this.stuck = true; this.fall = 0; this.wob = this.wobA = 0; this.t = 0; this.ph = rnd() * .6 - .3; this.put(); return this; },
    wobble(k) { this.wob = k; return this; },
    drop() { if (this.fall) return this; this.stuck = false; this.fall = 1; this.vel = new V3((rnd() - .5) * .3, .15, .9); this.wob = 0; this.spin = -2.2 - rnd() * 1.6; return this; },
    glow(k) { this.lit = k; return this; },
    matrix(m) { return m.copy(this.m); },
    get tail() { return V4.set(0, 0, LEN).applyMatrix4(this.m); },
    put() {
      const m = this.m; if (!this.on) { dartMesh.setMatrixAt(this.i, HID); dartMesh.instanceMatrix.needsUpdate = true; return; }
      V1.copy(this.dir).negate(); V2.crossVectors(Math.abs(V1.y) > .97 ? V4.set(0, 0, -1) : UP, V1).normalize(); V4.crossVectors(V1, V2); M1.makeBasis(V2, V4, V1); Q1.setFromRotationMatrix(M1); if (this.rx || this.ry) Q1.multiply(Q2.setFromEuler(EU.set(this.rx, this.ry, 0))); if (this.roll) Q1.multiply(Q2.setFromAxisAngle(ZA, this.roll)); m.compose(this.tip, Q1, V1.setScalar(this.scale));
      dartMesh.setMatrixAt(this.i, m); dartMesh.instanceMatrix.needsUpdate = true;
    },
    step(dt, t) {
      if (this.grow < 1) this.grow = Math.min(1, this.grow + dt * 2.6);
      let bx = 0, by = 0;
      if (this.stuck) {
        this.t += dt; const e = this.t, q = Math.exp(-e * 5.2), s = Math.exp(-e * 1.7), sw = Math.sin(e * 96) * q; by = .20 * sw; bx = .07 * Math.sin(e * 83 + 1) * q; this.rx = .085 * Math.sin(e * 38) * Math.exp(-e * 4.2) + .012 * Math.sin(e * 15) * s; this.ry = .030 * Math.sin(e * 31 + this.ph) * Math.exp(-e * 4.2);
        this.wobA += (this.wob - this.wobA) * Math.min(1, dt * 6); if (this.wobA > .002) { const w = this.wobA; this.rx += w * (.20 + .16 * Math.sin(t * 4.6) + .07 * Math.sin(t * 11.3)); this.ry += w * (.13 * Math.sin(t * 3.7 + 1) + .05 * Math.sin(t * 9.1)); by += w * .04 * Math.sin(t * 23); }
        this.put();
      } else if (this.fall) { this.vel.y -= 11 * dt; this.tip.addScaledVector(this.vel, dt); this.rx += this.spin * dt; if (this.tip.y < .03) { this.tip.y = .03; if (Math.abs(this.vel.y) > 1.2) { this.vel.y *= -.32; this.vel.x *= .6; this.vel.z *= .6; this.spin *= -.5; } else { this.vel.set(0, 0, 0); this.spin = 0; } } this.put(); }
      const i = this.i; aDa.setXYZW(i, this.gold, this.lit, 0, 0); aDb.setXYZW(i, bx, by, 0, 0);
    }
  };
  const ZA = new V3(0, 0, 1);
  D.dart = i => darts[i];
  function dartUpdate(dt, t) {
    carry.t = Math.max(0, carry.t - dt); let n = 0; darts.forEach(d => { d.step(dt, t); if (d.on && d.stuck && Math.abs(d.tip.z - D.C.z) < .05 && n < 9) { const e = d.tail; BU.uSh.value[n++].set((d.tip.x - D.C.x) / MM, (d.tip.y - D.C.y) / MM, (e.x - D.C.x) / MM * .8 + (d.tip.x - D.C.x) / MM * .2, (e.y - D.C.y) / MM - 16); } }); BU.uShN.value = n; aDa.needsUpdate = aDb.needsUpdate = true;
  }
  function dartReset() { darts.forEach(d => d.show(false)); }

  /* ==================== 皮袋 ====================
   * 種類 0 外面　1 裡面（同一種皮）　2 縮口繩。袋口的形狀由 open 算：關著時皺褶往中間擠，打開時被拉平、邊緣外翻，不是把圓放大。
   * 顏色、袋口的紅滾邊、縮口繩、正面那塊鏢靶補丁，都跟小丑腰上那個（creatures/clown.js 的 LEATHER_GLSL）一樣 */
  const LEATHER = (a, b) => `
  float kd = floor(vK.x + 0.5);
  if (kd < 1.5) {${a}
    float v = vK.w, u = vK.z, cap = smoothstep(0.58, 0.82, v), fold = mix(vFold, 0.45, cap); vec2 pl = vec2(cos(u * 6.28318), sin(u * 6.28318)) * (1.0 - v); vec3 a = mix(texture2D(tLeather, vec2(u * 5.0, v * 2.4)), texture2D(tLeather, pl * 1.6), cap).rgb;      // 袋底改用平面的座標，花紋才不會往中心擠成放射狀
    float n1 = mix(texture2D(tNoise, vec2(u * 2.0, v * 0.85) + 0.13).r * 0.62 + texture2D(tNoise, vec2(u * 5.0, v * 1.9) + 0.57).g * 0.38, texture2D(tNoise, pl * 0.9 + 0.31).r, cap), n2 = mix(texture2D(tNoise, vec2(u * 11.0, v * 4.6) + 0.2).g, texture2D(tNoise, pl * 3.1 + 0.71).g, cap), cr = smoothstep(0.045, 0.0, abs(texture2D(tNoise, vec2(u * 6.0, v * 2.1) + 0.4).b - 0.5)) * (1.0 - cap);
    c = mix(${lin(0x8a552d)}, ${lin(0x43260f)}, smoothstep(0.34, 0.74, n1)); c = mix(c, ${lin(0xb07c46)}, smoothstep(0.50, 0.80, n2) * 0.22); c *= 0.72 + 0.56 * LG; c *= mix(0.55, 1.05, smoothstep(-0.8, 0.5, fold)); c = mix(c, c * 1.4 + 0.004, smoothstep(0.45, 0.95, fold) * 0.5); c *= 1.0 - 0.16 * cr;
    gR = 0.76 + 0.10 * (a.g - 0.5) - 0.08 * smoothstep(0.4, 1.0, fold); gH = (a.r - 0.5) * 0.0014 * uScale * (1.0 - cap) - cr * 0.0010 * uScale; gO = mix(0.5, 1.0, smoothstep(-0.9, 0.4, fold));
    float s = abs(fract(u * 2.0 + 0.25) - 0.5) * 2.0 + step(0.80, v), st = smoothstep(0.016, 0.009, abs(s - 0.050)) * smoothstep(0.30, 0.36, fract(v * 34.0)) * smoothstep(1.0, 0.94, fract(v * 34.0)), sm = smoothstep(0.020, 0.006, s); gH -= sm * 0.008 * uScale; c *= 1.0 - 0.55 * sm; c = mix(c, vec3(0.42, 0.31, 0.17), st * 0.85);      // 車縫線
    if (kd < 0.5) { vec2 p = vec2((u - 0.25) * 1.29, (v - 0.60) * 0.57); float r = length(p) / 0.092, w = atan(p.x, p.y) / 6.28318 * 10.0; vec3 cb = mod(floor(w + 10.0), 2.0) < 0.5 ? ${lin(0xd6c08c)} : ${lin(0x241a14)}; cb = mix(cb, ${lin(0xb5241b)}, max(smoothstep(0.80, 0.84, r), 1.0 - smoothstep(0.22, 0.26, r))); c = mix(c, cb * (0.65 + 0.6 * n1), (1.0 - smoothstep(0.98, 1.02, r)) * (0.9 - 0.5 * smoothstep(0.5, 0.7, n2))); }      // 補丁：小鏢靶
    else gO *= mix(1.0, 0.46, smoothstep(0.02, 0.95, v));
    { float bt = abs(v - 0.80); c *= 1.0 - 0.55 * smoothstep(0.012, 0.003, bt); c = mix(c, vec3(0.42, 0.31, 0.17), smoothstep(0.006, 0.003, abs(bt - 0.022)) * step(0.4, fract(u * 64.0)) * 0.8); gH -= 0.006 * smoothstep(0.012, 0.003, bt) * uScale; }      // 圓底一圈的縫
    c = mix(c, ${lin(0xb2221b)} * (0.7 + 0.5 * n1), smoothstep(kd < 0.5 ? 0.050 : 0.034, kd < 0.5 ? 0.040 : 0.026, v) * 0.85);
${b}  } else { float t = vK.w * 502.65 + vK.z * 6.2832, s = 0.5 + 0.5 * sin(t); c = mix(${lin(0x7d5c2a)}, ${lin(0xcaa85e)}, s) * (0.7 + 0.5 * nz(vK.zw * vec2(1.0, 9.0))); gR = 0.85; gH = 0.006 * s * uScale; gO = 0.55 + 0.45 * s; }`;
  /* 袋子是軟的。uGA、uGB：兩個拳頭抓著袋口的左右兩角（局部座標，w = 抓多緊），那一塊皮就收進拳頭裡，邊緣從虎口露出來一點。
   *   uSoft：整個袋子照 uC 五個點（0 袋口 → 4 袋底）彎；uLimp：裡面是空的，壓扁、皺成一條一條；uPin：x 袋口、y 袋底被抓成一束 */
  const BAG_V = `attribute vec4 aX; uniform float uOpen, uScale, uSoft, uLimp; uniform vec4 uGA, uGB; uniform vec3 uC0, uC1, uC2, uC3, uC4; uniform vec2 uPin; varying float vFold;
float bagFold(float a, float v){ return sin(a * 9.0 + 1.3 * sin(v * 3.0) * (1.0 - uLimp)) * 0.62 + sin(a * 17.0 + 2.0 + v * 2.0) * 0.30 + sin(a * 5.0 - 1.0) * 0.18; }
/* 外面：v = 0 袋口的荷葉邊、1 袋底。原點在袋口，袋身往 -y */
vec3 pouch0(float a, float v, out float fold){ float o = uOpen, y = v < 0.22 ? mix(0.0, -0.075, v / 0.22) : mix(-0.075, -0.52, (v - 0.22) / 0.78), t = (v - 0.22) / 0.78; fold = bagFold(a, v * 1.5);
  float neck = mix(0.052, 0.150, o), r = v < 0.22 ? mix(mix(0.105, 0.178, o), neck, smoothstep(0.0, 1.0, v / 0.22)) : mix(neck, 0.205 * sqrt(max(0.0, 1.0 - pow(max(0.0, (t - 0.55) / 0.45), 2.6))) , smoothstep(0.0, 0.42, t)); float amp = mix(0.26, 0.07, o) * (v < 0.22 ? 1.0 : exp(-t * 3.2)) + 0.018; r *= 1.0 + amp * fold; return vec3(cos(a) * r, y + 0.010 * sin(a * 9.0) * step(v, 0.02), sin(a) * r * 0.92); }
/* 裡面：v = 0 跟袋口同一圈、1 是袋底 */
vec3 inner0(float a, float v, out float fold){ fold = bagFold(a, v * 2.0); float o = uOpen, k = smoothstep(0.18, 0.62, v), r = mix(mix(mix(0.105, 0.178, o), mix(0.044, 0.142, o), smoothstep(0.0, 0.165, v)), 0.172, k); r *= 1.0 + (mix(0.26, 0.07, o) + 0.018) * (1.0 - k) * fold; float t = clamp((v - 0.62) / 0.38, 0.0, 1.0); r *= sqrt(max(0.0, 1.0 - pow(t, 2.4))); return vec3(cos(a) * r, mix(0.010 * sin(a * 9.0), -0.480, min(1.0, v * 1.04)), sin(a) * r * 0.92); }
vec3 bagSoft(vec3 p, float a, float v, float f){
  float q = 1.0 - smoothstep(0.0, 0.62, v), ca = acos(clamp(cos(a), -1.0, 1.0)), wa = uGA.w * q * exp(-ca * ca * 4.5), wb = uGB.w * q * exp(-(3.14159 - ca) * (3.14159 - ca) * 4.5); vec3 tuft = vec3(0.10 * p.x, 0.045 * (1.0 - smoothstep(0.0, 0.24, v)), 0.22 * p.z);
  p = mix(p, uGA.xyz + tuft, smoothstep(0.0, 0.85, wa)); p = mix(p, uGB.xyz + tuft, smoothstep(0.0, 0.85, wb));
  if (uSoft > 0.001) {
    float s = clamp(-p.y / 0.52, 0.0, 1.0), x = s * 4.0, i = min(floor(x), 3.0), t = x - i; int k = int(i); vec3 c1 = k == 0 ? uC0 : k == 1 ? uC1 : k == 2 ? uC2 : uC3, c2 = k == 0 ? uC1 : k == 1 ? uC2 : k == 2 ? uC3 : uC4, c0 = k == 0 ? 2.0 * uC0 - uC1 : k == 1 ? uC0 : k == 2 ? uC1 : uC2, c3 = k == 3 ? 2.0 * uC4 - uC3 : k == 2 ? uC4 : k == 1 ? uC3 : uC2;
    vec3 m1 = (c2 - c0) * 0.5, m2 = (c3 - c1) * 0.5; float t2 = t * t, t3 = t2 * t; vec3 C = (2.0 * t3 - 3.0 * t2 + 1.0) * c1 + (t3 - 2.0 * t2 + t) * m1 + (3.0 * t2 - 2.0 * t3) * c2 + (t3 - t2) * m2, D = normalize((6.0 * t2 - 6.0 * t) * (c1 - c2) + (3.0 * t2 - 4.0 * t + 1.0) * m1 + (3.0 * t2 - 2.0 * t) * m2 + vec3(0.0, -1e-5, 0.0));
    vec3 Z = vec3(0.0, 0.0, 1.0) - D * D.z; Z = normalize(Z + vec3(0.0, 1e-4, 0.0)); vec3 X = cross(Z, D);
    float g = mix(1.0, 0.16 + 0.84 * smoothstep(0.02, 0.50, s), uPin.x) * mix(1.0, 0.13 + 0.87 * smoothstep(0.0, 0.55, 1.0 - s), uPin.y), w = uLimp * (1.0 - 0.6 * (uPin.x * (1.0 - s) + uPin.y * s));      // 空的皮袋：前後塌下去，左右攤開，縱向的皺摺變深；抓著的那一端收成一束
    vec2 r = p.xz * g; r *= 1.0 + 0.20 * w * f; r.y = mix(r.y, r.y * 0.30 + 0.030 * sin(p.x * 34.0 + 5.0 * s) * (0.4 + 0.6 * s), w); r.x *= mix(1.0, 0.90, w);
    p = mix(p, C + X * r.x + Z * r.y, uSoft);
  }
  return p; }
vec3 pouch(float a, float v, out float f){ vec3 p = pouch0(a, v, f); return bagSoft(p, a, v, f); }
vec3 inner(float a, float v, out float f){ vec3 p = inner0(a, v, f); return bagSoft(p * vec3(0.985, 1.0, 0.985), a, v, f); }`;
  const BAG_POS = `
  float av = aK.w, aa = aK.z * 6.2831853, ff; vec3 p0, pa, pv;
  if (aK.x < 0.5) { p0 = pouch(aa, av, ff); vFold = ff; pa = pouch(aa + 0.01, av, ff) - p0; pv = pouch(aa, min(av + 0.01, 1.0), ff) - pouch(aa, max(av - 0.01, 0.0), ff); }
  else if (aK.x < 1.5) { p0 = inner(aa, av, ff); vFold = ff; pa = inner(aa + 0.01, av, ff) - p0; pv = inner(aa, av + 0.01, ff) - p0; }
  else { vFold = 0.6; p0 = position; pa = vec3(0.0); pv = vec3(0.0); if (aX.w > 0.5) { float th = aX.y * 6.2831853; vec3 c0 = pouch(aX.x * 6.2831853, 0.22, ff), c1 = pouch(aX.x * 6.2831853 + 0.02, 0.22, ff), T1 = normalize(c1 - c0), m0 = pouch(aX.x * 6.2831853 + 3.14159265, 0.22, ff), N1 = normalize(c0 - m0), B1 = cross(T1, N1); objectNormal = N1 * cos(th) + B1 * sin(th); p0 = c0 + N1 * (aX.z * 0.6 + 0.004 * sin(aX.x * 60.0)) + objectNormal * aX.z; } }
  if (aK.x < 1.5) { objectNormal = cross(pa, pv); float nl = length(objectNormal); objectNormal = nl > 1e-9 ? objectNormal / nl : vec3(0.0, aK.x < 0.5 ? -1.0 : 1.0, 0.0); if (aK.x > 0.5) { if (dot(objectNormal.xz, p0.xz) > 0.0) objectNormal = -objectNormal; } else if (uSoft < 0.5 && uGA.w + uGB.w < 0.01 && dot(objectNormal, vec3(p0.x, 0.02, p0.z)) < 0.0 && av > 0.2) objectNormal = -objectNormal; }`;
  function bagGeo() {
    const P = new Pile(), out = [0, .07, .14, .22, .28, .36, .48, .64, .80, .92, 1], ins = [0, .05, .11, .17, .32, .50, .66, .80, .91, .97, 1];
    P.surf(40, out.length - 1, (u, v) => ({ p: [0, 0, 0], n: [0, 0, 1], k: [0, 1, u, out[Math.round(v * (out.length - 1))]] }));
    P.surf(40, ins.length - 1, (u, v) => ({ p: [0, 0, 0], n: [0, 0, 1], k: [1, 1, u, ins[Math.round(v * (ins.length - 1))]] }));
    P.surf(40, 3, (u, v) => ({ p: [0, 0, 0], n: [0, 0, 1], k: [2, 1, v, u], x: [u, v, .0075, 1] }));      // 縮口繩
    return P.geo();
  }
  let bagM = null, away = null; const BGU = { uOpen: { value: 0 }, uScale: { value: 1 }, uSoft: { value: 0 }, uLimp: { value: 0 }, uPin: { value: new T.Vector2() }, uGA: { value: new T.Vector4() }, uGB: { value: new T.Vector4() }, uC0: { value: new V3() }, uC1: { value: new V3() }, uC2: { value: new V3() }, uC3: { value: new V3() }, uC4: { value: new V3() } }, BOT = -.440;
  D.bag = { get open() { return BGU.uOpen.value; }, set open(k) { BGU.uOpen.value = clamp(k, 0, 1); }, show(on) { if (bagM) bagM.visible = !!on; }, place(p, q, s, sy) { bagM.position.copy(p); if (q) bagM.quaternion.copy(q); bagM.scale.set(s || 1, (s || 1) * (sy || 1), s || 1); bagM.updateMatrixWorld(true); BGU.uSoft.value = BGU.uLimp.value = BGU.uGA.value.w = BGU.uGB.value.w = 0; BGU.uPin.value.set(0, 0); },
    /* 兩個拳頭的位置（世界）、抓多緊；place 之後呼叫 */
    grab(a, wa, b, wb) { bagM.worldToLocal(V6.copy(a)); BGU.uGA.value.set(V6.x, V6.y, V6.z, wa); bagM.worldToLocal(V6.copy(b)); BGU.uGB.value.set(V6.x, V6.y, V6.z, wb); },
    /* 整個袋子照五個點彎（世界座標，0 袋口 → 4 袋底） */
    soft(pts, k, limp, pt, pb) { pts.forEach((p, i) => bagM.worldToLocal(BGU['uC' + i].value.copy(p))); BGU.uSoft.value = k; BGU.uLimp.value = limp; BGU.uPin.value.set(pt, pb); },
    /* 場上打開給玩家看：只留袋子與飛鏢，其他道具先收起來 */
    nest(on) { if (!!on === !!away) return; if (on) { D.show(true); away = D.root.children.filter(o => o.visible && o !== bagM && o !== dartMesh); away.forEach(o => { o.visible = false; }); } else { away.forEach(o => { o.visible = true; }); away = null; DV.forEach((q, i) => { darts[i].show(false).scale = 1; }); D.show(false); } },      // 袋子裡的飛鏢一起收掉，不然會留在酒館的半空中
    /* 三支飛鏢插在袋子裡，尾翼從袋口岔出來 */
    darts(k) { bagM.updateMatrixWorld(true); const s = bagM.scale.x; DV.forEach((q, i) => { V6.set(q[0], BOT + .015, -q[1]).applyMatrix4(bagM.matrixWorld); V7.set(q[2], .02, -q[3]).applyMatrix4(bagM.matrixWorld); V7.sub(V6).negate(); darts[i].show(k > .01, 'steel'); darts[i].pose(V6, V7, q[4], s * q[5] * k); }); } };
  const DV = [[-.020, -.118, .118, .108, .55, 1.10], [.018, -.126, .158, .012, .25, 1.02], [.012, -.116, -.128, .092, .95, 1.06]];      // [尖端 x, y, 袋口那裡的 x, y, 自轉, 大小]
  const V6 = new V3(), V7 = new V3();
  function bagInit() {
    bagM = new T.Mesh(bagGeo(), material('bag', { u: BGU, vhead: BAG_V, vnorm: BAG_POS, vert: 'transformed = p0;', head: '\n#ifdef PC_BAKING\n#define LG 0.5\n#else\n#define LG a.r\n#endif\nvarying float vFold; uniform float uOpen, uScale; uniform sampler2D tLeather;', surf: LEATHER('', ''), light: { env: .35 }, mat: { side: T.DoubleSide },
      // 皮面查圖（貼圖座標就是繞幾圈、多深），再疊一次皮革細紋；裡外各一塊；繩子是著色器畫的
      bake: 'dartkit/bag', live: LEATHER('gO = gK; float lg = mix(texture2D(tLeather, vec2(vK.z * 5.0, vK.w * 2.4)).r, texture2D(tLeather, vec2(cos(vK.z * 6.28318), sin(vK.z * 6.28318)) * (1.0 - vK.w) * 1.6).r, smoothstep(0.58, 0.82, vK.w)); c *= (0.72 + 0.56 * lg) * 1.5; gR = max(gR, 0.84);\n#if 0\n', '\n#endif\n'),
      pc: { uv: '(aK.x > 1.5 ? vec2(-2.0) : vec2(4.0 + aK.z * 1016.0, aK.x < 0.5 ? 372.0 + aK.w * 296.0 : 676.0 + aK.w * 344.0) / 1024.0)', uvHead: 'attribute vec4 aK;', bake: () => { const v = [BGU.uOpen.value, BGU.uScale.value]; BGU.uOpen.value = .6; return () => { BGU.uOpen.value = v[0]; BGU.uScale.value = v[1]; }; } } }));
    bagM.name = 'DartBag'; wear(bagM); bagM.frustumCulled = false; bagM.castShadow = bagM.receiveShadow = false; bagM.visible = false; D.root.add(bagM);
  }

  /* ==================== 搞笑道具：橡皮雞、上發條的假牙 ==================== */
  const gags = {};
  const RUBBER_V = `attribute vec4 aX; varying vec4 vX; uniform vec4 uSq; uniform vec3 uFlop;
/* 橡皮雞：握住的脖子是原點。捏下去脖子變細、氣擠到頭和肚子；頭、腳軟趴趴地慢半拍 */
vec3 chick(vec3 p){ float s = uSq.x, n = exp(-(p.y + 0.02) * (p.y + 0.02) * 178.0), b = exp(-(p.y + 0.27) * (p.y + 0.27) * 59.0), h = smoothstep(0.08, 0.17, p.y); p.xz *= 1.0 - 0.42 * max(s, 0.0) * n + 0.24 * s * b; if (h > 0.0) { vec3 c = vec3(0.0, 0.160, -0.015); p = c + (p - c) * (1.0 + 0.16 * s * h); } p.y -= 0.03 * s * b; p.z += 0.012 * sin(p.y * 40.0 + uSq.y * 30.0) * abs(s) * (1.0 - h);
  float up = step(0.0, p.y), L = up > 0.5 ? max(p.y - 0.03, 0.0) : max(-0.06 - p.y, 0.0), fl = length(uFlop.xz), k = fl * (up > 0.5 ? 6.0 : 1.5);
  if (L > 0.0 && k > 0.02) { vec2 d = uFlop.xz / fl; float q = dot(p.xz, d), an = k * L, sg = up > 0.5 ? 1.0 : -1.0; p.xz += d * ((1.0 - cos(an)) / k + q * (cos(an) - 1.0)); p.y = (up > 0.5 ? 0.03 : -0.06) + sg * (sin(an) / k - q * sin(an)); }      // 彎的時候長度不變，不會被拉成麵條
  return p; }`;
  function chickenGeo() {
    const M = new SG.SDF.Model({ fixed: true, cell: .0065, soft: .01, matSoft: .003, aoScale: .05, aoAmt: .9, dispMax: .002 }), P = SG.SDF.P; M.bone('a', null, [0, 0, 0]);
    const Y = [.80, .47, .06], R = [.62, .02, .015], O = [.86, .25, .02], K = [.10, .008, .010]; [['y', Y], ['r', R], ['o', O], ['k', K]].forEach(q => M.mat(q[0], { color: q[1] })); const add = (p, m, k) => M.add(p, { bone: 'a', mat: m, k: k });
    add(P.ellipsoid([0, -.275, -.004], [.098, .135, .090]), 'y', .02); add(P.ellipsoid([0, -.345, .010], [.090, .085, .088]), 'y', .03); add(P.ellipsoid([0, -.225, -.040], [.066, .080, .055]), 'y', .03);      // 肚子、屁股、胸
    add(P.chain([[0, -.17, .004, .050], [0, -.09, .008, .036], [0, .0, .004, .030], [.002, .08, -.002, .030], [0, .125, -.010, .036]]), 'y', .025);                                                                     // 細長的脖子
    add(P.ellipsoid([0, .165, -.018], [.047, .052, .055]), 'y', .018); [-1, 1].forEach(s => { add(P.ellipsoid([s * .026, .186, -.050], [.021, .022, .018]), 'y', .008); });                                               // 頭、凸凸的眼窩
    add(P.cone([0, .160, -.055], [0, .172, -.142], .025, .007), 'o', .006); add(P.cone([0, .128, -.050], [0, .078, -.112], .021, .008), 'o', .006); add(P.ellipsoid([0, .142, -.066], [.017, .022, .026]), 'k', .004);     // 張得老大的嘴
    [[.215, -.052, .015], [.232, -.020, .019], [.222, .014, .017], [.196, .038, .013]].forEach(q => { add(P.sphere([0, q[0], q[1]], q[2]), 'r', .006); add(P.cone([0, .185, q[1] * .6 - .008], [0, q[0], q[1]], .012, q[2] * .8), 'r', .006); });      // 雞冠
    [-1, 1].forEach(s => { add(P.cone([s * .010, .118, -.055], [s * .015, .080, -.062], .008, .013), 'r', .006); });                                                                                                                 // 肉垂
    [-1, 1].forEach(s => {                                                                                                                                                                                                                  // 光禿禿的小翅膀、細腿、大腳
      add(P.cone([s * .078, -.200, .000], [s * .128, -.262, -.012], .026, .020), 'y', .016); add(P.cone([s * .128, -.262, -.012], [s * .112, -.325, -.030], .019, .010), 'y', .010); add(P.cone([s * .112, -.325, -.03], [s * .128, -.350, -.036], .008, .005), 'y', .006); add(P.cone([s * .112, -.325, -.03], [s * .108, -.356, -.040], .008, .005), 'y', .006);
      add(P.cone([s * .045, -.375, .006], [s * .056, -.455, -.012], .040, .019), 'y', .02); add(P.cone([s * .056, -.455, -.012], [s * .060, -.610, .004], .0115, .0095), 'o', .008); add(P.sphere([s * .058, -.530, -.006], .0135), 'o', .006);
      [[-.030, -.062], [.004, -.074], [.036, -.058], [.002, .034]].forEach(q => { add(P.cone([s * .060, -.615, .002], [s * .060 + q[0], -.632, q[1]], .0105, .0075), 'o', .008); add(P.sphere([s * .060 + q[0], -.632, q[1]], .0088), 'o', .004); });
    });
    [-1, 0, 1].forEach(s => add(P.cone([0, -.360, .080], [s * .030, -.318 + .012 * (1 - Math.abs(s)), .142], .018, .009), 'y', .012));
    M.build(); return SG.SDF.slim(M.geometry, 'darts', 'chicken');
  }
  const eyeBall = (S, c, r, part, dir) => S.surf(14, 9, (u, v) => { const a = u * TAU, b = v * Math.PI, z = unit(dir), x = unit(cross([0, 1, 0], z)), y = cross(z, x), d = [0, 1, 2].map(i => x[i] * Math.sin(b) * Math.cos(a) + y[i] * Math.sin(b) * Math.sin(a) + z[i] * Math.cos(b)); return { p: c.map((q, i) => q + d[i] * r), n: d, k: [part, 1, b, a], x: [.9, .9, .86, 0] }; });
  /* 把雕好的（顏色在頂點上）跟直接寫的拼成一個幾何：aK = 種類、遮蔽；aX = 顏色 */
  function joinGeo(g, S, kind) {
    const sg = S.geo(), A = g.attributes, n0 = A.position.count, n1 = sg.attributes.position.count, n = n0 + n1, P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 4), X = new Float32Array(n * 4), I = [];
    for (let i = 0; i < n0; i++) { P[i * 3] = A.position.getX(i); P[i * 3 + 1] = A.position.getY(i); P[i * 3 + 2] = A.position.getZ(i); N[i * 3] = A.normal.getX(i); N[i * 3 + 1] = A.normal.getY(i); N[i * 3 + 2] = A.normal.getZ(i); K[i * 4] = kind; K[i * 4 + 1] = A.aD ? A.aD.getW(i) : 1; X[i * 4] = A.color.getX(i); X[i * 4 + 1] = A.color.getY(i); X[i * 4 + 2] = A.color.getZ(i); }
    P.set(sg.attributes.position.array, n0 * 3); N.set(sg.attributes.normal.array, n0 * 3); K.set(sg.attributes.aK.array, n0 * 4); if (sg.attributes.aX) X.set(sg.attributes.aX.array, n0 * 4);
    for (let i = 0; i < g.index.count; i++) I.push(g.index.array[i]); for (let i = 0; i < sg.index.count; i++) I.push(n0 + sg.index.array[i]);
    const o = new T.BufferGeometry(); [['position', P, 3], ['normal', N, 3], ['aK', K, 4], ['aX', X, 4]].forEach(q => o.setAttribute(q[0], new T.BufferAttribute(q[1], q[2]))); o.setIndex(I); o.computeBoundingSphere(); return o;
  }
  const RUBBER = `
  float kd = floor(vK.x + 0.5); c = vX.rgb; gR = 0.34; gO = mix(0.35, 1.0, vK.y);
  if (kd < 0.5) {                                                            // 橡皮：拔過毛的小疙瘩、模具的接縫線、摺痕處泛白
    float red = smoothstep(0.30, 0.12, c.g), org = smoothstep(0.36, 0.28, c.g) * (1.0 - red); float py = vLp.y * 92.0; vec2 q = vec2(atan(vLp.x, -vLp.z) * 5.6 + floor(py) * 0.37, py) * vec2(1.6, 1.0), qi = floor(q); vec2 g = fract(q) - 0.5 - (vec2(h2(qi), h2(qi + 4.1)) - 0.5) * 0.5; float dots = smoothstep(0.26, 0.06, length(g)) * step(0.28, h2(qi + 8.8)) * (1.0 - red) * (1.0 - org) * smoothstep(0.10, 0.02, vLp.y) * smoothstep(0.7, 0.25, fwidth(q.y));
    gH = dots * 0.0008; c *= 1.0 + 0.07 * dots; float seam = smoothstep(0.0022, 0.0006, abs(vLp.x)) * step(0.15, abs(vLn.z)); gH += seam * 0.0008; c *= 0.94 + 0.12 * nz(vLp.xy * 1.6); c = mix(c, c * vec3(1.0, 0.72, 0.42), smoothstep(0.75, 0.35, vK.y) * 0.8); c = mix(c, vec3(0.95, 0.70, 0.22), max(uSq.x, 0.0) * 0.30 * exp(-(vLp.y + 0.02) * (vLp.y + 0.02) * 200.0) * (1.0 - red)); gR = 0.30 + 0.14 * nz(vLp.zy * 3.0); }
  else if (kd < 2.5) { float b = vK.z; vec2 d = vec2(cos(vK.w), sin(vK.w)) * b; vec2 o = kd < 1.5 ? vec2(0.22, 0.10) : vec2(-0.30, -0.16); float r = length(d - o); c = mix(vec3(0.86, 0.85, 0.80), vec3(0.012), smoothstep(0.36, 0.33, r)); gR = 0.08; }      // 眼睛：兩顆黑眼珠看不同方向
  else if (kd < 3.5) { float gum = smoothstep(0.30, 0.16, c.g); gR = mix(0.16, 0.26, gum); c *= 0.9 + 0.2 * nz(vLp.xz * 4.0); }                                                  // 牙齒、牙齦
  else { gM = 1.0; gR = 0.26; c = vec3(0.92, 0.60, 0.20); }`;
  function Gag(name, geo, mat, u) { const m = new T.Mesh(geo, mat); m.name = 'DartGag-' + name; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.visible = false; D.root.add(m); this.mesh = m; this.u = u; this.f = new V3(); this.fv = new V3(); this.last = new V3(); this.lv = new V3(); this.first = true; this.want = 0; this.sq = 0; this.sv = 0; }
  Gag.prototype = {
    show(on) { if (on && !this.mesh.visible) this.first = true; this.mesh.visible = !!on; return this; },
    pose(p, q, s) { this.mesh.position.copy(p); if (q) this.mesh.quaternion.copy(q); this.mesh.scale.setScalar(s || 1); return this; },
    squash(k) { this.want = k; return this; },
    step(dt, t) {
      if (!this.mesh.visible || dt <= 0) return; dt = Math.min(dt, .034); this.sv += ((this.want - this.sq) * 900 - this.sv * 22) * dt; this.sq += this.sv * dt; this.sq = clamp(this.sq, -.8, 1.2); this.u.uSq.value.set(this.sq, t % 100, 0, 0);
      // 軟趴趴的頭和腳：加速度反方向甩，重力往下垂
      const p = this.mesh.position; if (this.first) { this.last.copy(p); this.lv.set(0, 0, 0); this.f.set(0, 0, 0); this.fv.set(0, 0, 0); this.first = false; } V1.subVectors(p, this.last).multiplyScalar(1 / dt); this.last.copy(p); V2.subVectors(V1, this.lv).multiplyScalar(1 / dt).clampLength(0, 90); this.lv.copy(V1); V2.y += 9.8; V2.negate().applyQuaternion(Q1.copy(this.mesh.quaternion).invert()).multiplyScalar(.055);
      this.fv.x += ((V2.x - this.f.x) * 160 - this.fv.x * 7) * dt; this.fv.z += ((V2.z - this.f.z) * 160 - this.fv.z * 7) * dt; this.f.x += this.fv.x * dt; this.f.z += this.fv.z * dt; this.f.y = 0; this.f.clampLength(0, 1.6); this.u.uFlop.value.copy(this.f);
    }
  };
  function teethGeo() {
    const S = new Pile(), W = [.86, .84, .78, 0], G = [.60, .10, .10, 0], arch = t => { const a = mix(-1.32, 1.32, t); return [Math.sin(a) * .105, -Math.cos(a) * .115 + .02]; };      // 馬蹄形的牙弓
    [1, -1].forEach(s => {                                                 // s = 1 上排、-1 下排；張開時繞後面的軸轉（著色器用 aX.w 分上下）
      const up = s > 0 ? 1 : 2; S.surf(20, 7, (u, v) => { const a = arch(u), q = v * TAU, n = unit([Math.sin(mix(-1.32, 1.32, u)), 0, -Math.cos(mix(-1.32, 1.32, u))]), e = Math.pow(Math.sin(Math.PI * clamp(u, .001, .999)), .25), r = .026 * e; return { p: [a[0] + n[0] * Math.cos(q) * r, s * (.050 + Math.sin(q) * .024 * e), a[1] + n[2] * Math.cos(q) * r], n: [n[0] * Math.cos(q), s * Math.sin(q), n[2] * Math.cos(q)], k: [3, .75 + .25 * Math.cos(q), u, v], x: [G[0], G[1], G[2], up] }; });
      for (let i = 0; i < 10; i++) { const t = (i + .5) / 10, a = arch(t), b = mix(-1.32, 1.32, t), c = Math.cos(b), z = Math.sin(b), mid = Math.abs(i - 4.5) < 1 ? 1.12 : 1, w = .0148 * mid, h = .034 * mid * (s > 0 ? 1 : .86); S.surf(4, 3, (u, v) => { const q = (u - .5) * 2, y = v, bulge = Math.sqrt(Math.max(0, 1 - q * q * .82)) * .0125 * (1 - .55 * y * y), px = q * w * (1 - .10 * y); return { p: [a[0] + c * px + z * (bulge + .020), s * (.040 - y * h), a[1] + z * px - c * (bulge + .020)], n: unit([c * q * .8 + z, -s * y * .5, z * q * .8 - c]), k: [3, .55 + .45 * Math.min(1, v * 2 + .1), u, v], x: [W[0], W[1], W[2], up] }; }); }
    });
    S.surf(10, 1, (u, v) => { const a = u * TAU, z = mix(.055, .075, v); return { p: [Math.cos(a) * .010, Math.sin(a) * .010, z], n: [Math.cos(a), Math.sin(a), 0], k: [4, 1, 0, 0], x: [1, 1, 1, 0] }; }); [-1, 1].forEach(s => S.surf(12, 4, (u, v) => { const a = u * TAU, q = v * TAU; return { p: [s * .028 + Math.cos(a) * (.020 + Math.cos(q) * .005), Math.sin(a) * (.020 + Math.cos(q) * .005), .085 + Math.sin(q) * .005], n: [Math.cos(a) * Math.cos(q), Math.sin(a) * Math.cos(q), Math.sin(q)], k: [4, 1, 0, 0], x: [1, 1, 1, 0] }; }));      // 發條鑰匙
    S.surf(14, 5, (u, v) => { const a = u * TAU, x = mix(-.062, .062, clamp((v - .2) / .6, 0, 1)), r = v < .1 || v > .9 ? 0 : .023, e = v < .5 ? -1 : 1; return { p: [x, .002 + Math.cos(a) * r, .040 + Math.sin(a) * r], n: v < .3 || v > .7 ? unit([e * 2, Math.cos(a), Math.sin(a)]) : [0, Math.cos(a), Math.sin(a)], k: [4, .8, 0, 0], x: [1, 1, 1, 0] }; });      // 機芯
    [-1, 1].forEach(s => S.surf(10, 6, (u, v) => { const a = u * TAU, b = v * Math.PI; return { p: [s * .050 + Math.sin(b) * Math.cos(a) * .034, -.094 + Math.cos(b) * .016, -.030 + Math.sin(b) * Math.sin(a) * .052], n: unit([Math.sin(b) * Math.cos(a), Math.cos(b) * 2, Math.sin(b) * Math.sin(a)]), k: [3, .9, 0, 0], x: [.80, .42, .04, 2] }; }));      // 兩隻小腳
    return S.geo();
  }
  function gagInit() {
    const mk = (key, geo, vert, light) => { const u = { uSq: { value: new T.Vector4() }, uFlop: { value: new V3() } }; return new Gag(key, geo, material('gag-' + key, { u: u, vhead: RUBBER_V, vnorm: vert.n || '', vert: vert.p, head: 'varying vec4 vX; uniform vec4 uSq;', surf: RUBBER, light: light }), u); };
    const S = new Pile(); [-1, 1].forEach((s, i) => eyeBall(S, [s * .030, .192, -.058], .0185, i + 1, [s * .45, .20, -1]));
    gags.chicken = mk('chicken', joinGeo(chickenGeo(), S, 0), { n: 'vX = aX; { vec3 p = position, t1 = normalize(cross(normal, abs(normal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(normal, t1); vec3 q = chick(p); objectNormal = normalize(cross(chick(p + t1 * 0.004) - q, chick(p + t2 * 0.004) - q)); if (dot(objectNormal, normal) < 0.0) objectNormal = -objectNormal; }', p: 'transformed = chick(position);' }, { env: .9 });
    const jaw = 'float ja = (0.16 + 0.42 * uSq.x) * (aX.w > 1.5 ? -1.0 : aX.w > 0.5 ? 1.0 : 0.0), jc = cos(ja), js = sin(ja);';      // 上排往上、下排往下（前面是 -z，繞後面的軸轉）
    gags.teeth = mk('teeth', teethGeo(), { n: 'vX = aX; ' + jaw + ' objectNormal.yz = vec2(jc * normal.y - js * normal.z, js * normal.y + jc * normal.z);', p: '{ vec2 q = vec2(position.y, position.z - 0.055); transformed.y = jc * q.x - js * q.y; transformed.z = js * q.x + jc * q.y + 0.055; }' }, { env: .9 });
  }
  D.gag = n => gags[n];

  /* ==================== 啤酒杯（厚玻璃直筒杯、金黃的酒、細氣泡往上冒、冰塊沉在下半杯、泡沫滿出杯口） ====================
   * 原點 = 握把中心、+y = 杯口。畫的順序在同一個網格裡排好：裡面（酒面、泡沫、後壁）→ 外壁，玻璃才看得穿 */
  const MGU = [0, 1].map(() => ({ uFill: { value: 1 }, uTilt: { value: new T.Vector4() }, uFoam: { value: 1 } })), mugs = [];
  const MX = -.165, MH = .175, MR = .115;                                  // 杯身中心離握把多遠、半高、半徑
  function mugGeo() {
    const S = new Pile(), rad = y => MR * (1 + .10 * smooth(-.3, 1, y) + .022 * Math.exp(-Math.pow((y + .93) / .10, 2)) - .07 * smooth(-.95, -1, y) - .035 * Math.exp(-Math.pow((y + .62) / .3, 2)));
    S.surf(24, 1, (u, v) => { const a = u * TAU, r = rad(-.86) * .9 * v; return { p: [MX + Math.cos(a) * r, -MH * .86, Math.sin(a) * r], n: [0, 1, 0], k: [0, .5, u, -.86] }; });
    S.surf(24, 4, (u, v) => { const a = u * TAU, y = mix(-.86, 1, v), r = rad(y) * .90; return { p: [MX + Math.cos(a) * r, y * MH, Math.sin(a) * r], n: [-Math.cos(a), 0, -Math.sin(a)], k: [0, 1, u, y] }; });      // 內壁
    S.surf(24, 4, (u, v) => { const a = u * TAU, r = MR * .985 * v; return { p: [MX + Math.cos(a) * r, 0, Math.sin(a) * r], n: [0, 1, 0], k: [1, 1, u, v] }; });                                                     // 泡沫面（高度由著色器給）
    const arcH = t => { const a = mix(-2.05, 2.05, t); return [Math.cos(a) * .070 - .010, Math.sin(a) * .118]; };
    S.surf(8, 12, (u, v) => { const c = arcH(v), d = arcH(v + .01), e = arcH(v - .01), t = unit([d[0] - e[0], d[1] - e[1], 0]), n = [t[1], -t[0], 0], q = u * TAU, r = .0165 + .004 * Math.pow(Math.abs(v - .5) * 2, 4); return { p: [c[0] + n[0] * Math.cos(q) * r, c[1] + n[1] * Math.cos(q) * r, Math.sin(q) * r * 1.15], n: [n[0] * Math.cos(q), n[1] * Math.cos(q), Math.sin(q)], k: [3, 1, u, v] }; });      // 握把
    S.surf(32, 9, (u, v) => { const a = u * TAU, y = v < .12 ? mix(-1, -.95, v / .1111) : mix(-.95, 1, (v - .1111) / .8889), r = rad(y); return { p: [MX + Math.cos(a) * r, y * MH, Math.sin(a) * r], n: unit([Math.cos(a), -.08, Math.sin(a)]), k: [2, 1, u, y] }; });                  // 外壁
    S.surf(32, 1, (u, v) => { const a = u * TAU, r = rad(-1) * v; return { p: [MX + Math.cos(a) * r, -MH, Math.sin(a) * r], n: [0, -1, 0], k: [2, .6, u, -1] }; });      // 杯底
    S.surf(32, 3, (u, v) => { const a = u * TAU, q = v * Math.PI, r = mix(rad(1), rad(1) * .90, .5 - .5 * Math.cos(q)); return { p: [MX + Math.cos(a) * r, MH + Math.sin(q) * .008, Math.sin(a) * r], n: unit([Math.cos(a) * Math.cos(q), Math.sin(q) + .05, Math.sin(a) * Math.cos(q)]), k: [4, 1, u, 1] }; });      // 杯口
    return S.geo();
  }
  /* 冰塊：一塊會轉的方塊，光線從 o 往 d 走。t0 t1 = 進去、出來；n = 表面方向；e = 離稜線多近（前面、後面），1 = 正在稜線上 */
  const ICECUBE = `
bool iceHit(vec3 o, vec3 d, vec2 a, float s, out float t0, out float t1, out vec3 n, out vec2 e){
  if (dot(o, o) - pow(dot(o, d), 2.0) > s * s * 3.0) return false; float ca = cos(a.x), sa = sin(a.x), cb = cos(a.y), sb = sin(a.y); mat3 m = mat3(ca, 0.0, -sa, 0.0, 1.0, 0.0, sa, 0.0, ca) * mat3(1.0, 0.0, 0.0, 0.0, cb, sb, 0.0, -sb, cb); o = o * m; d = d * m; d += vec3(1e-5);
  vec3 g = sign(d), i = 1.0 / d, A = (-s * g - o) * i, B = (s * g - o) * i; t0 = max(A.x, max(A.y, A.z)); t1 = min(B.x, min(B.y, B.z)); if (t0 > t1 || t1 < 0.0) return false;
  vec3 k = step(vec3(t0 - 1e-5), A), p = abs(o + d * t0) / s, q = abs(o + d * t1) / s; n = m * (-g * k); e = vec2(p.x + p.y + p.z - max(p.x, max(p.y, p.z)) - min(p.x, min(p.y, p.z)), q.x + q.y + q.z - max(q.x, max(q.y, q.z)) - min(q.x, min(q.y, q.z))); return true; }`;
  const MUG_HEAD = `uniform float uFill, uFoam, uWarm; uniform vec4 uTilt; varying vec3 vM; float mugA = 1.0, mugG = 0.0;
float level(vec3 p){ return (uFill * 1.50 - 0.86) * ${f(MH)} + uTilt.x * (p.x - (${f(MX)})) + uTilt.y * p.z + uTilt.z * 0.012 * sin(p.x * 46.0 + uT * 13.0) * sin(p.z * 39.0 - uT * 11.0); }
/* 泡沫頂：黏在杯口，只跟著酒面晃一點點（真的啤酒泡沫也是），最薄也有 1 公分 */
float foamTop(vec3 p){ float a = (uFill * 1.50 - 0.86) * ${f(MH)} + 0.078 * uFoam + 0.22 * (uTilt.x * (p.x - (${f(MX)})) + uTilt.y * p.z); return uFoam < 0.02 ? -1.0 : max(a, level(p) + 0.010 * uFoam); }
/* 泡沫裡一顆顆擠在一起的小氣泡（世界單位） */
float froth(vec2 p){ float o = 0.0, s = 120.0; for (int i = 0; i < 2; i++) { vec2 q = p * s, id = floor(q), f0 = fract(q); float m = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 a = vec2(float(x), float(y)); m = min(m, length(a + 0.1 + 0.8 * vec2(h2(id + a), h2(id + a + 7.3)) - f0)); } o += (i == 0 ? 0.55 : 0.45) * smoothstep(0.75, 0.15, m); s *= 2.1; } return o; }
${ICECUBE}
/* 五顆冰塊的位置（杯子座標）：都在下半杯，酒晃的時候跟著晃一點 */
vec3 iceAt(int i){ vec3 c = i == 0 ? vec3(-0.046, -0.104, 0.036) : i == 1 ? vec3(0.044, -0.108, 0.030) : i == 2 ? vec3(0.004, -0.102, -0.048) : i == 3 ? vec3(-0.026, -0.036, 0.004) : vec3(0.044, -0.042, -0.020); float w = 0.5 + 0.5 * step(2.5, float(i)); return c + vec3(${f(MX)} + uTilt.x * 0.010 * w, uTilt.z * 0.004 * w * sin(uT * 9.0 + float(i)), uTilt.y * 0.010 * w); }
/* 光線在酒裡走：多深、撞到冰塊沒有。回傳顏色 */
vec3 beerRay(vec3 p, vec3 r, float path, float y){
  vec3 deep = mix(vec3(1.0, 0.60, 0.085), vec3(0.72, 0.27, 0.010), smoothstep(0.02, 0.22, path)) * mix(0.80, 1.22, smoothstep(-0.16, 0.12, y)); vec3 col = deep; float best = path;
  for (int i = 0; i < 5; i++) { float fi = float(i), s = 0.0345 - 0.003 * mod(fi, 2.0), t0, t1; vec3 n; vec2 e; if (!iceHit(p - iceAt(i), r, vec2(fi * 1.9 + 0.4 + uTilt.x * 0.4, 0.35 + fi * 0.7), s, t0, t1, n, e) || t0 > best) continue; best = t0;
    float li = 0.5 + 0.5 * dot(n, normalize(vec3(-0.35, 0.80, 0.50))), fro = nz((p.xy + r.xy * t0) * 9.0 + fi * 0.31);
    float w = 0.35 + 0.95 * nz(p.zy * 16.0 + r.zy * t0 * 9.0 + fi * 0.77); vec3 ic = mix(deep, vec3(1.0, 0.84, 0.50), 0.10 + 0.30 * li * li) * (0.70 + 0.50 * li) + vec3(1.0, 0.90, 0.66) * (0.40 * w * smoothstep(0.80, 1.0, e.x) + 0.20 * w * smoothstep(0.80, 1.0, e.y) + 0.30 * smoothstep(0.52, 0.80, fro) * smoothstep(1.0, 0.3, e.x));
    col = mix(ic, deep, 1.0 - exp(-max(t0, 0.0) * 5.0)); }
  return col; }`;
  const MUG_SURF = `
  float kd = floor(vK.x + 0.5), y = vK.w, lv = level(vM), dist = vM.y - lv; bool inF = vM.y < foamTop(vM); vec3 V = normalize(cameraPosition - vWp); gR = 0.10;
  vec3 foam = vec3(0.96, 0.91, 0.80), Vl = normalize((vec4(V, 0.0) * mugM).xyz);
  if (kd < 0.5) { bool wet = dist < 0.0; c = wet ? vec3(0.10, 0.045, 0.003) : vec3(0.05, 0.055, 0.06); if (wet) gE = vec3(0.42, 0.17, 0.010) * uWarm; mugA = wet ? 1.0 : 0.10; if (inF && !wet) { c = foam * 0.7; gE = foam * 0.10 * uWarm; mugA = 1.0; gR = 0.8; } }
  else if (kd < 1.5) { vec2 q = vM.xz * 13.0; float b = nz(q * 0.35), b2 = nz(q * 1.4 + 0.3); float fb = froth(vM.xz * 0.9); c = foam * (0.70 + 0.22 * b + 0.08 * fb); gE = foam * 0.12 * uWarm * (0.8 + 0.2 * fb); gR = 0.85; gH = 0.012 * b + 0.003 * b2 + 0.0005 * fb; }
  else if (kd < 2.5) {
    // 滿出來的泡沫沿著杯身往下掛，長短不一
    float dl = max(0.0, nz(vec2(vK.z * 1.9, 0.13)) - 0.40) * 1.5 + 0.10 * nz(vec2(vK.z * 7.0, 0.7)), drip = smoothstep(0.012, -0.012, (0.99 - dl * uFoam) - y);
    vec3 nl = normalize(vec3(vM.x - (${f(MX)}), 0.0, vM.z)), r = refract(-Vl, nl, 0.75); float facet = smoothstep(0.5, 0.42, abs(fract(vK.z * 12.0) - 0.5)), low = smoothstep(0.30, 0.18, y); vec2 r2 = r.xz; float path = clamp(-2.0 * dot(vec2(vM.x - (${f(MX)}), vM.z), r2) / max(dot(r2, r2), 1e-3), 0.0, 0.40); if (r.y > 0.001) path = min(path, max(0.0, -dist) / r.y + 0.004);
    bool wet = dist < 0.0 && y > -0.86, fm = dist >= 0.0 && inF; mugG = 1.0; gR = 0.07;
    if (drip > 0.5) { float fb = froth(vec2(vK.z * 0.74, vM.y)); c = foam * (0.76 + 0.14 * fb); gE = foam * vec3(1.0, 0.88, 0.70) * 0.24 * uWarm; mugA = 1.0; mugG = 0.0; gR = 0.8; gH = 0.0008 * fb + 0.006 * nz(vec2(vK.z * 5.0, vM.y * 7.0)) + 0.004 * smoothstep(0.0, 0.06, (y - 0.99 + dl * uFoam)); }
    else if (wet) {
      vec3 b = beerRay(vM, r, path, vM.y); vec2 ex = vec2(vM.x - (${f(MX)}), vM.z) + r2 * path; float st = nz(vec2(atan(ex.y, ex.x) * 0.55, 0.3 + vM.y * 0.35)), edge = pow(1.0 - max(dot(nl, Vl), 0.0), 2.5);
      // 氣泡：一串串從杯底往上冒
      vec3 bub = vec3(0.0); for (int i = 0; i < 2; i++) { float n = i == 0 ? 34.0 : 58.0, col = floor(vK.z * n), sp = 0.7 + h1(col + float(i) * 9.0) * 1.1; vec2 bq = vec2(vK.z * n, vM.y * n * 1.30 - uT * sp * 1.6); float bh = h2(floor(bq)), on = step(0.62, h1(col * 1.7 + float(i))) * step(0.45, bh); vec2 bf = fract(bq) - 0.5 - vec2((bh - 0.7) * 0.5, 0.0); float m = length(bf), rr = 0.10 + 0.13 * fract(bh * 7.0); bub += on * (0.35 * smoothstep(rr, rr * 0.5, m) + 0.9 * smoothstep(rr * 0.55, 0.0, length(bf - vec2(-0.05, 0.06)))); }
      b *= (0.72 + 0.62 * st) * mix(1.0, 0.86 + 0.14 * facet, low) * (1.0 + 0.55 * edge); b = mix(b, vec3(1.0, 0.80, 0.38), 0.55 * smoothstep(-0.020, 0.0, dist)); c = b * 0.10; gE = (b * 0.80 + bub * vec3(1.0, 0.86, 0.52) * 0.55) * uWarm; mugA = 1.0; }
    else if (y <= -0.86) { float g0 = 0.5 + 0.5 * sin(vK.z * 75.4); c = vec3(0.10, 0.09, 0.07); gE = vec3(0.62, 0.27, 0.030) * (0.30 + 0.55 * g0) * uWarm; mugA = 0.80; }      // 厚杯底：透著酒的顏色
    else if (fm) { float fb = froth(vec2(vK.z * 0.74, vM.y)), bt = smoothstep(0.022, 0.0, dist); c = foam * (0.70 + 0.18 * fb) * (1.0 - 0.25 * bt); gE = foam * 0.13 * uWarm + vec3(0.55, 0.28, 0.05) * bt * (0.35 + 0.65 * fb) * uWarm; mugA = 1.0; mugG = 0.45; }
    else { c = vec3(0.10, 0.11, 0.12); mugA = 0.12; }
    // 冰涼杯子外面的水珠
    { vec2 dq = vec2(vK.z * 46.0, vM.y * 62.0), id = floor(dq), df = fract(dq) - 0.5; float dh = h2(id + 3.0), rr = 0.10 + 0.22 * fract(dh * 5.0); df -= (vec2(fract(dh * 13.0), fract(dh * 29.0)) - 0.5) * 0.4; float dm = length(df), on = step(0.70, dh) * step(drip, 0.5) * step(-0.86, y); gE += on * (vec3(1.0, 0.93, 0.80) * smoothstep(rr * 0.45, 0.0, length(df - vec2(-0.3, 0.35) * rr)) * 0.8 + vec3(0.9, 0.55, 0.18) * smoothstep(rr, rr * 0.8, dm) * smoothstep(rr * 0.45, rr, dm) * 0.22) * uWarm; } }
  else { c = vec3(0.12, 0.13, 0.135); mugA = kd < 3.5 ? 0.34 : 0.45; gR = 0.06; mugG = 1.0; gE = vec3(0.30, 0.16, 0.05) * (kd < 3.5 ? 0.16 : 0.10) * uWarm; if (kd > 3.5 && nz(vec2(vK.z * 1.9, 0.13)) > 0.44) { c = foam * 0.8; gE = foam * 0.12 * uWarm; mugA = 1.0; mugG = 0.0; gR = 0.8; } }`;
  function Mug() { this.last = new V3(); this.lv = new V3(); this.t = new T.Vector4(); this.v = new T.Vector4(); this.first = true; this.chop = 0; }
  Mug.prototype = {
    show(on) { if (on && !this.mesh.visible) this.first = true; this.mesh.visible = !!on; return this; }, pose(p, q, s) { this.mesh.position.copy(p); if (q) this.mesh.quaternion.copy(q); this.mesh.scale.setScalar(s || 1); return this; },
    get fill() { return this.u.uFill.value; }, set fill(k) { this.u.uFill.value = clamp(k, 0, 1.06); }, slosh(k) { this.chop = Math.max(this.chop, k); this.v.x += (rnd() < .5 ? -1 : 1) * 7 * k; this.v.y += 5 * k; return this; },
    step(dt) {
      if (!this.mesh.visible || dt <= 0) return; dt = Math.min(dt, .034); const p = this.mesh.position; if (this.first) { this.last.copy(p); this.lv.set(0, 0, 0); this.v.set(0, 0, 0, 0); this.t.set(0, 0, 0, 0); this.first = false; } V1.subVectors(p, this.last).multiplyScalar(1 / dt); this.last.copy(p); V2.subVectors(V1, this.lv).multiplyScalar(1 / dt).clampLength(0, 40); this.lv.copy(V1);
      V2.y += 9.8; V2.applyQuaternion(Q1.copy(this.mesh.quaternion).invert()); const gx = clamp(-V2.x / Math.max(3, V2.y), -.8, .8), gz = clamp(-V2.z / Math.max(3, V2.y), -.8, .8), T1 = this.t, W = this.v; W.x += ((gx - T1.x) * 150 - W.x * 3.4) * dt; W.y += ((gz - T1.y) * 150 - W.y * 3.4) * dt; T1.x = clamp(T1.x + W.x * dt, -.45, .45); T1.y = clamp(T1.y + W.y * dt, -.45, .45); this.chop *= Math.exp(-dt * 1.6); T1.z = this.chop; this.u.uTilt.value.copy(T1);
    }
  };
  function mugInit() {
    const g = mugGeo(); g.computeBoundingSphere(); g.boundingSphere.center.set(MX, 0, 0); g.boundingSphere.radius = .32;
    for (let i = 0; i < 2; i++) {
      const u = Object.assign({ uWarm: { value: 1 } }, MGU[i]), m = new Mug(); m.u = u;
      m.mesh = new T.Mesh(g, material('mug', { u: u, mat: { transparent: true, side: T.FrontSide }, vhead: 'uniform float uFill, uFoam, uT; uniform vec4 uTilt; varying vec3 vM; varying vec3 vM0, vM1, vM2;', vert: `if (aK.x > 0.5 && aK.x < 1.5) { float lv = (uFill * 1.50 - 0.86) * ${f(MH)} + uTilt.x * (position.x - (${f(MX)})) + uTilt.y * position.z + uTilt.z * 0.012 * sin(position.x * 46.0 + uT * 13.0) * sin(position.z * 39.0 - uT * 11.0); float fl = (uFill * 1.50 - 0.86) * ${f(MH)} + 0.078 * uFoam + 0.22 * (uTilt.x * (position.x - (${f(MX)})) + uTilt.y * position.z); transformed.y = min(max(fl, lv + 0.010 * uFoam) + 0.034 * uFoam * (1.0 - aK.w * aK.w) * (0.8 + 0.4 * aK.w * sin(aK.z * 18.85)), ${f(MH + .052)}); if (aK.w > 0.99) transformed.y = min(transformed.y, ${f(MH * .985)}); transformed.xz = vec2(${f(MX)}, 0.0) + (position.xz - vec2(${f(MX)}, 0.0)) * (1.0 + 0.10 * smoothstep(-0.3, 1.0, transformed.y / ${f(MH)})); } vM = transformed; vM0 = modelMatrix[0].xyz; vM1 = modelMatrix[1].xyz; vM2 = modelMatrix[2].xyz;`, head: 'varying vec3 vM0, vM1, vM2;\n#define mugM mat4(vec4(vM0, 0.0), vec4(vM1, 0.0), vec4(vM2, 0.0), vec4(0.0, 0.0, 0.0, 1.0))\n' + MUG_HEAD, surf: MUG_SURF, light: { env: .42 },
        // 玻璃：正面透明、斜面反光；亮點加在透明度上面才看得到
        post: '{ float fz = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0), l = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); outgoingLight += (vec3(0.42, 0.34, 0.26) * fz * 0.40 + pow(max(dot(normal, normalize(vec3(-0.45, 0.62, 0.64))), 0.0), 140.0) * vec3(1.0, 0.86, 0.68) * 0.9 + pow(max(dot(normal, normalize(vec3(0.80, 0.10, 0.58))), 0.0), 40.0) * vec3(1.0, 0.55, 0.25) * 0.20) * mugG; diffuseColor.a = clamp(mugA + mugG * (fz * 0.45 + l * 0.35), 0.0, 1.0); }' }));
      m.mesh.name = 'DartMug' + i; m.mesh.castShadow = m.mesh.receiveShadow = false; m.mesh.visible = false; m.mesh.renderOrder = 4; D.root.add(m.mesh); mugs.push(m);
    }
  }
  D.mug = i => mugs[i];

  /* ==================== 啤酒潑滿鏡頭 ====================
   * 平常零成本。潑的時候：場景照常畫完（已經在畫布上）→ 把畫布抄成一張圖 → 再用一片全螢幕的液體蓋上去：折射、琥珀色、泡沫，最後一道道往下流掉。
   * k：0 沒有 → 0.5 整面蓋住 → 1 流光。splashHold(true) = 換場景時留住（show(false) 也照畫） */
  let spl = null, splK = 0, hold = false;
  D.splash = k => { splK = clamp(k || 0, 0, 1); if (splK <= 0 && spl && spl.tex) { spl.tex.dispose(); spl.tex = null; } };
  D.splashHold = on => { hold = !!on; };
  const SPL_F = `varying vec2 vUv; uniform sampler2D tNoise, tShot; uniform vec4 uS;      // uS：k、寬高比、有沒有底圖
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n1(vec2 p){ return texture2D(tNoise, p).r; } float n2(vec2 p){ return texture2D(tNoise, p).g; }
/* 液體有多厚（< 0 = 沒有）：潑上來時從右下往左上蓋，邊緣是一團一團的指狀；流掉時從上往下退，留下一道道水痕 */
float thick(vec2 p){
  float k = uS.x, a = clamp(k * 2.0, 0.0, 1.0), b = clamp(k * 2.0 - 1.0, 0.0, 1.0); vec2 q = vec2(p.x * uS.y, p.y);
  float blob = n1(q * 0.42 + 0.13) * 0.62 + n1(q * 1.1 + vec2(0.4, 0.7)) * 0.28 + n2(q * 2.9) * 0.10, h;
  vec2 o = q - vec2(0.62 * uS.y, 0.30); float ang = atan(o.y, o.x), fing = n1(vec2(ang * 0.42, 0.37)) * 0.75 + n1(vec2(ang * 1.35, 0.11)) * 0.35; h = a * 2.55 - length(o) * (1.55 - fing * 1.05) - (1.0 - blob) * 0.32;
  if (b > 0.0) { float col = n1(vec2(q.x * 0.55, 0.21)) * 0.62 + n1(vec2(q.x * 1.9, 0.63)) * 0.30 + n1(vec2(q.x * 5.5, 0.4)) * 0.10, edge = 1.12 - b * b * 1.35 - b * (0.75 - col) * 1.7, wav = (n1(vec2(q.x * 0.9, p.y * 0.35 + b * 0.8)) - 0.5) * 0.22; float body = (edge - p.y + wav) * 2.4;
    float lane = smoothstep(0.60, 0.74, n1(vec2(q.x * 1.6, 0.47 + p.y * 0.05))), trail = lane * (0.30 - 0.34 * b) - 0.02; vec2 dq = vec2(q.x * 9.0, p.y * 6.5 + b * 1.6); float dh = h2(floor(dq)); vec2 df = fract(dq) - 0.5; float drop = (step(0.74, dh) * (0.20 - length(df * vec2(1.0, 0.8) + (dh - 0.87) * 1.4) * (0.75 + b))) * 1.2; h = min(h, max(body, max(trail, drop))); }
  return h; }
void main(){
  vec2 p = vUv; float h = thick(p); if (h <= 0.0) discard; vec2 e = vec2(0.0035, 0.0); float k = uS.x, hx = thick(p + e.xy) - h, hy = thick(p + e.yx) - h; float th = 1.0 - exp(-h * 3.2), rim = smoothstep(0.0, 0.06, h);
  vec2 q = vec2(p.x * uS.y, p.y), fl = vec2(0.0, k * 1.1); vec2 wq = q + 0.16 * vec2(sin(q.y * 5.1 + k * 7.0), sin(q.x * 4.3 - k * 5.0)); vec2 g = vec2(hx, hy) * 5.0 * exp(-h * 2.2) + th * (0.42 * vec2(cos(wq.x * 7.3 + wq.y * 3.1 + k * 6.0), sin(wq.y * 6.1 - wq.x * 2.3 + k * 11.0)) + 0.20 * vec2(cos(wq.x * 15.0 - wq.y * 9.0 + k * 9.0), sin(wq.y * 17.0 + wq.x * 8.0 + k * 15.0))); g = clamp(g, vec2(-1.2), vec2(1.2)); vec3 N = normalize(vec3(-g * 1.6, 1.0));
  vec3 bg = uS.z > 0.5 ? texture2D(tShot, clamp(p + g * 0.085 * rim, vec2(0.002), vec2(0.998))).rgb : vec3(0.3, 0.2, 0.1); bg = bg * bg;
  vec3 amber = mix(vec3(1.0, 0.70, 0.26), vec3(0.92, 0.42, 0.06), th), c = bg * mix(vec3(1.0), amber, 0.35 + 0.65 * th) + vec3(0.50, 0.17, 0.010) * th * th * (0.30 + 0.9 * smoothstep(0.25, 0.75, n1(q * 0.30 + fl * 0.35)) + 0.25 * g.y);
  // 泡沫：細泡沫連成一片（上緣、邊緣最多），中間零星幾顆大氣泡，只有一圈細亮邊
  float fz = n1(q * 0.55 + fl * 0.7 + 0.31) * 0.6 + n1(q * 1.5 + fl * 0.9) * 0.4, cover = smoothstep(0.52, 0.68, fz + (uS.x > 0.5 ? 0.30 * smoothstep(0.75, 0.5, uS.x) : 0.30) * exp(-h * 6.0) + 0.05 * (1.0 - abs(k * 2.0 - 1.0)));
  float fine = 0.0, sz = 34.0; if (cover > 0.02) for (int i = 0; i < 2; i++) { vec2 u = q * sz + vec2(float(i) * 3.7, k * sz * 0.55), id = floor(u), f0 = fract(u); float m = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); m = min(m, length(o + vec2(h2(id + o), h2(id + o + 7.3)) - f0)); } fine += 0.5 * smoothstep(0.80, 0.10, m); u = mat2(0.8, 0.6, -0.6, 0.8) * u; sz *= 1.9; }
  // 一團奶油色的泡沫：受光的一側亮、背光的一側帶酒色，小氣泡只是淡淡的紋理；邊緣的氣泡散開
  float fx = n1((q + vec2(0.02, -0.03)) * 0.55 + fl * 0.7 + 0.31) * 0.6 + n1((q + vec2(0.02, -0.03)) * 1.5 + fl * 0.9) * 0.4, shade = clamp(0.62 + (fz - fx) * 5.0, 0.0, 1.0); vec3 fc = mix(vec3(0.56, 0.32, 0.115), vec3(0.90, 0.77, 0.54), shade) * (0.74 + 0.30 * fine); c = mix(c, fc, smoothstep(0.15, 0.85, cover * (0.62 + 0.75 * fine)) * 0.93 * rim);
  { vec2 u = q * 6.0 + vec2(0.0, k * 3.6), id = floor(u), f0 = fract(u) - 0.5; float r0 = h2(id + 2.0), rr = 0.05 + 0.20 * r0 * r0; vec2 o = f0 - (vec2(h2(id), h2(id + 7.3)) - 0.5) * (0.9 - 2.0 * rr); float m = length(o), on = step(0.62, h2(id + 5.5)) * (1.0 - cover * 0.7) * smoothstep(0.05, 0.2, h); float edge = smoothstep(rr, rr * 0.86, m) * smoothstep(rr * 0.62, rr * 0.98, m), hl = smoothstep(rr * 0.22, 0.0, length(o - vec2(-0.35, 0.42) * rr)); c = mix(c, c * 1.18 + 0.02, on * smoothstep(rr, rr * 0.9, m)); c += on * (vec3(1.0, 0.80, 0.48) * edge * (0.16 + 0.30 * smoothstep(-rr, rr, -o.y)) + vec3(1.0, 0.95, 0.85) * hl * 0.75); }
  float spec = pow(max(dot(N, normalize(vec3(-0.35, 0.60, 0.72))), 0.0), 160.0) + 0.5 * pow(max(dot(N, normalize(vec3(0.55, 0.30, 0.78))), 0.0), 260.0); c += vec3(1.0, 0.78, 0.46) * spec * 0.42 * rim * (1.0 - 0.8 * cover); c *= 1.0 - 0.35 * smoothstep(0.05, 0.0, h) * smoothstep(0.0, 0.012, h);
  gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), smoothstep(0.0, 0.018, h)); }`;
  function splashInit(scene, R) {
    const u = { tNoise: U.tNoise, tShot: { value: null }, uS: { value: new T.Vector4() } }, m = new T.ShaderMaterial({ name: 'DartSplash', uniforms: u, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: SPL_F });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const q = new T.Mesh(g, m), sc = new T.Scene(), cam = new T.Camera(), sz = new T.Vector2(), zero = new T.Vector2(), fmt = R.getContext().getContextAttributes().alpha ? T.RGBAFormat : T.RGBFormat; q.frustumCulled = false; sc.add(q); spl = { tex: null, u: u };
    const render = SG.gfx.render; SG.gfx.render = function () {
      const r = render.apply(SG.gfx, arguments), pre = !!R.collect; if (!pre && (splK <= 0 || splK >= 1 || !(D.on || hold))) return r;
      const auto = R.autoClear, rt = R.getRenderTarget(); R.getDrawingBufferSize(sz); u.uS.value.set(pre ? .5 : splK, sz.x / sz.y, 1, 0); R.setRenderTarget(null);
      if (!pre) { if (!spl.tex || spl.tex.image.width !== sz.x || spl.tex.image.height !== sz.y) { if (spl.tex) spl.tex.dispose(); spl.tex = new T.FramebufferTexture(sz.x, sz.y, fmt); spl.tex.minFilter = spl.tex.magFilter = T.LinearFilter; } R.copyFramebufferToTexture(zero, spl.tex); u.tShot.value = spl.tex; } else u.uS.value.z = 0;
      R.autoClear = false; R.render(sc, cam); R.autoClear = auto; R.setRenderTarget(rt); return r;
    };
  }

  /* ==================== 金幣 ====================
   * 飛在空中、彈跳、滾動的是一枚一枚的（方片＋著色器求交，輪廓是真的圓）；落定之後化進「金幣堆」：一片會長高、會往旁邊滑的高度場，
   * 表面貼一張開機時由顯示卡畫好的「層層疊疊的金幣」，所以淹到肚子也只多畫一次、每點只查兩次貼圖 */
  const NC = 460, coins = [], PX = .80, PZ = -2.05, GX = 44, GZ = 36, CS = .12, pileH = new Float32Array(GX * GZ), pileT = new Float32Array(GX * GZ), CR = .062; let CO = null, floodL = 0, vac = null;
  const DIRS = [1, -1, GX, -GX, GX + 1, GX - 1, -GX + 1, -GX - 1], SLOPE = Float32Array.from({ length: GX * GZ }, (_, i) => { const x = i % GX, z = i / GX | 0; return .50 + .10 * Math.sin(x * .55 + 1) * Math.sin(z * .47) + .05 * Math.sin(x * 1.3 + z * .9); });
  const pileAt = (x, z) => { const i = (x - PX) / CS + GX / 2, j = (z - PZ) / CS + GZ / 2, a = i | 0, b = j | 0; if (a < 0 || b < 0 || a >= GX - 1 || b >= GZ - 1) return 0; const u = i - a, v = j - b, o = b * GX + a; return (pileH[o] * (1 - u) + pileH[o + 1] * u) * (1 - v) + (pileH[o + GX] * (1 - u) + pileH[o + GX + 1] * u) * v; };
  function heapUp(x, z, vol) { const i = Math.round((x - PX) / CS + GX / 2), j = Math.round((z - PZ) / CS + GZ / 2), n = 4; for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const p = i + a, q = j + b; if (p < 1 || q < 1 || p > GX - 2 || q > GZ - 2) continue; pileH[q * GX + p] += vol * Math.exp(-(a * a + b * b) / 4.4) / 13.8 / (CS * CS); } CO.dirty = true; }
  function slump() {                                                       // 太陡就往低處滑（安息角約 32 度）
    for (let q = 1; q < GZ - 1; q++) for (let p = 1; p < GX - 1; p++) { const o = q * GX + p, h = pileH[o]; if (h < .002) continue; const lm = CS * SLOPE[o]; for (let k = 0; k < 8; k++) { const d = DIRS[k], e = h - pileH[o + d] - (k < 4 ? lm : lm * 1.4142); if (e > 0) { const m = e * .11; pileT[o] -= m; pileT[o + d] += m; } } }
    for (let i = 0; i < pileH.length; i++) if (pileT[i]) { pileH[i] = Math.max(0, pileH[i] + pileT[i]); pileT[i] = 0; } CO.dirty = true;
  }
  const COINFACE = `
float coinFace(vec2 p){ float r = length(p), a = atan(p.y, p.x); float h = smoothstep(0.80, 0.86, r) - smoothstep(0.97, 1.0, r); float k = 1.2566371, b = mod(a + 0.6283185, k) - 0.6283185, s = r * cos(b) + abs(r * sin(b)) * 1.35; h += 0.85 * smoothstep(0.50, 0.42, s) - 0.5 * smoothstep(0.18, 0.13, r); return h; }`;
  const GOLDSHADE = `
vec3 goldEnv(vec3 d){ float u = d.y; vec3 c = mix(vec3(0.060, 0.030, 0.012), vec3(0.20, 0.105, 0.045), smoothstep(-0.2, 0.9, u)); c += vec3(1.9, 1.05, 0.42) * smoothstep(0.90, 0.985, dot(d, normalize(vec3(0.75, 0.25, 0.60)))) + vec3(1.5, 1.0, 0.55) * smoothstep(0.93, 0.99, dot(d, normalize(vec3(-0.45, 0.80, 0.40)))) + vec3(0.9, 0.62, 0.34) * smoothstep(0.86, 0.98, dot(d, normalize(vec3(0.15, 0.95, -0.25)))); return c; }
vec3 gold(vec3 wp, vec3 N, vec3 V, float worn, float occ){ vec3 F0 = mix(vec3(1.0, 0.66, 0.20), vec3(0.98, 0.52, 0.12), worn), R = reflect(-V, N); float nv = clamp(dot(N, V), 0.0, 1.0), wrap = 0.5 + 0.5 * dot(N, normalize(vec3(0.25, 0.75, 0.6))); vec3 c = goldEnv(R) * F0 * 1.55 + F0 * vec3(0.30, 0.215, 0.13) * (0.22 + 0.95 * wrap * wrap) + goldEnv(R) * pow(1.0 - nv, 5.0) * 0.6; c += neon(wp, N, V, F0, 0.32, 1.0, 1.0) * 1.2; return min(c, vec3(2.0)) * occ; }`;
  const COIN_V = `attribute vec4 iP, iQ; varying vec3 vC; varying vec4 vP, vQ; void main(){ vP = iP; vQ = iQ; vec3 to = cameraPosition - iP.xyz; float d = max(length(to), iP.w * 1.2); to /= d; vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), to) + vec3(1e-5, 0.0, 0.0)), u = cross(to, r); vC = iP.xyz + (r * position.x + u * position.y) * iP.w * d / sqrt(max(d * d - iP.w * iP.w, 0.01)); gl_Position = projectionMatrix * viewMatrix * vec4(vC, 1.0); }`;
  const COIN_F = GL + COINFACE + GOLDSHADE + `varying vec3 vC; varying vec4 vP, vQ; uniform mat4 uVP; vec3 rot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){ vec3 rd = normalize(vC - cameraPosition); vec4 iq = vec4(-vQ.xyz, vQ.w); vec3 o = rot(iq, cameraPosition - vP.xyz) / vP.w, d = rot(iq, rd); float t0 = max(0.0, -dot(o, d) - 1.02); o += d * t0; vec3 n; float t, hh = 0.085, A = dot(d.xz, d.xz), B = dot(o.xz, d.xz), C = dot(o.xz, o.xz) - 1.0, D0 = B * B - A * C; if (D0 < 0.0) discard; float sy = d.y > 0.0 ? -1.0 : 1.0, tc = (sy * hh - o.y) / (abs(d.y) < 1e-5 ? 1e-5 : d.y), ts = (-B - sqrt(D0)) / max(A, 1e-6); vec3 p = o + d * tc; float px = length(fwidth(vC)) / vP.w, near = 1.0 - smoothstep(0.04, 0.16, px);
  if (tc > 0.0 && dot(p.xz, p.xz) < 1.0) { t = tc; vec2 e = vec2(0.02, 0.0); float h0 = coinFace(p.xz); vec2 g = vec2(coinFace(p.xz + e.xy) - h0, coinFace(p.xz + e.yx) - h0) / 0.02; n = normalize(vec3(-g.x * 0.055 * near, 1.0, -g.y * 0.055 * near)); n.y *= sy; }
  else { p = o + d * ts; if (abs(p.y) > hh) discard; t = ts; n = normalize(vec3(p.x, 0.0, p.z) + vec3(-p.z, 0.0, p.x) * 0.25 * sin(atan(p.z, p.x) * 60.0) * near); }
  vec3 lp = o + d * t, wp = vP.xyz + rot(vQ, lp) * vP.w, N = rot(vQ, n); gl_FragColor = vec4(gold(wp, N, -rd, h1(vP.w * 900.0), 1.0), 1.0); vec4 cp = uVP * vec4(wp, 1.0); gl_FragDepth = clamp(cp.z / cp.w * 0.5 + 0.5, 0.0, 1.0); }`;
  /* 一塊可以接起來的「疊在一起的金幣」：8 × 8 格、三層，每格一枚歪歪的金幣，誰高誰在上面。紅綠 = 傾斜、藍 = 高低、透明度 = 每一枚的編號 */
  const BAKE_F = `varying vec2 vUv; float h2(vec2 p){ p = mod(p, 8.0); return fract(sin(dot(p, vec2(127.1, 311.7)) + 1.7) * 43758.5453); }` + COINFACE + `
void main(){ vec2 q = vUv * 8.0, T0 = vec2(0.0); float best = -9.0, id1 = 0.0;
  for (int L = 0; L < 3; L++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float l = float(L); vec2 s = l * vec2(0.37, 0.29), id = floor(q + s) + vec2(float(x), float(y)); float a = h2(id + l * 3.0), b = h2(id + 5.0 + l), c0 = h2(id * 3.0 + 1.0 + l); vec2 c = id + 0.5 + (vec2(a, b) - 0.5) * 0.8 - s, d = (q - c) * 1.40; float ti = 0.15 + 0.65 * c0 * c0, an = b * 6.2832; vec2 dir = vec2(cos(an), sin(an)); float al = dot(d, dir); vec2 e = d + dir * al * ti * 0.35; float r = length(e); if (r > 1.0) continue; float h = a * 1.5 + l * 0.22 + al * ti * 0.9; if (h > best) { best = h; id1 = fract(a * 7.0 + b); float h0 = coinFace(e); T0 = dir * -ti * 0.62 - vec2(coinFace(e + vec2(0.03, 0.0)) - h0, coinFace(e + vec2(0.0, 0.03)) - h0) / 0.03 * 0.060 + e * smoothstep(0.92, 1.0, r) * 0.9; } }
  gl_FragColor = vec4(clamp(T0 * 0.5 + 0.5, 0.0, 1.0), clamp((best + 0.5) / 2.8, 0.0, 1.0), id1); }`;
  const PILE_F = GL + GOLDSHADE + `uniform sampler2D tPile; varying vec3 vC, vNw; varying float vH;
void main(){ if (vH < 0.012) discard; vec3 V = normalize(cameraPosition - vC), G = normalize(vNw); vec2 q = vC.xz / ${f(CR * 1.40 * 8)}; q.y -= vC.y * 0.6 * G.z; q.x -= vC.y * 0.6 * G.x;
  vec4 a = texture2D(tPile, q), b = texture2D(tPile, vec2(q.y, -q.x) * 0.93 + 0.37); vec2 ta = a.rg * 2.0 - 1.0, tb = b.rg * 2.0 - 1.0; tb = vec2(-tb.y, tb.x); float w = nz(vC.xz * 0.33 + 0.2) - 0.5, up = step(a.b + w * 1.4, b.b); vec2 t = mix(ta, tb, up); float h = mix(a.b, b.b, up), id = mix(a.a, b.a, up);
  vec3 N = normalize(G + vec3(t.x, 0.0, t.y)); float occ = mix(0.10, 1.0, smoothstep(0.22, 0.62, h)) * mix(0.5, 1.0, smoothstep(0.0, 0.16, vH)); vec3 c = gold(vC, N, V, id, occ);
  float tw = fract(id * 13.7 + uT * 0.45); c += vec3(1.2, 0.74, 0.24) * smoothstep(0.05, 0.0, abs(tw - 0.5)) * smoothstep(0.80, 0.95, fract(id * 91.7)) * smoothstep(0.5, 0.75, h) * 0.8; gl_FragColor = vec4(c, 1.0); }`;
  const wakeCoin = (p, v, delay) => { let c = null; for (const o of coins) if (!o.on) { c = o; break; } if (!c) { for (const o of coins) if (o.rest > .25 && (!c || o.id < c.id)) c = o; } if (!c) return null; c.on = true; c.rest = 0; c.id = ++CO.serial; c.mode = 0; c.n = 0; c.p.copy(p); c.v.copy(v); c.q.set(rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5).normalize(); c.w.set(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(30); c.r = CR * (.9 + rnd() * .2); c.delay = delay || 0; c.vol = 0; c.j = rnd(); return c; };
  const cq = new T.Quaternion(), ca = new V3(), cb = new V3();
  function coinStep(c, dt) {
    if (c.delay > 0) { c.delay -= dt; return; }
    if (c.mode === 0) {
      c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt); const wl = c.w.length(); if (wl > .01) c.q.premultiply(cq.setFromAxisAngle(ca.copy(c.w).multiplyScalar(1 / wl), wl * dt)).normalize(); if (c.p.z < -4.24) { c.p.z = -4.24; c.v.z = Math.abs(c.v.z) * .4; }
      const g = pileAt(c.p.x, c.p.z), hh = c.r * .5; if (c.p.y < g + hh && c.v.y < 0) {
        c.p.y = g + hh; const hit = -c.v.y; c.n++; if (c.vol) { heapUp(mix(c.p.x, CO.at.x + (c.j - .5) * 2.2, .62), mix(c.p.z, CO.at.z - Math.abs(c.j - .5) * .5, .62), c.vol); c.vol = 0; } const soft = g > .03 ? .55 : 1; c.v.y = hit * .42 * soft * (.7 + .6 * rnd()); c.v.x = c.v.x * .62 * soft + (rnd() - .5) * hit * .22; c.v.z = c.v.z * .62 * soft + (rnd() - .5) * hit * .22; const sx = pileAt(c.p.x + CS, c.p.z) - pileAt(c.p.x - CS, c.p.z), sz = pileAt(c.p.x, c.p.z + CS) - pileAt(c.p.x, c.p.z - CS); c.v.x -= sx * 4; c.v.z -= sz * 4; c.w.set(c.v.z, (rnd() - .5) * 2, -c.v.x).multiplyScalar(12); if (D.coins.onHit && hit > 1.4) D.coins.onHit(c, hit);
        if (c.v.y < .5) { ca.copy(UP).applyQuaternion(c.q); if (ca.y < 0) { ca.negate(); c.q.multiply(cq.setFromAxisAngle(cb.set(1, 0, 0), Math.PI)); } c.th = Math.max(.25, Math.min(1.2, Math.acos(clamp(ca.y, -1, 1)))); c.ph = Math.atan2(ca.z, ca.x); c.sp = 0; c.vx = c.v.x; c.vz = c.v.z; c.mode = c.n < 4 && c.j < .35 && g < .03 && Math.hypot(c.vx, c.vz) > .45 ? 1 : 2; c.head = Math.atan2(c.vz, c.vx); c.rs = Math.min(2.4, Math.hypot(c.vx, c.vz) * 1.3); c.turn = (rnd() < .5 ? -1 : 1) * (.35 + rnd() * .7); }
      }
      return;
    }
    if (c.mode === 1) { c.rs *= Math.exp(-dt * .7); c.head += c.turn * dt * (.5 + 1.1 / (c.rs + .25)); c.p.x += Math.cos(c.head) * c.rs * dt; c.p.z = Math.max(-4.2, c.p.z + Math.sin(c.head) * c.rs * dt); c.sp += c.rs / c.r * dt; c.th = Math.PI / 2 - .12; c.ph = c.head + Math.PI / 2 * Math.sign(c.turn); const g = pileAt(c.p.x, c.p.z); c.p.y = g + c.r * Math.sin(c.th); if (c.rs < .34 || g > .06) { c.mode = 2; c.vx = Math.cos(c.head) * c.rs; c.vz = Math.sin(c.head) * c.rs; } }
    else { c.vx *= Math.exp(-dt * 5); c.vz *= Math.exp(-dt * 5); c.p.x += c.vx * dt; c.p.z = Math.max(-4.2, c.p.z + c.vz * dt); c.th *= Math.exp(-dt * 3.2); c.ph += dt * Math.min(44, 7.5 / Math.sqrt(c.th + .012)); const g = pileAt(c.p.x, c.p.z); c.p.y = Math.max(c.p.y - dt * 2, g + c.r * (Math.sin(c.th) + .085)); if (c.th < .03) c.rest += dt; }
    cq.setFromUnitVectors(UP, ca.set(Math.sin(c.th) * Math.cos(c.ph), Math.cos(c.th), Math.sin(c.th) * Math.sin(c.ph))); c.q.copy(cq).multiply(Q2.setFromAxisAngle(UP, c.sp));
  }
  D.coins = {
    onHit: null, get count() { return CO ? CO.n : 0; }, get height() { let h = 0; for (const x of pileH) if (x > h) h = x; return h; }, heightAt: pileAt, get heap() { return CO.at; },
    burst(p, n, d, s) { if (!CO) return; s = s === undefined ? .8 : s; for (let i = 0; i < n; i++) { V1.copy(d || UP).multiplyScalar(1.6 + rnd() * 1.6).add(V2.set((rnd() - .5) * 2.6 * s, (rnd() - .1) * 2.0 * s, (rnd() - .5) * 2.6 * s)); wakeCoin(V4.copy(p).add(V2.multiplyScalar(.02)), V1, i * .006); } },
    /* 每幀呼叫：從 pos 往 dir 噴，落地後往 coins.heap（預設小丑坐的地方）堆。rate 1 = 每秒約 240 枚，2.6 秒淹到約 1 單位高 */
    flood(p, d, rate) { if (!CO) return; CO.want = { p: (CO.fp = CO.fp || new V3()).copy(p), d: (CO.fd = CO.fd || new V3()).copy(d), r: rate === undefined ? 1 : rate }; },
    /* 全部飛向一點（1.1 秒）；給第二個參數 0..1 就由外面控制進度 */
    vacuum(to, k) { if (!CO) return; if (!vac) vac = { to: new V3(), k: 0, manual: false }; vac.to.copy(to); if (k !== undefined) { vac.manual = true; vac.k = k; } },
    clear() { if (!CO) return; coins.forEach(c => { c.on = false; }); pileH.fill(0); pileT.fill(0); vac = null; CO.want = null; CO.n = 0; floodL = 0; CO.settle = 0; CO.mesh.visible = CO.pile.visible = false; CO.dirty = true; }
  };
  function coinInit(scene, R) {
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.instanceCount = 0; const a = new T.InstancedBufferAttribute(new Float32Array(NC * 4), 4), b = new T.InstancedBufferAttribute(new Float32Array(NC * 4), 4); [a, b].forEach(q => q.setUsage(T.DynamicDrawUsage)); g.setAttribute('iP', a); g.setAttribute('iQ', b);
    const uVP = { value: new T.Matrix4() }, m = new T.Mesh(g, new T.ShaderMaterial({ name: 'DartCoins', fog: false, side: T.DoubleSide, uniforms: Object.assign({ uVP: uVP }, U), vertexShader: COIN_V, fragmentShader: COIN_F })); m.name = 'DartCoins'; m.frustumCulled = false; m.onBeforeRender = (r, s, cam) => { uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); };
    // 金幣堆的花紋：開機時畫一次
    const rt = new T.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping }); rt.texture.anisotropy = 4; const bm = new T.ShaderMaterial({ name: 'DartPileBake', depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BAKE_F }), bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const bq = new T.Mesh(bg, bm); bq.frustumCulled = false; const bs = new T.Scene(); bs.add(bq);
    const o0 = R.getRenderTarget(); R.setRenderTarget(rt); R.render(bs, new T.Camera()); R.setRenderTarget(o0); bm.dispose(); bg.dispose();
    const pg = new T.PlaneGeometry(1, 1, GX - 1, GZ - 1), ph = new T.BufferAttribute(new Float32Array(GX * GZ), 1), pn = new T.BufferAttribute(new Float32Array(GX * GZ * 3), 3); ph.setUsage(T.DynamicDrawUsage); pn.setUsage(T.DynamicDrawUsage); pg.setAttribute('aH', ph); pg.setAttribute('aN', pn); pg.deleteAttribute('uv'); pg.deleteAttribute('normal'); const pos = pg.attributes.position; for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) pos.setXYZ(j * GX + i, PX + (i - GX / 2) * CS, 0, PZ + (j - GZ / 2) * CS);
    const pm = new T.Mesh(pg, new T.ShaderMaterial({ name: 'DartPile', fog: false, side: T.DoubleSide, uniforms: Object.assign({ tPile: { value: rt.texture } }, U), vertexShader: 'attribute float aH; attribute vec3 aN; varying vec3 vC, vNw; varying float vH; void main(){ vH = aH; vNw = aN; vC = vec3(position.x, aH - 0.012, position.z); gl_Position = projectionMatrix * viewMatrix * vec4(vC, 1.0); }', fragmentShader: PILE_F })); pm.name = 'DartPile'; pm.frustumCulled = false; m.visible = pm.visible = false; D.root.add(m, pm);
    for (let i = 0; i < NC; i++) coins.push({ on: false, p: new V3(), v: new V3(), q: new T.Quaternion(), w: new V3(), rest: 0, delay: 0 }); CO = { mesh: m, pile: pm, g, a, b, ph, pn, n: 0, serial: 0, dirty: true, want: null, settle: 0, at: new V3(.72, 0, -1.68) };
  }
  function coinUpdate(dt) {
    if (CO.want) { const w = CO.want; floodL += dt * 240 * w.r; const n = Math.min(floodL | 0, 18); floodL -= n; for (let i = 0; i < n; i++) { V1.copy(w.d).normalize().multiplyScalar(1.9 + rnd() * 1.5).add(V2.set((rnd() - .5) * 1.5, (rnd() - .3) * 1.3, (rnd() - .5) * .9)); const c = wakeCoin(V4.copy(w.p).add(V2.set((rnd() - .5) * .3, (rnd() - .5) * .3, .06)), V1, rnd() * dt); if (c) c.vol = .0072; } CO.want = null; }
    let n = 0; const A = CO.a.array, B2 = CO.b.array, dt2 = Math.min(dt, .033); if (vac && !vac.manual) vac.k += dt / 1.1;
    for (const c of coins) {
      if (!c.on) continue; if (!vac) { coinStep(c, dt2); if (c.rest > 5.5) { c.p.y -= dt * .03; if (c.rest > 7.5) c.on = false; } } if (c.delay > 0 || !c.on) continue; let r = c.r, x = c.p.x, y = c.p.y, z = c.p.z;
      if (vac) { const k = clamp(vac.k * 1.5 - c.j * .5, 0, 1), e = k * k * (3 - 2 * k), s = Math.sin(k * Math.PI); if (k >= 1) continue; x = mix(x, vac.to.x, e) + Math.cos(c.j * 40 + k * 5) * s * .5; y = mix(y, vac.to.y, e) + s * .8; z = mix(z, vac.to.z, e) + Math.sin(c.j * 40 + k * 5) * s * .5; r *= 1 - .6 * e; }
      const i = n++ * 4; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = r; B2[i] = c.q.x; B2[i + 1] = c.q.y; B2[i + 2] = c.q.z; B2[i + 3] = c.q.w;
    }
    if (vac) { for (let i = 0; i < pileH.length; i++) pileH[i] *= Math.exp(-dt * 5); CO.dirty = true; if (vac.k >= 1) { D.coins.clear(); return; } }
    CO.n = n; CO.g.instanceCount = n; CO.mesh.visible = n > 0; if (n) { CO.a.needsUpdate = CO.b.needsUpdate = true; if (!vac) CO.settle = 30; }
    if (CO.dirty || CO.settle > 0) {
      CO.settle--; slump(); slump(); CO.dirty = false; let any = false; const H1 = CO.ph.array, N1 = CO.pn.array; for (let q = 0; q < GZ; q++) for (let p = 0; p < GX; p++) { const o = q * GX + p, h = pileH[o], hx = (pileH[q * GX + Math.min(GX - 1, p + 1)] - pileH[q * GX + Math.max(0, p - 1)]) / (2 * CS), hz = (pileH[Math.min(GZ - 1, q + 1) * GX + p] - pileH[Math.max(0, q - 1) * GX + p]) / (2 * CS), l = 1 / Math.sqrt(1 + hx * hx + hz * hz); H1[o] = h; N1[o * 3] = -hx * l; N1[o * 3 + 1] = l; N1[o * 3 + 2] = -hz * l; if (h > .012) any = true; }
      CO.pile.visible = any; if (any) CO.ph.needsUpdate = CO.pn.needsUpdate = true;
    }
  }
  const PARTS = [
    { init: boardInit, update: boardUpdate, reset: boardReset }, { init: dartInit, update: dartUpdate, reset: dartReset }, { init: handInit, reset: () => H.reset() }, { init: bagInit, reset: () => { D.bag.show(false); D.bag.open = 0; } },
    { init: gagInit, update: (dt, t) => { for (const n in gags) gags[n].step(dt, t); }, reset: () => { for (const n in gags) gags[n].show(false).squash(0); } }, { init: mugInit, update: dt => mugs.forEach(m => m.step(dt)), reset: () => mugs.forEach(m => { m.show(false); m.fill = 1; }) },
    { init: splashInit, reset: () => { if (!hold) D.splash(0); } }, { init: coinInit, update: coinUpdate, reset: () => D.coins.clear() }
  ];

  /* ==================== 開關 ==================== */
  D.init = function (scene, renderer) {
    if (D.built) return; D.built = true; D.renderer = renderer; D.scene = scene; const X = SG.assets.tex; U.tNoise.value = X.noise; U.tLeather.value = X.det_leather; U.tLinen.value = X.det_linen; U.tSkin.value = X.det_skin; U.tBurlap.value = X.det_burlap;
    D.root = new T.Group(); D.root.name = 'Darts'; D.root.visible = false; atlasInit(); U.tAtlas.value = atlasTex; PARTS.forEach(p => p.init && p.init(scene, renderer)); scene.add(D.root);
  };
  let clock = 0;
  D.show = function (on) { D.on = !!on; if (D.root) D.root.visible = D.on; };
  D.update = function (dt, t) { if (!D.on) return; clock += dt; t = t >= 0 ? t : clock; U.uT.value = t % 600; PARTS.forEach(p => p.update && p.update(dt, t)); };
  D.reset = function () { if (D.built) PARTS.forEach(p => p.reset && p.reset()); };
})();
