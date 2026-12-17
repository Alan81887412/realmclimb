"""把離線調好的姿勢增補到披肩修正表。輸入皆為公尺，頂點順序與匯出的 motion.json 相同。"""

import argparse
import gzip
import struct
from pathlib import Path

import numpy as np

from cloak_distance import read, skin

BONES = (
    "Spine",
    "Spine2",
    "Neck",
    "Head",
    "LeftShoulder",
    "LeftArm",
    "LeftForeArm",
    "LeftHand",
    "RightShoulder",
    "RightArm",
    "RightForeArm",
    "RightHand",
)
WIDTH = len(BONES) * 12


def signature(matrices, names):
    """在胸背的座標系內量骨架。對應 cloak_shapes.mjs 的 shapes。"""
    chest = matrices[names.index("mixamorigSpine1")]
    axes = matrices[[names.index("mixamorig" + b) for b in BONES], :3].copy()
    axes[:, :, 3] += axes[:, :, 1] - chest[:3, 3]
    axes[:, :, :3] *= 0.145
    return (chest[:3, :3].T @ axes).reshape(-1)


def unpack(filename):
    raw = gzip.decompress(filename.read_bytes())
    count, n, v, wide = struct.unpack_from("<4I", raw)
    assert len(raw) == 16 + count * WIDTH * 4 + wide * 6 + n * 6 + count * v * 3
    centers = np.frombuffer(raw, "<f4", count * WIDTH, 16).reshape(count, WIDTH)
    start = 16 + centers.nbytes
    ids = np.frombuffer(raw, "<u4", wide, start)
    values = np.frombuffer(raw, "<i2", wide, start + 4 * wide)
    inset = np.frombuffer(raw, "<i2", 3 * n, start + 6 * wide).reshape(n, 3)
    x = np.frombuffer(raw, "i1", -1, start + 6 * wide + inset.nbytes).astype("<i2")
    x[ids] = values
    return inset, centers, x.reshape(count, v, 3)


def encode(inset, centers, offsets):
    count, v, _ = offsets.shape
    assert centers.shape == (count, WIDTH) and inset.shape[1] == 3
    assert np.isfinite(centers).all() and np.isfinite(offsets).all()
    assert abs(offsets.astype(float)).max() < 32768
    x = offsets.astype("<i2").ravel()
    ids = np.flatnonzero((x < -127) | (x > 127)).astype("<u4")
    raw = b"".join(
        (
            struct.pack("<4I", count, len(inset), v, len(ids)),
            centers.astype("<f4").tobytes(),
            ids.tobytes(),
            x[ids].tobytes(),
            inset.astype("<i2").tobytes(),
            x.astype("i1").tobytes(),
        )
    )
    return gzip.compress(raw, compresslevel=5, mtime=0)


def add(args):
    inset, centers, offsets = unpack(args.table)
    body, cloth, names, poses = read(str(args.motion.with_suffix("")))
    assert len(inset) == len(body.p) and len(cloth.p) == offsets.shape[1]
    m = poses[args.action][args.step]
    target = np.load(args.corrected, allow_pickle=False)
    assert target.shape == cloth.p.shape and np.isfinite(target).all()
    key = signature(m, names)
    # 以 0.5 mm 為單位，將實際修正量轉回胸背局部座標。相同骨架不能有兩套答案。
    chest = m[names.index("mixamorigSpine1"), :3, :3]
    delta = np.rint(2000 * (target - skin(cloth, m)) @ np.linalg.inv(chest.T))
    dist = np.linalg.norm(centers - key, axis=1)
    if dist.min() < 1e-5:
        centers = centers.copy()
        centers[dist.argmin()] = key
        if np.max(abs(delta)) >= 32768:
            raise ValueError("超出修正範圍")
        offsets[dist.argmin()] = delta
    else:
        centers = np.vstack((centers, key))
        offsets = np.concatenate((offsets, delta[None]))
    args.out.write_bytes(encode(inset, centers, offsets))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("table", type=Path, help="原始 wolf_m.dat 或 wolf_f.dat")
    parser.add_argument("motion", type=Path)
    parser.add_argument("action")
    parser.add_argument("step", type=int)
    parser.add_argument(
        "corrected",
        type=Path,
        help="已做碰撞與邊長約束的頂點座標，形狀為 (3469,3) 的 .npy",
    )
    parser.add_argument("out", type=Path)
    add(parser.parse_args())
