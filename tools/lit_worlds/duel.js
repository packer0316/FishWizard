/* 雲巔石臺（鷹嘴獸的大獎「雲巔鬥法」，js/duel.js）的烘焙設定。跟六個場景不同的地方：
 *   - 平常視角不是固定的畫面，而是玩家站著不動、只轉頭。所以沒有畫面邊界可以切，每一塊石頭各自從眼睛的方向攤平，地面照離眼睛多遠分配密度
 *   - 石臺是程式做出來的，沒有原始 GLB；石頭的雕塑存在 source/pack_duel.js（tools/lit_worlds/stones.js 產生）
 *   - 多一張符文圖（從正上方看，涵蓋中央 11.6 公尺見方），岩石圖的透明度存刻文與炭火
 * 鏡位在 duel_cams.json，由 tools/library/record.js 錄。 */
'use strict';
const {look}=require('../slim_worlds/glb'),EYE=[0,1.7,7.5],SPAN=11.6;
const view=(yaw,pitch,fov)=>look(EYE,[EYE[0]+Math.sin(yaw)*Math.cos(pitch),EYE[1]+Math.sin(pitch),EYE[2]-Math.cos(yaw)*Math.cos(pitch)],fov);
/* 烘的時候的樣子：沒有閃電、符文與炭火不亮、火盆固定在平均亮度、雲氣不畫 */
const SETUP=`(function(){var D=SG.duel,e=SG.env,B=D.BAKED;SG.gfx.scene.children.forEach(function(o){if(!o.isLight&&o!==D.root)o.visible=false;});D.on=true;D.root.visible=true;D.light(true);
 D.update(0,20,{wind:.4,storm:B.storm,flash:0,rune:0,runeCol:[0,0,0]});e.torchLights.forEach(function(o,i){o.L.intensity=[15,14,11][i]*B.fire;});e.spellLight.intensity=e.hitLight.intensity=0;
 D.root.traverse(function(o){if(o.isMesh)o.visible=/^Duel(Rocks|Floor)$/.test(o.name);});var u=D.uniforms;u.uBake.value=1;u.uFire.value=0;u.uFlash.value=0;
 SG.cam.position.set(${EYE});SG.cam.quaternion.set(0,0,0,1);SG.cam.fov=50;SG.cam.updateProjectionMatrix();SG.cam.updateMatrixWorld();})();1`;
/* 一塊一塊分開：同一個位置的頂點算相連，炭火自己一塊（跟石頭的透明度意思不同，不能排在一起） */
function chunks(m){
  const n=m.W.length/3,up=Int32Array.from({length:n},(_,i)=>i),find=x=>{while(up[x]!==x)x=up[x]=up[up[x]];return x;},same=new Map(),I=m.I;
  for(let i=0;i<n;i++){const k=[m.tag[i],...[0,1,2].map(c=>Math.round(m.W[i*3+c]*500))].join();if(same.has(k))up[find(i)]=find(same.get(k));else same.set(k,i);}
  for(let t=0;t<I.length;t+=3){up[find(I[t])]=find(I[t+1]);up[find(I[t+1])]=find(I[t+2]);}
  const box=new Map();for(let i=0;i<n;i++){const r=find(i),b=box.get(r)||[1e9,1e9,1e9,-1e9,-1e9,-1e9];for(let c=0;c<3;c++){b[c]=Math.min(b[c],m.W[i*3+c]);b[c+3]=Math.max(b[c+3],m.W[i*3+c]);}box.set(r,b);}
  const of=new Map();box.forEach((b,r)=>{const c=[0,1,2].map(k=>(b[k]+b[k+3])/2),wide=Math.max(b[3]-b[0],b[5]-b[2])>12;of.set(r,{id:r,lens:wide?null:look(EYE,c,50)});});      // 懸崖繞整圈，沒有一個方向看得完，照平面攤
  return t=>of.get(find(I[t*3]));
}
module.exports={
  world:'castle',out:'CloudTerrace_v1.glb',pages:[[2048,1024],[2048,1536]],good:[1,.98],show:[1,.8,.65,.5,.4,.32,.26,.21,.17],recv:()=>false,setup:SETUP,span:SPAN,glow:1024,
  cams:()=>require('./duel_cams.json').map(([x,y,z,a,b,c,d,fov])=>({p:[x,y,z],q:[a,b,c,d],fov})),
  free:{chunks,near:2.4,homes:[-.62,0,.62].flatMap(y=>[view(y,-.05,62),view(y,.45,62)])}
};
