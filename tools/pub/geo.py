"""建模工具與材質。座標一律用遊戲的（x 右、y 上、z 朝玩家），1 公尺 = 1.6 單位；丟進 Blender 時才換成 (x, -z, y)。"""
import bpy, math, os, random
import numpy as np
from mathutils import Vector, Matrix

TAU = math.pi * 2
R = random.Random(11)
def rr(a, b): return a + (b - a) * R.random()
def bl(p): return (p[0], -p[2], p[1])

class Geo:
    """一個一個零件收集起來，最後依（貼圖頁, 反光視角）合成幾個物件"""
    def __init__(s): s.parts = []
    def add(s, V, F, mat, uv=None, grain=None, smooth=False, page=0, cam=None, tag='', noexport=False, dense=1.0, sway=None, two=False):
        V = [tuple(map(float, p)) for p in V]; F = [tuple(f) for f in F]
        s.parts.append(dict(V=V, F=F, mat=mat, uv=uv, grain=grain, smooth=smooth, page=page, cam=cam, tag=tag, noexport=noexport, dense=dense, sway=sway, two=two, off=(rr(0, 9), rr(0, 9))))
        return s.parts[-1]
G = Geo()

# ---------------- 形體 ----------------
def rot(V, yaw=0, pitch=0, roll=0, at=(0, 0, 0), k=1):
    m = Matrix.Rotation(yaw, 3, 'Y') @ Matrix.Rotation(pitch, 3, 'X') @ Matrix.Rotation(roll, 3, 'Z')
    return [tuple(m @ (Vector(p) * k) + Vector(at)) for p in V]
def box(c, s, mat, bev=0, skip='', yaw=0, pitch=0, roll=0, grain=None, **k):
    """bev = 倒角；skip = 不要的面（'-x+x-y+y-z+z' 裡的幾個）"""
    x, y, z = s[0] / 2, s[1] / 2, s[2] / 2
    if grain is None: grain = int(np.argmax(s))
    if bev < .0215:                                  # 小倒角不做幾何，交給材質的 Bevel 節點
        V = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        Q = {'-x': (0, 1, 3, 2), '+x': (4, 6, 7, 5), '-y': (0, 4, 5, 1), '+y': (2, 3, 7, 6), '-z': (0, 2, 6, 4), '+z': (1, 5, 7, 3)}
        F = [q for n, q in Q.items() if n not in skip]
    else:
        b = min(bev, x * .9, y * .9, z * .9); V = []; ix = {}; F = []
        def pt(sx, sy, sz, ax):
            key = (sx, sy, sz, ax)
            if key not in ix:
                p = [sx * (x - b), sy * (y - b), sz * (z - b)]; p[ax] = (sx * x, sy * y, sz * z)[ax]; ix[key] = len(V); V.append(tuple(p))
            return ix[key]
        S = (-1, 1)
        for ax, n in enumerate('xyz'):
            for sg in S:
                nm = ('+' if sg > 0 else '-') + n
                if nm in skip: continue
                o = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
                if sg < 0: o.reverse()
                a, c2 = [(1, 2), (2, 0), (0, 1)][ax]; q = []
                for u, v in o:
                    t = [0, 0, 0]; t[ax] = sg; t[a] = u; t[c2] = v; q.append(pt(*t, ax))
                F.append(tuple(q))
        for a, c2, ax in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
            for sa in S:
                for sc in S:
                    na, nc = ('+' if sa > 0 else '-') + 'xyz'[a], ('+' if sc > 0 else '-') + 'xyz'[c2]
                    if na in skip or nc in skip: continue
                    def m(u, w):
                        t = [0, 0, 0]; t[a] = sa; t[c2] = sc; t[ax] = u; return pt(*t, w)
                    q = [m(-1, a), m(-1, c2), m(1, c2), m(1, a)]
                    if sa * sc < 0: q.reverse()
                    F.append(tuple(reversed(q)) if False else tuple(q))
        for sx in S:
            for sy in S:
                for sz in S:
                    if any((('+' if v > 0 else '-') + n) in skip for v, n in ((sx, 'x'), (sy, 'y'), (sz, 'z'))): continue
                    q = [pt(sx, sy, sz, 0), pt(sx, sy, sz, 1), pt(sx, sy, sz, 2)]
                    if sx * sy * sz < 0: q.reverse()
                    F.append(tuple(q))
        F = orient(V, F, (0, 0, 0))
    return G.add(rot(V, yaw, pitch, roll, c), F, mat, grain=grain if not (yaw or pitch or roll) else ('local', V, grain), **k)
