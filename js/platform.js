/* 金碟遊樂場（GoldSaucer）平台：擊殺積分與排行榜。
 *   積分 = 贏得的金幣 × CFG.scoreK。只有打死怪物才有分（特殊表演波及的也算），一路累積、不會歸零。
 *   累積總分存在平台的雲端存檔（key "score"），也送到排行榜。平台的排行榜每人只留最高分，
 *   總分只增不減，所以榜上永遠是最新的累積總分。
 *   不用帶入紅鑽：遊戲用的是體驗金幣（config.js 的 startBalance / refill），goldsaucer.json 也沒有宣告 currency。
 *   沒登入（試玩）：積分只存在這台裝置，不能上榜。直接開 index.html（沒有平台）時一樣只存在本機。
 *   送出時機：有新分數時每 15 秒一次、畫面切到背景時、離開遊戲前（onBeforeLeave）。 */
(function () {
  'use strict';
  var SG = window.SG, CFG = SG.CFG;
  var GS = window.GoldSaucer || null;
  var KEY = 'score', LOCAL = 'wizardwar.score';
  /* base = 存檔裡的總分；session = 這次開遊戲之後打到的分數（存檔還沒讀回來之前打到的也不會丟） */
  var base = 0, session = 0, dirty = false, busy = null, epoch = 0;
  var P = SG.platform = {
    on: !!GS, ready: false, user: null, trial: true, preview: false,
    get total() { return base + session; }
  };

  P.add = function (win) {
    if (!(win > 0) || (SG.game && SG.game.showcase)) return;
    session += Math.round(win * CFG.scoreK);
    dirty = true;
  };

  function readLocal() { try { return Math.max(0, +localStorage.getItem(LOCAL) || 0); } catch (e) { return 0; } }
  function writeLocal(v) { try { localStorage.setItem(LOCAL, String(v)); } catch (e) { /* 無痕模式：存不了就算了 */ } }
  function setUser(u, trial) { P.user = u || null; P.trial = !!trial || !P.user; }

  async function load() {
    var my = ++epoch, v = 0;
    P.ready = false;
    if (GS) { try { v = Math.max(0, +(await GS.saves.get(KEY)) || 0); } catch (e) { v = 0; } }
    else v = readLocal();
    if (my !== epoch) return;                    // 讀取中換了帳號：以新的那次為準
    base = v;
    P.ready = true;
  }

  /* 存檔 → 送排行榜。失敗就留著下次再送 */
  function flush() {
    if (busy) return busy;
    if (!P.ready || !dirty) return Promise.resolve();
    dirty = false;
    var v = base + session, my = epoch;
    busy = (async function () {
      try {
        if (!GS) { writeLocal(v); return; }
        await GS.saves.set(KEY, String(v));
        if (P.trial || P.preview) return;
        var r = await GS.scores.submit(v);
        // 排行榜上的最高分比存檔高（存檔沒寫成功過）：以排行榜為準，總分不會倒退
        if (my === epoch && r && r.best > base + session) { base = r.best - session; dirty = true; }
      } catch (e) { if (my === epoch) dirty = true; }
    })().finally(function () { busy = null; });
    return busy;
  }
  P.flush = flush;

  P.top = function (n) {
    if (!GS) return Promise.reject(new Error('noPlatform'));
    return GS.scores.top(n || 10);
  };

  P.init = async function () {
    if (GS) {
      try {
        var r = await GS.init();
        setUser(r && r.user, r && r.trial); P.preview = !!(r && r.preview);
      } catch (e) { setUser(null, true); }
      if (GS.on) {
        GS.on('userChanged', function (e) {
          setUser(e && e.user, e && e.trial);
          session = 0; dirty = false;            // 換帳號：分數從新帳號的存檔接著算
          load();
        });
        GS.on('visibilityChanged', function (e) { if (e && e.visible === false) flush(); });
      }
      // 離開前把最後的分數送出去（最多等 6 秒；平台的期限是 8 秒，逾時會擋住離開）
      if (GS.onBeforeLeave) GS.onBeforeLeave(function () {
        var send = flush().then(flush);
        return Promise.race([send, new Promise(function (r) { setTimeout(r, 6000); })]).then(function () { return true; });
      });
    } else {
      window.addEventListener('pagehide', function () { if (dirty) writeLocal(base + session); });
    }
    await load();
    setInterval(flush, 15000);
  };
})();
