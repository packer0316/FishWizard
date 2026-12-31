/* 狂歡胖小丑的開獎表演「紅心豪賭」（SHOWS.clown）。掛在 shows.js 的表演系統上；酒館在 pub.js（SG.pub），鏢靶、飛鏢、第一人稱的手、袋子、金幣在 darts.js（SG.darts）。
 *
 * 分鏡：
 *   原本的場地  被打中，五顆球飛起來再一顆顆砸在頭上 → 轉頭對鏡頭賊笑 → 拉開飛鏢袋，袋口把整個畫面罩進去
 *   袋子裡      從袋底往外看：袋口拉開，他低頭往裡看 → 一隻手伸進來蓋住鏡頭
 *   掏袋子      他正身站著，左手提袋、右手伸進去亂摸：掏出橡皮雞，愣住、往後一丟 → 再掏，抽出飛鏢高高舉起，一鏡到底看見整間酒館
 *   桌邊        左手一直提著袋子：高舉的那一支插進酒桶，再從袋子一支一支掏出來插上去（共 3 支）；有時搜遍全身，從帽子裡再抽出第 4 支金鏢
 *   鏢靶        彈指 → 燈暗、靶燈亮，20 格一格一格翻成獎項（金額、乘倍、加飛鏢）
 *   拿鏢        每一鏢都從酒桶上拿：玩家低頭看酒桶（還剩幾支一眼看得到）、伸手捏住、拔起來；輪到小丑就由他走到桌邊拔一支
 *   投擲        玩家投（第一人稱：觸摸射擊，倒數五秒）與小丑的怪招（背對靶、用肚子頂、打噴嚏）穿插；飛鏢用慢動作跟拍
 *   瞇牌        出手的那一刻全靶熄燈，飛進黑暗裡，射中哪一格也看不到寫什麼 → 鏡頭貼近那一格，字從右往左一個一個露出來（先看到幾個 0，最後才是最前面那個數字），
 *               全部露出來才變回金額、乘倍的顏色，燈亮，切到正面機位給獎。瞄準的時候不能有任何東西透露落點（使用者退回過會收到落點的準星）
 *               有一鏢會卡在鐵線上，小丑用屁股撞牆，它才掉進旁邊那一格；射中「加飛鏢」他又得掏出 1～2 支。他一開始得意，越輸越慌
 *   最後一鏢    食指放嘴前，全場安靜、只剩靶燈、鼓滾奏
 *   終局        靶心噴出金幣把他淹到肚子，分數 × 乘倍合成總贏分 → 舉杯碰杯，啤酒潑滿鏡頭 → 回到原本的場地，他暈倒，總結面板入帳
 *
 * 錢：總倍率 T 一開始就抽好（shows.js 的 TABLE），再拆成每一鏢的內容：「金額合計 × 乘倍連乘 = 押注 × T」，一毛不差（plan）。
 *   鏢靶照正式規則：同一格的雙倍圈 ×2、三倍圈 ×3，只對金額有效，金額在拆的時候就把圈的倍數算進去了。
 *   玩家什麼時候點只影響節奏，不影響落點。五秒內沒點就自動射，自動模式也一樣倒數。瞇牌的快慢只看第幾鏢、有幾個字，跟獎大獎小無關；按住會快一點。
 *
 * 時間：sh.t 走「演出時間」（慢動作時跟著變慢），鏡頭、飛鏢、介面用 d.real（真實秒數）。 */
