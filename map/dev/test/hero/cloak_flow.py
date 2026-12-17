"""實際遊戲每秒 30 幀，記錄渲染時使用的骨矩陣與披肩偏移。從 map 執行。"""

from cloak import HERE, ROOT, Local, scripts
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
from shutil import which
import argparse, base64, json, threading


def views(page, out, frames, close):
    import numpy as np

    meta = json.loads((out / "motion.json").read_text())
    n = len(meta["names"]) * 16
    stride = len(meta["cloth"]["p"])
    live = np.memmap(out / "live.bin", mode="r", dtype="<f4").reshape(-1, n + stride)
    final = np.memmap(out / "final.bin", mode="r", dtype="<f4").reshape(-1, stride)
    js = (HERE / "cloak_flow_views.js").read_text()
    for i in frames:
        for tag, delta, mask in (
            [("after", final[i], True), ("off", final[i], False)]
            if close
            else [("before", live[i, n:], True), ("after", final[i], True)]
        ):
            data = page.evaluate(
                js, [live[i, :n].tolist(), delta.tolist(), close, mask]
            )
            for name, uri in data.items():
                (
                    out / f"{'detail' if close else 'frame'}-{i}-{tag}-{name}.jpg"
                ).write_bytes(base64.b64decode(uri.split(",")[1]))


def capture(out, sex, seconds, frames=None, close=False, geometry=False, quality="low"):
    out.mkdir(parents=True, exist_ok=True)

    class Record(Local):
        def do_POST(self):
            if self.path != "/map/flow-record":
                return self.send_error(404)
            data = self.rfile.read(int(self.headers["Content-Length"]))
            with (out / "live.bin").open("ab") as f:
                f.write(data)
            self.send_response(204)
            self.end_headers()

    if not frames:
        (out / "live.bin").write_bytes(b"")
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Record, directory=str(ROOT))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        b = pw.chromium.launch(
            executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
        )
        page = b.new_page(viewport={"width": 640, "height": 640})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "console",
            lambda m: errors.append(m.text) if "Shader Error" in m.text else None,
        )
        files = scripts()
        for src in files:
            page.route(
                src,
                lambda r: r.fulfill(
                    path=files[r.request.url], content_type="application/javascript"
                ),
            )
        page.route(
            "https://fonts.googleapis.com/**",
            lambda r: r.fulfill(body="", content_type="text/css"),
        )
        page.route("https://accounts.google.com/**", lambda r: r.abort())
        src = (
            (ROOT / "map/index.html")
            .read_text()
            .replace(
                "window.__ok=true;window.__dbg=",
                "window.flowHit=hurtHero;window.flowJump=jump;window.__ok=true;window.__dbg=",
            )
        )
        page.route(
            "**/map/index.html?*",
            lambda r: r.fulfill(body=src, content_type="text/html; charset=utf-8"),
        )

        hair, idx = (24, 8) if sex == "m" else (5, 2)
        encoded = base64.b64encode(
            json.dumps(dict(sex=sex, hair=idx, shoulder=0.85)).encode()
        ).decode()
        page.add_init_script(
            f"localStorage.rc_name='披肩驗收';localStorage.rc_look='{encoded}'"
        )
        page.goto(
            f"http://127.0.0.1:{server.server_port}/map/index.html?go&q={quality}&mp=0&nopos",
            wait_until="domcontentloaded",
        )
        page.wait_for_function(
            """()=>{const d=window.__dbg;if(!d)return false;d.manual(true);return d.sceneryReady && d.heroActs?.Idle && d.CCH?.api && window.__mine && window.__inv}""",
            timeout=150000,
            polling=200,
        )
        if page.evaluate("__dbg.quality") != quality:
            raise RuntimeError("實際檔位不符 " + quality)
        page.evaluate(
            """geometry => {
          const draw=__dbg.renderer.render.bind(__dbg.renderer)
          let i=0
          window.flowDraw = (scene,camera) => {
            if(!geometry || i++%30===0) return draw(scene,camera)
            scene.updateMatrixWorld(true)
            camera.updateMatrixWorld(true)
            scene.onBeforeRender(__dbg.renderer,scene,camera)
          }
        }""",
            geometry,
        )
        page.evaluate((HERE / "cloak.js").read_text(), [sex, hair, 0.85, "cloak_wolf"])
        page.evaluate("cloakQA.equip('plain')")
        if frames:
            views(page, out, frames, close)
            if errors:
                raise RuntimeError(errors)
            b.close()
            server.shutdown()
            return
        page.evaluate((HERE / "cloak_motion.js").read_text())
        (out / "motion.json").write_text(page.evaluate("extract()"))
        print("錄製", sex, flush=True)
        logs = page.evaluate((HERE / "cloak_flow.js").read_text(), [seconds, 160])
        if errors:
            raise RuntimeError(errors)
        if len(logs) != seconds * 30:
            raise RuntimeError("錄製幀數不足")
        (out / "log.json").write_text(json.dumps(logs))
        b.close()
        server.shutdown()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("out", type=Path)
    p.add_argument("sex", choices=["m", "f"])
    p.add_argument(
        "--quality", choices=["low", "mid", "high", "ultra", "extreme"], default="low"
    )
    p.add_argument("--seconds", type=int, default=180)
    p.add_argument(
        "--views", nargs="+", type=int, help="重播指定幀的正側背，不覆寫錄影"
    )
    p.add_argument("--close", action="store_true", help="特寫對照遮蔽開與關")
    p.add_argument(
        "--geometry", action="store_true", help="複驗用，每幀仍更新幾何，每秒只繪製一幀"
    )
    a = p.parse_args()
    if a.seconds < 1 or a.close and not a.views:
        p.error("錄製秒數須為正，特寫需搭配 --views")
    if not a.views and (a.out / "live.bin").exists():
        p.error("目標已有錄影，請改用新目錄")
    capture(a.out, a.sex, a.seconds, a.views, a.close, a.geometry, a.quality)
