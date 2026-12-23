/* 南瓜小怪。位移取自每段動作的接地弧長，讓短梗過地、起跳和落地與模型同步。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit;
  const IDLE = 0, FORWARD = 1, SIDE = 2, HOP = 3, HIT = 4, FALL = 5;
  const names = ['01_Idle', '02_Roll', '03_SideRoll', '04_HopRoll', '05_Hit', '06_Fall'];

  function build() {
    const glb = SG.assets.models.pumpkin;
    if (!glb) throw Error('缺少 Pumpkin_v1.glb');
    def.model = glb.scene;
    def.clips = names.map(name => {
      const clip = T.AnimationClip.findByName(glb.animations, name);
      if (!clip || !clip.duration) throw Error('南瓜缺少動作 ' + name);
      return clip;
    });
    const travel = glb.scene.userData.rollingDistance;
    def.distance = names.map(name => travel[name]);
    for (const i of [FORWARD, SIDE, HOP]) {
      const a = def.distance[i];
      if (!a || a.length !== Math.round(def.clips[i].duration * 60) + 1) throw Error('南瓜滾動距離與動作不符 ' + names[i]);
    }
    // 被擊中時在原本的滾動角度上回彈。
    def.clips[HIT] = T.AnimationUtils.makeClipAdditive(def.clips[HIT].clone(), 0, def.clips[HIT]);
  }

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.actions = def.clips.map(clip => {
      const a = inst.mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a.setEffectiveWeight(0);
    });
    inst.lantern = inst.mats.find(mat => mat.emissiveMap);
    inst.intensity = inst.lantern.emissiveIntensity;
    return inst;
  }

  function init(m) {
    const d = m.data, dx = m.x1 - m.x0, dz = m.z1 - m.z0;
    d.length = Math.hypot(dx, dz);
    d.heading = Math.atan2(dx, dz);
    d.sign = Math.sign(dx);
    d.turn = d.sign * Math.PI / 2;
    d.clip = SIDE;
    d.time = m.seed * .24;
    d.rounds = 1 + m.id % 3;
    d.trick = m.id % 2 ? HOP : FORWARD;
    d.hitAt = -1;
  }

  function arc(a, t) {
    const x = t * (a.length - 1), i = Math.min(Math.floor(x), a.length - 2);
    return SG.lerp(a[i], a[i + 1], x - i);
  }

  function next(d) {
    if (d.clip === SIDE && --d.rounds > 0) return;
    if (d.clip === IDLE) {
      d.clip = d.next;
      if (d.clip === SIDE) d.rounds = 3;
    } else {
      // 僅在正立時轉身，側滾三圈後偶爾向前翻或跳過一段。
      d.next = d.clip === SIDE ? d.trick : SIDE;
      if (d.clip !== SIDE) d.trick = d.trick === HOP ? FORWARD : HOP;
      d.clip = IDLE;
    }
  }

  // 回傳本幀沿路線增加的比例。以遊戲時間驅動，減速與石化也會作用在轉速上。
  function advance(m, dt) {
    const d = m.data;
    let dist = 0;
    while (dt > 0) {
      const a = def.distance[d.clip];
      const duration = !a ? 1.12 : d.clip === HOP ? def.clips[HOP].duration :
        a[a.length - 1] * m.size / (m.du * d.length);
      const span = Math.min(dt, (1 - d.time) * duration);
      const from = d.time;
      d.time = Math.min(1, from + span / duration);
      if (a) {
        const reverse = d.clip === SIDE && d.sign < 0;
        dist += reverse ? arc(a, 1 - from) - arc(a, 1 - d.time) : arc(a, d.time) - arc(a, from);
      }
      dt -= span;
      if (d.time >= 1 - 1e-8) { d.time = 0; next(d); }
    }
    return dist * m.size / d.length;
  }

  function sample(action, t, weight) {
    action.time = SG.clamp(t, 0, 1) * action.getClip().duration;
    action.setEffectiveWeight(weight);
  }

  function animate(inst, m) {
    const d = m.data, actions = inst.actions, k = m.dieK;
    if (d.frozen && !k) return;
    if (k > 0) {
      const blend = d.last ? SG.smooth(0, .14, k) : 1;
      for (let i = 0; i < FALL; i++) actions[i].setEffectiveWeight(d.last ? d.last[i] * (1 - blend) : 0);
      sample(actions[FALL], k, blend);
    } else {
      let i = d.clip, t = d.time;
      if (!d.started) { i = IDLE; t = 0; }  // 頭像固定正立
      if (m.showcase) {
        i = SG.qs.has('still') ? IDLE : SG.qs.has('act') ? HOP : SIDE;
        t = i === IDLE ? 0 : m.t / def.clips[i].duration % 1;
      }
      let side = i === SIDE ? 1 : 0;
      if (i === IDLE) {
        const turn = SG.smooth(.15, .85, t);
        side = d.next === SIDE ? turn : 1 - turn;
      }
      // 側滾向左時倒放，讓臉朝鏡頭。讓展示、頭像和其他怪物的運鏡自行決定方向。
      inst.rig.rotation.y = !d.started || m.showcase ? 0 :
        (d.flight || d.pin ? 0 : d.heading - m.yaw) - d.turn * side;
      if (!m.showcase && i === SIDE && d.sign < 0) t = 1 - t;
      for (const a of actions) a.setEffectiveWeight(0);
      sample(actions[i], t, 1);
      const ht = (m.t - d.hitAt) / def.clips[HIT].duration;
      if (ht >= 0 && ht < 1) sample(actions[HIT], ht, 1);
    }
    inst.mixer.update(0);
    const flicker = 1 + .045 * Math.sin(13 * m.t + m.seed * 7) + .024 * Math.sin(25 * m.t);
    inst.lantern.emissiveIntensity = inst.intensity * flicker * (1 - SG.smooth(.12, .8, k));
  }

  const def = kit.define('pumpkin', {
    height: 1, stride: 3.234, margin: .8, mass: .78, dieDur: 1.3, meander: 0, faceCam: 0,
    hit: [['Roll', .474]], anchors: { head: ['Roll', [0, .1, .34]] },
    build, spawn, init, advance, animate,
    move(m) { m.data.started = true; m.y = 0; },
    onHit(m) { if (!m.data.frozen && m.t - m.data.hitAt > .24) m.data.hitAt = m.t; },
    onDie(m) { m.data.last = m.inst.actions.map(a => a.getEffectiveWeight()); }
  });
})();
