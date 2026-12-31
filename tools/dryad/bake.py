import numpy as np,time,sys
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter,map_coordinates
from glb import *;from smooth import normals
import armdef as D
t0=time.time();SIZE=int(sys.argv[1]) if len(sys.argv)>1 else 512;SS=3;R=SIZE*SS
lin=lambda c:np.where(c<.04045,c/12.92,((c+.055)/1.055)**2.4);srgb=lambda c:np.where(c<.0031308,c*12.92,1.055*np.maximum(c,1e-9)**(1/2.4)-.055);ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
r=np.load('rig.npz');V=r['V'].astype(float);F=r['F'];N=r['N'].astype(float);J=r['J'].astype(int);W=r['W'].astype(float);names=list(r['names']);JP=r['JP'];JP0=r['JP0'];u=np.load('uvf.npz');UV=u['UV'];T=u['T']
# ---- 展開成取樣點 ----
FI=[];BC=[];PX=[]
for i,q in enumerate(UV*R):
    a,b,c=q;lo=np.maximum(0,np.floor(q.min(0))).astype(int);hi=np.minimum(R-1,np.ceil(q.max(0))).astype(int);d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    if abs(d)<1e-9: continue
    y,x=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1];ax=x+.5-a[0];ay=y+.5-a[1];v=(ax*(c[1]-a[1])-ay*(c[0]-a[0]))/d;w=(ay*(b[0]-a[0])-ax*(b[1]-a[1]))/d;m=(v>-1e-4)&(w>-1e-4)&(v+w<1.0001);n=m.sum()
    FI.append(np.full(n,i));BC.append(np.stack([1-v[m]-w[m],v[m],w[m]],1));PX.append(y[m]*R+x[m])
FI=np.concatenate(FI);BC=np.concatenate(BC);PX=np.concatenate(PX);f=F[FI];P=(V[f]*BC[...,None]).sum(1);NL=(N[f]*BC[...,None]).sum(1);NL/=np.linalg.norm(NL,axis=1,keepdims=True);print('samples',len(P),round(time.time()-t0,1))
# ---- 高模：法線、遮蔽、凹凸 ----
h=np.load('hi0.npz');HV=h['V'].astype(float);HN=normals(HV,h['Q']).astype(float);ht=cKDTree(HV);d,k=ht.query(P,6,workers=-1);w=np.clip((HN[k]*NL[:,None]).sum(-1),.02,1)**2/(d+.002);nh=(HN[k]*w[...,None]).sum(1);nh/=np.linalg.norm(nh,axis=1,keepdims=True);ph=(HV[k]*w[...,None]).sum(1)/w.sum(1,keepdims=True)
MV=np.fromfile('mid.v',np.float32).reshape(-1,3).astype(float);AO=np.load('ao.npy');mt=cKDTree(MV);d,k=mt.query(ph,8,workers=-1);MF=np.fromfile('mid.f',np.uint32).reshape(-1,3).astype(int);MN=normals(MV,MF);w=np.exp(-(d/(d[:,3:4]+1e-6))**2)*np.clip((MN[k]*nh[:,None]).sum(-1),.02,1);ao=(AO[k]*w).sum(1)/w.sum(1)
def cav(rad,num):      # 凸 > 0、凹 < 0：附近的點比切平面低多少
    s=HV[::4];dd,kk=cKDTree(s).query(HV[::3],num,distance_upper_bound=rad*2,workers=-1);ok=kk<len(s);kk=np.where(ok,kk,0);q=s[kk]-HV[::3][:,None];n=HN[::3][:,None];same=(HN[::4][kk]*n).sum(-1)>-.2;w=ok*same*np.exp(-(dd/rad)**2);return -(np.nan_to_num((q*n).sum(-1))*w).sum(1)/np.maximum(1e-9,w.sum(1))/rad
