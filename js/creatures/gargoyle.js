/* 石像鬼 V2。由 GLB 提供骨架、動作與石材貼圖，遊戲控制飛行節拍、追視及落地。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, tau = Math.PI * 2;
  const scale = .895, altitude = .69;   // 展翼約 3.5m，軀幹與原版鎖定位置對齊。
  const solo = SG.qs.get('showcase') === 'gargoyle' && !SG.qs.has('cam');
  const names = ['01_Flight', '02_Glide', '04_Roar', '05_Hit', '06_Fall'];

  // 消融與陰影共用遊戲雜訊、綁定姿勢座標。即使翅膀拍動，消融邊緣仍留在石材表面。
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

  function spawn() {
    const group = new T.Group(), rig = def.model.clone(true);
    rig.scale.setScalar(scale);
    rig.position.y = altitude;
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
      mat.customProgramCacheKey = () => 'gargoyle-v2-' + mat.type;
      mat.onBeforeCompile = sh => {
        if (mat.isMeshStandardMaterial) SG.cmat.importedPBR(sh, u);
        dissolve(sh, u, false);
      };
      materials.set(src, mat);
      return mat;
    }
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    depth.customProgramCacheKey = () => 'gargoyle-v2-depth';
    depth.onBeforeCompile = sh => dissolve(sh, u, true);
    rig.traverse(o => {
      if (o.isBone) bones[o.name] = o;
      if (!o.isMesh) return;
      if (o.isSkinnedMesh) skins.push(o);
      o.material = Array.isArray(o.material) ? o.material.map(material) : material(o.material);
      o.frustumCulled = false;
      o.receiveShadow = o.castShadow = true;
      o.customDepthMaterial = depth;
    });
    // GLB 的石材、牙與眼共用骨架。每一隻各自重綁，材質獨立，幾何與貼圖共用。
    if (!skins.length) throw Error('Gargoyle_v2.glb 缺少蒙皮網格');
    const skeletons = new Map();
    for (const mesh of skins) {
      const src = mesh.skeleton;
      if (!skeletons.has(src)) {
        const joints = src.bones.map(b => bones[b.name]);
        if (joints.some(b => !b)) throw Error('Gargoyle_v2.glb 骨架不完整');
        skeletons.set(src, new T.Skeleton(joints, src.boneInverses));
      }
      mesh.bind(skeletons.get(src), mesh.bindMatrix);
    }
    const mixer = new T.AnimationMixer(rig);
    const actions = names.map(name => {
      const a = mixer.clipAction(def.clips[name]).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a;
    });
    const base = [bones.Body, bones.Neck, bones.Head].map(b => ({ q: b.quaternion, pose: b.quaternion.clone() }));
    return { group, rig, bones, mesh: skins[0], skeleton: skins[0].skeleton, mats: [...materials.values()],
      mixer, actions, base, light: window.GargoyleLight.bind(rig) };
  }

  // 將預覽的 03_Gaze 定向動作換成遊戲鏡頭方位。頸頭最多轉 48 度，超出量交由軀幹。
  const parentQ = new T.Quaternion(), turn = new T.Quaternion(), local = new T.Quaternion();
  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0);
  function orient(bone, fraction, yaw, pitch) {
    turn.setFromAxisAngle(Y, yaw * fraction).multiply(local.setFromAxisAngle(X, pitch * fraction));
    local.copy(parentQ).invert().multiply(turn).multiply(parentQ);
    bone.quaternion.premultiply(local).normalize();
  }
  function gaze(b, m, weight) {
    const d = m.data, cam = SG.cam.position, dx = cam.x - m.x, dz = cam.z - m.z;
    const a = Math.atan2(dx, dz) - m.yaw, target = Math.atan2(Math.sin(a), Math.cos(a));
    const look = d.moved ? d.look * (1 - SG.smooth(2.56, Math.PI, Math.abs(target))) : .6;
    const yaw = weight * SG.lerp(.2 * Math.sin(m.t * .33 + m.seed * 20), SG.clamp(target, -1.2, 1.2), look);
    const pitch = weight * look * SG.clamp(-Math.atan2(cam.y - m.y - .9 * m.size, Math.hypot(dx, dz)) * .45, -.279, .227);
    const joint = SG.clamp(yaw, -.838, .838);
    parentQ.copy(b.root.quaternion).multiply(b.Body.quaternion).multiply(b.Chest.quaternion);
    orient(b.Neck, .45, joint, pitch);
    parentQ.multiply(b.Neck.quaternion);
    orient(b.Head, .55, joint, pitch);
    b.Body.quaternion.premultiply(turn.setFromAxisAngle(Y, yaw - joint));
  }

  function sample(action, t, weight) {
    action.time = SG.clamp(t, 0, action.getClip().duration);
    action.setEffectiveWeight(weight);
  }
  function animate(inst, m) {
    const d = m.data, k = m.dieK, t = m.t;
    if (d.frozen && !k) return;
    if (solo && m.showcase && !d.framed) {
      // 單隻展示的原版取景只依身高，轉頭時近側的翼尖與前爪會越出畫面。
      SG.cam.home.pos.z = m.z + 3.6 * m.size;
      d.framed = true;
    }
    const [fly, glide, roar, hit, fall] = inst.actions;
    const phase = d.moved ? d.fp : m.ph / tau, g = d.moved ? d.glide : 0;
    const death = SG.smooth(0, .15, k);
    const ht = t - d.hitAt, rt = (t + m.seed * 11) % 11;
    const hurt = (1 - death) * SG.smooth(0, .06, ht) * (1 - SG.smooth(.32, hit.getClip().duration, ht));
    const cry = d.moved ? (1 - death - hurt) * SG.smooth(0, .23, rt) * (1 - SG.smooth(1.25, roar.getClip().duration, rt)) : 0;
    const flight = Math.max(0, 1 - death - hurt - cry);
    sample(fly, (phase % 1) * fly.getClip().duration, flight * (1 - g));
    sample(glide, t % glide.getClip().duration, flight * g);
    sample(roar, rt, cry);
    sample(hit, ht, hurt);
    sample(fall, k * fall.getClip().duration, death);
    // Mixer 對同一姿勢會跳過寫入，先移除上一幀的視線偏轉，避免停格與物件重用累積旋轉。
    for (const b of inst.base) b.q.copy(b.pose);
    inst.mixer.update(0);
    for (const b of inst.base) b.pose.copy(b.q);
    if (flight > 0) gaze(inst.bones, m, flight);
    inst.light(t, 1 - SG.smooth(.55, .74, k), m.seed * tau);

    // 06_Fall 在 70% 著地，實測收勢後蒙皮最低點為 -2.384。用當前飛行高度補償烘焙位移。
    const descent = SG.clamp((k - .08) / .62, 0, 1);
    inst.rig.position.y = SG.lerp(altitude, 2.384 * scale - m.y / m.size, descent * descent);
    if (k >= .7 && !d.landed && !d.pin && m.state === 1 && inst.group.visible && SG.fx && SG.game) {
      d.landed = true;
      SG.fx.smoke(m.x, .15, m.z, 6, 1.8, .8 * m.size, [.15, .15, .14], .45, .7, 1.3);
      SG.fx.burst(m.x, .2, m.z, 10, 1.5, 5, .5, .07, [.5, .48, .42], 12, .03, 3);
      SG.game.shake = Math.max(SG.game.shake, .25);
    }
  }

  function flightInit(m) {
    const d = m.data;
    d.hitAt = -1;
    d.fp = m.seed * 7; d.mode = 0; d.mt = 1.5 + m.seed * 2.5; d.glide = 0; d.h = 0;
    d.look = 0; d.lookOn = false; d.lookT = 1 + m.seed * 4; d.moved = false; d.landed = false;
  }

  const def = SG.kit.define('gargoyle', {
    height: 1.4, stride: 2.0, mass: 1.3, margin: 2.2, faceCam: .6, dieDur: 1.5,
    build() {
      const glb = SG.assets.models.gargoyle;
      if (!glb) throw Error('缺少 assets/models/gargoyle/Gargoyle_v2.glb');
      def.model = glb.scene;
      def.clips = Object.fromEntries(glb.animations.map(c => [c.name, c]));
      for (const name of names) {
        if (!def.clips[name] || !(def.clips[name].duration > 0)) throw Error('Gargoyle_v2.glb 缺少動作 ' + name);
      }
    },
    spawn, animate,
    /* 飛行：拍翅與滑翔交替；下拍時身體被往上提、上拍時往下沉 */
    init: flightInit,
    move(m, dt) {
      const d = m.data;
      if (d.fp === undefined) flightInit(m);
      d.moved = true;
      d.mt -= dt;
      if (d.mt <= 0) { d.mode = d.mode ? 0 : 1; d.mt = d.mode ? 0.9 + Math.random() * 0.9 : 2.4 + Math.random() * 2.6; }
      d.glide = SG.kit.damp(d.glide, d.mode, 2.2, dt);
      d.fp += dt * 1.25 * (1 - 0.6 * d.glide);
      d.h = SG.clamp(d.h + (d.mode ? -0.28 : 0.2) * dt, -0.35, 0.35);
      d.lookT -= dt;
      if (d.lookT <= 0) { d.lookOn = !d.lookOn; d.lookT = d.lookOn ? 1.6 + Math.random() * 1.6 : 2 + Math.random() * 3.5; }
      d.look = SG.kit.damp(d.look, d.lookOn ? 1 : 0, 3, dt);
      const p = d.fp % 1, bob = 0.1 * (p < 0.4 ? Math.sin(p / 0.4 * Math.PI) : -0.55 * Math.sin((p - 0.4) / 0.6 * Math.PI)) * (1 - d.glide);
      const base = m.showcase ? m.y : m.alt + Math.sin(m.t * m.altF * tau * 0.25 + m.seed * 6) * m.altA + (m.offY || 0) + d.h;
      m.y = base + bob;
    },
    onHit(m) { if (!m.data.frozen && m.t - m.data.hitAt > .42) m.data.hitAt = m.t; },
    hit: [['Body', .36, [0, .03, .08]], ['Chest', .30, [0, .03, .14]], ['Hips', .27, [0, -.03, -.06]],
      ['Head', .18, [0, .02, .1]], ['Carpal_L', .24], ['Carpal_R', .24],
      ['Spar_L', .34, [.09, -.05, -.18]], ['Spar_R', .34, [-.09, -.05, -.18]], ['Tail2', .13, [0, 0, -.14]]],
    anchors: { head: ['Head', [0, .05, .12]], mouth: ['Jaw', [0, -.045, .166]], chest: ['Chest', [0, 0, .08]] }
  });
})();
