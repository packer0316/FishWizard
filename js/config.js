/* 星輝魔法學院 — 全域設定
 * 3D 世界：y 向上、地面 y = 0、+z 朝向鏡頭，單位約等於公尺（巫師學生身高約 1.65）。
 * 場景：月夜下的城堡中庭。石板廣場中央嵌著魔法陣，兩側是哥德式迴廊，盡頭是城堡大門與塔樓。
 * 玩家是站在廣場近端露台上的巫師學生（背對鏡頭），用魔杖施放光彈攻擊在廣場上走動、飛行的魔法生物。
 * 2D 介面（HUD、贏分飄字、鎖定準星）使用 1280x720 邏輯像素。
 *
 * 版權說明：所有名稱、角色、校名、校徽、配色都是原創，或取自公有領域的民間傳說（布朗尼、樹人、巨人、妖精…），
 * 不使用任何既有作品的名稱、角色或設計。 */
(function () {
  'use strict';

  // 守財奴的尺寸、步距與處刑台共用倍率，模型檔保留製作時的比例。
  var MISER_SCALE = 1.30;
  // 平常走在場上再放大幾倍。處刑台、牌、機位不跟著變：表演開始後，倒地與拖行途中慢慢縮回配處刑台的體型（shows.js 的 msSample）
  var MISER_FIELD = 1.38;
  var SG = window.SG = {
    MISER_SCALE: MISER_SCALE,
    MISER_FIELD: MISER_FIELD,
    W: 1280,
    H: 720,
    qs: new URLSearchParams(location.search),

    CFG: {
      rtp: 0.965,                      // 擊殺機率 = rtp / 倍率
      bets: [10, 20, 50, 100, 200, 500, 1000],
      betIndex: 3,
      startBalance: 100000,
      refill: 50000,                   // 體驗幣不足時自動補充
      scoreK: 10,                      // 排行榜積分 = 贏得的金幣 × scoreK（platform.js）
      renderW: 1920,                   // 預設渲染解析度（寬，16:9 → FHD 1920×1080）：畫面框較小時先用 FHD 算好再縮小顯示；螢幕更大就用原生解析度
      renderMinW: 1280,                // 效能不足自動降畫質時的下限（HD 1280×720）
      mobileW: 1600,                   // 手機、平板的渲染解析度：固定 1600×900，掉幀、直拿、畫面框變小都不降。手機螢幕的點很密，1280 放大上去看得出糊
      mobileSharp: 1.0,                // 手機的銳利化強度（0 = 不做；網址加 ?sharp=0 可以對照）
      bloodDrops: false,               // 3D 血珠（js/blood.js：古樹人、樹精用高藤刺穿怪物時噴的血、往下滴的血、地上的血攤）。先關掉省效能；網址 ?blood=1 可以臨時打開
      warp: 'hole',                    // 換場的轉場：'hole' 黑洞（js/warp.js）、'rift' 裂縫（js/rift.js）。開發面板可以臨時換；網址 ?warp=rift 可以蓋過它
      devTools: true,                  // 右上角的「開發」鈕（devpanel.js：出獎模式、召喚怪物）。要對玩家隱藏就改成 false（網址加 ?dev=1 仍可叫出來）
      ban: ['treant'],                 // 開遊戲時預設不生的怪物（種類的 key，這裡是古樹人）。開發面板的「禁生特定怪物」勾回來就會生，之後以那份清單為準；網址 ?only= 不受影響
      forceWin: true,                  // 出獎模式開遊戲時的預設值（每一發都擊殺，積分照常算）。網址 ?win=0 / ?win=1 可以蓋過它
      fireInterval: 0.16,
      boltSpeed: 24,                   // 光彈速度（公尺／秒）
      boltRadius: 0.22,
      maxBounce: 2,                    // 光彈碰到廣場兩側的魔法屏障可以反彈的次數
      homingTurn: 7.5,                 // 鎖定模式：光彈每秒最多轉向的弧度（會畫出一道追蹤的弧線）
      maxBolts: 24,
      /* 擴散彈（玩家的第二種攻擊；費用、發射間隔、連鎖的節奏照公司魚機專案的「進化脈衝炮」）：
       * 先在杖尖集氣 charge 秒再射出一顆魔彈，兩發之間隔 interval 秒；每發費用 = 押注 × cost。
       * 命中後電弧連到半徑 range 公尺內最近的 count 隻，依距離在 0～delay 秒後抵達，電弧留在場上 arc 秒。
       * 費用平分給所有被打到的怪物、各自開獎，所以期望報酬仍然是 rtp × 費用 */
      spread: { cost: 12, interval: 0.4, charge: 0.26, speed: 28.8, radius: 0.32, count: 3, range: 5, delay: 0.3, arc: 0.45 },
      /* 巫師學生站在廣場近端的石造露台上（y = 露台高度），居高臨下施法；yawMax = 可轉身的角度；
       * aimHeight = 光彈降到這個高度後改為貼地平飛 */
      wizard: { x: 0, y: 2.75, z: 9.9, yawMax: 1.25, aimHeight: 1.1 },
      /* 左、中、右三個座位（js/seats.js）：px = 面板中心的畫面 x；x = 主角站的位置，剛好對齊面板；
       * ring = 獎圈中心的畫面 x，兩側往內收，不蓋到旁邊的按鈕 */
      seats: { px: [208, 640, 1072], x: [-2.81, 0, 2.81], ring: [280, 640, 1000] },
      /* 場上最多 max 隻（倒下、還沒化成灰的也算），有怪物死亡或走出場外才補。
       * 常駐 boss 隻 BOSS、elite 隻特殊怪物（種類看 TYPES 的 band）：少一隻就從同組裡還沒上場的抽一種走進來。
       * 其餘的位子給小怪，每種幾隻看 TYPES 的 target，加起來剛好是 max - boss - elite */
      field: { max: 30, boss: 2, elite: 2 },
      world: { zFar: -15, zNear: 3.0, edgeZ: -21 },   // 怪物活動的縱深範圍、光彈飛過 edgeZ 就消失
      barrier: 0.6,                                   // 屏障在畫面可見寬度之外多遠
      /* 雕塑網格的粗細倍率：各生物檔案裡寫的 cell 是「近看展示」的精度，遊戲鏡頭離得遠，
       * 放粗 1.35 倍後畫面看不出差別，三角面與載入時間都少掉將近一半。網址加 ?lod=1 可以看原始精度 */
      meshLod: 1.35,
      /* 怪物的角色光：只打在怪物身上，環境與背景不受影響（夜景的明暗不變）。電影拍夜戲的做法：
       * 場景照月光與火光，演員另外補光，看得清臉與身上原本的顏色。
       *   key = 主光（rgb, 強度）：從鏡頭左上前方打過來，接近白光、只帶一點月光的冷（太藍會把怪物原本的暖色洗成灰），跟背後的月光同一側，明暗方向一致
       *   dir = 主光方向（鏡頭座標：x 右、y 上、z 朝鏡頭；跟著鏡頭走，電影運鏡時怪物的正面一樣有光）
       *   spec = 主光的高光留幾成：全留的話深色的鱗片、皮毛會被一層灰白的反光蓋住，看不出原本的顏色
       *   amb = 補光（rgb, 強度）：中性、沒有方向，讓背光面的顏色看得出來，但不要把暗部洗平
       * 這裡是預設值；場景的火盆、吊燈照不到怪物，各場景另外給牠們的主光、補光與正面補光（呼叫 env.bakeLamps 的地方）。
       * 網址加 ?char=0 關掉角色光比較 */
      charLight: { key: [0.95, 0.97, 1.0, 1.1], dir: [-0.45, 0.55, 0.7], spec: 0.5, amb: [1.0, 1.0, 1.0, 0.3] }
    },

    /* 怪物種類（遊戲數值）。外形、動畫、特殊表演在 js/creatures/<key>.js
     * odds   : 平均倍率（特殊種類的實際倍率在開獎時抽出，平均值不變）
     * size   : 整體縮放。模型本身是實際公尺尺寸；小型生物在場上放大，否則在畫面上只有十幾個像素、無法瞄準
     * speed  : 前進速度（公尺／秒）
     * fly    : 飛行高度範圍；null = 走在地上
     * band   : 'boss' / 'elite' = 常駐的那兩組（數量在 CFG.field），每種最多一隻；沒寫 = 小怪
     * target : 小怪在場上維持幾隻；cd = 補下一隻的冷卻；group = 成群出現的數量範圍
     * tier   : 0 小 1 中 2 大 3 魔王（決定爆開的規模、金幣數、是否顯示大獎橫幅） */
    TYPES: [
      { key: 'book', name: '咒語飛書', odds: 2, size: 2.3, speed: 1.9, fly: [1.3, 2.6], target: 6, group: [3, 3], tier: 0, ui: '#c9a36a' },
      { key: 'fairy', name: '林地妖精', odds: 3, size: 2.2, speed: 1.6, fly: [0.9, 2.4], target: 4, group: [2, 2], tier: 0, ui: '#9cffc8' },
      { key: 'owl', name: '灰林鴞', odds: 5, size: 2.5, speed: 2.1, fly: [2.2, 3.6], target: 3, tier: 0, ui: '#d8c2a0' },
      { key: 'pumpkin', name: '南瓜小怪', odds: 5, size: 1.25, speed: 1.85, fly: null, target: 2, tier: 0, ui: '#ff983f' },
      { key: 'brownie', name: '布朗尼家精', odds: 8, size: 1.92, speed: 1.15, fly: null, target: 2, tier: 1, ui: '#e0a060' },
      { key: 'snowling', name: '小雪怪', odds: 8, size: 1.92, speed: 1.15, fly: null, target: 4, group: [4, 4], tier: 1, ui: '#b9e5f4' },
      { key: 'gargoyle', name: '石像鬼', odds: 12, size: 1.3, speed: 1.5, fly: [1.7, 3.3], target: 2, tier: 1, ui: '#a9b4c4' },
      { key: 'wraith', name: '黑袍幽魂', odds: 15, size: 1.625, speed: 0.95, fly: [0.35, 0.8], target: 2, tier: 1, ui: '#7fd8ff', special: true },
      { key: 'chest', name: '貪婪寶箱', odds: 15, size: 2.125, speed: 0.9, fly: null, target: 1, cd: 9, tier: 1, ui: '#ffc94a', special: true },
      { key: 'cockatrice', name: '雞蛇', odds: 20, size: 1.5, speed: 1.0, fly: null, band: 'elite', tier: 2, ui: '#c8e06a', special: true },
      { key: 'treant', name: '古樹人', odds: 25, size: 1.18, speed: 0.62, fly: null, band: 'elite', tier: 2, ui: '#9bd46a', special: true },
      { key: 'dryad', name: '樹精', odds: 25, size: 1.18, speed: 0.62, fly: null, band: 'elite', tier: 2, ui: '#c0eb69', special: true },
      { key: 'werewolf', name: '月夜狼人', odds: 30, size: 1.625, speed: 1.0, fly: null, band: 'elite', tier: 2, ui: '#b9c6e8', special: true },
      { key: 'giant', name: '山丘巨人', odds: 40, size: 1.0, speed: 0.55, fly: null, band: 'elite', tier: 2, ui: '#e8b48a', special: true },
      { key: 'miser', name: '鐵鍊守財奴', odds: 60, size: 1.75 * MISER_SCALE * MISER_FIELD, speed: 0.7, fly: null, band: 'boss', tier: 2, ui: '#e0a84a', special: true },
      { key: 'dragon', name: '古龍', odds: 100, size: 1.12, speed: 0.75, fly: null, band: 'boss', tier: 3, ui: '#ff7a3a', special: true },
      { key: 'hydra', name: '九頭蛇', odds: 200, size: 1.28, speed: 0.6, fly: null, band: 'boss', tier: 3, ui: '#62e0a4', special: true },
      { key: 'hippogriff', name: '鷹嘴獸', odds: 150, size: 1.944, speed: 0.95, fly: null, band: 'boss', tier: 3, ui: '#c9d6ea', special: true },
      { key: 'clown', name: '狂歡胖小丑', odds: 120, size: 2.925, speed: 0.7, fly: null, band: 'boss', tier: 3, ui: '#ff8a5c', special: true }
    ],

    CREATURES: {}            // key → 外形與動畫（js/creatures/*.js 註冊）
  };

  /* ---------- 相機：從巫師背後的高處往前俯視約 24 度，近大遠小，城堡與夜空都在畫面裡 ---------- */
  var cam = SG.cam = new THREE.PerspectiveCamera(40, SG.W / SG.H, 0.5, 600);
  cam.home = { pos: new THREE.Vector3(0, 6.9, 15.8), target: new THREE.Vector3(0, 1.6, -10.0) };
  if (/[?&]cam=close/.test(location.search)) { cam.home.pos.set(0, 3.2, 7.5); cam.home.target.set(0, 1.4, -1); }
  if (/[?&]cam=low/.test(location.search)) { cam.home.pos.set(0, 2.2, 11.5); cam.home.target.set(0, 2.0, -4); }
  cam.fxPos = new THREE.Vector3();          // 表演推拉鏡頭的偏移
  cam.fxTarget = new THREE.Vector3();
  cam.sway = new THREE.Vector2();
  // 表演的電影鏡頭：pos / target / fov 是表演指定的機位，w = 交給表演掌鏡的比例（0 = 平常視角、1 = 完全由表演掌鏡）
  cam.shot = { w: 0, pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40, roll: 0 };     // roll = 鏡頭側傾（弧度）
  // 平常視角（不含電影鏡頭）：場地邊界這類「依畫面算」的東西用它，鏡頭飛去拍特寫時怪物的活動範圍才不會跟著變
  cam.base = new THREE.PerspectiveCamera(40, SG.W / SG.H, 0.5, 600);
  var TG = new THREE.Vector3(), FOV0 = cam.fov;
  cam.apply = function () {
    var B = cam.base, w = cam.shot.w;
    B.position.copy(cam.home.pos).add(cam.fxPos);
    TG.copy(cam.home.target).add(cam.fxTarget);
    B.lookAt(TG); B.updateMatrixWorld();
    cam.position.copy(B.position);
    if (w > 0) { w = w * w * (3 - 2 * w); cam.position.lerp(cam.shot.pos, w); TG.lerp(cam.shot.target, w); }
    var k = 1 - 0.7 * w;                   // 震動：拍特寫時縮小（同樣的位移，鏡頭越近畫面晃得越兇）
    cam.position.x += cam.sway.x * k; cam.position.y += cam.sway.y * k;
    var f = FOV0 + (cam.shot.fov - FOV0) * w;
    if (Math.abs(f - cam.fov) > 1e-4) { cam.fov = f; cam.updateProjectionMatrix(); }
    cam.lookAt(TG);
    if (w > 0 && cam.shot.roll) cam.rotateZ(cam.shot.roll * w);
    cam.updateMatrixWorld();
  };
  cam.apply();

  /* 世界座標 → 邏輯螢幕座標。out = [x, y, 每公尺的像素] */
  var PV = new THREE.Vector3();
  cam.project2 = function (x, y, z, out) {
    PV.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    var zv = -PV.z;
    PV.applyMatrix4(cam.projectionMatrix);
    out[0] = (PV.x * 0.5 + 0.5) * SG.W;
    out[1] = (0.5 - PV.y * 0.5) * SG.H;
    out[2] = cam.projectionMatrix.elements[5] / Math.max(zv, 0.01) * SG.H * 0.5;
    out[3] = zv;
    return out;
  };
  /* 邏輯螢幕座標 → 從相機出發的世界射線方向 */
  cam.ray = function (sx, sy, out) {
    PV.set(sx / SG.W * 2 - 1, 1 - sy / SG.H * 2, 0.5).unproject(cam);
    out.copy(PV).sub(cam.position).normalize();
    return out;
  };
  /* 指定深度 z、離地高度 y 的位置，畫面可見的半寬：畫面左緣是一個通過鏡頭的平面，
   * 用左上、左下兩條射線求出它的法線，再解出平面上 (x, y, z) 的 x。以鏡頭基準位置計算（不受表演推拉影響） */
  var RA = new THREE.Vector3(), RB = new THREE.Vector3(), RN = new THREE.Vector3();
  function baseRay(sx, sy, out) { PV.set(sx / SG.W * 2 - 1, 1 - sy / SG.H * 2, 0.5).unproject(cam.base); return out.copy(PV).sub(cam.base.position).normalize(); }
  cam.halfWidthAt = function (z, y) {
    y = y || 0;
    baseRay(0, 0, RA); baseRay(0, SG.H, RB);
    RN.crossVectors(RA, RB);
    var C = cam.home.pos;
    return Math.abs(C.x - (RN.y * (y - C.y) + RN.z * (z - C.z)) / RN.x);
  };

  /* 可重現的亂數 */
  SG.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  SG.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  SG.lerp = function (a, b, t) { return a + (b - a) * t; };
  SG.smooth = function (a, b, x) { x = SG.clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  SG.TAU = Math.PI * 2;
  /* 十六進位顏色 → 線性空間 [r, g, b] */
  SG.lin = function (h) {
    var c = new THREE.Color(h);
    c.convertSRGBToLinear();
    return [c.r, c.g, c.b];
  };
})();
