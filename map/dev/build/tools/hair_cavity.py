# 用法：python3 -I hair_cavity.py 法線.png 細節.jpg [強度=1]
# 12-10：舊髮型的 Meshy 顏色貼圖是素色（沒有髮絲線）→ 從烘好的法線貼圖算「凹槽/凸稜」，凹槽暗、凸稜亮，乘進細節圖紅色通道
#  切線空間：div = ∂nx/∂列 − ∂ny/∂行（貼圖 y 朝上）；凸稜 > 0、凹槽 < 0
import sys, numpy as np
from PIL import Image
from scipy import ndimage
npath, dpath = sys.argv[1:3]; K = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
n = np.asarray(Image.open(npath).convert('RGB'), np.float32) / 127.5 - 1
flat = (np.abs(n[..., 0]) < 1e-3) & (np.abs(n[..., 1]) < 1e-3)
nx = ndimage.gaussian_filter(n[..., 0], .8); ny = ndimage.gaussian_filter(n[..., 1], .8)
div = ndimage.sobel(nx, 1) / 8 - ndimage.sobel(ny, 0) / 8
div[np.abs(div) > .5] = 0                     # UV 島邊界的跳變不算
fine = div - ndimage.gaussian_filter(div, 6)  # 只留細紋，大髮塊的明暗交給光
s = np.percentile(np.abs(fine[~flat]), 90) + 1e-6
c = np.clip(fine / s, -1.5, 1.5)
mul = 1 + .16 * K * c                         # ±16%（90 百分位處）
d = np.asarray(Image.open(dpath).convert('RGB'), np.float32)
W = d.shape[0]; m = np.asarray(Image.fromarray(mul.astype(np.float32)).resize((W, W), Image.BILINEAR))
d[..., 0] = np.clip(d[..., 0] * m, 0, 255); d[..., 2] = d[..., 0]
Image.fromarray(d.astype(np.uint8)).save(dpath, quality=92, subsampling=0)
print('細紋', dpath, '亮暗範圍 5/95%', np.percentile(mul[~flat], [5, 95]).round(3).tolist())
