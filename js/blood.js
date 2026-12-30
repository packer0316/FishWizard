/* 血：受光的 3D 液體（古樹人「根脈纏繞」的貫穿用；書的墨水也走這套）。不用任何貼圖檔。
 *   血珠：一個實例化的小球網格（一次繪製），吃場景的燈、環境反射和角色光 —— 暗紅的體色、表面一點銳利的高光，
 *         薄薄的邊上透出一點紅（光穿過血）。飛得快的沿速度方向拉長一點（等於一幀的動態模糊）。
 *   血柱：動脈噴射是一串接連噴出的血珠，相鄰兩顆之間補一段拉長的球，接成一道連續的液柱；
 *         每一段連接在噴出後零點零幾秒斷開（表面張力把液柱掐成一顆顆，偶爾在中間留下一顆小的衛星血珠），
 *         所以靠近傷口是一道柱，飛遠了才散成大小不一的血珠。往下淌的細流也是同一套。
 *   血攤：落地的血珠在地上留下一攤（實例化的平面，著色器畫出不規則的邊、摔出來的指狀噴濺、周圍的衛星血點，
 *         斜著落地的往前拉長）；薄的地方偏紅、積厚的地方近黑，邊緣的弧面接住燈光（濕亮）。
 *         落在既有的血攤上就把那攤撐大，濺起幾顆小血珠 —— 一直滴的地方積成血泊。放一陣子之後滲進石縫：薄的地方先破碎，再整攤消失。
 * API（col = 反照率 [r, g, b]，線性，後面可以再接三個數 = 自體發光的顏色；省略 = 血）
 *   SG.blood.jet(src, o)        一陣動脈噴射。src(out) 每幀把傷口的世界座標寫進 out（THREE.Vector3，跟著身體動）；
 *                               o = { dir: [x, y, z] 噴的方向, v 初速（公尺／秒）, dur 秒, r 血柱半徑（公尺）, col }
 *   SG.blood.splash(x, y, z, o) 一把四散的血珠：o = { dir, cone 散開的角度（弧度）, n 顆數, v 最快的初速, r 最大的半徑, col }
 *   SG.blood.drip(src, o)       從 src 往下淌、滴：o = { rate 每秒幾滴, r, spread 散開的範圍, link 接成細流的機率, col }；
 *                               回傳把手：h.rate / h.link 可以隨時改，h.stop() 停掉
 *   SG.blood.clear()            全部清掉
 *   SG.blood.BLOOD / INK / SOUL 常用的顏色（血、書的墨水、幽魂會發光的靈質）
 * 目前關掉（SG.CFG.bloodDrops，config.js）；網址 ?blood=1／?blood=0 可以蓋過它 */
