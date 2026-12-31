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
/* 胖小丑另外用到：roughA = 粗糙度記在顏色圖的透明度（js/matcap.js 的 MC_LIVE）；occ = 遮蔽要多深；bend = 攤平時多在意轉彎（越小塊數越少） */
'use strict';
module.exports = {
  book: { size: 256, relief: 0.9, rules: 'a.K[v]>.5?1:0', scale: [1, 0.12] },
  fairy: { size: 256, relief: 0.8, rules: "a.K[v]>.5?1:/head/.test(bone(v))?2:0", scale: [1, 0.12, 1.3], glow: true },
  owl: { size: 512, relief: 0.8, rules: "/head/.test(bone(v))?1:0", scale: [1, 1.7], glow: true },
  chest: { size: 1024, normal: 1024, ss: 2, rules: '__mc.grp[t]', scale: [1.05, 0.08, 1, 1.45, 0.22, 4, 0.6], fine: { diff: 'treasure_chest_diff.webp', nor: 'treasure_chest_nor_gl.webp', arm: 'treasure_chest_arm.webp' } },
  giant: { size: 1024, normal: 512, rules: "a.K[v]>.5?1:/head|jaw/.test(bone(v))?2:0", scale: [1, 0.8, 1.6], glow: true },
  dragon: { size: 1152, normal: 576, rules: "a.K[v]<.5?0:a.S[v*4]<-5?3:/head|jaw/.test(bone(v))?2:1", scale: [1, 1, 1.9, 1.7], flat: 0, glow: true, set: 'u.uGlow.value=1', set2: 'u.uGlow.value=2.1', spec: 'vK < 0.5 ? 0.0 : 1.0', thin: 'vK < 0.5 ? gThin : 0.0' },
  hydra: { size: 1024, normal: 512, rules: "a.S[v*4+3]>.5&&a.S[v*4+3]<2.5?1:0", scale: [1, 2], glow: true, copies: 'head' },
  // 胖小丑：0 衣服兩側、1 臉、2 即時算的（頭髮、眼球）、3 手套、4 背心正面的鏢靶、5 背後與看不太到的、6 荷葉邊、7 帽子撲克牌鈕釦與腰上的皮袋、8 帽子與皮袋上的小飛鏢（會拍特寫）
  clown: { size: 2048, relief: 1.1, rules: "(function(p,x,y,z,arm,k){return p===16?8:p===17&&k>.5&&k<1.5?7:p===8||p===5?2:p===3||p===4||p===7?(p===3&&z<-.03?5:1):p===9?3:p===11?6:p===13||p===12||p===15||p===16?7:p===0&&z>.2&&Math.hypot(x,y-.985)<.40?4:p===0&&z<-.06&&arm<.5||p===17||p===10?5:0;})(Math.round(a.S[v*4+3]),a.P[v*3],a.P[v*3+1],a.P[v*3+2],a.U[v*4],a.S[v*4+2])", scale: [1.3, 3.5, 0.03, 2, 1.9, 0.55, 0.8, 1.3, 4], spec: 'hpS', roughA: true, occ: 'mix(1.0, gAO, 0.3)', bend: 0.3 },
  // 鷹嘴獸：0 身體、1 頭與下喙（拉近看）、2 鍊子珠子、3 飛羽（深色、沒什麼花紋）、4 冠羽與脖子的披羽、5 腳與裝備
  hippogriff: { size: 1536, normal: 768, pad: 4, rules: "(function(p,k){return p===4||p===11&&k>6.5||p===12&&k>3.5?2:p===1||p===2||p===5?1:p===6?(k<2.5?3:k>3.5?4:0):p===0||p===8?0:5;})(Math.round(a.S[v*4+3]),a.U[v*4])", scale: [0.95, 3.4, 0.3, 0.8, 1.25, 0.75], spec: 'hpS', cutout: true, set: 'u.uFx.value.set(0,0,0,0)', charge: 'u.uFx.value.set(1,0,0,3.7)' }
};
