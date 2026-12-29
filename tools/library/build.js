/* 皇家魔法圖書館的原始模型，不要手動改。輸出到 tools/lit_worlds/source/RoyalLibrary_v2.glb，
 * 再跑 node tools/lit_worlds library 把光影烘進貼圖，才是遊戲用的檔案。
 *
 *   node tools/library/build.js <輸出.glb> [--full]      --full = 保留所有鏡頭都看不到的面（檢查形狀用）
 *
 * 1 依 stairs、lamps、room 產生形狀；飾條是畫的（bands.js）
 * 2 魔法書與書座依畫面像素誤差減面（slim.js）
 * 3 刪掉所有鏡頭都看不到的面：平常視角、cams.json 裡各場開獎的鏡位（含左右鏡射）、烘地板光澤的鏡像鏡頭
 *
 * 所以這個場景只有在錄過的鏡位才是完整的。新增或改了開獎運鏡，先跑 node tools/library/record.js 重錄 cams.json，再重跑這支。 */
'use strict';
const path=require('path'), fs=require('fs');
const {NodeIO}=require('@gltf-transform/core'), {EXTTextureWebP}=require('@gltf-transform/extensions');
const {Vector3,Color}=require('three');
const BANDS=require('./bands'), SETS=Object.keys(BANDS), slim=require('./slim');
const FULL=process.argv.includes('--full');
const rgb={wood:0x623e30,amber:0x815336,dark:0x3c281e,black:0x231612,bronze:0x795034,gold:0xc99952,
  stone:0x998979,shade:0x756557,light:0xffdfa1,inner:0xffdfa1,floor:0xffffff,shelf:0xffffff,view:0xffffff,iron:0x4a3524,
  jade:0x305249,wine:0x702e22,navy:0x243e4f};
const kind=m=>/^(stone|shade|floor)$/.test(m)?1:/^(bronze|gold|iron)$/.test(m)?2:0;      // 0 木、1 石、2 黃銅
const linear=m=>new Color(rgb[m]).convertSRGBToLinear().toArray();
const groups={},V=a=>new Vector3(...a);
let part='';
const type=m=>part||({shelf:'Stacks',floor:'Pavement',view:'Vista'}[m]||'Joinery');
const data=name=>groups[name]||(groups[name]={indices:[],p:[],n:[],uv:[],c:[]});
/* 四個角依序繞一圈，正面朝 (b-a)×(d-a)。uv、smooth（每個角的法線）、tint（頂點色）可省略 */
function quad(m,a,b,c,d,uv,smooth,tint){
  if(!rgb[m]) throw Error('unknown '+m);
  const g=data(type(m)),k=g.p.length/3;
  const normal=V(b).sub(V(a)).cross(V(d).sub(V(a))).normalize();
  if(normal.lengthSq()<.99)throw Error('degenerate '+[m,a,b,c,d]);
  const col=(tint||linear(m)).map(x=>Math.round(255*x));
  const points=[a,b,c,d];
  const e=[V(b).sub(V(a)),V(d).sub(V(a))].sort((p,q)=>q.lengthSq()-p.lengthSq());
  const grain=[e[0].normalize(),e[0].clone().cross(normal)];
  for(let i=0;i<4;i++){
    const v=points[i];
    g.p.push(...v);g.n.push(...(smooth?smooth[i]:normal.toArray()));g.c.push(...col);
    if(uv)g.uv.push(...uv[i]);
    else {
      // 木頭、石材（+20）、黃銅（+40）的著色器相同，用 UV 的分區分辨是哪一種；後牆立柱的正面（+60、+62）、飾條（100 以上）自己給 UV。
      const u=Math.abs(normal.x)>.67?v[2]:v[0], t=Math.abs(normal.y)>.62?v[2]:v[1];
      // 木紋順著每塊木料的長邊走：立柱是直的，橫樑、層板是橫的。
      if(kind(m)===1)g.uv.push(u*.1+20,t*.1);
      else if(kind(m)===2)g.uv.push(u*.1+40,t*.1);
      else g.uv.push(V(v).dot(grain[0])*.1,V(v).dot(grain[1])*.1);
    }
  }
  g.indices.push(k,k+1,k+2,k,k+2,k+3);
}
/* 朝 dir 的一片面，角的順序不用管正反。m 是飾條的名字時：a→b 沿著飾條、b→c 橫過飾條，s = [a 那一邊, c 那一邊] 離起點幾公尺。
 * 飾條的 uv：u = 100 ×（第幾組＋1）＋ 50 ＋ 沿著走的公尺數（加 shift，相鄰的台階才不會是同一段紋路），v = 離起點的公尺數 */
