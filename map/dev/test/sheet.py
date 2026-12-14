# 把 studio 拍的格子拼成總表：每個（片段, 視角）一列，左邊標名稱與時間
import json,sys,cv2,numpy as np
from PIL import Image,ImageDraw,ImageFont
D=sys.argv[1];OUT=sys.argv[2];S=int(sys.argv[3]) if len(sys.argv)>3 else 200
M=json.load(open(D+'/meta.json'));rows={}
for f,n,v,t in M:rows.setdefault((n,v),[]).append((f,t))
F=ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',16) if False else None
try:F=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',15)
except Exception:F=ImageFont.load_default()
out=[]
for (n,v),L in rows.items():
  ims=[]
  for f,t in L:
    im=cv2.resize(cv2.imread(f),(S,S));pi=Image.fromarray(im[:,:,::-1]);dr=ImageDraw.Draw(pi);dr.text((4,2),'%.2fs'%t,fill=(20,20,20),font=F);ims.append(np.array(pi)[:,:,::-1])
  lab=Image.new('RGB',(150,S),(240,240,240));ImageDraw.Draw(lab).text((6,S//2-20),n+'\n'+v,fill=(0,0,0),font=F)
  out.append(np.hstack([np.array(lab)[:,:,::-1]]+ims))
w=max(r.shape[1] for r in out);out=[np.pad(r,((0,0),(0,w-r.shape[1]),(0,0)),constant_values=255) for r in out]
cv2.imwrite(OUT,np.vstack(out),[cv2.IMWRITE_JPEG_QUALITY,88])
