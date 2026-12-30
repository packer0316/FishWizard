/* 攤平：決定場景的每一面在烘焙圖上放哪裡、放多大。
 *
 * 平常視角看得到的面，直接用平常鏡頭看到的樣子當版型（一個畫面像素對一格貼圖，透視也一樣），所以平常視角跟即時算的畫面一樣清楚。
 *   透視版型的座標要除以深度，每個頂點記 lit = [u·d, v·d, d]（d = 深度），著色器裡 uv = lit.xy / lit.z。
 * 只有開獎運鏡才看得到的面，攤在自己的平面上，密度看運鏡的鏡頭離它多近。
 * 站著不動、只轉頭的場景（cfg.free，雲巔石臺）：沒有固定的畫面邊界，每一塊各自從眼睛的方向攤平（t.H），地面分成正前方、兩側、背後三種密度。
 * 地面兩種都要顧：平常鏡頭看地面太斜，前後方向只有左右方向的四分之一清楚，運鏡靠近會糊，所以改用架高的假想鏡頭當版型。 */
'use strict';
const G=require('../slim_worlds/glb');
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=a=>Math.hypot(a[0],a[1],a[2]), unit=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
const axes=([x,y,z,w])=>[[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w)],[2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)],[2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)]];
/* 鏡頭 → 投影函式：回傳 [x 像素, y 像素（往上）, 深度]，以畫面高 900 為準，中心是 0 */
function lens(c){const [X,Y,Z]=axes(c.q),f=450/Math.tan(c.fov*Math.PI/360);
  const P=p=>{const d=sub(p,c.p),w=-dot(d,Z);return [dot(d,X)/w*f,dot(d,Y)/w*f,w];};P.f=f;P.p=c.p;P.local=p=>{const d=sub(p,c.p);return [dot(d,X),dot(d,Y),-dot(d,Z)];};return P;}

/* 三角形：c = 三個角 {p 世界座標, i 原本的三個頂點, w 比重} */
const corner=(m,a,b,c,w)=>({i:[a,b,c],w,p:[0,1,2].map(k=>m.W[a*3+k]*w[0]+m.W[b*3+k]*w[1]+m.W[c*3+k]*w[2])});
const mixed=(A,B,k)=>({i:A.i,w:A.w.map((v,j)=>v+(B.w[j]-v)*k),p:A.p.map((v,j)=>v+(B.p[j]-v)*k)});
/* 用平面切開多邊形（side(p) 的正負分兩邊）。端點的順序固定，相鄰兩面切在同一點，不會有縫 */
function cut(t,side){const s=t.c.map(v=>side(v.p)),n=s.length;if(!(Math.min(...s)<-1e-4&&Math.max(...s)>1e-4))return [t];
  const A=[],B=[];for(let i=0;i<n;i++){const a=t.c[i],b=t.c[(i+1)%n],x=s[i],y=s[(i+1)%n];if(x>=-1e-4)A.push(a);if(x<=1e-4)B.push(a);
    if((x>1e-4&&y<-1e-4)||(x<-1e-4&&y>1e-4)){const swap=a.p[0]-b.p[0]||a.p[1]-b.p[1]||a.p[2]-b.p[2],m=swap>0?mixed(b,a,y/(y-x)):mixed(a,b,x/(x-y));A.push(m);B.push(m);}}
  return [A,B].filter(P=>P.length>2).map(P=>Object.assign({},t,{c:P}));}
const fan=t=>{const P=t.c,o=[];if(P.length===3)return [t];for(let i=2;i<P.length;i++)o.push(Object.assign({},t,{c:[P[0],P[i-1],P[i]]}));return o;};

