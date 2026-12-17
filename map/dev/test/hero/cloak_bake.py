"""由舊 GLB 和兩個體型的 motion.json 重烘披肩，貼圖、UV、拓撲與美術法線保留。"""

import sys, struct, json
import numpy as np
from scipy.spatial import cKDTree
from scipy import sparse
import point_cloud_utils as pc
from cloak_distance import read


def surf(b, c):
    p = c.p * c.w.sum(1, keepdims=True)
    v = b.p * b.w.sum(1, keepdims=True)
    # 脊椎、鎖骨、上臂和頸，不含頭和前臂
    k = np.isin(b.j[np.arange(len(v)), b.w.argmax(1)], [1, 2, 3, 4, 8, 9, 32, 33])
    f = b.f[k[b.f].all(1)]
    dis, ix, bc = pc.closest_points_on_mesh(p, v, f)
    tr = f[ix]
    q = (v[tr] * bc[:, :, None]).sum(1)
    nn = np.cross(v[tr[:, 1]] - v[tr[:, 0]], v[tr[:, 2]] - v[tr[:, 0]])
    nn /= np.maximum(np.linalg.norm(nn, axis=1)[:, None], 1e-12)
    return q, nn


def reweight(b, c, arm):
    ids = np.array([1, 2, 3, 4, 8, 9, 32, 33])
    i = np.arange(len(b.p))
    k = np.isin(b.j[i, b.w.argmax(1)], ids)
    p = c.p.copy()
    vp = b.p[k]
    # 綁定空間內插，避免把頭髮或手指當作支撐點。
    tree = cKDTree(vp)
    dis, j = tree.query(p, 12)
    w = 1 / (0.0002 + dis**2)
    w /= w.sum(1)[:, None]
    g = np.zeros((len(i), 66))
    np.add.at(g, (i[:, None], b.j), b.w)
    g = g[k][:, ids]
    x = (g[j] * w[:, :, None]).sum(1)
    a = np.zeros((len(p), 66))
    np.add.at(a, (np.arange(len(p))[:, None], c.j), c.w)
    a = a[:, ids]
    for side in [5, 7]:
        x[:, side - 1] += np.maximum(0, x[:, side] - arm)
        x[:, side] = np.minimum(arm, x[:, side])
    x /= np.maximum(x.sum(1)[:, None], 1e-8)
    x = 0.16 * a + 0.84 * x
    # 在三維空間平滑，同時跨越 UV 接縫。
    d, nn = cKDTree(p).query(p, 32)
    for _ in range(3):
        x = x[nn].mean(1)
    ind = np.argsort(-x, axis=1)[:, :4]
    wt = np.take_along_axis(x, ind, axis=1)
    c.j = ids[ind]
    c.w = wt / wt.sum(1)[:, None]
    q = (vp[j] * w[:, :, None]).sum(1)
    delta = p - q
    L = np.linalg.norm(delta, axis=1)
    c.p += delta * (
        (np.clip((0.035 - L) * 0.44, -0.025, 0.02) / np.maximum(L, 0.01))[:, None]
    )


def adj(c):
    v = c.p
    d, j = cKDTree(v).query(v, 48)
    a = np.exp(-((d / 0.022) ** 2))
    a = a / a.sum(1, keepdims=True)
    return sparse.csr_matrix(
        (a.ravel(), (np.repeat(np.arange(len(v)), j.shape[1]), j.ravel())),
        shape=(len(v), len(v)),
    )


def prep(b, c):
    A = adj(c)
    # 靠近腋窩內襯先往外，避免選到內側。領緣沿脖子縮短。
    p = c.p
    y = p[:, 1]
    x = p[:, 0]
    p[:, 1] -= 0.052 * np.clip((y - 1.09) / 0.12, 0, 1) ** 1.3
    p[:, 0] += (
        np.sign(x)
        * np.clip((abs(x) - 0.12) / 0.06, 0, 1)
        * np.clip((1.12 - y) / 0.1, 0, 1)
        * np.where(x < 0, 0.034, 0.016)
    )
    old = p.copy()
    reweight(b, c, 0.94)
    c.p[:] = old + A @ (p - old)
    # 對距離不足 14 mm 的區域，沿三角面法線推開再平滑。
    q, n = surf(b, c)
    sep = ((p - q) * n).sum(1)
    delta = n * (np.maximum(0.014 - sep, 0)[:, None])
    c.p += A @ delta


def bake(file, out):
    f = open(file, "rb")
    f.seek(12)
    n, t = struct.unpack("<II", f.read(8))
    j = json.loads(f.read(n))
    bb = bytearray(f.read()[8:])
    for g in j["meshes"]:
        sex = g["name"][-1]
        b, c, N, F = read(sys.argv[3 if sex == "m" else 4].removesuffix(".json"))
        ids = [N.index(k) for k in j["extras"]["bones"][sex]]
        assert ids == [1, 2, 3, 4, 8, 9, 32, 33]

        def attr(key):
            a = j["accessors"][g["primitives"][0]["attributes"][key]]
            v = j["bufferViews"][a["bufferView"]]
            return a, np.frombuffer(
                bb,
                dtype={5126: "<f4", 5121: "u1"}[a["componentType"]],
                count=a["count"] * int(a["type"][-1]),
                offset=v["byteOffset"],
            ).reshape(a["count"], -1)

        a, p = attr("POSITION")
        c.p[:] = p
        c.j = np.array(ids)[attr("JOINTS_0")[1]]
        c.w[:] = attr("WEIGHTS_0")[1]
        prep(b, c)
        p[:] = c.p
        a.update(min=p.min(0).tolist(), max=p.max(0).tolist())
        attr("JOINTS_0")[1][:] = np.searchsorted(ids, c.j)
        attr("WEIGHTS_0")[1][:] = c.w
        print(sex, c.w.max(), np.unique(c.j[c.w > 0.01]))
    s = json.dumps(j, separators=(",", ":")).encode()
    s += b" " * (-len(s) % 4)
    open(out, "wb").write(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(s) + len(bb), len(s), b"JSON")
        + s
        + struct.pack("<I4s", len(bb), b"BIN\0")
        + bb
    )


if __name__ == "__main__":
    bake(sys.argv[1], sys.argv[2])
