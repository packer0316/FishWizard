import bpy,numpy as np,sys,json,time
t0=time.time();a=sys.argv[sys.argv.index('--')+1:];SIZE=int(a[0]);bpy.ops.wm.read_factory_settings(use_empty=True);P=np.fromfile('uvp.v',np.float32).reshape(-1,3).astype(float);F=np.fromfile('uvp.f',np.uint32).reshape(-1,3).astype(int);lab=np.load('lab.npy')
TILE=(44/78,72/78);V=P.tolist();FF=F.tolist();L=lab.tolist();nv=len(V)
for i in range(2):
    o=len(V);x=5+i*2;V+=[[x,0,0],[x+TILE[0],0,0],[x+TILE[0],TILE[1],0],[x,TILE[1],0]];FF+=[[o,o+1,o+2],[o,o+2,o+3]];L+=[90000+i]*2
me=bpy.data.meshes.new('u');me.from_pydata(V,[],FF);o=bpy.data.objects.new('u',me);bpy.context.scene.collection.objects.link(o);bpy.context.view_layer.objects.active=o;o.select_set(True)
E={}
for i,p in enumerate(me.polygons):
    for k in p.edge_keys: E.setdefault(k,[]).append(i)
for e in me.edges:
    f=E[tuple(sorted(e.vertices))] if tuple(sorted(e.vertices)) in E else E[e.key];e.use_seam=len(f)<2 or L[f[0]]!=L[f[1]]
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
try: bpy.ops.uv.unwrap(method='MINIMUM_STRETCH',fill_holes=True,iterations=60,no_flip=True,margin=0)
except TypeError as e: print(e);bpy.ops.uv.unwrap(method='ANGLE_BASED',margin=0)
print('unwrap',round(time.time()-t0,1));bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.average_islands_scale();bpy.ops.object.mode_set(mode='OBJECT')
uv=np.empty(len(me.loops)*2,np.float32);me.uv_layers.active.data.foreach_get('uv',uv);uv=uv.reshape(-1,3,2);q=uv[:len(F)].astype(float);A=lambda q:((q[:,1,0]-q[:,0,0])*(q[:,2,1]-q[:,0,1])-(q[:,1,1]-q[:,0,1])*(q[:,2,0]-q[:,0,0]))/2;ua=A(q);wa=np.linalg.norm(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]),axis=1)/2
r=np.sqrt(np.abs(ua)/np.maximum(1e-12,wa))*SIZE;o=np.argsort(r);cw=np.cumsum(wa[o])/wa.sum();pc=[round(r[o][np.searchsorted(cw,x)],1) for x in(.02,.1,.5,.9,.98)];print('used',np.abs(ua).sum().round(3),'px/m',round(np.sqrt(np.abs(ua).sum()/wa.sum())*SIZE,1),'spread',pc,'flipped',int((np.sign(ua)!=np.sign(np.median(ua))).sum()),'range',uv.min().round(3),uv.max().round(3),round(time.time()-t0,1))
np.savez('uvq.npz',uv=uv[:len(F)],tile=uv[len(F):])
