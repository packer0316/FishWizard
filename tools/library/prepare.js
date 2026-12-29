// 將 Tripo 原始書與座分件，輸入已解壓並套用節點變換的 GLB，座標 Y 朝上、正面朝 +X。
'use strict';
const sharp=require('sharp'), path=require('path');
const {NodeIO}=require('@gltf-transform/core');
const {EXTTextureWebP}=require('@gltf-transform/extensions');
(async()=>{
  const io=new NodeIO().registerExtensions([EXTTextureWebP]);
  const doc=await io.read(process.argv[2]), root=doc.getRoot(), scene=root.listScenes()[0];
  const mesh=root.listMeshes()[0],prim=mesh.listPrimitives()[0],mat=prim.getMaterial();
  const P=prim.getAttribute('POSITION'),I=prim.getIndices().getArray();
  const acc=(type,a)=>doc.createAccessor().setType(type).setArray(a).setBuffer(root.listBuffers()[0]);
  // 兩片網格在 y=.2～.31 之間有淨空，逐面檢查，避免誤切書頁。
  for(const book of [false,true]){
    const name=book?'Grimoire':'Lectern',map=new Map(),index=[];
    for(let i=0;i<I.length;i+=3){
      const face=I.slice(i,i+3),high=face.filter(k=>P.getElement(k,[])[1]>.25).length;
      if(high!==0&&high!==3) throw Error('Book touches its lectern');
      if(book!==(high===3))continue;
      for(const k of face){ if(!map.has(k))map.set(k,map.size);index.push(map.get(k)); }
    }
    const piece=doc.createPrimitive().setIndices(acc('SCALAR',new Uint16Array(index))).setMaterial(mat);
    for(const semantic of ['POSITION','NORMAL','TEXCOORD_0']){
      const input=prim.getAttribute(semantic), a=[];
      for(const k of map.keys()){
        let [x,y,z]=input.getElement(k,[]);
        if(semantic==='POSITION')a.push(-z*7.85,(y-(book ? .581 : 0))*7.85,x*7.85);
        if(semantic==='NORMAL')a.push(-z,y,x);
        if(semantic==='TEXCOORD_0')a.push(x,y);
      }
      piece.setAttribute(semantic,acc(input.getType(),new Float32Array(a)));
    }
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(piece))
      .setTranslation(book?[0,6.76,-28]:[0,2.91,-28]).setRotation(book?[-Math.sin(.087),0,0,Math.cos(.087)]:[0,0,0,1]));
    console.log(name,index.length/3);
  }
  for(const n of root.listNodes())if(n.getMesh()===mesh)n.dispose();
  const {prune}=require('@gltf-transform/functions');
  await doc.transform(prune());
  doc.createExtension(EXTTextureWebP).setRequired(true);
  mat.setName('IlluminatedManuscript').setNormalScale(.78);
  for(const [tex,size,key] of [[mat.getBaseColorTexture(),768,'GildedLeather'],[mat.getNormalTexture(),512,'BindingNormal'],[mat.getMetallicRoughnessTexture(),256,'ManuscriptMetalRough']]){
    const image=sharp(tex.getImage()).resize(size,size);
    tex.setImage(await image.webp({quality:size===768?89:87,effort:6,smartSubsample:true}).toBuffer()).setMimeType('image/webp').setName(key);
  }
  await io.write(path.join(__dirname,'Grimoire.glb'),doc);
})().catch(e=>{console.error(e);process.exitCode=1});
