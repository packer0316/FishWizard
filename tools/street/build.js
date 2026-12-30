/* 街道原始模型。定版時再執行 node tools/lit_worlds street。
 *   node tools/street/build.js            所有鏡頭都看不到的面會刪掉（slim.js），開獎運鏡改過要先跑 node tools/library/record.js
 *   node tools/street/build.js --full     全部留著，檢查形狀用；加 --list 列出每個物件剩幾面
 * 以公尺建造店舖與跨街拱橋，商鋪頂 4.30、公寓層約 3.5、門高約 2.85、路緣 0.17。
 * 店面用立面圖逐區貼合，樓板、窗檯、山牆、柱子、路緣與拱橋用各自的剖面放樣。 */
'use strict';
const fs = require('fs'), path = require('path'), slim = require('./slim');
const FULL=process.argv.includes('--full'), LIST=process.argv.includes('--list');
const {Document, NodeIO} = require('@gltf-transform/core');
const {EXTTextureWebP} = require('@gltf-transform/extensions');
const {Vector3} = require('three');
const io = new NodeIO().registerExtensions([EXTTextureWebP]);
const output = path.resolve(__dirname, '../lit_worlds/source');
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('street');
doc.createExtension(EXTTextureWebP).setRequired(true);
const groups = new Map(), acc = (t,a)=>doc.createAccessor().setType(t).setBuffer(buffer).setArray(a);
const V = a => new Vector3(...a);
let part='Arcade', tag='';                 // tag：這一面屬於哪個物件，只用來統計面數
// 橋面使用原稿中單獨包出的圖集，保留原稿像素座標便於調整拱線。
const sizes={Arcade:[1774,887],Bridge:[1902,827],Horizon:[1774,887]};
function quad(p,tex,shade=1,paint) {
  if (!groups.has(part)) groups.set(part,{p:[],n:[],uv:[],colors:[],idx:[],tag:[]});
  const g=groups.get(part), k=g.p.length/3;
  const normal=V(p[1]).sub(V(p[0])).cross(V(p[p.length-1]).sub(V(p[0]))).normalize().toArray();
  for(let i=0;i<p.length;i++){
    g.p.push(...p[i]); g.n.push(...normal);
    const [W,H,left=0,top=0]=sizes[part]||[1,1];
    g.uv.push((tex[i][0]-left)/W,(tex[i][1]-top)/H);
    const c=Math.min(255,Math.round(255*(Array.isArray(shade)?shade[i]:shade)));
    if(paint) g.colors.push(Math.round(c*paint[0]),Math.round(c*paint[1]),Math.round(c*paint[2]));
    else g.colors.push(c,c,c);
  }
  g.idx.push(k,k+1,k+2); g.tag.push(tag);
  if(p.length===4){g.idx.push(k,k+2,k+3); g.tag.push(tag);}
}
function rect(u0,u1,v0,v1) {return [[u0,v0],[u1,v0],[u1,v1],[u0,v1]];}

