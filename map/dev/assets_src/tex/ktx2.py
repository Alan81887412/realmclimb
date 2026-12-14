"""T24 離線測試。產物放指定暫存目錄，不修改地圖或 T17 索引。"""

import argparse
import base64
import json
import re
import shutil
import subprocess
import tempfile
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

import build


def select():
    # 沿用 T17 的路線、材質引用與 sampler 判讀，重新讀取磁碟。
    records, _ = build.inventory()
    rows = []
    for m in records:
        for t in m["textures"]:
            if not t["vram"]:
                continue
            if not m["model"].startswith("m/") and m["model"] != "cc/base_f.json":
                continue
            rows.append(dict(t, model=m["model"], role=t["materials"][0]["role"]))
    ranked = sorted(rows, key=lambda t: (-t["vram"], -t["bytes"], t["source"]))
    top = [r for r in ranked if r["model"].startswith("m/")][:30]
    face = next(r for r in ranked if r["model"] == "cc/base_f.json" and r["role"] == "base")
    return top + [face]


def encode(args, rows):
    for i, r in enumerate(rows, 1):
        path = build.MAP / r["model"]
        doc = json.loads(path.read_bytes())
        _, raw = build.read_image(path, doc, doc["images"][r["image"]])
        src = args.out / f"{i:02}.png"
        im = Image.open(BytesIO(raw))
        if "A" in im.getbands() or "transparency" in im.info:
            raise ValueError("需另測透明壓縮格式 " + r["source"])
        im.convert("RGB").save(src, compress_level=1)
        for codec, flags in [
            ("etc", ["-q", "128", "-comp_level", "1"]),
            ("uastc", ["-uastc", "-uastc_level", "2"]),
        ]:
            dst = src.with_suffix("." + codec + ".ktx2")
            opts = ["-mipmap"] if r["mipmaps"] else []
            if r["role"] == "normal":
                opts += ["-normal_map", "-mip_renorm"]
            cmd = [
                args.basisu,
                "-ktx2",
                "-max_threads",
                "4",
                *opts,
                *flags,
                "-file",
                str(src),
                "-output_file",
                str(dst),
            ]
            start = time.monotonic()
            with (args.out / "encode.log").open("ab") as log:
                subprocess.run(cmd, check=True, stdout=log, stderr=subprocess.STDOUT)
            print(i, r["source"], codec, dst.stat().st_size, round(time.monotonic() - start, 2), flush=True)


def setup(three, esbuild, work, out):
    if json.loads((three / "package.json").read_text())["version"] != "0.128.0":
        raise ValueError("量測須使用 three@0.128.0")
    # 只引用頁面既有 THREE，不能重新命名 Worker 透過 toString 擷取的識別字。
    loaders = three / "examples/jsm/loaders"
    names = set()
    for file in ["KTX2Loader", "BasisTextureLoader"]:
        js = (loaders / (file + ".js")).read_text()
        names.update(
            x.strip() for x in re.search(r"import \{([^}]+)\} from 'three'", js).group(1).split(",")
        )
    names.discard("")
    shim = work / "global.js"
    shim.write_text("export const {" + ",".join(sorted(names)) + "}=window.THREE")
    subprocess.run(
        [
            esbuild,
            str(loaders / "KTX2Loader.js"),
            "--bundle",
            "--format=iife",
            "--global-name=KTX",
            "--minify-whitespace",
            "--alias:three=" + str(shim),
            "--outfile=" + str(out / "ktx.js"),
        ],
        check=True,
    )
    for name, path in dict(
        three=three / "build/three.min.js",
        gltf=three / "examples/js/loaders/GLTFLoader.js",
        mesh=build.MAP / "cc/meshopt_decoder.js",
        probe=Path(__file__).with_name("ktx2_probe.js"),
    ).items():
        shutil.copy(path, work / (name + ".js"))
    (work / "basis").symlink_to(three / "examples/js/libs/basis")
    (work / "run").symlink_to(out)
    (work / "m").symlink_to(build.MAP / "m")
    (work / "cc").symlink_to(build.MAP / "cc")
    html = (build.MAP / "index.html").read_text()
    (work / "gate.js").write_text(
        html[html.index("const LQ=[]") : html.index("\n", html.index("function gate("))]
        + "\n"
        + next(x for x in html.splitlines() if x.startswith("function lowDoc("))
    )
    (work / "index.html").write_text(
        "<meta charset=utf-8><link rel=icon href=data:,>"
        + "".join(
            f'<script src="/{f}.js"></script>'
            for f in ["three", "gltf", "mesh", "run/ktx", "gate", "probe"]
        )
    )


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        n = int(self.headers["Content-Length"])
        if self.path != "/pixels" or n > 64 * 1024**2:
            self.send_error(400)
            return
        self.server.pixels = self.rfile.read(n)
        self.send_response(204)
        self.end_headers()


