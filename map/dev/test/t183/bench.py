"""用 Chromium 逐一比較全部變更的幾何和 JPEG。舊版目錄請指向 7c30b4b 的 map。"""

import os, sys, csv, hashlib, json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

M = Path(__file__).resolve().parents[3]
D = M / "dev/docs/t183"
old = Path(sys.argv[1]).resolve()
T = Path(os.environ["THREE"])
names = ["m/" + r[0] for r in list(csv.reader((D / "geometry.csv").open()))[1:]]
names.extend(
    str(p.relative_to(M))
    for d in ["m", "g", "cc", "tex"]
    for p in sorted((M / d).rglob("*.jpg"))
    if p.read_bytes() != (old / p.relative_to(M)).read_bytes()
)
names.extend(str(p.relative_to(M)) for p in sorted((M / "bgm").glob("*.mp3")))


def route(r):
    path = urlsplit(r.request.url).path
    if path == "/":
        return r.fulfill(body="<html></html>", content_type="text/html")
    base = M
    for prefix, folder in [("/old/", old), ("/new/", M)]:
        if path.startswith(prefix):
            base = folder
            path = path[len(prefix) :]
            break
    file = (base / path.lstrip("/")).resolve()
    if not file.is_relative_to(base) or not file.is_file():
        return r.abort()
    if file.suffix == ".mp3" and base == M:
        # 僅供測試，排除 ID3 後比較 PCM，絕不回寫音檔。
        raw = file.read_bytes()
        size = (
            10 + sum(v * 128**i for i, v in enumerate(raw[6:10][::-1]))
            if raw.startswith(b"ID3")
            else 0
        )
        return r.fulfill(body=raw[size:], content_type="audio/mpeg")
    return r.fulfill(path=file)


with sync_playwright() as pw, (D / "decode.csv").open("w") as report:
    w = csv.writer(report, lineterminator="\n")
    w.writerow(
        "檔名 原始bytes 候選bytes 原始ms 原始保留bytes 候選ms 候選保留bytes 比較bytes 差異bytes".split()
    )
    b = pw.chromium.launch(
        executable_path="/usr/bin/chromium",
        args=["--enable-unsafe-swiftshader", "--js-flags=--expose-gc"],
    )
    a = b.new_page()
    a.route("**/*", route)
    a.goto("http://localhost/")
    for p in (
        T / "build/three.min.js",
        T / "examples/js/loaders/GLTFLoader.js",
        M / "cc/meshopt_decoder.js",
        Path(__file__).with_name("bench.js"),
    ):
        a.add_script_tag(path=p)
    a.on(
        "console",
        lambda m: print(m.text[:140]) if m.type in ["error", "warning"] else None,
    )
    a.evaluate("setup183()")
    for i, f in enumerate(names):
        raw = (M / f).read_bytes()
        size = len(raw)
        if f.endswith(".mp3") and raw.startswith(b"ID3"):
            size -= 10 + sum(v * 128**j for j, v in enumerate(raw[6:10][::-1]))
        res = a.evaluate("measure183", f)
        w.writerow([f, (old / f).stat().st_size, size, *res])
        report.flush()
        assert not res[-1], f
        if i % 4 == 0:
            a.evaluate("gc()")
    b.close()
