# 減面（QEM 半邊收縮，numpy 向量化，每輪收縮一批兩圈內互不相鄰的頂點）
# - 頂點只會「併到鄰居身上」，不產生新位置 → UV、法線、切線直接沿用，貼圖不用重烤
# - UV 接縫：只沿接縫線收縮（接縫交叉點鎖住），每個接縫分身各自對到同一圖塊內的鄰點分身
# - 開放邊界、非流形：鎖住
# - 每輪先把「所有候選」做連結條件、翻面檢查，再挑每點最便宜的有效收縮 → 不會被一直失敗的點卡住
import numpy as np, scipy.sparse as sp

def _quadrics(P, Fw, nw, SE, SEf, seamW):
    a, b, c = P[Fw[:, 0]], P[Fw[:, 1]], P[Fw[:, 2]]
    n = np.cross(b - a, c - a); ar = np.linalg.norm(n, axis=1) + 1e-30; n = n / ar[:, None]
    d = -(n * a).sum(1); pl = np.concatenate([n, d[:, None]], 1)
    K = (pl[:, :, None] * pl[:, None, :]) * (ar / 2)[:, None, None]
    Q = np.zeros((nw, 4, 4))
    for k in range(3): np.add.at(Q, Fw[:, k], K)
    if len(SE):
        e0, e1 = SE[:, 0], SE[:, 1]; ev = P[e1] - P[e0]; L = np.linalg.norm(ev, axis=1) + 1e-30
        fa, fb, fc = P[Fw[SEf, 0]], P[Fw[SEf, 1]], P[Fw[SEf, 2]]
        fn = np.cross(fb - fa, fc - fa); fn /= (np.linalg.norm(fn, axis=1) + 1e-30)[:, None]
        nn = np.cross(ev / L[:, None], fn); nn /= (np.linalg.norm(nn, axis=1) + 1e-30)[:, None]
        dd = -(nn * P[e0]).sum(1); pl2 = np.concatenate([nn, dd[:, None]], 1)
        K2 = (pl2[:, :, None] * pl2[:, None, :]) * (L * L * seamW)[:, None, None]
        np.add.at(Q, e0, K2); np.add.at(Q, e1, K2)
    return Q

def _pairval(M, r, c):
    """取稀疏矩陣 M 在 (r,c) 的值（向量化）"""
    M = M.tocoo(); n = M.shape[1]
    k = M.row.astype(np.int64) * n + M.col; o = np.argsort(k); k = k[o]; d = M.data[o]
    q = r.astype(np.int64) * n + c; i = np.searchsorted(k, q); i = np.minimum(i, len(k) - 1)
    return np.where(k[i] == q, d[i], 0)

