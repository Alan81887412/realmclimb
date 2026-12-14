# 用法：python3 -I cut4.py 圖.png 輸出資料夾 前綴  → 切成四張正方形（正面、左側、背面、右側）
import sys, numpy as np
from PIL import Image
src,out,pre=sys.argv[1:4]
im=Image.open(src).convert('RGB'); a=np.array(im).astype(int)
bgc=np.median(a[:20].reshape(-1,3),axis=0); fg=np.abs(a-bgc).sum(axis=2)>30
col=fg.sum(axis=0)>3; runs=[];s=None
for x,v in enumerate(list(col)+[False]):
    if v and s is None:s=x
    if not v and s is not None:
        if x-s>100:runs.append((s,x))
        s=None
assert len(runs)==4, runs
rows=np.where(fg.sum(axis=1)>3)[0]; y0,y1=rows[0],rows[-1]+1
S=max(max(x1-x0 for x0,x1 in runs),y1-y0)+80
for (x0,x1),n in zip(runs,['1_正面','2_左側_臉朝左','3_背面','4_右側_臉朝右']):
    c=im.crop((x0,y0,x1,y1)); sq=Image.new('RGB',(S,S),tuple(int(v) for v in bgc)); sq.paste(c,((S-c.width)//2,(S-c.height)//2))
    sq.resize((1024,1024),Image.LANCZOS).save(f'{out}/{pre}_{n}.png')
print(runs)
