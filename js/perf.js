/* 效能：不改變畫面的加速，全部集中在這裡。
 *   SG.perf.shaders()            點光源照不到的像素不算那盞燈（gfx.init 在編譯任何著色器之前呼叫）
 *   SG.perf.hook(renderer)       半透明雙面材質不再每幀重算著色器資訊；陰影專用網格只在畫陰影時出現；怪物由近到遠畫
 *   SG.perf.mergeRig(root, o)    角色 GLB：同一種材質的網格合成一個（配件掛在節點上的也一起），影子另外合成一個。
 *                                在複製實例之前對原始模型做一次，節點名稱、動畫、掛點都不變。o.cast(mat) = 這種材質要不要投影
 *   SG.perf.finishRig(g, depth)  實例做好之後呼叫：接上陰影材質
 *   SG.perf.mergeStatic(root)    不會動的場景：同一種材質合成一個網格、影子合成一個，矩陣凍結不再每幀重算；先畫深度再算光照
 *   SG.perf.render(fn)           包住每一幀的繪製：這一幀已經算過矩陣的怪物、隱藏的怪物不再重算
 *   SG.perf.warm()               載入時把所有貼圖分批上傳、著色器全部編譯好，再釋放記憶體裡的原圖
 * 網址加 ?perf=0 全部關掉（比較用）。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, on = SG.qs.get('perf') !== '0';
  const perf = SG.perf = { on: on, freed: 0 };

  /* ---------- 著色器：點光源有照射範圍，範圍外的貢獻本來就是 0，直接跳過昂貴的 PBR 計算 ---------- */
  perf.shaders = function () {
    if (!on) return;
    const C = T.ShaderChunk, src = C.lights_fragment_begin, call = 'RE_Direct( directLight, geometry, material, reflectedLight );';
    const a = src.indexOf('getPointLightInfo('), b = a < 0 ? -1 : src.indexOf(call, a);
    if (b < 0) return;
    C.lights_fragment_begin = src.slice(0, b) + 'if ( directLight.visible ) ' + src.slice(b);
  };

  /* ---------- 繪製器 ----------
   * three.js 畫「半透明＋雙面」時會先畫背面、再畫正面，每次都把材質標成要更新，於是每幀都重算一長串著色器參數。
   * 這裡改成背面、正面各用一份固定的替身材質（數值全部沿用本尊），畫出來一模一樣；加色混合跟先後順序無關，合成一次畫完 */
  const shadowMats = [T.FrontSide, T.DoubleSide].map(function (side) {
    const m = new T.MeshBasicMaterial({ side: side });
    m.name = 'ShadowOnly'; m.visible = false;
    return m;
  });
  // 場景先只畫深度（不算光照），之後每個像素只有最前面那一面需要算光照；深度往後推一點點，正式畫的時候才不會跟自己打架
  const depthMats = [T.FrontSide, T.DoubleSide].map(function (side) {
    const m = new T.MeshBasicMaterial({ side: side, colorWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    m.name = 'DepthOnly';
    return m;
  });
  perf.hook = function (R) {
    if (!on) return;
    let twin = null;
    const pair = new WeakMap(), draw = R.renderBufferDirect, shadow = R.shadowMap.render;
    T.Material.prototype.onBeforeRender = function () { twin = this.transparent === true && this.side === T.DoubleSide ? this : null; };
    function stand(mat, side) {
      const m = Object.create(mat);
      Object.defineProperty(m, 'side', { value: side, writable: true });
      Object.defineProperty(m, 'version', { value: 0, writable: true });
      return m;
    }
    R.renderBufferDirect = function (camera, scene, geometry, mat, object, group) {
      if (mat !== twin) return draw.call(R, camera, scene, geometry, mat, object, group);
      const side = mat.side;
      mat.version--;                                          // 還原 three.js 剛剛加上去的那一次
      let p = pair.get(mat);
      if (!p) pair.set(mat, p = mat.blending === T.AdditiveBlending ? [null, stand(mat, T.DoubleSide)] : [stand(mat, T.FrontSide), stand(mat, T.BackSide)]);
      const m = p[side];                                      // BackSide = 1 先來，FrontSide = 0 後到
      if (!m) return;
      m.version = mat.version;
      draw.call(R, camera, scene, geometry, m, object, group);
    };
    // three.js 預設先照材質排、再照遠近排。擠在一起的怪物改成由近到遠畫，被前面擋住的就不用算光照
    R.setOpaqueSort(function (a, b) {
      return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.renderOrder === FRONT ? a.z - b.z : 0) ||
        a.material.id - b.material.id || a.z - b.z || a.id - b.id;
    });
    R.shadowMap.render = function (lights, scene, camera) {
      shadowMats[0].visible = shadowMats[1].visible = true;
      shadow.call(R.shadowMap, lights, scene, camera);
      shadowMats[0].visible = shadowMats[1].visible = false;
    };
  };

  /* ---------- 合併幾何 ---------- */
  function read(attr) {                                       // 任何格式的頂點資料 → 連續的浮點數
    const n = attr.count, s = attr.itemSize, out = new Float32Array(n * s), arr = attr.isInterleavedBufferAttribute ? attr.data.array : attr.array;
    const stride = attr.isInterleavedBufferAttribute ? attr.data.stride : s, off = attr.isInterleavedBufferAttribute ? attr.offset : 0;
    let k = 1;
    if (attr.normalized) k = arr instanceof Uint8Array ? 1 / 255 : arr instanceof Int8Array ? 1 / 127 : arr instanceof Uint16Array ? 1 / 65535 : arr instanceof Int16Array ? 1 / 32767 : 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) out[i * s + j] = arr[i * stride + off + j] * k;
    return out;
  }
  /* parts：[{ geo, matrix（不蒙皮的場景才有）, skin: 關節編號對照表, rigid: 掛在哪個關節 }] */
  function join(parts, names) {
    const out = new T.BufferGeometry(), first = parts[0].geo;
    let verts = 0, tris = 0;
    parts.forEach(p => { verts += p.geo.attributes.position.count; tris += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; });
    names.forEach(name => {
      const size = name === 'skinIndex' || name === 'skinWeight' ? 4 : first.attributes[name].itemSize;
      const data = name === 'skinIndex' ? new Uint16Array(verts * 4) : new Float32Array(verts * size);
      const v = new T.Vector3(), nm = new T.Matrix3();
      let o = 0;
      parts.forEach(p => {
        const n = p.geo.attributes.position.count, at = p.geo.attributes[name];
        if (name === 'skinIndex') {
          if (p.skin) { const s = read(at); for (let i = 0; i < n * 4; i++) data[o + i] = p.skin[s[i]]; }
          else for (let i = 0; i < n; i++) data[o + i * 4] = p.rigid;
        } else if (name === 'skinWeight' && !p.skin) {
          for (let i = 0; i < n; i++) data[o + i * 4] = 1;
        } else {
          const s = read(at);
          if (p.matrix && (name === 'position' || name === 'normal' || name === 'tangent')) {
            nm.getNormalMatrix(p.matrix);
            for (let i = 0; i < n; i++) {
              v.fromArray(s, i * size);
              if (name === 'position') v.applyMatrix4(p.matrix);
              else if (name === 'normal') v.applyMatrix3(nm).normalize();
              else v.transformDirection(p.matrix);
              v.toArray(s, i * size);
            }
          }
          data.set(s, o);
        }
        o += n * size;
      });
      out.setAttribute(name, new T.BufferAttribute(data, size));
    });
    const index = new (verts > 65535 ? Uint32Array : Uint16Array)(tris);
    let o = 0, base = 0;
    parts.forEach(p => {
      const ix = p.geo.index, n = ix ? ix.count : p.geo.attributes.position.count, flip = p.matrix && p.matrix.determinant() < 0;
      for (let i = 0; i < n; i++) {
        const j = flip ? i - i % 3 + (2 - i % 3) : i;         // 鏡像擺放的：三角形的方向要反過來，正反面才不會顛倒
        index[o + i] = base + (ix ? ix.getX(j) : j);
      }
      o += n; base += p.geo.attributes.position.count;
    });
    out.setIndex(new T.BufferAttribute(index, 1));
    return out;
  }
  const plain = m => !m.transparent && !(m.alphaTest > 0) && !m.alphaMap;
  const attrs = g => Object.keys(g.attributes).filter(k => k !== 'skinIndex' && k !== 'skinWeight').sort();
  function group(list, key) {
    const M = new Map();
    list.forEach(p => { const k = key(p); if (M.has(k)) M.get(k).push(p); else M.set(k, [p]); });
    return Array.from(M.values());
  }

  perf.mergeRig = function (root, o) {
    if (!on || root.userData.merged) return;
    root.userData.merged = true;
    const cast = (o && o.cast) || (() => true), parts = [], joints = [], inverses = [], seen = new Map(), names = new Set(), meshes = [];
    root.updateMatrixWorld(true);
    root.traverse(m => { if (m.isMesh) meshes.push(m); });
    if (meshes.some(m => Array.isArray(m.material) || Object.keys(m.geometry.morphAttributes || {}).length)) return;
    function joint(node, inv) {
      const key = node.uuid + '|' + inv.elements.map(x => x.toFixed(7)).join();
      if (!seen.has(key)) { seen.set(key, joints.length); joints.push(node); inverses.push(inv); names.add(node.name); }
      return seen.get(key);
    }
    meshes.forEach(m => {
      const part = { geo: m.geometry, mat: m.material };
      if (m.isSkinnedMesh) {
        part.skin = m.skeleton.bones.map((b, i) => joint(b, m.skeleton.boneInverses[i].clone().multiply(m.bindMatrix)));
        m.removeFromParent();
        m.children.slice().forEach(c => root.attach(c));
      } else {
        // 剛體配件：原地換成同名的空節點當關節，動畫與程式照樣找得到它
        const node = new T.Object3D(), up = m.parent;
        node.name = m.name || 'part_' + m.id;
        node.position.copy(m.position); node.quaternion.copy(m.quaternion); node.scale.copy(m.scale);
        up.children[up.children.indexOf(m)] = node; node.parent = up; m.parent = null;
        m.children.slice().forEach(c => node.add(c));
        part.rigid = joint(node, new T.Matrix4());
      }
      parts.push(part);
    });
    root.updateMatrixWorld(true);
    const skeleton = new T.Skeleton(joints, inverses), eye = new T.Matrix4();
    function add(geo, mat) {
      const m = new T.SkinnedMesh(geo, mat);
      root.add(m); m.bind(skeleton, eye);
      return m;
    }
    const solid = parts.filter(p => plain(p.mat) && cast(p.mat)), bySide = group(solid, p => p.mat.side === T.DoubleSide ? 1 : 0).filter(g => g.length > 1);
    const baked = new Set([].concat.apply([], bySide));
    group(parts, p => p.mat.uuid + '|' + attrs(p.geo) + '|' + baked.has(p)).forEach(g => {
      const m = add(join(g, attrs(g[0].geo).concat('skinIndex', 'skinWeight')), g[0].mat);
      if (baked.has(g[0])) m.userData.shadowBaked = true;
    });
    bySide.forEach(g => {
      add(join(g, ['position', 'skinIndex', 'skinWeight']), shadowMats[g[0].mat.side === T.DoubleSide ? 1 : 0]).userData.shadowOnly = true;
    });
  };

  const FRONT = -2;                                           // 不透明的角色先畫：被牠們擋住的地板、牆面就不用算光照
  perf.front = function (m) { if (on && !m.renderOrder && m.material && !m.material.transparent) m.renderOrder = FRONT; };
  perf.finishRig = function (root, depth) {
    root.traverse(m => {
      if (!m.isMesh) return;
      if (m.userData.shadowOnly) {
        m.material = shadowMats[m.material.side === T.DoubleSide ? 1 : 0];
        m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.customDepthMaterial = depth;
      } else {
        if (m.userData.shadowBaked) m.castShadow = false;
        perf.front(m);
      }
    });
  };

  /* ---------- 靜態場景 ---------- */
  perf.mergeStatic = function (root) {
    if (!on) return;
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), list = [];
    root.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.visible || Array.isArray(m.material) || m.children.length) return;
      if (!(m.material.isMeshStandardMaterial || m.material.isMeshBasicMaterial) || m.material.transparent) return;
      list.push({ mesh: m, geo: m.geometry, mat: m.material, matrix: inv.clone().multiply(m.matrixWorld) });
    });
    // 影子：不管什麼材質都只需要位置，雙面、單面各合成一個
    const still = p => plain(p.mat) && p.mesh.castShadow && !p.mesh.customDepthMaterial && !p.mat.userData.moves;
    group(list.filter(still), p => p.mat.side === T.DoubleSide ? 1 : 0).forEach(g => {
      if (g.length < 2) return;
      const m = new T.Mesh(join(g, ['position']), shadowMats[g[0].mat.side === T.DoubleSide ? 1 : 0]);
      m.name = 'StaticShadow'; m.castShadow = true;
      g.forEach(p => { p.mesh.castShadow = false; });
      root.add(m);
      const d = new T.Mesh(m.geometry, depthMats[g[0].mat.side === T.DoubleSide ? 1 : 0]);
      d.name = 'StaticDepth'; d.renderOrder = -1;             // 在怪物（-2）之後、場景（0）之前
      root.add(d);
    });
    group(list, p => [p.mat.uuid, attrs(p.geo), p.mesh.castShadow, p.mesh.receiveShadow, p.mesh.renderOrder, p.mesh.layers.mask, p.mesh.frustumCulled].join('|')).forEach(g => {
      if (g.length < 2) return;
      const f = g[0].mesh, m = new T.Mesh(join(g, attrs(f.geometry)), f.material);
      m.name = f.name; m.castShadow = f.castShadow; m.receiveShadow = f.receiveShadow;
      m.renderOrder = f.renderOrder; m.layers.mask = f.layers.mask; m.frustumCulled = f.frustumCulled;
      g.forEach(p => p.mesh.removeFromParent());
      root.add(m);
    });
    (function prune(o) { o.children.slice().forEach(prune); if (o !== root && !o.children.length && (o.type === 'Group' || o.type === 'Object3D')) o.removeFromParent(); })(root);
    // 凍結：之後 three.js 每幀更新矩陣時整棵跳過
    root.updateMatrixWorld(true);
    root.traverse(o => { o.matrixAutoUpdate = false; });
    root.matrixWorldAutoUpdate = false;
  };

  /* ---------- 每一幀 ---------- */
  perf.render = function (draw) {
    const scene = SG.gfx.scene, G = SG.game;
    if (!on || !G || !G.eachInst) return draw();
    scene.matrixAutoUpdate = false;
    // 怪物的矩陣在遊戲邏輯裡剛剛算過（算命中球要用）。表演中別的程式可能又動過牠們，那時照舊重算
    const fresh = !SG.paused && !(SG.shows && SG.shows.list.length);
    G.eachInst(function (inst) { inst.group.matrixWorldAutoUpdate = inst.used ? !fresh : false; });
    draw();
    G.eachInst(function (inst) { inst.group.matrixWorldAutoUpdate = true; });
  };

  /* ---------- 載入時預熱 ---------- */
  // 只找場景裡真的用到的：SG.assets.tex 裡有些是範本（用的是它的複本），上傳了只是白佔顯示記憶體
  function texturesOf(scene) {
    const S = new Set(), look = v => { if (v && v.isTexture && !v.isRenderTargetTexture && !v.isCubeTexture) S.add(v); };
    scene.traverse(o => {
      [].concat(o.material || [], o.customDepthMaterial || []).forEach(m => {
        for (const k in m) look(m[k]);
        const u = Object.assign({}, m.uniforms, m.userData && m.userData.u);
        for (const k in u) if (u[k]) look(u[k].value);
      });
    });
    return Array.from(S).filter(t => t.version > 0 && t.image);
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  perf.warm = async function (progress) {
    if (!on) return;
    const R = SG.gfx.renderer, scene = SG.gfx.scene, tex = texturesOf(scene);
    for (let i = 0; i < tex.length; i++) {
      R.initTexture(tex[i]);
      if (i % 6 === 5) { if (progress) progress(i / tex.length * 0.5); await wait(0); }
    }
    // 所有東西（三個場景、每種怪物、每場表演的道具）一起畫一次：著色器、模型全部就緒
    const hidden = [], culled = [];
    scene.traverse(o => {
      if (o.isLight) return;
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
    });
    SG.env.moon.shadow.needsUpdate = true;
    scene.updateMatrixWorld(true);
    try { SG.warp.warm(function () { SG.gfx.render(SG.cam, 0); }); }      // 換場的黑洞也在這一幀裡一起編譯
    finally {
      hidden.forEach(o => { o.visible = false; });
      culled.forEach(o => { o.frustumCulled = true; });
      SG.env.moon.shadow.needsUpdate = true;
    }
    if (progress) progress(1);
    await wait(0);
    // 貼圖已經在顯示卡裡，記憶體裡解開的原圖不用再留著
    tex.forEach(t => {
      const img = t.image, bmp = window.ImageBitmap && img instanceof ImageBitmap;
      if (!bmp && !(img instanceof HTMLImageElement)) return;             // 畫布（會重畫的）不動
      const w = img.width, h = img.height;
      t.source.data = { width: w, height: h };
      if (bmp) img.close();
      perf.freed += w * h * 4;
    });
    // 原圖釋放了就沒辦法在顯示卡重置後重新上傳：重新載入頁面
    R.domElement.addEventListener('webglcontextrestored', function () { location.reload(); });
    // 資源包的原始文字（貼圖、模型的 data URL）也用不到了；音效還在背景解碼，由 sfx.js 自己處理
    const A = window.ASSETS;
    if (A) Object.keys(A).forEach(k => { if (k.indexOf('sfx/') !== 0) delete A[k]; });
  };
})();
