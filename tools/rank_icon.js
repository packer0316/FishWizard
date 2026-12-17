/* 排行榜按鈕的圖示（assets/ui/icon_rank.png）。
 *
 *   node tools/rank_icon.js
 *
 * Zombie 專案沒有排行榜圖示，所以照 LOCK / AUTO 圖示的樣式自己畫一張：米白色粗體字 + 上方的符號（這裡是皇冠），
 * 顏色取自 icon_lock.png（#f5d8bc），四倍大畫好再縮小，邊緣比較乾淨。 */
'use strict';
const path = require('path');
const sharp = require('sharp');

const W = 60, H = 58, S = 4, C = '#f5d8bc';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * S}" height="${H * S}" viewBox="0 0 ${W} ${H}">
  <defs><filter id="g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.9" result="b"/>
    <feFlood flood-color="#ffb070" flood-opacity="0.55"/><feComposite in2="b" operator="in"/>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <g filter="url(#g)" fill="${C}">
    <path d="M16 21 L13 6 L22 13 L30 3 L38 13 L47 6 L44 21 Z"/>
    <circle cx="13" cy="5.5" r="2.2"/><circle cx="30" cy="2.8" r="2.2"/><circle cx="47" cy="5.5" r="2.2"/>
    <text x="30" y="43" text-anchor="middle" font-family="Impact, 'Arial Narrow', Arial, sans-serif" font-size="19" letter-spacing="0.5">RANK</text>
    <path d="M14 49 H46 L43 53 H17 Z" opacity="0.85"/>
  </g>
</svg>`;

sharp(Buffer.from(svg)).resize(W, H).png().toFile(path.join(__dirname, '..', 'assets', 'ui', 'icon_rank.png'))
  .then(() => console.log('assets/ui/icon_rank.png'));
