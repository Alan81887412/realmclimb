# 用法：python3 -I npc_lod.py 輸入.json 輸出.json [近面數=10000] [遠面數=3000]
# 12-13：NPC／角色綁骨模型（地圖用 glTF JSON，內嵌 base64）減面＋遠景分級
# - meshoptimizer 減面：新三角形只用原本的頂點 → 骨架權重、UV、法線原樣保留，動作不會扭曲
# - 近景（約 1 萬面）取代原網格；遠景（約 3000 面）另開一個網格，共用同一組頂點和骨架，只多一組索引（幾十 KB）
# - 只留近景用到的頂點；權重改存 uint8（正規化），每頂點省 12 bytes
import sys, json, base64, numpy as np
sys.path.insert(0, '/home/claude/tools'); from fastsimp import simplify
src, dst = sys.argv[1], sys.argv[2]; TN = int(sys.argv[3]) if len(sys.argv) > 3 else 10000; TF = int(sys.argv[4]) if len(sys.argv) > 4 else 3000
d = json.load(open(src)); buf = base64.b64decode(d['buffers'][0]['uri'].split(',', 1)[1])
CT = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5122: np.int16, 5120: np.int8}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def get(ai):
    a = d['accessors'][ai]; v = d['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or n * dt.itemsize
    return np.ndarray((a['count'], n), dt, buffer=buf, offset=off, strides=(st, dt.itemsize)).copy()   # 12-13：支援交錯排列（怪物模型）
assert len(d['meshes']) == 1 and len(d['meshes'][0]['primitives']) == 1
pr = d['meshes'][0]['primitives'][0]; at = {k: get(v) for k, v in pr['attributes'].items()}; F0 = get(pr['indices']).reshape(-1, 3)
V = at['POSITION'].astype(np.float32); f0 = len(F0)
Fn, en = simplify(V, F0, TN, UV=at.get('TEXCOORD_0'), N=at.get('NORMAL'), wuv=1.0, wn=0.5) if f0 > TN * 1.05 else (F0.astype(np.int64), 0)
Ff, ef = simplify(V, Fn, TF, UV=at.get('TEXCOORD_0'), N=at.get('NORMAL'), wuv=1.0, wn=0.5) if TF > 0 else (Fn[:0], 0)   # 遠面數 0＝不做遠景
used = np.unique(Fn); rm = -np.ones(len(V), np.int64); rm[used] = np.arange(len(used)); Fn = rm[Fn]; Ff = rm[Ff]; assert (Ff >= 0).all()
at = {k: v[used] for k, v in at.items()}
if 'WEIGHTS_0' in at and at['WEIGHTS_0'].dtype == np.float32:
    w = at['WEIGHTS_0'].astype(np.float64); w /= w.sum(1, keepdims=True) + 1e-12; q = np.floor(w * 255).astype(np.int64)
    r = 255 - q.sum(1); q[np.arange(len(q)), w.argmax(1)] += r; at['WEIGHTS_0'] = q.astype(np.uint8)
# 重組：圖片在 images[].uri（data URI），buffer 只有幾何
nb = bytearray(); bvs = []; acs = []
def add(arr, typ, ct, target=None, norm=False, mm=False):
    global nb
    while len(nb) % 4: nb += b'\0'
    raw = np.ascontiguousarray(arr).tobytes(); bv = {'buffer': 0, 'byteOffset': len(nb), 'byteLength': len(raw)}
    if target: bv['target'] = target
    nb += raw; bvs.append(bv); ac = {'bufferView': len(bvs) - 1, 'componentType': ct, 'count': int(arr.shape[0]) if typ != 'SCALAR' else int(arr.size), 'type': typ}
    if norm: ac['normalized'] = True
    if mm: ac['min'] = arr.min(0).tolist(); ac['max'] = arr.max(0).tolist()
    acs.append(ac); return len(acs) - 1
CTI = {np.dtype(np.float32): 5126, np.dtype(np.uint8): 5121, np.dtype(np.uint16): 5123, np.dtype(np.int16): 5122, np.dtype(np.int8): 5120}
na = {}
for k, v in at.items():
    na[k] = add(v, {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[v.shape[1]], CTI[v.dtype], 34962, norm=(k == 'WEIGHTS_0' and v.dtype == np.uint8), mm=(k == 'POSITION'))
it = np.uint16 if len(used) < 65535 else np.uint32; itc = 5123 if it == np.uint16 else 5125
iN = add(Fn.astype(it).ravel(), 'SCALAR', itc, 34963); iF = add(Ff.astype(it).ravel(), 'SCALAR', itc, 34963) if TF > 0 else None
# 保留非幾何的 accessor（逆綁定矩陣）
old_ib = d['skins'][0].get('inverseBindMatrices')
if old_ib is not None:
    a = d['accessors'][old_ib]; v = d['bufferViews'][a['bufferView']]; off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    m = np.frombuffer(buf, np.float32, a['count'] * 16, off).reshape(-1, 16); d['skins'][0]['inverseBindMatrices'] = add(m, 'MAT4', 5126)
# 內嵌在 buffer 的圖片照抄
for im in d.get('images', []):
    if 'bufferView' in im:
        v = d['bufferViews'][im['bufferView']]; raw = buf[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
        while len(nb) % 4: nb += b'\0'
        bvs.append({'buffer': 0, 'byteOffset': len(nb), 'byteLength': len(raw)}); nb += raw; im['bufferView'] = len(bvs) - 1
prim = dict(pr); prim['attributes'] = na; prim['indices'] = iN
primF = dict(pr); primF['attributes'] = na; primF['indices'] = iF
d['meshes'] = [{'name': 'Mesh_0', 'primitives': [prim]}] + ([{'name': 'Mesh_0_far', 'primitives': [primF]}] if TF > 0 else [])
mi = [i for i, n in enumerate(d['nodes']) if 'mesh' in n][0]; mn = d['nodes'][mi]
if TF > 0:
    d['nodes'].append({'name': 'Mesh_0_far', 'mesh': 1, 'skin': mn['skin']})
    for n in d['nodes']:
        if mi in n.get('children', []): n['children'].append(len(d['nodes']) - 1)
d['accessors'] = acs; d['bufferViews'] = bvs
d['buffers'] = [{'byteLength': len(nb), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(bytes(nb)).decode()}]
json.dump(d, open(dst, 'w'), separators=(',', ':'))
import os
print('%s 面 %d→近 %d／遠 %d 頂點 %d→%d 誤差 %.4f/%.4f 檔案 %.2f→%.2f MB' % (os.path.basename(src), f0, len(Fn), len(Ff), len(V), len(used), en, ef, os.path.getsize(src) / 2**20, os.path.getsize(dst) / 2**20))
