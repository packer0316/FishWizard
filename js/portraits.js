/* 怪物頭像：每種怪物的 3D 模型各拍一張去背的圖（自動面板的格子、鎖定圖示、獎圈用），不需要另外準備圖檔。
 *   平常直接用預先拍好的 assets/pack_portraits.js（node tools/bake_portraits.js 產生）；
 *   取景（VIEW）、模型檔、雕塑外形改過而還沒重拍的，記號對不上，只有那幾隻在載入時現場拍。
 *   材質、貼圖、姿勢動畫改了記號看不出來，要自己重拍（--check 會真的重拍一次來比）。網址加 ?portraits=live = 全部現場拍（比較用）。
 *   await SG.portraits.make()   準備好全部種類，結果放在 SG.portraits.url[key]（data URL）。每拍一隻讓出一次，進度條才會動
 *
 * 做法：怪物仍然放在遊戲場景裡（材質的著色器是依場景的燈光數量編譯的，換一個場景就得全部重新編譯），
 * 只是搬到遠離城堡的高空、標上圖層 1，用只看圖層 1 的相機拍；拍的時候暫時把月光與補光改成攝影棚的打光，拍完還原。
 * 畫面先畫進高動態範圍的緩衝區（跟遊戲一樣），再做色調映射、轉 sRGB、把透明度整理成瀏覽器要的格式。 */
