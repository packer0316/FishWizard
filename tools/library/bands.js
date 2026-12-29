'use strict';
/* 畫在同一片面上的飾條。遠處的線板、嵌線、台階凸唇只有一兩個像素，做成模型又費面數、又會斷成一段一段；
 * 改成一片面，由 js/library.js 的 interior 依「離起點幾公尺」上色，線條比一個像素細時只會變淡。
 * 每一組由起點往外列：[顏色, 到幾公尺為止]，最後一條一直到底，最多 8 條。整張表寫在 GLB 的 Joinery 材質 extras，遊戲載入時讀。 */
module.exports={
  riser:[['stone',.04],['dark',.079],['shade']],                                  // 石階，由踏面往下
  tread:[['amber',.052],['wood']],                                               // 弧形樓梯，由踏面往下
  skirt:[['wood',.13],['dark']],                                                 // 弧形樓梯的側板，由上往下
  handrail:[['gold',.03],['bronze']],
  dais:[['dark',.14],['wood',.325],['gold',.40],['dark']],                       // 書台底座，由下往上
  arch:[['bronze',.115],['dark',.36],['gold',.505],['amber']],                   // 後窗的拱，由內往外
  niche:[['gold',.05],['amber']],                                                // 兩側凹龕的拱，由內往外
  plinth:[['shade',.86],['stone',.99],['wood',1.235],['gold',1.315],['wood']],   // 後牆立柱的柱座
  collar:[['dark',.365],['amber']],
  deck:[['dark',.272],['bronze',.358],['dark',.495],['amber']],                  // 側廊的樓板邊
  ledge:[['dark',.449],['gold',.521],['dark']],                                  // 後廊的樓板邊
  cap:[['stone',.18],['wood']],                                                  // 大柱子：柱座頂、柱腳線板、柱身正面、柱頭
  foot:[['dark',.33],['gold',.44],['amber']],
  shaft:[['wood',.0875],['amber',.1825],['wood',.265],['dark',1.085],['wood',1.1675],['amber',1.2625],['wood']],
  bare:[['wood',.0875],['amber',.1825],['wood',1.1675],['amber',1.2625],['wood']],
  crown:[['bronze',.15],['amber']],
  pilaster:[['wood',.125],['amber',.465],['wood']],                              // 書櫃之間的立板
  pier:[['shade',.23],['stone',2.535],['bronze',2.605],['stone']],
  stub:[['shade',1.475],['bronze',1.525],['shade']],
  bench:[['dark',.89],['amber']],
  brazier:[['bronze',.05],['wood',.135],['dark']]
};
