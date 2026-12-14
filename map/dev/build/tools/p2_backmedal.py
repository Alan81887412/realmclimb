# P2 綁繩貨箱：Meshy 單張 3/4 圖生成，背面沒有圓徽章（美術圖正背都有）→ 把正面徽章的幾何（含貼圖 UV）轉 180° 複製到背面
# 正面徽章：圓心 (0.008, -0.045)、半徑約 0.30；正面木板 z 0.666，背面木板 z -0.691
# 只取「不是木頭色」的面（徽章黃銅、壓在底下的繩子；斜撐和木板 G/R≈0.5 排除），半徑 0.318 內
import sys, io, numpy as np; sys.path.insert(0, '/home/claude/tools'); import glbio
from PIL import Image
SRC, OUT = sys.argv[1], sys.argv[2]
j, acc, img = glbio.load(SRC); pr = j['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(np.float64); N = acc(pr['attributes']['NORMAL']).astype(np.float64)
U = acc(pr['attributes']['TEXCOORD_0']); I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
T = np.asarray(Image.open(io.BytesIO(img(0)[0])).convert('RGB')).astype(float); S = T.shape[0]
C = P[I].mean(1); uv = U[I].mean(1); col = T[(uv[:, 1] * (S - 1)).astype(int), (uv[:, 0] * (S - 1)).astype(int)]
CX, CY = 0.008, -0.045
r = np.hypot(C[:, 0] - CX, C[:, 1] - CY)
sel = (r < 0.318) & (C[:, 2] > 0.672) & (col[:, 1] / (col[:, 0] + 1) > 0.6)
f = I[sel]; vid, inv = np.unique(f, return_inverse=True)
p = P[vid].copy(); p[:, 0] = -p[:, 0]; p[:, 2] = -p[:, 2] - 0.025
n = N[vid].copy(); n[:, 0] *= -1; n[:, 2] *= -1
# 背面原本的繩子在徽章範圍內會從盤面穿出來 → 徽章內圈（半徑 0.285）凸出木板的面（繩子）拿掉，讓繩子像正面一樣壓在徽章底下
rb = np.hypot(C[:, 0] + CX, C[:, 1] - CY); drop = (C[:, 2] < -0.735) & (rb < 0.285)
I = I[~drop]
Pn = np.vstack([P, p]); Nn = np.vstack([N, n]); Un = np.vstack([U, U[vid]]); In = np.vstack([I, inv.reshape(-1, 3) + len(P)])
print('背面徽章內拿掉繩子面', drop.sum())
glbio.write(OUT, Pn, Nn, Un, In, [img(k) for k in range(len(j['images']))], j['materials'][0])
print('徽章複製面', sel.sum(), '總面', len(In))
