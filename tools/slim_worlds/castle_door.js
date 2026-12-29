/* 古堡大門的窗格與門縫。
 *
 * 窗格的鐵條、門縫在平常視角都不到兩個像素寬，鏡頭輕輕一晃，每一幀取到的點就不一樣，看起來像花紋一直在轉。
 *   窗格：拿掉立體的鐵條和木框，改畫進門板貼圖原本挖空的那一格。貼圖有縮小圖，怎麼晃都是穩的；不多一張貼圖。
 *   門縫：門扇的外緣推出去蓋住門框，左門的內緣伸到右門後面，木框頂端伸到石拱後面，縫裡就不會露出後面的黑底。
 * 兩件事都從原始模型算，跑 node tools/slim_worlds castle <輸出.glb> 時一起做。 */
'use strict';
const {execFileSync}=require('child_process');
const SOURCE='688c955:assets/worlds/Moonkeep_v2.glb';
const MATERIAL='large_castle_door';
const OVER=.04, BEHIND=.06, TOP=.1;                   // 蓋住門框、伸到右門後面、木框頂端往上伸的寬度（公尺）
const TUCK=.03;                                       // 右門中縫壓條的側邊往內收，藏到壓條正面後方
const PROUD=.012;                                     // 鐵片、門環往前移，免得減面後陷進門板裡
const WINDOW={x:[.54,1.04],y:[2.82,3.29]};            // 窗格的範圍（左門的 x 是負的）

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
const point=(p,i)=>[p.W[i*3],p.W[i*3+1],p.W[i*3+2]];
const corners=(p,t)=>[p.I[t*3],p.I[t*3+1],p.I[t*3+2]];

/* 把一扇門分成主門板、窗格的鐵條、窗洞的木框，並找出正面門板的洞口四角 */
function leaf(p){
  const side=/left/.test(p.name)?-1:1;
  const inside=w=>side*w[0]>WINDOW.x[0]&&side*w[0]<WINDOW.x[1]&&w[1]>WINDOW.y[0]&&w[1]<WINDOW.y[1];
  const ids=new Map(),up=[],find=x=>{while(up[x]!==x) x=up[x]=up[up[x]]; return x;};
  const at=Array.from({length:p.W.length/3},(_,i)=>{
    const k=point(p,i).map(v=>Math.round(v*2e3)).join();
    if(!ids.has(k)){ids.set(k,up.length);up.push(up.length);}
    return ids.get(k);
  });
  const n=p.I.length/3,pieces=new Map();
  for(let t=0;t<n;t++){
    const [a,b,c]=corners(p,t).map(i=>find(at[i]));
    up[find(b)]=a; up[find(c)]=find(a);
  }
  for(let t=0;t<n;t++){
    const k=find(at[p.I[t*3]]);
    if(!pieces.has(k)) pieces.set(k,[]);
    pieces.get(k).push(t);
  }
  const [board,...rest]=[...pieces.values()].sort((a,b)=>b.length-a.length);
  const middle=ts=>ts.flatMap(t=>corners(p,t)).reduce((c,i)=>add(c,point(p,i),1/ts.length/3),[0,0,0]);
  const bars=rest.filter(ts=>inside(middle(ts))).flat();
  // 門板本身的面都有一角在範圍外；整面都在範圍裡的是木框與洞壁
  const frame=board.filter(t=>corners(p,t).every(i=>inside(point(p,i)))),gone=new Set(frame);
  const front=board.filter(t=>{
    const [a,b,c]=corners(p,t).map(i=>point(p,i));
    return !gone.has(t)&&unit(cross(sub(b,a),sub(c,a)))[2]>.9;
  });
  const hole=[...new Set(front.flatMap(t=>corners(p,t)))].filter(i=>inside(point(p,i)))
    .sort((a,b)=>point(p,a)[1]-point(p,b)[1]);
  if(hole.length!==4||!bars.length||!frame.length) throw Error('大門的窗格跟預期不同：'+p.name);
  const ltr=(a,b)=>point(p,a)[0]-point(p,b)[0],ring=[...hole.slice(0,2).sort(ltr),...hole.slice(2).sort(ltr)];   // 左下、右下、左上、右上
  const [a,b,c]=ring.map(i=>point(p,i)),right=unit(sub(b,a));
  return {p,side,board,remove:bars.concat(frame),hole:ring,right,out:unit(cross(right,sub(c,a))),   // out = 門板正面的方向
    panel:front.find(t=>corners(p,t).some(i=>hole.includes(i)))};
}
const leaves=P=>P.filter(p=>/^large_castle_door_(left|right)$/.test(p.name)).map(leaf);

