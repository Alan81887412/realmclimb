# 用法：python3 -I hair_tex.py hair.json → 貼圖改成只留明暗（去掉偏藍、偏色）＋去刮痕（中值濾波＋輕微模糊），更新 avgLin
import sys, json, base64, io, numpy as np
from PIL import Image, ImageFilter
p=sys.argv[1]; j=json.load(open(p))
im=Image.open(io.BytesIO(base64.b64decode(j['images'][0]['uri'].split(',',1)[1]))).convert('L')
import os
im=im.filter(ImageFilter.MedianFilter(int(os.environ.get("MED","7"))))
if float(os.environ.get("BLUR","1.0"))>0: im=im.filter(ImageFilter.GaussianBlur(float(os.environ.get("BLUR","1.0"))))
a=np.array(im).astype(float)/255; lin=np.where(a<=0.04045,a/12.92,((a+0.055)/1.055)**2.4)
b=io.BytesIO(); im.convert('RGB').save(b,'JPEG',quality=90); j['images'][0]['uri']='data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
g=float(np.median(lin)); j['extras']['fit']['avgLin']=[round(g,4)]*3
json.dump(j,open(p,'w'),separators=(',',':')); print('avgLin',g)
