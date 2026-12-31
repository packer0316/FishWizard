import numpy as np,json,struct,sys,io
from PIL import Image
from glb import *;from hubs import HUB
from face import QE,QM,FC,FX,FY,FZ,loc
out=sys.argv[1];Q_=int(sys.argv[2]) if len(sys.argv)>2 else 88;unit=lambda v:v/np.maximum(1e-12,np.linalg.norm(v,axis=-1,keepdims=True))
r=np.load('rig.npz');V=r['V'].astype(float);F=r['F'];N=r['N'].astype(float);J=r['J'].astype(int);W=r['W'].astype(float);names=list(r['names']);JP=r['JP'];UV=np.load('uvf.npz')['UV'];LU=np.load('leafuv.npy')
key=np.concatenate([F.reshape(-1,1),np.round(UV.reshape(-1,2)*8192)],1).astype(np.int64);_,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();src=F.ravel()[ix];BP,BN,BJ,BW,BU=V[src],N[src],J[src],W[src],UV.reshape(-1,2)[ix];BF=inv.reshape(-1,3)
# ---- 葉子：一片 8 個三角形，兩面 ----
LP=[];LN=[];LJ=[];LW=[];LT=[];LF=[];o=len(BP);rng=np.random.default_rng(5);cnt=0
SH=[(0,0,0),(-.62,.30,.10),(0,.32,0),(.62,.30,.10),(-.60,.64,.10),(0,.66,-.03),(.60,.64,.10),(0,1,-.13)];TR=[(0,2,1),(0,3,2),(1,2,5),(1,5,4),(2,3,6),(2,6,5),(4,5,7),(5,6,7)]
for hi_,(a,b,tips) in enumerate(HUB):
    near=np.argsort(np.linalg.norm(V-b,axis=1))[:1][0]
    for ti in tips:
        tip=np.array(ti);d=tip-b;L=np.linalg.norm(d);d/=L;st=b+d*.004;L=L*1.04
        up=np.array([0,1.,0])*.75+unit(tip-np.mean(tips,0))*.35+np.array([0,0,.35])+rng.normal(0,.22,3);up=unit(up-d*(up@d));side=np.cross(d,up);wd=L*.40*(.92+.16*rng.random());ki=cnt%3==1;bend=.10+.06*rng.random()
        p=np.array([st+d*L*v*(1-.05*v)+side*u*wd*1.55*.62+up*(L*z+L*bend*np.sin(np.pi*v)*.8) for u,v,z in SH])
        fn=np.zeros((8,3))
        for t in TR:
            q=np.cross(p[t[1]]-p[t[0]],p[t[2]]-p[t[0]])
            for i in t: fn[i]+=q
        fn=unit(fn);s=np.sign((fn@up).mean());tr=TR if s>0 else [(t[0],t[2],t[1]) for t in TR];fn=fn*s
        O,A_,B_=LU[int(ki)];uvm=np.array([O+(A_-O)*(.5+u*.5/.66*.93)+(B_-O)*(.02+v*.96) for u,v,z in SH])
        for f_ in(1,-1):
            LP.append(p+fn*(.0012*f_));LN.append(unit(fn*f_*.8+up*f_*.2));LT.append(uvm);LJ.append(np.repeat(J[near][None],8,0));LW.append(np.repeat(W[near][None],8,0));LF.append(np.array([t if f_>0 else (t[0],t[2],t[1]) for t in tr])+o);o+=8
        cnt+=1
