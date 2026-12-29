'use strict';

/* 兩盞吊燈：同一條旋轉剖面連接乳白玻璃燈泡、燈罩內側、兩道黃銅飾圈、鐘形古銅殼與吊桿。
 * 每列為半徑、相對光源高度、連到下一圈的材質。
 * 法線照剖面算成平滑的，只有折角超過 38 度的地方留稜線，18 邊形才不會看到一片一片。
 * uv：u = 繞一圈 0～1（玻璃 +10、燈罩內側 +20），v = 相對光源高度，給 js/library.js 的 lantern 畫紋理。 */
module.exports = function lamps({quad}) {
  const y=9.05, z=-15.3, sides=18;
  const profile=[
    [.10,-.305,'light'], [.25,-.262,'light'], [.372,-.165,'light'], [.44,-.05,'light'], [.452,.033,'inner'],
    [1.29,.054,'gold'], [1.35,.116,'gold'], [1.287,.193,'bronze'],
    [1.276,.472,'gold'], [1.35,.532,'gold'], [1.19,.622,'bronze'],
    [1.04,.918,'bronze'], [.793,1.114,'bronze'], [.513,1.21,'gold'],
    [.394,1.315,'bronze'], [.329,1.63,'gold'], [.48,1.749,'gold'],
    [.058,1.961,'bronze'], [.058,20-y]
  ];
  const zone={light:10,inner:20};
  const slope=profile.slice(0,-1).map(([r,h],j)=>{
    const dr=profile[j+1][0]-r,dh=profile[j+1][1]-h,l=Math.hypot(dr,dh);
    return [dh/l,-dr/l];                                    // 剖面往外的法線（半徑方向、高度方向）
  });
  const joint=(j,k)=>{                                       // 第 j 段在第 k 圈的法線：跟隔壁段夾角小就取平均
    const a=slope[j],b=slope[k===j?j-1:j+1];
    if(!b || a[0]*b[0]+a[1]*b[1]<Math.cos(38*Math.PI/180)) return a;
    const n=[a[0]+b[0],a[1]+b[1]],l=Math.hypot(...n);
    return [n[0]/l,n[1]/l];
  };
  for(const x of [-17,17]){
    const point=(k,i)=>{
      const angle=2*Math.PI*i/sides,[r,h]=profile[k];
      return [x+r*Math.cos(angle),y+h,z+r*Math.sin(angle)];
    };
    const normal=(n,i)=>{
      const angle=2*Math.PI*i/sides;
      return [n[0]*Math.cos(angle),n[1],n[0]*Math.sin(angle)];
    };
    const down=[0,-1,0], cap=[10,profile[0][1]];
    for(let i=1;i<sides-2;i+=2) quad('light',point(0,0),point(0,i),point(0,i+1),point(0,i+2),[cap,cap,cap,cap],[down,down,down,down]);
    for(let j=0;j<profile.length-1;j++){
      const lo=joint(j,j),hi=joint(j,j+1),u=zone[profile[j][2]]||0,v0=profile[j][1],v1=profile[j+1][1];
      for(let i=0;i<sides;i++){
        const a=u+i/sides,b=u+(i+1)/sides;
        quad(profile[j][2],point(j,i),point(j+1,i),point(j+1,i+1),point(j,i+1),
          [[a,v0],[a,v1],[b,v1],[b,v0]],[normal(lo,i),normal(hi,i),normal(hi,i+1),normal(lo,i+1)]);
      }
    }
  }
};
