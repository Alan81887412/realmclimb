# 把 Meshy 模型轉成網頁地圖用的輕量 glTF（.json，幾何內嵌、貼圖外部 jpg）
# 用法：python3 web_model.py in.glb out_dir NAME --tex 2048 [--target 150000] [--uri m/]
# - 幾何量化（KHR_mesh_quantization）：位置 int16、法線/切線 int8、UV uint16 → 每頂點 20 bytes
# - 貼圖：底色 jpg q88、法線 jpg q92；高模的金屬/粗糙圖不用（和低模一樣霧面、不金屬）
# - --target：先減面（tools/decimate.py）
import sys, os, json, base64, io, argparse, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import glbio, decimate, fastsimp
from PIL import Image

ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('name')
ap.add_argument('--tex', type=int, default=2048); ap.add_argument('--ntex', type=int, default=0)
ap.add_argument('--target', type=int, default=0); ap.add_argument('--uri', default='m/')
ap.add_argument('--extra', nargs='*', default=[])
ap.add_argument('--nonrm', action='store_true')  # 遠景：不帶法線貼圖
ap.add_argument('--resmooth', type=float, default=0)  # 12-11：減面後依面法線重算頂點法線，夾角 > 此度數就分開（減面把不同零件的頂點併在一起時，牆面會出現斜條陰影）
ap.add_argument('--post', default='')  # 12-11：減面後、重算法線前，對每個零件呼叫 post(M)（例：A13 欄杆缺口手術 work/a13/a13_gap_lib.py）
ap.add_argument('--slow', action='store_true')  # 用舊的 Python QEM  # 另外合併的小零件 glb（例如 A18_patch）
a = ap.parse_args()

def load(p):
    j, acc, img = glbio.load(p); out = []
    for n in j['nodes']:
        if 'mesh' not in n: continue
        for pr in j['meshes'][n['mesh']]['primitives']:
            at = pr['attributes']
            V = acc(at['POSITION']).astype(np.float64); F = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
            N = acc(at['NORMAL']).astype(np.float64) if 'NORMAL' in at else None
            T = acc(at['TANGENT']).astype(np.float64) if 'TANGENT' in at else None
            UV = acc(at['TEXCOORD_0']).astype(np.float64)
            if 'matrix' in n:
                Mx = np.array(n['matrix']).reshape(4, 4).T; V = V @ Mx[:3, :3].T + Mx[:3, 3]
                if N is not None: N = N @ np.linalg.inv(Mx[:3, :3])
                if not np.allclose(Mx[:3, :3], np.eye(3)): T = None
            elif 'translation' in n or 'scale' in n or 'rotation' in n:
                assert 'rotation' not in n
                s = np.array(n.get('scale', [1, 1, 1])); t = np.array(n.get('translation', [0, 0, 0])); V = V * s + t
            m = j['materials'][pr.get('material', 0)]; pb = m.get('pbrMetallicRoughness', {})
            def im(ti):
                b, mt = img(j['textures'][ti]['source']); return Image.open(io.BytesIO(b))
            col = im(pb['baseColorTexture']['index']) if 'baseColorTexture' in pb else None
            nrm = im(m['normalTexture']['index']) if 'normalTexture' in m else None
            out.append(dict(V=V, F=F, N=N, T=T, UV=UV, col=col, nrm=nrm))
    return out


def resmooth(M, ang):
    V, F = M['V'], M['F']; a_, b_, c_ = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b_ - a_, c_ - a_); ar = np.linalg.norm(fn, axis=1); fu = fn / (ar[:, None] + 1e-20)
    cth = np.cos(np.radians(ang)); nc = len(F) * 3
    cv = F.ravel(); cf = np.repeat(np.arange(len(F)), 3); o = np.argsort(cv, kind='stable'); cs = cv[o]
    st = np.r_[0, np.nonzero(np.diff(cs))[0] + 1, nc]; out = np.zeros((nc, 3))
    for i in range(len(st) - 1):
        g = o[st[i]:st[i + 1]]; fs = cf[g]; U = fu[fs]; W = fn[fs]
        m = (U @ U.T) > cth; out[g] = m.astype(float) @ W
    out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-20
    q = np.round(out * 1000).astype(np.int32)
    key = np.c_[cv, q]; uk, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    src = uk[:, 0]; M['V'] = V[src]; M['UV'] = M['UV'][src]; M['N'] = out[np.unique(inv, return_index=True)[1]]
    if M['T'] is not None: M['T'] = M['T'][src]
    M['F'] = inv.reshape(-1, 3); print('resmooth', ang, 'verts', len(V), '->', len(src))

parts = load(a.src)
totf = sum(len(P['F']) for P in parts)
for M in parts:
  tg = int(round(a.target * len(M['F']) / totf)) if a.target else 0
  if tg and len(M['F']) > tg:
    print('decimate', len(M['F']), '->', tg)
    if a.slow: Fo = decimate.decimate(M['V'], M['F'], tg, log=lambda *x: None)
    else: Fo, er = fastsimp.simplify(M['V'], M['F'], tg, M['UV'], M['N'])
    attrs = [M['V'], M['UV']] + ([M['N']] if M['N'] is not None else []) + ([M['T']] if M['T'] is not None else [])
    F2, at2 = decimate.compact(Fo, *attrs)
    M['F'] = F2; M['V'], M['UV'] = at2[0], at2[1]; k = 2
    if M['N'] is not None: M['N'] = at2[k]; k += 1
    if M['T'] is not None: M['T'] = at2[k]
    print('faces', len(F2), 'verts', len(M['V']))
  if a.post:
    import importlib.util; sp = importlib.util.spec_from_file_location('postmod', a.post); pm = importlib.util.module_from_spec(sp); sp.loader.exec_module(pm)
    pm.post(M); print('post', a.post, 'faces', len(M['F']))
  if a.resmooth: resmooth(M, a.resmooth)

