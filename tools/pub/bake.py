"""烘焙：看不到的面刪掉 → 照鏡位分配貼圖密度 → 四組燈各烘一次 → 去噪 → 合成 → 寫出原始資料（pack.js 再包成 GLB）"""
import bpy, bmesh, math, os, json, ctypes
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
PAGES = [(2048, 2048), (1024, 768)]
GROUPS = ['fire', 'bar', 'rest', 'neon']; NEON0 = .20         # 平常（hush = 0）霓虹只開兩成
RANGE = 4.0
# 每一區的反光從哪個位置看（反光跟著視角跑，烘死的時候要挑一個最常看的位置）
CAMS = {'eye': (0, 2.72, .25), 'mid': (2.2, 3.2, 4.2), 'bar': (-.4, 2.7, 1.6), 'right': (.6, 2.7, 1.6), 'back': (.3, 2.7, -2.6), 'ceil': (2.0, 3.0, 4.6), 'floor': (1.4, 3.2, 4.4)}

def views(g):
    """會看到東西的鏡位，權重 = 重要程度"""
    S = g['SHOTS']; V = [(S[k][0], S[k][1], S[k][2], w) for k, w in (('eye24', .62), ('eye', .8), ('face', .45), ('table', .8), ('back', .8), ('wide', 1), ('crane0', .8), ('crane1', 1), ('bar', 1), ('door', .8), ('crowd', .8), ('fire', .9), ('m4', .6), ('right', .8))]
    return V
def oidn():
    d = os.path.join(os.path.dirname(bpy.app.binary_path), 'blender.shared'); os.add_dll_directory(d); L = ctypes.CDLL(os.path.join(d, 'OpenImageDenoise.dll')); P = ctypes.c_void_p; Z = ctypes.c_size_t
    for n, r, a in (('oidnNewDevice', P, [ctypes.c_int]), ('oidnCommitDevice', None, [P]), ('oidnNewFilter', P, [P, ctypes.c_char_p]), ('oidnSetSharedFilterImage', None, [P, ctypes.c_char_p, P, ctypes.c_int, Z, Z, Z, Z, Z]), ('oidnSetFilterBool', None, [P, ctypes.c_char_p, ctypes.c_bool]), ('oidnCommitFilter', None, [P]), ('oidnExecuteFilter', None, [P]), ('oidnGetDeviceError', ctypes.c_int, [P, ctypes.POINTER(ctypes.c_char_p)]), ('oidnReleaseFilter', None, [P])): f = getattr(L, n); f.restype = r; f.argtypes = a
    dev = L.oidnNewDevice(1); L.oidnCommitDevice(dev)
    def run(c, alb=None, nor=None, hdr=True):
        h, w = c.shape[:2]; c = np.ascontiguousarray(c, 'f'); o = np.empty_like(c); keep = [c, o]; f = L.oidnNewFilter(dev, b'RT')
        for n, a in ((b'color', c), (b'albedo', alb), (b'normal', nor), (b'output', o)):
            if a is None: continue
            a = a if a is o or a is c else np.ascontiguousarray(a, 'f'); keep.append(a); L.oidnSetSharedFilterImage(f, n, a.ctypes.data, 3, w, h, 0, 0, 0)
        L.oidnSetFilterBool(f, b'hdr', hdr); L.oidnCommitFilter(f); L.oidnExecuteFilter(f); m = ctypes.c_char_p(); e = L.oidnGetDeviceError(dev, ctypes.byref(m))
        if e: raise RuntimeError(m.value)
        L.oidnReleaseFilter(f); return o
    return run
def fill(a, m, n=24):
    """把貼圖島往外長 n 圈，邊緣取樣才不會吃到黑；剩下的空白填最近的平均色"""
    a = a.copy(); m = m.copy(); h, w = m.shape
    for _ in range(n):
        s = np.zeros_like(a); c = np.zeros((h, w), 'f')
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            mm = np.roll(m, (dy, dx), (0, 1)); s += np.roll(a, (dy, dx), (0, 1)) * mm[..., None]; c += mm
        q = (~m) & (c > 0); a[q] = s[q] / c[q][:, None]; m |= q
        if m.all(): break
    return a, m

