// node tools/library/build.js <輸出.glb>。完整場景的面數包含獨立魔法書、書座和四本浮書。
'use strict';
const path=require('path'), fs=require('fs');
const {NodeIO}=require('@gltf-transform/core'), {EXTTextureWebP}=require('@gltf-transform/extensions');
const {Vector3,Color}=require('three');
const rgb={wood:0x623e30,amber:0x815336,dark:0x3c281e,black:0x231612,bronze:0x795034,gold:0xc99952,
  iron:0x4a3524,inner:0xffdfa1,stone:0x998979,shade:0x756557,light:0xffdfa1,floor:0xffffff,shelf:0xffffff,view:0xffffff,parchment:0xdec18e,
  jade:0x305249,wine:0x702e22,navy:0x243e4f};
const groups={},V=a=>new Vector3(...a),pi=Math.PI;
// 只針對封閉的固定木作、柱體與金屬件。用所有演出鏡位的包圍盒外加緩衝，
// 丟掉整個範圍都不可能從外側看到的面。保留單片建材與會轉動的書。
const eyes=require('../slim_worlds/data.json').cams.map(c=>c.p);
const lo=[-13,.3,-20],hi=[13,12,22];
for(const eye of eyes)for(let i=0;i<3;i++){
  lo[i]=Math.min(lo[i],eye[i]-.75);
  hi[i]=Math.max(hi[i],eye[i]+.75);
}
function exterior(m,a,b,c,d,uv,smooth){
  if(part!=='Folios' && !process.argv.includes('--full')){
    const n=V(b).sub(V(a)).cross(V(d).sub(V(a))).normalize().toArray();
    const max=n.reduce((s,k,i)=>s+k*((k<0?lo[i]:hi[i])-a[i]),0);
    if(max<-.005)return;
  }
  quad(m,a,b,c,d,uv,smooth);
}
let part='';
const type=m=>part||({bronze:'Brass',gold:'Brass',shelf:'Stacks',floor:'Pavement',view:'Vista'}[m]||'Joinery');
function data(name){
  return groups[name]||(groups[name]={indices:[],p:[],n:[],uv:[],c:[]});
}
function quad(m,a,b,c,d,uv,smooth){
  if(!rgb[m]) throw Error('unknown '+m);
  const g=data(type(m)),k=g.p.length/3;
  const normal=V(b).sub(V(a)).cross(V(d).sub(V(a))).normalize();
  if(normal.lengthSq()<.99)throw Error('degenerate '+[m,a,b,c,d]);
  const col=new Color(rgb[m]).convertSRGBToLinear().toArray().map(x=>Math.round(255*x));
  const points=[a,b,c,d];
  const e=[V(b).sub(V(a)),V(d).sub(V(a))].sort((p,q)=>q.lengthSq()-p.lengthSq());
  const grain=[e[0].normalize(),e[0].clone().cross(normal)];
  for(let i=0;i<4;i++){
    const v=points[i];
    g.p.push(...v);g.n.push(...(smooth?smooth[i]:normal.toArray()));g.c.push(...col);
    if(uv)g.uv.push(...uv[i]);
    else {
      // 木頭、石材（+20）、黃銅（+40）的著色器相同，用 UV 的分區分辨是哪一種；後牆立柱的正面（+60、+62）自己給 UV，見 room.js 的 post。
      const stone=m==='stone'||m==='shade'||m==='floor';
      const u=Math.abs(normal.x)>.67?v[2]:v[0], t=Math.abs(normal.y)>.62?v[2]:v[1];
      // 木紋順著每塊木料的長邊走：立柱是直的，橫樑、層板是橫的。
      if(stone)g.uv.push(u*.1+20,t*.1);
      else if(m==='bronze'||m==='gold'||m==='iron')g.uv.push(u*.1+40,t*.1);
      else g.uv.push(V(v).dot(grain[0])*.1,V(v).dot(grain[1])*.1);
    }
  }
  g.indices.push(k,k+1,k+2,k,k+2,k+3);
}
function box(m,x,y,z,w,h,d,yaw=0){
  const C=Math.cos(yaw),S=Math.sin(yaw);
  const p=(a,b,c)=>[x+(a*w*C+c*d*S)/2,y+b*h/2,z+(-a*w*S+c*d*C)/2];
  for(const s of [-1,1]){
    exterior(m,p(-s,-1,s),p(s,-1,s),p(s,1,s),p(-s,1,s));
    exterior(m,p(s,-1,s),p(s,-1,-s),p(s,1,-s),p(s,1,s));
    exterior(m,p(-1,s,s),p(1,s,s),p(1,s,-s),p(-1,s,-s));
  }
}
function rod(m,a,b,r,n=6,r2=r){
  const axis=V(b).sub(V(a)).normalize();
  const u=new Vector3(0,0,1);
  if(Math.abs(axis.z)>.9)u.set(1,0,0);
  const v=axis.clone().cross(u).normalize();u.copy(v).cross(axis);
  function tip(o,R,i){
    const angle=2*pi*i/n;
    return V(o).addScaledVector(u,R*Math.cos(angle)).addScaledVector(v,R*Math.sin(angle)).toArray();
  }
  for(let i=0;i<n;i++)exterior(m,tip(a,r,i),tip(a,r,i+1),tip(b,r2,i+1),tip(b,r2,i));
}
const api={quad,box,rod,side:exterior};
require('./stairs')(api);
part='Lamps';require('./lamps')({quad:exterior});part='';
require('./room')(api);
part='Balcony';require('./room').terrace(api);
part='Folios';require('./room').books(api);

