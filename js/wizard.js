/* 巫師學生（取代傳統魚機的砲台）：站在廣場近端的露台上、背對鏡頭，身穿深紫色羊毛長袍，
 * 圍著深紫與銀灰條紋的學院圍巾（原創配色），右手握著深色木魔杖。
 * 身體會轉向瞄準點，持杖的手臂指向目標，每次施法朝不同方向揮杖（上劈、上挑、斜劈、橫掃…，連發時接成連招）。
 * SG.wizard.tip = 魔杖尖端的世界座標（光彈從這裡射出）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, CFG = SG.CFG;

  var W = SG.wizard = { tip: new THREE.Vector3(0, 1.5, CFG.wizard.z), castTier: 0, castSpread: false, yaw: 0, glow: 0, heat: 0, swing: -1, ready: false };
  var SCALE = 1.94;   // V5 高一個模型單位，對應露台上原巫師的身高
  var inst, idle, tracks, aimSet = false, stride = 0;
  var PANEL = [['Back', 0, 1], ['Right', 1, 0], ['Front', 0, -1], ['Left', -1, 0]];
  var V = new THREE.Vector3(), D = new THREE.Vector3(), AIM = new THREE.Vector3(), REST_DIR = new THREE.Vector3();
  var Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), axis = new THREE.Vector3();

  /* ---- 揮杖動作 ----
   * 每次施法都是「朝某個方向揮一下」：上往下劈、下往上挑、四個斜向、左右橫掃（從巫師背後看，x 向右、y 向上）。
   * 揮杖的偏移量由三段彈簧接力傳下去：上臂追目標、前臂追上臂、手腕追前臂 —— 越末端越慢到、過頭越多，
   * 看起來就是手臂帶著魔杖甩出去的鞭打感；彈簧本身連續，所以不管多快連發、中途怎麼被打斷都不會跳動。
   * 連發時下一揮從上一揮停住的那一側揮回來（正對面 ±45°），自然接成連招，不會每發都重播同一個動作。
   * 擴散彈是另一種節奏：集氣時把魔杖舉起來（上、右上、左上輪流）、身體往後收，集滿的瞬間往正對面重重劈下去。 */
  var H = Math.SQRT1_2;
  var SWINGS = [
    { name: '下劈', d: [0, -1], w: 3 }, { name: '上挑', d: [0, 1], w: 1.2 },
    { name: '左斜劈', d: [-H, -H], w: 2.2 }, { name: '右斜劈', d: [H, -H], w: 2.2 },
    { name: '右上撩', d: [H, H], w: 1 }, { name: '左上撩', d: [-H, H], w: 1 },
    { name: '右橫掃', d: [1, 0], w: 0.6 }, { name: '左橫掃', d: [-1, 0], w: 0.6 }
  ];
  var PRE = 0.035, HOLD = 0.12, RELAX = 7;          // 起手往反方向收一下的時間、揮到底停住的時間、放鬆回瞄準姿勢的速率
  var arm = spring(), fore = spring(), wrist = spring();
  var st = { on: false, dx: 0, dy: -1, t: 0, pre: 0, amp: 1 }, last = -1, last2 = -1, WT = [];
  var punch = 0, punchV = 0;                        // 每次施法身體往前頂一下
  var RAISE = [1, 4, 5], DOWN = { 1: 0, 4: 2, 5: 3 };   // 擴散彈集氣時舉杖的方向 → 出手時劈下去的方向（正對面）
  var chOn = false, chDir = 1, chK = 0;             // 是否正在集氣、這次舉杖的方向、收緊的程度（平滑過的 0..1）
  var rnd = SG.rng(20261215);
  /* 杖尖最近走過的位置（環狀緩衝，[x, y, z, 時間]）：fx.js 用它畫揮杖的光痕 */
  var TRAIL = 12, ti;
  W.trail = []; W.trailHead = 0;
  for (ti = 0; ti < TRAIL; ti++) W.trail.push({ x: 0, y: 0, z: 0, t: -1 });

  /* 二階彈簧的解析解（與幀率無關）：s 追 (tx, ty)；w = 角頻率，z = 阻尼比（< 1 會稍微衝過頭再回來） */
  function follow(s, tx, ty, w, z, dt) {
    if (!(dt > 0)) return;
    var wd = w * Math.sqrt(1 - z * z), zw = z * w, e = Math.exp(-zw * dt), c = Math.cos(wd * dt), sn = Math.sin(wd * dt);
    var a = s.x - tx, b = (s.vx + zw * a) / wd;
    s.x = tx + e * (a * c + b * sn); s.vx = e * ((b * wd - zw * a) * c - (a * wd + zw * b) * sn);
    a = s.y - ty; b = (s.vy + zw * a) / wd;
    s.y = ty + e * (a * c + b * sn); s.vy = e * ((b * wd - zw * a) * c - (a * wd + zw * b) * sn);
  }

  /* 選這一揮的方向。手還停在上一揮的位置：從那一側揮回來；已經回到瞄準姿勢：照權重抽一個（不連續重複） */
  function pick() {
    var L = Math.hypot(arm.x, arm.y), sum = 0, i;
    for (i = 0; i < SWINGS.length; i++) {
      var d = SWINGS[i].d, w;
      if (L > 0.3) w = -(d[0] * arm.x + d[1] * arm.y) / L > 0.6 ? (i === last2 ? 0.35 : 1) : 0;
      else w = i === last ? 0 : SWINGS[i].w;
      WT[i] = w; sum += w;
    }
    var r = rnd() * sum;
    for (i = 0; i < SWINGS.length - 1; i++) { r -= WT[i]; if (r <= 0 && WT[i] > 0) break; }
    return i;
  }

  // V5 的待機帶有呼吸、髮絲和布料微風。逐幀先取絕對姿勢，再疊加玩家當下的動作。
  // 即使轉向或連發打斷上一揮，也不會切換片段、重置圍巾或累加上一幀的偏移。
  function idlePose(time) {
    var at = time % idle.duration;
    for (var i = 0; i < tracks.length; i++) {
      var track = tracks[i];
      track.target.fromArray(track.sample.evaluate(at));
    }
  }

  /* 主角自己的暖光：露台的火盆在身前，照亮袖子內側、手與肩線。火盆不是真的燈（env.js），這點光只寫在巫師的著色器裡，照不到別的東西。
   * WARM = 場景：[高度, 前後位置, 燭光]，沒寫的場景沒有；左右跟著他站的位置。輪廓邊緣淡掉，頭髮、布料才不會有一閃一閃的亮點（同 cmat.js 的 EDGE_CLEAN） */
  var WARM = { castle: [4.45, 9.2, 27], hall: [4.9, 8, 23] }, NONE = [0, 0, 0], warm = { value: new THREE.Vector4(0, 0, 9.2, 0) };
  function warmLight(m) {
    var base = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.customProgramCacheKey = function () { return key + '|warm'; };
    m.onBeforeCompile = function (sh, r) {
      base.call(m, sh, r);
      sh.uniforms.uWarmAt = warm;
      sh.fragmentShader = 'uniform vec4 uWarmAt;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `
if (uWarmAt.w > 0.0) {
  vec3 wl = (viewMatrix * vec4(uWarmAt.xyz, 1.0)).xyz - geometry.position; float d2 = dot(wl, wl); wl *= inversesqrt(d2);
  float edge = mix(1.0, smoothstep(0.05, 0.25, dot(geometryNormal, geometry.viewDir)) * edgeSoft, smoothstep(0.0, 0.35, -dot(wl, geometry.viewDir)));
  IncidentLight wi; wi.direction = wl; wi.color = vec3(1.0, 0.54, 0.23) * (uWarmAt.w * edge / max(d2, 0.2)); wi.visible = true;
  RE_Direct(wi, geometry, material, reflectedLight);
}
#include <lights_fragment_end>`);
    };
  }
  W.build = function (scene) {
    var t0 = performance.now(), asset = SG.assets.models.wizard;
    // 兩種材質合成一種；影子由合成後的網格自己投（self），避免換場隱藏巫師時改到全場共用的陰影材質。
    inst = kit.glbInstance({ key: 'wizard', model: asset.scene, slots: {}, self: true, casts: function () { return false; } });
    var B = inst.bones, u = inst.mats[0].userData.u;
    u.uCharK.value = 0;                               // 跟原巫師一樣吃場景背光，不加怪物專用的主光
    u.uRim.value.set(0.16, 0.14, 0.20, 3.2);
    inst.mats.forEach(function (m) { if (m.isMeshStandardMaterial) { m.defines.EDGE_CLEAN = ''; warmLight(m); } });   // 露台的火光就在臉前，去掉頭髮、帽兜、圍巾邊緣的亮點（cmat.js）
    idle = THREE.AnimationClip.findByName(asset.animations, '01_Idle');
    tracks = idle.tracks.map(function (track) {
      var path = THREE.PropertyBinding.parseTrackName(track.name);
      return { target: B[path.nodeName][path.propertyName], sample: track.createInterpolant() };
    });
    // V5 已伸臂，從綁定姿勢量出肩到杖尖的方向。杖在合批後仍由手腕下的兩個掛點帶動。
    B.wandTip.getWorldPosition(REST_DIR);
    REST_DIR.sub(B.shR.getWorldPosition(V)).normalize();
    W.group = inst.group;
    W.group.scale.setScalar(SCALE);
    W.group.position.set(CFG.wizard.x, CFG.wizard.y || 0, CFG.wizard.z);
    W.group.rotation.y = Math.PI;
    scene.add(W.group);
    W.inst = inst; W.wand = B.wandGrip;
    W.stats = { tris: 0 };
    W.group.traverse(function (o) {
      if (o.isMesh && !o.userData.shadowOnly) W.stats.tris += (o.geometry.index || o.geometry.attributes.position).count / 3;
    });
    W.buildMs = Math.round(performance.now() - t0);
    W.ready = true;
    W.update(0);
  };

  // 用旋轉向量在待機姿勢上疊加動作，與 V5 預覽的關節軸一致。
  function turn(bone, x, y, z) {
    var angle = Math.sqrt(x*x + y*y + z*z);
    if (angle > 1e-7) bone.quaternion.multiply(Q2.setFromAxisAngle(axis.set(x, y, z).multiplyScalar(1 / angle), angle));
  }

  function spring() { return { x: 0, y: 0, vx: 0, vy: 0 }; }
  var balance = spring(), fingers = spring(), torso = spring(), impulse = spring(), hood = spring();
  var sleeveR = spring(), sleeveL = spring(), folds = spring(), hem = spring();
  var scarf = [spring(), spring(), spring(), spring(), spring(), spring()];
  var scarfGain = [0.75, 0.72, 0.71, 0.86, 1, 1];

  function sleeve(cuff, bell, s, v, h, spin, dt) {
    follow(s, v, h, 23, 0.72, dt);
    turn(cuff, -0.24*v - 0.12*(v-s.x), -0.12*h - 0.079*spin, 0.12*(h-s.y));
    turn(bell, -0.155*v + 0.088*s.x, -0.11*h, 0.158*s.y - 0.072*spin);
  }

  // 布料相對於已自然垂下的 V5 原姿勢擺動。加速度取自上身轉動與俯仰，停下便回落。
  function fabric(B, dt, heading, lean, heat) {
    if (!dt) { torso.x = heading; torso.y = lean; }
    follow(torso, heading, lean, 13, 0.79, dt);
    var spin = SG.clamp(heading - torso.x, -0.72, 0.72), jab = lean - torso.y;
    follow(impulse, spin, jab + 0.13*punch, 23, 0.68, dt);
    follow(hood, impulse.x, impulse.y, 18, 0.66, dt);
    turn(B.hoodBase, 0.15*hood.y, -0.056*hood.x, 0.112*hood.x);
    turn(B.hoodRim, 0.11*impulse.y, -0.043*hood.x, 0.085*impulse.x);
    turn(B.hoodPoint, 0.29*hood.y + 0.022*heat, -0.115*hood.x, 0.22*hood.x);
    var flow = spin + 0.33*balance.x, lift = 0.72*Math.max(0, jab) + 0.22*Math.abs(spin) + 0.115*heat + 0.08*chK;
    for (var i = 0; i < scarf.length; i++) {
      var s = scarf[i], gain = scarfGain[i];
      follow(s, flow, lift, 31 - 2.3*i, 0.64, dt);
      flow = s.x; lift = s.y;
      var swing = 0.38*lift + 0.065*impulse.y + 0.04*chK + 0.018*heat;
      var torque = -0.097*flow + 0.035*fingers.x;
      if (!i) {
        var flex = 0.06*jab - 0.12*spin;
        turn(B.scarf1, 0.43*swing, 0.4*torque + 0.3*flex, 0.056*flow + flex);
      } else turn(B['scarf' + (i+1)], gain*swing, gain*torque, gain*0.112*flow);
    }
    var sweep = arm.x - fingers.x, nod = arm.y - fingers.y;
    turn(B.fringe, 0.145*impulse.y - 0.026*nod, -0.084*spin + 0.018*sweep, 0.019*sweep);
    turn(B.nape, -0.102*impulse.y, 0.069*spin - 0.025*sweep, -0.021*sweep);
    turn(B.hairL, -0.078*impulse.y, -0.054*spin, 0.016*sweep);
    turn(B.hairR, -0.078*impulse.y, -0.054*spin, 0.016*sweep);
    follow(folds, spin, punch, 16, 0.76, dt);
    follow(hem, folds.x, folds.y, 15, 0.72, dt);
    var flare = 0.014*Math.abs(folds.x) + 0.005*heat;
    for (var j = 0; j < PANEL.length; j++) {
      var p = PANEL[j], side = p[1]*flare, depth = p[2]*flare;
      turn(B['fold'+p[0]], -0.036*folds.y + depth, -0.091*folds.x + 0.017*balance.x, -0.024*folds.x + 0.008*sweep + side);
      turn(B['hem'+p[0]], -0.052*hem.y + depth*0.68, -0.051*hem.x + 0.012*sweep, -0.026*hem.x + 0.012*sweep + side);
    }
  }

  /* 施法：朝一個新的方向揮杖。tier = 押注等級，等級越高揮得越開；spread = 擴散彈（集氣舉起來的魔杖往正對面劈下去，力道更大） */
  W.cast = function (tier, spread) {
    var i = spread ? DOWN[chDir] : pick(), d = SWINGS[i].d;
    last2 = last; last = i; W.swing = i;
    st.on = true; st.dx = d[0]; st.dy = d[1]; st.t = 0;
    st.pre = spread || Math.hypot(arm.x, arm.y) > 0.3 ? 0 : PRE;   // 從靜止出手才需要先往反方向收一下；連招中、集氣後手已經在另一側了
    st.amp = spread ? 1.3 : 1 + 0.1 * (tier || 0);
    punchV += spread ? 9 : 5.5;
    if (!spread) W.heat = Math.min(1, W.heat + 0.4);
    W.castTier = tier; W.castSpread = !!spread; W.glow = 1;
  };

  W.update = function (dt) {
    if (!W.ready) return;
    var G = SG.game, t = SG.time || 0, B = inst.bones;
    // 表演的電影鏡頭飛到法師前面時（鏡頭穿過、或法師已在鏡頭後方）把法師藏起來，免得近拍到法師的手臂
    W.group.visible = !(G && G.showcase) && !(SG.cam.shot && SG.cam.shot.w > 0.02 && SG.cam.position.z < CFG.wizard.z + 2.6);
    var hold = SG.shows && SG.shows.wiz;                      // 表演接管主角（雲巔鬥法）
    var wl = !hold && WARM[SG.worlds.current] || NONE;
    warm.value.set(W.group.position.x, wl[0], wl[1], wl[2]);
    if (hold) W.group.visible = hold.show;
    W.glow = Math.max(0, W.glow - dt * 3);
    W.heat = Math.max(0, W.heat - dt * 1.5);                  // 連發的熱度：越高，大臂擺得越小、動作越集中在手腕
    // 揮杖：這一刻的目標偏移 → 三段彈簧
    var tx = 0, ty = 0, charging = !!(G && G.charging);
    if (charging) {
      // 擴散彈集氣：魔杖舉向這次抽到的方向，越接近集滿舉得越高
      if (!chOn) { var prev = chDir; do { chDir = RAISE[(rnd() * 3) | 0]; } while (chDir === prev); st.on = false; }
      var cd = SWINGS[chDir].d, ck = 0.3 + 0.8 * SG.smooth(0, 1, G.charge);
      tx = cd[0] * ck; ty = cd[1] * ck;
    } else if (st.on) {
      st.t += dt;
      var k = st.t < st.pre ? -0.9 : st.t < st.pre + HOLD ? 1 : Math.exp(-(st.t - st.pre - HOLD) * RELAX);
      if (k > 0 && k < 0.01) st.on = false;
      else { tx = st.dx * st.amp * k; ty = st.dy * st.amp * k; }
    }
    // 單發：彈簧硬，一甩就到；連發：放軟一點，一揮剛好花掉一個施法間隔，收尾正好落在下一發出手的瞬間
    chOn = charging;
    chK = kit.damp(chK, charging ? 1 : 0, charging ? 12 : 20, dt);
    var heat = W.heat;
    follow(arm, tx, ty, SG.lerp(40, 30, heat), 0.6, dt);
    follow(fore, arm.x, arm.y, SG.lerp(58, 46, heat), 0.55, dt);
    follow(wrist, fore.x, fore.y, SG.lerp(64, 52, heat), 0.42, dt);
    punchV += (-punch * 320 - punchV * 18) * dt; punch += punchV * dt;
    punch = SG.clamp(punch, -0.3, 0.3);

    idlePose(t);
    // 換座位：側身滑過去，身體往移動的方向傾、腳步輕輕起伏（腳在畫面外）
    var side = dt > 0 ? (CFG.wizard.x - W.group.position.x) / dt : 0;
    W.group.position.x = CFG.wizard.x;
    stride = kit.damp(stride, SG.clamp(side / 6, -1, 1), 14, dt || 1);
    var aim = G ? G.aim : V.set(0, 1, -6);
    var dx = aim.x - W.group.position.x, dz = aim.z - W.group.position.z;
    var want = SG.clamp(Math.atan2(-dx, -dz), -CFG.wizard.yawMax, CFG.wizard.yawMax);
    W.yaw = kit.damp(W.yaw, want, 10, dt || 1);
    W.group.rotation.y = Math.PI + W.yaw * 0.55;
    var tw = W.yaw * 0.45, ax = arm.x, ay = arm.y;
    var lean = 0.33*punch + 0.028*heat - (ay < 0 ? 0.054 : 0.034)*ay - 0.055*chK;
    var bend = -0.026*ay + 0.052*punch - 0.016*chK;
    B.pelvis.position.x -= 0.003*ax;
    B.pelvis.position.y -= 0.033*Math.max(punch, 0) + 0.006*heat + 0.003*chK;
    B.pelvis.position.z += -0.008*chK + 0.005*punch;
    B.pelvis.position.y += 0.016*Math.abs(stride)*Math.sin(t*22);
    turn(B.pelvis, 0, -0.030*ax, 0.009*ax + 0.10*stride);
    turn(B.spine, lean, 0.45*tw - 0.036*ax, 0.014*ax);
    turn(B.chest, bend, 0.55*tw - 0.090*ax, 0.026*ax);
    fabric(B, dt, W.yaw - 0.126*ax + 0.45*stride, lean + bend, heat);

    // 持杖側以當前肩關節為原點，先平滑追蹤世界座標，再轉回胸口的局部方向。
    var sh = B.shR;
    sh.getWorldPosition(D);
    D.subVectors(aim, D);
    if (D.lengthSq() < 1e-4) D.set(0, 0, -1);
    D.normalize();
    if (!aimSet || !(dt > 0)) { AIM.copy(D); aimSet = true; }
    else AIM.lerp(D, 1 - Math.exp(-22*dt)).normalize();
    D.copy(AIM).applyQuaternion(sh.parent.getWorldQuaternion(Q).invert());
    // 快速切換兩側鎖定目標時，限制手臂橫越胸口的幅度。
    var yaw = SG.clamp(Math.atan2(D.x, D.z), -0.62, 0.92);
    var pitch = SG.clamp(Math.asin(SG.clamp(D.y, -1, 1)), -1.05, 0.7);
    D.set(Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch));
    sh.quaternion.premultiply(Q.setFromUnitVectors(REST_DIR, D));
    turn(B.neck, -0.08*punch - 0.26*pitch, 0.041*ax + 0.095*tw, -0.015*ax);
    turn(B.head, 0.046*ay - 0.018*chK - 0.31*pitch - 0.107*punch, 0.065*ax + 0.295*tw, -0.03*ax);

    // V5 的手臂沿 +Z 前伸。沿用原本的連發節奏，依骨架的揮杖軸分配肩、肘、腕的力道。
    var AS = 0.235 - 0.138*heat, AE = 0.248 - 0.107*heat, AW = 0.415 - 0.127*heat;
    // V5 肩線比舊模型低，持杖略抬、手腕下壓，避免下劈的光點被下注欄遮住。
    var raise = 0.12*(1 - chK) + 0.046*Math.max(0, -ay);
    var sx = -ay*AS*(ay < 0 ? 1.08 : 0.88) + 0.27*punch - 0.014*heat - raise;
    var sy = -ax*(AS + 0.10) + 0.022*chK;
    var ex = -fore.y*AE*(fore.y < 0 ? 0.65 : 1) - 0.194*chK - 0.018*heat;
    var ey = -fore.x*AE*0.80 + 0.027*chK;
    turn(sh, sx, sy, 0.024*ax - 0.046*chK);
    turn(B.elR, ex, ey, 0.047*fore.x - 0.048*chK);
    turn(B.haR, 0.45*raise - wrist.y*AW*(wrist.y < 0 ? 0.52 : 1), -wrist.x*AW*0.88 - 0.022*chK, 0.10*wrist.x + 0.064*wrist.y - 0.052*chK);
    sleeve(B.cuffR, B.bellR, sleeveR, sx+ex-pitch, sy+ey+yaw, impulse.x, dt);

    // 另一手維持平衡，掌指稍晚跟上；兩側袖擺分開回落。
    follow(balance, ax, ay, 24, 0.70, dt);
    follow(fingers, balance.x, balance.y, 28, 0.68, dt);
    var lx = -0.18 - 0.080*heat + 0.094*balance.y - 0.17*chK;
    var elbow = -0.175 - 0.115*heat - 0.44*punch - 0.227*chK - 0.066*balance.y;
    turn(B.shL, lx, -0.038*balance.x, -0.13 - 0.070*chK - 0.034*heat + 0.045*balance.x);
    turn(B.elL, elbow, -0.051*balance.x + 0.035*chK, -0.036*balance.x);
    turn(B.haL, -0.084*chK + 0.086*fingers.y, -0.112*fingers.x, -0.056*chK);
    turn(B.fingersL, -0.15*chK + 0.094*heat + 0.095*fingers.y, 0.048*chK, 0.027*balance.x);
    turn(B.thumbL, -0.072*chK + 0.042*fingers.y, 0.094*chK, -0.034*heat);
    sleeve(B.cuffL, B.bellL, sleeveL, lx+elbow, -0.089*balance.x + 0.035*chK, impulse.x, dt);
    if (hold && hold.z !== undefined) { W.group.position.set(hold.x, hold.y, hold.z); W.group.rotation.y = Math.PI + hold.yaw; }
    else if (W.group.position.y !== CFG.wizard.y) W.group.position.set(CFG.wizard.x, CFG.wizard.y, CFG.wizard.z);
    W.group.updateMatrixWorld(true);
    kit.uniforms(inst, 0, 0, t, SCALE);
    W.tip.setFromMatrixPosition(B.wandTip.matrixWorld);
    if (dt > 0) {
      W.trailHead = (W.trailHead + 1) % TRAIL;
      var tp = W.trail[W.trailHead];
      tp.x = W.tip.x; tp.y = W.tip.y; tp.z = W.tip.z; tp.t = t;
    }
  };
})();
