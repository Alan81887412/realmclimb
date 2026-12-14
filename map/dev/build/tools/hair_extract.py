# 用法：python3 -I hair_extract.py in.glb out.json [最小碎片三角形數]
# 從 Meshy 的「淺藍假人頭＋頭髮」模型刪掉藍色頭，輸出只有頭髮的 glTF JSON（資料內嵌），並印出假人頭的量測值
import sys, io, json, base64; sys.path.insert(0,'/home/claude/tools')
import glbio, numpy as np
from PIL import Image
src,dst=sys.argv[1],sys.argv[2]; MINC=int(sys.argv[3]) if len(sys.argv)>3 else 20
j,acc,img=glbio.load(src); prim=j['meshes'][0]['primitives'][0]; A=prim['attributes']
P=acc(A['POSITION']); N=acc(A['NORMAL']); UV=acc(A['TEXCOORD_0']); I=acc(prim['indices']).reshape(-1,3).astype(np.int64)
mat=j['materials'][prim.get('material',0)]; ci=mat['pbrMetallicRoughness']['baseColorTexture']['index']; ni=mat.get('normalTexture',{}).get('index')
srcimg=lambda t: img(j['textures'][t]['source'])[0]
tex=np.array(Image.open(io.BytesIO(srcimg(ci))).convert('RGB')).astype(int); H,W=tex.shape[:2]
x=np.clip((UV[:,0]%1)*W,0,W-1).astype(int); y=np.clip((UV[:,1]%1)*H,0,H-1).astype(int); c=tex[y,x]
blue=((c[:,2]-c[:,0])>12)&(c.mean(1)>140)   # 假人頭是「亮的」淺藍；頭髮細溝的陰影偏藍但較暗，不算
B=P[blue]
# 假人頭量測：耳寬（最大半寬）、鼻尖 z、下巴 y（由下往上第一個半寬 > 0.5×耳寬的高度）
earW=float(np.abs(B[:,0]).max()); noseZ=float(B[:,2].max()); ys=np.linspace(B[:,1].min(),B[:,1].max(),80); chinY=None
for yy in ys:
    s=B[np.abs(B[:,1]-yy)<0.03]
    if len(s) and np.abs(s[:,0]).max()>0.5*earW: chinY=float(yy); break
cx=float((B[:,0].max()+B[:,0].min())/2)
tb=blue[I].sum(1)>=2
# 只有大片相連的藍色才是假人頭；零星的藍色小塊是頭髮上的反光，還給頭髮
key=np.round(P/1e-5).astype(np.int64); _,winv=np.unique(key,axis=0,return_inverse=True); winv=winv.reshape(-1)
bt=np.where(tb)[0]; W=winv[I[bt]]; par2=np.arange(winv.max()+1)
def f2(a):
    while par2[a]!=a: par2[a]=par2[par2[a]]; a=par2[a]
    return a
for t in W:
    for u,v in ((t[0],t[1]),(t[1],t[2])):
        a_,b_=f2(u),f2(v)
        if a_!=b_: par2[a_]=b_
rt=np.array([f2(t[0]) for t in W]); vals2,cnt2=np.unique(rt,return_counts=True); big=vals2[cnt2>=0.02*len(I)]
headtri=np.zeros(len(I),bool); headtri[bt[np.isin(rt,big)]]=True
print('藍色三角形',len(bt),'判為假人頭',int(headtri.sum()))
keep=I[~headtri]
used=np.unique(keep); rm=-np.ones(len(P),int); rm[used]=np.arange(len(used)); k=rm[keep]
par=np.arange(len(used))
def f(a):
    while par[a]!=a: par[a]=par[par[a]]; a=par[a]
    return a
wk=winv[used]   # 碎片判斷用「同位置焊在一起」的頂點，避免 UV 接縫把頭髮切成小碎片被誤刪
first={}
for li,wv in enumerate(wk):
    if wv in first: par[li]=first[wv]
    else: first[wv]=li
for t in k:
    for u,v in ((t[0],t[1]),(t[1],t[2])):
        a,b=f(u),f(v)
        if a!=b: par[a]=b
roots=np.array([f(i) for i in range(len(used))]); tr=roots[k[:,0]]
vals,cnt=np.unique(tr,return_counts=True); k=k[np.isin(tr,vals[cnt>=MINC])]
u2=np.unique(k); rm2=-np.ones(len(used),int); rm2[u2]=np.arange(len(u2)); k=rm2[k]
Pv=P[used][u2]; Nv=N[used][u2]; Uv=UV[used][u2]
def jpg(data,q=90):
    im=Image.open(io.BytesIO(data)).convert('RGB').resize((1024,1024),Image.LANCZOS); b=io.BytesIO(); im.save(b,'JPEG',quality=q); return b.getvalue()
bufs=[Pv.astype(np.float32).tobytes(),Nv.astype(np.float32).tobytes(),Uv.astype(np.float32).tobytes(),k.astype(np.uint32).reshape(-1).tobytes()]
bin_=b''.join(bufs); offs=np.cumsum([0]+[len(x) for x in bufs])
views=[{'buffer':0,'byteOffset':int(offs[i]),'byteLength':len(bufs[i])} for i in range(4)]
accs=[{'bufferView':0,'componentType':5126,'count':len(Pv),'type':'VEC3','min':Pv.min(0).tolist(),'max':Pv.max(0).tolist()},
      {'bufferView':1,'componentType':5126,'count':len(Pv),'type':'VEC3'},{'bufferView':2,'componentType':5126,'count':len(Pv),'type':'VEC2'},
      {'bufferView':3,'componentType':5125,'count':int(k.size),'type':'SCALAR'}]
hc=c[~blue]/255.0; lin=np.where(hc<=0.04045,hc/12.92,((hc+0.055)/1.055)**2.4); avgLin=lin.mean(0).round(4).tolist()
images=[{'uri':'data:image/jpeg;base64,'+base64.b64encode(jpg(srcimg(ci))).decode()}]
m={'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0.0,'roughnessFactor':0.9},'doubleSided':True,'name':'hair'}
if ni is not None: images.append({'uri':'data:image/jpeg;base64,'+base64.b64encode(jpg(srcimg(ni),95)).decode()}); m['normalTexture']={'index':1}
out={'asset':{'version':'2.0','generator':'realmclimb hair_extract'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'hair'}],
 'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'TEXCOORD_0':2},'indices':3,'material':0}]}],'materials':[m],
 'accessors':accs,'bufferViews':views,'buffers':[{'byteLength':len(bin_),'uri':'data:application/octet-stream;base64,'+base64.b64encode(bin_).decode()}],
 'images':images,'textures':[{'source':i} for i in range(len(images))],
 'extras':{'fit':{'earW':earW,'noseZ':noseZ,'chinY':chinY,'cx':cx,'avgLin':avgLin}}}
json.dump(out,open(dst,'w'),separators=(',',':'))
import os; print('tris',len(k),'verts',len(Pv),'fit',out['extras']['fit'],os.path.getsize(dst)//1024,'KB')
