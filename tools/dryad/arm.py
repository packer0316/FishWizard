import numpy as np,time
from armdef import *
t0=time.time()
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1);return b+(a-b)*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
h=.004;lo=A(.20,1.18,-.20);hi=A(1.16,3.36,.52);n=np.ceil((hi-lo)/h).astype(int)+1;print('grid',n)
gx=[lo[i]+h*np.arange(n[i]) for i in range(3)]
G=np.full(n,.2,np.float32)
def box(c0,c1,pad):       # 只算附近的格子
    a=np.maximum(0,np.floor((np.minimum(c0,c1)-pad-lo)/h).astype(int));b=np.minimum(n,np.ceil((np.maximum(c0,c1)+pad-lo)/h).astype(int)+1);return tuple(slice(i,j) for i,j in zip(a,b))
def pts(s): X,Y,Z=np.meshgrid(*[gx[i][s[i]].astype(np.float32) for i in range(3)],indexing='ij');return np.stack([X,Y,Z],-1)
def loft(P,p0,p1,wide,prof,bow=None):
    """沿 p0→p1 的管子。wide(t)=寬邊方向，prof=[t,寬半徑,厚半徑]，端點以外是圓頭"""
    ax=p1-p0;L=np.linalg.norm(ax);ax=ax/L;q=P-p0;t=(q@ax)/L;tc=np.clip(t,0,1);pr=np.array(prof);rw=np.interp(tc,pr[:,0],pr[:,1]);rt=np.interp(tc,pr[:,0],pr[:,2])
    c=q-(tc*L)[...,None]*ax
    if bow is not None: c=c-np.sin(np.pi*tc)[...,None]*bow
    a=wide(tc) if callable(wide) else np.broadcast_to(wide,c.shape);a=a-(a@ax)[...,None]*ax;a=a/np.linalg.norm(a,axis=-1,keepdims=True);b=np.cross(ax,a)
    u=(c*a).sum(-1);v=(c*b).sum(-1);ex=(np.abs(t-tc)*L);r=np.sqrt((u/rw)**2+(v/rt)**2+(ex/np.minimum(rw,rt))**2)
    return (r-1)*np.minimum(rw,rt)
def ell(P,c,ax,r):       # 橢球：ax=[三軸方向]，r=三個半徑
    q=P-c;k=np.sqrt(sum(((q@unit(a))/x)**2 for a,x in zip(ax,r)));return (k-1)*min(r)
def smooth_prof(p,m=60):
    p=np.array(p,float);t=np.linspace(0,1,m);from scipy.interpolate import PchipInterpolator as I
    return np.stack([t]+[I(p[:,0],p[:,i])(t) for i in range(1,p.shape[1])],1)
X_=A(1,0,0);Z_=A(0,0,1)
# ---- 上臂 ----
s=box(S+A(-.1,.16,0),E,.19);P=pts(s)
d=loft(P,S,E,X_,smooth_prof([(0,.088,.096),(.14,.120,.126),(.35,.117,.125),(.6,.106,.113),(.82,.097,.098),(1,.098,.086)]),bow=A(.012,0,0))
d=smin(d,ell(P,S+a0*.135+A(.014,0,.004),[a0,X_,Z_],(.225,.114,.130)),.06)            # 三角肌
d=smin(d,ell(P,S+a0*.40+Z_*.034,[a0,X_,Z_],(.185,.070,.070)),.055)                     # 二頭肌
d=smin(d,ell(P,S+a0*.37-Z_*.038+X_*.013,[a0,X_,Z_],(.20,.075,.071)),.06)             # 三頭肌
G[s]=np.minimum(G[s],d);print('up',round(time.time()-t0,1))
# ---- 前臂：手肘處寬邊朝左右，到手腕轉成朝前後 ----
s=box(E,W,.17);P=pts(s);xw=unit(X_-f0*(X_@f0));zw=unit(TH-f0*(TH@f0))
def wd(t):
    k=np.clip((t-.12)/.75,0,1);k=k*k*(3-2*k);an=k*np.pi/2;s1=np.sign(np.cross(xw,zw)@f0);return np.cos(an)[...,None]*xw+np.sin(an)[...,None]*zw
