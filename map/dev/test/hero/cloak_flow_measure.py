"""以遊戲輸出的逐幀骨矩陣和實際上傳的 mantle 緩衝量測。"""

import json, csv, subprocess, argparse
from pathlib import Path
from multiprocessing import Pool
import numpy as np
import point_cloud_utils as pc
from cloak_distance import read, skin
from cloak_shapes import unpack


def load(path, replay=False):
    global b, c, poses, offsets, inner, edges, base
    b, c, n, _ = read(str(path / "motion"))
    sex = "m" if len(b.p) == 19500 else "f"
    inner = pc.closest_points_on_mesh(c.p, b.p, b.f)[0] < 0.025
    b.p += (
        unpack(Path(__file__).resolve().parents[3] / "m" / f"wolf_{sex}.dat")[0]
        * 1.0e-6
    )
    a = len(n) * 16
    buf = np.memmap(path / "live.bin", mode="r", dtype="<f4").reshape(
        -1, a + len(c.p) * 3
    )
    poses = buf[:, :a].reshape(len(buf), -1, 4, 4).transpose(0, 1, 3, 2)
    offsets = buf[:, a:].reshape(len(buf), -1, 3)
    if replay:
        offsets = np.memmap(path / "final.bin", mode="r", dtype="<f4").reshape(
            len(poses), -1, 3
        )
        assert offsets.shape[1] == len(c.p)
    edges = np.concatenate([c.f[:, [i, (i + 1) % 3]] for i in range(3)])
    base = np.linalg.norm(c.p[edges[:, 0]] - c.p[edges[:, 1]], axis=1)


def measure(i):
    m = poses[i]
    p = skin(c, m) + offsets[i]
    body = skin(b, m)
    d = (
        pc.signed_distance_to_mesh(
            np.vstack([p, p[c.f].mean(1), p[edges].mean(1)]), body, b.f
        )[0]
        * 1000
    )
    assert np.isfinite(d).all()
    v, f, e = np.split(d, [len(p), len(p) + len(c.f)])
    z = np.linalg.norm(p[edges[:, 0]] - p[edges[:, 1]], axis=1) * 1000 - 1000 * base
    return (
        i,
        max(0, -v.min()),
        max(0, -f.min()),
        max(0, -e.min()),
        v[inner].max(),
        np.percentile(z, 99),
        z.max(),
        (z - 200 * base).max(),
    )


def coverage(logs):
    # 計算實際發生的動作，不能只看有沒有送出按鍵。
    counts = dict.fromkeys(
        [
            "fade",
            "running_attack",
            "roll_combo",
            "interrupt",
            "moving_draw",
            "moving_stow",
            "land_sprint",
        ],
        0,
    )
    for i, r in enumerate(logs):
        assert i == r[0]
        if sum(0.0001 < w < 0.9999 for _, w in r[11]) >= 2:
            counts["fade"] += 1
        if i == 0:
            continue
        prev = logs[i - 1]
        moving = (r[9] - prev[9]) ** 2 + (r[10] - prev[10]) ** 2 > 0.000001
        if r[6] and moving:
            counts["moving_draw" if r[6] > 0 else "moving_stow"] += 1
        if r[5] and prev[3] is not None and r[3] is None:
            counts["interrupt"] += 1
        if r[3] == 12 and prev[3] is None and prev[2] == "MH_RUN":
            counts["running_attack"] += 1
        if r[4] == "roll" and prev[4] != "roll":
            codes = [
                logs[j][3]
                for j in range(i, min(len(logs), i + 90))
                if logs[j][3] is not None and logs[j][3] != logs[j - 1][3]
            ]
            if codes[:3] == [0, 1, 2]:
                counts["roll_combo"] += 1
        if (
            not prev[7]
            and r[7]
            and r[2] == "MH_JUMP_LAND"
            and any(t[2] == "MH_RUN" for t in logs[i : i + 16])
        ):
            counts["land_sprint"] += 1
    print("交叉淡化及移動拔收劍記幀數，其餘記次數", counts)
    if len(logs) >= 900 and (min(counts.values()) < 1 or logs[-1][-1] <= logs[0][-1]):
        raise ValueError("未涵蓋指定動作或披肩位移沒有更新")
    return counts


def summary(path, logs, rows, mode):
    coverage(logs)
    q = np.array(rows)
    assert q.shape == (len(logs), 8) and np.isfinite(q).all()
    z = q[:, 1:]
    failures = (z > [2, 2, 2, 25, 5, 10, 2]).any(axis=1)
    print("頂點、重心、邊中點、離身、邊長 P99、單邊、超過原長 20% 的增加量（mm）")
    print("P50、P99、最大值", np.round(np.percentile(z, [50, 99, 100], axis=0), 4))
    print("超限", failures.sum(), "/", len(rows))
    print("最深十幀", np.argsort(-z[:, :3].max(axis=1), kind="stable")[:10])
    with (path / (mode + ".csv")).open("w") as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(
            "frame vertex face mid gap p99 longest excess action event attack dodge hit blade ground sprint fade pass".split()
        )
        for row, log, bad in zip(rows, logs, failures):
            i = log[0]
            assert i == row[0]
            fading = sum(0.0001 < x[1] < 0.9999 for x in log[11]) >= 2
            w.writerow(
                [
                    i,
                    *np.round(row[1:], 5),
                    log[2],
                    log[1],
                    *log[3:9],
                    int(fading),
                    int(not bad),
                ]
            )
    if failures.any() and mode == "after":
        raise SystemExit("混合動作超限")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--jobs", type=int, default=3)
    parser.add_argument(
        "--replay", action="store_true", help="用當前遊戲修正重播已錄好的動作"
    )
    args = parser.parse_args()
    path = args.path
    logs = json.loads((path / "log.json").read_text())
    if args.replay:
        subprocess.run(
            ["node", Path(__file__).with_name("cloak_replay.mjs"), path, "--flow"],
            check=True,
        )
    load(path, args.replay)
    assert len(logs) == len(poses)
    with Pool(args.jobs, initializer=load, initargs=(path, args.replay)) as pool:
        rows = list(pool.imap(measure, range(len(poses)), chunksize=10))
    summary(path, logs, rows, "after" if args.replay else "before")
