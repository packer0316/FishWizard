/* 在遊戲頁面裡執行（由 index.js 注入，遊戲要用 ?lit=0 開，才是即時算光照的原始場景）。
 *   __lit.meshes()          這個場景要烘的網格
 *   __lit.render(工作, 網址)  照攤好的位置把每一面畫進烘焙圖，結果 POST 回 index.js
 * 做法：頂點著色器最後把 gl_Position 換成烘焙圖上的位置，其餘（法線、視線、影子、霧）照鏡頭原本的位置算，所以顏色跟畫面上一模一樣。
 *       遊戲裡會照距離補的霧（js/lit.js 的 FOG）先扣掉，不進圖。 */
window.__lit=(function(){
  'use strict';
  const T=THREE,S=SG,R=S.gfx.renderer,scene=S.gfx.scene,key=window.__litKey,duel=key==='duel',root=duel?S.duel.root:scene.getObjectByName(key==='castle'?'Castle':key);
  const MOVER=['Meridian','Grimoire','Folios'],SKIP=['Backdrop'];
  const b64=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);};
  const un=(s,C)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<u.length;i++)u[i]=b.charCodeAt(i);return new C(u.buffer);};
  const wide=at=>{const n=at.count,k=at.itemSize,o=new Float32Array(n*k),g=['getX','getY','getZ','getW'];for(let i=0;i<n;i++)for(let j=0;j<k;j++)o[i*k+j]=at[g[j]](i);return o;};
  scene.updateMatrixWorld(true);
  const list=[],shadows=[];
  root.traverse(o=>{if(!o.isMesh||(duel&&!o.visible))return;const m=o.material;
    if(o.name==='StaticShadow'){shadows.push(o);return;}
    if(!(m.isMeshStandardMaterial||m.isMeshBasicMaterial)||SKIP.includes(o.name)||/^(ShadowOnly|DepthOnly)$/.test(m.name)||m.colorWrite===false)return;
    list.push(o);});
  const smooth=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x);};
  /* 隨風擺動的幅度（公尺），每個頂點一份；js/lit.js 只用一種風 */
  function wind(o){const m=o.material,at=o.geometry.attributes,n=at.position.count,w=new Float32Array(n*3),y=i=>at.position.getY(i),v=i=>at.uv.getY(i);let any=false;const put=(i,x,z)=>{w[i*3]=x;w[i*3+2]=z||0;if(x||z)any=true;};
    if(m.name==='world-solid'){const ext=S.slotmat.sets[m.userData.slotKey].ext;for(let i=0;i<n;i++)if(ext[(Math.round(at.aSlot.getX(i))>>2)*4+1]===1)put(i,.074*v(i)+1e-6,.18*v(i));}
    else if(m.name==='world-crown'||(key==='shrine'&&o.name==='Fern'))for(let i=0;i<n;i++)put(i,.052*Math.max(0,y(i)*.072));
    else if(o.name==='Sakura')for(let i=0;i<n;i++)put(i,.10*smooth(0,11,y(i)));
    else if(m.name==='MoorWeeds')for(let i=0;i<n;i++)put(i,.045*(1-v(i))*(1-v(i)));
    else if(m.name==='GrassBlade')for(let i=0;i<n;i++)put(i,.08*Math.max(0,y(i)));
    return any?w:null;}
  const kind=o=>MOVER.includes(o.name)?'mover':o.renderOrder===10?'ground':o.material.transparent?'glass':o.material.alphaTest>0||o.material.userData.slotMasked||o.material.userData.moves?'leaf':'solid';
  function meshes(){
    return JSON.stringify({key,home:{p:S.cam.position.toArray(),q:S.cam.quaternion.toArray(),fov:S.cam.fov},
      shadow:shadows.map(o=>({pos:b64(world(o,'position')),idx:b64(Uint32Array.from(o.geometry.index.array)),two:o.customDepthMaterial.side===T.DoubleSide,cut:o.geometry.userData.cut||0})),
      meshes:list.map(o=>{const g=o.geometry,n=g.attributes.position.count,ix=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:n},(_,i)=>i),t=ix.length/3,seg=g.userData.seg,near=new Uint8Array(t),tail=new Uint8Array(t),w=wind(o);
        for(let i=0;i<t;i++){const k=i*3;near[i]=!seg||(k>=seg[0]&&k<seg[2])?1:0;tail[i]=o.name==='Balcony'||(seg&&k>=seg[1])?1:0;}
        const mv=kind(o)==='mover';
        return {name:o.name,seg:!!seg,mat:o.material.name,kind:kind(o),two:o.material.side===T.DoubleSide,trs:mv?{t:o.position.toArray(),r:o.quaternion.toArray(),s:o.scale.toArray()}:null,W:b64(world(o,'position')),L:mv?b64(wide(g.attributes.position)):null,anchor:g.attributes.anchor?b64(wide(g.attributes.anchor)):null,tag:duel&&g.attributes.aK?b64(Float32Array.from({length:n},(_,i)=>g.attributes.aK.getZ(i))):null,I:b64(ix),near:b64(near),tail:b64(tail),wind:w?b64(w):null};})});
  }
  function world(o,name){const a=wide(o.geometry.attributes[name]),v=new T.Vector3();for(let i=0;i<a.length;i+=3){v.fromArray(a,i).applyMatrix4(o.matrixWorld);v.toArray(a,i);}return a;}

  const uTile={value:new T.Vector4()},uMode={value:0},uHaze={value:new T.Vector4(scene.fog.color.r,scene.fog.color.g,scene.fog.color.b,duel?0:scene.fog.density)};      // 石臺的空氣很淡、鏡頭又不動，直接烘進去
  function patch(m,ground){if(m.userData.bakePatch)return;m.userData.bakePatch=true;const base=m.onBeforeCompile,own=Object.prototype.hasOwnProperty.call(m,'customProgramCacheKey')?m.customProgramCacheKey:()=>base.toString(),glass=m.transparent;
    m.customProgramCacheKey=()=>own.call(m)+'|bake'+(glass?1:0);
    m.onBeforeCompile=function(sh,r){base.call(m,sh,r);sh.uniforms.uTile=uTile;sh.uniforms.uMode=uMode;sh.uniforms.uHaze=uHaze;const end=(s,add)=>{const i=s.lastIndexOf('}');return s.slice(0,i)+add+'\n}'+s.slice(i+1);};
      sh.vertexShader='attribute vec3 aLit;\nuniform vec4 uTile;\nvarying vec3 vBake,vBakeAt;\n'+end(sh.vertexShader,'vBake=mvPosition.xyz;vBakeAt=(modelMatrix*vec4(transformed,1.)).xyz;gl_Position=vec4(aLit.xy*uTile.xy+uTile.zw*aLit.z,0.,aLit.z);');
      let f=sh.fragmentShader.replace(/\bdiscard\s*;/g,'{bakeA=0.;}').replace('#include <alphatest_fragment>','#ifdef USE_ALPHATEST\nif(diffuseColor.a<alphaTest)bakeA=0.;\n#endif');
      f=f.replace('#include <output_fragment>','bakeAlb=diffuseColor.rgb;\n#include <output_fragment>');
      sh.fragmentShader='float bakeA=1.;\nvec3 bakeAlb=vec3(0.);\nuniform float uMode;\nuniform vec4 uHaze;\nvarying vec3 vBake,vBakeAt;\n'+S.lit.FOG(key,ground)+end(f,'vec4 bk=gl_FragColor;if(any(isnan(bk.rgb))||any(isinf(bk.rgb)))bk.rgb=vec3(0.);\nbk.rgb=clamp(bk.rgb,0.,60.);vec4 hz=haze(vBake,vBakeAt,uHaze);bk.rgb=max(bk.rgb-hz.rgb*hz.a,0.)/(1.-hz.a);if(uMode>1.5)bk.rgb=bakeAlb;'+(duel?'if(uMode>2.5)bk.rgb=gBake;':'')+'\ngl_FragColor=vec4(bk.rgb,uMode>.5&&uMode<1.5?1.:'+(glass?'bk.a':'bakeA')+');');};
    m.blending=T.NoBlending;m.depthTest=m.depthWrite=false;m.alphaToCoverage=false;m.needsUpdate=true;}
  function build(job){return job.map(j=>{const o=list[j.mesh],g=new T.BufferGeometry(),src=o.geometry.attributes,ids=un(j.src,Uint32Array),ws=un(j.w,Float32Array),n=ids.length/3;
      for(const name in src){const k=src[name].itemSize,a=wide(src[name]),d=new Float32Array(n*k);for(let i=0;i<n;i++)for(let c=0;c<k;c++)d[i*k+c]=a[ids[i*3]*k+c]*ws[i*3]+a[ids[i*3+1]*k+c]*ws[i*3+1]+a[ids[i*3+2]*k+c]*ws[i*3+2];g.setAttribute(name,new T.BufferAttribute(d,k));}
      g.setAttribute('aLit',new T.BufferAttribute(un(j.lit,Float32Array),3));patch(o.material,kind(o)==='ground');
      const m=new T.Mesh(g,o.material);m.position.copy(o.position);m.quaternion.copy(o.quaternion);m.scale.copy(o.scale);m.receiveShadow=o.receiveShadow;m.frustumCulled=false;o.parent.add(m);m.updateMatrix();m.updateMatrixWorld(true);return {m,groups:j.groups,o};});}

  async function render(job,sizes,url){
    const meshes=build(job),e=S.env,sm=R.shadowMap;
    /* 只留場景自己：先畫一次靜態的影子 */
    const seen=[];scene.children.forEach(o=>{seen.push([o,o.visible]);o.visible=!!o.isLight||o===root||o===e.moon.target;});
    meshes.forEach(b=>{b.m.visible=false;});
    const eye=new T.PerspectiveCamera(40,16/9,.1,600),dummy=new T.WebGLRenderTarget(8,8);
    eye.position.copy(S.cam.position);eye.quaternion.copy(S.cam.quaternion);eye.updateMatrixWorld();
    if(!duel)[e.fill,e.spellLight,e.hitLight].concat(e.torchLights.map(t=>t.L)).forEach(l=>{l.intensity=0;});      // 石臺的火盆與補光一直亮著，烘進去
    e.moon.shadow.needsUpdate=true;R.setRenderTarget(dummy);R.render(scene,eye);sm.autoUpdate=false;sm.needsUpdate=false;e.moon.shadow.autoUpdate=false;e.moon.shadow.needsUpdate=false;
    list.forEach(o=>{o.layers.set(5);});root.traverse(o=>{if((o.isMesh||o.isPoints)&&!meshes.some(b=>b.m===o))o.layers.set(5);});
    const SS=4,big=new T.WebGLRenderTarget(512*SS,512*SS,{type:T.HalfFloatType,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false}),small=new T.WebGLRenderTarget(512,512,{type:T.FloatType,depthBuffer:false});
    const down=new T.ShaderMaterial({depthTest:false,depthWrite:false,blending:T.NoBlending,uniforms:{t:{value:big.texture}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'uniform highp sampler2D t;void main(){ivec2 p=ivec2(gl_FragCoord.xy)*'+SS+';vec4 s=vec4(0.);for(int y=0;y<'+SS+';y++)for(int x=0;x<'+SS+';x++){vec4 c=texelFetch(t,p+ivec2(x,y),0);s+=vec4(c.rgb*c.a,c.a);}gl_FragColor=vec4(s.a>0.?s.rgb/s.a:vec3(0.),s.a/'+(SS*SS)+'.);}'});
    const passes=['color','mask','shade','albedo'].concat(duel?['extra']:[]),ONLY={shade:[1],albedo:[1],extra:[0,2]},buf=new Float32Array(512*512*4),black=new T.Color(0,0,0),keep=new T.Color();R.getClearColor(keep);const ka=R.getClearAlpha();
    const bg=scene.background;scene.background=null;R.setClearColor(black,0);R.autoClear=true;
    for(let k=0;k<passes.length;k++){
      if(passes[k]==='shade'){R.setRenderTarget(e.moon.shadow.map);R.setClearColor(black,0);R.clear();}   // 整張影子圖設成最近 = 全部被擋住
      uMode.value=[0,1,0,2,3][k];const half=T.DataUtils.toHalfFloat;
      for(let page=0;page<sizes.length;page++){const [w,h]=sizes[page],NX=w/512,NY=h/512,out=new Uint16Array(w*h*4),only=ONLY[passes[k]];if(page===2?passes[k]!=='extra':only&&!only.includes(page))continue;
        for(let ty=0;ty<NY;ty++)for(let tx=0;tx<NX;tx++){
          uTile.value.set(NX,NY,NX-2*tx-1,NY-2*ty-1);R.setRenderTarget(big);R.setClearColor(black,0);R.clear();R.autoClear=false;
          for(const b of meshes)for(const g of b.groups){if(g.page!==page||g.box[2]*NX<tx||g.box[0]*NX>tx+1||g.box[3]*NY<ty||g.box[1]*NY>ty+1)continue;
            b.m.visible=true;b.m.geometry.setDrawRange(g.start,g.count);eye.position.fromArray(g.eye.p);eye.quaternion.fromArray(g.eye.q);eye.updateMatrixWorld();R.render(scene,eye);b.m.visible=false;}
          R.autoClear=true;S.gfx.pass(down,small);R.readRenderTargetPixels(small,0,0,512,512,buf);
          for(let y=0;y<512;y++)for(let x=0;x<512;x++){const a=(y*512+x)*4,d=((ty*512+y)*w+tx*512+x)*4;for(let c=0;c<4;c++)out[d+c]=half(Math.min(buf[a+c],60000));}
        }
        await fetch(url+passes[k]+page,{method:'POST',mode:'no-cors',body:out});}
    }
    scene.background=bg;R.setClearColor(keep,ka);const gl=R.getContext();
    return JSON.stringify({gl:gl.getError(),errs:window.__errs||[]});
  }
  let parts=[];
  return {meshes,add(s){parts.push(s);return parts.length;},async go(sizes,url){const j=JSON.parse(parts.join(''));parts=[];return render(j,sizes,url);}};
})();1
