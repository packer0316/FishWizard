/* 開發人員面板：右上角的「開發」鈕，按一下展開、再按一下（或 Esc）收起來。面板開著照樣可以施法。
 *   出獎模式   開關。開 = 每一發光彈打到誰就擊殺誰（game.js 的 G.forceWin），用來看擊殺與特殊表演。
 *              開著的時候「開發」鈕會亮橘光；積分照常算。開遊戲時預設開（config.js 的 CFG.forceWin）
 *   禁生怪物   開關。開 = 不再自動出怪、場上清空（game.js 的 G.setNoSpawn），右上角資訊列的 draws 就只剩場景、主角與後製。
 *              表演中先記著，演完才清；關掉馬上補滿。召喚照樣可以放，用來量單獨一隻要多少。不會記住，重新整理就恢復出怪
 *   禁生特定怪物  按「選擇」在面板左邊打開勾選清單（格子跟自動面板一樣，每格一個勾選框），再按一下、按 ✕ 或 Esc 收起來。
 *              有勾的才會生。取消勾選 = 那一種不再出現、場上的也清掉，其他照常；勾回來馬上補滿。點了就生效，用來量某一種怪物的效能。
 *              「禁生怪物」開著時整份顯示沒勾，這時勾一種 = 只生那一種。清單存在 localStorage（重新整理還在），
 *              怕忘了，禁了幾種會標在「開發」鈕的角落。只有開著開發工具時才會套用
 *   關閉陰影   開關。開 = 場景與怪物都不投影子（gfx.js 的 gfx.setShadows），用來比較陰影吃多少效能；切換當下不會卡。
 *              不會記住，重新整理就恢復有陰影
 *   效能檢測   按「開始」就停格約 20 秒，在這台機器上量出時間花在哪裡，結果排成一頁給人截圖（perfcheck.js）。覺得卡的時候再按
 *   召喚怪物   下拉選單挑種類（分兩欄，依倍率由低到高；會記得上次選的），按「召喚」立刻在場中央放一隻（G.summon），可以連按
 *   切換場景   古堡／廣場／祭壇／宴廳／墓園／圖書館／街道，按了就開始轉場、切過去（worlds.js 的 SG.worlds.go、warp.js）；亮的是目前的場景。
 *              表演進行中先記著（那顆會閃，標題右邊寫「演完切換」），演完才切；再按目前的場景 = 取消。切過去之後自動輪替重新計時
 *   轉場效果   換場時要演哪一種：黑洞（warp.js）或裂縫（rift.js），亮的是目前選的。只是選擇，按上面的場景就看得到；自動輪替也用同一種。
 *              正在播的那一次照原來的播完。選擇存在 localStorage，只有開著開發工具時才會套用；預設看 config.js 的 CFG.warp
 *   畫面亮度   可收合，每次開遊戲都是收起來的。拉桿即時調整後製（曝光、中間調、泛光、暗角）與場景燈光（月光、天光、火盆燈、霧、角色光）。
 *              調過的那一列變金色；雙擊名稱回到預設值，「全部重設」全部回去。調過的值存在 localStorage（重新整理還在）。
 *              「複製數值」把整組數值複製成一行文字，貼給開發者寫回各自的預設值（gfx.js、env.js、config.js）。頭像卡片不受影響
 * 顯示與否：config.js 的 CFG.devTools；網址 ?dev=1 / ?dev=0 可以蓋過它。
 * 底板、勾選框、按鈕沿用自動面板的素材（assets/ui/），怪物小圖是 portraits.js 拍的頭像。 */
