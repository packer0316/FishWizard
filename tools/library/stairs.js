'use strict';

// 從書台繞向二樓的雙梯。每級沿同一橢圓弧取樣，踏面、裙板和扶手共用端點。
module.exports = function stairs({box,quad,rod}) {
  const count=17, start=2.45, top=8.3, rise=(top-start)/count;
  const sill=rise+.035, rail=sill+1.08;
  for(const side of [-1,1]){
    // u=1 是外弧，u=-1 是內弧。梯腳略往中央收，梯頂沿牆轉入平台。
    function at(i,u,dy) {
      const t=i/count, angle=-.195+(Math.PI/2+.195)*t;
      return [side*(16.2-(6.61+1.61*u)*Math.cos(angle)),
        start+i*rise+dy,-27.02-(3.58+1.45*u)*Math.sin(angle)];
    }
    function face(mat,a,b,c,d,sign=1) {
      if(sign*side>0) quad(mat,a,b,c,d);
      else quad(mat,d,c,b,a);
    }
    for(let i=0;i<count;i++){
      const a=(u,h)=>at(i,u,h), b=(u,h)=>at(i+1,u,h);
      // 胡桃木踏面保留一道亮色前緣，梯底斜面在下方封口。
      face('wood',a(.95,0),a(-.95,0),a(-.95,rise-.052),a(.95,rise-.052));
      face('amber',a(.95,rise-.052),a(-.95,rise-.052),a(-.95,rise),a(.95,rise));
      face('amber',a(.95,rise),a(-.95,rise),b(-.95,0),b(.95,0));
      face('dark',a(-1,-.37),a(1,-.37),b(1,-.37),b(-1,-.37));
      for(const e of [-1,1]){
        // 用連續斷面形成細長曲線，避免分段圓柱接縫露白。
        function strip(mat,u,h,v,y){
          face(mat,a(e*u,h),a(e*v,y),b(e*v,y),b(e*u,h),e);
        }
        strip('dark',1,-.37,1,sill-.13);
        strip('wood',1,sill-.13,1,sill);
        strip('amber',1,sill,.905,sill);
        strip('wood',.905,sill,.905,-.025);
        strip('bronze',.996,rail-.095,.996,rail);
        strip('gold',.996,rail,.908,rail);
        strip('gold',.908,rail,.908,rail-.095);
      }
    }
    for(const e of [-1,1]){
      const u=e*.952;
      for(const i of [0,count]){
        const p=(s,h)=>at(i,e*s,h), sign=i?-e:e;
        face('wood',p(1,-.37),p(.905,-.37),p(.905,sill),p(1,sill),sign);
        face('gold',p(.996,rail-.095),p(.908,rail-.095),p(.908,rail),p(.996,rail),sign);
      }
      for(let i=0;i<=count;i++){
        const p=y=>at(i,u,y);
        if(!i){
          // 首柱落在平台上，包覆梯腳，頂端為黃銅菱形柱帽。
          rod('wood',p(-.015),p(sill+.09),.161,5,.118);
          rod('bronze',p(sill+.09),p(rail),.103,5,.081);
          rod('gold',p(rail-.05),p(rail+.06),.079,5,.139);
          rod('gold',p(rail+.06),p(rail+.19),.139,5,.008);
        } else if(i===count) {
          rod('bronze',p(-.08),p(rail),.114,4,.09);
        } else if(i%4===0){
          rod('bronze',p(sill-.04),p(sill+.18),.048,4,.107);
          rod('gold',p(sill+.18),p(sill+.36),.107,4,.04);
          rod('bronze',p(sill+.36),p(rail-.04),.04,4,.048);
        } else {
          rod('bronze',p(sill-.05),p(rail-.035),.041,4,.032);
        }
      }
    }
    // 上層平台後側接入書廊，正面及短邊圍上扶手。
    box('dark',side*17.24,top-.32,-30.655,2.08,.51,3.11);
    box('amber',side*17.24,top-.0325,-30.655,2.08,.065,3.11);
    const lip=at(count,-.952,rail-.05);
    const corner=[side*18.20,lip[1],lip[2]], end=[corner[0],lip[1],-32.18];
    rod('gold',lip,corner,.076,5);
    rod('gold',corner,end,.076,5);
    for(const p of [corner,end,[side*17.2,lip[1],lip[2]],[corner[0],lip[1],-30.72]]){
      rod('bronze',[p[0],top-.02,p[2]],p,.067,4,.052);
    }
  }
};