def run(out, three, esbuild, job):
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        work = Path(tmp)
        setup(three, esbuild, work, out)
        with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=tmp)) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            browser = pw.chromium.launch(
                executable_path=shutil.which("chromium"), args=["--enable-unsafe-swiftshader"]
            )
            page = browser.new_page()
            page.on("pageerror", lambda e: print(e, flush=True))
            page.on("console", lambda m: print(m.text[:200], flush=True) if m.type == "error" else None)
            try:
                page.goto(f"http://127.0.0.1:{server.server_port}/")
                job(page, server)
            finally:
                browser.close()
                server.shutdown()


def metrics(a, b):
    # 8×8 不重疊視窗，亮度 SSIM，母體變異數。
    def lum(x):
        y = np.dot(x, np.array([0.299, 0.587, 0.114], dtype=np.float32))
        h, w = y.shape
        return y.reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1, 64)

    x, y = lum(a), lum(b)
    u, v = x.mean(1), y.mean(1)
    x -= u[:, None]
    y -= v[:, None]
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    ssim = ((2 * u * v + c1) / (u * u + v * v + c1)) * (
        (2 * (x * y).mean(1) + c2) / ((x * x + y * y).mean(1) + c2)
    )
    mse = np.mean((a.astype(np.float32) - b) ** 2, dtype=np.float64)
    return dict(psnr=10 * np.log10(255**2 / mse) if mse else None, ssim=float(ssim.mean()))


def bench(page, server, out, rows):
    results = []
    for i, r in enumerate(rows, 1):
        ref = np.asarray(Image.open(out / f"{i:02}.png"))
        for codec in ["etc", "uastc"]:
            file = f"{i:02}.{codec}.ktx2"
            for profile in ["mobile", "desktop", "bc7"]:
                result = page.evaluate("decode", ["run/" + file, profile, 1])
                pix = np.frombuffer(server.pixels, np.uint8).reshape(*ref.shape[:2], 4)[:, :, :3]
                result.update(
                    i=i, codec=codec, profile=profile, size=(out / file).stat().st_size, **metrics(ref, pix)
                )
                print(i, codec, profile, round(result["psnr"], 2), round(result["ssim"], 4), flush=True)
                results.append(result)
                (out / "stats.json").write_text(json.dumps(results, indent=2))


def low_test(args, rows):
    index = json.loads((build.MAP / "m/low/index.json").read_text())
    for i, r in enumerate(rows[:30], 1):
        low = index.get(r["model"], {}).get(str(r["image"]))
        if not low:
            continue
        src = build.MAP / "m" / low
        im = Image.open(src)
        dest = args.out / f"{i:02}.low.png"
        im.convert("RGB").save(dest, compress_level=1)
        with (args.out / "encode.log").open("ab") as log:
            subprocess.run(
                [
                    args.basisu,
                    "-ktx2",
                    "-max_threads",
                    "2",
                    "-mipmap",
                    "-q",
                    "128",
                    "-comp_level",
                    "1",
                    "-file",
                    str(dest),
                    "-output_file",
                    str(dest.with_suffix(".ktx2")),
                ],
                check=True,
                stdout=log,
                stderr=subprocess.STDOUT,
            )


def summary(out, rows, stats):
    def median(d):
        return np.median(d["times"][1:])

    header = "|編號|圖檔|原 KiB|E KiB|U KiB|E 手機|U 手機|E BC1|U BC1|E BC7|U BC7|"
    lines = [header, "|---:|---|---:|---:|---:|---|---|---|---|---|---|"]
    for i, r in enumerate(rows, 1):
        ds = [d for d in stats if d["i"] == i]
        cells = [f"{i:02}", r["source"], str(round(r["bytes"] / 1024))]
        cells.extend(str(round(d["size"] / 1024)) for d in (ds[0], ds[3]))
        for d in (ds[0], ds[3], ds[1], ds[4], ds[2], ds[5]):
            cells.append(f"{median(d):.1f} / {d['psnr']:.2f} / {d['ssim']:.4f}")
        lines.append("|" + "|".join(cells) + "|")
    (out / "table.md").write_text("\n".join(lines) + "\n")
    for codec in ["etc", "uastc"]:
        for profile in ["mobile", "desktop", "bc7"]:
            part = [d for d in stats if d["codec"] == codec and d["profile"] == profile and d["i"] <= 30]
            print(
                codec,
                profile,
                part[0]["format"],
                "MiB",
                sum(d["size"] for d in part) / 2**20,
                sum(d["bytes"] for d in part) / 2**20,
                "ms P50/P95",
                np.percentile([median(d) for d in part], [50, 95]),
                "PSNR/SSIM",
                np.mean([[d["psnr"], d["ssim"]] for d in part], axis=0),
            )


