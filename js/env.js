/* 場景：月夜下的城堡中庭
 *   地面：修道院石板（Poly Haven 掃描材質），石縫裡有積水，倒映月光與火光；中央嵌著一圈會呼吸的魔法陣
 *   四周：Blender 修整的舊石牆與圓塔，原有夜霧、林線和屋頂。
 *   天空：全程序化的夜空（漸層、星點、月亮與月暈、薄雲），不用貼圖，所以沒有雜訊
 *   光照：月光（主光、投影）、天光（半球光）、火盆（點光源）、從鏡頭方向補的暖光，加上用場景自己烘出來的環境反射 */
(function () {
  'use strict';
  var SG = window.SG;
  var env = SG.env = { torches: [], anim: [] };
  // 主光（月光）的方向：從左後上方照過來，影子往鏡頭這邊拉長
  var MOON_DIR = new THREE.Vector3(-0.42, 0.62, -0.66).normalize();
  // 天空裡看得到的月亮：低低地掛在城堡左後方（與主光方向分開，構圖才漂亮）
  var MOON_SKY = new THREE.Vector3(-0.30, 0.085, -0.95).normalize();
  env.MOON_DIR = MOON_DIR;
  env.balconyScale = 0.74;   // 廣場與祭壇模型的露台也使用這個比例

  /* 高光抗鋸齒：法線在相鄰像素間變化越劇烈（法線貼圖的細紋、遠處的石縫），就把粗糙度調高一點，
   * 不然濕地板與石牆上會出現一顆顆閃爍的亮點（看起來像雜訊），再被 Bloom 放大 */
  var SPEC_AA = `
{
  vec3 aaX = dFdx(normal), aaY = dFdy(normal);
  float aaV = min(0.45, 3.0 * (dot(aaX, aaX) + dot(aaY, aaY)));
  roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + aaV, 0.0, 1.0));
}`;

  function texRepeat(t, rx, ry) { var c = t.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); c.wrapS = c.wrapT = THREE.RepeatWrapping; return c; }

  /* ---------- 地面：石板 + 積水 ---------- */
  function ground(scene) {
    var T = SG.assets.tex;
    var rep = 1 / 2.6;                        // 每 2.6 公尺重複一次
    var W = 64, D = 60;
    env.floorMap = { rep: rep, ox: W / 2, oz: D / 2 - 12 };   // 世界座標 → 地板貼圖 UV：u = (x + ox) * rep，v = (oz - z) * rep
    if (SG.lit.on) {                          // 場景烘好之後，這張圖只剩魔法陣拿來染石板的顏色，用一半大就夠，省 4 MB
      var half = document.createElement('canvas'), im = T.tex_floor_col.image;
      half.width = im.width >> 1; half.height = im.height >> 1; half.getContext('2d').drawImage(im, 0, 0, half.width, half.height);
      T.tex_floor_col.image = half;
    }
    env.floorTex = texRepeat(T.tex_floor_col, W * rep, D * rep);   // 魔法陣也要知道石板的顏色
    if (SG.lit.on) return;                    // 地板跟著場景一起烘好了（lit.js）
    var geo = new THREE.PlaneGeometry(W, D, 1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -12);
    geo.setAttribute('uv2', geo.attributes.uv);
    var arm = texRepeat(T.tex_floor_arm, W * rep, D * rep);   // 粗糙度與環境遮蔽是同一張圖，共用一份
    var mat = new THREE.MeshStandardMaterial({
      map: env.floorTex,
      normalMap: texRepeat(T.tex_floor_nrm, W * rep, D * rep),
      roughnessMap: arm, aoMap: arm,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 1, metalness: 0, envMapIntensity: 1.0
    });
    mat.color.setRGB(0.78, 0.80, 0.86);
    // 積水：低處（石縫）與一片片大範圍的雜訊遮罩，粗糙度降低、顏色變深，就會倒映月光與火光
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uNoiseT = { value: T.noise };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nuniform sampler2D uNoiseT;\nfloat gWet = 0.0;')
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  float n = texture2D(uNoiseT, vWP.xz * 0.045).r * 0.7 + texture2D(uNoiseT, vWP.xz * 0.16 + 0.3).g * 0.3;
  float cav = 1.0 - texture2D(aoMap, vUv2).r;                       // 石縫（AO 低的地方）先積水
  gWet = clamp(smoothstep(0.50, 0.66, n) + cav * 1.6 * smoothstep(0.38, 0.55, n), 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.45, gWet);
}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor * 0.95, 0.09, gWet);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(mix(normal, normalize(vNormal), gWet * 0.85));` + SPEC_AA);
    };
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    env.floor = mesh;
  }

  /* ---------- 魔法陣：鑿在石板上的古老法陣 ----------
   * 不是浮在地面上的投影，而是一道道鑿進石板的刻痕，魔力在刻痕裡流動。
   *   刻痕：手工鑿的 —— 粗細不一、線條微微偏擺、筆畫會出頭；遇到石縫就斷開。
   *   破損：依照地板貼圖切出每一塊石板。有的石板後來換過（沒有刻痕）、有的刻痕還在但已經不亮、
   *         有的接觸不良忽明忽暗；石板各自沉陷，線條在石縫兩側對不齊；風化嚴重的地方線條被磨細、磨斷；
   *         還有一處撞擊留下的放射狀裂痕，魔力從裂縫裡滲出來。
   *   呼吸：亮度像呼吸一樣慢慢漲落（約 6 秒一次），從圓心往外擴散，每塊石板的節奏差一點點；
   *         吸到最滿時，光會溢到刻痕兩旁的石面上。刻痕本身不會動，動的是裡面的光。
   * 圖樣與破損在載入時烘成一張貼圖（R 刻痕、G 光暈、B 活性、A 每塊石板的相位），著色器只負責呼吸與流動。 */
  function magicCircle(scene) {
    var T = SG.assets.tex, FM = env.floorMap;
    var S = 1024, K = 0.9, PL = 9.4 / K, CZ = -4.5, C = S / 2;   // K：圖樣在貼圖裡縮小一點，四周留白給光暈
    var rr = SG.rng(77), i, j;
    function cv(w) { var c = document.createElement('canvas'); c.width = c.height = w; c.getContext('2d', { willReadFrequently: true }); return c; }   // 畫完都要讀回像素，用 CPU 畫布比較快
    function pixels(c) { return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; }
    function ss(a, b, x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
    function h1(n) { var s = Math.sin(n) * 43758.5453; return s - Math.floor(s); }
    // 模糊：逐級縮小一半（等於 2×2 平均）再逐級放大回來
    function blur(c, n) {
      var k, d;
      for (k = 0; k < n; k++) { d = cv(c.width >> 1); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); c = d; }
      for (k = 0; k < n; k++) { d = cv(c.width << 1); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); c = d; }
      return pixels(c);
    }
    function pen(c) {
      var x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
      x.translate(C, C); x.scale(K, K);
      x.strokeStyle = '#fff'; x.lineCap = x.lineJoin = 'round';
      return x;
    }

    /* 1. 圖樣（原創的幾何符號：環、符文、七芒星、交錯的方形、中心的弦月與星） */
    var pc = cv(S), g = pen(pc);
    // 一筆鑿痕：沿著路徑粗細不一
    function stroke(pts, w) {
      var f1 = 0.02 + rr() * 0.03, f2 = 0.08 + rr() * 0.07, p1 = rr() * 6.28, p2 = rr() * 6.28, d = 0;
      for (var n = 1; n < pts.length; n++) {
        var a = pts[n - 1], b = pts[n];
        d += Math.hypot(b[0] - a[0], b[1] - a[1]);
        g.lineWidth = w * (0.86 + 0.24 * Math.sin(d * f1 + p1) + 0.1 * Math.sin(d * f2 + p2));
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    function line(x0, y0, x1, y1, w, over) {
      var L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L, n = Math.max(2, Math.ceil(L / 7));
      var e0 = -(over || 0) * rr(), e1 = L + (over || 0) * rr();                       // 筆畫出頭的長度
      var amp = Math.min(1.3, L * 0.006), ph = rr() * 6.28, fq = (1.5 + rr() * 2) * 3.1416 / L, pts = [];
      for (var k = 0; k <= n; k++) { var s = e0 + (e1 - e0) * k / n, o = amp * Math.sin(s * fq + ph); pts.push([x0 + ux * s - uy * o, y0 + uy * s + ux * o]); }
      stroke(pts, w);
    }
    function arc(cx, cy, r, a0, a1, w, wob) {
      var n = Math.max(6, Math.ceil(Math.abs(a1 - a0) * r / 5)), q1 = rr() * 6.28, q2 = rr() * 6.28, q3 = rr() * 6.28, pts = [];
      wob = wob || 0;
      for (var k = 0; k <= n; k++) {
        var a = a0 + (a1 - a0) * k / n, q = r + wob * (Math.sin(a * 3 + q1) + 0.7 * Math.sin(a * 7 + q2) + 0.4 * Math.sin(a * 17 + q3));
        pts.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]);
      }
      stroke(pts, w);
    }
    function ring(r, w) { arc(0, 0, r, 0, 6.2832, w, 1.0); }
    ring(500, 6.5); ring(482, 3); ring(400, 4.6); ring(385, 2.7); ring(220, 3.5); ring(160, 2.7);
    // 外圈符文：每個的大小、角度、位置都差一點
    for (i = 0; i < 40; i++) {
      g.save();
      g.rotate(i / 40 * 6.2832 + (rr() - 0.5) * 0.02); g.translate((rr() - 0.5) * 4, -441 + (rr() - 0.5) * 5);
      g.rotate((rr() - 0.5) * 0.2);
      var sc = 0.88 + rr() * 0.24; g.scale(sc, sc);
      var kind = Math.floor(rr() * 5), rw = 3.5 + rr() * 1.3;
      if (kind === 0) { line(-10, -18, 0, 18, rw, 3); line(0, 18, 10, -18, rw, 3); }
      else if (kind === 1) { arc(0, 0, 13, 0.3, 5.9, rw); line(0, -18, 0, 18, rw, 3); }
      else if (kind === 2) { line(-12, 0, 12, 0, rw, 2); line(0, -18, 0, 18, rw, 3); line(-8, -12, 8, 12, rw, 2); }
      else if (kind === 3) { line(-12, 16, 0, -18, rw, 3); line(0, -18, 12, 16, rw, 3); line(12, 16, -12, 16, rw, 3); }
      else { arc(0, -6, 9, 0, 6.2832, rw); line(0, 3, 0, 18, rw, 2); line(-8, 11, 8, 11, rw, 2); }
      g.restore();
    }
    // 內部：七芒星與兩個交錯的方形
    var hp = [];
    for (i = 0; i < 7; i++) { var ha = -Math.PI / 2 + i * 6.2832 / 7; hp.push([Math.cos(ha) * 385, Math.sin(ha) * 385]); }
    for (i = 0; i < 7; i++) { var pa = hp[i], pb = hp[(i + 3) % 7]; line(pa[0], pa[1], pb[0], pb[1], 4.2, 9); }
    for (var sq = 0; sq < 2; sq++) {
      g.save(); g.rotate(sq * Math.PI / 4 + (rr() - 0.5) * 0.015);
      line(-155, -155, 155, -155, 2.9, 6); line(155, -155, 155, 155, 2.9, 6); line(155, 155, -155, 155, 2.9, 6); line(-155, 155, -155, -155, 2.9, 6);
      g.restore();
    }
    for (i = 0; i < 7; i++) { var a2 = -Math.PI / 2 + i * 6.2832 / 7, a3 = rr() * 6.28; arc(Math.cos(a2) * 300, Math.sin(a2) * 300, 22, a3, a3 + 6.2832, 3.4, 0.5); }
    // 中心：弦月與星
    arc(0, 0, 70, 0, 6.2832, 3.8, 0.6);
    g.save(); g.beginPath(); g.arc(0, 0, 70, 0, 6.2832); g.clip(); arc(24, -10, 58, 0, 6.2832, 3.2, 0.5); g.restore();
    line(17, -12, 43, -12, 2.5, 2); line(30, -25, 30, 1, 2.5, 2);
    var P = pixels(pc);

    /* 2. 裂痕：從撞擊點往外放射的折線，越遠越細，偶爾分岔 */
    var kc = cv(S), kx = pen(kc), IMP = [236, -92];
    function crack(x, y, a0, len, w) {
      var a = a0, d = 0;
      while (d < len) {
        var st = 7 + rr() * 13; a = a0 + (a - a0) * 0.7 + (rr() - 0.5) * 1.1;
        var nx = x + Math.cos(a) * st, ny = y + Math.sin(a) * st;
        kx.lineWidth = Math.max(0.9, w * (1 - 0.75 * d / len));
        kx.beginPath(); kx.moveTo(x, y); kx.lineTo(nx, ny); kx.stroke();
        x = nx; y = ny; d += st;
        if (w > 1.3 && rr() < 0.09) crack(x, y, a0 + (rr() < 0.5 ? 0.7 : -0.7) * (0.6 + rr()), (len - d) * 0.55, w * 0.6);
      }
    }
    [[2.45, 620], [1.25, 250], [4.3, 300], [5.55, 190], [0.2, 170]].forEach(function (c) { crack(IMP[0], IMP[1], c[0] + (rr() - 0.5) * 0.3, c[1] * (0.85 + rr() * 0.3), 2.3); });
    var CK = pixels(kc), CN = blur(kc, 4);          // 裂痕本身、裂痕附近（附近的刻痕也跟著失效）

    /* 3. 石板：地板 AO 貼圖裡石縫（AO 低）隔開的每一片連通區域就是一塊石板。貼圖可以無縫拼接，所以邊界要繞回另一側 */
    var N = 256, F = 4, SAO = new Float32Array(N * N), LAB = new Int32Array(N * N), NL = 0;
    (function () {
      var c = cv(N * F), x, y, a, b, k, p;
      c.getContext('2d').drawImage(T.tex_floor_arm.image, 0, 0, N * F, N * F);
      var px = pixels(c);
      for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
        var s = 0;
        for (b = 0; b < F; b++) for (a = 0; a < F; a++) s += px[((y * F + b) * N * F + x * F + a) * 4];
        SAO[y * N + x] = s / (F * F * 255); LAB[y * N + x] = -1;
      }
      var st = new Int32Array(N * N), q = new Int32Array(N * N), qn = 0, sp, nb = [0, 0, 0, 0], TH = 0.894;
      function around(p) { var x = p % N, y = (p - x) / N; nb[0] = y * N + (x + 1) % N; nb[1] = y * N + (x + N - 1) % N; nb[2] = ((y + 1) % N) * N + x; nb[3] = ((y + N - 1) % N) * N + x; }
      for (var s0 = 0; s0 < N * N; s0++) {
        if (SAO[s0] < TH || LAB[s0] !== -1) continue;
        var from = qn; sp = 0; st[sp++] = s0; LAB[s0] = NL;
        while (sp) { p = st[--sp]; q[qn++] = p; around(p); for (k = 0; k < 4; k++) if (LAB[nb[k]] === -1 && SAO[nb[k]] >= TH) { LAB[nb[k]] = NL; st[sp++] = nb[k]; } }
        if (qn - from < 12) while (qn > from) LAB[q[--qn]] = -2;       // 碎屑不算一塊石板
        else NL++;
      }
      // 石縫上的像素歸給最近的石板
      for (var h = 0; h < qn; h++) { p = q[h]; around(p); for (k = 0; k < 4; k++) if (LAB[nb[k]] < 0) { LAB[nb[k]] = LAB[p]; q[qn++] = nb[k]; } }
    })();

    /* 4. 逐像素烘出貼圖 */
    var NZ = pixels(T.noise.image), NS = T.noise.image.width;
    function nzb(x, y, ch) {                          // 雜訊貼圖（雙線性、可拼接）
      x = (x - Math.floor(x)) * NS; y = (y - Math.floor(y)) * NS;
      var x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, x1 = (x0 + 1) % NS, y1 = (y0 + 1) % NS;
      var a = NZ[(y0 * NS + x0) * 4 + ch], b = NZ[(y0 * NS + x1) * 4 + ch], c = NZ[(y1 * NS + x0) * 4 + ch], d = NZ[(y1 * NS + x1) * 4 + ch];
      return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) / 255;
    }
    function samp(A, x, y) {
      x = x < 0 ? 0 : x > S - 1.001 ? S - 1.001 : x; y = y < 0 ? 0 : y > S - 1.001 ? S - 1.001 : y;
      var x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, q = (y0 * S + x0) * 4;
      var a = A[q], b = A[q + 4], c = A[q + S * 4], d = A[q + S * 4 + 4];
      return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) / 255;
    }
    var TW = 8, tx0 = Math.floor((-PL / 2 + FM.ox) * FM.rep), tz0 = Math.floor((FM.oz - (CZ + PL / 2)) * FM.rep);
    var NST = (NL + 2) * TW * TW, sSet = new Uint8Array(NST), sLive = new Float32Array(NST), sCarve = new Float32Array(NST),
      sOx = new Float32Array(NST), sOy = new Float32Array(NST), sPh = new Float32Array(NST);
    var data = new Uint8Array(S * S * 4), ec = cv(S), ex = ec.getContext('2d'), eimg = ex.createImageData(S, S), E = eimg.data;
    var ix = C + IMP[0] * K, iy = C + IMP[1] * K, R0 = 500 * K;
    for (j = 0; j < S; j++) for (i = 0; i < S; i++) {
      var o = (j * S + i) * 4, u = (i + 0.5) / S, v = (j + 0.5) / S;
      E[o + 3] = 255;
      // 這個像素落在地板貼圖的哪裡、哪一塊石板上
      var fu = ((u - 0.5) * PL + FM.ox) * FM.rep, fv = (FM.oz - (CZ + (0.5 - v) * PL)) * FM.rep, tx = Math.floor(fu), tz = Math.floor(fv);
      var lx = (fu - tx) * N, ly = (1 - (fv - tz)) * N;                               // 貼圖上下顛倒（flipY）
      var id = LAB[Math.min(N - 1, ly | 0) * N + Math.min(N - 1, lx | 0)];
      var si = (id + 2) + (NL + 2) * (((tx - tx0) & 7) + TW * ((tz - tz0) & 7));
      var dImp = Math.hypot(i - ix, j - iy);
      if (!sSet[si]) {
        sSet[si] = 1;
        var hs = si * 12.9898 + 4.1, r1 = h1(hs), r2 = h1(hs * 1.731 + 7.7);
        // 損壞成片出現：大範圍的雜訊決定哪一帶比較殘破，撞擊點附近更嚴重
        var wear = nzb(u * 0.9 + 0.37, v * 0.9 + 0.11, 0) + 0.22 * Math.max(0, 1 - dImp / 250);
        var deadP = Math.min(0.8, Math.max(0, (wear - 0.57) * 5)) + 0.03;
        sCarve[si] = r1 < deadP * 0.35 ? 0 : 1;                                       // 換過的石板：沒有刻痕
        sLive[si] = r1 < deadP ? 0.02 + 0.05 * r2 : r1 < deadP + 0.12 ? 0.3 + 0.35 * r2 : 0.82 + 0.18 * r2;   // 不亮／接觸不良／正常
        sOx[si] = (h1(hs * 2.417 + 1.3) - 0.5) * 6; sOy[si] = (h1(hs * 3.119 + 5.9) - 0.5) * 6;   // 石板沉陷錯位
        sPh[si] = h1(hs * 0.773 + 2.2);
      }
      var p = samp(P, i + sOx[si], j + sOy[si]), cc = CK[o] / 255;
      if (p < 0.02 && cc < 0.02) continue;
      // 石縫：刻痕只在石面上
      var ax = lx - 0.5, ay = ly - 0.5, ax0 = Math.floor(ax), ay0 = Math.floor(ay), afx = ax - ax0, afy = ay - ay0;
      var bx0 = (ax0 + N) % N, bx1 = (ax0 + 1 + N) % N, by0 = (ay0 + N) % N, by1 = (ay0 + 1 + N) % N;
      var ao = (SAO[by0 * N + bx0] * (1 - afx) + SAO[by0 * N + bx1] * afx) * (1 - afy) + (SAO[by1 * N + bx0] * (1 - afx) + SAO[by1 * N + bx1] * afx) * afy;
      var jm = ss(0.70, 0.84, ao);
      // 風化：邊緣崩缺，嚴重的地方整段磨掉
      var fine = NZ[((((v * 3) % 1) * NS | 0) * NS + (((u * 3) % 1) * NS | 0)) * 4 + 2] / 255, mid = nzb(u * 4.3 + 0.5, v * 4.3 + 0.2, 1), ero = nzb(u * 1.7 + 0.13, v * 1.7 + 0.71, 1);
      var th = 0.26 + (fine - 0.5) * 0.35 + (mid - 0.5) * 0.25 + Math.max(0, ero - 0.57) * 3.0;
      var carve = ss(th, th + 0.28, p) * sCarve[si] * jm;
      var dI = dImp / (46 * K) + (mid - 0.5) * 0.8;                                    // 撞擊點：整片崩掉
      if (dI < 1) carve *= ss(0.7, 1.0, dI);
      carve *= 1 - cc;
      var live = sLive[si] * (1 - 0.92 * ss(0.012, 0.07, CN[o] / 255));
      // 裂縫本身也是一道溝，圈內的裂縫會滲出一點不穩定的光
      if (cc * 0.8 > carve) { carve = cc * 0.8; live = 0.2 * (1 - ss(R0 * 0.98, R0 * 1.06, Math.hypot(i - C, j - C))); }
      data[o] = carve * 255; data[o + 2] = live * 255; data[o + 3] = sPh[si] * 255;
      E[o] = E[o + 1] = E[o + 2] = carve * live * 255;
    }
    // 光暈：把「會亮的刻痕」模糊成三種寬度疊起來（貼著刻痕的柔邊、刻痕兩旁、漫到石面上的）
    ex.putImageData(eimg, 0, 0);
    var H1 = blur(ec, 2), H2 = blur(ec, 3), H3 = blur(ec, 5);
    for (i = 0; i < S * S * 4; i += 4) data[i + 1] = Math.min(255, 0.45 * H1[i] + 0.8 * H2[i] + 2.6 * H3[i]);

    var tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
    tex.anisotropy = 8; tex.needsUpdate = true;
    var mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true,      // 一次畫完：刻痕壓暗石面（alpha）＋ 發光（rgb）
      uniforms: {
        tMap: { value: tex }, tNoise: { value: T.noise }, tFloor: { value: env.floorTex },
        uFloor: { value: new THREE.Vector3(FM.ox, FM.oz, FM.rep) },
        uSun: { value: new THREE.Vector2(-MOON_DIR.x, MOON_DIR.z).normalize().multiplyScalar(1.3 / S) },   // 月光在貼圖上前進的方向（算刻痕的受光面）
        uTime: { value: 0 }, uCol: { value: new THREE.Color(0.35, 0.65, 1.0) }, uBoost: { value: 0 }
      },
      vertexShader: 'varying vec2 vUv; varying vec3 vWP; void main(){ vUv = uv; vWP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0); }',
      fragmentShader: `
