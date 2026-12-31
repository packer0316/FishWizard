import numpy as np,time
from smooth import *
t=time.time();z=np.load('body.npz');V=z['V'].astype(np.float32);Q=z['Q'];V=lap(V,Q,2,.5).astype(np.float32);K=knn(V,40);print(len(V),'knn',round(time.time()-t,1))
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
y=V[:,1];x=V[:,0]+.06;zz=V[:,2]
# 皮膚感的地方（胸、肩、頸、背、腰）要平滑；頭保留稜線；裙襬、樹根沿著紋路順
skin=ss(2.35,2.65,y)*(1-ss(3.28,3.42,y));head=ss(3.34,3.5,y)
for i in range(12):
    N=normals(V,Q)
    if i%3==0: ac,an,mg=flow(V,N,K,10)
    iso=np.clip(skin*.85+(1-an)*.5,0,1);sa=np.full(len(V),.034,np.float32);sc=(.010+.024*iso+.002*(1-head)).astype(np.float32);amt=(1-.45*head).astype(np.float32)
    V=step(V,N,K,ac,an,sa,sc,amt,nc=.5)
V=lap(V,Q,1,.4);np.savez('body1.npz',V=V.astype(np.float32),Q=Q);print('done',round(time.time()-t,1))
