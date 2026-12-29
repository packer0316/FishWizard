// node tools/library/covers.js [預覽.png]。四本浮書的書皮圖稿，寫成 tools/lit_worlds/source/pack_covers.js 的 tex_covers。遊戲讀的是烘好的場景，重畫後要跑 node tools/lit_worlds library。
// 四款由左到右：酒紅（太陽）、墨綠（藤葉）、褐（羅盤星）、藏青（新月）。花紋左右對稱，每款只存右半邊，js/library.js 的 folios 鏡射回來。
// 通道：R = 高度（128 是皮面）、G = 金的部分（燙金與黃銅包角）、B = 皮面加深（內框的染色與壓痕）。
'use strict';
const fs=require('fs'),path=require('path'),sharp=require('sharp');
const W=690,H=1840,CW=160,CH=426,K=4;                      // 書皮半寬、高（公釐），每款的像素
const PI=Math.PI,f=v=>v.toFixed(1),mid=H/2;
const at=(r,a,x=0,y=mid)=>f(x+r*Math.sin(a))+','+f(y-r*Math.cos(a));   // a 從正上方順時針
const poly=pts=>`<polygon points="${pts.join(' ')}"/>`;
const ring=(r,w,y=mid)=>`<circle cx="0" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-width="${w}"/>`;
const disc=(r,x=0,y=mid)=>`<circle cx="${f(x)}" cy="${f(y)}" r="${r}"/>`;
const line=(d,w)=>`<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
// 方框：離書皮邊緣 inset，四角可削成斜角或內凹的圓角
const frame=(inset,w,cut=0,round=false)=>{
  const x=W-inset,y0=inset,y1=H-inset,c=round?`A${cut},${cut} 0 0 0 `:'L';
  return line(`M-20,${y0}L${x-cut},${y0}${c}${x},${y0+cut}L${x},${y1-cut}${c}${x-cut},${y1}L-20,${y1}`,w);
};
// 內框四角的捲草：以角落為原點往框內長，沿對角線對稱
const corner=(inset,k,body)=>[1,-1].map(s=>`<g transform="translate(${W-inset},${s>0?inset:H-inset}) scale(${-k},${s*k})">${body}<g transform="matrix(0,1,1,0,0,0)">${body}</g></g>`).join('');
const scroll=line('M34,34C120,14 262,22 272,92C276,142 206,148 200,106C198,84 224,76 236,92',17)
  +'<path d="M36,36C104,44 168,96 190,190C96,168 44,104 36,36Z"/><path d="M268,60C312,40 348,46 376,72C338,92 300,90 268,60Z"/>';
const star=(n,R,r,x=0,y=mid,a0=0)=>poly(Array.from({length:2*n},(_,i)=>at(i%2?r:R,a0+i*PI/n,x,y)));
const along=(inset,step,fn)=>{                             // 沿著方框邊排列的小飾件
  let s='';const x=W-inset,h=H-2*inset,n=Math.round(h/step),m=Math.round(x/step);
  for(let i=1;i<n;i++)s+=fn(x,inset+h*i/n);
  for(let i=0;i<m;i++)s+=fn(x*i/m,inset)+fn(x*i/m,H-inset);
  return s;
};
const diamond=(x,y,a,b)=>poly([`${f(x)},${f(y-b)}`,`${f(x+a)},${f(y)}`,`${f(x)},${f(y+b)}`,`${f(x-a)},${f(y)}`]);
const big=(k,body)=>`<g transform="translate(0,${f(mid*(1-k))}) scale(${k})">${body}</g>`;   // 中央圖案以書心放大
const leaf=(x,y,a,l,w)=>`<path transform="translate(${f(x)},${f(y)}) rotate(${a})" d="M0,0C${w},${-l*.3} ${w},${-l*.7} 0,${-l}C${-w},${-l*.7} ${-w},${-l*.3} 0,0Z"/>`;

const art=[
  // 酒紅：太陽。雙框夾一排圓珠。
  {foil:frame(74,30)+frame(158,11)+along(118,92,(x,y)=>disc(9,x,y))+corner(166,.98,scroll)
    +big(1.30,ring(292,24)+ring(250,9)
    +Array.from({length:16},(_,i)=>i%2?poly([at(112,i*PI/8-.11),at(206,i*PI/8),at(112,i*PI/8+.11)]):poly([at(112,i*PI/8-.17),at(238,i*PI/8),at(112,i*PI/8+.17)])).join('')
    +ring(88,19)+disc(42)+Array.from({length:8},(_,i)=>disc(15,...at(330,i*PI/4+PI/8).split(',').map(Number))).join('')
    +diamond(0,mid-392,34,56)+diamond(0,mid+392,34,56)),
   panel:`<rect x="-20" y="158" width="${W-138}" height="${H-316}"/>`, boss:disc(86)},
  // 墨綠：菱形框裡一枝往上長的藤葉。內框四角內凹。
  {foil:frame(74,30)+corner(118,.98,scroll)
    +big(1.16,line(`M0,${mid-560}L352,${mid}L0,${mid+560}`,26)+line(`M0,${mid-478}L300,${mid}L0,${mid+478}`,10)
    +line(`M0,${mid+390}L0,${mid-300}`,19)+leaf(0,mid-262,0,150,46)
    +[[230,62,190],[90,56,205],[-50,48,190],[-180,40,140]].map(([y,a,l])=>leaf(0,mid+y,a,l,46)).join('')
    +disc(27,392,mid)),
   panel:big(1.16,`<polygon points="0,${mid-540} 340,${mid} 0,${mid+540}"/>`), boss:''},
  // 褐：八角羅盤星。框內一排菱形。
  {foil:frame(74,30)+frame(176,11,86)+along(126,120,(x,y)=>diamond(x,y,12,20))+corner(214,.84,scroll)
    +big(1.42,ring(238,21)+ring(196,9)
    +star(4,250,60,0,mid,PI/4)+poly([at(420,0),at(66,PI/4),at(318,PI/2),at(66,3*PI/4),at(420,PI)])
    +Array.from({length:24},(_,i)=>disc(8,...at(217,i*PI/12+PI/24).split(',').map(Number))).join('')),
   cut:big(1.42,line(`M0,${mid-392}L0,${mid+392}M0,${mid}L292,${mid}`,7)+ring(40,10)),
   panel:`<polygon points="-20,176 ${W-262},176 ${W-176},262 ${W-176},${H-262} ${W-262},${H-176} -20,${H-176}"/>`, boss:''},
  // 藏青：朝上的新月托著一顆星，外圍一圈小星。
  {foil:frame(74,30)+frame(134,10)+corner(156,.94,scroll)
    +big(1.30,`<path d="M0,${mid+250}A250,250 0 0 0 226,${mid-106}A196,196 0 0 1 0,${mid+142}Z"/>`
    +star(5,128,52,0,mid-46)+ring(338,17)
    +Array.from({length:12},(_,i)=>star(4,i%3?25:46,i%3?9:14,...at(404,i*PI/6).split(',').map(Number))).join('')
    +star(4,58,17,0,mid-512)+star(4,58,17,0,mid+512)),
   panel:big(1.30,disc(328)), boss:''}
];
// 黃銅包角：兩個外角，內緣是花瓣形，中間一顆圓釘
const cap=s=>`<g transform="translate(${W},${s>0?0:H}) scale(-1,${s})">`;
const caps=body=>[1,-1].map(s=>cap(s)+body+'</g>').join('');
const plate='<path d="M-80,-80L244,-80L244,-10C238,52 196,66 168,60C176,104 150,130 116,122C126,154 104,176 60,168C66,196 52,238 -10,244L-80,244Z"/>';
// 四周多畫 M 像素再裁掉，左半邊也鏡射畫出來：模糊時邊界兩側才接得上
const M=40,mx=M*W/CW/K,my=M*H/CH/K;
const svg=(body,blur=0)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CW*K+2*M}" height="${CH*K+2*M}" viewBox="${-mx} ${-my} ${W+2*mx} ${H+2*my}" preserveAspectRatio="none"><rect x="-90" y="-90" width="${W+180}" height="${H+180}" fill="#000"/><defs><filter id="b" filterUnits="userSpaceOnUse" x="${-mx}" y="${-my}" width="${W+2*mx}" height="${H+2*my}"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><g fill="#fff"${blur?' filter="url(#b)"':''}>${body}<g transform="scale(-1,1)">${body}</g></g></svg>`);
const gray=async s=>(await sharp(s).extract({left:M,top:M,width:CW*K,height:CH*K}).extractChannel(0).raw().toBuffer({resolveWithObject:true})).data;

