/* 街道。店面、拱橋和遠景各自一張圖集，近處另鋪濕石板。模型由 tools/street/build.js 產生。
 * 遊戲讀的 Street_v2.glb 光影已烘進貼圖（見 js/lit.js）；建築、人行道、路面、露台的材質只在 ?lit=0 與烘焙工具裡有作用，改了要重烘。
 * 平常與演出共用同一組 3D 座標。天空、燈暈、水晶閃光和橋下的薄霧在烘焙之後仍會動。 */
(function () {
  'use strict';
  const S = window.SG, T = THREE, street = S.street = {};
  let terrace;
  const lamps = [[-13,6,-12,64,21,0xcaffad],[13,6,-12,53,20,0xcaffad],
    [-12,5,-3,32,15,0xffad54],[12,5,-3,32,15,0xffad54],[0,4.3,9,23,13,0xff9a50]];

  // 全街共用同一條消光曲線。拱橋前就開始逐漸混色，街尾與天幕底色相接。
  const distanceFog=`
    const vec3 mist=vec3(.037,.116,.117);
    vec3 streetFog(vec3 c,vec3 p){
      float t=smoothstep(25.,84.,-p.z);
      // 沿街側的霧略濃，中間保留一線路面反光通往遠處。
      t+=t*(1.-t)*(.25*smoothstep(1.,10.,abs(p.x))-.12);
      float bank=smoothstep(0.,7.,p.y);
      float cover=t*(.64+.36*t-.22*bank);
      return mix(c,mist,cover);
    }
  `;
  const atlasLight=`
    vec3 toLight(vec3 col){
      vec3 c=min(col,vec3(.95)), b=.432951*c-.0245786, a=1.-.983729*c;
      return (b+sqrt(b*b+4.*a*(.238081*c+.000090537)))/(3.30*a);
    }
  `;

  // 天空在建築和地面後繪製。保留原始遠景與頂點明暗，定版後仍共用這個動態材質。
  function nightSky(mesh) {
    const map=mesh.material.map;
    map.wrapS=map.wrapT=T.ClampToEdgeWrapping;
    mesh.castShadow=mesh.receiveShadow=false;
    mesh.renderOrder=50;
    mesh.material=new T.ShaderMaterial({
      name:'StreetSky',side:T.DoubleSide,depthWrite:false,vertexColors:true,fog:true,
      uniforms:Object.assign(T.UniformsUtils.clone(T.UniformsLib.fog),{
        sky:{value:map}, wind:{value:S.assets.tex.noise}, time:S.lit.time
      }),
      vertexShader:`
        #include <fog_pars_vertex>
        varying vec2 st;
        varying float height,shade;
        void main(){
          st=uv;shade=color.r;height=position.y;
          vec4 mvPosition=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader:distanceFog+atlasLight+`
        #include <fog_pars_fragment>
        varying vec2 st;
        varying float height,shade;
        uniform sampler2D sky,wind;
        uniform float time;
        void main(){
          // 2:1 天空圖中的月心。保護月盤、城堡尖頂和天空圖接縫。
          vec2 q=(st-vec2(.6676,.4475))*vec2(2.,1.);
          float radius=length(q);
          float high=1.-smoothstep(.48,.612,st.y);
          float edge=min(min(st.x,1.-st.x),st.y);
          float openSky=high*smoothstep(.0,.09,edge);
          float mobility=openSky*smoothstep(.045,.155,radius);

          // 低空雲順風繞過月光，較高的雲絲用不同速度掠過，兩路交替取樣讓風向連續。
          vec2 gust=texture2D(wind,q*vec2(.75,1.14)+time*vec2(-.014,.003)).rg-.49;
          vec2 curl=vec2(-q.y,q.x)/(1.+5.*dot(q,q));
          vec2 velocity=vec2(.097,-.016)+.43*curl+gust*.054;
          vec2 drift=velocity*vec2(.5,1.)*mobility;
          float phase=fract(time/16.+.28*gust.x+.28*q.y+.5);
          float blend=.5+.5*cos(phase*6.2831853);
          vec2 at=st+gust*.015*mobility;
          vec3 a=texture2D(sky,at-drift*(phase-.5)).rgb;
          vec3 b=texture2D(sky,at-drift*(fract(phase+.5)-.5)).rgb;
          vec3 col=mix(a,b,blend);
          vec2 wisps=texture2D(wind,q*vec2(1.32,2.6)+curl*.71+gust*.19+time*vec2(-.026,.007)).rg;
          float veil=smoothstep(.34,.74,.7*wisps.x+.3*wisps.y);
          float moonlight=1./(1.+12.*dot(q,q));
          float rim=veil*(1.-veil)*smoothstep(.27,.69,wisps.y);
          col*=1.+openSky*(.54*gust.y-.35*veil);
          col+=vec3(.024,.080,.071)*moonlight*openSky*(veil+2.1*rim);
          vec3 light=toLight(col)*shade*vec3(.80,.82,.92);
          float bank=smoothstep(.035,.14,abs(st.x-.5));
          gl_FragColor=vec4(mix(mist,light,smoothstep(.0,3.8+7.6*bank,height)),1.);
          #include <fog_fragment>
        }
      `
    });
  }

  function masonry(map,shops) {
    map.anisotropy = 1;
    const m = new T.MeshBasicMaterial({name:shops?'HighStreet':'Exchange',map,vertexColors:true,side:T.DoubleSide});
    m.customProgramCacheKey = () => shops?'street-shops':'street-atlas';
    m.onBeforeCompile = function (sh) {
      sh.vertexShader='varying vec3 vStreet;\n'+sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvStreet=(modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader=distanceFog+atlasLight+'varying vec3 vStreet;\n'+sh.fragmentShader
        .replace('#include <map_fragment>', `
          // 只柔化背景材質，隨街道縱深選用更低一層的紋理。
          float soft=.34+.60*smoothstep(22.,55.,-vStreet.z);
          vec3 paint=texture2D(map,vUv,soft).rgb;
          diffuseColor.rgb=toLight(paint);
          ${shops?`
            // 月色下的灰泥和陶瓦收住高光，店內透出的燭光與瓦斯燈可保留暖色。
            float shop=1.-smoothstep(4.1,4.6,vStreet.y);
            float windowLight=smoothstep(.036,.25,paint.r-paint.b);
            float diffuse=.35+.22*shop;
            diffuseColor.rgb*=mix(diffuse,1.,windowLight*(.58+.42*shop))*vec3(.97,.96,1.);
            // 陶瓦和紅磚在冷色月光下仍可辨認。
            float clay=(1.-shop)*smoothstep(.018,.090,paint.r-paint.b);
            diffuseColor.rgb*=1.+clay*vec3(.52,.13,.02);
            diffuseColor.rgb+=vec3(.006,.011,.016);
            vec2 local=vec2(abs(vStreet.x),vStreet.y);
            vec2 nearLamp=vec2(min(abs(local.x-9.44),abs(local.x-18.42)),local.y-3.14);
            float bounce=exp(-.23*dot(nearLamp,nearLamp)-.50*abs(vStreet.z+20.34));
            diffuseColor.rgb+=bounce*(.045+diffuseColor.rgb)*vec3(.78,.94,.48);
          `:`
            float ember=smoothstep(.05,.41,paint.r-paint.b);
            diffuseColor.rgb*=mix(.31,.62,ember)*vec3(.78,.94,.99);
            float dial=1.-smoothstep(.8,1.,length(vStreet.xy-vec2(0.,10.62)));
            diffuseColor.rgb*=1.+1.25*dial;
            diffuseColor.rgb+=vec3(.002,.008,.009)*(1.-.75*dial);
            diffuseColor.rgb*=.52+.48*smoothstep(.05,1.26,vStreet.y);
          `}
        `)
        .replace('#include <output_fragment>',`
          float awning=smoothstep(0.,1.25,vStreet.y)*(1.-smoothstep(3.2,5.1,vStreet.y));
          float edge=smoothstep(10.,22.,abs(vStreet.x));
          float top=smoothstep(6.,14.,vStreet.y);
          outgoingLight*=vec3(.94,1.,1.02)*(.89+.23*awning-.14*edge-.23*top);
          outgoingLight=outgoingLight/(1.+.91*outgoingLight)+vec3(.002,.004,.006);
          outgoingLight=streetFog(outgoingLight,vStreet);
          #include <output_fragment>
        `);
    };
    return m;
  }

  function platform(m) {
    m.envMapIntensity=.65;
    m.customProgramCacheKey=()=> 'street-balcony';
    m.onBeforeCompile=sh=>{
      sh.uniforms.uGrain={value:S.assets.tex.tex_floor_col};
      sh.vertexShader='varying vec3 vDeck;\n'+sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvDeck=(modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader='varying vec3 vDeck;uniform sampler2D uGrain;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
        vec2 q=vDeck.xz+vec2(.46,.91)*vDeck.y;
        float patina=texture2D(uGrain,q*.62,1.25).r;
        float band=smoothstep(.003,.009,abs(vDeck.y-3.327));
        float f=vColor.r;
        vec3 stone=vec3(.082,.116,.115);
        vec3 gold=vec3(.64,.315,.074);
        vec3 bronze=mix(vec3(.11,.052,.024),gold,smoothstep(.145,.61,f));
        vec3 base=f>.92?mix(gold,vec3(.083,.113,.106),band):f>.29&&f<.36?stone:bronze;
        diffuseColor.rgb=base*(.58+1.28*patina);
        vec2 foot=vec2(abs(vDeck.x)-1.56,vDeck.z-8.96);
        float nearFire=exp(-5.*dot(foot,foot));
      `).replace('#include <metalnessmap_fragment>',
        'float metalnessFactor=vDeck.y>3.35 ? .59 : .18;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=.36+patina*.6;')
        .replace('#include <output_fragment>',`
          // 反光會烘成平常視角的樣子。主角身後的地面只有側拍看得到，月光的亮斑到那裡就收掉
          outgoingLight-=totalSpecular*.9*smoothstep(9.3,11.2,vDeck.z)*(1.-step(3.4,vDeck.y));
          outgoingLight+=nearFire*vec3(1.,.57,.15)*(.042+.18*smoothstep(3.3,3.65,vDeck.y));
          #include <output_fragment>
        `);
    };
  }

  // 依位置改變鋪法，保留同一套石質與路燈光色。vCourse.x 沿街，y 是距離路緣的公尺數。
  function footway(){
    const m=new T.MeshBasicMaterial({name:'Footway',vertexColors:true,side:T.DoubleSide});
    m.customProgramCacheKey=()=> 'street-flags';
    m.onBeforeCompile=sh=>{
      sh.uniforms.uFlags={value:S.assets.tex.tex_floor_col};
      sh.uniforms.uFlakes={value:S.assets.tex.tex_floor_nrm};
      const vary='varying vec3 vStone; varying vec2 vCourse;\n';
      sh.vertexShader=vary+sh.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vStone=(modelMatrix*vec4(transformed,1.)).xyz;
        vCourse=uv;
      `);
      sh.fragmentShader=distanceFog+vary+`
        uniform sampler2D uFlags,uFlakes;
        float lot(vec2 p){
          vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
          a+=dot(a,a.yzx+33.33);
          return fract((a.x+a.y)*a.z);
        }
      `+sh.fragmentShader.replace('#include <color_fragment>',`
        float zone=vColor.r;
        vec2 p=vec2(abs(vStone.x),vStone.z);
        float aa=clamp(.28*max(length(fwidth(vStone.xz)),.02),.008,.15);
        vec2 grain=texture2D(uFlakes,vStone.xz*.19,.55).rg-.5;
        vec2 q=vCourse+grain*.07;
        float grit=texture2D(uFlags,vStone.xz*.22+grain*.027,.6).r;
        vec3 chalk=vec3(.117,.128,.136);
        vec3 slate=vec3(.053,.072,.084);
        vec3 stone=chalk;
        float contrast=.52;
        vec2 cell,grid;
        if(zone<.56){
          // 長條路緣，立面有濕痕，倒角單獨接光。
          cell=vec2(1.65,5.);
          grid=vec2(q.x/1.65,.5);
          stone=chalk*(zone<.25?.48+.26*smoothstep(0.,.14,vStone.y):zone<.4?1.6:1.09);
        }else if(zone<.8){
          // 兩列深灰小方石。橫縫錯開，收住較淺的主步道。
          cell=vec2(.39,.21);
          grid=(q-vec2(0.,.408))/cell;
          grid.x+=.5*floor(grid.y);
          stone=slate*.85;
        }else{
          vec2 turn=vec2(12.85-p.x,p.y+23.5);
          float r=length(turn);
          if(min(turn.x,turn.y)>.0&&r<3.29){
            // 街角的四分之一圓扇形拼石，外圈增加石塊數。
            float band=floor(r/.47);
            float count=2.+floor(band*1.35);
            cell=vec2(max(.16,r*1.5708/count),.47);
            grid=vec2(atan(turn.y,turn.x)*.63662*count,r/.47);
            stone=mix(chalk,slate,band==6.||band==1.?.88:.18);
          }else if(p.y<-34.8&&p.y>-45.2){
            // 廊橋下用短而略深的石塊，留出穿過墩腳的步行帶。
            cell=vec2(.66,.43);
            grid=q/cell;
            grid.x+=.5*mod(floor(grid.y),2.);
            stone=mix(slate,chalk,.34);
          }else{
            // 直街石板橫鋪，商店前順著牆面錯縫。每行寬度、收口位置各自變化。
            bool lane=p.y<-23.5&&p.x<13.;
            vec2 floorUV=lane?vec2(p.x-8.5,-p.y-23.5):vec2(vStone.x,-p.y-19.3);
            floorUV+=grain*.12;
            float course=lane?1.05:.84;
            float row=floor(floorUV.y/course);
            float w=1.15+.86*lot(vec2(row,sign(vStone.x)));
            cell=vec2(w,course);
            grid=floorUV/cell+vec2(lot(vec2(31.,row)),0.);
            stone=mix(chalk,vec3(.144,.118,.098),.4*lot(vec2(row,6.)));
            contrast=.64;
          }
        }
        vec2 margin=(.5-abs(fract(grid)-.5))*cell;
        float edge=min(margin.x,margin.y);
        float seed=lot(floor(grid)+vec2(7.,zone));
        float nick=clamp((.095-grit)*.21,-.01,.019);
        float gap=1.-smoothstep(.022-aa,.022+aa,edge+nick);
        float lip=1.-smoothstep(.067-aa,.067+aa,edge+nick);
        float block=1.+.26*(seed-.5)+2.32*clamp(grit-.105,-.09,.13)+.65*grain.y;
        float crisp=1.-smoothstep(.064,.16,aa);
        stone*=block*(1.+crisp*(.28*lip-(contrast+.28)*gap));
        // 店檐、橋下陰影及燈座的接觸暗部。
        vec2 foot=vec2(min(abs(p.x-9.44),abs(p.x-18.42)),p.y+20.34);
        float d2=min(dot(foot,foot),dot(p-vec2(9.44,-30.55),p-vec2(9.44,-30.55)));
        float glow=1./(1.+.49*d2);
        float awning=1.-smoothstep(2.2,4.28,vCourse.y);
        float under=smoothstep(-45.5,-41.8,p.y)*(1.-smoothstep(-38.,-35.,p.y));
        float side=1.-smoothstep(22.,34.,-p.y);
        vec3 light=vec3(.42,.52,.65)*(.63+.37*side)+glow*vec3(.80,.78,.38);
        light+=vec3(.45,.20,.062)*side*smoothstep(1.,3.7,vCourse.y);
        light*=.46+.54*awning;
        light*=1.-.42*under;
        light*=.30+.70*smoothstep(.01,.18,d2);
        diffuseColor.rgb=streetFog(stone*light,vStone);
      `);
    };
    return m;
  }

  // 大塊石板保留接縫與圓角，潮濕感由寬幅的光影呈現。怪物和影子仍由原本的渲染流程處理。
  function paving(m) {
    m.envMapIntensity=.08;
    m.roughness=.81;
    m.customProgramCacheKey=()=> 'street-pavers';
    m.onBeforeCompile=function(sh) {
      sh.uniforms.uRain={value:S.assets.tex.noise};
      sh.uniforms.uStone={value:S.assets.tex.tex_floor_col};
      sh.uniforms.uRelief={value:S.assets.tex.tex_floor_nrm};
      sh.vertexShader='varying vec3 vRoad;\n'+sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvRoad=(modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader=distanceFog+`
        varying vec3 vRoad;
        uniform sampler2D uRain,uStone,uRelief;
        float reflection(float delta,float width){
          float r=delta/width;
          return 1./(1.+r*r);
        }
        float blockSeed(vec2 p) {
          vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);
          return fract((a.x+a.y)*a.z);
        }
      `+sh.fragmentShader.replace('#include <map_fragment>',`
        vec2 p=vRoad.xz;
        float d=max(3.,15.8-p.y);
        float angle=p.x/d;
        // 粗細兩組濕度與磨損，讓石面起伏在反光處可見，遠處抑制細紋。
        vec2 wet=texture2D(uRain,p*vec2(.046,.035),1.25).rg-.49;
        vec2 ripple=texture2D(uRain,p*vec2(.098,.18),1.6).rg-.49;
        float soft=smoothstep(14.,44.,d);
        vec2 grain=texture2D(uRelief,p*.22,.9+soft).rg-.5;
        vec2 tex=p+wet*.091+ripple*.044+grain*.14;
        // 由廣場轉入街巷後改用小塊拱形鋪石，近處保留大面積石板給怪物與投影。
        float lane=step(p.y,-19.3);
        float span=abs(fract(tex.x/4.25+.5)-.5)*2.;
        float arch=1.-span*span;
        float course=mix(1.34,.69,lane);
        float along=mix(tex.y,tex.y+19.3+arch*.7,lane);
        float row=floor(along/course);
        float w=(1.83+.88*blockSeed(vec2(row,11.)))*mix(1.,.46,lane);
        vec2 brick=vec2(tex.x/w+.5*mod(row,2.)+.28*blockSeed(vec2(row,51.)),along/course);
        float stone=blockSeed(floor(brick))-.5;
        vec2 edge=(abs(fract(brick)-.5)-.5)*vec2(w,course);
        float dist=-(min(max(edge.x,edge.y)+.055,0.)+length(max(edge+.055,0.))-.055);
        float aa=clamp(.43*length(fwidth(p)),.006,.14);
        float detail=1.-smoothstep(25.,63.,d);
        float seam=(1.-smoothstep(.009-aa,.009+aa,dist))*detail;
        float bevel=(1.-smoothstep(.01,.065+aa,dist))*detail;
        vec2 slope=sign(fract(brick)-.5)*smoothstep(vec2(-.054-aa),vec2(-.005),edge);
        float rim=max(0.,.22-dot(slope,vec2(.49,.85)))*bevel*(1.-seam);
        float mineral=texture2D(uStone,p*.129+grain*.009,1.20+soft).r;
        float vein=clamp(mineral-.105,-.1,.095);
        float patina=1.+.232*stone*(.32+.68*detail)+.23*wet.x+.14*ripple.y+1.65*vein;
        float wear=patina*(1.-.38*seam-.175*bevel)+.41*rim;
        // 路口收邊石與兩側深色淺溝，倒角和水痕都跟著同一條路緣。
        vec2 kerb=vec2(8.50-abs(p.x),p.y+19.30);
        float curb=length(max(kerb,vec2(0.)));
        float channel=1.-smoothstep(.32-aa,.32+aa,curb);
        float joint=abs(kerb.y);
        float edging=1.-smoothstep(.18-aa,.18+aa,joint);
        float crossJoint=fract(mix(p.x,p.y,step(kerb.y,kerb.x)*channel)/.62);
        float gap=1.-smoothstep(.015,.075+aa,min(crossJoint,1.-crossJoint));
        wear=mix(wear,(.94+.05*stone-.22*gap)*(.97-.26*channel),max(channel,edging)*detail);
        diffuseColor.rgb=vec3(.154,.183,.193)*wear;
      `).replace('#include <normal_fragment_maps>',`
        vec2 rough=grain*1.14+ripple*.088+slope*.20*detail*(1.-seam);
        normal=normalize(normal+mat3(viewMatrix)*vec3(rough.x,0.,rough.y));
      `).replace('#include <output_fragment>',`
        // 屋簷的柔影落在兩側，橋下的月光逐漸展開到怪物活動區。
        float road=abs(angle+.022+wet.g*.08);
        float shade=smoothstep(.21,.75,road);
        float play=(1.-shade)*smoothstep(7.,15.,d)*(1.-smoothstep(29.,51.,d));
        float bridge=1.-.19*smoothstep(36.,55.,d);
        // 正面、巷側都和實際路緣一致，橋下不另外改變路幅。
        float contact=1.-.72*smoothstep(0.,2.95,curb)-.28*smoothstep(0.,.42,curb);
        float pool=.293+.261*play-.128*shade;
        float wash=smoothstep(.02,.65,road)*smoothstep(21.,35.,d);
        outgoingLight*=pool*bridge;
        // 暖窗和壁燈只在街旁留下散開的光帶，中心留給角色與投影。
        float h=abs(angle+.053*wet.g+.056*ripple.x+.20*rough.x+.012*stone);
        float gloss=max(.08,.76+.63*wet.r+.58*ripple.y+.22*stone*detail+1.12*rough.y+1.05*vein)*(1.-.62*seam-.32*bevel);
        // 燈柱與櫥窗投影依玩家到店面的距離定位，兩側的店窗稍微錯開。
        float lamp=reflection(h-.261,.032)*.076+reflection(h-.510,.032)*.095;
        float shop=reflection(h-mix(.433,.426,smoothstep(-.24,.24,angle)),.046)*.140;
        float moon=reflection(h,.085)*(.014+.165*smoothstep(20.,51.,d));
        float fall=(.35+.65*smoothstep(13.,28.,d))*(1.-smoothstep(37.,66.,d));
        vec3 side=vec3(.55,.97,.56)*lamp+vec3(1.,.49,.15)*shop;
        // 橋洞內的燈光較淡，光帶越靠近玩家越散，逐漸沉入露台陰影。
        float alley=reflection(h-.218,.025)*smoothstep(21.,41.,d);
        outgoingLight+=gloss*alley*vec3(.044,.025,.011)*smoothstep(26.,46.,d);
        outgoingLight+=gloss*(side*fall+vec3(.21,.87,.79)*moon+vec3(.021,.050,.033)*alley);
        outgoingLight+=vec3(.006,.009,.010)*wear*(.55+play)+vec3(.014,.029,.025)*wash;
        outgoingLight*=.78+.22*smoothstep(8.,17.,d);
        outgoingLight*=1.-.58*contact;
        outgoingLight=streetFog(outgoingLight,vRoad);
        #include <output_fragment>
      `);
    };
  }

  // 同一批小面片承載燈光、兩枚水晶和拱門深處的流霧，無需再加動態光源。
  function air(root) {
    const p=[],uv=[],info=[],idx=[];
    function panel(x,y,z,w,h,kind,phase){
      const i=p.length/3;
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        p.push(x+a*w,y+b*h,z);uv.push(a,b);info.push(kind,phase);
      }
      idx.push(i,i+1,i+2,i,i+2,i+3);
    }
    // 與商鋪立面同一組錨點，鏡頭改變時燈光仍跟著燈罩
    for(const sign of [-1,1]){
      for(const x of [9.44,18.42])panel(sign*x,3.14,-19.93,1.12,1.15,1,x);
      panel(sign*9.44,3.14,-30.14,1.12,1.15,1,1);
      for(const [i,z] of [-35,-46.6,-55.8,-65.1,-74.1].entries())
        panel(sign*12.04,3.23,z+.42,1.07,1.23,1,i+1);
    }
    // 天秤與渾天儀的黃銅邊緣掠過一點魔光。
    panel(-16.9,1.89,-22.94,.42,.42,2,1.4);
    panel(16.65,2.19,-22.94,.44,.44,2,3.7);
    for(const s of [-1,1])panel(s*11.69,5.36,-37.68,1.24,1.24,1,9);
    panel(0,10.62,-37.47,1.2,1.2,3,0);
    // 霧帶下緣落在石板上方，四周透明，避免深度裁切在路面畫出橫線。
    panel(0,1.85,-51,12,1.84,0,.31);
    panel(0,2.32,-66,10,2.31,0,1.76);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('signal',new T.Float32BufferAttribute(info,2));
    g.setIndex(idx);
    const mat=new T.ShaderMaterial({
      uniforms:{time:S.lit.time,cloud:{value:S.assets.tex.noise}},
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`
        attribute vec2 signal; varying vec2 at,sig;
        void main(){ at=uv;sig=signal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
      `,
      fragmentShader:`
        varying vec2 at,sig;uniform float time;uniform sampler2D cloud;
        void main(){
          float f=sin(time*1.55+sig.y);
          float d=max(0.,1.-length(at));vec3 col;
          if(sig.x<.5){
            vec2 uv=at*vec2(.74,.31)+vec2(sig.y-time*.017,time*.003);
            vec2 n=texture2D(cloud,uv).rg;
            float eddy=smoothstep(.19,.78,n.r*.68+n.g*.32);
            float height=at.y+.18+(n.y-.5)*.58;
            float alpha=(1.-smoothstep(.24,1.,abs(at.x)))*(1.-smoothstep(.1,.84,abs(height)));
            col=vec3(.008,.022,.021)*eddy*alpha*smoothstep(-1.,-.52,at.y);
          }else if(sig.x<1.5){
            float strength=1.-.87*smoothstep(1.,5.,sig.y)*(1.-step(6.,sig.y));
            vec3 hue=mix(vec3(.105,.131,.070),vec3(.112,.067,.024),1.-step(.01,abs(sig.y-9.)));
            col=hue*d*d*(1.+.046*f)*strength;
          }else if(sig.x<2.5){
            float ray=exp(-45.*abs(at.x*0.91+at.y*.42));
            col=vec3(.025,.14,.073)*(.47*f+.62)*d*d*(.42+ray);
          }else{
            col=vec3(.104,.062,.023)*exp(-8.*length(at-.53*vec2(cos(time*.59),sin(time*.59))));
          }
          gl_FragColor=vec4(col,1.);
        }
      `});
    const veil=new T.Mesh(g,mat);veil.name='StreetLanterns';veil.renderOrder=3;
    root.add(veil);veil.updateMatrixWorld(true);
  }

  street.build=function(scene){
    let root;
    if(S.lit.on){
      root=new T.Group();
      const baked=S.lit.build('street',root);
      terrace=baked.show;
      const sky=baked.model.getObjectByName('Horizon');
      root.add(sky);
      nightSky(sky);
    }else{
      root=S.assets.models.street.scene;
      const balcony=root.getObjectByName('Balcony');
      for(const o of root.children){
        if(o===balcony){
          const m=o.material;
          platform(m);
          o.receiveShadow=true;
        }else if(o.name==='Horizon'){
          nightSky(o);
        }else if(o.name==='Footway'){
          o.material=footway();
        }else if(o.name==='Pavement'){
          o.receiveShadow=true;
          o.renderOrder=10;
          paving(o.material);
        }else{
          o.material=masonry(o.material.map,o.name==='Arcade');
        }
      }
      terrace=S.perf.mergeStatic(root,balcony)||(on=>{balcony.visible=on;});
    }
    root.name='street';
    air(root);
    scene.add(root);
    return root;
  };
  street.light=function(e,scene,sky){
    e.moon.position.set(7,28,-33);
    e.moon.color.setHex(0xb3e4dc);e.moon.intensity=1.32;
    e.hemi.color.setHex(0x89b1bd);e.hemi.groundColor.setHex(0x84715c);
    e.hemi.intensity=.78;
    // 夜景中的暖補光只隨本場景啟用，幫暗色怪物從冷色路面分離。
    e.bakeLamps(lamps,[0xffe3c7,.91],{key:[1,.96,.92,1.46],amb:[.82,.92,1,.66]});
    scene.environment=sky;scene.background.setHex(0x102929);
    scene.fog.color.setRGB(.031,.098,.094);scene.fog.density=.0061;
  };
  street.update=function(t){
    terrace(!(S.cam.shot.w>.02&&S.cam.position.z<S.CFG.wizard.z+2.6)||!!(S.shows&&S.shows.wiz));
    for(const x of [-1.56,1.56]){
      S.env.flame(x,3.62,8.96,.53,.78,x,.62,.15);          // 坐在盆底（盆底高 3.55）
      S.env.flame(x+.04,3.63,8.95,.38,.53,x*.67,.6,.15);
    }
  };
})();
