/* 古樹人（民間傳說中會走路的老橡樹精，原創造型）：一棵被詛咒的枯樹，連枝角約 4.6 公尺（場上再放大，見 config.js）。
 * 粗壯多瘤的樹幹就是軀幹，樹皮像被火燻過一樣焦黑，有深深的縱向溝紋與樹瘤；縫隙裡只剩一點暗沉的苔，下巴與手臂垂著幾縷枯絲。
 * 手臂是粗重的枝幹，末端分岔成扭曲的細枝手指，指尖是利爪；肩膀、手肘與背脊長著尖刺；雙腿是扭在一起的樹根束。
 * 樹幹在頭頂分岔成幾根粗枝，枝端是光禿禿的枝角，只掛著稀疏、枯黑的葉子。
 * 臉陷在樹皮裡：往中間壓低的眉骨、斜吊著發出幽綠光的眼睛、長著木刺獠牙的大嘴，喉嚨深處與胸口的裂縫透出同樣的綠光。
 * 走路很慢、很重，嘎吱嘎吱地左右搖晃；偶爾仰身把雙臂砸進地面（表演會在這一刻讓魔藤破土而出）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, TAU = Math.PI * 2;

  function nrm(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function mix3(a, b, k, out) { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; }
  var sm = function (a, b, x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

  // 樹皮的顏色：隆起的樹皮板（暖褐色的老樹皮）、溝底（深褐）、地衣斑（灰綠）。
  // 夜景裡太暗的顏色會整隻糊成一團黑影，所以底色要夠亮、看得出是木頭的褐色
  var C_PLATE = SG.lin(0x7d5e40), C_PLATE2 = SG.lin(0x47331f), C_GROOVE = SG.lin(0x150d08), C_LICHEN = SG.lin(0x8a9072);
  var C_MOSS = SG.lin(0x4c6a24), C_MOSS2 = SG.lin(0x233510);
  // 詛咒的幽綠光（喉嚨深處、胸口的裂縫）；C_VOID = 裂口邊緣不發光的焦黑
  var C_EMBER = SG.lin(0x5cf52a), C_VOID = SG.lin(0x040503), C_EYE = SG.lin(0xa2ff48);

  /* 每個頂點共用的樹皮底色（深淺斑駁、地衣斑、更細的縱向裂紋）：同一個頂點只算一次 */
  var bc = { x: NaN, y: 0, z: 0, c: [0, 0, 0], lich: 0, crack: 0 };
  function barkBase(x, y, z) {
    if (x === bc.x && y === bc.y && z === bc.z) return bc;
    var n1 = N3(x * 2.2, y * 0.7, z * 2.2), n2 = N3(x * 8 + 3, y * 2.6, z * 8), cr = Math.abs(N3(x * 8 + 40, y * 1.6, z * 8));
    mix3(C_PLATE, C_PLATE2, sm(-0.6, 0.6, n1 + n2 * 0.35), bc.c);
    bc.lich = sm(0.5, 0.8, n2 + n1 * 0.25) * 0.45;
    bc.crack = 0.45 + 0.55 * sm(0.0, 0.14, cr);
    bc.x = x; bc.y = y; bc.z = z;
    return bc;
  }
  /* 樹皮：沿枝幹方向拉長的雜訊 → 縱向的深溝與一塊塊隆起的樹皮板。
   * 位移與上色共用同一個雜訊（溝底同時是最暗的地方）。amp = 溝深、f = 橫向頻率 */
  function bark(axis, amp, f, seed) {
    var d = nrm(axis), fl = f * 0.2 - f;
    function plate(x, y, z) {
      var a = (x * d[0] + y * d[1] + z * d[2]) * fl;
      var n = Math.abs(N3(x * f + d[0] * a + seed, y * f + d[1] * a, z * f + d[2] * a));
      return n > 0.3 ? 1 : (n / 0.3) * (2 - n / 0.3);
    }
    return {
      disp: function (x, y, z) { return amp * (plate(x, y, z) - 0.75); },
      color: function (x, y, z, out) {
        var g = plate(x, y, z), b = barkBase(x, y, z);
        mix3(b.c, C_LICHEN, b.lich * g, out);
        mix3(C_GROOVE, out, sm(0.05, 0.9, g) * b.crack, out);
      }
    };
  }
  /* 沿 a→b 盤旋的纖維束／根：繞軸半徑 off、轉 turns 圈、ph 起始角 */
  function helix(a, b, off, r0, r1, turns, ph, n) {
    var d = nrm(sub(b, a)), u = nrm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(d, u), pts = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, an = ph + turns * TAU * t, o = off * (1 - 0.25 * Math.sin(t * Math.PI));
      pts.push([a[0] + (b[0] - a[0]) * t + (u[0] * Math.cos(an) + w[0] * Math.sin(an)) * o,
        a[1] + (b[1] - a[1]) * t + (u[1] * Math.cos(an) + w[1] * Math.sin(an)) * o,
        a[2] + (b[2] - a[2]) * t + (u[2] * Math.cos(an) + w[2] * Math.sin(an)) * o, r0 + (r1 - r0) * t]);
    }
    return P.chain(pts);
  }

  var def = kit.define('treant', {
    height: 4.5,
    hit: [['spine', 0.85, [0, 0.3, 0.05]], ['chest', 0.8, [0, 0.35, 0.05]], ['head', 0.55, [0, 0.12, 0.25]], ['pelvis', 0.65, [0, -0.2, 0]]],
    stride: 2.4,
    mass: 3,
    margin: 3.2,
    meander: 0.5,
    faceCam: 0.45,
    dieDur: 2.4,
    actEvery: [8, 14],                            // 每隔幾秒做一次「砸地」
    actDur: 2.2,
    actHit: 0.6,                                  // 雙臂砸進地面的瞬間
    /* 掛點（靜止姿勢下相對於關節的偏移）：嘴（樹洞）、雙手掌心、兩眼中間 */
    anchors: { mouth: ['head', [0, -0.3, 0.42]], eyes: ['head', [0, 0.085, 0.42]], handL: ['haL', [-0.06, -0.3, 0.1]], handR: ['haR', [0.06, -0.3, 0.1]], heart: ['spine', [-0.1, 0.1, 0.6]] },
    trail: { anchor: 'heart', color: [0.3, 1.2, 0.22], rate: 7, size: 0.12, star: 0, rise: 0.7, spread: 0.4 },   // 胸口的裂縫飄出幾縷鬼火（fx.js 會讀）

    build: function () {
      var M = new SG.SDF.Model({ cell: 0.044, soft: 0.046, matSoft: 0.014, aoScale: 0.24, aoAmt: 1.0, dispMax: 0.065 });
      // ---- 骨架 ----
      M.bone('root', null, [0, 0, 0])
        .bone('pelvis', 'root', [0, 1.42, 0])
        .bone('spine', 'pelvis', [0, 1.95, 0])
        .bone('chest', 'spine', [0, 2.55, 0.02])
        .bone('head', 'chest', [0, 3.1, 0.1])
        // 臉部的骨頭：下巴（下唇、下排獠牙、下巴與苔鬍）、左右眉骨（連同壓在眼睛上方的樹皮脊：皺眉、瞇眼、挑眉）
        .bone('jaw', 'head', [0, 2.8, 0.12])
        .bone('browL', 'head', [-0.2, 3.31, 0.48]).bone('browR', 'head', [0.2, 3.31, 0.48])
        .bone('crown', 'head', [0, 3.45, -0.05])
        .bone('twL', 'crown', [-0.58, 3.74, -0.02])
        .bone('twR', 'crown', [0.56, 3.78, 0.08])
        .bone('twB', 'crown', [0.0, 3.76, -0.46])
        .bone('brL', 'chest', [-0.9, 3.22, -0.25])
        .bone('brR', 'chest', [0.9, 3.16, -0.22]);
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R';
        // em = 手肘的關節輔助骨（跟 el 同一點）：手肘彎曲時 em 轉一半、el 再轉一半（見 animate 最後），
        // 關節那團木頭只跟著轉一半，彎起來是一段圓弧，不會像兩根棍子在一個點上硬折
        M.bone('sh' + k, 'chest', [s * 0.82, 2.9, 0.0])
          .bone('em' + k, 'sh' + k, [s * 1.2, 2.05, 0.1])
          .bone('el' + k, 'em' + k, [s * 1.2, 2.05, 0.1])
          .bone('ha' + k, 'el' + k, [s * 1.34, 1.24, 0.28])
          .bone('hip' + k, 'pelvis', [s * 0.36, 1.35, 0])
          .bone('kn' + k, 'hip' + k, [s * 0.42, 0.78, 0.07])
          .bone('ft' + k, 'kn' + k, [s * 0.45, 0.24, 0.0]);
      });

      // ---- 材質 ----
      var cLeaf = SG.lin(0x34521c), cLeaf2 = SG.lin(0x192b0e);
      M.mat('bark', { color: C_PLATE, rough: 0.93, det: 1, amt: 1.0 })
        .mat('wood', { color: SG.lin(0x8c6c48), rough: 0.85, det: 1, amt: 0.5 })
        .mat('hollow', { color: SG.lin(0x130b07), rough: 1.0 })
        .mat('moss', { color: C_MOSS, rough: 1.0, det: 2, amt: 0.9, sheen: 0.4 })
        .mat('foliage', { color: cLeaf, rough: 0.9, det: 2, amt: 0.8, sheen: 0.2 })
        .mat('eye', { color: C_EYE, rough: 1.0, emis: 8 })           // 眼洞（焦黑的洞口不要反光）
        .mat('ember', { color: C_EMBER, rough: 0.7, emis: 3.4 });      // 從裡面透出來的光：顏色由各部件的 color() 決定（邊緣焦黑、深處發亮）

      var seed = 0;
      /* 木頭部件：樹皮位移＋樹皮上色。細枝的溝比格子還小，只上色、不做位移（省下一半的雜訊運算）。
       * soft = 這個部件的骨骼權重柔和度（關節附近給大一點，彎的時候過渡比較寬） */
      function wood(prim, bone, k, axis, amp, f, soft) {
        amp = amp !== undefined ? amp : 0.05;
        var b = bark(axis || [0, 1, 0], amp, f || 2.8, (seed += 17.3));
        M.add(prim, { bone: bone, mat: 'bark', k: k, color: b.color, disp: amp >= 0.02 ? b.disp : null, soft: soft || 0 });
      }

      // ---- 軀幹：粗壯的樹幹，三股扭轉的纖維束、樹瘤與節孔 ----
      wood(P.ellipsoid([0, 1.42, 0], [0.62, 0.42, 0.52]), 'pelvis', 0, [0, 1, 0], 0.05);
      wood(P.cone([0, 1.35, 0], [0, 2.35, 0.02], 0.56, 0.58), 'spine', 0.12, [0, 1, 0], 0.075, 2.4);
      wood(P.ellipsoid([0, 2.62, 0.02], [0.74, 0.6, 0.56]), 'chest', 0.12, [0, 1, 0], 0.075, 2.4);
      wood(P.ellipsoid([0, 2.95, -0.04], [0.9, 0.32, 0.48]), 'chest', 0.12, [1, 0.3, 0], 0.05);
      for (var i = 0; i < 3; i++) {
        var a0 = i / 3 * TAU + 0.4;
        wood(P.chain([0, 1, 2, 3].map(function (q) {
          var t = q / 3, an = a0 + t * 1.0, rr = 0.46 + 0.04 * Math.sin(t * 3);
          return [Math.sin(an) * rr, 1.15 + t * 1.1, Math.cos(an) * rr * 0.85, 0.2 - t * 0.02];
        })), 'spine', 0.1, [0, 1, 0], 0.05);
        wood(P.chain([0, 1, 2, 3].map(function (q) {
          var t = q / 3, an = a0 + 1.0 + t * 0.8, rr = 0.5 - t * 0.08;
          return [Math.sin(an) * rr * 1.2, 2.25 + t * 0.85, Math.cos(an) * rr * 0.85, 0.19 - t * 0.04];
        })), 'chest', 0.1, [0, 1, 0], 0.05);
      }
      // 樹瘤
      [[0.44, 2.2, 0.38, 0.17], [-0.52, 1.75, 0.24, 0.14], [0.22, 2.6, -0.52, 0.2], [-0.48, 2.45, -0.38, 0.15], [0.54, 1.6, -0.18, 0.13]].forEach(function (b) {
        wood(P.sphere([b[0], b[1], b[2]], b[3]), b[1] > 2.3 ? 'chest' : 'spine', 0.1, [b[0], 0.3, b[2]], 0.035, 7);
      });
      // 節孔：一圈隆起的癒合組織，中間凹進去
      wood(P.torus([0.36, 1.86, 0.46], 0.09, 0.048, [1.2, 0, -0.6]), 'spine', 0.05, [0, 1, 0], 0.015);
      M.add(P.sphere([0.4, 1.86, 0.54], 0.08), { bone: 'spine', mat: 'hollow', sub: true, k: 0.04 });
      // 胸口的裂縫：樹幹從裡面裂開，一道鋸齒狀的傷口和兩條分岔。裂口兩側是焦黑的，只有最深處透出幽綠的光
      // （用「在樹幹表面底下多深」決定亮度，所以看到的是一條細細的、明暗不均的光縫，不是一整片發亮的色塊）
      var trunk = [P.cone([0, 1.35, 0], [0, 2.35, 0.02], 0.56, 0.58), P.ellipsoid([0, 2.62, 0.02], [0.74, 0.6, 0.56])];
      var rift = function (x, y, z, o) {
        var d = Math.min(trunk[0].d(x, y, z), trunk[1].d(x, y, z));
        mix3(C_VOID, C_EMBER, sm(-0.045, -0.09, d) * (0.12 + 0.6 * sm(-0.35, 0.55, N3(x * 4.5, y * 4.5, z * 4.5))), o);
      };
      [[[-0.12, 2.5, 0.56, 0.035], [-0.03, 2.3, 0.57, 0.058], [-0.16, 2.08, 0.56, 0.064], [-0.07, 1.86, 0.56, 0.06], [-0.15, 1.6, 0.55, 0.035]],
        [[-0.16, 2.08, 0.56, 0.048], [-0.33, 2.24, 0.47, 0.032]],
        [[-0.07, 1.86, 0.56, 0.045], [0.09, 1.7, 0.55, 0.032]]].forEach(function (pts) {
        M.add(P.chain(pts), { bone: pts[0][1] > 2.3 ? 'chest' : 'spine', mat: 'ember', sub: true, k: 0.03, color: rift });
      });
      // 背上與肩上的斷枝（斷口露出淺色的木頭）
      wood(P.cone([-0.3, 2.75, -0.47], [-0.48, 2.95, -0.8], 0.12, 0.08), 'chest', 0.06, [-0.2, 0.2, -0.33], 0.02);
      M.add(P.cone([-0.48, 2.95, -0.8], [-0.5, 2.96, -0.83], 0.08, 0.07), { bone: 'chest', mat: 'wood', k: 0.02 });
      wood(P.cone([0.5, 3.1, 0.2], [0.62, 3.32, 0.36], 0.08, 0.055), 'chest', 0.05, [0.12, 0.22, 0.16], 0.015);
      M.add(P.cone([0.62, 3.32, 0.36], [0.63, 3.34, 0.38], 0.055, 0.05), { bone: 'chest', mat: 'wood', k: 0.015 });

      // ---- 頭：樹幹往上收、在頭頂分岔；臉陷在樹皮裡 ----
      wood(P.cone([0, 2.85, 0.02], [0, 3.4, 0.06], 0.53, 0.42), 'head', 0.12, [0, 1, 0.1], 0.05);
      wood(P.ellipsoid([0, 3.42, 0.04], [0.42, 0.17, 0.4]), 'head', 0.1, [0, 1, 0], 0.035);
      /* 臉上的刻痕（皺紋、溝紋）要貼著表面刻：沿 +z 找出「目前已經雕上去的部件」在 (x, y) 的表面深度，刻痕的中心放在表面上
       * （眉骨、顴骨樹瘤也算進去，刻痕才不會埋在樹瘤裡面） */
      var faceD = function (x, y, z) { var d = 1e9, ps = M.parts; for (var q = 0; q < ps.length; q++) if (!ps[q].sub) d = Math.min(d, ps[q].prim.d(x, y, z)); return d; };
      var surfZ = function (x, y) {
        var z = 1.0, lo, hi;
        while (z > 0 && faceD(x, y, z) > 0) z -= 0.02;
        lo = z; hi = z + 0.02;
        for (var q = 0; q < 12; q++) { var mz = (lo + hi) / 2; if (faceD(x, y, mz) > 0) hi = mz; else lo = mz; }
        return (lo + hi) / 2;
      };
      var grooveCol = function (x, y, z, o) { var b = barkBase(x, y, z); mix3(C_GROOVE, b.c, 0.18, o); };
      /* 一道刻痕：pts = [[x, y, 半徑], …]，深度 = 半徑 × dep */
      var groove = function (pts, bone, dep) {
        M.add(P.chain(pts.map(function (p) { return [p[0], p[1], surfZ(p[0], p[1]) + p[2] * (1 - (dep || 0.85)), p[2]]; })),
          { bone: bone || 'head', mat: 'bark', sub: true, k: 0.012, color: grooveCol });
      };

      // 眉骨：左右分開（各掛在自己的眉骨頭上，可以皺眉、挑眉），往中間壓低、內端糾結；左邊比右邊高一點、粗一點（臉不要左右對稱）
      wood(P.chain([[-0.35, 3.375, 0.4, 0.075], [-0.2, 3.325, 0.52, 0.097], [-0.06, 3.27, 0.565, 0.085], [0.01, 3.265, 0.57, 0.07]]), 'browL', 0.06, [1, 0, 0], 0.03, 5, 0.055);
      wood(P.chain([[0.34, 3.365, 0.4, 0.068], [0.2, 3.31, 0.52, 0.088], [0.06, 3.265, 0.56, 0.08], [-0.01, 3.26, 0.565, 0.068]]), 'browR', 0.06, [1, 0, 0], 0.03, 5, 0.055);
      wood(P.ellipsoid([-0.2, 3.375, 0.46], [0.16, 0.085, 0.125], [0.25, 0, -0.3]), 'browL', 0.05, [1, 0, 0], 0.025, 6, 0.055);   // 眉峰
      wood(P.ellipsoid([0.2, 3.355, 0.46], [0.14, 0.075, 0.12], [0.25, 0, 0.3]), 'browR', 0.05, [1, 0, 0], 0.025, 6, 0.055);
      wood(P.sphere([-0.075, 3.31, 0.55], 0.05), 'browL', 0.04, [0, 1, 0], 0.015, 9, 0.05);                                        // 眉心的糾結瘤節
      wood(P.sphere([0.07, 3.305, 0.545], 0.045), 'browR', 0.04, [0, 1, 0], 0.015, 9, 0.05);
      // 顴骨樹瘤：左邊大、右邊小
      wood(P.ellipsoid([-0.27, 3.02, 0.44], [0.175, 0.14, 0.14]), 'head', 0.07, [0, 1, 0], 0.025);
      wood(P.ellipsoid([0.25, 3.03, 0.44], [0.145, 0.12, 0.125]), 'head', 0.07, [0, 1, 0], 0.025);
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R';
        M.add(P.sphere([s * 0.165, 3.19, 0.58], 0.108), { bone: 'head', mat: 'bark', color: function (x, y, z, o) { mix3(C_GROOVE, C_PLATE2, 0.12, o); }, sub: true, k: 0.05 }); // 眼窩（更深、更暗）
        // 眼睛：跟嘴一樣是挖進樹幹裡的洞，洞口焦黑、越深越亮，深處透出幽綠的光（沒有眼球）
        M.add(P.ellipsoid([s * 0.165, 3.18, 0.5], [0.085, 0.062, 0.12]), { bone: 'head', mat: 'eye', sub: true, k: 0.03,
          color: function (x, y, z, o) { mix3(C_VOID, C_EYE, sm(0.53, 0.41, z) * (0.8 + 0.2 * N3(x * 11, y * 11, z * 11)), o); } });
        // 眼洞上方一道從眉心斜吊到外眼角的樹皮脊，蓋住洞口的內上半邊 → 露出來的光是一條往上吊的斜縫（兇狠）。
        // 掛在眉骨頭上：皺眉、瞇眼時跟著往下壓，光縫變窄
        wood(P.chain([[s * 0.035, 3.185, 0.585, 0.062], [s * 0.17, 3.265, 0.575, 0.066], [s * 0.31, 3.35, 0.49, 0.055]]), 'brow' + k, 0.03, [s, 0.5, 0], 0.012, 8, 0.03);
        // 下眼瞼：眼睛底下一道鬆垮的樹皮褶（眼袋），把眼睛框住
        // （貼在眼窩下緣、跟臉頰接在一起；整條浮在眼窩裡的話，後面會留一道比格子還窄的縫，網格會折起來）
        wood(P.chain([[s * 0.06, 3.09, 0.58, 0.03], [s * 0.17, 3.068, 0.572, 0.037], [s * 0.285, 3.11, 0.52, 0.028]]), 'head', 0.04, [s, 0, 0], 0.01, 10);
        // 眼尾的魚尾紋：從外眼角往外、往下散開的三道細溝
        groove([[s * 0.3, 3.2, 0.016], [s * 0.37, 3.235, 0.014], [s * 0.42, 3.25, 0.01]]);
        groove([[s * 0.3, 3.16, 0.016], [s * 0.37, 3.15, 0.014], [s * 0.43, 3.135, 0.01]]);
        groove([[s * 0.29, 3.11, 0.014], [s * 0.35, 3.07, 0.012], [s * 0.39, 3.03, 0.009]]);
        // 法令紋：臉頰鼓起一道樹皮褶，沿著它的內緣從鼻翼斜斜地刻到下垂的嘴角（猙獰）
        // （刻痕的上端要離下眼瞼遠一點：太近會把眼瞼削成比格子還薄的一片，網格會折起來、破一個洞）
        wood(P.chain([[s * 0.15, 3.05, 0.575, 0.03], [s * 0.22, 2.97, 0.55, 0.034], [s * 0.28, 2.89, 0.5, 0.03]]), 'head', 0.035, [0, 1, 0], 0.012, 9);
        groove([[s * 0.1, 3.02, 0.022], [s * 0.17, 2.95, 0.024], [s * 0.25, 2.86, 0.022], [s * 0.3, 2.77, 0.018]]);
      });
      // 眉心兩道直紋、額頭兩道橫紋（老樹皮的年輪溝）
      groove([[-0.035, 3.33, 0.02], [-0.045, 3.4, 0.018], [-0.04, 3.46, 0.012]]);
      groove([[0.04, 3.33, 0.02], [0.05, 3.41, 0.017], [0.045, 3.46, 0.011]]);
      groove([[-0.17, 3.475, 0.013], [-0.06, 3.5, 0.016], [0.06, 3.505, 0.016], [0.17, 3.48, 0.012]]);
      groove([[-0.12, 3.54, 0.011], [-0.02, 3.555, 0.013], [0.1, 3.55, 0.012], [0.15, 3.535, 0.009]]);
      // 右臉一道舊裂疤：從額頭斜劈過右眼外側到臉頰（用樹皮材質刻：發光材質沒有樹皮細節，這麼細的縫會糊成一抹）
      groove([[0.07, 3.53, 0.02], [0.2, 3.4, 0.025], [0.33, 3.2, 0.023], [0.37, 3.0, 0.017], [0.36, 2.88, 0.011]], 'head', 0.75);
      // 鼻子：一顆往下垂的瘤節，稍微歪向右邊
      wood(P.cone([0, 3.2, 0.54], [0.015, 3.05, 0.62], 0.075, 0.07), 'head', 0.05, [0, -0.8, 0.5], 0.015, 8);
      wood(P.sphere([0.018, 3.03, 0.62], 0.08), 'head', 0.05, [0, -0.8, 0.5], 0.02, 9);
      // 嘴：往兩邊咧開、嘴角下垂的大裂口，上下兩片捲起的樹皮唇；喉嚨深處悶燒著綠光（獠牙是另外加的木刺，見 thorns）。
      // 上唇長在頭上；下唇、下巴、苔鬍掛在下巴骨頭上 → 呼吸時微微開合、怒吼時張大
      wood(P.chain([[-0.27, 2.79, 0.45, 0.05], [-0.12, 2.93, 0.55, 0.062], [0.0, 2.95, 0.58, 0.056], [0.12, 2.925, 0.55, 0.06], [0.27, 2.78, 0.45, 0.05]]), 'head', 0.06, [1, 0, 0], 0.02, 7);
      wood(P.chain([[-0.25, 2.72, 0.45, 0.048], [-0.11, 2.63, 0.54, 0.062], [0.0, 2.61, 0.56, 0.058], [0.11, 2.63, 0.54, 0.06], [0.25, 2.72, 0.45, 0.048]]), 'jaw', 0.06, [1, 0, 0], 0.02, 7, 0.06);
      wood(P.ellipsoid([0, 2.6, 0.42], [0.27, 0.12, 0.16]), 'jaw', 0.08, [1, 0, 0], 0.03, 4, 0.07);                                            // 下巴
      M.add(P.ellipsoid([0, 2.785, 0.62], [0.215, 0.115, 0.32]), { bone: 'head', mat: 'ember', sub: true, k: 0.035,
        color: function (x, y, z, o) { mix3(C_VOID, C_EMBER, sm(0.45, 0.33, z + Math.abs(x) * 0.3) * (0.3 + 0.2 * N3(x * 9, y * 9, z * 9)), o); } });
      // 苔蘚鬍子
      M.add(P.ellipsoid([0, 2.53, 0.45], [0.27, 0.12, 0.12]), { bone: 'jaw', mat: 'moss', k: 0.08, soft: 0.06, color: kit.mottle(C_MOSS, C_MOSS2, 6, 2.0, 9), disp: kit.bumpy(11, 0.03, 4) });

      // ---- 樹冠：樹幹在頭頂分岔成三根粗枝（左、右、後），肩上各一根側枝；枝端是光禿的枝角（見 thorns），只剩幾叢枯葉 ----
      var tw = function (pts, bone, k) { wood(P.chain(pts), bone, k || 0.04, sub(pts[pts.length - 1], pts[0]), 0.014, 9); };
      tw([[-0.18, 3.38, 0.0, 0.17], [-0.36, 3.6, -0.02, 0.13], [-0.58, 3.74, -0.02, 0.1]], 'crown', 0.1);
      tw([[-0.58, 3.74, -0.02, 0.1], [-0.82, 3.84, 0.02, 0.075], [-1.0, 3.86, 0.06, 0.055]], 'twL');
      tw([[-0.6, 3.75, -0.02, 0.06], [-0.66, 3.92, -0.12, 0.045]], 'twL', 0.03);
      tw([[0.18, 3.4, 0.04, 0.16], [0.36, 3.62, 0.04, 0.12], [0.56, 3.78, 0.08, 0.095]], 'crown', 0.1);
      tw([[0.56, 3.78, 0.08, 0.095], [0.76, 3.88, 0.14, 0.07], [0.94, 3.92, 0.2, 0.05]], 'twR');
      tw([[0.6, 3.8, 0.08, 0.055], [0.74, 3.82, -0.08, 0.042]], 'twR', 0.03);
      tw([[0.02, 3.4, -0.16, 0.16], [0.02, 3.6, -0.3, 0.12], [0.0, 3.76, -0.46, 0.095]], 'crown', 0.1);
      tw([[0.0, 3.76, -0.46, 0.095], [-0.05, 3.88, -0.62, 0.07], [-0.1, 3.94, -0.76, 0.05]], 'twB');
      tw([[0.0, 3.78, -0.5, 0.055], [0.18, 3.9, -0.56, 0.042]], 'twB', 0.03);
      tw([[0.02, 3.48, 0.04, 0.1], [0.06, 3.7, 0.0, 0.07], [0.1, 3.84, 0.02, 0.05]], 'crown', 0.06);
      tw([[-0.72, 3.04, -0.22, 0.13], [-0.9, 3.22, -0.25, 0.1], [-1.06, 3.38, -0.26, 0.075], [-1.2, 3.48, -0.2, 0.055]], 'brL', 0.08);
      tw([[0.74, 3.0, -0.2, 0.12], [0.9, 3.16, -0.22, 0.09], [1.04, 3.3, -0.24, 0.065], [1.14, 3.38, -0.2, 0.05]], 'brR', 0.08);
      // 葉叢的內部（深色、凹凸的一團，外面再插上橡葉片）
      var clumps = [
        { c: [-0.98, 3.9, 0.06], r: 0.31, s: [1.1, 0.7, 1.0], bone: 'twL', n: 30 },
        { c: [0.92, 3.96, 0.2], r: 0.32, s: [1.1, 0.7, 1.0], bone: 'twR', n: 32 },
        { c: [-0.1, 3.98, -0.74], r: 0.33, s: [1.1, 0.7, 1.0], bone: 'twB', n: 32 },
        { c: [-1.2, 3.52, -0.2], r: 0.26, s: [1.0, 0.8, 1.0], bone: 'brL', n: 22 },
        { c: [1.13, 3.42, -0.2], r: 0.24, s: [1.0, 0.8, 1.0], bone: 'brR', n: 20 },
        { c: [0.1, 3.88, 0.0], r: 0.2, s: [1.2, 0.7, 1.0], bone: 'crown', n: 12 },
        { c: [-0.64, 3.96, -0.12], r: 0.16, s: [1.0, 0.8, 1.0], bone: 'twL', n: 9 },
        { c: [0.74, 3.86, -0.08], r: 0.16, s: [1.0, 0.8, 1.0], bone: 'twR', n: 9 }
      ];
      clumps.forEach(function (q, j) {
        M.add(P.ellipsoid(q.c, [q.r * q.s[0] * 0.42, q.r * q.s[1] * 0.42, q.r * q.s[2] * 0.42]), { bone: q.bone, mat: 'foliage', k: 0.05, color: kit.mottle(cLeaf, cLeaf2, 3.5, 2.2, 5), disp: kit.bumpy(9, 0.04, j * 3.1) });
      });

      // ---- 手臂：粗重的枝幹，末端分岔成扭曲的細枝手指（指尖的利爪見 thorns） ----
      var claws = [];
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R';
        var UA = [s * 0.38, -0.85, 0.1], FA = [s * 0.15, -0.9, 0.2];     // 上臂、前臂的樹皮紋方向
        wood(P.ellipsoid([s * 0.82, 2.96, -0.02], [0.33, 0.31, 0.34]), 'sh' + k, 0.1, [s, 0.4, 0], 0.06, 3.2);                                  // 肩上的大樹瘤
        // 上臂：不是直的圓錐，是一根微微往外拱、往後彎的粗枝；靠肩膀那段權重收得緊（舉手時不扯到軀幹），靠手肘那段放寬（彎得圓）
        wood(P.chain([[s * 0.82, 2.9, 0.0, 0.27], [s * 0.97, 2.6, -0.025, 0.25], [s * 1.08, 2.36, 0.0, 0.228]]), 'sh' + k, 0.1, UA, 0.045);
        wood(P.chain([[s * 1.08, 2.36, 0.0, 0.228], [s * 1.16, 2.18, 0.05, 0.212], [s * 1.2, 2.06, 0.1, 0.2]]), 'sh' + k, 0.1, UA, 0.045, 2.8, 0.1);
        wood(helix([s * 0.84, 2.85, 0.0], [s * 1.12, 2.28, 0.05], 0.16, 0.12, 0.1, 0.5, s * 1.3, 4), 'sh' + k, 0.06, UA, 0.03, 2.8, 0.07);
        // 手肘：一團多節的老樹瘤，掛在關節輔助骨上（只轉一半）。外側一顆拉長的大瘤加兩顆小瘤，
        // 內側（彎曲時被擠壓的那面）是三道橫向的樹皮褶；一束纖維斜斜地跨過關節，把上臂和前臂接成一體
        wood(P.ellipsoid([s * 1.28, 2.08, 0.0], [0.17, 0.215, 0.165], [0, 0, s * 0.15]), 'em' + k, 0.09, [s * 0.3, -0.9, 0.2], 0.04, 5, 0.1);
        wood(P.sphere([s * 1.36, 2.22, 0.0], 0.085), 'em' + k, 0.05, [s * 0.3, -0.9, 0.2], 0.025, 7, 0.08);
        wood(P.sphere([s * 1.33, 1.94, -0.04], 0.075), 'em' + k, 0.05, [s * 0.3, -0.9, 0.2], 0.025, 7, 0.08);
        [[2.15, 0.027], [2.07, 0.032], [1.99, 0.027]].forEach(function (f, j) {
          var y = f[0], w = 0.1 - j * 0.01;
          wood(P.chain([[s * (1.11 - w * 0.3), y + 0.015, 0.2, f[1] * 0.8], [s * 1.17, y, 0.27, f[1]], [s * (1.25 + w * 0.3), y - 0.01, 0.23, f[1] * 0.8]]), 'em' + k, 0.025, [s, 0, 0], 0.01, 12, 0.08);
        });
        wood(helix([s * 1.12, 2.3, 0.06], [s * 1.27, 1.8, 0.18], 0.15, 0.085, 0.075, 0.45, s * 0.7 + 2, 4), 'em' + k, 0.05, FA, 0.025, 2.8, 0.1);
        // 前臂：微彎、往手腕收細，靠手肘那段權重放寬
        wood(P.chain([[s * 1.2, 2.05, 0.1, 0.2], [s * 1.26, 1.78, 0.16, 0.188]]), 'el' + k, 0.08, FA, 0.04, 2.8, 0.1);
        wood(P.chain([[s * 1.26, 1.78, 0.16, 0.188], [s * 1.31, 1.5, 0.23, 0.17], [s * 1.34, 1.27, 0.28, 0.152]]), 'el' + k, 0.08, FA, 0.04);
        wood(helix([s * 1.22, 1.92, 0.12], [s * 1.33, 1.3, 0.27], 0.12, 0.09, 0.07, -0.5, s * 2.2 + 1, 4), 'el' + k, 0.05, FA, 0.025);
        wood(P.sphere([s * 1.31, 1.6, 0.13], 0.12), 'el' + k, 0.05, FA, 0.03, 7);                                                         // 前臂樹瘤
        wood(P.cone([s * 1.25, 1.72, 0.12], [s * 1.48, 1.86, -0.1], 0.065, 0.045), 'el' + k, 0.04, [s, 0.4, -0.8], 0.012, 10);              // 斷掉的細枝
        // 手腕：一圈癒合的樹瘤，手腕轉動時跟手掌圓順地接起來
        wood(P.ellipsoid([s * 1.345, 1.29, 0.27], [0.165, 0.1, 0.15]), 'el' + k, 0.06, [0, 1, 0], 0.02, 8, 0.08);
        // 手掌：一團多節的木頭
        wood(P.ellipsoid([s * 1.36, 1.12, 0.31], [0.16, 0.19, 0.16]), 'ha' + k, 0.07, [0, 1, 0], 0.025, 7, 0.07);
        // 細枝手指（四根＋拇指），彎曲、末端尖細，有兩根分出小枝
        [
          [[1.28, 1.0, 0.41, 0.064], [1.23, 0.8, 0.52, 0.054], [1.22, 0.6, 0.56, 0.045], [1.26, 0.45, 0.52, 0.037]],
          [[1.36, 0.98, 0.37, 0.068], [1.38, 0.76, 0.45, 0.056], [1.43, 0.55, 0.47, 0.046], [1.49, 0.4, 0.41, 0.037]],
          [[1.44, 1.0, 0.31, 0.064], [1.52, 0.79, 0.35, 0.054], [1.6, 0.6, 0.33, 0.044], [1.67, 0.46, 0.25, 0.036]],
          [[1.46, 1.05, 0.22, 0.058], [1.58, 0.9, 0.18, 0.048], [1.69, 0.74, 0.12, 0.041], [1.75, 0.62, 0.04, 0.035]],
          [[1.23, 1.1, 0.42, 0.062], [1.13, 0.97, 0.52, 0.052], [1.08, 0.83, 0.6, 0.042], [1.09, 0.72, 0.64, 0.035]],
          [[1.41, 0.66, 0.47, 0.04], [1.33, 0.56, 0.6, 0.034]],
          [[1.59, 0.63, 0.33, 0.038], [1.71, 0.58, 0.42, 0.033]]
        ].forEach(function (f) {
          var pts = f.map(function (p) { return [s * p[0], p[1], p[2], p[3]]; });
          wood(P.chain(pts), 'ha' + k, 0.035, sub(pts[pts.length - 1], pts[0]), 0.01, 12);
          var e = pts[pts.length - 1], dd = nrm(sub(e, pts[pts.length - 2]));
          claws.push({ bone: 'ha' + k, p: [e[0] - dd[0] * 0.035, e[1] - dd[1] * 0.035, e[2] - dd[2] * 0.035], d: dd, len: pts.length > 2 ? 0.21 : 0.13, r: e[3] * 1.08 });
        });
      });

      // ---- 腿：三股扭在一起的樹根，腳掌散開成五條抓地的根 ----
      [-1, 1].forEach(function (s) {
        var k = s < 0 ? 'L' : 'R';
        wood(P.cone([s * 0.36, 1.42, 0], [s * 0.42, 0.78, 0.07], 0.27, 0.21), 'hip' + k, 0.12, [0, 1, 0], 0.035);
        for (var q = 0; q < 2; q++) wood(helix([s * 0.36, 1.45, 0], [s * 0.42, 0.8, 0.07], 0.16, 0.14, 0.115, 0.35 * s, q * Math.PI + 0.6, 3), 'hip' + k, 0.06, [0, 1, 0], 0.025);
        wood(P.sphere([s * 0.43, 0.82, 0.14], 0.2), 'kn' + k, 0.08, [0, 1, 0.3], 0.035, 6);                                                     // 膝蓋樹瘤
        wood(P.cone([s * 0.42, 0.78, 0.07], [s * 0.45, 0.28, 0.0], 0.21, 0.19), 'kn' + k, 0.1, [0, 1, 0], 0.035);
        for (q = 0; q < 2; q++) wood(helix([s * 0.42, 0.8, 0.07], [s * 0.45, 0.3, 0.0], 0.14, 0.12, 0.105, -0.3 * s, q * Math.PI + 1.6, 3), 'kn' + k, 0.05, [0, 1, 0], 0.022);
        wood(P.ellipsoid([s * 0.45, 0.24, 0.02], [0.25, 0.17, 0.26]), 'ft' + k, 0.1, [0, 1, 0], 0.03);
        // 腳根：往外、往下彎，根尖插進土裡
        [[-0.4, 0.66, 1], [0.35, 0.72, 1], [1.2, 0.6, 0.9], [-1.25, 0.42, 0.8], [2.7, 0.5, 0.85]].forEach(function (r, j) {
          var an = r[0], L = r[1], dx = s * Math.sin(an), dz = Math.cos(an), cx = s * 0.45, cz = 0.02;
          var pts = [[cx + dx * 0.1, 0.24, cz + dz * 0.1, 0.13 * r[2]], [cx + dx * L * 0.42, 0.16, cz + dz * L * 0.42, 0.095 * r[2]],
            [cx + dx * L * 0.75, 0.06, cz + dz * L * 0.75, 0.065 * r[2]], [cx + dx * L, -0.04, cz + dz * L, 0.04]];
          pts[1][0] += Math.sin(j * 2.3) * 0.04; pts[2][2] += Math.cos(j * 1.7) * 0.04;
          wood(P.chain(pts), 'ft' + k, 0.06, [dx, -0.3, dz], 0.018, 8);
        });
      });

      M.build();
      moss(M.geometry);
      // 橡葉與松蘿：另外產生一份蒙皮幾何（雙面、會隨風輕擺），掛在同一副骨架上
      (M.sheets = M.sheets || []).push({ geometry: foliage(M, clumps), material: null });
      // 尖刺、枝角、利爪、獠牙：另一份蒙皮幾何，沿用身體的樹皮材質
      M.sheets.push({ geometry: thorns(M, claws), material: null });
      def.model = M;
    },

    spawn: function () {
      var leaf = SG.cmat.make({ detA: 'flat', detB: 'flat', side: THREE.DoubleSide, wave: [2.7, 4.2, 0.03, 3.2], rim: [0.05, 0.10, 0.05, 2.5] });
      // 第二份薄片（尖刺）沒有指定材質 → 用身體的樹皮材質。輪廓光帶一點病態的綠，焦黑的身體在夜裡才看得出輪廓
      return kit.instance(def.model, { detA: 'bark', detB: 'rock', scaleA: 1.5, scaleB: 3.0, bumpA: 0.035, bumpB: 0.012, rim: [0.11, 0.17, 0.10, 2.8] }, [leaf]);
    },

    /* 砸地的瞬間：鏡頭輕震，手邊竄出幾根小魔藤（擊殺時的大場面在 shows.js） */
    onAct: function (m) {
      m.data.slamT = m.t;
      if (!SG.game || m.showcase) return;
      SG.game.shake = Math.max(SG.game.shake, 0.35);
      if (SG.shows && SG.shows.rootBurst && m.inst) {
        var a = kit.anchor(def, m.inst, 'handL'), b = kit.anchor(def, m.inst, 'handR');
        SG.shows.rootBurst((a.x + b.x) / 2, (a.z + b.z) / 2, 0.8 * m.size);
      }
    },

    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, ph = m.ph, s = Math.sin(ph), c = Math.cos(ph), t = m.t, sd = m.seed * 10;
      var go = m.moveK === undefined ? 1 : m.moveK;
      // 嘎吱作響：低頻的不規則晃動
      var cr1 = N3(t * 0.8, sd, 0.5) * 0.03, cr2 = N3(t * 1.1, sd + 3, 1.5) * 0.025;
      // 腿：步幅不大、膝蓋稍彎；抬腳時腳根往下垂
      B.hipL.rotation.x = -0.3 * s * go; B.hipR.rotation.x = 0.3 * s * go;
      B.knL.rotation.x = Math.max(0, Math.sin(ph + 1.25)) * 0.55 * go + 0.04;
      B.knR.rotation.x = Math.max(0, Math.sin(ph + 1.25 + Math.PI)) * 0.55 * go + 0.04;
      B.ftL.rotation.x = -B.knL.rotation.x * 0.55 + 0.15 * s * go;
      B.ftR.rotation.x = -B.knR.rotation.x * 0.55 - 0.15 * s * go;
      // 身體：重心左右大幅轉移、每一步往下沉，上半身慢半拍
      B.root.position.y = -0.07 * Math.abs(c) * go;
      B.pelvis.rotation.z = 0.07 * s * go; B.pelvis.rotation.y = 0.07 * s * go;
      B.spine.rotation.z = -0.03 * Math.sin(ph - 0.5) * go + cr1; B.spine.rotation.x = 0.05 + 0.015 * Math.sin(t * 0.9);
      B.chest.rotation.z = -0.04 * Math.sin(ph - 0.9) * go + cr2; B.chest.rotation.y = -0.07 * s * go;
      B.head.rotation.y = 0.22 * Math.sin(t * 0.27 + sd) + cr1; B.head.rotation.x = -0.04 + 0.03 * Math.abs(c) * go;
      // 手臂：沉重的鐘擺，比腿慢半拍；前臂再慢一拍（上臂擺到頭、開始往回時，前臂還在往前甩 → 手肘一彎一伸），
      // 手腕又再慢一拍；平常也不是死死垂著：隨呼吸微微屈伸，加一點不規則的抖動
      var sa = Math.sin(ph - 0.7), fl = Math.sin(ph - 1.3), wl = Math.sin(ph - 1.9), brth = Math.sin(t * 0.9 + sd);
      B.shL.rotation.x = 0.26 * sa * go; B.shR.rotation.x = -0.26 * sa * go;
      B.shL.rotation.z = -0.06 + cr2 - 0.03 * Math.max(0, -sa) * go; B.shR.rotation.z = 0.06 + cr1 + 0.03 * Math.max(0, sa) * go;
      B.elL.rotation.x = -0.28 - 0.24 * (0.5 - 0.5 * fl) * go - 0.03 * brth + N3(t * 0.9, sd + 7, 0.3) * 0.05;
      B.elR.rotation.x = -0.28 - 0.24 * (0.5 + 0.5 * fl) * go - 0.03 * brth + N3(t * 0.9, sd + 9, 0.7) * 0.05;
      B.elL.rotation.y = -0.07 * fl * go; B.elR.rotation.y = -0.07 * fl * go;
      B.haL.rotation.x = -0.1 - 0.16 * (0.5 - 0.5 * wl) * go + N3(t * 1.3, sd + 13, 0) * 0.06;
      B.haR.rotation.x = -0.1 - 0.16 * (0.5 + 0.5 * wl) * go + N3(t * 1.3, sd + 15, 0) * 0.06;
      B.haL.rotation.z = 0.05 * wl * go; B.haR.rotation.z = 0.05 * wl * go;
      // 樹冠：跟著身體的晃動甩動（二次運動），平常隨風微擺
      var wv = Math.sin(t * 0.7 + sd);
      B.crown.rotation.z = 0.04 * Math.sin(ph - 1.6) * go + 0.015 * wv; B.crown.rotation.x = 0.03 * Math.abs(Math.sin(ph - 1.4)) * go;
      B.twL.rotation.z = 0.05 * Math.sin(t * 1.3 + sd + 1) + 0.04 * Math.sin(ph - 2.0) * go;
      B.twR.rotation.z = 0.05 * Math.sin(t * 1.2 + sd + 2) + 0.04 * Math.sin(ph - 2.2) * go;
      B.twB.rotation.x = 0.05 * Math.sin(t * 1.1 + sd + 3) + 0.03 * Math.abs(c) * go;
      B.brL.rotation.z = 0.06 * Math.sin(t * 1.5 + sd + 4) + 0.05 * Math.sin(ph - 1.8) * go;
      B.brR.rotation.z = 0.06 * Math.sin(t * 1.4 + sd + 5) + 0.05 * Math.sin(ph - 1.9) * go;

      // 特殊動作：仰身舉起雙臂 → 猛力砸進地面 → 停住 → 慢慢恢復（actT 0..1）
      // 手肘：舉臂時越彎越深（蓄力），往下砸時先維持彎著、到最後一刻才像鞭子一樣甩直（還稍微過頭），砸中後再回彈一點
      var up = 0, dn = 0, k = 0;
      if (m.act === 1) {
        k = m.actT;
        up = SG.smooth(0.02, 0.45, k) * (1 - SG.smooth(0.47, 0.6, k));
        dn = SG.smooth(0.47, 0.6, k) * (1 - SG.smooth(0.78, 1.0, k));
        var shake = dn * (1 - SG.smooth(0.6, 0.75, k)) * Math.sin(t * 60) * 0.02;
        var hold = SG.smooth(0.02, 0.42, k), whip = SG.smooth(0.52, 0.6, k), setl = SG.smooth(0.6, 0.7, k), rec = SG.smooth(0.78, 1.0, k);
        ['L', 'R'].forEach(function (q, i) {
          var sg = i ? 1 : -1, el = B['el' + q].rotation.x;
          B['sh' + q].rotation.x = SG.lerp(SG.lerp(B['sh' + q].rotation.x, -2.75, up), -1.15, dn);
          B['sh' + q].rotation.z = sg * SG.lerp(SG.lerp(0.06, 0.32, up), 0.12, dn);
          var ea = SG.lerp(SG.lerp(el, -1.05, hold), 0.1, whip);
          B['el' + q].rotation.x = SG.lerp(SG.lerp(ea, -0.08, setl), el, rec);
          B['el' + q].rotation.y *= 1 - hold * (1 - rec);
          B['ha' + q].rotation.x = SG.lerp(SG.lerp(B['ha' + q].rotation.x, 0.42, up), 0.25, dn) - 0.3 * whip * (1 - setl);
          B['hip' + q].rotation.x = SG.lerp(B['hip' + q].rotation.x, -0.38, dn);
          B['kn' + q].rotation.x = SG.lerp(B['kn' + q].rotation.x, 0.72, dn) + 0.12 * up;
          B['ft' + q].rotation.x = SG.lerp(B['ft' + q].rotation.x, -0.34, dn) - 0.06 * up;
        });
        B.root.position.y -= 0.2 * dn + 0.03 * up;
        B.spine.rotation.x += -0.24 * up + 0.62 * dn + shake;
        B.chest.rotation.x += -0.14 * up + 0.42 * dn;
        B.head.rotation.x += -0.22 * up - 0.12 * dn;
        B.crown.rotation.x += 0.12 * up - 0.18 * dn;
        B.twL.rotation.z -= 0.1 * dn; B.twR.rotation.z += 0.1 * dn;
      }
      // 受擊：上半身往後一晃
      if (m.kick > 0) { B.spine.rotation.x -= 0.1 * m.kick; B.chest.rotation.x -= 0.06 * m.kick; B.crown.rotation.x -= 0.1 * m.kick; }
      // 死亡：像被砍倒的樹一樣往前（偏一側）倒下，越倒越快
      if (m.dieK > 0) {
        var d = SG.smooth(0, 1, m.dieK), f = SG.smooth(0, 0.8, m.dieK), side = m.seed < 0.5 ? -1 : 1;
        f *= f;                                   // 先慢後快（溶解在 0.22 之後開始，倒下要趕在消失之前）
        B.root.rotation.x = 1.35 * f; B.root.rotation.z = side * 0.4 * f;
        B.root.position.y -= 0.15 * f;
        B.knL.rotation.x += 0.35 * SG.smooth(0, 0.4, m.dieK); B.knR.rotation.x += 0.2 * SG.smooth(0, 0.4, m.dieK);
        B.spine.rotation.x -= 0.15 * Math.sin(d * Math.PI);
        B.shL.rotation.x -= 0.9 * d; B.shR.rotation.x -= 0.7 * d; B.shL.rotation.z -= 0.3 * d; B.shR.rotation.z += 0.3 * d;
        B.head.rotation.x -= 0.25 * d;
        B.crown.rotation.x -= 0.25 * f;
      }

      face(inst, m, dt, up, k, m.act === 1);
      // 手肘：彎曲角度一半給關節輔助骨、一半給前臂 → 關節那團木頭只轉一半，彎起來是圓的
      ['L', 'R'].forEach(function (q) {
        var el = B['el' + q].rotation, em = B['em' + q].rotation;
        em.set(el.x * 0.5, el.y * 0.5, el.z * 0.5); el.set(el.x * 0.5, el.y * 0.5, el.z * 0.5);
      });
    }
  });

  /* ====================================================================
   * 臉的表情：下巴隨呼吸開合、眉骨的小抽動；砸地蓄力時瞇眼（眼洞上方的樹皮脊往下壓）、皺眉、張嘴怒吼，砸中的瞬間咬緊；
   * 受擊時挑眉（光縫睜大）；死亡時下巴垂開。狀態存在 m.data.face（每隻各自一份）
   * ==================================================================== */
  function face(inst, m, dt, up, k, act) {
    var B = inst.bones, t = m.t, sd = m.seed * 10, D = m.data || (m.data = {}), F = D.face, R = Math.random;
    var h = Math.min(Math.max(dt || 0.016, 0), 0.1);
    if (!F) F = D.face = { twT: 1 + R() * 2, tw: 0, twS: 1 };
    var kick = m.kick > 0 ? m.kick : 0, die = m.dieK > 0 ? m.dieK : 0;
    var squint = act ? SG.smooth(0.05, 0.3, k) * (1 - SG.smooth(0.5, 0.58, k)) : 0;      // 蓄力時瞇眼
    var furrow = act ? SG.smooth(0.03, 0.3, k) * (1 - SG.smooth(0.75, 1.0, k)) : 0;     // 整個動作都皺著眉

    // 下巴：隨呼吸微微開合；蓄力時張大怒吼、砸中的瞬間咬緊，之後吐一口氣；受擊時被震開；死亡時垂下
    var jaw = 0.03 + 0.025 * (0.5 + 0.5 * Math.sin(t * 1.1 + sd)) + 0.012 * N3(t * 2.3, sd + 11, 0);
    if (act) {
      var roar = SG.smooth(0.12, 0.4, k) * (1 - SG.smooth(0.52, 0.57, k));
      jaw = SG.lerp(jaw, 0.26, roar) * (1 - 0.8 * SG.smooth(0.55, 0.6, k) * (1 - SG.smooth(0.64, 0.72, k)));
      jaw += 0.07 * SG.smooth(0.66, 0.74, k) * (1 - SG.smooth(0.82, 0.97, k));
    }
    jaw += 0.12 * kick;
    jaw = SG.lerp(jaw, 0.3, SG.smooth(0.1, 0.5, die));
    B.jaw.rotation.x = jaw; B.jaw.rotation.z = 0.025 * N3(t * 0.7, sd + 17, 0);

    // 眉骨：皺眉（內端往下壓、外端揚起）、受擊時挑眉，偶爾單邊抽動一下
    F.twT -= h;
    if (F.twT <= 0) { F.twT = 1.5 + R() * 3.5; F.tw = 1; F.twS = R() < 0.5 ? -1 : 1; }
    F.tw = Math.max(0, F.tw - h * 3.5);
    var tw = Math.sin(F.tw * Math.PI) * 0.07, slow = 0.03 * Math.sin(t * 0.6 + sd);
    B.browL.rotation.z = -0.17 * furrow + 0.1 * kick - slow + (F.twS < 0 ? -tw : 0);
    B.browR.rotation.z = 0.17 * furrow - 0.1 * kick - slow * 0.6 + (F.twS > 0 ? tw : 0);
    var by = -0.014 * furrow - 0.012 * squint + 0.016 * kick;
    B.browL.position.y += by; B.browR.position.y += by;
    B.browL.rotation.x = B.browR.rotation.x = 0.1 * squint;
  }

  /* 青苔（雕好之後再上）：用真正的頂點法線與環境遮蔽，朝上的面與縫隙長出一塊塊暗沉的苔（枯樹，只剩薄薄一層），
   * 青苔處改用細節貼圖 B（毛絨的質感）並加一點布料柔光 */
  function moss(geo) {
    var p = geo.attributes.position.array, n = geo.attributes.normal.array, c = geo.attributes.color.array;
    var am = geo.attributes.aM.array, ad = geo.attributes.aD.array, tmp = [0, 0, 0];
    for (var v = 0, nv = p.length / 3; v < nv; v++) {
      if (ad[v * 4] < 0.5 || am[v * 4 + 2] > 0.01) continue;      // 只長在樹皮上（細節貼圖 A = 樹皮），避開發光的眼睛
      var x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      var n1 = N3(x * 1.6 + 5, y * 1.6, z * 1.6), n2 = N3(x * 6 + 9, y * 6, z * 6);
      var k = sm(0.55, 0.9, n[v * 3 + 1] + n1 * 0.45 + n2 * 0.2) * sm(0.25, 0.9, y) * 0.85;
      k = Math.max(k, sm(0.55, 0.28, ad[v * 4 + 3] + n2 * 0.18 + n1 * 0.1) * 0.55);
      if (k <= 0.01) continue;
      mix3(C_MOSS, C_MOSS2, sm(-0.5, 0.5, n2 + n1 * 0.4), tmp);
      c[v * 3] += (tmp[0] - c[v * 3]) * k; c[v * 3 + 1] += (tmp[1] - c[v * 3 + 1]) * k; c[v * 3 + 2] += (tmp[2] - c[v * 3 + 2]) * k;
      ad[v * 4] *= 1 - k; ad[v * 4 + 1] = k;
      am[v * 4] += (1 - am[v * 4]) * k; am[v * 4 + 3] = Math.max(am[v * 4 + 3], 0.5 * k);
    }
  }

  /* ====================================================================
   * 橡葉片與松蘿：一般的三角形網格（不是距離場），每片葉子 12 個三角形、有裂片與中脈的摺痕。
   * 屬性格式與雕塑網格相同（color / aM / aD / 蒙皮），所以能直接用怪物材質（雙面＋風擺）。
   * ==================================================================== */
  function foliage(M, clumps) {
    var pos = [], nor = [], col = [], am = [], ad = [], si = [], sw = [], idx = [];
    var R = SG.rng(4242);
    // 葉子：大多是深綠，夾著較亮的黃綠與一些乾掉的鏽紅
    var green = SG.lin(0x3b5c20), green2 = SG.lin(0x5f7430), dark = SG.lin(0x1b2c10), rust = SG.lin(0x7c3c1a);
    var usnea = SG.lin(0x78826a), usnea2 = SG.lin(0x3d4632);
    function V(p, n, c, ao, bi, rough, sheen) {
      pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(c[0], c[1], c[2]);
      am.push(rough, 0, 0, sheen); ad.push(0, 0, 0, ao); si.push(bi, 0, 0, 0); sw.push(1, 0, 0, 0);
      return pos.length / 3 - 1;
    }
    // 葉形（葉片座標：x = 橫向（以半寬為單位）、y = 從葉柄到葉尖 0..1）：橡葉的圓裂片
    var OUT = [[0.42, 0.14], [0.36, 0.3], [0.86, 0.44], [0.5, 0.58], [0.8, 0.72], [0.4, 0.86]];
    clumps.forEach(function (q) {
      var bi = M.boneIdx[q.bone];
      for (var i = 0; i < q.n; i++) {
        var th = R() * TAU, cz = R() * 1.7 - 0.7, sz = Math.sqrt(1 - cz * cz);
        var dir = nrm([sz * Math.cos(th), cz, sz * Math.sin(th)]);
        var rr = q.r * (0.72 + R() * 0.38);
        var p = [q.c[0] + dir[0] * rr * q.s[0], q.c[1] + dir[1] * rr * q.s[1], q.c[2] + dir[2] * rr * q.s[2]];
        var n = nrm([dir[0] + (R() - 0.5) * 0.9, dir[1] + 0.6 + (R() - 0.5) * 0.9, dir[2] + (R() - 0.5) * 0.9]);
        var tg = [dir[0] + (R() - 0.5) * 1.2, dir[1] - 0.5 + (R() - 0.5) * 0.8, dir[2] + (R() - 0.5) * 1.2];
        var dn = tg[0] * n[0] + tg[1] * n[1] + tg[2] * n[2];
        tg = nrm([tg[0] - n[0] * dn, tg[1] - n[1] * dn, tg[2] - n[2] * dn]);
        var sd = cross(n, tg), L = 0.2 * (0.75 + R() * 0.5), W = L * 0.36;
        // 葉柄從殼內往外長：葉片基部往中心收一點
        p = [p[0] - tg[0] * L * 0.35, p[1] - tg[1] * L * 0.35, p[2] - tg[2] * L * 0.35];
        var c = [0, 0, 0], k = R();
        mix3(dark, green, Math.min(1, k * 1.4), c);
        if (k > 0.75) mix3(c, green2, (k - 0.75) * 3, c);
        if (R() < 0.2) mix3(c, rust, 0.8, c);
        var ao = 0.35 + 0.65 * sm(0.55, 1.05, rr / q.r) * (0.6 + 0.4 * sm(-0.6, 0.6, dir[1]));
        var lp = function (x, y, lift) {
          return [p[0] + sd[0] * x * W + tg[0] * y * L + n[0] * lift, p[1] + sd[1] * x * W + tg[1] * y * L + n[1] * lift, p[2] + sd[2] * x * W + tg[2] * y * L + n[2] * lift];
        };
        var m0 = V(lp(0, 0, 0), n, c, ao * 0.85, bi, 0.85, 0.08);
        var m1 = V(lp(0, 0.45, -L * 0.04), n, c, ao, bi, 0.85, 0.08);
        var m2 = V(lp(0, 1, 0), n, c, ao, bi, 0.85, 0.08);
        [-1, 1].forEach(function (sg) {
          var nn = nrm([n[0] + sd[0] * sg * 0.35, n[1] + sd[1] * sg * 0.35, n[2] + sd[2] * sg * 0.35]);
          var ring = [m0];
          OUT.forEach(function (o) { ring.push(V(lp(sg * o[0], o[1], L * 0.03), nn, c, ao, bi, 0.85, 0.08)); });
          ring.push(m2);
          for (var j = 0; j < ring.length - 1; j++) { if (sg > 0) idx.push(m1, ring[j], ring[j + 1]); else idx.push(m1, ring[j + 1], ring[j]); }
        });
      }
    });
    // 松蘿：從下巴、眉骨、手臂與枝條垂下的枯灰色細絲（兩片交叉的細帶）
    var STR = [
      ['jaw', [-0.12, 2.48, 0.49], 0.5], ['jaw', [0.1, 2.46, 0.49], 0.62], ['jaw', [0.0, 2.44, 0.46], 0.4],
      ['head', [0.32, 2.98, 0.46], 0.3], ['head', [-0.32, 2.98, 0.46], 0.26],
      ['elL', [-1.28, 1.75, 0.2], 0.45], ['shL', [-1.02, 2.55, 0.12], 0.35], ['elR', [1.29, 1.78, 0.22], 0.4], ['shR', [1.04, 2.5, 0.1], 0.5],
      ['brL', [-1.04, 3.34, -0.26], 0.45], ['brR', [1.02, 3.26, -0.24], 0.38], ['twR', [0.7, 3.84, 0.12], 0.35], ['twL', [-0.8, 3.8, 0.02], 0.32], ['chest', [-0.56, 3.0, 0.32], 0.3]
    ];
    STR.forEach(function (st, j) {
      var bi = M.boneIdx[st[0]], a = st[1], L = st[2], S = 6;
      for (var x = 0; x < 2; x++) {
        var an = j * 1.3 + x * Math.PI / 2, sx = Math.cos(an), sz = Math.sin(an), base = pos.length / 3;
        var nn = [-sz, 0, sx];
        for (var r = 0; r <= S; r++) {
          var t = r / S, hw = 0.035 * (1 - 0.75 * t), wig = Math.sin(t * 5 + j) * 0.03 * t;
          var cc = [a[0] + wig * sz + Math.sin(j * 2.1) * 0.04 * t * t, a[1] - L * t, a[2] + wig * sx + Math.cos(j * 1.7) * 0.04 * t * t];
          var c2 = mix3(usnea2, usnea, 0.3 + 0.7 * t, [0, 0, 0]), ao = 0.55 + 0.45 * t;
          V([cc[0] - sx * hw, cc[1], cc[2] - sz * hw], nn, c2, ao, bi, 0.9, 0.6);
          V([cc[0] + sx * hw, cc[1], cc[2] + sz * hw], nn, c2, ao, bi, 0.9, 0.6);
        }
        for (r = 0; r < S; r++) { var b0 = base + r * 2; idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2); }
      }
    });
    return toGeo(pos, nor, col, am, ad, si, sw, idx);
  }
  function toGeo(pos, nor, col, am, ad, si, sw, idx) {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('aM', new THREE.Float32BufferAttribute(am, 4));
    geo.setAttribute('aD', new THREE.Float32BufferAttribute(ad, 4));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  }

  /* ====================================================================
   * 尖刺、枝角、利爪與獠牙：這些尖銳的東西比雕塑的格點還細，直接用三角形做 ——
   * 每根是一支稍微彎曲的圓錐（6 邊 × 4 段），屬性格式與雕塑網格相同，掛在同一副骨架上。
   * 用的是身體的樹皮材質（單面），所以三角形的繞向要朝外。
   * ==================================================================== */
  function thorns(M, claws) {
    var pos = [], nor = [], col = [], am = [], ad = [], si = [], sw = [], idx = [];
    var SIDES = 6, SEG = 4;
    var cBase = C_PLATE2, cTip = SG.lin(0x8a745c), cClaw = SG.lin(0x1e150e), cFang = SG.lin(0x7d745c), cFangTip = SG.lin(0xbdb393);
    /* bone = 掛在哪根骨頭、base = 基部中心、dir = 方向、len = 長度、r0 = 基部半徑、bend = 尖端偏移（讓它彎起來）、
     * c0 → c1 = 基部到尖端的顏色、det = 樹皮細節貼圖的權重（獠牙、爪子是光滑的，給 0） */
    function spike(bone, base, dir, len, r0, bend, c0, c1, rough, det) {
      var bi = M.boneIdx[bone], d = nrm(dir), u = nrm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(d, u);
      var b0 = pos.length / 3, c = [0, 0, 0], i, j;
      bend = bend || [0, 0, 0];
      for (i = 0; i <= SEG; i++) {
        var t = i / SEG, r = r0 * Math.pow(1 - t, 0.85), b2 = t * t;
        var cx = base[0] + d[0] * len * t + bend[0] * b2, cy = base[1] + d[1] * len * t + bend[1] * b2, cz = base[2] + d[2] * len * t + bend[2] * b2;
        mix3(c0, c1, t, c);
        for (j = 0; j < SIDES; j++) {
          var an = j / SIDES * TAU, ca = Math.cos(an), sa = Math.sin(an);
          var nx = u[0] * ca + w[0] * sa, ny = u[1] * ca + w[1] * sa, nz = u[2] * ca + w[2] * sa;
          var n = nrm([nx + d[0] * 0.25, ny + d[1] * 0.25, nz + d[2] * 0.25]);     // 法線往外，再往尖端斜一點
          pos.push(cx + nx * r, cy + ny * r, cz + nz * r); nor.push(n[0], n[1], n[2]); col.push(c[0], c[1], c[2]);
          am.push(rough, 0, 0, 0); ad.push(det, 0, det, 0.5 + 0.5 * t); si.push(bi, 0, 0, 0); sw.push(1, 0, 0, 0);
        }
      }
      for (i = 0; i < SEG; i++) for (j = 0; j < SIDES; j++) {
        var a = b0 + i * SIDES + j, b = b0 + i * SIDES + (j + 1) % SIDES;
        idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    }
    function horn(bone, base, dir, len, r0, bend) { spike(bone, base, dir, len, r0, bend, cBase, cTip, 0.85, 0.7); }

    // 枝角：樹冠每根枝條的末端，往上、往內彎，像張開的爪子
    horn('twL', [-0.97, 3.85, 0.06], [-0.5, 0.85, 0.05], 0.66, 0.062, [0.2, 0.08, 0.0]);
    horn('twL', [-0.86, 3.85, 0.03], [-0.75, 0.45, 0.35], 0.34, 0.04, [0.0, 0.1, -0.06]);
    horn('twL', [-0.65, 3.9, -0.11], [-0.12, 1, -0.25], 0.5, 0.048, [0.1, 0.0, 0.08]);
    horn('twR', [0.91, 3.91, 0.19], [0.5, 0.85, 0.12], 0.7, 0.06, [-0.2, 0.08, 0.0]);
    horn('twR', [0.8, 3.89, 0.15], [0.7, 0.5, 0.4], 0.32, 0.038, [0.0, 0.1, -0.06]);
    horn('twR', [0.73, 3.81, -0.07], [0.3, 0.9, -0.35], 0.46, 0.046, [-0.1, 0.0, 0.08]);
    horn('twB', [-0.09, 3.92, -0.74], [-0.12, 0.8, -0.6], 0.64, 0.058, [0.02, 0.12, 0.2]);
    horn('twB', [0.17, 3.89, -0.55], [0.35, 0.9, -0.2], 0.44, 0.045, [-0.08, 0.0, 0.08]);
    horn('crown', [0.1, 3.82, 0.02], [0.06, 1, 0.12], 0.6, 0.055, [-0.04, 0.0, -0.1]);
    horn('brL', [-1.17, 3.46, -0.2], [-0.8, 0.58, 0.05], 0.58, 0.058, [0.12, 0.2, 0.0]);
    horn('brL', [-1.04, 3.36, -0.26], [-0.5, 0.3, -0.8], 0.3, 0.04, [0.0, 0.08, 0.05]);
    horn('brR', [1.11, 3.36, -0.2], [0.8, 0.58, 0.05], 0.54, 0.054, [-0.12, 0.2, 0.0]);
    horn('brR', [1.02, 3.28, -0.24], [0.5, 0.3, -0.8], 0.28, 0.038, [0.0, 0.08, 0.05]);
    // 肩膀的大樹瘤上、手肘與前臂外側的尖刺
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      horn('sh' + k, [s * 0.93, 3.18, 0.0], [s * 0.45, 1, 0.1], 0.42, 0.062, [s * 0.08, -0.04, 0.0]);
      horn('sh' + k, [s * 1.07, 3.05, -0.12], [s * 0.9, 0.55, -0.3], 0.36, 0.055, [0.0, 0.08, 0.0]);
      horn('sh' + k, [s * 0.78, 3.2, -0.2], [s * 0.1, 1, -0.55], 0.36, 0.055, [0.0, -0.02, 0.08]);
      horn('sh' + k, [s * 1.0, 3.1, 0.2], [s * 0.7, 0.7, 0.55], 0.26, 0.045, [0.0, 0.06, 0.0]);
      horn('em' + k, [s * 1.33, 2.1, -0.04], [s * 0.7, 0.4, -0.65], 0.4, 0.058, [0.0, 0.1, 0.06]);
      horn('el' + k, [s * 1.4, 1.62, 0.08], [s * 0.9, 0.25, -0.4], 0.26, 0.04, [0.0, 0.06, 0.0]);
    });
    // 背脊上的一排尖刺
    horn('chest', [0.0, 2.92, -0.46], [0.0, 0.6, -0.8], 0.46, 0.065, [0.0, 0.1, 0.06]);
    horn('chest', [-0.26, 2.52, -0.5], [-0.35, 0.4, -0.85], 0.38, 0.058, [0.0, 0.1, 0.04]);
    horn('chest', [0.28, 2.62, -0.48], [0.4, 0.45, -0.8], 0.34, 0.052, [0.0, 0.1, 0.04]);
    horn('spine', [0.2, 2.18, -0.52], [0.25, 0.35, -0.9], 0.36, 0.055, [0.0, 0.1, 0.03]);
    horn('spine', [-0.08, 1.85, -0.52], [-0.1, 0.3, -0.95], 0.3, 0.05, [0.0, 0.08, 0.03]);
    // 指尖的利爪：順著手指最後一節的方向，稍微往掌心勾
    claws.forEach(function (q) { spike(q.bone, q.p, q.d, q.len, q.r, [0, -0.015, 0.05], cBase, cClaw, 0.5, 0.25); });
    // 獠牙：上下兩排參差不齊的木刺，顏色比樹皮淺，襯著喉嚨的光
    [[-0.17, 0.075, -0.3], [-0.095, 0.12, 0.15], [-0.02, 0.085, -0.1], [0.055, 0.135, 0.2], [0.12, 0.07, -0.15], [0.175, 0.09, 0.25]].forEach(function (q) {
      var x = q[0];
      spike('head', [x, 2.905 - x * x * 1.7, 0.565 - x * x * 1.6], [x * 0.25 + q[2] * 0.3, -1, 0.1], q[1], 0.024, [0, 0, 0.012], cFang, cFangTip, 0.6, 0);
    });
    [[-0.135, 0.06, 0.2], [-0.055, 0.1, -0.2], [0.02, 0.065, 0.1], [0.09, 0.105, -0.1], [0.15, 0.055, -0.25]].forEach(function (q) {
      var x = q[0];
      spike('jaw', [x, 2.66 + x * x * 1.5, 0.55 - x * x * 1.6], [x * 0.2 + q[2] * 0.3, 1, 0.08], q[1], 0.022, [0, 0, 0.01], cFang, cFangTip, 0.6, 0);
    });
    return toGeo(pos, nor, col, am, ad, si, sw, idx);
  }
})();
