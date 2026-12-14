# 用法：python3 -I hair_smooth.py in.json out.json 次數 → Taubin 平滑（先把同位置的頂點焊在一起算，不會裂開），重算法線
import sys, json, base64, numpy as np
src,dst,it=sys.argv[1],sys.argv[2],int(sys.argv[3])
j=json.load(open(src)); b=bytearray(base64.b64decode(j['buffers'][0]['uri'].split(',',1)[1])); A=j['accessors']; V=j['bufferViews']
pr=j['meshes'][0]['primitives'][0]; at=pr['attributes']
def view(i,dt,n): a=A[i]; v=V[a['bufferView']]; return np.frombuffer(b,dt,count=a['count']*n,offset=v['byteOffset']).reshape(a['count'],n)
P=view(at['POSITION'],np.float32,3).astype(np.float64); I=view(pr['indices'],np.uint32,1).reshape(-1,3).astype(np.int64)
key=np.round(P/1e-5).astype(np.int64); _,wid,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
W=P[wid].copy(); T=inv[I]
e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]); e=np.concatenate([e,e[:,::-1]]); e=np.unique(e,axis=0)
deg=np.bincount(e[:,0],minlength=len(W)).astype(np.float64); deg[deg==0]=1
def lap(X): s=np.zeros_like(X); np.add.at(s,e[:,0],X[e[:,1]]); return s/deg[:,None]-X
for _ in range(it):
    W=W+0.5*lap(W); W=W-0.53*lap(W)
Pn=W[inv]
# 法線：面法線面積加權，依焊接後的點平均（平滑著色）
fn=np.cross(W[T[:,1]]-W[T[:,0]],W[T[:,2]]-W[T[:,0]]); vn=np.zeros_like(W)
for k in range(3): np.add.at(vn,T[:,k],fn)
vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12; Nn=vn[inv]
view(at['POSITION'],np.float32,3)[:]=Pn.astype(np.float32); view(at['NORMAL'],np.float32,3)[:]=Nn.astype(np.float32)
A[at['POSITION']]['min']=Pn.min(0).tolist(); A[at['POSITION']]['max']=Pn.max(0).tolist()
j['buffers'][0]['uri']='data:application/octet-stream;base64,'+base64.b64encode(bytes(b)).decode()
json.dump(j,open(dst,'w'),separators=(',',':')); print('welded',len(W),'of',len(P),'moved avg',float(np.linalg.norm(Pn-P,axis=1).mean()))
