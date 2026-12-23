/* 古堡 → 老城廣場 → 月桂祭壇。獨立環境群組共用原有的對戰場地、角色和鏡頭。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, keys = ['castle', 'square', 'shrine'];
  const cycle = SG.qs.has('cycle') ? Number(SG.qs.get('cycle')) : 180;
  const period = cycle === 0 ? Infinity : (Number.isFinite(cycle) && cycle >= 6 ? cycle : 180);
  const worlds = SG.worlds = {current: 'castle', pending: null, elapsed: 0, period: period};
  const clock = {value: 0}, veilK = {value: 0};
  let scene, roots, originals, daylight, veil, index = 0, after = 0, next = -1;   // next：開發面板指定要去的場景，-1 = 沒有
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

  function flutter(m, flag) {
    m.userData.moves = true;
    m.customProgramCacheKey = () => flag ? 'wind-sewn-edge' : 'wind-crown';
    m.onBeforeCompile = function (s) {
      s.uniforms.uWind = clock;
      s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float gust = sin(position.x*.87+uWind*1.54)+.55*sin(uWind*2.82+position.z*.72);
      ` + (flag ? `
        transformed.z += .18*gust*uv.y;
        transformed.x += .074*gust*uv.y;
      ` : `
        transformed.x += .052*gust*max(0.,position.y*.072);
      `));
    };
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
      uniforms:{time:clock},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`uniform float time; varying float alpha;
      void main(){
        float t = time*.54+position.y*28.;
        float a = position.x*6.283185+time*.11;
        float r = 3.4+position.z*5.1;
        float h = fract(position.y+time*.046);
        vec3 p = vec3(cos(a)*r+.44*cos(t),.7+h*9.,-24.+sin(a)*r+.37*sin(t));
        alpha=sin(h*3.14159)*(.58+.37*cos(4.*t));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize = clamp(380./max(1.,gl_Position.w),2.,28.);
      }`,
      fragmentShader:`varying float alpha;void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(vec3(2.9,1.53,.31),alpha*(.11*exp(-d*d*19.)+exp(-d*d*280.)));
      }`
    });
    const dust=new T.Points(g,m);dust.frustumCulled=false;dust.name='ShrineMotes';root.add(dust);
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
      if (name==='Horizon') {
        o.material=new T.MeshBasicMaterial({map:m.map,side:T.DoubleSide,fog:false});
        o.material.color.setScalar(1.22);
        o.castShadow=o.receiveShadow=false;
        if (SG.perf.on) o.renderOrder=50;           // 遠景最後畫，被建築擋住的地方不用算
        return;
      }
      if (name==='Paving') {o.castShadow=false; if (SG.perf.on) o.renderOrder=10;paving(m,forest);}
      if (name==='Maple'||name==='Fern') {
        m.alphaTest=.46;m.transparent=false;m.depthWrite=true;m.side=T.DoubleSide;
        m.roughness=1;m.color.setScalar(forest?1.02:.86);
        flutter(m,false);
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
    const e=SG.env, night=i===0, forest=i===2;
    const a=originals;
    e.moon.color.copy(night?a.sun:color(forest?0xffdda2:0xffefd0));
    e.moon.position.copy(night?a.pos:new T.Vector3(forest?-29:-26,forest?30:44,forest?-12:15));
    e.moon.intensity=night?a.key:(forest?3.01:2.72);
    e.moon.shadow.needsUpdate=true;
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
    e.flames.n=0;e.flames.geo.instanceCount=0;
    if(worlds.onChange)worlds.onChange();
  }
  worlds.fire=function(t) {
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

  // 薄霧掠過畫面，最濃的一幀交替場景。HUD 在 WebGL 畫布之外，操作不中斷。
  function mist(){
    const mat=new T.ShaderMaterial({
      uniforms:{tNoise:{value:SG.assets.tex.noise},uTime:clock,uAmount:veilK},
      transparent:true,depthWrite:false,depthTest:false,
      vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`
        varying vec2 v;uniform sampler2D tNoise;uniform float uTime,uAmount;
        void main(){
          vec2 p=v*vec2(.78,.53)-vec2(uTime*.111,.018*uTime);
          float n=texture2D(tNoise,p*.4).x*.50+texture2D(tNoise,p).y*.32+texture2D(tNoise,p*2.8).z*.18;
          float k=smoothstep(.0,.75,uAmount*1.86-.52*v.x-.46*n);
          gl_FragColor=vec4(mix(vec3(.24,.32,.37),vec3(.94,.82,.63),n),k);
        }`
    });
    const o=new T.Mesh(new T.PlaneGeometry(2,2),mat);
    o.name='PassingMist';o.frustumCulled=false;o.renderOrder=10000;o.visible=false;scene.add(o);return o;
  }
  worlds.init=function(s,renderer,court,stone){
    scene=s;
    const e=SG.env;
    originals={sun:e.moon.color.clone(),pos:e.moon.position.clone(),key:e.moon.intensity,
      sky:e.hemi.color.clone(),earth:e.hemi.groundColor.clone(),ambient:e.hemi.intensity,
      fill:e.fill.color.clone(),front:e.fill.intensity,map:s.environment,bg:s.background.clone(),
      torches:e.torchLights.map(o=>o.L.position.clone()),fog:s.fog.color.clone(),density:s.fog.density};
    daylight=makeSkyLight(renderer);
    roots=[court,makeWorld('square',stone),makeWorld('shrine',stone)];
    veil=mist();
    select(Math.max(0,keys.indexOf(SG.qs.get('world'))));
  };
  /* 開發面板：直接切到指定的場景（一樣用薄霧轉場，之後的輪替重新計時）。演出中先記著，等鏡頭交還才切；
   * 選目前的場景 = 取消還沒開始的切換。worlds.pending = 等著要去的場景，沒有就是 null */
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
  worlds.update=function(dt,t){
    clock.value=t;
    const locked=worlds.isLocked(), fade=1.45;
    worlds.elapsed=Math.min(period,worlds.elapsed+dt);
    if (after>0) {
      after=Math.max(0,after-dt);
      veilK.value=after/fade;
    } else if (locked) {
      // 到點時若仍在演出，保留完整轉場時間，鏡頭交還後接續。
      worlds.elapsed=Math.min(worlds.elapsed,period-fade);
      veilK.value=Math.max(0,veilK.value-dt*4);
    } else {
      const auto=Math.max(0,1-(period-worlds.elapsed)/fade);
      veilK.value=next<0?auto:Math.min(1,Math.max(auto,veilK.value+dt/.6));   // 手動切換：霧起得快一點
      if (next<0?worlds.elapsed>=period-1e-7:veilK.value>=1) {
        const to=next<0?(index+1)%3:next;
        next=-1;worlds.pending=null;
        select(to);
        worlds.elapsed=0;after=fade;veilK.value=1;
      }
    }
    veil.visible=veilK.value>.001;
  };
})();

