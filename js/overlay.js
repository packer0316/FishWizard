/* 2D 介面層（疊在 3D 畫面上的 canvas，座標是 1280x720 邏輯像素）：
 *   鎖定準星（跟著目標、標出名稱與倍率）、贏分飄字、特殊表演的標題與累計倍率、全場狀態的技能提示與倒數讀條。
 *   準星的光圈與箭頭、金色數字、標題底板用的是 assets/ui/ 的素材（uikit.js）；圖還沒載完時退回用程式畫的版本。
 * 畫布的實際解析度跟著顯示大小調整，文字在大螢幕上不會糊。 */
(function () {
  'use strict';
  var SG = window.SG;
  var ov = SG.overlay = {};
  var cv, g, pops = [], banner = null, K = 1, spin = 0, lockId = 0, lockT = 1;
  var FONT = "'Cinzel','Noto Serif TC','Microsoft JhengHei',serif";
  var PR = [0, 0, 0, 0];
  var fieldA = 0, fieldLast = null, fieldT = 0;

  /* 這一層蓋滿整個畫面，只要動過（包括清空）瀏覽器就要重新合成一次。大部分時候上面什麼都沒有，所以記下有沒有畫過東西，沒畫就不清 */
  var inked = true, wide = 0;               // wide = 畫布在畫面上的寬度
  ov.init = function (canvas) {
    cv = canvas; g = cv.getContext('2d');
    // 每幀去問寬度，瀏覽器就得每幀先把版面算一遍；改成有變才通知
    if (window.ResizeObserver) new ResizeObserver(function (e) { wide = e[0].contentRect.width; }).observe(cv);
    ['drawImage', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText'].forEach(function (k) {
      var f = g[k];
      g[k] = function () { inked = true; return f.apply(g, arguments); };
    });
  };

  /* 贏分飄字 */
  ov.popup = function (x, y, win, scale, color) {
    if (scale >= 1.05) SG.sfx.play(scale >= 1.5 ? 'win.l' : scale >= 1.25 ? 'win.m' : 'win.s');     // ×5 以上的贏分才叮（小獎有噴金幣的聲音就夠了）
    pops.push({ x: x, y: y, text: '+' + Math.round(win).toLocaleString('en-US'), s: scale || 1, t: 0, c: color || null });
    if (pops.length > 48) pops.shift();
  };
  /* 表演標題（例如「靈魂鎖鏈」）：從上方滑入，停一下再淡出 */
  ov.banner = function (title, sub, color) { banner = { title: title, sub: sub || '', c: color || '#ffe9a8', t: 0 }; };

  /* 大獎橫幅的金幣（畫在這一層，橫幅的字在它上面）：
   *   coinBurst(x, y, n, power)  從 (x, y) 往上、往兩旁噴出去再掉下來
   *   coinRain(n)                從畫面上緣灑下來 */
  var coins = [], COIN_MAX = 260;
  function addCoin(x, y, vx, vy) {
    if (coins.length >= COIN_MAX) return;
    coins.push({ x: x, y: y, vx: vx, vy: vy, s: 0.5 + Math.random() * 0.45, ph: Math.random() * 6.28, w: 7 + Math.random() * 9, r: Math.random() * 6.28, rv: (Math.random() - 0.5) * 5, t: 0 });
  }
  ov.coinBurst = function (x, y, n, power) {
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.7, sp = (240 + Math.random() * 520) * (power || 1);
      addCoin(x + (Math.random() - 0.5) * 160, y + (Math.random() - 0.5) * 36, Math.cos(a) * sp, Math.sin(a) * sp - 110);
    }
  };
  ov.coinRain = function (n) {
    for (var i = 0; i < n; i++) addCoin(60 + Math.random() * 1160, -30 - Math.random() * 120, (Math.random() - 0.5) * 70, 160 + Math.random() * 260);
  };
  function drawCoins(dt) {
    var im = SG.uiImg('coin');
    for (var i = coins.length - 1; i >= 0; i--) {
      var c = coins[i];
      c.t += dt; c.vy += 980 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.rv * dt;
      if (c.y > 770 || c.x < -60 || c.x > 1340) { coins.splice(i, 1); continue; }
      if (!im.ok) continue;
      var flip = Math.cos(c.ph + c.t * c.w), sx = Math.max(0.14, Math.abs(flip)) * c.s, sy = c.s;     // 翻面：橫向壓扁
      g.save();
      g.translate(c.x, c.y); g.rotate(c.r); g.scale(sx, sy);
      g.globalAlpha = Math.min(1, c.t * 12) * (0.72 + 0.28 * Math.abs(flip));                          // 側對鏡頭時暗一點
      g.drawImage(im, -22, -23, 44, 46);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  function fit() {
    var k = Math.min(2, Math.max(SG.CFG.renderW / 1280, (wide || cv.clientWidth || 1280) / 1280 * (window.devicePixelRatio || 1)));   // 跟 3D 的預設一樣：至少 FHD
    k = Math.round(k * 4) / 4;
    if (k !== K || cv.width !== Math.round(1280 * k)) { K = k; cv.width = Math.round(1280 * k); cv.height = Math.round(720 * k); }
  }

  function goldText(text, x, y, size, alpha, color) {
    g.font = '800 ' + size + 'px ' + FONT;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.globalAlpha = alpha;
    g.lineJoin = 'round';
    g.lineWidth = Math.max(3, size * 0.16); g.strokeStyle = 'rgba(20,10,2,0.9)';
    g.strokeText(text, x, y);
    if (color) g.fillStyle = color;
    else {
      var gr = g.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5);
      gr.addColorStop(0, '#fff6cf'); gr.addColorStop(0.45, '#ffd257'); gr.addColorStop(1, '#d98a16');
      g.fillStyle = gr;
    }
    g.fillText(text, x, y);
    g.globalAlpha = 1;
  }

  function reticle(m, dt) {
    var h = m.hw[0];
    if (!h) return;
    SG.cam.project2(h[0], h[1], h[2], PR);
    var x = PR[0], y = PR[1], c = m.def.ui;
    var r = SG.clamp(h[3] * PR[2] * 0.55, 24, 40);            // 光圈半徑：跟著目標大小，但不會大到把牠蓋住
    spin += dt * 1.4;
    // 換目標：準星從外面收攏進來
    if (m.id !== lockId) { lockId = m.id; lockT = 0; }
    lockT = Math.min(1, lockT + dt * 4.5);
    var kin = 1 - Math.pow(1 - lockT, 3), sc = 2.4 - 1.4 * kin, i;
    var ring = SG.uiImg('aim_ring'), arrow = SG.uiImg('aim_arrow'), pul = 3 + 3 * Math.sin(spin * 4);
    var al = kin * (1 - SG.warp.cover);                         // 換場時看不到怪物的那一段，準星先淡掉（鎖定本身不變）
    if (al <= 0) return;
    g.save(); g.translate(x, y); g.globalAlpha = al;
    if (ring.ok && arrow.ok) {
      var d = r * 2 * sc * (1 + 0.05 * Math.sin(spin * 3));
      g.drawImage(ring, -d / 2, -d / 2, d, d);
      // 三個往內指的箭頭，繞著光圈轉
      for (i = 0; i < 3; i++) {
        g.save(); g.rotate(spin * 0.9 + i * Math.PI * 2 / 3); g.translate(0, -(r * sc + 15 + pul)); g.rotate(Math.PI / 2);
        g.drawImage(arrow, -10.5, -13, 21, 26);
        g.restore();
      }
    } else {
      g.strokeStyle = c; g.lineWidth = 2.2;
      for (i = 0; i < 4; i++) { g.beginPath(); g.arc(0, 0, r * sc, spin + i * Math.PI / 2 + 0.25, spin + (i + 1) * Math.PI / 2 - 0.25); g.stroke(); }
    }
    g.restore();
    // 名稱與倍率
    g.globalAlpha = al;
    g.font = '700 15px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    var label = m.def.name + '  ×' + m.def.odds, w = g.measureText(label).width + 22, ly = y - r * sc - 46;
    g.fillStyle = 'rgba(46,20,22,0.86)'; g.strokeStyle = 'rgba(255,214,176,0.45)'; g.lineWidth = 1;
    g.beginPath(); g.rect(x - w / 2, ly - 12, w, 24); g.fill(); g.stroke();
    g.fillStyle = '#ffe6cc'; g.fillText(label, x, ly + 1);
    g.globalAlpha = 1;
  }

  function rrect(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r); g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
  }
  /* 全場狀態（例如雞蛇的石化）：技能名稱、一句提示、倒數讀條與剩餘秒數，固定在畫面最上方中央
   * （表演標題與大獎橫幅都在它下面，不會互相蓋到）。
   * 場上的怪物全都停住時，玩家要一眼看出「這是技能效果、還剩幾秒」，而不是以為畫面卡住了。最後 1.5 秒讀條轉紅並閃爍。 */
  function fieldBar(dt) {
    var fd = SG.shows && !SG.shows.solo && SG.shows.field;
    if (fd) { fieldLast = fd; fieldT += dt; } else if (fieldA < 0.02) { fieldLast = null; fieldT = 0; fieldA = 0; return; }
    fieldA += ((fd ? 1 : 0) - fieldA) * Math.min(1, dt * (fd ? 9 : 6));
    var f = fieldLast, a = fieldA, left = Math.max(0, f.left), k = SG.clamp(left / f.dur, 0, 1), end = !!fd && left < 1.5;
    var W = 430, H = 62, x = 640 - W / 2, y = 16 - (1 - a) * 14, pop = 1 + 0.08 * Math.max(0, 1 - fieldT * 4);
    g.save();
    g.translate(640, y + H / 2); g.scale(pop, pop); g.translate(-640, -(y + H / 2));
    // 底板
    var bg = SG.uiImg('plate_bar');
    g.globalAlpha = a * 0.94;
    if (bg.ok) g.drawImage(bg, x - 14, y - 5, W + 28, H + 10);
    else { g.fillStyle = 'rgba(46,20,22,0.9)'; rrect(x, y, W, H, 8); g.fill(); }
    g.globalAlpha = a;
    // 技能名稱 ・ 提示 ・ 剩餘秒數
    g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = '800 22px ' + FONT; g.textAlign = 'left';
    g.lineWidth = 3.5; g.strokeStyle = 'rgba(20,10,2,0.9)'; g.strokeText(f.title, x + 22, y + 21);
    g.fillStyle = f.color || '#ffe9a8'; g.fillText(f.title, x + 22, y + 21);
    var tw = g.measureText(f.title).width;
    g.font = '700 16px ' + FONT; g.fillStyle = '#ffe6cc';
    g.fillText(f.hint, x + 22 + tw + 12, y + 22);
    g.font = "400 22px Impact, 'Arial Narrow', sans-serif"; g.textAlign = 'right';
    var blink = end ? 0.55 + 0.45 * Math.sin(fieldT * 16) : 1;
    g.strokeText(left.toFixed(1), x + W - 44, y + 21);
    g.fillStyle = end ? 'rgba(255,' + Math.round(120 + 80 * blink) + ',90,1)' : '#fff3d0'; g.fillText(left.toFixed(1), x + W - 44, y + 21);
    g.font = '700 13px ' + FONT; g.textAlign = 'left'; g.fillStyle = '#e8c4a0'; g.fillText('秒', x + W - 40, y + 23);
    // 讀條：由滿往左縮
    var bx = x + 22, by = y + 40, bw = W - 44, bh = 10;
    g.fillStyle = 'rgba(12,5,6,0.85)'; rrect(bx - 2, by - 2, bw + 4, bh + 4, 5); g.fill();
    if (k > 0.004) {
      var gr = g.createLinearGradient(0, by, 0, by + bh), c = end ? '#ff9a5a' : (f.color || '#ffd257');
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, c); gr.addColorStop(1, c);
      g.globalAlpha = a * (end ? blink : 1);
      g.fillStyle = gr; rrect(bx, by, Math.max(bh, bw * k), bh, 4); g.fill();
      g.globalAlpha = a;
    }
    g.strokeStyle = 'rgba(255,214,176,0.5)'; g.lineWidth = 1; rrect(bx - 2, by - 2, bw + 4, bh + 4, 5); g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }

  ov.draw = function (dt) {
    if (!cv) return;
    fit();
    g.setTransform(K, 0, 0, K, 0, 0);
    if (inked) { g.clearRect(0, 0, 1280, 720); inked = false; }
    var G = SG.game, i;
    if (G && !G.showcase) {
      if (G.lockTarget && G.lockTarget.active && G.lockTarget.state === 0) reticle(G.lockTarget, dt);
      else lockId = 0;
      // 表演中的累計倍率：浮在特殊怪物頭上
      var S = SG.shows;
      if (S) for (i = 0; i < S.list.length; i++) {
        var sh = S.list[i], m = sh.m;
        if (sh.draw) { sh.draw(g); continue; }            // 表演自己畫（例如巨人的骰子點數與算式）
        if (!m.active || sh.shown <= 0) continue;
        var h = m.hw[0] || [m.x, m.y + 1, m.z];
        SG.cam.project2(h[0], h[1] + (m.C.height || 2) * 0.55 * m.size, h[2], PR);
        var pop = 1 + 0.35 * Math.max(0, 1 - (sh.t - sh.bumpT) * 5);
        var mx = SG.clamp(PR[0], 80, 1200), my = SG.clamp(PR[1], 90, 640);
        if (!SG.bmf.draw(g, 'x' + Math.round(sh.shown), mx, my, 'win', 0.78 * pop, 'center')) goldText('×' + Math.round(sh.shown), mx, my, 40 * pop, 1);
      }
    }
    if (G && !G.showcase && SG.rings) SG.rings.draw(g, dt);      // 座位上方的獎圈
    // 贏分飄字
    for (i = pops.length - 1; i >= 0; i--) {
      var p = pops[i];
      p.t += dt;
      var k = p.t / 1.25;
      if (k >= 1) { pops.splice(i, 1); continue; }
      var sc = p.s * (k < 0.12 ? 0.5 + k / 0.12 * 0.75 : 1.25 - Math.min(1, (k - 0.12) / 0.15) * 0.25);
      var a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      var py = p.y - 56 * (1 - Math.pow(1 - k, 2));
      g.globalAlpha = a;
      if (p.c || !SG.bmf.draw(g, p.text, p.x, py, 'win', 0.56 * sc, 'center')) goldText(p.text, p.x, py, 28 * sc, a, p.c);
      g.globalAlpha = 1;
    }
    if (coins.length) drawCoins(dt);
    if (G && !G.showcase) fieldBar(dt);
    // 表演標題
    if (banner) {
      banner.t += dt;
      var b = banner, T = 2.4;
      if (b.t >= T) banner = null;
      else {
        var ain = Math.min(1, b.t / 0.25), aout = b.t > T - 0.5 ? (T - b.t) / 0.5 : 1, al = ain * aout;
        var y = 132 - (1 - ain) * 26, w2 = 250 + 60 * ain;
        var bg = SG.uiImg('banner_bg');
        if (bg.ok) { g.globalAlpha = al * 0.95; g.drawImage(bg, 640 - w2, y - 42, w2 * 2, 84); g.globalAlpha = al; }
        else {
          g.globalAlpha = al * 0.85;
          var lg = g.createLinearGradient(640 - w2, 0, 640 + w2, 0);
          lg.addColorStop(0, 'rgba(10,6,14,0)'); lg.addColorStop(0.25, 'rgba(10,6,14,0.82)'); lg.addColorStop(0.75, 'rgba(10,6,14,0.82)'); lg.addColorStop(1, 'rgba(10,6,14,0)');
          g.fillStyle = lg; g.fillRect(640 - w2, y - 34, w2 * 2, 68);
          g.globalAlpha = al;
        }
        g.shadowColor = b.c; g.shadowBlur = 18;
        goldText(b.title, 640, y - (b.sub ? 7 : 0), 38, al);
        g.shadowBlur = 0;
        if (b.sub) { g.globalAlpha = al; g.font = '600 14px ' + FONT; g.fillStyle = '#d8c8a0'; g.textAlign = 'center'; g.fillText(b.sub, 640, y + 21); }
        g.globalAlpha = 1;
      }
    }
    // 表演結束後的總結（例如寶箱的滾分面板）：畫在最上層
    if (G && !G.showcase && SG.shows && SG.shows.drawPost) SG.shows.drawPost(g);
  };
})();