P=np.concatenate([BP]+LP);NN=np.concatenate([BN]+LN);JJ=np.concatenate([BJ]+LJ);WW=np.concatenate([BW]+LW);UU=np.concatenate([BU]+LT);FF=np.concatenate([BF]+LF)
# ---- 眼睛、嘴：照新的臉貼上去 ----
lv=loc(V);tri=lv[F];front=(tri[:,:,2].max(1)>-.12)&(np.abs(tri[:,:,0]).min(1)<.25)&(np.abs(tri[:,:,1]).min(1)<.28);tri=tri[front]
def zat(q):
    a,b,c=tri[:,0],tri[:,1],tri[:,2];d=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b[:,1]-a[:,1])*(c[:,0]-a[:,0]);d=np.where(np.abs(d)<1e-12,1e-12,d);o=np.empty(len(q))
    for i,(x,y) in enumerate(q):
        ax=x-a[:,0];ay=y-a[:,1];v=(ax*(c[:,1]-a[:,1])-ay*(c[:,0]-a[:,0]))/d;w=(ay*(b[:,0]-a[:,0])-ax*(b[:,1]-a[:,1]))/d;m=(v>-1e-6)&(w>-1e-6)&(v+w<1.000001);o[i]=(a[:,2]+v*(b[:,2]-a[:,2])+w*(c[:,2]-a[:,2]))[m].max() if m.any() else -.05
    return o
def resample(q,ends,n):      # 兩個尖角固定，上下各 n 段
    d=np.linalg.norm(np.roll(q,-1,0)-q,axis=1);i0,i1=ends;q2=np.roll(q,-i0,0);k=(i1-i0)%len(q);o=[]
    for s in(q2[:k+1],np.concatenate([q2[k:],q2[:1]])):
        c=np.r_[0,np.cumsum(np.linalg.norm(np.diff(s,axis=0),axis=1))];t=np.linspace(0,c[-1],n+1);o.append(np.stack([np.interp(t,c,s[:,j]) for j in(0,1)],1))
    return o[0],o[1][::-1]
def strip(q,n,mid,lift,dome,fit=False):
    ends=(q[:,0].argmin(),q[:,0].argmax());a,b=resample(q,ends,n)     # 兩條邊，左尖角 → 右尖角
    rows=[a]+[a+(b-a)*(j+1)/(mid+1) for j in range(mid)]+[b];pts=[];idx=[];pts.append(a[0]);R=[]
    for w in rows: R.append([0]+[len(pts)+i for i in range(n-1)]);pts+=list(w[1:-1])
    pts.append(a[-1]);e=len(pts)-1;R=[r+[e] for r in R];T=[]
    for u,v in zip(R,R[1:]):
        for i in range(n):
            for t in((u[i],u[i+1],v[i+1]),(u[i],v[i+1],v[i])):
                if len(set(t))==3: T.append(t)
    pts=np.array(pts);T=np.array(T);z=zat(pts)
    # 中間不能被皮膚蓋住：每個三角形裡再抽樣比對，不夠高就墊高
    if fit:      # 照整個眼睛的大弧度走，不跟著眼皮的小起伏
        cq=pts-pts.mean(0);sc=np.abs(cq).max();cq=cq/sc;B=np.stack([np.ones(len(pts)),cq[:,0],cq[:,1],cq[:,0]**2],1);k=np.linalg.lstsq(B,z,rcond=None)[0];z=B@k
    z+=lift;c=np.array([(1/3,1/3,1/3),(.6,.2,.2),(.2,.6,.2),(.2,.2,.6),(.5,.5,0),(0,.5,.5),(.5,0,.5)])
    for _ in range(0 if fit else 12):
        for t in T:
            g=zat(c@pts[t])+.0035-c@z[t]
            if g.max()>0: z[t]+=g.max()*.5
    if fit:
        g=np.concatenate([zat(c@pts[t])+.002-c@z[t] for t in T]);print('eye lift',np.percentile(g,(50,80,95,100)).round(4));z+=max(0,np.percentile(g,92))
    if dome: 
        w=np.linalg.norm(a-b,axis=1).max();dd=np.array([min(np.min(np.linalg.norm(q-x,axis=1)),w/2) for x in pts]);z+=dome*np.sqrt(np.clip(dd/(w/2),0,1))
    X=FC+pts[:,:1]*FX+pts[:,1:]*FY+z[:,None]*FZ;t=X[T];n_=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])@FZ;T=np.where((n_<0)[:,None],T[:,::-1],T);return X,T
