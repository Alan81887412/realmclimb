"""共面檢查。單一鏡位必須能看到兩面，先移除互相遮擋的那一對再查其他遮蔽。"""

import math

import numpy as np
from scipy.spatial import cKDTree

from geometry import finding, normals, tris

EPS = 0.01
ANGLE = math.radians(0.5)


def dot(a, b):
    return np.einsum("...i,...i->...", a, b)


def clip(a, b, n):
    """在第一個面的平面裁出共同多邊形，回傳內點與實際重疊面積。"""
    poly = list(b - dot(b - a[0], n)[:, None] * n)
    for k in range(3):
        axis = np.cross(n, a[k] - a[k - 1])
        result = []
        for i, p in enumerate(poly):
            q = poly[i - 1]
            d, e = (p - a[k]) @ axis, (q - a[k]) @ axis
            if (d < 0) != (e < 0):
                result.append(p + (q - p) * (d / (d - e)))
            if d >= 0:
                result.append(p)
        if len(result) < 3:
            return None
        poly = result
    pts = np.array(poly)
    area = abs(np.cross(pts - pts[0], np.roll(pts, -1, axis=0) - pts[0]).sum(0) @ n) / 2
    if area > 1e-6:
        return pts.mean(0), area


def faces(o, other):
    t = tris(o)
    if o is not other:
        t = t[((t.max(1) + EPS >= other["lo"]) & (t.min(1) - EPS <= other["hi"])).all(1)]
    n = normals(t)
    size = np.linalg.norm(n, axis=1)
    keep = size > 2e-6
    t, n = t[keep], n[keep] / size[keep, None]
    if o["side"] == 1:
        n = -n
    return t, n


def candidates(o, p):
    a, n = faces(o, p)
    b, m = faces(p, o) if o is not p else (a, n)
    if not len(a) or not len(b):
        return
    x, y = a.mean(1), b.mean(1)
    rx = np.linalg.norm(a - x[:, None], axis=2).max(1)
    ry = np.linalg.norm(b - y[:, None], axis=2).max(1)
    # 在法線與面心的六維空間查近鄰，先刪除不平行的絕大部分組合。
    scale = rx.max() + ry.max() + EPS
    both = 2 in (o["side"], p["side"])
    for sign in ([1, -1] if both else [1]):
        tree = cKDTree(np.c_[y / scale, m * sign / ANGLE])
        for start in range(0, len(a), 512):
            s = slice(start, start + 512)
            matches = tree.query_ball_point(np.c_[x[s] / scale, n[s] / ANGLE], 1, p=np.inf)
            count = np.fromiter(map(len, matches), int)
            if not count.sum():
                continue
            i = start + np.repeat(np.arange(len(count)), count)
            j = np.concatenate(matches).astype(int)
            keep = (np.abs(x[i] - y[j]) <= (rx[i] + ry[j] + EPS)[:, None]).all(1)
            if o is p:
                keep &= i < j
            i, j = i[keep], j[keep]
            dist = np.abs(dot(b[j] - a[i, :1], n[i, None])).max(1)
            good = (dist < EPS) & (dot(n[i], m[j] * sign) >= math.cos(ANGLE))
            i, j, dist = i[good], j[good], dist[good]
            if not len(i):
                continue
            # 分離軸檢查可排除共邊的連續三角形。
            ok = np.ones(len(i), bool)
            for t in (a[i], b[j]):
                for k in range(3):
                    axis = np.cross(n[i], t[:, k] - t[:, k - 1])
                    h, l = dot(a[i], axis[:, None]), dot(b[j], axis[:, None])
                    ok &= (np.minimum(h.max(1), l.max(1)) - np.maximum(h.min(1), l.min(1))) > 1e-7
            for u, v, d in zip(i[ok], j[ok], dist[ok]):
                hit = clip(a[u], b[v], n[u])
                if hit:
                    pt, area = hit
                    side = n[u] if o["side"] != 2 else m[v]
                    yield area, pt, side, d
                    if o["side"] == p["side"] == 2:
                        yield area, pt, -side, d


def hidden(t, pt, direction, length):
    # 射線與三角形相交，起點跳過 1 cm 共面帶。
    a, b, c = t.transpose(1, 0, 2)
    u, v = b - a, c - a
    h = np.cross(direction, v)
    det = dot(u, h)
    s = pt - a
    q = np.cross(s, u)
    with np.errstate(divide="ignore", invalid="ignore"):
        x, y, z = dot(s, h) / det, dot(q, direction) / det, dot(q, v) / det
        return ((x >= 0) & (y >= 0) & (x + y <= 1) & (z > 0.0101) & (z < length)).any()


def viewpoint(o, p, pt, n):
    # wallLOD 用水平距離，THREE.LOD 用三維距離。兩個來源都須處在取樣那一階。
    for length in [3, 14, 22, 32, 42, 55, 70, 90, 105, 125]:
        eye = pt + n * length
        for q in (o, p):
            lev = q["lod"]
            if not lev:
                continue
            dist = math.hypot(eye[0] - q["x"], eye[1] - q["y"], eye[2] - lev[2] if len(lev) > 2 else 0)
            if not lev[0] <= dist < lev[1]:
                break
        else:
            return eye, length
    return None


def inspect(items, pairs, heights):
    lo = np.array([o["lo"] for o in items])
    hi = np.array([o["hi"] for o in items])
    pending = []
    # 同一模板內只解一次共面組合。保留各實例不同的地面與遮蔽物。
    empty = set()
    for i, j in pairs + [(k, k) for k in range(len(items))]:
        o, p = items[i], items[j]
        sig = (
            o["id"],
            tuple(np.round(np.linalg.svd(np.array(o["m"]).reshape(4, 4)[:3, :3], compute_uv=False), 6)),
        )
        if i == j and sig in empty:
            continue
        hits = sorted(candidates(o, p), key=lambda h: -h[0])
        if i == j and not hits:
            empty.add(sig)
        if not hits:
            continue
        for area, pt, n, d in hits:
            view = viewpoint(o, p, pt, n)
            if view is None:
                continue
            eye, length = view
            ids = np.flatnonzero(((lo <= np.maximum(pt, eye)) & (hi >= np.minimum(pt, eye))).all(1))
            if any(hidden(tris(items[k]), pt, n, length) for k in ids):
                continue
            pending.append((i, j, area, pt, eye, d))
    if not pending:
        return []
    points = np.array([np.linspace(pt, eye, 81) for _, _, _, pt, eye, _ in pending])
    floors = heights(points.reshape(-1, 3))[:, 0].reshape(len(points), -1)
    results = {}
    for (i, j, area, pt, eye, d), path, ground in zip(pending, points, floors):
        if (i, j) in results or (path[:, 2] < ground).any():
            continue
        o, p = items[i], items[j]
        name = o["key"] + (" 內部" if i == j else " × " + p["key"])
        identical = o["mat"] == p["mat"] and o.get("worldTex") and d < 1e-6
        hint = "，同世界座標貼圖" if identical else ""
        results[i, j] = finding(
            "plane",
            2 if area >= 0.02 and not identical else 3,
            name,
            pt,
            f"面距 ≤ {1000*d:.2f} mm，共面 {area*10000:.2f} cm²" + hint,
            area=float(area),
            eye=path[-1].tolist(),
            table=o["table"] + "／" + p["table"],
        )
    return list(results.values())
