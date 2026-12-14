# A18 西門哨台：Meshy 沒做出的兩側圓徽章、背面窗 → 從核可美術圖裁貼圖，做成補件 A18_patch.glb（和主模型同座標、一起載入）
import numpy as np, trimesh, io
from PIL import Image, ImageFilter
from scipy import ndimage
A=Image.open('/home/claude/approved_art/城鎮/A18_西門巡守站_哨台_2x2.png').convert('RGB')
k=1.903/565; Y=lambda py:0.951-(py-25)*k          # 美術圖像素 → 模型高度（以總高對齊）
side=A.crop((0,627,627,1254)); back=A.crop((627,0,1254,627))
# 1) 徽章：側面圖 (314,286) 半徑 43 px
cx,cy,R=314,286,44
em=side.crop((cx-R,cy-R,cx+R,cy+R)).resize((256,256),Image.LANCZOS)
rim=np.asarray(em)[[4,128,251],[128,4,128]].mean(0)  # 邊緣木色
def disc(r,th):
    m=trimesh.creation.cylinder(radius=r,height=th,sections=48)   # 軸沿 z
    return m
def textured_disc(r,th,img,edge):
    m=disc(r,th); v=m.vertices; n=m.face_normals
    uv=np.c_[0.5+v[:,0]/(2*r),0.5+v[:,1]/(2*r)]
    # 前蓋用貼圖，其它面（邊、背）用邊緣木色 → 把邊色畫進貼圖角落，邊和背的頂點 uv 指到角落
    im=np.asarray(img).copy(); im[:6,:6]=edge
    front=n[:,2]>0.9; fv=np.unique(m.faces[front])
    other=np.setdiff1d(np.arange(len(v)),fv)
    # cylinder 的頂點前後蓋共用邊界點 → 拆開
    m=trimesh.Trimesh(v[m.faces].reshape(-1,3),np.arange(len(m.faces)*3).reshape(-1,3),process=False)
    fn=np.repeat(n,3,0); vv=m.vertices
    uv=np.c_[0.5+vv[:,0]/(2*r),0.5-vv[:,1]/(2*r)]
    uv[fn[:,2]<=0.9]=[2/256,2/256]
    uv[:,1]=1-uv[:,1]  # trimesh 匯出會再翻 v
    mat=trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(im),metallicFactor=0,roughnessFactor=0.9)
    m.visual=trimesh.visual.TextureVisuals(uv=uv,material=mat); return m
def place(m,pos,face):
    # face：朝外方向（模型座標）；圓片原本朝 +z
    T=trimesh.geometry.align_vectors([0,0,1],face); m.apply_transform(T); m.apply_translation(pos); return m
r=0.125; th=0.035   # 模型側面上牆：y -0.08～0.17、牆面 x≈0.50 → 徽章置中、頂端不超過牆頂（不然從另一側開口看得到）
parts=[]
for sgn in (1,-1):
    d=textured_disc(r,th,em,rim); parts.append(place(d,[sgn*(0.50+th/2-0.004),0.045,0],[sgn,0,0]))
# 2) 背面窗：背面圖 x 253..375、y 375..490（含窗台）；非木頭的地方＝窗（石框、玻璃、窗台）
x0,x1,y0,y1=250,378,372,493
wc=np.asarray(back.crop((x0,y0,x1,y1))).astype(int)
# 石框和木牆顏色太接近，不能用顏色分 → 照美術圖量的形狀畫遮罩：拱頂（圓心 64,61 半徑 55）＋直邊＋窗台
hh,ww=wc.shape[:2]; yy,xx=np.mgrid[0:hh,0:ww]
msk=(((xx-64)**2+(yy-61)**2<=55**2)&(yy<=61))|((xx>=9)&(xx<=119)&(yy>=61)&(yy<=92))|((xx>=4)&(xx<=124)&(yy>=91)&(yy<=115))
al=Image.fromarray((msk*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
wi=Image.fromarray(wc.astype(np.uint8)).convert('RGBA'); wi.putalpha(al); wi=wi.resize((256,int(256*wc.shape[0]/wc.shape[1])),Image.LANCZOS)
W=(x1-x0)*k; H=(y1-y0)*k
pl=trimesh.Trimesh([[-W/2,-H/2,0],[W/2,-H/2,0],[W/2,H/2,0],[-W/2,H/2,0]],[[0,1,2],[0,2,3]],process=False)
uv=np.array([[0,0],[1,0],[1,1],[0,1]],float)
mat=trimesh.visual.material.PBRMaterial(baseColorTexture=wi,metallicFactor=0,roughnessFactor=0.9,alphaMode='MASK',alphaCutoff=0.5,doubleSided=False)
pl.visual=trimesh.visual.TextureVisuals(uv=uv,material=mat)
parts.append(place(pl,[0,Y((y0+y1)/2),-(0.523+0.008)],[0,0,-1]))
# 12-08 晚：背面窗改用模型自己側面窗投影出來的貼圖（tools/a18_backwin.py），顏色和側面窗一致
parts=parts[:2]
W,H,yc=np.load('/tmp/a18_backwin.npy')
wi=Image.open('/home/claude/meshy_out/A18_重繪/A18_背面窗_貼圖.png')
pl=trimesh.Trimesh([[-W/2,-H/2,0],[W/2,-H/2,0],[W/2,H/2,0],[-W/2,H/2,0]],[[0,1,2],[0,2,3]],process=False)
mat=trimesh.visual.material.PBRMaterial(baseColorTexture=wi,metallicFactor=0,roughnessFactor=0.9,alphaMode='MASK',alphaCutoff=0.5,doubleSided=False)
pl.visual=trimesh.visual.TextureVisuals(uv=np.array([[0,0],[1,0],[1,1],[0,1]],float),material=mat)
parts.append(place(pl,[0,yc,-(0.523+0.008)],[0,0,-1]))
# 12-09 製作人決定：背面窗貼片看起來像畫上去的 → 背面不要窗，補件只留兩側徽章
sc=trimesh.Scene(parts[:2])
sc.export('/home/claude/meshy_out/A18_重繪/A18_patch.glb')
print('ok emblem y 0.045 r %.3f window y %.3f %.3fx%.3f'%(r,Y((y0+y1)/2),W,H))