/* 門框內緣（左右對稱）。門扇上離它不到 5 公分的點就是外緣，回傳要往哪邊推 */
const ARCH=[[1.695,-1],[1.695,4.734],[1.479,4.935],[1.223,5.127],[.938,5.273],[.613,5.386],[.272,5.447],[0,5.464]];
function outward(x,y){
  let near=.05,dir=[0,0];
  for(let i=1;i<ARCH.length;i++){
    const [ax,ay]=ARCH[i-1],dx=ARCH[i][0]-ax,dy=ARCH[i][1]-ay,l=Math.hypot(dx,dy);
    const k=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l/l)),d=Math.hypot(x-ax-dx*k,y-ay-dy*k);
    if(d<near){near=d;dir=[dy/l,-dx/l];}
  }
  return dir;
}
function closeGaps({p,side,board,hole,right,out}){
  const base=point(p,hole[0]),h=right.map(v=>v*side);   // 沿著門扇，從中縫指向門軸
  for(const i of new Set(board.flatMap(t=>corners(p,t)))){
    const w=point(p,i),depth=dot(sub(w,base),out);
    let along=0,up=0;
    // 只推正面的邊。背面的邊留在原位，門的側面就藏到正面後方，不會露出一條細線
    if(depth>-.03){
      const [x,y]=outward(Math.abs(w[0]),w[1]);
      along=x*OVER; up=y*OVER;
      if(side<0&&w[0]>-.05) along-=BEHIND;
      if(side>0&&w[0]<0&&depth<.09) along+=TUCK;
    }
    const q=add(w,h,along); q[1]+=up;
    p.W.set(q,i*3);
  }
}

/* 減面之前先換掉：拿掉窗格的立體零件，洞口補平，再把縫蓋住 */
function replace(P){
  const arch=P.find(p=>p.name==='large_castle_door_frame').W;
  for(let i=1;i<arch.length;i+=3) if(arch[i]>5.55) arch[i]+=TOP;
  for(const l of leaves(P)){
    const {p}=l,gone=new Set(l.remove),[a,b,c,d]=l.hole,I=[],th=[];
    const board=new Set(l.board.flatMap(t=>corners(p,t)));
    for(let i=0;i<p.W.length/3;i++) if(!board.has(i)) p.W.set(add(point(p,i),l.out,PROUD),i*3);
    for(let t=0;t<p.I.length/3;t++) if(!gone.has(t)){I.push(...corners(p,t));th.push(p.th[t]);}
    closeGaps(l);
    p.I=Uint32Array.from([...I,a,b,d,a,d,c]); p.th=Float32Array.from([...th,9,9]);
  }
}

