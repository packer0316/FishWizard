/* 把「紅心豪賭」演很多場，錄下酒館裡用到的所有鏡位，存成 cams.json（slim.js 用它決定哪些面看不到、哪些地方可以減面）。
 *
 *   node tools/pub/record.js [cams.json]      改了 js/dart_show.js 的運鏡之後跑，約一分鐘；接著 node tools/pub --compose
 *
 * 每筆：位置 xyz、方向四元數 xyzw、視角（直向，畫面固定 16:9）、停留多久（出現的次數）。位置 6 公分、方向 1.5 度、視角 2 度以內算同一個。 */
'use strict';
const fs=require('fs'),path=require('path'),ROUNDS=80;
/* 在頁面裡演第 n 場，回傳酒館裡每 1/15 秒的鏡位 */
const FILM=`(function(){
  SG.paused=true;SG.worlds.period=1e9;SG.game.setNoSpawn(true);for(var i=0;i<20;i++)SG.step(1/30);
  window.__film=function(n){
    var G=SG.game,out=[],end='',p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
    if(window.__seed)__seed(n*7+3);
    var m=G.spawn(SG.TYPE_BY_KEY.clown,{u:[.42,.2,.75,.55][n%4],z0:-6,z1:-6,dir:n%2?1:-1});for(var i=0;i<14;i++)SG.step(1/30);
    m=G.monsters.filter(function(m){return m.active&&m.def.key==='clown';})[0];
    var T=SG.shows.dist('clown').vals;SG.shows.trigger(m,100,T[(n*5+2)%T.length]);
    G.ai=G.ai||{list:[]};G.auto=n%3===1;                                                        // 三種玩法輪流：不碰畫面、自動施法、自己按住放開
    for(var k=0;(SG.shows.list.length||SG.shows.summing()||G.heldWin>0)&&k<5200;k++){
      G.firing=n%3===2&&k%50<34;SG.step(1/30);var sh=SG.shows.list[0],d=sh&&sh.data;if(d&&d.ph)end=d.ph;
      if(k%2||!SG.pub.root.visible)continue;
      SG.cam.updateMatrixWorld(true);SG.cam.matrixWorld.decompose(p,q,s);out.push([p.x,p.y,p.z,q.x,q.y,q.z,q.w,SG.cam.fov]);
    }
    G.firing=false;G.auto=false;G.monsters.slice().forEach(function(m){if(m.active)G.release(m);});for(i=0;i<20;i++)SG.step(1/30);
    return JSON.stringify({out:out,end:end,k:k});
  };return SG.shows.dist('clown').vals.length;
})()`;
const aim=([,,,x,y,z,w])=>[-2*(x*z+w*y),-2*(y*z-w*x),-(1-2*(x*x+y*y))];
async function film(run,rounds){
  const all=[];await run(FILM);
  for(const n of rounds){const r=JSON.parse(await run(`__film(${n})`));if(!r.out.length)throw Error('第 '+n+' 場沒有進到酒館');all.push(...r.out);}
  const bad=JSON.parse(await run('JSON.stringify(SG.errors)'));if(bad.length)throw Error(bad.join('\n'));return all;
}
function save(all,file){
  const kept=[],C=Math.cos(1.5*Math.PI/180),R=.06,at=new Map(),near=[-1,0,1];
  for(const c of all){
    const a=aim(c),g=[0,1,2].map(i=>Math.floor(c[i]/R));let k=null;
    for(const x of near)for(const y of near)for(const z of near)k=k||(at.get([g[0]+x,g[1]+y,g[2]+z].join())||[]).find(k=>Math.abs(k.c[7]-c[7])<2&&Math.hypot(k.c[0]-c[0],k.c[1]-c[1],k.c[2]-c[2])<R&&k.a[0]*a[0]+k.a[1]*a[1]+k.a[2]*a[2]>C);
    if(k){k.n++;continue;}k={c,a,n:1};kept.push(k);const w=g.join();if(!at.has(w))at.set(w,[]);at.get(w).push(k);
  }
  fs.writeFileSync(file,'['+kept.map(({c,n})=>JSON.stringify(c.map((v,i)=>+v.toFixed(i<3?3:i<7?4:1)).concat(n))).join(',\n')+']\n');console.log('錄到',all.length,'個鏡位，留下',kept.length,'個 →',file);
}
module.exports={film,save,ROUNDS};
if(require.main===module)(async()=>{
  const {startServer}=require('../serve'),{openGame}=require('../game_page'),site=await startServer(),PAGES=2;
  const got=await Promise.all(Array.from({length:PAGES},(_,at)=>openGame(site.url+'index.html?world=street&level=0&dev=0&win=0&cycle=0&only=clown','',run=>film(run,Array.from({length:ROUNDS},(_,n)=>n).filter(n=>n%PAGES===at)))));
  save([].concat(...got),process.argv[2]||path.join(__dirname,'cams.json'));process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