function face(m,[a,b,c,d],dir,s,shift=0){
  const flip=V(b).sub(V(a)).cross(V(d).sub(V(a))).dot(V(dir))<0;
  let uv;
  if(BANDS[m]){
    const axis=V(b).sub(V(a)).normalize(), lead=[0,1,2].reduce((p,k)=>Math.abs(axis.getComponent(k))>Math.abs(axis.getComponent(p))?k:p,0);
    const at=v=>100*(SETS.indexOf(m)+1)+50+v[lead]+shift, [lo,hi]=s;
    uv=[[at(a),lo],[at(b),lo],[at(c),hi],[at(d),hi]];
    m=BANDS[m][0][0];
  }
  const tint=uv&&[1,1,1];                                      // 顏色由著色器查表
  if(flip)quad(m,b,a,d,c,uv&&[uv[1],uv[0],uv[3],uv[2]],null,tint);
  else quad(m,a,b,c,d,uv,null,tint);
}
/* 直立的方塊，頂面底面可省；w1、d1 = 頂端的寬與深（上下不一樣寬時）。飾條由 y0 往上 */
function tower(m,x,z,w,d,y0,y1,{w1=w,d1=d,top,bottom}={}){
  const p=(i,j,k)=>[x+i*(k?w1:w)/2,k?y1:y0,z+j*(k?d1:d)/2];
  for(const [i,j] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const l=i?[i,-1]:[-1,j],r=i?[i,1]:[1,j];
    face(m,[p(...l,0),p(...r,0),p(...r,1),p(...l,1)],[i,0,j],[0,y1-y0]);
  }
  const lid=k=>[p(-1,-1,k),p(1,-1,k),p(1,1,k),p(-1,1,k)];
  if(top)face(top,lid(1),[0,1,0]);
  if(bottom)face(bottom,lid(0),[0,-1,0]);
}
const box=(m,x,y,z,w,h,d)=>tower(m,x,z,w,d,y-h/2,y+h/2,{top:m,bottom:m});
/* 細圓柱：一片面朝向場地中央，左右兩邊的法線往外撇，光影就是圓的。欄杆柱在畫面上只有兩三個像素寬 */
function slat(m,a,b,r,r2=r,uv){
  const axis=V(b).sub(V(a)).normalize(), mid=V(a).add(V(b)).multiplyScalar(.5);
  const look=new Vector3(0,mid.y,4).sub(mid);
  look.addScaledVector(axis,-look.dot(axis)).normalize();
  const side=axis.clone().cross(look).normalize(), n=s=>look.clone().multiplyScalar(.5).addScaledVector(side,s*.866).toArray();
  const p=(o,k)=>V(o).addScaledVector(side,k).toArray();
  quad(m,p(a,r),p(b,r2),p(b,-r2),p(a,-r),uv,[n(1),n(1),n(-1),n(-1)]);
}
/* 彎曲的圓管（扶手）：一段一片面，接頭的兩個角共用，不會裂開 */
function ribbon(m,points,r){
  const P=points.map(V),look=P.map(p=>new Vector3(0,p.y+2,4).sub(p)),side=P.map((p,i)=>{
    const t=P[Math.min(i+1,P.length-1)].clone().sub(P[Math.max(i-1,0)]).normalize();
    look[i].addScaledVector(t,-look[i].dot(t)).normalize();
    return t.cross(look[i]).normalize();
  });
  const p=(i,k)=>P[i].clone().addScaledVector(side[i],k*r).toArray(), n=(i,k)=>look[i].clone().multiplyScalar(.5).addScaledVector(side[i],k*.866).toArray();
  for(let i=0;i+1<P.length;i++)quad(m,p(i,1),p(i+1,1),p(i+1,-1),p(i,-1),null,[n(i,1),n(i+1,1),n(i+1,-1),n(i,-1)]);
}
/* 繞直軸轉一圈。每列為半徑、高度、連到下一圈的材質；折角超過 50 度才留稜線 */
function lathe([x,z],sides,profile){
  const slope=profile.slice(0,-1).map(([r,h],j)=>{ const a=profile[j+1][0]-r,b=profile[j+1][1]-h,l=Math.hypot(a,b); return [b/l,-a/l]; });
  const joint=(j,o)=>{ const a=slope[j],b=slope[o]; if(!b||a[0]*b[0]+a[1]*b[1]<.64)return a; const n=[a[0]+b[0],a[1]+b[1]],l=Math.hypot(...n); return [n[0]/l,n[1]/l]; };
  const at=(k,i)=>{ const a=2*Math.PI*i/sides; return [x+profile[k][0]*Math.cos(a),profile[k][1],z+profile[k][0]*Math.sin(a)]; };
  const turn=(n,i)=>{ const a=2*Math.PI*i/sides; return [n[0]*Math.cos(a),n[1],n[0]*Math.sin(a)]; };
  for(let j=0;j<slope.length;j++){
    const lo=joint(j,j-1),hi=joint(j,j+1);
    for(let i=0;i<sides;i++)quad(profile[j][2],at(j,i),at(j+1,i),at(j+1,i+1),at(j,i+1),null,[turn(lo,i),turn(hi,i),turn(hi,i+1),turn(lo,i+1)]);
  }
}
/* 一格書櫃：層板前緣所在的平面，一片面。書排、層板的厚度與遮擋由 js/library.js 的 stacks 沿視線算。
 * uv：u = 10 ×（第幾格＋1）＋ 1 ＋ 橫向 0～1，v = 第幾層。頂點色：r = 層高 ÷ 2 公尺、g = 長度 ÷ 16 公尺、b = 靠側牆 */
