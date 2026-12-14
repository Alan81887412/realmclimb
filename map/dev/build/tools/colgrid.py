# 用法：python3 -I colgrid.py 模型.json 輸出_col.json [格數=64] [每格最多區段=4]
# 把網頁模型（web_model.py 輸出的 glTF .json）烤成「俯視格子 × 實心高度區段」：
#   每格往下打一條垂直射線，朝上的面＝進入實心（區段頂），朝下的面＝離開實心（區段底）。
#   座標系同遊戲 placeM：x、z 以外框中心為準，正規化到 0..1；高度以外框底為 0、外框高為 1。
# 遊戲裡：區段頂 ≤ 腳下 + 0.45 m 可以踩上去（台階）；區段和身體（腳 +0.4 ~ +1.6 m）重疊就擋住。
import sys, json, base64, numpy as np
src, dst = sys.argv[1], sys.argv[2]
N = int(sys.argv[3]) if len(sys.argv) > 3 else 64
K = int(sys.argv[4]) if len(sys.argv) > 4 else 4
j = json.load(open(src))
bufs = []
for b in j['buffers']:
    u = b['uri']
    bufs.append(base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else open(u, 'rb').read())
CT = {5126: 'f4', 5122: 'i2', 5123: 'u2', 5120: 'i1', 5121: 'u1', 5125: 'u4'}
def acc(i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; ct = CT[a['componentType']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', 0); dt = np.dtype(ct)
    if st and st != dt.itemsize * n:
        raw = np.frombuffer(bufs[bv['buffer']], np.uint8, count=st * a['count'], offset=off).reshape(a['count'], st)[:, :dt.itemsize * n].copy().view(dt).reshape(a['count'], n)
    else:
        raw = np.frombuffer(bufs[bv['buffer']], dt, count=a['count'] * n, offset=off).reshape(a['count'], n)
    x = raw.astype(np.float64)
    if a.get('normalized'):
        x = {'i2': x / 32767, 'u2': x / 65535, 'i1': x / 127, 'u1': x / 255}.get(ct, x); x = np.maximum(x, -1)
    return x
def qmat(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def local(nd):
    M = np.eye(4)
    if 'matrix' in nd: return np.array(nd['matrix']).reshape(4, 4).T
    S = np.diag(nd.get('scale', [1, 1, 1])); R = qmat(nd.get('rotation', [0, 0, 0, 1]))
    M[:3, :3] = R @ S; M[:3, 3] = nd.get('translation', [0, 0, 0]); return M
tris = []
def walk(i, P):
    nd = j['nodes'][i]; W = P @ local(nd)
    if 'mesh' in nd:
        for pr in j['meshes'][nd['mesh']]['primitives']:
            p = acc(pr['attributes']['POSITION']); p = (np.c_[p, np.ones(len(p))] @ W.T)[:, :3]
            ix = acc(pr['indices']).astype(np.int64).ravel() if 'indices' in pr else np.arange(len(p))
            tris.append(p[ix.reshape(-1, 3)])
    for c in nd.get('children', []): walk(c, W)
for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4))
T = np.concatenate(tris)  # (n,3,3)
lo = T.reshape(-1, 3).min(0); hi = T.reshape(-1, 3).max(0); sz = hi - lo
# 正規化：x,z 0..1、y 0..1
T = (T - lo) / sz
nx = N if sz[0] >= sz[2] else max(8, round(N * sz[0] / sz[2])); nz = N if sz[2] >= sz[0] else max(8, round(N * sz[2] / sz[0]))
a, b, c = T[:, 0], T[:, 1], T[:, 2]
ny = (b[:, 2] - a[:, 2]) * (c[:, 0] - a[:, 0]) - (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2])  # 法線 y（右手系 CCW）
keep = np.abs(ny) > 1e-12; a, b, c, ny = a[keep], b[keep], c[keep], ny[keep]
xs = np.stack([a[:, 0], b[:, 0], c[:, 0]], 1); zs = np.stack([a[:, 2], b[:, 2], c[:, 2]], 1)
i0 = np.ceil(xs.min(1) * nx - .5).astype(int); i1 = np.floor(xs.max(1) * nx - .5).astype(int)
j0 = np.ceil(zs.min(1) * nz - .5).astype(int); j1 = np.floor(zs.max(1) * nz - .5).astype(int)
i0 = np.clip(i0, 0, nx - 1); j0 = np.clip(j0, 0, nz - 1); i1 = np.clip(i1, -1, nx - 1); j1 = np.clip(j1, -1, nz - 1)
wi = np.maximum(i1 - i0 + 1, 0); wj = np.maximum(j1 - j0 + 1, 0); cnt = wi * wj
t = np.repeat(np.arange(len(a)), cnt); k = np.arange(cnt.sum()) - np.repeat(np.cumsum(cnt) - cnt, cnt)
ci = i0[t] + k % np.maximum(wi[t], 1); cj = j0[t] + k // np.maximum(wi[t], 1)
px = (ci + .5) / nx; pz = (cj + .5) / nz
A, B, C = a[t], b[t], c[t]
d = (B[:, 2] - C[:, 2]) * (A[:, 0] - C[:, 0]) + (C[:, 0] - B[:, 0]) * (A[:, 2] - C[:, 2])
l1 = ((B[:, 2] - C[:, 2]) * (px - C[:, 0]) + (C[:, 0] - B[:, 0]) * (pz - C[:, 2])) / d
l2 = ((C[:, 2] - A[:, 2]) * (px - C[:, 0]) + (A[:, 0] - C[:, 0]) * (pz - C[:, 2])) / d
l3 = 1 - l1 - l2; e = -1e-9
ins = (l1 >= e) & (l2 >= e) & (l3 >= e)
hy = l1 * A[:, 1] + l2 * B[:, 1] + l3 * C[:, 1]
cell = (cj * nx + ci)[ins]; hy = hy[ins]; sg = np.sign(ny[t][ins])
o = np.lexsort((-hy, cell)); cell, hy, sg = cell[o], hy[o], sg[o]
out = np.zeros((nz * nx, K, 2), np.uint8)
starts = np.searchsorted(cell, np.arange(nx * nz)); ends = np.searchsorted(cell, np.arange(nx * nz), 'right')
used = 0
for ce in range(nx * nz):
    s, e2 = starts[ce], ends[ce]
    if s == e2: continue
    iv = []; top = None
    for h, g in zip(hy[s:e2], sg[s:e2]):
        if g > 0 and top is None: top = h
        elif g < 0 and top is not None: iv.append([h, top]); top = None
    if top is not None: iv.append([0.0, top])
    if not iv: continue
    iv.sort()  # 由低到高；合併間隙 < 2% 的
    m = [iv[0]]
    for lo2, hi2 in iv[1:]:
        if lo2 - m[-1][1] < .02: m[-1][1] = max(m[-1][1], hi2)
        else: m.append([lo2, hi2])
    while len(m) > K:  # 合併最小的間隙
        gi = min(range(len(m) - 1), key=lambda q: m[q + 1][0] - m[q][1]); m[gi][1] = m[gi + 1][1]; del m[gi + 1]
    for q, (lo2, hi2) in enumerate(m):
        out[ce, q] = [int(np.floor(lo2 * 255)), max(int(np.ceil(hi2 * 255)), int(np.floor(lo2 * 255)) + 1)]
    used += 1
json.dump({'nx': nx, 'nz': nz, 'K': K, 'd': base64.b64encode(out.tobytes()).decode()}, open(dst, 'w'))
print(dst, 'grid', nx, 'x', nz, 'cells used', used, 'tris', len(a), 'size', sz.round(3).tolist())
