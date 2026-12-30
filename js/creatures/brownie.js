/* 布朗尼家精 V3。頭與鬍鬚、含脖子的身體、麻布罩衫和燈籠各自獨立。
 * 以遊戲的行走距離、舉燈和死亡進度取樣。提環、衣襬和鬍鬚的擺動已經烘在動畫裡。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit, smooth = SG.smooth;
  const scale = .97, tau = 2 * Math.PI;
  const names = ['01_Idle', '02_Scurry', '03_Glance', '04_RaiseLamp', '05_Hit', '06_Fall'];

  function build() {
    const glb = SG.assets.models.brownie;
    if (!glb) throw Error('缺少 assets/models/brownie/Brownie_v5.glb');
    def.model = glb.scene;
    def.clips = names.map(name => {
      const clip = T.AnimationClip.findByName(glb.animations, name);
      if (!clip || !clip.duration) throw Error('Brownie_v5.glb 缺少動作 ' + name);
      return clip;
    });
    // 行走中張望、受擊時保留原步態。提燈側整條手臂一起動，握點不脫離手掌。
    function layer(index, joints) {
      const clip = def.clips[index].clone();
      clip.tracks = clip.tracks.filter(t => joints.test(t.name));
      def.clips[index] = T.AnimationUtils.makeClipAdditive(clip, 0, def.clips[0]);
    }
    layer(2, /^(Neck|Head|Ear_|Forelock|Beard)/);
    layer(4, /^(Spine|Chest|Neck|Head|Ear_|Forelock|Beard|UpperArm_|Forearm_|Hand_|Fingers_|Lamp|Hood)/);
  }

  let haloTexture;
  function lantern(inst) {
    if (!haloTexture) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const ctx = c.getContext('2d'), grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [r, a] of [[0, 1], [.14, .55], [.44, .13], [1, 0]]) grad.addColorStop(r, 'rgba(255,255,255,' + a + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      haloTexture = new T.CanvasTexture(c);
    }
    const halo = inst.halo = kit.halo(inst, inst.bones.Lamp, new T.SpriteMaterial({
      map: haloTexture, color: new T.Color(2.55, 1.04, .25), blending: T.AdditiveBlending,
      transparent: true, depthWrite: false, fog: false
    }), [.14, .55, .44, .13]);
    halo.position.set(0, -.19, 0);

    // 以火焰骨骼的世界位置補暖光。只照亮自己的網格，多隻同場也不用增加場景的點光源。
    const u = inst.mats[0].userData.u;
    u.uCharK.value = 1.32;
    u.uFlameWorld = { value: inst.bones.Flame.matrixWorld };
    u.uFire = { value: 1 };
    for (const mat of inst.mats) {
      if (mat.name === 'LanternPane') inst.glass = mat;
      if (mat.name === 'LanternFlame') inst.flame = mat;
      const pbr = mat.onBeforeCompile, key = mat.customProgramCacheKey();   // 合併材質的格數、貼圖組合都在這串裡，不能蓋掉
      mat.customProgramCacheKey = () => 'brownie-lantern-' + key;
      mat.onBeforeCompile = sh => {
        pbr(sh);
        sh.fragmentShader = 'uniform mat4 uFlameWorld; uniform float uFire, uScale;\n' +
          sh.fragmentShader.replace('#include <output_fragment>', `
            vec3 rayToFire = (viewMatrix * uFlameWorld[3]).xyz + vViewPosition;
            float fireD2 = max(.00001, dot(rayToFire, rayToFire));
            float reach = max(0., 1. - fireD2 / (.22*uScale*uScale));
            float lit = max(0., dot(normal, rayToFire) * inversesqrt(fireD2));
            outgoingLight += vec3(.76,.29,.07)*sqrt(diffuseColor.rgb)*lit*reach*reach*uFire*(1.-uStone);
            #include <output_fragment>`);
      };
    }
    // 全身合成一種材質時沒有單獨的火焰材質，亮度改寫在它那一格
    if (inst.flame) inst.fireK = inst.flame.emissiveIntensity;
    else inst.flameSlot = SG.slotmat.slot(inst.mats.find(mat => mat !== inst.glass), 'LanternFlame');
    inst.rig.traverse(o => {
      if (o.material === inst.glass || o.material === inst.flame) o.castShadow = false;
    });
  }

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.rig.scale.setScalar(scale);
    inst.actions = def.clips.map(clip => {
      const a = inst.mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a.setEffectiveWeight(0);
    });
    lantern(inst);
    return inst;
  }

  function sample(a, t, weight) {
    a.time = SG.clamp(t, 0, a.getClip().duration);
    a.setEffectiveWeight(weight);
  }

  function pose(inst, m) {
    const d = m.data, k = m.dieK, t = m.t;
    const [idle, walk, look, raise, hit, fall] = inst.actions;
    if (k > 0) {
      // 中途被擊殺時從上一幀銜接跪倒，避免提燈突然跳回腰側。
      const w = d.lastPose ? smooth(0, .12, k) : 1;
      for (let i = 0; i < 5; i++) inst.actions[i].setEffectiveWeight(w < 1 ? d.lastPose[i] * (1 - w) : 0);
      sample(fall, k * fall.getClip().duration, w);
    } else {
      const act = m.act ? smooth(0, .10, m.actT) * (1 - smooth(.91, 1, m.actT)) : 0;
      const still = m.showcase && SG.qs.has('still');
      const go = still ? 0 : m.moveK;
      const phase = d.moved ? d.phase + (m.ph - d.phase) / (m.size * scale) : m.ph;
      sample(idle, t % idle.getClip().duration, (1 - go) * (1 - act));
      sample(walk, (phase / tau % 1) * walk.getClip().duration, go * (1 - act));
      sample(raise, m.actT * raise.getClip().duration, act);
      const ht = t - d.hitAt, glance = (t + 8 * m.seed) % 5.35;
      const hurt = smooth(0, .04, ht) * (1 - smooth(.39, .60, ht));
      const watching = !still && d.moved && !d.pin ? smooth(0, .13, glance) * (1 - smooth(1.55, 1.8, glance)) : 0;
      sample(look, glance, watching * (1 - act) * (1 - hurt));
      sample(hit, ht, hurt * (1 - .66 * act));
      fall.setEffectiveWeight(0);
    }
    inst.mixer.update(0);
  }

  function animate(inst, m) {
    if (!m.data.frozen || m.dieK > 0) pose(inst, m);
    const u = inst.mats[0].userData.u;
    const flicker = .88 + .09 * Math.sin(m.t * 12.7 + m.seed * 17) + .055 * Math.sin(m.t * 29.1);
    const fire = flicker * (1 - smooth(.15, .60, m.dieK));
    u.uFire.value = fire;
    if (inst.flameSlot) inst.flameSlot.glow(fire); else inst.flame.emissiveIntensity = inst.fireK * fire;
    if (inst.glass) inst.glass.emissiveIntensity = fire;          // V2 模型拿掉了燈罩玻璃
    inst.halo.material.opacity = fire * (1 - u.uStone.value) * (1 - m.diss);
    inst.halo.scale.setScalar(.31 + .063 * flicker);
  }

  const def = kit.define('brownie', {
    slots: { double: 'cull', solidShadow: true },    // 全身合成一種材質，一次畫完（slotmat.js）；影子投實心的，跟其他怪物同一支著色器
    casts: mat => mat.name !== 'LanternPane' && mat.name !== 'LanternFlame',
    height: .97, stride: .58, mass: .85, margin: 1.4, dieDur: 1.6,
    actEvery: [7, 14], actDur: 2.2,
    hit: [['Chest', .20, [0, -.04, .03]], ['Head', .13, [0, .044, .043]], ['Pelvis', .17, [0, -.08, .02]]],
    anchors: { lamp: ['Lamp', [0, -.19, 0]], head: ['Head', [0, .043, .066]] },
    build, spawn, animate,
    init(m) { m.data.phase = m.ph; m.data.hitAt = -1; },
    move(m) { m.data.moved = true; m.y = 0; },
    onHit(m) {
      if (!m.data.frozen && m.t - m.data.hitAt > .38) m.data.hitAt = m.t;
    },
    onDie(m) { m.data.lastPose = m.inst.actions.map(a => a.getEffectiveWeight()); }
  });
})();
