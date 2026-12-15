"""將設計豁免與量測分開。保留原始記錄，調整白名單後可重新分類。"""

import math
from collections import Counter

LABEL = {
    "stuck": "陸地卡步",
    "water": "水中卡步",
    "below": "穿地",
    "fall": "急降",
    "inside": "碰撞體內",
    "outside": "越界",
    "death": "倒下",
    "unreached": "未抵達",
    "float": "懸空",
    "buried": "陷地",
    "embed": "嵌入",
    "plane": "共面",
}


def classify(rows, rules):
    for rule in rules:
        if (
            not rule.get("reason")
            or rule["kind"] not in LABEL
            or not rule["key"]
            or set(rule) - {"key", "kind", "reason", "center", "radius", "maxZ"}
        ):
            raise ValueError(f"白名單格式錯誤 {rule}")
        if ("center" in rule) != ("radius" in rule) or (
            "center" in rule and (len(rule["center"]) != 2 or not rule["radius"] > 0)
        ):
            raise ValueError(f"中心與半徑須成對 {rule}")
    for f in rows:
        f.pop("allow", None)
        for r in rules:
            if (f["kind"], f["key"]) != (r["kind"], r["key"]):
                continue
            if "center" in r and math.dist(f["pos"][:2], r["center"]) > r["radius"]:
                continue
            if f["pos"][2] > r.get("maxZ", math.inf):
                continue
            f["allow"] = r["reason"]
            break
    return sorted(
        rows,
        key=lambda f: (
            "allow" in f,
            f["level"],
            f["kind"],
            -f.get("area", f.get("ratio", f.get("gap", f.get("burial", 0)))),
            f["pos"],
        ),
    )


def reference(f, base):
    if "shot" not in f:
        return "—"
    return f"[{f['shot']}]({base}{f['shot']})"


def xyz(p):
    return ", ".join(f"{v:.2f}" for v in p)


def render(data, base=""):
    walk, rows = data["walk"], data["rows"]
    active = [f for f in rows if "allow" not in f]
    tags = Counter(f.get("allow") for f in rows if "allow" in f)
    counts = Counter((f["kind"], f["level"]) for f in active)
    tide = {"low": "低潮", "mid": "中潮", "high": "高潮"}[data["tide"]]
    result = f"走測未抵達{walk['legs'][-1]['name']}" if walk["failed"] else "走測全程抵達"
    lines = [
        "# 第一幕異常巡檢",
        "",
        f"**{result}**。{tide}、低畫質 C，連續 {walk['frame']:,} 格，水平路程 {walk['meters']:,.1f} m，其中游泳 {walk['wet']} 格。靜態檢查涵蓋 {data['objects']:,} 個放置點與組件、{data['meshes']:,} 個網格、{data['triangles']:,} 個三角形。承重檢查取其中 {data['supports']:,} 件。",
        "",
        "S1 優先查路線中斷、穿地與越界。S2 查可恢復的卡步、碰撞和明顯幾何異常。S3 保留動態擋路、輕微或可能屬美術安排的候選。同一事件可能同時觸發碰撞與卡步。",
        "",
        "|類別|S1|S2|S3|白名單|",
        "|---|---:|---:|---:|---:|",
    ]
    for k, label in LABEL.items():
        waived = sum(1 for f in rows if f["kind"] == k and "allow" in f)
        lines.append(f"|{label}|{counts[k,1]}|{counts[k,2]}|{counts[k,3]}|{waived}|")
    lines += [
        "",
        "## 連續走測",
        "",
        f"出生點為 {xyz(walk['spawn'])}。座標依序為地圖 X、Y、腳底高度，單位 m。checkRoute 欄依尋路次序列出各次預檢障礙數，空路徑記為 —。",
        "",
        "|目標|目標 X, Y|容許半徑|抵達 X, Y, 高|末格|checkRoute|",
        "|---|---|---:|---|---:|---|",
    ]
    for leg in walk["legs"]:
        attempts = "、".join(
            ("投影 " if q.get("projection") else "") + str(q["bad"] if q["bad"] is not None else "—")
            for q in leg["plans"]
        )
        lines.append(
            f"|{leg['name']}|{xyz(leg['target'])}|{leg['radius']:.2f}|{xyz(leg['end']) if 'end'in leg else '未抵達'}|{leg.get('finish','—')}|{attempts}|"
        )
    lines += ["", "|嚴重度|事件|前往|格|X, Y, 高|當格觀察|截圖|", "|---|---|---|---:|---|---|---|"]
    for f in active:
        if "frame" in f:
            lines.append(
                f"|S{f['level']}|{LABEL[f['kind']]}|{f['key']}|{f['frame']}|{xyz(f['pos'])}|{f['detail']}|{reference(f,base)}|"
            )
    if "shore" in walk:
        lines += [
            "",
            "### 南碼頭岸邊剖面",
            "",
            f"[岸側補拍]({base}{walk['shore']})。沿 DKSEG 第二段中線比較地表與從甲板高度查詢的可站面。實際走測用主角當格高度。",
            "",
            "|X, Y|gridH|walkTop|水位|",
            "|---|---:|---:|---:|",
        ]
        for x, y, h, top, w in walk["section"]:
            ws = f"{w:.2f}" if w > -1e6 else "—"
            lines.append(f"|{x:g}, {y:g}|{h:.2f}|{top:.2f}|{ws}|")
    lines += [
        "",
        "## 靜態優先清單",
        "",
        "每種物件組合先看嚴重度最高的一筆。共面依最大重疊面積、嵌入依共同體積占比排序。下方可展開查看全部候選。",
        "",
        "|級別|類別|物件|筆數|代表 X, Y, 高|量測|補拍|",
        "|---|---|---|---:|---|---|---|",
    ]
    groups = {}
    for f in active:
        if "frame" not in f:
            groups.setdefault((f["kind"], f["key"]), []).append(f)
    for (k, key), lst in groups.items():
        f = lst[0]
        lines.append(
            f"|S{f['level']}|{LABEL[k]}|{key}|{len(lst)}|{xyz(f['pos'])}|{f['detail']}|{reference(f,base)}|"
        )
    for k in ("float", "buried", "embed", "plane"):
        fs = [f for f in active if f["kind"] == k]
        if not fs:
            continue
        lines += [
            "",
            f"<details><summary>{LABEL[k]}全部 {len(fs)} 筆</summary>",
            "",
            "|級別|物件|X, Y, 高|量測|來源|",
            "|---|---|---|---|---|",
        ]
        for f in fs:
            lines.append(f"|S{f['level']}|{f['key']}|{xyz(f['pos'])}|{f['detail']}|{f['table']}|")
        lines += ["", "</details>"]
    lines += ["", "## 設計豁免", "", "白名單只改分類，原始量測與命中理由都保留在 run.json。", ""]
    for reason, n in tags.items():
        lines.append(f"- {reason}（{n} 筆）")
    return "\n".join(lines) + "\n"