// 四間街屋各用一段立面圖。所有剖面的 u、v 都採原圖像素，深度用公尺。
// 書店與工坊是連排瓦頂，兌換行與藥房是尖山牆。窗台、窗洞與屋脊有實際深度。
const plans=[
  {l:4,r:445,eave:253,ridge:66,peak:235,dormer:87,
    door:[309,407],display:[49,286],window:[[102,369,276,504]],stack:[33,76,38]},
  {l:450,r:882,eave:278,ridge:42,peak:665,gable:true,
    door:[756,859],display:[477,733],window:[[515,626,315,515],[699,814,315,515]],stack:[831,875,34]},
  {l:887,r:1328,eave:294,ridge:8,peak:1107,gable:true,
    door:[919,1022],display:[1053,1297],window:[[956,1073,326,515],[1135,1249,326,515]],stack:[1279,1314,56]},
  {l:1334,r:1770,eave:294,ridge:87,peak:1558,dormer:97,
    door:[1646,1734],display:[1374,1617],window:[[1445,1662,337,513]],stack:[1719,1762,42]}
];
let houses=0;
function house(A,B,type,light,front=false,coat=null,extra=0,cornerSide=false){
  tag='屋 '+(front?'正面':A[1]>-23||B[1]>-23?'背街':Math.max(A[1],B[1])>-42?'巷口':'巷內')+' '+(++houses);
  const {l,r,eave,ridge,peak,gable,dormer,door,display,window,stack}=plans[type];
  const dx=B[0]-A[0],dz=B[1]-A[1],length=Math.hypot(dx,dz);
  const pt=(u,y,d=0)=>[A[0]+dx*(u-l)/(r-l)-dz*d/length,y,A[1]+dz*(u-l)/(r-l)+dx*d/length];
  const deck=4.30,top=deck+(554-eave)*.0129+extra*3.16;
  const y=v=>v>=554 ? .17+(884-v)*(deck-.17)/330:
    v>=eave?deck+(554-v)*.0129+extra*3.16:top+(eave-v)*.0134;
  const p=(u,v,d=0)=>pt(u,y(v),d);
  const panel=(a,b,v,w,d,h=d,k=1,tint=null)=>
    quad([p(a,v,d),p(b,v,d),p(b,w,h),p(a,w,h)],rect(a,b,v,w),light*k,tint);
  const ledge=(a,b,v,w,d,k=.78)=>{
    const depth=-.2;
    panel(a,b,v,w,d,d,k);
    panel(a,b,w,w,d,depth,k*.84);
    if(v!==884)panel(a,b,v,v,depth,d,k*.36);
    for(const u of [a,b]){
      // 兩店交界處僅封住外露的端面，避免兩塊簷板在同一平面閃爍。
      let start=depth;
      if(a===l&&b===r&&Math.abs(Math.abs(pt(u,0)[0])-split)<.01){
        if(v===555)start=.29;
        else if(type===3||type===2)continue;
      }
      if(start<d)quad([p(u,v,start),p(u,v,d),p(u,w,d),p(u,w,start)],rect(a,a+6,v,w),light*k*.6);
    }
  };
  if(front){
    // 商店入口向內退，兩間街角店的圓弧櫥窗逐段向外推出。
    const [a,b]=display,[c,d]=door,curve=type===1||type===2;
    const profile=[[l,.11],[r,.11],[a-4,.12],[b+4,.12],[c-4,.09],[c,-.19],[d,-.19],[d+4,.09]];
    for(let i=0;i<=6;i++){
      profile.push([a+(b-a)*i/6,.16+(curve ? .33:.055)*Math.sin(Math.PI*i/6)]);
    }
    profile.sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<profile.length;i++){
      const [u,z]=profile[i-1],[v,w]=profile[i];
      quad([p(u,884,z),p(v,884,w),p(v,554,w),p(u,554,z)],rect(u,v,884,554),light);
    }
    ledge(c-5,d+5,884,875,.25);
    ledge(l,r,555,546,curve ? .53:.29);
  }else panel(l,r,884,554,0);
  // 立面向上分層，不把一扇窗的高度拉到兩層樓。
  for(let i=0;i<extra;i++){
    const h=deck+i*3.16;
    quad([pt(l,h),pt(r,h),pt(r,h+3.16),pt(l,h+3.16)],rect(l,r,552,eave),light*.84,coat);
  }
  if(front){
    let start=l;
    for(const [a,b,t,v] of window){
      const bay=type===0;
      const d=bay ? .65:-.115;
      panel(start,a,554,eave,0,0,1,coat);
      panel(a,b,554,v,0,0,1,coat);
      panel(a,b,t,eave,0,0,1,coat);
      if(bay){
        quad([p(a+45,t+42,d),p(b-45,t+42,d),p(b,t),p(a,t)],rect(a+45,b-45,t+42,t),light);
        for(const [u,k] of [[a,a+45],[b,b-45]])
          quad([p(u,t),p(u,t+42),p(k,t+42,d)],[[u,t],[u,t+42],[k,t+42]],light*.81);
        // 凸窗的兩側折面各沿窗框內縮。
        const baySide=(u,k)=>quad([p(u,v),p(k,v,d),p(k,t+42,d),p(u,t+42)],rect(u,k,v,t+42),light*.76);
        baySide(a,a+45);baySide(b,b-45);
        panel(a+45,b-45,v,t+42,d);
      }else{
        panel(a,b,v,t,d);
        for(const u of [a,b])quad([p(u,v),p(u,v,d),p(u,t,d),p(u,t)],rect(u,u+5,v,t),light*.55);
        panel(a,b,t,t,d,0,.52);
      }
      ledge(a-2,b+2,v+2,v-9,bay ? .71:.16);
      start=b;
    }
    panel(start,r,554,eave,0,0,1,coat);
    ledge(l,r,eave+4,eave-5,.21);
  }else{
    const h=deck+extra*3.16;
    quad([pt(l,h),pt(r,h),p(r,eave),p(l,eave)],rect(l,r,554,eave),light,coat);
    panel(l,r,eave+11,eave,.14);
  }
  // 轉角店的側立面與正面共用屋頂，牆體不互相穿過。
  if(cornerSide)return;
  // 山牆有兩片斜向後伸的屋瓦；一般屋頂的老虎窗與主坡分開。
  const span=front?5.9:3.95;
  const tile=type===1||type===3?rect(1417,1480,265,113):rect(316,385,235,112);
  if(gable){
    const d=.17;
    quad([p(l,eave,d),p(r,eave,d),p(peak,ridge,d)],[[l,eave],[r,eave],[peak,ridge]],light,coat);
    for(const u of [l,r]){
      quad([p(u,eave,d),p(u,eave,-span),p(peak,ridge,-span),p(peak,ridge,d)],tile,light*(u===l ? .64:.83));
      if(front){
        const k=u===l?1:-1;
        const trim=[[u,eave],[peak,ridge],[peak,ridge+23],[u+18*k,eave]];
        quad(trim.map(([x,v])=>p(x,v,d+.045)),trim,light*.88);
      }
    }
    panel(l,r,eave,eave,0,d,.51);
  }else{
    const slope=v=>.21-(eave-v)/(eave-ridge)*span*.55;
    if(front){
      const a=peak-65,b=peak+65,t=dormer+64,v=eave-17;
      panel(l,a,eave,ridge,slope(eave),slope(ridge));
      panel(b,r,eave,ridge,slope(eave),slope(ridge));
      panel(a,b,eave,v,slope(eave),slope(v));
      const d=slope(v);
      panel(a,b,v,t,d);
      quad([p(a,t,d),p(b,t,d),p(peak,dormer,d)],[[a,t],[b,t],[peak,dormer]],light);
      for(const u of [a,b]){
        quad([p(u,v,d),p(u,t,d),p(u,t,slope(t))],[[u,v],[u+5,t],[u+9,t+11]],light*.54);
        quad([p(u,t,d),p(u,t,slope(t)),p(peak,dormer,slope(dormer)),p(peak,dormer,d)],tile,light*.8);
        quad([p(u,t,slope(t)),p(peak,dormer,slope(dormer)),p(u,dormer,slope(dormer))],
          [[u,t],[peak,dormer],[u,dormer]],light*.77);
      }
      panel(a,b,dormer,ridge,slope(dormer),slope(ridge));
    }else panel(l,r,eave,ridge,slope(eave),slope(ridge),.84);
    panel(l,r,ridge,eave,slope(ridge),-span,.54);
    for(const u of [l,r])quad([p(u,eave,.21),p(u,eave,-span),p(u,ridge,slope(ridge))],
      [[889,294],[1326,294],[1107,9]],light*.72);
  }
  for(const u of [l,r]){
    if(front&&gable&&Math.abs(pt(u,0)[0])<13)continue;
    const inset=u===l?u+.9:u-.9;
    // 坡屋頂側面仍有獨立樓層，從橋前看過去不會把木柱拉寬成一片。
    const H=[.02,deck,top];
    if(extra)H.splice(2,0,deck+3.16);
    for(let i=1;i<H.length;i++){
      const lo=H[i-1],hi=H[i];
      const uv=i===1?rect(1338,1766,882,554):rect(887,1328,553,292);
      quad([pt(u,lo),pt(inset,lo,-span),pt(inset,hi,-span),pt(u,hi)],uv,light*.62);
    }
  }
  if(front){
    const [a,b,t]=stack;
    const h=y(t)+(gable?-.28:.42);
    const shaft=(u,d,v)=>pt(u,h+(t-v)*.013,-2.20+d);
    for(const [v,w,k] of [[276,t+15,1],[t+15,t,.95],[t,t-30,.7]]){
      const x=(a+b)/2,half=(b-a)*.5*k;
      const corners=[[x-half,0],[x+half,0],[x+half,-k*.57],[x-half,-k*.57]];
      for(let i=0;i<4;i++){
        const c=corners[i],n=corners[(i+1)%4];
        quad([shaft(...c,v),shaft(...n,v),shaft(...n,w),shaft(...c,w)],
          v===276?rect(37,67,91,54):rect(a,b,v,w),light*(i%2 ? .6:.92));
      }
      quad(corners.map(c=>shaft(...c,w)),rect(39,69,60,76),light*.58);
    }
  }
}

