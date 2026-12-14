# 用法：python3 -I hair_refit.py 編號 工作資料夾/out/檔名前綴 性別(m|f) 輸出.json [飾品.npz]
# 12-09 晚（跟 GPT 討論後）：頭髮「貼頭」重做。
#   以前：耳朵對齊＋整體縮放 → Meshy 假人頭比我們的頭大，頭頂浮 6–12 cm、瀏海插進臉 4–9 cm，再用 tuck / 執行時外推去遮。
#   現在：離線逐款處理 —
#     1. 先用原本耳朵對齊打包（不用 tuck 版）；
#     2. 估「來源頭皮」：看得到的假人皮膚（藍色）優先，被頭髮蓋住的地方用頭髮最內層當頭皮；
#     3. 每個方向算「我們的頭皮 − 來源頭皮」的差，平滑後當位移場，整頂頭髮沿這個方向一起移（髮型厚度、輪廓不變，只改它跟頭的距離）；
#        耳朵以下（長髮垂下的部分）只做水平位移，跟著上面的髮根一起收；
#     4. 髮際線開放邊界先沿邊界線平滑，再壓到皮膚下 1.5 mm（邊界藏在皮下，看到的是乾淨的髮際線）。
import sys, os, json, base64, subprocess, os, numpy as np
sys.path.insert(0, '/home/claude/tools'); import glbio
from PIL import Image
import io
num, pre, sex, dst = sys.argv[1:5]; accf = sys.argv[5] if len(sys.argv) > 5 else None
wd = os.path.dirname(pre); fit = json.load(open(f'{wd}/fit.json'))
GAP, SINK = 0.003, 0.0015
tmp = f'/tmp/refit_{num}.json'
args = ['python3', '-I', '/home/claude/tools/hair_pack.py', f'{pre}_hair_low.glb', f'{wd}/fit.json', tmp, '-', '-', '-'] + ([accf] if accf else [])
print(subprocess.run(args, capture_output=True, text=True).stdout.strip())
j = json.load(open(tmp)); raw = bytearray(base64.b64decode(j['buffers'][0]['uri'].split(',')[1]))
pr = j['meshes'][0]['primitives'][0]
def arr(ai, dt, n):
    a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]; o = bv['byteOffset']
    return np.frombuffer(bytes(raw[o:o + a['count'] * n * np.dtype(dt).itemsize]), dt).reshape(-1, n).copy(), o
