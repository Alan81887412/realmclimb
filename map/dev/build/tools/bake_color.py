# 用法：python3 -I bake_color.py 高模.glb 低模.glb 輸出.glb [貼圖解析度=2048]
# Meshy「附加低模」只有法線貼圖、沒有顏色貼圖 → 把高模的顏色貼圖烤到低模的 UV 上：
# 每個低模貼圖像素 → 低模表面 3D 位置＋面法線 → 附近 16 個高模頂點中「法線同向」且最近的那個 → 取它 UV 的高模顏色；邊緣外擴 8 像素防接縫。
# 法線同向檢查：薄板、重疊瓦片這種正反面很近的地方，不會抓到背面的顏色。最後印出「法線不同向比例」當風險指標。
import sys, io, json, struct; sys.path.insert(0,'/home/claude/tools')
import glbio, numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy import ndimage
hi,lo,dst=sys.argv[1:4]; R=int(sys.argv[4]) if len(sys.argv)>4 else 2048
j,acc,img=glbio.load(hi); pr=j['meshes'][0]['primitives'][0]
P=acc(pr['attributes']['POSITION']); UV=acc(pr['attributes']['TEXCOORD_0'])
ci=j['materials'][pr.get('material',0)]['pbrMetallicRoughness']['baseColorTexture']['index']
tex=np.array(Image.open(io.BytesIO(img(j['textures'][ci]['source'])[0])).convert('RGB')); TH,TW=tex.shape[:2]
jl,accl,imgl=glbio.load(lo); pl=jl['meshes'][0]['primitives'][0]
PL=accl(pl['attributes']['POSITION']); UL=accl(pl['attributes']['TEXCOORD_0']); IL=accl(pl['indices']).reshape(-1,3).astype(np.int64)
# 低模 UV 三角形點陣化
pos=np.zeros((R,R,3),np.float32); nrm=np.zeros((R,R,3),np.float32); mask=np.zeros((R,R),bool)
uvp=UL*R; uvp[:,1]=UL[:,1]*R   # glTF UV 的 v 向下：像素列 = v*R
for t in IL:
    a,b,c=uvp[t]; x0=int(max(0,np.floor(min(a[0],b[0],c[0])))); x1=int(min(R-1,np.ceil(max(a[0],b[0],c[0]))))
    y0=int(max(0,np.floor(min(a[1],b[1],c[1])))); y1=int(min(R-1,np.ceil(max(a[1],b[1],c[1]))))
    if x1<x0 or y1<y0: continue
    xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
    v0=b-a; v1=c-a; d=v0[0]*v1[1]-v1[0]*v0[1]
    if abs(d)<1e-12: continue
    px=xs-a[0]; py=ys-a[1]; l1=(px*v1[1]-v1[0]*py)/d; l2=(v0[0]*py-px*v0[1])/d; l0=1-l1-l2
    ins=(l0>=-0.02)&(l1>=-0.02)&(l2>=-0.02)
    if not ins.any(): continue
    q=(l0[...,None]*PL[t[0]]+l1[...,None]*PL[t[1]]+l2[...,None]*PL[t[2]])
    yy=(ys[ins]-0.5).astype(int); xx=(xs[ins]-0.5).astype(int)
    fn=np.cross(PL[t[1]]-PL[t[0]],PL[t[2]]-PL[t[0]]); fn=fn/(np.linalg.norm(fn)+1e-12)
    pos[yy,xx]=q[ins]; nrm[yy,xx]=fn; mask[yy,xx]=True
IH=acc(pr['indices']).reshape(-1,3).astype(np.int64)
FN=np.cross(P[IH[:,1]]-P[IH[:,0]],P[IH[:,2]]-P[IH[:,0]]); VN=np.zeros_like(P)
for k in range(3): np.add.at(VN,IH[:,k],FN)
VN/=np.linalg.norm(VN,axis=1,keepdims=True)+1e-12
pts=pos[mask]; pn=nrm[mask]; dd,nb=cKDTree(P).query(pts,k=16)
ok=(VN[nb]*pn[:,None,:]).sum(2)>0.2
first=np.where(ok.any(1),ok.argmax(1),0); ix=nb[np.arange(len(nb)),first]
bad=(~ok[:,0]).mean(); none=(~ok.any(1)).mean()
u=UV[ix]; col=tex[np.clip((u[:,1]%1)*TH,0,TH-1).astype(int),np.clip((u[:,0]%1)*TW,0,TW-1).astype(int)]
out=np.zeros((R,R,3),np.uint8); out[mask]=col
# 外擴防接縫
dist,(iy,ix2)=ndimage.distance_transform_edt(~mask,return_indices=True)
fill=dist<=8; out[fill&~mask]=out[iy[fill&~mask],ix2[fill&~mask]]
buf=io.BytesIO(); Image.fromarray(out).save(buf,'PNG',optimize=True); png=buf.getvalue()
# 寫回低模 GLB：加一張圖、一個 texture、材質掛 baseColorTexture
b=open(lo,'rb').read(); jlen=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+jlen]); o=20+jlen
blen=struct.unpack('<I',b[o:o+4])[0]; BIN=bytearray(b[o+8:o+8+blen]); BIN+=b'\0'*((-len(BIN))%4)
off=len(BIN); BIN+=png; BIN+=b'\0'*((-len(BIN))%4)
J['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(png)})
J.setdefault('images',[]).append({'bufferView':len(J['bufferViews'])-1,'mimeType':'image/png'})
J.setdefault('samplers',[{}]); J.setdefault('textures',[]).append({'source':len(J['images'])-1,'sampler':0})
m=J['materials'][pl.get('material',0)]; m.setdefault('pbrMetallicRoughness',{})['baseColorTexture']={'index':len(J['textures'])-1}
m['pbrMetallicRoughness']['baseColorFactor']=[1,1,1,1]
J['buffers'][0]['byteLength']=len(BIN)
js=json.dumps(J,separators=(',',':')).encode(); js+=b' '*((-len(js))%4)
open(dst,'wb').write(b'glTF'+struct.pack('<II',2,12+8+len(js)+8+len(BIN))+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(BIN))+b'BIN\0'+bytes(BIN))
Image.fromarray(out).resize((512,512)).save(dst.replace('.glb','_tex預覽.png'))
print('烤色完成',dst,'最近頂點法線不同向 %.2f%%（已改抓同向）'%(bad*100),'找不到同向 %.3f%%'%(none*100),'像素覆蓋 %.1f%%'%(mask.mean()*100),'大小 %.1f MB'%(len(BIN)/1e6))
