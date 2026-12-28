/* 紫霧墓園。GLB 與預覽共用座標，雲影與草地反光共用風場，地霧只計算至鏡頭前第一個表面。 */
(function () {
'use strict';
const T=THREE, S=window.SG, U={}, veilmoor=S.veilmoor={};
const lamps=[[3.78,1.93,-21.62,2.7],[7.61,1.94,-19.94,2.7],[6.15,1.94,-21.39,3.35],
             [-9.33,1.52,-27.8,2.4],[-1.94,1.43,-27.8,2.25]];
const fogDensity=.0035;
const terrace=new T.Group();
let showTerrace=null;
// 以視線方向取樣，讓遠地與天空在任何表演鏡位都接到同一片霧。
const edgeMist=`
vec3 edgeMist(vec2 dir){
 vec2 at=vec2(dir.x*1.25+.54*dir.y,dir.y*.74)-clockWind*vec2(.005,.001);
 float rolling=texture2D(Cloud,at).g-.5;
 return vec3(.112,.056,.159)+vec3(.035,.022,.052)*rolling;
}`;
const weather=`
uniform float clockWind;
uniform sampler2D Cloud;
const float TAU=6.28318530718;
const vec3 moonAxis=vec3(-.162,.078,-1.0);
vec3 vapour(vec2 coord){return texture2D(Cloud,coord).rgb;}
vec2 shear(vec2 at){
 vec3 broad=vapour(at-vec2(.006,.0009)*clockWind);
 vec3 curls=vapour(at*1.94-vec2(.009,-.0012)*clockWind+.112*broad.rg);
 return (broad.rg-.5)*.76+(curls.bg-.5)*.24;
}
// Moving high mist casts the matching broad shadow in the clearing.
float highMist(vec2 at){
 vec2 drift=at-vec2(.013,.0013)*clockWind;
 vec2 bend=shear(at*.88);
 vec3 silk=vapour(drift+.127*bend);
 float fibre=vapour(at*vec2(1.92,2.54)-vec2(.022,.004)*clockWind+.15*silk.gr).b;
 return smoothstep(.34,.77,dot(silk.rg,vec2(.56,.29))+.15*fibre);
}
`;
const skyVS=`
varying vec3 ray;
void main(){
 ray=position;
 gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
 gl_Position.z=gl_Position.w*.999996;
}`;
const skyFS=weather+edgeMist+`
uniform sampler2D Night,Moon,Distant;

vec3 bankAt(vec2 uv,vec2 gradX,vec2 gradY){
 return textureGrad(Night,uv,gradX,gradY).rgb;
}
varying vec3 ray;
vec3 ridge(float az,float el,vec2 parallax){
 vec2 uv=vec2(.5+az/TAU,.5+(el-.036)*16./TAU)+parallax;
 return textureLod(Distant,uv,.15).rgb;
}
void main(){
 vec3 d=normalize(ray),moon=normalize(moonAxis);
 float az=atan(d.x,-d.z);
 float el=asin(clamp(d.y,-1.,1.));
 float alt=max(0.,el);
 // A full sphere. Sample periodic coordinates at both edges of the longitude seam.
 vec2 belt=d.xz/max(length(d.xz),.0001);
 vec2 windCoord=vec2(belt.x,.23*belt.y+el*2.1);
 vec2 bend=shear(windCoord);
 vec2 atlas=vec2(.34+az*2./TAU,.44+atan(el*1.55)*.428);
 atlas+=vec2(.017,.032)*bend;
 // Two advected phases exchange at zero opacity. Maintain the brighter sky behind Selene.
 vec2 phi=fract(clockWind/31.+vec2(.0,.5));
 float blend=abs(2.*phi.x-1.);
 vec2 uvA=atlas-vec2(.049,.004)*(phi.x-.5);
 vec2 uvB=atlas-vec2(.049,.004)*(phi.y-.5);
 vec2 gx=dFdx(atlas),gy=dFdy(atlas);
 gx.x=mod(gx.x+.5,1.)-.5;gy.x=mod(gy.x+.5,1.)-.5;
 float u=fract(uvA.x);
 float edge=smoothstep(.0,.043,min(u,1.-u));
 vec3 bank=bankAt(uvA,gx,gy);
 vec3 join=bankAt(uvA+vec2(.128,0.),gx,gy);
 bank=mix(join,bank,edge);
 u=fract(uvB.x);
 edge=smoothstep(.0,.043,min(u,1.-u));
 bank=mix(bank,mix(bankAt(uvB+vec2(.128,0.),gx,gy),bankAt(uvB,gx,gy),edge),blend);
 vec3 sky=pow(bank,vec3(2.22))*vec3(.74,.62,.68);
 float distMoon=length(d-moon);
 vec2 veilUv=vec2((belt.x+.15991)*.815,el*2.46-.1888+.3*(belt.y+.987))+vec2(.37,.64);
 float veil=highMist(veilUv);
 float halo=exp(-distMoon*7.2);
 // White edges of the thinner high-altitude filaments glow before they reach the disk.
 float filigree=sin(3.14159*veil);
 sky+=filigree*vec3(.044,.021,.059)*halo;
 sky+=vec3(.234,.078,.256)*halo*(1.-veil*.65);
 float scud=veil*mix(.44,.95,smoothstep(-.015,.13,el));
 sky=mix(sky,vec3(.022,.014,.048)+vec3(.044,.023,.066)*halo,scud*.80);
 sky+=vec3(.37,.173,.41)*exp(-abs(distMoon-.047)*42.)*(1.-veil*.78);
 // Shaded lunar maria and high albedo rim.
 vec3 right=normalize(cross(moon,vec3(0.,1.,0.)));
 vec2 p=vec2(dot(d,right),dot(d,cross(right,moon)))/.046;
 float lit=texture2D(Moon,p*.5+.5).r;
 float disc=1.-smoothstep(.0454,.0468,distMoon);
 float thin=smoothstep(.34,.82,vapour(veilUv*vec2(1.41,2.19)-vec2(.021,.002)*clockWind+vec2(.18,.1)+.144*bend).b);
 float transmission=1.-.84*veil;
 transmission*=1.-.51*thin;
 vec3 radiance=vec3(1.28,.83,1.53)*(.04+pow(lit,3.)*1.94+pow(min(length(p),1.),20.)*.82);
 sky+=disc*radiance*transmission;
 sky=mix(sky,vec3(.08,.033,.136),thin*halo*.4);
 sky=mix(sky,vec3(.012,.006,.036)+vapour(.44*d.xz-.003*clockWind).b*vec3(.022,.01,.049),smoothstep(.65,1.49,alt));
 // Three parallax distances with drifting valley haze between the tree lines.
 if(el<.28){
  vec2 offset=vec2(dot(cameraPosition.xz,vec2(cos(az),sin(az)))/TAU, (cameraPosition.y-5.25)*16./TAU);
  float haze=vapour(vec2(belt.x*1.1-.009*clockWind,el*6.2+.24*belt.y)+.1*bend).g;
  float depth=smoothstep(.016,.149,-el);
  float r=ridge(az,el,offset/460.).r;
  float m=ridge(az,el,offset/263.).g;
  float f=ridge(az,el,offset/148.).b;
  vec3 air=vec3(.23,.132,.30);
  sky=mix(sky,mix(vec3(.065,.036,.101),air,.13+.28*haze+.2*depth),r);
  sky=mix(sky,mix(vec3(.034,.019,.058),air,.035+.32*haze+.18*depth),m);
  sky=mix(sky,mix(vec3(.021,.012,.042),air,.01+.2*haze+.1*depth),f);
  // 草地邊界在 x ±55、z -49 到 50。推鏡時以視線和邊界的交點算仰角。
  vec2 span=vec2(55.,49.5)-sign(belt)*(cameraPosition.xz-vec2(0.,.5));
  vec2 dist=span/max(abs(belt),vec2(.00001));
  float reach=min(dist.x,dist.y);
  float height=.1*clamp(-20.-cameraPosition.z-reach*belt.y,0.,8.);
  float horizon=el+atan(cameraPosition.y-height,max(.01,reach));
  sky=mix(edgeMist(belt),sky,smoothstep(.002,.062,horizon)*(1.-smoothstep(.091,.165,-el)));
 }
 gl_FragColor=vec4(sky,1.);
}`;
const airFS=`
varying vec3 worldP;
uniform sampler2D MeadowField;
uniform float mistStrength;
uniform float clockWind;
uniform sampler2D Cloud;
float hill(float z){return .1*clamp(-20.-z,0.,8.);}
float cover(vec3 p) {
 vec2 uv=p.xz*vec2(.018,.033)+vec2(.18,.32);
 vec3 sm=texture2D(Cloud,uv-vec2(.0055,.0021)*clockWind).rgb;
 vec3 curl=texture2D(Cloud,uv*1.76+vec2(-.014,.003)*clockWind+.153*sm.rg+vec2(.016,.061)*p.y).rgb;
 float rise=p.y-hill(p.z);
 float apron=smoothstep(11.,21.,max(abs(p.x)*1.32,abs(p.z+1.)));
 float mass=dot(sm.rg,vec2(.51,.15))+.34*curl.g;
 float h=.12+mass*.58+sm.b*.24;
 float layer=exp(-2.90*abs(rise-h)/(.26+sm.g*1.26));
 return layer*smoothstep(.28,.72,mass)*(.057+.943*apron);
}
// Integrate low swirls along the visible portion of the ray. All samples stop at the actual surface.
// World-space rolling ground fog. Intersect two broad annuli around the basin.
// A soft depth stop prevents a haze band from appearing on the near side of a stone.
float ribbon(vec3 dir,float limit,float radius,float seed){
 vec2 origin=cameraPosition.xz;
 float slope=max(dot(dir.xz,dir.xz),.0001);
 float along=dot(origin,dir.xz);
 float hit=(sqrt(max(along*along+slope*(radius*radius-dot(origin,origin)),0.))-along)/slope;
 vec3 p=cameraPosition+dir*hit;
 float ht=p.y-hill(p.z);
 float mask=smoothstep(hit-2.7,hit+3.3,limit)*(1.-smoothstep(1.7,3.8,abs(ht)));
 if(mask<.001)return 0.;
 vec2 q=vec2(p.x*.018+p.z*.009,ht*.113+p.z*.023)+seed;
 vec3 curl=texture2D(Cloud,q-vec2(.011,.0013)*clockWind).rgb;
 vec3 knots=texture2D(Cloud,q*1.43-.178*curl.gr-vec2(.017,.0013)*clockWind).rgb;
 float height=.11+1.09*curl.x+.48*knots.g;
 float wisps=.48*curl.g+.32*knots.r+.20*curl.b;
 return mask*exp(-abs(ht-height)*1.4)*smoothstep(.29,.8,wisps);
}
vec3 fogToSurface(vec3 col,vec3 p) {
 vec3 eye=cameraPosition-p;
 float len=max(length(eye),.01);
 float far=smoothstep(34.,65.,len);
 col=mix(col,vec3(.09,.047,.148),min(.94, .000023*len*len+.52*far));
 float bank=smoothstep(9.,16.5,length(p.xz));
 if(bank<.001||min(p.y,cameraPosition.y)>4.)return col;
 float path=min(len,17.);
 vec3 march=eye*(path/len);
 float t=cover(p+.085*march)+cover(p+.34*march)+cover(p+.67*march);
 float fog=bank*(1.-exp(-path*.049*t));
 vec3 haze=vec3(.143,.08,.235);
 float sheet=ribbon(-eye/len,len,19.4,.64);
 if(dot(p.xz,p.xz)>23.*23.)sheet+=.92*ribbon(-eye/len,len,27.2,.12);
 return mix(mix(col,haze,min(.8,fog*mistStrength)),vec3(.201,.128,.294),min(.64,.39*bank*sheet*mistStrength));
}`;
const grassColor=`
 vec2 meadow=worldP.xz;
 vec3 contact=texture2D(MeadowField,.5+meadow/64.).rgb;
 vec3 moss=texture2D(Cloud,meadow*.024).rgb;
 vec3 fleck=texture2D(Cloud,meadow*.164).rgb;
 vec3 grain=texture2D(map,mat2(.56,.83,-.83,.56)*vUv*.445,-.72).rgb;
 vec3 blades=mix(diffuseColor.rgb,grain,.76);
 blades*=mix(.85,1.15,smoothstep(.23,.74,fleck.g));
 float green=dot(blades,vec3(.18,.68,.14));
 float trail=smoothstep(.39,.85,contact.g*.61+.42*moss.g+.32*fleck.b-.20);
 float occlusion=1.-.79*contact.r;
 diffuseColor.rgb=mix(blades,green*vec3(.32,.93,.66),.76)*mix(.68,1.23,moss.g)*(.67+.65*fleck.r);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(2.48,1.77,1.42)*green,trail*.85);
 diffuseColor.rgb*=occlusion;
`;
const grassLight=`
 vec3 sight=normalize(worldP-cameraPosition);
 float streak=exp(-pow(abs(sight.x+.168)*6.5,2.))*smoothstep(.02,.3,-sight.y)*(1.-smoothstep(.34,.84,-sight.y));
 float wet=max(.016,green*1.28)*(.17+fleck.g*fleck.g*1.86)*(.24+1.41*moss.r);
 float shade=highMist(vec2(.37,.64)+vec2(worldP.x+4.,worldP.z+10.)*vec2(.0047,.003));
 gl_FragColor.rgb*=1.08-.24*shade;
 gl_FragColor.rgb+=vec3(.007,.008,.012)*occlusion;
 gl_FragColor.rgb+=occlusion*streak*(1.-.72*shade)*wet*vec3(.81,.46,1.13);
`;

// A single batch of short, windcombed blades. No per-frame CPU updates.
// 一叢一個三角面：底邊橫跨五份草葉圖，超過草高的上半截由著色器捨棄；uv.x 的十位數是草葉圖的第幾列。
const TUFT_SPAN=5;
function turf(scene,ground){
 if(S.gfx.mobile)return;
 const TURF=180;
 let seed=597632;const rnd=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
 let ps=[],uv=[],ids=[],normal=[];
 for(let i=0;i<TURF;i++){
  const x=(rnd()-.5)*26,z=9-rnd()*29;
  if((Math.abs(x)<4.5&&z>4.9)||(z<-17.5&&x>2&&x<11))continue;
  const a=(rnd()-.5)*1.74,h=.079+.084*rnd(),w=(.137+.235*rnd())*TUFT_SPAN;
  const dx=w*Math.cos(a),dz=w*Math.sin(a),k=ps.length/3;
  const row=Math.floor(rnd()*4)*10;
  for(const [side,y] of [[-1,0],[1,0],[0,2]]){
   ps.push(x+dx*side,y*h-.028,z+dz*side+.054*y);
   normal.push(0,1,0);uv.push(row+(.5+.5*side)*TUFT_SPAN,y);
  }
  ids.push(k,k+1,k+2);
 }
 const g=new T.BufferGeometry(),mat=ground.clone();
 g.setIndex(ids);
 for(const [name,data,n] of [['position',ps,3],['normal',normal,3],['uv',uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(data,n));
 mat.name='GrassBlade';mat.side=T.DoubleSide;mat.alphaTest=.26;surface(mat);
 let clump=new T.Mesh(g,mat);clump.receiveShadow=true;clump.renderOrder=1;scene.add(clump);
}
// 合併過的石材與鐵件（merged）：蠟燭那一格的編號是 1，不加月光的輪廓亮邊
function surface(m,merged){
 const tuft=m.name==='GrassBlade',lawn=tuft||m.name==='HeatherGround',weed=m.name==='MoorWeeds';
 if(!merged)m.envMapIntensity=0; // 夜間環境反射仍留給角色，石材與草地由墓園本身的月光著色。
 if(weed||tuft)m.userData.moves=true;
 if(m.map)m.map.anisotropy=lawn?4:2;
 if(m.name==='GatePiercework')m.map.wrapS=m.map.wrapT=T.ClampToEdgeWrapping;
 if(m.name==='GateFence')m.map.wrapT=T.ClampToEdgeWrapping;
 if(m.alphaTest>0)m.alphaToCoverage=true;
 if(m.name==='MoorTwigs'||weed)m.side=T.DoubleSide;
 if(lawn)m.roughness=1;
 m.customProgramCacheKey=()=>'veilmoor-'+(tuft?'tussocks':lawn?'meadow':weed?'grass':m.name==='Wax'?'wax':'stone');
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,U);
  shader.vertexShader='uniform float clockWind; varying vec3 worldP;\n'+shader.vertexShader.replace('#include <project_vertex>',`
  worldP=(modelMatrix*vec4(transformed,1.)).xyz;
  ${weed?`float tip=(1.-uv.y)*(1.-uv.y);
  float sway=sin(2.14*clockWind+worldP.x*1.27+worldP.z*.44)*.66+sin(clockWind*3.16+worldP.z*2.3)*.34;
  transformed.x+=.052*sway*tip;`:''}
  #include <project_vertex>`);
  if(tuft)shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
   transformed.x+= .021*max(position.y*5.,.0)*sin(1.4*clockWind+position.x*1.35+position.z*1.67);
   #include <project_vertex>`);
  let fragment=airFS;
  if(lawn)fragment=weather+edgeMist+airFS.replace('uniform float clockWind;','').replace('uniform sampler2D Cloud;','');
  if(tuft)fragment='uniform sampler2D Tuft;\n'+fragment;
  const base=tuft?`
   vec2 terrain=worldP.xz/4.55;
   float lane=floor(vUv.x*.1),along=vUv.x-lane*10.;
   if(vUv.y>1.)discard;
   vec2 blade=texture2D(Tuft,vec2(along,(lane+min(vUv.y,.98))*.25),-.97).rg;
   diffuseColor=vec4(texture2D(map,terrain).rgb,blade.g*smoothstep(.0,.25,min(along,${TUFT_SPAN}.-along)));
   if(blade.g<.235)discard;
   float glitter=blade.r/max(blade.g,.16);
   `:'#include <map_fragment>';
  if(tuft||weed)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif(!gl_FrontFacing)normal=-normal;');
  shader.fragmentShader=fragment+'\n'+shader.fragmentShader.replace('#include <map_fragment>',base+'\n'+(tuft?grassColor.replace('vUv','terrain')+'\ndiffuseColor.rgb*=.63+1.30*glitter;':lawn?grassColor:'')).replace('#include <fog_fragment>',`
   ${lawn?grassLight:''}
   float baseHeight=worldP.y-hill(worldP.z);
   ${tuft?'gl_FragColor.rgb*=.81+.77*glitter;':''}
   ${(!lawn&&!weed&&m.name!=='Wax')?`
   ${merged?'if(sTag<.5){':'{'}
   float rim=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),3.);
   vec3 wn=inverseTransformDirection(normal,viewMatrix);
   float grazing=smoothstep(-.44,.62,dot(wn,normalize(vec3(-.34,.48,-1.))));
   gl_FragColor.rgb+=rim*grazing*vec3(.177,.104,.218)*(.3+diffuseColor.rgb);
   gl_FragColor.rgb*=mix(.45,1.,smoothstep(-.12,.78,baseHeight));
   }`:''}
   float embers=${lawn?'contact.b':'texture2D(MeadowField,.5+worldP.xz/64.).b'};
   gl_FragColor.rgb+=vec3(.53,.16,.034)*embers*exp(-abs(baseHeight-.22)*1.94)*(.49+diffuseColor.rgb);
   gl_FragColor.rgb*=${lawn?'vec3(.85,1.,1.)':weed?'vec3(.41,.53,.57)':m.name==='Wax'?'vec3(1.)':merged?'(sTag<.5?vec3(.56,.57,.71):vec3(1.))':'vec3(.56,.57,.71)'};
   gl_FragColor.rgb=fogToSurface(gl_FragColor.rgb,worldP);
   ${m.name==='HeatherGround'?`float outer=max(abs(worldP.x)*1.32,max(-worldP.z,worldP.z*1.4));
   if(outer>29.)gl_FragColor.rgb=mix(gl_FragColor.rgb,edgeMist(normalize(worldP.xz-cameraPosition.xz)),smoothstep(29.,46.,outer));`:''}
  `);
 };
}
function candles(scene) {
 const coords=[
  [-9.43,0.794,-27.94,0.164,0.061],
  [-9.531,0.7847,-27.8475,0.188,0.055],
  [-9.413,0.8,-28.133,0.125,0.047],
  [-9.2856,0.7752,-27.7517,0.197,0.053],
  [-1.85,0.8,-28.0,0.12,0.054],
  [-1.951,0.7907,-27.9075,0.145,0.045],
  [-1.833,0.8,-28.193,0.197,0.052],
  [-11.94,0,-19.33,0.156,0.051],
  [-12.041,0,-19.2375,0.276,0.062],
  [-11.923,0,-19.523,0.148,0.04],
  [-13.51,0,-11.28,0.142,0.059],
  [-13.611,0,-11.1875,0.151,0.049],
  [-13.493,0,-11.473,0.245,0.051],
  [-13.3656,0,-11.0917,0.142,0.057],
  [-12.97,0,-4.87,0.235,0.06],
  [-13.071,0,-4.7775,0.179,0.048],
  [12.48,0,-18.33,0.131,0.05],
  [12.379,0,-18.2375,0.25,0.057],
  [12.497,0,-18.523,0.274,0.044],
  [12.6244,0,-18.1417,0.188,0.044],
  [12.86,0,-10.26,0.261,0.053],
  [12.759,0,-10.1675,0.275,0.048],
  [12.877,0,-10.453,0.244,0.059],
  [13.12,0,-4.19,0.147,0.044],
  [13.019,0,-4.0975,0.187,0.041],
  [13.137,0,-4.383,0.258,0.052],
  [2.44,0,-19.87,0.301,0.057],
  [2.339,0,-19.7775,0.303,0.046],
  [2.457,0.0063,-20.063,0.237,0.054],
  [2.5844,0,-19.6817,0.227,0.059],
  [7.31,0,-18.13,0.233,0.057],
  [7.209,0,-18.0375,0.263,0.043],
  [7.327,0,-18.323,0.198,0.058],
  [-12.75,0,4.7,0.222,0.042],
  [-12.851,0,4.7925,0.205,0.045],
  [-12.733,0,4.507,0.207,0.056],
  [12.75,0,4.2,0.295,0.053],
  [12.649,0,4.2925,0.294,0.041],
  [12.767,0,4.007,0.248,0.052]
 ];
 const positions=[],size=[];
 coords.forEach(([x,y,z,h,r])=>{positions.push(x,y+h+.053,z);size.push(.60+1.70*r)});
 for(const [x,y,z] of [[4.08282,1.82,-22.08683],[7.82868,1.82,-20.27738]]){
  positions.push(x-.12,y,z+.18);size.push(2.30)
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geo.setAttribute('scaleFlame',new T.Float32BufferAttribute(size,1));
 scene.add(new T.Points(geo,new T.ShaderMaterial({
  uniforms:U,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  vertexShader:`uniform float clockTime,screenY;
   attribute float scaleFlame;varying float power;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    float seed=dot(position,vec3(17.,18.6,7.7));
    power=.9+.081*sin(seed+7.4*clockTime)+.065*sin(seed*3.17+14.2*clockTime);
    gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(.82*scaleFlame*screenY*projectionMatrix[1][1]*power/max(-p.z,.4),2.,256.);
   }`,
  fragmentShader:`varying float power;
   void main(){
    vec2 v=gl_PointCoord-.5;
    float d=length(v);
    float core=length(v*vec2(2.3,1.));
    vec3 flame=vec3(4.8,2.46,.72)*(1.-smoothstep(.014,.061,core));
    flame+=vec3(1.32,.329,.055)*exp(-d*16.);
    flame+=vec3(.095,.021,.005)*exp(-6.5*d);
    gl_FragColor=vec4(flame*power,1.-smoothstep(.27,.5,d));
   }`
 })));
}

// 以同一組場景資源持續使用，離開墓園後根節點隱藏，無額外燈光或更新。
veilmoor.build=function(scene){
 const root=S.assets.models.veilmoor.scene;
 root.name='veilmoor';
 for(const key of ['Night','Cloud','Moon','Distant','MeadowField','Tuft']){
  const tex=S.assets.tex['det_veilmoor_'+key];
  tex.flipY=key!=='MeadowField';
  tex.anisotropy=1;
  tex.wrapS=(key==='Moon'||key==='MeadowField')?T.ClampToEdgeWrapping:T.RepeatWrapping;
  tex.wrapT=key==='Cloud'?T.RepeatWrapping:T.ClampToEdgeWrapping;
  U[key]={value:tex};
 }
 U.clockWind={value:0};U.clockTime={value:0};
 U.mistStrength={value:1};U.screenY={value:S.gfx.h};
 root.traverse(o=>{
  if(!o.isMesh)return;
  const m=o.material;
  o.receiveShadow=true;
  o.castShadow=!['HeatherGround','MoorWeeds','MoorTwigs','Wax'].includes(m.name);
  if(S.perf.on&&m.name==='HeatherGround')o.renderOrder=10;
  surface(m);
 });
 const sky=new T.Mesh(new T.BoxGeometry(4,4,4),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:U,vertexShader:skyVS,fragmentShader:skyFS}));
 sky.name='VeilmoorSky';sky.frustumCulled=false;sky.renderOrder=40;
 root.add(sky);
 turf(root,root.getObjectByName('HeatherGround').material);
 candles(root);
 // 階梯、扶手、銅甕和藤蔓跟著一起合批，但排在最後：隱藏露台時，影子、深度、色彩都只畫到它們之前。
 terrace.name='VeilmoorTerrace';
 terrace.add(...root.children.filter(o=>o.name.startsWith('Terrace_')));
 root.add(terrace);
 // 不透明的石材、鐵件、樹幹、蠟燭一種；鏤空的枯枝、柵欄、鐵花一種。草、草地、天空各自一種
 const lit={};surface(lit,true);
 const solid=o=>!/^(HeatherGround|GrassBlade|MoorWeeds)$/.test(o.material.name);
 S.slotmat.scene(root,[
  {key:'veilmoor-stone',pick:o=>solid(o)&&!(o.material.alphaTest>0),tag:m=>m.name==='Wax'?1:0,hook:lit.onBeforeCompile},
  {key:'veilmoor-lace',order:-.5,pick:o=>solid(o)&&o.material.alphaTest>0,hook:lit.onBeforeCompile}
 ]);
 showTerrace=S.perf.mergeStatic(root,terrace);
 scene.add(root);
 return root;
};

