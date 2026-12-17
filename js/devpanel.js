/* 開發人員面板：右上角的「開發」鈕，按一下展開、再按一下（或 Esc）收起來。面板開著照樣可以施法。
 *   出獎模式   開關。開 = 每一發光彈打到誰就擊殺誰（game.js 的 G.forceWin），用來看擊殺與特殊表演。
 *              開著的時候「開發」鈕會亮橘光；積分照常算。開遊戲時預設開（config.js 的 CFG.forceWin）
 *   召喚怪物   下拉選單挑種類（會記得上次選的），按「召喚」立刻在場中央放一隻（G.summon），可以連按
 * 顯示與否：config.js 的 CFG.devTools；網址 ?dev=1 / ?dev=0 可以蓋過它。
 * 底板、勾選框、按鈕沿用自動面板的素材（assets/ui/），怪物小圖是 portraits.js 拍的頭像。 */
(function () {
  'use strict';
  var SG = window.SG;
  var DP = SG.devPanel = { isOpen: false };
  var KEY = 'starlight.dev.v1';
  var btn, root, chk, state, sel, selImg, selName, selOdds, list, opts = {}, pick = '', listOpen = false;
  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function button(cls, parent, label) {
    var b = el('button', cls, parent);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    return b;
  }
  function portrait(parent) { var im = el('img', '', parent); im.alt = ''; im.draggable = false; return im; }
  function setPic(img, key) {                       // 頭像是載入時才拍的：有了才填，沒有就先空著
    var u = SG.portraits && SG.portraits.url[key];
    if (u && img.getAttribute('src') !== u) img.src = u;
  }

  function refresh() {
    var g = SG.game, def = SG.TYPE_BY_KEY[pick];
    chk.classList.toggle('on', g.forceWin);
    chk.setAttribute('aria-checked', g.forceWin ? 'true' : 'false');
    state.textContent = g.forceWin ? '開' : '關'; state.classList.toggle('on', g.forceWin);
    btn.classList.toggle('on', DP.isOpen);
    btn.classList.toggle('win', g.forceWin);          // 出獎模式開著：面板收起來也看得出來
    btn.setAttribute('aria-expanded', DP.isOpen ? 'true' : 'false');
    selName.textContent = def.name; selOdds.textContent = '×' + def.odds;
    setPic(selImg, pick);
    SG.TYPES.forEach(function (t) {
      var o = opts[t.key];
      o.el.classList.toggle('on', t.key === pick);
      o.el.setAttribute('aria-selected', t.key === pick ? 'true' : 'false');
      setPic(o.img, t.key);
    });
    list.classList.toggle('show', listOpen);
    sel.classList.toggle('open', listOpen);
    sel.setAttribute('aria-expanded', listOpen ? 'true' : 'false');
  }
  function setList(on) { listOpen = !!on && DP.isOpen; refresh(); }

  function toggleWin() {
    var g = SG.game;
    g.setForceWin(!g.forceWin);
    SG.sfx.play(g.forceWin ? 'ui.on' : 'ui.off');
    SG.hud.toast(g.forceWin ? '出獎模式 開' : '出獎模式 關');
    refresh();
  }
  function choose(key) {
    pick = key;
    SG.sfx.play('ui.click');
    try { localStorage.setItem(KEY, key); } catch (e) { /* 存不了就算了：下次從預設的那一種開始 */ }
    setList(false);
  }
  function summon() {
    var C = SG.CREATURES[pick];
    setList(false);
    if (!SG.game.summon(pick)) SG.hud.toast(C && C.ready ? '場上滿了，召喚不出來' : SG.TYPE_BY_KEY[pick].name + ' 還沒準備好');
  }

  DP.init = function (host) {
    if (btn) return;
    var q = SG.qs.get('dev');
    if (q !== null ? q === '0' : !SG.CFG.devTools) return;
    try { pick = localStorage.getItem(KEY) || ''; } catch (e) { pick = ''; }
    if (!SG.TYPE_BY_KEY[pick]) pick = SG.TYPES[SG.TYPES.length - 1].key;      // 預設：倍率最高的那一種

    btn = button('', host, '開發人員面板');
    btn.id = 'btnDev'; btn.textContent = '開發';
    btn.addEventListener('click', function () { if (DP.isOpen) DP.close(); else DP.open(); });

    root = el('div', '', host);
    root.id = 'devPanel';
    // 1. 出獎模式（整列都可以點）
    var r1 = el('div', 'dv-row dv-toggle', root);
    el('span', 'dv-label', r1, '出獎模式');
    state = el('span', 'dv-state', r1);
    chk = button('dv-chk', r1, '出獎模式');
    chk.setAttribute('role', 'switch');
    r1.addEventListener('click', toggleWin);
    // 2. 召喚怪物：下拉選單 + 召喚
    el('div', 'dv-label dv-head', root, '召喚怪物');
    var r2 = el('div', 'dv-row', root);
    sel = button('dv-sel', r2, '選擇要召喚的魔法生物');
    sel.setAttribute('aria-haspopup', 'listbox');
    selImg = portrait(sel); selName = el('em', '', sel); selOdds = el('b', '', sel); el('i', 'dv-arrow', sel);
    sel.addEventListener('click', function () { SG.sfx.play('ui.click'); setList(!listOpen); });
    var go = button('dv-go', r2);
    el('span', '', go, '召喚');
    go.addEventListener('click', summon);
    list = el('div', 'dv-list', root);
    list.setAttribute('role', 'listbox');
    SG.TYPES.forEach(function (t) {
      var o = button('dv-opt', list);
      o.setAttribute('role', 'option');
      var im = portrait(o);
      el('em', '', o, t.name); el('b', '', o, '×' + t.odds);
      o.addEventListener('click', function () { choose(t.key); });
      opts[t.key] = { el: o, img: im };
    });

    // 選單開著時點到別的地方（包括遊戲畫面）：收起選單
    document.addEventListener('pointerdown', function (e) {
      if (listOpen && !list.contains(e.target) && !sel.contains(e.target)) setList(false);
    }, true);
    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !DP.isOpen) return;
      if (listOpen) setList(false); else DP.close();
    });
    refresh();
  };

  DP.open = function () {
    if (!root || DP.isOpen) return;
    DP.isOpen = true;
    SG.sfx.play('ui.open');
    root.classList.add('show');
    refresh();
  };
  DP.close = function () {
    if (!root || !DP.isOpen) return;
    DP.isOpen = false; listOpen = false;
    SG.sfx.play('ui.close');
    root.classList.remove('show');
    refresh();
  };
})();
