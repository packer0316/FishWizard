'use strict';
// 主鏡頭從 +Z 看往書座。書牆的層板與書脊分開建，縮圖也能保留陰影層次。
module.exports=function room({box,quad,rod,side}){
  const PI=Math.PI;
  const wall=(m,x0,x1,y0,y1,z,uv)=>quad(m,[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z],uv);
  const tile=(m,x0,x1,z0,z1,y)=>quad(m,[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]);
  tile('floor',-24,24,-25.5,32,0);
  tile('dark',-24,24,-35,32,20);
  wall('dark',24,-24,0,20,31.5);
  // 石階的每一級用陰影線、踢板、凸唇和踏面組成。
  function stairs(from,to,z,depth,h,count,base=0){
    for(let i=0;i<count;i++){
      const y=base+(i+1)*h,z0=z-i*depth;
      wall('shade',from,to,y-h,y-.079,z0);
      wall('dark',from,to,y-.079,y-.04,z0+.008);
      wall('stone',from,to,y-.04,y,z0+.042);
      tile('stone',from,to,z0-depth,z0+.042,y);
    }
  }
  stairs(-10.7,10.7,-21.3,.525,2.45/8,8);
  tile('stone',-22,22,-35,-25.5,2.45);
  box('dark',0,2.52,-28,7.58,.14,4.28);
  box('wood',0,2.69,-28,7.42,.2,4.13);
  box('gold',0,2.81,-28,7.48,.08,4.19);
  box('dark',0,2.88,-28,7.57,.06,4.26);
  // 立面拱券。最內圈是實際開孔，使用更遠處的景片形成窗外視差。
  function arch(x,y,z,ri,ro,m,depth,steps=20){
    const at=(i,r,d)=>[x+r*Math.cos(i*PI/steps),y+r*Math.sin(i*PI/steps),z+d];
    for(let i=0;i<steps;i++){
      quad(m,at(i,ri,0),at(i,ro,0),at(i+1,ro,0),at(i+1,ri,0));
      if(depth)quad(m,at(i,ri,-depth),at(i,ri,0),at(i+1,ri,0),at(i+1,ri,-depth));
    }
  }
  const wz=-34.3,r=5.95,cy=8.52;
  wall('view',-22,22,-6,26,-62,[[0,1],[1,1],[1,0],[0,0]]);
  for(let i=0;i<24;i++){
    const a=i*PI/24,b=(i+1)*PI/24;
    const p=[r*Math.cos(a),cy+r*Math.sin(a),wz],q=[r*Math.cos(b),cy+r*Math.sin(b),wz];
    quad('wood',q,p,[p[0],20,wz],[q[0],20,wz]);
  }
  arch(0,cy,wz+.13,r-.12,r+.52,'dark',.46,24);
  arch(0,cy,wz+.24,r+.13,r+.275,'gold',0,24);
  arch(0,cy,wz+.28,r+.27,r+.53,'amber',.17,24);
  arch(0,cy,wz+.12,r-.23,r-.115,'bronze',.18,24);      // 跟外圈木框相接：留縫會露出一條細亮線，遠看斷成一段一段
  wall('dark',-6.4,6.4,0,3.42,wz+.03);
  box('amber',0,3.49,wz,12.9,.19,.78);
  for(let i=-3;i<=3;i++){
    const x=i*1.48,y=cy+.02;
    box('dark',x,(y+3.54)/2,wz-.03,i%2 ? .07 : .128,y-3.54,.16);
  }
  for(const y of [5.92,cy])box('dark',0,y,wz-.11,2*r,.086,.13);
  // 雙拱窗框和中央立梃，採同心圓弧形成大片透光面。
  for(const s of [-1,1]){
    arch(s*2.93,cy,wz-.06,2.814,2.96,'dark',.074,18);
    box('dark',s*2.93,cy+1.43,wz-.04,.073,2.86,.097);
  }
  box('dark',0,cy+2.83,wz-.05,.12,5.7,.14);
  // 每個書櫃有獨立深度的實木框線，書本由同一張六層圖集分段取樣。
  const rows=[.008,.176,.345,.508,.675,.835,.994];
  function shelves(at,y,h,n,bay){
    for(let j=0;j<n;j++){
      const k=(j+bay*3+Math.floor(bay/2))%6;
      const a=y+j*h/n,b=a+h/n,offset=(j*3+bay*7)%11*.019;
      const left=offset,right=offset+.79;
      const [u,v]=(j+bay)%2?[left,right]:[right,left];
      quad('shelf',at(0,a,0),at(1,a,0),at(1,b,0),at(0,b,0),
        [[u,rows[k+1]],[v,rows[k+1]],[v,rows[k]],[u,rows[k]]]);
      quad('wood',at(0,a,.23),at(1,a,.23),at(1,a+.08,.23),at(0,a+.08,.23));
      quad('amber',at(0,a+.08,.23),at(1,a+.08,.23),at(1,a+.08,0),at(0,a+.08,0));
    }
  }
  for(const sign of [-1,1]){
    const block=(mat,x,y,z,w,h,d)=>box(mat,sign*x,y,z,w,h,d);
    const beam=(mat,x,y0,y1,z,r,n=6)=>rod(mat,[sign*x,y0,z],[sign*x,y1,z],r,n);
    /* 後牆的立柱：兩側是真的面，正面只有一整片，木條、溝槽、黃銅嵌線由 js/library.js 畫上去（uv 的 u = 60 或 62 ＋離中線的公尺數）。
     * 從遊戲鏡頭看，後牆 3 公分才 1 個像素；凸出來的細木條、嵌線做成模型會斷成一段一段的亮點。 */
    const post=(mat,face,x,y0,y1,z0,z1,half,zone)=>{
      for(const s of [-1,1]){
        const X=sign*x+s*half,a=s>0?z1:z0,b=s>0?z0:z1;
        side(mat,[X,y0,a],[X,y0,b],[X,y1,b],[X,y1,a]);
      }
      const l=sign*x-half,r=sign*x+half;
      quad(face,[l,y0,z1],[r,y0,z1],[r,y1,z1],[l,y1,z1],
        [[zone-half,y0*.1],[zone+half,y0*.1],[zone+half,y1*.1],[zone-half,y1*.1]]);
    };
    // 背牆書廊與圓拱內側的暗凹龕
    wall('dark',sign*5.93,sign*23.2,0,20,-34.71);
    block('wood',8.93,7.9,-34.53,5.85,14.2,.23);
    block('dark',9.21,7.38,-34.27,4.63,7.6,.33);
    for(let j=0;j<16;j++){
      const point=i=>[sign*9.21+2.25*Math.cos(PI*i/16),10.96+2.25*Math.sin(PI*i/16),-34.08];
      const p=point(j),q=point(j+1);
      quad('dark',p,q,[q[0],10.45,q[2]],[p[0],10.45,p[2]]);
    }
    for(const col of [7.054,11.366]){
      post('amber','amber',col,3.98,10.98,-34.105,-33.80,.113,62);
    }
    arch(sign*9.21,10.96,-33.99,2.14,2.39,'amber',.27);
    arch(sign*9.21,10.96,-33.91,2.10,2.15,'gold',0);
    block('amber',9.21,4.81,-33.97,4.55,.16,.32);
    shelves((t,h,d)=>[sign*(12.54+8.65*t),h,-34.33+d],2.52,5.55,6,2);
    shelves((t,h,d)=>[sign*(12.54+8.65*t),h,-34.33+d],8.35,9.8,10,4);
    for(const x of [6.42,12.07,21.46]){
      post('dark','wood',x,0,20,-34.445,-32.87,.56,60);
      // 上下相接、不重疊：正面都在同一個平面，疊到就會互相閃。金色那圈外凸 8 公分，頂面大半藏在木座裡，不會露出一條細亮線。
      for(const [h,w,t,m,d] of [[2.875,1.51,.86,'shade'],[3.37,1.56,.13,'stone'],[3.6175,1.28,.365,'wood'],[3.72,1.32,.078,'gold',.16],[8.0925,1.41,.365,'dark'],[8.32,1.49,.089,'amber']])
        block(m,x,h,-33.46,w,t,1.75+(d||0));
    }
    block('dark',16.94,8.02,-33.55,9.16,.55,2.68);
    block('gold',14.28,8.23,-32.185,3.84,.072,.094);
    block('amber',14.28,9.27,-32.17,3.90,.096,.15);
    for(let j=0;j<7;j++)beam('bronze',12.65+j*.53,8.30,9.25,-32.18,.049,4);
    // 沿牆展示架延伸至表演鏡頭背後。
    const back=-34.52, run=7.91;
    for(let i=0;i<8;i++){
      const z=back+i*run,focus=i<4;
      const at=(t,h,d)=>[sign*(22.63-d),h,z+t*run];
      quad('black',at(0,0,-.38),at(1,0,-.38),at(1,20,-.38),at(0,20,-.38));
      if(focus){
        shelves(at,1.85,6.01,7,i+1);
        shelves(at,8.32,8.52,9,i+4);
      }else{
        quad('shelf',at(0,2,0),at(1,2,0),at(1,8,0),at(0,8,0),[[0,1],[1,1],[1,0],[0,0]]);
        quad('shelf',at(0,8.2,0),at(1,8.2,0),at(1,16,0),at(0,16,0),[[0,1],[1,1],[1,0],[0,0]]);
      }
      block('wood',22.34,9,z,.96,18,.59);
      if(!focus)continue;
      block('amber',21.98,9,z,.53,18,.34);
      block('dark',21.25,8,z+run/2,2.94,.55,run);
      block('amber',19.82,8.31,z+run/2,.39,.18,run);
      block('bronze',19.72,8.04,z+run/2,.12,.086,run);
      block('amber',19.94,9.43,z+run/2,.16,.14,run);
      for(let j=0;j<11;j++)beam('bronze',19.94,8.32,9.42,z+(j+.5)*run/11,.073,4);
    }
    // 沿兩側走道接回前排的短階梯。最前端在怪物路徑的後方。
    const left=sign*10.7,right=sign*18.85;
    tile('stone',left,right,-25.5,-19.05,1.31);
    wall('shade',left,right,0,1.31,-19.05);
    stairs(sign*12.63,sign*16.94,-16.95,.35,1.31/6,6);
    stairs(left,right,-23.7,.36,1.14/5,5,1.31);
    block('shade',11.09,.63,-21.5,.79,1.26,5.02);
    block('shade',11.09,1.79,-21.5,.79,.96,4.91);
    block('stone',11.09,2.31,-21.5,.92,.14,4.95);
    block('stone',11.10,1.33,-19.31,1.06,2.62,1.06);
    block('wood',11.10,2.74,-19.31,1.18,.21,1.13);
    block('bronze',11.10,2.57,-19.31,1.083,.07,1.083);
    block('shade',11.10,1.26,-18.764,.732,1.90,.042);
    block('stone',11.10,1.26,-18.738,.60,1.78,.022);
    block('shade',11.10,.115,-19.31,1.19,.23,1.18);
    for(const x of [12.22,17.34]){
      block('shade',x,.12,-17.23,.89,.24,.88);
      block('bronze',x,1.5,-17.23,.832,.049,.827);
    }
    for(const x of [12.22,17.34]){
      block('shade',x,.77,-17.23,.78,1.56,.78);
      block('stone',x,1.62,-17.23,.89,.15,.89);
      block('wood',x,1.76,-17.23,.73,.14,.73);
      block('shade',x,.64,-18.45,.39,1.27,2.18);
      block('stone',x,1.35,-18.45,.57,.17,2.18);
    }
    block('shade',20.75,.72,-20.35,4.5,1.44,8.4);
    block('shade',20.56,1.18,-29.68,3.95,2.36,10.71);
    block('wood',20.70,2.39,-25.16,3.70,.12,.68);          // 只補石平台前緣到木平台之間；往後延伸會跟石板疊在同一個高度，互相閃
    block('dark',20.69,1.91,-21.85,3.48,.94,5.87);
    block('amber',20.69,2.39,-21.85,3.58,.12,5.94);
    block('stone',18.12,1.47,-17.23,1.53,.31,.41);
    block('wood',18.12,2.37,-17.23,1.53,.145,.45);
    for(let j=0;j<3;j++){
      const x=17.70+.47*j;
      beam('shade',x,1.59,2.27,-17.23,.099,5);
      beam('stone',x,2.27,2.35,-17.23,.141,5);
    }
    block('wood',21.94,.82,7.68,1.64,1.64,47.9);
    for(const [x,z] of [[18.75,-25.67],[19.81,-17.15],[21.33,-9.29]]){
      block('shade',x,1.37,z,1.94,2.74,1.98);
      for(const [y,w,h,m] of [[.3,2.28,.53,'stone'],[2.68,2.12,.18,'stone'],[2.86,1.87,.19,'wood'],[3.12,1.69,.32,'dark'],[3.33,1.64,.12,'gold'],[3.54,1.55,.29,'amber'],[11.87,1.65,.16,'bronze'],[12.1,1.85,.32,'amber']])
        block(m,x,y,z,w,h,w);
      block('wood',x,11.74,z,1.35,16.55,1.35);
      for(const s of [-1,1]){
        block('amber',x+s*.54,11.71,z+.689,.095,16.58,.1);
        block('amber',x-.689,11.71,z+s*.54,.1,16.58,.095);
      }
      block('dark',x,7.69,z+.68,.82,7.73,.054);
      block('dark',x-.68,7.69,z,.054,7.73,.82);
    }
    // 兩組階前欄杆，以斜面銜接踏級。
    for(const s of [-1,1]){
      const pos=(f,y,d=0)=>[sign*(10.66+d),f*2.45+y,-21.2-4.32*f];
      quad('shade',pos(0,0,s*.26),pos(1,0,s*.26),pos(1,.46,s*.26),pos(0,.46,s*.26));
      if(s===1)continue;
      rod('amber',pos(0,.87),pos(1,.87),.085,6);
      rod('bronze',pos(0,.783),pos(1,.783),.04,4);
      quad('stone',pos(0,.46,-.27),pos(1,.46,-.27),pos(1,.46,.27),pos(0,.46,.27));
      for(let i=0;i<=7;i++)rod('bronze',pos(i/7,.46),pos(i/7,.89),.06,4);
    }
    block('shade',10.66,.50,-21.19,.69,1,.68);
    block('amber',10.66,1.04,-21.19,.78,.10,.74);
    block('bronze',10.66,3.32,-25.48,.55,.18,.64);
  }
};
module.exports.terrace=({box,rod})=>{
  box('dark',0,1.25,10.65,11,2.5,4.27);
  box('stone',0,2.625,10.65,11,.25,4.28);
  box('bronze',0,2.762,8.68,11,.024,.087);
  for(const x of [-1.56,1.56]){
    box('dark',x,3.01,8.96,.51,.52,.51);
    box('wood',x,2.81,8.96,.67,.12,.67);
    box('bronze',x,3.21,8.96,.56,.049,.56);
    box('wood',x,3.285,8.96,.63,.085,.63);
    box('dark',x,3.34,8.96,.57,.045,.57);
    for(const [y,h,a,b,m] of [[3.35,3.415,.246,.16,'bronze'],[3.41,3.485,.16,.095,'iron'],
      [3.485,3.56,.095,.24,'bronze'],[3.56,3.65,.24,.322,'bronze'],[3.65,3.684,.33,.33,'gold'],[3.684,3.59,.33,.001,'iron']])
      rod(m,[x,y,8.96],[x,h,8.96],a,12,b);
  }
};
// 頁芯、皮封、金箔凸脊。每本的旋轉中心由 shader 使用同一組座標。
module.exports.books=({box})=>{
  for(const [i,[x,y,z]] of [[-10.65,10.6,-30],[-8.37,8.72,-29.35],[8.46,8.62,-29.64],[10.86,10.68,-31]].entries()){
    const leather=['wine','jade','wood','navy'][i];
    const size=(i===1||i===2) ? .87 : 1;
    box('parchment',x,y,z,1.38*size,.31,1.74*size);
    for(const s of [-1,1])box(leather,x,y+s*.184,z,1.52*size,.075,1.84*size);
    box(leather,x-.70*size,y,z,.13,.43,1.84*size);
    for(const s of [-1,1])box('gold',x-.70*size,y,z+s*.64*size,.145,.455,.07);
  }
};
