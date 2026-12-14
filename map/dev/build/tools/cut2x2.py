# 用法：python3 -I cut2x2.py 圖.png 輸出資料夾 前綴 → 2×2 四格（左上正面、右上左側、左下背面、右下右側）切成同比例的正方形
import sys, numpy as np
from PIL import Image
src,out,pre=sys.argv[1:4]
im=Image.open(src).convert('RGB'); a=np.array(im).astype(int); H,W=a.shape[:2]
bgc=np.median(np.concatenate([a[:10].reshape(-1,3),a[-10:].reshape(-1,3)]),axis=0)
boxes=[]
for (y0,y1,x0,x1) in [(0,H//2,0,W//2),(0,H//2,W//2,W),(H//2,H,0,W//2),(H//2,H,W//2,W)]:
    fg=np.abs(a[y0:y1,x0:x1]-bgc).sum(axis=2)>30
    ys=np.where(fg.sum(1)>3)[0]; xs=np.where(fg.sum(0)>3)[0]
    boxes.append((x0+xs[0],y0+ys[0],x0+xs[-1]+1,y0+ys[-1]+1))
S=max(max(b[2]-b[0],b[3]-b[1]) for b in boxes)+60
for b,n in zip(boxes,['1_正面','2_左側_臉朝左','3_背面','4_右側_臉朝右']):
    c=im.crop(b); sq=Image.new('RGB',(S,S),tuple(int(v) for v in bgc)); sq.paste(c,((S-c.width)//2,(S-c.height)//2))
    sq.resize((1024,1024),Image.LANCZOS).save(f'{out}/{pre}_{n}.png')
print(boxes,S)
