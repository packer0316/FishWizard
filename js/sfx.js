/* 音效引擎（Web Audio）
 *   素材：assets/pack_sfx.js（tools/sfx_build.py 產生：網路上的 CC0 素材剪輯、疊層、響度對齊後轉成 mp3，再用 base64 內嵌），
 *         胖小丑大獎的另外一包：assets/pack_sfx_clown.js（tools/sfx_clown.py）。鍵名格式一樣，全部一起解碼。
 *         跟貼圖一樣放在 .js 裡，雙擊 index.html（file://）也能用。每個素材可以有好幾個變體，輪流挑、不會連續重複同一個。
 *   SG.sfx.play(事件, o)：單發。o = { x, y, z：世界座標（依畫面位置分左右聲道、依距離衰減）, gain：音量倍數, pitch：速率倍數, delay：延遲秒數 }
 *   SG.sfx.loop(事件, o)：持續音，回傳 h：h.set({ gain, pitch, x, y, z }) 可以每幀呼叫（會平滑過渡）、h.stop(淡出秒數)。
 *                       沒有聲音（靜音、還沒點過畫面）時回傳空殼，照樣可以 set / stop。忘了 stop 的話 o.life 秒（預設 40）後自己停。
 *   SG.sfx.duck(db, 秒數, [分組])：大獎、表演的高潮把施法與命中聲壓低，重點聲音才出得來。
 *   CUES：每個事件的混音設定 — a = 用哪個素材（省略 = 跟事件同名）、v = 音量 dB、b = 分組、max = 同時最多幾個（超過就把最舊的收掉）、
 *         gap = 兩次之間最少隔幾秒（太密的直接略過）、pv = 音高隨機 ±半音、p = 固定移調（半音）、duck = [dB, 秒]：響的時候自動把酒館（room）壓低。
 *   分組（bus）：ui 介面、fx 施法與命中、voice 怪物、show 表演、win 贏分、room 酒館的人聲與音樂；最後經過壓縮器當限制器，疊再多也不會破音。
 *   瀏覽器規定使用者先點過畫面才能出聲：第一次 pointerdown / keydown 時才開始。切到別的分頁會暫停。
 *   右上角的喇叭鈕（或 M 鍵）切換靜音，記在 localStorage（starlight.sound.v1）。 */
