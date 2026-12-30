'use strict';
/* 刪掉所有鏡頭都看不到的面。鏡頭 = 平常視角（含晃動、推拉）＋ tools/library/record.js 錄下的開獎運鏡，左右各算一次。
 * 規則跟圖書館（tools/library/slim.js）一樣：平常視角看得到 1 像素就留；運鏡時在 1080 高的畫面裡不到 9 像素的碎屑不留。
 * 最多開六個執行緒，約 7 秒 */
const os=require('os'),{Worker,isMainThread,workerData,parentPort}=require('worker_threads');
const G=require('../slim_worlds/glb');
const tris=p=>p.I.length/3;
/* 每一面在各鏡位最多佔幾像素（換算成 1080 高） */
function seen(list,cams,H,scale){
  const r=G.scan(list,cams,H,2.4);
  return list.map(p=>Float32Array.from(r.max.subarray(p.base,p.base+tris(p)),v=>v*scale));
}
function look({list,cams,home}){
  const out=list.map(p=>new Float32Array(tris(p))),max=(got,keep)=>got.forEach((g,i)=>g.forEach((v,t)=>{if(keep(v)&&v>out[i][t])out[i][t]=v;}));
  if(home)max(seen(list,G.HOME,1080,1),v=>v>0);
  if(cams.length)max(seen(list,cams,432,6.25),v=>v>9);
  return out;
}
if(!isMainThread)parentPort.postMessage(look(workerData));

/* groups：Map 名稱 → {p, idx}。露台在鏡頭移到它後面時會藏起來，所以不讓它擋住別的東西；它自己另外掃 */
module.exports=async function(groups){
  const cams=require('../library/cams.json').flatMap(([x,y,z,a,b,c,d,fov])=>[{p:[x,y,z],q:[a,b,c,d],fov:fov+3},{p:[-x,y,z],q:[a,-b,-c,d],fov:fov+3}]);
  const all=[...groups].map(([name,g])=>({name,W:Float32Array.from(g.p),I:Uint32Array.from(g.idx)})),rest=all.filter(p=>p.name!=='Balcony');
  const N=Math.max(1,Math.min(6,os.cpus().length-2)),jobs=[];
  for(const [list,only] of [[rest,null],[all,'Balcony']])for(let i=0;i<N/2;i++)jobs.push({list,only,home:i===0,cams:cams.filter((c,k)=>k%Math.ceil(N/2)===i)});
  const see={};all.forEach(p=>{see[p.name]=new Float32Array(tris(p));});
  await Promise.all(jobs.map(j=>new Promise((ok,no)=>{const w=new Worker(__filename,{workerData:{list:j.list,cams:j.cams,home:j.home}});w.once('error',no);w.once('message',got=>{
    got.forEach((g,i)=>{const name=j.list[i].name;if(j.only?name===j.only:true)g.forEach((v,t)=>{if(v>see[name][t])see[name][t]=v;});});ok();});})));
  return see;
};
