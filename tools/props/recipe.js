/* 大獎道具的貼圖配方：一個名字 = 一張貼圖（顏色＋法線），裡面可以放好幾個零件（js/propcap.js 的 '貼圖/零件'）。
 *   size    顏色圖邊長；normal = 法線圖邊長
 *   part    貼圖裡有哪些零件，後面是解析度倍率：數字，或「運算式 → 倍率」（n = 三角形的法線、c = 中心、w = 零件名字、a(名字, 分量) = 頂點欄位）
 *   mask    收進顏色圖透明度的東西（著色器運算式）：會透光的裂縫；手 = 被杖尖的光照到多少
 *   ao      這些零件互相擋光的陰影要算進去；skip = 會動的零件不擋別人、也不被擋
 *   occ     花紋自己的遮蔽（著色器運算式）
 *   direct  貼圖座標由道具自己的算式決定（js/propcap.js 的 o.uv），不用攤平 */
'use strict';
const front = 'n[2]>.45?1:n[2]<-.45?.42:n[1]<-.6?.4:.72';
module.exports = {
  scaffold: { size: 1024, normal: 1024, part: { scaffold: `(/blade/.test(w)?1.25:/basket|lun/.test(w)?1.1:/^dk|^sk/.test(w)?.8:1)*(${front})` }, mask: 'sCrk', ao: /^(?!blade|lunUp|paW|pbW|basket)/ },
  slots: { size: 1024, normal: 1024, cost: 24, bend: .35, pad: 1, part: { slots: `(a('aU',3)>.5&&a('aU',3)<3.5&&a('aU',2)>.5?.25:1)*(n[2]>.45?1.15:n[2]<-.45?.3:n[1]<-.6?.35:.6)` }, mask: 'sCg', ao: /^(?!reel|rl|r[0-2]$)/ },
  wheel: { size: 1024, normal: 1024, part: { 'wheel/frame': front, 'wheel/wedge': `1.35*(${front})`, 'wheel/arch': front, 'wheel/brakeL': front, 'wheel/brakeR': front, 'wheel/hanger': `1.5*(${front})`, 'wheel/mount': `2*(${front})` } },
  hand: { size: 1024, normal: 1024, part: { hand: `[1.5,.9,1.5,.45,2,1.4,1.6][Math.round(a('aK',0))]` }, occ: 'vK.y', mask: 'clamp(dot(normalize(vRN), normalize(vec3(0.0, 0.0, -0.588) - vR)), 0.0, 1.0) * (0.45 + 0.55 * vK.y)' },
  // 小丑大獎「紅心豪賭」（js/darts.js）：透明度記遮蔽（飛鏢記霓虹邊）。鏢靶的發光面會動，留在著色器裡
  dartboard: { size: 1024, normal: 512, part: { dartboard: `[1,1,1,.4,.45,1,1.4,1,.6,1,.05][Math.round(a('aK',0))]*(n[2]>.4?1:n[2]<-.4?.05:c[2]<-.16?.25:.6)` }, occ: '1.0', mask: '0.2 + 0.8 * gO' },
  darthand: { size: 1024, normal: 512, part: { darthand: `[1.6,.85,1.5,.3,1,2.6][Math.round(a('aK',0))]` }, occ: '1.0', mask: '0.2 + 0.8 * gO' },
  dartkit: { size: 1024, normal: 512, direct: true, part: { 'dartkit/dart': 1, 'dartkit/bag': 1 }, occ: '1.0', mask: '0.2 + 0.8 * (gK < 0.0 ? gO : gK)' },
  vine: { size: 256, normal: 256, part: { 'vine/curl': 1, 'vine/tall': 1 }, mask: 'vM.z / 4.5' },
  rubble: { size: 256, normal: 256, part: { 'rubble/0': 1, 'rubble/1': 1 } }
};
