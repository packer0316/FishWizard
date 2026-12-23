/* 介面素材：從公司的魚機專案（TMDC_Zombie）把 HUD 與自動面板用到的圖拆出來，放進 assets/ui/。
 *
 *   node tools/ui_sprites.js [ZombieResource 的路徑] [DragonTycoon3Resource 的路徑]
 *
 * 那個專案的圖是打包成圖集的（.plist 記錄每張小圖的位置，有些還轉了 90 度），網頁的 CSS 不好直接用，
 * 所以這裡把需要的小圖各自存成一張 PNG（轉過的轉回來），並把點陣字型的字元表轉成 assets/ui/fonts.js。
 * 獎圈的框與光（ring_*）是 DragonTycoon3 的。
 * 只拆介面外框類的圖（按鈕、底板、金幣圖示、準星、數字）；怪物圖一律不用，我們的怪物頭像是自己的 3D 模型拍的。
 * 中文字型（DFT_Y7.TTC）是商用授權字型，沒有複製，介面上的中文用系統字型。 */
'use strict';
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SRC = process.argv[2] || 'D:/GIT_TMD/Git_1/TMDC_Zombie/ClientCocos/ZombieResource';
const EXP = path.join(SRC, 'DinosaurExport');
const EXP3 = path.join(process.argv[3] || 'D:/GIT_TMD/Git_1/DragonTycoon3/ClientCocos/DragonTycoon3Resource', 'DinosaurExport');
const OUT = path.join(__dirname, '..', 'assets', 'ui');

/* 圖集 → 要拆出來的小圖（[原名, 存檔名]；存檔名省略就用原名）；from = 圖集所在的專案（省略 = Zombie） */
const ATLAS = [
  { plist: 'plist/MainUI.plist', png: 'plist/MainUI.png', frames: [
    ['Zombie_btn_02', 'btn_side'], ['Zombie_font_11', 'icon_lock'], ['Zombie_font_10', 'icon_auto'],
    ['BetMinus', 'bet_minus'], ['BetMinus_On', 'bet_minus_on'], ['BetMinus_Off', 'bet_minus_off'],
    ['BetPlus', 'bet_plus'], ['BetPlus_On', 'bet_plus_on'], ['BetPlus_Off', 'bet_plus_off'],
    ['Block_5', 'plate_pill'], ['EmptySeat_font', 'seat_wait'], ['Lightning_Purple', 'btn_spread'], ['Block_6', 'plate_cost']] },
  { plist: 'plist/common.plist', png: 'plist/common.png', frames: [
    ['SlipBoard', 'plate_room'], ['SlipBoard_common', 'plate_bar'], ['d_coin_min', 'coin'],
    ['aim_img', 'aim_ring'], ['aim_img1', 'aim_arrow'], ['DinosaurComing_bg', 'banner_bg'],
    ['d_SystemBtn_Book', 'icon_help'], ['d_SettingBtn', 'btn_page']] },                  // 說明頁：左側的說明鈕圖示、翻頁鈕
  { plist: 'plist/BetList.plist', png: 'plist/BetList.png', frames: [['Btn_MAXBET', 'plate_bet']] },
  { plist: 'plist/Reward_common_Zombie.plist', png: 'plist/Reward_common_Zombie.png', frames: [['Zombie_reward_img_03', 'coin_pile']] },
  { plist: 'ZombieCreator/AutoPlay/img/AutoPlay.plist', png: 'ZombieCreator/AutoPlay/img/AutoPlay.png', frames: [
    ['Auto_button_01', 'ap_check_on'], ['Auto_button_02', 'ap_check_off'],
    ['btn_buy_1', 'ap_btn'], ['btn_buy_2', 'ap_btn_down'], ['btn_buy_3', 'ap_btn_off'],
    ['btn_close', 'ap_close'], ['btn_spinner_add', 'ap_plus'], ['btn_spinner_minus', 'ap_minus'],
    ['EmptySeat_3_2', 'ap_selected'], ['fishName_boder', 'ap_name'], ['Options_box_empty_1', 'ap_box'], ['Quantity_bottom', 'ap_qty']] },
  { from: EXP3, plist: 'plist/Reward_common.plist', png: 'plist/Reward_common.png', frames: [        // 座位上方的獎圈（js/wincircle.js）
    ['Reward_Small', 'ring_small'], ['Reward_Middle', 'ring_middle'], ['Reward_Big01', 'ring_big'], ['Reward_Big02', 'ring_wing'],
    ['ui_HQimg_23_2', 'ring_light']] }
];
/* 逐格動畫：把連號的小圖橫排成一條（CSS 用 steps() 播放）。[圖集, 小圖名稱的前綴, 格數, 存檔名] */
const STRIPS = [['plist/Lightning_UI_vfx', 'lighting_circle', 9, 'fx_spread_ring']];   // 擴散彈按鈕啟用時繞著圖示擴開的電環
/* 橫向拉寬的底板：左右兩段照原樣、只拉中間。[圖集, 小圖名稱, 左段寬, 右段寬, 拉成多寬, 存檔名]
 * 座位面板照 Zombie 的 SeatInfo.csb：PlayerBg 226 寬，扣掉原圖左右各 15 的透明邊 = 196 */
