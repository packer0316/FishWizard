/* 載入畫面：頁面一打開就顯示（不等任何腳本、不等場景尺寸），並負責最大宗的下載進度。
 *   1. 背景下載獨立 GLB 與 assets/pack_*.js（其他貼圖、模型、音效），邊下載邊推進度條。
 *      GLB 解壓後（js/gunzip.js）放在 SG_PRELOAD.models，資料包寫入 window.ASSETS。main.js 等 SG_PRELOAD.ready 才讀。
 *   2. 用 file:// 直接開 index.html 時瀏覽器不准 fetch，改用 <script> 載入資料包，獨立 GLB 由玩家選取。
 *   3. SG_LOADING.set(進度 0..1, 文字)：main.js 後面建場景的各個步驟也用它更新（進度只會往前，不會倒退）。
 * 魔法陣、光點、進度條上的流光都是 transform / opacity 動畫，由合成器執行：
 * 主執行緒在編譯著色器、雕怪物而卡住的那幾秒，魔法陣照樣在轉，不會看起來像當機。 */
(function () {
  'use strict';
  // 各檔大約的大小（位元組，未壓縮）。平台用 gzip 分塊傳輸、拿不到總長度，只能用這個估進度；不準也沒關係，每檔下載完就補滿
  var FILES = [['assets/pack_veilmoor.js', 1285680], ['assets/pack_chest.js', 655117], ['assets/pack_tex.js', 741646], ['assets/pack_detail.js', 1229623], ['assets/pack_sfx.js', 5187427], ['assets/pack_portraits.js', 694977], ['assets/pack_sculpt.js', 8309949], ['assets/pack_slim.js', 1123313]];
  FILES.push(['assets/pack_library.js', 139373]);
  FILES.push(['assets/pack_sfx_clown.js', 2171870]);      // 胖小丑「紅心豪賭」的音效（tools/sfx_clown.py）；js/sfx.js 會自動跟 pack_sfx.js 一起解碼
  if (!/[?&]matcap=0/.test(location.search)) FILES.push(['assets/pack_matcap.js', 5570618], ['assets/pack_props.js', 3427345]);      // 角色、大獎道具改查光球圖（js/matcap.js、js/propcap.js）
  var DL = 0.6;                                         // 下載佔整條進度的比例（其餘是 main.js 建場景的步驟）
  var $ = function (id) { return document.getElementById(id); };
  var root = $('loading'), bar = $('ldBar'), head = $('ldHead'), txt = $('ldText'), pct = $('ldPct'), shown = 0;

  window.SG_LOADING = {
    set: function (p, text) {
      if (p > shown) {
        shown = Math.min(1, p);
        bar.style.width = head.style.left = (shown * 100).toFixed(1) + '%';
        pct.textContent = Math.floor(shown * 100) + '%';
      }
      if (text) txt.textContent = text;
    }
  };

  /* ---------- 魔法陣（SVG）：外圈符文環、中圈六芒星、內圈小環，三層各自慢慢轉；正中央一彎新月 ---------- */
  var RUNES = ['M0-3.5V3.5M0-3.5L3-1M0-.5L3 2', 'M-2-3.5V3.5M-2-3.5L2-1.5V3.5', 'M-1.5-3.5V3.5M-1.5-1.5L1.5 0L-1.5 1.5', 'M-2-3.5V3.5M-2-3.5L2-2L-2 0L2 3.5',
    'M2-3.5L-2 0L2 3.5', 'M-2.5-3.5L2.5 3.5M2.5-3.5L-2.5 3.5', 'M-1.5-3.5V3.5M-1.5-3.5L2-2L-1.5-.5', 'M-2-3.5V3.5M2-3.5V3.5M-2-1L2 1',
    'M0-3.5V3.5M-2-1.5L2 1.5', 'M0-3.5V3.5M-2.5-3.5L0-1L2.5-3.5', 'M-2-3.5L1-1L-1 1L2 3.5', 'M0-3.5V3.5M-2.5-1L0-3.5L2.5-1',
    'M-1.5-3.5V3.5M-1.5-3.5L1.5-2L-1.5 0L1.5 2L-1.5 3.5', 'M-2.5 3.5V-3.5L0-1L2.5-3.5V3.5', 'M0-3.5L2.5 0L0 3.5L-2.5 0Z', 'M-2.5-3.5V3.5L2.5-3.5V3.5'];
  function pts(n, r, a0) { var s = []; for (var i = 0; i < n; i++) { var a = (a0 + i * 360 / n) * Math.PI / 180; s.push((Math.cos(a) * r).toFixed(2) + ',' + (Math.sin(a) * r).toFixed(2)); } return s.join(' '); }
  var svg = function (cls, body) { return '<svg class="' + cls + '" viewBox="-100 -100 200 200" aria-hidden="true">' + body + '</svg>'; };
  var r1 = '<circle r="98" stroke-width=".7" opacity=".7"/><circle r="87" stroke-width="1.2"/>', i;
  for (i = 0; i < 36; i++) r1 += '<path transform="rotate(' + i * 10 + ') translate(0 -92.5)" stroke-width=".9" d="' + RUNES[(i * 7) % RUNES.length] + '"/>';
  for (i = 0; i < 4; i++) r1 += '<path transform="rotate(' + (i * 90 + 45) + ') translate(0 -98)" fill="#d9b264" d="M0-3L2 0L0 3L-2 0Z"/>';
  var r2 = '<circle r="81" stroke-width=".6" stroke-dasharray="1.5 3" opacity=".8"/>' +
    '<polygon points="' + pts(3, 78, -90) + '" stroke-width="1"/><polygon points="' + pts(3, 78, 90) + '" stroke-width="1"/><circle r="39" stroke-width=".8"/>';
  var r3 = '<circle r="31" stroke-width=".7"/>';
  for (i = 0; i < 6; i++) { var a = i * Math.PI / 3; r3 += '<circle cx="' + (Math.cos(a) * 31).toFixed(2) + '" cy="' + (Math.sin(a) * 31).toFixed(2) + '" r="2.6" stroke-width=".7" fill="#120e18"/>'; }
  var moon = '<path fill="#e9c477" stroke="none" d="M7-12.12A14 14 0 1 0 7 12.12A12.2 12.2 0 0 1 7-12.12Z"/><path fill="#fff1c8" stroke="none" transform="translate(9 -4)" d="M0-4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1-1Z"/>';
  $('ldCircle').innerHTML = svg('ld-r1', r1) + svg('ld-r2', r2) + svg('ld-r3', r3) + '<div class="ld-core"></div>' + svg('ld-moon', moon);

  // 往上飄的金色光點（很淡、很少，只是讓畫面有點生氣）
  var motes = '';
  for (i = 0; i < 14; i++) {
    var dur = 9 + (i * 37 % 10), s = 0.6 + (i * 53 % 10) / 10;
    motes += '<i style="left:' + ((i * 61 + 7) % 100) + '%;animation-duration:' + dur + 's;animation-delay:-' + (i * 29 % dur) + 's;--dx:' + ((i * 41 % 9) - 4) + 'vw;--s:' + s.toFixed(2) + '"></i>';
  }
  $('ldMotes').innerHTML = motes;

  // 淡出後整個拿掉（背後的動畫不要繼續耗效能）
  root.addEventListener('transitionend', function (e) { if (e.target === root && root.classList.contains('hide')) root.style.display = 'none'; });

  /* ---------- 下載資源包 ---------- */
  var models = [
    { key: 'castle', name: '月夜古堡', path: 'assets/worlds/Moonkeep_v4.glb', size: 856488, loaded: 0 },
    { key: 'square', name: '老城廣場', path: 'assets/worlds/Square_v3.glb', size: 860548, loaded: 0 },
    { key: 'shrine', name: '月桂祭壇', path: 'assets/worlds/Shrine_v4.glb', size: 1263800, loaded: 0 },
    { key: 'hall', name: '星盤宴會廳', path: 'assets/worlds/AstrolabeHall_v3.glb', size: 667972, loaded: 0 },
    { key: 'veilmoor', name: '紫霧墓園', path: 'assets/worlds/Veilmoor_v4.glb', size: 1270764, loaded: 0 },
    { key: 'library', name: '皇家魔法圖書館', path: 'assets/worlds/RoyalLibrary_v3.glb', size: 538708, loaded: 0 },
    { key: 'street', name: '街道', path: 'assets/worlds/Street_v2.glb', size: 497516, loaded: 0 },
    { key: 'duel', name: '雲巔石臺', path: 'assets/worlds/CloudTerrace_v1.glb', size: 1200196, loaded: 0 },
    { key: 'miser', name: '鐵鍊守財奴', path: 'assets/models/miser/Miser_v14.glb', size: 6041084, loaded: 0 },
    { key: 'wraith', name: '黑袍幽魂', path: 'assets/models/wraith/Wraith_v5.glb', size: 2847008, loaded: 0 },
    { key: 'treant', name: '古樹人', path: 'assets/models/treant/Treant_v5.glb', size: 1441076, loaded: 0 },
    { key: 'dryad', name: '樹精', path: 'assets/models/dryad/Treant_v6.glb', size: 2808480, loaded: 0 },
    { key: 'gargoyle', name: '石像鬼', path: 'assets/models/gargoyle/Gargoyle_v4.glb', size: 879232, loaded: 0 },
    { key: 'werewolf', name: '月夜狼人', path: 'assets/models/werewolf/Werewolf_v4.glb', size: 874916, loaded: 0 },
    { key: 'snowling', name: '小雪怪', path: 'assets/models/snowling/Snowling_v4.glb', size: 505236, loaded: 0 },
    { key: 'pumpkin', name: '南瓜小怪', path: 'assets/models/pumpkin/Pumpkin_v4.glb', size: 391192, loaded: 0 },
    { key: 'wizard', name: '玩家巫師', path: 'assets/models/wizard/PlayerWizard_v6.glb', size: 2053272, loaded: 0 },
    { key: 'brownie', name: '布朗尼家精', path: 'assets/models/brownie/Brownie_v5.glb', size: 516880, loaded: 0 },
    { key: 'cockatrice', name: '雞蛇', path: 'assets/models/cockatrice/Cockatrice_v4.glb', size: 867676, loaded: 0 },
    { key: 'pub', name: '紅心酒館', path: 'assets/worlds/DartPub_v1.glb', size: 3353632, loaded: 0 }
  ];
  // ?lit=0：光影還沒烘進貼圖的原始場景（烘焙工具與對照用，見 js/lit.js），只有本機的 tools/serve.js 找得到
  if (/[?&]lit=0(?:&|$)/.test(location.search)) {
    ['Moonkeep_v3', 'Square_v2', 'Shrine_v3', 'AstrolabeHall_v2', 'Veilmoor_v3', 'RoyalLibrary_v2', 'Street_v1'].forEach(function (name, i) { models[i].path = 'tools/lit_worlds/source/' + name + '.glb'; });
    models.splice(7, 1);                                // 雲巔石臺的原始版是程式做出來的，沒有模型檔
    [['pack_stone', 970122], ['pack_covers', 90080], ['pack_meadow', 423678], ['pack_duel', 558885]].forEach(function (f) { FILES.push(['tools/lit_worlds/source/' + f[0] + '.js', f[1]]); });
  }
  var total = 0, got = [];
  models.forEach(function (model) { total += model.size; });
  FILES.forEach(function (f) { total += f[1]; got.push(0); });
  function report() {
    var s = 0;
    for (var i = 0; i < models.length; i++) s += models[i].loaded;
    for (var j = 0; j < FILES.length; j++) s += Math.min(got[j], FILES[j][1]);
    SG_LOADING.set(0.02 + (DL - 0.02) * s / total);
  }
  function viaTag(j) {
    return new Promise(function (res, rej) {
      var el = document.createElement('script');
      el.src = FILES[j][0];
      el.onload = function () { got[j] = FILES[j][1]; report(); res(null); };
      el.onerror = function () { rej(new Error('載入失敗：' + FILES[j][0])); };
      document.head.appendChild(el);
    });
  }
  function viaFetch(j) {
    return fetch(FILES[j][0]).then(function (r) {
      if (!r.ok) throw new Error(FILES[j][0] + ' HTTP ' + r.status);
      if (!r.body || !window.TextDecoder) return r.text();
      var rd = r.body.getReader(), dec = new TextDecoder(), parts = [];
      return (function pump() {
        return rd.read().then(function (x) {
          if (x.done) { parts.push(dec.decode()); return parts.join(''); }
          got[j] += x.value.length; report();
          parts.push(dec.decode(x.value, { stream: true }));
          return pump();
        });
      })();
    }).then(function (code) { got[j] = FILES[j][1]; report(); return code; },
      function () { got[j] = 0; root.setAttribute('data-dl', 'tag'); return viaTag(j); });   // fetch 不行（例如跨來源被擋）：退回用 <script> 載
  }
  function run(code, src) {
    var el = document.createElement('script');
    el.text = code + '\n//# sourceURL=' + src;
    document.head.appendChild(el);
    el.remove();                                        // 跑完就拿掉：不然整包原始文字會一直留在記憶體裡
  }
  SG_LOADING.set(0.02, '翻開古老的魔法典籍…');
  var http = /^https?:$/.test(location.protocol) && !!window.fetch;
  root.setAttribute('data-dl', http ? 'fetch' : 'tag');                 // 實際用哪種方式下載（除錯用）
  // GLB 含骨架、動畫和 PBR 貼圖，始終以獨立二進位檔讀取。
  function fetchModel(model) {
    return new Promise(function (resolve, reject) {
      var req = new XMLHttpRequest();
      req.open('GET', model.path);
      req.responseType = 'arraybuffer';
      req.onprogress = function (e) {
        model.loaded = e.lengthComputable && e.total ? model.size * e.loaded / e.total : Math.min(model.size, e.loaded);
        report();
      };
      req.onload = function () {
        if (req.status >= 200 && req.status < 300) resolve(req.response);
        else reject(new Error(model.path + ' HTTP ' + req.status));
      };
      req.onerror = function () { reject(new Error('讀取失敗 ' + model.path)); };
      req.send();
    });
  }
  function chooseModel(model) {
    // file: 不允許頁面自動讀取相鄰的二進位檔。由使用者選取，資料只在本機解析。
    return new Promise(function (resolve) {
      var box = document.createElement('div'), hint = document.createElement('p'), input = document.createElement('input');
      box.className = 'ld-model';
      hint.textContent = '請選取 ' + model.path + '，或改用「開啟遊戲.cmd」自動載入。';
      input.type = 'file'; input.accept = '.glb'; input.setAttribute('aria-label', '選取' + model.name + '模型');
      input.onchange = async function () {
        var file = input.files[0];
        if (!file) return;
        if (file.name !== model.path.split('/').pop()) { hint.textContent = '請選取 ' + model.path; input.value = ''; return; }
        try {
          var bytes = await file.arrayBuffer();
          box.remove(); resolve(bytes);
        } catch (err) { hint.textContent = '讀取失敗，請重新選取 ' + model.path; input.value = ''; }
      };
      box.append(hint, input); root.appendChild(box);
    });
  }
  var preload = window.SG_PRELOAD = { models: {}, list: models };   // list：每個 GLB 的 key、路徑、大小（portraits.js 用來判斷頭像有沒有過期）
  var packs = Promise.all(FILES.map(function (f, j) { return http ? viaFetch(j) : viaTag(j); }))
    .then(function (codes) { codes.forEach(function (c, j) { if (c) run(c, FILES[j][0]); }); });
  async function loadModel(model) {
    var bytes = await (location.protocol === 'file:' ? chooseModel(model) : fetchModel(model));
    try { preload.models[model.key] = await SG_GUNZIP(bytes); }           // 平台上的 GLB 是壓過的，先解開；本機的原檔會原樣傳回
    catch (err) { throw new Error(model.path + ' ' + err.message); }
    model.loaded = model.size; report();
  }
  async function loadModels() {
    // 直接開 HTML 時一次只顯示一個選檔框。伺服器模式則並行下載。
    if (location.protocol === 'file:') {
      for (var i = 0; i < models.length; i++) await loadModel(models[i]);
    } else await Promise.all(models.map(loadModel));
  }
  preload.ready = Promise.all([packs, loadModels()]);
})();
