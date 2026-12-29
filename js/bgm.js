/* 背景音樂：assets/audio/bgm.mp3（AI 生成的配樂；已裁掉頭尾的靜音、混成單聲道、響度拉到約 -18 LUFS，原檔在專案外）。
 *   用 <audio> 串流播放，不解成 PCM（2 分半的單聲道解開來要將近 30 MB）。
 *   兩個 <audio> 輪流：快播完、結尾還在自然淡出時，就從頭開始另一個，循環的接縫聽不到空白。
 *   音量：用 http(s) 開（平台上）時接進音效引擎的 AudioContext 用增益控制（iOS 的 audio.volume 改不動）；
 *         用 file:// 開時 <audio> 接進 Web Audio 會被當成跨來源而變成無聲，所以直接設 audio.volume。
 *   跟著音效開關（右上喇叭鈕 / M 鍵）與音效總音量走；第一次點畫面或按鍵、遊戲載入完才開始；切到別的分頁會暫停。
 *   展示模式（?showcase）與無頭測試沒有聲音（音效引擎沒有啟動、也沒有人點畫面）。 */
(function () {
  'use strict';
  var SG = window.SG;
  var SRC = 'assets/audio/bgm.mp3';
  var B = SG.bgm = {
    vol: 0.32,          // 音樂音量 0..1（再乘上音效總音量）；主控台可以直接改 SG.bgm.vol 試聽
    overlap: 2.2,       // 提早幾秒開始下一輪（結尾淡出的長度）
    fadeIn: 1.5, fadeOut: 0.35
  };
  var els = [], cur = 0, k = 0, on = false, started = false, last = 0;
  /* 開發用：目前狀態（主控台 SG.bgm.state()）；SG.bgm.seek(秒) 跳到某處（試聽循環接縫：SG.bgm.seek(140)） */
  B.state = function () {
    return { started: started, on: on, cur: cur, k: +k.toFixed(2), webAudio: !!(els[0] && els[0].g),
      els: els.map(function (e) { return { t: +e.a.currentTime.toFixed(2), d: +(e.a.duration || 0).toFixed(2), paused: e.a.paused }; }) };
  };
  B.seek = function (t) { if (els[cur]) els[cur].a.currentTime = t; };

  function make() {
    var a = new Audio(), e = { a: a, g: null }, X = SG.sfx, ctx = X && X.ctx;
    a.preload = 'auto'; a.src = SRC;
    if (location.protocol !== 'file:' && ctx && ctx.createMediaElementSource) {
      try { e.g = ctx.createGain(); e.g.gain.value = 0; ctx.createMediaElementSource(a).connect(e.g); e.g.connect(ctx.destination); }
      catch (err) { e.g = null; }
    }
    if (!e.g) a.volume = 0;
    return e;
  }
  function vol(v) { els.forEach(function (e) { if (e.v === v) return; e.v = v; if (e.g) e.g.gain.value = v; else e.a.volume = v; }); }     // 有變才設：每幀設一次就要跟聲音的執行緒溝通一次
  function play(e, from) {
    if (from !== undefined) try { e.a.currentTime = from; } catch (err) { /* 還沒載到也沒關係 */ }
    var p = e.a.play();
    if (p && p.catch) p.catch(function (err) { if (err && err.name === 'NotAllowedError') { on = false; started = false; } });   // 瀏覽器不准：等下一次操作
  }
  /* 解鎖：在點擊當下播一下再停（音量是 0，聽不到） */
  function prime(e) {
    var p = e.a.play();
    if (p && p.then) p.then(function () { if (els[cur] !== e || !on) e.a.pause(); }, function () {});
    else e.a.pause();
  }
  function pauseAll() { els.forEach(function (e) { e.a.pause(); }); on = false; }
  function want() { var X = SG.sfx; return started && SG.ready && X && !X.muted && !document.hidden; }

  /* 使用者操作時才建立、開始播放（行動裝置要在點擊當下呼叫 play()，兩個 <audio> 都要「解鎖」一次） */
  function kick() {
    if (started || !SG.ready || !SG.sfx || !SG.sfx.ctx) return;
    started = true;
    if (!els.length) { els = [make(), make()]; prime(els[1]); }
    if (want()) { play(els[cur]); on = true; }
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { window.addEventListener(ev, kick, true); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && on) { pauseAll(); k = 0; vol(0); } });

  (function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min(0.1, Math.max(0, ((now || 0) - last) / 1000)); last = now || 0;
    if (!els.length) return;
    var w = want();
    k = w ? Math.min(1, k + dt / B.fadeIn) : Math.max(0, k - dt / B.fadeOut);
    if (w && !on) { play(els[cur]); on = true; }
    if (!w && on && k <= 0) pauseAll();
    if (on) {
      var a = els[cur].a, d = a.duration;
      if (a.ended || (d > B.overlap * 2 && d - a.currentTime <= B.overlap)) { cur = 1 - cur; play(els[cur], 0); }   // 舊的那個自己播完淡出
    }
    vol(B.vol * (SG.sfx ? SG.sfx.vol : 1) * k * k);
  })();
})();