(function () {
  'use strict';
  var SG = window.SG, S = SG.shows, K = S.tools, cam = SG.cam, sfx = SG.sfx;
  var rnd = Math.random, TAU = Math.PI * 2, V3 = THREE.Vector3;
  function v3(x, y, z) { return new V3(x, y, z); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ss(a, b, x) { return SG.smooth(a, b, x); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function wrap(a) { return ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; }
  function damp(a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); }
  function pick(a) { return a[rnd() * a.length | 0]; }
  var A1 = v3(), A2 = v3(), A3 = v3(), A4 = v3(), A5 = v3(), UP = v3(0, 1, 0), PR = [0, 0, 0, 0], E3 = new THREE.Euler(), M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion();

  /* ---------- 酒館裡的位置（跟 pub.js、darts.js 同一套座標） ---------- */
  var C = v3(0, 2.77, -4), R = 0.5, EYE = v3(0, 2.72, 0.25), BAR = v3(1.25, 1.55, -0.55);
  var SPOT = { beside: [2.15, -3.0, -0.25], table: [1.57, -2.08, -0.8], oche: [-0.42, 0.1, Math.PI], center: [0.9, -2.3, 0] };      // x、z、朝向。他的肚子半徑約 0.96，離酒桶（半徑 0.5）要有 1.5 以上；table = 桶在他的右前方
  var FONT = "'Noto Serif TC','Microsoft JhengHei',serif", LIMIT = 5, SIZE = 1.6;      // LIMIT：玩家有幾秒可以射，時間到自動射（自動模式也一樣）；SIZE：在酒館裡的體型（場上是 config 的 size）
  var FRONT = { p: v3(0, 2.61, -1.02), q: v3(0, 2.61, -4), fov: 36 };      // 讀結果的固定機位：整個靶面入鏡，下面留給計分板

  /* ======================== 劇本：把總倍率拆成每一鏢 ======================== */
  var MULS = [[2], [3], [5], [2, 2], [2, 3], [2, 5], [3, 5], [10]];
  var NICE = [1, 2, 3, 5, 8, 10, 12, 15, 18, 20, 25, 30, 40, 50, 60, 80, 100];
  function prodOf(q) { return q.reduce(function (a, b) { return a * b; }, 1); }
  function plan(T, bet) {
    var total = Math.round(bet * T), n0 = rnd() < (T >= 120 ? 0.55 : 0.35) ? 4 : 3, i, j;
    // 加飛鏢：沒有、+1、+2、+1 再 +1（最多投 7 支）
    var extra = pick(T >= 100 ? [[], [1], [2], [1], [2], [1, 1], [1, 2]] : [[], [], [1], [1], [2], [1, 1]]).slice();
    if (n0 === 4 && extra.length === 2) extra.pop();
    var n = n0 + extra.reduce(function (a, b) { return a + b; }, 0), slots = n - extra.length;      // slots = 金額與乘倍一共幾支
    // 乘倍：除得盡、剩下的錢夠分（每筆至少一倍押注）
    var ok = MULS.filter(function (q) { var p = prodOf(q); return total % p === 0 && q.length <= slots - 2 && T / p >= (slots - q.length) * 2.5 && T / p <= (slots - q.length) * 90; });
    var muls = ok.length && rnd() < 0.94 ? pick(ok).slice() : []; if (rnd() < 0.5) muls.reverse();
    var prod = prodOf(muls), sum = total / prod, coins = slots - muls.length, step = sum % bet === 0 && sum / bet >= coins ? bet : 1, w = [], ws = 0, amt = [], left = sum;
    for (i = 0; i < coins; i++) { w[i] = (0.6 + rnd() * 0.8) * (1 + i * 0.45) * (i === coins - 1 ? 1.7 : 1); ws += w[i]; }
    for (i = 0; i < coins - 1; i++) {                       // 盡量用好看的整數（5、8、10、15…倍押注）
      var raw = sum * w[i] / ws / step, best = Math.max(1, Math.round(raw));
      if (step === bet) best = NICE.reduce(function (a, b) { return Math.abs(b - raw) < Math.abs(a - raw) ? b : a; }, 1);
      amt[i] = Math.max(1, Math.min(best, left / step - (coins - 1 - i))) * step; left -= amt[i];
    }
    amt[coins - 1] = left; amt.sort(function (a, b) { return a - b; });
    // 順序：第一支是錢；加飛鏢排在「手上只剩一、兩支」的時候（以為要結束了）；最後一支是最大的錢或最大的乘倍
    var list = [], pool = muls.map(function (x) { return { kind: 'mul', mul: x }; }), last, mid;
    var big = muls.length && rnd() < 0.6 ? pool.splice(muls.indexOf(Math.max.apply(null, muls)), 1)[0] : { kind: 'coin', val: amt.pop() };
    last = big; mid = pool.concat(amt.slice(1).map(function (x) { return { kind: 'coin', val: x }; }));
    for (i = mid.length - 1; i > 0; i--) { j = rnd() * (i + 1) | 0; var tmp = mid[i]; mid[i] = mid[j]; mid[j] = tmp; }
    list = [{ kind: 'coin', val: amt[0] }].concat(mid);
    var have = n0, out = [], ex = extra.slice();
    while (list.length || ex.length) {                      // have = 還沒投的支數（不含這一支之後加的）
      var put = ex.length && (have === 1 || !list.length || (have === 2 && rnd() < 0.55 && out.length));
      if (put) { var x = ex.shift(); out.push({ kind: 'dart', n: x }); have += x - 1; } else { out.push(list.shift()); have--; }
    }
    out.push(last);
    // 圈：金額剛好除得盡的，有機會是三倍圈、雙倍圈（格子上寫的是除過的金額）
    var rings = 0;
    out.forEach(function (t, q) {
      t.ring = rnd() < 0.62 ? 'S' : 's'; t.k = 1; t.base = t.val;
      if (t.kind !== 'coin' || rings > 1) return;
      var u = t.val / bet; if (t.val % 3 === 0 && u >= 6 && u % 3 === 0 && rnd() < 0.42) { t.ring = 'T'; t.k = 3; } else if (t.val % 2 === 0 && u >= 4 && u % 2 === 0 && rnd() < 0.36) { t.ring = 'D'; t.k = 2; }
      if (t.k > 1) { t.base = t.val / t.k; rings++; }
    });
    // 紅心：最後一鏢有一半射在紅心
    var end = out[out.length - 1]; if (end.k === 1 && rnd() < 0.5) end.ring = 'B';
    // 怪招與懸念：第一支、最後一支都是玩家投；中間小丑搶走一、兩支，另外有一支會卡在鐵線上
    var tricks = ['back', 'belly', 'sneeze'], room = [], N = out.length;
    for (i = 1; i < N - 1; i++) room.push(i);
    out.forEach(function (t) { t.by = 'me'; });
    var want = N <= 3 ? 1 : N <= 5 ? 1 + (rnd() < 0.4 ? 1 : 0) : 2, wireN = 1;
    while (want-- > 0 && room.length) { i = room.splice(rnd() * room.length | 0, 1)[0]; out[i].by = tricks.splice(rnd() * tricks.length | 0, 1)[0]; }
    room = room.filter(function (q) { return out[q].k === 1; });
    if (room.length && rnd() < 0.8) out[pick(room)].wire = true;
    return layout({ throws: out, n0: n0, total: total, sum: sum, prod: prod, bet: bet, T: T });
  }
  /* 鏢靶上的 20 格：要射中的那幾格照劇本，其餘是陪襯；旁邊擺得誘人一點（差一格就是 ×5） */
  function layout(P) {
    var B = [], used = {}, bet = P.bet, i, order = [];
    for (i = 0; i < 20; i++) order.push(i);
    for (i = 19; i > 0; i--) { var j = rnd() * (i + 1) | 0, t = order[i]; order[i] = order[j]; order[j] = t; }
    function free(a) { return !used[a] && !used[(a + 1) % 20] && !used[(a + 19) % 20]; }
    P.throws.forEach(function (t) {
      var at = -1;
      for (i = 0; i < 20 && at < 0; i++) if (free(order[i])) at = order[i];
      for (i = 0; i < 20 && at < 0; i++) if (!used[order[i]]) at = order[i];
      t.i = at; if (t.ring === 'B') return;
      used[at] = true; B[at] = cell(t.kind, t.kind === 'coin' ? t.base : t.kind === 'mul' ? t.mul : t.n, bet);
      t.side = rnd() < 0.5 ? 1 : -1;                        // 卡在鐵線上的那一支，線的另一邊是哪一格
    });
    var rest = [], top = Math.max(60, Math.round(P.T / 2)), money = NICE.concat([150, 200, 300]).filter(function (x) { return x <= top * 1.5 && x >= 2; });
    [2, 3, 5].forEach(function (x) { rest.push(['mul', x]); }); [1, 1, 2].forEach(function (x) { rest.push(['dart', x]); });
    for (i = 0; i < 20; i++) if (!B[i]) {
      var near = B[(i + 1) % 20] && used[(i + 1) % 20] || B[(i + 19) % 20] && used[(i + 19) % 20], q = null;
      var pal = function (m) { var a = B[(i + 1) % 20], b = B[(i + 19) % 20]; return !(a && a.kind === m) && !(b && b.kind === m); };
      if (rest.length && (near ? rnd() < 0.5 : rnd() < 0.36)) { var r = rest.filter(function (x) { return pal(x[0]); }); if (r.length) { q = r[rnd() * r.length | 0]; rest.splice(rest.indexOf(q), 1); } }
      if (!q) q = ['coin', bet * (near && rnd() < 0.5 ? pick(money.slice(-4)) : pick(money))];
      B[i] = cell(q[0], q[1], bet);
    }
    P.board = B; var e = P.throws[P.throws.length - 1];
    P.bull = e.ring === 'B' ? cell(e.kind, e.kind === 'coin' ? e.val : e.mul, bet) : cell('mul', P.T >= 150 ? 10 : 5, bet);
    P.outer = cell('coin', Math.max(20, Math.round(P.T / 2)) * bet, bet);
    return P;
  }
  function cell(kind, n) { return { kind: kind, n: n, text: kind === 'coin' ? K.fmtCoin(n) : kind === 'mul' ? '×' + n : '+' + n }; }

  /* ======================== 換場 ======================== */
  function enter(sh) {
    var d = sh.data, D = SG.pub, own = new Set(), G = SG.game, X = SG.darts;
    G.eachInst(function (inst) { own.add(inst.group); });   // 怪物交給 hideOthers（要分辨是誰藏的）
    d.off = SG.gfx.scene.children.filter(function (o) { return o.visible && !o.isLight && !o.userData.fx && !own.has(o) && o !== D.root && o !== X.root && o !== SG.wizard.group && !(D.keep && D.keep(o)); });
    d.off.forEach(function (o) { o.visible = false; });
    D.on = true; D.root.visible = true; D.light(true); X.show(true); X.board.set(d.plan.board, d.plan.bull, d.plan.outer); X.board.reveal(0); if (X.chalk) X.chalk.onSlam = function (s, p, c, big) { slam(d, s, p, c, big); };      // 畫獎項的字要 50 毫秒，趁畫面全黑的時候做
    d.near = cam.near; cam.near = 0.05; cam.updateProjectionMatrix();
    S.solo = sh; d.inside = true; sh.m.size = SIZE;
    d.cast = SG.gfx.shadows; SG.gfx.setShadows(false);      // 酒館的影子由地板自己算（pub.stand），不用為了影子把小丑多畫一遍
    S.late = function (dt) { late(sh, dt); };
    S.list.forEach(function (o) { if (o !== sh) sfx.dropAll(o); });
  }
  function leaveWorld(sh) {
    var d = sh.data, D = SG.pub, X = SG.darts;
    if (!d.inside) return;
    d.inside = false; sh.m.size = d.sz0;
    D.on = false; D.root.visible = false; D.light(false); if (D.reset) D.reset();
    X.reset(); X.show(false);
    d.off.forEach(function (o) { o.visible = true; }); d.off = [];
    cam.near = d.near; cam.updateProjectionMatrix();
    SG.gfx.mComp.uniforms.uVignette.value = d.vig0;
    S.solo = null; S.late = null; S.timeK = 1; sh.grade = null;
    SG.gfx.setShadows(d.cast);
  }

  /* ======================== 小丑：動作、走位、手上的東西 ======================== */
  function info(b, name) { return (b.m.C.clips && b.m.C.clips[name]) || { dur: 1.2, at: {} }; }
  function at(b, name, key, def) { var a = info(b, name).at; return a && a[key] !== undefined ? a[key] : def; }
  function clip(b, name, mix, rate, then) {
    b.rate = rate === undefined ? 1 : rate; b.queue = then || null;
    if (b.c.clip === name) return;
    b.c.clip = name; b.c.t = 0; b.c.mix = mix === undefined ? 0.25 : mix;
  }
  function again(b, name, mix, rate, then) { b.c.clip = ''; clip(b, name, mix, rate, then); }
  /* 這個動作走到第幾秒（真正的動作時間） */
  function passed(b, name, key, def) { return b.c.clip === name && b.c.t >= at(b, name, key, def); }
  function place(b, s) { b.p.set(s[0], 0, s[1]); b.yaw = s[2]; b.mode = 'stand'; b.yawT = null; b.cut = true; }
  /* 換位置的那一幀：怪物的骨架這一幀已經照舊位置算過了，這裡照新位置直接擺好（不混合、不晃），切過去的第一格就在定位 */
  function snap(b) {
    var m = b.m, g = m.inst.group; b.cut = false;
    g.position.copy(b.p); g.rotation.set(0, b.yaw, 0, 'YXZ'); g.scale.setScalar(m.size);
    if (m.inst.nerve) m.inst.nerve.first = true;
    m.C.animate(m.inst, m, 1 / 60); g.updateMatrixWorld(true);
  }
  function walk(b, s, v) { b.mode = 'walk'; b.to.set(s[0], 0, s[1]); b.toYaw = s[2]; b.v = v || 1.5; clip(b, 'walk', 0.25); }
  function spot(b, name, out) { return K.anchor(b.m, name, out); }
  function snd(name, p, o) { o = o || {}; o.x = p.x; o.y = p.y; o.z = p.z; return sfx.play(name, o); }
  function clownStep(sh, dt) {
    var d = sh.data, b = d.b, c = b.c, i = info(b, c.clip);
    if (b.mode === 'walk') {
      A1.subVectors(b.to, b.p); A1.y = 0; var L = A1.length(), s = Math.min(L, b.v * dt);
      b.yaw += wrap(Math.atan2(A1.x, A1.z) - b.yaw) * (1 - Math.exp(-dt * 7));
      if (L < 0.03) { b.mode = 'stand'; b.yawT = b.toYaw; clip(b, 'idle', 0.3); } else {
        b.p.addScaledVector(A1, s / L); var st = (b.m.C.walkStride || 1) * b.m.size, h = Math.floor(b.ph * 2); b.ph += s / st; c.ph = b.ph * TAU;
        if (Math.floor(b.ph * 2) !== h) { snd('clown.step', b.p); if (rnd() < 0.6) snd('clown.bell', b.p, { gain: 0.5 }); }
      }
    }
    if (b.yawT !== null) b.yaw += wrap(b.yawT - b.yaw) * (1 - Math.exp(-dt * 6));
    c.t += dt * b.rate;
    if (i.loop) { if (b.queue && b.queue.length && c.t >= i.dur) nextClip(b); } else if (c.t >= i.dur) { if (b.queue && b.queue.length) nextClip(b); else if (b.mode !== 'walk' && !b.hold) clip(b, 'idle', 0.35); }
    c.look = b.look; c.lookK = damp(c.lookK, b.look ? b.lookK : 0, 7, dt); c.mood = b.mood; c.moodK = damp(c.moodK, b.mood ? 1 : 0, 9, dt); c.hold = b.grip;
    var f = b.m.data.flight; f.x = b.p.x; f.y = b.p.y; f.z = b.p.z; f.yaw = b.yaw; b.m.x = b.p.x; b.m.y = 0; b.m.z = b.p.z; b.m.yaw = b.yaw;
  }
  function nextClip(b) { var q = b.queue.shift(), r = b.queue; again(b, q[0], q[1] === undefined ? 0.25 : q[1], q[2] || 1, r); }
  /* 手上的東西：b.item = { set(pos, quat), side }，鏡頭定案之後擺（late） */
  function gripM(b, side, out) { if (b.m.C.grip) return b.m.C.grip(b.m.inst, side, out); K.anchor(b.m, side === 'L' ? 'pinchL' : 'pinchR', A5); return out.makeRotationY(b.yaw + Math.PI).setPosition(A5); }
  function carry(d, i, side) { d.item = { i: i, side: side || 'R' }; d.b.grip = 'dart'; }
  function dropItem(d) { d.item = null; d.b.grip = null; }

  /* ======================== 鏡頭 ======================== */
  function shake(d, k) { d.shk = Math.max(d.shk, k); }
  /* 一個機位：fn(k, P, Q, t) 每幀決定位置、看哪裡，回傳側傾；o = { fov（數字或 fn(k)）, dur, b = 從現在的畫面花幾秒接過去, wiz = 看得到巫師 } */
  function shot(sh, fn, o) {
    var d = sh.data, c = sh.camShot; o = o || {};
    d.shot = { fn: fn, fov: o.fov || 36, dur: o.dur || 2, t: 0, b: o.b || 0, wiz: !!o.wiz, p0: c.pos.clone(), q0: c.tgt.clone(), f0: c.fov, r0: c.roll }; d.fp = false;
  }
  function fixed(sh, s, o) { o = o || {}; var g = o.push || 0; shot(sh, function (k, P, Q) { P.copy(s.p).lerp(s.q, g * k); Q.copy(s.q); return 0; }, { fov: s.fov, dur: o.dur || 3, b: o.b }); }
  function eye(d) { d.shot = null; d.fp = true; }
  function kick(d, x, y, z, roll, fov) { d.ev.x += x; d.ev.y += y; d.ev.z += z; d.rv += roll || 0; d.fk += fov || 0; }
  function punch(d, stop, slow, k) { d.stop = Math.max(d.stop, stop); d.slow = d.slowT = slow; d.slowK = k; }
  function camStep(sh) {
    var d = sh.data, dt = d.real, c = sh.camShot, t = d.rt, s = d.shot, sk = d.shk;
    d.shk *= Math.exp(-dt * 5.5);
    if (S.wiz) S.wiz.show = s ? s.wiz : d.field;
    if (s) {
      s.t += dt; var k = clamp(s.t / s.dur, 0, 1), r = s.fn(k, c.pos, c.tgt, s.t) || 0, f = typeof s.fov === 'function' ? s.fov(k) : s.fov;
      if (s.b && s.t < s.b) { var e = ss(0, 1, s.t / s.b); c.pos.lerpVectors(s.p0, A5.copy(c.pos), e); c.tgt.lerpVectors(s.q0, A5.copy(c.tgt), e); f = lerp(s.f0, f, e); r = lerp(s.r0, r, e); }
      c.fov = f; c.roll = r; jitter(c, sk * 0.7 + 0.035, t); return;
    }
    var n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, i;
    for (i = 0; i < n; i++) {
      d.ev.addScaledVector(d.eo, -62 * h).multiplyScalar(Math.exp(-11 * h)); d.eo.addScaledVector(d.ev, h);
      d.rv += (-d.roll * 60 - d.rv * 11) * h; d.roll += d.rv * h; d.fk += -d.fk * 6 * h;
    }
    K.camSpring(d.look, d.lookV, d.lookT, d.lom, dt); d.fov = damp(d.fov, d.fovT, 4.2, dt);
    var q = 1 - 0.75 * d.fc;                                // 瞄準時屏住呼吸：晃動變小
    d.lean.lerp(d.leanT, 1 - Math.exp(-dt * 5.5));            // 往前傾身（去拿桌上的鏢），拿好再站直
    c.pos.set(EYE.x + d.lean.x + d.eo.x + Math.sin(t * 0.9) * 0.012 * q, EYE.y + d.lean.y + d.eo.y + Math.sin(t * 1.7) * 0.014 * q, EYE.z + d.lean.z + d.eo.z);
    c.tgt.copy(d.look); c.fov = d.fov + d.fk; c.roll = d.roll + Math.sin(t * 0.7) * 0.005 * q; jitter(c, sk + d.trem, t);
  }
  function jitter(c, k, t) {
    if (k < 0.002) return;
    var L = c.pos.distanceTo(c.tgt) * 0.02 * k, a = k > 0.1 ? 1 : 0.35;      // 平常只是手持攝影機一點點的飄
    A5.set(Math.sin(t * 61 * a) + 0.6 * Math.sin(t * 37 * a + 1), Math.sin(t * 53 * a + 2) + 0.6 * Math.sin(t * 29 * a), Math.sin(t * 47 * a + 4));
    c.tgt.addScaledVector(A5, L); c.pos.addScaledVector(A5, 0.012 * k); c.roll += Math.sin(t * 43 * a) * 0.008 * k;
  }

  /* ======================== 飛鏢的飛行 ========================
   * f = { i 第幾支、a 起點、b 終點、dur 秒、t、arc 拋高多少、cam 跟拍方式 0..2 }。姿態照速度方向，一路自轉 */
  function flyPos(f, k, out) { out.lerpVectors(f.a, C, k); A4.subVectors(f.b, C); out.addScaledVector(A4, k * k); out.y += f.arc * 4 * k * (1 - k); return out; }      // 前半段都朝靶心，後半才偏到落點：太早看不出會射中哪裡
  function launch(sh, i, a, b, dur, o) { var d = sh.data; o = o || {}; d.fly = { i: i, a: a.clone(), b: b.clone(), dur: dur, t: 0, arc: o.arc === undefined ? 0.1 : o.arc, spin: o.spin || 14, tail: 0, land: o.land || null }; d.held = false; SG.darts.dart(i).show(true, d.kind[i]); }
  function flyStep(sh, dt) {
    var d = sh.data, f = d.fly; if (!f || f.done) return;
    f.t += dt; var k = clamp(f.t / f.dur, 0, 1);
    flyPos(f, k, A1); flyPos(f, Math.max(0, k - 0.02), A2); flyPos(f, Math.min(1, k + 0.02), A3); A3.sub(A2).normalize();
    SG.darts.dart(f.i).pose(A1, A3, f.t * f.spin); f.pos = f.pos || v3(); f.pos.copy(A1); f.dir = f.dir || v3(); f.dir.copy(A3);
    if (k >= 1) { f.done = true; if (f.land) f.land(); }
  }
  /* 慢動作跟拍：從鏢尾後面繞到側面，再看著靶面逼近 */
  function follow(sh, side, dur) {
    var d = sh.data;
    shot(sh, function (k, P, Q) {
      var f = d.fly, p = f.pos || f.a, e = ss(0, 1, k); A1.copy(f.dir || A2.subVectors(f.b, f.a).normalize()); A2.crossVectors(A1, UP).normalize(); A3.crossVectors(A2, A1);
      P.copy(p).addScaledVector(A1, lerp(-0.62, -0.30, e)).addScaledVector(A2, side * lerp(0.10, 0.52, Math.sin(e * Math.PI * 0.62))).addScaledVector(A3, lerp(0.16, 0.07, e));
      Q.copy(p).addScaledVector(A1, lerp(0.7, 0.10, ss(0, 0.6, k))); P.z = Math.max(P.z, C.z + 0.3); return side * lerp(0.10, -0.06, e);
    }, { fov: function (k) { return lerp(50, 38, ss(0, 1, k)); }, dur: dur });
  }

  /* ======================== 分數 ======================== */
  function toScreen(p) { cam.project2(p.x, p.y, p.z, PR); return PR[3] > 0.05; }
  function fling(d, o) { o.t = 0; d.flies.push(o); }
  function flyNums(sh) {
    var d = sh.data, i;
    for (i = d.flies.length - 1; i >= 0; i--) {
      var f = d.flies[i]; f.t += d.real; if (f.t < f.wait + 0.55) continue;
      d.flies.splice(i, 1);
      if (f.mul) { d.mult *= f.mul; d.multT = d.rt; sfx.play('dart.mul'); shake(d, 0.35); } else if (f.val) { d.score += f.val; d.scoreT = d.rt; sfx.play('duel.score'); } else if (f.dart) { d.dartT = d.rt; }
      if (!f.dart) chalk(d);
      if (SG.overlay) SG.overlay.coinBurst(f.mul ? 830 : 500, 650, f.mul ? 16 : 10, 0.5);
    }
    if (d.sShow < d.score) { var st = Math.max(1, (d.score - d.sShow) * Math.min(1, d.real * 9)); d.sShow = Math.min(d.score, d.sShow + st); }
  }

  /* ======================== 流程 ======================== */
  var PH = {};
  function go(d, name) { d.ph = name; d.t0 = null; d.f = {}; }
  function once(d, k) { if (d.f[k]) return false; d.f[k] = true; return true; }
  /* 小丑的心情：一開始得意，越輸越慌 */
  function nerve(d) { return clamp((d.ti + 1) / Math.max(2, d.plan.throws.length), 0, 1); }

  /* ---------- 原本的場地：球砸頭 → 賊笑 → 打開袋子給你看：裡面是一面鏢靶、三支飛鏢 → 飛進去 ---------- */
  PH.hit = function (sh, d, u, dt) {
    var b = d.b, W = SG.CFG.wizard, sz = sh.m.size, z = sz / SIZE, s = d.side, br = 1.3, db = (at(b, 'bonk', 'b4', 2.6) + 0.42) / br, dg = 1.25, i;
    if (once(d, 'a')) {
      again(b, 'bonk', 0.12, br); b.yawT = Math.atan2(W.x - b.p.x, W.z - b.p.z); snd('clown.gasp', b.p); punch(d, 0.05, 0.7, 0.3); shake(d, 0.6);
      A1.set(Math.sin(b.yawT), 0, Math.cos(b.yawT)); var F = d.F = A1.clone(), E = d.E = v3(A1.z * s, 0, -A1.x * s), p0 = b.p.clone();
      shot(sh, function (k, P, Q) { P.copy(p0).addScaledVector(F, (5.3 - 0.7 * k) * z).addScaledVector(E, (1.7 - 0.5 * k) * z); P.y = (0.75 + 0.2 * k) * z; Q.copy(p0); Q.y = 1.28 * sz; return 0.02; }, { fov: 44, dur: db, b: 0.55 });
      b.look = null;
    }
    for (i = 0; i < 5; i++) if (passed(b, 'bonk', 'b' + i, 0.7 + i * 0.22) && once(d, 'k' + i)) { spot(b, 'head', A1); snd('clown.bonk', A1, { pitch: 1 - i * 0.05 }); shake(d, 0.22 + i * 0.05); SG.fx.burst(A1.x, A1.y + 0.35, A1.z, 5, 0.6, 2.2, 0.5, 0.05, [0.5, 0.42, 0.3], 6, 0.03, 0.4); }
    if (u > db && once(d, 'g')) {
      again(b, 'grin', 0.22, 1.25); b.c.t = 0.45; b.look = cam.position; b.lookK = 1; var q0 = v3();
      shot(sh, function (k, P, Q) { spot(b, 'head', A1); if (!q0.x) q0.copy(A1); q0.lerp(A1, 0.1); P.copy(q0).addScaledVector(d.F, lerp(2.7, 1.75, ss(0, 1, k)) * z).addScaledVector(d.E, 0.35 * z); P.y = q0.y - 0.22 * z; Q.copy(q0); Q.y -= 0.05; return -0.05 * k; }, { fov: 36, dur: dg + 0.2, b: 0.4 });
    }
    if (u > db + 0.4 && once(d, 'h')) snd('clown.giggle', b.p);
    if (u > db + dg && once(d, 'o')) {
      again(b, 'openbag', 0.2, 1.35); b.grip = 'bag'; b.hold = true; d.nest = { t: 0, o: at(b, 'openbag', 'open', 1.45) / 1.35, p: v3(), a: v3(), s: 1 }; S.late = function (dt) { late(sh, dt); };
      var N = d.nest, off = v3(), rd = v3(), H = 1.55 * z;
      shot(sh, function (k, P, Q, t) {                      // 先看他從腰上拿起來，再移到袋口正前方，停一下看清楚裡面；最後他整個人撲過來，袋子罩住鏡頭
        var e = ss(0.75, 1.45, t), f = Math.pow(clamp((t - DIVE) / (OPEN - DIVE), 0, 1), 1.7);
        spot(b, 'pouch', A1); spot(b, 'head', A2);
        P.copy(A1).addScaledVector(d.F, 3.1 * z).addScaledVector(d.E, 0.3 * z); P.y += 0.75 * z; Q.copy(A1).lerp(A2, 0.55);
        off.copy(N.p).addScaledVector(N.a, lerp(H, -0.10 * N.s, f) - 0.12 * z * ss(1.2, DIVE, t) * (1 - f)); rd.copy(N.p).addScaledVector(N.a, -0.27 * N.s); rd.y += 0.32 * z * (1 - ss(0, 0.45, f));
        P.lerp(off, e); Q.lerp(rd, e); return -0.03 * (1 - e) + 0.10 * f * f;
      }, { fov: function (k) { var t = k * 9; return lerp(lerp(40, 44, ss(0.75, 1.45, t)), 60, ss(DIVE, OPEN, t)); }, dur: 9, b: 0.3 });
    }
    if (!d.nest) return;
    var q = (d.nest.t += d.real), no = d.nest.o;
    if (q > no - 0.12 && once(d, 'bo')) { sfx.play('dart.bagopen'); b.mood = 'happy'; }
    if (q > no + 0.25 && once(d, 'lg')) snd('clown.giggle', b.p);
    if (q > DIVE) b.p.addScaledVector(d.F, 1.7 * z * 1.6 * clamp((q - DIVE) / (OPEN - DIVE), 0, 1) * d.real / (OPEN - DIVE));      // 撲過來
    if (q > DIVE + 0.18 && once(d, 'w')) sfx.play('dart.bagclose');
    d.blk = ss(OPEN - 0.17, OPEN - 0.01, q);                 // 袋口整個過了鏡頭才暗下來
    if (q >= OPEN) { b.hold = false; go(d, 'dig'); }
  };
  var DIVE = 2.10, OPEN = 2.66, SQ = 0.62;                  // 幾秒開始撲過來、幾秒整個罩住；袋子壓扁成幾倍深（後面就是他的肚子）
  /* 他手上那個打開的袋子：右手一抓住袋口，袋子就跟著那個拳頭；左手抓住另一邊之後，袋口的左右兩角都在拳頭裡，拉開、朝著鏡頭 */
  function nestStep(d) {
    var b = d.b, X = SG.darts, N = d.nest, t = b.c.t, z = b.m.size / SIZE, g = at(b, 'openbag', 'grab', 0.62), l = at(b, 'openbag', 'left', 1.18), e = ss(l, l + 0.34, t), o = ss(l + 0.06, l + 0.46, t), s0 = 0.75 * z;
    b.c.bag = t > g ? 0 : 1; if (b.c.bag) return;
    X.bag.nest(true); X.bag.show(true); X.bag.open = lerp(0.05, 1, o); spot(b, 'handR', HR); spot(b, 'handL', HL);
    // 提著：脖子在拳頭裡，袋身垂在下面，手一動就往後甩
    if (!N.h) { N.h = HR.clone(); N.v = v3(); N.sw = v3(); N.sv = v3(); } if (d.real > 0) { A1.copy(HR).sub(N.h).multiplyScalar(1 / d.real); N.h.copy(HR); A2.copy(A1).sub(N.v); N.v.copy(A1); N.sv.addScaledVector(A2, -0.22 / z).addScaledVector(N.sw, -70 * d.real).multiplyScalar(Math.exp(-6 * d.real)); N.sw.addScaledVector(N.sv, d.real); N.sw.y = 0; if (N.sw.length() > 0.5) N.sw.setLength(0.5); }
    N.a.copy(UP).addScaledVector(N.sw, -1).normalize(); N.p.copy(HR).addScaledVector(N.a, 0.045 * s0);
    var w = HR.distanceTo(HL) / 2; A3.copy(d.F).multiplyScalar(0.93).addScaledVector(UP, 0.36).normalize(); N.a.lerp(A3, e).normalize(); N.p.lerp(A1.copy(HR).add(HL).multiplyScalar(0.5).addScaledVector(A3, 0.02 * z), e); N.s = lerp(s0, clamp(w / 0.190, 0.8 * z, 2.1 * z), e);
    A1.crossVectors(UP, d.F).normalize(); A2.crossVectors(A1, N.a).normalize(); A1.crossVectors(N.a, A2); M4.makeBasis(A1, N.a, A2); Q4.setFromRotationMatrix(M4);
    var sy = lerp(1, SQ, ss(0, 0.6, e)), lo = 0.2, i; if (inBelly(b, N, sy)) { for (i = 0; i < 9; i++) { var md = (lo + sy) / 2; if (inBelly(b, N, md)) sy = md; else lo = md; } sy = lo; }      // 袋底頂到肚子就被壓扁，不會穿進去
    X.bag.place(N.p, Q4, N.s, sy); X.bag.grab(HR, 0.6 + 0.4 * e, HL, ss(l - 0.05, l + 0.04, t)); X.bag.darts(ss(l + 0.06, l + 0.42, t));
  }
  var HR = v3(), HL = v3();
  function inBelly(b, N, sy) {                              // 袋底（中心與上下左右）有沒有碰到肚子；A1、A2 = 袋子的左右、前後
    for (var i = 0; i < 5; i++) {
      A5.copy(N.p).addScaledVector(N.a, -0.50 * N.s * sy).addScaledVector(A1, i === 1 ? 0.13 * N.s : i === 2 ? -0.13 * N.s : 0).addScaledVector(A2, i === 3 ? 0.13 * N.s : i === 4 ? -0.13 * N.s : 0);
      var c = Math.cos(b.yaw), s = Math.sin(b.yaw), z = b.m.size, dx = A5.x - b.p.x, dz = A5.z - b.p.z, x = (dx * c - dz * s) / z / 0.49, y = (A5.y / z - 0.985) / 0.44, w = ((dx * s + dz * c) / z - 0.135) / 0.50; if (x * x + y * y + w * w < 1) return true;
    }
    return false;
  }

  /* ---------- 正身站著掏袋子：橡皮雞 → 往後丟 → 飛鏢 ---------- */
  PH.dig = function (sh, d, u, dt) {
    var b = d.b, X = SG.darts, r = 1.12, LEAD = 0.80;       // LEAD：黑暗裡鏢靶先亮，看清楚，退開轉過來，他才開始掏
    if (once(d, 'a')) {
      X.bag.nest(false); d.nest = null; d.field = false; enter(sh); b.c.balls = 0; b.c.bag = 0; b.grip = null; place(b, SPOT.table); S.wiz = { show: false, x: 0.02, y: 0, z: 0.62, yaw: 0 }; sh.grade = [1.05, 1.0, 0.93, 0.12]; d.pubOn = true; d.hush = d.hushT = 0.9;
      
      again(b, 'dig', 0, 0, [['brag', 0.35]]); b.look = cam.position; b.lookK = 1; b.mood = 'happy'; b.cut = true; d.amb = 0.45; d.bagOn = true; X.bag.show(true); X.bag.open = 1;
      var F = v3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), E = v3(F.z, 0, -F.x), p = b.p.clone(), T1 = v3();
      shot(sh, function (k, P, Q, t) {                      // 從紅心前面退開、轉向他 → 正面中景：從肚子到帽子，慢慢往前推
        k = ss(0, 1, (t - LEAD) / (at(b, 'dig', 'out2', 3.5) / r)); spot(b, 'head', T1); P.copy(p).addScaledVector(F, lerp(3.35, 2.85, ss(0, 1, k))).addScaledVector(E, lerp(-0.75, -0.45, k)); P.y = 2.42; Q.copy(p).addScaledVector(F, 0.35); Q.y = lerp(2.12, 2.20, k); Q.lerp(T1, 0.08);
        var e = ss(0.34, 1.15, t), h = ss(0.40, 1.15, t); P.lerpVectors(A1.set(C.x, C.y, C.z + lerp(0.75, 0.95, ss(0, 0.6, t))), A2.copy(P), e); Q.lerpVectors(A1.copy(C), A2.copy(Q), h); P.x -= 0.75 * Math.sin(e * Math.PI); P.z += 0.5 * Math.sin(e * Math.PI); return 0.02 * e + 0.05 * Math.sin(e * Math.PI);
      }, { fov: function (k) { return lerp(58, 38, ss(0.34, 1.15, k * 10)); }, dur: 10 });
    }
    d.blk = 1 - ss(0.10, 0.34, u); if (u > 0.08 && once(d, 'lt')) sfx.play('dart.board', { gain: 0.8 });
    if (u > LEAD * 0.75 && once(d, 'go')) b.rate = r;
    if (passed(b, 'dig', 'deep', 1) && once(d, 'g0')) shake(d, 0.12);
    if (passed(b, 'dig', 'grab', 1.1) && once(d, 'g')) { shake(d, 0.2); b.mood = null; }
    if (passed(b, 'dig', 'grab', 1.1) && b.c.t > at(b, 'dig', 'grab', 1.1) + 0.10 && once(d, 'g1')) { d.gagOn = 'chicken'; sfx.play('dart.pull', { gain: 0.6 }); }
    if (passed(b, 'dig', 'squeak', 1.6) && once(d, 'sq')) { d.gagSq = 1; sfx.play('dart.squeak'); b.mood = 'shock'; sfx.play('pub.laugh', { delay: 0.25, gain: 0.6 }); }
    if (passed(b, 'dig', 'release', 2.3) && once(d, 'tr')) { A1.set(-Math.sin(b.yaw), 0, -Math.cos(b.yaw)); d.gagFly = { p: v3().copy(d.gagP || spot(b, 'handR', A2)), v: v3(A1.x * 2.4, 3.6, A1.z * 2.4), w: 9, t: 0 }; sfx.play('dart.squeak', { pitch: 1.12, gain: 0.7 }); b.mood = 'happy'; }
    if (passed(b, 'dig', 'in1', 2.8) && once(d, 'r2')) sfx.play('dart.rummage');
    if (passed(b, 'dig', 'grab2', 3.2) && once(d, 'g2')) { shake(d, 0.2); d.g2 = true; }
    if (d.f.g2 && b.c.t > at(b, 'dig', 'grab2', 3.2) + 0.08 && once(d, 'p')) { carry(d, 0); X.dart(0).show(true, 'steel'); sfx.play('dart.pull'); }
    if (passed(b, 'dig', 'out2', 3.5)) go(d, 'reveal');
  };

  /* ---------- 一鏡到底：從他手上的飛鏢一路拉開，燈全亮，看見整間酒館 ---------- */
  PH.reveal = function (sh, d, u, dt) {
    var b = d.b, W = SG.pub.shots && SG.pub.shots.wide, dur = 3.3;
    if (once(d, 'a')) {
      var P1 = W ? v3().fromArray(W.p) : v3(-3.2, 3.6, 6.2), Q1 = W ? v3().fromArray(W.q) : v3(0.4, 2.2, -3), F1 = W ? W.fov : 48, PM = v3(-0.9, 3.1, 1.7), P0 = v3(), cv = null;
      shot(sh, function (k, P, Q) {
        var e = ss(0.10, 1, k); spot(b, 'pinchR', A1);
        if (k < 0.12 || !cv) { P0.copy(A1).add(A2.set(-0.32, 0.05, 0.42)); cv = new THREE.QuadraticBezierCurve3(P0.clone(), PM, P1); }
        cv.getPoint(e, P); Q.lerpVectors(A1, Q1, ss(0.18, 0.9, k)); return lerp(0.07, 0, e);
      }, { fov: function (k) { return lerp(42, F1, ss(0.1, 1, k)); }, dur: dur });
      d.amb = 1; d.mus = 1; d.hushT = 0; sfx.play('pub.lamp', { gain: 0.6 }); sfx.play('pub.cheer', { gain: 0.6 }); b.look = null; b.mood = 'happy'; d.item && (d.item.side = 'R');
      shake(d, 0.35);
    }
    if (u > 1.1 && once(d, 'l')) snd('clown.laugh', b.p);
    if (u > dur - 0.1) go(d, 'stick');
  };

  /* ---------- 把飛鏢一支支插在酒桶上；第四支藏在帽子裡 ---------- */
  /* 桌面上插鏢的位置：[離桶心往他那邊多遠, 往旁邊多遠]，他手搆得到、玩家低頭也看得到。pl[i] = 第 i 支插在哪（p 鏢尖、dir 尖端朝哪裡） */
  var SLOT = [[0.32, 0.12], [0.34, -0.02], [0.32, -0.16], [0.34, 0.25], [0.33, -0.29], [0.24, 0.05]], SN = Math.hypot(SPOT.table[0] - BAR.x, SPOT.table[1] - BAR.z), SX = (SPOT.table[0] - BAR.x) / SN, SZ = (SPOT.table[1] - BAR.z) / SN;
  function slot(d, i) {
    for (var s = 0; s < SLOT.length - 1 && d.stock.some(function (j) { return d.pl[j].s === s; }); s++);
    var q = SLOT[s]; return (d.pl[i] = { s: s, p: v3(BAR.x + SX * q[0] + SZ * q[1], BAR.y, BAR.z + SZ * q[0] - SX * q[1]), dir: v3(0, -1, 0) });
  }
  /* 他要去碰桌上的第 i 支：右手的鏢尖剛好落在那一點，身體也轉過去 */
  function reachTo(b, s, dir) { b.c.reach = { p: s.p, dir: dir || null, off: 0.13 }; b.yawT = Math.atan2(s.p.x - b.p.x, s.p.z - b.p.z) - 0.60; b.look = s.p; b.lookK = 0.75; }
  /* 出手：動作走到 rel 那一刻，鏢順著甩的方向飛出去（怪物那邊已經算好：這個方向剛好通到桌上那一點），釘住了回傳 true */
  function toss(sh, name, i, rate) {
    var d = sh.data, b = d.b, T = d.toss, s = d.pl[i], D = SG.darts.dart(i);
    if (!T || T.i !== i) { if (!passed(b, name, 'rel', 0.5) || !b.c.rel) return false; T = d.toss = { i: i, p: b.c.rel.p.clone(), dir: b.c.rel.dir.clone(), u: (b.c.t - at(b, name, 'rel', 0.5)) / rate, dur: 0 }; T.dur = clamp(T.p.distanceTo(s.p) / 6.5, 0.035, 0.12); dropItem(d); snd('dart.throw', T.p, { gain: 0.5, pitch: 1.15 }); }
    else T.u += d.real;
    A1.lerpVectors(T.p, s.p, Math.min(1, T.u / T.dur)); D.pose(A1, T.dir, T.u * 20); if (T.u < T.dur) return false; stab(sh, i); return true;
  }
  function stab(sh, i) {                                    // 鏢尖碰到桌面：釘住
    var d = sh.data, D = SG.darts.dart(i), s = d.pl[i]; dropItem(d); s.err = D.tip.distanceTo(s.p); s.dir.copy(D.dir); D.stick(s.p, s.dir); d.stock.push(i); d.dartT = d.rt; snd('dart.wood', s.p, { pitch: 1 + i * 0.04 }); shake(d, 0.25);
    SG.fx.burst(s.p.x, s.p.y + 0.01, s.p.z, 6, 0.4, 1.2, 0.35, 0.010, [0.34, 0.22, 0.12], 5, 0.02, 0.4);
  }
  function bagOff(d) { SG.darts.bag.show(false); d.bagOn = false; d.b.c.bag = 1; }      // 收起來：換鏡頭的時候袋子回到腰上
  PH.stick = function (sh, d, u, dt) {
    var b = d.b, X = SG.darts, n = Math.min(3, d.plan.n0), i, rate = 1.25, ST = [0, 0.86, 0.86 + 1.38], cl;
    if (once(d, 'a')) {
      d.boardOn = true; d.boardT = d.rt; sfx.play('dart.board');
      shot(sh, function (k, P, Q) { P.set(lerp(-0.95, -0.65, k), 2.55 + 0.08 * k, lerp(1.35, 1.05, k)); Q.set(1.32, 1.96, -1.5); return -0.02; }, { fov: 42, dur: (ST[n - 1] + 1.3) / rate });
    }
    for (i = 0; i < n; i++) {                               // 第一支本來就在手上，後面兩支從袋子裡掏
      cl = i ? 'draw' : 'stickB';
      if (u >= ST[i] / rate && once(d, 's' + i)) { again(b, cl, i ? 0.12 : 0.22, rate); reachTo(b, slot(d, i)); if (!i) { carry(d, 0); X.dart(0).show(true, d.kind[0]); } else sfx.play('dart.rummage', { gain: 0.6 }); }
      if (i && d.f['s' + i] && passed(b, 'draw', 'grab', 0.34) && b.c.t > at(b, 'draw', 'grab', 0.34) + 0.04 && once(d, 'c' + i)) { carry(d, i); X.dart(i).show(true, d.kind[i]); sfx.play('dart.pull', { gain: 0.8 }); }
      if (d.f['s' + i] && !d.f['h' + i] && toss(sh, cl, i, rate)) { once(d, 'h' + i); d.pz = u; }
    }
    if (!d.f['h' + (n - 1)]) return;
    var er = 1.3, end = d.pz + 0.40;
    if (u < end) return;
    if (d.plan.n0 < 4) { bagOff(d); return go(d, 'board'); }
    // 還要再一支：袋子倒過來抖兩下，空的 → 往後一丟
    if (once(d, 'em')) { again(b, 'empty', 0.18, er); b.look = null; b.mood = 'shock'; }
    for (i = 0; i < 3; i++) if (passed(b, 'empty', 's' + i, 0.80 + 0.22 * i) && once(d, 'du' + i)) { sfx.play('dart.rummage', { gain: 1 - 0.2 * i }); if (d.soft) { A1.copy(d.soft.n[0].p); for (var j = 0; j < 7; j++) SG.fx.emit(A1.x + (rnd() - 0.5) * 0.16, A1.y - 0.02, A1.z + (rnd() - 0.5) * 0.10, (rnd() - 0.5) * 0.3, -0.4 - rnd() * 0.5, (rnd() - 0.5) * 0.3, 0.7 + rnd() * 0.4, 0.03, 0.14, 0.055, 0.045, 0.034, SG.fx.S.SMOKE, 1.5, 3, 0, 0.2, 0, undefined, 0, 0.1, 1.2); } }
    if (passed(b, 'empty', 'release', 1.7) && once(d, 'bt')) sfx.play('dart.throw', { gain: 0.5, pitch: 0.7 });
    end += (info(b, 'empty').dur - 0.12) / er;
    // 第四支：亂摸一陣，找不到……從帽子裡抽出金鏢
    var ts = 1.40, hr = 1.35, h0 = 0.25, to = (at(b, 'hatdart', 'out', 0.8) - h0) / hr;
    if (u > end && once(d, 'q')) {
      again(b, 'search', 0.2, 1.7); b.look = null; b.mood = 'shock'; snd('clown.hmm', b.p);
      shot(sh, function (k, P, Q) { spot(b, 'head', A1); P.set(-0.55, 2.6, lerp(1.15, 0.75, k)); Q.set(b.p.x, lerp(2.2, A1.y - 0.16, ss(0.3, 0.9, k)), b.p.z); return 0.02; }, { fov: function (k) { return lerp(44, 41, ss(0.3, 0.9, k)); }, dur: ts + to });
    }
    if (u > end + ts && once(d, 'r')) { again(b, 'hatdart', 0.2, hr); b.c.t = h0; b.mood = 'sly'; b.look = cam.position; b.lookK = 0.8; }
    if (d.f.r && passed(b, 'hatdart', 'grab', 0.75) && once(d, 'gg')) { carry(d, 3); X.dart(3).show(true, 'gold'); X.dart(3).glow(1); sfx.play('dart.pull', { gain: 0.8 }); }      // 指尖一離開帽口，金鏢就在手上
    if (d.f.r && passed(b, 'hatdart', 'out', 0.8) && once(d, 'g')) { sfx.play('dart.plus'); snd('clown.yay', b.p); sfx.play('pub.cheer', { gain: 0.5 }); shake(d, 0.3); b.mood = 'happy'; }
    if (d.f.g && u > end + ts + to + 0.90 && once(d, 'p')) { again(b, 'stick', 0.2, rate); reachTo(b, slot(d, 3)); shot(sh, function (k, P, Q) { P.set(-0.7, 2.6, 1.1); Q.set(1.32, 1.96, -1.5); return -0.02; }, { fov: 42, dur: 1, b: 0.3 }); }
    if (d.f.p && !d.f.z && toss(sh, 'stick', 3, rate)) { once(d, 'z'); d.pz = u; }
    if (d.f.z && u > d.pz + 0.35) go(d, 'board');
  };

  /* ---------- 彈指：燈暗、靶燈亮，鏢靶翻成獎項 ---------- */
  PH.board = function (sh, d, u, dt) {
    var b = d.b, X = SG.darts, P = d.plan, ts = at(b, 'snap', 'snap', 0.5), rv = 1.8;
    if (once(d, 'a')) {
      b.yawT = SPOT.table[2]; again(b, 'snap', 0.2); b.look = C; b.lookK = 1; b.mood = 'sly';
      shot(sh, function (k, Pp, Q) { Pp.set(lerp(-0.75, -0.9, k), 2.45, lerp(1.25, 1.0, k)); Q.set(1.12, 2.62, -2.4); return 0; }, { fov: 44, dur: 1.2 });
    }
    if (passed(b, 'snap', 'snap', 0.5) && once(d, 's')) { sfx.play('clown.snap'); sfx.play('pub.lamp', { delay: 0.05 }); d.hushT = 1; d.sn = u; }
    if (!d.f.s) return;
    var v = u - d.sn;
    if (v > 0.38 && once(d, 'c')) { shot(sh, function (k, Pp, Q) { var e = ss(0, 1, k); Pp.set(lerp(1.0, 0, e), lerp(2.35, FRONT.p.y, e), lerp(0.2, FRONT.p.z, e)); Q.lerpVectors(A1.set(0.1, 2.7, -4), FRONT.q, e); return lerp(0.03, 0, e); }, { fov: function (k) { return lerp(40, FRONT.fov, ss(0, 1, k)); }, dur: 1.0 }); }
    var k = clamp((v - 0.95) / rv, 0, 1); X.board.reveal(k);
    var step = Math.floor(k * 20); if (step !== d.rvS && k > 0 && k < 1) { d.rvS = step; sfx.play('dart.reveal'); }
    if (k >= 1 && once(d, 'e')) { sfx.play('dart.revealend'); shake(d, 0.3); d.rvE = v; chalk(d); sfx.play('pub.gasp', { gain: 0.6 }); }
    if (d.f.e && v > d.rvE + 1.1) next(sh, d);                // 留時間讓玩家看清楚
  };
  function chalk(d) {
    var P = d.plan, W = SG.darts.chalk; if (!W) return;
    W.write(-1, sumRows(d.score, d.mult)); W.write(1, [{ label: '紅心', num: P.bull.text, hue: 1 }, { label: '外紅心', num: P.outer.text, hue: 2 }]);
  }
  function sumRows(score, mult, big) { var r = [{ label: '分數', num: K.fmtCoin(score), hue: 0, big: big || 0 }]; if (mult > 1) r.push({ label: '乘倍', num: '×' + mult, hue: 2, big: 1 }); return r; }
  /* 兩側看板的中獎表演：右邊先轉出這一鏢中了什麼、砸下，左邊的分數再跟著轉、砸下（剛好對準獎項飛進計分板的那一刻）；三倍圈、雙倍圈多一段「×3」再合計 */
  function signWin(d, t, f) {
    var W = SG.darts.chalk; if (!W) return; var arr = f.wait + 0.55, end = arr - W.SPIN, hue = t.kind === 'mul' ? 2 : t.kind === 'dart' ? 3 : 0, name = t.kind === 'mul' ? '乘倍' : t.kind === 'dart' ? '加鏢' : '中獎', big = f.big ? 1 : 0;
    var one = { label: name, num: f.text.replace(/^X/, '×'), hue: hue, big: big }, sum = { label: name, num: f.sum, hue: hue, big: 1 }, at = function (s, fn) { d.sg.push({ at: d.rt + s, fn: fn }); };
    W.win(1, [one]); roll(0);
    if (f.k > 1) { at(0.36, function () { W.win(1, [one, { label: '加倍', num: '×' + f.k, hue: 2, big: 1 }]); }); at(end, function () { W.win(1, [sum]); }); }
    if (f.dart) return;
    at(end, function () { W.write(-1, sumRows(d.score + (f.val || 0), d.mult * (f.mul || 1), big)); roll(0); });
  }
  function roll(s) { for (var i = 0; i < 5; i++) sfx.play('dart.reveal', { gain: 0.34 - 0.03 * i, delay: s + 0.05 + 0.10 * i }); }      // 數字轉的喀噠聲
  function slam(d, s, p, c, big) {                          // 數字砸在看板上：整面震一下、噴火花
    if (!d.inside) return; shake(d, big ? 0.42 : 0.24); SG.darts.board.shake(big ? 0.9 : 0.55); sfx.play('hit', { gain: big ? 0.5 : 0.34, pitch: 0.55 });
    SG.fx.burst(p.x, p.y, p.z + 0.03, big ? 22 : 12, 0.9, big ? 3.4 : 2.4, 0.5, 0.013, [c[0] * 2 + 0.5, c[1] * 2 + 0.4, c[2] * 2 + 0.3], 4, 0.06, 0.7);
  }

  /* ---------- 下一鏢 ---------- */
  function next(sh, d) {
    d.ti++; var t = d.t = d.plan.throws[d.ti]; if (SG.darts.chalk && t) SG.darts.chalk.back(1);
    if (!t) return go(d, 'finale');
    t.last = d.ti === d.plan.throws.length - 1;
    var me = t.by === 'me', i = choose(d); d.stock.splice(d.stock.indexOf(i), 1); d.cur = i; t.dart = i; d.used[i] = true; d.held = true;
    hitPoint(d, t); d.fc = 0;
    go(d, me ? (t.last ? 'hush' : 'take') : 'fetch');
  }
  function choose(d) {                                  // 兩個人的右手都從右邊伸過來：先拿最右邊的，手才不會越過別支；金鏢留到最後
    var best = d.stock[0], bs = 1e9; d.stock.forEach(function (i) { var p = d.pl[i].p, s = -p.x + (d.kind[i] === 'gold' ? 5 : 0); if (s < bs) { bs = s; best = i; } }); return best;
  }
  function hitPoint(d, t) {                                 // 插在哪裡：射中大單區的，插在格子的角落，讓開那一格的字（等一下要瞇牌）
    var X = SG.darts, r = t.ring, n, c, best = -1; t.p = t.p || v3();
    if (r === 'S') { for (n = 0; n < 14 && best < 7; n++) { X.board.at(t.i, r, (0.25 + 0.5 * rnd()) * (rnd() < 0.5 ? 1 : -1), (0.70 + 0.16 * rnd()) * (n % 3 === 2 ? -1 : 1), A2); c = X.board.clear(t.i, A2); if (c > best) { best = c; t.p.copy(A2); } } }
    else X.board.at(t.i, r, (rnd() - 0.5) * (r === 'B' ? 0.4 : 0.9), (rnd() - 0.5) * 0.4, t.p);
    if (t.wire) { t.wp = v3(); X.board.at(t.i, r, t.side * 1.0, 0.1, t.wp); }      // 先卡在兩格中間的鐵線上
  }
  function stuckDir(out) { return out.set((rnd() - 0.5) * 0.16, 0.10 + rnd() * 0.10, -1).normalize(); }      // 插住的鏢：鏢尾略低或略高、不會一模一樣（尖端朝靶）

  PH.hush = function (sh, d, u, dt) {                       // 最後一鏢之前：「噓——」
    var b = d.b;
    if (once(d, 'a')) {
      place(b, SPOT.beside); b.yaw = -0.35; again(b, 'shush', 0.2); b.look = cam.position; b.lookK = 1; b.mood = 'strain'; d.hushT = 1.0; d.titleS = '最後一鏢'; d.titleT = d.rt + 0.35; d.titleL = 1.3; d.mus = 0.12; d.amb = 0.25;
      sfx.play('pub.hush'); sfx.play('clown.shush', { delay: 0.35 });
      shot(sh, function (k, P, Q) { spot(b, 'head', A1); P.set(A1.x - 0.75, A1.y - 0.1, A1.z + lerp(2.5, 1.85, ss(0, 1, k))); Q.copy(A1); Q.y -= 0.06; Q.x -= 0.18; return 0.03; }, { fov: 34, dur: 1.7 });
    }
    if (u > 0.5 && once(d, 'dr')) { sfx.hold(sh, 'drum', 'dart.drum', { gain: 0.5, fade: 1.2, life: 30 }); }
    if (u > 1.65) go(d, 'take');
  };

  /* ---------- 從酒桶上拔一支 ---------- */
  function chips(p) { SG.fx.burst(p.x, p.y + 0.01, p.z, 8, 0.5, 1.6, 0.4, 0.010, [0.36, 0.24, 0.13], 5, 0.02, 0.5); }
  PH.take = function (sh, d, u, dt) {                       // 玩家：低頭看酒桶 → 伸手捏住 → 拔起來 → 抬頭看靶
    var b = d.b, X = SG.darts, h = X.hand, t = d.t, i = d.cur, s = d.pl[i], v = u * (d.ti ? 1.18 : 1);
    if (once(d, 'a')) {
      place(b, SPOT.beside); b.look = cam.position; b.lookK = 0.8; b.grip = null;
      if (t.last) { again(b, 'cringe', 0.2); b.mood = null; } else { again(b, 'watch', 0.2); b.mood = nerve(d) > 0.5 ? 'strain' : 'sly'; }
      eye(d); d.eo.set(0, 0, 0.06); d.ev.set(0, 0, 0); d.leanT.set(0.44, -0.10, -0.02); d.lean.copy(d.leanT).multiplyScalar(0.72); d.look.copy(s.p).add(A1.set(-0.10, 0.26, 0.02)); d.lookV.set(0, 0, 0); d.lookT.copy(s.p).add(A1.set(-0.05, 0.16, 0)); d.lom = 6; d.fov = 50; d.fovT = 45; d.fc = 0; d.trem = 0;
      h.dart = null; h.at = s; h.aim.copy(C); h.focus = 0; h.show(true); h.set('hide'); h.snap(); X.board.dark(0, 4); X.board.charge(0);
      d.hushT = t.last ? 0.6 : 0.15; if (d.plan.throws.length > 2 && d.mus > 0.5) d.mus = 0.6;
    }
    if (v > 0.03 && once(d, 'r')) h.set('reach');
    if (v > 0.48 && once(d, 'g')) h.set('grab');
    if (v > 0.60 && once(d, 'k')) { h.grip(i, d.kind[i]); X.dart(i).show(false); sfx.play('dart.take'); }
    if (v > 0.68 && once(d, 'p')) h.set('pull');
    if (v > 0.80 && once(d, 'o')) { sfx.play('dart.pull'); snd('dart.wood', s.p, { pitch: 1.5, gain: 0.35 }); chips(s.p); kick(d, 0.05, 0.25, 0.25, 0, 1); d.dartT = d.rt; }
    if (v > 0.98 && once(d, 'u')) { d.lookT.copy(C); d.lom = 6.5; d.leanT.set(0, 0, 0); d.fovT = 42; h.set('hold'); d.hushT = t.last ? 1 : 0.8; }
    if (v > 1.40) go(d, 'aim');
  };
  PH.fetch = function (sh, d, u, dt) {                      // 小丑：自己從桌上拔一支，舉到眼前得意地看一眼，接著演怪招
    var b = d.b, X = SG.darts, i = d.cur, s = d.pl[i], r = 1.3, t0 = 0.12;
    if (once(d, 'a')) {
      place(b, SPOT.table); reachTo(b, s, s.dir); b.yaw = b.yawT; again(b, 'take', 0, r); b.c.t = t0; b.mood = 'sly'; d.hushT = 0.3; snd('clown.hmm', b.p);
      shot(sh, function (k, P, Q) { var e = ss(0, 1, k); P.set(lerp(-0.62, -0.38, e), lerp(2.52, 2.40, e), lerp(1.00, 0.70, e)); Q.set(1.34, lerp(1.92, 2.12, ss(0.45, 1, k)), -1.35); return 0.02; }, { fov: 40, dur: (1.30 - t0) / r });
    }
    if (passed(b, 'take', 'grab', 0.52) && b.c.t > at(b, 'take', 'grab', 0.52) + 0.04 && once(d, 'g')) { s.err2 = 0; carry(d, i); sfx.play('dart.take', { gain: 0.7 }); }
    if (passed(b, 'take', 'out', 0.74) && once(d, 'o')) { sfx.play('dart.pull'); chips(s.p); shake(d, 0.15); b.look = cam.position; b.lookK = 1; b.mood = 'happy'; }
    if (b.c.clip !== 'take' || b.c.t > 1.28) go(d, d.t.by);
  };

  /* ---------- 玩家投：點一下就射。靶下方倒數五秒（數字在中間、讀條繞著它一圈），時間到自動射 ---------- */
  PH.aim = function (sh, d, u, dt) {
    var b = d.b, X = SG.darts, h = X.hand, t = d.t, i = d.cur, rd = d.real, G = SG.game;
    if (once(d, 'a')) {
      h.at = null; h.set('aim'); d.need = true; d.tap = false; d.was = G.firing; d.left = LIMIT; d.sec = LIMIT; d.secT = d.rt; d.fc = 0; d.go = false; d.aimK = 0; d.lookT.copy(C); d.leanT.set(0, 0, 0); d.lom = 5; d.fovT = 42; d.hushT = t.last ? 1 : 0.8;
      sfx.hold(sh, 'focus' + d.ti, 'dart.focus', { gain: 0.9, fade: 0.25, life: 20 });
    }
    d.aimK = ss(0, 0.3, u);
    if (G.firing && !d.was) d.tap = true;                   // 空白鍵；點畫面由 G.pick 收。上一段一直按著的不算
    d.was = G.firing;
    var used, f, n;
    if (!d.go) {
      d.left = Math.max(0, d.left - rd); used = LIMIT - d.left; n = Math.ceil(d.left);
      if (n !== d.sec) { d.sec = n; d.secT = d.rt; if (n > 0 && n <= 3) sfx.play('count'); }
      // 先專心，再隨著時間越來越緊：鏡頭慢慢推近，最後兩秒手開始抖
      f = d.fc = 0.5 * ss(0, 0.9, used) + 0.45 * used / LIMIT; d.fovT = lerp(42, t.last ? 29 : 32, 0.6 * ss(0, 0.8, used) + 0.4 * used / LIMIT); d.trem = (0.025 * f + 0.035 * ss(LIMIT - 2, LIMIT, used)) * (t.last ? 1.6 : 1);
      if (u > 0.15 && (d.tap || d.left <= 0)) { d.go = true; d.goT = d.rt; h.set('cock'); d.need = false; }
    } else f = d.fc = Math.min(1, d.fc + rd * 3);
    // 手與視線都對著靶心，只有呼吸的晃動：看不出會射中哪一格。靶外那一圈燈是剩下的時間
    var big = 0.10 * (1 - 0.8 * f), tt = d.rt; A1.set(Math.sin(tt * 1.7) * big + Math.sin(tt * 3.1 + 1) * big * 0.35, Math.cos(tt * 1.3 + 0.6) * big * 0.9 + Math.sin(tt * 2.6) * big * 0.3, 0);
    d.aimP.copy(C).add(A1); h.aim.copy(d.aimP); h.focus = f; d.lookT.copy(C).lerp(d.aimP, 0.5);
    X.board.charge(d.go ? 1 : Math.min(d.left / LIMIT, u / 0.25)); if (d.go) X.board.tone([1.0, 0.5, 0.035], 0.12); else if (d.left < 2) X.board.tone([1.0, 0.16, 0.03], 0.12);
    if (d.go) {
      var v = d.rt - d.goT, ck = 0.2;
      if (v > ck && once(d, 'th')) { h.set('throw'); sfx.play('dart.throw'); kick(d, 0, -0.25, -0.9, 0.05, -2); }
      if (v > ck + 0.085 && once(d, 'rel')) {
        h.sync(cam); A3.copy(h.tip); h.dart = null; sfx.drop(sh, 'focus' + d.ti); d.trem = 0;
        launch(sh, i, A3, t.wire ? t.wp : t.p, t.last ? 1.6 : d.ti === 0 ? 1.0 : 0.75, { arc: 0.09, spin: 9 });
      }
      if (v > ck + 0.15) { h.show(false); go(d, 'fly'); }
    }
  };

  PH.fly = function (sh, d, u, dt) {
    var f = d.fly, t = d.t;
    if (once(d, 'a')) { sfx.play('dart.fly', { pitch: t.last ? 0.8 : 1, delay: Math.max(0, f.dur - f.t - (t.last ? 1.25 : 1)) }); d.hushT = 1; SG.darts.board.dark(1, 30); SG.darts.board.charge(-1); sfx.play('pub.lamp', { gain: 0.7 }); follow(sh, d.ti % 2 ? 1 : -1, f.dur - f.t); d.slowHold = 0.25; }
    flyStep(sh, d.real);
    if (f.done) { d.slowHold = 0; go(d, 'land'); }
  };

  /* ---------- 命中 ---------- */
  function value(t, bet) { return t.kind === 'coin' ? t.val / bet : t.kind === 'mul' ? t.mul * 12 : 10; }
  function strike(sh, d, t) {                               // 鏢尖碰到靶
    var X = SG.darts, D = X.dart(t.dart); D.stick(t.wire ? t.wp : t.p, stuckDir(A1)); d.stuck[t.dart] = { p: (t.wire ? t.wp : t.p).clone(), d: A1.clone() }; shake(d, t.last ? 0.8 : 0.45);
    sfx.play(t.wire ? 'dart.wire' : t.ring === 'B' ? 'dart.bull' : 'dart.thunk');
    SG.fx.burst(t.p.x, t.p.y, t.p.z + 0.03, 7, 0.5, 1.8, 0.4, 0.012, [0.5, 0.42, 0.28], 5, 0.02, 0.5);
    punch(d, t.last ? 0.10 : 0.05, t.last ? 0.6 : 0.3, 0.35);
  }
  function award(sh, d, t) {                                // 那一格亮起來，獎項飛進計分板
    var X = SG.darts, v = value(t, d.plan.bet), c; X.board.hit(t.i, t.ring); d.won = { t: t, at: d.rt };
    A1.copy(t.p); A1.z += 0.05; toScreen(A1); var x = clamp(PR[0], 330, 950), y = clamp(PR[1] - 64, 120, 470);
    fling(d, { x: x, y: y, text: t.kind === 'coin' ? K.fmtCoin(t.base) : t.kind === 'mul' ? 'X' + t.mul : '+' + t.n, k: t.k, sum: t.kind === 'coin' ? K.fmtCoin(t.val) : null, val: t.val, mul: t.mul, dart: t.kind === 'dart', wait: t.k > 1 ? 1.5 : 0.55, big: v > 25 || t.kind !== 'coin' }); signWin(d, t, d.flies[d.flies.length - 1]);
    sfx.play(t.kind === 'dart' ? 'dart.plus' : 'dart.win');
    c = t.kind === 'mul' ? [2.4, 1.5, 0.35] : t.kind === 'dart' ? [0.5, 1.5, 0.8] : [2.0, 1.1, 0.3];
    if (SG.fx.nova) SG.fx.burst(t.p.x, t.p.y, t.p.z + 0.06, 26, 1.2, 3.2, 0.6, 0.016, c, 3, 0.05, 0.9);
    if (t.kind === 'coin') X.coins.burst(A2.copy(t.p).setZ(t.p.z + 0.1), clamp(4 + v * 0.5, 5, 26) | 0, A3.set(0, 0.6, 1), 0.7);
    sfx.play(v >= 25 || t.kind === 'mul' ? 'pub.cheer' : 'pub.laugh', { delay: 0.15, gain: 0.8 });
    S.flash(1, 0.85, 0.5, clamp(0.05 + v * 0.002, 0.05, 0.16));
  }
  /* ---------- 瞇牌：全靶是黑的，鏡頭貼著射中的那一格，字從右往左一個一個露出來 ---------- */
  function peekCam(d, t, T) {                               // 鏡頭站在字的另一側：鏢尾往外倒，不擋字；也避開之前插著的鏢
    var w = v3().subVectors(t.p, T.p).setZ(0), best = null, bs = 1e9, i, j, q, k, L = 0.42, z = 0.80; if (t.ring === 'B' || w.length() < 0.01) w.set(0, 1, 0); w.normalize();
    for (i = 0; i < 9; i++) {
      var a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35, c = v3(w.x * Math.cos(a) - w.y * Math.sin(a), w.x * Math.sin(a) + w.y * Math.cos(a), 0).multiplyScalar(-0.27).add(T.p), s = Math.abs(a) * 0.6; c.z = T.p.z + z;
      for (q in d.stuck) for (j = 1; j <= 8; j++) { k = d.stuck[q]; A1.copy(k.p).addScaledVector(k.d, -L * j / 8); var e = (c.z - T.p.z) / Math.max(0.05, c.z - A1.z), x = c.x + (A1.x - c.x) * e - T.p.x, y = c.y + (A1.y - c.y) * e - T.p.y; if (Math.abs(x) < T.w / 2 + 0.035 && Math.abs(y) < T.h / 2 + 0.035) s += 1; }
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }
  PH.peek = function (sh, d, u, dt) {
    var t = d.t, X = SG.darts, B = X.board, b = d.b, q = B.slot(t.i, t.ring), k = d.pk;
    if (once(d, 'a')) {
      var T = B.text(q), cp = peekCam(d, t, T), bull = t.ring === 'B', from = bull ? T.p : t.p, z0 = bull ? 0.12 : 0, off = v3().subVectors(cp, T.p);
      k = d.pk = { T: T, n: T.cuts.length, s: 0, at: d.rt, lead: bull ? 0.95 : 0.50, one: t.last ? 0.46 : 0.30, j: -1, hold: 0, end: 0 };
      B.peek(q, 9, 1); d.hushT = 1; k.look = function (kk, P, Q, s) { var e = ss(0, 0.55, s - z0); Q.lerpVectors(from, T.p, e); P.copy(Q).add(off); P.z -= 0.10 * ss(0.3, 2.5, s); return 0.035 * (off.x < 0 ? 1 : -1); };
      if (bull) { d.titleS = '紅心！'; d.titleT = d.rt; d.titleL = 0.85; sfx.play('pub.gasp'); fixed(sh, { p: v3(0.10, C.y + 0.02, C.z + 1.15), q: C, fov: 34 }, { b: 0.25, push: 0.06 }); B.glow(t.i, 'B', 1); }
      else shot(sh, k.look, { fov: 21, dur: 6, b: 0.34 });
    }
    var now = d.rt - k.at, i;
    if (t.ring === 'B' && now > 0.62 && once(d, 'bd')) shot(sh, k.look, { fov: 21, dur: 6 });
    if (now < k.lead) return;
    if (k.end) {                                            // 全部看到了：顏色亮起來，停一下，切到正面給獎
      if (d.rt - k.end > (t.last ? 0.55 : 0.36)) { B.peek(-1, -9, 0); fixed(sh, FRONT, { push: 0.03 }); go(d, 'land'); d.f.a = true; d.wonT = 0.06; }
      return;
    }
    if (k.hold > 0) { k.hold -= d.real; if (k.hold <= 0) { d.b.look = cam.position; shot(sh, k.look, { fov: 19, dur: 6 }); d.shot.t = 3; } return; }
    k.s = Math.min(k.n, k.s + d.real / (k.one * (k.s > k.n - 1 ? 1.5 : 1)) * (SG.game.firing ? 1.8 : 1)); i = Math.min(k.n - 1, Math.floor(k.s));
    if (i !== k.j) {
      k.j = i; sfx.play('dart.reveal'); if (t.last || i === k.n - 1) sfx.play('heartbeat', { gain: 0.8 });
      if (t.last && k.n > 1 && i === k.n - 1 && once(d, 'cl')) {      // 最後一鏢、只剩最前面那個字：先看他從指縫偷看
        k.hold = 1.0; k.s = i; place(b, SPOT.beside); b.yaw = -0.1; again(b, 'cringe', 0); b.c.t = 0.95; b.mood = null; b.look = C; b.lookK = 0.6;
        shot(sh, function (kk, P, Q) { spot(b, 'head', A1); P.set(A1.x - 0.55, A1.y + 0.02, A1.z + lerp(1.65, 1.45, kk)); Q.copy(A1); Q.y -= 0.02; return 0.03; }, { fov: 34, dur: 1.05 }); return;
      }
    }
    var c = k.T.cuts[k.n - 1 - i], e = k.s - i, m = e < 0.62 ? 0.42 * ss(-0.35, 0.62, e) : 0.42 + 0.58 * ss(0.62, 1, e);      // 每個字先露一點點邊，猶豫一下，才整個翻開
    B.peek(q, k.s >= k.n ? -9 : lerp(c[1], c[0], m), 1);
    if (k.s >= k.n) { k.end = d.rt; B.peek(q, -9, 0); B.hit(t.i, t.ring); B.dark(0, 3); sfx.play('dart.revealend'); shake(d, t.last ? 0.5 : 0.3); d.hushT = 0.7; }
  };

  PH.land = function (sh, d, u, dt) {
    var t = d.t, b = d.b, X = SG.darts;
    if (once(d, 'a')) { strike(sh, d, t); return go(d, t.wire ? 'wire' : 'peek'); }
    if (u > d.wonT && once(d, 'w')) award(sh, d, t);
    if (!d.f.w) return;
    var v = u - d.wonT, hold = t.k > 1 ? 2.6 : 1.65;      // 看板的數字砸下、閃完才切鏡
    if (t.last) { if (v > hold + 0.35) go(d, 'finale'); return; }
    if (v > hold && once(d, 'r')) {
      X.board.used(t.i); if (t.kind === 'dart') return go(d, 'more');
      var nx = d.plan.throws[d.ti + 1]; if (nx && (nx.by !== 'me' || d.ti + 1 === d.plan.throws.length - 1)) { return next(sh, d); }
      react(sh, d, t);
    }
    if (d.f.r && v > hold + 1.05) { next(sh, d); }
  };
  /* 小丑的反應：小獎他笑，大獎他抱頭 */
  function react(sh, d, t) {
    var b = d.b, v = value(t, d.plan.bet), bad = v >= 18 || nerve(d) > 0.55; place(b, SPOT.beside); b.yaw = -0.2; b.look = null; d.hushT = 0.35;
    again(b, bad ? 'despair' : 'laugh', 0.12, 1.15); b.mood = bad ? 'shock' : 'happy'; snd(bad ? 'clown.cry' : 'clown.laugh', b.p);
    var s = rnd() < 0.5 ? 1 : -1;
    shot(sh, function (k, P, Q) { spot(b, 'head', A1); P.set(b.p.x - 0.7 * s - 0.2, 2.15 + 0.15 * k, b.p.z + lerp(2.9, 2.45, k)); Q.set(b.p.x - 0.1, lerp(A1.y, 2.1, 0.45), b.p.z); return 0.035 * s; }, { fov: 40, dur: 1.2 });
  }

  /* ---------- 卡在鐵線上：搖搖欲墜 → 小丑屁股撞牆 → 掉進旁邊那一格 ---------- */
  PH.wire = function (sh, d, u, dt) {
    var t = d.t, b = d.b, X = SG.darts, D = X.dart(t.dart), tb = at(b, 'butt', 'bump', 0.7);
    if (once(d, 'a')) {
      sfx.play('pub.gasp'); D.wobble(1); X.board.dark(0, 3);      // 燈亮回來：兩格寫什麼都看得到，懸念是會掉進哪一格
      A1.copy(t.wp); var p = t.wp.clone(), s = t.side; d.slow = d.slowT = 0;
      shot(sh, function (k, P, Q) { P.set(p.x + s * lerp(0.42, 0.30, k), p.y + 0.16, p.z + lerp(0.62, 0.50, k)); Q.copy(p); Q.z += 0.12; return s * 0.06; }, { fov: 40, dur: 1.4 });
    }
    if (u > 0.3 && once(d, 'w')) sfx.play('dart.wobble');
    D.wobble(1 - 0.35 * ss(0, 1.2, u));
    if (u > 1.15 && once(d, 'b')) {                          // 他左看右看，若無其事地用屁股一頂
      place(b, SPOT.beside); d.hushT = 0.4; b.p.x = 1.72; b.p.z = -2.99; b.yaw = 0; again(b, 'butt', 0.15); b.mood = 'sly'; b.look = null;
      shot(sh, function (k, P, Q) { P.set(lerp(0.15, 0.35, k), 2.35, lerp(0.1, -0.3, k)); Q.set(1.0, 2.25, -4); return -0.03; }, { fov: 44, dur: tb + 0.6 });
    }
    if (d.f.b && passed(b, 'butt', 'bump', 0.7) && once(d, 'h')) { snd('clown.boing', b.p); sfx.play('hit', { gain: 0.6, pitch: 0.6 }); shake(d, 1); X.board.shake && X.board.shake(1); D.wobble(1.6); d.bp = u; }
    if (d.f.h && u > d.bp + 0.22 && once(d, 'f')) { fixed(sh, FRONT, { push: 0.03 }); b.p.set(SPOT.beside[0], 0, SPOT.beside[1]); b.cut = true; }      // 站開一點，不要擋到正面機位
    if (d.f.h && u > d.bp + 0.42 && once(d, 'd')) { t.wire = false; d.dropK = 0; d.dropA = t.wp.clone(); d.dd = stuckDir(v3()); sfx.play('dart.drop'); }
    if (d.f.d && !d.f.z) {                                   // 鬆脫、往旁邊一格滑過去、重新插住
      d.dropK = Math.min(1, d.dropK + d.real / 0.26); var k = d.dropK; A1.lerpVectors(d.dropA, t.p, k * k * (3 - 2 * k)); A1.z += 0.16 * Math.sin(k * Math.PI); D.pose(A1, A2.copy(d.dd).setY(d.dd.y + 0.5 * Math.sin(k * Math.PI)).normalize(), 0);
      if (k >= 1 && once(d, 'z')) { strike(sh, d, t); go(d, 'land'); d.f.a = true; d.wonT = 0.12; }
    }
  };

  /* ---------- 加飛鏢：他又得掏出一、兩支 ---------- */
  PH.more = function (sh, d, u, dt) {
    var b = d.b, X = SG.darts, t = d.t, rate = 1.25, sr = 1.25, tg = at(b, 'give', 'out', 0.7), gv = 1.34 / rate, one = gv + 0.92 / sr, i;      // 從耳後變出來亮一下，接著自己丟到桌上
    if (once(d, 'a')) {
      place(b, SPOT.table); b.look = cam.position; b.lookK = 0.7; b.mood = 'sad'; snd('clown.cry', b.p, { gain: 0.7 }); d.base = d.kind.length; d.hushT = 0.25;
      shot(sh, function (k, P, Q) { spot(b, 'head', A1); P.set(lerp(-0.85, -0.55, k), 2.45, lerp(0.95, 0.6, k)); Q.set(1.30, lerp(A1.y - 0.45, 1.93, ss(0, 0.6, k)), -1.55); return 0.02; }, { fov: 43, dur: one * t.n + 0.3 });
    }
    for (i = 0; i < t.n; i++) {
      var q = d.base + i;
      if (u > i * one && once(d, 's' + i)) { again(b, 'give', 0.15, rate); }
      if (u > i * one + tg / rate && once(d, 'o' + i)) { d.kind[q] = rnd() < 0.3 ? 'gold' : 'steel'; carry(d, q); X.dart(q).show(true, d.kind[q]); sfx.play('dart.pull'); if (i === t.n - 1) b.mood = 'happy'; }
      if (u > i * one + gv && once(d, 'k' + i)) { again(b, 'stick', 0.16, sr); reachTo(b, slot(d, q)); }
      if (d.f['k' + i] && !d.f['h' + i] && toss(sh, 'stick', q, sr)) { once(d, 'h' + i); b.look = cam.position; }
    }
    if (d.f['h' + (t.n - 1)] && u > one * t.n + 0.15) { next(sh, d); }
  };

  /* ---------- 小丑的怪招 ---------- */
  function trick(sh, d, name, key, o) {                     // 共用：站到投擲線、拿鏢、演、出手 → 飛行
    var b = d.b, X = SG.darts, i = d.cur, t = d.t;
    if (once(d, 'a')) { place(b, o.at || SPOT.oche); if (o.yaw !== undefined) b.yaw = o.yaw; again(b, name, 0.15, o.rate || 1); b.mood = o.mood || 'sly'; b.look = o.look || null; b.lookK = 1; carry(d, i); X.dart(i).show(true, d.kind[i]); shot(sh, o.cam, { fov: o.fov || 42, dur: o.dur || at(b, name, key, 1) / (o.rate || 1) + 0.5 }); d.hushT = 0.4; snd('clown.hmm', b.p, { delay: 0.2 }); }
  }
  function letGo(sh, d, arc, dur) { var t = d.t; spot(d.b, 'pinchR', A3); if (SG.darts.dart(d.cur).tip) A3.copy(SG.darts.dart(d.cur).tip); dropItem(d); launch(sh, d.cur, A3, t.wire ? t.wp : t.p, dur, { arc: arc, spin: 11 }); sfx.play('dart.throw'); }
  /* 背對鏢靶，帥氣地往肩後一丟。正面吹口哨裝沒事 → 手一往下帶就切到他身側、放慢：繞過肩膀、放手、鏢往身後飛走，都看清楚了才切到飛鏢上 */
  PH.back = function (sh, d, u, dt) {
    var b = d.b;
    trick(sh, d, 'throwback', 'release', { yaw: 0, look: null, fov: 44, cam: function (k, P, Q) { spot(b, 'head', A1); P.set(lerp(1.3, 0.85, k), lerp(1.9, 2.3, k), lerp(3.6, 3.1, k)); Q.set(-0.1, 2.45, -1.2); return 0.03; } });
    if (passed(b, 'throwback', 'wind', 0.95) && b.c.t > 0.99 && once(d, 's')) {
      d.slowHold = 0.42; shot(sh, function (k, P, Q) { var e = ss(0, 1, k); P.set(lerp(2.55, 2.42, e), lerp(3.02, 3.06, e), lerp(-0.55, -0.72, e)); Q.set(-0.12, lerp(3.02, 3.10, e), lerp(0.10, -0.17, e)); return -0.02; }, { fov: 35, dur: 1.45 });
    }
    if (passed(b, 'throwback', 'release', 1.28) && once(d, 'r')) letGo(sh, d, 0.55, 1.25);
    if (d.f.r) { flyStep(sh, d.real * 0.55); if (d.fly.t > 0.36) go(d, 'fly'); }
  };
  PH.belly = function (sh, d, u, dt) {                      // 鏢往上一拋，肚子一頂
    var b = d.b, X = SG.darts, i = d.cur;
    trick(sh, d, 'bellybounce', 'bump', { yaw: Math.PI, mood: 'happy', fov: 42, cam: function (k, P, Q) { P.set(lerp(2.5, 2.1, k), lerp(1.85, 2.05, k), lerp(-3.25, -2.95, k)); Q.set(0.1, lerp(2.5, 2.4, k), -0.2); return -0.03; } });
    var tt = at(b, 'bellybounce', 'toss', 0.6), tb = at(b, 'bellybounce', 'bump', 1.3);
    if (passed(b, 'bellybounce', 'toss', 0.6) && once(d, 't')) { spot(b, 'pinchR', A3); d.tossA = A3.clone(); dropItem(d); sfx.play('dart.throw', { gain: 0.5, pitch: 0.8 }); }
    if (d.f.t && !d.f.r) { var k = clamp((b.c.t - tt) / Math.max(0.1, tb - tt), 0, 1); spot(b, 'belly', A2); A2.z -= 0.12; A1.lerpVectors(d.tossA, A2, k); A1.y += 1.5 * 4 * k * (1 - k) * 0.6; X.dart(i).pose(A1, A4.set(0, Math.cos(k * Math.PI * 4), -Math.sin(k * Math.PI * 4) - 0.01).normalize(), k * 8); }
    if (passed(b, 'bellybounce', 'bump', 1.3) && once(d, 'r')) { spot(b, 'belly', A3); A3.z -= 0.15; snd('clown.boing', b.p); shake(d, 0.5); b.c.belly = 1; launch(sh, i, A3, d.t.wire ? d.t.wp : d.t.p, 0.85, { arc: 0.25, spin: 16 }); go(d, 'fly'); }
  };
  PH.sneeze = function (sh, d, u, dt) {                     // 認真瞄準……哈啾！
    var b = d.b;
    trick(sh, d, 'sneeze', 'burst', { yaw: Math.PI, mood: 'strain', look: C, fov: function (k) { return lerp(40, 30, ss(0, 0.7, k)); }, cam: function (k, P, Q) { spot(b, 'head', A1); P.set(lerp(-1.9, -1.15, ss(0, 0.8, k)), A1.y - 0.05, lerp(-2.2, -1.75, k)); Q.copy(A1); Q.z -= 0.1; return 0.04 * k; } });
    if (u > at(b, 'sneeze', 'burst', 1.4) - 0.75 && once(d, 's')) snd('clown.sniff', b.p);
    if (passed(b, 'sneeze', 'burst', 1.4) && once(d, 'r')) { snd('clown.sneeze', b.p); shake(d, 1); spot(b, 'mouth', A1); for (var i = 0; i < 26; i++) SG.fx.emit(A1.x, A1.y, A1.z - 0.1, (rnd() - 0.5) * 1.6, (rnd() - 0.2) * 1.2, -2.5 - rnd() * 4, 0.5 + rnd() * 0.4, 0.03, 0.10, 0.10, 0.10, 0.11, SG.fx.S.SMOKE, 1.5, 3, 0, 0.2, 0, undefined, 0, 0.1, 1.2); letGo(sh, d, 0.35, 0.95); sfx.play('pub.laugh', { delay: 0.2 }); go(d, 'fly'); }
  };

  /* ---------- 終局：靶心噴金幣，淹到肚子 → 結算 → 碰杯、啤酒潑滿鏡頭 ---------- */
  PH.finale = function (sh, d, u, dt) {
    var b = d.b, X = SG.darts, W = SG.pub.shots || {}, ms = 0.55, sit = 1.0;
    if (once(d, 'a')) {
      sfx.drop(sh, 'drum'); d.mus = 1.15; d.amb = 1; d.hushT = 0; sfx.play('dart.jackpot'); sfx.play('pub.bigcheer'); shake(d, 1.2); d.burst = 0; S.flash(1, 0.86, 0.5, 0.22);
      place(b, SPOT.center); b.yaw = 0; again(b, 'despair', 0.1); b.mood = 'shock'; b.look = C; b.lookK = 0.4; if (X.chalk) X.chalk.party(1);
      sfx.hold(sh, 'flood', 'dart.coins', { gain: 1, fade: 0.2, life: 12 });
      shot(sh, function (k, P, Q) { var e = ss(0, 1, k); P.set(lerp(-0.7, -1.5, e), lerp(2.3, 3.0, e), lerp(0.6, 2.9, e)); Q.set(lerp(0.45, 0.5, e), lerp(2.5, 1.9, e), -3); return lerp(-0.04, 0.02, e); }, { fov: function (k) { return lerp(48, 44, k); }, dur: 3.2 });
    }
    d.burst = Math.min(1, u / 0.5); X.board.burst(d.burst * (1 - ss(2.5, 3.4, u)));
    if (u < 2.6) X.coins.flood(C, A1.set(0.25 + 0.2 * Math.sin(u * 5), 0.35, 1), 1);
    if (u > ms && once(d, 's')) { again(b, 'sit', 0.15); b.hold = true; b.mood = 'shock'; snd('clown.whee', b.p); }
    if (passed(b, 'sit', 'land', 0.6) && once(d, 'l')) { snd('clown.flop', b.p); shake(d, 0.8); X.coins.burst(A1.set(b.p.x, 0.6, b.p.z), 40, A2.set(0, 1, 0.2), 1); }
    if (u > 2.6 && once(d, 'q')) { sfx.drop(sh, 'flood'); b.mood = 'happy'; snd('clown.laugh', b.p); b.look = cam.position; b.lookK = 1; }
    // 分數 × 乘倍 → 總贏分
    if (u > 1.7) { if (once(d, 'm')) { sfx.play('dart.merge'); if (X.chalk) { var tot = { label: '總贏分', num: K.fmtCoin(d.plan.total), hue: 2, big: 1 }; X.chalk.write(-1, [tot]); X.chalk.win(1, [tot]); } } d.merge = clamp((u - 1.7) / 0.7, 0, 1); if (d.merge >= 1 && once(d, 'mm')) { d.sumT = d.rt; shake(d, 0.9); S.flash(1, 0.85, 0.5, 0.2); sfx.play('duel.merge'); if (SG.overlay) SG.overlay.coinBurst(640, 560, 46, 1.1); } }
    if (u > 3.9) go(d, 'toast');
  };
  PH.toast = function (sh, d, u, dt) {
    var b = d.b, X = SG.darts, tc = at(b, 'toast', 'clink', 0.8);
    if (once(d, 'a')) {
      b.mode = 'stand'; b.hold = false; b.yaw = 0.12; again(b, 'toast', 0.3); b.mood = 'happy'; b.grip = 'mug'; X.mug(0).show(true); X.mug(1).show(true); d.mugs = true; if (X.chalk) X.chalk.party(0.45); b.look = cam.position; b.lookK = 1; d.boardOn = false;
      shot(sh, function (k, P, Q) { spot(b, 'head', A1); P.set(b.p.x - 0.15, A1.y + 0.02, b.p.z + lerp(2.9, 2.2, ss(0, 1, k))); Q.copy(A1); Q.y -= 0.22; return 0; }, { fov: 44, dur: tc + 0.3, b: 0.5 });
    }
    if (passed(b, 'toast', 'clink', 0.8) && once(d, 'c')) { sfx.play('pub.clink'); sfx.play('pub.splash', { delay: 0.05 }); shake(d, 0.7); X.mug(0).slosh && X.mug(0).slosh(1); d.spl = 0; d.splT = d.rt; }
    if (d.f.c) { d.spl = Math.min(0.5, (d.rt - d.splT) / 0.34 * 0.5); X.splash(d.spl); if (d.spl >= 0.5) go(d, 'home'); }
  };

  /* ---------- 回到原本的場地：他晃兩下、倒地 ---------- */
  PH.home = function (sh, d, u, dt) {
    var m = sh.m, b = d.b, z = d.sz0 / SIZE;
    if (once(d, 'a')) {
      leaveWorld(sh); document.body.classList.remove('duel'); d.boardOn = false; d.field = true; d.mus = d.amb = 0; sfx.dropAll(sh);
      if (SG.darts.splashHold) SG.darts.splashHold(true);
      b.p.copy(d.f0); b.yaw = d.yaw0; b.cut = true; b.look = null; b.mood = 'drunk'; b.grip = null; b.c.balls = 0; b.c.bag = 1; again(b, 'dizzy', 0); S.wiz = null;
      var F = v3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), p = b.p.clone(); A1.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      shot(sh, function (k, P, Q) { P.copy(p).addScaledVector(d.F || F, (5.2 + 0.5 * k) * z); P.x += d.side * 1.2; P.y = (1.5 + 0.3 * k) * z; Q.copy(p); Q.y = 1.7 * z; return 0; }, { fov: 44, dur: 1.6 });
    }
    SG.darts.splash(0.5 + 0.5 * clamp(u / 0.75, 0, 1));
    if (u > 1.05 && once(d, 'k')) {
      m.x = d.f0.x; m.y = 0; m.z = d.f0.z; m.data.duel = null; m.data.flight = null; m.data.slow = 0; m.size = d.sz0; sh.epi = true; d.freed = true;
      K.finish(sh); K.sumUp(sh);
    }
    if (u > 1.75) { sh.camShot = null; }
    if (u > 2.0) d.done = true;
  };

  /* ======================== 每幀最後（鏡頭定案之後）：手、手上的道具 ======================== */
  function late(sh, dt) {
    var d = sh.data, X = SG.darts, b = d.b; if (!d.inside && !d.nest) return;
    b.m.inst.group.updateMatrixWorld(true); if (d.nest) return nestStep(d);
    X.hand.update(d.real, cam);
    if (d.item) { gripM(b, d.item.side, M4); A1.setFromMatrixPosition(M4); A2.set(-M4.elements[8], -M4.elements[9], -M4.elements[10]).normalize(); X.dart(d.item.i).pose(A1.addScaledVector(A2, 0.13), A2, 0); }
    if (d.bagOn) {                                          // 袋子掛在左手上：微微朝他傾，手在裡面摸的時候跟著鼓動
      var bt = b.c.clip === 'dig' ? b.c.t : 9, dw = b.c.clip === 'draw' ? b.c.t : 9, dg = b.m.C.clips.dig.at, qk = ss(0.12, 0.22, bt) * (1 - ss(dg.grab, dg.grab + 0.1, bt)) + ss(dg.in1, dg.in1 + 0.08, bt) * (1 - ss(dg.grab2, dg.grab2 + 0.1, bt)) + ss(0.12, 0.18, dw) * (1 - ss(0.32, 0.40, dw)), tm = d.rt, low = dw < 9 ? 1 - ss(0, 0.12, dw) + ss(0.54, 0.80, dw) : ss(dg.out2 + 0.1, dg.out2 + 0.6, bt);
      if (b.c.clip === 'empty' || d.soft) { softBag(d, X, b); return props(d, X, b); }
      spot(b, 'pinchL', A1); A3.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw)); var sd = 1;
      A1.addScaledVector(A3, sd * 0.145).add(A2.set(Math.sin(b.yaw) * 0.05, 0.025, Math.cos(b.yaw) * 0.05)); A1.y += 0.012 * Math.sin(tm * 26) * qk;
      M4.makeRotationFromEuler(E3.set(-0.24 * (1 - low) + 0.05 * Math.sin(tm * 19) * qk, b.yaw, sd * -0.10 * low + 0.07 * Math.sin(tm * 23 + 1) * qk, 'YXZ')); Q4.setFromRotationMatrix(M4); X.bag.open = lerp(0.92 + 0.08 * Math.sin(tm * 21) * qk, 0.15, low); X.bag.place(A1, Q4, 1.02); (d.bagAt = d.bagAt || v3()).copy(A1); (d.bagQ = d.bagQ || new THREE.Quaternion()).copy(Q4); d.bagO = X.bag.open;
    }
    props(d, X, b);
  }
  /* 空袋子：一條五個點的鏈子，被哪隻手抓著就跟著哪隻手，其他的往下垂、慢半拍跟上；不會鑽進肚子 */
  function softBag(d, X, b) {
    var t = b.c.clip === 'empty' ? b.c.t : 9, L = 0.13 * 1.02, i, q, k, n, SB = d.soft, G = function (k, v) { return at(b, 'empty', k, v); }, tg = G('grab', 0.36), td = G('drop', 0.46), tr = G('release', 1.76), z = b.m.size;
    if (!SB) { SB = d.soft = { n: [], t: 0, k: 0, acc: 0, free: false }; for (i = 0; i < 5; i++) { A1.set(0, -0.52 * 1.02 * i / 4, 0).applyQuaternion(d.bagQ).add(d.bagAt); SB.n.push({ p: A1.clone(), o: A1.clone() }); } SB.off = v3(); spot(b, 'handL', HL); SB.off.copy(d.bagAt).sub(HL); }
    SB.t += d.real; SB.k = ss(0, 0.16, SB.t); spot(b, 'handL', HL); spot(b, 'handR', HR); n = SB.n;
    var hl = t < td ? 1 : 0, hr = t > tg - 0.10 && t < tr ? ss(tg - 0.10, tg, t) : 0, h = 1 / 120; HL.addScaledVector(SB.off, 1 - ss(0, 0.22, SB.t));
    if (t >= tr && !SB.free) { SB.free = true; var bx = -Math.sin(b.yaw), bz = -Math.cos(b.yaw); n.forEach(function (o, i) { o.o.copy(o.p).sub(A1.set(bx * 2.6, 2.6 + 0.25 * (i - 2), bz * 2.6).multiplyScalar(h)); }); }
    if (!SB.pl) { SB.pl = HL.clone(); SB.pr = HR.clone(); } SB.acc = Math.min(SB.acc + d.real, 0.1); var N0 = Math.floor(SB.acc / h); SB.acc -= N0 * h;
    for (q = 0; q < N0; q++) {
      var f = (q + 1) / N0; A2.lerpVectors(SB.pl, HL, f); A3.lerpVectors(SB.pr, HR, f);
      for (i = 0; i < 5; i++) { A1.copy(n[i].p).sub(n[i].o).multiplyScalar(SB.free ? 0.998 : 0.965); n[i].o.copy(n[i].p); n[i].p.add(A1); n[i].p.y -= (SB.free ? 9.8 : 15) * h * h; }
      for (k = 0; k < 14; k++) {
        if (hl) n[0].p.copy(A2); if (hr) n[4].p.lerp(A3, hr);
        for (i = 0; i < 4; i++) link(n[i].p, n[i + 1].p, L, hl && i === 0 ? 0 : hr === 1 && i === 3 ? 1 : 0.5, 1);
        for (i = 0; i < 3; i++) if (n[i].p.distanceTo(n[i + 2].p) < 1.35 * L) link(n[i].p, n[i + 2].p, 1.35 * L, 0.5, 0.3);      // 皮有一點硬，不會對折成零
        if (!SB.free) for (i = 0; i < 5; i++) keepOut(b, n[i].p, z);
      }
    }
    SB.pl.copy(HL); SB.pr.copy(HR); if (hl) n[0].p.copy(HL); if (hr === 1) n[4].p.copy(HR);
    Q4.setFromAxisAngle(UP, b.yaw); X.bag.open = lerp(d.bagO || 0.15, t < td ? 0.12 : 0.42, ss(0, 0.2, t < td ? SB.t : t - td)); X.bag.place(n[0].p, Q4, 1.02); X.bag.soft([n[0].p, n[1].p, n[2].p, n[3].p, n[4].p], SB.k, ss(0, 0.30, SB.t), hl * ss(0.05, 0.22, SB.t) * (1 - ss(td - 0.04, td, t)), t < tr ? ss(tg - 0.04, tg + 0.06, t) : 1 - ss(tr, tr + 0.2, t));
    if (SB.free && (n[2].p.y < 0.2 || (SB.fly = (SB.fly || 0) + d.real) > 1.6)) { X.bag.show(false); d.bagOn = false; d.soft = null; }
  }
  function link(p, q, L, w, s) { A5.copy(q).sub(p); var l = A5.length() || 1e-6; A5.multiplyScalar((l - L) / l * s); p.addScaledVector(A5, w); q.addScaledVector(A5, w - 1); }      // w = 由前面那一點讓多少
  /* 肚子（橢球）外面再留一點袋子的厚度；進去了就往外推 */
  function keepOut(b, p, z) { var c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = p.x - b.p.x, dz = p.z - b.p.z, x = (dx * c - dz * s) / z / 0.53, y = (p.y / z - 0.985) / 0.48, w = ((dx * s + dz * c) / z - 0.135) / 0.56, r = Math.sqrt(x * x + y * y + w * w); if (r >= 1 || w < 0) return; var e = (Math.sqrt(1 - Math.min(0.98, x * x + y * y)) - w) * 0.56 * z; p.x += s * e; p.z += c * e; }
  function props(d, X, b) {                                 // 橡皮雞、啤酒杯
    if (d.gagOn) {
      var g = X.gag(d.gagOn);
      if (d.gagFly) { var f = d.gagFly; f.t += d.real; f.v.y -= 9.8 * d.real; f.p.addScaledVector(f.v, d.real); Q4.setFromAxisAngle(A2.set(0.6, 0.3, 0.7).normalize(), f.t * f.w); g.pose(f.p, Q4, 1); if (f.p.y < 0.2 || f.t > 1.6) { g.show(false); d.gagOn = null; d.gagFly = null; } }
      else { gripM(b, 'R', M4); d.gagP = d.gagP || v3(); d.gagP.setFromMatrixPosition(M4); Q4.setFromRotationMatrix(M4); g.show(true); g.pose(d.gagP, Q4, 1); if (d.gagSq) { d.gagSq = Math.max(0, d.gagSq - d.real * 1.6); g.squash && g.squash(Math.sin(d.gagSq * Math.PI * 3) * d.gagSq); } }
    }
    if (d.mugs) {
      gripM(b, 'R', M4); A1.setFromMatrixPosition(M4); Q4.setFromRotationMatrix(M4); X.mug(0).pose(A1, Q4);
      // 玩家的杯子從右下角迎上去碰
      var tc = at(b, 'toast', 'clink', 0.8), k = b.c.clip === 'toast' ? ss(tc - 0.55, tc, b.c.t) : 0; A2.set(lerp(0.75, 0.16, k), lerp(-0.62, -0.13, k), lerp(-0.75, -1.02, k)).applyMatrix4(cam.matrixWorld); A3.set(0.15, 1, -0.45 * k).normalize(); Q4.setFromUnitVectors(UP, A3).premultiply(cam.quaternion); X.mug(1).pose(A2, Q4);
    }
  }

  /* ======================== 2D：罩住鏡頭的黑、計分板、準星 ======================== */
  function label(g, text, x, y, size, color) {
    g.font = '800 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = size * 0.24; g.strokeStyle = 'rgba(16,7,4,0.92)'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
  }
  function num(g, text, x, y, s, maxW) { var w = SG.bmf ? SG.bmf.width(text, 'win') * s : 0; if (maxW && w > maxW) s *= maxW / w; K.hudText(g, text, x, y, s); }
  function dartIcon(g, x, y, s, a, gold) {                  // 小飛鏢：尖、鏢身、桿、翼
    g.save(); g.translate(x, y); g.rotate(-0.75); g.scale(s, s); g.globalAlpha *= a; g.lineCap = 'round';
    g.strokeStyle = 'rgba(12,6,3,0.9)'; g.lineWidth = 9; g.beginPath(); g.moveTo(-15, 0); g.lineTo(15, 0); g.stroke();
    g.strokeStyle = '#d9dde4'; g.lineWidth = 2; g.beginPath(); g.moveTo(8, 0); g.lineTo(18, 0); g.stroke();
    g.strokeStyle = gold ? '#ffc43a' : '#aeb6c2'; g.lineWidth = 6; g.beginPath(); g.moveTo(-3, 0); g.lineTo(7, 0); g.stroke();
    g.fillStyle = gold ? '#fff0b0' : '#d8402c'; g.strokeStyle = 'rgba(12,6,3,0.9)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-4, 0); g.lineTo(-10, -6.5); g.lineTo(-18, -6.5); g.lineTo(-15, 0); g.lineTo(-18, 6.5); g.lineTo(-10, 6.5); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  function board(g, d) {
    var a = d.bk; if (a <= 0.01) return;
    var m = d.merge, e = m * m * (3 - 2 * m), cx = 640, cy = lerp(800, 656, a < 0.8 ? ss(0, 0.8, a) * 0.88 : lerp(0.88, 1, ss(0.8, 1, a))), sc = 1;
    if (m > 0) { cy = lerp(cy, 560, e); sc = lerp(1, 1.12, e); }
    var bg = SG.uiImg('banner_bg');
    g.save(); g.translate(cx, cy); g.scale(sc, sc);
    if (bg.ok) g.drawImage(bg, -375, -56, 750, 112); else { g.fillStyle = 'rgba(46,20,22,0.9)'; g.fillRect(-330, -52, 660, 104); }
    if (m < 1) {
      var q = 1 - ss(0.75, 1, m), xs = lerp(-190, -10, e), xm = lerp(75, 10, e), b1 = 1 + 0.4 * Math.max(0, 1 - (d.rt - d.scoreT) / 0.28), b2 = 1 + 0.7 * Math.max(0, 1 - (d.rt - d.multT) / 0.35);
      g.globalAlpha = q; label(g, '分數', xs, -31, 19, '#ffe2a6'); label(g, '乘倍', xm, -31, 19, '#ffe2a6');
      num(g, K.fmtCoin(d.sShow), xs, 11, 0.58 * b1, 270); num(g, 'X' + d.mult, xm, 11, 0.62 * b2, 120);
      g.globalAlpha = q * (1 - e); label(g, '×', -20, 9, 32, '#ffd257'); label(g, '飛鏢', 243, -31, 19, '#ffe2a6');
      var n = d.stock.length + (d.held ? 1 : 0), i, w = Math.min(30, 150 / Math.max(1, n)), pop = 1 + 0.5 * Math.max(0, 1 - (d.rt - d.dartT) / 0.3);
      for (i = 0; i < n; i++) dartIcon(g, 243 + (i - (n - 1) / 2) * w, 11, i === n - 1 ? 1.15 * pop : 1.15, 1, d.kind[d.stock[i]] === 'gold');
      if (!n) label(g, '0', 243, 12, 26, '#8d7a5c'); g.globalAlpha = 1;
    } else { var pk = K.popK((d.rt - d.sumT) / 0.3); label(g, '總贏分', 0, -31, 19, '#ffe2a6'); num(g, K.fmtCoin(d.plan.total), 0, 12, 0.78 * pk, 560); }
    g.restore();
  }
  function prompt(g, d) {                                   // 瞄準、瞇牌的提示與讀條。不畫準星：會透露落點
    var pk = d.ph === 'peek' && d.pk && !d.pk.end && d.pk.hold <= 0 && d.rt - d.pk.at > d.pk.lead - 0.2, a = d.ph === 'aim' && d.fp ? d.aimK * (d.go ? 1 - ss(0, 0.25, d.rt - d.goT) : 1) : pk ? ss(0, 0.2, d.rt - d.pk.at - d.pk.lead + 0.2) : 0; if (a < 0.02) return;
    g.save(); g.globalAlpha = a * (0.86 + 0.14 * Math.sin(d.rt * 7));
    if (pk) { label(g, SG.game.auto ? '瞇牌' : '按住瞇牌', 640, 566, 27, '#ffe6b0'); g.restore(); return; }
    var hot = d.left <= 2, x = 474, y = 557, r = 38, k = d.left / LIMIT, p0 = -Math.PI / 2, c = hot ? '255,122,69' : '95,227,255', pop = 1 + 0.35 * Math.max(0, 1 - (d.rt - d.secT) / 0.22);      // 放在靶的下面：不擋格子上的獎項，也不擋計分板
    label(g, '點擊螢幕，投擲飛鏢', x + r + 156, y, 27, '#ffe6b0'); g.globalAlpha = a;
    var ring = function (w, col, q) { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.arc(x, y, r, p0, p0 + Math.PI * 2 * q); g.stroke(); };
    g.fillStyle = 'rgba(10,5,4,0.62)'; g.beginPath(); g.arc(x, y, r + 7, 0, Math.PI * 2); g.fill(); ring(8, 'rgba(120,200,230,0.16)', 1);
    if (k > 0.002) { g.lineCap = 'round'; ring(15, 'rgba(' + c + ',0.16)', k); ring(8, 'rgba(' + c + ',0.9)', k); ring(2.5, 'rgba(255,255,255,0.55)', k); }
    label(g, String(Math.max(1, d.sec)), x, y + 2, 44 * pop, hot ? '#ff9a6a' : '#fff3c4'); g.restore();
  }
  function prizes(g, d) {                                   // 獎項從靶面浮起來，再飛進計分板
    d.flies.forEach(function (f) {
      var k = clamp((f.t - f.wait) / 0.5, 0, 1), e = k * k * (1.6 - 0.6 * k), tx = f.mul ? 716 : f.dart ? 882 : 452, ty = 664, pop = K.popK(f.t / 0.26), x = lerp(f.x, tx, e) + Math.sin(Math.PI * e) * (f.mul ? 60 : -60), y = lerp(f.y - 14 * ss(0, 0.5, f.t), ty, e), s = lerp((f.big ? 1.02 : 0.8) * pop, 0.5, e);
      g.globalAlpha = 1 - 0.3 * k;
      if (f.k > 1) {                                        // 三倍圈、雙倍圈：先出金額，再「×3」撞上去變成合計
        var q = f.t - 0.42; if (q < 0.34) { num(g, f.text, x - 60 * ss(0, 0.2, q), y, s); if (q > 0) num(g, 'X' + f.k, x + 74 - 60 * ss(0.2, 0.34, q), y, s * (1 + 0.8 * Math.max(0, 1 - q / 0.14))); } else num(g, f.sum, x, y, s * (1 + 0.45 * Math.max(0, 1 - (q - 0.34) / 0.2)));
      } else if (f.dart) { num(g, f.text, x - 26 * s, y, s); dartIcon(g, x + 46 * s, y + 2, 1.9 * s, 1, true); } else num(g, f.text, x, y, s);
      g.globalAlpha = 1;
    });
  }
  function hud(sh, g) {
    var d = sh.data;
    if (d.inside) {
      board(g, d); prompt(g, d); prizes(g, d);
      var tt = d.rt - d.titleT; if (tt > 0 && tt < d.titleL) { g.globalAlpha = ss(0, 0.2, tt) * (1 - ss(d.titleL - 0.25, d.titleL, tt)); label(g, d.titleS, 640, 540, 54 + 7 * tt, '#ffe6b0'); g.globalAlpha = 1; }
    }
    if (d.blk > 0.002) { g.globalAlpha = d.blk; g.fillStyle = '#050302'; g.fillRect(-20, -20, 1320, 760); g.globalAlpha = 1; }
  }

  /* ======================== 掛進表演系統 ======================== */
  S.SHOWS.clown = {
    title: '紅心豪賭', grade: [1.02, 1.0, 0.97, 0.08], camK: 0, stage: true,
    start: function (sh) {
      var m = sh.m, G = SG.game, d = sh.data, W = SG.CFG.wizard;
      G.hold = true; G.noFire = true; G.cinema = true; sh.noBanner = true; sh.camK = 0;
      d.hideAll = []; d.off = []; d.flies = []; d.sg = []; d.stock = []; d.stuck = {}; d.pl = []; d.titleS = ''; d.titleL = 1.3; d.used = {}; d.kind = ['steel', 'steel', 'steel', 'gold'];
      d.plan = plan(sh.T, sh.bet); if (d.plan.n0 < 4) d.kind.length = 3;
      d.ti = -1; d.score = d.sShow = 0; d.mult = 1; d.scoreT = d.multT = d.dartT = d.titleT = -9; d.bk = 0; d.merge = 0; d.sumT = 0;
      d.side = m.x >= W.x ? -1 : 1; d.f0 = v3(m.x, 0, m.z); d.yaw0 = Math.atan2(W.x - m.x, W.z - m.z);
      d.rt = d.real = 0; d.slow = d.slowT = d.stop = 0; d.slowK = 1; d.slowHold = 0; d.shk = 0.4; d.trem = 0; d.blk = 0; d.fc = 0; d.hush = d.hushT = 0; d.amb = d.mus = 0; d.ambK = d.musK = 0; d.aimP = C.clone(); d.aimK = 0; d.need = d.held = false;
      d.vig0 = SG.gfx.mComp.uniforms.uVignette.value;
      d.eo = v3(); d.ev = v3(); d.roll = d.rv = d.fk = 0; d.fov = d.fovT = 40; d.look = C.clone(); d.lookV = v3(); d.lookT = C.clone(); d.lom = 5; d.lean = v3(); d.leanT = v3();
      d.field = true; d.fp = false; d.shot = null;
      cam.getWorldDirection(A1); sh.camShot = { pos: cam.position.clone(), tgt: cam.position.clone().addScaledVector(A1, cam.position.distanceTo(d.f0)), fov: cam.fov, roll: 0 };
      S.wiz = { show: true };
      m.data.flight = { x: m.x, y: 0, z: m.z, yaw: m.yaw, pitch: 0, roll: 0 };
      m.data.duel = { clip: 'idle', t: 0, mix: 0.2, k: 1, ph: 0, look: null, lookK: 0, mood: null, moodK: 0, hold: null, balls: 1, hat: 1, bag: 1, belly: 0 };
      d.b = { m: m, c: m.data.duel, p: v3(m.x, 0, m.z), yaw: m.yaw, yawT: null, mode: 'stand', to: v3(), toYaw: 0, v: 0, ph: 0, rate: 1, queue: null, look: null, lookK: 0, mood: null, grip: null };
      d.sz0 = m.size; d.mid = m.id;
      go(d, 'hit');
      sh.draw = function (g) { hud(sh, g); };
      G.pick = function (x, y, down) { if (down && sh.data.ph === 'aim') sh.data.tap = true; return true; };      // 指標都歸這場表演：點一下 = 射（PH.aim），按住 = 瞇牌快一點（G.firing）
      document.body.classList.add('duel');
      K.hideOthers(sh);
      S.flash(1.0, 0.9, 0.7, 0.25); sfx.duck(-8, 3);
    },
    cleanup: function (sh) {
      var d = sh.data, m = sh.m, G = SG.game;
      if (d.nest) { SG.darts.bag.nest(false); SG.darts.reset(); d.nest = null; } leaveWorld(sh); if (SG.darts.splashHold) SG.darts.splashHold(false); SG.darts.splash(0); S.timeK = 1; S.wiz = null; S.late = null; S.solo = null;
      G.noFire = false; G.pick = null; sh.draw = null; sh.camShot = null;
      SG.gfx.mComp.uniforms.uVignette.value = d.vig0;
      document.body.classList.remove('duel');
      d.hideAll.forEach(function (o) { if (o === m) return; if (o.data) o.data.slow = o.data.slow === 1e-4 ? 0 : o.data.slow; if (o.active && o.inst) o.inst.group.visible = true; });
      if (m.id === d.mid && m.active && !d.freed) { m.data.duel = null; m.data.flight = null; m.data.slow = 0; m.size = d.sz0; }
    },
    update: function (sh, dt) {
      var d = sh.data, m = sh.m;
      d.real = dt / (S.timeK < 1 ? S.timeK : 1); d.rt += d.real;
      if (d.stop > 0) { d.stop -= d.real; S.timeK = 0.03; }
      else if (d.slow > 0) { d.slow -= d.real; S.timeK = d.slow > 0 ? lerp(1, d.slowK, ss(0, 0.35, d.slow / d.slowT)) : 1; }
      else S.timeK = d.slowHold > 0 ? d.slowHold : 1;       // 飛鏢飛的時候，酒館裡的人與煙都慢下來
      if (m.hitT > 0) m.hitT = Math.max(0, m.hitT - (d.real - dt) * 6);
      if (d.t0 === null || d.t0 === undefined) d.t0 = sh.t - dt;
      if (!d.freed) { K.hideOthers(sh); m.data.slow = 1e-4; m.act = 0; }
      d.hideAll.forEach(function (o) { if (o.active && o.state === 0 && !o.data.slow) o.data.slow = 1e-4; });
      PH[d.ph](sh, d, sh.t - d.t0, dt);
      if (!d.freed) { clownStep(sh, dt); if (d.b.cut) snap(d.b); }
      flyNums(sh); for (var g = 0; g < d.sg.length; g++) if (d.rt >= d.sg[g].at) d.sg.splice(g--, 1)[0].fn();
      if (d.nest) SG.darts.update(dt, SG.time, d.real);
      if (d.inside) {
        d.hush = damp(d.hush, d.hushT, 5, d.real);
        if (!d.freed) { spot(d.b, 'belly', A1); spot(d.b, 'footL', A2); spot(d.b, 'footR', A3); SG.pub.stand(A1, A2, A3, SIZE); }
        SG.pub.update(dt, SG.time, { hush: d.hush, cheer: 0, flash: 0 }); SG.darts.update(dt, SG.time, d.real);
        if (!(d.snd0)) { d.snd0 = true; d.hAmb = sfx.hold(sh, 'amb', 'pub.amb', { gain: 0.01, fade: 0.2, life: 150 }); d.hMus = sfx.hold(sh, 'mus', 'pub.music', { gain: 0.01, fade: 0.2, life: 150 }); }
        d.ambK = damp(d.ambK, d.amb, 2.5, d.real); d.musK = damp(d.musK, d.mus * (1 - 0.35 * d.hush), 2.5, d.real);
        if (d.snd) { if (d.snd.amb) d.snd.amb.set({ gain: Math.max(0.001, d.ambK) }); if (d.snd.mus) d.snd.mus.set({ gain: Math.max(0.001, d.musK) }); }
        SG.gfx.mComp.uniforms.uVignette.value = d.vig0 + 0.22 * d.hush + 0.25 * d.fc * (d.fp ? 1 : 0);
        if (d.boardOn && d.bk < 1) { d.bk = clamp((d.rt - d.boardT) / 1.0, 0, 1); if (d.bk >= 1) shake(d, 0.15); } else if (!d.boardOn) d.bk = Math.max(0, d.bk - d.real * 3);
      }
      if (sh.camShot) camStep(sh);
      return !!d.done;
    }
  };
  S.dartPlan = plan;                                        // 開發用：驗證派彩
})();