const WIDEN = [['plist/MainUI', 'MainIcon_01', 68, 19, 196, 'plate_seat']];
/* 整張直接複製的圖 */
const COPY = [['ZombieCreator/AutoPlay/img/Windows_bottom_1.png', 'ap_window.png']];
/* 點陣字型（.fnt 文字格式 + 一張圖）：[名稱, .fnt 路徑] */
const FONTS = [
  ['hud', 'fonts/Zombie_FNT_02.fnt'],            // 白字黑邊：金幣、押注、剩餘光彈數
  ['win', 'fonts/Zombie_FNTReward_01.fnt'],      // 金色筆刷字：贏分飄字、表演的累計倍率
  ['big', 'fonts/FNT_BossWIN.fnt'],              // 大號金色筆刷字：大獎金額
  ['num', 'ZombieCreator/AutoPlay/Fnt/Challenge_Num.fnt']   // 自動面板的順序編號
];

/* 點陣字型染色：[新名稱, 來源字型, 顏色]（跟 Cocos 的 setColor 一樣是相乘：白字變色、黑邊不變） */
const TINTS = [['gold', 'hud', [254, 178, 0]]];   // 座位面板的財產（SeatInfo.csb 的 GoldNum）

function frames(plistFile) {
  const s = fs.readFileSync(plistFile, 'utf8'), out = {};
  const re = /<key>(?:[^<]*\/)?([^<\/]+)\.(?:png|jpg)<\/key>\s*<dict>([\s\S]*?)<\/dict>/g;   // 有些圖集的名稱帶路徑，只取檔名
  let m;
  while ((m = re.exec(s))) {
    const fr = /<key>(?:frame|textureRect)<\/key>\s*<string>\{\{(-?\d+),\s*(-?\d+)\},\s*\{(-?\d+),\s*(-?\d+)\}\}<\/string>/.exec(m[2]);
    const rot = /<key>(?:rotated|textureRotated)<\/key>\s*<(true|false)\s*\/>/.exec(m[2]);
    if (fr) out[m[1]] = { x: +fr[1], y: +fr[2], w: +fr[3], h: +fr[4], rot: !!rot && rot[1] === 'true' };
  }
  return out;
}

