/* 石像鬼 V4。由 GLB 提供骨架、動作與石材貼圖，遊戲控制飛行節拍、追視及落地。 */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, tau = Math.PI * 2;
  const scale = .895, altitude = .69;   // 展翼約 3.5m，軀幹與原版鎖定位置對齊。
  const solo = SG.qs.get('showcase') === 'gargoyle' && !SG.qs.has('cam');
  const names = ['01_Flight', '02_Glide', '04_Roar', '05_Hit', '06_Fall'];

  /* ====================================================================
   * 翅膀：蝙蝠翼。一根手臂，從手腕放射出四根指骨，中間撐著翼膜。
   * GLB 只有 臂 Wing → 腕 Carpal → Spar → Tip，整個手掌是一塊硬板；載入時替其餘三根指骨各補兩節骨頭，
   * 每片翼膜中央補一根「鼓風」的骨頭，權重依「離哪兩根指骨多近」重算。模型檔不變，頂點與面數不變。
   * 座標都是左翼的原始姿勢，右翼左右相反。
   * ==================================================================== */
  const WRIST = [.339, .768, .125];
  const FINGER = [
    { at: [[.383, .8, .1], [.531, .754, -.322], [.734, .647, -.716], [.86, .45, -1.066]] },                            // 第一指＝翼前緣，用原本的 Carpal、Spar、Tip
    { at: [[.4, .752, .05], [.54, .69, -.18], [.7, .585, -.35], [.79, .46, -.5], [.875, .3, -.625]], joint: 2 },
    { at: [[.41, .73, .05], [.53, .6, -.06], [.64, .42, -.15], [.74, .25, -.21], [.82, 0, -.265]], joint: 2 },
    { at: [[.415, .7, .05], [.466, .5, .01], [.507, .3, -.01], [.545, .12, 0], [.58, -.06, -.006]], joint: 2 },
    { at: [[.38, .77, .125], [.35, .5, .13], [.31, .3, .145], [.3, 0, .15]] }                                          // 手臂
  ];
  const vec = a => new T.Vector3().fromArray(a);
  const dirOf = f => vec(f.at[f.at.length - 1]).sub(vec(f.at[0])).normalize();
  const NRM = dirOf(FINGER[0]).cross(dirOf(FINGER[3])).normalize(); if (NRM.x < 0) NRM.negate();                       // 翼面的法線：張翼時朝下
  FINGER.forEach(f => {
    let s = 0; f.len = [0];
    for (let i = 1; i < f.at.length; i++) f.len.push(s += Math.hypot(f.at[i][1] - f.at[i - 1][1], f.at[i][2] - f.at[i - 1][2]));
    f.len = f.len.map(x => x / s);
    f.axis = new T.Vector3().crossVectors(NRM, dirOf(f)).normalize();                                                  // 繞它轉正的角度＝往翼背彎
    if (f.joint) f.mid = vec(f.at[f.joint]);
  });
  function along(f, t) {                                                                                               // 指骨上 t（0～1）的位置
    let i = 1; while (i < f.len.length - 1 && t > f.len[i]) i++;
    return vec(f.at[i - 1]).lerp(vec(f.at[i]), (t - f.len[i - 1]) / (f.len[i] - f.len[i - 1]));
  }
  const PANEL = [0, 1, 2, 3].map(i => along(FINGER[i], [.56, .66, .66, .62][i]).lerp(along(FINGER[i + 1], [.66, .66, .62, .62][i]), .5));   // 四片翼膜的中央

  function fingers(root) {
    const skins = [], bone = {};
    root.traverse(o => { if (o.isSkinnedMesh) skins.push(o); if (o.isBone) bone[o.name] = o; });
    const extra = [], inv = [];
    function add(name, parent, at, from, s) {
      const b = new T.Bone(); b.name = name;
      b.position.set(s * (at.x - from.x), at.y - from.y, at.z - from.z); parent.add(b);
      extra.push(b); inv.push(new T.Matrix4().makeTranslation(-s * at.x, -at.y, -at.z));
    }
    const w0 = vec(WRIST);
    ['L', 'R'].forEach((k, side) => {
      const s = side ? -1 : 1, wrist = bone['Carpal_' + k];
      for (let i = 1; i < 4; i++) {
        const a = vec(FINGER[i].at[0]);
        add('Finger' + i + 'a_' + k, wrist, a, w0, s); add('Finger' + i + 'b_' + k, extra[extra.length - 1], FINGER[i].mid, a, s);
      }
      PANEL.forEach((c, i) => add('Web' + i + '_' + k, wrist, c, w0, s));
    });
    skins.forEach(m => {
      const old = m.skeleton, id = {}, bones = old.bones.concat(extra);
      bones.forEach((b, i) => { id[b.name] = i; });
      reweight(m.geometry, id);
      m.bind(new T.Skeleton(bones, old.boneInverses.concat(inv)), m.bindMatrix);
    });
  }
  function reweight(geo, id) {
    const pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, n = pos.count;
    const J = new Uint16Array(n * 4), W = new Float32Array(n * 4), near = FINGER.map(() => ({ d: 0, t: 0, side: 0 }));
    const own = { L: ['Wing_L', 'Carpal_L', 'Spar_L', 'Tip_L'].map(k => id[k]), R: ['Wing_R', 'Carpal_R', 'Spar_R', 'Tip_R'].map(k => id[k]) };
    const get = (a, i, c) => c === 0 ? a.getX(i) : c === 1 ? a.getY(i) : c === 2 ? a.getZ(i) : a.getW(i);
    for (let i = 0; i < n; i++) {
      const k = pos.getX(i) > 0 ? 'L' : 'R', w = new Map(), put = (name, v) => { if (v > 0) w.set(id[name], (w.get(id[name]) || 0) + v); };
      let hand = 0;
      for (let c = 0; c < 4; c++) {
        const b = get(si, i, c), v = get(sw, i, c);
        if (own[k].indexOf(b) >= 0) hand += v; else if (v > 0) w.set(b, (w.get(b) || 0) + v);
      }
      if (hand > 0) {
        const y = pos.getY(i), z = pos.getZ(i);
        FINGER.forEach((f, q) => {                                                                                    // 到每根指骨最近的距離、位置、在哪一側
          const o = near[q]; o.d = 9;
          for (let g = 1; g < f.at.length; g++) {
            const a = f.at[g - 1], b = f.at[g], dy = b[1] - a[1], dz = b[2] - a[2];
            const u = SG.clamp(((y - a[1]) * dy + (z - a[2]) * dz) / (dy * dy + dz * dz), 0, 1), vy = y - a[1] - dy * u, vz = z - a[2] - dz * u, d = Math.hypot(vy, vz);
            if (d < o.d) { o.d = d; o.t = f.len[g - 1] + (f.len[g] - f.len[g - 1]) * u; o.side = dy * vz - dz * vy > 0 ? -1 : 1; }
          }
        });
        let a = 0; for (let q = 1; q < 5; q++) if (near[q].d < near[a].d) a = q;
        let b = a + near[a].side; if (b < 0 || b > 4) b = a;
        const f = b === a ? 0 : near[a].d / (near[a].d + near[b].d), fs = f * f * (3 - 2 * f);
        const root = 1 - SG.smooth(.07, .25, Math.hypot(y - WRIST[1], z - WRIST[2])), body = hand * (1 - root);
        const web = b === a ? 0 : .85 * Math.pow(4 * f * (1 - f), 2) * SG.smooth(.12, .5, (near[a].t + near[b].t) / 2);
        put('Carpal_' + k, hand * root);
        if (web) put('Web' + Math.min(a, b) + '_' + k, body * web);
        [[a, 1 - fs], [b, b === a ? 0 : fs]].forEach(([q, v]) => {
          const t = near[q].t, x = body * (1 - web) * v;
          if (!x) return;
          if (q === 0) {
            const s1 = SG.smooth(FINGER[0].len[1] - .13, FINGER[0].len[1] + .13, t), s2 = SG.smooth(FINGER[0].len[2] - .13, FINGER[0].len[2] + .13, t);
            put('Carpal_' + k, x * (1 - s1)); put('Spar_' + k, x * s1 * (1 - s2)); put('Tip_' + k, x * s1 * s2);
          } else if (q === 4) {
            const s1 = SG.smooth(.74, .44, y); put('Carpal_' + k, x * (1 - s1)); put('Wing_' + k, x * s1);
          } else {
            const at = FINGER[q].len[FINGER[q].joint], s1 = SG.smooth(at - .16, at + .16, t);
            put('Finger' + q + 'a_' + k, x * (1 - s1)); put('Finger' + q + 'b_' + k, x * s1);
          }
        });
      }
      const list = Array.from(w).sort((p, q) => q[1] - p[1]), cut = list[4] ? list[4][1] : 0;                            // 一個頂點最多四根：減掉第五名的量，邊界才不會跳
      let sum = 0; for (let c = 0; c < 4 && c < list.length; c++) sum += list[c][1] - cut;
      for (let c = 0; c < 4 && c < list.length; c++) { J[i * 4 + c] = list[c][0]; W[i * 4 + c] = (list[c][1] - cut) / sum; }
    }
    geo.setAttribute('skinIndex', new T.BufferAttribute(J, 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(W, 4));
  }

  function spawn() {
    const inst = SG.kit.glbInstance(def), { rig, bones, mixer } = inst;
    rig.scale.setScalar(scale);
    rig.position.y = altitude;
    const actions = names.map(name => {
      const a = mixer.clipAction(def.clips[name]).setLoop(T.LoopOnce, 1).play();
      a.paused = a.clampWhenFinished = true;
      return a;
    });
    const wings = ['_L', '_R'].map(k => ({ wing: bones['Wing' + k], carpal: bones['Carpal' + k], spar: bones['Spar' + k], tip: bones['Tip' + k],
      a: [1, 2, 3].map(i => bones['Finger' + i + 'a' + k]), b: [1, 2, 3].map(i => bones['Finger' + i + 'b' + k]), web: [0, 1, 2, 3].map(i => bones['Web' + i + k]) }));
    const base = [bones.Body, bones.Neck, bones.Head].concat(...wings.map(w => [w.wing, w.carpal, w.spar, w.tip])).map(b => ({ q: b.quaternion, pose: b.quaternion.clone() }));
    return Object.assign(inst, { actions, base, wings, light: window.GargoyleLight.bind(rig) });
  }

  // 將預覽的 03_Gaze 定向動作換成遊戲鏡頭方位。頸頭最多轉 48 度，超出量交由軀幹。
  const parentQ = new T.Quaternion(), turn = new T.Quaternion(), local = new T.Quaternion();
  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0);
  function orient(bone, fraction, yaw, pitch) {
    turn.setFromAxisAngle(Y, yaw * fraction).multiply(local.setFromAxisAngle(X, pitch * fraction));
    local.copy(parentQ).invert().multiply(turn).multiply(parentQ);
    bone.quaternion.premultiply(local).normalize();
  }
  function gaze(b, m, weight) {
    const d = m.data, cam = SG.cam.position, dx = cam.x - m.x, dz = cam.z - m.z;
    const a = Math.atan2(dx, dz) - m.yaw, target = Math.atan2(Math.sin(a), Math.cos(a));
    const look = d.moved ? d.look * (1 - SG.smooth(2.56, Math.PI, Math.abs(target))) : .6;
    const yaw = weight * SG.lerp(.2 * Math.sin(m.t * .33 + m.seed * 20), SG.clamp(target, -1.2, 1.2), look);
    const pitch = weight * look * SG.clamp(-Math.atan2(cam.y - m.y - .9 * m.size, Math.hypot(dx, dz)) * .45, -.279, .227);
    const joint = SG.clamp(yaw, -.838, .838);
    parentQ.copy(b.root.quaternion).multiply(b.Body.quaternion).multiply(b.Chest.quaternion);
    orient(b.Neck, .45, joint, pitch);
    parentQ.multiply(b.Neck.quaternion);
    orient(b.Head, .55, joint, pitch);
    b.Body.quaternion.premultiply(turn.setFromAxisAngle(Y, yaw - joint));
  }


  /* ---- 拍翅：一拍 p = 0 翅膀在最高點 → 0.43 最低點 → 1 回到最高點（下拍快、上拍慢，石頭身體比較沉） ----
   *   下拍：手臂帶頭、前緣壓低，手掌甩開、指骨張滿，翼膜往上鼓，翼尖落在後面往上彎
   *   上拍：手腕先折、指骨收攏像收傘，翼膜鬆掉，翅膀縮短；快到頂點才再甩開
   * 姿勢（角度）：0 臂離正上方 1 臂前掃 2 臂轉（正 = 前緣往下） 3 手掌張開 4 手腕往上彎 5 手掌轉 6 指骨張開 7 指骨根彎 8 指骨尾彎 9 翼尖彎 10 翼尖後掠 11 翼膜往上鼓（模型單位） */
  const N = 12, A = new Float32Array(N), GLIDE = [77, 14, 17, 63, 8, 0, 15, 3, 6, 9, 5, .05];
  const LIMP = [0, 0, 0, 0, 0, 0, 0, 2, 5, 0, 0, .012];
  const beat = p => { p *= tau; return p + .23 * (1 - Math.cos(p)); };
  const s5 = (a, b, x) => { x = SG.clamp((x - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  function bend(p, a, b, c, e) { p -= Math.floor(p); if (p < .2) p += 1; return s5(a, b, p) * (1 - s5(c, e, p)); }      // a～b 收、c～e 張開
  const push = x => .74 * x + .26 * Math.sqrt(x * x + .03);                                                             // 下拍被風往上壓得多，上拍只往下垂一點
  function stroke(p, amp, o) {
    const c = Math.cos(beat(p)), f = bend(p, .35, .69, .73, 1.07), l1 = Math.sin(beat(p - .02)), l2 = Math.sin(beat(p - .06)), l3 = Math.sin(beat(p - .1)), l4 = Math.sin(beat(p - .14));
    o[0] = 69 - 43 * amp * c;
    o[1] = 13 - 6 * c - 12 * f;
    o[2] = 18 + 12 * l1;
    o[3] = 62 - 46 * f;
    o[4] = 6 + 11 * push(l2) - 14 * f;
    o[5] = 7 * l2;
    o[6] = 14 - 38 * f;
    o[7] = 2 + 5 * push(l3);
    o[8] = 1 + 14 * push(l3);
    o[9] = 1 + 19 * push(l4);
    o[10] = 5 + 14 * f;
    o[11] = .02 + .075 * push(l2) - .02 * f;
  }
  const RAD = Math.PI / 180, hdir = dirOf(FINGER[0]).lerp(dirOf(FINGER[1]), .5).normalize(), haxis = new T.Vector3().crossVectors(NRM, hdir).normalize();
  const FAN = [0, .36, .7, 1], PUFF = [1, 1, .85, .4], Z = new T.Vector3(0, 0, 1), wristAt = vec(WRIST), sparAt = vec(FINGER[0].at[1]);
  const Q = {}; ['wing', 'carpal', 'spar', 'tip', 'a1', 'b1', 'a2', 'b2', 'a3', 'b3', 'sum', 'inv', 't', 'clip'].forEach(k => { Q[k] = new T.Quaternion(); });
  const V0 = new T.Vector3(), V1 = new T.Vector3();
  const spin = (q, axis, deg) => q.multiply(Q.t.setFromAxisAngle(axis, deg * RAD));
  function flip(q, s) { if (s < 0) { q.y = -q.y; q.z = -q.z; } return q; }                                              // 右翼 ↔ 左翼
  /* 寫進骨頭。直接寫四元數，不觸發 three.js 換算歐拉角（一隻有二十八根，換算比算姿勢還貴） */
  function put(bone, q, s) { const b = bone.quaternion; b._x = q._x; b._y = s * q._y; b._z = s * q._z; b._w = q._w; }
  /* 翼膜中央的點，跟著第 i 根指骨（手腕座標） */
  function follow(i, c, v, q) {
    if (i === 0) { v.copy(c).sub(sparAt).applyQuaternion(Q.spar).add(sparAt).sub(wristAt); q.copy(Q.spar); return; }
    if (i === 4) { q.copy(Q.carpal).invert(); v.copy(c).sub(wristAt).applyQuaternion(q); return; }
    const f = FINGER[i], a = f.at[0], qa = Q['a' + i];
    v.copy(c).sub(f.mid).applyQuaternion(Q['b' + i]).add(f.mid); v.x -= a[0]; v.y -= a[1]; v.z -= a[2];
    v.applyQuaternion(qa); v.x += a[0]; v.y += a[1]; v.z += a[2]; v.sub(wristAt);
    q.copy(qa).multiply(Q['b' + i]);
  }
  /* clip：GLB 動作（墜落）已經寫好的骨頭，live = 飛行姿勢佔多少 */
  function wingPose(set, s, o, live, t) {
    const curl = 1 - live;
    if (curl > 0) {                                                                                                     // 墜落的動作只有四根骨頭：手掌折多少，指骨就跟著收多少
      const x = Math.min(1.3, (35 - 2 * Math.asin(SG.clamp(set.carpal.quaternion.x, -1, 1)) / RAD) / 35);
      LIMP[6] = 14 - 38 * x; for (let i = 6; i < N; i++) o[i] = SG.lerp(LIMP[i], o[i], live);
    }
    const mix = (bone, q) => { if (curl > 0) q.slerp(flip(Q.clip.copy(bone.quaternion), s), curl); return q; };
    Q.wing.setFromAxisAngle(Z, -o[0] * RAD); spin(Q.wing, Y, o[2]); spin(Q.wing, X, o[1]); mix(set.wing, Q.wing);
    Q.carpal.setFromAxisAngle(NRM, o[3] * RAD); spin(Q.carpal, haxis, o[4]); spin(Q.carpal, hdir, o[5]); mix(set.carpal, Q.carpal);
    Q.spar.setFromAxisAngle(FINGER[0].axis, o[8] * .8 * RAD); spin(Q.spar, NRM, -.6 * o[10]); mix(set.spar, Q.spar);
    Q.tip.setFromAxisAngle(FINGER[0].axis, o[9] * RAD); spin(Q.tip, NRM, -o[10]); mix(set.tip, Q.tip);
    for (let i = 1; i < 4; i++) {
      const a = Q['a' + i], b = Q['b' + i], soft = 1 + .12 * i;
      a.setFromAxisAngle(NRM, -FAN[i] * o[6] * RAD); spin(a, FINGER[i].axis, o[7] * soft);
      b.setFromAxisAngle(FINGER[i].axis, (o[8] * soft + 1.2 * Math.sin(t * 13 + i * 2.1)) * RAD); spin(b, NRM, -.35 * o[10]);
      put(set.a[i - 1], a, s); put(set.b[i - 1], b, s);
    }
    for (let i = 0; i < 4; i++) {
      follow(i, PANEL[i], V0, Q.sum); follow(i + 1, PANEL[i], V1, Q.inv);
      const w = set.web[i], h = o[11] * PUFF[i] + .006 * Math.sin(t * 11 - i * 1.3);
      Q.sum.slerp(Q.inv, .5); V0.lerp(V1, .5).addScaledVector(V1.copy(NRM).applyQuaternion(Q.sum), -h);
      w.position.set(s * V0.x, V0.y, V0.z); put(w, Q.sum, s);
    }
    put(set.wing, Q.wing, s); put(set.carpal, Q.carpal, s); put(set.spar, Q.spar, s); put(set.tip, Q.tip, s);
  }
  function wings(inst, m, p, gl, amp, hurt, death) {
    const t = m.t, sway = Math.sin(t * .8 + m.seed * 11);
    inst.wings.forEach((set, i) => {
      stroke(p + (i ? .014 : -.014) * sway, amp, A);                                                                    // 兩邊差一點點，不會像鏡子
      for (let j = 0; j < N; j++) A[j] += (GLIDE[j] - A[j]) * gl;
      // 滑翔時不是定住的：隨氣流一沉一浮，兩邊輪流收放手腕調整平衡
      const air = Math.sin(t * 4 + m.seed * 5), trim = Math.sin(t * 2.7 + m.seed * 8 + i * 1.7);
      A[0] += (i ? 3 : -3) * sway * (.4 + .6 * gl) - gl * (3.5 * air + 1.6 * trim);
      A[3] -= 6 * gl * trim; A[4] += gl * 3 * Math.sin(t * 4 + m.seed * 5 - .7); A[2] += 3.5 * gl * trim; A[8] += gl * 3 * Math.sin(t * 4 + m.seed * 5 - 1.2); A[9] += gl * 4 * Math.sin(t * 4 + m.seed * 5 - 1.6);
      A[11] += gl * .014 * Math.sin(t * 4 + m.seed * 5 - .4);
      // 受擊：翅膀被震得往上一掀、張到最開
      A[0] -= 26 * hurt; A[3] += 5 * hurt; A[4] -= 12 * hurt; A[6] += 8 * hurt; A[8] += 10 * hurt; A[9] += 14 * hurt; A[11] += .03 * hurt;
      wingPose(set, i ? -1 : 1, A, 1 - death, t + m.seed * 9 + i);
    });
  }

  function sample(action, t, weight) {
    action.time = SG.clamp(t, 0, action.getClip().duration);
    action.setEffectiveWeight(weight);
  }
  function animate(inst, m) {
    const d = m.data, k = m.dieK, t = m.t;
    if (d.frozen && !k) return;
    if (solo && m.showcase && !d.framed) {
      // 單隻展示的原版取景只依身高，轉頭時近側的翼尖與前爪會越出畫面。
      SG.cam.home.pos.z = m.z + 3.6 * m.size;
      d.framed = true;
    }
    const [fly, glide, roar, hit, fall] = inst.actions;
    const phase = d.moved ? d.fp : m.ph / tau, g = d.moved ? d.glide : 0;
    const death = SG.smooth(0, .15, k);
    const ht = t - d.hitAt, rt = (t + m.seed * 11) % 11;
    const hurt = (1 - death) * SG.smooth(0, .06, ht) * (1 - SG.smooth(.32, hit.getClip().duration, ht));
    const cry = d.moved ? (1 - death - hurt) * SG.smooth(0, .23, rt) * (1 - SG.smooth(1.25, roar.getClip().duration, rt)) : 0;
    const flight = Math.max(0, 1 - death - hurt - cry);
    sample(fly, (phase % 1) * fly.getClip().duration, flight * (1 - g));
    sample(glide, t % glide.getClip().duration, flight * g);
    sample(roar, rt, cry);
    sample(hit, ht, hurt);
    sample(fall, k * fall.getClip().duration, death);
    // Mixer 對同一姿勢會跳過寫入，先移除上一幀的視線偏轉與翅膀，避免停格與物件重用累積旋轉。
    for (const b of inst.base) b.q.copy(b.pose);
    inst.mixer.update(0);
    for (const b of inst.base) b.pose.copy(b.q);
    if (flight > 0) gaze(inst.bones, m, flight);
    wings(inst, m, phase, g, (d.moved ? d.amp : 1) * (1 + .12 * cry), ht >= 0 && d.hitAt >= 0 ? SG.smooth(0, .07, ht) * (1 - SG.smooth(.12, .6, ht)) : 0, death);
    inst.light(t, 1 - SG.smooth(.55, .74, k), m.seed * tau);

    // 06_Fall 在 70% 著地，實測收勢後蒙皮最低點為 -2.384。用當前飛行高度補償烘焙位移。
    const descent = SG.clamp((k - .08) / .62, 0, 1);
    inst.rig.position.y = SG.lerp(altitude, 2.384 * scale - m.y / m.size, descent * descent);
    if (k >= .7 && !d.landed && !d.pin && m.state === 1 && inst.group.visible && SG.fx && SG.game) {
      d.landed = true;
      SG.fx.smoke(m.x, .15, m.z, 6, 1.8, .8 * m.size, [.15, .15, .14], .45, .7, 1.3);
      SG.fx.burst(m.x, .2, m.z, 10, 1.5, 5, .5, .07, [.5, .48, .42], 12, .03, 3);
      SG.game.shake = Math.max(SG.game.shake, .25);
    }
  }

  function flightInit(m) {
    const d = m.data;
    d.hitAt = -1;
    d.fp = m.seed * 7; d.mode = 0; d.mt = 0; d.left = 2 + Math.floor(m.seed * 4); d.glide = d.gv = 0; d.h = 0;
    d.rate = 1.2; d.amp = d.ampT = 1;
    d.look = 0; d.lookOn = false; d.lookT = 1 + m.seed * 4; d.moved = false; d.landed = false;
  }

  const def = SG.kit.define('gargoyle', {
    slots: { double: true },      // 石材、嘴內、尖牙、眼睛合成一種材質，一次畫完（slotmat.js）；四種原本就都是雙面
    height: 1.4, stride: 2.0, mass: 1.3, margin: 2.2, faceCam: .6, dieDur: 1.5,
    build() {
      const glb = SG.assets.models.gargoyle;
      if (!glb) throw Error('缺少 assets/models/gargoyle/Gargoyle_v4.glb');
      def.model = glb.scene;
      fingers(glb.scene);
      def.clips = Object.fromEntries(glb.animations.map(c => [c.name, c]));
      for (const name of names) {
        if (!def.clips[name] || !(def.clips[name].duration > 0)) throw Error('Gargoyle_v4.glb 缺少動作 ' + name);
      }
    },
    spawn, animate,
    /* 飛行：連拍幾下、滑翔一段。滑翔一定從翅膀在最高點時接下去，再起拍則先抬翅膀再往下搧 */
    init: flightInit,
    move(m, dt) {
      const d = m.data;
      if (d.fp === undefined) flightInit(m);
      d.moved = true;
      const n0 = Math.floor(d.fp), rt = (m.t + m.seed * 11) % 11;             // rt：離上一次吼叫幾秒（animate 用同一個算式）。吼叫時要拍翅，不滑翔
      const low = d.mode ? SG.clamp((.52 - d.fp % 1) / .2, 0, 1) : 1;          // 滑翔時節拍停在最低點附近，再起拍才會從上抬開始
      d.fp += dt * d.rate * (1 - .7 * d.glide) * low;
      if (d.mode) {
        d.mt -= dt;
        if (d.mt <= 0 || rt > 10.3 || rt < 1.6) { d.mode = 0; d.left = 3 + Math.floor(Math.random() * 3); d.ampT = 1.1; d.rate = 1.32; }
      } else if (Math.floor(d.fp) !== n0) {                                  // 翅膀到頂點：決定下一拍的力道與快慢，拍夠了就滑翔
        d.ampT = .9 + Math.random() * .18; d.rate = 1.12 + Math.random() * .2;
        if (--d.left <= 0 && rt < 9 && rt > 1.6) { d.mode = 1; d.mt = 1 + Math.random() * .9; }
      }
      d.amp = SG.kit.damp(d.amp, d.ampT, 4, dt);
      const w = d.mode ? 4.5 : 6.5, h = Math.min(dt, .04);                     // 拍翅 ↔ 滑翔：臨界阻尼，起步和停下來都是漸漸的
      d.gv += (w * w * (d.mode - d.glide) - 2 * w * d.gv) * h; d.glide = SG.clamp(d.glide + d.gv * h, 0, 1);
      d.h = SG.clamp(d.h + (d.mode ? -.28 : .2) * dt, -.35, .35);
      d.lookT -= dt;
      if (d.lookT <= 0) { d.lookOn = !d.lookOn; d.lookT = d.lookOn ? 1.6 + Math.random() * 1.6 : 2 + Math.random() * 3.5; }
      d.look = SG.kit.damp(d.look, d.lookOn ? 1 : 0, 3, dt);
      const bob = -.09 * Math.cos((d.fp - .2) * tau) * (1 - d.glide) * d.amp;  // 每一下拍翅把身體托起來：下拍到一半時最低、上拍到一半時最高
      const base = m.showcase ? m.y : m.alt + Math.sin(m.t * m.altF * tau * 0.25 + m.seed * 6) * m.altA + (m.offY || 0) + d.h;
      m.y = base + bob;
    },
    onHit(m) { if (!m.data.frozen && m.t - m.data.hitAt > .42) m.data.hitAt = m.t; },
    hit: [['Body', .36, [0, .03, .08]], ['Chest', .30, [0, .03, .14]], ['Hips', .27, [0, -.03, -.06]],
      ['Head', .18, [0, .02, .1]], ['Carpal_L', .24], ['Carpal_R', .24],
      ['Spar_L', .34, [.09, -.05, -.18]], ['Spar_R', .34, [-.09, -.05, -.18]], ['Tail2', .13, [0, 0, -.14]]],
    anchors: { head: ['Head', [0, .05, .12]], mouth: ['Jaw', [0, -.045, .166]], chest: ['Chest', [0, 0, .08]] }
  });
})();
