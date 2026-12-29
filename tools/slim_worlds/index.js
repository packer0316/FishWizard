/* 場景與主角減面。主角的 GLB 與場景的原始模型是這支算出來的，不要手動改；要換模型或調細節就改 SOURCE、recipe.js 再重跑。
 * 場景輸出到 tools/lit_worlds/source，之後要再跑 node tools/lit_worlds 把光影烘進貼圖，才是遊戲用的檔案。
 *
 *   cd tools/slim_worlds && npm install                       第一次先裝減面與攤平貼圖的函式庫
 *   node tools/slim_worlds castle|square|shrine|hall|veilmoor|wizard <輸出.glb>
 *
 * 場景：刪掉所有鏡頭都看不到的面 → 依畫面像素誤差減面 → 再刪一次 → 補影子 → 寫成 GLB。
 * 每一面的用途寫在 primitive.extras.passes（兩面一個位元組）：1 = 畫出來、2 = 投影子、4 = 平常視角看得到，由 js/perf.js 讀取。
 * 所以場景模型只有在遊戲裡的鏡位才是完整的；新增會飛到別處的運鏡時，要把鏡位加進 data.json 的 cams 再重跑（光影的烘焙另外也讀 tools/library/cams.json）。
 * 主角：見 wizard.js。 */