c1=cav(.014,24);c2=cav(.045,120);ct=cKDTree(HV[::3]);_,k=ct.query(ph,3,workers=-1);C1=c1[k].mean(1);C2=c2[k].mean(1);print('hi',round(time.time()-t0,1),np.percentile(C1,(2,50,98)).round(3),np.percentile(C2,(2,50,98)).round(3))
# ---- 顏色來源：原模型表面最近的地方。手臂先換算回舊骨架 ----
g=Glb('v3.glb');m=g.mesh('Dryad');SP=m['POSITION'].astype(float);SF=m['F'];SU=m['TEXCOORD_0'].astype(float);SN=m['NORMAL'].astype(float);ST=m['TANGENT'].astype(float);SJ=m['JOINTS_0'].astype(int);SW=m['WEIGHTS_0'].astype(float)
iarm=np.array([any(n.startswith(p) for p in('UpperArm','Forearm','Hand','Index','Middle','Ring','Little','Thumb')) for n in names]);warm=(np.where(iarm[J],W,0).sum(1))[f];warm=(warm*BC).sum(1)
Po=P.copy();a=np.where(warm>.02)[0];acc=np.zeros((len(a),3));tw=np.zeros(len(a));CX=-.06
for c in range(3):
    for j in range(4):
        b=J[f[a,c],j];w=W[f[a,c],j]*BC[a,c];s=np.array([.80 if iarm[x] else 1. for x in range(len(names))])[b];acc+=w[:,None]*(JP0[b]+(P[a]-JP[b])*s[:,None]);tw+=w
Po[a]=acc/tw[:,None]
lf=np.load('v3w.npz');leafP=lf['P'][lf['F'][lf['leaf']]].mean(1);cen=SP[SF].mean(1);isleaf=cKDTree(leafP).query(cen)[0]<1e-4
fa=np.where(~isleaf)[0];sarm=(np.where(iarm[SJ],SW,0).sum(1))[SF].mean(1)
pts=[];own=[]
for bc in((1/3,1/3,1/3),(.7,.15,.15),(.15,.7,.15),(.15,.15,.7),(.45,.45,.1),(.1,.45,.45),(.45,.1,.45)): pts.append((SP[SF[fa]]*np.array(bc)[None,:,None]).sum(1));own.append(fa)
pts=np.concatenate(pts);own=np.concatenate(own);fn=np.cross(SP[SF[:,1]]-SP[SF[:,0]],SP[SF[:,2]]-SP[SF[:,0]]);fn/=np.maximum(1e-12,np.linalg.norm(fn,axis=1,keepdims=True))
def closest(p,a,b,c):     # 點到三角形
    ab=b-a;ac=c-a;ap=p-a;d1=(ab*ap).sum(-1);d2=(ac*ap).sum(-1);d00=(ab*ab).sum(-1);d01=(ab*ac).sum(-1);d11=(ac*ac).sum(-1);den=np.maximum(1e-18,d00*d11-d01*d01);v=(d11*d1-d01*d2)/den;w=(d00*d2-d01*d1)/den
    v=np.clip(v,0,1);w=np.clip(w,0,1);s=v+w;o=s>1;v=np.where(o,v/np.maximum(s,1e-9),v);w=np.where(o,w/np.maximum(s,1e-9),w);q=a+ab*v[...,None]+ac*w[...,None];return np.linalg.norm(p-q,axis=-1),np.stack([1-v-w,v,w],-1)
_,k=cKDTree(pts).query(Po,14,workers=-1);kf=own[k];best=np.full(len(P),9.);bf=np.zeros(len(P),int);bb=np.zeros((len(P),3));isA=warm>.5
for j in range(14):
    q=kf[:,j];t=SF[q];dd,bc=closest(Po,SP[t[:,0]],SP[t[:,1]],SP[t[:,2]]);co=dd+.10*np.clip(.45-(fn[q]*nh).sum(1),0,2)+.3*np.where(isA,sarm[q]<.3,0);mm=co<best;best[mm]=co[mm];bf[mm]=q[mm];bb[mm]=bc[mm]