d=loft(P,E,W,wd,smooth_prof([(0,.098,.084),(.10,.107,.093),(.26,.109,.099),(.45,.100,.089),(.68,.087,.074),(.88,.085,.066),(1,.088,.064)]),bow=A(.008,0,-.004))
d=smin(d,ell(P,E+f0*.17+xw*.029+Z_*.029,[f0,xw,Z_],(.19,.063,.061)),.05)             # 肱橈肌
d=smin(d,ell(P,E+f0*.18-xw*.031-Z_*.007,[f0,xw,Z_],(.20,.063,.066)),.055)              # 屈肌群
d=smin(d,ell(P,E-Z_*.053-a0*.004,[a0,X_,Z_],(.058,.042,.043)),.04)                   # 肘突
d=smin(d,ell(P,W-f0*.036-TH*.060+D*.033,[f0,TH,D],(.032,.024,.023)),.026)             # 尺骨頭
G[s]=smin(G[s],d,.04);print('fore',round(time.time()-t0,1))
# ---- 手（先用原尺寸寫，再整體乘 HS） ----
K=HS;fg={k:finger(k) for k in MCP};s=box(W-F*.08,H(.50,0,0),.20*K);P=pts(s);el=lambda c,ax,r:ell(P,c,ax,tuple(x*K for x in r));sp=lambda p:smooth_prof([(t,a*K,b*K) for t,a,b in p])
C={'Index':(.030,.034,.002),'Middle':(.030,.011,.006),'Ring':(.030,-.013,.004),'Little':(.028,-.036,-.002)};palm=None
for k in MCP:       # 掌骨
    d=loft(P,H(*C[k]),H(*MCP[k]),TH,sp([(0,.041,.041),(.5,.039,.038),(1,.036*FAT[k]**.5,.034)]));palm=d if palm is None else smin(palm,d,.034)
palm=smin(palm,loft(P,W-F*.02,H(.06,0,-.002),TH,sp([(0,.073,.049),(.5,.077,.048),(1,.077,.047)])),.04)       # 腕骨
tm=unit(THUMB[1]-THUMB[0])
palm=smin(palm,el(H(.084,.066,-.040),[tm,D,np.cross(tm,D)],(.090,.043,.046)),.036)    # 大魚際
palm=smin(palm,el(H(.105,-.068,-.027),[F,TH,D],(.096,.036,.038)),.036)                # 小魚際
palm=smin(palm,el(H(.200,.002,-.024),[F,TH,D],(.034,.078,.024)),.038)                 # 指根的肉墊
palm=smax(palm,-el(H(.125,.002,-.098),[F,TH,D],(.074,.046,.046)),.045)                # 掌心微凹
order=['Index','Middle','Ring','Little']
for a_,b_ in zip(order,order[1:]):       # 指蹼：手背這側斜下去、靠掌心那側連到指節一半
    pa=fg[a_];pb=fg[b_];m0=(pa[0]+pb[0])/2-D*.010*K;m1=(pa[0]*.60+pa[1]*.40+pb[0]*.60+pb[1]*.40)/2-D*.012*K
    palm=smin(palm,loft(P,m0,m1,TH,sp([(0,.024,.026),(.6,.020,.017),(1,.014,.010)])),.016)
wa=THUMB[1]*.75+THUMB[2]*.25;wb=H(.165,.066,-.022);palm=smin(palm,loft(P,H(.085,.060,-.024),(wa+wb)/2,unit(wa-wb),sp([(0,.044,.026),(.6,.036,.018),(1,.024,.011)])),.030)   # 虎口
for k in order: palm=smin(palm,el(fg[k][0]+D*.013*K,[F,TH,D],(.028,.018,.017)),.022)  # 指節
PR=sp([(0,.0290,.0300),(.12,.0262,.0282),(.26,.0252,.0272),(.46,.0284,.0272),(.60,.0258,.0248),(.75,.0250,.0232),(.90,.0218,.0190),(1,.0150,.0120)])
def digit(p,fat,prof,wide,pads):       # 一根手指：三節折線，粗細連續；掌側有肉墊，背側平
    L=np.array([0]+list(np.cumsum([np.linalg.norm(p[i+1]-p[i]) for i in range(3)])));L/=L[-1];out=None
    for i in range(3):
        pr=np.stack([np.linspace(0,1,24)]+[np.interp(L[i]+(L[i+1]-L[i])*np.linspace(0,1,24),prof[:,0],prof[:,j])*fat for j in(1,2)],1);d=loft(P,p[i],p[i+1],wide,pr);out=d if out is None else smin(out,d,.012)
    for i in range(3):
        ax=unit(p[i+1]-p[i]);w=unit(wide-ax*(wide@ax));pn=np.cross(ax,w);pn=pn if pn@D<0 else -pn;le=np.linalg.norm(p[i+1]-p[i]);r=pads[i]*fat*K
        out=smin(out,ell(P,p[i]+ax*le*(.50 if i<2 else .52)+pn*r*.40,[ax,w,pn],(le*.46,r*(.86 if i==0 else .95),r*.80)),.022)      # 指腹
    return out
