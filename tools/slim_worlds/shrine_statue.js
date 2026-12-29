/* 月桂祭壇中央的巫師、尖拱和底座共用一個材質。母檔朝 +Z，底面在 y=0。
 * 在可見性與陰影掃描之前換掉整組 Oracle，保留既有節點變換。 */
'use strict';
const fs=require('fs'),path=require('path');
let model;
function replace(parts) {
  const L=require('./reduce');
  const {g,P}=L.load(fs.readFileSync(path.join(__dirname,'MourningWizard.glb')));
  const dst=parts.find(p=>p.name==='Oracle');
  if(!dst||P.length!==1||!P[0].hasUV||P[0].I.length>7000*3) throw Error('Invalid shrine memorial');
  model=g;
  const {W,Nr,UV,I}=P[0];
  // 讓矩形石座坐進半徑 4.96 × 4.02 的橢圓石台，避免角落懸空。
  for(let i=0;i<W.length;i+=3){
    W[i]*=8.6;
    W[i+1]=1.395+8.6*W[i+1];
    W[i+2]=-25.4+8.6*W[i+2];
  }
  Object.assign(dst,{W,Nr,UV,I,th:undefined,hasUV:true});
  L.weld(dst);L.thick([dst]);
}

// 取代舊的兩張貼圖，再加入共用的粗糙度和金屬度圖。原版圖像不會留在遊戲檔中。
function surfaces(j) {
  const {j:src,bin}=model,m=src.materials[0],p=m.pbrMetallicRoughness;
  const dst=j.materials.find(m=>m.name==='Oracle_PBR');
  const albedo=dst.pbrMetallicRoughness.baseColorTexture.index,normal=dst.normalTexture.index;
  const orm=j.textures.length,images=new Map();
  function use(slot,id){
    const tex=src.textures[id],webp=tex.extensions?.EXT_texture_webp;
    const image=src.images[webp?webp.source:tex.source];
    const view=src.bufferViews[image.bufferView],offset=view.byteOffset||0;
    const at=j.textures[slot]?.source??j.images.length;
    const out={name:image.name,mimeType:image.mimeType};
    images.set(out,bin.subarray(offset,offset+view.byteLength));
    j.images[at]=out;
    const sampler=j.textures[normal].sampler;
    if(webp){
      const key='EXT_texture_webp';
      for(const k of ['extensionsUsed','extensionsRequired']){
        j[k]=[...new Set([...(j[k]||[]),key])];
      }
      j.textures[slot]={sampler,extensions:{[key]:{source:at}}};
    }else j.textures[slot]={sampler,source:at};
    return {index:slot};
  }
  dst.pbrMetallicRoughness={...p,baseColorTexture:use(albedo,p.baseColorTexture.index),
    metallicRoughnessTexture:use(orm,p.metallicRoughnessTexture.index)};
  dst.normalTexture={...m.normalTexture,...use(normal,m.normalTexture.index)};
  return images;
}
module.exports={replace,surfaces};
