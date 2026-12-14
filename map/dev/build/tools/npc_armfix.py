# NPC 手臂權重清理：身體側面／圍裙邊被綁到手臂骨（手一抬，圍裙跟著飛起來）
# 做法：腋下以下、有手臂權重的點，依網格連通分塊；跟手掌連在一起的是手臂，其餘是身體 → 改用附近乾淨身體點的權重（反距離平均）
# 用法：python3 -I npc_armfix.py in.glb out.glb [腋下高度比例=自動]
import sys, numpy as np; sys.path.insert(0, '/home/claude/tools'); from skinio import Skin
from scipy.spatial import cKDTree
import scipy.sparse as sp
from scipy.sparse.csgraph import connected_components
src, dst = sys.argv[1], sys.argv[2]
S = Skin(src); pr = S.prim()
P = S.view(pr['attributes']['POSITION']).astype(float); J = S.view(pr['attributes']['JOINTS_0']); W = S.view(pr['attributes']['WEIGHTS_0'])
I = S.view(pr['indices']).reshape(-1, 3).astype(np.int64)
nm = S.names(); JP = S.jointpos(); ix = {n: i for i, n in enumerate(nm)}; NJ = len(nm)
D = np.zeros((len(P), NJ)); r = np.repeat(np.arange(len(P)), 4); np.add.at(D, (r, J.astype(int).ravel()), W.ravel())
# 縫線分身合併（同位置的點視為同一點）
q = np.round(P / 1e-5).astype(np.int64); _, uid = np.unique(q, axis=0, return_inverse=True); uid = uid.ravel()
e = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]]); e = uid[e]
H = P[:, 1].max()
# 12-12：手指骨可能叫 Bone_0xx（單串手指的 Meshy 骨架）→ 依離哪隻手近歸到那一側
_std = lambda n: n.startswith(('Left', 'Right')) or n in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head')
_extra = {'Left': [], 'Right': []}
for n in nm:
    if not _std(n):
        dl = np.linalg.norm(JP[ix[n]] - JP[ix['LeftHand']]); dr = np.linalg.norm(JP[ix[n]] - JP[ix['RightHand']])
        if min(dl, dr) < 0.12 * (P[:, 1].max() - P[:, 1].min()): _extra['Left' if dl < dr else 'Right'].append(n)
armset = lambda side: [ix[n] for n in nm if n.startswith(side) and any(k in n for k in ('Arm', 'Hand'))] + [ix[n] for n in _extra[side]]
def handtip(side):
    if side + 'HandMiddle3' in ix: return JP[ix[side + 'HandMiddle3']]
    hs = [ix[side + 'Hand']] + [ix[n] for n in _extra[side]]; hw = D[:, hs].sum(1); cand = np.where(hw > 0.5)[0]
    return P[cand[np.argmax(np.linalg.norm(P[cand] - JP[ix[side + 'Arm']], axis=1))]]
aw_all = D[:, armset('Left') + armset('Right')].sum(1)
fixed = np.zeros(len(P), bool); CUT = {}
for side in ('Left', 'Right'):
    aw = D[:, armset(side)].sum(1); tip = handtip(side)
    def split(ycut):
        C = (aw > 0.005) & (P[:, 1] < ycut)
        cu = np.zeros(uid.max() + 1, bool); cu[uid[C]] = True
        ee = e[cu[e[:, 0]] & cu[e[:, 1]]]
        n = uid.max() + 1; nc, lab = connected_components(sp.coo_matrix((np.ones(len(ee)), (ee[:, 0], ee[:, 1])), shape=(n, n)), directed=False)
        cid = np.where(C)[0]; hv = cid[np.argmin(np.linalg.norm(P[cid] - tip, axis=1))]; hand = lab[uid[hv]]
        return C, lab, hand, C & (lab[uid] != hand)
    if len(sys.argv) >= 4: ycut = float(sys.argv[3]) * H
    else:  # 自動：從手肘高度往下找，第一個讓「非手臂塊」超過 50 點的高度（腋下分開處）
        ycut = JP[ix[side + 'ForeArm']][1]
        while ycut > JP[ix['Hips']][1]:
            if split(ycut)[3].sum() > 50: break
            ycut -= 0.0025 * H
    C, lab, hand, bad = split(ycut); CUT[side] = ycut
    sizes = np.bincount(lab[uid[C]]); print(side, '腋下切點 y %.3f（全高 %.3f）候選 %d 點，分成 %d 塊；手臂塊 %d 點；改綁 %d 點' % (ycut, H, C.sum(), len(np.unique(lab[uid[C]])), sizes[hand], bad.sum()))
    fixed |= bad
donor = (aw_all < 0.002) & ~fixed
kd = cKDTree(P[donor]); dd, ii = kd.query(P[fixed], k=8); wi = 1 / np.maximum(dd, 1e-4) ** 2; wi /= wi.sum(1, keepdims=True)
Dn = (D[donor][ii] * wi[..., None]).sum(1)
# 切點附近和原權重漸變（避免腋下一刀切出折痕）：切點下 BL 以內逐漸回到原權重
BL = 0.05 * H; yc = np.array([CUT['Left'] if P[k, 0] > 0 else CUT['Right'] for k in np.where(fixed)[0]])
t = np.clip((P[fixed, 1] - (yc - BL)) / BL, 0, 1); t = t * t * (3 - 2 * t)
D[fixed] = Dn * (1 - t[:, None]) + D[fixed] * t[:, None]
# 前 4 大、正規化、寫回
top = np.argsort(-D[fixed], 1)[:, :4]; tw = np.take_along_axis(D[fixed], top, 1); tw /= tw.sum(1, keepdims=True)
J[fixed] = top.astype(J.dtype); W[fixed] = tw.astype(np.float32)
print('改綁合計 %d 點；新權重最大手臂成分 %.3f' % (fixed.sum(), D[fixed][:, armset('Left') + armset('Right')].sum(1).max()))
S.save(dst); np.save('/tmp/armfix_idx.npy', np.where(fixed)[0]); print('->', dst)
