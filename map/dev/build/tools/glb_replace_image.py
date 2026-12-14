# 換掉 GLB 裡某一張貼圖（其他資料不動，後面的 bufferView 位移跟著調）
import json, struct
def replace_image(src, dst, img_index, data, mime='image/png'):
    b=open(src,'rb').read(); jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl]); o=20+jl
    bl=struct.unpack('<I',b[o:o+4])[0]; bin_=bytearray(b[o+8:o+8+bl])
    vi=j['images'][img_index]['bufferView']; v=j['bufferViews'][vi]; off=v.get('byteOffset',0); old=v['byteLength']
    pad=(-len(data))%4; new=data+b'\0'*pad; delta=len(new)-(old+((-old)%4))
    end=off+old+((-old)%4)
    bin_=bin_[:off]+new+bin_[end:]
    v['byteLength']=len(data)
    for k,w in enumerate(j['bufferViews']):
        if k!=vi and w.get('byteOffset',0)>=end: w['byteOffset']=w.get('byteOffset',0)+delta
    j['buffers'][0]['byteLength']=len(bin_); j['images'][img_index]['mimeType']=mime
    js=json.dumps(j,separators=(',',':')).encode(); js+=b' '*((-len(js))%4)
    out=b'glTF'+struct.pack('<II',2,12+8+len(js)+8+len(bin_))+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(bin_))+b'BIN\0'+bytes(bin_)
    open(dst,'wb').write(out)
