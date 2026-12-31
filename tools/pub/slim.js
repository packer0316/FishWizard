/* 減面＋貼圖重新排版。node slim.js <烘焙輸出資料夾> [node_modules]
 *
 * 讀 bake.js 寫的 Pub*.v.bin / .i.bin，照 cams.json（record.js 錄下的全部鏡位）做三件事，另外寫成 Pub*.s.v.bin / .s.i.bin，原檔不動：
 *   1. 刪掉任何鏡位、環境反射都看不到的面。
 *   2. 依畫面誤差合併面：頂點只刪不移，貼圖座標跟著原本的頂點走，不會拉扯；接縫兩側一起收，不會裂。
 *   3. 第 0 頁的貼圖從 2048 縮成 PAGE：每一塊照「整場戲裡它在畫面上多大」和「圖案有多細」（酒標、海報細，牆面平滑）分配格子，該清楚的維持原本的密度，其他縮小。
 *      寫出 map.bin（新貼圖每一格對到舊貼圖的哪裡、縮幾倍）、who.bin（屬於哪一塊）、own.bin（舊貼圖每一格屬於哪一塊），compose.py 照著搬。 */
'use strict';
const fs=require('fs'),path=require('path'),url=require('url'),see=require('./see'),[,,DIR,NM=path.join(__dirname,'..','node_modules')]=process.argv;
const PAGE=1536,EPS=[2.2,5],SLIP=.3,GAP=6,SMALL=.045,SEEN=3,THIN=4,PROBE=[.4,2.3,-.6];                  // 誤差幾像素（1080 高；平均佔 3000 像素以上的東西用前者、60 像素以下用後者）；貼圖滑動算幾成；兩塊之間空幾格；小東西的誤差不超過自己大小的幾成；最多只露出這麼多像素以下的面不要；比這個細（像素）的長條不准動；環境反射的拍攝點（pub.js 的 bakeEnv）
const CAMS=JSON.parse(fs.readFileSync(path.join(__dirname,'cams.json'),'utf8')),J=JSON.parse(fs.readFileSync(path.join(DIR,'bake.json'),'utf8')),NAMES=Object.keys(J.mesh),ZERO=NAMES.map(k=>k==='PubSolid'||k==='PubBrick');
const rd=(f,A)=>{const b=fs.readFileSync(path.join(DIR,f));return new A(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));},log=(...a)=>console.log('減面',...a);
/* raw.npz 裡第 0 頁四組光照加起來的亮度（立方根，跟存進貼圖的一樣）；np.savez 沒有壓縮，直接照位置讀 */
function light(W,H){
  const fd=fs.openSync(path.join(DIR,'raw.npz')),h=Buffer.alloc(30),out=new Float32Array(W*H),half=new Float32Array(65536);for(let i=0;i<65536;i++){const e=i>>10&31,m=i&1023;half[i]=(i>>15?-1:1)*(e?2**(e-15)*(1+m/1024):m*2**-24);}
  for(let o=0;;){if(fs.readSync(fd,h,0,30,o)<30||h.readUInt32LE(0)!==0x04034b50)break;const nl=h.readUInt16LE(26),el=h.readUInt16LE(28),n=Buffer.alloc(nl+el);fs.readSync(fd,n,0,nl+el,o+30);let size=h.readUInt32LE(18);if(size===0xffffffff)size=Number(n.readBigUInt64LE(nl+12));const at=o+30+nl+el,name=n.toString('utf8',0,nl).replace('.npy','');o=at+size;
    if(!J.groups.some(g=>name===g+'0'))continue;const b=Buffer.alloc(size);fs.readSync(fd,b,0,size,at);const a=new Uint16Array(b.buffer,b.byteOffset+size-W*H*6,W*H*3),k=name==='neon0'?J.neon0:1;for(let i=0;i<out.length;i++)out[i]+=k*(.2126*half[a[i*3]]+.7152*half[a[i*3+1]]+.0722*half[a[i*3+2]]);}
  fs.closeSync(fd);for(let i=0;i<out.length;i++)out[i]=Math.cbrt(Math.max(0,out[i])/J.range);return out;
}
/* 用編號相連的分成一塊一塊；key 不給就是同一個頂點才算相連 */
function groups(I,n,key){const par=Int32Array.from({length:n},(_,i)=>i),find=x=>{while(par[x]!==x)x=par[x]=par[par[x]];return x;};if(key){const M=new Map();for(let i=0;i<n;i++){const k=key(i);if(M.has(k))par[find(i)]=find(M.get(k));else M.set(k,i);}}
  for(let t=0;t<I.length;t+=3){const a=find(I[t]);par[find(I[t+1])]=a;par[find(I[t+2])]=find(a);}const id=new Map(),G=new Int32Array(I.length/3);for(let t=0;t<G.length;t++){const r=find(I[t*3]);if(!id.has(r))id.set(r,id.size);G[t]=id.get(r);}return {G,n:id.size};}
