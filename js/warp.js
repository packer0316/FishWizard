/* 換場演出。有兩種，開發面板可以選（SG.warp.use('hole' / 'rift')；預設看 config.js 的 CFG.warp，網址 ?warp=rift 可以蓋過）：
 *   hole  黑洞「虛空之門」   就在這個檔案裡
 *   rift  裂縫「撕開的書頁」  js/rift.js
 * 這個檔案前半是兩種共用的：時間軸怎麼走、選哪一種、把巫師單獨畫一張疊回去；後半是黑洞。
 *
 * ---- 加一種新的轉場 ----
 * warp.add(名稱, 物件)，物件要有：
 *   SWAP、DUR       第幾秒真正換場景、全長幾秒
 *   stops           時間一定要各停一幀的點，由小到大（掉幀時也不會整段跳過）
 *   init()          第一次用到時建立材質（載入時會先呼叫一次，把著色器編譯好）
 *   begin()         每次開始播（可省略）
 *   pose(t, to)     時間 → 所有參數。倒著收回去也是呼叫它，所以只能看 t，不能累積；to = 要去的場景，換過去之後就不再給
 *   cross(t0, t)    往前播的時候：時間從 t0 走到 t，該出的聲音與震動
 *   needScene(t)    這一幀要不要畫 3D 場景
 *   before(t)、after()  這一幀開始畫 3D 場景之前、巫師也疊完之後（可省略）
 *   render(camera, screen)  場景在 SG.gfx.hdr 裡（只畫了左下角 warp.view 那一塊，用 warp.part 換算取樣座標）。
 *                   screen = true：順便調好色、直接畫到螢幕，回傳 null（預設都走這條）；false：回傳加工好的 HDR 緩衝，接著做泛光等後製。
 *                   最後一道的材質用 warp.pair 做，兩種各一份
 *   hush(秒)        把還在響的聲音停掉（可省略）
 *   end()           播完或收完：釋放緩衝
 *   warm            載入時停在哪幾秒各畫一次
 * pose 裡可以設 warp.sharp（0～1）：3D 場景用多少解析度畫。被特效蓋住、拉糊的時候降下來，省最多；開頭與結尾一定要回到 1。
 *
 * ---- 效能 ----
 * 轉場會掉幀，是因為全螢幕特效加在原本的一幀上面。改動時守住三件事，用滿場怪物量，不要只量空場景：
 *   1. 複雜的計算用低解析度畫，全解析度那一道只查圖
 *   2. 每個像素要走很多步、查很多次的，先算成表
 *   3. 最後一道直接畫到螢幕，不要多存一張全螢幕的圖
 *
 * 誰在用：worlds.js 推進時間軸（advance / rewind），gfx.js 在 on 的時候呼叫 render，perf.js 載入時呼叫 warm 先編譯好著色器。
 * 平常 SG.warp.on = false，全部都不跑，暫存的緩衝也會釋放，沒有額外負擔。
 *
 * ==== 黑洞「虛空之門」 ====
 * 黑洞把整個場景螺旋吸進去，再從同一個點炸開、吐出新場景。巫師不受影響，站在前景看著世界被換掉。
 *
 * 時間軸（秒，SG.warp.T）：
 *   0    ～ 0.95  蓄力  城門前裂開一個黑洞，光線繞著它彎曲，吸積盤（夾著符文的電漿）捲起來，畫面被往裡拉
 *   0.95 ～ 2.0   吞噬  空間撐不住了：畫面從邊緣撕開、燒著金紫色的邊，沿著螺旋被拉長、吸進去，露出後面的虛空
 *   2.0  ～ 2.52  虛空  舊場景一點都不剩，只有黑洞、虛空和巫師的剪影。SWAP 在這一段裡，真正換場景看不到任何痕跡
 *   2.52 ～ 2.7   內爆  黑洞和吸積盤往中心塌成一點
 *   2.7  ～ 4.1   爆發  新場景從那一點噴出來，反方向解開螺旋；光的顏色是新場景的色調。最後的扭曲收斂到 0，和平常的畫面一模一樣
 *
 * 做法：場景先照常畫進 HDR 緩衝，換場時分兩道把它扭曲：光效與「怎麼扭曲」用一半的解析度算（FX_FS），再用全解析度照著去拿場景的顏色（FS）。
 * 都在色調映射之前，所以黑洞的光是真的 HDR 光。
 *   黑洞    光線照史瓦西黑洞的公式彎曲，載入時先算成一張表（rays）；穿過吸積盤的平面就取一次盤面 —— 盤子後半圈被折到黑洞上方是算出來的，不是畫的
 *   吸入    把畫面當成往中心流的流體：現在在半徑 r 的東西，原本在 √(r² + A)；A 越大吸進去越多。角度差 = W × ln(原本的半徑 / 現在的半徑)，就是對數螺旋
 *   動態模糊與色散  沿著流線取幾個不同的 A，紅綠藍的權重錯開
 *   巫師    另外畫一張去背的，疊在扭曲後的畫面上；被黑洞照著所以壓成剪影，朝著光的那一側有輪廓光 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE;
  const BURST = 2.7, SWAP = 2.14, DUR = 4.1;
  const COVER0 = 2.0;                                // 從這裡到爆發，畫面上沒有任何場景
  const LAYER = 2;                                   // 只畫巫師的那一道用的圖層
  const CX = 0.5, CY = 0.625;                        // 黑洞在畫面上的位置（左下角是原點）
  // 古堡月光藍紫、廣場日光金、祭壇霧藍暮光、宴廳琥珀燭光、墓園銀紫、圖書館香檳金、街道翡翠綠
  const TINT = {
    castle: [0.42, 0.56, 1.25], square: [1.32, 0.68, 0.22], shrine: [0.32, 0.77, 1.19],
    hall: [1.26, 0.52, 0.16], veilmoor: [0.85, 0.39, 1.28], library: [1.29, 0.89, 0.47],
    street: [0.24, 1.13, 0.83]
  };

  /* on = 正在播；T = 播到第幾秒；SWAP、DUR = 目前這一種的；cover = 場景被遮住多少（overlay.js 的準星跟著淡掉）；
   * sharp = 3D 場景用多少解析度畫（寬高的比例，view = 實際的寬高），pose 裡可以改；
   * style = 選了哪一種（播到一半換的話，下一次才生效）；wiz = 疊回巫師用的參數 */
  const warp = SG.warp = { on: false, T: 0, SWAP: 0, DUR: 0, cover: 0, style: '', styles: {}, wiz: null, TINT: TINT, sharp: 1, view: new T.Vector2() };

  const VS = 'varying vec2 vUv;\nvoid main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  /* 畫面分兩道畫，光效那一道用一半的解析度（像素剩四分之一；不用畫場景的虛空那段有餘裕，用三分之二）：
   *   FX_FS  光效。黑洞、星雲、碎光、燒著的邊，全是柔的光，放大看不出來。oFx：rgb = 加上去的光，a = 場景還看得到多少；
   *          順便算好場景怎麼扭曲。oFlow：xy = 這個像素要去場景的哪裡拿顏色（差多少），zw = 拖影的方向與長度
   *   FS     照著 oFlow 去拿場景的顏色，全解析度，只查圖不用再算。平常的後製只剩調色時順便調好色、直接畫到螢幕，不必多存一張全螢幕的圖再抄一次 */
  const FX = 0.5, FX_MAX = 0.66;
  const HEAD = `
varying vec2 vUv;
uniform vec2 uC;
uniform float uAspect, uPx;        // uPx：這一道的一個像素多高（畫面高 = 1）
uniform float uScene;              // 場景的亮度；0 = 這一幀完全沒有場景
uniform float uR, uDisc;           // 黑洞的半徑（畫面高 = 1）、盤面亮度
`;
  const FX_FS = HEAD + `
layout(location = 0) out vec4 oFx;
layout(location = 1) out vec4 oFlow;
uniform float uA, uW, uE, uTear, uSmear, uZoom;
uniform sampler2D tNoise, tRune, tRay;
uniform float uOuter, uSpin, uFall;      // 盤面的外徑（史瓦西半徑的倍數）、轉動、往內流
uniform vec3 uN, uU, uV;           // 吸積盤的法線與盤面上的兩個軸
uniform float uTw, uFlow, uDust, uFlash, uBurn;
uniform vec3 uTint, uTip;       // uTip：魔杖尖端所在的流線（角度、半徑）、能量的強度
const float TAU = 6.2831853;
vec3 nz(vec2 p){ return textureLod(tNoise, p, 0.0).rgb; }
/* 一格一個固定的亂數（三個 0..1）：座標換成整數，乘上 √2、√3 的小數部分混在一起，再用黃金比例打散兩次，切成三段 */
vec3 h3(vec2 p){
  uvec2 q = uvec2(ivec2(floor(p * 8.0 + 0.5))) * uvec2(0x6A09E667u, 0xBB67AE85u);
  uint n = q.x ^ (q.y + (q.x >> 11));
  n = (n ^ (n >> 15)) * 0x9E3779B9u; n = (n ^ (n >> 13)) * 0x9E3779B9u; n ^= n >> 16;
  return vec3(uvec3(n, n >> 10, n >> 20) & 1023u) / 1024.0;
}

/* 吸積盤上的一點：rgb = 發光，a = 擋住後面的程度 */
vec4 disc(vec3 hit, float rho, vec3 dir){
  float ph = atan(dot(hit, uV), dot(hit, uU)) / TAU, lr = log(rho);
  // 電漿：沿著對數螺旋拉長的亂流，兩層以不同的速度轉
  float a = nz(vec2(ph * 2.0 + lr * 0.55 - uSpin, lr * 0.62 + uFall * 0.5)).r;
  float b = nz(vec2(ph * 5.0 + lr * 1.7 - uSpin * 2.0 + a * 0.35, lr * 2.4 + uFall * 1.3)).g;
  float c = nz(vec2(ph * 9.0 + lr * 2.6 - uSpin * 3.0, lr * 7.0 + uFall * 2.0 + b * 0.4)).r;
  float body = smoothstep(2.35, 3.3, rho) * (1.0 - smoothstep(uOuter * 0.50, uOuter, rho + (a - 0.5) * uOuter * 0.8 + (c - 0.5) * 1.6));
  float fil = smoothstep(0.30, 0.86, a * 0.42 + b * 0.40 + c * 0.24);
  float heat = body * (0.12 + 1.75 * fil * fil) * pow(3.6 / rho, 1.05);
  // 轉向鏡頭的那一側比較亮（都卜勒增亮）
  float beam = 1.0 / (1.0 + 0.27 * dot(normalize(cross(uN, hit)), normalize(dir)));
  heat *= beam * beam * beam;
  vec3 cool = vec3(0.34, 0.10, 0.95), warm = vec3(1.0, 0.43, 0.12), hot = vec3(1.0, 0.86, 0.66);
  vec3 col = mix(cool, warm, smoothstep(0.72, 0.26, rho / uOuter + (b - 0.5) * 0.45)) * heat * 0.60;
  col += hot * heat * heat * 0.10;
  // 符文：跟著盤面轉、一圈一圈往洞裡掉，斷斷續續、磨損過
  float RN = 22.0;
  vec2 g = vec2(ph * RN - uSpin * 9.0, lr * RN / TAU + uFall * 1.6), cell = floor(g), f = fract(g);
  vec3 h = h3(vec2(mod(cell.x, RN), cell.y) + 3.7);
  float on = step(0.42, h.x) * smoothstep(3.6, 4.6, rho) * (1.0 - smoothstep(uOuter * 0.62, uOuter * 0.95, rho));
  if (on > 0.0){
    vec2 q = (f - 0.5) * 1.12 + 0.5;
    float ink = textureLod(tRune, vec2((floor(h.y * 16.0) + clamp(q.x, 0.02, 0.98)) / 16.0, clamp(q.y, 0.02, 0.98)), 0.0).r;
    float worn = smoothstep(0.30, 0.62, b * 0.6 + c * 0.5);
    col += mix(vec3(0.62, 0.34, 1.3), vec3(1.25, 0.82, 0.36), h.z) * ink * on * worn * (0.5 + 1.1 * h.z) * beam * 0.62;
  }
  return vec4(col * uDisc, clamp(body * (0.30 + 0.75 * fil), 0.0, 0.93) * min(uDisc, 1.0));
}

/* 黑洞：回傳 rgb = 盤面的光、a = 後面還看得到多少。
 * 光線怎麼彎只跟它離中心多遠（b）有關，所以載入時先算好一張表 tRay（下面的 rays）：每一條光線繞到某個角度時離中心多遠、朝哪個方向。
 * 光線走在「視線與中心」的平面上，這個平面跟盤面只交在一條線上，所以查那條線的角度就知道打在盤面的哪裡，不必一步一步走 */
vec4 hole(vec2 p){
  vec2 q = p / uR * 2.598;                                  // 換成以史瓦西半徑為 1 的單位；2.598 = 暗影的半徑
  float b = length(q), left = 1.0;
  vec3 col = vec3(0.0);
  if (b > uOuter * 1.35) return vec4(0.0, 0.0, 0.0, 1.0);
  vec2 e = q / max(b, 1e-4);
  float soft = smoothstep(2.65, 3.0, b), again = 1.0;      // 貼著暗影邊緣、繞了好幾圈的光線太細會閃，淡掉
  float f = atan(uN.z, dot(e, uN.xy)); if (f < 0.0) f += TAU * 0.5;
  for (int i = 0; i < 3; i++){                              // 依序是第一次、第二次、第三次穿過盤面
    vec4 k = textureLod(tRay, vec2(sqrt(b / RAY0), f / (TAU * 1.5)), 0.0);
    float rho = 1.0 / max(k.x, 1e-3);
    if (rho > 2.3 && rho < uOuter * 1.35){
      vec3 hit = vec3(e * sin(f), -cos(f)) * rho;
      vec4 c = disc(hit, rho, vec3(e * k.y, k.z)) * (hit.z > 0.0 ? min(again, soft) : again);
      col += c.rgb * left; left *= 1.0 - c.a;
    }
    again = soft; if (soft <= 0.0) break;
    f += TAU * 0.5;
  }
  // 事件視界：裡面全黑，邊緣一點點柔化；外側貼著一圈很細、斷斷續續的光子
  float shade = smoothstep(2.42, 2.72, b);
  float wob = nz(vec2(atan(q.y, q.x) / TAU * 3.0 + uSpin * 0.6, uSpin * 0.35)).r;
  col += vec3(1.0, 0.60, 0.30) * exp(-abs(b - 2.74) * 13.0) * smoothstep(0.36, 0.72, wob) * 0.50 * uDisc * left;
  return vec4(col, left * shade);
}

/* 沿著流線飛的碎光。每一道的起點都錯開，不會排成一圈一圈 */
float motes(float tw, float L, float r, float N, float M, float sp, float seed){
  float gx = tw * N, col = mod(floor(gx), N);
  float gy = L * M + uFlow * sp + h3(vec2(col, seed)).x * 9.0;
  vec3 h = h3(vec2(col, floor(gy)) + seed * 1.7);
  if (h.x < 0.66) return 0.0;                                // 三分之二的格子是空的
  float x = fract(gx) - 0.25 - 0.5 * h.y, y = fract(gy);
  float one = uPx * N / (TAU * r), w = max(0.055, one);       // 至少一個像素寬，靠近中心時不會閃；因此變寬的份從亮度扣掉
  float len = 0.25 + 0.6 * h.z;
  float along = smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.06, len, y));
  return exp(-x * x / (w * w)) * along * (0.12 + 1.3 * h.y * h.y * h.y) * max(0.055, one * 0.65) / w;
}

void main(){
  vec2 as = vec2(uAspect, 1.0), p = (vUv - uC) * as;
  float r = max(length(p), 1e-4), L = log(r), th = atan(p.y, p.x) / TAU;
  float tw = th - uTw * L / TAU;                             // 沿著螺旋流線不變的角度
  vec2 d = p / r;
  vec3 col = vec3(0.0);
  float fab = 0.0, burn = 0.0, heat = 0.0;                   // fab = 場景這塊布還在不在

  oFlow = vec4(0.0);

  /* ---- 場景這塊布 ---- */
  if (uScene > 0.0){
    float rr = r / uZoom;
    float lens = rr - uE / rr;                               // 重力透鏡：愛因斯坦環以內看到的是反過來的背面
    float win = mix(1.0 - smoothstep(0.34, 0.92, r), 1.0, uTear);   // 還沒撕開之前，畫面的邊緣是釘住的
    float base = uA * win + uE * 0.15;
    float s0 = sqrt(lens * lens + base), a0 = uW * max(0.0, log(s0 / rr)), c0 = cos(a0), n0 = sin(a0);
    vec2 q0 = vec2(d.x * c0 - d.y * n0, d.x * n0 + d.y * c0) * s0;
    // 沿著流線再往前一點的位置，兩個相減就是拖影的方向
    float s1 = sqrt(lens * lens + base * (1.0 + uSmear)), a1 = uW * max(0.0, log(s1 / rr)) * (1.0 + 0.35 * uSmear), c1 = cos(a1), n1_ = sin(a1);
    oFlow = vec4((q0 - p) / as, (vec2(d.x * c1 - d.y * n1_, d.x * n1_ + d.y * c1) * s1 - q0) / as);
    fab = 1.0;
    if (uTear > 0.0){
    // 離原本畫面邊緣多遠（正 = 已經在畫面外）；雜訊把邊緣啃成一條一條的
    vec2 e = abs(q0 + (uC - 0.5) * as) - as * 0.5;
    float sd = max(e.x, e.y);
    float n1 = nz(q0 * 0.62 + 0.21).r, n2 = nz(q0 * 2.3 + 0.4).g;
    float edge = sd + smoothstep(0.25, 0.85, n1 * 0.72 + n2 * 0.34) * 0.46 * uTear;
    fab = mix(1.0, smoothstep(0.0, -0.022, edge), uTear);
    float k = clamp(s0 / rr, 1.0, 5.0);                      // 越靠近中心邊緣被拉得越寬，換算回畫面上的寬度
    burn = uTear * (exp(-abs(edge) * 62.0 / k) + 0.30 * exp(-abs(edge) * 13.0 / k) * step(0.0, edge));
    heat = n2;
    }
  }

  /* ---- 後面的虛空：螺旋的星雲，很暗 ---- */
  if (fab < 0.998){
    float a = nz(vec2(tw * 2.0, L * 0.34 + uFlow * 0.10)).r;
    float b = nz(vec2(tw * 5.0 + a * 0.5, L * 0.95 + uFlow * 0.22)).g;
    float c = nz(vec2(tw * 11.0 + b * 0.4, L * 1.9 + uFlow * 0.45)).r;
    float neb = smoothstep(0.38, 0.86, a * 0.55 + b * 0.38 + c * 0.16);
    vec3 v = vec3(0.0035, 0.0024, 0.0085) + mix(vec3(0.014, 0.030, 0.105), vec3(0.074, 0.020, 0.098), smoothstep(0.35, 0.65, a)) * neb * neb + vec3(0.16, 0.062, 0.030) * neb * neb * neb * smoothstep(0.42, 0.80, c);
    v *= 1.0 - 0.55 * smoothstep(0.45, 1.05, r);
    col = v * (1.0 - fab);
  }
  // 收尾：中心還沒解開的那個結，包在一團越縮越小的光裡
  if (uBurn > 0.5 && uR < 0.0006) col += uTint * 0.75 * exp(-r * r / (min(uA, 0.11) * 0.55 + 1e-5)) * smoothstep(0.0, 0.006, uA);
  // 撕開的邊：裡面白熱、往外轉成金、再轉成紫
  if (burn > 0.001) col += (vec3(1.0, 0.50, 0.17) * burn * burn * 1.05 + mix(vec3(0.30, 0.10, 0.85), uTint * 0.7, uBurn) * burn * 0.34) * (0.35 + 1.1 * heat);

  /* ---- 黑洞 ---- */
  if (uR > 0.0006){
    vec4 bh = hole(p);
    col = col * bh.a + bh.rgb; fab *= bh.a;
    // 盤面照亮周圍的塵埃：由中心往外很快變淡
    float g = uR / (r + uR * 0.4);
    col += vec3(0.20, 0.075, 0.22) * g * g * g * 0.55 * uDisc * smoothstep(0.8, 1.7, r / uR);
  }

  /* ---- 魔杖尖端牽到黑洞的能量：沿著同一條螺旋流線 ---- */
  if (uTip.z > 0.002){
    float t = r / uTip.y;
    float w1 = nz(vec2(L * 0.55 + uFlow * 0.5, 0.31)).r - 0.5, w2 = nz(vec2(L * 1.7 + uFlow * 1.1, 0.73)).g - 0.5;
    float env = smoothstep(1.02, 0.92, t) * smoothstep(0.9, 1.5, r / max(uR, 0.01));
    float off = (fract(tw - uTip.x + 0.5) - 0.5) * TAU * r;   // 離流線多遠
    float x1 = off + (w1 * 0.10 + w2 * 0.035) * (1.0 - t), x2 = off - (w1 * 0.07 - w2 * 0.06) * (1.0 - t);
    float pul = 0.45 + 0.9 * smoothstep(0.35, 0.75, nz(vec2(L * 0.9 + uFlow * 1.6, 0.11)).r);
    float w0 = max(0.0016, uPx * 0.9), w9 = max(0.0011, uPx * 0.7), core = 0.0016 / (abs(x1) + w0) + 0.6 * 0.0011 / (abs(x2) + w9);   // 光芯至少一個像素寬，不會斷斷續續
    col += (vec3(1.0, 0.80, 0.58) * core * core * 1.1 + vec3(0.42, 0.17, 0.95) * (exp(-abs(x1) * 70.0) + 0.6 * exp(-abs(x2) * 90.0)) * 0.20) * env * pul * uTip.z;
  }

  /* ---- 流進去（或噴出來）的碎光 ---- */
  if (uDust > 0.002){
    float m1 = motes(tw, L, r, 84.0, 1.7, 1.0, 1.0), m2 = motes(tw, L, r, 150.0, 2.6, 1.5, 7.0), m3 = motes(tw, L, r, 38.0, 1.1, 0.7, 13.0);
    float inn = uR > 0.0006 ? smoothstep(1.0, 1.9, r / uR) : 1.0;
    vec3 gold = mix(vec3(1.0, 0.52, 0.18), uTint, uBurn * 0.55);
    col += (gold * (m1 + m3 * 0.8) + vec3(0.55, 0.32, 1.15) * m2) * uDust * inn;
  }

  /* ---- 爆發的光：從中心往外變弱，光芒長短不一 ---- */
  if (uFlash > 0.001){
    float ta = th - 0.55 * uTw * L / TAU, ray = nz(vec2(ta * 4.0 + 0.13, uFlow * 0.05)).r * 0.62 + nz(vec2(ta * 13.0, 0.37 + uFlow * 0.05)).g * 0.38;
    ray = smoothstep(0.34, 0.80, ray);
    // 中間最強，往外一路暗下去，光芒之間看得到後面的虛空
    col += mix(vec3(0.62, 0.36, 1.2), uTint, uBurn) * uFlash * (0.55 * exp(-r * mix(15.0, 5.2, ray)) + 0.10 * ray * ray * exp(-r * 2.6));
    col += vec3(1.0, 0.94, 0.84) * uFlash * 1.5 * exp(-r * r * 420.0);
  }
  oFx = vec4(col, fab);
}`;

  const FS = HEAD + `
uniform sampler2D tScene, tFx, tFlow;
uniform vec4 uFxView;              // 光效、扭曲那兩張也只畫了一部分
uniform vec4 uView;                // 場景只畫在緩衝的左下角這麼大一塊（寬、高的比例）；取樣最多到哪裡
FINISH
void main(){
  vec2 at = min(vUv * uFxView.xy, uFxView.zw);
  vec4 fx = textureLod(tFx, at, 0.0);
  vec3 col = fx.rgb;
  if (uScene * fx.a > 0.002){
    vec4 f = textureLod(tFlow, at, 0.0);
    // 動態模糊與色散：沿著流線取幾個點，紅綠藍的權重錯開。拖得越長取得越多
    float far = dot(f.zw, f.zw), n = far > 1.0e-4 ? 7.0 : far > 4.0e-6 ? 5.0 : far > 1.0e-7 ? 3.0 : 1.0, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // 取樣點逐像素錯開，拉長的地方才不會看到一格一格的殘影
    vec3 acc = vec3(0.0), sum = vec3(0.0);
    for (float i = 0.0; i < n; i++){
      float j = n > 1.0 ? (i + jit) / n * 2.4 - 1.2 : 0.0;
      vec3 w = mix(vec3(1.0), clamp(vec3(1.0 - abs(j - 0.62) * 1.15, 1.0 - abs(j) * 1.15, 1.0 - abs(j + 0.62) * 1.15), 0.0, 1.0) + 0.12, 0.55);
      acc += textureLod(tScene, clamp((vUv + f.xy + f.zw * j) * uView.xy, vec2(0.0), uView.zw), 0.0).rgb * w; sum += w;
    }
    // 靠近洞口的光被拉走：變暗、偏紫
    float near = uR > 0.0 ? smoothstep(3.6, 0.9, length((vUv - uC) * vec2(uAspect, 1.0)) / uR) : 0.0;
    col += min(acc / sum, vec3(30.0)) * mix(vec3(1.0), vec3(0.42, 0.30, 0.66), near * min(1.0, uDisc)) * uScene * fx.a;
  }
  gl_FragColor = vec4(finish(col), 1.0);
}`;

  /* 巫師疊回去：uLit = 原本的光還剩多少（剪影），uRim = 朝黑洞那一側的輪廓光 */
  const WIZ_FS = `
varying vec2 vUv;
uniform sampler2D tWiz;
uniform vec2 uC;
uniform float uAspect, uK, uLit, uRim;
uniform vec3 uRimC;
FINISH
void main(){
  vec4 w = textureLod(tWiz, vUv, 0.0);
  if (w.a < 0.004) discard;
  vec2 as = vec2(uAspect, 1.0), d = normalize((uC - vUv) * as) / as;
  float rim = 0.0;
  for (int i = 0; i < 6; i++){ float o = float(i) + 1.0; rim += (1.0 - textureLod(tWiz, vUv + d * 0.0011 * o * (1.0 + 0.25 * o), 0.0).a) * (i == 0 ? 0.08 : 0.30 - 0.05 * o); }
  float lum = dot(w.rgb, vec3(0.3, 0.5, 0.2));
  // 只有邊緣一線是亮的，往裡很快暗下去；布料原本的明暗還看得到，不會像塗了一層漆
  vec3 c = w.rgb * uLit + uRimC * uRim * rim * rim * (0.25 + 1.5 * lum / (lum + 0.05));
  gl_FragColor = vec4(finish(c), w.a * uK);
}`;

  let fx = null, mats = null, wizMat = null, out = null, light = null, runes = null, wizMats = [], hidden = false, cur = null, crisp = FX;     // crisp = 光效用多少解析度畫
  const P = [0, 0, 0, 0], clear = new T.Color();

  /* 符文圖集：16 個如尼字母排成一列。先畫一層暈開的、再畫一層細的，筆畫有粗細 */
  warp.runes = function () {
    if (runes) return runes;
    const S = 64, cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = S * 16; cv.height = S;
    g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, S);
    g.lineCap = 'round'; g.lineJoin = 'round';
    SG.wheel.RUNES.forEach(function (lines, i) {
      [[9, 0.16], [5.5, 0.30], [3, 1]].forEach(function (pass) {
        g.lineWidth = pass[0]; g.strokeStyle = 'rgba(255,255,255,' + pass[1] + ')';
        g.beginPath();
        lines.forEach(function (line) {
          line.forEach(function (p, j) { const x = i * S + S * 0.5 + (p[0] - 0.3) * S * 0.72, y = S * 0.5 + (0.5 - p[1]) * S * 0.72; if (j) g.lineTo(x, y); else g.moveTo(x, y); });
        });
        g.stroke();
      });
    });
    runes = new T.CanvasTexture(cv);
    runes.generateMipmaps = false; runes.minFilter = T.LinearFilter;
    return runes;
  };

  warp.uniforms = o => { const r = {}; Object.keys(o).forEach(function (k) { r[k] = { value: o[k] }; }); return r; };
  /* 最後一道要兩種：[0] 輸出 HDR，後面還有泛光等後製；[1] 順便調好色、直接畫到螢幕（gfx.js 的 FILM） */
  const pair = warp.pair = function (o) {
    return [0, 1].map(d => new T.ShaderMaterial(Object.assign({ vertexShader: VS, depthTest: false, depthWrite: false }, o, {
      fragmentShader: o.fragmentShader.replace('FINISH', d ? SG.gfx.FILM : 'vec3 finish(vec3 c){ return c; }'),
      uniforms: d ? Object.assign({}, o.uniforms, SG.gfx.filmUniforms()) : o.uniforms })));
  };
  /* 黑洞怎麼彎曲光線的表：橫的是光線離中心多遠（b，靠近暗影的地方取得比較密），直的是繞到哪個角度（0 = 朝鏡頭這一側，往外轉 270×2 度）。
   * 每一格 = 1 / 離中心多遠（1 = 掉進去了、0 = 飛走了）、光線的方向。照史瓦西黑洞的公式一步步走，載入時算一次，不到 10 毫秒 */
  const RAY0 = 14.85, RAY_W = 512, RAY_H = 192;           // 從離中心多遠的地方出發（盤面最大的外徑 11 × 1.35）；表的大小
  function rays() {
    const data = new Uint16Array(RAY_W * RAY_H * 4), half = T.DataUtils.toHalfFloat, cr = (ax, ay, bx, by) => ax * by - ay * bx;
    for (let i = 0; i < RAY_W; i++) {
      const b = RAY0 * Math.pow((i + 0.5) / RAY_W, 2), seg = [];
      let x = b, z = -RAY0, vx = 0, vz = 1, a = Math.atan2(x, -z), gone = 0;
      for (let s = 0; s < 26; s++) {
        const r2 = x * x + z * z, r = Math.sqrt(r2), dt = r * 0.23, k = 1.5 * b * b / (r2 * r2 * r) * dt;
        if (r < 1.02) { gone = 1; break; }
        if (z > 0 && r > RAY0) break;
        vx -= x * k; vz -= z * k;
        const X = x + vx * dt, Z = z + vz * dt, A = a + Math.atan2(cr(-z, x, -Z, X), x * X + z * Z);
        seg.push([a, A, x, z, X, Z, vx, vz]);
        x = X; z = Z; a = A;
      }
      for (let j = 0, n = 0; j < RAY_H; j++) {
        const f = (j + 0.5) / RAY_H * Math.PI * 3, o = (j * RAY_W + i) * 4;
        while (n < seg.length && seg[n][1] < f) n++;
        const s = seg[n];
        if (!s) { data[o] = half(gone); continue; }
        if (f < s[0]) { data[o] = half(1 / RAY0); data[o + 2] = half(1); continue; }
        // 這一段直線跟「角度 f 的那條線」交在哪裡
        const dx = Math.sin(f), dz = -Math.cos(f), p = cr(s[2], s[3], dx, dz), q = cr(s[4], s[5], dx, dz), k = p / (p - q || 1e-9), v = Math.hypot(s[6], s[7]);
        data[o] = half(Math.min(1, 1 / Math.max(1e-3, Math.hypot(SG.lerp(s[2], s[4], k), SG.lerp(s[3], s[5], k)))));
        data[o + 1] = half(s[6] / v); data[o + 2] = half(s[7] / v);
      }
    }
    const t = new T.DataTexture(data, RAY_W, RAY_H, T.RGBAFormat, T.HalfFloatType);
    t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true;
    return t;
  }

  function init() {
    if (fx) return;
    const u = { tScene: null, tFx: null, tFlow: null, tNoise: SG.assets.tex.noise, tRune: warp.runes(), tRay: rays(), uView: new T.Vector4(1, 1, 1, 1), uFxView: new T.Vector4(1, 1, 1, 1), uC: new T.Vector2(CX, CY), uN: new T.Vector3(), uU: new T.Vector3(), uV: new T.Vector3(), uTint: new T.Vector3(1, 1, 1), uTip: new T.Vector3() };
    'uAspect uPx uScene uA uW uE uTear uSmear uZoom uR uDisc uOuter uSpin uFall uTw uFlow uDust uFlash uBurn'.split(' ').forEach(function (k) { u[k] = 0; });
    const U = warp.uniforms(u);
    fx = new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VS, fragmentShader: FX_FS.replace(/RAY0/g, RAY0.toFixed(2)), depthTest: false, depthWrite: false, uniforms: Object.assign({}, U, { uPx: { value: 0 } }) });
    mats = pair({ fragmentShader: FS, uniforms: U });
  }

  /* ---------- 時間軸 → 每個參數 ---------- */
  const cl = x => x < 0 ? 0 : x > 1 ? 1 : x, S = SG.smooth;
  const AX = new T.Vector3(), E = new T.Euler(), M = new T.Matrix4();
  function pose(t, to) {
    const U = fx.uniforms, set = (k, v) => { U[k].value = v; };
    if (to) U.uTint.value.fromArray(TINT[to]);
    const pre = t < BURST, eat = cl((t - 0.95) / 1.03), fall = cl((t - 2.52) / 0.18), b = t - BURST, u = cl(b / 0.92);
    const end = 1 - S(3.4, DUR - 0.04, t);                   // 收尾：最後一段全部收斂到 0
    if (pre) {
      set('uR', (0.050 * S(0.0, 0.85, t) + 0.074 * S(0.9, 2.0, t) + 0.014 * S(2.0, 2.6, t)) * (1 - fall * fall * fall));
      set('uA', 0.030 * S(0, 1.0, t) + 1.30 * Math.pow(eat, 2.5));
      set('uW', 0.55 * S(0, 1.0, t) + 1.45 * Math.pow(eat, 1.4));
      set('uE', 0.0105 * S(0.05, 0.9, t) * (1 - S(0.95, 1.5, t)));
      set('uTear', S(0.98, 1.38, t));
      set('uSmear', 0.06 * S(0, 0.8, t) + 0.20 * eat);
      set('uZoom', 1 + 0.045 * S(0, 1.0, t));
      set('uScene', t >= COVER0 ? 0 : 1 - 0.30 * S(0.2, 1.0, t) + 0.55 * S(1.0, 1.7, t));
      set('uDisc', 0.70 * S(0.02, 0.6, t) + 0.30 * S(0.95, 1.8, t) + 1.6 * fall);
      set('uOuter', 6.0 + 5.0 * S(0.1, 1.9, t));
      set('uTw', 1.15);
      set('uFlow', 0.75 * t + 2.0 * eat * eat + 0.9 * Math.max(0, t - 1.98) + 2.2 * fall * fall);
      set('uDust', 0.50 * S(0.05, 0.7, t) + 0.40 * S(0.95, 1.8, t) + 0.9 * fall);
      set('uFlash', 1.4 * S(0.80, 1.0, fall) + 0.42 * S(0, 0.09, t) * (1 - S(0.09, 0.42, t)));   // 裂開的那一下
      set('uBurn', fall);
    } else {
      const o = 1 - u;
      set('uR', 0);
      set('uA', 1.16 * Math.pow(o, 3.4));
      set('uW', -1.75 * Math.pow(o, 1.5));
      set('uE', 0);
      set('uTear', 1 - S(0.42, 0.82, u));
      set('uSmear', 0.26 * Math.pow(o, 1.4) * end);
      set('uZoom', 1 + 0.10 * Math.exp(-3.4 * b) * end);
      set('uScene', 1 + 0.55 * Math.exp(-5.5 * b) * end);
      set('uDisc', 0); set('uOuter', 9);
      set('uTw', -0.95);
      set('uFlow', 6 - 3.4 * (1 - Math.exp(-2.3 * b)));
      set('uDust', 1.7 * Math.exp(-2.1 * b) * end);
      set('uFlash', 2.3 * Math.exp(-5.2 * b) * end);
      set('uBurn', 1);
    }
    set('uSpin', 0.16 * t + 0.10 * eat + 0.5 * fall);
    set('uFall', 0.42 * t + 0.3 * eat + 1.2 * fall);
    // 吸積盤：從斜的慢慢倒成接近側面，帶一點歪，一直在輕輕進動
    E.set(0.86 - 0.61 * S(0, 1.9, t) + 0.015 * Math.sin(t * 2.1), 0, -0.42 + 0.20 * S(0, 2.4, t), 'ZXY');
    M.makeRotationFromEuler(E);
    M.extractBasis(U.uU.value, AX, U.uV.value);              // 盤面躺在 x–z 平面、法線是 y，再轉過去
    U.uN.value.copy(AX);
    // 魔杖尖端在哪一條流線上
    const W0 = SG.wizard;
    U.uTip.value.set(0, 1, 0);
    if (pre && W0 && W0.ready && W0.group.visible) {
      SG.cam.project2(W0.tip.x, W0.tip.y, W0.tip.z, P);
      const x = (P[0] / SG.W - CX) * SG.W / SG.H, y = 1 - P[1] / SG.H - CY, r = Math.max(0.02, Math.hypot(x, y));
      U.uTip.value.set((Math.atan2(y, x) - U.uTw.value * Math.log(r)) / SG.TAU, r, S(0.05, 0.45, t) * (1 - fall));
    }
    warp.cover = pre ? S(1.2, 1.7, t) : 1 - S(0.25, 0.7, b);
    // 場景用多少解析度畫：開始扭曲後慢慢降，拉扯得最糊的那一段只用一半，看不出來
    warp.sharp = pre ? 1 - 0.27 * S(0.05, 0.45, t) - 0.23 * S(0.8, 1.25, t) : 0.5 + 0.23 * S(0.30, 0.70, b) + 0.27 * S(0.80, 1.25, b);
    crisp = FX + (FX_MAX - FX) * S(1.75, COVER0, t) * (1 - S(2.5, BURST - 0.09, t));

    const W = warp.wiz;
    W.uC.value.set(CX, CY);
    W.uK.value = pre ? S(0, 0.22, t) : 1 - S(3.4, DUR - 0.1, t);
    W.uLit.value = pre ? 1 - 0.90 * S(0.5, 1.75, t) : 0.10 + 0.90 * S(0.02, 0.62, b);
    W.uRim.value = pre ? 2.2 * S(0.3, 1.5, t) + 2.4 * fall : 3.6 * Math.exp(-3.6 * b) * end;
    const k = pre ? fall : 1, tn = U.uTint.value;
    W.uRimC.value.set(SG.lerp(0.95, tn.x, k), SG.lerp(0.48, tn.y, k), SG.lerp(0.46, tn.z, k));
  }

  /* ---------- 只畫巫師 ---------- */
  function hide(on) {                                        // 主畫面裡的巫師：不畫顏色也不擋東西，但影子照樣投
    if (hidden === on) return;
    hidden = on;
    wizMats.forEach(function (m) { m.colorWrite = m.depthWrite = !on; });
  }
  function tag() {
    SG.gfx.scene.traverse(function (o) { if (o.isLight) o.layers.enable(LAYER); });
    wizMats = [];
    if (SG.wizard && SG.wizard.group) SG.wizard.group.traverse(function (o) {
      if (!o.isMesh || o.userData.shadowOnly || !o.material.colorWrite) return;   // 只投影子的網格用的是全場共用的材質，不能動
      o.layers.enable(LAYER);
      if (wizMats.indexOf(o.material) < 0) wizMats.push(o.material);
    });
  }
  /* target = 疊在哪一張上面，null = 已經調好色的螢幕 */
  function drawWizard(camera, target) {
    const W = SG.wizard, G = SG.gfx, R = G.renderer, scene = G.scene, box = G.hdr.scissor, over = wizMat[target ? 0 : 1];
    if (!W || !W.group || !W.group.visible || warp.wiz.uK.value <= 0) return;
    // 只處理巫師附近那一塊畫面
    const g = W.group.position, k = G.h / SG.H;
    camera.project2(g.x, g.y + 1.0, g.z, P);
    if (P[3] < 1) return;
    const half = 1.9 * P[2], x0 = Math.max(0, Math.floor((P[0] - half) * k)), x1 = Math.min(G.w, Math.ceil((P[0] + half) * k));
    const y0 = Math.max(0, Math.floor((SG.H - P[1] - half) * k)), y1 = Math.min(G.h, Math.ceil((SG.H - P[1] + half) * k));
    if (x1 <= x0 || y1 <= y0) return;
    const bg = scene.background, mask = camera.layers.mask, auto = R.shadowMap.autoUpdate, ca = R.getClearAlpha();
    R.getClearColor(clear);
    hide(false);
    scene.background = null; scene.matrixWorldAutoUpdate = false; R.shadowMap.autoUpdate = false;
    camera.layers.set(LAYER); R.setClearColor(0x000000, 0);
    [G.hdr, target].forEach(function (t) { if (t) { t.scissorTest = true; t.scissor.set(x0, y0, x1 - x0, y1 - y0); } });
    if (!target) { R.setScissorTest(true); R.setScissor(x0, y0, x1 - x0, y1 - y0); }
    R.setRenderTarget(G.hdr);
    R.render(scene, camera);
    camera.layers.mask = mask; R.setClearColor(clear, ca);
    scene.background = bg; scene.matrixWorldAutoUpdate = true; R.shadowMap.autoUpdate = auto;
    warp.wiz.tWiz.value = G.hdr.texture;
    R.autoClear = false;
    G.pass(over, target);
    R.autoClear = true;
    G.hdr.scissorTest = false; box.set(0, 0, G.w, G.h);
    if (target) { target.scissorTest = false; target.scissor.copy(box); } else { R.setScissorTest(false); R.setScissor(0, 0, G.w, G.h); }
  }

  /* ---------- 黑洞的畫面 ---------- */
  /* 這一幀要不要畫 3D 場景：虛空裡看不到場景，省下來。剛換過去先畫兩三幀（貼圖、陰影趁看不到的時候上傳），爆發前再開始畫 */
  function needScene(t) { return t < COVER0 || (t >= SWAP && t < SWAP + 0.05) || t > BURST - 0.09; }
  const buffer = (old, w, h, two) => {                         // two = 一次畫兩張（光效、怎麼扭曲）
    if (old && old.width === w && old.height === h) return old;
    if (old) old.dispose();
    const o = { type: T.HalfFloatType, depthBuffer: false };
    if (!two) return new T.WebGLRenderTarget(w, h, o);
    const t = new T.WebGLMultipleRenderTargets(w, h, 2, o);
    t.texture.forEach(x => { x.type = T.HalfFloatType; x.minFilter = x.magFilter = T.LinearFilter; x.generateMipmaps = false; });
    return t;
  };
  /* 扭曲後的畫面。screen = 直接調好色畫到螢幕（回傳 null），不然畫進 HDR 緩衝給後製用 */
  function render(camera, screen) {
    const G = SG.gfx, U = fx.uniforms, k = warp.view;
    light = buffer(light, Math.ceil(G.w * FX_MAX), Math.ceil(G.h * FX_MAX), true);
    const lw = Math.ceil(G.w * crisp), lh = Math.ceil(G.h * crisp);
    light.viewport.set(0, 0, lw, lh);
    if (!screen) out = buffer(out, G.w, G.h);
    U.uAspect.value = G.w / G.h;
    U.uPx.value = 1 / lh; warp.part(U.uFxView.value, lw, lh, light.width, light.height); mats[0].uniforms.uPx.value = 1 / G.h;
    G.pass(fx, light);
    U.tFx.value = light.texture[0]; U.tFlow.value = light.texture[1]; U.tScene.value = G.hdr.texture;
    warp.part(U.uView.value, k.x, k.y, G.w, G.h);
    G.pass(mats[screen ? 1 : 0], screen ? null : out);
    return screen ? null : out;
  }

  /* 吸進去的聲音跟時間軸等長，爆發那一刻斷掉；倒著收回去時要能提早停，所以用持續音的把手來播（從 t 秒的地方接著播） */
  let snd = null;
  function suck(t) {
    snd = SG.sfx.loop('warp.in', { offset: t, fade: 0.02, life: DUR });
    SG.sfx.duck(-7, BURST + 0.6 - t, ['fx', 'voice']);
  }
  function hush(f) { if (snd) { snd.stop(f); snd = null; } }

  function cross(t0, t) {
    if (t < BURST && !snd) suck(t0);
    if (t0 < BURST && t >= BURST) { hush(0.03); SG.sfx.play('warp.out'); }
    // 空間被拉扯時微微震動，爆開那一下最重
    if (t > 0.95 && t < BURST) warp.shake(0.05 + 0.13 * cl((t - 0.95) / 1.0));
    if (t0 < BURST && t >= BURST) warp.shake(0.6);
  }

  /* ==================== 兩種共用 ==================== */
  warp.shake = function (k) { const g = SG.game; if (g) g.shake = Math.max(g.shake || 0, k); };
  function pick() { cur = warp.styles[warp.style]; warp.SWAP = cur.SWAP; warp.DUR = cur.DUR; }
  const want = SG.qs.get('warp') || SG.CFG.warp;
  warp.add = function (key, style) { warp.styles[key] = style; if (!warp.style || key === want) warp.use(key); };
  /* 選哪一種。正在播的那一次照原來的播完 */
  warp.use = function (key) {
    if (!warp.styles[key]) return;
    warp.style = key;
    if (!warp.on) pick();
  };

  /* ---------- 給 gfx.js ---------- */
  warp.needScene = function () { return warp.warming ? warp.warming > 1 : cur.needScene(warp.T); };
  /* 緩衝只畫了左下角 w × h：取樣座標要乘多少（x y）、最多到哪裡（z w） */
  warp.part = (v, w, h, W, H) => v.set(w / W, h / H, (w - 0.5) / W, (h - 0.5) / H);
  /* 場景只畫在緩衝左下角 warp.view 這麼大一塊（warp.sharp = 寬高的比例），像素少、畫得快 */
  function view(k) {
    const G = SG.gfx, t = G.hdr, w = Math.ceil(G.w * k), h = Math.ceil(G.h * k);
    warp.view.set(w, h);
    t.viewport.set(0, 0, w, h); t.scissor.set(0, 0, w, h); t.scissorTest = k < 1;
  }
  warp.before = function () {                                // 畫主場景之前
    hide(warp.wiz.uK.value >= 1);
    view(warp.sharp);
    if (cur.before) cur.before(warp.T);
  };
  /* screen = 後製只剩調色，直接畫到螢幕就好。回傳 null = 已經畫到螢幕了，不然是要接著做後製的 HDR 緩衝 */
  warp.render = function (camera, screen) {
    const to = cur.render(camera, screen);
    warp.wiz.uAspect.value = SG.gfx.w / SG.gfx.h;
    hide(false);
    view(1);
    drawWizard(camera, to);
    if (cur.after) cur.after();
    return to;
  };

  /* ---------- 給 worlds.js ---------- */
  function start() {
    if (!wizMat) {
      warp.wiz = warp.uniforms({ tWiz: null, uC: new T.Vector2(CX, CY), uAspect: 1, uK: 0, uLit: 1, uRim: 0, uRimC: new T.Vector3() });
      wizMat = pair({ fragmentShader: WIZ_FS, transparent: true, uniforms: warp.wiz });
    }
    cur.init();
    warp.on = true; warp.T = 0;
    tag();
    if (cur.begin) cur.begin();
  }
  function finish() {
    if (cur.hush) cur.hush(0.1);
    cur.end();
    hide(false);
    warp.on = false; warp.T = 0; warp.cover = 0; warp.sharp = 1;
    pick();
  }
  /* 往前 dt 秒。to = 要去的場景（決定光色）；回傳 true = 這一步剛好跨過換場的時間點 */
  warp.advance = function (dt, to) {
    if (!warp.on) start();
    const t0 = warp.T, stop = cur.stops.find(s => t0 < s && t0 + dt > s), t = stop === undefined ? t0 + dt : stop;
    warp.T = t;
    if (t >= cur.DUR) { finish(); return false; }
    if (!warp.warming) cur.cross(t0, t);
    cur.pose(t, to);
    return t0 < cur.SWAP && t >= cur.SWAP;
  };
  /* 換場前被表演打斷或取消：倒著播回去，空間彈回原狀 */
  warp.rewind = function (dt) {
    if (!warp.on) return;
    warp.T -= dt * 3.5;
    if (cur.hush) cur.hush(0.3);
    if (warp.T <= 0) finish(); else cur.pose(warp.T);
  };
  /* 載入時：停在畫得到所有東西的時間點各畫一幀，把著色器編譯好。draw = 連 3D 場景一起畫（只需要一次，沒給就不畫場景）。
   * all = 其他幾種也要：只有開著開發工具（面板可以換）才需要，正式版不會白白載入用不到的那一種 */
  const dev = SG.qs.get('dev'), choosable = dev !== null ? dev !== '0' : SG.CFG.devTools;
  warp.warm = function (draw, all) {
    try {
      [warp.style].concat(all && choosable ? Object.keys(warp.styles).filter(k => k !== warp.style) : []).forEach(function (key) {
        cur = warp.styles[key];
        cur.warm.forEach(function (t) {
          start();
          warp.T = t; cur.pose(t, 'castle'); warp.warming = draw ? 2 : 1;      // 2 = 連場景一起畫
          if (draw) { SG.gfx.renderer.initTexture(warp.runes()); draw(); draw = null; } else SG.gfx.render(SG.cam, 0);
        });
        finish();                                            // 會把 cur 換回選中的那一種
      });
    } finally { if (warp.on) finish(); warp.warming = 0; }
  };

  warp.add('hole', { SWAP: SWAP, DUR: DUR, stops: [SWAP], warm: [1.4], init: init, pose: pose, cross: cross, needScene: needScene, render: render, hush: hush,
    end: function () { if (out) out.dispose(); if (light) light.dispose(); out = light = null; } });
})();
