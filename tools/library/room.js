'use strict';
/* 主鏡頭從 +Z 看往書座。看不到的面由 build.js 依錄下的鏡位刪掉，這裡照完整的形狀寫就好。
 * 線板、嵌線、凸唇寫成 bands.js 裡的一組飾條，畫在同一片面上。 */
module.exports=function room({box,quad,face,tower,slat,books}){
  const PI=Math.PI, up=[0,1,0], front=[0,0,1];
  const wall=(m,x0,x1,y0,y1,z,uv)=>quad(m,[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z],uv);
  const tile=(m,x0,x1,z0,z1,y)=>face(m,[[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]],up);
  tile('floor',-24,24,-25.5,32,0);
  tile('dark',-24,24,-35,32,20);
  wall('dark',24,-24,0,20,31.5);
  // 石階：每一級一片踢面（陰影線與凸唇是飾條）、一片踏面。
  function stairs(from,to,z,depth,h,count,base=0){
    for(let i=0;i<count;i++){
      const y=base+(i+1)*h,z0=z-i*depth;
      face('riser',[[from,y,z0+.03],[to,y,z0+.03],[to,y-h,z0+.03],[from,y-h,z0+.03]],front,[0,h],(i*7.3+base*9)%26);
      tile('stone',from,to,z0-depth+.03,z0+.03,y);
    }
  }
  stairs(-10.7,10.7,-21.3,.525,2.45/8,8);
  tile('stone',-22,22,-35,-25.47,2.45);
  tower('dais',0,-28,7.54,4.25,2.45,2.91,{top:'dark'});
  const wz=-34.3,r=5.95,cy=8.52;
  const arc=(x,y,z,R,i,n)=>[x+R*Math.cos(i*PI/n),y+R*Math.sin(i*PI/n),z];
  wall('view',-22,22,-6,26,-62,[[0,1],[1,1],[1,0],[0,0]]);
  // 後牆的窗洞：邊緣藏在拱框後面，五段就夠。
  for(let i=0;i<5;i++){
    const p=arc(0,cy,wz,6.38,i,5),q=arc(0,cy,wz,6.38,i+1,5);
    quad('wood',q,p,[p[0],20,wz],[q[0],20,wz]);
  }
  // 立面拱券。最內圈是實際開孔，使用更遠處的景片形成窗外視差。
  function arch(x,y,z,ri,ro,m,depth,steps,inside){
    for(let i=0;i<steps;i++){
      const a=[arc(x,y,z,ri,i,steps),arc(x,y,z,ri,i+1,steps),arc(x,y,z,ro,i+1,steps),arc(x,y,z,ro,i,steps)];
      face(m,a,front,[0,ro-ri]);
      if(depth){
        const mid=arc(0,0,0,-1,i+.5,steps);
        face(inside||m,[a[0],a[1],arc(x,y,z-depth,ri,i+1,steps),arc(x,y,z-depth,ri,i,steps)],mid);
      }
    }
  }
  arch(0,cy,wz+.2,r-.23,r+.53,'arch',.52,17,'dark');
  wall('dark',-6.4,6.4,0,3.42,wz+.03);
  box('amber',0,3.49,wz,12.9,.19,.78);
  for(let i=-3;i<=3;i++){
    const x=i*1.48,y=cy+.02;
    box('dark',x,(y+3.54)/2,wz-.03,i%2 ? .07 : .128,y-3.54,.16);
  }
  for(const y of [5.92,cy])box('dark',0,y,wz-.11,2*r,.086,.13);
  // 雙拱窗框和中央立梃，採同心圓弧形成大片透光面。
  for(const s of [-1,1]){
    arch(s*2.93,cy,wz-.06,2.814,2.96,'dark',0,13);
    box('dark',s*2.93,cy+1.43,wz-.04,.073,2.86,.097);
  }
  box('dark',0,cy+2.83,wz-.05,.12,5.7,.14);
  for(const sign of [-1,1]){
    const block=(mat,x,y,z,w,h,d)=>box(mat,sign*x,y,z,w,h,d);
    const stack=(mat,x,z,w,d,y0,y1,o)=>tower(mat,sign*x,z,w,d,y0,y1,o);
    const stick=(mat,x,y0,y1,z,r,r2)=>slat(mat,[sign*x,y0,z],[sign*x,y1,z],r,r2);
    /* 後牆的立柱：兩側是真的面，正面只有一整片，木條、溝槽、黃銅嵌線由 js/library.js 畫上去（uv 的 u = 60 或 62 ＋離中線的公尺數）。
     * 從遊戲鏡頭看，後牆 3 公分才 1 個像素；凸出來的細木條、嵌線做成模型會斷成一段一段的亮點。 */
    const post=(mat,look,x,y0,y1,z0,z1,half,zone)=>{
      for(const s of [-1,1]){
        const X=sign*x+s*half;
        face(mat,[[X,y0,z0],[X,y0,z1],[X,y1,z1],[X,y1,z0]],[s,0,0]);
      }
      const l=sign*x-half,r=sign*x+half;
      quad(look,[l,y0,z1],[r,y0,z1],[r,y1,z1],[l,y1,z1],
        [[zone-half,y0*.1],[zone+half,y0*.1],[zone+half,y1*.1],[zone-half,y1*.1]]);
    };
    // 背牆書廊與圓拱內側的暗凹龕
    wall('dark',sign*5.93,sign*23.2,0,20,-34.71);
    face('wood',[[sign*6.005,.8,-34.415],[sign*11.855,.8,-34.415],[sign*11.855,15,-34.415],[sign*6.005,15,-34.415]],front);
    face('dark',[[sign*6.895,3.58,-34.105],[sign*11.525,3.58,-34.105],[sign*11.525,10.5,-34.105],[sign*6.895,10.5,-34.105]],front);
    {
      const p=i=>arc(sign*9.21,10.96,-34.08,2.3,i,5), base=[10.45,10.45];
      quad('dark',p(0),p(1),[p(1)[0],10.45,-34.08],[p(0)[0],10.45,-34.08]);
      quad('dark',p(1),p(2),[p(2)[0],10.45,-34.08],[p(1)[0],10.45,-34.08]);
      quad('dark',p(2),p(3),[p(3)[0],10.45,-34.08],[p(2)[0],10.45,-34.08]);
      quad('dark',p(3),p(4),[p(4)[0],10.45,-34.08],[p(3)[0],10.45,-34.08]);
      quad('dark',p(4),p(5),[p(5)[0],10.45,-34.08],[p(4)[0],10.45,-34.08]);
    }
    for(const col of [7.054,11.366]) post('amber','amber',col,3.98,10.98,-34.105,-33.80,.113,62);
    arch(sign*9.21,10.96,-33.95,2.10,2.39,'niche',.16,11,'amber');
    block('amber',9.21,4.81,-33.97,4.55,.16,.32);
    const rear=(t,h)=>[sign*(12.54+8.65*t),h,-34.10];
    books(rear,2.52,5.55,6,2,8.65,0);
    books(rear,8.35,9.8,10,4,8.65,0);
    for(const x of [6.42,12.07,21.46]){
      post('dark','wood',x,0,20,-34.445,-32.87,.56,60);
      stack('plinth',x,-33.46,1.46,1.75,2.445,3.80,{top:'wood'});
      stack('collar',x,-33.46,1.43,1.75,7.91,8.365,{top:'amber',bottom:'dark'});
    }
    // 後廊的樓板：欄杆那一段的前緣有黃銅線，其餘藏在樓梯平台後面。
    const y0=7.745,y1=8.295,zf=-32.21;
    face('ledge',[[sign*12.36,y0,zf],[sign*16.2,y0,zf],[sign*16.2,y1,zf],[sign*12.36,y1,zf]],front,[0,y1-y0]);
    face('dark',[[sign*16.2,y0,zf],[sign*21.52,y0,zf],[sign*21.52,y1,zf],[sign*16.2,y1,zf]],front);
    face('dark',[[sign*12.36,y0,zf],[sign*21.52,y0,zf],[sign*21.52,y0,-34.89],[sign*12.36,y0,-34.89]],[0,-1,0]);
    block('amber',14.28,9.27,-32.17,3.90,.096,.15);
    for(let j=0;j<7;j++)stick('bronze',12.65+j*.53,8.30,9.24,-32.18,.042);
    // 沿牆展示架延伸至表演鏡頭背後。
    const back=-34.52, run=7.91;
    face('black',[[sign*23.01,0,back],[sign*23.01,0,back+8*run],[sign*23.01,20,back+8*run],[sign*23.01,20,back]],[-sign,0,0]);
    for(let i=0;i<8;i++){
      const z=back+i*run,focus=i<4;
      if(focus){
        const at=(t,h)=>[sign*22.40,h,z+t*run];
        books(at,1.85,6.01,7,i+1,run,1);
        books(at,8.32,8.52,9,i+4,run,1);
        // 立板：木邊、中間一條琥珀色凸板。
        const X=sign*21.80;
        face('pilaster',[[X,0,z-.295],[X,18,z-.295],[X,18,z+.295],[X,0,z+.295]],[-sign,0,0],[0,.59]);
        for(const s of [-1,1])face('wood',[[X,0,z+s*.295],[sign*22.82,0,z+s*.295],[sign*22.82,18,z+s*.295],[X,18,z+s*.295]],[0,0,s]);
      }else{
        const at=(t,h)=>[sign*22.63,h,z+t*run];
        quad('shelf',at(0,2),at(1,2),at(1,8),at(0,8),[[0,1],[1,1],[1,0],[0,0]]);
        quad('shelf',at(0,8.2),at(1,8.2),at(1,16),at(0,16),[[0,1],[1,1],[1,0],[0,0]]);
        block('wood',22.34,9,z,.96,18,.59);
      }
    }
    {
      // 側廊：樓板、飾條與扶手四格連成一條。
      const z0=back,z1=back+4*run,X=sign*19.65,B=sign*22.7,lo=7.725,hi=8.40,rail=(x0,x1,ya,yb)=>{
        face('amber',[[sign*x0,ya,z0],[sign*x0,ya,z1],[sign*x0,yb,z1],[sign*x0,yb,z0]],[-sign,0,0]);
        for(const s of [-1,1])face('amber',[[sign*x0,s<0?ya:yb,z0],[sign*x0,s<0?ya:yb,z1],[sign*x1,s<0?ya:yb,z1],[sign*x1,s<0?ya:yb,z0]],[0,s,0]);
        face('amber',[[sign*x0,ya,z1],[sign*x1,ya,z1],[sign*x1,yb,z1],[sign*x0,yb,z1]],front);
      };
      face('deck',[[X,lo,z0],[X,lo,z1],[X,hi,z1],[X,hi,z0]],[-sign,0,0],[0,hi-lo]);
      face('deck',[[X,lo,z1],[B,lo,z1],[B,hi,z1],[X,hi,z1]],front,[0,hi-lo]);
      face('dark',[[X,lo,z0],[X,lo,z1],[B,lo,z1],[B,lo,z0]],[0,-1,0]);
      face('dark',[[X,hi,z0],[X,hi,z1],[B,hi,z1],[B,hi,z0]],up);
      rail(19.86,20.02,9.36,9.50);
      for(let i=0;i<4;i++)for(let j=0;j<11;j++)stick('bronze',19.94,8.38,9.38,back+i*run+(j+.5)*run/11,.064);
    }
    // 沿兩側走道接回前排的短階梯。最前端在怪物路徑的後方。
    const left=sign*10.7,right=sign*18.85;
    tile('stone',left,right,-25.5,-19.02,1.31);
    face('shade',[[left,0,-19.05],[right,0,-19.05],[right,1.31,-19.05],[left,1.31,-19.05]],front);
    stairs(sign*12.63,sign*16.94,-16.95,.35,1.31/6,6);
    stairs(left,right,-23.7,.36,1.14/5,5,1.31);
    stack('shade',11.09,-21.5,.79,4.96,0,2.25);
    stack('stone',11.09,-21.5,.92,4.98,2.24,2.38,{top:'stone',bottom:'stone'});
    stack('pier',11.10,-19.31,1.08,1.08,0,2.64);
    stack('wood',11.10,-19.31,1.18,1.13,2.635,2.845,{top:'wood',bottom:'wood'});
    const panel=(m,w,h,z)=>face(m,[[sign*(11.10-w/2),1.26-h/2,z],[sign*(11.10+w/2),1.26-h/2,z],[sign*(11.10+w/2),1.26+h/2,z],[sign*(11.10-w/2),1.26+h/2,z]],front);
    panel('shade',.732,1.90,-18.757);panel('stone',.60,1.78,-18.742);
    for(const x of [12.22,17.34]){
      stack('stub',x,-17.23,.80,.80,0,1.55);
      stack('stone',x,-17.23,.89,.89,1.545,1.695,{top:'stone',bottom:'stone'});
      stack('wood',x,-17.23,.73,.73,1.69,1.83,{top:'wood'});
      stack('shade',x,-18.45,.39,2.18,0,1.27);
      stack('stone',x,-18.45,.57,2.18,1.265,1.435,{top:'stone',bottom:'stone'});
    }
    block('shade',20.75,.72,-20.35,4.5,1.44,8.4);
    block('shade',20.56,1.18,-29.68,3.95,2.36,10.71);
    block('wood',20.70,2.39,-25.16,3.70,.12,.68);          // 只補石平台前緣到木平台之間；往後延伸會跟石板疊在同一個高度，互相閃
    stack('bench',20.69,-21.85,3.54,5.92,1.44,2.45,{top:'amber'});
    block('stone',18.12,1.47,-17.23,1.53,.31,.41);
    block('wood',18.12,2.37,-17.23,1.53,.145,.45);
    for(let j=0;j<3;j++)stick('shade',17.70+.47*j,1.59,2.32,-17.23,.10);
    block('wood',21.94,.82,7.68,1.64,1.64,47.9);
    for(const [x,z] of [[18.75,-25.67],[19.81,-17.15],[21.33,-9.29]]){
      stack('stone',x,z,2.28,2.28,0,.565,{top:'stone'});
      stack('shade',x,z,1.96,1.98,.565,2.60);
      stack('cap',x,z,2.10,2.10,2.59,2.955,{top:'wood',bottom:'stone'});
      stack('foot',x,z,1.68,1.68,2.95,3.685,{w1:1.54,d1:1.54,top:'amber'});
      // 柱身四面：直條飾板與中間的暗色凹板都是畫的。
      const h=.689;
      for(const [y0,y1,m] of [[3.68,11.80,'shaft'],[12.25,20,'bare']])for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const p=(s,y)=>[sign*x+dx*h+(dz?s*h:0),y,z+dz*h+(dx?s*h:0)];
        face(m,[p(-1,y0),p(-1,y1),p(1,y1),p(1,y0)],[dx,0,dz],[0,1.35]);
      }
      stack('crown',x,z,1.64,1.64,11.79,12.26,{w1:1.85,d1:1.85,top:'amber',bottom:'bronze'});
    }
    // 兩組階前欄杆，以斜面銜接踏級。
    const pos=(f,y,d=0)=>[sign*(10.66+d),f*2.45+y,-21.2-4.32*f];
    for(const s of [-1,1])face('shade',[pos(0,0,s*.26),pos(1,0,s*.26),pos(1,.46,s*.26),pos(0,.46,s*.26)],[sign*s,0,0]);
    face('stone',[pos(0,.46,-.27),pos(1,.46,-.27),pos(1,.46,.27),pos(0,.46,.27)],up);
    for(const s of [-1,1])face('handrail',[pos(0,.95,s*.075),pos(1,.95,s*.075),pos(1,.75,s*.075),pos(0,.75,s*.075)],[sign*s,0,0],[0,.2]);
    face('amber',[pos(0,.95,-.075),pos(1,.95,-.075),pos(1,.95,.075),pos(0,.95,.075)],up);
    for(let i=0;i<=7;i++)slat('bronze',pos(i/7,.46),pos(i/7,.80),.052);
    block('shade',10.66,.50,-21.19,.69,1,.68);
    block('amber',10.66,1.04,-21.19,.78,.10,.74);
    block('bronze',10.66,3.32,-25.48,.55,.18,.64);
  }
};
module.exports.terrace=({box,tower,lathe})=>{
  tower('dark',0,10.65,11,4.27,0,2.5);
  tower('stone',0,10.65,11,4.28,2.5,2.75,{top:'stone'});
  box('bronze',0,2.762,8.68,11,.024,.087);
  for(const x of [-1.56,1.56]){
    tower('wood',x,8.96,.67,.67,2.75,2.87,{top:'wood'});
    tower('dark',x,8.96,.51,.51,2.87,3.19);
    tower('brazier',x,8.96,.56,.56,3.185,3.36,{w1:.63,d1:.63,top:'dark',bottom:'bronze'});
    lathe([x,8.96],13,[[.246,3.35,'bronze'],[.095,3.475,'bronze'],[.24,3.56,'bronze'],[.325,3.655,'gold'],[.33,3.684,'iron'],[.001,3.59]]);
  }
};
/* 浮書：一本六片面。紙口、書溝、銅箍都由 js/library.js 的 folios 畫，每本的旋轉中心由 shader 使用同一組座標。 */
module.exports.books=({box})=>{
  for(const [i,[x,y,z]] of [[-10.65,10.6,-30],[-8.37,8.72,-29.35],[8.46,8.62,-29.64],[10.86,10.68,-31]].entries()){
    const size=(i===1||i===2) ? .87 : 1;
    box(['wine','jade','wood','navy'][i],x,y,z,1.52*size,.443,1.84*size);
  }
};