(async()=>{
  const io=new NodeIO().registerExtensions([EXTTextureWebP]);
  const doc=await io.read(path.join(__dirname,'Grimoire.glb')),root=doc.getRoot(),scene=root.listScenes()[0];
  const acc=(type,a)=>doc.createAccessor().setType(type).setArray(a).setBuffer(root.listBuffers()[0]);
  // 大理石、木紋是 ambientCG 的 CC0 實拍材質：marble = Marble014（地板、石階、柱座共用）、wood = Wood026。
  const images={};
  const image=f=>images[f]||(images[f]=doc.createTexture(f).setImage(fs.readFileSync(path.join(__dirname,f+'.webp'))).setMimeType('image/webp'));
  for(const [name,{indices,p,n,uv,c}] of Object.entries(groups)){
    if(p.length/3>65535||p.some(x=>!Number.isFinite(x)))throw Error(name);
    const mat=doc.createMaterial(name).setDoubleSided(true)
      .setRoughnessFactor(name==='Pavement' ? .52 : name==='Brass' ? .37 : .76)
      .setMetallicFactor(name==='Brass' ? .66 : 0);
    const file={Stacks:'shelves',Vista:'view',Pavement:'marble',Joinery:'wood',Balcony:'wood'}[name];
    if(file){
      const tex=image(file);
      mat.setBaseColorTexture(tex);
      if(name==='Vista')mat.setEmissiveTexture(tex).setEmissiveFactor([.84,.81,.73]);
    }
    const prim=doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR',new Uint16Array(indices)))
      .setAttribute('POSITION',acc('VEC3',new Float32Array(p))).setAttribute('NORMAL',acc('VEC3',new Float32Array(n)))
      .setAttribute('TEXCOORD_0',acc('VEC2',new Float32Array(uv)))
      .setAttribute('COLOR_0',acc('VEC3',new Uint8Array(c)).setNormalized(true));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  const tris=root.listMeshes().map(m=>[m.getName(),m.listPrimitives().reduce((v,p)=>v+p.getIndices().getCount()/3,0)]);
  const sum=tris.reduce((a,t)=>a+t[1],0);
  // js/library.js 在遊戲內建立的三張雙面紙（loosePages）及燈暈、浮塵（gleams）。
  const pages=3*16*8*2,fx=160;
  console.log(Object.fromEntries(tris),'GLB',sum,'pages',pages,'with FX',sum+pages+fx);
  if(sum+pages+fx>18000) throw Error('Library exceeds triangle budget.');
  await io.write(process.argv[2],doc);
})().catch(e=>{console.error(e);process.exitCode=1;});
