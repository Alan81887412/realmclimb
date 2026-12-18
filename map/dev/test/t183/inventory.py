"""按 Pages 工作流程複算檔案大小。兩個量測目錄放 entry_t177 的 GUEST 冷啟動紀錄。"""

from pathlib import Path
from collections import Counter, defaultdict
import subprocess, json, sys, csv, hashlib, gzip

M = Path(__file__).resolve().parents[3]
D = M / "dev/docs/t183"
root = M.parent
previous, pre, post = map(Path, sys.argv[1:4])
tiers = ["low", "mid", "high", "ultra", "extreme"]
folders = [
    "m/hqx",
    "m/ktx",
    "m/hq",
    "m/low",
    "m",
    "g",
    "cc",
    "bgm",
    "c",
    "tex",
    "assets/audio",
    "assets/model",
    "assets",
    "js",
    "dev/assets_src",
    "dev",
    "sfx",
    "ui",
]


def group(p):
    return next((d for d in folders if p.startswith(d + "/")), "其他")


def save(f, rows):
    with (D / (f + ".csv")).open("w", encoding="utf-8-sig") as out:
        csv.writer(out, lineterminator="\n").writerows(rows)


paths = {}
for f in (
    subprocess.check_output(["git", "ls-files", "-z", "map", "js", "assets"], cwd=root)
    .decode()
    .split("\0")
):
    if not f or f.startswith(("map/dev/docs/", "map/dev/test/", "map/dev/out/")):
        continue
    paths[f.removeprefix("map/")] = f
dups = defaultdict(list)
sizes = []
for base in (previous, root):
    z = Counter()
    for p, f in paths.items():
        file = base / f
        z[group(p)] += file.stat().st_size
        if base == root:
            dups[hashlib.sha256(file.read_bytes()).hexdigest()].append(p)
    z["其他"] += len(
        """<!doctype html><meta charset="utf-8"><title>登界 REALMCLIMB</title>
<script>location.replace("/"+location.search+location.hash)</script>
<a href="/">登界 REALMCLIMB</a>
""".encode()
    )
    sizes.append(z)
save(
    "duplicates",
    [["SHA256", "單檔bytes", "相同路徑數", "路徑"]]
    + [
        [key, (root / paths[v[0]]).stat().st_size, len(v), " | ".join(v)]
        for key, v in dups.items()
        if len(v) > 1
    ],
)
print(
    "占用",
    *[sum(z.values()) for z in sizes],
    len(paths),
    "重複",
    sum((len(v) - 1) * (root / paths[v[0]]).stat().st_size for v in dups.values())
)
observed = set()
results = []
requests = defaultdict(Counter)
workers = []
# CDP 頁面看不到獨立 Worker 的內部請求。另列同一伺服器的實體內容大小，避免混入實測值。
for name in ("worker.js", "basis_transcoder.js", "basis_transcoder.wasm"):
    path = "dev/render/basis/" + name
    raw = (M / path).read_bytes()
    workers.append(
        [
            path,
            len(gzip.compress(raw, compresslevel=6) if name.endswith(".js") else raw),
        ]
    )
save("worker", [["路徑", "回應本文 bytes"]] + workers)
for folder in (pre, post):
    for tier in tiers:
        file = folder / (tier + "-1000-cold.json")
        if not file.exists():
            raise FileNotFoundError(file)
        data = json.loads(file.read_text())
        assert not data["errors"] and not data["hq"]["failed"] and data["q"] == tier
        z = Counter()
        for r in data["rows"]:
            p = r["url"].lstrip("/").removeprefix("map/")
            if p.startswith("vendor/") or p == "favicon.ico":
                continue
            assert not r.get("failed") and r.get("status", 200) < 400
            assert not r["cache"] and not r.get("disk")
            if not r["size"]:
                assert p == "dev/render/basis/worker.js"
            observed.add(p)
            requests[p][len(results)] += r["size"]
            z[group(p)] += r["size"]
        assert sum("/bgm/" in r["url"] for r in data["rows"]) == 9
        assert data["hq"]["ready"] and not data["hq"]["fallback"]
        count = sum(
            "/m/hqx/" in r["url"] and r["url"].endswith(".bin") for r in data["rows"]
        )
        assert count == (9 if tier in ("ultra", "extreme") else 0)
        print(folder.name, tier, sum(z.values()), z["m/hqx"])
        results.append(z)
if len(results) == 10:
    assert set(requests).issubset(paths), set(requests) - set(paths)
    save(
        "requests",
        [["路徑", *["前" + q for q in tiers], *["後" + q for q in tiers]]]
        + [[p, *[requests[p][i] for i in range(10)]] for p in sorted(requests)],
    )
    observed.update(x[0] for x in workers)
    save(
        "not-requested",
        [["路徑", "bytes"]]
        + sorted(
            [
                [p, (root / f).stat().st_size]
                for p, f in paths.items()
                if p not in observed
            ],
            key=lambda r: -r[1],
        ),
    )
    cols = sizes + results
    save(
        "capacity",
        [
            [
                "bytes",
                "部署前",
                "部署後",
                *["前" + q for q in tiers],
                *["後" + q for q in tiers],
            ]
        ]
        + [[g, *[z[g] for z in cols]] for g in folders + ["其他"]]
        + [["合計", *[sum(z.values()) for z in cols]]],
    )
    # 只篩出成品資源，保留動態載入、開發用途及備援檔，不能只靠首次載入推論可刪除。
    source = "\n".join(
        (root / f).read_text(errors="ignore")
        for p, f in paths.items()
        if p.endswith((".html", ".mjs", ".js", ".css"))
        and not p.startswith(("js/", "dev/assets_src/", "dev/build/", "dev/lab/"))
    )
    candidates = []
    for p, f in paths.items():
        if p in observed:
            continue
        if p.startswith(
            ("dev/assets_src/", "dev/build/", "dev/retarget/", "dev/mixamo/")
        ):
            kind = "製作工具或原稿"
        elif p.startswith("assets/model/"):
            kind = "共用模型，須另查其他入口"
        elif p.startswith(("assets/", "sfx/")):
            kind = "共用資源或動態音效，須查其他入口及場景"
        elif p.startswith(("m/", "g/", "cc/")):
            continue
        elif (
            p.endswith(
                (".jpg", ".png", ".webp", ".mp3", ".bin", ".json", ".glb", ".ktx2")
            )
            and Path(p).name not in source
        ):
            kind = "未見靜態檔名，待查動態引用"
        else:
            continue
        candidates.append([kind, p, (root / f).stat().st_size])
    save(
        "candidates",
        [["初篩原因", "路徑", "bytes"]] + sorted(candidates, key=lambda x: -x[2]),
    )
