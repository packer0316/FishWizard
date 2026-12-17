/* 鐵鍊守財奴（原創造型，取材自民間傳說裡守著金子的老哥布林）：駝背到上身幾乎往前趴的老守財奴，站直約 1.3 公尺，
 * 駝著的時候頭頂只到 1 公尺；背上那只錢袋比牠整個人還大 —— 袋口高過肩膀（滿出來的金幣堆到 1.45 公尺），袋底拖在身後的地上。
 * 皮膚是帶粉紅的皺皮，一對垂向兩側的蝙蝠大耳、又長又勾的鼻子（鼻尖垂到下巴以下）、黃色的細眼、薄薄的歪嘴笑。
 * 肩上披著深紫色、金線織花的厚披肩（上半是一圈圈的粗針織，下半是織金花紋，下擺破爛、垂著流蘇），
 * 胸前別著鑲紅寶石的金太陽胸針；穿著打補丁的皮褲、扣環長靴，右手拄著一根箍了金環的扭曲木杖。
 * 兩隻手腕都銬著鉚釘鐵銬，各拖著一條粗大生鏽的鐵鍊；錢袋是打了補丁的粗麻布袋，用兩條帶銅扣的皮背帶揹著。
 *
 * 網格（共用一副骨架）：
 *   主網格（皮膚＋皮革＋金屬，細節貼圖 A = skin、B = rock）：
 *     身體  粗格點：軀幹、手臂、皮褲、靴子、背帶、下半截脖子（上端是斷頭時露出來的灰燼斷面，平常藏在頭的脖子裡）
 *     頭    細格點：顱骨、五官、大耳朵、上半截脖子（下端同樣是灰燼斷面）—— 頭與身體是分開雕的兩塊，所以斷頭時切口乾淨
 *     五官  最細格點：眼珠、眼皮、牙齒；      手  細格點：手指、指甲；      小配件  細格點：銅扣、胸針、鐵銬、鉚釘
 *     鐵鍊、木杖：直接產生的網格（每一節鍊環各掛一根骨頭，位置由鍊條模擬決定）
 *   布料網格（細節貼圖 A = burlap、B = linen）：錢袋、袋口滿出來的金幣、披肩。
 *     披肩的下擺用材質的 tatter 鏤空成流蘇（只作用在細節 B 的布料上，錢袋不受影響）；披肩的織金花紋在著色器裡畫（看近也清楚）。
 *
 * 平常的動作：拄著杖、駝著背小碎步往前走，錢袋跟著晃、慢半拍才定住；鐵鍊是真的在地上拖（簡單的繩索模擬，會繞過錢袋）。
 *   特殊動作（m.act）：停下來把錢袋往上一顛、再左右晃兩下，金幣叮噹作響、袋口冒出幾點金光（onAct）。
 *   死亡（沒有表演時的備用動作）：腿一軟往前撲倒，錢袋從背上翻過來壓在身上，木杖掉在地上。
 *
 * 表演用（shows.js 寫入 m.data.exe；null / undefined = 平常的樣子）。所有權重 0..1，這裡面另外做了平滑，不會跳：
 *   drag      被手銬的鐵鍊拖行：仰躺（帶一點側身）在地上，雙臂被鍊子往頭頂前方扯直，腿拖在後面，錢袋拖在身後。拖行方向 = 模型的 +z
 *   kneel     跪在處刑台上，上身往前趴、脖子（掛點 neck）伸進頸枷，頭抬起來看前方（+z）；錢袋還揹在背上、往後上方翹
 *   reach     （跪著）右手越過肩膀伸進袋口（掛點 bagMouth）摸牌
 *   hold      雙手伸到臉的正前方捧著一把扇開的牌：牌面在鼻子、嘴、下巴前方約 10 cm（世界尺寸），牌的上緣到鼻子中段，眼睛露在上面
 *             （掛點 fan 在雙手中間；fan 骨頭的 +z = 牌背朝外的方向、+y = 牌的上方）。手臂不夠長時沿骨頭方向拉長（armMatrix）
 *   push      把牌往前遞（疊在 hold 上）        tug    捨不得：牌往下收一點、搖頭（搖頭的擺動在這裡做）
 *   slump     垂頭喪氣：手垂下、肩膀塌下去      flinch 縮成一團（刀落下前）      struggle 掙扎扭動（被鎖上時）
 *   face      { grin, sneer, plead, shock }：眉毛、眼皮、嘴角、下顎、耳朵（豎起 / 下垂 / 往後貼）
 *   look      眼睛（與頭，在跪姿允許的範圍內）要看的世界座標點；null = 不指定
 *   chainTo   [左, 右]：鍊子另一端要扣住的世界座標點（null = 平常拖在地上）
 *   chainK    [左, 右] 0..1：鍊子從原本的樣子飛向 chainTo 的進度（末端先飛、整條像蛇一樣扭動）；1 = 扣住，
 *             掛在手腕與 chainTo 之間自然下垂（懸鏈線，模擬出來的），距離比鍊長還遠時拉直
 *   headOff   true = 斷頭：頭（連耳朵、眼睛）脫離身體，受重力掉到 floorY（世界座標的高度），彈一下、滾一小段；
 *             兩邊的斷面都是暗色的灰燼帶一點餘燼的光（不是血肉）。身體維持跪姿（癱軟）。之後 m.state = 1 照常一起溶解
 *   floorY    頭掉下去的地面高度（世界座標）
 * exe 有值時不播平常的走路、特殊動作與備用的死亡動作（死亡時只溶解），根的位置由 m.data.flight 決定。
 * 鍊長：每條 NL 節、每節 0.11 公尺（模型尺寸，乘上 size 才是世界尺寸）。 */
