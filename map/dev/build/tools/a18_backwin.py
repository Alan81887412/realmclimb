# A18 背面窗貼片改用「模型自己的側面窗」（已改好玻璃色的低模貼圖）投影出來，顏色、質感才會跟側面窗一致
import sys,io; sys.path.insert(0,'/home/claude/tools'); import glbio, numpy as np, texmap, trimesh
from PIL import Image, ImageFilter
from scipy import ndimage
j,acc,img=glbio.load('/home/claude/meshy_out/A18_重繪/A18_low_baked_glass.glb'); pr=j['meshes'][0]['primitives'][0]
P=acc(pr['attributes']['POSITION']);U=acc(pr['attributes']['TEXCOORD_0']);I=acc(pr['indices']).reshape(-1,3).astype(np.int64)
tex=np.array(Image.open(io.BytesIO(img(1)[0])).convert('RGB')); R=tex.shape[0]
pos,nrm,mask=texmap.texmap(P,U,I,R)
Z0,Z1,Y0,Y1=-0.24,0.24,-0.70,-0.22; G=320; GH=int(G*(Y1-Y0)/(Z1-Z0))
s=mask&(nrm[...,0]>0.7)&(pos[...,0]>0.45)&(pos[...,2]>Z0)&(pos[...,2]<Z1)&(pos[...,1]>Y0)&(pos[...,1]<Y1)
q=pos[s]; c=tex[s]
gi=((Y1-q[:,1])/(Y1-Y0)*(GH-1)).astype(int); gj=((q[:,2]-Z0)/(Z1-Z0)*(G-1)).astype(int)
dep=np.full((GH,G),-1.0); col=np.zeros((GH,G,3))
o=np.argsort(q[:,0])            # 由後往前寫，最後留下最前面的表面
dep[gi[o],gj[o]]=q[o,0]; col[gi[o],gj[o]]=c[o]
has=dep>0
# 補洞：最近有值的格子
ind=ndimage.distance_transform_edt(~has,return_distances=False,return_indices=True)
dep=dep[tuple(ind)]; col=col[tuple(ind)]
# 遮罩：石框／窗台（深度 >0.535）＋窗洞（<0.5125 的窗格與中間窗櫺）→ 取最大連通塊、補洞
m=(dep>0.535)|(dep<0.5125)
lab,n=ndimage.label(m); sz=ndimage.sum(m,lab,range(1,n+1)); m=lab==(np.argmax(sz)+1)
m=ndimage.binary_fill_holes(m); m=ndimage.binary_opening(m,iterations=2)
ys,xs=np.where(m); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
im=Image.fromarray(col[y0:y1,x0:x1].astype(np.uint8)).convert('RGBA')
im.putalpha(Image.fromarray((m[y0:y1,x0:x1]*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)))
im.save('/home/claude/meshy_out/A18_重繪/A18_背面窗_貼圖.png')
W=(x1-x0)/G*(Z1-Z0); H=(y1-y0)/GH*(Y1-Y0); yc=Y1-(y0+y1)/2/GH*(Y1-Y0)
print('window decal %.3fx%.3f center y %.3f'%(W,H,yc))
np.save('/tmp/a18_backwin.npy',np.array([W,H,yc]))
