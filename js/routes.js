/* ====================================================================
 * 走路路線：讓一部分怪物從場景深處走出來，不是全部都從畫面兩側進場。
 *   圖書館：小怪（南瓜、家精、小雪怪、幽魂）從後面書廊走上樓梯平台，沿旋轉樓梯下來，再走中央石階到主場，最後從左右兩側離開。
 *   街道：  中小型怪（同上，再加寶箱、雞蛇、狼人）從街道盡頭的霧裡走出來，穿過拱橋到主場，再從左右兩側離開。
 *
 * 一條路線 = 一串等距離的點（平面位置、地面高度、左右方向）。game.js 照怪物走過的距離查位置，其他行為（步伐、受擊、死亡）都不變。
 *   還沒走到主場的（m.road）：
 *     普通小怪看得清楚就打得到。有大獎表演的（幽魂、寶箱、雞蛇、狼人）要走進主場才打得到，因為表演的鏡頭只拍主場。
 *     開獎表演不會把牠們抓去當配角；換場景的時候收掉（樓梯、街道不在了）。
 * 要改比例、哪些怪物會走，改下面的 WORLDS。
 * ==================================================================== */
(function () {
  'use strict';
  const SG = window.SG, T = window.THREE, CFG = SG.CFG, smooth = SG.smooth, rnd = Math.random;
  const STEP = .06;                                           // 路線上每幾公尺存一個點
  const COURT = -19.4;                                        // 走到這裡就算進了主場
  const NEAR = 2.3;                                           // 前後兩隻至少隔幾公尺，太近後面的就放慢

  /* chance = 這些怪物有多少比例走路線；lanes = 有幾條；haste = 走到主場之前加快幾倍；fog = 霧的顏色；mist(z) = 那裡的霧有多濃 0..1 */
  const WORLDS = {
    library: { chance: .65, lanes: 2, haste: 1.12, make: library, who: ['pumpkin', 'brownie', 'snowling', 'wraith'] },              // 寶箱的腳張得比樓梯寬，會穿過欄杆，不走這裡
    street: { chance: .5, lanes: 3, haste: 1.4, make: street, who: ['pumpkin', 'brownie', 'snowling', 'wraith', 'chest', 'cockatrice', 'werewolf'],
      fog: new T.Color(.037, .116, .117), mist: z => smooth(27, 52, -z) }
  };
  const routes = SG.routes = { WORLDS };
  let world = null, since = 0;

  /* ---------- 路線的形狀 ---------- */
  /* 下樓梯的高度：p = 站在第幾個級面（整數 = 剛好在踏板邊緣），h = 一級多高。踏過邊緣才往下踩，腳不會陷進踏板裡 */
  function tread(p, h, count) {
    if (p > count - 1) return count * h;
    if (p <= -1) return 0;
    const j = Math.ceil(p);
    return h * (j + 1 - smooth(0, .62, j - p));
  }
  /* 兩點之間的平滑曲線，da、db = 起點、終點的行進方向（長度 = 轉彎的力道） */
  function curve(out, a, da, b, db, height) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .04);
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = t * t, w = u * t, h1 = 3 * u - 2 * w, h2 = w - 2 * u + t, h3 = w - u;
      const x = a[0] + (b[0] - a[0]) * h1 + da[0] * h2 + db[0] * h3, z = a[1] + (b[1] - a[1]) * h1 + da[1] * h2 + db[1] * h3;
      out.push([x, height ? height(z) : 0, z]);
    }
  }
  /* 從主場後緣轉彎，走到畫面的一側外面 */
  function leave(out, a, heading, dir, margin) {
    const W = CFG.world, same = dir * a[0] > 4, z = SG.lerp(same ? -8.5 : W.zFar + 3, W.zNear - .6, rnd());
    const b = [dir * (SG.game.barrierX(z) + margin), z], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.min(.85 * L, 2.5 * (b[1] - a[1]));
    curve(out, a, [heading[0] * k, heading[1] * k], b, [dir * .8 * L, 0]);
  }

  /* 圖書館。尺寸跟 tools/library/stairs.js（旋轉樓梯）、room.js（書廊、石階）一致，改模型要一起改 */
  function library(lane, dir, margin) {
    const side = lane ? 1 : -1, TOP = 8.3, FLOOR = 2.45, N = 17, out = [], radial = [];
    const spiral = i => {
      const a = -.195 + (Math.PI / 2 + .195) * i / N, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(1.61 * c, 1.45 * s);
      return { x: side * (16.2 - 6.61 * c), z: -27.02 - 3.58 * s, n: [side * -1.61 * c / l, -1.45 * s / l] };
    };
    const stone = z => tread((-21.27 - z) / .525, FLOOR / 8, 8);
    // 書廊（起點藏在大柱子後面）→ 樓梯平台
    const gallery = new T.CatmullRomCurve3([[21.3, -32.35], [19.7, -33.0], [18.1, -32.95], [17.25, -32.0], [16.95, -31.05], [16.2, -30.6]]
      .map(p => new T.Vector3(side * p[0], TOP, p[1]))).getSpacedPoints(150);
    gallery.forEach(p => out.push([p.x, TOP, p.z]));
    // 旋轉樓梯：靠左靠右都要沿著踏板的方向，才會跟踏板的邊緣對齊
    for (let i = N; i >= 0; i -= .08) {
      const p = spiral(i);
      radial[out.length] = p.n;
      out.push([p.x, FLOOR + tread(i, (TOP - FLOOR) / N, N), p.z]);
    }
    // 石平台 → 石階（高度只看 z）→ 主場
    const from = out.length, end = out[from - 1], foot = [end[0], end[2]], stair = [side * (7.4 + .6 * rnd()), -20.9];
    curve(out, foot, [side * .7, 5.2], stair, [-side * .9, 5.2], stone);
    for (let i = from; i < out.length; i++) {                 // 樓梯的最後一步踩到平台上
      const d = Math.hypot(out[i][0] - foot[0], out[i][2] - foot[1]);
      out[i][1] += (TOP - FLOOR) / N * (1 - smooth(0, .37, d));
    }
    leave(out, stair, [-side * .1, 1], dir, margin);
    return { points: out, radial, free: COURT };
  }

  /* 街道：沿著車道走，三條之間隔開 */
  function street(lane, dir, margin) {
    const x = (lane - 1) * 4.6 + (rnd() - .5) * 1.4, out = [[x, 0, -55]], far = [x, -55], near = [x * 1.12 + (rnd() - .5) * 1.2, -20.2];
    curve(out, far, [0, 30], near, [0, 30]);
    leave(out, near, [0, 1], dir, margin);
    return { points: out, radial: [], free: -60 };
  }

  /* 換成等距離的點 */
  function resample(raw, float) {
    const P = raw.points, at = [0];
    for (let i = 1; i < P.length; i++) at.push(at[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
    const len = at[at.length - 1], n = Math.floor(len / STEP) + 1;
    const r = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n), n, len: (n - 1) * STEP, road: 0, free: 0, k: 1 };
    const N = [], j0 = [];
    for (let i = 0, j = 0; i < n; i++) {
      const s = i * STEP;
      while (j < at.length - 2 && at[j + 1] < s) j++;
      const a = P[j], b = P[j + 1], d = at[j + 1] - at[j], t = d > 1e-9 ? Math.min(1, (s - at[j]) / d) : 0;
      r.x[i] = a[0] + (b[0] - a[0]) * t; r.y[i] = a[1] + (b[1] - a[1]) * t; r.z[i] = a[2] + (b[2] - a[2]) * t;
      j0[i] = j;
      if (r.z[i] < COURT) r.road = s;
      if (r.z[i] < raw.free) r.free = s;
    }
    // 左右的方向：平常是行進方向的右手邊，旋轉樓梯上沿著踏板
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a], l = Math.hypot(dx, dz) || 1;
      let nx = dz / l, nz = -dx / l;
      const f = raw.radial[j0[i]];
      if (f) { const sg = f[0] * nx + f[1] * nz < 0 ? -1 : 1; nx = f[0] * sg; nz = f[1] * sg; }
      N.push([nx, nz]);
    }
    blur(N.map(p => p[0]), r.nx, 9); blur(N.map(p => p[1]), r.nz, 9);
    if (float) blur(Array.from(r.y), r.y, 12);                // 飄在空中的不會一階一階往下踩
    return r;
  }
  function blur(src, out, w) {
    for (let i = 0; i < src.length; i++) {
      let sum = 0, c = 0;
      for (let j = Math.max(0, i - w); j <= Math.min(src.length - 1, i + w); j++) { sum += src[j]; c++; }
      out[i] = sum / c;
    }
  }

  /* ---------- 出怪 ---------- */
  const onRoad = f => SG.game.monsters.some(m => m.active && m.state === 0 && m.road && f(m));
  /* 這一次要不要走路線：要的話回傳一條路線（一群共用一條），不要就回傳 null。dir = 指定從哪一側離開（1 右、-1 左） */
  routes.pick = function (def, n, warm, dir) {
    const key = SG.worlds && SG.worlds.current, W = WORLDS[key];
    if (!W || W.who.indexOf(def.key) < 0) return null;
    if (rnd() >= (SG.game.time - since < 14 && !onRoad(() => true) ? 1 : W.chance)) return null;      // 剛換到這個場景：先來一隻
    const C = SG.CREATURES[def.key], tail = Math.max(0, n - 1) * 1.75, from = Math.floor(rnd() * W.lanes);
    for (let i = 0; i < W.lanes; i++) {
      const lane = (from + i) % W.lanes;
      // warm = 直接放在路上（開場）；平常從起點出發，等前面的走遠一點
      const s = warm ? tail + rnd() * 14 : 0;
      if (onRoad(m => m.route.lane === lane && m.s < s + NEAR + .8 && m.s > s - tail - NEAR)) continue;
      const r = resample(W.make(lane, dir || (rnd() < .5 ? 1 : -1), (C.margin || 2.5) * def.size * 1.06), !!def.fly);
      r.world = key; r.lane = lane; r.haste = W.haste; r.u = s / r.len;
      return r;
    }
    return null;
  };
  /* 走進路線：game.js 的 spawn 呼叫 */
  routes.enter = function (m, r) {
    const e = r.n - 1;
    m.route = r; m.road = true; m.len = r.len;
    m.x0 = r.x[0]; m.z0 = r.z[0]; m.x1 = r.x[e]; m.z1 = r.z[e];
  };

  /* 目前的位置：m.x、m.z、地面高度 m.gy。還沒出發的（一群裡排在後面的）先收在地底下 */
  routes.place = function (m) {
    const r = m.route, s = m.s = m.u * r.len, f = SG.clamp(s / STEP, 0, r.n - 1.001), i = f | 0, t = f - i, L = (a) => a[i] + (a[i + 1] - a[i]) * t;
    const sway = m.meA * Math.sin(m.u * m.meF * Math.PI * 2 + m.mePh) * smooth(r.free, r.free + 6, s), side = m.offZ + sway, over = s - f * STEP;
    m.x = L(r.x) + L(r.nx) * side + (r.x[i + 1] - r.x[i]) / STEP * over + m.kx;
    m.z = L(r.z) + L(r.nz) * side + (r.z[i + 1] - r.z[i]) / STEP * over + m.kz;
    m.gy = s < 0 ? -40 : L(r.y);
  };

  /* 每幀、怪物移動之前：誰打得到、前後的距離、霧、換場景 */
  routes.step = function () {
    const G = SG.game, now = SG.worlds.current, W = WORLDS[now], busy = !!(SG.shows && SG.shows.list.length);
    if (world !== now) { since = world ? G.time : -99; world = now; }
    const list = G.monsters.filter(m => m.active && m.road && m.state === 0);
    for (const m of list) { m.route.k = 1; }
    for (const m of list) {
      const r = m.route;
      if (r.world !== now) { G.release(m); continue; }
      const s = m.u * r.len;
      if (s >= r.road) { m.road = false; m.pace = 1; veil(m, 0); hold(m, false); continue; }
      m.pace = 1 + (r.haste - 1) * (1 - smooth(r.road - 5, r.road, s));
      const fog = W.mist ? W.mist(m.z) : 0;
      if (W.mist) veil(m, fog, W.fog);
      hold(m, busy || !!m.def.special || s < 0 || fog > .2);
      for (const o of list) {                                 // 同一條路前面有別隊的：跟在後面，不要疊上去
        const gap = o.route.lane === r.lane && o.route !== r && o.active ? o.s - s : 0;
        if (gap > 0 && gap < NEAR + 1) r.k = Math.min(r.k, smooth(NEAR - 1, NEAR + 1, gap));
      }
    }
  };
  function hold(m, on) {
    if (on) { if (!m.held) m.held = m.roadHeld = true; }
    else if (m.roadHeld) m.held = m.roadHeld = false;
  }
  /* 開獎表演開始之前：還在路上的都不參加 */
  routes.stage = function () { SG.game.monsters.forEach(m => { if (m.active && m.road && m.state === 0) hold(m, true); }); };

  /* ---------- 樓梯上的影子 ----------
   * 圖書館的樓梯與石階是烘好的木作，不接即時影子（只有地板接）。走在上面的怪物腳下墊一塊軟的暗影，踩到地板就換成真的影子。
   * 全部一次畫完；沒有怪物在樓梯上就不畫 */
  const MAX = 12;
  let blots = null, slot;
  routes.init = function (scene) {
    const g = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    slot = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); slot.setUsage(T.DynamicDrawUsage);
    const geo = new T.InstancedBufferGeometry(); geo.index = g.index; geo.setAttribute('position', g.attributes.position); geo.setAttribute('at', slot); geo.instanceCount = 0;
    blots = new T.Mesh(geo, new T.ShaderMaterial({
      name: 'StairShade', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec4 at; varying vec3 v; void main(){ v = vec3(position.xz, fract(at.w)); gl_Position = projectionMatrix * viewMatrix * vec4(at.xyz + position * floor(at.w) * 0.01, 1.0); }',
      fragmentShader: 'varying vec3 v; void main(){ float d = 1.0 - min(1.0, dot(v.xy, v.xy)); gl_FragColor = vec4(0.03, 0.015, 0.008, smoothstep(0.0, 0.85, d) * v.z); }'
    }));
    blots.name = 'StairShade'; blots.frustumCulled = false; blots.renderOrder = -1;
    scene.add(blots);
  };
  /* 每幀、怪物都移動完之後 */
  routes.shade = function () {
    if (!blots) return;
    let n = 0;
    for (const m of SG.game.monsters) {
      if (n >= MAX || !m.active || !m.route || m.gy < .02 || !m.inst.group.visible) continue;
      const k = .86 * smooth(0, .3, m.gy) * (1 - m.diss) * (m.fly ? .6 : 1), r = Math.round(100 * m.size * (m.C.height || 1) * (m.fly ? .22 : .46));
      slot.setXYZW(n++, m.x, m.gy + .03, m.z + .12, r + Math.min(.99, k));
    }
    blots.geometry.instanceCount = n; blots.visible = n > 0;
    if (n) slot.needsUpdate = true;
  };

  /* ---------- 霧 ----------
   * 街道的霧畫在場景自己的著色器裡，怪物不受影響。畫到這隻怪物的時候，把 three.js 的霧暫時調濃，畫完還原：不用改怪物的著色器 */
  const keep = new T.Color(), P = new T.Vector3();
  let density = -1;
  function veil(m, k, color) {
    const inst = m.inst;
    inst.mist = k; inst.mistColor = color;
    if (!k || inst.veiled) return;
    inst.veiled = true;
    inst.group.traverse(o => {
      if (!o.material) return;
      const before = o.onBeforeRender, after = o.onAfterRender, glow = o.material.blending === T.AdditiveBlending;
      o.onBeforeRender = function (renderer, scene, camera) {
        before.apply(this, arguments);
        const f = scene.fog;
        if (!inst.mist || !f) return;
        P.setFromMatrixPosition(inst.group.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const d = Math.max(1, -P.z), own = f.density * d, more = -Math.log(1 - Math.min(.998, inst.mist)), all = own * own + more;
        density = f.density; keep.copy(f.color);
        f.density = Math.sqrt(all) / d;
        if (glow) f.color.setRGB(0, 0, 0); else f.color.lerp(inst.mistColor, more / all);     // 發光的東西是疊加上去的：在霧裡只會變暗
      };
      o.onAfterRender = function (renderer, scene) {
        if (density >= 0) { scene.fog.density = density; scene.fog.color.copy(keep); density = -1; }
        after.apply(this, arguments);
      };
    });
  }
})();
