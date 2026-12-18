from pathlib import Path
from collections import Counter, defaultdict
from statistics import median
from math import ceil
import csv, json

D = Path(__file__).resolve().parents[2] / "docs/t181"


def read(k):
    return json.loads((D / (k + ".json")).read_text())


def summary(d):
    s = sorted(d)
    return [
        len(d),
        "%.3f" % median(s),
        *["%.3f" % s[ceil(p * len(s)) - 1] for p in [0.90, 0.95, 1]],
        sum(x >= 4 for x in s),
        sum(x > 4 for x in s),
    ]


groups = defaultdict(list)
long = []


def add(pool, area, sp, hour, mode, ident, start, frames, states, x, y, cut):
    d = frames / 30
    groups[(pool, "全體")].append(d)
    for tag in [area, mode, sp, str(hour)]:
        groups[(pool, tag)].append(d)
    if set(states) <= {"idle", "turn", "blocked", "agg"}:
        groups[(pool, "遊走")].append(d)
    if frames >= 120:
        long.append(
            [
                pool,
                area,
                sp,
                hour,
                mode,
                ident,
                start,
                frames,
                round(d, 3),
                x,
                y,
                *[
                    states.get(s, 0)
                    for s in (
                        "idle",
                        "turn",
                        "blocked",
                        "home",
                        "return",
                        "agg",
                        "chase",
                    )
                ],
                cut,
                json.dumps(states),
            ]
        )


for suffix, label in [
    ("-before", "原版"),
    ("-stable", "解卡"),
    ("-trial", "首輪錯峰"),
    ("", "錯峰"),
]:
    m = read("mob" + suffix)
    if "packs" in m:
        print(
            label,
            "群組幀、全休、至少兩隻休、全體零位移",
            [sum(r[k] for r in m["packs"]) for k in range(5, 9)],
        )
    for h, mode, i, j, n, x, y, states, cut in m["rows"]:
        _, sp, area, *_ = m["records"][i]
        add("原生" + label, area, sp, h, mode, i, j, n, states, x, y, cut)
    for zone, sp, h, mode, tide, chase, home, runs in read("terrain" + suffix):
        for start, n, states, x, y, cut in runs:
            add("跨區" + label, zone, sp, h, mode, "", start, n, states, x, y, cut)
with (D / "stops.csv").open("w", encoding="utf-8-sig") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "組別 區域 物種 時鐘 情境 原生編號 起始幀 幀數 秒 X Y 休息 轉向 受阻 回巢甲 回巢乙 殘留仇恨 追擊 截尾 狀態幀數".split()
    )
    w.writerows(sorted(long, key=lambda x: -x[7]))
with (D / "distribution.csv").open("w", encoding="utf-8-sig") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "組別 條件 段數 中位秒 P90秒 P95秒 最長秒 至少四秒段數 超過四秒段數".split()
    )
    for k, d in groups.items():
        w.writerow([*k, *summary(d)])
        print(*k, *summary(d))
print(Counter(tuple(sorted(json.loads(x[-1]))) for x in long))
for pool in ["edge-before", "edge"]:
    rows = [r for r in read(pool) if r[1] != "deer"]
    print(pool, sum(r[4] > 0 for r in rows), summary([r[3] / 30 for r in rows]))
for s in ("m", "f", "f-201"):
    for suffix in ["-before", ""]:
        rows = read(s + suffix)
        print(
            s + suffix,
            len(rows),
            min(r[2] for r in rows),
            max(r[7] for r in rows),
            sum(r[2] < -1 for r in rows),
            sum(r[7] > 25 for r in rows),
        )
for phase in ["before", "after"]:
    d = defaultdict(list)
    for x in read("sound-" + phase):
        name = x["name"]
        if name == "hidden":
            continue
        if name == "visible":
            d[name].append(x["notify"])
            continue
        if name == "suspend":
            d[name].append(x["resume"])
            continue
        src = x["sources"]
        if name in ("battle", "meadow", "salo", "end"):
            src = [s for s in src if s["loop"]]
        d[name].append(min(s["pcm"] for s in src if "pcm" in s))
    print(phase, {k: [round(v, 1) for v in values] for k, values in d.items()})
