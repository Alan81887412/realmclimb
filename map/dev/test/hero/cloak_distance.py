"""用實際匯出的骨矩陣重播 r128 蒙皮、膠囊外推，量披肩頂點到身體三角面的有號距離。"""

import csv, json, sys, struct
from pathlib import Path
import numpy as np
import point_cloud_utils as pc
from types import SimpleNamespace


def unpack(g):
    p, j, w, f = (np.array(g[k]).reshape(-1, s) for k, s in zip("pjwf", [3, 4, 4, 3]))
    return SimpleNamespace(p=p, j=j, w=w, f=f.astype(np.int32))


def read(fn):
    d = json.load(open(fn + ".json"))
    return (
        unpack(d["body"]),
        unpack(d["cloth"]),
        d["names"],
        {
            k: np.array(v).reshape(len(v), -1, 4, 4).transpose(0, 1, 3, 2)
            for k, v in d["frames"].items()
        },
    )


def mat(g, M):
    return np.einsum("ij,ijkl->ikl", g.w, M[g.j, :3])


def skin(g, M):
    m = mat(g, M)
    return np.ascontiguousarray(np.einsum("ijk,ik->ij", m[:, :, :3], g.p) + m[:, :, 3])


def wrap(p, m, sex):
    z = 0.022 if sex == "f" else -0.013

    def at(k, x, y, z):
        return m[k, :3] @ np.r_[x, y, z, 1]

    def push(p, a, b, r):
        u = b - a
        v = p - a - np.clip((p - a) @ u / max(u @ u, 1e-8), 0, 1)[:, None] * u
        d = np.sqrt((v * v).sum(1))[:, None]
        p += v * (np.clip(r - d, 0, None) / np.maximum(0.034, d))

    def side(s, base):
        ua = at(base, 0.155 * s, 1.042, z)
        ub = at(base, 0.25 * s, 0.88 if sex == "f" else 0.865, z)
        fa = at(base + 1, 0.25 * s, 0.88 if sex == "f" else 0.865, z)
        fb = at(base + 1, 0.35 * s, 0.75 if sex == "f" else 0.735, z + 0.014)
        push(
            p, fb, at(base + 2, 0.41 * s, 0.70 if sex == "f" else 0.66, z + 0.01), 0.059
        )
        push(p, fa, fb, 0.068)
        push(p, ua, ub, 0.079)
        push(p, at(base - 1, 0.066 * s, 1.045, z + 0.01), ua, 0.095)

    head = at(5, 0, 1.376, 0.043)
    push(p, head, head, 0.243)
    side(1, 9)
    side(-1, 33)
    push(p, at(1, 0, 0.94, z + 0.04), at(2, 0, 1.04, z + 0.033), 0.127)
    return p


def original(file, sex):
    raw = Path(file).read_bytes()
    n = struct.unpack_from("<I", raw, 12)[0]
    j = json.loads(raw[20 : 20 + n])
    mesh = next(g for g in j["meshes"] if g["name"] == "cloak_wolf_" + sex)
    a = j["accessors"][mesh["primitives"][0]["attributes"]["POSITION"]]
    offset = j["bufferViews"][a["bufferView"]]["byteOffset"]
    return (
        np.frombuffer(raw, "<f4", count=a["count"] * 3, offset=28 + n + offset)
        .reshape(-1, 3)
        .astype(float)
    )


def report(path, old):
    sex = path.name[0]
    b, c, n, frames = read(str(path / "motion"))
    assert [
        n[i].removeprefix("mixamorig") for i in [1, 2, 5, 8, 9, 10, 11, 32, 33, 34, 35]
    ] == [
        "Spine",
        "Spine1",
        "Head",
        "LeftShoulder",
        "LeftArm",
        "LeftForeArm",
        "LeftHand",
        "RightShoulder",
        "RightArm",
        "RightForeArm",
        "RightHand",
    ]
    assert np.allclose(c.w.sum(1), 1)
    base = original(old, sex)
    lining = pc.closest_points_on_mesh(c.p, b.p, b.f)[0] < 0.025
    with open(path / "distance.csv", "w") as out:
        w = csv.writer(out)
        w.writerow(
            "look action step before_in before_out depth gap lining vertices nearest".split()
        )
        for key, poses in frames.items():
            for step, m in enumerate(poses):
                p = wrap(skin(c, m), m, sex)
                d, fi, bc = pc.signed_distance_to_mesh(
                    np.vstack((p, base)), skin(b, m), b.f
                )
                now, was = np.split(d * 1000, 2)
                i = now.argmin()
                v = b.f[fi[i], bc[i].argmax()]
                bone = n[b.j[v, b.w[v].argmax()]].removeprefix("mixamorig")
                w.writerow(
                    [
                        path.name,
                        key,
                        step,
                        *np.round(
                            [
                                max(0, -was.min()),
                                was.max(),
                                max(0, -now.min()),
                                now.max(),
                                now[lining].max(),
                            ],
                            3,
                        ),
                        int((now < 0).sum()),
                        bone,
                    ]
                )


if __name__ == "__main__":
    report(Path(sys.argv[1]), sys.argv[2])
