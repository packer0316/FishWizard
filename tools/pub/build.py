"""紅心酒館：建模 → 預覽或烘焙。blender -b -P build.py -- <素材資料夾 dl> <輸出資料夾> look 鏡位,… [寬] [取樣] [組,…]
                                        blender -b -P build.py -- <素材資料夾 dl> <輸出資料夾> bake [倍率] [取樣]"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geo; from geo import *; import scene as SC
argv = sys.argv[sys.argv.index('--') + 1:]; DL, OUT, MODE = os.path.abspath(argv[0]), os.path.abspath(argv[1]), argv[2]; os.makedirs(OUT, exist_ok=True); T0 = time.time()
def log(*a): print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; geo.TEX = os.path.join(DL, 'ph', 'tex')
SHOTS = {'eye': ((0, 2.72, .25), (0, 2.77, -4), 34), 'eye24': ((0, 2.72, .25), (0, 2.77, -4), 24), 'face': ((0, 2.77, -1.2), (0, 2.77, -4), 34), 'table': ((.2, 2.75, 1.3), (1.25, 1.55, -.55), 38), 'back': ((.3, 2.5, -3.2), (1.6, 1.9, 4), 48),
 'wide': ((3.6, 3.9, 6.6), (-.5, 1.9, -2.6), 46), 'crane0': ((1.5, 1.95, -.2), (.6, 2.3, -4), 40), 'crane1': ((2.6, 4.1, 5.6), (-.8, 1.7, -2.4), 48), 'bar': ((-.6, 2.6, 2.6), (-5.6, 2.3, -.4), 42), 'door': ((-1.4, 2.2, .4), (1.8, 1.9, 7.6), 44), 'crowd': ((.2, 2.9, -3.1), (-.2, 1.7, 4), 54), 'fire': ((1.2, 2.5, 3.6), (5.8, 1.7, .6), 42), 'bar2': ((-2.6, 2.5, .6), (-6, 2.5, .3), 46), 'm1': ((3.4, 3.0, 1.0), (5.5, 2.75, 1.0), 48), 'm2': ((-3.6, 2.4, -1.4), (-3.4, 3.4, -4.3), 40), 'm3': ((-3.6, 2.6, 0), (-5.6, 2.1, -.3), 44), 'm4': ((3.2, 2.2, -1), (5.4, 1.3, -3.4), 44), 'm5': ((2.9, 2.0, 2.6), (5.9, .5, 1.2), 34), 'right': ((-1.5, 2.6, .8), (5.6, 2.2, -3), 44)}

# ---------------- 建模 → Blender 物件 ----------------
SC.FLAT = MODE == 'bake'; L = SC.build(os.path.join(DL, 'art'), os.path.join(DL, 'ph', 'models')); LAMPS = SC.lights(L)
def tri(p): return sum(len(f) - 2 for f in p['F'])
log('零件', len(G.parts), '三角形', sum(tri(p) for p in G.parts if not p['noexport']))
def uvs(p):
    """貼圖座標：照木紋方向投影，單位換成貼圖的實際大小；圖片類的直接用給的"""
    out = []; g = p['grain']; loc = isinstance(g, tuple); V = g[1] if loc else p['V']; ax = g[2] if loc else g; ox, oy = p['off']
    for i, f in enumerate(p['F']):
        m = p['mat'][i] if isinstance(p['mat'], list) else p['mat']; m = MATS.get(m) if isinstance(m, str) else None; uv = p['uv'][i] if p['uv'] else None
        if uv and g != 'uv': out.append([(a, 1 - b) if False else (a, b) for a, b in uv]); continue
        k = 1 / (m.size if m else 1); gu = m.gu if m else True
        if g == 'uv': ab = [(a, b) for a, b in uv]
        else:
            q = [Vector(V[j]) for j in f]; n = Vector((0, 0, 0))
            for a, b in zip(q, q[1:] + q[:1]): n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
            n.normalize(); a = p['fg'][i] if 'fg' in p else ax if ax is not None else 0; t = Vector((0, 0, 0)); t[a] = 1; t = t - n * t.dot(n)
            if t.length < .3: t = Vector((0, 0, 0)); t[(a + 1) % 3] = 1; t = t - n * t.dot(n)
            if t.length < .1: t = Vector((0, 0, 0)); t[(a + 2) % 3] = 1; t = t - n * t.dot(n)
            t.normalize(); w = n.cross(t); ab = [(v.dot(t), v.dot(w)) for v in q]
        out.append([((a if gu else b) * k + ox, (b if gu else a) * k + oy) for a, b in ab])
    return out
def camof(p):
    if p['cam']: return p['cam']
    c = np.mean(p['V'], 0)
    if p['page'] == 1 and c[1] < .2: return 'floor'                                         # 整片地板要從同一個位置看，不然一格一格反光對不起來
    return 'bar' if c[0] < -4.3 else 'right' if c[0] > 4.4 else 'back' if c[2] > 6.6 else 'ceil' if c[1] > 4.3 else 'eye' if c[2] < .6 else 'mid'
def make(parts, name, page):
    V, F, MI, U, A2, S, SH, slots, L1, own = [], [], [], [], [], [], [], [], [], []; pid = []
    for k, p in enumerate(parts):
        b = len(V); V += [bl(v) for v in p['V']]; uv = uvs(p); art = p.get('art')
        for i, f in enumerate(p['F']):
            m = p['mat'][i] if isinstance(p['mat'], list) else p['mat']; m = make_mat(MATS[m], page) if isinstance(m, str) else make_imported(m, page)
            if m not in slots: slots.append(m)
            F.append([b + j for j in f]); MI.append(slots.index(m)); U += uv[i]; A2 += art[i] if art else [(0, 0)] * len(f); q = p['lit'][i] if p.get('lit') else None; L1 += [(a, b + 90 * k) for a, b in q] if q else [(0, 0)] * len(f); own.append(bool(q)); SH.append(p['smooth']); pid.append(p['id'])
        q = p['sway']; S += [((5.26 - v[1]) if q else 0, float(q[2]) if q else 0) for v in p['V']]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F)
    for m in slots: me.materials.append(m)
    me.polygons.foreach_set('material_index', MI); me.polygons.foreach_set('use_smooth', SH); lit = me.uv_layers.new(name='lit')
    for n, d in (('src', U), ('art', A2)): l = me.uv_layers.new(name=n); l.data.foreach_set('uv', np.array(d, 'f').ravel())
    a = me.attributes.new('sway', 'FLOAT2', 'POINT'); a.data.foreach_set('vector', np.array(S, 'f').ravel()); a = me.attributes.new('pid', 'INT', 'FACE'); a.data.foreach_set('value', pid)
    me.set_sharp_from_angle(angle=math.radians(58)); me.polygons.foreach_set('use_smooth', SH); me.update(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); lit.data.foreach_set('uv', np.array(L1, 'f').ravel()); a = me.attributes.new('own', 'BOOLEAN', 'FACE'); a.data.foreach_set('value', own); me.uv_layers.active = me.uv_layers['lit']; me.uv_layers['src'].active_render = True
    return o
for i, p in enumerate(G.parts): p['id'] = i; p['camk'] = camof(p)
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 15; cy.use_denoising = False; cy.max_bounces = 6; cy.diffuse_bounces = 4; cy.glossy_bounces = 3; cy.transmission_bounces = 2; cy.sample_clamp_indirect = 4; cy.sample_clamp_direct = 0; cy.caustics_reflective = False; cy.caustics_refractive = False; cy.use_light_tree = True; cy.blur_glossy = .5
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .42, .38, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .0
camd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', camd); sc.collection.objects.link(cam); sc.camera = cam; camd.clip_start = .05; camd.sensor_fit = 'VERTICAL'
def isglow(p): return isinstance(p['mat'], str) and (p['mat'][:2] == 'e_' or p['mat'] == 'ember')
def glow(o, g):
    if g: o.visible_shadow = False; o.visible_diffuse = False            # 燈罩不擋自己的燈，也不要多算一次光
    return o
def aim(p, q, f): cam.location = bl(p); cam.rotation_euler = (Vector(bl(q)) - Vector(bl(p))).to_track_quat('-Z', 'Y').to_euler(); camd.angle_y = math.radians(f); bpy.context.view_layer.update()
def group(gs):
    """只開這幾組燈"""
    for o in LAMPS: o.hide_render = o['g'] not in gs
    for s, n, v in EMITS: s.default_value = v if SC.EMIT_GROUP.get(n, 'rest') in gs else 0
def tone(c):
    I = np.array([[.59719, .35458, .04823], [.07600, .90834, .01566], [.02840, .13383, .83777]]); O = np.array([[1.60475, -.53108, -.07367], [-.10208, 1.10813, -.00605], [-.00327, -.07276, 1.07602]])
    x = (c * 1.65) @ I.T; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081); x = np.clip(x @ O.T, 0, 1); return np.where(x < .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
def save(name, a, w, h, png=True):
    i = bpy.data.images.new(name, w, h, alpha=False); i.pixels.foreach_set(np.concatenate([a, np.ones((w * h, 1))], 1).astype('f').ravel()); i.filepath_raw = os.path.join(OUT, name); i.file_format = 'PNG' if png else 'JPEG'; i.save(); bpy.data.images.remove(i)

if MODE == 'look':
    pages = {}
    for p in G.parts: pages.setdefault((p['page'], isglow(p)), []).append(p)
    for (k, g), ps in pages.items(): glow(make(ps, f'pub{k}', k), g)
    W = int(argv[4]) if len(argv) > 4 else 960; H = W * 9 // 16; cy.samples = int(argv[5]) if len(argv) > 5 else 40; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'; sc.view_settings.view_transform = 'Raw'
    gs = argv[6].split('+') if len(argv) > 6 else ['fire', 'bar', 'rest', 'neon']; k = {'neon': .35} if len(argv) <= 6 else {}
    group(gs)
    for o in LAMPS: o.data.energy *= k.get(o['g'], 1)
    for n in (SHOTS if argv[3] == 'all' else argv[3].split(',')):
        aim(*SHOTS[n]); f = os.path.join(OUT, n + '.exr'); sc.render.filepath = f; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(f); a = np.empty(W * H * 4, 'f'); i.pixels.foreach_get(a); bpy.data.images.remove(i); save(n + '.png', tone(a.reshape(-1, 4)[:, :3].astype('d')), W, H); log('預覽', n)
else:
    import bake; bake.run(globals())
