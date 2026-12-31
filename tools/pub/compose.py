"""（先跑 slim.js）四組光照 → 兩種圖：主圖（全部燈的顏色，立方根編碼；alpha = 壁爐佔幾成）、比例圖（一半解析度：rgb = 霓虹佔幾成、alpha = 吧檯佔幾成）"""
import numpy as np, json, os
def srgb(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
TILE = 512                                                  # 地板木紋圖的邊長
def wood(OUT, w, h):
    """地板木紋：平均調成 1 的重複圖（開根號存），以及它在光照貼圖每一格的平均值"""
    import bpy; J = json.load(open(os.path.join(OUT, 'wood.json'))); im = bpy.data.images.load(J['tile']); W, H = im.size; a = np.empty(W * H * 4, 'f'); im.pixels.foreach_get(a); a = a.reshape(H, W, 4)[..., :3]
    a = srgb(a) if im.colorspace_settings.name == 'sRGB' and a.max() <= 1 else a; a = a / a.mean((0, 1)); lo = lum(a)[..., None]; a = lo + (a - lo) * .75
    def shrink(a, n): i = (np.arange(n + 1) * a.shape[0] / n).astype(int); b = np.add.reduceat(a, i[:-1], 0) / np.diff(i)[:, None, None]; j = (np.arange(n + 1) * a.shape[1] / n).astype(int); return np.add.reduceat(b, j[:-1], 1) / np.diff(j)[None, :, None]
    t = shrink(a, TILE); top = float(np.quantile(t, .9995)); np.concatenate([np.clip(np.sqrt(np.clip(t / top, 0, 1)) * 255 + .5, 0, 255), np.full((TILE, TILE, 1), 255.)], -1)[::-1].astype('u1').tofile(os.path.join(OUT, 'wood.rgba'))
    out = np.ones((h, w, 3), 'f'); cache = {}
    for q in J['quads']:
        q = np.array(q); P = np.c_[q[:3, 0] * w - .5, q[:3, 1] * h - .5, np.ones(3)]; A = np.linalg.solve(P, q[:3, 2:]); x0, y0 = np.floor(P[:, :2].min(0)) - 5, np.floor(P[:, :2].min(0))[1] * 0; lo2, hi2 = np.floor((q[:, :2] * (w, h) - .5).min(0)) - 5, np.ceil((q[:, :2] * (w, h) - .5).max(0)) + 5
        xs = np.arange(max(0, lo2[0]), min(w - 1, hi2[0]) + 1).astype(int); ys = np.arange(max(0, lo2[1]), min(h - 1, hi2[1]) + 1).astype(int); X, Y = np.meshgrid(xs, ys); wp = np.stack([X, Y, np.ones_like(X)], -1) @ A; n = max(24, int(round(J['size'] / np.linalg.norm(A[0])))); T = cache.get(n)
        if T is None: T = cache[n] = shrink(a, n)
        u, v = (wp[..., 1] / J['size']) % 1 * n - .5, (wp[..., 0] / J['size']) % 1 * n - .5; i, j = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = (u - i)[..., None], (v - j)[..., None]; g = lambda i, j: T[j % n, i % n]
        out[Y, X] = (g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv
    return out, top
BRICKS = 640                                                # 靶牆磚紋圖的邊長
def brick_albedo(d, tint):
    import bpy; im = bpy.data.images.load(os.path.join(d, 'diff.jpg'), check_existing=True); W, H = im.size; a = np.empty(W * H * 4, 'f'); im.pixels.foreach_get(a); return srgb(a.reshape(H, W, 4)[..., :3]) * np.array(tint, 'f')
def refit(a, n):
    """會重複的圖縮放（頻域裁切，接縫照樣接得起來）"""
    m = a.shape[0]; k = n // 2; F = np.fft.fftshift(np.fft.fft2(a, axes=(0, 1)), axes=(0, 1)); c = m // 2; F = F[c - k:c + k, c - k:c + k]; return np.fft.ifft2(np.fft.ifftshift(F, axes=(0, 1)), axes=(0, 1)).real * (n / m) ** 2
def brick(OUT, J):
    """磚紋：r = 明暗（開根號）、gb = 法線 xy、a = 顏色偏哪一頭（c0～c1）。全部是跟平均色的比例，乘上烘好的平滑光就是磚牆"""
    import bpy; B = J['brick']; a = brick_albedo(B['dir'], B['tint']); av = a.mean((0, 1)); a = np.maximum(refit(a / av, BRICKS), .01); im = bpy.data.images.load(os.path.join(B['dir'], 'nor.jpg'), check_existing=True); im.colorspace_settings.name = 'Non-Color'; W, H = im.size; n = np.empty(W * H * 4, 'f'); im.pixels.foreach_get(n); n = np.clip(refit(n.reshape(H, W, 4)[..., :2], BRICKS), 0, 1)
    l = lum(a) / lum(np.ones(3)); c = a / l[..., None]; m = c.reshape(-1, 3).mean(0); u, s, v = np.linalg.svd((c - m).reshape(-1, 3)[::37], full_matrices=False); ax = v[0]; t = (c - m) @ ax; lo, hi = (float(x) for x in np.quantile(t, (.01, .99))); top = float(np.quantile(l, .9995))
    q = np.concatenate([np.sqrt(np.clip(l / top, 0, 1))[..., None], n, np.clip((t - lo) / (hi - lo), 0, 1)[..., None]], -1); np.clip(q[::-1] * 255 + .5, 0, 255).astype('u1').tofile(os.path.join(OUT, 'brick.rgba'))
    J['bricks'] = {'tile': BRICKS, 'size': B['size'], 'top': top, 'c0': (m + ax * lo).tolist(), 'c1': (m + ax * hi).tolist()}
def move(OUT, Z, J, S):
    """照 slim.js 排的新位置把第 0 頁搬過去：維持原密度的整格照搬，縮小的在自己那一塊裡面取平均（不會混到隔壁），空白往外補滿"""
    W, H = J['pages'][0]; n = S['page']; M = np.fromfile(os.path.join(OUT, 'map.bin'), '<f4').reshape(-1, 3); who = np.fromfile(os.path.join(OUT, 'who.bin'), '<i4'); own = np.fromfile(os.path.join(OUT, 'own.bin'), '<i4'); at = np.nonzero(who >= 0)[0]; M = M[at]; who = who[at]
    src = np.concatenate([Z[f'{g}0'].astype('f').reshape(-1, 3) for g in J['groups']], 1); acc = np.zeros((len(at), src.shape[1]), 'f'); wt = np.zeros(len(at), 'f'); same = M[:, 2] < 1.001
    def add(sel, x, y): i = np.clip(np.floor(y), 0, H - 1).astype(int) * W + np.clip(np.floor(x), 0, W - 1).astype(int); ok = own[i] == who[sel]; t = sel[ok]; acc[t] += src[i[ok]]; wt[t] += 1
    a = np.nonzero(same)[0]; add(a, M[a, 0], M[a, 1]); b = np.nonzero(~same)[0]
    for dy in (-.375, -.125, .125, .375):
        for dx in (-.375, -.125, .125, .375): add(b, M[b, 0] + dx * M[b, 2], M[b, 1] + dy * M[b, 2])
    ok = wt > 0; out = np.zeros((n * n, src.shape[1]), 'f'); mask = np.zeros(n * n, bool); out[at[ok]] = acc[ok] / wt[ok][:, None]; mask[at[ok]] = True; out = out.reshape(n, n, -1); mask = mask.reshape(n, n); av = out[mask].mean(0)
    for _ in range(6):                                      # 往外補六圈，邊緣取樣才不會吃到黑；再外面填平均色
        s = np.zeros_like(out); c = np.zeros((n, n), 'f')
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)): mm = np.roll(mask, (dy, dx), (0, 1)); s += np.roll(out, (dy, dx), (0, 1)) * mm[..., None]; c += mm
        q = (~mask) & (c > 0); out[q] = s[q] / c[q][:, None]; mask |= q
    out[~mask] = av; print('搬好第 0 頁', n, flush=True); return {g: out[..., i * 3:i * 3 + 3] for i, g in enumerate(J['groups'])}
