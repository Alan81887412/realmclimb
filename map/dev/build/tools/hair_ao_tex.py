# 用法：python3 -I hair_ao_tex.py 低模.glb或捏臉頁hN.json 細節圖_d.jpg [解析度=1024]
# 12-10 晚：改用捏臉頁頭髮 json（只有頭髮、已套到我們的頭）→ 不會把假人頭算成遮擋，貼頭皮的髮片不再變黑
# 12-10：髮塊縫隙陰影（環境遮蔽）烤進細節圖的綠色通道（紅＝髮絲明暗、綠＝縫隙陰影 0.35～1）
#  做法：低模表面密取樣 → 2mm 體素；每個貼圖像素沿法線半球 24 個方向前進 4cm，被擋住的比例＝遮蔽
import sys; sys.path.insert(0, '/home/claude/tools')
import glbio, numpy as np, time
from PIL import Image
from scipy import ndimage
lo, dpath = sys.argv[1:3]; R = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
t0 = time.time()
j, acc, _ = glbio.load(lo); pr = j['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(np.float64); U = acc(pr['attributes']['TEXCOORD_0']).astype(np.float64)
I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
FN = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); AR = np.linalg.norm(FN, axis=1); FN /= AR[:, None] + 1e-15
SC = float(np.ptp(P[:, 0])) if lo.endswith('.json') else 1.0   # json 的頭髮尺寸約是 Meshy 的 0.6 倍 → 體素與光線長度同比例
VS = .002 * SC
# 表面取樣：每面依面積撒點
rng = np.random.default_rng(1); n_s = np.maximum(1, (AR / 2 / (VS * VS) * 2).astype(int))
fi = np.repeat(np.arange(len(I)), n_s); r1 = np.sqrt(rng.random(len(fi))); r2 = rng.random(len(fi))
S = (1 - r1)[:, None] * P[I[fi, 0]] + (r1 * (1 - r2))[:, None] * P[I[fi, 1]] + (r1 * r2)[:, None] * P[I[fi, 2]]
lo3 = P.min(0) - .05; dim = np.ceil((P.max(0) + .05 - lo3) / VS).astype(int) + 1
occ = np.zeros(dim, bool); k = ((S - lo3) / VS).astype(int); occ[k[:, 0], k[:, 1], k[:, 2]] = True
print('體素', dim, occ.sum(), round(time.time() - t0, 1), 's', flush=True)
# 低模 UV 點陣化（位置＋面法線）
pos = np.zeros((R, R, 3)); nrm = np.zeros((R, R, 3)); mask = np.zeros((R, R), bool); uvp = U * R
for f, t in enumerate(I):
    a, b, c = uvp[t]
    x0 = int(max(0, np.floor(min(a[0], b[0], c[0])))); x1 = int(min(R - 1, np.ceil(max(a[0], b[0], c[0]))))
    y0 = int(max(0, np.floor(min(a[1], b[1], c[1])))); y1 = int(min(R - 1, np.ceil(max(a[1], b[1], c[1]))))
    if x1 < x0 or y1 < y0: continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
    v0 = b - a; v1 = c - a; d = v0[0] * v1[1] - v1[0] * v0[1]
    if abs(d) < 1e-12: continue
    px = xs - a[0]; py = ys - a[1]; l1 = (px * v1[1] - v1[0] * py) / d; l2 = (v0[0] * py - px * v0[1]) / d; l0 = 1 - l1 - l2
    ins = (l0 >= -.01) & (l1 >= -.01) & (l2 >= -.01)
    if not ins.any(): continue
    yy = (ys[ins] - .5).astype(int); xx = (xs[ins] - .5).astype(int)
    pos[yy, xx] = l0[ins, None] * P[t[0]] + l1[ins, None] * P[t[1]] + l2[ins, None] * P[t[2]]; nrm[yy, xx] = FN[f]; mask[yy, xx] = True
my, mx = np.nonzero(mask); Q = pos[mask]; NQ = nrm[mask]
# 半球方向（雙面：正反兩側都算，取較亮的一側＝頭髮外露那面）
g = (1 + 5 ** .5) / 2; nd = 24; ii = np.arange(nd) + .5; zz = ii / nd; ph = 2 * np.pi * ii / g
D = np.stack([np.sqrt(1 - zz ** 2) * np.cos(ph), np.sqrt(1 - zz ** 2) * np.sin(ph), zz], 1)   # z 為法線方向，偏向法線（餘弦分布近似）
steps = np.arange(3, 21) * VS   # 6mm～4cm
def ao_side(N):
    up = np.where(np.abs(N[:, 2:3]) < .9, np.array([[0, 0, 1.]]), np.array([[1., 0, 0]]))
    T = np.cross(up, N); T /= np.linalg.norm(T, axis=1, keepdims=True); B = np.cross(N, T)
    hit = np.zeros(len(N))
    for dvec in D:
        w = dvec[0] * T + dvec[1] * B + dvec[2] * N; blocked = np.zeros(len(N), bool)
        for s in steps:
            p = ((Q + N * VS * 1.5 + w * s - lo3) / VS).astype(int)
            ok = (p >= 0).all(1) & (p < dim).all(1); bb = np.zeros(len(N), bool)
            bb[ok] = occ[p[ok, 0], p[ok, 1], p[ok, 2]]; blocked |= bb
        hit += blocked
    return 1 - hit / nd
a1 = ao_side(NQ); a2 = ao_side(-NQ); A = np.maximum(a1, a2)
print('遮蔽 5/50/95%', np.percentile(A, [5, 50, 95]).round(2).tolist(), round(time.time() - t0, 1), 's', flush=True)
out = np.ones((R, R)); out[my, mx] = A
dist, (iy, ix) = ndimage.distance_transform_edt(~mask, return_indices=True); m = (dist <= 6) & ~mask; out[m] = out[iy[m], ix[m]]
out = ndimage.gaussian_filter(out, 1.2)
out = .35 + .65 * np.clip(out, 0, 1)
dimg = Image.open(dpath).convert('RGB').split()[0]; W = dimg.size[0]   # 紅色通道＝明暗（輸入可能已是 RGB）
ao = Image.fromarray((out * 255).astype(np.uint8)).resize((W, W), Image.BICUBIC)
Image.merge('RGB', (dimg, ao, dimg)).save(dpath, quality=92, subsampling=0)
print('寫入', dpath, round(time.time() - t0, 1), 's')
