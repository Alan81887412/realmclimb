from pathlib import Path
import os, sys, urllib.parse as url
from playwright.sync_api import sync_playwright

M = Path(__file__).resolve().parents[3]
D = M / "dev/docs/t181"
T = Path(os.environ["THREE"])


def launch(p, kind, quality="high"):
    if kind == "sound":
        import tempfile, subprocess, time, atexit

        profile = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        proc = subprocess.Popen(
            [
                os.getenv("CHROME", "/usr/bin/chromium"),
                "--no-sandbox",
                "--headless=new",
                "--no-first-run",
                "--disable-background-networking",
                "--enable-unsafe-swiftshader",
                "--autoplay-policy=no-user-gesture-required",
                "--user-data-dir=" + profile.name,
                "--remote-debugging-port=0",
                "about:blank",
            ],
            stderr=subprocess.DEVNULL,
        )

        def close():
            proc.terminate()
            proc.wait()
            profile.cleanup()

        atexit.register(close)
        port = Path(profile.name) / "DevToolsActivePort"
        for _ in range(300):
            if port.exists():
                break
            time.sleep(0.05)
        b = p.chromium.connect_over_cdp(
            "http://127.0.0.1:" + port.read_text().splitlines()[0], no_defaults=True
        )
        a = b.contexts[0].pages[0]
        a.add_init_script(
            """const srcMap=window.srcMap=new WeakMap(),sizes=new Map(),ab=Response.prototype.arrayBuffer,decode=AudioContext.prototype.decodeAudioData
Response.prototype.arrayBuffer=async function(){const data=await ab.call(this);sizes.set(data.byteLength,this.url.split('/').pop());return data}
AudioContext.prototype.decodeAudioData=async function(data){const key=sizes.get(data.byteLength),result=await decode.call(this,data);srcMap.set(result,key);return result}"""
        )
    else:
        b = p.chromium.launch(
            executable_path=os.environ.get("CHROME", "/usr/bin/chromium"),
            args=[
                "--no-sandbox",
                "--enable-unsafe-swiftshader",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        a = b.new_context(viewport={"width": 720, "height": 640}).new_page()

    def serve(r):
        u = url.urlparse(r.request.url)
        f = url.unquote(u.path).lstrip("/")
        if u.hostname == "localhost":
            path = (M.parent if f.startswith(("js/", "assets/")) else M) / f
        elif f.endswith("three.min.js"):
            path = T / "build/three.min.js"
        elif "/examples/js/" in f:
            path = T / f[f.index("examples/js/") :]
        else:
            return r.abort()
        if kind == "bake" and f in ("m/wolf_m.dat", "m/wolf_f.dat"):
            import subprocess

            return r.fulfill(
                body=subprocess.check_output(
                    ["git", "show", "722633b:map/" + f], cwd=M
                ),
                content_type="application/octet-stream",
            )
        if kind == "bake" and f == "dev/game/cloak_fit.wasm":
            return r.fulfill(path=os.environ["BAKE"])
        if kind == "bake" and f == "dev/game/cloak_shapes.mjs":
            return r.fulfill(
                body=path.read_text().replace(
                    "    return true",
                    "    window.sample181={feat,m,a,out}; return true",
                ),
                content_type="text/javascript",
            )
        if not path.resolve().is_relative_to(
            M.parent
        ) and not path.resolve().is_relative_to(T.resolve()):
            return r.abort()
        if not path.is_file():
            return r.fulfill(status=404, body="")
        if path == M / "index.html":
            page = path.read_text()
            if os.getenv("PRE_PAUSE") and kind in ("mob", "terrain"):
                import subprocess

                page = subprocess.check_output(
                    ["git", "show", "9e00895:map/index.html"], cwd=M, text=True
                )
            s = (
                page.replace(
                    "await titleGate(()=>{",
                    """window.run=code=>eval(code);
   if(!['#mob','#edge','#terrain','#corner'].includes(location.hash))return;
   await (cb=>cb())(()=>{""",
                )
                .replace("window.__ok=true;", "window.terrain=true;window.__ok=true;")
                .replace("let MANUAL=false", "let MANUAL=true")
            )
            if kind == "sound":
                s = s.replace("RCA.startMusic(fadeTitleMusic)", "void 0")
            return r.fulfill(body=s, content_type="text/html;charset=utf-8")
        return r.fulfill(path=path)

    a.route("**/*", serve)
    a.on("pageerror", lambda e: print("ERR", e.stack[:450], flush=True))
    a.on(
        "console",
        lambda m: (
            print(m.text[:180], flush=True)
            if "fail" in m.text or m.type == "error"
            else None
        ),
    )
    if kind in ("mob", "edge", "terrain", "corner"):
        a.add_init_script(
            "let seed181=181;Math.random=()=>((seed181=Math.imul(seed181,1664525)+1013904223>>>0)/4294967296)"
        )
    a.goto("http://localhost/index.html?q=" + quality + "#" + kind)
    a.wait_for_function("!!window.run")
    return b, a


def go(a, s):
    return a.evaluate('s=>run("(async()=>{"+s+"})()")', s)


if __name__ == "__main__":
    with sync_playwright() as p:
        b, a = launch(p, sys.argv[1])
        import json

        if sys.argv[1] not in ("mob", "terrain", "edge", "corner"):
            raise ValueError("請指定野獸量測情境")
        data = go(a, Path(sys.argv[1] + ".js").read_text())
        suffix = "-stable" if os.getenv("PRE_PAUSE") else ""
        (D / (sys.argv[1] + suffix + ".json")).write_text(
            json.dumps(data, ensure_ascii=False)
        )
        print(str(data)[:400])
        b.close()