def nail(p,fat,wide,L,r):              # 杏仁形的指甲，比指尖長一點
    ax=unit(p[3]-p[2]);w=unit(wide-ax*(wide@ax));up=np.cross(ax,w);up=up if up@D>0 else -up;ax2=unit(ax-up*.22)
    return loft(P,p[3]-ax*.040*K+up*.0090*K*fat,p[3]+ax2*L*K,w,sp([(0,r*.9,.0085),(.45,r,.0085),(.75,r*.86,.0072),(1,r*.55,.0056)]))
hand=palm.copy();PF=P;b0=[x.start for x in s]
def near(p,pad):
    q=box(np.min(p,0),np.max(p,0),pad);return tuple(slice(max(0,x.start-o),max(0,x.stop-o)) for x,o in zip(q,b0))
fing=np.full(palm.shape,9.);
for k in order:
    r=near(fg[k],.075);P=PF[r];d=digit(fg[k],FAT[k],PR,TH,(.0262,.0240,.0225));d=smin(d,nail(fg[k],FAT[k],TH,.020,.0178*FAT[k]),.008);w=smin(palm[r],d,.018);w=np.where(w<palm[r],w,9.);fing[r]=np.minimum(fing[r],w)
hand=np.minimum(hand,fing)
TP=sp([(0,.045,.041),(.22,.040,.037),(.42,.0355,.0335),(.58,.0315,.0295),(.76,.0310,.0262),(.91,.0268,.0212),(1,.0185,.0140)])
tw=unit(F*.35+TH*.55+D*.62)            # 拇指的指甲朝向側面
r=near(THUMB,.09);P=PF[r];td=digit(THUMB,1,TP,tw,(.027,.0275,.0262));hand[r]=smin(hand[r],smin(td,nail(THUMB,1.1,tw,.018,.0205),.008),.032)
G[s]=smin(G[s],hand,.045);print('hand',round(time.time()-t0,1))
# ---- 表面化（surface nets）----
I=G<0;c=np.zeros(tuple(n-1),np.int8)
for i in(0,1):
    for j in(0,1):
        for k in(0,1): c+=I[i:n[0]-1+i,j:n[1]-1+j,k:n[2]-1+k]
act=np.argwhere((c>0)&(c<8));ix=-np.ones(tuple(n-1),np.int32);ix[tuple(act.T)]=np.arange(len(act));sm=np.zeros((len(act),3));ct=np.zeros(len(act))
cor=[(i,j,k) for i in(0,1) for j in(0,1) for k in(0,1)]
for a in cor:
    for b in cor:
        if sum(b)-sum(a)==1 and all(y>=x for x,y in zip(a,b)):
            ga=G[tuple((act+a).T)];gb=G[tuple((act+b).T)];m=(ga<0)!=(gb<0);t=np.where(m,ga/np.where(ga==gb,1,ga-gb),0);p=act+np.array(a)+t[:,None]*(np.array(b)-np.array(a));sm[m]+=p[m];ct[m]+=1
V=lo+h*sm/ct[:,None];Q=[]
for ax in range(3):
    o=[(1,2),(2,0),(0,1)][ax];s0=[slice(None)]*3;s1=[slice(None)]*3;s0[ax]=slice(0,-1);s1[ax]=slice(1,None);e=I[tuple(s0)]!=I[tuple(s1)];e=np.argwhere(e);e=e[(e[:,o[0]]>0)&(e[:,o[1]]>0)&(e[:,o[0]]<n[o[0]]-1)&(e[:,o[1]]<n[o[1]]-1)]
    u=np.zeros(3,int);w=np.zeros(3,int);u[o[0]]=1;w[o[1]]=1;q=np.stack([ix[tuple((e-u-w).T)],ix[tuple((e-w).T)],ix[tuple(e.T)],ix[tuple((e-u).T)]],1);fl=~I[tuple(e.T)];q[fl]=q[fl][:,::-1];Q.append(q)
Q=np.concatenate(Q);assert (Q>=0).all();np.savez('armL.npz',V=V.astype(np.float32),Q=Q);print('v',len(V),'f',len(Q),round(time.time()-t0,1),'s wrist',W.round(3),'elbow',E.round(3),'tip',finger('Middle')[-1].round(3))
