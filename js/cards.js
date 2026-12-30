/* 魔法撲克牌（貪財哥布林的死亡表演：牠從錢袋裡抽出五張牌，扇形舉在臉前，玩家一張張翻）。
 *   造型  比真的撲克牌大（預設高 0.42 公尺、寬高比 2:3），微微彎曲、圓角。全部用 Canvas 程序化畫在兩張貼圖上：
 *           牌背  深紫紅（酒紅帶紫，跟哥布林的紫金披肩同一套）的印刷底紋 + 鎏金的魔法印記（雙圓、符刻、七芒星、中間一個鑰匙孔），
 *                 鎏金的邊、磨損的角、刮痕與污漬（舊）
 *           牌面  泛黃的象牙色紙（纖維、狐斑、邊緣變深），經典的四種花色 ♠♥♦♣（黑／深紅），A、2～10、J、Q、K（數值 1～13）；
 *                 四角的小字、正中央的大字與大花色（遠遠就看得出點數）；J、Q、K 多一個華麗的鎏金框
 *           鬼牌  黑底、紫色的暗光，一張咧嘴笑的金色小丑面具（眼洞與嘴裡透出紫光，亮度有層次），上下寫著 JOKER
 *   材質  怪物材質（cmat.js：吃場景燈與角色光、輪廓光）＋自己的著色器：在貼圖上組字（四角與中央的字、花色各取一次），
 *         鎏金是金屬（會反光），每張牌都有一圈很淡的邊光（夜裡看得出輪廓），滑鼠指著的那張邊緣亮起來，翻開時一道光掃過牌面，
 *         燒掉時從一角燒成餘燼
 *
 *   SG.cards.init()                               建貼圖、模型並預熱（開場時呼叫一次最好）
 *   SG.cards.deal(n, { from, size })              發 n 張（最多 8）：從 from（錢袋口）一張張抽出來、背面朝外，之後由 fan() 排成扇形
 *   SG.cards.fan(center, quat, { spread, radius, push, gripScale })   每幀呼叫：手上的牌排成扇形。center = 扇形正中那張牌的中心；
 *                                                 設定 gripScale（0~1）時整疊牌同步貼著握點，可配合角色從袋口抽出牌組的動作。
 *                                                 quat 的 +z = 牌背朝向（朝鏡頭／玩家）、+y = 牌的上方；spread = 相鄰兩張的夾角（弧度，預設 0.27）、
 *                                                 radius = 握牌點到牌中心的距離（預設 0.34 × size/0.42）、push = 相鄰兩張往鏡頭錯開多少（預設 0.006）。彈簧般的平滑移動
 *   SG.cards.hover(i)                             滑鼠指著的那張（-1 = 沒有）：往上滑出來一點、邊緣柔和地亮起來
 *   SG.cards.hit(px, py, camera) → i | -1         邏輯螢幕座標（SG.W × SG.H）指到手上的哪一張（重疊時取最前面的）
 *   SG.cards.take(i)                              第 i 張離開扇形（停在原地），其餘的重新排開
 *   SG.cards.tug(i, k)                            捨不得放手的拉扯：第 i 張被拉出手多少（0 = 在手上、1 = 拉出來）；直接套用，不經過彈簧
 *   SG.cards.reveal(i, face, to, toQ, dur)        飛到 to（鏡頭前），翻開成 face = { rank: 1..13, suit: 0..3（♠♥♦♣） } 或 'joker'。
 *                                                 toQ 跟 fan 的 quat 同一個約定（+z 朝鏡頭）：翻完之後「牌面」朝 toQ 的 +z、牌的上方 = toQ 的 +y。
 *                                                 翻到側面的那一刻（約 0.58 × dur）噴一小撮金色火花（鬼牌是紫色），並呼叫 SG.cards.onFlip(i, face)（有設定的話）
 *   SG.cards.discard(i)                           翻開的牌飄走、燒成餘燼
 *   SG.cards.scatter(floorY, forward, edge)       手上剩下的牌全部掉下來：翻滾、飄落、平躺在 floorY 上。forward = 至少往前飛多快；
 *                                                 edge = SG.scaffold.edge（可省略）：台子範圍內躺在台面上，壓在邊緣的滑出去、翻下來，其餘掉到 floorY（地面）
 *   SG.cards.dissolve(dur)                        還看得到的牌全部燒成餘燼（預設 1.2 秒），結束時自動 hide()
 *   SG.cards.hide()                               立刻收掉
 *   SG.cards.update(dt)                           每幀呼叫（不會自己跑：要由表演的 update 叫；同一幀叫兩次只算一次）
 *   SG.cards.count / inHand()                     發了幾張／還在扇形裡的（由左到右）
 *   另外：SG.cards.grip（握牌點的世界座標，fan 之後更新）、SG.cards.pos(i, out)（第 i 張的中心）、SG.cards.state(i)
 *   SG.cards.faceK.value                          翻開給玩家看的那張（reveal）牌面受光的倍率：只乘燈光照出來的部分（表演的跟拍燈很近、整體曝光又高，
 *                                                 不壓的話牌面過曝看不清字）。翻開時掃過的光、邊光、鬼牌的紫光、燒掉的餘燼都是自發光，不受影響；
 *                                                 手上與散落在地上的牌不在跟拍燈下，維持 1 */