(async function () {
  fs.mkdirSync(OUT, { recursive: true });
  for (const a of ATLAS) {
    const F = frames(path.join(a.from || EXP, a.plist)), png = path.join(a.from || EXP, a.png);
    for (const [name, as] of a.frames) {
      const f = F[name];
      if (!f) throw new Error('圖集裡找不到 ' + name + '（' + a.plist + '）');
      // 轉過 90 度的圖在圖集裡佔的是 高 x 寬；拆出來後逆時針轉回去
      let img = sharp(png).extract({ left: f.x, top: f.y, width: f.rot ? f.h : f.w, height: f.rot ? f.w : f.h });
      if (f.rot) img = sharp(await img.png().toBuffer()).rotate(-90);
      await img.png().toFile(path.join(OUT, (as || name) + '.png'));
      console.log((as || name).padEnd(16), f.w + 'x' + f.h, f.rot ? '(rotated)' : '');
    }
  }
  for (const [atlas, prefix, n, as] of STRIPS) {
    const F = frames(path.join(EXP, atlas + '.plist')), png = path.join(EXP, atlas + '.png'), cells = [];
    let w = 0, h = 0;
    for (let i = 1; i <= n; i++) {
      const f = F[prefix + i];
      if (!f) throw new Error('圖集裡找不到 ' + prefix + i + '（' + atlas + '）');
      let img = sharp(png).extract({ left: f.x, top: f.y, width: f.rot ? f.h : f.w, height: f.rot ? f.w : f.h });
      if (f.rot) img = sharp(await img.png().toBuffer()).rotate(-90);
      cells.push({ input: await img.png().toBuffer(), left: w, top: 0 });
      w += f.w; h = Math.max(h, f.h);
    }
    await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(cells).png().toFile(path.join(OUT, as + '.png'));
    console.log(as.padEnd(16), w + 'x' + h, '(' + n + ' frames)');
  }
  for (const [atlas, name, l, r, to, as] of WIDEN) {
    const f = frames(path.join(EXP, atlas + '.plist'))[name];
    if (!f) throw new Error('圖集裡找不到 ' + name + '（' + atlas + '）');
    let img = sharp(path.join(EXP, atlas + '.png')).extract({ left: f.x, top: f.y, width: f.rot ? f.h : f.w, height: f.rot ? f.w : f.h });
    if (f.rot) img = sharp(await img.png().toBuffer()).rotate(-90);
    const src = await img.png().toBuffer(), cut = (x, w) => sharp(src).extract({ left: x, top: 0, width: w, height: f.h });
    await sharp({ create: { width: to, height: f.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([
      { input: await cut(0, l).png().toBuffer(), left: 0, top: 0 },
      { input: await cut(l, f.w - l - r).resize(to - l - r, f.h, { fit: 'fill', kernel: 'linear' }).png().toBuffer(), left: l, top: 0 },
      { input: await cut(f.w - r, r).png().toBuffer(), left: to - r, top: 0 }
    ]).png().toFile(path.join(OUT, as + '.png'));
    console.log(as.padEnd(16), to + 'x' + f.h, '(widened)');
  }
  for (const [from, to] of COPY) fs.copyFileSync(path.join(EXP, from), path.join(OUT, to));

  // 點陣字型：字元表 → fonts.js；top / bot = 數字的上下緣（排版時用來垂直置中）
  const BMF = {};
  for (const [name, fnt] of FONTS) {
    const file = path.join(EXP, fnt), txt = fs.readFileSync(file, 'utf8');
    const page = /page id=0 file="([^"]+)"/.exec(txt)[1];
    const num = (line, key) => { const m = new RegExp('\\b' + key + '=(-?[\\d.]+)').exec(line); return m ? parseFloat(m[1]) : 0; };
    const ch = {};
    let top = 1e9, bot = -1e9;
    txt.split(/\r?\n/).forEach(function (line) {
      if (!/^char id=/.test(line)) return;
      const id = num(line, 'id'), c = [num(line, 'x'), num(line, 'y'), num(line, 'width'), num(line, 'height'), num(line, 'xoffset'), num(line, 'yoffset'), num(line, 'xadvance')];
      ch[id] = c;
      if (id >= 48 && id <= 57) { top = Math.min(top, c[5]); bot = Math.max(bot, c[5] + c[3]); }
    });
    const to = 'font_' + name + '.png';
    fs.copyFileSync(path.join(path.dirname(file), page), path.join(OUT, to));
    const meta = await sharp(path.join(OUT, to)).metadata();
    BMF[name] = { img: 'assets/ui/' + to, w: meta.width, h: meta.height, top: top, bot: bot, ch: ch };
    console.log('font ' + name.padEnd(5), page, Object.keys(ch).length + ' chars', 'digits y ' + top + '..' + bot);
  }
  for (const [name, from, rgb] of TINTS) {
    const { data, info } = await sharp(path.join(OUT, 'font_' + from + '.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * rgb[c] / 255);
    await sharp(data, { raw: info }).png().toFile(path.join(OUT, 'font_' + name + '.png'));
    BMF[name] = Object.assign({}, BMF[from], { img: 'assets/ui/font_' + name + '.png' });
    console.log('font ' + name.padEnd(5), '(' + from + ' tinted)');
  }
  fs.writeFileSync(path.join(OUT, 'fonts.js'),
    '/* 自動產生（tools/ui_sprites.js）：點陣字型的字元表。ch[字元碼] = [x, y, 寬, 高, x 偏移, y 偏移, 前進寬度] */\n' +
    'window.SG_BMF = ' + JSON.stringify(BMF) + ';\n');
  console.log('done →', OUT);
})().catch(function (e) { console.error(e); process.exit(1); });
