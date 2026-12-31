import numpy as np,time
from smooth import *
from armdef import S,E,W as WR,a0,f0
t0=time.time();z=np.load('joined.npz');V=z['V'].astype(np.float32);Q=z['Q'];ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
V=lap(V,Q,2,.5)
# 肩膀接縫：以關節為中心，大範圍抹平
mx=np.abs(V[:,0]+.06)-.06;M=np.stack([mx,V[:,1],V[:,2]],1);q=M-S;t=q@a0;r=np.linalg.norm(q-t[:,None]*a0,axis=1)
m=ss(-.26,-.10,t)*(1-ss(.26,.46,t))*(r<.30)*ss(.16,.30,mx)
ix=np.where(m>0)[0];sub=V[ix].copy()
from scipy.spatial import cKDTree
K=cKDTree(sub).query(sub,60,workers=-1)[1]
for i in range(14):
    N=normals(V,Q)[ix];d=sub[K]-sub[:,None];nj=N[K];h=(d*N[:,None]).sum(-1);dl=.5*(h+(d*nj).sum(-1));w=np.exp(-(d*d).sum(-1)/.034**2);w=w*np.clip((nj*N[:,None]).sum(-1)+.2,0,1)
    mix=h*.55+dl*.45;sub=sub+((w*mix).sum(1)/w.sum(1)*m[ix])[:,None]*N;V[ix]=sub

# 枝頭接縫、指縫、腋下：小範圍抹平
from hubs import HUB
from armdef import W as WR2,F as FD
dm_=np.min([np.linalg.norm(V-b,axis=1) for a,b,_ in HUB],axis=0);sm_=1-ss(.13,.17,dm_);sm2=(mx>.60)*(V[:,1]<1.80)*.5+m*.5*(M@np.array([0,1.,0])<3.02)
V=lap(V,Q,8,.5,np.clip(sm_+sm2,0,1).astype(np.float32));print('shoulder',len(ix),round(time.time()-t0,1))

# ---- 臉 ----
from face import *
L=loc(V.astype(float));fi=np.where((np.abs(L[:,0])<.30)&(L[:,1]>-.30)&(L[:,1]<.30)&(L[:,2]>-.16))[0];mp=-np.ones(len(V),int);mp[fi]=np.arange(len(fi));fq=mp[Q[(mp[Q]>=0).all(1)]]
P=V[fi].astype(float);g=lambda d,c,w:np.exp(-((d-c)/w)**2)
def nrm(): return normals(V,Q)[fi].astype(float)
N0=nrm();Ns=N0.copy()
from scipy.spatial import cKDTree
kk=cKDTree(P).query(P,30,workers=-1)[1]
for _ in range(6): Ns=Ns[kk].mean(1)
Ns/=np.linalg.norm(Ns,axis=1,keepdims=True);face=ss(.15,.5,Ns@FZ)          # 只動朝前的面
l=L[fi];X=l[:,0];Y=l[:,1];xy=l[:,:2];h=np.zeros(len(fi))
# 大型：眉骨、眼窩、顴骨、鼻樑、下巴。保留原本面具的樣子：中間一道脊、細長的眼、上揚的嘴
side=1-ss(.150,.215,np.abs(X))
for q,s_ in zip(QE,(-1,1)):
    c=q.mean(0);u=(X-c[0])*s_;v=Y-c[1]-u*.55
    h+=-.010*np.exp(-(u/.062)**2-((v+.004)/.028)**2)                    # 眼窩
    h+=.013*np.exp(-((u+.004)/.075)**2-((v-.044)/.020)**2)              # 眉骨壓著眼睛
    h+=.010*np.exp(-((u-.020)/.055)**2-((v+.066)/.030)**2)              # 顴骨
    h+=-.007*np.exp(-((u-.005)/.045)**2-((v+.122)/.026)**2)
h+=.014*np.exp(-(X/.019)**2)*ss(-.128,-.085,Y)*(1-ss(.04,.16,Y))        # 中間那道脊一路到鼻尖
h+=.005*np.exp(-(X/.022)**2-((Y+.100)/.018)**2)
h+=-.007*np.exp(-(X/.030)**2-((Y+.128)/.010)**2)
h+=.007*np.exp(-(X/.040)**2-((Y+.235)/.026)**2)                         # 下巴
V[fi]+=(h*face*side)[:,None]*Ns;V[fi]=lap(V[fi],fq,3,.5,face.astype(np.float32))
h=np.zeros(len(fi))
for q,s_ in zip(QE,(-1,1)):
    d,n=poly(xy,q);c=q.mean(0);u=(X-c[0])*s_;top=ss(-.004,.006,(xy-n)[:,1]);bot=1-top;fo=1-ss(.026,.052,np.abs(u-.004))*.75
    h+=np.where(d<0,-.012*ss(0,.009,-d),0)
    h+=fo*(d>-.003)*(.0095*g(d,.0080,.0065)*top+.0045*g(d,.0080,.0070)*bot)
    h+=-.0045*g(d,.0225,.0065)*top*fo
dm,nm=poly(xy,QM);cu=np.clip(1-(X/.100)**2,0,1);up=ss(-.004,.004,(xy-nm)[:,1]);lo=1-up
h+=np.where(dm<0,-.010*ss(0,.008,-dm),0)
bow=1+.35*np.exp(-((np.abs(X)-.018)/.012)**2)-.4*np.exp(-(X/.008)**2)   # 唇峰
h+=(dm>-.003)*(.0070*g(dm,.0080,.0068)*up*cu**.6*bow+.0085*g(dm,.0090,.0080)*lo*cu**1.1)
h+=-.0055*g(dm,.0270,.0080)*lo*cu
for s_ in(-1,1): e=QM[np.argmax(QM[:,0]*s_)];h+=-.004*np.exp(-(((X-e[0]-s_*.006)/.010)**2+((Y-e[1]-.003)/.012)**2))
V[fi]+=(h*face)[:,None]*Ns;V[fi]=lap(V[fi],fq,1,.35,face.astype(np.float32))
np.savez('hi0.npz',V=V,Q=Q);print('face',round(time.time()-t0,1))