(function () {
  'use strict';
  var SG = window.SG;
  var P = SG.portraits = { url: {}, size: 256 };

  /* 取景微調：yaw / pitch = 相機繞到怪物的哪一側、抬多高（弧度；0 = 正前方）
   *           zoom = 放大（大於 1 會裁掉邊緣，例如龍的尾巴），ox / oy = 畫面平移（佔畫面的比例）
   *           ph / t = 動作相位與時間（挑一個好看的姿勢），act = 特殊動作的進度
   *           exp = 曝光（預設 1.3）：攝影棚的打光比遊戲裡亮很多，顏色淺的（例如石頭）會被洗成一片白，個別調低 */
  var VIEW = {
    book: { yaw: 0.55, pitch: 0.30, ph: 0.5, t: 0.4 },
    fairy: { yaw: 0.45, pitch: 0.10, ph: 0.9, t: 1.3 },
    owl: { yaw: 0.50, pitch: 0.12, ph: 5.0, t: 0.8 },                          // 翅膀揚起的瞬間
    brownie: { yaw: 0.26, pitch: 0.035, zoom: 1.9, oy: 0.43, act: 0.25, t: 0.5, exp: 1.06, hideHalo: true },
    snowling: { yaw: .26, pitch: .04, zoom: 1.6, oy: .32, ph: 1.5, exp: .93 },
    pumpkin: { yaw: .18, pitch: .08, zoom: 1.05, ph: 0, t: 0, exp: 1.05 },
    wraith: { yaw: 0.40, pitch: 0.06, zoom: 1.25, oy: 0.10, ph: 0.5, t: 1.1 },
    treant: { yaw: 0.45, pitch: 0.06, zoom: 1.35, oy: 0.14, ph: 0.7, t: 0.6 },   // 大型的只拍上半身，臉才看得清楚
    dryad: { yaw: .23, pitch: .08, zoom: 2.48, ox: -.10, oy: .68, ph: .7, t: .6, exp: 1.07 },
    giant: { yaw: 0.45, pitch: 0.04, zoom: 1.6, oy: 0.20, ph: 0.7, t: 0.6 },
    dragon: { yaw: 0.5, pitch: 0.06, zoom: 1.9, ox: -0.38, oy: 0.2, ph: 0.8, t: 0.6 },
    gargoyle: { yaw: 0.45, pitch: 0.08, zoom: 1.1, ph: 5.95, t: 0.5, exp: 0.68 },
    chest: { yaw: 0.45, pitch: 0.14, zoom: 1.2, act: 0.3, ph: 0.7, t: 0.5 },           // 張嘴的那一刻：一眼看出不是普通的箱子
    cockatrice: { yaw: .64, pitch: .08, zoom: 2.78, ox: -.76, oy: .49, ph: .7, t: .5, exp: 1.04 },
    werewolf: { yaw: 0.33, pitch: 0.055, zoom: 2.44, ox: -0.131, oy: 0.61, ph: 0.7, t: 0.5, exp: 1.14 },   // 保留雙耳，縮成鎖定圖示時也看得見雙眼和獠牙
    miser: { yaw: 0.33, pitch: 0.05, zoom: 2.35, ox: -0.32, oy: 0.19, ph: 0.7, t: 0.5 },  // V6 臉部置中，兩側保留手銬與杖頭
    hydra: { yaw: 0.40, pitch: 0.06, zoom: 1.34, ox: -0.08, oy: 0.1, ph: 0.7, t: 0.5 },
    clown: { yaw: 0.3, pitch: 0.03, zoom: 2.8, ox: 0.03, oy: 0.49, ph: 0.7, t: 0.6, exp: 1 },      // 臉、荷葉領、頭上的球都在畫面裡
    hippogriff: { yaw: 0.45, pitch: 0.03, zoom: 2.35, ox: -0.22, oy: 0.29, act: 0.15, t: 0.6, exp: 1.2 }          // 人立前翅膀揚起的瞬間：臉、胸甲、兩翼、鞍袋都在畫面裡
  };
  P.VIEW = VIEW;

  var FRAG = [
    'precision highp float;',
    'uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uExposure;',
    'varying vec2 vUv;',
    'vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
    'void main() {',
    '  // 4 點雙線性 = 4x4 像素平均（原圖是 4 倍大）',
    '  vec4 s = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)) + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0))',
    '         + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)) + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0));',
    '  s *= 0.25;',
    '  vec3 c = pow(aces(max(s.rgb, 0.0) * uExposure), vec3(1.0 / 2.2));',
    '  // 邊緣像素的顏色已經乘過覆蓋率，要除回去；發光（加色混合）的部分沒有寫入透明度，用亮度當透明度',
    '  float a = max(clamp(s.a, 0.0, 1.0), max(c.r, max(c.g, c.b)));',
    '  gl_FragColor = vec4(a > 0.002 ? min(c / a, 1.0) : vec3(0.0), a);',
    '}'
  ].join('\n');

  var V = new THREE.Vector3(), B = new THREE.Vector3(), M = new THREE.Matrix4();
  /* 實際姿勢下的所有頂點（世界座標）：蒙皮的網格要自己算骨架變形。每個網格最多取約 6000 點 */
  function eachPoint(root, fn) {
    root.traverse(function (o) {
      if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position) return;
      var pos = o.geometry.attributes.position, n = pos.count, step = Math.max(1, Math.floor(n / 6000));
      var si = o.isSkinnedMesh ? o.geometry.attributes.skinIndex : null, sw = si ? o.geometry.attributes.skinWeight : null, sk = o.skeleton;
      for (var i = 0; i < n; i += step) {
        B.fromBufferAttribute(pos, i);
        if (si && sk) {
          B.applyMatrix4(o.bindMatrix);
          var x = 0, y = 0, z = 0, q = i * 4, all = sw.array[q] + sw.array[q + 1] + sw.array[q + 2] + sw.array[q + 3];      // 權重有的存小數、有的存整數，除以總和就都對
          for (var k = 0; k < 4; k++) {
            var w = sw.array[q + k] / all;
            if (!w) continue;
            var bi = si.array[i * 4 + k];
            M.multiplyMatrices(sk.bones[bi].matrixWorld, sk.boneInverses[bi]);
            V.copy(B).applyMatrix4(M);
            x += V.x * w; y += V.y * w; z += V.z * w;
          }
          fn(x, y, z);
        } else {
          B.applyMatrix4(o.matrixWorld);
          fn(B.x, B.y, B.z);
        }
      }
    });
  }

  /* 這隻怪物的頭像是用什麼拍的：取景設定 + 模型（GLB 的路徑與大小，或雕塑的指紋）。烘焙工具存的就是這個字串 */
  P.sig = function (key) {
    var list = (window.SG_PRELOAD && SG_PRELOAD.list) || [], C = SG.CREATURES[key] || {};
    var glb = list.filter(function (m) { return m.key === key; })[0];
    return JSON.stringify([P.size, VIEW[key] || 0, glb ? glb.path + ':' + glb.size : C.sculpt || '']);
  };

  P.make = async function (only, progress) {
    var types = SG.TYPES.filter(function (t) { return SG.CREATURES[t.key] && SG.CREATURES[t.key].ready && (!only || t.key === only); });
    var pack = SG.qs.get('portraits') !== 'live' && window.ASSETS && window.ASSETS.portraits;
    if (pack) {
      types = types.filter(function (t) {
        var b = pack[t.key];
        if (!b || b.sig !== P.sig(t.key)) return true;
        P.url[t.key] = b.url;
        return false;
      });
      if (types.length) console.warn('[portraits] ' + types.map(function (t) { return t.name; }).join('、') + ' 的頭像已經過期，改用現場拍（載入會變慢）。請執行 node tools/bake_portraits.js');
    }
    P.live = types.map(function (t) { return t.key; });       // 這次現場拍了哪幾隻（工具檢查用）
    if (!types.length) return P.url;
    var gfx = SG.gfx, R = gfx.renderer, scene = gfx.scene, env = SG.env, G = SG.game, kit = SG.kit;
    var S = P.size, SS = 4;
    var hdr = new THREE.WebGLRenderTarget(S * SS, S * SS, { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    var ldr = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false });
    var qMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: hdr.texture }, uTexel: { value: new THREE.Vector2(1 / (S * SS), 1 / (S * SS)) }, uExposure: { value: 1.3 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG, depthTest: false, depthWrite: false
    });
    var qScene = new THREE.Scene(), qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), qMat);
    quad.frustumCulled = false; qScene.add(quad);
    var pcam = new THREE.PerspectiveCamera(22, 1, 0.1, 400);
    pcam.layers.set(1);
    var cv = document.createElement('canvas'); cv.width = cv.height = S;
    var g2 = cv.getContext('2d'), img = g2.createImageData(S, S), buf = new Uint8Array(S * S * 4);

    // ---- 暫時改動的場景狀態（全部記下來，拍完還原）----
    var O = new THREE.Vector3(0, 400, 0);                      // 攝影位置：遠離城堡的高空（火盆的點光源照不到、也不在陰影範圍裡）
    var lights = [];
    scene.traverse(function (o) { if (o.isLight) { lights.push(o); o.layers.enable(1); } });
    var moon = env.moon, hemi = env.hemi, fill = env.fill;
    var keep = {
      moonC: moon.color.clone(), moonI: moon.intensity, moonP: moon.position.clone(), moonT: moon.target.position.clone(),
      fillC: fill.color.clone(), fillI: fill.intensity, fillP: fill.position.clone(), fillT: fill.target.position.clone(),
      hemiC: hemi.color.clone(), hemiG: hemi.groundColor.clone(), hemiI: hemi.intensity,
      fog: scene.fog ? scene.fog.density : 0, bg: scene.background,
      smAuto: R.shadowMap.autoUpdate, smNeed: R.shadowMap.needsUpdate,
      clear: R.getClearColor(new THREE.Color()), clearA: R.getClearAlpha(), rt: R.getRenderTarget(), autoClear: R.autoClear
    };
    if (scene.fog) scene.fog.density = 0;
    scene.background = null;
    R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false;
    R.autoClear = true;
    R.setClearColor(0x000000, 0);
    SG.cmat.light();                                         // 角色光用預設值：頭像不跟著目前的場景變
    hemi.color.setRGB(0.62, 0.70, 0.95); hemi.groundColor.setRGB(0.34, 0.24, 0.16); hemi.intensity = 1.25;

    for (var n = 0; n < types.length; n++) {
      if (n) { if (progress) progress(n / types.length); await new Promise(function (r) { setTimeout(r, 0); }); }
      shoot(types[n]);
    }
    function shoot(def) {
      // 烘焙工具用：每隻都從同一個亂數種子開始，姿勢才不會跟著別的程式變。先生一隻放回池子再重設：three.js 建新物件也會用掉亂數，不能留到重設之後
      if (window.SG_RESEED) { var spare = G.spawn(def, { u: 0.5, size: 1 }); if (spare) G.release(spare); window.SG_RESEED(def.key); }
      var v = VIEW[def.key] || {}, C = SG.CREATURES[def.key];
      var m = G.spawn(def, { u: 0.5, size: 1 });
      if (!m) return;
      m.size = 1; m.x = O.x; m.y = O.y; m.z = O.z; m.yaw = 0; m.vx = 0; m.vz = 1; m.portrait = v;      // 平常不看鏡頭的（樹精）靠 portrait 知道這時要看過來
      m.ph = v.ph !== undefined ? v.ph : 0.7; m.t = v.t !== undefined ? v.t : 0.5;
      m.moveK = 1; m.hitT = 0; m.kick = 0;
      if (v.act !== undefined) { m.act = 1; m.actT = v.act; }
      if (v.die !== undefined) m.dieK = v.die;                 // 開發用：檢查死亡動作
      if (v.stone) kit.stone(m.inst, v.stone);                 // 開發用：檢查石化的樣子
      var grp = m.inst.group;
      grp.position.copy(O); grp.rotation.set(0, 0, 0); grp.scale.setScalar(1);
      for (var i = 0; i < 24; i++) { C.animate(m.inst, m, 1 / 60); grp.updateMatrixWorld(true); }   // 多跑幾次：有些動作是平滑趨近的
      m.inst.skeleton.update();
      kit.uniforms(m.inst, 0, 0, m.t, 1);
      kit.tint(m.inst, 1, 1, 1, 0);

      // 相機方向（從怪物看向相機）與畫面的右、上
      var yaw = v.yaw !== undefined ? v.yaw : 0.45, pit = v.pitch !== undefined ? v.pitch : 0.1;
      var dx = Math.sin(yaw) * Math.cos(pit), dy = Math.sin(pit), dz = Math.cos(yaw) * Math.cos(pit);
      var rx = Math.cos(yaw), rz = -Math.sin(yaw);                                   // 右 = (rx, 0, rz)
      var ux = dy * rz, uy = dz * rx - dx * rz, uz = -dy * rx;                       // 上 = 方向 × 右
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, d0 = 1e9, d1 = -1e9;
      eachPoint(grp, function (x, y, z) {
        var px = x * rx + z * rz, py = x * ux + y * uy + z * uz, pd = x * dx + y * dy + z * dz;
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (py < y0) y0 = py; if (py > y1) y1 = py;
        if (pd < d0) d0 = pd; if (pd > d1) d1 = pd;
      });
      var half = Math.max(x1 - x0, y1 - y0) * 0.5 * 1.08 / (v.zoom || 1);
      var cx = (x0 + x1) * 0.5 + (v.ox || 0) * half * 2, cy = (y0 + y1) * 0.5 + (v.oy || 0) * half * 2, cd = (d0 + d1) * 0.5;
      var dist = half / Math.tan(pcam.fov * Math.PI / 360) + (d1 - d0) * 0.5;
      var tx = rx * cx + ux * cy + dx * cd, ty = uy * cy + dy * cd, tz = rz * cx + uz * cy + dz * cd;
      pcam.position.set(tx + dx * dist, ty + dy * dist, tz + dz * dist);
      pcam.near = Math.max(0.05, dist - (d1 - d0) - 2); pcam.far = dist + (d1 - d0) + 4;
      pcam.up.set(0, 1, 0); pcam.lookAt(tx, ty, tz);
      pcam.updateProjectionMatrix(); pcam.updateMatrixWorld(true);

      // 打光：主光從相機左上方（暖白），輪廓光從右後方（冷色）
      var kx = dx * 0.75 - rx * 0.62 + ux * 0.55, ky = dy * 0.75 + uy * 0.55 + 0.25, kz = dz * 0.75 - rz * 0.62 + uz * 0.55;
      moon.color.setRGB(1.0, 0.93, 0.82); moon.intensity = 3.6;
      moon.target.position.set(tx, ty, tz); moon.position.set(tx + kx * 30, ty + ky * 30, tz + kz * 30);
      var bx = -dx * 0.8 + rx * 0.75, by = 0.45, bz = -dz * 0.8 + rz * 0.75;
      fill.color.setRGB(0.55, 0.70, 1.0); fill.intensity = 3.0;
      fill.target.position.set(tx, ty, tz); fill.position.set(tx + bx * 30, ty + by * 30, tz + bz * 30);

      var spots = (m.inst.halos || []).map(function (h) { if (h.view) h.view(pcam); var s = new THREE.Sprite(h.material); if (h === m.inst.halo && v.hideHalo) s.visible = false; h.add(s); return s; });   // 光暈平常跟粒子一起畫（kit.halo），頭像的小場景裡沒有粒子
      // 去背頭像只拍燈芯和被照亮的手，避免加色光暈在圖示邊緣形成色塊。
      grp.traverse(function (o) { if (!v.hideHalo || o !== m.inst.halo) o.layers.enable(1); });
      qMat.uniforms.uExposure.value = v.exp || 1.3;
      if (SG.mcap && SG.mcap.on) SG.mcap.shoot(env, scene.environment, pcam);      // 角色的光影查光球圖：照頭像的打光拍一張
      R.setRenderTarget(hdr); R.clear(); R.render(scene, pcam);
      R.setRenderTarget(ldr); R.clear(); R.render(qScene, qCam);
      R.readRenderTargetPixels(ldr, 0, 0, S, S, buf);
      for (var y = 0; y < S; y++) img.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);   // 上下顛倒回來
      g2.putImageData(img, 0, 0);
      P.url[def.key] = cv.toDataURL('image/png');
      grp.traverse(function (o) { o.layers.disable(1); });
      spots.forEach(function (s) { s.removeFromParent(); });
      if (m.act) { m.act = 0; m.actT = 0; }
      kit.stone(m.inst, 0);
      m.portrait = null; G.release(m);
    }

    // ---- 還原 ----
    lights.forEach(function (o) { o.layers.disable(1); });
    moon.color.copy(keep.moonC); moon.intensity = keep.moonI; moon.position.copy(keep.moonP); moon.target.position.copy(keep.moonT);
    fill.color.copy(keep.fillC); fill.intensity = keep.fillI; fill.position.copy(keep.fillP); fill.target.position.copy(keep.fillT);
    hemi.color.copy(keep.hemiC); hemi.groundColor.copy(keep.hemiG); hemi.intensity = keep.hemiI;
    if (scene.fog) scene.fog.density = keep.fog;
    scene.background = keep.bg;
    R.shadowMap.autoUpdate = keep.smAuto; R.shadowMap.needsUpdate = keep.smNeed;
    R.setClearColor(keep.clear, keep.clearA); R.autoClear = keep.autoClear;
    R.setRenderTarget(keep.rt);
    scene.updateMatrixWorld(true);
    SG.worlds.refresh();
    hdr.dispose(); ldr.dispose(); qMat.dispose(); quad.geometry.dispose();
    return P.url;
  };
})();