(function () {
  'use strict';
  var SG = window.SG;
  var KEY = 'starlight.sound.v1';
  var X = SG.sfx = { muted: false, vol: 0.9, count: {}, missing: {} };
  var ctx = null, master = null, lim = null, bus = {}, BUF = {}, act = {}, last = {}, prev = {}, ducks = [], loops = [];
  var P = [0, 0, 0, 0];
  try { var sv = JSON.parse(localStorage.getItem(KEY) || '{}'); X.muted = !!sv.muted; if (sv.vol >= 0 && sv.vol <= 1) X.vol = sv.vol; } catch (e) { /* 無痕模式之類：用預設 */ }

  var BUS = { ui: -2, fx: -3, voice: 0, show: 0, win: 0, room: 0 };
  var C = {};
  function cue(names, o) { names.split(' ').forEach(function (n) { C[n] = o; }); }
  /* ---------- 混音表 ---------- */
  // 介面
  // 按鈕：舊時代 RPG 的書本、紙張、皮革聲，小小的、淡淡的
  cue('ui.click', { v: -13, b: 'ui', max: 2, gap: 0.04, pv: 0.5 });
  cue('ui.open', { v: -11, b: 'ui', max: 2 });
  cue('ui.close', { v: -12, b: 'ui', max: 2 });
  cue('ui.on', { v: -12, b: 'ui', max: 2 });
  cue('ui.off', { v: -14, b: 'ui', max: 2 });
  cue('ui.page', { v: -11, b: 'ui', max: 2, pv: 0.5 });
  cue('ui.tick', { v: -15, b: 'ui', max: 3, gap: 0.045, pv: 0.5 });
  cue('ui.bet', { v: -12, b: 'ui', max: 2, gap: 0.04, pv: 0.5 });
  cue('ui.deny', { v: -13, b: 'ui', max: 1, gap: 0.2 });
  cue('ui.confirm', { v: -10, b: 'ui', max: 1 });
  cue('ui.lock', { v: -10, b: 'ui', max: 2, gap: 0.08 });
  cue('ui.weapon', { v: -11, b: 'ui', max: 1 });
  cue('ui.notice', { v: -13, b: 'ui', max: 1, gap: 0.5 });
  cue('ui.gift', { v: -9, b: 'ui', max: 1 });
  cue('ui.summon', { a: 'magic.swell', v: -6, b: 'ui', max: 2 });
  // 施法、命中
  cue('cast', { v: -15, b: 'fx', max: 4, pv: 1.2 });
  cue('cast.heavy', { v: -13, b: 'fx', max: 2, pv: 1 });
  cue('spread.charge', { v: -15, b: 'fx', max: 1 });
  cue('spread.cast', { v: -12, b: 'fx', max: 2, pv: 0.8 });
  cue('hit', { v: -11, b: 'fx', max: 5, gap: 0.025, pv: 1.5 });
  cue('spread.hit', { v: -10, b: 'fx', max: 2, pv: 0.8 });
  cue('zap', { v: -15, b: 'fx', max: 4, gap: 0.03, pv: 2 });
  cue('bounce', { v: -15, b: 'fx', max: 2, gap: 0.05, pv: 2 });
  cue('fizzle', { v: -20, b: 'fx', max: 2, gap: 0.08, pv: 2 });
  cue('ground', { v: -17, b: 'fx', max: 2, gap: 0.06, pv: 2 });
  // 擊殺（依體型分級）＋ 各種怪物的聲音
  cue('kill.0', { v: -10, b: 'fx', max: 4, gap: 0.02, pv: 1.5 });
  cue('kill.1', { v: -7, b: 'fx', max: 3, pv: 1 });
  cue('kill.2', { v: -5, b: 'fx', max: 2, pv: 0.8 });
  cue('kill.3', { v: -3, b: 'fx', max: 2 });
  cue('die.book', { v: -9, b: 'voice', max: 3, gap: 0.04, pv: 1.5 });
  cue('die.fairy', { v: -10, b: 'voice', max: 3, gap: 0.04, pv: 1.5 });
  cue('die.owl', { v: -9, b: 'voice', max: 2, pv: 1 });
  cue('die.brownie', { v: -8, b: 'voice', max: 2, pv: 1 });
  cue('die.snowling', { a: 'die.brownie', p: -4, v: -10, b: 'voice', max: 2, pv: 1 });
  cue('die.pumpkin', { a: 'die.chest', p: 5, v: -12, b: 'voice', max: 2, pv: 1 });
  cue('die.gargoyle', { v: -7, b: 'voice', max: 2, pv: 1 });
  cue('die.wraith', { v: -7, b: 'voice', max: 2, pv: 1 });
  cue('die.chest', { v: -7, b: 'voice', max: 2, pv: 0.5 });
  cue('die.cockatrice', { v: -7, b: 'voice', max: 2, pv: 0.5 });
  cue('die.dryad', { a: 'die.treant', v: -6, b: 'voice', max: 2, pv: 0.5 });
  cue('die.treant', { v: -6, b: 'voice', max: 2, pv: 0.5 });
  cue('die.werewolf', { v: -6, b: 'voice', max: 2, pv: 0.5 });
  cue('die.giant', { v: -5, b: 'voice', max: 2, pv: 0.5 });
  cue('die.dragon', { v: -4, b: 'voice', max: 1 });
  cue('die.hydra', { v: -4, b: 'voice', max: 1 });
  cue('die.miser', { v: -6, b: 'voice', max: 2, pv: 0.5 });
  cue('fall.light', { v: -14, b: 'voice', max: 3, gap: 0.05, pv: 2 });
  cue('fall.heavy', { v: -8, b: 'voice', max: 2, pv: 1 });
  cue('fall.huge', { v: -5, b: 'voice', max: 1 });
  cue('stone.crash', { v: -8, b: 'voice', max: 3, gap: 0.05, pv: 1.5 });
  // 怪物平常的動作
  cue('act.brownie', { v: -12, b: 'voice', max: 1, gap: 2 });
  cue('act.wraith', { v: -11, b: 'voice', max: 1, gap: 2 });
  cue('act.chest.open', { v: -12, b: 'voice', max: 1, pv: 1 });
  cue('act.chest.chomp', { v: -9, b: 'voice', max: 1, pv: 1 });
  cue('act.cockatrice', { v: -9, b: 'voice', max: 1, gap: 2, pv: 0.5 });
  cue('act.treant', { v: -9, b: 'voice', max: 1, gap: 1 });
  cue('act.treant.slam', { a: 'slam', v: -7, b: 'voice', max: 1, pv: 1 });
  cue('act.werewolf', { a: 'howl', v: -9, b: 'voice', max: 1, gap: 3 });
  cue('act.dragon', { a: 'dragon.inhale', v: -9, b: 'voice', max: 1, gap: 2 });
  cue('act.dragon.fire', { a: 'fire.loop', v: -9, b: 'voice', max: 2 });
  cue('act.hydra', { a: 'hydra.roar', v: -8, b: 'voice', max: 1, gap: 2 });
  cue('act.gargoyle', { v: -14, b: 'voice', max: 1, gap: 3, pv: 1 });
  cue('act.owl', { v: -17, b: 'voice', max: 1, gap: 6, pv: 1 });
  cue('act.miser', { v: -12, b: 'voice', max: 1, gap: 2, pv: 1 });
  cue('act.miser.shake', { v: -14, b: 'voice', max: 1, gap: 2, pv: 1 });
  cue('step.heavy', { v: -17, b: 'voice', max: 4, gap: 0.06, pv: 2 });
  cue('flap.heavy', { v: -22, b: 'voice', max: 2, gap: 0.45, pv: 2 });
  cue('arrive.dragon', { a: 'dragon.roar', v: -10, b: 'voice', max: 1, gap: 5 });
  cue('arrive.hydra', { a: 'hydra.roar', v: -10, b: 'voice', max: 1, gap: 5 });
  cue('arrive.giant', { a: 'giant.grunt', v: -12, b: 'voice', max: 1, gap: 5 });
  // 贏分、金幣
  cue('coins.s', { v: -13, b: 'win', max: 3, gap: 0.03, pv: 1 });
  cue('coins.m', { v: -10, b: 'win', max: 2, gap: 0.05, pv: 0.7 });
  cue('coins.l', { v: -8, b: 'win', max: 2, pv: 0.5 });
  cue('win.s', { v: -12, b: 'win', max: 2, gap: 0.06 });
  cue('win.m', { v: -10, b: 'win', max: 2, gap: 0.08 });
  cue('win.l', { v: -8, b: 'win', max: 2 });
  cue('big.start', { v: -3, b: 'win', max: 1 });
  cue('big.tier', { v: -2, b: 'win', max: 2 });
  cue('big.end', { v: -2, b: 'win', max: 1 });
  // 滾分：老虎機掉幣的底（roll.loop）＋一枚一枚落下的大金幣（roll.tick）；升級後疊上金幣瀑布（coin.rain）；落定時一整袋倒下來（roll.dump）
  cue('roll.loop', { v: -7, b: 'win', max: 1 });
  cue('roll.tick', { v: -6, b: 'win', max: 4, pv: 0.7 });
  cue('coin.rain', { v: -9, b: 'win', max: 2 });
  cue('roll.dump', { v: -6, b: 'win', max: 1 });
  cue('fanfare', { v: -3, b: 'win', max: 1 });
  // 表演共用
  cue('show.start', { v: -6, b: 'show', max: 1, gap: 0.5 });
  cue('show.bump', { v: -9, b: 'show', max: 3, gap: 0.04 });
  cue('whoosh.cine', { v: -10, b: 'show', max: 2, gap: 0.3 });
  cue('whoosh', { v: -10, b: 'show', max: 4, gap: 0.03, pv: 1.5 });
  cue('riser', { v: -8, b: 'show', max: 2 });
  cue('suck', { v: -7, b: 'show', max: 1 });
  cue('boom', { v: -4, b: 'show', max: 2 });
  cue('slam', { v: -4, b: 'show', max: 2, pv: 0.8 });
  cue('rumble', { v: -9, b: 'show', max: 2 });
  cue('magic.swell', { v: -8, b: 'show', max: 2 });
  cue('shimmer', { v: -9, b: 'show', max: 3, gap: 0.05, pv: 1 });
  cue('heartbeat', { v: -6, b: 'show', max: 1 });
  cue('sum.open', { a: 'whoosh.cine', v: -9, b: 'win', max: 1 });
  // 換場的黑洞（warp.js）：吸進去、吐出來
  cue('warp.in', { v: -6, b: 'show', max: 1 });
  cue('warp.out', { v: -3, b: 'show', max: 1 });
  // 換場的裂縫（rift.js）：裂開三下、墊在底下的風與筆聲、整頁撕開
  cue('rift.crack', { v: -6, b: 'show', max: 3 });
  cue('rift.open', { v: -9, b: 'show', max: 1 });
  cue('rift.tear', { v: -3, b: 'show', max: 1 });
  // 黑袍幽魂「靈魂鎖鏈」
  cue('chain.throw', { v: -7, b: 'show', max: 4, pv: 1 });
  cue('chain.lock', { v: -6, b: 'show', max: 4, pv: 1 });
  cue('chain.reel', { v: -6, b: 'show', max: 1 });
  cue('chain.beat', { v: -4, b: 'show', max: 2 });
  cue('chain.shatter', { v: -8, b: 'show', max: 2, gap: 0.04, pv: 1 });
  cue('ghost.blast', { v: -2, b: 'show', max: 1 });
  cue('ghost.pop', { v: -10, b: 'show', max: 3, gap: 0.03, pv: 2 });
  cue('ghost.wail', { v: -8, b: 'show', max: 1 });
  cue('ghost.hum', { v: -12, b: 'show', max: 1 });
  // 古樹人「根脈纏繞」
  cue('root.grow', { v: -8, b: 'show', max: 2 });
  cue('root.sprout', { v: -7, b: 'show', max: 2, pv: 1 });
  cue('root.pop', { v: -10, b: 'show', max: 4, gap: 0.045, pv: 2 });
  cue('root.spike', { v: -4, b: 'show', max: 3, pv: 1 });
  cue('impale', { v: -3, b: 'show', max: 3, pv: 1 });
  cue('spurt', { v: -9, b: 'show', max: 3, gap: 0.05, pv: 1.5 });
  cue('cage', { v: -8, b: 'show', max: 3, gap: 0.05, pv: 1.5 });
  cue('drain', { v: -9, b: 'show', max: 3, gap: 0.06, pv: 1.5 });
  cue('treant.groan', { a: 'act.treant', v: -4, b: 'show', max: 1 });
  // 山丘巨人「巨石骰寶」
  cue('giant.grunt', { v: -6, b: 'show', max: 1, pv: 0.5 });
  cue('giant.roar', { v: -4, b: 'show', max: 1 });
  cue('dice.burst', { v: -6, b: 'show', max: 1 });
  cue('dice.spin', { a: 'whoosh', v: -12, b: 'show', max: 3, pv: 1 });
  cue('dice.land', { v: -5, b: 'show', max: 3, pv: 0.8 });
  cue('dice.thud', { a: 'dice.land', v: -11, b: 'show', max: 3, pv: 1, p: -2 });
  cue('bronze.land', { v: -4, b: 'show', max: 2 });
  cue('bronze.thud', { a: 'bronze.land', v: -9, b: 'show', max: 2, p: -2 });
  cue('bronze.scrape', { v: -8, b: 'show', max: 1 });
  cue('bronze.tick', { v: -9, b: 'show', max: 2 });
  cue('dice.reveal', { v: -7, b: 'show', max: 3 });
  cue('gong', { v: -3, b: 'show', max: 1 });
  cue('choir', { v: -6, b: 'show', max: 1 });
  cue('stamp', { v: -5, b: 'show', max: 2 });
  cue('card', { v: -9, b: 'show', max: 2 });
  cue('dice.shatter', { a: 'stone.crash', v: -4, b: 'show', max: 3, pv: 1 });
  cue('bronze.shatter', { v: -3, b: 'show', max: 1 });
  cue('whack', { v: -10, b: 'show', max: 4, gap: 0.04, pv: 2 });
  // 古龍「龍焰審判」
  cue('dragon.roar', { v: -3, b: 'show', max: 1 });
  cue('dragon.inhale', { v: -6, b: 'show', max: 1 });
  cue('fire.start', { v: -5, b: 'show', max: 2 });
  cue('fire.loop', { v: -5, b: 'show', max: 2 });
  cue('fire.end', { v: -8, b: 'show', max: 1 });
  cue('scorch', { v: -9, b: 'show', max: 3, gap: 0.05, pv: 1.5 });
  // 貪婪寶箱「貪婪開箱」
  cue('lid', { v: -8, b: 'show', max: 2, pv: 1 });
  cue('charge.loop', { v: -6, b: 'show', max: 1 });
  cue('pulse', { v: -15, b: 'show', max: 2, gap: 0.1 });
  cue('spew', { v: -3, b: 'show', max: 2 });
  cue('fail', { v: -5, b: 'show', max: 1 });
  // 雞蛇「石化凝視」、全場定身
  cue('gaze', { v: -3, b: 'show', max: 1 });
  cue('stone.wave', { a: 'rumble', v: -8, b: 'show', max: 1 });
  cue('petrify', { v: -12, b: 'show', max: 6, gap: 0.04, pv: 2 });
  cue('stone.creak', { v: -9, b: 'show', max: 3, gap: 0.05, pv: 1.5 });
  cue('freeze.start', { v: -4, b: 'show', max: 1 });
  cue('freeze.loop', { v: -12, b: 'show', max: 1 });
  cue('freeze.end', { v: -6, b: 'show', max: 1 });
  cue('count', { v: -8, b: 'show', max: 1, p: -5 });
  // 月夜狼人「月下狂獵」
  cue('howl', { v: -3, b: 'show', max: 1 });
  cue('night.wind', { v: -8, b: 'show', max: 1 });
  cue('pounce', { v: -8, b: 'show', max: 3, pv: 1.5 });
  cue('claw', { v: -5, b: 'show', max: 3, pv: 1.5 });
  // 九頭蛇「九首輪噬」＋ 大獎轉盤「星輝命輪」
  cue('hydra.roar', { v: -2, b: 'show', max: 1 });
  cue('hiss', { v: -9, b: 'show', max: 3, gap: 0.05, pv: 1.5 });
  cue('spit', { v: -9, b: 'show', max: 3, pv: 1.5 });
  cue('venom', { v: -9, b: 'show', max: 3, pv: 1.5 });
  cue('thunder', { v: -3, b: 'show', max: 2, pv: 0.8 });
  cue('wheel.rise', { a: 'boom', v: -4, b: 'show', max: 1 });
  cue('wheel.grind', { v: -6, b: 'show', max: 1 });
  cue('wheel.settle', { a: 'slam', v: -7, b: 'show', max: 1, p: -3 });
  cue('slab.land', { v: -5, b: 'show', max: 3, pv: 0.8 });
  cue('slab.forge', { v: -8, b: 'show', max: 3, pv: 1 });
  cue('spin.windup', { v: -5, b: 'show', max: 1 });
  cue('spin.fling', { v: -4, b: 'show', max: 1 });
  cue('spin.loop', { v: -7, b: 'show', max: 1 });
  cue('friction.loop', { v: -10, b: 'show', max: 2 });
  cue('spin.roll', { v: -7, b: 'show', max: 1 });
  cue('spin.swell', { v: -6, b: 'show', max: 1 });
  cue('wheel.tick', { v: -8, b: 'show', max: 4, gap: 0.028, pv: 0.3 });
  cue('wheel.stop', { v: -4, b: 'show', max: 1 });
  cue('res.coin', { a: 'coins.l', v: -3, b: 'win', max: 1 });
  cue('res.mul', { v: -3, b: 'win', max: 1 });
  cue('res.spin', { v: -4, b: 'win', max: 1 });
  // 鐵鍊守財奴「斷頭台的牌局」（拖行 → 斷頭台升起、扣鍊、上枷 → 抽牌、攤牌、翻牌 → 鬼牌撒落 → 拉刀、落刀）
  cue('miser.drag', { v: -8, b: 'show', max: 1 });
  cue('miser.chain', { v: -6, b: 'show', max: 4, gap: 0.04, pv: 1 });
  cue('scaffold.rise', { v: -5, b: 'show', max: 1 });
  cue('scaffold.lock', { v: -4, b: 'show', max: 2 });
  cue('card.draw', { v: -10, b: 'show', max: 2 });
  cue('card.fan', { v: -9, b: 'show', max: 2 });
  cue('card.pick', { v: -8, b: 'show', max: 3, pv: 1 });
  cue('card.flip', { v: -6, b: 'show', max: 3, pv: 0.5 });
  cue('card.scatter', { v: -6, b: 'show', max: 2 });
  cue('blade.raise', { v: -7, b: 'show', max: 1 });
  cue('blade.drop', { v: -5, b: 'show', max: 1 });
  cue('blade.chop', { v: -2, b: 'show', max: 1 });
  cue('miser.laugh', { v: -5, b: 'show', max: 1 });
  cue('miser.no', { v: -5, b: 'show', max: 1 });
  cue('miser.gasp', { v: -5, b: 'show', max: 1 });
  cue('show.coin', { a: 'coins.m', v: -10, b: 'show', max: 3, gap: 0.05, pv: 0.7 });   // 表演中小把金幣灑出來（素材跟噴金幣的 coins.m 共用）
  // 鷹嘴獸「雲巔鬥法」：牠自己的聲音與動作 → 鬥法（鑽進視角、風、魔杖、對撞、雷）→ 財寶、卷軸、計分板
  cue('act.hippogriff', { v: -8, b: 'voice', max: 1, gap: 2, pv: 0.5 });
  cue('die.hippogriff', { v: -4, b: 'voice', max: 1 });
  cue('hippo.screech', { v: -2, b: 'show', max: 1 });
  cue('hippo.snort', { v: -9, b: 'show', max: 2, gap: 0.15, pv: 1 });
  cue('hippo.hurt', { v: -5, b: 'show', max: 2, gap: 0.1, pv: 0.8 });
  cue('hippo.bow', { v: -6, b: 'show', max: 1 });
  cue('hippo.wing', { v: -9, b: 'show', max: 3, gap: 0.12, pv: 1.2 });
  cue('hippo.wingbig', { v: -4, b: 'show', max: 2, pv: 0.6 });
  cue('hippo.flyby', { v: -3, b: 'show', max: 1 });
  cue('hippo.hoof', { v: -9, b: 'show', max: 6, gap: 0.03, pv: 1.5 });
  cue('hippo.claw', { v: -10, b: 'show', max: 4, gap: 0.03, pv: 1.5 });
  cue('hippo.scrape', { v: -7, b: 'show', max: 2, pv: 1 });
  cue('hippo.land', { v: -3, b: 'show', max: 2, pv: 0.5 });
  cue('hippo.jingle', { v: -14, b: 'show', max: 3, gap: 0.08, pv: 1 });
  cue('duel.enter', { v: -3, b: 'show', max: 1 });
  cue('duel.wind', { v: -13, b: 'show', max: 1 });
  cue('duel.bow', { v: -9, b: 'show', max: 1 });
  cue('duel.charge', { v: -8, b: 'show', max: 1 });
  cue('duel.full', { v: -6, b: 'show', max: 1 });
  cue('duel.cast', { v: -3, b: 'show', max: 2, pv: 0.5 });
  cue('duel.clash', { v: -5, b: 'show', max: 1 });
  cue('duel.push', { v: -5, b: 'show', max: 2, gap: 0.1, pv: 0.8 });
  cue('duel.win', { v: -2, b: 'show', max: 1 });
  cue('duel.lose', { v: -3, b: 'show', max: 1 });
  cue('duel.gust', { v: -4, b: 'show', max: 2, pv: 0.8 });
  cue('duel.dodge', { v: -7, b: 'show', max: 2, pv: 1 });
  cue('duel.storm', { v: -6, b: 'show', max: 1 });
  cue('duel.thunder', { v: -3, b: 'show', max: 2, pv: 0.6 });
  cue('duel.bag', { v: -4, b: 'show', max: 2, pv: 0.4 });
  cue('duel.gems', { v: -8, b: 'show', max: 4, gap: 0.05, pv: 1 });
  cue('scroll.fly', { v: -7, b: 'show', max: 2, pv: 0.8 });
  cue('scroll.open', { v: -5, b: 'show', max: 2, pv: 0.5 });
  cue('scroll.ink', { v: -8, b: 'show', max: 2 });
  cue('scroll.burn', { v: -10, b: 'show', max: 2 });
  cue('duel.board', { v: -6, b: 'show', max: 1 });
  cue('duel.score', { v: -6, b: 'win', max: 3, gap: 0.06, pv: 0.5 });
  cue('duel.mult', { v: -3, b: 'win', max: 2, pv: 0.3 });
  cue('duel.merge', { v: -2, b: 'win', max: 1 });
  // 胖小丑「紅心豪賭」（素材在 assets/pack_sfx_clown.js，由 tools/sfx_clown.py 產生）：小丑 → 酒館 → 飛鏢與獎項
  cue('arrive.clown', { v: -8, b: 'voice', max: 1, gap: 5 });
  cue('act.clown', { v: -11, b: 'voice', max: 1, gap: 2, pv: 0.4 });
  cue('act.clown.pose', { a: 'clown.yay', v: -12, b: 'voice', max: 1, gap: 2, pv: 0.4 });   // 特技的亮相
  cue('die.clown', { v: -5, b: 'voice', max: 1 });
  cue('clown.step', { v: -11, b: 'voice', max: 4, gap: 0.1, pv: 1.5 });
  cue('clown.bell', { v: -21, b: 'voice', max: 2, gap: 0.25, pv: 1.5 });
  cue('clown.catch', { v: -21, b: 'voice', max: 3, gap: 0.05, pv: 2 });
  cue('clown.bonk', { v: -5, b: 'show', max: 5, pv: 0.4 });
  cue('clown.laugh', { v: -5, b: 'show', max: 1, pv: 0.3 });
  cue('clown.giggle', { v: -5, b: 'show', max: 1, pv: 0.3 });
  cue('clown.hmm', { v: -8, b: 'show', max: 1, pv: 0.4 });
  cue('clown.gasp', { v: -6, b: 'show', max: 1, pv: 0.4 });
  cue('clown.sniff', { v: -6, b: 'show', max: 1, pv: 0.3 });
  cue('clown.sneeze', { v: -2, b: 'show', max: 1, pv: 0.3 });
  cue('clown.grunt', { v: -8, b: 'show', max: 2, gap: 0.2, pv: 0.5 });
  cue('clown.flop', { v: -3, b: 'show', max: 2, pv: 0.4 });
  cue('clown.boing', { v: -4, b: 'show', max: 2, pv: 0.6 });
  cue('clown.snap', { v: -5, b: 'show', max: 2, pv: 0.4 });
  cue('clown.shush', { v: -11, b: 'show', max: 1 });
  cue('clown.cry', { v: -7, b: 'show', max: 1, pv: 0.3 });
  cue('clown.yay', { v: -6, b: 'show', max: 1, pv: 0.3 });
  cue('clown.whee', { v: -6, b: 'show', max: 1 });
  // 酒館：底噪、音樂在自己的分組 room（SG.sfx.duck(dB, 秒, ['room']) 可以單獨壓低）；放的時候遊戲的背景音樂自動淡出，停了再回來
  cue('pub.amb', { v: -14, b: 'room', max: 1 });
  cue('pub.music', { v: -13, b: 'room', max: 1 });
  cue('pub.hush', { v: -8, b: 'show', max: 1 });
  cue('pub.cheer', { v: -7, b: 'show', max: 2, gap: 0.3, pv: 0.5 });
  cue('pub.bigcheer', { v: -4, b: 'show', max: 1 });
  cue('pub.gasp', { v: -8, b: 'show', max: 2, gap: 0.3, pv: 0.5 });
  cue('pub.groan', { v: -8, b: 'show', max: 2, gap: 0.3, pv: 0.5 });
  cue('pub.laugh', { v: -9, b: 'show', max: 2, gap: 0.3, pv: 0.5 });
  cue('pub.glass', { v: -19, b: 'room', max: 2, gap: 0.4, pv: 1.5 });
  cue('pub.clink', { v: -4, b: 'show', max: 2, pv: 0.4 });
  cue('pub.splash', { v: -4, b: 'show', max: 1 });
  cue('pub.lamp', { v: -4, b: 'show', max: 1 });
  cue('dart.bagopen', { v: -7, b: 'show', max: 2, pv: 0.5 });
  cue('dart.bagclose', { v: -3, b: 'show', max: 1 });
  cue('dart.inbag', { v: -8, b: 'show', max: 1 });
  cue('dart.rummage', { v: -5, b: 'show', max: 2, pv: 0.6 });
  cue('dart.squeak', { v: -6, b: 'show', max: 1, pv: 0.4 });
  cue('dart.pull', { v: -6, b: 'show', max: 3, pv: 0.8 });
  cue('dart.wood', { v: -3, b: 'show', max: 3, pv: 0.5 });
  cue('dart.take', { v: -9, b: 'show', max: 2, pv: 0.8 });
  cue('dart.board', { v: -5, b: 'show', max: 1 });
  cue('dart.reveal', { v: -8, b: 'show', max: 5, gap: 0.03 });                              // 音高不要跟著格數往上爬（會變成音階）；五個變體自己輪流
  cue('dart.revealend', { v: -3, b: 'show', max: 1 });
  cue('dart.focus', { v: -3, b: 'show', max: 1 });
  cue('dart.throw', { v: -6, b: 'show', max: 2, pv: 0.8 });
  cue('dart.fly', { v: -8, b: 'show', max: 2, pv: 0.5 });
  // 主角音「篤」：響的那一刻音樂與人聲自動讓開（duck）
  cue('dart.thunk', { v: 0, b: 'show', max: 3, pv: 0.4, duck: [-9, 0.35] });
  cue('dart.bull', { v: 0, b: 'show', max: 2, pv: 0.2, duck: [-12, 0.9] });
  cue('dart.wire', { v: -5, b: 'show', max: 2, pv: 0.5, duck: [-9, 0.5] });
  cue('dart.wobble', { v: -6, b: 'show', max: 1, pv: 0.4 });
  cue('dart.drop', { v: -7, b: 'show', max: 2, pv: 0.6 });
  cue('dart.drum', { v: -9, b: 'show', max: 1 });
  // 獎項：中獎 < 乘倍 < 加飛鏢 < 終局；合計（merge）是收尾的重擊
  cue('dart.win', { v: -9, b: 'win', max: 3, gap: 0.05, pv: 0.3 });
  cue('dart.mul', { v: -5, b: 'win', max: 2, duck: [-7, 0.8] });
  cue('dart.plus', { v: -2.5, b: 'win', max: 2, duck: [-9, 1.1] });
  cue('dart.merge', { v: -3, b: 'win', max: 1, duck: [-8, 1.2] });
  cue('dart.jackpot', { v: 0, b: 'win', max: 1, duck: [-12, 1.6] });
  cue('dart.coins', { v: -7, b: 'win', max: 1 });
  var DEF = { v: -8, b: 'show', max: 4 };
  X.cues = C;

  function db(v) { return Math.pow(10, v / 20); }
  function live() { return ctx && ctx.state === 'running' && !X.muted && SG.ready; }

  /* 畫面左右 → 聲道；離鏡頭越遠越小聲（最多小一半） */
  function spatial(x, y, z, out) {
    var cam = SG.cam;
    out.p = 0; out.g = 1;
    if (!cam || !cam.project2) return out;
    cam.project2(x, y || 0, z, P);
    if (P[3] > 0) out.p = Math.max(-0.8, Math.min(0.8, (P[0] / (SG.W / 2) - 1) * 0.75));
    var d = Math.hypot(x - cam.position.x, (y || 0) - cam.position.y, z - cam.position.z);
    out.g = Math.max(0.5, Math.min(1, 1.3 - d / 40));
    return out;
  }
  var SP = { p: 0, g: 1 };

  /* 變體輪流挑，不跟上一次一樣 */
  function pick(a, list) {
    if (list.length === 1) return list[0];
    var i = (Math.random() * (list.length - 1)) | 0;
    if (i >= (prev[a] === undefined ? list.length : prev[a])) i++;
    prev[a] = i;
    return list[i];
  }
  function prune(vs, now) { for (var i = vs.length - 1; i >= 0; i--) if (vs[i].end <= now) vs.splice(i, 1); }
  function fadeOut(v, now, f) {
    try {
      v.g.gain.cancelScheduledValues(now);
      v.g.gain.setValueAtTime(v.g.gain.value, now);
      v.g.gain.linearRampToValueAtTime(0, now + f);
      v.src.stop(now + f + 0.02);
    } catch (e) { /* 已經停了 */ }
    v.end = now + f;
  }

  function voice(name, c, o) {
    var a = c.a || name, list = BUF[a];
    if (!list || !list.length) { if (X.ready) X.missing[a] = (X.missing[a] || 0) + 1; return null; }
    var now = ctx.currentTime, t = now + (o.delay || 0);
    if (c.gap && last[name] !== undefined && t - last[name] < c.gap && t >= last[name]) return null;
    last[name] = t;
    var vs = act[name] || (act[name] = []);
    prune(vs, now);
    if (vs.length >= (c.max || 6)) fadeOut(vs.shift(), now, 0.03);
    var b = pick(a, list), src = ctx.createBufferSource(), g = ctx.createGain(), node = g;
    src.buffer = b;
    var semi = (c.p || 0) + (c.pv ? (Math.random() * 2 - 1) * c.pv : 0);
    var rate = (o.pitch || 1) * Math.pow(2, semi / 12);
    src.playbackRate.value = rate;
    var gain = db(c.v === undefined ? -8 : c.v) * (o.gain === undefined ? 1 : o.gain);
    if (o.x !== undefined) {
      spatial(o.x, o.y, o.z, SP);
      gain *= SP.g;
      if (ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = SP.p; g.connect(pn); node = pn; }
    }
    g.gain.value = gain;
    src.connect(g);
    node.connect(bus[c.b] || bus.show);
    var off = (o.offset || 0) + (b._o || 0);
    src.start(t, off);
    var v = { src: src, g: g, pan: pn || null, end: t + (b.duration - off) / rate, base: gain, rate: rate };
    vs.push(v);
    X.count[name] = (X.count[name] || 0) + 1;
    return v;
  }

  X.play = function (name, o) {
    if (!live()) return null;
    var c = C[name] || DEF;
    if (c.duck) X.duck(c.duck[0], c.duck[1], ['room']);
    return voice(name, c, o || {});
  };

  var NOOP = { set: function () { return this; }, stop: function () {}, on: false };
  X.loop = function (name, o) {
    o = o || {};
    if (!live()) return { set: NOOP.set, stop: NOOP.stop, on: false };
    var c = C[name] || DEF, a = c.a || name, list = BUF[a];
    if (!list || !list.length) { X.missing[a] = (X.missing[a] || 0) + 1; return { set: NOOP.set, stop: NOOP.stop, on: false }; }
    var now = ctx.currentTime, b = pick(a, list), src = ctx.createBufferSource(), g = ctx.createGain(), pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.buffer = b; src.loop = true;
    var ls = b._le ? b._ls : 0, ll = b._le ? b._le - b._ls : b.duration;      // 循環區間（建置時記在鍵名上，見 decodeAll）
    if (b._le) { src.loopStart = b._ls; src.loopEnd = b._le; }
    var base = db(c.v === undefined ? -8 : c.v), k = o.gain === undefined ? 1 : o.gain, sg = 1, rate = (o.pitch || 1) * Math.pow(2, (c.p || 0) / 12);
    if (o.x !== undefined) { spatial(o.x, o.y, o.z, SP); sg = SP.g; if (pn) pn.pan.value = SP.p; }
    src.playbackRate.value = rate;
    var fi = o.fade === undefined ? 0.06 : o.fade;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(base * k * sg, now + fi);
    src.connect(g);
    if (pn) { g.connect(pn); pn.connect(bus[c.b] || bus.show); } else g.connect(bus[c.b] || bus.show);
    src.start(now, ls + (o.offset !== undefined ? o.offset : Math.random() * ll) % ll);
    var h = { on: true, name: name, born: now, life: o.life || 40, gain: k };
    h.set = function (q) {
      if (!h.on) return h;
      var t = ctx.currentTime;
      if (q.x !== undefined) { spatial(q.x, q.y, q.z, SP); sg = SP.g; if (pn) pn.pan.setTargetAtTime(SP.p, t, 0.05); }
      if (q.gain !== undefined) k = h.gain = q.gain;
      if (q.gain !== undefined || q.x !== undefined) g.gain.setTargetAtTime(Math.max(0, base * k * sg), t, 0.04);
      if (q.pitch !== undefined) src.playbackRate.setTargetAtTime(Math.max(0.05, q.pitch * Math.pow(2, (c.p || 0) / 12)), t, 0.04);
      return h;
    };
    h.stop = function (f) {
      if (!h.on) return;
      h.on = false;
      fadeOut({ src: src, g: g }, ctx.currentTime, f === undefined ? 0.15 : Math.max(0.01, f));
    };
    loops.push(h);
    X.count[name] = (X.count[name] || 0) + 1;
    return h;
  };
  /* 酒館有自己的現場音樂：進袋子、進酒館時把遊戲的背景音樂（bgm.js）淡出，離開後淡回來。
   * hush 時酒館的音樂會壓得很小聲，那時背景音樂也不能跑回來，所以只要大聲過一次就算數，直到那個持續音停掉 */
  var ROOM = { 'pub.music': 1, 'pub.amb': 1, 'dart.inbag': 1 }, bgmK = 1, bgmV = null;
  function bgmFade() {
    var B = SG.bgm, on = false;
    if (!B) return;
    loops.forEach(function (h) { if (h.on && ROOM[h.name]) { if (h.gain > 0.15) h.loud = true; if (h.loud) on = true; } });
    if (!on && bgmV === null) return;
    if (bgmV === null) bgmV = B.vol;
    bgmK += ((on ? 0 : 1) - bgmK) * (on ? 0.09 : 0.03);
    if (!on && bgmK > 0.99) { B.vol = bgmV; bgmV = null; bgmK = 1; } else B.vol = bgmV * (bgmK < 0.01 ? 0 : bgmK);
  }
  /* 停掉所有還在響的持續音（表演被中斷、切到展示模式…） */
  X.stopAll = function (f) { loops.forEach(function (h) { h.stop(f); }); loops = []; };

  /* 壓低某些分組 db 分貝 sec 秒（多個同時：取最低的；結束時慢慢回來） */
  X.duck = function (dbv, sec, list) {
    if (!ctx) return;
    ducks.push({ k: db(dbv), end: ctx.currentTime + sec, b: list || ['fx'] });
    applyDucks();
  };
  var shownDuck = {};
  function applyDucks() {
    if (!ctx) return;
    var now = ctx.currentTime, want = {};
    ducks = ducks.filter(function (d) { return d.end > now; });
    Object.keys(BUS).forEach(function (b) { want[b] = 1; });
    ducks.forEach(function (d) { d.b.forEach(function (b) { want[b] = Math.min(want[b], d.k); }); });
    Object.keys(BUS).forEach(function (b) {
      if (shownDuck[b] === want[b]) return;
      var down = shownDuck[b] === undefined || want[b] < shownDuck[b];
      shownDuck[b] = want[b];
      bus[b].gain.setTargetAtTime(db(BUS[b]) * want[b], now, down ? 0.03 : 0.25);
    });
  }

  function setMaster() {
    if (!master) return;
    master.gain.setTargetAtTime(X.muted ? 0 : X.vol, ctx.currentTime, 0.03);
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ muted: X.muted, vol: X.vol })); } catch (e) { /* 存不了就算了 */ } }
  X.setMuted = function (m) {
    X.muted = !!m;
    if (X.muted) X.stopAll(0.05);
    setMaster(); save(); syncBtn();
    if (!X.muted) unlock();
  };
  X.toggle = function () { X.setMuted(!X.muted); if (!X.muted) X.play('ui.on'); };

  /* ====================================================================
   * 遊戲用的組合
   * ==================================================================== */
  function at(m) { var h = m.hw && m.hw[0]; return h ? { x: h[0], y: h[1], z: h[2] } : { x: m.x, y: (m.y || 0) + 1, z: m.z }; }
  X.at = at;
  /* 倒地的聲音：[事件, 在死亡動畫的第幾成落地]（照各怪物 animate 裡死亡動作的時間點） */
  var FALL = { owl: ['fall.light', 0.78], brownie: ['fall.light', 0.85], gargoyle: ['stone.crash', 0.7], chest: ['fall.heavy', 0.35],
    snowling: ['fall.light', 0.5],
    pumpkin: ['fall.light', 0.38],
    cockatrice: ['fall.heavy', 0.55], treant: ['fall.huge', 0.79], dryad: ['fall.huge', 1 / 2.4], werewolf: ['fall.heavy', 0.92], giant: ['fall.huge', 0.9],
    dragon: ['fall.huge', 0.6], hydra: ['fall.huge', 0.5], miser: ['fall.heavy', 0.72], hippogriff: ['fall.huge', 0.43], clown: ['fall.huge', 0.73] };
  /* 擊殺：魔法爆散（依體型）＋ 這種怪物的叫聲 ＋ 晚一點倒地（game.js 的 kill 設好 dieDur 之後呼叫） */
  X.kill = function (m) {
    if (!live()) return;
    var o = at(m), k = m.def.key, f = FALL[k];
    X.play('kill.' + Math.min(3, m.def.tier), o);
    X.play('die.' + k, o);
    if (f && !(m.data && m.data.fallT > 0)) X.play(f[0], { x: m.x, y: 0, z: m.z, delay: f[1] * (m.dieDur || 1.5), gain: Math.min(1.2, 0.7 + 0.3 * m.size) });
    if (k === 'clown') {                         // 照 creatures/clown.js 的 clips.die：b0～b4 五顆球砸頭、sit 坐倒（秒 ÷ 3.6）
      [0.111, 0.172, 0.228, 0.278, 0.322].forEach(function (u, i) { X.play('clown.bonk', { x: o.x, y: o.y, z: o.z, delay: u * (m.dieDur || 3.6), gain: 0.7, pitch: 1 - i * 0.03 }); });
      X.play('clown.flop', { x: m.x, y: 0, z: m.z, delay: 0.589 * (m.dieDur || 3.6), gain: 0.7 });
    }
  };
  /* 噴金幣：n = 金幣數（game.js 的 payout 依倍率決定） */
  X.coins = function (x, y, z, n) { X.play(n >= 20 ? 'coins.l' : n >= 10 ? 'coins.m' : 'coins.s', { x: x, y: y, z: z }); };

  /* 大獎橫幅（main.js）：出現、升級（BIG → SUPER → …，音高一級一級往上）、滾分的滴答聲、金幣雨、最後落定 */
  var rain = null, rolls = {};
  X.bigStart = function (dur) {
    X.play('big.start');
    X.duck(-9, dur || 3, ['fx', 'voice']);
  };
  X.bigTier = function (i) {
    X.play('big.tier', { pitch: Math.pow(2, 2 * (i - 1) / 12) });
    if (!rain || !rain.on) rain = X.loop('coin.rain', { gain: 0.55, life: 14, fade: 0.3 });
    rain.set({ gain: Math.min(1, 0.55 + 0.12 * i) });
  };
  X.bigEnd = function (tier) {
    X.play('big.end', { pitch: 1 + 0.02 * tier });
    X.rollEnd('big');
    if (rain) { rain.stop(1.4); rain = null; }
  };
  /* 滾分：每幀呼叫，u = 進度 0..1。錢流的底聲越滾越大聲，金幣一枚一枚落下、越來越密；音高幾乎不動（往上爬會變成音階）。
   * 金額停下來時呼叫 X.rollEnd(id)：底聲馬上收掉，換成一整袋金幣落定。沒呼叫也不會一直響（ROLL_GAP 秒沒有再滾就自己停） */
  var ROLL_GAP = 0.2;
  X.roll = function (id, dt, u, tier) {
    if (!live()) return;
    var r = rolls[id] || (rolls[id] = { h: null, n: 1, at: 0 }), k = Math.min(1, 0.6 + 0.4 * u + 0.06 * (tier || 0)), p = 0.96 + 0.08 * u;
    if (!r.h || !r.h.on) r.h = X.loop('roll.loop', { gain: k, pitch: p, fade: 0.08 });
    r.h.set({ gain: k, pitch: p });
    r.at = ctx.currentTime;
    r.n += dt * (8 + 7 * u);
    if (r.n >= 1) { r.n = Math.min(1, r.n - 1); X.play('roll.tick', { gain: k, pitch: p }); }
  };
  function rollStop(id, f) { if (rolls[id]) { if (rolls[id].h) rolls[id].h.stop(f); delete rolls[id]; } }
  X.rollEnd = function (id) {
    rollStop(id, 0.12);
    X.play('roll.dump', { delay: 0.06 });            // 墊在 big.end 的錢袋＋收銀機後面
  };

  /* 表演用：持續音的把手放在 sh.data.snd（cleanup 時 X.dropAll 一次收乾淨）；once = 只做一次 */
  X.hold = function (sh, key, name, o) {
    var s = sh.data.snd || (sh.data.snd = {});
    if (s[key] === undefined) s[key] = X.loop(name, o);
    return s[key] || NOOP;
  };
  X.drop = function (sh, key, f) {
    var s = sh.data.snd || (sh.data.snd = {});
    if (s[key]) s[key].stop(f);
    s[key] = null;
  };
  X.dropAll = function (sh, f) {
    var s = sh.data && sh.data.snd;
    if (s) Object.keys(s).forEach(function (k) { if (s[k]) { s[k].stop(f === undefined ? 0.25 : f); s[k] = null; } });
  };
  X.once = function (sh, key) {
    var s = sh.data.snd1 || (sh.data.snd1 = {});
    if (s[key]) return false;
    s[key] = true;
    return true;
  };
  /* 時間跨過 T 的那一幀（t0 = 上一幀的時間） */
  X.cross = function (t0, t, T) { return T !== undefined && t0 < T && t >= T; };

  /* ---------- 每幀觀察場上的怪物：特殊動作、大傢伙的腳步、壓軸怪物進場 ----------
   * 怪物的動作都在 animate() 裡依 actT / 步伐相位算出來，沒有事件可以接，所以在這裡看狀態變化（不用改 13 個怪物檔） */
  var ACT = {                                  // [動作進度 actT 到哪裡, 事件]
    brownie: [[0.04, 'act.brownie']], wraith: [[0.2, 'act.wraith']],
    chest: [[0.02, 'act.chest.open'], [0.6, 'act.chest.chomp']], cockatrice: [[0.38, 'act.cockatrice']],
    dryad: [[0.16, 'root.grow'], [0.6, 'root.sprout']],         // 樹根在地底下鑽過來 → 破土
    treant: [[0.03, 'act.treant'], [0.6, 'act.treant.slam']], werewolf: [[0.3, 'act.werewolf']],
    dragon: [[0.02, 'act.dragon']], hydra: [[0.3, 'act.hydra']],
    miser: [[0.28, 'act.miser'], [0.57, 'act.miser.shake']],  // 錢袋往上一顛、接著左右晃（creatures/miser.js 的特殊動作）
    hippogriff: [[0.1, 'hippo.wingbig'], [0.2, 'act.hippogriff'], [0.76, 'hippo.land']],     // 人立、張翅長嘯、前腳落地
    clown: [[0.08, 'act.clown'], [0.42, 'whoosh'], [0.555, 'act.clown.pose']]                // 五顆球丟得老高、踮腳轉一圈、張手亮相
  };
  var STEP = { giant: [0, 1.0], treant: [0, 0.85], dragon: [Math.PI / 2, 1.15], hydra: [Math.PI / 2, 1.0] };   // [腳落地的相位, 音量]
  var ARRIVE = { giant: 'arrive.giant', dragon: 'arrive.dragon', hydra: 'arrive.hydra', hippogriff: 'hippo.screech', clown: 'arrive.clown' };
  var seen = false;
  function observe() {
    var G = SG.game;
    if (!G || G.showcase || !G.monsters) return;
    for (var i = 0; i < G.monsters.length; i++) {
      var m = G.monsters[i];
      if (!m.active) continue;
      var k = m.def.key, a = m.data._snd;
      if (!a || a.id !== m.id) {
        a = m.data._snd = { id: m.id, at: 0, ph: null, fire: null, look: false, fp: null };
        if (seen && ARRIVE[k] && m.state === 0 && m.u < 0.25) X.play(ARRIVE[k], { x: m.x, y: 2, z: m.z });
      }
      if (m.state !== 0 || m.show || m.data.frozen) {
        if (a.fire) { a.fire.stop(0.35); a.fire = null; }
        a.at = 0;
        continue;
      }
      var L = ACT[k];
      if (m.act === 1 && L) {
        var ak = m.data.actK === undefined ? m.actT : m.data.actK;      // 小丑的特技會先等拋球的節拍，進度自己算
        for (var j = 0; j < L.length; j++) if (a.at < L[j][0] && ak >= L[j][0]) X.play(L[j][1], at(m));
        a.at = ak;
      } else a.at = 0;
      if (k === 'dragon') {                      // 平常的噴火：actHit 之後到 0.82
        var on = m.act === 1 && m.actT >= 0.35 && m.actT < 0.82;
        if (on && !a.fire) { a.fire = X.loop('act.dragon.fire', { x: m.x, y: 3, z: m.z, fade: 0.08, life: 4 }); X.play('fire.start', { x: m.x, y: 3, z: m.z, gain: 0.6 }); }
        else if (!on && a.fire) { a.fire.stop(0.35); a.fire = null; }
      }
      var S = STEP[k];
      if (S) {
        var f = Math.floor((m.ph - S[0]) / Math.PI);
        if (a.ph !== null && f !== a.ph && m.moveK > 0.3) X.play('step.heavy', { x: m.x, y: 0, z: m.z, gain: S[1] * Math.min(1.2, m.size) });
        a.ph = f;
      }
      if (k === 'hippogriff') {                  // 四拍的走路：後蹄、前爪輪流
        var q = Math.floor(m.ph / (Math.PI / 2));
        if (a.ph !== null && q !== a.ph && m.moveK > 0.3) X.play(q & 1 ? 'hippo.claw' : 'hippo.hoof', { x: m.x, y: 0, z: m.z, gain: 0.6 });
        a.ph = q;
      }
      if (k === 'clown') {                       // 企鵝步：兩隻大皮鞋輪流落地（相位 0、π），偶爾晃到鈴鐺；雜耍每接到一顆球輕輕一聲
        var cf = Math.floor(m.ph / Math.PI), jg = m.inst && m.inst.nerve && m.inst.nerve.J, jc = jg ? jg.caught || 0 : 0;
        if (a.ph !== null && cf !== a.ph && m.moveK > 0.3) {
          X.play('clown.step', { x: m.x, y: 0, z: m.z, gain: 0.55 });
          if (Math.random() < 0.5) X.play('clown.bell', { x: m.x, y: 2, z: m.z, delay: 0.05 });
        }
        a.ph = cf;
        if (a.jc !== undefined && jc > a.jc && (jc & 1)) X.play('clown.catch', at(m));       // 只響同一隻手那幾下，不然太密
        a.jc = jc;
      }
      if (k === 'owl') {                         // 偶爾轉頭看鏡頭時叫一聲
        if (m.data.lookOn && !a.look && Math.random() < 0.3) X.play('act.owl', at(m));
        a.look = !!m.data.lookOn;
      } else if (k === 'gargoyle' && m.data.fp !== undefined) {   // 振翅（滑翔時不拍）
        var fp = Math.floor(m.data.fp);
        if (a.fp !== null && fp !== a.fp && (m.data.glide || 0) < 0.5) X.play('flap.heavy', at(m));
        a.fp = fp;
      }
    }
    seen = true;
  }
  (function tick() {
    requestAnimationFrame(tick);
    if (live() && !SG.paused) observe();
  })();

  /* ---------- 解碼素材（ASSETS 裡 'sfx/<名稱>/<編號>' 的 data URL） ----------
   * 持續音的鍵名後面帶循環區間：'sfx/<名稱>/<編號>@起點,終點'（秒）。檔案前後各多接了一小段循環本身的內容，
   * 所以不管瀏覽器解 mp3 時有沒有扣掉編碼器延遲，這個區間都接得起來。
   * 單發的聲音：mp3 開頭可能有編碼器補的靜音，播放時跳過（記在 b._o），不然每個聲音都晚 20～50 毫秒。 */
  function b64buf(url) {
    var s = atob(url.slice(url.indexOf(',') + 1)), n = s.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }
  function lead(b) {
    var d = b.getChannelData(0), n = Math.min(d.length, Math.floor(b.sampleRate * 0.08)), i = 0;
    while (i < n && Math.abs(d[i]) < 2e-4) i++;
    return i < n ? i / b.sampleRate : 0;
  }
  function decodeAll() {
    var A = window.ASSETS || {}, keys = Object.keys(A).filter(function (k) { return k.indexOf('sfx/') === 0; });
    X.total = keys.length; X.decoded = 0; X.failed = 0;
    return Promise.all(keys.map(function (k) {
      var parts = k.split('/'), name = parts[1], lp = parts[2].split('@'), idx = parseInt(lp[0], 10) || 0, q = lp[1] ? lp[1].split(',') : null;
      return new Promise(function (res) {
        var done = function (b) {
          if (q) { b._ls = +q[0]; b._le = Math.min(+q[1], b.duration); } else b._o = lead(b);
          (BUF[name] || (BUF[name] = []))[idx] = b; X.decoded++; res();
        };
        var fail = function () { X.failed++; res(); };
        try { var p = ctx.decodeAudioData(b64buf(A[k]), done, fail); if (p && p.catch) p.catch(fail); } catch (e) { fail(); }
        delete A[k];                                   // 解碼完就不需要那串文字了
      });
    })).then(function () {
      Object.keys(BUF).forEach(function (n) { BUF[n] = BUF[n].filter(Boolean); });
      X.ready = true;
    });
  }

  /* 使用者第一次操作：建立／恢復 AudioContext（瀏覽器的自動播放規定） */
  var unlocked = false;
  function unlock() {
    if (!ctx || X.muted) return;
    if (ctx.state !== 'running') ctx.resume().catch(function () {});
    unlocked = true;
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { window.addEventListener(ev, unlock, true); });
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(function () {});
    else if (unlocked && !X.muted) ctx.resume().catch(function () {});
  });

  X.init = function () {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || ctx) return Promise.resolve();
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { return Promise.resolve(); } }
    lim = ctx.createDynamicsCompressor();             // 最後一級當限制器：很多聲音疊在一起時把峰值壓住
    lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.18;
    master = ctx.createGain();
    master.connect(lim); lim.connect(ctx.destination);
    Object.keys(BUS).forEach(function (b) { bus[b] = ctx.createGain(); bus[b].gain.value = db(BUS[b]); bus[b].connect(master); });
    setMaster();
    setInterval(function () {
      applyDucks();
      if (!ctx) return;
      var now = ctx.currentTime;
      Object.keys(rolls).forEach(function (id) { if (now - rolls[id].at > ROLL_GAP) rollStop(id, 0.15); });
      loops = loops.filter(function (h) { if (h.on && now - h.born > h.life) h.stop(0.5); return h.on; });   // 安全網：忘了停的持續音
      bgmFade();
    }, 50);
    X.ctx = ctx; X.out = lim;                         // 開發用：測試時可以從這裡接錄音
    return decodeAll();
  };

  /* ---------- 右上角的喇叭鈕 ---------- */
  var btn = null;
  function syncBtn() { if (btn) { btn.classList.toggle('off', X.muted); btn.setAttribute('aria-pressed', X.muted ? 'true' : 'false'); btn.title = X.muted ? '音效：關（M）' : '音效：開（M）'; } }
  X.initHud = function (host) {
    btn = document.createElement('button');
    btn.id = 'btnSound'; btn.type = 'button'; btn.setAttribute('aria-label', '音效開關');
    btn.innerHTML = '<i class="ic"></i>';
    btn.addEventListener('click', function () { X.toggle(); });
    host.appendChild(btn);
    syncBtn();
    window.addEventListener('keydown', function (e) {
      if (e.repeat || (e.key || '').toLowerCase() !== 'm') return;
      if (e.target && /input|textarea/i.test(e.target.tagName)) return;
      X.toggle();
    });
  };
})();
