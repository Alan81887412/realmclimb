"""全部座標均為地圖 X、Y、海拔。外框只淘汰不相交的配對，命中由三角形決定。"""

from collections import defaultdict

import numpy as np
import base64


def normals(t):
    return np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])


def rays(t, xy):
    """從上往下的平行射線，回傳各射線命中的面高。以重心座標排除落在三角形外的點。"""
    a, b, c = t.transpose(1, 2, 0)
    u, v = b - a, c - a
    det = u[0] * v[1] - v[0] * u[1]
    valid = abs(det) > 1e-12
    a, u, v, det = a[:, valid], u[:, valid], v[:, valid], det[valid]
    for off in range(0, len(xy), 24):
        x, y = xy[off : off + 24].T
        dx = x[:, None] - a[0]
        dy = y[:, None] - a[1]
        s = (dx * v[1] - dy * v[0]) / det
        r = (dy * u[0] - dx * u[1]) / det
        rows, cols = np.where((s >= -1e-8) & (r >= -1e-8) & (s + r <= 1 + 1e-8))
        hits = a[2, cols] + s[rows, cols] * u[2, cols] + r[rows, cols] * v[2, cols]
        for i in range(len(x)):
            yield np.unique(hits[rows == i].round(6))


def spans(t, xy):
    # 以成對進出面積分。開口或破面的奇數交點不當作實心。
    for h in rays(t, xy):
        yield [] if len(h) % 2 else h.reshape(-1, 2)


def volume(a, b, n=16):
    """相同材質兩物件，從交集投影內抽柱，積分共同的實心長度。"""
    lo, hi = np.maximum(a["lo"], b["lo"]), np.minimum(a["hi"], b["hi"])
    if np.any(hi <= lo):
        return 0, 0
    dx, dy, _ = hi - lo
    xy = lo[:2] + (np.indices((n, n)).reshape(2, -1).T + [0.473, 0.531]) * [dx / n, dy / n]
    length = 0
    for u, v in zip(spans(tris(a), xy), spans(tris(b), xy)):
        for h, k in u:
            for l, m in v:
                length += max(0, min(k, m) - max(h, l))
    shared = length * dx * dy / (n * n)
    if shared < 0.0005:
        return 0, 0

    def solid(o):
        if "solid" not in o:
            size = o["hi"] - o["lo"]
            pts = o["lo"][:2] + (np.indices((n, n)).reshape(2, -1).T + [0.473, 0.531]) * size[:2] / n
            o["solid"] = (
                sum(k - h for row in spans(tris(o), pts) for h, k in row) * size[0] * size[1] / (n * n)
            )
        return o["solid"]

    small = min(solid(a), solid(b))
    return shared, min(1, shared / small) if small > 0 else 0


def tris(o):
    return o["p"][o["ix"]]


def samples(o):
    """底部各支點與底面中心取樣，另取上半部表面檢查外露比例。"""
    t = tris(o)
    p = o["p"]
    low = o["lo"][2]
    bottom = t[t[:, :, 2].min(1) < low + 0.15].mean(1)
    pool = np.vstack((p[p[:, 2] < low + 0.15], bottom))
    pool = pool[pool[:, 2].argsort()]

    def select(q, n):
        if len(q) <= n:
            return q
        return q[np.linspace(0, len(q) - 1, n, dtype=int)]

    # 坡上的支點未必是最低點，另取向下的斜面與側緣。
    under = t[normals(t)[:, 2] < 0]
    return np.vstack((select(pool, 96), select(under.mean(1), 48), select(p, 48))), select(
        p[p[:, 2].argsort()], 128
    )


def terrain(page, points):
    xy = points[:, :2]
    # 二進位批次傳輸避免幾十萬點逐點穿過 Playwright。
    query = """s=>{
      const arr=new Float64Array(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)
      for(let i=0;i<arr.length;i+=2){
        const x=arr[i],y=arr[i+1]
        arr[i]=__dbg.gridH(x,y);arr[i+1]=__dbg.waterAt(x,y)
      }
      const bytes=new Uint8Array(arr.buffer)
      let text=''
      for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384))
      return btoa(text)
    }"""
    result = []
    for i in range(0, len(xy), 32768):
        encoded = base64.b64encode(xy[i : i + 32768].astype("<f8").tobytes()).decode()
        result.append(
            np.frombuffer(base64.b64decode(page.evaluate(query, encoded)), "<f8").reshape(-1, 2)
        )
    return np.vstack(result)


