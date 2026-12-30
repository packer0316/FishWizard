/* 換場演出「撕開的書頁」（warp.js 的第二種轉場）：巫師一揮杖，畫面中間裂開一道光；光照到的地方，世界變回羊皮紙上的一張插畫
 * （怪物在畫裡照樣會動）。裂縫越撐越開，看得到裡面的下一個世界，最後整頁從中間被撕成兩半、翻捲著飛走，撕碎的紙片摺成紙鳥飛進新場景。
 *
 * 時間軸（秒，SG.warp.T）：
 *   0    ～ 0.14  施法  光從杖尖射到畫面中央
 *   0.14 ～ 0.84  裂開  分三下裂開（HITS），岔出細縫；光從縫裡漏出來。同時舊場景從裂縫往外變成插畫，外圍畫上書頁的框線
 *   0.84 ～ 0.96  屏息  裂縫收窄、光暗一下。舊畫面存下來（SNAP）、真正換場景（SWAP）都在這裡，就算卡一下也像是蓄力
 *   0.96 ～ 1.24  撐開  紙邊被裡面的風掀起來，縫裡看得到新場景
 *   1.24 ～ 2.0   撕開  RIP。從中間往上下撕到底，兩半翻捲、背面寫滿符文，邊緣燒著
 *   2.0  ～ 3.2   落定  紙鳥拍著翅膀飛遠，畫面收斂到跟平常一模一樣
 *
 * 做法：一次只畫一個 3D 場景。SNAP 那一幀把舊場景（已經變成插畫）存成一張貼圖 page，之後畫的都是新場景，page 貼在兩片紙上。
 *   裂縫    每次開始時用亂數長出一條新的（fracture）：主裂縫是「高度 → 左右位置」的曲線 tEdge，兩片紙照著它裁，所以邊緣對得起來；岔開的細縫是一段一段的線
 *   插畫    把亮度取對數後，跟周圍比較找出線條，暗的地方畫排線，淡淡上一層原本的顏色；線條每秒重畫 9 次，微微抖動，像手繪動畫
 *   兩片紙  真的網格：每一列從紙還貼著的地方開始，沿著紙走、一邊轉向一邊累加，所以怎麼捲都不會被拉長；光從紙的背後透過來
 *   光幕    縫裡的光畫成一張小圖，從光源的位置往外拖開（體積光），紙會擋住它
 *   紙片、紙鳥、火星、符文  位置都是時間的函數，沒有逐幀累積，所以倒著播也對
 *   解析度  演出中間整個畫面用 LOW 畫、最後一道放大（warp.sharp、LAST_FS），開頭與結尾是全解析度；描線要的亮度先存成一張單色圖（TONE_FS）
 * 平常完全不執行，緩衝在演完時釋放。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, warp = SG.warp, S = SG.smooth;
  const HITS = [0.14, 0.34, 0.54];                   // 裂開的三下
  const SNAP = 0.86, SWAP = 0.88, RIP = 1.24, DUR = 3.2;      // 存下舊畫面、換場景、撕開、結束
  const CX = 0.5, CY = 0.58;                         // 裂縫的中心在畫面上的位置（左下角是原點）
  const LOW = 0.64;                                  // 演出中間用多少解析度畫（寬高的比例）
  const PAGE = 1;                                    // 舊場景變成插畫的程度。0 = 不變，直接把原本的畫面撕開
  const Y0 = -0.85, Y1 = 0.65;                       // tEdge 涵蓋的高度（以裂縫中心為 0、畫面高為 1）
  const f1 = x => x.toFixed(4);

  /* ==================== 著色器 ==================== */
  const VS = 'varying vec2 vUv;\nvoid main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  // 座標：p = 以裂縫中心為原點、畫面高 = 1；紙躺在 z = 0，鏡頭在 z = EYE
  const COMMON = `
const float TAU = 6.2831853, EYE = 1.55;
uniform sampler2D tNoise, tEdge;
uniform vec4 uView;                // 場景只畫在緩衝的左下角這麼大一塊（warp.js）
uniform vec2 uC;
uniform float uAspect, uPx, uT, uB, uGlow, uAmb, uOpen, uLen, uLeak, uSeed;
uniform vec3 uTint;
vec3 nz(vec2 p){ return textureLod(tNoise, p, 0.0).rgb; }
float edgeX(float y){ return textureLod(tEdge, vec2((y - ${f1(Y0)}) / ${f1(Y1 - Y0)}, 0.5), 0.0).r; }
/* 裂縫在高度 y 張開的半寬 */
float gap(float y){
  float k = clamp(1.0 - abs(y) / max(uLen, 1e-3), 0.0, 1.0);
  return uOpen * pow(k, 0.65) * (0.30 + 1.25 * smoothstep(0.32, 0.72, nz(vec2(y * 1.7 + uSeed, 0.37)).r) + 0.45 * (nz(vec2(y * 6.3 + uSeed, 0.71)).g - 0.5));
}
vec4 project(vec3 P){ float w = max(EYE - P.z, 0.06) / EYE; return vec4(((P.xy / w / vec2(uAspect, 1.0) + uC) * 2.0 - 1.0) * w, 0.0, w); }
/* 紙上的光：光源在裂縫後面。n = 看得到的那一面的法線；背著光的時候，光從紙的另一面透過來，偏暖 */
vec3 lit(vec3 alb, vec3 n, vec3 P){
  vec3 L = vec3(0.0, clamp(P.y, -0.32, 0.32), -0.20) - P;
  float d2 = dot(L, L), nl = dot(n, L) / sqrt(d2), I = uGlow / (1.0 + d2 * 11.0);
  float win = 0.5 + 0.5 * dot(n, normalize(vec3(-P.x, -0.5 * P.y, 0.10)));                    // 朝著開口的那一側比較亮
  return alb * (uAmb * (0.30 + 0.50 * abs(n.z) + 0.55 * win * smoothstep(0.0, 0.25, P.z)) + mix(vec3(0.95), uTint, 0.38) * I * (max(nl, 0.0) + max(-nl, 0.0) * vec3(0.78, 0.66, 0.50)));
}
/* 羊皮紙：大塊的深淺、斑點、纖維 */
vec3 parch(vec2 p){
  float a = nz(p * 0.47 + 0.31).r, b = nz(p * 2.1 + 0.17).g, c = nz(vec2(p.x * 3.0, p.y * 11.0)).r, d = nz(p * 13.0).b;
  vec3 col = mix(vec3(0.80, 0.655, 0.44), vec3(0.58, 0.40, 0.215), smoothstep(0.34, 0.72, a * 0.62 + b * 0.38));
  return col * (0.84 + 0.22 * c + 0.12 * d) * (1.0 - 0.30 * smoothstep(0.62, 0.80, b * 0.7 + a * 0.35));
}
/* 漏到紙面上的光：s = 離主裂縫多遠；ck = 細縫（線、離線多近） */
float beat(vec2 p){ return 0.80 + 0.35 * nz(vec2(uT * 1.9, 0.13)).r + 0.25 * (nz(p * 1.5 + uT * 0.7).g - 0.5); }
vec3 seam(float s, vec2 p, vec2 ck){
  float ends = smoothstep(uLen + 0.02, uLen - 0.16, abs(p.y));
  return ((vec3(1.0, 0.88, 0.70) * 0.60 * exp(-s * 280.0) + uTint * (0.24 * exp(-s * 60.0) + 0.055 * exp(-s * 12.0))) * ends
    + vec3(1.0, 0.90, 0.76) * ck.r * 1.25 + uTint * (pow(ck.g, 5.0) * 0.14 + pow(ck.g, 18.0) * 0.45)) * uLeak * beat(p);
}
/* 縫裡面流動的光：side = 離中線多遠、u = 佔半寬的多少 */
vec3 core(float side, float y, float u){
  float run = nz(vec2(side * 3.0 + 0.2, y * 1.3 - uT * 0.9)).r, run2 = nz(vec2(side * 9.0, y * 4.0 + uT * 1.7)).g;
  return mix(uTint * 1.1, vec3(1.0, 0.94, 0.84) * 2.6, smoothstep(1.10, 0.10, u + (run - 0.5) * 1.1)) * (0.45 + 1.0 * run2);
}`;

  /* ---------- 裂縫的線：r = 線本身，g = 離線多近（1 → 0）。用「取最大值」混合，交會的地方不會變亮 ---------- */
  const LINE_VS = `
attribute vec4 seg, par;           // 兩端的位置；兩端的寬度、兩端裂到的時間
uniform vec2 uC; uniform float uAspect;
varying vec2 vP; varying vec4 vSeg, vPar;
const float R = 0.045;
void main(){
  vec2 d = seg.zw - seg.xy, n; float L = max(length(d), 1e-5); d /= L; n = vec2(-d.y, d.x);
  vP = mix(seg.xy - d * R, seg.zw + d * R, position.y) + n * position.x * R;
  vSeg = seg; vPar = par;
  gl_Position = vec4((vP / vec2(uAspect, 1.0) + uC) * 2.0 - 1.0, 0.0, 1.0);
}`;
  const LINE_FS = `
varying vec2 vP; varying vec4 vSeg, vPar;
uniform float uGrow, uPx;
void main(){
  float end = (uGrow - vPar.z) / max(vPar.w - vPar.z, 1e-4);      // 還沒裂到的地方不畫
  if (end <= 0.0) discard;
  vec2 ab = vSeg.zw - vSeg.xy, ap = vP - vSeg.xy;
  float h = clamp(dot(ap, ab) / dot(ab, ab), 0.0, min(end, 1.0)), d = length(ap - ab * h);
  float w = mix(vPar.x, vPar.y, h), wide = max(w, uPx * 0.75);
  gl_FragColor = vec4(smoothstep(wide + uPx, wide - uPx * 0.6, d) * min(1.0, w / wide), max(0.0, 1.0 - d / 0.045) * min(1.0, w / 0.0012), 0.0, 1.0);
}`;

  /* ---------- 舊場景：裂縫、漏出來的光、變成插畫 ---------- */
  const OLD_FS = `
varying vec2 vUv;
uniform sampler2D tScene, tCrack, tTone;
uniform float uFront, uDark, uBake;
${COMMON}
vec3 scn(vec2 p){ return min(textureLod(tScene, clamp((uC + p / vec2(uAspect, 1.0)) * uView.xy, vec2(0.0), uView.zw), 0.0).rgb, vec3(24.0)); }
/* 亮度的對數，TONE_FS 先算好存成一張單色的圖：描線時每個像素要查 12 次，查單色的圖便宜很多 */
float ton(vec2 p){ return textureLod(tTone, clamp((uC + p / vec2(uAspect, 1.0)) * uView.xy, vec2(0.0), uView.zw), 0.0).r; }
/* 一組平行的排線：粗細不一、會斷開 */
float hatch(vec2 p, vec2 d, float w){
  float u = dot(p, d) * 118.0 + (nz(p * 1.9).r - 0.5) * 6.0, cut = nz(p * 5.0 + d * 0.3).g;
  w *= 0.55 + 0.9 * cut;
  return smoothstep(w + 0.24, w - 0.10, abs(fract(u) - 0.5) * 2.0) * smoothstep(0.02, 0.12, w);
}
/* 書頁外圍的框：一粗一細兩條線，四個角往內凹一個圓弧 */
float frame(vec2 p){
  vec2 h = vec2(uAspect, 1.0) * 0.5, e = h - abs(p + (uC - 0.5) * vec2(uAspect, 1.0));
  float d = min(min(e.x, e.y), length(e) - 0.072), o = 0.0012 + uPx * 0.4;
  return max(smoothstep(o + uPx, o, abs(d - 0.020) - 0.0010), 0.8 * smoothstep(o + uPx, o, abs(d - 0.031)));
}
vec3 drawing(vec2 p){
  vec2 wob = (nz(p * 2.6 + floor(uT * 9.0) * vec2(0.37, 0.61)).rg - 0.5) * 0.0050, q = p + wob;    // 手繪線的抖動
  vec3 c = scn(q);
  const float a = 0.0010, r = 0.0030;
  float m = log2(dot(c, vec3(0.30, 0.55, 0.15)) + 0.006);
  float fine = (m * 2.0 + ton(q + vec2(a, 0.0)) + ton(q - vec2(a, 0.0)) + ton(q + vec2(0.0, a)) + ton(q - vec2(0.0, a))) / 6.0;
  float t0 = ton(q + vec2(r, 0.0)), t1 = ton(q + vec2(r, r) * 0.707), t2 = ton(q + vec2(0.0, r)), t3 = ton(q + vec2(-r, r) * 0.707);
  float t4 = ton(q - vec2(r, 0.0)), t5 = ton(q - vec2(r, r) * 0.707), t6 = ton(q - vec2(0.0, r)), t7 = ton(q - vec2(-r, r) * 0.707);
  float wide = (t0 + t1 + t2 + t3 + t4 + t5 + t6 + t7) * 0.125;
  vec2 gr = vec2(t0 - t4 + 0.707 * (t1 + t7 - t3 - t5), t2 - t6 + 0.707 * (t1 + t3 - t5 - t7));
  float press = 0.60 + 0.8 * nz(p * 4.1).g, sure = smoothstep(-7.2, -4.6, wide);         // 下筆的輕重；全黑的地方只有雜訊，不描
  float line = max(smoothstep(0.24, 0.95, (wide - fine) * press), smoothstep(1.5, 4.0, length(gr) * press)) * sure;
  float g = smoothstep(-7.0, -0.6, wide), dark = 1.0 - g;
  float h = max(hatch(p + wob, vec2(0.62, 0.78), dark * 1.15 - 0.42), 0.7 * hatch(p + wob, vec2(0.93, 0.36), dark * 1.5 - 1.10));
  vec3 hue = c / (max(c.r, max(c.g, c.b)) + 0.015);
  hue = max(mix(vec3(dot(hue, vec3(0.33))), hue, 1.25), 0.0);
  vec3 col = parch(p) * mix(vec3(1.0), hue * 1.20, 0.52 * smoothstep(0.004, 0.06, max(c.r, max(c.g, c.b)))) * (0.70 + 0.42 * g);     // 淡淡上一層水彩
  col = mix(col, vec3(0.055, 0.028, 0.016), clamp(max(max(line * 0.90, h * 0.42), frame(p + wob * 0.6) * (0.55 + 0.4 * press)), 0.0, 1.0));
  return col + c * smoothstep(0.9, 4.0, max(c.r, c.g)) * 0.35;                  // 火焰、法陣這些發光的東西在畫裡是燙金的，還是會亮
}
void main(){
  vec2 as = vec2(uAspect, 1.0), p = (vUv - uC) * as;
  if (uBake > 0.5){ gl_FragColor = vec4(${PAGE ? 'drawing(p)' : 'scn(p)'}, 1.0); return; }
  float w = gap(p.y), side = p.x - edgeX(p.y), a = abs(side), out_ = max(a - w, 0.0);
  vec2 q = p;
  q.x -= sign(side) * w * exp(-out_ / 0.11);                                  // 紙被往兩邊推開
  vec2 ck = textureLod(tCrack, uC + (q + (nz(q * 9.0).rg - 0.5) * 0.0035) / as, 0.0).rg;

  float far = length(vec2(side, max(0.0, abs(p.y) - uLen * 0.75)));
  vec3 col = scn(q + (ck.g > 0.0 ? (nz(q * 6.0).rg - 0.5) * 0.012 * ck.g * ck.g : vec2(0.0)));      // 細縫旁邊的空氣是扭曲的
  col *= mix(1.0, 0.30 + 0.60 * exp(-far * 3.2), uDark);
  /* 從裂縫往外變成插畫：前緣不規則，像墨水沿著紙纖維暈開，邊緣燒著一線金光 */
  float rim = uFront - far - (nz(q * 1.1 + uSeed).r - 0.5) * 0.62 - (nz(q * 4.7).g - 0.5) * 0.20;
  float k = smoothstep(0.0, 0.030, rim) * ${f1(PAGE)};
  if (k > 0.0){
    vec3 pg = drawing(q);
    pg = mix(vec3(0.86, 0.76, 0.58), pg, smoothstep(0.0, 0.007, out_ + step(uOpen, 0.0)));                    // 裂口露出來的紙芯
    col = mix(col, lit(pg, vec3(0.0, 0.0, 1.0), vec3(q, 0.0)), k);
  }
  col += vec3(1.0, 0.46, 0.13) * ${f1(PAGE)} * step(0.001, uFront) * (0.75 * exp(-abs(rim - 0.010) * 130.0) + 0.09 * exp(-abs(rim) * 18.0)) * smoothstep(0.34, 0.70, nz(q * 7.0 + 0.4).r);
  col += seam(out_, p, ck);
  col = mix(col, core(side, p.y, a / max(w, 1e-5)) * beat(p), smoothstep(-uPx * 0.4, uPx * 1.1, w - a) * step(1e-5, w));
  gl_FragColor = vec4(col, 1.0);
}`;

  const TONE_FS = `
uniform sampler2D tScene;
void main(){ gl_FragColor = vec4(log2(dot(min(texelFetch(tScene, ivec2(gl_FragCoord.xy), 0).rgb, vec3(24.0)), vec3(0.30, 0.55, 0.15)) + 0.006), 0.0, 0.0, 1.0); }`;

  /* ---------- 新場景：縫裡的光散掉之後看得到；剛撕開時偏亮，眼睛適應了才恢復正常 ---------- */
  const NEW_FS = `
varying vec2 vUv;
uniform sampler2D tScene;
uniform float uZoom, uBright, uCore;
${COMMON}
void main(){
  vec2 as = vec2(uAspect, 1.0), p = (vUv - uC) * as;
  vec3 col = textureLod(tScene, clamp((uC + p / uZoom / as) * uView.xy, vec2(0.0), uView.zw), 0.0).rgb;
  if (uBright > 0.0){
    float r = length(p * vec2(1.0, 0.62)), g = uBright * exp(-r * 2.6) * (0.55 + 0.9 * nz(p * 0.7 - vec2(0.0, uT * 0.25)).r);
    col = col * (1.0 + 0.9 * g) + uTint * g * 0.05;
  }
  if (uCore > 0.0){ float s = p.x - edgeX(p.y), w = gap(p.y); col = mix(col, core(s, p.y, abs(s) / max(w, 1e-5) * uCore) * beat(p), uCore); }
  gl_FragColor = vec4(col, 1.0);
}`;

  /* ---------- 撕開的兩半 ---------- */
  const SHEET_VS = `
attribute vec2 aSV;                // s = 離裂縫多遠（往外為正）、v = 高度
uniform float uSide, uSlant, uLean, uLift;
varying vec2 vP; varying vec3 vN, vW; varying vec2 vFold;
${COMMON}
/* 紙上 (s, v) 這一點現在在哪裡。c = 這一列掀到哪裡；沿著紙從那裡走回裂縫，角度越轉越大 */
vec3 sheet(float s, float v, out float ph, out float c){
  float tau = max(0.0, uB - 0.19 * pow(min(abs(v) / 0.55, 1.5), 1.4) - uLean * (v + 0.08) * step(0.0001, uB));
  float up = uLift * (1.0 - smoothstep(0.10, 0.60, abs(v))) * (0.6 + 0.8 * nz(vec2(v * 1.3 + uSeed, 0.19 + uSide * 0.2)).r), k = clamp(tau / 0.82, 0.0, 1.0);
  c = 0.13 * up + 0.10 * smoothstep(0.0, 0.10, tau) + 1.32 * pow(k, 1.35);
  float th = max(1.15 * up, 2.95 * (1.0 - exp(-tau * 6.0))), lam = 0.15 + 0.30 * k, C = c - s, Z = 0.0;
  float flap = 0.42 * smoothstep(0.0, 0.25, tau) + 0.30 * up;
  ph = 0.0;
  if (s < c){
    C = 0.0;
    float ds = (c - s) / 14.0;
    for (int i = 0; i < 15; i++){
      float q = i < 14 ? (float(i) + 0.5) * ds : c - s;                       // 最後一次只算這一點的角度
      ph = th * smoothstep(0.0, lam, q) + flap * sin(q * 11.0 - uT * 19.0 + v * 3.1 + uSide * 1.3) * smoothstep(0.02, 0.35, q + 0.12 * up);
      if (i < 14){ C += cos(ph) * ds; Z += sin(ph) * ds; }
    }
  }
  float go = smoothstep(0.30, 0.95, uB);
  return vec3(uSlant * v + uSide * (c - C + gap(v) * exp(-max(s, 0.0) / 0.11) + 0.42 * go * go), v + 0.10 * go * v, Z + 0.10 * go + 0.05 * uLift * exp(-s * s * 14.0));
}
void main(){
  float ph, c, a, b;
  vec3 P = sheet(aSV.x, aSV.y, ph, c), up = sheet(aSV.x, aSV.y + 0.012, a, b) - sheet(aSV.x, aSV.y - 0.012, a, b);
  vN = uSide * normalize(cross(vec3(uSide * cos(ph), 0.0, -sin(ph)), up));
  vP = vec2(uSlant * aSV.y + uSide * aSV.x, aSV.y); vW = P; vFold = vec2(aSV.x - c, ph);
  gl_Position = project(P);
}`;
  const PAPER = `
uniform sampler2D tPage, tBack;
/* 紙的一點：正面是插畫，背面是羊皮紙和手寫的符文 */
vec3 paper(vec2 p, bool front, vec3 n, vec3 P){
  vec3 col = vec3(0.0);
  float ink = texture2D(tBack, vec2(0.5 - p.x * 0.80, 0.5 + p.y * 0.80)).r;
  if (front){ vec3 pg = textureLod(tPage, uC + p / vec2(uAspect, 1.0), 0.0).rgb; col = ${PAGE ? 'lit(pg, n, P)' : 'pg * (0.35 + 0.65 * abs(n.z))'}; }
  else {
    ink *= 0.75 + 0.5 * nz(p * 3.0).r;
    col = lit(mix(parch(p + 3.7), vec3(0.050, 0.024, 0.014), min(ink, 1.0) * 0.92), n, P) + uTint * ink * 0.05 * uGlow;
  }
  return col;
}`;
  const SHEET_FS = `
varying vec2 vP; varying vec3 vN, vW; varying vec2 vFold;
uniform float uSide, uBurn, uMask;
uniform sampler2D tCrack;
${COMMON}${PAPER}
void main(){
  float e0 = uSide * (vP.x - edgeX(vP.y)), n1 = nz(vP * vec2(3.1, 5.3)).r, n2 = nz(vP * 17.0).g, on = smoothstep(0.0, 0.010, uBurn);
  float e = e0 - uBurn * (0.15 + 1.5 * smoothstep(0.35, 0.75, n1)) - (n2 - 0.5) * 0.012 * on;       // 燒掉的份、撕毛的邊
  float aa = max(fwidth(e), 1e-5), a = smoothstep(-aa * 0.5, aa * 0.8, e);
  if (a < 0.004) discard;
  vec2 ck = textureLod(tCrack, uC + vP / vec2(uAspect, 1.0), 0.0).rg;
  if (uMask > 0.5){ gl_FragColor = vec4(vec3(0.30 * ck.r), 1.0) * a; return; }
  vec3 N = normalize(vN), V = normalize(vec3(0.0, 0.0, EYE) - vW);
  float nv = dot(N, V); bool front = nv > 0.0;
  if (!front) N = -N;
  vec3 col = paper(vP, front, N, vW);
  col *= 0.62 + 0.38 * smoothstep(0.0, 0.60, abs(nv));
  // 掀起來的那一片壓在上面：折線旁邊暗一點；捲起來的內側照不到光
  if (front) col *= 1.0 - 0.60 * exp(-max(vFold.x, 0.0) * 13.0) * smoothstep(0.2, 1.6, uB * 8.0);
  else col *= 0.55 + 0.45 * smoothstep(1.5, 2.9, abs(vFold.y));
  float pulp = smoothstep(0.0, 0.007 + 0.010 * n1 * on, e);
  if (pulp < 1.0) col = mix(lit(vec3(0.86, 0.76, 0.58), N, vW), col, pulp);           // 撕開的斷面：露出淺色的紙芯
  /* 撕開的邊燒著：一線白熱 → 橘紅的火 → 焦黑，斷斷續續 */
  float hot = smoothstep(0.30, 0.72, nz(vP * 5.0 + vec2(0.0, uT * 0.8)).r);
  col *= mix(1.0, smoothstep(0.004, 0.045, e + (n1 - 0.5) * 0.05), smoothstep(0.012, 0.040, uBurn));
  col += on * (vec3(1.0, 0.78, 0.48) * 1.5 * exp(-e * 480.0) * (0.25 + hot) + vec3(1.0, 0.33, 0.06) * 0.62 * exp(-e * 90.0) * hot);
  if (front && uLeak > 0.01) col += seam(max(e0, 0.0), vP, ck);
  gl_FragColor = vec4(col * a, a);
}`;

  /* ---------- 紙片：從裂縫炸出來的碎片，有稜有角，正面還看得到舊場景 ---------- */
  const SPIN = 'vec3 spin(vec3 v, vec3 k, float a){ return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }';
  const BIT_VS = `
attribute vec4 iO, iV, iR;         // 原本在紙上的位置、大小、種子；初速、出發的時間；轉軸、轉速
varying vec2 vP, vL; varying vec3 vN, vW; varying vec2 vS;
${COMMON}${SPIN}
void main(){
  float age = uT - iV.w;
  if (age < 0.0 || age > 1.5){ gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  vec2 l = position.xy * iO.z;
  float curl = (iO.w - 0.5) * 0.9 / iO.z, ang = iR.w * (1.0 - exp(-1.6 * age)) / 1.6;
  vec3 q = vec3(l, curl * l.x * l.x), n = normalize(vec3(-2.0 * curl * l.x, 0.0, 1.0));
  vec3 P = vec3(iO.xy, 0.0) + spin(q, iR.xyz, ang) + iV.xyz * (1.0 - exp(-2.4 * age)) / 2.4;
  P += vec3(0.035 * sin(age * 7.0 + iO.w * 40.0), -0.30 * age * age, 0.0);
  vP = iO.xy + l; vL = position.xy; vN = spin(n, iR.xyz, ang); vW = P; vS = vec2(iO.w, age);
  gl_Position = project(P);
}`;
  const BIT_FS = `
varying vec2 vP, vL; varying vec3 vN, vW; varying vec2 vS;
${COMMON}${PAPER}
void main(){
  float k = smoothstep(0.35, 1.15, vS.y + vS.x * 0.3), e = 2.0;
  for (int i = 0; i < 5; i++){                                                // 五條直線切出來的多邊形
    vec3 h = nz(vec2(float(i) * 0.217 + vS.x * 3.7, vS.x * 7.3)); float t = (float(i) + (h.r - 0.5) * 2.4) / 5.0 * TAU;
    e = min(e, 0.30 + 0.85 * h.g - dot(vL, vec2(cos(t), sin(t))));
  }
  e += 0.16 * (nz(vP * 21.0 + vS.x).g - 0.5) - k * (0.5 + 0.9 * nz(vP * 9.0 + vS.x).r);
  float aa = max(fwidth(e), 1e-4), a = smoothstep(-aa * 0.5, aa * 0.8, e);
  if (a < 0.004) discard;
  vec3 N = normalize(vN), V = normalize(vec3(0.0, 0.0, EYE) - vW); float nv = dot(N, V); bool front = nv > 0.0;
  if (!front) N = -N;
  vec3 col = mix(lit(vec3(0.86, 0.76, 0.58), N, vW), paper(vP, front, N, vW), smoothstep(0.04, 0.13, e)) * (0.55 + 0.45 * abs(nv));
  col = col * mix(1.0, smoothstep(0.0, 0.35, e), k) + vec3(1.0, 0.40, 0.09) * (0.9 * exp(-e * 14.0)) * max(k, step(0.62, vS.x) * 0.5) * (0.4 + nz(vP * 11.0 + uT).r);
  gl_FragColor = vec4(col * a, a);
}`;

  /* ---------- 紙鳥：一張方紙，飛出來的路上摺成一隻鳥，拍著翅膀飛走 ---------- */
  const BIRD_VS = `
attribute vec2 aFlat; attribute vec3 aBary;      // 還沒摺的時候在方紙上的位置；離三條邊多遠（畫摺痕用）
attribute vec4 iO, iV, iR;         // 起點、大小、種子；炸出去的方向、出發的時間；在鳥群裡的位置、壽命
uniform float uTurn;               // 整群往哪一邊繞（1 右、-1 左）
varying vec2 vP; varying vec3 vW, vS, vB;
${COMMON}
/* 貝茲曲線：從裂縫被炸開 → 往一側繞 → 大部分從鏡頭前掠過去，少數（iO.z 是負的）飛進新場景的遠處 */
vec3 path(float t){
  float k = clamp(t / iR.w, 0.0, 1.2), j = 1.0 - k, far = step(iO.z, 0.0);
  k = mix(k, k * k * (3.0 - 2.0 * k), 0.35 * far); j = 1.0 - k;
  vec3 A = vec3(iO.xy, 0.0), B = A + iV.xyz + vec3(0.35 * uTurn, 0.0, 0.0);
  vec3 C = mix(vec3(1.05 * uTurn, -0.22, 0.30), vec3(0.95 * uTurn, 0.30, 0.55), far) + iR.xyz;
  vec3 D = mix(vec3(-1.30 * uTurn, 0.72, 0.72) + iR.xyz * 1.2, vec3(-0.6 * uTurn, 1.0, -4.5) + iR.xyz * vec3(4.0, 2.0, 2.0), far);
  return A * j * j * j + 3.0 * B * j * j * k + 3.0 * C * j * k * k + D * k * k * k + vec3(0.0, 0.018 * sin(t * 6.3 + iO.w * 90.0), 0.0);
}
void main(){
  float t = uT - iV.w;
  if (t < 0.0 || t > iR.w){ gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  float fold = smoothstep(0.06, 0.36, t), ph = t * (13.0 + 5.0 * iO.w) + iO.w * 50.0;
  vec3 q = mix(vec3(aFlat.x, 0.0, aFlat.y), position, fold);
  float z = abs(q.z), in_ = min(z, 0.62), out_ = z - in_, a1 = fold * (0.30 + 0.62 * sin(ph)), a2 = a1 + fold * 0.50 * sin(ph - 1.1);
  q.y += in_ * sin(a1) + out_ * sin(a2) - fold * 0.16 * sin(ph);
  q.z = sign(q.z) * (in_ * cos(a1) + out_ * cos(a2));
  vec3 P = path(t), F = path(t + 0.02) - path(t - 0.02);
  F = normalize(F + vec3(1e-4, 0.0, 0.0));
  vec3 R = normalize(cross(F, vec3(0.0, 1.0, 0.25))), U = cross(R, F);
  float roll = (1.0 - fold) * (6.0 + 9.0 * iO.w) * (0.36 - t) - uTurn * 0.55 * smoothstep(0.3, 0.7, t) + 0.25 * sin(t * 4.0 + iO.w * 20.0);   // 摺好之前在空中翻滾，之後往轉彎的內側傾
  vec3 R2 = R * cos(roll) + U * sin(roll), U2 = U * cos(roll) - R * sin(roll);
  vec3 W = P + (F * q.x + U2 * q.y + R2 * q.z) * abs(iO.z);
  vP = iO.xy + aFlat * abs(iO.z); vW = W; vS = vec3(iO.w, t / iR.w, fold); vB = aBary;
  gl_Position = project(W);
}`;
  const BIRD_FS = `
varying vec2 vP; varying vec3 vW, vS, vB;
${COMMON}${PAPER}
void main(){
  float eat = nz(vP * 14.0 + vS.x).r - smoothstep(0.86, 1.0, vS.y) * 0.9 - 0.05;                     // 飛遠之後化成火星
  if (eat < 0.0) discard;
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))), V = normalize(vec3(0.0, 0.0, EYE) - vW); float nv = dot(N, V);
  if (nv < 0.0){ N = -N; nv = -nv; }
  // 迎光的面亮、背光的面透著光；摺痕磨得發白，紙上還留著原本那一頁的筆跡
  vec2 u = vP * 1.6 + vS.x * 3.0;
  float ink = texture2D(tBack, u).r * 0.75, b = min(vB.x, min(vB.y, vB.z)), crease = 1.0 - smoothstep(0.0, 1.6, b / max(fwidth(b), 1e-5));
  vec3 alb = mix(parch(vP * 2.0 + vS.x) * 0.35 + vec3(0.60, 0.545, 0.43), vec3(0.16, 0.09, 0.05), ink) + 0.16 * crease;
  float sun = 0.50 + 0.50 * dot(N, vec3(0.30, 0.78, 0.55));
  vec3 col = alb * vec3(1.06, 1.0, 0.86) * (uAmb * (0.70 + 1.75 * sun * sun) + mix(vec3(1.0), uTint, 0.4) * uGlow * 0.16 * (1.0 - nv));
  col += vec3(1.0, 0.45, 0.10) * exp(-eat * 30.0) * step(0.80, vS.y) * 0.9;
  gl_FragColor = vec4(col, 1.0);
}`;

  /* ---------- 火星與符文：沿著速度的方向拉長 ---------- */
  const SPARK_VS = `
attribute vec4 iO, iV, iR;         // 出發的位置、大小、種類（0 火星、1 符文）；初速、出發的時間；壽命、種子、第幾個字、飄動
varying vec2 vL; varying vec3 vS; varying vec2 vR;
${COMMON}
vec3 at(float t){
  vec3 P = vec3(iO.xy, 0.0) + iV.xyz * (1.0 - exp(-3.0 * t)) / 3.0;
  P.xy += iR.w * vec2(sin(t * 5.0 + iR.y * 30.0) + 0.5 * sin(t * 11.0 + iR.y * 71.0), 0.6 * sin(t * 6.0 + iR.y * 53.0) + t * (iR.y - 0.25)) * t;
  return P;
}
void main(){
  float age = uT - iV.w, k = age / iR.x;
  if (k <= 0.0 || k >= 1.0){ gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  vec3 P = at(age); float w = max(EYE - P.z, 0.08) / EYE, sz = max(iO.z / w, uPx * 1.6);
  vec2 q = P.xy / w, off;
  if (iO.w < 0.5){
    vec3 B = at(max(0.0, age - 0.022)); vec2 d = q - B.xy / (max(EYE - B.z, 0.08) / EYE); float L = length(d); d = L > 1e-5 ? d / L : vec2(1.0, 0.0);
    off = d * position.x * (sz + min(L, 0.10)) + vec2(-d.y, d.x) * position.y * sz;
  } else { float a = (iR.y - 0.5) * 1.6 + (iR.y - 0.5) * 2.2 * age; off = mat2(cos(a), sin(a), -sin(a), cos(a)) * (position.xy * sz * vec2(0.35 + 0.65 * abs(cos(age * (2.0 + 3.0 * iR.y))), 1.0)); }
  vL = position.xy; vS = vec3(iO.w, k, iR.y); vR = vec2(iR.z, age);
  gl_Position = vec4(((q + off) / vec2(uAspect, 1.0) + uC) * 2.0 - 1.0, 0.0, 1.0);
}`;
  const SPARK_FS = `
varying vec2 vL; varying vec3 vS; varying vec2 vR;
uniform sampler2D tRune;
${COMMON}
void main(){
  float fade = smoothstep(0.0, 0.08, vS.y) * (1.0 - vS.y) * (1.0 - vS.y);
  vec3 gold = mix(vec3(1.0, 0.44, 0.11), vec3(1.0, 0.74, 0.40), vS.z), col;
  if (vS.x < 0.5){
    float r = dot(vL, vL);
    if (r > 1.0) discard;
    col = mix(gold, uTint, step(0.72, vS.z) * 0.7) * (exp(-r * 5.0) - 0.0067) * 2.6 + vec3(1.0, 0.9, 0.75) * exp(-r * 22.0) * 1.6;
    col *= 0.6 + 0.6 * sin(vR.y * (20.0 + 30.0 * vS.z)) * sin(vR.y * 13.0);
  } else {
    vec2 q = vL * 0.56 + 0.5;
    if (min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y)) < 0.02) discard;
    float ink = textureLod(tRune, vec2((vR.x + q.x) / 16.0, q.y), 0.0).r, eat = nz(vL * 0.23 + vS.z).r;
    ink *= smoothstep(vS.y * 1.1 - 0.12, vS.y * 1.1 + 0.02, eat + 0.1);           // 從邊緣一點一點化掉
    col = mix(gold, uTint, 0.45) * ink * 0.62 + gold * exp(-dot(vL, vL) * 4.0) * 0.05;
    fade = smoothstep(0.0, 0.08, vS.y) * (1.0 - vS.y);
  }
  gl_FragColor = vec4(max(col, 0.0) * fade, 1.0);
}`;

  /* ---------- 光幕 ---------- */
  const MASK_FS = `
varying vec2 vUv;
uniform sampler2D tCrack;
uniform float uOld;
${COMMON}
void main(){
  vec2 p = (vUv - uC) * vec2(uAspect, 1.0);
  float w = gap(p.y), m = uOld > 0.5 ? smoothstep(w + 0.004, w - 0.002, abs(p.x - edgeX(p.y))) * step(1e-5, w) + 0.30 * textureLod(tCrack, vUv, 0.0).r : exp(-dot(p, p) * 3.0);
  gl_FragColor = vec4(m, m, m, 1.0);
}`;
  /* 從三個光源的位置各往外拖（rgb 三個通道各一個）：左右兩個讓光往兩側灑開，光源慢慢移動，光幕就會掃過去。
   * 分兩次拖，每次 7 個取樣：第二次的間隔是第一次的 7 倍，等於取了 49 個點，不會看到一格一格的重影 */
  const RAY_FS = `
varying vec2 vUv;
uniform sampler2D tMask;
uniform vec4 uSrc;                 // 左、右光源離中心多遠；高度；拖多長
uniform float uStep;
${COMMON}
void main(){
  vec2 as = vec2(uAspect, 1.0), p = (vUv - uC) * as, a = p - uSrc.xz, b = p - vec2(0.0, uSrc.z * 0.4), c = p - uSrc.yz;
  float k = pow(1.0 - uSrc.w, uStep / 49.0), s = 1.0, wt = 1.0, sum = 0.0, dim = 0.97;
  vec3 r = vec3(0.0);
  for (int i = 0; i < 7; i++){
    r += wt * vec3(textureLod(tMask, uC + (uSrc.xz + a * s) / as, 0.0).r, textureLod(tMask, uC + (vec2(0.0, uSrc.z * 0.4) + b * s) / as, 0.0).g, textureLod(tMask, uC + (uSrc.yz + c * s) / as, 0.0).b);
    sum += wt; wt *= dim; if (uStep > 1.5) wt = pow(1.0 - (float(i) + 1.0) / 7.5, 1.3); s *= k;
  }
  r /= sum;
  if (uStep > 1.5){                                                         // 最後一次才加上一道一道的明暗
    vec3 th = vec3(atan(a.y, a.x), atan(b.y, b.x), atan(c.y, c.x)) / TAU, m;
    for (int i = 0; i < 3; i++) m[i] = 0.25 + 1.5 * smoothstep(0.32, 0.72, nz(vec2(th[i] * 6.0 + float(i) * 0.31, uT * 0.07 + float(i) * 0.2)).r);
    r *= m;
  }
  gl_FragColor = vec4(r, 1.0);
}`;
  const OVER_FS = `
varying vec2 vUv;
uniform sampler2D tRays, tMask;
uniform float uRay, uFlash;
uniform vec4 uBolt;                // 杖尖的位置、光走到哪裡、強度
uniform vec4 uTips; uniform float uFlare;      // 正在往上下撕的兩個尖端
${COMMON}
float star(vec2 d){ float r = length(d); return 0.0011 / (r * r + 0.0009) * 0.10 + 0.0045 * exp(-abs(d.x) * 46.0 - abs(d.y) * 5.0) / (abs(d.x) + 0.006); }
void main(){
  vec2 p = (vUv - uC) * vec2(uAspect, 1.0);
  vec3 r = textureLod(tRays, vUv, 0.0).rgb, col = vec3(0.0);
  col += (mix(uTint, vec3(1.0, 0.62, 0.30), 0.35) * r.r + uTint * r.g + mix(uTint, vec3(0.85, 0.72, 1.0), 0.35) * r.b) * uRay * (1.0 - 0.85 * smoothstep(0.0, 0.5, textureLod(tMask, vUv, 0.0).r));
  if (uBolt.w > 0.001){                                                     // 杖尖射出的光：前端亮、後面拖著一條漸淡的尾巴
    vec2 A = uBolt.xy, d = -A; float L = length(d); d /= L;
    vec2 q = p - A; float u = dot(q, d) / L, x = dot(q, vec2(-d.y, d.x)) - 0.10 * L * 4.0 * u * (1.0 - u) - (nz(vec2(u * 0.9 - uT * 2.0, 0.27)).r - 0.5) * 0.05 * sin(3.1416 * clamp(u, 0.0, 1.0));
    float body = smoothstep(uBolt.z - 0.62, uBolt.z, u) * smoothstep(uBolt.z + 0.012, uBolt.z - 0.004, u) * smoothstep(-0.02, 0.03, u);
    vec2 hp = vec2((u - uBolt.z) * L, x);
    col += uBolt.w * (body * (vec3(1.0, 0.88, 0.70) * 0.0016 / (abs(x) + 0.0014) + uTint * 0.0030 / (abs(x) + 0.006)) + vec3(1.0, 0.92, 0.80) * 0.00040 / (dot(hp, hp) + 0.00016));
  }
  if (uFlare > 0.001) col += mix(vec3(1.0, 0.88, 0.70), uTint, 0.3) * uFlare * (star(p - uTips.xy) + star(p - uTips.zw));
  if (uFlash > 0.001){
    float rr = length(p * vec2(1.0, 0.8)), ang = atan(p.y, p.x) / TAU, ray = smoothstep(0.36, 0.74, nz(vec2(ang * 7.0, uT * 0.2)).r);
    col += uFlash * (vec3(1.0, 0.93, 0.82) * 1.1 * exp(-rr * rr * 110.0) + uTint * (0.30 * exp(-rr * 8.0) + 0.22 * ray * exp(-rr * 3.0)));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

  /* 最後一道：上面全部畫在 out 的左下角一塊（像素少、畫得快），這裡放大到整個畫面 */
  const LAST_FS = `
