# GLB → 內嵌 base64 的 glTF JSON（捏臉網頁讀這種），預設拿掉動畫
import sys, json, struct, base64
src, dst = sys.argv[1], sys.argv[2]
b = open(src,'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+jl]); o = 20+jl
bl = struct.unpack('<I', b[o:o+4])[0]; buf = b[o+8:o+8+bl]
j.pop('animations', None)
j['buffers'] = [{'byteLength': len(buf), 'uri': 'data:application/octet-stream;base64,'+base64.b64encode(buf).decode()}]
json.dump(j, open(dst,'w'), separators=(',',':')); print('->', dst)
