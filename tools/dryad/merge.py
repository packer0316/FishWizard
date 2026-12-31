# 把碎片併成大塊：同一塊的面大致朝同一邊、而且攤得平（圓盤形）
import numpy as np,json,heapq,sys
from collections import defaultdict
z=np.load('rig.npz');F=z['F'];P=np.fromfile('uvp.v',np.float32).reshape(-1,3).astype(float);AMAX,CMAX,EMAX=[float(x) for x in sys.argv[2].split(',')];LIM=np.cos(np.radians(float(sys.argv[1]) if len(sys.argv)>1 else 78))
n=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);A=np.linalg.norm(n,axis=1)/2;n=n/np.maximum(1e-12,2*A[:,None])
# 鄰面
E=defaultdict(list)
for i,f in enumerate(F):
    for a,b in((f[0],f[1]),(f[1],f[2]),(f[2],f[0])): E[(min(a,b),max(a,b))].append(i)
N_=len(F);lab=np.arange(N_);mem={i:[i] for i in range(N_)};S={i:n[i]*A[i] for i in range(N_)};ver={i:0 for i in range(N_)}
nb=defaultdict(lambda:defaultdict(float));per=defaultdict(float)
for (a,b),f in E.items():
    L=np.linalg.norm(P[a]-P[b])
    for i in f: per[i]+=L
    if len(f)==2: nb[f[0]][f[1]]+=L;nb[f[1]][f[0]]+=L
ar={i:A[i] for i in range(N_)}
def ok(a,b,lim):
    if ar[a]+ar[b]>AMAX: return False
    if ar[a]+ar[b]>.1:
        p=per[a]+per[b]-2*nb[a][b]
        if p*p/(ar[a]+ar[b])/12.6>CMAX: return False
        q=P[F[mem[a]+mem[b]]].reshape(-1,3)
        if np.linalg.norm(q.max(0)-q.min(0))>EMAX: return False
    s=S[a]+S[b];l=np.linalg.norm(s)
    if l<1e-9: return False
    s=s/l
    for m in(mem[a],mem[b]):
        d=n[m]@s;w=A[m]
        if (w*(d<lim)).sum()>.02*(ar[a]+ar[b]): return False
    return True
def disk(a,b):
    f=F[mem[a]+mem[b]];v=len(np.unique(f));e=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1);u,c=np.unique(e,axis=0,return_counts=True)
    if v-len(u)+len(f)!=1: return False
    be=u[c==1];return np.bincount(np.unique(be.ravel(),return_inverse=True)[1]).max()==2
def score(a,b):      # 併完的形狀越圓、方向越一致越好
    L=nb[a][b];p=per[a]+per[b]-2*L;ar_=ar[a]+ar[b];s=np.linalg.norm(S[a]+S[b])/ar_
    return (1-s)*1.2+.16*(p*p/ar_/12.6-1)-.35*L/min(per[a],per[b])+.10*np.sqrt(ar_)
H=[]
for a in list(nb):
    for b in nb[a]:
        if a<b: heapq.heappush(H,(score(a,b),a,b,0,0))
alive=set(range(N_))
while H:
    s,a,b,va,vb=heapq.heappop(H)
    if a not in alive or b not in alive or ver[a]!=va or ver[b]!=vb: continue
    if not ok(a,b,LIM) or not disk(a,b): continue
    if len(mem[a])<len(mem[b]): a,b=b,a
    mem[a]+=mem[b];S[a]=S[a]+S[b];ar[a]+=ar[b];per[a]=per[a]+per[b]-2*nb[a][b];alive.discard(b);ver[a]+=1
    for c,L in list(nb[b].items()):
        nb[c].pop(b,None)
        if c!=a: nb[a][c]+=L;nb[c][a]+=L
    nb[a].pop(b,None);nb.pop(b,None)
    for c in nb[a]: heapq.heappush(H,(score(a,c),a,c,ver[a],ver[c]))
# 剩下的小碎片：不管方向，併給接觸最長的鄰居（仍要攤得平）
def join(a,b):
    mem[a]+=mem[b];S[a]=S[a]+S[b];ar[a]+=ar[b];per[a]=per[a]+per[b]-2*nb[a][b];alive.discard(b)
    for c,L in list(nb[b].items()):
        nb[c].pop(b,None)
        if c!=a: nb[a][c]+=L;nb[c][a]+=L
    nb[a].pop(b,None);nb.pop(b,None)
for lim,big in((-.15,.05),(-.6,.05),(-.3,.16)):
    ch=True
    while ch:
        ch=False
        for b in sorted(alive,key=lambda i:ar[i]):
            if b not in alive or ar[b]>big: continue
            for a in sorted(nb[b],key=lambda c:-nb[b][c]):
                if a in alive and disk(a,b) and (n[mem[b]]@(S[a]/np.linalg.norm(S[a]))).min()>lim: join(a,b);ch=True;break
# 還剩下的：拆成一個一個三角形，各自併到旁邊
lab_=np.zeros(N_,int)
def rebuild():
    global nb,per
    nb=defaultdict(lambda:defaultdict(float));per=defaultdict(float)
    for i in alive: lab_[mem[i]]=i
    for (a,b),f in E.items():
        L=np.linalg.norm(P[a]-P[b]);x,y=lab_[f[0]],lab_[f[1]]
        if x!=y: nb[x][y]+=L;nb[y][x]+=L;per[x]+=L;per[y]+=L
for rnd in range(6):
    small=[i for i in alive if len(mem[i])<14 or ar[i]<.03]
    if not small: break
    for i in small:
        m=mem[i];alive.discard(i)
        for f in m: mem[f]=[f];ar[f]=A[f];S[f]=n[f]*A[f];alive.add(f)
    rebuild();todo=[f for i in small for f in (mem[i] if 0 else [i])];ch=True;big={i for i in alive if len(mem[i])>=14}
    while ch:
        ch=False
        for b in [i for i in alive if len(mem[i])<14]:
            if b not in alive: continue
            for a in sorted([c for c in nb[b] if c in big],key=lambda c:-(nb[b][c]/per[b]+.5*(n[mem[b]]@(S[c]/np.linalg.norm(S[c]))).min())):
                if disk(a,b): join(a,b);ch=True;break
for k,i in enumerate(sorted(alive,key=lambda i:-ar[i])): lab[mem[i]]=k
print('charts',len(alive),[round(ar[i],2) for i in sorted(alive,key=lambda i:-ar[i])][:12],'tiny',sum(len(mem[i])<6 for i in alive));np.save('lab.npy',lab)
