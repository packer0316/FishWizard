/* 咒語飛書（會飛的古老魔法書，原創造型）：攤開時約 0.47 公尺寬。
 * 厚實的深紅色壓紋皮革封面、黃銅包角、凸起的書脊竹節；封面燙金的羅盤星紋章（原創圖樣）透出淡淡的琥珀光。
 * 書頁是泛黃的羊皮紙，幾張鬆脫的書頁在下面翻飛；一條皮扣帶從書口垂下，末端掛著黃銅搭扣。
 * 書背朝上、書口朝兩側，像鳥一樣拍動兩片封面飛行，成群結隊；被擊中時「啪」地闔上，旋轉著掉到地上。
 *
 * 做法：封面＋書頁塊用一般解析度雕；黃銅搭扣另外用細格子雕；鬆脫書頁與皮扣帶是薄片；
 * 全部合併成一個蒙皮網格。燙金紋章是貼在封面上的一層貼花（畫布貼圖，金屬材質 + 自發光）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, TAU = Math.PI * 2;

  /* ---------- 尺寸（公尺）：書背朝上、攤平；+z 是書的天頭（飛行方向） ---------- */
  var HY = 0.12,            // 封面頂面高度（也是鉸鏈線）
    HX = 0.04,              // 鉸鏈離書背中線的距離（闔上時兩半的書頁剛好貼合）
    CW = 0.236,             // 封面外緣（書口）
    CZ = 0.15,              // 封面半長
    CT = 0.014,             // 封面厚度
    PB = 0.026,             // 每半邊書頁的厚度
    PW = 0.228, PZ = 0.141, // 書頁塊外緣、半長
    PY = HY - CT - PB - 0.0015;   // 鬆脫書頁的鉸鏈高度

  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('body', 'root', [0, HY, 0])
      .bone('coverL', 'body', [-HX, HY, 0])
      .bone('coverR', 'body', [HX, HY, 0])
      .bone('strap', 'coverR', [CW + 0.004, HY - CT, 0])
      .bone('clasp', 'strap', [CW + 0.004, 0.05, 0])
      .bone('pageA', 'body', [0, PY, 0]).bone('pageA2', 'pageA', [-0.09, PY, 0])
      .bone('pageB', 'body', [0, PY, 0]).bone('pageB2', 'pageB', [0.09, PY, 0])
      .bone('pageC', 'body', [0, PY - 0.002, 0]).bone('pageC2', 'pageC', [-0.09, PY - 0.002, 0]);
    return M;
  }

  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  /* 把幾個網格合併成一個（屬性相同、共用骨架） */
  function merge(geos) {
    var names = ['position', 'normal', 'color', 'aM', 'aD', 'skinIndex', 'skinWeight'], nv = 0, ni = 0;
    geos.forEach(function (g) { nv += g.attributes.position.count; ni += g.index.count; });
    var out = new THREE.BufferGeometry();
    names.forEach(function (nm) {
      var isz = geos[0].attributes[nm].itemSize, arr = nm === 'skinIndex' ? new Uint16Array(nv * isz) : new Float32Array(nv * isz), o = 0;
      geos.forEach(function (g) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; });
      out.setAttribute(nm, new THREE.BufferAttribute(arr, isz));
    });
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), base = 0, k = 0;
    geos.forEach(function (g) { var I = g.index.array; for (var i = 0; i < I.length; i++) idx[k++] = I[i] + base; base += g.attributes.position.count; });
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }

  /* ---------- 燙金圖樣（畫布）：左半 = 封面（羅盤星紋章＋雙框），右半 = 封底（雙框＋菱形）
   *   map = 金箔（透明底）。只有封面的紋章會發光：著色器照位置圈出來，不用另外一張圖；emis 只有 ?merge=0 用 ---------- */
  var TW = 256, TH = 400;
  function drawCover(g, ox, front, glowOnly) {
    var cx = ox + TW / 2, cy = TH / 2;
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'round';
    if (!glowOnly) {
      // 雙線外框＋角花
      g.lineWidth = 4; g.strokeRect(ox + 12, 12, TW - 24, TH - 24);
      g.lineWidth = 1.6; g.strokeRect(ox + 22, 22, TW - 44, TH - 44);
      [[ox + 22, 22], [ox + TW - 22, 22], [ox + 22, TH - 22], [ox + TW - 22, TH - 22]].forEach(function (p) {
        g.beginPath(); g.moveTo(p[0], p[1] - 9); g.lineTo(p[0] + 9, p[1]); g.lineTo(p[0], p[1] + 9); g.lineTo(p[0] - 9, p[1]); g.closePath(); g.fill();
      });
      // 上下的短飾線
      [44, TH - 44].forEach(function (y) {
        g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 50, y); g.lineTo(cx + 50, y); g.stroke();
        g.beginPath(); g.arc(cx, y, 4.5, 0, TAU); g.fill();
        g.beginPath(); g.arc(cx - 58, y, 2.5, 0, TAU); g.arc(cx + 58, y, 2.5, 0, TAU); g.fill();
      });
    }
    if (front) {
      // 羅盤星：兩圈圓環、刻度、四長四短的星芒（每道星芒半實心，看起來像有稜線）
      g.lineWidth = 4.5; g.beginPath(); g.arc(cx, cy, 84, 0, TAU); g.stroke();
      g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 70, 0, TAU); g.stroke();
      for (var i = 0; i < 32; i++) {
        var a = i / 32 * TAU, r0 = i % 4 === 0 ? 70 : 74, r1 = 81;
        g.lineWidth = i % 4 === 0 ? 2.5 : 1.4;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
      }
      for (i = 0; i < 8; i++) {
        var b = i / 8 * TAU - Math.PI / 2, L = i % 2 ? 50 : 104, w = i % 2 ? 9 : 14;
        var tx = cx + Math.cos(b) * L, ty = cy + Math.sin(b) * L;
        var lx = cx + Math.cos(b - Math.PI / 2) * w, ly = cy + Math.sin(b - Math.PI / 2) * w;
        var rx = cx + Math.cos(b + Math.PI / 2) * w, ry = cy + Math.sin(b + Math.PI / 2) * w;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(lx, ly); g.lineTo(tx, ty); g.closePath(); g.fill();
        g.lineWidth = 1.8; g.beginPath(); g.moveTo(cx, cy); g.lineTo(rx, ry); g.lineTo(tx, ty); g.closePath(); g.stroke();
      }
      g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 13, 0, TAU); g.stroke();
      g.beginPath(); g.arc(cx, cy, 5, 0, TAU); g.fill();
    } else if (!glowOnly) {
      // 封底：菱形框與中央的圓圈（黃銅圓釘就釘在圓圈中央）
      g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy - 120); g.lineTo(cx + 78, cy); g.lineTo(cx, cy + 120); g.lineTo(cx - 78, cy); g.closePath(); g.stroke();
      g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx, cy - 106); g.lineTo(cx + 66, cy); g.lineTo(cx, cy + 106); g.lineTo(cx - 66, cy); g.closePath(); g.stroke();
      g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 30, 0, TAU); g.stroke();
    }
    g.restore();
  }
  function makeTex(glow) {
    var c = document.createElement('canvas'); c.width = TW * 2; c.height = TH;
    var g = c.getContext('2d');
    if (glow) { g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); }
    g.strokeStyle = g.fillStyle = glow ? '#ffe2b0' : '#f2cd84';
    drawCover(g, 0, true, glow);
    drawCover(g, TW, false, glow);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    return t;
  }
  var TEX = null;
  /* 紋章上方淡淡的琥珀光暈（遠處也看得出是會發光的魔法書） */
  function glowTex() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.4)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  var AURA = new THREE.Color(0.55, 0.28, 0.07);
  function halo(inst) {
    var au = kit.halo(inst, inst.bones.coverR, new THREE.SpriteMaterial({ map: TEX.glow, color: AURA.clone(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), [0.25, 0.4, 0.6, 0.08]);
    au.scale.set(0.26, 0.26, 1); au.position.set(0.106, 0.018, 0);
    return au.material;
  }

  /* 貼花幾何：兩片四邊形，分別蒙皮到左右封面（貼在封面頂面上方一點點） */
  function decalGeo(bi) {
    var P = [], N = [], UV = [], SI = [], SW = [], I = [], y = HY + 0.0007;
    function quad(x0, x1, u0, u1, bone) {
      var b = P.length / 3;
      [[x0, CZ - 0.008, u0, 1], [x1, CZ - 0.008, u1, 1], [x1, -CZ + 0.008, u1, 0], [x0, -CZ + 0.008, u0, 0]].forEach(function (q) {
        P.push(q[0], y, q[1]); N.push(0, 1, 0); UV.push(q[2], q[3]); SI.push(bone, 0, 0, 0); SW.push(1, 0, 0, 0);
      });
      I.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    quad(CW - 0.008, HX + 0.024, 0, 0.5, bi.coverR);       // 封面（右）
    quad(-HX - 0.024, -CW + 0.008, 0.5, 1, bi.coverL);     // 封底（左）
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    g.setIndex(I);
    return g;
  }

  var def = kit.define('book', {
    height: 0.3,
    hit: [['body', 0.2, [0, -0.03, 0]], ['coverL', 0.13, [-0.11, 0, 0]], ['coverR', 0.13, [0.11, 0, 0]]],
    stride: 0.62,                                  // 拍一次翅膀前進幾公尺（遊戲中約每秒三下）
    dieDur: 1.0,
    margin: 1.2,
    anchors: { sigil: ['coverR', [0.106, 0.002, 0]], spine: ['body', [0, 0.015, 0]] },

    build: function () {
      var M = rig(new SG.SDF.Model({ cell: 0.0125, soft: 0.008, matSoft: 0.004, aoScale: 0.035, aoAmt: 0.8, dispMax: 0.004 }));
      var LEA = SG.lin(0x4a1410), LEA_DK = SG.lin(0x220706), WORN = SG.lin(0x70382a);
      var PAPER = SG.lin(0xb59c6c), PAPER_DK = SG.lin(0x5e4628);
      M.mat('leather', { color: LEA, rough: 0.7, det: 1, amt: 1.0, sheen: 0.1 })
        .mat('spine', { color: LEA, rough: 0.64, det: 1, amt: 1.0, sheen: 0.1 })
        .mat('paper', { color: PAPER, rough: 0.82, det: 2, amt: 0.6, sheen: 0.2 })
        .mat('brass', { color: SG.lin(0xb98f45), rough: 0.3, metal: 1 });
      var F = SG.SDF.fbm3;
      // 皮革：深淺斑駁，邊緣與稜角磨出較淺的褐色
      var leaC = function (x, y, z, out) {
        var e = Math.min(CW - Math.abs(x), CZ - Math.abs(z), Math.abs(y - (HY - CT * 0.5)) < CT * 0.4 ? 1 : 0.02);
        var n = F(x * 28, y * 28, z * 28, 3) * 0.5 + 0.5, k = SG.clamp((n - 0.5) * 2.4 + 0.5, 0, 1);
        var c = mix3(LEA, LEA_DK, k * 0.75);
        c = mix3(c, WORN, SG.smooth(0.02, 0.0, e) * 0.55 + SG.smooth(0.72, 0.85, F(x * 60 + 7, y * 60, z * 60, 2) * 0.5 + 0.5) * 0.35);
        out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
      };
      // 羊皮紙：泛黃，越靠外緣越髒、有些褐色斑點
      var papC = function (x, y, z, out) {
        var e = Math.min(PW - Math.abs(x), PZ - Math.abs(z)), n = F(x * 22, y * 22, z * 22, 3) * 0.5 + 0.5;
        var c = mix3(PAPER, PAPER_DK, SG.smooth(0.03, 0.0, e) * 0.55 + SG.clamp((n - 0.55) * 1.6, 0, 0.4));
        out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
      };

      // ---- 兩片封面（厚紙板包皮革）與各自的半邊書頁塊 ----
      [-1, 1].forEach(function (s) {
        var cv = s < 0 ? 'coverL' : 'coverR';
        M.add(P.box([s * (HX + CW) / 2, HY - CT / 2, 0], [(CW - HX) / 2, CT / 2, CZ], 0.005), { bone: cv, mat: 'leather', color: leaC });
        M.add(P.box([s * (HX + PW) / 2 - s * 0.004, HY - CT - PB / 2, 0], [(PW - HX) / 2 + 0.004, PB / 2 + 0.001, PZ], 0.004), { bone: cv, mat: 'paper', color: papC });
        [-1, 1].forEach(function (q) {                                                                                     // 黃銅包角
          M.add(P.box([s * (CW - 0.017), HY - CT / 2, q * (CZ - 0.017)], [0.0205, CT / 2 + 0.0026, 0.0205], 0.004), { bone: cv, mat: 'brass', k: 0.002 });
        });
      });
      M.add(P.sphere([-(HX + CW) / 2, HY - 0.004, 0], 0.0135), { bone: 'coverL', mat: 'brass', k: 0.003 });                // 封底中央的圓釘
      M.add(P.box([-CW - 0.0015, HY - CT / 2, 0], [0.0045, CT / 2 + 0.003, 0.018], 0.003), { bone: 'coverL', mat: 'brass', k: 0.002 });  // 扣座
      M.add(P.box([CW - 0.012, HY + 0.0005, 0], [0.013, 0.003, 0.017], 0.0025), { bone: 'coverR', mat: 'brass', k: 0.002 });             // 扣帶的鉚釘片
      // ---- 書背：圓拱形，四道凸起的竹節；書溝的書頁 ----
      M.add(P.box([0, HY - CT - PB / 2, 0], [HX + 0.006, PB / 2 + 0.001, PZ], 0.004), { bone: 'body', mat: 'paper', color: papC });
      M.add(P.box([0, HY - 0.012, 0], [HX + 0.009, 0.024, CZ + 0.002], 0.022), { bone: 'body', mat: 'spine', color: leaC, k: 0.006 });
      [-0.108, -0.036, 0.036, 0.108].forEach(function (z) {
        M.add(P.box([0, HY - 0.012, z], [HX + 0.013, 0.0295, 0.0068], 0.0065), { bone: 'body', mat: 'spine', color: leaC, k: 0.004 });
      });
      M.build();

      // ---- 黃銅搭扣（細格子） ----
      var C = rig(new SG.SDF.Model({ cell: 0.0045, soft: 0.004, matSoft: 0.002, aoScale: 0.008, dispMax: 0.001 }));
      C.mat('brass', { color: SG.lin(0xb98f45), rough: 0.3, metal: 1 }).mat('dark', { color: SG.lin(0x3a2a14), rough: 0.5, metal: 1 });
      C.add(P.box([CW + 0.007, 0.03, 0], [0.0042, 0.021, 0.0165], 0.0032), { bone: 'clasp', mat: 'brass' });
      C.add(P.box([CW + 0.001, 0.0115, 0], [0.0075, 0.0038, 0.012], 0.0028), { bone: 'clasp', mat: 'brass', k: 0.003 });           // 鉤唇
      C.add(P.sphere([CW + 0.0112, 0.043, -0.0085], 0.0032), { bone: 'clasp', mat: 'brass', k: 0.001 });
      C.add(P.sphere([CW + 0.0112, 0.043, 0.0085], 0.0032), { bone: 'clasp', mat: 'brass', k: 0.001 });
      C.add(P.box([CW + 0.0112, 0.026, 0], [0.002, 0.008, 0.0055], 0.0015), { bone: 'clasp', mat: 'dark', k: 0.0015 });              // 鎖孔
      C.build();

      // ---- 皮扣帶：從封面頂端繞過書口垂下（雙面薄片） ----
      var path = [[CW - 0.016, HY + 0.0022], [CW + 0.0035, HY - 0.001], [CW + 0.004, HY - CT - 0.004], [CW + 0.004, 0.046]];
      M.sheet(2, 6, function (u, v, out) {
        var t = v * 3, i = Math.min(2, Math.floor(t)), f = t - i, a = path[i], b = path[i + 1];
        out.p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (u - 0.5) * 0.026];
        var w = SG.smooth(0.25, 0.45, v);
        out.bones = [['coverR', 1 - w], ['strap', w]];
        out.mat = 'leather'; out.color = mix3(LEA, LEA_DK, 0.35); out.ao = 0.85;
      });
      // ---- 鬆脫的書頁：靠書溝的一側固定，外側微微捲起（雙面薄片） ----
      [['pageA', 'pageA2', 1, 0, 0.3], ['pageB', 'pageB2', -1, 0.002, 1.7], ['pageC', 'pageC2', 1, -0.002, 2.9]].forEach(function (pg) {
        var sg = pg[2];
        M.sheet(6, 5, function (u, v, out) {
          var curl = 0.014 * u * u * (0.6 + 0.4 * Math.sin(v * 3 + pg[4])), dog = SG.smooth(0.7, 1, u) * SG.smooth(0.75, 1, v) * 0.012;
          out.p = [-sg * (0.003 + 0.182 * u), PY - (pg[0] === 'pageC' ? 0.002 : 0) - curl - dog, (v - 0.5) * 0.262 + pg[3]];
          var w = SG.smooth(0.3, 0.75, u);
          out.bones = [[pg[0], 1 - w], [pg[1], w]];
          out.mat = 'paper'; out.ao = 0.9;
          var c = [0, 0, 0]; papC(out.p[0] * 1.2, out.p[1], out.p[2], c);
          out.color = mix3(c, PAPER, 0.35);
        });
      });

      var slim = SG.SDF.slim;
      M.geometry = merge([slim(M.geometry, 'book', 'body'), slim(C.geometry, 'book', 'clasp'), slim(merge(M.sheets.map(function (s) { return s.geometry; })), 'book', 'pages')]);
      M.sheets = [];
      M.stats = { verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3 + 4, body: M.stats.tris, clasp: C.stats.tris };
      def.model = M;
      def.decal = decalGeo(M.boneIdx);
      if (SG.slotmat.on) {                                             // 燙金紋章併進書本，一次畫完。貼圖座標借放在 aM（材質參數，紋章用不到）
        var dg = def.decal, uv = dg.attributes.uv, n = uv.count, aM = new Float32Array(n * 4), fill = function (v, s) { return new THREE.BufferAttribute(new Float32Array(n * s).fill(v), s); };
        for (var q = 0; q < n; q++) { aM[q * 4] = uv.getX(q); aM[q * 4 + 1] = uv.getY(q); }
        dg.setAttribute('aM', new THREE.BufferAttribute(aM, 4)); dg.setAttribute('aD', fill(1, 4)); dg.setAttribute('color', fill(1, 3));
        M.geometry = SG.slotmat.pair(M.geometry, dg);
      }
    },

    spawn: function () {
      var inst = kit.instance(def.model, { detA: 'leather', detB: 'linen', scaleA: 10, scaleB: 14, bumpA: 0.0024, bumpB: 0.0006, rim: [0.09, 0.06, 0.05, 3.0] });
      if (!TEX) TEX = { map: makeTex(false), glow: glowTex() };
      if (SG.slotmat.on) {
        var foil = inst.foil = { uFoilMap: { value: TEX.map }, uFoil: { value: new THREE.Vector2(3, 1) } };      // 自發光強度、不透明度
        SG.slotmat.over(inst, { key: 'book', uniforms: foil, head: 'uniform sampler2D uFoilMap;\nuniform vec2 uFoil;', lift: 0.006, rough: '0.36', metal: '0.85',
          color: 'diffuseColor = texture2D(uFoilMap, vM.xy);\nfloat glow = pow(diffuseColor.a, 2.2) * step(length((vM.xy - vec2(0.25, 0.5)) * vec2(' + TW * 2 + '.0, ' + TH + '.0)), 105.2);\ndiffuseColor.a *= uFoil.y;\nif (diffuseColor.a < 0.01) discard;\ntotalEmissiveRadiance = vec3(1.0, 0.440, 0.087) * uFoil.x * glow;',
          out: 'gl_FragColor = vec4(outgoingLight * diffuseColor.a, diffuseColor.a);' });
        inst.decal = null;
        inst.aura = halo(inst);
        return inst;
      }
      var dm = new THREE.MeshStandardMaterial({ map: TEX.map, emissiveMap: TEX.emis || (TEX.emis = makeTex(true)), emissive: new THREE.Color(1.0, 0.58, 0.2), emissiveIntensity: 3,
        metalness: 0.85, roughness: 0.36, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      var dec = new THREE.SkinnedMesh(def.decal, dm);
      inst.mesh.add(dec);
      dec.bind(inst.skeleton, new THREE.Matrix4());
      dec.frustumCulled = false;
      inst.decal = dm;
      inst.aura = halo(inst);
      return inst;
    },

    /* 拍翅：θ = 封面往下的角度（0 = 攤平）。m.ph 由飛行距離推進；展示模式下放快一點 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, t = m.t, sd = m.seed * 10;
      var fl = (m.showcase ? m.ph * 5.5 : m.ph) + sd;
      var th = 0.32 + 0.52 * Math.sin(fl) + 0.1 * Math.sin(2 * fl + 0.6);
      // 轉彎時往內側傾斜
      var D = m.data;
      if (D.yaw === undefined) { D.yaw = m.yaw; D.bank = 0; }
      var dy = ((m.yaw - D.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
      D.yaw = m.yaw;
      D.bank = kit.damp(D.bank, SG.clamp(-dy / Math.max(dt, 1e-3) * 0.45, -0.55, 0.55), 4, dt);
      B.root.position.y = 0.02 * Math.sin(fl - 1.2);
      B.root.rotation.x = -0.05 + 0.07 * Math.sin(fl + 0.5) + 0.04 * Math.sin(t * 1.3 + sd);
      B.root.rotation.z = D.bank + 0.06 * Math.sin(t * 1.1 + sd);
      if (m.kick > 0) { B.root.rotation.x -= 0.35 * m.kick; th -= 0.3 * m.kick; }
      // 鬆脫書頁：左右兩張貼著書頁塊翻動，中間一張來回翻頁
      var fA = Math.sin(t * 8.3 + sd * 5), fB = Math.sin(t * 7.1 + 2 + sd * 3), fC = Math.sin(t * 2.6 + sd * 7);
      var dS = 0;
      if (m.dieK > 0) dS = SG.smooth(0, 0.16, m.dieK);                // 死亡：啪地闔上
      th = SG.lerp(th, Math.PI / 2, dS);
      var t0 = Math.max(th, 0);
      B.coverL.rotation.z = th; B.coverR.rotation.z = -th;
      B.pageA.rotation.z = t0 + 0.07 + (0.15 + 0.15 * fA) * (1 - dS); B.pageA2.rotation.z = 0.22 * Math.sin(t * 8.3 + sd * 5 - 1.3) * (1 - dS);
      B.pageB.rotation.z = -(t0 + 0.07 + (0.15 + 0.15 * fB) * (1 - dS)); B.pageB2.rotation.z = -0.22 * Math.sin(t * 7.1 + 2 + sd * 3 - 1.3) * (1 - dS);
      B.pageC.rotation.z = SG.lerp(t0 + 0.12, Math.PI - t0 - 0.12, Math.pow(0.5 + 0.5 * fC, 2.5) * (1 - dS) + 0.5 * dS); B.pageC2.rotation.z = 0.4 * Math.cos(t * 2.6 + sd * 7) * (1 - dS);
      // 扣帶與搭扣：抵消封面的轉動（保持往下垂），再隨拍翅晃動
      B.strap.rotation.z = th * 0.85 + 0.25 * Math.sin(fl - 1.6) * (1 - dS);
      B.clasp.rotation.z = 0.2 * Math.sin(fl - 2.4);
      B.strap.rotation.x = 0.15 * Math.sin(t * 2.1 + sd);
      // 死亡：闔上、旋轉著掉到地上（最後側躺在地面）
      if (m.dieK > 0) {
        var d = m.dieK, fall = d * d;
        B.root.position.y = SG.lerp(B.root.position.y, -(m.y || 0) / (m.size || 1) + 0.055, fall);
        B.root.rotation.y = 7 * fall + sd;
        B.root.rotation.z = SG.lerp(B.root.rotation.z, Math.PI / 2, SG.smooth(0.15, 0.9, d));
        B.root.rotation.x *= 1 - d;
      }
      // 紋章的琥珀光：緩慢呼吸；被擊中時亮一下；死亡時淡出
      var dm = inst.decal, fade = 1 - (m.diss || 0);
      if (dm) dm.opacity = fade; else inst.foil.uFoil.value.y = fade;
      var pulse = 0.8 + 0.2 * Math.sin(t * 2.2 + sd);
      var ei = (3 * pulse + 3 * (m.hitT || 0)) * fade;
      if (dm) dm.emissiveIntensity = ei; else inst.foil.uFoil.value.x = ei;
      inst.aura.color.copy(AURA).multiplyScalar(pulse * fade * (1 - dS * 0.6));
    }
  });
})();
