/* 皇家魔法圖書館。室內結構、書本及窗外景片皆在 RoyalLibrary_v3.glb（光影已烘進貼圖，見 js/lit.js；以下的材質與燈光只在 ?lit=0 與烘焙工具裡有作用），三張薄頁共用 pack_library.js 的手稿圖集。
 * 只用原有的五盞燈。
 * 地板是緞面拋光的淺色大理石。光影與光澤在載入時烘成一張小貼圖（library.bake，由 main.js 呼叫一次），之後每幀只查一次圖：
 *   光澤 = 從地板下方的鏡像鏡頭畫一次房間，暈開、上下拉長，再投影回地面。只看得到柔和的光，看不出倒影的形狀（清楚的鏡面倒影使用者不喜歡）。
 *   明暗 = 陽光、窗光、牆腳與石階旁的遮蔽、前景與兩側的壓暗。
 *   會動的只有怪物的影子與法術光，那兩樣照常即時算。
 * 後窗當成一片面光源（windowLight），另外有一大片柔邊的陽光（sunPool）落在石階與地板中段；都不畫窗櫺的條紋。
 * 木作、黃銅、石材、書背的環境反射用圖書館自己的（roomLight），不借古堡的夜空。 */
(function(){
  'use strict';
  const T=THREE,S=window.SG,library=S.library={},time={value:0};
  // 吊燈與燭火的光：烘進光格，不是真的燈（env.bakeLamps）。
  const lamps=[[-17,8.68,-15.3,41,25],[17,8.68,-15.3,41,25],[-9.2,8,-25.2,26,16],[9.2,8,-25.2,24,16],[0,7.32,-24.3,9,14,0xff8a3a]];
  const tex={}, floorLight={uBaked:{value:null}};
  let tome,showTerrace,terrace,pave,vista,skylight,ambience,flutter,trims;
  const sunlight=`
    // 後窗是一片面光源：朝著窗、離得近的面才亮，沒有硬邊也沒有窗櫺條紋。
    float windowLight(vec3 p,vec3 n){
      vec3 v=vec3(clamp(p.x,-4.2,4.2),9.2,-33.6)-p;
      float d2=dot(v,v);
      v*=inversesqrt(d2);
      return max(dot(n,v)*.88+.12,0.)*max(-v.z,0.)*96./(3.14*d2+190.);
    }
    // 斜射進來的陽光：後窗的拱形沿著光的方向投下來，邊緣暈開兩公尺，前景留在暗處。
    float sunPool(vec3 p){
      vec2 q=vec2(p.x+.09*(p.z+34.3),p.y+.37*(p.z+34.3));
      float arch=length(vec2(q.x,max(q.y-8.6,0.)));
      return (1.-smoothstep(3.4,10.4,arch))*smoothstep(1.2,6.4,q.y);
    }
  `;
  const common=`
    varying vec3 posL; varying vec2 texL;
    uniform sampler2D uStone,uWood,uNoise;
    ${sunlight}
    vec3 toWorld(vec3 n){ return normalize((vec4(n,0.)*viewMatrix).xyz); }
    // 貼圖除以自己的平均色：只取紋路，底色由頂點色決定。
    vec3 veins(sampler2D t,vec2 uv,vec3 mean,float hue){
      vec3 c=texture2D(t,uv).rgb/mean;
      return mix(vec3(dot(c,vec3(.3,.55,.15))),c,hue);
    }
  `;
  /* 每種表面填四段 GLSL：paint 底色、rough 粗糙度與金屬度、relief 法線、finish 最後的光。
   * finish 之前已經備好 direct（直接光）、ambient（間接光）、N（世界座標的法線）。 */
  function surface(mat,kind,o){
    mat.customProgramCacheKey=()=>'royal-library-'+kind;
    mat.onBeforeCompile=s=>{
      s.uniforms.uStone={value:tex.marble};
      s.uniforms.uWood={value:tex.wood};
      s.uniforms.uNoise={value:S.assets.tex.noise};
      Object.assign(s.uniforms,o.uniforms);
      s.vertexShader='varying vec3 posL; varying vec2 texL;\n'+(o.vertexHead||'')+s.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n'+(o.bend||'')).replace('#include <begin_vertex>',`
        #include <begin_vertex>
        posL=(modelMatrix*vec4(position,1.)).xyz;texL=uv;
        ${o.vertex||''}
      `);
      s.fragmentShader=common+(o.head||'')+s.fragmentShader
        .replace('void main() {',(o.tail||'')+'void main() {')
        .replace('#include <map_fragment>','#include <map_fragment>\n'+o.paint)
        .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+o.rough)
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+(o.relief||''))
        // 點光源（吊燈、火盆、法術）先算、平行光（窗外的太陽）後算；中間記一次，gloss 就只有點光源的反光。
        .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 )','vec3 gloss=reflectedLight.directSpecular;\n#if ( NUM_DIR_LIGHTS > 0 )'))
        .replace('#include <lights_fragment_maps>',o.reflection||'#include <lights_fragment_maps>')
        .replace('#include <output_fragment>',`
          vec3 N=toWorld(normal);
          vec3 direct=reflectedLight.directDiffuse+reflectedLight.directSpecular;
          vec3 ambient=reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular;
          ${o.finish}
          #include <output_fragment>`);
    };
  }
  /* 地板。三公尺見方的奶油色大理石，帶蜜色的雲紋，每一塊的紋路方向、深淺不同；兩側是墨綠大理石飾帶，鑲黃銅邊。 */
  function pavement(mat){
    mat.map=null;mat.envMapIntensity=0;
    surface(mat,'paving',{
      uniforms:floorLight,
      head:'uniform sampler2D uBaked;\n',
      /* 怪物腳下的影子：室內是大片窗光，邊緣要柔。緊鄰的 5×5 格一起平均，邊緣是一段連續的漸層。
       * 不要改成分散的幾個取樣點：點跟點之間有空隙，影子會多出淡淡的複本，看起來像兩層。 */
      tail:`
        float softShadow(){
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow l=directionalLightShadows[0];
          vec3 c=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
          if(any(greaterThan(abs(c-.5),vec3(.498))))return 1.;
          vec2 g=c.xy*l.shadowMapSize-2.,f=fract(g);
          ivec2 b=ivec2(floor(g));
          float lit=0.;
          for(int y=0;y<5;y++)for(int x=0;x<5;x++){
            float w=(x==0 ? 1.-f.x : x==4 ? f.x : 1.)*(y==0 ? 1.-f.y : y==4 ? f.y : 1.);
            lit+=w*step(c.z+l.shadowBias,unpackRGBAToDepth(texelFetch(directionalShadowMap[0],b+ivec2(x,y),0)));
          }
          return lit/16.;
        #else
          return 1.;
        #endif
        }
      `,
      paint:`
        vec2 p=posL.xz;
        float x=abs(p.x);
        vec2 slab=p/3.+vec2(.5,.1),cell=floor(slab),f=fract(slab)-.5;
        vec2 seed=fract(sin(vec2(dot(cell,vec2(41.3,289.1)),dot(cell,vec2(113.7,71.9))))*43758.5453);
        // 每塊石板各轉 0／90／180／270 度，紋路在接縫處斷開，才像一塊一塊拼起來的。
        float quarter=floor(seed.x*4.);
        mat2 turn=quarter<1. ? mat2(1.,0.,0.,1.) : quarter<2. ? mat2(0.,1.,-1.,0.) : quarter<3. ? mat2(-1.,0.,0.,-1.) : mat2(0.,-1.,1.,0.);
        vec3 stone=textureGrad(uStone,turn*f*.46+seed*7.,turn*dFdx(p)*.153,turn*dFdy(p)*.153).rgb;
        // 接縫只有幾公釐：遠處不到一個像素時照覆蓋的比例變淡，鏡頭晃動不會閃。
        vec2 px=fwidth(slab),gap=max(px,vec2(.0022));
        vec2 line=(1.-smoothstep(vec2(0.),gap,.5-abs(f)))*min(vec2(1.),vec2(.0034)/gap);
        float joint=max(line.x,line.y);
        float band=smoothstep(9.62,9.62+fwidth(x),x)*(1.-smoothstep(10.52-fwidth(x),10.52,x));
        float rail=min(abs(x-9.62),abs(x-10.52));
        float trim=1.-smoothstep(.056,.058+fwidth(x),rail);
        float vein=clamp(1.-dot(stone,vec3(.3,.55,.15))/.56,0.,1.);
        // 蜜色雲紋：順著斜向流動的大塊暖色，邊緣沿著石紋散開。
        vec2 flow=mat2(.8,.6,-.6,.8)*p;
        float honey=texture2D(uNoise,flow*vec2(.021,.052)+.31).r+.35*(texture2D(uNoise,flow*vec2(.09,.17)).g-.5)+.10*(seed.x-.5);
        honey=smoothstep(.47,.66,honey+.22*vein);
        vec3 marble=mix(vec3(.63,.545,.435),stone,.72)*vec3(.74,.73,.73)*(.92+.16*seed.y);
        marble=mix(marble,marble*vec3(.90,.645,.36),honey*.78);
        vec3 verde=mix(vec3(.014,.040,.031),vec3(.20,.27,.21),smoothstep(.10,.75,vein));
        marble=mix(marble,verde,band)*(1.-.42*joint);
        diffuseColor.rgb=mix(marble,vec3(.72,.44,.16),trim);
      `,
      rough:`
        float wear=texture2D(uNoise,p*.083).r;
        roughnessFactor=mix(.30+.10*wear,.36,trim);
        metalnessFactor=0.;
      `,
      reflection:'material.specularColor=vec3(.05);',
      finish:`
        // 烘好的光影：rgb = 光澤，a = 明暗。亮處是暖的陽光，暗處偏中性。
        vec4 baked=texture2D(uBaked,(p-vec2(-24.,-22.))/vec2(48.,32.));
        float lit=softShadow();
        vec3 tint=mix(vec3(.88,.87,.91),vec3(1.,.89,.72),smoothstep(.20,1.0,baked.a));
        vec3 body=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)*tint*baked.a*mix(.46,1.,lit);
        vec3 glaze=baked.rgb*(.84+.32*wear)*(1.-.45*joint)*mix(vec3(1.),vec3(1.5,1.05,.55),trim)*mix(.55,1.,lit);
        outgoingLight=body+glaze+min(gloss*.55,vec3(.9));
      `
    });
  }

  /* 飾條表（tools/library/bands.js，寫在模型的 Joinery 材質裡）→ 一張小貼圖：一列一組、一格一條，rgb = 顏色，a = 到幾公尺為止 ＋ 64 ×（0 木、1 石、2 黃銅） */
  function trimTable(sets){
    const data=new Float32Array(8*sets.length*4);
    sets.forEach((set,j)=>{for(let i=0;i<8;i++){const [r,g,b,kind,to]=set[Math.min(i,set.length-1)];data.set([r,g,b,to+64*kind],(j*8+i)*4);}});
    const t=new T.DataTexture(data,8,sets.length,T.RGBAFormat,T.FloatType);
    t.needsUpdate=true;
    return t;
  }
  function interior(mat,name){
    mat.map=null;
    mat.envMapIntensity=1;
    surface(mat,'interior',{
      uniforms:{uTrim:{value:trims}},
      // 線條（離中線 a～b 公尺）蓋住這個像素的比例。遠處線條不到一個像素時是變淡，不是斷掉。
      head:'uniform highp sampler2D uTrim;\nfloat cover(float s,float a,float b,float w){ return clamp((min(s+w*.5,b)-max(s-w*.5,a))/w,0.,1.); }\n',
      paint:`
        float trim=step(100.,texL.x);                         // 飾條：一片面上畫好幾條不同的木頭、石材、黃銅（tools/library/bands.js）
        float post=step(50.,texL.x)*(1.-trim);                // 後牆立柱的正面，線板與嵌線用畫的（tools/library/room.js 的 post）
        float brass=step(30.,texL.x)*(1.-post)*(1.-trim),stone=step(10.,texL.x)*(1.-step(30.,texL.x));
        vec2 t=mix(texL-vec2(20.*stone+40.*brass,0.),vec2(texL.y,(texL.x-60.)*.1),post);
        float thick=fwidth(texL.y)+1e-5;
        vec3 stain=vec3(1.);                                   // 飾條的顏色。一般的面由頂點色決定，之後才乘
        if(trim>.5){
          int set=int(texL.x*.01)-1;
          vec4 sum=vec4(0.);
          float from=-99.;
          for(int i=0;i<8;i++){
            vec4 e=texelFetch(uTrim,ivec2(i,set),0);
            float kind=floor(e.a/64.),to=e.a-64.*kind,part=cover(texL.y,from,to>59. ? 99. : to,thick);
            sum+=vec4(e.rgb,1.)*part;stone+=part*step(.5,kind)*step(kind,1.5);brass+=part*step(1.5,kind);
            if(to>59.)break;
            from=to;
          }
          stain=sum.rgb/max(sum.a,.001);
          t=vec2(mod(texL.x,100.)-50.,texL.y)*.1;
        }
        float tarnish=texture2D(uNoise,t*3.1).r;
        vec3 board=veins(uWood,t*vec2(4.6,8.4),vec3(.139,.041,.0086),.45);
        vec3 block=veins(uStone,t*3.1,vec3(.638,.552,.440),.85);
        vec3 metal=pow(diffuseColor.rgb,vec3(.86));
        metal=mix(metal,metal.r*vec3(1.,.67,.32),.8)*(.78+.44*tarnish);
        diffuseColor.rgb*=mix(pow(board,vec3(1.2))*.80,pow(block,vec3(1.35))*vec3(.86,.80,.72),stone);
        diffuseColor.rgb=mix(diffuseColor.rgb,metal,brass)*stain;
        float across=fwidth(texL.x)+1e-5;
        if(post>.5){
          float s=abs(texL.x-60.),slim=step(61.,texL.x);
          // 寬柱：中間亮木板、兩條黃銅嵌線、外側深色邊；窄柱只有正中一條黃銅。
          vec3 wood=mix(vec3(1.),vec3(1.80,1.81,1.23),cover(s,-1.,.29,across))
            *mix(vec3(1.),vec3(.37,.44,.43),cover(s,.46,1.,across))
            *(1.-.55*cover(s,.283,.312,across)-.45*cover(s,.442,.47,across));
          float line=mix(cover(s,.345,.395,across),cover(abs(texL.x-62.),-1.,.023,across),slim);
          diffuseColor.rgb=mix(diffuseColor.rgb*mix(wood,vec3(1.),slim),vec3(.241,.152,.073)*(.78+.44*tarnish),line);
          brass=line;
        }
        float relief=board.g*.55*(1.-stone)*(1.-brass);
      `,
      rough:`
        // 木頭上了漆：紋路深的地方吃漆、比較霧。石階是拋光過的，踩久了略有磨痕。
        float wear=texture2D(uNoise,t*1.7).g;
        roughnessFactor=mix(clamp(.72-.26*board.g,.36,.66),.24+.20*wear,stone);
        roughnessFactor=mix(roughnessFactor,.34+.24*tarnish,brass);
        metalnessFactor=brass;
      `,
      // 斜到只剩一條邊的踏面、層板，菲涅耳反射會衝到全白，變成一段一段的白線；上限壓低。
      reflection:`
        material.specularF90=mix(.30,1.,brass);
        #include <lights_fragment_maps>
      `,
      relief:`
        normal=normalize(normal-vec3(clamp(vec2(dFdx(relief),dFdy(relief))*.30,-.08,.08),0.));
      `,
      finish:`
        vec3 h=vec3(abs(posL.x),posL.yz);
        // 遮蔽：牆腳、書台四周、迴廊底下、靠近天花板與後牆的角落。
        float podium=length(max(vec2(h.x-3.72,abs(h.z+28.)-2.10),0.));
        float ao=(.58+.42*smoothstep(0.,1.3,h.y))
          *(1.-.52*(1.-smoothstep(.02,.80,podium))*(1.-smoothstep(2.46,2.67,h.y)))
          *(1.-.46*smoothstep(19.4,21.6,h.x)*smoothstep(8.2,6.4,h.y))
          *(1.-.60*smoothstep(11.5,19.,h.y))
          *(.62+.38*smoothstep(-34.4,-31.6,h.z));
        float sun=windowLight(posL,N);
        sun/=1.+5.*sun;                                      // 窗前的平台、踏面不要曝成一片白
        vec3 gold=vec3(1.,.77,.50);
        outgoingLight=(reflectedLight.directDiffuse+min(gloss*.45+(reflectedLight.directSpecular-gloss)*.10,vec3(.30)))*mix(1.,ao,.35)+ambient*ao;
        outgoingLight+=diffuseColor.rgb*gold*sun*mix(5.,2.2,brass)*ao;
        outgoingLight+=diffuseColor.rgb*vec3(1.,.79,.53)*sunPool(posL)*max(N.y*.42+max(-N.z,0.)*.5,0.)*step(h.x,20.)*(1.-brass);
        // 兩側吊燈往下照的光暈。
        float lamp=exp(-length((h-vec3(17.,8.1,-15.3))*vec3(.34,.30,.34)));
        outgoingLight+=diffuseColor.rgb*vec3(1.,.60,.26)*lamp*1.7;
        // 窗邊的輪廓：斜著看過去，漆面與石面都映著窗光。
        float rim=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),4.);
        outgoingLight+=gold*rim*max(-N.z*.6+.4,0.)*.16*ao*smoothstep(30.,8.,h.x+.5*(h.z+34.));
      `
    });
  }
  /* 吊燈。古銅殼與拋光黃銅飾圈是真的金屬反射（房間的環境光＋吊燈自己從下面照上來的光），不吃牆面那圈橘色光暈，不然像橘色塑膠。
   * 玻璃燈泡中間亮、邊緣轉暖；燈罩內側離燈泡越遠越暗，不是整片死白。 */
  const lampBake={value:0};                                 // 烘地板光影時改成均勻的亮面，地板上的柔光才夠長
  function lantern(mat){
    mat.map=null;mat.envMapIntensity=1;
    surface(mat,'lamp',{
      uniforms:{uFlat:lampBake},
      head:'uniform float uFlat;\n',
      paint:`
        float glass=step(5.,texL.x),inner=step(15.,texL.x),turn=fract(texL.x),tall=texL.y;
        // 飾圈的頂點色比較亮，用它分辨拋光黃銅與古銅。
        float brass=step(.35,vColor.r);
        vec2 patch0=vec2(turn*9.,tall*1.3);
        float worn=texture2D(uNoise,patch0*.31).r,speck=texture2D(uNoise,patch0*vec2(1.1,1.7)+.37).g;
        // 飾圈交界的凹處積著氧化層；凸出的地方磨亮。
        float groove=exp(-abs(tall-.49)*26.)+exp(-abs(tall-.64)*20.)+exp(-abs(tall-1.20)*22.)+exp(-abs(tall-1.62)*24.)+exp(-abs(tall-.20)*30.);
        vec3 bronze=mix(vec3(.25,.135,.062),vec3(.50,.285,.125),smoothstep(.30,.72,worn));
        bronze=mix(bronze,vec3(.13,.115,.075),smoothstep(.52,.78,speck)*.40);
        vec3 polish=mix(vec3(.60,.37,.135),vec3(.88,.61,.27),smoothstep(.25,.7,worn));
        diffuseColor.rgb=mix(bronze*(1.-.62*min(groove,1.)),polish*(1.-.30*min(groove,1.)),brass);
      `,
      rough:`
        roughnessFactor=mix(.36+.20*speck,.20+.16*speck,brass);
        metalnessFactor=1.;
      `,
      // 車床轉出來的細紋：繞著軸的一圈圈，只讓反光微微拉長。
      relief:`
        float lathe=texture2D(uNoise,vec2(turn*.6,tall*7.)).b;
        normal=normalize(normal+vec3(0.,(lathe-.5)*.10*(1.-glass),0.));
      `,
      finish:`
        vec2 q=posL.xz-vec2(sign(posL.x)*17.,-15.3);
        float r=length(q);
        vec3 toEye=normalize(cameraPosition-posL);
        // 燈泡從下面照亮飾圈下緣與朝下的面。
        float under=(.55*max(-N.y,0.)+.18)*smoothstep(.24,.04,tall);
        // 環境貼圖只有大色塊。後窗與大廳的暖光另外補成兩道柔的反光，圓殼才有明暗轉折。
        vec3 bounce=reflect(-toEye,N),window=normalize(vec3(0.,10.5,-33.6)-posL);
        float edge=pow(1.-clamp(dot(N,toEye),0.,1.),4.);
        vec3 gleam=vec3(2.6,1.95,1.15)*pow(max(dot(bounce,window),0.),9.)+vec3(.62,.40,.20)*pow(max(dot(bounce,normalize(vec3(-sign(posL.x)*.55,.62,.55))),0.),5.);
        outgoingLight=min(direct,vec3(1.1))+ambient*1.7+diffuseColor.rgb*vec3(2.6,1.45,.55)*under+mix(diffuseColor.rgb,vec3(1.),edge*.5)*gleam*(1.-.35*roughnessFactor);
        if(glass>.5){
          float face=clamp(abs(dot(N,toEye)),0.,1.);
          vec3 bulb=mix(vec3(1.05,.46,.12),vec3(2.35,1.62,.82),smoothstep(.05,.90,face));
          vec3 bowl=mix(vec3(1.45,.76,.27),vec3(.30,.115,.030),pow(smoothstep(.44,1.30,r),.62));
          outgoingLight=mix(mix(bulb,bowl,inner),vec3(3.82,2.23,.92)*uFlat,step(.5,uFlat));
        }
      `
    });
  }
  function stacks(mat){
    mat.map.anisotropy=4;mat.envMapIntensity=1;
    surface(mat,'shelf',{
      /* 一格書櫃只有一片面，擺在層板前緣的位置（uv、頂點色的意義見 tools/library/build.js 的 books）。
       * 沿著視線往裡走 23 公分：先碰到層板前緣、層板頂面、上一層的底面，都沒碰到才是書背。 */
      head:'const float SHEET[7]=float[7](.008,.176,.345,.508,.675,.835,.994);\n',
      paint:`
        float ledge=0.,lidTop=0.,below=0.,depthIn=1.,row=fract(texL.y*6.);
        vec3 book=diffuseColor.rgb;
        if(texL.x>9.){
          float bay=floor(texL.x*.1)-1.,along=texL.x-10.*(bay+1.)-1.,tall=vColor.r*2.,wide=vColor.g*16.,side=step(.5,vColor.b);
          vec3 ray=posL-cameraPosition;
          float inward=max(mix(-ray.z,abs(ray.x),side),.02),climb=ray.y/inward;
          float slide=mix(ray.x*sign(posL.x),ray.z,side)/inward/wide;
          float j=floor(texL.y-1e-4),up=(texL.y-j)*tall,w=max(fwidth(texL.y)*tall,1e-4);
          const float LIP=.08,DEEP=.23;
          float end=up+climb*DEEP,hit=DEEP;
          ledge=1.-smoothstep(LIP-w*.5,LIP+w*.5,up);
          lidTop=(1.-ledge)*(1.-smoothstep(LIP-w*.5,LIP+w*.5,end));
          below=(1.-ledge)*smoothstep(tall-w*.5,tall+w*.5,end);
          float high=clamp(end,LIP,tall)/tall,pos=along+slide*DEEP;
          float k=mod(j+bay*3.+floor(bay*.5),6.),shift=mod(j*3.+bay*7.,11.)*.019,turn=mod(j+bay,2.);
          int cell=int(k+.5);
          float v0=SHEET[cell+1],v1=SHEET[cell],dir=turn>.5 ? .79 : -.79;
          vec2 at=vec2(shift+(turn>.5 ? pos : 1.-pos)*.79,mix(v0,v1,high));
          float run=along+slide*DEEP,rise=texL.y+climb*DEEP/tall;
          book=textureGrad(map,at,vec2(dir*dFdx(run),(v1-v0)*dFdx(rise)),vec2(dir*dFdy(run),(v1-v0)*dFdy(rise))).rgb;
          row=1.-high;
          float grain=dot(veins(uWood,vec2(along*wide*.46,up*.84+j*.37),vec3(.139,.041,.0086),.45),vec3(.33));
          vec3 lip=mix(vec3(.122,.048,.030),vec3(.219,.091,.037),lidTop)*pow(grain,1.2)*.80;
          float plank=max(ledge,max(lidTop,below));
          book=mix(book,lip*(1.-.72*below),plank);
          ledge=plank;
        }
        // 燙金的書名與線條：偏黃、比皮革亮。
        float foil=smoothstep(.10,.30,book.r-book.b*1.35)*smoothstep(.05,.16,book.g);
        float height=dot(book,vec3(.4,.45,.15));
        foil*=1.-ledge;height*=1.-ledge;
        vec3 shelved=mix(book*mix(.82,1.,ledge),vec3(.60,.37,.14),foil*.55);
        diffuseColor.rgb=shelved;
      `,
      rough:`
        if(texL.x>9.)diffuseColor.rgb=shelved;               // 頂點色放的是尺寸，不是顏色
        roughnessFactor=mix(.52,.30,foil);
        metalnessFactor=foil*.7;
      `,
      relief:`
        normal=normalize(normal-vec3(clamp(vec2(dFdx(height),dFdy(height))*1.7,-.34,.34),0.)*(1.-ledge));
        normal=normalize(mix(normal,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),lidTop*.35));
      `,
      finish:`
        // 層板投下的影子：每一格越靠上越暗。
        float shade=mix(.42+.58*smoothstep(.04,.50,row),1.,ledge);
        float x=abs(posL.x);
        float ao=shade*(1.-.42*smoothstep(8.2,6.2,posL.y)*smoothstep(0.,1.6,8.2-posL.y))*(1.-.55*smoothstep(11.,18.5,posL.y));
        outgoingLight=direct*shade+ambient*ao;
        outgoingLight+=diffuseColor.rgb*vec3(1.,.77,.50)*windowLight(posL,N)*7.*ao;
        float lamp=exp(-length((vec3(x,posL.yz)-vec3(18.5,8.4,-15.3))*vec3(.20,.17,.15)));
        outgoingLight+=diffuseColor.rgb*vec3(1.,.62,.29)*lamp*1.25*shade;
      `
    });
  }
  /* 房間的環境反射：用幾片純色面搭出同樣比例的房間（亮的窗、吊燈、書牆、石階），載入時烘一次。
   * 金屬、上漆的木頭與場上的怪物都靠它，才會映出暖色的窗光而不是古堡的夜空。 */
  function roomLight(R){
    const room=new T.Scene(), flat=(r,g,b)=>new T.MeshBasicMaterial({color:new T.Color(r,g,b),side:T.DoubleSide});
    const put=(geo,mat,x,y,z,rx=0,ry=0)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,0);room.add(m);return m;};
    const plane=(w,h)=>new T.PlaneGeometry(w,h), P=Math.PI/2;
    const shelf=flat(.082,.045,.026), dark=flat(.026,.015,.010);
    put(plane(56,9),shelf,-22,-.5,0,0,P);put(plane(56,9),shelf,22,-.5,0,0,P);
    put(plane(56,12),dark,-22,9.5,0,0,P);put(plane(56,12),dark,22,9.5,0,0,P);
    put(plane(44,20),flat(.060,.034,.021),0,5,-24);put(plane(44,20),flat(.030,.020,.015),0,5,27);
    put(plane(46,56),dark,0,15,0,P);
    put(plane(46,56),flat(.105,.080,.060),0,-5,0,P);
    put(plane(21,6),flat(.42,.32,.215),0,-3.6,-13.4,-1.05);
    const day=flat(3.9,3.2,2.3);
    put(plane(11.6,5.1),day,0,1.1,-23.6);put(new T.CircleGeometry(5.8,24,0,Math.PI),day,0,3.6,-23.6);
    const lamp=flat(11,6.4,2.7);
    for(const x of [-17,17])put(new T.SphereGeometry(1.15,12,8),lamp,x,3.7,-5.3);
    const pm=new T.PMREMGenerator(R), map=pm.fromScene(room,.012).texture;
    pm.dispose();
    room.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
    return map;
  }
  /* 烘地板的光影。只在載入時做一次，暫存的圖用完就丟，留下一張 512×341 的貼圖。
   *   1. 鏡像鏡頭：平常的遊戲鏡頭對地面翻轉，畫一次房間（不含怪物、主角），暈開成窄、寬兩種程度。
   *      靠近石階的地方反射距離短用窄的，越往前景越散用寬的。
   *   2. 從地板下方往上拍石階、柱座的底面，暈開就是牆腳與石階旁的遮蔽。
   *   3. 合成：每個地面點查它在鏡像畫面裡的位置，加上陽光、窗光與壓暗。 */
  library.bake=function(R,scene){
    if(!pave||floorLight.uBaked.value)return;
    const e=S.env, root=pave.parent, shader=(fragmentShader,uniforms)=>new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms,fragmentShader,
      vertexShader:'varying vec2 xy;void main(){xy=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'});
    const target=(w,h,depth)=>new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:!!depth});
    const soften=shader(`
      varying vec2 xy;uniform sampler2D tSrc;uniform vec2 uStep;
      void main(){
        vec3 sum=vec3(0.);float all=0.;
        for(int i=-12;i<=12;i++){
          float k=float(i),w=exp(-k*k*.0165);
          vec3 c=texture2D(tSrc,xy+uStep*k).rgb;
          sum+=c*min(1.,13./max(max(c.r,c.g),.01))*w;all+=w;
        }
        gl_FragColor=vec4(sum/all,1.);
      }`,{tSrc:{value:null},uStep:{value:new T.Vector2()}});
    const blur=(from,to,x,y)=>{soften.uniforms.tSrc.value=from.texture;soften.uniforms.uStep.value.set(x,y);S.gfx.pass(soften,to);};

    // 借用場景裡的燈：先記下目前場景的設定，換成圖書館的，烘完還原
    const all=[e.moon,e.hemi];
    const keep=all.map(l=>[l.position.clone(),l.color.clone(),l.intensity,l.groundColor&&l.groundColor.clone()]);
    const sky=[scene.environment,scene.background.clone(),scene.fog.color.clone(),scene.fog.density];
    const seen=scene.children.map(o=>[o,o.visible]), auto=R.shadowMap.autoUpdate;
    library.light(e,scene);
    scene.children.forEach(o=>{o.visible=!!o.isLight||o===root;});
    pave.visible=terrace.visible=vista.visible=false;skylight.visible=true;lampBake.value=4.6;
    R.shadowMap.autoUpdate=false;

    const cam=new T.PerspectiveCamera(60,2.4,.1,200), flip=new T.Matrix4().makeScale(1,-1,1);
    cam.position.set(0,6.9,15.8);cam.lookAt(0,3.72,0);cam.updateMatrixWorld();
    cam.matrixAutoUpdate=cam.matrixWorldAutoUpdate=false;
    cam.matrixWorld.premultiply(flip).multiply(flip);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const room=target(960,400,true), near=target(960,400), far=target(960,400), swap=target(960,400);
    R.setRenderTarget(room);R.render(scene,cam);
    // 取樣間隔大於一個像素會留下一階一階的橫紋，所以先用細間隔墊底再拉長；左右也要散開，燈的倒影才不會變成一條一條的光柱
    blur(room,near,0,.0016);blur(near,swap,0,.0052);blur(swap,near,.0011,0);
    blur(room,far,0,.0016);blur(far,swap,0,.0045);blur(swap,far,0,.0135);blur(far,swap,.0015,0);blur(swap,far,.0030,0);

    skylight.visible=false;lampBake.value=0;
    const plan=new T.OrthographicCamera(-24,24,16,-16,.02,2.4);
    plan.position.set(0,-.01,-6);plan.up.set(0,0,1);plan.lookAt(0,5,-6);
    const foot=target(384,256,true), soft=target(384,256), wide=target(384,256), hold=target(384,256);
    scene.background.setHex(0xffffff);scene.overrideMaterial=new T.MeshBasicMaterial({color:0,side:T.DoubleSide,fog:false});
    R.setRenderTarget(foot);R.render(scene,plan);
    blur(foot,hold,0,.0022);blur(hold,soft,.0015,0);
    blur(foot,hold,0,.0085);blur(hold,wide,.0057,0);
    scene.overrideMaterial.dispose();scene.overrideMaterial=null;

    const mix=shader(sunlight+`
      varying vec2 xy;uniform sampler2D tNear,tFar,tSoft,tWide;uniform mat4 uView;
      void main(){
        vec3 p=vec3(xy.x*48.-24.,0.,xy.y*32.-22.);
        vec4 q=uView*vec4(p,1.);
        vec2 at=clamp(q.xy/q.w*.5+.5,.002,.998);
        vec3 seen=mix(texture2D(tNear,at).rgb,texture2D(tFar,at).rgb,smoothstep(-21.,-10.,p.z));
        // 緞面石材的菲涅耳：看得越斜越亮。角度取平常的遊戲鏡頭。
        float c=6.9/length(p-vec3(0.,6.9,15.8));
        float fresnel=.12+1.15*pow(1.-c,3.6);
        vec3 glaze=seen*fresnel;
        float x=abs(p.x);
        float ao=(1.-.42*(1.-texture2D(tWide,xy).r))*(1.-.40*(1.-texture2D(tSoft,xy).r));
        float fall=mix(.46,1.,smoothstep(9.,-9.,p.z))*(1.-.42*smoothstep(7.,19.,x));
        float light=(.50*fall+.92*sunPool(p)*mix(.60,1.,smoothstep(6.,-7.,p.z))+1.8*windowLight(p,vec3(0.,1.,0.)))*ao*(1.-.45*min(fresnel,1.));
        gl_FragColor=vec4(glaze*mix(.6,1.,ao),light);
      }`,{tNear:{value:near.texture},tFar:{value:far.texture},tSoft:{value:soft.texture},tWide:{value:wide.texture},
        uView:{value:new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)}});
    const baked=target(512,341);
    baked.texture.name='LibraryFloorLight';
    S.gfx.pass(mix,baked);
    floorLight.uBaked.value=baked.texture;

    R.setRenderTarget(null);
    [room,near,far,swap,foot,soft,wide,hold,soften,mix].forEach(o=>o.dispose());
    root.remove(skylight);skylight.geometry.dispose();skylight.material.dispose();
    pave.visible=terrace.visible=vista.visible=true;
    R.shadowMap.autoUpdate=auto;
    seen.forEach(([o,v])=>{o.visible=v;});
    all.forEach((l,i)=>{const k=keep[i];l.position.copy(k[0]);l.color.copy(k[1]);l.intensity=k[2];if(k[3])l.groundColor.copy(k[3]);});
    scene.environment=sky[0];scene.background.copy(sky[1]);scene.fog.color.copy(sky[2]);scene.fog.density=sky[3];
    S.worlds.refresh();                                     // 光格也換回目前場景的
  };
  /* 四本浮書共用一次繪製。繞各自書心旋轉，避免書芯和皮封錯開。
   * 書皮：皮革紋路借怪物用的實拍皮革（det_leather），燙金花紋、壓痕、黃銅包角是 tex_covers（tools/library/covers.js 畫的，每本一款）。
   * 皮面上過蠟、燙金是真的金屬反射；書皮中間微鼓、四邊收圓，書一搖光就從皮面上滑過去。 */
  function folios(o){
    const g=o.geometry,p=g.attributes.position;
    const center=new Float32Array(4*p.count);
    const anchors=[[10.65,10.60,-30],[8.37,8.72,-29.35],[8.46,8.62,-29.64],[10.86,10.68,-31]];
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), index=x<0?(x<-9.56?0:1):(x<9.66?2:3);
      const [cx,cy,cz]=anchors[index];
      center.set([Math.sign(x)*cx,cy,cz,index],i*4);
    }
    g.setAttribute('anchor',new T.BufferAttribute(center,4));
    const m=o.material, covers=S.assets.tex.tex_covers;
    covers.wrapS=covers.wrapT=T.ClampToEdgeWrapping;
    m.envMapIntensity=1;
    surface(m,'folio',{
      uniforms:{uTime:time,uCovers:{value:covers},uLeather:{value:S.assets.tex.det_leather}},
      vertexHead:'attribute vec4 anchor;varying vec3 vBook,vSide,vX,vY,vZ;varying float vKind;uniform float uTime;\n',
      bend:`
        vBook=(position-anchor.xyz)/(abs(anchor.x)<10.0 ? vec3(.87,1.,.87) : vec3(1.));
        vSide=normal;vKind=anchor.w;
        float phase=uTime*.74+anchor.x;
        float a=.65+.21*sin(phase*.82),b=.44*sin(phase*.57)*sign(anchor.x);
        mat3 turn=mat3(cos(b),sin(b),0.,-sin(b),cos(b),0.,0.,0.,1.)*
                  mat3(1.,0.,0.,0.,cos(a),sin(a),0.,-sin(a),cos(a));
        objectNormal=turn*objectNormal;
        vX=normalMatrix*turn[0];vY=normalMatrix*turn[1];vZ=normalMatrix*turn[2];
      `,
      vertex:`
        transformed=anchor.xyz+turn*(position-anchor.xyz)+vec3(.12*sin(phase),.29*cos(phase),.22*cos(phase*.48));
        posL=(modelMatrix*vec4(transformed,1.)).xyz;
      `,
      head:`
        varying vec3 vBook,vSide,vX,vY,vZ;varying float vKind;
        uniform sampler2D uCovers,uLeather;
        // 花紋左右對稱，以書溝到書口的中線（x=.07）鏡射。
        vec3 press(vec2 p,vec2 gx,vec2 gy){
          float s=p.x<.07 ? -1. : 1.;
          vec2 q=vec2(clamp(abs(p.x-.07)/.69,.004,.996),(p.y+.92)/1.84);
          vec2 k=vec2(.25/.69,-1./1.84);
          return textureGrad(uCovers,vec2((q.x+floor(vKind+.5))*.25,1.-q.y),gx*k*.7,gy*k*.7).rgb;
        }
      `,
      paint:`
        vec3 side=abs(vSide);
        float top=step(.5,side.y),back=step(.5,-vSide.x);
        vec2 leaf=side.y>.5 ? vBook.xz : side.x>.5 ? vBook.zy : vBook.xy;
        vec2 gx=dFdx(leaf),gy=dFdy(leaf);
      `,
      rough:`
        // 一本書只有六片面。書口三面中間是紙、上下是書皮的厚度；書背有兩道黃銅箍。
        vec2 fine=fwidth(vBook.yz);
        float page=(1.-top)*(1.-back)*(1.-smoothstep(.147-fine.x*.5,.147+fine.x*.5,abs(vBook.y)));
        float band=(1.-page)*step(vBook.x,-.62)*(1.-smoothstep(.040-fine.y*.5,.040+fine.y*.5,abs(abs(vBook.z)-.64))),hide=(1.-page)*(1.-band);
        float board=top*hide*step(-.62,vBook.x);
        vec3 stamp=mix(vec3(.5,0.,0.),press(vBook.xz,gx,gy),board);
        float foil=stamp.g,metal=max(foil,band);
        vec2 q=leaf*.82+vKind*vec2(.37,.61);
        vec3 grain=texture2D(uLeather,q).rgb;
        float cloud=texture2D(uNoise,leaf*.33+vKind*.27).r,scuff=texture2D(uNoise,leaf*1.3+vKind*.41).g;
        // 皮面：染色深淺不勻，內框染得比較深，邊角磨到露出底下的淺色。
        vec2 rim=vec2(.76,.92)-abs(vBook.xz);
        float edge=mix(.12,min(rim.x,rim.y),top);
        float hinge=top*exp(-pow((vBook.x+.60)/.030,2.));
        float rub=smoothstep(.075,.0,edge)*smoothstep(.40,.62,scuff);
        vec3 hideColor=vColor*mix(.46,1.30,smoothstep(.28,.72,cloud))*mix(1.,grain.g*2.,.75);
        hideColor*=(1.-.42*stamp.b)*(1.-.55*hinge);
        hideColor=mix(hideColor,vColor*1.5+vec3(.075,.045,.022),rub*.62);
        // 金：凹處留著舊化的暗色，磨到的地方少一點。
        vec3 gold=mix(vec3(.60,.33,.085),vec3(1.,.665,.235),smoothstep(.30,.66,scuff));
        // 紙口：一層一層的紙，靠近書皮的地方暗。
        float sheet=texture2D(uNoise,vec2(leaf.x*.23,vBook.y*3.1)).b;
        vec3 paper=vec3(.730,.510,.270)*(.70+.42*sheet)*mix(.52,1.,smoothstep(.155,.085,abs(vBook.y)));
        diffuseColor.rgb=mix(mix(hideColor,paper,page),gold,metal);
        roughnessFactor=mix(mix(clamp(.15+.28*grain.b+.14*(cloud-.5)+.18*rub,.19,.7),.85,page),.20+.20*(1.-scuff),metal);
        metalnessFactor=metal;
      `,
      // 書背、書皮側邊斜對著窗，菲涅耳反射會衝到全白；上限壓低，金屬不受影響。
      reflection:`
        material.specularF90=mix(mix(.10,.45,top),1.,metal);
        #include <lights_fragment_maps>
      `,
      relief:`
        // 皮紋與壓痕的高低。用書本自己的座標軸，轉到哪個角度都不會跑掉。
        vec3 ax=side.x>.5 ? vZ : vX,ay=side.y>.5 ? vZ : vY;
        const float e=.0045;
        vec2 slope=vec2(press(vBook.xz+vec2(e,0.),gx,gy).r-press(vBook.xz-vec2(e,0.),gx,gy).r,
                        press(vBook.xz+vec2(0.,e),gx,gy).r-press(vBook.xz-vec2(0.,e),gx,gy).r)*board*2.4;
        vec2 pore=vec2(texture2D(uLeather,q+vec2(.004,0.)).r-grain.r,texture2D(uLeather,q+vec2(0.,.004)).r-grain.r);
        slope+=pore*hide*(1.-foil)*1.25;
        slope+=(vec2(texture2D(uNoise,leaf*.9+.05+vKind*.3).r,texture2D(uNoise,leaf*.9+.05+vKind*.3).g)-.5)*.34*hide;
        vec3 round=vec3(0.);
        // 書皮中間微鼓，四邊收圓；書背是圓的。
        round+=top*(1.-page)*(vX*(vBook.x*.30+sign(vBook.x)*.75*smoothstep(.050,.0,rim.x))+vZ*(vBook.z*.24+sign(vBook.z)*.75*smoothstep(.050,.0,rim.y)));
        round+=top*hide*vX*(vBook.x+.60)*18.*hinge*.5;
        round+=back*vY*vBook.y*3.6;
        normal=normalize(normal-ax*slope.x-ay*slope.y+round);
      `,
      finish:`
        vec3 toEye=normalize(cameraPosition-posL),bounce=reflect(-toEye,N);
        float edgeOn=pow(1.-clamp(dot(N,toEye),0.,1.),4.);
        // 高處的天光與後窗：環境貼圖只有大色塊，皮面的光澤另外補一道柔的、一道窄的。
        vec3 sky=normalize(vec3(-sign(posL.x)*.30,.80,-.42)),pane=normalize(vec3(0.,10.,-33.6)-posL);
        float sheen=1.-roughnessFactor;
        vec3 gleam=vec3(1.,.80,.52)*(pow(max(dot(bounce,sky),0.),mix(5.,16.,sheen))*mix(.022,1.1,metal)*(.4+sheen)
          +pow(max(dot(bounce,pane),0.),7.)*mix(.035,1.1,metal));
        vec3 tint=mix(vec3(1.),diffuseColor.rgb,metal);
        // 正對反光的角度也只是蓋上一層光：皮面的反光帶一點染料的顏色，亮度有上限，不會整本變白。
        vec3 dye=mix(vec3(1.,.84,.62),hideColor/max(max(hideColor.r,hideColor.g),max(hideColor.b,.02)),.55);
        vec3 shine=reflectedLight.directSpecular*mix(dye*mix(.30,.62,top),vec3(.8),metal)+gleam*tint*(1.-page);
        float peak=max(max(shine.r,shine.g),shine.b),roof=mix(mix(mix(.15,.46,top),1.05,metal),.03,page);
        shine*=roof/(roof+peak);
        outgoingLight=reflectedLight.directDiffuse+shine+ambient*mix(1.1,1.9,metal);
        outgoingLight+=tint*vec3(1.,.8,.55)*edgeOn*.07*(1.-page);
        outgoingLight+=diffuseColor.rgb*vec3(1.,.72,.40)*.16*metal;
      `
    });
    m.emissive.setRGB(.008,.004,.002);
  }
  // 薄頁投在原書上的柔影。只遮蔽朝上的紙面，保留書口、皮革與金屬的光澤。
  function leafShade(m){
    m.customProgramCacheKey=()=>'library-page-shade';
    m.onBeforeCompile=s=>{
      s.uniforms.uTime=time;
      s.vertexShader='varying float underLeaf,pageEnd;uniform float uTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 up=vec3(0.,.790,.613);
        float z=dot(position,vec3(0.,-.613,.790));
        pageEnd=smoothstep(1.62,1.97,z)*(1.-smoothstep(3.17,3.51,abs(position.x)));
        float lift=sin(1.66*uTime+.42*z+sign(position.x));
        float under=(1.-smoothstep(2.48,3.36+.14*lift,abs(position.x)))
                   *(1.-smoothstep(1.6,2.14,abs(z+.14)));
        underLeaf=under*smoothstep(.20,.74,dot(normal,up))*(.63+.08*lift);
      `);
      s.fragmentShader='varying float underLeaf,pageEnd;\n'+s.fragmentShader.replace('#include <output_fragment>',`
        // 原圖印在書口的白邊調回紙層的蜜色，深色書皮與包角保持原色。
        float rim=pageEnd*smoothstep(.09,.36,diffuseColor.b);
        outgoingLight*=(1.-underLeaf)*(1.-rim*vec3(.29,.48,.68));
        #include <output_fragment>
      `);
    };
  }
  // 兩側薄頁隨風捲起，第三張順著裝訂線翻過去。逐段積分切線，彎曲時維持紙張弧長。
  function loosePages(){
    const tilt=.66, cols=8, rows=4, stride=cols+1, count=3*stride*(rows+1);
    const geo=new T.BufferGeometry(),uv=[],indices=[],layers=[];
    const position=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
    // Grimoire 局部座標繞 X 轉回 -.66 後的紙疊輪廓。沿天頭到下沿取五排，
    // 書溝附近加密。前後緣沿原紙疊延伸，弧長從各排實際截面求得。
    const span=[0,.09,.21,.55,.99,1.47,1.95,2.67,3.39];
    const front=[2.12,2.12,2.12,2.12,2.14,2.105,2.12,2.13,2.12];
    const rear=[-2.30,-2.3,-2.3,-2.31,-2.34,-2.36,-2.4,-2.45,-2.43];
    const profiles=[
      [-29,-13,1,27,40,43,42,54,92],
      [-24,-7,5,31,43,44,41,50,75],
      [-18,-3,10,33,43,44,40,48,71],
      [-17,0,13,37,47,47,42,49,78],
      [-13,7,20,47,66,61,61,67,88]
    ].map((h,i)=>{
      const angle=[],len=[],depth=[];
      for(let j=0;j<=cols;j++){
        depth.push(rear[j]+(front[j]-rear[j])*i/rows);
        if(j===cols)break;
        const dx=span[j+1]-span[j],dy=(h[j+1]-h[j])*.01;
        angle.push(Math.atan2(dy,dx));len.push(Math.hypot(dx,dy));
      }
      return {angle,len,depth,root:h[0]*.01};
    });
    for(let k=0;k<3;k++)for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const n=layers.length;
      uv.push(span[j]/span[cols],1-i/rows);layers.push(k-1);
      if(i<rows&&j<cols)indices.push(n,n+stride,n+1,n+1,n+stride,n+stride+1);
    }
    geo.setIndex(indices);
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('layer',new T.Float32BufferAttribute(layers,1));
    geo.setAttribute('position',position);
    geo.setAttribute('normal',new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage));
    geo.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),4.6);
    const turn={value:0},ink=S.assets.tex.tex_manuscript_col;
    ink.wrapS=ink.wrapT=T.ClampToEdgeWrapping;
    const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{ink:{value:ink},wear:{value:S.assets.tex.noise},turn},
      vertexShader:`
        attribute float layer;
        varying vec2 st;varying float side;varying vec3 N;
        void main(){
          st=uv;side=layer;N=normal;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform sampler2D ink,wear;uniform float turn;
        varying vec2 st;varying float side;varying vec3 N;
        // 紙邊的撕裂依附在紙面座標，正反面缺口重合。
        float nick(float p,float width,float depth){
          return max(0.,1.-abs(p)/width)*depth;
        }
        void main(){
          float face=gl_FrontFacing?1.:-1.;
          vec3 n=face*normalize(N);
          // 右頁翻過去後，星盤的背面是飛蛾，底下露出草藥圖。左側沿裝訂線反向展開。
          float row=side<-.5 || (side<.5 && face>0.) ? .5 : 0.;
          vec2 stamp=vec2(.5+.493*st.x*face,row+.006+.488*st.y);
          vec3 paper=texture2D(ink,stamp).rgb;
          vec3 grit=texture2D(wear,st*vec2(.91,1.18)+side*.281).rgb;
          float x=1.-st.x,y=min(st.y,1.-st.y);
          float tear=nick(st.y-.29-.115*side-.28*x,.024,.093)
                    +nick(st.y-.76+.185*side+.39*x,.022,.059);
          float bite=nick(st.x-.67+.19*side-.55*y,.022,.059)*step(st.y,.5)
                    +nick(st.x-.86-.05*side+.3*y,.039,.027);
          float d=min(min(x-tear,y-bite),.71*(x+y)-mix(.052,.025,abs(side)));
          // 下緣靠書脊的部分保持完整，破邊只在外側明顯。
          float worn=max(smoothstep(.0,.10,st.y),smoothstep(.46,.96,st.x));
          d-=worn*(.004+.018*grit.b+.016*(grit.g-.5));
          float aa=max(.001,fwidth(d));
          if(d<0.)discard;
          // 書溝遮蔽、翻頁時下層的柔影與薄紙逆光。
          float fold=smoothstep(.0,.27,st.x);
          float cover=max(0.,side*(1.-turn*2.));
          float shade=1.-.52*cover*(1.-smoothstep(cover-.25,cover+.12,st.x));
          float border=smoothstep(.0,.043+aa,d);
          vec3 edge=mix(vec3(1.),vec3(.50,.24,.09),(1.-border)*(.17+.83*worn));
          paper=mix(paper,vec3(.92,.67,.37),.038+.047*grit.r);
          paper*=1.-smoothstep(.56,.80,grit.g)*.24;
          float scatter=.16*max(0.,-n.z)+.14*(1.-abs(n.y));
          vec3 light=vec3(1.16,.99,.78)*(.52+.48*max(n.y,0.)+scatter);
          gl_FragColor=vec4(paper*edge*light*shade*(.59+.41*fold),1.);
        }`});
    const mesh=new T.Mesh(geo,mat);
    mesh.name='GrimoireLeaves';mesh.rotation.x=tilt;tome.add(mesh);
    const {sin,cos,PI}=Math, smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
    return function flutter(t){
      // 兩次翻頁的速度和間隔不同。翻動由書溝向外傳，兩個頁角略有時間差。
      const clock=t%12.8,back=clock>6.5,phase=back?(clock-8.4)/2.52:(clock-1.95)/2.12;
      turn.value=back?1-smooth(phase):smooth(phase);
      let ix=0;
      for(let k=-1;k<=1;k++)for(let i=0;i<=rows;i++){
        const v=i/rows,w=2*v-1,wind=t*1.66+w*.82;
        const r=.5+.5*sin(wind*1.16),l=.5+.5*sin(wind*.87+2.4);
        const {angle,len,depth,root}=profiles[i];
        let x=0,y=root;
        const tip=.5+.5*sin(wind+1.2*k+1.6*w),corner=w*w*w*w*w*w;
        for(let j=0;j<=cols;j++){
          const u=span[j]/span[cols],bend=u*u;
          const roll=bend*bend*bend*corner*(.055+.21*tip)*(1.-.69*v);
          const z=depth[j]-w*roll*.25;
          position.setXYZ(ix++,x,y+roll,z);
          if(j===cols)break;
          const a=angle[j],amp=(.03+1.46*bend)*(1.-.77*v*v);
          const right=a+amp*(.041+.118*r+.038*sin(wind-4.8*u));
          const left=a+amp*(.04+.125*l+.036*sin(wind+1.8-4.7*u));
          let tangent=k<0?PI-left:right;
          if(k===0){
            const offset=.57*(u-.5)+.046*w+.035*sin(wind-3*u);
            const wave=smooth(phase-offset);
            const f=back?1-wave:wave;
            const curl=.021+amp*(.08+.04*sin(1.32*wind-5*u));
            tangent=(1-f)*(right+curl)+f*(PI-left-curl);
          }
          x+=len[j]*cos(tangent);y+=len[j]*sin(tangent);
        }
      }
      position.needsUpdate=true;geo.computeVertexNormals();
    };
  }
  function gleams(root){
    const points=[],uv=[],info=[],idx=[];
    // 浮塵一粒一個三角形，剛好包住圓；三片大光暈用方片，少蓋一點畫面。
    function dot(x,y,z,r,p,seed){
      const k=points.length/3,mote=seed>0;
      for(const c of mote?[[-1.74,-1],[1.74,-1],[0,2]]:[[-1,-1],[1,-1],[1,1],[-1,1]]){
        points.push(x,y,z);uv.push(...c);info.push(r,p,seed);
      }
      idx.push(k,k+1,k+2);if(!mote)idx.push(k,k+2,k+3);
    }
    for(const x of [-17,17]) dot(x,8.90,-15.3,3.15,.58,-1);  // -1：吊燈
    dot(0,6.64,-25.15,6.5,.295,0);
    dot(-2.7,9.38,-31.2,13.4,.31,-2);                      // -2：窗光，貼著後牆不轉向。朝著鏡頭轉的話會切進浮書，書皮上多一條明暗線
    for(let i=1;i<=76;i++){
      const f=(k)=>.5+.5*Math.sin(k*i+1.4);
      dot((f(24.2)-.5)*16,3.5+f(5.71)*8.3,-20-6.6*f(3.6),.03+.044*f(17),.96,i);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('info',new T.Float32BufferAttribute(info,3));
    g.setIndex(idx);
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{uTime:time},vertexShader:`
        uniform float uTime; attribute vec3 info;
        varying vec2 xy;varying float strength,hood;
        void main(){
          vec3 w=position;xy=uv;strength=info.y;
          float wall=step(info.z,-1.5);hood=step(info.z,-.5)*(1.-wall);
          float t=uTime*.49+info.z;
          if(info.z>0.){
            w+=vec3(.73*sin(t),.62*cos(t*.62),.21*cos(t));
            strength*=.57+.41*sin(t*2.);
          }
          vec4 eye=modelViewMatrix*vec4(w+vec3(info.x*uv*wall,0.),1.);
          eye.xyz*=1.+1.7*hood/eye.z;                        // 吊燈的光暈沿著視線移到燈的前面，不然面片會切過燈身，留下一條硬邊
          eye.xy+=info.x*uv*(1.-wall);
          gl_Position=projectionMatrix*eye;
        }`,fragmentShader:`
        varying vec2 xy;varying float strength,hood;
        void main(){
          float d=length(xy),shade=1.-.86*hood*smoothstep(-.02,.20,xy.y);   // 燈罩擋住往上的光
          gl_FragColor=vec4(vec3(1.5,.83,.29)*exp(-4.6*d)*(1.-smoothstep(.72,1.,d))*strength*shade,1.);
        }`});
    const o=new T.Mesh(g,mat);o.name='LibraryLight';o.frustumCulled=false;root.add(o);
  }
  library.build=function(scene){
    if(S.lit.on){
      const root=new T.Group(),baked=S.lit.build('library',root);
      root.name='library';
      tome=baked.parts.Grimoire;showTerrace=baked.show;
      ambience=roomLight(S.gfx.renderer);
      flutter=loosePages();flutter(0);
      gleams(root);
      scene.add(root);
      return root;
    }
    const root=S.assets.models.library.scene;
    root.name='library';
    const joinery=root.getObjectByName('Joinery').material;
    tex.marble=root.getObjectByName('Pavement').material.map;
    tex.wood=joinery.map;
    trims=trimTable(joinery.userData.bands);
    for(const k in tex){tex[k].wrapS=tex[k].wrapT=T.RepeatWrapping;tex[k].anisotropy=4;}
    // 倒影專用的天光，只在畫倒影時現身。下緣高過牆腳，從地板下方看過去不會漏光。
    skylight=new T.Mesh(new T.PlaneGeometry(44,20),new T.MeshBasicMaterial({color:new T.Color(1.28,1.06,.76),side:T.DoubleSide,fog:false}));
    skylight.position.set(0,16.5,-62);skylight.visible=false;
    ambience=roomLight(S.gfx.renderer);
    root.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material;
      o.castShadow=false;
      switch(o.name){
        case 'Grimoire':
          tome=o;
          o.material=m.clone();o.material.envMapIntensity=.65;
          o.material.emissiveMap=m.map;o.material.emissive.setRGB(.62,.51,.33);
          leafShade(o.material);
          break;
        case 'Lectern':m.envMapIntensity=.57;m.emissiveMap=m.map;m.emissive.setRGB(.17,.116,.065);break;
        case 'Balcony':terrace=o;showTerrace=on=>{terrace.visible=on;};interior(m,o.name);break;
        case 'Joinery':interior(m,o.name);break;
        case 'Pavement':pave=o;pavement(m);o.receiveShadow=false;if(S.perf.on)o.renderOrder=10;break;
        case 'Stacks':stacks(m);break;
        case 'Folios':folios(o);break;
        case 'Vista':
          vista=o;
          o.material=new T.MeshBasicMaterial({map:m.map,side:T.DoubleSide,fog:false});
          o.material.color.setRGB(1.04,.964,.847);break;
        case 'Lamps':lantern(m);break;
      }
    });
    flutter=loosePages();flutter(0);
    gleams(root);root.add(skylight);
    scene.add(root);
    return root;
  };
  library.light=function(e,scene){
    e.moon.position.set(9,30,-34);                         // 角度放高：影子短一點，不會拖成長長的樹枝狀
    e.moon.color.setHex(0xffe1bb);e.moon.intensity=1.26;
    e.hemi.color.setHex(0xffecd8);e.hemi.groundColor.setHex(0xae8d79);
    e.hemi.intensity=.71;
    e.bakeLamps(lamps,[0xffe2c6,.57],{amb:[1,.94,.88,.36]});
    scene.environment=ambience;scene.background.setHex(0x2b1813);
    scene.fog.color.setHex(0x8e725c);scene.fog.density=.0044;
  };
  library.update=function(t){
    time.value=t;
    tome.position.y=6.99+.14*Math.sin(t*1.4);
    tome.rotation.set(-.295+.029*Math.sin(t*1.04),.056*Math.sin(.78*t),.028*Math.sin(.93*t));
    flutter(t);
    tome.updateMatrix();tome.updateMatrixWorld(true);
    showTerrace(!(S.cam.shot.w>.02 && S.cam.position.z<S.CFG.wizard.z+2.6)||!!(S.shows&&S.shows.wiz));
    for(const x of [-1.56,1.56]){
      S.env.flame(x,3.62,8.96,.53,.78,x,.62,.15);          // 坐在盆底（盆底高 3.55）
      S.env.flame(x+.04,3.63,8.95,.38,.53,x*.67,.6,.15);
    }
  };
})();
