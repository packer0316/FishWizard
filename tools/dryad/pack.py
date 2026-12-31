# 自己排：每塊照形狀塞，轉 12 個角度，找最靠角落的空位。python pack.py 圖寬 間距
import numpy as np,sys,time
from PIL import Image,ImageDraw
from numpy.fft import rfft2,irfft2
t0=time.time();N=int(sys.argv[1]);PAD=int(sys.argv[2]);z=np.load('uvq.npz');uv=z['uv'].astype(float);tile=z['tile'].astype(float);P=np.fromfile('uvp.v',np.float32).reshape(-1,3).astype(float);F=np.fromfile('uvp.f',np.uint32).reshape(-1,3).astype(int);lab=np.load('lab.npy')
wa=np.linalg.norm(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]),axis=1)/2;A=lambda q:np.abs((q[:,1,0]-q[:,0,0])*(q[:,2,1]-q[:,0,1])-(q[:,1,1]-q[:,0,1])*(q[:,2,0]-q[:,0,0]))/2
from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components as cc
e={};r_=[];c_=[];ku=np.round(uv,5)
for i in range(len(F)):
    for j in range(3):
        a_,b_=tuple(ku[i,j]),tuple(ku[i,(j+1)%3]);k_=(lab[i],min(a_,b_),max(a_,b_))
        if k_ in e: r_.append(i);c_.append(e[k_])
        else: e[k_]=i
lab=cc(coo_matrix((np.ones(len(r_)),(r_,c_)),(len(F),)*2),directed=False)[1];isl=[]
for k in range(lab.max()+1):
    f=np.where(lab==k)[0];q=uv[f];q=q/np.sqrt(A(q).sum()/wa[f].sum());isl.append((f,q-q.mean((0,1))))
for i in range(2): q=tile[i*2:i*2+2];s=np.sqrt(A(q).sum());q=q/s*np.sqrt(44*72)/78;isl.append((np.array([-1-i]),q-q.mean((0,1))))
isl.sort(key=lambda t:-A(t[1]).sum());S=N+64
def mask(q):
    lo=np.floor(q.min((0,1)))-PAD;sz=np.ceil(q.max((0,1))-lo).astype(int)+PAD;im=Image.new('1',(int(sz[0]),int(sz[1])));d=ImageDraw.Draw(im)
    for t in q-lo: d.polygon([tuple(p-.5) for p in t],fill=1,outline=1)
    m=np.asarray(im).copy();return m,lo
def dil(m,r):
    for _ in range(r): x=m.copy();x[1:]|=m[:-1];x[:-1]|=m[1:];x[:,1:]|=m[:,:-1];x[:,:-1]|=m[:,1:];m=x
    return m
def attempt(k):
    occ=np.zeros((N,N),bool);out={}
    for f,q in isl:
        best=None;big=A(q).sum()*k*k>150;fo=rfft2(occ.astype(np.float32),(1024,1024)) if big else None
        for r in range(12 if big else 4):
            an=r*np.pi/(6 if big else 2);R=np.array([[np.cos(an),-np.sin(an)],[np.sin(an),np.cos(an)]]);p=q@R.T*k;m,lo=mask(p);h,w=m.shape
            if h>N or w>N: continue
            md=m
            if big: c=irfft2(fo*np.conj(rfft2(md.astype(np.float32),(1024,1024))),(1024,1024))[:N-h+1,:N-w+1];free=c<.5
            else:
                ys,xs=np.where(md);free=np.ones((N-h+1,N-w+1),bool)
                for y,x in zip(ys,xs): free&=~occ[y:y+N-h+1,x:x+N-w+1]
            if not free.any(): continue
            yy,xx=np.where(free);co=np.maximum(yy+h,xx+w)*4+yy+xx;i=co.argmin()
            if best is None or co[i]<best[0]: best=(co[i],p,lo,yy[i],xx[i],md)
        if best is None: print(k,'fail at',len(out),'of',len(isl),'filled',round(occ.mean(),2));return None
        _,p,lo,y,x,md=best;h,w=md.shape;occ[y:y+h,x:x+w]|=dil(np.pad(md,PAD),PAD-1)[PAD:-PAD,PAD:-PAD] if PAD>1 else md;out[int(f[0])]=(f,(p-lo+[x,y])/N)
    return out,occ.mean()
k=float(sys.argv[3]);r=attempt(k)
if not r: print(k,'no',round(time.time()-t0,1));sys.exit()
best=(k,)+r
k,o,u=best;UV=np.zeros((len(F),3,2));T=np.zeros((2,2,3,2)) 
for key,(f,q) in o.items():
    if key<0: T[-1-key]=q
    else: UV[f]=q
np.savez(f'uvf_{N}_{k:g}.npz',UV=UV,T=T,k=k);print('density',round(k,1),'px/m used',round(A(UV).sum(),3),'charts',len(o))
