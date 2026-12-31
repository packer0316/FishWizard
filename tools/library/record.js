/* 在圖書館把每一種開獎各演幾場，錄下鏡頭，挑出代表存成 cams.json（build.js 用它決定哪些面看不到、可以刪）。
 * 鷹嘴獸的「雲巔鬥法」在另一個場景演，那段另外存成 tools/lit_worlds/duel_cams.json（雲巔石臺烘焙時決定哪裡要畫細）。
 *
 *   node tools/library/record.js [cams.json] [duel_cams.json]      新增或改了開獎運鏡之後跑，不到一分鐘；接著重跑 build.js、tools/lit_worlds
 *
 * 每筆：位置 xyz、方向四元數 xyzw、視角。場景左右對稱，左右鏡射的鏡位由 slim.js 自己加。 */
'use strict';
const fs=require('fs'), path=require('path');
const {startServer}=require('../serve'), {openGame}=require('../game_page');
const ROUNDS=24, PAGES=3, OUT={lib:process.argv[2]||path.join(__dirname,'cams.json'),duel:process.argv[3]||path.join(__dirname,'..','lit_worlds','duel_cams.json')};
const SETUP=`(function(){
  SG.paused=true;SG.worlds.period=1e9;SG.game.setNoSpawn(true);
  for(var i=0;i<40;i++)SG.step(1/30);
  window.__film=function(key,n){
    var G=SG.game,out={lib:[],duel:[]},p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3(),clear=function(){G.monsters.slice().forEach(function(m){if(m.active)G.release(m);});};
    clear();
    G.spawn(SG.TYPE_BY_KEY.wraith,{u:.3+.4*(n%2)});                 // 有的開獎要抓場上別的怪物
    var z=[-5,-11,-3,-8][n%4],m=G.spawn(SG.TYPE_BY_KEY[key],{u:[.42,.2,.75,.55][n%4],z0:z,z1:z,dir:n%2?1:-1});
    for(var i=0;i<14;i++)SG.step(1/30);
    var T=SG.shows.dist(key).vals;
    SG.shows.trigger(m,100,T[(n*3+2)%T.length]);
    for(var k=0;(SG.shows.list.length||SG.shows.summing()||G.heldWin>0)&&k<4200;k++){
      G.firing=k%40<14;SG.step(1/30);
      var sky=SG.duel.on;                                             // 雲巔石臺是另一個場景
      if(sky&&!SG.duel.root.getObjectByName('DuelSky').visible)continue;   // 還在轉場的雲裡，石臺沒有畫
      if(k%3||!sky&&SG.worlds.current!=='library')continue;
      SG.cam.updateMatrixWorld(true);SG.cam.matrixWorld.decompose(p,q,s);
      out[sky?'duel':'lib'].push([p.x,p.y,p.z,q.x,q.y,q.z,q.w,SG.cam.fov]);
    }
    G.firing=false;clear();for(i=0;i<20;i++)SG.step(1/30);
    return JSON.stringify(out);
  };
  return JSON.stringify(Object.keys(SG.shows.SHOWS||{}));
})()`;
const aim=([,,,x,y,z,w])=>[-2*(x*z+w*y),-2*(y*z-w*x),-(1-2*(x*x+y*y))];
(async()=>{
  const site=await startServer();
  try{
    // 分成幾個頁面同時演。有的開獎偶爾才用低角度開場（古龍、守財奴、鷹嘴獸），場次太少會漏掉
    const pages=await Promise.all(Array.from({length:PAGES},(_,at)=>openGame(site.url+'index.html?world=library&level=0&dev=0','',async run=>{
      const keys=JSON.parse(await run(SETUP)),shots={lib:[],duel:[]};
      if(!keys.length)throw Error('讀不到開獎清單（SG.shows.SHOWS）');
      for(const key of keys)for(let n=at;n<ROUNDS;n+=PAGES){const got=JSON.parse(await run(`__film('${key}',${n})`));for(const w in shots)shots[w].push(...got[w]);}
      const bad=JSON.parse(await run('JSON.stringify(SG.errors)'));
      if(bad.length)throw Error(bad.join('\n'));
      return shots;
    })));
    const all={lib:[].concat(...pages.map(p=>p.lib)),duel:[].concat(...pages.map(p=>p.duel))};
    // 位置半公尺、方向四度、視角五度以內算同一個
    for(const w in all){
      const kept=[];
      for(const c of all[w]){
        const a=aim(c);
        if(!kept.some(k=>Math.abs(k.c[7]-c[7])<5&&Math.hypot(k.c[0]-c[0],k.c[1]-c[1],k.c[2]-c[2])<.5&&k.a[0]*a[0]+k.a[1]*a[1]+k.a[2]*a[2]>.99756))kept.push({c,a});
      }
      if(!kept.length)throw Error('一個鏡位都沒錄到：'+w);
      fs.writeFileSync(OUT[w],'['+kept.map(({c})=>JSON.stringify(c.map((v,i)=>+v.toFixed(i<3?2:i<7?4:1)))).join(',\n')+']\n');
      console.log('錄到',all[w].length,'個鏡位，留下',kept.length,'個 →',OUT[w]);
    }
  }finally{site.close&&site.close();}
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
