"""以 Pillow 重建正式地圖的貼圖清單、low 版本與稽核報告。"""

import json
import re
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

HERE = Path(__file__).resolve().parent
MAP = HERE.parents[2]
OUT = MAP / "m/low"
MIB = 1024**2
# 依 TOWN、placeModels、act1Models 與展開圖辨識風險，未確認的招牌也先保留。
REVIEW = {
    **dict.fromkeys(
        "A07n A08n A09n A10n A13n A14n A15n A16n A17n A18 A24an A24bn A24cn".split(),
        "公共建築、店面或攤位可能有招牌、徽記或文字",
    ),
    "ST1n": "任務石碑刻紋",
    "SC1n": "稻草人的臉部細節",
}


def routes():
    # 兩個底模的描述檔都會載入，圖片則按外觀選擇。髮型 0 代表光頭。
    observed = json.loads((HERE / "routes.json").read_text())
    hair = (MAP / "cc/cc.js").read_text().split("const HAIRS=")[1].split(";window.HAIRS")[0]
    ids = set(re.findall(r"\[(\d+),'", hair)) - {"0"}
    optional = {f"cc/h/h{i}.json" for i in ids} | {"cc/base_m.json", "cc/base_f.json"}
    allowed = set(observed["requests"]) | set(observed["lazy"]) | optional | {"g/hero.json"}
    for name in sorted(allowed - {"cc/face.json", "m/cols.json"}):
        flags = []
        if name in observed["requests"]:
            flags.append("request")
        if name in observed["lazy"]:
            flags.append("lazy")
        if name in optional:
            flags.append("look")
        if name == "g/hero.json":
            flags.append("fallback")
        yield name, flags


def read_image(path, doc, entry):
    # 依 glTF 的 bufferView 切片，不把壓縮網格、WebP 或嵌入圖混為一談。
    if "uri" in entry:
        file = path.parent / entry["uri"]
        return file.relative_to(MAP).as_posix(), file.read_bytes()
    view = doc["bufferViews"][entry["bufferView"]]
    file = path.parent / doc["buffers"][view["buffer"]]["uri"]
    offset = view.get("byteOffset", 0)
    size = view["byteLength"]
    with file.open("rb") as f:
        f.seek(offset)
        data = f.read(size)
    if len(data) != size:
        raise ValueError(file)
    return f"{file.relative_to(MAP).as_posix()}@{offset}+{size}", data


def usage(doc):
    # texture 索引與 image 索引不一定相同，WebP 擴充會另指定來源。
    used = {p.get("material") for mesh in doc["meshes"] for p in mesh["primitives"]}
    slots = {}
    for i, mat in enumerate(doc.get("materials", [])):
        if i not in used:
            continue
        for section in (mat, mat.get("pbrMetallicRoughness", {})):
            for key, item in section.items():
                if not key.endswith("Texture"):
                    continue
                role = {"baseColorTexture": "base", "normalTexture": "normal"}.get(key, "other")
                slots.setdefault(item["index"], []).append(
                    {"material": i, "name": mat.get("name", f"#{i}"), "slot": key, "role": role}
                )
    return slots


