/* 下載 Poly Haven 的 CC0 素材（1k）：node fetch.js <素材資料夾> 。清單在 assets.json */
const fs=require('fs'),path=require('path');const out=path.resolve(process.argv[2]),L=JSON.parse(fs.readFileSync(path.join(__dirname,'assets.json'),'utf8')),H={headers:{'User-Agent':'asset-fetch/1.0'}};
const have=f=>fs.existsSync(f)&&fs.statSync(f).size>0;let n=0,b=0,bad=[];
async function save(u,f){if(have(f))return;const r=await fetch(u,H);if(!r.ok)throw Error('HTTP '+r.status+' '+u);const d=Buffer.from(await r.arrayBuffer());fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,d);n++;b+=d.length;}
async function info(id){const f=path.join(out,'info',id+'.json');if(!have(f))await save('https://api.polyhaven.com/files/'+id,f);return JSON.parse(fs.readFileSync(f,'utf8'));}
async function tex(id,res){const j=await info(id),d=path.join(out,'tex',id);for(const [k,names] of [['diff',['Diffuse','diff','Color']],['rough',['Rough','rough']],['nor',['nor_gl']]]){const m=names.map(x=>j[x]).find(Boolean)||(k==='diff'&&j[Object.keys(j).find(x=>/^(diff|col)/i.test(x))]);if(!m){if(k==='diff')bad.push(id+' 沒有顏色圖');continue;}await save(m[res].jpg.url,path.join(d,k+'.jpg'));}}
async function model(id){const j=await info(id),g=j.gltf['1k'].gltf,d=path.join(out,'models',id);await save(g.url,path.join(d,id+'.gltf'));for(const k in g.include)await save(g.include[k].url,path.join(d,k));}
(async()=>{const jobs=[...L.tex.map(x=>()=>tex(x,'1k')),...L.tex2k.map(x=>()=>tex(x,'2k')),...L.models.map(x=>()=>model(x))];
 await Promise.all(Array.from({length:6},async()=>{while(jobs.length){const f=jobs.shift();try{await f();}catch(e){bad.push(String(e.message).slice(0,120));}}}));console.log('下載',n,'個檔',(b/1048576).toFixed(1)+' MB','失敗',bad.length,bad.slice(0,5).join('\n'));})();