(async()=>{
  const cells=[];
  for(const a of art){
    const [foil,soft,plates,rise,boss,panel,cut,seam]=await Promise.all([
      svg(a.foil),svg(a.foil,9),svg(caps(plate)),svg(caps(plate),7),svg(a.boss+caps(disc(30,74,74)),8),svg(a.panel,5),svg(a.cut||'',2),svg(caps(line('M0,206C70,204 128,150 146,92C156,60 190,30 206,0',9)),3)].map(gray));
    const n=foil.length,out=Buffer.alloc(n*3);
    for(let i=0;i<n;i++){
      const plate=plates[i]/255,p=rise[i]/255,gilt=Math.max(foil[i]/255*(1-cut[i]/255)*(1-plate),plate);
      // 燙金壓進皮裡，壓痕邊緣的皮微微鼓起；內框整片低一點；包角、圓釘凸出來。
      const press=(soft[i]/255)*(1-p),h=128-34*press-16*panel[i]/255*(1-p)+78*p+44*boss[i]/255-40*seam[i]/255*p;
      out[i*3]=Math.max(0,Math.min(255,h));
      out[i*3+1]=255*gilt;
      out[i*3+2]=255*Math.min(1,.62*panel[i]/255+.55*press+.8*Math.max(0,p-plate));
    }
    cells.push(await sharp(out,{raw:{width:CW*K,height:CH*K,channels:3}}).resize(CW,CH,{kernel:'mitchell'}).png().toBuffer());
  }
  const sheet=await sharp({create:{width:CW*4,height:CH,channels:3,background:'#800000'}})
    .composite(cells.map((input,i)=>({input,left:i*CW,top:0}))).removeAlpha().png().toBuffer();
  if(process.argv[2])await sharp(sheet).toFile(process.argv[2]);
  const webp=await sharp(sheet).webp({nearLossless:true,quality:40,effort:6}).toBuffer();
  const file=path.join(__dirname,'../lit_worlds/source/pack_covers.js');
  const entry='/* 由 tools/library/covers.js 產生：浮書的書皮花紋。光影已烘進場景，只有烘焙工具與 ?lit=0 會載入 */\n(window.ASSETS = window.ASSETS || {}).tex_covers = "data:image/webp;base64,'+webp.toString('base64')+'";\n';
  fs.writeFileSync(file,entry);
  console.log('tex_covers',CW*4+'x'+CH,webp.length,'pack_covers.js',fs.statSync(file).size);
})().catch(e=>{console.error(e);process.exitCode=1;});