(function () {
  'use strict';
  var SG = window.SG, rnd = Math.random, TAU = Math.PI * 2;
  var B = SG.blood = {};
  // 遊戲是灰暗的調性：血是偏褐的暗紅（舊血、凝結的顏色），不是鮮紅
  var BLOOD = B.BLOOD = [0.072, 0.0095, 0.0068], INK = B.INK = [0.01, 0.012, 0.03];
  // 幽魂的靈質：會發光的液體（第 4～6 個數 = 自體發光的顏色，線性）。本體是近黑的青色，光從液體裡面透出來：
  // 厚的地方（血珠的中間、血攤的中央）最亮，薄的邊緣暗下去；落地之後光慢慢熄掉
  var SOUL = B.SOUL = [0.003, 0.018, 0.03, 0.045, 0.34, 0.7];
  function em(col, k, out, i) { var g = col.length > 3; out[i] = g ? col[3] * k : 0; out[i + 1] = g ? col[4] * k : 0; out[i + 2] = g ? col[5] * k : 0; }
  var GRAV = 9.8,
    DMAX = 1400,                 // 同時在空中的血珠
    SMAX = 600,                  // 地上的血攤
    FILM = 0.0042,               // 落地攤開之後的厚度（公尺）：一滴血攤成多大一片就看它（血珠為了遠景看得到放大過，這裡跟著加厚）
    LIFE = 7.5, SOAK = 1.8;      // 血攤留多久、滲進土裡要多久
  var drops = [], jets = [], drips = [], splats = [];
  var dMesh = null, cMesh = null, sMesh = null, aSh, aSk, aSe;
  var uT = { value: 0 };           // 時間（螢光點閃爍用）
  var moteD = 0, moteS = 0;        // 螢光粒子的額度（每秒補一些，不會一下子灑滿）
  var uVpH = { value: 1080 };       // 畫面高度（像素）：算血珠在畫面上有多大
  var M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), AX = new THREE.Vector3(),
    UP = new THREE.Vector3(0, 1, 0), SP = new THREE.Vector3(), COL = new THREE.Color();

  function norm3(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

  /* ---------- 材質 ---------- */
  // 血珠：標準 PBR（場景的燈、環境反射）＋一點角色光（夜景裡才看得到）＋光穿過薄血透出的紅。
  // blur = 飛行中的血珠：拉成一道的部分是動態模糊 —— 一次曝光裡血珠只在每個像素上停留一小段時間，所以越拉越淡、尾巴最淡
  // （跟電影裡噴血的樣子一樣：一條條半透明的細線，頭上一點亮）；液柱（還連在一起的）是實心的
  function dropMat(blur) {
    var m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, envMapIntensity: 1.5 });
    if (blur) { m.transparent = true; m.depthWrite = false; m.defines = { BLUR: '' }; }
    m.onBeforeCompile = function (sh) {
      // 每一個實例是一顆膠囊：上下兩個半球沿 y 軸各推開 aHL（以半徑為 1）—— 液柱接起來是平順的一管，飛散的血珠拉成一次曝光掃過的形狀
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aHL;\nattribute vec3 aEm;\nvarying vec3 vEm;\n#ifdef BLUR\nuniform float uVpH;\nvarying vec3 vBlr;\n#endif')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vEm = aEm;
transformed.y += sign(position.y) * aHL;
#ifdef BLUR
  // 畫面上的半徑（像素）。遠景的血珠不到一個像素：至少畫成大約一個像素寬、而且不做動態模糊的淡化（底片上遠處的細小血點也是一個個暗點）
  float rPx = length(instanceMatrix[0].xyz) * projectionMatrix[1][1] * uVpH * 0.5 / max(-(modelViewMatrix * instanceMatrix[3]).z, 0.05);
  transformed.xz *= max(1.0, 0.6 / max(rPx, 1e-3));
  vBlr = vec3(1.0 / (1.0 + aHL), transformed.y / (1.0 + aHL), smoothstep(1.2, 4.0, rPx));
#endif`);
      var su = SG.cmat.charLight();
      sh.uniforms.uVpH = uVpH;
      sh.uniforms.uCharKey = su.uCharKey; sh.uniforms.uCharDir = su.uCharDir; sh.uniforms.uCharAmb = su.uCharAmb;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uCharKey;\nuniform vec4 uCharAmb;\nuniform vec3 uCharDir;\nvarying vec3 vEm;\n#ifdef BLUR\nvarying vec3 vBlr;\n#endif')
        // 會發光的液體（靈質）：光從裡面透出來，正對鏡頭的中間最厚最亮，往邊緣暗下去
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEm * (0.12 + 0.88 * pow(clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.2));')
        // 拉得越長越淡（直徑 / 全長 = 這一點被蓋住的時間比例；開根號再留個底，遠景才看得到），往尾巴漸漸淡掉
        .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef BLUR
  diffuseColor.a *= mix(0.85, clamp(pow(vBlr.x, 0.5), 0.3, 1.0) * mix(smoothstep(-1.05, 0.55, vBlr.y), 1.0, vBlr.x), vBlr.z);
#endif`)
        // 掃過的血珠在兩側停留的時間比中線短（弦長 ∝ 朝向鏡頭的程度）：拉長的血痕邊緣是軟的，不是一根玻璃管
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef BLUR
  diffuseColor.a *= mix(1.0, clamp(abs(dot(normal, normalize(vViewPosition))) * 1.25, 0.0, 1.0), (1.0 - vBlr.x) * vBlr.z);
#endif`)
        .replace('#include <aomap_fragment>', `{
  IncidentLight cl; cl.direction = uCharDir; cl.color = uCharKey.rgb * uCharKey.a * 0.5; cl.visible = true;
  RE_Direct( cl, geometry, material, reflectedLight );
  RE_IndirectDiffuse( uCharAmb.rgb * uCharAmb.a, geometry, material, reflectedLight );
}
#include <aomap_fragment>`)
        .replace('#include <output_fragment>', `{
  float NdV = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  outgoingLight += diffuseColor.rgb * (0.01 + 0.06 * pow(1.0 - NdV, 2.0));
}
#include <output_fragment>`);
    };
    m.customProgramCacheKey = function () { return blur ? 'blood-drop-b' : 'blood-drop'; };
    SG.pcap.light(m, { row: 0.5, env: 1.5 });
    return m;
  }

  // 血攤：每一攤是一張平貼地面的方片，形狀全在著色器裡算（不規則的邊、指狀噴濺、衛星血點、滲進土裡）
  var SPLAT_HEAD = `
attribute vec4 aSh;
attribute vec4 aSk;
attribute vec3 aEm;
varying vec3 vEm;
varying vec4 vSh;
varying vec4 vSk;
varying vec2 vQ;
varying vec2 vW;
`;
  var SPLAT_FHEAD = `
uniform sampler2D uNoiseT;
uniform float uT;
varying vec3 vEm;    // 自體發光（會發光的液體才有；隨時間熄掉）
varying vec4 vSh;    // 亂數種子, 攤開的進度 0..1, 摔得多用力（指狀噴濺與衛星血點）, 滲進土裡的進度 0..1
varying vec4 vSk;    // 積成血泊的程度 0..1（邊比較圓滑、沒有噴濺）, 邊緣弧面的高度（公尺）, 斜著落地的程度 0..1, -
varying vec2 vQ;     // 方片上的座標（以這攤的半徑為 1；+x = 落地時往前的方向）
varying vec2 vW;     // 世界座標 xz
float bH(float n) { return fract(sin(n) * 43758.5453); }
float gH = 0.0, gA = 0.0, gT = 0.0;
`;
  var SPLAT_SHAPE = `
{
  float sd = vSh.x, spl = vSh.z, pool = vSk.x, tail = vSk.z;
  float R = 0.3 + 0.7 * sqrt(vSh.y);                                   // 落地的一瞬間從小攤開
  vec2 q = vQ;
  float r = length(q);
  vec2 dir = q / max(r, 1e-4);
  // 輪廓：兩層雜訊讓邊不規則（積成血泊的比較圓滑）
  float n1 = texture2D(uNoiseT, q * 0.21 + sd * 7.31).r - 0.5;
  float n2 = texture2D(uNoiseT, q * 0.63 + sd * 3.17).g - 0.5;
  float edge = R * (1.0 + n1 * mix(0.5, 0.22, pool) + n2 * mix(0.3, 0.07, pool));
  // 指狀的噴濺：摔得越用力越多、越長；斜著落地的往前（+x）甩得比較長
  float fing = 0.0;
  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    float a = bH(sd * 13.1 + fi * 7.7) * 6.2832;
    vec2 d = vec2(cos(a), sin(a));
    float len = (0.1 + 0.6 * bH(sd * 5.3 + fi * 3.3)) * (0.7 + 1.8 * max(d.x, 0.0) * tail) * step(fi, 3.0 + spl * 11.0);
    fing = max(fing, len * pow(max(dot(dir, d), 0.0), 40.0 + 90.0 * bH(sd + fi * 1.9)));
  }
  edge += fing * (0.3 + 0.7 * spl) * R * (1.0 - pool);
  gT = clamp(1.0 - r / edge, 0.0, 1.0);                                // 離邊多遠（中央 = 1）：發光的液體越厚越亮
  float h = clamp((edge - r) / (0.07 * edge + 0.012), 0.0, 1.0);
  h = sqrt(h);                                                         // 表面張力：邊緣的弧面很陡，中間平平的
  // 衛星血點：散在四周（斜著落地的集中在前方）
  for (int j = 0; j < 12; j++) {
    float fj = float(j);
    float a = (bH(sd * 17.9 + fj * 5.1) - 0.5) * mix(6.2832, 1.9, tail);
    float dd = R * (1.3 + 0.9 * bH(sd * 2.7 + fj)) * (1.0 + 0.9 * tail * cos(a));
    vec2 c = vec2(cos(a), sin(a)) * dd;
    float s = R * (0.025 + 0.07 * bH(sd * 9.1 + fj * 1.7)) * step(fj, 1.5 + spl * 11.0);
    float hs = clamp((s - length(q - c)) / (0.3 * s + 0.003), 0.0, 1.0);
    h = max(h, sqrt(hs) * 0.75 * (1.0 - pool));
  }
  // 滲進土裡：薄的地方先破成一塊塊，再整攤消失
  float soak = texture2D(uNoiseT, vW * 1.3 + sd).r * 0.65 + h * 0.45;
  h *= smoothstep(vSh.w * 1.15 - 0.06, vSh.w * 1.15 + 0.02, soak);
  gH = h;
  float fw = fwidth(h) + 1e-4;
  gA = smoothstep(0.0, fw * 1.4, h);
  if (gA < 0.004) discard;
}
`;
  function splatMat() {
    var m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0, envMapIntensity: 1.3,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uNoiseT = { value: SG.assets.tex.noise };
      sh.uniforms.uT = uT;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + SPLAT_HEAD)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSh = aSh; vSk = aSk; vEm = aEm; vQ = position.xz;\nvW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + SPLAT_FHEAD)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + SPLAT_SHAPE)
        // 薄的地方透出血的紅，積厚的地方吸光變得近黑
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.6, 0.6, smoothstep(0.12, 0.9, gH));\ndiffuseColor.a *= gA;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.32, 0.1, smoothstep(0.04, 0.45, gH));')
        // 發光的液體：積得厚的中央最亮，往邊緣暗下去，甩出去的細點只剩一點微光；亮度斑駁（液體厚薄不一）
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vEm.b + vEm.g > 0.0) {
  totalEmissiveRadiance += vEm * (0.05 + 0.95 * pow(gT, 1.4)) * (0.55 + 0.9 * texture2D(uNoiseT, vW * 2.3 + vSh.x).g);
  // 懸在液體裡的螢光點：一格一格（約 4 公分）隨機放一顆，各自忽明忽暗
  vec2 cw = vW * 26.0, ci = floor(cw), cf = fract(cw) - 0.5;
  float hr = bH(dot(ci, vec2(12.9898, 78.233)) + vSh.x * 3.7);
  vec2 off = (vec2(bH(hr * 71.3), bH(hr * 33.9)) - 0.5) * 0.55;
  float tw = 0.5 + 0.5 * sin(uT * (2.0 + 5.0 * hr) + hr * 40.0);
  float spk = step(0.7, hr) * smoothstep(0.2, 0.02, length(cf - off)) * tw * tw;
  totalEmissiveRadiance += vEm * spk * 3.2 * smoothstep(0.0, 0.35, gT + gH * 0.25);
}`)
        // 邊緣的弧面：拿厚度當高度，用螢幕空間的導數擾動法線（跟 three.js 的凹凸貼圖同一套公式）
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float H = gH * vSk.y;
  vec3 sp = -vViewPosition;
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 R1 = cross(sy, normal), R2 = cross(normal, sx);
  float det = dot(sx, R1);
  vec2 dH = vec2(dFdx(H), dFdy(H));
  normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2));
}`);
    };
    m.customProgramCacheKey = function () { return 'blood-splat'; };
    SG.pcap.light(m, { env: 1.3 });
    return m;
  }

  B.init = function (scene) {
    var q = SG.qs.get('blood');
    if (dMesh || !(q !== null ? q !== '0' : SG.CFG.bloodDrops)) return;      // 關掉的時候網格、著色器都不建，jet／splash／drip 也就沒有作用
    // 球的經線切成奇數段：赤道上沒有頂點，上下兩半才能乾淨地推開成膠囊
    function capGeo(n) {
      var g = new THREE.SphereGeometry(1, 8, 5), a = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aHL', a);
      var e = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); e.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aEm', e);
      return g;
    }
    cMesh = new THREE.InstancedMesh(capGeo(DMAX * 2), dropMat(false), DMAX * 2);   // 液柱、細流（連在一起的）
    dMesh = new THREE.InstancedMesh(capGeo(DMAX), dropMat(true), DMAX);           // 飛散的血珠
    [cMesh, dMesh].forEach(function (m) {
      m.count = 0; m.frustumCulled = false; m.castShadow = false;
      m.setColorAt(0, COL.setRGB(1, 1, 1));
      scene.add(m);
    });
    dMesh.renderOrder = 3;
    var g = new THREE.PlaneGeometry(4, 4); g.rotateX(-Math.PI / 2);   // 方片的半寬 = 2 個半徑：指狀噴濺和衛星血點會甩出去
    aSh = new THREE.InstancedBufferAttribute(new Float32Array(SMAX * 4), 4); aSh.setUsage(THREE.DynamicDrawUsage);
    aSk = new THREE.InstancedBufferAttribute(new Float32Array(SMAX * 4), 4); aSk.setUsage(THREE.DynamicDrawUsage);
    aSe = new THREE.InstancedBufferAttribute(new Float32Array(SMAX * 3), 3); aSe.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSh', aSh); g.setAttribute('aSk', aSk); g.setAttribute('aEm', aSe);
    sMesh = new THREE.InstancedMesh(g, splatMat(), SMAX);
    sMesh.count = 0; sMesh.frustumCulled = false; sMesh.castShadow = false; sMesh.receiveShadow = true;
    sMesh.renderOrder = 2;                                             // 畫在魔法陣（renderOrder 1）上面
    sMesh.setColorAt(0, COL.setRGB(1, 1, 1));
    scene.add(sMesh);
  };

  /* ---------- 發射 ---------- */
  function addDrop(x, y, z, vx, vy, vz, r, col, prev, brk, rb) {
    if (drops.length >= DMAX) return null;
    var d = { x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, r: r, col: col, prev: prev || null, brk: brk || 0, rb: rb || 0, age: 0, dead: false,
      asp: 0.8 + 0.5 * rnd(), ph: rnd() * TAU, wf: 18 + 14 * rnd() };   // 飛行中的血珠不是正圓：長短軸比例各不相同、還會晃
    drops.push(d);
    return d;
  }
  B.jet = function (src, o) {
    o = o || {};
    if (!dMesh) return;
    jets.push({ src: src, dir: norm3(o.dir || [0, 1, 0]), v: o.v || 4, dur: o.dur || 0.18, r: o.r || 0.02, spray: o.spray !== undefined ? o.spray : 3, col: o.col || BLOOD, t: 0, last: null, acc: 0, wob: rnd() * TAU });
  };
  B.splash = function (x, y, z, o) {
    o = o || {};
    if (!dMesh) return;
    var dir = norm3(o.dir || [0, 1, 0]), cone = o.cone !== undefined ? o.cone : 1.0, n = Math.min(o.n || 20, DMAX * 0.9 - drops.length), v = o.v || 4, r0 = o.r || 0.02, col = o.col || BLOOD;
    // 跟 dir 垂直的兩個軸
    var ux = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    var ax = norm3([dir[1] * ux[2] - dir[2] * ux[1], dir[2] * ux[0] - dir[0] * ux[2], dir[0] * ux[1] - dir[1] * ux[0]]);
    var bx = [dir[1] * ax[2] - dir[2] * ax[1], dir[2] * ax[0] - dir[0] * ax[2], dir[0] * ax[1] - dir[1] * ax[0]];
    for (var i = 0; i < n; i++) {
      var th = cone * Math.sqrt(rnd()), ph = rnd() * TAU, ct = Math.cos(th), st = Math.sin(th);
      var ex = Math.cos(ph) * st, ey = Math.sin(ph) * st;
      var dx = dir[0] * ct + ax[0] * ex + bx[0] * ey, dy = dir[1] * ct + ax[1] * ex + bx[1] * ey, dz = dir[2] * ct + ax[2] * ex + bx[2] * ey;
      var k = Math.pow(rnd(), 2.6), sp = v * (0.3 + 0.7 * rnd());        // 小的多、大的少（真的噴濺大多是細小的血點，只有幾顆大的）
      addDrop(x + (rnd() - 0.5) * r0 * 3, y + (rnd() - 0.5) * r0 * 3, z + (rnd() - 0.5) * r0 * 3, dx * sp * (1.15 - 0.4 * k), dy * sp * (1.15 - 0.4 * k), dz * sp * (1.15 - 0.4 * k), r0 * (0.12 + 0.88 * k), col);
    }
  };
  B.drip = function (src, o) {
    o = o || {};
    var h = { src: src, rate: o.rate || 10, r: o.r || 0.012, spread: o.spread || 0.1, link: o.link || 0, col: o.col || BLOOD, acc: rnd(), last: null, on: true,
      stop: function () { this.on = false; } };
    if (dMesh) drips.push(h);
    return h;
  };
  B.clear = function () { drops.length = 0; jets.length = 0; drips.length = 0; splats.length = 0; };

  /* ---------- 落地 ---------- */
  function splashUp(d, k) {
    var n = 1 + Math.floor(rnd() * 3 * k);
    for (var i = 0; i < n; i++) {
      var a = rnd() * TAU, sp = 0.4 + rnd() * 1.2 * k;
      addDrop(d.x + Math.cos(a) * d.r, d.r * 0.6, d.z + Math.sin(a) * d.r, Math.cos(a) * sp + d.vx * 0.15, 0.6 + rnd() * 1.3 * k, Math.sin(a) * sp + d.vz * 0.15, d.r * (0.2 + 0.2 * rnd()), d.col);
    }
  }
  function land(d) {
    var vh = Math.hypot(d.vx, d.vz), vv = Math.max(0.1, -d.vy), sp = Math.hypot(vh, vv);
    var vol = 4.18879 * d.r * d.r * d.r, i, s;
    // 落在既有的血攤上：撐大那一攤（一直滴的地方積成血泊），偶爾濺起幾顆小血珠
    for (i = splats.length - 1; i >= 0; i--) {
      s = splats[i];
      if (s.soak > 0 || s.col !== d.col) continue;
      var R = Math.sqrt(s.A / Math.PI), dx = d.x - s.x, dz = d.z - s.z, rr = d.r < 0.011 ? R * 1.5 + 0.05 : R * 0.8;   // 細小的血霧落在附近就算進那一攤（不另外佔一個名額）
      if (dx * dx + dz * dz < rr * rr) {
        s.A = Math.min(s.Amax, s.A + vol / FILM * 0.8);
        s.pool = Math.min(1, s.pool + vol / FILM / s.A0 * 0.06);
        s.life = Math.max(s.life, s.age + LIFE * 0.8);
        if (d.r > 0.009 && sp > 2.2 && rnd() < 0.7) splashUp(d, Math.min(1, sp / 6));
        return;
      }
    }
    if (splats.length >= SMAX) {                                                  // 滿了：最小的那攤讓出來（不是最舊的：最早、最大的血泊要留著）
      var mi = 0;
      for (i = 1; i < splats.length; i++) if (splats[i].A < splats[mi].A) mi = i;
      if (splats[mi].A > vol / FILM) return;
      splats.splice(mi, 1);
    }
    var ob = Math.min(1, vh / vv / 2.2);                                          // 斜著落地的程度
    var A0 = vol / FILM * (0.5 + 0.12 * Math.min(sp, 7));                         // 摔得用力的攤得比較開
    splats.push({ x: d.x, z: d.z, yaw: Math.atan2(-d.vz, d.vx), A: A0, A0: A0, Amax: Math.max(A0 * 30, 0.9), el: 1 + 0.9 * ob,
      seed: rnd() * 100, spl: Math.min(1, Math.max(0, (sp - 1.5) / 5)) * (0.5 + 0.5 * rnd()), pool: 0, tail: ob, age: 0, life: LIFE + rnd() * 1.5, soak: 0,
      col: d.col, tg: 0.06 + 0.05 * rnd() });
    if (d.r > 0.014 && sp > 3.5 && rnd() < 0.5) splashUp(d, 0.6);
  }

  /* ---------- 每幀 ---------- */
  var SRC = new THREE.Vector3();
  B.update = function (dt) {
    if (!dMesh || !(dt > 0)) return;
    var i, k, d, j, h;
    // 動脈噴射：一下子衝出來、慢慢弱下去；方向微微擺動，血柱才會像水管一樣甩出一道弧
    for (i = jets.length - 1; i >= 0; i--) {
      j = jets[i]; j.t += dt;
      var u = j.t / j.dur;
      if (u >= 1) { jets.splice(i, 1); continue; }
      var e = u < 0.18 ? SG.smooth(0, 0.18, u) : Math.pow(1 - (u - 0.18) / 0.82, 1.2);
      j.src(SRC);
      var sp = j.v * (0.3 + 0.7 * e), rr = j.r * (0.55 + 0.45 * e);
      j.acc += sp * dt / (rr * 1.1);
      var n = Math.min(10, Math.floor(j.acc)); j.acc -= n;
      for (k = 0; k < n; k++) {
        var tau = dt * (1 - (k + 1) / n), w = j.wob + j.t * 17;
        var dx = j.dir[0] + 0.07 * Math.sin(w), dy = j.dir[1], dz = j.dir[2] + 0.07 * Math.cos(w * 1.3);
        var l = Math.hypot(dx, dy, dz);
        var vx = dx / l * sp + (rnd() - 0.5) * 0.12, vy = dy / l * sp + (rnd() - 0.5) * 0.12, vz = dz / l * sp + (rnd() - 0.5) * 0.12;
        var prev = j.last && !j.last.dead && j.last.age < 0.25 ? j.last : null;
        var px = SRC.x + vx * tau, py = SRC.y + vy * tau - 0.5 * GRAV * tau * tau, pz = SRC.z + vz * tau;
        d = addDrop(px, py, pz, vx, vy - GRAV * tau, vz, rr * (0.95 + 0.1 * rnd()), j.col, prev, (0.12 + 0.2 * rnd()) * (0.6 + 0.6 * e));
        if (d) { d.age = tau; j.last = d; }
        // 液柱周圍的血霧：細小的血珠，速度跟液柱差不多、往旁邊散開一點
        for (var q = 0; q < j.spray && drops.length < DMAX * 0.8; q++) {         // 快滿的時候先省掉血霧：液柱和往下淌的不能斷
          var f = 0.8 + 0.3 * rnd(), jx = (rnd() - 0.5) * 1.4, jy = (rnd() - 0.5) * 1.0, jz = (rnd() - 0.5) * 1.4;
          addDrop(px, py, pz, vx * f + jx, vy * f + jy, vz * f + jz, rr * (0.12 + 0.3 * rnd() * rnd()), j.col);
        }
      }
    }
    // 往下淌、滴
    for (i = drips.length - 1; i >= 0; i--) {
      h = drips[i];
      if (!h.on) { drips.splice(i, 1); continue; }
      h.acc += h.rate * dt;
      if (h.acc < 1) continue;
      h.src(SRC);
      while (h.acc >= 1) {
        h.acc -= 1;
        // 細流：從同一個點一直往下流的一道細細的血線，流下去三、四十公分才被表面張力掐成一顆顆（每一節縮成一滴，比血線粗一倍）；
        // 斷流的時候是一滴一滴從身體底下不同的地方掉下來
        var lk = h.last && !h.last.dead && h.last.age < 0.15 && rnd() < h.link;
        var ox = lk ? h.last.x0 : SRC.x + (rnd() - 0.5) * h.spread, oz = lk ? h.last.z0 : SRC.z + (rnd() - 0.5) * h.spread;
        if (lk) d = addDrop(ox, SRC.y, oz, (rnd() - 0.5) * 0.04, -0.7 - rnd() * 0.3, (rnd() - 0.5) * 0.04, h.r * 0.42, h.col, h.last, 0.16 + rnd() * 0.2, h.r * (0.75 + 0.4 * rnd()));
        else d = addDrop(ox, SRC.y, oz, (rnd() - 0.5) * 0.08, -0.3 - rnd() * 0.3, (rnd() - 0.5) * 0.08, h.r * (0.7 + 0.5 * rnd()), h.col);
        if (d) { d.x0 = ox; d.z0 = oz; h.last = d; }
      }
    }
    // 血珠：重力、一點點空氣阻力；液柱的連接到時間就斷開
    var dr = Math.exp(-0.25 * dt), FX = SG.fx, e3 = [0, 0, 0];
    uT.value += dt;
    moteD = Math.min(5, moteD + dt * 240); moteS = Math.min(4, moteS + dt * 110);
    for (i = drops.length - 1; i >= 0; i--) {
      d = drops[i];
      d.age += dt;
      d.vy -= GRAV * dt; d.vx *= dr; d.vz *= dr;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.prev && (d.prev.dead || d.age > d.brk)) {
        var p = d.prev;
        if (!p.dead && rnd() < 0.3) addDrop((p.x + d.x) / 2, (p.y + d.y) / 2, (p.z + d.z) / 2, (p.vx + d.vx) / 2, (p.vy + d.vy) / 2, (p.vz + d.vz) / 2, Math.min(p.r, d.r) * 0.35, d.col);
        d.prev = null;
        if (d.rb) d.r = d.rb;                                                       // 細流斷開的那一節縮成一滴
        else if (d.r > 0.012 && rnd() < 0.7) {                                      // 液柱斷開的一截多半再碎成兩三顆大小不一的（體積不變）
          var nn = rnd() < 0.4 ? 3 : 2, rs = d.r * 1.2 / Math.cbrt(nn);
          d.r = rs * (0.8 + 0.4 * rnd());
          for (k = 1; k < nn; k++) addDrop(d.x - d.vx * 0.01 * k, d.y - d.vy * 0.01 * k, d.z - d.vz * 0.01 * k,
            d.vx * (0.93 + 0.1 * rnd()) + (rnd() - 0.5) * 0.6, d.vy * (0.93 + 0.1 * rnd()) + (rnd() - 0.5) * 0.5, d.vz * (0.93 + 0.1 * rnd()) + (rnd() - 0.5) * 0.6,
            rs * (0.6 + 0.5 * rnd()), d.col);
        } else d.r *= 1.2;
      }
      // 會發光的液體一路掉出細小的螢光粒子（跟著飛一小段、往上飄、慢慢熄掉）
      if (FX && d.col.length > 3 && moteD >= 1 && rnd() < dt * 10) {
        moteD -= 1; em(d.col, 2.4, e3, 0);
        FX.emit(d.x + (rnd() - 0.5) * d.r * 3, d.y + (rnd() - 0.5) * d.r * 3, d.z + (rnd() - 0.5) * d.r * 3,
          d.vx * (0.15 + 0.3 * rnd()) + (rnd() - 0.5) * 0.4, d.vy * (0.1 + 0.2 * rnd()) + rnd() * 0.3, d.vz * (0.15 + 0.3 * rnd()) + (rnd() - 0.5) * 0.4,
          0.7 + rnd() * 0.7, 0.08 + rnd() * 0.05, 0.02, e3[0], e3[1], e3[2], FX.S.GLOW, -0.35, 1.8, 0, 0, 0, undefined, 0, 0.05, 1.2);
      }
      if (d.y <= d.r * 0.4 && d.vy < 0) { land(d); d.dead = true; }
      else if (d.age > 4) d.dead = true;
      if (d.dead) { drops[i] = drops[drops.length - 1]; drops.pop(); }
    }
    // 血攤：攤開 → 留著 → 滲進土裡
    for (i = splats.length - 1; i >= 0; i--) {
      var s = splats[i];
      s.age += dt;
      // 發光的那攤：螢光粒子從液面慢慢往上飄（大攤的飄得多，光熄掉就不飄了）
      if (FX && s.col.length > 3 && moteS >= 1 && !s.soak && rnd() < dt * Math.min(6, 0.5 + s.A * 60) * Math.exp(-s.age / 2.5)) {
        var ra = Math.sqrt(s.A / Math.PI) * 0.75 * Math.sqrt(rnd()), aa = rnd() * TAU;
        moteS -= 1; em(s.col, 2.2, e3, 0);
        FX.emit(s.x + Math.cos(aa) * ra, 0.04, s.z + Math.sin(aa) * ra, (rnd() - 0.5) * 0.15, 0.12 + rnd() * 0.3, (rnd() - 0.5) * 0.15,
          1.2 + rnd() * 1.2, 0.07 + rnd() * 0.05, 0.025, e3[0], e3[1], e3[2], FX.S.GLOW, -0.18, 0.8, 0, 0, 0, undefined, 0, 0.25, 1.2);
      }
      if (s.age > s.life) { s.soak = Math.min(1, (s.age - s.life) / SOAK); if (s.soak >= 1) { splats.splice(i, 1); continue; } }
    }
  };

  /* ---------- 寫進繪製緩衝 ---------- */
  // 一顆膠囊：兩端的球心在 a、b，半徑 r；asp = 沿軸拉長的比例（體積不變，飛行中的血珠會晃）
  function putSeg(mesh, n, ax, ay, az, bx, by, bz, r, asp) {
    asp = asp || 1;
    var lx = bx - ax, ly = by - ay, lz = bz - az, L = Math.hypot(lx, ly, lz);
    P.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    if (L > 1e-5) { AX.set(lx / L, ly / L, lz / L); Q.setFromUnitVectors(UP, AX); } else Q.identity();
    var rw = r / Math.sqrt(asp);
    SC.set(rw, r * asp, rw);
    mesh.geometry.attributes.aHL.array[n] = L / 2 / (r * asp);
    M4.compose(P, Q, SC);
    mesh.setMatrixAt(n, M4);
  }
  B.build = function () {
    if (!dMesh) return;
    if (SG.gfx && SG.gfx.renderer) uVpH.value = SG.gfx.renderer.domElement.height || 1080;
    var n = 0, c = 0, i, d, p, s, cE = cMesh.geometry.attributes.aEm.array, dE = dMesh.geometry.attributes.aEm.array;
    for (i = 0; i < drops.length; i++) {
      d = drops[i];
      COL.setRGB(d.col[0], d.col[1], d.col[2]);
      p = d.prev;
      var rd = d.r, lk = false;
      if (p && !p.dead) {                                                        // 液柱：跟前一顆接起來
        var gap = Math.hypot(d.x - p.x, d.y - p.y, d.z - p.z);
        if (gap < Math.max(0.15, 16 * d.r)) { rd = Math.min(p.r, d.r) * 0.9; putSeg(cMesh, c, p.x, p.y, p.z, d.x, d.y, d.z, rd); cMesh.setColorAt(c, COL); em(d.col, 1, cE, c * 3); c++; lk = true; }
      }
      // 血珠本身：沿速度方向拉成一道（動態模糊：攝影機一次曝光大約 1/48 秒走的距離）—— 飛得快的細血點看起來是一條條細線，不是一顆顆珠子
      var v = Math.hypot(d.vx, d.vy, d.vz), st = Math.min(30 * rd + 0.02, v * 0.021);
      var asp = lk ? 1 : d.asp * (1 + 0.16 * Math.sin(d.ph + d.age * d.wf)), mesh = lk ? cMesh : dMesh, at = lk ? c++ : n++;
      if (v > 1e-4) { var kx = d.vx / v * st, ky = d.vy / v * st, kz = d.vz / v * st; putSeg(mesh, at, d.x - kx, d.y - ky, d.z - kz, d.x, d.y, d.z, rd, asp); }
      else putSeg(mesh, at, d.x, d.y, d.z, d.x, d.y, d.z, rd, asp);
      mesh.setColorAt(at, COL); em(d.col, 1, lk ? cE : dE, at * 3);
    }
    dMesh.count = n; cMesh.count = c;
    if (n) { dMesh.instanceMatrix.needsUpdate = true; dMesh.instanceColor.needsUpdate = true; dMesh.geometry.attributes.aHL.needsUpdate = dMesh.geometry.attributes.aEm.needsUpdate = true; }
    if (c) { cMesh.instanceMatrix.needsUpdate = true; cMesh.instanceColor.needsUpdate = true; cMesh.geometry.attributes.aHL.needsUpdate = cMesh.geometry.attributes.aEm.needsUpdate = true; }
    var m = 0;
    for (i = 0; i < splats.length; i++) {
      s = splats[i];
      var R = Math.sqrt(s.A / Math.PI), j4 = m * 4;
      P.set(s.x, 0.022, s.z); Q.setFromAxisAngle(UP, s.yaw); SC.set(R * s.el, 1, R);
      M4.compose(P, Q, SC);
      sMesh.setMatrixAt(m, M4);
      sMesh.setColorAt(m, COL.setRGB(s.col[0], s.col[1], s.col[2]));
      aSh.array[j4] = s.seed; aSh.array[j4 + 1] = Math.min(1, s.age / s.tg); aSh.array[j4 + 2] = s.spl; aSh.array[j4 + 3] = s.soak;
      aSk.array[j4] = s.pool; aSk.array[j4 + 1] = Math.min(0.012, 0.0025 + R * 0.008); aSk.array[j4 + 2] = s.tail; aSk.array[j4 + 3] = 0;
      em(s.col, (0.3 + 0.7 * Math.exp(-s.age / 1.3)) * (1 - s.soak), aSe.array, m * 3);   // 落地的靈質：光慢慢熄掉，滲掉的時候一起暗
      m++;
    }
    sMesh.count = m;
    if (m) { sMesh.instanceMatrix.needsUpdate = true; sMesh.instanceColor.needsUpdate = true; aSh.needsUpdate = aSk.needsUpdate = aSe.needsUpdate = true; }
  };
  B.count = function () { return drops.length; };
  B.stains = function () { return splats.length; };
})();
