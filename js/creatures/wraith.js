/* 黑袍幽魂（民間傳說的幽魂／報喪女妖，原創造型）：身高約 2.3 公尺、沒有腿，懸浮在離地半公尺左右的空中。
 * 厚重的炭黑羊毛斗篷，兜帽深處一片漆黑，只有兩點蒼白的青光眼睛；灰白枯瘦的長指從破爛的袖口伸出。
 * 一條生鏽的鐵鍊斜纏在身上，右手勾著一盞破損的鐵提燈，燈裡燒著冰冷的青色火焰。
 * 斗篷下擺撕成一條條長布，飄浮時緩緩翻動；偶爾停下來張開雙臂、仰頭無聲尖嘯。
 *
 * 做法：身體（兜帽、肩、袖子）用一般解析度雕；雙手另外用很細的格子雕（細長的指骨才雕得出來）；
 * 下擺與袖口垂布是薄片；鐵鍊是一節節的環。全部共用同一副骨架，最後合併成一個蒙皮網格（一次繪製）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, TAU = Math.PI * 2;

  /* ---------- 向量小工具 ---------- */
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function unit(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  /* ---------- 手臂姿勢（靜止姿勢）：左手往前探、五指微張；右手垂低、手指勾著提燈 ---------- */
  var ARM = {
    L: { s: -1, S: [-0.22, 1.83, 0.03], E: [-0.33, 1.6, 0.25], W: [-0.31, 1.5, 0.5], f: [0.03, -0.2, 1], curl: [0.2, 0.36, 0.32] },
    R: { s: 1, S: [0.22, 1.83, 0.03], E: [0.34, 1.57, 0.22], W: [0.35, 1.45, 0.46], f: [-0.02, -0.55, 1], curl: [0.62, 1.0, 0.85] }
  };

  /* 手的關節位置：f = 手指方向、n = 手背法線、l = 往外側；a/b/c = 沿手指、側向、手背方向的距離 */
  var LS = 1.7;                                       // 提燈整體放大（它是「靈魂鎖鏈」的主角，遠處也要看得清楚）
  var HS = 1.3;                                       // 手整體放大（細長的手指在遠處才看得出來）
  function handPts(A) {
    var f = unit(A.f), n = unit(cross(f, [1, 0, 0])), l = [A.s, 0, 0];
    var hp = function (a, b, c) { a *= HS; b *= HS; c *= HS; return [A.W[0] + f[0] * a + l[0] * b + n[0] * c, A.W[1] + f[1] * a + l[1] * b + n[1] * c, A.W[2] + f[2] * a + l[2] * b + n[2] * c]; };
    var BS = [-0.025, -0.008, 0.009, 0.024], SPR = [-0.1, -0.03, 0.04, 0.12];
    var LEN = [[0.046, 0.032, 0.026], [0.051, 0.036, 0.028], [0.047, 0.033, 0.026], [0.037, 0.027, 0.022]];
    var fingers = [], piv = [0, 0, 0];
    for (var i = 0; i < 4; i++) {
      var p = hp(0.082 - 0.005 * Math.abs(i - 1.3), BS[i], 0.002), pts = [p], al = 0;
      piv = add(piv, p, 0.25);
      for (var j = 0; j < 3; j++) {
        al += A.curl[j] * (0.9 + 0.08 * i);
        var ca = Math.cos(al), sa = Math.sin(al);
        p = add(p, unit([f[0] * ca - n[0] * sa + l[0] * SPR[i], f[1] * ca - n[1] * sa, f[2] * ca - n[2] * sa]), LEN[i][j] * HS);
        pts.push(p);
      }
      fingers.push(pts);
    }
    // 拇指：從手腕內側斜向前下方
    var t0 = hp(0.02, -0.03, -0.008);
    var t1 = add(t0, unit(add(add(f, l, -0.75), n, -0.35)), 0.036 * HS);
    var t2 = add(t1, unit(add(add(f, l, -0.35), n, -0.55)), 0.03 * HS);
    var t3 = add(t2, unit(add(f, n, -0.9)), 0.024 * HS);
    var mid = fingers[1];
    return { f: f, n: n, l: l, hp: hp, fingers: fingers, thumb: [t0, t1, t2, t3], piv: piv,
      hook: add(mix3(mid[1], mid[2], 0.5), n, -0.014 * HS), rot: [Math.atan2(-f[1], f[2]), 0, 0] };
  }
  var HP = { L: handPts(ARM.L), R: handPts(ARM.R) };

  /* 骨架：身體、雙手、鐵鍊、薄片都用同一份定義，蒙皮索引才會一致 */
  function rig(M) {
    M.bone('root', null, [0, 0, 0])
      .bone('body', 'root', [0, 1.22, -0.02])
      .bone('hem', 'body', [0, 0.62, -0.04])
      .bone('spine', 'body', [0, 1.48, 0])
      .bone('chest', 'spine', [0, 1.72, 0.03])
      .bone('neck', 'chest', [0, 1.94, 0.07])
      .bone('head', 'neck', [0, 2.04, 0.12]);
    ['L', 'R'].forEach(function (k) {
      var A = ARM[k];
      M.bone('sh' + k, 'chest', A.S).bone('el' + k, 'sh' + k, A.E).bone('ha' + k, 'el' + k, A.W).bone('fg' + k, 'ha' + k, HP[k].piv);
    });
    M.bone('lant', 'fgR', HP.R.hook);                  // 提燈掛在右手彎起的手指上
    return M;
  }

  /* ---------- 用 three.js 基本幾何拼零件（鐵鍊、提燈），頂點屬性格式與雕塑網格相同 ---------- */
  var _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
  function Prims() { this.P = []; this.N = []; this.C = []; this.AM = []; this.AD = []; this.SI = []; this.SW = []; this.I = []; }
  /* o = { color: [r,g,b] 或 fn(x,y,z,out), rough, metal, emis, sheen, det, amt, ao, skin: fn(x,y,z) → [[骨頭索引, 權重], ...] } */
  Prims.prototype.add = function (geo, mtx, o) {
    var pos = geo.attributes.position, nr = geo.attributes.normal, base = this.P.length / 3, c = [0, 0, 0], i;
    _m3.getNormalMatrix(mtx);
    for (i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(mtx);
      _n.fromBufferAttribute(nr, i).applyMatrix3(_m3).normalize();
      this.P.push(_v.x, _v.y, _v.z); this.N.push(_n.x, _n.y, _n.z);
      if (typeof o.color === 'function') o.color(_v.x, _v.y, _v.z, c); else c = o.color;
      this.C.push(c[0], c[1], c[2]);
      this.AM.push(o.rough, o.metal || 0, o.emis || 0, o.sheen || 0);
      this.AD.push(o.det === 1 ? 1 : 0, o.det === 2 ? 1 : 0, o.amt !== undefined ? o.amt : 1, o.ao !== undefined ? o.ao : 1);
      var w = o.skin ? o.skin(_v.x, _v.y, _v.z) : [[0, 1]];
      for (var q = 0; q < 4; q++) { this.SI.push(w[q] ? w[q][0] : 0); this.SW.push(w[q] ? w[q][1] : 0); }
    }
    if (geo.index) for (i = 0; i < geo.index.count; i++) this.I.push(base + geo.index.getX(i));
    else for (i = 0; i < pos.count; i++) this.I.push(base + i);
  };
  Prims.prototype.geometry = function () {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(this.AM, 4));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(this.AD, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.SW, 4));
    g.setIndex(this.I);
    g.computeBoundingSphere();
    return g;
  };
  function M4(x, y, z, rx, ry, rz, sx, sy, sz) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
      new THREE.Vector3(sx || 1, sy || 1, sz || 1));
  }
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

  /* 柔和的圓形光暈貼圖（眼睛、火焰的光暈） */
  var glowTex = null;
  function getGlow() {
    if (glowTex) return glowTex;
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.5)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
    return glowTex;
  }

  /* ---------- 斗篷下擺：從腰部往下張開成鐘形，深褶，前短後長，末端撕成一條條 ---------- */
  var SK_TOP = 1.44, SK_N = 17, strips = (function () { var r = SG.rng(31), a = []; for (var i = 0; i < SK_N; i++) a.push(r()); return a; })();
  function hemY(th) {
    var back = 0.5 - 0.5 * Math.cos(th), k = ((th / TAU) % 1 + 1) % 1 * SK_N, i = Math.floor(k), f = k - i;
    var a = strips[i % SK_N], b = strips[(i + 1) % SK_N], s = f < 0.7 ? a : SG.lerp(a, b, (f - 0.7) / 0.3);
    return 0.34 - 0.24 * back - 0.24 * s;
  }
  /* th：繞身體的角度（0 = 正前方），v：0 腰部 → 1 下擺末端；ins = 往內縮（內層） */
  function skirtPt(th, v, ins) {
    var y = SK_TOP + (hemY(th) - SK_TOP) * v, e = Math.pow(v, 0.85);
    var pl = (0.008 + 0.05 * v) * Math.sin(9 * th + 1.3 * Math.sin(2 * th + 0.5)) + (0.004 + 0.014 * v) * Math.sin(19 * th + 2 * Math.sin(3 * th)) +
      0.02 * v * SG.SDF.noise3(Math.cos(th) * 2, Math.sin(th) * 2, v * 3);
    var rx = 0.215 + 0.4 * e + pl - ins, rz = 0.185 + 0.32 * e + pl - ins;
    return [Math.sin(th) * rx, y, Math.cos(th) * rz - 0.08 * Math.pow(v, 1.6)];
  }

  var def = kit.define('wraith', {
    height: 2.3,
    hit: [['chest', 0.36, [0, -0.08, 0.04]], ['head', 0.24, [0, 0.03, -0.02]], ['body', 0.36, [0, -0.15, 0]], ['hem', 0.42, [0, 0.0, 0.0]]],
    stride: 2.4,
    faceCam: 0.6,                                  // 盡量讓兜帽朝向鏡頭，看得到那兩點眼光
    mass: 1.3,
    dieDur: 1.6,
    actEvery: [7, 12], actDur: 1.6, actHit: 0.25,  // 特殊動作：張開雙臂、仰頭無聲尖嘯
    /* 掛點（表演用）：靜止姿勢下相對於該關節的偏移 */
    anchors: { eyes: ['head', [0, -0.005, 0.078]], lantern: ['lant', [0, -0.215 * LS, 0]], chest: ['chest', [0, -0.05, 0.15]] },

    build: function () {
      var N3 = SG.SDF.noise3;
      var M = rig(new SG.SDF.Model({ cell: 0.028, soft: 0.05, matSoft: 0.015, aoScale: 0.22, dispMax: 0.04 }));
      // 黑袍在夜景裡要留一點亮度（炭灰帶一點藍），否則整隻只剩剪影
      var cloth = SG.lin(0x5c5f6b), clothDk = SG.lin(0x32343d), dust = SG.lin(0x82828a);
      M.mat('cloak', { color: cloth, rough: 0.95, det: 1, amt: 1.0, sheen: 0.28 })
        .mat('lining', { color: SG.lin(0x1c1c22), rough: 0.95, det: 1, amt: 0.5, sheen: 0.1 })
        .mat('void', { color: SG.lin(0x010102), rough: 1 });
      var mott = kit.mottle(cloth, clothDk, 3, 1.6, 4);
      // 布料的皺褶：垂直拉長的雜訊（重力讓褶子順著往下）
      var rumple = function (x, y, z) { return 0.013 * N3(x * 7, y * 1.8, z * 7) + 0.005 * N3(x * 16 + 5, y * 9, z * 16); };
      var pleats = function (x, y, z) {
        var a = Math.atan2(x, z), k = SG.smooth(1.76, 1.4, y);
        return k * 0.02 * Math.sin(9 * a + 1.3 * Math.sin(2 * a + 0.5)) + rumple(x, y, z) * 0.7;
      };

      // ---- 軀幹：瘦削的胸口、微駝的背，斗篷從肩膀往下張開成鐘形（下半部藏在下擺薄片裡） ----
      var chestP = P.ellipsoid([0, 1.66, 0.03], [0.21, 0.2, 0.155]);
      var shoulP = P.ellipsoid([0, 1.8, 0.0], [0.28, 0.1, 0.17]);
      var bellP = P.cone([0, 1.66, 0.0], [0, 1.36, -0.01], 0.2, 0.275);
      M.add(chestP, { bone: 'chest', mat: 'cloak', color: mott, disp: rumple });
      M.add(shoulP, { bone: 'chest', mat: 'cloak', k: 0.09, color: mott, disp: rumple });
      M.add(P.ellipsoid([0, 1.77, -0.1], [0.19, 0.14, 0.12]), { bone: 'chest', mat: 'cloak', k: 0.1, color: mott });           // 駝背
      M.add(bellP, { bone: 'spine', mat: 'cloak', k: 0.12, color: mott, disp: pleats });
      [-1, 1].forEach(function (s) {
        M.add(P.sphere([s * 0.21, 1.81, 0.03], 0.095), { bone: s < 0 ? 'shL' : 'shR', mat: 'cloak', k: 0.07, color: mott });
      });

      // ---- 兜帽：尖頂往後垂，正面挖出深深的開口，裡面一片漆黑 ----
      M.add(P.cone([0, 1.8, 0.02], [0, 1.98, 0.08], 0.12, 0.11), { bone: 'neck', mat: 'cloak', k: 0.08, color: mott });
      M.add(P.ellipsoid([0, 1.92, 0.04], [0.235, 0.11, 0.19]), { bone: 'neck', mat: 'cloak', k: 0.09, color: mott, disp: rumple });  // 兜帽垂到肩上
      M.add(P.ellipsoid([0, 2.065, 0.09], [0.172, 0.21, 0.212]), { bone: 'head', mat: 'cloak', k: 0.06, color: mott, disp: rumple });
      M.add(P.cone([0, 2.16, 0.0], [0, 2.09, -0.21], 0.1, 0.022), { bone: 'head', mat: 'cloak', k: 0.07, color: mott });            // 帽尖
      M.add(P.ellipsoid([0, 2.04, 0.15], [0.125, 0.165, 0.165]), { bone: 'head', sub: true, mat: 'void', k: 0.02 });                // 兜帽內部
      M.add(P.ellipsoid([0, 2.03, 0.31], [0.1, 0.15, 0.1]), { bone: 'head', sub: true, mat: 'cloak', k: 0.04 });                    // 開口

      // ---- 袖子：上臂貼身、前臂張開成寬大的袖口，袖口挖空 ----
      ['L', 'R'].forEach(function (k) {
        var A = ARM[k], dir = unit(sub(A.W, A.E)), C = add(A.W, dir, -0.085);
        M.add(P.cone(A.S, A.E, 0.095, 0.085), { bone: 'sh' + k, mat: 'cloak', k: 0.07, color: mott, disp: rumple });
        M.add(P.cone(A.E, C, 0.085, 0.118), { bone: 'el' + k, mat: 'cloak', k: 0.04, color: mott, disp: rumple });
        M.add(P.cone(mix3(A.E, C, 0.4), add(C, dir, 0.12), 0.04, 0.075), { bone: 'el' + k, sub: true, mat: 'lining', k: 0.02 });
      });
      M.build();

      // ---- 雙手：另外用細格子雕（枯瘦的掌骨、長長的指節、黑色的尖指甲） ----
      var H = rig(new SG.SDF.Model({ cell: 0.0082, soft: 0.014, matSoft: 0.005, aoScale: 0.03, dispMax: 0.004 }));
      var skin = SG.lin(0x8d918a), skinDk = SG.lin(0x4c514e);
      H.mat('skin', { color: skin, rough: 0.55, det: 2, amt: 0.9, sheen: 0.12 })
        .mat('nail', { color: SG.lin(0x26231f), rough: 0.35 });
      var hm = kit.mottle(skin, skinDk, 30, 2.2, 7);
      var R = function (r) { return r * HS; };
      ['L', 'R'].forEach(function (k) {
        var h = HP[k], hp = h.hp, ha = 'ha' + k, fg = 'fg' + k;
        H.add(P.cone(hp(-0.09, 0.0, -0.003), hp(-0.005, 0, 0), R(0.022), R(0.018)), { bone: 'el' + k, mat: 'skin', color: hm });         // 前臂（大多藏在袖子裡）
        H.add(P.sphere(hp(0.0, 0.019, 0.004), R(0.01)), { bone: ha, mat: 'skin', k: R(0.01), color: hm });                                // 腕骨突起
        H.add(P.ellipsoid(hp(0.022, 0, -0.002), [R(0.026), R(0.011), R(0.022)], h.rot), { bone: ha, mat: 'skin', k: R(0.012), color: hm });  // 腕
        H.add(P.ellipsoid(hp(0.05, 0.0, -0.006), [R(0.031), R(0.008), R(0.034)], h.rot), { bone: ha, mat: 'skin', k: R(0.01), color: hm });  // 手掌（很薄）
        h.fingers.forEach(function (pts, i) {
          var b = [-0.025, -0.008, 0.009, 0.024][i];
          H.add(P.cone(hp(0.022, b * 0.45, 0.0), pts[0], R(0.0068), R(0.007)), { bone: ha, mat: 'skin', k: R(0.009), color: hm });       // 掌骨（手背上一條條突起）
          H.add(P.sphere(pts[0], R(0.0085)), { bone: fg, mat: 'skin', k: R(0.005), color: hm });                                       // 指根關節
          H.add(P.chain([pts[0].concat(R(0.0068)), pts[1].concat(R(0.006)), pts[2].concat(R(0.0052)), pts[3].concat(R(0.0044))]), { bone: fg, mat: 'skin', k: R(0.004), color: hm });
          H.add(P.sphere(pts[1], R(0.0074)), { bone: fg, mat: 'skin', k: R(0.004), color: hm });                                       // 指節
          H.add(P.sphere(pts[2], R(0.0064)), { bone: fg, mat: 'skin', k: R(0.003), color: hm });
          var d = unit(sub(pts[3], pts[2]));
          H.add(P.cone(add(pts[3], d, -R(0.006)), add(pts[3], d, R(0.012)), R(0.005), R(0.0022)), { bone: fg, mat: 'nail', k: R(0.002) });  // 尖指甲
        });
        var t = h.thumb;
        H.add(P.chain([t[0].concat(R(0.009)), t[1].concat(R(0.0068)), t[2].concat(R(0.0058)), t[3].concat(R(0.0046))]), { bone: ha, mat: 'skin', k: R(0.008), color: hm });
        H.add(P.sphere(t[1], R(0.0074)), { bone: ha, mat: 'skin', k: R(0.004), color: hm });
        var td = unit(sub(t[3], t[2]));
        H.add(P.cone(add(t[3], td, -R(0.005)), add(t[3], td, R(0.011)), R(0.0048), R(0.002)), { bone: ha, mat: 'nail', k: R(0.002) });
      });
      H.build();

      // ---- 下擺：外層與內層兩張單面薄片（內層較暗），末端長短不齊 ----
      var bi = M.boneIdx;
      var skirt = function (inner) {
        return function (u, v, out) {
          var th = inner ? Math.PI + u * TAU : 3 * Math.PI - u * TAU;
          var p = skirtPt(th, v, inner ? 0.006 : 0), w = SG.smooth(0.05, 0.75, v);
          out.p = p; out.mat = 'cloak';
          out.bones = [['body', 1 - w], ['hem', w]];
          out.ao = inner ? SG.lerp(0.25, 0.55, SG.smooth(0.1, 0.9, v)) : SG.lerp(0.4, 1, SG.smooth(0.0, 0.3, v));
          var c = [0, 0, 0];
          mott(p[0], p[1], p[2], c);
          var dk = SG.smooth(0.55, 1, v) * 0.55;        // 末端沾了灰，顏色淡一點
          c = mix3(c, dust, dk);
          out.color = inner ? mix3(c, clothDk, 0.6) : c;
        };
      };
      M.sheet(76, 20, skirt(false), { oneSided: true });
      M.sheet(76, 20, skirt(true), { oneSided: true });

      // ---- 袖口：下半圈的布垂下來、撕成長短不一的布條（雙面） ----
      ['L', 'R'].forEach(function (k) {
        var A = ARM[k], dir = unit(sub(A.W, A.E)), C = add(A.W, dir, -0.085), r2 = SG.rng(k === 'L' ? 5 : 9);
        var up = unit(cross(dir, [1, 0, 0])), Cc = add(C, dir, 0.035), cut = [];
        for (var i = 0; i < 8; i++) cut.push(r2());
        M.sheet(16, 6, function (u, v, out) {
          var th = -1.75 + 3.5 * u, ring = [Math.sin(th), -Math.cos(th)];
          var rad = add([ring[0], 0, 0], up, ring[1]), top = add(Cc, rad, 0.098);
          var ci = Math.min(7, Math.floor(u * 8)), L = (0.1 + 0.2 * Math.pow(Math.cos(th * 0.5), 2)) * (0.45 + 0.55 * cut[ci]);
          out.p = add(add(top, [0, -L * v, 0]), rad, 0.03 * v);
          out.mat = 'cloak'; out.bones = [['el' + k, 1]];
          out.ao = SG.lerp(0.5, 1, SG.smooth(0, 0.5, v));
          var c = [0, 0, 0]; mott(out.p[0], out.p[1], out.p[2], c);
          out.color = mix3(c, dust, SG.smooth(0.5, 1, v) * 0.45);
        });
      });

      // ---- 鐵鍊：一圈斜纏在身上（左胸高、右腰低），右前方垂下一小段 ----
      var smin = SG.SDF.smin;
      var torso = function (x, y, z) {
        var d = smin(chestP.d(x, y, z) - rumple(x, y, z), shoulP.d(x, y, z) - rumple(x, y, z), 0.09);
        return smin(d, bellP.d(x, y, z) - pleats(x, y, z), 0.12);
      };
      var grad = function (p) {
        var e = 0.004, dx = torso(p[0] + e, p[1], p[2]) - torso(p[0] - e, p[1], p[2]);
        var dy = torso(p[0], p[1] + e, p[2]) - torso(p[0], p[1] - e, p[2]), dz = torso(p[0], p[1], p[2] + e) - torso(p[0], p[1], p[2] - e);
        return unit([dx, dy, dz]);
      };
      var LR = 0.027, LT = 0.0078, OFF = LT + 0.006;
      var snap = function (p) { for (var it = 0; it < 8; it++) { var g = grad(p), d = torso(p[0], p[1], p[2]) - OFF; p = add(p, g, -d); } return p; };
      var tilt = -0.42, ct = Math.cos(tilt), st = Math.sin(tilt), loop = [];
      for (var i = 0; i < 96; i++) {
        var a = i / 96 * TAU, x = 0.34 * Math.sin(a), z = 0.3 * Math.cos(a);
        loop.push(snap([x * ct, 1.555 + x * st, z]));
      }
      for (var it = 0; it < 3; it++) {                // 去掉褶皺造成的抖動，再貼回表面
        loop = loop.map(function (p, j) { return snap(mix3(p, mix3(loop[(j + 95) % 96], loop[(j + 1) % 96], 0.5), 0.6)); });
      }
      var seg = [], tot = 0;
      for (i = 0; i < 96; i++) { var dl = Math.hypot.apply(null, sub(loop[(i + 1) % 96], loop[i])); seg.push(dl); tot += dl; }
      var pitch0 = 2 * (LR * 1.38 - LT), nL = Math.round(tot / pitch0), pitch = tot / nL;
      var links = [], acc = 0, si = 0;
      for (i = 0; i < nL; i++) {
        var want = i * pitch;
        while (acc + seg[si] < want) { acc += seg[si]; si++; }
        var pp = mix3(loop[si], loop[(si + 1) % 96], (want - acc) / seg[si]);
        links.push({ p: pp, t: unit(sub(loop[(si + 1) % 96], loop[si])), n: grad(pp) });
      }
      // 垂下的一小段：從右前方最低處沿著下擺往下
      var low = links[0], lowY = 9;
      links.forEach(function (L) { if (L.p[2] > 0.08 && L.p[0] > 0 && L.p[1] < lowY) { lowY = L.p[1]; low = L; } });
      var th0 = Math.atan2(low.p[0], low.p[2]), prev = low.p;
      for (i = 1; i <= 6; i++) {
        var y = low.p[1] - i * pitch * 0.97, v = SG.clamp((SK_TOP - y) / (SK_TOP - hemY(th0)), 0, 1);
        var sp = skirtPt(th0 + 0.02 * i, v, 0), rr = Math.hypot(sp[0], sp[2]) + OFF + 0.01;
        var tr = Math.max(rr, Math.hypot(prev[0], prev[2]) - 0.01), np = [Math.sin(th0) * tr, y, Math.cos(th0) * tr];
        var nb = np[1] > 1.25 ? grad(np) : unit([np[0], 0, np[2]]);
        links.push({ p: np, t: unit(sub(np, prev)), n: nb, tail: true });
        prev = np;
      }
      var CH = new Prims(), link = new THREE.TorusGeometry(LR, LT, 5, 9), rr2 = SG.rng(77);
      var ironC = SG.lin(0x4a4540), rustC = SG.lin(0x8a4a22), rustD = SG.lin(0x4a2a16);
      var mb = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
      links.forEach(function (L, j) {
        var b = unit(cross(L.t, L.n)), yv = j % 2 ? L.n : b, zv = unit(cross(L.t, yv)), tw = (rr2() - 0.5) * 0.4;
        yv = unit(add(yv, zv, tw)); zv = unit(cross(L.t, yv));
        X.fromArray(L.t); Y.fromArray(yv); Z.fromArray(zv);
        mb.makeBasis(X, Y, Z).multiply(new THREE.Matrix4().makeScale(1.38, 1, 1)).setPosition(L.p[0], L.p[1], L.p[2]);
        var k0 = rr2(), base = mix3(rustC, ironC, k0 * 0.8);
        CH.add(link, mb, {
          rough: 0.7, metal: 0.5, det: 2, amt: 0.35, ao: L.tail ? 1 : 0.85,
          color: function (x, y, z, out) { var n = SG.SDF.noise3(x * 60, y * 60, z * 60) * 0.5 + 0.5, c = mix3(base, rustD, n * 0.6); out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; },
          skin: function (x, y, z) {
            if (L.tail) { var w = SG.smooth(1.4, 1.0, y); return [[bi.spine, 1 - w], [bi.body, w]]; }
            var wc = SG.smooth(1.48, 1.7, y); return [[bi.chest, wc], [bi.spine, 1 - wc]];
          }
        });
      });

      // ---- 合併成一個蒙皮網格 ----
      var geos = [M.geometry, H.geometry, CH.geometry()].concat(M.sheets.map(function (s) { return s.geometry; }));
      M.geometry = merge(geos);
      M.sheets = [];
      M.stats = { verts: M.geometry.attributes.position.count, tris: M.geometry.index.count / 3, body: M.stats.tris, hands: H.stats.tris, links: links.length };
      def.model = M;

      // ---- 提燈：方形鐵框、四角錐頂蓋、提環；一根框柱斷了，玻璃只剩幾片碎片 ----
      var LN = new Prims(), IRON = SG.lin(0x2c2926), RUST = SG.lin(0x6a3a1e);
      var iron = function (x, y, z, out) {
        var n = SG.SDF.fbm3(x * 45 + 3, y * 45, z * 45, 2) * 0.5 + 0.5, k = SG.clamp((n - 0.38) * 2.4, 0, 1);
        out[0] = SG.lerp(IRON[0], RUST[0], k); out[1] = SG.lerp(IRON[1], RUST[1], k); out[2] = SG.lerp(IRON[2], RUST[2], k);
      };
      var O = { color: iron, rough: 0.66, metal: 0.65, det: 1, amt: 0.9 }, Oin = { color: iron, rough: 0.7, metal: 0.5, det: 1, amt: 0.9, ao: 0.6 };
      var hw = 0.047;
      LN.add(new THREE.TorusGeometry(0.02, 0.0042, 6, 16), M4(0, -0.021, 0, 0, Math.PI / 2, 0), O);                    // 提環
      LN.add(new THREE.SphereGeometry(0.009, 8, 6), M4(0, -0.045, 0), O);
      LN.add(new THREE.CylinderGeometry(0.011, 0.016, 0.022, 8), M4(0, -0.058, 0), O);                                // 小煙囪
      var cap = new THREE.ConeGeometry(0.072, 0.048, 4, 1).toNonIndexed(); cap.computeVertexNormals();
      LN.add(cap, M4(0, -0.09, 0, 0, Math.PI / 4, 0), O);                                                             // 四角錐頂蓋
      LN.add(new THREE.BoxGeometry(0.108, 0.008, 0.108), M4(0, -0.117, 0), O);
      LN.add(new THREE.BoxGeometry(0.112, 0.018, 0.112), M4(0, -0.272, 0), O);                                        // 底座
      LN.add(new THREE.BoxGeometry(0.1, 0.006, 0.1), M4(0, -0.284, 0), Oin);
      var post = new THREE.CylinderGeometry(0.0045, 0.0045, 1, 6);
      [[1, 1], [1, -1], [-1, -1]].forEach(function (q) { LN.add(post, M4(q[0] * hw, -0.19, q[1] * hw, 0, 0, 0, 1, 0.15, 1), O); });
      LN.add(post, M4(-hw, -0.14, hw, 0, 0, 0, 1, 0.045, 1), O);                                                       // 斷掉的框柱：上段
      LN.add(post, M4(-hw - 0.012, -0.243, hw + 0.01, 0.25, 0, 0.35, 1, 0.05, 1), O);                                   //            下段往外歪
      var bar = new THREE.BoxGeometry(1, 0.0055, 0.0055);
      LN.add(bar, M4(0, -0.2, -hw, 0, 0, 0, 2 * hw, 1, 1), O);
      LN.add(bar, M4(hw, -0.2, 0, 0, Math.PI / 2, 0, 2 * hw, 1, 1), O);
      LN.add(bar, M4(-hw, -0.2, 0, 0, Math.PI / 2, 0.12, 2 * hw * 0.6, 1, 1), O);                                     // 一根橫條斷了一半
      [[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(function (q) { LN.add(new THREE.SphereGeometry(0.008, 6, 4), M4(q[0] * 0.045, -0.286, q[1] * 0.045), O); });
      LN.add(new THREE.CylinderGeometry(0.022, 0.015, 0.012, 10), M4(0, -0.257, 0), Oin);                              // 燈油碟
      // 碎玻璃：幾片暗色、很光滑的三角片
      var shard = function (pts) {
        var g = new THREE.BufferGeometry(), a = [];
        pts.forEach(function (p) { a.push(p[0], p[1], p[2]); });
        for (var i = pts.length - 1; i >= 0; i--) a.push(pts[i][0], pts[i][1], pts[i][2]);
        g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals();
        return g;
      };
      var G = { color: SG.lin(0x0b0e10), rough: 0.05, metal: 0.0, det: 0, amt: 0, ao: 0.9 };
      LN.add(shard([[-hw, -0.12, -hw + 0.002], [hw, -0.12, -hw + 0.002], [0.01, -0.175, -hw + 0.002]]), new THREE.Matrix4(), G);
      LN.add(shard([[-hw, -0.262, -hw + 0.002], [-0.005, -0.262, -hw + 0.002], [-hw, -0.21, -hw + 0.002]]), new THREE.Matrix4(), G);
      LN.add(shard([[hw - 0.002, -0.12, hw], [hw - 0.002, -0.12, -0.01], [hw - 0.002, -0.16, hw]]), new THREE.Matrix4(), G);
      LN.add(shard([[hw - 0.002, -0.262, -hw], [hw - 0.002, -0.262, 0.02], [hw - 0.002, -0.228, -hw]]), new THREE.Matrix4(), G);
      def.lantern = { geometry: LN.geometry() };

      // ---- 自發光零件（每隻各有一份材質，才能各自閃爍、淡出） ----
      var e1 = new THREE.SphereGeometry(1, 12, 8), ep = [];
      [-1, 1].forEach(function (s) {
        var g = e1.clone().applyMatrix4(M4(s * 0.043, 0, 0, 0, 0, s * -0.28, 0.017, 0.0075, 0.008));
        var a = g.toNonIndexed().attributes.position.array; for (var i = 0; i < a.length; i++) ep.push(a[i]);
      });
      def.eyeGeo = new THREE.BufferGeometry(); def.eyeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
      var fp = [[0, 0], [0.012, 0.006], [0.0165, 0.02], [0.013, 0.036], [0.007, 0.054], [0.0015, 0.07], [0, 0.074]].map(function (q) { return new THREE.Vector2(q[0], q[1]); });
      def.flameGeo = new THREE.LatheGeometry(fp, 12);
    },

    spawn: function () {
      var inst = kit.instance(def.model, { detA: 'burlap', detB: 'skin', scaleA: 6, scaleB: 11, bumpA: 0.004, bumpB: 0.0012,
        rim: [0.16, 0.21, 0.34, 2.4], wave: [1.25, 0.12, 0.08, 1.5], tatter: [0.02, 0.75, 0.6, 2.3],
        charLight: 0.45 });   // 角色光打弱一點：全亮的話黑袍會變成灰藍色，少了幽魂的陰森
      var lan = kit.prop(def.lantern, { detA: 'rock', scaleA: 16, bumpA: 0.0015, rim: [0.1, 0.13, 0.2, 3.0] });
      kit.attach(inst, 'lant', lan, [0, 0, 0]);
      lan.scale.setScalar(LS);                           // 火焰與光暈都掛在提燈底下，會一起放大
      var addM = function (o) { return new THREE.MeshBasicMaterial(Object.assign({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }, o)); };
      var addS = function (c) { return new THREE.SpriteMaterial({ map: getGlow(), color: c.clone(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }); };
      var fx = inst.fx = { eye: addM({ color: EYE.clone() }), eyeG: addS(EYE_G), flame: addM({ color: FLAME.clone() }), core: addM({ color: CORE.clone() }), flameG: addS(FLAME_G) };
      var eyes = new THREE.Mesh(def.eyeGeo, fx.eye); eyes.position.set(0, -0.005, 0.078); eyes.frustumCulled = false;
      inst.bones.head.add(eyes);
      var eg = new THREE.Sprite(fx.eyeG); eg.scale.set(0.17, 0.1, 1); eg.position.set(0, -0.005, 0.08);
      inst.bones.head.add(eg);
      var fl = new THREE.Mesh(def.flameGeo, fx.flame); fl.position.set(0, -0.252, 0); fl.frustumCulled = false;
      var core = new THREE.Mesh(def.flameGeo, fx.core); core.scale.set(0.5, 0.6, 0.5); core.position.y = 0.002; fl.add(core);
      lan.add(fl);
      var fg = new THREE.Sprite(fx.flameG); fg.scale.set(0.36, 0.36, 1); fg.position.set(0, -0.215, 0);
      lan.add(fg);
      fx.flameMesh = fl; fx.eyeSprite = eg; fx.flameSprite = fg;
      return inst;
    },

    /* 懸浮：緩慢上下浮動 */
    move: function (m, dt) {
      m.y = m.alt + Math.sin(m.t * 0.8 + m.seed * 6) * 0.1 + (m.offY || 0);
    },

    /* m.t：時間、m.moveK：0 = 停下（尖嘯時）、m.act/actT：特殊動作、m.kick：受擊後仰、m.dieK：死亡進度 */
    animate: function (inst, m, dt) {
      kit.reset(inst);
      var B = inst.bones, t = m.t + m.seed * 40, go = m.moveK === undefined ? 1 : m.moveK;
      // 懸浮的呼吸感：整體微微起伏、上身輕晃
      B.root.position.y = 0.035 * Math.sin(t * 1.25);
      B.body.rotation.x = 0.07 * go + 0.03 * Math.sin(t * 0.61 + 2.3);
      B.body.rotation.z = 0.035 * Math.sin(t * 0.9);
      // 下擺：往後拖曳、緩緩翻動
      B.hem.rotation.x = 0.2 * go + 0.06 * Math.sin(t * 1.6);
      B.hem.rotation.z = 0.05 * Math.sin(t * 1.1 + 0.7);
      B.spine.rotation.x = 0.03 + 0.025 * Math.sin(t * 1.25 + 0.6);
      B.chest.rotation.x = 0.02 * Math.sin(t * 1.25 + 1.2);
      B.neck.rotation.x = -0.04;
      B.head.rotation.z = 0.12 * Math.sin(t * 0.47);                 // 頭慢慢歪向一邊，很詭異
      B.head.rotation.y = 0.16 * Math.sin(t * 0.31 + 1);
      // 雙手：往前探、緩緩漂移；左手手指慢慢收放
      B.shL.rotation.x = -0.06 + 0.09 * Math.sin(t * 0.8); B.shL.rotation.z = 0.05 * Math.sin(t * 1.37 + 1.1);
      B.elL.rotation.x = -0.06 + 0.07 * Math.sin(t * 0.8 + 0.8);
      B.haL.rotation.x = 0.1 * Math.sin(t * 0.8 + 1.5); B.haL.rotation.z = 0.08 * Math.sin(t * 0.53);
      B.fgL.rotation.x = 0.15 + 0.22 * Math.sin(t * 1.1);
      B.shR.rotation.x = 0.04 + 0.05 * Math.sin(t * 0.7 + 2); B.shR.rotation.z = 0.04 * Math.sin(t * 0.9 + 0.4);
      B.elR.rotation.x = 0.03 * Math.sin(t * 0.7 + 2.6);
      B.fgR.rotation.x = 0.04 * Math.sin(t * 1.3);
      var scream = 0;
      if (m.act === 1) {
        // 無聲尖嘯：張開雙臂、胸口後仰、頭往後仰，全身發抖
        var k = m.actT, a = SG.smooth(0, 0.16, k) * (1 - SG.smooth(0.78, 1, k)), tr = Math.sin(m.t * 53) * 0.025 * a;
        scream = a;
        B.root.position.y += 0.12 * a;
        B.shL.rotation.y += -0.85 * a; B.shL.rotation.z += -0.65 * a + tr; B.shL.rotation.x += -0.3 * a;
        B.shR.rotation.y += 0.85 * a; B.shR.rotation.z += 0.65 * a - tr; B.shR.rotation.x += -0.3 * a;
        B.elL.rotation.x += 0.15 * a; B.elR.rotation.x += 0.1 * a;
        B.haL.rotation.x += -0.3 * a; B.haR.rotation.x += -0.2 * a;
        B.fgL.rotation.x += -0.45 * a; B.fgR.rotation.x += -0.2 * a;
        B.spine.rotation.x += -0.12 * a; B.chest.rotation.x += -0.22 * a + tr;
        B.neck.rotation.x += -0.3 * a; B.head.rotation.x += -0.35 * a; B.head.rotation.z *= 1 - a;
        B.hem.rotation.x += 0.12 * a;
      }
      // 「靈魂鎖鏈」收緊：把提燈高高舉起、上身往後扯，越扯越抖（m.data.pull = 0..1，由 shows.js 設定）
      var pull = m.data && m.data.pull || 0;
      if (pull > 0) {
        var tq = Math.sin(m.t * 61) * 0.03 * pull;
        B.shR.rotation.x += -0.95 * pull + tq; B.shR.rotation.y += -0.5 * pull; B.shR.rotation.z += -0.35 * pull;
        B.elR.rotation.x += -0.55 * pull;
        B.shL.rotation.x += 0.25 * pull; B.shL.rotation.z += 0.2 * pull - tq;
        B.spine.rotation.x += -0.1 * pull; B.chest.rotation.x += -0.12 * pull + tq * 0.6;
        B.head.rotation.x += 0.3 * pull;
        B.root.position.y += 0.1 * pull;
      }
      // 受擊：上身往後一仰
      if (m.kick > 0) { B.chest.rotation.x -= 0.2 * m.kick; B.neck.rotation.x -= 0.15 * m.kick; }
      // 死亡：雙臂垂下、上身往前塌、整件斗篷癱軟著沉到地面
      if (m.dieK > 0) {
        var d = SG.smooth(0, 1, m.dieK);
        B.root.position.y -= (m.y || 0) / (m.size || 1) * SG.smooth(0, 0.85, m.dieK);
        B.root.scale.set(1 + 0.1 * d, 1 - 0.45 * d, 1 + 0.1 * d);
        B.hem.scale.set(1 + 0.35 * d, 1 - 0.25 * d, 1 + 0.35 * d);
        B.spine.rotation.x += 0.3 * d; B.chest.rotation.x += 0.35 * d; B.neck.rotation.x += 0.45 * d;
        B.shL.rotation.x += 0.8 * d; B.shR.rotation.x += 0.8 * d; B.shL.rotation.z += 0.2 * d; B.shR.rotation.z -= 0.2 * d;
        B.fgL.rotation.x -= 0.3 * d;
      }
      // 提燈：抵消整條手臂的轉動，保持垂直，再加上擺盪
      var q = QA.identity();
      ['root', 'body', 'spine', 'chest', 'shR', 'elR', 'haR', 'fgR'].forEach(function (n) { q.multiply(B[n].quaternion); });
      EU.set(0.14 * go + 0.1 * Math.sin(t * 1.9) + 0.25 * scream * Math.sin(m.t * 9), 0, 0.08 * Math.sin(t * 1.4 + 0.5) + 0.2 * scream);
      B.lant.quaternion.copy(q.invert()).multiply(QB.setFromEuler(EU));

      // 眼睛與火焰：閃爍；尖嘯時眼光暴漲；死亡時熄滅
      var F = inst.fx, alive = 1 - SG.smooth(0, 0.45, m.dieK || 0);
      var flick = 0.85 + 0.1 * Math.sin(m.t * 13.1) * Math.sin(m.t * 7.3 + 1) + 0.05 * Math.sin(m.t * 23.7);
      F.eye.color.copy(EYE).multiplyScalar(alive * (1 + 1.6 * scream) * (0.9 + 0.1 * Math.sin(m.t * 2.3)));
      F.eyeG.color.copy(EYE_G).multiplyScalar(alive * (1 + 2.2 * scream));
      var ch = m.data && m.data.charge || 0;             // 吸進提燈的能量（0 = 平常，1 以上 = 快炸了），由 shows.js 設定
      F.flame.color.copy(FLAME).multiplyScalar(alive * flick * (1 + 2.2 * ch));
      F.core.color.copy(CORE).multiplyScalar(alive * flick * (1 + 3 * ch));
      F.flameG.color.copy(FLAME_G).multiplyScalar(alive * (0.8 + 0.25 * flick) * (1 + 2.6 * ch));
      F.flameMesh.scale.set(1 - 0.06 * Math.sin(m.t * 11), 0.9 + 0.5 * (flick - 0.85), 1 - 0.06 * Math.cos(m.t * 9)).multiplyScalar(1 + 0.45 * ch);
      F.flameSprite.scale.setScalar(0.36 * (0.9 + 0.4 * (flick - 0.85)) * (1 + 1.25 * ch));
      F.flameMesh.rotation.z = 0.08 * Math.sin(m.t * 5.3);
      F.eyeSprite.scale.set(0.17 * (1 + 0.6 * scream), 0.1 * (1 + 0.6 * scream), 1);
    }
  });

  var QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), EU = new THREE.Euler();
  var EYE = new THREE.Color(0.55, 0.95, 1.05).multiplyScalar(5.5), EYE_G = new THREE.Color(0.22, 0.55, 0.75).multiplyScalar(0.9);
  var FLAME = new THREE.Color(0.2, 0.9, 1.35).multiplyScalar(2.2), CORE = new THREE.Color(0.8, 1.6, 1.8).multiplyScalar(3.0);
  var FLAME_G = new THREE.Color(0.12, 0.45, 0.65).multiplyScalar(1.1);
})();
