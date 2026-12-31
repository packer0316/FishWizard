/* 樹精的肢體語言：每幀疊在 GLB 動作（treant.js 的 pose）上面。樹根照舊由 GLB 動作帶，這裡管骨盆以上。
 *   胯      走一步送一次胯；重心在哪邊、那邊的胯就高，胸口往反方向壓，頭穩住。動作從骨盆往上傳，越往上越慢半拍
 *   視線    平常看路、看旁邊、看自己的手，很少看鏡頭；只有飛吻送出、勾手指、回眸的那一秒才對上眼
 *   手臂    直接指定手腕要在哪裡，再反算手肘；手腕、手指跟在後面。所有目標都經過彈簧，換動作不會跳
 *   小動作  扶腰、撩髮、回眸、飛吻、勾手指，左右手與時間都不固定；飛吻、勾手指會停下腳步對著鏡頭做
 *   枝條    頭一甩就跟著盪
 * 左右手共用同一套數字：一律寫左手的，右手鏡射過去。角度用度，長度用模型的公尺 */
window.SG.dryadMotion = function () {
  'use strict';
  const SG = window.SG, T = THREE, smooth = SG.smooth, clamp = SG.clamp, lerp = SG.lerp, RAD = Math.PI / 180, TAU = Math.PI * 2;
  const vec = a => new T.Vector3(a[0], a[1], a[2]);
  const SPINE = ['Base', 'Pelvis', 'Spine', 'Chest', 'Neck', 'Head'], HAIR = ['Crown', 'Bough_L', 'Bough_R', 'Twig_L', 'Twig_R'];
  const FINGERS = ['Index', 'Middle', 'Ring', 'Little', 'Thumb'];

  /* ---- 手的關鍵姿勢（左手） ----
   * at = 跟著哪根骨頭：Spine 腰胯、Chest 胸口、Head 頭、aim 從肩膀指向鏡頭
   * p 手腕位置、f 手指朝向、n 掌心朝向、e 手肘往哪邊撐、c 食指到小指各彎多少、fan 手指張開、up 肩膀抬高、on 貼在身上（1 = 手鎖住身體，身體怎麼擺都跟著） */
  const POSE = {
    hip:    { at: 'Spine', p: [.585, .30, .02], f: [-.30, -.50, .81], n: [-.88, -.38, -.28], e: [1, .05, -.55], c: [10, 14, 18, 22], fan: 4, up: 5, on: 1 },
    temple: { at: 'Head', p: [.44, .12, .40], f: [-.42, .86, -.28], n: [-.80, -.42, -.42], e: [.75, -.55, .35], c: [8, 14, 20, 26], fan: 5, up: 12, on: .8 },
    ear:    { at: 'Head', p: [.52, .14, .06], f: [-.42, .78, -.46], n: [-.88, -.46, .02], e: [.95, -.25, .2], c: [12, 18, 24, 30], fan: 6, up: 16, on: .8 },
    neck:   { at: 'Head', p: [.56, -.20, .16], f: [-.70, .45, -.55], n: [-.70, -.50, .50], e: [.8, -.6, .1], c: [10, 14, 20, 26], fan: 4, up: 10 },
    flick:  { at: 'Chest', p: [1.18, .62, .22], f: [.80, .45, .40], n: [.20, -.80, .55], e: [.3, -1, -.3], c: [-4, 2, 8, 14], fan: 8, up: 6 },
    lips:   { at: 'Head', p: [.22, -.24, .52], f: [-.50, .78, -.30], n: [-.40, -.50, -.76], e: [.8, -.8, .1], c: [6, 10, 16, 24], fan: 2, up: 4, on: 1 },
    blow:   { at: 'aim', p: [.34, .00, 1.04], f: [.30, .22, .92], n: [-.18, .94, -.20], e: [.45, -1, 0], c: [0, 5, 10, 16], fan: 7, up: 5 },
    call:   { at: 'aim', p: [.40, -.06, .98], f: [.28, .18, .94], n: [-.20, .95, -.18], e: [.4, -1, 0], c: [6, 10, 14, 18], fan: 5, up: 4 },
    gather: { at: 'Chest', p: [.02, .66, .74], f: [-.62, .74, .10], n: [-.35, -.25, -.90], e: [.9, -.45, .1], c: [16, 22, 28, 34], fan: 3, up: 8 },
    cast:   { at: 'Chest', p: [1.24, 1.10, .36], f: [.62, .72, .30], n: [.10, -.42, .90], e: [.5, -1, -.35], c: [-6, -2, 4, 10], fan: 9, up: 6 },
    hold:   { at: 'Chest', p: [1.30, .92, .40], f: [.88, .10, .46], n: [-.20, .97, .10], e: [.3, -1, -.35], c: [6, 12, 18, 24], fan: 7, up: 8 },
    brow:   { at: 'Head', p: [.36, .30, .50], f: [-.95, .28, -.08], n: [.05, .35, .93], e: [.9, .1, .3], c: [14, 20, 26, 32], fan: 3, up: 12 }
  };
  for (const k in POSE) { const o = POSE[k]; for (const a of ['p', 'f', 'n', 'e']) o[a] = vec(o[a]); }
  /* 小動作：[秒, 姿勢, 往外繞多少]，中間自動接起來。stop = 停下來做、other = 另一隻手同時做、look = [幾秒開始, 幾秒結束] 看鏡頭，其他時間看別處 */
  const ACTS = {
    hip:    { len: 5.4, keys: [[0, 'swing'], [.95, 'hip', .16], [4.5, 'hip'], [5.4, 'swing', .16]] },
    hair:   { len: 3.9, keys: [[0, 'swing'], [.85, 'temple', .10], [1.45, 'ear', .05], [1.95, 'neck', .06], [2.45, 'flick', .10], [2.75, 'flick'], [3.9, 'swing', .05]] },
    glance: { len: 3.8, look: [1.15, 2.35], keys: [[0, 'swing'], [.8, 'hip', .16], [3.0, 'hip'], [3.8, 'swing', .16]] },
    kiss:   { len: 4.0, look: [1.25, 2.55], stop: 1, other: 'hip', keys: [[0, 'swing'], [.85, 'lips', .12], [1.35, 'lips'], [1.85, 'blow', .02], [2.75, 'blow'], [4.0, 'swing', .14]] },
    call:   { len: 4.2, look: [1.0, 2.3], stop: 1, other: 'hip', keys: [[0, 'swing'], [.95, 'call', .10], [3.1, 'call'], [4.2, 'swing', .14]] }
  };
  const ORDER = ['kiss', 'hip', 'hair', 'glance', 'call', 'hair', 'hip'];

  // ---- 暫存（每幀重複使用） ----
  const Y = new T.Vector3(0, 1, 0);
  const q0 = new T.Quaternion(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), qC = new T.Quaternion(), qCi = new T.Quaternion(), qU = new T.Quaternion(), qF = new T.Quaternion(), qH = new T.Quaternion(), qClav = new T.Quaternion(), qAim = new T.Quaternion();
  const a0 = new T.Vector3(), a1 = new T.Vector3(), a2 = new T.Vector3(), S = new T.Vector3(), W = new T.Vector3(), D = new T.Vector3(), Pn = new T.Vector3(), E = new T.Vector3(), N = new T.Vector3(), M = new T.Matrix4();
  const FRAME = ['Spine', 'Head', 'Chest'], frames = {}; for (const k of SPINE) frames[k] = { p: new T.Vector3(), q: new T.Quaternion() };
  const target = () => ({ p: new T.Vector3(), q: new T.Quaternion(), e: new T.Vector3(), c: [0, 0, 0, 0], fan: 0, up: 0, on: 0, tw: 0 });
  const A = target(), B = target(), G = target();
  const copyT = (o, s) => { o.p.copy(s.p); o.q.copy(s.q); o.e.copy(s.e); for (let i = 0; i < 4; i++) o.c[i] = s.c[i]; o.fan = s.fan; o.up = s.up; o.on = s.on; o.tw = s.tw; return o; };
  function mixT(o, s, k) { o.p.lerp(s.p, k); o.q.slerp(s.q, k); o.e.lerp(s.e, k); for (let i = 0; i < 4; i++) o.c[i] += (s.c[i] - o.c[i]) * k; o.fan += (s.fan - o.fan) * k; o.up += (s.up - o.up) * k; o.tw += (s.tw - o.tw) * k; o.on = Math.max(o.on * Math.pow(1 - k, 4), s.on * Math.pow(k, 4)); return o; }

  /* 直接寫四元數，不觸發 three.js 換算歐拉角 */
  const set = (q, s, w) => { if (w < 1) { q0.copy(q).slerp(s, w); s = q0; } q._x = s._x; q._y = s._y; q._z = s._z; q._w = s._w; };
  function euler(o, x, y, z) {                                                                                         // 先側傾、再俯仰、最後轉向
    x *= RAD / 2; y *= RAD / 2; z *= RAD / 2;
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    o._x = sx * cy * cz + cx * sy * sz; o._y = cx * sy * cz - sx * cy * sz; o._z = cx * cy * sz - sx * sy * cz; o._w = cx * cy * cz + sx * sy * sz; return o;
  }
  const flip = (q, s) => { if (s < 0) { q._y = -q._y; q._z = -q._z; } return q; };
  function basis(o, d, n) { a2.crossVectors(d, n); return o.setFromRotationMatrix(M.makeBasis(d, n, a2)); }            // d、n 要互相垂直
  function facing(o, f, n, rest) { a0.copy(f).normalize(); a1.copy(n).addScaledVector(a0, -n.dot(a0)).normalize(); return basis(o, a0, a1).multiply(rest); }
  const follow = (x, to, rate, dt) => to + (x - to) * Math.exp(-rate * dt);
  function spring(s, to, w, dt) {                                                                                      // 臨界阻尼，慢幀也不會炸
    const e = Math.exp(-w * dt), x = s.x - to, j = s.v + w * x; s.x = to + (x + j * dt) * e; s.v = (s.v - w * j * dt) * e; return s.x;
  }
  function sway(s, to, w, z, dt) {                                                                                     // 會來回盪幾下的彈簧（枝條）
    for (let n = Math.max(1, Math.ceil(dt * 60)), h = dt / n; n--;) { s.v += ((to - s.x) * w * w - 2 * z * w * s.v) * h; s.x += s.v * h; } return s.x - to;
  }

  /* 每個實例一次：找骨頭、量長度 */
  function attach(inst) {
    const b = inst.bones, rig = { b, side: [], base: [] };
    for (const n of SPINE.concat(HAIR)) rig.base.push({ b: b[n], q: b[n].quaternion.clone(), p: n === 'Pelvis' ? b[n].position.clone() : null });
    rig.pelvis = b.Pelvis.position.clone();
    for (const [n, s] of [['L', 1], ['R', -1]]) {
      const pos = o => { const p = o.position.clone(); p.x *= s; return p; };
      const o = { s, clav: b['Clavicle_' + n], up: b['UpperArm_' + n], fore: b['Forearm_' + n], hand: b['Hand_' + n], fing: FINGERS.map(f => [1, 2, 3].map(i => b[f + '_' + n + '_' + i])) };
      o.pc = pos(o.clav); o.pu = pos(o.up); const u = pos(o.fore), f = pos(o.hand);
      o.a = u.length(); o.b = f.length(); o.axis = f.clone().normalize();
      const rest = (d, x) => { a0.copy(d).normalize(); a1.set(-1, 0, 0).addScaledVector(a0, a0.x).normalize(); return basis(new T.Quaternion(), a0, a1).invert(); };
      o.ru = rest(u); o.rf = rest(f); o.rh = rest(vec([.1, -.99, .05]));
      for (const j of [o.clav, o.up, o.fore, o.hand].concat(...o.fing)) rig.base.push({ b: j, q: j.quaternion.clone(), p: null });
      rig.side.push(o);
    }
    inst.motion = rig;
  }
  /* Mixer 對同一姿勢會跳過寫入：更新前先放回它上次寫的值，更新後記下來，這一層才不會越疊越多 */
  function restore(inst) { for (const o of inst.motion.base) { const q = o.b.quaternion, s = o.q; q._x = s._x; q._y = s._y; q._z = s._z; q._w = s._w; if (o.p) o.b.position.copy(o.p); } }
  function save(inst) { for (const o of inst.motion.base) { const q = o.b.quaternion, s = o.q; s._x = q._x; s._y = q._y; s._z = q._z; s._w = q._w; if (o.p) o.p.copy(o.b.position); } }

  const num = () => ({ x: 0, v: 0 });
  function init(m) {
    const arm = () => ({ p: new T.Vector3(), v: new T.Vector3(), q: new T.Quaternion(), e: new T.Vector3(), c: [0, 0, 0, 0], fan: 0, up: 0, on: 0, tw: 0 });
    m.data.mo = { t: m.t, fresh: true, rnd: (m.seed * 1e6 + 7) | 0, ph: m.seed * TAU, go: 1, S: num(), C: num(), arch: num(), coil: num(), s: [0, 0, 0, 0], c: [0, 0, 0], th: num(), el: num(), tb: 0, tp: 0, look: m.showcase ? 1 : 0, lookT: m.showcase ? 1.2 : 3 + 5 * m.seed, gy: 0, gp: 0, gT: 0, roll: num(), nod: num(),
      act: null, at: 0, side: 0, next: 1.2 + 2 * m.seed, order: (m.seed * 97) | 0, arm: [arm(), arm()], hx: num(), hy: num(), hz: num(), tx: num(), ty: num(), tz: num(), hit: 0, jolt: 0, hitS: 1, side2: 1 };
  }
  function rand(o) { o.rnd = (Math.imul(o.rnd, 1103515245) + 12345) & 0x7fffffff; return o.rnd / 0x7fffffff; }
  /* 走路速度：停下來擺姿勢時慢慢停住，平常走快一點補回來 */
  function pace(m) { const o = m.data.mo; return o ? 1.12 * o.go : 1; }
  function hit(m) { const o = m.data.mo; if (o) { o.hit = 1; o.hitS = -o.hitS; } }

  /* 一個姿勢 → 胸口座標（左手的寫法） */
  function poseT(o, name, rig, side, st, m, F) {
    if (name === 'swing') return swing(o, rig, side, st, F);
    const P = POSE[name], s = side.s;
    o.p.copy(P.p); facing(o.q, P.f, P.n, side.rh); o.e.copy(P.e);
    if (P.at === 'aim') {
      q1.setFromAxisAngle(Y, clamp(F.aim * s, -.5, 1.15)); o.p.applyQuaternion(q1); o.p.add(side.pc).add(side.pu); o.q.premultiply(q1); o.e.applyQuaternion(q1);
    } else if (P.at !== 'Chest') {
      const f = frames[P.at]; q1.copy(qCi).multiply(f.q); a0.copy(f.p).sub(frames.Chest.p).applyQuaternion(qCi);
      o.p.applyQuaternion(q1).add(a0); o.q.premultiply(q1); o.e.applyQuaternion(q1);
    }
    for (let i = 0; i < 4; i++) o.c[i] = P.c[i]; o.fan = P.fan; o.up = P.up; o.on = P.on || 0; return wrist(o, side);
  }
  /* 平常擺手：跟胯相反，往後擺得比往前多；手腕、手指拖在後面。手臂自然下垂，不跟著胸口歪 */
  function swing(o, rig, side, st, F) {
    const s = side.s, w = st.ph - .1, f = -s * Math.cos(w), v = s * Math.sin(w), k = F.stride;                          // f：1 = 最前面，v = 往前的速度
    const th = (-2 + 21 * f * k) * RAD, r = 1.185 - .05 * Math.max(0, f) * k;
    a0.set(.33 + .15 * Math.max(0, s * st.S.x) - .02 * f * k, -Math.cos(th) * r * .955, Math.sin(th) * r);
    q1.copy(qC); q1._x = q1._z = 0; q1.normalize(); q1.slerp(qC, .3); q1.premultiply(qCi);
    o.p.copy(a0).applyQuaternion(q1).add(side.pc).add(side.pu);
    a0.set(.26 + .10 * Math.max(0, f) * k, -1, .10 - .42 * v * k - .22 * Math.max(0, -f) * k); a1.set(-.92, -.1, -.40 + .15 * f);
    q2.copy(q1); facing(o.q, D.copy(a0), Pn.copy(a1), side.rh); o.q.premultiply(q2);
    o.e.set(-.22, .1, -1).applyQuaternion(q2);
    o.c[0] = 8 - 5 * v * k; o.c[1] = 17 - 6 * v * k; o.c[2] = 23 - 7 * v * k; o.c[3] = 20 - 8 * v * k; o.fan = 3; o.up = 1.5 * f * k; o.on = 0; return wrist(o, side);
  }
  /* 一串關鍵姿勢在第 t 秒的樣子 */
  function track(o, keys, t, rig, side, st, m, F) {
    let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], k = smooth(a[0], b[0], t);
    poseT(o, k >= 1 ? b[1] : a[1], rig, side, st, m, F);
    if (k > 0 && k < 1 && a[1] !== b[1]) { mixT(o, poseT(B, b[1], rig, side, st, m, F), k); const u = Math.sin(Math.PI * k) * (b[2] || 0); o.p.x += u; o.p.z += u * .55; }
    return o;
  }

  /* 手腕要到 p、手肘往 e 撐：反算鎖骨、上臂、前臂的朝向（qClav、qU、qF） */
  function reach(side, a) {
    euler(qClav, 0, -a.up * .35, a.up);                                                                                  // 抬肩
    S.copy(side.pu).applyQuaternion(qClav).add(side.pc);
    D.copy(a.p).sub(S); const len = clamp(D.length(), .38, (side.a + side.b) * .992); D.normalize(); W.copy(S).addScaledVector(D, len);
    Pn.copy(a.e).addScaledVector(D, -a.e.dot(D)).normalize();
    const c = clamp((side.a * side.a + len * len - side.b * side.b) / (2 * side.a * len), -1, 1);
    E.copy(S).addScaledVector(D, side.a * c).addScaledVector(Pn, side.a * Math.sqrt(1 - c * c)); N.crossVectors(Pn, D);
    basis(qU, a0.copy(E).sub(S).normalize(), N).multiply(side.ru);
    basis(qF, a0.copy(W).sub(E).normalize(), N).multiply(side.rf);
  }
  /* 手掌朝向改記成「相對前臂」的扭轉 tw 與彎曲 q：換姿勢時各自漸變，手腕不會翻面，也不會彎到人做不到的角度 */
  function wrist(o, side) {
    reach(side, o); q1.copy(qF).invert().multiply(o.q); if (q1._w < 0) { q1._x = -q1._x; q1._y = -q1._y; q1._z = -q1._z; q1._w = -q1._w; }
    const x = side.axis; o.tw = 2 * Math.atan2(q1._x * x.x + q1._y * x.y + q1._z * x.z, q1._w);
    o.q.copy(q2.setFromAxisAngle(x, -o.tw)).multiply(q1); if (o.q._w < 0) { o.q._x = -o.q._x; o.q._y = -o.q._y; o.q._z = -o.q._z; o.q._w = -o.q._w; }
    const bend = 2 * Math.acos(Math.min(1, o.q._w)), max = 78 * RAD; if (bend > max) o.q.slerp(q2.set(0, 0, 0, 1), 1 - max / bend);
    return o;
  }
  /* 寫進骨頭。side.s = -1 時整條鏡射；扭轉分六成給前臂，手腕才不會擰成麻花 */
  function solve(side, a, w) {
    const s = side.s; reach(side, a);
    qF.multiply(q2.setFromAxisAngle(side.axis, a.tw * .6)); qH.setFromAxisAngle(side.axis, a.tw * .4).multiply(a.q);
    q2.copy(qU).invert().multiply(qF); q1.copy(qClav).invert().multiply(qU);
    set(side.clav.quaternion, flip(qClav, s), w); set(side.up.quaternion, flip(q1, s), w); set(side.fore.quaternion, flip(q2, s), w); set(side.hand.quaternion, flip(qH, s), w);
    for (let i = 0; i < 5; i++) {
      const thumb = i === 4, cu = thumb ? 7 + .25 * a.c[1] : a.c[i], fan = thumb ? 0 : a.fan * (1.4 - i) * -1;
      for (let j = 0; j < 3; j++) { euler(q1, j ? 0 : fan, 0, -cu * (j === 0 ? .85 : j === 1 ? 1.25 : .8)); set(side.fing[i][j].quaternion, flip(q1, s), w); }
    }
  }

  function mirror() { for (const n of FRAME) { const f = frames[n]; f.p.x = -f.p.x; flip(f.q, -1); } }

  /* ph：{ cast 施法或表演、T 開始幾秒、hit 出手在第幾秒、end 結束（0 = 一直撐著）、die 倒地幾秒（-1 = 還活著） } */
  function layer(inst, m, ph) {
    const rig = inst.motion, b = rig.b, st = m.data.mo, t = m.t, pin = m.data.pin; if (!st) return;
    let dt = clamp(t - st.t, 0, .1); st.t = t;
    const fresh = st.fresh; st.fresh = false;
    const speed = Math.hypot(m.vx || 0, m.vz || 0), walk = m.showcase ? (m.act ? 0 : 1) : smooth(.04, .4, speed), dead = ph.die >= 0;
    const live = (dead ? 1 - smooth(.1, .8, ph.die) : 1) * (pin ? 1 - smooth(0, .5, pin.k) : 1);
    const busy = ph.cast || dead || pin || m.held || m.road || (m.data.slow || 1) < .5;

    // ---- 小動作排程 ----
    let act = st.act && ACTS[st.act];
    if (act) { st.at += dt; if (st.at >= act.len || ph.cast || dead || pin) { st.act = null; act = null; st.next = .8 + 1.7 * rand(st); } }
    else if (!busy && (st.next -= dt) <= 0) {
      const name = ORDER[st.order++ % ORDER.length], a = ACTS[name];
      if (m.showcase || m.actCD > a.len + .4) { st.act = name; act = a; st.at = 0; st.side = rand(st) < .5 ? 0 : 1; } else st.next = .6;
    }
    const at = st.at, stopped = act && act.stop && at < act.len - 1.1;
    st.go = follow(st.go, stopped ? 0 : 1, stopped ? 4.5 : 3, dt);

    // ---- 重心 ----
    // 走路：相位跟著腳步走；站著：在兩側停久一點，慢慢換腳
    const cs = Math.cos(st.ph);
    st.ph += dt * lerp((.10 + .90 * cs * cs), 2.95 * clamp(speed / .72, .6, 1.35), walk) * (1 + .10 * Math.sin(t * .61 + m.seed * 9));
    const sn = Math.sin(st.ph), wide = 1 + .14 * Math.sin(t * .83 + m.seed * 5);
    let hip = Math.tanh(1.5 * sn) / .905 * wide * lerp(1.12, 1, walk), turn = Math.cos(st.ph) * walk, arch = 0, coil = 0, nod = 0, roll = 0, look = -1, rate = 13, eyeY = null, eyeP = 0;     // look：看鏡頭的程度（-1 = 平常的安排）；eyeY、eyeP：指定看哪裡
    if (act) {
      const s = st.side ? -1 : 1, on = smooth(0, .8, at) * (1 - smooth(act.len - .9, act.len, at));                     // s：動的是哪一隻手（左 = 1）
      if (st.act === 'hip') { roll = 4 * s * on; }
      if (st.act === 'glance') { coil = -13 * s * on; roll = -9 * s * on; nod = 5 * on; eyeY = at < 1.2 ? -34 * s : 30 * s; eyeP = -6; }
      if (st.act === 'hair') { const k = smooth(.3, 1, at) * (1 - smooth(1.95, 2.3, at)); roll = (-13 * k + 9 * smooth(2.0, 2.4, at) * (1 - smooth(3, 3.8, at))) * s; coil = 8 * s * k - 7 * s * smooth(2.0, 2.4, at) * (1 - smooth(3, 3.8, at)); nod = 9 * k - 7 * smooth(2.0, 2.35, at) * (1 - smooth(2.7, 3.6, at)); arch = -4 * k; look = 0; eyeY = at < 1.9 ? 20 * s : -26 * s; eyeP = at < 1.9 ? -6 : 0; }
      if (st.act === 'kiss') { const pop = smooth(1.35, 1.75, at); hip = lerp(hip, lerp(s, -s, pop) * 1.25, on); nod = (9 * (1 - pop) - 5 * pop) * on; arch = (3 * (1 - pop) - 5 * pop) * on; coil = (-9 * (1 - pop) + 11 * pop) * -s * on; roll = (-6 + 14 * pop) * s * on; eyeY = 16 * s * (1 - pop) - 34 * s * pop; eyeP = -9 * (1 - pop); }
      if (st.act === 'call') { hip = lerp(hip, -s * (1.15 + .2 * Math.sin(at * 3)), on); coil = -8 * s * on; roll = (8 + 3 * Math.sin(at * 2.4)) * s * on; nod = 5 * on; eyeY = at < 1 ? 14 * s : -36 * s; eyeP = -4; }
      if (act.look) look = smooth(act.look[0], act.look[0] + .25, at) * (1 - smooth(act.look[1], act.look[1] + .3, at));
    }
    if (ph.cast) {                                                                                                       // 右手出招：先收（重心壓右胯、手收到左肩），出手時往上揚開、胯往左頂、胸口打開
      const w = smooth(.1, ph.hit - .3, ph.T), k = smooth(ph.hit - .22, ph.hit + .06, ph.T), off = ph.end ? smooth(ph.end - .55, ph.end, ph.T) : 0, on = Math.max(w, k) * (1 - off), slow = Math.sin(t * 1.7);
      hip = lerp(hip, lerp(-1.25, 1.35 + (ph.end ? 0 : .5 * slow - .35), k), on); turn *= 1 - on;
      coil = lerp(15, -13 + 5 * slow, k) * on; arch = lerp(6, -8 + 1.5 * slow, k) * on; nod = lerp(12, -6, k) * on; roll = lerp(-8, 7 + 3 * Math.sin(t * 1.1), k) * on; look = 0; eyeY = lerp(26, -16 + 12 * slow, k); eyeP = lerp(-8, 5, k); rate = 15;                 // 先看收在左肩的手，再看著手揚出去的方向
    }
    if (dead) { nod = -14; roll = 8; arch = -8; look = 0; eyeY = 0; }

    // ---- 視線：頭先轉、胸口跟上、骨盆最後 ----
    st.lookT -= dt; if (st.lookT <= 0) { st.look = st.look > .5 ? 0 : 1; st.lookT = st.look ? .9 + .5 * rand(st) : 7 + 6 * rand(st); }        // 沒做動作時，隔七到十三秒瞄鏡頭一眼
    const cam = SG.cam.position; let yaw = Math.atan2(cam.x - m.x, cam.z - m.z) - m.yaw; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)) / RAD;
    st.gT -= dt; if (st.gT <= 0) {                                                                                       // 換一個地方看：前面的路、旁邊、自己的手
      const r = rand(st), g = rand(st), sd = rand(st) < .5 ? -1 : 1; st.gT = 1.3 + 2.2 * rand(st);
      if (r < .45) { st.gy = sd * 14 * g; st.gp = -3 - 4 * rand(st); } else if (r < .8) { st.gy = sd * (28 + 26 * g); st.gp = 4 - 8 * rand(st); } else { st.gy = sd * (18 + 10 * g); st.gp = -13; }
    }
    const lk = look < 0 ? st.look : look; let gy = eyeY === null ? st.gy : eyeY, gp = eyeY === null ? st.gp : eyeP;
    const off = gy - yaw, clear = 24; if (Math.abs(off) < clear && !dead) gy = yaw + (off < 0 ? -1 : 1) * clear;           // 剛好朝著鏡頭：往旁邊讓開
    let want = lerp(clamp(gy, -70, 70), clamp(yaw, -95, 95), lk);
    let up = lerp(gp, clamp(Math.atan2(cam.y - m.y - 3.6 * m.size, Math.hypot(cam.x - m.x, cam.z - m.z)) / RAD, -10, 30) * .75, lk);
    if (m.portrait) { want = m.portrait.yaw / RAD * .6; up = 3; }                                                      // 拍頭像
    if (fresh) { st.th.x = want; st.tb = want; st.tp = want; st.el.x = up; }
    spring(st.el, up, 6, dt);
    spring(st.th, want, 6.5, dt); st.tb = follow(st.tb, st.th.x, 4, dt); st.tp = follow(st.tp, st.tb, 3.5, dt);

    // ---- 從骨盆往上傳 ----
    if (fresh) { st.S.x = hip; st.s.fill(hip); st.C.x = turn; st.c.fill(turn); }
    st.hit = follow(st.hit, 0, 7, dt); st.jolt = follow(st.jolt, st.hit, 20, dt); st.side2 = follow(st.side2, st.hitS, 8, dt);
    spring(st.S, hip, rate, dt); spring(st.C, turn, rate, dt); spring(st.arch, arch, rate, dt); spring(st.coil, coil, rate, dt); spring(st.nod, nod, 11, dt); spring(st.roll, roll, 8, dt);
    const s = st.s, c = st.c; s[0] = st.S.x; s[1] = follow(s[1], s[0], 16, dt); s[2] = follow(s[2], s[1], 13, dt); s[3] = follow(s[3], s[2], 11, dt);
    c[0] = st.C.x; c[1] = follow(c[1], c[0], 14, dt); c[2] = follow(c[2], c[1], 11, dt);
    const breath = Math.sin(t * 1.9 + m.seed * 4), jolt = st.jolt * (ph.cast ? .4 : 1) * (m.data.hitPower || 1) * 9, co = st.coil.x, ar = st.arch.x;
    const zB = -3 * s[0], zP = 17 * s[0], zS = -2.5 * s[1], zC = -21 * s[2] + jolt * .9 * st.side2;
    const yB = -1.5 * c[0] + .04 * st.tp, yP = -10 * c[0] + .08 * st.tp + .15 * co, yS = 4 * c[1] + .13 * st.tb + .3 * co, yC = 12.5 * c[2] + .17 * st.tb + .55 * co + jolt * 1.7 * st.side2;
    const xP = 4 + .2 * ar, xS = -3.5 + .35 * ar - .8 * c[0] * c[0], xC = -3 + .6 * ar - 1.1 * breath - jolt * 1.5;
    const zUp = zB + zP + zS + zC, yUp = yB + yP + yS + yC, xUp = xP + xS + xC;
    const yH = clamp(st.th.x - yUp, -62, 62), zH = -zUp * .82 - 1.6 * s[3] + st.roll.x, xH = -xUp * .55 + 5 - st.el.x + st.nod.x + Math.min(6, Math.abs(st.th.v) * .035) + jolt * 1.3;
    const L = live, add = (bone, x, y, z) => { const q = bone.quaternion; q0.copy(q).multiply(euler(q1, x * L, y * L, z * L)); q._x = q0._x; q._y = q0._y; q._z = q0._z; q._w = q0._w; };
    add(b.Base, 0, yB, zB); add(b.Pelvis, xP, yP, zP); add(b.Spine, xS, yS, zS); add(b.Chest, xC, yC, zC); add(b.Neck, xH * .4, yH * .42, zH * .45); add(b.Head, xH * .6, yH * .58, zH * .55);
    const p = b.Pelvis.position, r = rig.pelvis;                                                                         // 送胯：骨盆往承重的那邊移，換腳時往下沉一點
    p.x += (r.x + .23 * s[0] - r.x) * L - (p.x - r.x) * .7 * L; p.y -= .022 * (1 - s[0] * s[0] * .8) * L * walk; p.z += .02 * c[0] * L;

    // ---- 枝條：頭動，它慢半拍再盪回來 ----
    const hy = yUp + yH, hx = xUp + xH, hz = zUp + zH + 40 * (p.x - r.x);
    if (fresh) { st.hx.x = st.tx.x = hx; st.hy.x = st.ty.x = hy; st.hz.x = st.tz.x = hz; }
    const lx = clamp(sway(st.hx, hx, 8.5, .30, dt), -16, 16), ly = clamp(sway(st.hy, hy, 8, .28, dt), -20, 20), lz = clamp(sway(st.hz, hz, 8.5, .30, dt), -16, 16);
    const mx = clamp(sway(st.tx, st.hx.x, 7.5, .30, dt), -18, 18), my = clamp(sway(st.ty, st.hy.x, 7, .28, dt), -24, 24), mz = clamp(sway(st.tz, st.hz.x, 7.5, .30, dt), -18, 18);
    const K = live + (1 - live) * .4;
    HAIR.forEach((n, i) => { const g = b[n], tip = i > 2, air = Math.sin(t * (1.5 + .23 * i) + i * 2.1), q = g.quaternion, k = K * (i ? 1 : .6);
      q0.copy(q).multiply(tip ? euler(q1, .8 * mx * k + 2.2 * air, .8 * my * k, .8 * mz * k + 2.5 * air) : euler(q1, .6 * lx * k + 1.2 * air, .6 * ly * k, .6 * lz * k + 1.6 * air)); q._x = q0._x; q._y = q0._y; q._z = q0._z; q._w = q0._w; });

    // ---- 手臂 ----
    const armW = dead ? 1 - smooth(.35, 1.0, ph.die) : live; if (armW <= 0) return;
    let last = null;                                                                                                     // 軀幹各段現在的位置與朝向（模型座標）
    for (const n of SPINE) { const f = frames[n], o = b[n]; if (last) { f.p.copy(o.position).applyQuaternion(last.q).add(last.p); f.q.copy(last.q).multiply(o.quaternion); } else { f.p.copy(o.position); f.q.copy(o.quaternion); } last = f; }
    qC.copy(frames.Chest.q); qCi.copy(qC).invert();
    const F = { stride: walk, aim: (yaw - yUp) * RAD };
    for (let i = 0; i < 2; i++) {
      const side = rig.side[i], a = st.arm[i], sg = side.s; let om = 11, hr = 9;
      flip(qC, sg); flip(qCi, sg);                                                                                       // 右手：整個座標鏡射過去算
      if (sg < 0) mirror();
      if (ph.cast) {
        const h = ph.hit, e = ph.end || 1e9;
        if (i) { track(A, CASTR(h, e), ph.T, rig, side, st, m, F); if (ph.T > h - .3 && ph.T < h + .2) { om = 24; hr = 18; } else om = 14; }
        else track(A, CASTL(h, e), ph.T, rig, side, st, m, F);
        if (i && ph.T > h) { const k = smooth(h + .2, h + .6, ph.T); for (let j = 0; j < 4; j++) A.c[j] += k * 13 * (1 + Math.sin(t * 4.2 - j * .8)); A.p.y += k * .11 * Math.sin(t * 1.9); A.p.z += k * .13 * Math.sin(t * 1.9 - 1.2); A.p.x += k * .07 * Math.sin(t * 1.3); }
      } else if (dead) poseT(A, i === (m.seed < .5 ? 0 : 1) ? 'brow' : 'swing', rig, side, st, m, F);
      else if (act && i === st.side) {
        track(A, act.keys, at, rig, side, st, m, F);
        if (st.act === 'call') { const k = smooth(.9, 1.2, at) * (1 - smooth(2.9, 3.2, at)); for (let j = 0; j < 4; j++) A.c[j] += k * 58 * Math.pow(Math.max(0, Math.sin((at - 1) * 5.6 - (3 - j) * .55)), 1.5); A.p.z -= k * .06 * Math.max(0, Math.sin((at - 1) * 5.6 - .8)); }
        if (st.act === 'kiss' && at > 1.35 && at < 2.2) { om = 17; hr = 14; }
        if (st.act === 'hair' && at > 1.9 && at < 2.6) { om = 15; hr = 12; }
      } else if (act && act.other) { copyT(A, poseT(G, 'swing', rig, side, st, m, F)); const k = smooth(.1, 1, at) * (1 - smooth(act.len - 1, act.len, at)); if (k > 0) { mixT(A, poseT(B, act.other, rig, side, st, m, F), k); A.p.x += .16 * Math.sin(Math.PI * k); } }
      else swing(A, rig, side, st, F);
      if (sg < 0) mirror();
      A.up += 1.2 * breath + jolt; A.p.x += .02 * jolt; A.fan += jolt;
      if (fresh) { a.p.copy(A.p); a.v.set(0, 0, 0); a.q.copy(A.q); a.e.copy(A.e); for (let j = 0; j < 4; j++) a.c[j] = A.c[j]; a.fan = A.fan; a.up = A.up; a.on = A.on; a.tw = A.tw; }
      else {
        const e = Math.exp(-om * dt); for (const x of ['x', 'y', 'z']) { const d = a.p[x] - A.p[x], j = a.v[x] + om * d; a.p[x] = A.p[x] + (d + j * dt) * e; a.v[x] = (a.v[x] - om * j * dt) * e; }
        a.q.slerp(A.q, 1 - Math.exp(-hr * dt)); a.tw = follow(a.tw, A.tw, hr, dt); a.e.lerp(A.e, 1 - Math.exp(-10 * dt));
        for (let j = 0; j < 4; j++) a.c[j] = follow(a.c[j], A.c[j], 13 - 1.6 * j, dt); a.fan = follow(a.fan, A.fan, 9, dt); a.up = follow(a.up, A.up, 9, dt); a.on = follow(a.on, A.on, 9, dt);
      }
      flip(qC, sg); flip(qCi, sg);
      G.p.copy(a.p).lerp(A.p, a.on); G.q.copy(a.q).slerp(A.q, a.on); G.tw = lerp(a.tw, A.tw, a.on); G.e.copy(a.e).lerp(A.e, a.on); G.up = a.up; G.fan = a.fan; for (let j = 0; j < 4; j++) G.c[j] = a.c[j];
      solve(side, G, armW);
    }
  }
  const CR = new Map(), CL = new Map();
  function CASTR(h, e) { const k = h + '_' + e; if (!CR.has(k)) CR.set(k, [[0, 'swing'], [h - .45, 'gather', .16], [h - .24, 'gather'], [h + .02, 'cast', .05], [h + .28, 'cast'], [h + .8, 'hold', .04]].concat(e < 1e8 ? [[Math.max(h + .82, e - .5), 'hold'], [e + .15, 'swing', .16]] : [[1e9, 'hold']])); return CR.get(k); }
  function CASTL(h, e) { const k = h + '_' + e; if (!CL.has(k)) CL.set(k, [[0, 'swing'], [h - .55, 'hip', .16]].concat(e < 1e8 ? [[e - .45, 'hip'], [e + .15, 'swing', .16]] : [[1e9, 'hip']])); return CL.get(k); }

  return { attach, restore, save, init, layer, pace, hit, POSE, ACTS };
};
