# 用法：python3 -I cut_views.py 圖.png 輸出資料夾 前綴 [縮放: 正,背,左,右]
# 版面（12-05 起統一）：左上正面、右上背面、左下＝正面在畫面左的側面、右下＝正面在畫面右的側面
# 命名＝Meshy 欄位（12-11 01:1x 定案）：正面朝畫面左＝「左側」(3)→左側欄，正面朝畫面右＝「右側」(4)→右側欄
#   證據：舊命名的 A14 窗戶跑到煙囪那面、煙囪石牆不見；A16 前廊不見（側面圖和正面互相矛盾被丟掉）
#   另：前後比左右長的物件（P1 P3 P3c P8）Meshy 一律把長軸放 X、正面朝 −X，與命名無關 → 用 rot_y90.py 轉正
# 規則：四格同一比例；只准縮小（縮放參數 ≤1，最少 0.90）；以地面線（物件最低點）對齊；
#       水平位置保留原格子裡相對格心的偏移（側面凸出物不會把主體推偏）。
import sys, os, numpy as np
from PIL import Image, ImageDraw
src, out, pre = sys.argv[1:4]
sc = [float(v) for v in sys.argv[4].split(',')] if len(sys.argv) > 4 else [1, 1, 1, 1]
# 12-06 規則：超過 10% 時須先量內部部位（差 3% 內）才可，用第 5 個參數 inner_ok 明確標示
lo = 0.70 if (len(sys.argv) > 5 and sys.argv[5] == 'inner_ok') else 0.90
assert all(lo <= s <= 1.0 for s in sc), '只准縮小，最多 10%（內部部位已量過才可加 inner_ok，最多 30%）'
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(int); H, W = a.shape[:2]
bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[:, :6].reshape(-1, 3)]), axis=0)
cells = [(0, 0), (0, W // 2), (H // 2, 0), (H // 2, W // 2)]
names = ['1_正面', '2_背面', '3_左側_正面朝畫面左', '4_右側_正面朝畫面右']  # 左下格（正面朝畫面左）＝左側，右下格＝右側（Meshy 欄位）
cw, ch = W // 2, H // 2
crops = []
for (y0, x0), s in zip(cells, sc):
    fg = np.abs(a[y0:y0 + ch, x0:x0 + cw] - bg).sum(2) > 30
    ys = np.where(fg.sum(1) > 2)[0]; xs = np.where(fg.sum(0) > 2)[0]
    l, t, r, b = xs[0], ys[0], xs[-1] + 1, ys[-1] + 1
    c = im.crop((x0 + l, y0 + t, x0 + r, y0 + b))
    off = ((l + r) / 2 - cw / 2)          # 相對格心的水平偏移
    if s != 1: c = c.resize((round(c.width * s), round(c.height * s)), Image.LANCZOS); off *= s
    crops.append((c, off))
maxh = max(c.height for c, _ in crops)
maxw = max(c.width + 2 * abs(o) for c, o in crops)
S = int(max(maxh, maxw) * 1.16)            # 四周留約 8% 邊
ground = int(S / 2 + maxh / 2)             # 四張共用的地面線
sheet = Image.new('RGB', (4 * 256, 256), 'white')
for i, ((c, off), n) in enumerate(zip(crops, names)):
    sq = Image.new('RGB', (S, S), tuple(int(v) for v in bg))
    top = int(S / 2 - maxh / 2)  # ALIGN=top：頭髮垂到身體裁切線以下時，改用頭頂對齊（12-09 髮型14）
    sq.paste(c, (int(S / 2 + off - c.width / 2), top if os.environ.get('ALIGN') == 'top' else ground - c.height))
    sq = sq.resize((1024, 1024), Image.LANCZOS)
    sq.save(f'{out}/{pre}_{n}.png')
    th = sq.resize((256, 256)); d = ImageDraw.Draw(th)
    gy = int((top if os.environ.get('ALIGN') == 'top' else ground) / S * 256); d.line([(0, gy), (256, gy)], fill=(255, 0, 0))
    sheet.paste(th, (i * 256, 0))
sheet.save(f'{out}/{pre}_對齊檢查.png')
print('heights', [c.height for c, _ in crops], 'S', S)
