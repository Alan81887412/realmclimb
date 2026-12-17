"""建立或核對男女內收向量，以 T171 全模量覆蓋範圍，法線射線必須也打到減面版。"""

import argparse
import json
from pathlib import Path

import numpy as np
import point_cloud_utils as pc
from scipy.spatial import cKDTree

from cloak_distance import unpack


def fade(x):
    u = x.clip(0, 1)
    return u * u * (3 - 2 * u)


def mask(body, normals, full, lite):
    p = body.p
    d, i, bc = pc.closest_points_on_mesh(p, full.p, full.f)
    q = (full.p[full.f[i]] * bc[:, :, None]).sum(axis=1)
    # 只收肩、鎖骨、胸背與上臂上緣。外露側、前臂和頸以上維持原形。
    bone = body.j[np.arange(len(p)), body.w.argmax(axis=1)]
    x, y = abs(p[:, 0]), p[:, 1]
    weight = fade((0.07 - d) / 0.043) * fade(((q - p) * normals).sum(axis=1) / 0.014)
    weight *= np.isin(bone, [1, 2, 3, 8, 9, 32, 33]) * fade((y - 0.905) / 0.057)
    weight *= 1 - fade((x - 0.133) / 0.035) * fade((0.997 - y) / 0.042)
    # 同位置 UV 接縫取同一位移，防止收縮時撕開。
    _, inv = np.unique(p, axis=0, return_inverse=True)
    inv = inv.ravel()
    shared = np.zeros((inv.max() + 1, 3))
    np.add.at(shared, inv, normals * weight[:, None])
    delta = -0.018 * shared[inv] / np.bincount(inv)[inv, None]
    tri, _, depth = pc.ray_mesh_intersection(lite.p, lite.f, p, normals)
    covered = (tri >= 0) & (depth < 0.085)
    dist = cKDTree(p[~covered]).query(p)[0]
    delta *= fade(dist[:, None] / 0.012)
    assert not np.any(delta[~covered])
    return np.rint(delta * 1e6).astype("<i2")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path, help="T171 完整網格的 motion.json")
    parser.add_argument("current", type=Path, help="T171c 減面版的 motion.json")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    full = unpack(json.loads(args.reference.read_text())["cloth"])
    raw = json.loads(args.current.read_text())
    body, lite = unpack(raw["body"]), unpack(raw["cloth"])
    inset = mask(body, np.array(raw["body"]["n"]).reshape(-1, 3), full, lite)
    if args.out:
        inset.tofile(args.out)
    else:
        assert inset.tobytes() == args.current.with_name("inset.bin").read_bytes()
    print(
        "遮蔽頂點",
        np.any(inset, axis=1).sum(),
        "內收上限 mm",
        np.linalg.norm(inset, axis=1).max() / 1000,
    )
