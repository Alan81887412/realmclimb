# 用法：python3 -I hair_tuck.py 頭髮低模.glb 輸出.glb 頭中心y 頭中心z 內縮量 [圈數=2]
# 頭髮貼頭皮的髮型（髮髻、往後梳），低模去頭後髮際線邊緣會留下鋸齒小碎片 →
# 把開放邊界（只屬於一個三角形的邊）上的頂點往頭中心推進去，第二圈推一半，讓鋸齒邊藏進底模頭皮下。
import sys, json, struct, numpy as np
src,dst,yc,zc,amt=sys.argv[1],sys.argv[2],float(sys.argv[3]),float(sys.argv[4]),float(sys.argv[5]); rings=int(sys.argv[6]) if len(sys.argv)>6 else 2
b=bytearray(open(src,'rb').read()); jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl]); o=20+jl; bo=o+8
pr=j['meshes'][0]['primitives'][0]
def view(ai,dt,n):
    a=j['accessors'][ai]; bv=j['bufferViews'][a['bufferView']]; assert not bv.get('byteStride') or bv['byteStride']==np.dtype(dt).itemsize*n
    off=bo+bv.get('byteOffset',0)+a.get('byteOffset',0); return off,a['count']
po,pc=view(pr['attributes']['POSITION'],np.float32,3)
P=np.frombuffer(bytes(b[po:po+pc*12]),np.float32).reshape(-1,3).copy()
ia=j['accessors'][pr['indices']]; io_,ic=view(pr['indices'],np.uint32,1)
idt={5125:np.uint32,5123:np.uint16}[ia['componentType']]
I=np.frombuffer(bytes(b[io_:io_+ic*np.dtype(idt).itemsize]),idt).reshape(-1,3).astype(np.int64)
key=np.round(P/1e-6).astype(np.int64); _,w=np.unique(key,axis=0,return_inverse=True); w=w.reshape(-1)
T=w[I]; E=np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1)
eu,ec=np.unique(E,axis=0,return_counts=True); bnd=eu[ec==1]
ring=set(bnd.reshape(-1).tolist()); done=set(); moved=np.zeros(w.max()+1); level=1.0
nb={}
for a,c in eu:
    nb.setdefault(a,[]).append(c); nb.setdefault(c,[]).append(a)
for r in range(rings):
    for v in ring: moved[v]=max(moved[v],amt*level)
    done|=ring; ring={n for v in ring for n in nb.get(v,[]) if n not in done}; level*=0.5
m=moved[w]; ctr=np.stack([np.zeros(len(P)),np.full(len(P),yc),np.full(len(P),zc)],1)
d=ctr-P; d/=np.linalg.norm(d,axis=1,keepdims=True)+1e-9; P2=(P+d*m[:,None]).astype(np.float32)
b[po:po+pc*12]=P2.tobytes(); a=j['accessors'][pr['attributes']['POSITION']]; a['min']=P2.min(0).tolist(); a['max']=P2.max(0).tolist()
js=json.dumps(j,separators=(',',':')).encode(); js+=b' '*((-len(js))%4)
binc=bytes(b[o:]); out=b'glTF'+struct.pack('<II',2,12+8+len(js)+len(binc))+struct.pack('<I',len(js))+b'JSON'+js+binc
open(dst,'wb').write(out); print('邊界頂點',len(set(bnd.reshape(-1).tolist())),'移動頂點',int((moved>0).sum()),'內縮',amt)
