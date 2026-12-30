/* 場景：光影全部烘在貼圖裡。每個像素只查一張圖就是最後的顏色，不算任何燈光。
 *   SG.lit.on                    平常都開著；網址加 ?lit=0 改成即時算光照的原始場景（烘焙工具、對照用，只有本機的 tools/serve.js 找得到原始模型）
 *   SG.lit.build(key, root)      把烘好的場景放進 root。回傳 { show(要不要顯示露台), parts: { Solid, Floor, Grimoire… } }
 * 圖和模型由 tools/lit_worlds 算出來，不要手動改；改了場景的模型、材質、燈光之後要重跑那支。
 *
 * 兩張圖：建築（a = 鏤空）、地面（a = 月光被擋住時剩幾成，接怪物與主角的影子用）。裡面存的是平常視角看到的顏色，反光也在內。
 * 隨距離變濃的霧不在圖裡，這裡照鏡頭的距離補（lit.FOG）：運鏡靠近時才不會還蒙著遠處的霧。
 * 平常視角看得到的面照那個視角攤平，一個像素剛好對一格；貼圖座標要逐像素除以 lit.z 才對得上。
 * 會動的光只剩開獎的表演燈：亮著的時候才補算（uStage），平常整段跳過。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, lit = SG.lit = { on: SG.qs.get('lit') !== '0' };
  const U = {
    uTime: { value: 0 }, tShadow: { value: null }, uShadowMat: { value: new T.Matrix4() }, uShadowSize: { value: 2048 },
    uStage: { value: 0 }, uAt: { value: Array.from({ length: 5 }, () => new T.Vector4()) }, uGlow: { value: Array.from({ length: 5 }, () => new T.Vector3()) },
    uFill: { value: new T.Vector3() }, uFillDir: { value: new T.Vector3(0, 1, 0) }, uFog: { value: new T.Vector4() }
  };
  lit.time = U.uTime;
  /* 霧：e = 鏡頭空間的位置，p = 世界座標，f = 霧色與濃度。烘焙工具用同一條把圖裡的霧扣掉，兩邊要一樣（墓園的在 js/veilmoor.js 的 fogToSurface；
   * 祭壇的地面到場地盡頭換成山谷的霧色，跟距離無關，在 js/worlds.js） */
  lit.FOG = (key, ground) => key === 'veilmoor'
    ? 'vec4 haze(vec3 e, vec3 p, vec4 f){ float d = length(e); return vec4(0.09, 0.047, 0.148, min(0.94, 0.000023 * d * d + 0.52 * smoothstep(34.0, 65.0, d))); }\n'
    : 'vec4 haze(vec3 e, vec3 p, vec4 f){ float d = e.z * f.w, a = 1.0 - exp(-d * d);' +
      (key === 'shrine' && ground ? ' a *= 1.0 - smoothstep(25.0, 47.0, max(abs(p.x), abs(p.z + 7.0)));' : '') + ' return vec4(f.rgb, a); }\n';

  /* 表演燈：三盞火光、法術光、命中光是點光源，另外一盞正面補光 */
  function stage(fog) {
    U.uFog.value.set(fog.color.r, fog.color.g, fog.color.b, fog.density);
    const e = SG.env, on = [e.spellLight, e.hitLight].concat(e.torchLights.map(t => t.L));
    let sum = 0;
    on.forEach((l, i) => {
      const k = l.visible ? l.intensity : 0;
      sum += k;
      U.uAt.value[i].set(l.position.x, l.position.y, l.position.z, l.distance || 1000);
      U.uGlow.value[i].set(l.color.r * k, l.color.g * k, l.color.b * k);
    });
    const f = e.fill;
    U.uFill.value.set(f.color.r, f.color.g, f.color.b).multiplyScalar(f.intensity);
    U.uFillDir.value.copy(f.position).sub(f.target.position).normalize();
    U.uStage.value = sum + f.intensity;
    lit.moonFeed();
  }
  lit.moon = { tShadow: U.tShadow, uShadowMat: U.uShadowMat, uShadowSize: U.uShadowSize };
  lit.moonFeed = function () {
    const s = SG.env.moon.shadow;
    U.tShadow.value = s.map ? s.map.texture : null;
    U.uShadowMat.value.copy(s.matrix);
    U.uShadowSize.value = s.mapSize.x;
  };

  const VS = {
    head: `attribute vec3 lit;
varying vec3 vLit, vAt, vEye;
uniform float uTime;
`,
    leaf: `attribute vec3 wind;
`,
    floor: `varying vec3 vShadow;
uniform mat4 uShadowMat;
`,
    folio: `attribute vec4 anchor;
`,
    main: `void main(){
  vec3 p = position;
  vLit = lit;
#MOVE
  vec4 w = modelMatrix * vec4(p, 1.0);
  vAt = w.xyz;
#WORLD
  vec4 e = viewMatrix * w;
  vEye = e.xyz;
  gl_Position = projectionMatrix * e;
}`
  };
  const MOVE = {
    leaf: '  p += wind * (sin(p.x * 0.87 + uTime * 1.54) + 0.55 * sin(uTime * 2.82 + p.z * 0.72));',
    // 浮在半空的書：每一本繞自己的中心慢慢轉、上下飄
    folio: `  float phase = uTime * 0.74 + anchor.x;
  float a = 0.65 + 0.21 * sin(phase * 0.82), b = 0.44 * sin(phase * 0.57) * sign(anchor.x);
  mat3 turn = mat3(cos(b), sin(b), 0.0, -sin(b), cos(b), 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, cos(a), sin(a), 0.0, -sin(a), cos(a));
  p = anchor.xyz + turn * (p - anchor.xyz) + vec3(0.12 * sin(phase), 0.29 * cos(phase), 0.22 * cos(phase * 0.48));`
  };
  /* 地面：這一點有沒有被怪物、主角的影子擋住（1 = 沒有）。對決的石臺（js/duel.js）也用這一段 */
  lit.MOON = `#include <packing>
varying vec3 vShadow;
uniform sampler2D tShadow;
uniform float uShadowSize;
float hit(vec2 uv, float z){ return step(z, unpackRGBAToDepth(texture2D(tShadow, uv))); }
float moonlit(){
  vec3 s = vShadow;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  float t = 1.0 / uShadowSize;
  vec2 q = s.xy * uShadowSize - 0.5, f = fract(q), b = (floor(q) + 0.5) * t;
  return mix(mix(hit(b, s.z), hit(b + vec2(t, 0.0), s.z), f.x), mix(hit(b + vec2(0.0, t), s.z), hit(b + vec2(t), s.z), f.x), f.y);
}
`;
  const FS = `
varying vec3 vLit, vAt, vEye;
uniform sampler2D tLit;
uniform float uRange, uAlbedo, uStage;
uniform vec4 uAt[5];
uniform vec3 uGlow[5], uFill, uFillDir;
uniform vec4 uFog;
#ifdef FLOOR
${lit.MOON}#endif
void main(){
  vec4 t = texture2D(tLit, vLit.xy / vLit.z);
#ifdef LEAF
  if (t.a < 0.5) discard;
#endif
  vec3 c = t.rgb * t.rgb * t.rgb * uRange;
  if (uStage > 0.0) {
    // 底色沒有另外存：用烘好的顏色反推，太暗的地方給一點底，光照過來才看得到
    vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt))), glow = uFill * max(dot(n, uFillDir), 0.0);
    for (int i = 0; i < 5; i++) {
      vec3 d = uAt[i].xyz - vAt;
      float r2 = dot(d, d), k = r2 / (uAt[i].w * uAt[i].w), fall = clamp(1.0 - k * k, 0.0, 1.0);
      glow += uGlow[i] * max(dot(n, d) * inversesqrt(r2), 0.0) * fall * fall / max(r2, 0.01);
    }
    c += (c * uAlbedo + 0.012) * glow * 0.3183;
  }
#ifdef FLOOR
  c *= mix(t.a * 2.0 - 1.0, 1.0, moonlit());
#endif
  vec4 fog = haze(vEye, vAt, uFog);
  c = mix(c, fog.rgb, fog.a);
#ifdef GLASS
  gl_FragColor = vec4(c, t.a);
#else
  gl_FragColor = vec4(c, 1.0);
#endif
}`;

  function material(key, kind, map, range, albedo) {
    const up = kind.toUpperCase(), m = new T.ShaderMaterial({
      name: 'Lit' + kind, side: T.DoubleSide,
      uniforms: Object.assign({ tLit: { value: map }, uRange: { value: range }, uAlbedo: { value: albedo } }, U),
      vertexShader: VS.head + (VS[kind] || '') + VS.main.replace('#MOVE', MOVE[kind] || '')
        .replace('#WORLD', kind === 'floor' ? '  vShadow = (uShadowMat * vec4(vAt, 1.0)).xyz;' : ''),
      fragmentShader: '#define ' + up + '\n' + lit.FOG(key, kind === 'floor') + FS
    });
    m.extensions.derivatives = true;
    if (kind === 'glass') { m.transparent = true; m.depthWrite = false; m.userData.onePass = true; }
    return m;
  }

  /* 影子圖裡的建築退後約 10 公分（往下 4 公分、順著光 6 公分）：欄杆頂、台階才不會被自己的影子畫出條紋，也跟烘好的影子對齊。
   * 退的是建築，不是地面：地面留這段距離的話，怪物身上離地幾公分以內的部分都不會有影子，腳跟影子就斷開 */
  const back = [0, 1].map(() => {
    const m = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    m.customProgramCacheKey = () => 'lit|back';
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition.xyz -= 0.04 * viewMatrix[1].xyz;\nmvPosition.z -= 0.0625;\ngl_Position = projectionMatrix * mvPosition;');
    };
    return m;
  });
  const KIND = { LitFloor: 'floor', LitSolid: 'solid', LitLeaf: 'leaf', LitGlass: 'glass', LitFolios: 'folio' };
  lit.build = function (key, root) {
    const glb = SG.assets.models[key].scene, info = glb.userData, parts = {}, mats = {}, state = { shown: true }, shadows = [];
    glb.children.slice().forEach(o => {
      if (!/^Lit/.test(o.name)) return;
      const g = o.geometry;
      if (o.name === 'LitShadow') {
        const m = SG.perf.shadowMesh(g, g.userData.two);
        m.customDepthMaterial = back[g.userData.two ? 1 : 0];
        root.add(m); shadows.push([m, g.userData.cut || Infinity]);
        return;
      }
      const kind = KIND[o.name] || 'solid', page = kind === 'floor' ? 1 : 0;
      ['lit', 'wind', 'anchor'].forEach(k => { if (g.attributes['_' + k]) { g.setAttribute(k, g.attributes['_' + k]); g.deleteAttribute('_' + k); } });
      const map = o.material.map;
      map.encoding = T.LinearEncoding; map.generateMipmaps = false; map.minFilter = map.magFilter = T.LinearFilter; map.wrapS = map.wrapT = T.ClampToEdgeWrapping; map.anisotropy = 1;
      const m = new T.Mesh(g, mats[kind] || (mats[kind] = material(key, kind, map, info.range[page], info.albedo)));
      m.name = o.name; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      m.frustumCulled = false;
      // 地面最後畫：被建築、怪物擋住的不用算。鏤空的排在建築後面，手機的顯示卡才不會為了它提早把前面的都算完
      m.renderOrder = kind === 'floor' ? 10 : kind === 'leaf' ? 1 : 0;
      m.onBeforeRender = function (r, scene, camera) { stage(scene.fog); SG.perf.segments(g, camera, state.shown); };
      root.add(m);
      parts[o.name.slice(3)] = m;
    });
    root.updateMatrixWorld(true);
    return {
      parts: parts, model: glb,
      show: function (on) {
        if (state.shown === on) return;
        state.shown = on;
        shadows.forEach(s => { if (s[1] !== Infinity) s[0].geometry.setDrawRange(0, on ? Infinity : s[1]); });
      }
    };
  };
})();