// 人行道兩側的路緣從街角一直延伸到遠端，橋墩落在人行道上，淨寬約 1.5 公尺。
// 每段使用「沿街、離路緣」的公尺座標。轉角處兩邊共用相同的斜接點。
const corner=12.85,frontZ=-23.5,outer=26.0,split=19.25;
function footway(s){
  const line=[[8.50,-80.4,1,0],[8.50,-19.30,1,-1],[24.35,-19.30,1,-1],
    [24.35,29.55,1,1],[0,29.55,0,1]];
  // 立面、倒角、緣石、內側縫、拼石邊帶、石板。頂點色記錄鋪面的分區。
  const profile=[[-.04,0],[.14,0,.18],[.184,.047,.32],[.184,.385,.48],
    [.168,.408,.27],[.17,.82,.67],[.17,4.62,1.]];
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],axis=i%2;
    const edge=([x,z,dx,dz],d)=>[s*(x+d*dx),z+d*dz];
    const vertex=(p,[y,d])=>{const [x,z]=edge(p,d);return [x,y,z];};
    // 鋪面座標沿街、離路緣都是直線變化，一整段用一個四邊形就對得上
    for(let m=1;m<profile.length;m++){
      const lo=profile[m-1],hi=profile[m];
      const verts=[vertex(a,lo),vertex(b,lo),vertex(b,hi),vertex(a,hi)];
      quad(verts,verts.map(([x,y,z],j)=>[axis?z:x,(j<2?lo:hi)[1]]),hi[2]);
    }
  }
}
part='Footway';
footway(-1);footway(1);
part='Arcade';
const teal=[.23,.91,1], ivory=[1,.96,.84], brick=[1,.35,.27];
for(const s of [-1,1]){
  const lot=(x,z,u,v,...args)=>{
    const a=[s*x,z],b=[s*u,v];
    house(...(s<0?[b,a]:[a,b]),...args);
  };
  lot(corner,frontZ,split,frontZ,s<0?1:2,1,true);
  lot(split,frontZ,outer,frontZ,s<0?0:3,.91,true);
  // 在街角轉入巷道之後才穿插彩色的窄屋。越靠近橋，牆色越淡。
  const depths=[frontZ,-29.4,-35.7,-42];
  const block=s<0?[[1,null],[0,null],[3,ivory]]:[[2,null],[1,teal],[3,brick]];
  for(const [i,[style,coat]] of block.entries()){
    lot(corner,depths[i+1],corner,depths[i],style,.54+i*.04,false,coat,i===2?1:0,i===0);
  }
  for(let j=0;j<5;j++){
    const t=-42-j*7.68;
    lot(corner,t-7.68,corner,t,(j+(s>0?2:0))%4,.46-j*.053,false,null,j===0?1:0);
  }
  // 反打鏡頭的背街。
  for(let j=0;j<6;j++){
    const z=frontZ+j*(31.2-frontZ)/6;
    lot(outer,z,outer,z+(31.2-frontZ)/6,(j+(s>0?1:3))%4,.43,false,null,1,j===0);
  }
  for(let j=0;j<3;j++)lot((j+1)*outer/3,31.2,j*outer/3,31.2,(j+(s>0?3:0))%4,.35,false,null,1,j===2);
  // 霧中街尾的逐級退台，讓遠處的塔樓從巷道之間浮出。
  tag='街尾';
  for(let j=0;j<5;j++){
    const x=corner-j*2.2,b=x-2.2,z=-80.4-j*.64,h=[5.8,4.3,4.6,2.6,1.2][j] + (s>0 ? .38:0);
    quad([[s*x,0,z],[s*b,0,z-.64],[s*b,h,z-.64],[s*x,h,z]],rect(896,1263,863,312),.28-.042*j);
    quad([[s*x,h,z],[s*b,h,z-.64],[s*b,h+.26,z-.94],[s*x,h+.85,z-.3]],rect(1417,1480,265,113),.24);
  }
}
// 前景是帶收腰鑄鐵柱的四面煤氣燈，巷內改用短壁架。兩者共用藥鋪壁燈的玻璃。
function gasLamp(x,y,z,wall=0,scale=1) {
  tag=wall?'壁燈':'路燈';
  const metal=rect(766,798,792,752), rim=rect(756,789,803,785);
  const glass=[[1271,469],[1286,469],[1288,435],[1268,435]];
  // [相對燈心高度，方截面的外接半徑，從上一段開始的表面亮度]
  const profile=wall?
    [[-.47,.055],[-.32,.245,.74],[.30,.355,1],[.56,.042,.86]]:
    [[.17-y,.212],[-2.78,.205,.76],[-2.26,.070,.88],[-.58,.056,.85],[-.34,.252,.68],
     [.30,.348,1],[.35,.403,.85],[.57,.091,.98],[.73,.022,.89]];
  const ring=profile.map(([h,r])=>[0,1,2,3].map(i=>{
    const a=i*Math.PI*.5+(wall ? .46 : .60);
    return [x+scale*r*Math.sin(a),y+scale*h,z+scale*r*Math.cos(a)];
  }));
  for(let k=1;k<ring.length;k++){
    const a=ring[k-1],b=ring[k],lit=profile[k][2];
    const tex=profile[k][0]===.30 ? glass : (lit===1||(!wall&&lit===.98) ? rim : metal);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      quad([a[i],a[j],b[j],b[i]],tex,lit*[.79,.61,.72,1][i]);
    }
  }
  quad(ring[ring.length-1],rim,.77);
  if(wall){
    const arm=(dx,h,dz)=>[x+wall*dx,y+scale*h,z+dz];
    quad([arm(0,-.457,0),arm(.84,-.61,0),arm(.84,-.452,0),arm(0,-.36,0)],metal,.72);
    quad([arm(0,-.36,-.04),arm(.84,-.452,-.04),arm(.84,-.452,.04),arm(0,-.36,.04)],rim,.71);
  }
}
for(const s of [-1,1]){
  for(const x of [9.44,18.42]) gasLamp(s*x,3.14,-20.34);
  gasLamp(s*9.44,3.14,-30.55);
  for(const z of [-35,-46.6,-55.8,-65.1,-74.1])
    gasLamp(s*12.1,3.23,z,s,z<-42 ? .86 : 1);
}
// 廊橋。橋面接在街屋二樓上方，兩端各有通到路面的承重磚墩。
// 從同一張立面圖取灰泥、窗洞、石拱與瓦片，長度按世界座標換算。
part='Bridge';
const face=-38.10,back=-41.92,center=951;
const X=u=>(u-center)*13/949,Y=v=>7.25+(426-v)*(v>426 ? .0183:.0156);
const bp=(u,v,z=face)=>[X(u),Y(v),z];
const wall=(a,b,v,w,z,h=z,light=1)=>
  quad([bp(a,v,z),bp(b,v,z),bp(b,w,h),bp(a,w,h)],rect(a,b,v,w),light);
