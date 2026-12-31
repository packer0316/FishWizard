import numpy as np
from glb import *
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
def loops(F):
    e={}
    for f in F:
        for a,b in((f[0],f[1]),(f[1],f[2]),(f[2],f[0])): e[(a,b)]=1
    b={a:c for a,c in e if (c,a) not in e};o=[]
    while b:
        s=next(iter(b));l=[s];n=b.pop(s)
        while n!=s: l.append(n);n=b.pop(n)
        o.append(l)
    return o
def outlines():
    g=Glb('v3.glb');o=[]
    for n in('IrisLight','SmirkLight'):
        m=g.mesh(n);ix,inv,F,ok=weld(m['POSITION'],m['F']);P=m['POSITION'][ix].astype(float);o+=[P[l] for l in loops(F)]
    return o       # 右眼（x<0）、左眼、嘴
def poly(P,q):       # 到多邊形的距離（裡面為負）、最近點在輪廓上的位置
    a=q;b=np.roll(q,-1,0);d=np.full(len(P),9.);ins=np.zeros(len(P),bool);near=np.zeros((len(P),2))
    for i in range(len(a)):
        e=b[i]-a[i];L=e@e
        if L<1e-12: continue
        t=np.clip(((P-a[i])@e)/L,0,1);c=a[i]+t[:,None]*e;r=np.linalg.norm(P-c,axis=1);m=r<d;d[m]=r[m];near[m]=c[m]
        k=((a[i,1]>P[:,1])!=(b[i,1]>P[:,1]))&(P[:,0]<(b[i,0]-a[i,0])*(P[:,1]-a[i,1])/(b[i,1]-a[i,1]+1e-15)+a[i,0]);ins^=k
    return np.where(ins,-d,d),near
# 臉的座標：頭微微歪著，照兩眼連線擺正
O=outlines();ER=O[0].mean(0);EL=O[1].mean(0);FC=(ER+EL)/2;FX=EL-ER;FX/=np.linalg.norm(FX);FY=np.array([0,1.,0]);FY=FY-FX*(FY@FX);FY/=np.linalg.norm(FY);FZ=np.cross(FX,FY)
loc=lambda P:np.stack([(P-FC)@FX,(P-FC)@FY,(P-FC)@FZ],1)
def grow(q,k): c=q.mean(0);return c+(q-c)*k
QE=[loc(o)[:,:2] for o in O[:2]];QM=loc(O[2])[:,:2]
if __name__=='__main__':
    for q in QE+[QM]: print(q.min(0).round(3),q.max(0).round(3),q.mean(0).round(3))
    print(FX.round(3),FY.round(3),FZ.round(3),FC.round(3))
