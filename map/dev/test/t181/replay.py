"""冠編長髮會更動身體網格，額外輸出此髮型的兩組最差十幀。"""

from probe import *
import base64, json

rows = json.loads((D / "f-201.json").read_text())
before = {(r[0], r[1]): r for r in json.loads((D / "f-201-before.json").read_text())}
targets = {}
lines = ["# 冠編長髮獨立排名", "", "每秒 30 幀，從第 0 幀開始，距離單位為毫米。", ""]
for title, k, index in [("穿透", 2, 4), ("內緣離身", 7, 8)]:
    lines.extend(
        [
            "## " + title,
            "",
            "|排名|動作|幀號|原值|新值|修正後|",
            "|---:|---|---:|---:|---:|---|",
        ]
    )

    def value(row):
        return max(0, -row[k]) if k == 2 else row[k]

    for i, row in enumerate(sorted(rows, key=value, reverse=True)[:10], 1):
        name, j = row[:2]
        key = (name, j)
        if key not in targets:
            targets[key] = (row[index], f"crown-{k}-{i}.jpg")
        img = targets[key][1]
        lines.append(
            f"|{i}|{name}|{j}|{value(before[key])}|{value(row)}|[![{name}]({img})]({img})|"
        )
    lines.append("")
with sync_playwright() as p:
    b, a = launch(p, "hero", "extreme")
    a.evaluate(
        "params=>window.params=params",
        dict(sex="f", hair=10, shots=[[n, j, v[0]] for (n, j), v in targets.items()]),
    )
    data = go(a, Path("hero.js").read_text())
    for n, j, img in data:
        (D / targets.pop((n, j))[1]).write_bytes(base64.b64decode(img.split(",")[1]))
    assert not targets
    (D / "crown.md").write_text("\n".join(lines))
    b.close()
