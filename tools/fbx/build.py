"""把 index.js 錄好的模型、骨架、動作組成 FBX。Blender 執行，不用自己跑。
   參數：model.json、貼圖資料夾、輸出的 fbx
   座標：遊戲是 y 向上、正面朝 +z；Blender 是 z 向上、正面朝 -y。單位都是公尺。"""
import bpy, sys, json, base64, os, time
import numpy as np
from mathutils import Matrix, Vector, Quaternion

SRC, TEX, OUT = sys.argv[sys.argv.index('--') + 1:]
un = lambda s, t: np.frombuffer(base64.b64decode(s), dtype=t)
J = json.load(open(SRC, encoding='utf8')); NAME, M, t0 = J['name'], J['model'], time.time()
say = lambda *a: print('>>', f'{time.time() - t0:.0f} 秒', *a, flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.render.fps = 30; scene.unit_settings.system = 'METRIC'
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); CI = C.inverted()
flip = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)

# ---------- 網格：用原本的頂點，貼圖接縫只切在座標上，模型本身不會裂開 ----------
P, N = flip(un(M['pos'], '<f4').reshape(-1, 3)), flip(un(M['nor'], '<f4').reshape(-1, 3))
MAP, UV, I = un(J['map'], '<u4'), un(J['uv'], '<f4').reshape(-1, 2), un(J['idx'], '<u4')
F = MAP[I].reshape(-1, 3); used, inv = np.unique(F, return_inverse=True); inv = inv.reshape(-1, 3)
me = bpy.data.meshes.new(NAME + '_Mesh'); me.from_pydata(P[used].tolist(), [], inv.tolist())
if len(me.polygons) != len(F): raise SystemExit('面數不對')
me.uv_layers.new(name='UVMap').data.foreach_set('uv', UV[I].astype('f4').ravel())
me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.update()
n = N[used]; me.normals_split_custom_set_from_vertices((n / np.linalg.norm(n, axis=1, keepdims=True)).tolist())
ob = bpy.data.objects.new(NAME + '_Mesh', me); scene.collection.objects.link(ob)

# ---------- 材質 ----------
mat = bpy.data.materials.new('M_' + NAME); mat.use_nodes = True; nt = mat.node_tree; bs = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
def image(kind, data):
    im = bpy.data.images.load(os.path.join(TEX, f'{NAME}_{kind}.png')); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; return t
