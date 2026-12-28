/* 林地妖精（歐洲民間傳說裡住在樹林與荒野的小精怪，原創造型）：身高約 0.4 公尺，細瘦、四肢修長，
 * 帶點說不出的詭異感而不是可愛：長而尖、往後掃的耳朵，大而深黑的杏仁眼，淡淡泛綠的蒼白皮膚，
 * 體內透出柔和的金綠色微光（胸口與雙手最亮）。身上穿著層層疊疊的葉片與樹皮條，頭髮像青苔夾著薊花的白絮。
 * 背上四片蜻蜓般的薄翅：半透明、帶虹彩，看得到深色的翅脈與翅痣；拍得極快（小幅高頻 + 緩慢的姿態變化）。
 * 飛行：懸停、急衝、停頓，身體順著衝刺方向傾斜，雙腿自然垂著。死亡：翅膀停住、光芒閃爍熄滅、螺旋墜落。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3;

  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }

  // 把幾張薄片合併成一個幾何（一次繪製呼叫畫完四片翅膀）
  function merge(list) {
    var nv = 0, ni = 0;
    list.forEach(function (g) { nv += g.attributes.position.count; ni += g.index.count; });
    var names = ['position', 'normal', 'color', 'aM', 'aD', 'skinIndex', 'skinWeight'], out = {};
    names.forEach(function (n) { var a = list[0].attributes[n]; out[n] = new a.array.constructor(nv * a.itemSize); });
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), vo = 0, io = 0;
    list.forEach(function (g) {
      var src = g.index.array;
      names.forEach(function (n) { out[n].set(g.attributes[n].array, vo * g.attributes[n].itemSize); });
      for (var i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
      vo += g.attributes.position.count; io += src.length;
    });
    var geo = new THREE.BufferGeometry();
    names.forEach(function (n) { geo.setAttribute(n, new THREE.BufferAttribute(out[n], list[0].attributes[n].itemSize)); });
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  /* 讓 cmat 材質的自發光可以逐隻調整（受擊閃爍、死亡時熄滅）：在原本的著色器修改之後，再乘上 uGlowK */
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
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.6)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    haloTex = new THREE.CanvasTexture(c);
    return haloTex;
  }

  /* ---------- 翅膀材質：半透明薄膜 + 程序化翅脈 + 薄膜虹彩 ----------
   * 頂點顏色借來傳參數：r = 沿翅展的位置 u（0 翅根 → 1 翅尖）、g = 沿翅弦的位置 v（0 前緣 → 1 後緣）、b = 0 前翅 / 1 後翅。
   * 用標準 PBR 材質打光（月光、火光、環境反射都會照到），輸出改成「預乘 alpha」：
   * 漫反射乘上不透明度，鏡面反射不乘 → 透明的薄膜一樣有亮晶晶的反光。 */
  var W_HEAD = [
    'uniform float uFade;', 'uniform float uHitW;',
    'float gVein = 0.0, gWu = 0.0, gWv = 0.0;',
    'vec2 wHash(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }',
    'float wVor(vec2 x){',
    '  vec2 n = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;',
    '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
    '    vec2 g = vec2(float(i), float(j)); vec2 r = g + wHash(n + g) * 0.7 + 0.15 - f; float d = dot(r, r);',
    '    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }',
    '  }',
    '  return sqrt(d2) - sqrt(d1);',
    '}', ''].join('\n');
  var W_COLOR = [
    '{',
    '  float wu = vColor.r, wv = vColor.g, hind = vColor.b;',
    '  gWu = wu; gWv = wv;',
    '  float aa = fwidth(wv) + 1e-4;',
    '  float costa = 1.0 - smoothstep(0.045, 0.045 + aa * 1.5, wv);',                       // 前緣的粗翅脈
    '  float edge = smoothstep(0.97 - aa * 1.5, 0.97, wv);',                                  // 後緣的細邊
    '  float L = 0.0;',
    '  for (int i = 0; i < 4; i++) {',                                                          // 縱向翅脈
    '    float fi = float(i);',
    '    float vi = 0.15 + fi * 0.18 + 0.025 * sin(wu * 6.0 + fi * 1.7) - (1.0 - wu) * 0.03 * fi;',
    '    float w = 0.011 * (1.0 - wu * 0.5);',
    '    L = max(L, 1.0 - smoothstep(w, w + aa * 1.5, abs(wv - vi)));',
    '  }',
    '  vec2 cp = vec2(wu * 34.0, wv * (7.0 + 2.0 * hind));',                                   // 橫脈圍成的小格子
    '  float ce = wVor(cp);',
    '  float cell = 1.0 - smoothstep(0.07, 0.07 + fwidth(ce) * 1.5 + 1e-4, ce);',
    '  cell = mix(cell, 0.22, smoothstep(0.2, 0.6, fwidth(cp.x)));',                            // 很遠時網紋糊成平均值，避免閃爍
    '  gVein = max(max(costa, edge * 0.8), max(L * 0.9, cell * 0.55));',
    '  float ptero = smoothstep(0.8, 0.81, wu) * (1.0 - smoothstep(0.885, 0.895, wu)) * (1.0 - smoothstep(0.13, 0.14, wv));',   // 翅痣
    '  diffuseColor.rgb = mix(vec3(0.6, 0.68, 0.6), vec3(0.09, 0.07, 0.045), gVein);',
    '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.13, 0.04), ptero);',
    '  gVein = max(gVein, ptero);',
    '  diffuseColor.a = mix(0.08, 0.88, gVein);',
    '}'].join('\n');
  var W_OUT = [
    '{',
    '  vec3 Vv = normalize(vViewPosition);',
    '  float ndv = clamp(abs(dot(normal, Vv)), 0.0, 1.0);',
    '  float fr = pow(1.0 - ndv, 3.0), mem = 1.0 - gVein;',
    '  vec3 irid = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + ndv * 1.3 + gWu * 0.9 + gWv * 0.4));',
    '  float a = clamp(diffuseColor.a + fr * 0.3 * mem, 0.0, 1.0);',
    '  vec3 col = totalDiffuse * a + totalSpecular * mix(vec3(1.0), irid * 1.8, mem * 0.8) * (1.0 + 2.5 * fr)',
    '    + irid * (0.012 + 0.07 * fr) * mem',
    '    + vec3(0.35, 0.6, 0.18) * 0.05 * (1.0 - gWu) * mem',                                     // 身體的微光透到翅根
    '    + vec3(1.0, 0.9, 0.7) * uHitW * 0.8 * a;',
    '  gl_FragColor = vec4(col * uFade, a * uFade);',
    '}'].join('\n');
  /* 翅膀併進身體後會寫深度，後面的光暈（跟粒子一起畫）就被擋掉了 → 在翅膀上把那份光補回來：沿視線找到光暈平面上的那一點，取同一張漸層。身體擋住的部分不補 */
  var W_GLOW = [
    '{',
    '  float s = uHalo.z / -vViewPosition.z;',
    '  if (s > 1.0) {',
    '    vec2 q = -vViewPosition.xy * s - uHalo.xy; float r = length(q) / uHalo.w;',
    '    float g = r < 0.12 ? mix(1.0, 0.6, r / 0.12) : r < 0.35 ? mix(0.6, 0.16, (r - 0.12) / 0.23) : 0.16 * max(1.0 - (r - 0.35) / 0.65, 0.0);',
    '    gl_FragColor.rgb += uHaloC * g * smoothstep(0.07, 0.11, length(q - uSpine * dot(q, uSpine)) / uHalo.w);',
    '  }',
    '}'].join('\n');
  var HV = new THREE.Vector3();
  function haloBehindWings(inst, u) {                                       // 每次畫之前更新光暈在鏡頭空間的位置
    inst.mesh.onBeforeRender = function (r, scene, cam) {
      var h = inst.halo, e = h.matrixWorld, k = h.visible ? h.material.opacity : 0;
      HV.setFromMatrixPosition(e).applyMatrix4(cam.matrixWorldInverse);
      u.uHalo.value.set(HV.x, HV.y, HV.z, HV.setFromMatrixColumn(e, 0).length() / 2);
      u.uHaloC.value.setRGB(h.material.color.r * k, h.material.color.g * k, h.material.color.b * k);
      HV.setFromMatrixColumn(e, 1).transformDirection(cam.matrixWorldInverse); u.uSpine.value.set(HV.x, HV.y);
    };
  }
  function wingMaterial() {
    var m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.15, metalness: 0, fog: false, envMapIntensity: 1.3 });
    m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    var u = m.userData.w = { uFade: { value: 1 }, uHitW: { value: 0 } };
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uFade = u.uFade; sh.uniforms.uHitW = u.uHitW;
      sh.fragmentShader = W_HEAD + sh.fragmentShader
        .replace('#include <color_fragment>', W_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.12, 0.55, gVein);')
        .replace('#include <output_fragment>', W_OUT);
    };
    m.customProgramCacheKey = function () { return 'fairyWing'; };
    return m;
  }

  /* 一片翅膀的外形：u 沿翅展、v 沿翅弦。回傳翅弦寬度的比例（翅根窄、翅尖圓） */
  function wingShape(u, hind) {
    var base = hind ? 0.42 : 0.26;
    var grow = base + (1 - base) * Math.sin(Math.PI / 2 * Math.min(1, u / (hind ? 0.3 : 0.38)));
    var t = Math.max(0, u - 0.55) / 0.45;
    return grow * Math.sqrt(Math.max(0, 1 - t * t));
  }

  var def = kit.define('fairy', {
    height: 0.42,
    hit: [['chest', 0.15, [0, -0.012, 0]], ['head', 0.075, [0, 0.03, 0.006]]],
    stride: 1.0,
    mass: 0.55,
    margin: 1.0,
    faceCam: 0.55,                                // 多轉向鏡頭一點，看得到臉
    dieDur: 1.5,
    anchors: { core: ['chest', [0, -0.002, 0.012]], handL: ['haL', [0, -0.014, 0.004]], handR: ['haR', [0, -0.014, 0.004]] },
    trail: { anchor: 'core', color: [0.55, 1.7, 0.75], rate: 16, size: 0.11 },   // 飛過的地方灑下一點磷光（fx.js 會讀）

    build: function () {
      var T0 = performance.now(), tm = {}, t1;
      // ---- 骨架：身體、頭、細節三個雕塑模型共用同一副（骨頭順序相同，合併後共用一套蒙皮） ----
      function rig(M) {
        M.bone('root', null, [0, 0, 0])
          .bone('pelvis', 'root', [0, 0.19, 0])
          .bone('spine', 'pelvis', [0, 0.225, -0.002])
          .bone('chest', 'spine', [0, 0.262, 0])
          .bone('neck', 'chest', [0, 0.308, 0.003])
          .bone('head', 'neck', [0, 0.326, 0.008]);
        [-1, 1].forEach(function (s) {
          var k = s < 0 ? 'L' : 'R';
          M.bone('sh' + k, 'chest', [s * 0.03, 0.296, -0.002])
            .bone('el' + k, 'sh' + k, [s * 0.048, 0.244, 0.004])
            .bone('ha' + k, 'el' + k, [s * 0.054, 0.196, 0.014])
            .bone('hip' + k, 'pelvis', [s * 0.016, 0.186, 0])
            .bone('kn' + k, 'hip' + k, [s * 0.02, 0.1, 0.01])
            .bone('ft' + k, 'kn' + k, [s * 0.022, 0.024, -0.004]);
          M.bone('wF' + k, 'chest', [s * 0.008, 0.284, -0.016])      // 前翅
            .bone('wB' + k, 'chest', [s * 0.008, 0.262, -0.017]);    // 後翅
        });
        return M;
      }
      // ---- 材質 ----
      var skin = SG.lin(0xb2c4a0), skinD = SG.lin(0x7e9476);
      function mats(M) {
        return M.mat('skin', { color: skin, rough: 0.5, det: 1, amt: 0.6, sheen: 0.25, emis: 0.16 })
          .mat('ear', { color: SG.lin(0xbccc92), rough: 0.45, det: 1, amt: 0.5, sheen: 0.3, emis: 0.4 })     // 薄薄的耳朵透出體內的光
          .mat('core', { color: SG.lin(0xd8f088), rough: 0.5, emis: 3.2 })
          .mat('glowHand', { color: SG.lin(0xd0ec90), rough: 0.5, det: 1, amt: 0.3, emis: 1.5 })
          .mat('eye', { color: SG.lin(0x040605), rough: 0.04 })
          .mat('glint', { color: SG.lin(0xe8fff0), rough: 0.04, emis: 1.4 })
          .mat('lip', { color: SG.lin(0x55604a), rough: 0.4 })
          .mat('leaf', { color: SG.lin(0x5e8a2e), rough: 0.5, det: 2, amt: 0.25, sheen: 0.3, emis: 0.05 })
          .mat('leafGlow', { color: SG.lin(0xa8d050), rough: 0.5, det: 2, amt: 0.2, sheen: 0.3, emis: 0.6 })  // 領口邊、被胸口的光透亮的葉子
          .mat('bark', { color: SG.lin(0x5a4430), rough: 0.85, det: 2, amt: 1.0 })
          .mat('moss', { color: SG.lin(0x55603a), rough: 0.9, det: 2, amt: 0.5, sheen: 0.5 })
          .mat('down', { color: SG.lin(0xe4e0cc), rough: 0.9, sheen: 0.9, emis: 0.08 })
          .mat('wing', { color: [0.5, 0.5, 0.5], rough: 0.2 });
      }
      var mott = kit.mottle(skin, skinD, 90, 1.6, 4);
      var sk = function (bone, extra) { return opt({ bone: bone, mat: 'skin', color: mott }, extra); };
      // 指定長軸 X、大致的薄軸方向 Zh → 橢球的歐拉角（R = Rz·Ry·Rx，欄向量就是局部軸）
      function orient(X, Zh) {
        var x = new THREE.Vector3().fromArray(X).normalize(), y = new THREE.Vector3().fromArray(Zh).cross(x).normalize(), z = new THREE.Vector3().crossVectors(x, y);
        return [Math.atan2(y.z, z.z), Math.asin(-x.z), Math.atan2(x.y, x.x)];
      }

      // ================= 身體：軀幹、四肢（較粗的網格；細節另外雕） =================
      t1 = performance.now();
      var M = mats(rig(new SG.SDF.Model({ cell: 0.0052, soft: 0.006, matSoft: 0.002, aoScale: 0.02, aoAmt: 0.8, dispMax: 0.001 })));
      var T = new SG.SDF.Model({});                       // 只放軀幹，用來把葉片投影到身體表面
      var UNDER = SG.lin(0x2c3c18);
      // 軀幹顏色：被葉片蓋住的地方是深綠（葉縫裡像陰影）；領口與胸前的 V 字開口露出皮膚
      var torsoCol = function (x, y, z, out) {
        mott(x, y, z, out);
        var vo = z > 0 ? SG.smooth(0.003, -0.002, Math.abs(x) - 0.006 - Math.max(0, y - 0.255) * 0.3) : 0;
        var k = (1 - SG.smooth(0.276, 0.288, y)) * (1 - vo);
        out[0] += (UNDER[0] - out[0]) * k; out[1] += (UNDER[1] - out[1]) * k; out[2] += (UNDER[2] - out[2]) * k;
      };
      [[P.ellipsoid([0, 0.27, 0.0], [0.023, 0.029, 0.016]), 'chest', 0],
       [P.ellipsoid([0, 0.235, -0.001], [0.017, 0.024, 0.013]), 'spine', 0.012],
       [P.ellipsoid([0, 0.2, 0.0], [0.02, 0.018, 0.015]), 'pelvis', 0.012],
       [P.ellipsoid([-0.024, 0.292, -0.002], [0.011, 0.008, 0.01]), 'chest', 0.008],              // 肩
       [P.ellipsoid([0.024, 0.292, -0.002], [0.011, 0.008, 0.01]), 'chest', 0.008]].forEach(function (t) {
        M.add(t[0], { bone: t[1], mat: 'skin', color: torsoCol, k: t[2] });
        T.add(t[0], { k: t[2] });
      });
      M.add(P.ellipsoid([0, 0.274, 0.012], [0.008, 0.012, 0.006]), { bone: 'chest', mat: 'core', k: 0.006 });          // 胸口的光核
      M.add(P.cone([0, 0.296, 0.0], [0, 0.33, 0.006], 0.0074, 0.006), sk('neck', { k: 0.006 }));
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R';
        // 手臂：細長（手掌在細節模型裡）
        M.add(P.cone([s * 0.028, 0.296, -0.002], [s * 0.048, 0.244, 0.004], 0.0068, 0.0054), sk('sh' + k, { k: 0.005 }));
        M.add(P.cone([s * 0.048, 0.244, 0.004], [s * 0.054, 0.198, 0.014], 0.0053, 0.0042), sk('el' + k, { k: 0.003 }));
        // 腿：修長，腳尖朝下
        M.add(P.cone([s * 0.016, 0.192, 0.0], [s * 0.02, 0.1, 0.01], 0.0098, 0.0064), sk('hip' + k, { k: 0.008 }));
        M.add(P.sphere([s * 0.02, 0.1, 0.012], 0.0062), sk('kn' + k, { k: 0.004 }));
        M.add(P.cone([s * 0.02, 0.1, 0.01], [s * 0.022, 0.026, -0.004], 0.0062, 0.0042), sk('kn' + k, { k: 0.004 }));
        M.add(P.ellipsoid([s * 0.021, 0.075, 0.004], [0.0058, 0.016, 0.0062]), sk('kn' + k, { k: 0.005 }));             // 小腿肚
        M.add(P.cone([s * 0.022, 0.026, -0.003], [s * 0.024, 0.002, 0.012], 0.0046, 0.0022), sk('ft' + k, { k: 0.003 })); // 繃直的腳背
        M.add(P.sphere([s * 0.008, 0.284, -0.015], 0.0045), sk('chest', { k: 0.004 }));                                  // 翅根的小突起
        M.add(P.sphere([s * 0.008, 0.262, -0.0155], 0.0042), sk('chest', { k: 0.004 }));
      });
      M.build();
      tm.body = performance.now() - t1;

      // ================= 頭（細網格）：尖下巴、高顴骨、大而深黑的杏仁眼、往後掃的長耳、青苔般的頭髮 =================
      t1 = performance.now();
      var H = mats(rig(new SG.SDF.Model({ cell: 0.0029, soft: 0.003, matSoft: 0.0012, aoScale: 0.012, aoAmt: 0.75, dispMax: 0.0016 })));
      var hd = function (extra) { return opt({ bone: 'head', mat: 'skin', color: mott }, extra); };
      H.add(P.cone([0, 0.31, 0.0045], [0, 0.338, 0.008], 0.0063, 0.0062), sk('neck', {}));                    // 脖子（從身體的脖子裡長出來）
      H.add(P.ellipsoid([0, 0.364, 0.004], [0.0205, 0.025, 0.0235]), hd({ k: 0.006 }));                       // 頭顱
      H.add(P.ellipsoid([0, 0.35, 0.014], [0.0175, 0.02, 0.0175]), hd({ k: 0.007 }));                         // 臉
      H.add(P.cone([0, 0.345, 0.018], [0, 0.3285, 0.0255], 0.0135, 0.0042), hd({ k: 0.007 }));                // 尖下巴
      [-1, 1].forEach(function (s) {
        var er = [0, s * 0.35, s * 0.3];
        H.add(P.ellipsoid([s * 0.0125, 0.348, 0.0235], [0.0065, 0.004, 0.0048]), hd({ k: 0.004 }));          // 高顴骨
        H.add(P.ellipsoid([s * 0.0135, 0.339, 0.021], [0.004, 0.005, 0.003]), { bone: 'head', sub: true, k: 0.003, mat: 'skin' });   // 削瘦的臉頰
        H.add(P.ellipsoid([s * 0.0105, 0.3625, 0.0265], [0.0085, 0.0026, 0.0035], [0, s * 0.3, s * 0.28]), hd({ k: 0.003 }));   // 眉骨
        H.add(P.ellipsoid([s * 0.0102, 0.3565, 0.029], [0.0082, 0.0048, 0.0045], er), { bone: 'head', sub: true, k: 0.0015, mat: 'skin' });   // 眼窩
        H.add(P.ellipsoid([s * 0.0102, 0.3565, 0.0243], [0.0076, 0.0044, 0.0042], er), { bone: 'head', mat: 'eye', k: 0.0008 });               // 杏仁眼
        H.add(P.sphere([s * 0.0091, 0.3588, 0.0281], 0.0013), { bone: 'head', mat: 'glint' });
        // 長而尖、往後上方掃的耳朵：扁平的耳片 + 細長的耳尖
        var B = [s * 0.021, 0.3585, -0.0005], Tp = [s * 0.051, 0.385, -0.0175], d = [Tp[0] - B[0], Tp[1] - B[1], Tp[2] - B[2]];
        var len = Math.hypot(d[0], d[1], d[2]), at = function (f) { return [B[0] + d[0] * f, B[1] + d[1] * f, B[2] + d[2] * f]; };
        H.add(P.ellipsoid([s * 0.0205, 0.357, 0.001], [0.003, 0.0075, 0.0055], [0.3, s * 0.4, -s * 0.5]), { bone: 'head', mat: 'ear', k: 0.003 });
        H.add(P.ellipsoid(at(0.36), [len * 0.42, 0.0062, 0.0021], orient(d, [s, -0.25, 0.35])), { bone: 'head', mat: 'ear', k: 0.003 });
        H.add(P.cone(at(0.6), Tp, 0.0024, 0.0006), { bone: 'head', mat: 'ear', k: 0.002 });
      });
      H.add(P.cone([0, 0.3575, 0.0293], [0, 0.3455, 0.032], 0.0019, 0.0024), hd({ k: 0.002 }));               // 細小的鼻子
      H.add(P.sphere([0, 0.3445, 0.0318], 0.0022), hd({ k: 0.002 }));
      H.add(P.ellipsoid([0, 0.3375, 0.0295], [0.0048, 0.0012, 0.003]), { bone: 'head', sub: true, k: 0.0008, mat: 'lip' });   // 嘴
      // 頭髮：一團青苔，被風往後梳成一綹綹；幾個末端是白色的薊花絮
      var mossDisp = function (x, y, z) { return N3(x * 260, y * 260, z * 260) * 0.0014; };
      var downDisp = function (x, y, z) { return N3(x * 380, y * 380, z * 380) * 0.0012; };
      var mossCol = kit.mottle(SG.lin(0x6e7e42), SG.lin(0x34442a), 180, 2.0, 2);
      var ms = function (extra) { return opt({ bone: 'head', mat: 'moss', color: mossCol, k: 0.004, disp: mossDisp }, extra); };
      H.add(P.ellipsoid([0, 0.373, -0.003], [0.0226, 0.0225, 0.0255]), ms({}));                                // 頭頂
      H.add(P.ellipsoid([0, 0.355, -0.014], [0.0195, 0.022, 0.0155]), ms({ k: 0.005 }));                       // 後腦
      var rnd = SG.rng(31), i;
      for (i = 0; i < 9; i++) {
        var a = -1.2 + 2.4 * i / 8 + (rnd() - 0.5) * 0.15, sa = Math.sin(a), ca = Math.cos(a), ln = 0.85 + rnd() * 0.4;
        var p0 = [sa * 0.017, 0.386 + ca * 0.004, 0.008 - Math.abs(sa) * 0.012];
        var p1 = [p0[0] + sa * 0.004, p0[1] + 0.004, p0[2] - 0.014 * ln];
        var p2 = [p1[0] + sa * 0.006, p1[1] - 0.002, p1[2] - 0.016 * ln];
        var p3 = [p2[0] + sa * 0.005, p2[1] - 0.01 * ln, p2[2] - 0.012 * ln];
        H.add(P.chain([p0.concat(0.0062), p1.concat(0.005), p2.concat(0.0034), p3.concat(0.0015)]), ms({}));
        if (i % 3 === 1) H.add(P.sphere(p3, 0.0038 + rnd() * 0.001), { bone: 'head', mat: 'down', k: 0.002, disp: downDisp });
      }
      [-1, 0, 1].forEach(function (s) {                                                                       // 垂到後頸的幾綹
        H.add(P.chain([[s * 0.011, 0.36, -0.022, 0.005], [s * 0.014, 0.34, -0.027, 0.0034], [s * 0.016 + 0.002, 0.318, -0.028, 0.0013]]), ms({}));
      });
      [-1, 1].forEach(function (s) {                                                                          // 垂在臉旁的細綹，框住臉
        H.add(P.chain([[s * 0.0185, 0.376, 0.014, 0.0026], [s * 0.021, 0.36, 0.015, 0.002], [s * 0.02, 0.343, 0.011, 0.0009]]), ms({ k: 0.003 }));
      });
      H.add(P.sphere([0.012, 0.39, 0.012], 0.0034), { bone: 'head', mat: 'down', k: 0.002, disp: downDisp });   // 卡在頭髮裡的薊花絮
      H.build();
      tm.head = performance.now() - t1;

      // ---- 把點投影到軀幹表面：從中軸沿水平方向往外找 → [x, y, z, nx, ny, nz] ----
      function surf(th, y) {
        var dx = Math.sin(th), dz = Math.cos(th), a = 0, b = 0.06;
        for (var it = 0; it < 16; it++) { var mid = (a + b) / 2; if (T.dist(dx * mid, y, dz * mid) < 0) a = mid; else b = mid; }
        var t = (a + b) / 2, px = dx * t, pz = dz * t, e = 0.0008;
        var nx = T.dist(px + e, y, pz) - T.dist(px - e, y, pz), ny = T.dist(px, y + e, pz) - T.dist(px, y - e, pz), nz = T.dist(px, y, pz + e) - T.dist(px, y, pz - e);
        var nl = Math.hypot(nx, ny, nz) || 1;
        return [px, y, pz, nx / nl, ny / nl, nz / nl];
      }

      // ================= 細節（細網格）：發光的手、樹皮腰帶、護腕、綁腿 =================
      t1 = performance.now();
      var D = mats(rig(new SG.SDF.Model({ cell: 0.0028, soft: 0.003, matSoft: 0.0012, aoScale: 0.01, aoAmt: 0.7, dispMax: 0.0008 })));
      var barkD = function (x, y, z) { return N3(x * 300, y * 300, z * 300) * 0.0007; };
      var barkCol = kit.mottle(SG.lin(0x6a5038), SG.lin(0x3a2a1c), 220, 2.2, 7);
      var bk = function (bone, extra) { return opt({ bone: bone, mat: 'bark', color: barkCol, k: 0.0015, disp: barkD }, extra); };
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R', g = function (extra) { return opt({ bone: 'ha' + k, mat: 'glowHand', k: 0.002 }, extra); };
        D.add(P.cone([s * 0.0538, 0.2, 0.0135], [s * 0.0552, 0.19, 0.0155], 0.0037, 0.0034), g({}));            // 手腕
        D.add(P.ellipsoid([s * 0.0555, 0.1865, 0.016], [0.0031, 0.0078, 0.0054]), g({}));                     // 手掌
        [-0.0032, 0, 0.0031].forEach(function (o, j) {                                                     // 細長的手指
          D.add(P.chain([[s * 0.0555, 0.181, 0.016 + o, 0.0017], [s * (0.0552 + j * 0.0004), 0.172, 0.0175 + o * 1.15, 0.0014], [s * (0.0545 + j * 0.0008), 0.1625 - j * 0.001, 0.019 + o * 1.3, 0.0009]]), g({ k: 0.0012 }));
        });
        D.add(P.chain([[s * 0.0545, 0.1905, 0.0195, 0.0017], [s * 0.0535, 0.184, 0.0225, 0.0013], [s * 0.0525, 0.1785, 0.0235, 0.0009]]), g({ k: 0.0012 }));   // 拇指
        D.add(P.torus([s * 0.0533, 0.2045, 0.0125], 0.0047, 0.0017, [0.21, 0, -s * 0.13]), bk('el' + k, {}));  // 樹皮護腕（蓋住手腕的接縫）
        D.add(P.torus([s * 0.0525, 0.2115, 0.011], 0.0049, 0.0016, [0.25, 0, -s * 0.13]), bk('el' + k, {}));
        D.add(P.torus([s * 0.021, 0.06, 0.0], 0.0053, 0.0021, [0.15, 0, 0]), bk('kn' + k, {}));               // 綁腿
        D.add(P.torus([s * 0.0215, 0.046, -0.001], 0.0049, 0.0021, [-0.1, 0, 0]), bk('kn' + k, {}));
      });
      // 樹皮腰帶：沿著腰身（葉片外面）繞一圈，前側打個結、垂下兩條
      var belt = [];
      for (i = 0; i <= 16; i++) {
        var s0 = surf(i / 16 * Math.PI * 2, 0.209);
        belt.push([s0[0] + s0[3] * 0.0034, 0.209 + (i % 2) * 0.0006, s0[2] + s0[5] * 0.0034, 0.0021]);
      }
      D.add(P.chain(belt), bk('pelvis', {}));
      var kn = surf(0.55, 0.209), kx = kn[0] + kn[3] * 0.005, kz = kn[2] + kn[5] * 0.005;
      D.add(P.sphere([kx, 0.209, kz], 0.0031), bk('pelvis', {}));
      D.add(P.chain([[kx, 0.207, kz, 0.0017], [kx + 0.001, 0.198, kz + 0.002, 0.0014], [kx + 0.0005, 0.188, kz + 0.002, 0.0009]]), bk('pelvis', {}));
      D.add(P.chain([[kx + 0.0015, 0.207, kz, 0.0016], [kx + 0.004, 0.2, kz + 0.0015, 0.0013], [kx + 0.0055, 0.192, kz + 0.001, 0.0008]]), bk('pelvis', {}));
      D.build();
      tm.detail = performance.now() - t1;

      // ================= 葉片衣服：每片葉子是一張小薄片，貼著軀幹往下垂，上一排蓋住下一排（像屋瓦） =================
      t1 = performance.now();
      var LEAF = [0x5d8a2a, 0x76992f, 0x8cab3a, 0x4d7626, 0x67902c, 0x9aa63a, 0x6f8a2a].map(SG.lin), BROWN = SG.lin(0x6a5a24), LIT = SG.lin(0xb8e060);
      var leaves = [];
      // 葉身寬度：葉柄處窄、三分之一處最寬、尖端收成尖
      var leafW = function (v, W) { return W * Math.max(0.06, Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * v)), 0.75)); };
      // 葉面顏色：中肋亮、葉緣暗、葉尖帶點枯黃
      var leafC = function (base, a, v) {
        var m = 1 - Math.abs(a), f = 0.74 + 0.4 * m;
        return [SG.lerp(base[0] * f, BROWN[0], 0.25 * v * v), SG.lerp(base[1] * f, BROWN[1], 0.25 * v * v), SG.lerp(base[2] * f, BROWN[2], 0.25 * v * v)];
      };
      var tBones = function (y) {                         // 依高度分給胸、腰、骨盆
        if (y >= 0.262) return [['chest', 1]];
        if (y >= 0.225) { var w = (y - 0.225) / 0.037; return [['chest', w], ['spine', 1 - w]]; }
        if (y >= 0.19) { w = (y - 0.19) / 0.035; return [['spine', w], ['pelvis', 1 - w]]; }
        return [['pelvis', 1]];
      };
      // 上身：五排，每排八片；最上排避開腋下與翅根，上兩排在胸前留出 V 字開口讓光核透出來
      for (var r = 0; r < 5; r++) {
        var ys = 0.294 - r * 0.016, W = r < 3 ? 0.0082 : 0.0074, Lf = 0.025, off0 = (r + 1) % 2 * Math.PI / 8;
        for (var j = 0; j < 8; j++) {
          var thc = off0 + j * Math.PI / 4 + (rnd() - 0.5) * 0.12;
          var tw = Math.atan2(Math.sin(thc), Math.cos(thc));
          if (r < 2 && Math.abs(tw) < 0.6) continue;
          if (r === 0 && (Math.abs(Math.sin(tw)) > 0.78 || Math.abs(tw) > 2.6)) continue;
          if (r === 1 && Math.abs(tw) > 2.75) continue;
          (function (thc, ys, W, Lf, base, lift) {
            var S0 = surf(thc, ys - Lf * 0.4), r0 = Math.hypot(S0[0], S0[2]);
            leaves.push(M.sheet(2, 3, function (u, v, out) {
              var a = 1 - 2 * u, y = ys - v * Lf, S = surf(thc + a * leafW(v, W) / r0, y);
              var o = 0.0012 + lift + 0.0024 * Math.pow(v, 1.5) + 0.0005 * (1 - Math.abs(a));
              out.p[0] = S[0] + S[3] * o; out.p[1] = S[1] + S[4] * o; out.p[2] = S[2] + S[5] * o;
              out.bones = tBones(y);
              var c = leafC(base, a, v), dc = Math.hypot(out.p[0], out.p[1] - 0.274, out.p[2] - 0.016);
              out.mat = dc < 0.017 ? 'leafGlow' : 'leaf';
              if (dc < 0.017) c = [SG.lerp(c[0], LIT[0], 0.5), SG.lerp(c[1], LIT[1], 0.5), SG.lerp(c[2], LIT[2], 0.5)];
              out.color = c; out.ao = 0.55 + 0.45 * v;
            }));
          })(thc, ys, W, Lf, LEAF[Math.floor(rnd() * LEAF.length)], r * 0.0002);
        }
      }
      // 裙襬：十一片較長的葉子從腰帶下垂、往外翻，前後幾片跟著大腿擺一點
      for (j = 0; j < 11; j++) {
        (function (thc, L, W, fl, base) {
          var S = surf(thc, 0.207), hl = Math.hypot(S[3], S[5]) || 1, rx = S[3] / hl, rz = S[5] / hl, tx = rz, tz = -rx;
          var leg = Math.sin(thc) < 0 ? 'hipL' : 'hipR', ws = Math.abs(Math.cos(thc)) * 0.45;
          leaves.push(M.sheet(2, 4, function (u, v, out) {
            var a = 1 - 2 * u, w = leafW(v, W) * a, d = v * L;
            var o = d * Math.sin(fl) + 0.005 * v * v + 0.0015 + 0.0005 * (1 - Math.abs(a));
            out.p[0] = S[0] + rx * o + tx * w; out.p[1] = 0.207 - d * Math.cos(fl); out.p[2] = S[2] + rz * o + tz * w;
            out.bones = [['pelvis', 1 - ws * v], [leg, ws * v + 1e-4]];
            out.mat = 'leaf'; out.color = leafC(base, a, v); out.ao = 0.6 + 0.4 * v;
          }));
        })(j / 11 * Math.PI * 2 + 0.15 + (rnd() - 0.5) * 0.15, 0.034 + rnd() * 0.008, 0.0088, 0.38 + rnd() * 0.15, LEAF[Math.floor(rnd() * LEAF.length)]);
      }
      tm.leaves = performance.now() - t1;

      // ================= 四片蜻蜓翅膀（薄片網格），合併成一張 =================
      var wings = [];
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R';
        [0, 1].forEach(function (hind) {
          var bone = (hind ? 'wB' : 'wF') + k, J = M.bones[M.boneIdx[bone]].pos;
          var Ls = hind ? 0.18 : 0.2, Wc = hind ? 0.054 : 0.046;
          var S = new THREE.Vector3(s, hind ? -0.12 : 0.85, hind ? -0.45 : -0.4).normalize();     // 翅展方向：往外、前翅往上、後翅略往下，都往後掃
          var Cd = new THREE.Vector3().crossVectors(S, new THREE.Vector3(0, 0, 1)).normalize();
          if (Cd.y > 0) Cd.negate();                                                                 // 翅弦方向：前緣在上、後緣在下
          if (hind) Cd.lerp(new THREE.Vector3(0, 0, -1), 0.15).normalize();
          var Nw = new THREE.Vector3().crossVectors(S, Cd).normalize();
          var tmp = new THREE.Vector3();
          wings.push(M.sheet(16, 5, function (u, v, out) {
            var f = wingShape(u, hind), lead = Wc * 0.1 * SG.smooth(0.6, 1, u);
            var cv = lead + v * Wc * f - Wc * 0.12 * (1 - u);                                         // 翅根處往前緣收
            var camber = Math.sin(Math.PI * v) * f * 0.004 + u * u * 0.006;                          // 弧度 + 翅尖微微上翹
            tmp.fromArray(J).addScaledVector(S, u * Ls).addScaledVector(Cd, cv).addScaledVector(Nw, camber);
            out.p[0] = tmp.x; out.p[1] = tmp.y; out.p[2] = tmp.z;
            out.bones = [[bone, 1]]; out.mat = 'wing';
            out.color = [u, v, hind];
          }));
        });
      });
      // 身體 + 頭 + 細節 + 葉片 → 一個網格（同一個材質，一次繪製）；翅膀另一個
      var nTri = function (list) { return list.reduce(function (n, g) { return n + g.index.count / 3; }, 0); };
      def.stats = { body: M.stats.tris, head: H.stats.tris, detail: D.stats.tris, leaves: nTri(leaves), wings: nTri(wings) };
      def.stats.tris = def.stats.body + def.stats.head + def.stats.detail + def.stats.leaves + def.stats.wings;
      M.geometry = merge([M.geometry, H.geometry, D.geometry].concat(leaves));
      M.sheets = [{ geometry: merge(wings), material: null }];
      if (SG.slotmat.on) { M.geometry = SG.slotmat.pair(M.geometry, M.sheets[0].geometry); M.sheets = []; }   // 翅膀併進身體，一次畫完
      def.model = M;
      tm.all = performance.now() - T0;
      def.stats.ms = Object.keys(tm).map(function (k) { return k + ':' + Math.round(tm[k]); }).join(' ');
    },

    spawn: function () {
      var one = SG.slotmat.on, wm = one ? null : wingMaterial(), w = one ? { uFade: { value: 1 }, uHitW: { value: 0 }, uHalo: { value: new THREE.Vector4(0, 0, -1, 1) }, uHaloC: { value: new THREE.Color(0, 0, 0) }, uSpine: { value: new THREE.Vector2(0, 1) } } : wm.userData.w;
      var inst = kit.instance(def.model, { detA: 'skin', detB: 'bark', scaleA: 40, scaleB: 45, bumpA: 0.0004, bumpB: 0.0008, rim: [0.16, 0.22, 0.2, 2.6] }, [wm]);
      if (one) SG.slotmat.over(inst, { key: 'fairy', uniforms: w, head: 'uniform vec4 uHalo; uniform vec3 uHaloC; uniform vec2 uSpine;\n' + W_HEAD, color: W_COLOR, rough: 'mix(0.12, 0.55, gVein)', metal: '0.0', env: 1.3, out: 'if (uFade < 0.01) discard;\n' + W_OUT + '\n' + W_GLOW });
      inst.glow = glowable(inst.mats[0]);
      inst.wing = w;
      // 身上的柔光（加色的光暈，會呼吸、會閃爍熄滅）
      var halo = kit.halo(inst, inst.bones.chest, new THREE.SpriteMaterial({ map: getHalo(), color: new THREE.Color(0.55, 0.85, 0.28), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }), [0.12, 0.6, 0.35, 0.16]);
      halo.position.set(0, 0.008, 0.012);
      inst.halo = halo;
      if (one) haloBehindWings(inst, w);
      return inst;
    },

    init: function (m) {
      var D = m.data;
      D.bx = m.offX; D.bz = m.offZ; D.mode = 0; D.T = Math.random() * 0.8;
      D.dx = D.dz = D.dy = D.fx = D.fz = D.fy = D.tx = D.tz = D.ty = 0; D.T0 = 1;
      m.data.slow = 0.35;
    },

    /* 亂飛：懸停（緩慢漂移、幾乎不前進）→ 急衝到附近另一點（前進得快）→ 再懸停 */
    move: function (m, dt) {
      var D = m.data, t = m.t;
      var bob = Math.sin(t * 2.3 + m.seed * 6) * 0.05 + Math.sin(t * 5.1 + m.seed * 3) * 0.012;
      if (m.showcase) { m.y += bob * 0.6; return; }
      if (D.bx === undefined) def.init(m);
      if ((D.T -= dt) <= 0) {
        if (D.mode === 0) {
          D.mode = 1; D.T = D.T0 = 0.22 + Math.random() * 0.2;
          D.fx = D.dx; D.fz = D.dz; D.fy = D.dy;
          D.tx = SG.clamp(D.dx + (Math.random() - 0.5) * 1.6, -0.9, 0.9);
          D.tz = SG.clamp(D.dz + (Math.random() - 0.5) * 1.4, -0.8, 0.8);
          D.ty = SG.clamp(D.dy + (Math.random() - 0.5) * 0.8, -0.4, 0.4);
          D.slow = 2.6;
        } else { D.mode = 0; D.T = 0.45 + Math.random() * 1.1; D.slow = 0.35; }
      }
      if (D.mode === 1) {
        var k = 1 - D.T / D.T0; k = k * k * (3 - 2 * k);
        D.dx = SG.lerp(D.fx, D.tx, k); D.dz = SG.lerp(D.fz, D.tz, k); D.dy = SG.lerp(D.fy, D.ty, k);
      } else {
        D.dx += Math.sin(t * 1.7 + m.seed * 9) * 0.05 * dt; D.dz += Math.cos(t * 1.3 + m.seed * 4) * 0.05 * dt;
      }
      m.offX = D.bx + D.dx; m.offZ = D.bz + D.dz;
      m.y = SG.clamp(m.alt + m.offY + D.dy + bob, 0.55, 2.9);
    },

    /* m.t：時間、m.vx/vz：速度（算身體傾斜）、m.kick：受擊、m.dieK：死亡進度、m.y：高度（墜落用） */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, t = m.t, D = m.data, sz = m.size || 1;
      dt = Math.min(dt || 0.016, 0.05);
      if (D.tilt === undefined) { D.tilt = 0; D.roll = 0; D.lvx = 0; D.lvz = 0; D.wph = Math.random() * 6; D.sway = 0; }
      // ---- 身體順著速度傾斜（前衝時往前趴、側移時側傾） ----
      var yaw = inst.group.rotation.y, vx = m.vx || 0, vz = m.vz || 0;
      var fwd = vx * Math.sin(yaw) + vz * Math.cos(yaw), side = vx * Math.cos(yaw) - vz * Math.sin(yaw);
      var acc = ((vx - D.lvx) * Math.cos(yaw) - (vz - D.lvz) * Math.sin(yaw)) / dt;
      D.lvx = vx; D.lvz = vz;
      D.tilt = kit.damp(D.tilt, SG.clamp(0.1 + fwd * 0.16, -0.3, 0.75), 6, dt);
      D.roll = kit.damp(D.roll, SG.clamp(-side * 0.12 - acc * 0.01, -0.5, 0.5), 5, dt);
      D.sway = kit.damp(D.sway, SG.clamp(fwd * 0.25, -0.2, 0.6), 3, dt);                     // 腿的慣性落後
      B.pelvis.rotation.x = D.tilt + 0.03 * Math.sin(t * 2.3 + m.seed * 6);
      B.pelvis.rotation.z = D.roll;
      B.spine.rotation.x = -0.06 + 0.03 * Math.sin(t * 1.7); B.chest.rotation.x = -0.04 + 0.02 * Math.sin(t * 1.7 + 0.5);
      B.neck.rotation.x = -D.tilt * 0.45 - 0.08; B.head.rotation.x = -D.tilt * 0.25 - 0.1 + 0.05 * Math.sin(t * 0.9);    // 前趴時抬頭看前方
      B.head.rotation.y = 0.35 * Math.sin(t * 0.43 + m.seed * 5); B.head.rotation.z = 0.12 * Math.sin(t * 0.61 + 1);   // 歪頭打量
      // 腿：自然垂下，慢慢晃，衝刺時往後拖
      var lg = 0.15 * Math.sin(t * 1.6 + m.seed * 3);
      B.hipL.rotation.x = 0.12 + D.sway + lg; B.hipR.rotation.x = 0.02 + D.sway * 0.8 - lg * 0.8;
      B.knL.rotation.x = 0.35 + D.sway * 0.5 + 0.1 * Math.sin(t * 1.6 + 1.2); B.knR.rotation.x = 0.55 + D.sway * 0.6 - 0.1 * Math.sin(t * 1.6 + 0.4);
      B.hipL.rotation.z = -0.06; B.hipR.rotation.z = 0.08;
      B.ftL.rotation.x = 0.25; B.ftR.rotation.x = 0.3;
      // 手臂：微微張開往前，手指像在撥空氣；衝刺時往後收
      var ar = 0.12 * Math.sin(t * 1.9 + m.seed * 2);
      B.shL.rotation.x = -0.35 + D.sway * 0.9 + ar; B.shR.rotation.x = -0.25 + D.sway * 0.9 - ar;
      B.shL.rotation.z = -0.35; B.shR.rotation.z = 0.4;
      B.elL.rotation.x = -0.7 - ar; B.elR.rotation.x = -0.85 + ar;
      B.haL.rotation.x = -0.2; B.haR.rotation.x = -0.25;
      // ---- 翅膀：高頻小幅的拍動（前後翅反相）+ 緩慢的姿態變化 ----
      var beat = m.dieK > 0 ? Math.max(0, 1 - m.dieK * 6) : 1;
      D.wph += dt * (TAU * (17 + 3 * Math.sin(t * 0.7 + m.seed * 4))) * beat;
      var spread = 0.15 * Math.sin(t * 0.8 + m.seed) - Math.max(0, D.tilt - 0.1) * 0.35;         // 衝刺時翅膀往後收
      ['L', 'R'].forEach(function (q) {
        var s = q === 'L' ? -1 : 1;
        var fF = Math.sin(D.wph) * 0.32 * beat, fB = Math.sin(D.wph + 2.6) * 0.3 * beat;
        B['wF' + q].rotation.z = s * (fF + 0.05); B['wF' + q].rotation.y = s * (0.12 * Math.cos(D.wph) * beat - spread);
        B['wB' + q].rotation.z = s * (fB - 0.05); B['wB' + q].rotation.y = s * (0.12 * Math.cos(D.wph + 2.6) * beat - spread);
      });
      // 受擊：整個往後彈、翅膀亂拍
      if (m.kick > 0) {
        B.pelvis.rotation.x -= 0.5 * m.kick; B.neck.rotation.x -= 0.3 * m.kick;
        B.shL.rotation.z -= 0.6 * m.kick; B.shR.rotation.z += 0.6 * m.kick;
      }
      // ---- 死亡：翅膀停住垂下、身體打轉、螺旋墜落到地面 ----
      var glow = 1;
      if (m.dieK > 0) {
        var k = m.dieK, fall = SG.smooth(0, 0.8, k), sp = SG.smooth(0, 0.6, k);
        var drop = (m.y || 1) / sz;
        B.root.position.y = -drop * fall * fall + 0.04 * Math.sin(k * 12) * (1 - k);
        B.root.position.x = Math.sin(k * 14) * 0.12 * sp; B.root.position.z = Math.cos(k * 14) * 0.12 * sp - 0.12 * sp;
        B.root.rotation.y = k * 9;
        B.pelvis.rotation.x += 1.1 * sp; B.pelvis.rotation.z += 0.5 * Math.sin(k * 9) * sp;
        B.neck.rotation.x += 0.5 * sp;
        ['L', 'R'].forEach(function (q) {
          var s = q === 'L' ? -1 : 1;
          B['wF' + q].rotation.z -= s * 0.7 * sp; B['wB' + q].rotation.z -= s * 0.5 * sp;     // 翅膀垂下
          B['sh' + q].rotation.x -= 1.2 * sp; B['hip' + q].rotation.x -= 0.3 * sp;
        });
        glow = (1 - SG.smooth(0.05, 0.45, k)) * (Math.sin(k * 140) > -0.3 ? 1 : 0.15);            // 閃爍熄滅
      }
      // ---- 微光：呼吸、受擊時閃一下 ----
      var pulse = 0.85 + 0.15 * Math.sin(t * 2.4 + m.seed * 7);
      inst.glow.value = (pulse + (m.hitT || 0) * 1.5) * glow;
      inst.halo.material.opacity = pulse * glow * (1 - (m.diss || 0));
      var hs = 0.22 + 0.03 * pulse + (m.hitT || 0) * 0.12;
      inst.halo.scale.set(hs, hs, 1);
      inst.wing.uFade.value = 1 - SG.smooth(0.25, 0.9, m.dieK || 0);
      inst.wing.uHitW.value = m.hitT || 0;
    }
  });
  var TAU = Math.PI * 2;
})();