'use strict';
const G=require('./glb'),fs=require('fs'),path=require('path'),L=require('./reduce'),DATA=require('./data.json'),LIGHT=DATA.light;
/* 減面前的原始模型在 git 裡：[版本, 路徑] */
const V='688c955',SOURCE={castle:[V,'assets/worlds/Moonkeep_v2.glb'],square:[V,'assets/worlds/Square_v1.glb'],shrine:[V,'assets/worlds/Shrine_v2.glb'],hall:[V,'assets/worlds/AstrolabeHall_v1.glb'],veilmoor:[V,'assets/worlds/Veilmoor_v2.glb'],wizard:[V,'assets/models/wizard/PlayerWizard_v5.glb']};
const [,,w,OUT]=process.argv;if(!SOURCE[w]||!OUT){console.error('用法：node tools/slim_worlds '+Object.keys(SOURCE).join('|')+' <輸出.glb>');process.exit(1);}
const source=()=>require('child_process').execFileSync('git',['show',SOURCE[w].join(':')],{cwd:__dirname,maxBuffer:1<<28});
if(w==='wizard')require('./wizard')(source(),OUT).catch(e=>{console.error(e);process.exit(1);});else world();
function world(){const R=L.CFG[w],t0=Date.now();
const CAST={castle:p=>!/OldWard|WeatherSlate|glass/.test(p.mat),square:p=>!/Paving|Horizon|glass|^Flag|Maple|Fern/.test(p.name),shrine:p=>!/Paving|Horizon|Banner|Maple|Fern/.test(p.name),hall:p=>p.name==='Banquet_Gallery',veilmoor:p=>!/^(HeatherGround|MoorWeeds|MoorTwigs|Wax|GateFence|GatePiercework)$/.test(p.mat)}[w];
const rule=p=>{for(const [re,r] of R.rules)if(re.test(p.name+'/'+p.mat))return Object.assign({},R.base,r);return R.base||{};};
const pick=(p,f)=>{const I=[],k=[];for(let t=0;t<p.I.length/3;t++)if(f(t)){I.push(p.I[t*3],p.I[t*3+1],p.I[t*3+2]);k.push(t);}const o=Object.assign({},p,{I:Uint32Array.from(I)});for(const q of ['home','any','ppm','bits','th'])if(p[q])o[q]=Float32Array.from(k,t=>p[q][t]);return o;};
/* 光源方向的深度圖 */
function lightScan(list){const c=LIGHT[w],[x,y,z,q]=c.q,m=[1-2*(y*y+z*z),2*(x*y+z*q),2*(x*z-y*q),2*(x*y-z*q),1-2*(x*x+z*z),2*(y*z+x*q),2*(x*z+y*q),2*(y*z-x*q),1-2*(x*x+y*y)];let o;G.scan(list,[{p:c.p,m}],2048,54/52,{ortho:true,scale:2048/52,near:.01,each:(cc,id,zb,W,H)=>{o={id:id.slice(),z:zb.slice(),W,H,m,p:c.p};}});
 o.at=P=>{const d=[P[0]-o.p[0],P[1]-o.p[1],P[2]-o.p[2]],X=Math.floor(o.W/2+(d[0]*m[0]+d[1]*m[1]+d[2]*m[2])*2048/52),Y=Math.floor(o.H/2-(d[0]*m[3]+d[1]*m[4]+d[2]*m[5])*2048/52),Z=-(d[0]*m[6]+d[1]*m[7]+d[2]*m[8]);return X<0||Y<0||X>=o.W||Y>=o.H?null:[Y*o.W+X,Z];};return o;}
/* 看得到的表面取樣：影子要落在這些點上才算數 */
function receivers(list){const pts=[];const add=k=>(c,id,z,W,H)=>{const [x,y,zz,q]=c.q,ax=[1-2*(y*y+zz*zz),2*(x*y+zz*q),2*(x*zz-y*q)],ay=[2*(x*y-zz*q),1-2*(x*x+zz*zz),2*(y*zz+x*q)],az=[2*(x*zz+y*q),2*(y*zz-x*q),1-2*(x*x+y*y)],f=H/2/Math.tan(c.fov*Math.PI/360);for(let Y=(k>>1);Y<H;Y+=k)for(let X=(k>>1);X<W;X+=k){const i=Y*W+X;if(id[i]<0)continue;const d=1/z[i],u=(X+.5-W/2)/f*d,v=-(Y+.5-H/2)/f*d;pts.push([0,1,2].map(j=>c.p[j]+ax[j]*u+ay[j]*v-az[j]*d));}};
 G.scan(list,[G.HOME[4]],1080,2.4,{each:add(2)});const seen=new Set(),near=(c,id,z,W,H)=>{const n=pts.length;add(3)(c,id,z,W,H);let k=n;for(let i=n;i<pts.length;i++){const P=pts[i],h=(Math.round(P[0]*12)+4096)*67108864+(Math.round(P[1]*12)+4096)*8192+Math.round(P[2]*12)+4096;if(!seen.has(h)){seen.add(h);pts[k++]=P;}}pts.length=k;};G.scan(list,L.cams().concat(DATA.views),540,2.4,{each:near});for(const h of [0,1.5,4])for(let x=-15;x<=15;x+=.25)for(let z=-24;z<=8;z+=.25)pts.push([x,h,z]);return pts;}
(async()=>{const S=(await import('meshoptimizer')).MeshoptSimplifier;await S.ready;
 const {g,P}=L.load(source());P.forEach(L.weld);L.thick(P);P.forEach(p=>{delete g.j.meshes[p.mesh].primitives[p.pi].extras;});if(R.before)R.before(P,G);L.visible(P);
 const drop=p=>R.drop&&R.drop.test(p.name+'/'+p.mat);
 let A=await L.reduce(S,P.filter(p=>!drop(p)),R.eps,rule,(p,t)=>p.any[t]>0||p.home[t]>0);L.visible(A);const tiny=p=>rule(p).tiny===undefined?T0:rule(p).tiny,T0=R.tiny||5;const at=(p,t)=>{const k=tiny(p);if(R.spots)for(const [x,y,z,r,v] of R.spots){const c=[0,1,2].map(q=>(p.W[p.I[t*3]*3+q]+p.W[p.I[t*3+1]*3+q]+p.W[p.I[t*3+2]*3+q])/3);if(Math.hypot(c[0]-x,c[1]-y,c[2]-z)<r)return Math.min(v,k);}return k;};A=A.map(p=>pick(p,t=>p.home[t]>at(p,t)||p.any[t]>at(p,t)*1.5));
 if(R.after)R.after(A,G);
 A.forEach(p=>{p.bits=Float32Array.from(p.any,(a,t)=>1+(p.home[t]>at(p,t)?4:0));});
 // 影子：原本的投影者看不到的那一側，用很粗的誤差減面後，只補缺的
 const src=P.filter(CAST);let rec=receivers(P.filter(p=>!p.alpha).concat([L.ground()]));let add=[],st='';const lq=LIGHT[w]?LIGHT[w].q:[0,0,0,1],DIR=[-2*(lq[0]*lq[2]+lq[1]*lq[3]),-2*(lq[1]*lq[2]-lq[0]*lq[3]),-(1-2*(lq[0]*lq[0]+lq[1]*lq[1]))];
 if(src.length){const H=(await L.reduce(S,src.filter(p=>!drop(p)),R.shadowEps||3,p=>({normal:0,uv:0,flat:1,free:true,px:40,dir:DIR,noUV:true,speck:2}),Object.assign((p,t)=>true,{all:true})));
  // 影子的誤差以公尺計：每公尺固定 40 像素（影子圖一格約 2.5 公分）
  const own=lightScan(src),vis=A.filter(CAST),cur=lightScan(vis),B=.12;const shaded=(o,q)=>{const a=o.at(q);return a?o.z[a[0]]<a[1]-B:null;};
  const list=vis.concat(H),all=lightScan(list);let base=0;list.forEach(p=>{p.sb=base;base+=p.I.length/3;p.hit=new Uint32Array(p.I.length/3);});let miss=0,tot=0,left=0,extra=0;
  const who=t=>{let lo=0,hi=list.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(list[m].sb<=t)lo=m;else hi=m-1;}return [list[lo],t-list[lo].sb];};
  // 先看現有的面夠不夠；不夠的點，由粗模補
  for(const q of rec){const a=own.at(q);if(!a)continue;const s0=own.z[a[0]]<a[1]-B,s1=cur.z[a[0]]<a[1]-B;if(s0)tot++;if(s0&&!s1)miss++;const s2=all.z[a[0]]<a[1]-B;if(s0&&!s2)left++;if(!s0&&s2)extra++;
   if(!s2)continue;const t=s1&&cur.id[a[0]]>=0?[0,cur.id[a[0]]]:[1,all.id[a[0]]];if(t[1]<0)continue;if(t[0]===0){let k=0,r=t[1];while(r>=vis[k].I.length/3){r-=vis[k].I.length/3;k++;}vis[k].hit[r]++;}else if(s0){const [p,r]=who(t[1]);p.hit[r]++;}}
  let kept=0;const min=R.shadowMin||2;vis.forEach(p=>{for(let t=0;t<p.bits.length;t++)if(p.hit[t]>=min){p.bits[t]+=2;kept++;}});H.forEach(p=>{const q=pick(Object.assign(p,{bits:Float32Array.from(p.hit,()=>2)}),t=>p.hit[t]>=min);if(q.I.length)add.push(q);});
  const chk=lightScan(vis.map(p=>pick(p,t=>p.bits[t]&2)).concat(add));let bad=0,bad2=0;for(const q of rec){const a=own.at(q);if(!a)continue;const s0=own.z[a[0]]<a[1]-B,s1=chk.z[a[0]]<a[1]-B;if(s0&&!s1)bad++;if(!s0&&s1)bad2++;}
  st='影子 '+(kept+L.tris(add))+'（現有的面 '+kept+'、另補 '+L.tris(add)+'），該暗的點少了 '+(bad/tot*100).toFixed(2)+'%、多了 '+(bad2/tot*100).toFixed(2)+'%';}
 // 補影子的面併回原本的部位
 const byKey=new Map();A.concat(add).forEach(p=>{const k=p.node+'/'+p.pi;let o=byKey.get(k);if(!o)byKey.set(k,o={p,W:[],N:[],U:[],I:[],B:[]});const m=new Map(),n0=x=>{if(!m.has(x)){m.set(x,o.W.length/3);o.W.push(p.W[x*3],p.W[x*3+1],p.W[x*3+2]);o.N.push(p.Nr[x*3],p.Nr[x*3+1],p.Nr[x*3+2]);o.U.push(p.UV[x*2],p.UV[x*2+1]);}return m.get(x);};for(const x of p.I)o.I.push(n0(x));o.B.push(...p.bits);});
 write(g,byKey,OUT);
 let c=0,h=0;const rows={};byKey.forEach(o=>{const k=o.p.name.replace(/[.\d]+$/,'')+'/'+o.p.mat,r=rows[k]=rows[k]||[0,0,0];o.B.forEach(b=>{if(b&1){c++;r[0]++;}if(b&4){h++;r[1]++;}if(b&2)r[2]++;});});
 console.log('=====',w,'全部',c,'平常視角',h,st,((Date.now()-t0)/1000).toFixed(0)+'s');console.log(Object.entries(rows).sort((a,b)=>b[1][0]-a[1][0]).map(([k,r])=>'   '+r.join('/')+' '+k).join('\n'));
})().catch(e=>{console.error(w,e);process.exit(1);});}
function write(g,parts,file){const j=JSON.parse(JSON.stringify(g.j)),bv=[],bufs=[];let at=0;const view=(b,extra)=>{b=Buffer.from(b.buffer?b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength):b);const pad=(4-b.length%4)%4;bv.push(Object.assign({buffer:0,byteOffset:at,byteLength:b.length},extra||{}));bufs.push(b,Buffer.alloc(pad));at+=b.length+pad;return bv.length-1;};
 const acc=[],put=(a,type,target,mm)=>{const k=G.N[type],r={bufferView:view(a,{target}),componentType:a instanceof Float32Array?5126:a instanceof Uint16Array?5123:5125,count:a.length/k,type};if(mm){r.min=[1e9,1e9,1e9];r.max=[-1e9,-1e9,-1e9];for(let i=0;i<a.length;i++){r.min[i%3]=Math.min(r.min[i%3],a[i]);r.max[i%3]=Math.max(r.max[i%3],a[i]);}}acc.push(r);return acc.length-1;};
 const meshes=[],by=new Map();parts.forEach(o=>{if(!by.has(o.p.node))by.set(o.p.node,[]);by.get(o.p.node).push(o);});
 j.nodes.forEach((n,i)=>{if(n.mesh===undefined)return;const os=(by.get(i)||[]).filter(o=>o.I.length).sort((a,b)=>a.p.pi-b.p.pi),src=g.j.meshes[n.mesh];if(!os.length){delete n.mesh;return;}
  const prims=os.map(o=>{const inv=L.invert(o.p.world),m=o.p.world,k=o.W.length/3,P=new Float32Array(k*3),N=new Float32Array(k*3);for(let v=0;v<k;v++){const [x,y,z]=[o.W[v*3],o.W[v*3+1],o.W[v*3+2]],[a,b,c]=[o.N[v*3],o.N[v*3+1],o.N[v*3+2]];let l=0;for(let r=0;r<3;r++){P[v*3+r]=inv[r]*x+inv[4+r]*y+inv[8+r]*z+inv[12+r];N[v*3+r]=m[r*4]*a+m[r*4+1]*b+m[r*4+2]*c;l+=N[v*3+r]**2;}l=Math.sqrt(l)||1;for(let r=0;r<3;r++)N[v*3+r]/=l;}
   const s=src.primitives[o.p.pi],at={POSITION:put(P,'VEC3',34962,true),NORMAL:put(N,'VEC3',34962)};if(o.p.hasUV)at.TEXCOORD_0=put(Float32Array.from(o.U),'VEC2',34962);const n6=o.B.length,by=Buffer.alloc(Math.ceil(n6/2));o.B.forEach((b,t)=>{by[t>>1]|=(b&15)<<(4*(t&1));});
   return {attributes:at,indices:put(k>65535?Uint32Array.from(o.I):Uint16Array.from(o.I),'SCALAR',34963),material:s.material,mode:4,extras:{passes:by.toString('base64')}};});
  meshes.push({name:src.name,primitives:prims});n.mesh=meshes.length-1;});
 j.meshes=meshes;j.materials.forEach(m=>{m.doubleSided=true;});
 const recipe=L.CFG[w];
 const embedded=recipe.materials?.(j);
 (j.images||[]).forEach(im=>{
   if(embedded?.has(im)){ im.bufferView=view(embedded.get(im));return; }
   const v=g.j.bufferViews[im.bufferView], replacement=recipe.images?.[im.name];
   if(replacement){
     im.name=path.parse(replacement).name;
     im.mimeType='image/png';
     im.bufferView=view(fs.readFileSync(path.join(__dirname,replacement)));
   }else im.bufferView=view(g.bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength));
 });
 j.accessors=acc;j.bufferViews=bv;j.buffers=[{byteLength:at}];let js=Buffer.from(JSON.stringify(j));js=Buffer.concat([js,Buffer.alloc((4-js.length%4)%4,32)]);const h=Buffer.alloc(20),b=Buffer.alloc(8);h.write('glTF',0,'latin1');h.writeUInt32LE(2,4);h.writeUInt32LE(28+js.length+at,8);h.writeUInt32LE(js.length,12);h.write('JSON',16,'latin1');b.writeUInt32LE(at,0);b.write('BIN\0',4,'latin1');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.concat([h,js,b].concat(bufs)));}
