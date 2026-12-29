/* 月桂祭壇。天色、霧和落櫻只掛在祭壇群組，換場時隨群組隱藏。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE;

  // 天頂只隨視線旋轉，遠方山谷投影在場地外 280 單位處，移動機位時保留微量視差。
  const sky = `
    varying vec3 ray;
    uniform sampler2D tLand,tNoise;
    uniform float uTime;
    void main(){
      vec3 d=normalize(ray);
      vec2 p=d.xz*(.135/(.24+max(d.y,0.)))+vec2(.73,.13)+uTime*vec2(.00072,-.00014);
      vec3 n=texture2D(tNoise,p).rgb;
      float detail=texture2D(tNoise,p*3.1+n.gb*.082).g;
      float cloud=smoothstep(.32,.75,n.r*.7+n.g*.12+detail*.18);
      float dusk=exp(-15.*abs(d.y-.007));
      vec3 sky=mix(vec3(.003,.006,.03),vec3(.017,.031,.088),cloud);
      sky+=vec3(.062,.114,.206)*dusk*(.71+.52*cloud);
      vec2 q=(cameraPosition.xy-vec2(0.,6.9)+d.xy*((cameraPosition.z+265.)/max(.1,-d.z)))/280.8;
      // 近地平線保持塔身垂直，高空只取旋轉方向。
      q=mix(q,d.xy/max(.10,-d.z),smoothstep(.01,.14,d.y));
      float side=smoothstep(.136,.382,abs(q.x));
      float u=.486+.657*q.x+sign(q.x)*.133*side;
      float v=.211-1.47*q.y-3.11*min(q.y,0.)+.135*(1.-side);
      // 淡化地圖頂邊，避免將高空的星光拉長。
      v+=.024*side*smoothstep(.005,.135,q.y);
      vec2 uv=vec2(u,v);
      vec3 valley=texture2D(tLand,clamp(uv,0.,1.),-.35).rgb;
      float edge=smoothstep(0.,.105,min(uv.x,1.-uv.x))*smoothstep(.52,.82,-d.z);
      float band=smoothstep(.0,.095,uv.y)*(1.-smoothstep(.82,1.,uv.y));
      float lum=dot(valley,vec3(.22,.66,.12));
      vec3 plate=mix(valley,vec3(lum),.235)*vec3(.59,.65,.69);
      float depth=1.-smoothstep(-.072,.039,d.y);
      float glint=smoothstep(.024,.18,valley.r-valley.b);
      plate+=vec3(.66,.25,.053)*glint;
      float shimmer=.5+.5*sin(21.*d.x-.56*uTime+1.7*n.g);
      plate+=vec3(.035,.082,.133)*shimmer*smoothstep(.085,.23,lum)*smoothstep(.061,.138,d.y);
      plate+=vec3(.009,.017,.042);
      plate=mix(plate,vec3(.103,.166,.253),depth*(.25+.18*cloud));
      sky=mix(sky,plate,edge*band);
      // 天頂的星光沿視線投影，與遠景頂邊交疊淡出。
      vec2 starUV=d.xz/(1.+abs(d.y));
      float star=texture2D(tNoise,starUV*1.96).r;
      sky+=vec3(.095,.145,.21)*smoothstep(.713,.876,star)*smoothstep(.10,.33,d.y);
      gl_FragColor=vec4(sky,1.);
    }`;

  // 三條不同深度的山脊，坡面向山谷延伸。保留近遠視差，整組只需一次繪製。
  function foothills(root,clock) {
    const positions=[], layers=[], faces=[];
    const profiles=[
      [-.016,.012,-.005,.018,-.013,-.061,-.048,-.031,-.059,-.049,-.057,-.071,-.021,-.007,-.024,.028,.016],
      [-.021,-.036,-.023,-.046,-.030,-.078,-.082,-.063,-.091,-.071,-.048,-.073,-.067,-.041,-.027,-.003,-.041],
      [-.085,-.056,-.077,-.047,-.067,-.098,-.081,-.099,-.095,-.090,-.086,-.104,-.069,-.071,-.041,-.073,-.085]
    ];
    const hash=x=>{const v=Math.sin(x*239.7+18.19)*43758.5453;return v-Math.floor(v)-.5;};
    const noise=x=>{const n=Math.floor(x),f=x-n;return hash(n)*(1-f)+hash(n+1)*f;};
    for(let k=0;k<3;k++){
      const depth=[166,105,68][k], profile=profiles[k];
      const count=176, rows=3;
      for(let i=0;i<=count;i++){
        const x=1.6*(i/count-.5), s=x*10+8, a=Math.min(15,Math.floor(s)), f=s-a;
        const t=256*i/count+91*k;
        const crest=-.01+profile[a]*(1-f)+profile[a+1]*f+.024*noise(t*.093)+.012*noise(t*.27)+.006*hash(t);
        const back=depth*(1+.16*noise(t*.046)+.055*noise(t*.19));
        for(let j=0;j<rows;j++){
          const p=positions.length/3;
          const r=j/(rows-1);
          const dist=back-depth*r*(.134+.052*noise(.092*t));
          const slope=crest-.17*r+.026*r*noise(t*.31+j);
          positions.push(x*dist+depth*r*.015*noise(t*.14),6.9+slope*dist,15.8-dist);
          layers.push(k,r);
          if(i&&j) faces.push(p-rows-1,p-rows,p,p-rows-1,p,p-1);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(layers,2));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    const material=new T.ShaderMaterial({
      transparent:true, depthWrite:false,
      uniforms:{tRock:{value:SG.assets.tex.det_rock},tNoise:{value:SG.assets.tex.noise},uTime:clock},
      vertexShader:`
        varying vec3 w,face; varying vec2 layer;
        void main(){
          w=position;face=normal;layer=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 w,face; varying vec2 layer;
        uniform sampler2D tRock,tNoise; uniform float uTime;
        void main(){
          float proximity=layer.x*.5;
          vec2 uv=w.xy*.061+vec2(.018,.021)*w.z;
          vec2 rock=texture2D(tRock,uv).rg;
          float cliff=texture2D(tRock,uv*vec2(3.6,2.5)+.04*rock).g;
          vec2 air=vec2(w.x*.009+w.z*.015-uTime*.0023,w.y*.057+layer.x*.35);
          vec2 wind=texture2D(tNoise,air).rg;
          float haze=texture2D(tNoise,air*2.87+.11*wind).r;
          float bank=smoothstep(.29,.75,dot(wind,vec2(.64,.20))+.16*haze);
          float light=max(0.,dot(normalize(face),normalize(vec3(-.47,.72,-.18))));
          vec3 stone=mix(vec3(.015,.031,.064),vec3(.007,.018,.039),proximity);
          stone*=.48+.44*rock.x+.42*cliff+light*(.93+.4*rock.y);
          float mist=smoothstep(.0,.205,layer.y+.12*(bank-.5)+.05*(rock.x-.5));
          float depth=smoothstep(39.,178.,distance(w,cameraPosition));
          float fog=.171+.18*depth+mist*(.38+.51*bank);
          vec3 sky=mix(vec3(.041,.075,.14),vec3(.125,.217,.365),depth);
          vec3 color=mix(stone,sky,clamp(fog,0.,1.));
          float fade=smoothstep(.59,.795,abs(w.x/(15.8-w.z)));
          float a=smoothstep(.0,.029,layer.y+.026*(rock.y-.49)+.023*(cliff-.47));
          gl_FragColor=vec4(color,(1.-fade)*a*(.63-.32*depth));
        }`
    });
    const peaks=new T.Mesh(geo,material);
    peaks.name='ShrineFoothills';peaks.renderOrder=-50;
    root.add(peaks);
  }

  // 雲層的冷色天光落在朝向山谷的石材斜面。正面維持石雕的原有明暗。
  function skylight(shader) {
    shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
      vec3 valeDir=mat3(viewMatrix)*normalize(vec3(-.27,.52,-.84));
      float edge=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float silver=max(0.,dot(normal,valeDir)+.22)*edge*edge;
      outgoingLight+=vec3(.111,.195,.32)*silver;
      #include <output_fragment>
    `);
  }

  // 樹卡片上的花與枝幹已有明暗。柔光從側面透過花冠，避免卡片轉角決定整棵樹的亮度。
  function crown(o, clock) {
    const mat = new T.MeshBasicMaterial({map:o.material.map, side:T.DoubleSide, alphaTest:.39});
    mat.map.wrapS=mat.map.wrapT=T.ClampToEdgeWrapping;
    mat.userData.moves=true;
    mat.customProgramCacheKey=()=>'shrine-sakura';
    mat.onBeforeCompile=s=>{
      s.uniforms.uWind=clock;
      s.vertexShader='uniform float uWind; varying float vDistance;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float tip=smoothstep(0.,11.,position.y);
        transformed.x+=tip*(.116*sin(uWind*1.17+position.z)+.052*sin(uWind*2.14+position.x));
        vDistance=smoothstep(32.,47.,-position.z);
      `);
      s.fragmentShader='varying float vDistance;\n'+s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        vec3 base=diffuseColor.rgb;
        float petals=smoothstep(.055,.31,base.r);
        base*=mix(vec3(.065,.083,.18),vec3(.345,.43,.74),petals);
        diffuseColor.rgb=mix(base,vec3(.026,.044,.106)+.09*base,vDistance*.90);
      `);
    };
    o.material=mat;
    o.castShadow=o.receiveShadow=false;
  }

  // 薄霧放在戰鬥區後方，保留前景角色、法陣與技能的清晰度。
  function mist(root, clock) {
    const material=new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{uTime:clock,tNoise:{value:SG.assets.tex.noise}},
      vertexShader:`
        varying vec3 p;
        void main(){
          p=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform sampler2D tNoise; uniform float uTime;
        varying vec3 p;
        void main(){
          vec2 q=vec2(p.x*.024-uTime*.004,p.y*.095);
          vec2 fog=texture2D(tNoise,q).rg;
          float bank=smoothstep(.26,.72,fog.x*.69+fog.y*.31);
          float height=(p.y-1.22+.64*fog.y)/(1.15+1.68*bank);
          float density=exp(-height*height)*(.10+.32*bank);
          density*=smoothstep(-.23,.27,p.y)*(1.-smoothstep(18.,32.,abs(p.x)));
          gl_FragColor=vec4(vec3(.074,.163,.30),density);
        }`
    });
    const veil=new T.Mesh(new T.PlaneGeometry(66,9),material);
    veil.name='ShrineMist';
    veil.position.set(0,3.75,-19.1);
    root.add(veil);
  }

  function petals(root,clock) {
    const geometry=new T.BufferGeometry(), pos=[], seeds=[], indices=[];
    // 前 74 片在空中翻飛，其餘沿石砌接縫聚成疏密不同的落花。
    for(let j=0;j<362;j++){
      const k=pos.length/3;
      for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        pos.push(x,y,0);seeds.push(j+.25);
      }
      indices.push(k,k+1,k+2,k,k+2,k+3);
    }
    geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geometry.setAttribute('seed',new T.Float32BufferAttribute(seeds,1));
    geometry.setIndex(indices);
    const material=new T.ShaderMaterial({
      side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{time:clock},
      vertexShader:`
        uniform float time; attribute float seed;
        varying vec2 petal; varying float light;
        float hash(float n){return fract(sin(n*37.88)*4444.517);}
        void main(){
          float u=hash(seed), v=hash(seed+18.), a=time*(1.3+v)+seed;
          float f=fract(u+time*(.049+v*.037));
          vec3 p;
          vec2 q=position.xy*vec2(.065,.10)*(.7+.48*v);
          petal=position.xy;
          if(seed<74.){
            float x=(hash(seed+6.)-.5)*43.;
            p=vec3(x+1.66*sin(a*.49)+f*3.,.12+11.*(1.-f)+.19*sin(a),-21.+hash(seed+29.)*24.+.86*cos(a*.77));
            q.x*=cos(a*1.5);
            p.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
            light=(.6+.32*abs(cos(a)))*smoothstep(0.,.1,f)*(1.-smoothstep(.91,1.,f));
          }else{
            float theta=(hash(floor(seed/11.)+13.)-.54)*1.74+(u-.5)*.32;
            float radius=9.44+2.35*step(.55,v)+(hash(seed+1.)-.5)*(.64+3.7*u*u);
            float side=2.*step(.5,hash(seed+92.))-1.;
            p=vec3(side*cos(theta)*radius,.018+v*.012,-6.+sin(theta)*radius*1.28);
            p.xz+=mat2(cos(seed),sin(seed),-sin(seed),cos(seed))*q*1.26;
            p.y+=position.y*.013;
            light=.18+hash(seed+41.)*.42;
          }
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec2 petal;varying float light;
        void main(){
          vec2 q=petal;
          q.x*=1.18-.42*q.y;
          q.y+=.23*(1.-smoothstep(0.,.25,abs(q.x)));
          float alpha=1.-smoothstep(.68,1.,dot(q,q));
          gl_FragColor=vec4(mix(vec3(.33,.092,.22),vec3(1.09,.69,1.),petal.y*.5+.5),alpha*light);
        }`
    });
    const flowers=new T.Mesh(geometry,material);
    flowers.name='FallingSakura';flowers.frustumCulled=false;root.add(flowers);
  }
  // 砌石原圖比浮雕原圖暗。只校正拱門本身的底色，不改整座祭壇的照明。
  function archTint(rocks) {
    for(const o of rocks){
      if(o.name!=='Limestone' && o.name!=='MossStone') continue;
      const g=o.geometry, p=g.attributes.position;
      let color=g.attributes.color;
      if(!color){
        color=new T.BufferAttribute(new Float32Array(3*p.count).fill(1),3);
        g.setAttribute('color',color);
        o.material.vertexColors=true;
      }
      for(let i=0;i<p.count;i++){
        if(p.getY(i)<4.5 || p.getZ(i)>-22) continue;
        color.setXYZ(i,3.25*color.getX(i),3.65*color.getY(i),3.84*color.getZ(i));
      }
    }
  }

  // 拱門已併入場景模型，兩翼石階與神壇包邊共用下方的靜態網格。
  function arcade(root) {
    const pos=[], colors=[], indices=[];
    const shadow=[.008,.019,.044], stone=[.043,.079,.147], edge=[.097,.162,.276];
    const bronze=[.187,.081,.026], brass=[.59,.292,.093];
    function strip(n, at, tint) {
      const start=pos.length/3;
      for(let j=0;j<=n;j++){
        const [a,b]=at(j/n);
        pos.push(...a,...b);
        colors.push(...tint,...tint);
        const k=start+2*j;
        if(j) indices.push(k-2,k-1,k,k,k-1,k+1);
      }
    }
    // 後排為實體石階，前緣循中央圓壇切線展開，在最深的行走路徑以外。
    for(const sign of [-1,1]){
      for(let j=0;j<5;j++){
        const h=.22*(j+1);
        function lip(t,depth,y){
          const x=4.35+t*19;
          const z=-17.6-.046*Math.max(12-x,0)**2+.006*Math.max(0,x-12)**2;
          return [sign*x,h+y,z-j*.68-depth];
        }
        function course(a,b,c,d,color){
          strip(8,t=>[lip(t,a,b),lip(t,c,d)],color);
        }
        course(0,-.23,0,-.076,shadow);
        course(0,-.076,-.06,-.04,j===4?bronze:stone);
        course(-.06,-.04,-.04,0,j===0?brass:edge);
        course(-.04,0,j===4?4.8:.70,0,stone);
      }
    }
    // 沿用原有 28 邊石壇的接縫，讓鑲條貼合每層踏面。
    for(let i=0;i<6;i++){
      const r=8.15-i*.52,h=.225+i*.22;
      const turn=(t,dr,dh)=>{
        const a=(t-.5)*11*Math.PI/14;
        return [Math.sin(a)*(r+dr),h+dh,-25.5+Math.cos(a)*(r+dr)];
      };
      strip(11,t=>[turn(t,.04,-.051),turn(t,.02,.018)],i===0||i===5?brass:edge);
      strip(11,t=>[turn(t,.02,.018),turn(t,-.13,.018)],stone);
    }
    // 石座的放射式鎏金托環。
    const base=(t,r,y)=>[Math.sin(t*Math.PI*2)*r,y,-25.4+Math.cos(t*Math.PI*2)*r*.81];
    for(const [r,y,r2,y2,c] of [[4.96,1.29,4.96,1.41,bronze],[4.96,1.41,4.89,1.48,brass],[4.89,1.48,4.21,1.48,stone]]){
      strip(24,t=>[base(t,r,y),base(t,r2,y2)],c);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    const m=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
    m.customProgramCacheKey=()=>'shrine-arcade';
    m.onBeforeCompile=s=>{
      s.uniforms.uStone={value:SG.assets.tex.det_rock};
      s.vertexShader='varying vec3 vStone;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvStone=position;');
      s.fragmentShader='varying vec3 vStone;uniform sampler2D uStone;\n'+s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 p=vec2(abs(vStone.x),vStone.z);
        vec2 uv=vec2(p.x+.28*p.y,p.y+vStone.y);
        vec2 rock=texture2D(uStone,uv*.42).rg;
        float pool=exp(-length((p-vec2(5.65,-19.9))*vec2(.87,.65)))+
                   exp(-length((p-vec2(11.85,-18.45))*vec2(.87,.65)));
        vec3 light=mix(vec3(.43,.53,.71),vec3(.93,.93,1.),1.-smoothstep(3.,19.,p.x));
        light+=vec3(3.,1.31,.42)*pool;
        float age=.23+.94*rock.g+.57*rock.r;
        float joint=abs(fract(p.x*.666+floor(vStone.y*4.54)*.27)-.5);
        float cut=1.-smoothstep(.003,.026+fwidth(p.x)*.65,joint);
        age*=1.-.46*cut*(1.-smoothstep(1.23,1.40,vStone.y));
        diffuseColor.rgb*=mix(light,vec3(1.),smoothstep(.34,1.,diffuseColor.r))*age;
      `);
    };
    const mesh=new T.Mesh(g,m);
    mesh.name='ShrineArcade';
    root.add(mesh);
  }

  // 只為兩側的火盆保留暖光，尖拱與人像之間的留空可透出天空。
  function brazierGlow(root,clock) {
    const pos=[],uv=[],intensity=[],indices=[];
    function glow(x,y,z,size,power){
      const k=pos.length/3;
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        pos.push(x+size*u,y+size*v,z);
        uv.push(u,v);intensity.push(power);
      }
      indices.push(k,k+1,k+2,k,k+2,k+3);
    }
    for(const d of [-1,1]){
      glow(d*5.65,1.95,-19.33,2.3,.49);
      glow(d*11.85,1.92,-17.86,1.97,.34);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('power',new T.Float32BufferAttribute(intensity,1));
    g.setIndex(indices);
    const m=new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      uniforms:{time:clock},
      vertexShader:`
        varying vec2 p; varying float lamp; attribute float power;
        void main(){
          p=uv; lamp=power;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 p; varying float lamp; uniform float time;
        void main(){
          float r=length(p);
          float flare=exp(-r*5.)*(.88+.075*sin(time*5.+lamp*27.));
          gl_FragColor=vec4(vec3(1.46,.62,.145)*lamp*flare*(1.-smoothstep(.72,1.,r)),1.);
        }`
    });
    const mesh=new T.Mesh(g,m);mesh.name='ShrineBrazierGlow';root.add(mesh);
  }

  // 戰鬥地坪保留原高度。外圈以扇形砌石和倒角銜接後方的實體踏階。
  const pavement=`
    float sector=abs(fract(angle*(8./6.2831853)+.5)-.5)*.785398;
    vec2 q=r*vec2(cos(sector),sin(sector));
    float spear=abs(q.y-.31*min(q.x,4.90-q.x));
    float lobes=abs(length(q-vec2(2.51,1.04))-1.07);
    float inner=min(abs(r-1.23),abs(r-1.37));
    float outline=min(inner,min(abs(r-4.93),abs(r-5.09)));
    float rose=min(spear,lobes);
    float star=1.-smoothstep(.021,.021+seam,rose);
    inlay=max(1.-smoothstep(.025,.025+seam,outline),.78*star);
    float fleck=abs(fract(angle*(32./6.2831853))-.5)+abs(r-5.35)*1.56;
    inlay=max(inlay,1.-smoothstep(.22,.22+seam*1.55,fleck));
    float centerStone=1.-smoothstep(5.94,5.97,r);
    float scallop=1.-smoothstep(.05,.10,spear);
    diffuseColor.rgb*=mix(vec3(.54,.8,1.18),vec3(.33,.54,.95)+.23*scallop,centerStone);

    // 側廊的三道踏邊，交替使用暗色頁岩、石灰岩和細銅條。
    vec2 arch=vec2(p.x,p.y*.78);
    float dist=length(arch)-9.60;
    float arc=atan(arch.y,abs(arch.x));
    float aa=max(.015,fwidth(dist));
    float marble=texture2D(uVeins,wPos.xz*.067+vec2(grain*.035)).r;
    float stoneEdge=fract(dist/.76);
    float tile=arc*8.+floor(dist/.76)*.5;
    float joint=abs(fract(tile)-.5);
    float steps=smoothstep(-aa,aa,dist)*(1.-smoothstep(2.28-aa,2.28+aa,dist));
    float rim=smoothstep(.03,.11,stoneEdge)*(1.-smoothstep(.16,.26,stoneEdge));
    float dip=1.-smoothstep(.0,.12,stoneEdge);
    float grout=1.-smoothstep(.006,.014+fwidth(arc)*6.,joint);
    float block=.78+.27*fract(floor(tile+.5)*.618+floor(dist/.76)*.33);
    vec3 ash=mix(vec3(.49,.55,.69),vec3(.91,1.04,1.34),marble);
    ash*=block*(1.58+rim*1.46-1.26*dip)*(.88+.20*stoneEdge)*(1.-.78*grout);
    float trim=min(abs(dist-.068),abs(dist-2.13));
    inlay=max(inlay,.95*(1.-smoothstep(.024,.024+aa,trim)));
    float recess=1.-smoothstep(.0,.20,abs(dist+.10));
    diffuseColor.rgb*=mix(vec3(1.),ash,steps)*(1.-.45*recess);
    diffuseColor.rgb*=1.-.49*smoothstep(2.13,2.39,dist);
    float path=abs(abs(p.x)-2.13);
    float way=smoothstep(5.36,6.16,r)*(1.-smoothstep(9.8,11.3,r));
    inlay=max(inlay,.48*way*(1.-smoothstep(.018,.018+seam,min(path,abs(path-.16)))));
    float light=texture2D(uVeins,p*.025+vec2(.0016,.00065)*uWind).x;
    diffuseColor.rgb*=mix(vec3(.44,.52,.76),vec3(1.,1.08,1.24),smoothstep(.32,.67,light*.7+grain*.3));
  `;

  const reflections=`
    // 保持斜射的長影，但在中軸和火盆前保留散射光、石面反光。
    outgoingLight=mix(diffuseColor.rgb*vec3(.21,.28,.40),outgoingLight,.23);
    vec2 wing=vec2(abs(p.x),p.y);
    float fire=exp(-length((wing-vec2(5.65,-13.9))*vec2(.68,.32)))+
               exp(-length((wing-vec2(11.85,-12.45))*vec2(.60,.28)));
    float sunbeam=exp(-.55*abs(p.x+.84+.6*noise))*(1.-smoothstep(-8.,3.,p.y));
    vec3 gold=vec3(.39,.144,.045);
    outgoingLight+=(vec3(.093,.174,.29)*sunbeam+gold*fire*.96)*(.15+.46*grain+.32*marble)*(.49+1.9*relief);
    outgoingLight+=vec3(.065,.030,.008)*foil*(.89+.11*sin(uWind*1.22-r));
    outgoingLight+=vec3(.036,.057,.104)*steps*(.26+rim)*(.16+marble+grain*.46)*block*(1.-.81*grout);
    #include <output_fragment>
  `;

  SG.shrine={sky,foothills,skylight,crown,mist,petals,archTint,arcade,brazierGlow,pavement,reflections};
})();