def label(o):
    return o["key"]


def finding(kind, level, key, pos, detail, **extra):
    return dict(kind=kind, level=level, key=key, pos=np.asarray(pos).tolist(), detail=detail, **extra)


def nearby(items):
    lo = np.array([o["lo"] for o in items])
    hi = np.array([o["hi"] for o in items])
    for i, o in enumerate(items):
        near = np.flatnonzero(
            ((hi[i] + [0.01, 0.01, 0.01] >= lo) & (hi + [0.01, 0.01, 0.16] >= lo[i])).all(1)
        )
        yield [j for j in near if i != j]


def scan(items, heights):
    # 依放置點合併不同子材質，例如瞭望塔上的兩盞燈由塔架支撐。
    items = [
        o for o in items if o["key"] != "PlaneGeometry" and 0 <= o["x"] <= 1200 and 0 <= o["y"] <= 1100
    ]
    adj = list(nearby(items))
    groups = defaultdict(list)
    for i, o in enumerate(items):
        # 程式橫樑與欄杆可能從側面接柱。只對獨立底座、道具及整組匯入物測承重。
        if o["table"] == "程式幾何" and o["key"] not in ("CylinderGeometry", "BoxGeometry"):
            continue
        if o["table"] == "程式幾何" and o["key"] == "BoxGeometry" and max(o["hi"][:2] - o["lo"][:2]) > 4:
            continue
        groups[o["root"]].append(i)
    todo = []
    for ids in groups.values():
        o = min((items[i] for i in ids), key=lambda t: t["lo"][2])
        b, t = samples(o)
        parts = [samples(items[i])[0] for i in ids if items[i] is not o]
        todo.append((ids, o, np.vstack([b, *parts]), t))
    floors = iter(heights(np.vstack([q for _, _, b, t in todo for q in (b, t)])))
    found = []
    for ids, o, b, t in todo:
        ground = np.array([next(floors) for _ in b])
        surface = np.array([next(floors)[0] for _ in t])
        gap = b[:, 2] - ground.max(1)
        if gap.min() > 0.15:
            others = set(j for i in ids for j in adj[i]) - set(ids)
            for j in others:
                for k, z in enumerate(rays(tris(items[j]), b[:, :2])):
                    under = z[z <= b[k, 2] + 0.02]
                    if len(under):
                        gap[k] = min(gap[k], b[k, 2] - under[-1])
                if gap.min() <= 0.15:
                    break
            if gap.min() > 0.15:
                found.append(
                    finding(
                        "float",
                        2 if gap.min() > 0.4 else 3,
                        label(o),
                        b[gap.argmin()],
                        f"最近下方支撐差 {gap.min():.3f} m，{len(b)} 射線",
                        gap=float(gap.min()),
                        table=o["table"],
                    )
                )
        height = max(items[i]["hi"][2] for i in ids) - o["lo"][2]
        if 0.05 < height <= 2.5 and len(ids) == 1 and max(o["hi"][:2] - o["lo"][:2]) <= 4:
            visible = max(0, (t[:, 2] - surface).max()) / height
            if visible < 0.4:
                found.append(
                    finding(
                        "buried",
                        2 if visible < 0.1 else 3,
                        label(o),
                        t[-1],
                        f"最高外露 {visible:.2%}，全高 {height:.2f} m",
                        burial=1 - float(visible),
                        table=o["table"],
                    )
                )
    print("支撐檢查", len(groups), len(found), flush=True)
    pairs = []
    for i, o in enumerate(items):
        for j in adj[i]:
            if j <= i:
                continue
            other = items[j]
            if o["root"] == other["root"]:
                continue
            if np.any(o["lo"] > other["hi"] + 0.01):
                continue
            pairs.append((i, j))
            if o["mat"] != other["mat"]:
                continue
            v, r = volume(o, other)
            if r >= 0.25:
                pos = (np.maximum(o["lo"], other["lo"]) + np.minimum(o["hi"], other["hi"])) / 2
                found.append(
                    finding(
                        "embed",
                        2 if r > 0.5 else 3,
                        label(o) + " × " + label(other),
                        pos,
                        f"共同實心 {v:.4f} m³，占較小件 {r:.1%}",
                        table=o["table"],
                        ratio=float(r),
                    )
                )
    print("體積檢查", len(pairs), len(found), flush=True)
    return items, pairs, found, len(groups)