/* ---------- 把窗格畫進貼圖 ---------- */
/* 尺寸是公尺，從窗洞中心量起。鐵條比原本細一點、外圈的縫寬一點，縮到十幾個像素還看得出格子 */
const HALF=[.232,.213], OPEN=[.187,.171], BARS=[.104,.099], THICK=.034, REACH=.275;
const LOOK={                                          // 顏色、粗糙度、金屬度
  frame:[[124,94,69],.9,0],
  bar:[[92,84,73],.62,0],
  end:[[44,38,33],.75,0],                             // 鐵條伸到木板上的那一小段
  hole:[[0,0,0],1,1],                                 // 黑色金屬完全不反光；非金屬就算全黑也會映出火光
};
function draw(a,b){
  const x=Math.abs(a),y=Math.abs(b),open=x<OPEN[0]&&y<OPEN[1],r=THICK/2;
  const s=(x-BARS[0])/r,t=(y-BARS[1])/r,kind=open?'bar':'end';
  if(Math.abs(s)<1&&y<REACH) return {kind,tilt:[s*Math.sign(a),0]};
  if(Math.abs(t)<1&&x<REACH) return {kind,tilt:[0,t*Math.sign(b)]};
  if(open) return {kind:'hole',tilt:[0,0]};
  return x<HALF[0]&&y<HALF[1]?{kind:'frame',tilt:[0,0]}:null;
}
const toLinear=v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const toByte=v=>255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055);
/* 這個三角形上，貼圖往右、往下一格對應的世界座標 */
function mapping(p,t){
  const v=corners(p,t),[A,B,C]=v.map(i=>point(p,i)),e=sub(B,A),f=sub(C,A);
  const [a,b,c]=v.map(i=>[p.UV[i*2],p.UV[i*2+1]]),s=b[0]-a[0],q=c[0]-a[0],r=b[1]-a[1],w=c[1]-a[1],D=s*w-q*r;
  return {A,at:a,du:e.map((x,k)=>(x*w-f[k]*r)/D),dv:e.map((x,k)=>(f[k]*s-x*q)/D)};
}
async function paint(){
  const L=require('./reduce'),sharp=require('sharp');
  const {g,P}=L.load(execFileSync('git',['show',SOURCE],{cwd:__dirname,maxBuffer:1<<28}));
  P.filter(p=>p.mat===MATERIAL).forEach(L.weld);
  const [color,normal,metal]=await Promise.all(images(g.j).map(async im=>{
    const v=g.j.bufferViews[im.bufferView],o=v.byteOffset||0;
    const {data,info}=await sharp(g.bin.subarray(o,o+v.byteLength)).removeAlpha().raw().toBuffer({resolveWithObject:true});
    return {data,N:info.width};
  }));
  const N=color.N,S=8,M=6;
  for(const {p,hole,panel} of leaves(P)){
    const {A,at,du,dv}=mapping(p,panel),[a,b,,d]=hole.map(i=>point(p,i)),mid=add(a,d).map(x=>x/2),h=unit(sub(b,a));
    const U=unit(du),V=unit(dv);
    const us=hole.map(i=>p.UV[i*2]*N),vs=hole.map(i=>p.UV[i*2+1]*N);
    for(let y=Math.floor(Math.min(...vs))-M;y<Math.max(...vs)+M;y++) for(let x=Math.floor(Math.min(...us))-M;x<Math.max(...us)+M;x++){
      const o=(y*N+x)*3,c=[0,0,0],n=[0,0,0];
      let rough=0,met=0,k=0;
      for(let j=0;j<S*S;j++){
        const w=sub(add(add(A,du,(x+(j%S+.5)/S)/N-at[0]),dv,(y+((j/S|0)+.5)/S)/N-at[1]),mid),q=draw(dot(w,h),w[1]);
        if(!q) continue;
        const [rgb,r,m]=LOOK[q.kind],t=[h[0]*q.tilt[0]*.5,q.tilt[1]*.5,h[2]*q.tilt[0]*.5];
        rgb.forEach((v,i)=>{c[i]+=toLinear(v);}); rough+=r*255; met+=m*255; k++;
        n[0]+=dot(t,U); n[1]-=dot(t,V); n[2]++;        // 法線圖的綠色朝上，跟貼圖往下相反
      }
      if(!k) continue;
      const f=k/S/S,set=(im,i,v)=>{im.data[o+i]=Math.max(0,Math.min(255,Math.round(v)));};
      const was=unit([0,1,2].map(i=>normal.data[o+i]/127.5-1)),now=unit(n),e=unit(now.map((v,i)=>v*f+was[i]*(1-f)));
      for(let i=0;i<3;i++){
        set(color,i,toByte(c[i]/k*f+toLinear(color.data[o+i])*(1-f)));
        set(normal,i,(e[i]+1)*127.5);
      }
      set(metal,1,rough/k*f+metal.data[o+1]*(1-f));
      set(metal,2,met/k*f+metal.data[o+2]*(1-f));
    }
  }
  // 用原圖的壓縮設定存回去，沒改到的地方幾乎不變
  return Promise.all([[color,{quality:84}],[normal,{quality:75,progressive:true}],[metal,{quality:75,progressive:true}]]
    .map(([im,o])=>sharp(im.data,{raw:{width:N,height:N,channels:3}}).jpeg({chromaSubsampling:'4:2:0',...o}).toBuffer()));
}
/* 大門的三張圖：顏色、法線、粗糙與金屬 */
function images(j){
  const m=j.materials.find(o=>o.name===MATERIAL),r=m.pbrMetallicRoughness;
  return [r.baseColorTexture,m.normalTexture,r.metallicRoughnessTexture].map(s=>j.images[j.textures[s.index].source]);
}

/* 寫檔時把三張圖換成畫好窗格的版本。影像函式庫只有非同步的，所以另開一個程序畫 */
function surfaces(j){
  const out=JSON.parse(execFileSync(process.execPath,[__filename],{maxBuffer:1<<28,encoding:'utf8'}));
  return new Map(images(j).map((im,i)=>[im,Buffer.from(out[i],'base64')]));
}
module.exports={replace,surfaces,paint,leaves};
if(require.main===module) paint().then(a=>process.stdout.write(JSON.stringify(a.map(b=>b.toString('base64')))),e=>{console.error(e);process.exit(1);});
