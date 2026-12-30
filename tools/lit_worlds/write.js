/* 烘好的圖 → 補邊、壓成 WebP，跟攤好的網格一起寫成遊戲用的 GLB。
 *
 * 節點：LitFloor（要接影子的地面）、LitSolid、LitLeaf（鏤空、會隨風動）、LitGlass（半透明）、LitMeridian、LitGrimoire、LitFolios（自己會動的）、LitShadow（只投影子）
 * 頂點：POSITION；_LIT = [u·深度, v·深度, 深度]，貼圖座標是 xy / z；_WIND = 隨風擺動的幅度（LitLeaf）
 * 貼圖：lit = 建築，a = 鏤空；floor = 地面，a = 月光被擋住時剩幾成（.5～1 代表 0～1，低透明度有的瀏覽器會弄壞顏色）。rgb = (顏色 / range) 的立方根，range 寫在場景的 extras
 * 索引分四段（extras.seg）：平常看不到的、平常看得到的、露台平常看得到的、露台其餘的（見 js/perf.js 的 segments） */
'use strict';
const path=require('path'),fs=require('fs'),sharp=require('sharp');
const {NodeIO,Document}=require('@gltf-transform/core'),{ALL_EXTENSIONS,EXTTextureWebP}=require('@gltf-transform/extensions'),{prune}=require('@gltf-transform/functions');
const ROOT=path.join(__dirname,'..','..'),SOURCE=process.env.LIT_SOURCE||path.join(__dirname,'source'),OUT=process.env.LIT_OUT||path.join(ROOT,'assets','worlds');
const HALF=(()=>{const t=new Float32Array(65536);for(let i=0;i<65536;i++){const e=i>>10&31,m=i&1023;t[i]=(i&32768?-1:1)*(e?e===31?65504:2**(e-15)*(1+m/1024):2**-14*m/1024);}return t;})();
const lum=(a,i)=>a[i]*.2126+a[i+1]*.7152+a[i+2]*.0722;

/* 岩石圖的透明度（js/duel.js）：1 → .75 = 刻文多亮、.75 → .5 = 炭火多亮；x = 刻文、y = 炭火、z = 是不是炭火 */
const ember=(x,k,top)=>HALF[x[k+2]]>.5?.75-.25*Math.min(1,HALF[x[k+1]]/top[2]):1-.25*Math.min(1,HALF[x[k]]/top[1]);
/* 一張圖：沒畫到的格子用同一塊裡最近的顏色補滿，雙線性取樣才不會混到隔壁塊 */
function finish(page,color,mask,shade,extra,top){const {w,h,owner,CELL,charts}=page,nw=w/CELL,n=w*h,rgb=new Float32Array(n*3),a=new Float32Array(n).fill(1),have=new Uint8Array(n),own=new Int32Array(n);let lost=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,c=owner[(y/CELL|0)*nw+(x/CELL|0)];own[i]=c;if(c<0)continue;const k=i*4,cov=HALF[mask[k+3]];if(cov<=0)continue;
    const kind=charts[c].kind,A=HALF[color[k+3]];have[i]=1;for(let j=0;j<3;j++)rgb[i*3+j]=HALF[color[k+j]];
    if(kind==='leaf'){a[i]=Math.min(1,A/cov);if(A<=0)have[i]=2;}else if(kind==='glass')a[i]=Math.min(1,A/cov);else if(extra)a[i]=ember(extra,k,top);
    else if(kind==='floor'){const p=[HALF[color[k]],HALF[color[k+1]],HALF[color[k+2]]],q=[HALF[shade[k]],HALF[shade[k+1]],HALF[shade[k+2]]],l=lum(p,0);a[i]=l>1e-5?Math.min(1,Math.max(0,lum(q,0)/l)):1;}}
  // have = 2：葉子的鏤空處，透明度已經知道是 0，只缺顏色
  const seen=new Uint8Array(charts.length);for(let i=0;i<n;i++)if(have[i]===1&&own[i]>=0)seen[own[i]]=1;seen.forEach(s=>{if(!s)lost++;});
  let edge=[];for(let i=0;i<n;i++)if(own[i]>=0&&have[i]!==1)edge.push(i);
  for(let ring=0;ring<40&&edge.length;ring++){const add=[],rest=[];for(const i of edge){const x=i%w,y=(i-x)/w;let s=0,r=0,g=0,b=0,t=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const j=Y*w+X;if(have[j]!==1||own[j]!==own[i])continue;const q=dx&&dy?1:2;s+=q;r+=rgb[j*3]*q;g+=rgb[j*3+1]*q;b+=rgb[j*3+2]*q;t+=a[j]*q;}
      if(s)add.push([i,r/s,g/s,b/s,have[i]===2?0:t/s]);else rest.push(i);}
    if(!add.length)break;for(const [i,r,g,b,t] of add){rgb[i*3]=r;rgb[i*3+1]=g;rgb[i*3+2]=b;a[i]=t;have[i]=1;}edge=rest;}
  return {rgb,a,lost,have,own};}

