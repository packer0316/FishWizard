/* 效能檢測：開發面板的「效能檢測」鈕。在玩家手上的那一台量出時間花在哪裡，排成一頁，截圖就能回報。
 * 手機的瀏覽器不提供顯示卡計時，所以遊戲停格，同一格畫面連畫幾次，等顯示卡全部畫完再看錶；
 * 輪流拿掉一部分再量，少掉的時間就是那一部分的份量。
 *   begin()          載入結束時量一次（不到半秒）：一份固定的工作、開場那一格畫面，當作還沒發熱時的速度
 *   record()         主迴圈記錄實際遊戲幀。比較開場和掉幀段，不在正常遊戲中同步等待 GPU
 *   run()            約 20 秒，量完恢復原狀、繼續遊戲。結果留在 SG.perfcheck.last
 *   hunt()           照常玩，等 FPS 掉下來之後一次關掉一樣東西，看關掉哪一樣 FPS 會回來。結果留在 SG.perfcheck.found
 * 只有「開發」鈕看得到時才會動作（config.js 的 CFG.devTools）。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, $ = id => document.getElementById(id);
  const PC = SG.perfcheck = { busy: false, last: null };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const mid = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const least = a => Math.min.apply(null, a);
  let R, gl, first = null, hist = [], rest = 0, serial = 0;

  /* ---------- 計時 ---------- */
  function flat(fs) {
    return new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null } },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D tSrc;\nvarying vec2 vUv;\n' + fs });
  }
  const mCopy = flat('void main() { gl_FragColor = texture2D(tSrc, vUv); }');
  // 固定的工作：查貼圖加上打光那一類的運算，內容永遠一樣，所以變慢就是機器變慢
  const mLoad = flat(`
void main() {
  vec3 c = vec3(0.0), p = vec3(vUv * 3.0, 0.5);
  for (int i = 0; i < 20; i++) {
    vec3 t = texture2D(tSrc, p.xy).rgb, n = normalize(t - 0.5 + 0.2 * p), h = normalize(n + vec3(0.3, 0.6, 0.7));
    float d = max(dot(n, h), 0.0), a = 0.2 + t.r, q = d * d * (a - 1.0) + 1.0;
    c += t * a / (3.14 * q * q + 0.01);
    p = fract(p * 1.37 + c.zxy * 0.11 + 0.031);
  }
  gl_FragColor = vec4(c, 1.0);
}`);
  const dot = new T.WebGLRenderTarget(1, 1, { depthBuffer: false }), px = new Uint8Array(4), num = new Float64Array(2048);
  // 等顯示卡把排隊的工作全部做完：讀回一個像素，讀得到就表示都畫完了。tex = 最後寫進去的貼圖（沒給 = 畫布）
  function sync(tex) {
    if (tex) { mCopy.uniforms.tSrc.value = tex; SG.gfx.pass(mCopy, dot); } else R.setRenderTarget(null);
    gl.finish();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }
  // 連畫 n 次，回傳每次幾毫秒（手機的錶一格是 1 毫秒，連畫幾次才夠準）
  function time(n, draw, tex) {
    sync();
    const t = performance.now();
    for (let i = 0; i < n; i++) draw();
    sync(tex);
    return Math.max(0, performance.now() - t - rest) / n;
  }
  function sums(turns) {                                      // 處理器的固定工作
    const t = performance.now();
    for (let k = 0; k < (turns || 1600); k++) for (let i = 1; i < 2048; i++) num[i] = num[i] * 0.999 + Math.sqrt(i + num[i - 1]) * 0.5;
    return performance.now() - t;
  }
  function fixed() {
    const to = SG.gfx.clean, view = to.viewport.clone(), gpu = [], cpu = [];
    mLoad.uniforms.tSrc.value = SG.assets.tex.noise;
    to.viewport.set(0, 0, 1280, 720);                         // 電腦會換解析度，固定的工作不能跟著變
    for (let i = 0; i < 3; i++) gpu.push(time(8, () => SG.gfx.pass(mLoad, to), to.texture));
    to.viewport.copy(view);
    for (let i = 0; i < 5; i++) cpu.push(sums());
    return { gpu: least(gpu), cpu: least(cpu) };
  }
  // 照遊戲每一幀的流程畫一次目前這一格
  let real = null;
  function frame(shadow) {
    const s = SG.env.moon.shadow, was = SG.paused;
    s.autoUpdate = false; s.needsUpdate = shadow === true;
    SG.paused = false;                                        // 停格時 perf.js 會重算全部怪物的矩陣，遊戲中不會
    try { real.call(SG.gfx, SG.cam, SG.time || 0); } finally { SG.paused = was; }
  }

  PC.begin = function () {
    if (!$('btnDev')) return;
    R = SG.gfx.renderer; gl = R.getContext(); real = SG.gfx.render;
    frame(true); sync();
    rest = least([0, 1, 2, 3].map(() => time(1, function () {}, SG.gfx.clean.texture)));
    first = fixed();
    first.world = SG.worlds.current;
    first.frame = least([0, 1, 2].map(() => time(3, frame)));
    PC.record = record;
  };
  // 下一次 rAF 的間距配對上一幀的主執行緒耗時。停格、切分頁及開發面板都不計入。
  // 每幀只累加數字，每秒保留一個摘要，最近一分鐘找連續三秒最慢的區間。
  let previous = false, elapsed = 0, bucket = null, early = null, segment = 0;
  let updateMs = 0, submitMs = 0, hudMs = 0, triangles = 0;
  const samples = [];
  function record(sec, start, prepared, submitted) {
    if (PC.busy || SG.paused || document.hidden || (SG.devPanel && SG.devPanel.isOpen) || sec >= .5) {
      if (previous) { previous = false; bucket = null; segment++; }
      return;
    }
    if (previous && sec > 0) addFrame(sec);
    updateMs = prepared - start;
    submitMs = submitted - prepared;
    hudMs = performance.now() - submitted;
    triangles = R.info.render.triangles;
    previous = true;
  }
  function addFrame(sec) {
    let h = hist[hist.length - 1];
    if (!h || h.t >= 10) hist.push(h = { n: 0, t: 0 });
    h.n++; h.t += sec;
    if (!bucket) bucket = { start: elapsed, segment, n: 0, t: 0, step: 0, draw: 0, hud: 0, tri: 0, late: 0 };
    elapsed += sec;
    bucket.n++; bucket.t += sec;
    bucket.step += updateMs; bucket.draw += submitMs; bucket.hud += hudMs; bucket.tri += triangles;
    if (sec > .025) bucket.late++;
    if (bucket.t < 1) return;
    samples.push(bucket);
    bucket = null;
    if (samples.length > 60) samples.shift();
    if (!early) early = windowAt(samples.length - 3);
  }
  function windowAt(i) {
    if (i < 0 || samples[i].segment !== samples[i+2].segment) return null;
    const a = samples[i], b = samples[i+1], c = samples[i+2];
    const n = a.n + b.n + c.n, t = a.t + b.t + c.t;
    const avg = k => (a[k] + b[k] + c[k]) / n;
    return { start: a.start, end: a.start + t, fps: n / t, step: avg('step'), draw: avg('draw'),
      hud: avg('hud'), tri: avg('tri'), late: avg('late') };
  }
  function slowWindow() {
    let bottom = null;
    for (let i = 0; i + 2 < samples.length; i++) {
      const w = windowAt(i);
      if (w && w.start >= 5 && (!bottom || w.fps < bottom.fps)) bottom = w;
    }
    return bottom;
  }

  /* ---------- 拿掉一部分 ---------- */
  function parts() {
    const mon = new Set(), wiz = new Set(), scene = [], fx = [];
    SG.game.eachInst(k => { if (k.used) k.group.traverse(o => { if (o.isMesh) mon.add(o); }); });
    if (SG.wizard.group) SG.wizard.group.traverse(o => { if (o.isMesh) wiz.add(o); });
    SG.gfx.scene.traverseVisible(o => {
      if (o.material && !mon.has(o) && !wiz.has(o)) ([].concat(o.material)[0].transparent ? fx : scene).push(o);
    });
    return { mon: Array.from(mon), scene: scene, fx: fx, wiz: Array.from(wiz) };
  }
  function hide(list) {                                       // 移出鏡頭看得到的圖層：子物件與動畫都不受影響
    const was = list.map(o => o.layers.mask);
    list.forEach(o => { o.layers.mask = 0; });
    return () => list.forEach((o, i) => { o.layers.mask = was[i]; });
  }

  /* ---------- 改寫著色器 ----------
   * 1 = 寫在外面、算到一半會改的變數（全域變數）搬進 main；2 = 另外再拿掉 discard（鏤空、溶解）。
   * 蘋果的工程師說第一種在 iPhone 很貴（WebKit 錯誤 255987）；有 discard 的材質，顯示卡沒辦法先找出誰在最前面，後面的也要算光照。
   * 第一種算出來的畫面一模一樣；第二種畫面會不對，只用來看最多能省多少 */
  const TYPE = '(?:float|int|bool|[bi]?vec[234]|mat[234])', DECL = new RegExp('^\\s*' + TYPE + '\\s+\\w+\\s*[=,;][^{}]*;\\s*$');
  function rewrite(src, mode) {
    if (src.indexOf('pc_fragColor') < 0) return src;          // 只改像素那一半
    // three.js 自己的兩個：沒開清漆、絨毛的材質根本用不到
    src = src.replace(/vec3 (clearcoat|sheen)Specular = vec3\( 0\.0 \);/g, (all, k) => src.indexOf('#define USE_' + k.toUpperCase()) < 0 ? '' : all);
    let at = src.search(/\bvoid\s+main\s*\(\s*\)\s*\{/);
    if (at < 0) return src;
    // slotmat.js 的 sEnv 在兩個算環境反光的函式裡用到：改成在 main 裡呼叫完再乘，乘的順序不變，結果一樣
    if (/\bsEnv\b/.test(src)) {
      src = src.slice(0, at).replace(/envMapColor\.rgb \* sEnv;/g, 'envMapColor.rgb;') + src.slice(at).replace(/\bgetIBL(Irradiance|Radiance)\( ([^;]*) \);/g, 'getIBL$1( $2 ) * sEnv;');
      at = src.search(/\bvoid\s+main\s*\(\s*\)\s*\{/);
    }
    const lines = src.slice(0, at).split('\n'), code = lines.map(l => l.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '')), found = [], moved = [];
    let depth = 0, cond = 0;
    code.forEach(function (l, i) {
      if (!depth && !cond && DECL.test(l)) found.push(i);
      if (/^\s*#\s*if/.test(l)) cond++; else if (/^\s*#\s*endif/.test(l)) cond--;
      depth += l.split('{').length - l.split('}').length;
    });
    // 其他部分切成一段一段（一個函式一段）。函式裡自己宣告了同名的變數，用的是它自己那一個，不算數
    const blocks = [];
    let cur = '';
    depth = 0;
    code.filter((l, i) => found.indexOf(i) < 0).join('\n').split(/([{};])/).forEach(function (t) {
      cur += t;
      if (t === '{') depth++; else if (t === '}') depth--;
      if (!depth && (t === '}' || t === ';')) { blocks.push(cur); cur = ''; }
    });
    blocks.push(cur);
    const names = l => {
      let was;
      do { was = l; l = l.replace(/\([^()]*\)/g, ''); } while (l !== was);
      return l.trim().replace(/^\w+\s+/, '').split(',').map(v => v.trim().split(/[\s=]/)[0]);
    };
    found.forEach(function (i) {
      lines[i] = code[i].split(';').filter(d => d.trim()).map(function (d) {
        const shared = names(d).some(v => {
          const use = new RegExp('\\b' + v + '\\b'), own = new RegExp('\\b' + TYPE + '\\s+' + v + '\\b');
          return blocks.some(b => use.test(b) && !own.test(b));
        });
        if (!shared) moved.push(d.trim() + ';');
        return shared ? d + ';' : '';
      }).join('');
    });
    let body = src.slice(at);
    if (moved.length) body = body.replace('{', () => '{\n' + moved.join('\n') + '\n');
    const out = lines.join('\n') + body;
    return mode > 1 ? out.replace(/\bdiscard\s*;/g, ';') : out;
  }
  PC.rewrite = rewrite;
  /* 這一格用到的材質全部改用改寫過的著色器再量，跟原本的輪流各量三次。回傳快了幾成（編不過就回傳 null）。
   * 改寫發生在交給瀏覽器編譯的那一刻，材質本身不動；量完把多編的著色器刪掉 */
  async function variant(mode, n) {
    const tag = '|pc' + (++serial), mats = new Map(), had = new Set(R.info.programs), G = SG.gfx;
    G.scene.traverseVisible(o => [].concat(o.material || []).forEach(m => {
      mats.set(m, Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null);
    }));
    function use(on) {
      mats.forEach(function (own, m) {
        if (own) m.customProgramCacheKey = own; else delete m.customProgramCacheKey;
        if (on) { const key = m.customProgramCacheKey; m.customProgramCacheKey = function () { return key.call(this) + tag; }; }
        m.needsUpdate = true;
      });
    }
    const check = R.debug.checkShaderErrors, send = gl.shaderSource, ext = gl.getExtension('KHR_parallel_shader_compile'), a = [], b = [];
    let made = [], ok = false;
    try {
      gl.shaderSource = function (s, src) { send.call(gl, s, rewrite(src, mode)); };
      R.debug.checkShaderErrors = false; R.collect = true;    // 先空跑一幀，全部交給瀏覽器同時編譯（跟 perf.programs 一樣）
      use(true);
      try { frame(); } finally { R.collect = false; R.debug.checkShaderErrors = check; delete gl.shaderSource; }
      made = R.info.programs.filter(p => !had.has(p));
      for (const t = performance.now(); ext && performance.now() - t < 20000 && made.some(p => !gl.getProgramParameter(p.program, ext.COMPLETION_STATUS_KHR));) await wait(30);
      ok = made.length > 0 && made.every(p => gl.getProgramParameter(p.program, gl.LINK_STATUS));
      if (ok) for (let k = 0; k < 3; k++) {
        use(true); frame(); a.push(time(n, frame));
        use(false); frame(); b.push(time(n, frame));
        await wait(20);
      }
    } finally {
      delete gl.shaderSource;
      use(false); frame(); sync();
      const all = R.info.programs;
      made.forEach(function (p) { const i = all.indexOf(p); if (i >= 0) { all[i] = all[all.length - 1]; all.pop(); } p.destroy(); });
      mats.forEach((own, m) => { const q = R.properties.get(m).programs; if (q) made.forEach(p => q.delete(p.cacheKey)); });
    }
    return ok ? 1 - mid(a) / mid(b) : null;
  }

  /* ---------- 檢測 ---------- */
  // 停格的畫面照平常的節奏顯示，數一秒多，看實際幾 FPS：包含瀏覽器把畫面、2D 畫布、介面疊在一起的時間
  const count = ms => new Promise(function (done) {
    let n = 0, t0 = 0;
    requestAnimationFrame(function tick(t) {
      if (!t0) t0 = t; else n++;
      if (t - t0 >= ms) done(n * 1000 / (t - t0)); else requestAnimationFrame(tick);
    });
  });
  const STEPS = 15;
  PC.run = async function () {
    if (PC.busy || PC.hunting || !first) return;
    if (SG.warp.on) return SG.hud.toast('換場中，等一下再按');
    const g = SG.gfx, W = g.w, H = g.h, S = g.samples, paint = R.render, was = SG.paused, r = { first: first };
    let only = null, step = 0, page;
    const none = function () {};
    async function say(text, live) {                          // live = 要看畫面的項目：只留一行字，不蓋住畫面
      card.classList.toggle('live', !!live);
      $('pcBar').style.width = (++step / STEPS * 100) + '%'; $('pcText').textContent = text;
      await wait(60);
    }
    r.early = early; r.bottom = slowWindow();
    PC.busy = true; SG.paused = true; real = g.render; g.render = none;
    R.render = function (scene, cam) { if (!only || only(scene)) paint.call(R, scene, cam); };
    show();
    try {
      await say('同一份固定的工作');
      r.now = fixed();
      frame(true);
      const n = Math.max(2, Math.min(6, Math.round(110 / time(2, frame)))), thrice = (fn, tex, k) => mid([0, 1, 2].map(() => time(k || n, fn, tex)));
      const sets = parts(), got = { all: [], shadow: [] };
      for (let k = 0; k < 3; k++) {
        await say('怪物、場景、特效 ' + (k + 1) + '／3');
        got.all.push(time(n, frame));
        got.shadow.push(time(n, () => frame(true)));
        for (const key in sets) { const back = hide(sets[key]); (got[key] = got[key] || []).push(time(n, frame)); back(); }
        got.all.push(time(n, frame));
      }
      r.all = mid(got.all); r.shadow = Math.max(0, mid(got.shadow) - r.all);
      for (const key in sets) r[key] = Math.max(0, r.all - mid(got[key]));
      await say('後製');
      const post = (mats, tex) => { only = s => s === g.quadScene && (mats.indexOf(g.quad.material) >= 0 || g.quad.material === mCopy); try { return thrice(frame, tex, 8); } finally { only = null; } };
      r.clean = g.despeckle && !g.slim ? post([g.mClean], g.clean.texture) : 0;
      r.bloom = post([g.mDown, g.mDown4, g.mUp], g.levels[0].texture);
      r.comp = post([g.mComp, g.mTone, g.mEdge]);           // 手機：去亮點併在調色那一步
      await say('解析度');
      try {
        g.resize(960, 540, S); frame(); r.half = thrice(frame);
        g.resize(160, 90, S); frame(); r.tiny = thrice(frame);
      } finally { g.resize(W, H, S); frame(); }
      for (const mode of [1, 2]) { await say('改寫著色器 ' + mode + '／2'); r['v' + mode] = await variant(mode, n); }
      const fx2d = $('fx2d'), hud = $('hud'), live = async function (text, draw, off) {
        await say(text, true);
        if (off) off.style.display = 'none';
        try { g.render = draw; await wait(500); return await count(1300); } finally { g.render = none; if (off) off.style.display = ''; }
      };
      const f1 = await live('停格的畫面', real);
      r.fps2d = await live('不疊 2D 畫布', real, fx2d);
      r.fpsHud = await live('不疊介面', real, hud);
      r.fps = (f1 + await live('停格的畫面', real)) / 2;      // 頭尾各數一次：手機越測越熱，才不會全算在後面幾項頭上
      r.fpsNone = await live('什麼都不畫', none);
      await say('同一份固定的工作');
      const again = fixed();
      r.now = { gpu: (r.now.gpu + again.gpu) / 2, cpu: Math.min(r.now.cpu, again.cpu) };
      r.world = SG.worlds.current; r.size = W + '×' + H;
      r.sec = hist.reduce((s, h) => s + h.t, 0); r.hist = hist.map(h => Math.round(h.n / h.t));
      if (gl.isContextLost()) throw Error('顯示卡中斷了，請重新整理');
      page = report(PC.last = r);
    } catch (err) {
      page = '<h3>檢測中斷</h3><p>' + String(err && err.message || err).replace(/</g, '&lt;') + '</p>';
    } finally {
      g.render = real; R.render = paint; SG.paused = was; PC.busy = false;
    }
    SG.paused = true;                                         // 看結果的時候遊戲繼續停著
    card.className = 'done'; $('pcPage').innerHTML = page;
    $('pcClose').onclick = function () { card.className = ''; SG.paused = was; SG.sfx.play('ui.close'); };
    $('pcAgain').onclick = function () { SG.paused = was; PC.run(); };
  };

  /* ---------- 找掉幀原因 ----------
   * 停格的時候 FPS 是滿的，掉幀只發生在遊戲進行中，所以要一邊玩一邊找。
   * 照常玩；等 FPS 掉下來，就一次關掉一樣東西約 3 秒，前後都恢復原狀當對照。關掉哪一樣 FPS 會回來，就是它。
   * 每次對照之前順便量一次固定的工作，看機器當下有沒有變慢 */
  const LOW = 50, PATIENCE = 180;
  const PIECES = [['出怪與子彈', () => SG.game, 'update'], ['開獎', () => SG.shows, 'update'], ['主角', () => SG.wizard, 'update'], ['場景', () => SG.env, 'update'],
    ['粒子', () => SG.fx, 'update'], ['粒子上傳', () => SG.fx, 'build'], ['2D', () => SG.overlay, 'draw']];
  let win = null, spent = null;
  function lap(raw, start, prepared, submitted) {             // 主迴圈每一幀呼叫：raw 是跟上一幀的間隔（秒）
    if (!win || raw > 0.5 || document.hidden) return;
    win.n++; win.t += raw * 1000;
    win.step += prepared - start; win.draw += submitted - prepared; win.hud += performance.now() - submitted;
    if (raw > 0.025) win.late++;
  }
  // 記 ms 毫秒的遊戲幀。中間切到別的分頁、換場或進開獎表演就作廢（回傳 null）
  async function sample(ms) {
    const w = win = { n: 0, t: 0, step: 0, draw: 0, hud: 0, late: 0 }, t0 = performance.now();
    let ok = true;
    while (w.t < ms) {
      await wait(50);
      if (document.hidden || SG.warp.on || SG.shows.list.length || performance.now() - t0 > ms * 3 + 2000) { ok = false; break; }
    }
    win = null;
    return ok && w.n ? { n: w.n, fps: w.n * 1000 / w.t, ms: w.t / w.n, step: w.step / w.n, draw: w.draw / w.n, hud: w.hud / w.n, late: w.late / w.n } : null;
  }
  async function calm() { while (document.hidden || SG.warp.on || SG.shows.list.length) await wait(200); }
  function speed() {                                          // 機器現在的速度：跟開場同一份工作，份量少一點，只停頓一下
    const to = SG.gfx.clean, view = to.viewport.clone();
    mLoad.uniforms.tSrc.value = SG.assets.tex.noise;
    to.viewport.set(0, 0, 1280, 720);
    let gpu;
    try { gpu = time(3, () => SG.gfx.pass(mLoad, to), to.texture); } finally { to.viewport.copy(view); }
    return { gpu: gpu, cpu: sums(400) * 4 };
  }
  // 每一項：關掉，回傳怎麼恢復
  function switches() {
    const g = SG.gfx, none = function () {}, W = g.w, H = g.h, S = g.samples;
    const swap = (o, k, fn) => { const own = Object.prototype.hasOwnProperty.call(o, k), was = o[k]; o[k] = fn; return () => { if (own) o[k] = was; else delete o[k]; }; };
    const off = el => { const was = el.style.display; el.style.display = 'none'; return () => { el.style.display = was; }; };
    const all = list => () => { const back = list.map(f => f()); return () => back.reverse().forEach(f => f()); };
    const drawn = (before, after) => { const draw = g.render; return swap(g, 'render', function () { before(); try { return draw.apply(g, arguments); } finally { if (after) after(); } }); };
    const sound = function () {
      const X = SG.sfx, was = X.muted;
      X.muted = true;                                         // 直接改旗標：不動玩家存起來的設定；音樂自己會停
      if (X.stopAll) X.stopAll(0.05);
      const hold = setTimeout(() => X.ctx && X.ctx.suspend().catch(none), 400);
      return function () { clearTimeout(hold); X.muted = was; if (X.ctx && !was) X.ctx.resume().catch(none); };
    };
    const flat = all([() => swap(SG.overlay, 'draw', none), () => off($('fx2d'))]), hud = () => off($('hud'));
    const still = () => { const was = SG.paused; SG.paused = true; return () => { SG.paused = was; }; };
    const blank = () => swap(g, 'render', none);
    let seen = [];
    return [
      ['聲音', sound],
      ['遊戲計算', still],
      ['怪物', () => drawn(() => { seen = []; SG.game.eachInst(k => { if (k.used && k.group.visible) { k.group.visible = false; seen.push(k.group); } }); }, () => seen.forEach(o => { o.visible = true; }))],
      ['怪物動作', () => swap(T.Skeleton.prototype, 'update', none)],
      ['影子', () => drawn(() => { const s = SG.env.moon.shadow; s.autoUpdate = s.needsUpdate = false; })],
      ['2D 特效', flat],
      ['介面', hud],
      ['3D 特效', () => hide(parts().fx)],
      ['粒子上傳', () => swap(SG.fx, 'build', none)],
      ['場景', () => hide(parts().scene)],
      ['降到 960×540', () => { g.resize(960, 540, S); return () => g.resize(W, H, S); }],
      ['整個 3D 畫面', blank],
      ['全部', all([sound, still, flat, hud, blank])]
    ];
  }
  PC.hunt = async function () {
    if (PC.busy || PC.hunting || !first) return;
    PC.hunting = true;
    const usual = PC.record, r = { first: first, list: [], base: [], speed: [] }, undo = [];
    const say = (text, k) => { $('pcText').textContent = text; $('pcBar').style.width = k * 100 + '%'; };
    let page, back = null;
    show();
    $('pcHead').textContent = '請照常玩，不要離開';
    card.className = 'run live hunt';
    PC.record = function (raw, a, b, c) { usual(raw, a, b, c); lap(raw, a, b, c); };
    try {
      // 1. 等它掉下來：連續兩段 1.5 秒都低於 LOW 才算
      const t0 = performance.now();
      const fall = async function (limit, k) {
        for (let low = 0; low < 2;) {
          await calm();
          const w = await sample(1500);
          if (!w) continue;
          low = w.fps < LOW ? low + 1 : 0;
          if (!r.good || w.fps > r.good.fps) r.good = w;
          say('現在 ' + w.fps.toFixed(0) + ' FPS，等它掉下來', k);
          if (performance.now() - t0 > limit * 1000) return false;
        }
        return true;
      };
      r.fell = await fall(PATIENCE, 0);
      r.wait = (performance.now() - t0) / 1000;
      // 2. 輪流關掉
      const list = switches(), took = {};
      PC.busy = true;                                         // 這段時間的 FPS 是故意弄出來的：不列入平常的紀錄，電腦也不要因此換解析度
      const trigger = SG.shows.trigger;
      SG.shows.trigger = function () { return false; };       // 先不進開獎表演（照倍率直接派彩），不然一直被打斷
      undo.push(() => { SG.shows.trigger = trigger; });
      PIECES.forEach(function (p) {
        const o = p[1](), own = o && Object.prototype.hasOwnProperty.call(o, p[2]), fn = o && o[p[2]];
        if (!fn) return;
        o[p[2]] = function () { const t = performance.now(); try { return fn.apply(this, arguments); } finally { if (spent) spent[p[0]] = (spent[p[0]] || 0) + performance.now() - t; } };
        undo.push(() => { if (own) o[p[2]] = fn; else delete o[p[2]]; });
      });
      const base = async function () {                        // 對照：全部恢復原狀
        for (;;) {
          await calm();
          spent = null; r.speed.push(speed());
          await wait(400);
          const mine = spent = {}, w = await sample(1600);
          spent = null;
          if (!w) continue;
          for (const k in mine) took[k] = (took[k] || 0) + mine[k];
          r.base.push(w);
          return w;
        }
      };
      let before = await base();
      for (let i = 0; i < list.length; i++) {
        const name = list[i][0];
        // 自己好了就先等它再掉下來，不然比不出來（最多再等 PATIENCE 秒）
        if (r.fell && before.fps > 55) { PC.busy = false; const again = await fall(r.wait + PATIENCE, i / list.length); PC.busy = true; if (again) before = await base(); }
        let w = null;
        for (let tries = 0; !w && tries < 4; tries++) {
          await calm();
          say((name[0] === '降' ? '' : '關掉') + name + '（' + (i + 1) + '／' + list.length + '）', (i + 1) / list.length);
          back = list[i][1]();
          await wait(700);
          w = await sample(1900);
          back(); back = null;
        }
        const after = await base();
        if (w) r.list.push({ name: name, fps: w.fps, from: (before.fps + after.fps) / 2, ms: w.ms, step: w.step, draw: w.draw, hud: w.hud, late: w.late });
        before = after;
      }
      const n = r.base.reduce((s, w) => s + w.n, 0);
      r.took = Object.keys(took).map(k => [k, took[k] / n]);
      if (gl.isContextLost()) throw Error('顯示卡中斷了，請重新整理');
      r.world = SG.worlds.current; r.size = SG.gfx.w + '×' + SG.gfx.h;
      page = verdict(PC.found = r);
    } catch (err) {
      page = '<h3>檢測中斷</h3><p>' + String(err && err.message || err).replace(/</g, '&lt;') + '</p>';
    } finally {
      if (back) back();
      undo.reverse().forEach(f => f());
      win = spent = null;
      PC.record = usual; PC.busy = PC.hunting = false;
    }
    const was = SG.paused;
    SG.paused = true;
    card.className = 'done'; $('pcPage').innerHTML = page;
    $('pcClose').onclick = function () { card.className = ''; SG.paused = was; SG.sfx.play('ui.close'); };
    $('pcAgain').onclick = function () { card.className = ''; SG.paused = was; PC.hunt(); };
  };
  function verdict(r) {
    const one = v => v.toFixed(1), whole = v => v.toFixed(0), avg = k => r.base.reduce((s, w) => s + w[k], 0) / r.base.length;
    // 補回多少：從對照的 FPS 到 60 之間，關掉之後追回幾成
    r.list.forEach(e => { e.won = e.from < 57 ? (e.fps - e.from) / (60 - e.from) : 0; });
    const single = r.list.filter(e => e.name !== '全部'), best = single.slice().sort((a, b) => b.won - a.won), top = best.filter(e => e.won > 0.6), every = r.list.find(e => e.name === '全部');
    const row = (t, list) => '<div class="pc-row"><em>' + t + '</em>' + list.map(e => '<span>' + e[0] + '<b>' + e[1] + '</b></span>').join('') + '</div>';
    const did = n => (n[0] === '降' ? '' : '關掉') + n, cell = e => '<div><span>' + did(e.name) + '</span><small>' + one(e.step + e.draw + e.hud) + ' ms</small><small>' + whole(e.from) + ' →</small><b class="' + (e.won > 0.6 ? 'ok' : '') + '">&nbsp;' + whole(e.fps) + '</b></div>';
    const text = !r.fell && avg('fps') > 55 ? 'FPS 沒有掉下來' : top.length ? top.slice(0, 3).map(e => '「' + did(e.name) + '」').join('、') + ' FPS 就回來' : every && every.won < 0.6 ? '全部關掉也只有 ' + whole(every.fps) + ' FPS：不是遊戲太重，是瀏覽器或系統不給畫' : '沒有哪一項關掉就會好，最有幫助的是「' + did(best[0].name) + '」';
    const half = Math.ceil(r.list.length / 2), a = r.speed[0], z = r.speed[r.speed.length - 1], tail = r.speed.slice(-3);
    const order = [];
    for (let i = 0; i < half; i++) { order.push(r.list[i]); if (r.list[i + half]) order.push(r.list[i + half]); }
    const f = r.good || r.base[0];
    return '<h3>找掉幀原因<small>' + r.world + '　' + r.size + '　等了 ' + whole(r.wait) + ' 秒掉下來　iOS ' + ((navigator.userAgent.match(/Version\/([\d.]+)/) || [])[1] || '－') + '</small></h3>' +
      '<p class="pc-say' + (top.length ? '' : ' no') + '">' + text + '</p>' +
      '<div class="pc-grid">' + order.map(cell).join('') + '</div>' +
      row('順的時候', [['FPS', whole(f.fps)], ['計算', one(f.step)], ['送繪', one(f.draw)], ['介面', one(f.hud)]]) +
      row('掉幀的時候', [['FPS', whole(avg('fps'))], ['計算', one(avg('step'))], ['送繪', one(avg('draw'))], ['介面', one(avg('hud'))], ['超過 25ms', whole(avg('late') * 100) + '%']]) +
      row('計算花在', r.took.map(e => [e[0], one(e[1])])) +
      row('機器速度', [['顯示卡', one(r.first.gpu) + ' → ' + one(a.gpu) + ' → ' + one(least(tail.map(s => s.gpu)))], ['處理器', one(r.first.cpu) + ' → ' + one(a.cpu) + ' → ' + one(least(tail.map(s => s.cpu)))]]);
  }

  /* ---------- 畫面 ---------- */
  function show() {
    if (!card) {
      card = document.createElement('div'); card.id = 'perfCheck';
      card.innerHTML = '<div class="pc-run"><b id="pcHead"></b><i><u id="pcBar"></u></i><span id="pcText"></span></div>' +
        '<div class="pc-page"><div id="pcPage"></div><div class="pc-foot"><span>請截圖這一頁</span><button type="button" id="pcAgain">再測一次</button><button type="button" id="pcClose">關閉</button></div></div>';
      $('stage').appendChild(card);
    }
    card.style.transform = $('hud').style.transform;          // 跟介面一樣縮放
    $('pcHead').textContent = '效能檢測中，請不要離開';
    card.className = 'run';
  }
  let card = null;
  function report(r) {
    const f = r.first, one = v => v.toFixed(1), name = ((document.querySelector('#devPanel .dv-scene:not(.dv-fx) .on') || {}).textContent || r.world);
    const os = (navigator.userAgent.match(/OS (\d+[_.\d]*)/) || [])[1], ver = (navigator.userAgent.match(/Version\/([\d.]+)/) || [])[1];
    const slow = (a, b) => { const k = b / a; return '<td class="' + (k > 1.2 ? 'bad' : 'ok') + '">' + (k > 1.08 ? '慢 ' + k.toFixed(1) + ' 倍' : k < 0.92 ? '快 ' + (1 / k).toFixed(1) + ' 倍' : '一樣快') + '</td>'; };
    const cmp = (t, a, b) => '<tr><th>' + t + '</th><td>' + one(a) + ' → ' + one(b) + '</td>' + slow(a, b) + '</tr>';
    const row = (t, list) => '<div class="pc-row"><em>' + t + '</em>' + list.map(e => '<span>' + e[0] + '<b>' + e[1] + '</b></span>').join('') + '</div>';
    const gain = v => v === null ? '編不過' : (v >= 0 ? '快 ' : '慢 ') + Math.abs(v * 100).toFixed(0) + '%';
    const h = r.hist.length > 16 ? r.hist.slice(0, 10).concat('…', r.hist.slice(-5)) : r.hist;
    const live = (title,w) => !w ? '' : row(title + ' ' + Math.round(w.start) + '–' + Math.round(w.end) + 's',
      [['FPS',one(w.fps)],['更新',one(w.step)],['送繪',one(w.draw)],['介面',one(w.hud)],
       ['超過 25ms',Math.round(100*w.late)+'%'],['面數',Math.round(w.tri/1000)+'k']]);
    return '<h3>效能檢測<small>' + name + '　' + r.size + '　玩了 ' + Math.floor(r.sec / 60) + ' 分 ' + Math.round(r.sec % 60) + ' 秒' + (os ? '　iOS ' + (ver || os.replace(/_/g, '.')) : '') + '</small></h3>' +
      '<table><caption>剛開場 → 現在（毫秒，越少越快）</caption>' + cmp('顯示卡：固定的工作', f.gpu, r.now.gpu) + cmp('處理器：固定的工作', f.cpu, r.now.cpu) +
      (f.world === r.world ? cmp('停格重繪一幀', f.frame, r.all) : '') + '</table>' +
      '<div class="pc-row"><em>每 10 秒 FPS</em><b class="pc-h">' + h.join(' ') + '</b></div>' +
      live('開場',r.early) + live('低谷',r.bottom) +
      row('這一格花在', [['怪物', one(r.mon)], ['場景', one(r.scene)], ['特效', one(r.fx)], ['主角', one(r.wiz)], ['影子', one(r.shadow)]]) +
      row('後製', [['去亮點', one(r.clean)], ['泛光', one(r.bloom)], ['合成', one(r.comp)]]) +
      row('換解析度', [['960×540', one(r.half)], ['160×90', one(r.tiny)]]) +
      row('改寫著色器', [['變數搬進去', gain(r.v1)], ['再拿掉鏤空', gain(r.v2)]]) +
      row('停格 FPS', [['全開', r.fps.toFixed(0)], ['不疊 2D', r.fps2d.toFixed(0)], ['不疊介面', r.fpsHud.toFixed(0)], ['什麼都不畫', r.fpsNone.toFixed(0)]]);
  }
})();
