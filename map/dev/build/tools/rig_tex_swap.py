# 把烤好的底色貼圖換進綁骨模型（兩者 UV 相同），並把島之間的空白補色避免接縫黑邊
# 用法：python3 rig_tex_swap.py baked.glb rig.glb out.glb
import sys, io; sys.path.insert(0, '/home/claude/tools')
import glbio, numpy as np
from PIL import Image
from scipy import ndimage
from glb_replace_image import replace_image
bk, rg, out = sys.argv[1:4]
j, acc, img = glbio.load(bk); si = j['textures'][j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
a = np.asarray(Image.open(io.BytesIO(img(si)[0])).convert('RGB')).astype(np.float32)
empty = a.sum(2) < 6; d, idx = ndimage.distance_transform_edt(empty, return_indices=True)
a = np.where((empty & (d < 24))[..., None], a[idx[0], idx[1]], a)
b = io.BytesIO(); Image.fromarray(a.astype(np.uint8)).save(b, 'PNG')
jr, _, _ = glbio.load(rg); sr = jr['textures'][jr['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
replace_image(rg, out, sr, b.getvalue()); print('->', out)
