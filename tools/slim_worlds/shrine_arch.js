'use strict';

// 月桂拱廊。沿用 Shrine_v2 的石灰岩、深色石材和月桂浮雕，
// 保留直達橫樑的原柱。圓拱從兩柱內側起拱，與原場景一同烘焙。
module.exports = function shrineArches(parts) {
  const rock=parts.find(p=>p.name==='Limestone');
  const dark=parts.find(p=>p.name==='MossStone');
  const vine=parts.find(p=>p.name==='Carving');
  const rim=parts.find(p=>p.name==='Brass');
  const spring=5.74;
  // 舊旗和旗桿不可參與可見性計算，否則會誤刪它們背後的拱弧和柱面。
  const banner=parts.findIndex(p=>p.name==='Banner');
  if(banner!==-1) parts.splice(banner,1);
  const kept=[],thickness=[];
  for(let k=0;k<rim.I.length;k+=3){
    const tri=rim.I.slice(k,k+3);
    if(tri.every(i=>rim.W[3*i+1]>7.98 && rim.W[3*i+1]<8.34)) continue;
    kept.push(...tri);thickness.push(rim.th[k/3]);
  }
  rim.I=Uint32Array.from(kept);
  rim.th=Float32Array.from(thickness);
  const surfaces=new Map();
  for(const p of [rock,dark,vine]){
    surfaces.set(p,{W:Array.from(p.W),Nr:Array.from(p.Nr),UV:Array.from(p.UV),I:Array.from(p.I)});
  }
  // 每個面沿用所在部件原本的世界座標、法線、UV 格式。
  function quad(mat,a,b,c,d,uv){
    const p=surfaces.get(mat), first=p.W.length/3;
    const [x,y,z]=b.map((v,i)=>v-a[i]), [u,v,w]=d.map((n,i)=>n-a[i]);
    const n=[y*w-z*v,z*u-x*w,x*v-y*u], scale=1/Math.hypot(...n);
    for(const point of [a,b,c,d]){
      p.W.push(...point);p.Nr.push(n[0]*scale,n[1]*scale,n[2]*scale);
    }
    p.UV.push(...(uv||[0,0,1,0,1,1,0,1]));
    p.I.push(first,first+1,first+2,first,first+2,first+3);
  }
  const half=Math.hypot(2.9,1.05), cos=2.9/half, sin=1.05/half;
  for(const side of [-1,1]){
    // 正面朝向場內。拱心位於兩根柱軸的中點，沿柱軸連線展開。
    const point=(x,y,d)=>[side*10.9+x*cos-side*d*sin,y,-25.45+side*x*sin+d*cos];
    // 拱腳整個收進柱身內側，避免露出截面或在柱上另做一個平台。
    const arc=(a,r,d)=>point(r*Math.cos(a),spring+r*Math.sin(a),d*(.32+.48*Math.sin(a)));
    // 石葉柱頭取自柱身同一張浮雕圖。下口包住柱軸，上緣嵌入方形承座。
    for(const [x,z] of [[8,-26.5],[13.8,-24.4]]) {
      const tip=(i,r,h)=>[side*x+r*Math.cos(i*Math.PI/6),8.82+h,z+r*Math.sin(i*Math.PI/6)];
      for(let i=0;i<12;i++){
        const s=.011+(i%3)*.076;
        quad(vine,tip(i,.615,-.885),tip(i,.915,-.482),tip(i+1,.915,-.482),tip(i+1,.615,-.885),
             [s,.252,s,.035,s+.076,.035,s+.076,.252]);
      }
    }
    const profile=[
      // 內壁、斜切唇緣、陰刻、月桂石帶、外圈壓邊
      [rock,2.54,-.50,2.54,.43], [rock,2.54,.43,2.60,.53],
      [dark,2.60,.53,2.635,.49], [rock,2.635,.49,2.67,.56],
      [vine,2.67,.56,2.93,.56], [rock,2.93,.56,2.965,.46],
      [dark,2.965,.46,3.025,.39], [rock,3.025,-.50,2.54,-.50]
    ];
    const count=24;
    for(let i=0;i<count;i++){
      const a=Math.PI*i/count,b=Math.PI*(i+1)/count;
      // 每半邊的枝葉都從柱身沿拱弧長向拱心。
      const j=i%(count/4), t=i<count/2?1:0;
      const v=k=>.003+.994*Math.abs(t-k/(count/4));
      const uv=[.741,v(j),.51,v(j),.51,v(j+1),.741,v(j+1)];
      for(const [mat,r,f,R,F] of profile){
        quad(mat,arc(a,r,f),arc(a,R,F),arc(b,R,F),arc(b,r,f),mat===vine?uv:null);
      }
      for(const depth of [.39,-.50]){
        const u=arc(a,3.025,depth),v=arc(b,3.025,depth);
        const top=p=>[p[0],8.81,p[2]];
        if(depth>0) quad(rock,u,top(u),top(v),v);
        else quad(rock,v,top(v),top(u),u);
      }
    }
    for(const s of [-1,1]){
      // 三角楣飾與石拱使用相同的石材、倒角和照明。
      const gable=(k,dy,d)=>point(k*4.03*s,10.42-.64*k+dy,d*s);
      const eave=(k,d)=>point(k*4.03*s,9.68,d*s);
      for(const face of [1,-1]){
        const k=face===1?0:1;
        quad(rock,eave(k,.60*face),eave(1-k,.60*face),gable(1-k,0,.60*face),gable(k,0,.60*face));
        quad(rock,gable(k,0,.60*face),gable(1-k,0,.60*face),gable(1-k,.09,.79*face),gable(k,.09,.79*face));
        quad(dark,gable(k,.09,.79*face),gable(1-k,.09,.79*face),gable(1-k,.16,.79*face),gable(k,.16,.79*face));
      }
      quad(dark,gable(0,.16,.79),gable(1,.16,.79),gable(1,.16,-.79),gable(0,.16,-.79));
    }
  }
  for(const [p,geometry] of surfaces){
    const total=geometry.I.length/3;
    for(const key of ['W','Nr','UV']) p[key]=Float32Array.from(geometry[key]);
    p.I=Uint32Array.from(geometry.I);
    const th=new Float32Array(total).fill(9);th.set(p.th);p.th=th;
  }

  // 兩座門以各自的柱底中點等比縮小，連同檐飾、柱腳銅環一起烘焙。
  // 原場景的階梯和碎石共用材質，低於柱身的頂點中只取石柱的底面。
  const scale=.92;
  for(const p of [rock,dark,vine,rim]){
    const w=p.W;
    for(let i=0;i<w.length;i+=3){
      const x=w[i],y=w[i+1],z=w[i+2],cx=Math.sign(x)*10.9;
      if(Math.abs(x-cx)>4.3 || Math.abs(z+25.45)>2.4) continue;
      if(y<=.93 && !(p===rock && Math.abs(y-.01)<.001)) continue;
      w[i]=cx+scale*(x-cx);
      w[i+1]=.01+scale*(y-.01);
      w[i+2]=-25.45+scale*(z+25.45);
    }
  }
};
