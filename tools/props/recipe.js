/* 大獎道具的貼圖配方：一個名字 = 一張貼圖（顏色＋法線），裡面可以放好幾個零件（js/propcap.js 的 '貼圖/零件'）。
 *   size    顏色圖邊長；normal = 法線圖邊長
 *   part    貼圖裡有哪些零件，後面是解析度倍率：數字，或「運算式 → 倍率」（n = 三角形的法線、c = 中心、w = 零件名字、a(名字, 分量) = 頂點欄位）
 *   mask    收進顏色圖透明度的東西（著色器運算式）：會透光的裂縫；手 = 被杖尖的光照到多少
 *   ao      這些零件互相擋光的陰影要算進去；skip = 會動的零件不擋別人、也不被擋
 *   occ     花紋自己的遮蔽（著色器運算式） */
'use strict';
const front = 'n[2]>.45?1:n[2]<-.45?.42:n[1]<-.6?.4:.72';
module.exports = {
  scaffold: { size: 1024, normal: 1024, part: { scaffold: `(/blade/.test(w)?1.25:/basket|lun/.test(w)?1.1:/^dk|^sk/.test(w)?.8:1)*(${front})` }, mask: 'sCrk', ao: /^(?!blade|lunUp|paW|pbW|basket)/ },
  slots: { size: 1024, normal: 1024, cost: 24, bend: .35, pad: 1, part: { slots: `(a('aU',3)>.5&&a('aU',3)<3.5&&a('aU',2)>.5?.25:1)*(n[2]>.45?1.15:n[2]<-.45?.3:n[1]<-.6?.35:.6)` }, mask: 'sCg', ao: /^(?!reel|rl|r[0-2]$)/ },
  wheel: { size: 1024, normal: 1024, part: { 'wheel/frame': front, 'wheel/wedge': `1.35*(${front})`, 'wheel/arch': front, 'wheel/brakeL': front, 'wheel/brakeR': front, 'wheel/hanger': `1.5*(${front})`, 'wheel/mount': `2*(${front})` } },
  dice: { size: 512, normal: 512, part: { 'dice/stone': 1, 'dice/gold': 1.25 } },
  hand: { size: 1024, normal: 1024, part: { hand: `[1.5,.9,1.5,.45,2,1.4,1.6][Math.round(a('aK',0))]` }, occ: 'vK.y', mask: 'clamp(dot(normalize(vRN), normalize(vec3(0.0, 0.0, -0.588) - vR)), 0.0, 1.0) * (0.45 + 0.55 * vK.y)' },
  vine: { size: 256, normal: 256, part: { 'vine/curl': 1, 'vine/tall': 1 }, mask: 'vM.z / 4.5' },
  rubble: { size: 256, normal: 256, part: { 'rubble/0': 1, 'rubble/1': 1 } }
};
