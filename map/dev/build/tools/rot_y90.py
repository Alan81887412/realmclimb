# 用法：python3 -I rot_y90.py in.glb out.glb
# Meshy 把正面做成朝 −X 時（P1、P3、P3c）：繞 Y 軸轉 90°，讓正面朝 +Z：x′=z、z′=−x（純旋轉，不鏡像）
# 直接改 GLB 二進位裡的 POSITION／NORMAL／TANGENT，其他（貼圖、材質、UV、切線 w）原封不動
import sys, json, struct, numpy as np
src, dst = sys.argv[1], sys.argv[2]
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); o = 20 + jl
bl = struct.unpack('<I', b[o:o + 4])[0]; bin_ = bytearray(b[o + 8:o + 8 + bl])
done = set()
for m in j['meshes']:
    for pr in m['primitives']:
        for k in ('POSITION', 'NORMAL', 'TANGENT'):
            if k not in pr['attributes']: continue
            ai = pr['attributes'][k]
            if ai in done: continue
            done.add(ai); a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]
            assert a['componentType'] == 5126 and 'sparse' not in a
            nc = 3 if a['type'] == 'VEC3' else 4
            st = bv.get('byteStride', nc * 4); base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
            arr = np.ndarray((a['count'], nc), np.float32, buffer=bin_, offset=base, strides=(st, 4))
            x = arr[:, 0].copy(); arr[:, 0] = arr[:, 2]; arr[:, 2] = -x
            if 'min' in a:
                a['min'] = [float(v) for v in arr.min(0)]; a['max'] = [float(v) for v in arr.max(0)]
js = json.dumps(j, ensure_ascii=False).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js \
      + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)
open(dst, 'wb').write(out); print('ok', dst, 'accessors', sorted(done))
