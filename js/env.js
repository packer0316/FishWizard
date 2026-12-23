/* 場景：月夜下的城堡中庭
 *   地面：修道院石板（Poly Haven 掃描材質），石縫裡有積水，倒映月光與火光；中央嵌著一圈會呼吸的魔法陣
 *   四周：模組化的石造堡壘（Poly Haven modular_fort_01）— 兩側是帶拱龕的城牆，盡頭是城牆、城門與兩座圓形角樓；
 *         牆邊的石墩上是燃燒的火盆（點光源），城門兩側有石座雕像
 *   遠景：城牆後方的主堡、塔樓與大廳（石板瓦屋頂、尖拱窗），兩旁是針葉林，更遠是山脊，都浸在夜霧裡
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
    var geo = new THREE.PlaneGeometry(W, D, 1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -12);
    geo.setAttribute('uv2', geo.attributes.uv);
    var mat = new THREE.MeshStandardMaterial({
      map: texRepeat(T.tex_floor_col, W * rep, D * rep),
      normalMap: texRepeat(T.tex_floor_nrm, W * rep, D * rep),
      roughnessMap: texRepeat(T.tex_floor_arm, W * rep, D * rep),
      aoMap: texRepeat(T.tex_floor_arm, W * rep, D * rep),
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
    env.floorMap = { rep: rep, ox: W / 2, oz: D / 2 - 12 };   // 世界座標 → 地板貼圖 UV：u = (x + ox) * rep，v = (oz - z) * rep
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
        tMap: { value: tex }, tNoise: { value: T.noise }, tFloor: { value: env.floor.material.map },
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
  var stoneMat = null;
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

  function box(scene, mat, x, y, z, w, h, d, ry) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); if (ry) m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); return m;
  }

  /* ---------- 模組化石造堡壘（Poly Haven modular_fort_01，CC0）----------
   * 整包模型裡有 22 個模組（城牆、圓塔、城門、步道…），依節點名稱取用；
   * 每個模組先歸零：底面貼齊 y = 0、水平中心在原點，之後才好擺放。
   * 原始貼圖每公尺的像素不多，所以在著色器裡再疊一層世界座標的岩石細節（明暗 + 凹凸），近看才不會糊。 */
  var KIT = null;
  function fortDetail(sh) {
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
gDet = detTri();
diffuseColor.rgb *= mix(1.0, gDet.g * 1.99, 0.8) * (0.72 + 0.56 * gDet.r);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (gDet.b - 0.5) * 0.3, 0.3, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float H = (gDet.r - 0.5) * 0.05;
  vec3 sp = -vViewPosition; vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1);
  vec3 gr = sign(det) * (dFdx(H) * R1 + dFdy(H) * R2);
  normal = normalize(abs(det) * normal - gr);
}
` + SPEC_AA);
  }
  function kit() {
    if (KIT) return KIT;
    KIT = {};
    var src = SG.assets.models.fort;
    if (!src) return KIT;
    src.updateMatrixWorld(true);
    var mods = [], seen = [];
    src.traverse(function (o) {
      if (o === src) return;
      var isMod = o.isMesh || (o.children.length && o.children.some(function (c) { return c.isMesh; }));
      if (!isMod || (o.isMesh && mods.indexOf(o.parent) >= 0)) return;
      mods.push(o);
    });
    mods.forEach(function (o) {
      var bb = new THREE.Box3().setFromObject(o), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
      var holder = new THREE.Group(), cl = o.clone(true);
      o.matrixWorld.decompose(cl.position, cl.quaternion, cl.scale);
      cl.position.x -= c.x; cl.position.y -= bb.min.y; cl.position.z -= c.z;
      holder.add(cl);
      holder.userData.size = sz;
      holder.traverse(function (m) {
        if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true;
        if (seen.indexOf(m.material) < 0) {
          seen.push(m.material);
          m.material.color.setRGB(0.80, 0.80, 0.84);
          m.material.envMapIntensity = 0.5;
          m.material.onBeforeCompile = fortDetail;
        }
      });
      KIT[o.name.replace('modular_fort_01_', '')] = holder;
    });
    return KIT;
  }
  /* 擺一個堡壘模組：ry = 繞 y 軸旋轉（模組的長邊沿自己的 z 軸） */
  function piece(name, x, y, z, ry, s) {
    var t = kit()[name];
    if (!t) return null;
    var g = t.clone(true);
    g.position.set(x, y, z); g.rotation.y = ry || 0;
    if (s) g.scale.set(s[0], s[1], s[2]);
    env.scene.add(g);
    return g;
  }

  /* ---------- 中庭四周：兩側是帶拱龕的城牆步道，盡頭是城牆、城門與兩座圓形角樓 ---------- */
  var GATE_Z = -26.62, WALL_FACE = -25.285, SIDE_X = 17.6;
  function walls(scene) {
    var mat = stone([1.0, 0.95, 0.88]);
    stoneMat = mat;
    // 兩側城牆（拱龕朝向中庭）；接縫與拱龕前立著方形石墩，墩頂是火盆
    [-1, 1].forEach(function (s) {
      var ry = s < 0 ? 0 : Math.PI;
      piece('wall_walkway_straight_01', s * SIDE_X, 0, -4.44, ry);
      piece('wall_walkway_straight_01', s * SIDE_X, 0, -19.0, ry);
      [2.84, -4.44, -11.72].forEach(function (z) {
        var x = s * (SIDE_X - 2.42);
        box(scene, mat, x, 1.7, z, 1.3, 3.4, 1.3);
        box(scene, mat, x, 3.5, z, 1.62, 0.22, 1.62);
        env.torches.push(new THREE.Vector3(x, 3.62, z));
      });
      // 盡頭的城牆（厚牆，牆內有射擊室，窗洞透出燈火）與角樓
      piece('wall_thick_straight_02', s * 10.985, 0, WALL_FACE - 2.115, Math.PI / 2);
      piece('tower_round', s * 25.4, 0, -29.5, s * 0.6);
    });
    // 城門：與兩側城牆同高，門洞正面有修整過的石拱
    piece('wall_thin_gate_01', 0, 0, GATE_Z, Math.PI / 2);
    env.gateFires = [new THREE.Vector3(-3.3, 0.5, -23.4), new THREE.Vector3(3.3, 0.5, -23.4)];
    env.gateFires.forEach(function (p) { box(scene, mat, p.x, 0.25, p.z, 1.3, 0.5, 1.3); });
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

    // 兩根原有立柱分隔左、中、右，中央巫師與場地座標不動。
    var by = SG.CFG.wizard.y, k = env.balconyScale;
    box(scene, mat, 0, by / 2, 11.6, 10.4, by, 5.6);
    box(scene, mat, 0, by + 0.17, 8.96, 10.4, 0.34, 0.36);
    box(scene, mat, 0, by + 0.37, 8.96, 10.6, 0.07, 0.5);
    env.balconyFires = [];
    [-1.56, 1.56].forEach(function (x) {
      box(scene, mat, x, by + 0.55 * k, 8.96, 0.62 * k, 1.1 * k, 0.62 * k);
      box(scene, mat, x, by + 1.14 * k, 8.96, 0.8 * k, 0.1 * k, 0.8 * k);
      env.balconyFires.push(new THREE.Vector3(x, by + 1.19 * k, 8.96));
    });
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
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    return tex;
  }
  function backdrop(scene) {
    var T = SG.assets.tex, rnd = SG.rng(9), i;
    var dark = stone([0.62, 0.61, 0.64]);
    // 石板瓦屋頂
    function roofMat(rx, ry) {
      return new THREE.MeshStandardMaterial({ map: texRepeat(T.tex_roof_col, rx, ry), normalMap: texRepeat(T.tex_roof_nrm, rx, ry), roughnessMap: texRepeat(T.tex_roof_arm, rx, ry),
        color: new THREE.Color(0.55, 0.60, 0.72), roughness: 1, side: THREE.DoubleSide });
    }
    var winGeo = new THREE.PlaneGeometry(0.9, 2.25);
    var winMat = new THREE.MeshBasicMaterial({ map: lancetTex(), color: new THREE.Color(2.4, 1.6, 0.9), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    var wins = [];
    function win(x, y, z, ry, s) { wins.push([x, y, z, ry, s || 1]); }
    /* 圓塔：r 半徑、h 牆高；roof = 圓錐屋頂的高度（0 = 平頂加一圈垛牆） */
    function tower(x, z, r, h, roof, nWin) {
      var cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 32), dark);
      cyl.position.set(x, h / 2, z); scene.add(cyl);
      var ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.1, r * 1.02, 0.9, 32), dark);
      ring.position.set(x, h - 0.2, z); scene.add(ring);
      if (roof) {
        var cone = new THREE.Mesh(new THREE.ConeGeometry(r * 1.22, roof, 32, 1, true), roofMat(Math.round(r * 5), Math.round(roof * 0.8)));
        cone.position.set(x, h + 0.2 + roof / 2, z); scene.add(cone);
      } else {
        for (var k = 0; k < 14; k++) { var a = k / 14 * 6.2832; var m = box(scene, dark, x + Math.sin(a) * r * 1.02, h + 0.9, z + Math.cos(a) * r * 1.02, r * 0.26, 1.2, 0.5, a); m.castShadow = false; }
      }
      for (var w = 0; w < (nWin || 0); w++) {
        var ang = (rnd() - 0.5) * 1.3, wy = 10.6 + rnd() * Math.max(0.5, Math.min(h - 2.5, 18.5) - 10.6);
        win(x + Math.sin(ang) * (r * 1.03 + 0.02), wy, z + Math.cos(ang) * (r * 1.03 + 0.02), ang, 0.8 + rnd() * 0.5);
      }
    }
    // 主堡：城門正後方一座巨大的圓塔，塔身高出畫面
    tower(3, -62, 8.5, 46, 14, 5);
    tower(-10, -58, 3.2, 30, 8, 2);
    // 左側（月亮這一邊）：幾座高低錯落、帶圓錐屋頂的塔樓，遠近不一
    tower(-19, -104, 4.0, 17, 7.5, 2);
    tower(-52, -96, 5.0, 16, 8, 2);
    tower(-72, -84, 3.6, 13.5, 6.5, 1);
    // 右側：長長的大廳（陡斜的石板瓦屋頂、一排尖拱窗）與兩座塔
    var hallX = 36, hallZ = -78, hallW = 44, hallH = 15, hallD = 13;
    box(scene, dark, hallX, hallH / 2, hallZ, hallW, hallH, hallD).castShadow = false;
    var rg = new THREE.BufferGeometry(), hw = hallW / 2 + 0.8, hd = hallD / 2 + 0.7, rh = 8.5;
    rg.setAttribute('position', new THREE.Float32BufferAttribute([-hw, 0, hd, hw, 0, hd, hw, rh, 0, -hw, rh, 0, hw, 0, -hd, -hw, 0, -hd, -hw, rh, 0, hw, rh, 0], 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    rg.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    rg.computeVertexNormals();
    var roof = new THREE.Mesh(rg, roofMat(30, 7));
    roof.position.set(hallX, hallH, hallZ); scene.add(roof);
    for (i = 0; i < 9; i++) {
      var wx = hallX - hallW / 2 + 3 + i * (hallW - 6) / 8;
      if (i !== 3 && i !== 7) win(wx, 12.3, hallZ + hallD / 2 + 0.05, 0, 1.2);
      box(scene, dark, wx + (hallW - 6) / 16, hallH / 2, hallZ + hallD / 2 + 0.5, 1.0, hallH, 1.0).castShadow = false;       // 扶壁
    }
    tower(60, -70, 4.2, 17, 7, 1);
    // 亮窗：全部合成一個實例化網格
    var wm = new THREE.InstancedMesh(winGeo, winMat, wins.length), dm = new THREE.Object3D();
    wins.forEach(function (w, k) { dm.position.set(w[0], w[1], w[2]); dm.rotation.set(0, w[3], 0); dm.scale.setScalar(w[4]); dm.updateMatrix(); wm.setMatrixAt(k, dm.matrix); });
    wm.frustumCulled = false; scene.add(wm);
    env.winMat = winMat;

    // 針葉林：兩片交叉的看板，夜裡只看得到剪影；越遠越淡（實例顏色）
    var tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5], 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    tg.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    var tmat = new THREE.MeshBasicMaterial({ map: firTex(), alphaTest: 0.5, side: THREE.DoubleSide });
    var N = 260, trees = new THREE.InstancedMesh(tg, tmat, N), n = 0, col = new THREE.Color();
    for (i = 0; i < N; i++) {
      var side = i % 2 ? 1 : -1, x = side * (24 + Math.pow(rnd(), 1.4) * 70), z = 14 - rnd() * 135;
      if (Math.abs(x) < 34 && z < -22 && z > -40) continue;                // 角樓的位置
      if (z < -46 && Math.abs(x - 20) < 62 && z > -125 && rnd() < 0.85) continue;   // 城堡建築之間少種一點
      var dcam = 15.8 - z;
      if (Math.abs(x + 0.316 * dcam) < 0.07 * dcam + 3) continue;              // 月亮的方向留空
      var hgt = 15 + rnd() * 13, wd = hgt * (0.3 + rnd() * 0.1);
      dm.position.set(x, -0.5, z); dm.rotation.set(0, rnd() * 3.14, 0); dm.scale.set(wd, hgt, wd); dm.updateMatrix();
      trees.setMatrixAt(n, dm.matrix);
      var tone = 0.45 + rnd() * 0.5;
      trees.setColorAt(n, col.setRGB(tone * 0.85, tone, tone * 1.05)); n++;
    }
    trees.count = n; trees.frustumCulled = false; scene.add(trees);

    // 山脊：兩層起伏的剪影，遠的那層被霧氣染得更淡
    [[-260, 25, 0.016, 3], [-190, 20, 0.028, 8]].forEach(function (L, li) {
      var seg = 160, wdt = 900, pos = [], idx = [], r2 = SG.rng(L[3]);
      var ph = [r2() * 9, r2() * 9, r2() * 9];
      for (var k = 0; k <= seg; k++) {
        var px = (k / seg - 0.5) * wdt;
        var h = L[1] * (0.45 + 0.3 * Math.sin(px * 0.011 + ph[0]) + 0.16 * Math.sin(px * 0.031 + ph[1]) + 0.07 * Math.sin(px * 0.083 + ph[2]));
        pos.push(px, -5, L[0], px, Math.max(4, h), L[0]);
        if (k < seg) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: li ? new THREE.Color(0.006, 0.009, 0.016) : new THREE.Color(0.014, 0.021, 0.04), fog: false }));
      m.frustumCulled = false; m.renderOrder = -9; scene.add(m);
    });
    var floorOut = new THREE.Mesh(new THREE.PlaneGeometry(900, 500), new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 1 }));
    floorOut.rotation.x = -Math.PI / 2; floorOut.position.set(0, -0.03, -150); scene.add(floorOut);
  }

  /* ---------- 天空：全程序化（沒有貼圖雜訊）— 深藍漸層、稀疏而銳利的星點、月亮與月暈、被月光照亮邊緣的薄雲 ---------- */
  function sky(scene) {
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uMoon: { value: MOON_SKY }, tNoise: { value: SG.assets.tex.noise }, uTime: { value: 0 }, uStars: { value: 1 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: `
uniform sampler2D tNoise; uniform vec3 uMoon; uniform float uTime; uniform float uStars;
varying vec3 vD;
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// 一層星星：把方向投到格子上，每格最多一顆，位置與亮度隨機；用平滑的圓點畫出來（不會閃爍）
float starLayer(vec2 uv, float scale, float density){
  vec2 g = uv * scale, id = floor(g), f = fract(g) - 0.5;
  float h = hash21(id);
  if (h > density) return 0.0;
  vec2 o = (vec2(hash21(id + 7.1), hash21(id + 3.7)) - 0.5) * 0.7;
  float d = length(f - o);
  float b = pow(hash21(id + 1.3), 3.0) * 0.9 + 0.1;
  return smoothstep(0.085, 0.0, d) * b;
}
void main(){
  vec3 d = normalize(vD);
  float h = clamp(d.y, 0.0, 1.0);
  float md = dot(d, uMoon);
  // 底色：天頂近黑的深藍，往地平線漸亮，月亮那一側更亮一些
  vec3 c = mix(vec3(0.016, 0.028, 0.062), vec3(0.0025, 0.0045, 0.012), pow(h, 0.45));
  c += vec3(0.020, 0.032, 0.060) * pow(max(md, 0.0), 3.0) * (1.0 - h);
  // 星星：用八面體式的平面投影（避免極點擠在一起）
  vec2 suv = d.xz / (abs(d.y) + 1.0);
  float st = starLayer(suv, 90.0, 0.22) + starLayer(suv + 3.1, 170.0, 0.14) * 0.6;
  c += vec3(0.85, 0.9, 1.0) * st * 0.55 * uStars * smoothstep(0.02, 0.2, d.y);
  // 月暈
  c += vec3(0.50, 0.60, 0.90) * (pow(max(md, 0.0), 220.0) * 0.9 + pow(max(md, 0.0), 24.0) * 0.07);
  // 雲：兩層緩慢流動的低頻雜訊，靠近月亮的邊緣被照亮
  vec2 cuv = d.xz / max(d.y + 0.14, 0.06) * 0.10 + vec2(uTime * 0.003, uTime * 0.001);
  float cl = texture2D(tNoise, cuv).r * 0.65 + texture2D(tNoise, cuv * 2.1 + 0.4).g * 0.35;
  float cov = smoothstep(0.50, 0.80, cl) * smoothstep(0.0, 0.22, d.y);
  vec3 cloudC = vec3(0.012, 0.016, 0.030) + vec3(0.26, 0.32, 0.50) * pow(max(md, 0.0), 5.0) * 0.55;
  c = mix(c, cloudC, cov * 0.8);
  // 月面：亮盤 + 暗斑（畫在雲的前面，雲太厚會擋住月亮就不好看了）
  float disc = smoothstep(0.99966, 0.99976, md);
  if (disc > 0.0){
    vec3 t1 = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0))), t2 = cross(t1, uMoon);
    vec2 mp = vec2(dot(d, t1), dot(d, t2)) * 42.0;
    float mare = texture2D(tNoise, mp * 0.8 + 0.3).r;
    c = mix(c, vec3(7.5, 7.9, 8.6) * (0.72 + 0.38 * smoothstep(0.35, 0.7, mare)), disc);
  }
  gl_FragColor = vec4(c, 1.0);
}`
    });
    var m = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), mat);
    m.renderOrder = -10;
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
    geo.setAttribute('iPar', new THREE.InstancedBufferAttribute(par, 4));        // 種子, 亮度, 寬高比, -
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
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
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
  float f = 1.0 - abs(x) / (prof + 0.001) + (n2 * 0.62 + n3 * 0.38 - 0.52) * (0.55 + 1.9 * q.y);
  float heat = smoothstep(0.0, 0.5, f) * smoothstep(0.0, 0.07, q.y) * smoothstep(1.0, 0.82, q.y);
  float core = smoothstep(0.3, 1.05, f) * (1.0 - q.y * 0.75);
  vec3 c = mix(vec3(0.85, 0.10, 0.01), vec3(1.0, 0.42, 0.07), smoothstep(0.05, 0.5, core));
  c = mix(c, vec3(1.0, 0.84, 0.5), smoothstep(0.5, 0.95, core));
  gl_FragColor = vec4(c * heat * (0.5 + core) * vPar.y * 3.2, 1.0);
}`
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 5;
    scene.add(mesh);
    env.flames = { geo: geo, pos: pos, par: par, n: 0, max: max };
    env.anim.push(function (t) { mat.uniforms.uTime.value = t; });
  }
  env.flame = function (x, y, z, size, bright, seed, aspect) {
    var F = env.flames, i = F.n;
    if (i >= F.max) return;
    F.pos[i * 4] = x; F.pos[i * 4 + 1] = y; F.pos[i * 4 + 2] = z; F.pos[i * 4 + 3] = size;
    F.par[i * 4] = seed || 0; F.par[i * 4 + 1] = bright || 1; F.par[i * 4 + 2] = aspect || 0.6;
    F.n++;
  };

  /* ---------- Poly Haven 道具 ---------- */
  var sizes = {};
  /* 放一個道具：hgt = 想要的高度（公尺），依模型本身的包圍盒自動縮放；底部貼齊 y */
  function place(name, x, y, z, hgt, ry) {
    var src = SG.assets.models[name];
    if (!src) return null;
    if (!sizes[name]) {
      sizes[name] = new THREE.Box3().setFromObject(src);
      // 玻璃：three.js 只要場景裡有一個「透射」材質，就會把整個場景多畫一遍給它折射用。
      // 一小片提燈玻璃不值得這個代價，改成普通的半透明
      src.traverse(function (c) {
        var mt = c.material;
        if (mt && mt.transmission > 0) { mt.transmission = 0; mt.transparent = true; mt.opacity = 0.25; mt.depthWrite = false; c.userData.noShadow = true; }
      });
    }
    var b = sizes[name], s = hgt / Math.max(b.max.y - b.min.y, 1e-3);
    var o = src.clone(true);
    o.position.set(x, y - b.min.y * s, z); o.scale.setScalar(s); o.rotation.y = ry || 0;
    o.traverse(function (c) { if (c.isMesh) { c.castShadow = !c.userData.noShadow; c.receiveShadow = true; } });
    env.scene.add(o);
    return o;
  }
  function props() {
    // 城門的木門：依門洞寬度縮放，嵌在門洞裡
    var door = SG.assets.models.door;
    if (door) {
      var db = new THREE.Box3().setFromObject(door), dw = db.max.x - db.min.x, dh = db.max.y - db.min.y;
      place('door', 0, 0, GATE_Z + 0.25, 3.7 / dw * dh, 0);
    }
    // 城門兩側：石座上的雕像
    [-1, 1].forEach(function (s) {
      box(env.scene, stoneMat, s * 6.3, 0.55, WALL_FACE + 1.0, 1.5, 1.1, 1.5);
      place('statue', s * 6.3, 1.1, WALL_FACE + 1.0, 3.3, s * -0.3);
    });
    place('rocks', 14.0, 0, -22.6, 0.9, 2.1);
    place('rocks', -14.3, 0, -8.0, 0.7, 0.6);
    // 城門旁：寶箱與藥劑架（靠牆擺，不擋路）
    place('chest', 10.2, 0, WALL_FACE + 0.75, 0.8, -0.25);
    place('lantern', -10.4, 0, WALL_FACE + 0.6, 0.55, 0.4);
    // 火盆：露台立柱、石墩頂、城門兩側
    env.balconyFires.forEach(function (p) { place('firepit', p.x, p.y, p.z, 0.2 * env.balconyScale, 0); });
    env.torches.forEach(function (p) { place('firepit', p.x, p.y, p.z, 0.36, 0); });
    env.gateFires.forEach(function (p) { place('firepit', p.x, p.y, p.z, 0.5, 0); });
  }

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

    // 從鏡頭這一側（露台的火盆）補來的暖光，讓怪物正面不會全黑
    var fill = new THREE.DirectionalLight(0xffa868, 0.95);
    fill.position.set(2, 6, 18); fill.target.position.set(0, 0, -6);
    scene.add(fill); scene.add(fill.target);
    env.fill = fill;

    env.torchLights = [];
    // 點光源每多一盞，畫面上每個像素都要多算一次，所以數量壓到最少：
    // 兩側迴廊各一盞（放在中、後兩座石墩火盆之間，代表那兩盆火），城門兩側的火盆各一盞
    function torchLight(x, y, z, I, range, seed) {
      var L = new THREE.PointLight(0xff9a4a, I, range, 2);
      L.position.set(x, y, z);
      scene.add(L);
      env.torchLights.push({ L: L, base: I, seed: seed });
    }
    [-1, 1].forEach(function (sd, i) {
      var zs = env.torches.filter(function (p) { return p.z <= 0 && Math.sign(p.x) === sd; });
      if (!zs.length) return;
      var z = zs.reduce(function (a, p) { return a + p.z; }, 0) / zs.length;
      torchLight(sd * (Math.abs(zs[0].x) - 1.7), zs[0].y + 1.1, z, 81, 25, i * 1.7);
    });
    env.gateFires.forEach(function (p, i) { torchLight(p.x, p.y + 1.2, p.z + 0.6, 66, 16, 4 + i * 1.7); });
    // 露台上的兩座火盆（合用一盞燈）
    var L2 = new THREE.PointLight(0xff8a3a, 33, 14, 2);
    L2.position.set(0, SG.CFG.wizard.y + 1.7, 9.2);
    scene.add(L2);
    env.torchLights.push({ L: L2, base: 33, seed: 9 });

    // 施法光：跟著魔杖與光彈走（遊戲邏輯更新位置與顏色）
    env.spellLight = new THREE.PointLight(0x88bbff, 0, 9, 2);
    scene.add(env.spellLight);
    env.hitLight = new THREE.PointLight(0xffffff, 0, 8, 2);
    scene.add(env.hitLight);

    // 霧的顏色接近地平線的天色（月光下的薄霧）：遠處的塔樓會淡進夜空裡，而不是一塊死黑
    scene.fog = new THREE.FogExp2(new THREE.Color(0.020, 0.031, 0.060), 0.006);
  }

  /* ---------- 環境反射：把天空、月亮與火光烘成一張預過濾的環境貼圖 ---------- */
  function envMap(renderer, scene) {
    var es = new THREE.Scene();
    var sk = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), env.skyMat.clone());
    sk.material.uniforms = THREE.UniformsUtils.clone(env.skyMat.uniforms);
    sk.material.uniforms.tNoise.value = SG.assets.tex.noise;
    sk.material.uniforms.uMoon.value = MOON_SKY;
    sk.material.uniforms.uStars.value = 0;                    // 星點不烘進反射（模糊後只會變成雜訊）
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
    walls(court);
    backdrop(court);
    sky(court);
    props();
    env.scene = scene;
    if (SG.perf.on) {
      // 不透明的東西由近到遠畫：怪物、建築先畫，地板、遠景、天空最後補上沒被擋住的地方
      env.floor.renderOrder = 10;
      court.traverse(function (o) { if (o.renderOrder < 0) o.renderOrder = 40 - o.renderOrder; });
    }
    SG.perf.mergeStatic(court);
    flames(scene);
    lights(scene);
    envMap(renderer, scene);
    SG.worlds.init(scene, renderer, court, stone);
  };

  env.update = function (dt, t) {
    for (var i = 0; i < env.anim.length; i++) env.anim[i](t, dt);
    SG.worlds.update(dt, t);
    if (SG.worlds.current !== 'castle') {
      var fire = env.flames;
      fire.n = 0;
      SG.worlds.fire(t);
      fire.geo.instanceCount = fire.n;
      if (fire.n) fire.geo.attributes.iPos.needsUpdate = fire.geo.attributes.iPar.needsUpdate = true;
      return;
    }
    // 火光閃爍
    env.torchLights.forEach(function (o) {
      var f = 0.82 + 0.1 * Math.sin(t * 9.1 + o.seed) + 0.08 * Math.sin(t * 23.0 + o.seed * 3.1);
      o.L.intensity = o.base * f;
    });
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
