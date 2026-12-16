"""把同步量測區間與 Long Tasks API 取交集。執行 python3 stalls.py /tmp/*high0.json。"""

import json
import sys
from collections import Counter
from pathlib import Path
from bisect import bisect_left
from itertools import accumulate


def analyze(d):
    start, end = d["ts"]["walk"], d["ts"]["end"]
    # 開始走測那一輪也可能已在長任務內（尤其第一張實繪），只保留視窗內的交集。
    tasks = [
        (max(start, s), min(s + ms, end))
        for s, ms in d["longs"]
        if s < end and s + ms > start and ms > 50
    ]
    # 同步呼叫只可能巢狀或相離。將子區間從父層扣除，未標記部分保留。
    spans = sorted(
        ((a, b, k) for k, a, b in d["spans"] if start <= a < end),
        key=lambda x: (x[0], -x[1]),
    )
    total, peak, stack = Counter(), Counter(), []
    rows = [Counter(other=b - a) for a, b in tasks]
    j = 0
    for a, b, k in spans:
        while stack and stack[-1][1] <= a:
            stack.pop()
        parent = stack[-1][2] if stack else "other"
        total[k] += b - a
        peak[k] = max(peak[k], b - a)
        if stack:
            total[parent] -= b - a
        stack.append((a, b, k))
        while j < len(tasks) and tasks[j][1] <= a:
            j += 1
        if j < len(tasks):
            t, u = tasks[j]
            elapsed = max(0, min(b, u) - max(a, t))
            rows[j][k] += elapsed
            rows[j][parent] -= elapsed
    part = Counter()
    for row in rows:
        part.update(row)
    return total, peak, part, rows


def stacks(data, profile):
    """以 Chromium 的同一單調時鐘對齊 CPU 採樣和 Long Tasks。列命中樣本數，不推算成獨占毫秒。"""
    frames = {n["id"]: n["callFrame"]["functionName"] for n in profile["nodes"]}
    parents = {i: n["id"] for n in profile["nodes"] for i in n.get("children", [])}
    offset = profile["startTime"] / 1000 - profile["navigation"] * 1000
    times = [offset + t / 1000 for t in accumulate(profile["timeDeltas"])]
    for start, ms in data["longs"]:
        if ms <= 100 or not data["ts"]["ready"] <= start < data["ts"]["end"]:
            continue
        count = Counter()
        a, b = bisect_left(times, start), bisect_left(times, start + ms)
        for i in profile["samples"][a:b]:
            seen = set()
            while i:
                if frames[i] not in ("", "(root)", "(idle)"):
                    seen.add(frames[i])
                i = parents.get(i)
            count.update(seen)
        print("起點", round(start), "耗時", ms, "樣本", b-a, count.most_common(6))


if __name__ == "__main__":
    for name in sys.argv[1:]:
        with open(name) as f:
            data = json.load(f)
        total, peak, part, rows = analyze(data)
        cpu = Path(name).with_suffix(".cpu")
        if "keys" in data["ts"] and cpu.exists():
            with cpu.open() as f:
                stacks(data, json.load(f))
        print(name, "長任務", len(rows), "合計", round(sum(part.values())), "ms")
        print("區間　全程獨占 ms／單次最長含子項 ms／長任務內獨占 ms")
        for k in sorted(set(total) | set(part)):
            if k == "other":
                print(k, "—", "—", round(part[k], 2))
            else:
                print(k, *(round(v[k], 2) for v in (total, peak, part)))