print('source',round(time.time()-t0,1),'dist',np.percentile(best,(50,90,99)).round(3))
t=SF[bf];uv=(SU[t]*bb[...,None]).sum(1)%1
def tex(n): return np.asarray(Image.open(n).convert('RGB')).astype(np.float32)/255
if not __import__('os').path.exists('src_color.png'):
    import io
    for i,n in enumerate(('color','orm','normal')): Image.open(io.BytesIO(g.img(i))).convert('RGB').save(f'src_{n}.png')
def samp(im): 
    H_,W_=im.shape[:2];y,x=uv[:,1]*H_-.5,uv[:,0]*W_-.5;return np.stack([map_coordinates(im[...,c],[y,x],order=1,mode='wrap') for c in range(im.shape[2])],1)
col=samp(gaussian_filter(lin(tex('src_color.png')),(1.0,1.0,0)))*np.array([.68,.56,.479]);nm=tex('src_normal.png')*2-1
# 原圖的凹凸 → 明暗（跟 tools/cut_maps.js 同一套）
H2=1024;nn=nm.reshape(H2,2,H2,2,3).mean((1,3));e=np.zeros((H2,H2,1),np.float32)
for rad in(0,2,4,8):
    x=gaussian_filter(nn[...,0],rad) if rad else nn[...,0];y=gaussian_filter(nn[...,1],rad) if rad else nn[...,1];e[...,0]+=(rad/2 or .6)*2*((np.roll(x,-1,1)-np.roll(x,1,1))/2-(np.roll(y,-1,0)-np.roll(y,1,0))/2)