veilmoor.light=function(e,scene,nightMap){
 e.moon.color.setHex(0xe9cdff);e.moon.intensity=2.11;
 e.moon.position.set(-11.2,23,-47);
 e.hemi.color.setHex(0xdac4ff);e.hemi.groundColor.setHex(0x897aa1);e.hemi.intensity=1.07;
 e.fill.color.setHex(0xb6ccff);e.fill.intensity=.35;
 e.torchLights.forEach(({L},i)=>{
  const lamp=lamps[i];
  if(lamp)L.position.fromArray(lamp);
  L.intensity=lamp?lamp[3]:0;
 });
 scene.environment=nightMap;
 scene.background.setHex(0x261433);
 scene.fog.color.setHex(0x765694);
 scene.fog.density=fogDensity;
};

veilmoor.update=function(t){
 // 跟巫師同步進出鏡。古龍落在拉霸機時，低機位會退進階梯下方。
 const near=!(S.cam.shot.w>.02 && S.cam.position.z<S.CFG.wizard.z+2.6);
 if(showTerrace)showTerrace(near);else terrace.visible=near;
 U.clockWind.value=t;U.clockTime.value=t;U.screenY.value=S.gfx.h;
 U.mistStrength.value=Math.min(2.5,S.gfx.scene.fog.density/fogDensity);
 S.env.torchLights.forEach(({L},i)=>{
  if(lamps[i])L.intensity=lamps[i][3]*(1+.047*Math.sin(6*t+i*2.1)+.039*Math.sin(10*t+.834*i));
 });
};
})();
