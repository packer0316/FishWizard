import numpy as np,io
from glb import *
from PIL import Image
g=Glb('v3.glb');m=g.mesh('Dryad');names,JP=g.joints();ix,inv,F,ok=weld(m['POSITION'],m['F']);P=m['POSITION'][ix].astype(float)
E=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1);u,c=np.unique(E,axis=0,return_counts=True);print('v',len(P),'f',len(F),'edge use',np.unique(c,return_counts=True))
im=[Image.open(io.BytesIO(g.img(i))).convert('RGB') for i in range(1)];0 and [i.save(f'src_{n}.png') for i,n in zip(im,('color','orm','normal'))]
C=np.asarray(im[0]).astype(float)/255;uv=m['TEXCOORD_0'];F0=m['F'];mid=uv[F0].mean(1);h=C.shape[0];w=C.shape[1];sm=np.zeros((len(F0),3))
for a,b in((1/3,1/3),(.6,.2),(.2,.6),(.2,.2)):
    q=uv[F0[:,0]]*(1-a-b)+uv[F0[:,1]]*a+uv[F0[:,2]]*b;sm+=C[((q[:,1]%1)*h).astype(int)%h,((q[:,0]%1)*w).astype(int)%w]/4
r,gn,b=sm.T;cen=P[inv[F0]].mean(1);leaf=(gn>r*.70)&(b<r*.42)&(cen[:,1]>3.8)&((cen[:,0]<-.37)|(cen[:,0]>.62));leaf|=(gn>r*.60)&(b<r*.31)&(cen[:,1]>3.8)&((cen[:,0]<-.37)|(cen[:,0]>.62));print('leaf faces',leaf.sum(),sm[leaf].mean(0),sm[~leaf].mean(0))
leaf=leaf[ok]
# 連通塊
from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
f=F[leaf];k,lb=connected_components(coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),(len(P),)*2),directed=False)
for i in np.unique(lb[f[:,0]]):
    v=np.unique(f[lb[f[:,0]]==i]);print('cluster',(lb[f[:,0]]==i).sum(),P[v].min(0).round(2),P[v].max(0).round(2))
J=m['JOINTS_0'][ix].astype(int);W=m['WEIGHTS_0'][ix].astype(float);np.savez('v3w.npz',P=P,F=F,leaf=leaf,J=J,W=W,names=names,JP=JP)