edge=samp(e)[:,0];b=samp(nn)*[1.09,1.09,1];sn=(SN[t]*bb[...,None]).sum(1);tg=(ST[t][...,:3]*bb[...,None]).sum(1);tg-=sn*(tg*sn).sum(1,keepdims=True);tg/=np.maximum(1e-9,np.linalg.norm(tg,axis=1,keepdims=True));bt=np.cross(sn,tg)*np.sign(ST[t[:,0],3:4]);wn=tg*b[:,:1]+bt*b[:,1:2]+sn*b[:,2:3];wn/=np.linalg.norm(wn,axis=1,keepdims=True);light=wn[:,1]-sn[:,1]
print('tex',round(time.time()-t0,1),'edge',np.percentile(edge,(2,50,98)).round(2),'light',np.percentile(light,(2,50,98)).round(2))
handw=np.zeros(len(P))
k1=np.clip(1+.95*edge+.55*light,.3,2)
# ---- 手：木紋順著手指走，指節、掌紋、指甲 ----
rng=np.random.default_rng(3);tab=rng.random((64,64,64)).astype(np.float32)
def noise(q): return map_coordinates(tab,(q%64).T,order=1,mode='wrap')*2-1
mul=np.ones(len(P));nail=np.zeros(len(P));K=D.HS;order=['Index','Middle','Ring','Little']
for sg in(1,-1):
    a=np.where((warm>.25)&(sg*(P[:,0]-CX)>0))[0];q=P[a].copy();q[:,0]=CX+sg*(q[:,0]-CX);nq=nh[a].copy();nq[:,0]*=sg
    s=np.maximum(0,(q-D.S)@D.a0);
    def frame(o,ax,side):
        z_=q-o;l=z_@ax;return l,z_@side,z_@np.cross(ax,side)
    g_=np.zeros(len(a));wt=np.full(len(a),1e-6)
    def grain(l,x,y,ww,fr):
        global _
        warp=.4*noise(np.stack([l*6,x*14,y*14],1));v=.6*noise(np.stack([l*3.5+warp,x*fr+warp*2,y*fr],1)+7)+.4*noise(np.stack([l*7,x*fr*2.1+warp*3,y*fr*2.1],1)+31);return v*ww
    sideA=D.unit(np.cross(D.a0,[0,0,1.]))
    for o,ax,sd,L_,fr in((D.S,D.a0,sideA,D.UP,42),(D.E,D.f0,D.TH,D.FO,46)):
        l,x,y=frame(o,ax,sd);ww=np.exp(-(np.maximum(0,np.maximum(-l,l-L_))/.03)**2);g_+=grain(l,x,y,ww,fr);wt+=ww
    l,x,y=frame(D.W,D.F,D.TH);hw=ss(-.03,.03,l);g_=g_*(1-hw);wt=wt*(1-hw);ww=hw;g_+=grain(l,x,y,ww,58);wt+=ww
    G=g_/wt;mu=1+.52*G;na=np.zeros(len(a))
    fg={n:D.finger(n) for n in order};fg['Thumb']=D.THUMB;tw=D.unit(D.F*.35+D.TH*.55+D.D*.62)
    for n in fg:
        p=fg[n];fat=1.1 if n=='Thumb' else D.FAT[n];wide=tw if n=='Thumb' else D.TH
        ax=D.unit(p[3]-p[2]);w_=D.unit(wide-ax*(wide@ax));up=np.cross(ax,w_);up=up if up@D.D>0 else -up;z_=q-p[3];l=z_@ax;x=z_@w_;y=z_@up;rr=(.0205 if n=='Thumb' else .0178)*fat*K
        inside=ss(-.046*K,-.040*K,l-.006*K*(1-(x/rr)**2*-1)*0)*(np.abs(x)<rr*1.05)*ss(.15,.45,nq@up)*(np.abs(z_).max(1)<.09);inside=inside*(1-ss(.92,1.05,np.abs(x)/rr));near=np.linalg.norm(z_-ax*np.clip(l,-.08,.05)[:,None],axis=1)<.045;na=np.maximum(na,inside*near)
        cut=np.exp(-((l+.045*K)/.0035)**2)*(np.abs(x)<rr*1.2)*(nq@up>.2)*near;mu*=1-.35*cut
        for i in(1,2):
            b_=D.unit(D.unit(p[i]-p[i-1])+D.unit(p[i+1]-p[i]));z2=q-p[i];s_=z2@b_;rad=np.linalg.norm(z2-s_[:,None]*b_,axis=1)<.042;pal=nq@D.D<-.1;mu*=1-rad*(.32*np.exp(-(s_/.0042)**2)*pal+.16*(np.exp(-((s_-.007)/.0032)**2)+np.exp(-((s_+.007)/.0032)**2))*(nq@D.D>.1))
        z2=q-p[0];b_=D.unit(p[1]-p[0]);s_=z2@b_-.040*K
        if n!='Thumb': mu*=1-.30*np.exp(-(s_/.005)**2)*(np.linalg.norm(z2-(z2@b_)[:,None]*b_,axis=1)<.040)*(nq@D.D<-.1)
    # 掌紋
    l=((q-D.W)@D.F)/K;x=((q-D.W)@D.TH)/K;pm=(nq@D.D<-.25)*ss(.02,.04,l)*(1-ss(.23,.25,l))
    for c in(lambda x:.178+.35*(x+.02)**2*4-.10*x,lambda x:.140-.38*x): mu*=1-.26*np.exp(-((l-c(x))/.0045)**2)*pm*(np.abs(x)<.062)
    lc=np.abs(np.hypot((x-.082)/1.0,(l-.060)/1.25)-.066);mu*=1-.30*np.exp(-(lc/.0048)**2)*pm*(l>.03)
    mul[a]=mu;nail[a]=na
