# 讀寫綁骨 glb 的蒙皮資料（位置、JOINTS_0、WEIGHTS_0、逆綁定矩陣），原地改權重後寫回
import json, struct, numpy as np
CT = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
class Skin:
    def __init__(s, path):
        b = open(path, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; s.j = json.loads(b[20:20 + jl]); o = 20 + jl
        bl = struct.unpack('<I', b[o:o + 4])[0]; s.buf = bytearray(b[o + 8:o + 8 + bl])
    def view(s, ai):
        a = s.j['accessors'][ai]; v = s.j['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
        st = v.get('byteStride'); assert not st or st == n * dt.itemsize, 'interleaved'
        off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(s.buf, dt, a['count'] * n, off).reshape(a['count'], n)
    def prim(s): return s.j['meshes'][0]['primitives'][0]
    def names(s): return [s.j['nodes'][n]['name'].split(':')[-1] for n in s.j['skins'][0]['joints']]
    def jointpos(s):
        M = s.view(s.j['skins'][0]['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        return np.array([np.linalg.inv(m)[:3, 3] for m in M])
    def save(s, path):
        js = json.dumps(s.j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); bb = bytes(s.buf) + b'\0' * (-len(s.buf) % 4)
        out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bb)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bb), 0x004E4942) + bb
        open(path, 'wb').write(out)