os.makedirs(a.out, exist_ok=True)
chunks = []; views = []; accs = []
def add(data, stride=None, target=None):
    off = sum(len(c) for c in chunks); pad = (-len(data)) % 4; chunks.append(data + b'\0' * pad)
    v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
    if stride: v['byteStride'] = stride
    if target: v['target'] = target
    views.append(v); return len(views) - 1
def acc(arr, ctype, typ, stride=None, target=34962, norm=False, mm=None, count=None):
    vi = add(arr.tobytes(), stride, target); d = {'bufferView': vi, 'componentType': ctype, 'count': count or len(arr), 'type': typ}
    if norm: d['normalized'] = True
    if mm: d['min'], d['max'] = mm
    accs.append(d); return len(accs) - 1

meshes = []; nodes = []; mats = []; images = []; textures = []
def tex(im, fn, q, size):
    if im.mode not in ('RGB',): im = im.convert('RGB')
    if size and im.width > size: im = im.resize((size, size), Image.LANCZOS)
    try: im.save(os.path.join(a.out, fn), quality=q, subsampling=0 if q >= 92 else 2, optimize=True)
    except OSError: im.save(os.path.join(a.out, fn), quality=q, subsampling=0 if q >= 92 else 2)  # 12-12：Pillow 對某些圖 optimize 會報 Suspension not allowed
    images.append({'uri': a.uri + fn}); textures.append({'source': len(images) - 1, 'sampler': 0}); return len(textures) - 1

def addmesh(P, nm, ti_c, ti_n, metal=0.0):
    V, F, N, T, UV = P['V'], P['F'], P['N'], P['T'], P['UV']
    lo, hi = V.min(0), V.max(0); c = (lo + hi) / 2; s = (hi - lo).max() / 2 / 32767
    qv = np.round((V - c) / s).astype(np.int16); qv4 = np.zeros((len(qv), 4), np.int16); qv4[:, :3] = qv
    attrs = {'POSITION': acc(qv4, 5122, 'VEC3', 8, mm=(qv.min(0).tolist(), qv.max(0).tolist()))}
    if N is not None:
        Nn = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12); qn = np.zeros((len(N), 4), np.int8); qn[:, :3] = np.round(Nn * 127)
        attrs['NORMAL'] = acc(qn, 5120, 'VEC3', 4, norm=True)
    if T is not None:
        Tn = T.copy(); Tn[:, :3] /= (np.linalg.norm(T[:, :3], axis=1, keepdims=True) + 1e-12); qt = np.round(np.clip(Tn, -1, 1) * 127).astype(np.int8)
        attrs['TANGENT'] = acc(qt, 5120, 'VEC4', 4, norm=True)
    uvc = np.clip(UV, 0, 1)
    if np.abs(uvc - UV).max() > 1e-4: print('WARN uv outside 0..1', UV.min(0), UV.max(0))
    attrs['TEXCOORD_0'] = acc(np.round(uvc * 65535).astype(np.uint16), 5123, 'VEC2', 4, norm=True)
    idx = F.astype(np.uint16 if len(V) < 65536 else np.uint32).ravel()
    ia = acc(idx, 5123 if idx.dtype == np.uint16 else 5125, 'SCALAR', None, 34963)
    m = {'pbrMetallicRoughness': {'baseColorTexture': {'index': ti_c}, 'metallicFactor': metal, 'roughnessFactor': 1.0}}
    if ti_n is not None: m['normalTexture'] = {'index': ti_n}
    mats.append(m); meshes.append({'primitives': [{'attributes': attrs, 'indices': ia, 'material': len(mats) - 1}]})
    nodes.append({'mesh': len(meshes) - 1, 'name': nm, 'translation': c.tolist(), 'scale': [s, s, s]})

nt = a.ntex or a.tex
for pi, M in enumerate(parts):
    sfx = '' if pi == 0 else '_p%d' % pi
    tc = tex(M['col'], a.name + sfx + '_c.jpg', 88, a.tex)
    tn = tex(M['nrm'], a.name + sfx + '_n.jpg', 92, nt) if (M['nrm'] is not None and not a.nonrm) else None
    addmesh(M, a.name + sfx, tc, tn)
for k, ex in enumerate(a.extra):
    for i, P in enumerate(load(ex)):
        c2 = tex(P['col'], f'{a.name}_x{k}{i}_c.jpg', 90, 512)
        n2 = tex(P['nrm'], f'{a.name}_x{k}{i}_n.jpg', 92, 512) if P['nrm'] is not None else None
        addmesh(P, f'{a.name}_x{k}{i}', c2, n2)

bin_ = b''.join(chunks)
j = {'asset': {'version': '2.0', 'generator': 'realmclimb web_model'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
     'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': mats,
     'accessors': accs, 'bufferViews': views, 'images': images, 'textures': textures,
     'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
     'buffers': [{'byteLength': len(bin_), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(bin_).decode()}]}
p = os.path.join(a.out, a.name + '.json'); json.dump(j, open(p, 'w'), separators=(',', ':'))
tot = os.path.getsize(p) + sum(os.path.getsize(os.path.join(a.out, im['uri'].split('/')[-1])) for im in images)
print(a.name, 'faces', sum(len(P['F']) for P in parts), 'json %.2fMB total %.2fMB' % (os.path.getsize(p) / 1e6, tot / 1e6))
