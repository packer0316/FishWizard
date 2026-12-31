/* 烘好、減面、合成過的資料 → 遊戲用的 GLB。node pack.js <烘焙輸出資料夾> <DartPub_v1.glb> [node_modules]
 *
 * 第 0 頁的主圖品質要 95：塊跟塊排得很近，壓太重牆面接縫會出現一條淡線
 * 節點：PubFloor（地板，接影子）、PubCeil（天花板與橫樑）、PubBrick（靶牆的磚）、PubSolid（其餘全部）
 * 頂點：POSITION、TEXCOORD_0、_SWAY = [離掛點多遠 ÷ 2, 第幾盞燈 ÷ 8]（吊燈晃動）
 * 材質：baseColorTexture = 全部燈的顏色（(顏色 ÷ range) 的立方根；a = 壁爐佔幾成，.5～1 代表 0～1）
 *       emissiveTexture = 一半大小的比例圖（rgb = 鏢靶霓虹佔幾成的平方根；a = 吧檯的燈佔幾成，.5～1 代表 0～1）
 *       normalTexture（第 1 頁）= 會重複的地板木紋，(顏色 ÷ extras.wood) 的平方根；地板的主圖只存光。地板的 _SWAY.x = 1 是木地板、0 是墊子銅條
 *       normalTexture（PubBrick）= 會重複的磚紋：r = 明暗的平方根、gb = 法線 xy、a = 顏色偏哪一頭；磚牆的主圖只存平滑的光
 * 場景 extras：brick（磚紋的邊長、上限、兩頭的顏色）、wood（木紋的上限）、range、neon0（平常霓虹開幾成） */
'use strict';
const fs=require('fs'),path=require('path'),[,,DIR,OUT,NM='D:/GIT_TMD/Git_Self_Project/chineseFish/tools/node_modules']=process.argv,R=n=>require(path.join(path.resolve(NM),n));
const sharp=R('sharp'),{NodeIO,Document}=R('@gltf-transform/core'),{EXTTextureWebP}=R('@gltf-transform/extensions');
(async()=>{const J=JSON.parse(fs.readFileSync(path.join(DIR,'bake.json'),'utf8')),doc=new Document(),buf=doc.createBuffer(),scene=doc.createScene('scene');doc.createExtension(EXTTextureWebP).setRequired(true);const size={};
 const mats=[];let brick;for(let i=0;i<J.pages.length;i++){const [w,h]=i?J.pages[i]:J.page0,tex=async(n,W,H,q,aq)=>{const b=await sharp(fs.readFileSync(path.join(DIR,n+i+'.rgba')),{raw:{width:W,height:H,channels:4}}).webp({quality:q,alphaQuality:aq,smartSubsample:true,effort:6}).toBuffer();size[n+i]=(b.length/1024|0)+' KB';return doc.createTexture(n+i).setImage(b).setMimeType('image/webp');};
  mats.push(doc.createMaterial('page'+i).setBaseColorTexture(await tex('all',w,h,i?88:95,85)).setEmissiveTexture(await tex('mix',w/2,h/2,92,85)).setDoubleSided(true));
  if(i===0){const n=J.bricks.tile,b=await sharp(fs.readFileSync(path.join(DIR,'brick.rgba')),{raw:{width:n,height:n,channels:4}}).webp({nearLossless:true,quality:40,effort:6}).toBuffer();size.brick=(b.length/1024|0)+' KB';brick=doc.createMaterial('page0').setBaseColorTexture(mats[0].getBaseColorTexture()).setEmissiveTexture(mats[0].getEmissiveTexture()).setNormalTexture(doc.createTexture('brick').setImage(b).setMimeType('image/webp')).setDoubleSided(true);}
  if(i===1){const b=await sharp(fs.readFileSync(path.join(DIR,'wood.rgba')),{raw:{width:J.tile,height:J.tile,channels:4}}).removeAlpha().webp({quality:84,effort:6}).toBuffer();size.wood=(b.length/1024|0)+' KB';mats[1].setNormalTexture(doc.createTexture('wood').setImage(b).setMimeType('image/webp'));}}
 const acc=(a,t,n)=>doc.createAccessor().setArray(a).setType(t).setNormalized(!!n).setBuffer(buf),count={};
 for(const name in J.mesh){const rd=(f,A)=>{const b=fs.readFileSync(path.join(DIR,name+'.s'+f));return new A(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));},V=rd('.v.bin',Float32Array),I=rd('.i.bin',Uint32Array),n=V.length/7,P=new Float32Array(n*3),U=new Uint16Array(n*2),W=new Uint16Array(n*2),q=x=>Math.max(0,Math.min(65535,Math.round(x*65535)));
  for(let i=0;i<n;i++){const k=i*7;P.set([V[k],V[k+1],V[k+2]],i*3);U[i*2]=q(V[k+3]);U[i*2+1]=q(1-V[k+4]);W[i*2]=q(V[k+5]/2);W[i*2+1]=q(V[k+6]/8);}
  const prim=doc.createPrimitive().setAttribute('POSITION',acc(P,'VEC3')).setAttribute('TEXCOORD_0',acc(U,'VEC2',true)).setIndices(acc(n>65535?I:Uint16Array.from(I),'SCALAR')).setMaterial(name==='PubBrick'?brick:mats[name==='PubSolid'?0:1]);if(name!=='PubCeil'&&name!=='PubBrick')prim.setAttribute('_SWAY',acc(W,'VEC2',true));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));count[name]=I.length/3;}
 scene.setExtras({range:J.range,neon0:J.neon0,wood:J.wood,brick:J.bricks});fs.mkdirSync(path.dirname(path.resolve(OUT)),{recursive:true});await new NodeIO().registerExtensions([EXTTextureWebP]).write(path.resolve(OUT),doc);
 console.log(path.basename(OUT),(fs.statSync(OUT).size/1024|0)+' KB',JSON.stringify(size),'三角形',JSON.stringify(count));})().catch(e=>{console.error(e);process.exit(1);});
