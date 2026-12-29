/* 黑袍幽魂 V5。從 Wraith_v5.glb 讀取角色、PBR 材質與九段骨架動畫。
 * 遊戲負責世界位置、命中、獎勵、停格、鎖鏈和爆炸。此處只更新骨架、材質與局部發光。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, smooth = SG.smooth;
  const clipNames = ['01_Hover', '02_Glide', '03_Scream', '04_Hit', '05_SoulCast',
    '06_Reel', '07_Collapse', '08_Caught', '09_Burst'];
  const luminous = { SoulEyes: 'eye', Lamp_FlameCore: 'core' };

  // 同一份綁定姿勢座標與遮罩供皮膚、服裝、金屬和陰影使用。彎身後仍黏在原表面上。
  const maskHeader = `
    varying vec3 vWraithRest;
    uniform vec4 uDiss;
    uniform vec3 uLanternPos;
    uniform float uLanternPower, uScale;
    float wrHash(vec3 p) {
      // 格點座標各乘 √2、√3、√5 的小數部分，混起來再用黃金比例打散兩次
      uvec3 q=uvec3(ivec3(p))*uvec3(0x6A09E667u,0xBB67AE85u,0x3C6EF373u);
      uint n=q.x^(q.y+(q.x>>11))^(q.z+(q.y>>9));
      n=(n^(n>>15))*0x9E3779B9u; n=(n^(n>>13))*0x9E3779B9u;
      return float(n>>16)/65536.;
    }
    float wrNoise(vec3 p) {
      vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      vec2 q=vec2(0,1);
      return mix(
        mix(mix(wrHash(i),wrHash(i+q.yxx),f.x),mix(wrHash(i+q.xyx),wrHash(i+q.yyx),f.x),f.y),
        mix(mix(wrHash(i+q.xxy),wrHash(i+q.yxy),f.x),mix(wrHash(i+q.xyy),wrHash(i+q.yyy),f.x),f.y),f.z);
    }
  `;
  const maskBody = `
    float wrEdge=1.0;
    if(uDiss.w>0.0001) {
      float wrN=.51*wrNoise(vWraithRest*5.8)+.23*wrNoise(vWraithRest*24.)+.1*wrNoise(vWraithRest*93.);
      wrEdge=wrN+.16*clamp(vWraithRest.y/2.3,0.,1.)-uDiss.w;
      if(wrEdge<.0 || uDiss.w>=1.)discard;
    }
  `;
  function mask(sh, u, depth) {
    sh.uniforms.uDiss = u.uDiss;
    sh.vertexShader = 'varying vec3 vWraithRest;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvWraithRest=position;');
    sh.fragmentShader = maskHeader + sh.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\n' + maskBody);
    if (!depth) sh.fragmentShader = sh.fragmentShader.replace('#include <output_fragment>', `
      // 只為當前幽魂補近距離的藍光，避免多隻同場時增加整場逐像素光源。
      vec3 wrRay=(viewMatrix*vec4(uLanternPos,1.)).xyz+vViewPosition;
      float wrLen=max(dot(wrRay,wrRay),.00001);
      float wrAtten=max(0.,1.-wrLen/max(.001,.33*uScale*uScale));
      float wrDiffuse=max(dot(normal,wrRay)*inversesqrt(wrLen),.0);
      outgoingLight+=vec3(.023,.17,.245)*sqrt(max(vec3(.004),diffuseColor.rgb))*wrDiffuse*
        wrAtten*wrAtten*uLanternPower*(1.-uStone);
      outgoingLight*=smoothstep(-.03,.08,wrEdge);
      outgoingLight+=uDiss.rgb*vec3(2.9,1.7,1.0)*(1.-smoothstep(.0,.05,wrEdge));
      #include <output_fragment>`);
  }

  let glowTexture;
  function halo(inst, parent, color) {
    if (!glowTexture) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), r = g.createRadialGradient(32,32,0,32,32,32);
      [1,.57,.23,.09,.03,0].forEach((a,i)=>r.addColorStop(i/5, 'rgba(255,255,255,'+a+')'));
      g.fillStyle = r; g.fillRect(0,0,64,64);
      glowTexture = new T.CanvasTexture(c);
    }
    const sprite = SG.kit.halo(inst, parent, new T.SpriteMaterial({map:glowTexture, color,
      blending:T.AdditiveBlending, transparent:true, depthWrite:false}), [.35,.3,.65,.07]);
    sprite.frustumCulled = false;
    return sprite;
  }
  function instance(model) {
    const group = new T.Group(), rig = model.clone(true);
    group.add(rig);
    const bones = Object.create(null), materials = new Map(), skins = [], fx = {}, halos = {};
    const u = {
      uScale:{value:1}, uTime:{value:0},
      uHit:{value:new T.Vector4(1,.85,.6,0)}, uDiss:{value:new T.Vector4(1,.7,.3,0)},
      uTint:{value:new T.Vector4(1,1,1,0)}, uStone:{value:0},
      uRim:{value:new T.Vector4(.083,.12,.196,2.8)}, uCharK:{value:.78},
      uLanternPos:{value:new T.Vector3()}, uLanternPower:{value:0}
    };
    // 材質僅在單一實例中共用。不同幽魂的命中、火光、石化與消融互不干擾。
    function material(src) {
      if (materials.has(src)) return materials.get(src);
      const kind = luminous[src.name];
      let mat;
      if (kind) {
        // 亮部不受場景漫射光二次照亮，熄滅時連網格本色一起消失。
        mat = new T.MeshBasicMaterial({map:src.emissiveMap || src.map || null, alphaMap:src.alphaMap || null,
          transparent:true, depthWrite:false, side:src.side, opacity:src.opacity, vertexColors:src.vertexColors,
          alphaTest:src.alphaTest, blending:T.AdditiveBlending});
        mat.name=src.name; fx[kind]=mat;
      } else {
        mat = src.clone();
        mat.customProgramCacheKey = ()=>'wraith-v2-pbr';
        mat.onBeforeCompile = sh=>{ SG.cmat.importedPBR(sh,u); mask(sh,u,false); };
        SG.slotmat.bind(mat);
        // 全身合成一種材質時，眼睛與火芯是其中兩格；外焰與燈罩玻璃在 V3 模型裡拿掉了
        if (mat.slotU) for (const name of Object.keys(luminous)) fx[luminous[name]]={color:new T.Color(),slot:SG.slotmat.slot(mat,name)};
      }
      mat.userData.u=u;
      materials.set(src,mat);
      return mat;
    }
    const depths=new Map();
    function depthFor(mat) {
      const maskMap = mat.alphaTest>0 ? mat.map : null;
      const key = maskMap || mat.alphaMap || 'opaque';
      if (!depths.has(key)) {
        const d = new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking, map:maskMap, alphaMap:mat.alphaMap||null, alphaTest:mat.alphaTest});
        d.customProgramCacheKey = ()=>'wraith-v2-depth';
        d.onBeforeCompile = sh=>mask(sh,u,true);
        depths.set(key,d);
      }
      return depths.get(key);
    }
    rig.traverse(o=>{
      if (o.name && (!bones[o.name] || o.isBone)) bones[o.name]=o;
      if (!o.isMesh) return;
      if (o.isSkinnedMesh) skins.push(o);
      if (o.userData.shadowOnly) return;
      o.material=Array.isArray(o.material)?o.material.map(material):material(o.material);
      const first=Array.isArray(o.material)?o.material[0]:o.material;
      o.frustumCulled=false;
      o.receiveShadow=!luminous[first.name];
      o.castShadow=o.receiveShadow && !first.transparent;
      if (o.castShadow) o.customDepthMaterial=depthFor(first);
    });
    if (!skins.length) throw Error('Wraith 缺少蒙皮網格');
    SG.perf.finishRig(rig,depthFor({alphaTest:0}));
    // clone() 保留來源的 Skeleton。把每個網格重新綁到當前實例的同名骨頭。
    const skeletons=new Map();
    skins.forEach(mesh=>{
      const src=mesh.skeleton;
      if (!skeletons.has(src)) {
        const joints=src.bones.map(b=>bones[b.name]);
        if (joints.some(b=>!b)) throw Error('Wraith 骨架映射不完整');
        skeletons.set(src,new T.Skeleton(joints,src.boneInverses));
      }
      mesh.bind(skeletons.get(src),mesh.bindMatrix);
    });
    for (const key of Object.keys(luminous)) {
      if (!fx[luminous[key]]) throw Error('Wraith 缺少發光材質 '+key);
    }
    // 分別對準兩眼。光暈只往外移少許，避免正面被兜帽內襯切出暗痕。
    fx.eyeSprites=[-1,1].map(side=>{
      const spot=halo(halos,bones.eyes,new T.Color(.155,.41,.61));
      spot.position.set(.046*side,0,.029);
      spot.material.rotation=side*.24;
      return spot;
    });
    fx.flameSprite=halo(halos,bones.lantern,new T.Color(.14,.48,.73));
    // 最終世界矩陣已包含攝影機和其他表演施加的高藤、懸空等約束。
    for (const mesh of skins) mesh.onBeforeRender=()=>u.uLanternPos.value.setFromMatrixPosition(bones.lantern.matrixWorld);
    return {halos:halos.halos,group,rig,bones,fx,u,mesh:skins[0],skeleton:skins[0].skeleton,mats:[...materials.values()],
      mixer:new T.AnimationMixer(rig),actions:[],current:null,blend:null};
  }

  function action(inst,id) {
    let a=inst.actions[id];
    if (!a) {
      a=inst.actions[id]=inst.mixer.clipAction(def.actions[id]);
      a.setLoop(T.LoopOnce,1); a.clampWhenFinished=true;
    }
    return a;
  }
  function sample(inst,id,sec,other=0,t=0,w=0) {
    const a=action(inst,id), b=other&&w>0?action(inst,other):null;
    if (inst.current!==a || inst.blend!==b) {
      for (const old of [inst.current,inst.blend]) if (old && old!==a && old!==b) old.stop();
      inst.current=a; inst.blend=b;
      a.play(); a.paused=true;
      if (b) {b.play(); b.paused=true;}
    }
    a.time=SG.clamp(sec,0,def.actions[id].duration);
    a.setEffectiveWeight(b?1-w:1);
    if (b) {
      b.time=SG.clamp(t,0,def.actions[other].duration);
      b.setEffectiveWeight(w);
    }
    // 時間完全由遊戲推進。支援逐幀抽樣、慢動作和石化停格。
    inst.mixer.update(0);
  }
  function loop(id,t) {return t%def.actions[id].duration;}
  function pose(inst,m) {
    const D=m.data, sh=m.show;
    inst.rig.position.y=0;
    if (m.dieK>0) {
      // 退場點可能在不同浮空高度。額外位移放在模型外層，不累加到 root 軌道。
      inst.rig.position.y=-(m.y||0)/(m.size||1)*smooth(0,.85,m.dieK);
      const death=D.cast?9:7;
      sample(inst,death,m.dieK*def.actions[death].duration);
      return;
    }
    // 石化會停住一般動作，擊殺觸發的靈魂鎖鏈仍依表演時間推進。
    if (D.frozen && inst.current && !sh) return;
    const base=SG.qs.get('still') || (m.moveK<.05 && !m.act) ? 1 : 2;
    const sec=loop(base,m.t);
    if (sh && sh.key==='wraith') {
      D.cast=true;
      const d=sh.data, t=sh.t, cut=d.tTight, end=d.tEnd;
      if (t<cut) {
        const duration=def.actions[5].duration;
        // 有目標時保留首條鎖鏈的出手時間，後段伸縮至最後一條鎖定後 0.3 秒。
        const lead=d.nodes.length ? d.nodes[0].tb : 0;
        const castT=t<lead?t:lead+(duration-lead)*(t-lead)/Math.max(.001,cut-lead);
        sample(inst,base,sec,5,castT,smooth(0,.09,t));
      } else {
        // 同一個舉燈動作用於 1.5 秒收鏈和無目標的 0.5 秒收尾。
        sample(inst,6,(t-cut)*def.actions[6].duration/Math.max(.001,end-cut));
      }
      return;
    }
    if (m.held && (D.pin || D.slow && D.slow<.1)) {
      if (D.caughtAt===undefined) D.caughtAt=m.t;
      const elapsed=m.t-D.caughtAt;
      sample(inst,base,sec,8,loop(8,elapsed),smooth(0,.12,elapsed));
      return;
    }
    D.caughtAt=undefined;
    const hitAt=m.t-D.hitAt;
    if (hitAt>=0 && hitAt<def.actions[4].duration) {
      const k=hitAt/def.actions[4].duration;
      sample(inst,base,sec,4,hitAt,smooth(0,.10,k)*(1-smooth(.77,1,k)));
    } else if (m.act) {
      const k=m.actT, w=smooth(0,.065,k)*(1-smooth(.93,1,k));
      sample(inst,base,sec,3,k*def.actions[3].duration,w);
    } else sample(inst,base,sec);
  }
  function light(inst,m) {
    const fx=inst.fx, t=m.t, charge=m.data.charge||0;
    const alive=(1-smooth(0,.45,m.dieK||0))*(1-inst.u.uStone.value);
    const scream=m.act?smooth(0,.16,m.actT)*(1-smooth(.78,1,m.actT)):0;
    const flick=.85+.1*Math.sin(t*13.1)*Math.sin(t*7.3+1)+.05*Math.sin(t*23.7);
    fx.eye.color.setRGB(1.6,3.65,5.25).multiplyScalar(alive*(1+1.6*scream)*(.9+.1*Math.sin(t*2.3)));
    fx.core.color.setRGB(2.4,4.8,5.4).multiplyScalar(alive*flick*(1+3*charge));
    for (const part of [fx.eye,fx.core]) if (part.slot) part.slot.emissive(part.color.r,part.color.g,part.color.b);
    for (const spot of fx.eyeSprites) {
      spot.scale.set(.115*(1+.24*scream),.065*(1+.16*scream),1);
      spot.material.opacity=alive*(.93+1.05*scream);
    }
    inst.u.uLanternPower.value=alive*flick*(1+.9*charge);
    fx.flameSprite.scale.setScalar(.54*(.9+.4*(flick-.85))*(1+1.25*charge));
    fx.flameSprite.material.opacity=alive*(.8+.25*flick)*(1+2.6*charge);
  }
  function animate(inst,m) {pose(inst,m);light(inst,m);}
  const def=SG.kit.define('wraith',{
    height:2.3, stride:2.4, faceCam:.6, mass:1.3, dieDur:1.6,
    actEvery:[7,12], actDur:1.6, actHit:.25,
    // V2 的 hem 在腰下，是布料擺動的支點。下襬命中球跟隨軀幹，保留原本離地 .62 的高度。
    hit:[['chest',.36,[0,-.08,.04]],['head',.24,[0,.03,-.02]],['body',.36,[0,-.15,0]],['body',.42,[0,-.60,-.02]]],
    anchors:{eyes:['eyes',[0,0,0]],lantern:['lantern',[0,0,0]],chest:['chest',[0,-.05,.15]]},
    build() {
      const glb=SG.assets.models.wraith;
      if (!glb) throw Error('缺少 assets/models/wraith/Wraith_v5.glb');
      def.model=glb.scene;
      def.actions=[null];
      for (const name of clipNames) {
        const clip=T.AnimationClip.findByName(glb.animations,name);
        if (!clip || !(clip.duration>0)) throw Error('Wraith 缺少動作 '+name);
        def.actions.push(clip);
      }
      for (const name of ['root','body','hem','chest','head','eyes','lantern']) {
        if (!def.model.getObjectByName(name)) throw Error('Wraith 缺少節點 '+name);
      }
    },
    spawn(){SG.perf.mergeRig(def.model,{cast:mat=>!luminous[mat.name]&&!mat.transparent,slots:{double:'cull',fade:['SoulEyes','Lamp_FlameCore']}});return instance(def.model);},
    init(m){
      const inst=m.inst;
      inst.mixer.stopAllAction();
      inst.current=inst.blend=null;
      animate(inst,m);
    },
    move(m){m.y=m.alt+Math.sin(m.t*.8+m.seed*6)*.1+(m.offY||0);},
    onHit(m){
      if (m.data.frozen || m.show || m.held || m.act || m.t-m.data.hitAt<.12) return;
      m.data.hitAt=m.t;
    },
    animate
  });
})();
