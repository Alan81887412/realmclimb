"""從 T21 攝影棚的 --skills 記錄統計。滑動沿用同一組連續兩格承重頂點。"""

import json
from math import acos, degrees, hypot
from pathlib import Path
import sys

folder = Path(sys.argv[1])
passed = True
for sex in "mf":
    rows = json.loads((folder / (sex + "seq.json")).read_text())["I"]
    single = json.loads((folder / (sex + ".json")).read_text())
    for name, hit in [
        ("MH_JUMP", 27),
        ("MH_JUDGE", 27),
        ("MH_SPIN", 21),
        ("MH_REAP", 21),
    ]:
        frames = [r for r in rows if r["name"] == name]
        before, at, after = frames[hit - 2 : hit + 1]
        # 在角色座標中排除躍進與沿長軸伸縮，再量刃寬方向和切向速度的銳角。
        v = [b - a for a, b in zip(before["tip"], after["tip"])]
        v[2] -= after["z"] - before["z"]

        def dot(a, b):
            return sum(x * y for x, y in zip(a, b))

        axis = [b - a for a, b in zip(at["base"], at["tip"])]
        scale = dot(axis, v) / dot(axis, axis)
        v = [x - scale * y for x, y in zip(v, axis)]
        angle = degrees(acos(min(1, abs(dot(v, at["edge"])) / hypot(*v))))
        grounded = next(
            (j + 1 for j, r in enumerate(frames) if j > 15 and min(r["soles"]) <= 0.02),
            None,
        )
        low = min(r["y"] for r in frames)
        slide = sum(r["slide"] for r in frames)
        peak = max(r["slide"] for r in frames)
        cut = sum(r["cut"] for r in frames)
        arm = sum(r["arm"] for r in frames)
        x = at["tip"][0]
        z = at["tip"][2] - at["z"]
        print(
            sex,
            name,
            "片段",
            round(at["t"], 4),
            "劍尖橫向、前方 cm",
            round(x * 100, 1),
            round(z * 100, 1),
            "刃角",
            round(angle, 1),
            "最低、累積滑、單格峰值 cm",
            *(round(100 * v, 3) for v in (low, slide, peak)),
            "劍、臂交叉",
            cut,
            arm,
            "行程",
            round(sum(r["dz"] for r in frames), 4)
        )
        if name in ("MH_JUDGE", "MH_REAP"):
            raw = single[name]
            recovery = rows[rows.index(frames[-1]) + 1 : rows.index(frames[-1]) + 22]
            passed &= len(recovery) == 21 and all(
                r["y"] >= 0 and not r["cut"] and not r["arm"] for r in recovery
            )
            passed &= len(raw) == (35 if name == "MH_JUDGE" else 32)
            passed &= all(y >= 0 and not a and not b for y, a, b in raw)
            passed &= (
                low >= 0
                and slide < 0.02
                and peak < 0.01
                and not cut
                and not arm
                and z > 0.8
                and abs(x) < 0.10
                and angle < 30
            )
            if name == "MH_JUDGE":
                print("接地格", grounded)
                passed &= grounded == hit and abs(sum(r["dz"] for r in frames[:hit]) - 6) < 1e-6
            else:
                passed &= all(min(r["soles"]) <= 0.02 for r in frames)
if not passed:
    sys.exit("未通過技能驗收")
