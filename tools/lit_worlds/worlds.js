/* 每個場景的烘焙設定。
 * source：原始模型（tools/lit_worlds/source）；out：遊戲用的檔案（assets/worlds）；keep：原始模型裡遊戲還要用的節點（天空的遠景圖）
 * pages：兩張圖（建築、地面）的大小，預設 1536×1536、1536×1024（2026-12-30 為了手機記憶體縮小，每個場景 28 → 15 MB）；good：平常視角一個像素至少幾格，夠了就把剩下的留給運鏡
 * wide：算「運鏡看不看得到」時視角放寬幾度，兩個鏡位之間的角度才不會缺角
 * fixed：這些網格整個照平常視角算反光。會反光、又有一部分在平常畫面外的東西要設，不然運鏡時畫面邊緣會有一條明暗接縫
 * home：平常視角一個像素（1600 寬）最多給幾格貼圖；show：運鏡時一個像素給幾格；cap：每公尺最多幾格；recv(位置, 法線)：這一面要不要接影子 */
/* 哪些面要接怪物與主角的影子：戰鬥區附近朝上的面（地面本身一定要） */
const ground=(p,n)=>Math.abs(n[1])>.6&&Math.abs(p[0])<15&&p[2]>-23&&p[2]<12.5&&p[1]<5.2;
module.exports={
  castle:{source:'Moonkeep_v3.glb',out:'Moonkeep_v4.glb'},
  // 陽光從鏡頭這一側來，巫師的影子落在露台矮牆的正面
  square:{source:'Square_v2.glb',out:'Square_v3.glb',pages:[[1536,1536],[1536,1536]],keep:['Horizon'],recv:(p,n)=>ground(p,n)||(Math.abs(p[0])<4&&p[2]>7&&p[2]<12.5&&p[1]<7&&(n[2]>.5||n[1]>.5))},
  // 廣場、祭壇地上有金色細線，地面圖太小的話貼地的運鏡會變成鋸齒
  shrine:{source:'Shrine_v3.glb',out:'Shrine_v4.glb',pages:[[1536,1536],[1536,1536]],keep:['Horizon']},
  hall:{source:'AstrolabeHall_v2.glb',out:'AstrolabeHall_v3.glb'},
  veilmoor:{source:'Veilmoor_v3.glb',out:'Veilmoor_v4.glb'},
  library:{source:'RoyalLibrary_v2.glb',out:'RoyalLibrary_v3.glb'},
  // 人行道上不會有怪物，不接影子，地面那張圖留給路面。路面佔畫面一半，運鏡又常拍地板，地面圖用 2048×2048
  street:{source:'Street_v1.glb',out:'Street_v2.glb',keep:['Horizon'],fixed:['Balcony'],wide:6,
    recv:(p,n)=>p[2]>6&&ground(p,n)},
  duel:require('./duel')      // 雲巔石臺：鷹嘴獸大獎的場景
};
Object.defineProperty(module.exports,'ground',{value:ground});
