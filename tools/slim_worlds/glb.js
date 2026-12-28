/* GLB 讀寫（只處理這個專案用到的格式）與可見度掃描 */
const N={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16},T={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
function read(b){const n=b.readUInt32LE(12),j=JSON.parse(b.toString('utf8',20,20+n)),bin=b.subarray(28+n);
 const acc=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],k=N[a.type],C=T[a.componentType],o=(v.byteOffset||0)+(a.byteOffset||0),st=v.byteStride||k*C.BYTES_PER_ELEMENT,out=new C(a.count*k),d=new DataView(bin.buffer,bin.byteOffset+o);
  const g={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'}[a.componentType];for(let e=0;e<a.count;e++)for(let c=0;c<k;c++)out[e*k+c]=d[g](e*st+c*C.BYTES_PER_ELEMENT,true);out.k=k;out.norm=!!a.normalized;return out;};
 return {j,bin,acc,size:b.length};}
const mul=(a,b)=>{const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s;}return o;};
function local(n){if(n.matrix)return n.matrix;const t=n.translation||[0,0,0],q=n.rotation||[0,0,0,1],s=n.scale||[1,1,1],[x,y,z,w]=q;
 return [(1-2*(y*y+z*z))*s[0],2*(x*y+z*w)*s[0],2*(x*z-y*w)*s[0],0,2*(x*y-z*w)*s[1],(1-2*(x*x+z*z))*s[1],2*(y*z+x*w)*s[1],0,2*(x*z+y*w)*s[2],2*(y*z-x*w)*s[2],(1-2*(x*x+y*y))*s[2],0,t[0],t[1],t[2],1];}
/* 每個「節點 × 部位」一筆：世界座標的頂點、索引、材質 */
function parts(g){const {j,acc}=g,out=[];const go=(i,m)=>{const n=j.nodes[i],w=mul(m,local(n));if(n.mesh!==undefined)j.meshes[n.mesh].primitives.forEach((p,pi)=>{const P=acc(p.attributes.POSITION),W=new Float32Array(P.length);for(let v=0;v<P.length;v+=3){const x=P[v],y=P[v+1],z=P[v+2];for(let r=0;r<3;r++)W[v+r]=w[r]*x+w[4+r]*y+w[8+r]*z+w[12+r];}
  const I=p.indices===undefined?Uint32Array.from({length:P.length/3},(_,q)=>q):Uint32Array.from(acc(p.indices)),mt=j.materials[p.material]||{};out.push({node:i,mesh:n.mesh,pi,name:n.name,mat:mt.name||'',alpha:mt.alphaMode==='BLEND'||mt.alphaMode==='MASK'||/^(Maple|Fern)$/.test(mt.name),two:!!mt.doubleSided,world:w,W,I});});(n.children||[]).forEach(c=>go(c,w));};
 (j.scenes[j.scene||0].nodes).forEach(i=>go(i,[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]));return out;}