uniform sampler2D tMap; uniform sampler2D tNoise; uniform sampler2D tFloor;
uniform float uTime; uniform vec3 uCol; uniform float uBoost; uniform vec3 uFloor; uniform vec2 uSun;
varying vec2 vUv; varying vec3 vWP;
float breathe(float ph){ return pow(0.5 - 0.5 * cos(ph), 1.6); }           // 呼吸曲線：吐完的低點停得比較久
void main(){
  vec4 t = texture2D(tMap, vUv);                                            // r 刻痕  g 光暈  b 活性  a 石板相位
  vec2 q = vUv - 0.5;
  float r = length(q) * 2.0;
  // 呼吸從圓心往外傳；每一口氣的深淺不一樣；每塊石板慢一點或快一點
  float ph = uTime * 1.05 - r * 0.6;
  float deep = 0.86 + 0.14 * sin(uTime * 0.17 + 2.0);
  float bCore = breathe(ph - t.a * 0.9) * deep, bHalo = breathe(ph) * deep;
  // 魔力沿著環流動：外圈與內圈方向相反
  float an = uTime * (r > 0.725 ? 0.045 : -0.03);
  float ca = cos(an), sa = sin(an);
  float flow = texture2D(tNoise, vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y) * 1.9 + 0.5).r;
  // 受損的刻痕接觸不良，慢慢地忽明忽暗
  float n = texture2D(tNoise, vUv * 2.3 + vec2(uTime * 0.031, -uTime * 0.017)).g;
  float sput = smoothstep(0.40, 0.60, n + 0.10 * sin(uTime * 2.3 + t.a * 31.0));
  float lit = t.b * mix(1.0, sput, clamp((0.72 - t.b) * 2.2, 0.0, 1.0));
  float core = t.r * lit * (0.28 + 0.72 * bCore) * (0.72 + 0.56 * smoothstep(0.32, 0.68, flow));
  float halo = t.g * (0.22 + 0.78 * bHalo);
  vec3 stone = texture2D(tFloor, vec2(vWP.x + uFloor.x, uFloor.y - vWP.z) * uFloor.z).rgb;
  float hot = core * smoothstep(0.6, 1.0, t.g);                                       // 粗的刻痕中央最燙
  vec3 col = uCol * uCol * core * 2.0 + vec3(0.8, 0.92, 1.0) * hot * 1.3              // 刻痕裡的光：邊緣是飽和的藍，中央燒到發白
           + uCol * vec3(0.5, 0.8, 1.0) * halo * (stone * 1.8 + 0.22) * 1.5;          // 溢到石面上的光（照亮的是石頭的顏色）
  // 刻痕是凹下去的：背光的溝壁更暗，迎著月光的溝緣有一道亮邊
  float rim = texture2D(tMap, vUv + uSun).r - t.r;
  col *= 1.0 + uBoost * 4.0;
  col += stone * vec3(0.55, 0.62, 0.8) * max(rim, 0.0) * 0.5;
  gl_FragColor = vec4(col, min(1.0, t.r * 0.6 + max(-rim, 0.0) * 0.3));
}`
    });
    var geo = new THREE.PlaneGeometry(PL, PL); geo.rotateX(-Math.PI / 2);
    var m = new THREE.Mesh(geo, mat);
    m.position.set(0, 0.015, CZ);
    m.renderOrder = 1;
    scene.add(m);
    env.circle = m;
    env.anim.push(function (t) { mat.uniforms.uTime.value = t; });
  }

  /* ---------- 石材幾何（牆、柱、台階、城堡），貼圖用世界座標的三平面投影 ---------- */
  function stone(tint) {
    var T = SG.assets.tex;
    var m = new THREE.MeshStandardMaterial({ map: T.tex_wall_col, normalMap: T.tex_wall_nrm, roughnessMap: T.tex_wall_arm, roughness: 1, normalScale: new THREE.Vector2(1.2, 1.2) });
    if (tint) m.color.setRGB(tint[0], tint[1], tint[2]);
    m.onBeforeCompile = function (sh) {
      // 三平面投影：牆、柱、台階不用各自展開 UV，石塊大小在哪裡都一致
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP; varying vec3 vWN;
vec3 tw(){ vec3 w = pow(abs(vWN), vec3(6.0)); return w / (w.x + w.y + w.z); }
vec4 tri(sampler2D t){ vec3 w = tw(); vec3 p = vWP * 0.33; return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z; }`)
        .replace('#include <map_fragment>', 'diffuseColor *= tri(map);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * tri(roughnessMap).g;')
        .replace('#include <normal_fragment_maps>', `{
  vec3 w = tw(); vec3 p = vWP * 0.33;
  vec3 nx = texture2D(normalMap, p.zy).xyz * 2.0 - 1.0, ny = texture2D(normalMap, p.xz).xyz * 2.0 - 1.0, nz = texture2D(normalMap, p.xy).xyz * 2.0 - 1.0;
  vec3 N = normalize(vWN);
  // whiteout 混合：三個方向的切線空間法線轉回世界空間
  vec3 wn = normalize(N + (vec3(0.0, nx.y, nx.x) * w.x + vec3(ny.x, 0.0, ny.y) * w.y + vec3(nz.x, nz.y, 0.0) * w.z) * 0.8);
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}` + SPEC_AA);
    };
    return m;
  }

  function fortDetail(sh, on) {                // on：合併材質時，只有城堡砌體那幾格要加細節（GLSL 條件）
    on = on || 'true';
    sh.uniforms.uDet = { value: SG.assets.tex.det_rock };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP; varying vec3 vWN;
uniform sampler2D uDet;
vec3 gDet = vec3(0.5);
vec3 detTri(){ vec3 w = pow(abs(normalize(vWN)), vec3(6.0)); w /= (w.x + w.y + w.z); vec3 p = vWP * 0.42;
  return texture2D(uDet, p.zy).rgb * w.x + texture2D(uDet, p.xz).rgb * w.y + texture2D(uDet, p.xy).rgb * w.z; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
if (${on}) {
  gDet = detTri();
  diffuseColor.rgb *= mix(1.0, gDet.g * 1.99, 0.8) * (0.72 + 0.56 * gDet.r);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if (${on}) roughnessFactor = clamp(roughnessFactor + (gDet.b - 0.5) * 0.3, 0.3, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (${on}) {
  float H = (gDet.r - 0.5) * 0.05;
  vec3 sp = -vViewPosition; vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1);
  vec3 gr = sign(det) * (dFdx(H) * R1 + dFdy(H) * R2);
  normal = normalize(abs(det) * normal - gr);
${SPEC_AA}
}
`);
  }
  function windows(scene) {
    const WALL_FACE = -25.285, GATE_Z = -26.62;
    // 城牆窗洞裡的燈火：牆體中央放一片暖色的發光面，只有透過窗洞才看得到
    var gc = document.createElement('canvas'); gc.width = 64; gc.height = 16;
    var gg = gc.getContext('2d'), gr0 = SG.rng(31);
    for (var gx = 0; gx < 64; gx += 4) { var gv = 0.35 + gr0() * 0.65, gl = gg.createLinearGradient(0, 0, 0, 16); gl.addColorStop(0, 'rgba(255,150,60,' + gv * 0.55 + ')'); gl.addColorStop(1, 'rgba(255,190,110,' + gv + ')'); gg.fillStyle = '#000'; gg.fillRect(gx, 0, 4, 16); gg.fillStyle = gl; gg.fillRect(gx, 0, 4, 16); }
    var gtex = new THREE.CanvasTexture(gc); gtex.encoding = THREE.sRGBEncoding;
    var glow = new THREE.MeshBasicMaterial({ map: gtex, color: new THREE.Color(1.9, 1.5, 1.1), side: THREE.DoubleSide });
    env.winGlow = glow;
    [-1, 1].forEach(function (s) {
      var g = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 3.2), glow);
      g.position.set(s * 10.985, 3.6, WALL_FACE - 2.4);
      scene.add(g);
    });
    // 城門門洞後方：一片深色，避免從門縫看到遠景
    var back = new THREE.Mesh(new THREE.PlaneGeometry(5, 6), new THREE.MeshBasicMaterial({ color: 0x020203 }));
    back.position.set(0, 3.0, GATE_Z - 1.1); scene.add(back);

  }

  /* ---------- 遠景：城牆後方的主堡與塔樓（在霧裡只剩輪廓與幾扇亮窗）、針葉林、山脊 ---------- */
  function lancetTex() {
    // 尖拱窗：鉛條分隔的玻璃透出暖光；四周是黑的（加色混合，黑色等於透明）
    var c = document.createElement('canvas'); c.width = 64; c.height = 160;
    var g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 160);
    var gr = g.createLinearGradient(0, 10, 0, 160);
    gr.addColorStop(0, '#ffd9a0'); gr.addColorStop(0.6, '#ffb060'); gr.addColorStop(1, '#c86a28');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(10, 154); g.lineTo(10, 58); g.quadraticCurveTo(12, 22, 32, 6); g.quadraticCurveTo(52, 22, 54, 58); g.lineTo(54, 154); g.closePath(); g.fill();
    g.strokeStyle = '#000'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(32, 6); g.lineTo(32, 154); g.stroke();
    g.lineWidth = 2;
    for (var y = 46; y < 154; y += 22) { g.beginPath(); g.moveTo(10, y); g.lineTo(54, y); g.stroke(); }
    return new THREE.CanvasTexture(c);
  }
  function firTex() {
    // 冷杉剪影：一層層下垂的枝條，邊緣不規則；月光那一側略亮
    var W = 256, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), r = SG.rng(5);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#20160f'; g.fillRect(W / 2 - 4, H * 0.3, 8, H * 0.7);
    for (var i = 0; i < 46; i++) {
      var t = i / 45, y = 14 + t * (H - 60), half = 6 + Math.pow(t, 0.85) * (W * 0.46) * (0.75 + r() * 0.35);
      for (var s = -1; s <= 1; s += 2) {
        var tipY = y + 16 + r() * 22 + t * 14, tipX = W / 2 + s * half;
        g.fillStyle = s < 0 ? '#1b2a24' : '#101a16';
        g.beginPath(); g.moveTo(W / 2, y - 8);
        var n = 5;
        for (var k = 1; k <= n; k++) { var u = k / n, px = W / 2 + s * half * u, py = y + (tipY - y) * u * u; g.lineTo(px, py - 5 - r() * 6); g.lineTo(px + s * 3, py + 8 + r() * 10); }
        g.lineTo(W / 2, y + 22); g.closePath(); g.fill();
      }
    }
    g.clearRect(0, 0, 2, H); g.clearRect(W - 2, 0, 2, H);                  // 三角面會超出圖的左右，邊緣要留透明才不會拖出橫線
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    return tex;
  }
  function backdrop(scene) {
    var T = SG.assets.tex, rnd = SG.rng(9), i;
    var winGeo = new THREE.PlaneGeometry(0.9, 2.25);
    var winMat = new THREE.MeshBasicMaterial({ map: lancetTex(), color: new THREE.Color(2.4, 1.6, 0.9), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    var wins = [];
    function win(x, y, z, ry, s) { wins.push([x, y, z, ry, s || 1]); }
    // Place the original window count on the Blender drums, without overlapping pairs.
    function windowsOnDrum(x,z,r,h,count) {
      for (let i=0;i<count;++i) {
        const angle = ((i + .5) / count - .5)*1.26 + (rnd()-.5)*.08;
        const wy = 10.6 + rnd() * Math.max(.5,Math.min(h-2.5,18.5)-10.6);
        const radius = r*(1.05-.05*wy/h)+.04;
        win(x+Math.sin(angle)*radius,wy,z+Math.cos(angle)*radius,angle,.8+rnd()*.5);
      }
    }
    windowsOnDrum(3,-62,8.5,46,5);
    windowsOnDrum(-10,-58,3.2,30,2);
    windowsOnDrum(-19,-104,4,17,2);
    windowsOnDrum(-52,-96,5,16,2);
    windowsOnDrum(-72,-84,3.6,13.5,1);
    for (i=0;i<9;i++) if(i!==3 && i!==7) win(17+i*4.75,12.3,-71.45,0,1.2);
    windowsOnDrum(60,-70,4.2,17,1);
    // 亮窗：全部合成一個實例化網格
    var wm = new THREE.InstancedMesh(winGeo, winMat, wins.length), dm = new THREE.Object3D();
    wins.forEach(function (w, k) { dm.position.set(w[0], w[1], w[2]); dm.rotation.set(0, w[3], 0); dm.scale.setScalar(w[4]); dm.updateMatrix(); wm.setMatrixAt(k, dm.matrix); });
    wm.frustumCulled = false; scene.add(wm);
    env.winMat = winMat;

    // 針葉林：每棵一個三角面（冷杉本來就是尖的），正對中庭；夜裡只看得到剪影，越遠越淡（實例顏色）
    var tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute([-0.62, 0, 0, 0.62, 0, 0, 0, 1.1, 0], 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute([-0.12, 0, 1.12, 0, 0.5, 1.1], 2));
    tg.setIndex([0, 1, 2]);
    var tmat = new THREE.MeshBasicMaterial({ map: firTex(), alphaTest: 0.5, side: THREE.DoubleSide });
    var N = 260, trees = new THREE.InstancedMesh(tg, tmat, N), n = 0, col = new THREE.Color();
    for (i = 0; i < N; i++) {
      var side = i % 2 ? 1 : -1, x = side * (24 + Math.pow(rnd(), 1.4) * 70), z = 14 - rnd() * 135;
      if (Math.abs(x) < 34 && z < -22 && z > -40) continue;                // 角樓的位置
      if (z < -46 && Math.abs(x - 20) < 62 && z > -125 && rnd() < 0.85) continue;   // 城堡建築之間少種一點
      var dcam = 15.8 - z;
      if (Math.abs(x + 0.316 * dcam) < 0.07 * dcam + 3) continue;              // 月亮的方向留空
      var hgt = 15 + rnd() * 13, wd = hgt * (0.3 + rnd() * 0.1);
      var yaw = Math.atan2(-x, 4 - z), turn = rnd() * 3.14 - yaw;
      wd *= Math.max(Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn)));         // 寬度照原本兩片交叉時看到的樣子
      dm.position.set(x, -0.5, z); dm.rotation.set(0, yaw, 0); dm.scale.set(wd, hgt, wd); dm.updateMatrix();
      trees.setMatrixAt(n, dm.matrix);
      var tone = 0.45 + rnd() * 0.5;
      trees.setColorAt(n, col.setRGB(tone * 0.85, tone, tone * 1.05)); n++;
    }
    trees.count = n; trees.frustumCulled = false; scene.add(trees);

    // 山脊：兩層起伏的剪影，遠的那層被霧氣染得更淡
    [[-260, 25, 0.016, 3], [-190, 20, 0.028, 8]].forEach(function (L, li) {
      // 只沿山稜取樣，底邊共用兩個角，避免每段都堆兩個三角面。
      var seg = 34, wdt = 900, ridge = new THREE.Shape(), r2 = SG.rng(L[3]);
      ridge.moveTo(-wdt / 2, -5);
      var ph = [r2() * 9, r2() * 9, r2() * 9];
      for (var k = 0; k <= seg; k++) {
        var px = (k / seg - 0.5) * wdt;
        var h = L[1] * (0.45 + 0.3 * Math.sin(px * 0.011 + ph[0]) + 0.16 * Math.sin(px * 0.031 + ph[1]) + 0.07 * Math.sin(px * 0.083 + ph[2]));
        ridge.lineTo(px, Math.max(4, h));
      }
      ridge.lineTo(wdt / 2, -5);
      var g = new THREE.ShapeGeometry(ridge);
      g.translate(0, 0, L[0]);
      var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: li ? new THREE.Color(0.006, 0.009, 0.016) : new THREE.Color(0.014, 0.021, 0.04), fog: false }));
      m.frustumCulled = false; m.renderOrder = -9; scene.add(m);
    });
    if (SG.lit.on) return;
    // 城外的地面：中間挖掉石板那一塊（x ±32、z −42..18），不然被蓋住的半個畫面都白算一次光照
    var yard = new THREE.Shape([[-450, -250], [450, -250], [450, 250], [-450, 250]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
    yard.holes.push(new THREE.Path([[-32, -168], [-32, -108], [32, -108], [32, -168]].map(function (p) { return new THREE.Vector2(p[0], p[1]); })));
    var floorOut = new THREE.Mesh(new THREE.ShapeGeometry(yard), new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 1 }));
    floorOut.name = 'Outskirts';
    floorOut.rotation.x = -Math.PI / 2; floorOut.position.set(0, -0.03, -150); scene.add(floorOut);
  }

  /* ---------- 天空：深藍漸層、星星、月亮與貼著它的一小圈月暈、薄雲 ---------- */
  // 月面：NASA 的月球實拍圖，投影成朝向地球的那一面（256×256 灰階）。照資源包的格式放，assets.js 會一起載入成 tex.det_moon
  (window.ASSETS = window.ASSETS || {}).det_moon = 'data:image/jpeg;base64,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';
  function sky(scene) {
    var face = SG.assets.tex.det_moon;
    face.format = THREE.RedFormat; face.wrapS = face.wrapT = THREE.ClampToEdgeWrapping;
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uMoon: { value: MOON_SKY }, tNoise: { value: SG.assets.tex.noise }, tMoon: { value: face }, uTime: { value: 0 }, uBake: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: `
uniform sampler2D tNoise, tMoon; uniform vec3 uMoon; uniform float uTime, uBake;
varying vec3 vD;
const float MR = 0.0238;                   // 月亮的半徑（弧度）
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// 一層星星：n = 每單位幾格，每格最多一顆，位置、冷暖隨機，亮度 lo～hi（亮的少）。
// s = 星點半徑，至少一個多像素：鏡頭動的時候才不會閃，也不會被 gfx.js 的「去孤立亮點」濾掉
vec3 stars(vec2 uv, float s, float n, float lo, float hi){
  vec2 g = uv * n, id = floor(g), f = fract(g) - 0.5;
  if (hash21(id) > 0.36) return vec3(0.0);
  float m = hash21(id + 1.3), r = length(f - (vec2(hash21(id + 7.1), hash21(id + 3.7)) - 0.5) * 0.6) / (s * n);
  return mix(vec3(1.0, 0.84, 0.66), vec3(0.72, 0.84, 1.0), smoothstep(0.1, 0.7, hash21(id + 5.9)))
       * mix(lo, hi, m * m * m) * (exp(-r * r) + 0.10 * exp(-r * r * 0.2));
}
void main(){
  // 每一條視線都投射到原來半徑 500 的天空球，運鏡時月亮和星點不受外殼分段影響。
  vec3 ray = normalize(vD);
  float b = dot(cameraPosition, ray);
  float dist = sqrt(max(0.0, b*b + 500.0*500.0 - dot(cameraPosition,cameraPosition))) - b;
  vec3 d = normalize(cameraPosition + dist * ray);
  float h = clamp(d.y, 0.0, 1.0);
  float md = max(dot(d, uMoon), 0.0), mr = distance(d, uMoon);
  // 底色：天頂近黑的深藍，往地平線漸亮
  vec3 c = mix(vec3(0.016, 0.028, 0.062), vec3(0.0025, 0.0045, 0.012), pow(h, 0.45));
  vec3 glow, edge;                         // 月暈、雲被月亮照亮的邊緣
  if (uBake > 0.5) {
    // 烘環境反射用：月光鋪滿半邊天，牆、金屬、怪物受到的光靠它。畫面上的天空不能這樣畫，整片天會被照白
    c += vec3(0.020, 0.032, 0.060) * pow(md, 3.0) * (1.0 - h);
    glow = vec3(0.50, 0.60, 0.90) * (pow(md, 220.0) * 0.9 + pow(md, 24.0) * 0.07);
    edge = vec3(0.26, 0.32, 0.50) * pow(md, 5.0) * 0.55;
  } else {
    // 畫面上：月暈貼著月亮，離開一個月亮的距離就幾乎看不到
    float rim = max(mr - MR, 0.0);
    glow = vec3(0.50, 0.60, 0.90) * (0.15 * exp(-rim * 85.0) + 0.024 * exp(-rim * 14.0));
    edge = vec3(0.26, 0.32, 0.50) * 0.16 * exp(-rim * 9.0);
    // 星星：球面投影到平面（避免極點擠在一起），分三層：少數亮星、中等的、大多數很暗。加的數字決定星星落在哪，平常視角那一小塊天空挑過
    vec2 uv = d.xz / (abs(d.y) + 1.0);
    float s = max(length(dFdx(uv)) * 1.3, 0.00072);
    vec3 st = stars(uv + 12.6, s, 24.0, 0.30, 1.5) + stars(uv + 13.9, s, 44.0, 0.10, 0.34) + stars(uv + 4.1, s, 80.0, 0.03, 0.11);
    // 低處的天色比較亮，星星加亮一倍才看得到；月亮旁邊的被月光蓋掉
    c += st * smoothstep(0.0, 0.05, d.y) * (2.0 - smoothstep(0.10, 0.35, d.y)) * smoothstep(MR * 1.2, MR * 3.0, mr);
  }
  c += glow;
  // 雲：兩層緩慢流動的低頻雜訊，靠近月亮的邊緣被照亮
  vec2 cuv = d.xz / max(d.y + 0.14, 0.06) * 0.10 + vec2(uTime * 0.003, uTime * 0.001);
  float cl = texture2D(tNoise, cuv).r * 0.65 + texture2D(tNoise, cuv * 2.1 + 0.4).g * 0.35;
  float cov = smoothstep(0.50, 0.80, cl) * smoothstep(0.0, 0.22, d.y);
  c = mix(c, vec3(0.012, 0.016, 0.030) + edge, cov * 0.8);
  // 月面（畫在雲的前面，雲太厚會擋住月亮就不好看了）
  vec3 t1 = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0))), t2 = cross(t1, uMoon);
  vec2 mp = vec2(dot(d, t1), dot(d, t2));
  if (uBake > 0.5) {
    float mare = texture2D(tNoise, mp * 33.6 + 0.3).r;
    c = mix(c, vec3(7.5, 7.9, 8.6) * (0.72 + 0.38 * smoothstep(0.35, 0.7, mare)), smoothstep(0.99966, 0.99976, md));
  } else {
    // 亮度壓在「亮但不過曝」：再高月海就看不見了。光從右上方來，左下緣暗一點，看得出是一顆球
    vec3 n = vec3(mp / MR, 0.0); n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
    float a = texture2D(tMoon, n.xy * 0.5 + 0.5).r, lit = clamp(dot(n, vec3(0.34, 0.20, 0.92)) * 1.05 + 0.06, 0.0, 1.0);
    vec3 face = vec3(1.0, 0.95, 0.85) * (0.035 + 3.1 * pow(a, 2.4)) * (0.25 + 0.75 * sqrt(lit));
    float w = length(dFdx(d)) * 0.75;      // 邊緣柔一個像素
    c = mix(c, face, 1.0 - smoothstep(MR - w, MR + w, mr));
  }
  gl_FragColor = vec4(c, 1.0);
}`
    });
    var m = new THREE.Mesh(new THREE.IcosahedronGeometry(500, 0), mat);
    m.renderOrder = 40;                                       // 不透明的東西都畫完才畫：天空只算露出來的那一小塊，不用先鋪滿整個畫面
    scene.add(m);
    env.anim.push(function (t) { mat.uniforms.uTime.value = t; });
    env.skyMat = mat;
  }

  /* ---------- 火焰看板（火盆）：面向鏡頭的四邊形，雜訊捲動出火舌，加色 ---------- */
  function flames(scene) {
    var max = 64;
    var base = new THREE.PlaneGeometry(1, 1); base.translate(0, 0.42, 0);
    var geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(base.index); geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
    var pos = new Float32Array(max * 4), par = new Float32Array(max * 4);
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 4));        // xyz, 大小
    geo.setAttribute('iPar', new THREE.InstancedBufferAttribute(par, 4));        // 種子, 亮度, 寬高比, 深度拉近幾公尺
    geo.instanceCount = 0;
    var mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, tNoise: { value: SG.assets.tex.noise } },
      vertexShader: `