def orient(V, F, c):
    o = []; c = Vector(c)
    for f in F:
        a, b, d = (Vector(V[i]) for i in f[:3]); m = sum((Vector(V[i]) for i in f), Vector()) / len(f)
        o.append(f if (b - a).cross(d - a).dot(m - c) > 0 else tuple(reversed(f)))
    return o
def quad(a, b, c, d, mat, uv=((0, 0), (1, 0), (1, 1), (0, 1)), **k): return G.add([a, b, c, d], [(0, 1, 2, 3)], mat, uv=[uv], **k)
def grid(o, u, v, nu, nv, mat, **k):
    """平面切成小塊，每塊各自一個貼圖島，密度才能照遠近分配。o 起點、u v 兩個邊向量，正面 = u × v"""
    o, u, v = Vector(o), Vector(u), Vector(v)
    for i in range(nu):
        for j in range(nv):
            q = [o + u * ((i + a) / nu) + v * ((j + b) / nv) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]
            p = G.add(q, [(0, 1, 2, 3)], mat, **k); p['off'] = (0, 0)
def lathe(c, prof, n, mat, yaw=0, axis='y', cap=(0, 0), smooth=True, pitch=0, roll=0, a0=0, a1=TAU, uvk=None, artk=0, **k):
    """prof = [(半徑, 高度)…] 由下往上；cap = 下、上要不要封口"""
    V, F, full = [], [], abs(a1 - a0 - TAU) < 1e-6; m = n if full else n + 1
    for r, h in prof:
        for i in range(m):
            a = a0 + (a1 - a0) * i / n; V.append((r * math.cos(a), h, r * math.sin(a)))
    for j in range(len(prof) - 1):
        for i in range(n):
            a, b = j * m + i, j * m + (i + 1) % m; q = (a, a + m, b + m, b)
            F.append(q)
    if cap[0]: F.append(tuple(range(m)))
    if cap[1]: F.append(tuple(reversed([(len(prof) - 1) * m + i for i in range(m)])))
    uv = None
    if uvk:
        uv = []
        for f in F:
            if len(f) == 4 and f[1] - f[0] == m or len(f) == 4 and f[0] // m != f[1] // m:
                i = f[0] % m; j = f[0] // m; uv.append([(uvk[0] * i / n, prof[j][1] * uvk[1]), (uvk[0] * i / n, prof[j + 1][1] * uvk[1]), (uvk[0] * (i + 1) / n, prof[j + 1][1] * uvk[1]), (uvk[0] * (i + 1) / n, prof[j][1] * uvk[1])])
            else: uv.append([(V[q][0] * uvk[1], V[q][2] * uvk[1]) for q in f])
    if axis == 'x': V = [(p[1], -p[0], p[2]) for p in V]
    if axis == 'z': V = [(p[0], -p[2], p[1]) for p in V]
    p = G.add(rot(V, yaw, pitch, roll, c), F, mat, uv=uv, smooth=smooth, grain=('local', V, 1 if axis == 'y' else 'xyz'.index(axis)), **k)
    ln = [0]                                         # 烘焙用的展開：一整圈攤成一條，不要碎成好幾片
    for q, t in zip(prof, prof[1:]): ln.append(ln[-1] + max(1e-4, math.dist(q, t)))
    cr = (a1 - a0) / n; av = [max(.3 * max(q[0] for q in prof), q[0]) for q in prof]; mid = n / 2
    p['lit'] = [[((i - mid) * cr * av[j], ln[j]), ((i - mid) * cr * av[j + 1], ln[j + 1]), ((i + 1 - mid) * cr * av[j + 1], ln[j + 1]), ((i + 1 - mid) * cr * av[j], ln[j])] for j in range(len(prof) - 1) for i in range(n)] + [None] * (cap[0] + cap[1])
    if artk:                                         # 繞一圈幾格、從下到上 0～1：木桶的桶板與鐵箍是材質畫的
        h0, h1 = prof[0][1], prof[-1][1]; t = lambda j: (prof[j][1] - h0) / (h1 - h0); p['art'] = [[(artk * i / n, t(j)), (artk * i / n, t(j + 1)), (artk * (i + 1) / n, t(j + 1)), (artk * (i + 1) / n, t(j))] for j in range(len(prof) - 1) for i in range(n)] + [[(0, .5)] * m] * (cap[0] + cap[1])
    return p
