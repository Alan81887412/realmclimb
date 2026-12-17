"""隔離男角短披肩，交替測空場景、純蒙皮、蒙皮加外推。"""

from playwright.sync_api import sync_playwright
import os, json, sys
from shutil import which
from pathlib import Path

T = Path(os.environ["THREE"])
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
    )
    p = b.new_page()
    p.on("console", lambda m: print(m.text[:300]) if m.type == "error" else None)
    p.route(
        "http://localhost/**",
        lambda r: (
            r.fulfill(body="<!doctype html>", content_type="text/html")
            if r.request.url.endswith("/")
            else (
                r.fulfill(path="m/cloak_wolf.glb")
                if r.request.url.endswith(".glb")
                else (
                    r.fulfill(path="m/" + r.request.url.split("/")[-1].split("?")[0])
                    if ".dat?" in r.request.url
                    else r.fulfill(
                        path="dev/game/" + r.request.url.split("/")[-1].split("?")[0]
                    )
                )
            )
        ),
    )
    p.goto("http://localhost/")
    for path in [T / "build/three.min.js", T / "examples/js/loaders/GLTFLoader.js"]:
        p.add_script_tag(path=path)
    d = json.loads((Path(sys.argv[1])).read_text())
    print(
        p.evaluate(
            Path(__file__).with_suffix(".js").read_text(),
            [
                d["names"],
                d["frames"][sys.argv[2] if len(sys.argv) > 2 else "idle"],
                d["body"],
            ],
        )
    )
