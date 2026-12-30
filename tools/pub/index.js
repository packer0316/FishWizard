/* 紅心酒館（js/pub.js 的場景）從無到有：node tools/pub [選項]
 *   （沒有選項）    下載素材 → 畫海報 → Blender 建模、烘光影 → assets/worlds/DartPub_v1.glb（24 核心約 20 分鐘）
 *   --draft        烘一半大小、取樣少的試看版（約 2 分鐘）
 *   --look a,b     不烘，直接渲染這些鏡位到暫存資料夾的 look/（約 10 秒一張；鏡位名稱在 build.py 的 SHOTS，all = 全部）
 *   --lights g+g   配 --look：只開這幾組燈（fire bar rest neon）
 *   --compose      不重烘，只用上次的四組光照重新合成、打包（改 compose.py 的比例時用）
 *   --cache 路徑   素材與中間檔放哪裡（預設系統暫存的 dartpub，約 300 MB，可刪；進度看裡面的 log.txt）　--out 路徑   GLB 寫到哪裡　--blender 路徑
 * 烘完把印出來的檔案大小填進 js/preload.js 的 pub 那一行。素材全部是 Poly Haven 的 CC0（清單在 assets.json），海報、招牌、酒標是 art.js 自己畫的。 */
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process'),A=process.argv.slice(2),opt=(n,d)=>{const i=A.indexOf('--'+n);return i<0?d:A[i+1];},has=n=>A.includes('--'+n);
const ROOT=path.join(__dirname,'..','..'),NM=opt('modules',[path.join(ROOT,'tools','node_modules'),path.join(__dirname,'node_modules')].find(d=>fs.existsSync(path.join(d,'sharp')))||path.join(ROOT,'tools','node_modules'));
const C=path.resolve(opt('cache',path.join(os.tmpdir(),'dartpub'))),OUT=path.resolve(opt('out',path.join(ROOT,'assets','worlds','DartPub_v1.glb'))),BL=opt('blender',process.env.BLENDER||'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'),BK=path.join(C,'bake');
const LOG=path.join(C,'log.txt'),run=(cmd,a)=>{const at=fs.statSync(LOG).size,fd=fs.openSync(LOG,'a'),r=spawnSync(cmd,a,{stdio:['ignore',fd,fd]});fs.closeSync(fd);const t=fs.readFileSync(LOG).subarray(at).toString('utf8');t.split(/\r?\n/).filter(l=>/^\[ *[\d.]+s\]|KB|下載|失敗|合成/.test(l)).forEach(l=>console.log(l));if(r.status||/Traceback|Error: Python/.test(t)){console.error(t.slice(-2500));process.exit(1);}};
fs.mkdirSync(C,{recursive:true});fs.writeFileSync(LOG,'');const js=(f,...a)=>run(process.execPath,[path.join(__dirname,f),...a]),bl=(...a)=>run(BL,['-b','--factory-startup','--python-exit-code','1','-P',path.join(__dirname,'build.py'),'--',C,...a]);
if(has('compose'))run(BL,['-b','--factory-startup','--python-exit-code','1','-P',path.join(__dirname,'compose.py'),'--',BK]);
else{js('fetch.js',path.join(C,'ph'));js('art.js',path.join(C,'art'),path.join(NM,'sharp'));if(has('look')){bl(path.join(C,'look'),'look',opt('look','all'),'1280','48',...(opt('lights')?[opt('lights')]:[]));console.log('圖在',path.join(C,'look'));process.exit(0);}
 bl(BK,'bake',...(has('draft')?['.5','24']:['1','96']));}
js('pack.js',BK,OUT,NM);console.log('寫好',OUT,fs.statSync(OUT).size,'位元組（js/preload.js 的 size）');
