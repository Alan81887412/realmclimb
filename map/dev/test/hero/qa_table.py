"""列出主角攝影棚的驗收表。第一參數為修正前目錄，第二參數為修正後目錄。"""

import json
import sys
from itertools import groupby, chain
from pathlib import Path

before, after = map(Path, sys.argv[1:])
people = {"m": "男", "f": "女"}


def read(base, s, ext="seq"):
    return json.loads((base / (s + ext + ".json")).read_text())


def total(rows, field):
    return sum(r[field] for r in rows)


def transition(rows):
    return [i for i, r in enumerate(rows) if r["change"]]


def spans(rows, field):
    keys = []
    for flag, g in groupby(enumerate(rows), lambda x: x[1][field]):
        part = list(g)
        if flag:
            lo, hi = part[0][0], part[-1][0]
            keys.append(str(lo) if lo == hi else f"{lo}–{hi}")
    return "、".join(keys) or "—"


print("## 演出序列\n")
print(
    "每性別 2,226 格。長度與滑動用 cm，次數用格。穿地按最低點低於 −1 mm 計數，離地按全身最低點超過 2 cm 計數，包含跑、跳、翻滾原有的空中期。膝肘欄分別列左右側較小的屈角，單位為度。\n"
)
print("|組別|格數|滑動累計|最低／最高|穿地／離地|膝／肘最小角|劍交叉 前→後|臂交叉 前→後|")
print("|---|---:|---:|---:|---:|---:|---:|---:|")
for s, p in people.items():
    for k, v in read(after, s).items():
        pre = read(before, s)[k]
        assert len(pre) == len(v)
        y = [r["y"] * 100 for r in v]
        flex = [min(min(r["flex"][j : j + 2]) for r in v) for j in [0, 2]]
        print(
            f"|{p}{k}|{len(v)}|{total(v,'slide')*100:.1f}|{min(y):.1f}／{max(y):.1f}|{sum(x<-.1 for x in y)}／{sum(x>2 for x in y)}|{flex[0]:.1f}／{flex[1]:.1f}|{total(pre,'cut')}→{total(v,'cut')}|{total(pre,'arm')}→{total(v,'arm')}|"
        )
print("\n## 攻擊位移\n")
print(
    "單位 cm。取實際演出中的招式窗，輕一、輕二在 chain 截斷，含前招殘速，收招後在待機衰減的尾速另計。跟腳只改沿行進軸的位移。每格取承重腳平均縱向位移，反向加回根節點。雙腳皆離地保留遊戲位移。差值為遊戲減跟腳，正值表示遊戲多往前推。累計滑動含橫向，雙腳同時承重取兩腳平均。\n"
)
print("|片段|遊戲|跟腳 男／女|差值 男／女|男滑動 遊戲→跟腳|女滑動 遊戲→跟腳|男／女承重格|")
print("|---|---:|---:|---:|---:|---:|---:|")


def moves(s):
    v = chain.from_iterable(read(after, s).values())
    return {k: list(g) for k, g in groupby((x for x in v if x["attack"]), lambda x: x["name"])}


men, women = moves("m"), moves("f")
assert len(men) == len(women) == 15
for k, v in men.items():
    w = women[k]
    z = total(v, "dz") * 100
    a, b = [total(r, "adjust") * 100 for r in [v, w]]

    def slip(r):
        return f"{total(r,'slide')*100:.1f}→{total(r,'alt')*100:.1f}"

    print(
        f"|{k}|{z:.1f}|{z-a:.1f}／{z-b:.1f}|{a:.1f}／{b:.1f}|{slip(v)}|{slip(w)}|{sum(bool(r['count']) for r in v)}／{sum(bool(r['count']) for r in w)}|"
    )
print("\n## 淡入與複查格號\n")
print(
    "逐組從 0 編號，原速時間為格號除以 60。切換峰值取片段或動作狀態改變後 11 格內最大的局部角速度（度／秒），含手指。\n"
)
print("|組別|切換峰值與格號|骨頭|劍交叉|臂交叉|")
print("|---|---|---|---|---|")
for s, p in people.items():
    for k, v in read(after, s).items():
        index = max(
            (i for a in transition(v) for i in range(a, min(a + 11, len(v)))), key=lambda i: v[i]["peak"]
        )
        row = v[index]
        print(f"|{p}{k}|{row['peak']:.0f} @ {index}|{row['who']}|{spans(v,'cut')}|{spans(v,'arm')}|")
print("\n## 原片單獨取樣\n")
print(
    "30 Hz，含首尾。最低點範圍以 cm 計，劍與臂為交叉格數。跳躍起跳及空中段此處尚未疊加遊戲的物理高度，實際跳躍請看 F。\n"
)
print("|片段|格數|男最低點範圍|女最低點範圍|男劍／臂|女劍／臂|")
print("|---|---:|---:|---:|---:|---:|")
raw = read(after, "f", "")
assert len(raw) == 30
for k, v in read(after, "m", "").items():

    def limits(r):
        y = [x[0] * 100 for x in r]
        return f"{min(y):.1f}～{max(y):.1f}"

    def hits(r):
        return f"{sum(x[1] for x in r)}／{sum(x[2] for x in r)}"

    print(f"|{k}|{len(v)}|{limits(v)}|{limits(raw[k])}|{hits(v)}|{hits(raw[k])}|")
