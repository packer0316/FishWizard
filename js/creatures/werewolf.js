/* 月夜狼人 V2。GLB 含身體、獨立六節尾巴與所有毛皮貼圖。
 * 巡場依實際位移踏步。月下狂獵由 shows.js 指定路徑、騰空高度、揮爪側和命中時間。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit, smooth = SG.smooth;
  const tau = 2 * Math.PI, scale = 1.06; // 潛行壓低肩背後，耳尖對齊原版的 2.4 m。
  const names = ['01_Idle', '02_Stalk', '03_Scent', '04_Howl', '05_Lunge', '06_Slash_R',
    '07_Slash_L', '08_Leap', '09_Hit', '10_Fall', '11_Hunt'];
  const axisX = new T.Vector3(1, 0, 0), lean = new T.Quaternion();
  const solo = SG.qs.get('showcase') === 'werewolf' && !SG.qs.has('cam');
  const dev = SG.qs.has('lunge') || SG.qs.has('slash');
  const unit = x => SG.clamp(x, 0, 1);

  // 嗅探與受擊只疊上半身的旋轉，足部持續按原來的步距著地。
  function overlay(clip, joints) {
    const layer = clip.clone();
    layer.tracks = layer.tracks.filter(t => joints.test(t.name));
    return T.AnimationUtils.makeClipAdditive(layer, 0, def.clips['01_Idle']);
  }

  function build() {
    const glb = SG.assets.models.werewolf;
    if (!glb) throw Error('缺少 assets/models/werewolf/Werewolf_v2.glb');
    def.model = glb.scene;
    def.clips = Object.fromEntries(glb.animations.map(c => [c.name, c]));
    for (const name of names) {
      if (!(def.clips[name] && def.clips[name].duration > 0)) throw Error('Werewolf_v2.glb 缺少動作 ' + name);
    }
    def.clips['03_Scent'] = overlay(def.clips['03_Scent'], /^(Neck|Head|Jaw|Ear_)/);
    def.clips['09_Hit'] = overlay(def.clips['09_Hit'], /^(Spine|Chest|Neck|Head|Jaw|Ear_|Shoulder_|UpperArm_|Forearm_|Hand_|Fingers_|Tail)/);

    // 只移除預覽用的拋物線，保留髖部蓄力、收腿和落地緩衝。場上高度由 m.lift 控制。
    const leap = def.clips['08_Leap'] = def.clips['08_Leap'].clone();
    const root = leap.tracks.find(t => t.name === 'Root.position');
    root.times.forEach((t, i) => {
      const p = unit((t - .232) / (.756 - .232));
      root.values[i * 3 + 1] -= .73 * 4 * p * (1 - p);
    });
  }

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.rig.scale.setScalar(scale);
    // 月夜場景下深棕色容易融進石地，只補這隻狼人的角色光。
    const u = inst.mats[0].userData.u;
    u.uCharK.value = 2.25;
    u.uRim.value.set(.096, .108, .145, 2.85);
    inst.actions = names.map(name => {
      const a = inst.mixer.clipAction(def.clips[name]).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a;
    });
    inst.offsets = [inst.bones.Spine, inst.bones.Neck, inst.bones.Head].map(b => ({ bone: b, rest: b.quaternion.clone() }));
    return inst;
  }

  function sample(action, time, weight) {
    action.time = SG.clamp(time, 0, action.getClip().duration);
    action.setEffectiveWeight(weight);
  }

  // 11_Hunt 只用頭尾兩次長嚎。中央的固定三連擊改成隨實際獵物數量串接的撲擊和左右爪。
  function hunt(actions, sh, dt) {
    const d = sh.data, elapsed = sh.t - d.t0;
    const [idle, , , , lunge, right, left, leap, , , call] = actions;
    if (d.st === 0) {
      const up = smooth(0, .16, sh.t);
      sample(idle, 0, 1 - up);
      sample(call, sh.t, up);
    } else if (d.st === 3) {
      const p = unit(elapsed / .8);
      sample(call, 3.70 + p * 1.30, 1);
    } else {
      const striking = d.st === 2;
      const p = striking ? 1 : unit(elapsed / d.dur);
      // game.update 早於 shows.update 一幀。這次更新跨過命中時刻就直接取爪尖交會的姿勢。
      const contact = striking && !d.hit && elapsed + dt >= .15;
      const swing = contact ? .5 : striking ? unit(elapsed / .30) : 0;
      const air = d.y1 > .08 || d.y0 > .08;
      const launch = smooth(0, .32, p);
      const swipe = smooth(0, .29, swing);
      // 在換手時先接續上一爪的收勢，第一撲則從長嚎蓄力。
      if (d.i === 0) sample(call, 1.20, 1 - launch);
      else sample(idle, 0, 1 - launch);
      sample(air ? leap : lunge, air ? .16 + p * .49 : .09 + p * .26, launch * (1 - swipe));
      sample(d.arm ? left : right, .6 * swing, swipe);
      if (striking) {
        // 以脊椎為支點，把爪尖從原本的胸口高度帶向矮小目標。限制俯身角，讓後腿保持著地。
        const height = (d.aimY - d.y1) / (sh.m.size * scale);
        const pitch = Math.atan2(1.53 - 1.24, 1.32) - Math.atan2(height - 1.24, 1.32);
        return SG.clamp(pitch, -.2, .66) * smooth(.05, .43, swing) * (1 - smooth(.61, .96, swing));
      }
    }
    return 0;
  }

  function animate(inst, m, dt) {
    const d = m.data, k = m.dieK, t = m.t;
    if (d.frozen && !k) return;
    if (solo && m.showcase && !d.framed) {
      // 展示模式預留仰頭長嚎與前伸的空間，不影響正式遊戲鏡頭。
      SG.cam.home.target.y = 1.31 * m.size;
      SG.cam.home.pos.z = m.z + 4.50 * m.size;
      d.framed = true;
    }
    const actions = inst.actions;
    const [idle, walk, scent, howl, lunge, right, left, , hit, fall] = actions;
    for (const a of actions) a.setEffectiveWeight(0);
    let look = 0, pitch = 0;
    if (k > 0) {
      // 上一個動作可能在半途被殺，保留該幀姿勢銜接踉蹌、跪地、側摔。
      const blend = d.lastPose ? smooth(0, .12, k) : 1;
      if (blend < 1) actions.forEach((a, i) => a.setEffectiveWeight(d.lastPose[i] * (1 - blend)));
      sample(fall, k * fall.getClip().duration, blend);
    } else if (m.show) {
      pitch = hunt(actions, m.show, dt);
    } else if (dev) {
      const slash = unit(+SG.qs.get('slash')), dash = unit(+SG.qs.get('lunge'));
      sample(idle, 0, slash ? 0 : 1 - dash);
      sample(lunge, .30, slash ? 0 : dash);
      sample(+SG.qs.get('arm') ? left : right, slash * .6, slash ? 1 : 0);
    } else {
      const act = m.act ? smooth(0, .12, m.actT) * (1 - smooth(.88, 1, m.actT)) : 0;
      const go = m.showcase && SG.qs.has('still') ? 0 : m.moveK;
      const phase = d.moved ? d.startPhase + (m.ph - d.startPhase) / (m.size * scale) : m.ph;
      sample(idle, t % 2.4, (1 - act) * (1 - go));
      sample(walk, (phase / tau % 1) * walk.getClip().duration, (1 - act) * go);
      sample(howl, m.actT * howl.getClip().duration, act);
      const ht = t - d.hitAt, st = (t + m.seed * 6) % 7.5;
      const hurt = smooth(0, .05, ht) * (1 - smooth(.35, .6, ht));
      const sniff = d.moved ? smooth(0, .24, st) * (1 - smooth(2, 2.4, st)) * (1 - act) * (1 - hurt) : 0;
      sample(hit, ht, hurt * (1 - .6 * act));
      sample(scent, st, sniff);
      if (d.moved && !d.pin) {
        const cam = SG.cam.position;
        const angle = Math.atan2(cam.x - m.x, cam.z - m.z) - m.yaw;
        const yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
        const watch = smooth(.16, .72, .5 + .5 * Math.sin(t * .64 + m.seed * 9));
        look = SG.clamp(yaw, -.95, .95) * (1 - smooth(2.4, Math.PI, Math.abs(yaw))) *
          watch * (1 - sniff) * (1 - act) * (1 - hurt);
      }
    }
    // Mixer 略過相同幀的寫入，先還原上幀的追視，避免重複旋轉。
    for (const j of inst.offsets) j.bone.quaternion.copy(j.rest);
    inst.mixer.update(0);
    d.look = kit.damp(d.look, look, m.show || k ? 22 : 6, dt);
    for (const j of inst.offsets) j.rest.copy(j.bone.quaternion);
    const b = inst.bones;
    if (pitch) {
      b.Spine.quaternion.premultiply(lean.setFromAxisAngle(axisX, pitch));
      b.Neck.rotateX(-pitch * .3);
    }
    b.Neck.rotateY(d.look * .44);
    b.Head.rotateY(d.look * .56);
  }

  const def = kit.define('werewolf', {
    slots: {},                    // 全身的材質合成一種，一次畫完（slotmat.js）
    height: 2.4, stride: 1.75, mass: 1.4, margin: 2.0, faceCam: .4, dieDur: 2.0,
    clawReach: 1.5 * scale, clawHeight: 1.53 * scale,
    actEvery: [7, 12], actDur: 2.6, actHit: .35,
    build, spawn, animate,
    init(m) {
      const d = m.data;
      d.moved = false; d.startPhase = m.ph; d.look = 0; d.hitAt = -1;
    },
    move(m) { m.data.moved = true; m.y = 0; },
    onHit(m) {
      if (!m.data.frozen && m.t - m.data.hitAt > .42) m.data.hitAt = m.t;
    },
    onDie(m) { m.data.lastPose = m.inst.actions.map(a => a.getEffectiveWeight()); },
    // 第一顆是鎖定、特效和樹根固定用的胸口。保留原本七顆命中球的半徑。
    hit: [['Chest', .40, [0, .015, .055]], ['Pelvis', .30, [0, .025, 0]], ['Head', .20, [0, .015, .115]],
      ['Shin_L', .17, [0, -.12, -.10]], ['Shin_R', .17, [0, -.12, -.10]],
      ['Forearm_L', .14, [-.06, -.20, .06]], ['Forearm_R', .14, [.06, -.20, .06]]],
    anchors: {
      mouth: ['Head', [0, -.145, .355]], head: ['Head', [0, .03, .105]], chest: ['Chest', [0, .07, .225]],
      clawL: ['Fingers_L', [.05, -.12, .115]], clawR: ['Fingers_R', [-.05, -.12, .115]]
    }
  });
})();
