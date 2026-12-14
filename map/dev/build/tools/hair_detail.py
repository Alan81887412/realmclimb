# 用法：python3 -I hair_detail.py 高模.glb 低模.glb 輸出_d.jpg
# 12-10：把 Meshy 高模顏色貼圖的「深淺」烤到低模 UV，存成灰階細節圖（中間值 0.8＝原色；捏臉頁乘回 1.25）
# 頭髮顏色由程式決定（玩家可換髮色），這張只帶髮絲明暗、髮根髮梢深淺。
import sys, io, subprocess, numpy as np
sys.path.insert(0, '/home/claude/tools'); import glbio
from PIL import Image, ImageFilter
hi, lo, dst = sys.argv[1:4]
tmp = '/tmp/_hd_' + dst.replace('/', '_') + '.glb'
print(subprocess.run(['python3', '-I', '/home/claude/tools/bake_color.py', hi, lo, tmp, '2048'], capture_output=True, text=True).stdout.strip().splitlines()[-1])
j, acc, img = glbio.load(tmp); pr = j['meshes'][0]['primitives'][0]
ti = j['materials'][pr.get('material', 0)]['pbrMetallicRoughness']['baseColorTexture']['index']
c = np.array(Image.open(io.BytesIO(img(j['textures'][ti]['source'])[0])).convert('RGB')).astype(np.float32)
L = c @ np.array([.2126, .7152, .0722], np.float32)
hair = (c.sum(2) > 30) & ~(((c[..., 2] - c[..., 0]) > 12) & (c.mean(2) > 140))
med = np.median(L[hair]); D = np.where(hair, L / med, 1.0)
D = np.clip(D, .45, 1.25) * .8
img8 = Image.fromarray(np.clip(D * 255, 0, 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS)
img8.save(dst, quality=90); print(dst, '中位亮度', round(float(med), 1), '範圍', np.percentile(D[hair], [5, 50, 95]).round(2).tolist())