def frame_of(P):
    P = [Vector(p) for p in P]; T = []
    for i in range(len(P)): T.append((P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized())
    up = Vector((0, 1, 0)) if abs(T[0].y) < .9 else Vector((1, 0, 0)); N = []
    for t in T: up = (up - t * up.dot(t)).normalized(); N.append(up.copy())
    return P, T, N
def tube(P, r, n, mat, cap=False, **k):
    P, T, N = frame_of(P); V, F = [], []; rad = r if isinstance(r, (list, tuple)) else [r] * len(P)
    for p, t, u, q in zip(P, T, N, rad):
        w = t.cross(u)
        for i in range(n): a = TAU * i / n; V.append(tuple(p + u * (q * math.cos(a)) + w * (q * math.sin(a))))
    for j in range(len(P) - 1):
        for i in range(n): a, b = j * n + i, j * n + (i + 1) % n; F.append((a, b, b + n, a + n))
    if cap: F.append(tuple(reversed(range(n)))); F.append(tuple(range((len(P) - 1) * n, len(P) * n)))
    p = G.add(V, F, mat, smooth=k.pop('smooth', True), **k); ln = [0]; w = TAU * max(rad) / n
    for a, b in zip(P, P[1:]): ln.append(ln[-1] + (b - a).length)
    p['lit'] = [[(i * w, ln[j]), ((i + 1) * w, ln[j]), ((i + 1) * w, ln[j + 1]), (i * w, ln[j + 1])] for j in range(len(P) - 1) for i in range(n)] + [None] * (2 * cap); return p
def sweep(prof, path, mat, closed=False, smooth=False, **k):
    """斷面（往外幾、往上幾）沿著水平路徑走；路徑 = [(x, z)…]，外側 = 前進方向的右手邊。斷面由下往上繞外側"""
    n = len(path); V, F = [], []; m = len(prof); L = [0]
    for i in range(n):
        a = Vector(path[i]) - Vector(path[i - 1]) if i else None; b = Vector(path[i + 1]) - Vector(path[i]) if i < n - 1 else None
        if a: L.append(L[-1] + a.length)
        t0 = (a or b).normalized(); t1 = (b or a).normalized(); n0 = Vector((-t0.y, t0.x)); n1 = Vector((-t1.y, t1.x)); h = (n0 + n1).normalized(); h = h / max(.3, h.dot(n0))
        for o, y in prof: V.append((path[i][0] + h.x * o, y, path[i][1] + h.y * o))
    s = [0]
    for i in range(1, m): s.append(s[-1] + math.dist(prof[i], prof[i - 1]))
    uv = []
    for i in range(n - 1):
        for j in range(m - 1): a = i * m + j; F.append((a, a + m, a + m + 1, a + 1)); uv.append([(L[i], s[j]), (L[i + 1], s[j]), (L[i + 1], s[j + 1]), (L[i], s[j + 1])])
    p = G.add(V, F, mat, uv=uv, smooth=smooth, grain='uv', **k); p['lit'] = [[(a + 50 * (q // (m - 1)), b) for a, b in t] for q, t in enumerate(uv)]; return p

# ---------------- 材質 ----------------
MATS = {}
EMITS = []                                            # (節點輸入, 材質名, 強度)：烘某一組燈時，別組的發光要關掉
class M:
    """金屬、木頭、石頭…：貼圖 × 色調，再加一層縫隙裡的髒"""
    def __init__(s, name, tex=None, size=1.0, gu=True, col=(1, 1, 1), tint=(1, 1, 1), sat=1, val=1, rough=None, rk=1, ra=0, bump=1, metal=0, spec=.5, coat=0, emit=0, dirt=.45, dd=.12, vary=.25, bev=.006, img=None, mask=None, wear=None, trans=0, coatr=.12, glow=0, rim=None):
        s.__dict__.update(locals()); MATS[name] = s; s.bl = {}
TEX = ''
def img(path, data=False):
    i = bpy.data.images.load(path, check_existing=True)
    if data: i.colorspace_settings.name = 'Non-Color'
    return i
def make_mat(s, page):
    if page in s.bl: return s.bl[page]
    m = bpy.data.materials.new(f'{s.name}.{page}'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear()
    def nd(t, **k):
        n = N.new(t)
        for a, b in k.items(): setattr(n, a, b)
        return n
    out = nd('ShaderNodeOutputMaterial'); bake = nd('ShaderNodeTexImage', name='BAKE'); bake.image = bpy.data.images.get(f'page{page}'); N.active = bake
    if s.emit:
        e = nd('ShaderNodeEmission'); e.inputs[1].default_value = s.emit; EMITS.append((e.inputs[1], s.name, s.emit))
        if s.img: t = nd('ShaderNodeTexImage', image=img(s.img)); mx = nd('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mx.inputs[0].default_value = 1; L.new(t.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = (*s.col, 1); L.new(mx.outputs[2], e.inputs[0])
        else: e.inputs[0].default_value = (*s.col, 1)
        if s.name == 'ember':                        # 餘燼：黑炭中間透出紅光，不是一整片亮
            n = nd('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 11; n.inputs['Detail'].default_value = 5; g = nd('ShaderNodeNewGeometry'); L.new(g.outputs['Position'], n.inputs['Vector']); q = nd('ShaderNodeMapRange'); q.inputs['From Min'].default_value = .46; q.inputs['From Max'].default_value = .72; L.new(n.outputs[0], q.inputs[0]); mx = nd('ShaderNodeMix', data_type='RGBA'); v = nd('ShaderNodeVectorMath', operation='DISTANCE'); v.inputs[1].default_value = bl((5.95, .15, 1)); L.new(g.outputs['Position'], v.inputs[0]); fo = nd('ShaderNodeMapRange'); fo.inputs['From Min'].default_value = .14; fo.inputs['From Max'].default_value = .37; fo.inputs['To Min'].default_value = 1; fo.inputs['To Max'].default_value = 0; L.new(v.outputs['Value'], fo.inputs[0]); q2 = nd('ShaderNodeMath', operation='MULTIPLY'); L.new(q.outputs[0], q2.inputs[0]); L.new(fo.outputs[0], q2.inputs[1]); L.new(q2.outputs[0], mx.inputs[0]); mx.inputs[6].default_value = (.012, .003, .001, 1); mx.inputs[7].default_value = (*s.col, 1); L.new(mx.outputs[2], e.inputs[0])
        if s.rim:                                    # 燈罩：正對的地方亮（看得到裡面的燈泡），邊緣厚玻璃、顏色深
            lw = nd('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .5; cr = nd('ShaderNodeValToRGB'); L.new(lw.outputs['Facing'], cr.inputs[0]); el = cr.color_ramp.elements; el[0].position = 0; el[0].color = (1, .46, .12, 1); el[1].position = 1; el[1].color = (*s.rim, 1); m1 = el.new(.30); m1.color = (*s.col, 1); L.new(cr.outputs[0], e.inputs[0])
        L.new(e.outputs[0], out.inputs[0]); s.bl[page] = m; return m
    b = nd('ShaderNodeBsdfPrincipled'); L.new(b.outputs[0], out.inputs[0]); geo = nd('ShaderNodeNewGeometry')
    b.inputs['Metallic'].default_value = s.metal; b.inputs['Specular IOR Level'].default_value = s.spec; b.inputs['Coat Weight'].default_value = s.coat; b.inputs['Coat Roughness'].default_value = s.coatr
    uv = nd('ShaderNodeUVMap', uv_map='src'); d = os.path.join(TEX, s.tex) if s.tex else None; vec = uv.outputs[0]
    if s.img: t = nd('ShaderNodeTexImage', image=img(s.img), extension='EXTEND'); L.new(vec, t.inputs[0]); col = t.outputs[0]
    elif d: t = nd('ShaderNodeTexImage', image=img(os.path.join(d, 'diff.jpg'))); L.new(vec, t.inputs[0]); col = t.outputs[0]
    else: c = nd('ShaderNodeRGB'); c.outputs[0].default_value = (*s.col, 1); col = c.outputs[0]
    h = nd('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = s.sat; h.inputs['Value'].default_value = s.val; L.new(col, h.inputs['Color']); col = h.outputs[0]
    def mul(a, c, f=1):
        x = nd('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); x.inputs[0].default_value = f; L.new(a, x.inputs[6])
        if isinstance(c, tuple): x.inputs[7].default_value = (*c, 1)
        else: L.new(c, x.inputs[7])
        return x.outputs[2]
    if s.tint != (1, 1, 1): col = mul(col, s.tint)
    if s.mask:                                       # 描金的字：黑白圖蓋在木頭上
        t = nd('ShaderNodeTexImage', image=img(s.mask[0], True), extension='EXTEND'); u2 = nd('ShaderNodeUVMap', uv_map='art'); L.new(u2.outputs[0], t.inputs[0]); x = nd('ShaderNodeMix', data_type='RGBA'); L.new(t.outputs[0], x.inputs[0]); L.new(col, x.inputs[6]); x.inputs[7].default_value = (*s.mask[1], 1); col = x.outputs[2]
        mm = nd('ShaderNodeMath', operation='MULTIPLY_ADD'); mm.inputs[1].default_value = s.mask[2] - s.metal; mm.inputs[2].default_value = s.metal; L.new(t.outputs[0], mm.inputs[0]); L.new(mm.outputs[0], b.inputs['Metallic'])
    if s.vary:                                       # 大塊的深淺，不要每一片都一樣乾淨
        n = nd('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = .9; n.inputs['Detail'].default_value = 5; L.new(geo.outputs['Position'], n.inputs['Vector']); r = nd('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .3; r.inputs['From Max'].default_value = .7; r.inputs['To Min'].default_value = 1 - s.vary; r.inputs['To Max'].default_value = 1 + s.vary * .5; L.new(n.outputs[0], r.inputs[0]); col = mul(col, r.outputs[0])
    if s.dirt:
        a = nd('ShaderNodeAmbientOcclusion', samples=8); a.inputs['Distance'].default_value = s.dd; r = nd('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .25; r.inputs['From Max'].default_value = .95; r.inputs['To Min'].default_value = 1 - s.dirt; r.inputs['To Max'].default_value = 1; L.new(a.outputs['AO'], r.inputs[0]); col = mul(col, r.outputs[0])
    ro = None
    if d and os.path.exists(os.path.join(d, 'rough.jpg')) and s.rough is None:
        t = nd('ShaderNodeTexImage', image=img(os.path.join(d, 'rough.jpg'), True)); L.new(vec, t.inputs[0]); q = nd('ShaderNodeMath', operation='MULTIPLY_ADD'); q.inputs[1].default_value = s.rk; q.inputs[2].default_value = s.ra; q.use_clamp = True; L.new(t.outputs[0], q.inputs[0]); ro = q.outputs[0]
    else:
        n = nd('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 7; n.inputs['Detail'].default_value = 4; L.new(geo.outputs['Position'], n.inputs['Vector']); q = nd('ShaderNodeMapRange'); v = .5 if s.rough is None else s.rough; q.inputs['To Min'].default_value = v * .75; q.inputs['To Max'].default_value = min(1, v * 1.35); q.inputs['From Min'].default_value = .3; q.inputs['From Max'].default_value = .7; L.new(n.outputs[0], q.inputs[0]); ro = q.outputs[0]
    if s.wear: col, ro = s.wear(nd, L, geo, col, ro, b)
    L.new(col, b.inputs['Base Color']); L.new(ro, b.inputs['Roughness'])
    nor = None
    if d and s.bump and os.path.exists(os.path.join(d, 'nor.jpg')):
        t = nd('ShaderNodeTexImage', image=img(os.path.join(d, 'nor.jpg'), True)); L.new(vec, t.inputs[0]); nm = nd('ShaderNodeNormalMap', uv_map='src'); nm.inputs[0].default_value = s.bump; L.new(t.outputs[0], nm.inputs[1]); nor = nm.outputs[0]
    if s.bev:
        v = nd('ShaderNodeBevel', samples=4); v.inputs[0].default_value = s.bev
        if nor: L.new(nor, v.inputs[1])
        nor = v.outputs[0]
    if nor: L.new(nor, b.inputs['Normal']); L.new(nor, b.inputs['Coat Normal'])
    if s.glow: L.new(col, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = s.glow; EMITS.append((b.inputs['Emission Strength'], s.name, s.glow))
    if s.trans:                                      # 酒瓶：背後的燈會透過來
        tr = nd('ShaderNodeBsdfTranslucent'); L.new(mul(col, (2.2, 2.0, 1.8)), tr.inputs[0]); mx = nd('ShaderNodeMixShader'); mx.inputs[0].default_value = s.trans; L.new(b.outputs[0], mx.inputs[1]); L.new(tr.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
    s.bl[page] = m; return m

# ---------------- 現成模型（Poly Haven CC0） ----------------
MODELS = {}
def model(id, root, tris, only=None, weld=.0004):
    """讀進來 → 合成一個 → 減面；回傳 (頂點, 面, 每角 UV, 每面材質)，座標 = 遊戲座標、公尺"""
    key = (id, tris, only)
    if key in MODELS: return MODELS[key]
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(root, id, id + '.gltf')); new = [o for o in bpy.data.objects if o not in old]
    ms = [o for o in new if o.type == 'MESH' and (not only or any(q in o.name for q in ((only,) if isinstance(only, str) else only)))]
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(ms) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris and n > tris:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=weld); bpy.ops.object.mode_set(mode='OBJECT')
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / max(1, n); d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
    me = o.data; me.calc_loop_triangles(); uv = me.uv_layers[0].data
    V = [(v.co.x, v.co.z, -v.co.y) for v in me.vertices]; F = [tuple(p.vertices) for p in me.polygons]; U = [[tuple(uv[l].uv) for l in p.loop_indices] for p in me.polygons]; W = [me.materials[p.material_index] if me.materials else None for p in me.polygons]
    lo = np.min(V, 0); hi = np.max(V, 0)
    r = dict(V=V, F=F, U=U, W=W, lo=lo, hi=hi, size=hi - lo, id=id)
    for x in new:
        try: bpy.data.objects.remove(x, do_unlink=True)
        except ReferenceError: pass
    MODELS[key] = r; print('模型', id, n, '→', len(F), 'size', [round(float(q), 2) for q in hi - lo]); return r
class Imported:
    """沿用模型自己的材質，另外給每一頁一份（烘焙目標不同），順便調色"""
    all = {}
    def __init__(s, src, tint, sat, val): s.src, s.tint, s.sat, s.val, s.bl, s.name = src, tint, sat, val, {}, src.name; s.emit = 0
def imported(src, tint=None, sat=1, val=1):
    k = (src.name, tint, sat, val)
    if k not in Imported.all: Imported.all[k] = Imported(src, tint, sat, val)
    return Imported.all[k]
def make_imported(s, page):
    if page in s.bl: return s.bl[page]
    m = s.src.copy(); s.bl[page] = m; N, L = m.node_tree.nodes, m.node_tree.links
    b = next((n for n in N if n.type == 'BSDF_PRINCIPLED'), None)
    if b and (s.tint or s.sat != 1 or s.val != 1):
        i = b.inputs['Base Color']; h = N.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = s.sat; h.inputs['Value'].default_value = s.val; x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; x.inputs[7].default_value = (*(s.tint or (1, 1, 1)), 1)
        if i.is_linked: L.new(i.links[0].from_socket, h.inputs['Color'])
        else: h.inputs['Color'].default_value = i.default_value
        L.new(h.outputs[0], x.inputs[6]); L.new(x.outputs[2], i)
    bake = N.new('ShaderNodeTexImage'); bake.name = 'BAKE'; bake.image = bpy.data.images.get(f'page{page}'); N.active = bake
    return m
def put(m, at, k=1.6, yaw=0, pitch=0, roll=0, tint=None, sat=1, val=1, base=True, page=0, **o):
    """擺一個模型：at = 底面中心（base）或原點"""
    c = np.array([(m['lo'][0] + m['hi'][0]) / 2, m['lo'][1], (m['lo'][2] + m['hi'][2]) / 2]) if base else np.zeros(3)
    V = [tuple(np.array(p) - c) for p in m['V']]
    if not isinstance(k, (int, float)): V = [(p[0] * k[0], p[1] * k[1], p[2] * k[2]) for p in V]; k = 1
    return G.add(rot(V, yaw, pitch, roll, at, k), m['F'], [imported(w, tint, sat, val) for w in m['W']], uv=m['U'], smooth=True, page=page, **o)
