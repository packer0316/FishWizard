/* 小雪怪。地面四隻一隊，隊尾偶爾停下來嗅聞，再用碎步追上。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit, smooth = SG.smooth;
  const scale = .97, stride = .58, runStride = .665;
  const names = ['01_Idle', '02_Walk', '03_Glance', '04_CatchUp', '05_Hit', '06_Fall'];

  function build() {
    const glb = SG.assets.models.snowling;
    if (!glb) throw Error('缺少 assets/models/snowling/Snowling_v4.glb');
    def.model = glb.scene;
    def.clips = names.map(name => {
      const clip = T.AnimationClip.findByName(glb.animations, name);
      if (!clip || !clip.duration) throw Error('Snowling_v4.glb 缺少動作 ' + name);
      return clip;
    });
    // 受擊只疊加上半身，避免把正在承重的腳抽回待機位置。
    const hit = def.clips[4].clone();
    hit.tracks = hit.tracks.filter(t => /^(Spine|Chest|Belly|Head|Ear_|Crest|Bib|Shoulder_|UpperArm_|Forearm_|Hand_|Digits_)/.test(t.name));
    def.clips[4] = T.AnimationUtils.makeClipAdditive(hit, 0, def.clips[0]);
  }

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.rig.scale.setScalar(scale);
    inst.actions = def.clips.map(clip => {
      const a = inst.mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a.setEffectiveWeight(0);
    });
    inst.rig.traverse(o => {
      if (o.isMesh && o.material.transparent && !o.material.userData.slotBlend) {
        o.castShadow = false;
        o.material.depthWrite = false;
      }
    });
    return inst;
  }

  // 同一隊共用路線和前進速率。用實際場地距離決定前後間距，後排從畫面外依序走入。
  // route = 走樓梯或從霧裡出來的路線（routes.js），沒有就是從畫面一側直直走到另一側。
  function spawnGroup(type, n, warm, dir, z0, z1, route) {
    const speed = type.speed * (.96 + Math.random() * .08);
    const start = route ? route.u : warm ? .49 : 0;
    if (warm) { z0 = -5.5; z1 = -2.5; }
    let length;
    for (let i = 0; i < n; i++) {
      const m = SG.game.spawn(type, {
        dir, z0, z1, route, u: i ? start - i * 1.75 / length : start,
        offZ: i % 2 ? .47 : -.47, size: 1
      });
      if (!m) break;
      if (!i) length = m.len;
      m.du = m.data.pace = speed / length;
      m.data.tail = i === n - 1;
      m.data.cycle = (i * .37 + m.seed * .12) % 1;
    }
  }

  function move(m, dt) {
    const d = m.data;
    m.y = 0;
    if (!d.tail || !dt || m.data.pin) return;
    d.elapsed += dt;
    const t = d.elapsed % 9;
    // 減速和加速的面積相等，每次追趕後回到原來的隊距。
    const sniff = smooth(1.5, 1.85, t) - smooth(2.3, 2.65, t);
    d.run = smooth(2.65, 3.0, t) - smooth(4.25, 4.6, t);
    d.rest = sniff;
    m.du = d.pace * (1 - sniff + .5 * d.run);
  }

  function sample(a, fraction, weight) {
    a.time = SG.clamp(fraction, 0, 1) * a.getClip().duration;
    a.setEffectiveWeight(weight);
  }

  function animate(inst, m) {
    const d = m.data, k = m.dieK;
    if (d.frozen && !k) return;
    const [idle, walk, glance, chase, hit, fall] = inst.actions;
    if (k > 0) {
      const blend = d.lastPose ? smooth(0, .12, k) : 1;
      for (let i = 0; i < 5; i++) inst.actions[i].setEffectiveWeight(d.lastPose ? d.lastPose[i] * (1 - blend) : 0);
      sample(fall, k, blend);
    } else {
      const still = m.showcase && SG.qs.has('still');
      const run = d.run;
      const distance = (m.ph - d.phase) * stride / (2 * Math.PI);
      d.phase = m.ph;
      if (m.showcase) d.cycle = m.t / walk.getClip().duration;
      else d.cycle += distance / (m.size * scale * SG.lerp(stride, runStride, run));
      const go = still ? 0 : (1 - d.rest) * m.moveK;
      const phase = d.cycle % 1;
      // 回望片段恰好兩個步態循環，按步距對齊走路片段。
      const look = (d.cycle + 2 * Math.floor(m.seed * 4)) % 8;
      const turn = !d.pin && look < 2 ? smooth(0, .18, look) * (1 - smooth(1.8, 2, look)) : 0;
      const ht = m.t - d.hitAt;
      const idleTime = d.tail ? d.elapsed % 9 - .52 : m.t;
      sample(idle, (idleTime / 3 + 1) % 1, 1 - go);
      sample(walk, phase, go * (1 - run) * (1 - turn));
      sample(glance, look / 2, go * (1 - run) * turn);
      sample(chase, phase, go * run);
      sample(hit, ht / .5, smooth(0, .045, ht) * (1 - smooth(.38, .5, ht)));
      fall.setEffectiveWeight(0);
    }
    inst.mixer.update(0);
  }

  const def = kit.define('snowling', {
    slots: { blend: ['Ivory • guard hairs'] },      // 身體、指尖、眼睛亮點、毛邊合成一種材質，一次畫完（slotmat.js）
    height: scale, stride, mass: .85, margin: .85, meander: .11, dieDur: 40 / 30,
    hit: [['Chest', .221, [0, -.04, 0]], ['Head', .196, [0, .142, .014]], ['Pelvis', .172, [0, -.076, 0]]],
    anchors: { head: ['Head', [0, .143, .16]] },
    casts: mat => !mat.transparent,
    build, spawn, spawnGroup, move, animate,
    init(m) {
      Object.assign(m.data, { phase: m.ph, cycle: m.ph / (2 * Math.PI), elapsed: 0, rest: 0, run: 0, hitAt: -1 });
    },
    onHit(m) { if (!m.data.frozen && m.t - m.data.hitAt > .32) m.data.hitAt = m.t; },
    onDie(m) { m.data.lastPose = m.inst.actions.map(a => a.getEffectiveWeight()); }
  });
})();

