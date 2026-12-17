"""重播遊戲使用的姿勢修正及身體遮蔽。披肩頂點及三角形中心都要測，避免兩端在體外卻橫穿手臂。"""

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
    inset = np.fromfile(path / "inset.bin", dtype="<i2").reshape(-1, 3) * 1e-6
    assert np.linalg.norm(inset, axis=1).max() < 0.020
    b.p += inset
    failures = 0
    with open(path / "distance.csv", "w") as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(
            "look action step depth lining face_depth mid_depth edge99 edge_max edge_excess pass".split()
        )
        for key, poses in frames.items():
            for step, m in enumerate(poses):
                p = skin(c, m) + next(it)
                assert np.isfinite(p).all()
                # 與 T171b 相同的面重心，另加上所有邊中點。
                d = (
                    pc.signed_distance_to_mesh(
                        np.vstack((p, p[c.f].mean(1), p[edges].mean(1))),
                        skin(b, m),
                        b.f,
                    )[0]
                    * 1000
                )
                assert np.isfinite(d).all()
                verts, faces, mids = np.split(d, [len(p), len(p) + len(c.f)])
                e = 1000 * (lengths(p) - rest)
                gap = verts[lining].max()
                excess = (e - 200 * rest).max()
                p99 = np.percentile(e, 99)
                passed = (
                    d.min() >= -2
                    and gap <= 25
                    and excess <= 2
                    and p99 <= 5
                    and e.max() <= 10
                )
                failures += int(not passed)
                w.writerow(
                    [
                        path.name,
                        key,
                        step,
                        *np.round(
                            [
                                max(0.0, -verts.min()),
                                gap,
                                max(0.0, -faces.min()),
                                max(0.0, -mids.min()),
                                p99,
                                e.max(),
                                excess,
                            ],
                            4,
                        ),
                        int(passed),
                    ]
                )
    if failures:
        raise SystemExit(f"{failures} 幀超過穿透、浮空或拉伸門檻")


if __name__ == "__main__":
    report(Path(sys.argv[1]))
