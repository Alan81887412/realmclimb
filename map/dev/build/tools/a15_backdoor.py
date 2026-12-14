# A15 市集小屋：Meshy 把背面石階做在左窗下（x≈+0.5，對到正面門的位置）、背面沒有門。
# 修法（全用模型自己的幾何＋貼圖，不貼平面圖）：
#  1) 拿掉背面 +x 側的石階與被石階蓋住的地基石，用同一面地基石「平移複製」補回，接縫切在灰縫上
#     地基下排 [0,0.81] ← [-0.684,0.126]（內側接縫藏在新台階後面，外側在轉角石灰縫）
#     地基上排 [0.147,0.777] ← [-0.509,0.147]（兩端都在灰縫，x 壓 0.96）
#  2) 原背面石階整組搬到正中、寬度 ×0.85
#  3) 正面的門（石拱框＋門板＋門內地板）轉 180° 搬到背面正中、×0.85（門頂齊窗頂、門底坐在地基石台上，照美術圖），背牆挖門洞
import sys, numpy as np; sys.path.insert(0, '/home/claude/tools'); import glbio
SRC, OUT = sys.argv[1], sys.argv[2]
j, acc, img = glbio.load(SRC); pr = j['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(np.float64); N = acc(pr['attributes']['NORMAL']).astype(np.float64)
U = acc(pr['attributes']['TEXCOORD_0']); I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
C = P[I].mean(1); cx, cy, cz = C[:, 0], C[:, 1], C[:, 2]
YS = -0.5994; YT = -0.509; d = 0.003
pieces = []   # (face mask, transform fn(P)->P, normal fn)
def piece(mask, fp, fn, push=None):
    f = I[mask]; vid, inv = np.unique(f, return_inverse=True)
    p = fp(P[vid].copy()); n = fn(N[vid].copy()); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    if push is not None: p = push(P[vid], p)
    pieces.append((p, n, U[vid], inv.reshape(-1, 3)))
# 1) 地基
back = cz < -0.56
m_base = back & (cy < YS + 0.003) & (cx > -0.684 - d) & (cx < 0.126 + d)
piece(m_base, lambda p: p + [0.684, 0, -0.0008], lambda n: n)
sP = (0.777 - 0.147) / (0.147 + 0.509)
m_pl = back & (cy >= YS - 0.003) & (cy < YT + 0.003) & (cx > -0.509 - d) & (cx < 0.147 + d)
def fpl(p): p[:, 0] = 0.147 + (p[:, 0] + 0.509) * sP; p[:, 2] -= 0.0008; return p
def npl(n): n[:, 0] /= sP; return n
piece(m_pl, fpl, npl)
# 2) 石階搬到正中
m_st = (cx > 0.236) & (cx < 0.771) & (cy < -0.570) & (cz < -0.6125)
def fst(p): p[:, 0] = (p[:, 0] - 0.5035) * 0.85; p[:, 2] += 0.003; return p
def nst(n): n[:, 0] /= 0.85; return n
piece(m_st, fst, nst)
# 3) 正面的門 → 背面
#   正面牆面 z≈0.367、門框面 0.427（凸 6 cm）、門板 0.396。背面地基石台只凸出牆 3.8 cm → 深度壓 0.6，門框腳才不會懸空
FX, FY0, FYC, FR, FZ = 0.507, -0.573, -0.384, 0.2174, 0.367
S, SZ = 0.85, 0.6; BY0, BZ = -0.516, -0.568   # 門底壓到石台面（石台面在門板處約 y −0.517）
def odist(x, y, xc, yc, r):   # 到門框外緣的距離（裡面為正）
    return np.where(y < yc, r - np.abs(x - xc), r - np.hypot(x - xc, y - yc))
def inside(x, y, xc, yc, r, y0):
    return (y > y0 - 0.02) & (odist(x, y, xc, yc, r) >= 0)
# 門框石的素色：正面左門柱面上、顏色最接近中位數的一點
import io
from PIL import Image
TEX = np.asarray(Image.open(io.BytesIO(img(0)[0])).convert('RGB')).astype(float); TS = TEX.shape[0]
uvc = U[I].mean(1); fm = (cx > 0.31) & (cx < 0.35) & (cy > -0.5) & (cy < -0.4) & (cz > 0.42)
colc = TEX[(uvc[fm, 1] * (TS - 1)).astype(int), (uvc[fm, 0] * (TS - 1)).astype(int)]
UST = uvc[fm][np.argmin(np.abs(colc - np.median(colc, 0)).sum(1))]; print('門框石素色', np.median(colc, 0).round(), 'uv', UST.round(4))
inF = inside(cx, cy, FX, FYC, FR, FY0)   # 只取門框外緣以內（外面是正面的牆、招牌，顏色不同）
# 拱頂和正面招牌相連：外緣 1.2 cm 內、貼圖是木頭色（紅減藍 > 70）的面是招牌邊，不要
colA = TEX[(uvc[:, 1] * (TS - 1)).astype(int), (uvc[:, 0] * (TS - 1)).astype(int)]
inF &= ~((odist(cx, cy, FX, FYC, FR) < 0.012) & (colA[:, 0] - colA[:, 2] > 70) & (cz > 0.40))
m_door = inF & (cz > 0.34) & (cy >= -0.570) & (cz < 0.47)
def fdoor(p):
    q = p.copy(); q[:, 0] = -(p[:, 0] - FX) * S; q[:, 1] = BY0 + (p[:, 1] - FY0) * S; q[:, 2] = -(p[:, 2] - FZ) * SZ + BZ; return q
def ndoor(n): n[:, 0] *= -1; n[:, 2] *= -1 / SZ * S; return n
piece(m_door, fdoor, ndoor)
BYC, BR = BY0 + (FYC - FY0) * S, FR * S
# 門框外緣、底邊補「裙邊」：開口邊往牆裡／往石台裡延伸，不留縫
def skirt(k):
    p, n, u, f = pieces[k]
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); es = np.sort(e, 1)
    key = es[:, 0] * len(p) + es[:, 1]; uq, cnt = np.unique(key, return_counts=True)
    bd = e[np.isin(key, uq[cnt == 1])]
    a, b = p[bd[:, 0]], p[bd[:, 1]]
    od = odist(np.r_[a[:, 0], b[:, 0]], np.r_[a[:, 1], b[:, 1]], 0.0, BYC, BR).reshape(2, -1)
    bot = (a[:, 1] < -0.503) & (b[:, 1] < -0.503)
    rim = ~bot & (od.max(0) < 0.012) & (np.minimum(a[:, 2], b[:, 2]) < -0.571)
    P2, N2, U2, F2 = [], [], [], []
    for sel, how in ((rim, 'z'), (bot, 'y')):
        A, B = a[sel], b[sel]; ua, ub = u[bd[sel, 0]], u[bd[sel, 1]]
        A2, B2 = A.copy(), B.copy()
        if how == 'z': A2[:, 2] = -0.558; B2[:, 2] = -0.558
        else: A2[:, 1] = -0.528; B2[:, 1] = -0.528
        m = len(A); o = sum(len(x) for x in P2)
        P2 += [A, B, A2, B2]
        for X in (A, B, A2, B2):   # 裙邊用門框石的素色（取門柱面一小塊、照位置展開；UV 不能全同一點，否則法線貼圖算不出切線會花）
            U2.append(UST + np.c_[X[:, 0] + X[:, 2], X[:, 1]] * 0.02)
        nn = np.cross(B - A, A2 - A)
        cen = (A + B) / 2
        if how == 'z':   # 外緣裙邊：法線一律朝外（直邊水平朝外、拱頂沿半徑朝外），鋸齒邊才不會一條條明暗
            out = np.c_[np.where(cen[:, 1] < BYC, np.sign(cen[:, 0]), cen[:, 0]), np.where(cen[:, 1] < BYC, 0, cen[:, 1] - BYC), np.zeros(m)]
        else: out = np.c_[np.zeros(m), np.zeros(m), -np.ones(m)]
        out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-12
        flip = (nn * out).sum(1) < 0
        N2 += [out, out, out, out]
        i = np.arange(m); ia, ib, ia2, ib2 = o + i, o + m + i, o + 2 * m + i, o + 3 * m + i
        t1 = np.c_[ia, ib, ia2]; t2 = np.c_[ib, ib2, ia2]
        t1[flip] = t1[flip][:, [0, 2, 1]]; t2[flip] = t2[flip][:, [0, 2, 1]]
        F2 += [t1, t2]
    pieces.append((np.vstack(P2), np.vstack(N2), np.vstack(U2), np.vstack(F2)))
    print('裙邊：門框外緣', rim.sum(), '底邊', bot.sum())
