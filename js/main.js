/* 啟動、輸入、HUD、主迴圈、動態解析度。
 * 網址參數（開發用）：
 *   ?showcase=all      所有怪物排排站（原地播放動畫）    ?showcase=<key>  只看一種
 *   ?cam=close / low   拉近／壓低鏡頭                   ?only=<key>      只出這種怪
 *   ?t=秒數            啟動後先快轉模擬                 ?scale=倍率      固定渲染倍率（關閉動態解析度）
 *   ?demo=<key>        開場後 1.5 秒觸發該種類的特殊表演 ?msaa=0          關閉多重取樣
 *   ?sway=0            關閉鏡頭的緩慢飄移               ?nofx=1          關閉後製（除錯）
 *   ?level=0..4        固定畫質階梯（不自動調整）        ?lod=1           生物用原始雕塑精度
 *   ?dev=1 / 0         顯示／隱藏右上角的「開發」鈕（預設看 CFG.devTools）
 *   ?warp=hole / rift  換場用哪一種轉場：黑洞／裂縫（預設看 CFG.warp）
 * 音效在 sfx.js（第一次點畫面才會出聲；右上角喇叭鈕或 M 鍵靜音）。 */
(function () {
  'use strict';
  var SG = window.SG, qs = SG.qs;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), canvas = $('gl'), hudEl = $('hud'), errEl = $('err');
  SG.errors = [];

  function fail(msg) { SG.errors.push(String(msg)); errEl.textContent = SG.errors.join('\n'); errEl.style.display = 'block'; }
  window.addEventListener('error', function (e) { fail(e.error && e.error.stack ? e.error.stack : e.message); });
  window.addEventListener('unhandledrejection', function (e) { fail(e.reason && e.reason.stack ? e.reason.stack : e.reason); });

  /* ---------- HUD ---------- */
  var balNum = $('balNum'), betNum = $('betNum'), fpsEl = $('fps'), toastEl = $('toast'), bigEl = $('bigwin'), seatEl = $('seat'), nameEl = $('playerName');
  var btnAuto = $('btnAuto'), btnLock = $('btnLock'), autoLeft = $('autoLeft'), lockIcon = $('lockIcon'), lockOdds = $('lockOdds');
  var btnSpread = $('btnSpread'), spreadCost = $('spreadCost'), shownWeapon = '';
  var shownBal = -1, shownName = '', toastTimer = 0, big = null, shownMode = '', shownLock = '';
  var fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };
  var bmf = SG.bmf;                                    // 數字用點陣字型（uikit.js）

  /* ---------- 大獎橫幅：依倍率分五級 ----------
   * x = 幾倍以上算這一級；glow = 這一級的光色（螢幕四邊的光、白光一閃；標題的配色在 style.css 的 #bigwin.t0～.t4）。
   * 金額從 0 往上滾，每一級滾一樣久；滾過下一級的門檻，標題就升一級（BIG → SUPER → MEGA …），所以倍率越高、橫幅演得越久 */
  var WIN_TIERS = [
    { x: 25, title: 'BIG WIN', glow: '255,170,40' },
    { x: 50, title: 'SUPER WIN', glow: '255,96,30' },
    { x: 100, title: 'MEGA WIN', glow: '226,80,255' },
    { x: 200, title: 'EPIC WIN', glow: '70,190,255' },
    { x: 400, title: 'LEGENDARY WIN', glow: '255,226,130' }
  ];
  var WIN_ROLL0 = 1.5, WIN_ROLL = 0.95, WIN_HOLD = 1.7;      // 滾分：第一級幾秒、每多一級加幾秒；滾完之後停幾秒才淡出
  function mk(tag, cls, parent, before) { var e = document.createElement(tag); if (cls) e.className = cls; parent.insertBefore(e, before || null); return e; }
  var bwTitle = $('bwTitle'), bwName = $('bwName'), bwVal = $('bwVal'), bwBox = bwVal.parentNode;
  bwTitle.textContent = '';
  var bwEdgeT = mk('span', 'bw-t-edge', bwTitle), bwFillT = mk('span', 'bw-t-fill', bwTitle);       // 標題兩層：深色粗框 + 漸層字
  var bwRays = mk('i', 'bw-rays', bigEl, bigEl.firstChild), bwBurst = mk('i', 'bw-burst', bigEl, bwTitle), bwPips = mk('div', 'bw-pips', bigEl, bwTitle);
  WIN_TIERS.forEach(function () { mk('i', '', bwPips); });
  var bwEdge = mk('div', '', hudEl, hudEl.firstChild); bwEdge.id = 'bwEdge';
  function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  /* 升到第 i 級（first = 橫幅剛出現的那一下，不閃、不震） */
  function setTier(i, first) {
    var T = WIN_TIERS[i], g = SG.game, j;
    big.tier = i;
    bigEl.className = 'show t' + i;
    bwEdgeT.textContent = bwFillT.textContent = T.title;
    for (j = 0; j < bwPips.children.length; j++) bwPips.children[j].classList.toggle('on', j <= i);
    replay(bwTitle, 'slam'); replay(bwBurst, 'go');
    bwEdge.style.boxShadow = 'inset 0 0 ' + (90 + 28 * i) + 'px ' + (8 + 7 * i) + 'px rgba(' + T.glow + ',' + (0.24 + 0.07 * i) + ')';
    bwEdge.classList.add('show');
    if (SG.overlay) SG.overlay.coinBurst(640, 250, 12 + 10 * i, 0.85 + 0.1 * i);
    if (first) return;
    SG.sfx.bigTier(i);
    if (g) g.shake = Math.max(g.shake || 0, 0.5 + 0.14 * i);
    if (SG.shows && SG.shows.flash) { var c = T.glow.split(','); SG.shows.flash(c[0] / 255, c[1] / 255, c[2] / 255, 0.15 + 0.03 * i); }
  }

  SG.hud = {
    setBet: function (v) {
      bmf.set(betNum, fmt(v), 'hud', 0.57);
      var g = SG.game, i = g ? g.betIndex : SG.CFG.betIndex;
      $('betMinus').disabled = i <= 0; $('betPlus').disabled = i >= SG.CFG.bets.length - 1;
    },
    toast: function (text) {
      toastEl.textContent = text; toastEl.classList.add('show');
      toastEl.classList.toggle('low', !!(SG.shows && SG.shows.list.length));      // 表演中往下放，不跟表演的標題疊在一起
      SG.sfx.play('ui.notice');
      clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
    },
    /* 大獎橫幅：odds = 這一筆贏了幾倍（決定最高演到第幾級），金額從 0 滾到 win。
     * done = 橫幅開始退場時呼叫（入帳、跳獎圈）；還沒演完就被下一個大獎蓋掉的話，當場呼叫 */
    bigWin: function (name, odds, win, done) {
      var top = 0, i;
      if (big && big.cb) { big.cb(); big.cb = null; }
      for (i = 1; i < WIN_TIERS.length; i++) if (odds >= WIN_TIERS[i].x) top = i;
      var roll = WIN_ROLL0 + WIN_ROLL * top;
      big = { t: 0, v: win, odds: odds, top: top, tier: -1, roll: roll, end: roll + WIN_HOLD + 0.15 * top, done: false, out: false, rain: 0, cb: done };
      SG.sfx.bigStart(big.end);
      bwName.textContent = name + '  ×' + odds;
      bmf.set(bwVal, '+0', 'big', 0.62);
      bwBox.classList.remove('pop');
      bigEl.className = ''; void bigEl.offsetWidth;
      setTier(0, true);
    },
    pulse: function () { seatEl.classList.remove('pulse'); void seatEl.offsetWidth; seatEl.classList.add('pulse'); },
    /* 金幣飛回的目標（邏輯像素）：座位面板上的金幣圖示。這是坐中間時的位置，換座位時 seats.js 會改 x */
    coinTarget: { x: 537, y: 691 }
  };
  /* 財產：位數多到放不下時縮小字，不會超出面板、也不會蓋到金幣圖示 */
  var BAL_W = 196, BAL_SCALE = 0.675;
  function setBalance(v) {
    var text = fmt(v);
    bmf.set(balNum, text, 'gold', Math.min(BAL_SCALE, BAL_W / (bmf.width(text, 'gold') || 1)));
  }

  function G() { return SG.game; }
  /* 自動：進行中按一下 = 停止；否則打開自動面板，按「確定」才開始。鎖定：開關鎖定模式（與自動互斥） */
  function autoClick() {
    var g = G();
    if (!g || g.showcase || !SG.autoPanel) return;
    if (g.auto) { g.stopAuto(); SG.sfx.play('ui.off'); } else SG.autoPanel.open();
  }
  function lockClick() { var g = G(); if (g && !g.showcase) { g.setLock(!g.lock); SG.sfx.play(g.lock ? 'ui.on' : 'ui.off'); } }
  function helpClick() { var H = SG.helpPanel, g = G(); if (!H || !g || g.showcase) return; if (H.isOpen) H.close(); else H.open(); }
  btnAuto.addEventListener('click', autoClick);
  btnLock.addEventListener('click', lockClick);
  $('btnHelp').addEventListener('click', helpClick);
  /* 擴散彈：按一下切換武器（一般光彈 ⇄ 擴散彈） */
  function spreadClick() { var g = G(); if (g && !g.showcase) { g.setWeapon(g.weapon ? 0 : 1); SG.sfx.play('ui.weapon'); } }
  btnSpread.addEventListener('click', spreadClick);
  /* 按鈕的亮燈、剩餘光彈數、鎖定中的目標圖示：每幀對照遊戲狀態，有變才改畫面 */
  function syncHud(g) {
    var left = g.auto && g.ai.limitShots ? fmt(g.aiLeft) : '', mode = (g.auto ? 'A' : '') + (g.lock ? 'L' : '') + left;
    if (mode !== shownMode) {
      shownMode = mode;
      btnAuto.classList.toggle('on', g.auto); btnLock.classList.toggle('on', g.lock);
      btnAuto.classList.toggle('count', !!left);
      if (left) bmf.set(autoLeft, left, 'hud', left.length > 5 ? 0.34 : 0.42);
    }
    var cost = SG.CFG.bets[g.betIndex] * SG.CFG.spread.cost, wk = g.weapon + ':' + cost;      // 擴散彈每發的費用跟著押注變
    if (wk !== shownWeapon) {
      shownWeapon = wk;
      btnSpread.classList.toggle('on', g.weapon === 1);
      bmf.set(spreadCost, fmt(cost), 'hud', 0.3);
    }
    var lk = g.lockTarget ? g.lockTarget.def.key : '';
    if (lk !== shownLock) {
      shownLock = lk;
      lockIcon.classList.toggle('show', !!lk);
      if (lk) { lockIcon.firstChild.src = (SG.portraits && SG.portraits.url[lk]) || ''; bmf.set(lockOdds, 'x' + g.lockTarget.def.odds, 'hud', 0.4); }
    }
  }
  $('betMinus').addEventListener('click', function () { if (G()) G().setBet(-1); });
  $('betPlus').addEventListener('click', function () { if (G()) G().setBet(1); });
  // 滑鼠點完不留鍵盤焦點：不然接著按住空白鍵施法，放開時會再按到一次 －／＋
  ['betMinus', 'betPlus'].forEach(function (id) { $(id).addEventListener('mousedown', function (e) { e.preventDefault(); }); });
  SG.seats.init();                                     // 三個座位：點空位換過去（seats.js）

  /* ---------- 版面與解析度 ---------- */
  var cssScale = 1, fixedScale = parseFloat(qs.get('scale')) || 0;
  var dprCap = Math.min(window.devicePixelRatio || 1, 2);
  /* 畫質階梯（效能不足時自動往下走）。基準解析度 = 原生與 CFG.renderW（FHD）取大的：
   *   0 = 基準 + 四倍多重取樣；1 = 基準 + FXAA；2、3、4 = FXAA + 基準的 0.85、0.75、2/3（FHD 起跳時是 1632、1440、1280 寬）
   * 不論哪一階都不低於 CFG.renderMinW（HD）；只有 ?scale= 可以蓋過這些規則。
   * 手機從第 1 階起跳，基準是 CFG.mobileW（畫面框更小就用畫面框），下限是 CFG.mobileMinW：1600 → 1280 → 960 */
  var RES_K = [1, 1, 0.85, 0.75, 2 / 3], PHONE_K = [1, 1, 0.8, 0.6];
  var level = 0, minLevel = 0, LEVELS = fixedScale ? 1 : RES_K.length - 1, msaaOk = qs.get('msaa') !== '0';
  if (!msaaOk) level = minLevel = 1;
  if (qs.get('level')) level = SG.clamp(parseInt(qs.get('level'), 10) || 0, 0, LEVELS);   // 開發用：固定畫質階梯

  function applyResolution() {
    if (!SG.gfx.renderer) return;
    var C = SG.CFG, phone = SG.gfx.mobile, native = cssScale * (phone ? window.devicePixelRatio || 1 : dprCap);
    var base = phone ? Math.min(C.mobileW / SG.W, native) : Math.max(C.renderW / SG.W, native);
    var low = phone ? Math.min(C.mobileMinW / SG.W, base) : C.renderMinW / SG.W;
    var px = fixedScale || Math.max(low, base * (phone ? PHONE_K : RES_K)[level]), samples = level === 0 && msaaOk ? 4 : 0;
    var w = Math.max(480, Math.round(SG.W * px)), h = Math.round(w * SG.H / SG.W);
    if (SG.gfx.w !== w || SG.gfx.h !== h || SG.gfx.samples !== samples) SG.gfx.resize(w, h, samples);
  }
  function layout() {
    cssScale = Math.min(window.innerWidth / SG.W, window.innerHeight / SG.H);
    stage.style.width = Math.round(SG.W * cssScale) + 'px';
    stage.style.height = Math.round(SG.H * cssScale) + 'px';
    hudEl.style.transform = 'scale(' + cssScale + ')';
    applyResolution();
  }
  window.addEventListener('resize', layout);

  /* ---------- 輸入 ---------- */
  function toLogical(e) {
    var r = canvas.getBoundingClientRect(), g = G();
    g.pointerX = (e.clientX - r.left) / r.width * SG.W;
    g.pointerY = (e.clientY - r.top) / r.height * SG.H;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!G()) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 程式送出的指標事件沒有可以捕捉的指標 */ }
    toLogical(e); G().firing = true; G().pointer(G().pointerX, G().pointerY, true);
  });
  canvas.addEventListener('pointermove', function (e) { if (!G()) return; toLogical(e); G().pointer(G().pointerX, G().pointerY, false); });
  var release = function () { if (G()) G().firing = false; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('keydown', function (e) {
    if (e.repeat || !G()) return;
    var k = e.key.toLowerCase();
    if (SG.autoPanel && SG.autoPanel.isOpen) { if (k === 'escape') SG.autoPanel.close(); return; }   // 面板開著：快捷鍵不作用
    if (SG.helpPanel && SG.helpPanel.isOpen) {
      if (k === 'escape' || k === 'h') SG.helpPanel.close();
      else if (k === 'arrowleft') SG.helpPanel.prev();
      else if (k === 'arrowright') SG.helpPanel.next();
      return;
    }
    if (k === 'a') autoClick();
    else if (k === 'l') lockClick();
    else if (k === 's') spreadClick();
    else if (k === 'h') helpClick();
    else if (k === 'arrowup' || k === '=' || k === '+') G().setBet(1);
    else if (k === 'arrowdown' || k === '-') G().setBet(-1);
    else if (k === ' ') { G().firing = true; e.preventDefault(); }
  });
  window.addEventListener('keyup', function (e) { if (e.key === ' ' && G()) G().firing = false; });

  /* ---------- 載入 ---------- */
  var ldBar = $('ldBar'), ldText = $('ldText');
  function setLoad(p, text) {                     // 載入畫面在 js/preload.js（進度只會往前）
    if (window.SG_LOADING) SG_LOADING.set(p, text);
    else { ldBar.style.width = Math.round(p * 100) + '%'; if (text) ldText.textContent = text; }
  }
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms || 0); }); };

  var showcase = qs.get('showcase');
  if (showcase === '0') showcase = null;
  if (showcase) document.body.classList.add('showcase');

  async function boot() {
    // 平台（登入身分、雲端存檔裡的累積積分）：跟載入同時進行，不擋開場
    if (SG.platform && !showcase) SG.platform.init().catch(function (err) { console.warn('[platform]', err); });
    setLoad(0.02, '翻開古老的魔法典籍…');
    await wait(30);
    if (window.SG_PRELOAD) await SG_PRELOAD.ready;     // 貼圖與模型的資源包（下載進度佔前 60%）
    if (SG.sfx && !showcase) SG.sfx.init();            // 音效在背景解碼，不擋開場
    await SG.assets.load(function (p) { setLoad(0.6 + p * 0.06); });
    SG.gfx.init(canvas);
    if (SG.gfx.lowGpu) { minLevel = 1; if (!qs.get('level')) level = Math.max(level, 1); }   // 內顯、手機：從 FXAA 起跳，不嘗試多重取樣
    if (SG.gfx.mobile && !fixedScale) { LEVELS = PHONE_K.length - 1; level = Math.min(level, LEVELS); }
    layout();
    setLoad(0.67, '點亮城堡的燈火…');
    await wait(10);
    SG.env.init(SG.gfx.scene, SG.gfx.renderer);
    // 怪物的身體是在這裡雕出來的（每種約 0.1～0.6 秒）
    var keys = SG.TYPES.map(function (t) { return t.key; }).filter(function (k) { return SG.CREATURES[k]; });
    var only = qs.get('only'), sc = showcase && showcase !== 'all' && showcase !== '1' ? showcase : null;
    for (var i = 0; i < keys.length; i++) {
      var C = SG.CREATURES[keys[i]], def = SG.TYPES.filter(function (t) { return t.key === keys[i]; })[0];
      setLoad(0.68 + 0.09 * i / keys.length, '召喚 ' + def.name + '…');
      await wait(10);
      var t0 = performance.now();
      SG.SDF.built.length = 0;
      try { C.build(); C.ready = true; } catch (err) { fail('[' + keys[i] + '] ' + (err.stack || err)); }
      C.buildMs = Math.round(performance.now() - t0);
      C.sculpt = SG.SDF.built.join('.');          // 由哪幾塊雕塑組成（頭像用來判斷外形有沒有改過；GLB 怪物是空的）
    }
    setLoad(0.78, '巫師學生就位…');
    await wait(10);
    if (SG.wizard) SG.wizard.build(SG.gfx.scene);
    if (SG.fx) SG.fx.init(SG.gfx.scene);
    if (SG.overlay) SG.overlay.init($('fx2d'));
    if (SG.shows && SG.shows.init) SG.shows.init();
    if (SG.game) SG.game.init(showcase);
    SG.hud.setBet(SG.CFG.bets[SG.game ? SG.game.betIndex : SG.CFG.betIndex]);
    if (window.MiserGrip7) window.MiserGrip7.mount(SG.gfx.scene);   // 守財奴握牌的指尖陰影先掛上牌的材質，不然第一次抓牌才編譯、會卡 0.3 秒
    // 預先編譯所有著色器，避免第一次出現某種怪物時卡頓（載入最久的一步：同時編譯，進度條跟著編好的數量走）
    setLoad(0.79, '刻畫魔法陣…');
    await wait(10);
    await SG.perf.programs(function (p) { setLoad(0.79 + p * 0.11); });
    if (SG.library) SG.library.bake(SG.gfx.renderer, SG.gfx.scene);   // 圖書館地板的光影：烘一次，之後每幀只查圖
    // 怪物頭像（自動面板的格子、鎖定圖示）：讀預先拍好的；外形改過、還沒重拍的才在這裡現場拍
    if (!showcase && SG.portraits) {
      setLoad(0.90, '為魔法生物畫像…');
      await wait(10);
      try { await SG.portraits.make(null, function (p) { setLoad(0.90 + p * 0.04); }); } catch (err) { fail('[portraits] ' + (err.stack || err)); }
      if (SG.autoPanel) SG.autoPanel.init(hudEl);
      if (SG.helpPanel) SG.helpPanel.init(hudEl);
      if (SG.devPanel) SG.devPanel.init(hudEl);
      if (SG.sfx) SG.sfx.initHud(hudEl);
    }
    setLoad(0.94, '準備各個場景…');
    await wait(10);
    try { await SG.perf.warm(function (p) { setLoad(0.94 + p * 0.05); }); } catch (err) { console.warn('[warm]', err); }
    setLoad(1, '開始施法！');
    var warm = parseFloat(qs.get('t')) || 0;
    for (var k = 0; k < warm * 60; k++) step(1 / 60);
    await wait(60);
    $('loading').classList.add('hide');
    SG.ready = true;
    requestAnimationFrame(frame);
  }

  /* ---------- 主迴圈 ---------- */
  var time = 0, swayOn = qs.get('sway') !== '0';
  function step(dt) {
    time += dt;
    SG.time = time;
    if (SG.game) SG.game.update(dt);
    if (SG.shows) SG.shows.update(dt);
    if (SG.game) SG.game.dropLock();      // 表演剛開始、禁止施法：這一幀就放掉鎖定目標（準星不留在畫面上）
    SG.seats.update(dt);
    if (SG.wizard) SG.wizard.update(dt);
    SG.env.update(dt, time);
    if (SG.fx) SG.fx.update(dt);
    var cam = SG.cam;
    if (swayOn) { cam.sway.x = Math.sin(time * 0.11) * 0.22 + Math.sin(time * 0.037) * 0.12; cam.sway.y = Math.sin(time * 0.09 + 1.3) * 0.08; }
    else cam.sway.set(0, 0);              // ?sway=0：每幀歸零，不然下面的震動會一直累加、鏡頭越飄越遠
    var g = SG.game;
    if (g) { cam.sway.x += g.shakeX || 0; cam.sway.y += g.shakeY || 0; }
    cam.apply();
  }

  SG.step = step;                           // 開發用：SG.paused = true 之後可以手動推進模擬
  var last = 0, resDirty = false, acc = 0, frames = 0, slow = 0, calm = 0, needCalm = 6, quiet = 0, runT = 0, frameNo = 0, busy = 0, worst = 0;

  /* 手機掉幀時先弄清楚原因，再決定要不要降解析度（只看 FPS 就一路降到底，常常是畫面糊了、速度卻沒變）：
   *   1. 停畫 6 幀，看瀏覽器多久叫我們一次。不用畫圖也只有 30 FPS = 系統鎖的（過熱、低耗電、內嵌的網頁還沒被點過），降解析度沒有用
   *   2. 沒有鎖：降一階，量 2 秒，至少快一成才留著；不然換回清楚的那一階
   * 沒用的話過 1 分鐘才再試，之後 2、4、最多 5 分鐘。順了 10 秒就升回一階；升上去又掉幀，下次要等的時間加倍，不會一直換來換去 */
  var probe = null, trial = null, hold = 0, holdNext = 60, slowSum = 0, upWait = 20, sinceUp = 0, capped = false;
  function phoneQuality(fps) {
    if (trial) {
      if (++trial.n > 1) trial.sum += fps;                    // 剛換解析度的那半秒不算
      if (trial.n < 5) return;
      if (trial.sum / 4 < trial.fps * 1.1) { level = trial.level; resDirty = true; giveUp(); }
      trial = null; slow = 0; calm = 0;
      return;
    }
    if (hold > 0) { hold -= acc; slow = 0; return; }
    if (fps < 52) {
      calm = 0; slowSum = slow ? slowSum + fps : fps; slow++;
      if (slow >= 4 && level < LEVELS) {
        if (sinceUp) { level++; resDirty = true; sinceUp = 0; }   // 剛剛才升上來就掉幀：直接退回去，不用再試
        else probe = { n: 0, t: 0, fps: slowSum / slow };
        slow = 0;
      }
    } else {
      slow = 0; capped = false;
      if (sinceUp && ++sinceUp > 60) { sinceUp = 0; upWait = 20; }   // 升上來撐過 30 秒：站穩了
      if (fps > 58 && ++calm >= upWait && level > minLevel) { level--; resDirty = true; calm = 0; sinceUp = 1; upWait = Math.min(600, upWait * 2); }
    }
  }
  function giveUp() { hold = holdNext; holdNext = Math.min(300, holdNext * 2); }
  function probing(raw) {                                     // 回傳 true = 這一幀不畫（畫面停在上一幀）
    if (!probe) return false;
    if (SG.warp.on) { probe = null; return false; }            // 換場中不停畫面
    if (++probe.n > 3) probe.t += raw;                        // 前幾幀還在等之前送出去的畫完，不算
    if (probe.n < 6) return true;
    capped = probe.t / 3 > 0.026;
    if (capped) giveUp();
    else { trial = { fps: probe.fps, level: level, n: 0, sum: 0 }; level++; resDirty = true; }
    probe = null;
    return false;
  }
  function frame(now) {
    if (!last) last = now;                    // 從第一幀才開始計時：載入的那十幾秒不能算進「開場幾秒」裡
    var raw = (now - last) / 1000;
    last = now;
    var t0 = performance.now();
    var skip = probing(raw);
    if (resDirty) { resDirty = false; applyResolution(); }   // 換解析度會清空畫布，一定要在畫之前換，不然會閃一幀黑
    var dt = raw > 0.05 ? 0.05 : raw < 0.001 ? 0.001 : raw;
    if (!SG.paused) step(dt);
    if (SG.fx) SG.fx.build(SG.cam);
    // 效能吃緊時（畫質階梯 1 以下）陰影貼圖隔一幀才重畫一次：帶骨架的怪物要畫兩遍（陰影 + 畫面），這是頂點運算的大宗
    var msh = SG.env.moon && SG.env.moon.shadow;
    if (msh) { msh.autoUpdate = level === 0; if (level > 0) msh.needsUpdate = (frameNo & 1) === 0; }
    if (!skip) {
      frameNo++;
      SG.gfx.renderer.info.reset();
      SG.gfx.render(SG.cam, time);
    }
    if (SG.overlay) SG.overlay.draw(dt);
    if (raw < 0.5 && !skip) { busy += performance.now() - t0; if (raw > worst) worst = raw; }

    var g = SG.game;
    if (g) {
      var bal = Math.round(g.shown);
      if (bal !== shownBal) { shownBal = bal; setBalance(bal); }
      syncHud(g);
      // 玩家名稱：平台登入的使用者；試玩或直接開 index.html 時沒有名稱，留空
      var P = SG.platform, nm = P && P.user && (P.user.displayName || P.user.username) || '';
      if (nm !== shownName) { shownName = nm; nameEl.textContent = nm; }
    }
    if (big) {
      // 每一級佔一樣長的時間：金額在這一段裡從這一級的門檻滾到下一級的門檻；最後一級滾到實際的贏分，尾巴放慢
      var B = big, nb = B.top + 1, u, seg, fr, lo, hi;
      B.t += raw;
      u = Math.min(1, B.t / B.roll); seg = Math.min(B.top, Math.floor(u * nb)); fr = u * nb - seg;
      lo = seg ? WIN_TIERS[seg].x / B.odds : 0; hi = seg < B.top ? WIN_TIERS[seg + 1].x / B.odds : 1;
      if (seg === B.top) fr = 1 - Math.pow(1 - Math.min(1, fr), 2.4);
      while (B.tier < seg) setTier(B.tier + 1);
      bmf.set(bwVal, '+' + fmt(B.v * (lo + (hi - lo) * fr)), 'big', 0.62);
      if (!B.done) SG.sfx.roll('big', raw, u, B.tier);
      // 滾分期間金幣從上面灑下來（級數越高越密）
      if (!B.done && SG.overlay && (B.rain -= raw) <= 0) { B.rain = 0.11; if (B.tier > 0) SG.overlay.coinRain(B.tier); }
      if (u >= 1 && !B.done) {                      // 滾完：數字彈一下、最後一把金幣
        B.done = true;
        SG.sfx.bigEnd(B.tier);
        replay(bwBox, 'pop');
        if (SG.overlay) SG.overlay.coinBurst(640, 300, 18 + 14 * B.tier, 1.05 + 0.08 * B.tier);
        if (g) g.shake = Math.max(g.shake || 0, 0.4 + 0.12 * B.tier);
      }
      if (B.t >= B.end && !B.out) { B.out = true; bigEl.classList.add('out'); bwEdge.classList.remove('show'); if (B.cb) { B.cb(); B.cb = null; } }
      if (B.t >= B.end + 0.5) { bigEl.className = ''; big = null; }
    }

    if (raw < 0.5 && !skip) { acc += raw; frames++; }  // 切到別的分頁再回來的那一大段不算
    if (acc >= 0.5) {
      var fps = frames / acc, info = SG.gfx.renderer.info.render;
      fpsEl.textContent = Math.round(fps) + ' FPS · ' + info.calls + ' draws · ' + (info.triangles / 1000).toFixed(0) + 'k tris · ' + SG.gfx.w + '×' + SG.gfx.h + ' · ' + (busy / frames).toFixed(0) + ' ms' +   // 程式每幀花的時間：很短卻掉幀，就是顯示卡來不及
        (SG.gfx.mobile ? ' · 最慢 ' + (worst * 1000).toFixed(0) + ' ms' + (capped ? ' · 系統鎖 30' : '') : '');
      // 動態解析度：連續 2 秒低於 52 FPS 才降一級；連續一段時間高於 58 FPS 就升回來。
      // 每降一次，下次要順更久才升（3 → 6 → 最多 10 秒，避免來回跳）；30 秒沒再降級，等待時間就減半，慢慢回到 3 秒（不會玩久了卡在低解析度）。
      // 開場前幾秒不算（著色器編譯、第一次出現的怪物都會卡一下，那不是效能不足）
      runT += acc;
      if (runT > 5 && !qs.get('level') && !SG.warp.on) {              // 換場那幾秒比較重，不能算成效能不足
        if (SG.gfx.mobile) phoneQuality(fps);
        else if (fps < 52) { calm = 0; if (++slow >= 4 && level < LEVELS) { level++; needCalm = Math.min(20, needCalm * 2); quiet = 0; resDirty = true; slow = 0; } }
        else { slow = 0; if (fps > 58 && ++calm >= needCalm && level > minLevel) { level--; resDirty = true; calm = 0; } }
        if ((quiet += acc) >= 30 && needCalm > 6) { needCalm = Math.max(6, needCalm >> 1); quiet = 0; }
      }
      else if (trial) { level = trial.level; resDirty = true; trial = null; }      // 試到一半換場：前後不能比，回到原來那一階
      acc = 0; frames = 0; busy = 0; worst = 0;
    }
    requestAnimationFrame(frame);
  }

  boot().catch(function (err) { fail(err && err.stack ? err.stack : err); });
})();
