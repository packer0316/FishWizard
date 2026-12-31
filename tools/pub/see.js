/* 每一面在錄下的鏡位裡：最多佔幾個像素（1080 高）、最近時每公尺幾像素。分給幾個執行緒算。
 * see(頂點 xyz, 索引, 鏡位, 執行緒數, 分組) → { max, ppm, num, hist }；有給分組（每一面屬於哪一塊）才有 hist：
 *   每一塊的畫面像素依「每公尺幾像素」分格的數量，第 k 格 = 2^(k/4) 以上，一塊 BINS 格 */
'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('worker_threads');
const H=1080,W=1920,NEAR=.05,WIDE=4,BINS=48;                                              // 視角多留 4 度，手持晃動也算進去
function scan(P,I,cams,G,ng){
  const hist=new Float64Array(G?ng*BINS:0),L2=4/Math.LN2;
  const nt=I.length/3,nv=P.length/3,max=new Float32Array(nt),num=new Uint32Array(nt),ppm=new Float32Array(nt),cnt=new Int32Array(nt),z=new Float32Array(W*H),id=new Int32Array(W*H),S=new Float32Array(nv*3),q=[];
  let w,h;
  const tri=(ax,ay,az,bx,by,bz,cx,cy,cz,t)=>{const D=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(D)<1e-9)return;const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5)),y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));if(x1<x0||y1<y0)return;
    const i=1/D,ux=(cy-ay)*i,uy=-(cx-ax)*i,vx=-(by-ay)*i,vy=(bx-ax)*i,zx=ux*(bz-az)+vx*(cz-az);
    for(let y=y0;y<=y1;y++){const py=y+.5-ay;let px=x0+.5-ax,u=px*ux+py*uy,v=px*vx+py*vy,d=az+u*(bz-az)+v*(cz-az);for(let k=y*w+x0,e=y*w+x1;k<=e;k++){if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001&&d>z[k]){z[k]=d;id[k]=t;}u+=ux;v+=vx;d+=zx;}}};
  for(const c of cams){
    const [px,py,pz,x,y,zz,ww,fov,wt=1]=c,f=(c.H||H)/2/Math.tan((fov+(c.H?0:WIDE))*Math.PI/360);h=c.H||H;w=c.H||W;z.fill(0,0,w*h);id.fill(-1,0,w*h);
    const m=[1-2*(y*y+zz*zz),2*(x*y+zz*ww),2*(x*zz-y*ww),2*(x*y-zz*ww),1-2*(x*x+zz*zz),2*(y*zz+x*ww),2*(x*zz+y*ww),2*(y*zz-x*ww),1-2*(x*x+y*y)];
    for(let v=0;v<nv;v++){const a=P[v*3]-px,b=P[v*3+1]-py,d=P[v*3+2]-pz;S[v*3]=a*m[0]+b*m[1]+d*m[2];S[v*3+1]=a*m[3]+b*m[4]+d*m[5];S[v*3+2]=-(a*m[6]+b*m[7]+d*m[8]);}
    for(let t=0;t<nt;t++){const a=I[t*3]*3,b=I[t*3+1]*3,d=I[t*3+2]*3,za=S[a+2],zb=S[b+2],zd=S[d+2],n=(za<NEAR)+(zb<NEAR)+(zd<NEAR);if(n===3)continue;
      if(!n){tri(w/2+S[a]*f/za,h/2-S[a+1]*f/za,1/za,w/2+S[b]*f/zb,h/2-S[b+1]*f/zb,1/zb,w/2+S[d]*f/zd,h/2-S[d+1]*f/zd,1/zd,t);continue;}
      q.length=0;const o=[a,b,d];for(let i=0;i<3;i++){const A=o[i],B=o[(i+1)%3],zA=S[A+2],zB=S[B+2];if(zA>=NEAR)q.push([S[A],S[A+1],zA]);if((zA>=NEAR)!==(zB>=NEAR)){const k=(NEAR-zA)/(zB-zA);q.push([S[A]+k*(S[B]-S[A]),S[A+1]+k*(S[B+1]-S[A+1]),NEAR]);}}
      const r=q.map(p=>[w/2+p[0]*f/p[2],h/2-p[1]*f/p[2],1/p[2]]);for(let k=2;k<r.length;k++)tri(...r[0],...r[k-1],...r[k],t);}
    const hit=[],F=c.H?0:H/2/Math.tan(fov*Math.PI/360);for(let k=0,e=w*h;k<e;k++){const t=id[k];if(t<0)continue;if(!cnt[t]++)hit.push(t);if(z[k]*F>ppm[t])ppm[t]=z[k]*F;if(G)hist[G[t]*BINS+Math.max(0,Math.min(BINS-1,Math.log(z[k]*F)*L2|0))]+=wt;}
    for(const t of hit){if(cnt[t]>max[t])max[t]=cnt[t];num[t]++;cnt[t]=0;}
  }
  return {max,num,ppm,hist};
}
if(isMainThread){module.exports=async function(P,I,cams,threads=6,G,ng){
  const L=Array.from({length:threads},(_,k)=>cams.filter((c,i)=>i%threads===k)),R=await Promise.all(L.map(c=>new Promise((ok,no)=>{const w=new Worker(__filename,{workerData:{P,I,G,ng,cams:c.map(a=>({a:[...a],H:a.H}))}});w.on('message',ok);w.on('error',no);}))),o=R[0];
  for(const r of R.slice(1))for(let t=0;t<o.max.length;t++){o.max[t]=Math.max(o.max[t],r.max[t]);o.ppm[t]=Math.max(o.ppm[t],r.ppm[t]);o.num[t]+=r.num[t];}
  for(const r of R.slice(1))for(let i=0;i<o.hist.length;i++)o.hist[i]+=r.hist[i];return o;
};module.exports.BINS=BINS;}
else parentPort.postMessage(scan(workerData.P,workerData.I,workerData.cams.map(c=>Object.assign(c.a,{H:c.H})),workerData.G,workerData.ng));