EY=[strip(q,7,0,.0050,.0,True) for q in QE];EV=np.concatenate([e[0] for e in EY]);EF=np.concatenate([EY[0][1],EY[1][1]+len(EY[0][0])]);MV,MF=strip(QM,12,0,.0050,0.)
def vn(X,T):
    n=np.zeros_like(X);q=np.cross(X[T[:,1]]-X[T[:,0]],X[T[:,2]]-X[T[:,0]])
    for k in range(3): np.add.at(n,T[:,k],q)
    return unit(n)
hd=names.index('Head');one=lambda X:(np.tile([hd,0,0,0],(len(X),1)),np.tile([1.,0,0,0],(len(X),1)))
print('body',len(BF),'leaves',cnt,sum(map(len,LF)),'eyes',len(EF),'mouth',len(MF),'drawn',len(FF)+2*(len(EF)+len(MF)),'verts',len(P))
# ---- 寫檔：骨架、動畫沿用 v6 ----
g=Glb('v6.glb');j=json.loads(json.dumps(g.j));blob=bytearray();views=[];acc=[]
def view(b,target=None):
    while len(blob)%4: blob.append(0)
    v={'buffer':0,'byteOffset':len(blob),'byteLength':len(b)}
    if target: v['target']=target
    views.append(v);blob.extend(b);return len(views)-1
def add(a,typ,ct,target=None,mm=False):
    a=np.ascontiguousarray(a);d={'bufferView':view(a.tobytes(),target),'componentType':ct,'count':len(a),'type':typ}
    if mm: d['min']=[float(x) for x in np.atleast_1d(a.min(0))];d['max']=[float(x) for x in np.atleast_1d(a.max(0))]
    acc.append(d);return len(acc)-1
old=g.j['accessors'];m2={}
def copy(i):
    if i not in m2:
        a=old[i];v=g.acc(i);m2[i]=add(v,a['type'],a['componentType'],None,'min' in a)
        if a.get('normalized'): acc[m2[i]]['normalized']=True
    return m2[i]
for a in j['animations']:
    for s in a['samplers']: s['input']=copy(s['input']);s['output']=copy(s['output'])
ibm=np.tile(np.eye(4,dtype=np.float32),(len(names),1,1));ibm[:,3,:3]=-JP
def prim(m,P,N,J,W,F,U=None):
    a={'POSITION':add(P.astype(np.float32),'VEC3',5126,34962,True),'NORMAL':add(N.astype(np.float32),'VEC3',5126,34962),'JOINTS_0':add(J.astype(np.uint16),'VEC4',5123,34962),'WEIGHTS_0':add(W.astype(np.float32),'VEC4',5126,34962)}
    if U is not None: a['TEXCOORD_0']=add(U.astype(np.float32),'VEC2',5126,34962)
    m['primitives'][0]['attributes']=a;m['primitives'][0]['indices']=add(F.astype(np.uint16).ravel(),'SCALAR',5123,34963)
M={m['name']:m for m in j['meshes']};prim(M['Dryad'],P,NN,JJ,WW,FF,UU);prim(M['IrisLight'],EV,vn(EV,EF),*one(EV),EF);prim(M['SmirkLight'],MV,vn(MV,MF),*one(MV),MF)
j['skins'][0]['inverseBindMatrices']=add(ibm.reshape(-1,16),'MAT4',5126)
idx={n['name']:i for i,n in enumerate(j['nodes'])};pos={n:JP[i] for i,n in enumerate(names)}
for n in j['nodes']:
    for c in n.get('children',[]):
        q=j['nodes'][c]
        if q['name'] in pos and n['name'] in pos: q['translation']=[float(x) for x in pos[q['name']]-pos[n['name']]]
b=io.BytesIO();Image.open('color.png').save(b,'WEBP',quality=Q_,method=6);j['images'][0]={'name':'dryad_color','mimeType':'image/webp','bufferView':view(b.getvalue())}
j['bufferViews']=views;j['accessors']=acc
while len(blob)%4: blob.append(0)
j['buffers']=[{'byteLength':len(blob)}];js=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();js+=b' '*(-len(js)%4)
open(out,'wb').write(struct.pack('<III',0x46546C67,2,28+len(js)+len(blob))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(blob),0x004E4942)+bytes(blob));print(out,28+len(js)+len(blob),'webp',len(b.getvalue()))
