# blender -b --factory-startup -P shot.py -- 輸入.glb 輸出前綴 視角1,視角2… [clay|tex]：素模或貼圖近照
import bpy,sys,math,os
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:];src,out,views=a[0],a[1],a[2].split(',');mode=a[3] if len(a)>3 else 'clay'
bpy.ops.wm.read_factory_settings(use_empty=True)
if src.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
sc=bpy.context.scene
for o in list(bpy.data.objects):
    if o.type=='ARMATURE': o.data.pose_position='REST';o.hide_render=True
    if o.name.startswith('Icosphere') or (o.type=='MESH' and o.name not in('Dryad','IrisLight','SmirkLight') and os.environ.get('ONLY','1')=='1' and not o.name.startswith(('Dryad','Iris','Smirk'))): o.hide_render=True
# 視角：名稱: (中心 xyz(遊戲座標 y 向上), 半高, 方位角, 仰角)
V={'front':((0,2.25,0),2.4,0,3),'back':((0,2.25,0),2.4,180,5),'side':((0,2.25,0),2.4,90,3),'q':((0,2.25,0),2.4,40,8),
 'armL':((.68,2.27,.1),1.05,25,5),'armLs':((.68,2.27,.1),1.05,95,3),'handL':((.95,1.62,.24),.36,20,0),'handLs':((.95,1.62,.24),.36,95,0),'handLp':((.95,1.62,.24),.36,-85,0),'handLb':((.95,1.62,.24),.36,180,5),'handLq':((.95,1.62,.24),.36,55,10),
 'face':((-.06,3.75,.2),.55,0,2),'faceq':((-.06,3.75,.2),.6,45,5),'head':((.1,4.0,.1),.72,-35,10),'headb':((.1,4.0,.1),.72,180,15),'torso':((-.06,2.75,.2),.85,15,3),'hip':((-.06,1.9,.1),.85,-30,5),'hipb':((-.06,1.9,.1),.85,160,5),
 'root':((0,.6,.4),1.2,20,18),'rootb':((0,.6,0),1.3,200,18),'shoulder':((.35,3.05,.1),.45,40,15)}
cam=bpy.data.objects.new('C',bpy.data.cameras.new('C'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO'
sc.render.engine='BLENDER_WORKBENCH';sh=sc.display.shading;sh.light='STUDIO' if mode=='clay' else 'STUDIO';sh.color_type='SINGLE' if mode!='tex' else 'TEXTURE';sh.single_color=(.62,.52,.45);sh.show_cavity=mode=='clay';sh.cavity_type='WORLD';sh.show_shadows=False
if mode=='wire':
    for o in sc.objects:
        if o.type=='MESH' and not o.hide_render:
            m=o.modifiers.new('w','WIREFRAME');m.thickness=.0035;m.use_replace=False;m.use_even_offset=False
            m.material_offset=1
            o.data.materials.append(bpy.data.materials.new('k'));o.data.materials[-1].diffuse_color=(0,0,0,1)
    sh.color_type='MATERIAL'
    for m in bpy.data.materials:
        if m.name!='k': m.diffuse_color=(.62,.52,.45,1)
sc.render.resolution_x=sc.render.resolution_y=int(os.environ.get('W','700'));sc.world=sc.world or bpy.data.worlds.new('w');sc.view_settings.view_transform='Standard'
for v in views:
    c,h,az,el=V[v];c=Vector((c[0],-c[2],c[1]));az=math.radians(az);el=math.radians(el)
    d=Vector((math.sin(az)*math.cos(el),-math.cos(az)*math.cos(el),math.sin(el)));cam.location=c+d*10;cam.rotation_euler=d.to_track_quat('Z','Y').to_euler();cam.data.ortho_scale=h*2;cam.data.clip_end=50
    sc.render.filepath=f'{out}_{v}.png';bpy.ops.render.render(write_still=True)
