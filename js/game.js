/* 遊戲邏輯：出怪、移動、施法光彈、命中判定、擊殺機率、派彩。
 *   擊殺機率 = rtp / 倍率，贏分 = 押注 × 倍率，所以每一發光彈的期望報酬 = rtp × 押注。
 *   特殊種類（config 裡 special: true 的那幾種）被擊殺時交給 shows.js 演出，總倍率在開獎時抽出（平均值 = 倍率），期望報酬不變。
 *   光彈：從魔杖尖端射向瞄準點；碰到廣場兩側的魔法屏障會反彈；鎖定模式下會像追蹤飛彈一樣轉彎追向目標。
 *   鎖定與自動（規則參考公司的魚機專案）：
 *     鎖定 G.lock —— 點怪物才會鎖定並開始連續施法（點到重疊的怪物取倍率最高的）；目標死亡或離開畫面就停火，
 *                    要再點下一隻。點空白處不會施法。鎖定光彈只會命中目標，路上的其他怪物會直接穿過。
 *     自動 G.auto —— 由自動面板（autopanel.js）設定後啟動：依玩家勾選的順序挑種類（排越前面越優先），
 *                    鎖定後打到牠消失為止；有更優先的種類走進畫面會改打牠；玩家手動點的怪物優先於清單。
 *                    場上沒有清單裡的種類就等待。停止條件：光彈數量、贏得倍率、金幣上下限、金幣不足。
 *   擴散彈 G.weapon = 1（數值在 CFG.spread，規則參考公司魚機專案的「進化脈衝炮」）：
 *     先在杖尖集氣再射出一顆魔彈，每發費用 = 押注 × cost。命中後電弧連到附近最近的幾隻，費用平分給所有被打到的怪物、
 *     各自以 rtp / 倍率 開獎，所以期望報酬一樣是 rtp × 費用。可以跟鎖定、自動一起用；
 *     沒有鎖定時，指著怪物出手的魔彈會追著牠（費用高，不讓牠因為怪物走開而落空），指著空地就直直飛出去。
 *   開發面板（devpanel.js）：
 *     出獎模式 G.forceWin —— 每一發都開到擊殺（擊殺機率當成 100%），用來看擊殺與特殊表演；積分照常算。
 *                    開遊戲時的預設值是 config.js 的 CFG.forceWin（網址 ?win=0 / ?win=1 蓋過它）。
 *     禁生怪物 G.setNoSpawn(on) —— 不再自動出怪、場上清空，只剩場景（量場景本身的繪製次數用）；召喚照樣可以放。
 *     禁生特定怪物 G.setBan(keys) —— 只有這幾種不生，其他照常（量某一種怪物的效能用）；召喚照樣可以放。
 *     召喚 G.summon(key) —— 立刻在場中央放一隻；場上滿了就先收掉一隻小怪，總數不超過 CFG.field.max。
 *   音效（sfx.js）：施法、命中、擊殺、噴金幣都在這裡呼叫 SG.sfx；怪物平常的動作與腳步由 sfx.js 每幀觀察。 */