(function () {
  'use strict';
  var SG = window.SG, kit = SG.kit, P = SG.SDF.P, N3 = SG.SDF.noise3, FBM = SG.SDF.fbm3, sm = SG.smooth;
  var PI = Math.PI, TAU = PI * 2, V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  var clamp = SG.clamp, lerp = SG.lerp;

  // ---- 向量小工具（陣列） ----
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.hypot(a[0], a[1], a[2]); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function pr(p, r) { return [p[0], p[1], p[2], r]; }
  function opt(base, extra) { var r = {}, k; for (k in base) r[k] = base[k]; for (k in extra) r[k] = extra[k]; return r; }
  function mix3(a, b, k, out) { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; }
  function sx(p, s) { return [p[0] * s, p[1], p[2]]; }
  function perp(v, ref) { return unit(sub(ref, mul(v, dot(ref, v)))); }       // ref 去掉 v 方向的分量
  function bbOf(c, R) { return [c[0] - R, c[1] - R, c[2] - R, c[0] + R, c[1] + R, c[2] + R]; }

  // ---- 自訂的基本形體（介面同 SG.SDF.P：{ d(x,y,z), bb }） ----
  /* 有方向的圓角方塊：ax = 三個互相垂直的單位向量，h = 沿這三軸的半尺寸 */
  function obox(c, ax, h, rad) {
    var X = ax[0], Y = ax[1], Z = ax[2], hx = h[0] - rad, hy = h[1] - rad, hz = h[2] - rad;
    return { d: function (x, y, z) {
      x -= c[0]; y -= c[1]; z -= c[2];
      var a = Math.abs(x * X[0] + y * X[1] + z * X[2]) - hx, b = Math.abs(x * Y[0] + y * Y[1] + z * Y[2]) - hy, e = Math.abs(x * Z[0] + y * Z[1] + z * Z[2]) - hz;
      var ox = a > 0 ? a : 0, oy = b > 0 ? b : 0, oz = e > 0 ? e : 0;
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(a, b, e), 0) - rad;
    }, bb: bbOf(c, Math.hypot(h[0], h[1], h[2])) };
  }
  /* 有方向的橢球：ax 三軸、r 三軸半徑 */
  function oell(c, ax, r) {
    var X = ax[0], Y = ax[1], Z = ax[2];
    return { d: function (x, y, z) {
      x -= c[0]; y -= c[1]; z -= c[2];
      var a = (x * X[0] + y * X[1] + z * X[2]), b = (x * Y[0] + y * Y[1] + z * Y[2]), e = (x * Z[0] + y * Z[1] + z * Z[2]);
      var px = a / r[0], py = b / r[1], pz = e / r[2], k0 = Math.sqrt(px * px + py * py + pz * pz);
      var qx = px / r[0], qy = py / r[1], qz = pz / r[2], k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1;
    }, bb: bbOf(c, Math.max(r[0], r[1], r[2])) };
  }
  /* 圓柱：兩端圓心 a、b，半徑 r，邊緣圓角 rad */
  function cyl(a, b, r, rad) {
    var ba = sub(b, a), L = len(ba), u = mul(ba, 1 / L), c = lerp3(a, b, 0.5), hl = L / 2 - rad, rr = r - rad;
    return { d: function (x, y, z) {
      var px = x - c[0], py = y - c[1], pz = z - c[2], t = px * u[0] + py * u[1] + pz * u[2];
      var qx = px - u[0] * t, qy = py - u[1] * t, qz = pz - u[2] * t;
      var dr = Math.sqrt(qx * qx + qy * qy + qz * qz) - rr, dl = Math.abs(t) - hl;
      var ox = dr > 0 ? dr : 0, oy = dl > 0 ? dl : 0;
      return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(dr, dl), 0) - rad;
    }, bb: bbOf(c, Math.hypot(L / 2, r)) };
  }
  /* 圓環：中心 c、法線 n（環所在平面的法線）、大半徑 R、管半徑 r */
  function ring(c, n, R, r) {
    n = unit(n);
    return { d: function (x, y, z) {
      x -= c[0]; y -= c[1]; z -= c[2];
      var h = x * n[0] + y * n[1] + z * n[2], qx = x - n[0] * h, qy = y - n[1] * h, qz = z - n[2] * h;
      var q = Math.sqrt(qx * qx + qy * qy + qz * qz) - R;
      return Math.sqrt(q * q + h * h) - r;
    }, bb: bbOf(c, R + r) };
  }

  /* ==================================================================== 骨架 */
  // 靜止姿勢 = 參考圖側面的駝背姿勢（模型座標：腳底中心為原點、+z 正面、+x = R 側）
  var PEL = [0, 0.60, -0.04], SPN = [0, 0.72, 0.0], CHS = [0, 0.85, 0.12], NK = [0, 0.93, 0.30];
  var HJ = [0, 0.86, 0.47];                                   // 頭頸關節 = 斷頭的切口（頭的脖子從這裡插進身體的脖子）
  var SHO = [0.15, 0.93, 0.19];
  var ELB = { R: [0.25, 0.71, 0.14], L: [-0.20, 0.69, 0.22] };
  var WRI = { R: [0.25, 0.79, 0.37], L: [-0.205, 0.455, 0.27] };
  var HIP = [0.09, 0.56, -0.04], KNE = [0.105, 0.31, 0.09], ANK = [0.11, 0.085, -0.05];
  var SACK0 = [0, 1.12, -0.16], SACKB = [0, 0.30, -0.85];    // 錢袋：袋口那一端（跟著胸口）、袋底那一端（跟著根，貼地）
  var MOUTH_C = [0, 1.31, -0.12];                             // 袋口中心
  var NL = 16, PITCH = 0.11;                                  // 鍊條：每條幾節、節距（公尺）
  // 頭部座標系：原點在頭頸關節，臉往下傾 HA；hp(側, 上, 前) → 模型座標
  var HA = 0.10, HC = Math.cos(HA), HS = Math.sin(HA);
  function hp(x, u, f) { return [HJ[0] + x, HJ[1] + u * HC - f * HS, HJ[2] + u * HS + f * HC]; }
  function hoff(x, u, f) { return sub(hp(x, u, f), HJ); }
  var HU = [0, HC, HS], HF = [0, -HS, HC], HX = [1, 0, 0];
  var NAX = unit(sub(HJ, NK));                                 // 脖子的軸（身體 → 頭）
  var EYE = function (s) { return hp(s * 0.040, 0.048, 0.188); };

  // 手：W = 手腕、hf = 手腕 → 指根的方向、n = 掌心朝向
  var HANDS = {
    R: { W: WRI.R, hf: unit([0, -0.22, 1]), n0: [-0.1, -1, -0.2] },          // 拄杖的手：掌心朝下壓在杖頭上
    L: { W: WRI.L, hf: unit(sub(WRI.L, ELB.L)), n0: [1, 0, 0.1] }           // 垂著的手：掌心朝內
  };
  ['L', 'R'].forEach(function (k) {
    var h = HANDS[k];
    h.n = perp(h.hf, h.n0);
    h.t = unit(cross(h.n, h.hf));                              // 橫過指根的方向
    h.fa = add(h.W, h.hf, 0.088);                              // 指根關節（第一節）
    h.fb = add(add(h.fa, h.hf, 0.046), h.n, 0.012);            // 第二節關節
    h.palm = add(add(h.W, h.hf, 0.05), h.n, 0.014);            // 掌心
  });
  var CANE_TOP = add(HANDS.R.palm, HANDS.R.n, 0.028), CANE_BOT = [0.27, 0.0, 0.52];
  // 鐵銬（在前臂上）與扣鍊子的鐵環
  var CUFF = {};
  ['L', 'R'].forEach(function (k) {
    var f = unit(sub(WRI[k], ELB[k])), c = add(WRI[k], f, -0.05);
    var dn = k === 'R' ? perp(f, [0, -1, 0]) : perp(f, [0, 0, 1]);
    CUFF[k] = { f: f, c: c, dn: dn, ring: add(c, dn, 0.062) };
  });

  function rig(M) {
    M.bone('base', null, [0, 0, 0])
      .bone('root', 'base', [0, 0, 0])
      .bone('pelvis', 'root', PEL)
      .bone('spine', 'pelvis', SPN)
      .bone('chest', 'spine', CHS)
      .bone('neck', 'chest', NK)
      .bone('head', 'neck', HJ)
      .bone('jaw', 'head', hp(0, -0.045, 0.1))
      .bone('lipL', 'head', hp(-0.056, -0.052, 0.162))
      .bone('lipR', 'head', hp(0.056, -0.052, 0.162))
      .bone('browL', 'head', hp(-0.04, 0.074, 0.19))
      .bone('browR', 'head', hp(0.04, 0.074, 0.19))
      .bone('lidL', 'head', EYE(-1))
      .bone('lidR', 'head', EYE(1))
      .bone('eyeL', 'head', EYE(-1))
      .bone('eyeR', 'head', EYE(1))
      .bone('earL', 'head', hp(-0.085, 0.04, 0.05))
      .bone('earR', 'head', hp(0.085, 0.04, 0.05))
      .bone('ear2L', 'earL', EAR[-1].mid)
      .bone('ear2R', 'earR', EAR[1].mid)
      .bone('sack', 'chest', SACK0)
      .bone('sackB', 'root', SACKB)
      .bone('fan', 'base', [0, 0.8, 0.6]);
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', h = HANDS[k];
      M.bone('sh' + k, 'chest', sx(SHO, s))
        .bone('el' + k, 'sh' + k, ELB[k])
        .bone('ha' + k, 'el' + k, WRI[k])
        .bone('fa' + k, 'ha' + k, h.fa)
        .bone('fb' + k, 'fa' + k, h.fb)
        .bone('th' + k, 'ha' + k, add(add(h.W, h.hf, 0.025), h.t, 0.02))
        .bone('hip' + k, 'pelvis', sx(HIP, s))
        .bone('kn' + k, 'hip' + k, sx(KNE, s))
        .bone('ft' + k, 'kn' + k, sx(ANK, s));
    });
    M.bone('cane', 'haR', CANE_TOP);
    for (var i = 0; i < NL; i++) { M.bone('cL' + i, 'base', chainRest(-1, i)); M.bone('cR' + i, 'base', chainRest(1, i)); }
    return M;
  }
  /* 鍊環在模型裡的擺放位置（只決定網格的靜止座標；實際位置每幀由模擬決定） */
  function chainRest(s, i) { return [s * 0.42, 0.03, 0.5 - i * PITCH]; }

  /* 耳朵的幾何：基部、往外後下方伸出、外半段（ear2）可以再往下垂 */
  var EAR = {};
  [-1, 1].forEach(function (s) {
    var base = hp(s * 0.085, 0.04, 0.05);
    var a = unit(add(add(mul(HX, s), HF, -0.28), HU, -0.12));            // 耳朵伸出的方向
    var b = perp(a, add(HU, HF, 0.25));                                   // 耳朵的「高」（耳殼的寬度方向）
    var n = unit(cross(a, b)); if (dot(n, HF) < 0) n = mul(n, -1);        // 耳殼內側朝前
    EAR[s] = { base: base, a: a, b: b, n: n, L: 0.235, mid: add(base, a, 0.235 * 0.48) };
  });

  /* ==================================================================== 材質與顏色 */
  var SKIN = SG.lin(0xc48778), SKIN_D = SG.lin(0x8c5048), SKIN_R = SG.lin(0xcf7a70), SKIN_P = SG.lin(0xd8a294);
  var LEATH = SG.lin(0x5c3b24), LEATH_D = SG.lin(0x3a2416), BOOT = SG.lin(0x3b2618), IRON = SG.lin(0x45403b), RUST = SG.lin(0x6e3c1e);
  var BURLAP = SG.lin(0x9a7452), BURLAP_D = SG.lin(0x6a4c34), PATCH = SG.lin(0x3e2a1c), PURPLE = SG.lin(0x4a1034), PURPLE_D = SG.lin(0x2c0820), GOLD = SG.lin(0xe2a542);
  function mats(M) {
    return M.mat('skin', { color: SKIN, rough: 0.58, det: 1, amt: 1.0, sheen: 0.12 })
      .mat('lip', { color: SG.lin(0x8a4a44), rough: 0.45, det: 1, amt: 0.5 })
      .mat('mouth', { color: SG.lin(0x2a0c0c), rough: 0.5 })
      .mat('nail', { color: SG.lin(0x9c8456), rough: 0.35, det: 1, amt: 0.3 })
      .mat('eye', { color: SG.lin(0xd9a020), rough: 0.06, emis: 0.22 })
      .mat('pupil', { color: SG.lin(0x0a0604), rough: 0.06 })
      .mat('tooth', { color: SG.lin(0xb8a26a), rough: 0.35 })
      .mat('ash', { color: SG.lin(0x1a1412), rough: 0.9, emis: 0.0 })
      .mat('ember', { color: [1.0, 0.32, 0.06], rough: 0.9, emis: 1.4 })
      .mat('shirt', { color: SG.lin(0x4a3a2a), rough: 0.95 })
      .mat('leather', { color: LEATH, rough: 0.62, det: 1, amt: 0.55, sheen: 0.06 })
      .mat('patch', { color: SG.lin(0x7a5232), rough: 0.7, det: 1, amt: 0.6 })
      .mat('boot', { color: BOOT, rough: 0.5, det: 1, amt: 0.45 })
      .mat('sole', { color: SG.lin(0x1c120b), rough: 0.8 })
      .mat('strap', { color: SG.lin(0x4e2e19), rough: 0.55, det: 1, amt: 0.5 })
      .mat('brass', { color: SG.lin(0xb68c3c), rough: 0.32, metal: 1 })
      .mat('iron', { color: IRON, rough: 0.55, metal: 0.8, det: 2, amt: 0.7 })
      .mat('gold', { color: GOLD, rough: 0.26, metal: 1, emis: 0.05 })
      .mat('gem', { color: SG.lin(0xa0101a), rough: 0.05, emis: 0.35 })
      .mat('wood', { color: SG.lin(0x5a3a22), rough: 0.7, det: 2, amt: 0.35 })
      .mat('burlap', { color: BURLAP, rough: 0.95, det: 1, amt: 1.0, sheen: 0.12 })
      .mat('sackpatch', { color: PATCH, rough: 0.8, det: 1, amt: 0.7, sheen: 0.15 })
      .mat('rope', { color: SG.lin(0x8a6a40), rough: 0.92, det: 1, amt: 0.8 })
      .mat('coins', { color: GOLD, rough: 0.3, metal: 1, emis: 0.05 })
      .mat('shawl', { color: PURPLE, rough: 0.9, det: 2, amt: 1.0, sheen: 0.4 });
  }

  // 皮膚：粉紅底、皺褶處偏暗、鼻頭耳緣泛紅
  function skinCol(x, y, z, out) {
    var n = FBM(x * 14 + 3, y * 14, z * 14, 3) * 0.5 + 0.5;
    mix3(SKIN, SKIN_D, clamp((n - 0.45) * 1.6, 0, 0.6), out);
    var sp = N3(x * 60, y * 60, z * 60);
    if (sp > 0.55) mix3(out, SKIN_D, (sp - 0.55) * 1.2, out);                // 老人斑
    return out;
  }
  // 頭部的皮膚：在 skinCol 上加鼻頭、耳殼內側的紅，與眼窩、法令紋的暗
  function headCol(x, y, z, out) {
    skinCol(x, y, z, out);
    var q = sub([x, y, z], HJ), u = dot(q, HU), f = dot(q, HF), ax = Math.abs(x);
    var nose = sm(0.24, 0.3, f) * sm(-0.16, -0.06, u) * sm(0.03, 0.0, ax);
    if (nose > 0) mix3(out, SKIN_R, nose * 0.55, out);
    var ex = ax - 0.04, eu = u - 0.048, ef = f - 0.17, ed = Math.sqrt(ex * ex + eu * eu + ef * ef);
    if (ed < 0.04) mix3(out, SKIN_D, sm(0.04, 0.015, ed) * 0.55, out);
    var ear = sm(0.09, 0.13, ax) * sm(0.02, -0.02, f + (ax - 0.09) * 0.3);
    if (ear > 0) mix3(out, SKIN_R, ear * 0.35, out);
    return out;
  }
  // 皺紋：額頭的橫紋、脖子的頸紋、全身細碎的起伏
  var wrinkle = memo(function (x, y, z) { return N3(x * 70, y * 70, z * 70) * 0.0012 + N3(x * 22 + 4, y * 22, z * 22) * 0.002; });
  var headWr = memo(function (x, y, z) {
    var q = sub([x, y, z], HJ), u = dot(q, HU), f = dot(q, HF), ax = Math.abs(x);
    var fh = sm(0.08, 0.11, u) * sm(0.2, 0.13, u) * sm(0.11, 0.16, f) * sm(0.075, 0.03, ax);
    var w = fh * 0.0022 * Math.sin(u * 190 + N3(x * 30, y * 30, z * 30) * 1.2);
    var cr = sm(0.045, 0.07, ax) * sm(0.08, 0.04, Math.abs(u - 0.05)) * sm(0.11, 0.16, f) * sm(0.21, 0.17, f);   // 魚尾紋
    w += cr * 0.0015 * Math.sin(Math.atan2(u - 0.05, ax - 0.04) * 14);
    var nl = sm(0.05, 0.0, Math.abs(ax - 0.045 - (0.05 - u) * 0.2)) * sm(0.03, -0.01, u) * sm(-0.07, -0.04, u) * sm(0.14, 0.18, f);   // 法令紋
    w -= nl * 0.003;
    return w + wrinkle(x, y, z);
  });
  var neckWr = memo(function (x, y, z) {
    var q = sub([x, y, z], NK), t = dot(q, NAX);
    return 0.0028 * Math.sin(t * 150 + N3(x * 25, y * 25, z * 25) * 2) + wrinkle(x, y, z);
  });
  // 灰燼的斷面：炭黑底、裂縫透出暗橘的餘燼（自發光用頂點色）
  function ashCol(x, y, z, out) {
    var n = N3(x * 140 + 7, y * 140, z * 140) * 0.6 + N3(x * 60, y * 60 + 3, z * 60) * 0.4;
    var e = sm(0.25, 0.6, n);
    out[0] = 0.02 + e * 0.9; out[1] = 0.016 + e * 0.22; out[2] = 0.012 + e * 0.03;
    return out;
  }
  // 皮褲：深淺斑駁、磨白的膝蓋與縫線
  function leatherCol(x, y, z, out) {
    var n = FBM(x * 9 + 1, y * 9, z * 9, 3) * 0.5 + 0.5;
    mix3(LEATH, LEATH_D, clamp(n * 1.5 - 0.35, 0, 1), out);
    var sc = N3(x * 40, y * 12, z * 40);
    if (sc > 0.4) mix3(out, SG.lin(0x7a5a40), (sc - 0.4) * 0.6, out);
    return out;
  }
  var leatherD = memo(function (x, y, z) { return N3(x * 18, y * 9, z * 18) * 0.006 + N3(x * 50, y * 50, z * 50) * 0.0015; });
  function bootCol(x, y, z, out) {
    var n = FBM(x * 12 + 5, y * 12, z * 12, 2) * 0.5 + 0.5;
    mix3(BOOT, SG.lin(0x24170e), clamp(n * 1.4 - 0.3, 0, 1), out);
    mix3(out, SG.lin(0x5a4636), sm(0.05, 0.0, y) * 0.5, out);                // 鞋底邊的泥
    return out;
  }
  function ironCol(x, y, z, out) {
    var n = FBM(x * 30 + 2, y * 30, z * 30, 3) * 0.5 + 0.5;
    return mix3(IRON, RUST, sm(0.45, 0.75, n) * 0.85, out);
  }
  var ironD = memo(function (x, y, z) { return N3(x * 90, y * 90, z * 90) * 0.0012; });
  // 麻布袋：大塊深淺、髒污、往下越髒
  function burlapCol(x, y, z, out) {
    var n = FBM(x * 3 + 2, y * 3, z * 3, 3) * 0.5 + 0.5;
    mix3(BURLAP, BURLAP_D, clamp(n * 1.6 - 0.45, 0, 1), out);
    mix3(out, SG.lin(0x4e3a28), sm(0.35, 0.0, y) * 0.45, out);
    // 補丁：深色方塊＋淺色的縫線
    for (var i = 0; i < SACK_PATCH.length; i++) {
      var p = SACK_PATCH[i], q = sub([x, y, z], p.c), a = dot(q, p.u), b = dot(q, p.v), e = dot(q, p.n);
      if (Math.abs(e) > 0.12) continue;
      var dx = Math.abs(a) - p.w, dy = Math.abs(b) - p.h, dd = Math.max(dx, dy);
      if (dd < 0) {
        mix3(out, PATCH, 0.85, out);
        var st = Math.max(dx, dy);
        if (st > -0.016 && st < -0.006) { var ph = (dx > dy ? b : a) * 90; if (Math.sin(ph) > 0.2) mix3(out, SG.lin(0xc8a878), 0.75, out); }
      }
    }
    // 背後中央一道直的縫線
    var sx2 = Math.abs(x), rear = sm(-0.4, -0.7, z);
    if (sx2 < 0.012 && rear > 0 && Math.sin(y * 140) > 0.1) mix3(out, SG.lin(0xc8a878), 0.6 * rear, out);
    return out;
  }
  var SACK_PATCH = [];
  var SAX = unit([0, -0.72, -0.7]), SAY = unit(cross(SAX, [1, 0, 0]));       // 錢袋的長軸（袋口 → 袋底）與橫軸
  var sackD = memo(function (x, y, z) {
    var qx = x - MOUTH_C[0], qy = y - MOUTH_C[1], qz = z - MOUTH_C[2], t = qx * SAX[0] + qy * SAX[1] + qz * SAX[2];
    var a = Math.atan2(qx, qx * SAY[0] + qy * SAY[1] + qz * SAY[2]), n = N3(x * 5 + 3, y * 4, z * 5);
    var d = n * 0.01 + N3(x * 16, y * 16, z * 16) * 0.004;
    // 從袋口往下放射的長褶（被裡面的重量往下拉）：靠近袋口深、往袋底慢慢攤平
    d += Math.abs(Math.sin(a * 4.5 + n * 2.2 + t * 1.5)) * 0.02 * sm(1.35, 0.15, t) * sm(0.0, 0.18, t);
    d += Math.sin(t * 22 + n * 3) * 0.006 * sm(0.4, 0.12, y);                    // 袋底壓在地上：鬆垮的橫紋
    d += Math.sin(Math.atan2(x, z - MOUTH_C[2]) * 14) * 0.012 * sm(1.08, 1.24, y);   // 袋口收緊的褶子
    for (var i = 0; i < SACK_PATCH.length; i++) {
      var p = SACK_PATCH[i], q = sub([x, y, z], p.c), aa = dot(q, p.u), b = dot(q, p.v);
      if (Math.abs(dot(q, p.n)) < 0.12 && Math.abs(aa) < p.w && Math.abs(b) < p.h) d += 0.004;
    }
    return d;
  });
  // 披肩：深紫底，上半段（針織）偏亮、下半段偏暗；金線花紋在著色器裡
  function shawlCol(x, y, z, out) {
    var n = FBM(x * 6 + 4, y * 6, z * 6, 3) * 0.5 + 0.5;
    mix3(PURPLE, PURPLE_D, clamp(n * 1.5 - 0.4, 0, 1), out);
    if (y > 0.8) mix3(out, SG.lin(0x5e1846), 0.35, out);
    return out;
  }
  var shawlD = memo(function (x, y, z) {                                       // 針織：一圈圈的粗棱
    var rib = sm(0.74, 0.8, y) * (0.0075 * Math.sin(y * 95 + N3(x * 8, y * 3, z * 8) * 0.8));
    return rib + N3(x * 30, y * 30, z * 30) * 0.002;
  });
  var drapeD = memo(function (x, y, z) { return N3(x * 30, y * 12, z * 30) * 0.0018; });
  /* 位移函式的快取：距離場在同一點會對每個部件各算一次，共用同一個位移函式的部件只要算一次 */
  function memo(fn) {
    var lx = NaN, ly = NaN, lz = NaN, lv = 0;
    return function (x, y, z) { if (x !== lx || y !== ly || z !== lz) { lx = x; ly = y; lz = z; lv = fn(x, y, z); } return lv; };
  }

  /* ==================================================================== 網格合併、直接產生的網格 */
  function merge(geos) {
    var names = ['position', 'normal', 'color', 'aM', 'aD', 'skinIndex', 'skinWeight'], nv = 0, ni = 0;
    geos.forEach(function (g) { nv += g.attributes.position.count; ni += g.index.count; });
    var out = new THREE.BufferGeometry();
    names.forEach(function (nm) {
      var isz = geos[0].attributes[nm].itemSize, arr = nm === 'skinIndex' ? new Uint16Array(nv * isz) : new Float32Array(nv * isz), o = 0;
      geos.forEach(function (g) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; });
      out.setAttribute(nm, new THREE.BufferAttribute(arr, isz));
    });
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), base = 0, k = 0;
    geos.forEach(function (g) { var I = g.index.array; for (var i = 0; i < I.length; i++) idx[k++] = I[i] + base; base += g.attributes.position.count; });
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }
  /* 直接產生的網格（鍊環、金幣、木杖）：頂點屬性與雕塑網格相同，每個頂點只綁一根骨頭 */
  function GB(M) { this.M = M; this.P = []; this.N = []; this.C = []; this.AM = []; this.AD = []; this.SI = []; this.SW = []; this.I = []; }
  GB.prototype.v = function (p, n, mat, col, ao, bone) {
    var Mt = this.M.mats[this.M.matIdx[mat]], c = col || Mt.color;
    this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.C.push(c[0], c[1], c[2]);
    this.AM.push(Mt.rough, Mt.metal, Mt.emis, Mt.sheen);
    this.AD.push(Mt.det === 1 ? 1 : 0, Mt.det === 2 ? 1 : 0, Mt.amt, ao);
    this.SI.push(this.M.boneIdx[bone], 0, 0, 0); this.SW.push(1, 0, 0, 0);
    return this.P.length / 3 - 1;
  };
  /* (u, v) 格狀曲面：fn(u, v) 回傳 { p, n, mat, col, ao, bone }；wu / wv = 該方向首尾相接 */
  GB.prototype.grid = function (nu, nv, wu, wv, fn) {
    var base = this.P.length / 3, cu = wu ? nu : nu + 1, cv = wv ? nv : nv + 1;
    for (var j = 0; j < cv; j++) for (var i = 0; i < cu; i++) { var o = fn(i / nu, j / nv); this.v(o.p, o.n, o.mat, o.col, o.ao, o.bone); }
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
      var i1 = wu ? (i + 1) % nu : i + 1, j1 = wv ? (j + 1) % nv : j + 1;
      var a = base + j * cu + i, b = base + j * cu + i1, c = base + j1 * cu + i, d = base + j1 * cu + i1;
      this.I.push(a, b, d, a, d, c);
    }
  };
  GB.prototype.geo = function () {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(this.AM, 4));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(this.AD, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.SW, 4));
    var nv = this.P.length / 3;
    g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1));
    return g;
  };

  /* 鍊環：長圓形的環（兩段直線＋兩個半圓），環面在局部 xz（偶數節）或 yz（奇數節），長軸 = 局部 +z */
  var LK = { a: 0.036, h: 0.034, r: 0.0155 };                 // 中心線的半圓半徑、直線段半長、鐵條半徑 → 外長 0.17、外寬 0.103、節距 0.11
  function buildChains(M) {
    var G = new GB(M), per = 4 * LK.h + TAU * LK.a, tmp = [0, 0, 0];
    [-1, 1].forEach(function (s) {
      for (var i = 0; i < NL; i++) {
        var C = chainRest(s, i), odd = i & 1, bone = (s < 0 ? 'cL' : 'cR') + i, seed = i * 7.3 + s * 3;
        G.grid(14, 6, true, true, function (u, v) {
          var d = u * per, cx, cz, ox, oz;
          if (d < 2 * LK.h) { cx = LK.a; cz = -LK.h + d; ox = 1; oz = 0; }
          else if (d < 2 * LK.h + PI * LK.a) { var t = (d - 2 * LK.h) / LK.a; ox = Math.cos(t); oz = Math.sin(t); cx = LK.a * ox; cz = LK.h + LK.a * oz; }
          else if (d < 4 * LK.h + PI * LK.a) { cx = -LK.a; cz = LK.h - (d - 2 * LK.h - PI * LK.a); ox = -1; oz = 0; }
          else { var t2 = PI + (d - 4 * LK.h - PI * LK.a) / LK.a; ox = Math.cos(t2); oz = Math.sin(t2); cx = LK.a * ox; cz = -LK.h + LK.a * oz; }
          var cv = Math.cos(v * TAU), sv = Math.sin(v * TAU), r = LK.r * (1 + 0.06 * Math.sin(u * 23 + seed));
          var nx = ox * cv, ny = sv, nz = oz * cv, px = cx + nx * r, py = ny * r, pz = cz + nz * r;
          if (odd) { var t3 = px; px = py; py = t3; t3 = nx; nx = ny; ny = t3; }
          var p = [C[0] + px, C[1] + py, C[2] + pz];
          return { p: p, n: [nx, ny, nz], mat: 'iron', col: ironCol(p[0] * 0.7 + seed, p[1] * 0.7, p[2] * 0.7, tmp).slice(), ao: 0.62 + 0.38 * (0.5 + 0.5 * cv), bone: bone };
        });
      }
    });
    return G.geo();
  }

  /* 木杖：扭曲的木棍（直接產生的管狀網格），靠上有一圈金箍、底下包著鐵頭 */
  function buildCane(M) {
    var G = new GB(M), axis = unit(sub(CANE_BOT, CANE_TOP)), L = len(sub(CANE_BOT, CANE_TOP));
    var s1 = perp(axis, [1, 0, 0]), s2 = unit(cross(axis, s1)), NS = 40, NR = 10, tmp = [0, 0, 0];
    function center(t) {
      var w = t * L;
      return add(add(add(CANE_TOP, axis, w), s1, 0.012 * Math.sin(t * 9.0 + 1) + 0.006 * Math.sin(t * 23)), s2, 0.01 * Math.sin(t * 7 + 2));
    }
    G.grid(NR, NS, true, false, function (u, v) {
      var t = -0.035 / L + v * (1 + 0.035 / L), c = center(t), a = u * TAU;
      var band = t > 0.07 && t < 0.11, tip = t > 0.95;
      var r = 0.021 + 0.004 * Math.sin(t * 31 + a * 2) * (band || tip ? 0 : 1) + (band ? 0.004 : 0) + (tip ? 0.003 : 0) + 0.006 * sm(0.03, -0.03, t);
      var gn = N3(c[0] * 30 + Math.cos(a) * 0.5, c[1] * 4, c[2] * 30 + Math.sin(a) * 0.5);   // 木紋的扭結
      if (!band && !tip) r += gn * 0.004;
      var n = add(mul(s1, Math.cos(a)), s2, Math.sin(a)), p = add(c, n, r);
      var mat = band ? 'gold' : tip ? 'iron' : 'wood', col;
      if (mat === 'wood') { var g = 0.5 + 0.5 * Math.sin(a * 3 + t * 60 + gn * 4); col = mix3(SG.lin(0x5e3e24), SG.lin(0x2e1c10), g * 0.6, tmp).slice(); }
      else col = null;
      if (v === 0) { n = mul(axis, -1); p = add(c, n, 0); }                  // 頂端收成一點（被手掌蓋住）
      if (v === 1) { n = axis; p = add(c, axis, 0.006); }
      return { p: p, n: n, mat: mat, col: col, ao: 1, bone: 'cane' };
    });
    return G.geo();
  }

  /* ==================================================================== 錢袋與金幣（布料網格） */
  function buildSack() {
    var S = mats(rig(new SG.SDF.Model({ cell: 0.024, soft: 0.14, matSoft: 0.012, aoScale: 0.16, dispMax: 0.04 })));
    var bag = function (bone, k) { return { bone: bone, mat: 'burlap', k: k, color: burlapCol, disp: sackD }; };
    // 補丁的位置（袋子表面上的方塊：中心、兩個切線方向、半寬半高）
    SACK_PATCH.length = 0;
    [[[0.42, 0.5, -0.72], 0.3, 0.12, 0.095], [[0.36, 0.95, -0.36], -0.2, 0.08, 0.07], [[-0.45, 0.42, -0.95], 0.1, 0.11, 0.08], [[-0.3, 0.85, -0.6], -0.35, 0.085, 0.105],
      [[0.12, 0.72, -1.05], 0.15, 0.1, 0.085], [[-0.16, 0.35, -1.32], -0.1, 0.095, 0.09], [[0.2, 0.42, -1.3], 0.25, 0.08, 0.1], [[0.4, 0.78, -0.82], -0.15, 0.07, 0.06]].forEach(function (q) {
      var c = q[0], n = unit([c[0] * 1.3, (c[1] - 0.55) * 0.8, c[2] + 0.55]);
      var u0 = perp(n, [0, 1, 0]), v0 = unit(cross(n, u0)), ca = Math.cos(q[1]), sa = Math.sin(q[1]);
      SACK_PATCH.push({ c: c, n: n, u: add(mul(u0, ca), v0, sa), v: add(mul(v0, ca), u0, -sa), w: q[2], h: q[3] });
    });
    // 袋身：從袋口往後下方鼓成一大團，袋底攤在地上
    S.add(P.ellipsoid([0, 1.19, -0.15], [0.27, 0.13, 0.24]), bag('sack', 0));
    S.add(P.ellipsoid([0, 0.99, -0.33], [0.37, 0.26, 0.33], [-0.5, 0, 0]), bag('sack', 0.18));
    S.add(P.ellipsoid([0, 0.68, -0.62], [0.44, 0.34, 0.45], [-0.6, 0, 0]), bag('sackB', 0.2));
    S.add(P.ellipsoid([0, 0.31, -0.9], [0.47, 0.31, 0.56], [-0.15, 0, 0]), bag('sackB', 0.2));
    S.add(P.ellipsoid([0, 0.33, -1.17], [0.38, 0.28, 0.3]), bag('sackB', 0.16));
    S.add(P.box([0, -0.2, -0.8], [0.8, 0.2, 1.0], 0), { bone: 'sackB', mat: 'burlap', sub: true, k: 0.06, noSkin: true });     // 攤平的袋底
    // 袋口：捲起來的粗厚邊、綁緊的繩子
    S.add(ring(MOUTH_C, [0, 1, 0.15], 0.245, 0.042), bag('sack', 0.04));
    var rope = function (x, y, z) { var a = Math.atan2(x, z - MOUTH_C[2]); return Math.sin(a * 70 + y * 200) * 0.002; };
    S.add(ring(add(MOUTH_C, [0, -0.075, -0.01]), [0, 1, 0.15], 0.255, 0.014), { bone: 'sack', mat: 'rope', k: 0.01, disp: rope });
    // 金幣堆：袋口上方一座小山（表面另外撒一枚枚的金幣）
    S.add(P.ellipsoid(add(MOUTH_C, [0, 0.0, 0]), [0.235, 0.105, 0.215]), { bone: 'sack', mat: 'coins', k: 0.01,
      disp: function (x, y, z) { return N3(x * 40, y * 40, z * 40) * 0.006 + N3(x * 90, y * 90, z * 90) * 0.003; } });
    S.build();
    return S;
  }
  /* 金幣：一枚枚的圓片（直接產生），撒在金幣堆的表面、斜斜地疊著；幾枚卡在袋口的邊上 */
  function buildCoins(M) {
    var G = new GB(M), rnd = SG.rng(2024), NSEG = 9, tmp = [0, 0, 0];
    function coin(c, n, r, th, shade) {
      var u = perp(n, [0.3, 0.1, 1]), v = cross(n, u), top = add(c, n, th * 0.5), bot = add(c, n, -th * 0.5);
      var col = mix3(GOLD, SG.lin(0xffd27a), shade, tmp).slice(), rim = mix3(GOLD, SG.lin(0x8a5a1a), 0.45, [0, 0, 0]);
      var ci = G.v(top, n, 'gold', col, 1, 'sack');
      var ring0 = [];
      for (var i = 0; i < NSEG; i++) {
        var a = i / NSEG * TAU, d = add(mul(u, Math.cos(a)), v, Math.sin(a));
        ring0.push(G.v(add(top, d, r * 0.78), n, 'gold', col, 1, 'sack'));
      }
      var ring1 = [], ring2 = [], ring3 = [];
      for (i = 0; i < NSEG; i++) {
        var a2 = i / NSEG * TAU, d2 = add(mul(u, Math.cos(a2)), v, Math.sin(a2));
        ring1.push(G.v(add(add(top, d2, r), n, 0.0008), unit(add(n, d2, 0.5)), 'gold', rim, 1, 'sack'));   // 凸起的外緣
        ring2.push(G.v(add(top, d2, r), d2, 'gold', rim, 0.9, 'sack'));
        ring3.push(G.v(add(bot, d2, r), d2, 'gold', rim, 0.6, 'sack'));
      }
      for (i = 0; i < NSEG; i++) {
        var j = (i + 1) % NSEG;
        G.I.push(ci, ring0[i], ring0[j]);
        G.I.push(ring0[i], ring1[i], ring1[j], ring0[i], ring1[j], ring0[j]);
        G.I.push(ring1[i], ring2[i], ring2[j], ring1[i], ring2[j], ring1[j]);
        G.I.push(ring2[i], ring3[i], ring3[j], ring2[i], ring3[j], ring2[j]);
      }
    }
    var R = [0.235, 0.105, 0.215];
    for (var i = 0; i < 78; i++) {
      var a = rnd() * TAU, e = Math.acos(1 - rnd() * 0.95), se = Math.sin(e);
      var dir = [se * Math.cos(a), Math.cos(e), se * Math.sin(a)];
      var p = add(MOUTH_C, [dir[0] * R[0], dir[1] * R[1], dir[2] * R[2]]);
      var nrm = unit([dir[0] / R[0], dir[1] / R[1], dir[2] / R[2]]);
      var tilt = unit(add(nrm, [rnd() - 0.5, rnd() * 0.3, rnd() - 0.5], 0.9));
      coin(add(p, nrm, 0.004), tilt, 0.026 + rnd() * 0.008, 0.0065, rnd());
    }
    for (i = 0; i < 7; i++) {                                                  // 卡在袋口邊上、斜插的幾枚
      var b = (i / 7 + rnd() * 0.08) * TAU, rp = add(MOUTH_C, [Math.sin(b) * 0.26, 0.035, Math.cos(b) * 0.24]);
      coin(rp, unit([Math.sin(b) * 0.8, 0.6, Math.cos(b) * 0.8]), 0.029, 0.0065, rnd());
    }
    return G.geo();
  }

  /* ==================================================================== 披肩（布料網格） */
  // 披肩分兩段：
  //   上段 = 圍在肩膀與上背的厚針織（一圈圈的粗棱），前襟在胸口用胸針別住；實心（裡面看不到）
  //   下段 = 從針織底下垂下來的一圈織金布（薄殼）：上窄下寬、垂到大腿，正面敞開（右邊開得大一點，拄杖的前臂從那裡伸出來），
  //          下擺參差、再用材質的 tatter 鏤空成一條條流蘇
  var DRAPE = { top: 0.95, hem: 0.36, t: 0.021 };
  function drapePrim() {
    return { d: function (x, y, z) {
      var k = clamp((DRAPE.top - y) / (DRAPE.top - DRAPE.hem), 0, 1.2);
      var rx = 0.26 + 0.11 * k, rz = 0.215 + 0.085 * k, dz = z - 0.05 - 0.02 * k, rm = Math.min(rx, rz);
      var px = x / rx, pz = dz / rz, e = Math.sqrt(px * px + pz * pz), a = Math.atan2(x, dz);
      var fold = (0.017 * Math.sin(a * 8 + N3(x * 4, y * 1.5, z * 4) * 2.2) + 0.006 * Math.sin(a * 19 + 1.3)) * sm(0.92, 0.5, y);   // 往下越明顯的直褶
      var d = Math.abs((e - 1) * rm - fold) - DRAPE.t;
      d = Math.max(d, y - DRAPE.top);                                                                     // 上緣：藏在針織裡
      d = Math.max(d, DRAPE.hem + 0.025 * N3(x * 7, 1.7, z * 7) - y);                                     // 參差的下擺
      var th = 0.45 + 0.62 * sm(DRAPE.top, 0.72, y) + (x > 0 ? 0.24 * sm(0.92, 0.76, y) : 0);              // 正面的開口（半角，弧度）
      return Math.max(d, (th - Math.abs(a)) * rm);
    }, bb: [-0.43, DRAPE.hem - 0.05, -0.33, 0.43, DRAPE.top + 0.02, 0.46] };
  }
  function buildShawl() {
    var S = mats(rig(new SG.SDF.Model({ cell: 0.013, soft: 0.07, matSoft: 0.01, aoScale: 0.1, dispMax: 0.012 })));
    var sh = function (bone, k) { return { bone: bone, mat: 'shawl', k: k, color: shawlCol, disp: shawlD }; };
    S.add(P.ellipsoid([0, 0.94, 0.12], [0.275, 0.145, 0.245], [0.5, 0, 0]), sh('chest', 0));             // 肩上那一圈
    S.add(P.ellipsoid([0, 0.97, -0.01], [0.26, 0.15, 0.2]), sh('chest', 0.1));                           // 上背
    S.add(P.torus(add(NK, NAX, 0.03), 0.07, 0.046, [0.5 + 0.9, 0, 0]), sh('neck', 0.05));              // 領口堆成一圈
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R';
      S.add(P.ellipsoid([s * 0.215, 0.86, 0.15], [0.118, 0.14, 0.165], [0.2, 0, s * 0.25]), sh('sh' + k, 0.08));   // 蓋住上臂
    });
    S.add(drapePrim(), { bone: 'chest', mat: 'shawl', k: 0.03, color: shawlCol, disp: drapeD });
    S.build();
    return S;
  }

  /* ==================================================================== 身體 */
  function buildBody(cloth) {
    var M = mats(rig(new SG.SDF.Model({ cell: 0.015, soft: 0.05, matSoft: 0.01, aoScale: 0.12, dispMax: 0.02 })));
    var sk = function (bone, k, extra) { return opt({ bone: bone, mat: 'skin', k: k || 0, color: skinCol, disp: wrinkle }, extra); };
    var le = function (bone, k, extra) { return opt({ bone: bone, mat: 'leather', k: k || 0, color: leatherCol, disp: leatherD }, extra); };
    // ---- 下半截脖子（最先加，馬上切掉上端：切口只影響它）----
    var nTop = add(HJ, NAX, 0.012);
    M.add(P.cone(add(NK, NAX, -0.05), nTop, 0.05, 0.046), sk('neck', 0, { disp: neckWr }));
    M.add(P.sphere(add(NK, [0, -0.01, -0.02]), 0.058), sk('neck', 0.04, { disp: neckWr }));
    M.add(obox(add(nTop, NAX, 0.06), [perp(NAX, [1, 0, 0]), unit(cross(NAX, perp(NAX, [1, 0, 0]))), NAX], [0.08, 0.08, 0.06], 0), { bone: 'neck', mat: 'ash', sub: true, k: 0.006, noSkin: true, color: ashCol });
    // ---- 軀幹（藏在披肩裡）：瘦、駝 ----
    M.add(P.ellipsoid([0, 0.86, 0.12], [0.15, 0.12, 0.12], [0.9, 0, 0]), { bone: 'chest', mat: 'shirt', k: 0.05 });
    M.add(P.ellipsoid([0, 0.92, 0.07], [0.155, 0.1, 0.12]), { bone: 'chest', mat: 'shirt', k: 0.06 });
    M.add(P.ellipsoid([0, 0.72, 0.03], [0.13, 0.12, 0.11], [0.4, 0, 0]), { bone: 'spine', mat: 'shirt', k: 0.06 });
    M.add(P.ellipsoid([0, 0.6, -0.04], [0.15, 0.1, 0.12]), le('pelvis', 0.05));
    // ---- 手臂：細瘦、骨節突出的皺皮 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', S0 = sx(SHO, s), E = ELB[k], W = WRI[k], f = unit(sub(W, E));
      M.add(P.sphere(S0, 0.052), { bone: 'sh' + k, mat: 'shirt', k: 0.04 });
      M.add(P.cone(S0, E, 0.036, 0.027), sk('sh' + k, 0.03));
      M.add(P.sphere(add(E, unit(sub(E, S0)), 0.006), 0.03), sk('el' + k, 0.02));
      M.add(P.cone(E, add(W, f, -0.01), 0.03, 0.022), sk('el' + k, 0.02));
      M.add(P.ellipsoid(lerp3(E, W, 0.3), [0.03, 0.03, 0.03]), sk('el' + k, 0.03));
    });
    // ---- 腿：皮褲（寬鬆、打補丁）、靴子 ----
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', H = sx(HIP, s), K = sx(KNE, s), A = sx(ANK, s);
      M.add(P.cone(H, K, 0.07, 0.056), le('hip' + k, 0.04));
      M.add(P.sphere(add(K, [0, 0, 0.012]), 0.057), le('kn' + k, 0.03));
      M.add(P.cone(K, add(A, [0, 0.12, 0]), 0.053, 0.05), le('kn' + k, 0.03));
      // 補丁（深色的方塊）
      var pc = add(lerp3(H, K, 0.55), [s * 0.04, 0, 0.045]), pn = unit([s * 0.6, 0.1, 0.8]), pu = perp(pn, [0, 1, 0]), pv = cross(pn, pu);
      M.add(obox(pc, [pu, pv, pn], [0.032, 0.036, 0.012], 0.004), { bone: 'hip' + k, mat: 'patch', k: 0.006 });
      var kc = add(K, [s * -0.01, 0.0, 0.058]), kn = unit([0, 0.1, 1]), ku = perp(kn, [1, 0, 0]), kv = cross(kn, ku);
      M.add(obox(kc, [ku, kv, kn], [0.03, 0.03, 0.01], 0.004), { bone: 'kn' + k, mat: 'patch', k: 0.006 });
      // 靴子：靴筒、反摺的靴口、靴面、鞋頭、厚鞋底與鞋跟
      var bo = function (bone, k2) { return { bone: bone, mat: 'boot', k: k2, color: bootCol, disp: leatherD }; };
      M.add(cyl(add(A, [0, 0.2, 0.01]), add(A, [0, -0.01, 0]), 0.058, 0.012), bo('kn' + k, 0.02));
      M.add(P.torus(add(A, [0, 0.2, 0.01]), 0.058, 0.014), bo('kn' + k, 0.01));
      M.add(P.ellipsoid(add(A, [0, -0.025, 0.06]), [0.062, 0.052, 0.13]), bo('ft' + k, 0.03));
      M.add(P.ellipsoid(add(A, [0, -0.045, 0.17]), [0.056, 0.038, 0.07], [-0.15, 0, 0]), bo('ft' + k, 0.03));
      M.add(P.box(add(A, [0, -0.072, 0.07]), [0.064, 0.013, 0.165], 0.01), { bone: 'ft' + k, mat: 'sole', k: 0.006 });
      M.add(P.box(add(A, [0, -0.065, -0.045]), [0.05, 0.02, 0.045], 0.008), { bone: 'ft' + k, mat: 'sole', k: 0.006 });
      // 靴筒上的兩條扣帶（扣環在小配件模型裡）
      M.add(P.torus(add(A, [0, 0.13, 0.008]), 0.061, 0.009), { bone: 'kn' + k, mat: 'strap', k: 0.006 });
      M.add(P.torus(add(A, [0, 0.03, 0.04]), 0.06, 0.009, [0.45, 0, 0]), { bone: 'ft' + k, mat: 'strap', k: 0.006 });
    });
    // ---- 背帶：貼著披肩與錢袋的表面，從袋口繞過肩膀、穿過腋下回到袋身 ----
    var C = cloth.dist.bind(cloth);
    function onCloth(p, core, off) {
      var d = unit(sub(p, core)), o = add(p, d, 0.35), t = 0;
      for (var i = 0; i < 80 && t < 0.7; i++) { var v = C(o[0] - d[0] * t, o[1] - d[1] * t, o[2] - d[2] * t); if (v < 0.002) break; t += Math.max(v * 0.8, 0.003); }
      return add(add(o, d, -t), d, off);
    }
    var stD = memo(function (x2, y2, z2) { return N3(x2 * 60, y2 * 60, z2 * 60) * 0.0012; });
    function strap(pts, bones, w, th) {
      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i].p, b = pts[i + 1].p, c = lerp3(a, b, 0.5), z = unit(sub(b, a)), n = perp(z, add(pts[i].n, pts[i + 1].n)), x = unit(cross(n, z));
        M.add(obox(c, [x, n, z], [w, th, len(sub(b, a)) * 0.5 + 0.012], 0.004), { bone: bones[i], mat: 'strap', k: 0.008, disp: stD });
      }
    }
    STRAP_BUCKLES.length = 0;
    [-1, 1].forEach(function (s) {
      var core = function (p) { return [0, p[1], Math.min(p[2], 0.15)]; };
      var raw = [[0.16, 1.25, -0.06], [0.17, 1.13, 0.06], [0.18, 1.06, 0.17], [0.18, 0.97, 0.28], [0.2, 0.86, 0.27], [0.24, 0.82, 0.16], [0.27, 0.84, 0.02], [0.29, 0.9, -0.13]];
      var bones = ['sack', 'chest', 'chest', 'chest', 'chest', 'chest', 'sack'];
      var pts = raw.map(function (q) { var p = sx(q, s), c = core(p), sp = onCloth(p, c, 0.008); return { p: sp, n: unit(sub(sp, c)) }; });
      strap(pts, bones, 0.022, 0.006);
      STRAP_BUCKLES.push({ p: add(pts[3].p, pts[3].n, 0.006), n: pts[3].n, z: unit(sub(pts[4].p, pts[2].p)), bone: 'chest' });
    });
    // 錢袋上半段橫綁的一圈帶子
    var band = [], NB = 20;
    for (var i = 0; i <= NB; i++) {
      var a = i / NB * TAU, cc = [0, 1.06, -0.3], p = [Math.sin(a) * 0.5, 1.06 + 0.1 * Math.cos(a), -0.3 + Math.cos(a) * 0.45];
      var sp = onCloth(p, cc, 0.008); band.push({ p: sp, n: unit(sub(sp, cc)) });
    }
    strap(band, band.map(function () { return 'sack'; }), 0.02, 0.006);
    [0.25, 0.75].forEach(function (q) { var j = Math.round(q * NB), b = band[j]; STRAP_BUCKLES.push({ p: add(b.p, b.n, 0.006), n: b.n, z: unit(sub(band[j + 1].p, band[j - 1].p)), bone: 'sack' }); });
    M.build();
    return M;
  }
  var STRAP_BUCKLES = [];

  /* ==================================================================== 頭 */
  function buildHead() {
    var H = mats(rig(new SG.SDF.Model({ cell: 0.0068, soft: 0.022, matSoft: 0.005, aoScale: 0.06, dispMax: 0.01 })));
    var E = function (x, u, f, r, rot) { return P.ellipsoid(hp(x, u, f), r, [HA + (rot ? rot[0] : 0), rot ? rot[1] : 0, rot ? rot[2] : 0]); };
    var o = function (k, extra) { return opt({ bone: 'head', mat: 'skin', k: k || 0, color: headCol, disp: headWr }, extra); };
    var j = function (k, extra) { return opt({ bone: 'jaw', mat: 'skin', k: k || 0, color: headCol, disp: headWr }, extra); };
    // ---- 上半截脖子：從切口往頭底下接；下端插進身體的脖子裡（灰燼斷面平常看不到）----
    H.add(P.cone(add(HJ, NAX, -0.035), hp(0, 0.02, 0.06), 0.039, 0.048), o(0, { disp: neckWr }));
    H.add(P.cone(hp(0, -0.02, 0.03), hp(0, -0.07, 0.11), 0.03, 0.026), o(0.03, { disp: neckWr }));      // 喉嚨的皮往下垂
    // ---- 顱骨：光禿、長、後腦勺突出；額頭往前凸，眉骨很重 ----
    H.add(E(0, 0.062, 0.075, [0.086, 0.098, 0.112]), o(0.04));
    H.add(E(0, 0.05, 0.02, [0.074, 0.08, 0.07]), o(0.04));
    H.add(E(0, 0.098, 0.15, [0.068, 0.05, 0.05], [-0.3, 0, 0]), o(0.04));
    [-1, 1].forEach(function (s) {
      var b = s < 0 ? 'browL' : 'browR';
      H.add(E(s * 0.038, 0.074, 0.186, [0.036, 0.015, 0.022], [0.15, 0, s * 0.3]), o(0.022, { bone: b }));    // 眉骨（可動）
      H.add(E(s * 0.066, 0.022, 0.155, [0.03, 0.024, 0.032]), o(0.03));                                         // 顴骨
      H.add(E(s * 0.058, -0.02, 0.168, [0.018, 0.024, 0.014]), { bone: 'head', mat: 'skin', sub: true, k: 0.02, color: headCol });   // 凹陷的臉頰
      H.add(E(s * 0.05, -0.03, 0.12, [0.034, 0.05, 0.05]), o(0.03));                                            // 腮
      H.add(E(s * 0.04, 0.03, 0.198, [0.02, 0.008, 0.012], [0.3, 0, 0]), o(0.008));                              // 下眼袋
    });
    // 眼窩：杏仁形的細縫（眼皮另外雕在五官模型裡）
    [-1, 1].forEach(function (s) {
      var c = EYE(s);
      H.add(P.ellipsoid(add(c, HF, 0.004), [0.024, 0.013, 0.02], [HA, 0, s * 0.12]), { bone: 'head', mat: 'skin', sub: true, k: 0.008, color: headCol, noSkin: true });
    });
    // ---- 上顎與嘴：薄唇、歪斜的笑 ----
    H.add(E(0, -0.025, 0.165, [0.05, 0.038, 0.05]), o(0.04));
    var mc = [[-0.058, -0.048, 0.156], [-0.032, -0.064, 0.182], [0, -0.068, 0.19], [0.03, -0.062, 0.184], [0.06, -0.044, 0.155]];      // 嘴縫（右邊翹得比較高）
    for (var i = 0; i < mc.length; i++) {
      var q = mc[i], lb = q[0] < -0.03 ? 'lipL' : q[0] > 0.03 ? 'lipR' : 'head';
      H.add(P.sphere(hp(q[0], q[1] + 0.006, q[2] + 0.004), 0.0085), o(0.012, { bone: lb, mat: 'lip' }));       // 上唇
      H.add(P.sphere(hp(q[0] * 0.95, q[1] - 0.008, q[2] - 0.002), 0.008), o(0.012, { bone: q[0] < -0.03 ? 'lipL' : q[0] > 0.03 ? 'lipR' : 'jaw', mat: 'lip' }));
    }
    H.add(P.chain(mc.map(function (q) { return pr(hp(q[0], q[1], q[2] + 0.004), 0.0055); })), { bone: 'head', mat: 'mouth', sub: true, k: 0.004, noSkin: true });
    // ---- 下顎與尖下巴 ----
    H.add(E(0, -0.088, 0.145, [0.05, 0.028, 0.05]), j(0.03));
    H.add(E(0, -0.112, 0.185, [0.024, 0.03, 0.026], [0.3, 0, 0]), j(0.025));
    [-1, 1].forEach(function (s) { H.add(P.cone(hp(s * 0.06, -0.045, 0.07), hp(s * 0.03, -0.1, 0.165), 0.02, 0.016), j(0.03)); });
    // ---- 鼻子：從眉心往前伸，再往下勾，鼻尖垂到下巴以下 ----
    H.add(P.chain([pr(hp(0, 0.06, 0.2), 0.011), pr(hp(0, 0.04, 0.238), 0.0145), pr(hp(0, 0.002, 0.285), 0.0165), pr(hp(0, -0.045, 0.31), 0.0155), pr(hp(0, -0.09, 0.31), 0.0128), pr(hp(0, -0.128, 0.296), 0.0085)]), o(0.016));
    H.add(P.sphere(hp(0, -0.06, 0.312), 0.017), o(0.012));
    [-1, 1].forEach(function (s) {
      H.add(E(s * 0.019, -0.005, 0.245, [0.014, 0.012, 0.02], [0.4, 0, 0]), o(0.01));                       // 鼻翼
      H.add(P.sphere(hp(s * 0.014, -0.016, 0.247), 0.0065), { bone: 'head', mat: 'mouth', sub: true, k: 0.004, color: null, noSkin: true });
      H.add(P.sphere(hp(s * 0.06, 0.03, 0.24 - 0.1), 0.004), o(0.006));                                     // 疣
    });
    H.add(P.sphere(hp(0.012, -0.03, 0.302), 0.005), o(0.004));
    // ---- 耳朵：又大又薄的蝙蝠耳，往外後方伸、外半段往下垂；耳殼內側凹 ----
    [-1, 1].forEach(function (s) {
      var Ea = EAR[s], b1 = s < 0 ? 'earL' : 'earR', b2 = s < 0 ? 'ear2L' : 'ear2R', A = Ea.a, Bv = Ea.b, Nv = Ea.n, L = Ea.L;
      var at = function (t, bb, nn) { return add(add(add(Ea.base, A, t * L), Bv, bb || 0), Nv, nn || 0); };
      var ax3 = [A, Bv, Nv];
      var eo = function (bone, k) { return o(k, { bone: bone, soft: 0.02 }); };
      H.add(oell(at(0.08, 0.005), ax3, [0.05, 0.035, 0.016]), eo(b1, 0.02));
      H.add(oell(at(0.3, 0.008), ax3, [0.085, 0.062, 0.012]), eo(b1, 0.03));
      H.add(oell(at(0.58, 0.0), ax3, [0.08, 0.05, 0.0105]), eo(b2, 0.03));
      H.add(P.cone(at(0.7, -0.004), at(1.0, -0.018), 0.028, 0.003), eo(b2, 0.03));
      H.add(oell(at(0.42, -0.045), ax3, [0.035, 0.02, 0.01]), eo(b1, 0.02));                                  // 下緣垂下來的一片（蝙蝠耳的耳垂）
      // 耳殼內側的凹（留一圈厚一點的耳緣）
      H.add(oell(at(0.32, 0.006, 0.013), ax3, [0.072, 0.05, 0.011]), { bone: b1, mat: 'skin', sub: true, k: 0.01, color: headCol });
      H.add(oell(at(0.6, 0.0, 0.012), ax3, [0.065, 0.038, 0.009]), { bone: b2, mat: 'skin', sub: true, k: 0.01, color: headCol });
      H.add(P.sphere(at(0.04, 0.0, 0.012), 0.012), { bone: b1, mat: 'mouth', sub: true, k: 0.008, color: null });     // 耳孔
    });
    // ---- 切口：上半截脖子的下端（灰燼斷面）----
    var cutC = add(HJ, NAX, -0.035), cx = perp(NAX, [1, 0, 0]), cy = unit(cross(NAX, cx));
    H.add(obox(add(cutC, NAX, -0.05), [cx, cy, NAX], [0.07, 0.07, 0.05], 0), { bone: 'head', mat: 'ash', sub: true, k: 0.004, noSkin: true, color: ashCol });
    H.build();
    return H;
  }

  /* ==================================================================== 五官：眼珠、眼皮、牙齒 */
  function buildFace() {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.0034, soft: 0.008, matSoft: 0.002, aoScale: 0.02, aoAmt: 0.7, dispMax: 0.003 })));
    [-1, 1].forEach(function (s) {
      var c = EYE(s), eb = s < 0 ? 'eyeL' : 'eyeR', lb = s < 0 ? 'lidL' : 'lidR';
      F.add(P.sphere(c, 0.0158), { bone: eb, mat: 'eye' });
      F.add(P.sphere(add(add(c, HF, 0.0118), HX, s * 0.002), 0.0078), { bone: eb, mat: 'pupil', k: 0.001 });
      // 上眼皮：眼珠外面一層薄殼的上半部（以眼珠中心為軸轉動 → 張開、瞇起、閉上）；下眼皮固定
      var lidShell = function (cap, off, bone) {
        F.add({ d: function (x, y, z) {
          var qx = x - c[0], qy = y - c[1], qz = z - c[2], r = Math.sqrt(qx * qx + qy * qy + qz * qz);
          var sh = Math.abs(r - 0.0182) - 0.0024, h = (qx * cap[0] + qy * cap[1] + qz * cap[2]) - off;
          return Math.max(sh, -h);
        }, bb: bbOf(c, 0.024) }, { bone: bone, mat: 'skin', k: 0, color: headCol });
      };
      lidShell(unit(add(HU, HF, -0.05)), -0.002, lb);
      lidShell(unit(add(mul(HU, -1), HF, 0.2)), 0.0075, 'head');
    });
    // 牙齒：黃、歪、缺了幾顆
    var rnd = SG.rng(61);
    [[-0.038, 1], [-0.024, 1], [-0.01, 0], [0.006, 1], [0.02, 1], [0.036, 1]].forEach(function (q) {
      if (!q[1]) return;
      var x = q[0], f = 0.183 - Math.abs(x) * 0.25, tilt = (rnd() - 0.5) * 0.006;
      F.add(P.cone(hp(x, -0.058, f), hp(x + tilt, -0.072 - rnd() * 0.004, f + 0.002), 0.0058, 0.0042), { bone: Math.abs(x) > 0.03 ? (x < 0 ? 'lipL' : 'lipR') : 'head', mat: 'tooth', k: 0.001 });
    });
    [[-0.03, 1], [-0.016, 1], [0.0, 1], [0.014, 0], [0.028, 1]].forEach(function (q) {
      if (!q[1]) return;
      var x = q[0], f = 0.181 - Math.abs(x) * 0.25, tilt = (rnd() - 0.5) * 0.006;
      F.add(P.cone(hp(x, -0.078, f - 0.002), hp(x + tilt, -0.066 + rnd() * 0.003, f), 0.0052, 0.0038), { bone: 'jaw', mat: 'tooth', k: 0.001 });
    });
    F.build();
    return F;
  }

  /* ==================================================================== 手 */
  function buildHands() {
    var X = mats(rig(new SG.SDF.Model({ cell: 0.006, fixed: true, soft: 0.012, matSoft: 0.004, aoScale: 0.03, dispMax: 0.004 })));
    var LEN = [0.95, 1.0, 0.94, 0.78], RF = [0.0098, 0.0102, 0.0096, 0.0085], hd = memo(function (x, y, z) { return N3(x * 120, y * 120, z * 120) * 0.0009; });
    ['L', 'R'].forEach(function (k) {
      var h = HANDS[k], W = h.W, hf = h.hf, n = h.n, t = h.t;
      var hq = function (af, at, an) { return add(add(add(W, hf, af), t, at), n, an); };
      var sk = function (bone, k2, extra) { return opt({ bone: bone, mat: 'skin', k: k2 || 0, color: skinCol, disp: hd }, extra); };
      X.add(P.cone(add(W, hf, -0.04), add(W, hf, 0.02), 0.023, 0.022), sk('ha' + k, 0, { soft: 0.02 }));                // 手腕
      X.add(oell(hq(0.05, 0.002, 0.004), [t, n, hf], [0.04, 0.016, 0.047]), sk('ha' + k, 0.016));                       // 手掌（扁）
      X.add(P.sphere(hq(0.03, 0.026, 0.012), 0.017), sk('ha' + k, 0.014));                                              // 拇指根的肉
      for (var i = 0; i < 4; i++) {
        var at = (1.5 - i) * 0.0195, rf = RF[i], L = [0.047 * LEN[i], 0.032 * LEN[i], 0.026 * LEN[i]], C = [0.18, 0.32, 0.26];
        var sp = (1.5 - i) * 0.06, mcp = hq(0.088 - Math.abs(i - 1.3) * 0.004, at, 0.0);
        var dir = function (a) { return unit(add(add(mul(hf, Math.cos(a)), n, Math.sin(a)), t, Math.sin(sp))); };
        X.add(P.cone(hq(0.035, at * 0.6, 0.0), mcp, 0.012, 0.011), sk('ha' + k, 0.012));                              // 掌骨
        var a = 0, p = mcp, pts = [pr(mcp, rf * 1.05)];
        for (var jj = 0; jj < 3; jj++) { a += C[jj]; p = add(p, dir(a), L[jj]); pts.push(pr(p, rf * [0.95, 0.86, 0.74][jj])); }
        X.add(P.chain(pts.slice(0, 2)), sk('fa' + k, 0.005));
        X.add(P.chain(pts.slice(1)), sk('fb' + k, 0.005));
        X.add(P.sphere(pts[0], rf * 1.3), sk('ha' + k, 0.006));                                                      // 指根關節（突出）
        X.add(P.sphere(pts[1], rf * 1.18), sk('fa' + k, 0.005));
        X.add(P.sphere(pts[2], rf * 1.05), sk('fb' + k, 0.004));
        // 指甲：長、黃、尖，長在指尖的手背那一側
        var dd = dir(a), back = mul(unit(sub(mul(n, -1), mul(dd, dot(mul(n, -1), dd)))), 1);
        var n0 = add(add(pts[3], back, rf * 0.55), dd, -0.012);
        X.add(P.chain([pr(n0, rf * 0.62), pr(add(add(n0, dd, 0.018), back, -0.002), rf * 0.5), pr(add(add(n0, dd, 0.03), back, -0.006), 0.0018)]), { bone: 'fb' + k, mat: 'nail', k: 0.003 });
      }
      // 拇指
      var tb = [pr(hq(0.022, 0.03, 0.012), 0.013), pr(hq(0.05, 0.05, 0.026), 0.011), pr(hq(0.078, 0.058, 0.036), 0.0098), pr(hq(0.1, 0.058, 0.044), 0.0082)];
      X.add(P.chain(tb), sk('th' + k, 0.006));
      X.add(P.sphere(tb[1], 0.0125), sk('th' + k, 0.005));
      var td = unit(sub(tb[3], tb[2])), tback = perp(td, mul(n, -1)), tn0 = add(add(tb[3], tback, 0.0045), td, -0.01);
      X.add(P.chain([pr(tn0, 0.005), pr(add(tn0, td, 0.024), 0.0016)]), { bone: 'th' + k, mat: 'nail', k: 0.003 });
    });
    X.build();
    return X;
  }

  /* ==================================================================== 小配件：鐵銬、鉚釘、銅扣、胸針 */
  function buildFine(cloth) {
    var F = mats(rig(new SG.SDF.Model({ cell: 0.007, soft: 0.01, matSoft: 0.003, aoScale: 0.03, dispMax: 0.003 })));
    var ir = function (bone, k) { return { bone: bone, mat: 'iron', k: k || 0, color: ironCol, disp: ironD }; };
    ['L', 'R'].forEach(function (k) {
      var C = CUFF[k], f = C.f, c = C.c, u = C.dn, v = unit(cross(f, u)), bone = 'el' + k;
      F.add(cyl(add(c, f, -0.036), add(c, f, 0.036), 0.046, 0.006), ir(bone));
      F.add(ring(add(c, f, -0.033), f, 0.046, 0.007), ir(bone, 0.003));
      F.add(ring(add(c, f, 0.033), f, 0.046, 0.007), ir(bone, 0.003));
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * TAU, d = add(mul(u, Math.cos(a)), v, Math.sin(a));
        F.add(P.sphere(add(add(c, d, 0.048), f, (i & 1 ? 0.012 : -0.012)), 0.0065), ir(bone, 0.002));
      }
      F.add(ring(C.ring, v, 0.018, 0.0075), ir(bone, 0.004));                    // 扣鍊子的鐵環
      F.add(P.box(add(c, u, 0.047), [0.012, 0.008, 0.018], 0.003), ir(bone, 0.004));
    });
    // 背帶與靴子上的銅扣：方框＋扣舌
    var buckle = function (p, n, zd, bone, w) {
      var x = unit(cross(n, zd)), z = perp(n, zd);
      F.add(obox(p, [x, n, z], [w + 0.006, 0.005, w * 0.8 + 0.006], 0.002), { bone: bone, mat: 'brass', k: 0 });
      F.add(obox(add(p, n, 0.003), [x, n, z], [w - 0.002, 0.006, w * 0.8 - 0.002], 0.001), { bone: bone, mat: 'brass', sub: true, k: 0.001 });
      F.add(P.cone(add(p, z, -w * 0.7), add(add(p, z, w * 0.5), n, 0.002), 0.0028, 0.0022), { bone: bone, mat: 'brass', k: 0.001 });
    };
    STRAP_BUCKLES.forEach(function (b) { buckle(b.p, b.n, b.z, b.bone, 0.024); });
    [-1, 1].forEach(function (s) {
      var k = s < 0 ? 'L' : 'R', A = sx(ANK, s);
      buckle(add(A, [s * 0.016, 0.13, 0.068]), unit([s * 0.25, 0, 1]), [0, 1, 0], 'kn' + k, 0.014);
      buckle(add(A, [s * 0.04, 0.045, 0.085]), unit([s * 0.5, 0.35, 0.8]), [0, 1, -0.3], 'ft' + k, 0.013);
    });
    // 胸針：金色的太陽（圓盤＋一圈尖芒），中間一顆紅寶石；別在披肩前襟
    var Cd = cloth.dist.bind(cloth), bp = [0, 0.83, 0.6], dirB = unit([0, -0.25, -1]), tt = 0;
    for (var it = 0; it < 80; it++) { var vv = Cd(bp[0] + dirB[0] * tt, bp[1] + dirB[1] * tt, bp[2] + dirB[2] * tt); if (vv < 0.002) break; tt += Math.max(vv * 0.8, 0.002); }
    var bc = add(bp, dirB, tt), bn = mul(dirB, -1), bu = perp(bn, [0, 1, 0]), bv = cross(bn, bu);
    F.add(cyl(add(bc, bn, -0.004), add(bc, bn, 0.008), 0.026, 0.003), { bone: 'chest', mat: 'gold' });
    F.add(ring(add(bc, bn, 0.008), bn, 0.02, 0.003), { bone: 'chest', mat: 'gold', k: 0.002 });
    for (var r = 0; r < 12; r++) {
      var a2 = r / 12 * TAU, d2 = add(mul(bu, Math.cos(a2)), bv, Math.sin(a2)), L2 = r & 1 ? 0.034 : 0.046;
      F.add(P.cone(add(add(bc, d2, 0.022), bn, 0.004), add(add(bc, d2, L2), bn, 0.002), 0.0062, 0.0012), { bone: 'chest', mat: 'gold', k: 0.002 });
    }
    F.add(P.ellipsoid(add(bc, bn, 0.011), [0.0115, 0.0115, 0.0115]), { bone: 'chest', mat: 'gem', k: 0.002 });
    BROOCH = bc;
    F.build();
    return F;
  }
  var BROOCH = [0, 0.83, 0.3];

  /* ==================================================================== 布料材質：流蘇只鏤空細節 B（披肩），披肩上的織金花紋 */
  var TATTER_LINE = 'if (n < k * uTatter.z) discard;';
  var TINT_LINE = 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uTint.rgb, uTint.a);';
  var SHAWL_GLSL = [
    '  if (vD.y > 0.5) {',
    '    vec3 sp = vRest;',
    '    float lo = 1.0 - smoothstep(0.76, 0.8, sp.y);',                               // 下半段（垂下來的布）：織金花紋；上半段（針織）：零星的金線
    '    float nA = texture2D(uNoiseT, sp.xz * 1.7 + vec2(sp.y * 1.9, 0.0)).r + texture2D(uNoiseT, vec2(sp.x * 2.3 + sp.z * 1.1, sp.y * 2.6)).g * 0.6;',
    '    float fil = smoothstep(0.43, 0.47, abs(fract(nA * 4.0) - 0.5));',              // 雜訊的等高線 = 捲曲的細金線
    '    float dots = smoothstep(0.73, 0.77, texture2D(uNoiseT, sp.xz * 11.0 + sp.y * 3.0).b);',
    '    float band = smoothstep(0.024, 0.016, abs(sp.y - 0.615)) * 0.55 + smoothstep(0.006, 0.002, abs(sp.y - 0.65));',   // 流蘇上方的金邊
    '    float rib = smoothstep(0.06, 0.0, 0.5 - abs(fract(sp.y * 15.12 + 0.25) - 0.5)) * step(0.62, texture2D(uNoiseT, vec2(atan(sp.x, sp.z - 0.1) * 0.9, sp.y * 15.1)).r);',
    '    float g = clamp(lo * (fil * 0.8 + dots * 0.5 + band) + (1.0 - lo) * rib * 0.35, 0.0, 1.0);',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.34, 0.09) * (0.8 + 0.4 * gTone), g);',
    '    gRough -= g * 0.3;',
    '  }'
  ].join('\n');
  function clothMat() {
    var m = SG.cmat.make({ detA: 'burlap', detB: 'linen', scaleA: 7, scaleB: 14, bumpA: 0.004, bumpB: 0.0018, rim: [0.09, 0.07, 0.12, 3.0], tatter: [0.36, 0.6, 0.74, 2.6] });
    var ob = m.onBeforeCompile;
    m.onBeforeCompile = function (sh) {
      ob(sh);
      sh.fragmentShader = sh.fragmentShader.replace(TATTER_LINE, 'if (vD.y > 0.5 && n < k * uTatter.z) discard;').replace(TINT_LINE, SHAWL_GLSL + '\n  ' + TINT_LINE);
    };
    m.customProgramCacheKey = function () { return 'cm|t|miser'; };
    return m;
  }

  /* ==================================================================== 定義 */
  var def = kit.define('miser', {
    height: 1.5,
    // 命中球：第一顆（披肩下的上身）是鎖定瞄準點；錢袋兩顆、頭、骨盆、膝
    hit: [['chest', 0.3, [0, 0.0, 0.02]], ['sack', 0.36, [0, -0.12, -0.18]], ['sackB', 0.45, [0, 0.05, -0.1]], ['head', 0.15, hoff(0, 0.05, 0.1)],
      ['pelvis', 0.22, [0, 0.0, 0.04]], ['knL', 0.11, [0, -0.08, 0.0]], ['knR', 0.11, [0, -0.08, 0.0]]],
    stride: 0.8,
    mass: 2.2,
    margin: 2.4,
    faceCam: 0.35,
    zBand: [0.04, 0.8],
    dieDur: 2.2,
    actEvery: [8, 13],
    actDur: 2.6,
    actHit: 0.42,
    anchors: {
      head: ['head', hoff(0, 0.06, 0.09)],
      mouth: ['head', hoff(0, -0.065, 0.19)],
      eyes: ['head', hoff(0, 0.05, 0.2)],
      neck: ['head', [0, 0, 0]],
      handL: ['haL', sub(HANDS.L.palm, WRI.L)],
      handR: ['haR', sub(HANDS.R.palm, WRI.R)],
      fan: ['fan', [0, 0, 0]],
      bagMouth: ['sack', sub(add(MOUTH_C, [0, 0.04, 0]), SACK0)],
      wristL: ['elL', sub(CUFF.L.ring, ELB.L)],
      wristR: ['elR', sub(CUFF.R.ring, ELB.R)],
      chest: ['chest', [0, 0.0, 0.17]],
      hips: ['pelvis', [0, 0, 0]],
      kneeL: ['knL', [0, 0, 0.02]],
      kneeR: ['knR', [0, 0, 0.02]],
      chainL: ['cL' + (NL - 1), [0, 0, PITCH * 0.5]],
      chainR: ['cR' + (NL - 1), [0, 0, PITCH * 0.5]]
    },

    build: function () {
      var tm = def.tm = {}, t0 = performance.now(), lap = function (n) { var t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
      var Sh = buildShawl(); lap('shawl');
      var Sk = buildSack(); lap('sack');
      var cloth = new SG.SDF.Model({}); Sh.parts.forEach(function (p) { if (!p.sub) cloth.parts.push(p); }); Sk.parts.forEach(function (p) { if (!p.sub && p.mat !== Sk.matIdx.rope) cloth.parts.push(p); });
      var M = buildBody(cloth); lap('body');
      var H = buildHead(); lap('head');
      var F = buildFace(); lap('face');
      var X = buildHands(); lap('hands');
      var Fi = buildFine(cloth); lap('fine');
      var chains = buildChains(M), cane = buildCane(M), coins = buildCoins(M); lap('gen');
      var st = { body: M.stats.tris, head: H.stats.tris, face: F.stats.tris, hands: X.stats.tris, fine: Fi.stats.tris, chains: chains.index.count / 3, cane: cane.index.count / 3,
        shawl: Sh.stats.tris, sack: Sk.stats.tris, coins: coins.index.count / 3 };
      M.geometry = merge([M.geometry, H.geometry, F.geometry, X.geometry, Fi.geometry, chains, cane]);
      var clothGeo = merge([Sk.geometry, coins, Sh.geometry]);
      M.sheets = [{ geometry: clothGeo, material: null }];
      st.main = M.geometry.index.count / 3; st.cloth = clothGeo.index.count / 3; st.ms = tm;
      M.stats = st;
      def.model = M;
      lap('merge');
    },

    spawn: function () {
      var cm = clothMat();
      var inst = kit.instance(def.model, { detA: 'skin', detB: 'rock', scaleA: 13, scaleB: 9, bumpA: 0.0012, bumpB: 0.0025, rim: [0.09, 0.07, 0.12, 3.0] }, [cm]);
      // 布料的陰影：不鏤空流蘇（深度材質沒有細節權重可以分辨錢袋與披肩），但溶解照樣跟著
      inst.extras[0].customDepthMaterial = SG.cmat.depth({ userData: { u: cm.userData.u }, defines: {} });
      return inst;
    },

    onAct: function (m) {
      if (!m.inst || !SG.fx) return;
      var p = kit.anchor(def, m.inst, 'bagMouth', TV1), f = SG.fx, s = m.size || 1;
      f.burst(p.x, p.y + 0.05 * s, p.z, 7, 1.0, 2.4, 0.55, 0.05, [2.2, 1.5, 0.45], 6, 0.02, 1.2);
      for (var i = 0; i < 4; i++) {
        var a = Math.random() * TAU, r = (0.08 + Math.random() * 0.16) * s;
        f.ring(p.x + Math.cos(a) * r, p.y + (0.03 + Math.random() * 0.1) * s, p.z + Math.sin(a) * r, 0.02, 0.16 + Math.random() * 0.08, 0.35 + Math.random() * 0.2, [2.4, 1.7, 0.6], false, f.S.STAR);
      }
      f.glow(p.x, p.y + 0.06 * s, p.z, 0.12 * s, 0.4 * s, 0.3, [0.9, 0.6, 0.18]);
    },

    animate: function (inst, m, dt) { animate(inst, m, dt); }
  });

  /* ====================================================================
   * 動畫
   * ==================================================================== */
  var TV1 = new V3(), TV2 = new V3(), TV3 = new V3(), TV4 = new V3(), TQ1 = new Q4(), TQ2 = new Q4(), TQ3 = new Q4(), TM = new THREE.Matrix4(), TM2 = new THREE.Matrix4();
  var GQ = new Q4(), GQI = new Q4(), GM = new THREE.Matrix4(), GMI = new THREE.Matrix4(), XA = new V3(1, 0, 0), YA = new V3(0, 1, 0), ZA = new V3(0, 0, 1);
  var HEAD_SC = 1.12, EAR_SC = 1.1;                       // 頭（連五官）與耳朵在雕好之後再放大一點（骨頭縮放）
  var EXE_KEYS = ['drag', 'kneel', 'reach', 'hold', 'push', 'tug', 'slump', 'flinch', 'struggle'], FACE_KEYS = ['grin', 'sneer', 'plead', 'shock'];

  /* 每隻實例的動畫狀態（鍊條、斷掉的頭、掉落的木杖、平滑過的表演權重）；實例重複使用時依 m.id 重設 */
  function state(inst, m) {
    var S = inst.mz;
    if (!S || S.id !== m.id) {
      S = inst.mz = { id: m.id, E: 0, w: {}, f: {}, chains: null, head: null, cane: null, sackV: 0, sackA: 0, sackR: 0, sackRV: 0, earV: [0, 0], ear: [0, 0], lookY: 0, lookP: 0, t: 0 };
      EXE_KEYS.forEach(function (k) { S.w[k] = 0; });
      FACE_KEYS.forEach(function (k) { S.f[k] = 0; });
    }
    return S;
  }
  function modelPos(bone, out) { return out.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(GMI); }
  function modelQuat(bone, out) { bone.getWorldQuaternion(out); return out.premultiply(GQI); }
  /* 把骨頭在模型空間的朝向設成 q（換算成相對於父骨） */
  function setModelQuat(bone, q) {
    modelQuat(bone.parent, TQ3).invert();
    bone.quaternion.copy(TQ3).multiply(q);
  }
  /* 被拖行時的錢袋：整個袋子（袋口、袋底兩根骨頭）當成一塊，繞袋口轉成橫躺在身後的地上、偏向背的那一側，
   * 再整塊上下挪到最低點貼地；a = 權重 */
  var SDQ = new Q4().setFromAxisAngle(YA, -0.3).multiply(new Q4().setFromAxisAngle(XA, 0.75)), SDP = new V3(), SDV = new V3(), SDQ2 = new Q4();
  var SACK_LOW = [[0, 0.02, -0.9], [0, 0.02, -1.3], [0.42, 0.15, -0.9], [-0.42, 0.15, -0.9], [0, 0.4, -1.47], [0, 0.95, -0.66], [0.34, 1.0, -0.3], [-0.34, 1.0, -0.3]].map(function (p) { return new V3().fromArray(sub(p, SACK0)); });
  var SACKB_OFF = new V3().fromArray(sub(SACKB, SACK0));
  function sackDrag(inst, B, a) {
    modelPos(B.sack, SDP);
    var lo = 1e9;
    for (var i = 0; i < SACK_LOW.length; i++) lo = Math.min(lo, SDV.copy(SACK_LOW[i]).applyQuaternion(SDQ).add(SDP).y);
    SDP.y += (0.03 - lo) * 0.9;                                                     // 貼地（留一點陷進地面的量）
    // 袋口骨：模型空間的朝向與位置往目標混
    modelQuat(B.sack, SDQ2).slerp(SDQ, a); setModelQuat(B.sack, SDQ2);
    setModelPos(B.sack, modelPos(B.sack, SDV).lerp(SDP, a));
    B.sack.updateMatrixWorld(true);
    // 袋底骨：跟袋口骨一起剛性移動
    modelQuat(B.sackB, TQ2).slerp(SDQ2, a); setModelQuat(B.sackB, TQ2);
    var tgt = SDV.copy(SACKB_OFF).applyQuaternion(SDQ2).add(modelPos(B.sack, TV4)), cur = modelPos(B.sackB, TV3);
    setModelPos(B.sackB, cur.lerp(tgt, a));
  }
  /* 把骨頭的關節放到模型空間的 p（換算成父骨的局部座標） */
  function setModelPos(bone, p) {
    bone.parent.updateMatrixWorld(true);
    TM2.copy(GMI).multiply(bone.parent.matrixWorld).invert();
    bone.position.copy(p).applyMatrix4(TM2);
  }
  /* 兩節骨的 IK（模型空間）：a = 上臂骨、b = 前臂骨、c = 手骨；T = 手腕的目標、pole = 手肘要指的方向 */
  var IA = new V3(), IB = new V3(), IC = new V3(), ID = new V3(), IE = new V3(), IP = new V3();
  function ik2(a, b, c, T, pole, k) {
    k = k || 1;                                                                     // k = 手臂拉長的倍數（拉長在 armMatrix 才生效，這裡先照拉長後的長度解）
    a.parent.updateMatrixWorld(true);
    modelPos(a, IA); modelPos(b, IB); modelPos(c, IC);
    var l1 = IA.distanceTo(IB) * k, l2 = IB.distanceTo(IC) * k, d = clamp(IA.distanceTo(T), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.999);
    ID.subVectors(T, IA).normalize();
    var ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    IP.copy(pole).addScaledVector(ID, -pole.dot(ID)); if (IP.lengthSq() < 1e-8) IP.set(0, 1, 0).addScaledVector(ID, -ID.y); IP.normalize();
    IE.copy(IA).addScaledVector(ID, ca * l1).addScaledVector(IP, sa * l1);           // 手肘的位置
    // 上臂：把現在的 a→b 轉到 a→E
    aim(a, IA, IB, IE);
    a.updateMatrixWorld(true);                                                      // 連子骨一起更新（只更新 b 會用到 a 舊的世界矩陣）
    modelPos(b, IB); modelPos(c, IC);
    IP.copy(IA).addScaledVector(ID, d);                                             // 實際搆得到的手腕位置（IP 已用完，借來放）
    if (k !== 1) IP.add(IB).sub(IE);                                                // 拉長後手肘其實在 IE：前臂方向 = IE → 手腕，換成從 IB 出發
    aim(b, IB, IC, IP);
    b.updateMatrixWorld(true);
  }
  var AV1 = new V3(), AV2 = new V3();
  /* 轉動骨頭（模型空間），讓它的子關節從 from 轉到 to 的方向（以 pivot 為軸心） */
  function aim(bone, pivot, from, to) {
    AV1.subVectors(from, pivot).normalize(); AV2.subVectors(to, pivot).normalize();
    TQ1.setFromUnitVectors(AV1, AV2);
    modelQuat(bone, TQ2);
    setModelQuat(bone, TQ1.multiply(TQ2));
  }

  function animate(inst, m, dt) {
    kit.reset(inst);
    var S = state(inst, m), B = inst.bones, D = m.data || (m.data = {}), g = inst.group;
    armReset(inst);
    B.head.scale.setScalar(HEAD_SC); B.earL.scale.setScalar(EAR_SC); B.earR.scale.setScalar(EAR_SC);
    dt = clamp(dt || 0.016, 0, 0.05);
    var t = m.t, ph = m.ph, seed = m.seed || 0, size = m.size || g.scale.x || 1, go = m.moveK === undefined ? 1 : m.moveK;
    var ex = D.exe || null, dying = m.dieK > 0;
    S.t += dt;
    // ---- 表演權重：平滑趨近 ----
    S.E = kit.damp(S.E, ex ? 1 : 0, 10, dt);
    EXE_KEYS.forEach(function (k) { S.w[k] = kit.damp(S.w[k], ex ? clamp(ex[k] || 0, 0, 1) : 0, 12, dt); });
    FACE_KEYS.forEach(function (k) { S.f[k] = kit.damp(S.f[k], ex && ex.face ? clamp(ex.face[k] || 0, 0, 1) : 0, 14, dt); });
    var W = S.w, E = S.E, nW = 1 - E;                       // nW = 平常姿勢的權重
    var dk = Math.max(W.drag, 0), kn = W.kneel * (1 - dk * 0.5);

    g.updateMatrixWorld(true);
    GM.copy(g.matrixWorld); GMI.copy(GM).invert(); g.getWorldQuaternion(GQ); GQI.copy(GQ).invert();

    // ==== 平常：拄杖駝背的小碎步 ====
    var wk = go * nW, sn = Math.sin(ph), cs = Math.cos(ph);
    var stepA = clamp(0.62 * def.stride / size / 0.55 * 0.5, 0.08, 0.5);       // 腿擺的幅度：腳掌每半個週期要往後滑 stride/2（世界尺寸）
    gait(B, 'L', ph, wk, stepA); gait(B, 'R', ph + PI, wk, stepA);
    var br = Math.sin(t * 1.9 + seed * 5);
    B.root.position.y = -0.018 * Math.abs(cs) * wk - 0.01 * (1 - wk) * nW;
    B.pelvis.rotation.y = 0.08 * sn * wk; B.pelvis.rotation.z = 0.045 * sn * wk;
    B.spine.rotation.x = 0.02 * br * nW; B.spine.rotation.y = -0.05 * sn * wk;
    B.chest.rotation.x = (-0.015 * br + 0.03 * Math.abs(cs) * wk) * nW; B.chest.rotation.z = -0.04 * sn * wk; B.chest.rotation.y = -0.04 * sn * wk;
    // 左手（垂著的那隻）：跟著步伐小幅晃動，手指半握
    B.shL.rotation.x = (0.14 * Math.sin(ph + PI) * wk + 0.03 * br) * nW; B.shL.rotation.z = -0.04 * nW;
    B.elL.rotation.x = (-0.12 - 0.08 * Math.max(0, sn) * wk) * nW;
    curl(B, 'L', 0.25 * nW, 0.35 * nW, 0.1 * nW);
    // 右手：握著杖頭，杖跟著步伐點地
    B.shR.rotation.x = -0.08 * Math.sin(ph) * wk * nW; B.elR.rotation.x = 0.05 * Math.sin(ph) * wk * nW;
    curl(B, 'R', 0.55 * nW, 0.95 * nW, 0.35 * nW);
    // 頭：低著頭往前走，不時斜眼看鏡頭；步伐的上下點頭
    var lookW = sm(0.25, 0.75, 0.5 + 0.5 * Math.sin(t * 0.31 + seed * 9)), la = lookAngle(m) * lookW;
    B.neck.rotation.y = (la * 0.45 + 0.03 * sn * wk) * nW; B.head.rotation.y = la * 0.4 * nW;
    B.neck.rotation.x = (0.03 * Math.cos(2 * ph) * wk - 0.06 * lookW) * nW; B.head.rotation.x = (0.02 * br - 0.08 * lookW) * nW;
    B.head.rotation.z = (0.08 * Math.sin(t * 0.43 + seed * 3) * (1 - lookW) + la * -0.15) * nW;
    // ==== 特殊動作：把錢袋往上一顛、左右晃兩下 ====
    var heft = 0;
    if (m.act === 1 && !ex) {
      var k = m.actT, dip = sm(0, 0.18, k) * (1 - sm(0.2, 0.34, k)), up = sm(0.26, 0.42, k) * (1 - sm(0.46, 0.6, k));
      var shk = sm(0.55, 0.62, k) * (1 - sm(0.8, 0.92, k)), back = sm(0.1, 0.3, k) * (1 - sm(0.85, 1, k));
      heft = up;
      ['L', 'R'].forEach(function (q) { B['hip' + q].rotation.x -= 0.35 * dip; B['kn' + q].rotation.x += 0.6 * dip; B['ft' + q].rotation.x -= 0.25 * dip; });
      B.root.position.y += -0.06 * dip + 0.03 * up;
      B.spine.rotation.x += 0.08 * dip - 0.2 * up; B.chest.rotation.x += 0.06 * dip - 0.16 * up;
      B.shL.rotation.x += -0.3 * dip + 0.25 * up; B.shL.rotation.z -= 0.25 * up; B.elL.rotation.x -= 0.6 * back;
      B.chest.rotation.z += 0.12 * Math.sin(t * 15) * shk; B.spine.rotation.z += 0.06 * Math.sin(t * 15 + 0.6) * shk;
      B.neck.rotation.y += 0.65 * back * (seed < 0.5 ? 1 : -1); B.head.rotation.y += 0.45 * back * (seed < 0.5 ? 1 : -1); B.head.rotation.x -= 0.15 * back;
      S.sackA += (0.9 * up - 0.4 * dip) * 30 * dt;
      S.sackRV += 3.2 * Math.sin(t * 15) * shk * dt * 30;
    }
    // ---- 受擊：往後一縮 ----
    if (m.kick > 0) {
      B.spine.rotation.x -= 0.15 * m.kick; B.chest.rotation.x -= 0.1 * m.kick; B.neck.rotation.x -= 0.2 * m.kick;
      B.head.rotation.z += (seed < 0.5 ? -1 : 1) * 0.25 * m.kick; B.shL.rotation.z -= 0.2 * m.kick;
    }

    // ==== 表演姿勢 ====
    if (E > 0.001) exePose(inst, m, S, B, W, E, t);

    // ==== 備用的死亡動作：往前撲倒、錢袋翻過來壓在身上（表演進行中就只溶解） ====
    if (dying && !ex) {
      var d = m.dieK, side = seed < 0.5 ? -1 : 1;
      var buck = sm(0, 0.3, d), fall = sm(0.2, 0.75, d), roll = sm(0.45, 0.95, d);
      ['L', 'R'].forEach(function (q) { B['hip' + q].rotation.x -= 0.9 * buck; B['kn' + q].rotation.x += 1.5 * buck; B['ft' + q].rotation.x -= 0.5 * buck; });
      B.root.position.y -= 0.22 * buck;
      // 以腳尖前方為支點往前倒
      var th = 1.2 * fall * fall, py = 0.05, pz = 0.25;
      B.root.rotation.x += th;
      B.root.position.y += py - (py * Math.cos(th) - pz * Math.sin(th)) - py * 0 + 0.02 * fall;
      B.root.position.z += pz - (py * Math.sin(th) + pz * Math.cos(th));
      B.root.position.y -= 0.1 * fall;
      B.spine.rotation.x += 0.2 * fall; B.neck.rotation.x -= 0.3 * fall; B.head.rotation.z += side * 0.4 * fall;
      B.shL.rotation.x -= 1.1 * fall; B.shR.rotation.x -= 1.0 * fall; B.elL.rotation.x += 0.4 * fall;
      B.shL.rotation.z -= 0.3 * fall; B.shR.rotation.z += 0.3 * fall;
      curl(B, 'L', -0.2 * fall, -0.3 * fall, 0); curl(B, 'R', -0.4 * fall, -0.8 * fall, -0.2 * fall);
      S.dieRoll = roll;
    } else S.dieRoll = 0;

    // ==== 錢袋：彈簧（慢半拍才定住）====
    sackSpring(inst, m, S, B, dt, wk, sn, cs, heft);
    // ==== 表情、耳朵 ====
    face(inst, m, S, B, dt, wk, cs);

    g.updateMatrixWorld(true);
    // ==== 需要世界座標的：IK、看向、木杖、斷頭、鍊條 ====
    if (W.drag * E > 0.001) { sackDrag(inst, B, W.drag * E); g.updateMatrixWorld(true); }
    lookAt(inst, m, S, B, ex, dt);                                                  // 先轉頭：捧牌的位置要依轉好的臉來算
    if (E > 0.001) exeIK(inst, m, S, B, W, E, t);
    caneUpdate(inst, m, S, B, dt, wk, ph, ex || dying);
    fanUpdate(inst, S, B);
    headUpdate(inst, m, S, B, dt, ex);
    chainUpdate(inst, m, S, B, dt, ex);
  }

  /* 一條腿的步態（小碎步，膝蓋一直彎著）：sw > 0 = 腿在前；lift = 往前收的那半個週期 */
  function gait(B, k, p, w, A) {
    var sw = Math.sin(p), lift = Math.max(0, Math.cos(p)); lift = lift * lift * (3 - 2 * lift);
    B['hip' + k].rotation.x = (-A * sw - 0.12 * lift) * w;
    B['kn' + k].rotation.x = (0.45 * lift + 0.04 * Math.max(0, -sw)) * w;
    B['ft' + k].rotation.x = (-0.2 * lift + A * 0.6 * sw) * w;
  }
  /* 手指彎曲：a = 第一節、b = 後兩節、th = 拇指（弧度，正值 = 往掌心彎） */
  var CURL_AX = {};
  ['L', 'R'].forEach(function (k) { var h = HANDS[k]; CURL_AX[k] = new V3().fromArray(unit(cross(h.hf, h.n))); CURL_AX['n' + k] = new V3().fromArray(h.n); });
  var CQ1 = new Q4();
  function curl(B, k, a, b, th) {
    var ax = CURL_AX[k];
    B['fa' + k].quaternion.multiply(CQ1.setFromAxisAngle(ax, a));
    B['fb' + k].quaternion.multiply(CQ1.setFromAxisAngle(ax, b));
    B['th' + k].quaternion.multiply(CQ1.setFromAxisAngle(ax, th * 0.6)).multiply(CQ1.setFromAxisAngle(CURL_AX['n' + k], (k === 'R' ? 1 : -1) * th * 0.4));
  }
  /* 往鏡頭方向的轉頭角度（相對於身體朝向） */
  function lookAngle(m) {
    var c = SG.cam.position, a = Math.atan2(c.x - (m.x || 0), c.z - (m.z || 0)) - (m.yaw || 0);
    a = ((a + PI) % TAU + TAU) % TAU - PI;
    return clamp(a, -1.0, 1.0);
  }

  function sackSpring(inst, m, S, B, dt, wk, sn, cs, heft) {
    // 錢袋的前後擺（繞袋口的橫軸）與左右晃：受步伐的上下顛動推動
    var drive = -0.9 * (Math.abs(cs) - 0.64) * wk + 0.6 * heft;
    S.sackA += (-(S.sackV) * 60 - S.sackA * 7 + drive * 40) * dt; S.sackV += S.sackA * dt;
    S.sackV = clamp(S.sackV, -0.25, 0.25);
    S.sackRV += (-S.sackR * 50 - S.sackRV * 5 + sn * wk * 6) * dt; S.sackR += S.sackRV * dt;
    S.sackR = clamp(S.sackR, -0.2, 0.2);
    var nW = 1 - S.E;
    B.sack.rotation.x += S.sackV * 0.35 * nW; B.sack.rotation.z += S.sackR * 0.5 * nW;
    B.sack.position.y += (0.05 * heft + S.sackV * 0.05) * nW;
    // 袋底拖在地上：跟著身體的左右晃動慢慢挪，上下幾乎不動
    B.sackB.position.y += (0.012 * Math.max(0, -cs) * wk + 0.06 * heft) * nW; B.sackB.rotation.z += S.sackR * 0.25 * nW; B.sackB.rotation.y += -0.04 * sn * wk * nW;
    // 死亡（備用）：錢袋從背上翻過來
    if (S.dieRoll > 0) {
      var r = S.dieRoll;
      B.sack.rotation.x += 1.3 * r; B.sack.position.y += 0.1 * r;
      B.sackB.position.y += 0.6 * r; B.sackB.position.z += 0.9 * r; B.sackB.rotation.x += 1.6 * r;
    }
  }

  /* 表情（表演的 face 權重 + 平常的歪嘴笑）、眼皮、耳朵的二次運動 */
  function face(inst, m, S, B, dt, wk, cs) {
    var F = S.f, W = S.w, nW = 1 - S.E, t = m.t;
    var grin = F.grin + 0.55 * nW, sneer = F.sneer, plead = F.plead, shock = F.shock, fl = W.flinch, sl = W.slump, st = W.struggle;
    var blink = Math.pow(Math.max(0, Math.sin(t * 0.9 + (m.seed || 0) * 17)), 60);
    // 下顎
    B.jaw.rotation.x = 0.02 + 0.05 * grin + 0.08 * sneer + 0.12 * plead + 0.5 * shock + 0.18 * st * (0.5 + 0.5 * Math.sin(t * 11)) - 0.02 * fl;
    // 嘴角（模型空間的位移：上、外、後）
    var upL = 0.011 * grin - 0.002 * sneer - 0.01 * plead - 0.004 * shock - 0.006 * fl, upR = 0.014 * grin + 0.013 * sneer - 0.01 * plead - 0.004 * shock - 0.006 * fl;
    var out = 0.006 * grin + 0.003 * sneer - 0.004 * plead - 0.007 * shock + 0.006 * fl;
    B.lipL.position.addScaledVector(TV1.fromArray(HU), upL).addScaledVector(XA, -out).addScaledVector(TV2.fromArray(HF), -0.004 * grin);
    B.lipR.position.addScaledVector(TV1.fromArray(HU), upR).addScaledVector(XA, out).addScaledVector(TV2.fromArray(HF), -0.004 * grin - 0.003 * sneer);
    // 眉毛：上下、內側的高低
    var bUp = 0.004 * grin - 0.006 * sneer + 0.005 * plead + 0.012 * shock - 0.004 * fl;
    var bIn = -0.25 * sneer + 0.4 * plead + 0.1 * shock - 0.3 * fl + 0.05 * grin;   // 正值 = 內側往上
    B.browL.position.addScaledVector(TV1.fromArray(HU), bUp); B.browR.position.addScaledVector(TV1.fromArray(HU), bUp + 0.003 * sneer);
    B.browL.rotation.z = -bIn; B.browR.rotation.z = bIn;
    // 上眼皮（旋轉角）：0 = 蓋住半顆眼睛；平常 -0.62（眼皮厚重、看得到黃眼珠與瞳孔）；負 = 張大、正 = 閉上
    var lid = -0.62 + 0.08 * grin + 0.4 * sneer - 0.2 * plead - 0.4 * shock + 1.5 * fl + 0.35 * sl;
    lid = Math.max(lid, lerp(lid, 0.95, blink));
    B.lidL.rotation.x = lid; B.lidR.rotation.x = lid;
    // 耳朵：豎起（shock、grin）、下垂（plead、slump）、往後貼（sneer、flinch）；走路時跟著上下彈
    var bounce = -Math.abs(cs) * wk;
    for (var i = 0; i < 2; i++) {
      var s = i ? 1 : -1, q = i ? 'R' : 'L';
      S.earV[i] += (-S.ear[i] * 120 - S.earV[i] * 9 + bounce * 30 + (st ? Math.sin(t * 13 + i) * 20 * st : 0)) * dt; S.ear[i] += S.earV[i] * dt;
      var perk = 0.35 * shock + 0.12 * grin - 0.45 * plead - 0.4 * sl - 0.1 * fl, backK = 0.5 * sneer + 0.7 * fl + 0.2 * plead;
      B['ear' + q].rotation.z = s * (perk + S.ear[i] * 0.06);
      B['ear' + q].rotation.y = -s * backK * 0.6;
      B['ear2' + q].rotation.z = s * (perk * 0.6 + S.ear[i] * 0.12 - 0.05);
    }
  }

  /* ==== 表演的身體姿勢（骨頭的旋轉，混合權重 E；手臂的 IK 在 exeIK）==== */
  function exePose(inst, m, S, B, W, E, t) {
    var dg = W.drag, kn = W.kneel * (1 - dg), st = W.struggle, sl = W.slump, fl = W.flinch, tg = W.tug;
    // ---- 跪姿：膝蓋落在台面、小腿貼台面往後，上身往前趴，頭抬起來看前方 ----
    if (kn > 0.001) {
      var k = kn * E;
      ['L', 'R'].forEach(function (q, j) {
        mixRot(B['hip' + q], KNEEL.hip, 0, (j ? 1 : -1) * 0.06, k);
        mixRot(B['kn' + q], KNEEL.knee, 0, 0, k);
        mixRot(B['ft' + q], KNEEL.foot, 0, 0, k);
      });
      B.root.position.y = lerp(B.root.position.y, KNEEL.rootY, k); B.root.position.z = lerp(B.root.position.z, KNEEL.rootZ, k);
      mixRot(B.root, KNEEL.rootX, 0, 0, k);
      mixRot(B.spine, 0.18, 0, 0, k); mixRot(B.chest, 0.12, 0, 0, k);
      mixRot(B.neck, -0.55, 0, 0, k); mixRot(B.head, -0.3, 0, 0, k);
      // 錢袋還揹在背上：往後上方翹起來，袋底落在腳後的台面
      mixRot(B.sack, -0.35, 0, 0, k);
      B.sackB.position.y = lerp(B.sackB.position.y, B.sackB.position.y + 0.08, k); B.sackB.position.z = lerp(B.sackB.position.z, B.sackB.position.z + 0.18, k);
      mixRot(B.sackB, -0.15, 0, 0, k);
      // 垂頭喪氣：肩膀塌、頭垂
      if (sl > 0) { B.chest.rotation.x += 0.12 * sl; B.neck.rotation.x += 0.35 * sl; B.head.rotation.x += 0.25 * sl; }
      // 縮成一團：聳肩、縮頭、發抖
      if (fl > 0) {
        var tr = Math.sin(t * 38) * 0.02 * fl;
        B.chest.rotation.x += 0.08 * fl + tr; B.neck.rotation.x += 0.15 * fl; B.head.rotation.x += 0.12 * fl;
        B.shL.position.y += 0.025 * fl; B.shR.position.y += 0.025 * fl;
      }
      // 搖頭（捨不得）
      if (tg > 0) { B.neck.rotation.y += 0.25 * tg * Math.sin(t * 9); B.head.rotation.y += 0.3 * tg * Math.sin(t * 9 - 0.4); }
      // 伸手進袋：把錢袋往右肩前方扳過來一點，袋口才搆得到
      var rk = W.reach * k;
      if (rk > 0) { B.sack.rotation.x += 0.4 * rk; B.sack.rotation.z -= 0.3 * rk; }
      // 捧牌、伸手：肩膀往前送（不然手搆不到臉前面）
      var pr2 = Math.max(W.hold, W.reach * 0.5) * k, pz = 0.06 * pr2 + 0.04 * W.hold * k;
      B.shL.position.z += pz; B.shR.position.z += pz; B.shL.position.y -= 0.015 * pr2; B.shR.position.y -= 0.015 * pr2;
    }
    // ---- 被拖行：仰躺（帶一點側身），腿拖在後面 ----
    if (dg > 0.001) {
      var a = dg * E;
      B.root.quaternion.slerp(DRAG_Q, a);
      B.root.position.lerp(TV1.set(0, DRAG.rootY, DRAG.rootZ), a);
      ['L', 'R'].forEach(function (q, j) {
        var s = j ? 1 : -1, ph = t * 6 + j * 1.7;
        mixRot(B['hip' + q], -0.1 + 0.08 * Math.sin(ph), 0, s * 0.12, a);
        mixRot(B['kn' + q], 0.35 + 0.2 * Math.max(0, Math.sin(ph)), 0, 0, a);
        mixRot(B['ft' + q], -0.4, 0, 0, a);
      });
      mixRot(B.spine, -0.2, 0, 0, a); mixRot(B.chest, -0.3, 0, 0, a);
      mixRot(B.neck, 0.2, 0, 0, a); mixRot(B.head, 0.25, 0.2, 0.15, a);
    }
    // ---- 掙扎：整個人扭動、腿亂踢 ----
    if (st > 0.001) {
      var sa = st * E, n1 = Math.sin(t * 11.3), n2 = Math.sin(t * 8.7 + 1.3), n3 = Math.sin(t * 14.1 + 2.1);
      B.spine.rotation.z += 0.12 * n1 * sa; B.chest.rotation.z += 0.15 * n2 * sa; B.chest.rotation.y += 0.12 * n3 * sa;
      B.pelvis.rotation.z += 0.08 * n2 * sa;
      B.hipL.rotation.x += 0.25 * n1 * sa; B.hipR.rotation.x -= 0.25 * n2 * sa;
      B.knL.rotation.x += 0.2 * Math.max(0, n3) * sa; B.knR.rotation.x += 0.2 * Math.max(0, -n1) * sa;
      B.neck.rotation.y += 0.2 * n2 * sa; B.head.rotation.z += 0.15 * n1 * sa;
    }
  }
  var KNEEL = { rootY: -0.225, rootZ: 0.0, rootX: 0.0, hip: 0.47, knee: 0.54, foot: 1.5 }, DRAG = { rootY: 0.2, rootZ: 0.0, roll: 0.55 };
  // 仰躺、頭朝 +z：先繞身體的長軸側翻 roll，再往後倒（臉朝上），最後轉 180 度讓頭朝前
  var DRAG_Q = new Q4().setFromAxisAngle(YA, PI).multiply(new Q4().setFromAxisAngle(XA, -PI / 2 + 0.12)).multiply(new Q4().setFromAxisAngle(YA, DRAG.roll));
  /* 骨頭旋轉往 (x, y, z) 混合 k */
  function mixRot(b, x, y, z, k) { var r = b.rotation; r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k); }

  /* ==== 表演的手臂（IK）與手指 ==== */
  var HT = { L: new V3(), R: new V3() }, HFK = { L: new V3(), R: new V3() }, POLE = new V3(), FW = new V3(), AK = { L: 1, R: 1 };
  /* 手臂沿著骨頭方向拉長：骨頭矩陣 = T(位置)·pre·R·S·post —— 上臂 post 沿上臂方向乘 ak、前臂 pre 抵銷回來再 post 沿前臂乘 ak、
   * 手 pre 抵銷回來（手、手指、掌心掛點都不變形；關節位置照拉長後的算）。ak 每幀在 armReset 歸 1 */
  var ASM = new THREE.Matrix4();
  function axisScale(out, a, k) {
    var c = k - 1, x = a.x, y = a.y, z = a.z;
    return out.set(1 + c * x * x, c * x * y, c * x * z, 0, c * y * x, 1 + c * y * y, c * y * z, 0, c * z * x, c * z * y, 1 + c * z * z, 0, 0, 0, 0, 1);
  }
  function armMatrix() {
    var u = this.userData;
    this.matrix.compose(this.position, this.quaternion, this.scale);
    if (u.ak !== 1) {
      if (u.pre) { this.matrix.premultiply(axisScale(ASM, u.pre, 1 / u.ak)); this.matrix.setPosition(this.position); }
      if (u.post) this.matrix.multiply(axisScale(ASM, u.post, u.ak));
    }
    this.matrixWorldNeedsUpdate = true;
  }
  function armReset(inst) {
    var B = inst.bones;
    ['L', 'R'].forEach(function (q) {
      var a = B['sh' + q], b = B['el' + q], c = B['ha' + q];
      if (!a.userData.armL) {
        var ea = inst.rest[b.name].clone(), eb = inst.rest[c.name].clone();
        a.userData.armL = ea.length() + eb.length();
        a.userData.post = ea.clone().normalize(); b.userData.pre = a.userData.post;
        b.userData.post = eb.clone().normalize(); c.userData.pre = b.userData.post;
        a.updateMatrix = b.updateMatrix = c.updateMatrix = armMatrix;
      }
      a.userData.ak = b.userData.ak = c.userData.ak = 1;
    });
  }
  function exeIK(inst, m, S, B, W, E, t) {
    var dg = W.drag, kn = W.kneel * (1 - dg), rc = W.reach * kn, hd = W.hold * kn, pu = W.push, tg = W.tug, sl = W.slump, fl = W.flinch, st = W.struggle;
    var ik = { L: 0, R: 0 };
    ['L', 'R'].forEach(function (q) { modelPos(B['ha' + q], HFK[q]); HT[q].copy(HFK[q]); });
    // 臉的位置（模型空間）：捧牌的手在臉的前下方
    modelPos(B.head, TV1); TV2.set(0, 0, 0);
    var hm = B.head.matrixWorld, fwd = TV3.fromArray(HF).transformDirection(TM.copy(GMI).multiply(hm)).normalize();
    var up = TV4.fromArray(HU).transformDirection(TM).normalize();
    var faceP = TV2.copy(TV1).addScaledVector(fwd, 0.22).addScaledVector(up, 0.02);
    if (hd > 0.001) {
      // 捧牌：整把牌在臉的正前方 —— 牌面離鼻子、嘴、下巴最前端留 HOLD.gap 的空隙；牌從握點往上扇開、上緣到鼻子中段，
      // 眼睛、眉毛、耳朵露在牌的上面。push 再往前遞；tug 往下收一點（不往後收，免得牌插進臉裡；搖頭在 exePose）
      // 牌面朝著鏡頭（表演把 look 設成鏡頭位置）：鏡頭在上方 → 牌面上緣往後仰、比握點更靠近臉，所以空隙沿著牌面的法線算
      // 往前 = 身體的正前方（不跟著頭轉：tug 搖頭時牌不會跟著左右甩）
      var fwdH = FW.copy(ZA), sz = inst.group.scale.x || 1, ex = m.data && m.data.exe, lk = ex && ex.look && ex.look.isVector3 ? ex.look : null;
      var my = HV.fromArray(NOSE_MID).applyMatrix4(hm).applyMatrix4(GMI).y;
      GRIP.copy(TV1); GRIP.y = my - HOLD.top / sz - 0.05 * tg;                       // 先放在脖子正下方（握點的高度），再往前推
      if (lk) CN.copy(lk).applyMatrix4(GMI).sub(HV.copy(GRIP).addScaledVector(fwdH, 0.45)).normalize(); else CN.copy(fwdH);
      var nf = Math.max(0.3, CN.dot(fwdH)), fs = -1e9;
      for (var i = 0; i < FACE_FRONT.length; i++) fs = Math.max(fs, (HOLD.gap / sz - CN.dot(HV.copy(GRIP).sub(HV2.fromArray(FACE_FRONT[i]).applyMatrix4(hm).applyMatrix4(GMI)))) / nf);
      GRIP.addScaledVector(fwdH, fs + 0.1 * pu);
      ['L', 'R'].forEach(function (q, j) {
        // 掌心（handL／handR 掛點）放在握點左右；手腕 = 掌心減去「捧牌朝向下的掌心偏移」
        var s = j ? 1 : -1, P0 = new V3().copy(GRIP).addScaledVector(XA, s * (HOLD.half + 0.012 * Math.sin(t * 9) * tg));
        P0.sub(HV.fromArray(PALM_OFF[q]).applyQuaternion(holdQuat(q, fwdH, HQ3)));
        HT[q].lerp(P0, hd); ik[q] = Math.max(ik[q], hd);
      });
    }
    if (rc > 0.001) {
      // 伸進袋口：手腕搭在袋口右前方的邊上、手指往袋裡探（整隻手臂從肩膀上方繞過去，看得見）
      var bm = new V3().fromArray(REACH_AT).applyMatrix4(B.sack.matrixWorld).applyMatrix4(GMI);
      HT.R.lerp(bm, rc); ik.R = Math.max(ik.R, rc);
    }
    if (dg > 0.001) {
      // 雙臂被鍊子往頭頂前方扯直：朝鍊條前段（或拖行方向）伸
      ['L', 'R'].forEach(function (q, j) {
        var s = j ? 1 : -1, sh = modelPos(B['sh' + q], new V3()), dir = new V3();
        var ch = S.chains && S.chains[j];
        if (ch) { dir.copy(ch.n[Math.min(5, NL)]).applyMatrix4(GMI).sub(sh); if (dir.lengthSq() < 1e-6) dir.set(0, 0.2, 1); }
        else dir.set(s * 0.15, 0.25, 1);
        dir.normalize();
        var P1 = sh.clone().addScaledVector(dir, 0.47);
        HT[q].lerp(P1, dg); ik[q] = Math.max(ik[q], dg);
      });
    }
    if (sl > 0.001 && kn > 0.001) {
      ['L', 'R'].forEach(function (q, j) {
        var sh = modelPos(B['sh' + q], new V3()), P2 = sh.clone().add(new V3((j ? 1 : -1) * 0.05, -0.4, 0.06));
        P2.y = Math.max(P2.y, 0.05);
        HT[q].lerp(P2, sl * (1 - rc)); ik[q] = Math.max(ik[q], sl * kn);
      });
    }
    if (fl > 0.001 && kn > 0.001) {
      ['L', 'R'].forEach(function (q, j) { HT[q].lerp(TV1.copy(faceP).addScaledVector(YA, -0.16).addScaledVector(XA, (j ? 1 : -1) * 0.05).addScaledVector(fwd, -0.1), fl * 0.6); ik[q] = Math.max(ik[q], fl * 0.6 * kn); });
    }
    if (st > 0.001) {
      ['L', 'R'].forEach(function (q, j) { HT[q].add(TV1.set(Math.sin(t * 12 + j) * 0.04, Math.sin(t * 9.3 + j * 2) * 0.05, Math.sin(t * 10.7 + j) * 0.04).multiplyScalar(st)); });
    }
    ['L', 'R'].forEach(function (q, j) {
      var w = ik[q] * E;
      if (w < 0.001) return;
      var s = j ? 1 : -1;
      HT[q].lerpVectors(HFK[q], HT[q], E);
      POLE.set(s * 1, -0.6 + 0.9 * dg, -0.5 + 0.2 * hd);
      if (rc > 0 && q === 'R') POLE.lerp(TV1.set(1, 0.4, 0.3), rc);
      // 捧牌時手臂搆不到臉前面：沿著骨頭方向把上臂、前臂拉長（最多 HOLD.kMax 倍，不變粗；從正面看是往鏡頭的方向，看不太出來）
      var ak = 1;
      if (hd > 0.001) {
        var u = B['sh' + q].userData, need = modelPos(B['sh' + q], TV1).distanceTo(HT[q]) / (u.armL * 0.96);
        ak = 1 + (clamp(need, 1, HOLD.kMax) - 1) * hd * E;
      }
      ik2(B['sh' + q], B['el' + q], B['ha' + q], HT[q], POLE.normalize(), ak);
      AK[q] = ak;
      // 手的朝向
      // 手的朝向（模型空間）：平常跟著前臂；伸進袋口 = 手腕往下壓；捧牌 = 兩手掌心相對、手指往前上方收（直接指定朝向，左右才會對稱）
      var hq = HAND_POSE[q];
      modelQuat(B['el' + q], HQ1); HQ2.copy(HQ1);
      if (rc > 0 && q === 'R') HQ2.slerp(HQ3.copy(HQ1).multiply(hq.reach), rc * E);
      if (dg > 0) HQ2.slerp(HQ3.copy(HQ1).multiply(hq.drag), dg * E);
      if (hd > 0) HQ2.slerp(holdQuat(q, ZA, HQ3), hd * E);
      setModelQuat(B['ha' + q], HQ2);
    });
    // 手指：捧牌 = 拇指與食指捏住、其他微彎；伸進袋子 = 張開；被拖 = 握拳抓著鍊子
    curl(B, 'L', (0.25 * hd - 0.2 * dg + 0.6 * dg) * E, (0.3 * hd + 0.9 * dg) * E, 0.3 * hd * E);
    curl(B, 'R', (-0.5 * kn * (hd + rc) + 0.25 * hd + 0.6 * dg) * E * 0.6, (-0.9 * kn * (hd + rc) + 0.3 * hd - 0.2 * rc + 0.9 * dg) * E * 0.6, (-0.3 * (hd + rc)) * E * 0.6);
    // 手臂拉長放到最後才生效（上面的朝向計算都用沒拉長的矩陣）
    ['L', 'R'].forEach(function (q) { if (ik[q] * E >= 0.001 && AK[q] > 1.0005) { B['sh' + q].userData.ak = B['el' + q].userData.ak = B['ha' + q].userData.ak = AK[q]; } });
    inst.group.updateMatrixWorld(true);
  }
  var HQ1 = new Q4(), HQ2 = new Q4(), HQ3 = new Q4(), HM = new THREE.Matrix4(), HF1 = new V3(), HN1 = new V3(), HT1 = new V3(), HR = {};
  ['L', 'R'].forEach(function (k) { var h = HANDS[k]; HR[k] = new THREE.Matrix4().makeBasis(new V3().fromArray(h.hf), new V3().fromArray(h.n), new V3().fromArray(h.t)).transpose(); });
  /* 捧牌時手的朝向：手指往前上方、略往內；掌心朝內（對著另一隻手）偏上 → 把靜止的手（hf, n, t）轉到這個框架 */
  function holdQuat(q, fw, out) {
    var s = q === 'R' ? 1 : -1;
    HF1.copy(fw).multiplyScalar(0.8).addScaledVector(YA, 0.5).addScaledVector(XA, -0.18 * s).normalize();
    HN1.set(-0.85 * s, 0.45, 0); HN1.addScaledVector(HF1, -HN1.dot(HF1)).normalize();
    HT1.crossVectors(HN1, HF1);
    HM.makeBasis(HF1, HN1, HT1).multiply(HR[q]);
    return out.setFromRotationMatrix(HM);
  }
  // 捧牌：gap = 牌面離臉最前端的距離、top = 牌的上緣在握點上方多高（兩個都是世界尺寸，公尺）；half = 兩手掌心的左右半距（模型尺寸）
  var HOLD = { gap: 0.1, top: 0.45, half: 0.048, kMax: 1.65 };
  // 臉最前面的幾個點（頭骨的局部座標）：鼻頭、鼻尖、下巴、嘴、鼻樑；NOSE_MID = 鼻子中段（牌的上緣對齊這裡）
  var FACE_FRONT = [hoff(0, -0.06, 0.33), hoff(0, -0.128, 0.31), hoff(0, -0.112, 0.215), hoff(0, -0.068, 0.205), hoff(0, 0.0, 0.3)];
  var NOSE_MID = hoff(0, -0.035, 0.27), GRIP = new V3(), HV = new V3(), HV2 = new V3(), CN = new V3();
  var PALM_OFF = { L: sub(HANDS.L.palm, WRI.L), R: sub(HANDS.R.palm, WRI.R) };
  var REACH_AT = sub(add(MOUTH_C, [0.17, 0.0, 0.13]), SACK0);
  // 手的朝向（相對於前臂，模型空間的額外旋轉）
  var HAND_POSE = {
    L: { reach: new Q4(), drag: new Q4() },
    R: { reach: new Q4().setFromEuler(new THREE.Euler(-0.8, 0, 0)), drag: new Q4() }
  };

  /* 看向 exe.look（世界座標）：頭轉一部分（跪姿時範圍小）、眼珠轉剩下的 */
  var LV = new V3();
  function lookAt(inst, m, S, B, ex, dt) {
    var lk = ex && ex.look && ex.look.isVector3 ? ex.look : null, E = S.E;
    var yaw = 0, pit = 0, has = 0;
    if (lk && E > 0.01) {
      TM.copy(B.head.matrixWorld).invert();
      LV.copy(lk).applyMatrix4(TM);                                                 // 頭的局部座標（靜止朝向 = 模型朝向）
      var f = LV.dot(TV1.fromArray(HF)), u = LV.dot(TV2.fromArray(HU)), x = LV.x;
      if (f > 0.01) { yaw = Math.atan2(x, f); pit = Math.atan2(u, f); has = 1; }
    }
    S.lookY = kit.damp(S.lookY, yaw * has, 8, dt); S.lookP = kit.damp(S.lookP, pit * has, 8, dt);
    if (has || Math.abs(S.lookY) > 0.001) {
      var lim = 0.35 + 0.35 * (1 - S.w.kneel), hy = clamp(S.lookY * 0.6, -lim, lim), hp2 = clamp(S.lookP * 0.5, -lim * 0.7, lim * 0.7);
      B.head.rotation.y += hy * E; B.head.rotation.x -= hp2 * E;
      var ey = clamp(S.lookY - hy, -0.4, 0.4), ep = clamp(S.lookP - hp2, -0.3, 0.3);
      B.eyeL.rotation.set(-ep * E, ey * E, 0); B.eyeR.rotation.set(-ep * E, ey * E, 0);
      B.head.updateMatrixWorld(true);
    }
  }

  /* 木杖：平常握在右手、杖尖跟著步伐點地；表演或死亡時掉在地上（簡單的剛體） */
  var CA = new V3().fromArray(unit(sub(CANE_BOT, CANE_TOP))), CANE_L = len(sub(CANE_BOT, CANE_TOP));
  function caneUpdate(inst, m, S, B, dt, wk, ph, drop) {
    var cb = B.cane, g = inst.group, size = g.scale.x || 1;
    if (drop) {
      if (!S.cane) {
        cb.updateMatrixWorld(true);
        S.cane = rbInit(cb, [[0, 0, 0], CA.clone().multiplyScalar(CANE_L * 0.5).toArray(), CA.clone().multiplyScalar(CANE_L).toArray()], CA.clone().multiplyScalar(CANE_L * 0.5).toArray(), size, g.getWorldPosition(TV2).y);
        S.cane.v.set((Math.random() - 0.5) * 0.4, 0.2, (Math.random() - 0.5) * 0.4); S.cane.w.set((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2);
      }
      rbStep(S.cane, dt, 0.022);
      rbApply(S.cane, cb);
      return;
    }
    S.cane = null;
    // 杖尖的位置：跟著步伐前後（點地時停在原地、往前提時離地）
    modelPos(cb, TV1);
    var sw = Math.sin(ph + 0.6), lift = Math.max(0, Math.cos(ph + 0.6));
    var tz = 0.52 + 0.06 * sw * wk, tx = 0.28, ty = 0.025 * lift * lift * wk;
    var hz = Math.sqrt(Math.max(0.0001, CANE_L * CANE_L - (TV1.y - ty) * (TV1.y - ty)));
    var dx = tx - TV1.x, dz = tz - TV1.z, dl = Math.hypot(dx, dz) || 1;
    TV2.set(TV1.x + dx / dl * hz, ty, TV1.z + dz / dl * hz);
    if (TV1.y - ty > CANE_L) TV2.set(TV1.x, TV1.y - CANE_L, TV1.z);
    TV3.subVectors(TV2, TV1).normalize();
    TQ1.setFromUnitVectors(CA, TV3);
    setModelQuat(cb, TQ1);
    cb.updateMatrixWorld(true);
  }

  /* 捧牌的掛點：fan 骨頭放在兩手掌心中間；+x = 左手 → 右手、+z = 往外（牌背朝外）、+y = 上 */
  var FX = new V3(), FY = new V3(), FZ = new V3(), FMT = new THREE.Matrix4();
  function fanUpdate(inst, S, B) {
    var a = kit.anchor(def, inst, 'handL', TV1).applyMatrix4(GMI), b = kit.anchor(def, inst, 'handR', TV2).applyMatrix4(GMI);
    var f = B.fan;
    f.position.copy(a).add(b).multiplyScalar(0.5);
    FX.subVectors(b, a); if (FX.lengthSq() < 1e-8) FX.set(1, 0, 0); FX.normalize();
    // 往外 = 頭的前方（水平）
    TV3.fromArray(HF).transformDirection(TM.copy(GMI).multiply(B.head.matrixWorld));
    FZ.copy(TV3).addScaledVector(FX, -TV3.dot(FX)); if (FZ.lengthSq() < 1e-6) FZ.set(0, 0, 1); FZ.normalize();
    FY.crossVectors(FZ, FX).normalize();
    FMT.makeBasis(FX, FY, FZ);
    f.quaternion.setFromRotationMatrix(FMT);
    f.updateMatrixWorld(true);
  }

  /* ==== 簡單的剛體（斷掉的頭、掉落的木杖）：在世界座標裡，接觸點 = 幾個取樣點，地面 = floor ==== */
  function rbInit(bone, pts, com, size, floor) {
    var wm = bone.matrixWorld, q = new Q4(), p = new V3(), sc = new V3();
    wm.decompose(p, q, sc);
    var c = new V3().fromArray(com).applyMatrix4(wm);
    return { p: c, q: q, s: sc.x, v: new V3(), w: new V3(), com: new V3().fromArray(com), pts: pts.map(function (a) { return new V3().fromArray(a).sub(new V3().fromArray(com)); }), floor: floor, r: 0.1 * sc.x, sleep: 0 };
  }
  var RV = new V3(), RC = new V3(), RN = new V3(0, 1, 0), RT = new V3(), RX = new V3();
  function rbStep(R, dt, rad) {
    if (R.sleep > 1.2) return;
    var n = 4, h = dt / n, I = 0.4 * R.r * R.r * 6;
    for (var it = 0; it < n; it++) {
      R.v.y -= 9.8 * h;
      R.p.addScaledVector(R.v, h);
      var wl = R.w.length();
      if (wl > 1e-6) { TQ1.setFromAxisAngle(RX.copy(R.w).divideScalar(wl), wl * h); R.q.premultiply(TQ1).normalize(); }
      var pen = 0, nc = 0;
      for (var i = 0; i < R.pts.length; i++) {
        RC.copy(R.pts[i]).multiplyScalar(R.s).applyQuaternion(R.q);
        var y = R.p.y + RC.y - R.floor - (rad || 0) * R.s;
        if (y >= 0) continue;
        pen = Math.max(pen, -y); nc++;
        RV.crossVectors(R.w, RC).add(R.v);                                          // 接觸點的速度
        if (RV.y < 0) {
          RT.crossVectors(RC, RN);
          var jn = -(1.35) * RV.y / (1 + RT.lengthSq() / I);
          R.v.y += jn; R.w.addScaledVector(RT, jn / I);
          // 摩擦：水平方向
          RT.set(RV.x, 0, RV.z);
          var vt = RT.length();
          if (vt > 1e-5) {
            RT.divideScalar(vt);
            RX.crossVectors(RC, RT);
            var jt = Math.min(vt / (1 + RX.lengthSq() / I), 0.6 * jn);
            R.v.addScaledVector(RT, -jt); R.w.addScaledVector(RX, -jt / I);
          }
        }
      }
      if (pen > 0) { R.p.y += pen; R.v.multiplyScalar(Math.exp(-3 * h)); R.w.multiplyScalar(Math.exp(-4 * h)); }
      else R.w.multiplyScalar(Math.exp(-0.3 * h));
    }
    if (R.v.lengthSq() < 0.004 && R.w.lengthSq() < 0.05 && R.p.y < R.floor + 0.5 * R.s) R.sleep += dt; else R.sleep = 0;
    if (R.sleep > 0.4) { R.v.multiplyScalar(0.8); R.w.multiplyScalar(0.8); }
  }
  var RM = new THREE.Matrix4(), RS = new V3();
  function rbApply(R, bone) {
    // 骨頭的世界矩陣 = 平移(p) × 旋轉(q) × 縮放(s) × 平移(-com)
    RC.copy(R.com).multiplyScalar(R.s).applyQuaternion(R.q);
    RV.copy(R.p).sub(RC);
    RM.compose(RV, R.q, RS.set(R.s, R.s, R.s));
    bone.parent.updateMatrixWorld(true);
    TM.copy(bone.parent.matrixWorld).invert().multiply(RM);
    TM.decompose(bone.position, bone.quaternion, bone.scale);
    bone.updateMatrixWorld(true);
  }

  /* 斷頭：頭的骨頭脫離脖子、交給剛體；頭的取樣點 = 耳尖、鼻尖、下巴、頭頂、後腦、脖子斷面 */
  var HEAD_PTS = [EAR[-1].base, EAR[1].base].map(function (b, i) { var s = i ? 1 : -1; return sub(add(add(EAR[s].base, EAR[s].a, EAR[s].L), EAR[s].b, -0.03), HJ); })
    .concat([hoff(0, -0.13, 0.3), hoff(0, -0.12, 0.19), hoff(0, 0.16, 0.08), hoff(0, 0.06, -0.04), sub(add(HJ, NAX, -0.04), HJ), hoff(0.07, 0.02, 0.15), hoff(-0.07, 0.02, 0.15), hoff(0, 0.1, 0.17)]);
  var HEAD_COM = hoff(0, 0.04, 0.09);
  function headUpdate(inst, m, S, B, dt, ex) {
    var off = ex && ex.headOff;
    if (!off) { S.head = null; return; }
    var hb = B.head;
    if (!S.head) {
      hb.updateMatrixWorld(true);
      var fl = typeof ex.floorY === 'number' ? ex.floorY : inst.group.getWorldPosition(TV1).y;
      S.head = rbInit(hb, HEAD_PTS, HEAD_COM, 1, fl);
      // 刀落下：往下掉、往前一點、往前翻
      TV1.fromArray(HF).transformDirection(hb.matrixWorld);
      S.head.v.set(TV1.x * 0.5, -0.6, TV1.z * 0.5);
      RX.fromArray(HX).transformDirection(hb.matrixWorld);
      // 往前翻一點、主要是側滾：落地時躺在一邊的臉頰與耳朵上（不會用兩隻耳尖撐著站）
      TV2.fromArray(HF).transformDirection(hb.matrixWorld);
      S.head.w.copy(RX).multiplyScalar(2 + Math.random()).addScaledVector(TV2, (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 2));
    }
    if (typeof ex.floorY === 'number') S.head.floor = ex.floorY;
    rbStep(S.head, dt, 0);
    rbApply(S.head, hb);
  }

  /* ==== 鐵鍊：每條是 NL+1 個節點的繩索模擬（世界座標）。節點 0 = 鐵銬上的環；繞過錢袋與腿；末端可以被 chainTo 拉走 ==== */
  var CW = new V3(), CT = new V3(), CD = new V3(), CF = new V3(), CU = new V3(), CX = new V3(), CZ = new V3(), CMT = new THREE.Matrix4(), CQ = new Q4(), CO = new V3();
  var COLL = [['sackB', [0, 0.05, -0.12], 0.5], ['sackB', [0, 0.32, 0.2], 0.4], ['sack', [0, -0.15, -0.15], 0.36], ['knL', [0, -0.12, -0.03], 0.075], ['knR', [0, -0.12, -0.03], 0.075],
    ['pelvis', [0, -0.02, 0.0], 0.16]];
  var COLLW = COLL.map(function () { return [new V3(), 0]; });
  function chainUpdate(inst, m, S, B, dt, ex) {
    var g = inst.group, size = g.scale.x || 1, sp = PITCH * size, floor = g.getWorldPosition(TV1).y + LK.r * size;
    var dragK = S.w.drag * S.E;
    if (!S.chains) S.chains = [chainInit(inst, B, 0, size, floor), chainInit(inst, B, 1, size, floor)];
    for (var c = 0; c < COLL.length; c++) { var cc = COLL[c]; COLLW[c][0].fromArray(cc[1]).applyMatrix4(B[cc[0]].matrixWorld); COLLW[c][1] = cc[2] * size; }
    g.getWorldDirection(CF);                                                         // 模型的 +z（世界）
    for (var j = 0; j < 2; j++) {
      var ch = S.chains[j], q = j ? 'R' : 'L', n = ch.n, pv = ch.pv;
      kit.anchor(def, inst, j ? 'wristR' : 'wristL', CW);
      // 整隻被瞬間搬走（表演的 flight、實例重複使用）：整條鍊子一起平移
      if (CW.distanceTo(n[0]) > 1.2 * size) { CD.subVectors(CW, n[0]); for (var i = 0; i <= NL; i++) { n[i].add(CD); pv[i].add(CD); } }
      // 末端的目標
      var to = ex && ex.chainTo && ex.chainTo[j], ck = ex && ex.chainK ? clamp(ex.chainK[j] || 0, 0, 1) : 0, pin = null, pinW = 0;
      if (to && to.isVector3 && ck > 0) {
        if (!ch.fly) { ch.fly = true; ch.e0.copy(n[NL]); }
        var e = ck * ck * (3 - 2 * ck);
        CT.copy(ch.e0).lerp(to, e); CT.y += Math.sin(PI * ck) * 0.5 * size * (1 - ck);
        pin = CT; pinW = 1;
        ch.ck = ck;
      } else {
        if (ch.fly && ch.ck > 0.5) { /* 放開：從現在的位置自然落下 */ }
        ch.fly = false; ch.ck = 0;
        if (dragK > 0.001) {                                                         // 被拖行（沒有指定 chainTo）：鍊子被看不見的力量往前扯
          CT.copy(CW).addScaledVector(CF, NL * sp * 0.92); CT.y = floor + 0.25 * size;
          pin = CT; pinW = dragK;
        }
      }
      // 積分（兩個子步驟）
      var sub2 = 2, h = dt / sub2;
      for (var s = 0; s < sub2; s++) {
        for (i = 1; i <= NL; i++) {
          var p = n[i], o = pv[i], vx = (p.x - o.x) * 0.985, vy = (p.y - o.y) * 0.985, vz = (p.z - o.z) * 0.985;
          o.copy(p);
          p.x += vx; p.y += vy - 9.8 * h * h; p.z += vz;
        }
        for (var it = 0; it < 10; it++) {
          n[0].copy(CW);
          for (i = 0; i < NL; i++) {
            var a = n[i], b = n[i + 1];
            CD.subVectors(b, a);
            var d = CD.length();
            if (d < 1e-6) continue;
            var lo = sp * 0.55, diff = d > sp ? (d - sp) / d : d < lo ? (d - lo) / d : 0;
            if (!diff) continue;
            if (i === 0) b.addScaledVector(CD, -diff);
            else { a.addScaledVector(CD, diff * 0.5); b.addScaledVector(CD, -diff * 0.5); }
          }
          if (pin) n[NL].lerp(pin, pinW);
          // 地面與身體
          for (i = 1; i <= NL; i++) {
            p = n[i];
            if (p.y < floor) {
              p.y = floor; o = pv[i];
              o.x += (p.x - o.x) * 0.35; o.z += (p.z - o.z) * 0.35;               // 地面摩擦
            }
            if (pinW > 0.5 && i > NL - 3) continue;
            for (c = 0; c < COLLW.length; c++) {
              var C0 = COLLW[c][0], r = COLLW[c][1] + LK.r * size * 2;
              CD.subVectors(p, C0); var dd = CD.length();
              if (dd < r && dd > 1e-6) p.addScaledVector(CD, (r - dd) / dd);
            }
          }
        }
      }
      // 拉直：末端被扣住、距離超過鍊長
      var taut = 1;
      if (pin && pinW > 0.99) {
        var full = CW.distanceTo(n[NL]), L = NL * sp;
        if (full > L * 0.995) { taut = Math.min(full / L, 1.6); for (i = 1; i < NL; i++) n[i].lerpVectors(CW, n[NL], i / NL); }
      }
      // 飛行中：像蛇一樣扭
      var wig = pin && pinW > 0.99 ? Math.sin(PI * ch.ck) : 0;
      for (i = 0; i <= NL; i++) {
        var pp = ch.r[i].copy(n[i]);
        if (wig > 0.01 && i > 0 && i < NL) {
          CD.subVectors(n[NL], CW); CU.set(-CD.z, 0, CD.x).normalize(); if (CU.lengthSq() < 0.5) CU.set(1, 0, 0);
          var env = Math.sin(PI * i / NL);
          pp.addScaledVector(CU, Math.sin(i * 0.9 - m.t * 13 + j * 2) * 0.12 * size * wig * env);
          pp.y += Math.sin(i * 0.7 - m.t * 11 + j) * 0.06 * size * wig * env;
        }
      }
      chainBones(inst, B, ch, q, taut, size);
    }
  }
  function chainInit(inst, B, j, size, floor) {
    var g = inst.group, sp = PITCH * size, n = [], pv = [], r = [], CWl = kit.anchor(def, inst, j ? 'wristR' : 'wristL', new V3());
    var back = new V3(0, 0, -1).transformDirection(g.matrixWorld), out = new V3(j ? 1 : -1, 0, 0).transformDirection(g.matrixWorld);
    var p = CWl.clone();
    for (var i = 0; i <= NL; i++) {
      if (i > 0) {
        if (p.y - sp > floor) p.y -= sp;
        else { p.y = floor; p.addScaledVector(back, sp * 0.9).addScaledVector(out, sp * 0.35); }
      }
      n.push(p.clone()); pv.push(p.clone()); r.push(p.clone());
    }
    return { n: n, pv: pv, r: r, e0: new V3(), fly: false, ck: 0, x: new V3() };
  }
  /* 節點 → 鍊環骨頭：中心 = 相鄰兩節點的中點、長軸 = 兩節點的方向；偶數節躺平（環面水平）、奇數節立著 */
  function chainBones(inst, B, ch, q, taut, size) {
    var r = ch.r, prevX = ch.x;
    TM2.copy(GMI);
    for (var i = 0; i < NL; i++) {
      var bone = B['c' + q + i];
      CO.addVectors(r[i], r[i + 1]).multiplyScalar(0.5).applyMatrix4(TM2);
      CZ.subVectors(r[i + 1], r[i]).transformDirection(TM2);
      if (CZ.lengthSq() < 1e-10) CZ.set(0, 0, 1);
      // 橫向：盡量水平（環面躺平）；快要垂直時沿用上一節
      CX.crossVectors(YA, CZ);
      if (CX.lengthSq() < 0.09) { CX.copy(i ? prevX : XA); CX.addScaledVector(CZ, -CX.dot(CZ)); }
      if (i && CX.dot(prevX) < 0) CX.negate();
      CX.normalize(); prevX.copy(CX);
      CU.crossVectors(CZ, CX).normalize();
      CMT.makeBasis(CX, CU, CZ);
      bone.quaternion.setFromRotationMatrix(CMT);
      bone.position.copy(CO);
      if (taut > 1.001) bone.scale.set(1, 1, Math.min(taut, 1.6));
    }
  }
})();
