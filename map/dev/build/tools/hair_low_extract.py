# 用法：python3 -I hair_low_extract.py 高模.glb 低模.glb 輸出.glb
# Meshy 7.5「附加低模」沒有顏色貼圖 → 用高模的貼圖顏色判斷每個低模頂點是頭髮還是淺藍假人頭（最近點），
# 刪掉假人頭與小碎片，保留低模的 UV、切線與法線貼圖，輸出只有頭髮的 GLB；並印出假人頭量測值
import sys, io, json; sys.path.insert(0,'/home/claude/tools')
import glbio, numpy as np
from PIL import Image
from scipy.spatial import cKDTree
hi,lo,dst=sys.argv[1:4]
j,acc,img=glbio.load(hi); pr=j['meshes'][0]['primitives'][0]; A=pr['attributes']
P=acc(A['POSITION']); UV=acc(A['TEXCOORD_0'])
mat=j['materials'][pr.get('material',0)]; ci=mat['pbrMetallicRoughness']['baseColorTexture']['index']
tex=np.array(Image.open(io.BytesIO(img(j['textures'][ci]['source'])[0])).convert('RGB')).astype(int); H,W=tex.shape[:2]
c=tex[np.clip((UV[:,1]%1)*H,0,H-1).astype(int),np.clip((UV[:,0]%1)*W,0,W-1).astype(int)]
blue=((c[:,2]-c[:,0])>12)&(c.mean(1)>140)
B=P[blue]; ear=B[(np.abs(B[:,0])>0.75*np.abs(B[:,0]).max())]
jl,accl,imgl=glbio.load(lo); prl=jl['meshes'][0]['primitives'][0]; Al=prl['attributes']
PL=accl(Al['POSITION']); NL=accl(Al['NORMAL']); TL=accl(Al['TANGENT']); UL=accl(Al['TEXCOORD_0']); IL=accl(prl['indices']).reshape(-1,3).astype(np.int64)
d,ix=cKDTree(P).query(PL,k=8)
lb=blue[ix].mean(1)>0.5                       # 低模頂點：最近 8 個高模頂點多數是淺藍 → 假人頭
headtri=lb[IL].sum(1)>=2
# 只有大片相連的淺藍才是假人頭；零星的小塊（頭髮上的反光）還給頭髮，避免挖洞
wk=np.round(PL/1e-5).astype(np.int64); _,wv=np.unique(wk,axis=0,return_inverse=True); wv=wv.reshape(-1)
hp=np.arange(wv.max()+1)
def hf(a):
    while hp[a]!=a: hp[a]=hp[hp[a]]; a=hp[a]
    return a
ht=np.where(headtri)[0]
for t in wv[IL[ht]]:
    a,b,c3=hf(t[0]),hf(t[1]),hf(t[2]); hp[a]=b; hp[hf(c3)]=b
hr=np.array([hf(t[0]) for t in wv[IL[ht]]]); hv,hc=np.unique(hr,return_counts=True)
bigh=hv[hc>=0.02*len(IL)]; small=~np.isin(hr,bigh)
print('淺藍群',len(hv),'假人頭群',len(bigh),'還給頭髮的小塊三角形',int(small.sum()))
headtri[ht[small]]=False
keep=IL[~headtri]
# 去掉小碎片（相連三角形少於 1%）
used=np.unique(keep); rm=-np.ones(len(PL),int); rm[used]=np.arange(len(used)); k=rm[keep]
key=np.round(PL[used]/1e-5).astype(np.int64); _,w=np.unique(key,axis=0,return_inverse=True); w=w.reshape(-1)
par=np.arange(w.max()+1)
def f(a):
    while par[a]!=a: par[a]=par[par[a]]; a=par[a]
    return a
for t in w[k]:
    a,b,c2=f(t[0]),f(t[1]),f(t[2]); par[a]=b; par[f(c2)]=b
r=np.array([f(t[0]) for t in w[k]]); vals,cnt=np.unique(r,return_counts=True); big=vals[cnt>=0.01*len(k)]
k=k[np.isin(r,big)]; used2=np.unique(k); rm2=-np.ones(len(used),int); rm2[used2]=np.arange(len(used2)); k=rm2[k]; vi=used[used2]
print('低模三角形',len(IL),'頭髮',len(k),'碎片群',len(vals),'保留群',len(big))
nimg=imgl(jl['textures'][jl['materials'][0]['normalTexture']['index']]['source'])
# 寫出（加 TANGENT）
import struct
pos=PL[vi]; nrm=NL[vi]; tan=TL[vi]; uv=UL[vi]
chunks=[];views=[];accs=[]
def add(data,target=None):
    off=sum(len(x) for x in chunks); pad=(-len(data))%4; chunks.append(data+b'\0'*pad)
    v={'buffer':0,'byteOffset':off,'byteLength':len(data)}
    if target: v['target']=target
    views.append(v); return len(views)-1
def aa(arr,ct,ty,tg,mm=False):
    v=add(arr.tobytes(),tg); a={'bufferView':v,'componentType':ct,'count':len(arr),'type':ty}
    if mm: a['min']=arr.min(0).tolist(); a['max']=arr.max(0).tolist()
    accs.append(a); return len(accs)-1
at={'POSITION':aa(pos.astype(np.float32),5126,'VEC3',34962,True),'NORMAL':aa(nrm.astype(np.float32),5126,'VEC3',34962),
    'TANGENT':aa(tan.astype(np.float32),5126,'VEC4',34962),'TEXCOORD_0':aa(uv.astype(np.float32),5126,'VEC2',34962)}
ia=aa(k.astype(np.uint32).reshape(-1),5125,'SCALAR',34963)
iv=add(nimg[0])
jj={'asset':{'version':'2.0','generator':'realmclimb-tools'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'hair'}],
 'meshes':[{'primitives':[{'attributes':at,'indices':ia,'material':0}]}],
 'materials':[{'pbrMetallicRoughness':{'baseColorFactor':[0.55,0.33,0.2,1],'metallicFactor':0,'roughnessFactor':0.85},'normalTexture':{'index':0},'doubleSided':False}],
 'textures':[{'source':0,'sampler':0}],'samplers':[{'magFilter':9729,'minFilter':9987}],'images':[{'bufferView':iv,'mimeType':nimg[1]}],
 'accessors':accs,'bufferViews':views,'buffers':[{'byteLength':sum(len(x) for x in chunks)}]}
binb=b''.join(chunks); jb=json.dumps(jj).encode(); jb+=b' '*((-len(jb))%4)
out=struct.pack('<4sII',b'glTF',2,12+8+len(jb)+8+len(binb))+struct.pack('<II',len(jb),0x4E4F534A)+jb+struct.pack('<II',len(binb),0x004E4942)+binb
open(dst,'wb').write(out)
np.save(dst.replace('.glb','_ear.npy'),ear)
print('輸出',dst, len(out)/1e6,'MB', '頭髮 bbox',pos.min(0),pos.max(0))