(async()=>{
  const V=[],I0=[],part=[],sway=[];let n=0;NAMES.forEach((k,q)=>{const v=rd(k+'.v.bin',Float32Array),i=rd(k+'.i.bin',Uint32Array);for(const x of v)V.push(x);for(const x of i)I0.push(x+n);for(let t=0;t<i.length/3;t++)part.push(q);n+=v.length/7;});
  const P=new Float32Array(n*3),UV=new Float32Array(n*2);for(let i=0;i<n;i++){for(let k=0;k<3;k++)P[i*3+k]=V[i*7+k];UV[i*2]=V[i*7+3];UV[i*2+1]=V[i*7+4];}
  // ---- 1. 看不到的面 ----
  const time=CAMS.reduce((s,c)=>s+c[8],0),c6=[[0,0,0,1],[0,1,0,0],[0,.70710678,0,.70710678],[0,-.70710678,0,.70710678],[.70710678,0,0,.70710678],[-.70710678,0,0,.70710678]].map(q=>Object.assign([...PROBE,...q,90],{H:256}));
  const a=await see(P,Uint32Array.from(I0),CAMS,8),b=await see(P,Uint32Array.from(I0),c6,1),I1=[],p1=[];
  for(let t=0;t<part.length;t++)if(a.max[t]>=SEEN||b.max[t]>=12){I1.push(I0[t*3],I0[t*3+1],I0[t*3+2]);p1.push(part[t]);}
  log('原本',part.length,'面，看得到的',p1.length);
  // ---- 2. 依畫面誤差合併 ----
  const {MeshoptSimplifier:S}=await import(url.pathToFileURL([path.join(__dirname,'..','slim_worlds','node_modules'),path.join(NM,'..','slim_worlds','node_modules'),NM].map(d=>path.join(d,'meshoptimizer','index.js')).find(f=>fs.existsSync(f))).href);await S.ready;
  const at=i=>Math.round(P[i*3]*5e3)+','+Math.round(P[i*3+1]*5e3)+','+Math.round(P[i*3+2]*5e3),chunk=groups(I1,n,at),{hist}=await see(P,Uint32Array.from(I1),CAMS,8,chunk.G,chunk.n),near=await see(P,Uint32Array.from(I1),CAMS,8),B=see.BINS,lists=Array.from({length:chunk.n},()=>[]);
  chunk.G.forEach((g,t)=>lists[g].push(t));const I2=[],p2=[];
  lists.forEach((ts,g)=>{
    const h=hist.subarray(g*B,g*B+B),tot=h.reduce((x,y)=>x+y,0);let s=0,px=0,top=0;for(let k=0;k<B;k++){s+=h[k];if(!px&&s>=.97*tot)px=2**((k+1)/4);}for(const t of ts)top=Math.max(top,near.ppm[t]);px=Math.max(px||60,top/3);const eps=EPS[0]+(EPS[1]-EPS[0])*Math.max(0,Math.min(1,Math.log(3000/Math.max(1,tot/time))/Math.log(50)));
    const id=new Map(),src=[],idx=[],q=[];let area=0,ua=0;const [w,h2]=J.pages[ZERO[p1[ts[0]]]?0:1];
    for(const t of ts){const v=[0,1,2].map(k=>I1[t*3+k]);for(const i of v){if(!id.has(i)){id.set(i,src.length);src.push(i);}idx.push(id.get(i));}const e=[0,1,2].map(k=>P[v[1]*3+k]-P[v[0]*3+k]),f=[0,1,2].map(k=>P[v[2]*3+k]-P[v[0]*3+k]);area+=.5*Math.hypot(e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]);ua+=.5*w*h2*Math.abs((UV[v[1]*2]-UV[v[0]*2])*(UV[v[2]*2+1]-UV[v[0]*2+1])-(UV[v[2]*2]-UV[v[0]*2])*(UV[v[1]*2+1]-UV[v[0]*2+1]));}
    const pos=new Float32Array(src.length*3),att=new Float32Array(src.length*3),wu=SLIP*px*Math.sqrt(area/Math.max(ua,1e-9));src.forEach((i,k)=>{for(let c=0;c<3;c++)pos[k*3+c]=P[i*3+c]*px;att[k*3]=UV[i*2]*w;att[k*3+1]=UV[i*2+1]*h2;att[k*3+2]=V[i*7+5];});
    const lock=new Uint8Array(src.length);for(let t=0;t<idx.length;t+=3){const v=idx.slice(t,t+3).map(i=>pos.subarray(i*3,i*3+3)),d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]),e=[d(v[0],v[1]),d(v[1],v[2]),d(v[2],v[0])],L=Math.max(...e),q=(e[0]+e[1]+e[2])/2,A=Math.sqrt(Math.max(0,q*(q-e[0])*(q-e[1])*(q-e[2])));if(L>12&&2*A/L<THIN&&L*L>16*A)lock[idx[t]]=lock[idx[t+1]]=lock[idx[t+2]]=1;}      // 細長的面（吊燈的線、燈條、畫框邊）不要動，少一點就會斷斷續續地閃
    const ext=S.getScale(pos,3)||1,tall=Math.max(...[0,1,2].map(c=>{let lo=1e9,hi=-1e9;for(let i=c;i<pos.length;i+=3){lo=Math.min(lo,pos[i]);hi=Math.max(hi,pos[i]);}return hi-lo;})),[r]=S.simplifyWithAttributes(Uint32Array.from(idx),pos,3,att,3,[wu/ext,wu/ext,.02*px/ext],lock,0,Math.min(eps,Math.max(.8,tall*SMALL)),['ErrorAbsolute','Prune']);
    const kind=new Map();for(const t of ts)for(let k=0;k<3;k++)kind.set(I1[t*3+k],p1[t]);for(let t=0;t<r.length;t+=3){I2.push(src[r[t]],src[r[t+1]],src[r[t+2]]);p2.push(kind.get(src[r[t]]));}
  });
  log('合併之後',p2.length,'面',JSON.stringify(Object.fromEntries(NAMES.map((k,q)=>[k,p2.filter(x=>x===q).length]))));
  // ---- 3. 第 0 頁重新排版 ----
  const [W,H]=J.pages[0],own=groups(I0,n),old=new Int32Array(W*H).fill(-1),isl=new Int32Array(n).fill(-1);for(let t=0;t<part.length;t++)if(ZERO[part[t]])for(let k=0;k<3;k++)isl[I0[t*3+k]]=own.G[t];
  const fillTri=(p,w,h,grow,set)=>{const [ax,ay,bx,by,cx,cy]=p,D=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax),x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5-grow)),x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5+grow)),y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5-grow)),y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5+grow)),sg=D<0?-1:1,E=[[ax,ay,bx,by],[bx,by,cx,cy],[cx,cy,ax,ay]].map(([x,y,u,v])=>{const l=Math.hypot(u-x,v-y)||1;return [-(v-y)/l*sg,(u-x)/l*sg,x,y];});
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let ok=true;for(const [a,b,u,v] of E)if(a*(x+.5-u)+b*(y+.5-v)<-grow-1e-4){ok=false;break;}if(ok)set(y*w+x);}};
  for(const grow of [0,.75,1.5])for(let t=0;t<part.length;t++)if(ZERO[part[t]]){const g=own.G[t];fillTri([0,1,2].flatMap(k=>[UV[I0[t*3+k]*2]*W,UV[I0[t*3+k]*2+1]*H]),W,H,grow,k=>{if(old[k]<0)old[k]=g;});}
  const z=[],zt=[];p2.forEach((p,t)=>{if(ZERO[p]){z.push(I2[t*3],I2[t*3+1],I2[t*3+2]);zt.push(t);}});const C=groups(z,n),R=await see(P,Uint32Array.from(I2),CAMS,8,(()=>{const g=new Int32Array(p2.length).fill(C.n);zt.forEach((t,i)=>g[t]=C.G[i]);return g;})(),C.n+1);
  const pc=Array.from({length:C.n},()=>({t:[],ar:0,ua:0,box:[1e9,1e9,-1e9,-1e9]}));for(let i=0;i<C.G.length;i++){const o=pc[C.G[i]],v=[0,1,2].map(k=>z[i*3+k]),u=v.map(q=>[UV[q*2]*W,UV[q*2+1]*H]);o.t.push(i);o.g=isl[v[0]];for(const [x,y] of u){o.box[0]=Math.min(o.box[0],x);o.box[1]=Math.min(o.box[1],y);o.box[2]=Math.max(o.box[2],x);o.box[3]=Math.max(o.box[3],y);}
    const e=[0,1,2].map(k=>P[v[1]*3+k]-P[v[0]*3+k]),f=[0,1,2].map(k=>P[v[2]*3+k]-P[v[0]*3+k]);o.ar+=.5*Math.hypot(e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]);o.ua+=.5*Math.abs((u[1][0]-u[0][0])*(u[2][1]-u[0][1])-(u[2][0]-u[0][0])*(u[1][1]-u[0][1]));}
  pc.forEach((o,g)=>{const h=R.hist.subarray(g*B,g*B+B),tot=h.reduce((x,y)=>x+y,0);let s=0;o.w=tot;o.den=Math.sqrt(o.ua/Math.max(o.ar,1e-9));o.need=0;for(let k=0;k<B;k++){s+=h[k];if(s>=.8*tot){o.need=2**((k+.5)/4);break;}}});
  // 圖案多細：跟自己周圍 3×3 平均差多少。細的多給、平滑的少給（最多差四倍）
  const Y=light(W,H),sum=new Float64Array(own.n),num=new Float64Array(own.n);for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x,g=old[i];if(g<0)continue;let s=0,c=0;for(const d of [-W-1,-W,-W+1,-1,1,W-1,W,W+1])if(old[i+d]===g){s+=Y[i+d];c++;}if(c<5)continue;sum[g]+=Math.abs(Y[i]-s/c);num[g]++;}
  const fine=pc.map(o=>sum[o.g]/Math.max(1,num[o.g])),mid=fine.map((f,i)=>[f,pc[i].ua]).sort((a,b)=>a[0]-b[0]);let half=0;const all=pc.reduce((s,o)=>s+o.ua,0),ref=mid.find(([f,u])=>(half+=u)>=all/2)[0];pc.forEach((o,i)=>{o.need*=Math.max(.6,Math.min(2.4,(fine[i]/ref)**.7));});
  const word=Math.ceil(PAGE/32);
  function pack(k){                                                              // k = 每個畫面像素最多給幾格；排不下回傳 null
    const occ=Array.from({length:PAGE},()=>new Uint32Array(word+1)),list=pc.map(o=>{let s=Math.min(1,k*o.need/o.den);const bw=o.box[2]-o.box[0],bh=o.box[3]-o.box[1];if(s<1)s=Math.max(s,Math.min(1,6/Math.max(bw,bh)));if(s>.97)s=1;return {o,s,bw,bh};}).sort((a,b)=>Math.max(b.bw,b.bh)*b.s-Math.max(a.bw,a.bh)*a.s);const start=new Map();
    for(const it of list){const {o,s}=it,x0=s===1?Math.floor(o.box[0])-1:o.box[0]-1/s,y0=s===1?Math.floor(o.box[1])-1:o.box[1]-1/s;let best=null;
      const w=Math.ceil((o.box[2]-x0)*s)+2,h=Math.ceil((o.box[3]-y0)*s)+2,m=new Uint8Array(w*h);for(const t of o.t)fillTri([0,1,2].flatMap(c=>[(UV[z[t*3+c]*2]*W-x0)*s,(UV[z[t*3+c]*2+1]*H-y0)*s]),w,h,GAP/2,q=>{m[q]=1;});
      for(const turn of w===h?[0]:[0,1]){const tw=turn?h:w,th=turn?w:h,rows=[];if(tw>PAGE||th>PAGE)continue;for(let y=0;y<th;y++){const r=new Uint32Array(Math.ceil(tw/32));for(let x=0;x<tw;x++)if(turn?m[(h-1-x)*w+y]:m[y*w+x])r[x>>5]|=1<<(x&31);rows.push(r);}
        const key=(tw>>2)+'x'+(th>>2),from=start.get(key)||0;let hit=null;
        for(let y=from;y+th<=PAGE&&!hit;y++){if(best&&y+th>=best.y+best.th)break;for(let x=0;x+tw<=PAGE;x++){const wd=x>>5,sh=x&31;let ok=true;for(let r=0;r<th&&ok;r++){const O=occ[y+r],q=rows[r];for(let c=0;c<q.length;c++){const v=q[c];if(!v)continue;if((O[wd+c]&(v<<sh))||(sh&&(O[wd+c+1]&(v>>>(32-sh))))){ok=false;break;}}}if(ok){hit={x,y,th,turn,rows};break;}}}
        if(hit){start.set(key,Math.max(0,hit.y-6));if(!best||hit.y+th<best.y+best.th)best=hit;}}
      if(!best)return null;best.rows.forEach((q,r)=>{const O=occ[best.y+r],wd=best.x>>5,sh=best.x&31;for(let c=0;c<q.length;c++){O[wd+c]|=q[c]<<sh;if(sh)O[wd+c+1]|=q[c]>>>(32-sh);}});Object.assign(it,{x0,y0,w,h,X:best.x,Y:best.y,turn:best.turn});}
    return list;
  }
  let k=1,L=null;{const area=k=>pc.reduce((s,o)=>s+o.ua*Math.min(1,k*o.need/o.den)**2,0);let lo=.01,hi=4;for(let i=0;i<40;i++){const m=(lo+hi)/2;if(area(m)>PAGE*PAGE*.80)hi=m;else lo=m;}k=lo;}
  for(;;k*=.965){L=pack(k);if(L)break;if(k<.05)throw Error('排不下');}
  const tot=pc.reduce((s,o)=>s+o.w,0);log('貼圖',PAGE,'每個畫面像素最多',k.toFixed(2),'格；畫面上維持原密度的',(L.reduce((s,i)=>s+(i.s===1?i.o.w:0),0)/tot*100).toFixed(0)+'%，平均縮成',(L.reduce((s,i)=>s+i.s*i.o.w,0)/tot).toFixed(2),'，共',L.length,'塊');
  // 新的貼圖座標、每一格從哪裡搬
  const map=new Float32Array(PAGE*PAGE*3),who=new Int32Array(PAGE*PAGE).fill(-1),nv=[];const newV=new Map();
  for(const it of L){const {o,s,x0,y0,h,X,Y,turn}=it,to=(u,v)=>{const x=(u-x0)*s,y=(v-y0)*s;return turn?[X+(h-y),Y+x]:[X+x,Y+y];},back=(x,y)=>{x-=X;y-=Y;return turn?[y/s+x0,(h-x)/s+y0]:[x/s+x0,y/s+y0];};
    for(const t of o.t){const c=[0,1,2].map(q=>{const i=z[t*3+q],[a,b]=to(UV[i*2]*W,UV[i*2+1]*H),key=i+'|'+it.X+','+it.Y;if(!newV.has(key)){newV.set(key,nv.length);nv.push([i,a/PAGE,b/PAGE]);}z[t*3+q]=-1-newV.get(key);return [a,b];});for(const grow of [0,GAP/2])fillTri(c.flat(),PAGE,PAGE,grow,q=>{if(who[q]>=0)return;const [x,y]=back(q%PAGE+.5,Math.floor(q/PAGE)+.5);who[q]=o.g;map[q*3]=x;map[q*3+1]=y;map[q*3+2]=1/s;});}}
  fs.writeFileSync(path.join(DIR,'map.bin'),Buffer.from(map.buffer));fs.writeFileSync(path.join(DIR,'who.bin'),Buffer.from(who.buffer));fs.writeFileSync(path.join(DIR,'own.bin'),Buffer.from(old.buffer));
  // ---- 寫出 ----
  const zi=new Map();zt.forEach((t,i)=>zi.set(t,i));const info={page:PAGE,mesh:{}};
  NAMES.forEach((name,q)=>{const vs=[],is=[],id=new Map();p2.forEach((p,t)=>{if(p!==q)return;for(let c=0;c<3;c++){const v=ZERO[q]?-1-z[zi.get(t)*3+c]:I2[t*3+c],key=v;if(!id.has(key)){id.set(key,vs.length/7);if(ZERO[q]){const [i,a,b]=nv[v];vs.push(P[i*3],P[i*3+1],P[i*3+2],a,b,V[i*7+5],V[i*7+6]);}else for(let j=0;j<7;j++)vs.push(V[v*7+j]);}is.push(id.get(key));}});
    fs.writeFileSync(path.join(DIR,name+'.s.v.bin'),Buffer.from(Float32Array.from(vs).buffer));fs.writeFileSync(path.join(DIR,name+'.s.i.bin'),Buffer.from(Uint32Array.from(is).buffer));info.mesh[name]={verts:vs.length/7,tris:is.length/3};});
  fs.writeFileSync(path.join(DIR,'slim.json'),JSON.stringify(info,null,1));log('頂點',JSON.stringify(info.mesh));
})().catch(e=>{console.error(e);process.exit(1);});