def lum(c): return c @ np.array([.2126, .7152, .0722], 'f')
def run(OUT):
    J = json.load(open(os.path.join(OUT, 'bake.json'))); Z = np.load(os.path.join(OUT, 'raw.npz')); R = J['range']; k = J['neon0']
    S = json.load(open(os.path.join(OUT, 'slim.json'))); J['page0'] = [S['page']] * 2
    for i, (w, h) in enumerate(J['pages']):
        if i == 0: w, h = J['page0']; q = move(OUT, Z, J, S)
        else: q = {g: Z[f'{g}{i}'].astype('f') for g in J['groups']}
        if i == 1: T, J['wood'] = wood(OUT, w, h); q = {g: c / np.maximum(T, .15) for g, c in q.items()}; J['tile'] = TILE; json.dump(J, open(os.path.join(OUT, 'bake.json'), 'w'), indent=1)
        all_ = q['fire'] + q['bar'] + q['rest'] + q['neon'] * k + 1e-6; lum_ = lum(all_)
        fire = np.clip(lum(q['fire']) / lum_, 0, 1); bar = np.clip(lum(q['bar']) / lum_, 0, 1); neon = np.clip(q['neon'] * k / all_, 0, 1)
        t = np.clip(all_ / R, 0, 1) ** (1 / 3); m = np.concatenate([t, (.5 + .5 * fire)[..., None]], -1); half = lambda a: a.reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3)); W = half(all_ * 0 + lum_[..., None]); nr = half(neon * lum_[..., None]) / W; br = half((bar * lum_)[..., None]) / W[..., :1]
        s = np.concatenate([np.sqrt(np.clip(nr, 0, 1)), .5 + .5 * br], -1)          # 霓虹比例開根號存：暗的一端比較準
        for n, a in (('all', m), ('mix', s)): np.clip(a[::-1] * 255 + .5, 0, 255).astype('u1').tofile(os.path.join(OUT, f'{n}{i}.rgba'))
    brick(OUT, J); json.dump(J, open(os.path.join(OUT, 'bake.json'), 'w'), indent=1)
    print('合成好了', flush=True)
if __name__ == '__main__': import sys; run(os.path.abspath(sys.argv[sys.argv.index('--') + 1]))
