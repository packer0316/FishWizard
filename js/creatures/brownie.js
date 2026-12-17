/* 布朗尼家精（蘇格蘭民間傳說裡替人打理家務的小精靈，原創造型）：身高約 0.95 公尺，駝背、瘦小、渾身毛茸茸。
 * 一頭糾結、夾著灰白的棕色亂髮，稀疏雜亂的鬍子、濃密的眉毛；皮膚黝黑多皺，鼻子又長又歪，眼睛小而黑亮，
 * 尖耳朵大半藏在頭髮裡；手指細長多節，光著一雙大腳。穿一件打了補丁、下擺磨破的麻布連帽罩衫，腰繫麻繩，
 * 右手提著一盞小鐵提燈。走路是急促的小碎步，提燈像單擺一樣晃，頭不時左右張望。
 *
 * 網格分兩層：身體（衣服、四肢、腳）用一般解析度雕；頭、手、提燈這些需要細節又不會彎曲的部位，
 * 用更細的格點另外雕，再合併成一張「細節網格」綁在同一副骨架上（每個頂點只跟一根骨頭），共用同一個材質。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3;

  /* ---------- 小工具 ---------- */
  var LAMP = [0.152, 0.32, 0.085];                  // 提燈提環的握點（模型座標）
  // 骨架：身體與細節模型用同一份（骨頭順序一致，蒙皮索引才對得上）
  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('pelvis', 'root', [0, 0.40, -0.03])
      .bone('spine', 'pelvis', [0, 0.50, -0.045])
      .bone('chest', 'spine', [0, 0.61, -0.04])
      .bone('neck', 'chest', [0, 0.69, 0.02])
      .bone('head', 'neck', [0, 0.74, 0.075]);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.bone('sh' + k, 'chest', [s * 0.112, 0.655, -0.02])
        .bone('el' + k, 'sh' + k, [s * 0.148, 0.515, 0.02])
        .bone('ha' + k, 'el' + k, [s * 0.158, 0.39, 0.07])
        .bone('hip' + k, 'pelvis', [s * 0.066, 0.385, -0.025])
        .bone('kn' + k, 'hip' + k, [s * 0.078, 0.215, 0.03])
        .bone('ft' + k, 'kn' + k, [s * 0.086, 0.06, -0.012]);
    });
    M.bone('lamp', 'haR', LAMP);                    // 提燈繞握點擺動
    return M;
  }
  // 部件選項：o(基本, 額外) → 合併後的新物件
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }

  // 把幾個雕好的模型合併成一個幾何（屬性格式相同）
  function merge(list) {
    var nv = 0, ni = 0;
    list.forEach(function (M) { nv += M.geometry.attributes.position.count; ni += M.geometry.index.count; });
    var names = ['position', 'normal', 'color', 'aM', 'aD', 'skinIndex', 'skinWeight'], out = {};
    names.forEach(function (n) { var a = list[0].geometry.attributes[n]; out[n] = new a.array.constructor(nv * a.itemSize); });
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), vo = 0, io = 0;
    list.forEach(function (M) {
      var g = M.geometry, src = g.index.array;
      names.forEach(function (n) { out[n].set(g.attributes[n].array, vo * g.attributes[n].itemSize); });
      for (var i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
      vo += g.attributes.position.count; io += src.length;
    });
    var geo = new THREE.BufferGeometry();
    names.forEach(function (n) { geo.setAttribute(n, new THREE.BufferAttribute(out[n], list[0].geometry.attributes[n].itemSize)); });
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  /* 讓 cmat 材質的自發光可以逐隻調整（提燈火光閃爍、死亡時熄滅）：在原本的著色器修改之後，再乘上 uGlowK */
  function glowable(mat) {
    var u = mat.userData.u, prev = mat.onBeforeCompile, key0 = mat.customProgramCacheKey();
    u.uGlowK = { value: 1 };
    mat.onBeforeCompile = function (sh) {
      prev(sh);
      sh.uniforms.uGlowK = u.uGlowK;
      sh.fragmentShader = 'uniform float uGlowK;\n' + sh.fragmentShader.replace('totalEmissiveRadiance += vColor.rgb * vM.z;', 'totalEmissiveRadiance += vColor.rgb * vM.z * uGlowK;');
    };
    mat.customProgramCacheKey = function () { return key0 + '|glowK'; };
    return u.uGlowK;
  }

  // 光暈貼圖（徑向漸層，所有實例共用）
  var haloTex = null;
  function getHalo() {
    if (haloTex) return haloTex;
    var S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.5)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    haloTex = new THREE.CanvasTexture(c);
    return haloTex;
  }

  var Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3();

  var def = kit.define('brownie', {
    height: 0.97,
    hit: [['chest', 0.2, [0, -0.04, 0.03]], ['head', 0.13, [0, 0.06, 0.045]], ['pelvis', 0.17, [0, -0.08, 0.02]]],
    stride: 0.58,                                 // 腿短、步子碎
    mass: 0.85,
    margin: 1.4,
    dieDur: 1.6,
    actEvery: [7, 14], actDur: 2.2,               // 偶爾停下來，把提燈舉高四處張望
    anchors: { lamp: ['lamp', [0, -0.115, 0]], head: ['head', [0, 0.06, 0.06]] },

    build: function () {
      var T0 = performance.now(), tm = {};
      // ---- 材質（身體與細節網格共用同一組材質編號）----
      var C = {
        skin: SG.lin(0x9c7a5c), skinD: SG.lin(0x604634), skinR: SG.lin(0xb0624c),
        hair: SG.lin(0x4a2c18), hairL: SG.lin(0x9a6a3e), hairG: SG.lin(0x8e887c),
        cloth: SG.lin(0x8c7652), clothD: SG.lin(0x5a4a33)
      };
      function mats(M) {
        M.mat('skin', { color: C.skin, rough: 0.6, det: 1, amt: 1.0, sheen: 0.1 })
          .mat('lip', { color: SG.lin(0x6a3a30), rough: 0.4, det: 1, amt: 0.4 })
          .mat('hair', { color: C.hair, rough: 0.8, det: 2, amt: 0.9, sheen: 0.15 })
          .mat('cloth', { color: C.cloth, rough: 0.95, det: 2, amt: 1.0, sheen: 0.3 })
          .mat('patch', { color: SG.lin(0x5e5c45), rough: 0.95, det: 2, amt: 1.0, sheen: 0.3 })
          .mat('patch2', { color: SG.lin(0x6a4632), rough: 0.95, det: 2, amt: 1.0, sheen: 0.3 })
          .mat('rope', { color: SG.lin(0xa08a60), rough: 0.9, det: 2, amt: 0.8 })
          .mat('leather', { color: SG.lin(0x4a2e1e), rough: 0.55, det: 1, amt: 0.6 })
          .mat('eye', { color: SG.lin(0x1c1008), rough: 0.03 })
          .mat('glint', { color: SG.lin(0xfff0d8), rough: 0.03, emis: 1.0 })
          .mat('nail', { color: SG.lin(0x9a8466), rough: 0.4, det: 1, amt: 0.3 })
          .mat('iron', { color: SG.lin(0x34302a), rough: 0.5, metal: 0.8, det: 1, amt: 0.8 })
          .mat('glass', { color: SG.lin(0xffa040), rough: 0.2, emis: 3.2 });
        return M;
      }
      var mott = kit.mottle(C.skin, C.skinD, 28, 2.0, 3);
      // 臉：底色斑駁 + 鼻頭與兩頰泛紅
      var faceCol = function (x, y, z, out) {
        mott(x, y, z, out);
        var dn = Math.hypot(x - 0.009, y - 0.77, z - 0.22), dc = Math.min(Math.hypot(x - 0.045, y - 0.79, z - 0.165), Math.hypot(x + 0.045, y - 0.79, z - 0.165));
        var r = Math.max(0, 1 - dn / 0.035) * 0.7 + Math.max(0, 1 - dc / 0.03) * 0.35;
        for (var i = 0; i < 3; i++) out[i] += (C.skinR[i] - out[i]) * r;
      };
      // 頭髮：一綹一綹的深淺，夾雜灰白
      var hairCol = function (x, y, z, out) {
        var a = Math.atan2(x, z - 0.06), n = Math.sin(a * 15 + N3(x * 22, y * 22, z * 22) * 2.2 + y * 30) * 0.5 + 0.5, g = N3(x * 11 + 11, y * 11, z * 11);
        var k = n * n * 0.75 + (N3(x * 40, y * 12, z * 40) * 0.5 + 0.5) * 0.25;
        for (var i = 0; i < 3; i++) out[i] = C.hair[i] + (C.hairL[i] - C.hair[i]) * k;
        if (g > 0.1) { var w = Math.min(1, (g - 0.1) * 2.2) * 0.6; for (i = 0; i < 3; i++) out[i] += (C.hairG[i] - out[i]) * w; }
      };
      // 頭髮的起伏：大團的塊面 + 從頭頂往下流的髮溝
      var hairFlow = function (x, y, z) {
        var a = Math.atan2(x, z - 0.06), n = N3(x * 16 + 3, y * 10, z * 16);
        return 0.006 * Math.sin(a * 15 + n * 4 + y * 30) + n * 0.008;
      };
      var beardFlow = function (x, y, z) { var n = N3(x * 16, y * 8, z * 16); return 0.0035 * Math.sin(x * 260 + n * 4) + n * 0.006; };
      var clothCol = kit.mottle(C.cloth, C.clothD, 9, 1.6, 7);
      var wrinkle = function (x, y, z) { return N3(x * 60, y * 60, z * 60) * 0.0012 + N3(x * 25 + 2, y * 25, z * 25) * 0.002; };

      // ================= 身體 =================
      var M = mats(rig(new SG.SDF.Model({ cell: 0.0155, soft: 0.02, matSoft: 0.008, aoScale: 0.08, dispMax: 0.02 })));
      var cloth = function (x, y, z) { return N3(x * 24, y * 16, z * 24) * 0.006; };
      // 下擺的直褶：越往下越深
      var folds = function (x, y, z) {
        var a = Math.atan2(x, z + 0.01), k = SG.smooth(0.46, 0.3, y);
        return (Math.sin(a * 8 + N3(x * 18, y * 6, z * 18) * 1.8) * 0.5 + 0.5) * 0.01 * k + cloth(x, y, z);
      };
      var cl = function (bone, extra) { return opt({ bone: bone, mat: 'cloth', color: clothCol, disp: cloth }, extra); };
      // 軀幹（罩衫就是軀幹的表面）：駝起的背、往前收的胸
      M.add(P.ellipsoid([0, 0.6, -0.035], [0.118, 0.1, 0.1]), cl('chest', {}));
      M.add(P.ellipsoid([0, 0.625, 0.01], [0.098, 0.07, 0.08]), cl('chest', { k: 0.05 }));                                  // 上胸
      M.add(P.ellipsoid([0, 0.66, -0.095], [0.102, 0.085, 0.08]), cl('chest', { k: 0.05 }));                                // 駝背
      M.add(P.ellipsoid([0, 0.49, -0.015], [0.108, 0.1, 0.1]), cl('spine', { k: 0.05 }));                                    // 肚子
      M.add(P.cone([0, 0.45, -0.02], [0, 0.27, -0.01], 0.112, 0.16), cl('pelvis', { k: 0.05, disp: folds }));                // 下擺
      [-1, 1].forEach(function (s) { M.add(P.ellipsoid([s * 0.095, 0.655, -0.03], [0.055, 0.042, 0.05]), cl('chest', { k: 0.04 })); });   // 肩
      // 磨破的下擺：用一塊上緣參差不齊的方塊把下擺切掉（只切掉在它之前加入的部件，腿不受影響）
      M.add(P.box([0, 0.12, 0], [0.32, 0.15, 0.32], 0.0), { sub: true, k: 0.004, noSkin: true,
        disp: function (x, y, z) { var n = N3(x * 38, y * 4, z * 38), m = N3(x * 12 + 5, 0, z * 12); return 0.014 + Math.max(0, n) * 0.03 + m * 0.012; } });
      // 連帽：領口堆成一圈，帽子垂在駝背上，帽尖拖成一條
      M.add(P.torus([0, 0.68, -0.01], 0.066, 0.026, [0.55, 0, 0]), cl('chest', { k: 0.025 }));
      M.add(P.ellipsoid([0, 0.655, -0.15], [0.09, 0.08, 0.035], [-0.3, 0, 0]), cl('chest', { k: 0.03 }));
      M.add(P.ellipsoid([0, 0.675, -0.18], [0.05, 0.05, 0.02], [-0.3, 0, 0]), { bone: 'chest', sub: true, k: 0.015, mat: 'cloth' });   // 帽口的凹陷
      M.add(P.chain([[0, 0.6, -0.17, 0.028], [0.01, 0.53, -0.165, 0.018], [0.018, 0.47, -0.15, 0.008]]), cl('spine', { k: 0.02 }));   // 帽尖
      // 補丁
      M.add(P.box([0.05, 0.505, 0.08], [0.034, 0.03, 0.006], 0.004, [-0.15, 0.4, 0.08]), cl('spine', { mat: 'patch', k: 0.006, color: null }));
      M.add(P.box([-0.07, 0.335, 0.115], [0.03, 0.034, 0.006], 0.004, [-0.2, -0.45, -0.1]), cl('pelvis', { mat: 'patch2', k: 0.006, color: null }));
      M.add(P.box([0.055, 0.69, -0.14], [0.034, 0.028, 0.006], 0.004, [-0.95, 0.35, 0.15]), cl('chest', { mat: 'patch', k: 0.006, color: null }));
      // 麻繩腰帶、繩結與垂下的繩頭、皮囊
      var rope = function (x, y, z) { var a = Math.atan2(x, z); return Math.sin(a * 60 + y * 300) * 0.0018 + N3(x * 80, y * 80, z * 80) * 0.001; };
      M.add(P.torus([0, 0.445, -0.016], 0.117, 0.0125, [0.1, 0, 0]), { bone: 'spine', mat: 'rope', k: 0.006, disp: rope });
      M.add(P.sphere([0.05, 0.432, 0.094], 0.017), { bone: 'spine', mat: 'rope', k: 0.006, disp: rope });
      M.add(P.chain([[0.05, 0.43, 0.1, 0.008], [0.058, 0.38, 0.122, 0.007], [0.052, 0.335, 0.126, 0.006]]), { bone: 'pelvis', mat: 'rope', k: 0.004, disp: rope });
      M.add(P.chain([[0.06, 0.428, 0.098, 0.008], [0.075, 0.39, 0.115, 0.007], [0.084, 0.355, 0.112, 0.006]]), { bone: 'pelvis', mat: 'rope', k: 0.004, disp: rope });
      M.add(P.ellipsoid([-0.113, 0.385, 0.03], [0.024, 0.036, 0.032], [0, 0, 0.12]), { bone: 'pelvis', mat: 'leather', k: 0.008, disp: wrinkle });   // 皮囊
      M.add(P.ellipsoid([-0.121, 0.41, 0.03], [0.022, 0.012, 0.031], [0, 0, 0.12]), { bone: 'pelvis', mat: 'leather', k: 0.006 });                  // 皮囊蓋
      // 脖子（藏在鬍子與領口後面）
      M.add(P.cone([0, 0.64, -0.015], [0, 0.735, 0.07], 0.05, 0.04), { bone: 'neck', mat: 'skin', k: 0.02, color: mott });
      // 手臂：袖子長到手腕，袖口磨破外翻
      var fray = function (x, y, z) { return N3(x * 90, y * 30, z * 90) * 0.0035 + cloth(x, y, z); };
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R';
        M.add(P.cone([s * 0.105, 0.655, -0.025], [s * 0.148, 0.515, 0.02], 0.04, 0.033), cl('sh' + k, { k: 0.03 }));
        M.add(P.cone([s * 0.148, 0.515, 0.02], [s * 0.155, 0.415, 0.058], 0.033, 0.029), cl('el' + k, { k: 0.015 }));
        M.add(P.cone([s * 0.155, 0.43, 0.052], [s * 0.158, 0.398, 0.066], 0.031, 0.036), cl('el' + k, { k: 0.01, disp: fray }));   // 袖口
        M.add(P.sphere([s * 0.159, 0.375, 0.074], 0.03), { bone: 'el' + k, sub: true, k: 0.008, mat: 'cloth' });                    // 袖口開口
      });
      M.add(P.box([-0.152, 0.5, 0.0], [0.024, 0.026, 0.006], 0.004, [0.1, 1.3, 0.2]), cl('elL', { mat: 'patch2', k: 0.005, color: null }));   // 手肘補丁
      // 腿：膝蓋突出、細瘦的小腿（毛茸茸、顏色較深）；光著的大腳
      var shinCol = kit.mottle(SG.lin(0x6e4c38), SG.lin(0x3c2a1e), 40, 2.2, 9);
      var shinDisp = function (x, y, z) { return N3(x * 90, y * 35, z * 90) * 0.002 + N3(x * 35, y * 35, z * 35) * 0.002; };
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R', sk = function (bone, extra) { return opt({ bone: bone, mat: 'skin', color: mott }, extra); };
        M.add(P.cone([s * 0.066, 0.39, -0.025], [s * 0.078, 0.215, 0.03], 0.044, 0.031), sk('hip' + k, { k: 0.02, soft: 0.05 }));
        M.add(P.sphere([s * 0.078, 0.212, 0.04], 0.03), sk('kn' + k, { k: 0.018 }));
        M.add(P.cone([s * 0.078, 0.215, 0.03], [s * 0.086, 0.07, -0.012], 0.027, 0.019), sk('kn' + k, { k: 0.015, color: shinCol, disp: shinDisp }));
        M.add(P.ellipsoid([s * 0.08, 0.155, 0.0], [0.024, 0.045, 0.025]), sk('kn' + k, { k: 0.02, color: shinCol, disp: shinDisp }));   // 小腿肚
        // 腳：腳背、腳跟、踝骨、五根長腳趾
        M.add(P.ellipsoid([s * 0.088, 0.03, 0.03], [0.035, 0.026, 0.066], [0.06, s * 0.08, 0]), sk('ft' + k, { k: 0.025 }));
        M.add(P.sphere([s * 0.087, 0.032, -0.02], 0.028), sk('ft' + k, { k: 0.02 }));
        M.add(P.sphere([s * 0.086 - s * 0.017, 0.062, -0.01], 0.012), sk('ft' + k, { k: 0.012 }));
        M.add(P.sphere([s * 0.086 + s * 0.017, 0.06, -0.012], 0.011), sk('ft' + k, { k: 0.012 }));
        var TX = [0.068, 0.085, 0.099, 0.111, 0.121], TZ = [0.13, 0.121, 0.113, 0.104, 0.093], TR = [0.0145, 0.0122, 0.0115, 0.0108, 0.0098];
        for (var t = 0; t < 5; t++) {
          M.add(P.chain([[s * TX[t], 0.02, TZ[t] - 0.04, TR[t]], [s * (TX[t] + 0.003), 0.014, TZ[t] - 0.006, TR[t] * 0.92]]), sk('ft' + k, { k: 0.006 }));
          M.add(P.ellipsoid([s * (TX[t] + 0.003), 0.021, TZ[t] - 0.004], [TR[t] * 0.75, TR[t] * 0.4, TR[t] * 0.7], [-0.3, 0, 0]), sk('ft' + k, { mat: 'nail', k: 0.003, color: null }));
        }
      });
      M.build();
      def.model = M;
      tm.body = performance.now() - T0;

      // ================= 細節：頭（較細的格點） =================
      var T1 = performance.now();
      var H = mats(rig(new SG.SDF.Model({ cell: 0.0097, soft: 0.004, matSoft: 0.0035, aoScale: 0.04, aoAmt: 0.7, dispMax: 0.014 })));
      var sk2 = function (extra) { return opt({ bone: 'head', mat: 'skin', color: faceCol, disp: wrinkle }, extra); };
      var hr = function (extra) { return opt({ bone: 'head', mat: 'hair', color: hairCol, disp: hairFlow }, extra); };
      // 頭顱、臉、下顎
      H.add(P.cone([0, 0.685, 0.03], [0, 0.765, 0.1], 0.042, 0.045), sk2({ color: mott, disp: null }));                  // 脖子（藏進領口）
      H.add(P.ellipsoid([0, 0.815, 0.1], [0.07, 0.075, 0.078]), sk2({ k: 0.02 }));
      H.add(P.ellipsoid([0, 0.785, 0.135], [0.058, 0.055, 0.058]), sk2({ k: 0.022 }));
      H.add(P.ellipsoid([0, 0.752, 0.14], [0.045, 0.032, 0.045]), sk2({ k: 0.022 }));
      H.add(P.ellipsoid([0, 0.829, 0.168], [0.058, 0.015, 0.021], [0.25, 0, 0]), sk2({ k: 0.015 }));                      // 眉骨
      [-1, 1].forEach(function (s) {
        H.add(P.ellipsoid([s * 0.042, 0.792, 0.16], [0.02, 0.014, 0.017]), sk2({ k: 0.012 }));                           // 顴骨
        H.add(P.ellipsoid([s * 0.046, 0.77, 0.172], [0.012, 0.016, 0.01]), { bone: 'head', sub: true, k: 0.012, mat: 'skin' });   // 凹陷的臉頰
        H.add(P.sphere([s * 0.027, 0.808, 0.182], 0.0155), { bone: 'head', sub: true, k: 0.006, mat: 'skin' });            // 眼窩
        H.add(P.sphere([s * 0.027, 0.807, 0.177], 0.0132), { bone: 'head', mat: 'eye' });                                // 眼珠（小而黑亮）
        H.add(P.sphere([s * 0.0245, 0.8105, 0.19], 0.0026), { bone: 'head', mat: 'glint' });                              // 濕亮的反光點
        H.add(P.ellipsoid([s * 0.028, 0.7945, 0.183], [0.015, 0.0055, 0.0075]), sk2({ k: 0.005 }));                      // 下眼袋
        H.add(P.ellipsoid([s * 0.027, 0.8205, 0.18], [0.0158, 0.0048, 0.0095], [0.5, 0, 0]), sk2({ k: 0.004, disp: null })); // 下垂的上眼皮
        // 尖耳朵：大半藏在頭髮裡，只露出耳尖
        H.add(P.ellipsoid([s * 0.07, 0.806, 0.095], [0.009, 0.022, 0.016], [0, s * 0.5, s * -0.3]), sk2({ k: 0.008, color: mott }));
        H.add(P.cone([s * 0.072, 0.812, 0.092], [s * 0.112, 0.845, 0.064], 0.013, 0.0025), sk2({ k: 0.008, color: mott, disp: null }));
      });
      // 長而歪的鷹勾鼻
      H.add(P.chain([[0.0, 0.815, 0.183, 0.0088], [0.002, 0.798, 0.203, 0.0108], [0.006, 0.779, 0.219, 0.0118], [0.009, 0.765, 0.222, 0.0108]]), sk2({ k: 0.008, disp: null }));
      H.add(P.sphere([0.009, 0.767, 0.222], 0.0138), sk2({ k: 0.006, disp: null }));
      [-1, 1].forEach(function (s) {
        H.add(P.ellipsoid([0.009 + s * 0.012, 0.768, 0.209], [0.0088, 0.0078, 0.009]), sk2({ k: 0.005, disp: null }));   // 鼻翼
        H.add(P.sphere([0.009 + s * 0.0062, 0.757, 0.214], 0.0045), { bone: 'head', sub: true, k: 0.002, mat: 'skin' });   // 鼻孔
      });
      H.add(P.ellipsoid([0, 0.748, 0.178], [0.02, 0.0035, 0.012]), { bone: 'head', sub: true, k: 0.003, mat: 'lip' });      // 嘴縫
      H.add(P.ellipsoid([0, 0.744, 0.176], [0.016, 0.0055, 0.008]), { bone: 'head', mat: 'lip', k: 0.004 });                // 下唇
      // 頭髮：一大團蓬亂的鬃毛，比頭顱寬，從頭頂蓋到肩上，兩側垂過耳朵；前額的髮際線參差
      H.add(P.ellipsoid([0, 0.858, 0.062], [0.094, 0.072, 0.09]), hr({ k: 0.012 }));
      H.add(P.ellipsoid([0, 0.775, 0.018], [0.095, 0.09, 0.064]), hr({ k: 0.022 }));                                        // 後頸的鬃毛
      [-1, 1].forEach(function (s) { H.add(P.ellipsoid([s * 0.078, 0.79, 0.048], [0.034, 0.068, 0.05]), hr({ k: 0.022 })); });   // 兩側
      var rnd = SG.rng(77), i;
      for (i = 0; i < 30; i++) {                                                                                             // 亂翹的髮尾：根部埋在髮團裡，只露出尖端
        var a = -2.95 + 5.9 * (i / 29) + (rnd() - 0.5) * 0.2;
        if (Math.abs(a) < 1.15) continue;                                                                                    // 臉的正前方不要
        var sa = Math.sin(a), ca = Math.cos(a), r0 = 0.066, y0 = 0.72 + rnd() * 0.17, len = 0.04 + rnd() * 0.04, fl = 0.03 + rnd() * 0.03;
        var x0 = sa * r0 * 1.1, z0 = 0.055 + ca * r0, up = y0 > 0.86 ? 0.25 : 1;
        H.add(P.chain([[x0, y0, z0, 0.017], [x0 + sa * fl * 0.75, y0 - len * 0.5 * up, z0 + ca * fl * 0.75, 0.01], [x0 + sa * fl * 1.25, y0 - len * up, z0 + ca * fl * 1.25 - 0.006, 0.0025]]), hr({ k: 0.016, disp: null }));
      }
      for (i = 0; i < 5; i++) {                                                                                              // 頭頂往後亂翻的幾撮（貼著頭）
        var b = -1.2 + i * 0.6 + (rnd() - 0.5) * 0.3, sb = Math.sin(b), px = sb * 0.045, pz = 0.1 - Math.abs(sb) * 0.02;
        H.add(P.chain([[px, 0.91, pz, 0.02], [px + sb * 0.035, 0.925, pz - 0.035, 0.013], [px + sb * 0.06, 0.912, pz - 0.06, 0.004]]), hr({ k: 0.014, disp: null }));
      }
      [[-0.055, 1], [0.052, -1]].forEach(function (f) {                                                                       // 垂在額角的兩綹（不遮眼睛）
        H.add(P.chain([[f[0], 0.89, 0.125, 0.014], [f[0] - f[1] * 0.004, 0.868, 0.155, 0.009], [f[0] + f[1] * 0.002, 0.85, 0.164, 0.003]]), hr({ k: 0.01, disp: null }));
      });
      // 濃眉（外端往上翹）
      [-1, 1].forEach(function (s) {
        H.add(P.ellipsoid([s * 0.03, 0.835, 0.182], [0.023, 0.0085, 0.011], [0.2, 0, s * 0.28]), hr({ k: 0.005, disp: null }));
        H.add(P.chain([[s * 0.045, 0.84, 0.178, 0.0065], [s * 0.064, 0.856, 0.168, 0.002]]), hr({ k: 0.004, disp: null }));
      });
      // 鬍子：兩腮、下巴、往下垂的幾綹鬍鬚與八字鬍
      [-1, 1].forEach(function (s) {
        H.add(P.ellipsoid([s * 0.053, 0.762, 0.128], [0.023, 0.042, 0.036]), hr({ k: 0.02, disp: beardFlow }));
        H.add(P.chain([[s * 0.004, 0.757, 0.205, 0.008], [s * 0.026, 0.751, 0.197, 0.0078], [s * 0.044, 0.726, 0.18, 0.0035]]), hr({ k: 0.006, disp: null }));   // 八字鬍
      });
      H.add(P.ellipsoid([0, 0.733, 0.152], [0.05, 0.042, 0.04]), hr({ k: 0.02, disp: beardFlow }));
      H.add(P.cone([0, 0.72, 0.156], [0.006, 0.655, 0.128], 0.038, 0.014), hr({ k: 0.02, disp: beardFlow }));
      [[-0.03, 0.06], [-0.008, 0.095], [0.016, 0.08], [0.034, 0.055]].forEach(function (q) {
        H.add(P.chain([[q[0], 0.72, 0.16, 0.012], [q[0] * 1.1, 0.72 - q[1] * 0.6, 0.15, 0.008], [q[0] * 0.8, 0.72 - q[1], 0.132, 0.003]]), hr({ k: 0.012, disp: null }));
      });
      H.build();
      tm.head = performance.now() - T1;

      // ================= 細節：雙手（更細的格點） =================
      var T2 = performance.now();
      var Hd = mats(rig(new SG.SDF.Model({ cell: 0.007, soft: 0.003, matSoft: 0.0025, aoScale: 0.03, dispMax: 0.004 })));
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R', h = function (extra) { return opt({ bone: 'ha' + k, mat: 'skin', color: mott, disp: function (x, y, z) { return N3(x * 120, y * 120, z * 120) * 0.0008; } }, extra); };
        Hd.add(P.cone([s * 0.156, 0.415, 0.064], [s * 0.162, 0.372, 0.08], 0.0155, 0.0165), h({}));                         // 手腕
        Hd.add(P.sphere([s * 0.168, 0.395, 0.062], 0.0085), h({ k: 0.008 }));                                               // 腕骨突起
        Hd.add(P.ellipsoid([s * 0.164, 0.355, 0.085], [0.012, 0.026, 0.021]), h({ k: 0.01 }));                              // 手掌
        var FZ = [0.1, 0.09, 0.08, 0.071], FL = [0.88, 1.0, 0.95, 0.78];                                                      // 食指 → 小指
        for (var f = 0; f < 4; f++) {
          var z = FZ[f], L = FL[f], r = 0.0064 - f * 0.0004, pts;
          if (s < 0) pts = [[s * 0.165, 0.334, z], [s * 0.166, 0.334 - 0.026 * L, z + 0.003], [s * 0.162, 0.334 - 0.048 * L, z + 0.006], [s * 0.156, 0.334 - 0.064 * L, z + 0.007]];   // 左手：自然下垂，指尖微彎
          else pts = [[0.165, 0.334, z], [0.164, 0.318, z], [0.152, 0.307, z], [0.141, 0.316, z]];                           // 右手：握住提燈的提環
          var rr = [r * 1.05, r, r * 0.92, r * 0.74];
          Hd.add(P.chain(pts.map(function (p, j) { return [p[0], p[1], p[2], rr[j]]; })), h({ k: 0.004 }));
          for (var j = 0; j < 3; j++) Hd.add(P.sphere(pts[j], rr[j] * 1.15), h({ k: 0.003 }));                               // 指節
          // 指甲：長在指尖的手背那一側（左手朝外；右手是握拳的外側）
          var tp = pts[3], nx = s < 0 ? -1 : tp[0] - 0.152, ny = s < 0 ? 0 : tp[1] - 0.32, nl = Math.hypot(nx, ny), off = rr[3] * 0.55;
          Hd.add(P.ellipsoid([tp[0] + nx / nl * off, tp[1] + ny / nl * off, tp[2]], [rr[3] * 0.45, rr[3] * 0.9, rr[3] * 0.85]), h({ mat: 'nail', k: 0.0015, color: null, disp: null }));
        }
        if (s < 0) Hd.add(P.chain([[-0.156, 0.37, 0.102, 0.0074], [-0.15, 0.345, 0.114, 0.0064], [-0.146, 0.326, 0.117, 0.005]]), h({ k: 0.004 }));   // 拇指
        else Hd.add(P.chain([[0.156, 0.37, 0.102, 0.0074], [0.146, 0.345, 0.108, 0.0064], [0.142, 0.33, 0.1, 0.005]]), h({ k: 0.004 }));
      });
      Hd.build();
      tm.hands = performance.now() - T2;

      // ================= 細節：小鐵提燈 =================
      var T3 = performance.now();
      var Lp = mats(rig(new SG.SDF.Model({ cell: 0.0078, soft: 0.003, matSoft: 0.002, aoScale: 0.03, dispMax: 0.003 })));
      var LX = LAMP[0], LZ = LAMP[2], lb = function (mat, extra) { return opt({ bone: 'lamp', mat: mat }, extra); };
      var pit = function (x, y, z) { return N3(x * 160, y * 160, z * 160) * 0.0006; };
      var rustCol = kit.mottle(SG.lin(0x34302a), SG.lin(0x6a3a22), 60, 2.5, 5);
      Lp.add(P.torus([LX, 0.30, LZ], 0.02, 0.0045, [0, 0, Math.PI / 2]), lb('iron', { color: rustCol }));                   // 提環
      Lp.add(P.cone([LX, 0.268, LZ], [LX, 0.286, LZ], 0.0088, 0.0065), lb('iron', { k: 0.003, color: rustCol }));           // 煙囪
      Lp.add(P.cone([LX, 0.272, LZ], [LX, 0.248, LZ], 0.009, 0.036), lb('iron', { k: 0.004, color: rustCol, disp: pit }));  // 錐形頂蓋
      Lp.add(P.torus([LX, 0.245, LZ], 0.033, 0.0045), lb('iron', { k: 0.002, color: rustCol }));
      Lp.add(P.cone([LX, 0.242, LZ], [LX, 0.166, LZ], 0.026, 0.026), lb('glass', { k: 0.002 }));                            // 發光的燈罩
      Lp.add(P.torus([LX, 0.205, LZ], 0.0275, 0.003), lb('iron', { k: 0.002, color: rustCol }));
      for (i = 0; i < 4; i++) {
        var ang = Math.PI / 4 + i * Math.PI / 2, bx = LX + Math.cos(ang) * 0.029, bz = LZ + Math.sin(ang) * 0.029;
        Lp.add(P.cone([bx, 0.245, bz], [bx, 0.164, bz], 0.0045, 0.0045), lb('iron', { k: 0.002, color: rustCol }));
      }
      Lp.add(P.cone([LX, 0.166, LZ], [LX, 0.152, LZ], 0.034, 0.03), lb('iron', { k: 0.003, color: rustCol, disp: pit }));  // 底座
      Lp.add(P.sphere([LX, 0.146, LZ], 0.01), lb('iron', { k: 0.005, color: rustCol }));
      Lp.build();
      tm.lamp = performance.now() - T3;

      var geo = merge([H, Hd, Lp]);
      M.sheets = M.sheets || [];
      M.sheets.push({ geometry: geo, material: null });
      def.stats = { body: M.stats.tris, head: H.stats.tris, hands: Hd.stats.tris, lamp: Lp.stats.tris, tris: M.stats.tris + H.stats.tris + Hd.stats.tris + Lp.stats.tris,
        ms: Object.keys(tm).map(function (k) { return k + ':' + Math.round(tm[k]); }).join(' ') };
    },

    spawn: function () {
      // 身體：皮膚 + 麻布；細節網格：皮膚 + 樹皮紋（在頭髮上看起來像一縷縷的髮絲）
      var rim = [0.07, 0.085, 0.14, 3.5];
      var detail = SG.cmat.make({ detA: 'skin', detB: 'bark', scaleA: 13, scaleB: 22, bumpA: 0.001, bumpB: 0.0025, rim: rim });
      var inst = kit.instance(def.model, { detA: 'skin', detB: 'burlap', scaleA: 11, scaleB: 6, bumpA: 0.0012, bumpB: 0.0022, rim: rim }, [detail]);
      inst.glow = glowable(detail);
      // 提燈的光暈（加色的貼圖，自己閃爍）
      var halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHalo(), color: new THREE.Color(2.6, 1.2, 0.36), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      halo.position.set(0, 0.205 - LAMP[1], 0);
      inst.bones.lamp.add(halo);
      inst.halo = halo;
      return inst;
    },

    /* m.ph：步態相位、m.t：時間、m.kick：受擊後仰、m.act/m.actT：舉燈張望、m.dieK：死亡進度 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, ph = m.ph, s = Math.sin(ph), c = Math.cos(ph), t = m.t, D = m.data;
      var go = m.moveK === undefined ? 1 : m.moveK;
      dt = Math.min(dt || 0.016, 0.05);
      // ---- 小碎步：膝蓋一直微彎、腳抬得低 ----
      var lift = function (p) { return Math.max(0, Math.sin(p + 1.1)); };
      B.hipL.rotation.x = -0.4 * s * go - 0.12; B.hipR.rotation.x = 0.4 * s * go - 0.12;
      B.knL.rotation.x = lift(ph) * 0.8 * go + 0.22; B.knR.rotation.x = lift(ph + Math.PI) * 0.8 * go + 0.22;
      B.ftL.rotation.x = -B.knL.rotation.x * 0.5 + 0.12 + 0.2 * s * go;
      B.ftR.rotation.x = -B.knR.rotation.x * 0.5 + 0.12 - 0.2 * s * go;
      B.root.position.y = -0.012 - 0.014 * Math.abs(c) * go;
      B.pelvis.rotation.z = 0.06 * s * go; B.pelvis.rotation.y = 0.14 * s * go;
      B.spine.rotation.y = -0.1 * s * go; B.spine.rotation.x = 0.05 + 0.08 * go + 0.015 * Math.sin(t * 2.1);     // 走快時更往前傾；呼吸
      B.chest.rotation.z = -0.04 * s * go; B.chest.rotation.x = 0.02 * Math.sin(t * 2.1 + 0.6);
      B.neck.rotation.x = -0.12 * go - 0.02;                                                                        // 前傾時把頭抬起來看路
      // ---- 頭：不時快速地左右張望 ----
      if (D.hyT === undefined) { D.hyT = 0; D.hy = 0; D.hp = 0; D.hyW = 0; D.hpW = 0; }
      if ((D.hyT -= dt) <= 0) { D.hyT = 0.35 + Math.random() * 1.3; D.hyW = (Math.random() - 0.5) * (m.act ? 1.5 : 0.8); D.hpW = (Math.random() - 0.5) * 0.25; }
      if (m.showcase && SG.qs.get('still')) D.hyW = D.hpW = 0;                      // 展示定格時不張望（方便檢查）
      D.hy = kit.damp(D.hy, D.hyW, 13, dt); D.hp = kit.damp(D.hp, D.hpW, 10, dt);
      B.neck.rotation.y = D.hy * 0.45; B.head.rotation.y = D.hy * 0.55; B.head.rotation.x = D.hp; B.head.rotation.z = -D.hy * 0.12;
      // ---- 手臂：左手前後甩；右手提燈稍微往前伸 ----
      B.shL.rotation.x = 0.42 * s * go + 0.05; B.shL.rotation.z = -0.08;
      B.elL.rotation.x = -0.35 - 0.3 * Math.max(0, -s) * go;
      B.shR.rotation.x = -0.18 * s * go - 0.18; B.shR.rotation.z = 0.12;
      B.elR.rotation.x = -0.5;
      // 特殊動作：把提燈舉高、左右張望
      if (m.act === 1) {
        var k = m.actT, up = SG.smooth(0, 0.2, k) * (1 - SG.smooth(0.82, 1, k));
        B.shR.rotation.x = SG.lerp(B.shR.rotation.x, -1.75, up); B.shR.rotation.z = SG.lerp(B.shR.rotation.z, 0.25, up);
        B.elR.rotation.x = SG.lerp(B.elR.rotation.x, -0.55, up);
        B.spine.rotation.x -= 0.1 * up; B.neck.rotation.x -= 0.18 * up;
        B.shL.rotation.x = SG.lerp(B.shL.rotation.x, -0.35, up); B.elL.rotation.x = SG.lerp(B.elL.rotation.x, -1.1, up);
      }
      // 受擊：整個人往後一縮、頭往後甩
      if (m.kick > 0) { B.spine.rotation.x -= 0.22 * m.kick; B.neck.rotation.x -= 0.25 * m.kick; B.shL.rotation.z -= 0.3 * m.kick; B.shR.rotation.z += 0.3 * m.kick; }
      // ---- 死亡：先跪倒，再往前撲倒（以膝蓋為支點） ----
      var glow = 1;
      if (m.dieK > 0) {
        var k1 = SG.smooth(0, 0.28, m.dieK), k2 = SG.smooth(0.3, 0.85, m.dieK), th = 1.25 * k2 * k2;
        ['L', 'R'].forEach(function (q) {
          B['hip' + q].rotation.x = SG.lerp(B['hip' + q].rotation.x, -0.08, k1);
          B['kn' + q].rotation.x = SG.lerp(B['kn' + q].rotation.x, 1.62, k1);
          B['ft' + q].rotation.x = SG.lerp(B['ft' + q].rotation.x, 0.55, k1);
        });
        var Ky = 0.215, Kz = 0.03, ky = SG.lerp(Ky, 0.032, k1);                      // 膝蓋落地
        B.root.rotation.x = th;
        B.root.position.y = SG.lerp(B.root.position.y, 0, k1) + ky - (Ky * Math.cos(th) - Kz * Math.sin(th));
        B.root.position.z = Kz - (Ky * Math.sin(th) + Kz * Math.cos(th));
        B.spine.rotation.x += 0.15 * k1 - 0.1 * k2; B.neck.rotation.x += 0.35 * k1 - 0.2 * k2;
        B.shL.rotation.x = SG.lerp(B.shL.rotation.x, -1.3, k2); B.shR.rotation.x = SG.lerp(B.shR.rotation.x, -1.1, k2);   // 伸手撐地
        B.elL.rotation.x *= 1 - k2 * 0.7; B.elR.rotation.x *= 1 - k2 * 0.7;
        glow = 1 - SG.smooth(0.15, 0.6, m.dieK) * (0.75 + 0.25 * Math.sin(m.dieK * 90));
      }
      // ---- 提燈：單擺（被手的加速度帶動），永遠往下垂 ----
      inst.group.updateMatrixWorld(true);
      V.setFromMatrixPosition(B.haR.matrixWorld);
      var g = inst.group, yaw = g.rotation.y, sc = g.scale.x || 1;
      if (D.lpx === undefined) { D.lpx = V.x; D.lpz = V.z; D.lvx = D.lvz = 0; D.ax = D.az = 0; D.th = D.ph2 = D.thV = D.phV = 0; }
      var vx = (V.x - D.lpx) / dt, vz = (V.z - D.lpz) / dt;
      var ax = SG.clamp((vx - D.lvx) / dt, -40, 40), az = SG.clamp((vz - D.lvz) / dt, -40, 40);
      D.lpx = V.x; D.lpz = V.z; D.lvx = vx; D.lvz = vz;
      D.ax = kit.damp(D.ax, ax, 25, dt); D.az = kit.damp(D.az, az, 25, dt);
      var fwd = Math.sin(yaw) * D.ax + Math.cos(yaw) * D.az, side = Math.cos(yaw) * D.ax - Math.sin(yaw) * D.az;
      var Lw = 0.12 * sc, w2 = 9.8 / Lw;
      for (var it = 0; it < 2; it++) {
        var h2 = dt / 2;
        D.thV += (-w2 * Math.sin(D.th) - 3.0 * D.thV + fwd / Lw * Math.cos(D.th)) * h2; D.th += D.thV * h2;
        D.phV += (-w2 * Math.sin(D.ph2) - 3.0 * D.phV - side / Lw * Math.cos(D.ph2)) * h2; D.ph2 += D.phV * h2;
      }
      D.th = SG.clamp(D.th, -1.2, 1.2); D.ph2 = SG.clamp(D.ph2, -1.2, 1.2);
      // 提燈骨頭的旋轉 = 抵銷手相對於身體的姿態，再加上單擺角
      Q.copy(g.quaternion).invert().multiply(B.haR.getWorldQuaternion(Q2)).invert();
      E.set(D.th, 0, D.ph2);
      B.lamp.quaternion.copy(Q).multiply(Q2.setFromEuler(E));
      // ---- 提燈火光：閃爍；死亡時熄滅 ----
      var fl = 0.82 + 0.12 * N3(t * 7.0, m.seed * 50, 0) + 0.06 * Math.sin(t * 31 + m.seed * 9);
      inst.glow.value = fl * glow;
      inst.halo.material.opacity = fl * glow * (1 - (m.diss || 0));
      var hs = 0.34 + 0.04 * fl;
      inst.halo.scale.set(hs, hs, 1);
    }
  });
})();
