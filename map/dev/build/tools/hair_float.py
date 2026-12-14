# 用法：python3 -I hair_float.py hN.json 性別(m|f) [--apply]
# 12-10：找出「懸空的髮梢碎片」— 髮束中段被頭包住（在頭皮裡面），只剩尾巴從頭下方冒出來，看起來像飄在空中的黑點
#  做法：頭皮半徑球面格（同 hair_refit）→ 頂點在頭皮內 1.5mm 以上＝看不到；
#        看得到的三角形（至少一點在外）做連通 → 小塊（<2.5% 且 <600 面）且在耳朵高度以下 → 視為懸空碎片，改成退化三角形（不畫）
import sys, json, base64, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
path, sex = sys.argv[1:3]; APPLY = '--apply' in sys.argv
j = json.load(open(path)); raw = bytearray(base64.b64decode(j['buffers'][0]['uri'].split(',', 1)[1]))
pr = j['meshes'][0]['primitives'][0]
def acc(i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    return np.frombuffer(bytes(raw[o:o + a['count'] * n * np.dtype(dt).itemsize]), dt).reshape(-1, n), o, dt
P, _, _ = acc(pr['attributes']['POSITION']); P = P.astype(np.float64)
Ia, io_, idt = acc(pr['indices']); I = Ia.reshape(-1, 3).astype(np.int64)
hz = np.load(f'/home/claude/tools/head_{sex}.npz'); OP = hz['P'].astype(np.float64); H = json.loads(str(hz['H']))
ctr = np.array([H['cx'], H['noseY'] + 0.09, np.median(OP[OP[:, 1] > H['noseY'], 2])])
BA = 4.0; NA = int(360 / BA); NE = int(180 / BA)
def sph(X):
    v = X - ctr; r = np.linalg.norm(v, axis=1); az = np.degrees(np.arctan2(v[:, 0], v[:, 2])); el = np.degrees(np.arcsin(np.clip(v[:, 1] / r, -1, 1))); return r, az, el
def cell(X):
    r, az, el = sph(X); return r, np.clip(((el + 90) // BA).astype(int), 0, NE - 1) * NA + ((az + 180) // BA).astype(int) % NA
rs, ks = cell(OP); G = np.full(NE * NA, np.nan)
o = np.argsort(ks); ks2 = ks[o]; rs2 = rs[o]; st = np.searchsorted(ks2, np.arange(NE * NA)); en = np.searchsorted(ks2, np.arange(NE * NA), 'right')
for q in range(NE * NA):
    if en[q] - st[q] >= 3: G[q] = np.percentile(rs2[st[q]:en[q]], 50)   # 中位數：頭皮表面（不是最外圍）
rv, kv = cell(P); inside = ~np.isnan(G[kv]) & (rv < G[kv] - 0.0015)
vis = ~inside[I].all(1)
key = np.round(P / 1e-5).astype(np.int64); _, wid = np.unique(key, axis=0, return_inverse=True); wid = wid.ravel()
W = wid[I[vis]]; nv = wid.max() + 1
r_ = np.r_[W[:, 0], W[:, 1], W[:, 2]]; c_ = np.r_[W[:, 1], W[:, 2], W[:, 0]]
k, lab = connected_components(coo_matrix((np.ones(len(r_)), (r_, c_)), shape=(nv, nv)), directed=False)
fl = lab[W[:, 0]]; cnt = np.bincount(fl, minlength=k); tot = vis.sum()
earY = H['noseY'] + 0.02
visidx = np.nonzero(vis)[0]; kill = []
for ci in np.nonzero(cnt)[0]:
    if cnt[ci] >= min(600, .025 * tot): continue
    tris = visidx[fl == ci]; cy = P[I[tris]].reshape(-1, 3)[:, 1].mean()
    if cy < earY: kill.append(tris)
kill = np.concatenate(kill) if kill else np.zeros(0, int)
print(f'{path} 頭皮內頂點 {inside.mean()*100:.1f}%  看得到的塊 {k}（最大 {cnt.max()} 面）→ 懸空碎片 {len(kill)} 面')
if APPLY and len(kill):
    I2 = I.copy(); I2[kill] = I2[kill][:, :1]   # 三個頂點都一樣 → 退化三角形，不會畫出來
    raw[io_:io_ + I2.size * np.dtype(idt).itemsize] = I2.astype(idt).tobytes()
    j['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(bytes(raw)).decode()
    json.dump(j, open(path, 'w'), separators=(',', ':')); print('已寫入', path)
