# 用法：python3 -I hair_acc.py 高模.glb 去頭低模.glb 輸出.npz 模式 [顏色 r,g,b]
#   模式 red            ＝用高模貼圖顏色找紅色髮繩（g/r < 0.45 且 r > 110）
#   模式 box:x0,x1,y0,y1,z0,z1 ＝低模座標（Meshy 空間）方框內的頂點
#   模式 ring:z,y,nz,ny,半厚,半徑 ＝斜綁的髮圈（Meshy 把髮圈塗成髮色時用；男14）
# 12-09：髮繩、髮圈不跟髮色變。輸出每個低模頂點的旗標（1＝飾品）與飾品顏色（sRGB 0-255），給 hair_pack.py 寫進 _ACC。
import sys, io
sys.path.insert(0, '/home/claude/tools')
import glbio, numpy as np
from PIL import Image
from scipy.spatial import cKDTree

hi, lo, out, mode = sys.argv[1:5]
jl, accl, _ = glbio.load(lo); prl = jl['meshes'][0]['primitives'][0]
PL = accl(prl['attributes']['POSITION']).astype(float); IL = accl(prl['indices']).reshape(-1, 3)

col = None
if mode == 'red':
    j, acc, img = glbio.load(hi); pr = j['meshes'][0]['primitives'][0]; A = pr['attributes']
    P = acc(A['POSITION']); UV = acc(A['TEXCOORD_0'])
    ci = j['materials'][pr.get('material', 0)]['pbrMetallicRoughness']['baseColorTexture']['index']
    tex = np.array(Image.open(io.BytesIO(img(j['textures'][ci]['source'])[0])).convert('RGB')).astype(float); h, w = tex.shape[:2]
    c = tex[np.clip((UV[:, 1] % 1) * h, 0, h - 1).astype(int), np.clip((UV[:, 0] % 1) * w, 0, w - 1).astype(int)]
    blue = ((c[:, 2] - c[:, 0]) > 12) & (c.mean(1) > 140)
    P, c = P[~blue], c[~blue]
    d, idx = cKDTree(P).query(PL, k=6)
    cc = c[idx]                                     # 每個低模頂點最近 6 個高模點的顏色
    red = ((cc[..., 1] / np.maximum(cc[..., 0], 1)) < .45) & (cc[..., 0] > 110)
    flag = (red.mean(1) > .5).astype(float)
    col = np.median(c[((c[:, 1] / np.maximum(c[:, 0], 1)) < .45) & (c[:, 0] > 110)], 0)
elif mode.startswith('box:'):
    x0, x1, y0, y1, z0, z1 = map(float, mode[4:].split(','))
    flag = ((PL[:, 0] > x0) & (PL[:, 0] < x1) & (PL[:, 1] > y0) & (PL[:, 1] < y1) & (PL[:, 2] > z0) & (PL[:, 2] < z1)).astype(float)
elif mode.startswith('ring:'):
    # ring:z,y（環中心，x=0）,nz,ny（綁帶法向＝馬尾方向，y-z 平面）,半厚,半徑上限 —— 斜綁的髮圈
    cz, cy, nz, ny, ht, rmax = map(float, mode[5:].split(','))
    n = np.array([nz, ny]); n /= np.linalg.norm(n); e = np.array([-n[1], n[0]])
    q = np.stack([PL[:, 2] - cz, PL[:, 1] - cy], 1)
    sa = q @ n; se = q @ e; rr = np.hypot(PL[:, 0], se)
    flag = ((np.abs(sa) <= ht) & (rr <= rmax)).astype(float)
else:
    sys.exit('模式要 red、box:… 或 ring:…')
if len(sys.argv) > 5: col = np.array([float(v) for v in sys.argv[5].split(',')])

# 清雜點：用相鄰頂點投票兩次（孤立的一兩個點跟著周圍）
nb = [[] for _ in range(len(PL))]
for a, b, c3 in IL:
    nb[a] += [b, c3]; nb[b] += [a, c3]; nb[c3] += [a, b]
for _ in range(2):
    f2 = flag.copy()
    for i, n in enumerate(nb):
        if n: f2[i] = 1.0 if (flag[n].mean() * .7 + flag[i] * .3) > .5 else 0.0
    flag = f2
np.savez(out, flag=flag.astype(np.float32), col=col.astype(np.float32))
print(out, '飾品頂點', int(flag.sum()), '/', len(flag), '顏色', col.round().tolist())
