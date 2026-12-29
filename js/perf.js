/* 效能：不改變畫面的加速，全部集中在這裡。
 *   SG.perf.shaders()            點光源照不到的像素不算那盞燈（gfx.init 在編譯任何著色器之前呼叫）
 *   SG.perf.hook(renderer)       半透明雙面材質不再每幀重算著色器資訊；陰影專用網格只在畫陰影時出現；怪物由近到遠畫
 *   SG.perf.mergeRig(root, o)    角色 GLB：同一種材質的網格合成一個（配件掛在節點上的也一起），影子另外合成一個。
 *                                在複製實例之前對原始模型做一次，節點名稱、動畫、掛點都不變。o.cast(mat) = 這種材質要不要投影；
 *                                o.slots = 不同的材質也合成一種，一次畫完（設定見 slotmat.js）；o.self = 影子由合成後的網格自己投，不另外做一個
 *   SG.perf.finishRig(g, depth)  實例做好之後呼叫：接上陰影材質
 *   SG.perf.mergeStatic(root, 群組) 不會動的場景：同一種材質合成一個網格、影子合成一個，矩陣凍結不再每幀重算；先畫深度再算光照。
 *                                群組 = 有時要藏起來的部分（可省略）：一起合併但排在最後，回傳 show(要不要顯示)
 *   SG.perf.shadowOf(mesh)       另外做一個只投影子的網格（本尊不投影、或合併到別的網格裡時用）
 *   SG.perf.render(fn)           包住每一幀的繪製：這一幀已經算過矩陣的怪物、隱藏的怪物不再重算
 *   await SG.perf.programs(進度)  載入時把所有著色器一起編譯
 *   await SG.perf.warm(進度)      載入時把所有貼圖、模型分批送進顯示卡並畫過一次，再釋放記憶體裡的原圖
 *   骨架：全場的骨架排進同一張貼圖，開始畫之前一次送完，三張輪流用（手機的顯示卡很怕改貼圖，一幀只改一次）
 * 網址加 ?perf=0 全部關掉（比較用）。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, on = SG.qs.get('perf') !== '0';
  const perf = SG.perf = { on: on, freed: 0 };

  /* ---------- 著色器：關著的燈（亮度 0，平常的表演燈都是）整盞跳過；點光源照射範圍外的貢獻本來就是 0，也跳過昂貴的 PBR 計算 ---------- */
  perf.shaders = function () {
    if (!on) return;
    const C = T.ShaderChunk, call = 'RE_Direct( directLight, geometry, material, reflectedLight );', open = '#pragma unroll_loop_start', shut = '#pragma unroll_loop_end';
    let src = C.lights_fragment_begin, a = src.indexOf('getPointLightInfo('), b = a < 0 ? -1 : src.indexOf(call, a);
    if (b < 0) return;
    // 點光源全部是表演燈：顏色加起來是 0 就整段不進去
    const from = src.lastIndexOf(open, a), to = src.indexOf(shut, a) + shut.length;
    src = src.slice(0, from) + 'vec3 stage = vec3( 0.0 );\n' + open + '\nfor ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {\n stage += pointLights[ i ].color;\n}\n' + shut +
      '\nif ( stage != vec3( 0.0 ) ) {\n' + src.slice(from, b) + 'if ( directLight.visible ) ' + src.slice(b, to) + '\n}' + src.slice(to);
    const sun = 'directionalLight = directionalLights[ i ];';
    a = src.indexOf(sun) + sun.length; b = src.indexOf(call, a);
    C.lights_fragment_begin = src.slice(0, a) + ' if ( directionalLight.color != vec3( 0.0 ) ) {' + src.slice(a, b) + call + ' }' + src.slice(b + call.length);
  };

  /* ---------- 繪製器 ----------
   * three.js 畫「半透明＋雙面」時會先畫背面、再畫正面，每次都把材質標成要更新，於是每幀都重算一長串著色器參數。
   * 這裡改成背面、正面各用一份固定的替身材質（數值全部沿用本尊），畫出來一模一樣；加色混合跟先後順序無關，合成一次畫完。
   * 正反面不會疊在一起的（永遠面向鏡頭的粒子、窗光）也一次畫完：材質設 userData.onePass */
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
  // 靜態場景的影子各用一份固定的陰影材質：跟大家共用的話，哪支著色器會被用到要看誰先畫，載入時就編不齊
  const staticDepth = [0, 1].map(() => new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }));
  let gate = null;                                            // 載入時分批預畫用：回傳 false = 這個物件這次先不畫
  perf.hook = function (R) {
    if (!on) return;
    let twin = null;
    const pair = new WeakMap(), native = R.renderBufferDirect, shadow = R.shadowMap.render, sendBones = bones(R);
    const draw = { call: function (r, camera, scene, geometry, mat, object, group) { if (!gate || gate(object, mat)) native.call(r, camera, scene, geometry, mat, object, group); } };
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
      if (!p) pair.set(mat, p = mat.blending === T.AdditiveBlending || mat.userData.onePass ? [null, stand(mat, T.DoubleSide)] : [stand(mat, T.FrontSide), stand(mat, T.BackSide)]);
      const m = p[side];                                      // BackSide = 1 先來，FrontSide = 0 後到
      if (!m) return;
      m.version = mat.version;
      draw.call(R, camera, scene, geometry, m, object, group);
    };
    /* three.js 預設先照材質排、再照遠近排。擠在一起的怪物改成由近到遠畫，被前面擋住的就不用算光照。
     * 手機不用：它的顯示卡會自己先找出誰在最前面。照遠近排反而一直換著色器，每換一次就要重送全部的燈光參數，
     * 所以手機改成同一支著色器、同一張貼圖的排在一起 */
    const prog = m => { const p = R.properties.get(m).currentProgram; return p ? p.id : 0; };
    R.setOpaqueSort(SG.gfx.mobile ? function (a, b) {
      return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.material === b.material ? 0 :
        prog(a.material) - prog(b.material) || (a.material.map ? a.material.map.id : 0) - (b.material.map ? b.material.map.id : 0) || a.material.id - b.material.id) ||
        a.z - b.z || a.id - b.id;
    } : function (a, b) {
      return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.renderOrder === FRONT ? a.z - b.z : 0) ||
        a.material.id - b.material.id || a.z - b.z || a.id - b.id;
    });
    R.shadowMap.render = function (lights, scene, camera) {   // three.js 每次繪製時，骨架剛算完、還沒開始畫的那一刻
      sendBones();
      shadowMats[0].visible = shadowMats[1].visible = true;
      shadow.call(R.shadowMap, lights, scene, camera);
      shadowMats[0].visible = shadowMats[1].visible = false;
    };
  };

  /* ---------- 骨架 ----------
   * 骨架的姿勢存在貼圖裡，每幀都要重送。three.js 是一副骨架一張貼圖、畫到哪隻送到哪隻，全場就是每幀改四、五十張：
   * iPhone 的 Safari 每改一張都要另外排一次工作，遇到「要改的貼圖上一幀還沒畫完」還會停下來等，整個畫面跟著卡。
   * 這裡把這一幀要畫的骨架全部排進同一張貼圖（一列放 64 根骨頭，每副骨架從新的一列開始；全部的怪物加起來約 110 列），開始畫之前一次送完；
   * 三張輪流用，改的一定是兩幀以前用過的。每副骨架從第幾列開始，借用原本的 boneTextureSize 傳給著色器 */
  function bones(R) {
    const C = T.ShaderChunk, src = C.skinning_pars_vertex, a = src.indexOf('float j = i * 4.0;'), b = src.indexOf('return bone;');
    if (!R.capabilities.isWebGL2 || a < 0 || b < 0) return function () {};
    C.skinning_pars_vertex = src.slice(0, a) + [
      'int j = int( i + 0.5 ) * 4;',
      'ivec2 p = ivec2( j & 255, boneTextureSize + ( j >> 8 ) );',
      'return mat4( texelFetch( boneTexture, p, 0 ), texelFetch( boneTexture, p + ivec2( 1, 0 ), 0 ), texelFetch( boneTexture, p + ivec2( 2, 0 ), 0 ), texelFetch( boneTexture, p + ivec2( 3, 0 ), 0 ) );'
    ].join('\n') + src.slice(b + 'return bone;'.length);

    const W = 256, H = 512, LINE = W * 4, data = new Float32Array(LINE * H), gl = R.getContext(), dirty = new Set();
    const ring = [0, 1, 2].map(function () { const t = new T.DataTexture(data, W, H, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; });
    let turn = 0, row = 0, frame = -1;
    const P = T.Skeleton.prototype, update = P.update;
    P.update = function () {
      const t = this.boneTexture;
      this.boneTexture = null;                                // 不讓 three.js 把整張標成要重送
      update.call(this);
      this.boneTexture = t;
      dirty.add(this);
    };
    return function () {
      if (!dirty.size || R.collect) return;
      if (frame !== R.info.render.frame) { frame = R.info.render.frame; turn = (turn + 1) % 3; row = 0; }   // 同一幀畫好幾次：接在後面，前面的還要用
      let need = 0;
      dirty.forEach(s => { need += Math.ceil(s.bones.length / 64); });
      if (row + need > H) { turn = (turn + 1) % 3; row = 0; }
      const t = ring[turn], from = row;
      dirty.forEach(function (s) {
        data.set(s.boneMatrices, row * LINE);
        s.boneTexture = t; s.boneTextureSize = row;
        row += Math.ceil(s.bones.length / 64);
      });
      dirty.clear();
      R.initTexture(t);                                       // 第一次：建立貼圖；之後沒有變更，不會再送
      R.state.activeTexture(gl.TEXTURE0);
      R.state.bindTexture(gl.TEXTURE_2D, R.properties.get(t).__webglTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, from, W, row - from, gl.RGBA, gl.FLOAT, data, from * LINE);
      R.state.unbindTexture();
    };
  }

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
  const plain = m => !m.transparent && !(m.alphaTest > 0) && !m.alphaMap && !m.userData.slotMasked;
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
    if (o && o.slots && SG.slotmat && SG.slotmat.on) SG.slotmat.unify(root, o.slots, o.cast);
    root.updateMatrixWorld(true);
    root.traverse(m => { if (m.isMesh) meshes.push(m); });
    if (meshes.some(m => Array.isArray(m.material) || Object.keys(m.geometry.morphAttributes || {}).length)) return;
    function joint(node, inv) {
      const key = node.uuid + '|' + inv.elements.map(x => x.toFixed(7)).join();
      if (!seen.has(key)) { seen.set(key, joints.length); joints.push(node); inverses.push(inv); names.add(node.name); }
      return seen.get(key);
    }
    meshes.forEach(m => {
      const part = { geo: m.geometry, mat: m.material, cast: m.userData.noCast !== undefined ? !m.userData.noCast : cast(m.material) };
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
    const solid = parts.filter(p => plain(p.mat) && p.cast), slotted = p => !!p.mat.userData.slotKey && plain(p.mat);
    const bySide = group(solid, p => p.mat.side === T.DoubleSide ? 1 : 0).filter(g => g.length > 1 || g.some(slotted));
    const baked = new Set([].concat.apply([], bySide));
    if (!o || !o.self) parts.forEach(p => { if (slotted(p)) baked.add(p); });          // 合併材質：影子一律另外畫，不投影的部位（眼睛、燈火）才不會把它拆成兩次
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
  /* 場景模型裡每一面的用途（tools/slim_worlds 算好，寫在 extras.passes，兩面一個位元組）：1 = 畫出來、2 = 投影子、4 = 平常視角看得到。
   * 沒有標的 = 全部都要（7） */
  function passes(geo) {
    const n = (geo.index || geo.attributes.position).count / 3, mask = geo.userData.passes, out = new Uint8Array(n).fill(7);
    const bits = mask && geo.index ? atob(mask) : '';
    if (!bits) return out;
    if (bits.length !== Math.ceil(n / 2)) throw Error('場景模型的 passes 跟面數對不上');
    for (let i = 0; i < n; i++) out[i] = (bits.charCodeAt(i >> 1) >> (4 * (i & 1))) & 15;
    return out;
  }
  // 只留下有標 bit 的面；頂點沿用
  function only(geo, flags, bit) {
    const keep = [], ix = geo.index;
    if (!ix) return geo;
    flags.forEach((f, i) => { if (f & bit) keep.push(ix.getX(i * 3), ix.getX(i * 3 + 1), ix.getX(i * 3 + 2)); });
    if (keep.length === ix.count) return geo;
    const g = new T.BufferGeometry();
    for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name]);
    g.setIndex(keep);
    return g;
  }
  perf.shadowOf = function (mesh) {
    if (!on) return null;
    const g = new T.BufferGeometry(), side = mesh.material.side === T.DoubleSide ? 1 : 0, src = mesh.geometry;
    g.setAttribute('position', src.attributes.position); g.setIndex(src.userData.passes ? only(src, passes(src), 2).index : src.index);
    const m = perf.shadowMesh(g, side === 1);
    m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale);
    mesh.parent.add(m); mesh.castShadow = false;
    return m;
  };

  /* 索引排成四段（geo.userData.seg = 每一段的終點）的場景網格，這個鏡頭要畫哪幾段；shown = tail 要不要顯示 */
  perf.segments = function (geo, camera, shown) {
    const end = geo.userData.seg, a = camera.matrixWorld.elements, p = camera.projectionMatrix.elements;
    const home = camera.isPerspectiveCamera && !p[8] && !p[9] && p[0] > 1.144 && p[5] > 2.73 &&
      Math.abs(a[12]) < .52 && Math.abs(a[13]-6.9) < .5 && Math.abs(a[14]-15.8) < .001 &&
      a[0] > .999 && a[10] > .974 && Math.abs(a[9]-.201) < .025 && Math.abs(a[8]) < .025;
    const from = home ? end[0] : 0, to = !shown ? end[1] : home ? end[2] : end[3];
    geo.setDrawRange(from, to - from);
  };
  /* 只投影子、不畫出來的場景網格；two = 雙面 */
  perf.shadowMesh = function (geo, two) {
    const side = two ? 1 : 0, m = new T.Mesh(geo, on ? shadowMats[side] : new T.MeshBasicMaterial({ side: two ? T.DoubleSide : T.FrontSide, colorWrite: false, depthWrite: false }));
    m.name = 'StaticShadow'; m.castShadow = true; m.customDepthMaterial = staticDepth[side];
    return m;
  };

  perf.mergeStatic = function (root, tail) {
    if (!on) return null;
    root.updateMatrixWorld(true);
    let shown = true;
    /* 索引排成四段：其他鏡頭才看得到的、平常視角看得到的、tail 裡平常看得到的、tail 其餘的。
     * 平常視角只畫中間兩段；鏡頭一離開（表演運鏡、畫面比 2.4:1 更寬）就整段都畫；tail 藏起來時只畫前兩段。
     * near = 每個三角形在平常視角看不看得到，at = tail 從第幾個索引開始 */
    function limitView(mesh, near, at) {
      const geo = mesh.geometry, src = geo.index.array, seg = [[], [], [], []];
      if (near.length * 3 !== src.length) throw Error('perf：面數對不上');
      for (let i = 0; i < src.length; i += 3) { const s = seg[i < at ? (near[i / 3] ? 1 : 0) : (near[i / 3] ? 2 : 3)]; s.push(src[i], src[i+1], src[i+2]); }
      if (!seg[0].length && !seg[2].length && !seg[3].length) return;
      let o = 0;
      geo.userData.seg = seg.map(s => { src.set(s, o); return (o += s.length); });       // 烘焙工具（tools/lit_worlds）也要知道每一段是什麼
      mesh.onBeforeRender = function (renderer, scene, camera) { perf.segments(geo, camera, shown); };
    }
    const inv = root.matrixWorld.clone().invert(), list = [];
    root.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.visible || Array.isArray(m.material) || m.children.length) return;
      if (!(m.material.isMeshStandardMaterial || m.material.isMeshBasicMaterial) || (m.material.transparent && !m.material.userData.onePass) || m.material.colorWrite === false || shadowMats.indexOf(m.material) >= 0) return;
      list.push({ mesh: m, geo: m.geometry, mat: m.material, matrix: inv.clone().multiply(m.matrixWorld), flags: passes(m.geometry) });
    });
    // 有時要藏起來的部分排在最後：藏的時候少畫後面那一段就好
    const ends = [], under = m => { for (; m; m = m.parent) if (m === tail) return true; return false; };
    list.forEach(p => { p.tail = !!tail && under(p.mesh); });
    list.sort((a, b) => a.tail - b.tail);
    const mark = (mesh, at, total) => { if (at < total) ends.push([mesh, at]); };
    /* 影子與深度：不管什麼材質都只需要位置，全部合成一個。
     * 單面、雙面混在一起時用單面畫，雙面的把三角形複製一份反過來，結果跟分開畫一樣。
     * 合併過的材質（slotmat）整個當雙面，原本是單面還是雙面記在 userData.side */
    const twoSided = p => (p.mesh.userData.side === undefined ? p.mat.side : p.mesh.userData.side) === T.DoubleSide;
    const still = p => plain(p.mat) && p.mesh.castShadow && !p.mesh.customDepthMaterial && !p.mat.userData.moves;
    const solid = list.filter(still);
    if (solid.length > 1) {
      const mixed = solid.some(p => !twoSided(p)), side = mixed ? 0 : 1;
      const full = join(solid, ['position']), index = full.index.array, lit = [], cast = [], near = [];
      const put = (to, k, two) => { to.push(index[k], index[k+1], index[k+2]); if (two) to.push(index[k], index[k+2], index[k+1]); };
      let off = 0, castAt = -1, litAt = -1;
      for (const p of solid) {
        if (p.tail && castAt < 0) { castAt = cast.length; litAt = lit.length; }
        const two = mixed && twoSided(p);
        p.flags.forEach((f, i) => {
          if (f & 2) put(cast, off + i * 3, two);
          if (f & 1) { put(lit, off + i * 3, two); near.push(f & 4); if (two) near.push(f & 4); }
        });
        off += p.flags.length * 3;
      }
      const shadow = new T.BufferGeometry();
      shadow.setAttribute('position', full.attributes.position);
      shadow.setIndex(cast);
      full.setIndex(lit);
      const m = perf.shadowMesh(shadow, side === 1);
      solid.forEach(p => { p.mesh.castShadow = false; });
      root.add(m);
      const d = new T.Mesh(full, depthMats[side]);
      d.name = 'StaticDepth'; d.renderOrder = -1;             // 在怪物（-2）之後、場景（0）之前
      if (castAt >= 0) { mark(m, castAt, cast.length); shadow.userData.cut = castAt; }
      if (!SG.gfx.mobile) { limitView(d, near, litAt < 0 ? lit.length : litAt); root.add(d); }      // 手機的顯示卡本來就會先找出誰在最前面，多畫這一遍只是浪費
    }
    // 只投影子、不畫出來的面，影子做好之後就拿掉
    list.forEach(p => { p.home = p.flags.filter(f => f & 1).map(f => f & 4); p.mesh.geometry = p.geo = only(p.geo, p.flags, 1); });
    group(list, p => [p.mat.uuid, attrs(p.geo), p.mesh.castShadow, p.mesh.receiveShadow, p.mesh.renderOrder, p.mesh.layers.mask, p.mesh.frustumCulled].join('|')).forEach(g => {
      const near = [].concat.apply([], g.map(p => Array.from(p.home))), at = 3 * g.reduce((n, p) => n + (p.tail ? 0 : p.home.length), 0);
      if (g.length < 2) { if (g[0].geo.index) limitView(g[0].mesh, near, at); else if (g[0].tail) ends.push([g[0].mesh, 0]); return; }
      const f = g[0].mesh, m = new T.Mesh(join(g, attrs(f.geometry)), f.material);
      limitView(m, near, at);
      m.name = f.name; m.castShadow = f.castShadow; m.receiveShadow = f.receiveShadow;
      m.renderOrder = f.renderOrder; m.layers.mask = f.layers.mask; m.frustumCulled = f.frustumCulled; m.customDepthMaterial = f.customDepthMaterial;
      g.forEach(p => p.mesh.removeFromParent());
      root.add(m);
    });
    (function prune(o) { o.children.slice().forEach(prune); if (o !== root && !o.children.length && (o.type === 'Group' || o.type === 'Object3D')) o.removeFromParent(); })(root);
    // 凍結：之後 three.js 每幀更新矩陣時整棵跳過
    root.updateMatrixWorld(true);
    root.traverse(o => { o.matrixAutoUpdate = false; });
    root.matrixWorldAutoUpdate = false;
    return function (show) {
      if (show === shown) return;
      shown = show;
      ends.forEach(e => { if (e[1]) e[0].geometry.setDrawRange(0, show ? Infinity : e[1]); else e[0].visible = show; });
    };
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
  /* 所有東西（各個場景、每種怪物、每場表演的道具、換場的轉場）全部現身，畫一幀。all = 沒選中的轉場也要（warp.js） */
  function drawAll(all) {
    const scene = SG.gfx.scene, hidden = [], culled = [];
    scene.traverse(o => {
      if (o.isLight) return;
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
    });
    SG.env.moon.shadow.needsUpdate = true;
    scene.updateMatrixWorld(true);
    try { SG.warp.warm(function () { SG.gfx.render(SG.cam, 0); }, all); }
    finally {
      hidden.forEach(o => { o.visible = false; });
      culled.forEach(o => { o.frustumCulled = true; });
      SG.env.moon.shadow.needsUpdate = true;
    }
  }
  /* 編譯著色器：three.js 原本是編一支、等一支。這裡先空跑一幀把全部的著色器交給瀏覽器同時編譯，再回頭等它們完成。
   * 瀏覽器不支援查詢進度時就一支一支確認，每 40 毫秒讓出一次，進度條照樣會動 */
  perf.programs = async function (progress) {
    const R = SG.gfx.renderer, gl = R.getContext();
    if (!on) { R.compile(SG.gfx.scene, SG.cam); return; }
    const check = R.debug.checkShaderErrors;
    R.debug.checkShaderErrors = false; R.collect = true;
    try { drawAll(true); } finally { R.collect = false; R.debug.checkShaderErrors = check; }
    const ext = gl.getExtension('KHR_parallel_shader_compile'), all = R.info.programs.map(p => p.program), t0 = performance.now();
    let todo = all;
    while (todo.length) {
      const t = performance.now();
      todo = todo.filter(p => {
        if (performance.now() - t > 40) return true;
        if (ext && performance.now() - t0 < 60000 && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) return true;
        if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
          console.error('著色器編譯失敗：' + gl.getProgramInfoLog(p) + '\n' + (gl.getAttachedShaders(p) || []).map(s => gl.getShaderInfoLog(s)).join('\n'));
        }
        return false;
      });
      if (progress) progress(1 - todo.length / all.length);
      await wait(8);
    }
  };
  /* 等顯示卡把送出去的東西畫完（不擋住網頁，最多等 3 秒） */
  async function settle(gl) {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t = performance.now();
    gl.flush();
    do await wait(4); while (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - t < 3000);
    gl.deleteSync(sync);
  }
  perf.warm = async function (progress) {
    if (!on) return;
    const R = SG.gfx.renderer, scene = SG.gfx.scene, tex = texturesOf(scene);
    for (let i = 0; i < tex.length; i++) {
      R.initTexture(tex[i]);
      if (i % 6 === 5) { if (progress) progress(i / tex.length * 0.4); await wait(0); }
    }
    // 全部東西畫過一次。第一次畫某樣東西時顯示卡還要再準備一輪，一口氣畫完會停很久，所以每次只畫 80 樣沒畫過的
    const seen = new Set();
    let left = 0, more = true;
    gate = function (object, mat) {
      const key = object.id + '|' + mat.id + '|' + mat.side;
      if (seen.has(key)) return false;
      if (left <= 0) { more = true; return false; }
      left--; seen.add(key);
      return true;
    };
    try {
      for (let i = 0; more && i < 60; i++) {
        more = false; left = 80;
        drawAll();
        await settle(R.getContext());
        if (progress) progress(1 - 0.6 * Math.pow(0.8, i + 1));       // 總數事先不知道：越來越接近 1
      }
    } finally { gate = null; }
    SG.warp.warm(null, true);                                 // 沒選中的轉場畫一次就好，不用跟著分批重畫
    if (progress) progress(1);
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