def checks(page, server, out, rows):
    # 相機座標以各模型外框高度正規化。若榜單更動，不以不同模型冒充舊樣本。
    poses = {
        "m/SC1n_0.jpg": [0, 0, 0.30, 0, 0.24],
        "m/A16n_0.jpg": [0, -0.025, 0.19, 0, 0.31],
        "m/TAc_1.jpg": [0, 0, -0.25, 0, 0.36],
    }
    ids = {r["source"]: i for i, r in enumerate(rows, 1)}
    samples = [
        (f"{ids[name]:02}", rows[ids[name] - 1], pose) for name, pose in poses.items() if name in ids
    ]
    if samples:
        url = page.evaluate("grid", samples)
        Image.open(BytesIO(base64.b64decode(url.split(",")[1]))).convert("RGB").save(
            out / "close.webp", lossless=True
        )
    if "m/A21Bn_0.jpg" in ids:
        print("故障測試預期出現 404")
        gate = page.evaluate("stress", ["m/A21Bn.json", 0, f"{ids['m/A21Bn_0.jpg']:02}"])
        (out / "gate.json").write_text(json.dumps(gate, indent=2))
        assert gate["before"]["LN"] == 6 and gate["before"]["LQ"] == 2
        assert gate["after"] == dict(LN=0, LQ=0, fly=[])
        assert gate["results"] == [
            [37492, 2048, False],
            [37808, 2048, False],
            [1023, 1024, True],
            [1023, 2048, True],
            [1023, 1024, True],
            [1023, 2048, False],
            [33776, 2048, False],
            [1023, 2048, False],
        ]


def low_bench(page, server, out, rows):
    results = []
    index = json.loads((build.MAP / "m/low/index.json").read_text())
    for i, r in enumerate(rows[:30], 1):
        low = index.get(r["model"], {}).get(str(r["image"]))
        if not low:
            continue
        file = out / f"{i:02}.low.ktx2"
        ref = np.asarray(Image.open(file.with_suffix(".png")))
        result = page.evaluate("decode", ["run/" + file.name, "mobile", 4])
        pix = np.frombuffer(server.pixels, np.uint8).reshape(*ref.shape[:2], 4)[:, :, :3]
        result.update(
            i=i,
            size=file.stat().st_size,
            original=(build.MAP / "m" / low).stat().st_size,
            **metrics(ref, pix),
        )
        results.append(result)
    (out / "low.json").write_text(json.dumps(results, indent=2))


def retime(page, out, stats):
    # 將計時與 WebGL 讀回、編碼等 CPU 密集工作分開。
    for d in stats:
        file = f"{d['i']:02}.{d['codec']}.ktx2"
        result = page.evaluate("decode", ["run/" + file, d["profile"], 4, True])
        assert d["bytes"] == result["bytes"] and d["format"] == result["format"]
        d.update(result)
    (out / "stats.json").write_text(json.dumps(stats, indent=2))
    low = out / "low.json"
    if low.is_file():
        reduced = json.loads(low.read_text())
        for d in reduced:
            file = f"{d['i']:02}.low.ktx2"
            d.update(page.evaluate("decode", ["run/" + file, "mobile", 4, True]))
        low.write_text(json.dumps(reduced, indent=2))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("out", type=Path, help="專用暫存目錄")
    p.add_argument("--basisu", default="basisu")
    p.add_argument("--esbuild", default="esbuild")
    p.add_argument("--three", required=True, type=Path, help="three@0.128.0 套件根目錄")
    p.add_argument("--stage", choices=["all", "encode", "check", "bench", "time"], default="all")
    args = p.parse_args()
    out = args.out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    rows = select()
    manifest = out / "rows.json"
    if args.stage in ["all", "encode"]:
        manifest.write_text(json.dumps(rows, ensure_ascii=False))
        encode(args, rows)
        low_test(args, rows)
        if args.stage == "encode":
            return
    elif rows != json.loads(manifest.read_text()):
        raise ValueError("樣本有變動，請重新編碼")

    def job(page, server):
        if args.stage in ["all", "check"]:
            checks(page, server, out, rows)
        if args.stage in ["all", "bench"]:
            bench(page, server, out, rows)
            low_bench(page, server, out, rows)
        if args.stage != "check":
            stats = json.loads((out / "stats.json").read_text())
            if len(stats) != 6 * len(rows):
                raise ValueError("量測未完成")
            retime(page, out, stats)
            summary(out, rows, stats)

    run(out, args.three.resolve(), args.esbuild, job)


if __name__ == "__main__":
    main()
