/* 古堡 → 老城廣場 → 月桂祭壇 → 星盤宴會廳 → 紫霧墓園 → 皇家魔法圖書館 → 街道。共用原有的對戰場地、角色和鏡頭。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, keys = ['castle', 'square', 'shrine', 'hall', 'veilmoor', 'library', 'street'];
  const HOME = 'library';                                  // 沒有用 ?world= 指定時，從這個場景開場
  const cycle = SG.qs.has('cycle') ? Number(SG.qs.get('cycle')) : 180;
  const period = cycle === 0 ? Infinity : (Number.isFinite(cycle) && cycle >= 6 ? cycle : 180);
  const worlds = SG.worlds = {current: 'castle', pending: null, elapsed: 0, period: period};
  const clock = {value: 0};
  let scene, roots, originals, daylight, index = 0, next = -1;   // next：開發面板指定要去的場景，-1 = 沒有
  const color = c => new T.Color(c);

  // 地板用不同石材。以同一個世界座標對齊嵌石、拋光和樹影，鏡頭推近時不會滑動。
  function paving(mat, forest) {
    mat.map.anisotropy = 4;
    mat.map.wrapS = mat.map.wrapT = T.RepeatWrapping;
    mat.roughness = .79;
    mat.envMapIntensity = .33;
    mat.color.setScalar(forest ? .67 : .55);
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
        ` + (forest ? SG.shrine.pavement : `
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
      // 暮光下的漫射光減弱石柱長影。場地盡頭逐漸沒入山谷的霧色。
      if (forest) s.fragmentShader = s.fragmentShader.replace('#include <output_fragment>', SG.shrine.reflections)
        .replace('#include <fog_fragment>', `
        #include <fog_fragment>
        float valley=smoothstep(25.,47.,max(abs(wPos.x),abs(wPos.z+7.)));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.028,.063,.143),valley);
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

  // 主光方位同時影響天光。改動後同步更新 tools/slim_worlds/data.json 的投影鏡頭。
  const sunPosition = forest => forest ? new T.Vector3(-7,13,-53) : new T.Vector3(-26,44,15);

  // 天空始終在遠裁切面。祭壇的遠景另依相機位置投影，山坡使用獨立的場景網格。
  function daySky(mesh, forest) {
    const landscape=mesh.material.map;
    if(landscape) landscape.wrapS=landscape.wrapT=T.ClampToEdgeWrapping;
    mesh.geometry=new T.BoxGeometry(2,2,2);   // 每個像素只看視線方向，外形是方是圓都一樣
    mesh.frustumCulled=mesh.castShadow=mesh.receiveShadow=false;
    mesh.renderOrder=50;   // 實景先寫深度，只在沒被遮住的地方繪製天空
    mesh.material=new T.ShaderMaterial({
      side:T.BackSide, depthWrite:false, fog:false,
      uniforms:{
        tLand:{value:landscape}, tNoise:{value:SG.assets.tex.noise}, uTime:clock,
        uSun:{value:sunPosition(forest).sub(SG.env.moon.target.position).normalize()}
      },
      vertexShader:`
        varying vec3 ray;
        void main(){
          ray=position;
          vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position=clip.xyww;
        }`,
      fragmentShader:forest ? SG.shrine.sky : `
        varying vec3 ray;
        uniform sampler2D tLand,tNoise;
        uniform vec3 uSun;
        uniform float uTime;

        // 雲層投影到水平面，天頂沒有經線收束或環繞接縫。
        vec3 daylight(vec3 d){
          float h=max(d.y,0.);
          float mu=clamp(dot(d,uSun),0.,1.);
          vec3 warm=vec3(1.,.97,.91);
          vec3 horizon=vec3(.61,.78,.94);
          vec3 blue=vec3(.046,.21,.57);
          vec3 sky=mix(blue,horizon,exp(-5.2*h));
          sky+=warm*(.22*pow(mu,5.)+.64*pow(mu,60.));
          vec2 p=d.xz*(.165/(h+.145))+vec2(.38,.04)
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
            float slope=v;
            vec3 front=texture2D(tLand,vec2(.50+.59*b.x,slope)).rgb;
            vec3 flank=texture2D(tLand,vec2(.48+.55*b.y,slope+.05)).rgb;
            vec3 land=mix(front,flank,side)*1.22;
            float cut=.42-.05*side;
            float line=smoothstep(cut-.085,cut+.095,slope+.28*crown);
            sky=mix(sky,land,line);
            // 地平線下延續草坡或石地到下半球，避免高機位從場地邊緣看見底色。
            vec3 earth=vec3(.14,.114,.086);
            sky=mix(sky,earth*(.63+.65*fine.r+.12*fine.b),smoothstep(.78,1.,v+crown*.22));
          }
          gl_FragColor=vec4(sky,1.);
        }`
    });
  }

  // 光影烘好的版本（lit.js）：天空、花瓣、霧、火光照舊，其餘一張圖畫完
  function litWorld(key) {
    const root = new T.Group(), forest = key === 'shrine', sky = SG.lit.build(key, root).model.getObjectByName('Horizon');
    root.name = key;
    root.add(sky);daySky(sky,forest);
    if (forest) {SG.shrine.petals(root,clock);SG.shrine.mist(root,clock);SG.shrine.foothills(root,clock);SG.shrine.brazierGlow(root,clock);}
    scene.add(root);
    return root;
  }
  function makeWorld(key, stone) {
    if (SG.lit.on) return litWorld(key);
    const root = SG.assets.models[key].scene, forest = key === 'shrine';
    root.name=key;
    const masonry=stone(forest ? [.58,.64,.74] : [1.57,1.38,1.04]);
    const shade=stone(forest ? [.24,.32,.43] : [.57,.61,.38]), terrace=stone(forest ? [.37,.46,.60] : [1.07,.91,.69]);
    root.traverse(o=>{
      if (!o.isMesh) return;
      const name=o.name;
      let m=o.material;
      o.castShadow=o.receiveShadow=true;
      if (name==='Horizon') {daySky(o,forest);return;}
      if (name==='Paving') {o.castShadow=false; if (SG.perf.on) o.renderOrder=10;paving(m,forest);}
      if (forest && (name==='Sakura'||name==='Maple')) {SG.shrine.crown(o,clock);return;}
      if (name==='Maple'||name==='Fern') {
        m.alphaTest=.46;m.transparent=false;m.depthWrite=true;m.side=T.DoubleSide;
        m.roughness=1;
        if(forest){m.color.setRGB(.12,.15,.33);o.castShadow=false;}
        else m.color.setScalar(.86);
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
      if (forest && name==='Oracle') {m.color.setRGB(1.06,1.14,1.16);m.envMapIntensity=.70;}
      if (forest && name==='Carving') m.color.setRGB(.38,.429,.54);
      if (forest && name==='Brass') {m.color.multiplyScalar(.62);m.roughness=.57;}
      m.side=T.DoubleSide;
    });
    if (forest) {SG.shrine.petals(root,clock);SG.shrine.mist(root,clock);}
    // 建築、燈具、木架、招牌、旗子一種；石材（只差顏色）一種；樹葉一種。地板、天空各自一種。
    // 祭壇的櫻花自行著色，和石階旁的矮灌木各畫一次。
    const rocks=[], isRock=o=>o.material===masonry||o.material===shade||o.material===terrace;
    root.traverse(o=>{if(o.isMesh&&isRock(o))rocks.push(o);});
    const crown=o=>o.material.userData.moves&&!o.material.userData.flag;
    SG.slotmat.scene(root,[
      {key:forest?'shrine-solid':'world-solid',glass:'Lantern_01_glass',pick:o=>!isRock(o)&&o.name!=='Paving'&&!crown(o),
        tag:m=>m.userData.flag?1:0,hook:s=>{sway(s,'vTag > 0.5');if(forest) SG.shrine.skylight(s);}},
      {key:'world-crown',moves:true,order:-.5,pick:o=>!forest&&crown(o),hook:s=>sway(s,'')}
    ]);
    const rock=stone();rock.side=T.DoubleSide;
    if(forest){
      const surface=rock.onBeforeCompile;
      rock.onBeforeCompile=s=>{surface(s);SG.shrine.skylight(s);};
      rock.customProgramCacheKey=()=>'shrine-stone';
    }
    SG.slotmat.tint(rocks,rock);
    if(forest) SG.shrine.archTint(rocks);
    SG.perf.mergeStatic(root);
    if(forest) {
      SG.shrine.foothills(root,clock);
      SG.shrine.arcade(root);
      SG.shrine.brazierGlow(root,clock);
    }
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
    worlds.refresh();
    if(worlds.onChange)worlds.onChange();
  }

  /* 把目前場景的打光重新擺好（主光、天光、補光、霧、背景、環境反射、火光）。演出借走燈光之後用這個還原 */
  worlds.refresh=function() {
    if(!roots)return;
    const i=index,e=SG.env;
    e.moon.shadow.needsUpdate=true;
    e.fill.intensity=0;                                     // 表演燈，平常不亮
    if (worlds.current==='hall') SG.hall.light(e,scene,originals.map);
    else if (worlds.current==='veilmoor') SG.veilmoor.light(e,scene,originals.map);
    else if (worlds.current==='library') SG.library.light(e,scene,originals.map);
    else if (worlds.current==='street') SG.street.light(e,scene,originals.map);
    else outdoorLight(e,i===0,i===2);
    e.flames.n=0;e.flames.geo.instanceCount=0;
  };

  function outdoorLight(e,night,forest) {
    const a=originals;
    e.moon.color.copy(night?a.sun:color(forest?0x96c7ff:0xffefd0));
    e.moon.position.copy(night?a.pos:sunPosition(forest));
    e.moon.intensity=night?a.key:(forest?1.76:2.72);
    e.hemi.color.copy(night?a.sky:color(forest?0xa9c5ff:0xb5d9ff));
    e.hemi.groundColor.copy(night?a.earth:color(forest?0x636f99:0xb79477));
    e.hemi.intensity=night?a.ambient:(forest ? .90:1.14);
    // 祭壇：四座火缽，加一處補亮巫師像。
    const altar=[[-5.65,2.25,-19.9,7,25],[5.65,2.25,-19.9,7,25],[-11.85,2.25,-18.45,7,16],[11.85,2.25,-18.45,7,16],[-2.4,9.7,-20.62,32,14,0xffebd8]];
    if(night)e.bakeLamps(e.castleLamps,[0xffa868,.95],{key:[1,.95,.90,1.4],amb:[1,.84,.70,.68]});
    else if(forest)e.bakeLamps(altar,[0xdfe8ff,.91]);
    else e.bakeLamps([],[0xffeed6,.32]);
    scene.fog.color.copy(night?a.fog:color(forest?0x405e93:0xbedafa));
    scene.fog.density=night?a.density:(forest ? .0087:.0029);
    scene.environment=night||forest?a.map:daylight;
    scene.background.copy(night?a.bg:color(forest?0x1a2d57:0x659ed4));
  }
  worlds.fire=function(t) {
    if (worlds.current==='hall') return SG.hall.fire(t);
    if (worlds.current==='veilmoor') return SG.veilmoor.update(t);
    if (worlds.current==='library') return SG.library.update(t);
    if (worlds.current==='street') return SG.street.update(t);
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
      SG.env.flame(x,1.61,z,1.04,.71,j*1.73,.94);
      SG.env.flame(x+.12,1.62,z,.66,.77,j*.65,.73);
    }
  };

  worlds.init=function(s,renderer,court,stone){
    scene=s;
    const e=SG.env;
    originals={sun:e.moon.color.clone(),pos:e.moon.position.clone(),key:e.moon.intensity,
      sky:e.hemi.color.clone(),earth:e.hemi.groundColor.clone(),ambient:e.hemi.intensity,
      map:s.environment,bg:s.background.clone(),
      fog:s.fog.color.clone(),density:s.fog.density};
    daylight=makeSkyLight(renderer);
    roots=[court,makeWorld('square',stone),makeWorld('shrine',stone),SG.hall.build(scene),SG.veilmoor.build(scene),SG.library.build(scene),SG.street.build(scene)];
    const from=SG.qs.get('world');
    select(keys.indexOf(keys.includes(from)?from:HOME));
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
    clock.value=SG.lit.time.value=t;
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
