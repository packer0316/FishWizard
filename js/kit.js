/* 怪物共用工具：
 *   SG.kit.define(key, def)  註冊一種怪物。def 需要：
 *     build()                    雕出模型（載入時呼叫一次），把結果放在 def 自己身上
 *     spawn()                    產生一隻的 3D 實例，回傳 kit.instance(...) 的結果
 *     animate(inst, m, dt)       每幀設定骨架姿勢（m 是遊戲邏輯的怪物資料：走路相位、狀態、受擊…）
 *     hit: [[骨名, 半徑, [x,y,z]], ...]   命中球（模型座標，跟著骨頭動）
 *     選填：height（頭頂高度，給飄字與鎖定用）、die(inst, m, k)（死亡動畫，k = 0..1）
 *   SG.kit.instance(model, matOpts, sheetMats)  產生帶材質與陰影材質的骨架實例
 *   SG.kit.prop(model, matOpts)                  不蒙皮的配件（棍棒、提燈…），用 kit.attach 掛在骨頭上 */
(function () {
  'use strict';
  var SG = window.SG;
  var kit = SG.kit = {};

  kit.define = function (key, def) { def.key = key; SG.CREATURES[key] = def; return def; };


  kit.instance = function (model, matOpts, sheetMats) {
    var mat = SG.cmat.make(matOpts);
    var inst = model.instance(mat, sheetMats);
    var mats = [mat];
    inst.mesh.customDepthMaterial = SG.cmat.depth(mat);
    inst.extras.forEach(function (e) {
      if (e.material !== mat && mats.indexOf(e.material) < 0) mats.push(e.material);
      if (e.material.userData && e.material.userData.u) e.customDepthMaterial = SG.cmat.depth(e.material);
      else e.castShadow = false;
    });
    SG.perf.front(inst.mesh); inst.extras.forEach(SG.perf.front);
    inst.mats = mats;
    inst.props = [];
    return inst;
  };

  /* 怪物身上的光暈。合併開著（slotmat.js）= 只記位置、大小、顏色，由 fx.js 跟粒子一起畫，不另外多畫一次；沒開 = 照舊用 Sprite。
   * 兩種的用法一樣：.position、.scale、.material.color / opacity / rotation。fall = [半徑, 亮度, 半徑, 亮度]：漸層中間的兩個轉折點，跟 mat.map 那張圖一樣（中心 = 1、邊緣 = 0） */
  kit.halo = function (inst, bone, mat, fall) {
    if (!SG.slotmat.on) { var s = new THREE.Sprite(mat); bone.add(s); return s; }
    var o = new THREE.Object3D();
    o.material = mat; o.fall = [Math.round(fall[0] * 100) + fall[1], Math.round(fall[2] * 100) + fall[3]];
    bone.add(o); (inst.halos = inst.halos || []).push(o);
    return o;
  };

  // 消融與陰影共用遊戲雜訊、綁定姿勢座標。動畫期間消融邊緣留在同一處表面。
  function dissolve(sh, u, depth) {
    sh.uniforms.uDiss = u.uDiss;
    sh.uniforms.uNoiseT = SG.cmat.charLight().uNoiseT;
    sh.vertexShader = 'varying vec3 vRest;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvRest=position;');
    sh.fragmentShader = 'varying vec3 vRest;\nuniform sampler2D uNoiseT;\nuniform vec4 uDiss;\n' +
      sh.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        float edge = 1.;
        if (uDiss.a > 0.) {
          float n = texture2D(uNoiseT, vRest.xy*.9 + vRest.z*.37).r*.65 + texture2D(uNoiseT, vRest.zy*2.1).g*.35;
          edge = n - (uDiss.a*1.15 - .08);
          if (edge < 0.) discard;
        }
      `);
    if (!depth) sh.fragmentShader = sh.fragmentShader.replace('#include <output_fragment>', `
      outgoingLight += uDiss.rgb * (1. - smoothstep(0., .09, edge)) * 3.;
      #include <output_fragment>`);
  }

  // 每個實例重綁自己的骨架與材質狀態，模型的網格和貼圖可以共用。
  kit.glbInstance = function (def) {
    const T = window.THREE;
    SG.perf.mergeRig(def.model, { cast: def.casts, slots: def.slots, self: def.self });          // 只有第一隻會真的合併
    const group = new T.Group(), rig = def.model.clone(true);
    group.add(rig);
    const bones = Object.create(null), skins = [], materials = new Map();
    const u = {
      uScale: { value: 1 }, uTime: { value: 0 }, uStone: { value: 0 }, uCharK: { value: 1 },
      uHit: { value: new T.Vector4(1, .85, .6, 0) }, uDiss: { value: new T.Vector4(1, .7, .3, 0) },
      uTint: { value: new T.Vector4(1, 1, 1, 0) }, uRim: { value: new T.Vector4(.075, .105, .14, 3) }
    };
    function material(src) {
      if (materials.has(src)) return materials.get(src);
      const mat = src.clone();
      mat.userData.u = u;
      mat.customProgramCacheKey = () => 'glb-character-' + mat.type + (mat.userData.glow || '');
      mat.onBeforeCompile = sh => {
        if (mat.isMeshStandardMaterial) SG.cmat.importedPBR(sh, u);
        if (mat.userData.glow && !mat.slotU) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', SG.slotmat.glow(mat.userData.glow, 'sampledDiffuseColor.a'));   // 不合併材質時（?merge=0）
        dissolve(sh, u, false);
      };
      SG.slotmat.bind(mat);
      materials.set(src, mat);
      return mat;
    }
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    depth.customProgramCacheKey = () => 'glb-character-depth';
    depth.onBeforeCompile = sh => dissolve(sh, u, true);
    rig.traverse(o => {
      if (o.isBone) bones[o.name] = o;
      if (!o.isMesh) return;
      if (o.isSkinnedMesh) skins.push(o);
      if (o.userData.shadowOnly) return;
      o.material = Array.isArray(o.material) ? o.material.map(material) : material(o.material);
      o.frustumCulled = false;
      o.receiveShadow = o.castShadow = true;
      o.customDepthMaterial = depth;
      if (o.material.userData && o.material.userData.slotBlend) o.renderOrder = SG.slotmat.ORDER;
    });
    if (!skins.length) throw Error(def.key + ' GLB 缺少蒙皮網格');
    for (const mat of materials.values()) SG.slotmat.bindDepth(depth, mat);
    SG.perf.finishRig(rig, depth);
    const skeletons = new Map();
    for (const mesh of skins) {
      const src = mesh.skeleton;
      if (!skeletons.has(src)) {
        const joints = src.bones.map(b => bones[b.name]);
        if (joints.some(b => !b)) throw Error(def.key + ' GLB 骨架不完整');
        skeletons.set(src, new T.Skeleton(joints, src.boneInverses));
      }
      mesh.bind(skeletons.get(src), mesh.bindMatrix);
    }
    return { group, rig, bones, mesh: skins[0], skeleton: skins[0].skeleton,
      mats: [...materials.values()], mixer: new T.AnimationMixer(rig) };
  };


  /* 不蒙皮的配件：一般 Mesh，共用怪物材質的著色器 */
  kit.prop = function (model, matOpts) {
    var mat = SG.cmat.make(matOpts);
    var mesh = new THREE.Mesh(model.geometry, mat);
    mesh.customDepthMaterial = SG.cmat.depth(mat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    return mesh;
  };
  /* 把配件掛在骨頭上：pos 是相對於關節的位置（模型座標方向）、rot 是歐拉角 */
  kit.attach = function (inst, boneName, mesh, pos, rot) {
    var b = inst.bones[boneName];
    mesh.position.fromArray(pos || [0, 0, 0]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    b.add(mesh);
    inst.props.push(mesh);
    if (inst.mats.indexOf(mesh.material) < 0) inst.mats.push(mesh.material);
    return mesh;
  };

  /* 每幀更新材質參數：受擊閃光、溶解、時間、縮放 */
  kit.uniforms = function (inst, hit, diss, time, scale, hitCol, dissCol) {
    for (var i = 0; i < inst.mats.length; i++) {
      var u = inst.mats[i].userData.u;
      if (!u) continue;
      u.uHit.value.w = hit; u.uDiss.value.w = diss; u.uTime.value = time; u.uScale.value = scale;
      if (hitCol) u.uHit.value.set(hitCol[0], hitCol[1], hitCol[2], hit);
      if (dissCol) u.uDiss.value.set(dissCol[0], dissCol[1], dissCol[2], diss);
    }
  };

  /* 狀態調色（被寒氣凍住、被藤蔓纏住、被龍焰燒焦）：a = 強度 0..1；a = 0 還原 */
  kit.tint = function (inst, r, g, b, a) {
    for (var i = 0; i < inst.mats.length; i++) { var u = inst.mats[i].userData.u; if (u) u.uTint.value.set(r, g, b, a); }
  };

  /* 石化（雞蛇的凝視）：k = 0..1，顏色褪成灰白的石頭；k = 0 還原 */
  kit.stone = function (inst, k) {
    for (var i = 0; i < inst.mats.length; i++) { var u = inst.mats[i].userData.u; if (u && u.uStone) u.uStone.value = k; }
  };

  /* 讓所有骨頭回到靜止姿勢（每幀動畫前呼叫） */
  kit.reset = function (inst) {
    for (var i = 0; i < inst.list.length; i++) {
      var b = inst.list[i];
      b.rotation.set(0, 0, 0);
      b.position.copy(inst.rest[b.name]);
      b.scale.set(1, 1, 1);
    }
  };
  kit.rot = function (inst, name, x, y, z) { var b = inst.bones[name]; b.rotation.set(x || 0, y || 0, z || 0); return b; };
  kit.addRot = function (inst, name, x, y, z) { var b = inst.bones[name]; b.rotation.x += x || 0; b.rotation.y += y || 0; b.rotation.z += z || 0; return b; };

  /* 命中球的世界座標：out = [[x,y,z,r], ...] */
  var V = new THREE.Vector3();
  kit.hitWorld = function (def, inst, scale, out) {
    var h = def.hit;
    for (var i = 0; i < h.length; i++) {
      var b = inst.bones[h[i][0]], o = h[i][2] || [0, 0, 0];
      V.set(o[0], o[1], o[2]).applyMatrix4(b.matrixWorld);
      var e = out[i] || (out[i] = [0, 0, 0, 0]);
      e[0] = V.x; e[1] = V.y; e[2] = V.z; e[3] = h[i][1] * scale;
    }
    out.length = h.length;
    return out;
  };

  /* 掛點的世界座標（龍的嘴、幽魂的提燈…）：def.anchors = { 名稱: [骨名, [x,y,z]] }，座標是靜止姿勢下相對於該關節的偏移 */
  kit.anchor = function (def, inst, name, out) {
    var a = def.anchors && def.anchors[name];
    out = out || new THREE.Vector3();
    if (!a) return out.setFromMatrixPosition(inst.group.matrixWorld);
    return out.set(a[1][0], a[1][1], a[1][2]).applyMatrix4(inst.bones[a[0]].matrixWorld);
  };

  /* 常用：雜訊上色（皮膚斑駁、苔蘚、樹皮深淺） */
  kit.mottle = function (base, dark, freq, amt, seed) {
    var N = SG.SDF.fbm3;
    seed = seed || 0;
    return function (x, y, z, out) {
      var n = N(x * freq + seed, y * freq, z * freq, 3) * 0.5 + 0.5;
      var k = Math.min(1, Math.max(0, (n - 0.5) * amt + 0.5));
      out[0] = base[0] + (dark[0] - base[0]) * k; out[1] = base[1] + (dark[1] - base[1]) * k; out[2] = base[2] + (dark[2] - base[2]) * k;
    };
  };
  /* 常用：位移（肌肉起伏、樹皮溝紋） */
  kit.bumpy = function (freq, amp, seed) {
    var N = SG.SDF.noise3; seed = seed || 0;
    return function (x, y, z) { return N(x * freq + seed, y * freq, z * freq) * amp; };
  };

  /* 平滑趨近（與幀率無關） */
  kit.damp = function (a, b, rate, dt) { return b + (a - b) * Math.exp(-rate * dt); };
})();
