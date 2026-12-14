# 用法：python3 -I hair_pack.py 頭髮.glb fit.json 輸出.json [axis_k=1.08,1.05,1.10] [offset=0,0.005,-0.02] [法線圖邊長=2048] [飾品.npz]
# 12-09：給飾品 npz（hair_acc.py）時，多寫一個 _ACC 屬性（r,g,b 0-1 sRGB, 旗標）：髮繩、髮圈不跟髮色變
# 把 Meshy 去頭後的頭髮低模（含法線貼圖）套到捏臉底模的座標：
#   位置 = (p − 假人耳中心) × 縮放 × 軸向 + 底模耳中心 + 偏移
# 法線、切線跟著換算；法線貼圖轉 JPEG（品質 92）縮小檔案；輸出成捏臉頁用的 glTF JSON（資料內嵌）。
# 不加任何程式效果：頭髮的髮束、髮絲紋全部來自模型本身和 Meshy 法線貼圖。
import sys, io, json, base64
sys.path.insert(0, '/home/claude/tools')
import glbio, numpy as np
from PIL import Image

src, fitf, dst = sys.argv[1:4]
fit = json.load(open(fitf))
k = np.array([float(x) for x in sys.argv[4].split(',')]) if len(sys.argv) > 4 and sys.argv[4] != '-' else np.array(fit['axis_k'])
off = np.array([float(x) for x in sys.argv[5].split(',')]) if len(sys.argv) > 5 and sys.argv[5] != '-' else np.array(fit.get('offset', [0, 0, 0]))
NR = int(sys.argv[6]) if len(sys.argv) > 6 and sys.argv[6] != '-' else 2048
ACC = np.load(sys.argv[7]) if len(sys.argv) > 7 else None
s = fit['scale']; d = np.array(fit['dummy_ear_center']); b = np.array(fit['base_ear_center'])

j, acc, img = glbio.load(src)
pr = j['meshes'][0]['primitives'][0]; A = pr['attributes']
P = acc(A['POSITION']).astype(np.float32); N = acc(A['NORMAL']).astype(np.float32)
T = acc(A['TANGENT']).astype(np.float32) if 'TANGENT' in A else None
UV = acc(A['TEXCOORD_0']).astype(np.float32); I = acc(pr['indices']).astype(np.uint32)
S = s * k
P2 = ((P - d) * S + b + off).astype(np.float32)
N2 = N / S; N2 /= np.linalg.norm(N2, axis=1, keepdims=True) + 1e-12
if T is not None:
    t3 = T[:, :3] * S; t3 /= np.linalg.norm(t3, axis=1, keepdims=True) + 1e-12
    T2 = np.concatenate([t3, T[:, 3:4]], 1).astype(np.float32)

mat = j['materials'][pr.get('material', 0)]
ni = mat['normalTexture']['index']
nimg = Image.open(io.BytesIO(img(j['textures'][ni]['source'])[0])).convert('RGB')
if nimg.size[0] > NR: nimg = nimg.resize((NR, NR), Image.LANCZOS)
nb = io.BytesIO(); nimg.save(nb, 'JPEG', quality=92); nb = nb.getvalue()

bins = []; views = []; accs = []
def add(arr, target=None, typ=None, ctype=5126, minmax=False):
    raw = arr.tobytes(); off_ = sum(len(x) for x in bins)
    bins.append(raw + b'\0' * ((-len(raw)) % 4))
    v = {'buffer': 0, 'byteOffset': off_, 'byteLength': len(raw)}
    if target: v['target'] = target
    views.append(v)
    if typ is None: return len(views) - 1
    a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': int(arr.shape[0]), 'type': typ}
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1

attrs = {'POSITION': add(P2, 34962, 'VEC3', minmax=True), 'NORMAL': add(N2.astype(np.float32), 34962, 'VEC3'), 'TEXCOORD_0': add(UV, 34962, 'VEC2')}
if T is not None: attrs['TANGENT'] = add(T2, 34962, 'VEC4')
if ACC is not None:
    fl = ACC['flag'].astype(np.float32); assert len(fl) == len(P), '飾品旗標和頂點數不合'
    attrs['_ACC'] = add(np.concatenate([np.tile(ACC['col'] / 255.0, (len(P), 1)), fl[:, None]], 1).astype(np.float32), 34962, 'VEC4')
ind = add(I.reshape(-1), 34963, 'SCALAR', 5125)
imv = add(np.frombuffer(nb, np.uint8))
buf = b''.join(bins)
G = {'asset': {'version': '2.0', 'generator': 'hair_pack'},
     'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': 'hair'}],
     'meshes': [{'primitives': [{'attributes': attrs, 'indices': ind, 'material': 0}]}],
     'materials': [{'pbrMetallicRoughness': {'baseColorFactor': [0.4, 0.28, 0.18, 1], 'metallicFactor': 0, 'roughnessFactor': 0.75},
                    'normalTexture': {'index': 0}, 'doubleSided': True}],
     'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{}],
     'images': [{'bufferView': imv, 'mimeType': 'image/jpeg'}],
     'accessors': accs, 'bufferViews': views,
     'buffers': [{'byteLength': len(buf), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(buf).decode()}]}
json.dump(G, open(dst, 'w'), separators=(',', ':'))
print(dst, '面數', len(I) // 3, '頂點', len(P), '法線圖 %dKB' % (len(nb) // 1024), '檔案 %.1f MB' % (len(json.dumps(G)) / 1e6), 'k', k.tolist(), 'off', off.tolist())
