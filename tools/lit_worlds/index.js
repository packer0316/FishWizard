/* 場景的光影烘進貼圖。遊戲用的 assets/worlds/*.glb 是這支算出來的，不要手動改。
 *
 *   node tools/lit_worlds                    七個場景加上雲巔石臺，全部重做（兩分多鐘）
 *   node tools/lit_worlds castle library     只做其中幾個（雲巔石臺是 duel，跟其他場景不同的設定在 duel.js）
 *
 * 改了場景的模型（tools/lit_worlds/source）、材質、燈光（js/env.js、worlds.js、castle.js、hall.js、shrine.js、veilmoor.js、library.js、street.js、duel.js）之後都要重跑，
 * 遊戲畫面才會跟著變。想先看即時算光照的樣子，網址加 ?lit=0（只有本機的 tools/serve.js 找得到原始模型）。
 *
 * 1 用無頭 Chrome 開 ?lit=0 的遊戲，讀出場景的網格（page.js）
 * 2 攤平、排版（chart.js）：平常視角一個像素對一格貼圖
 * 3 在遊戲裡用原本的材質、燈光把每一面畫進貼圖（page.js）
 * 4 補邊、壓成 WebP、寫成 GLB（write.js） */
'use strict';
const fs=require('fs'),path=require('path'),http=require('http');
const {startServer}=require('../serve'),{openGame}=require('../game_page'),{layout}=require('./chart');
const WORLDS=require('./worlds'),RAW=process.env.LIT_RAW;
const un=(s,C)=>{const b=Buffer.from(s,'base64');return new C(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));},b64=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
const INIT=`(function(){var held=[],id=0,clock=1000;window.requestAnimationFrame=function(f){held.push(f);return ++id;};window.__tick=function(){var h=held;held=[];clock+=1000/60;h.forEach(function(f){f(clock);});};
 window.__errs=[];var e=console.error;console.error=function(){window.__errs.push([].slice.call(arguments).join(' ').slice(0,1200));e.apply(console,arguments);};})();`;
/* 開獎運鏡的鏡位。圖書館和街道照 tools/library/record.js 錄的；其他場景用 slim_worlds 那份，再補上那份還沒有的（後來才加的開獎）。
 * 街道每個鏡位都算，圖書館抽四分之一：抽掉的角度如果剛好只有它看得到某一面，那一面會糊成一塊、地面會缺角。
 * 新增或改了運鏡：先跑 node tools/library/record.js，再重跑這支，不然新鏡位看到的面會是糊的 */
function cams(key){
  const film=require('../library/cams.json').map(([x,y,z,a,b,c,d,fov])=>({p:[x,y,z],q:[a,b,c,d],fov}));
  if(key==='library'||key==='street')return film.filter((c,i)=>key==='street'||i%4===0).flatMap(c=>[c,{p:[-c.p[0],c.p[1],c.p[2]],q:[c.q[0],-c.q[1],-c.q[2],c.q[3]],fov:c.fov}]);
  const D=require('../slim_worlds/data.json'),aim=([x,y,z,w])=>[-2*(x*z+w*y),-2*(y*z-w*x),-(1-2*(x*x+y*y))],list=[],near=(c,a)=>list.some(o=>Math.hypot(...o.c.p.map((v,i)=>v-c.p[i]))<1.5&&o.a[0]*a[0]+o.a[1]*a[1]+o.a[2]*a[2]>.99);
  D.cams.concat(D.views).forEach(c=>list.push({c,a:aim(c.q)}));film.forEach(c=>{const a=aim(c.q);if(!near(c,a))list.push({c,a});});
  return list.map(o=>o.c);
}

