"""把雕塑怪的網格攤成貼圖座標（xatlas）。node tools/matcap 會呼叫，不用自己跑。
   需要：python -m pip install xatlas numpy
   stdin 一份 JSON：{ 名字: { size, pad, pos, nor, idx, grp, scale: [每一組的放大倍率] } }（陣列是 base64）
   stdout：{ 名字: { map: 新頂點 → 舊頂點, uv, idx, use: 用掉多少 } } """
import sys, json, base64
import numpy as np, xatlas

un = lambda s, t: np.frombuffer(base64.b64decode(s), dtype=t)
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
job, out = json.load(sys.stdin), {}

def outline(q, F, n=90):
    """平面上一堆三角形蓋到的範圍 → 一整片方格網。拿真的三角形去排會被拆成好幾塊"""
    lo = q.min(0); h = (q.max(0) - lo).max() / n; on = np.zeros((n + 4, n + 4), bool)
    w = np.array([(i / 40, j / 40, 1 - (i + j) / 40) for i in range(41) for j in range(41 - i)])
    c = np.floor((np.einsum('sk,tkd->tsd', w, q[F]).reshape(-1, 2) - lo) / h).astype(int) + 1; on[c[:, 0], c[:, 1]] = True
    x, z = np.nonzero(on); ids = lambda a, b: a * (n + 5) + b
    t = np.stack([ids(x, z), ids(x, z + 1), ids(x + 1, z + 1), ids(x, z), ids(x + 1, z + 1), ids(x + 1, z)], 1).reshape(-1, 3)
    u, t = np.unique(t, return_inverse=True)
    return np.stack([(u // (n + 5) - 1) * h + lo[0], np.zeros(len(u)), (u % (n + 5) - 1) * h + lo[1]], 1).astype('<f4'), t.reshape(-1, 3).astype('<u4')

for name, J in job.items():
    P, N = un(J['pos'], '<f4').reshape(-1, 3), un(J['nor'], '<f4').reshape(-1, 3)
    I, G = un(J['idx'], '<u4').reshape(-1, 3), un(J['grp'], 'u1')
    parts = []
    for g, k in enumerate(J['scale']):
        T = I[G == g]
        if not len(T): continue
        used, inv = np.unique(T, return_inverse=True)
        Q, F, flat = P[used] * k, inv.reshape(-1, 3).astype('<u4'), g == J.get('flat', -1)
        if flat:                                   # 攤平的翅膀：左右、上下四面共用同一塊，拿它的輪廓去排
            Q = np.stack([np.abs(P[used][:, 0]), np.zeros(len(used)), P[used][:, 2]], 1).astype('<f4') * k
            p, t = outline(Q[:, [0, 2]], F)
            parts.append((used, p, t, np.tile(np.array([[0, 1, 0]], '<f4'), (len(p), 1)), F, Q)); continue
        parts.append((used, Q, F, N[used], None, None))
    area = sum(np.linalg.norm(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), axis=1).sum() / 2 for _, p, t, *_ in parts)
    W = J['size']
    def go(texels):
        A = xatlas.Atlas()
        for _, p, t, n, *_ in parts: A.add_mesh(p, t, n)
        c = xatlas.ChartOptions(); c.max_cost = J.get('cost', 8.0); c.max_iterations = 3; c.normal_deviation_weight = J.get('bend', 0.8); c.normal_seam_weight = 0.5; c.roundness_weight = 0.05; c.straightness_weight = 3.0
        o = xatlas.PackOptions(); o.padding = J['pad']; o.texels_per_unit = texels; o.bilinear = True; o.create_image = False; o.rotate_charts = True
        A.generate(c, o)
        return A
    lo, hi, best = 0.0, float(np.sqrt(W * W / area)), None
    for step in range(7):
        t = hi * 0.8 if best is None and step == 0 else (lo + hi) / 2
        A = go(t)
        if A.atlas_count == 1 and A.width <= W and A.height <= W: lo, best = t, A
        else: hi = t
    if best is None: raise SystemExit(name + ' 塞不進 ' + str(W))
    M, UV, IX, base = [], [], [], 0
    for i, (used, p, t, n, F, Q) in enumerate(parts):
        m, ix, uv = best[i]
        if F is not None:                          # 平面上的位置 → 貼圖座標是同一條線性關係
            X = np.concatenate([p[m][:, [0, 2]], np.ones((len(m), 1))], 1); K, *_ = np.linalg.lstsq(X, uv, rcond=None)
            err = np.abs((X @ K - uv) * [best.width, best.height]).max()      # 單位：貼圖的格
            if err > 0.5: raise SystemExit(name + ' 的翅膀沒有攤成一整塊：' + str(err))
            uv, ix, m = np.concatenate([Q[:, [0, 2]], np.ones((len(Q), 1))], 1) @ K, F, np.arange(len(Q))
        M.append(used[m]); UV.append(uv * [best.width / W, best.height / W]); IX.append(ix.astype('<u4') + base); base += len(m)
    M, UV, IX = np.concatenate(M), np.concatenate(UV), np.concatenate(IX)
    d = UV[IX]; e, f = d[:, 1] - d[:, 0], d[:, 2] - d[:, 0]
    out[name] = {'map': b64(M.astype('<u4')), 'uv': b64(UV.astype('<f4')), 'idx': b64(IX.astype('<u4')), 'density': lo,
                 'use': float(np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]).sum() / 2), 'charts': int(best.chart_count), 'verts': [int(len(P)), int(len(M))]}
json.dump(out, sys.stdout)
