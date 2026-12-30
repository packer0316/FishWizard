/* 鐵鍊守財奴 V13。GLB 由 preload.js 讀取，assets.js 解析。場上與處刑台共用同一套骨架。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, T = THREE, TAU = Math.PI * 2;
  var point = new T.Vector3();
  var clips = [
    'Idle_Cane', 'Walk_Shuffle', 'Check_Gold', 'Hit_L', 'Hit_R', 'Death_Fallback',
    'Fall_Disarm', 'Drag_Loop', 'Summon_Look', 'Chain_Latch', 'Yank_Kneel', 'Neck_Lock',
    'Draw_Five', 'Offer_Loop', 'Number_Loss', 'Joker_Tug', 'Joker_Shock', 'Blade_Flinch',
    'Blade_Release', 'Ash_Hold', 'Walk_Forward'
  ];

  // 與 V11 預覽相同的三層立體噪訊。角色腳底為原點，蒙皮、金屬配件和深度通道共用同一個消融面。
  var ashHead = `
  varying vec3 vAsh;
  uniform vec4 uDiss;
  float h3(vec3 c){
    // 格點座標各乘 √2、√3、√5 的小數部分，混起來再用黃金比例打散兩次
    uvec3 q=uvec3(ivec3(c))*uvec3(0x6A09E667u,0xBB67AE85u,0x3C6EF373u);
    uint n=q.x^(q.y+(q.x>>11))^(q.z+(q.y>>9));
    n=(n^(n>>15))*0x9E3779B9u; n=(n^(n>>13))*0x9E3779B9u;
    return float(n>>16)/65536.;
  }
  float n3(vec3 p){
    vec3 i=floor(p);vec3 f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
     mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  `;
  var ashMask = `
  float edge = 1.0;
  if (uDiss.a > 0.0001) {
    float n = .42*n3(vAsh*8.1) + .24*n3(vAsh*31.) + .12*n3(vAsh*107.) + .22*vAsh.y;
    edge = n + .03 - uDiss.a*1.12;
    if (edge < 0.0 || uDiss.a >= 1.0) discard;
  }
  `;
  function ash(sh, u, depth) {
    sh.uniforms.uDiss = u.uDiss; sh.uniforms.uScale = u.uScale; sh.uniforms.uBase = u.uBase;
    sh.vertexShader = 'varying vec3 vAsh; uniform vec3 uBase; uniform float uScale;\n' +
      sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vAsh = ((modelMatrix * vec4(transformed, 1.)).xyz - uBase) / max(uScale, .001);`);
    sh.fragmentShader = ashHead + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + ashMask);
    if (!depth) sh.fragmentShader = sh.fragmentShader.replace('#include <output_fragment>', `
      if (uDiss.a > 0.0001) {
        outgoingLight *= smoothstep(-.024, .086, edge);
        outgoingLight += uDiss.rgb * vec3(4.9, 1.83, .423) * (1. - smoothstep(.0, .053, edge));
      }
      #include <output_fragment>`);
  }

  function skinInstance(group) {
    var bones = Object.create(null), materials = new Map(), meshes = [];
    var u = {
      uBase: { value: group.position }, uScale: { value: 1 }, uTime: { value: 0 },
      uHit: { value: new T.Vector4(1, .85, .6, 0) }, uDiss: { value: new T.Vector4(1, .7, .3, 0) },
      uTint: { value: new T.Vector4(1, 1, 1, 0) }, uStone: { value: 0 },
      uRim: { value: new T.Vector4(.054, .042, .072, 3) }, uCharK: { value: 1 }
    };
    var depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    depth.customProgramCacheKey = function () { return 'miser11-depth'; };
    depth.onBeforeCompile = function (sh) { ash(sh, u, true); };
    function material(src) {
      if (!materials.has(src)) {
        var mat = src.clone();
        mat.userData.u = u;
        mat.customProgramCacheKey = function () { return 'miser11-pbr'; };
        mat.onBeforeCompile = function (sh) { SG.cmat.importedPBR(sh, u); ash(sh, u, false); };
        SG.slotmat.bind(mat);
        materials.set(src, mat);
      }
      return materials.get(src);
    }
    group.traverse(function (o) {
      if (o.name) bones[o.name] = o;
      if (!o.isMesh) return;
      meshes.push(o);
      if (o.userData.shadowOnly) return;
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = true;
      o.material = Array.isArray(o.material) ? o.material.map(material) : material(o.material);
      o.customDepthMaterial = depth;
    });
    SG.perf.finishRig(group, depth);
    // Object3D.clone() 會保留來源 skeleton。每隻建立一套獨立骨架，供不同部位共同使用。
    var skinned = meshes.filter(function (o) { return o.isSkinnedMesh; });
    var source = skinned[0].skeleton;
    var skeleton = new T.Skeleton(source.bones.map(function (b) { return bones[b.name]; }), source.boneInverses);
    skinned.forEach(function (mesh) { mesh.bind(skeleton, mesh.bindMatrix); });
    return { group: group, bones: bones, skeleton: skeleton, mesh: skinned[0], mats: Array.from(materials.values()),
      mixer: new T.AnimationMixer(group), actions: [], current: null, blend: null };
  }

  // 時間由遊戲控制，暫停、慢動作、抽牌等待或切換場景都不會有第二個計時器繼續前進。
  function action(inst, id) {
    if (!inst.actions[id]) {
      var a = inst.mixer.clipAction(def.actions[id]);
      a.setLoop(T.LoopOnce, 1); a.clampWhenFinished = true;
      inst.actions[id] = a;
    }
    return inst.actions[id];
  }
  function sample(inst, id, time, overlay, seconds, weight) {
    // 同一幀可能取樣兩次。先撤銷上一個握姿，避免關節旋轉和鏈節位移累加。
    if (window.MiserGrip7) window.MiserGrip7.reset(inst.bones);
    var a = action(inst, id), b = overlay && weight > 0 ? action(inst, overlay) : null;
    if (inst.current !== a || inst.blend !== b) {
      if (inst.current && inst.current !== a && inst.current !== b) inst.current.stop();
      if (inst.blend && inst.blend !== a && inst.blend !== b) inst.blend.stop();
      inst.current = a; inst.blend = b;
      a.play(); a.paused = true;
      if (b) { b.play(); b.paused = true; }
    }
    a.time = SG.clamp(time, 0, def.actions[id].duration);
    a.setEffectiveWeight(b ? 1 - weight : 1);
    if (b) {
      b.time = SG.clamp(seconds, 0, def.actions[overlay].duration);
      b.setEffectiveWeight(weight);
    }
    inst.mixer.update(0);
  }

  function animate(inst, m, dt) {
    var data = m.data, ex = data.exe;
    if (ex && ex.clip) {
      sample(inst, ex.clip, ex.clipTime);
      return;
    }
    if (m.dieK > 0) {
      sample(inst, 6, m.dieK * def.actions[6].duration);
      return;
    }
    // game.js 負責世界位移。使用原地步態，依路程更新相位，避免把第 21 段的前進位移加兩次。
    var idle = SG.qs.get('still') || m.moveK < .01 && !m.act;
    var base = idle ? 1 : 2;
    var time = idle ? m.t % def.actions[1].duration : (m.ph / TAU % 1) * def.actions[2].duration;
    if (m.act && !ex) {
      var w = SG.smooth(0, .065, m.actT) * (1 - SG.smooth(.925, 1, m.actT));
      sample(inst, base, time, 3, m.actT * def.actDur, w);
    } else if (data.hitClip && m.t - data.hitStart < def.actions[data.hitClip].duration) {
      var t = m.t - data.hitStart;
      sample(inst, base, time, data.hitClip, t, SG.smooth(0, .055, t) * (1 - SG.smooth(.25, .43, t)));
    } else sample(inst, base, time);
  }

  var def = kit.define('miser', {
    height: 1.5, stride: .8 * SG.MISER_SCALE * SG.MISER_FIELD, mass: 2.2, margin: 2.4, faceCam: .35, zBand: [.04, .8],
    dieDur: 2.2, actEvery: [8, 13], actDur: 2.6, actHit: .42,
    hit: [['chest', .3, [0, 0, .02]], ['sack', .36, [0, -.12, -.18]], ['sackB', .45, [0, .05, -.1]],
      ['head', .15, [0, -.018, .14]], ['pelvis', .22, [0, 0, .04]], ['knL', .11, [0, -.08, 0]], ['knR', .11, [0, -.08, 0]]],
    anchors: {
      head: ['head', [0, .012, .135]], eyes: ['head', [0, -.029, .211]], mouth: ['head', [0, -.084, .19]],
      neck: ['neckLock', [0, 0, 0]], faceAim: ['faceAim', [0, 0, 0]],
      handL: ['palmL', [0, 0, 0]], handR: ['palmR', [0, 0, 0]], fan: ['fan', [0, 0, 0]],
      bagMouth: ['bagMouth', [0, 0, 0]], drawSocket: ['drawSocket', [0, 0, 0]],
      wristL: ['wristL', [0, -.0515, 0]], wristR: ['wristR', [0, -.0515, 0]],
      chest: ['chest', [0, 0, .17]], hips: ['pelvis', [0, 0, 0]],
      kneeL: ['knL', [0, 0, .02]], kneeR: ['knR', [0, 0, .02]],
      chainL: ['cL15', [0, 0, .054]], chainR: ['cR15', [0, 0, .054]]
    },
    build: function () {
      var glb = SG.assets.models.miser;
      if (!glb) throw new Error('缺少 assets/models/miser/Miser_v14.glb');
      def.model = glb.scene;
      def.actions = [null];
      clips.forEach(function (label, i) {
        var name = String(i + 1).padStart(2, '0') + '_' + label;
        var clip = T.AnimationClip.findByName(glb.animations, name);
        if (!clip) throw new Error('Miser_v14.glb 缺少動作 ' + name);
        def.actions.push(clip);
      });
      Object.keys(def.anchors).forEach(function (key) {
        var name = def.anchors[key][0];
        if (!def.model.getObjectByName(name)) throw new Error('Miser_v14.glb 缺少節點 ' + name);
      });
    },
    spawn: function () { SG.perf.mergeRig(def.model, { slots: {} }); return skinInstance(def.model.clone(true)); },
    init: function (m) {
      var inst = m.inst;
      inst.mixer.stopAllAction(); inst.current = inst.blend = null;
      sample(inst, 2, (m.ph / TAU % 1) * def.actions[2].duration);
    },
    onHit: function (m, dx, dz) {
      if (m.data.frozen || m.act || m.show || (m.data.hitClip && m.t - m.data.hitStart < .25)) return;
      m.data.hitClip = dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw) > 0 ? 4 : 5;
      m.data.hitStart = m.t;
    },
    onAct: function (m) {
      if (!m.inst || !SG.fx) return;
      var p = kit.anchor(def, m.inst, 'bagMouth', point), f = SG.fx, s = m.size || 1;
      f.burst(p.x, p.y + 0.05 * s, p.z, 7, 1.0, 2.4, 0.55, 0.05, [2.2, 1.5, 0.45], 6, 0.02, 1.2);
      for (var i = 0; i < 4; i++) {
        var a = Math.random() * TAU, r = (0.08 + Math.random() * 0.16) * s;
        f.ring(p.x + Math.cos(a) * r, p.y + (0.03 + Math.random() * 0.1) * s, p.z + Math.sin(a) * r, 0.02, 0.16 + Math.random() * 0.08, 0.35 + Math.random() * 0.2, [2.4, 1.7, 0.6], false, f.S.STAR);
      }
      f.glow(p.x, p.y + 0.06 * s, p.z, 0.12 * s, 0.4 * s, 0.3, [0.9, 0.6, 0.18]);
    },

    animate: animate,
    sample: sample
  });
})();
