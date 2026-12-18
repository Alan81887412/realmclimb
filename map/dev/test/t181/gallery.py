from pathlib import Path
import json

D = Path(__file__).resolve().parents[2] / "docs/t181"


def read(suffix):
    rows = {}
    for sex in "mf":
        for row in json.loads((D / (sex + suffix + ".json")).read_text()):
            rows[(sex, row[0], row[1])] = [max(0, -row[2]), row[7]]
    return rows


before, after = read("-before"), read("")
with (D / "frames.md").open("w") as f:

    def line(s):
        print(s, file=f)

    line("# 披肩近拍與逐幀排名\n")
    line(
        "每個片段從第 0 幀開始，時間為幀號除以 30 秒。距離單位為毫米。相同姿勢跨畫質與髮型合併，保留男女兩種骨架。點圖可開啟原尺寸。鏡頭從胸椎朝該幀的目標頂點取景，披片位移會使前後角度略有不同。\n"
    )
    for phase, rows in [("paired", before), ("final", after)]:
        for col, key in enumerate(["in", "out"]):
            title = ("修正前" if phase == "paired" else "修正後") + (
                "穿透" if not col else "內緣離身"
            )
            line("## " + title + "最大的十幀\n")
            line(
                "|排名|角色與片段|幀號|原值|新值|"
                + ("修正前|" if phase == "paired" else "")
                + "修正後|"
            )
            line(
                "|---:|---|---:|---:|---:|"
                + ("---|" if phase == "paired" else "")
                + "---|"
            )
            for k, r in enumerate(sorted(rows, key=lambda r: -rows[r][col])[:10], 1):
                sex, n, j = r
                images = []
                for label in (["before", "after"] if phase == "paired" else ["after"]):
                    name = f"{phase}-{key}{k}-{label}.jpg"
                    assert (D / name).stat().st_size > 4000
                    images.append(f"[![{n} {j}]({name})]({name})")
                line(
                    "|"
                    + "|".join(
                        [
                            str(k),
                            ("男" if sex == "m" else "女") + " " + n,
                            str(j),
                            str(before[r][col]),
                            str(after[r][col]),
                            *images,
                        ]
                    )
                    + "|"
                )
            if phase != "final" or key != "out":
                line("")
