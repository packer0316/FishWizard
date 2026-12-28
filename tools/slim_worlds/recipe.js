/* 每個場景的減面設定。eps = 允許幾個像素的誤差（rules 裡的是倍率）；第一個符合「物件名/材質名」的規則生效。
 * lose／slip／slipA = 每一小格最多少掉、貼圖最多滑動幾個像素；tiny = 小於幾個像素的面整片拿掉；spots = [x, y, z, 半徑, tiny] 局部保留細節；
 * keep = 不動、solid = 整塊保留、protect = 貼圖接縫不准動、fog = 越遠越粗 */
const B={normal:1,uv:1,free:true};
/* 地板：挖了洞的石板換成一整片，鑲紋抬高 1 公分蓋在上面 */
function hallFloor(P){const s=P.find(p=>p.name==='Pavement_Slate'),V=s.W,U=s.UV,n=V.length/3;const fit=k=>{let S=[[0,0,0],[0,0,0],[0,0,0]],r=[0,0,0];for(let i=0;i<n;i++){const x=[V[i*3],V[i*3+2],1];for(let a=0;a<3;a++){for(let b=0;b<3;b++)S[a][b]+=x[a]*x[b];r[a]+=x[a]*U[i*2+k];}}for(let a=0;a<3;a++){const d=S[a][a];for(let b=0;b<3;b++)S[a][b]/=d;r[a]/=d;for(let c=0;c<3;c++)if(c!==a){const f=S[c][a];for(let b=0;b<3;b++)S[c][b]-=f*S[a][b];r[c]-=f*r[a];}}return r;};
 const a=fit(0),b=fit(1);let e=0,x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(let i=0;i<n;i++){const x=V[i*3],z=V[i*3+2];e=Math.max(e,Math.abs(a[0]*x+a[1]*z+a[2]-U[i*2]),Math.abs(b[0]*x+b[1]*z+b[2]-U[i*2+1]));x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);}
 if(e>1e-3)throw Error('石板貼圖座標不是平面投影 '+e);const c=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];s.W=Float32Array.from(c.flatMap(q=>[q[0],0,q[1]]));s.Nr=Float32Array.from(c.flatMap(()=>[0,1,0]));s.UV=Float32Array.from(c.flatMap(q=>[a[0]*q[0]+a[1]*q[1]+a[2],b[0]*q[0]+b[1]*q[1]+b[2]]));s.I=Uint32Array.from([0,2,1,0,3,2]);s.th=new Float32Array(2).fill(9);
 P.forEach(p=>{const up=p.name==='Pavement_Inlay'?.0125:p.name==='Pavement_InlayShade'?.007:0;if(up)for(let i=1;i<p.W.length;i+=3)p.W[i]+=up;});}
/* 草叢：原本三片交叉，鏡頭幾乎固定，只留最正對鏡頭的一片並加寬 */
function meadow(P){const p=P.find(q=>q.name==='VeilmoorMeadow'),I=[],n=p.I.length/6,W=p.W,seen=[];const quad=q=>[...new Set(p.I.slice(q*6,q*6+6))];
 for(let q=0;q<n;q+=3){let best=-1,bk=-1,vs;for(let k=0;k<3&&q+k<n;k++){const v=quad(q+k),a=v[0]*3,b=v[1]*3;let dx=W[b]-W[a],dz=W[b+2]-W[a+2];const l=Math.hypot(dx,dz);const cx=(W[a]+W[b])/2,cz=15.8-(W[a+2]+W[b+2])/2,m=Math.hypot(cx,cz);const f=Math.abs((-dz*(-cx)+dx*cz)/(l*m))*Math.sqrt(l);if(f>best){best=f;bk=q+k;vs=v;}}
  const w=1.12;const [a,b,c,d]=vs;for(const [i,j] of [[a,b],[d,c]]){for(const k of [0,2]){const m=(W[i*3+k]+W[j*3+k])/2,h=(W[j*3+k]-W[i*3+k])/2*w;W[i*3+k]=m-h;W[j*3+k]=m+h;}}I.push(...p.I.slice(bk*6,bk*6+6));}
 p.I=Uint32Array.from(I);p.th=new Float32Array(I.length/3).fill(9);}
