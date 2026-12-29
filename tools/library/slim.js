'use strict';
/* 刪掉看不到的面，並把魔法書、書座依畫面像素誤差減面。工具沿用 tools/slim_worlds。 */
const path=require('path'), Module=require('module');
const G=require('../slim_worlds/glb');
const CAMS=require('./cams.json').flatMap(([x,y,z,a,b,c,d,fov])=>[{p:[x,y,z],q:[a,b,c,d],fov:fov+3},{p:[-x,y,z],q:[a,-b,-c,d],fov:fov+3}]);
// 烘地板光澤時從地板下方往上拍：鏡像的遊戲鏡頭。只要大略的形狀，小面不管
const MIRROR=[G.look([0,-6.9,15.8],[0,-3.72,0],60)];
const HEIGHT=432, tick=[0,.9,1.8,2.7,3.6,4.5,5.4,6.3];
const mat=(p,q)=>G.local({translation:p,rotation:q});
const euler=(x,y,z)=>{const c=[x,y,z].map(v=>Math.cos(v/2)),s=[x,y,z].map(v=>Math.sin(v/2));return [s[0]*c[1]*c[2]+c[0]*s[1]*s[2],c[0]*s[1]*c[2]-s[0]*c[1]*s[2],c[0]*c[1]*s[2]+s[0]*s[1]*c[2],c[0]*c[1]*c[2]-s[0]*s[1]*s[2]];};
const move=(W,m)=>{const o=new Float32Array(W.length);for(let i=0;i<W.length;i+=3)for(let r=0;r<3;r++)o[i+r]=m[r]*W[i]+m[4+r]*W[i+1]+m[8+r]*W[i+2]+m[12+r];return o;};
/* js/library.js 裡魔法書的飄動、浮書的翻轉（同一組式子） */
const tome=t=>mat([0,6.99+.14*Math.sin(t*1.4),-28],euler(-.295+.029*Math.sin(t*1.04),.056*Math.sin(.78*t),.028*Math.sin(.93*t)));
const ANCHORS=[[-10.65,10.60,-30],[-8.37,8.72,-29.35],[8.46,8.62,-29.64],[10.86,10.68,-31]];
function folio(P,t){
  const o=new Float32Array(P.length);
  for(let i=0;i<P.length;i+=3){
    const x=P[i],a=ANCHORS[x<0?(x<-9.56?0:1):(x<9.66?2:3)],ph=t*1.75+a[0];
    const s=.65+.21*Math.sin(ph*.82),b=.44*Math.sin(ph*.57)*Math.sign(a[0]);
    let [u,v,w]=[P[i]-a[0],P[i+1]-a[1],P[i+2]-a[2]];
    [v,w]=[Math.cos(s)*v-Math.sin(s)*w,Math.sin(s)*v+Math.cos(s)*w];
    [u,v]=[Math.cos(b)*u-Math.sin(b)*v,Math.sin(b)*u+Math.cos(b)*v];
    o.set([a[0]+u+.12*Math.sin(ph),a[1]+v+.29*Math.cos(ph),a[2]+w+.22*Math.cos(ph*.48)],i);
  }
  return o;
}
const tris=p=>p.I.length/3;
/* 每一面在各鏡位最多佔幾像素（換算成 1080 高）。list 裡 test 以外的只負責擋住後面 */
function seen(list,cams,H,scale){
  const r=G.scan(list,cams,H,2.4);
  return list.map(p=>Float32Array.from(r.max.subarray(p.base,p.base+tris(p)),v=>v*scale));
}
module.exports=async function(doc,groups,full){
  const report={}, root=doc.getRoot();
  const node=n=>root.listNodes().find(x=>x.getName()===n), prim=n=>node(n).getMesh().listPrimitives()[0];
  const load=n=>{const p=prim(n),a=s=>Float32Array.from(p.getAttribute(s).getArray());return {name:n,P:a('POSITION'),Nr:a('NORMAL'),UV:a('TEXCOORD_0'),I:Uint32Array.from(p.getIndices().getArray())};};
  const book=load('Grimoire'), desk=load('Lectern');
  const deskAt=mat(node('Lectern').getTranslation(),node('Lectern').getRotation());
  desk.W=move(desk.P,deskAt);
  report.Grimoire={before:tris(book)};report.Lectern={before:tris(desk)};
  const still=Object.entries(groups).filter(([n])=>!/Balcony|Folios/.test(n)).map(([name,g])=>({name,W:Float32Array.from(g.p),I:Uint32Array.from(g.indices)}));
  if(!full){
    // 會動的書取幾個時刻，任何一刻看得到就留著
    const some=CAMS.filter((c,i)=>i%4<2);
    book.see=new Float32Array(tris(book));desk.see=new Float32Array(tris(desk));
    for(const t of tick){
      book.W=move(book.P,tome(t));
      const L=[book,desk].concat(still.map(p=>Object.assign({},p)));
      for(const [cams,H,k] of [[G.HOME.filter((c,i)=>i%4===0),720,2.25],[some.filter((c,i)=>(i>>1)%tick.length===tick.indexOf(t)),HEIGHT,6.25]]){
        const [a,b]=seen(L,cams,H,k);
        a.forEach((v,i)=>{book.see[i]=Math.max(book.see[i],v);});b.forEach((v,i)=>{desk.see[i]=Math.max(desk.see[i],v);});
      }
    }
  }
  const {MeshoptSimplifier:S}=await import(require('url').pathToFileURL(Module.createRequire(path.join(__dirname,'../slim_worlds/index.js')).resolve('meshoptimizer')).href);
  await S.ready;
  for(const [m,scale,eps] of [[book,35,1.8],[desk,35,1.8]]){
    if(!full)simplify(S,m,scale,eps);
    const p=prim(m.name),acc=(type,a)=>doc.createAccessor().setType(type).setArray(a).setBuffer(root.listBuffers()[0]);
    p.setIndices(acc('SCALAR',Uint16Array.from(m.I))).setAttribute('POSITION',acc('VEC3',m.P)).setAttribute('NORMAL',acc('VEC3',m.Nr)).setAttribute('TEXCOORD_0',acc('VEC2',m.UV));
    report[m.name].after=tris(m);
  }
  // 固定的木作、石材、燈具、露台
  book.W=move(book.P,tome(0));desk.W=move(desk.P,deskAt);
  const terrace={name:'Balcony',W:Float32Array.from(groups.Balcony.p),I:Uint32Array.from(groups.Balcony.indices)};
  const folios={name:'Folios',W:Float32Array.from(groups.Folios.p),I:Uint32Array.from(groups.Folios.indices)};
  const keep=p=>{
    const g=groups[p.name],n=tris(p);report[p.name]={before:n,after:n};
    if(full||p.name==='Pavement'||p.name==='Vista')return;
    const out=[];for(let t=0;t<n;t++)if(p.see[t]>0)out.push(p.I[t*3],p.I[t*3+1],p.I[t*3+2]);
    // 只留用到的頂點
    const map=new Map(),q={indices:[],p:[],n:[],uv:[],c:[]};
    for(const v of out){
      if(!map.has(v)){map.set(v,map.size);for(const [k,w] of [['p',3],['n',3],['uv',2],['c',3]])for(let i=0;i<w;i++)q[k].push(g[k][v*w+i]);}
      q.indices.push(map.get(v));
    }
    Object.assign(g,q);report[p.name].after=out.length/3;
  };
  if(!full){
    const wide=still.concat([book,desk]), scan=(L,n)=>{
      const a=seen(L,G.HOME,1080,1),b=seen(L,CAMS,n>1?HEIGHT:HEIGHT/2,n>1?6.25:25),c=seen(L,MIRROR,540,4);
      for(let i=0;i<n;i++)L[i].see=a[i].map((v,t)=>Math.max(v,b[i][t]>6.25*1.5?b[i][t]:0,c[i][t]>160?c[i][t]:0));
    };
    scan(wide,still.length);
    // 露台在鏡頭移到它後面時會藏起來，所以不讓它擋住別的東西；它自己另外掃
    scan([terrace].concat(still,book,desk),1);
    folios.see=new Float32Array(tris(folios));
    for(const t of tick){
      const L=[Object.assign({},folios,{W:folio(folios.W,t)})].concat(still);
      for(const [cams,H,k] of [[G.HOME.filter((c,i)=>i%4===0),720,2.25],[CAMS.filter((c,i)=>i%3===0),270,16]])seen(L,cams,H,k)[0].forEach((v,i)=>{folios.see[i]=Math.max(folios.see[i],v);});
    }
  }
  still.concat([terrace,folios]).forEach(keep);
  return report;
};
/* 減面：px = 平常鏡頭裡一公尺幾像素，eps = 允許幾像素的誤差。看不到的面先刪掉 */
function simplify(S,m,px,eps){
  const I=[];for(let t=0;t<tris(m);t++)if(m.see[t]>0)I.push(m.I[t*3],m.I[t*3+1],m.I[t*3+2]);
  // 同一點、同一貼圖座標的頂點合一
  const key=new Map(),map=new Uint32Array(m.P.length/3),P=[],A=[];
  for(let v=0;v<map.length;v++){
    const k=[0,1,2].map(i=>Math.round(m.P[v*3+i]*4e3)).join()+'|'+[0,1].map(i=>Math.round(m.UV[v*2+i]*4e3)).join()+'|'+[0,1,2].map(i=>Math.round(m.Nr[v*3+i]*8)).join();
    if(!key.has(k)){key.set(k,P.length/3);P.push(m.P[v*3]*px,m.P[v*3+1]*px,m.P[v*3+2]*px);A.push(m.Nr[v*3],m.Nr[v*3+1],m.Nr[v*3+2],m.UV[v*2],m.UV[v*2+1]);}
    map[v]=key.get(k);
  }
  const J=Uint32Array.from(I,v=>map[v]),Q=Float32Array.from(P),B=Float32Array.from(A),ext=S.getScale(Q,3);
  const w=[1.6/ext,1.6/ext,1.6/ext,900/ext,900/ext];
  // 貼圖接縫（同一個位置、兩組貼圖座標）不准合併，不然書口會冒出深色的三角形
  const at=new Map(),lock=new Uint8Array(Q.length/3);
  for(let v=0;v<lock.length;v++){const k=[0,1,2].map(i=>Math.round(Q[v*3+i]*50)).join();if(!at.has(k))at.set(k,[]);at.get(k).push(v);}
  for(const o of at.values())if(o.some(v=>Math.hypot(B[v*5+3]-B[o[0]*5+3],B[v*5+4]-B[o[0]*5+4])>2e-3))o.forEach(v=>{lock[v]=2;});
  const [n,err]=S.simplifyWithUpdate(J,Q,3,B,5,w,lock,0,eps,['ErrorAbsolute','Prune','Permissive']);
  const out={P:[],Nr:[],UV:[],I:[]},to=new Map();
  for(const v of J.subarray(0,n)){
    if(!to.has(v)){to.set(v,to.size);const N=[B[v*5],B[v*5+1],B[v*5+2]],l=Math.hypot(...N)||1;out.P.push(Q[v*3]/px,Q[v*3+1]/px,Q[v*3+2]/px);out.Nr.push(...N.map(x=>x/l));out.UV.push(B[v*5+3],B[v*5+4]);}
    out.I.push(to.get(v));
  }
  console.log(m.name,tris(m),'→ 看得到',I.length/3,'→',n/3,'誤差',err.toFixed(2),'像素');
  m.P=Float32Array.from(out.P);m.Nr=Float32Array.from(out.Nr);m.UV=Float32Array.from(out.UV);m.I=Uint32Array.from(out.I);
}