skirt(len(pieces) - 1)
# 刪除：舊石階＋要換掉的地基＋門洞
rm = back & (((cy < YS) & (cx > 0.0) & (cx < 0.81)) | ((cy >= YS) & (cy < YT) & (cx > 0.147) & (cx < 0.777)))
rm |= (cx > 0.236) & (cx < 0.771) & (cy < -0.570) & (cz < -0.6125)
hole = (odist(cx, cy, 0.0, BYC, BR) > 0.006) & (cy > BY0 - 0.02) & (cy >= -0.509) & (cz > -0.576) & (cz < -0.54)
rm |= hole
print('刪除面', rm.sum(), '石階', m_st.sum(), '門', m_door.sum(), '門洞', hole.sum(), '地基', m_base.sum(), m_pl.sum())
keep = I[~rm]; vid, inv = np.unique(keep, return_inverse=True)
Ps, Ns, Us, Is = [P[vid]], [N[vid]], [U[vid]], [inv.reshape(-1, 3)]; off = len(vid)
for p, n, u, f in pieces:
    Ps.append(p); Ns.append(n); Us.append(u); Is.append(f + off); off += len(p)
Pn, Nn, Un, In = np.vstack(Ps), np.vstack(Ns), np.vstack(Us), np.vstack(Is)
imgs = [img(k) for k in range(len(j['images']))]
glbio.write(OUT, Pn, Nn, Un, In, imgs, j['materials'][0])
print('輸出', OUT, '面', len(In), '頂點', len(Pn), '門框中心 y', round(BYC, 4), '半徑', round(BR, 4))
