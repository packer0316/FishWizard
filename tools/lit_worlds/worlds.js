/* 每個場景的烘焙設定。
 * source：原始模型（tools/lit_worlds/source）；out：遊戲用的檔案（assets/worlds）；keep：原始模型裡遊戲還要用的節點（天空的遠景圖）
 * home：平常視角一個像素（1600 寬）最多給幾格貼圖；show：運鏡時一個像素給幾格；cap：每公尺最多幾格；recv(位置, 法線)：這一面要不要接影子 */
/* 哪些面要接怪物與主角的影子：戰鬥區附近朝上的面（地面本身一定要） */
const ground=(p,n)=>Math.abs(n[1])>.6&&Math.abs(p[0])<15&&p[2]>-23&&p[2]<12.5&&p[1]<5.2;
module.exports={
  castle:{source:'Moonkeep_v3.glb',out:'Moonkeep_v4.glb'},
  // 陽光從鏡頭這一側來，巫師的影子落在露台矮牆的正面
  square:{source:'Square_v2.glb',out:'Square_v3.glb',keep:['Horizon'],recv:(p,n)=>ground(p,n)||(Math.abs(p[0])<4&&p[2]>7&&p[2]<12.5&&p[1]<7&&(n[2]>.5||n[1]>.5))},
  shrine:{source:'Shrine_v3.glb',out:'Shrine_v4.glb',keep:['Horizon']},
  hall:{source:'AstrolabeHall_v2.glb',out:'AstrolabeHall_v3.glb'},
  veilmoor:{source:'Veilmoor_v3.glb',out:'Veilmoor_v4.glb'},
  library:{source:'RoyalLibrary_v2.glb',out:'RoyalLibrary_v3.glb'},
  duel:require('./duel')      // 雲巔石臺：鷹嘴獸大獎的場景
};
Object.defineProperty(module.exports,'ground',{value:ground});
