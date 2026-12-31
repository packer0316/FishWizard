# 每個中模頂點往外射線，量被遮住多少
import bpy,numpy as np,time,sys
from mathutils.bvhtree import BVHTree
from mathutils import Vector
sys.path.insert(0,'.');part,parts=[int(x) for x in sys.argv[-2:]]
V=np.fromfile('mid.v',np.float32).reshape(-1,3).astype(float);F=np.fromfile('mid.f',np.uint32).reshape(-1,3).astype(int);t=time.time();T=BVHTree.FromPolygons(V.tolist(),F.tolist())
n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]);N=np.zeros_like(V)
for k in range(3): np.add.at(N,F[:,k],n)
N/=np.maximum(1e-12,np.linalg.norm(N,axis=1,keepdims=True));R=28;g=(1+5**.5)/2;u=(np.arange(R)+.5)/R;z=np.sqrt(1-u);a=2*np.pi*np.arange(R)/g;H=np.stack([np.sqrt(u)*np.cos(a),np.sqrt(u)*np.sin(a),z],1)
idx=np.arange(part,len(V),parts);o=np.zeros(len(idx));up=np.where(np.abs(N[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]]);X=np.cross(up,N);X/=np.linalg.norm(X,axis=1,keepdims=True);Y=np.cross(N,X);rng=np.random.default_rng(part)
for q,i in enumerate(idx):
    p=Vector(V[i]+N[i]*.004);an=rng.random()*6.28;c,s=np.cos(an),np.sin(an);h=np.stack([H[:,0]*c-H[:,1]*s,H[:,0]*s+H[:,1]*c,H[:,2]],1)@np.stack([X[i],Y[i],N[i]]);b=0
    for d in h.tolist():
        r=T.ray_cast(p,d,.9)
        if r[3] is not None: b+=1-(r[3]/.9)**.7*.75
    o[q]=1-b/R
np.save(f'ao_{part}.npy',o);print('ao',len(idx),round(o.mean(),3),round(time.time()-t,1))
