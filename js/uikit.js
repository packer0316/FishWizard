/* 介面素材的小工具：點陣字型（assets/ui/font_*.png，字元表在 assets/ui/fonts.js）與圖片快取。
 *   SG.bmf.set(el, text, font, scale)                 把 DOM 元素的內容換成點陣字（el 要有 class="bmf"）
 *   SG.bmf.draw(g, text, x, y, font, scale, align)    畫在 2D 畫布上（y = 垂直中心；align = 'left' | 'center' | 'right'）
 *   SG.bmf.width(text, font)                          未縮放的寬度
 *   SG.uiImg(name)                                    assets/ui/<name>.png 的 Image（還沒載完時 .ok 是 false）
 * 字型：hud = 白字黑邊（押注）、gold = 橘黃字黑邊（財產）、win = 金色筆刷字（贏分）、big = 大號金色筆刷字（大獎）、num = 面板的順序編號。
 * 每個字元在圖上是一格固定高度的格子，所以排版只要把格子一個接一個排下去。 */
(function () {
  'use strict';
  var SG = window.SG, B = window.SG_BMF || {};
  var cache = {};
  SG.uiImg = function (name) {
    var im = cache[name];
    if (!im) {
      im = cache[name] = new Image();
      im.ok = false;
      im.onload = function () { im.ok = true; };
      im.src = 'assets/ui/' + name + '.png';
    }
    return im;
  };
  Object.keys(B).forEach(function (k) { B[k].image = SG.uiImg('font_' + k); });
  // 按下、停用等狀態的圖先載入，第一次按的時候才不會閃一下
  ['bet_minus_on', 'bet_minus_off', 'bet_plus_on', 'bet_plus_off', 'ap_btn_down', 'ap_btn_off', 'ap_check_on', 'ap_selected', 'ap_window',
    'aim_ring', 'aim_arrow', 'banner_bg'].forEach(SG.uiImg);

  var bmf = SG.bmf = {};
  bmf.width = function (text, font) {
    var F = B[font], w = 0;
    if (!F) return 0;
    for (var i = 0; i < text.length; i++) { var c = F.ch[text.charCodeAt(i)]; if (c) w += c[6]; }
    return w;
  };

  bmf.set = function (el, text, font, scale) {
    text = String(text);
    var s = scale || 1, key = font + '|' + s + '|' + text;
    if (el._bmf === key) return;
    el._bmf = key;
    var F = B[font];
    if (!F) { el.textContent = text; return; }
    var kids = el._bk || (el._bk = []), n = 0;
    for (var i = 0; i < text.length; i++) {
      var c = F.ch[text.charCodeAt(i)];
      if (!c) continue;
      var g = kids[n];
      if (!g) { g = kids[n] = document.createElement('i'); }
      if (g.parentNode !== el) el.appendChild(g);
      var st = g.style, sig = font + s + ':' + c[0] + ',' + c[1];
      if (g._sig !== sig) {
        g._sig = sig;
        st.width = (c[6] * s) + 'px'; st.height = (c[3] * s) + 'px';
        st.backgroundImage = 'url(' + F.img + ')';
        st.backgroundSize = (F.w * s) + 'px ' + (F.h * s) + 'px';
        st.backgroundPosition = (-c[0] * s) + 'px ' + (-c[1] * s) + 'px';
      }
      n++;
    }
    for (var j = n; j < kids.length; j++) if (kids[j].parentNode === el) el.removeChild(kids[j]);
  };

  bmf.draw = function (g, text, x, y, font, scale, align) {
    var F = B[font];
    if (!F || !F.image.ok) return false;
    var s = scale || 1, w = bmf.width(text, font) * s, h = (F.bot - F.top) * s;
    var px = align === 'right' ? x - w : align === 'left' ? x : x - w / 2, py = y - h / 2;
    for (var i = 0; i < text.length; i++) {
      var c = F.ch[text.charCodeAt(i)];
      if (!c) continue;
      if (c[2] > 0) g.drawImage(F.image, c[0], c[1], c[2], c[3], px, py, c[2] * s, c[3] * s);
      px += c[6] * s;
    }
    return true;
  };
})();