(function () {
  'use strict';
  var SG = window.SG, CFG = SG.CFG, TYPES = SG.TYPES, cam = SG.cam, kit = SG.kit;
  var TAU = Math.PI * 2, rnd = Math.random;
  var MAXM = 64;                    // 怪物的格子數；場上實際最多幾隻看 CFG.field.max

  var G = SG.game = {
    time: 0,
    balance: CFG.startBalance, shown: CFG.startBalance, betIndex: CFG.betIndex,
    auto: false, lock: false, lockTarget: null, lockByClick: false, lockShoot: false, lockPos: [640, 330],
    ai: null, aiLeft: 0, recheckT: 0,
    firing: false, pointerX: 640, pointerY: 330,
    fireCD: 0, aim: new THREE.Vector3(0, 1, -6), aimOn: 0, aimM: null, yaw: 0, pitch: 0,
    weapon: 0, charging: false, charge: 0, chains: [],          // 武器（0 一般光彈、1 擴散彈）、集氣進度 0..1、還在路上的連鎖電弧
    shake: 0, shakeX: 0, shakeY: 0,
    showcase: null, nextId: 0, fieldK: 1, hold: false, noFire: false, only: null,
    forceWin: false,                                            // 開發面板的「出獎模式」（G.init 依 CFG.forceWin 設定）
    noSpawn: false, ban: {}, sweep: false,                      // 開發面板的「禁生怪物」（全部）、「禁生特定怪物」（種類 → true）；sweep = 表演還沒演完，等著清場
    count: TYPES.map(function () { return 0; }),
    cd: TYPES.map(function () { return 0; }),
    left: TYPES.map(function () { return 0; }),                 // 每一種上次離場的時間
    monsters: [], bolts: [],
    heldWin: 0, owed: 0,                                        // 還沒公布的大獎；已經入帳、餘額數字還在往上滾的部分
    stats: { shots: 0, bet: 0, win: 0 }
  };
  SG.TYPE_BY_KEY = {};
  TYPES.forEach(function (t, i) { t.id = i; SG.TYPE_BY_KEY[t.key] = t; });

  function bet() { return CFG.bets[G.betIndex]; }

  /* ====================================================================
   * 怪物
   * ==================================================================== */
  function makeMonster() {
    return { active: false, id: 0, def: null, C: null, inst: null, hw: [], state: 0,
      x: 0, z: 0, y: 0, yaw: 0, size: 1, x0: 0, z0: 0, x1: 0, z1: 0, u: 0, du: 0, meA: 0, meF: 0, mePh: 0,
      alt: 0, altA: 0, altF: 0, ph: 0, t: 0, seed: 0, hitT: 0, kick: 0, kickV: 0, moveK: 1,
      act: 0, actT: 0, actCD: 0, dieT: 0, dieDur: 1, dieK: 0, diss: 0, dieBet: 0, winMul: -1, held: false, cull: false, show: null,
      vx: 0, vz: 0, kx: 0, kz: 0, data: {} };
  }
  for (var i = 0; i < MAXM; i++) G.monsters.push(makeMonster());

  // 每種怪物預先建好的 3D 實例（重複使用，不在遊戲中途建立新網格）
  var pool = {};
  function takeInst(key) {
    var p = pool[key] || (pool[key] = []);
    for (var i = 0; i < p.length; i++) if (!p[i].used) { p[i].used = true; p[i].group.visible = true; return p[i]; }
    var inst = SG.CREATURES[key].spawn();
    inst.used = true;
    SG.gfx.scene.add(inst.group);
    p.push(inst);
    return inst;
  }
  function freeInst(inst) { inst.used = false; inst.group.visible = false; }
  G.eachInst = function (fn) { for (var k in pool) for (var i = 0; i < pool[k].length; i++) fn(pool[k][i]); };   // 每一隻的 3D 實例，包括待機中的
  G.prewarm = function (key, n) {
    var tmp = [];
    for (var i = 0; i < n; i++) tmp.push(takeInst(key));
    tmp.forEach(freeInst);
  };

  var HIT_COL = [1.0, 0.85, 0.6], DISS_COL = [1.0, 0.7, 0.3];
  function barrierX(z) { return cam.halfWidthAt(z, 1) + CFG.barrier; }
  G.barrierX = barrierX;

  /* 出場：從畫面一側走（飛）到另一側；z0/z1 = 起訖的縱深 */
  function spawn(def, opt) {
    opt = opt || {};
    var m = null;
    for (var i = 0; i < MAXM; i++) if (!G.monsters[i].active) { m = G.monsters[i]; break; }
    if (!m) return null;
    var C = SG.CREATURES[def.key], W = CFG.world;
    m.active = true; m.def = def; m.C = C; m.id = ++G.nextId; m.state = 0;
    m.inst = takeInst(def.key);
    m.size = def.size * (opt.size || (0.94 + rnd() * 0.12));
    var zb = C.zBand || [0.02, 0.98];
    var dir = opt.dir || (rnd() < 0.5 ? 1 : -1);
    m.z0 = opt.z0 !== undefined ? opt.z0 : SG.lerp(W.zFar, W.zNear, zb[0] + rnd() * (zb[1] - zb[0]));
    m.z1 = opt.z1 !== undefined ? opt.z1 : SG.lerp(W.zFar, W.zNear, zb[0] + rnd() * (zb[1] - zb[0]));
    var margin = (C.margin || 2.5) * m.size;
    m.x0 = -dir * (barrierX(m.z0) + margin);
    m.x1 = dir * (barrierX(m.z1) + margin);
    m.meA = (C.meander !== undefined ? C.meander : 0.8) * (0.5 + rnd());
    m.meF = 0.6 + rnd() * 1.2; m.mePh = rnd() * TAU;
    var sp = def.speed * (0.88 + rnd() * 0.24) * (opt.speedK || 1);
    m.u = opt.u || 0;
    m.fly = def.fly;
    m.alt = def.fly ? SG.lerp(def.fly[0], def.fly[1], opt.altK !== undefined ? opt.altK : rnd()) : 0;
    m.altA = def.fly ? 0.25 + rnd() * 0.3 : 0; m.altF = 0.5 + rnd() * 0.8;
    m.t = rnd() * 10; m.seed = rnd(); m.ph = rnd() * TAU;
    m.hitT = 0; m.kick = 0; m.kickV = 0; m.moveK = 1; m.act = 0; m.actT = 0;
    m.actCD = C.actEvery ? C.actEvery[0] + rnd() * (C.actEvery[1] - C.actEvery[0]) : 0;
    m.dieT = 0; m.dieK = 0; m.diss = 0; m.winMul = -1; m.held = m.cull = false; m.show = null; m.kx = m.kz = 0;
    m.offX = opt.offX || 0; m.offZ = opt.offZ || 0; m.offY = opt.offY || 0; m.lift = 0;
    m.route = null; m.road = m.roadHeld = false; m.pace = 1; m.gy = 0; m.inst.mist = 0;
    m.len = Math.hypot(m.x1 - m.x0, m.z1 - m.z0);
    if (opt.route) SG.routes.enter(m, opt.route);             // 走樓梯、從霧裡出來的（routes.js）
    m.du = sp / m.len;
    kit.tint(m.inst, 1, 1, 1, 0);
    kit.stone(m.inst, 0);
    kit.uniforms(m.inst, 0, 0, 0, 1, HIT_COL, DISS_COL);      // 實例是重複使用的：上一隻留下的閃光、溶解顏色要還原
    m.data = {};
    if (C.init) C.init(m);
    // 一出來就面向自己要走的方向：位子是重複使用的，m.vx、m.vz 還留著上一隻的方向，不能直接拿來用（召喚直接放在場中，轉身會被看到）
    place(m, 0); m.u += m.du / 60; place(m, 1 / 60); m.u -= m.du / 60; place(m, 0);
    m.yaw = Math.atan2(m.vx, m.vz + Math.hypot(m.vx, m.vz) * (C.faceCam !== undefined ? C.faceCam : 0.35));
    G.count[def.id]++;
    return m;
  }
  G.spawn = spawn;

  function place(m, dt) {
    var W = CFG.world, u = m.u, px = m.x, pz = m.z;
    if (m.route) SG.routes.place(m);
    else {
      m.x = m.x0 + (m.x1 - m.x0) * u + m.offX + m.kx;
      m.z = SG.clamp(m.z0 + (m.z1 - m.z0) * u + m.meA * Math.sin(u * m.meF * TAU + m.mePh), W.zFar - 1, W.zNear) + m.offZ + m.kz;
    }
    if (dt > 0) { m.vx = (m.x - px) / dt; m.vz = (m.z - pz) / dt; }
  }

  var PQ1 = new THREE.Quaternion(), PQ2 = new THREE.Quaternion();
  function updateMonster(m, dt) {
    var C = m.C, def = m.def, fdt = dt * G.fieldK;
    var adt = m.data.frozen ? 0 : fdt;            // 被石化（shows.js 的「石化凝視」）：動作整個停格，但還是打得到
    if (m.data.pin) adt *= 1 - (m.data.pin.still || 0);        // 被釘在半空、癱軟了：平常的動作（呼吸、拍翅）慢慢停下來
    m.t += adt;
    m.hitT = Math.max(0, m.hitT - dt * 6);
    // 受擊的後仰：阻尼彈簧
    m.kickV += (-m.kick * 90 - m.kickV * 11) * dt; m.kick += m.kickV * dt;

    if (m.state === 1) {                          // 死亡中：倒下 + 化成魔法灰燼
      m.dieT += dt;
      var k = Math.min(1, m.dieT / m.dieDur);
      m.dieK = k;
      m.diss = SG.smooth(0.22, 1, k);
      if (SG.fx && rnd() < 0.9) SG.fx.embers(m, dt);
      if (k >= 1) { release(m); return; }
    } else if (m.state === 0) {
      // 特殊動作（巨人砸地、樹人咆哮…）：期間停下腳步
      if (m.show) { /* 表演中：動作進度由 shows.js 控制 */ }
      else if (C.actEvery) {
        if (m.act) {
          var pk = m.actT;
          m.actT += adt / C.actDur;
          if (C.actHit && pk < C.actHit && m.actT >= C.actHit && C.onAct && m.inst.group.visible) C.onAct(m);   // 被表演藏起來的：動作的特效、震動都不出
          if (m.actT >= 1) { m.act = 0; m.actT = 0; m.actCD = C.actEvery[0] + rnd() * (C.actEvery[1] - C.actEvery[0]); }
        } else if ((m.actCD -= adt) <= 0 && !m.road && m.u > 0.15 && m.u < 0.85) { m.act = 1; m.actT = 0; }
      }
      var go = m.act ? 0 : 1;
      m.moveK = kit.damp(m.moveK, go, 6, dt);
      // 滾動角色按每幀的接地距離前進，其餘沿用固定路線速率。
      var moveDt = adt * m.moveK * (m.data.slow || 1);
      if (m.road) moveDt *= m.pace * m.route.k;
      m.u += C.advance ? C.advance(m, moveDt) : m.du * moveDt;
      m.kx *= Math.exp(-4 * dt); m.kz *= Math.exp(-4 * dt);
      place(m, fdt > 0 ? fdt : dt);
      var speed = Math.hypot(m.vx, m.vz);
      if (C.move) C.move(m, adt);                 // 自訂移動（飛行高度、亂飛…）
      else if (m.fly) m.y = m.alt + Math.sin(m.t * m.altF * TAU * 0.25 + m.seed * 6) * m.altA + m.offY;
      else m.y = 0;
      m.y += m.gy + m.lift;                       // gy = 腳下的地面高度（樓梯）；lift = 表演用：被震飛、被樹根舉起
      m.ph += speed * fdt / (C.stride || 1.5) * TAU;
      // 朝向：面向前進方向，稍微轉向鏡頭（看得到臉）
      if (speed > 0.05) {
        var want = Math.atan2(m.vx, m.vz + speed * (C.faceCam !== undefined ? C.faceCam : 0.35));
        var dy = ((want - m.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
        m.yaw += dy * Math.min(1, dt * 3);
      }
      if (m.u >= 1) { release(m); return; }
    }
    // 位置與姿勢
    // pin = 表演把怪物釘在半空（shows.js 古樹人的魔藤貫穿）：
    //   { x, y, z：身體中心要在的位置, k：0..1 釘住的程度, rx, rz：軀幹往後仰 / 側翻的角度, still：0..1 平常的動作停下來多少 }
    // flight = 表演接管整隻的位置與朝向（shows.js 古龍「龍焰拉霸」的飛行）：{ x, y, z, yaw, pitch, roll }，沿路徑走的位置整個不用。
    //   x, y, z 是模型原點（站著時腳底的中心）；pitch > 0 = 鼻子往下、roll = 繞身體長軸側傾（three.js 的 rotation.x / .z，順序 YXZ）
    var g = m.inst.group, pin = m.data.pin, fl = m.data.flight;
    if (fl) { m.x = fl.x; m.y = fl.y; m.z = fl.z; m.yaw = fl.yaw; m.vx = m.vz = 0; }
    g.position.set(m.x, m.y, m.z);
    if (pin) g.rotation.set(pin.rx, m.yaw, pin.rz, 'YXZ');      // 先翻身、再轉到面對的方向
    else if (fl) g.rotation.set(fl.pitch || 0, m.yaw, fl.roll || 0, 'YXZ');
    else g.rotation.set(0, m.yaw, 0);
    g.scale.setScalar(m.size);
    C.animate(m.inst, m, dt);
    g.updateMatrixWorld(true);
    if (pin && pin.k > 0) {
      // 軀幹（第一顆命中球掛的那塊骨頭）的朝向鎖在 pin 指定的角度：動作再怎麼轉（包括死亡動畫的倒地、翻滾），
      // 軀幹都還是那樣躺在藤上，四肢、脖子、翅膀照樣垂、照樣抽。骨架靜止時每塊骨頭的朝向都跟整隻一樣，所以目標就是 g 現在的朝向
      var pb = m.inst.bones && m.inst.bones[C.hit[0][0]];
      if (pb) {
        pb.getWorldQuaternion(PQ1).invert();
        PQ2.copy(g.quaternion).multiply(PQ1);                    // 目標 × 現在的反轉 = 還差多少
        g.quaternion.premultiply(PQ1.set(0, 0, 0, 1).slerp(PQ2, Math.min(1, pin.k)));
        g.updateMatrixWorld(true);
      }
    }
    kit.uniforms(m.inst, m.hitT, m.diss, m.t, m.size);
    kit.hitWorld(C, m.inst, m.size, m.hw);
    if (pin && m.hw.length) {
      // 身體中心 = 第一顆命中球。不管怪物怎麼翻、動作怎麼擺（包括死亡動畫），每一幀都把它平移回 pin 指定的點；命中球跟著一起移
      var h0 = m.hw[0], ox = (pin.x - h0[0]) * pin.k, oy = (pin.y - h0[1]) * pin.k, oz = (pin.z - h0[2]) * pin.k;
      g.position.x += ox; g.position.y += oy; g.position.z += oz;
      g.updateMatrixWorld(true);
      for (var hi = 0; hi < m.hw.length; hi++) { m.hw[hi][0] += ox; m.hw[hi][1] += oy; m.hw[hi][2] += oz; }
    }
  }

  function release(m) {
    if (!m.active) return;
    m.active = false;
    G.count[m.def.id]--; G.left[m.def.id] = G.time;
    freeInst(m.inst);
    m.inst = null;
    if (G.lockTarget === m) { G.lockTarget = null; G.lockByClick = false; }
  }
  G.release = release;

  /* 擊殺：倒下、化成灰燼、噴出金幣。mul = 表演分配的倍率（錢等整場演完才入帳；沒給 = 一般擊殺，當下入帳），quiet = 身上不飄贏分 */
  function kill(m, b, mul, quiet) {
    m.state = 1; m.dieT = 0;
    m.dieDur = m.C.dieDur || [0.9, 1.3, 1.9, 2.4][m.def.tier];
    m.dieBet = b;
    if (mul === undefined) payout(m, Math.round(b * m.def.odds), m.def.odds);
    else coinShow(m, Math.round(b * mul), mul, quiet);
    if (SG.fx) SG.fx.killBurst(m);
    SG.sfx.kill(m);                                           // 爆散聲 + 這種怪物的叫聲 + 倒地
    if (m.C.onDie) m.C.onDie(m);
  }
  G.kill = kill;

  /* ---------- 派彩 ----------
   * 一般擊殺（payout）：當下入帳，座位上方跳獎圈（wincircle.js），金幣帶著錢飛回餘額。
   * 有大獎表演的：總額在開獎當下就決定了，但演完之前不能洩漏。先 holdPrize 記著，等表演、橫幅或總結面板都結束才 settlePrize：
   * 獎圈在那一刻才跳，餘額也在那一刻才變。演出途中噴的金幣（coinShow）不帶錢，也不會飛回餘額。 */
  function payout(m, win, mul) {
    if (win <= 0) return;
    if (mul >= 25 && !(SG.shows && SG.shows.stage)) {          // 大獎橫幅：滾完分才入帳
      var p = holdPrize(win), key = m.def.key;
      coinShow(m, win, mul, true);
      G.shake = Math.max(G.shake, 0.8);
      SG.hud.bigWin(m.def.name, mul, win, function () { settlePrize(p, key, mul); });
      return;
    }
    credit(win);
    if (SG.platform) SG.platform.add(win);
    if (SG.rings) SG.rings.show(m.def.key, win, mul);
    spray(m, win, mul, win);
    popWin(m, win, mul);
    checkMoney();
  }
  /* 演出用：噴金幣、飄贏分，不入帳 */
  function coinShow(m, win, mul, quiet) {
    if (win <= 0) return;
    spray(m, win, mul, 0);
    if (!quiet) popWin(m, win, mul);
  }
  G.coinShow = coinShow;
  function credit(win) { G.balance += win; G.stats.win += win; }
  /* 從怪物身上噴金幣，數量看倍率；carry = 這把金幣帶多少錢回餘額 */
  function spray(m, win, mul, carry) {
    var c = m.hw[0] || [m.x, 1, m.z], n = Math.min(40, 3 + Math.round(Math.sqrt(mul) * 3));
    if (SG.fx) SG.fx.coins(c[0], c[1], c[2], n, carry);
    else G.shown += carry;
    SG.sfx.coins(c[0], c[1], c[2], n);
  }
  function popWin(m, win, mul) {
    if (!SG.overlay) return;
    var c = m.hw[0] || [m.x, 1, m.z], P = cam.project2(c[0], c[1] + (m.C.height || 1) * 0.4 * m.size, c[2], []);
    SG.overlay.popup(P[0], P[1] - 20, win, mul >= 10 ? 1.3 : mul >= 5 ? 1.1 : 0.9);
  }
  /* 記著一筆還不能公布的大獎。排行榜的積分先記下（畫面上看不到），演到一半離開遊戲也不會丟 */
  function holdPrize(win) {
    if (SG.platform) SG.platform.add(win);
    G.heldWin += win;
    return { win: win };
  }
  /* 公布：入帳、跳獎圈，餘額的數字往上滾 */
  function settlePrize(p, key, mul) {
    G.heldWin -= p.win;
    if (p.win <= 0) return;
    credit(p.win);
    G.owed += p.win;
    if (SG.rings) SG.rings.show(key, p.win, mul);
    SG.sfx.play('coins.m');
    SG.hud.pulse();
    if (mul >= 25) G.shake = Math.max(G.shake, 0.35);
    checkMoney();
  }
  G.holdPrize = holdPrize; G.settlePrize = settlePrize;

  /* ====================================================================
   * 瞄準與施法
   * ==================================================================== */
  var RAY = new THREE.Vector3(), TMP = new THREE.Vector3();
  /* 從 o 沿單位方向 d 走 len，最先碰到哪隻怪物的命中球；pad = 光彈半徑。回傳 {t, m} 或 null */
  function castRay(ox, oy, oz, dx, dy, dz, len, pad, only) {
    var best = len, hm = null;
    for (var i = 0; i < MAXM; i++) {
      var m = G.monsters[i];
      if (!m.active || m.state !== 0 || m.held) continue;
      if (only && m !== only) continue;
      for (var j = 0; j < m.hw.length; j++) {
        var h = m.hw[j], r = h[3] + pad;
        var lx = h[0] - ox, ly = h[1] - oy, lz = h[2] - oz;
        var tca = lx * dx + ly * dy + lz * dz;
        if (tca < -r) continue;
        var d2 = lx * lx + ly * ly + lz * lz - tca * tca;
        if (d2 > r * r) continue;
        var t = tca - Math.sqrt(r * r - d2);
        if (t < 0) t = 0;
        if (t < best) { best = t; hm = m; }
      }
    }
    return hm ? { t: best, m: hm } : null;
  }
  G.castRay = castRay;

  function updateAim() {
    var lt = G.lockTarget;
    G.aimM = lt;
    if (lt) { var h = lt.hw[0]; G.aim.set(h[0], h[1], h[2]); G.aimOn = 2; return; }   // 有鎖定目標：魔杖指向牠，不跟著指標走
    cam.ray(G.pointerX, G.pointerY, RAY);
    var hit = castRay(cam.position.x, cam.position.y, cam.position.z, RAY.x, RAY.y, RAY.z, 200, 0);
    if (hit) { G.aim.copy(cam.position).addScaledVector(RAY, hit.t); G.aimOn = 2; G.aimM = hit.m; return; }
    // 沒指到怪物：瞄準視線上離地 aimHeight 的點（光彈平平地掃過去）
    var t = (CFG.wizard.aimHeight - cam.position.y) / RAY.y;
    if (!(t > 0)) t = 60;
    G.aim.copy(cam.position).addScaledVector(RAY, Math.min(t, 60));
    if (G.aim.z < CFG.world.edgeZ) G.aim.z = CFG.world.edgeZ;
    G.aimOn = 1;
  }

  function fire() {
    var b = null;
    for (var i = 0; i < G.bolts.length; i++) if (!G.bolts[i].active) { b = G.bolts[i]; break; }
    if (!b) { if (G.bolts.length >= CFG.maxBolts) return; b = {}; G.bolts.push(b); }
    var S = CFG.spread, sp = G.weapon === 1, B = bet() * (sp ? S.cost : 1);
    if (G.balance < B) {
      if (G.auto) { autoBroke(); return; }
      G.balance += CFG.refill; G.shown += CFG.refill; SG.hud.toast('學院贈送體驗金幣 +' + CFG.refill.toLocaleString());
      SG.sfx.play('ui.gift');
    }
    G.balance -= B; G.shown -= B;
    G.stats.shots++; G.stats.bet += B;
    var tip = SG.wizard ? SG.wizard.tip : TMP.set(0, 2, CFG.wizard.z);
    TMP.copy(G.aim).sub(tip);
    if (TMP.lengthSq() < 1) TMP.set(0, 0, -1);
    TMP.normalize();
    b.active = true; b.x = tip.x; b.y = tip.y; b.z = tip.z; b.dx = TMP.x; b.dy = TMP.y; b.dz = TMP.z;
    b.bet = B; b.bounce = 0; b.life = 3.5; b.age = 0; b.tier = tierOf(bet()); b.skim = false;
    b.spread = sp; b.speed = sp ? S.speed : CFG.boltSpeed; b.rad = sp ? S.radius : CFG.boltRadius;
    b.tgt = G.lockTarget || (sp || (G.aimM && G.aimM.road) ? G.aimM : null);       // 還在樓梯上、街道深處的太遠，光彈飛到時牠已經走開，一般光彈也追蹤
    b.tid = b.tgt ? b.tgt.id : 0;
    b.edge = Math.min(CFG.world.edgeZ, G.aimM ? G.aimM.z - 3 : 0);      // 瞄準樓梯上、街道深處的怪物：光彈要飛得到
    if (SG.wizard) SG.wizard.cast(b.tier, sp);
    if (sp) SG.sfx.play('spread.cast', { x: tip.x, y: tip.y, z: tip.z, gain: 0.9 + 0.05 * b.tier });
    else {                                                     // 押注越高，施法聲越厚、越低沉
      SG.sfx.play('cast', { x: tip.x, y: tip.y, z: tip.z, gain: 0.8 + 0.1 * b.tier, pitch: 1.05 - 0.05 * b.tier });
      if (b.tier >= 2) SG.sfx.play('cast.heavy', { x: tip.x, y: tip.y, z: tip.z, gain: b.tier === 3 ? 1 : 0.65 });
    }
    if (SG.fx) { if (sp) SG.fx.spreadMuzzle(tip, b.tier); else SG.fx.muzzle(tip, b.tier); }
    if (G.auto) {
      if (G.ai.limitShots && --G.aiLeft <= 0) G.stopAuto('指定的光彈數量已經用完');
      else checkMoney();
    }
  }
  /* 自動施法錢不夠：停止。但有大獎還沒入帳的話先等著，錢馬上就到 */
  function autoBroke() { if (!(G.heldWin > 0)) G.stopAuto('金幣不足，自動施法已停止'); }
  function tierOf(B) { var i = CFG.bets.indexOf(B); return i < 2 ? 0 : i < 4 ? 1 : i < 6 ? 2 : 3; }
  G.tierOf = tierOf;

  function updateBolt(b, dt) {
    b.age += dt; b.life -= dt;
    if (b.life <= 0) { b.active = false; return; }
    // 鎖定：轉向追蹤（轉彎速度有上限，所以會畫出弧線）
    var m = b.tgt;
    if (m && (!m.active || m.id !== b.tid || m.state !== 0 || m.held)) { m = b.tgt = G.lockTarget; b.tid = m ? m.id : 0; }   // 目標沒了：改追新的鎖定目標，沒有就直直飛
    if (m && m.hw.length) {
      var h = m.hw[0], tx = h[0] - b.x, ty = h[1] - b.y, tz = h[2] - b.z, tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      var turn = Math.min(1, CFG.homingTurn * dt * (1 + b.age * 2));
      b.dx += (tx - b.dx) * turn; b.dy += (ty - b.dy) * turn; b.dz += (tz - b.dz) * turn;
      var l = Math.hypot(b.dx, b.dy, b.dz); b.dx /= l; b.dy /= l; b.dz /= l;
    }
    var dist = b.speed * dt;
    var hit = castRay(b.x, b.y, b.z, b.dx, b.dy, b.dz, dist, b.rad, m || null);   // 鎖定光彈只會命中目標
    if (hit) {
      b.x += b.dx * hit.t; b.y += b.dy * hit.t; b.z += b.dz * hit.t;
      hitMonster(b, hit.m);
      return;
    }
    b.x += b.dx * dist; b.y += b.dy * dist; b.z += b.dz * dist;
    // 兩側的魔法屏障：反彈
    var bx = barrierX(b.z);
    if (Math.abs(b.x) > bx && b.dx * b.x > 0) {
      if (b.bounce >= CFG.maxBounce) { b.active = false; if (SG.fx) SG.fx.fizzle(b); return; }
      b.bounce++; b.dx = -b.dx; b.x = Math.sign(b.x) * bx;
      if (SG.fx) SG.fx.barrier(b);
    }
    // 從露台往下射的光彈降到掠地高度後，改為貼著地面平飛（不會一頭栽進地板，沒打中還能掃到後面的怪物）
    if (b.y < CFG.wizard.aimHeight && b.dy < 0 && !b.tgt) {
      var hl = Math.hypot(b.dx, b.dz);
      if (hl < 0.08) { b.active = false; if (SG.fx) SG.fx.groundHit(b); return; }
      b.y = CFG.wizard.aimHeight; b.dy = 0; b.dx /= hl; b.dz /= hl;
      if (!b.skim) { b.skim = true; if (SG.fx) SG.fx.skim(b); }
    }
    if (b.y < 0.05) { b.active = false; if (SG.fx) SG.fx.groundHit(b); return; }
    if (b.z < (m ? Math.min(b.edge, m.z - 3) : b.edge) || b.z > 12 || b.y > 12) { b.active = false; if (SG.fx) SG.fx.fizzle(b); }
  }

  /* 挨了一下：受擊閃光、後仰、往 (dx, dz) 方向被打退一小步 */
  function knock(m, dx, dz) {
    m.hitT = 1;
    if (m.C.onHit) m.C.onHit(m, dx, dz);
    m.kickV += 3.2 / (m.size * (m.C.mass || 1));
    m.kx += dx * 0.12 / (m.C.mass || 1); m.kz += dz * 0.12 / (m.C.mass || 1);
  }
  /* 開獎：擊殺機率 = rtp / 倍率。出獎模式（G.forceWin）每一發都開到擊殺 */
  function roll(odds) { return G.forceWin || rnd() < CFG.rtp / odds; }
  /* 開獎開到擊殺：stake = 算在這隻身上的押注 */
  function slay(m, stake) {
    if (m.def.special && SG.routes) SG.routes.stage();       // 還在樓梯上、霧裡的不當這場表演的配角
    if (m.def.special && SG.shows && SG.shows.trigger(m, stake)) { /* 交給表演；贏得的倍率在表演結束時才知道（shows.js 會呼叫 G.won） */ }
    else { kill(m, stake); G.won(m.def.odds); }
  }
  function hitMonster(b, m) {
    b.active = false;
    if (b.spread) { spreadHit(b, m); return; }
    knock(m, b.dx, b.dz);
    if (SG.fx) SG.fx.impact(b, m);
    SG.sfx.play('hit', { x: b.x, y: b.y, z: b.z, gain: 0.85 + 0.1 * b.tier, pitch: 1.04 - 0.04 * b.tier });
    if (G.shake < 0.06) G.shake = 0.06;
    if (roll(m.def.odds)) slay(m, b.bet);
  }
  /* 擴散彈命中：主目標 + 畫面上離牠最近的幾隻。費用平分，各自開獎。
   * 被波及的怪物要等電弧抵達（越遠越晚）才演出受擊與死亡，但結果在命中當下就開好了；
   * 開到擊殺的先標成 held（其他光彈打不到、不能鎖定、表演不會抓走），獎不會被搶走 */
  function spreadHit(b, m) {
    var S = CFG.spread, near = G.near(m.x, m.z, S.range, function (o) { return o !== m && selectable(o, 0); });
    var n = Math.min(S.count, near.length), stake = b.bet / (n + 1);
    knock(m, b.dx, b.dz);
    if (SG.fx) SG.fx.spreadImpact(b, m);
    SG.sfx.play('spread.hit', { x: b.x, y: b.y, z: b.z });
    if (G.shake < 0.12) G.shake = 0.12;
    for (var i = 0; i < n; i++) {
      var o = near[i], win = roll(o.def.odds);
      if (win) o.held = true;
      var ch = { m: o, id: o.id, t: S.delay * Math.hypot(o.x - m.x, o.z - m.z) / S.range, stake: stake, win: win, key: o.def.key, odds: o.def.odds, x: b.x, y: b.y, z: b.z };
      G.chains.push(ch);
      if (SG.fx) SG.fx.spreadArc(ch);
    }
    if (roll(m.def.odds)) slay(m, stake);
  }
  /* 電弧抵達被波及的怪物 */
  function updateChains(dt) {
    for (var i = G.chains.length - 1; i >= 0; i--) {
      var ch = G.chains[i], o = ch.m;
      if ((ch.t -= dt) > 0) continue;
      G.chains.splice(i, 1);
      if (!o.active || o.id !== ch.id) {
        // 牠在電弧抵達前就走出場外了：獎在命中當下已經開出來，照賠（沒有屍體可以噴金幣，直接入帳）
        if (ch.win) { settlePrize(holdPrize(Math.round(ch.stake * ch.odds)), ch.key, ch.odds); G.won(ch.odds); }
        continue;
      }
      if (o.state !== 0) continue;
      var dx = o.x - ch.x, dz = o.z - ch.z, l = Math.hypot(dx, dz) || 1;
      knock(o, dx / l, dz / l);
      if (SG.fx) SG.fx.spreadZap(o);
      SG.sfx.play('zap', SG.sfx.at(o));
      if (ch.win) { o.held = false; slay(o, ch.stake); }
    }
  }

  /* ====================================================================
   * 鎖定與自動
   * ==================================================================== */
  var PR = [0, 0, 0, 0];
  /* 可以鎖定：活著、沒被表演定住、鎖定點在畫面內。pad = 距離畫面邊緣幾個像素以內不算
   * （挑目標時用正值；檢查現有目標時用負值，讓牠走到畫面邊緣時不會一下鎖一下放） */
  function selectable(m, pad) {
    if (!m.active || m.state !== 0 || m.held || !m.hw.length) return false;
    cam.project2(m.hw[0][0], m.hw[0][1], m.hw[0][2], PR);
    return PR[3] > 0 && PR[0] >= pad && PR[0] <= SG.W - pad && PR[1] >= pad && PR[1] <= SG.H - pad;
  }
  function setLock(m, byClick) { G.lockTarget = m; G.lockByClick = !!(m && byClick); }

  /* 點選鎖定：指標壓到的怪物裡倍率最高的（一樣高就取離指標最近的） */
  function pickLock(x, y) {
    var best = null, bo = -1, bd = 1e9;
    for (var i = 0; i < MAXM; i++) {
      var m = G.monsters[i];
      if (!selectable(m, -40)) continue;
      for (var j = 0; j < m.hw.length; j++) {
        var h = m.hw[j];
        cam.project2(h[0], h[1], h[2], PR);
        var d = Math.hypot(PR[0] - x, PR[1] - y);
        if (d > h[3] * PR[2] + 16) continue;                  // 多給 16 像素，小隻的比較好點
        if (m.def.odds > bo || (m.def.odds === bo && d < bd)) { bo = m.def.odds; bd = d; best = m; }
      }
    }
    return best;
  }
  /* 自動挑目標：場上可鎖定的怪物裡，種類在玩家選擇清單中排最前面的；同一種取離上一個目標最近的（魔杖不用大幅轉向） */
  function aiTarget() {
    var list = G.ai.list, best = null, bp = 1e9, bd = 1e9;
    for (var i = 0; i < MAXM; i++) {
      var m = G.monsters[i];
      if (!m.active) continue;
      var p = list.indexOf(m.def.key);
      if (p < 0 || p > bp || !selectable(m, 30)) continue;
      var d = Math.hypot(PR[0] - G.lockPos[0], PR[1] - G.lockPos[1]);
      if (p < bp || d < bd) { bp = p; bd = d; best = m; }
    }
    return best;
  }
  function updateLock(dt) {
    var lt = G.lockTarget;
    if (lt && !selectable(lt, -20)) { setLock(null); lt = null; }
    if (!G.canFire()) { G.dropLock(); return; }              // 表演中禁止施法：不瞄準任何怪物；能施法了，自動模式再挑、鎖定模式等玩家點
    if (G.auto) {
      G.recheckT -= dt;
      if (!lt) { lt = aiTarget(); if (lt) setLock(lt, false); }
      else if (!G.lockByClick && G.recheckT <= 0) {
        // 有更優先的種類走進畫面：改打牠。同一種就不換（參考專案是在出怪時檢查；這裡的怪物是從畫面外走進來的，所以改成定時檢查）
        var b = aiTarget();
        if (b && b.def !== lt.def) { lt = b; setLock(b, false); }
      }
      if (G.recheckT <= 0) G.recheckT = 0.25;
    } else if (!lt) G.lockShoot = false;                      // 鎖定模式：目標沒了就停火，等玩家點下一隻
    if (lt) { cam.project2(lt.hw[0][0], lt.hw[0][1], lt.hw[0][2], PR); G.lockPos[0] = PR[0]; G.lockPos[1] = PR[1]; }
  }

  /* 自動施法的停止條件 */
  function checkMoney() {
    var A = G.ai;
    if (!G.auto) return;
    if (A.stopLess && G.balance < A.less) G.stopAuto('金幣低於 ' + A.less.toLocaleString('en-US') + '，自動施法已停止');
    else if (A.stopMore && G.balance > A.more) G.stopAuto('金幣高於 ' + A.more.toLocaleString('en-US') + '，自動施法已停止');
  }
  /* 玩家的光彈贏得 mul 倍（一般怪物在擊殺當下、特殊怪物在表演結束時呼叫） */
  G.won = function (mul) {
    if (G.auto && G.ai.stopOdds && mul > G.ai.limitOdds) G.stopAuto('贏得 ×' + Math.round(mul) + '，自動施法已停止');
  };
  /* 啟動自動施法。A = { list: [種類 key…]（順序 = 優先順序）, limitShots, shots, stopOdds, limitOdds, stopLess, less, stopMore, more } */
  G.startAuto = function (A) {
    if (!A || !A.list || !A.list.length) return;
    G.ai = A; G.aiLeft = A.limitShots ? A.shots : 0;
    G.auto = true; G.lock = false; G.lockShoot = false; G.recheckT = 0;
    setLock(null);
  };
  G.stopAuto = function (why) {
    if (!G.auto) return;
    G.auto = false;
    setLock(null);
    if (why) SG.hud.toast(why);
  };
  /* 鎖定模式開關（與自動互斥） */
  G.setLock = function (on) {
    if (on && G.auto) G.stopAuto();
    G.lock = !!on; G.lockShoot = false;
    setLock(null);
  };

  G.pointer = function (x, y, down) {
    if (G.pick && G.pick(x, y, down)) return;               // 表演裡的選擇（守財奴的抽牌）：指標交給表演，不當成施法或鎖定
    if (!down || !(G.lock || G.auto) || G.hold || !G.canFire()) return;   // 表演中禁止施法的時候不能鎖定
    var m = pickLock(x, y);
    if (m) { if (m !== G.lockTarget) SG.sfx.play('ui.lock'); setLock(m, true); if (G.lock) G.lockShoot = true; }
  };
  /* 切換武器：0 = 一般光彈，1 = 擴散彈。集氣到一半切換就收掉（還沒扣費） */
  G.setWeapon = function (w) {
    w = w ? 1 : 0;
    if (w === G.weapon) return;
    G.weapon = w; G.charging = false; G.charge = 0;
    G.fireCD = Math.max(G.fireCD, 0.12);
  };
  G.setBet = function (d) {
    var was = G.betIndex;
    G.betIndex = SG.clamp(G.betIndex + d, 0, CFG.bets.length - 1);
    if (G.betIndex !== was) SG.sfx.play('ui.bet'); else SG.sfx.play('ui.deny');   // 翻一頁；到底了就悶悶地頓一下
    SG.hud.setBet(bet());
  };
  /* 現在能不能施法：表演禁止施法（G.noFire）、電影鏡頭掌鏡或總結面板滾分中（G.cinema）都不行。
   * 不行的時候自動施法也等著、集氣中的擴散彈收掉不扣費；鎖定的目標放掉、也不能選新的（G.dropLock、G.pointer） */
  G.canFire = function () { return !G.showcase && !G.noFire && !G.cinema; };
  /* 禁止施法就放掉鎖定的目標。除了 updateLock，每幀在表演更新之後也再檢查一次（main.js 的 step）：
   * 這一幀才擊殺、才開始的表演，畫面上也不會留著準星 */
  G.dropLock = function () { if (G.canFire()) return; setLock(null); G.lockShoot = false; };
  /* 出獎模式開關（開發面板） */
  G.setForceWin = function (on) { G.forceWin = !!on; };
  /* 禁生（開發面板）。禁掉的種類不再自動出現，場上的也清掉；放行的種類馬上補滿，直接放在場中。
   * 全部（G.noSpawn）與特定種類（G.ban）各記各的，「全部」關掉就回到原本禁的那幾種；動了特定種類就以那份清單為準，「全部」跟著關掉。
   * 表演手上拿著怪物、不能抽掉，所以表演中先標記（m.cull），演完才清；這時放行的也不直接放進場中，取消冷卻讓牠們從場外走進來 */
  function barred(def) { return G.noSpawn || !!G.ban[def.key]; }
  G.barred = barred;
  G.setNoSpawn = function (on) { bar(!!on, G.ban); };
  G.setBan = function (keys) {
    var ban = {};
    keys.forEach(function (k) { ban[k] = true; });
    bar(false, ban);
  };
  function bar(all, ban) {
    var was = TYPES.map(barred);
    G.noSpawn = all; G.ban = ban;
    var back = TYPES.filter(function (t, i) {
      var now = barred(t);
      if (now !== was[i]) G.monsters.forEach(function (m) { if (m.active && m.def === t) m.cull = now; });
      return was[i] && !now;
    });
    sweep();
    back.forEach(function (t) { if (staging()) G.cd[t.id] = 0; else fill(t); });
    if (back.length && !staging()) BANDS.forEach(function (b) { restock(b, true); });
  }
  function staging() { return !!(SG.shows && SG.shows.list.length); }
  function sweep() {
    var out = G.monsters.filter(function (m) { return m.active && m.cull; });
    G.sweep = out.length > 0 && staging();
    if (!G.sweep) out.forEach(function (m) { release(m); });
  }
  /* 召喚（開發面板）：立刻放一隻在場中央附近，不用等牠從場外走進來。騰不出位子、那一種還沒準備好就回傳 null */
  G.summon = function (key) {
    var def = SG.TYPE_BY_KEY[key], C = def && SG.CREATURES[key];
    if (!def || !C || !C.ready || G.showcase || !makeRoom()) return null;
    var m = spawn(def, { u: 0.36 + rnd() * 0.2 });
    if (m && SG.fx) {
      var y = (m.alt || 0) + (C.height || 1.5) * m.size * 0.5, c = SG.fx.uiCol(def, 2.2);
      SG.fx.glow(m.x, y, m.z, 0.6, 3.2 * m.size, 0.45, c);
      SG.fx.groundBurst(m.x, m.z, 1.6 * m.size, c);
      SG.sfx.play('ui.summon', { x: m.x, y: y, z: m.z });
    }
    return m;
  };
  G.near = function (x, z, r, filter) {
    var out = [];
    G.monsters.forEach(function (m) {
      if (!m.active || m.state !== 0 || m.held) return;
      var d = Math.hypot(m.x - x, m.z - z);
      if (d <= r && (!filter || filter(m))) out.push({ m: m, d: d });
    });
    out.sort(function (a, b) { return a.d - b.d; });
    return out.map(function (o) { return o.m; });
  };

  /* ====================================================================
   * 出怪節奏（數量的規則在 CFG.field）
   * ==================================================================== */
  var FIELD = CFG.field, BANDS = ['boss', 'elite'];
  function total(band) {                          // 場上幾隻（沒給 = 全部），倒下、還沒化成灰的也算
    return TYPES.reduce(function (n, t) { return n + (!band || t.band === band ? G.count[t.id] : 0); }, 0);
  }
  function lack(band) { return G.only ? 0 : Math.max(0, FIELD[band] - total(band)); }      // 常駐的還缺幾隻
  function room(def) { return FIELD.max - total() - (def.band ? 0 : lack('boss') + lack('elite')); }      // 還能放幾隻：小怪不能佔掉常駐的位子
  function want(def) {
    if (barred(def)) return 0;
    if (G.only) return def.key === G.only ? Math.max(def.target || 0, 3) : 0;
    return def.band ? 0 : def.target;             // 常駐的由 restock 補
  }
  /* 常駐的缺了就補：抽一種還不在場上的，剛離場的那一種先不抽。同組的從兩側相對走，才不會疊在一起一路走到底 */
  function restock(band, warm) {
    for (var n = lack(band); n > 0; n--) {
      var c = TYPES.filter(function (t) { return t.band === band && !barred(t) && !G.count[t.id] && SG.CREATURES[t.key] && SG.CREATURES[t.key].ready; });
      c.sort(function (a, b) { return G.left[b.id] - G.left[a.id]; });
      if (c.length > 1 && G.left[c[0].id]) c.shift();
      if (!c.length) return;
      var mate = G.monsters.filter(function (m) { return m.active && m.def.band === band; })[0];
      spawnType(c[Math.floor(rnd() * c.length)], warm, mate && (mate.x1 > mate.x0 ? -1 : 1));
    }
  }
  /* 直接放一隻之前先騰位子：場上滿了就收掉最靠近場邊的小怪。表演中不能抽掉怪物，騰不出來就回傳 false */
  function makeRoom() {
    if (total() < FIELD.max) return true;
    if (staging()) return false;
    var out = G.monsters.filter(function (m) { return m.active && m.state === 0 && !m.held && !m.def.band && m !== G.lockTarget; })
      .sort(function (a, b) { return (b.road ? 0 : Math.abs(b.u - 0.5)) - (a.road ? 0 : Math.abs(a.u - 0.5)); })[0];
    if (out) release(out);
    return !!out;
  }
  function spawnType(def, warm, side) {
    var C = SG.CREATURES[def.key];
    if (!C || !C.ready) return;
    var n = def.group ? def.group[0] + Math.floor(rnd() * (def.group[1] - def.group[0] + 1)) : 1;
    n = Math.min(n, room(def), def.band ? 1 : want(def) - G.count[def.id]);
    if (n < 1) return;
    var u = warm ? 0.05 + rnd() * 0.85 : 0;
    var dir = side || (rnd() < 0.5 ? 1 : -1), z0 = SG.lerp(CFG.world.zFar, CFG.world.zNear, 0.05 + rnd() * 0.9), z1 = SG.lerp(CFG.world.zFar, CFG.world.zNear, 0.05 + rnd() * 0.9);
    var altK = rnd();
    if (C.spawnGroup && (G.count[def.id] || n < def.group[0])) return;     // 共同行進的地面隊伍等整隊離場再補，避免中途補一隊疊在一起
    var route = SG.routes.pick(def, n, warm, side);                        // 有些從樓梯下來、從霧裡走出來（routes.js）
    if (C.spawnGroup) { C.spawnGroup(def, n, warm, dir, z0, z1, route); return; }
    if (route) { spawn(def, { route: route, u: route.u }); return; }
    for (var i = 0; i < n; i++) {
      // 成群：同一條路線，彼此錯開一點
      var o = n > 1 ? { dir: dir, z0: z0, z1: z1, u: Math.max(0, u - i * 0.035), offZ: (rnd() - 0.5) * 1.6, offY: (rnd() - 0.5) * 0.6, altK: altK, speedK: 1 } : { u: u, dir: dir };
      spawn(def, o);
    }
  }

  /* 補滿一種，直接放在場中：開場，還有開發面板放行某一種的時候 */
  function fill(t) {
    var w = want(t) - G.count[t.id], n = t.group ? Math.ceil(w / ((t.group[0] + t.group[1]) / 2)) : w;
    for (var i = 0; i < n; i++) spawnType(t, true);
  }

  G.init = function (showcase) {
    SG.routes.init(SG.gfx.scene);
    G.only = SG.qs.get('only');
    TYPES.forEach(function (t) { if (SG.CREATURES[t.key] && SG.CREATURES[t.key].ready) G.prewarm(t.key, (t.target || 1) + 2); });
    if (showcase) { G.showcase = showcase; initShowcase(showcase); return; }
    var win = SG.qs.get('win');
    G.setForceWin(win !== null ? win !== '0' : CFG.forceWin);
    if (!G.only) CFG.ban.forEach(function (k) { G.ban[k] = true; });       // 預設不生的；開發面板有存清單就換成那一份
    TYPES.forEach(fill);                          // 小怪先放一批在場上，不要空蕩蕩的；常駐的大隻從場外走進來
    var demo = SG.qs.get('demo');
    if (demo) G.demo = { key: demo, t: 1.5 };
  };

  /* 展示模式：all = 每種一隻排成一排；<key> = 只放那一種在正中央 */
  function initShowcase(key) {
    var list = key === 'all' || key === '1' ? TYPES.filter(function (t) { return SG.CREATURES[t.key] && SG.CREATURES[t.key].ready; }) : [SG.TYPE_BY_KEY[key]];
    list.forEach(function (t, i) {
      var m = spawn(t, { u: 0.5, size: 1 });
      if (!m) return;
      m.showcase = true;
      var n = list.length, x = n === 1 ? 0 : (i - (n - 1) / 2) * (22 / n);
      m.x0 = m.x1 = x; m.z0 = m.z1 = n === 1 ? -1 : -6; m.meA = 0; m.du = 0;
      m.yaw = SG.qs.get('yaw') ? parseFloat(SG.qs.get('yaw')) : 0.35;
      // 單隻展示：鏡頭依身高自動取景
      if (n === 1 && !/cam=/.test(location.search)) {
        var H = (m.C.height || 2) * m.size, cy = m.fly ? SG.lerp(m.fly[0], m.fly[1], 0.3) : 0;
        cam.home.target.set(0, cy + H * 0.5, -1);
        cam.home.pos.set(0, cy + H * 0.62, -1 + H * 1.25 + 1.2);
      }
    });
  }

  G.update = function (dt) {
    G.time += dt;
    var i;
    // 出怪
    if (G.sweep) sweep();
    if (!G.showcase && !G.hold) {
      for (i = 0; i < TYPES.length; i++) if (!barred(TYPES[i])) G.cd[i] -= dt;
      G.spawnT = (G.spawnT || 0) - dt;
      if (G.spawnT <= 0) {
        G.spawnT = 0.35;
        BANDS.forEach(function (b) { restock(b); });
        for (i = 0; i < TYPES.length; i++) {
          var t = TYPES[i], w = want(t);
          if (G.count[i] < w && G.cd[i] <= 0) {
            spawnType(t, false);
            G.cd[i] = t.cd || (t.group ? 2.5 : 0.8) + rnd() * 1.5;
          }
        }
      }
    }
    if (G.demo) {
      G.demo.t -= dt;
      if (G.demo.t <= 0) {
        var dk = G.demo.key, dm = null;
        G.monsters.forEach(function (m) { if (m.active && m.state === 0 && m.def.key === dk && !dm) dm = m; });
        if (!dm && makeRoom()) dm = spawn(SG.TYPE_BY_KEY[dk], { u: 0.45 });
        SG.routes.stage();
        if (dm && SG.shows) SG.shows.trigger(dm, bet(), parseFloat(SG.qs.get('T')) || 0);
        G.demo = null;
      }
    }
    // 怪物
    SG.routes.step();
    for (i = 0; i < MAXM; i++) {
      var m = G.monsters[i];
      if (!m.active) continue;
      if (m.showcase) { m.ph += dt * 2.2; m.t += dt; showcaseStep(m, dt); continue; }
      updateMonster(m, dt);
    }
    SG.routes.shade();
    // 瞄準與施法
    updateLock(dt);
    updateAim();
    G.fireCD -= dt;
    // 自動：有目標就打，沒有就等；鎖定：點到怪物後連續施法到目標消失；一般：按住才施法
    var shoot = G.auto ? !!G.lockTarget : G.lock ? !!G.lockTarget && (G.lockShoot || G.firing) : G.firing;
    var can = G.canFire();
    if (G.weapon === 1) {
      // 擴散彈：先集氣、集滿才出手（開始集氣後放開也會射出這一發）；兩發之間總共隔 CFG.spread.interval 秒
      var SP = CFG.spread;
      if (!G.charging && shoot && G.fireCD <= 0 && can) {
        if (G.auto && G.balance < bet() * SP.cost) autoBroke();      // 自動模式錢不夠：不要白集一次氣
        else { G.charging = true; G.charge = 0; var wt = SG.wizard && SG.wizard.tip; SG.sfx.play('spread.charge', wt ? { x: wt.x, y: wt.y, z: wt.z } : null); }
      }
      if (G.charging) {
        if (!can || ((G.lock || G.auto) && !G.lockTarget)) { G.charging = false; G.charge = 0; }   // 鎖定／自動的目標在集氣途中沒了：收掉，不扣費
        else if ((G.charge += dt / SP.charge) >= 1) { G.charging = false; G.charge = 0; fire(); G.fireCD = SP.interval - SP.charge; }
      }
    } else if (shoot && G.fireCD <= 0 && can) { fire(); G.fireCD = CFG.fireInterval; }
    for (i = 0; i < G.bolts.length; i++) if (G.bolts[i].active) updateBolt(G.bolts[i], dt);
    updateChains(dt);
    // 大獎入帳：餘額的數字往上滾到定位
    if (G.owed > 0) { var up = G.owed < 1 ? G.owed : Math.max(1, G.owed * Math.min(1, dt * 7)); G.owed -= up; G.shown += up; }
    // 鏡頭震動
    if (G.shake > 0.001) {
      G.shake *= Math.exp(-dt * 5);
      G.shakeX = (rnd() - 0.5) * 0.5 * G.shake; G.shakeY = (rnd() - 0.5) * 0.4 * G.shake;
    } else { G.shakeX = G.shakeY = 0; }
  };

  function showcaseStep(m, dt) {
    var g = m.inst.group;
    m.x = m.x0; m.z = m.z0;
    m.y = m.fly ? SG.lerp(m.fly[0], m.fly[1], 0.3) : 0;
    if (m.C.move) { m.vx = 0; m.vz = 0; m.C.move(m, dt); }
    if (SG.qs.get('still')) m.ph = 0;
    m.hitT = Math.max(0, m.hitT - dt * 6);
    var fl = m.data.flight;                                     // 展示模式也吃 flight（測試飛行姿勢用）
    if (fl) { m.x = fl.x; m.y = fl.y; m.z = fl.z; m.yaw = fl.yaw; }
    g.position.set(m.x, m.y, m.z); g.rotation.set(fl ? fl.pitch || 0 : 0, m.yaw, fl ? fl.roll || 0 : 0, 'YXZ'); g.scale.setScalar(m.size);
    var k = SG.qs.get('act');
    if (k && m.C.actEvery) { m.act = 1; m.actT = (m.t * 0.3) % 1; m.moveK = 0; }
    var die = SG.qs.get('die');
    if (die) { m.dieK = parseFloat(die); m.diss = SG.smooth(0.22, 1, m.dieK); }
    m.C.animate(m.inst, m, dt);
    g.updateMatrixWorld(true);
    kit.uniforms(m.inst, m.hitT, m.diss, m.t, m.size);
    kit.hitWorld(m.C, m.inst, m.size, m.hw);
  }
})();