async function bake(key,site){
  const cfg=WORLDS[key],t0=Date.now(),note=(...a)=>console.log('['+key+']',...a,((Date.now()-t0)/1000).toFixed(0)+'s');
  const got={},wait=[],sink=http.createServer((q,r)=>{const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{got[q.url.slice(1)]=Buffer.concat(b);r.writeHead(200,{'Access-Control-Allow-Origin':'*'});r.end();});});
  await new Promise(r=>sink.listen(0,'127.0.0.1',r));
  try{return await openGame(site.url+'index.html?lit=0&win=0&dev=0&cycle=0&world='+(cfg.world||key),INIT,async run=>{
    await run('SG.game.setNoSpawn(true);for(var i=0;i<4;i++)__tick();SG.paused=true;1');
    if(cfg.setup)await run(cfg.setup);
    await run('window.__litKey='+JSON.stringify(key));
    await run(fs.readFileSync(path.join(__dirname,'page.js'),'utf8'));
    const data=JSON.parse(await run('__lit.meshes()'));
    const meshes=data.meshes.map(m=>{const W=un(m.W,Float32Array),wind=m.wind&&un(m.wind,Float32Array);return Object.assign(m,{W,I:un(m.I,Uint32Array),near:un(m.near,Uint8Array),tail:un(m.tail,Uint8Array),wind,L:m.L&&un(m.L,Float32Array),anchor:m.anchor&&un(m.anchor,Float32Array),tag:m.tag&&un(m.tag,Float32Array),
      windy:wind&&m.kind!=='leaf'?(a,b,c)=>[a,b,c].some(i=>wind[i*3]||wind[i*3+2]):null,recv:m.kind==='solid'?cfg.recv||WORLDS.ground:null});});
    note(meshes.map(m=>m.name+' '+m.kind+' '+m.I.length/3).join('、'));
    const plan=layout(meshes,data.home,cfg.cams?cfg.cams():cams(key),Object.assign({pages:[[1536,1536],[1536,1024]],home:[1.2,1.2],good:[.85,.8],show:[.5,.4,.32,.26,.21,.17,.14,.11,.09]},cfg));plan.log.forEach(s=>note(s));
    /* 交給遊戲畫 */
    const job=meshes.map((m,i)=>{let own=plan.tris.filter(t=>t.m===i);const eyes=new Map();
      if(cfg.glow&&m.kind==='ground')own=own.concat(own.map(t=>Object.assign({},t,{page:2,lit:t.c.map(({p})=>[p[0]/cfg.span+.5,.5-p[2]/cfg.span,1])})));      // 符文圖：從正上方看
      own.forEach(t=>{const k=t.eye.p.join()+t.eye.q.join()+t.page;if(!eyes.has(k))eyes.set(k,[]);eyes.get(k).push(t);});
      const n=own.length*3,src=new Uint32Array(n*3),w=new Float32Array(n*3),lit=new Float32Array(n*3),groups=[];let v=0;
      for(const l of eyes.values()){const box=[1,1,0,0],start=v;l.forEach(t=>t.c.forEach((c,k)=>{src.set(c.i,v*3);w.set(c.w,v*3);const [ud,sd,d]=t.lit[k],u=ud/d,s=sd/d;lit.set([(u*2-1)*d,(s*2-1)*d,d],v*3);box[0]=Math.min(box[0],u);box[1]=Math.min(box[1],s);box[2]=Math.max(box[2],u);box[3]=Math.max(box[3],s);v++;}));groups.push({start,count:v-start,eye:{p:l[0].eye.p,q:l[0].eye.q},page:l[0].page,box});}
      return {mesh:i,src:b64(src),w:b64(w),lit:b64(lit),groups};}).filter(j=>j.groups.length);
    const text=JSON.stringify(job);for(let i=0;i<text.length;i+=4e6)await run('__lit.add('+JSON.stringify(text.slice(i,i+4e6))+')');
    const out=JSON.parse(await run('__lit.go('+JSON.stringify(plan.pages.map(p=>[p.w,p.h]).concat(cfg.glow?[[cfg.glow,cfg.glow]]:[]))+','+JSON.stringify('http://127.0.0.1:'+sink.address().port+'/')+')'));
    if(out.errs.length||out.gl)throw Error('畫面出錯：'+out.gl+' '+out.errs.join('\n'));
    note('畫好了',Object.keys(got).join('、'));
    if(RAW){fs.mkdirSync(RAW,{recursive:true});for(const k in got)fs.writeFileSync(path.join(RAW,key+'_'+k+'.bin'),got[k]);}
    await require('./write')(key,cfg,plan,meshes,data,got,note);
  });}finally{sink.close();}
}
module.exports={bake,un,b64};
if(require.main===module)(async()=>{
  const want=process.argv.slice(2),keys=want.length?want:Object.keys(WORLDS);keys.forEach(k=>{if(!WORLDS[k])throw Error('沒有這個場景：'+k);});
  const site=await startServer(0);
  try{for(let i=0;i<keys.length;i+=3)await Promise.all(keys.slice(i,i+3).map(k=>bake(k,site)));}finally{await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
