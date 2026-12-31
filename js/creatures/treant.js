/* 古樹人和樹精共用「根脈纏繞」的節拍，各自載入骨架、動作與材質。 */
['treant','dryad'].forEach(function (type) {
  'use strict';
  const SG=window.SG,T=THREE,smooth=SG.smooth;
  const dryad=type==='dryad';
  const clipNames=['01_Idle',dryad?'02_Creep':'02_Walk','03_Hit',
    dryad?'04_Cast':'04_Slam',dryad?'05_ShowCast':'05_ShowSlam','06_ShowHold',
    '07_FallL','08_FallR','09_ShowFallL','10_ShowFallR'];
  const luminous=dryad ? {VerdantSmile:'smile',VerdantEyes:'eye'} : {VerdantHeart:'heart',Watchfire:'eye'};
  const required=dryad ? ['Root','Spine','Pelvis','Chest','Head','palm_L','palm_R','groundCast','groundShow']
    : ['root','spine','pelvis','chest','head','haL','haR','ftL','ftR'];
  const strideLocal=2.1585565883;
  const showImpact=.95;
  const motion=dryad?SG.dryadMotion():null;   // 樹精骨盆以上的肢體動作（dryad_motion.js）
  const grip=new T.Vector3(.104,-.397,.128);
  const palm=new T.Vector3(.101,-.409,.05); // 手腕局部空間的攤掌掛點。
  function sockets(inst,d) {
    const k=d.cast?smooth(.11,.83,d.showTime):0;
    const b=inst.bones;
    b.handPointR.position.copy(grip).lerp(palm,k);
    b.handPointL.position.copy(b.handPointR.position);
    b.handPointL.position.x*=-1;
  }
  // 同一份綁定姿勢座標與遮罩供樹皮、枝葉、發光部位和陰影使用。彎身後仍黏在原表面上。
  const maskHeader = `
    varying vec3 vTreantRest;
    uniform vec4 uDiss;
    uniform vec3 uGlowPos;
    uniform float uGlowPower, uScale;
    float trHash(vec3 p) {
      // 格點座標各乘 √2、√3、√5 的小數部分，混起來再用黃金比例打散兩次
      uvec3 q=uvec3(ivec3(p))*uvec3(0x6A09E667u,0xBB67AE85u,0x3C6EF373u);
      uint n=q.x^(q.y+(q.x>>11))^(q.z+(q.y>>9));
      n=(n^(n>>15))*0x9E3779B9u; n=(n^(n>>13))*0x9E3779B9u;
      return float(n>>16)/65536.;
    }
    float trNoise(vec3 p) {
      vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      vec2 q=vec2(0,1);
      return mix(
        mix(mix(trHash(i),trHash(i+q.yxx),f.x),mix(trHash(i+q.xyx),trHash(i+q.yyx),f.x),f.y),
        mix(mix(trHash(i+q.xxy),trHash(i+q.yxy),f.x),mix(trHash(i+q.xyy),trHash(i+q.yyy),f.x),f.y),f.z);
    }
  `;
  const maskBody = `
    float trEdge=1.0;
    if(uDiss.w>0.0001) {
      float trN=.51*trNoise(vTreantRest*5.8)+.23*trNoise(vTreantRest*24.)+.1*trNoise(vTreantRest*93.);
      trEdge=trN+.16*clamp(vTreantRest.y/4.85,0.,1.)-uDiss.w;
      if(trEdge<.0 || uDiss.w>=1.)discard;
    }
  `;
  function mask(sh, u, depth) {
    sh.uniforms.uDiss = u.uDiss;
    sh.vertexShader = 'varying vec3 vTreantRest;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvTreantRest=position;');
    sh.fragmentShader = maskHeader + sh.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\n' + maskBody);
    if (!depth) sh.fragmentShader = sh.fragmentShader.replace('#include <output_fragment>', `
      // 只為當前角色補綠心或掌心的反光，避免多隻同場時增加整場逐像素光源。
      vec3 trRay=(viewMatrix*vec4(uGlowPos,1.)).xyz+vViewPosition;
      float trLen=max(dot(trRay,trRay),.00001);
      float trAtten=max(0.,1.-trLen/max(.001,.78*uScale*uScale));
      float trDiffuse=max(dot(normal,trRay)*inversesqrt(trLen),.0);
      outgoingLight+=vec3(.092,.285,.028)*sqrt(max(vec3(.004),diffuseColor.rgb))*trDiffuse*
        trAtten*trAtten*uGlowPower*(1.-uStone);
      outgoingLight*=smoothstep(-.03,.08,trEdge);
      outgoingLight+=uDiss.rgb*vec3(2.9,1.7,1.0)*(1.-smoothstep(.0,.05,trEdge));
      #include <output_fragment>`);
  }

  function instance(model) {
    const group = new T.Group(), rig = model.clone(true);
    group.add(rig);
    const bones = Object.create(null), materials = new Map(), skins = [], fx = {};
    const u = {
      uScale:{value:1}, uTime:{value:0},
      uHit:{value:new T.Vector4(1,.85,.6,0)}, uDiss:{value:new T.Vector4(1,.7,.3,0)},
      uTint:{value:new T.Vector4(1,1,1,0)}, uStone:{value:0},
      uRim:{value:new T.Vector4(.074,.107,.145,3.0)}, uCharK:{value:dryad?1.32:.96},
      uGlowPos:{value:new T.Vector3()}, uGlowPower:{value:0}
    };
    // 材質僅在單一實例中共用。不同樹人的命中、綠心、石化與消融互不干擾。
    function material(src) {
      if (materials.has(src)) return materials.get(src);
      const mat=src.clone(); // 保留 GLB 的色彩、法線、粗糙度、金屬度、AO 與發光貼圖。
      const role=luminous[src.name], power=src.emissiveIntensity;
      if (role) fx[role]={glow:k=>{ mat.emissiveIntensity=power*k; }};
      mat.customProgramCacheKey=()=>'tree-pbr';
      mat.onBeforeCompile=sh=>{ SG.cmat.importedPBR(sh,u); mask(sh,u,false); };
      mat.userData.u=u;
      SG.slotmat.bind(mat);
      for (const name of Object.keys(luminous)) { // 全身合成一種材質時，發光部位是其中一格，亮度改那一格。
        const slot=SG.slotmat.slot(mat,name);
        if (slot) fx[luminous[name]]=slot;
      }
      materials.set(src,mat);
      return mat;
    }
    const depths=new Map();
    function depthFor(mat) {
      const maskMap = mat.alphaTest>0 ? mat.map : null;
      const key = maskMap || mat.alphaMap || 'opaque';
      if (!depths.has(key)) {
        const d = new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking, map:maskMap, alphaMap:mat.alphaMap||null, alphaTest:mat.alphaTest});
        d.customProgramCacheKey = ()=>'tree-depth';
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
      o.receiveShadow=true;
      o.castShadow=!first.transparent && !(dryad && luminous[first.name]);
      if (o.castShadow) o.customDepthMaterial=depthFor(first);
    });
    if (!skins.length) throw Error(type+' 缺少蒙皮網格');
    SG.perf.finishRig(rig,depthFor({alphaTest:0}));
    // clone() 保留來源的 Skeleton。把每個網格重新綁到當前實例的同名骨頭。
    const skeletons=new Map();
    skins.forEach(mesh=>{
      const src=mesh.skeleton;
      if (!skeletons.has(src)) {
        const joints=src.bones.map(b=>bones[b.name]);
        if (joints.some(b=>!b)) throw Error('Treant 骨架映射不完整');
        skeletons.set(src,new T.Skeleton(joints,src.boneInverses));
      }
      mesh.bind(skeletons.get(src),mesh.bindMatrix);
    });
    for (const key of Object.keys(luminous)) {
      if (!fx[luminous[key]]) throw Error(type+' 缺少發光材質 '+key);
    }
    // 古樹人從握爪切到攤掌。樹精的掌心和出藤點已綁在 GLB 骨架上。
    if (!dryad) {
      for (const side of ['L','R']) {
        const anchor=bones['handPoint'+side]=new T.Object3D();
        anchor.name='handPoint'+side;
        bones['ha'+side].add(anchor);
      }
    }
    const source=dryad?bones.palm_R:bones.heart;
    for (const mesh of skins) mesh.onBeforeRender=()=>u.uGlowPos.value.setFromMatrixPosition(source.matrixWorld);
    // 移動與施法的混合期間才需要重算足底。只快取靜置姿勢靠近地面的少量蒙皮頂點。
    const soles=[];
    for (const mesh of skins) {
      const indices=[], pos=mesh.geometry.attributes.position;
      if(!pos) continue;
      for (let i=0;i<pos.count;i++) if(pos.getY(i)<.16)indices.push(i);
      if (indices.length) soles.push({mesh,indices});
    }
    const inst={group,rig,bones,fx,u,soles,mesh:skins[0],skeleton:skins[0].skeleton,mats:[...materials.values()],
      mixer:new T.AnimationMixer(rig),actions:[],tick:0};
    if(motion)motion.attach(inst);
    return inst;
  }

  // 普通動作、走路相位與擊殺表演有三種時鐘。使用明確時間取樣，避免畫面掉幀後揮擊與藤蔓錯位。
  function put(inst,id,sec,weight=1) {
    if (weight<=0) return;
    let a=inst.actions[id];
    if (!a) {
      a=inst.actions[id]=inst.mixer.clipAction(def.actions[id]);
      a.setLoop(T.LoopOnce,1); a.clampWhenFinished=true;
    }
    if (!a.isScheduled()) { a.play(); a.paused=true; }
    a.time=SG.clamp(sec,0,def.actions[id].duration);
    a.setEffectiveWeight(weight);
    a.sampleTick=inst.tick;
  }
  const v=new T.Vector3();
  function apply(inst) {
    let samples=0;
    for (const a of inst.actions) {
      if (!a?.isScheduled()) continue;
      if (a.sampleTick!==inst.tick) a.stop();
      else if (a!==inst.actions[3]) samples++;
    }
    if(motion)motion.restore(inst);
    inst.mixer.update(0);
    if(motion)motion.save(inst);
    // 兩組各自貼地的骨架經球面插值後，腳根仍可能短暫下沉。從混合後的實際足底補償。
    inst.rig.position.y=0;
    if (samples<2 || !inst.soles.length) return;
    inst.group.updateMatrixWorld(true);
    let floor=Infinity;
    for (const {mesh,indices} of inst.soles) {
      const pos=mesh.geometry.attributes.position;
      for (const i of indices) {
        mesh.boneTransform(i,v.fromBufferAttribute(pos,i)).applyMatrix4(mesh.matrixWorld);
        if (v.y<floor) floor=v.y;
      }
    }
    inst.rig.position.y=(inst.group.position.y-floor)/inst.group.scale.y;
  }
  function travel(inst,m,weight) {
    if(weight<=0)return;
    const speed=Math.hypot(m.vx||0,m.vz||0);
    const walk=SG.qs.get('still')?0:m.showcase?1:smooth(.035,.35,speed)*m.moveK;
    const phase=m.ph/(2*Math.PI)*def.stride/(strideLocal*m.size);
    put(inst,1,m.t%def.actions[1].duration,weight*(1-walk));
    put(inst,2,(phase-Math.floor(phase))*def.actions[2].duration,weight*walk);
  }

  function pose(inst,m,dt) {
    const D=m.data, sh=m.show;
    if (D.frozen && !sh && !m.dieK && inst.tick) return;
    inst.tick++;
    let show=false,cast=0;
    if (m.dieK>0) {
      const id=(D.cast?9:7)+(m.seed<.5?1:0);
      const sec=m.dieK*def.actions[id].duration, k=smooth(0,.18,sec);
      if(D.cast) put(inst,6,D.tailTime||0,1-k);
      else travel(inst,m,1-k);
      put(inst,id,sec,k);
    } else if(sh && sh.key===type) {
      // game.update() 比 shows.update() 早執行。預取這一幀，讓施法姿勢對上魔藤竄出的瞬間。
      const next=sh.t+dt;
      const t=sh.t<showImpact && next>=showImpact?showImpact:next;
      D.cast=true;
      D.showTime=t;show=true;
      if (t<def.actions[5].duration) {
        const k=smooth(0,.13,t);
        travel(inst,m,1-k); put(inst,5,t,k);
      } else {
        D.tailTime=(t-def.actions[5].duration)%def.actions[6].duration;
        put(inst,6,D.tailTime);
      }
    } else {
      const k=m.act?m.actT:0;
      cast=smooth(0,.065,k)*(1-smooth(.93,1,k));
      travel(inst,m,1-cast);
      put(inst,4,k*def.actions[4].duration,cast);
      const t=m.t-D.hitAt;
      if(!motion && t>=0 && t<def.actions[3].duration) {   // 樹精的受擊在 dryad_motion.js，連續中彈才不會一直從頭播
        // 只有上半身旋轉增量疊到巡遊動作上，保留行進時已經踩穩的根足。
        put(inst,3,t,(1-cast)*(1-smooth(.53,.7,t))*D.hitPower);
      }
    }
    apply(inst);
    if(motion)motion.layer(inst,m,{cast:show||cast>0,T:show?D.showTime:m.act?m.actT*def.actDur:0,hit:show?showImpact:def.actHit*def.actDur,
      end:show?0:def.actDur,die:m.dieK>0?m.dieK*def.actions[7].duration:-1});
  }
  function light(inst,m) {
    const fx=inst.fx, d=m.data, t=m.t, show=m.show?.key===type, elapsed=d.showTime||0;
    const k=show?Math.min(.66,elapsed/showImpact*.6):m.act?m.actT:0;
    const alive=(1-inst.u.uStone.value)*(1-smooth(0,.21,m.dieK||0));
    const wind=smooth(.08,.41,k)*(1-smooth(.46,.62,k));
    const strike=smooth(.55,.60,k)*(1-smooth(.63,.80,k));
    const absorb=show?smooth(showImpact,1.35,elapsed)*(.80+.13*Math.sin(elapsed*8)+.95*m.show.paid/m.show.T):0;
    const pulse=.96+.075*Math.sin(t*2.3)+.04*Math.sin(t*4.6);
    if(dryad) {
      // 眼、口各自呼吸。發力時光線移至右掌，吸收階段以輕微脈動維持張力。
      const charge=wind*.52+strike+.48*absorb;
      fx.eye.glow(alive*(pulse+.82*charge));
      fx.smile.glow(alive*(1+.05*Math.sin(t*2.3-.38)+.58*charge));
      inst.u.uGlowPower.value=alive*charge*1.28;
      return;
    }
    const heart=alive*(pulse+.72*wind+.52*strike+1.15*absorb);
    const eyes=alive*(.97+.04*Math.sin(t*1.74)+1.34*wind+.28*strike+.36*absorb);
    fx.heart.glow(heart);
    fx.eye.glow(eyes);
    inst.u.uGlowPower.value=heart;
  }
  function animate(inst,m,dt=0){pose(inst,m,dt);if(!dryad)sockets(inst,m.data);light(inst,m);}
  const def=SG.kit.define(type,{
    height:4.5, stride:2.4, mass:3, margin:3.2, meander:.5, faceCam:dryad?.65:.45, dieDur:2.4,
    actEvery:[8,14], actDur:2.2, actHit:.6,
    advance:motion?(m,dt)=>m.du*dt*motion.pace(m):undefined,
    hit:dryad ? [['Spine',.66,[0,.24,.01]],['Chest',.70,[0,.31,.06]],['Head',.48,[0,.20,.17]],['Pelvis',.64,[0,.02,.04]]]
      : [['spine',.85,[0,.3,.05]],['chest',.8,[0,.35,.05]],['head',.55,[0,.12,.25]],['pelvis',.65,[0,-.2,0]]],
    anchors:{mouth:['mouth',[0,0,0]],eyes:['eyes',[0,0,0]],heart:['heart',[0,0,0]],
      handL:[dryad?'palm_L':'handPointL',[0,0,0]],handR:[dryad?'palm_R':'handPointR',[0,0,0]]},
    rootOrigin(inst,show,out) {
      if(dryad) return out.setFromMatrixPosition(inst.bones[show?'groundShow':'groundCast'].matrixWorld);
      return SG.kit.anchor(def,inst,'handL',out).lerp(SG.kit.anchor(def,inst,'handR',v),.5);
    },
    trail:dryad ? {anchor:'handR',color:[.32,1.3,.16],rate:7,size:.09,star:0,rise:.44,spread:.18}
      : {anchor:'heart',color:[.3,1.2,.22],rate:7,size:.12,star:0,rise:.7,spread:.4},
    build(){
      const glb=SG.assets.models[type];
      if(!glb)throw Error('缺少角色模型 '+type);
      def.model=glb.scene;def.actions=[null];
      for(const name of clipNames){
        let clip=T.AnimationClip.findByName(glb.animations,name);
        if(!clip || !(clip.duration>0))throw Error(type+' 缺少動作 '+name);
        if(name==='03_Hit'){
          clip=clip.clone();
          clip.tracks=clip.tracks.filter(t=>/\.quaternion$/.test(t.name)&&!/^(root|base|pelvis|ft|kn|hip|toe)/i.test(t.name));
          T.AnimationUtils.makeClipAdditive(clip,0,clip,dryad?60:30);
        }
        def.actions.push(clip);
      }
      for(const name of required.concat('heart','eyes','mouth')){
        if(!def.model.getObjectByName(name))throw Error(type+' 缺少節點 '+name);
      }
    },
    spawn(){
      // 全身的材質合成一種，一次畫完（slotmat.js）。古樹人幾乎都是雙面，整隻當雙面畫；樹精只有眼、口是雙面。
      SG.perf.mergeRig(def.model,{cast:mat=>!mat.transparent && !(dryad && luminous[mat.name]), slots:dryad?{}:{double:true}});
      return instance(def.model);
    },
    init(m) {
      const inst=m.inst;
      m.data.hitAt=-Infinity;
      if(motion)motion.init(m);
      inst.mixer.stopAllAction();inst.tick=0;
      animate(inst,m);
    },
    onAct(m){
      if(!dryad)m.data.slamT=m.t;
      if(!SG.game||m.showcase)return;
      SG.game.shake=Math.max(SG.game.shake,.35);
      if(!SG.shows?.rootBurst||!m.inst)return;
      // onAct 發生在這幀骨架更新之前。明確採樣 1.32 秒的發力姿勢與出藤點。
      const inst=m.inst;
      inst.tick++;put(inst,4,def.actHit*def.actDur);apply(inst);
      inst.group.updateMatrixWorld(true);
      const p=def.rootOrigin(inst,false,new T.Vector3());
      SG.shows.rootBurst(p.x,p.z,.8*m.size);
    },
    onHit(m){
      const d=m.data;
      if(d.frozen||m.show||m.held||m.act||m.t-d.hitAt<.12)return;
      d.hitAt=m.t; d.hitPower=SG.clamp(1.18/m.size+.8*Math.max(0,m.kick),.6,1.6);
      if(motion)motion.hit(m);
    },
    animate
  });
});
