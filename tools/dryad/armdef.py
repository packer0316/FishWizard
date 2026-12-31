# 左臂的骨架與尺寸（模型座標，公尺，y 向上）。右臂 = 對 x=-0.06 鏡射
import numpy as np
A=lambda *v:np.array(v,float)
unit=lambda v:v/np.linalg.norm(v)
S=A(.382,3.105,.085);a0=unit(A(.293,-.951,-.093));f0=unit(A(.429,-.871,.239))
UP,FO,HS=.74,.62,1.14                       # 上臂、前臂長；手的放大倍數
E=S+a0*UP;W=E+f0*FO
F=unit(A(.25,-.95,.15));N=A(-1,0,0);N=unit(N-F*(N@F));D=-N;TH=np.cross(F,N);TH=TH if TH[2]>0 else -TH   # F 指尖方向、D 手背、TH 拇指側
H=lambda f,t,d:W+(F*f+TH*t+D*d)*HS
# 指根位置（沿手、往拇指側、往手背）、長度、往拇指側張幾度、粗細、三個關節各彎幾度、每節往旁邊彎幾度
MCP={'Index':(.214,.085,.001),'Middle':(.225,.0290,.010),'Ring':(.213,-.0285,.006),'Little':(.190,-.083,-.008)}
LEN={k:v*HS for k,v in {'Index':.264,'Middle':.292,'Ring':.270,'Little':.216}.items()}
FAN={'Index':10,'Middle':2,'Ring':-5.5,'Little':-14};FAT={'Index':1,'Middle':1.03,'Ring':.97,'Little':.87}
SEG=(.46,.29,.25);CURL={'Index':(4,9,6),'Middle':(8,13,8),'Ring':(12,16,9),'Little':(15,17,9)};SIDE={'Index':(0,-2.5,-2),'Middle':(0,-1,-1),'Ring':(0,1.5,1),'Little':(0,4,3)}
def finger(n):
    c=H(*MCP[n]);an=np.radians(FAN[n]);p=[c];cu=0
    for k in range(3):
        cu+=np.radians(CURL[n][k]);an+=np.radians(SIDE[n][k]);d=F*np.cos(an)+TH*np.sin(an);q=d*np.cos(cu)-D*np.sin(cu);p.append(p[-1]+q*LEN[n]*SEG[k])
    return p
THUMB=[H(.030,.054,-.020),H(.118,.118,-.056),H(.200,.162,-.076),H(.276,.186,-.082)]
JOINT={'UpperArm':S,'Forearm':E,'Hand':W}
for n in MCP:
    for k in range(3): JOINT[f'{n}_{k+1}']=finger(n)[k]
for k in range(3): JOINT[f'Thumb_{k+1}']=THUMB[k]
JOINT['palm']=H(.15,.0,-.055)
