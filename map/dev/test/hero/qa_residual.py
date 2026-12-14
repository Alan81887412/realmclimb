"""檢查 T22 的片段不變條件、單段與混合序列。用法見 hero_qa_t22.md。"""

import json
import sys
from pathlib import Path

source, before, after = map(Path, sys.argv[1:])
target = Path(__file__).resolve().parents[3] / "c/hero_meshy.json"
upper = {"MH_ROLL", "MH_BLOCKHIT", "MH_HITL", "MH_HITH"}


def read(path):
    return json.loads(path.read_text())


def check(ok, label):
    if not ok:
        raise SystemExit("不合格　" + label)


def compare_clips():
    old, new = read(source), read(target)
    check(old.keys() == new.keys() and len(old) == 30, "片段清單")
    for key in upper:
        for a, b in zip(old[key]["tracks"], new[key]["tracks"]):
            if a != b and a["name"].endswith(("Arm.quaternion", "Hand.quaternion", "Shoulder.quaternion")):
                check(len(a["values"]) == len(b["values"]), key + " 旋轉軌長度")
                a["values"] = b["values"]
    check(old == new, "上肢旋轉值以外的資料有變動")


def slide(rows):
    return sum(r["slide"] for r in rows) * 100


compare_clips()
for sex in "mf":
    raw = read(after / (sex + ".json"))
    for name in upper:
        check(raw[name] and not any(cut or arm for _, cut, arm in raw[name]), sex + name + " 單播交叉")
    pre, post = (read(d / (sex + "seq.json")) for d in (before, after))
    for k in "ABCDEFG":
        a, b = pre[k], post[k]
        label = sex + k
        check(len(a) == len(b) > 0, label + " 格數")
        check(all(min(r["flex"]) >= 0 for r in b), label + " 負屈角")
        if k in "CG" or (k == "A" and sex == "m"):
            check(a == b, label + " 無關序列改變")
        if k in "DE":
            check(not any(r["cut"] or r["arm"] for r in b), label + " 混合交叉")
    for k, prev, name, count in [("B", "MH_C1", "MH_C2", 5), ("F", "MH_JUMP", "MH_IDLE", 9)]:
        rows = post[k]
        i, = [j for j in range(1, len(rows)) if rows[j-1]["name"] == prev and rows[j]["name"] == name]
        window = rows[i:i+count]
        check(len(window) == count and min(r["y"] for r in window) >= -0.001, sex + k + " 淡入穿地")
        print(sex, k, i, "最低 mm", *(round(min(r["y"] for r in v) * 1000, 2)
                                      for v in (pre[k][i:i+count], window)))
    if sex == "f":
        for start, end in [(0, 450), (62, 177), (188, 291)]:
            a, b = (d["A"][start:end] for d in (pre, post))
            check(slide(b) < slide(a), "女體腳滑未改善")
            print("女體 A", start, end-1, "累積 cm", round(slide(a), 1), round(slide(b), 1),
                  "承重格", *(sum(r["count"] > 0 for r in v) for v in (a, b)))
print("T22 指定區間合格")
