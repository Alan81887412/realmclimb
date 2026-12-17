"""重播遊戲求解器並與 T171 膠囊比較。披肩頂點及三角形中心都要測，避免兩端在體外卻橫穿手臂。"""

import csv, json, sys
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


def report(path):
    import subprocess

    path = path.resolve()
    b, c, n, frames = read(str(path / "motion"))
    subprocess.run(
        ["node", Path(__file__).with_name("cloak_replay.mjs"), path], check=True
    )
    results = np.fromfile(path / "final.bin", dtype="<f4").reshape(-1, len(c.p), 3)
    assert len(results) == sum(map(len, frames.values()))
    it = iter(results)
    lining = pc.closest_points_on_mesh(c.p, b.p, b.f)[0] < 0.025
    edges = np.concatenate([c.f[:, [i, (i + 1) % 3]] for i in range(3)])

    def lengths(p):
        return np.linalg.norm(p[edges[:, 0]] - p[edges[:, 1]], axis=1)

    rest = lengths(c.p)
    failures = 0
    with open(path / "distance.csv", "w") as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(
            "look action step before_in before_lining depth lining outer old_edge99 edge99 edge_max face_depth face_count".split()
        )
        for key, poses in frames.items():
            for step, m in enumerate(poses):
                old = wrap(skin(c, m), m, path.name[0])
                p = next(it).astype(float)
                assert np.isfinite(p).all()
                d = pc.signed_distance_to_mesh(
                    np.vstack((p, old, p[c.f].mean(axis=1))), skin(b, m), b.f
                )[0]
                now, was, centers = np.split(d * 1000, [len(p), 2 * len(p)])
                e = 1000 * (lengths(p) - rest)
                failures += int(
                    min(now.min(), centers.min()) < -2 or now[lining].max() > 25
                )
                w.writerow(
                    [
                        path.name,
                        key,
                        step,
                        *np.round(
                            [
                                max(0, -was.min()),
                                was[lining].max(),
                                max(0, -now.min()),
                                now[lining].max(),
                                now.max(),
                                1000 * np.percentile(lengths(old) - rest, 99),
                                np.percentile(e, 99),
                                e.max(),
                                max(0, -centers.min()),
                            ],
                            3,
                        ),
                        int((centers < -2).sum()),
                    ]
                )
    if failures:
        raise SystemExit(f"{failures} 幀超過 2 / 25 mm")


if __name__ == "__main__":
    report(Path(sys.argv[1]))
