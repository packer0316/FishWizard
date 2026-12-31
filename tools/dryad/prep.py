# v3 → 拆掉葉子與手臂、補洞、細分平滑
import bpy,bmesh,numpy as np,sys
from mathutils import Vector
sys.path.insert(0,'.');from armdef import *
bpy.ops.wm.read_factory_settings(use_empty=True)
z=np.load('v3w.npz');P=z['P'];F=z['F'];names=list(z['names']);JP=z['JP'];leaf=z['leaf']
CX=-.06
me=bpy.data.meshes.new('b');me.from_pydata(P.tolist(),[],F.tolist());bm=bmesh.new();bm.from_mesh(me);bm.faces.ensure_lookup_table()
kill=set(np.where(leaf)[0].tolist())
for i,f in enumerate(bm.faces):
    c=f.calc_center_median();x=abs(c.x-CX)-(S[0]-CX);
    # 上臂往下 .17 以後都拆掉
    q=A(abs(c.x-CX)+CX,c.y,c.z)-S;t=q@a0;r=np.linalg.norm(q-a0*t)
    if (.20<t<1.6 and r<.22 and c.x*0==0 and abs(c.x-CX)>.40 and c.y>1.45) or (c.y<2.62 and c.y>1.45 and abs(c.x-CX)>.52+.12*max(0,(2.3-c.y))): kill.add(i)
bmesh.ops.delete(bm,geom=[bm.faces[i] for i in kill],context='FACES');bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
# 小碎塊丟掉
seen=set();comps=[]
for v in bm.verts:
    if v in seen: continue
    st=[v];seen.add(v);c=[]
    while st:
        q=st.pop();c.append(q)
        for e in q.link_edges:
            w=e.other_vert(q)
            if w not in seen: seen.add(w);st.append(w)
    comps.append(c)
comps.sort(key=len);print('comps',[(len(c),[round(x,2) for x in c[0].co]) for c in comps]);bmesh.ops.delete(bm,geom=[v for c in comps[:-1] for v in c],context='VERTS')
be=[e for e in bm.edges if e.is_boundary];adj={}
for e in be:
    for v in e.verts: adj.setdefault(v,[]).append(e)
seen=set();nc=0;CAPS=[]
for e in be:
    if e in seen: continue
    st=[e];seen.add(e);c=[]
    while st:
        q=st.pop();c.append(q)
        for v in q.verts:
            for w in adj[v]:
                if w not in seen: seen.add(w);st.append(w)
    vs={v for q in c for v in q.verts};m=sum((v.co for v in vs),Vector())/len(vs);cv=bm.verts.new(m);nc+=1;CAPS.append([*m,max((v.co-m).length for v in vs)])
    for q in c: bm.faces.new((q.verts[0],q.verts[1],cv))
np.save('caps.npy',np.array(CAPS));print('caps',nc,'left',sum(e.is_boundary for e in bm.edges))
bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(me);n=len(me.vertices);V=np.empty(n*3);me.vertices.foreach_get('co',V);V=V.reshape(-1,3);T=np.array([p.vertices[:] for p in me.polygons]);print(len(V),len(T),{len(p.vertices) for p in me.polygons});np.savez('prep.npz',V=V,F=T)

def loop(V,F):       # Loop 細分
    n=len(V);E=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1);u,inv=np.unique(E,axis=0,return_inverse=True);inv=inv.ravel();m=len(F)
    op=np.concatenate([F[:,2],F[:,0],F[:,1]]);so=np.zeros((len(u),3));np.add.at(so,inv,V[op]);ct=np.bincount(inv,minlength=len(u))
    mid=(V[u[:,0]]+V[u[:,1]])/2;ev=np.where((ct==2)[:,None],.375*(V[u[:,0]]+V[u[:,1]])+.125*so,mid)
    d=np.bincount(u.ravel(),minlength=n);ns=np.zeros((n,3));np.add.at(ns,u[:,0],V[u[:,1]]);np.add.at(ns,u[:,1],V[u[:,0]]);b=(5/8-(3/8+np.cos(2*np.pi/np.maximum(d,1))/4)**2)/np.maximum(d,1);vv=V*(1-d*b)[:,None]+ns*b[:,None]
    e0,e1,e2=inv[:m]+n,inv[m:2*m]+n,inv[2*m:]+n;a,b_,c=F.T;return np.concatenate([vv,ev]),np.concatenate([np.stack(x,1) for x in((a,e0,e2),(b_,e1,e0),(c,e2,e1),(e0,e1,e2))])
for _ in range(2): V,T=loop(V,T)
print('sub',len(V),len(T));z=np.load('armL.npz');AV=z['V'].astype(float);AQ=z['Q'];objs=[]
def obj(n,V,F):
    m=bpy.data.meshes.new(n);m.from_pydata(V.tolist(),[],F.tolist());o=bpy.data.objects.new(n,m);bpy.context.scene.collection.objects.link(o);return o
obj('body',V,T);ARMS='arms' in sys.argv
if ARMS:
  obj('aL',AV,AQ);R=AV.copy();R[:,0]=2*CX-R[:,0];obj('aR',R,AQ[:,::-1])
for o in bpy.context.scene.objects: o.select_set(True)
bpy.context.view_layer.objects.active=bpy.data.objects['body'];bpy.ops.object.join();o=bpy.context.view_layer.objects.active
import time;t=time.time();o.data.remesh_voxel_size=float(sys.argv[-1]);o.data.remesh_voxel_adaptivity=0;o.data.use_remesh_fix_poles=False;bpy.ops.object.voxel_remesh();me=o.data
n=len(me.vertices);V=np.empty(n*3,np.float32);me.vertices.foreach_get('co',V);V=V.reshape(-1,3);Q=np.empty(len(me.loops),np.int32);me.loops.foreach_get('vertex_index',Q);assert len(Q)==4*len(me.polygons);np.savez('remesh.npz' if ARMS else 'body.npz',V=V,Q=Q.reshape(-1,4));print('remesh',n,len(me.polygons),round(time.time()-t,1))