P, po = arr(pr['attributes']['POSITION'], np.float32, 3); I, _ = arr(pr['indices'], np.uint32, 1); I = I.reshape(-1, 3)
# 目標頭（捏臉頁底模頭部皮膚，bind 座標）
hz = np.load(f'/home/claude/tools/head_{sex}.npz'); OP = hz['P'].astype(np.float64); H = json.loads(str(hz['H']))
ctr = np.array([H['cx'], H['noseY'] + 0.09, np.median(OP[OP[:, 1] > H['noseY'], 2])])
# 假人（看得到的藍色皮膚）
s = fit['scale']; d = np.array(fit['dummy_ear_center']); b = np.array(fit['base_ear_center']); k = np.array(fit['axis_k']); off = np.array(fit.get('offset', [0, 0, 0]))
g, acc, img = glbio.load(f'{pre}_high.glb'); hp = g['meshes'][0]['primitives'][0]; HA = hp['attributes']; HP = acc(HA['POSITION']); UV = acc(HA['TEXCOORD_0'])
ci = g['materials'][hp.get('material', 0)]['pbrMetallicRoughness']['baseColorTexture']['index']
tex = np.array(Image.open(io.BytesIO(img(g['textures'][ci]['source'])[0])).convert('RGB')).astype(int); th, tw = tex.shape[:2]
c = tex[np.clip((UV[:, 1] % 1) * th, 0, th - 1).astype(int), np.clip((UV[:, 0] % 1) * tw, 0, tw - 1).astype(int)]
blue = ((c[:, 2] - c[:, 0]) > 12) & (c.mean(1) > 140)
DM = (HP[blue] - d) * s * k + b + off
DM = DM[(DM[:, 1] > H['chin'] - 0.02) & (np.linalg.norm(DM - ctr, axis=1) < 0.45)]
# 12-09 晚：左右置中 — 假人臉/身體的中線對到我們頭的中線（只看到一隻耳朵的款式，以前中心取 0，會整頂偏 1–2 公分）
DMall = (HP[blue] - d) * s * k + b + off
_tor = DMall[(DMall[:, 1] > 0.7) & (DMall[:, 1] < 1.05)]; _fb = DMall[(DMall[:, 1] > 1.17) & (DMall[:, 1] < 1.33)]
_fc = np.median(_fb[_fb[:, 2] > np.percentile(_fb[:, 2], 85), 0]) if len(_fb) > 50 else np.nan
_cs = [v for v in (_tor[:, 0].mean() if len(_tor) > 50 else np.nan, _fc) if not np.isnan(v)]
DX = (H['cx'] - float(np.mean(_cs))) if _cs else 0.0
if abs(DX) < 0.002: DX = 0.0
P[:, 0] += DX; DM[:, 0] += DX; print('左右置中位移 %.1f mm' % (DX * 1000))
# 頭髮表面取樣（三角形均勻撒點）
rng = np.random.default_rng(0); V0 = P[I[:, 0]]; ar = np.linalg.norm(np.cross(P[I[:, 1]] - V0, P[I[:, 2]] - V0), axis=1)
t = rng.choice(len(I), 500000, p=ar / ar.sum()); u = rng.random((500000, 2)); m = u.sum(1) > 1; u[m] = 1 - u[m]
HS = P[I[t, 0]] * (1 - u[:, :1] - u[:, 1:]) + P[I[t, 1]] * u[:, :1] + P[I[t, 2]] * u[:, 1:]
NA, NE, BA = 72, 36, 5.0
def sph(X):
    v = X - ctr; r = np.linalg.norm(v, axis=1); az = np.degrees(np.arctan2(v[:, 0], v[:, 2])); el = np.degrees(np.arcsin(np.clip(v[:, 1] / r, -1, 1))); return r, az, el