/* meshes：[{name,kind,two,W,I,near,tail,recv(p,n)}]；home：平常鏡頭 {p,q,fov}；cams：運鏡鏡位；cfg：{size, home 倍率, show 倍率} */
function layout(meshes,home,cams,cfg){
  const H=lens(home),EX=800*1.02,EY=450*1.03,log=[],free=cfg.free,HOMES=free?free.homes:[home],eye=home.p;
  const chunk=meshes.map(m=>free&&m.kind==='solid'?free.chunks(m):null),lenses=new Map(),lensOf=c=>{if(!c||!c.lens)return null;if(!lenses.has(c.id))lenses.set(c.id,lens(c.lens));return lenses.get(c.id);};
  /* 1. 拆成三角形，沿平常畫面的邊界切開；地面再切成小格，看不到的格子才能丟掉 */
  let tris=[];const key=p=>Math.round(p[0]*500)+','+Math.round(p[1]*500)+','+Math.round(p[2]*500);
  meshes.forEach((m,mi)=>{let list=[];for(let t=0;t<m.I.length;t+=3){const a=m.I[t],b=m.I[t+1],c=m.I[t+2];list.push({m:mi,src:t/3,near:m.near[t/3],tail:m.tail[t/3],leaf:m.kind==='leaf'||(m.windy&&m.windy(a,b,c)),c:[corner(m,a,b,c,[1,0,0]),corner(m,a,b,c,[0,1,0]),corner(m,a,b,c,[0,0,1])]});}
    if(m.kind!=='mover'&&!free){for(const [k,s,e] of [[0,1,EX],[0,-1,EX],[1,1,EY],[1,-1,EY]])list=[].concat(...list.map(t=>cut(t,p=>{const l=H.local(p);return s*l[k]*H.f-e*l[2];})));}
    if(free&&m.kind==='ground')for(const s of [1,-1])list=[].concat(...list.map(t=>cut(t,p=>s*p[0]-(.95*(eye[2]-p[2])+.5))));      // 正前方的扇形，跟兩側分開
    if(m.kind==='ground')for(let g=-60;g<=60;g+=free?1:2)list=[].concat(...list.map(t=>cut(t,p=>p[2]-g)));            // 地面的版型沿前後方向變化，一條一條切
    if(m.kind==='ground'||m.kind==='mover')list=[].concat(...list.map(fan));
    list=measure(list);
    tris=tris.concat(list);});
  function measure(list){return list.filter(t=>{const n=cross(sub(t.c[1].p,t.c[0].p),sub(t.c[2].p,t.c[0].p));t.area=len(n)/2;t.n=unit(n);t.mid=[0,1,2].map(k=>(t.c[0].p[k]+t.c[1].p[k]+t.c[2].p[k])/3);return t.area>1e-7;});}
  tris=[].concat(...tris.map(fan));measure(tris);
  const seen=(list,cs,h,opt)=>{const soup=meshes.map((m,mi)=>{const own=list.filter(t=>t.m===mi),W=new Float32Array(own.length*9),I=Uint32Array.from({length:own.length*3},(_,i)=>i);own.forEach((t,i)=>t.c.forEach((c,j)=>W.set(c.p,i*9+j*3)));return {W,I,alpha:m.kind==='leaf'||m.kind==='glass',two:m.two,own};}),flat=[].concat(...soup.map(s=>s.own));return [flat,G.scan(soup,cs,h,16/9,Object.assign({facing:true},opt,opt.each?{each:(...a)=>opt.each(flat,...a)}:{}))];};
  if(!free){ const [flat,hs]=seen(tris,[home],900,{near:.5}),cell=cfg.grid||100;tris=[];
    flat.forEach((t,i)=>{const l=t.c.map(c=>H(c.p)),px=Math.abs((l[1][0]-l[0][0])*(l[2][1]-l[0][1])-(l[1][1]-l[0][1])*(l[2][0]-l[0][0]))/2;
      if(meshes[t.m].kind!=='solid'||t.leaf||l.some(v=>!(v[2]>.5)||Math.abs(v[0])>EX*1.01||Math.abs(v[1])>EY*1.01)||px<5000||hs.max[i]>px*.75){tris.push(t);return;}
      let ps=[t];for(const k of [0,1]){const v=l.map(p=>p[k]),a=Math.floor(Math.min(...v)/cell),b=Math.ceil(Math.max(...v)/cell);for(let g=a+1;g<b;g++)ps=[].concat(...ps.map(q=>cut(q,p=>{const e=H.local(p);return (e[k]*H.f-g*cell*e[2])/50;})));}
      ps.forEach(q=>tris.push(...fan(Object.assign(q,{cutup:true}))));});
    tris=measure(conform(tris)); }
  else tris.forEach(t=>{const c=chunk[t.m]&&chunk[t.m](t.src);if(c){t.chunk=c.id;t.H=lensOf(c);}else{const z=eye[2]-t.mid[2];t.part=z<.5?'b':Math.abs(t.mid[0])<.95*z+.5?'c':t.mid[0]<0?'l':'r';}});
  /* 切點補到相鄰的面上：同一條邊的兩側要有一樣的頂點，不然會有細縫 */
  function conform(list){const E=new Map(),pts=(t,k)=>[t.c[(k+1)%3],t.c[(k+2)%3]],src=t=>{const m=meshes[t.m],i=t.src*3;return [0,1,2].map(j=>{const v=m.I[i+j]*3;return [m.W[v],m.W[v+1],m.W[v+2]];});};
    const edge=(t,k)=>{const s=src(t),a=s[(k+1)%3],b=s[(k+2)%3],x=key(a),y=key(b);return x<y?[x+'|'+y,a,b]:[y+'|'+x,b,a];},on=(a,b,p)=>{const d=sub(b,a);return dot(sub(p,a),d)/dot(d,d);};
    list.forEach(t=>t.c.forEach(c=>c.w.forEach((w,k)=>{if(Math.abs(w)>1e-7||c.w.some(v=>v>1-1e-7))return;const [e,a,b]=edge(t,k),u=on(a,b,c.p);if(!E.has(e))E.set(e,[]);const l=E.get(e);if(!l.some(v=>Math.abs(v-u)<1e-5))l.push(u);})));
    const out=[];for(let t of list){const todo=[t];while(todo.length){t=todo.pop();let hit=false;
        for(let i=0;i<3&&!hit;i++){const A=t.c[i],B=t.c[(i+1)%3];for(let k=0;k<3&&!hit;k++){if(Math.abs(A.w[k])>1e-7||Math.abs(B.w[k])>1e-7)continue;const [e,a,b]=edge(t,k),l=E.get(e);if(!l)continue;const u=on(a,b,A.p),v=on(a,b,B.p),m=l.find(x=>x>Math.min(u,v)+1e-5&&x<Math.max(u,v)-1e-5);if(m===undefined)continue;
          const M=mixed(A,B,(m-u)/(v-u)),C=t.c[(i+2)%3];todo.push(Object.assign({},t,{c:[A,M,C]}),Object.assign({},t,{c:[M,B,C]}));hit=true;}}
        if(!hit)out.push(t);}}
    return out;}
  /* 2. 每一面在哪些鏡頭看得到 */
  const [flat,hs]=seen(tris,HOMES,900,{near:.5}),CLOSE=free?HOMES:G.HOME;cams=cams.concat(CLOSE);flat.forEach((t,i)=>{t.home=hs.max[i];t.show=0;t.sum=0;t.cnt=0;t.best=0;t.eye=null;});
  const film=cams.map(c=>cfg.wide?Object.assign({},c,{real:c.fov,fov:c.fov+cfg.wide}):c),deck=new Set(),far=(flat,c,id,z,W,Hh,cnt)=>{const f=450/Math.tan((c.real||c.fov)*Math.PI/360);for(let i=0;i<cnt.length;i++){if(cnt[i]<2)continue;const t=flat[i],d=Math.max(1.2,Math.min(...t.c.map(v=>len(sub(v.p,c.p))),len(sub(t.mid,c.p)))),s=f/d;t.sum+=s;t.cnt++;if(s>t.show)t.show=s;if(cnt[i]>t.best){t.best=cnt[i];t.eye=c;}}};
  seen(tris,film,270,{near:.2,each:(flat,c,id,z,W,Hh,cnt)=>{if(!free&&!deck.has(c))for(let i=0;i<cnt.length;i++)if(cnt[i]&&flat[i].tail){deck.add(c);break;}far(flat,c,id,z,W,Hh,cnt);}});
  /* 表演時露台常常會藏起來（各場景的 update），所以拍得到露台的鏡位要再看一次「沒有露台」的樣子，它後面、底下的地面才不會缺角 */
  if(deck.size)seen(tris.filter(t=>!t.tail),[...deck],270,{near:.2,each:far});
  seen(tris,CLOSE,900,{near:.5,each:(flat,c,id,z,W,Hh,cnt)=>{for(let i=0;i<cnt.length;i++)if(cnt[i])flat[i].close=true;}});   // 平常視角（含晃動、推拉）看得到的
  flat.forEach(t=>{const m=meshes[t.m];t.close=t.close||t.home>0;t.close=m.kind==='mover'||(m.seg?!!t.near&&(!t.cutup||t.close):t.close);t.need=t.cnt?.5*(t.show+t.sum/t.cnt):0;                      // 運鏡時每公尺幾個像素
    t.recv=!!m.recv&&m.recv(t.mid,t.n);const see=t.H||H,l=t.c.map(c=>see(c.p)),inside=free?!!t.H&&l.every(v=>v[2]>.5&&Math.abs(v[0])<see.f*1.6&&Math.abs(v[1])<see.f*1.6):l.every(v=>v[2]>.5&&Math.abs(v[0])<EX*1.002&&Math.abs(v[1])<EY*1.002);
    const ar=((l[1][0]-l[0][0])*(l[2][1]-l[0][1])-(l[1][1]-l[0][1])*(l[2][0]-l[0][0]))/2;t.px=Math.abs(ar);
    t.group=m.kind==='mover'?'flat':m.kind==='ground'&&free?'ground':m.kind==='ground'&&(t.home>0||!t.cnt)?(t.home>0?'ground':'drop'):inside&&t.home>0&&(m.two||ar>0)&&t.px>.05?'home':'flat';
    t.page=0;t.kind=t.leaf&&m.kind!=='mover'?'leaf':m.kind==='glass'||m.kind==='mover'?m.kind:t.recv||m.kind==='ground'?'floor':'solid';if(t.kind==='floor')t.page=1;});
  const live=flat.filter(t=>t.group!=='drop');
  /* 3. 分塊 */
  let charts=[],show=0,groundLog='';
  function links(list){const E=new Map();list.forEach(t=>{t.near3=[];const k=t.c.map(c=>key(c.p));for(let i=0;i<3;i++){const a=k[i],b=k[(i+1)%3],e=a<b?a+'|'+b:b+'|'+a;if(!E.has(e))E.set(e,[]);E.get(e).push(t);}});E.forEach(l=>{if(l.length<9)l.forEach(a=>l.forEach(b=>{if(a!==b)a.near3.push(b);}));});}
  /* 在 1 像素的格子上檢查有沒有疊到同一塊裡的別的面 */
  function sheet(){const M=new Set();return {free(P){let ok=true;raster(P,1,(x,y)=>{if(M.has(x*65536+y)){ok=false;return true;}},-.02);return ok;},put(P){raster(P,1,(x,y)=>{M.add(x*65536+y);},-.02);}};}
  function grow(list,project,join){links(list);const left=new Set(list.slice().sort((a,b)=>b.sort-a.sort));for(const seed of left){left.delete(seed);const ch={t:[seed]},S=sheet(),pr=project(seed,ch);seed.uv=seed.c.map(c=>pr(c.p));S.put(seed.uv);const q=[seed];
      while(q.length){const t=q.shift();for(const n of t.near3){if(!left.has(n)||!join(ch,t,n))continue;const uv=n.c.map(c=>pr(c.p));if(uv.some(v=>!(v[2]>0)))continue;if(!S.free(uv))continue;n.uv=uv;S.put(uv);left.delete(n);ch.t.push(n);q.push(n);}}
      charts.push(ch);yieldTo(ch,seed);}
    function yieldTo(ch,seed){ch.kind=seed.kind;ch.m=seed.m;ch.group=seed.group;ch.page=seed.page;}}
  function split(page){const by=new Map();charts=[];live.forEach(t=>{if(t.page!==page)return;const k=t.m+'/'+t.group+'/'+t.kind+'/'+(t.chunk===undefined?'':t.chunk)+(t.part||'');if(!by.has(k))by.set(k,[]);by.get(k).push(t);});
  for(const list of by.values()){const g=list[0].group;
    if(g==='home'){list.forEach(t=>{t.sort=t.px;t.eye=home;});grow(list,s=>s.H||H,()=>true);}
    else if(g==='ground'){list.forEach(t=>{t.eye=home;});ground(list);}
    else{
      const DMAX=cfg.cap||150;
      list.forEach(t=>{t.sort=t.area;let D=Math.min(DMAX,t.need*show);if(t.home>0||meshes[t.m].kind==='mover'){const d=len(sub(t.mid,home.p));D=Math.max(D,Math.min(DMAX*(meshes[t.m].anchor?2:1),H.f/d*(meshes[t.m].anchor?1.7:1)));}t.D=t.cnt||t.home>0||meshes[t.m].kind==='mover'?Math.max(.2,D):Math.max(t.leaf?6:0,3/Math.sqrt(t.area*2+.01));if(!t.eye||t.home>0||meshes[t.m].kind==='mover'||(cfg.fixed||[]).includes(meshes[t.m].name))t.eye=home;const see=meshes[t.m].two&&!meshes[t.m].anchor?Math.sign(dot(t.n,sub(t.eye.p,t.mid)))||1:1;t.v=t.n.map(x=>x*see);});
      grow(list,(s,ch)=>{ch.n=s.v;ch.D=s.D;ch.eye=s.eye;const n=s.v,up=Math.abs(n[1])>.92?[0,0,n[1]>0?-1:1]:[0,1,0],V=unit(sub(up,n.map(x=>x*dot(n,up)))),U=cross(V,n);return p=>[dot(p,U)*s.D,dot(p,V)*s.D,1];},
        (ch,t,n)=>dot(ch.n,n.v)>.80&&n.D<ch.D*1.8&&n.D>ch.D*.45);
      }
  }
    return charts;}
  /* 地面：左右方向跟平常鏡頭一樣（遠的地方窄），前後方向照平常鏡頭與運鏡兩者之中要求比較高的，一條一條累加 */
  function ground(list){const part=list[0].part,near=part==='c'?free.near:part?5:6,side=part==='b'?0:part&&part!=='c'?.55:1,least=free?8:0,f=H.f*side,bins=new Map(),at=z=>Math.round(z*2);      // side：兩側少看、背後幾乎不看，密度打折
    list.forEach(t=>{const zs=t.c.map(c=>c.p[2]),z0=at(Math.min(...zs)),z1=at(Math.max(...zs));for(let i=z0;i<z1;i++){const b=bins.get(i)||{need:0,m2:0,y:t.mid[1]};b.need+=Math.min(cfg.cap||150,t.need)*t.area;b.m2+=t.area;bins.set(i,b);}});
    const keys=[...bins.keys()].sort((a,b)=>b-a),depth=z=>Math.max(H.local([0,0,z])[2],near);let v=0,want=0;const V=new Map([[keys[0]+1,0]]),wide=new Map();
    for(let i=keys[0];i>=keys[keys.length-1];i--){const b=bins.get(i),d=depth(i/2+.25);if(b)want=b.need/b.m2*show;v+=.5*Math.max(f*home.p[1]/(d*d),want,least);V.set(i,v);wide.set(i,want);}
    const look=(M,z)=>{const x=z*2,a=Math.floor(x),k=x-a,p=M.get(a),q=M.get(a+1);return p===undefined?q:q===undefined?p:p+(q-p)*k;};
    const X=z=>Math.max(f/depth(z),look(wide,Math.min(z,keys[0]/2))||0,least);
    const ch={t:list,kind:list[0].kind,m:list[0].m,group:'ground',page:1};list.forEach(t=>{t.uv=t.c.map(({p})=>[p[0]*X(p[2]),look(V,p[2]),1]);});charts.push(ch);groundLog='，前後 '+v.toFixed(0)+' 格';ch.eye=null;}
  /* 4. 排版：兩張圖各排各的。先試運鏡最清楚的倍率，平常視角不夠清楚就讓運鏡讓步 */
  const pad=1.1,CELL=2;
  function shape(ch,k){const s=ch.s=k*ch.grow,rows=new Map();ch.t.forEach(t=>{const P=t.uv.map(v=>[((v[0]-ch.x0)*s+2)/CELL,((v[1]-ch.y0)*s+2)/CELL]);raster(P,1,(x,y)=>{const r=rows.get(y);if(!r)rows.set(y,new Set([x]));else r.add(x);},pad/CELL,true);});
    ch.cw=0;ch.ch=0;ch.spans=[];ch.cells=0;for(const [y,r] of rows){const xs=[...r].sort((a,b)=>a-b);let a=xs[0],b=a;const push=()=>{ch.spans.push([y,a,b+1]);ch.cells+=b+1-a;};for(let i=1;i<xs.length;i++){if(xs[i]===b+1)b++;else{push();a=b=xs[i];}}push();ch.cw=Math.max(ch.cw,b+1);ch.ch=Math.max(ch.ch,y+1);}ch.spans.sort((p,q)=>(q[2]-q[1])-(p[2]-p[1]));}
  function pack(list,k,nw,nh){list.forEach(ch=>shape(ch,k));const sum=list.reduce((a,c)=>a+c.cells,0);if(sum>nw*nh||list.some(c=>c.cw>nw||c.ch>nh))return false;const order=list.slice().sort((a,b)=>b.cw*b.ch-a.cw*a.ch||b.cells-a.cells),used=new Uint8Array(nw*nh),next=new Int32Array(nh*(nw+1)).fill(nw+1e6);   // next：這一格右邊最近的已佔用格
    const from=new Map();
    for(const ch of order){const sig=Math.ceil(ch.cw/3)+'x'+Math.ceil(ch.ch/3);let [sx,sy]=from.get(sig)||[0,0],ok=false;
      out:for(let y=sy;y+ch.ch<=nh;y++){for(let x=y===sy?sx:0;x+ch.cw<=nw;){let jump=0;for(const [r,a,b] of ch.spans){const nx=next[(y+r)*(nw+1)+x+a];if(nx<x+b){let e=nx;while(e<nw&&used[(y+r)*nw+e])e++;jump=e-(x+a);break;}}if(!jump){ch.ox=x;ch.oy=y;ok=true;break out;}x+=Math.max(1,jump);}}
      if(!ok)return false;if(ch.cells<60)from.set(sig,[ch.ox,ch.oy]);
      const touched=new Set();for(const [r,a,b] of ch.spans){const y=ch.oy+r;used.fill(1,y*nw+ch.ox+a,y*nw+ch.ox+b);touched.add(y);}
      for(const y of touched){let last=nw+1e6;for(let x=nw-1;x>=0;x--){if(used[y*nw+x])last=x;next[y*(nw+1)+x]=last;}}}
    return true;}
  const pages=cfg.pages.map(([w,h],page)=>{const nw=w/CELL,nh=h/CELL;let got=null;
    for(show of cfg.show){split(page).forEach(ch=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;ch.t.forEach(t=>t.uv.forEach(v=>{x0=Math.min(x0,v[0]);y0=Math.min(y0,v[1]);x1=Math.max(x1,v[0]);y1=Math.max(y1,v[1]);}));Object.assign(ch,{x0,y0,w:x1-x0,h:y1-y0});ch.grow=Math.max(1,2.5/Math.max(ch.w,ch.h,.01));});
      charts.forEach(ch=>shape(ch,1));let k=Math.min(cfg.home[page],Math.sqrt(nw*nh*.92/charts.reduce((a,c)=>a+c.cells,0))),i=0;if(got&&k<got.k*1.03)continue;
      while(i++<9&&!pack(charts,k,nw,nh))k*=.96;if(i>9)continue;
      if(!got||k>got.k*1.02)got={k,show,charts:charts.map(ch=>({ch,s:ch.s,ox:ch.ox,oy:ch.oy,spans:ch.spans,cells:ch.cells,uv:ch.t.map(t=>t.uv),eye:ch.eye}))};
      if(k>=cfg.good[page])break;}
    if(!got)throw Error('第 '+page+' 張排不下');
    const owner=new Int32Array(nw*nh).fill(-1);charts=got.charts.map(o=>Object.assign(o.ch,{s:o.s,ox:o.ox,oy:o.oy,spans:o.spans,cells:o.cells}));got.charts.forEach(o=>o.ch.t.forEach((t,i)=>{t.uv=o.uv[i];}));
    charts.forEach((ch,i)=>ch.spans.forEach(([r,a,b])=>owner.fill(i,(ch.oy+r)*nw+ch.ox+a,(ch.oy+r)*nw+ch.ox+b)));
    /* 每個角的烘焙座標：lit = [u·d, v·d, d]，d = 深度（同一塊裡最大是 1）。顯示卡內插的是立體空間裡的值，乘上深度才會是直線變化 */
    charts.forEach(ch=>{let far=0;ch.t.forEach(t=>t.uv.forEach(v=>{far=Math.max(far,v[2]);}));ch.t.forEach(t=>{t.lit=t.uv.map(v=>{const u=((v[0]-ch.x0)*ch.s+2+ch.ox*CELL)/w,z=((v[1]-ch.y0)*ch.s+2+ch.oy*CELL)/h,d=v[2]/far;return [u*d,z*d,d];});if(ch.eye)t.eye=ch.eye;});});
    const part=g=>(charts.filter(c=>c.group===g).reduce((a,c)=>a+c.cells,0)/nw/nh*100).toFixed(0);
    log.push((page?'地面 ':'建築 ')+w+'×'+h+'：'+charts.length+' 塊，平常視角 1 像素 '+got.k.toFixed(2)+' 格、運鏡 '+got.show+' 格，用掉 '+(charts.reduce((a,c)=>a+c.cells,0)/nw/nh*100).toFixed(0)+'%（平常 '+part('home')+'、地面 '+part('ground')+'、運鏡 '+part('flat')+'）'+(page?groundLog:''));
    return {w,h,owner,charts,CELL,k:got.k};});
  log.unshift('面 '+live.length+'（丟掉 '+(flat.length-live.length)+'）');
  return {tris:live,pages,log};
}
/* 把三角形畫到格子上。grow：往外多畫幾格（負的 = 縮進去）；touch：只要碰到就算 */
function raster(P,s,fn,grow,touch){let [a,b,c]=P;const D=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(!touch&&Math.abs(D)<1e-9)return;if(D<0)[b,c]=[c,b];const g=grow||0,h=touch?.5:0;
  const x0=Math.floor(Math.min(a[0],b[0],c[0])-g),x1=Math.floor(Math.max(a[0],b[0],c[0])+g),y0=Math.floor(Math.min(a[1],b[1],c[1])-g),y1=Math.floor(Math.max(a[1],b[1],c[1])+g);
  const E=[[a,b],[b,c],[c,a]].map(([p,q])=>{const dx=q[0]-p[0],dy=q[1]-p[1],l=Math.hypot(dx,dy)||1e-9;return [-dy/l,dx/l,(dy*p[0]-dx*p[1])/l+g+(touch?h*(Math.abs(dx)+Math.abs(dy))/l:0)];});
  for(let y=Math.max(touch?0:-1e6,y0);y<=y1;y++)for(let x=Math.max(touch?0:-1e6,x0);x<=x1;x++){const X=x+.5,Y=y+.5;if(E.every(e=>e[0]*X+e[1]*Y+e[2]>=0)&&fn(x,y))return;}}
module.exports={layout,lens};
