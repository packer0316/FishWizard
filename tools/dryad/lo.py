# python lo.py 目標 權重 [stage1]：hand,arm,head,face,tors,skirt,root
import numpy as np,sys,subprocess
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
if 'stage1' in sys.argv:
    z=np.load('hi0.npz');Q=z['Q'];z['V'].astype(np.float32).tofile('hi.v');np.concatenate([Q[:,[0,1,2]],Q[:,[0,2,3]]]).astype(np.uint32).tofile('hi.f');print(subprocess.run(['node','qem.js','160000','mid','stage1'],capture_output=True,text=True))
from collections import defaultdict
F=np.fromfile('mid.f',np.uint32).reshape(-1,3).astype(int)
while True:       # 正反兩面貼在一起的碎片丟掉
    k=defaultdict(list)
    for i,t in enumerate(np.sort(F,1).tolist()): k[tuple(t)].append(i)
    bad=[i for v in k.values() if len(v)>1 for i in v[:2]]
    if not bad: break
    print('fins',len(bad));F=np.delete(F,bad,0)
F.astype(np.uint32).tofile('mid.f')
V=np.fromfile('mid.v',np.float32).reshape(-1,3).astype(float);mx=np.abs(V[:,0]+.06)-.06;y=V[:,1];zz=V[:,2]
hand=(1-ss(1.86,1.93,y))*ss(.60,.66,mx)*ss(1.10,1.2,y);arm=ss(.40,.47,mx)*ss(1.86,1.93,y)*(1-ss(2.95,3.1,y));head=ss(3.38,3.46,y);face=head*(1-ss(3.80,3.95,y))*ss(.20,.34,zz)*(np.abs(V[:,0]+.07)<.26);tors=ss(2.45,2.6,y)*(1-ss(3.38,3.46,y))*(1-ss(.40,.47,mx));root=1-ss(.7,.95,y)
W=dict(zip(['hand','arm','head','face','tors','skirt','root'],[np.log(float(x)) for x in sys.argv[2].split(',')]));w=np.full(len(V),W['skirt'])
for k,v in(('root',root),('tors',tors),('arm',arm),('head',head),('face',face),('hand',hand)): w=w*(1-v)+W[k]*v
low=ss(.02,.10,y)*.8+.2;w=np.exp(w)*low       # 貼地的底部看不到
w.astype(np.float32).tofile('w.bin');r=subprocess.run(['node','--max-old-space-size=4000','qem.js',sys.argv[1],'lo','w.bin'],capture_output=True,text=True);print(r.stdout,r.stderr[:600])
V=np.fromfile('lo.v',np.float32).reshape(-1,3);F=np.fromfile('lo.f',np.uint32).reshape(-1,3).astype(int);c=V[F].mean(1);cx=np.abs(c[:,0]+.06)-.06
R={'hand':(c[:,1]<1.9)&(c[:,1]>1.15)&(cx>.62),'arm':(cx>.44)&(c[:,1]>1.9)&(c[:,1]<3.3),'face':(c[:,1]>3.4)&(c[:,1]<3.9)&(c[:,2]>.27),'head':(c[:,1]>3.42),'tors':(c[:,1]>2.5)&(c[:,1]<=3.42)&(cx<=.44),'root':c[:,1]<.8};R['skirt']=(c[:,1]>=.8)&(c[:,1]<=2.5)&~R['arm']&~R['hand']
print({k:int(v.sum()) for k,v in R.items()});np.savez('lo.npz',V=V,F=F)
