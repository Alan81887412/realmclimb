# A38L 營火柴堆：用 Meshy 建的單根原木（下半圈燒黑）照美術圖擺成 7 根（上下層各兩根相貼、中層兩根交錯＋中間燒黑短木），合成一個模型
# 用法：python3 -I crib_a38l.py 原木.glb 輸出.glb [減面目標面數，0＝不減] [版面輸出.json]
# 美術圖（approved_art/城鎮/A38L_營火柴堆_2x2.png）：三層，每層兩根平行、上下交錯；
#   底層沿 X（正面看得到一根橫木，外側燒黑）、中層沿 Z（正面看到兩個端面，下緣燒黑）、上層沿 X（乾淨）
import sys, json, math, numpy as np
sys.path.insert(0, '/home/claude/tools')
import glbio
from decimate import decimate, compact

src, dst = sys.argv[1], sys.argv[2]
target = int(sys.argv[3]) if len(sys.argv) > 3 else 0
lay_out = sys.argv[4] if len(sys.argv) > 4 else None
j, acc, img = glbio.load(src)
pr = j['meshes'][0]['primitives'][0]; at = pr['attributes']
P = acc(at['POSITION']).astype(np.float64); N = acc(at['NORMAL']).astype(np.float64); UV = acc(at['TEXCOORD_0']).astype(np.float64)
F = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
if target and len(F) > target:
    Fo = decimate(P, F, target, log=lambda *a: None)
    F, (P, N, UV) = compact(Fo, P, N, UV)
# 原木軸＝X、燒黑面朝 -Y（Meshy 正面圖）；移到中心
c = (P.min(0) + P.max(0)) / 2; P = P - c
L = P[:, 0].max() - P[:, 0].min(); D = ((P[:, 1].max() - P[:, 1].min()) + (P[:, 2].max() - P[:, 2].min())) / 2
# 12-10 依美術圖重量：上、下層兩根「並排相貼」（側面看兩個端面相碰）；中層兩根沿 Z、中心距 1.8D，
# 中間夾一段燒黑的短木（正面從兩個端面中間看得到）。美術圖原木較長（長徑比約 3.4），沿軸拉長 STR 倍。
STR = 3.4 / (L / D)
sp_tb = 0.98 * D      # 上、下層兩根中心距（相貼略吃進）
sp_m = 1.80 * D       # 中層兩根中心距
h = 0.84 * D          # 層距（樹皮外凸算進外框，實際木身較細，0.84 才不留縫）
rng = np.random.default_rng(38)

def rx(t):
    c_, s_ = math.cos(t), math.sin(t); return np.array([[1, 0, 0], [0, c_, -s_], [0, s_, c_]])
def ry(t):
    c_, s_ = math.cos(t), math.sin(t); return np.array([[c_, 0, s_], [0, 1, 0], [-s_, 0, c_]])

logs = []
def place(axis, off, y, want, flip, sc=(None, 1.0), name=''):
    # axis 'x'：沿 X，off＝z 位置；axis 'z'：沿 Z，off＝x 位置。want＝燒黑面要朝的世界方向；sc＝(沿軸長度倍率, 粗細倍率)
    yaw = (0 if axis == 'x' else math.pi / 2) + (math.pi if flip else 0) + math.radians(rng.uniform(-3, 3))
    Ry = ry(yaw); w = np.array(want, float); w /= np.linalg.norm(w)
    dl = Ry.T @ w; dl[0] = 0; dl /= np.linalg.norm(dl)
    th = math.atan2(-dl[2], -dl[1]) + math.radians(rng.uniform(-12, 12))
    S = np.diag([sc[0] if sc[0] else STR, sc[1], sc[1]])
    M = Ry @ rx(th) @ S
    j_ = rng.uniform(-.03, .03, 3) * D; j_[1] = 0
    pos = (np.array([0, y, off]) if axis == 'x' else np.array([off, y, 0])) + j_
    logs.append((M, pos, dict(name=name, axis=axis, off=round(off / D, 3), y=round(y / D, 3), yaw=round(math.degrees(yaw), 1), roll=round(math.degrees(th), 1), flip=flip, stretch=round(float(S[0, 0]), 3), thick=sc[1])))

y0 = D / 2 - 0.04 * D
for sgn in (1, -1):   # 底層：沿 X 兩根相貼，燒黑朝外偏下（正面看得到整片黑）
    place('x', sgn * sp_tb / 2, y0, (0, -.5, sgn * .87), sgn < 0, name='底層')
for sgn in (1, -1):   # 中層：沿 Z，燒黑朝下偏內
    place('z', sgn * sp_m / 2, y0 + h, (-sgn * .5, -.87, 0), sgn > 0, name='中層')
# 中層中間的燒黑短木（沿 X，卡在兩根中層木之間、底層兩根的凹槽上）
place('x', 0, y0 + 0.78 * D, (0, 0, 1), False, sc=((sp_m - D + 0.1 * D) / L, 0.85), name='中間短木')
for sgn in (1, -1):   # 上層：沿 X 兩根相貼，燒黑朝下（上面乾淨）
    place('x', sgn * sp_tb / 2, y0 + 2 * h, (0, -.95, -sgn * .3), sgn > 0, name='上層')

Ps, Ns, UVs, Fs = [], [], [], []
for k, (M, pos, _) in enumerate(logs):
    Ps.append(P @ M.T + pos); Nk = N @ np.linalg.inv(M); Nk /= np.linalg.norm(Nk, axis=1, keepdims=True) + 1e-12
    Ns.append(Nk); UVs.append(UV); Fs.append(F + k * len(P))
Pa = np.concatenate(Ps); Pa[:, 1] -= Pa[:, 1].min()          # 落地
Pa[:, 0] -= (Pa[:, 0].min() + Pa[:, 0].max()) / 2; Pa[:, 2] -= (Pa[:, 2].min() + Pa[:, 2].max()) / 2
ims = [img(i) for i in range(len(j.get('images', [])))]
m = j['materials'][0]
glbio.write(dst, Pa, np.concatenate(Ns), np.concatenate(UVs), np.concatenate(Fs), ims, m)
print('logs', len(logs), 'faces', sum(len(f) for f in Fs), 'L/D %.2f' % (L / D), 'size', (Pa.max(0) - Pa.min(0)).round(3), '→', dst)
if lay_out:
    json.dump({'說明': '單根原木（軸＝X、燒黑朝 -Y、中心在原點、直徑 D）照此擺放；off/y 以 D 為單位；角度：先繞 X 滾轉 roll，再繞 Y 轉 yaw', 'D': D, 'logs': [l[2] for l in logs], 'STR': STR}, open(lay_out, 'w'), ensure_ascii=False, indent=1)