/* 掃描：list = [{W,I,alpha,skip}]，cams = [{p,q,fov}]。回傳每面在任一鏡頭佔的最多像素 max、有幾個鏡頭看得到 n */
function scan(list,cams,H,A,opt){opt=opt||{};const Wd=Math.round(H*A),z=new Float32Array(Wd*H),id=new Int32Array(Wd*H);let nt=0;list.forEach(p=>{p.base=nt;nt+=p.I.length/3;});
 const max=new Float32Array(nt),num=new Uint16Array(nt),cnt=new Int32Array(nt),touched=[];const order=list.map((p,i)=>i).sort((a,b)=>list[a].alpha-list[b].alpha);
 for(const c of cams){z.fill(opt.ortho?1e9:0);id.fill(-1);let M;
  if(opt.ortho)M=c.m;else{const [x,y,zz,w]=c.q,R=[1-2*(y*y+zz*zz),2*(x*y+zz*w),2*(x*zz-y*w),2*(x*y-zz*w),1-2*(x*x+zz*zz),2*(y*zz+x*w),2*(x*zz+y*w),2*(y*zz-x*w),1-2*(x*x+y*y)];M=R;}
  const f=opt.ortho?0:H/2/Math.tan(c.fov*Math.PI/360),near=opt.near||.5;
  for(const pi of order){const p=list[pi];if(p.skip)continue;const V=p.W,nv=V.length/3,S=p._s&&p._s.length===nv*3?p._s:(p._s=new Float32Array(nv*3));
   for(let v=0;v<nv;v++){const dx=V[v*3]-c.p[0],dy=V[v*3+1]-c.p[1],dz=V[v*3+2]-c.p[2];S[v*3]=dx*M[0]+dy*M[1]+dz*M[2];S[v*3+1]=dx*M[3]+dy*M[4]+dz*M[5];S[v*3+2]=-(dx*M[6]+dy*M[7]+dz*M[8]);}
   const I=p.I;for(let t=0;t<I.length;t+=3){const T0=p.base+t/3;let poly=[];const a=I[t]*3,b=I[t+1]*3,d=I[t+2]*3;const za=S[a+2],zb=S[b+2],zd=S[d+2];if(za<near&&zb<near&&zd<near)continue;
     let q=[[S[a],S[a+1],za],[S[b],S[b+1],zb],[S[d],S[d+1],zd]];if(za<near||zb<near||zd<near){const o=[];for(let i=0;i<3;i++){const A0=q[i],B0=q[(i+1)%3];if(A0[2]>=near)o.push(A0);if((A0[2]>=near)!==(B0[2]>=near)){const k=(near-A0[2])/(B0[2]-A0[2]);o.push([A0[0]+(B0[0]-A0[0])*k,A0[1]+(B0[1]-A0[1])*k,near]);}}q=o;}
     const s=q.map(v=>opt.ortho?[Wd/2+v[0]*opt.scale,H/2-v[1]*opt.scale,v[2]]:[Wd/2+v[0]*f/v[2],H/2-v[1]*f/v[2],1/v[2]]);
     if(opt.facing&&!p.two){let ar=0;for(let i=0;i<s.length;i++){const m=s[i],n=s[(i+1)%s.length];ar+=m[0]*n[1]-n[0]*m[1];}if(ar>=0)continue;}   // 螢幕 y 向下，正面 = 負面積
     for(let k=2;k<s.length;k++)tri(s[0],s[k-1],s[k],T0,p.alpha,p.bias||0);}}
  function tri(a,b,d,T0,al,bias){const D=(b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0]);if(Math.abs(D)<1e-9)return;const x0=Math.max(0,Math.ceil(Math.min(a[0],b[0],d[0])-.5)),x1=Math.min(Wd-1,Math.floor(Math.max(a[0],b[0],d[0])-.5)),y0=Math.max(0,Math.ceil(Math.min(a[1],b[1],d[1])-.5)),y1=Math.min(H-1,Math.floor(Math.max(a[1],b[1],d[1])-.5));if(x0>x1||y0>y1)return;
   const i=1/D,ux=(d[1]-a[1])*i,uy=-(d[0]-a[0])*i,vx=-(b[1]-a[1])*i,vy=(b[0]-a[0])*i;
   for(let y=y0;y<=y1;y++){const py=y+.5-a[1];for(let x=x0;x<=x1;x++){const px=x+.5-a[0],u=px*ux+py*uy;if(u<-1e-6)continue;const v=px*vx+py*vy;if(v<-1e-6||u+v>1.000001)continue;const zv=a[2]+u*(b[2]-a[2])+v*(d[2]-a[2]),k=y*Wd+x;
     if(opt.ortho?zv<z[k]:zv>z[k]){if(al){if(!cnt[T0])touched.push(T0);cnt[T0]++;}else{z[k]=zv;id[k]=T0;}}}}}
  for(let k=0;k<id.length;k++){const t=id[k];if(t>=0){if(!cnt[t])touched.push(t);cnt[t]++;}}
  if(opt.each)opt.each(c,id,z,Wd,H,cnt);
  for(const t of touched){if(cnt[t]>max[t])max[t]=cnt[t];num[t]++;cnt[t]=0;}touched.length=0;}
 return {max,num,nt};}
const look=(p,t,fov)=>{let z=[p[0]-t[0],p[1]-t[1],p[2]-t[2]],l=Math.hypot(...z);z=z.map(v=>v/l);let x=[z[2],0,-z[0]];l=Math.hypot(...x);x=x.map(v=>v/l);const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
 const m=[x,y,z],tr=x[0]+y[1]+z[2];let q;const m00=x[0],m01=y[0],m02=z[0],m10=x[1],m11=y[1],m12=z[1],m20=x[2],m21=y[2],m22=z[2];if(tr>0){const s=.5/Math.sqrt(tr+1);q=[(m21-m12)*s,(m02-m20)*s,(m10-m01)*s,.25/s];}else if(m00>m11&&m00>m22){const s=2*Math.sqrt(1+m00-m11-m22);q=[.25*s,(m01+m10)/s,(m02+m20)/s,(m21-m12)/s];}else if(m11>m22){const s=2*Math.sqrt(1+m11-m00-m22);q=[(m01+m10)/s,.25*s,(m12+m21)/s,(m02-m20)/s];}else{const s=2*Math.sqrt(1+m22-m00-m11);q=[(m02+m20)/s,(m12+m21)/s,.25*s,(m10-m01)/s];}return {p,q,fov};};
/* 平常視角：正中央加上晃動、表演時輕微推拉的範圍 */
const HOME=[];for(const dx of [-.5,0,.5])for(const dy of [-.45,0,.35])HOME.push(look([dx,6.9+dy,15.8],[dx*.4,1.6,-10],40));for(const [x,y,z,tx,ty,tz] of [[-.4,6.55,14.4,-1.3,1.85,-10.6],[.4,6.55,14.4,1.3,1.85,-10.6],[0,6.55,14.4,0,1.85,-9.4]])HOME.push(look([x,y,z],[tx,ty,tz],40));
module.exports={read,parts,scan,look,HOME,mul,local,N,T};
