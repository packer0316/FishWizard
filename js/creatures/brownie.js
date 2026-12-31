/* 布朗尼家精。頭與鬍鬚、含脖子的身體、麻布罩衫和燈籠各自獨立。
 * 動作全部即時算（不用模型裡附的動畫）：老守夜人，提著燈偷偷摸摸地穿過場地，怕被看到，又什麼都想看。
 *
 *   個性   brain：走 → 躡手躡腳 → 停下來聽 → 小碎步快跑，隨機接；看路、看兩旁、看玩家、回頭看背後、看旁邊的大怪。
 *          快慢用 lead 記帳，平均下來跟固定速度一樣快，不影響牠在場上多久
 *   腳     feet：每隻腳踩定在地上，該跨步才抬起來，落點用現在的速度預估；停下、轉彎會自己補一步。膝蓋由腳與骨盆反推（limb）
 *   身體   骨盆壓向踩地的那隻腳，脊椎、胸、頭一節慢一點跟上；頭不跟著身體晃，穩穩看著目標
 *   掛著的 燈籠是鐘擺；鬍子、兜帽、錢包、衣襬有慣性（dangle）
 *   長度單位是模型的公尺（身高約 1），臉朝 +z，提燈的手在 +x（骨頭名稱 _R） */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit, smooth = SG.smooth;
  const scale = .97, tau = 2 * Math.PI, { clamp, lerp } = SG;

  /* ==================== 骨架：先在這裡算好整隻的姿勢（模型座標），最後才寫進骨頭 ==================== */
  const V = (x, y, z) => new T.Vector3(x, y, z), Qt = () => new T.Quaternion();
  const J = {};                                             // 每塊骨頭：p 位置、q 朝向、l 相對上一節的旋轉、r 靜止時相對上一節的位置、up 上一節
  const JL = [];
  function build() {
    const glb = SG.assets.models.brownie;
    if (!glb) throw Error('缺少 assets/models/brownie/Brownie_v5.glb');
    def.model = glb.scene;
    if (JL.length) return;
    glb.scene.traverse(o => {
      if (!o.isBone) return;
      const j = J[o.name] = { name: o.name, p: V(0, 0, 0), q: Qt(), l: Qt(), r: o.position.clone(), up: J[o.parent.name] || null, at: o.position.clone() };
      if (j.up) j.at.add(j.up.at);                          // 靜止時在模型裡的位置
      JL.push(j);
    });
    for (const s of ['_L', '_R']) { J['Thigh' + s].ik = bend(J['Shin' + s].r, J['Foot' + s].r); J['UpperArm' + s].ik = bend(J['Forearm' + s].r, J['Hand' + s].r); }
  }
  const E = new T.Euler(), A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0), D = V(0, 0, 0), M = new T.Matrix4(), M2 = new T.Matrix4(), Q1 = Qt(), Q2 = Qt();
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  /* 這一節放好：位置跟著上一節，朝向 = 上一節 × l */
  function hang(j) { j.p.copy(j.r).applyQuaternion(j.up.q).add(j.up.p); j.q.multiplyQuaternions(j.up.q, j.l); return j; }
  function turn(name, x, y, z) { const j = J[name]; j.l.setFromEuler(E.set(x, y, z, 'YXZ')); return hang(j); }
  /* 直接指定朝向（模型座標） */
  function face(name, q) { const j = J[name]; j.p.copy(j.r).applyQuaternion(j.up.q).add(j.up.p); j.q.copy(q); j.l.copy(j.up.q).invert().multiply(q); return j; }

  /* 兩節的手或腳：a、b 是靜止時兩節的方向；彎的軸也從靜止姿勢來 */
  const frame = (m, d, h) => { D.crossVectors(d, h); return m.makeBasis(d, h, D); };
  function bend(a, b) {
    const la = a.length(), lb = b.length(), da = a.clone().divideScalar(la), db = b.clone().divideScalar(lb), h = da.clone().cross(db).normalize();
    return { la, lb, ra: Qt().setFromRotationMatrix(frame(M, da, h)).invert(), rb: Qt().setFromRotationMatrix(frame(M, db, h)).invert() };
  }
  /* 上臂（大腿）、前臂（小腿）轉到讓末端剛好在 to；pole = 手肘（膝蓋）往哪邊彎。
     手臂給 q0（胸口朝向）：pole 是手垂著時的方向，手舉到哪裡手肘就跟著轉過去，不會在某個角度突然翻面。soft = 快伸直時留多少餘地 */
  function limb(upper, lower, to, pole, soft, q0) {
    const u = J[upper], k = u.ik, w = J[lower];
    u.p.copy(u.r).applyQuaternion(u.up.q).add(u.up.p);
    A.subVectors(to, u.p); let len = A.length(); const far = k.la + k.lb - .002 - soft; A.normalize();
    if (len > far) len = far + soft * (1 - Math.exp(-(len - far) / soft)); len = Math.max(len, .13);
    if (q0) pole.applyQuaternion(q0).applyQuaternion(Q1.setFromUnitVectors(B.copy(DOWN).applyQuaternion(q0), A));
    B.copy(pole).addScaledVector(A, -pole.dot(A)).normalize();
    const c = (k.la * k.la + len * len - k.lb * k.lb) / (2 * k.la * len), s = Math.sqrt(Math.max(0, 1 - c * c));
    C.crossVectors(B, A).normalize();                       // 彎的軸
    const e = B.multiplyScalar(s).addScaledVector(A, c);    // 上臂的方向
    u.q.setFromRotationMatrix(frame(M, e, C)).multiply(k.ra); u.l.copy(u.up.q).invert().multiply(u.q);
    A.multiplyScalar(len).addScaledVector(e, -k.la).normalize();
    w.p.copy(w.r).applyQuaternion(u.q).add(u.p);
    w.q.setFromRotationMatrix(frame(M, A, C)).multiply(k.rb); w.l.copy(u.q).invert().multiply(w.q);
  }

  /* ==================== 彈簧 ==================== */
  let dt = 0, snap = true;                                  // 這一幀過了多久；snap = 剛出現，直接到位
  /* 數值追著目標走：hz 多快、z 阻尼（1 = 剛好停住，小於 1 會衝過頭再回來） */
  function ease(s, key, to, hz, z) {
    const o = s[key] || (s[key] = { x: to, v: 0 });
    if (snap) { o.x = to; o.v = 0; return to; }
    const w = tau * hz, a = w * w * dt;
    o.v = (o.v + a * (to - o.x)) / (1 + 2 * z * w * dt + a * dt);
    return o.x += o.v * dt;
  }
  function ease3(s, key, to, hz, z, out) { return out.set(ease(s, key + 'x', to.x, hz, z), ease(s, key + 'y', to.y, hz, z), ease(s, key + 'z', to.z, hz, z)); }

  /* 掛在骨頭上晃的東西：末端是一顆有慣性的球。dir = 靜止時往哪裡垂、sag = 多聽重力的話（9 = 完全垂直，燈籠）、max = 最多偏幾度（弧度） */
  const gp = V(0, 0, 0), gq = Qt(), gi = Qt(); let gs = 1;  // 整隻在世界裡的位置、朝向、大小
  const W1 = V(0, 0, 0), W2 = V(0, 0, 0), W3 = V(0, 0, 0);
  function dangle(s, name, dir, len, hz, z, sag, max, push) {
    const j = J[name], up = j.up, L = len * gs, o = s[name] || (s[name] = { x: V(0, 0, 0), v: V(0, 0, 0), p: V(0, 0, 0) });
    j.p.copy(j.r).applyQuaternion(up.q).add(up.p);
    W1.copy(j.p).multiplyScalar(gs).applyQuaternion(gq).add(gp);                        // 掛點
    W2.copy(dir).applyQuaternion(push || up.q).applyQuaternion(gq); W2.y -= sag; W2.normalize().multiplyScalar(L).add(W1);      // 停住時末端在哪
    if (snap) { o.x.copy(W2); o.v.set(0, 0, 0); }
    else if (dt > 0) {
      const w = tau * hz, a = w * w * dt, c = 2 * z * w, k = 1 / (1 + c * dt + a * dt);
      W3.subVectors(W1, o.p).multiplyScalar(c);             // 掛點自己的速度：跟著走的部分不算甩
      o.v.addScaledVector(W2.sub(o.x), a).add(W3).multiplyScalar(k);
      o.x.addScaledVector(o.v, dt);
      W3.subVectors(o.x, W1).normalize().multiplyScalar(L).add(W1); o.v.addScaledVector(W3.sub(o.x), .5 / dt); o.x.add(W3);     // 長度不變
    }
    o.p.copy(W1);
    W3.subVectors(o.x, W1).applyQuaternion(gi).applyQuaternion(Q1.copy(up.q).invert()).normalize();
    j.l.setFromUnitVectors(dir, W3);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(j.l.w))); if (ang > max) j.l.slerp(Q1.set(0, 0, 0, 1), 1 - max / ang);
    j.q.multiplyQuaternions(up.q, j.l); return j;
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
    lantern(inst);
    return inst;
  }

  /* ==================== 個性：現在想做什麼、看哪裡 ==================== */
  /*         前進快慢  蹲低   前傾   踮腳  抬腳高  提燈的手               空著的手 */
  const MODE = {
    walk:   { k: 1.0,  low: .034, lean: .05, tip: .25, lift: .058, lamp: V(.212, .485, .185), hand: V(-.215, .455, .080) },
    sneak:  { k: .68,  low: .064, lean: .15, tip: 1,   lift: .078, lamp: V(.182, .590, .262), hand: V(-.128, .560, .165) },
    scurry: { k: 1.72, low: .044, lean: .20, tip: .05, lift: .062, lamp: V(.236, .520, .165), hand: V(-.200, .525, .105) },
    halt:   { k: 0,    low: .020, lean: .02, tip: 0,   lift: .050, lamp: V(.196, .575, .235), hand: V(-.112, .500, .150) }
  };
  const HOME = [V(-.076, 0, .084), V(.076, 0, .084)];       // 站著時兩隻腳前掌的位置
  function fresh(m) {
    let r = Math.floor(m.seed * 233280) + 1;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    return { rnd, t: m.t, s: {}, mode: 'walk', left: .6 + rnd(), lead: 0, pace: 1, brisk: .92 + .16 * rnd(), timid: rnd(),
      look: { yaw: 0, pitch: 0, roll: 0, y0: 0, p0: 0, r0: 0, y1: 0, p1: 0, r1: 0, t: 1, dur: .3, left: .4 }, x: 0, z: 0, vx: 0, vz: 0, breath: rnd() * tau, tired: 0,
      feet: [0, 1].map(i => ({ x: 0, z: 0, h: 0, u: -1, x0: 0, z0: 0, h0: 0, dur: .3, pitch: 0, high: 1, wide: 0, far: 1 })), next: rnd() < .5 ? 0 : 1, both: 0, stand: 0, act: 0, idle: 0, twitch: 0, tw: 0 };
  }
  function mode(b, name, sec) { b.mode = name; b.left = sec; b.age = 0; }

  function brain(m, b) {
    const r = b.rnd, free = !m.act && !m.show && !m.road && !m.data.pin && !m.showcase && m.u > .07 && m.u < .93;
    b.age = (b.age || 0) + dt; b.left -= dt;
    if (m.act) { b.mode = 'halt'; b.left = 0; }
    else if (!free) { if (b.mode !== 'walk' && b.mode !== 'scurry' || b.left < 0) mode(b, 'walk', .5); }
    else if (b.left <= 0 || b.mode === 'scurry' && b.lead > .5) {
      if (b.lead < -.75) mode(b, 'scurry', 3);               // 落後了：小跑追回來
      else {
        const q = r();
        if (b.mode !== 'halt' && q < .30) { mode(b, 'halt', .75 + .8 * r()); b.idle = r(); b.look.left = Math.min(b.look.left, .12); }
        else if (b.mode !== 'sneak' && q < .74) mode(b, 'sneak', 1.6 + 1.6 * r());
        else mode(b, 'walk', 1 + 1.4 * r());
      }
    }
    if (free && m.t - m.data.hitAt < .05 && b.mode !== 'scurry') mode(b, 'scurry', .9);       // 被打到：嚇得快跑

    // 看哪裡：頭先到，身體慢慢跟
    const L = b.look; L.left -= dt; L.t = Math.min(1, L.t + dt / L.dur);
    if (b.act && !m.act) { L.yaw = L.y0 = L.y1 = 0; L.pitch = L.p0 = L.p1 = .02; L.t = 1; L.left = .15 + .3 * r(); }                          // 舉完燈，從正前方接著看
    if (L.left <= 0 && !m.act) {
      const q = r(), side = r() < .5 ? -1 : 1, cam = SG.cam.position, hurt = m.t - m.data.hitAt < 2;
      let y = .12 * side * r(), p = .10, roll = 0, stay = .7 + 1.1 * r(), big = null, bd = 60;
      if (!m.showcase) for (const o of SG.game.monsters) if (o.active && o !== m && o.size * (o.C.height || 1) > 3.2) { const d2 = (o.x - m.x) ** 2 + (o.z - m.z) ** 2; if (d2 < bd) { bd = d2; big = o; } }
      const to = (x, yy, z) => { y = wrap(Math.atan2(x - m.x, z - m.z) - m.yaw); p = -Math.atan2(yy - m.y - .8 * m.size, Math.hypot(x - m.x, z - m.z)); };
      b.fear = 0;
      if (hurt || q < .20) { to(cam.x, cam.y - 1.2, cam.z); roll = .10 * side; stay = hurt ? 1.3 : .8 + .7 * r(); }                          // 瞪玩家一眼
      else if (big && q < .20 + .45 * (.4 + b.timid)) { to(big.x, big.y + .7 * big.size * (big.C.height || 1), big.z); b.fear = 1; stay = .9; }  // 旁邊那隻好大
      else if (b.mode === 'halt' ? q < .62 : q < .36) { y = side * (1.15 + .5 * r()); p = .02; roll = -.14 * side * r(); stay = .55 + .5 * r(); }                        // 回頭看背後
      else if (b.mode !== 'scurry' && q < .82) { y = side * (.35 + .5 * r()); p = -.06 + .24 * r(); roll = -side * .12 * r(); }               // 看兩旁
      else if (b.mode === 'sneak') { y = .30; p = .30; stay = .5; }                                                                          // 看一下燈、看腳邊
      y = clamp(y, -1.75, 1.75); p = clamp(p, -.45, .40);
      aim(L, y, p, roll); L.left = L.dur + stay * (b.mode === 'scurry' ? .6 : 1);
    }
    const u = L.t, k = 1 - Math.pow(1 - u, 3) * (1 + 2.2 * u);                       // 起頭快、收尾輕
    const span = Math.min(1.2, Math.abs(L.y1 - L.y0)), dip = Math.sin(Math.PI * Math.min(1, u * 1.15)) * span * .16;      // 轉頭時下巴劃一道弧，不是平平地轉
    L.yaw = lerp(L.y0, L.y1, k); L.pitch = lerp(L.p0, L.p1, k) + Math.max(0, dip); L.roll = lerp(L.r0, L.r1, k) - Math.max(0, dip) * .5 * Math.sign(L.y1 - L.y0);
    // 耳朵、鬍子偶爾抽一下
    if ((b.tw -= dt) < 0) { b.tw = .8 + 2.6 * r(); b.twitch = 1; }
    b.twitch *= Math.exp(-9 * dt);
  }
  function aim(L, y, p, r) { L.y0 = L.yaw; L.p0 = L.pitch; L.r0 = L.roll; L.y1 = y; L.p1 = p; L.r1 = r; L.t = 0; L.dur = .16 + .24 * Math.min(1.6, Math.abs(y - L.yaw) + Math.abs(p - L.pitch)); }

  /* 每一步走多快由個性決定，lead 記著比固定速度多走、少走了幾秒，之後補回來 */
  function advance(m, step) {
    const b = m.data.b;
    if (!b || m.road || m.show) return m.du * step;
    b.lead += (b.pace - 1) * step;
    return m.du * step * b.pace;
  }

  /* ==================== 腳 ==================== */
  /* 走在路線上（樓梯）：身體前方 d 公尺的地面多高 */
  function ground(m, d) {
    const r = m.route; if (!r || m.s < 0) return m.gy || 0;
    const f = clamp((m.s + d) / r.len, 0, 1) * (r.n - 1), i = Math.min(r.n - 2, f | 0); return lerp(r.y[i], r.y[i + 1], f - i);
  }
  function feet(m, b, P) {
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw), v = Math.hypot(b.vx, b.vz), F = b.feet, going = v > .10;
    const home = (i, out) => { const h = HOME[i], x = h.x * (1 + P.wide) + F[i].wide, z = h.z + (i ? -1 : 1) * P.split; return out.set(b.x + (x * c + z * s) * gs, 0, b.z + (z * c - x * s) * gs); };
    if (snap || P.air > .5) for (let i = 0; i < 2; i++) { const f = F[i]; home(i, A); f.x = A.x; f.z = A.z; f.h = m.yaw; f.u = -1; f.pitch = 0; }
    const stride = .25 + .35 * v, beat = Math.max(.95, v / stride) * b.brisk, sw = lerp(.43, .52, smooth(.6, 1.0, v));      // 一個循環跨多遠、一秒幾個循環、抬腳佔多少
    const start = (i, dur) => { const f = F[i], r = b.rnd; f.u = 0; f.x0 = f.x; f.z0 = f.z; f.h0 = f.h; f.p0 = f.pitch; f.dur = dur * (.95 + .1 * r()); f.high = .82 + .4 * r(); f.wide = .016 * (r() - .5); f.far = .93 + .14 * r(); b.next = 1 - i; b.both = 0; };
    const air = F[0].u >= 0 || F[1].u >= 0;
    if (!air && !P.dead) {
      b.both += dt;
      if (going) {
        if (b.stand > .1) { const a = F.map(f => (f.x - b.x) * b.vx + (f.z - b.z) * b.vz); b.next = a[0] < a[1] ? 0 : 1; b.both = 9; }      // 從站著起步：後面那隻腳先跨
        if (b.both >= Math.max(0, .5 - sw) / beat) start(b.next, sw / beat);
      } else {                                              // 站著：離該站的地方太遠、或身體轉了，就補一步
        let far = 0, w = -1;
        for (let i = 0; i < 2; i++) { home(i, A); const e = Math.hypot(F[i].x - A.x, F[i].z - A.z) / gs + .12 * Math.abs(wrap(m.yaw - F[i].h)); if (e > far) { far = e; w = i; } }
        if (far > .055 && b.both > .10) start(w, .27);
      }
    }
    b.stand = going ? 0 : b.stand + dt;
    for (let i = 0; i < 2; i++) {
      const f = F[i]; let want = 0;
      if (f.u >= 0) {
        f.u = Math.min(1, f.u + dt / f.dur);
        const u = f.u, ahead = (1 - u) * f.dur + (going ? .5 * (1 - sw) / beat * f.far : 0);
        home(i, A); A.x += b.vx * gs * ahead; A.z += b.vz * gs * ahead;
        const k = u * u * (3 - 2 * u), w = 1 - Math.pow(1 - u, 1.3), e = w * w * (3 - 2 * w);    // 先甩出去，快落地時放慢，輕輕踩下
        f.x = lerp(f.x0, A.x, e); f.z = lerp(f.z0, A.z, e); f.h = f.h0 + wrap(m.yaw + (i ? .13 : -.13) - f.h0) * k;
        f.y = P.lift * f.high * Math.pow(Math.sin(Math.PI * Math.pow(u, lerp(.80, 1.1, P.tip))), 1.7);
        want = lerp(f.p0, going ? .80 : .38, smooth(0, .2, u)) * (1 - smooth(.2, .64, u)) + lerp(-.26, .42, P.tip) * smooth(.45, .85, u) * (going ? 1 : .4);
        if (f.u >= 1) { f.u = -1; f.y = 0; f.since = 0; }
      } else {
        f.y = 0; f.since = (f.since || 0) + dt;
        const back = ((b.x - f.x) * s + (b.z - f.z) * c) / gs + HOME[i].z;                       // 身體已經走到這隻腳前面多遠：腳跟慢慢離地
        want = going ? .75 * smooth(.02, .20, back) : P.heel[i];
        if (P.tip > .5 && f.since < .12) want = Math.max(want, .30 * P.tip);
        if (P.dead) want = 1.15 * P.dead;
      }
      f.pitch = ease(b.s, 'fp' + i, want, 8, 1);
      f.on = f.u < 0 ? 1 : 1 - smooth(0, .3, f.u) * (1 - smooth(.8, 1, f.u));                    // 這隻腳承多少重量
      // 踩定的位置換回身體座標
      const dx = (f.x - b.x) / gs, dz = (f.z - b.z) / gs;
      f.lx = dx * c - dz * s; f.lz = dx * s + dz * c - .13 * P.dead; f.lh = wrap(f.h - m.yaw); f.ly = f.y + (m.route ? clamp((ground(m, f.lz * gs) - m.gy) / gs, -.12, .30) : 0);      // 樓梯上兩隻腳各踩各的那一階
      const q = f.pitch, cq = Math.cos(q), sq = Math.sin(q), th = J.Toes_L.at.y, ay = q > 0 ? th + (.061 - th) * cq + .097 * sq : .061 * cq - .030 * sq, az = q > 0 ? (.061 - th) * sq - .097 * cq : -.127 + .061 * sq + .030 * cq;      // 踮腳繞腳趾的關節、翹腳尖繞腳跟
      (f.ankle || (f.ankle = V(0, 0, 0))).set(f.lx + az * Math.sin(f.lh), f.ly + ay, f.lz + az * Math.cos(f.lh));
    }
  }

  /* ==================== 整隻的姿勢 ==================== */
  const P = { lift: .06, tip: 0, wide: 0, split: 0, heel: [0, 0], dead: 0, air: 0 }, H = V(0, 0, 0), G1 = V(0, 0, 0), POLE = V(0, 0, 0), UPQ = Qt(), HEAD = Qt(), Ident = Qt();
  const DOWN = V(0, -1, 0), BEARD = V(0, -.75, .66).normalize(), BACK = V(0, -.98, -.19).normalize(), LOCK = V(0, .9, .43).normalize(), EAR = [V(-1, .15, -.2).normalize(), V(1, .15, -.2).normalize()];
  const back = (a, s) => { const u = clamp(a, 0, 1) - 1; return 1 + (s + 1) * u * u * u + s * u * u; };      // 衝過頭一點再回來

  function pose(inst, m) {
    const d = m.data, b = d.b || (d.b = fresh(m)), S = b.s, g = inst.group;
    snap = b.t === undefined || !b.on; dt = snap ? 0 : clamp(m.t - b.t, 0, .05); b.t = m.t;
    gq.copy(g.quaternion); gi.copy(gq).invert(); gs = m.size * scale;
    if (!snap && Math.hypot(m.x - b.px, m.z - b.pz) > 1.5) snap = true;                           // 被表演搬走：重新站好
    // 走了多遠、多快（一秒幾個身長）
    let nx = m.x, nz = m.z;
    if (m.showcase && !SG.qs.has('still') && !m.act) b.tread = (b.tread || 0) + 1.15 * dt;       // 展示模式原地走：地面往後退
    if (b.tread) { nx += Math.sin(m.yaw) * b.tread; nz += Math.cos(m.yaw) * b.tread; }
    gp.set(m.x, m.y, m.z);
    if (snap) { b.vx = b.vz = 0; b.acc = 0; }
    else if (dt > 0) {
      const vx = (nx - b.x) / dt / gs, vz = (nz - b.z) / dt / gs, k = 1 - Math.exp(-14 * dt), was = Math.hypot(b.vx, b.vz);
      b.vx += (vx - b.vx) * k; b.vz += (vz - b.vz) * k;
      const now = Math.hypot(b.vx, b.vz); b.acc = lerp(b.acc, clamp((now - was) / dt, -3, 3), 1 - Math.exp(-10 * dt));
    }
    b.x = nx; b.z = nz; b.px = m.x; b.pz = m.z; b.on = true;
    if (S.gy && Math.abs(S.gy.x * gs - m.gy) > 1) S.gy.x = m.gy / gs;
    const step = m.route ? clamp(ease(S, 'gy', m.gy / gs, 3.5, .9) - m.gy / gs, -.08, .12) : 0;                                                    // 下樓梯時身體不要一階一階地頓
    const v = Math.hypot(b.vx, b.vz), t = m.t, k = m.dieK;
    brain(m, b);
    /* 倒下（一共 1.6 秒，前 0.8 秒看得到）：挨一下 → 膝蓋一軟跪下 → 把燈放穩，整個人蜷過去護著燈火 */
    const ds = k * def.dieDur, jolt = smooth(0, .05, ds) * (1 - smooth(.12, .30, ds)), drop = smooth(.07, .36, ds), fold = smooth(.24, .62, ds);
    // 被表演舉到半空：手腳亂踢；pin.still = 癱軟了多少
    const up0 = d.pin ? smooth(0, .3, d.pin.k) : smooth(.10, .45, m.lift || 0), air = ease(S, 'air', up0, 4, 1), limp = d.pin ? d.pin.still || 0 : 0, kick = air * (1 - limp) * (k > 0 ? 1 - drop : 1);
    const O = MODE[b.mode], ht = t - d.hitAt, hurt = k > 0 ? 0 : smooth(0, .05, ht) * (1 - smooth(.30, .75, ht));
    b.pace = ease(S, 'pace', m.act ? 1 : O.k, b.mode === 'halt' ? 2.2 : 1.5, 1);
    b.tired = clamp(b.tired + dt * (v > .8 ? .5 : -.25), 0, 1);

    /* ---- 舉燈：察覺 → 蓄力 → 舉起 → 照一邊、照另一邊、湊近看 → 哼一聲放下 ---- */
    const a = m.act ? m.actT : 0, on = m.act ? 1 : 0;
    if (on && !b.act) { b.act = b.rnd() < .5 ? -1 : 1; aim(b.look, wrap(Math.atan2(SG.cam.position.x - m.x, SG.cam.position.z - m.z) - m.yaw) * .5 + .3 * b.act, -.04, 0); }
    if (!on) b.act = 0;
    const side = b.act, notice = on * smooth(0, .035, a) * (1 - smooth(.11, .17, a)), load = on * smooth(.07, .13, a) * (1 - smooth(.14, .20, a));
    const up = on * (a < .5 ? back((a - .13) / .16, 1.1) : 1 - smooth(.80, .93, a)), peer = on * smooth(.55, .64, a) * (1 - smooth(.75, .81, a));
    const sweep = side * (smooth(.20, .33, a) * .62 - smooth(.44, .58, a) * 1.30 + smooth(.74, .84, a) * .68), grumble = on * smooth(.82, .86, a) * (1 - smooth(.95, 1, a));
    const hold = up * smooth(.3, .7, a);

    /* ---- 骨盆：壓在踩地的那隻腳上 ---- */
    const fear = ease(S, 'fear', b.fear && !on ? 1 : 0, 2, 1), F = b.feet;
    P.lift = ease(S, 'lift', O.lift, 3, 1); P.tip = clamp(ease(S, 'tip', O.tip, 3, 1), 0, 1); P.wide = .25 * peer + .2 * hurt;
    P.split = ease(S, 'split', on ? -.055 * (side || 1) : b.mode === 'halt' ? .045 * (b.idle < .5 ? 1 : -1) : 0, 3, 1);
    const lean2 = on ? clamp(sweep * 1.2, -1, 1) : (b.idle < .5 ? .9 : -.9) * Math.cos(2.3 * Math.min(1.4, b.age || 0));      // 站著時重心在哪隻腳（+ = 提燈那邊），站一下就換腳
    P.heel[0] = on ? .35 * Math.max(0, lean2) + .22 * peer : .10 * Math.max(0, lean2); P.heel[1] = on ? .35 * Math.max(0, -lean2) + .22 * peer : .10 * Math.max(0, -lean2);
    P.dead = drop; P.air = air;
    feet(m, b, P);
    const w0 = F[0].on, w1 = F[1].on, walk = smooth(.08, .3, v), spread = F[1].lz - F[0].lz;
    const both = w0 * w1, rest = both * (1 - walk), px = (F[0].lx + F[1].lx) / 2 + (w1 - w0) * .034 + rest * lean2 * .030;
    const reach = Math.max(w0 * Math.abs(F[0].lz - .06), w1 * Math.abs(F[1].lz - .06));
    const low = ease(S, 'low', O.low + .035 * fear + .03 * load - .018 * notice - .020 * peer + .05 * hurt + .012 * b.tired * (1 - walk), 3.2, .6) + .185 * drop + .030 * fold;
    const bounce = walk * smooth(.7, 1.1, v) * .012 * (1 - 2 * both);
    H.set(ease(S, 'px', px * (1 - air), 3.6, .75), lerp(ease(S, 'py', -low - (k > 0 ? 0 : 1.05 * reach * reach) + bounce, 6.5, .7), 0, air) + step, .135 * drop - .03 * fold - .05 * jolt + ease(S, 'pz', .012 * v + .030 * peer - .035 * hurt - .012 * load + rest * ((F[0].lz + F[1].lz) / 2 - .084), 3, .7));
    const lean = ease(S, 'lean', O.lean * lerp(.45, 1, walk) + .07 * b.acc + .06 * load - .05 * notice + .10 * peer - .26 * hurt - .05 * up * (1 - peer) - .30 * m.kick - .25 * air, 2.4, .55) - .30 * jolt + .10 * drop + .42 * fold;
    const veer = ease(S, 'veer', clamp(wrap(Math.atan2(b.vx, b.vz) - m.yaw) * walk, -.6, .6), 2, .8);
    const hipY = ease(S, 'hipY', -.72 * spread * walk + sweep * .22, 6, .8), hipR = ease(S, 'hipR', walk * (w1 - w0) * .075 + (1 - walk) * lean2 * .045, 4.5, .7);
    const root = J.Root, pel = J.Pelvis;
    root.p.set(0, 0, 0); root.q.set(0, 0, 0, 1); root.l.copy(root.q);
    pel.l.setFromEuler(E.set(lean * .45, hipY, hipR, 'YXZ')); pel.q.copy(pel.l); pel.p.copy(pel.r).add(H);
    // 腿搆不到就再蹲低一點
    let dip = 0;
    if (air < .5) for (let i = 0; i < 2; i++) { const f = F[i], th = J[i ? 'Thigh_R' : 'Thigh_L']; A.copy(th.r).applyQuaternion(pel.q).add(pel.p); const flat = (A.x - f.ankle.x) ** 2 + (A.z - f.ankle.z) ** 2, max = Math.sqrt(Math.max(.01, .405 * .405 - flat)) + f.ankle.y, e = A.y - max; dip = Math.max(dip, e > -.03 ? .5 * (e + Math.sqrt(e * e + .0004)) : 0); }
    pel.p.y -= ease(S, 'dip', dip, 9, 1);

    /* ---- 脊椎一節一節慢慢跟上，肩膀跟骨盆反著轉 ---- */
    const L = b.look; b.breath += dt * lerp(1.9, 6.2, b.tired); const br = Math.sin(b.breath) * lerp(.016, .045, b.tired);
    const gaze = on ? sweep * 1.15 + (1 - smooth(.10, .2, a)) * L.yaw * (1 - up) + Math.sin(a * 125) * .10 * grumble : L.yaw;
    const curl = .30 * fold - .22 * jolt;
    const twist = ease(S, 'twist', clamp(gaze, -1.6, 1.6), 1.9, .75);                               // 身體跟著頭轉，慢半拍
    const cy = ease(S, 'cy', .95 * spread * walk, 5, .7), cr = ease(S, 'cr', -hipR * 1.2, 4, .7);
    turn('Spine', ease(S, 'sx', lean * .30 + .5 * br, 3.4, .6) + curl, cy * .4 - hipY * .5 + twist * .13, cr * .5 - veer * .10);
    turn('Chest', ease(S, 'cx', lean * .40 + .05 * O.low * 10 * walk - br + .05 * grumble, 2.8, .55) + curl, cy * .6 - hipY * .5 + twist * .20, cr * .6 - veer * .10);

    /* ---- 頭：看著目標，不跟著身體晃 ---- */
    const hy = clamp(gaze, -1.7, 1.7), hp = (on ? lerp(L.pitch, .02 + .10 * peer - .04 * notice, smooth(.1, .3, a)) + .10 * grumble : L.pitch) + .02 * Math.sin(t * 1.7 + 6 * m.seed) - .30 * hurt * (1 - smooth(.08, .3, ht)) + .16 * hurt - .35 * jolt + .85 * fold;
    const hr = (on ? -.16 * side * smooth(.36, .42, a) * (1 - smooth(.46, .52, a)) + .20 * side * peer : L.roll) + .02 * Math.sin(t * 1.1 + 9 * m.seed);
    G1.copy(DOWN).applyQuaternion(gi);                      // 重力的方向（整隻被翻過來時不是朝下）
    const j2 = J.Chest; let cyaw = 2 * Math.atan2(j2.q.y, j2.q.w), rel = clamp(wrap(hy - cyaw), -1.08, 1.08);                                        // 脖子轉得到的範圍
    if (k > 0) rel *= 1 - drop;
    HEAD.setFromEuler(E.set(ease(S, 'hx', hp, 5, .75) * (1 - limp) + .75 * limp * G1.z, cyaw + ease(S, 'hy', rel, 7, .85), ease(S, 'hz', hr, 4, .7), 'YXZ'));
    HEAD.slerp(j2.q, .12);
    face('Neck', Q2.copy(j2.q).slerp(HEAD, .45)); J.Neck.p.addScaledVector(A.set(Math.sin(hy), 0, Math.cos(hy)), .018 * peer);
    face('Head', HEAD);

    /* ---- 腿 ---- */
    for (let i = 0; i < 2; i++) {
      const f = F[i], n = i ? '_R' : '_L';
      if (air > 0) {                                        // 腳懸著：往下垂，亂踢
        const th = J['Thigh' + n], w = t * 12 + i * 2.6; A.copy(th.r).applyQuaternion(pel.q).add(pel.p); B.set(0, -1, 0).applyQuaternion(gi).lerp(DOWN, .4).normalize();
        A.addScaledVector(B, .345 - .06 * kick * Math.max(0, Math.sin(w))); A.z += .13 * kick * Math.sin(w) + .03; A.x += .03 * kick * Math.cos(w * .7);
        f.ankle.lerp(A, air); f.pitch = lerp(f.pitch, .55, air); f.lh *= 1 - air;
      }
      POLE.set((i ? .16 : -.16) + Math.sin(f.lh) * .8, .15, 1);
      limb('Thigh' + n, 'Shin' + n, f.ankle, POLE, .008);
      const foot = J['Foot' + n]; foot.p.copy(f.ankle); Q1.setFromEuler(E.set(f.pitch, f.lh, 0, 'YXZ')); foot.q.copy(Q1); foot.l.copy(foot.up.q).invert().multiply(Q1);
      turn('Toes' + n, f.pitch > 0 ? -f.pitch * (f.u < 0 ? 1 : 1 - .65 * smooth(0, .3, f.u) * (1 - smooth(.7, 1, f.u))) : .15 * f.pitch, 0, 0);
    }

    /* ---- 提燈的手 ---- */
    const chest = J.Chest, follow = (p, k) => A.copy(p).sub(chest.at).applyQuaternion(chest.q).add(chest.p).lerp(p, 1 - k);                          // 手跟著胸口走
    ease3(S, 'lp', O.lamp, 2.2, 1, G1); G1.z += -.10 * spread * walk; G1.y += .006 * Math.sin(b.breath);
    if (on) {
      const y = sweep * .55, x = .165, z = .215 + .035 * peer, h = .885 - .05 * peer - .012 * hold * Math.sin(t * 2.1);
      B.set(x * Math.cos(y) + z * Math.sin(y), h, z * Math.cos(y) - x * Math.sin(y)); if (B.x < .10) B.x = lerp(B.x, .10, .6);
      G1.x += .05 * Math.sin(Math.PI * clamp(up, 0, 1)); G1.z -= .06 * load; G1.y -= .05 * load; G1.lerp(B, up);
      G1.x += .0035 * hold * Math.sin(t * 43); G1.y += .0035 * hold * Math.sin(t * 37 + 1);                                                          // 手舉久了會抖
    }
    G1.x += .05 * hurt; G1.y += .10 * hurt; G1.z += .02 * hurt;
    if (kick > 0) { G1.x += .05 * kick; G1.y += kick * (.16 + .06 * Math.sin(t * 9)); G1.z -= .04 * kick; }
    if (k > 0) { G1.x += .06 * jolt; G1.y += .10 * jolt; }
    ease3(S, 'ra', follow(G1, lerp(.85, .6, up)), lerp(3.6, 5, up), .68, H);
    if (limp > 0) H.lerp(B.copy(J.UpperArm_R.r).applyQuaternion(chest.q).add(chest.p).addScaledVector(A.copy(DOWN).applyQuaternion(gi), .29), limp);
    if (k > 0) H.lerp(B.set(.085, .305, pel.p.z + .270), smooth(.16, .46, ds));                                                                     // 燈放到地上
    limb('UpperArm_R', 'Forearm_R', H, POLE.set(lerp(.55, .75, up), 0, -1), .02, chest.q);
    Q1.setFromEuler(E.set(ease(S, 'hv', clamp(S.ray.v * .28, -.5, .5), 6, .9) + .10 * up, ease(S, 'hq', twist * .3 + sweep * .4 - .25 * up, 4, .8), 0, 'YXZ')); Q2.copy(J.Forearm_R.q).slerp(Q1, .78);
    const hand = J.Hand_R; hand.p.copy(hand.r).applyQuaternion(hand.up.q).add(hand.up.p); hand.q.copy(Q2); hand.l.copy(hand.up.q).invert().multiply(Q2);

    /* ---- 空著的手：走路時擺動；躡手躡腳時縮在胸前；停下來護著錢包 ---- */
    ease3(S, 'hd', O.hand, 2.2, 1, G1); const sw = ease(S, 'sw', walk * (b.mode === 'sneak' ? .12 : b.mode === 'scurry' ? .34 : .40), 3, 1);
    G1.z += sw * spread; G1.y += .35 * Math.abs(sw * spread);
    if (on) { B.set(-.150, .560 + .03 * peer, .150); G1.lerp(B, up); G1.x -= .06 * notice; G1.y += .06 * notice; }
    if (hurt) { B.set(-.05, .800, .245); G1.lerp(B, hurt); }                                                                                       // 被打：舉手擋臉
    if (kick > 0) { B.set(-.25 - .03 * Math.sin(t * 8), .80 + .10 * Math.sin(t * 13), .08 + .08 * Math.cos(t * 13)); G1.lerp(B, kick); }
    if (jolt > 0) { B.set(-.10, .640, .165); G1.lerp(B, jolt); }                                                                                    // 捂著胸口
    ease3(S, 'la', follow(G1, .85), lerp(3.2, 6, hurt), .66, H);
    if (limp > 0) H.lerp(B.copy(J.UpperArm_L.r).applyQuaternion(chest.q).add(chest.p).addScaledVector(A.copy(DOWN).applyQuaternion(gi), .29), limp);
    if (k > 0) H.lerp(B.set(-.005, .270, pel.p.z + .290), smooth(.22, .55, ds));                                                                    // 另一隻手護住燈
    limb('UpperArm_L', 'Forearm_L', H, POLE.set(-.35, 0, -1), .02, chest.q);
    const paw = ease(S, 'paw', (b.mode === 'sneak' || on ? .75 : b.mode === 'halt' ? .45 : .1) + .2 * hurt, 3, .8), fid = Math.sin(t * 5.3 + 3 * m.seed) * Math.max(0, Math.sin(t * .9 + 5 * m.seed));
    turn('Hand_L', paw * .55 - ease(S, 'pv', clamp(S.lay.v * .25, -.4, .4), 6, .9), 0, -.15 * paw); turn('Fingers_L', .35 * paw + .12 * fid, 0, .10 * fid);

    hanging(inst, m, b, S, walk, fear, notice, hurt, F);
    for (const j of JL) inst.bones[j.name].quaternion.copy(j.l);
    inst.bones.Pelvis.position.copy(pel.p); inst.bones.Neck.position.copy(J.Neck.r).addScaledVector(A.set(0, 0, 1), .018 * peer);
  }

  /* ==================== 掛著的東西 ==================== */
  function hanging(inst, m, b, S, walk, fear, notice, hurt, F) {
    const t = m.t, lamp = dangle(S, 'Lamp', DOWN, .20, .92, .30, 9, .85);
    // 火苗：往晃動的反方向倒，忽高忽低
    const o = S.Lamp, fl = J.Flame; W1.copy(o.v).sub(W2.set(b.vx, 0, b.vz).multiplyScalar(gs)).applyQuaternion(gi).multiplyScalar(.10 / gs);
    fl.l.setFromEuler(E.set(-clamp(W1.z, -.4, .4), 0, clamp(W1.x, -.4, .4), 'YXZ')); hang(fl);
    inst.bones.Flame.scale.set(1, .97 + .07 * Math.sin(t * 12.7 + 17 * m.seed) + .05 * Math.sin(t * 29.1), 1);
    dangle(S, 'Beard', BEARD, .07, 3.2, .28, .15, .32); dangle(S, 'Forelock', LOCK, .10, 4.5, .35, 0, .055);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; Q2.setFromEuler(E.set(0, s * (-.22 * fear + .10 * notice), s * (.20 * notice - .25 * fear - .12 * hurt + .22 * b.twitch * (i === (b.idle < .5 ? 0 : 1) ? 1 : .2)), 'YXZ')).premultiply(J.Head.q); dangle(S, i ? 'Ear_R' : 'Ear_L', EAR[i], .09, 5, .3, .05, .45, Q2); }
    dangle(S, 'Hood1', BACK, .09, 2.6, .3, .1, .22); dangle(S, 'Hood2', DOWN, .10, 2.2, .25, .3, .45);
    dangle(S, 'Purse', DOWN, .09, 2.3, .22, 1.2, .6);
    // 衣襬：大腿往前就把前襬頂起來，其餘跟著慣性
    const fwd = n => { const j = J[n]; A.copy(J['Shin' + n.slice(5)].p).sub(j.p).applyQuaternion(Q1.copy(J.Pelvis.q).invert()); return Math.atan2(A.z, -A.y) - .396; }, l = fwd('Thigh_L'), r = fwd('Thigh_R'), hi = Math.max(l, r), lo = Math.min(l, r);
    const acc = clamp(b.acc * .06, -.2, .2), swing = J.Pelvis.l;
    const lift = Math.min(.64, Math.max(.54 * hi, -ease(S, 'hf', -.60 * hi - .03 - acc, 4, .5))); turn('HemFront', -lift, ease(S, 'hfy', (r - l) * .10, 4, .6), 0);
    turn('HemBack', ease(S, 'hb', Math.max(.05, -.55 * lo) + .10 * walk - acc + .3 * swing.x, 3.2, .38), ease(S, 'hby', (l - r) * .14, 3.5, .5), 0);
    const sideX = ease(S, 'hs', -.42 * lift, 4, .5);               // 兩側的布跟著前襬走，中間才不會被扯開
    turn('Hem_L', sideX + ease(S, 'hl', -.18 * l, 4, .45), 0, ease(S, 'hlz', -.05 - .12 * Math.abs(l), 3.5, .45)); turn('Hem_R', sideX + ease(S, 'hr', -.18 * r, 4, .45), 0, ease(S, 'hrz', .05 + .12 * Math.abs(r), 3.5, .45));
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
    actEvery: [7, 14], actDur: 3.1,
    hit: [['Chest', .20, [0, -.04, .03]], ['Head', .13, [0, .044, .043]], ['Pelvis', .17, [0, -.08, .02]]],
    anchors: { lamp: ['Lamp', [0, -.19, 0]], head: ['Head', [0, .043, .066]] },
    build, spawn, animate,
    init(m) { m.data.b = null; m.data.hitAt = -9; m.data.pace = 1; },
    advance,
    move(m) { m.y = 0; },
    onHit(m) { if (!m.data.frozen && m.t - m.data.hitAt > .3) m.data.hitAt = m.t; }
  });
})();