module.exports=async function(key,cfg,plan,meshes,data,got,note){
  const u16=b=>new Uint16Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),stats={},imgs=[];let range=[],albedo=0;
  /* 符文圖與各種光的最大值（遊戲乘回來） */
  let glow=null,top=null;
  if(cfg.glow){const x=u16(got.extra2),r=u16(got.extra0),n=cfg.glow*cfg.glow,peak=(a,c,q)=>{const l=[];for(let i=0;i<a.length;i+=4){const v=HALF[a[i+c]];if(v>1e-4)l.push(v);}l.sort((p,q)=>p-q);return +Math.max(.01,l[Math.floor((l.length-1)*q)]||0).toFixed(4);};
    top=[peak(x,0,.998),Math.max(peak(x,1,.998),peak(r,0,.999)),peak(r,1,1)];const px=Buffer.alloc(n*3);for(let i=0;i<n;i++){px[i*3]=Math.round(255*Math.min(1,HALF[x[i*4]]/top[0]));px[i*3+1]=Math.round(255*Math.min(1,HALF[x[i*4+1]]/top[1]));px[i*3+2]=Math.round(255*Math.min(1,Math.max(0,HALF[x[i*4+2]])));}
    glow=await sharp(px,{raw:{width:cfg.glow,height:cfg.glow,channels:3}}).webp({nearLossless:true,quality:40,effort:5}).toBuffer();note('符文圖 '+(glow.length/1024).toFixed(0)+' KB，最亮 '+top.join('/'));if(process.env.LIT_RAW)await sharp(px,{raw:{width:cfg.glow,height:cfg.glow,channels:3}}).flip().png().toFile(path.join(process.env.LIT_RAW,key+'_glow.png'));}
  for(let p=0;p<plan.pages.length;p++){const page=plan.pages[p],f=finish(page,u16(got['color'+p]),u16(got['mask'+p]),got['shade'+p]&&u16(got['shade'+p]),!p&&got.extra0&&u16(got.extra0),top),n=page.w*page.h;
    const peak=[];for(let i=0;i<n;i+=7)if(f.have[i]&&f.own[i]>=0)peak.push(Math.max(f.rgb[i*3],f.rgb[i*3+1],f.rgb[i*3+2]));peak.sort((a,b)=>a-b);const at=q=>peak[Math.floor((peak.length-1)*q)];
    const R=Math.min(8,Math.max(.6,at(.9995)));range.push(R);
    note((p?'地面':'建築')+' 亮度 '+[.05,.25,.5,.75,.95,.99,.999,1].map(q=>at(q).toFixed(3)).join('/')+' 上限 '+R.toFixed(2)+(f.lost?'，沒畫到的塊 '+f.lost:''));
    const px=Buffer.alloc(n*4);let seed=1;for(let i=0;i<n;i++){for(let c=0;c<3;c++){const v=Math.cbrt(Math.min(1,f.rgb[i*3+c]/R))*255;px[i*4+c]=Math.min(255,Math.max(0,Math.round(v)));}px[i*4+3]=f.own[i]<0?255:Math.max(8,Math.round((p?.5+.5*f.a[i]:f.a[i])*255));}
    if(p){const A=u16(got.albedo1),C=u16(got.color1);let s=0,t=0;for(let i=0;i<n;i+=5)if(f.have[i]&&f.own[i]>=0){s+=lum([HALF[A[i*4]],HALF[A[i*4+1]],HALF[A[i*4+2]]],0);t+=lum([HALF[C[i*4]],HALF[C[i*4+1]],HALF[C[i*4+2]]],0);}albedo=s/t;}
    imgs.push(await sharp(px,{raw:{width:page.w,height:page.h,channels:4}}).webp({quality:cfg.quality||82,alphaQuality:70,smartSubsample:true,effort:5}).toBuffer());
    if(process.env.LIT_RAW)await sharp(px,{raw:{width:page.w,height:page.h,channels:4}}).removeAlpha().flip().png({compressionLevel:3}).toFile(path.join(process.env.LIT_RAW,key+'_page'+p+'.png'));}
  /* 網格 */
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),src=cfg.source?await io.read(path.join(SOURCE,cfg.source)):new Document(),root=src.getRoot(),keep=cfg.keep||[];
  const doc=src,scene=root.getDefaultScene()||root.listScenes()[0]||src.createScene('scene');
  root.listNodes().forEach(n=>{if(!keep.includes(n.getName()))n.dispose();});root.listAnimations().forEach(a=>a.dispose());root.listCameras().forEach(a=>a.dispose());
  root.listNodes().forEach(n=>{if(!scene.listChildren().includes(n))scene.addChild(n);});
  const buf=root.listBuffers()[0]||doc.createBuffer(),webp=doc.createExtension(EXTTextureWebP).setRequired(true);
  const mats=['建築','地面'].map((s,p)=>{const name=p?'floor':'lit';return doc.createMaterial(name).setBaseColorTexture(doc.createTexture(name).setImage(imgs[p]).setMimeType('image/webp')).setDoubleSided(true);});
  if(glow)mats[1].setEmissiveTexture(doc.createTexture('glow').setImage(glow).setMimeType('image/webp'));
  const acc=(arr,type)=>doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
  const count={};
  function put(name,tris,mat,opt={}){if(!tris.length)return;
    const seg=[[],[],[],[]];tris.forEach(t=>seg[t.tail?(t.close?2:3):(t.close?1:0)].push(t));
    const V=new Map(),P=[],L=[],W=[],A=[],I=[],ends=[];
    for(const s of seg){for(const t of s)for(let k=0;k<3;k++){const c=t.c[k],m=meshes[t.m],mix=(arr,n)=>Array.from({length:n},(_,j)=>arr[c.i[0]*n+j]*c.w[0]+arr[c.i[1]*n+j]*c.w[1]+arr[c.i[2]*n+j]*c.w[2]);
        const p=opt.local?mix(m.L,3):c.p,wd=opt.wind?(m.wind?mix(m.wind,3):[0,0,0]):null,an=opt.anchor?mix(m.anchor,4):null,id=[...p.map(x=>x.toFixed(4)),...t.lit[k].map(x=>x.toFixed(6)),...(wd||[]).map(x=>x.toFixed(4))].join();let v=V.get(id);
        if(v===undefined){v=P.length/3;V.set(id,v);P.push(...p);L.push(...t.lit[k]);if(wd)W.push(...wd);if(an)A.push(...an);}I.push(v);}ends.push(I.length);}
    const prim=doc.createPrimitive().setAttribute('POSITION',acc(Float32Array.from(P),'VEC3')).setAttribute('_LIT',acc(Float32Array.from(L),'VEC3')).setIndices(acc(P.length/3>65535?Uint32Array.from(I):Uint16Array.from(I),'SCALAR')).setMaterial(mat).setExtras({seg:ends});
    if(opt.wind)prim.setAttribute('_WIND',acc(Float32Array.from(W),'VEC3'));if(opt.anchor)prim.setAttribute('_ANCHOR',acc(Float32Array.from(A),'VEC4'));
    const node=doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));if(opt.trs)node.setTranslation(opt.trs.t).setRotation(opt.trs.r).setScale(opt.trs.s);scene.addChild(node);count[name]=[I.length/3,(ends[2]-ends[0])/3,P.length/3].join('/');}
  const of=k=>plan.tris.filter(t=>t.kind===k&&t.lit);
  put('LitFloor',of('floor'),mats[1]);put('LitSolid',of('solid'),mats[0]);put('LitLeaf',of('leaf'),mats[0],{wind:true});put('LitGlass',of('glass'),mats[0]);
  meshes.forEach((m,i)=>{if(m.kind==='mover')put('Lit'+m.name,plan.tris.filter(t=>t.m===i),mats[0],{local:true,anchor:!!m.anchor,trs:m.trs});});
  data.shadow.forEach(s=>{const un=require('./index').un,P=un(s.pos,Float32Array),I=un(s.idx,Uint32Array),prim=doc.createPrimitive();const map=new Map(),Q=[],J=[];for(const v of I){if(!map.has(v)){map.set(v,Q.length/3);Q.push(P[v*3],P[v*3+1],P[v*3+2]);}J.push(map.get(v));}
    prim.setAttribute('POSITION',acc(Float32Array.from(Q),'VEC3')).setIndices(acc(Q.length/3>65535?Uint32Array.from(J):Uint16Array.from(J),'SCALAR')).setExtras({two:s.two,cut:s.cut});scene.addChild(doc.createNode('LitShadow').setMesh(doc.createMesh('LitShadow').addPrimitive(prim)));count.LitShadow=J.length/3;});
  /* 影子裡少的是夕陽的暖光，所以偏藍：每個顏色剩幾成 = a + a(1-a)·shade，最小平方法 */
  let shade=null;if(cfg.glow){const C=u16(got.color1),S=u16(got.shade1),up=[0,0,0],down=[0,0,0];for(let i=0;i<C.length;i+=20){const c=[0,1,2].map(k=>HALF[C[i+k]]),q=[0,1,2].map(k=>HALF[S[i+k]]),a=lum(q,0)/lum(c,0);if(!(a>.02&&a<.97))continue;const x=a*(1-a);for(let k=0;k<3;k++){up[k]+=x*(q[k]/c[k]-a);down[k]+=x*x;}}shade=up.map((v,k)=>+(v/down[k]).toFixed(3));note('影子色偏 '+shade.join('/'));}
  scene.setExtras(top?{range,albedo,glow:top,shade}:{range,albedo});
  // 不要加 keepExtras：原始模型的面帶著 extras（passes），會被留下來，舊材質、舊貼圖就跟著寫進檔案
  await doc.transform(prune({keepAttributes:true}));
  root.listBuffers().slice(1).forEach(b=>b.dispose());
  fs.mkdirSync(OUT,{recursive:true});const file=path.join(OUT,cfg.out);await io.write(file,doc);
  note('寫好 '+cfg.out+' '+(fs.statSync(file).size/1024).toFixed(0)+' KB（圖 '+imgs.map(b=>(b.length/1024).toFixed(0)).join('＋')+'）底色比 '+albedo.toFixed(2)+'；'+Object.entries(count).map(([k,v])=>k+' '+v).join('、'));
};