(function () {
  'use strict';
  var SG = window.SG;
  var DP = SG.devPanel = { isOpen: false };
  var KEY = 'starlight.dev.v1';
  var btn, root, swWin, swSpawn, swShadow, sel, selRow, selImg, selName, selOdds, list, opts = {}, pick = '', listOpen = false, scenes = {}, sceneState, effects = {};
  var ban, banBtn, banState, banNum, banHint, banOpen = false, cells = {}, sweepT = 0;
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

  /* 一列開關（整列都可以點）：名稱、開／關、勾選框 */
  function toggleRow(name, fn) {
    var r = el('div', 'dv-row dv-toggle', root);
    el('span', 'dv-label', r, name);
    var state = el('span', 'dv-state', r), chk = button('dv-chk', r, name);
    chk.setAttribute('role', 'switch');
    r.addEventListener('click', fn);
    return function (on) {
      chk.classList.toggle('on', on);
      chk.setAttribute('aria-checked', on ? 'true' : 'false');
      state.textContent = on ? '開' : '關'; state.classList.toggle('on', on);
    };
  }

  function refresh() {
    var g = SG.game, def = SG.TYPE_BY_KEY[pick], bans = Object.keys(g.ban).length;
    swWin(g.forceWin); swSpawn(g.noSpawn); swShadow(!SG.gfx.shadows);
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
      var c = cells[t.key], live = !g.barred(t);
      c.el.classList.toggle('off', !live); c.chk.classList.toggle('on', live);
      c.el.setAttribute('aria-checked', live ? 'true' : 'false');
      setPic(c.img, t.key);
    });
    postUI();
    ban.classList.toggle('show', banOpen);
    banBtn.setAttribute('aria-expanded', banOpen ? 'true' : 'false');
    banState.textContent = bans ? bans + ' 種' : '無'; banState.classList.toggle('on', bans > 0);
    banNum.textContent = bans || '';
    banHint.textContent = g.sweep ? '表演中，演完就清掉' : g.noSpawn ? '「禁生怪物」開著，勾一種就只生那一種' : bans ? '不生 ' + bans + ' 種' : '全部都會生';
    clearTimeout(sweepT);
    if (g.sweep) sweepT = setTimeout(refresh, 300);       // 等演完清掉，說明再換回來
    SCENES.forEach(function (s) {
      var on = SG.worlds.current === s[0], b = scenes[s[0]];
      b.classList.toggle('on', on); b.classList.toggle('wait', SG.worlds.pending === s[0]);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    EFFECTS.forEach(function (s) {
      var on = SG.warp.style === s[0], b = effects[s[0]];
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    sceneState.textContent = SG.worlds.pending && SG.worlds.isLocked() ? '演完切換' : '';
    list.classList.toggle('show', listOpen);
    if (listOpen) list.style.top = (selRow.offsetTop + selRow.offsetHeight + 3) + 'px';   // 貼著下拉選單往下展開（下面還有畫面亮度那一段）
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
  function toggleSpawn() {
    var g = SG.game;
    g.setNoSpawn(!g.noSpawn);
    SG.sfx.play(g.noSpawn ? 'ui.on' : 'ui.off');
    SG.hud.toast(!g.noSpawn ? '禁生怪物 關' : g.sweep ? '禁生怪物 開，演完就清場' : '禁生怪物 開');
    refresh();
  }

  function toggleShadow() {
    var off = SG.gfx.shadows;
    SG.gfx.setShadows(!off);
    SG.sfx.play(off ? 'ui.on' : 'ui.off');
    SG.hud.toast(off ? '陰影已關閉' : '陰影已打開');
    refresh();
  }

  /* ---------- 禁生特定怪物 ---------- */
  var BKEY = 'starlight.ban.v1';
  function setBan(keys, sound) {                    // keys = 不生的種類（整份）
    var g = SG.game;
    g.setBan(keys);
    SG.sfx.play(sound);
    try { localStorage.setItem(BKEY, JSON.stringify(keys)); } catch (e) { /* 存不了：重新整理後恢復全部都生 */ }
    refresh();
  }
  function toggleBan(key) {
    var keys = SG.TYPES.filter(SG.game.barred).map(function (t) { return t.key; }), i = keys.indexOf(key);   // 照畫面上沒勾的算
    if (i < 0) keys.push(key); else keys.splice(i, 1);
    setBan(keys, i < 0 ? 'ui.off' : 'ui.on');
  }
  function openBan(on) { banOpen = on; if (on) fxOpen = false; SG.sfx.play(on ? 'ui.open' : 'ui.close'); refresh(); }
  function banUI() {
    ban = el('div', 'dv-ban', root);
    el('div', 'ap-title', ban, '有勾的怪物才會生');
    button('ap-close', ban, '關閉').addEventListener('click', function () { openBan(false); });
    var grid = el('div', 'ap-grid', ban), f = el('div', 'dv-row dv-foot', ban);
    SG.TYPES.slice().sort(function (a, b) { return b.odds - a.odds; }).forEach(function (t) {       // 排列跟自動面板一樣
      var c = button('ap-cell', grid, t.name), im;
      c.setAttribute('role', 'checkbox');
      el('i', 'ap-box', c);
      im = portrait(c); im.className = 'ap-pic';
      el('b', 'ap-odds', c, '×' + t.odds);
      el('em', '', el('span', 'ap-name', c), t.name);
      c.addEventListener('click', function () { toggleBan(t.key); });
      cells[t.key] = { el: c, img: im, chk: el('i', 'dv-chk', c) };
    });
    [['全選', []], ['全不選', SG.TYPES.map(function (t) { return t.key; })]].forEach(function (a) {
      var b = button('dv-go', f);
      el('span', '', b, a[0]);
      b.addEventListener('click', function () { setBan(a[1].slice(), 'ui.click'); });
    });
    banHint = el('span', 'dv-hint', f);
    var saved;
    try { saved = JSON.parse(localStorage.getItem(BKEY) || '[]'); } catch (e) { saved = []; }
    saved = Array.isArray(saved) ? saved.filter(function (k) { return SG.TYPE_BY_KEY[k]; }) : [];
    if (saved.length) SG.game.setBan(saved);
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

  /* ---------- 切換場景 ---------- */
  var SCENES = [['castle', '古堡'], ['square', '廣場'], ['shrine', '祭壇'], ['hall', '宴廳'], ['veilmoor', '墓園'], ['library', '圖書館'], ['street', '街道']];
  function goScene(key) { SG.sfx.play('ui.click'); SG.worlds.go(key); }

  /* ---------- 轉場效果 ---------- */
  var FKEY = 'starlight.warp.v1', EFFECTS = [['hole', '黑洞'], ['rift', '裂縫']];
  function pickWarp(key) {
    SG.sfx.play('ui.click');
    SG.warp.use(key);
    try { localStorage.setItem(FKEY, key); } catch (e) { /* 存不了：下次回到預設的那一種 */ }
    refresh();
  }

  /* ---------- 後製效果 ----------
   * 獨立的一塊，開在面板左邊：現在有用到的後製（gfx.post）一項一個勾選框，當場生效，用來看每一項的樣子和吃多少效能。
   * 開遊戲時只開曝光、電影色調（gfx.js 的 KEEP）；改了不會記住，重新整理就回到預設。跟「禁生特定怪物」的清單在同一個位置，只會開一個 */
  var fxBox, fxBtn, fxState, fxOpen = false, fxRow = {};
  function openPost(on) {
    fxOpen = !!on && DP.isOpen;
    if (fxOpen) banOpen = false;
    SG.sfx.play(fxOpen ? 'ui.open' : 'ui.close');
    refresh();
  }
  function setPost(keys, on) { keys.forEach(function (k) { SG.gfx.post.set(k, on); }); SG.sfx.play(on ? 'ui.on' : 'ui.off'); refresh(); }
  function postUI() {
    var P = SG.gfx.post, off = P.items.filter(function (o) { return P.off[o.key]; }).length;
    P.items.forEach(function (o) {
      var r = fxRow[o.key], on = !P.off[o.key];
      r.el.classList.toggle('off', !on); r.chk.classList.toggle('on', on);
      r.el.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    fxBox.classList.toggle('show', fxOpen);
    fxBtn.setAttribute('aria-expanded', fxOpen ? 'true' : 'false');
    fxState.textContent = off ? '關 ' + off + ' 項' : '全開'; fxState.classList.toggle('on', off > 0);
  }
  function buildPost() {
    var P = SG.gfx.post, keys = P.items.map(function (o) { return o.key; }), r = el('div', 'dv-row dv-toggle', root);
    el('span', 'dv-label', r, '後製效果');
    fxState = el('span', 'dv-state', r);
    fxBtn = button('dv-go dv-pick', r);
    el('span', '', fxBtn, '展開');
    r.addEventListener('click', function () { openPost(!fxOpen); });
    fxBox = el('div', 'dv-post', root);
    var h = el('div', 'dv-row dv-phead', fxBox);
    el('span', 'dv-label', h, '後製效果');
    [['全部開', true], ['全部關', false]].forEach(function (b) {
      var o = button('dv-go dv-pick', h);
      el('span', '', o, b[0]);
      o.addEventListener('click', function () { setPost(keys, b[1]); });
    });
    var x = button('ap-close', h, '關閉');
    x.addEventListener('click', function () { openPost(false); });
    P.items.forEach(function (o) {
      var row = fxRow[o.key] = { el: button('dv-prow', fxBox) };
      row.el.setAttribute('role', 'checkbox');
      row.chk = el('i', 'dv-chk', row.el);
      el('em', '', row.el, o.name); el('span', '', row.el, o.info);
      row.el.addEventListener('click', function () { setPost([o.key], !!P.off[o.key]); });
    });
  }

  /* ---------- 畫面亮度 ----------
   * 每一項：get / set 直接讀寫遊戲裡的值，預設值 = 面板建立時讀到的值（也就是程式裡寫的預設）。localStorage 只存調過的項目 */
  var LKEY = 'starlight.light.v2';
  var lhead, lsec, lightOpen = false;
  function comp() { return SG.gfx.mComp.uniforms; }
  function fog() { return SG.gfx.scene.fog; }
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  var LP = [
    { head: '後製' },
    { k: 'exposure', name: '曝光', min: 0.3, max: 3, step: 0.01, get: function () { return comp().uExposure.value; }, set: function (v) { comp().uExposure.value = v; } },
    { k: 'gamma', name: '中間調', min: 0.6, max: 2, step: 0.01, get: function () { return comp().uGamma.value; }, set: function (v) { comp().uGamma.value = v; } },
    { k: 'bloom', name: '泛光', min: 0, max: 0.6, step: 0.005, dp: 3, get: function () { return comp().uBloom.value; }, set: function (v) { comp().uBloom.value = v; } },
    { k: 'vignette', name: '暗角', min: 0, max: 1, step: 0.01, get: function () { return comp().uVignette.value; }, set: function (v) { comp().uVignette.value = v; } },
    { head: '場景燈光' },
    { k: 'moon', name: '月光', min: 0, max: 10, step: 0.05, get: function () { return SG.env.moon.intensity; }, set: function (v) { SG.env.moon.intensity = v; } },
    { k: 'hemi', name: '天光', min: 0, max: 4, step: 0.05, get: function () { return SG.env.hemi.intensity; }, set: function (v) { SG.env.hemi.intensity = v; } },
    { k: 'fog', name: '霧', min: 0, max: 0.03, step: 0.0005, dp: 4, get: function () { return fog() ? fog().density : 0; }, set: function (v) { if (fog()) fog().density = v; } },
    { k: 'charKey', name: '角色主光', min: 0, max: 4, step: 0.05, get: function () { return SG.cmat.charLight().uCharKey.value.w; }, set: function (v) { SG.cmat.charLight().uCharKey.value.w = v; } },
    { k: 'charFill', name: '角色正面光', min: 0, max: 4, step: 0.05, get: function () { return SG.cmat.charLight().uCharFill.value.w; }, set: function (v) { SG.cmat.charLight().uCharFill.value.w = v; } },
    { k: 'charAmb', name: '角色補光', min: 0, max: 1.5, step: 0.01, get: function () { return SG.cmat.charLight().uCharAmb.value.w; }, set: function (v) { SG.cmat.charLight().uCharAmb.value.w = v; } },
    { k: 'rim', name: '怪物邊緣光', min: 0, max: 3, step: 0.05, get: function () { return SG.mcap.rim || 0; }, set: function (v) { SG.mcap.rim = v; } }
  ];
  function fmt(p, v) { return v.toFixed(p.dp || 2); }
  function lapply(p, v) {
    v = cl(v, p.min, p.max);
    p.set(v); p.v = v;
    p.inp.value = v;
    p.inp.style.setProperty('--p', ((v - p.min) / (p.max - p.min) * 100).toFixed(1) + '%');
    p.val.textContent = fmt(p, v);
    p.mod = Math.abs(v - p.def) > p.step * 0.5;
    p.r.classList.toggle('mod', p.mod);
  }
  function lsave() {
    var o = {};
    LP.forEach(function (p) { if (p.k && p.mod) o[p.k] = p.v; });
    try { localStorage.setItem(LKEY, JSON.stringify(o)); } catch (e) { /* 存不了：只是重新整理後不會保留 */ }
  }
  function setLight(on) {
    lightOpen = !!on;
    lsec.classList.toggle('show', lightOpen);
    lhead.classList.toggle('open', lightOpen);
    lhead.setAttribute('aria-expanded', lightOpen ? 'true' : 'false');
  }
  function copyVals() {
    var t = '畫面亮度：' + LP.filter(function (p) { return p.k; }).map(function (p) { return p.name + ' ' + fmt(p, p.v) + (p.mod ? '＊' : ''); }).join('、');
    function done() { SG.hud.toast('數值已複製'); }
    function fallback() {
      var ta = el('textarea', '', document.body), ok = false;
      ta.value = t; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; ta.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else window.prompt('複製這一行：', t);
    }
    SG.sfx.play('ui.click');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
  }
  function lightUI(parent) {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(LKEY) || '{}') || {}; } catch (e) { saved = {}; }
    lhead = button('dv-lhead', parent);
    el('span', 'dv-label', lhead, '畫面亮度'); el('i', 'dv-arrow', lhead);
    lhead.addEventListener('click', function () { SG.sfx.play('ui.click'); setLight(!lightOpen); });
    lsec = el('div', 'dv-light', parent);
    LP.forEach(function (p) {
      if (p.head) { el('div', 'dv-sub', lsec, p.head); return; }
      p.def = p.get();
      p.r = el('div', 'dv-sl', lsec);
      var nm = el('span', '', p.r, p.name);
      p.inp = el('input', '', p.r); p.val = el('b', '', p.r);
      p.inp.type = 'range'; p.inp.min = p.min; p.inp.max = p.max; p.inp.step = p.step;
      p.inp.setAttribute('aria-label', p.name);
      nm.title = '雙擊：回到預設值 ' + fmt(p, p.def);
      p.inp.addEventListener('input', function () { lapply(p, parseFloat(p.inp.value)); lsave(); });
      p.inp.addEventListener('pointerup', function () { p.inp.blur(); });                 // 放開就交還鍵盤：↑↓ 繼續調押注
      p.inp.addEventListener('keydown', function (e) { if (e.key !== 'Escape') e.stopPropagation(); });
      nm.addEventListener('dblclick', function () { lapply(p, p.def); lsave(); });
      lapply(p, typeof saved[p.k] === 'number' ? saved[p.k] : p.def);
    });
    var f = el('div', 'dv-row dv-foot', lsec), b1 = button('dv-go', f), b2 = button('dv-go', f);
    el('span', '', b1, '全部重設'); el('span', '', b2, '複製數值');
    b1.addEventListener('click', function () {
      LP.forEach(function (p) { if (p.k) lapply(p, p.def); });
      lsave(); SG.sfx.play('ui.click'); SG.hud.toast('畫面亮度已重設');
    });
    b2.addEventListener('click', copyVals);
    setLight(false);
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
    banNum = el('i', 'dv-num', btn);

    root = el('div', '', host);
    root.id = 'devPanel';
    // 滑鼠點完不留鍵盤焦點：不然接著按住空白鍵施法，放開時會再按到一次剛才點的那一個（拉桿要能拖，除外）
    [btn, root].forEach(function (p) { p.addEventListener('mousedown', function (e) { if (e.target.tagName !== 'INPUT') e.preventDefault(); }); });
    // 1. 出獎模式、禁生怪物、禁生特定怪物、關閉陰影、效能檢測、找掉幀原因、後製效果
    swWin = toggleRow('出獎模式', toggleWin);
    swSpawn = toggleRow('禁生怪物', toggleSpawn);
    var r1 = el('div', 'dv-row dv-toggle', root);
    el('span', 'dv-label', r1, '禁生特定怪物');
    banState = el('span', 'dv-state', r1);
    banBtn = button('dv-go dv-pick', r1);
    el('span', '', banBtn, '選擇');
    r1.addEventListener('click', function () { openBan(!banOpen); });
    banUI();
    swShadow = toggleRow('關閉陰影', toggleShadow);
    var rc = el('div', 'dv-row dv-toggle', root);
    el('span', 'dv-label', rc, '效能檢測');
    el('span', '', button('dv-go dv-pick', rc), '開始');
    rc.addEventListener('click', function () { SG.sfx.play('ui.click'); DP.close(); SG.perfcheck.run(); });
    var rh = el('div', 'dv-row dv-toggle', root);
    el('span', 'dv-label', rh, '找掉幀原因');
    el('span', '', button('dv-go dv-pick', rh), '開始');
    rh.addEventListener('click', function () { SG.sfx.play('ui.click'); DP.close(); SG.perfcheck.hunt(); });
    buildPost();
    // 2. 召喚怪物：下拉選單 + 召喚
    el('div', 'dv-label dv-head', root, '召喚怪物');
    var r2 = selRow = el('div', 'dv-row', root);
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
    // 3. 切換場景：自動輪替換了場景，亮著的那一顆也要跟著換
    var h3 = el('div', 'dv-row dv-head', root);
    el('span', 'dv-label', h3, '切換場景');
    sceneState = el('span', 'dv-state on', h3);
    var r3 = el('div', 'dv-row dv-scene', root);
    SCENES.forEach(function (s) {
      var b = scenes[s[0]] = button('dv-go', r3);
      el('span', '', b, s[1]);
      b.addEventListener('click', function () { goScene(s[0]); });
    });
    SG.worlds.onChange = refresh;
    var r4 = el('div', 'dv-row dv-scene dv-fx', root), saved = null;
    el('span', 'dv-label', r4, '轉場效果');
    EFFECTS.forEach(function (s) {
      var b = effects[s[0]] = button('dv-go', r4);
      el('span', '', b, s[1]);
      b.addEventListener('click', function () { pickWarp(s[0]); });
    });
    try { saved = localStorage.getItem(FKEY); } catch (e) { saved = null; }
    if (saved && !SG.qs.get('warp')) SG.warp.use(saved);        // 網址有指定的話，以網址為準
    // 4. 畫面亮度
    lightUI(root);

    // 選單開著時點到別的地方（包括遊戲畫面）：收起選單
    document.addEventListener('pointerdown', function (e) {
      if (listOpen && !list.contains(e.target) && !sel.contains(e.target)) setList(false);
    }, true);
    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !DP.isOpen) return;
      if (listOpen) setList(false); else if (banOpen) openBan(false); else if (fxOpen) openPost(false); else DP.close();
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
    DP.isOpen = false; listOpen = banOpen = fxOpen = false;
    SG.sfx.play('ui.close');
    root.classList.remove('show');
    refresh();
  };
})();
