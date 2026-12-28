/* 灰林鴞（寫實的褐色型灰林鴞，體長約 0.4 公尺、翼展約 1 公尺）：圓圓的大頭沒有耳羽，
 * 淺灰褐的顏盤外圈一道深色邊、一雙深黑的大眼睛、短而下彎的鉤嘴；全身褐色帶深色縱紋與淺色斑點，腹面淺黃褐有縱紋。
 * 翅膀寬而圓，外側初級飛羽末端分開成指狀，飛羽上有深淺相間的橫斑；腳爪抓著一卷用紅繩綁好的羊皮紙信（送信的貓頭鷹）。
 * 飛行：緩慢有力的拍翅（下拍快、上拍慢），不時張開雙翼滑翔；頭部保持穩定，偶爾轉過來盯著鏡頭。
 * 死亡：翅膀收起、翻滾著掉到地上。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, TAU = Math.PI * 2;

  function mix3(a, b, k, out) { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; }
  var sm = function (a, b, x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
  var fract = function (x) { return x - Math.floor(x); };

  // 羽色（線性）
  var C = {
    rufous: SG.lin(0x87653f), dark: SG.lin(0x3c2a1c), mid: SG.lin(0x6a5038), grey: SG.lin(0x958670), pale: SG.lin(0xd9c7a4),
    buff: SG.lin(0xc6a57a), buffL: SG.lin(0xdcc6a0), streak: SG.lin(0x4a301c), disc: SG.lin(0xcdbea4), rim: SG.lin(0x3a281b),
    brow: SG.lin(0xe6dcc6), under: SG.lin(0xd8c4a0), quill: SG.lin(0x86643f), quillG: SG.lin(0x8c7659)
  };

  /* 骨架（主體與細部模型共用同一份，蒙皮索引才對得上） */
  function bones(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('body', 'root', [0, 0.3, 0])
      .bone('neck', 'body', [0, 0.345, 0.075])
      .bone('head', 'neck', [0, 0.372, 0.105])
      .bone('tail', 'body', [0, 0.293, -0.11])
      .bone('legs', 'body', [0, 0.255, -0.035]);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      M.bone('sh' + k, 'body', [s * 0.038, 0.335, 0.01])
        .bone('el' + k, 'sh' + k, [s * 0.13, 0.338, -0.005])
        .bone('wr' + k, 'el' + k, [s * 0.255, 0.342, 0.018])
        .bone('tp' + k, 'wr' + k, [s * 0.345, 0.343, -0.002]);
    });
    return M;
  }

  var def = kit.define('owl', {
    height: 0.5,
    hit: [['body', 0.17, [0, 0.0, 0.0]], ['head', 0.09, [0, 0.015, 0.015]], ['wrL', 0.12, [-0.04, 0, -0.07]], ['wrR', 0.12, [0.04, 0, -0.07]]],
    stride: 1.0,
    mass: 0.6,
    margin: 2.0,
    faceCam: 0.9,                                 // 多轉向鏡頭一點：看得到臉，翅膀也比較不會側對鏡頭
    dieDur: 1.3,
    /* 掛點：信卷、頭（兩眼中間） */
    anchors: { scroll: ['legs', [0, -0.075, -0.017]], eyes: ['head', [0, 0.012, 0.075]] },

    build: function () {
      var M = bones(new SG.SDF.Model({ cell: 0.0105, soft: 0.014, matSoft: 0.005, aoScale: 0.035, aoAmt: 0.9, dispMax: 0.004 }));
      M.mat('plume', { color: C.rufous, rough: 0.86, det: 1, amt: 0.45, sheen: 0.35 })
        .mat('wingf', { color: C.rufous, rough: 0.82, det: 1, amt: 0.22, sheen: 0.3 })
        .mat('face', { color: C.disc, rough: 0.9, det: 1, amt: 0.3, sheen: 0.45 });

      /* 身體羽色：背面紅褐帶深色縱紋與淺色斑點；腹面淺黃褐、深色縱紋＋細橫斑 */
      function bodyCol(x, y, z, out) {
        var n1 = N3(x * 22, y * 22, z * 22), n2 = N3(x * 60 + 5, y * 18, z * 60), n3 = N3(x * 45 + 9, y * 45, z * 45);
        var under = sm(0.012, -0.02, y - 0.3 - z * 0.35 + n1 * 0.008);          // 腹面
        mix3(C.rufous, C.mid, sm(-0.4, 0.6, n1), out);
        mix3(out, C.grey, sm(0.2, 0.8, n3) * 0.35, out);
        mix3(out, C.dark, sm(0.35, 0.65, n2) * 0.8, out);                         // 背上的深色縱紋
        var sp = sm(0.62, 0.78, n3) * sm(0.025, 0.05, Math.abs(x)) * (1 - under);  // 肩羽上的淺色斑點
        mix3(out, C.pale, sp, out);
        if (under > 0) {
          var u = [0, 0, 0];
          mix3(C.buff, C.buffL, sm(-0.5, 0.5, n1), u);
          mix3(u, C.streak, sm(0.4, 0.62, N3(x * 75 + 2, y * 10, z * 20)) * 0.85, u);   // 縱紋
          mix3(u, C.mid, (0.5 + 0.5 * Math.sin(y * 330 + n1 * 3)) * 0.18, u);           // 細橫斑
          mix3(out, u, under, out);
        }
      }
      /* 頭：頭頂與後頸同背面；前方是顏盤（淺灰褐、外圈深色）、眼睛上方淺色的眉斑、眼周一圈深色 */
      var HC = [0, 0.38, 0.16];
      function headCol(x, y, z, out) {
        bodyCol(x, y + 0.02, z, out);
        var dx = x - HC[0], dy = (y - HC[1]) * 1.12, r = Math.sqrt(dx * dx + dy * dy), front = sm(0.115, 0.15, z);
        var n = N3(x * 80, y * 80, z * 80);
        var dc = [0, 0, 0];
        mix3(C.disc, C.grey, 0.25 + 0.25 * Math.sin(r * 420 + n * 2), dc);           // 顏盤上一圈圈的細紋
        mix3(out, dc, front * sm(0.052, 0.044, r), out);
        mix3(out, C.rim, front * sm(0.04, 0.05, r) * sm(0.062, 0.054, r) * 0.9, out); // 顏盤外緣的深色邊
        [-1, 1].forEach(function (s) {
          var ex = x - s * 0.022, ey = y - 0.384, er = Math.sqrt(ex * ex + ey * ey);
          mix3(out, C.dark, front * sm(0.022, 0.0155, er) * 0.85, out);                // 眼周
          var bx = x - s * 0.018, by = y - 0.401 + Math.abs(bx) * 0.25;
          mix3(out, C.brow, front * sm(0.007, 0.002, Math.abs(by)) * sm(0.03, 0.01, Math.abs(bx)), out);   // 眉斑（V 字）
        });
        mix3(out, C.brow, front * sm(0.006, 0.002, Math.abs(x)) * sm(0.405, 0.39, y) * sm(0.355, 0.372, y) * 0.8, out);  // 兩眼之間的淺色線
      }
      var fluff = function (x, y, z) { return N3(x * 55, y * 55, z * 55) * 0.0025; };

      // ---- 身體：胸部飽滿、背部平、尾下覆羽 ----
      M.add(P.ellipsoid([0, 0.305, 0.03], [0.072, 0.078, 0.088], [-0.25, 0, 0]), { bone: 'body', mat: 'plume', color: bodyCol, disp: fluff });
      M.add(P.ellipsoid([0, 0.288, -0.05], [0.062, 0.06, 0.095]), { bone: 'body', mat: 'plume', k: 0.04, color: bodyCol, disp: fluff });
      M.add(P.ellipsoid([0, 0.33, -0.015], [0.066, 0.038, 0.1]), { bone: 'body', mat: 'plume', k: 0.035, color: bodyCol, disp: fluff });
      M.add(P.ellipsoid([0, 0.277, -0.118], [0.036, 0.02, 0.05], [0.25, 0, 0]), { bone: 'tail', mat: 'plume', k: 0.02, color: bodyCol });
      // 大腿的「褲子」與覆羽的跗蹠（細部的腳趾、爪與信卷在另一個更細的模型）
      [-1, 1].forEach(function (s) {
        M.add(P.ellipsoid([s * 0.03, 0.252, -0.02], [0.026, 0.034, 0.03]), { bone: 'legs', mat: 'plume', k: 0.025, color: bodyCol, disp: fluff });
        M.add(P.cone([s * 0.03, 0.238, -0.03], [s * 0.03, 0.208, -0.048], 0.013, 0.011), { bone: 'legs', mat: 'plume', k: 0.012, color: function (x, y, z, o) { mix3(C.buff, C.buffL, 0.4, o); } });
      });
      // ---- 頭與脖子：大而圓，前面是平的顏盤 ----
      M.add(P.ellipsoid([0, 0.352, 0.078], [0.058, 0.055, 0.05]), { bone: 'neck', mat: 'plume', k: 0.035, color: bodyCol, disp: fluff });
      M.add(P.ellipsoid([0, 0.386, 0.115], [0.066, 0.06, 0.058]), { bone: 'head', mat: 'plume', k: 0.03, color: headCol, disp: fluff });
      M.add(P.ellipsoid([0, 0.379, 0.15], [0.059, 0.053, 0.03]), { bone: 'head', mat: 'face', k: 0.02, color: headCol });
      [-1, 1].forEach(function (s) {
        M.add(P.sphere([s * 0.024, 0.383, 0.207], 0.034), { bone: 'head', mat: 'face', color: headCol, sub: true, k: 0.012 });   // 顏盤兩個淺碟
        M.add(P.sphere([s * 0.0225, 0.385, 0.172], 0.0162), { bone: 'head', mat: 'face', color: headCol, sub: true, k: 0.004 });  // 眼窩（眼珠在細部模型）
      });
      M.build();

      /* 細部（更細的格子）：腳趾、爪與用紅繩綁好的羊皮紙信卷 */
      var S = bones(new SG.SDF.Model({ cell: 0.006, soft: 0.01, matSoft: 0.002, aoScale: 0.02, aoAmt: 0.8, dispMax: 0.002 }));
      S.mat('toe', { color: C.buffL, rough: 0.9, det: 1, amt: 0.5, sheen: 0.3 })
        .mat('claw', { color: SG.lin(0x231d19), rough: 0.3 })
        .mat('parch', { color: SG.lin(0xe2d4b0), rough: 0.78, det: 2, amt: 0.9 })
        .mat('edge', { color: SG.lin(0x9c8460), rough: 0.8, det: 2, amt: 0.9 })
        .mat('string', { color: SG.lin(0x9a1812), rough: 0.7, det: 2, amt: 0.6 })
        .mat('eye', { color: SG.lin(0x070403), rough: 0.04 })
        .mat('lid', { color: SG.lin(0x2b2522), rough: 0.6 })
        .mat('brow', { color: C.disc, rough: 0.9, det: 1, amt: 0.3, sheen: 0.4 })
        .mat('beak', { color: SG.lin(0xcdbf98), rough: 0.32 });
      // 又大又黑、亮晶晶的眼睛，外圈一道灰藍色的眼瞼；短而下彎的鉤嘴
      [-1, 1].forEach(function (s) {
        S.add(P.sphere([s * 0.0225, 0.385, 0.171], 0.0138), { bone: 'head', mat: 'eye' });
        S.add(P.torus([s * 0.0225, 0.385, 0.1792], 0.0112, 0.0023, [Math.PI / 2, 0, 0]), { bone: 'head', mat: 'lid', k: 0.002 });
        // 眼睛上緣蓋著一排羽毛（神情比較兇，不會像卡通）
        S.add(P.ellipsoid([s * 0.023, 0.397, 0.1745], [0.0155, 0.0045, 0.0075], [0.35, 0, -s * 0.25]), { bone: 'head', mat: 'brow', k: 0.003, color: function (x, y, z, o) { mix3(C.disc, C.grey, 0.35, o); } });
      });
      S.add(P.chain([[0, 0.376, 0.176, 0.0075], [0, 0.366, 0.186, 0.0058], [0, 0.354, 0.19, 0.0036], [0, 0.346, 0.186, 0.0016]]), { bone: 'head', mat: 'beak', k: 0.002 });
      var SC = [0, 0.18, -0.052], SR = 0.019;
      S.add(P.cone([-0.072, SC[1], SC[2]], [0.072, SC[1], SC[2]], SR, SR), { bone: 'legs', mat: 'parch', color: function (x, y, z, o) {
        var n = N3(x * 90, y * 90, z * 90); mix3(S.mats[S.matIdx.parch].color, S.mats[S.matIdx.edge].color, sm(0.064, 0.074, Math.abs(x)) * 0.8 + sm(0.3, 0.8, n) * 0.25, o);
      } });
      [-1, 1].forEach(function (s) {   // 捲軸兩端：一圈圈捲起的紙邊
        S.add(P.torus([s * 0.072, SC[1], SC[2]], SR - 0.004, 0.0035, [0, 0, Math.PI / 2]), { bone: 'legs', mat: 'edge', k: 0.003 });
        S.add(P.cone([s * 0.07, SC[1], SC[2]], [s * 0.076, SC[1], SC[2]], 0.006, 0.006), { bone: 'legs', mat: 'edge', sub: true, k: 0.003 });
      });
      S.add(P.torus([0, SC[1], SC[2]], SR + 0.0005, 0.0028, [0, 0, Math.PI / 2]), { bone: 'legs', mat: 'string', k: 0.002 });   // 紅繩
      S.add(P.ellipsoid([-0.008, 0.181, -0.03], [0.008, 0.0048, 0.0032], [0, 0, 0.45]), { bone: 'legs', mat: 'string', k: 0.002 });  // 蝴蝶結
      S.add(P.ellipsoid([0.008, 0.181, -0.03], [0.008, 0.0048, 0.0032], [0, 0, -0.45]), { bone: 'legs', mat: 'string', k: 0.002 });
      S.add(P.chain([[0, 0.179, -0.031, 0.0026], [-0.004, 0.168, -0.03, 0.002], [-0.006, 0.158, -0.031, 0.0018]]), { bone: 'legs', mat: 'string', k: 0.002 });
      S.add(P.chain([[0, 0.179, -0.031, 0.0026], [0.005, 0.169, -0.031, 0.002], [0.008, 0.16, -0.033, 0.0018]]), { bone: 'legs', mat: 'string', k: 0.002 });
      [-1, 1].forEach(function (s) {
        var fx = s * 0.03;
        S.add(P.ellipsoid([fx, 0.206, -0.05], [0.011, 0.006, 0.011]), { bone: 'legs', mat: 'toe', k: 0.004 });                // 腳掌
        [[-0.006, 1], [0.006, 1], [-0.005, -1], [0.006, -1]].forEach(function (q) {
          var x = fx + q[0], f = q[1];
          var pts = f > 0 ? [[x, 0.206, -0.05, 0.0048], [x, 0.205, -0.038, 0.0044], [x, 0.197, -0.03, 0.0041], [x, 0.188, -0.029, 0.0038]]
            : [[x, 0.206, -0.052, 0.0048], [x, 0.202, -0.065, 0.0043], [x, 0.193, -0.072, 0.004], [x, 0.184, -0.073, 0.0037]];
          S.add(P.chain(pts), { bone: 'legs', mat: 'toe', k: 0.003 });
          var e = pts[3];
          S.add(P.chain(f > 0 ? [[x, e[1], e[2], 0.0028], [x, e[1] - 0.008, e[2] - 0.001, 0.0018], [x, e[1] - 0.014, e[2] - 0.006, 0.0008]]
            : [[x, e[1], e[2], 0.0028], [x, e[1] - 0.008, e[2] + 0.001, 0.0018], [x, e[1] - 0.014, e[2] + 0.006, 0.0008]]), { bone: 'legs', mat: 'claw', k: 0.002 });
        });
      });
      S.build();

      // ---- 翅膀與尾羽：薄片（上下兩面分開做，背面與腹面的羽色不同），加上細部模型，合成一份幾何 ----
      var parts = [];
      [-1, 1].forEach(function (s) { parts.push(wing(M, s, 1), wing(M, s, 0)); });
      parts.push(tail(M, 1), tail(M, 0));
      parts = [SG.SDF.slim(merge(parts), 'owl', 'wings')];
      M.geometry = SG.SDF.slim(M.geometry, 'owl', 'body');
      var sg = SG.SDF.slim(S.geometry, 'owl', 'detail'), nS = sg.attributes.position.count;
      sg.setAttribute('aFth', new THREE.Float32BufferAttribute(new Float32Array(nS * 4), 4));
      parts.push(sg);
      M.sheets = [{ geometry: merge(parts), material: null }];
      M.stats.extraTris = M.sheets[0].geometry.index.count / 3;
      if (SG.slotmat.on) {                                             // 翅膀與細部併進身體，一次畫完。身體沒有飛羽：aFth 全是 0，橫斑不會畫上去
        M.geometry.setAttribute('aFth', new THREE.BufferAttribute(new Float32Array(M.geometry.attributes.position.count * 4), 4));
        M.geometry = SG.slotmat.pair(M.geometry, M.sheets[0].geometry); M.sheets = [];
      }
      def.model = M;
    },

    spawn: function () {
      var rim = [0.11, 0.11, 0.14, 2.6], body = { detA: 'feather', detB: 'flat', scaleA: 9, bumpA: 0.0016, rim: rim };
      var fth = { detA: 'feather', detB: 'linen', scaleA: 7, scaleB: 30, bumpA: 0.0012, bumpB: 0.0006, rim: rim };
      if (!SG.slotmat.on) return kit.instance(def.model, body, [featherMat(SG.cmat.make(fth))]);
      /* 併成一種：身體與羽毛的細節 A 是同一張圖、輪廓光相同，身體又沒有用到細節 B，差別只有尺度與凹凸高度。
       * 所以貼圖用羽毛那一組，尺度照 aK 挑就好；不用 cmat 的 second（那要多接兩張貼圖，兩組還可能都取樣，每個像素的貼圖讀取多一倍） */
      var inst = kit.instance(def.model, Object.assign({}, fth, { scaleA: body.scaleA, bumpA: body.bumpA }));
      featherMat(inst.mats[0], new THREE.Vector4(fth.scaleA, fth.scaleB, fth.bumpA, fth.bumpB));
      return inst;
    },

    /* 飛行：拍翅（下拍快、上拍慢）與滑翔交替；拍翅時身體一頓一頓往上提、滑翔時慢慢下降 */
    init: function (m) { flightInit(m); },
    move: function (m, dt) {
      var d = m.data;
      if (d.fp === undefined) flightInit(m);
      d.mt -= dt;
      if (d.mt <= 0) { d.mode = d.mode ? 0 : 1; d.mt = d.mode ? 0.8 + Math.random() * 1.1 : 1.6 + Math.random() * 2.4; }
      d.glide = kit.damp(d.glide, d.mode, 2.6, dt);
      d.fp += dt * 2.25 * (1 - 0.55 * d.glide);
      d.h = SG.clamp(d.h + (d.mode ? -0.2 : 0.14) * dt, -0.3, 0.3);
      // 不時轉頭盯著鏡頭
      d.lookT -= dt;
      if (d.lookT <= 0) { d.lookOn = !d.lookOn; d.lookT = d.lookOn ? 1.4 + Math.random() * 1.4 : 2.5 + Math.random() * 4; }
      d.look = kit.damp(d.look, d.lookOn ? 1 : 0, 4, dt);
      var p = fract(d.fp), bob = 0.022 * (p < 0.4 ? Math.sin(p / 0.4 * Math.PI) : -0.55 * Math.sin((p - 0.4) / 0.6 * Math.PI)) * (1 - d.glide);
      var base = m.showcase ? m.y : m.alt + Math.sin(m.t * m.altF * TAU * 0.25 + m.seed * 6) * m.altA + (m.offY || 0) + d.h;
      m.y = base + bob;
    },

    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, d = m.data, t = m.t;
      if (d.fp === undefined) flightInit(m);
      var p = fract(d.fp), gl = d.glide, fk = 1 - gl;
      // 拍翅曲線：a = +1 最高點、-1 最低點；下拍佔 40%（快）、上拍 60%（慢）
      var a = p < 0.4 ? Math.cos(p / 0.4 * Math.PI) : -Math.cos((p - 0.4) / 0.6 * Math.PI);
      var up = p < 0.4 ? 0 : Math.sin((p - 0.4) / 0.6 * Math.PI);       // 上拍時翅膀微收
      var flap = a * fk, fold = up * fk;
      ['L', 'R'].forEach(function (k, i) {
        var s = i ? 1 : -1;
        B['sh' + k].rotation.z = s * (0.06 + gl * 0.1 + flap * 0.68);
        B['sh' + k].rotation.y = s * (0.08 * fold - 0.05 * flap);
        B['sh' + k].rotation.x = 0.06 * flap;                                // 下拍時前緣微微往下壓
        B['el' + k].rotation.y = s * (-0.42 * fold);
        B['el' + k].rotation.z = s * (-0.12 * fold + 0.05 * flap);
        B['wr' + k].rotation.y = s * (0.62 * fold);
        B['wr' + k].rotation.z = s * (-0.18 * flap - 0.1 * fold + 0.04 * gl);
        B['tp' + k].rotation.y = s * (0.18 * fold);
        B['tp' + k].rotation.z = s * (-0.12 * flap + 0.06 * gl);
      });
      // 身體：拍翅時微微抬頭、隨拍翅俯仰；尾羽反向擺動、滑翔時張開壓低
      B.body.rotation.x = -0.1 - 0.05 * flap + 0.04 * gl;
      B.body.rotation.z = 0.03 * Math.sin(t * 0.8 + m.seed * 9);
      B.tail.rotation.x = 0.08 * flap - 0.06 * gl;
      B.legs.rotation.x = 0.12 + 0.07 * Math.sin(d.fp * TAU - 1.2) * fk + 0.04 * Math.sin(t * 1.3);
      // 頭：抵銷身體的晃動（穩定），偶爾轉過來看鏡頭
      var cam = SG.cam.position, la = Math.atan2(cam.x - m.x, cam.z - m.z) - m.yaw;
      la = ((la + Math.PI) % TAU + TAU) % TAU - Math.PI;
      // 朝鏡頭那一側微微傾斜（翅膀的上面轉向鏡頭，從高處看下來輪廓才清楚）
      B.body.rotation.z += -0.32 * Math.sin(la) * (1 - 0.4 * gl);
      la = SG.clamp(la, -1.7, 1.7);
      var lp = -Math.atan2(cam.y - m.y - 0.38 * m.size, Math.hypot(cam.x - m.x, cam.z - m.z)) * 0.5;
      var wander = 0.35 * Math.sin(t * 0.37 + m.seed * 20);
      var yaw = SG.lerp(wander, la, d.look);
      B.neck.rotation.y = yaw * 0.4; B.head.rotation.y = yaw * 0.6;
      B.neck.rotation.x = -B.body.rotation.x * 0.5; B.head.rotation.x = -B.body.rotation.x * 0.5 + lp * d.look;
      B.head.rotation.z = -B.body.rotation.z + 0.12 * Math.sin(t * 0.5 + m.seed * 3) * (1 - d.look);
      // 受擊：被打得往後一仰、翅膀一揚
      if (m.kick > 0) {
        B.body.rotation.x -= 0.45 * m.kick;
        B.shL.rotation.z -= 0.35 * m.kick; B.shR.rotation.z += 0.35 * m.kick;
      }
      // 死亡：翅膀收起，翻滾著往下掉（m.y 是飛行高度，根骨往下移回地面）
      if (m.dieK > 0) {
        var k = m.dieK, f = SG.smooth(0, 0.35, k), side = m.seed < 0.5 ? -1 : 1;
        var fall = SG.clamp((k - 0.08) / 0.72, 0, 1);
        ['L', 'R'].forEach(function (q, i) {
          var s = i ? 1 : -1;
          B['sh' + q].rotation.z = SG.lerp(B['sh' + q].rotation.z, s * -0.35, f);
          B['sh' + q].rotation.y = SG.lerp(B['sh' + q].rotation.y, s * 0.75, f);
          B['el' + q].rotation.y = SG.lerp(B['el' + q].rotation.y, s * -1.25, f);
          B['el' + q].rotation.z = SG.lerp(B['el' + q].rotation.z, 0, f);
          B['wr' + q].rotation.y = SG.lerp(B['wr' + q].rotation.y, s * 1.6, f);
          B['wr' + q].rotation.z = SG.lerp(B['wr' + q].rotation.z, 0, f);
          B['tp' + q].rotation.y = SG.lerp(B['tp' + q].rotation.y, s * 0.4, f);
        });
        B.body.rotation.x += 1.1 * SG.smooth(0, 0.6, k);
        B.body.rotation.z += side * 4.2 * k * k;
        B.head.rotation.y *= 1 - f; B.neck.rotation.y *= 1 - f;
        B.root.position.y = -(m.y / m.size) * fall * fall - 0.22 * fall;
      }
    }
  });

  function flightInit(m) {
    var d = m.data;
    d.fp = m.seed * 7; d.mode = 0; d.mt = 1.2 + m.seed * 2.5; d.glide = 0; d.h = 0;
    d.look = 0; d.lookOn = false; d.lookT = 1 + m.seed * 4;
  }

  /* ====================================================================
   * 翅膀：u 方向是「第幾根飛羽」（12 根次級飛羽 + 10 根初級飛羽，連續的羽序 fc），v 方向從翼前緣經過翅骨到羽尖。
   * 每根羽毛末端是圓的，羽與羽之間凹進去（次級飛羽淺、外側初級飛羽很深 → 分開的「手指」）。
   * 另外輸出 aFth = (沿羽毛 0..1, 羽序, 上面 1/下面 0, 飛羽區 1)，給著色器畫飛羽的橫斑與羽片交界。
   * ==================================================================== */
  var NS = 12, NP = 10, COLS = NS * 2 + NP * 4;          // 次級飛羽每根 2 欄、初級飛羽每根 4 欄
  var VV = [-0.14, 0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.85, 1.0];
  function colFc(i) { return i <= NS * 2 ? i * 0.5 : NS + (i - NS * 2) * 0.25; }
  // 蒙皮：依羽根在手臂上的位置，在 body / sh / el / wr / tp 之間線性插值
  var WK = [[0, { body: 0.65, sh: 0.35 }], [2.2, { sh: 1 }], [4.6, { sh: 0.5, el: 0.5 }], [6.4, { el: 1 }], [11, { el: 1 }], [12, { el: 0.45, wr: 0.55 }],
    [13.5, { wr: 1 }], [16, { wr: 0.7, tp: 0.3 }], [19, { tp: 1 }], [22, { tp: 1 }]];
  function wingW(fc, k) {
    for (var i = 0; i < WK.length - 1 && fc > WK[i + 1][0]; i++);
    var a = WK[i], b = WK[Math.min(i + 1, WK.length - 1)], t = b[0] > a[0] ? SG.clamp((fc - a[0]) / (b[0] - a[0]), 0, 1) : 0, w = {}, out = [], n;
    for (n in a[1]) w[n] = (w[n] || 0) + a[1][n] * (1 - t);
    for (n in b[1]) w[n] = (w[n] || 0) + b[1][n] * t;
    for (n in w) if (w[n] > 0.001) out.push([n === 'body' ? n : n + k, w[n]]);
    out.sort(function (x, y) { return y[1] - x[1]; });
    return out.slice(0, 4);
  }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  /* 右翼（s = 1）的平面形狀：羽根位置、羽毛方向與長度 */
  var B0 = [0.034, 0.334, 0.0], E = [0.13, 0.338, -0.005], W = [0.255, 0.342, 0.018], H = [0.345, 0.343, -0.002];
  function feather(fc) {
    var root, phi, L, depth, le, t;
    if (fc <= NS) {
      t = fc / NS;
      var tE = 0.44;
      root = t < tE ? lerp3(B0, E, t / tE) : lerp3(E, W, (t - tE) / (1 - tE));
      phi = -0.12 + 0.3 * t;
      L = 0.13 + 0.032 * sm(0, 0.3, t);
      depth = 0.04;
      le = 0.024 + 0.016 * Math.sin(t * Math.PI) - 0.008 * t;
    } else {
      t = (fc - NS) / NP;
      root = lerp3(W, H, Math.min(1, t * 1.05));
      phi = 0.18 + 1.07 * Math.pow(t, 1.1);
      L = 0.168 + 0.05 * sm(0, 0.5, t) - 0.06 * sm(0.62, 1.0, t);
      depth = 0.07 + 0.25 * sm(0.4, 0.9, t);                // 外側的初級飛羽：指狀分叉
      le = 0.014 - 0.007 * t;
    }
    var q = fract(fc), tip = Math.sqrt(Math.max(0, 1 - (2 * q - 1) * (2 * q - 1)));
    if (fc >= NS + NP - 1e-6) tip = 0.75;                      // 最外側那根羽毛的外緣
    return { root: root, dir: [Math.sin(phi), 0, -Math.cos(phi)], L: L * (1 - depth * (1 - tip)), le: le, t: t, pri: fc > NS };
  }
  function wing(M, s, top) {
    var k = s < 0 ? 'L' : 'R', F = [], nv = VV.length - 1;
    var c = [0, 0, 0];
    M.sheet(COLS, nv, function (u, v, out) {
      var i = Math.round(u * COLS), j = Math.round(v * nv);
      // 左翼鏡射 x；背面再反轉 u，法線才會朝外
      if ((s > 0) !== !!top) i = COLS - i;
      var fc = colFc(i), f = feather(fc), vv = VV[j];
      var al = Math.max(0, vv), chord = (vv + 0.14) / 1.14;
      var p = vv < 0 ? [f.root[0] - f.dir[0] * f.le * (-vv / 0.14), f.root[1], f.root[2] - f.dir[2] * f.le * (-vv / 0.14)]
        : [f.root[0] + f.dir[0] * f.L * vv, f.root[1], f.root[2] + f.dir[2] * f.L * vv];
      var camber = (f.pri ? 0.009 - 0.005 * f.t : 0.012) * 4 * chord * (1 - chord) * (1 - 0.35 * chord);
      p[1] += camber - 0.004 * sm(0.1, -0.14, vv) + (f.pri ? 0.03 * f.t * al * al : 0);
      if (!top) p[1] -= 0.0025 * sm(-0.14, 0.05, vv);              // 下面稍微往下（前緣兩面相接）
      p[0] *= s;
      out.p = p;
      out.bones = wingW(fc, k);
      out.mat = 'wingf';
      out.ao = 0.75 + 0.25 * sm(-0.1, 0.5, vv);
      // 羽色
      var n = N3(p[0] * 40, p[2] * 40, top * 7), n2 = N3(p[0] * 90 + 3, p[2] * 90, top * 3);
      var cov = f.pri ? 0.3 : 0.42, inCov = sm(cov + 0.06, cov - 0.04, vv);
      if (top) {
        mix3(f.pri ? C.quillG : C.quill, C.mid, sm(-0.5, 0.5, n) * 0.5, c);
        var cv = [0, 0, 0];
        mix3(C.rufous, C.dark, sm(-0.1, 0.6, n2) * 0.7, cv);
        mix3(cv, C.pale, sm(0.55, 0.7, N3(p[0] * 70 + 11, p[2] * 70, 1)) * sm(0.15, 0.3, vv) * (f.pri ? 0.3 : 1), cv);   // 覆羽上的淺色斑點
        mix3(c, cv, inCov, c);
        if (f.pri) mix3(c, C.buff, 0.18 * (1 - inCov), c);
      } else {
        mix3(C.under, C.buffL, sm(-0.5, 0.5, n) * 0.5, c);
        mix3(c, C.streak, sm(0.45, 0.65, n2) * inCov * 0.6, c);
        mix3(c, C.dark, sm(0.6, 1, 1 - Math.abs(fc - NS) / 1.8) * sm(0.35, 0.05, vv) * 0.85, c);      // 腕部的深色斑
        mix3(c, C.grey, (1 - inCov) * 0.35, c);
      }
      out.color = c.slice();
      F.push(al, fc, top, 1 - inCov);
    }, { oneSided: true });
    var g = M.sheets[M.sheets.length - 1].geometry;
    g.setAttribute('aFth', new THREE.Float32BufferAttribute(F, 4));
    return g;
  }
  /* 尾羽：12 根、扇形、末端圓，中央兩根稍長 */
  function tail(M, top) {
    var F = [], N = 12, cols = N * 2, nv = 6, c = [0, 0, 0];
    M.sheet(cols, nv, function (u, v, out) {
      var i = Math.round(u * cols); if (!top) i = cols - i;
      var fc = i * 0.5, x = (fc / N - 0.5), q = fract(fc), tip = Math.sqrt(Math.max(0, 1 - (2 * q - 1) * (2 * q - 1)));
      var an = x * 0.62, L = (0.14 + 0.012 * Math.cos(x * Math.PI)) * (1 - 0.06 * (1 - tip));
      var r0 = [x * 0.05, 0.293, -0.1], vv = v;
      var p = [r0[0] + Math.sin(an) * L * vv, r0[1] - 0.012 * vv * vv + 0.006 * Math.sin(vv * Math.PI), r0[2] - Math.cos(an) * L * vv];
      if (!top) p[1] -= 0.002;
      out.p = p;
      out.bones = vv < 0.2 ? [['tail', 0.6 + vv * 2], ['body', 0.4 - vv * 2]] : [['tail', 1]];
      out.mat = 'wingf';
      out.ao = 0.7 + 0.3 * vv;
      var n = N3(p[0] * 50, p[2] * 50, top * 5);
      if (top) mix3(C.quill, C.rufous, sm(-0.5, 0.5, n) * 0.6, c); else mix3(C.under, C.grey, 0.4 + n * 0.2, c);
      out.color = c.slice();
      F.push(vv, fc + 40, top, sm(0.15, 0.3, vv));
    }, { oneSided: true });
    var g = M.sheets[M.sheets.length - 1].geometry;
    g.setAttribute('aFth', new THREE.Float32BufferAttribute(F, 4));
    return g;
  }

  /* 把幾份幾何（屬性格式相同）合成一份：少畫幾次 */
  function merge(list) {
    var names = ['position', 'normal', 'color', 'aM', 'aD', 'skinIndex', 'skinWeight', 'aFth'];
    var nv = 0, ni = 0;
    list.forEach(function (g) { nv += g.attributes.position.count; ni += g.index.count; });
    var out = new THREE.BufferGeometry(), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    names.forEach(function (nm) {
      var sz = list[0].attributes[nm].itemSize, arr = nm === 'skinIndex' ? new Uint16Array(nv * sz) : new Float32Array(nv * sz), o = 0;
      list.forEach(function (g) { var a = g.attributes[nm].array; arr.set(a, o); o += g.attributes.position.count * sz; });
      out.setAttribute(nm, new THREE.BufferAttribute(arr, sz));
    });
    var vo = 0, io = 0;
    list.forEach(function (g) {
      var a = g.index.array;
      for (var i = 0; i < a.length; i++) idx[io + i] = a[i] + vo;
      io += a.length; vo += g.attributes.position.count;
    });
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }

  /* 羽毛材質：怪物材質再加上飛羽的橫斑、羽片交界與羽軸（依 aFth，在著色器裡畫，不受網格解析度限制） */
  var FTH = [
    'if (vFth.w > 0.01) {',
    '  float al = vFth.x, fi = vFth.y, q = fract(fi), isF = vFth.w, top = vFth.z;',
    '  float id = floor(fi), jit = fract(sin(id * 12.9898) * 43758.5453);',
    '  float nb = fi > 39.0 ? 4.5 : mix(4.2, 3.3, top);',
    '  float bar = sin((al * nb + jit * 0.35 + fi * 0.03) * 6.2832);',
    '  float dk = smoothstep(-0.05, 0.6, bar) * smoothstep(0.1, 0.3, al);',
    '  float edge = smoothstep(0.42, 0.5, abs(q - 0.5)) * smoothstep(0.25, 0.45, al);',
    '  float shaft = (1.0 - smoothstep(0.0, 0.035, abs(q - 0.5))) * top * smoothstep(0.2, 0.4, al);',
    '  float k = 1.0 - dk * mix(0.5, 0.36, top) * isF;',
    '  k *= 1.0 - edge * 0.2 * isF;',
    '  k *= 1.0 + shaft * 0.16 * isF;',
    '  k *= 1.0 + (jit - 0.5) * 0.14 * isF;',
    '  diffuseColor.rgb *= k;',
    '}'
  ].join('\n');
  /* detS2：併成一種材質時，羽毛那一塊（aK = 1）的細節尺度與凹凸高度，格式同 cmat.js 的 uDetS；不給 = 只有羽毛的材質 */
  function featherMat(m, detS2) {
    var ob = m.onBeforeCompile;
    m.onBeforeCompile = function (sh) {
      ob(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFth;\nvarying vec4 vFth;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFth = aFth;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFth;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + FTH);
      if (!detS2) return;
      sh.uniforms.uDetS2 = { value: detS2 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aK;\nvarying float vK;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aK;');
      if (sh.fragmentShader.indexOf('uDetS.') < 0) throw Error('owl：cmat 的著色器找不到 uDetS');
      sh.fragmentShader = sh.fragmentShader.split('uDetS.').join('(vK > 0.5 ? uDetS2 : uDetS).')
        .replace('#include <common>', '#include <common>\nvarying float vK;\nuniform vec4 uDetS2;');
    };
    m.customProgramCacheKey = function () { return 'cm|owlfeather' + (detS2 ? '2' : ''); };
    return m;
  }
})();
