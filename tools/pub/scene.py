"""紅心酒館：所有東西擺哪裡。單位 = 遊戲單位（1 公尺 = 1.6），靶那面牆在 -z、吧檯在 -x、壁爐在 +x、大門在 +z。"""
from geo import *

def u(mm): return mm / 1000 * 1.6                      # 貼圖實際邊長 → 遊戲單位
FLAT = False                                            # 烘焙時 True（build.py 設定）
BRICK = (1900 / 1000 * 1.6, (1.25, .95, .78))           # 磚紋圖的邊長、色調
def TEXDIR(): import geo; return geo.TEX
def materials(A):
    a = lambda n: os.path.join(A, n + '.png')
    def tools(nd, L):
        def m(op, x, y=None, z=None):
            n = nd('ShaderNodeMath', operation=op)
            for i, v in enumerate((x, y, z)):
                if v is None: continue
                if isinstance(v, (int, float)): n.inputs[i].default_value = v
                else: L.new(v, n.inputs[i])
            return n.outputs[0]
        def mix(f, a, c, mode='MIX'):
            x = nd('ShaderNodeMix', data_type='RGBA', blend_type=mode)
            for i, v in ((0, f), (6, a), (7, c)):
                if isinstance(v, tuple): x.inputs[i].default_value = (*v, 1)
                elif isinstance(v, (int, float)): x.inputs[i].default_value = (v, v, v, 1) if i else v
                else: L.new(v, x.inputs[i])
            return x.outputs[2]
        s = nd('ShaderNodeSeparateXYZ'); u = nd('ShaderNodeUVMap', uv_map='art'); L.new(u.outputs[0], s.inputs[0]); return m, mix, s.outputs[0], s.outputs[1]
    def staves(nd, L, geo, col, ro, b):
        """木桶：桶板的縫、每片深淺不同、三道鐵箍"""
        m, mix, u, v = tools(nd, L); f = m('ABSOLUTE', m('SUBTRACT', m('FRACT', u), .5)); seam = m('GREATER_THAN', f, .475); w = nd('ShaderNodeTexWhiteNoise', noise_dimensions='1D'); L.new(m('FLOOR', u), w.inputs[1]); k = m('MULTIPLY_ADD', w.outputs[0], .5, .68); col = mix(1, col, k, 'MULTIPLY'); col = mix(m('MULTIPLY', seam, .8), col, (.012, .008, .005)); h = None
        for c, r in ((.035, .028), (.17, .022), (.345, .018), (.655, .018), (.83, .022), (.965, .028)): q = m('COMPARE', v, c, r); h = q if h is None else m('MAXIMUM', h, q)
        n = nd('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 9; n.inputs['Detail'].default_value = 6; L.new(geo.outputs['Position'], n.inputs['Vector']); iron = mix(n.outputs[0], (.03, .027, .025), (.20, .105, .06)); L.new(h, b.inputs['Metallic']); return mix(h, col, iron), mix(h, ro, .42)
    def tag(nd, L, geo, col, ro, b):
        """酒瓶：同一片幾何上畫酒標（art 的 v 0～1）與瓶口錫箔（v > 21）"""
        m, mix, u, v = tools(nd, L); t = nd('ShaderNodeTexImage', image=img(a('labels'))); q = nd('ShaderNodeUVMap', uv_map='art'); L.new(q.outputs[0], t.inputs[0]); k = m('MULTIPLY', m('GREATER_THAN', v, 0), m('LESS_THAN', v, 1)); f = m('GREATER_THAN', v, 21.2); lab = mix(1, t.outputs[0], (.80, .70, .54), 'MULTIPLY'); col = mix(k, col, lab); col = mix(f, col, (.30, .17, .05)); L.new(f, b.inputs['Metallic']); no = m('SUBTRACT', 1, m('MAXIMUM', k, f)); L.new(no, b.inputs['Coat Weight']);
        return col, m('MAXIMUM', m('MULTIPLY', k, .55), m('MAXIMUM', m('MULTIPLY', f, .35), ro))
    def lane(nd, L, geo, col, ro, b):
        """投擲線一帶走到發亮：顏色淡一點、反光銳利一點；門口到吧檯的走道也有一點"""
        s = nd('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], s.inputs[0])
        def m(op, x, y=None, z=None):
            n = nd('ShaderNodeMath', operation=op)
            for i, v in enumerate((x, y, z)):
                if v is None: continue
                if isinstance(v, (int, float)): n.inputs[i].default_value = v
                else: L.new(v, n.inputs[i])
            return n.outputs[0]
        def blob(cx, cy, rx, ry, p=1):
            dx = m('DIVIDE', m('SUBTRACT', s.outputs[0], cx), rx); dy = m('DIVIDE', m('SUBTRACT', s.outputs[1], cy), ry); r = m('ADD', m('MULTIPLY', dx, dx), m('MULTIPLY', dy, dy)); return m('MULTIPLY', m('EXPONENT', m('MULTIPLY', r, -1.0)), p)
        w = m('MAXIMUM', blob(0, -.5, 1.0, 1.5), m('MAXIMUM', blob(1.2, -4.5, 1.3, 3.4, .55), blob(-3.7, -.6, .8, 4.0, .6)))
        no = nd('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 1.7; no.inputs['Detail'].default_value = 6; L.new(geo.outputs['Position'], no.inputs['Vector']); w = m('MULTIPLY', w, m('MULTIPLY_ADD', no.outputs[0], 1.1, .45)); nn = nd('ShaderNodeClamp'); L.new(w, nn.inputs[0]); w = nn.outputs[0]
        x = nd('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); L.new(w, x.inputs[0]); L.new(col, x.inputs[6]); x.inputs[7].default_value = (1.75, 1.6, 1.42, 1)
        return x.outputs[2], m('MULTIPLY', ro, m('SUBTRACT', 1, m('MULTIPLY', w, .5)))
    M('floor', 'old_wooden_floor_02', u(2030), tint=(1.0, .80, .62), sat=.72, rk=.8, bump=1.1, spec=.45, dirt=.5, dd=.35, vary=.3, bev=0, wear=lane)
    M('beam', 'wood_table_001', u(1500), False, tint=(.50, .32, .21), rk=1.0, bump=1.4, vary=.35, bev=.02)
    M('oak', 'wood_table_001', u(1500), False, tint=(.72, .43, .26), rk=.8, bump=1, coat=.12, bev=.012)
    M('panel', 'wood_table_001', u(1200), False, tint=(.64, .385, .24), rk=.62, bump=.7, coat=.28, coatr=.22, dirt=.65, dd=.09, vary=.3, bev=.008)
    M('mahog', 'lacquered_cherry_wood', u(1000), tint=(1.5, .95, .70), rk=.8, bump=.6, coat=.4, coatr=.14, dirt=.6, dd=.1, bev=.008)
    M('bartop', 'lacquered_cherry_wood', u(1300), tint=(2.0, 1.35, 1.0), rk=.5, bump=.4, coat=.6, coatr=.1, dirt=.3, vary=.3, bev=.008)
    M('table', 'wood_table_worn', u(700), tint=(.95, .68, .50), rk=.8, bump=.8, coat=.15, coatr=.2, dirt=.4, bev=.008)
    M('plank', 'dark_wooden_planks', u(2000), tint=(.9, .75, .62), rk=.9, bump=1.1, vary=.3)
    # 靶牆的磚：最常被盯著看的一面。烘的時候只用磚的平均色（圖裡只有平滑的光），磚縫與凹凸在遊戲裡用會重複的磚紋圖（compose.py 的 brick）
    if FLAT: import compose; M('brick', col=tuple(compose.brick_albedo(os.path.join(TEXDIR(), 'brick_wall_10'), BRICK[1]).mean((0, 1)).tolist()), rough=.92, spec=.3, dirt=.35, vary=.30, bev=0)
    else: M('brick', 'brick_wall_10', BRICK[0], tint=BRICK[1], sat=1.0, bump=1.5, dirt=.35, vary=.35, bev=0)
    M('soot', 'medieval_red_brick', u(2000), tint=(.10, .075, .06), sat=.5, bump=1.5, dirt=.6, dd=.4, bev=0)
    M('stone', 'rustic_stone_wall', u(1520), tint=(1.05, .92, .78), sat=.9, bump=1.7, dirt=.45, dd=.2, vary=.35, bev=0)
    M('ashlar', 'slate_floor_02', u(2000), tint=(.95, .84, .70), sat=.6, bump=1.2, dirt=.4, vary=.4, bev=.03)
    M('green', 'painted_plaster_wall', u(2000), tint=(.13, .25, .185), sat=.5, rk=.75, bump=.9, dirt=.35, dd=.35, vary=.35, bev=0)
    M('ceil', 'yellow_plaster', u(2000), tint=(.95, .74, .50), sat=.8, bump=1, dirt=.45, dd=.5, vary=.35, bev=0)
    M('barrelw', 'rough_wood', u(620), False, tint=(.85, .56, .36), rk=.85, bump=1.6, dirt=.5, dd=.12, bev=0, wear=staves)
    M('leather', 'leather_red_03', u(300), tint=(.27, .042, .028), rough=.42, bump=.8, coat=.15, dirt=.4, bev=0)
    M('rubber', 'rubber_tiles', u(1400), tint=(.42, .42, .43), rk=.9, dirt=.3, bev=.01)
    M('cloth', 'velour_velvet', u(284), col=(1, 1, 1), sat=0, val=1.5, rough=.95, bev=0, dirt=.2)
    for n, c in (('red', (.26, .028, .022)), ('cream', (.50, .39, .24)), ('teal', (.03, .11, .085)), ('towel', (.028, .062, .044))): M('cloth_' + n, 'velour_velvet', u(284), tint=c, sat=0, val=1.9, rough=.95, bev=0, dirt=.25)
    M('rust', 'rusty_metal_02', u(1000), tint=(.55, .45, .4), metal=.5, rk=.9)
    M('brass', col=(.80, .54, .21), metal=1, rough=.24, dirt=.6, dd=.07, vary=.25)
    M('copper', col=(.74, .36, .20), metal=1, rough=.3, dirt=.6, dd=.07)
    M('gold', col=(.86, .60, .22), metal=1, rough=.38, dirt=.65, dd=.06)
    M('silver', col=(.66, .63, .58), metal=1, rough=.25, dirt=.6, dd=.07)
    M('pewter', col=(.40, .38, .35), metal=1, rough=.4, dirt=.6, dd=.06)
    M('iron', col=(.035, .033, .032), metal=.6, rough=.5, dirt=.3)
    M('hoop', 'rusty_metal_02', u(700), tint=(.30, .27, .25), metal=.8, rk=.75)
    M('black', col=(.012, .011, .010), rough=.4)
    M('ivory', col=(.72, .62, .44), rough=.3, coat=.5, dirt=.5, dd=.05)
    M('beer', col=(.52, .20, .035), rough=.12, coat=1, coatr=.05, trans=.35, dirt=0, vary=0, bev=0)
    M('stout', col=(.035, .014, .008), rough=.1, coat=1, coatr=.05, dirt=0, vary=0, bev=0)
    M('foam', col=(.86, .77, .58), rough=.9, dirt=.2, vary=.1, bev=0)
    M('bark', 'rough_wood', u(500), False, tint=(.42, .30, .22), bump=2, dirt=.5)
    M('char', 'rough_wood', u(500), False, tint=(.05, .04, .035), bump=2)
    M('wick', col=(.86, .78, .60), rough=.5, dirt=.2, bev=0)
    for n, c, t in (('amber', (.20, .062, .010), .5), ('gr', (.014, .062, .020), .4), ('brown', (.070, .024, .008), .35), ('clear', (.30, .27, .21), .5), ('ruby', (.12, .012, .010), .4), ('blue', (.016, .045, .11), .4), ('honey', (.34, .155, .028), .55)): M('b_' + n, col=c, rough=.07, coat=1, coatr=.04, trans=t, dirt=.15, dd=.05, vary=0, bev=0, wear=tag)
    M('label', img=a('labels'), rough=.6, dirt=.2, vary=.1, bev=0)
    M('foil', col=(.55, .36, .12), metal=.9, rough=.35, vary=0, bev=0)
    M('mirror', 'lacquered_cherry_wood', u(1000), tint=(.05, .05, .05), val=.2, sat=0, metal=0, rough=.5)
    M('mirror2', col=(.30, .25, .18), metal=1, rough=.09, dirt=.6, dd=.3, vary=.5, bev=0, mask=(a('mirror'), (.95, .68, .28), 0))
    for k in ('circus_a', 'circus_b', 'circus_c', 'menu', 'honours', 'mats', 'prints'): M('art_' + k, img=a(k), rough=.55 if k != 'honours' else .3, coat=.35 if k in ('prints', 'honours') else 0, dirt=.3, vary=.2, bev=0)
    M('art_dial', img=a('dial'), rough=.25, coat=.6, dirt=.2, vary=.1, bev=0)
    M('sign', 'wood_table_001', u(1500), False, tint=(.085, .045, .03), rk=.6, coat=.3, coatr=.2, dirt=.3, bev=0, mask=(a('sign'), (.95, .64, .22), .75))
    # 會發亮的（群組在 lights 裡開關）
    M('e_amber', col=(.62, .165, .016), emit=1.5, rim=(.10, .012, .001)); M('e_green', col=(1, .80, .48), emit=6); M('e_bulb', col=(1, .66, .30), emit=9); M('e_bar', col=(1, .66, .30), emit=5)
    M('e_night', img=a('night'), col=(.75, .9, 1.25), emit=.75)
    M('g_etch', img=a('night'), val=.55, rough=.16, coat=1, coatr=.1, dirt=0, vary=0, bev=0, glow=.45, mask=(a('etch'), (.72, .66, .52), 0))
    M('g_green', col=(.012, .13, .055), rough=.08, coat=1, trans=.22, dirt=0, vary=0, bev=0); M('g_white', col=(.86, .82, .70), rough=.3, dirt=0, vary=0, bev=0)
    M('e_mag', col=(1, .05, .50), emit=16); M('e_cyan', col=(.02, .60, 1), emit=16)
    M('felt', 'velour_velvet', u(284), tint=(.035, .030, .028), sat=0, val=1.6, rough=.9, bev=0); M('felt2', 'velour_velvet', u(284), tint=(.16, .085, .045), sat=0, val=1.6, rough=.9, bev=0)
    M('ember', col=(1, .20, .02), emit=5)

def panel(o, U, w, h, cols, mat='panel', s=.13, d=.045, r=.028, **k):
    """護牆板：框、往裡斜的線腳、中間微凸的板"""
    o, U, up = Vector(o), Vector(U), Vector((0, 1, 0)); n = U.cross(up); V, F, g = [], [], []; cw = w / cols; ax = max(range(3), key=lambda i: abs(U[i]))
    def P(a, b, e): V.append(tuple(o + U * a + up * b + n * e)); return len(V) - 1
    for i in range(cols):
        x0, x1 = i * cw, (i + 1) * cw; Q = []
        for q, e in ((0, 0), (s, 0), (s + .035, -d), (s + .12, -d + r)): Q.append([P(x0 + q, q, e), P(x1 - q, q, e), P(x1 - q, h - q, e), P(x0 + q, h - q, e)])
        for a, b in zip(Q, Q[1:]):
            for j in range(4): F.append((a[j], a[(j + 1) % 4], b[(j + 1) % 4], b[j])); g.append(ax if j % 2 == 0 else 1)
        F.append(tuple(Q[-1])); g.append(1)
    p = G.add(V, F, mat, grain=1, **k); p['fg'] = g; return p

BODY = {'wine': ((1, .60), (.36, .79), (.31, 1)), 'whisky': ((1, .64), (.35, .75), (.33, 1)), 'squat': ((1.02, .44), (.42, .63), (.36, 1)), 'tall': ((.92, .60), (.36, .83), (.31, 1)), 'gin': ((1, .68), (.50, .78), (.44, 1))}
def bottle(x, y, z, kind, glass, h, r, lab, n=3):
    """正面半圈就好（背後是鏡子）。瓶身、瓶肩、瓶頸三截，酒標與錫箔由材質畫"""
    (r1, t1), (r2, t2), (r3, t3) = BODY[kind]; pr = [(r * .98, 0), (r1 * r, h * t1), (r2 * r, h * t2), (r3 * r, h)]
    p = lathe((x, y, z), pr, n, 'b_' + glass, a0=-math.pi / 2, a1=math.pi / 2, smooth=True); A2 = []; o = lab or 0; vv = ((-.34, 1.3), (5, 6), (10, 30)) if lab is not None else ((5, 6), (5, 6), (10, 30))
    for j in range(3):
        for i in range(n): a, c = (o + 1 - i / n * .998 - .001) / 5, (o + 1 - (i + 1) / n * .998 - .001) / 5; A2.append([(a, vv[j][0]), (a, vv[j][1]), (c, vv[j][1]), (c, vv[j][0])])
    p['art'] = A2; return p
def pint(x, y, z, stout=False, level=1, n=7, h=.24, **k):
    t = h * .8 * level; lathe((x, y, z), [(.048, 0), (.066, t)], n, 'stout' if stout else 'beer', **k); lathe((x, y + t, z), [(.067, 0), (.066, .045)], n, 'foam', cap=(0, 1), **k)
def tankard(x, y, z, yaw=0, mat='pewter', s=1, **k):
    lathe((x, y, z), [(.085 * s, 0), (.072 * s, .06 * s), (.074 * s, .19 * s)], 8, mat, **k); lathe((x, y + .165 * s, z), [(.066 * s, 0), (0, .001)], 8, 'black', **k)
    c, q = math.cos(yaw), math.sin(yaw); tube([(x + c * r * s, y + e * s, z + q * r * s) for r, e in ((.068, .15), (.125, .13), (.12, .06), (.075, .035))], .011 * s, 3, mat, **k)
def frame(o, U, w, h, art, uv=(0, 0, 1, 1), bw=.07, mat='gold', d=.05, tilt=0, mount=0, **k):
    """相框：四邊斜面，畫在裡面。o = 中心"""
    o, U, up = Vector(o), Vector(U), Vector((0, 1, 0)); n = U.cross(up); up = (up + n * tilt).normalized(); V, F = [], []
    for q, e in ((bw, 0), (bw, d * .7), (bw * .6, d), (0, d * .35)):
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)): V.append(tuple(o + U * (sx * (w / 2 + q)) + up * (sy * (h / 2 + q)) + n * e))
    for j in range(3):
        for i in range(4): a, b = j * 4 + i, j * 4 + (i + 1) % 4; F.append((a, b, b + 4, a + 4))
    G.add(V, F, mat, grain=0, **k); q = [o + U * (sx * w / 2) + up * (sy * h / 2) + n * (d * .35) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; a, b, c, e = uv
    return quad(*q, 'art_' + art, uv=((a, b), (c, b), (c, e), (a, e)), dense=1.6, **k)
def stool(x, z, h=.98, r=.27, yaw=0):
    lathe((x, h - .09, z), [(r * .95, 0), (r * 1.02, .05), (r * .9, .1), (r * .4, .115)], 10, 'leather', cap=(0, 1)); lathe((x, h - .13, z), [(r * .8, 0), (r * .94, .045)], 8, 'mahog')
    for i in range(4): a = yaw + (i + .5) * math.pi / 2; c, s = math.cos(a), math.sin(a); tube([(x + c * r * q, y, z + s * r * q) for q, y in ((.66, h - .1), (1.02, 0))], [.036, .026], 4, 'mahog')
    ring = h * .3; q = r * .92; tube([(x + math.cos(i * TAU / 8) * q, ring, z + math.sin(i * TAU / 8) * q) for i in range(9)], .018, 3, 'brass')
def low_stool(x, z, h=.74, r=.25, yaw=0):
    lathe((x, h - .07, z), [(r * .96, 0), (r, .05), (r * .94, .07)], 10, 'table', cap=(0, 1))
    for i in range(3): a = yaw + i * TAU / 3; c, s = math.cos(a), math.sin(a); tube([(x + c * r * q, y, z + s * r * q) for q, y in ((.6, h - .06), (.98, 0))], [.040, .028], 3, 'table')
def pub_table(x, z, h, r):
    """圓桌：厚木面、鑄鐵柱腳三隻爪"""
    n = 16; lathe((x, h - .085, z), [(r * .98, 0), (r, .06), (r * .985, .085)], n, 'table'); V = [(x + r * .985 * math.cos(i * TAU / n), h, z + r * .985 * math.sin(i * TAU / n)) for i in range(n)]; G.add(V, [tuple(reversed(range(n)))], 'table', grain=0, dense=1.35)
    lathe((x, 0, z), [(.13, .10), (.06, .22), (.055, .5), (.09, .58), (.05, .66), (.05, h - .085)], 6, 'iron')
    for i in range(3): a = i * TAU / 3 + .4; c, s = math.cos(a), math.sin(a); tube([(x + c * q, y, z + s * q) for q, y in ((.06, .2), (.24, .16), (.40, .03))], [.045, .036, .042], 4, 'iron')
def barrel(c, h, r, n=12, axis='y', yaw=0, near=False):
    k = [(.80, 0), (.905, .17), (.985, .38), (.985, .62), (.905, .83), (.80, 1)]; K = dict(axis=axis, yaw=yaw)
    p = lathe(c, [(r * a, h * b) for a, b in k], n, 'barrelw', artk=n if near else 14, **K)
    if near:                                         # 近看的那一桶：鐵箍做出厚度
        for a, b, w in ((.815, .035, .056), (.905, .17, .044), (.975, .345, .036), (.975, .655, .036), (.905, .83, .044), (.815, .965, .056)): lathe(c, [((a + .022) * r, h * b - w * h * .5), ((a + .022) * r, h * b + w * h * .5)], n, 'hoop', **K)
    return p
def cup(x, y, z, h=.5, mat='gold', n=8, handles=True):
    """獎盃：黑木座、杯身、兩耳"""
    lathe((x, y, z), [(.12, 0), (.11, .04), (.08, .11)], n - 2, 'black', cap=(0, 1)); q = h - .11; lathe((x, y + .11, z), [(.065, 0), (.024, .06), (.024, q * .38), (.09, q * .58), (.118, q)], n, mat); lathe((x, y + .11 + q * .93, z), [(.112, 0), (0, .001)], n, 'black')
    if handles:
        for s in (-1, 1): tube([(x + s * a, y + .11 + q * b, z) for a, b in ((.105, .92), (.18, .84), (.085, .56))], .011, 3, mat)

def pendant(x, y, z, kind, i):
    """吊燈：電線、銅帽、玻璃罩、燈泡。整盞會晃（sway = 掛點, 第幾盞）"""
    k = dict(sway=(x, z, i), cam=None); tube([(x, 5.26, z), (x, y + .36, z)], .010, 3, 'black', **k)
    if kind == 'green':                              # 綠玻璃外罩、裡面白
        lathe((x, y, z), [(.40, 0), (.385, .045), (.27, .18), (.075, .27)], 10, 'g_green', dense=1.2, **k); p = lathe((x, y, z), [(.395, .004), (.26, .165), (.07, .24)], 10, 'g_white', dense=1.2, **k); p['F'] = [tuple(reversed(f)) for f in p['F']]
        lathe((x, y + .26, z), [(.085, 0), (.08, .05), (.02, .12)], 7, 'brass', **k); lathe((x, y + .02, z), [(.0, 0), (.062, .035), (.05, .13)], 7, 'e_green', **k)
    else:                                            # 琥珀玻璃鬱金香罩
        lathe((x, y - .02, z), [(.0, 0), (.13, .015), (.205, .085), (.205, .18), (.075, .32)], 10, 'e_amber', dense=1.1, **k); lathe((x, y + .28, z), [(.09, 0), (.085, .05), (.02, .13)], 7, 'brass', **k)
def sconce(p, n):
    """壁燈：銅底座、彎臂、琥珀小罩"""
    p, n = Vector(p), Vector(n); yaw = math.atan2(-n.z, n.x); q = p + n * .2
    lathe(tuple(p), [(.11, 0), (.10, .02), (.04, .05)], 6, 'brass', axis='x', yaw=yaw, cap=(0, 1)); tube([tuple(p + n * a + Vector((0, b, 0))) for a, b in ((.03, 0), (.12, -.07), (.2, -.03), (.2, .07))], [.016, .016, .018, .045], 4, 'brass'); lathe(tuple(q + Vector((0, .07, 0))), [(.045, 0), (.105, .055), (.112, .13), (.105, .23)], 7, 'e_amber', dense=1.2)
    return q + Vector((0, .2, 0))
def flags(a, b, sag, n, cols, size=.30):
    """三角旗串：一條下垂的繩子，旗面稍微轉向、不整齊"""
    a, b = Vector(a), Vector(b); P = lambda t: a.lerp(b, t) - Vector((0, sag * 4 * t * (1 - t), 0)); tube([P(i / 10) for i in range(11)], .007, 3, 'cream' if False else 'black'); d = (b - a).normalized(); n0 = d.cross(Vector((0, 1, 0)))
    for i in range(n):
        t = (i + .5) / n; c = P(t); w = size * .42; k = rr(-.10, .10); e = rr(-.04, .04); q = [P(t - w / (b - a).length), P(t + w / (b - a).length), c + Vector((0, -size, 0)) + n0 * k + d * e]; m = 'cloth_' + cols[i % len(cols)]; G.add(q, [(0, 1, 2)], m, grain=1, two=True)               # 旗子一面就好（遊戲裡兩面都畫）

def build(A, MD):
    materials(A)
    mdl = lambda id, tris, **k: model(id, MD, tris, **k)
    # ---- 地板、天花板、橫樑 ----
    X, Z0, Z1, Y = 6.4, -4.3, 8.0, 5.3
    grid((-X, 0, Z1), (2 * X, 0, 0), (0, 0, Z0 - Z1), 8, 8, 'floor', grain=2, page=1)
    grid((-X, Y, Z0), (2 * X, 0, 0), (0, 0, Z1 - Z0), 6, 6, 'ceil', grain=0, page=1)
    for z in (-2.4, .9, 4.2): box((0, Y - .25, z), (2 * X, .5, .42), 'beam', bev=.045, skip='+y-x+x', page=1)
    zs = [-4.3, -2.61, -2.19, .69, 1.11, 3.99, 4.41, 8.0]
    for a, b in ((-4.3, -2.61), (-2.19, .69), (1.11, 3.99), (4.41, 8.0)):
        for i in range(8): x = -5.6 + i * 1.6 + rr(-.04, .04); box((x, Y - .085, (a + b) / 2), (.17, .17, b - a), 'beam', skip='+y-z+z', page=1)
    # ---- 四面牆：下半護牆板、腰線、上半舊漆 ----
    PH = 1.62; cap = [(0, 0), (.05, .015), (.05, .035), (.085, .06), (.085, .085), (0, .10)]; sk = [(0, 0), (.06, 0), (.06, .16), (.035, .19), (.02, .2), (0, .2)]
    def wall(o, U, w, cols, top=True, green='green', nu=6, y1=Y, y0=PH + .08):
        o = Vector(o); U = Vector(U); n = U.cross(Vector((0, 1, 0))); panel(o + n * .05 + Vector((0, .18, 0)), U, w, PH - .16, cols)
        e = o + U * w; sweep([(q + .05, y) for q, y in sk], [(e.x, e.z), (o.x, o.z)] if False else [(o.x, o.z), (e.x, e.z)], 'panel'); sweep([(q + .05, y + PH) for q, y in cap], [(o.x, o.z), (e.x, e.z)], 'panel')
        if green: grid(o + Vector((0, y0, 0)), U * w, (0, y1 - y0, 0), nu, 3, green, grain=0)
    def xs(o, U, w): return o
    wall((-2.45 - 3.95, 0, Z0), (1, 0, 0), 3.95, 4, nu=3); wall((2.45, 0, Z0), (1, 0, 0), 3.95, 4, nu=3)          # 靶牆左右
    wall((-2.15, 0, Z0), (1, 0, 0), 4.3, 4, green=None); grid((-2.15, 1.70, Z0), (4.3, 0, 0), (0, 2.75, 0), 1, 1, 'brick', grain=0, dense=.17)                                          # 靶牆中間：磚
    wall((X, 0, Z0), (0, 0, 1), 3.85, 4, nu=3); wall((X, 0, 2.45), (0, 0, 1), 5.55, 6, nu=4)                        # 右牆（壁爐兩邊）
    wall((X, 0, Z1), (-1, 0, 0), 3.75, 4, nu=3); wall((.35, 0, Z1), (-1, 0, 0), 6.75, 7, nu=5)                      # 後牆（門兩邊）
    grid((2.65, 3.75, Z1), (-2.3, 0, 0), (0, Y - 3.75, 0), 2, 1, 'green', grain=0)
    wall((-X, 0, Z1), (0, 0, -1), 3.9, 4, nu=3)                                                                    # 左牆（吧檯外）
    grid((-X, 1.6, 4.1), (0, 0, -8.4), (0, Y - 1.6, 0), 6, 3, 'green', grain=0)
    crown = [(0, -.22), (.03, -.2), (.03, -.17), (.12, -.07), (.12, -.03), (.16, 0)]
    for a, b in (((-X, Z0), (-2.15, Z0)), ((2.15, Z0), (X, Z0)), ((X, Z1), (-X, Z1)), ((-X, Z1), (-X, 3.9)), ((X, Z0), (X, -.45)), ((X, 2.45), (X, Z1))): sweep([(0, Y - .22), (.03, Y - .17), (.12, Y - .06), (.16, Y)], [a, b], 'beam')
    # ---- 靶位：橡木柱、橫楣與描金店名、托架 ----
    for s in (-1, 1):
        box((s * 2.3, 2.42, Z0 + .13), (.30, 4.84, .30), 'oak', bev=.035, skip='-y+y-z'); box((s * 2.3, .16, Z0 + .15), (.38, .32, .36), 'oak', bev=.03, skip='-y-z'); box((s * 2.3, 4.30, Z0 + .16), (.38, .14, .36), 'oak', bev=.03, skip='-z')
        V = [(0, 0), (0, -.55), (.07, -.55), (.10, -.38), (.19, -.22), (.36, -.12), (.52, -.10), (.52, 0)]; q = [(s * (2.15 - a), 4.44 + b, z) for z in (Z0 + .06, Z0 + .24) for a, b in V]; n = 8; f = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        G.add(q, orient(q, f, np.mean(q, 0)), 'oak', grain=0)
    box((0, 4.63, Z0 + .16), (5.1, .44, .36), 'oak', bev=.03, skip='-z'); sweep([(0, 0), (.03, 0), (.10, .07), (.10, .12), (0, .12)], [(-2.62, Z0 + .34), (2.62, Z0 + .34)], 'oak'); G.parts[-1]['V'] = [(p[0], p[1] + 4.80, p[2]) for p in G.parts[-1]['V']]
    box((0, 5.1, Z0 + .1), (4.9, .42, .2), 'panel', skip='-z')
    p = quad((-1.75, 4.47, Z0 + .352), (1.75, 4.47, Z0 + .352), (1.75, 4.79, Z0 + .352), (-1.75, 4.79, Z0 + .352), 'sign', dense=1.5); p['art'] = [((0, .12), (1, .12), (1, .88), (0, .88))]; p['uv'] = [((0, 0), (.18, 0), (.18, 1.4), (0, 1.4))]
    # 靶櫃（別人做的）：只在烘焙時擋光
    box((0, 2.80, Z0 + .13), (1.56, 1.74, .20), 'black', noexport=True)                                            # 門板的影子在 pub.js 用算的（門會開關）
    for a0, m in ((math.pi / 2, 'e_cyan'), (-math.pi / 2, 'e_mag')): lathe((0, 2.77, -3.98), [(.60, 0), (.74, .001)], 16, m, axis='z', a0=a0, a1=a0 + math.pi, noexport=True)     # 鏢靶的霓虹燈環：地板與鏡子裡看得到倒影
    # 投擲區：橡膠墊與銅條
    box((0, .012, -1.88), (1.16, .024, 4.2), 'rubber', bev=.01, skip='-y', page=1); box((0, .022, 0), (1.5, .044, .075), 'brass', bev=.012, skip='-y', page=1, dense=2)
    for s in (-1, 1):
        for x in (.2, .66): lathe((s * x, .044, 0), [(.014, 0), (.008, .005)], 6, 'black', cap=(0, 1), page=1)
    # ---- 靶牆左邊：冠軍榜、獎盃架；右邊：馬戲團海報 ----
    frame((-3.55, 2.72, Z0 + .01), (1, 0, 0), 1.06, 1.42, 'honours', bw=.10, mat='mahog', d=.07)
    box((-3.55, 3.86, Z0 + .17), (1.75, .06, .32), 'mahog', bev=.015, skip='-z'); sweep([(0, 0), (.0, .03), (.05, .09), (.05, .11)], [(-4.4, Z0), (-2.7, Z0)], 'mahog'); G.parts[-1]['V'] = [(p[0], p[1] + 3.72, p[2] + .16) for p in G.parts[-1]['V']]
    for x in (-4.2, -2.9): box((x, 3.74, Z0 + .13), (.07, .2, .24), 'mahog', bev=.02, skip='-z')
    cup(-4.18, 3.89, Z0 + .17, .48, 'silver', 7); cup(-3.86, 3.89, Z0 + .18, .62, 'gold', 7); cup(-3.50, 3.89, Z0 + .17, .78, 'gold', 10); cup(-3.14, 3.89, Z0 + .18, .56, 'silver', 7)
    frame((3.42, 3.06, Z0 + .01), (1, 0, 0), 1.10, 1.65, 'circus_a', bw=.075, mat='gold', tilt=.03)
    P6 = lambda i: ((i % 3) / 3 + .004, (1 - i // 3) / 2 + .006, (i % 3 + 1) / 3 - .004, (2 - i // 3) / 2 - .006)
    frame((-5.3, 3.05, Z0 + .01), (1, 0, 0), .62, .54, 'prints', P6(0), mat='gold', tilt=.03); frame((-5.32, 2.26, Z0 + .01), (1, 0, 0), .56, .48, 'prints', P6(3), mat='mahog', tilt=.03)
    frame((4.72, 3.42, Z0 + .01), (1, 0, 0), .62, .54, 'prints', P6(1), mat='gold', tilt=.03); frame((4.70, 2.62, Z0 + .01), (1, 0, 0), .60, .52, 'prints', P6(5), mat='mahog', tilt=.03)
    L = []; L.append(sconce((5.55, 3.0, Z0), (0, 0, 1))); L.append(sconce((-4.62, 3.02, Z0), (0, 0, 1)))
    # 靶牆右下角：疊起來的酒桶
    barrel((5.55, 0, -3.35), 1.42, .56); barrel((4.42, 0, -3.62), 1.12, .44); barrel((5.62, 1.42, -3.42), .62, .28, 10)
    for x, z in ((5.55, -3.35),): lathe((x, 1.40, z), [(.45, 0), (.0, .001)], 12, 'plank')
    lathe((4.42, 1.10, -3.62), [(.355, 0), (0, .001)], 12, 'plank'); lathe((5.62, 2.02, -3.42), [(.225, 0), (0, .001)], 10, 'plank'); tankard(4.32, 1.11, -3.55, .5); lathe((5.24, 1.41, -3.02), [(.055, 0), (.058, .13), (.05, .16), (.02, .22), (.018, .30)], 8, 'b_brown'); lathe((5.24, 1.69, -3.02), [(.03, 0), (.02, .05), (.016, .11)], 7, 'wick', cap=(0, 1))
    # ---- 吧檯 ----
    f = lambda o: [(-X, 4.0 + o), (-5.25, 4.0 + o)] + [(-5.25 + (.5 + o) * math.sin(a), 3.5 + (.5 + o) * math.cos(a)) for a in (math.pi / 8, math.pi / 4, math.pi * 3 / 8)] + [(-4.75 + o, z) for z in (3.5, 2.0, .5, -1.0, -2.5)] + [(-5.25 + (.5 + o) * math.sin(a), -2.5 + (.5 + o) * math.cos(a)) for a in (math.pi * 5 / 8, math.pi * 3 / 4, math.pi * 7 / 8)] + [(-5.25, -3.0 - o), (-X, -3.0 - o)]
    sweep([(.07, 0), (.07, .2), (0, .26), (0, 1.42), (.06, 1.49), (.2, 1.6)], f(0), 'mahog'); sweep([(.2, 1.6), (.29, 1.605), (.325, 1.655), (.30, 1.715), (.24, 1.735), (-.45, 1.73)], f(0), 'bartop', smooth=False, dense=1.3)
    sweep([(-.45, 1.72), (-.45, 1.5)], f(0), 'mahog')
    for i in range(6): z = -2.38 + i * 1.18; panel((-4.75 + .03, .32, z + 1.02), (0, 0, -1), 1.02, 1.06, 1, 'mahog', s=.10, d=.03, r=.03)
    for i in range(7): z = -2.45 + i * 1.18; box((-4.72, .84, z - .02), (.11, 1.18, .14), 'mahog', bev=.02, skip='-x-y+y'); V = [(0, 0), (.02, -.0), (.18, .16), (.20, .3), (0, .3)]; q = [(-4.72 + a, 1.27 + b, z - .02 + e) for e in (-.06, .06) for a, b in V]; fc = [tuple(range(5)), tuple(range(5, 10))] + [(j, j + 5, (j + 1) % 5 + 5, (j + 1) % 5) for j in range(5)]; G.add(q, orient(q, fc, np.mean(q, 0)), 'mahog', grain=1)
    rail = f(.30); tube([(a, .30, b) for a, b in rail], .036, 6, 'brass', dense=1.2)
    for z in (3.2, 2.0, .8, -.4, -1.6, -2.4): tube([(-4.70, .22, z), (-4.55, .20, z), (-4.45, .27, z)], .022, 4, 'brass')
    # 吧檯上：手壓酒泵、龍頭塔、吧巾、杯墊、酒、鈴、燭臺
    for i, z in enumerate((-.60, -.22, .16)):
        x = -4.98; lathe((x, 1.73, z), [(.085, 0), (.08, .03), (.048, .05), (.045, .17), (.06, .19), (.02, .25)], 8, 'brass'); lathe((x, 1.97, z), [(.018, 0), (.034, .06), (.035, .18), (.026, .33), (.036, .40), (.014, .45)], 7, ('ivory', 'black', 'mahog')[i], cap=(0, 1)); box((x + .055, 2.07, z), (.014, .15, .13), 'brass', bev=.004); quad((x + .063, 2.005, z + .055), (x + .063, 2.005, z - .055), (x + .063, 2.135, z - .055), (x + .063, 2.135, z + .055), 'art_mats', uv=((i / 4, 0), ((i + 1) / 4, 0), ((i + 1) / 4, 1), (i / 4, 1)), dense=1.4)
    box((-4.80, 1.742, -.2), (.22, .016, 1.25), 'pewter', bev=.004, skip='-y'); box((-4.74, 1.744, 1.0), (.26, .014, .62), 'cloth_towel', bev=.004, skip='-y', yaw=.05); box((-4.72, 1.744, -1.62), (.25, .014, .55), 'cloth_red', bev=.004, skip='-y', yaw=-.04)
    lathe((-4.98, 1.73, 2.5), [(.10, 0), (.10, .03), (.052, .06), (.05, .36), (.075, .40)], 9, 'brass', cap=(0, 1)); tube([(-4.98, 2.20, 2.16), (-4.98, 2.20, 2.84)], .062, 8, 'brass', cap=True)
    for z in (2.24, 2.5, 2.76): tube([(-4.93, 2.18, z), (-4.84, 2.17, z), (-4.81, 2.05, z)], .018, 4, 'brass'); lathe((-4.90, 2.24, z), [(.012, 0), (.030, .05), (.022, .23)], 6, 'black' if z != 2.5 else 'ivory', cap=(0, 1))
    def mat4(x, y, z, i, yaw=0, w=.17):
        q = rot([(-w / 2, 0, w / 2), (w / 2, 0, w / 2), (w / 2, 0, -w / 2), (-w / 2, 0, -w / 2)], yaw=yaw, at=(x, y, z)); quad(*q, 'art_mats', uv=((i / 4, 0), ((i + 1) / 4, 0), ((i + 1) / 4, 1), (i / 4, 1)), dense=1.2)
    for z, i, y0 in ((-2.05, 0, .3), (-1.15, 1, -.2), (1.45, 2, .5), (1.95, 3, .1), (3.1, 0, -.4)): mat4(-4.66, 1.742, z, i, y0 + 1.57)
    pint(-4.66, 1.745, -1.15, True); pint(-4.68, 1.745, 1.45); pint(-4.66, 1.745, 3.1, level=.6); pint(-4.9, 1.745, 1.05); tankard(-4.7, 1.745, -2.05, 2.2)
    for i, (dx, dz) in enumerate(((0, 0), (.15, .03), (.05, .15), (-.1, .13))): lathe((-5.05 + dx, 1.73, 3.35 + dz), [(.046, 0), (.06, .2)], 7, 'silver')
    # 吧椅：拉開的距離、角度都不一樣
    for x, z, y0 in ((-3.92, -2.15, .2), (-3.86, -1.05, .9), (-3.95, 1.45, .5), (-3.82, 2.45, .1)): stool(x, z, 1.24, .26, y0)
    # ---- 酒櫃 ----
    bx = -5.98; box((-6.19, .8, .5), (.42, 1.6, 6.9), 'mahog', skip='-x-y+y')
    box((-6.15, 1.64, .5), (.62, .08, 7.0), 'bartop', bev=.02, skip='-x')
    bays = [(-2.9, -.72), (-.52, 1.52), (1.72, 3.9)]; sy = (1.68, 2.36, 2.98, 3.56)
    for i, (a, b) in enumerate(bays):
        p = quad((-6.36, 1.68, b), (-6.36, 1.68, a), (-6.36, 4.1, a), (-6.36, 4.1, b), 'mirror2', dense=1.1); p['art'] = [((.02, 0), (.98, 0), (.98, 1), (.02, 1))] if i == 1 else [((0, 0), (.001, 0), (.001, .001), (0, .001))]
        for y in sy[1:]: box((-6.20, y - .022, (a + b) / 2), (.30, .044, b - a), 'mahog', bev=.010, skip='-x-z+z'); box((-6.06, y - .055, (a + b) / 2), (.03, .02, b - a - .1), 'brass', skip='-x-z+z+y')
    for z in (-3.0, -.62, 1.62, 4.0):
        box((-6.17, 2.9, z), (.40, 2.44, .20), 'mahog', bev=.02, skip='-x-y+y'); box((-5.95, 1.80, z), (.06, .22, .26), 'mahog', bev=.015, skip='-x'); box((-5.95, 4.02, z), (.08, .2, .28), 'mahog', bev=.02, skip='-x'); lathe((-5.95, 1.9, z), [(.075, 0), (.06, .06), (.055, 1.0), (.05, 1.92), (.075, 2.02)], 7, 'mahog')
    sweep([(-.05, 4.12), (0, 4.12), (0, 4.30), (.03, 4.32), (.14, 4.46), (.16, 4.47), (.16, 4.52), (-.3, 4.52)], [(-6.4, 4.12), (-5.94, 4.12), (-5.94, -3.12), (-6.4, -3.12)], 'mahog')
    q = [(-5.90, 4.52, 1.5), (-5.90, 4.52, -.5), (-5.90, 4.60, -.5), (-5.90, 4.86, .5), (-5.90, 4.60, 1.5)]; G.add(q + [(p[0] - .12, p[1], p[2]) for p in q], [tuple(range(5)), (2, 7, 8, 3), (3, 8, 9, 4)], 'mahog', grain=2)
    # 一排排酒瓶：高矮胖瘦、顏色、間距都不同，偶爾缺一支；最下層換成大瓶與杯子
    kinds = [('wine', 'gr', .50, .066), ('whisky', 'amber', .42, .074), ('squat', 'honey', .36, .078), ('tall', 'clear', .50, .056), ('gin', 'blue', .42, .070), ('wine', 'ruby', .49, .064), ('whisky', 'brown', .44, .072), ('gin', 'clear', .40, .072), ('squat', 'ruby', .34, .080), ('tall', 'gr', .52, .058), ('whisky', 'honey', .43, .07), ('wine', 'brown', .50, .066)]
    for bi, (a, b) in enumerate(bays):
        for si, y in enumerate(sy):
            z = a + .13; run = 0; kd = R.choice(kinds)
            while z < b - .10:
                if run <= 0: kd = R.choice(kinds); run = R.choice((1, 1, 2, 2, 3))
                run -= 1; k, g, h, r = kd; h *= rr(.95, 1.04) * (.96 if si < 3 else 1.0); r *= rr(.96, 1.05)
                if R.random() > .07: bottle(-6.17 + rr(-.035, .05), y + .002, z + r * .3, k, g, h, r, R.randrange(5) if R.random() < .82 else None)
                z += r * 2 + rr(.036, .088)
    for (a, b) in bays:                               # 層板下的暖燈條（看得到一條亮邊）
        for y in sy[1:] + (4.12,): box((-6.10, y - .062, (a + b) / 2), (.035, .012, b - a - .16), 'e_bar', skip='-x-z+z+y')
    # 酒櫃頂上：小木桶、帆船模型、銅壺
    barrel((-6.12, 4.72, -2.3), .52, .20, 10, 'z'); lathe((-6.14, 4.52, 2.7), [(.10, 0), (.17, .12), (.15, .26), (.06, .36), (.09, .44)], 9, 'copper'); barrel((-6.12, 4.71, -1.75), .5, .19, 10, 'z', yaw=.2)
    # ---- 壁爐：石砌煙囪胸、拱形爐口、橡木壁爐架 ----
    fx, a, b = 5.5, -.45, 2.45; za, zb, yt = .22, 1.78, 1.22
    def face(z0, z1, y0, y1, nu=1, nv=1): grid((fx, y0, z0), (0, 0, z1 - z0), (0, y1 - y0, 0), nu, nv, 'stone', grain=2)
    face(a, za, 0, 2.0, 1, 2); face(zb, b, 0, 2.0, 1, 2); face(a, b, 2.0, Y, 3, 3)
    arc = [(1 + .78 * math.cos(t), yt + .42 * math.sin(t)) for t in [math.pi * i / 8 for i in range(9)]]
    V = [(fx, y, z) for z, y in arc] + [(fx, 2.0, z) for z, y in arc]; G.add(V, [(i + 1, i, i + 9, i + 10) for i in range(8)], 'stone', grain=2); G.parts[-1]['F'] = orient(V, G.parts[-1]['F'], (9, 1, 1))
    for z, s in ((a, -1), (b, 1)): grid((X, 0, z) if s < 0 else (fx, 0, z), (fx - X, 0, 0) if s < 0 else (X - fx, 0, 0), (0, Y, 0), 1, 3, 'stone', grain=0)
    for i in range(9):                                # 拱石：一塊塊楔形、突出一點
        t0, t1 = math.pi * i / 9 + .012, math.pi * (i + 1) / 9 - .012; e = rr(.05, .085); q = []
        for r0, r1, xx in ((.76, .40, fx - e), (1.04 + (.05 if i == 4 else 0), .70 + (.07 if i == 4 else 0), fx - e)):
            for t in (t0, t1): q.append((xx, yt + r1 * math.sin(t), 1 + r0 * math.cos(t)))
        q = [q[0], q[1], q[3], q[2]]; q2 = [(fx + .12, p[1], p[2]) for p in q]; c = np.mean(q, 0); q1 = [tuple(np.array(p) * .94 + c * .06) for p in q]; q1 = [(fx - e - .02, p[1], p[2]) for p in q1]; VV = q1 + q + q2; ff = [(0, 1, 2, 3)] + [(j, (j + 1) % 4, (j + 1) % 4 + 4, j + 4) for j in range(4)] + [(j + 4, (j + 1) % 4 + 4, (j + 1) % 4 + 8, j + 8) for j in range(4)]; G.add(VV, orient(VV, ff, (fx + .05, c[1], c[2])), 'ashlar', grain=1)
    for z in (za - .13, zb + .13):                     # 爐口兩側的角石，大小交錯
        y = .10
        for i, h in enumerate((.30, .24, .32, .26)): w = .30 if i % 2 else .22; box((fx + .02, y + h / 2, z + (.02 if z < 1 else -.02)), (rr(.16, .2), h - .018, w), 'ashlar', bev=.022, skip='+x', grain=1); y += h
    bk = 6.32; quad((bk, 0, .3), (bk, 0, 1.7), (bk, 1.7, 1.7), (bk, 1.7, .3), 'soot', uv=((0, 0), (.45, 0), (.45, .55), (0, .55)))
    quad((fx, .1, za), (bk, .1, .3), (bk, 1.7, .3), (fx, 1.7, za), 'soot', uv=((0, 0), (.3, 0), (.3, .55), (0, .55))); quad((bk, .1, 1.7), (fx, .1, zb), (fx, 1.7, zb), (bk, 1.7, 1.7), 'soot', uv=((0, 0), (.3, 0), (.3, .55), (0, .55))); quad((fx, 1.66, .1), (fx, 1.66, 1.9), (bk, 1.7, 1.9), (bk, 1.7, .1), 'soot')
    box((5.62, .05, 1), (1.7, .10, 2.5), 'ashlar', bev=.02, skip='-y+x', grain=2)
    box((5.32, 2.14, 1), (.56, .22, 3.3), 'beam', bev=.04, skip='+x', dense=1.2)
    for z in (-.32, 2.32): V = [(0, 0), (0, -.46), (-.05, -.46), (-.09, -.28), (-.2, -.13), (-.24, 0)]; q = [(fx + p, 2.03 + r, z + e) for e in (-.1, .1) for p, r in V]; fc = [tuple(range(6)), tuple(range(6, 12))] + [(j, j + 6, (j + 1) % 6 + 6, (j + 1) % 6) for j in range(1, 5)]; G.add(q, orient(q, fc, np.mean(q, 0)), 'beam', grain=1)
    # 柴架、木柴、餘燼
    for z in (.62, 1.38): tube([(5.62, .1, z), (5.62, .34, z), (5.62, .48, z)], [.03, .024, .04], 6, 'iron', cap=True); tube([(5.62, .22, z), (6.2, .22, z)], .02, 4, 'iron')
    for (x, y, z, l, r, yw, m) in ((5.84, .30, 1.0, 1.02, .085, 1.5, 'char'), (6.05, .29, .98, .95, .09, 1.66, 'char'), (5.93, .45, 1.04, .86, .075, 1.35, 'char')): lathe((x, y, z), [(r * .9, -l / 2), (r, -l * .2), (r * .95, l * .2), (r * .85, l / 2)], 7, m, axis='x', yaw=yw, cap=(1, 1))
    lathe((5.95, .10, 1), [(.40, 0), (.30, .07), (.0, .10)], 10, 'ember')
    # 壁爐架上：帆船、鐘、燭臺、錫杯；上方牛頭
    put(mdl('bull_head', 400), (5.36, 2.25, 1.0), 1.45, yaw=-math.pi / 2, val=2.2)
    for z, h in ((.02, .30), (1.62, .24)): lathe((5.32, 2.25, z), [(.085, 0), (.08, .02), (.02, .05), (.016, .13), (.035, .16), (.022, .19)], 8, 'brass'); lathe((5.32, 2.42, z), [(.024, 0), (.018, h)], 6, 'wick', cap=(0, 1))
    tankard(5.25, 2.25, -.32, 2.6); tankard(5.36, 2.25, -.5, 1.4, 'copper', .85)
    ck = [(-.24, 0), (.24, 0), (.24, .07), (.17, .10)] + [(.17 * math.cos(t), .24 + .17 * math.sin(t)) for t in [math.pi * i / 8 for i in range(9)]] + [(-.17, .10), (-.24, .07)]; n = len(ck); q = [(5.26 + e, 2.25 + y, 2.12 + z) for e in (0, .16) for z, y in ck]; ff = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]; G.add(q, orient(q, ff, np.mean(q, 0)), 'mahog', grain=1)
    quad((5.252, 2.36, 1.99), (5.252, 2.36, 2.25), (5.252, 2.62, 2.25), (5.252, 2.62, 1.99), 'art_dial', dense=1.8); tube([(5.25, 2.49 + .132 * math.sin(i * TAU / 14), 2.12 + .132 * math.cos(i * TAU / 14)) for i in range(15)], .012, 4, 'brass')
    for i, (w, h, t, c) in enumerate(((.26, .33, .06, 'leather'), (.24, .30, .05, 'cloth_teal'), (.27, .35, .07, 'cloth_red'), (.24, .31, .045, 'leather'))): box((5.36, 2.25 + h / 2, .36 + i * .066), (w, h, t), c, bev=.008, skip='-y', roll=0 if i else .0, pitch=.0 if i < 3 else .10)
    put(mdl('kite_shield', 240, weld=.002), (fx - .05, 3.15, 1.0), 1.5, yaw=-math.pi / 2)
    # 爐邊：柴堆、撥火棒、小凳、旗幟下的老長椅
    lathe((5.95, 0, 3.0), [(.26, 0), (.31, .2), (.33, .5)], 12, 'barrelw', artk=14)
    for i in range(6): a0 = i * 1.05; lathe((5.95 + .16 * math.cos(a0), .12, 3.0 + .16 * math.sin(a0)), [(.075, 0), (.07, rr(.6, .85))], 6, 'bark', pitch=rr(-.12, .12), roll=rr(-.12, .12), cap=(0, 1))
    low_stool(4.55, .05, yaw=.4)
    # ---- 右牆：窗（z −2.4、5.2）、海報、壁燈 ----
    def window(o, U, w, h, cols=2, rows=3):
        o, U = Vector(o), Vector(U); n = U.cross(Vector((0, 1, 0))); up = Vector((0, 1, 0)); q = [o + U * (sx * w / 2) + up * (sy * h / 2) + n * .015 for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; quad(*q, 'e_night'); yaw = math.atan2(-U.z, U.x)
        def bar(a, b, sw, sh, sd): box(tuple(o + U * a + up * b + n * (sd / 2)), (sw, sh, sd), 'oak', yaw=yaw, grain=0 if sw > sh else 1, skip='-z')
        for s in (-1, 1): bar(s * (w / 2 + .05), 0, .14, h + .24, .10); bar(0, s * (h / 2 + .05), w + .1, .14, .10)
        bar(0, -h / 2 - .15, w + .4, .07, .2)
        for i in range(1, cols): bar((i / cols - .5) * w, 0, .045, h, .055)
        for i in range(1, rows): bar(0, (i / rows - .5) * h, w, .045, .055)
    window((X, 3.05, -2.35), (0, 0, 1), 1.35, 1.75); window((X, 3.05, 5.7), (0, 0, 1), 1.5, 1.75, 3); frame((X - .01, 3.0, 3.72), (0, 0, 1), .98, 1.37, 'circus_c', bw=.06, mat='mahog', tilt=.03)
    L.append(sconce((X, 3.1, 2.86), (-1, 0, 0))); L.append(sconce((X, 3.1, -.85), (-1, 0, 0)))
    # ---- 後牆：大門、窗、海報、菜單、掛帽架 ----
    dz = Z1 - .02
    box((1.5, 1.72, Z1 - .03), (1.66, 3.30, .06), 'mahog', skip='+z-y'); panel((2.26, .10, Z1 - .062), (-1, 0, 0), 1.52, 1.35, 2, 'mahog', s=.12, d=.02, r=.025)
    p = quad((2.14, 1.62, Z1 - .068), (.86, 1.62, Z1 - .068), (.86, 3.22, Z1 - .068), (2.14, 3.22, Z1 - .068), 'g_etch', dense=1.3); p['art'] = [((-.14, 0), (1.14, 0), (1.14, 1), (-.14, 1))]; p['uv'] = [((0, .2), (1, .2), (1, 1), (0, 1))]
    for s in (-1, 1): box((1.5 + s * .92, 1.86, Z1 - .08), (.20, 3.72, .18), 'oak', bev=.03, skip='+z-y'); box((1.5 + s * .70, 2.42, Z1 - .075), (.10, 1.7, .05), 'mahog', bev=.012, skip='+z')
    box((1.5, 3.62, Z1 - .09), (2.3, .26, .22), 'oak', bev=.03, skip='+z'); box((1.5, 3.28, Z1 - .075), (1.5, .11, .05), 'mahog', bev=.012, skip='+z'); box((1.5, 1.56, Z1 - .075), (1.5, .12, .05), 'mahog', bev=.012, skip='+z')
    box((.98, 1.35, Z1 - .07), (.13, .42, .02), 'brass', bev=.006, skip='+z'); lathe((.98, 1.42, Z1 - .07), [(.03, 0), (.028, -.07), (.055, -.09), (.05, -.13), (.0, -.14)], 8, 'brass', axis='z'); G.parts[-1]['V'] = [(p[0], p[1], 2 * (Z1 - .07) - p[2] if p[2] > Z1 - .07 else p[2]) for p in G.parts[-1]['V']]
    box((1.5, .13, Z1 - .08), (1.5, .24, .02), 'brass', bev=.005, skip='+z'); box((1.5, .012, 7.1), (1.7, .024, 1.0), 'rubber', bev=.008, skip='-y', page=1)
    window((-3.3, 3.05, Z1), (-1, 0, 0), 1.9, 1.75, 3); frame((-.62, 3.0, Z1 - .01), (-1, 0, 0), 1.02, 1.53, 'circus_b', bw=.07, mat='gold', tilt=.03); frame((3.55, 3.02, Z1 - .01), (-1, 0, 0), .98, 1.33, 'menu', bw=.07, mat='mahog', tilt=.02)
    frame((-5.35, 3.3, Z1 - .01), (-1, 0, 0), .64, .55, 'prints', P6(2), mat='gold', tilt=.03); frame((-5.35, 2.5, Z1 - .01), (-1, 0, 0), .60, .52, 'prints', P6(4), mat='mahog', tilt=.03)
    L.append(sconce((.2, 3.05, Z1), (0, 0, -1))); L.append(sconce((2.82, 3.05, Z1), (0, 0, -1)))
    box((5.1, 2.75, Z1 - .03), (1.5, .16, .06), 'mahog', bev=.015, skip='+z')
    for i in range(4): tube([(4.55 + i * .37, 2.75, Z1 - .06), (4.55 + i * .37, 2.72, Z1 - .17), (4.55 + i * .37, 2.80, Z1 - .21)], .013, 4, 'brass')
    for x, m, c2, h in ((4.92, 'felt', .150, .15), (5.66, 'felt2', .145, .22)): lathe((x, 2.70, Z1 - .13), [(.235, .012), (.225, 0), (c2, .012), (c2 * 1.02, h * .55), (c2 * .82, h), (0, h * 1.06)], 10, m, pitch=-1.25)       # 圓頂禮帽、高帽
    # 後窗下：高背長椅與方桌
    box((-3.3, .74, 7.46), (3.6, .10, .72), 'mahog', bev=.02); box((-3.3, 1.35, 7.86), (3.6, 1.3, .08), 'mahog', bev=.02, skip='+z'); box((-3.3, .36, 7.74), (3.4, .72, .06), 'mahog', skip='+z-y'); box((-3.3, .82, 7.44), (3.4, .09, .64), 'leather', bev=.035, skip='-y'); box((-3.3, 1.42, 7.79), (3.35, .86, .09), 'leather', bev=.04, skip='+z')
    for s in (-1, 1): box((-3.3 + s * 1.8, .92, 7.5), (.09, 1.84, .8), 'mahog', bev=.025, skip='-y')
    # ---- 桌椅 ----
    pub_table(-2.7, 3.0, 1.25, .62); pub_table(4.1, 4.5, 1.25, .62); pub_table(-2.9, 6.35, 1.25, .60)
    for x, z, y0 in ((-3.55, 3.55, .3), (-1.95, 3.75, 1.2), (-2.4, 2.02, .7), (3.2, 5.2, .5), (5.05, 4.75, .1), (4.3, 3.45, .9)): low_stool(x, z, yaw=y0)
    pint(-2.95, 1.25, 3.2); pint(-2.42, 1.25, 3.25, True); pint(-2.6, 1.25, 2.68, level=.5); mat4(-2.95, 1.253, 3.2, 1, .4); mat4(-2.42, 1.253, 3.25, 3, .1); tankard(3.95, 1.25, 4.75, 2.0); pint(4.4, 1.25, 4.6); pint(4.0, 1.25, 4.18, True); pint(-2.9, 1.25, 6.2); tankard(-2.6, 1.25, 6.5, .3); mat4(4.4, 1.253, 4.6, 2, .6)
    for x, z, y in ((-2.7, 3.02, 1.25), (4.18, 4.42, 1.25), (-3.15, 6.45, 1.25)):   # 瓶插蠟燭
        lathe((x, y, z), [(.056, 0), (.056, .15), (.02, .22), (.018, .30)], 7, 'b_gr'); lathe((x, y + .28, z), [(.032, 0), (.020, .05), (.015, .16)], 6, 'wick', cap=(0, 1)); lathe((x, y + .44, z), [(.0, 0), (.013, .025), (0, .085)], 5, 'e_bulb')
    # 酒桶桌（插飛鏢的那一桶）
    c = (1.25, 0, -.55); barrel(c, 1.46, .47, 18, near=True); n = 24; lathe((c[0], 1.45, c[2]), [(.47, 0), (.5, .015), (.5, .085), (.49, .1)], n, 'table', dense=1.5); G.add([(c[0] + .49 * math.cos(i * TAU / n), 1.55, c[2] + .49 * math.sin(i * TAU / n)) for i in range(n)], [tuple(reversed(range(n)))], 'table', grain=0, dense=2.2)
    # 另一個酒桶桌（靠右牆窗下）
    c = (4.75, 0, -1.95); barrel(c, 1.46, .44, 13); lathe((c[0], 1.45, c[2]), [(.44, 0), (.47, .015), (.47, .085), (.46, .1)], 18, 'table'); G.add([(c[0] + .46 * math.cos(i * TAU / 18), 1.55, c[2] + .46 * math.sin(i * TAU / 18)) for i in range(18)], [tuple(reversed(range(18)))], 'table', grain=0); pint(4.62, 1.55, -2.0, True); pint(4.95, 1.55, -1.8); stool(5.4, -1.5, 1.24, .26, .4)
    # ---- 吊燈、旗串 ----
    for i, (x, y, z, k) in enumerate(((-4.95, 3.35, -1.7, 'green'), (-4.95, 3.35, .5, 'green'), (-4.95, 3.35, 2.7, 'green'), (-2.7, 3.35, 3.0, 'amber'), (4.1, 3.35, 4.5, 'amber'), (-2.9, 3.4, 6.35, 'amber'), (4.75, 3.45, -1.95, 'amber'), (1.5, 3.75, 6.5, 'amber'))): pendant(x, y, z, k, i + 1)
    flags((-5.7, 5.0, -2.15), (5.7, 5.0, -2.15), .20, 27, ('red', 'cream', 'teal'), .27); flags((-5.7, 4.98, 1.16), (5.7, 4.98, 1.16), .24, 27, ('cream', 'red', 'teal'), .28); flags((5.7, 4.96, 4.46), (-5.7, 4.96, 4.46), .26, 26, ('cream', 'red', 'teal'), .28)
    return L

def lights(L):
    """燈分四組，各烘一份：neon（鏢靶的霓虹）、fire（壁爐）、bar（酒櫃與吧檯）、rest（桌上吊燈、壁燈、窗外）"""
    out = []
    def lamp(g, kind, at, col, w, size=.1, to=None, **k):
        d = bpy.data.lights.new(g, kind); d.energy = w; d.color = col
        if kind == 'AREA': d.shape = 'RECTANGLE'; d.size, d.size_y = size
        elif kind == 'SPOT': d.shadow_soft_size = size; d.spot_size = k.get('cone', 2.4); d.spot_blend = 1
        else: d.shadow_soft_size = size
        o = bpy.data.objects.new(g, d); o.visible_camera = False; bpy.context.scene.collection.objects.link(o); o.location = bl(at); o['g'] = g
        if to is not None: v = Vector(bl(to)) - Vector(bl(at)); o.rotation_euler = v.to_track_quat('-Z', 'Y' if abs(v.normalized().z) < .95 else 'X').to_euler()
        out.append(o); return o
    W, AM, GL = (1, .66, .34), (1, .52, .20), (1, .72, .42)
    # 霓虹：左青藍、右洋紅（跟鏢靶一致）。前面兩片照地板與房間，邊上兩點照牆與橫楣
    MG, CY = (1, .06, .52), (.03, .62, 1)
    lamp('neon', 'AREA', (-.42, 2.77, -3.84), CY, 105, (.7, 1.1), (-.7, 1.3, 0)); lamp('neon', 'AREA', (.42, 2.77, -3.84), MG, 95, (.7, 1.1), (.7, 1.3, 0))
    for s, c, w in ((-1, CY, 21), (1, MG, 20)): lamp('neon', 'POINT', (s * .86, 3.55, -3.78), c, w, .16); lamp('neon', 'POINT', (s * 1.0, 2.0, -3.78), c, w, .16)
    lamp('fire', 'POINT', (5.86, .62, 1.0), (1, .27, .042), 55, .20); lamp('fire', 'POINT', (5.55, .85, .8), (1, .29, .046), 26, .16); lamp('fire', 'AREA', (5.44, .80, 1.0), (1, .30, .055), 270, (1.3, .9), (0, .9, 1.0)); lamp('fire', 'POINT', (4.95, .55, 1.0), (1, .30, .055), 9, .25)
    for a, b in ((-2.9, -.72), (-.52, 1.52), (1.72, 3.9)):
        for y in (2.36, 2.98, 3.56, 4.12): lamp('bar', 'AREA', (-6.08, y - .075, (a + b) / 2), GL, 13, (.05, b - a - .2), (-6.16, 0, (a + b) / 2))
    for z in (-1.7, .5, 2.7): lamp('bar', 'SPOT', (-4.95, 3.36, z), W, 260, .07, (-4.95, 0, z), cone=2.35)
    for x, y, z in ((-2.7, 3.35, 3.0), (4.1, 3.35, 4.5), (-2.9, 3.4, 6.35), (4.75, 3.45, -1.95), (1.5, 3.75, 6.5)): lamp('rest', 'POINT', (x, y + .10, z), AM, 150, .19)
    for p in L: lamp('rest', 'POINT', tuple(p), AM, 42, .10)
    for x, z in ((-2.7, 3.02), (4.18, 4.42), (-3.15, 6.45)): lamp('rest', 'POINT', (x, 1.76, z), (1, .55, .22), 7, .03)
    lamp('rest', 'AREA', (X_ - .12, 3.05, -2.35), (.35, .55, 1), 16, (1.3, 1.7), (0, 2, -2.35)); lamp('rest', 'AREA', (X_ - .12, 3.05, 5.7), (.35, .55, 1), 16, (1.4, 1.7), (0, 2, 5.7)); lamp('rest', 'AREA', (-3.3, 3.05, 7.88), (.35, .55, 1), 16, (1.8, 1.7), (-3.3, 1.5, 0))
    # 靶牆打亮用的暖光：從後面橫樑往靶牆照的兩支小投射燈（看不到本體）
    for o in out:
        if o['g'] in ('bar', 'neon') and o.data.type == 'AREA': o.visible_glossy = False                                          # 鏡子裡照出來的是房間，不是一整片燈
    for s in (-1, 1): lamp('rest', 'SPOT', (s * 1.25, 4.42, -1.55), (1, .74, .46), 520, .08, (s * 1.15, 2.75, -4.3), cone=1.75)
    lamp('rest', 'AREA', (0, 4.72, 2.4), (1, .62, .34), 210, (8, 7), (0, 0, 2.4))                                    # 天花板反射下來的柔光
    return out
X_ = 6.4
EMIT_GROUP = {'e_amber': 'rest', 'e_bulb': 'rest', 'e_night': 'rest', 'g_etch': 'rest', 'e_green': 'bar', 'e_bar': 'bar', 'ember': 'fire', 'e_mag': 'neon', 'e_cyan': 'neon'}
