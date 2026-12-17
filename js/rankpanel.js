/* 排行榜面板：平台排行榜的前 10 名（左右各五名）＋自己的累積積分與名次。
 * 底圖、關閉鈕沿用自動面板的素材（assets/ui/），數字用金色點陣字。
 * 名次：前 100 名裡找得到自己就顯示第幾名，找不到顯示「未進前 100 名」。 */
(function () {
  'use strict';
  var SG = window.SG, P = SG.platform;
  var RP = SG.rankPanel = { isOpen: false };
  var root, list, meScore, meRank, msg, seq = 0;
  var fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };
  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  RP.init = function (host) {
    if (root) return;
    root = el('div', 'ap rk', host);
    root.id = 'rankPanel';
    var win = el('div', 'ap-win', root);
    el('div', 'ap-title', win, '積分排行榜');
    var close = el('button', 'ap-close', win);
    close.type = 'button'; close.setAttribute('aria-label', '關閉');
    close.addEventListener('click', RP.close);
    list = el('ol', 'rk-list', win);
    msg = el('div', 'rk-msg', win);
    var me = el('div', 'rk-me', win);
    el('em', '', me, '我的積分');
    meScore = el('span', 'bmf', me);
    meRank = el('b', '', me);
    el('div', 'rk-note', win, '擊殺得分 ＝ 押注 × 倍率 × ' + SG.CFG.scoreK);
    root.addEventListener('click', function (e) { if (e.target === root) RP.close(); });
    ['pointerdown', 'pointerup', 'click'].forEach(function (n) { root.addEventListener(n, function (e) { e.stopPropagation(); }); });
  };

  function row(e, mine) {
    var li = el('li', 'rk-row' + (e.rank <= 3 ? ' top' + e.rank : '') + (mine ? ' me' : ''), list);
    el('span', 'rk-no', li, String(e.rank));
    var av = el('span', 'rk-av', li);
    if (e.avatarUrl) { var img = el('img', '', av); img.alt = ''; img.src = e.avatarUrl; img.draggable = false; }
    else av.textContent = (e.displayName || e.username || '?').slice(0, 1);
    el('span', 'rk-name', li, e.displayName || e.username || '—');
    SG.bmf.set(el('span', 'bmf rk-score', li), fmt(e.score), 'win', 0.36);
  }

  function showMe(rankText) {
    SG.bmf.set(meScore, fmt(P.total), 'win', 0.46);
    meRank.textContent = rankText || '';
  }

  async function refresh() {
    var my = ++seq;
    list.textContent = '';
    msg.textContent = '';
    showMe('');
    if (!P.on) { msg.textContent = '在金碟遊樂場上遊玩才有排行榜'; return; }
    if (P.trial) { msg.textContent = '登入金碟遊樂場後，積分才會登上排行榜'; showMe('試玩中'); return; }
    msg.textContent = '讀取中…';
    await P.flush();                                // 先把最新的分數送上去，名次才會對
    var top;
    try { top = await P.top(100); } catch (e) { if (my === seq) msg.textContent = '排行榜暫時讀不到，請稍後再試'; return; }
    if (my !== seq) return;
    msg.textContent = top.length ? '' : '還沒有人上榜，快去打倒魔法生物！';
    var uname = P.user && P.user.username, mine = null;
    top.forEach(function (e) { if (uname && e.username === uname) mine = e; });
    top.slice(0, 10).forEach(function (e) { row(e, e === mine); });
    showMe(mine ? '第 ' + mine.rank + ' 名' : P.total > 0 ? '未進前 100 名' : '還沒有分數');
  }

  RP.open = function () {
    if (!root || RP.isOpen) return;
    RP.isOpen = true;
    SG.sfx.play('ui.open');
    root.classList.add('show');
    refresh();
  };
  RP.close = function () {
    if (!root || !RP.isOpen) return;
    RP.isOpen = false;
    SG.sfx.play('ui.close');
    seq++;
    root.classList.remove('show');
  };
})();
