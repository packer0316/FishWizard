/* 月夜狼人。GLB 含身體、獨立六節尾巴與所有毛皮貼圖。
 * 動作全部即時算（不用模型裡附的動畫）：又重又危險的掠食者，壓低身子潛行，眼睛一直咬著獵物。
 *
 *   個性   brain：潛行 → 壓得更低地逼近 → 停下來嗅（仰頭聞風、單手撐地聞地面）→ 忽然加快，隨機接；多半盯著玩家，也掃兩旁。
 *          快慢用 lead 記帳，平均下來跟固定速度一樣快，不影響牠在場上多久
 *   腳     feet：踩定的是「腳趾根」，該跨步才抬起來。狼腳：腳跟懸空，蹠骨（Hock→Foot）隨身體往前走從後仰轉到前傾，最後蹬地離開；膝蓋反推（limb）
 *   身體   骨盆壓向踩地的那隻腳，肩膀跟骨盆反著轉、肩胛一高一低；脊椎一節慢一點跟上；頭不跟著身體晃
 *   姿勢   POSE 是整隻的姿勢表（CH 列的每一項），動作 = 在幾個姿勢之間換，從腳往頭一節一節傳上去（mix 的 lag），再過彈簧（HZ）才寫進骨頭
 *   大獎   「月下狂獵」（wolf_show.js）用 m.data.hunt 指定姿勢：
 *          { a, b, k：從哪個姿勢到哪個姿勢、到了幾成, lag 傳遞, side 哪隻手, howl 長嚎第幾秒, air 騰空, fast 彈簧快幾倍, run 四足奔跑的相位, runK, slip 腳在地上滑, look 看哪裡, shake 顫抖 }
 *   長度單位是模型的公尺（身高約 2.27），臉朝 +z，+x 那一側的骨頭叫 _R */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, kit = SG.kit, smooth = SG.smooth;
  const scale = 1.06, tau = 2 * Math.PI, { clamp, lerp } = SG;

  /* ==================== 骨架：先在這裡算好整隻的姿勢（模型座標），最後才寫進骨頭 ==================== */
  const V = (x, y, z) => new T.Vector3(x, y, z), Qt = () => new T.Quaternion();
  const J = {}, JL = [];                                    // 每塊骨頭：p 位置、q 朝向、l 相對上一節的旋轉、r 靜止時相對上一節的位置、up 上一節
  function build() {
    const glb = SG.assets.models.werewolf;
    if (!glb) throw Error('缺少 assets/models/werewolf/Werewolf_v4.glb');
    def.model = glb.scene;
    if (JL.length) return;
    glb.scene.traverse(o => {
      if (!o.isBone) return;
      const j = J[o.name] = { name: o.name, p: V(0, 0, 0), q: Qt(), l: Qt(), r: o.position.clone(), up: J[o.parent.name] || null };
      JL.push(j);
    });
    for (const s of ['_L', '_R']) { J['Thigh' + s].ik = bend(J['Shin' + s].r, J['Hock' + s].r); J['UpperArm' + s].ik = bend(J['Forearm' + s].r, J['Hand' + s].r); }
  }
  const E = new T.Euler(), A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0), D = V(0, 0, 0), M = new T.Matrix4(), Q1 = Qt(), Q2 = Qt(), XA = V(1, 0, 0), UP = V(0, 1, 0);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), bump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x)), part = x => x - Math.floor(x);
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
  /* 上臂（大腿）、前臂（小腿）轉到讓末端剛好在 to；pole = 手肘（膝蓋）往哪邊彎。soft = 快伸直時留多少餘地 */
  function limb(upper, lower, to, pole, soft) {
    const u = J[upper], k = u.ik, w = J[lower];
    u.p.copy(u.r).applyQuaternion(u.up.q).add(u.up.p);
    A.subVectors(to, u.p); let len = A.length(); const far = k.la + k.lb - .004 - soft; A.normalize();
    if (len > far) len = far + soft * (1 - Math.exp(-(len - far) / soft)); len = Math.max(len, .24);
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

  /* ==================== 姿勢表 ==================== */
  /* 每一項：[彈簧多快, 阻尼, 傳遞順序（0 腿和骨盆、1 脊椎和尾巴、2 胸和手、3 脖子和頭）] */
  const HZ = {
    px: [3.2, .75, 0], py: [5.2, .62, 0], pz: [3.4, .7, 0], bp: [3.4, .62, 0], bw: [5, .8, 0], br: [4.2, .68, 0],      // 骨盆：位置（py = 比站直低多少）、前傾、左右轉、側傾
    sp: [3.1, .56, 1], cp: [2.9, .54, 2], tw: [3.0, .62, 2], tr: [3.2, .6, 2],                                       // 脊椎前彎、胸前彎、上身左右扭、側彎
    nk: [3.4, .66, 3], hp: [4.4, .72, 3], hw: [4.6, .85, 3], hr: [3.6, .7, 3], jaw: [6.5, .62, 3], eb: [5, .42, 3], ea: [5, .42, 3],      // 脖子多彎、頭（模型座標：低頭、左右、歪頭）、嘴、耳朵往後貼、往外
    lx: [3.8, .62, 2], ly: [3.8, .62, 2], lz: [3.8, .62, 2], rx: [3.8, .62, 2], ry: [3.8, .62, 2], rz: [3.8, .62, 2],                  // 手腕：從肩關節算起，前方 = 胸口面對的方向
    le: [3, .8, 2], re: [3, .8, 2], lw: [4.4, .5, 2], rw: [4.4, .5, 2], lt: [4, .7, 2], rt: [4, .7, 2], lf: [6, .55, 2], rf: [6, .55, 2],    // 手肘往外、手腕往手背翹、前臂轉、爪子張開
    lu: [3.2, .7, 2], ru: [3.2, .7, 2], lp: [3.2, .7, 2], rp: [3.2, .7, 2],                                         // 肩膀抬高、往前
    tp: [2.2, .5, 1], wide: [4, .9, 0], split: [4, .9, 0], heel: [6, .7, 0],                                          // 尾巴抬高、兩腳多開、前後差多少（+ = _R 在前）、踮起來
    ax: [5, .75, 0], ay: [5, .75, 0], az: [5, .75, 0], am: [5, .7, 0], ap: [5, .7, 0], bx: [5, .75, 0], by: [5, .75, 0], bz: [5, .75, 0], bm: [5, .7, 0], bq: [5, .7, 0]      // 騰空時的腳（a = _L、b = _R）：腳趾根從髖關節算起、蹠骨前傾、腳掌往下
  };
  const CH = Object.keys(HZ);
  const STAND = { px: 0, py: -.045, pz: 0, bp: .10, bw: 0, br: 0, sp: .10, cp: .12, tw: 0, tr: 0, nk: .16, hp: .10, hw: 0, hr: 0, jaw: .05, eb: .04, ea: 0,
    lx: -.21, ly: -.70, lz: .20, rx: .21, ry: -.70, rz: .20, le: .45, re: .45, lw: .10, rw: .10, lt: 0, rt: 0, lf: .02, rf: .02, lu: 0, ru: 0, lp: .05, rp: .05,
    tp: 0, wide: 0, split: 0, heel: 0, ax: 0, ay: -.86, az: -.06, am: .55, ap: .8, bx: 0, by: -.80, bz: .10, bm: .45, bq: .7 };
  const POSE = {
    /* ---- 走路 ---- */
    prowl: { py: -.075, bp: .17, sp: .15, cp: .17, nk: .30, hp: .12, lz: .19, rz: .19, ly: -.70, ry: -.70, lf: .06, rf: .06 },
    stalk: { py: -.17, bp: .27, sp: .21, cp: .23, nk: .42, hp: .10, eb: .16, lx: -.24, ly: -.60, lz: .34, rx: .24, ry: -.60, rz: .34, le: .75, re: .75, lw: .22, rw: .22, lf: .13, rf: .13, lu: .10, ru: .10, tp: -.12 },
    surge: { py: -.10, bp: .30, sp: .18, cp: .16, nk: .22, hp: .08, eb: .22, jaw: .14, lx: -.25, ly: -.58, lz: .24, rx: .25, ry: -.58, rz: .24, le: .7, re: .7, lf: .12, rf: .12, tp: .22 },
    /* 聞風：站高、鼻子抬起來；聞地：單手撐地、鼻子貼近地面 */
    wind: { py: -.03, bp: .04, sp: .03, cp: .03, nk: -.02, hp: 0, eb: -.05, ea: .10, lz: .17, rz: .17, split: .12, tp: .16 },
    track: { py: -.42, pz: -.08, bp: .74, sp: .30, cp: .20, nk: .16, hp: 0, eb: .02, ea: .06, lx: -.16, ly: -1.0, lz: .30, le: .6, lw: .2, lf: .10, rx: .26, ry: -.60, rz: .20, re: .7, lu: .06, ru: -.05, tp: .10, split: .20, wide: .15 },
    /* ---- 長嚎：吸氣蹲低 → 爆發 → 收 ---- */
    inhale: { py: -.29, pz: -.06, bp: .42, sp: .32, cp: .32, nk: .24, hp: .62, eb: .26, jaw: .02, lx: -.30, ly: -.40, lz: .20, rx: .30, ry: -.40, rz: .20, le: .95, re: .95, lw: -.25, rw: -.25, lf: -.05, rf: -.05, lu: .20, ru: .20, lp: .22, rp: .22, tp: -.28, wide: .70, split: .10 },
    howl: { py: .045, pz: .15, bp: -.24, sp: -.23, cp: -.27, nk: -.12, hp: -1.24, eb: .34, ea: .05, jaw: .40, lx: -.49, ly: -.57, lz: -.02, rx: .49, ry: -.57, rz: -.02, le: .30, re: .30, lw: .30, rw: .30, lt: -.55, rt: -.55, lf: .24, rf: .24, lu: -.06, ru: -.06, lp: -.26, rp: -.26, tp: .34, wide: .70, split: .10, heel: .34 },
    spent: { py: -.14, pz: .02, bp: .26, sp: .26, cp: .24, nk: .30, hp: .34, jaw: .20, eb: .10, lx: -.24, ly: -.68, lz: .30, rx: .24, ry: -.68, rz: .30, le: .6, re: .6, lf: .05, rf: .05, lu: .06, ru: .06, lp: .12, rp: .12, wide: .70, split: .10 },
    /* ---- 大獎：出手的是 _R，side = -1 時左右對調 ---- */
    glare: { py: -.30, pz: -.05, bp: .46, sp: .26, cp: .24, nk: .30, hp: .06, eb: .30, jaw: .20, lx: -.44, ly: -.46, lz: .30, rx: .44, ry: -.46, rz: .30, le: .8, re: .8, lw: .30, rw: .30, lt: -.2, rt: -.2, lf: .22, rf: .22, lu: .16, ru: .16, lp: .1, rp: .1, tp: -.15, wide: .55, split: .22 },
    load: { py: -.50, pz: -.20, bp: .98, sp: .12, cp: .06, nk: -.16, hp: -.02, eb: .36, jaw: .16, lx: -.20, ly: -1.2, lz: .16, rx: .20, ry: -1.2, rz: .34, le: .8, re: .8, lf: .20, rf: .20, lu: .22, ru: .22, tp: .10, wide: .35, split: .24, ax: -.03, ay: -.45, az: .10, am: .1, ap: .1, bx: .03, by: -.45, bz: .22, bm: 0, bq: 0 },
    leap: { py: 0, bp: .92, sp: -.14, cp: -.16, nk: -.20, hp: 0, eb: .36, jaw: .34, lx: -.24, ly: .02, lz: .70, rx: .24, ry: .12, rz: .72, le: .5, re: .5, lw: .28, rw: .28, lf: .26, rf: .26, lu: .1, ru: .1, lp: .3, rp: .3, tp: .30, ax: -.03, ay: -.42, az: -.86, am: 1.15, ap: 1.1, bx: .03, by: -.60, bz: -.70, bm: 1.0, bq: 1.0 },
    raise: { py: -.02, bp: .36, bw: .20, sp: -.10, cp: -.14, tw: .62, tr: -.10, nk: .02, hp: .08, eb: .34, jaw: .40, lx: -.40, ly: -.34, lz: .46, rx: .44, ry: .44, rz: -.16, le: .6, re: .5, lw: .25, rw: .35, lf: .24, rf: .28, lp: .3, rp: -.3, lu: .05, ru: .30, tp: .10, wide: .3, split: -.30, ax: -.05, ay: -.52, az: .22, am: .2, ap: .5, bx: .05, by: -.66, bz: -.50, bm: .9, bq: 1.0 },
    strike: { py: -.10, pz: .05, bp: .52, bw: -.06, sp: .12, cp: .16, tw: -.12, tr: .05, nk: .02, hp: .16, eb: .36, jaw: .42, lx: -.40, ly: -.30, lz: .10, rx: .16, ry: -.02, rz: .78, le: .7, re: .7, lw: .25, rw: .10, lf: .22, rf: .28, lp: -.1, rp: .34, lu: .1, ru: .05, tp: .25, wide: .3, split: .30, ax: -.05, ay: -.62, az: .05, am: .4, ap: .5, bx: .05, by: -.62, bz: -.2, bm: .6, bq: .8 },
    follow: { py: -.27, pz: .06, bp: .60, bw: -.26, sp: .24, cp: .28, tw: -.66, tr: .14, nk: .06, hp: .20, eb: .32, jaw: .32, lx: -.48, ly: -.18, lz: -.28, rx: -.22, ry: -.56, rz: .44, le: .7, re: .6, lw: .2, rw: -.20, lf: .20, rf: .16, lp: -.25, rp: .34, lu: .14, ru: -.05, tp: .35, wide: .40, split: .40, ax: -.05, ay: -.70, az: .05, am: .3, ap: .3, bx: .05, by: -.70, bz: .15, bm: .2, bq: .2 },
    /* 半空：收腿縮成一團、雙爪收在胸前 → 弓背把雙爪往後拉滿（上身往一邊扭） → 砸進地裡 → 撐在碎石裡抬眼 */
    tuck: { py: 0, bp: .52, bw: -.20, sp: .26, cp: .28, tw: -.42, tr: .06, nk: .10, hp: .02, eb: .36, jaw: .22, lx: -.34, ly: -.46, lz: .30, rx: .36, ry: -.40, rz: .26, le: .85, re: .85, lw: .10, rw: .10, lf: .16, rf: .16, lu: .18, ru: .18, lp: .14, rp: .10, tp: .38, ax: -.06, ay: -.30, az: .24, am: .30, ap: .8, bx: .06, by: -.36, bz: .06, bm: .55, bq: 1.0 },
    draw: { py: .02, bp: -.04, bw: .26, sp: -.34, cp: -.36, tw: .40, tr: -.08, nk: .06, hp: -.04, eb: .36, jaw: .43, lx: -.24, ly: .60, lz: -.06, rx: .30, ry: .58, rz: -.34, le: .7, re: .7, lw: .45, rw: .5, lf: .28, rf: .30, lu: .34, ru: .36, lp: .05, rp: -.22, tp: -.42, ax: -.06, ay: -.42, az: -.40, am: 1.2, ap: 1.25, bx: .07, by: -.58, bz: -.24, bm: .9, bq: 1.1 },
    dig: { py: -.44, pz: -.06, bp: .84, sp: .20, cp: .10, tw: .10, tr: .08, nk: -.34, hp: -.34, eb: .36, jaw: .34, lx: -.40, ly: -1.2, lz: .34, rx: .34, ry: -1.2, rz: .46, le: .85, re: .8, lf: .20, rf: .20, lp: .1, rp: .22, lu: .24, ru: .14, tp: .20, wide: .80, split: .28, ax: -.10, ay: -.55, az: .12, am: .1, ap: .1, bx: .10, by: -.55, bz: .12, bm: .1, bq: .1 },
    rear: { py: .02, bp: .10, sp: -.30, cp: -.32, nk: -.05, hp: -.22, eb: .36, jaw: .43, lx: -.20, ly: .66, lz: -.10, rx: .20, ry: .66, rz: -.10, le: .7, re: .7, lw: .45, rw: .45, lf: .28, rf: .28, lu: .35, ru: .35, lp: .1, rp: .1, tp: -.30, ax: -.05, ay: -.46, az: -.34, am: 1.1, ap: 1.2, bx: .05, by: -.56, bz: -.42, bm: 1.1, bq: 1.2 },
    slam: { py: -.50, pz: -.06, bp: .95, sp: .34, cp: .34, nk: -.12, hp: .30, eb: .36, jaw: .40, lx: -.10, ly: -1.2, lz: .42, rx: .10, ry: -1.2, rz: .42, le: .8, re: .8, lf: .22, rf: .22, lp: .25, rp: .25, tp: .40, wide: .75, split: .10, ax: -.10, ay: -.55, az: .12, am: .1, ap: .1, bx: .10, by: -.55, bz: .12, bm: .1, bq: .1 },
    land: { py: -.46, pz: -.06, bp: .80, sp: .22, cp: .16, tw: -.20, nk: -.02, hp: .06, eb: .32, jaw: .30, lx: -.52, ly: .02, lz: -.40, rx: .10, ry: -1.2, rz: .36, le: .5, re: .7, lw: .2, rw: .2, lf: .24, rf: .20, lp: -.3, rp: .2, lu: .22, ru: .02, tp: .38, wide: .60, split: .40, ax: -.08, ay: -.60, az: .30, am: 0, ap: -.1, bx: .08, by: -.60, bz: .20, bm: 0, bq: -.1 },
    /* ---- 倒下：挨一下 → 腿軟跪下 → 手撐地 → 趴倒 ---- */
    jolt: { py: -.05, pz: -.10, bp: -.12, sp: -.22, cp: -.26, tw: .30, nk: -.10, hp: -.42, eb: .30, jaw: .38, lx: -.45, ly: -.30, lz: .26, rx: .50, ry: -.24, rz: .10, le: .6, re: .6, lw: .1, rw: .1, lf: .2, rf: .2, lp: -.2, rp: -.3, wide: .2 },
    kneel: { py: -.50, pz: .10, bp: .30, sp: .32, cp: .30, tw: -.10, nk: .34, hp: .62, eb: .20, jaw: .24, lx: -.20, ly: -.62, lz: .22, rx: .18, ry: -.58, rz: .34, le: .6, re: .6, lw: -.1, rw: -.1, lf: 0, rf: 0, tp: -.35, wide: .25 },
    brace: { py: -.66, pz: .16, bp: .86, br: .10, sp: .34, cp: .24, tr: .10, nk: .30, hp: .85, eb: .22, jaw: .20, lx: -.14, ly: -1.2, lz: .30, rx: .26, ry: -1.2, rz: .22, le: .9, re: .9, tp: -.40, wide: .25 },
    prone: { py: -.895, pz: .24, bp: 1.40, br: .16, sp: .10, cp: .04, tr: .10, tw: .10, nk: -.20, hp: .10, hw: .62, hr: -.34, eb: .10, jaw: .12, lx: -.34, ly: -1.2, lz: .30, rx: .36, ry: -1.2, rz: -.06, le: 1.3, re: 1.3, lf: -.04, rf: -.04, lu: .10, ru: .10, tp: -.42, wide: .25 }
  };
  const FLIP = [['lx', 'rx', -1], ['ly', 'ry', 1], ['lz', 'rz', 1], ['le', 're', 1], ['lw', 'rw', 1], ['lt', 'rt', 1], ['lf', 'rf', 1], ['lu', 'ru', 1], ['lp', 'rp', 1], ['ax', 'bx', -1], ['ay', 'by', 1], ['az', 'bz', 1], ['am', 'bm', 1], ['ap', 'bq', 1]];
  for (const n of Object.keys(POSE)) {
    const p = POSE[n] = Object.assign({}, STAND, POSE[n]), q = POSE['-' + n] = Object.assign({}, p);
    for (const c of ['px', 'bw', 'br', 'tw', 'tr', 'hw', 'hr', 'split']) q[c] = -p[c];
    for (const [a, b, s] of FLIP) { q[a] = s * p[b]; q[b] = s * p[a]; }
  }
  /* 往另一個姿勢靠。lag = 從腳往頭慢慢傳上去（0 = 全身一起） */
  const MK = [0, 0, 0, 0];
  function mix(o, p, k, lag) {
    if (k <= 0) return;
    const L = lag || 0, w = k * (1 + 3 * L);
    for (let i = 0; i < 4; i++) MK[i] = clamp(w - i * L, 0, 1);
    for (let i = 0; i < CH.length; i++) { const c = CH[i]; o[c] += (p[c] - o[c]) * MK[HZ[c][2]]; }
  }
  const N = Object.assign({}, STAND), X = Object.assign({}, STAND), RUN = Object.assign({}, STAND);      // N = 這一幀想要的姿勢，X = 過了彈簧的

  /* ==================== 個性：現在想做什麼、看哪裡 ==================== */
  /*         前進快慢、抬腳高、姿勢、擺手（上臂往前幾弧度、前後各擺多少、手肘彎多少、往前擺時多彎多少） */
  const MODE = { prowl: { k: 1.02, lift: .15, p: POSE.prowl, arm: [-.13, .27, .46, .15] }, stalk: { k: .70, lift: .19, p: POSE.stalk, arm: [-.13, .20, .56, .13] }, surge: { k: 1.85, lift: .20, p: POSE.surge, arm: [-.16, .30, .62, .20] }, wind: { k: 0, lift: .12, p: POSE.wind }, track: { k: 0, lift: .12, p: POSE.track } };
  const HOME = [-.155, .155];                               // 站著時腳的左右位置：比骨架靜止時窄，兩腳接近一直線才像狼
  function fresh(m) {
    let r = Math.floor(m.seed * 233280) + 1;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    return { rnd, t: m.t, s: {}, base: Object.assign({}, POSE.prowl), mode: 'prowl', left: .8 + 1.2 * rnd(), age: 0, lead: 0, pace: 1, brisk: .95 + .10 * rnd(), side: rnd() < .5 ? -1 : 1, on: false,
      look: { yaw: 0, pitch: .1, roll: 0, y0: 0, p0: .1, r0: 0, y1: 0, p1: .1, r1: 0, t: 1, dur: .3, left: .3 }, x: 0, z: 0, vx: 0, vz: 0, px: 0, pz: 0, acc: 0, breath: rnd() * tau, tired: 0, tread: 0,
      feet: [0, 1].map(() => ({ x: 0, z: 0, h: 0, u: -1, x0: 0, z0: 0, h0: 0, y: 0, dur: .4, p: 0, m: 0, p0: 0, m0: 0, high: 1, wide: 0, on: 1, ox: 0, oz: 0, fresh: true, lx: 0, lz: 0, lh: 0, ly: 0, since: 0, toe: V(0, 0, 0), foot: V(0, 0, 0), hock: V(0, 0, 0) })),
      hand: [0, 1].map(() => ({ x: 0, z: 0, on: false, k: 0 })), arm: MODE.prowl.arm.slice(), next: rnd() < .5 ? 0 : 1, both: 0, stand: 0, go: 1, act: 0, tw: 0, twitch: 0, tear: 0 };
  }
  function mode(b, name, sec) { b.mode = name; b.left = sec; b.age = 0; }
  function aim(L, y, p, r, slow) { L.y0 = L.yaw; L.p0 = L.pitch; L.r0 = L.roll; L.y1 = y; L.p1 = p; L.r1 = r; L.t = 0; L.dur = (.26 + .34 * Math.min(1.6, Math.abs(y - L.yaw) + Math.abs(p - L.pitch))) * (slow || 1); }

  function brain(m, b) {
    const r = b.rnd, free = !m.act && !m.show && !m.road && !m.data.pin && !m.showcase && m.u > .06 && m.u < .94;
    b.age += dt; b.left -= dt;
    if (m.act) { if (b.mode !== 'prowl') mode(b, 'prowl', 0); b.left = 0; }
    else if (!free) { if (b.mode === 'wind' || b.mode === 'track' || b.left < 0) mode(b, 'prowl', .6); }
    else if (b.left <= 0 || b.mode === 'surge' && b.lead > .45) {
      if (b.lead < -1.0) mode(b, 'surge', 4);                // 落後了：忽然加快追回來
      else {
        const q = r() - clamp(.3 * b.lead, -.15, .2), still = b.mode === 'wind' || b.mode === 'track';      // 走太前面了：多停、多慢下來
        if (!still && q < .26) { mode(b, r() < .55 ? 'wind' : 'track', 1.25 + .7 * r()); b.side = r() < .5 ? -1 : 1; b.look.left = .02; }
        else if (b.mode !== 'stalk' && q < .66) mode(b, 'stalk', 2.0 + 1.8 * r());
        else mode(b, 'prowl', 1.8 + 1.8 * r());
      }
    }
    if (free && m.t - m.data.hitAt < .05 && b.mode !== 'surge' && b.lead < .5) mode(b, 'surge', .9);      // 被打到：不躲，往前逼

    // 看哪裡：掠食者的頭轉得慢而穩，多半咬著玩家不放
    const L = b.look; L.left -= dt; L.t = Math.min(1, L.t + dt / L.dur);
    if (L.left <= 0 && !m.act) {
      const q = r(), side = r() < .5 ? -1 : 1, cam = SG.cam.position, hurt = m.t - m.data.hitAt < 2;
      const cy = wrap(Math.atan2(cam.x - m.x, cam.z - m.z) - m.yaw), front = Math.abs(cy) < 2.2;
      let y = .10 * side * r(), p = .10, roll = 0, stay = .9 + 1.3 * r();
      if (b.mode === 'wind') { y = side * (.25 + .5 * r()); p = -.26 - .12 * r(); roll = -.12 * side; stay = .35 + .3 * r(); }
      else if (b.mode === 'track') { y = side * (.15 + .35 * r()); p = .50 + .12 * r(); roll = .10 * side; stay = .22 + .2 * r(); }
      else if (front && (hurt || q < .58)) { y = clamp(cy, -1.15, 1.15); p = -.02 + .08 * r(); roll = .08 * side * r(); stay = 1.3 + 1.5 * r(); }                // 盯著玩家
      else if (q < .86) { y = side * (.40 + .55 * r()); p = .04 + .12 * r(); roll = -side * .08; }                                                              // 掃兩旁
      aim(L, y, p, roll, b.mode === 'track' ? .7 : 1); L.left = L.dur + stay;
    }
    const u = L.t, k = u * u * (3 - 2 * u), span = Math.min(1.2, Math.abs(L.y1 - L.y0)), dip = Math.sin(Math.PI * u) * span * .10;      // 轉頭時下巴劃一道弧
    L.yaw = lerp(L.y0, L.y1, k); L.pitch = lerp(L.p0, L.p1, k) + dip; L.roll = lerp(L.r0, L.r1, k) - dip * .6 * Math.sign(L.y1 - L.y0);
    if ((b.tw -= dt) < 0) { b.tw = 1.2 + 3 * r(); b.twitch = 1; b.tear = r() < .5 ? 0 : 1; }      // 耳朵偶爾抽一下
    b.twitch *= Math.exp(-8 * dt);
  }

  /* 每一步走多快由個性決定，lead 記著比固定速度多走、少走了幾秒，之後補回來 */
  function advance(m, step) {
    const b = m.data.b;
    if (!b || m.road || m.show) return m.du * step;
    b.lead += (b.pace - 1) * step;
    return m.du * step * b.pace;
  }

  /* ==================== 腳 ==================== */
  const P = { lift: .1, air: 0, dead: 0, slip: 0, planted: false }, TOE = .055, YQ = Qt();
  /* 走在路線上（樓梯）：身體前方 d 公尺的地面多高 */
  function ground(m, d) {
    const r = m.route; if (!r || m.s < 0) return m.gy || 0;
    const f = clamp((m.s + d) / r.len, 0, 1) * (r.n - 1), i = Math.min(r.n - 2, f | 0); return lerp(r.y[i], r.y[i + 1], f - i);
  }
  const World = (o, b, m, x, z) => { const c = Math.cos(m.yaw), s = Math.sin(m.yaw); o.x = b.x + (x * c + z * s) * gs; o.z = b.z + (z * c - x * s) * gs; return o; };      // 身體座標 → 世界（只有水平）
  function step(b, i, dur) { const f = b.feet[i], r = b.rnd; f.u = 0; f.x0 = f.x; f.z0 = f.z; f.h0 = f.h; f.p0 = f.p; f.m0 = f.m; f.dur = dur * (.96 + .08 * r()); f.high = .88 + .28 * r(); f.wide = .03 * (r() - .5); f.fresh = true; b.next = 1 - i; b.both = 0; }
  function feet(m, b, mx, mz) {
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw), v = Math.hypot(b.vx, b.vz), F = b.feet, going = v > .12 && !P.dead && !P.planted, quick = m.data.hunt ? 1.9 : 1;
    const hx = i => HOME[i] * (1 + X.wide * 1.5) + F[i].wide, hz = i => lerp(.165, .075, b.go) + (i ? .5 : -.5) * X.split;      // 這隻腳該站的地方
    b.go = snap ? +going : b.go + (going - b.go) * (1 - Math.exp(-10 * dt));                        // 走著（1）還是站著（0）
    const past = i => ((b.x - F[i].x) * s + (b.z - F[i].z) * c) / gs + X.pz;                        // 髖部已經走到這隻腳趾前面多遠（站直時是 -.2）
    if (snap) for (let i = 0; i < 2; i++) { const f = F[i]; World(f, b, m, hx(i), hz(i)); f.h = m.yaw; f.u = -1; f.p = f.m = f.y = 0; }
    if (P.slip) for (let i = 0; i < 2; i++) { F[i].x += mx * P.slip; F[i].z += mz * P.slip; }       // 落地滑行：腳跟著身體一起滑
    const stride = .74 + .76 * v, beat = Math.max(.42, v / stride) * b.brisk, sw = lerp(.38, .52, smooth(.8, 1.5, v));      // 一個循環跨多遠、一秒幾個循環、抬腳佔多少
    if (!(F[0].u >= 0 || F[1].u >= 0) && !P.dead && P.air < .5) {
      b.both += dt;
      if (going) {
        if (b.stand > .1) { b.next = (F[0].x - F[1].x) * b.vx + (F[0].z - F[1].z) * b.vz < 0 ? 0 : 1; b.both = 9; }      // 從站著起步：後面那隻腳先跨
        if (b.both >= Math.max(0, .5 - sw) / beat || past(b.next) > .60) step(b, b.next, sw / beat);
      } else {                                              // 站著：離該站的地方太遠、或身體轉了，就補一步
        let far = 0, w = -1;
        for (let i = 0; i < 2; i++) { World(A, b, m, hx(i), hz(i)); const e = Math.hypot(F[i].x - A.x, F[i].z - A.z) / gs + .22 * Math.abs(wrap(m.yaw - F[i].h)); if (e > far) { far = e; w = i; } }
        if (far > (P.planted ? .085 : .16) && b.both > .06 / quick) step(b, w, .34 / quick);
      }
    }
    b.stand = going ? 0 : b.stand + dt; const low = clamp(-X.py - .05, 0, .5), g = lerp(.5, 1, b.go), curl = g * (1 - 1.3 * low);
    for (let i = 0; i < 2; i++) {
      const f = F[i], back = past(i); let wm = -.05 + .74 * smooth(-.24, .46, back) - .55 * low + .35 * X.heel, wp = .66 * smooth(.10, .44, back) + X.heel;
      if (f.u >= 0) {
        f.u = Math.min(1, f.u + dt / f.dur);
        const u = f.u, ahead = (1 - u) * f.dur + b.go * Math.min(.5 * (1 - sw) / beat, .38 / Math.max(.1, v));
        World(A, b, m, hx(i), hz(i)); A.x += b.vx * gs * ahead - b.x; A.z += b.vz * gs * ahead - b.z;
        const near = f.fresh ? 1 : 1 - Math.exp(-20 * dt); f.fresh = false; f.ox += (A.x - f.ox) * near; f.oz += (A.z - f.oz) * near;      // 半路忽然要停：落點慢慢改，腳不會跳
        const w = 1 - Math.pow(1 - u, 1.25), e = w * w * (3 - 2 * w), k = u * u * (3 - 2 * u);        // 先甩出去，快落地時放慢，輕輕踩下
        f.x = lerp(f.x0, b.x + f.ox, e); f.z = lerp(f.z0, b.z + f.oz, e); f.h = f.h0 + wrap(m.yaw + (i ? .10 : -.10) - f.h0) * k;
        f.y = P.lift * f.high * g * Math.pow(Math.sin(Math.PI * Math.pow(u, .88)), 1.5);
        // 腳先往後甩、掌垂著，再往前伸、趾尖翹起來落地
        const land = smooth(.72, 1, u);
        wm = lerp(lerp(f.m0, .95 * curl, smooth(0, .26, u)) * (1 - smooth(.28, .78, u)) - .12 * smooth(.62, .92, u) * g, wm, land);
        wp = lerp(lerp(f.p0, 1.05 * curl, smooth(0, .26, u)) * (1 - smooth(.28, .74, u)) - .24 * smooth(.62, .84, u) * g, wp, land);
        if (f.u >= 1) { f.u = -1; f.y = 0; f.since = 0; }
      } else {
        f.y = 0; f.since += dt;

        if (P.dead) { wm = lerp(wm, 1.10, P.dead); wp = lerp(wp, 1.10, P.dead); }
      }
      f.m = ease(b.s, i ? 'fm1' : 'fm0', wm, lerp(5, 8, b.go) * quick, 1); f.p = ease(b.s, i ? 'fp1' : 'fp0', wp, lerp(5, 9, b.go) * quick, 1);
      f.on = f.u < 0 ? 1 : 1 - smooth(0, .22, f.u) * (1 - smooth(.86, 1, f.u));                       // 這隻腳承多少重量
      const dx = (f.x - b.x) / gs, dz = (f.z - b.z) / gs;                                             // 踩定的位置換回身體座標
      f.lx = dx * c - dz * s; f.lz = dx * s + dz * c; f.lh = wrap(f.h - m.yaw); f.ly = f.y + (m.route ? clamp((ground(m, f.lz * gs) - m.gy) / gs, -.2, .5) : 0);
      f.toe.set(f.lx, TOE + f.ly, f.lz);
    }
  }
  /* 腳趾根在 toe、腳掌往下 p、蹠骨前傾 m → 腳掌根與腳跟（Hock）的位置 */
  function paw(f, i) {
    YQ.setFromAxisAngle(UP, f.lh);
    const cp = Math.cos(f.p), sp = Math.sin(f.p), cm = Math.cos(f.m), sm = Math.sin(f.m), t = J[i ? 'Toes_R' : 'Toes_L'].r, o = J[i ? 'Foot_R' : 'Foot_L'].r;
    f.foot.set(-t.x, -t.y * cp + t.z * sp, -t.y * sp - t.z * cp).applyQuaternion(YQ).add(f.toe);
    f.hock.set(-o.x, -o.y * cm + o.z * sm, -o.y * sm - o.z * cm).applyQuaternion(YQ).add(f.foot);
  }

  /* 四足奔跑：g = 相位（0 = 完全伸展、.5 = 收攏），四隻腳著地那一段（0.32 個循環）往後掃的速度 = 身體往前的速度 */
  function gallop(o, g, k) {
    if (k <= 0) return;
    const c = Math.cos(tau * g), s = Math.sin(tau * g), p = RUN; Object.assign(p, POSE.load);
    p.py = -.40 + .075 * Math.cos(tau * (g - .02) * 2); p.pz = 0; p.bp = 1.12 - .20 * s; p.sp = .06 - .27 * c; p.cp = .02 - .20 * c; p.nk = -.30 + .08 * c; p.hp = .06 + .06 * s; p.jaw = .22; p.tp = .30 - .20 * s; p.eb = .36; p.lu = p.ru = .12;
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1, h = part(g - .10 - (i ? .07 : 0)), f = part(g - .55 - (i ? 0 : .07));      // 前腳 .10 著地、後腳 .55 著地
      const hs = smooth(.32, .95, h), fs = smooth(.32, .95, f), hl = Math.sin(Math.PI * clamp((h - .32) / .68, 0, 1)), fl = Math.sin(Math.PI * clamp((f - .32) / .68, 0, 1));
      p[i ? 'rx' : 'lx'] = sg * (.12 + .10 * hl); p[i ? 'ry' : 'ly'] = -1.3 + .72 * hl; p[i ? 'rz' : 'lz'] = h < .32 ? lerp(.62, -.30, h / .32) : lerp(-.30, .62, hs); p[i ? 'rw' : 'lw'] = -.5 * hl;
      p[i ? 'bx' : 'ax'] = sg * .03; p[i ? 'by' : 'ay'] = -.72 + .30 * fl; p[i ? 'bz' : 'az'] = f < .32 ? lerp(.44, -.50, f / .32) : lerp(-.50, .44, fs);
      p[i ? 'bm' : 'am'] = f < .32 ? lerp(-.1, .75, f / .32) : lerp(1.15, -.1, fs); p[i ? 'bq' : 'ap'] = f < .32 ? .5 * smooth(.5, 1, f / .32) : lerp(1.2, 0, fs);
    }
    mix(o, p, k, 0);
  }

  /* 長嚎的時間軸（秒）：平常的吼叫和大獎開場共用。yaw = 起頭時看哪、cam = 收回後看哪 */
  function howl(o, s, yaw, cam) {
    mix(o, POSE.inhale, smooth(.12, .62, s), .16);
    o.hw = lerp(yaw, 0, smooth(.1, .5, s));
    if (s > .68) {                                          // 爆發：腳先蹬，一路傳到頭；彈簧讓它衝過頭一點再回來
      mix(o, POSE.howl, smooth(.68, 1.0, s), .20);
      const hold = smooth(1.0, 1.9, s), push = bump(1.22, 1.42, 1.60, 1.95, s);                                             // 嚎到一半再往上頂一次
      o.hp -= .05 * hold + .11 * push; o.cp -= .04 * hold + .07 * push; o.sp -= .05 * push; o.py += .035 * push; o.lz -= .06 * hold; o.rz -= .06 * hold; o.lx -= .03 * push; o.rx += .03 * push; o.hw += .10 * Math.sin((s - 1) * 2.6) * hold; o.jaw -= .10 * smooth(1.66, 1.86, s);
    }
    if (s > 1.80 && s < 5) {
      const pant = bump(2.0, 2.15, 2.4, 2.6, s), q = Math.sin(s * 17);
      mix(o, POSE.spent, smooth(1.80, 2.34, s), .14); o.hw = lerp(o.hw, cam, smooth(1.95, 2.4, s)); mix(o, POSE.prowl, smooth(2.34, 2.6, s), 0); o.jaw += .14 * pant * (1 + .6 * q); o.cp += .05 * pant * q;
    }
  }

  /* ==================== 整隻的姿勢 ==================== */
  const gp = V(0, 0, 0), gq = Qt(), gi = Qt(); let gs = 1;  // 整隻在世界裡的位置、朝向、大小
  const H = V(0, 0, 0), HV = V(0, 0, 0), POLE = V(0, 0, 0), HEAD = Qt(), CY = Qt(), CI = Qt(), FLAT = [.75, -.75].map(y => Qt().setFromEuler(new T.Euler(-1.36, 0, 0)).multiply(Qt().setFromEuler(new T.Euler(0, y, 0))));      // FLAT：手掌平貼地面、指尖朝前

  function pose(inst, m, realDt) {
    const d = m.data, b = d.b || (d.b = fresh(m)), S = b.s, g = inst.group, hu = d.hunt || null;
    // 開獎裡牠的時鐘走真實時間，不跟場上其他怪一起變慢
    snap = !b.on; dt = snap ? 0 : clamp(hu ? realDt : m.t - b.t, 0, .05); b.t = m.t;
    gq.copy(g.quaternion); gi.copy(gq).invert(); gs = m.size * scale;
    const mx = m.x - b.px, mz = m.z - b.pz;
    if (!snap && !hu && Math.hypot(mx, mz) > 1.8) { snap = true; dt = 0; }                          // 被表演搬走：重新站好
    let nx = m.x, nz = m.z;
    if (m.showcase && !SG.qs.has('still') && !m.act) b.tread += 1.05 * dt;                          // 展示模式原地走：地面往後退
    if (b.tread) { nx += Math.sin(m.yaw) * b.tread; nz += Math.cos(m.yaw) * b.tread; }
    gp.set(m.x, m.y, m.z);
    if (snap) b.vx = b.vz = b.acc = 0;
    else if (dt > 0) {
      const vx = (nx - b.x) / dt / gs, vz = (nz - b.z) / dt / gs, k = 1 - Math.exp(-12 * dt), was = Math.hypot(b.vx, b.vz);
      b.vx += (vx - b.vx) * k; b.vz += (vz - b.vz) * k;
      b.acc = lerp(b.acc, clamp((Math.hypot(b.vx, b.vz) - was) / dt, -3, 3), 1 - Math.exp(-7 * dt));
    }
    b.x = nx; b.z = nz; b.px = m.x; b.pz = m.z; b.on = true;
    if (S.gy && Math.abs(S.gy.x * gs - m.gy) > 1) S.gy.x = m.gy / gs;
    const stair = m.route ? clamp(ease(S, 'gy', m.gy / gs, 3, .9) - m.gy / gs, -.12, .16) : 0;        // 下樓梯時身體不要一階一階地頓
    const v = Math.hypot(b.vx, b.vz), t = m.t, k = m.dieK, ds = k * def.dieDur, F = b.feet, L = b.look, cam = SG.cam.position;
    brain(m, b);
    const toCam = wrap(Math.atan2(cam.x - m.x, cam.z - m.z) - m.yaw);

    /* ---- 平常走路的底：換心情時慢慢換過去 ---- */
    const O = MODE[b.mode], still = O.k === 0, walk = hu ? 0 : smooth(.08, .32, v);
    const want = O.p === POSE.track && b.side < 0 ? POSE['-track'] : O.p, soft = 1 - Math.exp(-(still ? 4.5 : 3.4) * dt);
    if (snap) Object.assign(b.base, want); else for (let i = 0; i < CH.length; i++) { const c = CH[i]; b.base[c] += (want[c] - b.base[c]) * soft; }
    Object.assign(N, b.base);
    b.pace = ease(S, 'pace', m.act ? 1 : O.k, still ? 1.7 : 1.1, 1);
    b.tired = clamp(b.tired + dt * (v > 1.1 ? .5 : m.act && m.actT > .5 ? .6 : -.22), 0, 1);
    b.breath += dt * lerp(1.7, 8.2, b.tired * b.tired) * (still ? 1.25 : 1); const br = Math.sin(b.breath), deep = lerp(.020, .042, b.tired);

    /* ---- 步態：重量壓在踩地的腳上，骨盆和肩膀反著轉 ---- */
    P.lift = ease(S, 'lift', O.lift, 2.5, 1);
    if (!hu) {
      const w0 = F[0].on, w1 = F[1].on, both = w0 * w1, spread = F[1].lz - F[0].lz, ph = F[0].u >= 0 ? F[0].u : F[1].u >= 0 ? F[1].u : 0, rest = both * (1 - walk), mid = (F[0].lx + F[1].lx) / 2;
      N.px += mid + (w1 - w0) * .062 * walk + rest * .035 * Math.sin(.9 * b.age * (still ? 1 : 0) + b.side);      // 站著時重心慢慢換邊
      N.py += walk * (-.030 * both + .034 * Math.sin(Math.PI * ph) * (1 - both));                                    // 兩腳著地時最低，撐過去時最高
      N.pz += .02 * walk + rest * ((F[0].lz + F[1].lz) / 2 - .165) * .8;
      N.bp += .05 * walk * both + .05 * clamp(b.acc, -2, 2);
      N.bw += -.30 * spread * walk; N.br += (w1 - w0) * .095 * walk;                                                  // 抬腳那邊的髖部往下沉
      N.sp += .04 * walk * both; N.tw += .52 * spread * walk + .22 * L.yaw; N.tr += -(w1 - w0) * .10 * walk;
      // 擺手：像掛在肩膀上的鐘擺，跟腳反著來。往後擺時手肘是伸直的，往前才彎（以前只搬手的位置，往後擺手肘會折起來往後頂，像雞翅膀）
      const am = O.arm; if (am) for (let i = 0; i < 4; i++) b.arm[i] += (am[i] - b.arm[i]) * (snap ? 1 : soft);
      const sg0 = 1.9 * spread / Math.sqrt(1 + 1.7 * spread * spread), ik = J.UpperArm_L.ik;
      for (let i = 0; i < 2; i++) {
        const s = i ? -sg0 : sg0, a = b.arm[0] + b.arm[1] * s, e = a + b.arm[2] + b.arm[3] * s, x = .225 - .03 * s;
        N[i ? 'rx' : 'lx'] = lerp(N[i ? 'rx' : 'lx'], i ? x : -x, walk); N[i ? 're' : 'le'] = lerp(N[i ? 're' : 'le'], .35, walk);
        N[i ? 'ry' : 'ly'] = lerp(N[i ? 'ry' : 'ly'], -ik.la * Math.cos(a) - ik.lb * Math.cos(e), walk); N[i ? 'rz' : 'lz'] = lerp(N[i ? 'rz' : 'lz'], ik.la * Math.sin(a) + ik.lb * Math.sin(e), walk);
      }
      N.lp += .12 * spread * walk; N.rp -= .12 * spread * walk; N.lu += (-.04 * spread + .05 * (w0 - 1)) * walk; N.ru += (.04 * spread + .05 * (w1 - 1)) * walk;      // 肩胛：跟著手前後走一點
      N.lw -= .16 * spread * walk; N.rw += .16 * spread * walk;                                                       // 手腕拖在後面
      const sn = (still ? smooth(.25, .5, b.age) * smooth(0, .3, b.left) : 0) * Math.max(0, Math.sin(b.age * 7.5)) * (.6 + .4 * Math.sin(b.age * 21));      // 一抽一抽地嗅
      N.hp += L.pitch - .10 * (still ? 0 : 1) - .075 * sn + .02 * Math.sin(1.1 * t + 6 * m.seed); N.hw = L.yaw; N.hr = L.roll + .02 * Math.sin(.8 * t + 9 * m.seed);
      N.cp -= .02 * sn; N.jaw += .03 * sn;
      if (b.mode === 'stalk') N.jaw += .07 * smooth(.3, .8, Math.sin(t * .9 + m.seed * 7));                              // 低吼露牙
    }
    N.cp -= deep * br; N.sp += .4 * deep * br; N.lu += .9 * deep * br; N.ru += .9 * deep * br; N.jaw += b.tired * (.10 + .06 * br);

    /* ---- 長嚎：站定 → 吸飽氣蹲低 → 從腳往上爆發 → 撐住、全身發抖 → 喘著氣收回 ---- */
    let quake = 0, fast = 1;
    if (m.act && !hu) {
      const s = m.actT * def.actDur;
      if (!b.act) { b.act = 1; aim(L, clamp(toCam, -.5, .5), .06, 0); }
      howl(N, s, L.yaw, clamp(toCam, -.7, .7)); quake = bump(.86, 1.02, 1.62, 1.92, s); fast = 1 + .9 * bump(.60, .70, 1.15, 1.4, s);
    } else if (b.act) { b.act = 0; L.yaw = L.y0 = L.y1 = X.hw; L.pitch = L.p0 = L.p1 = X.hp - b.base.hp + .10; L.t = 1; L.left = .5; }

    /* ---- 挨打：上身往後一頓、齜牙，馬上又壓回來 ---- */
    const ht = t - d.hitAt, hs = d.hitSide || 1, hurt = k > 0 || hu ? 0 : smooth(0, .05, ht) * (1 - smooth(.12, .62, ht)), snarl = k > 0 || hu ? 0 : bump(.03, .10, .45, .95, ht);
    if (hurt > 0 || snarl > 0) {
      N.bp -= .10 * hurt; N.sp -= .20 * hurt; N.cp -= .24 * hurt; N.tw += .42 * hs * hurt; N.hp -= .34 * hurt - .10 * snarl; N.hr += .20 * hs * hurt; N.py -= .06 * hurt; N.pz -= .06 * hurt; N.eb += .28 * snarl; N.jaw += .26 * snarl;
      const R = hs > 0;                                     // 被打的那一側手臂甩開，另一隻手提起來護著
      N[R ? 'rz' : 'lz'] -= .24 * hurt; N[R ? 'ry' : 'ly'] += .22 * hurt; N[R ? 'rx' : 'lx'] += hs * .14 * hurt; N[R ? 'lz' : 'rz'] += .14 * hurt; N[R ? 'ly' : 'ry'] += .16 * hurt; N.lf += .12 * snarl; N.rf += .12 * snarl;
      fast = 1 + 1.1 * hurt;
    }
    N.bp -= .16 * m.kick; N.cp -= .16 * m.kick;

    /* ---- 被舉到半空（藤蔓貫穿、震飛）：手腳往下垂，亂踢 ---- */
    const up0 = d.pin ? smooth(0, .3, d.pin.k) : smooth(.10, .45, m.lift || 0), hung = hu ? 0 : ease(S, 'hung', up0, 4, 1), limp = d.pin ? d.pin.still || 0 : 0, kick = hung * (1 - limp) * (1 - smooth(.05, .5, k));
    P.planted = !!m.act || !!hu; P.slip = hu ? hu.slip || 0 : 0; P.air = hu ? hu.air || 0 : hung; P.dead = 0;

    /* ---- 倒下（一共 2 秒）：挨一下 → 腿軟跪下 → 手撐地沒撐住 → 趴倒，之後完全不動 ---- */
    if (k > 0 && hung < .5 && !hu) {
      mix(N, POSE.jolt, bump(0, .07, .14, .40, ds), 0); mix(N, POSE.kneel, smooth(.12, .52, ds), .22); mix(N, POSE.brace, smooth(.50, .82, ds), .10); mix(N, POSE.prone, Math.pow(smooth(.74, 1.12, ds), 1.5), .06);
      fast = 1.7 + 1.6 * smooth(1.0, 1.3, ds); P.dead = smooth(.62, 1.10, ds); quake = 0;
    }

    /* ---- 大獎：姿勢由 wolf_show.js 指定 ---- */
    if (hu) {
      const sd = hu.side < 0 ? '-' : ''; Object.assign(N, POSE[sd + hu.a]); fast = hu.fast || 1; quake = hu.shake || 0;
      if (hu.howl > 0) howl(N, hu.howl, 0, 0); else if (hu.k > 0) mix(N, POSE[sd + hu.b], hu.k, hu.lag || 0);
      if (hu.runK > 0) gallop(N, hu.run, hu.runK);
      N.cp -= .03 * br; N.lu += .03 * br; N.ru += .03 * br;
      if (hu.look) {                                        // 頭咬住目標
        A.copy(hu.look).sub(gp).applyQuaternion(gi).multiplyScalar(1 / gs); A.y -= 1.75; const lk = hu.lookK;
        N.hw += (clamp(Math.atan2(A.x, A.z), -1.1, 1.1) - N.hw) * lk; N.hp += (clamp(-Math.atan2(A.y, Math.hypot(A.x, A.z)), -.7, .7) - N.hp) * lk * .8;
      }
    }

    /* ---- 過彈簧（倒下時不回彈：阻尼拉到 1） ---- */
    for (let i = 0; i < CH.length; i++) { const c = CH[i], h = HZ[c]; X[c] = ease(S, c, N[c], h[0] * fast, k > 0 ? 1 : h[1]); }
    if (quake > 0) {                                        // 用力到發抖：爪子最明顯，胸口、頭也跟著
      const e = quake, w = t * 47, u = t * 71, n = q => Math.sin(w + q) * .6 + Math.sin(u + 2.3 * q) * .4;
      X.cp += .010 * e * n(1); X.hp += .012 * e * n(2.2); X.jaw += .020 * e * n(3.1); X.lx += .008 * e * n(4); X.ly += .010 * e * n(5); X.rx += .008 * e * n(6); X.ry += .010 * e * n(7.4); X.lf += .06 * e * n(8); X.rf += .06 * e * n(9.7); X.lw += .04 * e * n(2.7); X.rw += .04 * e * n(5.6);
    }
    feet(m, b, mx, mz);

    /* ---- 骨盆 ---- */
    const root = J.Root, pel = J.Pelvis, air = P.air;
    root.p.set(0, 0, 0); root.q.set(0, 0, 0, 1); root.l.copy(root.q);
    pel.l.setFromEuler(E.set(X.bp, X.bw, X.br, 'YXZ')); pel.q.copy(pel.l); pel.p.copy(pel.r); pel.p.x += X.px * (1 - hung); pel.p.y += X.py * (1 - hung) + stair; pel.p.z += X.pz * (1 - hung);
    const hip = (i, out) => out.copy(J[i ? 'Thigh_R' : 'Thigh_L'].r).applyQuaternion(pel.q).add(pel.p);
    for (let i = 0; i < 2; i++) {
      const f = F[i];
      if (air > 0) {                                        // 腳離地：位置從髖關節算
        let am, ap; hip(i, A);
        if (hung > 0) { const w = t * 10 + i * 2.7; B.set(0, -1, 0).applyQuaternion(gi); A.addScaledVector(B, .98 - .16 * kick * Math.max(0, Math.sin(w))); A.z += .26 * kick * Math.sin(w) - .05; A.x += .06 * kick * Math.cos(w * .7); am = .75 + .35 * kick * Math.cos(w); ap = .9; }
        else { A.x += X[i ? 'bx' : 'ax']; A.y = Math.max(A.y + X[i ? 'by' : 'ay'], TOE - gp.y / gs); A.z += X[i ? 'bz' : 'az']; am = X[i ? 'bm' : 'am']; ap = X[i ? 'bq' : 'ap']; }
        f.toe.lerp(A, air); f.m = lerp(f.m, am, air); f.p = lerp(f.p, ap, air); f.lh *= 1 - air;
        if (air > .5) { World(f, b, m, f.toe.x, f.toe.z); f.h = m.yaw; f.u = -1; f.y = 0; }      // 落地時就踩在現在的位置
      }
      else if (P.dead > 0) { hip(i, A); A.x += i ? .10 : -.05; A.y = TOE; A.z -= i ? .92 : .72; f.toe.lerp(A, smooth(.15, 1, P.dead)); f.m = lerp(f.m, 1.30, P.dead); }      // 趴倒時腿被身體往前帶，拖直在後面，不會折在肚子底下
      paw(f, i);
    }
    // 腿搆不到就再蹲低一點
    let dip = 0;
    if (air < .5) for (let i = 0; i < 2; i++) { const f = F[i]; hip(i, A); const flat = (A.x - f.hock.x) ** 2 + (A.z - f.hock.z) ** 2, max = Math.sqrt(Math.max(.04, .868 * .868 - flat)) + f.hock.y, e = A.y - max; dip = Math.max(dip, e > -.05 ? .5 * (e + Math.sqrt(e * e + .001)) : 0); }
    pel.p.y -= ease(S, 'dip', dip, 9, 1);

    /* ---- 脊椎、頭：頭用模型座標，脖子在胸口和頭中間，仰頭時是一條連續的弧 ---- */
    turn('Spine', X.sp, X.tw * .42, X.tr * .5); turn('Chest', X.cp, X.tw * .58, X.tr * .5);
    const ch = J.Chest; A.set(0, 0, 1).applyQuaternion(ch.q); B.set(0, 1, 0).applyQuaternion(ch.q);
    const cyaw = Math.atan2(A.x - A.y * B.x, A.z - A.y * B.z);          // 胸口面對哪邊（趴著、仰著都不會翻過去）
    CY.setFromAxisAngle(UP, cyaw); CI.copy(CY).invert();
    HEAD.setFromEuler(E.set(X.hp, cyaw + clamp(wrap(X.hw - cyaw), -1.25, 1.25), X.hr, 'YXZ'));
    if (limp > 0) HEAD.slerp(Q1.copy(ch.q).multiply(Q2.setFromEuler(E.set(.55, 0, .1))), limp);
    Q2.copy(ch.q).slerp(HEAD, .46).multiply(Q1.setFromAxisAngle(XA, X.nk)); face('Neck', Q2); face('Head', HEAD);
    turn('Jaw', Math.max(0, X.jaw), 0, 0);
    const ew = clamp(-(S.hp.v * .035 + S.py.v * .10), -.2, .2), out = X.ea + .12 * Math.max(0, X.eb);          // 耳朵慢半拍
    turn('Ear_L', ease(S, 'eL', X.eb + ew + .22 * b.twitch * (b.tear ? .15 : 1), 5, .34), 0, -out); turn('Ear_R', ease(S, 'eR', X.eb + ew + .22 * b.twitch * (b.tear ? 1 : .15), 5, .34), 0, out);

    /* ---- 腿 ---- */
    for (let i = 0; i < 2; i++) {
      const f = F[i], n = i ? '_R' : '_L'; hip(i, A).sub(f.hock);
      let a = Math.atan2(-A.z, A.y);                        // 大腿往前擺多少：膝蓋朝哪邊彎跟著轉
      const ka = S[i ? 'ka1' : 'ka0']; if (k > 0 && ka) a = ease(S, i ? 'ka1' : 'ka0', ka.x + wrap(a - ka.x), 2.6, 1); else if (ka) { ka.x = a; ka.v = 0; } else S[i ? 'ka1' : 'ka0'] = { x: a, v: 0 };      // 倒下時屁股會從腳上方掃過去，方向一下轉半圈：慢慢轉，膝蓋才不會甩
      POLE.set((i ? .20 : -.20) + .6 * Math.sin(f.lh), Math.sin(a), Math.cos(a));
      limb('Thigh' + n, 'Shin' + n, f.hock, POLE, .015);
      YQ.setFromAxisAngle(UP, f.lh); face('Hock' + n, Q1.copy(YQ).multiply(Q2.setFromAxisAngle(XA, f.m))); face('Foot' + n, Q1.copy(YQ).multiply(Q2.setFromAxisAngle(XA, f.p)));
      turn('Toes' + n, -f.p * lerp(1, .25, f.u >= 0 ? smooth(0, .25, f.u) * (1 - smooth(.8, 1, f.u)) : air), 0, 0);
    }

    /* ---- 手 ---- */
    for (let i = 0; i < 2; i++) {
      const n = i ? '_R' : '_L', sg = i ? 1 : -1, hd = b.hand[i], x = i ? X.rx : X.lx, y = i ? X.ry : X.ly, z = i ? X.rz : X.lz, wr = i ? X.rw : X.lw, cl = i ? X.rf : X.lf;
      turn('Shoulder' + n, 0, -sg * (i ? X.rp : X.lp), sg * (i ? X.ru : X.lu));
      const ua = J['UpperArm' + n]; ua.p.copy(ua.r).applyQuaternion(ua.up.q).add(ua.up.p);
      HV.set(x, y, z).applyQuaternion(CY);
      if (hung > 0) {                                       // 懸空：手往下垂、亂抓
        const w = t * 11 + i * 2.1; B.set(sg * .22, 0, .12).addScaledVector(A.set(0, -1, 0).applyQuaternion(gi), .68); B.x += sg * .10 * kick; B.y += kick * (.34 + .16 * Math.sin(w)); B.z += kick * (.14 + .18 * Math.cos(w)); HV.lerp(B, hung);
      }
      H.copy(ua.p).add(HV);
      const floor = .10 - gp.y / gs + (m.gy || 0) / gs, low = hung > 0 ? 0 : 1 - smooth(.02, .30, H.y - floor), near = ease(S, i ? 'nr1' : 'nr0', low, 4 * fast, 1);      // near：手掌翻平貼地
      if (hung < 1) { const e = H.y - floor; H.y = lerp(floor + .5 * (e + Math.sqrt(e * e + .006)), H.y, hung); }      // 手不會穿過地面
      // 撐在地上的手也踩定
      const press = low > .9 && !(hu && (hu.runK > 0 || hu.air > .5)) && gp.y - (m.gy || 0) < .05 && !P.slip;
      if (press && !hd.on && dt > 0) { World(hd, b, m, H.x, H.z); hd.on = true; } else if (!press) hd.on = false;
      const hk = S[i ? 'hk1' : 'hk0']; if (hk && press) { hk.x = 1; hk.v = 0; } hd.k = ease(S, i ? 'hk1' : 'hk0', press ? 1 : 0, 2.6, 1);
      if (hd.k > .01) { const c = Math.cos(m.yaw), sn = Math.sin(m.yaw), dx = (hd.x - b.x) / gs, dz = (hd.z - b.z) / gs; A.set(dx * c - dz * sn, H.y, dx * sn + dz * c); const e = 1 - smooth(.22, .42, A.distanceTo(H)); if (!e && press) hd.on = false; H.lerp(A, hd.k * e); }
      // 手肘往哪彎：手垂著時朝後、往前伸時朝下、舉過頭時朝前；手往旁邊張開時朝後下方。連續變化，不會翻面
      A.subVectors(H, ua.p).applyQuaternion(CI); const ph2 = Math.atan2(A.z, -A.y), lat = smooth(.45, .92, Math.abs(A.x) / (A.length() || 1));
      POLE.set(sg * (i ? X.re : X.le), lerp(-Math.sin(ph2), -.62, lat), lerp(-Math.cos(ph2), -.78, lat)).applyQuaternion(CY);
      limb('UpperArm' + n, 'Forearm' + n, H, POLE, lerp(.03, .014, walk));
      const hand = turn('Hand' + n, -wr - clamp((i ? S.ry : S.ly).v * .10, -.35, .35), sg * (i ? X.rt : X.lt), 0);
      if (near > 0) { Q2.copy(CY).multiply(FLAT[i]); hand.q.slerp(Q2, near); hand.l.copy(hand.up.q).invert().multiply(hand.q); }
      turn('Fingers' + n, cl * .55 - .55 * near, 0, sg * cl * .7);
    }

    /* ---- 尾巴：從根部往尾端一節慢一點，像鞭子 ---- */
    let ty = (hu ? .25 * X.tw : -.30 * X.bw * walk - .5 * clamp(wrap(Math.atan2(b.vx, b.vz) - m.yaw), -.5, .5) * walk + .13 * Math.sin(t * 1.3 + 5 * m.seed) * (1 - .5 * walk)) * (1 - Math.min(1, k * 3));
    let tq = lerp(X.tp * .5 - .35 * clamp(X.bp - .1, -.2, .9) - clamp(S.py.v * .16, -.3, .3), -.5, hung);
    for (let i = 1; i < 7; i++) {
      const hz = (3.6 - .34 * i) * (k > 0 ? 1.3 : hu ? 1.5 : 1), z = k > 0 ? 1 : .34 + .02 * i;
      ty = ease(S, TY[i], ty, hz, z); tq = ease(S, TQ[i], i === 1 ? tq : tq * .72 + .05 * X.tp, hz, z);
      turn(TN[i], clamp(tq, -.6, .6), clamp(ty, -.5, .5), 0);
    }
    for (let i = 0; i < JL.length; i++) inst.bones[JL[i].name].quaternion.copy(JL[i].l);
    inst.bones.Pelvis.position.copy(pel.p);
  }
  const TN = [0, 1, 2, 3, 4, 5, 6].map(i => 'Tail' + i), TY = TN.map(n => n + 'y'), TQ = TN.map(n => n + 'q');

  function spawn() {
    const inst = kit.glbInstance(def);
    inst.rig.scale.setScalar(scale);
    // 月夜場景下深棕色容易融進石地，只補這隻狼人的角色光。
    const u = inst.mats[0].userData.u;
    u.uCharK.value = 2.25;
    u.uRim.value.set(.096, .108, .145, 2.85);
    return inst;
  }

  const solo = SG.qs.get('showcase') === 'werewolf' && !SG.qs.has('cam');
  function animate(inst, m, realDt) {
    const d = m.data;
    if (d.frozen && !m.dieK) return;
    if (solo && m.showcase && !d.framed) {
      // 展示模式預留仰頭長嚎與前伸的空間，不影響正式遊戲鏡頭。
      SG.cam.home.target.y = 1.31 * m.size;
      SG.cam.home.pos.z = m.z + 4.50 * m.size;
      d.framed = true;
    }
    pose(inst, m, realDt);
  }

  const def = kit.define('werewolf', {
    slots: {},                    // 全身的材質合成一種，一次畫完（slotmat.js）
    height: 2.4, stride: 1.75, mass: 1.4, margin: 2.0, faceCam: .4, dieDur: 2.0,
    clawReach: 1.5 * scale, clawHeight: 1.53 * scale,
    actEvery: [7, 12], actDur: 2.6, actHit: .35,
    build, spawn, animate, advance,
    init(m) { const d = m.data; d.b = null; d.hunt = null; d.moon = 0; d.hitAt = -9; d.hitSide = 1; },
    /* 大獎的收尾化成月光（wolf_show.js 設 data.moon）：飄的是月色的光點，不是平常的火燼 */
    emberSource(m, r) {
      const h = m.hw[r * m.hw.length | 0]; if (!m.data.moon || !h) return h;
      for (let i = 0; i < 4; i++) { const a = tau * Math.random(), q = h[3] * Math.random(); SG.fx.emit(h[0] + Math.sin(a) * q, h[1] + (Math.random() - .5) * q, h[2] + Math.cos(a) * q, (Math.random() - .5) * .8, .9 + 1.8 * Math.random(), (Math.random() - .5) * .8, .9 + .9 * Math.random(), .05 + .07 * Math.random(), .012, .9, 1.4, 2.8, i ? SG.fx.S.GLOW : SG.fx.S.SPARK, -.7, .8, .05, 0, 0, 0, 0, .05, 1); }
      return null;
    },
    move(m) { m.y = 0; },
    onHit(m) {
      const d = m.data;
      if (!d.frozen && m.t - d.hitAt > .42) { d.hitAt = m.t; d.hitSide = d.b && d.b.rnd() < .5 ? -1 : 1; }
    },
    // 第一顆是鎖定、特效和樹根固定用的胸口。保留原本七顆命中球的半徑。
    hit: [['Chest', .40, [0, .015, .055]], ['Pelvis', .30, [0, .025, 0]], ['Head', .20, [0, .015, .115]],
      ['Shin_L', .17, [0, -.12, -.10]], ['Shin_R', .17, [0, -.12, -.10]],
      ['Forearm_L', .14, [-.06, -.20, .06]], ['Forearm_R', .14, [.06, -.20, .06]]],
    anchors: {
      mouth: ['Head', [0, -.145, .355]], head: ['Head', [0, .03, .105]], chest: ['Chest', [0, .07, .225]],
      eyeL: ['Head', [-.062, .055, .165]], eyeR: ['Head', [.062, .055, .165]],
      clawL: ['Fingers_L', [.05, -.12, .115]], clawR: ['Fingers_R', [-.05, -.12, .115]]
    }
  });
})();
