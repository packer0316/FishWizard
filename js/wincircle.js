/* 獎圈：每贏一筆獎，玩家座位上方跳出一個圓框，框裡是那隻怪物的頭像（自動面板同一張圖），底下是贏得的金額。
 *   SG.rings.show(key, win, mul)    key = 怪物種類、win = 金額、mul = 倍率（決定用哪一款框）
 *   SG.rings.draw(g, dt)            overlay.js 每幀呼叫
 *
 * 位置、節奏、動畫照公司的 DragonTycoon3（WinCircleDefine、WinCircleManagerBase、Reward_*_0.csd）：
 *   每個座位六格，排成「凸」字：前排中、左、右，後排中、左、右，中間那一欄比兩側高。
 *   新的獎先補空格；六格都滿了就從第一格開始輪流換掉。最後一個獎圈出來 KEEP 秒內沒有新的，就整組一起收掉。
 * 有大獎表演的怪物，獎圈要等表演、橫幅或總結面板都結束才跳（game.js 的 settlePrize）。 */
(function () {
  'use strict';
  var SG = window.SG;
  var Y0 = 472;                                        // 第一格（前排中間）圓心的高度，1280x720 邏輯像素；整個圈在巫師頭上，不蓋住人。左右跟著座位走（SG.seats.ring）
  var SLOT = [[0, 0], [-120, 30], [120, 30], [0, -90], [-120, -60], [120, -60]];
  var KEEP = 1.5, IN = 45, LOOP = 60, OUT = 20;        // KEEP 是秒；其他是動畫格數（每秒 60 格）
  var FACE = 38, PIC = 82, NUM_Y = 36, NUM_W = 114;    // 頭像裁切的半徑、頭像大小、數字的位置與最大寬度（一格寬 120）
  /* 框分三級：x = 幾倍以上、w / h = 畫在畫面上的大小、glow = 停留時背後那圈光的濃度；最高一級跟 BIG WIN 橫幅的門檻一樣 */
  var TIERS = [
    { x: 0, img: 'ring_small', w: 105, h: 90, glow: 0.3 },
    { x: 10, img: 'ring_middle', w: 116, h: 90, glow: 0.45 },
    { x: 25, img: 'ring_big', w: 92, h: 92, glow: 0.8 }
  ];
  /* 關鍵格：[第幾格, 數值]，中間線性內插 */
  var FRAME_X = [[0, 0.28], [10, 0.85], [15, 0.85], [20, 1]], FRAME_Y = [[0, 0.28], [10, 0.95], [15, 0.58], [20, 1]];
  var PIC_X = [[5, 0.23], [15, 1], [20, 0.93], [25, 1]], PIC_Y = [[5, 0.23], [15, 1.1], [20, 0.69], [25, 1]], PIC_R = [[5, -21], [20, 0]];
  var NUM_K = [[10, 0.63], [20, 1.2], [25, 1]];
  var FLASH_K = [[5, 0.5], [15, 1.75], [20, 1.2]], FLASH_A = [[5, 0], [10, 0.8], [15, 0.8], [20, 0]];
  var LOOP_A = [[0, 0], [25, 1], [60, 0]], LOOP_R = [[0, 0], [30, -6], [60, 0]];
  var OUT_X = [[0, 1], [10, 0.74], [15, 0.51], [20, 0.06]], OUT_Y = [[0, 1], [10, 1.51], [15, 0.2], [20, 0.06]];
  /* 跳出來時往外甩的金幣：[最高點 x, y, 落下的 x, y, 大小] */
  var COINS = [[-44, -24, -74, 34, 13], [50, -23, 72, 7, 9], [-38, -58, -60, -12, 10], [30, -12, 64, 62, 11], [-6, 30, -8, 80, 9], [16, -62, 56, -8, 13]];

  var rings = [], next = 0, idle = 0, faces = {}, warm = null;
  ['ring_small', 'ring_middle', 'ring_big', 'ring_wing', 'ring_light', 'coin'].forEach(SG.uiImg);

  function at(K, f) {
    if (f <= K[0][0]) return K[0][1];
    for (var i = 1; i < K.length; i++) if (f < K[i][0]) return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (f - K[i - 1][0]) / (K[i][0] - K[i - 1][0]);
    return K[K.length - 1][1];
  }
  function face(key) {
    var im = faces[key], url = SG.portraits && SG.portraits.url[key];
    if (!im && url) { im = faces[key] = new Image(); im.src = url; }
    return im && im.complete && im.naturalWidth ? im : null;
  }
  /* 背光：原圖外緣是純黃，疊在夜景上會偏綠，染成跟火光一樣的暖金（只做一次）。
   * 原圖是 256 色加抖色網點，手機上看得出一顆顆的；縮成一半再用，相鄰的網點就平均掉了 */
  function light() {
    var im = SG.uiImg('ring_light'), g;
    if (!warm && im.ok) {
      warm = document.createElement('canvas'); warm.width = im.naturalWidth >> 1; warm.height = im.naturalHeight >> 1;
      g = warm.getContext('2d'); g.drawImage(im, 0, 0, warm.width, warm.height);
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,130,40,0.5)'; g.fillRect(0, 0, warm.width, warm.height);
    }
    return warm;
  }
  function slotTaken(s) { return rings.some(function (r) { return r.slot === s; }); }

  var R = SG.rings = { list: rings };
  R.show = function (key, win, mul) {
    var s = 0, i, tier = 0;
    while (s < SLOT.length && slotTaken(s)) s++;
    if (s === SLOT.length) {                           // 滿了：輪流換掉
      s = next; next = (next + 1) % SLOT.length;
      for (i = rings.length - 1; i >= 0; i--) if (rings[i].slot === s) rings.splice(i, 1);
    }
    for (i = 1; i < TIERS.length; i++) if (mul >= TIERS[i].x) tier = i;
    face(key);
    rings.push({ slot: s, key: key, win: win, text: Math.round(win).toLocaleString('en-US'), tier: tier, f: 0, out: -1 });   // 越晚跳的畫在越上面
    idle = 0;
  };

  function drawRing(g, r) {
    var T = TIERS[r.tier], f = r.f, loop = f < IN ? 0 : (f - IN) % LOOP, s = SLOT[r.slot], im, i, k, a, w;
    g.save();
    g.translate(SG.seats.ring + s[0], Y0 + s[1]);
    if (r.out >= 0) g.scale(at(OUT_X, r.out), at(OUT_Y, r.out));
    // 背後的光：跳出來時爆一下，之後一明一暗（最高一級還會慢慢轉）
    im = light();
    if (im) {
      g.save(); g.globalCompositeOperation = 'lighter';
      if (f > 5 && f < 20) { k = at(FLASH_K, f) * 112; g.globalAlpha = at(FLASH_A, f); g.drawImage(im, -k / 2, -k / 2, k, k); }
      if (loop) {
        k = r.tier === 2 ? 190 : 160;
        if (r.tier === 2) g.rotate((f - IN) / LOOP * Math.PI / 3);
        g.globalAlpha = T.glow * at(LOOP_A, loop); g.drawImage(im, -k / 2, -k / 2, k, k);
      }
      g.restore();
    }
    // 框（最高一級兩側多一對金葉）
    g.save(); g.scale(at(FRAME_X, f), at(FRAME_Y, f));
    im = SG.uiImg('ring_wing');
    if (r.tier === 2 && im.ok) for (i = -1; i <= 1; i += 2) { g.save(); g.scale(-i, 1); g.rotate(-0.16); g.drawImage(im, -58, -26, 44, 66); g.restore(); }
    im = SG.uiImg(T.img);
    if (im.ok) g.drawImage(im, -T.w / 2, -T.h / 2, T.w, T.h);
    g.restore();
    // 頭像：裁成圓形（有些頭像取景時裁掉了身體，方形的邊會露出來）
    if (f >= 5 && (im = face(r.key))) {
      g.save(); g.scale(at(PIC_X, f), at(PIC_Y, f));
      g.beginPath(); g.arc(0, 0, FACE, 0, Math.PI * 2); g.clip();
      g.rotate((at(PIC_R, f) + at(LOOP_R, loop)) * Math.PI / 180);
      g.drawImage(im, -PIC / 2, -PIC / 2, PIC, PIC);
      g.restore();
    }
    // 甩出去的金幣
    im = SG.uiImg('coin');
    if (im.ok && f > 7 && f < 38) for (i = 0; i < COINS.length; i++) {
      var C = COINS[i], u = Math.min(1, (f - 7) / 14), v = Math.max(0, (f - 21) / 17);
      a = u * (2 - u); w = C[4] * Math.min(1, u * 3, (1 - v) * 4);
      g.drawImage(im, C[0] * a + (C[2] - C[0]) * v - w / 2, C[1] * a + (C[3] - C[1]) * v * v - w / 2, w, w);
    }
    // 金額：位數太多就縮到一格的寬度內
    if (f >= 10) {
      w = SG.bmf.width(r.text, 'win');
      SG.bmf.draw(g, r.text, 0, NUM_Y, 'win', Math.min(0.52, NUM_W / (w || 1)) * at(NUM_K, f), 'center');
    }
    g.restore();
  }

  R.draw = function (g, dt) {
    if (!rings.length) return;
    var i, r;
    if ((idle += dt) >= KEEP) for (i = 0; i < rings.length; i++) if (rings[i].out < 0) rings[i].out = 0;
    for (i = rings.length - 1; i >= 0; i--) {
      r = rings[i]; r.f += dt * 60;
      if (r.out >= 0 && (r.out += dt * 60) >= OUT) rings.splice(i, 1);
    }
    if (!rings.length) next = 0;
    for (i = 0; i < rings.length; i++) drawRing(g, rings[i]);
  };
})();
