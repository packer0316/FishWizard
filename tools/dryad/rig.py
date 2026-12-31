# 低模的法線與骨頭權重 → rig.npz
import numpy as np
from scipy.spatial import cKDTree
from armdef import *
from smooth import normals
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
z=np.load('lo.npz');V=z['V'].astype(float);Fc=z['F'];h=np.load('hi0.npz');HV=h['V'].astype(float);HN=normals(HV,h['Q']).astype(float)
s=np.load('v3w.npz');names=list(s['names']);JP=s['JP'];BI={n:i for i,n in enumerate(names)};nb=len(names)
# ---- 法線：高模在附近的平均，半徑跟著三角形大小 ----
e=np.concatenate([Fc[:,[0,1]],Fc[:,[1,2]],Fc[:,[2,0]]]);el=np.linalg.norm(V[e[:,0]]-V[e[:,1]],axis=1);rl=np.bincount(e.ravel(),np.repeat(el,2),len(V))/np.maximum(1,np.bincount(e.ravel(),minlength=len(V)))
t=cKDTree(HV);d,k=t.query(V,120,workers=-1);LN=normals(V,Fc);N=np.zeros_like(V);r=np.clip(rl*.30,.008,.03)[:,None];w=np.exp(-(d/r)**2)*np.clip((HN[k]*LN[:,None]).sum(-1),0,1)+1e-9;N=(HN[k]*w[...,None]).sum(1);N/=np.linalg.norm(N,axis=1,keepdims=True)
# ---- 身體：照原模型表面最近的地方 ----
P=s['P'];F=s['F'];leaf=s['leaf'];W0=np.zeros((len(P),nb));np.add.at(W0,(np.arange(len(P))[:,None],s['J']),s['W']);W0/=W0.sum(1,keepdims=True)
keep=F[~leaf];c=[];cw=[]
for a in np.linspace(0,1,7):
    for b in np.linspace(0,1-a,max(1,int(round((1-a)*6))+1)): bc=np.array([1-a-b,a,b]);c.append((P[keep]*bc[None,:,None]).sum(1));cw.append(bc)
nf=len(keep);C=np.concatenate(c);d,k=cKDTree(C).query(V,12,workers=-1);W=np.zeros((len(V),nb))
for j in range(12):
    bc=np.array(cw)[k[:,j]//nf];f=keep[k[:,j]%nf];W+=np.exp(-((d[:,j]-d[:,0])/.02)**2)[:,None]*(W0[f]*bc[...,None]).sum(1)
W/=W.sum(1,keepdims=True)
# ---- 手臂：照新的骨架重算 ----
CX=-.06;R=np.zeros(len(V),bool)
def seg(p,a,b): ax=b-a;L2=ax@ax;t=((p-a)@ax)/L2;return t,np.linalg.norm(p-a-np.clip(t,0,1)[:,None]*ax,axis=1)
order=['Index','Middle','Ring','Little'];hingeE=unit(a0+f0);hingeW=unit(f0+__import__('armdef').F)
for sd,sg in(('L',1),('R',-1)):
    M=V.copy();M[:,0]=CX+sg*(V[:,0]-CX);mx=M[:,0]
    tS=(M-S)@a0;rS=np.linalg.norm(M-S-tS[:,None]*a0,axis=1);onarm=(mx>.30)&(M[:,1]>1.15)&((tS>-.2)&(rS<.24)&(tS<.8)|(mx>.52)&(M[:,1]<2.75)&(M[:,0]>.52+.10*np.maximum(0,2.3-M[:,1])))
    q=M[onarm];idx=np.where(onarm)[0];A_=np.zeros((len(q),nb));tS=(q-S)@a0
    kE=ss(-.10,.10,(q-E)@hingeE);kW=ss(-.075,.075,(q-__import__('armdef').W)@hingeW)
    WR=__import__('armdef').W;up=1-kE;fo=kE*(1-kW);ha=kE*kW
    fg={n:finger(n) for n in order};fg['Thumb']=THUMB;B=lambda n:BI[n]
    # 每根手指：離中線的距離決定歸誰，沿著手指決定哪一節
    D_=np.stack([np.min([seg(q,fg[n][i],fg[n][i+1])[1]/(1 if n!='Thumb' else 1.25) for i in range(3)],0) for n in order+['Thumb']],1)
    # 掌骨也算進來，掌心才不會被手指帶走
    root=np.stack([(q-fg[n][0])@unit(fg[n][1]-fg[n][0]) for n in order+['Thumb']],1);G=np.exp(-(D_/.020)**2);G/=np.maximum(1e-12,G.sum(1,keepdims=True))
    pal=ha.copy();tot=np.zeros(len(q))
    for j,n in enumerate(order+['Thumb']):
        p=fg[n];on=ss(-.022,.040,root[:,j]) if n!='Thumb' else ss(-.005,.085,root[:,j])*(1-ss(.050,.085,D_[:,j]))
        g=G[:,j]*on*ha
        h2=ss(-.020,.020,(q-p[1])@unit(unit(p[1]-p[0])+unit(p[2]-p[1])));h3=ss(-.017,.017,(q-p[2])@unit(unit(p[2]-p[1])+unit(p[3]-p[2])))
        A_[:,B(f'{n}_{sd}_1')]+=g*(1-h2);A_[:,B(f'{n}_{sd}_2')]+=g*h2*(1-h3);A_[:,B(f'{n}_{sd}_3')]+=g*h2*h3;tot+=g
    A_[:,B(f'Hand_{sd}')]=ha-tot;A_[:,B(f'Forearm_{sd}')]=fo;A_[:,B(f'UpperArm_{sd}')]=up
    k=ss(.02,.24,tS)[:,None]       # 肩膀：從原模型的權重漸變到上臂
    W[idx]=W[idx]*(1-k)+A_*k;R[idx]|=(tS>.12)
# 每點最多四根骨頭
o=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,o,1);w[w<.004]=0;w/=w.sum(1,keepdims=True);o[w==0]=0
JP2=JP.copy()
for sd,sg in(('L',1),('R',-1)):
    for n,p in JOINT.items():
        q=p.copy();q[0]=CX+sg*(p[0]-CX);key=f'{n}_{sd}' if '_' not in n else f"{n.split('_')[0]}_{sd}_{n.split('_')[1]}";JP2[BI[key]]=q
# 肩關節本來左右各有自己的位置，沿用
for sd in 'LR': JP2[BI[f'UpperArm_{sd}']]=JP[BI[f'UpperArm_{sd}']]
np.savez('rig.npz',V=V,F=Fc,N=N,J=o.astype(np.uint16),W=w.astype(np.float32),JP=JP2,JP0=JP,names=names,arm=R);print(len(V),'arm',R.sum(),'moved',[(names[i],np.linalg.norm(JP2[i]-JP[i]).round(3)) for i in range(nb) if np.linalg.norm(JP2[i]-JP[i])>1e-3][:12]);print([JP[BI[f'{b}_{s}']].round(3).tolist() for b in('UpperArm','Forearm','Hand','palm') for s in 'LR'])