/* 草叢變少：由大到小放，已經被蓋住八成以上的就不放 */
const EYE=[0,6.9,15.8],LEN=Math.hypot(5.3,25.8),SY=5.3/LEN,CZ=25.8/LEN;
const screen=(x,y,z)=>{const dy=y-EYE[1],dz=EYE[2]-z,d=dz*CZ-dy*SY;return [x/d,(dy*CZ+dz*SY)/d,d];};
function thin(P,name,limit,mat){const p=P.find(q=>q.name.startsWith(name)&&(!mat||mat.test(q.mat))),n=p.I.length/6,Q=[];for(let q=0;q<n;q++){const v=[...new Set(p.I.slice(q*6,q*6+6))].map(i=>screen(p.W[i*3],p.W[i*3+1],p.W[i*3+2])),x=v.map(a=>a[0]),y=v.map(a=>a[1]);Q.push({q,a:Math.min(...x),b:Math.max(...x),c:Math.min(...y),e:Math.max(...y)});}
 Q.forEach(o=>o.s=(o.b-o.a)*(o.e-o.c));Q.sort((a,b)=>b.s-a.s);const N=3000,g=new Uint8Array(N*N),at=v=>Math.max(0,Math.min(N-1,Math.floor((v+1.5)/3*N))),keep=[];for(const o of Q){let on=0,all=0;for(let y=at(o.c);y<=at(o.e);y++)for(let x=at(o.a);x<=at(o.b);x++){all++;on+=g[y*N+x];}if(on/all>limit)continue;keep.push(o.q);for(let y=at(o.c);y<=at(o.e);y++)for(let x=at(o.a);x<=at(o.b);x++)g[y*N+x]=1;}
 keep.sort((a,b)=>a-b);p.I=Uint32Array.from(keep.flatMap(q=>[...p.I.slice(q*6,q*6+6)]));p.th=new Float32Array(p.I.length/3).fill(9);return keep.length;}
const cut=P=>{const h=P.find(p=>p.name==='Horizon');h.I=h.I.slice(0,3);h.th=h.th.slice(0,1);};
/* remap：重複鋪的石紋、木紋、鐵，減面時不管貼圖座標，減完再照原本的面投影回去 */
const R={remap:true};
module.exports={showScale:.4,
 castle:{eps:5.3,base:B,rules:[[/Warden/,{eps:.42}],[/Firepit/,{eps:1.2}],[/walkway.*Arcade/,{eps:.12}],[/walkway/,{eps:.12,remap:true}],[/large_castle_door/,{eps:.55}],[/Ward|Skyline/,{eps:.3,remap:true}],[/glass/,{solid:true}],[/CoursedStone|trim_1|wall_1|plaster/,{eps:.8,remap:true}]]},
 square:{eps:5.3,base:B,rules:[[/Horizon/,{keep:true}],[/GuildHouse/,{eps:.6}],[/^Lantern.*glass/,{solid:true,eps:.6}],[/^Lantern/,{eps:.7,lose:3}],[/Oak|Limestone|Inside|Roof|Terrace|Moss|\/(Cream|Red|Blue)/,{eps:.8,remap:true}]],before:cut},
 shrine:{eps:5.3,base:B,rules:[[/Horizon|Banner/,{keep:true}],[/Oracle/,{eps:.8}],[/Limestone|Brass|MossStone|Iron|Terrace/,{eps:.8,remap:true}]],before:cut},
 hall:{eps:5.3,base:B,rules:[[/Pavement_Slate/,{keep:true}],[/Pavement/,{eps:.4}],[/Orrery/,{eps:.12,lose:2,tiny:1}],[/Chandeliers_Gilt/,{eps:.35,lose:2,tiny:1}],[/Pewter/,{eps:.2}],[/Wax/,{eps:.4}],[/Banquet_Gilt/,{eps:.4}],[/HighTable_(Honey|Parchment|Gilt|Pewter)/,{eps:.25}],[/Banquet_|Hearth|Mantel/,{eps:.8}],[/GalleryBalustrade/,{eps:.2}],[/Hammerbeams|GreatRoof|LowerGallery/,{eps:1.3,protect:true}],[/Timber|Gallery/,{eps:.7}]],before:hallFloor},
 veilmoor:{spots:[[6.75,5.84,-22.85,.75,1],[-9.85,6.1,-28.89,.95,1],[-1.55,6.1,-28.89,.95,1]],tiny:8,shadowEps:5,shadowMin:3,eps:9,base:Object.assign({fog:1,speck:4},B),rules:[[/Urn/,{eps:.6,lose:2,tiny:1,protect:true}],[/Wax/,{eps:.2,lose:2}],[/Bronze/,{eps:.28,remap:true}],[/CryptIron/,{eps:.22,tiny:3,remap:true}],[/CryptCopper|CryptAmber|CryptLantern/,{eps:.4,remap:true}],[/GateCastIron|GateOxide/,{eps:1,remap:true}],[/MoorBark/,{eps:.7,fog:.6}],[/CryptRecess/,{eps:.025,fog:0}],[/^CryptStone/,{eps:.025,fog:0}],[/CryptStone/,{eps:.5,remap:true}],[/^CryptCarving/,{eps:.75,lose:3,remap:true}],[/Gate_CryptCarving/,{eps:.6,lose:3,remap:true}],[/Terrace_CryptCarving/,{eps:1.2,remap:true}],[/Graves/,{eps:.8,fog:1,lose:9,remap:true}],[/Ivy/,{eps:1.1,lose:6,slip:20,slipA:60,tiny:1}]],before:P=>{meadow(P);console.log('草叢',thin(P,'VeilmoorMeadow',.95));}}};
