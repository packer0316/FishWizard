'use strict';

// 從書台繞向二樓的雙梯。踏面每級一片，側板與扶手兩級一段，沿同一條橢圓弧取樣。
module.exports = function stairs({box,face,slat,ribbon}) {
  const count=17, start=2.45, top=8.3, rise=(top-start)/count;
  const sill=rise+.035, rail=sill+1.08, up=[0,1,0];
  const cuts=Array.from({length:9},(_,k)=>k*count/8);
  for(const side of [-1,1]){
    // u=1 是外弧，u=-1 是內弧。梯腳略往中央收，梯頂沿牆轉入平台。
    function at(i,u,dy) {
      const t=i/count, angle=-.195+(Math.PI/2+.195)*t;
      return [side*(16.2-(6.61+1.61*u)*Math.cos(angle)),
        start+i*rise+dy,-27.02-(3.58+1.45*u)*Math.sin(angle)];
    }
    const outward=(i,e)=>{ const a=at(i,1,0),b=at(i,-1,0); return a.map((x,k)=>e*(x-b[k])); };
    const back=(i)=>{ const a=at(i,0,0),b=at(i+.01,0,0); return a.map((x,k)=>k===1?0:x-b[k]); };
    for(let i=0;i<count;i++){
      const a=(u,h)=>at(i,u,h), b=(u,h)=>at(i+1,u,h);
      face('tread',[a(.95,rise),a(-.95,rise),a(-.95,0),a(.95,0)],back(i),[0,rise],i*1.7);
      face('amber',[a(.95,rise),a(-.95,rise),b(-.95,0),b(.95,0)],up);
    }
    for(let k=0;k+1<cuts.length;k++){
      const i=cuts[k],j=cuts[k+1],mid=(i+j)/2;
      const pts=(u,h,v,y)=>[at(i,u,h),at(j,u,h),at(j,v,y),at(i,v,y)];
      face('dark',pts(-1,-.37,1,-.37),[0,-1,0]);
      for(const e of [-1,1]){
        const out=outward(mid,e), inn=outward(mid,-e);
        face('skirt',pts(e,sill,e,-.37),out,[0,sill+.37]);
        face('amber',pts(e,sill,e*.905,sill),up);
        face('wood',pts(e*.905,sill,e*.905,-.025),inn);
      }
    }
    for(const e of [-1,1]){
      const u=e*.952;
      ribbon('gold',Array.from({length:14},(_,k)=>at(k*count/13,u,rail-.045)),.066);
      for(const i of [0,count]){
        const p=(s,h)=>at(i,e*s,h), dir=back(i).map(x=>i?-x:x);
        face('wood',[p(1,-.37),p(.905,-.37),p(.905,sill),p(1,sill)],dir);
      }
      for(let i=0;i<=count;i++){
        const p=y=>at(i,u,y);
        if(!i){
          // 首柱落在平台上，包覆梯腳，頂端為黃銅菱形柱帽。
          slat('wood',p(-.015),p(sill+.09),.155,.118);
          slat('bronze',p(sill+.09),p(rail-.02),.10,.08);
          slat('gold',p(rail-.05),p(rail+.06),.075,.135);
          slat('gold',p(rail+.06),p(rail+.19),.135,.01);
        } else if(i===count) {
          slat('bronze',p(-.08),p(rail-.05),.105,.085);
        } else if(i%4===0){
          slat('bronze',p(sill-.04),p(sill+.18),.045,.10);
          slat('gold',p(sill+.18),p(sill+.36),.10,.038);
          slat('bronze',p(sill+.36),p(rail-.04),.038,.045);
        } else slat('bronze',p(sill-.05),p(rail-.035),.038,.030);
      }
    }
    // 上層平台後側接入書廊，正面及短邊圍上扶手。
    box('dark',side*17.24,top-.32,-30.655,2.08,.51,3.11);
    box('amber',side*17.24,top-.0325,-30.655,2.08,.065,3.11);
    const lip=at(count,-.952,rail-.05);
    const corner=[side*18.20,lip[1],lip[2]], end=[corner[0],lip[1],-32.18];
    ribbon('gold',[lip,corner,end],.072);
    for(const p of [corner,end,[side*17.2,lip[1],lip[2]],[corner[0],lip[1],-30.72]])
      slat('bronze',[p[0],top-.02,p[2]],p,.062,.05);
  }
};
