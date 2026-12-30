/* 雕塑怪的貼圖配方。
 *   size    貼圖邊長；normal = 法線圖邊長（只有大隻的有）
 *   rules   每個三角形屬於哪一組：v = 頂點、a = 頂點欄位（K aK、S aS、D aD、U aU、M aM）、bone(v) = 掛在哪根骨頭、t = 第幾個三角形、n = 總數
 *   scale   每一組的解析度倍率（臉大一點、看不到的背面小一點）
 *   flat    這一組是攤平的翅膀，左右、上下共用同一塊貼圖
 *   relief  沒有法線圖的：凹凸畫進顏色的強度
 *   spec    反光倍率（著色器運算式）
 *   set     烤之前先設定的參數；set2 = 噴火時的樣子（古龍的甲縫）；charge = 聚雷時的樣子（鷹嘴獸，哪裡有電光收進法線圖的藍色）
 *   thin    翼膜多透光（著色器運算式），跟自發光共用透明度那一格
 *   cutout  羽毛的缺口收進透明度
 *   glow    自發光收進顏色圖的透明度（1 = 不發光、0.4 = 最亮）
 *   fine    精細烘焙（fine.js，只有寶箱）：木箱的原圖放在 tools/matcap/source；分組由 fine.js 決定：0 木箱、1 看不到的、2 肉、3 牙齒、4 次要的、5 眼睛、6 木箱背後。ss = 每一格取樣幾 × 幾次 */
'use strict';
module.exports = {
  book: { size: 256, relief: 0.9, rules: 'a.K[v]>.5?1:0', scale: [1, 0.12] },
  fairy: { size: 256, relief: 0.8, rules: "a.K[v]>.5?1:/head/.test(bone(v))?2:0", scale: [1, 0.12, 1.3], glow: true },
  owl: { size: 512, relief: 0.8, rules: "/head/.test(bone(v))?1:0", scale: [1, 1.7], glow: true },
  chest: { size: 1024, normal: 1024, ss: 2, rules: '__mc.grp[t]', scale: [1.05, 0.08, 1, 1.45, 0.22, 4, 0.6], fine: { diff: 'treasure_chest_diff.webp', nor: 'treasure_chest_nor_gl.webp', arm: 'treasure_chest_arm.webp' } },
  giant: { size: 1024, normal: 512, rules: "a.K[v]>.5?1:/head|jaw/.test(bone(v))?2:0", scale: [1, 0.8, 1.6], glow: true },
  dragon: { size: 1024, normal: 512, rules: "a.K[v]<.5?0:/head|jaw/.test(bone(v))?2:1", scale: [1, 1, 1.9], flat: 0, glow: true, set: 'u.uGlow.value=1', set2: 'u.uGlow.value=2.1', spec: 'vK < 0.5 ? 0.0 : 1.0', thin: 'vK < 0.5 ? gThin : 0.0' },
  hydra: { size: 1024, normal: 512, rules: "a.S[v*4+3]>.5&&a.S[v*4+3]<2.5?1:0", scale: [1, 2], glow: true, copies: 'head' },
  hippogriff: { size: 1024, normal: 512, rules: "(function(p){return p===4?2:p===1||p===2||p===5?1:0;})(Math.round(a.S[v*4+3]))", scale: [1, 2.1, 0.3], spec: 'hpS', cutout: true, set: 'u.uFx.value.set(0,0,0,0)', charge: 'u.uFx.value.set(1,0,0,3.7)' }
};
