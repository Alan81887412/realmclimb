# 用法：python3 -I hair_nape.py hN.json 性別(m|f) [--apply] [--gap 0.002]
# 12-10：修「後頸小黑點」— 後腦/後頸的髮束中段被我們的大後腦包住，只剩髮尾露出 → 看起來像碎片
#  做法：只在後半邊（方位角 |az|>100°）、耳朵高度以下，找「在頭皮內 2mm 以上」的頂點，往外推到頭皮外 gap；
#        推的量沿網格鄰接平滑（擴散 12 輪，只增不減），整撮頭髮連續、不會折一個角
import sys, json, base64, numpy as np
from scipy.sparse import coo_matrix
path, sex = sys.argv[1:3]; APPLY = '--apply' in sys.argv
GAP = float(sys.argv[sys.argv.index('--gap') + 1]) if '--gap' in sys.argv else 0.002
j = json.load(open(path)); raw = bytearray(base64.b64decode(j['buffers'][0]['uri'].split(',', 1)[1]))
pr = j['meshes'][0]['primitives'][0]
def view(i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    return np.frombuffer(bytes(raw[o:o + a['count'] * n * np.dtype(dt).itemsize]), dt).reshape(-1, n).copy(), o, a
P, po, pa = view(pr['attributes']['POSITION']); P = P.astype(np.float64)
Ia, _, _ = view(pr['indices']); I = Ia.reshape(-1, 3).astype(np.int64)
hz = np.load(f'/home/claude/tools/head_{sex}.npz'); OP = hz['P'].astype(np.float64); H = json.loads(str(hz['H']))
ctr = np.array([H['cx'], H['noseY'] + 0.09, np.median(OP[OP[:, 1] > H['noseY'], 2])])
BA = 3.0; NA = int(360 / BA); NE = int(180 / BA)
def cell(X):
    v = X - ctr; r = np.linalg.norm(v, axis=1); az = np.degrees(np.arctan2(v[:, 0], v[:, 2])); el = np.degrees(np.arcsin(np.clip(v[:, 1] / r, -1, 1)))
    return r, az, el, np.clip(((el + 90) // BA).astype(int), 0, NE - 1) * NA + ((az + 180) // BA).astype(int) % NA
rs, _, _, ks = cell(OP); G = np.full(NE * NA, np.nan)
o = np.argsort(ks); ks2 = ks[o]; rs2 = rs[o]; st = np.searchsorted(ks2, np.arange(NE * NA)); en = np.searchsorted(ks2, np.arange(NE * NA), 'right')
for q in range(NE * NA):
    if en[q] - st[q] >= 3: G[q] = np.percentile(rs2[st[q]:en[q]], 80)   # 偏外側：頭皮表面
r, az, el, kv = cell(P); g = G[kv]
earEl = np.degrees(np.arcsin(np.clip((H['noseY'] + .03 - ctr[1]) / np.maximum(r, 1e-6), -1, 1)))
cand = (np.abs(az) > 100) & (el < earEl) & ~np.isnan(g) & (r < g - 0.002)
need = np.where(cand, g + GAP - r, 0.0)
# 焊接頂點（UV 接縫）→ 鄰接 → 推的量擴散平滑
key = np.round(P / 1e-5).astype(np.int64); _, wid = np.unique(key, axis=0, return_inverse=True); wid = wid.ravel(); nw = wid.max() + 1
dW = np.zeros(nw); np.maximum.at(dW, wid, need)
W = wid[I]; rr = np.r_[W[:, 0], W[:, 1], W[:, 2], W[:, 1], W[:, 2], W[:, 0]]; cc = np.r_[W[:, 1], W[:, 2], W[:, 0], W[:, 0], W[:, 1], W[:, 2]]
A = coo_matrix((np.ones(len(rr)), (rr, cc)), shape=(nw, nw)).tocsr(); deg = np.asarray(A.sum(1)).ravel() + 1e-9
d = dW.copy()
for it in range(12):
    d = np.maximum(dW, (A @ d) / deg * .85)
disp = d[wid]
moved = disp > 1e-4
print(f'{path} 後頸埋在頭裡的頂點 {cand.sum()}（最深 {need.max()*1000:.1f} mm）→ 移動 {moved.sum()} 點，平均 {disp[moved].mean()*1000 if moved.any() else 0:.1f} mm')
if APPLY and moved.any():
    u = (P - ctr) / np.maximum(r, 1e-9)[:, None]
    P2 = (P + u * disp[:, None]).astype(np.float32)
    raw[po:po + P2.nbytes] = P2.tobytes()
    pa['min'] = P2.min(0).tolist(); pa['max'] = P2.max(0).tolist()
    j['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(bytes(raw)).decode()
    json.dump(j, open(path, 'w'), separators=(',', ':')); print('已寫入', path)