def vram(w, h, mips):
    size = 0
    while True:
        size += 4 * w * h
        if not mips or w == h == 1:
            return size
        w, h = max(1, w // 2), max(1, h // 2)


def policy(path, slots, image):
    if not slots:
        return "無材質引用"
    if path.parent != MAP / "m":
        return "角色臉部、創角遮罩或生物細節"
    if any(s["role"] == "normal" for s in slots):
        return "近景法線"
    if any(s["role"] != "base" for s in slots):
        return "非色彩資料，需確認取樣方式"
    if path.stem in REVIEW:
        return REVIEW[path.stem]
    approved = "A21An A21Bn A21Cn A23n BR1n DK1n FRc LB1n LP1n OB1n OT1n P4n SG1n TAc TW1n W3 WL1n".split()
    if path.stem not in approved or "uri" not in image:
        return "新來源，先確認招牌和臉部風險"
    return None


def half(image):
    # 目前可轉換者均為不透明 RGB JPEG。未知格式與含透明度者不得靜默丟失通道。
    if image.format != "JPEG" or image.mode != "RGB":
        raise ValueError("需要確認新格式或透明度")
    target = image.resize(tuple(max(1, n // 2) for n in image.size), Image.Resampling.LANCZOS)
    buf = BytesIO()
    target.save(
        buf, "JPEG", quality=92, subsampling=0, optimize=True, icc_profile=image.info.get("icc_profile")
    )
    data = buf.getvalue()
    with Image.open(BytesIO(data)) as check:
        check.load()
        if check.size != target.size:
            raise ValueError("回讀尺寸錯誤")
        error = max(ImageStat.Stat(ImageChops.difference(check, target)).rms)
    return data, round(error, 3)


def inventory():
    records = []
    variants = {}
    for name, flags in routes():
        path = MAP / name
        doc = json.loads(path.read_bytes())
        slots = usage(doc)
        items = []
        for i, texture in enumerate(doc.get("textures", [])):
            webp = texture.get("extensions", {}).get("EXT_texture_webp", {})
            idx = webp.get("source", texture.get("source"))
            entry = doc["images"][idx]
            src, data = read_image(path, doc, entry)
            sampler = doc["samplers"][texture["sampler"]] if "sampler" in texture else {}
            mips = sampler.get("minFilter", 9987) not in (9728, 9729)
            uses = slots.get(i, [])
            with Image.open(BytesIO(data)) as im:
                w, h = im.size
                cost = vram(w, h, mips) if uses else 0
                row = dict(
                    texture=i,
                    image=idx,
                    source=src,
                    format=im.format,
                    width=w,
                    height=h,
                    bytes=len(data),
                    sha256=sha256(data).hexdigest(),
                    materials=uses,
                    mipmaps=mips,
                    vram=cost,
                    saved=0,
                )
                if not uses:
                    row["skip"] = "無材質引用"
                elif max(w, h) >= 2048:
                    reason = policy(path, uses, entry)
                    if reason:
                        row["exclude"] = reason
                    else:
                        # 使用新目錄及內容雜湊，永不寫回原始材質或貼圖。
                        low, error = half(im)
                        dest = f"{path.stem}_{idx}_{sha256(low).hexdigest()[:12]}.jpg"
                        variants[dest] = low
                        row.update(
                            low="low/" + dest,
                            lowBytes=len(low),
                            maxChannelRms=error,
                            lowWidth=w // 2,
                            lowHeight=h // 2,
                            lowVram=vram(w // 2, h // 2, mips),
                            saved=cost - vram(w // 2, h // 2, mips),
                        )
                items.append(row)
        # 替換單位為 image，共用同一來源的不同用途不能分開處理。
        for row in items:
            if "low" in row and any(
                a["image"] == row["image"] and a.get("low") != row["low"] for a in items
            ):
                raise ValueError(f"共用來源需複核 {name}")
        records.append(dict(model=name, route=flags, textures=items))
    return records, variants


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def build():
    models, variants = inventory()
    lookup = {}
    OUT.mkdir(exist_ok=True)
    for file, data in variants.items():
        dest = OUT / file
        if dest.exists() and dest.read_bytes() != data:
            raise ValueError(dest)
        if not dest.exists():
            dest.write_bytes(data)
    for m in models:
        for row in m["textures"]:
            if "low" in row:
                lookup.setdefault(m["model"], {})[str(row["image"])] = row["low"]
    dump(OUT / "index.json", lookup)
    dump(HERE / "tex_low.json", models)
    return models


def report(models):
    rows = [r for m in models for r in m["textures"]]
    active = [r for r in rows if r["materials"]]
    large = [r for r in active if max(r["width"], r["height"]) >= 2048]
    low = [r for r in large if "low" in r]
    hits = [r for m in models if "request" in m["route"] for r in m["textures"] if "low" in r]

    def saved(group):
        return sum(r["saved"] for r in group) / MIB

    old = sum(r["bytes"] for r in low) / MIB
    new = sum(r["lowBytes"] for r in low) / MIB
    excluded = sum("exclude" in r for r in large)
    lines = [
        "# 第一層地圖 · low 貼圖稽核",
        "",
        f"**建議先替換 {len(low)} 張底色圖，保留 {excluded} 張待確認。** low 出生點的模型請求命中 {len(hits)} 張候選，若全部上傳並保留，可少用 {saved(hits):.0f} MiB。全部候選同時駐留的上限為 {saved(low):.0f} MiB。近景會按距離載入、卸載，這兩個數字都不能直接從 T16 的單站用量扣除。",
        "",
        f"只新增 {new:.2f} MiB 的 JPEG 和一份小型索引。若全數請求一次，圖片傳輸量由 {old:.2f} 降至 {new:.2f} MiB，減少 {old-new:.2f} MiB。原圖、模型、幾何、材質參數和遊戲程式均未改動，須接入才會生效。",
        "",
        "## 盤點範圍",
        "",
        f"本版正式模型採拆分式 glTF。共 {len(models)} 個模型，{len(rows)} 筆材質貼圖資源，{len(active)} 筆由網格材質引用，另 {len(rows)-len(active)} 筆未引用，估算為 0。引用者有 {len(large)} 張長邊 ≥2048。完整 [逐圖 JSON](../assets_src/tex/tex_low.json) 列出模型、圖片位置、材質索引和名稱、用途、尺寸、編碼、雜湊及估計用量。模型與原圖以 map/ 為基準，low 欄相對於模型所在的 m/，容量以 byte 為單位。",
        "",
        "- [載入快照](../assets_src/tex/routes.json) 取自正式 index.html?go&q=low。request 是 Chromium 取得模型描述檔的成功回應，lazy 是 __v6.LAZY 登記的可達近景。兩者可重疊，僅計同一路徑一次。",
        "- look 包含 cc.js 可選髮型與男女底模，fallback 是 oldhero 或創角失敗時的 g/hero.json。兩個底模描述檔都會用於動作轉換，實際只會為選中外觀解碼貼圖。未把非模型的碰撞、五官資料、介面圖及獨立地形圖算進來。",
        "- 外部 JPEG、EXT_texture_webp 指向的 .bin、bufferView 中的 JPEG 都從材質追到實際圖片。base 為底色，normal 為法線，other 的具體用途見 slot。未命名材質以模型內編號表示。每個模型內同一 texture 被多個材質使用只算一次。",
        "- 顯存用未壓縮 RGBA8，按 sampler 的 minFilter 決定是否逐層加到 1×1。2048² 約 21.33 MiB，1024² 約 5.33 MiB，每張省 16 MiB。估算不含創角畫布、驅動開銷或 CPU 副本。",
        "",
        "## 逐檔替換",
        "",
        "保留原色彩設定，僅以 Lanczos 將寬高各減半，JPEG 品質 92、4:4:4。最後一欄是重新解碼後與壓縮前縮圖的最大單色頻道 RMS 誤差（0–255）。它只能衡量再壓縮，近景是否清楚仍需美術檢閱。",
        "",
        "| 原圖 | low 替換檔 | 原圖 → low KiB | 估省 MiB | RMS |",
        "|---|---|---:|---:|---:|",
    ]
    for r in low:
        lines.append(
            f"| {r['source']} | m/{r['low']} | {r['bytes']/1024:.1f} → {r['lowBytes']/1024:.1f} | {r['saved']/MIB:.2f} | {r['maxChannelRms']:.2f} |"
        )
    lines += [
        "",
        "## 保留原尺寸，待 Claude 決定",
        "",
        "以下皆為 2048²，這輪每張節省 0 MiB。招牌類按建築用途保守標記，並非確認每張均有可讀文字。創角底模會重繪五官及遮罩，法線若要縮小需另驗證向量重正規化、光照及接縫。",
        "",
        "| 模型 | 圖片編號與用途 | 原因 |",
        "|---|---|---|",
    ]
    for m in models:
        for r in m["textures"]:
            if "exclude" in r:
                lines.append(
                    f"| {m['model']} | {r['image']} · {r['materials'][0]['slot']} | {r['exclude']} |"
                )
    lines += [
        "",
        "## 給 Claude 的接入方式",
        "",
        "1. 發布 m/low/ 的索引和圖片。只在啟動畫質 QN 為 low 時讀取一次 [index.json](../../m/low/index.json)，索引取不到就用空表。索引是模型路徑 → image 編號 → 相對於 m/ 的 URI。不要在遊戲內載入完整稽核清單。",
        "2. mdl(n) 與 loadGLB(f) 都要接。前者解析文字後以 m/ 加檔名查表，後者用 f。兩者都在原 gate 內、loader.parse 之前換圖，保留原始描述供回退。BR1n、DK1n、TW1n、WL1n 走 loadGLB，只改 mdl 會漏掉它們。",
        "",
        "```js",
        "// file 例如 m/WL1n.json。保持原本 m/ 解析基底，不能把幾何路徑改到 low/。",
        "function lowDoc(file, doc, table) {",
        "  const edit = table[file]",
        "  if (!edit) return doc",
        "  const images = doc.images.map((im, i) => edit[i] ? {...im, uri: edit[i]} : im)",
        "  return {...doc, images}",
        "}",
        "```",
        "",
        "3. 只在替換版解析失敗時用原描述重試一次，成功或失敗都結束 Promise。不要從 gate 內再呼叫受 gate 控制的載入函式。中高畫質略過索引與替換。MREG 按模型名快取，建議先存畫質設定、重載地圖生效，避免同時保留兩套貼圖。",
        "4. 合入前比較近景與切換 LOD 的樹葉、木紋、城牆石縫和信號柱。覆核後可在索引移除單一模型，或調整 build.py 的 REVIEW 與核准清單後重建。用網路面板確認成功路徑只抓 low 圖，再跑 T16 比較實際駐留用量。",
        "",
        "## 重跑",
        "",
        "Python 3.10+ 搭配 Pillow（需支援 JPEG 與 WebP）。一般離線重建只需第二行。更新載入範圍或做解碼驗證時，另需 smoke.py 的 Chromium、Playwright 與 three@0.128.0。",
        "",
        "```sh",
        "python3 map/dev/assets_src/tex/probe.py",
        "python3 map/dev/assets_src/tex/build.py",
        "python3 map/dev/assets_src/tex/probe.py --verify",
        "```",
        "",
        "probe.py --verify 用 r128 逐一解析索引內的模型，驗證每個材質槽的尺寸。另給每個模型一張損壞圖片，確認原描述回退後所有槽都恢復原尺寸。成功替換與故障回退各跑一次。未替換的雜湊檔不會自動刪除，發布時以索引清單為準。",
    ]
    (MAP / "dev/docs/tex_low_1215.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    report(build())
