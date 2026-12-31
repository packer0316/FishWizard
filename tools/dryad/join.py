import bpy,numpy as np,sys,time
sys.path.insert(0,'.');from hubs import *
t=time.time();bpy.ops.wm.read_factory_settings(use_empty=True);CX=-.06
def obj(n,V,F):
    m=bpy.data.meshes.new(n);m.from_pydata(np.asarray(V).tolist(),[],np.asarray(F).tolist());o=bpy.data.objects.new(n,m);bpy.context.scene.collection.objects.link(o);return o
z=np.load('bodyj.npz');BV=z['V'].astype(float);BQ=z['Q'];obj('body',BV,BQ);z=np.load('armL.npz');V=z['V'].astype(float);Q=z['Q'];obj('aL',V,Q);V=V.copy();V[:,0]=2*CX-V[:,0];obj('aR',V,Q[:,::-1])
for i,(a,b,_) in enumerate(HUB): 
    c=BV[np.linalg.norm(BV-a,axis=1)<.075].mean(0);print('hub',i,a.round(3),'->',c.round(3));obj(f'c{i}',*cone(c,b,.034,.018))
for o in bpy.context.scene.objects: o.select_set(True)
bpy.context.view_layer.objects.active=bpy.data.objects['body'];bpy.ops.object.join();o=bpy.context.view_layer.objects.active;o.data.remesh_voxel_size=.006;o.data.remesh_voxel_adaptivity=0;o.data.use_remesh_fix_poles=False;bpy.ops.object.voxel_remesh();me=o.data
n=len(me.vertices);V=np.empty(n*3,np.float32);me.vertices.foreach_get('co',V);Q=np.empty(len(me.loops),np.int32);me.loops.foreach_get('vertex_index',Q);np.savez('joined.npz',V=V.reshape(-1,3),Q=Q.reshape(-1,4));print('joined',n,round(time.time()-t,1))
