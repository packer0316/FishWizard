/* 說明頁：只介紹有特殊表演（開獎）的 BOSS —— 一頁一隻：開獎畫面的截圖、頭像、名稱、表演名稱、最高倍數、兩三行說明。
 * 版面參考公司魚機專案的說明頁（一頁一隻、左右翻頁、下方頁碼點）；底圖、關閉鈕沿用自動面板的素材，翻頁鈕是那個專案的側邊拉頁鈕。
 *   開獎畫面  assets/help/<種類>.jpg（tools/help_shots.js 從遊戲裡拍的；表演改了就重拍）
 *   頭像      portraits.js 用我們自己的 3D 模型拍的
 *   最高倍數  shows.js 的總倍率分佈（SG.shows.dist）裡最大的那個值，改了倍率表這裡會跟著變
 * 頁序：最高倍數高的在前。翻頁：左右鈕、頁碼點、鍵盤 ← →、在圖上左右滑；Esc / H 關閉。 */
(function () {
  'use strict';
  var SG = window.SG;
  var HP = SG.helpPanel = { isOpen: false };
  /* 每隻 BOSS 的說明（兩到四行，只講開獎時發生什麼事；\n = 換行，一行不要超過 18 個字） */
  var TEXT = {
    clown: '鑽進他的飛鏢袋，來到深夜酒館，\n五秒內點一下射出飛鏢，三到七支定輸贏。\n鏢一出手就熄燈，射中什麼慢慢瞇出來，\n最後分數 × 乘倍，全部帶走。',
    hippogriff: '鑽進巫師的眼睛，飛上雲巔石臺，\n按住蓄力、放開對轟，四到八回合定勝負。\n打贏就掉錢或卷軸：卷軸裡是金額或乘倍，\n最後分數 × 乘倍，全部帶走。',
    hydra: '九顆頭輪流竄出去咬住獵物，\n再被落雷一顆顆斬落，倍率一路往上加。\n九首斬完，升起大獎轉盤「星輝命輪」，\n剩下的獎勵全部從轉盤派出。',
    dragon: '升空噴火、俯衝重擊中庭，\n落石拼成拉霸機，噴火轉三次。',
    miser: '錢袋裡藏著五張牌，\n抽到數字就拿走獎金的倍數，\n抽到鬼牌，斷頭刀落下。',
    giant: '砸地震出兩顆點數骰與一顆倍數骰，\n點數合計 × 倍數 ＝ 總倍率。\n最後砸碎骰子，把震暈的怪物一起掀飛。',
    werewolf: '仰天長嚎，嚇住附近的怪物，\n接著一隻接一隻撲過去撕裂，\n連飛在空中的也逃不掉。',
    treant: '俯身張開雙掌貼地施法，\n魔藤纏住附近的怪物，吸取魔力。\n其中幾隻會被高藤貫穿、舉上半空。',
    dryad: '伸出右手，以念力喚醒樹根，\n魔藤纏住附近的怪物，吸取魔力。\n其中幾隻會被高藤貫穿、舉上半空。',
    cockatrice: '凝視掃過整個中庭，\n場上的怪物全部石化、定住數秒，\n石像照樣打得到；\n離牠近的幾隻當場碎裂。',
    chest: '寶箱一輪輪集氣、噴出金光，\n一次比一次大，直到累垮倒下。\n噴得越多次，獎勵越高。',
    wraith: '提燈甩出靈魂鎖鏈，\n一隻接一隻鎖住附近的怪物；\n鎖鏈收到底的那一刻全部炸開，一起派彩。'
  };
  var root, pageEl, shot, pic, nameEl, showEl, oddsEl, descEl, dots, pages = [], cur = 0, tx = null;
  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function button(cls, parent, label) { var b = el('button', cls, parent); b.type = 'button'; b.setAttribute('aria-label', label); return b; }

  HP.init = function (host) {
    if (root) return;
    var S = SG.shows;
    // 有表演、有說明的種類，最高倍數高的在前（一樣高再比本身的倍率）
    pages = SG.TYPES.filter(function (t) { return t.special && TEXT[t.key] && S && S.SHOWS && S.SHOWS[t.key]; })
      .map(function (t) {
        var d = S.dist ? S.dist(t.key) : null;
        return { def: t, title: S.SHOWS[t.key].title, max: d ? Math.max.apply(null, d.vals) : t.odds, text: TEXT[t.key] };
      })
      .sort(function (a, b) { return b.max - a.max || b.def.odds - a.def.odds; });
    root = el('div', 'ap hp', host);
    root.id = 'helpPanel';
    var win = el('div', 'ap-win', root);
    el('div', 'ap-title', win, 'BOSS 說明');
    button('ap-close', win, '關閉').addEventListener('click', HP.close);
    pageEl = el('div', 'hp-page', win);
    var frame = el('div', 'hp-shot', pageEl);
    shot = el('img', '', frame); shot.alt = ''; shot.draggable = false;
    var info = el('div', 'hp-info', pageEl);
    var head = el('div', 'hp-head', info);
    pic = el('img', 'hp-pic', head); pic.alt = ''; pic.draggable = false;
    var nm = el('div', 'hp-nm', head);
    nameEl = el('div', 'hp-name', nm);
    showEl = el('div', 'hp-show', nm);
    var odds = el('div', 'hp-odds', info);
    el('em', '', odds, '最高');
    oddsEl = el('span', 'bmf', odds);
    el('em', '', odds, '倍');
    descEl = el('p', 'hp-desc', info);
    dots = el('div', 'hp-dots', win);
    pages.forEach(function (p, i) {
      var d = button('', dots, p.def.name);
      d.addEventListener('click', function () { go(i); });
    });
    button('hp-arrow hp-prev', root, '上一頁').addEventListener('click', function () { go(cur - 1); });
    button('hp-arrow hp-next', root, '下一頁').addEventListener('click', function () { go(cur + 1); });
    // 在圖上左右滑也能翻頁
    frame.addEventListener('pointerdown', function (e) { tx = e.clientX; });
    frame.addEventListener('pointerup', function (e) {
      if (tx === null) return;
      var dx = (e.clientX - tx) / (root.getBoundingClientRect().width / 1280 || 1);
      tx = null;
      if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
    });
    root.addEventListener('click', function (e) { if (e.target === root) HP.close(); });
    ['pointerdown', 'pointerup', 'click'].forEach(function (n) { root.addEventListener(n, function (e) { e.stopPropagation(); }); });
  };

  function show(i) {
    var p = pages[i], key = p.def.key;
    cur = i;
    shot.src = 'assets/help/' + key + '.jpg';
    var u = SG.portraits && SG.portraits.url[key];
    if (u) pic.src = u; else pic.removeAttribute('src');
    nameEl.textContent = p.def.name;
    showEl.textContent = '「' + p.title + '」';
    SG.bmf.set(oddsEl, String(p.max), 'win', 0.62);
    descEl.textContent = p.text;
    for (var j = 0; j < dots.children.length; j++) dots.children[j].classList.toggle('on', j === i);
  }
  /* 翻到第 i 頁（頭尾相接）：舊的往一邊滑出去、新的從另一邊滑進來 */
  function go(i) {
    if (!pages.length) return;
    var n = pages.length, to = ((i % n) + n) % n;
    if (to === cur) return;
    SG.sfx.play('ui.page');
    var dir = (i > cur) ? 1 : -1;
    show(to);
    pageEl.classList.remove('in-l', 'in-r'); void pageEl.offsetWidth;
    pageEl.classList.add(dir > 0 ? 'in-r' : 'in-l');
  }
  HP.next = function () { go(cur + 1); };
  HP.prev = function () { go(cur - 1); };
  HP.open = function () {
    if (!root || HP.isOpen || !pages.length) return;
    HP.isOpen = true;
    SG.sfx.play('ui.open');
    show(cur);
    pageEl.classList.remove('in-l', 'in-r');
    root.classList.add('show');
  };
  HP.close = function () {
    if (!root || !HP.isOpen) return;
    HP.isOpen = false;
    SG.sfx.play('ui.close');
    root.classList.remove('show');
  };
})();
