/* 自動面板（智能篩選）：玩家勾選要自動鎖定的怪物種類與停止條件，按「確定」開始自動施法。
 * 版面與規則參考公司的魚機專案（面板底圖、按鈕、勾選框、數字是那個專案的圖集 assets/ui/）；
 * 格子裡的怪物圖是 portraits.js 用我們自己的 3D 模型拍的。
 *
 *   點格子      加入／移出清單。左上角的數字是點選的順序，也是鎖定的優先順序（1 最優先）
 *   全選        把還沒選的種類依畫面順序接在清單後面（已經選的順序不變）
 *   重新選擇    清空清單
 *   停止條件    光彈數量、贏得倍率大於指定值、金幣低於／高於指定值。勾選才生效；
 *               數值可以按 − ＋（按住會越跳越快）或直接輸入，改過數值會自動勾選
 *   確定        儲存設定（localStorage）並開始自動施法；沒選任何種類時不能按
 *   ✕           關閉，不儲存這次的修改
 * 金幣的兩個條件每次開啟面板都重設成目前的金幣（低於：最大值 = 目前金幣；高於：最小值 = 目前金幣）。 */
(function () {
  'use strict';
  var SG = window.SG;
  var AP = SG.autoPanel = { isOpen: false };
  var KEY = 'starlight.auto.v1';
  var root, cells = {}, rows = [], okBtn, hintEl;
  var order = [];                                   // 畫面上的排列：倍率高的在前
  var st = { list: [], chk: [false, false, false, false], val: [3000, 10, 0, 0] };
  /* 四個條件：unit = 按一下加減多少；mul = 按住時各階段的倍數 */
  var COND = [
    { label: '光彈數量', min: 1, max: 99999, def: 3000, unit: 1, mul: [1, 2, 5, 20, 100] },
    { label: '大於指定倍率停止', min: 1, max: 99999, def: 10, unit: 1, mul: [1, 1, 2, 5, 20] },
    { label: '小於目標金幣停止', min: 0, max: 999999999, def: 0, unit: 100, mul: [1, 3, 5, 10, 50] },
    { label: '大於目標金幣停止', min: 0, max: 999999999, def: 0, unit: 100, mul: [1, 3, 5, 10, 50] }
  ];
  var fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };
  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!d) return;
      if (Array.isArray(d.list)) st.list = d.list.filter(function (k, i, a) { return SG.TYPE_BY_KEY[k] && a.indexOf(k) === i; });
      if (Array.isArray(d.chk)) for (var i = 0; i < 4; i++) st.chk[i] = !!d.chk[i];
      if (d.shots > 0) st.val[0] = SG.clamp(Math.round(d.shots), COND[0].min, COND[0].max);
      if (d.odds > 0) st.val[1] = SG.clamp(Math.round(d.odds), COND[1].min, COND[1].max);
    } catch (e) { /* 沒有儲存空間（無痕模式…）：用預設值 */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ list: st.list, chk: st.chk, shots: st.val[0], odds: st.val[1] })); } catch (e) { /* 存不了就算了 */ }
  }

  /* ---------- 畫面更新 ---------- */
  function digits(box, n) {
    var s = String(n);
    box.textContent = '';
    for (var i = 0; i < s.length; i++) el('i', 'ap-dg', box).style.backgroundPosition = (-21 * (s.charCodeAt(i) - 48)) + 'px 0';
  }
  function refresh() {
    order.forEach(function (key) {
      var c = cells[key], i = st.list.indexOf(key);
      c.box.classList.toggle('on', i >= 0);
      if (i >= 0) digits(c.num, i + 1);
    });
    rows.forEach(function (r, i) {
      r.chk.classList.toggle('on', st.chk[i]);
      if (document.activeElement !== r.input) r.input.value = fmt(st.val[i]);
    });
    okBtn.disabled = st.list.length === 0;
    hintEl.textContent = st.list.length ? '已選 ' + st.list.length + ' 種　數字越小越優先鎖定' : '請點選要自動鎖定的魔法生物（點選的順序就是優先順序）';
  }
  function setVal(i, v, check) {
    var c = COND[i];
    st.val[i] = SG.clamp(Math.round(v) || 0, c.min, c.max);
    if (check) st.chk[i] = true;
    refresh();
  }

  /* ---------- − ＋ 按住連續加減：越按越快 ---------- */
  var hold = null;
  var STAGE = [0.25, 0.75, 1.5, 2.6], EVERY = [0.2, 0.1, 0.05, 0.03, 0.016];
  function holdStart(i, dir) {
    holdEnd();
    setVal(i, st.val[i] + dir * COND[i].unit, true);
    SG.sfx.play('ui.tick');
    hold = { i: i, dir: dir, t0: performance.now(), next: 0.25 };
    hold.timer = setInterval(function () {
      var t = (performance.now() - hold.t0) / 1000;
      if (t < hold.next) return;
      var lv = 0;
      while (lv < STAGE.length && t >= STAGE[lv]) lv++;
      hold.next = t + EVERY[lv];
      setVal(hold.i, st.val[hold.i] + hold.dir * COND[hold.i].unit * COND[hold.i].mul[lv], true);
      SG.sfx.play('ui.tick');      // 連按很快時，音效引擎會略過太密的
    }, 16);
  }
  function holdEnd() { if (hold) { clearInterval(hold.timer); hold = null; } }

  /* ---------- 建立面板 ---------- */
  AP.init = function (host) {
    if (root) return;
    order = SG.TYPES.slice().sort(function (a, b) { return b.odds - a.odds; }).map(function (t) { return t.key; });
    COND.forEach(function (c, i) { st.val[i] = c.def; });
    load();

    root = el('div', 'ap', host);
    root.id = 'autoPanel';
    var win = el('div', 'ap-win', root);
    el('div', 'ap-title', win, '請選擇自動鎖定的魔法生物');
    var close = el('button', 'ap-close', win);
    close.type = 'button'; close.setAttribute('aria-label', '關閉');
    close.addEventListener('click', AP.close);

    // 怪物格子：一列五格（排版在 css 的 .ap-grid）
    var grid = el('div', 'ap-grid', win);
    order.forEach(function (key) {
      var def = SG.TYPE_BY_KEY[key];
      var box = el('button', 'ap-cell', grid);
      box.type = 'button';
      el('i', 'ap-box', box);
      var img = el('img', 'ap-pic', box);
      img.alt = ''; img.draggable = false;
      if (SG.portraits && SG.portraits.url[key]) img.src = SG.portraits.url[key];
      el('b', 'ap-odds', box, '×' + def.odds);
      var plate = el('span', 'ap-name', box);
      el('em', '', plate, def.name);
      var on = el('i', 'ap-on', box);
      var num = el('span', 'ap-num', on);
      box.addEventListener('click', function () {
        var i = st.list.indexOf(key);
        if (i >= 0) st.list.splice(i, 1); else st.list.push(key);
        SG.sfx.play(i >= 0 ? 'ui.off' : 'ui.on');
        refresh();
      });
      cells[key] = { box: box, num: num, img: img };
    });
    hintEl = el('div', 'ap-hint', win);

    // 停止條件
    var conds = el('div', 'ap-conds', win);
    COND.forEach(function (c, i) {
      var row = el('div', 'ap-row', conds);
      var chk = el('button', 'ap-chk', row);
      chk.type = 'button'; chk.setAttribute('aria-label', c.label);
      var lab = el('span', 'ap-label', row, c.label);
      var minus = el('button', 'ap-minus', row), qty = el('span', 'ap-qty', row), plus = el('button', 'ap-plus', row);
      minus.type = plus.type = 'button';
      minus.setAttribute('aria-label', c.label + ' 減少'); plus.setAttribute('aria-label', c.label + ' 增加');
      el('i', 'ap-qbg', qty);
      var input = el('input', 'ap-input', qty);
      input.type = 'text'; input.inputMode = 'numeric'; input.maxLength = 11; input.autocomplete = 'off'; input.spellcheck = false;
      var toggle = function () { st.chk[i] = !st.chk[i]; SG.sfx.play(st.chk[i] ? 'ui.on' : 'ui.off'); refresh(); };
      chk.addEventListener('click', toggle);
      lab.addEventListener('click', toggle);
      [[minus, -1], [plus, 1]].forEach(function (p) {
        p[0].addEventListener('pointerdown', function (e) {
          e.preventDefault(); input.blur();
          try { p[0].setPointerCapture(e.pointerId); } catch (err) { /* 沒有對應的指標（程式送出的事件）：不影響加減 */ }
          holdStart(i, p[1]);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { p[0].addEventListener(n, holdEnd); });
      });
      // 直接輸入：只收數字；離開輸入框時套用範圍，並自動勾選這個條件
      input.addEventListener('focus', function () { input.value = String(st.val[i]); input.select(); });
      input.addEventListener('input', function () { var d = input.value.replace(/[^0-9]/g, '').slice(0, 9); if (d !== input.value) input.value = d; });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') input.blur(); e.stopPropagation(); });
      input.addEventListener('blur', function () {
        var d = input.value.replace(/[^0-9]/g, '');
        if (d !== '' && parseInt(d, 10) !== st.val[i]) setVal(i, parseInt(d, 10), true);
        else refresh();
      });
      rows.push({ chk: chk, input: input });
    });

    // 按鈕
    var mk = function (cls, text, fn) {
      var b = el('button', 'ap-btn ' + cls, win);
      b.type = 'button';
      el('span', '', b, text);
      b.addEventListener('click', fn);
      return b;
    };
    mk('ap-all', '全　選', function () { SG.sfx.play('ui.click'); order.forEach(function (k) { if (st.list.indexOf(k) < 0) st.list.push(k); }); refresh(); });
    mk('ap-reset', '重新選擇', function () { SG.sfx.play('ui.click'); st.list = []; refresh(); });
    okBtn = mk('ap-ok', '確　定', confirm);
    // 面板蓋住整個畫面：點到面板外不會對遊戲施法
    ['pointerdown', 'pointerup', 'click'].forEach(function (n) { root.addEventListener(n, function (e) { e.stopPropagation(); }); });
    refresh();
  };

  function confirm() {
    if (!st.list.length) return;
    SG.sfx.play('ui.confirm');
    holdEnd();
    save();
    AP.close(true);
    SG.game.startAuto({
      list: st.list.slice(),
      limitShots: st.chk[0], shots: st.val[0],
      stopOdds: st.chk[1], limitOdds: st.val[1],
      stopLess: st.chk[2], less: st.val[2],
      stopMore: st.chk[3], more: st.val[3]
    });
  }

  AP.open = function () {
    if (!root || AP.isOpen) return;
    // 沒按確定就關掉的修改不保留：每次開啟都從儲存的設定開始
    st.list = []; st.chk = [false, false, false, false];
    COND.forEach(function (c, i) { st.val[i] = c.def; });
    load();
    var bal = Math.max(0, Math.floor(SG.game.balance));
    st.val[2] = st.val[3] = bal;
    COND[2].max = bal; COND[3].min = bal;
    order.forEach(function (key) {                 // 頭像是載入時才拍的，這裡補上（面板可能比頭像早建立）
      var c = cells[key];
      if (!c.img.getAttribute('src') && SG.portraits && SG.portraits.url[key]) c.img.src = SG.portraits.url[key];
    });
    AP.isOpen = true;
    SG.sfx.play('ui.open');
    root.classList.add('show');
    refresh();
  };
  AP.close = function (quiet) {                   // quiet：按「確定」關掉的（已經有確認音）
    if (!root || !AP.isOpen) return;
    if (!quiet) SG.sfx.play('ui.close');
    holdEnd();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    AP.isOpen = false;
    root.classList.remove('show');
  };
  /* 開發與測試用：目前面板上的設定 */
  AP.state = st;
})();
