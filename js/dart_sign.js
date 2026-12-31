/* 紅心豪賭：靶櫃左右兩面電子看板。立體的發光字、中獎時數字旋轉出來再砸下、LED 底板的放射與跑燈。
 *
 *   SG.dartSign(ctx)  由 darts.js 呼叫，回傳 { init, update, reset } 與 api：
 *     write(side, rows)     side -1 左、1 右；rows = [{ label, num, col }]。數字有變的那一列會旋轉、砸下；沒變的不動；多一列、少一列時其他的滑過去
 *     win(side, rows)       暫時換成中獎的內容；back(side) 換回來
 *     party(k)              大獎：兩面一起狂閃（0..1）
 *     onSlam = fn(side, p, col, big)   數字砸下的那一刻（世界座標）：震動、音效、火花由表演決定
 *     SPIN                  從開始轉到砸下幾秒：要對準別的事情時，提早這麼多秒呼叫 write
 *
 * 做法：
 *   字      assets/pack_sign.js 的距離場（tools/dart_sign_font.py 烤的），不靠裝置上的字體
 *   立體    每個字是一個薄盒子，像素裡沿著視線找到字的正面或側面，所以轉起來有真的厚度；全部的字一次畫完（實例化）
 *   底板    darts.js 的 SURF_LED 用這裡的 PANEL 片段，全部用算的，不查圖
 *   時間    用真的秒數走（慢動作時也不變慢），才對得上計分與音效 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, TAU = Math.PI * 2, clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const MAX = 96, SPIN = .58, DROP = .09, HIT = SPIN + DROP, PW = .501, PH = 1.25;      // 看板的寬、高（公尺）
  const hsh = n => { const v = Math.sin(n * 91.345) * 47453.5453; return v - Math.floor(v); };

  /* 底板（SURF_LED 裡、gE 等都已宣告）：36×90 顆燈。uSgA／uSgB = 左／右：砸下之後幾秒、多強、第幾種顏色、數字的高度 */
  const PANEL_HEAD = `
uniform vec4 uSgA, uSgB; uniform float uParty;
vec3 sgHue(float k){ return k < 0.5 ? CY : k < 1.5 ? MG : k < 2.5 ? GD : LM; }
`, PANEL = `
    float s = fract(vK.x) > 0.05 ? 1.0 : 0.0, k = s < 0.5 ? uScr.x : uScr.y; vec4 W = s < 0.5 ? uSgA : uSgB; vec2 uv = vK.zw, N = vec2(36.0, 90.0), gp = uv * N, id = floor(gp), gl = fract(gp) - 0.5, q = (id + 0.5) / N; float pw = max(fwidth(gp.x), fwidth(gp.y));
    float bead = mix(0.42, 1.55 * smoothstep(0.46, 0.20, length(gl)), smoothstep(0.85, 0.30, pw)), spec = smoothstep(0.35, 0.10, pw) * smoothstep(0.20, 0.05, length(gl - vec2(-0.10, 0.12)));
    vec3 zc = s < 0.5 ? CY : MG, e = zc * (0.010 + 0.012 * q.y), wc = sgHue(W.z), alt = W.z < 0.5 ? MG : W.z < 1.5 ? CY : W.z < 2.5 ? MG : GD; float age = W.x, pt = uParty, win = max(W.y * exp(-age * 1.15), pt * 0.8);
    // 下緣的等化器：跟著音樂跳的長條
    float col = floor(q.x * 12.0), hh = 0.035 + 0.115 * nz(vec2(col * 0.173 + s * 0.41, uT * 0.31)) * (0.55 + 0.45 * sin(uT * (5.0 + 3.0 * h1(col + s * 7.0)) + col)) + 0.16 * win * h1(col + floor(uT * 9.0)) + 0.95 * W.y * exp(-age * 4.2) * step(0.0, age) * (0.35 + 0.65 * h1(col * 1.7 + W.w * 9.0)), bar = step(q.y, hh) * step(0.2, fract(q.x * 12.0));
    e += mix(zc, mix(alt, wc, 0.5), smoothstep(0.04, 0.16, q.y)) * bar * (0.10 + 0.26 * win);
    // 中獎：等化器衝到頂、從數字後面放射出去的光條、往外噴的光點、數字背後炸亮一下、彩色紙花往下掉
    if (win > 0.004) {
      vec2 p = (q - vec2(0.5, W.w)) * vec2(0.501, 1.25); float r = length(p), an = atan(p.y, p.x) / 6.28318; vec3 al = pt > 0.0 ? sgHue(mod(floor(uT * 3.0 + s), 4.0)) : alt;
      float wd = an * 9.0 + uT * 0.42 * (s < 0.5 ? 1.0 : -1.0), ray = step(0.5, fract(wd)); e += mix(al * 0.42, wc * 0.66, ray) * smoothstep(0.02, 0.34, r) * (0.75 + 0.25 * sin(r * 26.0 - uT * 14.0)) * win;
      float sp = floor(an * 40.0 + 80.0), v = 0.35 + 1.1 * h1(sp + W.w * 3.0), tt = pt > 0.0 ? fract(uT * 0.9 + h1(sp * 1.7)) : age, rr = v * (1.0 - exp(-tt * 3.2)) * 0.62; e += mix(wc, vec3(1.0, 0.95, 0.85), 0.25) * step(0.35, h1(sp * 2.3)) * smoothstep(0.075, 0.0, rr - r) * step(r, rr) * exp(-tt * 1.6) * 1.5 * min(1.0, win * 3.0);
      float cx = id.x, fall = q.y + max(age, 0.0) * (0.35 + 0.5 * h1(cx)) + uT * 0.12, cy = floor(fall * 45.0), on = step(0.925, h2(vec2(cx, cy))); e += sgHue(floor(h1(cx * 3.1 + cy) * 4.0)) * on * smoothstep(0.10, 0.45, age + pt) * min(1.0, win * 2.2) * 1.5;
      e += (wc + 0.22) * exp(-age * 7.0 - r * r * mix(26.0, 9.0, clamp(age * 5.0, 0.0, 1.0))) * W.y * 0.9 * step(0.0, age);
    }
    // 外框：兩圈燈，外圈跑燈（中獎時快三倍、兩色交替）
    vec2 b = min(id, N - 1.0 - id); float edge = min(b.x, b.y); if (edge < 1.5) {
      float path = b.y < b.x ? (q.y > 0.5 ? id.x : -id.x) : (q.x > 0.5 ? -id.y : id.y), run = fract((path + uT * mix(7.0, 24.0, clamp(win * 1.6, 0.0, 1.0)) * (s < 0.5 ? 1.0 : -1.0)) / 6.0), hot = smoothstep(0.0, 0.5, run) * step(run, 0.62);
      e = edge < 0.5 ? mix(zc, run < 0.31 ? wc : alt, clamp(win * 2.0, 0.0, 1.0)) * (0.22 + 1.25 * hot + 0.5 * win) + 0.35 * hot * win : zc * 0.05; }
    // 開機：由上往下亮起來
    float line = 1.0 - k * 1.05, seen = smoothstep(line - 0.01, line + 0.01, q.y), scan = k < 1.15 ? exp(-abs(q.y - line) * 30.0) : 0.0;
    c = vec3(0.004, 0.005, 0.008); gR = 0.24; float pk = (0.35 + 0.65 * uPick) * (1.0 - 0.985 * uPeek.z);
    gE = ((e * seen + zc * scan * 1.1) * bead + zc * spec * 0.02) * pk;`;

  const VERT = `
attribute vec4 iA, iB, iC, iG, iH; uniform vec3 uJolt; uniform vec4 uAt; varying vec3 vP, vD; varying vec4 vG, vC2; varying vec3 vK2; varying vec2 vHd;
void main(){
  mat3 R = mat3(iA.xyz, iB.xyz, cross(iA.xyz, iB.xyz)); vec3 S = vec3(iC.w, iG.w, iC.w), P = vec3(iA.w, iB.w, iH.w) + uJolt * 0.35;
  vec3 h = vec3(iG.z + 0.19, 0.5 + 0.19, uAt.w / S.z * iH.y), p = position * h; vec4 wp = modelMatrix * vec4(R * (p * S) + P, 1.0);
  vec3 ro = ((cameraPosition - modelMatrix[3].xyz - P) * R) / S; float m = ro.z < 0.0 ? -1.0 : 1.0; vec3 mm = vec3(m, 1.0, m);      // 轉到背面時，背面也是一個正的字
  vP = p * mm; vD = (p - ro) * mm; vG = iG; vC2 = vec4(iC.xyz, iH.x); vK2 = vec3(iH.z, iA.w * 1.7 + iB.w, iH.y); vHd = vec2(h.z, h.x); gl_Position = projectionMatrix * viewMatrix * wp;
}`;
  const frag = A => `
uniform sampler2D tSign; uniform float uT, uPick; uniform vec4 uPeek; varying vec3 vP, vD, vK2; varying vec4 vG, vC2; varying vec2 vHd;
float sd(vec2 p){ vec2 q = clamp(p * ${(A.body / A.cell).toFixed(5)} + 0.5, 0.012, 0.988); return (texture2D(tSign, vec2(vG.x + q.x * ${(1 / A.cols).toFixed(6)}, vG.y + q.y * ${(1 / A.rows).toFixed(6)})).r - 0.50196) * ${(2 * A.range / A.body).toFixed(5)}; }      // 正 = 在字裡面；單位是字高
void main(){
  vec3 d = normalize(vD); float hd = vHd.x, l = max(length(d.xy), 1e-4), px = 0.7 * length(vec2(length(dFdx(vP.xy)), length(dFdy(vP.xy)))), front = step(hd * 0.98, vP.z), s0 = sd(vP.xy), cov = front * clamp(s0 / px + 0.5, 0.0, 1.0);
  // 沿著視線往裡走：離字多遠就走多遠，碰到就是側面
  float t = 0.0, tz = d.z < -1e-3 ? (-hd - vP.z) / d.z : 9.0, m = s0, sn = s0; bool hit = false;
  if (cov < 0.999) for (int i = 0; i < 9; i++) { if (sn > -0.003 && (i > 0 || front < 0.5)) { hit = true; break; } t += max(-sn, 0.007) / l; if (t > tz) break; vec2 e = vP.xy + d.xy * t; if (abs(e.x) > vHd.y || abs(e.y) > 0.69) break; sn = sd(e); m = max(m, sn); }
  float side = hit ? 1.0 : clamp(m / px + 1.0, 0.0, 1.0) * step(front, 0.5); vec3 C = vC2.rgb, face = vec3(0.0), wall = vec3(0.0); float fl = vC2.w;
  vec2 g = vec2(sd(vP.xy + vec2(0.012, 0.0)) - sd(vP.xy - vec2(0.012, 0.0)), sd(vP.xy + vec2(0.0, 0.012)) - sd(vP.xy - vec2(0.0, 0.012)));
  if (cov > 0.0) {
    vec2 n = -g / max(length(g), 1e-4); float y = vP.y + 0.5, kb = vK2.z < 0.9 ? 0.45 : 1.0, bev = smoothstep(0.052 * kb, 0.030 * kb, s0), lip = smoothstep(0.034 * kb, 0.024 * kb, s0) * smoothstep(0.0, 0.012 * kb, s0);
    vec3 top = mix(C, vec3(1.0), 0.45), low = C * C * 0.50 + C * 0.08, body = y > 0.52 ? mix(C * 0.92, top * 1.22, smoothstep(0.52, 1.0, y)) : mix(low, C * 1.15 + 0.04, smoothstep(0.0, 0.50, y) * smoothstep(0.0, 0.50, y));      // 上半往白、下半從深到亮，中間一條地平線
    vec2 bg = vP.xy * 15.0; float bp = max(fwidth(bg.x), fwidth(bg.y)), bd = mix(1.0, 0.62 + 0.95 * smoothstep(0.50, 0.16, length(fract(bg) - 0.5)), smoothstep(0.55, 0.22, bp)); body *= mix(1.0, bd, step(0.9, vK2.z));      // 面板後面一顆顆的燈
    float lit = dot(n, normalize(vec2(-0.45, 0.90))); vec3 edge = mix(C * 0.30, mix(C, vec3(1.0), 0.80) * 1.9, smoothstep(-0.55, 0.85, lit));                       // 斜邊：左上亮、右下暗
    face = mix(body, edge, bev) + (C * 0.9 + 0.35) * lip * 0.5; float sw = fract(uT * 0.23 - vK2.y * 0.6) * 5.0 - 1.4, sh = vP.x * 0.55 + vP.y - sw; face += (0.55 + C * 0.35) * exp(-sh * sh * 60.0) * (0.35 + 0.65 * bev); face += (C * 1.1 + 0.30) * fl;
  }
  if (cov < 0.999 && side > 0.0) {
    vec2 q2 = vP.xy + d.xy * t; vec2 n2 = -vec2(sd(q2 + vec2(0.012, 0.0)) - sd(q2 - vec2(0.012, 0.0)), sd(q2 + vec2(0.0, 0.012)) - sd(q2 - vec2(0.0, 0.012))); n2 /= max(length(n2), 1e-4);
    float zf = clamp((hd - vP.z - d.z * t) / (2.0 * hd), 0.0, 1.0), up = 0.55 + 0.45 * dot(n2, normalize(vec2(-0.35, 0.94))); wall = C * (0.10 + 0.75 * exp(-zf * 3.2)) * (0.35 + 0.95 * up) + vec3(0.55) * exp(-zf * 16.0) * up + C * fl * 0.7;
  }
  if (vK2.x < 0.0) { float gh = smoothstep(-0.075, 0.0, s0) * (0.35 + 0.65 * smoothstep(0.075, 0.0, s0)); gl_FragColor = vec4(C * gh * front * -vK2.x * (0.35 + 0.65 * uPick) * (1.0 - 0.985 * uPeek.z), 0.0); return; }      // 殘影：只有光，沒有黑邊
  // 字的外面先留一圈黑邊（跟背景分得開），再往外是光暈
  float ol = smoothstep(-0.060, -0.030, m), a = max(cov, side), glow = (exp(m * 20.0) * 0.55 + exp(m * 7.5) * 0.20) * smoothstep(-0.185, -0.085, m) * (0.75 + 1.6 * fl);
  float alpha = max(a, ol * 0.88) * vK2.x; vec3 o = (mix(wall * side, face, cov) + C * glow * (1.0 - max(a, ol * 0.8))) * vK2.x;
  if (alpha + glow < 0.004) discard; float pk = (0.35 + 0.65 * uPick) * (1.0 - 0.985 * uPeek.z); gl_FragColor = vec4(o * pk, alpha);
}`;

  SG.dartSign = function (ctx) {
    const A = window.ASSETS.sign, U = ctx.U, BU = ctx.BU, C = ctx.colors, NOW = [], api = { SPIN: HIT, onSlam: null }; let mesh = null, at = {}, now = 0, partyTo = 0;
    BU.uSgA = { value: new T.Vector4(9, 0, 0, .5) }; BU.uSgB = { value: new T.Vector4(9, 0, 1, .5) }; BU.uParty = { value: 0 };
    const gid = {}, width = c => A.w[gid[c]] || .3; [...A.chars].forEach((c, i) => { gid[c] = i; });
    const side = [-1, 1].map(s => ({ s, rows: [], keep: null, boot: false, m: null })), of = s => side[s < 0 ? 0 : 1];

    function init(parent, place) {                                         // place(side) = 那面看板正中央的矩陣（x 右、y 上、z 朝外；鏢靶的座標）
      side.forEach(q => { q.m = place(q.s); });
      const g = new T.InstancedBufferGeometry(), b = new T.BoxGeometry(2, 2, 2); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal); g.instanceCount = 0;
      for (const n of ['iA', 'iB', 'iC', 'iG', 'iH']) { at[n] = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); at[n].setUsage(T.DynamicDrawUsage); g.setAttribute(n, at[n]); }
      const mat = new T.ShaderMaterial({ uniforms: { uT: U.uT, uPick: U.uPick, uPeek: BU.uPeek, uJolt: BU.uJolt, uAt: { value: new T.Vector4(0, 0, 0, .022) }, tSign: { value: texture() } }, vertexShader: VERT, fragmentShader: frag(A), transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
      mesh = new T.Mesh(g, mat); mesh.name = 'DartSign'; mesh.frustumCulled = false; mesh.renderOrder = 5; parent.add(mesh); return mesh;
    }
    function texture() {
      const W = A.cell * A.cols, H = A.cell * A.rows, d = new Uint8Array(W * H), tex = new T.DataTexture(d, W, H, T.RedFormat), im = new Image(); tex.minFilter = tex.magFilter = T.LinearFilter; tex.generateMipmaps = false; tex.unpackAlignment = 1;
      api.ready = new Promise(ok => { im.onload = () => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const p = g.getImageData(0, 0, W, H).data; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[(H - 1 - y) * W + x] = p[(y * W + x) * 4]; tex.needsUpdate = true; ok(); }; im.onerror = ok; im.src = A.png; }); return tex;
    }

    /* ---------- 內容 ---------- */
    const GAP = .085, natural = s => [...s].reduce((w, c) => w + width(c), 0) + Math.max(0, [...s].length - 1) * GAP;
    function layout(q) {                                                   // 每一列的高度與字的大小（公尺）
      const n = q.rows.length; q.rows.forEach((r, i) => {
        const hy = n > 1 ? .29 - i * .56 : .03, lh = n > 1 ? .098 : .122, room = n > 1 ? .225 : .30, nat = Math.max(.6, natural(r.num)), sx = Math.min(room, .425 / nat), sy = Math.min(room, sx * 1.42); r.to = { ly: hy + sy / 2 + .055, lh: Math.min(lh, .42 / natural(r.label)), ny: hy - lh / 2 - .01, sx, sy };
      });
    }
    function put(q, rows, first) {
      const old = q.rows; q.rows = rows.map((r, i) => { const p = old[i], same = p && p.label === r.label && p.num === r.num; return same ? p : { label: r.label, num: r.num, col: r.col || [C.CYAN, C.MAG, C.GOLD, C.LIME][r.hue], hue: r.hue || 0, big: r.big || 0, was: p && p.label === r.label ? p.num : '', cur: p && p.label === r.label ? p.cur : null, born: p && p.label === r.label ? p.born : now + (first ? .25 + .22 * i : 0), t0: now + (first ? .25 + .22 * i : 0), hit: false, seed: Math.random() * 99 }; }); layout(q);
    }
    api.write = function (s, rows) { const q = of(s); if (q.keep) { q.keep = rows; return; } const first = !q.boot && rows.length; if (first) { q.boot = true; BU.uScr.value[s < 0 ? 'x' : 'y'] = 0; } put(q, rows, first); };
    api.win = function (s, rows) { const q = of(s); if (!q.keep) q.keep = q.rows.map(r => ({ label: r.label, num: r.num, col: r.col, hue: r.hue })); put(q, rows); };
    api.back = function (s) { const q = of(s), k = q.keep; if (!k) return; q.keep = null; put(q, k); q.rows.forEach(r => { r.t0 = r.born = -9; r.hit = true; }); };
    api.party = function (k) { partyTo = k; };
    api.busy = s => of(s).rows.some(r => !r.hit);

    /* ---------- 每幀：把每個字擺好 ---------- */
    const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), O = new T.Vector3(1, 1, 1), W = new T.Vector3(); let n = 0;
    function letter(q, c, x, y, z, sx, sy, rx, ry, rz, col, flash, alpha, thick) {
      const i = gid[c]; if (i === undefined || n >= MAX || Math.abs(alpha) < .01) return; M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), O).premultiply(q.m); const e = M.elements, k = n * 4, a = at.iA.array, b = at.iB.array, cc = at.iC.array, g = at.iG.array, h = at.iH.array;
      a[k] = e[0]; a[k + 1] = e[1]; a[k + 2] = e[2]; a[k + 3] = e[12]; b[k] = e[4]; b[k + 1] = e[5]; b[k + 2] = e[6]; b[k + 3] = e[13]; cc[k] = col[0]; cc[k + 1] = col[1]; cc[k + 2] = col[2]; cc[k + 3] = sx;
      g[k] = (i % A.cols) / A.cols; g[k + 1] = 1 - (Math.floor(i / A.cols) + 1) / A.rows; g[k + 2] = A.w[i] / 2; g[k + 3] = sy; h[k] = flash; h[k + 1] = thick; h[k + 2] = alpha; h[k + 3] = e[14]; n++;
    }
    function line(s, sx, fn) { const L = [...s]; let x = -natural(s) * sx / 2; L.forEach((c, i) => { const w = width(c) * sx; fn(c, x + w / 2, i, L.length); x += w + GAP * sx; }); }
    function draw(q, dt) {
      const u = q.s < 0 ? BU.uSgA.value : BU.uSgB.value; u.x += dt;
      for (const r of q.rows) {
        const o = r.to; if (!r.cur) r.cur = Object.assign({}, o); else for (const k in o) r.cur[k] += (o[k] - r.cur[k]) * (1 - Math.exp(-dt * 14)); const c = r.cur, t = now - r.t0, a = t - HIT, ap = ss(0, .14, now - r.born); if (now < r.born) continue;
        if (a >= 0 && !r.hit) {                                            // 砸下
          r.hit = true; u.x = 0; u.y = 1 + .5 * r.big; u.z = r.hue; u.w = .5 + c.ny / PH; if (api.onSlam) { W.set(0, c.ny - c.sy * .5, .03).applyMatrix4(q.m).add(ctx.C); api.onSlam(q.s, W, r.col, r.big); }
        }
        const ring = a >= 0 ? Math.exp(-a * 8) : 0, fl = a >= 0 ? Math.exp(-a * 8) * 1.15 : 0, wide = Math.max(.3, natural(r.num)) * c.sx, grow = clamp(Math.min(.74 / (wide * 1.30), .42 / c.sy), 1.12, 1.52 + .2 * r.big) - 1, sway = .10 * Math.sin(now * .9 + q.s + c.ny * 3), hop = .030 * ring * Math.abs(Math.sin(a * 21)), num = r.num, wn = [...r.was];
        line(r.label, c.lh, (ch, x, i) => letter(q, ch, x, c.ly + hop * 1.3, .016 + .05 * ring * (a < .5 ? 1 : 0) * Math.abs(Math.sin(a * 17 + i)), c.lh, c.lh, 0, sway * .8 + .5 * (1 - ap), .05 * ring * Math.sin(a * 30 + i * 2), r.col.map(v => mix(v, .75, .10)), fl * .5, ap, .55));
        line(num, c.sx, (ch, x, i, L) => {
          const dl = i * .035, p = clamp((t - dl) / (SPIN - .035 * Math.min(L - 1, 7)), 0, 1), dg = ch >= '0' && ch <= '9', left = (1 - p) * (1 - p) * (5 + r.big) * Math.PI, half = Math.floor(left / Math.PI + .5), up = t < 0 ? 0 : ss(0, .30, p), q3 = clamp((t - SPIN) / DROP, 0, 1), lift = t >= HIT ? 0 : up * (1 - q3 * q3 * q3), old = wn[wn.length - L + i];
          let g = ch; if (t < 0) g = old || ''; else if (half > 0) g = dg ? (p < .12 && old && old >= '0' && old <= '9' ? old : String(Math.floor(hsh(r.seed + i * 7.3 + half) * 10))) : ch; if (!g) return;
          const sq = a >= 0 ? Math.exp(-a * 11) * Math.cos(a * 34) : 0, j = hsh(r.seed + i) - .5, sc = 1 + grow * lift, sm = p > 0 && p < 1 ? 1 : 0;
          letter(q, g, x * mix(1, 1.30, lift), c.ny + .02 * lift - c.sy * .12 * Math.max(0, sq) + hop, .024 + (.24 + .08 * r.big) * lift, c.sx * sc * (1 + .13 * sq), c.sy * sc * (1 - .24 * sq), -.16 * lift + .10 * ring * Math.sin(a * 27), t < 0 ? sway : (half & 1 ? left - half * Math.PI : left - half * Math.PI) + sway * (1 - lift), j * .34 * ring * Math.sin(a * 31 + i), r.col, Math.max(fl, .10 * lift * sm), wn.length || t >= 0 ? (r.was ? 1 : ss(0, .08, t - dl)) : 0, 1);
        });
        for (let e = 0; e < 2; e++) {                                      // 砸下的那一刻，數字的殘影往外炸開兩層
          const k = (a - e * .07) / (.36 + .08 * r.big); if (k <= 0 || k >= 1) continue; const z = 1 + (.85 + .35 * r.big) * (1 - (1 - k) * (1 - k)); line(num, c.sx, (ch, x) => letter(q, ch, x * z, c.ny + (z - 1) * .02, .03 + .10 * k, c.sx * z, c.sy * z, 0, sway, 0, r.col, 0, -(1 - k) * (1 - k) * (e ? .45 : .8), 1));
        }
      }
    }
    function update(rt) {
      if (!mesh) return; now += rt; n = 0; side.forEach(q => draw(q, rt)); mesh.geometry.instanceCount = n; mesh.visible = n > 0; for (const k in at) { at[k].needsUpdate = true; at[k].updateRange.count = n * 4; }
      const p = BU.uParty; p.value += (partyTo - p.value) * (1 - Math.exp(-rt * 5)); if (p.value < .003 && !partyTo) p.value = 0;
    }
    function reset() { side.forEach(q => { q.rows = []; q.keep = null; q.boot = false; }); partyTo = 0; BU.uParty.value = 0; BU.uSgA.value.set(9, 0, 0, .5); BU.uSgB.value.set(9, 0, 1, .5); BU.uScr.value.set(1.2, 1.2, 0, 0); api.onSlam = null; if (mesh) { mesh.geometry.instanceCount = 0; mesh.visible = false; } }
    return { init, update, reset, api };
  };
  SG.dartSign.PANEL_HEAD = PANEL_HEAD; SG.dartSign.PANEL = PANEL; SG.dartSign.SIZE = [PW, PH];
})();
