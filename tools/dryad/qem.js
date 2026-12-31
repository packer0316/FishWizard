// node qem.js 目標面數 輸出 每個頂點的權重.bin：高模 → 低模，權重越大留越多面；第三個參數寫 stage1 是先把高模粗減到 mid
const fs=require('fs');const R=process.env.TOOLS+'/node_modules/';      // make.sh 會設 TOOLS
(async()=>{
const t0=Date.now(),tgt=+process.argv[2],out=process.argv[3];const f32=f=>{const b=fs.readFileSync(f);return new Float32Array(b.buffer,b.byteOffset,b.length/4)},u32=f=>{const b=fs.readFileSync(f);return new Uint32Array(b.buffer,b.byteOffset,b.length/4)};
let P,I,W;
if(process.argv[4]==='stage1'){const {MeshoptSimplifier:S}=await import('file:///'+R+'meshoptimizer/index.js');await S.ready;P=f32('hi.v');I=u32('hi.f');const [r,e]=S.simplify(I,P,3,tgt*3,1,[]);const mp=new Int32Array(P.length/3).fill(-1);let n=0;const o=[];const q=new Uint32Array(r.length);for(let i=0;i<r.length;i++){const v=r[i];if(mp[v]<0){mp[v]=n++;o.push(P[v*3],P[v*3+1],P[v*3+2])}q[i]=mp[v]}
  fs.writeFileSync(out+'.v',Buffer.from(new Float32Array(o).buffer));fs.writeFileSync(out+'.f',Buffer.from(q.buffer));console.log('stage1',q.length/3,(Date.now()-t0)/1e3);return}
P=Float64Array.from(f32('mid.v'));I=Int32Array.from(u32('mid.f'));W=f32(process.argv[4]);const lam=+(process.argv[5]||1e-7);
const n=P.length/3,m=I.length/3,Q=new Float64Array(n*10),vf=Array.from({length:n},()=>[]),alive=new Uint8Array(m).fill(1),va=new Uint8Array(n).fill(1),ver=new Int32Array(n);let live=m;
const nor=(a,b,c)=>{const ax=P[a*3],ay=P[a*3+1],az=P[a*3+2],ux=P[b*3]-ax,uy=P[b*3+1]-ay,uz=P[b*3+2]-az,vx=P[c*3]-ax,vy=P[c*3+1]-ay,vz=P[c*3+2]-az;return[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx]};
for(let f=0;f<m;f++){const a=I[f*3],b=I[f*3+1],c=I[f*3+2],k=nor(a,b,c),l=Math.hypot(...k)||1e-20,x=k[0]/l,y=k[1]/l,z=k[2]/l,d=-(x*P[a*3]+y*P[a*3+1]+z*P[a*3+2]),ar=l/6;for(const v of[a,b,c]){vf[v].push(f);const w=ar*W[v],o=v*10;Q[o]+=w*x*x;Q[o+1]+=w*x*y;Q[o+2]+=w*x*z;Q[o+3]+=w*x*d;Q[o+4]+=w*y*y;Q[o+5]+=w*y*z;Q[o+6]+=w*y*d;Q[o+7]+=w*z*z;Q[o+8]+=w*z*d;Q[o+9]+=w*d*d}}
const q=new Float64Array(10),res=[0,0,0,0];
function cost(a,b){for(let i=0;i<10;i++)q[i]=Q[a*10+i]+Q[b*10+i];const ax=P[a*3],ay=P[a*3+1],az=P[a*3+2],bx=P[b*3],by=P[b*3+1],bz=P[b*3+2],mx=(ax+bx)/2,my=(ay+by)/2,mz=(az+bz)/2,L=(ax-bx)**2+(ay-by)**2+(az-bz)**2;
  // 微量拉回中點，平的地方三角形才會均勻
  const tr=(q[0]+q[4]+q[7])*2e-3+1e-14,A=q[0]+tr,B=q[1],C=q[2],D=q[4]+tr,E=q[5],F=q[7]+tr,r0=-q[3]+tr*mx,r1=-q[6]+tr*my,r2=-q[8]+tr*mz;
  const c0=D*F-E*E,c1=C*E-B*F,c2=B*E-C*D,det=A*c0+B*c1+C*c2;let x=(c0*r0+c1*r1+c2*r2)/det,y=(c1*r0+(A*F-C*C)*r1+(B*C-A*E)*r2)/det,z=(c2*r0+(B*C-A*E)*r1+(A*D-B*B)*r2)/det;
  if(!(Math.hypot(x-mx,y-my,z-mz)<Math.sqrt(L)*1.2)){x=mx;y=my;z=mz}
  const e=q[0]*x*x+2*q[1]*x*y+2*q[2]*x*z+2*q[3]*x+q[4]*y*y+2*q[5]*y*z+2*q[6]*y+q[7]*z*z+2*q[8]*z+q[9];res[0]=x;res[1]=y;res[2]=z;res[3]=Math.max(0,e)+lam*L*L*(W[a]+W[b])*.5;return res}
// 堆積
let H=[],hc=new Float64Array(m*12),ha=new Int32Array(m*12),hb=new Int32Array(m*12),hv=new Int32Array(m*12),hn=0;
function push(a,b){const c=cost(a,b);if(hn>=hc.length){const g=(A,T)=>{const x=new T(A.length*2);x.set(A);return x};hc=g(hc,Float64Array);ha=g(ha,Int32Array);hb=g(hb,Int32Array);hv=g(hv,Int32Array)}const id=hn++;hc[id]=c[3];ha[id]=a;hb[id]=b;hv[id]=ver[a]+ver[b];let i=H.length;H.push(id);while(i){const p=(i-1)>>1;if(hc[H[p]]<=hc[id])break;H[i]=H[p];i=p}H[i]=id}
function pop(){const r=H[0],x=H.pop();if(H.length){let i=0;const N=H.length;for(;;){let c=2*i+1;if(c>=N)break;if(c+1<N&&hc[H[c+1]]<hc[H[c]])c++;if(hc[H[c]]>=hc[x])break;H[i]=H[c];i=c}H[i]=x}return r}
const nb=v=>{const s=new Set();for(const f of vf[v])if(alive[f])for(let k=0;k<3;k++){const u=I[f*3+k];if(u!==v)s.add(u)}return s};
for(let f=0;f<m;f++)for(let k=0;k<3;k++){const a=I[f*3+k],b=I[f*3+(k+1)%3];if(a<b)push(a,b)}
while(live>tgt&&H.length){const h=pop(),a=ha[h],b=hb[h];if(!va[a]||!va[b]||hv[h]!==ver[a]+ver[b])continue;
  const na=nb(a),nbb=nb(b);let cm=0;for(const u of na)if(nbb.has(u))cm++;if(cm!==2)continue;const c=cost(a,b),x=c[0],y=c[1],z=c[2];let bad=false;
  for(const[v,o]of[[a,b],[b,a]]){for(const f of vf[v]){if(!alive[f])continue;const i=f*3;if(I[i]===o||I[i+1]===o||I[i+2]===o)continue;const k0=nor(I[i],I[i+1],I[i+2]);const s=[P[v*3],P[v*3+1],P[v*3+2]];P[v*3]=x;P[v*3+1]=y;P[v*3+2]=z;const k1=nor(I[i],I[i+1],I[i+2]);
      let e=0;for(let k=0;k<3;k++){const p=I[i+k],r=I[i+(k+1)%3];e+=(P[p*3]-P[r*3])**2+(P[p*3+1]-P[r*3+1])**2+(P[p*3+2]-P[r*3+2])**2}P[v*3]=s[0];P[v*3+1]=s[1];P[v*3+2]=s[2];
      const l0=Math.hypot(...k0),l1=Math.hypot(...k1);if(k0[0]*k1[0]+k0[1]*k1[1]+k0[2]*k1[2]<.35*l0*l1||l1*3.46/e<.10){bad=true;break}}if(bad)break}
  if(bad)continue;
  P[a*3]=x;P[a*3+1]=y;P[a*3+2]=z;for(let i=0;i<10;i++)Q[a*10+i]+=Q[b*10+i];W[a]=Math.max(W[a],W[b]);va[b]=0;ver[a]++;
  for(const f of vf[b])if(alive[f]){const i=f*3;if(I[i]===a||I[i+1]===a||I[i+2]===a){alive[f]=0;live--}else{for(let k=0;k<3;k++)if(I[i+k]===b)I[i+k]=a;vf[a].push(f)}}
  vf[a]=vf[a].filter(f=>alive[f]);vf[b]=null;const N=nb(a);for(const u of N)push(a,u)}
const mp=new Int32Array(n).fill(-1),o=[],g=[];let k=0;for(let f=0;f<m;f++)if(alive[f])for(let j=0;j<3;j++){const v=I[f*3+j];if(mp[v]<0){mp[v]=k++;o.push(P[v*3],P[v*3+1],P[v*3+2])}g.push(mp[v])}
fs.writeFileSync(out+'.v',Buffer.from(new Float32Array(o).buffer));fs.writeFileSync(out+'.f',Buffer.from(new Uint32Array(g).buffer));console.log('qem',g.length/3,k,(Date.now()-t0)/1e3)})();