const jamb=(u,v,w,z,h,light=.48)=>
  quad([bp(u,v,z),bp(u,v,h),bp(u,w,h),bp(u,w,z)],rect(165,183,v,w),light);
tag='墩';
// 墩腳加寬。橋底有完整內壁與拱腹，從側面運鏡仍然封閉。
for(const s of [-1,1]){
  const side=u=>center+s*(center-u),edge=side(3);
  const levels=[[824,746,222,.41],[746,723,218,.29],[723,586,212,.20],
    [586,561,224,.38],[561,400,188,.18],[400,370,188,.26]];
  for(const [i,[v,w,u,d]] of levels.entries()){
    const a=side(u);
    wall(edge,a,v,w,face+d);
    // 墩內側延續橫砌的石材，依高度選擇石層數，底面保留陰影。
    const count=Math.max(1,Math.round((v-w)/73));
    for(let i=0;i<count;i++){
      const lo=v+(w-v)*i/count,hi=v+(w-v)*(i+1)/count;
      const uv=count>1||v===824?rect(5,216,818,751):rect(6,175,748,725);
      quad([bp(a,lo,face+d),bp(a,lo,back),bp(a,hi,back),bp(a,hi,face+d)],uv,[.59,.27,.26,.53]);
    }
    const next=levels[i+1];
    if(next){
      const [,,u2,d2]=next;
      const band=(left,right,z,h,light)=>quad([bp(left,w,z),bp(right,w,z),bp(right,w,h),bp(left,w,h)],rect(7,202,750,727),light);
      if(d!==d2)band(edge,a,face+d,face+d2,d>d2 ? .8:.43);
      if(u!==u2)band(a,side(u2),face+d2,back,u>u2 ? .68:.42);
    }
    wall(edge,a,v,w,back,back,.42);
  }
}
tag='拱';
// 兩排拱石沿同一條曲線放樣。拱圈突出於拱肩，最上方嵌入拱心石。
function archRow(t){
  const u=center+763*t, q=t*t;
  const v=425+85*q+44*q*q+17*q*q*q;
  return [[u,370,face],[u,v-44,face],[u,v-44,face+.115],[u,v-5,face+.115],
    [u,v,face],[u,v,back],[u,370,back]];
}
// 兩端彎得急、中央平緩，分段跟著曲率走：每段的弦線離圓弧都是 1.6 公分以內。
const arch=(()=>{
  const n=16,m=2000,bend=t=>Math.sqrt(170+528*t*t+510*t**4),sum=[0];
  for(let i=0;i<m;i++)sum.push(sum[i]+bend((i+.5)/m*2-1));
  return Array.from({length:n+1},(_,k)=>{const i=sum.findIndex(v=>v>=sum[m]*k/n-1e-6);return i/m*2-1;});
})();
for(let i=1;i<arch.length;i++){
  const a=archRow(arch[i-1]),b=archRow(arch[i]);
  for(let j=0;j<6;j++){
    const f=[a[j],b[j],b[j+1],a[j+1]];
    if(j===4){
      // 拱腹一顆石頭 26 像素，全拱 44 顆
      const from=22*(arch[i-1]+1),u=6+26*(from%1+i%3),w=26*22*(arch[i]-arch[i-1]);
      for(let k=0;k<3;k++){
        const z=face+(back-face)*k/3,h=face+(back-face)*(k+1)/3;
        const edge=(t,z)=>bp(t[j][0],t[j][1],z);
        quad([edge(a,z),edge(b,z),edge(b,h),edge(a,h)],rect(u,u+w,751,820),[.39,.24,.32][k]);
      }
    }else quad(f.map(t=>bp(...t)),f.map(([x,y])=>[x,y]),[.9,.91,1,.67,0,.42][j]);
  }
}
const key=[[932,431],[968,431],[980,372],[922,372]];
quad(key.map(([u,v])=>bp(u,v,face+.24)),key,1);
for(let i=0;i<4;i++){
  const a=key[i],b=key[(i+1)%4];
  quad([bp(...a,face+.24),bp(...b,face+.24),bp(...b),bp(...a)],rect(940,960,415,382),.65);
}
tag='橋身';
// 石帶與有厚度的窗框。每扇窗內退，屋簷在牆面上方出挑。
wall(3,1899,370,370,face-.06,face+.33,.55);
wall(3,1899,370,343,face+.33);
wall(3,1899,343,343,face+.33,face-.025,.86);
wall(3,1899,370,343,back,back,.52);
const windows=[[141,276],[391,524],[652,782],[1127,1257],[1382,1518],[1628,1761]];
let cursor=3;
for(const [a,b] of windows){
  wall(cursor,a,343,191,face);
  wall(a,b,343,315,face);
  wall(a,b,315,202,face-.11);
  wall(a,b,202,191,face);
  for(const u of [a,b])jamb(u,315,202,face,face-.11);
  wall(a,b,315,315,face-.11,face,.7);
  wall(a,b,202,202,face-.11,face,.4);
  cursor=b;
}
wall(cursor,1899,343,191,face);
wall(3,1899,343,191,back,back,.6);
const ridge=(face+back)*.5;
wall(3,1899,191,191,face-.01,face+.34,.53);
wall(3,1899,191,87,face+.34,ridge,.88);
wall(3,1899,87,191,ridge,back-.22,.57);
wall(3,1899,191,191,back-.22,back+.02,.5);
// 中央鐘樓與廊橋主屋頂相交，斜簷的陰影落在下方木架。
const hood=face+.42;
wall(814,1088,341,192,hood);
for(const u of [814,1088])jamb(u,341,192,hood,face);
wall(814,1088,341,341,hood,face,.58);
const peak=[[799,192],[1103,192],[951,46]];
quad(peak.map(([u,v])=>bp(u,v,hood)),peak);
for(const u of [799,1103]){
  quad([bp(u,192,hood),bp(u,192,ridge),bp(center,46,ridge),bp(center,46,hood)],rect(1200,1325,177,91),.86);
}
tag='鐘面';
for(let i=0;i<16;i++){
  const dial=(j,z)=>{
    const a=j*Math.PI/8,u=center+61*Math.cos(a),v=210+57*Math.sin(a);
    return bp(u,v,z);
  };
  quad([dial(i,hood),dial(i+1,hood),dial(i+1,hood+.073),dial(i,hood+.073)],rect(929,946,154,150),.81);
  const uv=[i,i+1].map(j=>[center+61*Math.cos(j*Math.PI/8),210+57*Math.sin(j*Math.PI/8)]);
  quad([bp(center,210,hood+.073),dial(i,hood+.073),dial(i+1,hood+.073)],[[center,210],...uv]);
}
// 遠山和天空在街廓後方，刻意留大片天空給仰拍。
part='Horizon';
for(const [lo,hi,v0,v1] of [[-3,0,886,814],[0,7.05,814,537],[7.05,16.75,537,451],[16.75,24.2,451,282],[24.2,37,282,1],[37,57,1,205],[57,94,205,1]]){
  const pts=[[-37,-84],[37,-84],[80,-84],[80,0],[80,82],[0,82],[-80,82],[-80,0],[-80,-84],[-37,-84]];
  const u=[0,1774,1360,1774,1360,1774,1360,1774,640,0];
  for(let i=1;i<pts.length;i++){
    const [x,z]=pts[i-1],[a,b]=pts[i];
    const tint=h=>h===94 ? .035 : h===57 ? .31 : .68;
    quad([[x,lo,z],[a,lo,b],[a,hi,b],[x,hi,z]],rect(u[i-1],u[i],v0,v1),[tint(lo),tint(lo),tint(hi),tint(hi)]);
  }
}
quad([[-80,94,-84],[80,94,-84],[80,94,82],[-80,94,82]],rect(1,1674,10,120),.03);
part='Pavement';
quad([[-48,0,36],[48,0,36],[48,0,-86],[-48,0,-86]],rect(0,1,1,0));
// 只留看得到的面與用到的頂點
function prune(g,see,name,report){
  const map=new Map(),q={p:[],n:[],uv:[],colors:[],idx:[]},size={p:3,n:3,uv:2,colors:3};
  for(let t=0;t<see.length;t++){
    const row=report[name+' '+(g.tag?g.tag[t]:'')]||=[0,0];
    row[0]++;
    if(!see[t])continue;
    row[1]++;
    for(let i=0;i<3;i++){
      const v=g.idx[t*3+i];
      if(!map.has(v)){map.set(v,map.size);for(const k in size)for(let j=0;j<size[k];j++)q[k].push(g[k][v*size[k]+j]);}
      q.idx.push(map.get(v));
    }
  }
  Object.assign(g,q);
}
async function build(){
  // 露台沿用圖書館相同的站位及兩盞火盆，換成銅綠石飾
  const lib=await io.read(path.join(output,'RoyalLibrary_v2.glb'));
  const src=lib.getRoot().listMeshes().find(m=>m.getName()==='Balcony').listPrimitives()[0];
  const data=name=>src.getAttribute(name).getArray();
  groups.set('Balcony',{p:data('POSITION'),n:data('NORMAL'),uv:data('TEXCOORD_0'),colors:data('COLOR_0'),idx:src.getIndices().getArray()});
  // 天空與地面不刪
  const see=FULL?null:await slim(groups), report={};
  let count=0;
  for(const [name,g] of groups){
    const before=g.idx.length/3;
    if(see&&!/^(Horizon|Pavement)$/.test(name))prune(g,see[name],name,report);
    if(g.p.some(v=>!Number.isFinite(v))||g.p.length>65535*3||g.colors.length!==g.p.length)throw Error(name);
    const material=doc.createMaterial(name).setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(.68);
    if(sizes[name]){
      const file={Arcade:'Shops',Bridge:'Exchange',Horizon:'Sky'}[name];
      const atlas=doc.createTexture(file).setImage(fs.readFileSync(path.join(__dirname,file+'.webp'))).setMimeType('image/webp');
      material.setBaseColorTexture(atlas);
    }
    const prim=doc.createPrimitive().setMaterial(material)
      .setIndices(acc('SCALAR',new Uint16Array(g.idx)))
      .setAttribute('POSITION',acc('VEC3',new Float32Array(g.p))).setAttribute('NORMAL',acc('VEC3',new Float32Array(g.n)))
      .setAttribute('TEXCOORD_0',acc('VEC2',new Float32Array(g.uv))).setAttribute('COLOR_0',acc('VEC3',new Uint8Array(g.colors)).setNormalized(true));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    count+=g.idx.length/3;
    console.log(name.padEnd(9),before,'→',g.idx.length/3);
  }
  if(LIST)for(const [k,[a,b]] of Object.entries(report).sort((a,b)=>b[1][1]-a[1][1]))console.log(' ',k.padEnd(24),a,'→',b);
  if(count>5000)throw Error('街道超過 5,000 面');
  const file=path.join(output,'Street_v1.glb');
  await io.write(file,doc);
  console.log('Street',count,'triangles,',fs.statSync(file).size,'bytes');
}
build().catch(e=>{console.error(e);process.exitCode=1;});
