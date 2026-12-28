/* 古堡 → 老城廣場 → 月桂祭壇 → 星盤宴會廳 → 紫霧墓園。獨立環境群組共用原有的對戰場地、角色和鏡頭。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, keys = ['castle', 'square', 'shrine', 'hall', 'veilmoor'];
  const cycle = SG.qs.has('cycle') ? Number(SG.qs.get('cycle')) : 180;
  const period = cycle === 0 ? Infinity : (Number.isFinite(cycle) && cycle >= 6 ? cycle : 180);
  const worlds = SG.worlds = {current: 'castle', pending: null, elapsed: 0, period: period};
  const clock = {value: 0};
  const pointK = {value: 1};   // 光點大小的倍率：gl_PointSize 是像素數，渲染解析度比 1080 低時（手機）要跟著縮小，不然會變成一顆顆大光球
  let scene, roots, originals, daylight, index = 0, next = -1;   // next：開發面板指定要去的場景，-1 = 沒有
  const color = c => new T.Color(c);

  // 地板用不同石材。以同一個世界座標對齊嵌石、拋光和樹影，鏡頭推近時不會滑動。
  function paving(mat, forest) {
    mat.map.anisotropy = 4;
    mat.map.wrapS = mat.map.wrapT = T.RepeatWrapping;
    mat.roughness = .79;
    mat.envMapIntensity = .33;
    mat.color.setScalar(forest ? .92 : .55);
    mat.customProgramCacheKey = () => 'world-paving-' + forest;
    mat.onBeforeCompile = function (s) {
      s.uniforms.uWind = clock;
      s.uniforms.uVeins = {value: SG.assets.tex.noise};
      s.vertexShader = 'varying vec3 wPos;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n wPos = (modelMatrix * vec4(position,1.)).xyz;');
      s.fragmentShader = 'varying vec3 wPos;uniform sampler2D uVeins;uniform float uWind;\n' + s.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 p = wPos.xz + vec2(0.,6.);
        float r = length(p);
        float angle = atan(p.y,p.x);
        float noise = texture2D(uVeins, p*.014).x;
        float grain = texture2D(uVeins, p*.11).y;
        float mask = smoothstep(.08,.32, diffuseColor.g * 2.5);
        float side = smoothstep(6.,18., abs(p.x));
        float seam = max(fwidth(r),.012);
        float dr = min(abs(r-5.6),abs(r-5.94));
        float band = 1.-smoothstep(.135,.135+seam,abs(r-5.77));
        float ring = 1.-smoothstep(.029,.029+seam,dr);
        float mosaic = abs(fract(angle*15.27887)-.5);
        float mark = (1.-smoothstep(.024,.073,mosaic))*band;
        float inlay = 0.;
        ` + (forest ? `
          float blade = .17+.23*max(0.,cos(8.*angle));
          float arc = min(abs(r-4.92),abs(r-3.34));
          float compass = abs(r*(1.05+.20*abs(sin(4.*angle)))-3.16);
          inlay = (1.-smoothstep(.018,.018+seam,min(arc,compass))) * (.91+.25*sin(uWind*1.6+r*.72));
          inlay += (1.-smoothstep(.026,.026+seam,abs(abs(r-4.15)-blade)))*.64;
          float light = texture2D(uVeins, p*.025+vec2(.0016,.00065)*uWind).x;
          float mottled = smoothstep(.35,.65,light*.7+grain*.3);
          diffuseColor.rgb *= mix(vec3(.53,.65,.72),vec3(1.2,1.13,.88),mottled);
          diffuseColor.rgb *= mix(vec3(1.),vec3(.58,.76,.41),side*.76);
        ` : `
          float border = abs(abs(p.x)-11.4);
          ring = max(ring,1.-smoothstep(.075,.075+seam,border));
          band = max(band,1.-smoothstep(.44,.44+seam,border));
          float rosette = abs(r-2.85-.91*cos(angle*8.));
          inlay = (1.-smoothstep(.042,.042+seam,rosette))*.53;
          diffuseColor.rgb *= (1.-.42*side) * (.86+.22*smoothstep(-9.,7.,p.x));
          float apron = smoothstep(14.,16.,-p.y) * smoothstep(5.,7.,abs(p.x));
          diffuseColor.rgb *= 1.-apron*.38;
        `) + `
        diffuseColor.rgb *= (.72+.46*noise)*(1.-.51*band-.25*mark);
        float foil = clamp(ring+inlay,0.,1.) * (.56+.32*grain);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.47,.265,.074)*(.42+.65*mask),foil);
        float relief = dot(diffuseColor.rgb,vec3(.28,.52,.20));
        float edgeShade = smoothstep(10.,19.,-p.y) * (.46+.46*noise);
        diffuseColor.rgb *= 1.-edgeShade*.56;
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec2 slope = vec2(dFdx(relief),dFdy(relief));
        normal = normalize(normal-vec3(clamp(slope*3.,vec2(-.14),vec2(.14)),0.));
      `);
    };
  }

  // flag：縫著上緣的旗子；不是就是樹冠
  function flutter(m, flag) {
    m.userData.moves = true;
    m.userData.flag = flag;
    m.customProgramCacheKey = () => flag ? 'wind-sewn-edge' : 'wind-crown';
    m.onBeforeCompile = s => sway(s, flag ? 'true' : '');
  }
  // flag：哪些頂點是旗子（GLSL 條件），空字串 = 整個是樹冠
  function sway(s, flag) {
    s.uniforms.uWind = clock;
    s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float gust = sin(position.x*.87+uWind*1.54)+.55*sin(uWind*2.82+position.z*.72);
    ` + (flag ? `
      if (${flag}) {
        transformed.z += .18*gust*uv.y;
        transformed.x += .074*gust*uv.y;
      }
    ` : `
      transformed.x += .052*gust*max(0.,position.y*.072);
    `));
  }

  function animateLeaves(group) {
    const count = 66, geometry = new T.BufferGeometry(), positions = [], seeds = [];
    for (let j=0; j<count; ++j) {
      for (const [x,z] of [[0,.135],[-.067,.01],[0,-.10],[0,-.10],[.067,.01],[0,.135]]) {
        positions.push(x,0,z); seeds.push(j+.25);
      }
    }
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('seed',new T.Float32BufferAttribute(seeds,1));
    const mat = new T.ShaderMaterial({
      side:T.DoubleSide, uniforms:{time:clock},
      vertexShader:`
        uniform float time;attribute float seed;varying vec3 leaf;
        float rand(float v){return fract(sin(v*37.88)*4444.517);}
        void main(){
          float u=rand(seed),v=rand(seed+18.),a=time*(1.3+v)+seed;
          float f=fract(u+time*(.048+v*.046));
          vec3 p=vec3((rand(seed+6.)-.5)*38.+2.*sin(a*.4)+f*4.,12.*(1.-f),-24.+rand(seed+29.)*25.+.74*sin(a));
          p+=vec3(position.x*cos(a*1.7)+position.z*sin(a),position.x*sin(a*1.7),position.z*cos(a));
          leaf=mix(vec3(.29,.073,.009),vec3(1.32,.68,.078),u)*(.6+.37*abs(cos(a)));
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:'varying vec3 leaf;void main(){gl_FragColor=vec4(leaf,1.);}'
    });
    const leaves = new T.Mesh(geometry,mat);
    leaves.name = 'FallingLeaves'; leaves.frustumCulled=false;group.add(leaves);
  }


  function fireflies(root) {
    const g=new T.BufferGeometry(), seeds=[];
    for (let i=0;i<132;i++) seeds.push((i*.6191)%1,(i*.3017)%1,(i*.7623)%1);
    g.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
    const m=new T.ShaderMaterial({
      uniforms:{time:clock,pointK},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`uniform float time, pointK; varying float alpha, core;
      void main(){
        float t = time*.54+position.y*28.;
        float a = position.x*6.283185+time*.11;
        float r = 3.4+position.z*5.1;
        float h = fract(position.y+time*.046);
        vec3 p = vec3(cos(a)*r+.44*cos(t),.7+h*9.,-24.+sin(a)*r+.37*sin(t));
        alpha=sin(h*3.14159)*(.58+.37*cos(4.*t));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        float s = max(2.,clamp(380./max(1.,gl_Position.w),2.,28.)*pointK);
        core = pointK<1. ? min(280.,2.47*s*s) : 280.;   // 亮核不能比一個像素還細
        gl_PointSize = s;
      }`,
      fragmentShader:`varying float alpha, core;void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(vec3(2.9,1.53,.31),alpha*(.11*exp(-d*d*19.)+exp(-d*d*core)*(core/280.)));
      }`
    });
    const dust=new T.Points(g,m);dust.frustumCulled=false;dust.name='ShrineMotes';root.add(dust);
  }

  // 日光方向同時用於場景主燈與天空中的太陽。
  const sunPosition = forest => new T.Vector3(forest?-29:-26,forest?30:44,forest?-12:15);

  // 只取攝影機的旋轉。每個像素以世界方向取樣，天空始終在遠裁切面，
  // 鏡頭橫移、仰拍、變焦時，雲與山稜都不會跟著機位滑動。
  function daySky(mesh, forest) {
    const landscape=mesh.material.map;
    landscape.wrapS=landscape.wrapT=T.ClampToEdgeWrapping;
    mesh.geometry=new T.BoxGeometry(2,2,2);   // 每個像素只看視線方向，外形是方是圓都一樣
    mesh.frustumCulled=mesh.castShadow=mesh.receiveShadow=false;
    mesh.renderOrder=50;   // 實景先寫深度，只在沒被遮住的地方繪製天空
    mesh.material=new T.ShaderMaterial({
      side:T.BackSide, depthWrite:false, fog:false,
      uniforms:{
        tLand:{value:landscape}, tNoise:{value:SG.assets.tex.noise}, uTime:clock,
        uGrove:{value:forest?1:0},
        uSun:{value:sunPosition(forest).sub(SG.env.moon.target.position).normalize()}
      },
      vertexShader:`
        varying vec3 ray;
        void main(){
          ray=position;
          vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position=clip.xyww;
        }`,
      fragmentShader:`
        varying vec3 ray;
        uniform sampler2D tLand,tNoise;
        uniform vec3 uSun;
        uniform float uGrove,uTime;

        // 雲層投影到水平面，天頂沒有經線收束或環繞接縫。
        vec3 daylight(vec3 d){
          float h=max(d.y,0.);
          float mu=clamp(dot(d,uSun),0.,1.);
          vec3 warm=mix(vec3(1.,.97,.91),vec3(1.,.87,.66),uGrove);
          vec3 horizon=mix(vec3(.61,.78,.94),vec3(.89,.84,.70),uGrove);
          vec3 blue=mix(vec3(.046,.21,.57),vec3(.082,.29,.60),uGrove);
          vec3 sky=mix(blue,horizon,exp(-5.2*h));
          sky+=warm*(.22*pow(mu,5.)+.64*pow(mu,60.));
          vec2 p=d.xz*(.165/(h+.145))+vec2(.38,.04)+uGrove*vec2(.26,.62)
                 +uTime*vec2(-.00068,.00021);
          vec3 shape=texture2D(tNoise,p).rgb;
          vec2 billow=texture2D(tNoise,3.8*p+.09*shape.rg).rg;
          vec2 detail=texture2D(tNoise,14.2*p+.13*billow).rg;
          float density=dot(shape.rg,vec2(.62,.14))+.165*billow.y+.075*detail.x;
          float cover=smoothstep(.515,.61,density)*smoothstep(.015,.21,h);
          float light=texture2D(tNoise,p+.029*uSun.xz).r;
          float rim=clamp(.61+(shape.r-light)*2.45+.57*(billow.x-detail.y)-.49*cover,0.,1.);
          vec3 clouds=mix(vec3(.34,.445,.585),warm*1.62,rim)+warm*pow(mu,7.)*.63;
          sky=mix(sky,clouds,cover);
          return sky+warm*(1.6*pow(mu,560.)+7.*smoothstep(.99990,.99997,mu))*(1.-.85*cover);
        }

        void main(){
          vec3 d=normalize(ray);
          vec3 sky=daylight(d);
          // 只保留原場景的遠山、樹林與城鎮。正面與側景在斜向交疊，消除四方鏡射線。
          if(d.y<.24){
            float r=max(.001,length(d.xz));
            vec2 b=d.xz/r;
            // 沿用原景圖的高度比例。地平線在圖高 65%，圖高約為水平視距的 1/3。
            float v=.65-2.98*d.y/r;
            vec3 n=texture2D(tNoise,b*1.73).rgb;
            vec3 fine=texture2D(tNoise,d.xz*(4.2/(1.-d.y))).rgb;
            float side=smoothstep(.60,.77,abs(b.x)+.11*(n.r-.5));
            float crown=dot(n-.5,vec3(.22,.146,.05))+dot(fine-.5,vec3(.061,.035,.026));
            float edge=smoothstep(.25,.62,abs(b.x))*(1.-smoothstep(.76,.98,abs(b.x)));
            float slope=v-.12*edge*uGrove;
            vec3 front=texture2D(tLand,vec2(.50+.59*b.x,slope)).rgb;
            vec3 flank=texture2D(tLand,vec2(.48+.55*b.y,slope+.05)).rgb;
            vec3 land=mix(front,flank,side)*1.22;
            float cut=mix(.42,.185,uGrove)-.05*side;
            float line=smoothstep(cut-.085,cut+.095,slope+.28*crown);
            // 只有樹葉需要不規則的邊緣，亮雲和山脊採用柔和的過渡。
            float tree=(1.-smoothstep(.24,.49,land.b))*smoothstep(.13,.41,(land.g-land.b)/(land.g+.025));
            line=mix(line,smoothstep(.163,.221,slope+crown),tree*uGrove);
            land=mix(land,vec3(.47,.55,.68),edge*uGrove*.19);
            sky=mix(sky,land,line);
            // 地平線下延續草坡或石地到下半球，避免高機位從場地邊緣看見底色。
            vec3 earth=mix(vec3(.14,.114,.086),vec3(.096,.103,.041),uGrove);
            sky=mix(sky,earth*(.63+.65*fine.r+.12*fine.b),smoothstep(.78,1.,v+crown*.22));
          }
          gl_FragColor=vec4(sky,1.);
        }`
    });
  }

  function makeWorld(key, stone) {
    const root = SG.assets.models[key].scene, forest = key === 'shrine';
    root.name=key;
    const masonry=stone(forest ? [1.26,1.16,.96] : [1.57,1.38,1.04]);
    const shade=stone([.57,.61,.38]), terrace=stone(forest ? [.66,.61,.47] : [1.07,.91,.69]);
    root.traverse(o=>{
      if (!o.isMesh) return;
      const name=o.name;
      let m=o.material;
      o.castShadow=o.receiveShadow=true;
      if (name==='Horizon') {daySky(o,forest);return;}
      if (name==='Paving') {o.castShadow=false; if (SG.perf.on) o.renderOrder=10;paving(m,forest);}
      if (name==='Maple'||name==='Fern') {
        m.alphaTest=.46;m.transparent=false;m.depthWrite=true;m.side=T.DoubleSide;
        m.roughness=1;m.color.setScalar(forest?1.02:.86);
        flutter(m,false);
        if (forest&&SG.perf.on) o.renderOrder=-.5;            // 比建築先畫，被樹葉擋住的牆就不用算
      }
      if (name==='Roof') {
        m.map.wrapS=m.map.wrapT=T.RepeatWrapping; m.map.anisotropy=4;
        m.color.setRGB(.75,.69,.62);
      }
      if (name==='Dial'||name==='Carving'||name==='Facades') {m.map.anisotropy=4;m.roughness=.96;}
      if (name==='Limestone') m=o.material=masonry;
      if (name==='MossStone') m=o.material=shade;
      if (name==='Terrace') m=o.material=terrace;
      if (name.startsWith('Lantern_01')) {
        if (m.transparent) {m.depthWrite=false; o.castShadow=false;}
        else {m.envMapIntensity=1.85;}
      }
      if (/^Flag/.test(name)||name==='Banner') {
        // Flag meshes share the awning palette. Only animate cloth with a pinned top edge.
        m=o.material=m.clone();flutter(m,true);o.castShadow=false;
      }
      if (name==='Oracle') {m.color.setScalar(.97);m.envMapIntensity=.58;}
      m.side=T.DoubleSide;
    });
    if (forest) {animateLeaves(root);fireflies(root);}
    // 建築、燈具、木架、招牌、旗子一種；石材（只差顏色）一種；樹葉一種。地板、天空各自一種。
    // 祭壇的樹葉不合併：楓葉與蕨類貼圖大小不同、又佔了大半個畫面，合併後每個像素要多讀一張貼圖，比多畫兩次還慢
    const rocks=[], isRock=o=>o.material===masonry||o.material===shade||o.material===terrace;
    root.traverse(o=>{if(o.isMesh&&isRock(o))rocks.push(o);});
    const crown=o=>o.material.userData.moves&&!o.material.userData.flag;
    SG.slotmat.scene(root,[
      {key:'world-solid',glass:'Lantern_01_glass',pick:o=>!isRock(o)&&o.name!=='Paving'&&!crown(o),tag:m=>m.userData.flag?1:0,hook:s=>sway(s,'vTag > 0.5')},
      {key:'world-crown',moves:true,order:-.5,pick:o=>!forest&&crown(o),hook:s=>sway(s,'')}
    ]);
    const rock=stone();rock.side=T.DoubleSide;
    SG.slotmat.tint(rocks,rock);
    SG.perf.mergeStatic(root);
    scene.add(root);
    return root;
  }

  function makeSkyLight(renderer) {
    const s = new T.Scene(), g=new T.SphereGeometry(25,16,8);
    const m=new T.ShaderMaterial({side:T.BackSide,vertexShader:`varying float h;
      void main(){h=position.y/25.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying float h;void main(){
        vec3 sky=mix(vec3(.44,.49,.52),vec3(.11,.21,.36),smoothstep(0.,.91,h));
        gl_FragColor=vec4(mix(vec3(.055,.044,.035),sky,smoothstep(-.14,.22,h)),1.);
      }`});
    s.add(new T.Mesh(g,m));
    const pm=new T.PMREMGenerator(renderer);
    const tex=pm.fromScene(s,.035).texture;
    pm.dispose();m.dispose();g.dispose();return tex;
  }

  function select(i) {
    index=i;worlds.current=keys[i];
    roots.forEach((g,j)=>{g.visible=i===j;});
    const e=SG.env;
    e.moon.shadow.needsUpdate=true;
    if (worlds.current==='hall') SG.hall.light(e,scene,originals.map);
    else if (worlds.current==='veilmoor') SG.veilmoor.light(e,scene,originals.map);
    else outdoorLight(e,i===0,i===2);
    e.flames.n=0;e.flames.geo.instanceCount=0;
    if(worlds.onChange)worlds.onChange();
  }

  function outdoorLight(e,night,forest) {
    const a=originals;
    e.moon.color.copy(night?a.sun:color(forest?0xffdda2:0xffefd0));
    e.moon.position.copy(night?a.pos:sunPosition(forest));
    e.moon.intensity=night?a.key:(forest?3.01:2.72);
    e.hemi.color.copy(night?a.sky:color(forest?0xb8d5ec:0xb5d9ff));
    e.hemi.groundColor.copy(night?a.earth:color(forest?0xa38257:0xb79477));
    e.hemi.intensity=night?a.ambient:1.14;
    e.fill.color.copy(night?a.fill:color(0xffeed6));
    e.fill.intensity=night?a.front:(forest?1.06:.32);
    e.torchLights.forEach((obj,j)=>{
      obj.L.position.copy(a.torches[j]);
      obj.L.intensity=0;
      if(forest&&j<4) {
        obj.L.position.set((j<2?5.65:11.85)*(j%2?1:-1),2.25,j<2?-19.9:-18.45);
        obj.L.intensity=16;
      }
    });
    scene.fog.color.copy(night?a.fog:color(forest?0xcab68d:0xbedafa));
    scene.fog.density=night?a.density:(forest ? .00485:.0029);
    scene.environment=night?a.map:daylight;
    scene.background.copy(night?a.bg:color(forest?0x9cc4e3:0x659ed4));
  }
  worlds.fire=function(t) {
    if (worlds.current==='hall') return SG.hall.fire(t);
    if (worlds.current==='veilmoor') return SG.veilmoor.update(t);
    if(index!==2)return;
    for (const side of [-1,1]) {
      SG.env.flame(side*18.5,6.60,-19,1.11,1.06,side*1.33,.76);
      SG.env.flame(side*19.8,4.60,-11,1.03,1.05,side*3,.74);
      const s=SG.env.balconyScale, post=SG.env.balconyFires[side<0?0:1];
      SG.env.flame(post.x,post.y+.142*s,post.z,.54*s,.92,side*2.6,.66);
      SG.env.flame(post.x-.07*s,post.y+.146*s,post.z+.01*s,.32*s,.6,side*2.1,.73);
    }
    for (let j=0;j<4;j++){
      const x=(j<2?5.65:11.85)*(j%2?1:-1),z=j<2?-19.9:-18.45;
      SG.env.flame(x,1.61,z,1.37,.97,j*1.73,.94);
      SG.env.flame(x+.12,1.62,z,.93,1.15,j*.65,.73);
      SG.env.torchLights[j].L.intensity=17+2*Math.sin(t*8+j)+Math.sin(t*15);
    }
  };

  worlds.init=function(s,renderer,court,stone){
    scene=s;
    const e=SG.env;
    originals={sun:e.moon.color.clone(),pos:e.moon.position.clone(),key:e.moon.intensity,
      sky:e.hemi.color.clone(),earth:e.hemi.groundColor.clone(),ambient:e.hemi.intensity,
      fill:e.fill.color.clone(),front:e.fill.intensity,map:s.environment,bg:s.background.clone(),
      torches:e.torchLights.map(o=>o.L.position.clone()),fog:s.fog.color.clone(),density:s.fog.density};
    daylight=makeSkyLight(renderer);
    roots=[court,makeWorld('square',stone),makeWorld('shrine',stone),SG.hall.build(scene),SG.veilmoor.build(scene)];
    select(Math.max(0,keys.indexOf(SG.qs.get('world'))));
  };
  /* 開發面板：直接切到指定的場景（一樣有轉場，之後的輪替重新計時）。演出中先記著，等鏡頭交還才切；
   * 選目前的場景 = 取消還沒換過去的切換（轉場倒著收回去）。worlds.pending = 等著要去的場景，沒有就是 null */
  worlds.go=function(key){
    const i=keys.indexOf(key);
    if(i<0||!roots)return;
    next=i===index?-1:i;
    worlds.pending=next<0?null:key;
    if(worlds.onChange)worlds.onChange();
  };
  worlds.isLocked=function(){
    const sh=SG.shows, game=SG.game;
    return !!((sh&&(sh.list.length||sh.field))||SG.cam.shot.w>.001||(game&&(game.hold||game.noFire||game.cinema)));
  };
  /* 換場的畫面在 warp.js，這裡只推進它的時間軸，到了 SWAP 那一刻換掉場景。
   * 換場之前遇到表演：轉場倒著收回去、畫面恢復原狀，演完再重來；已經換過去的就讓它播完。 */
  worlds.update=function(dt,t){
    clock.value=t;pointK.value=Math.min(1,((SG.gfx&&SG.gfx.h)||1080)/1080);
    const warp=SG.warp, done=warp.T>=warp.SWAP;
    worlds.elapsed=Math.min(period,worlds.elapsed+dt);
    if(done){warp.advance(dt*(next<0?1:1.7));return;}         // 已經在等下一個場景：收尾快一點
    const start=period-warp.SWAP;
    if(worlds.isLocked()) worlds.elapsed=Math.min(worlds.elapsed,start);
    else if(next>=0||worlds.elapsed>start) {
      const to=next<0?(index+1)%keys.length:next;
      if(warp.advance(dt,keys[to])) {
        next=-1;worlds.pending=null;worlds.elapsed=0;
        select(to);
      }
      return;
    }
    warp.rewind(dt);
  };
})();
