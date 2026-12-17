/* 資源載入：assets/pack_*.js 已經把圖片與模型以 data: URL 放在 window.ASSETS，
 * 這裡把它們轉成 THREE 的貼圖與模型。另外用 Canvas2D 程序化畫出幾張怪物用的細節貼圖（皮膚、鱗片、羽毛、雜訊）。
 * 細節貼圖格式（det_*）：R = 高度、G = 明暗（128 = 平均）、B = 粗糙。 */
(function () {
  'use strict';
  var SG = window.SG, A = {};                       // window.ASSETS：資源包由 js/preload.js 在背景下載，load() 時才讀
  var tex = {}, models = {};
  SG.assets = { tex: tex, models: models };

  function loadImage(src) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('image load failed')); };
      img.src = src;
    });
  }

  function makeTex(img, srgb, repeat) {
    var t = new THREE.Texture(img);
    t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  function dataToBuffer(url) {
    var b64 = url.slice(url.indexOf(',') + 1);
    var bin = atob(b64), n = bin.length, u8 = new Uint8Array(n);
    for (var i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }

  /* ---------- 程序化細節貼圖 ---------- */
  function hash(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function vnoise(x, y, p) {                       // 可無縫拼接的值雜訊（週期 p）
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi % p, yi % p), b = hash((xi + 1) % p, yi % p), c = hash(xi % p, (yi + 1) % p), d = hash((xi + 1) % p, (yi + 1) % p);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, p, oct) { var s = 0, a = 0.5, f = 1; for (var i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, p * f); a *= 0.5; f *= 2; } return s; }

  function canvasTex(S, fn) {
    var c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), id = g.createImageData(S, S), d = id.data;
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var o = (y * S + x) * 4, v = fn(x / S, y / S);
      d[o] = v[0]; d[o + 1] = v[1]; d[o + 2] = v[2]; d[o + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    return makeTex(c, false, true);
  }
  var cl = function (v) { return v < 0 ? 0 : v > 255 ? 255 : v; };

  /* 皮膚：毛孔與細紋（巨人、家精） */
  function skinTex() {
    return canvasTex(256, function (u, v) {
      var n = fbm(u * 8, v * 8, 8, 4), w = fbm(u * 3 + 7, v * 24, 3, 3);
      var pore = Math.pow(1 - vnoise(u * 64, v * 64, 64), 6);
      var wr = Math.abs(w - 0.5) < 0.03 ? 1 : 0;
      var h = 150 + (n - 0.5) * 120 - pore * 90 - wr * 50;
      return [cl(h), cl(128 + (n - 0.5) * 60 - pore * 30), cl(150 + pore * 60)];
    });
  }
  /* 鱗片：一排排交錯的盾形鱗（古龍） */
  function scaleTex() {
    var N = 8;
    return canvasTex(256, function (u, v) {
      var y = v * N, row = Math.floor(y), fy = y - row;
      var x = u * N + (row % 2) * 0.5, fx = x - Math.floor(x) - 0.5;
      var d = Math.sqrt(fx * fx * 1.6 + (fy - 0.15) * (fy - 0.15));
      var edge = Math.min(1, Math.max(0, (0.62 - d) * 6));
      var h = 60 + 170 * Math.pow(edge, 0.6) * (0.6 + 0.4 * fy) + (hash(Math.floor(x), row) - 0.5) * 40;
      var n = fbm(u * 16, v * 16, 16, 3);
      return [cl(h + (n - 0.5) * 30), cl(100 + edge * 50 + (n - 0.5) * 40), cl(120 - edge * 60)];
    });
  }
  /* 羽毛：交疊的羽片與橫向斑紋（貓頭鷹） */
  function featherTex() {
    var N = 10;
    return canvasTex(256, function (u, v) {
      var y = v * N, row = Math.floor(y), fy = y - row;
      var x = u * N * 0.8 + (row % 2) * 0.5, fx = x - Math.floor(x) - 0.5;
      var tip = 1 - Math.min(1, Math.sqrt(fx * fx * 3 + fy * fy * 0.9));
      var barb = 0.5 + 0.5 * Math.sin((fx * 40 + fy * 10));
      var shaft = Math.abs(fx) < 0.02 ? 1 : 0;
      var h = 80 + tip * 150 + barb * 20 + shaft * 30;
      var bar = 0.5 + 0.5 * Math.sin(v * N * 2 * 3.1416 * 0.5 + fbm(u * 4, v * 4, 4, 2) * 3);
      return [cl(h), cl(128 + (bar - 0.5) * 90 + (tip - 0.5) * 30), cl(170)];
    });
  }
  /* 平滑雜訊：消散效果、霧、火焰（R、G 兩組不同的 fbm，B 細碎雜訊） */
  function noiseTex() {
    return canvasTex(256, function (u, v) {
      return [cl(fbm(u * 4, v * 4, 4, 5) * 255), cl(fbm(u * 4 + 13, v * 4 + 7, 4, 5) * 255), cl(vnoise(u * 64, v * 64, 64) * 255)];
    });
  }
  /* 平坦：沒有細節 */
  function flatTex() { return canvasTex(4, function () { return [128, 128, 160]; }); }

  SG.assets.load = function (progress) {
    A = window.ASSETS || {};
    var keys = Object.keys(A), jobs = [], done = 0, total = keys.length + 6;
    var tick = function () { done++; if (progress) progress(done / total); };
    // 獨立角色 GLB 需保留骨架與動作，資料包內的靜態模型只使用場景。
    var buffers = (window.SG_PRELOAD && SG_PRELOAD.models) || {};
    var characters = Object.keys(buffers);
    total += characters.length;
    characters.forEach(function (key) {
      jobs.push(new Promise(function (resolve, reject) {
        var bytes = buffers[key];
        delete buffers[key];
        new THREE.GLTFLoader().parse(bytes, '', function (glb) {
          models[key] = { scene: glb.scene, animations: glb.animations };
          tick(); resolve();
        }, function (err) { reject(new Error(key + ' GLB 解析失敗 ' + (err.message || err))); });
      }));
    });
    keys.forEach(function (k) {
      if (k.indexOf('tex_') === 0 || k.indexOf('det_') === 0 || k.indexOf('sky_') === 0) {
        jobs.push(loadImage(A[k]).then(function (img) {
          var srgb = /_col$/.test(k) || k.indexOf('sky_') === 0;
          tex[k] = makeTex(img, srgb, k.indexOf('sky_') !== 0);
          tick();
        }));
      } else if (k.indexOf('glb_') === 0) {
        jobs.push(new Promise(function (res, rej) {
          new THREE.GLTFLoader().parse(dataToBuffer(A[k]), '', function (g) { models[k.slice(4)] = g.scene; tick(); res(); }, rej);
        }));
      }
    });
    tex.det_skin = skinTex(); tick();
    tex.det_scales = scaleTex(); tick();
    tex.det_feather = featherTex(); tick();
    tex.det_flat = flatTex(); tick();
    tex.noise = noiseTex(); tick();
    tick();
    return Promise.all(jobs);
  };
})();
