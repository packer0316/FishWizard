/* 雲巔石臺（js/duel.js）那幾塊石頭的雕塑與低面數版 → source/pack_duel.js。玩家拿到的是烘好的 CloudTerrace_v1.glb，用不到這些，
 * 只有烘焙工具與 ?lit=0 會讀，所以不放在 assets/pack_sculpt.js、pack_slim.js 裡。
 *
 *   node tools/lit_worlds/stones.js            重做（改了 js/duel.js 裡石頭的形體，或 js/sdf.js 的演算法之後；接著重跑 node tools/lit_worlds duel）
 *   node tools/lit_worlds/stones.js --check    只檢查有沒有過期，不寫檔（過期時結束碼是 1）
 *
 * 忘了重做也不會用到舊的外形，只是 ?lit=0 載入變慢、石頭用原本的面數。杖與手（duel.hand）遊戲裡要用，仍在 pack_sculpt.js、pack_slim.js。 */
'use strict';
const fs=require('fs'),path=require('path');
const {startServer}=require('../serve'),{visit,encode}=require('../bake_sculpts'),{collect,reduce}=require('../bake_slim');
const OUT=path.join(__dirname,'source','pack_duel.js'),MAIN=path.join(__dirname,'..','..','assets','pack_sculpt.js');

/* 埋在地面下的面丟掉 */
const trim=p=>{const out=[];for(let i=0;i<p.index.length;i+=3){const t=[p.index[i],p.index[i+1],p.index[i+2]];if(Math.max(...t.map(v=>p.position[v*3+1]))>-.13)out.push(...t);}return Uint32Array.from(out);};
/* 石頭的細節都在著色器裡，減面只顧輪廓與稜線（欄位說明在 bake_slim.js） */
const RECIPE={
  'duel.arch':{trim,faces:640,crease:38,weight:{normal:.03,color:0,ao:.02}},
  'duel.monoA':{trim,faces:300,crease:38,weight:{normal:.03,color:0,ao:.02}},
  'duel.monoB':{trim,faces:235,crease:38,weight:{normal:.03,color:0,ao:.02}},
  'duel.fallen':{trim,faces:160,crease:38,weight:{normal:.03,color:0,ao:.02}},
  'duel.kerb':{trim,faces:30,crease:38,weight:{normal:.02,color:0,ao:.01}}
};
const load=file=>{const w={};new Function('window',fs.readFileSync(file,'utf8'))(w);return w.ASSETS;};
const save=(sculpt,slim)=>fs.writeFileSync(OUT,'/* 由 tools/lit_worlds/stones.js 產生，不要手改 */\n(function(A){[["sculpt",'+JSON.stringify(sculpt)+'],["slim",'+JSON.stringify(slim)+']].forEach(function(p){A[p[0]]=Object.assign(A[p[0]]||{},p[1]);});})(window.ASSETS=window.ASSETS||{});\n');

if(require.main===module)(async()=>{
  const site=await startServer(0),url=site.url+'index.html?lit=0';
  try{
    if(process.argv.includes('--check')){
      const [seen,parts]=await Promise.all([visit(url,false),collect(url,false)]),slim=load(OUT).slim;
      const old=seen.filter(m=>m.from==='duel'&&!m.hit).map(m=>m.key).concat(Object.keys(RECIPE).filter(k=>!parts[k]||!slim[k]||slim[k].h!==parts[k].hash));
      if(old.length){console.error('過期，請執行 node tools/lit_worlds/stones.js：'+old.join('、'));process.exitCode=1;}else console.log('檢查通過：'+Object.keys(RECIPE).length+' 塊石頭都對得上');
      return;
    }
    const main=load(MAIN).sculpt,sculpt={},slim={};
    if(!fs.existsSync(OUT))save({},{});                                   // 遊戲的 ?lit=0 找不到這個檔會開不起來
    (await visit(url+'&bake=0',true)).forEach(m=>{if(m.from==='duel'&&!main[m.key])sculpt[m.key]=encode(m);});
    if(Object.keys(sculpt).length!==Object.keys(RECIPE).length)throw Error('石頭應該有 '+Object.keys(RECIPE).length+' 塊，收到 '+Object.keys(sculpt).length+' 塊（杖與手沒有烤好的話，先跑 node tools/bake_sculpts.js）');
    save(sculpt,{});                                                      // 低面數版要從「讀回來的」雕塑算，指紋才會對
    const {MeshoptSimplifier}=await import('meshoptimizer');await MeshoptSimplifier.ready;MeshoptSimplifier.useExperimentalFeatures=true;
    const parts=await collect(url,true);
    for(const k in RECIPE){const r=reduce(MeshoptSimplifier,parts[k],RECIPE[k]);slim[k]=r.pack;console.log(k+'：'+parts[k].index.length/3+' → '+r.faces+' 面');}
    save(sculpt,slim);console.log('→ tools/lit_worlds/source/pack_duel.js '+fs.statSync(OUT).size+' 位元組');
  }finally{await site.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