attribute vec4 iPos; attribute vec4 iPar;
varying vec2 vUv; varying vec4 vPar;
void main(){
  vUv = uv; vPar = iPar;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 wp = iPos.xyz + right * position.x * iPos.w * iPar.z * 1.45 + vec3(0.0, 1.0, 0.0) * position.y * iPos.w;
  vec4 mv = viewMatrix * vec4(wp, 1.0), near = projectionMatrix * vec4(mv.xy, mv.z + iPar.w, 1.0);
  gl_Position = projectionMatrix * mv; gl_Position.z = near.z / near.w * gl_Position.w;      // 坐進盆子裡的火：深度往鏡頭拉近一點，才不會被盆子的內壁切掉一截
}`,
      fragmentShader: `
uniform float uTime; uniform sampler2D tNoise;
varying vec2 vUv; varying vec4 vPar;
void main(){
  vec2 q = vUv;
  float t = uTime * 1.5 + vPar.x * 10.0;
  float n1 = texture2D(tNoise, vec2(q.x * 0.45 + vPar.x, q.y * 0.32 - t * 0.42)).r;
  float n2 = texture2D(tNoise, vec2(q.x * 1.05 - vPar.x, q.y * 0.75 - t * 0.85)).g;
  float n3 = texture2D(tNoise, vec2(q.x * 2.3 + vPar.x * 3.0, q.y * 1.6 - t * 1.5)).r;
  // 輪廓：底部寬、往上圓圓地收（不是直線收成尖錐）；越往上雜訊啃得越兇，頂端裂成幾條各自飄走的火舌
  float x = (q.x - 0.5) * 2.0 + (n1 - 0.5) * 1.3 * q.y * (0.4 + q.y);
  float prof = pow(max(1.0 - q.y, 0.0), 0.62) * (0.62 + 0.2 * sin(t * 2.1 + vPar.x * 20.0) * q.y);
  float foot = min(q.y / 0.30, 1.0);                       // 底部收圓、往下變暗變紅：火是坐在盆底的炭上，不是被一條線切平
  prof *= sqrt(foot * (2.0 - foot));
  float f = 1.0 - abs(x) / (prof + 0.001) + (n2 * 0.62 + n3 * 0.38 - 0.52) * (0.55 + 1.9 * q.y);
  float heat = smoothstep(0.0, 0.5, f) * smoothstep(0.0, 0.16, q.y) * smoothstep(1.0, 0.82, q.y);
  float core = smoothstep(0.3, 1.05, f) * (1.0 - q.y * 0.75) * (0.45 + 0.55 * smoothstep(0.02, 0.26, q.y));
  vec3 c = mix(vec3(0.85, 0.10, 0.01), vec3(1.0, 0.42, 0.07), smoothstep(0.05, 0.5, core));
  c = mix(c, vec3(1.0, 0.84, 0.5), smoothstep(0.5, 0.95, core));
  vec2 e = vec2((q.x - 0.5) * 2.0, (q.y - 0.15) / 0.15);
  float bed = max(1.0 - dot(e, e), 0.0);                    // 盆底的炭光：一小片橢圓，中間亮、往外淡掉
  c = c * heat * (0.5 + core) * 3.2 + vec3(1.0, 0.30, 0.05) * bed * bed * (0.26 + 0.26 * n1);
  gl_FragColor = vec4(c * vPar.y, 1.0);
}`
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 5;
    scene.add(mesh);
    env.flames = { geo: geo, pos: pos, par: par, n: 0, max: max };
    env.anim.push(function (t) { mat.uniforms.uTime.value = t; });
  }
  env.flame = function (x, y, z, size, bright, seed, aspect, pull) {
    var F = env.flames, i = F.n;
    if (i >= F.max) return;
    F.pos[i * 4] = x; F.pos[i * 4 + 1] = y; F.pos[i * 4 + 2] = z; F.pos[i * 4 + 3] = size;
    F.par[i * 4] = seed || 0; F.par[i * 4 + 1] = bright || 1; F.par[i * 4 + 2] = aspect || 0.6; F.par[i * 4 + 3] = pull || 0;
    F.n++;
  };

  /* ---------- 燈光 ---------- */
  function lights(scene) {
    var moon = new THREE.DirectionalLight(0xa8b8ff, 1.4);
    moon.position.copy(MOON_DIR).multiplyScalar(48);
    moon.target.position.set(0, 0, -8);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    var sc = moon.shadow.camera;
    sc.left = -27; sc.right = 27; sc.top = 26; sc.bottom = -26; sc.near = 5; sc.far = 130;
    moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.04;
    scene.add(moon); scene.add(moon.target);
    env.moon = moon;

    var hemi = new THREE.HemisphereLight(0x3a4c80, 0x1a120c, 0.85);
    scene.add(hemi);
    env.hemi = hemi;

    // 古堡的火光（位置、燭光、照射範圍）：不是真的燈，烘進光格（下面的 bakeLamps）。
    // 兩側迴廊各一處（放在中、後兩座石墩火盆之間，代表那兩盆火），城門兩側的火盆各一處，露台的兩座火盆合成一處
    env.castleLamps = [-1, 1].map(function (sd) {
      var zs = env.torches.filter(function (p) { return p.z <= 0 && Math.sign(p.x) === sd; });
      return [sd * (Math.abs(zs[0].x) - 1.7), zs[0].y + 1.1, zs.reduce(function (a, p) { return a + p.z; }, 0) / zs.length, 66, 25];
    }).concat(env.gateFires.map(function (p) { return [p.x, p.y + 1.2, p.z + 0.6, 54, 16]; }), [[0, SG.CFG.wizard.y + 1.7, 9.2, 27, 14, 0xff8a3a]]);

    /* 表演燈：只有開獎表演會點亮，平常亮度都是 0。
     *   平常場上真正在算的燈只有月光與天光兩盞；關著的燈在著色器裡直接跳過（perf.js）。
     *   一直留在場景裡不拿掉：燈的數量一變，全場的著色器都要重新編譯，開獎的瞬間會卡住。
     *   子彈、粒子、火燭都不准借用；命中的怪物變色是牠自己的著色器（uHit）。 */
    function stageLight(L) { L.intensity = 0; scene.add(L); return L; }
    env.fill = stageLight(new THREE.DirectionalLight(0xffa868));
    env.fill.position.set(2, 6, 18); env.fill.target.position.set(0, 0, -6); scene.add(env.fill.target);
    env.torchLights = [0, 1, 2].map(function () { return { L: stageLight(new THREE.PointLight(0xff9a4a, 0, 16, 2)) }; });
    env.spellLight = stageLight(new THREE.PointLight(0x88bbff, 0, 9, 2));
    env.hitLight = stageLight(new THREE.PointLight(0xffffff, 0, 8, 2));

    // 霧的顏色接近地平線的天色（月光下的薄霧）：遠處的塔樓會淡進夜空裡，而不是一塊死黑
    scene.fog = new THREE.FogExp2(new THREE.Color(0.020, 0.031, 0.060), 0.006);
  }

  /* ---------- 烘焙光 ----------
   * 場景的火盆、吊燈、燭火、正面補光都不是真的燈。換場景時把庭院切成一公尺一格，先算好每一格的光，存進兩張小小的立體貼圖（光格）；
   * 建築、地板畫的時候查表就好，幾盞燈都一樣快。怪物與巫師不查這張表（牠們的光在自己的著色器，見 cmat.js）。
   *   一格存六個方向各收到多少光（照法線的方向混合），所以牆面、地面、石頭的凹凸都還有明暗。
   *   A = 顏色 rgb、朝下；B = 朝右、朝左、朝上、朝鏡頭。朝後的面鏡頭看不到，不存。 */
  var BX = -26, BY = -1, BZ = -44, NX = 53, NY = 27, NZ = 61, baked = null;
  function bakeGrid() {
    if (baked) return baked;
    baked = {};
    ['uLampA', 'uLampB'].forEach(function (k) {
      var t = new THREE.Data3DTexture(new Uint16Array(NX * NY * NZ * 4), NX, NY, NZ);
      t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.name = k;
      baked[k] = { value: t };
    });
    return baked;
  }
  /* lamps = [[x, y, z, 燭光, 照射範圍, 顏色（可省略）]…]；fill = [顏色, 亮度]：從鏡頭這一側照過來的整片補光；
   * char = 這個場景的角色主光、補光（見 cmat.js 的 charLight，可省略） */
  env.bakeLamps = function (lamps, fill, char) {
    var fc = new THREE.Color(fill[0]);
    SG.cmat.light(Object.assign({ fill: [fc.r, fc.g, fc.b, fill[1]], place: SG.worlds.current }, char));       // 同一份補光，怪物與巫師在自己的著色器裡算
    if (SG.lit.on) return;                                  // 建築、地板的光已經烘在貼圖裡
    var g = bakeGrid(), A = g.uLampA.value, B = g.uLampB.value, a = A.image.data, b = B.image.data, half = THREE.DataUtils.toHalfFloat;
    var fy = 6 / Math.hypot(2, 6, 24) * fill[1], fx = fy / 3, fz = fy * 4;       // 補光的方向 (2, 6, 24)
    var L = lamps.map(function (l) { return { x: l[0], y: l[1], z: l[2], I: l[3], r2: l[4] * l[4], c: new THREE.Color(l[5] || 0xff9a4a) }; });
    var i = 0, n, x, y, z, l, dx, dy, dz, d2, w, k, r, gr, bl, px, nx, py, ny, pz;
    for (z = 0; z < NZ; z++) for (y = 0; y < NY; y++) for (x = 0; x < NX; x++, i += 4) {
      px = fx; nx = 0; py = fy; ny = 0; pz = fz; w = fx + fy + fz; r = fc.r * w; gr = fc.g * w; bl = fc.b * w;
      for (n = 0; n < L.length; n++) {
        l = L[n]; dx = l.x - BX - x; dy = l.y - BY - y; dz = l.z - BZ - z; d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= l.r2) continue;
        d2 = Math.max(d2, 0.5); k = d2 / l.r2; k = 1 - k * k; k = l.I * k * k / (d2 * Math.sqrt(d2));           // 跟 three.js 的點光源同一條衰減曲線
        dx *= k; dy *= k; dz *= k;
        if (dx > 0) px += dx; else nx -= dx;
        if (dy > 0) py += dy; else ny -= dy;
        if (dz > 0) pz += dz;
        w = Math.abs(dx) + Math.abs(dy) + Math.abs(dz); r += l.c.r * w; gr += l.c.g * w; bl += l.c.b * w;
      }
      w = 1 / (Math.max(r, gr, bl) || 1); k = (r + gr + bl) ? (1 / w) / (px + nx + py + ny + pz || 1) : 0;      // 顏色最亮的分量當 1，差額乘回方向的量
      a[i] = half(r * w); a[i + 1] = half(gr * w); a[i + 2] = half(bl * w); a[i + 3] = half(ny * k);
      b[i] = half(px * k); b[i + 1] = half(nx * k); b[i + 2] = half(py * k); b[i + 3] = half(pz * k);
    }
    A.needsUpdate = B.needsUpdate = true;
  };
  /* 讓場景的材質查光格。包在材質自己的 onBeforeCompile 外面，場景原本的著色器照舊 */
  function useBaked(mat) {
    var base = mat.onBeforeCompile, key = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : function () { return base.toString(); };
    mat.customProgramCacheKey = function () { return key.call(mat) + '|lamps'; };
    mat.onBeforeCompile = function (sh, r) {
      base.call(mat, sh, r);
      Object.assign(sh.uniforms, bakeGrid());
      sh.fragmentShader = 'uniform highp sampler3D uLampA, uLampB;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `
{
  mat3 toW = mat3(viewMatrix);
  vec3 at = ((geometry.position * toW + cameraPosition) - vec3(${BX - 0.5}, ${BY - 0.5}, ${BZ - 0.5})) / vec3(${NX}., ${NY}., ${NZ}.), n = geometry.normal * toW, q = n * n;
  vec4 la = texture(uLampA, at), lb = texture(uLampB, at);
  reflectedLight.directDiffuse += la.rgb * (q.x * (n.x > 0. ? lb.x : lb.y) + q.y * (n.y > 0. ? lb.z : la.w) + (n.z > 0. ? q.z * lb.w : 0.)) * BRDF_Lambert(material.diffuseColor);
}
#include <lights_fragment_end>`);
    };
  }

  /* ---------- 環境反射：把天空、月亮與火光烘成一張預過濾的環境貼圖 ---------- */
  function envMap(renderer, scene) {
    var es = new THREE.Scene();
    var sk = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), env.skyMat.clone());
    sk.material.uniforms = THREE.UniformsUtils.clone(env.skyMat.uniforms);
    sk.material.uniforms.tNoise.value = SG.assets.tex.noise;
    sk.material.uniforms.tMoon.value = SG.assets.tex.det_moon;
    sk.material.uniforms.uMoon.value = MOON_SKY;
    sk.material.uniforms.uBake.value = 1;                     // 烘的是大片的月光，沒有星點（模糊後只會變成雜訊）
    es.add(sk);
    // 地面：暗色，帶一點火光的暖色
    var gnd = new THREE.Mesh(new THREE.CircleGeometry(48, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.025, 0.025) }));
    gnd.rotation.x = -Math.PI / 2; gnd.position.y = -1; es.add(gnd);
    // 月亮與火盆在反射裡的亮點
    var moonB = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6.6, 8) }));
    moonB.position.copy(MOON_DIR).multiplyScalar(40); es.add(moonB);
    [[-14, 2, -6], [14, 2, -6], [-14, 2, -14], [14, 2, -14], [0, 1, 20]].forEach(function (p) {
      var f = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 3.4, 1.0) }));
      f.position.set(p[0], p[1], p[2]); es.add(f);
    });
    var pm = new THREE.PMREMGenerator(renderer);
    var rt = pm.fromScene(es, 0.02);
    scene.environment = rt.texture;
    pm.dispose();
  }

  env.init = function (scene, renderer) {
    // 只分組環境，角色、特效、戰鬥鏡頭及燈光一直留在同一個 scene。
    var court = new THREE.Group();
    court.name = 'Castle';
    scene.add(court);
    env.scene = court;
    ground(court);
    magicCircle(court);
    windows(court);
    backdrop(court);
    SG.buildCastle(court, stone, fortDetail);
    sky(court);
    env.scene = scene;
    if (SG.perf.on) {
      // 不透明的東西由近到遠畫：怪物、建築先畫，地板、遠景、天空最後補上沒被擋住的地方
      if (env.floor) env.floor.renderOrder = 10;
      court.traverse(function (o) { if (o.renderOrder < 0) o.renderOrder = 40 - o.renderOrder; });
    }
    // 遠景（樹林、山脊、窗洞裡的燈火、塔樓的亮窗、門後的暗處）全部不受光，一次畫完，排在天空之後
    SG.slotmat.flats(court, court.children.filter(function (o) { return o.isMesh && o.material.isMeshBasicMaterial && !o.castShadow; }), { name: 'Backdrop', order: 51 });
    if (!SG.lit.on) SG.perf.mergeStatic(court);
    flames(scene);
    lights(scene);
    envMap(renderer, scene);
    SG.worlds.init(scene, renderer, court, stone);
    var done = new Set();
    scene.traverse(function (o) {
      (o.material ? [].concat(o.material) : []).forEach(function (m) { if (m.isMeshStandardMaterial && !done.has(m)) { done.add(m); useBaked(m); } });
    });
  };

  env.update = function (dt, t) {
    for (var i = 0; i < env.anim.length; i++) env.anim[i](t, dt);
    SG.worlds.update(dt, t);
    if ((SG.duel && SG.duel.on) || (SG.pub && SG.pub.on)) { env.flames.n = 0; env.flames.geo.instanceCount = 0; return; }      // 對決場景自己畫火盆、自己管火光（duel.js）
    if (SG.worlds.current !== 'castle') {
      var fire = env.flames;
      fire.n = 0;
      SG.worlds.fire(t);
      fire.geo.instanceCount = fire.n;
      if (fire.n) fire.geo.attributes.iPos.needsUpdate = fire.geo.attributes.iPar.needsUpdate = true;
      return;
    }
    if (env.winGlow) { var wf = 0.9 + 0.07 * Math.sin(t * 5.3) + 0.05 * Math.sin(t * 13.1 + 1.7); env.winGlow.color.setRGB(1.9 * wf, 1.5 * wf, 1.1 * wf); }
    // 每幀重建火焰看板
    var F = env.flames; F.n = 0;
    env.torches.forEach(function (p, k) { env.flame(p.x, p.y + 0.26, p.z, 1.05, 1.0, k * 0.37, 0.75); env.flame(p.x + 0.1, p.y + 0.24, p.z - 0.05, 0.75, 0.6, k * 0.37 + 0.5, 0.6); });
    env.balconyFires.forEach(function (p, k) {
      var s = env.balconyScale;
      env.flame(p.x, p.y + 0.14 * s, p.z, 0.5 * s, 0.9, 5.3 + k, 0.75);
      env.flame(p.x - 0.04 * s, p.y + 0.13 * s, p.z + 0.03 * s, 0.36 * s, 0.6, 6.1 + k, 0.6);
    });
    env.gateFires.forEach(function (p, k) { env.flame(p.x, p.y + 0.35, p.z, 1.3, 1.0, 3.1 + k, 0.8); });
    F.geo.instanceCount = F.n;
    F.geo.attributes.iPos.needsUpdate = true; F.geo.attributes.iPar.needsUpdate = true;
  };
})();
