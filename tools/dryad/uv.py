# 攤 UV 用的替身：手與臉先放大，攤出來才分得到比較多格子 → uvp.v、uvp.f
import numpy as np
from armdef import W as WR,F as FD
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
z=np.load('rig.npz');V=z['V'].astype(float).copy();CX=-.06;HS_,FS_=1.8,1.9
for sg in(1,-1):
    c=WR.copy();c[0]=CX+sg*(WR[0]-CX);w=ss(-.02,.12,(V-c)@(FD*[sg,1,1]))*z['arm']*(sg*(V[:,0]-CX)>0);V+=(V-c)*((HS_-1)*w)[:,None]
c=np.array([-.075,3.60,.25]);w=ss(.16,.30,z['V'][:,2])*ss(3.36,3.42,z['V'][:,1])*(1-ss(3.72,3.86,z['V'][:,1]));V+=(V-c)*((FS_-1)*w)[:,None]
dn=(z['V'][:,1]<.07)*(z['N'][:,1]<-.3);print('bottom verts',dn.sum())
V.astype(np.float32).tofile('uvp.v');z['F'].astype(np.uint32).tofile('uvp.f')
