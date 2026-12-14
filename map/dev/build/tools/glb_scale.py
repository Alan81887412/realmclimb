# 等比縮放有骨架的 GLB（頂點、骨頭位移、逆綁定矩陣、動畫位移一起乘 s），其他資料不動
# 用法：python3 glb_scale.py in.glb out.glb s
import sys, json, struct, numpy as np
src, dst, s = sys.argv[1], sys.argv[2], float(sys.argv[3])
b = open(src, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+jl]); o = 20+jl
bl = struct.unpack('<I', b[o:o+4])[0]; buf = bytearray(b[o+8:o+8+bl])
CT = {5126: np.float32}; NC = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def view(ai):
    a = j['accessors'][ai]; v = j['bufferViews'][a['bufferView']]; assert a['componentType'] == 5126
    off = v.get('byteOffset',0)+a.get('byteOffset',0); n = a['count']*NC[a['type']]; st = v.get('byteStride')
    assert not st or st == NC[a['type']]*4, 'interleaved'
    return np.frombuffer(buf, np.float32, n, off).reshape(a['count'], NC[a['type']]), a
done = set()
def scale_acc(ai, fn):
    if ai in done: return
    done.add(ai); arr, a = view(ai); fn(arr)
    if 'min' in a: a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
for m in j['meshes']:
    for p in m['primitives']:
        def f(x): x[:] *= s
        scale_acc(p['attributes']['POSITION'], f)
        for t in p.get('targets', []):
            if 'POSITION' in t: scale_acc(t['POSITION'], f)
for n in j['nodes']:
    if 'translation' in n: n['translation'] = [v*s for v in n['translation']]
    if 'matrix' in n: raise SystemExit('node matrix not supported')
for sk in j.get('skins', []):
    if 'inverseBindMatrices' in sk:
        def f(x): x[:, 12:15] *= s   # 欄主序：第 13～15 個是位移
        scale_acc(sk['inverseBindMatrices'], f)
for an in j.get('animations', []):
    for ch in an['channels']:
        if ch['target']['path'] == 'translation':
            def f(x): x[:] *= s
            scale_acc(an['samplers'][ch['sampler']]['output'], f)
js = json.dumps(j, separators=(',',':')).encode(); js += b' '*((-len(js)) % 4)
out = b'glTF'+struct.pack('<II', 2, 12+8+len(js)+8+len(buf))+struct.pack('<I', len(js))+b'JSON'+js+struct.pack('<I', len(buf))+b'BIN\0'+bytes(buf)
open(dst, 'wb').write(out); print('scaled', s, '->', dst)
