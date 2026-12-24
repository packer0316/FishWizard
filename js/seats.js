/* 座位：一桌三個，點「等待加入」的空位就換過去。
 *   SG.seats.index    現在坐哪一個（0 左、1 中、2 右）
 *   SG.seats.go(i)    換到第 i 個座位；表演中先記著，演完自動換過去（再點一次同一個空位 = 取消）
 * 鏡頭不動。跟著座位走的有：主角、座位面板、金幣飛回的目標、獎圈（wincircle.js 讀 SG.seats.ring）、露台的火光。
 * 位置在 config.js 的 CFG.seats。主角滑過去的那段時間，全部用同一條曲線，不會各走各的。 */
(function () {
  'use strict';
  var SG = window.SG, CFG = SG.CFG, C = CFG.seats, KEYS = ['px', 'x', 'ring'];
  function spot(i) { return { px: C.px[i], x: C.x[i], ring: C.ring[i] }; }
  var now = spot(1), from = now, to = now, t = 1, dur = 1, coinDx = 0, want = -1, panel = null, btns = [];
  var S = SG.seats = { index: 1, ring: now.ring };

  function place() {
    CFG.wizard.x = now.x; S.ring = now.ring;
    SG.hud.coinTarget.x = now.px + coinDx;
    panel.style.transform = 'translateX(' + (now.px - C.px[1]).toFixed(1) + 'px)';
  }
  function sync() { btns.forEach(function (b, i) { b.hidden = i === S.index; b.classList.toggle('on', i === want); }); }

  S.go = function (i) {
    var g = SG.game;
    if (!g || g.showcase || i === S.index || !(i >= 0 && i < C.px.length)) return;
    if (!g.canFire()) {                                       // 電影鏡頭掌鏡、總結面板滾分中：先記著
      want = want === i ? -1 : i;
      SG.sfx.play(want < 0 ? 'ui.off' : 'ui.click');
      if (want >= 0) SG.hud.toast('表演結束後換座位');
      sync();
      return;
    }
    want = -1; S.index = i; from = { px: now.px, x: now.x, ring: now.ring }; to = spot(i);
    t = 0; dur = 0.3 + 0.09 * Math.abs(to.x - from.x);
    SG.sfx.play('ui.click');
    sync();
  };

  S.init = function () {
    panel = document.getElementById('seat');
    coinDx = SG.hud.coinTarget.x - C.px[1];
    btns = [].slice.call(document.querySelectorAll('.seat-wait'));
    btns.forEach(function (b, i) {
      b.style.left = C.px[i] + 'px';
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });   // 不留鍵盤焦點，不然放開空白鍵會再按到一次
      b.addEventListener('click', function () { S.go(i); });
    });
    sync();
  };

  S.update = function (dt) {
    if (want >= 0 && SG.game && SG.game.canFire()) S.go(want);
    if (t < 1) {
      t = Math.min(1, t + dt / dur);
      var k = SG.smooth(0, 1, t);
      now = {};
      KEYS.forEach(function (n) { now[n] = SG.lerp(from[n], to[n], k); });
      place();
    }
    // 露台火盆那盞燈（換場景時會被放回中間）跟著主角，坐哪裡身上都有暖光
    SG.env.torchLights.forEach(function (o) { if (o.L.position.z > 5) o.L.position.x = now.x; });
  };
})();