(function () {
  'use strict';
  var SG = window.SG, PI = Math.PI, TAU = PI * 2, rnd = Math.random, sm = SG.smooth;
  var FACE_K = { value: 0.3 };
  var C = SG.cards = { count: 0, on: false, onFlip: null, grip: new THREE.Vector3(), faceK: FACE_K };
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  var MAXC = 8, CW = 2 / 3, CR = 0.035, CPX = 512, CPY = 768;
  var CT = 0.034;                                                        // 牌的厚度（以牌高為 1；0.34 公尺的牌 ≈ 12 公釐）：一片木牌，不是紙            // 牌的寬（以牌高為 1）、圓角、貼圖上一張牌的像素
  var INK_R = SG.lin(0x9a1620), INK_K = SG.lin(0x17120e);

  /* ==================================================================== 雜訊 */
  var HT = null;                                                             // 256 × 256 的亂數表（比 sin 雜湊快很多，貼圖是逐像素算的）
  function hash(x, y) {
    if (!HT) { HT = new Float32Array(65536); var r = SG.rng(9001); for (var i = 0; i < 65536; i++) HT[i] = r(); }
    return HT[((x & 255) << 8) | (y & 255)];
  }
  function vn(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, o) { var s = 0, a = 0.5, f = 1, i; for (i = 0; i < o; i++) { s += a * vn(x * f, y * f); a *= 0.5; f *= 2.03; } return s; }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /* ==================================================================== 花色（單位方塊 -1..1，y 朝下） */
  function suitPath(g, s) {
    g.beginPath();
    if (s === 1) {                                                           // ♥
      g.moveTo(0, 0.95); g.bezierCurveTo(-0.18, 0.68, -1.0, 0.22, -1.0, -0.32); g.bezierCurveTo(-1.0, -0.88, -0.28, -1.05, 0, -0.52);
      g.bezierCurveTo(0.28, -1.05, 1.0, -0.88, 1.0, -0.32); g.bezierCurveTo(1.0, 0.22, 0.18, 0.68, 0, 0.95);
    } else if (s === 2) {                                                    // ♦
      g.moveTo(0, -1); g.quadraticCurveTo(0.3, -0.42, 0.74, 0); g.quadraticCurveTo(0.3, 0.42, 0, 1); g.quadraticCurveTo(-0.3, 0.42, -0.74, 0); g.quadraticCurveTo(-0.3, -0.42, 0, -1);
    } else if (s === 0) {                                                    // ♠
      g.moveTo(0, -1); g.bezierCurveTo(0.2, -0.72, 1.0, -0.32, 1.0, 0.16); g.bezierCurveTo(1.0, 0.62, 0.42, 0.76, 0.1, 0.42);
      g.bezierCurveTo(0.12, 0.72, 0.28, 0.93, 0.44, 1.0); g.lineTo(-0.44, 1.0); g.bezierCurveTo(-0.28, 0.93, -0.12, 0.72, -0.1, 0.42);
      g.bezierCurveTo(-0.42, 0.76, -1.0, 0.62, -1.0, 0.16); g.bezierCurveTo(-1.0, -0.32, -0.2, -0.72, 0, -1);
    } else {                                                                 // ♣
      g.moveTo(0.4, -0.5); g.arc(0, -0.5, 0.4, 0, TAU);
      g.moveTo(-0.08, 0.12); g.arc(-0.48, 0.12, 0.4, 0, TAU);
      g.moveTo(0.88, 0.12); g.arc(0.48, 0.12, 0.4, 0, TAU);
      g.moveTo(-0.16, -0.2); g.lineTo(0.16, -0.2); g.lineTo(0.2, 0.2); g.lineTo(-0.2, 0.2);
      g.moveTo(0.06, 0.3); g.bezierCurveTo(0.1, 0.7, 0.26, 0.93, 0.42, 1.0); g.lineTo(-0.42, 1.0); g.bezierCurveTo(-0.26, 0.93, -0.1, 0.7, -0.06, 0.3);
    }
  }
  var SERIF = '"Book Antiqua", "Palatino Linotype", Palatino, "Times New Roman", Georgia, serif';
  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  /* 一個字（0..12 點數、13..16 花色）畫成白色，放在 256 × 256 的格子裡 */
  function glyphCanvas(k) {
    var c = canvas(256, 256), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#fff';
    if (k < 13) {
      var t = RANKS[k], fs = 210;
      g.font = 'bold ' + fs + 'px ' + SERIF; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      var m = g.measureText(t), w = m.width, asc = m.actualBoundingBoxAscent || fs * 0.7, des = m.actualBoundingBoxDescent || 0, sx = Math.min(1, 214 / w), sy = Math.min(1, 214 / (asc + des));
      g.save(); g.translate(128, 128 + (asc - des) / 2 * sy); g.scale(sx * (t === '10' ? 1 : 1), sy); g.fillText(t, 0, 0); g.restore();
    } else {
      g.save(); g.translate(128, 128); g.scale(100, 100); suitPath(g, k - 13); g.fill(); g.restore();
    }
    return c;
  }

  /* ==================================================================== 紙、印刷、老化 */
  function age(g, x0, w, h, o) {                                            // 像素層級：明暗斑駁、纖維、狐斑、邊緣變深、角磨白
    var id = g.getImageData(x0, 0, w, h), d = id.data, x, y, sd = o.seed || 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var u = x / w, v = y / h, i = (y * w + x) * 4;
      var mo = fbm(u * 4 + sd, v * 6, 4), fi = vn(u * 70 + sd, v * 260) * 0.6 + vn(u * 260, v * 90 + sd) * 0.4, sp = hash(x + sd * 7, y);
      var ex = Math.min(x, w - 1 - x), ey = Math.min(y, h - 1 - y), e = Math.min(ex, ey), cr = Math.sqrt(Math.max(0, 60 - ex) * Math.max(0, 60 - ey)) / 60;
      var k = 1 + (mo - 0.5) * o.mottle + (fi - 0.5) * o.fibre - (sp > 0.997 ? 0.12 : 0) - Math.max(0, 1 - e / 26) * o.edge;
      var r = d[i] * k, gg = d[i + 1] * k, b = d[i + 2] * k * (1 - Math.max(0, 1 - e / 40) * o.yel);
      if (o.wear) {                                                          // 角與邊磨掉印刷，露出底下的紙
        var wr = Math.max(cr * 1.2, Math.max(0, 1 - e / 7) * 0.8) * (0.4 + 0.9 * vn(u * 30 + sd, v * 30));
        wr = cl(wr - 0.25, 0, 1) * o.wear;
        r += (190 - r) * wr; gg += (172 - gg) * wr; b += (140 - b) * wr;
      }
      var fx = vn(u * 9 + 31 + sd, v * 9);                                   // 狐斑（褐色的小點）
      if (fx > 0.78) { var f = (fx - 0.78) * 2.2 * o.fox; r -= 30 * f; gg -= 48 * f; b -= 70 * f; }
      d[i] = cl(r, 0, 255); d[i + 1] = cl(gg, 0, 255); d[i + 2] = cl(b, 0, 255);
    }
    g.putImageData(id, x0, 0);
  }
  function scratches(g, x0, w, h, n, col, rn) {
    var i; g.save(); g.lineCap = 'round';
    for (i = 0; i < n; i++) {
      var x = x0 + 20 + rn() * (w - 40), y = 20 + rn() * (h - 40), a = rn() * TAU, l = 10 + rn() * 70;
      g.strokeStyle = col; g.globalAlpha = 0.05 + 0.12 * rn(); g.lineWidth = 0.6 + rn() * 1.2;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rn() - 0.5) * 10, y + Math.sin(a) * l * 0.5 + (rn() - 0.5) * 10, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.restore();
  }
  function rrect(g, x, y, w, h, r, keep) { if (!keep) g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function goldGrad(g, x0, y0, x1, y1) {
    var gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, '#f4dc8e'); gr.addColorStop(0.35, '#c99a3e'); gr.addColorStop(0.55, '#f0d27c'); gr.addColorStop(0.8, '#9a6e26'); gr.addColorStop(1, '#d8b35c');
    return gr;
  }

  /* ---------- 牌背：mode = 'col'（彩色）/ 'gold'（鎏金遮罩）/ 'glow'（印記的光） ---------- */
  function drawBack(g, x0, mode) {
    var W = CPX, H = CPY, cx = x0 + W / 2, cy = H / 2, rn = SG.rng(77), i, k;
    var col = mode === 'col', gold = col ? null : '#fff';
    g.save();
    if (col) {
      var rg = g.createRadialGradient(cx, cy, 30, cx, cy, 470); rg.addColorStop(0, '#521640'); rg.addColorStop(0.6, '#3a0d2e'); rg.addColorStop(1, '#22071a');
      g.fillStyle = rg; g.fillRect(x0, 0, W, H);
      // 印刷的錦緞底紋：交錯的四瓣花與菱形
      g.save(); rrect(g, x0 + 30, 30, W - 60, H - 60, 14); g.clip();
      for (k = 0; k < 2; k++) for (var yy = 24; yy < H; yy += 48) for (var xx = x0 + 8 + (Math.floor(yy / 48) % 2) * 24; xx < x0 + W; xx += 48) {
        g.globalAlpha = k ? 0.32 : 0.5; g.fillStyle = k ? '#26081d' : '#64204f';
        if (k === 0) { for (i = 0; i < 4; i++) { var a = i * PI / 2 + PI / 4; g.beginPath(); g.ellipse(xx + Math.cos(a) * 6, yy + Math.sin(a) * 6, 6.5, 3.2, a, 0, TAU); g.fill(); } }
        else { g.beginPath(); g.moveTo(xx + 24, yy - 9); g.lineTo(xx + 30, yy); g.lineTo(xx + 24, yy + 9); g.lineTo(xx + 18, yy); g.closePath(); g.fill(); }
      }
      g.globalAlpha = 0.18; g.strokeStyle = '#1a0614'; g.lineWidth = 1;
      for (i = -H; i < W + H; i += 12) { g.beginPath(); g.moveTo(x0 + i, 0); g.lineTo(x0 + i + H, H); g.stroke(); g.beginPath(); g.moveTo(x0 + i, H); g.lineTo(x0 + i + H, 0); g.stroke(); }
      g.restore(); g.globalAlpha = 1;
    } else { g.fillStyle = '#000'; g.fillRect(x0, 0, W, H); }
    function gs(w) { g.strokeStyle = col ? goldGrad(g, x0, 0, x0 + W, H) : gold; g.lineWidth = w; }
    if (mode !== 'glow') {
      // 鎏金的邊、內框兩道線、四角的捲草
      g.save(); rrect(g, x0, 0, W, H, 18); rrect(g, x0 + 13, 13, W - 26, H - 26, 10, true); g.fillStyle = col ? goldGrad(g, x0, 0, x0 + W, H) : gold; g.fill('evenodd'); g.restore();
      if (col) { g.strokeStyle = 'rgba(40,10,25,0.85)'; g.lineWidth = 2; rrect(g, x0 + 15, 15, W - 30, H - 30, 9); g.stroke(); }
      gs(2.6); rrect(g, x0 + 28, 28, W - 56, H - 56, 12); g.stroke();
      gs(1.2); rrect(g, x0 + 36, 36, W - 72, H - 72, 9); g.stroke();
      for (k = 0; k < 4; k++) {
        var qx = k & 1 ? x0 + W - 36 : x0 + 36, qy = k & 2 ? H - 36 : 36, sx = k & 1 ? -1 : 1, sy = k & 2 ? -1 : 1;
        gs(2); g.beginPath(); g.moveTo(qx, qy + sy * 46); g.quadraticCurveTo(qx + sx * 8, qy + sy * 8, qx + sx * 46, qy); g.stroke();
        g.beginPath(); g.arc(qx + sx * 20, qy + sy * 20, 9, 0, TAU); g.stroke();
        g.fillStyle = col ? '#e6c36a' : gold; g.beginPath(); g.arc(qx + sx * 20, qy + sy * 20, 3.2, 0, TAU); g.fill();
      }
    }
    // 印記：雙圓、圓之間的符刻、七芒星、內圓、鑰匙孔
    g.save(); g.translate(cx, cy);
    gs(3.2); g.beginPath(); g.arc(0, 0, 150, 0, TAU); g.stroke();
    gs(1.5); g.beginPath(); g.arc(0, 0, 137, 0, TAU); g.stroke();
    for (i = 0; i < 36; i++) {
      var an = i / 36 * TAU, r0 = 139.5, r1 = 148, ca = Math.cos(an), sa = Math.sin(an), t = rn();
      gs(1.6); g.beginPath();
      if (t < 0.4) { g.moveTo(ca * r0, sa * r0); g.lineTo(ca * r1, sa * r1); }
      else if (t < 0.7) { g.moveTo(ca * r0, sa * r0); g.lineTo(Math.cos(an + 0.03) * r1, Math.sin(an + 0.03) * r1); g.lineTo(Math.cos(an + 0.06) * r0, Math.sin(an + 0.06) * r0); }
      else { g.arc(ca * 144, sa * 144, 2.2, 0, TAU); }
      g.stroke();
    }
    var P7 = []; for (i = 0; i < 7; i++) { var a7 = -PI / 2 + i / 7 * TAU; P7.push([Math.cos(a7) * 128, Math.sin(a7) * 128]); }
    gs(2.6); g.beginPath(); for (i = 0; i <= 7; i++) { var p = P7[(i * 3) % 7]; if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke();
    gs(1.2); g.beginPath(); for (i = 0; i <= 7; i++) { var p2 = P7[(i * 2) % 7]; if (i) g.lineTo(p2[0] * 0.62, p2[1] * 0.62); else g.moveTo(p2[0] * 0.62, p2[1] * 0.62); } g.stroke();
    gs(2.2); g.beginPath(); g.arc(0, 0, 56, 0, TAU); g.stroke();
    g.fillStyle = col ? '#d8b256' : gold;
    for (i = 0; i < 7; i++) { g.beginPath(); g.arc(P7[i][0], P7[i][1], 4.5, 0, TAU); g.fill(); }
    g.beginPath(); g.arc(0, -10, 17, 0, TAU); g.moveTo(-8, -2); g.lineTo(8, -2); g.lineTo(14, 34); g.lineTo(-14, 34); g.closePath(); g.fill();
    if (col) { g.fillStyle = '#1c0614'; g.beginPath(); g.arc(0, -10, 7, 0, TAU); g.moveTo(-3, -6); g.lineTo(3, -6); g.lineTo(6, 24); g.lineTo(-6, 24); g.closePath(); g.fill(); }
    for (i = 0; i < 4; i++) { var a4 = i * PI / 2; g.save(); g.rotate(a4); g.beginPath(); g.moveTo(0, -172); g.lineTo(7, -160); g.lineTo(0, -148 - 6); g.lineTo(-7, -160); g.closePath(); g.fill(); g.restore(); }
    g.restore();
    g.restore();
  }

  /* ---------- 鬼牌：mode = 'col' / 'gold' / 'core'（眼洞與嘴裡的光）/ 'halo'（面具後面的暗光） ---------- */
  function drawJoker(g, x0, mode) {
    var W = CPX, H = CPY, col = mode === 'col', wh = '#fff', i;
    g.save(); g.translate(x0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    if (col) {
      var rg = g.createRadialGradient(256, 350, 20, 256, 350, 420); rg.addColorStop(0, '#2e1448'); rg.addColorStop(0.45, '#170b24'); rg.addColorStop(1, '#09070c');
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }
    if (mode === 'halo') {
      g.filter = 'blur(26px)'; g.fillStyle = wh; g.beginPath(); g.ellipse(256, 340, 170, 190, 0, 0, TAU); g.fill();
      g.filter = 'blur(10px)'; g.globalAlpha = 0.8; eyes(); mouth(); g.globalAlpha = 1; g.filter = 'none';
      g.restore(); return;
    }
    var GOLD = col ? goldGrad(g, 100, 180, 420, 600) : wh;
    function eyes() {
      g.beginPath();
      g.moveTo(146, 334); g.quadraticCurveTo(196, 306, 242, 360); g.quadraticCurveTo(188, 376, 146, 334);
      g.moveTo(366, 334); g.quadraticCurveTo(316, 306, 270, 360); g.quadraticCurveTo(324, 376, 366, 334);
      g.fill();
    }
    function mouth() {
      g.beginPath(); g.moveTo(132, 418); g.quadraticCurveTo(256, 560, 380, 418); g.quadraticCurveTo(256, 482, 132, 418); g.fill();
    }
    if (mode === 'core') { g.fillStyle = wh; eyes(); mouth(); g.fillStyle = '#000'; teeth(); g.restore(); return; }
    function teeth() {
      g.beginPath();
      for (i = 0; i < 9; i++) {                                                // 上排往下、下排往上的尖牙
        var t0 = 0.12 + i * 0.085, t1 = t0 + 0.085, xa = 132 + 248 * t0, xb = 132 + 248 * t1, ya = 418 + 64 * (1 - Math.pow(2 * t0 - 1, 2)) * 0.98, yb = 418 + 64 * (1 - Math.pow(2 * t1 - 1, 2)) * 0.98;
        g.moveTo(xa, ya); g.lineTo(xb, yb); g.lineTo((xa + xb) / 2, (ya + yb) / 2 + 20);
        var la = 418 + 142 * (1 - Math.pow(2 * t0 - 1, 2)) * 0.5, lb = 418 + 142 * (1 - Math.pow(2 * t1 - 1, 2)) * 0.5;
        if (i > 0 && i < 8) { g.moveTo(xa + 4, la); g.lineTo(xb - 4, lb); g.lineTo((xa + xb) / 2, (la + lb) / 2 - 16); }
      }
      g.fill();
    }
    // 邊框（細的鎏金雙線）與角落的直寫 JOKER
    g.strokeStyle = GOLD; g.lineWidth = 2.4; rrect(g, 16, 16, W - 32, H - 32, 12); g.stroke();
    g.lineWidth = 1; rrect(g, 23, 23, W - 46, H - 46, 9); g.stroke();
    g.fillStyle = GOLD; g.font = 'bold 30px ' + SERIF; g.textAlign = 'center'; g.textBaseline = 'middle';
    'JOKER'.split('').forEach(function (ch, k) { g.fillText(ch, 46, 64 + k * 32); });
    g.save(); g.translate(W, H); g.rotate(PI); 'JOKER'.split('').forEach(function (ch, k) { g.fillText(ch, 46, 64 + k * 32); }); g.restore();
    // 小丑帽：三個垂下來的角，尖端掛著鈴鐺
    var hats = [[[134, 268], [52, 236], [48, 112], [126, 150], [222, 252]], [[200, 252], [212, 140], [256, 56], [300, 140], [312, 252]], [[378, 268], [460, 236], [464, 112], [386, 150], [290, 252]]];
    hats.forEach(function (h) {
      g.beginPath(); g.moveTo(h[0][0], h[0][1]); g.quadraticCurveTo(h[1][0], h[1][1], h[2][0], h[2][1]); g.quadraticCurveTo(h[3][0], h[3][1], h[4][0], h[4][1]); g.closePath();
      if (col) { var hg = g.createLinearGradient(h[2][0], h[2][1], 256, 260); hg.addColorStop(0, '#4a1c66'); hg.addColorStop(1, '#1e0b2c'); g.fillStyle = hg; g.fill(); }
      g.strokeStyle = GOLD; g.lineWidth = 3; g.stroke();
      g.fillStyle = GOLD; g.beginPath(); g.arc(h[2][0], h[2][1] - 4, 15, 0, TAU); g.fill();
      if (col) { g.strokeStyle = '#3a2408'; g.lineWidth = 2; g.beginPath(); g.moveTo(h[2][0] - 9, h[2][1]); g.lineTo(h[2][0] + 9, h[2][1]); g.stroke(); }
    });
    // 帽沿的帶子
    g.beginPath(); g.moveTo(112, 282); g.quadraticCurveTo(256, 228, 400, 282); g.lineTo(398, 300); g.quadraticCurveTo(256, 248, 114, 300); g.closePath();
    g.fillStyle = GOLD; g.fill();
    // 面具
    g.beginPath(); g.moveTo(256, 268); g.bezierCurveTo(352, 262, 410, 300, 404, 366); g.bezierCurveTo(398, 438, 330, 506, 256, 566); g.bezierCurveTo(182, 506, 114, 438, 108, 366); g.bezierCurveTo(102, 300, 160, 262, 256, 268); g.closePath();
    g.fillStyle = GOLD; g.fill();
    if (col) {
      g.strokeStyle = '#4a300c'; g.lineWidth = 3; g.stroke();
      // 刻出來的線：上挑的眉、顴骨的漩渦、鼻樑
      g.strokeStyle = 'rgba(70,42,10,0.85)'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(136, 318); g.quadraticCurveTo(190, 286, 246, 336); g.moveTo(376, 318); g.quadraticCurveTo(322, 286, 266, 336); g.stroke();
      g.lineWidth = 2.5;
      [[150, 420, 1], [362, 420, -1]].forEach(function (c) { g.beginPath(); for (i = 0; i < 40; i++) { var a = i / 40 * TAU * 1.6, r = 4 + i * 0.55; g.lineTo(c[0] + Math.cos(a) * r * c[2], c[1] + Math.sin(a) * r); } g.stroke(); });
      g.beginPath(); g.moveTo(256, 352); g.quadraticCurveTo(250, 392, 240, 402); g.quadraticCurveTo(256, 410, 272, 402); g.stroke();
      // 眼洞與嘴：黑，牙齒是舊象牙色
      g.fillStyle = '#060308'; eyes(); mouth();
      g.fillStyle = '#d9c79a'; teeth();
      g.fillStyle = '#8d5cff'; g.globalAlpha = 0.85; g.beginPath(); g.arc(200, 344, 6, 0, TAU); g.arc(312, 344, 6, 0, TAU); g.fill(); g.globalAlpha = 1;
    } else { g.fillStyle = '#000'; eyes(); mouth(); g.fillStyle = wh; teeth(); }
    // 底下的大字
    g.font = 'bold 66px ' + SERIF; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    var word = 'JOKER', sp = 62, x = 256 - sp * 2;
    for (i = 0; i < 5; i++) {
      if (col) { g.lineWidth = 5; g.strokeStyle = '#1a0d04'; g.strokeText(word[i], x + i * sp, 668); }
      g.fillStyle = GOLD; g.fillText(word[i], x + i * sp, 668);
    }
    g.restore();
  }

  /* ---------- 牌面的紙（所有數字牌共用）：泛黃的象牙色、纖維、淡淡的印刷邊線 ---------- */
  function drawPaper(g, x0) {
    var W = CPX, H = CPY;
    g.save(); g.translate(x0, 0);
    var rg = g.createRadialGradient(256, 384, 80, 256, 384, 520); rg.addColorStop(0, '#f1e6c9'); rg.addColorStop(0.7, '#e8d9b4'); rg.addColorStop(1, '#d6c093');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(110,80,40,0.35)'; g.lineWidth = 1.5; rrect(g, 18, 18, W - 36, H - 36, 12); g.stroke();
    g.lineWidth = 0.8; rrect(g, 23, 23, W - 46, H - 46, 9); g.stroke();
    g.restore();
  }
  /* ---------- 人頭牌的框（遮罩）：mode = 'ink'（花色的墨：細的斜紋網底）/ 'gold'（鎏金的框與角飾）/ 'dark'（深色的描邊） ---------- */
  function drawFrame(g, x0, mode) {
    var W = CPX, H = CPY, i, wh = '#fff';
    g.save(); g.translate(x0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    var L = 100, R = 412, T = 40, B = 728;
    if (mode === 'ink') {
      g.save(); rrect(g, L + 12, T + 12, R - L - 24, B - T - 24, 14); g.clip();
      g.strokeStyle = wh; g.globalAlpha = 0.22; g.lineWidth = 1.4;
      for (i = -800; i < 800; i += 9) { g.beginPath(); g.moveTo(L + i, T); g.lineTo(L + i + 700, T + 700); g.stroke(); }
      g.globalAlpha = 1; g.restore();
      g.lineWidth = 2; g.strokeStyle = wh; rrect(g, L + 20, T + 20, R - L - 40, B - T - 40, 10); g.stroke();
    } else if (mode === 'gold') {
      g.strokeStyle = wh; g.lineWidth = 4; rrect(g, L, T, R - L, B - T, 16); g.stroke();
      g.lineWidth = 1.6; rrect(g, L + 9, T + 9, R - L - 18, B - T - 18, 12); g.stroke();
      g.fillStyle = wh;
      [[L + 9, T + 9], [R - 9, T + 9], [L + 9, B - 9], [R - 9, B - 9]].forEach(function (p) {
        g.beginPath(); g.arc(p[0], p[1], 13, 0, TAU); g.fill();
      });
      [[256, T], [256, B]].forEach(function (p, k) {
        var s = k ? -1 : 1;
        g.beginPath(); g.moveTo(p[0], p[1] + s * 2); g.lineTo(p[0] + 26, p[1] + s * 18); g.lineTo(p[0], p[1] + s * 34); g.lineTo(p[0] - 26, p[1] + s * 18); g.closePath(); g.fill();
        g.lineWidth = 3; g.strokeStyle = wh;
        g.beginPath(); g.moveTo(p[0] - 30, p[1] + s * 18); g.quadraticCurveTo(p[0] - 70, p[1] + s * 40, p[0] - 100, p[1] + s * 14); g.moveTo(p[0] + 30, p[1] + s * 18); g.quadraticCurveTo(p[0] + 70, p[1] + s * 40, p[0] + 100, p[1] + s * 14); g.stroke();
      });
      for (i = 0; i < 2; i++) { var yy = i ? 420 : 344; g.lineWidth = 1.4; g.beginPath(); g.moveTo(L + 30, yy + (i ? 0 : 0)); g.lineTo(L + 52, yy); g.moveTo(R - 52, yy); g.lineTo(R - 30, yy); g.stroke(); }
    } else {
      g.strokeStyle = wh; g.lineWidth = 1.2; rrect(g, L - 3, T - 3, R - L + 6, B - T + 6, 18); g.stroke();
      rrect(g, L + 3, T + 3, R - L - 6, B - T - 6, 14); g.stroke();
    }
    g.restore();
  }

  /* ---------- 組成兩張貼圖 ---------- */
  var tCol, tMsk;
  function buildAtlas() {
    var A = canvas(3 * CPX, CPY), ga = A.getContext('2d', { willReadFrequently: true }), M = canvas(4 * CPX, CPY), gm = M.getContext('2d', { willReadFrequently: true }), rn = SG.rng(4242), i, t0 = performance.now();
    drawBack(ga, 0, 'col');
    age(ga, 0, CPX, CPY, { mottle: 0.22, fibre: 0.1, edge: 0.25, yel: 0.05, wear: 1, fox: 0.4, seed: 3.1 });
    scratches(ga, 0, CPX, CPY, 70, '#d9b8c8', rn);
    drawJoker(ga, CPX, 'col');
    age(ga, CPX, CPX, CPY, { mottle: 0.25, fibre: 0.08, edge: 0.2, yel: 0, wear: 0.5, fox: 0.2, seed: 7.7 });
    scratches(ga, CPX, CPX, CPY, 40, '#a08a70', rn);
    drawPaper(ga, 2 * CPX);
    age(ga, 2 * CPX, CPX, CPY, { mottle: 0.12, fibre: 0.07, edge: 0.18, yel: 0.18, wear: 0, fox: 1, seed: 1.9 });
    scratches(ga, 2 * CPX, CPX, CPY, 25, '#b9a57e', rn);
    // 遮罩：每個區域的 R、G、B 各畫一張，再合起來
    function region(x0, draws) {
      var out = gm.getImageData(x0, 0, CPX, CPY), d = out.data, c, k, j;
      for (k = 0; k < 3; k++) {
        if (!draws[k]) continue;
        c = canvas(CPX, CPY); var g = c.getContext('2d'); draws[k](g);
        var s = g.getImageData(0, 0, CPX, CPY).data;
        for (j = 0; j < d.length; j += 4) d[j + k] = s[j];
      }
      for (j = 3; j < d.length; j += 4) d[j] = 255;
      gm.putImageData(out, x0, 0);
    }
    gm.fillStyle = '#000'; gm.fillRect(0, 0, 4 * CPX, CPY);
    region(0, [function (g) { drawFrame(g, 0, 'ink'); }, function (g) { drawFrame(g, 0, 'gold'); }, function (g) { drawFrame(g, 0, 'dark'); }]);
    region(CPX, [function (g) { drawBack(g, 0, 'gold'); }, function (g) { var t = canvas(CPX, CPY); drawBack(t.getContext('2d'), 0, 'glow'); g.filter = 'blur(9px)'; g.drawImage(t, 0, 0); g.filter = 'none'; }, null]);
    region(2 * CPX, [function (g) { drawJoker(g, 0, 'gold'); }, function (g) { drawJoker(g, 0, 'core'); }, function (g) { drawJoker(g, 0, 'halo'); }]);
    // 字：每格 256 × 256 放三個（R、G、B）
    var gd = gm.getImageData(3 * CPX, 0, CPX, CPY), d = gd.data;
    for (i = 0; i < 17; i++) {
      var cell = Math.floor(i / 3), ch = i % 3, ox = (cell % 2) * 256, oy = Math.floor(cell / 2) * 256, s = glyphCanvas(i).getContext('2d').getImageData(0, 0, 256, 256).data, x, y;
      for (y = 0; y < 256; y++) for (x = 0; x < 256; x++) d[((oy + y) * CPX + ox + x) * 4 + ch] = s[(y * 256 + x) * 4];
    }
    for (i = 3; i < d.length; i += 4) d[i] = 255;
    gm.putImageData(gd, 3 * CPX, 0);
    C.prof = { atlas: Math.round(performance.now() - t0) };
    tCol = new THREE.CanvasTexture(A); tCol.encoding = THREE.sRGBEncoding; tCol.anisotropy = 8; tCol.minFilter = THREE.LinearMipmapLinearFilter;
    tMsk = new THREE.CanvasTexture(M); tMsk.encoding = THREE.LinearEncoding; tMsk.anisotropy = 8; tMsk.minFilter = THREE.LinearMipmapLinearFilter;
    C.atlas = { col: A, msk: M };
  }
  /* 字 i 在遮罩貼圖上的格子（uv：左下角、寬高）與頻道 */
  function glyphCell(i, out, ch) {
    var cell = Math.floor(i / 3), ox = 3 * CPX + (cell % 2) * 256, oy = Math.floor(cell / 2) * 256;
    out.set(ox / (4 * CPX), 1 - (oy + 256) / CPY, 256 / (4 * CPX), 256 / CPY);
    ch.set(i % 3 === 0 ? 1 : 0, i % 3 === 1 ? 1 : 0, i % 3 === 2 ? 1 : 0);
  }

  /* ==================================================================== 著色器 */
  var F_H = `
uniform sampler2D tCol;
uniform sampler2D tMsk;
uniform vec4 uCard;          // 點數 1..13、花色 0..3、種類（0 數字、1 人頭、2 鬼牌）、亂數
uniform vec4 uCs;            // 指著的邊光、鬼牌的紫光、燒掉的進度、翻開時掃過的光
uniform vec4 uGR;            // 點數字的格子（uv：左下、寬高）
uniform vec4 uGS;            // 花色的格子
uniform vec3 uCR;
uniform vec3 uCS;
uniform vec3 uInk;
uniform vec4 uBurn;          // 從哪一角燒起（牌的 uv）、亂數
uniform float uFaceK;        // 牌面受光的倍率（翻開的那張 = SG.cards.faceK，其餘 1）
varying float vEdge;          // 1 = 木牌的側邊
vec3 cE = vec3(0.0);
float cGold = 0.0, cBurn = 1.0, cFace = 0.0;
// 木紋：沿著牌的長邊拉長的雜訊，再疊一層被雜訊扭過的細條紋（年輪）
#define woodG(p, s) woodK((p), texture2D(uNoiseT, vec2((p).x * 0.42 + (s), (p).y * 0.05 + (s) * 0.3)).r)
float woodK(vec2 p, float n) {
  float r = sin(p.x * 64.0 + n * 11.0) * 0.5 + 0.5;
  return mix(n, r * r, 0.5);
}
float gly(vec4 cell, vec3 ch, vec2 cu, vec4 bx) {
  vec2 g = (cu - bx.xy) / (bx.zw - bx.xy);
  float inb = step(0.0, g.x) * step(g.x, 1.0) * step(0.0, g.y) * step(g.y, 1.0);
  g = clamp(g, 0.0, 1.0);
  return dot(texture2D(tMsk, cell.xy + g * cell.zw).rgb, ch) * inb;
}
`;
  var F_C = `
{
  vec2 cu = vRest.xy * vec2(1.0 / CWF, 1.0) + 0.5;
  vec2 qq = abs(cu - 0.5) * vec2(CWF, 1.0) - (vec2(CWF * 0.5, 0.5) - CRF);
  float sdv = length(max(qq, 0.0)) + min(max(qq.x, qq.y), 0.0) - CRF;      // 到牌邊的有號距離（以牌高為 1）
  if (sdv > 0.0) discard;
  float edge = -sdv;
  if (uCs.z > 0.0) {
    float n = texture2D(uNoiseT, cu * 0.7 + uBurn.z).r * 0.6 + texture2D(uNoiseT, cu * 2.3 - uBurn.z).g * 0.4;
    cBurn = length((cu - uBurn.xy) * vec2(CWF, 1.0)) * 1.1 + (n - 0.5) * 0.4 - (uCs.z * 1.75 - 0.2);
    if (cBurn < 0.0) discard;
  }
  bool face = !gl_FrontFacing;
  cFace = face ? 1.0 : 0.0;
  vec2 c2 = clamp(vec2(face ? 1.0 - cu.x : cu.x, cu.y), 0.003, 0.997);
  vec3 col;
  float rough = 0.36;
  if (!face) {
    col = texture2D(tCol, vec2(c2.x / 3.0, c2.y)).rgb;
    col *= 0.7 + 0.6 * woodG(c2, uCard.w);                               // 牌背：上了色的木頭，木紋從印的花紋底下透出來
    vec3 m = texture2D(tMsk, vec2((1.0 + c2.x) * 0.25, c2.y)).rgb;
    cGold = m.r;
    cE += vec3(1.25, 0.78, 0.26) * m.g * (0.05 + 0.02 * sin(uTime * 2.1 + uCard.w * 6.0));
  } else if (uCard.z > 1.5) {
    col = texture2D(tCol, vec2((1.0 + c2.x) / 3.0, c2.y)).rgb;
    vec3 m = texture2D(tMsk, vec2((2.0 + c2.x) * 0.25, c2.y)).rgb;
    cGold = m.r;
    float pl = 0.82 + 0.18 * sin(uTime * 3.1) + 0.08 * sin(uTime * 8.3);
    // 眼洞與嘴裡的紫光（核心亮）＋面具後面往外淡掉的暗光（不蓋在金面具上）
    cE += (vec3(0.95, 0.22, 2.3) * m.g * (1.0 - cGold) * 1.5 + vec3(0.36, 0.07, 0.85) * m.b * m.b * (1.0 - cGold) * 0.7) * uCs.y * pl;
  } else {
    col = texture2D(tCol, vec2((2.0 + c2.x) / 3.0, c2.y)).rgb;
    col *= vec3(1.0, 0.94, 0.84) * (0.86 + 0.24 * woodG(c2, uCard.w + 0.37));   // 牌面：淺色的楓木，墨畫在木頭上
    rough = 0.5;
    float wear = 0.84 + 0.16 * texture2D(uNoiseT, c2 * 3.1 + uCard.w).r;    // 印刷的墨色不太均勻
    if (uCard.z > 0.5) {
      vec3 f = texture2D(tMsk, vec2(c2.x * 0.25, c2.y)).rgb;
      col = mix(col, uInk, f.r * 0.8 * wear);
      col = mix(col, vec3(0.012, 0.009, 0.007), f.b * 0.85);
      cGold = f.g;
      col = mix(col, vec3(0.62, 0.42, 0.13), cGold);
    }
    vec2 c3 = 1.0 - c2;
    float g = gly(uGR, uCR, c2, vec4(0.03, 0.872, 0.176, 0.97));
    g = max(g, gly(uGS, uCS, c2, vec4(0.045, 0.795, 0.16, 0.872)));
    g = max(g, gly(uGR, uCR, c3, vec4(0.03, 0.872, 0.176, 0.97)));
    g = max(g, gly(uGS, uCS, c3, vec4(0.045, 0.795, 0.16, 0.872)));
    g = max(g, gly(uGR, uCR, c2, vec4(0.255, 0.45, 0.745, 0.777)));
    g = max(g, gly(uGS, uCS, c2, vec4(0.31, 0.15, 0.69, 0.403)));
    col = mix(col, uInk, g * 0.95 * wear);
    cGold *= 1.0 - g;
    rough = mix(rough, 0.3, g);
  }
  if (vEdge > 0.5) {                                                       // 側邊：木頭的切面
    float wg = woodG(vec2(cu.x * 2.0 + cu.y * 2.0, vRest.z * 30.0), uCard.w + 0.71);
    col = mix(vec3(0.36, 0.21, 0.09), vec3(0.72, 0.5, 0.26), wg);          // 蜂蜜色的木頭切面：跟深色的牌背分得開
    cGold = 0.0; cE = vec3(0.0); rough = 0.55; cFace = 0.0;
  }
  diffuseColor.rgb = col;
  gRough = mix(rough, 0.3, cGold) - vM.x;
  // 很淡的一圈邊光（夜裡看得出牌的輪廓）、滑鼠指著時亮起來的邊（亮度由邊往內淡）
  cE += vec3(0.55, 0.42, 0.25) * exp(-edge / 0.008) * 0.1;
  cE += vec3(1.8, 1.15, 0.42) * uCs.x * (exp(-edge / 0.006) * 0.85 + exp(-edge / 0.035) * 0.22);
  // 翻開時一道光從左下掃到右上
  if (uCs.w > 0.0) { float sw = (c2.x * 0.55 + c2.y * 0.85) - (1.7 - uCs.w * 2.0); cE += vec3(1.0, 0.86, 0.6) * exp(-sw * sw * 70.0) * 0.85 * min(1.0, (1.0 - uCs.w) * 4.0); }
  // 燒：焦黑的邊、餘燼
  if (uCs.z > 0.0) {
    diffuseColor.rgb *= smoothstep(0.0, 0.09, cBurn) * 0.9 + 0.1;
    cE += vec3(2.6, 0.75, 0.16) * (smoothstep(0.03, 0.0, cBurn) * 2.6 + smoothstep(0.09, 0.0, cBurn) * 0.35);
  }
}
`;
  /* 陰影：一樣切掉圓角、一樣燒掉 */
  function makeDepth(U) {
    var d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    d.customProgramCacheKey = function () { return 'cards-depth'; };
    d.onBeforeCompile = function (sh) {
      sh.uniforms.uCs = U.uCs; sh.uniforms.uBurn = U.uBurn; sh.uniforms.uNoiseT = SG.cmat.charLight().uNoiseT;
      sh.vertexShader = patch(sh.vertexShader, '#include <common>', '#include <common>\nvarying vec2 vCu;', 'd-common')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCu = position.xy * vec2(1.0 / CWF, 1.0) + 0.5;'.replace(/CWF/g, CW.toFixed(6)));
      sh.fragmentShader = patch(sh.fragmentShader, '#include <common>', '#include <common>\nvarying vec2 vCu;\nuniform vec4 uCs;\nuniform vec4 uBurn;\nuniform sampler2D uNoiseT;', 'd-common')
        .replace('#include <clipping_planes_fragment>', ('#include <clipping_planes_fragment>\n{ vec2 cu = vCu; vec2 qq = abs(cu - 0.5) * vec2(CWF, 1.0) - (vec2(CWF * 0.5, 0.5) - CRF);\n' +
          '  if (length(max(qq, 0.0)) + min(max(qq.x, qq.y), 0.0) - CRF > 0.0) discard;\n' +
          '  if (uCs.z > 0.0) { float n = texture2D(uNoiseT, cu * 0.7 + uBurn.z).r * 0.6 + texture2D(uNoiseT, cu * 2.3 - uBurn.z).g * 0.4;\n' +
          '    if (length((cu - uBurn.xy) * vec2(CWF, 1.0)) * 1.1 + (n - 0.5) * 0.4 - (uCs.z * 1.75 - 0.2) < 0.0) discard; } }').replace(/CWF/g, CW.toFixed(6)).replace(/CRF/g, CR.toFixed(4)));
    };
    return d;
  }
  function patch(src, a, b, name) { if (src.indexOf(a) < 0) console.warn('cards: shader anchor not found: ' + name); return src.replace(a, b); }
  function makeMat() {
    var m = SG.cmat.make({ side: THREE.DoubleSide, rim: [0.09, 0.08, 0.07, 2.4], charLight: 1 }), base = m.onBeforeCompile, u = m.userData.u;
    var U = { tCol: { value: tCol }, tMsk: { value: tMsk }, uCard: { value: new THREE.Vector4(1, 0, 0, 0) }, uCs: { value: new THREE.Vector4() }, uGR: { value: new THREE.Vector4() }, uGS: { value: new THREE.Vector4() },
      uCR: { value: new THREE.Vector3(1, 0, 0) }, uCS: { value: new THREE.Vector3(1, 0, 0) }, uInk: { value: new THREE.Vector3().fromArray(INK_K) }, uBurn: { value: new THREE.Vector4(0, 0, 0, 0) }, uFaceK: { value: 1 } };
    m.userData.c = U;
    m.customProgramCacheKey = function () { return 'cards'; };
    m.onBeforeCompile = function (sh) {
      base(sh);
      for (var k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = patch(sh.vertexShader, '#include <common>', '#include <common>\nattribute float aEdge;\nvarying float vEdge;', 'v-common').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge;');
      var f = sh.fragmentShader;
      f = patch(f, '#include <common>', '#include <common>\n' + F_H, 'f-common');
      f = patch(f, 'diffuseColor.rgb *= gTone;', 'diffuseColor.rgb *= gTone;\n' + F_C.replace(/CWF/g, CW.toFixed(6)).replace(/CRF/g, CR.toFixed(4)), 'f-color');
      f = patch(f, 'float metalnessFactor = vM.y * (1.0 - uStone);', 'float metalnessFactor = max(vM.y, cGold * 0.85);', 'f-metal');
      f = patch(f, 'totalEmissiveRadiance += vColor.rgb * vM.z * (1.0 - uStone);', 'totalEmissiveRadiance += cE + vec3(0.9, 0.62, 0.2) * cGold * 0.03;', 'f-emis');
      f = patch(f, 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', 'vec3 outgoingLight = (totalDiffuse + totalSpecular) * mix(1.0, uFaceK, cFace) + totalEmissiveRadiance;', 'f-face');
      sh.fragmentShader = f;
    };
    return m;
  }
  /* 牌：一片微微彎的木牌（中間往牌背那一側拱起一點），有厚度。
   *   +z 那面 = 牌背、−z 那面 = 牌面：兩面同樣的繞向，從 −z 看是背面三角形，著色器用 gl_FrontFacing 分辨（跟原本的單片一樣）。
   *   側邊：沿著圓角矩形的外框（往內縮一點點，著色器的圓角裁切不會切到它）圍一圈，aEdge = 1，著色器畫成木頭的切面。 */
  function cardGeo() {
    var SX = 8, SY = 12, pos = [], idx = [], edg = [], i, j, k, x, y, b0;
    function bow(x) { var u = x / (CW / 2); return 0.012 * (1 - u * u); }
    for (k = 0; k < 2; k++) {
      b0 = pos.length / 3;
      for (j = 0; j <= SY; j++) for (i = 0; i <= SX; i++) {
        x = (i / SX - 0.5) * CW; y = 0.5 - j / SY;
        pos.push(x, y, bow(x) + (k ? -CT / 2 : CT / 2)); edg.push(0);
      }
      for (j = 0; j < SY; j++) for (i = 0; i < SX; i++) {
        var a = b0 + j * (SX + 1) + i, bb = a + SX + 1;
        idx.push(a, bb, a + 1, bb, bb + 1, a + 1);
      }
    }
    // 側邊：外框逆時針走一圈（從 +z 看），每一點上下兩個頂點；三角形朝外
    var ol = [], hw = CW / 2 - 0.002, hh = 0.5 - 0.002, r = CR, NC = 6, cx = [hw - r, -(hw - r), -(hw - r), hw - r], cy = [hh - r, hh - r, -(hh - r), -(hh - r)];
    for (k = 0; k < 4; k++) for (j = 0; j <= NC; j++) { var an = (k + j / NC) * Math.PI / 2; ol.push(cx[k] + Math.cos(an) * r, cy[k] + Math.sin(an) * r); }
    var no = ol.length / 2;
    b0 = pos.length / 3;
    for (i = 0; i < no; i++) { x = ol[i * 2]; y = ol[i * 2 + 1]; pos.push(x, y, bow(x) + CT / 2, x, y, bow(x) - CT / 2); edg.push(1, 1); }
    for (i = 0; i < no; i++) {
      var A = b0 + i * 2, B = A + 1, C2 = b0 + ((i + 1) % no) * 2 + 1, D = C2 - 1;
      idx.push(A, B, C2, A, C2, D);
    }
    var g = new THREE.BufferGeometry(), n = pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g.computeVertexNormals();
    var col = new Float32Array(n * 3).fill(1), am = new Float32Array(n * 4), ad = new Float32Array(n * 4);
    for (i = 0; i < n; i++) { am[i * 4] = 0.4; ad[i * 4 + 3] = 1; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aM', new THREE.BufferAttribute(am, 4)); g.setAttribute('aD', new THREE.BufferAttribute(ad, 4));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edg, 1));
    return g;
  }

  /* ==================================================================== 建立 */
  var group = null, cards = [], hand = [], warm = 0, lastT = -1;
  var V0 = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), QF = new THREE.Quaternion(), E0 = new THREE.Euler();
  var AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
  var FAN = { c: new THREE.Vector3(0, -50, 0), q: new THREE.Quaternion(), spread: 0.27, radius: -1, push: 0.006, set: false };
  C.init = function () {
    if (group) return;
    var t0 = performance.now(), R = SG.gfx && SG.gfx.renderer, geo, i;
    buildAtlas(); geo = cardGeo();
    group = new THREE.Group();
    for (i = 0; i < MAXC; i++) {
      var m = makeMat(), mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.customDepthMaterial = makeDepth(m.userData.c);
      SG.pcap.use('cards', mesh, { flat: true });
      group.add(mesh);
      cards.push({ i: i, mesh: mesh, mat: m, u: m.userData.c, cu: m.userData.u, st: 'off', pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), tp: new THREE.Vector3(), tq: new THREE.Quaternion(),
        size: 0.42, sc: 1, hov: 0, hovT: 0, tug: 0, t: 0, delay: 0, face: null, p0: new THREE.Vector3(), q0: new THREE.Quaternion(), to: new THREE.Vector3(), toQ: new THREE.Quaternion(), dur: 0.8,
        flipped: false, glow: 0, burn: 0, burnT: 0, burnD: 1, av: new THREE.Vector3(), w: 0, ph: 0, lat: new THREE.Vector3(), floorY: 0, edge: null, base: 0, lift: 0, ord: 0, off: false, settle: 0, flat: new THREE.Quaternion(), seed: rnd() });
    }
    SG.gfx.scene.add(group);
    // 預熱：擺在地底畫幾幀（著色器、陰影、貼圖上傳），畫過就自己藏起來
    group.position.set(0, -60, 0);
    cards.forEach(function (c, k) { c.mesh.visible = k < 2; c.mesh.position.set(k * 0.5, 0, 0); });
    cards[1].mesh.rotation.y = PI;
    warm = 3;
    cards[0].mesh.onAfterRender = function () { if (warm > 0 && --warm === 0) { cards[0].mesh.onAfterRender = function () {}; endWarm(); } };
    if (R) { R.initTexture(tCol); R.initTexture(tMsk); if (SG.ready) R.compile(SG.gfx.scene, SG.cam); }
    C.buildMs = Math.round(performance.now() - t0);
  };
  function endWarm() {
    warm = 0; group.position.set(0, 0, 0);
    cards.forEach(function (c) { c.mesh.rotation.set(0, 0, 0); if (c.st === 'off') c.mesh.visible = false; });
  }

  /* ==================================================================== API */
  function setFace(c, face) {
    var u = c.u;
    c.face = face;
    if (face === 'joker' || (face && face.joker)) { u.uCard.value.set(0, 0, 2, c.seed); return; }
    var r = cl(Math.round(face.rank), 1, 13), s = cl(Math.round(face.suit), 0, 3);
    u.uCard.value.set(r, s, r >= 11 ? 1 : 0, c.seed);
    glyphCell(r - 1, u.uGR.value, u.uCR.value); glyphCell(13 + s, u.uGS.value, u.uCS.value);
    u.uInk.value.fromArray(s === 1 || s === 2 ? INK_R : INK_K);
  }
  C.deal = function (n, o) {
    if (!group) C.init();
    if (warm) endWarm();
    o = o || {};
    n = cl(n | 0, 0, MAXC);
    var from = o.from || V0.set(0, 1, 0), size = o.size || 0.42, i, c;
    C.hide();
    FAN.set = false;                                                         // 上一輪的扇形不算數：fan() 叫之前牌停在 from
    for (i = 0; i < n; i++) {
      c = cards[i];
      c.st = 'deal'; c.t = 0; c.delay = i * 0.11; c.size = size; c.motionScale = o.motionScale || 1; c.sc = 0.3; c.pos.copy(from); c.vel.set((rnd() - 0.5) * 0.4, 1.6 + 0.6 * rnd(), (rnd() - 0.5) * 0.3).multiplyScalar(c.motionScale);
      c.q.identity(); c.tq.identity(); c.tp.copy(from); c.hov = 0; c.hovT = 0; c.tug = 0; c.glow = 0; c.burn = 0; c.flipped = false; c.face = null; c.u.uFaceK.value = 1;
      c.u.uCs.value.set(0, 0, 0, 0); c.u.uCard.value.set(1, 0, 0, c.seed);
      c.mesh.visible = false;
      hand.push(i);
    }
    C.count = n; C.on = n > 0;
  };
  C.fan = function (center, quat, o) {
    o = o || {};
    FAN.c.copy(center); FAN.q.copy(quat); FAN.gripScale = o.gripScale;
    FAN.spread = o.spread === undefined ? 0.27 : o.spread; FAN.radius = o.radius === undefined ? -1 : o.radius; FAN.push = o.push === undefined ? 0.006 : o.push; FAN.set = true;
    fanTargets();
  };
  function fanTargets() {
    var m = hand.length, j, c, a, rad;
    if (!m) return;
    rad = FAN.radius > 0 ? FAN.radius : 0.34 * cards[hand[0]].size / 0.42;
    V1.set(0, rad, 0).applyQuaternion(FAN.q); C.grip.copy(FAN.c).sub(V1);
    for (j = 0; j < m; j++) {
      c = cards[hand[j]];
      a = (j - (m - 1) / 2) * FAN.spread;
      Q0.setFromAxisAngle(AZ, -a); c.tq.copy(FAN.q).multiply(Q0);
      V1.set(0, rad, 0).applyQuaternion(c.tq);
      V2.set(0, 0, FAN.push * (j - (m - 1) / 2)).applyQuaternion(FAN.q);
      c.tp.copy(C.grip).add(V1).add(V2);
    }
  }
  C.hover = function (i) { for (var k = 0; k < cards.length; k++) cards[k].hovT = k === i && hand.indexOf(k) >= 0 ? 1 : 0; };
  C.tug = function (i, k) { var c = cards[i]; if (c) c.tug = cl(k, 0, 1.5); };
  C.take = function (i) {
    var j = hand.indexOf(i), c = cards[i];
    if (j < 0) return;
    hand.splice(j, 1);
    pose(c, V0, Q0); c.pos.copy(V0); c.q.copy(Q0); c.tug = 0; c.hovT = 0; c.vel.set(0, 0, 0);
    c.st = 'held'; c.t = 0;
    fanTargets();
  };
  C.reveal = function (i, face, to, toQ, dur) {
    var c = cards[i];
    if (!c || c.st === 'off') return;
    if (hand.indexOf(i) >= 0) C.take(i);
    pose(c, c.p0, c.q0);
    c.pos.copy(c.p0); c.q.copy(c.q0); c.tug = 0;
    c.to.copy(to); c.toQ.copy(toQ); c.dur = Math.max(0.2, dur || 0.8); c.t = 0; c.st = 'reveal'; c.flipped = false; c.glow = 0; c.u.uFaceK.value = FACE_K.value;
    c.fromGrip = FAN.set && FAN.gripScale !== undefined;
    setFace(c, face);
  };
  C.discard = function (i) {
    var c = cards[i];
    if (!c || c.st === 'off' || c.st === 'gone') return;
    var j = hand.indexOf(i); if (j >= 0) { hand.splice(j, 1); fanTargets(); }
    pose(c, c.pos, c.q);
    c.st = 'gone'; c.t = 0;
    c.vel.set((rnd() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rnd()), -0.25 - 0.3 * rnd(), -0.3 - 0.3 * rnd()).multiplyScalar(c.motionScale);
    c.av.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); c.w = 1.5 + 2 * rnd();
    startBurn(c, 0.15, 0.85);
  };
  C.scatter = function (floorY, forward, edge) {
    var i, c, m = hand.length;
    for (i = 0; i < m; i++) {
      c = cards[hand[i]];
      pose(c, V0, Q0); c.pos.copy(V0); c.q.copy(Q0); c.tug = 0; c.hovT = 0;
      var a = (i - (m - 1) / 2);
      V1.set(a * 0.9 + (rnd() - 0.5) * 0.6, 0.6 + 0.8 * rnd(), 0.5 + 0.6 * rnd()).applyQuaternion(FAN.q);
      c.vel.copy(V1); c.vel.y = Math.abs(c.vel.y) * 0.5 + 0.6 + 0.6 * rnd();
      c.vel.multiplyScalar(c.motionScale);
      if (forward) c.vel.z = Math.max(c.vel.z, forward);      // 越過台前的籃緣再落下
      c.av.set(rnd() - 0.5, (rnd() - 0.5) * 0.4, rnd() - 0.5).normalize(); c.w = 4 + 5 * rnd();
      c.ph = rnd() * TAU; c.lat.set(rnd() - 0.5, 0, rnd() - 0.5).normalize();
      c.floorY = c.base = floorY || 0; c.edge = edge || null; c.lift = 0; c.ord = 0; c.off = false; c.settle = 0.45 * c.motionScale;
      c.st = 'fall'; c.t = 0; c.landed = false;
    }
    hand.length = 0;
  };
  C.dissolve = function (dur) {
    dur = Math.max(0.3, dur || 1.2);
    var any = false;
    cards.forEach(function (c) { if (c.st !== 'off') { any = true; if (!(c.burnD > 0 && c.burn > 0)) startBurn(c, rnd() * dur * 0.3, dur * 0.65); } });
    hand.length = 0;
    C.dissolving = any ? dur : 0;
    if (!any) C.hide();
  };
  C.hide = function () {
    cards.forEach(function (c) { c.st = 'off'; c.mesh.visible = false; c.burn = 0; c.burnD = 0; c.u.uCs.value.set(0, 0, 0, 0); });
    hand.length = 0; C.on = false; C.dissolving = 0;
  };
  C.inHand = function () { return hand.slice(); };
  /* 指到哪一張：射線打到每張手上的牌所在的平面，落在牌的範圍內、離鏡頭最近的那張 */
  var HO = new THREE.Vector3(), HD = new THREE.Vector3(), HN = new THREE.Vector3(), HP = new THREE.Vector3(), HQ = new THREE.Quaternion();
  C.hit = function (px, py, camera) {
    camera = camera || SG.cam;
    if (!group || !hand.length) return -1;
    camera.updateMatrixWorld();
    HO.setFromMatrixPosition(camera.matrixWorld);
    HD.set(px / SG.W * 2 - 1, 1 - py / SG.H * 2, 0.5).unproject(camera).sub(HO).normalize();
    var best = -1, bt = 1e9, j, c, m, dn, t;
    for (j = 0; j < hand.length; j++) {
      c = cards[hand[j]]; m = c.mesh;
      if (!m.visible) continue;
      HN.set(0, 0, 1).applyQuaternion(m.quaternion);
      dn = HD.dot(HN); if (Math.abs(dn) < 1e-5) continue;
      t = HP.subVectors(m.position, HO).dot(HN) / dn;
      if (t <= 0 || t >= bt) continue;
      HP.copy(HO).addScaledVector(HD, t).sub(m.position).applyQuaternion(HQ.copy(m.quaternion).invert()).divideScalar(m.scale.x);
      if (Math.abs(HP.x) <= CW / 2 && Math.abs(HP.y) <= 0.5) { best = hand[j]; bt = t; }
    }
    return best;
  };
  C.state = function (i) { return cards[i] ? cards[i].st : 'off'; };
  C.pos = function (i, out) { out = out || new THREE.Vector3(); return cards[i] ? out.copy(cards[i].mesh.position) : out; };
  function startBurn(c, delay, d) {
    c.burnT = -delay; c.burnD = d; c.burn = 0;
    c.u.uBurn.value.set(rnd() < 0.5 ? 0.05 : 0.95, rnd() < 0.5 ? 0.05 : 0.95, rnd() * 10, 0);
  }

  /* 牌現在的姿態（扇形裡的：彈簧的位置 + 指著時往上滑 + 拉扯） */
  function pose(c, P, Q) {
    P.copy(c.pos); Q.copy(c.q);
    if (c.st === 'hand' || c.st === 'deal') {
      var h = c.size, up = V2.set(0, 1, 0).applyQuaternion(c.q);
      P.addScaledVector(up, (0.065 * c.hov + c.tug * 0.72) * h / 0.42);
      if (c.tug > 0) { Q1.setFromAxisAngle(AZ, Math.sin(c.t * 23) * 0.04 * c.tug); Q.multiply(Q1); }
    }
  }
  /* 火花：翻開的那一刻（金；鬼牌是紫） */
  function flipBurst(c) {
    var fx = SG.fx, i, joker = c.face === 'joker' || (c.face && c.face.joker), col = joker ? [1.2, 0.35, 2.6] : [2.6, 1.6, 0.5], h = c.size, w;
    for (i = 0; i < 22; i++) {
      var a = rnd() * TAU, r = 0.5 + rnd() * 0.5;
      V1.set(Math.cos(a) * CW * 0.5 * r * h, Math.sin(a) * 0.5 * r * h, 0).applyQuaternion(c.q).add(c.pos);
      V2.set(Math.cos(a), Math.sin(a), (rnd() - 0.5) * 0.6).applyQuaternion(c.q).multiplyScalar(0.6 + 1.2 * rnd());
      w = 0.6 + 0.7 * rnd();
      fx.emit(V1.x, V1.y, V1.z, V2.x, V2.y, V2.z, 0.3 + 0.35 * rnd(), 0.022 * w, 0.004, col[0] * w, col[1] * w, col[2] * w, rnd() < 0.3 ? fx.S.GLOW : fx.S.SPARK, 1.2, 2.2, 0.02, 0, 0, 0, 0, 0.02, 1.2);
    }
    for (i = 0; i < 4; i++) {
      V1.set((rnd() - 0.5) * CW * h, (rnd() - 0.5) * h, 0.01).applyQuaternion(c.q).add(c.pos);
      fx.emit(V1.x, V1.y, V1.z, 0, 0.05, 0, 0.35 + 0.2 * rnd(), 0.07, 0.01, col[0] * 0.9, col[1] * 0.9, col[2] * 0.9, fx.S.STAR, 0, 0, 0, 0, 0, rnd() * 1.5, 2, 0.15, 1.2);
    }
  }
  /* 燒：沿著燒到的邊冒餘燼 */
  function burnFx(c, dt) {
    var fx = SG.fx, b = c.burn, n = Math.random() < dt * 60 ? 1 + (Math.random() < 0.5 ? 1 : 0) : 0, i, joker = c.face === 'joker' || (c.face && c.face.joker), col = joker && c.st !== 'fall' && c.st !== 'rest' ? [1.4, 0.4, 2.6] : [2.6, 0.8, 0.18];
    for (i = 0; i < n; i++) {
      var r = (b * 1.75 - 0.2) / 1.1, a = rnd() * TAU, o = c.u.uBurn.value, u = o.x + Math.cos(a) * r / CW, v = o.y + Math.sin(a) * r;
      if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) continue;
      V1.set((u - 0.5) * CW * c.size, (v - 0.5) * c.size, 0).applyQuaternion(c.q).add(c.pos);
      var w = 0.6 + 0.8 * rnd();
      fx.emit(V1.x, V1.y, V1.z, (rnd() - 0.5) * 0.3, 0.25 + rnd() * 0.5, (rnd() - 0.5) * 0.3, 0.4 + 0.5 * rnd(), 0.02 * w, 0.004, col[0] * w, col[1] * w, col[2] * w, rnd() < 0.3 ? fx.S.GLOW : fx.S.SPARK, -0.6, 1.2, 0.02, 0, 0, 0, 0, 0.05, 1.2);
      if (rnd() < 0.3) { var g = 0.05 + 0.04 * rnd(); fx.emit(V1.x, V1.y, V1.z, (rnd() - 0.5) * 0.2, 0.15 + rnd() * 0.2, (rnd() - 0.5) * 0.2, 0.8 + 0.5 * rnd(), 0.015, 0.05, g, g * 0.95, g * 0.9, fx.S.SMOKE, -0.05, 1.2, 0, 0.3, 0, undefined, (rnd() - 0.5) * 3, 0.1, 1.4); }
    }
  }

  /* ==================================================================== 每幀 */
  var OM = 11, ZETA = 0.72;
  C.update = function (dt) {
    if (!group || !C.on) return;
    var tm = SG.time || 0;
    if (tm === lastT && tm !== 0) return;                                    // 同一幀叫兩次只算一次
    lastT = tm;
    if (FAN.set) fanTargets();
    var i, c, k, alive = 0;
    for (i = 0; i < cards.length; i++) {
      c = cards[i];
      if (c.st === 'off') continue;
      c.t += dt;
      var gripped = FAN.set && FAN.gripScale !== undefined;
      if (c.st === 'deal' && (gripped || c.t >= c.delay)) c.st = 'hand';
      if (c.st === 'deal') { c.mesh.visible = false; alive++; continue; }
      if (c.st === 'hand') {
        if (gripped) {
          // 直接在牌的物理狀態套用骨架定位，滑鼠命中、抽離和散落沿用相同姿態。
          c.pos.copy(c.tp); c.q.copy(c.tq); c.vel.set(0, 0, 0); c.sc = FAN.gripScale;
        } else {
          // 彈簧：往扇形裡的位置靠（剛抽出來時帶著往上的速度，所以會畫一道弧）
          V1.subVectors(c.tp, c.pos).multiplyScalar(OM * OM).addScaledVector(c.vel, -2 * ZETA * OM);
          c.vel.addScaledVector(V1, dt); c.pos.addScaledVector(c.vel, dt);
          c.q.slerp(c.tq, 1 - Math.exp(-dt * 10));
          c.sc = Math.min(1, c.sc + dt * 2.4);
        }
        c.hov += (c.hovT - c.hov) * (1 - Math.exp(-dt * 12));
      } else if (c.st === 'held') {
        c.hov += (0 - c.hov) * (1 - Math.exp(-dt * 12));
      } else if (c.st === 'reveal' || c.st === 'shown') {
        k = Math.min(1, c.t / c.dur);
        var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, f = sm(0.3, 0.85, k);
        c.pos.lerpVectors(c.p0, c.to, e); c.pos.y += 0.12 * c.size / 0.42 * Math.sin(PI * e);
        if (c.fromGrip) {                                      // 先滑出指縫，再翻面，避免側邊的牌掃過拇指
          var slide = sm(0, 0.325, k) * (1 - sm(0.402, 0.938, k));
          c.pos.y += 0.257 * slide * c.motionScale; c.pos.z -= 0.033 * slide * c.motionScale;
        }
        c.q.slerpQuaternions(c.q0, c.toQ, e);
        Q0.setFromAxisAngle(AY, PI * f); c.q.multiply(Q0);
        Q0.setFromAxisAngle(AX, 0.22 * Math.sin(PI * f)); c.q.multiply(Q0);
        if (!c.flipped && f >= 0.5) {
          c.flipped = true; flipBurst(c); c.u.uCs.value.w = 0.001;
          if (C.onFlip) { try { C.onFlip(i, c.face); } catch (err) { console.error(err); } }
        }
        if (c.flipped) c.u.uCs.value.w = Math.min(1, c.u.uCs.value.w + dt / 0.6);
        if (k >= 1) {
          c.st = 'shown';
          // 停在鏡頭前：很輕微的浮動
          c.pos.y += 0.004 * Math.sin(c.t * 1.7) * c.size / 0.42;
          Q0.setFromAxisAngle(AZ, 0.012 * Math.sin(c.t * 1.3)); c.q.multiply(Q0);
        }
        var jk = c.face === 'joker' || (c.face && c.face.joker);
        if (jk && c.flipped) {
          c.glow = Math.min(1, c.glow + dt * 2.2);
          if (rnd() < dt * 14) {                                             // 鬼牌：邊上冒出紫色的光點
            var fx = SG.fx, a = rnd() * TAU;
            V1.set(Math.cos(a) * CW * 0.52 * c.size, Math.sin(a) * 0.52 * c.size, 0).applyQuaternion(c.q).add(c.pos);
            fx.emit(V1.x, V1.y, V1.z, (rnd() - 0.5) * 0.1, 0.08 + rnd() * 0.12, (rnd() - 0.5) * 0.1, 0.6 + 0.5 * rnd(), 0.018, 0.004, 0.9, 0.25, 2.0, fx.S.GLOW, -0.1, 0.8, 0, 0, 0, 0, 0, 0.2, 1.1);
          }
        }
      } else if (c.st === 'gone') {
        c.pos.addScaledVector(c.vel, dt); c.vel.y -= 0.6 * c.motionScale * dt;
        Q0.setFromAxisAngle(c.av, c.w * dt); c.q.premultiply(Q0);
      } else if (c.st === 'fall') fall(c, dt);
      // 燒
      if (c.burnD > 0) {
        c.burnT += dt;
        c.burn = cl(c.burnT / c.burnD, 0, 1);
        if (c.burn > 0 && c.burn < 1) burnFx(c, dt);
        if (c.burn >= 1) { c.st = 'off'; c.mesh.visible = false; c.burnD = 0; c.u.uCs.value.set(0, 0, 0, 0); continue; }
      }
      alive++;
      pose(c, c.mesh.position, c.mesh.quaternion);
      c.mesh.scale.setScalar(c.size * c.sc);
      c.mesh.visible = true;
      var U = c.u.uCs.value;
      U.x = c.hov; U.y = c.glow; U.z = c.burn > 0 ? Math.max(0.001, c.burn) : 0;
      c.cu.uTime.value = c.t + c.seed * 10; c.cu.uScale.value = c.size;
    }
    if (!alive) C.hide();
  };
  /* 牌往水平方向 (nx, nz) 伸出去多遠（從中心算） */
  var RX = new THREE.Vector3(), EG = {}, order = 0;
  function reach(c, q, nx, nz) {
    RX.set(1, 0, 0).applyQuaternion(q); var a = Math.abs(RX.x * nx + RX.z * nz);
    RX.set(0, 1, 0).applyQuaternion(q); return (a * CW / 2 + Math.abs(RX.x * nx + RX.z * nz) / 2) * c.size;
  }
  /* 兩張平躺的牌有沒有疊到（四條邊的方向都分不開 = 疊到） */
  function covers(a, b) {
    for (var i = 0; i < 4; i++) {
      RX.set(i & 1 ? 0 : 1, i & 1 ? 1 : 0, 0).applyQuaternion(i < 2 ? a.flat : b.flat);
      var x = RX.x, z = RX.z;
      if (Math.abs((a.pos.x - b.pos.x) * x + (a.pos.z - b.pos.z) * z) > reach(a, a.flat, x, z) + reach(b, b.flat, x, z)) return false;
    }
    return true;
  }
  /* 要墊多高：底下壓著比它早落地的牌才墊（一片的厚度），單獨躺著的就貼在地上 */
  function pile(c) {
    var y = 0, i, o;
    for (i = 0; i < cards.length; i++) {
      o = cards[i];
      if (o !== c && o.ord && (!c.ord || o.ord < c.ord) && (o.st === 'rest' || o.st === 'fall') && o.base === c.base && covers(c, o)) y = Math.max(y, o.lift + CT * o.size * 1.04);
    }
    return y;
  }
  /* 翻出台緣：外側往下栽、離開台子，接下來落到地面 */
  function tip(c, e) {
    var v = c.vel.x * e.nx + c.vel.z * e.nz, w = Math.max(0, 0.8 * c.motionScale - v);
    c.vel.x += e.nx * w; c.vel.z += e.nz * w;
    c.landed = false; c.off = true; c.ord = 0; c.base = c.floorY; c.settle = 0.2 * c.motionScale;
    c.av.set(e.nz, 0, -e.nx); c.w = 5 + 3 * rnd(); c.lat.multiplyScalar(0.25);
  }
  /* 飄落：重力 + 很大的空氣阻力、左右飄、翻滾；快到地面時轉平，落地後滑一下停住 */
  function fall(c, dt) {
    var e = c.edge && c.edge(c.pos.x, c.pos.z, EG), air = !c.landed, thick = CT * c.size * 0.55, y0 = c.pos.y, slip = false, gap = 0, r;
    if (!c.off) c.base = e && e.d > 0 ? e.y : c.floorY;                       // 還在台子上空：底下是台面就落在台面，否則是地面
    r = pile(c); c.lift = air ? r : c.lift + (r - c.lift) * (1 - Math.exp(-dt * 25));
    var floor = c.base + c.lift + thick, h = c.pos.y - floor;
    c.vel.y -= 9.8 * c.motionScale * dt;
    c.vel.multiplyScalar(Math.exp(-dt * 3.2));
    if (air) c.vel.addScaledVector(c.lat, Math.sin(c.t * 7 + c.ph) * 4.0 * c.motionScale * dt);       // 左右飄只在空中（落地後還加，速度永遠停不下來）
    c.pos.addScaledVector(c.vel, dt);
    if (air) {
      Q0.setFromAxisAngle(c.av, c.w * dt); c.q.premultiply(Q0);
      c.w *= Math.exp(-dt * 0.8);
      // 平躺的姿態：牌面朝上或朝下看它現在比較接近哪一邊，保留牌頂（+y）現在的水平方向。
      //   繞 X 轉 −90° 時牌頂會轉到 −z，所以朝下（牌背朝地）那種要多轉半圈，否則每一幀的目標都跟現在差 180°，牌會在地上一直轉
      V1.set(0, 0, 1).applyQuaternion(c.q); var down = V1.y < 0;
      V2.set(0, 1, 0).applyQuaternion(c.q); V2.y = 0; if (V2.lengthSq() < 1e-6) V2.set(0, 0, 1); V2.normalize();
      E0.set(down ? PI / 2 : -PI / 2, Math.atan2(V2.x, V2.z) + (down ? 0 : PI), 0, 'YXZ'); c.flat.setFromEuler(E0);
    }
    if (h < c.settle) c.q.slerp(c.flat, 1 - Math.exp(-dt * (4 + 18 * (1 - Math.max(0, h) / c.settle))));
    e = c.edge && c.edge(c.pos.x, c.pos.z, EG);
    if (e && !c.off) {
      if (e.d <= 0 && (!air || (y0 >= e.y && c.pos.y < e.y + thick))) {       // 中心出了台緣：在台面上滑出去的、掉下來時裡側磕到台緣的，都往外翻下去；夠遠的直接往下掉
        if (!air || -e.d < reach(c, c.q, e.nx, e.nz)) tip(c, e); else { c.off = true; c.base = c.floorY; }
        return;
      }
      slip = e.d > 0 && !air && e.d < 0.6 * reach(c, c.flat, e.nx, e.nz);     // 懸出去太多：躺不住，順勢滑出去
    }
    if (c.off && e && c.pos.y < e.y + thick) {                                // 台子旁邊：牌不能插進裙板裡
      gap = reach(c, c.q, e.nx, e.nz) + 0.02 * c.motionScale + e.d;
      if (gap > 0) { r = Math.min(gap, 2.4 * c.motionScale * dt); c.pos.x += e.nx * r; c.pos.z += e.nz * r; }
    }
    if (c.pos.y <= floor || !air) {
      if (air) { c.landed = true; c.ord = ++order; }                          // 落地：平躺的方向就此固定，不再重算
      c.pos.y = floor; c.vel.y = 0;
      if (slip) { r = Math.max(0, 0.7 * c.motionScale - c.vel.x * e.nx - c.vel.z * e.nz); c.vel.x += e.nx * r; c.vel.z += e.nz * r; }
      else { c.vel.x *= Math.exp(-dt * 9); c.vel.z *= Math.exp(-dt * 9); }
      c.q.slerp(c.flat, 1 - Math.exp(-dt * 30)); c.w = 0;
      if (!slip && gap < 1e-3 && Math.abs(pile(c) - c.lift) < 1e-3 && Math.abs(c.vel.x) + Math.abs(c.vel.z) < 0.01) { c.st = 'rest'; c.q.copy(c.flat); c.vel.set(0, 0, 0); }
    }
  }
})();