nt.links.new(image('BaseColor', False).outputs['Color'], bs.inputs['Base Color'])
nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(image('Normal', True).outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
nt.links.new(image('Roughness', True).outputs['Color'], bs.inputs['Roughness']); nt.links.new(image('Metallic', True).outputs['Color'], bs.inputs['Metallic'])
me.materials.append(mat)

# ---------- 骨架：骨頭指向下一節。會壓扁、鼓起的骨頭對齊座標軸，不然縮放的方向會歪掉 ----------
B = M['bones']; nb = len(B); head = [Vector((b['pos'][0], -b['pos'][2], b['pos'][1])) for b in B]; kids = [[j for j in range(nb) if B[j]['parent'] == i] for i in range(nb)]
def under(i): return 1 + sum(under(j) for j in kids[i])
T = {k: un(v['data'], '<f4').reshape(v['n'], nb, 10) for k, v in J['tracks'].items()}; ALL = np.concatenate(list(T.values()))
squash = (np.ptp(ALL[:, :, 7:], axis=2) > 1e-4).any(0)
arm = bpy.data.armatures.new(NAME); rig = bpy.data.objects.new(NAME, arm); scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT'); E = []
for i, b in enumerate(B):
    e = arm.edit_bones.new(b['name']); E.append(e); e.head = head[i]
    K = [j for j in kids[i] if (head[j] - head[i]).length > 0.02]; mid = [j for j in K if abs(head[j].x) < 1e-4] if abs(head[i].x) < 1e-4 else K
    if K: d = head[max(mid or K, key=under)] - head[i]
    elif b['parent'] >= 0: q = E[b['parent']]; d = (q.tail - q.head) * 0.5
    else: d = Vector((0, 0, 0.3))
    if i == 0: d = Vector((0, -0.4, 0))                                                    # 根骨頭平放在地上，指向正面
    if d.length < 0.05: d = d.normalized() * 0.05 if d.length > 1e-5 else Vector((0, 0, 0.05))
    if squash[i]: a = max(range(3), key=lambda k: abs(d[k])); d = Vector([d[k] if k == a else 0 for k in range(3)])
    e.tail = head[i] + d; side = Vector((1, 0, 0)) if abs(d.normalized().x) < 0.9 else Vector((0, 0, 1)); e.align_roll(d.cross(side).cross(d) if not squash[i] else side)
    if b['parent'] >= 0: e.parent = E[b['parent']]; e.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
SI, SW = un(M['skin'], '<u2').reshape(-1, 4)[used], un(M['weight'], '<f4').reshape(-1, 4)[used]; SW = SW / SW.sum(1, keepdims=True)
for i, b in enumerate(B):
    w = (SW * (SI == i)).sum(1); g = ob.vertex_groups.new(name=b['name'])
    for v in np.nonzero(w > 1e-4)[0]: g.add([int(v)], float(w[v]), 'REPLACE')
ob.parent = rig; md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = rig
say(f'{len(used)} 頂點、{len(F)} 面、{nb} 根骨頭（{int(squash.sum())} 根會縮放）')

# ---------- 動作：遊戲每根骨頭的位置、旋轉、縮放 → Blender 骨頭相對於靜止姿勢的變化 ----------
R = [arm.bones[b['name']].matrix_local.copy() for b in B]; par = [b['parent'] for b in B]
rel = [(R[par[i]].inverted() @ R[i] if par[i] >= 0 else R[i]).inverted() for i in range(nb)]
# 遊戲裡靜止的骨頭都沒有旋轉：S_i = 靜止位置的平移；姿勢 = C·(世界矩陣)·S⁻¹·C⁻¹·R
pre = [(R[par[i]].inverted() @ C @ Matrix.Translation(B[par[i]]['pos'])) if par[i] >= 0 else C for i in range(nb)]
post = [Matrix.Translation(-Vector(B[i]['pos'])) @ CI @ R[i] for i in range(nb)]
for pb in rig.pose.bones: pb.rotation_mode = 'QUATERNION'
rig.animation_data_create(); worst = 0.0; ctx = {}
for name, X in T.items():
    act = bpy.data.actions.new(name); act.use_fake_user = True; rig.animation_data.action = act; nf = len(X); out = np.empty((nb, 10, nf), 'f4')
    for i in range(nb):
        last = None; A0, A1 = rel[i] @ pre[i], post[i]
        for f in range(nf):
            x = X[f, i]; L = Matrix.LocRotScale(Vector(x[:3].tolist()), Quaternion((float(x[6]), float(x[3]), float(x[4]), float(x[5]))), Vector(x[7:].tolist()))
            m = A0 @ L @ A1; loc, q, s = m.decompose()
            if squash[i]: d = Matrix.LocRotScale(loc, q, s) - m; worst = max(worst, max(abs(v) for r in d for v in r))
            if last and last.dot(q) < 0: q.negate()
            last = q; out[i, :, f] = (*loc, *q, *s)
    fr = np.arange(nf, dtype='f4')
    for i, b in enumerate(B):
        for path, lo, k in (('location', 0, 3), ('rotation_quaternion', 3, 4), ('scale', 7, 3)):
            for c in range(k):
                v = out[i, lo + c]; fc = act.fcurve_ensure_for_datablock(rig, f'pose.bones["{b["name"]}"].{path}', index=c, group_name=b['name'])
                keep = np.arange(nf) if np.ptp(v) > 1e-6 else np.array([0, nf - 1]); fc.keyframe_points.add(len(keep)); co = np.empty(len(keep) * 2, 'f4'); co[0::2] = fr[keep]; co[1::2] = v[keep]
                fc.keyframe_points.foreach_set('co', co); fc.keyframe_points.foreach_set('interpolation', np.ones(len(keep), 'i4')); fc.update()
    act.use_frame_range = True; act.frame_start, act.frame_end = 0, nf - 1; act.use_cyclic = J['tracks'][name]['loop']
say(f'動作 {len(T)} 個，拆解誤差最大 {worst:.1e}')
rig.animation_data.action = bpy.data.actions['stance']; scene.frame_start = 0; scene.frame_end = len(T['stance']) - 1; scene.frame_set(0)
bpy.ops.export_scene.fbx(filepath=OUT, object_types={'ARMATURE', 'MESH'}, apply_scale_options='FBX_SCALE_ALL', axis_forward='-Z', axis_up='Y', add_leaf_bones=False, primary_bone_axis='Y', secondary_bone_axis='X',
    use_mesh_modifiers=False, mesh_smooth_type='OFF', use_tspace=False, bake_anim=True, bake_anim_use_all_bones=True, bake_anim_use_nla_strips=False, bake_anim_use_all_actions=True, bake_anim_force_startend_keying=True, bake_anim_step=1, bake_anim_simplify_factor=0.1,
    path_mode='COPY', embed_textures=True)
say('FBX 寫好')
