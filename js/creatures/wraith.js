/* 黑袍幽魂 V5。從 Wraith_v5.glb 讀取角色與 PBR 材質；動作全部即時算（不用模型裡附的動畫）。
 * 遊戲負責世界位置、命中、獎勵、停格、鎖鏈和爆炸。此處只更新骨架、材質與局部發光。
 *
 *   個性   安靜、沉重：身體幾乎不動，兩手低垂，臉朝前進的方向、不看鏡頭。會動的是拖在後面的袍子、袖口、鎖鏈、提燈
 *          （使用者退回過「一直看鏡頭、像在跳舞、大獎時腰一直抖」的版本：不要歪頭、扭腰、縮身前撲、兩手輪流換姿勢，節奏給手和提燈，不要給腰）
 *   速度   brain：只有很小、很慢的快慢變化。用 lead 記帳，平均下來跟固定速度一樣快
 *   姿勢   POSE 是一張姿勢表；每個狀態只決定「現在想擺哪個姿勢」，全部經過彈簧才到骨頭上，所以不會跳格
 *   手臂   肩胛先抬（shoulder）→ 手肘往外往上帶（WG）→ 手跟上（arm 反推手肘）→ 手腕被拖著、最後才翻上去 → 手指一根一根張開
 *   布     袖子、袍子、兜帽尖、鐵鍊、提燈都是有慣性的擺（swing），迎著風往後拖；碎布條跟著上一層再慢一點
 *   長度單位是模型的公尺（身高約 2.3），臉朝 +z；空著的手在 -x（骨頭名稱 L）、提燈的手在 +x（R） */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, smooth = SG.smooth;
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
      list:JL.map(j=>bones[j.name]),strips:STRIPS.map(s=>bones[s.name])};
  }

  /* ==================== 骨架：先在這裡算好整隻的姿勢（模型座標），最後才寫進骨頭 ==================== */
  const {clamp,lerp}=SG, tau=2*Math.PI, ACT=2.9;            // ACT = 平常那個舉手動作幾秒
  const V=(x,y,z)=>new T.Vector3(x,y,z), Qt=()=>new T.Quaternion();
  const J=Object.create(null), JL=[], STRIPS=[];            // J：p 位置、q 朝向、l 相對上一節的旋轉、lp 相對上一節的位置、r 靜止時的 lp、up 上一節。STRIPS：碎布條
  const GROUPS=['hem','hemL','hemR','train','lappet','drapeL','drapeR'];
  function skeleton(root) {
    if (JL.length) return;
    root.traverse(o=>{
      if (!o.isBone) return;
      const j=J[o.name]={name:o.name,p:V(0,0,0),q:Qt(),l:Qt(),r:o.position.clone(),lp:o.position.clone(),up:J[o.parent.name]||null};
      if (/Strip/.test(o.name)) { const n=STRIPS.length; STRIPS.push({name:o.name,g:GROUPS.indexOf(j.up.name),a:(n*2.399)%tau,w:2.1+(n*.618)%1*2.6,k:.65+(n*.382)%1*.8}); }
      else JL.push(j);
    });
    for (const name of ['root','body','hem','chest','head','eyes','lantern']) if (!J[name]) throw Error('Wraith 缺少節點 '+name);
    for (const s of ['L','R']) {
      const el=J['el'+s], ha=J['ha'+s], sh=J['sh'+s], x=s==='L'?-1:1;
      sh.len=el.r.length(); el.len=ha.r.length(); el.dir=V(0,-1,0);
      sh.rest=el.r.clone().normalize(); REF.set(x*.4,-1,.2); basis(M,A.copy(ha.r).normalize(),REF); el.inv=Qt().setFromRotationMatrix(M).invert();
      // 袖子垂下來的那一塊：沿著前臂的一段 ＋ 往下掛的一段
      const dr=J['drape'+s]; dr.along=dr.r.dot(A); dr.perp=dr.r.clone().addScaledVector(A,-dr.along);
    }
  }
  const E=new T.Euler(), A=V(0,0,0), B=V(0,0,0), C=V(0,0,0), D=V(0,0,0), F=V(0,0,0), REF=V(0,0,0), M=new T.Matrix4(), Q1=Qt(), Q2=Qt(), HEAD=Qt(), IDENT=Qt();
  const DOWN=V(0,-1,0);
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  /* 沿著 d、以 ref 那一側當「下面」的座標軸 */
  function basis(m,d,ref) { D.copy(ref).addScaledVector(d,-ref.dot(d)).normalize(); F.crossVectors(d,D); return m.makeBasis(d,D,F); }
  /* 這一節放好：位置跟著上一節，朝向 = 上一節 × l */
  function hang(j) { j.p.copy(j.lp).applyQuaternion(j.up.q).add(j.up.p); j.q.multiplyQuaternions(j.up.q,j.l); return j; }
  function turn(j,x,y,z) { j.l.setFromEuler(E.set(x,y,z,'YXZ')); return hang(j); }
  /* 直接指定朝向（模型座標），反推 l */
  function face(j,q) { j.q.copy(q); j.l.copy(j.up.q).invert().multiply(q); return j; }

  /* ==================== 彈簧 ==================== */
  let dt=0, snap=true, X, U, S;                             // dt 這一幀多久；snap = 剛出現，直接到位；X、U 每根彈簧的位置與速度；S 每個擺的位置、速度、上一刻的掛點
  /* 追著目標走：hz 多快、z 阻尼（1 = 剛好停住，小於 1 會衝過頭再回來） */
  function ease(i,to,hz,z) {
    if (snap) { X[i]=to; U[i]=0; return to; }
    const w=tau*hz, a=w*w*dt;
    U[i]=(U[i]+a*(to-X[i]))/(1+2*z*w*dt+a*dt);
    return X[i]+=U[i]*dt;
  }

  /* 掛著的東西：末端是一顆有慣性的球。W1 = 掛點、W2 = 停住時末端往哪個方向（都是世界座標），算完 W2 = 現在的方向（單位長） */
  const gp=V(0,0,0), gq=Qt(), gi=Qt(), DN=V(0,-1,0), W1=V(0,0,0), W2=V(0,0,0); let gs=1, reset=true;     // 整隻在世界裡的位置、朝向、大小；DN = 重力在模型座標裡的方向
  function swing(k,len,hz,z) {
    const o=9*k, L=len*gs;
    W2.normalize().multiplyScalar(L).add(W1);
    if (snap||reset) { S[o]=W2.x; S[o+1]=W2.y; S[o+2]=W2.z; S[o+3]=S[o+4]=S[o+5]=0; }
    else if (dt>0) {
      const w=tau*hz, a=w*w*dt, c=2*z*w, q=1/(1+c*dt+a*dt), cx=c;
      let vx=(S[o+3]+a*(W2.x-S[o])+cx*(W1.x-S[o+6]))*q, vy=(S[o+4]+a*(W2.y-S[o+1])+cx*(W1.y-S[o+7]))*q, vz=(S[o+5]+a*(W2.z-S[o+2])+cx*(W1.z-S[o+8]))*q;     // 阻尼只算相對掛點的速度：跟著走的部分不算甩
      const x=S[o]+vx*dt, y=S[o+1]+vy*dt, y0=W1.y, zz=S[o+2]+vz*dt;
      let ex=x-W1.x, ey=y-y0, ez=zz-W1.z; const n=L/Math.max(1e-5,Math.sqrt(ex*ex+ey*ey+ez*ez));
      ex=W1.x+ex*n; ey=y0+ey*n; ez=W1.z+ez*n;               // 長度不變
      S[o+3]=vx+(ex-x)*.5/dt; S[o+4]=vy+(ey-y)*.5/dt; S[o+5]=vz+(ez-zz)*.5/dt; S[o]=ex; S[o+1]=ey; S[o+2]=ez;
    }
    S[o+6]=W1.x; S[o+7]=W1.y; S[o+8]=W1.z;
    W2.set(S[o]-W1.x,S[o+1]-W1.y,S[o+2]-W1.z).normalize();
  }
  const world=(p,out)=>out.copy(p).multiplyScalar(gs).applyQuaternion(gq).add(gp);
  /* dir = 靜止時往哪裡垂、sag = 多聽重力的話、drag = 多吃風、max = 最多偏幾弧度 */
  function dangle(k,j,dir,len,hz,z,sag,drag,max) {
    const up=j.up; j.p.copy(j.lp).applyQuaternion(up.q).add(up.p); world(j.p,W1);
    W2.copy(dir).applyQuaternion(up.q).applyQuaternion(gq); W2.x-=air.x*drag; W2.y-=sag+air.y*drag; W2.z-=air.z*drag;
    swing(k,len,hz,z);
    W2.applyQuaternion(gi).applyQuaternion(Q1.copy(up.q).invert());
    j.l.setFromUnitVectors(dir,W2);
    const ang=2*Math.acos(Math.min(1,Math.abs(j.l.w))); if (ang>max) j.l.slerp(IDENT,1-(max+.25*(1-Math.exp((max-ang)/.25)))*(1-smooth(1.9,3.0,ang))/ang);      // 整隻倒過來時（掛在藤上）轉軸會亂跳：差到快一百八十度就不轉
    j.q.multiplyQuaternions(up.q,j.l); return j;
  }
  const air=V(0,0,0);                                       // 相對的風（世界座標，公尺/秒）

  /* ==================== 姿勢表 ==================== */
  const LEAN=0,BOB=1,HUNCH=2,NOD=3, LX=4,LY=5,LZ=6, RX=7,RY=8,RZ=9, SHL=10,SHR=11, WGL=12,WGR=13, FXL=14,FXR=15, OPL=16,OPR=17, PALM=18, NP=19;
  const CHEST=19,HX=20,HY=21,HZ=22,TWB=23,TWC=24,ROLL=25,PACE=26,HELD=27,LAGY=29,PX=30,FING=31,WHIP=41,STILL=55,NS=56;      // 其他的彈簧
  /*                 身體前傾 高低 駝背 頭    空著的手（肩膀在 -.24,1.81,.03）  提燈的手            聳肩        手肘往外抬   手腕（+ 往掌心垂） 手指（+ 張開、- 握緊） 掌心朝前 */
  const pose_=(b,l,r,sh,wg,fx,op,palm)=>new Float32Array([...b,...l,...r,...sh,...wg,...fx,...op,palm||0]);
  const POSE={
    drift:  pose_([ .05,  0,   .20, .08],[-.33,1.30,.17],[.33,1.31,.33],[.00,.00],[.20,.12],[ .30, .05],[ .00,0]),
    glide:  pose_([ .13,  0,   .18, .05],[-.33,1.29,.10],[.34,1.30,.27],[.00,.00],[.18,.10],[ .20, .05],[ .00,0]),
    // 舉手：兩隻手一起從身側慢慢浮起來，手腕先垂著 → 停在胸前，手掌翻向前面 → 慢慢沉回去。身體不動
    raise:  pose_([ .04,  .03, .16, .06],[-.36,1.66,.44],[.35,1.62,.44],[.12,.10],[.45,.35],[1.00, .10],[ .00,0]),
    hang:   pose_([ .06,  .06, .12, .02],[-.36,1.86,.50],[.36,1.80,.46],[.16,.14],[.40,.35],[ .10, .05],[ .55,0],.4),
    // 被打、被抓住、癱軟
    recoil: pose_([-.10, -.03, .30,-.06],[-.38,1.42,.26],[.42,1.36,.24],[.18,.14],[.40,.25],[ .30, .00],[ .40,0]),
    bound:  pose_([-.08,  .00, .14,-.20],[-.15,1.72,.33],[.52,1.56,.27],[.44,.36],[.95,.60],[ .55, .05],[ .30,0]),
    limp:   pose_([ .06,  .00, .22, .30],[-.34,1.27,.12],[.34,1.24,.14],[.00,.00],[.05,.05],[ .45, .05],[ .05,0]),
    // 開獎：提燈平舉在身前 → 收鍊時高舉過頭，另一隻手往前伸著握成拳
    cast:   pose_([ .03,  .03, .12, .02],[-.40,1.60,.46],[.42,1.66,.40],[.10,.12],[.40,.30],[ .10, .05],[ .50,0],.3),
    high:   pose_([-.05,  .19,-.04,-.16],[-.40,1.74,.36],[.36,2.46,.18],[.20,.42],[.45,.35],[ .30, .05],[-1.0,0],.3),
    // 死亡
    fling:  pose_([-.46,  .20,-.34,-.50],[-.76,2.05,-.06],[.74,1.96,-.02],[.34,.30],[.05,.10],[-.55,.00],[1.0,.2],.9),
    struck: pose_([-.24,  .04, .40,-.30],[-.40,1.70,.40],[.58,1.46,.18],[.36,.28],[.70,.50],[ .70, .00],[ .50,0],.4),
    reach:  pose_([ .02, -.10, .28,-.20],[-.28,1.92,.50],[.36,1.10,.24],[.26,.00],[.25,.05],[-.10, .05],[ .8,0],.4),
    crumple:pose_([ .34, -.62, .74, .52],[-.30,1.52,.34],[.33,1.30,.32],[.02,.00],[.10,.10],[ .90, .10],[ .10,0])
  };
  /* 每個部位比身體早（+）或晚（-）幾秒動：肩胛最早，手肘再來，手，最後手腕、手指；提燈的手比空著的手重、慢 */
  const EARLY=new Float32Array(NP); [[SHL,.13],[WGL,.10],[LX,.03],[LY,.02],[LZ,.03],[FXL,-.09],[PALM,-.06],[OPL,-.12],[SHR,.06],[WGR,.03],[RX,-.05],[RY,-.06],[RZ,-.05],[FXR,-.08],[NOD,-.05]].forEach(q=>{EARLY[q[0]]=q[1];});
  const G=new Float32Array(NP);                             // 現在想擺的姿勢
  function mix(P,w) { if (w>0) for (let i=0;i<NP;i++) G[i]+=(P[i]-G[i])*w; }
  /* 從第 a 秒到第 b 秒換成 P，各部位有先後 */
  function to(P,a,b,t) { for (let i=0;i<NP;i++) { const u=clamp((t+EARLY[i]-a)/(b-a),0,1); G[i]+=(P[i]-G[i])*u*u*(3-2*u); } }

  /* ==================== 個性：現在想做什麼、看哪裡 ==================== */
  function fresh(m) {
    let r=Math.floor(m.seed*233280)+1; const rnd=()=>(r=(r*9301+49297)%233280)/233280;
    return {rnd,t:m.t,clock:0,k:0,st:0,x:new Float32Array(NS),v:new Float32Array(NS),s:new Float32Array(9*20),lead:0,pace:1,on:false,
      px:0,py:0,pz:0,yaw:0,wx:0,wy:0,wz:0,tread:0,act:0,side:1,hitAt:-9,hard:1,dead:0,cast:0,turn:m.yaw,flap:0,
      look:{yaw:0,y0:0,y1:0,t:1,dur:1,left:2+3*rnd()}};
  }
  function brain(m,b) {
    const r=b.rnd;
    if (m.act) b.lead-=dt*(1-1.6/ACT);                      // 動作比以前長：多停的時間也記帳，之後補回來
    // 看哪裡：朝前進的方向。隔很久才慢慢往旁邊轉一點，不看鏡頭
    const L=b.look; L.left-=dt; L.t=Math.min(1,L.t+dt/L.dur);
    if (L.left<=0||m.act&&L.y1) {
      const away=!m.act&&!L.y1&&r()<.4;
      L.y0=L.yaw; L.y1=away?(r()<.5?-1:1)*(.22+.20*r()):0; L.t=0; L.dur=1.5+.8*r(); L.left=L.dur+(away?1.2+1.5*r():3+4*r());
    }
    L.yaw=lerp(L.y0,L.y1,L.t*L.t*(3-2*L.t));
  }
  /* 每一步走多快由個性決定；lead 記著比固定速度多走、少走了幾秒，之後補回來 */
  function advance(m,step) {
    const b=m.data.b;
    if (!b||m.road||m.show||m.held) return m.du*step;
    b.lead+=(b.pace-1)*step;
    return m.du*step*b.pace;
  }

  /* ==================== 手臂 ==================== */
  /* 肩胛：鎖骨以胸口為軸往上、往前轉，肩膀的位置真的會抬起來。手舉過三十度之後，每再舉三度肩胛約幫忙一度 */
  function shoulder(s,side,shrug,hand) {
    const j=J['sh'+s], ch=j.up;
    A.copy(j.r).applyQuaternion(ch.q).add(ch.p); B.subVectors(hand,A).applyQuaternion(Q1.copy(ch.q).invert());
    const n=B.length()||1, high=Math.acos(clamp(-B.y/n,-1,1)), e=shrug+.40*smooth(.6,2.5,high), f=.32*clamp(B.z/n,-.7,1)*smooth(.4,1.4,high);
    const ce=Math.cos(e), se=Math.sin(e), cf=Math.cos(f), sf=Math.sin(f), x=.208*ce-.02*se, y=.02*ce+.208*se;
    j.lp.set(side*(.035+x*cf+.054*sf),.07+y,.05-.054*cf+x*sf);
    j.p.copy(j.lp).applyQuaternion(ch.q).add(ch.p);
  }
  /* 上臂、前臂轉到讓手剛好在 hand。wing = 手肘繞著「肩膀到手」的線往外往上抬多少；永遠留一點彎，不會打直 */
  function arm(s,side,hand,wing) {
    const u=J['sh'+s], w=J['el'+s], h=J['ha'+s], ch=u.up, la=u.len, lb=w.len, far=la+lb-.055;
    A.subVectors(hand,u.p); let len=A.length(); A.normalize();
    if (len>far) len=far+.04*(1-Math.exp(-(len-far)/.04)); len=Math.max(len,.17);
    Q1.setFromUnitVectors(B.copy(DOWN).applyQuaternion(ch.q),A);
    B.set(side*.18,0,-1).applyQuaternion(ch.q).applyQuaternion(Q1);                                // 手垂著時手肘朝後；手舉到哪裡，手肘就跟著轉過去
    B.addScaledVector(A,-B.dot(A)).normalize(); C.crossVectors(A,B).multiplyScalar(side*Math.sin(wing)); B.multiplyScalar(Math.cos(wing)).add(C);
    const c=clamp((la*la+len*len-lb*lb)/(2*la*len),-1,1), n=Math.sqrt(1-c*c);
    B.multiplyScalar(n).addScaledVector(A,c);               // 上臂的方向
    A.multiplyScalar(len).addScaledVector(B,-la).normalize();                                      // 前臂的方向
    u.l.setFromUnitVectors(u.rest,B.applyQuaternion(Q1.copy(ch.q).invert())); u.q.multiplyQuaternions(ch.q,u.l);          // 上臂只擺不扭，肩上的披肩才不會翻起來
    C.copy(A).applyQuaternion(Q1); REF.set(2*C.x*C.y,-2*C.x*C.x-C.z,C.y).applyQuaternion(ch.q);              // 袖子是鬆的：下緣一直朝下，不跟著骨頭扭（手臂往後平伸之外都不會翻面）
    w.p.copy(w.r).applyQuaternion(u.q).add(u.p);
    w.q.setFromRotationMatrix(basis(M,A,REF)).multiply(w.inv); w.l.copy(u.q).invert().multiply(w.q);
    h.p.copy(h.r).applyQuaternion(w.q).add(w.p);
    w.dir.copy(A);
  }
  /* 手掌：順著前臂，再往掌心彎 flex。掌心跟著手臂走（垂著時朝後、往前伸時朝下、舉高時朝前），front 再多轉向前面一點。
   * 這樣算手臂經過任何方向都不會突然翻面。袖口跟著前臂；手往上翻時袖口往前蓋一點，遮住手腕的斷面 */
  const HAND=Qt().setFromRotationMatrix(new T.Matrix4().makeBasis(V(1,0,0),V(0,-.2,.98).normalize(),V(0,-.98,-.2).normalize())).invert();
  function hand(s,ch,front,flex) {
    const h=J['ha'+s], el=h.up, a=el.dir, v=C.copy(a).applyQuaternion(Q1.copy(ch.q).invert()), n=B;
    n.set(.5*v.x*(v.y-v.z),-.5*v.x*v.x-v.z,v.y+.5*v.x*v.x); n.x-=front*v.z*v.x; n.y-=front*v.z*v.y; n.z+=front*(1-v.z*v.z); n.normalize().applyQuaternion(ch.q);
    const c=Math.cos(flex), q=Math.sin(flex); C.copy(a).multiplyScalar(c).addScaledVector(n,q); D.copy(n).multiplyScalar(c).addScaledVector(a,-q); A.crossVectors(C,D);
    face(h,Q2.setFromRotationMatrix(M.makeBasis(A,C,D)).multiply(HAND));
    const cu=J['cuff'+s]; cu.lp.copy(a).multiplyScalar(-.012+.05*Math.max(0,-flex)).applyQuaternion(Q1.copy(h.q).invert()); cu.p.copy(cu.lp).applyQuaternion(h.q).add(h.p); face(cu,el.q);
  }
  /* 手指：o = 1 張成爪（指根翹起、指尖還是勾著）、0 自然垂著、-1 握緊。五根快慢不同，所以是一根一根動 */
  const FN=['Index','Middle','Ring','Little','Thumb'], FJ={L:FN.map(n=>[1,2,3].map(i=>n+i+'L')),R:FN.map(n=>[1,2,3].map(i=>n+i+'R'))}, SPLAY=[.15,.03,-.08,-.25,.38], FHZ=[3.4,3.0,2.5,2.1,2.8];
  function fingers(s,side,open,crawl,t,quick) {
    for (let i=0;i<5;i++) {
      const wave=Math.max(0,Math.sin(t*2.3-i*.62)), o=ease(FING+(side>0?5:0)+i,open-crawl*wave*(i===4?.5:1),FHZ[i]*quick,.62), q=.5*(o+Math.sqrt(o*o+.03)), k=q-o, N=FJ[s], y=-side*SPLAY[i]*q;
      if (i<4) { turn(J[N[i][0]],-.88*q+.40*k,y,0); turn(J[N[i][1]],.22*q+.95*k,0,0); turn(J[N[i][2]],.16*q+.65*k,0,0); }
      else { turn(J[N[i][0]],-.30*q+.25*k,y+side*.30*k,0); turn(J[N[i][1]],.10*q+.35*k,side*.2*k,0); turn(J[N[i][2]],.10*q+.40*k,0,0); }
    }
  }

  /* ==================== 整隻的姿勢 ==================== */
  const HL=V(0,0,0), HR=V(0,0,0), CH0=V(0,1.72,.03);
  const soft=(x,m)=>x/Math.sqrt(1+x*x/(m*m));                // 最多到 m，慢慢頂住，不會硬生生卡住
  const slow=(t,a)=>.55*Math.sin(t*.61+a)+.30*Math.sin(t*1.13+a*2.3)+.15*Math.sin(t*2.41+a*4.1);  // 沒有規律的慢起伏（-1..1）
  function pose(inst,m) {
    const D0=m.data; if (D0.frozen&&D0.b&&!m.show&&!D0.cast) {            // 石化：整個停格；被打碎時以石像的樣子往下掉
      if (m.dieK>0) inst.rig.position.y=-(m.y-(m.gy||0))/(m.size||1)*Math.pow(clamp(m.dieK/.6,0,1),2); return;
    }
    const sh=m.show&&m.show.key==='wraith'?m.show:null, b=D0.b||(D0.b=fresh(m)), g=inst.group, dead=m.dieK||0, t=m.t;
    X=b.x; U=b.v; S=b.s;
    // 開獎和死亡依自己的時鐘走，場上放慢也對得上；掛在藤上時 m.t 會停下來，布還是要垂下去
    snap=!b.on; dt=snap?0:clamp(dead>0?(dead-b.k)*def.dieDur:sh?sh.t-b.st:D0.pin?SG.time-b.clock:t-b.t,0,.05); b.t=t; b.clock=SG.time; b.k=dead; b.st=sh?sh.t:0; b.on=true;
    gq.copy(g.quaternion); gi.copy(gq).invert(); gs=m.size; DN.copy(DOWN).applyQuaternion(gi);
    // 走多快（世界座標）
    let nx=m.x, nz=m.z; if (m.showcase&&!SG.qs.has('still')&&!m.act) b.tread+=.9*b.pace*dt;
    nx+=Math.sin(m.yaw)*b.tread; nz+=Math.cos(m.yaw)*b.tread;
    reset=snap||Math.abs(nx-b.px)+Math.abs(m.y-b.py)+Math.abs(nz-b.pz)>1.5;                        // 被表演搬走：布不要被扯過去
    if (reset) b.wx=b.wy=b.wz=0;
    else if (dt>0) { const k=1-Math.exp(-11*dt); b.wx+=(clamp((nx-b.px)/dt,-5,5)-b.wx)*k; b.wy+=(clamp((m.y-b.py)/dt,-4,4)-b.wy)*k; b.wz+=(clamp((nz-b.pz)/dt,-5,5)-b.wz)*k; }
    b.px=nx; b.py=m.y; b.pz=nz;
    if (!dead) brain(m,b);
    b.pace=ease(PACE,m.act?1:1+clamp(-b.lead*.22,-.14,.26)+.14*slow(t*.7,9*m.seed),.5,1);
    const L=b.look, fwd=(b.wx*Math.sin(m.yaw)+b.wz*Math.cos(m.yaw))/gs;                            // 往前飄多快（一秒幾個模型公尺）
    let quick=1, shake=0, wind=1, head=1, gaze=L.yaw, tilt=0, look=.04, crawl=.10*Math.max(0,Math.sin(t*.5+9*m.seed)), armHz=1.1;

    /* ---- 現在想擺什麼姿勢 ---- */
    G.set(POSE.drift); mix(POSE.glide,smooth(.8,1.25,b.pace));
    let aimYaw=0, aimK=0;
    if (m.act&&!m.show) {                                   // 舉手（ACT 秒）
      const a=m.actT*ACT;
      to(POSE.raise,.05,1.05,a); to(POSE.hang,.85,1.50,a); to(POSE.drift,2.0,2.85,a);
      const up=smooth(.9,1.4,a)*(1-smooth(2.0,2.5,a)); armHz=1.5; crawl=.35*up; wind=1+.8*up;
    }
    // 被打到：往後一震、胸口縮進去，空著的手擋一下。連續被打時一次比一次小
    if (D0.hitAt!==b.hitAt&&D0.hitAt>-1) {
      b.hard=clamp((D0.hitAt-b.hitAt)/.7,.35,1)*(m.act?.5:1); b.hitAt=D0.hitAt; b.side=b.rnd()<.5?-1:1;
      const h=b.hard; U[LEAN]-=1.0*h; U[HUNCH]+=1.6*h; U[HX]-=1.5*h; U[BOB]-=.3*h;
    }
    const ht=t-b.hitAt, hurt=dead?0:smooth(0,.06,ht)*(1-smooth(.16,.62,ht))*b.hard;
    if (hurt>0&&!m.act) { mix(POSE.recoil,.8*hurt); quick=1+1.1*hurt; armHz=1.1+1.6*hurt; wind=1+hurt; }

    // 被鎖鏈、魔藤抓住：掙扎；掛久了癱軟
    const pin=D0.pin, held=ease(HELD,(dead?pin:!sh&&m.held&&(pin||D0.slow&&D0.slow<.1))?1:0,3.2,1), still=pin?dead?1:clamp(pin.still||0,0,1):0, limp=ease(STILL,still,2,1);
    if (held>.001) {
      const j=held*(1-limp), w=t*7.1, f=.6*Math.sin(w)+.4*Math.sin(w*1.73+1);                      // 忽強忽弱地扯
      mix(POSE.bound,held); quick=lerp(quick,2.1,j); armHz=lerp(armHz,2.9,j); wind+=1.6*j; crawl=lerp(crawl,1.1,j);
      const pull=j*(.45+.55*Math.max(0,Math.sin(t*2.3+6*m.seed))), flat=pin?.35:1;
      G[LEAN]+=.05*f*pull*flat; G[HUNCH]+=.06*Math.sin(w*.8+2)*pull*flat; G[NOD]+=.20*Math.sin(w*1.21+1)*pull; gaze=lerp(gaze,.5*Math.sin(w*.63+.5),j*.8); tilt+=.12*Math.sin(w*.9)*pull;      // 腰幾乎不動，掙扎的是手和頭
      G[LX]+=.07*Math.sin(w*1.3)*pull; G[LY]+=.09*Math.sin(w*1.1+.7)*pull; G[RX]+=.10*Math.sin(w*.9+2)*pull; G[RY]+=.16*Math.sin(w*1.25+1)*pull; G[RZ]+=.10*Math.cos(w)*pull;
      if (limp>0) { mix(POSE.limp,limp); gaze*=1-limp; tilt*=1-limp; look*=1-limp; }
    }

    if (sh) {                                               // 靈魂鎖鏈：時間點都是 shows.js 給的
      D0.cast=true; const d=sh.data, T0=sh.t, N=d.nodes||NONE; quick=1.4; armHz=2.6; wind=1.5; shake=.2; gaze=0; tilt=0; look=.04; crawl=.1;
      to(POSE.cast,-.02,.36,T0);                            // 提燈平舉到身前
      let i=-1; while (i+1<N.length&&T0>N[i+1].tb-.17) i++;
      if (i>=0&&T0<d.tTight) {                              // 一拍一條：空著的手指向那一隻，扣上的瞬間收拳。身體不跟著甩
        const q=N[i], u=T0-q.tb, yaw=wrap(Math.atan2(q.p.x-m.x,q.p.z-m.z)-m.yaw), pit=clamp(Math.atan2(q.p.y-m.y-1.75*gs,Math.hypot(q.p.x-m.x,q.p.z-m.z)),-.7,.6);
        const lock=smooth(.10,.17,u), out=1-.18*lock, yl=clamp(yaw,-1.6,.7);
        aimYaw=yaw; aimK=smooth(-.17,-.05,u);
        G[LX]=lerp(G[LX],-.24+.54*out*Math.sin(yl)*Math.cos(pit),aimK); G[LY]=lerp(G[LY],1.78+.54*out*Math.sin(pit),aimK); G[LZ]=lerp(G[LZ],.05+.54*out*Math.cos(yl)*Math.cos(pit),aimK);
        G[OPL]=lerp(1,-1,lock); G[FXL]=lerp(-.25,.30,lock); G[PALM]=.5; G[WGL]=.45; G[SHL]=.16;
        gaze=clamp(yaw,-.9,.9)*.7; look=-pit*.5;
      }
      const tt=T0-d.tTight;
      if (N.length&&tt>=-.05) {                             // 收鍊：身體立著不動。一拍一節 —— 提燈往上舉一節、停住，空著的手再握緊一節；最後一拍舉到頂就引爆
        const beat=d.beat||.5, n=Math.max(1,Math.round((d.tEnd-d.tTight)/beat)); let k=0; for (let j=0;j<n;j++) k+=smooth(-.02,.12,tt-j*beat); k/=n;
        const e=clamp(tt/Math.max(.01,d.tEnd-d.tTight),0,1);
        const w=smooth(-.05,.15,tt); G[OPL]=lerp(G[OPL],.9,w); mix(POSE.cast,w*(1-k)); mix(POSE.high,k);
        G[OPL]=lerp(.9,-1,k); gaze=0; look=.04-.22*k; quick=1.6; armHz=4.8; shake=.2+.9*e*e; wind=1.5+1.5*e;
      }
    }

    /* ---- 死亡：一般是挨一下、最後伸手一抓、整件袍子塌下去；開獎是炸開、懸在半空、垂下來 ---- */
    let sink=0, flat=0;
    if (dead>0&&pin&&!D0.cast) { quick=1.2; wind=.6; }      // 掛在藤上斷氣：就這樣掛著
    else if (dead>0) {
      const ds=dead*def.dieDur; gaze*=.4; tilt=.18*b.side; look=0; crawl=0; quick=2.2; armHz=3.0; wind=1.5;
      if (!b.dead) { b.dead=1; b.cast=D0.cast?1:0; if (b.cast) { U[LEAN]-=3; U[HUNCH]-=4; U[HX]-=4; U[LX]-=2.5; U[LY]+=1.5; U[RX]+=2.5; U[RY]+=1; U[BOB]+=.8; } else { U[LEAN]-=2.4; U[HX]-=3; U[ROLL]+=1.4*b.side; } }
      if (b.cast) { to(POSE.fling,-.03,.15,ds); to(POSE.limp,.42,.95,ds); quick=lerp(2.8,1.2,smooth(.2,.5,ds)); armHz=lerp(3.6,1.3,smooth(.2,.5,ds)); wind=4*(1-smooth(.1,.7,ds))+1; tilt*=smooth(.4,.8,ds); }
      else { to(POSE.struck,-.12,.06,ds); to(POSE.reach,.16,.42,ds); to(POSE.crumple,.48,.95,ds); G[LX]+=.012*Math.sin(ds*47); G[LY]+=.012*Math.sin(ds*39); }
      sink=b.cast?.45*smooth(.35,1.3,ds):Math.pow(clamp((ds-.28)/.72,0,1),1.7); flat=b.cast?0:smooth(.55,1.05,ds);
    }
    inst.rig.position.y=-(m.y-(m.gy||0))/(gs||1)*sink;
    gp.set(nx,m.y+inst.rig.position.y*gs,nz);

    /* ---- 身體：前傾跟速度、加速度有關；繞著胸口轉，下半身拖在後面 ---- */
    const idle=(1-held)*(dead?0:1)*(sh?.3:1), n1=slow(t,7*m.seed), n2=slow(t*1.21,3+5*m.seed);
    const lean=ease(LEAN,G[LEAN]+(sh||m.act?0:.05*clamp(fwd-.55,-.6,.8))-(sh?0:.12*m.kick)+.012*n2*idle,.8*quick,.9);
    const bob=ease(BOB,G[BOB]+.022*n1*idle,.8*quick,.85), roll=ease(ROLL,.012*n2*idle+tilt*.12,.9*quick,.8);
    const hunch=ease(HUNCH,G[HUNCH]+.008*Math.sin(t*1.1)*idle,1.0*quick,.85), hunch2=ease(CHEST,G[HUNCH]+.018*Math.sin(t*1.1-.7)*idle,.85*quick,.8);         // 胸口比腰慢一點跟上
    let turnTo=clamp(gaze,-1.2,1.2)*.15; if (aimK>0) turnTo=clamp(aimYaw,-1.2,1.2)*.18*aimK;
    const tw1=ease(TWB,turnTo,.75*quick,.7), tw2=ease(TWC,turnTo,.55*quick+.25,.55), px=ease(PX,.010*slow(t*.6,11*m.seed)*idle,.8,.9);
    const root=J.root, body=J.body, spine=J.spine, chest=J.chest;
    root.p.set(0,0,0); root.q.copy(IDENT); root.l.copy(IDENT);
    body.l.setFromEuler(E.set(lean,tw1*.25,roll,'YXZ')); body.q.copy(body.l);
    body.lp.set(px+.40*Math.sin(roll),1.22+bob-.40*(1-Math.cos(lean)),-.02-.42*Math.sin(lean)); body.p.copy(body.lp);
    turn(spine,hunch*.45,tw2*.35-tw1*.1,-roll*.5); turn(chest,hunch2*.55,tw2*.55-tw1*.15,-roll*.6);
    if (pin&&pin.k>0) {                                     // 掛在藤上：遊戲之後會把胸口釘在 pin 那一點、朝向鎖成整隻的朝向。這裡先算好，布和燈才會照真正的上下垂
      gq.multiply(Q1.copy(IDENT).slerp(Q2.copy(chest.q).invert(),pin.k)); gi.copy(gq).invert(); DN.copy(DOWN).applyQuaternion(gi);
      A.copy(chest.p).multiplyScalar(gs).applyQuaternion(gq); gp.lerp(B.set(pin.x,pin.y,pin.z).sub(A),pin.k);
    }

    /* ---- 頭：穩穩地對著目標，不跟著身體晃 ---- */
    const cy=2*Math.atan2(chest.q.y,chest.q.w), lay=pin?limp:0, cp=lean+hunch*.45+hunch2*.55;
    const hx=ease(HX,clamp(look+G[NOD],cp-1.0,cp+.75),1.2*quick,.9), hy=ease(HY,clamp(wrap(gaze-cy),-1.05,1.05),1.1*quick,.95), hz=ease(HZ,tilt,.9*quick,.8);
    HEAD.setFromEuler(E.set(hx,cy+hy,hz+roll*.3,'YXZ'));
    if (pin) HEAD.slerp(Q2.setFromEuler(E.set(cp+.75*lay*clamp(DN.z,-1,1)+G[NOD]*(1-lay),cy+hy,hz,'YXZ')),pin.k);      // 掛在藤上：頭往後垂
    hang(J.neck); face(J.neck,Q2.copy(chest.q).slerp(HEAD,.45)); hang(J.head); face(J.head,HEAD); J.eyes.l.copy(IDENT); hang(J.eyes);

    /* ---- 兩隻手：位置跟著胸口走，各有各的慢起伏 ---- */
    const tr=.007*shake, l=HL.set(G[LX]+.010*slow(t*.7,2+m.seed*9)*idle,G[LY]+.014*slow(t*.6,5+m.seed*7)*idle,G[LZ]+.018*slow(t*.7,1)*idle), r=HR.set(G[RX]+.008*slow(t*.6,8)*idle,G[RY]+.012*slow(t*.55,4+m.seed*5)*idle,G[RZ]+.014*slow(t*.6,6)*idle);
    CHQ.setFromAxisAngle(UP,cy).slerp(chest.q,.3); follow(l,chest,.86); follow(r,chest,.82);
    if (pin&&pin.k>0) { const w=limp*.9+.1, k=pin.k*w; l.lerp(A.copy(J.shL.r).applyQuaternion(chest.q).add(chest.p).addScaledVector(DN,.56),k); r.lerp(A.copy(J.shR.r).applyQuaternion(chest.q).add(chest.p).addScaledVector(DN,.58),k); }      // 掛著：手往地上垂
    const vy=U[LY], vx=U[LX], vr=U[RY];
    l.set(ease(LX,l.x,armHz,.82)+tr*Math.sin(t*39),ease(LY,l.y,armHz,.82)+tr*Math.sin(t*33+1),ease(LZ,l.z,armHz,.82)); r.set(ease(RX,r.x,armHz*.84,.82)+tr*.6*Math.sin(t*35+2),ease(RY,r.y,armHz*.84,.82)+tr*.6*Math.sin(t*31),ease(RZ,r.z,armHz*.84,.82));
    shoulder('L',-1,ease(SHL,G[SHL],armHz*1.15,.72),l); shoulder('R',1,ease(SHR,G[SHR],armHz,.72),r);
    arm('L',-1,l,ease(WGL,G[WGL],armHz*1.1,.7)); arm('R',1,r,ease(WGR,G[WGR],armHz*.95,.7));
    // 手腕：手往上抬時被拖著往下垂，往下放時留在上面；提燈的手一直讓燈掛得住
    const pf=ease(PALM,G[PALM],armHz,.8);
    hand('L',chest,.7*pf,ease(FXL,clamp(G[FXL]+clamp(vy*.42-vx*.10,-.55,.75),-.75,1.35),armHz*.95,.52));
    const ra=-J.elR.dir.dot(DN);
    hand('R',chest,0,ease(FXR,clamp(G[FXR]+.22+Math.asin(clamp(ra,-1,1))+clamp(vr*.25,-.35,.45),-.30,1.35),armHz,.6));
    J.fgL.l.copy(IDENT); hang(J.fgL); J.fgR.l.copy(IDENT); hang(J.fgR);
    fingers('L',-1,ease(OPL,G[OPL],2.6*quick,1),crawl,t,Math.max(1,quick*.9)); fingers('R',1,G[OPR],.10,t*.7,1);

    cloth(inst,m,b,t,wind,flat,pin?.35+.65*limp:0);

    const Lb=inst.list; for (let i=0;i<JL.length;i++) Lb[i].quaternion.copy(JL[i].l);
    const bo=inst.bones; bo.body.position.copy(body.lp); bo.shL.position.copy(J.shL.lp); bo.shR.position.copy(J.shR.lp); bo.cuffL.position.copy(J.cuffL.lp); bo.cuffR.position.copy(J.cuffR.lp); bo.drapeL.position.copy(J.drapeL.lp); bo.drapeR.position.copy(J.drapeR.lp); bo.hem.position.copy(J.hem.lp);
    bo.hem.scale.set(1+.22*flat,1-.42*flat,1+.22*flat);     // 塌下去時袍子攤開（平常是 1）
    const fl=1+.09*Math.sin(t*12.3+17*m.seed)+.05*Math.sin(t*29.1); bo.flame.scale.set(1+.05*Math.sin(t*9.7),fl,1+.05*Math.sin(t*11.3));
  }
  const NONE=[], CHQ=Qt();
  /* 手的目標寫的是「身體站直時」的位置，跟著胸口移過去 k 成（CHQ：左右轉全跟，前後彎只跟三成，不然一駝背手就掉下去） */
  function follow(p,ch,k) { A.copy(p).sub(CH0).applyQuaternion(CHQ).add(ch.p); p.lerp(A,k); }

  /* ==================== 袍子、袖子、兜帽尖、鐵鍊、提燈 ==================== */
  const COWL=V(.107,-.054,-.102).normalize(), TASSEL=V(.6,-.78,-.15).normalize(), HEMS=[['hemL',1.35,.24],['hemR',1.50,.26],['train',1.10,.20],['lappet',1.65,.28]];
  /* 每一塊吃到的風不一樣 */
  function puff(k,gx,gz,f,t,sd) { air.x=gx+f*slow(t*2.6,k*1.7+sd); air.z=gz+f*slow(t*2.3,k*2.9+3); }
  function cloth(inst,m,b,t,wind,flat,droop) {
    const f=.20+.10*wind; air.set(b.wx,.55*b.wy,b.wz);
    const gx=air.x, gz=air.z, sd=m.seed*9;
    // 腰以下：整片先擺，左右前後四塊再各自慢一點。轉身時袍子晚一步轉過來
    b.turn=snap?m.yaw:b.turn+wrap(m.yaw-b.turn); const lag=clamp(ease(LAGY,b.turn,1.0,.6)-b.turn,-.5,.5);
    const hem=J.hem; hem.lp.copy(hem.r); hem.lp.y+=.24*flat;
    puff(0,gx,gz,f,t,sd); dangle(0,hem,DOWN,.55,.95,.34,.55+.6*droop,.28,.46+.36*droop); hem.l.multiply(Q1.setFromAxisAngle(UP,lag*.8)); hem.q.multiplyQuaternions(hem.up.q,hem.l);
    for (let i=0;i<4;i++) { const h=HEMS[i]; puff(i+1,gx,gz,f,t,sd); dangle(1+i,J[h[0]],DOWN,.42,h[1],h[2],.35+.8*droop,.22,.32+.26*droop); }
    // 袖子：掛在前臂下面；手舉高時往手肘滑
    for (let i=0;i<2;i++) {
      const s=i?'R':'L', dr=J['drape'+s], el=dr.up, a=el.dir, tip=J['tip'+s]; puff(6+i,gx,gz,f,t,sd);
      A.copy(a).multiplyScalar(dr.along).add(el.p); world(A,W1); W2.set(-air.x*.30,-1-air.y*.30,-air.z*.30); swing(6+i,.34,1.35,.30); W2.applyQuaternion(gi);
      B.copy(DOWN).applyQuaternion(el.q); Q1.setFromUnitVectors(B,W2); dr.q.copy(IDENT).slerp(Q1,.80*(1-smooth(1.7,2.9,2*Math.acos(Math.min(1,Math.abs(Q1.w)))))).multiply(el.q);
      const slide=dr.along*(1-.34*smooth(.1,.95,-a.dot(DN)));
      dr.p.copy(dr.perp).applyQuaternion(dr.q).add(el.p).addScaledVector(a,slide); Q1.copy(el.q).invert(); dr.lp.subVectors(dr.p,el.p).applyQuaternion(Q1); dr.l.multiplyQuaternions(Q1,dr.q);
      tip.lp.copy(tip.r); dangle(8+i,tip,DOWN,.20,1.7,.26,.8,.42,.7);
    }
    air.set(gx,air.y,gz);
    const lant=J.lant; dangle(10,lant,DOWN,.40,.95,.34,9,.55,.80); J.lantern.l.copy(IDENT); hang(J.lantern); J.flame.l.copy(IDENT); hang(J.flame);
    puff(9,gx,gz,f,t,sd); dangle(11,J.cowl,COWL,.16,1.8,.26,.12,.20,.48); dangle(12,J.tassel,TASSEL,.10,2.3,.22,.35,.30,.75);
    air.set(gx*.6,air.y,gz*.6); for (let i=0;i<3;i++) dangle(13+i,J[TAILS[i]],DOWN,.13,1.35+.3*i,.18,1.6,.25,.5);
    // 碎布條：跟著上一層的擺動再甩一點，加上自己的抖動
    for (let i=0;i<7;i++) { const q=J[GROUPS[i]].l, k=WHIP+2*i, w=q.w<0?-2:2, x=w*q.x, z=w*q.z; WX[i]=soft(1.8*(x-ease(k,x,2.0,.32)),.36); WZ[i]=soft(1.8*(z-ease(k+1,z,1.8,.32)),.36); }
    const sp=Math.min(1,Math.hypot(gx,gz)*.35), amp=.045+.035*wind+.06*sp, Ls=inst.strips; b.flap+=dt*(1+.5*sp);       // 飄得越快抖得越快：相位用累加的，不然一變速就跳
    for (let i=0;i<STRIPS.length;i++) {
      const s=STRIPS[i], p=b.flap*s.w+s.a, x=WX[s.g]*s.k+amp*Math.sin(p), z=WZ[s.g]*s.k+amp*.8*Math.sin(p*.83+s.a), y=amp*.7*Math.sin(p*.61+2), n=1/Math.sqrt(1+.25*(x*x+y*y+z*z));
      Ls[i].quaternion.set(.5*x*n,.5*y*n,.5*z*n,n);
    }
  }
  const UP=V(0,1,0), TAILS=['tail1','tail2','tail3'], WX=new Float32Array(7), WZ=new Float32Array(7);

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
    height:2.3, stride:2.4, faceCam:.42, mass:1.3, dieDur:1.6,
    actEvery:[7,12], actDur:ACT, actHit:.25,
    // V2 的 hem 在腰下，是布料擺動的支點。下襬命中球跟隨軀幹，保留原本離地 .62 的高度。
    hit:[['chest',.36,[0,-.08,.04]],['head',.24,[0,.03,-.02]],['body',.36,[0,-.15,0]],['body',.42,[0,-.60,-.02]]],
    anchors:{eyes:['eyes',[0,0,0]],lantern:['lantern',[0,0,0]],chest:['chest',[0,-.05,.15]]},
    build() {
      const glb=SG.assets.models.wraith;
      if (!glb) throw Error('缺少 assets/models/wraith/Wraith_v5.glb');
      def.model=glb.scene;
      skeleton(def.model);
    },
    spawn(){SG.perf.mergeRig(def.model,{cast:mat=>!luminous[mat.name]&&!mat.transparent,slots:{double:'cull',fade:['SoulEyes','Lamp_FlameCore']}});return instance(def.model);},
    init(m){
      m.data.b=null; m.data.hitAt=-9;
      animate(m.inst,m);
    },
    advance,
    // 高低：幾個不成倍數的慢波疊起來，看不出週期
    move(m){m.y=m.alt+.07*slow(m.t*.7,m.seed*6)+(m.offY||0);},
    onHit(m){
      if (m.data.frozen || m.show || m.held || m.t-m.data.hitAt<.12) return;
      m.data.hitAt=m.t;
    },
    animate
  });
})();
