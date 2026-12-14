# 把 GLB 的所有貼圖縮到指定邊長（顏色存 JPG q92、法線/粗糙度存 PNG），輸出新 GLB；也把各圖另存到資料夾
# 用法：python3 -I glb_downtex.py in.glb out.glb 邊長 [存圖資料夾 前綴]
import sys, io, json
sys.path.insert(0,'/home/claude/tools')
import glbio
from PIL import Image
from glb_replace_image import replace_image
Image.MAX_IMAGE_PIXELS=None
src,dst,N=sys.argv[1],sys.argv[2],int(sys.argv[3]); sd=sys.argv[4] if len(sys.argv)>4 else None; pre=sys.argv[5] if len(sys.argv)>5 else 'tex'
j,acc,img=glbio.load(src)
role={}
for m in j['materials']:
    p=m.get('pbrMetallicRoughness',{})
    if 'baseColorTexture' in p: role[j['textures'][p['baseColorTexture']['index']]['source']]='color'
    if 'metallicRoughnessTexture' in p: role[j['textures'][p['metallicRoughnessTexture']['index']]['source']]='mr'
    if 'normalTexture' in m: role[j['textures'][m['normalTexture']['index']]['source']]='normal'
cur=src
for i in range(len(j['images'])):
    im=Image.open(io.BytesIO(img(i)[0])); r=role.get(i,'img%d'%i)
    if im.width>N: im=im.resize((N,N),Image.LANCZOS)
    b=io.BytesIO()
    if r=='color': im.convert('RGB').save(b,'JPEG',quality=92); mime='image/jpeg'
    else: im.convert('RGB').save(b,'PNG'); mime='image/png'
    replace_image(cur,dst,i,b.getvalue(),mime); cur=dst
    if sd: open(f'{sd}/{pre}_{r}_{N}.'+('jpg' if r=='color' else 'png'),'wb').write(b.getvalue())
    print(i,r,im.size,len(b.getvalue())//1024,'KB')