def grid(X, red):
    r, az, el = sph(X); ia = ((az + 180) // BA).astype(int) % NA; ie = np.clip(((el + 90) // BA).astype(int), 0, NE - 1)
    G = np.full((NE, NA), np.nan); key = ie * NA + ia; o = np.argsort(key); ks = key[o]; rs = r[o]
    st = np.searchsorted(ks, np.arange(NE * NA)); en = np.searchsorted(ks, np.arange(NE * NA), 'right')
    for q in range(NE * NA):
        if en[q] - st[q] >= 3: G.flat[q] = red(rs[st[q]:en[q]])
    return G
rT = grid(OP, lambda a: np.percentile(a, 98)); rD = grid(DM, lambda a: np.percentile(a, 98)) if len(DM) else np.full((NE, NA), np.nan)
rH = grid(HS, lambda a: np.percentile(a, 1.5))
elc = -90 + BA * (np.arange(NE) + .5)
EL0 = -5.0  # 耳朵高度以下不拿頭髮內層當頭皮（長髮垂在臉旁、肩上，不是貼頭的）
src = np.where(~np.isnan(rD), rD, np.nan); gap = np.where(~np.isnan(rD), 0.0, np.nan)
useH = np.isnan(src) & ~np.isnan(rH) & ~np.isnan(rT) & (elc[:, None] >= EL0)
src[useH] = rH[useH]; gap[useH] = GAP
Dl = (rT + gap) - src; valid = ~np.isnan(Dl)
import numpy as _np;_m=valid&(elc[:,None]>=EL0);print('REFITSTAT 平均位移 %.1f mm  平均來源半徑 %.1f mm  比例 %.3f'%(_np.nanmean(Dl[_m])*1000,_np.nanmean(src[_m])*1000,_np.nanmean(((rT+gap)/src)[_m])));print('bins: dummy', int((~np.isnan(rD) & ~np.isnan(rT)).sum()), 'hair-inner', int(useH.sum()), 'valid', int(valid.sum()))
# 補洞：鄰格擴散；再高斯平滑（方位角環狀）
F = np.where(valid, Dl, 0.0); W = valid.astype(float)
for it in range(400):
    if W.min() > 0: break
    acc_ = np.zeros_like(F); cnt = np.zeros_like(F)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        Fw = np.roll(F * W, dx, 1); Ww = np.roll(W, dx, 1)
        if dy: Fw = np.roll(Fw, dy, 0); Ww = np.roll(Ww, dy, 0); Fw[0 if dy > 0 else -1] = 0; Ww[0 if dy > 0 else -1] = 0
        acc_ += Fw; cnt += Ww
    newm = (W == 0) & (cnt > 0); F[newm] = acc_[newm] / cnt[newm]; W[newm] = 1
def gblur(A, sg):
    R = int(3 * sg) + 1; kk = np.exp(-np.arange(-R, R + 1) ** 2 / (2 * sg * sg)); kk /= kk.sum()
    A = sum(np.roll(A, q, 1) * kk[q + R] for q in range(-R, R + 1))
    Ap = np.pad(A, ((R, R), (0, 0)), mode='edge'); return sum(Ap[R + q:R + q + NE] * kk[q + R] for q in range(-R, R + 1))
F = gblur(F, 1.6)
ie0 = int((EL0 + 90) // BA)
F[:ie0] = F[ie0]  # 耳朵以下沿用耳朵高度那一圈（水平位移）
def look(az, el):
    x = (az + 180) / BA - .5; y = np.clip((el + 90) / BA - .5, 0, NE - 1.001)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = x - x0; fy = y - y0; x0 %= NA; x1 = (x0 + 1) % NA; y1 = np.minimum(y0 + 1, NE - 1)
    return (F[y0, x0] * (1 - fx) + F[y0, x1] * fx) * (1 - fy) + (F[y1, x0] * (1 - fx) + F[y1, x1] * fx) * fy
TG = np.where(np.isnan(rT), np.nan, rT + GAP)
_v = ~np.isnan(TG); TGf = np.where(_v, TG, 0.0); Wt = _v.astype(float)
for it in range(400):
    if Wt.min() > 0: break
    a_ = np.zeros_like(TGf); c_ = np.zeros_like(TGf)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        Fw = np.roll(TGf * Wt, dx, 1); Ww = np.roll(Wt, dx, 1)
        if dy: Fw = np.roll(Fw, dy, 0); Ww = np.roll(Ww, dy, 0); Fw[0 if dy > 0 else -1] = 0; Ww[0 if dy > 0 else -1] = 0
        a_ += Fw; c_ += Ww
    nm = (Wt == 0) & (c_ > 0); TGf[nm] = a_[nm] / c_[nm]; Wt[nm] = 1
TGf = gblur(TGf, 1.6); TGf[:ie0] = TGf[ie0]
def lookT(az, el):
    global F
    F0 = F; F = TGf
    try: return look(az, el)
    finally: F = F0
def warp(X):
    r, az, el = sph(X); elc_ = np.maximum(el, EL0); dl = look(az, elc_)
    ue = np.radians(elc_); ua = np.radians(az); u = np.stack([np.cos(ue) * np.sin(ua), np.sin(ue), np.cos(ue) * np.cos(ua)], 1)
    Y = X + u * dl[:, None]
    # 12-10 髮量：頭皮外的厚度（超出目標頭皮半徑的部分）乘 VOL，包包頭/馬尾/翹髮跟著變大，貼頭皮的位置不變
    VOL = float(os.environ.get('VOL', '1'))
    if VOL != 1:
        rt = np.interp(0, [0], [0])  # placeholder
        tgt = lookT(az, elc_)
        r2 = np.linalg.norm(Y - ctr, axis=1); out = np.maximum(r2 - tgt, 0)
        Y = Y + (Y - ctr) / r2[:, None] * (out * (VOL - 1))[:, None]
    return Y
P2 = warp(P.astype(np.float64))
# 髮際線：開放邊界（只屬於一個三角形的邊）沿邊界線平滑，貼皮膚的那段壓到皮下 1.5 mm
key = np.round(P2 / 1e-6).astype(np.int64); _, wi = np.unique(key, axis=0, return_inverse=True); wi = wi.reshape(-1)
T = wi[I]; E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); eu, ec = np.unique(E, axis=0, return_counts=True); bnd = eu[ec == 1]
nb = {}
for a_, c_ in bnd: nb.setdefault(a_, []).append(c_); nb.setdefault(c_, []).append(a_)
W2 = np.zeros((wi.max() + 1, 3)); cntw = np.bincount(wi); np.add.at(W2, wi, P2); W2 /= cntw[:, None]
bv = np.array([v for v in nb if len(nb[v]) == 2])
from scipy.spatial import cKDTree
kt = cKDTree(OP)
def skin_r(X):  # 該方向皮膚半徑（用最近的皮膚點）
    dd, ii = kt.query(X); return dd, np.linalg.norm(OP[ii] - ctr, axis=1)
for it in range(4):
    if not len(bv): break
    avg = np.array([(W2[nb[v][0]] + W2[nb[v][1]]) / 2 for v in bv]); W2[bv] = W2[bv] * .5 + avg * .5
if len(bv):
    X = W2[bv]; dd, rs = skin_r(X); near = dd < 0.012
    v = X - ctr; r = np.linalg.norm(v, axis=1); X2 = ctr + v / r[:, None] * (rs - SINK)[:, None]
    W2[bv[near]] = X2[near]
    # 第二圈（跟邊界相鄰的內側頂點）壓一半，避免邊界那排三角形變成陡坡
    ring = {}
    for t3 in T:
        bset = [q for q in t3 if q in nb]
        if bset:
            for q in t3:
                if q not in nb: ring.setdefault(q, []).append(1)
    r2 = np.array(list(ring.keys()), int)
    if len(r2):
        X = W2[r2]; dd, rs = skin_r(X); v = X - ctr; r = np.linalg.norm(v, axis=1); m = (dd < 0.012) & (r > rs + GAP)
        tgt = ctr + v / r[:, None] * (rs + GAP)[:, None]; W2[r2[m]] = X[m] * .5 + tgt[m] * .5
P3 = W2[wi].astype(np.float32)
# 檢查：頭髮插進頭皮的量
HS2 = warp(HS); rr, aa, ee = sph(HS2); dd, rs = skin_r(HS2); inside = (rr < rs - 0.004) & (dd < 0.06) & (ee > -20)
np.save(f'/tmp/refit_{num}_pen.npy', HS2[inside]); np.save(f'/tmp/refit_{num}_hs.npy', HS2[::20]);print('穿模取樣點 %.2f%%' % (100 * inside.mean()), '最深 %.1f mm' % (1000 * np.max(rs[inside] - rr[inside]) if inside.any() else 0))
r0, a0, e0 = sph(HS); r1 = rr
Hn = grid(HS2, lambda a: np.percentile(a, 1.5)); gapm = (Hn - rT)[(elc >= EL0)[:, None].repeat(NA, 1) & ~np.isnan(Hn) & ~np.isnan(rT)]
print('頭髮內層離頭皮 (mm) 中位 %.1f  90%% %.1f  最大 %.1f' % tuple(1000 * np.percentile(gapm, [50, 90, 100])))
raw[po:po + P3.nbytes] = P3.tobytes(); a = j['accessors'][pr['attributes']['POSITION']]; a['min'] = P3.min(0).tolist(); a['max'] = P3.max(0).tolist()
j['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(bytes(raw)).decode()
json.dump(j, open(dst, 'w'), separators=(',', ':')); print('寫出', dst)
np.save(f'/tmp/refit_{num}_F.npy', F)