varying vec2 vUv;
uniform sampler2D tOut;
uniform vec4 uPart;
FINISH
void main(){ gl_FragColor = vec4(finish(textureLod(tOut, min(vUv * uPart.xy, uPart.zw), 0.0).rgb), 1.0); }`;

  /* ==================== 每次重新長一條裂縫 ==================== */
  const EDGE_N = 512, SEG_MAX = 420, BITS = 48, BIRDS = 13, SPARKS = 380, RUNES = 30;
  let U = null, M = null, stage = null, mesh = null, rts = null, baked = false, line = null, grown = -1;
  const edge = new Float32Array(EDGE_N);
  const rnd = (a, b) => a + (b - a) * Math.random(), flip = () => Math.random() < 0.5 ? -1 : 1;
  const edgeAt = y => { const k = SG.clamp((y - Y0) / (Y1 - Y0) * (EDGE_N - 1), 0, EDGE_N - 1.001), i = Math.floor(k); return SG.lerp(edge[i], edge[i + 1], k - i); };
  /* 兩點之間反覆取中點、往旁邊推一下：越分越細，推得越少 */
  function zig(a, b, amp, n, flat) {
    if (!n) return [b];
    const k = rnd(0.32, 0.68), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, o = rnd(-1, 1) * amp;
    const m = [a[0] + dx * k + (flat ? o : -dy / L * o), a[1] + dy * k + (flat ? 0 : dx / L * o)];       // flat：只往左右推，高度才會一路往同一個方向走
    return zig(a, m, amp * 0.54, n - 1, flat).concat(zig(m, b, amp * 0.54, n - 1, flat));
  }
  function fracture() {
    const seg = line.attributes.seg.array, par = line.attributes.par.array;
    let n = 0;
    const put = (a, b, wa, wb, ga, gb) => { if (n < SEG_MAX) { seg.set([a[0], a[1], b[0], b[1]], n * 4); par.set([wa, wb, ga, gb], n * 4); n++; } };
    const slant = rnd(0.10, 0.19) * flip(), c = [0, 0], up = [c].concat(zig(c, [slant * Y1, Y1], 0.070, 6, true)), dn = [c].concat(zig(c, [slant * Y0, Y0], 0.085, 6, true));
    // 主裂縫 → 高度對左右位置的表
    const all = dn.slice(1).reverse().concat(up), half = M.edge.image.data;
    for (let i = 0, j = 0; i < EDGE_N; i++) {
      const y = Y0 + (Y1 - Y0) * i / (EDGE_N - 1);
      while (j < all.length - 2 && all[j + 1][1] < y) j++;
      edge[i] = SG.lerp(all[j][0], all[j + 1][0], SG.clamp((y - all[j][1]) / (all[j + 1][1] - all[j][1] || 1), 0, 1));
      half[i] = T.DataUtils.toHalfFloat(edge[i]);
    }
    M.edge.needsUpdate = true;
    // 岔出去的細縫：順著裂開的方向往外斜，越長越細，再岔一次
    function branch(a, dir, L, w, g, deep) {
      const b = [a[0] + Math.cos(dir) * L, a[1] + Math.sin(dir) * L], P = [a].concat(zig(a, b, L * 0.17, 3, false)), k = P.length - 1;
      let gg = g;
      for (let i = 0; i < k; i++) {
        const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]), g2 = gg + l * 1.1;
        put(P[i], P[i + 1], w * (1 - i / k), w * (1 - (i + 1) / k), gg, g2);
        if (deep && i > 0 && i < k - 1 && Math.random() < 0.42) branch(P[i], dir + rnd(0.45, 1.0) * flip(), L * rnd(0.28, 0.55), w * 0.6 * (1 - i / k), gg, deep - 1);
        gg = g2;
      }
    }
    [[up, 1], [dn, -1]].forEach(function (h) {
      const P = h[0], G = y => Math.abs(y) / 0.62 * 0.95;
      let next = rnd(0.02, 0.06), sd = flip();
      for (let i = 0; i < P.length - 1; i++) {
        const y = Math.abs(P[i][1]), w = 0.0026 * rnd(0.7, 1.25);
        put(P[i], P[i + 1], w, w, G(P[i][1]), G(P[i + 1][1]));
        if (y > next && y < 0.56) {                                            // 左右輪流岔
          branch(P[i], Math.PI / 2 * h[1] - sd * h[1] * rnd(0.55, 1.15), rnd(0.13, 0.36) * (1.15 - y), rnd(0.0017, 0.0026), G(P[i][1]), 2);
          sd = -sd; next = y + rnd(0.035, 0.085);
        }
      }
    });
    line.instanceCount = n;
    line.attributes.seg.needsUpdate = line.attributes.par.needsUpdate = true;
    U.uSlant.value = slant; U.uSeed.value = Math.random();
    scatter();
    grown = -1;
  }
  /* 紙片、紙鳥、火星、符文的出發點都在裂縫上 */
  function scatter() {
    const A = mesh.bits.geometry.attributes, B = mesh.birds.geometry.attributes, K = mesh.sparks.geometry.attributes, set = (a, i, v) => a.array.set(v, i * 4), ax = new T.Vector3();
    for (let i = 0; i < BITS; i++) {
      const y = rnd(-0.55, 0.42), sd = flip(), sp = rnd(0.35, 1.6);
      ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.4, 0.4)).normalize();
      set(A.iO, i, [edgeAt(y) + sd * rnd(0.0, 0.05), y, 0.006 + 0.026 * Math.pow(Math.random(), 2.4), Math.random()]);
      set(A.iV, i, [sd * sp * rnd(0.5, 1.1), y * rnd(0.6, 2.0) + rnd(-0.25, 0.55), rnd(0.4, 2.8), RIP + 0.19 * Math.pow(Math.abs(y) / 0.55, 1.4) + rnd(0, 0.08)]);
      set(A.iR, i, [ax.x, ax.y, ax.z, rnd(4, 14) * flip()]);
    }
    for (let i = 0; i < BIRDS; i++) {
      const y = SG.lerp(-0.42, 0.34, (i + Math.random()) / BIRDS), sd = i % 2 ? 1 : -1, a = i * 2.4 + rnd(-0.4, 0.4), r = 0.30 * Math.sqrt((i + 0.5) / BIRDS);      // 鳥群：向日葵的排法，疏密平均又不像排隊
      set(B.iO, i, [edgeAt(y) + sd * rnd(0, 0.03), y, rnd(0.046, 0.064) * (i % 3 ? 1 : -1), Math.random()]);
      set(B.iV, i, [sd * rnd(0.10, 0.55), rnd(-0.20, 0.20) + y * 0.6, rnd(0.20, 0.55), RIP + 0.16 * Math.abs(y) / 0.5 + rnd(0, 0.07)]);
      set(B.iR, i, [Math.cos(a) * r, Math.sin(a) * r * 0.75, rnd(-0.12, 0.12), rnd(1.45, 1.75)]);
    }
    U.uTurn.value = flip();
    for (let i = 0; i < SPARKS; i++) {
      const rune = i < RUNES, r = Math.random(), sd = flip();
      // 三下裂開各噴一把，撕開時噴最多，之後從燒著的邊緣一路掉
      const w = rune ? (r < 0.4 ? 2 : 3) : r < 0.10 ? 0 : r < 0.20 ? 1 : r < 0.36 ? 2 : r < 0.80 ? 3 : 4;
      const t0 = (w < 3 ? HITS[w] : RIP) + (w === 4 ? rnd(0.10, 0.75) : rnd(0, w === 3 ? 0.18 : 0.07)), len = [0.12, 0.26, 0.42, 0.50, 0.45][w];
      const y = rnd(-1, 1) * len - 0.02, sp = (w === 3 ? rnd(0.5, 3.4) : w === 4 ? rnd(0.2, 0.9) : rnd(0.25, 1.5)) * (rune ? 0.42 : 1);
      set(K.iO, i, [edgeAt(y) + (w === 4 ? sd * rnd(0.1, 0.7) : 0), y, rune ? rnd(0.014, 0.032) : rnd(0.0012, 0.0034) * (Math.random() < 0.12 ? 2 : 1), rune ? 1 : 0]);
      set(K.iV, i, [sd * sp * rnd(0.35, 1), sp * rnd(-0.55, 0.7) + y * sp, sp * rnd(0, 0.9), t0]);
      set(K.iR, i, [rune ? rnd(0.7, 1.5) : rnd(0.35, w >= 3 ? 1.5 : 0.9), Math.random(), Math.floor(rnd(0, 16)), rnd(0.02, 0.09)]);
    }
    [A, B, K].forEach(a => { a.iO.needsUpdate = a.iV.needsUpdate = a.iR.needsUpdate = true; });
  }

  /* 紙的背面：一頁手寫的魔法筆記。一行一行的符文、一個畫得不太圓的法陣、星象、幾筆揮杖的示意 */
  function backTex() {
    const N = 1024, cv = document.createElement('canvas'), g = cv.getContext('2d'), R = SG.rng(77), rr = (a, b) => a + (b - a) * R(), RU = SG.wheel.RUNES;
    cv.width = cv.height = N;
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    g.lineCap = g.lineJoin = 'round';
    const pen = (w, a) => { g.lineWidth = w; g.strokeStyle = g.fillStyle = 'rgba(255,255,255,' + a + ')'; };
    function rune(x, y, s, w, a) {
      const L = RU[Math.floor(R() * RU.length)], t = rr(-0.08, 0.08);
      pen(w * rr(0.8, 1.25), a * rr(0.7, 1));
      g.beginPath();
      L.forEach(function (l) { l.forEach(function (p, j) { const u = (p[0] - 0.3) * s, v = (0.5 - p[1]) * s, X = x + u - v * t + rr(-0.5, 0.5), Y = y + v + u * t + rr(-0.5, 0.5); if (j) g.lineTo(X, Y); else g.moveTo(X, Y); }); });
      g.stroke();
    }
    function text(x0, x1, y0, y1, s) {
      for (let y = y0; y < y1; y += s * 1.75) {
        const end = R() < 0.2 ? SG.lerp(x0, x1, rr(0.4, 0.8)) : x1;
        for (let x = x0 + rr(0, s); x < end; x += s * 0.78) if (R() < 0.15) x += s * 0.5; else rune(x, y + rr(-1.5, 1.5), s, s * 0.13, 0.95);
      }
    }
    function ring(x, y, r, w, a) {                                             // 徒手畫的圓：半徑忽大忽小，起筆收筆沒有接準
      const ph = rr(0, 6), k = rr(0.004, 0.011);
      pen(w, a); g.beginPath();
      for (let i = 0; i <= 90; i++) { const t = ph + i / 90 * (SG.TAU + 0.09), q = r * (1 + k * Math.sin(t * 3 + ph) + k * 0.6 * Math.sin(t * 7)) + i * 0.02; g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q); }
      g.stroke();
    }
    function sigil(x, y, r, pts, step) {
      ring(x, y, r, 4.5, 1); ring(x, y, r * 0.955, 2, 0.8); ring(x, y, r * 0.76, 3, 0.95); ring(x, y, r * 0.30, 2.6, 0.9);
      const n = Math.round(r / 7.2);
      for (let i = 0; i < n; i++) { const a = i / n * SG.TAU; g.save(); g.translate(x + Math.cos(a) * r * 0.857, y + Math.sin(a) * r * 0.857); g.rotate(a + Math.PI / 2); rune(0, 0, r * 0.115, r * 0.016, 1); g.restore(); }
      pen(2.8, 0.9); g.beginPath();
      for (let i = 0; i <= pts; i++) { const a = i * step / pts * SG.TAU - Math.PI / 2; g.lineTo(x + Math.cos(a) * r * 0.755 + rr(-2, 2), y + Math.sin(a) * r * 0.755 + rr(-2, 2)); }
      g.stroke();
      for (let i = 0; i < pts; i++) { const a = i / pts * SG.TAU - Math.PI / 2; ring(x + Math.cos(a) * r * 0.53, y + Math.sin(a) * r * 0.53, r * 0.055, 2.2, 0.9); }
    }
    function stars(x, y, w, h, n) {
      let px = 0, py = 0;
      for (let i = 0; i < n; i++) {
        const X = x + rr(0, w), Y = y + rr(0, h), s = rr(5, 10);
        if (i) { pen(1.6, 0.6); g.setLineDash([5, 5]); g.beginPath(); g.moveTo(px, py); g.lineTo(X, Y); g.stroke(); g.setLineDash([]); }
        pen(2.4, 1);
        for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI + 0.2, q = k % 2 ? s * 0.6 : s; g.beginPath(); g.moveTo(X - Math.cos(a) * q, Y - Math.sin(a) * q); g.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); g.stroke(); }
        px = X; py = Y;
      }
    }
    function swirl(x, y, r) {                                                  // 揮杖的軌跡：一筆甩出去，尾端有箭頭
      g.beginPath(); pen(6, 0.95);
      for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * 8.2 + 0.6, q = r * (0.12 + t * 0.88); g.lineTo(x + Math.cos(a) * q * 1.25, y + Math.sin(a) * q); }
      g.stroke();
      const a = 8.8, ex = x + Math.cos(a) * r * 1.25, ey = y + Math.sin(a) * r;
      g.beginPath(); g.moveTo(ex - 20, ey - 12); g.lineTo(ex, ey); g.lineTo(ex + 8, ey - 24); g.stroke();
    }
    // 左半頁、右半頁各排一種版面（兩片紙翻過來時各看到一半）
    for (let i = 0; i < 9; i++) rune(96 + i * 42, 74, 42, 6.5, 1);
    text(70, 470, 134, 330, 25);
    sigil(265, 560, 196, 7, 3);
    text(60, 470, 800, 980, 24);
    for (let i = 0; i < 6; i++) rune(610 + i * 46, 96, 46, 7, 1);
    text(560, 960, 160, 400, 24);
    swirl(660, 530, 84); stars(790, 440, 180, 180, 7);
    text(560, 960, 668, 760, 24);
    sigil(735, 880, 118, 5, 2); text(872, 970, 800, 980, 20);
    for (let i = 0; i < 26; i++) { pen(1, rr(0.25, 0.9)); g.beginPath(); g.arc(rr(0, N), rr(0, N), rr(1, i < 4 ? 12 : 4), 0, SG.TAU); g.fill(); }        // 墨點
    // 只有一個顏色：存成單色貼圖，顯示記憶體只要四分之一（資料貼圖是由下往上排的，所以上下顛倒著抄）
    const px = g.getImageData(0, 0, N, N).data, one = new Uint8Array(N * N);
    for (let y = 0, i = 0; y < N; y++) for (let x = 0, j = (N - 1 - y) * N * 4; x < N; x++, i++, j += 4) one[i] = px[j];
    const t = new T.DataTexture(one, N, N, T.RedFormat);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }

  /* 紙鳥的形狀：x 往前、y 往上、z 往右。每個點 = 摺好的位置（x y z）＋ 攤平時在方紙上的位置（x z） */
  function birdGeo(inst) {
    const p = { beak: [1.34, 0.44, 0, 1.15, 0], head: [1.00, 0.62, 0, 0.95, 0], neck: [0.34, 0.10, 0, 0.55, 0], tail: [-1.25, 0.52, 0, -1.15, 0], rump: [-0.36, 0.08, 0, -0.55, 0], keel: [0.0, -0.30, 0, 0, 0],
      rf: [0.42, 0.04, 0.05, 0.70, 0.40], rb: [-0.46, 0.04, 0.05, -0.70, 0.40], wf: [0.26, 0.05, 0.62, 0.42, 0.70], wb: [-0.46, 0.04, 0.62, -0.42, 0.70], tip: [-0.40, 0.02, 1.40, 0, 1.15] };
    const tri = [], side = [['neck', 'rf', 'rump'], ['rf', 'rb', 'rump'], ['neck', 'keel', 'rf'], ['rump', 'rb', 'keel'], ['rf', 'keel', 'rb'], ['rf', 'wf', 'rb'], ['wf', 'wb', 'rb'], ['wf', 'tip', 'wb']];
    [-1, 1].forEach(s => side.forEach(t => (s > 0 ? t : [t[0], t[2], t[1]]).forEach(k => tri.push([p[k][0], p[k][1], p[k][2] * s, p[k][3], p[k][4] * s]))));
    [['neck', 'head', 'keel'], ['head', 'beak', 'neck'], ['rump', 'keel', 'tail']].forEach(t => t.forEach(k => tri.push(p[k])));
    const g = inst(BIRDS, ['iO', 'iV', 'iR']);
    g.setAttribute('position', new T.Float32BufferAttribute([].concat.apply([], tri.map(v => v.slice(0, 3))), 3));
    g.setAttribute('aFlat', new T.Float32BufferAttribute([].concat.apply([], tri.map(v => v.slice(3))), 2));
    g.setAttribute('aBary', new T.Float32BufferAttribute([].concat.apply([], tri.map((v, i) => [+(i % 3 === 0), +(i % 3 === 1), +(i % 3 === 2)])), 3));
    return g;
  }

  /* ==================== 建立 ==================== */
  function init() {
    if (U) return;
    const V2 = T.Vector2, V3 = T.Vector3, V4 = T.Vector4;
    const et = new T.DataTexture(new Uint16Array(EDGE_N), EDGE_N, 1, T.RedFormat, T.HalfFloatType);
    et.minFilter = et.magFilter = T.LinearFilter; et.wrapS = et.wrapT = T.ClampToEdgeWrapping;
    U = warp.uniforms({ tNoise: SG.assets.tex.noise, tEdge: et, tScene: null, tCrack: null, tPage: null, tBack: backTex(), tRune: warp.runes(), tMask: null, tRays: null,
      uView: new V4(1, 1, 1, 1), uPart: new V4(1, 1, 1, 1), tOut: null, tTone: null, uC: new V2(CX, CY), uTint: new V3(1, 1, 1), uSrc: new V4(), uBolt: new V4(), uTips: new V4() });
    ('uAspect uPx uT uB uGlow uAmb uGrow uOpen uLen uFront uDark uLeak uSeed uBake uZoom uBright uCore uSlant uTurn uLift uBurn uMask uRay uStep uFlash uFlare uOld').split(' ').forEach(k => { U[k] = { value: 0 }; });
    const make = (o, own) => new T.ShaderMaterial(Object.assign({ depthTest: false, depthWrite: false, uniforms: Object.assign({}, U, own) }, o));
    const over = { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide };      // 預乘透明度；不標成透明材質，正反面才會一次照順序畫完
    const add = { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, side: T.DoubleSide };
    M = { edge: et,
      line: make({ vertexShader: LINE_VS, fragmentShader: LINE_FS, blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, side: T.DoubleSide }),
      last: warp.pair({ fragmentShader: LAST_FS, uniforms: { tOut: U.tOut, uPart: U.uPart } }),
      tone: make({ vertexShader: VS, fragmentShader: TONE_FS }),
      ray: make({ vertexShader: VS, fragmentShader: RAY_FS }) };

    const inst = (n, names) => {
      const g = new T.InstancedBufferGeometry();
      names.forEach(k => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); });
      g.instanceCount = n;
      return g;
    };
    const mk = (geo, mat, order) => { const m = new T.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; return m; };
    // 裂縫的線
    line = inst(SEG_MAX, ['seg', 'par']); line.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); line.setIndex([0, 1, 2, 0, 2, 3]);
    const lines = new T.Scene(); lines.add(mk(line, M.line, 0));
    // 兩片紙：三角形從最外側往裂縫排，掀起來的部分最後畫、自然蓋在上面
    const NS = 64, NV = 30, sv = new Float32Array((NS + 1) * (NV + 1) * 2), ix = [];
    for (let i = 0; i <= NS; i++) for (let j = 0; j <= NV; j++) sv.set([1.20 - 1.34 * i / NS, -0.74 + 1.32 * j / NV], (i * (NV + 1) + j) * 2);
    for (let i = 0; i < NS; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const sheet = new T.BufferGeometry();
    sheet.setAttribute('aSV', new T.BufferAttribute(sv, 2)); sheet.setAttribute('position', new T.BufferAttribute(new Float32Array((NS + 1) * (NV + 1) * 3), 3)); sheet.setIndex(ix);
    const half = (sd, lean) => make(Object.assign({ vertexShader: SHEET_VS, fragmentShader: SHEET_FS }, over), { uSide: { value: sd }, uLean: { value: lean } });
    // 紙片：3×3 的小格子，才捲得起來
    const cell = new T.PlaneGeometry(2, 2, 3, 3), bits = inst(BITS, ['iO', 'iV', 'iR']); bits.setAttribute('position', cell.attributes.position); bits.setIndex(cell.index);
    const quad = new T.PlaneGeometry(2, 2), sparks = inst(SPARKS, ['iO', 'iV', 'iR']); sparks.setAttribute('position', quad.attributes.position); sparks.setIndex(quad.index);
    const tri = SG.gfx.quad.geometry;
    mesh = { mask: mk(tri, make({ vertexShader: VS, fragmentShader: MASK_FS }), 0), old: mk(tri, make({ vertexShader: VS, fragmentShader: OLD_FS }), 0), fresh: mk(tri, make({ vertexShader: VS, fragmentShader: NEW_FS }), 0),
      L: mk(sheet, half(-1, 0.10), 1), R: mk(sheet, half(1, -0.13), 2),
      bits: mk(bits, make(Object.assign({ vertexShader: BIT_VS, fragmentShader: BIT_FS }, over)), 3),
      birds: mk(birdGeo(inst), make(Object.assign({ vertexShader: BIRD_VS, fragmentShader: BIRD_FS }, over)), 4),
      sparks: mk(sparks, make(Object.assign({ vertexShader: SPARK_VS, fragmentShader: SPARK_FS }, add)), 5),
      over: mk(tri, make(Object.assign({ vertexShader: VS, fragmentShader: OVER_FS }, add)), 6) };
    stage = new T.Scene();
    Object.keys(mesh).forEach(k => { stage.add(mesh[k]); });
    mesh.lines = lines;
  }

  /* ==================== 時間軸 → 每個參數 ==================== */
  const cl = x => x < 0 ? 0 : x > 1 ? 1 : x, P = [0, 0, 0, 0], GOLD = new T.Vector3(1.15, 0.72, 0.38);
  const hit = (t, i, d) => 1 - Math.pow(1 - cl((t - HITS[i]) / d), 3);           // 一下子衝出去、慢慢停住
  function pose(t, to) {
    const b = Math.max(0, t - RIP), rip = t >= RIP, set = (k, v) => { U[k].value = v; };
    if (to) U.uTint.value.fromArray(warp.TINT[to]).lerp(GOLD, 0.18);
    const h0 = hit(t, 0, 0.12), h1 = hit(t, 1, 0.12), h2 = hit(t, 2, 0.20), hold = S(0.82, 0.94, t), push = 0.55 * S(0.94, 1.08, t) + 0.45 * Math.pow(cl((t - 1.06) / (RIP - 1.06)), 2), end = 1 - S(2.1, 2.9, t);
    set('uT', t); set('uB', b);
    set('uGrow', 0.26 * h0 + 0.34 * h1 + 1.0 * h2);
    set('uLen', 0.13 * h0 + 0.17 * h1 + 0.55 * h2);
    set('uOpen', (0.0050 * h0 + 0.0040 * h1 + 0.0060 * h2 + 0.007 * S(0.60, 0.84, t)) * (1 - 0.62 * hold) + 0.040 * push);
    set('uLift', push);
    set('uLeak', (0.7 * h0 + 0.15 * h1 + 0.25 * h2) * (1 - 0.45 * hold + 0.75 * push) * Math.exp(-7 * b));
    set('uCore', t < SWAP ? 1 : 1 - 0.90 * S(SWAP + 0.04, 1.12, t) - 0.10 * S(0, 0.06, b));
    set('uFront', 1.80 * Math.pow(S(0.24, 0.90, t), 1.5));
    set('uDark', S(0.05, 0.45, t));
    set('uGlow', rip ? 1.9 * Math.exp(-2.8 * b) + 0.25 : (0.75 * h0 + 0.2 * h1 + 0.35 * h2) * (1 - 0.45 * hold) + 1.2 * push);
    set('uAmb', 0.20 + 0.05 * S(0, 0.5, b));
    set('uFlash', 0.55 * h0 * Math.exp(-14 * Math.max(0, t - HITS[0])) + 0.35 * h1 * Math.exp(-15 * Math.max(0, t - HITS[1])) + 0.7 * h2 * Math.exp(-12 * Math.max(0, t - HITS[2])) + (rip ? 0.75 * Math.exp(-11 * b) * end : 0));
    set('uRay', rip ? 0.24 * Math.exp(-3.6 * b) * (1 - S(0.7, 1.1, b)) : (1.0 * h0 + 0.4 * h1 + 0.5 * h2) * (1 - 0.55 * hold) * (1 - 0.75 * push));
    const mv = S(0, 0.10, b);
    U.uSrc.value.set(SG.lerp(-0.50 + 0.22 * t, -0.16, mv), SG.lerp(0.36 + 0.24 * t, 0.16, mv), SG.lerp(0.10 - 0.10 * t, 0.02, mv), SG.lerp(0.60, 0.72, mv));
    set('uZoom', 1 + 0.12 * Math.exp(-3.1 * b) * end);
    set('uBright', (0.45 + 0.55 * S(0, 0.05, b)) * Math.exp(-3.6 * b) * end);
    set('uBurn', rip ? 0.010 + 0.075 * S(0.0, 0.9, b) : 0);
    // 正在往上下撕的兩個尖端：跟紙掀開的進度一致（SHEET_VS 的延遲）
    const y = 0.55 * Math.pow(cl(b / 0.19), 1 / 1.4);
    U.uTips.value.set(edgeAt(y), y, edgeAt(-y), -y);
    set('uFlare', 1.2 * S(0, 0.03, b) * (1 - S(0.16, 0.24, b)));
    // 杖尖射出來的光
    const W0 = SG.wizard;
    if (t < 0.42 && W0 && W0.ready && W0.group.visible) {
      SG.cam.project2(W0.tip.x, W0.tip.y, W0.tip.z, P);
      U.uBolt.value.set((P[0] / SG.W - CX) * SG.W / SG.H, 1 - P[1] / SG.H - CY, Math.pow(cl(t / HITS[0]), 0.8) + 0.9 * Math.max(0, t - HITS[0]) / 0.26, S(0, 0.03, t) * (1 - S(HITS[0], 0.42, t)));
    } else U.uBolt.value.w = 0;
    warp.cover = rip ? 1 - S(0.45, 0.85, b) : S(0.50, 0.85, t);
    warp.sharp = rip ? LOW + (1 - LOW) * S(0.45, 1.10, b) : 1 - (1 - LOW) * S(0.12, 0.45, t);      // 畫面被光、插畫、紙蓋住的那一段，解析度降低一點看不出來

    const W = warp.wiz, tn = U.uTint.value;
    W.uC.value.set(CX, CY);
    W.uK.value = rip ? 1 - S(2.3, 2.95, t) : S(0, 0.12, t);
    W.uLit.value = (rip ? 0.40 + 0.60 * S(0.05, 0.8, b) : 1 - 0.60 * S(0.10, 0.8, t)) * (t < SWAP ? 1 : 1 - 0.55 * (1 - S(SWAP, RIP + 0.2, t)));      // 新場景可能亮很多：從剪影慢慢亮起來，換過去的那一刻才不會跳
    W.uRim.value = rip ? 2.8 * Math.exp(-2.4 * b) * end : 2.0 * U.uLeak.value + 0.6 * push;
    W.uRimC.value.set(SG.lerp(1.0, tn.x, 0.6), SG.lerp(0.72, tn.y, 0.6), SG.lerp(0.46, tn.z, 0.6));
  }

  /* ==================== 畫面 ==================== */
  function buffers() {
    const G = SG.gfx;
    if (rts && rts.w === G.w && rts.h === G.h) return;
    grown = -1;
    const page = rts && rts.page;                                              // 演到一半改變畫質：舊畫面那一張要留著
    if (rts) Object.keys(rts).forEach(k => { if (rts[k].dispose && k !== 'page') rts[k].dispose(); });
    const rt = (k, o) => new T.WebGLRenderTarget(Math.max(2, Math.round(G.w * k)), Math.max(2, Math.round(G.h * k)), Object.assign({ type: T.HalfFloatType, depthBuffer: false }, o));
    rts = { w: G.w, h: G.h, out: rt(1), tone: rt(1, { format: T.RedFormat }), page: page || rt(LOW), crack: rt(LOW, { type: T.UnsignedByteType, format: T.RGFormat }), mask: rt(0.25, { type: T.UnsignedByteType }), ray0: rt(0.25), ray1: rt(0.25) };
  }
  function draw(names, target) {
    const G = SG.gfx, R = G.renderer;
    stage.children.forEach(m => { m.visible = false; });
    names.forEach(k => { mesh[k].visible = true; });
    R.setRenderTarget(target); R.render(stage, G.quadCam);
  }
  function render(camera, screen) {
    const G = SG.gfx, R = G.renderer, t = warp.T, pre = t < SWAP, k = warp.view;
    buffers();
    U.tScene.value = G.hdr.texture; U.uAspect.value = G.w / G.h; U.uPx.value = 1 / k.y;
    warp.part(U.uView.value, k.x, k.y, G.w, G.h); warp.part(U.uPart.value, k.x, k.y, G.w, G.h);
    rts.out.viewport.set(0, 0, k.x, k.y);
    U.tCrack.value = rts.crack.texture; U.tPage.value = rts.page.texture;
    if (t < SNAP) baked = false;
    if ((pre || !baked) && U.uFront.value > 0) { rts.tone.viewport.set(0, 0, k.x, k.y); G.pass(M.tone, rts.tone); U.tTone.value = rts.tone.texture; }
    if ((pre || !baked) && grown !== U.uGrow.value) { grown = U.uGrow.value; R.setRenderTarget(rts.crack); R.render(mesh.lines, G.quadCam); }      // 裂完了就不用再重畫
    // 換場前最後一幀：把舊場景存成插畫。（一次推進好幾步、沒畫到那一幀的話，就拿現在的畫面代替）
    if (t >= SNAP && !baked) { U.uBake.value = 1; draw(['old'], rts.page); U.uBake.value = 0; baked = true; }
    const paper = U.uB.value < 1.0 ? ['L', 'R'] : [];                          // 紙還在畫面裡
    if (U.uRay.value > 0.004) {
      U.uOld.value = pre ? 1 : 0; U.uMask.value = 1;
      draw(pre ? ['mask'] : ['mask'].concat(paper), rts.mask);
      U.uMask.value = 0;
      U.tMask.value = rts.mask.texture; U.uStep.value = 1; G.pass(M.ray, rts.ray0);
      U.tMask.value = rts.ray0.texture; U.uStep.value = 7; G.pass(M.ray, rts.ray1);
    }
    U.tRays.value = rts.ray1.texture; U.tMask.value = rts.mask.texture;
    const over = Math.max(U.uRay.value - 0.004, U.uBolt.value.w - 0.001, U.uFlare.value - 0.001, U.uFlash.value - 0.001) > 0 ? ['over'] : [];      // 光都散了就不用畫
    draw((pre ? ['old', 'sparks'] : ['fresh'].concat(paper, ['bits', 'birds', 'sparks'])).concat(over), rts.out);
    if (!screen && !rts.full) rts.full = new T.WebGLRenderTarget(G.w, G.h, { type: T.HalfFloatType, depthBuffer: false });
    U.tOut.value = rts.out.texture;
    G.pass(M.last[screen ? 1 : 0], screen ? null : rts.full);
    return screen ? null : rts.full;
  }

  /* 裂縫的光也真的照在 3D 場景上：畫這一幀時借用魔杖那盞點光源，畫完就還（表演正在用的話不借） */
  let lamp = null;
  const dir = new T.Vector3();
  function before(t) {
    const L = SG.env && SG.env.spellLight, k = t < RIP ? U.uLeak.value : 1.2 * Math.exp(-4.5 * (t - RIP));
    if (!L || SG.env.spellHold || k < 0.01) return;
    lamp = { p: L.position.clone(), c: L.color.clone(), i: L.intensity, d: L.distance };
    SG.cam.ray(CX * SG.W, (1 - CY) * SG.H, dir);
    L.position.copy(SG.cam.position).addScaledVector(dir, 19);
    L.color.setRGB(U.uTint.value.x, U.uTint.value.y, U.uTint.value.z); L.intensity = 130 * k; L.distance = 34;
  }
  function after() {
    if (!lamp) return;
    const L = SG.env.spellLight;
    L.position.copy(lamp.p); L.color.copy(lamp.c); L.intensity = lamp.i; L.distance = lamp.d;
    lamp = null;
  }

  /* 墊在底下的聲音（風、筆聲、屏息）跟時間軸等長，撕開那一刻斷掉；倒著收回去時要能提早停，所以用持續音的把手來播（從 t 秒的地方接著播） */
  let snd = null;
  function hush(f) { if (snd) { snd.stop(f); snd = null; } }
  function cross(t0, t) {
    if (t < RIP && !snd) { snd = SG.sfx.loop('rift.open', { offset: t0, fade: 0.02, life: DUR }); SG.sfx.duck(-7, RIP + 0.6 - t0, ['fx', 'voice']); }
    const at = x => t0 < x && t >= x, W = SG.wizard, cast = again => { if (W && W.ready) W.cast(3, again); };
    if (t0 <= 0) cast(true);                                                   // 重重一劈
    HITS.forEach(function (h, i) { if (at(h)) { warp.shake([0.22, 0.26, 0.42][i]); SG.sfx.play('rift.crack', { pitch: [1.12, 1.0, 0.86][i], gain: [0.75, 0.85, 1][i] }); } });
    if (at(RIP)) { hush(0.03); warp.shake(0.85); cast(false); SG.sfx.play('rift.tear'); }
  }

  warp.add('rift', { SWAP: SWAP, DUR: DUR, stops: [SNAP, SWAP, RIP], warm: [0.8, RIP + 0.25], init: init, begin: fracture, pose: pose, cross: cross,
    needScene: function () { return true; }, before: before, after: after, render: render, hush: hush,
    end: function () { after(); baked = false; if (rts) { Object.keys(rts).forEach(k => { if (rts[k].dispose) rts[k].dispose(); }); rts = null; } } });
})();
