# 用法：python3 -I cut_3x2.py 圖.png 輸出資料夾 前綴
# 12-09 新版面（含頂視圖）：3 欄 × 2 列
#   上排：正面｜背面｜頂視（臉朝格子下方）
#   下排：左側面（臉朝左）｜右側面（臉朝右）｜3/4 斜前方（只給人看，不切）
# 規則同 cut_views.py：五張同一比例（不縮放）；正背左右四張用頭頂對齊（ALIGN=top，頭髮用）；
#       水平位置保留相對格心的偏移；頂視圖放正中央。
import sys, numpy as np
from PIL import Image, ImageDraw
src, out, pre = sys.argv[1:4]
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(int); H, W = a.shape[:2]
bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[:, :6].reshape(-1, 3)]), axis=0)
cw, ch = W // 3, H // 2
cells = {'1_正面': (0, 0), '2_背面': (0, cw), '5_頂視_臉朝下': (0, 2 * cw),
         '3_左側_正面朝畫面左': (ch, 0), '4_右側_正面朝畫面右': (ch, cw)}  # Meshy 欄位命名（12-11 01:1x 定案）
crops = {}
for n, (y0, x0) in cells.items():
    fg = np.abs(a[y0:y0 + ch, x0:x0 + cw] - bg).sum(2) > 30
    ys = np.where(fg.sum(1) > 2)[0]; xs = np.where(fg.sum(0) > 2)[0]
    l, t, r, b = xs[0], ys[0], xs[-1] + 1, ys[-1] + 1
    crops[n] = (im.crop((x0 + l, y0 + t, x0 + r, y0 + b)), (l + r) / 2 - cw / 2, (t + b) / 2 - ch / 2)
maxh = max(c.height for c, _, _ in crops.values())
maxw = max(c.width + 2 * abs(o) for c, o, _ in crops.values())
S = int(max(maxh, maxw) * 1.16)
top = int(S / 2 - maxh / 2)
sheet = Image.new('RGB', (5 * 256, 256), 'white')
for i, (n, (c, ox, oy)) in enumerate(sorted(crops.items())):
    sq = Image.new('RGB', (S, S), tuple(int(v) for v in bg))
    if n.startswith('5_'): sq.paste(c, (int(S / 2 - c.width / 2), int(S / 2 - c.height / 2)))
    else: sq.paste(c, (int(S / 2 + ox - c.width / 2), top))
    sq = sq.resize((1024, 1024), Image.LANCZOS); sq.save(f'{out}/{pre}_{n}.png')
    th = sq.resize((256, 256)); d = ImageDraw.Draw(th); gy = int(top / S * 256); d.line([(0, gy), (256, gy)], fill=(255, 0, 0))
    sheet.paste(th, (i * 256, 0))
sheet.save(f'{out}/{pre}_對齊檢查.png')
print('S', S, {n: c.size for n, (c, _, _) in crops.items()})