def decimate(V, F, target, weld=1e5, seamW=4.0, flipCos=0.3, log=print, maxRounds=400, frac=0.6):
    q = np.round(V * weld).astype(np.int64)
    _, wid = np.unique(q, axis=0, return_inverse=True); wid = wid.ravel(); nw = wid.max() + 1
    P = np.zeros((nw, 3)); P[wid] = V
    Fo = F.astype(np.int64).copy(); stall = 0
    for rnd in range(maxRounds):
        if len(Fo) <= target: break
        Fw = wid[Fo]; nf = len(Fo)
        H = np.concatenate([Fw[:, [0, 1]], Fw[:, [1, 2]], Fw[:, [2, 0]]])
        Ho = np.concatenate([Fo[:, [0, 1]], Fo[:, [1, 2]], Fo[:, [2, 0]]])
        fidx = np.tile(np.arange(nf), 3)
        sw = H[:, 0] > H[:, 1]; Hs = np.where(sw[:, None], H[:, ::-1], H); Hos = np.where(sw[:, None], Ho[:, ::-1], Ho)
        key = Hs[:, 0] * nw + Hs[:, 1]
        order = np.argsort(key, kind='stable'); ks = key[order]
        uk, st, cnt = np.unique(ks, return_index=True, return_counts=True)
        ok2 = cnt == 2; i0 = order[st[ok2]]; i1 = order[st[ok2] + 1]
        seam = (Hos[i0] != Hos[i1]).any(1); E = Hs[i0]
        bad = uk[~ok2]; locked = np.zeros(nw, bool); locked[bad // nw] = True; locked[bad % nw] = True
        SE = E[seam]; sdeg = np.bincount(SE.ravel(), minlength=nw); isSeamV = sdeg > 0
        locked |= isSeamV & (sdeg != 2)
        Q = _quadrics(P, Fw, nw, SE, fidx[i0][seam], seamW)
        A = np.concatenate([E, E[:, ::-1]]); As = np.concatenate([seam, seam])
        allow = ~locked[A[:, 0]] & (~isSeamV[A[:, 0]] | As)
        a, b = A[allow, 0], A[allow, 1]
        if len(a) == 0: break
        hb = np.concatenate([P[b], np.ones((len(b), 1))], 1)
        cost = np.einsum('ni,nij,nj->n', hb, Q[a] + Q[b], hb)
        cost = np.maximum(cost, 0) * (1 + 1e-9 * (a % 9973))
        # 連結條件：共同鄰居恰好 2 個
        Ad = sp.csr_matrix((np.ones(len(A)), (A[:, 0], A[:, 1])), shape=(nw, nw))
        C2 = Ad @ Ad
        com = _pairval(C2, a, b); v = com == 2
        # 翻面檢查（a 周圍、不含 b 的面）
        fv = np.repeat(np.arange(nf), 3); vv = Fw.ravel()
        VF = sp.csr_matrix((np.ones(len(vv)), (vv, fv)), shape=(nw, nf)); VF.sort_indices()
        ip = VF.indptr; badc = np.zeros(len(a), bool); allc = np.where(v)[0]
        for c0 in range(0, len(allc), 250000):
            cand = allc[c0:c0 + 250000]
            degA = ip[a[cand] + 1] - ip[a[cand]]
            rc = np.repeat(cand, degA)
            off = np.arange(len(rc)) - np.repeat(np.cumsum(degA) - degA, degA)
            fl = VF.indices[ip[a[rc]] + off]
            Fs = Fw[fl]; av = a[rc]; bv = b[rc]
            hasB = (Fs == bv[:, None]).any(1)
            p0, p1, p2 = P[Fs[:, 0]], P[Fs[:, 1]], P[Fs[:, 2]]
            old = np.cross(p1 - p0, p2 - p0)
            m0, m1, m2 = Fs[:, 0] == av, Fs[:, 1] == av, Fs[:, 2] == av; pb = P[bv]
            p0 = np.where(m0[:, None], pb, p0); p1 = np.where(m1[:, None], pb, p1); p2 = np.where(m2[:, None], pb, p2)
            new = np.cross(p1 - p0, p2 - p0)
            lo = np.linalg.norm(old, axis=1); ln = np.linalg.norm(new, axis=1)
            cosv = (old * new).sum(1) / (lo * ln + 1e-30)
            badf = ~hasB & ((cosv < flipCos) | (ln < 0.02 * lo))
            np.logical_or.at(badc, rc[badf], True)
        v &= ~badc
        a, b, cost = a[v], b[v], cost[v]
        if len(a) == 0: log('round', rnd, 'no valid'); break
        o = np.lexsort((cost, a)); a, b, cost = a[o], b[o], cost[o]
        first = np.r_[True, a[1:] != a[:-1]]; a, b, cost = a[first], b[first], cost[first]
        vc = np.full(nw, np.inf); vc[a] = cost
        Ei = A
        c1 = vc.copy(); np.minimum.at(c1, Ei[:, 0], vc[Ei[:, 1]])
        c2 = c1.copy(); np.minimum.at(c2, Ei[:, 0], c1[Ei[:, 1]])
        sel = cost <= c2[a]
        a, b, cost = a[sel], b[sel], cost[sel]
        need = nf - target
        o = np.argsort(cost); lim = max(1, min(len(o), need // 2 + 1, int(len(o) * frac) + 1)); a, b = a[o[:lim]], b[o[:lim]]
        # 原始編號對應 oa→ob（同一面內含 a、b）
        ia = np.full(nw, -1); ia[a] = np.arange(len(a)); tb = np.full(nw, -1); tb[a] = b
        hasA = ia[Fw] >= 0; fsel = np.where(hasA.any(1))[0]; FsW = Fw[fsel]; FsO = Fo[fsel]
        k = hasA[fsel].argmax(1); avv = FsW[np.arange(len(fsel)), k]; bvv = tb[avv]
        mB = FsW == bvv[:, None]; hb_ = mB.any(1)
        oa_all = FsO[np.arange(len(fsel)), k]
        oa = oa_all[hb_]; ob = FsO[hb_, mB[hb_].argmax(1)]
        pairs = np.unique(np.stack([oa, ob], 1), axis=0)
        uo, cnto = np.unique(pairs[:, 0], return_counts=True)
        badO = set(uo[cnto > 1].tolist()) | (set(np.unique(oa_all).tolist()) - set(uo.tolist()))
        if badO:
            badw = np.zeros(nw, bool); badw[wid[np.fromiter(badO, np.int64)]] = True
            pairs = pairs[~badw[wid[pairs[:, 0]]]]
        if len(pairs) == 0: log('round', rnd, 'nothing mapped'); break
        remap = np.arange(len(V)); remap[pairs[:, 0]] = pairs[:, 1]
        Fo = remap[Fo]; Fw2 = wid[Fo]
        deg = (Fw2[:, 0] == Fw2[:, 1]) | (Fw2[:, 1] == Fw2[:, 2]) | (Fw2[:, 2] == Fw2[:, 0])
        Fo = Fo[~deg]
        if rnd % 5 == 0: log('round', rnd, 'faces', len(Fo), 'collapsed', len(pairs))
        stall = stall + 1 if nf - len(Fo) < 4 else 0
        if stall > 3: break
    return Fo

def compact(Fo, *attrs):
    used = np.unique(Fo); m = np.full(Fo.max() + 1, -1); m[used] = np.arange(len(used))
    return m[Fo], [x[used] for x in attrs]
