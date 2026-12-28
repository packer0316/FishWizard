/* 南瓜小怪。位移取自每段動作的接地弧長，讓短梗過地、起跳和落地與模型同步。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit;
  const IDLE = 0, FORWARD = 1, SIDE = 2, HOP = 3, HIT = 4, BURST = 5;
  const names = ['01_Idle', '02_Roll', '03_SideRoll', '04_HopRoll', '05_Hit', '06_Burst'];

  function build() {
    const glb = SG.assets.models.pumpkin;
    if (!glb) throw Error('缺少 Pumpkin_v3.glb');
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
    def.centerY = glb.scene.getObjectByName('Roll').position.y;
    def.dieDur = def.clips[BURST].duration;
    // 燈火的原始顏色與亮度。合併後模型上就找不到這種材質了，先記下來。
    def.model.traverse(o => { if (o.isMesh && o.material.emissiveMap) def.lantern = o.material; });
    buildBurst();
    // 被擊中時在原本的滾動角度上回彈。
    def.clips[HIT] = T.AnimationUtils.makeClipAdditive(def.clips[HIT].clone(), 0, def.clips[HIT]);
  }

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.actions = def.clips.slice(0, BURST).map(clip => {
      const a = inst.mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a.setEffectiveWeight(0);
    });
    inst.lantern = lantern(inst.mats);
    return inst;
  }

  // 燈火每幀改顏色與亮度。材質合併時改自己那一格的參數，沒合併時直接改材質。
  function lantern(mats) {
    const { name, emissiveIntensity } = def.lantern;
    const slot = SG.slotmat.slot(mats[0], name), mat = mats.find(m => m.name === name);
    return {
      color: c => { if (slot) slot.color(c.r, c.g, c.b); else mat.color.copy(c); },
      glow: k => { if (slot) slot.glow(k); else mat.emissiveIntensity = emissiveIntensity * k; }
    };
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
    // 回收的實例要先拼回完整外殼，再交給滾動骨架。
    for (const p of def.pieces) {
      const bone = m.inst.bones[p.bone];
      bone.position.copy(p.rest);
      bone.quaternion.identity();
      bone.scale.copy(p.scale);
    }
    m.inst.lantern.color(def.lantern.color);
    m.inst.lantern.glow(1);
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

  // 逐塊讀取 GLB 烘好的平移、旋轉、縮放。共用唯讀動畫資料，各隻保留自己的擊中姿勢。
  function buildBurst() {
    const tracks = new Map(def.clips[BURST].tracks.map(t => [t.name, t]));
    const fragments = def.model.userData.fragments;
    def.rindCount = fragments.filter(f => f.bone.startsWith('Rind_')).length;
    def.pieces = fragments.map(f => {
      const bone = def.model.getObjectByName(f.bone);
      return {
        ...f, rest: bone.position.clone(), scale: bone.scale.clone(),
        az: Math.atan2(f.dir[0], f.dir[2]),
        move: tracks.get(f.bone + '.position').createInterpolant(),
        spin: tracks.get(f.bone + '.quaternion').createInterpolant(),
        size: tracks.get(f.bone + '.scale').createInterpolant()
      };
    });
  }

  const axis = new T.Vector3(0, 1, 0), pumpkinFlesh = new T.Color(.61, .146, .007), tint = new T.Color();
  const shift = new T.Vector3(), orientation = new T.Quaternion();

  function breakApart(m) {
    const { bones, rig } = m.inst, roll = bones.Roll;
    const initial = roll.quaternion.clone();
    const forward = m.yaw + rig.rotation.y;
    const pieces = def.pieces.map(p => {
      const start = p.rest.clone().applyQuaternion(initial);
      const dir = Math.hypot(start.x, start.z) > .08 ? Math.atan2(start.x, start.z) : p.az;
      const turn = new T.Quaternion().setFromAxisAngle(axis, dir - p.az);
      return { start, turn, bone: bones[p.bone] };
    });
    // 保留正在翻滾的角度與跳躍高度，碎塊承接少量水平慣性。
    const carry = new T.Vector3(m.vx, 0, m.vz).applyAxisAngle(axis, -forward).clampLength(0, 3).multiplyScalar(.09);
    m.data.burst = { pieces, initial, inv: initial.clone().invert(), height: roll.position.y, carry };
  }

  // 消融的火星從落地的瓜肉飄起，避開爆炸後空掉的中心。
  const ember = [0, 0, 0, 0];
  function emberSource(m, random) {
    if (!m.data.burst || m.dieT < .95 || m.dieT > 1.48) return null;
    const pieces = m.data.burst.pieces;
    const bone = pieces[Math.floor(random * def.rindCount)].bone;
    const e = bone.matrixWorld.elements;
    ember[0] = e[12]; ember[1] = e[13]; ember[2] = e[14];
    ember[3] = .13 * bone.scale.x * m.size;
    return ember;
  }

  function burst(inst, m, k) {
    const state = m.data.burst;
    const sec = k * def.dieDur, frame = sec * 60;
    const drift = 1 - Math.pow(1 - Math.min(1, sec / .8), 2);
    for (let i = 0; i < def.pieces.length; i++) {
      const p = def.pieces[i], { bone, start, turn } = state.pieces[i];
      const flight = SG.clamp((frame - p.launch) / (p.land - p.launch), 0, 1);
      // 將 Blender 的飛行方向轉到碎片實際所在的方位。首次著地時恢復原本的支撐角度與高度。
      shift.fromArray(p.move.evaluate(sec)).sub(p.rest).applyQuaternion(turn);
      shift.x += start.x + state.carry.x * drift;
      shift.z += start.z + state.carry.z * drift;
      shift.y += SG.lerp(start.y, p.rest.y + def.centerY - state.height, flight);
      bone.position.copy(shift).applyQuaternion(state.inv);
      orientation.copy(state.initial).slerp(turn, SG.smooth(0, .92, flight));
      bone.quaternion.fromArray(p.spin.evaluate(sec)).premultiply(orientation).premultiply(state.inv);
      bone.scale.fromArray(p.size.evaluate(sec));
    }
    m.diss = SG.smooth(.95, def.dieDur, sec);
    inst.lantern.color(tint.copy(def.lantern.color).lerp(pumpkinFlesh, SG.smooth(.085, .54, sec)));
    inst.lantern.glow(1 + 1.55 * SG.smooth(0, .055, sec) - 2.52 * SG.smooth(.065, .39, sec));
  }


  function animate(inst, m) {
    const d = m.data, actions = inst.actions, k = m.dieK;
    if (d.frozen && !k) return;
    if (k > 0) {
      if (!d.burst) breakApart(m);
      burst(inst, m, k);
      return;
    }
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
    inst.mixer.update(0);
    const flicker = 1 + .045 * Math.sin(13 * m.t + m.seed * 7) + .024 * Math.sin(25 * m.t);
    inst.lantern.glow(flicker);
  }

  const def = kit.define('pumpkin', {
    slots: {},                    // 外殼、燈火、瓜肉合成一種材質，一次畫完（slotmat.js）
    height: 1, stride: 3.23, margin: .8, mass: .78, meander: 0, faceCam: 0,
    hit: [['Roll', .474]], anchors: { head: ['Roll', [0, .1, .34]] },
    build, spawn, init, advance, animate,
    move(m) { m.data.started = true; m.y = 0; },
    onHit(m) { if (!m.data.frozen && m.t - m.data.hitAt > .24) m.data.hitAt = m.t; },
    emberSource, onDie: breakApart
  });
})();
