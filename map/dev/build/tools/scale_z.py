# 用法：python3 -I scale_z.py in.glb out.glb k   （Meshy 深度做淺時，只拉長 z；法線、切線一併正確換算）
import sys, json, struct, numpy as np
src, dst, k = sys.argv[1], sys.argv[2], float(sys.argv[3])
b = open(src, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); o = 20 + jl
bl = struct.unpack('<I', b[o:o + 4])[0]; bin_ = bytearray(b[o + 8:o + 8 + bl]); done = set()
for m in j['meshes']:
    for pr in m['primitives']:
        for key in ('POSITION', 'NORMAL', 'TANGENT'):
            if key not in pr['attributes']: continue
            ai = pr['attributes'][key]
            if ai in done: continue
            done.add(ai); a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]
            nc = 3 if a['type'] == 'VEC3' else 4; st = bv.get('byteStride', nc * 4); base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
            arr = np.ndarray((a['count'], nc), np.float32, buffer=bin_, offset=base, strides=(st, 4))
            if key == 'POSITION': arr[:, 2] *= k
            else:
                v = arr[:, :3].astype(np.float64); v[:, 2] = v[:, 2] / k if key == 'NORMAL' else v[:, 2] * k
                arr[:, :3] = (v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-12)).astype(np.float32)
            if 'min' in a: a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
js = json.dumps(j, ensure_ascii=False).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_))
print('ok', dst, k)
