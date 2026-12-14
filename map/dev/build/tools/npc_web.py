# 用法：python3 -I npc_web.py 綁骨.glb 輸出.json [貼圖邊長=1024]
# NPC 綁骨模型 → 地圖用的 glTF JSON（內嵌 base64）：拿掉動畫、顏色貼圖與法線貼圖縮成 JPG、拿掉金屬粗糙度貼圖
import sys, json, struct, base64, io
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]; S = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
b = open(src, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); o = 20 + jl
bl = struct.unpack('<I', b[o:o + 4])[0]; buf = b[o + 8:o + 8 + bl]
j.pop('animations', None)
used = {}
for m in j.get('materials', []):
    pb = m.get('pbrMetallicRoughness', {})
    if 'baseColorTexture' in pb: used[j['textures'][pb['baseColorTexture']['index']]['source']] = 'c'
    if 'normalTexture' in m: used[j['textures'][m['normalTexture']['index']]['source']] = 'n'
    pb.pop('metallicRoughnessTexture', None); pb['metallicFactor'] = 0; pb['roughnessFactor'] = 1
    m.pop('occlusionTexture', None); m.pop('emissiveTexture', None)
# 重組 buffer：非圖片的 bufferView 照抄，用到的圖片重新編碼，沒用到的圖片丟掉
img_bv = {im['bufferView']: i for i, im in enumerate(j.get('images', []))}
nb = bytearray(); newbv = []; remap = {}
for i, bv in enumerate(j['bufferViews']):
    if i in img_bv:
        ii = img_bv[i]
        if ii not in used: continue
        im = Image.open(io.BytesIO(buf[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB')
        if max(im.size) > S: im = im.resize((S, S), Image.LANCZOS)
        out = io.BytesIO(); im.save(out, 'JPEG', quality=88 if used[ii] == 'c' else 92); data = out.getvalue()
        j['images'][ii] = {'bufferView': None, 'mimeType': 'image/jpeg'}
    else:
        data = buf[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    while len(nb) % 4: nb.append(0)
    nv = {k: v for k, v in bv.items() if k not in ('byteOffset', 'byteLength', 'buffer')}
    nv.update(buffer=0, byteOffset=len(nb), byteLength=len(data)); remap[i] = len(newbv); newbv.append(nv); nb += data
    if i in img_bv: j['images'][img_bv[i]]['bufferView'] = remap[i]
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
# 沒用到的圖片：換成 1x1，保留索引
for ii, im in enumerate(j.get('images', [])):
    if ii not in used:
        out = io.BytesIO(); Image.new('RGB', (1, 1), (128, 128, 255)).save(out, 'JPEG'); data = out.getvalue()
        while len(nb) % 4: nb.append(0)
        newbv.append({'buffer': 0, 'byteOffset': len(nb), 'byteLength': len(data)}); nb += data
        j['images'][ii] = {'bufferView': len(newbv) - 1, 'mimeType': 'image/jpeg'}
j['bufferViews'] = newbv
j['buffers'] = [{'byteLength': len(nb), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(bytes(nb)).decode()}]
json.dump(j, open(dst, 'w'), separators=(',', ':')); print('->', dst, round(len(nb) / 1e6, 2), 'MB')