def run(g):
    argv, G, make, glow, isglow, log, group, sc, OUT, tone, save, cam, aim = (g[k] for k in ('argv', 'G', 'make', 'glow', 'isglow', 'log', 'group', 'sc', 'OUT', 'tone', 'save', 'cam', 'aim'))
    K = float(argv[3]) if len(argv) > 3 else 1; SPP = int(argv[4]) if len(argv) > 4 else 128; pages = [(int(w * K), int(h * K)) for w, h in PAGES]; bl = g['bl']
    for i, (w, h) in enumerate(pages): im = bpy.data.images.new(f'page{i}', w, h, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    # ---- 哪些面看得到 ----
    tris, own = [], []; V = []
    for pi, p in enumerate(G.parts):
        b = len(V); V += [Vector(v) for v in p['V']]
        for fi, f in enumerate(p['F']):
            for j in range(1, len(f) - 1): tris.append((b + f[0], b + f[j], b + f[j + 1])); own.append((pi, fi))
    tree = BVHTree.FromPolygons(V, tris); R = np.random.RandomState(3); VW = views(g); eyes = [Vector(v[0]) for v in VW]
    tries = [Vector((x, y, z)) for x in (-3.4, -2.2, -1, .2, 1.4, 2.6, 3.8) for z in (-3.3, -2.2, -1, .4, 1.8, 3.6, 5.4, 7) for y in (.95, 1.5, 2.2, 3.0, 3.9, 4.5)]; R.shuffle(tries); eyes += tries[:210]
    seen = [np.zeros(len(p['F']), bool) for p in G.parts]; dens = [np.zeros(len(p['F'])) for p in G.parts]
    for t, (pi, fi) in zip(tris, own):
        if G.parts[pi]['noexport']: continue
        a, b, c = (V[i] for i in t); n = (b - a).cross(c - a); L = n.length
        if L < 1e-9: continue
        n /= L; pts = [(a + b + c) / 3, a * .8 + b * .1 + c * .1, a * .1 + b * .8 + c * .1, a * .1 + b * .1 + c * .8]; best = 0
        if L > .16:                                  # 大片的面多取幾點：只從縫裡露出一小塊的也不能刪
            for _ in range(min(70, int(L / .03))): x, y = R.rand(2); x, y = (1 - x, 1 - y) if x + y > 1 else (x, y); pts.append(a + (b - a) * x + (c - a) * y)
        for k, e in enumerate(eyes):
            if k >= len(VW) and seen[pi][fi]: break
            for q in pts:
                d = e - q; l = d.length
                if G.parts[pi]['two'] and d.dot(n) < 0: n = -n
                if d.dot(n) <= 1e-4 * l: continue
                h = tree.ray_cast(q + n * .003, d / l, l - .01)
                if h[0] is None:
                    seen[pi][fi] = True
                    if k < len(VW): v = VW[k]; best = max(best, v[3] * 540 / math.tan(math.radians(v[2] / 2)) / l * (.3 + .7 * d.dot(n) / l))
                    break
        dens[pi][fi] = max(dens[pi][fi], best)
    tot = sum((len(f) - 2) for p in G.parts if not p['noexport'] for f in p['F']); vis = sum(len(f) - 2 for p, s in zip(G.parts, seen) for f, q in zip(p['F'], s) if q); log('看得到的三角形', vis, '/', tot)
    # ---- 建物件：看得到的（要烘、要輸出）與看不到的（只擋光） ----
    show, hide = {}, []
    for p, s, d in zip(G.parts, seen, dens):
        def sub(k):
            q = dict(p); ix = [i for i in range(len(p['F'])) if k[i]]; q['F'] = [p['F'][i] for i in ix]
            for n in ('uv', 'art', 'fg', 'lit'):
                if p.get(n): q[n] = [p[n][i] for i in ix]
            if isinstance(p['mat'], list): q['mat'] = [p['mat'][i] for i in ix]
            if isinstance(p['grain'], tuple): q['grain'] = p['grain']
            q['dens'] = [float(d[i]) for i in ix]; return q
        if s.any(): show.setdefault((p['page'], p['camk'], isglow(p)), []).append(sub(s))
        if (~s).any(): hide.append(sub(~s))
    O = []
    for (pg, ck, gl), ps in show.items(): o = make(ps, f'show{pg}{ck}{int(gl)}', pg); glow(o, gl); o['page'], o['cam'], o['glow'] = pg, ck, gl; o['parts'] = 0; O.append((o, ps))
    for gl in (False, True):
        ps = [p for p in hide if isglow(p) == gl]
        if ps: glow(make(ps, f'hide{int(gl)}', 0), gl)
    log('物件', len(O))
    # ---- 展開：先自動攤平，再把每一島縮放到鏡位需要的密度，最後一起排進一張 ----
    for o, ps in O:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; me = o.data; own = np.empty(len(me.polygons), bool); me.attributes['own'].data.foreach_get('value', own); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT'); me.polygons.foreach_set('select', ~own); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.0, area_weight=0, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
        me = o.data; D = [d * p['dense'] for p in ps for d in p['dens']]; uv = me.uv_layers['lit'].data; n = len(uv); U = np.empty(n * 2, 'f'); uv.foreach_get('uv', U); U = U.reshape(-1, 2); par = list(range(len(me.polygons)))
        def find(i):
            while par[i] != i: par[i] = par[par[i]]; i = par[i]
            return i
        key = {}
        for f in me.polygons:
            for l in f.loop_indices:
                k = (me.loops[l].vertex_index, round(float(U[l, 0]), 4), round(float(U[l, 1]), 4), bool(own[f.index])); r = key.setdefault(k, f.index)
                if r != f.index: par[find(f.index)] = find(r)
        isl = {}
        for f in me.polygons: isl.setdefault(find(f.index), []).append(f.index)
        for fs in isl.values():
            ls = [l for i in fs for l in me.polygons[i].loop_indices]; a3 = sum(me.polygons[i].area for i in fs); q = U[ls]; a2 = 0
            for i in fs: w = U[list(me.polygons[i].loop_indices)]; x, y = w[:, 0], w[:, 1]; a2 += abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2
            d = max(D[i] for i in fs); d = min(max(d, 26), 230); s = d / 2048 * math.sqrt(a3 / a2) if a2 > 1e-14 else 0; c = q.mean(0)
            e = (q.max(0) - q.min(0)) * s * 2048                                               # 太小的島至少 3 個像素寬
            if s and max(e) < 3: s *= 3 / max(e)
            if s and max(e) > 1000: s *= 1000 / max(e)
            U[ls] = (q - c) * s
        uv.foreach_set('uv', U.ravel())
    for pg in range(len(pages)):
        bpy.ops.object.select_all(action='DESELECT'); L = [o for o, _ in O if o['page'] == pg]
        for o in L: o.select_set(True)
        bpy.context.view_layer.objects.active = L[0]; W, H = pages[pg]; asp = W / H
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='AXIS_ALIGNED', scale=True, margin_method='FRACTION', margin=(2.4, 4.5)[pg] / W, shape_method='CONVEX'); bpy.ops.object.mode_set(mode='OBJECT')
        px = 0; a3 = 0
        for o in L:
            U = np.empty(len(o.data.loops) * 2, 'f'); o.data.uv_layers['lit'].data.foreach_get('uv', U); U = U.reshape(-1, 2)
            for f in o.data.polygons: w = U[list(f.loop_indices)]; x, y = w[:, 0], w[:, 1]; px += abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2; a3 += f.area
        log('第', pg, '頁 用了', round(px * 100), '%', '平均每單位', round(math.sqrt(px * W * H / a3)), '像素')
    # ---- 烘 ----
    BK = sc.render.bake; BK.margin = 0; BK.use_clear = False; BK.target = 'IMAGE_TEXTURES'; cy = sc.cycles; cy.use_denoising = False; cy.use_adaptive_sampling = False
    def bake(kind, spp, **k):
        cy.samples = spp
        for i, (w, h) in enumerate(pages): bpy.data.images[f'page{i}'].pixels.foreach_set(np.zeros(w * h * 4, 'f'))
        for ck in CAMS:
            L = [o for o, _ in O if o['cam'] == ck]
            if not L: continue
            aim(CAMS[ck], (CAMS[ck][0], CAMS[ck][1], CAMS[ck][2] - 1), 40); bpy.ops.object.select_all(action='DESELECT')
            for o in L: o.select_set(True)
            bpy.context.view_layer.objects.active = L[0]; BK.view_from = 'ACTIVE_CAMERA'; bpy.ops.object.bake(type=kind, margin=0, use_clear=False, **k)
        r = []
        for i, (w, h) in enumerate(pages): a = np.empty(w * h * 4, 'f'); bpy.data.images[f'page{i}'].pixels.foreach_get(a); r.append(a.reshape(h, w, 4))
        log('烘好', kind, k.get('pass_filter', '')); return r
    group(GROUPS); N = bake('NORMAL', 4, normal_space='OBJECT'); mask = [a[..., :3].sum(-1) > 1e-5 for a in N]; A = bake('DIFFUSE', 24, pass_filter={'COLOR'}); B = bake('GLOSSY', 24, pass_filter={'COLOR'}); Q = {}
    dn = oidn(); alb, nor = [], []
    for i in range(len(pages)):
        n, _ = fill(N[i][..., :3] * 2 - 1, mask[i]); a, _ = fill(np.clip(A[i][..., :3] + B[i][..., :3], 0, 1), mask[i]); alb.append(dn(a, hdr=False)); nor.append(n)
    for gr in GROUPS:
        group([gr]); C = bake('COMBINED', SPP); Q[gr] = []
        for i in range(len(pages)): c, _ = fill(np.maximum(C[i][..., :3], 0), mask[i]); Q[gr].append(np.maximum(dn(c, alb[i], nor[i]), 0))
        log('去噪', gr)
    np.savez(os.path.join(OUT, 'raw.npz'), **{f'{k}{i}': Q[k][i].astype('f2') for k in Q for i in range(len(pages))}, **{f'mask{i}': mask[i] for i in range(len(pages))})
    # 地板的木紋另外用一張會重複的圖（清楚又省），這裡記下每一塊地板在貼圖上的位置，compose.py 把木紋除掉、只留光
    wood = []
    for o, ps in O:
        if o['page'] != 1: continue
        me = o.data; nm = [m.name.split('.')[0] for m in me.materials]
        for f in me.polygons:
            if nm[f.material_index] == 'floor': wood.append([[*me.uv_layers['lit'].data[l].uv, me.vertices[me.loops[l].vertex_index].co.x, -me.vertices[me.loops[l].vertex_index].co.y] for l in f.loop_indices])
    json.dump({'quads': wood, 'tile': os.path.join(g['geo'].TEX, 'old_wooden_floor_02', 'diff.jpg'), 'size': g['MATS']['floor'].size}, open(os.path.join(OUT, 'wood.json'), 'w'))
    b = g['SC'].BRICK; info_brick = {'dir': os.path.join(g['geo'].TEX, 'brick_wall_10'), 'size': b[0], 'tint': b[1]}
    # ---- 幾何 ----
    M = {}
    for o, ps in O:
        me = o.data; me.calc_loop_triangles(); nl = len(me.loops); U = np.empty(nl * 2, 'f'); me.uv_layers['lit'].data.foreach_get('uv', U); vi = np.empty(nl, 'i'); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); sw = np.empty(len(me.vertices) * 2, 'f'); me.attributes['sway'].data.foreach_get('vector', sw); T = np.empty(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('loops', T)
        P = np.stack([co[vi, 0], co[vi, 2], -co[vi, 1]], 1); name = 'PubSolid' if o['page'] == 0 else None
        E = np.concatenate([P, U.reshape(-1, 2), sw.reshape(-1, 2)[vi]], 1)
        if name:
            nm = [m.name.split('.')[0] == 'brick' for m in me.materials]; br = np.repeat(np.array([nm[t.material_index] for t in me.loop_triangles]), 3)
            for n, k in ((name, ~br), ('PubBrick', br)):
                if k.any(): M.setdefault(n, []).append(E[T][k])
        else:
            nm = [m.name.split('.')[0] == 'floor' for m in me.materials]; mi = np.array([nm[t.material_index] for t in me.loop_triangles]); E[:, 5] = 0; E[T.reshape(-1, 3)[mi].ravel(), 5] = 2; y = P[T].reshape(-1, 3, 3)[:, :, 1].max(1); fl = np.repeat(y < .2, 3); M.setdefault('PubFloor', []).append(E[T][fl]); M.setdefault('PubCeil', []).append(E[T][~fl])
    info = {'pages': pages, 'groups': GROUPS, 'neon0': NEON0, 'range': RANGE, 'brick': info_brick, 'mesh': {}}
    for n, L in M.items():
        E = np.concatenate(L).astype('f'); u, ix = np.unique(E, axis=0, return_inverse=True); u.astype('<f4').tofile(os.path.join(OUT, n + '.v.bin')); ix.astype('<u4').tofile(os.path.join(OUT, n + '.i.bin')); info['mesh'][n] = {'verts': len(u), 'tris': len(ix) // 3}
    json.dump(info, open(os.path.join(OUT, 'bake.json'), 'w'), indent=1); log(info['mesh'], '總面數', sum(m['tris'] for m in info['mesh'].values()))
    import compose; compose.run(OUT)
