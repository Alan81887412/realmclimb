import collections
import json
import math
import statistics as s
import sys
from pathlib import Path


def analyze(d):
    events = d["events"]
    frames = d["frames"]
    n = len(frames)
    stack = []
    loop = []
    last = 0
    has = collections.Counter()
    ms = collections.Counter()
    gc = collections.Counter()
    saved = 0
    for e in sorted(events, key=lambda x: x["ts"]):
        if e["name"] == "TimeStamp":
            k = e["args"]["data"]["message"]
            if k[:1] not in ("+", "-"):
                continue
            if stack:
                elapsed = e["tts"] - last
                ms[stack[-1]] += elapsed
                if stack[0] == "frame":
                    loop[-1][stack[-1]] += elapsed
            last = e["tts"]
            if k[0] == "+":
                if k == "+frame":
                    loop.append(collections.Counter())
                stack.append(k[1:])
                has[k[1:]] += 1
            else:
                assert stack.pop() == k[1:]
        else:
            gc[e["name"]] += 1
            a = e["args"]
            saved += a.get("usedHeapSizeBefore", 0) - a.get("usedHeapSizeAfter", 0)
    assert has["frame"] == n and not stack, (stack, has)
    cpu = {k: v / n / 1000 for k, v in ms.items()}
    cpu["CPU"] = sum(cpu.values())
    cpu["alloc"] = (d["heap"][1]["usedSize"] - d["heap"][0]["usedSize"] + saved) / 1024 / n
    cpu["wall"] = s.mean(r[0] for r in frames)
    return cpu, gc, has, loop


def overview(folder, q):
    totals = collections.Counter()
    wall = []
    samples = []
    g = collections.Counter()
    files = sorted(Path(folder).glob(q + "-*.json"))
    for f in files:
        d = json.loads(f.read_text())
        r, gc, h, loop = analyze(d)
        samples.extend(loop)
        totals.update(r)
        g.update(gc)
        wall.extend(x[0] for x in d["frames"])
        print(
            f.stem,
            {k: round(v, 3) for k, v in sorted(r.items(), key=lambda p: -p[1]) if v > 0.01},
            dict(gc),
            h["audioTick"],
            d["status"],
        )
    if files:
        for k in ("frameTotal", "matrix", "render", "cloak", "stepMobs", "shadow"):
            series = sorted((sum(row.values()) if k == "frameTotal" else row[k]) / 1000 for row in samples)
            print(k, "中位數", s.median(series), "P95", series[math.ceil(0.95 * len(series)) - 1])
        print(
            "mean",
            {k: round(v / len(files), 3) for k, v in totals.most_common()},
            g,
            "tail",
            s.mean(sorted(wall, reverse=True)[: math.ceil(len(wall) / 100)]),
        )


if __name__ == "__main__":
    overview(*sys.argv[1:])
