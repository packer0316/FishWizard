import numpy as np,time
from scipy.spatial import cKDTree
def normals(V,Q):
    d1=V[Q[:,2]]-V[Q[:,0]];d2=V[Q[:,3 if Q.shape[1]==4 else 1]]-V[Q[:,1 if Q.shape[1]==4 else 0]];n=np.cross(d1,d2) if Q.shape[1]==4 else np.cross(V[Q[:,1]]-V[Q[:,0]],V[Q[:,2]]-V[Q[:,0]])
    N=np.zeros_like(V)
    for k in range(Q.shape[1]):
        for c in range(3): N[:,c]+=np.bincount(Q[:,k],n[:,c],len(V)).astype(V.dtype)
    return N/np.maximum(1e-12,np.linalg.norm(N,axis=1,keepdims=True))
CH=60000
def knn(V,k): return cKDTree(V).query(V,k,workers=-1)[1].astype(np.int32)
def flow(V,N,K,rounds=8):          # 摺紋的走向：法線變化最大的方向 = 橫過摺紋
    T=np.zeros((len(V),6),np.float32)
    for a in range(0,len(V),CH):
        k=K[a:a+CH];n=N[a:a+CH,None];d=N[k]-n;d-=(d*n).sum(-1,keepdims=True)*n;T[a:a+CH]=np.stack([(d[...,i]*d[...,j]).mean(1) for i,j in((0,0),(1,1),(2,2),(0,1),(0,2),(1,2))],1)
    for _ in range(rounds):
        o=np.empty_like(T)
        for a in range(0,len(V),CH): o[a:a+CH]=T[K[a:a+CH,::2]].mean(1)
        T=o
    M=np.empty((len(V),3,3),np.float32)
    for (i,j),c in zip(((0,0),(1,1),(2,2),(0,1),(0,2),(1,2)),range(6)): M[:,i,j]=M[:,j,i]=T[:,c]
    w,v=np.linalg.eigh(M);ac=v[:,:,2];ac=ac-(ac*N).sum(1,keepdims=True)*N;ac/=np.maximum(1e-9,np.linalg.norm(ac,axis=1,keepdims=True));return ac,np.clip((w[:,2]-w[:,1])/np.maximum(1e-9,w[:,2]+w[:,1]),0,1),w[:,2]
def step(V,N,K,ac,an,sa,sc,amt,nc=.35):   # sa、sc：沿著、橫過摺紋的平滑半徑；amt：每點力道；不會縮水
    O=V.copy()
    for a in range(0,len(V),CH):
        s=slice(a,a+CH);k=K[s];d=V[k]-V[s,None];n=N[s,None];nj=N[k];u=(d*ac[s,None]).sum(-1);h=(d*n).sum(-1);r2=np.maximum(0,(d*d).sum(-1)-u*u-h*h)
        w=np.exp(-u*u/(sc[s,None]**2)-r2/(sa[s,None]**2))*np.exp(-((1-(nj*n).sum(-1))/nc)**2);dl=.5*(h+(d*nj).sum(-1));O[s]+=(((w*dl).sum(1)/w.sum(1))*amt[s])[:,None]*N[s]
    return O
def lap(V,F,it,lam=.5,mask=None):
    from scipy.sparse import coo_matrix
    e=np.concatenate([F[:,[i,(i+1)%F.shape[1]]] for i in range(F.shape[1])]);A=coo_matrix((np.ones(len(e),np.float32),(e[:,0],e[:,1])),(len(V),)*2).tocsr();A=((A+A.T)>0).astype(np.float32);d=np.asarray(A.sum(1)).ravel();free=(d==0)[:,None];d=np.maximum(1,d);m=1 if mask is None else mask[:,None]
    for _ in range(it): V=V+lam*m*np.where(free,0,(A@V)/d[:,None]-V)
    return V
