/* 南瓜小怪。位移取自每段動作的接地弧長，讓短梗過地、起跳和落地與模型同步。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit;
  const IDLE = 0, FORWARD = 1, SIDE = 2, HOP = 3, HIT = 4, BURST = 5;
  const names = ['01_Idle', '02_Roll', '03_SideRoll', '04_HopRoll', '05_Hit', '06_Burst'];

  function build() {
    const glb = SG.assets.models.pumpkin;
    if (!glb) throw Error('缺少 Pumpkin_v4.glb');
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
    d.length = m.len;
    d.heading = Math.atan2(dx, dz);
    d.sign = Math.sign(m.route ? m.x1 : dx);
    d.turn = d.sign * Math.PI / 2;
    d.clip = SIDE;
    d.time = m.seed * .24;
    d.rounds = 1 + m.id % 3;
    d.trick = m.id % 2 ? HOP : FORWARD;
    d.hitAt = -1;
    d.from = 1;                                   // 上一段是不是側滾（1 是、0 不是），換動作時從那個方向轉過來
    if (m.road) { d.clip = d.trick; d.time = 0; d.from = 0; }     // 下樓梯、從霧裡出來：臉朝前進方向，只往前翻和跳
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

  function next(d, road) {
    if (d.clip === SIDE && --d.rounds > 0) return;
    if (d.clip === IDLE) {
      d.clip = d.next;
      if (d.clip === SIDE) d.rounds = 3;
    } else {
      // 僅在正立時轉身，側滾三圈後偶爾向前翻或跳過一段。
      d.next = d.clip === SIDE || road ? d.trick : SIDE;
      d.from = d.clip === SIDE ? 1 : 0;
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
      if (d.time >= 1 - 1e-8) { d.time = 0; next(d, m.road); }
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

  /* 爆開時噴出的粒子：分成十二簇從瓜殼往外噴，每一簇的方向、力道都不同，輪廓才會參差、不會炸成一顆整齊的球。
   * 被石化的炸成石屑，沒有火。 */
  const rnd = Math.random, TAU = Math.PI * 2;
  const PULP = { mist: [.6, .175, .02], flesh: [.62, .135, .012], rind: [.34, .056, .012], seed: [.8, .5, .17], flame: [1.5, .5, .07], spark: [4.2, 1.7, .32] };
  const STONE = { mist: [.2, .19, .18], flesh: [.25, .24, .23], rind: [.16, .155, .15], seed: [.3, .29, .27] };

  function spray(m) {
    const { emit, S } = SG.fx, [x, y, z] = m.hw[0], s = m.size, c = m.data.frozen ? STONE : PULP;
    const vx = m.vx * .5 || 0, vz = m.vz * .5 || 0;                       // 帶著一點滾動的速度
    const jets = Array.from({ length: 12 }, (_, i) =>
      ({ yaw: (i + rnd() * .9) / 12 * TAU, pitch: -.16 + 1.3 * rnd() * (.35 + .65 * rnd()), power: .5 + rnd() * .8 }));
    // 往一簇的方向（左右散開 wide、上下散開 tall 弧度）送出一顆；speed、大小都以體型 1 為準，其餘同 fx.emit
    function shoot(jet, wide, tall, speed, life, s0, s1, color, k, shape, grav, drag, stretch, alpha, spin, fadeIn, pow) {
      const a = jet.yaw + (rnd() - .5) * wide, e = jet.pitch + (rnd() - .5) * tall, h = Math.cos(e);
      const ux = Math.sin(a) * h, uy = Math.sin(e), uz = Math.cos(a) * h, v = speed * jet.power * s, r = .42 * s;
      emit(x + ux * r, Math.max(.06, y + uy * r), z + uz * r, ux * v + vx, uy * v, uz * v + vz, life, s0 * s, s1 * s,
        color[0] * k, color[1] * k, color[2] * k, shape, grav, drag, stretch, alpha, 0, undefined, spin, fadeIn, pow);
    }
    for (const j of jets) {
      for (let i = 0; i < 5; i++) {                                       // 炸散的汁霧：越快的飛得越遠、越細，連成一道
        const f = (i + rnd()) / 5;
        shoot(j, .5, .4, 1.5 + 9 * f, .16 + rnd() * .26, .3 - .14 * f, .75 - .4 * f, c.mist, .6 + rnd() * .6, S.SMOKE, 2, 5.5, .07, .5, (rnd() - .5) * 2, .02, 1.3);
      }
      if (c.flame && rnd() < .7) shoot(j, 0, 0, 6 + rnd() * 6, .14 + rnd() * .13, .35, .8, c.flame, 1, S.FLAME, 0, 6, .07, 0, (rnd() - .5) * 5, .02, 1.7);
    }
    for (const j of jets) {
      for (let i = 0; i < 5; i++)                                         // 拉成細絲的汁液
        shoot(j, .35, .3, 9 + rnd() * 11, .2 + rnd() * .22, .1, .035, c.flesh, .8 + rnd() * .7, S.SPARK, 9, 5, .055, .95, 0, .02, 1);
      for (let i = 0; i < 8; i++) {                                       // 瓜肉、瓜皮、瓜籽：翻滾著飛出去，彈幾下躺在地上
        const q = rnd(), seed = q > .88, size = seed ? .1 : .09 + Math.pow(rnd(), 1.7) * .24;
        shoot(j, .7, .5, (3.5 + rnd() * 13) * (1.1 - size), .8 + rnd() * .7, size, size * .9, seed ? c.seed : q > .62 ? c.rind : c.flesh, .55 + rnd() * .5,
          S.CHIP + Math.floor(rnd() * 64) / 64, 13, 3.2, 0, 1, (rnd() - .5) * 22, 0, .3);
      }
      if (c.spark) for (let i = 0; i < 3; i++)                            // 瓜裡那團火濺出來的火星
        shoot(j, .5, .5, 8 + rnd() * 14, .28 + rnd() * .4, .06, .014, c.spark, .6 + rnd() * .8, S.SPARK, 6, 3.2, .055, 0, 0, .02, 1.1);
    }
  }

  function onDie(m) {
    breakApart(m);
    if (SG.fx) spray(m);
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

  // 炸開的節奏：前 0.1 秒衝得快，接著在空中慢下來，最後追回 GLB 原本的時間。
  function blast(sec) { return sec + .13 * (1 - Math.exp(-sec / .035)) * (1 - SG.smooth(.1, .75, sec)); }

  const FAR = 1.6, HIGH = .45;                                            // 瓜殼比 GLB 烘好的多飛多遠（倍）、多飛多高（公尺，以體型 1 為準）

  function burst(inst, m, k) {
    const state = m.data.burst;
    const sec = k * def.dieDur, pose = blast(sec), frame = pose * 60;
    const drift = 1 - Math.pow(1 - Math.min(1, sec / .8), 2);
    for (let i = 0; i < def.pieces.length; i++) {
      const p = def.pieces[i], { bone, start, turn } = state.pieces[i];
      const flight = SG.clamp((frame - p.launch) / (p.land - p.launch), 0, 1);
      // 將 Blender 的飛行方向轉到碎片實際所在的方位。首次著地時恢復原本的支撐角度與高度。
      shift.fromArray(p.move.evaluate(pose)).sub(p.rest).applyQuaternion(turn);
      shift.x = shift.x * FAR + start.x + state.carry.x * drift;
      shift.z = shift.z * FAR + start.z + state.carry.z * drift;
      shift.y += SG.lerp(start.y, p.rest.y + def.centerY - state.height, flight) + HIGH * Math.sin(Math.PI * flight);
      bone.position.copy(shift).applyQuaternion(state.inv);
      orientation.copy(state.initial).slerp(turn, SG.smooth(0, .92, flight));
      bone.quaternion.fromArray(p.spin.evaluate(pose)).premultiply(orientation).premultiply(state.inv);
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
      side = SG.lerp(d.from, d.next === SIDE ? 1 : 0, turn);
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
    move(m, dt) {
      const d = m.data;
      if (m.route && m.vx * m.vx + m.vz * m.vz > .01) {        // 路線會轉彎：滾動的方向跟著轉
        const w = Math.atan2(m.vx, m.vz) - d.heading;
        d.heading += Math.atan2(Math.sin(w), Math.cos(w)) * (d.started ? Math.min(1, 5 * dt) : 1);
      }
      d.started = true; m.y = 0;
    },
    onHit(m) { if (!m.data.frozen && m.t - m.data.hitAt > .24) m.data.hitAt = m.t; },
    emberSource, onDie
  });
})();