# ---- 合起來 ----
light2=nh[:,1]*.6+nh[:,2]*.45-(NL[:,1]*.6+NL[:,2]*.45);k2=np.clip(1+.85*light2+1.5*np.clip(C1,-.2,.2)+1.15*np.clip(C2,-.25,.25),.35,1.8);aoK=1+.85*(np.clip(ao/.93,0,1.06)-1)
arm1=ss(.3,.8,warm);k1=k1*(1-arm1*.45)+arm1*.45;flat=np.array([.092,.0315,.0105]);cs=col*(1-arm1[:,None]*.45)+flat*arm1[:,None]*.45
out=cs*(k1*k2*aoK*mul)[:,None]
nc=np.array([.030,.0088,.0040])*(1+.9*np.clip(nh[:,1:2]*.3+nh[:,2:3]*.5,0,1));out=out*(1-nail[:,None])+nc*nail[:,None]*(k2*aoK)[:,None]
out=np.clip(out,.0008,1);print('mean lin',out.mean(0).round(4),'sat',(out>.6).mean(),round(time.time()-t0,1))
acc=np.zeros((SIZE*SIZE,3));cnt=np.zeros(SIZE*SIZE);px=(PX//R//SS)*SIZE+(PX%R)//SS
for c in range(3): acc[:,c]=np.bincount(px,out[:,c],SIZE*SIZE)
cnt=np.bincount(px,minlength=SIZE*SIZE).astype(float)
# ---- 葉子兩格：黃綠、赭黃 ----
def leaf(u,v,kind):        # u：-1～1 左右、v：0 葉柄～1 葉尖
    base=np.array([.245,.150,.020]) if kind==0 else np.array([.300,.128,.016]);tipc=np.array([.330,.205,.026]) if kind==0 else np.array([.360,.120,.014]);au=np.abs(u);c=base+(tipc-base)*(v*.6+au*.5)[:,None]
    mid=np.exp(-(u/(.045*(1.3-v)))**2);sv=np.abs(((v-au*.30)*7.5)%1-.5);side=np.exp(-((sv)/.085)**2)*ss(.04,.12,au)*(1-ss(.75,1,au));s=1+.42*mid-.30*side*.0+.25*side-.18*np.exp(-((sv-.22)/.10)**2)*ss(.05,.2,au)+.10*noise(np.stack([u*5+kind*9,v*11,v*0+3.],1));s*=1-.38*(1-ss(0,.22,v));s*=1-.20*ss(.8,1,au);return np.clip(c*s[:,None],.001,1)
lin_t=np.zeros((2,3,2))
for i in range(2):
    q=T[i]*R;cor=np.array([q[0,0],q[0,1],q[1,2]]);o,ux,vy=cor[0],cor[1]-cor[0],cor[2]-cor[0];lin_t[i]=np.array([cor[0],cor[1],cor[2]])/R
    lo=np.maximum(0,np.floor(T[i].reshape(-1,2).min(0)*R)-3).astype(int);hi=np.minimum(R-1,np.ceil(T[i].reshape(-1,2).max(0)*R)+3).astype(int);y,x=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1];M=np.linalg.inv(np.stack([ux,vy],1));st=(np.stack([x.ravel()+.5,y.ravel()+.5],1)-o)@M.T;st=np.clip(st,0,1);cl=leaf(st[:,0]*2-1,st[:,1],i);px=(y.ravel()//SS)*SIZE+x.ravel()//SS
    for c in range(3): acc[:,c]+=np.bincount(px,cl[:,c],SIZE*SIZE)
    cnt+=np.bincount(px,minlength=SIZE*SIZE)
ok=cnt>0;im=np.zeros((SIZE*SIZE,3));im[ok]=acc[ok]/cnt[ok,None];print('covered',ok.mean().round(3))
def fill(d,ok,n):
    if ok.all() or n<=1: return d
    m=n//2;s=np.zeros((m*m,3));c=np.zeros(m*m);y,x=np.divmod(np.arange(n*n),n);o=np.minimum(m-1,y//2)*m+np.minimum(m-1,x//2)
    c=np.bincount(o[ok],minlength=m*m).astype(float)
    for i in range(3): s[:,i]=np.bincount(o[ok],d[ok,i],m*m)
    s[c>0]/=c[c>0,None];s=fill(s,c>0,m);d=d.copy();d[~ok]=s[o[~ok]];return d
im=fill(im,ok,SIZE).reshape(SIZE,SIZE,3);im=np.clip(im+.55*(im-gaussian_filter(im,(1.1,1.1,0))),im*.45,im*1.9);im8=(srgb(im)*255+.5).clip(0,255).astype(np.uint8);Image.fromarray(im8).save('color.png');np.save('leafuv.npy',lin_t);print('done',round(time.time()-t0,1))
