/* 小雪怪。地面四隻一隊，搖搖擺擺地走，呆呆的：頭慢半拍才轉過去，偶爾停下來發呆、嗅地上、抖雪、撞到前面的，忽然想起來再邁開短腿追上。
 * 動作全部即時算（不用模型裡附的動畫）。
 *
 *   個性   KIND：好奇、膽小、愛鬧、慢吞吞，一隊四隻各一種；步子快慢、晃的幅度、手的樣子、看哪裡都不同
 *   隊伍   pack：同一時間最多一隻（或一對）有戲，其他的照走，不會太忙。快慢用 lead 記帳，平均跟固定速度一樣快，不影響牠在場上多久；
 *          太靠近前面的會自己放慢（cap），不會疊在一起
 *   腳     feet：每隻腳踩定在地上，該跨步才抬起來；膝蓋由腳與骨盆反推（limb）
 *   身體   企鵝那樣整個人倒向踩地的腳，胸、頭一節慢一點跟上；落腳時往下一頓，肚子、胸毛、頭頂的毛有慣性（dangle）
 *   手臂   鬆鬆垂著的擺錘（arm）：跟對側的腳一起往前、身體倒向哪邊就往哪邊盪，手肘只往前彎，手掌慢半拍跟上；碰到肚子會被頂開，不會穿進去
 *   長度單位是模型的公尺（身高約 1），臉朝 +z。索引 0 = −x 那一側（骨頭名稱 _R）、1 = +x（_L） */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit;
  const scale = .97, tau = 2 * Math.PI, GAP = 1.75, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const SIDE = [-1, 1], NAME = ['_R', '_L'];

  /* ==================== 骨架：先在這裡算好整隻的姿勢（模型座標），最後才寫進骨頭 ==================== */
  const V = (x, y, z) => new T.Vector3(x, y, z), Qt = () => new T.Quaternion();
  /* 每塊骨頭：p 位置、q 朝向、l 相對上一節的旋轉（靜止時都是 0）、r 靜止時相對上一節的位置、up 上一節；R、Ri 靜止時骨頭自己的朝向，寫回去的時候才用 */
  const J = {}, JL = [], LIMB = [{}, {}];
  function build() {
    const glb = SG.assets.models.snowling;
    if (!glb) throw Error('缺少 assets/models/snowling/Snowling_v4.glb');
    def.model = glb.scene;
    if (JL.length) return;
    glb.scene.traverse(o => {
      if (!o.isBone) return;
      const up = J[o.parent.name] || null, j = J[o.name] = { name: o.name, p: V(0, 0, 0), q: Qt(), l: Qt(), r: o.position.clone(), up, at: o.position.clone(), R: o.quaternion.clone(), Ri: Qt() };
      if (up) { j.r.applyQuaternion(up.R); j.at.copy(j.r).add(up.at); j.R.premultiply(up.R); JL.push(j); }
      j.Ri.copy(j.R).invert();
    });
    for (let i = 0; i < 2; i++) for (const k of ['Thigh', 'Shin', 'Foot', 'Toe', 'Shoulder', 'UpperArm', 'Forearm', 'Hand', 'Digits', 'Ear']) {
      if (!J[k + NAME[i]]) throw Error('Snowling_v4.glb 缺少骨頭 ' + k + NAME[i]);
      LIMB[i][k] = J[k + NAME[i]];
    }
    for (const L of LIMB) L.Thigh.ik = bend(L.Shin.r, L.Foot.r);
  }
  const E = new T.Euler(), A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0), D = V(0, 0, 0), M = new T.Matrix4(), Q1 = Qt(), Q2 = Qt();
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const quint = u => u * u * u * (u * (6 * u - 15) + 10);
  /* 這一節放好：位置跟著上一節，朝向 = 上一節 × l */
  function hang(j) { j.p.copy(j.r).applyQuaternion(j.up.q).add(j.up.p); j.q.multiplyQuaternions(j.up.q, j.l); return j; }
  function turn(j, x, y, z) { j.l.setFromEuler(E.set(x, y, z, 'YXZ')); return hang(j); }
  /* 直接指定朝向（模型座標） */
  function face(j, q) { j.p.copy(j.r).applyQuaternion(j.up.q).add(j.up.p); j.q.copy(q); j.l.copy(j.up.q).invert().multiply(q); return j; }

  /* 腿：a、b 是靜止時兩節的方向；彎的軸也從靜止姿勢來 */
  const frame = (m, d, h) => { D.crossVectors(d, h); return m.makeBasis(d, h, D); };
  function bend(a, b) {
    const la = a.length(), lb = b.length(), da = a.clone().divideScalar(la), db = b.clone().divideScalar(lb), h = da.clone().cross(db).normalize();
    return { la, lb, ra: Qt().setFromRotationMatrix(frame(M, da, h)).invert(), rb: Qt().setFromRotationMatrix(frame(M, db, h)).invert() };
  }
  /* 大腿、小腿轉到讓腳踝剛好在 to；pole = 膝蓋往哪邊彎；soft = 快伸直時留多少餘地 */
  function limb(u, w, to, pole, soft) {
    const k = u.ik;
    u.p.copy(u.r).applyQuaternion(u.up.q).add(u.up.p);
    A.subVectors(to, u.p); let len = A.length(); const far = k.la + k.lb - .001 - soft; A.normalize();
    if (len > far) len = far + soft * (1 - Math.exp(-(len - far) / soft)); len = Math.max(len, .10);
    B.copy(pole).addScaledVector(A, -pole.dot(A)).normalize();
    const c = (k.la * k.la + len * len - k.lb * k.lb) / (2 * k.la * len), s = Math.sqrt(Math.max(0, 1 - c * c));
    C.crossVectors(B, A).normalize();                       // 彎的軸
    const e = B.multiplyScalar(s).addScaledVector(A, c);    // 大腿的方向
    u.q.setFromRotationMatrix(frame(M, e, C)).multiply(k.ra); u.l.copy(u.up.q).invert().multiply(u.q);
    A.multiplyScalar(len).addScaledVector(e, -k.la).normalize();
    w.p.copy(w.r).applyQuaternion(u.q).add(u.p);
    w.q.setFromRotationMatrix(frame(M, A, C)).multiply(k.rb); w.l.copy(u.q).invert().multiply(w.q);
  }

  /* ==================== 彈簧 ==================== */
  let dt = 0, snap = true, calm = 0;                        // 這一幀過了多久；snap = 剛出現，直接到位；calm = 躺平後把甩動收掉（倒地不可以還在抖）
  /* 數值追著目標走：hz 多快、z 阻尼（1 = 剛好停住，小於 1 會衝過頭再回來） */
  function ease(s, key, to, hz, z) {
    const o = s[key] || (s[key] = { x: to, v: 0 });
    if (snap) { o.x = to; o.v = 0; return to; }
    const w = tau * hz, a = w * w * dt;
    o.v = (o.v + a * (to - o.x)) / (1 + 2 * z * w * dt + a * dt);
    return o.x += o.v * dt;
  }
  function push(s, key, v) { const o = s[key]; if (o) o.v += v; }          // 推一下

  /* 掛在骨頭上晃的東西：末端是一顆有慣性的球。dir = 靜止時往哪裡、len = 多長、sag = 多聽重力的話、max = 最多偏幾弧度；rest = 停住時相對上一節的朝向；
     mount = 掛點有一部分（HOLD）跟著另一塊骨頭走：胸毛長在頭上，頭轉的時候要大半留在胸口，不然會被扯成一條線 */
  const gp = V(0, 0, 0), gq = Qt(), gi = Qt(); let gs = 1;  // 整隻在世界裡的位置、朝向、大小
  const W1 = V(0, 0, 0), W2 = V(0, 0, 0), W3 = V(0, 0, 0);
  const HOLD = .65;
  function dangle(s, j, dir, len, hz, z, sag, max, rest, mount) {
    const up = j.up, L = len * gs, o = s[j.name] || (s[j.name] = { x: V(0, 0, 0), v: V(0, 0, 0), p: V(0, 0, 0) });
    j.p.copy(j.r).applyQuaternion(up.q).add(up.p);
    if (mount) j.p.lerp(B.subVectors(j.at, mount.at).applyQuaternion(mount.q).add(mount.p), HOLD);
    W1.copy(j.p).multiplyScalar(gs).applyQuaternion(gq).add(gp);                                 // 掛點
    W2.copy(dir); if (rest) W2.applyQuaternion(rest); W2.applyQuaternion(up.q).applyQuaternion(gq); W2.y -= sag; W2.normalize().multiplyScalar(L).add(W1);      // 停住時末端在哪
    if (snap) { o.x.copy(W2); o.v.set(0, 0, 0); }
    else if (dt > 0) {
      const w = tau * hz, a = w * w * dt, c = 2 * (z + calm) * w, k = 1 / (1 + c * dt + a * dt);
      W3.subVectors(W1, o.p).multiplyScalar(c);             // 掛點自己的速度：跟著走的部分不算甩
      o.v.addScaledVector(W2.sub(o.x), a).add(W3).multiplyScalar(k);
      o.x.addScaledVector(o.v, dt);
      W3.subVectors(o.x, W1).normalize().multiplyScalar(L).add(W1); o.v.addScaledVector(W3.sub(o.x), .5 / dt); o.x.add(W3);     // 長度不變
    }
    o.p.copy(W1);
    W3.subVectors(o.x, W1).applyQuaternion(gi).applyQuaternion(Q1.copy(up.q).invert()).normalize();
    j.l.setFromUnitVectors(dir, W3);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(j.l.w))); if (ang > max) j.l.slerp(Q1.set(0, 0, 0, 1), 1 - (max + .35 * (1 - Math.exp(-(ang - max) / .35))) / ang);      // 到極限慢慢卡住，不是一下撞停
    if (mount) j.l.multiply(Q1.copy(up.q).invert().multiply(mount.q).slerp(Q2.set(0, 0, 0, 1), 1 - HOLD));
    j.q.multiplyQuaternions(up.q, j.l); return j;
  }

  /* ==================== 個性 ==================== */
  /* brisk 步子多快（越小步子越大、越慢）、sway 左右晃幾弧度、lift 腳抬多高、bob 上下彈多少、arm 手甩多大、paw 兩手捧在肚子前面多少、
     low 縮著身子、nod 頭垂多少、slow 頭轉得多慢、tilt 多愛歪頭 */
  const KIND = {
    curious: { brisk: 1.03, sway: .105, lift: .050, bob: 1.0, arm: 1.0,  paw: .12, low: .004, nod: .02,  slow: 1.0, tilt: 1.3 },
    timid:   { brisk: 1.17, sway: .085, lift: .042, bob: .8,  arm: .55, paw: .80, low: .016, nod: .06,  slow: .8,  tilt: .7 },
    playful: { brisk: 1.00, sway: .130, lift: .066, bob: 1.7, arm: 1.25, paw: 0,   low: 0,    nod: -.03, slow: .85, tilt: 1.0 },
    dozy:    { brisk: .90,  sway: .150, lift: .038, bob: .9,  arm: .95, paw: 0,   low: .006, nod: .13,  slow: 1.6, tilt: 1.1 }
  };
  const ORDER = [['playful', 'timid', 'curious', 'dozy'], ['curious', 'timid', 'playful', 'dozy'], ['playful', 'dozy', 'timid', 'curious'], ['curious', 'playful', 'timid', 'dozy']];
  const HOME = [V(-.122, 0, .092), V(.122, 0, .092)];       // 站著時兩隻腳前掌的位置
  const STOP = { gawk: 1, sniff: 1, shake: 1, bump: 1, wait: 1 };
  function dice(seed) { let r = Math.floor(seed * 233280) + 1; return () => (r = (r * 9301 + 49297) % 233280) / 233280; }
  function fresh(m, kind) {
    const rnd = dice(m.seed), K = KIND[kind] || KIND[Object.keys(KIND)[Math.floor(m.seed * 4) % 4]];
    return { rnd, K, kind: kind || '', s: {}, mode: 'walk', left: 1, age: 0, lead: 0, pace: 1, cap: 1, brisk: K.brisk * (.97 + .06 * rnd()), pack: null, lane: m.offZ, drift: 0, solo: 1.5 + 2.5 * rnd(),
      look: { yaw: 0, pitch: 0, roll: 0, y0: 0, p0: 0, r0: 0, y1: 0, p1: 0, r1: 0, t: 1, dur: .3, left: .3 * rnd(), who: null }, x: 0, z: 0, nx: 0, nz: 0, px: 0, pz: 0, kx: 0, kz: 0, ax: 0, az: 0, vx: 0, vz: 0, acc: 0, breath: rnd() * tau, tired: 0, on: false, t: 0,
      feet: [0, 1].map(() => ({ x: 0, y: 0, z: 0, h: 0, u: -1, x0: 0, z0: 0, h0: 0, p0: 0, dur: .3, pitch: 0, high: 1, wide: 0, far: 1, since: 0, on: 1, hop: false, lx: 0, ly: 0, lz: 0, lh: 0, ankle: V(0, 0, 0) })), next: rnd() < .5 ? 0 : 1, both: 0, stand: 0,
      idle: rnd(), twitch: 0, tw: 1, hop: 0, hopT: 0, hopY: 0, tripT: -9, bumpT: -9, shoveT: -9, scareT: -99, ohT: -9, flake: 0, hurt: 0, tread: 0, tread0: 0, blind: false, side: rnd() < .5 ? -1 : 1 };
  }
  function mode(b, name, sec) { b.mode = name; b.left = sec; b.age = 0; b.idle = b.rnd(); if (name === 'gawk') b.look.left = .15; }

  /* 看哪裡：記一個起點、一個終點，頭先慢半拍再轉過去 */
  function aim(b, y, p, r, stay) {
    const L = b.look; y = clamp(y, -1.35, 1.35); p = clamp(p, -.42, .5);
    L.y0 = L.yaw; L.p0 = L.pitch; L.r0 = L.roll; L.y1 = y; L.p1 = p; L.r1 = r; L.t = 0;
    L.dur = (.24 + .26 * Math.min(1.5, Math.abs(y - L.yaw) + Math.abs(p - L.pitch))) * b.K.slow; L.left = L.dur + stay;
  }
  /* 往世界裡的一點看 */
  function toward(m, b, x, y, z, roll, stay) { aim(b, wrap(Math.atan2(x - m.x, z - m.z) - m.yaw), -Math.atan2(y - m.y - .78 * m.size, Math.hypot(x - m.x, z - m.z)), roll, stay); }
  function atMate(m, b, o, roll, stay) { toward(m, b, o.x, o.y + .72 * o.size, o.z, roll, stay); }

  function gaze(m, b) {
    const r = b.rnd, K = b.K, side = r() < .5 ? -1 : 1, cam = SG.cam.position, q = r(), tilt = side * (.10 + .16 * r()) * K.tilt;
    if (b.mode === 'gawk') { if (q < .6) toward(m, b, cam.x, cam.y - 1.5, cam.z, tilt * 1.5, 1.2); else aim(b, side * (.3 + .5 * r()), -.10 - .15 * r(), tilt * 1.5, 1.2); return; }      // 發呆：歪著頭看玩家、看天花板
    const mate = b.pack && !m.showcase ? near(m, b, r() < .5 ? -1 : 1) : null;
    if (b.mode === 'trot') { const f = b.pack && near(m, b, -1); if (f) atMate(m, b, f, 0, .5); else aim(b, .1 * side * r(), .02, 0, .5); return; }                                    // 追趕：只看前面那隻
    if (q < .18) toward(m, b, cam.x, cam.y - 1.5, cam.z, tilt, .6 + .7 * r());                    // 看玩家
    else if (mate && q < .44) atMate(m, b, mate, tilt * .8, .6 + .6 * r());                       // 看同伴
    else if (q < .70) aim(b, side * (.3 + .6 * r()), -.08 + .22 * r() + K.nod, tilt * .6, .5 + .6 * r());      // 東看西看
    else aim(b, .14 * side * r(), .05 + .10 * r() + K.nod, .05 * side * r(), .6 + .9 * r());      // 看路、看腳
  }

  function brain(m, b) {
    const free = !m.show && !m.road && !m.data.pin && !(m.lift > .05) && (m.showcase || m.u > .05 && m.u < .95), r = b.rnd, L = b.look;
    b.age += dt; b.left -= dt; b.free = free;
    if (!free) { if (b.mode !== 'walk') mode(b, 'walk', .5); b.hop = b.hopY > 0 ? 1 : 0; }
    else if (b.mode === 'trot') { if (b.lead > -.04 || b.age > 6) mode(b, 'walk', 1); }
    else if (b.left <= 0) {
      if (STOP[b.mode]) { b.ohT = m.t; L.left = 0; mode(b, 'walk', .28); }                        // 忽然想起來：抬頭愣一下，再走
      else if (b.lead < -.45) mode(b, 'trot', 9);
      else mode(b, 'walk', .5);
    }
    if (free && !b.pack && (b.solo -= dt) < 0 && b.mode === 'walk' && b.lead > -.4 && (m.showcase || m.u < .78)) {       // 沒有隊伍（單獨出來的、展示模式）：自己偶爾停一下
      const q = r(); b.solo = 4 + 4 * r();
      if (q < .3) mode(b, 'gawk', 1.3 + .6 * r()); else if (q < .55) mode(b, 'sniff', 1.6 + .5 * r()); else if (q < .75) mode(b, 'shake', 1.45); else if (q < .9) b.hop = 2; else b.tripT = m.t;
    }
    L.left -= dt; L.t = Math.min(1, L.t + dt / L.dur);
    if (L.left <= 0) gaze(m, b);
    const k = quint(L.t), span = Math.min(1.2, Math.abs(L.y1 - L.y0)), dip = Math.sin(Math.PI * L.t) * span * .13;      // 轉頭時下巴劃一道弧，不是平平地轉
    L.yaw = lerp(L.y0, L.y1, k); L.pitch = lerp(L.p0, L.p1, k) + dip; L.roll = lerp(L.r0, L.r1, k);
    if ((b.tw -= dt) < 0) { b.tw = .8 + 2.6 * r(); b.twitch = 1; }                                // 耳朵偶爾抽一下
    b.twitch *= Math.exp(-9 * dt);
  }

  /* 現在想走多快（1 = 固定速度） */
  function want(m, b) {
    const t = m.t; let k;
    if (b.mode === 'trot') k = 1.62;
    else if (STOP[b.mode]) k = 0;
    else k = 1 + clamp(-.45 * b.lead, -.20, .20);
    const shove = t - b.shoveT, trip = t - b.tripT, hurt = t - m.data.hitAt, scare = t - b.scareT;
    if (shove < .36) k = 1.5;                              // 被後面的撞到：往前踉蹌一步
    if (trip > .10 && trip < .95) k = trip < .5 ? 1.45 : .45;
    if (hurt < .85 && !STOP[b.mode]) k *= hurt < .18 ? .55 : 1.22;
    if (scare > .25 && scare < 1.2) k = Math.max(k, 1.4);
    if (b.hop) k = Math.max(k, 1.12);
    return k > 0 ? k * b.cap : k;
  }

  /* ==================== 隊伍 ==================== */
  const mates = (p, m) => m.active && m.state === 0 && m.data.pack === p;
  /* 前面（step = −1）或後面（1）最近的一隻還活著的 */
  function near(m, b, step) { const p = b.pack; for (let i = b.at + step; i >= 0 && i < p.list.length; i += step) if (mates(p, p.list[i])) return p.list[i]; return null; }
  const reach = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  function lead(p, now) {
    const sec = clamp(now - p.now, 0, .1); p.now = now;
    let busy = false, first = null, n = 0;
    for (const m of p.list) {
      if (!mates(p, m)) continue;
      const b = m.data.b; n++; if (!first) first = m;
      const f = near(m, b, -1), gap = f ? (f.u - m.u) * m.len : 9;
      b.cap = b.blind ? 1 : smooth(.98, 1.42, gap);         // 太靠近前面的：放慢，等牠走
      if (b.mode !== 'walk' || b.lead < -.5 || b.hop || b.blind) busy = true;
      if (b.blind) {                                        // 沒在看路，一路走到撞上前面那隻
        const t = p.front;
        if (!t || !mates(p, t) || !b.free || !t.data.b.free || (b.bore -= sec) < 0) { b.blind = false; b.drift = 0; }
        else if (reach(m, t) < .26 * (m.size + t.size)) {
          const q = t.data.b; b.blind = false; mode(b, 'bump', 1.15); b.bumpT = m.t; mode(q, 'wait', 1.25); q.shoveT = t.t;
          const c = Math.cos(t.yaw), s = Math.sin(t.yaw); q.side = (m.x - t.x) * c - (m.z - t.z) * s < 0 ? -1 : 1;
          push(b.s, 'lean', -3.4); push(b.s, 'hx', 3.6); push(q.s, 'lean', 4.2); push(q.s, 'hx', -3.6); push(q.s, 'py', -.25);
          for (let i = 0; i < 2; i++) { push(b.s, KEYS[i][1], 5); push(b.s, KEYS[i][0], 3); push(q.s, KEYS[i][1], -5); push(q.s, KEYS[i][0], 3.5); }
          b.look.left = .32; b.gawp = t; q.look.left = .42; q.gawp = m;                         // 先各自晃一下，再你看我、我看你
        }
      }
      if (b.gawp && b.look.left < .02) { if (mates(p, b.gawp)) atMate(m, b, b.gawp, b.side * .20, .9); b.gawp = null; }
      const lane = b.lane + b.drift; m.offZ += (lane - m.offZ) * (1 - Math.exp(-(b.blind ? 2.1 : .8) * clamp(b.pace, 0, 1.5) * sec));      // 走動的時候才換邊，停著不會橫著飄
    }
    if (n < 2 || !first || !first.data.b.free) return;
    fright(p, sec);
    if (busy) { p.wait = Math.max(p.wait, .9 + 1.6 * p.rnd()); return; }
    if ((p.wait -= sec) < 0 && first.u < .80 && first.u > .10) { p.wait = 1; scene(p); }
  }
  const pool = [];
  function pick(p, kinds) { pool.length = 0; for (const m of p.list) if (mates(p, m) && m.data.b.free && m.u > .06 && m.u < .76 && (!kinds || kinds.indexOf(m.data.b.kind) >= 0)) pool.push(m); return pool.length ? pool[Math.floor(p.rnd() * pool.length)] : null; }
  const PLAY = ['bump', 'sniff', 'gawk', 'shake', 'hop', 'chat', 'trip'];
  function scene(p) {
    const r = p.rnd; let what;
    do what = PLAY[Math.floor(r() * PLAY.length)]; while (what === p.last || what === p.last2); p.last2 = p.last; p.last = what;
    const tail = p.list[p.list.length - 1]; let m = null, o = null;
    if (what === 'bump') {
      m = pick(p, ['dozy', 'curious', 'playful']); if (!m) return; o = near(m, m.data.b, -1);
      if (!o || Math.abs((o.u - m.u) * m.len - GAP) > .45 || o.u > .76) return;
      const b = m.data.b, q = o.data.b; p.front = o; b.blind = true; b.bore = 3.2; b.drift = clamp(o.offZ - b.lane, -1.1, 1.1) * .94;
      mode(q, 'gawk', 3); aim(b, (o.x > m.x ? 1 : -1) * Math.sign(Math.sin(m.yaw) || 1) * -.75, -.14, .16 * b.side, 2.4);      // 眼睛看著旁邊
    } else if (what === 'sniff') { m = r() < .6 && mates(p, tail) && tail.u > .06 ? tail : pick(p, ['curious', 'dozy']); if (m) mode(m.data.b, 'sniff', 1.6 + .6 * r()); }
    else if (what === 'gawk') { m = pick(p, ['dozy', 'curious']); if (m) { mode(m.data.b, 'gawk', 1.4 + .7 * r()); } }
    else if (what === 'shake') { m = pick(p, null); if (m) mode(m.data.b, 'shake', 1.45); }
    else if (what === 'hop') { m = pick(p, ['playful', 'curious']); if (m) m.data.b.hop = m.data.b.kind === 'playful' ? 3 : 1; }
    else if (what === 'trip') { m = pick(p, ['dozy', 'curious', 'timid']); if (m) m.data.b.tripT = m.t; }
    else if (what === 'chat') { m = pick(p, null); o = m && near(m, m.data.b, 1); if (o) { atMate(m, m.data.b, o, .2 * m.data.b.side, 1.1); atMate(o, o.data.b, m, -.2 * m.data.b.side, 1.4); } return; }
    if (!m || what === 'bump') return;
    o = near(m, m.data.b, r() < .5 ? -1 : 1); if (o && r() < .7) { const L = o.data.b.look; if (L.t >= 1) atMate(o, o.data.b, m, .14 * o.data.b.side, 1); }      // 旁邊那隻轉頭看牠在幹嘛
  }
  /* 旁邊來了一隻大的：膽小的（或最近的）嚇一跳，其他的抬頭看 */
  function fright(p, sec) {
    if ((p.scare -= sec) > 0) return; p.scare = .4;
    for (const o of SG.game.monsters) {
      if (!o.active || o.state !== 0 || !o.def.tier || o.fly || o.size * (o.C.height || 1) < 3.4 || !o.inst.group.visible) continue;
      let who = null, d0 = 4.6 + .25 * o.size;
      for (const m of p.list) if (mates(p, m) && m.data.b.free && m.data.b.mode === 'walk' && !m.data.b.blind) { const d = reach(m, o) - (m.data.b.kind === 'timid' ? 1 : 0); if (d < d0) { d0 = d; who = m; } }
      if (!who) continue;
      for (const m of p.list) if (mates(p, m) && !m.data.b.blind) { const b = m.data.b; toward(m, b, o.x, o.y + .75 * o.size * (o.C.height || 1), o.z, .1 * b.side, 1 + .5 * p.rnd()); b.look.dur *= m === who ? .55 : 1; }
      const b = who.data.b; b.hop = 1; b.hopT = -1; b.scareT = who.t; p.scare = 11; return;
    }
  }

  /* 每一步走多快由個性決定，lead 記著比固定速度多走、少走了幾秒，之後補回來 */
  function advance(m, step) {
    const b = m.data.b, p = m.data.pack;
    if (p && p.now !== SG.game.time) lead(p, SG.game.time);
    if (m.road || m.show || !b.on) return m.du * step;
    b.lead += (b.pace - 1) * step;
    return m.du * step * b.pace;
  }

  /* 同一隊共用路線和前進速率。用實際場地距離決定前後間距，後排從畫面外依序走入。
     route = 走樓梯或從霧裡出來的路線（routes.js），沒有就是從畫面一側直直走到另一側。 */
  function spawnGroup(type, n, warm, dir, z0, z1, route) {
    const speed = type.speed * (.96 + Math.random() * .08);
    const start = route ? route.u : warm ? .49 : 0;
    if (warm) { z0 = -5.5; z1 = -2.5; }
    let length, pack = null;
    for (let i = 0; i < n; i++) {
      const m = SG.game.spawn(type, {
        dir, z0, z1, route, u: i ? start - i * GAP / length : start,
        offZ: i % 2 ? .47 : -.47, size: 1
      });
      if (!m) break;
      if (!i) { length = m.len; const rnd = dice(m.seed); pack = { list: [], rnd, now: SG.game.time, wait: .8 + 2 * rnd(), scare: 1, last: '', last2: '', front: null, order: ORDER[Math.floor(rnd() * ORDER.length)] }; }
      m.du = speed / length;
      m.data.pack = pack; m.data.b = fresh(m, pack.order[i % 4]); m.data.b.pack = pack; m.data.b.at = i;
      pack.list.push(m);
    }
  }

  /* ==================== 腳 ==================== */
  /* 走在路線上（樓梯）：身體前方 d 公尺的地面多高 */
  function ground(m, d) {
    const r = m.route; if (!r || m.s < 0) return m.gy || 0;
    const f = clamp((m.s + d) / r.len, 0, 1) * (r.n - 1), i = Math.min(r.n - 2, f | 0); return lerp(r.y[i], r.y[i + 1], f - i);
  }
  const P = { lift: .05, wide: 0, split: 0, heel: [0, 0], dead: 0, air: 0, sway: 0 };
  let co = 1, si = 0;                                       // 整隻的朝向
  function home(b, i, out) { const h = HOME[i], x = h.x * (1 + P.wide) + b.feet[i].wide, z = h.z + SIDE[i] * P.split; return out.set(b.x + (x * co + z * si) * gs, 0, b.z + (z * co - x * si) * gs); }
  function start(b, i, dur) {
    const f = b.feet[i], r = b.rnd;
    f.u = 0; f.x0 = f.x; f.z0 = f.z; f.h0 = f.h; f.p0 = f.pitch; f.dur = dur * (.95 + .1 * r()); f.high = .82 + .36 * r(); f.wide = .016 * (r() - .5); f.far = .92 + .16 * r(); f.hop = false; b.next = 1 - i; b.both = 0;
  }
  function feet(m, b) {
    co = Math.cos(m.yaw); si = Math.sin(m.yaw);
    const v = Math.hypot(b.vx, b.vz), F = b.feet, going = v > .10;
    if (snap || P.air > .5) for (let i = 0; i < 2; i++) { const f = F[i]; home(b, i, A); f.x = A.x; f.z = A.z; f.h = m.yaw; f.u = -1; f.pitch = 0; }
    const stride = .25 + .37 * v, beat = Math.max(.95, v / stride) * b.brisk, sw = lerp(.37, .50, smooth(.65, 1.05, v));      // 一個循環跨多遠、一秒幾個循環、抬腳佔多少
    const inAir = F[0].u >= 0 || F[1].u >= 0;
    if (!inAir && !P.dead && b.hopT <= .06) {
      b.both += dt;
      if (going) {
        if (b.stand > .1) { b.next = (F[0].x - b.x) * b.vx + (F[0].z - b.z) * b.vz < (F[1].x - b.x) * b.vx + (F[1].z - b.z) * b.vz ? 0 : 1; b.both = 9; }      // 從站著起步：後面那隻腳先跨
        if (b.both >= Math.max(0, .5 - sw) / beat) start(b, b.next, sw / beat);
      } else {                                              // 站著：離該站的地方太遠、或身體轉了，就補一步
        let far = 0, w = -1;
        for (let i = 0; i < 2; i++) { home(b, i, A); const e = Math.hypot(F[i].x - A.x, F[i].z - A.z) / gs + .12 * Math.abs(wrap(m.yaw + SIDE[i] * .2 - F[i].h)); if (e > far) { far = e; w = i; } }
        if (far > .06 && b.both > .10) start(b, w, .28);
      }
    }
    b.stand = going ? 0 : b.stand + dt;
    for (let i = 0; i < 2; i++) {
      const f = F[i], s = SIDE[i]; let tip = 0, arc = 0;
      if (f.u >= 0) {
        f.u = Math.min(1, f.u + dt / f.dur);
        const u = f.u, hop = f.hop, ahead = (1 - u) * f.dur + (going ? (hop ? i === b.next ? .10 : .52 : .5) * (1 - sw) / beat * f.far : 0);
        home(b, i, A); A.x += b.vx * gs * ahead; A.z += b.vz * gs * ahead;
        const w = 1 - Math.pow(1 - u, 1.25), e = w * w * (3 - 2 * w);                              // 先甩出去，快落地時放慢
        f.x = lerp(f.x0, A.x, e); f.z = lerp(f.z0, A.z, e); f.h = f.h0 + wrap(m.yaw + s * .20 - f.h0) * u * u * (3 - 2 * u);      // 腳尖朝外（外八）
        const drag = m.t - b.tripT < .34 ? .25 : 1;                                               // 絆到：腳沒抬起來
        f.y = P.lift * f.high * drag * Math.pow(Math.sin(Math.PI * Math.pow(u, 1.22)), 1.15);     // 抬著的時間長，最後才啪一下放下
        arc = s * .020 * Math.sin(Math.PI * u);                                                   // 腿短又胖：從外側繞過去
        tip = lerp(f.p0, going ? .52 : .26, smooth(0, .2, u)) * (1 - smooth(.2, .6, u)) - .20 * smooth(.45, .85, u) * (going ? 1 : .3);
        if (hop) { f.y = .88 * b.hopY; tip = .5 * (1 - u) * smooth(0, .15, u) - .08 * u; }
        if (f.u >= 1) { f.u = -1; f.y = 0; f.since = 0; if (!P.dead) { push(b.s, 'py', -(hop ? .55 : .13 * b.K.bob) * smooth(.1, .5, v + (hop ? 1 : 0))); } }      // 落腳：身體往下一頓
      } else {
        f.y = 0; f.since += dt;
        const back = ((b.x - f.x) * si + (b.z - f.z) * co) / gs + HOME[i].z;                       // 身體已經走到這隻腳前面多遠：腳跟慢慢離地
        tip = going ? .62 * smooth(.03, .19, back) : P.heel[i];
      }
      f.pitch = ease(b.s, i ? 'fp1' : 'fp0', tip, 8, 1);
      f.on = f.u < 0 ? 1 : 1 - smooth(0, .28, f.u) * (1 - smooth(.86, 1, f.u));                   // 這隻腳承多少重量
      // 踩定的位置換回身體座標
      const dx = (f.x - b.x) / gs, dz = (f.z - b.z) / gs;
      f.lx = dx * co - dz * si + arc; f.lz = dx * si + dz * co; f.lh = wrap(f.h - m.yaw); f.ly = f.y + (m.route ? clamp((ground(m, f.lz * gs) - m.gy) / gs, -.12, .30) : 0);      // 樓梯上兩隻腳各踩各的那一階
      plant(f);
    }
  }
  /* 前掌在哪、腳掌翹幾度 → 腳踝在哪：踮腳繞腳趾的關節、翹腳尖繞腳跟 */
  function plant(f) {
    const q = f.pitch, cq = Math.cos(q), sq = Math.sin(q), ay = q > 0 ? .026 + .045 * cq + .109 * sq : .071 * cq - .093 * sq, az = q > 0 ? .045 * sq - .109 * cq : -.202 + .071 * sq + .093 * cq;
    f.ankle.set(f.lx + az * Math.sin(f.lh), f.ly + Math.max(ay, .045), f.lz + az * Math.cos(f.lh));
  }

  /* ==================== 手臂：鬆鬆垂著的擺錘 ==================== */
  /* ab 往外張、sw 往前擺、el 手肘彎多少、tu 上臂往內轉（手肘彎的時候手往肚子前面收）、tp 手背朝前轉、cu 手指彎多少 */
  const ARM = [{ ab: 0, sw: 0, el: 0, tu: 0, tp: 0, cu: 0 }, { ab: 0, sw: 0, el: 0, tu: 0, tp: 0, cu: 0 }], OUT = [V(-1, 0, 0), V(1, 0, 0)], ZERO = V(0, 0, 0);
  const KEYS = [['ab0', 'sw0', 'el0', 'tu0', 'tp0', 'cu0'], ['ab1', 'sw1', 'el1', 'tu1', 'tp1', 'cu1']];
  const LA = .145, LB = .131, BX = .252, BZ = .262;         // 上臂、前臂多長；肚子加上手臂的粗細有多寬、多厚
  function blend(a, k, ab, sw, el, tu, tp, cu) { a.ab += (ab - a.ab) * k; a.sw += (sw - a.sw) * k; a.el += (el - a.el) * k; a.tu += (tu - a.tu) * k; a.tp += (tp - a.tp) * k; a.cu += (cu - a.cu) * k; }
  function arm(S, i, hz, z, body, limp) {
    const a = ARM[i], K = KEYS[i], L = LIMB[i], s = SIDE[i], ch = J.Chest;
    let ab = ease(S, K[0], a.ab, hz, z), el = ease(S, K[2], a.el - .035 * (S[K[1]] ? S[K[1]].v : 0), hz * 1.2, z + .06); let sw = ease(S, K[1], a.sw, hz * .94, z); const tu = ease(S, K[3], a.tu, 2.4, .8), tp = ease(S, K[4], a.tp, 2.4, .8);      // 上臂往前甩的時候前臂慢半拍
    if (limp > 0) { ab = lerp(ab, a.ab, limp); sw = lerp(sw, a.sw, limp); el = lerp(el, a.el, limp); }      // 癱軟的時候時間幾乎停住，直接到位
    el = el > .16 ? el : .16 * Math.exp((el - .16) / .16);  // 手肘不會反折
    // 肩膀斜斜地垮下來；手舉高才跟著抬
    turn(L.Shoulder, 0, -s * .16 * sw, -s * (.15 - .30 * clamp(ab - .5, 0, 1.2)));
    const u = L.UpperArm; u.p.copy(u.r).applyQuaternion(L.Shoulder.q).add(L.Shoulder.p);
    if (body > 0) {
      // 手肘、手腕、手掌碰到肚子就把手臂頂開（胸口座標裡的一個橢圓）
      A.subVectors(u.p, ch.p).applyQuaternion(Q1.copy(ch.q).invert());
      const ca = Math.cos(ab), sa = Math.sin(ab), cs = Math.cos(sw), ss = Math.sin(sw), ce = Math.cos(el), se = Math.sin(el), yy = -se * Math.sin(tu), zz = se * Math.cos(tu);
      const y1 = -ce * ca + yy * sa, fx = ce * sa + yy * ca, fy = y1 * cs + zz * ss, fz = -y1 * ss + zz * cs, ex = s * A.x + LA * sa, ey = A.y - LA * ca * cs, ez = A.z + LA * ca * ss;
      let more = .5 * miss(ex, ey, ez) / LA;
      more = Math.max(more, miss(ex + LB * fx, ey + LB * fy, ez + LB * fz) / .25, miss(ex + (LB + .075) * fx, ey + (LB + .075) * fy, ez + (LB + .075) * fz) / .31);
      ab += more * body;
    }
    u.q.setFromEuler(E.set(-sw, 0, s * (ab - Math.PI / 2), 'XYZ')).multiply(Q1.set(Math.sin(tu / 2), 0, 0, Math.cos(tu / 2))).premultiply(ch.q); u.l.copy(u.up.q).invert().multiply(u.q);
    turn(L.Forearm, tp, -s * el, 0);
    dangle(S, L.Hand, OUT[i], .12, 2.3, .34, .30, .50);     // 手掌：軟軟地垂著，慢半拍跟上
    const cu = ease(S, K[5], a.cu, 3, .8); turn(L.Digits, 0, .25 * L.Hand.l.y, -s * cu + .35 * L.Hand.l.z);
  }
  function miss(x, y, z) { if (y < -.36 || Math.abs(z) >= BZ) return 0; const h = Math.sqrt(1 - z * z / (BZ * BZ)); return Math.max(0, BX * h * (1 - smooth(-.24, -.40, y) * .5) - x) * (1 - smooth(.08, .20, y)); }

  /* ==================== 整隻的姿勢 ==================== */
  const H = V(0, 0, 0), POLE = V(0, 0, 0), HEAD = Qt(), DOWN = V(0, -1, 0), GUT = V(0, -.30, .95).normalize(), BIB = V(0, -.97, .22).normalize(), TUFT = V(0, .86, -.51).normalize(), EAR = [V(-.97, .15, .19).normalize(), V(.97, .15, .19).normalize()];
  const pulse = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t));

  function pose(inst, m) {
    const d = m.data, b = d.b, S = b.s, K = b.K, g = inst.group, F = b.feet;
    snap = !b.on; dt = snap ? 0 : clamp(m.t - b.t, 0, .05); b.t = m.t;
    gq.copy(g.quaternion); gi.copy(gq).invert(); gs = m.size * scale; gp.set(m.x, m.y, m.z);
    if (!snap && Math.hypot(m.x - b.px, m.z - b.pz) > 1.5) snap = true;                           // 被表演搬走：重新站好
    // 走了多遠、多快（一秒幾個身長）。被打退的那一下（kx、kz）不算走路
    let nx = m.x - m.kx, nz = m.z - m.kz;
    if (m.showcase && !SG.qs.has('still')) b.tread += .62 * gs * b.pace * dt;                     // 展示模式原地走：地面往後退
    if (b.tread) { nx += Math.sin(m.yaw) * b.tread; nz += Math.cos(m.yaw) * b.tread; }
    if (snap) { b.vx = b.vz = b.acc = b.ax = b.az = 0; b.kx = m.kx; b.kz = m.kz; }
    else if (dt > 0) {
      const vx = (nx - b.nx) / dt / gs, vz = (nz - b.nz) / dt / gs, e = 1 - Math.exp(-14 * dt), was = Math.hypot(b.vx, b.vz);
      b.vx += (vx - b.vx) * e; b.vz += (vz - b.vz) * e;
      b.acc = lerp(b.acc, clamp((Math.hypot(b.vx, b.vz) - was) / dt, -3, 3), 1 - Math.exp(-10 * dt));
      const jx = m.kx - b.kx, jz = m.kz - b.kz, fade = Math.exp(-8 * dt); b.kx = m.kx; b.kz = m.kz;      // 被打退是一瞬間的：身體慢一點才跟過去
      if (jx * jx + jz * jz > .0009) { b.ax -= jx / gs; b.az -= jz / gs; } b.ax *= fade; b.az *= fade;
    }
    b.nx = nx; b.nz = nz; b.x = nx + m.kx; b.z = nz + m.kz; b.px = m.x; b.pz = m.z; b.on = true;
    if (S.gy && Math.abs(S.gy.x * gs - m.gy) > 1) S.gy.x = m.gy / gs;
    const step = m.route ? clamp(ease(S, 'gy', m.gy / gs, 3.5, .9) - m.gy / gs, -.08, .12) : 0;   // 下樓梯時身體不要一階一階地頓
    const v = Math.hypot(b.vx, b.vz), t = m.t, dead = m.dieK > 0, pin = d.pin;
    if (!dead) brain(m, b);

    /* ---- 現在在做什麼 ---- */
    b.pace = ease(S, 'pace', dead ? 0 : want(m, b), b.mode === 'bump' || t - b.shoveT < .4 ? 4.5 : STOP[b.mode] ? 2.2 : b.mode === 'trot' ? 1.7 : 1.6, 1);
    const run = clamp(ease(S, 'run', b.mode === 'trot' || t - b.scareT < 1.2 && t - b.scareT > .2 ? 1 : 0, 2.2, 1), 0, 1), walk = smooth(.08, .3, v);
    const sniff = ease(S, 'sniff', b.mode === 'sniff' && b.left > .22 ? 1 : 0, 1.7, .9), gawk = ease(S, 'gawk', b.mode === 'gawk' ? 1 : 0, 1.6, 1);
    const shakeT = b.mode === 'shake' ? b.age : 9, shake = pulse(shakeT, .16, .32, .78, 1.10), ready = pulse(shakeT, 0, .16, .20, .36), sh = shakeT * 4.6 * tau;      // 抖雪：先縮一下，頭先甩，胸、屁股一節慢一點
    const oh = pulse(t - b.ohT, 0, .09, .14, .42), hurtT = t - d.hitAt; b.hurt = dead ? 0 : pulse(hurtT, 0, .06, .28, .85);
    const tripT = t - b.tripT, trip = pulse(tripT, .06, .20, .34, .70), scare = pulse(t - b.scareT, 0, .10, .75, 1.5), dizzy = b.mode === 'bump' ? pulse(b.age, .25, .4, .8, 1.15) : 0, recoil = pulse(t - b.bumpT, .02, .12, .30, .75);      // recoil 撞到前面的：整個人往後彈
    b.tired = clamp(b.tired + dt * (v > .75 ? .5 : -.25), 0, 1);

    /* ---- 蹦一下：蹲 → 騰空 → 落地 ---- */
    let squat = 0, fly = 0; b.hopY = 0;
    if (b.hop > 0 && !dead) {
      const up = .20, long = .30, grounded = F[0].u < 0 && F[1].u < 0;
      if (b.hopT <= 0) b.hopT = b.hopT < 0 ? .12 : .001; else if (b.hopT + dt < up || b.hopT > up || grounded) b.hopT += dt;        // −1 = 嚇到的，不用蹲那麼久；兩隻腳都踩著才跳得起來
      const h = b.hopT;
      squat = smooth(0, up * .8, h) * (1 - smooth(up, up + .06, h));
      if (h > up && h < up + long) { fly = (h - up) / long; b.hopY = (scare > 0 ? .055 : .085) * 4 * fly * (1 - fly) + .001; if (grounded && fly < .5) { for (let i = 0; i < 2; i++) { start(b, i, long * (1 - fly)); F[i].dur = long * (1 - fly); F[i].hop = true; } b.next = b.rnd() < .5 ? 0 : 1; } }
      if (h > up + long + (b.hop > 1 ? .10 : .04)) { b.hop--; b.hopT = 0; b.both = 9; }                 // 不連跳的話，馬上接著走
    } else b.hopT = 0;

    /* ---- 倒下（一共 1.33 秒，前 1 秒看得到）：愣一下 → 腿一軟，一屁股坐下去 → 往後躺平，短腿翹一下才放下。落地後不再動 ---- */
    const ds = m.dieK * def.dieDur, fall = dead && !pin, jolt = dead ? pulse(ds, 0, .05, .10, .26) : 0;
    const s0 = fall ? clamp((ds - .06) / .27, 0, 1) : 0, sit = s0 * s0 * (1.6 - .6 * s0), b0 = fall ? clamp((ds - .34) / .32, 0, 1) : 0, flat = Math.pow(b0, 1.9), still = 1 - sit;
    calm = fall ? 1.6 * smooth(.62, .80, ds) : 0;
    const thud = fall ? .10 * Math.exp(-11 * Math.max(0, ds - .66)) * Math.sin(24 * Math.max(0, ds - .66)) : 0;
    // 被表演舉到半空：手腳亂踢；pin.still = 癱軟了多少
    const air = ease(S, 'air', pin ? smooth(0, .3, pin.k) : smooth(.10, .45, m.lift || 0), 4, 1), limp = pin ? Math.max(pin.still || 0, dead ? smooth(0, .3, ds) : 0) : 0, kick = air * (1 - limp) * still;

    /* ---- 骨盆：整個人倒向踩地的那隻腳 ---- */
    P.lift = ease(S, 'lift', K.lift * lerp(1, 1.1, run), 3, 1); P.wide = ease(S, 'wide', .22 * (sniff + shake) + .14 * run + .12 * b.hurt, 3, 1);
    P.split = ease(S, 'split', STOP[b.mode] ? .035 * (b.idle < .5 ? 1 : -1) : 0, 3, 1);
    const lean2 = (b.idle < .5 ? 1 : -1) * Math.cos(1.9 * Math.min(1.65, b.age));                 // 站著時重心在哪隻腳（+ = +x 那邊），站一下就換腳
    P.heel[0] = .16 * Math.max(0, lean2) * (1 - sniff); P.heel[1] = .16 * Math.max(0, -lean2) * (1 - sniff);
    P.dead = fall ? 1 : 0; P.air = air;
    feet(m, b);
    const w0 = F[0].on, w1 = F[1].on, both = w0 * w1, rest = both * (1 - walk), tilt = w1 - w0, spread = F[1].lz - F[0].lz;
    const stretch = Math.max(w0 * Math.abs(F[0].lz - .08), w1 * Math.abs(F[1].lz - .08));
    const px = ease(S, 'px', ((F[0].lx + F[1].lx) / 2 + tilt * lerp(.050, .032, run) + rest * lean2 * .038) * (1 - air), 3.3, .62);
    const low = K.low + .010 + .030 * run * .6 + .075 * squat + .095 * sniff + .030 * ready + .035 * shake + .030 * b.hurt + .025 * trip - .016 * oh + .022 * scare * (1 - fly);
    let py = ease(S, 'py', (-low - .85 * stretch * stretch + walk * K.bob * .011 * (1 - 2 * both)) * (1 - air), 5.6, .48) + step + b.hopY;
    let pz = ease(S, 'pz', .012 * v - .075 * sniff + .015 * gawk - .02 * scare - .085 * recoil + rest * ((F[0].lz + F[1].lz) / 2 - .092), 3, .7);
    const roll = ease(S, 'roll', -tilt * K.sway * walk * lerp(1, .72, run) - (1 - walk) * rest * lean2 * .050, 2.9, .50);
    const lean = ease(S, 'lean', -.035 * walk * (1 - run) + .13 * run + .05 * b.acc + .33 * sniff + .10 * ready + .12 * shake + .20 * trip - .07 * oh - .10 * scare + .16 * squat - .10 * gawk * .4 - .10 * jolt * 2 - .22 * air * still, 2.3, .46);
    const veer = ease(S, 'veer', clamp(wrap(Math.atan2(b.vx, b.vz) - m.yaw) * walk, -.6, .6), 2, .8);
    const twist = ease(S, 'twist', clamp(b.look.yaw, -1.3, 1.3), 1.5, .8) * still;                // 頭轉過去之後，屁股、腰、胸口才慢慢跟著轉（脖子短，自己轉太多毛會扭成一條）
    const hipY = ease(S, 'hipY', -.85 * spread * walk, 5, .75) + .14 * twist + .10 * shake * Math.sin(sh - 1.5);
    const root = J.Root, pel = J.Pelvis, spine = J.Spine, chest = J.Chest;
    root.p.set(0, 0, 0); root.q.set(0, 0, 0, 1); root.l.copy(root.q);
    const back = 1.50 * flat - thud * (b0 >= 1 ? 1 : 0), hipX = lean * .5 * still - .10 * sit * (1 - flat) - back;
    if (fall) {                                             // 坐下：屁股著地；往後倒：繞著圓圓的屁股滾過去
      const th = Math.max(0, back); py = lerp(py, Math.hypot(.150 * Math.cos(th), .228 * Math.sin(th)) - .329 + .018 * pulse(ds, .33, .37, .38, .46), sit); pz = lerp(pz, -.05, sit) - .17 * th;
    }
    H.set(px + b.ax * co - b.az * si, py, pz + b.ax * si + b.az * co);
    pel.l.setFromEuler(E.set(hipX, hipY * still, roll * still + .10 * b.side * flat, 'YXZ')); pel.q.copy(pel.l); pel.p.copy(pel.r).add(H);
    // 腿搆不到就再蹲低一點
    if (!fall && air < .5) {
      let dip = 0;
      for (let i = 0; i < 2; i++) { const f = F[i]; A.copy(LIMB[i].Thigh.r).applyQuaternion(pel.q).add(pel.p); const e = A.y - Math.sqrt(Math.max(.006, .0745 - (A.x - f.ankle.x) ** 2 - (A.z - f.ankle.z) ** 2)) - f.ankle.y; dip = Math.max(dip, e > -.03 ? .5 * (e + Math.sqrt(e * e + .0004)) : 0); }
      pel.p.y -= dip;
    }

    /* ---- 脊椎：慢一點跟上，晃過頭再回來 ---- */
    const L = b.look; b.breath += dt * lerp(1.9, 5.6, b.tired); const br = Math.sin(b.breath) * lerp(.014, .036, b.tired) * still;
    const cy = ease(S, 'cy', .55 * spread * walk, 3.6, .6) * still + .26 * shake * Math.sin(sh - .75), cr = ease(S, 'cr', roll * .55, 2.7, .42), tuck = .30 * sit * (1 - flat) + .10 * flat;      // 胸口的左右晃比骨盆晚、比骨盆大
    turn(spine, (ease(S, 'sx', lean * .45 + .10 * sniff + .5 * br, 3, .55)) * still + tuck, cy * .45 + twist * .18, cr * .4 * still - veer * .08);
    turn(chest, (ease(S, 'cx', lean * .50 + .16 * sniff - br, 2.5, .48)) * still + tuck, cy * .55 + twist * .28, cr * .6 * still - veer * .08);

    /* ---- 頭：很重，慢半拍；大致看著目標，跟著身體晃一點點 ---- */
    const cyaw = 2 * Math.atan2(chest.q.y, chest.q.w), croll = roll + cr;
    const nose = sniff * (.98 + .035 * Math.sin(t * 21) * smooth(.3, .5, b.age)), hunt = sniff * .34 * Math.sin(b.age * 3.4 + b.idle * 6);      // 嗅：鼻子左右找，一抽一抽
    const hp = L.pitch * (1 - sniff) + K.nod * .5 * (1 - gawk) + nose + .05 * run - .16 * oh + .20 * trip + .10 * b.hurt - .10 * scare + .018 * Math.sin(t * 1.5 + 6 * m.seed);
    const rel = .56 * Math.tanh(wrap(L.yaw * (1 - .8 * sniff) + hunt - cyaw) / .56) * (1 - run * .3);    // 脖子轉得到的範圍
    const hr = L.roll * (1 - sniff) + croll * .40 + .10 * dizzy * Math.sin(b.age * 9) + .02 * Math.sin(t * 1.1 + 9 * m.seed);
    HEAD.setFromEuler(E.set(ease(S, 'hx', hp, 3.6, .52), cyaw + ease(S, 'hy', rel, 3.2, .62) + .42 * shake * Math.sin(sh), ease(S, 'hz', hr, 2.6, .50) + .10 * shake * Math.sin(sh + .6), 'YXZ'));
    if (limp > 0) { A.copy(DOWN).applyQuaternion(gi); HEAD.slerp(Q2.setFromEuler(E.set(.75 * A.z, cyaw, -.5 * A.x, 'YXZ')), limp); }
    if (fall) HEAD.slerp(Q2.copy(chest.q).multiply(Q1.setFromEuler(E.set(.42 * pulse(ds, .26, .38, .46, .70) + .10 * flat, .22 * b.side * flat, .12 * b.side * flat, 'YXZ'))), smooth(.05, .30, ds));
    face(J.Head, HEAD);

    /* ---- 腿 ---- */
    for (let i = 0; i < 2; i++) {
      const f = F[i], s = SIDE[i], l = LIMB[i];
      if (air > 0) {                                        // 腳懸著：往下垂，亂踢
        const w = t * 12 + i * 2.6; A.copy(l.Thigh.r).applyQuaternion(pel.q).add(pel.p); B.set(0, -1, 0).applyQuaternion(gi).lerp(DOWN, .4).normalize();
        A.addScaledVector(B, .262 - .05 * kick * Math.max(0, Math.sin(w))); A.z += .10 * kick * Math.sin(w) + .03; A.x += .03 * kick * Math.cos(w * .7);
        f.ankle.lerp(A, air); f.pitch = lerp(f.pitch, .45, air); f.lh *= 1 - air;
      }
      if (fall && sit > 0) {                                // 腿往前伸直，腳底朝前；往後倒的時候被帶得翹起來
        const w = pulse(ds, .40, .58, .60, .84), k = smooth(0, .8, sit);
        B.set(s * (.128 + .03 * flat), .076 + .20 * w, pel.p.z + lerp(.225, .238, flat)); f.ankle.lerp(B, k); f.pitch = lerp(f.pitch, -1.05 - .15 * flat - .35 * w, k); f.lh = lerp(f.lh, s * .30, k);
      }
      POLE.set(s * (.10 + .25 * sit) + Math.sin(f.lh) * .7, .15 + .9 * sit, 1);
      limb(l.Thigh, l.Shin, f.ankle, POLE, .010);
      const foot = l.Foot; foot.p.copy(l.Foot.r).applyQuaternion(l.Shin.q).add(l.Shin.p); foot.q.setFromEuler(E.set(f.pitch, f.lh, 0, 'YXZ')); foot.l.copy(foot.up.q).invert().multiply(foot.q);
      turn(l.Toe, f.pitch > 0 ? -f.pitch * (f.u < 0 ? 1 : 1 - .6 * smooth(0, .3, f.u) * (1 - smooth(.7, 1, f.u))) * (1 - air) : .12 * f.pitch, 0, 0);
    }

    /* ---- 手臂 ---- */
    const stoop = 2 * Math.atan2(chest.q.x, chest.q.w), paw = clamp(ease(S, 'paw', K.paw * (1 - run) * (1 - .8 * sniff) + .35 * gawk * (b.idle < .4 ? 1 : 0) + .7 * b.hurt + .6 * scare, 2.4, .8), 0, 1), bounce = S.py.v;
    for (let i = 0; i < 2; i++) {
      const a = ARM[i], s = SIDE[i], swing = -s * spread * walk;
      // 平常：自然垂下，跟對側的腳一起往前；身體倒向這一側，手就盪開
      a.ab = .20 + .06 * K.arm - s * croll * 1.35 * K.arm; a.sw = .75 * stoop + 1.15 * K.arm * swing; a.el = .34 + .55 * K.arm * Math.max(0, swing) - .4 * bounce; a.tu = .12; a.tp = .55; a.cu = .30;
      if (run > .001) blend(a, run, .46 - s * croll * 1.6, .30 + .85 * swing, 1.08 - 1.1 * bounce, .10, .75, .22);                                          // 追趕：手半舉著，一顛一顛地甩
      if (paw > .001) blend(a, paw, .20 - s * croll * .5, .42 + .30 * swing + .5 * stoop, 1.42 - .5 * bounce, .34, .85, .46);                                // 縮著：兩手捧在肚子前，手腕軟軟垂著
      if (sniff > .001) blend(a, clamp(sniff, 0, 1), .22, stoop * .95, .26, .08, .5, .34);                                                                     // 彎腰：手直直垂到地上
      const up = Math.max(fly > 0 ? .9 : 0, trip * .85, ready * .2);
      if (up > .001) blend(a, up, .78, .10 + .55 * trip, .62, 0, .5, .12);                                                                                     // 騰空、絆到：兩手張開保持平衡
      if (shake > .001) blend(a, shake, .62 + .22 * Math.sin(sh - 1.1) * s, .10 + .30 * s * Math.sin(sh - 1.1), .42, 0, .5, .15);                               // 抖雪：手被甩開
      if (kick > .001) blend(a, kick, 1.35 + .35 * Math.sin(t * 13 + i * 2), .2 + .4 * Math.sin(t * 11 + i * 3), .7 + .3 * Math.sin(t * 9 + i), 0, .4, .1);      // 被舉起來：亂揮
      if (jolt > 0) blend(a, jolt, .75, .35, .8, 0, .5, .1);
      if (fall) { blend(a, pulse(ds, .10, .26, .30, .46), 1.05, .30, .55, 0, .5, .1); blend(a, smooth(.36, .60, ds), .95, -.62, .34, 0, .3, .25); }                // 坐下時手被帶得揚起來，躺平後攤在兩側
      if (limp > 0) { A.copy(DOWN).applyQuaternion(gi).applyQuaternion(Q1.copy(chest.q).invert()); blend(a, limp, Math.asin(clamp(s * A.x * .8 + .15, -.2, 1)), Math.atan2(A.z, Math.max(.05, -A.y)), .3, 0, .4, .3); }      // 癱軟：往下垂
      const loose = dead ? .62 : .36; arm(S, i, dead ? 2.9 : lerp(1.9, 2.7, Math.max(run, up, shake)), loose, 1 - Math.max(limp, flat), limp);
    }

    /* ---- 會晃的毛和肉 ---- */
    dangle(S, J.Belly, GUT, .13, 2.7, .20, .05, .16);       // 肚子：晚一點才晃
    dangle(S, J.Bib, BIB, .09, 2.2, .24, .3, .26, null, chest); dangle(S, J.Crest, TUFT, .11, 2.6, .26, 0, .30);
    for (let i = 0; i < 2; i++) { const s = SIDE[i]; Q2.setFromEuler(E.set(0, -s * (.10 * oh - .25 * b.hurt - .20 * scare), s * (.18 * oh - .22 * b.hurt + .26 * b.twitch * still * (i === (b.idle < .5 ? 0 : 1) ? 1 : .15)), 'YXZ')); dangle(S, LIMB[i].Ear, EAR[i], .08, 4.4, .30, 0, .35, Q2); }

    write(inst);
    inst.bones.Pelvis.position.copy(pel.p);
    inst.bones.Bib.position.subVectors(J.Bib.p, J.Head.p).applyQuaternion(Q1.copy(J.Head.q).invert()).applyQuaternion(J.Head.Ri);
    if (shake > .25 && SG.fx && inst.group.visible) snow(m, b, shake);
  }

  /* 寫進骨頭。直接改四個分量：照一般的寫法（copy、multiply），three.js 每次都會順便換算成歐拉角，這裡用不到，卻讓整隻多花五成時間 */
  function write(inst) {
    const list = inst.joints || (inst.joints = JL.map(j => inst.bones[j.name].quaternion));
    for (let i = 0; i < JL.length; i++) {
      const j = JL[i], q = list[i], o = Q1.multiplyQuaternions(j.up.Ri, j.l).multiply(j.R);
      q._x = o.x; q._y = o.y; q._z = o.z; q._w = o.w;
    }
  }

  /* 抖下來的雪屑：小顆、不發光、往下掉 */
  function snow(m, b, k) {
    b.flake += dt * 26 * k;
    while (b.flake > 1) {
      b.flake--; const a = Math.random() * tau, h = .35 + .55 * Math.random(), c = Math.cos(a), s = Math.sin(a), r = .24 * gs, w = 1 + 1.3 * Math.random();
      SG.fx.emit(m.x + c * r, m.y + h * gs, m.z + s * r, c * w, .5 + .9 * Math.random(), s * w, .55 + .35 * Math.random(), .07 + .06 * Math.random(), .04, .62, .68, .76, SG.fx.S.SMOKE, 5.5, 1.4, 0, .75, 0, undefined, 0, .04, 1.2);
    }
  }

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.rig.scale.setScalar(scale);
    inst.rig.traverse(o => {
      if (o.isMesh && o.material.transparent && !o.material.userData.slotBlend) {
        o.castShadow = false;
        o.material.depthWrite = false;
      }
    });
    return inst;
  }

  /* 被打到：往光彈飛的方向晃一下（不倒翁），手跟著甩出去；連續打會一直疊上去，不會卡住重播 */
  function onHit(m, dx, dz) {
    const d = m.data, b = d.b; if (d.frozen || !b) return;
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw); if (dx === undefined) { dx = -s; dz = -c; }
    const l = Math.hypot(dx, dz) || 1, x = (dx * c - dz * s) / l, z = (dx * s + dz * c) / l, k = m.t - d.hitAt > .3 ? 1 : .45, S = b.s;
    push(S, 'lean', 3.7 * z * k); push(S, 'roll', -2.9 * x * k); push(S, 'hx', -3.0 * z * k); push(S, 'hz', 2.2 * x * k); push(S, 'py', -.22 * k);
    for (let i = 0; i < 2; i++) { push(S, KEYS[i][1], -5.5 * z * k); push(S, KEYS[i][0], (3.2 + 2.5 * SIDE[i] * x) * k); }
    if (k === 1) d.hitAt = m.t;
    if (STOP[b.mode] && b.mode !== 'bump') b.left = Math.min(b.left, .25);
    b.hop = b.hopY > 0 ? 1 : 0;
  }

  const def = kit.define('snowling', {
    slots: { blend: ['Ivory • guard hairs'] },      // 身體、指尖、眼睛亮點、毛邊合成一種材質，一次畫完（slotmat.js）
    height: scale, stride: .58, mass: .85, margin: .85, meander: .11, dieDur: 40 / 30,
    hit: [['Chest', .221, [0, -.04, 0]], ['Head', .196, [0, .142, .014]], ['Pelvis', .172, [0, -.076, 0]]],
    anchors: { head: ['Head', [0, .143, .16]] },
    casts: mat => !mat.transparent,
    build, spawn, spawnGroup, advance,
    move(m) { m.y = 0; },
    animate(inst, m) { if (!m.data.frozen || m.dieK > 0) pose(inst, m); },
    init(m) { m.data.hitAt = -9; m.data.pack = null; m.data.b = fresh(m, ''); },
    onHit
  });
})();
