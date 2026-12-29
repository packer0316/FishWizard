/* 雞蛇 V2。地面位移由 game.js 控制，啼叫與石化凝視分開取樣。
 * 場上的目標數量、石化波、光束與結算仍由 shows.js 決定。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit, smooth = SG.smooth;
  const tau = Math.PI * 2, point = new T.Vector3(), jade = new T.Color(.08, 1, .51), glow = new T.Color();
  const names = ['01_Idle', '02_Walk', '03_Look', '04_Crow', '05_Hit', '06_Gaze', '07_Fall_L', '08_Fall_R'];

  function build() {
    const glb = SG.assets.models.cockatrice;
    if (!glb) throw Error('缺少 assets/models/cockatrice/Cockatrice_v4.glb');
    def.model = glb.scene;
    // 材質合併之後就讀不到眼睛原本的琥珀色，先在原始模型上記下來。
    def.model.traverse(o => { if (o.isMesh && o.material.name === 'Basilisk_Amber') def.amber = o.material.emissive.clone(); });
    def.clips = names.map(name => {
      const clip = T.AnimationClip.findByName(glb.animations, name);
      if (!clip || !clip.duration) throw Error('Cockatrice_v4.glb 缺少動作 ' + name);
      return clip;
    });
    // 以待機首格為基準，側頭和受擊時腳爪仍然沿著步態交替落地。
    function overlay(i, joints) {
      const clip = def.clips[i].clone();
      clip.tracks = clip.tracks.filter(track => joints.test(track.name));
      def.clips[i] = T.AnimationUtils.makeClipAdditive(clip, 0, def.clips[0]);
    }
    overlay(2, /^(neck|head|jaw|comb|wat)/);
    overlay(4, /^(chest|neck|head|jaw|comb|wat|wg|we|wf|ruff)/);
  }

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.actions = def.clips.map(clip => {
      const a = inst.mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a.setEffectiveWeight(0);
    });
    inst.neck = [inst.bones.neck2, inst.bones.neck3, inst.bones.head].map(bone =>
      ({ bone, pose: bone.quaternion.clone() }));
    inst.iris = inst.mats.find(mat => mat.name === 'Basilisk_Amber');
    inst.eyeSlot = inst.iris ? null : SG.slotmat.slot(inst.mats[0], 'Basilisk_Amber');   // 全身合成一種材質時，眼睛是其中一格
    inst.mats[0].userData.u.uCharK.value = 1.24;
    return inst;
  }

  function sample(action, t, weight) {
    action.time = SG.clamp(t, 0, action.getClip().duration);
    action.setEffectiveWeight(weight);
  }

  // 眼光隨本人蓄力，普通啼叫保留金色，石化出光瞬間轉為蒼綠。
  function eyes(inst, m, t) {
    const gaze = !!m.show, delta = t - (gaze ? 1 : def.actDur * def.actHit);
    let power = 0;
    if (gaze) power = delta < 0 ? Math.pow(t, 2.4) : .58 * Math.exp(-2.1 * delta) + .42 * Math.exp(-8 * delta);
    else if (m.act) power = .65 * Math.exp(-delta * delta / .043);
    glow.copy(def.amber).lerp(jade, gaze ? Math.min(1, 1.8 * power) : 0);
    const k = (1 + 7 * power) * (1 - smooth(0, .36, m.dieK));
    if (inst.eyeSlot) { inst.eyeSlot.emissive(glow.r * k, glow.g * k, glow.b * k); return; }
    inst.iris.emissive.copy(glow);
    inst.iris.emissiveIntensity = k;
  }

  // 03 的高峰是朝正前方鏡頭露出側眼。從兩側進場時，改用面向玩家的那隻眼。
  function glanceAtCamera(inst, m, weight, dt) {
    const d = m.data, cam = SG.cam.position;
    const angle = Math.atan2(cam.x - m.x, cam.z - m.z) - m.yaw;
    const yaw = SG.clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -1.7, 1.7);
    // 同一次張望中固定眼側，經過鏡頭正前方也不會突然左右跳動。
    if (!weight || !d.eyeSide) d.eyeSide = yaw >= 0 ? 1 : -1;
    const offset = weight * (yaw + (1 - d.eyeSide) * 1.15);
    d.turn = kit.damp(d.turn, offset, 14, dt);
    d.tilt = kit.damp(d.tilt, weight * (d.eyeSide - 1) * .22, 14, dt);
    // Mixer 會跳過相鄰兩格相同的值，先還原上一次取樣，避免轉角累積。
    for (const j of inst.neck) j.bone.quaternion.copy(j.pose);
    inst.mixer.update(0);
    for (const j of inst.neck) j.pose.copy(j.bone.quaternion);
    inst.bones.neck2.rotateY(.3 * d.turn);
    inst.bones.neck3.rotateY(.3 * d.turn);
    inst.bones.head.rotateY(.4 * d.turn);
    inst.bones.head.rotateZ(d.tilt);
  }

  function animate(inst, m, dt) {
    const d = m.data, k = m.dieK, actions = inst.actions;
    if (d.frozen && !k) return;
    const [idle, walk, look, crow, hit, gaze, left, right] = actions;
    // 場上先更新角色、再更新表演。取同一幀的時間讓光束發射時對準雙眼。
    const t = m.show ? m.show.t + dt : m.actT * def.actDur;
    let focus = 0;
    if (k > 0) {
      // 凝視持續多久取決於最後一隻石像。保留實際結束姿勢，左右倒地都由這裡接。
      const w = d.lastPose ? smooth(0, .16, m.dieT) : 1;
      actions.forEach((a, i) => a.setEffectiveWeight(w < 1 ? d.lastPose[i] * (1 - w) : 0));
      const fall = m.seed < .5 ? right : left;
      sample(fall, k * fall.getClip().duration, w);
    } else {
      const cast = m.show ? smooth(0, .18, t) : 0;
      const act = !m.show && m.act ? smooth(0, .10, m.actT) * (1 - smooth(.89, 1, m.actT)) : 0;
      const base = (1 - act) * (1 - cast);
      const still = m.showcase && SG.qs.has('still');
      const go = still ? 0 : m.moveK;
      // 一圈步態前進一個模型單位。m.ph 已計入實際位置變化與場上減速。
      const phase = d.moved && !m.showcase ? d.phase + (m.ph - d.phase) * def.stride / m.size : m.ph;
      sample(idle, m.t % idle.getClip().duration, (1 - go) * base);
      sample(walk, (phase / tau % 1) * walk.getClip().duration, go * base);
      sample(crow, m.actT * def.actDur, act);
      sample(gaze, t, cast);
      left.setEffectiveWeight(0);
      right.setEffectiveWeight(0);

      const elapsed = m.t - d.hitAt;
      const hurt = smooth(0, .045, elapsed) * (1 - smooth(.43, .75, elapsed));
      sample(hit, elapsed, hurt * (1 - cast) * (1 - .65 * act));
      const glance = (m.t + m.seed * 9) % 10.5;
      const alert = d.moved && !d.pin && !still ? smooth(0, 1, glance) * (1 - smooth(5.4, 6.6, glance)) : 0;
      const watch = alert * base * (1 - hurt);
      sample(look, glance, watch);
      focus = watch * smooth(.4, 3.45, glance) * (1 - smooth(3.45, 6.4, glance));
    }
    glanceAtCamera(inst, m, focus, dt);
    eyes(inst, m, t);
  }

  const def = kit.define('cockatrice', {
    slots: {},                    // 全身的材質合成一種，一次畫完（slotmat.js）
    height: 1.6, stride: 1.5, faceCam: .4, mass: 1.6, margin: 3, dieDur: 1.9,
    actEvery: [6, 10], actDur: 2.4, actHit: .4,
    hit: [
      ['body', .36, [0, .04, .06]], ['chest', .27, [0, .02, .1]], ['neck2', .16, [0, .02, 0]],
      ['head', .17, [0, .05, .10]], ['tail1', .21, [0, -.1, -.135]], ['tail2', .17, [0, -.105, -.135]],
      ['tail3', .14, [0, -.08, -.15]], ['tail4', .11, [0, -.02, -.16]], ['tail5', .09, [0, -.013, -.15]],
      ['knL', .1, [0, -.12, .05]], ['knR', .1, [0, -.12, .05]]
    ],
    anchors: {
      eyes: ['gazeSocket', [0, 0, 0]], beak: ['beakSocket', [0, 0, 0]],
      chest: ['chestSocket', [0, 0, 0]], tail: ['tailSocket', [0, 0, 0]]
    },
    build, spawn, animate,
    init(m) { m.data.phase = m.ph; m.data.hitAt = -1; m.data.turn = m.data.tilt = 0; },
    move(m) { m.data.moved = true; m.y = 0; },
    onHit(m) {
      if (!m.data.frozen && m.t - m.data.hitAt > .38) m.data.hitAt = m.t;
    },
    onAct(m) {
      if (!SG.fx || !m.inst) return;
      const p = kit.anchor(def, m.inst, 'eyes', point);
      SG.fx.glow(p.x, p.y, p.z, .25, 1.5, .4, [2.2, 1.3, .25]);
    },
    onDie(m) { m.data.lastPose = m.inst.actions.map(a => a.getEffectiveWeight()); }
  });
})();