function books(at,y,h,rows,bay,length,side){
  const u=10*(bay+1)+1, p=[at(0,y),at(1,y),at(1,y+h),at(0,y+h)], uv=[[u,0],[u+1,0],[u+1,rows],[u,rows]], tint=[h/rows/2,length/16,side];
  const n=V(p[1]).sub(V(p[0])).cross(V(p[3]).sub(V(p[0]))), dir=side?[-p[0][0],0,0]:[0,0,1];
  if(n.dot(V(dir))<0)quad('shelf',p[1],p[0],p[3],p[2],[uv[1],uv[0],uv[3],uv[2]],null,tint);
  else quad('shelf',...p,uv,null,tint);
}
const api={quad,face,tower,box,slat,ribbon,lathe,books};
require('./stairs')(api);
part='Lamps';require('./lamps')(api);part='';
require('./room')(api);
part='Balcony';require('./room').terrace(api);
part='Folios';require('./room').books(api);

(async()=>{
  const io=new NodeIO().registerExtensions([EXTTextureWebP]);
  const doc=await io.read(path.join(__dirname,'Grimoire.glb')),root=doc.getRoot(),scene=root.listScenes()[0];
  const report=await slim(doc,groups,FULL);
  const acc=(type,a)=>doc.createAccessor().setType(type).setArray(a).setBuffer(root.listBuffers()[0]);
  // 大理石、木紋是 ambientCG 的 CC0 實拍材質：marble = Marble014（地板、石階、柱座共用）、wood = Wood026。
  const images={};
  const image=f=>images[f]||(images[f]=doc.createTexture(f).setImage(fs.readFileSync(path.join(__dirname,f+'.webp'))).setMimeType('image/webp'));
  for(const [name,{indices,p,n,uv,c}] of Object.entries(groups)){
    if(p.length/3>65535||p.some(x=>!Number.isFinite(x)))throw Error(name);
    const mat=doc.createMaterial(name).setDoubleSided(true)
      .setRoughnessFactor(name==='Pavement' ? .52 : .76)
      .setMetallicFactor(0);
    const file={Stacks:'shelves',Vista:'view',Pavement:'marble',Joinery:'wood',Balcony:'wood'}[name];
    if(file){
      const tex=image(file);
      mat.setBaseColorTexture(tex);
      if(name==='Vista')mat.setEmissiveTexture(tex).setEmissiveFactor([.84,.81,.73]);
    }
    if(name==='Joinery')mat.setExtras({bands:SETS.map(k=>BANDS[k].map(([m,to])=>[...linear(m).map(x=>+x.toFixed(4)),kind(m),to===undefined?60:to]))});
    const prim=doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR',new Uint16Array(indices)))
      .setAttribute('POSITION',acc('VEC3',new Float32Array(p))).setAttribute('NORMAL',acc('VEC3',new Float32Array(n)))
      .setAttribute('TEXCOORD_0',acc('VEC2',new Float32Array(uv)))
      .setAttribute('COLOR_0',acc('VEC3',new Uint8Array(c)).setNormalized(true));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  const sum=Object.values(report).reduce((a,r)=>a+r.after,0);
  // js/library.js 在遊戲內建立的三張雙面紙（loosePages）及燈暈、浮塵（gleams）
  const pages=3*8*4*2, fx=4*2+76;
  console.table(report);
  console.log('GLB',sum,'＋紙頁',pages,'＋燈暈浮塵',fx,'＝',sum+pages+fx);
  if(!FULL&&sum+pages+fx>5500)throw Error('圖書館超過 5,500 面');
  await io.write(process.argv[2],doc);
})().catch(e=>{console.error(e);process.exitCode=1;});
