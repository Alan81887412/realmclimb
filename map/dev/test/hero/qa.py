"""主角攝影棚。從儲存庫根目錄執行，另需 three-mesh-bvh@0.5.10，完整指令見 hero_qa_1215.md。"""

import argparse
import os
from shutil import which
import base64
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "smoke"))
from smoke import Local, ROOT, scripts


def load(browser, url, sex):
    page = browser.new_page(viewport={"width": 640, "height": 360})
    page.on("pageerror", lambda e: print(e, file=sys.stderr))
    page.on(
        "console",
        lambda m: print(m.text[:120], flush=True) if m.type == "error" or "fail" in m.text else None,
    )
    page.add_init_script(f"localStorage.setItem('rc_look',btoa(JSON.stringify({{sex:'{sex}'}})))")
    local = scripts()
    for src in local:
        page.route(
            src, lambda r: r.fulfill(path=local[r.request.url], content_type="application/javascript")
        )
    page.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    # 只在本機回應裡取得閉包內的播放函式。
    html = (ROOT / "map/index.html").read_text()
    js = (HERE / "qa.js").read_text()
    # 攝影棚使用平地。略去城鎮與 NPC 的啟動流程，保留真正的 heroSet、播放與淡入。
    a = html.index("await titleGate();")
    b = html.index("</script>", a)
    html = (
        html[:a]
        + """await loadHero();
    window.heroQAReady=!!heroActs.MH_RUN;
    """
        + js
        + """
})();}
"""
        + html[b:]
    )
    jump = "Math.max(0,P.y-walkTop(P.X,P.Y,P.y))"
    assert html.count(jump) == 1
    html = html.replace(jump, "Math.max(0,P.y)")
    page.route(url, lambda r: r.fulfill(body=html, content_type="text/html; charset=utf-8"))
    # 正式頁的 hero_contact 接線由攝影棚自己的 contactModule 取代（含原始基準模式），避免二次修正
    page.add_init_script("window.qaNoHeroContact=true")
    if args.skills:
        page.add_init_script("window.qaSkills=true")
    if args.original:
        page.add_init_script("window.qaOriginal=true")
    if args.source:
        page.route(
            "**/c/hero_meshy.json*", lambda r: r.fulfill(path=args.source, content_type="application/json")
        )
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function("""()=>{return !!window.heroQAReady}""", timeout=90000)
    bvh = Path(os.getenv("BVH", next(iter(scripts().values())).parents[2] / "three-mesh-bvh"))
    page.evaluate('()=>document.body.style.display="none"')
    page.add_script_tag(path=str(bvh / "build/index.umd.cjs"))
    info = page.evaluate("()=>qa()")
    assert info["sex"] == sex and info["clips"] in ((32, 34) if args.skills else (30, 32, 34)), info
    print(info, flush=True)
    return page


NAMES = dict(
    zip(
        "ABCDEFGH",
        [
            "移動",
            "輕三連候選",
            "蓄力重擊與迴旋斬",
            "閃避",
            "格擋受擊與死亡",
            "跳躍與躍斬",
            "踢擊突刺與翻身斬",
            "跟腳位移對照",
        ],
    )
)


NAMES["I"] = "審判之劍與收割揮擊"


def record(page, sex, key, logs):
    filename = ("男" if sex == "m" else "女") + "主角" + key + "_" + NAMES[key]
    out = ROOT / "map/dev/out" / (filename + ".mp4")
    out.parent.mkdir(parents=True, exist_ok=True)
    spans = (
        [(key, 0, len(logs[key]))]
        if key != "H"
        else [
            ("B", 0, len(logs["B"])),
            ("C", 0, len(logs["C"])),
            ("F", 77, len(logs["F"])),
            ("G", 0, len(logs["G"])),
        ]
    )
    with tempfile.TemporaryDirectory() as folder:
        j = 0
        for k, a, b in spans:
            for i in range(a, b):
                data = page.evaluate("p=>drawQA(...p)", [k, i, key == "H"])
                (Path(folder) / f"{j:05d}.jpg").write_bytes(base64.b64decode(data))
                if j % 120 == 0:
                    print(filename, j, flush=True)
                j += 1
        text = "drawtext=fontcolor=white:fontsize=19:x=1010:y=15:text="
        graph = (
            f"[0:v]split[a][b];[a]{text}1x[n];"
            f"[b]setpts=2*PTS,{text}0.5x[s];[n][s]concat=n=2:v=1:a=0,fps=60[out]"
        )
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-framerate",
                "60",
                "-i",
                folder + "/%05d.jpg",
                "-filter_complex",
                graph,
                "-map",
                "[out]",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "18",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(out),
            ],
            check=True,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--sex", default="mf", choices=["m", "f", "mf"])
    parser.add_argument("--film", default="", help="影片代號，可連寫 ABCDEFGH。空白只量測。")
    parser.add_argument("--skills", action="store_true", help="只驗收審判之劍與收割揮擊")
    parser.add_argument("--source", type=Path)
    parser.add_argument("--original", action="store_true", help="關閉混合後足底修正與步態對相")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--extra", action="store_true")
    mode.add_argument("--fit", action="store_true")
    mode.add_argument("--raw", action="store_true")
    mode.add_argument("--wrist", action="store_true")
    args = parser.parse_args()
    if set(args.film) - set("I" if args.skills else "ABCDEFGH"):
        parser.error("影片代號應為 A～H，--skills 時為 I")
    args.folder.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Local, directory=str(ROOT))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=which("chromium"),
            args=(
                [
                    "--use-gl=angle",
                    "--use-angle=gl-egl",
                    "--ignore-gpu-blocklist",
                    "--disable-software-rasterizer",
                    "--enable-gpu",
                ]
                if os.getenv("MESA")
                else ["--enable-unsafe-swiftshader"]
            ),
            env=dict(os.environ, EGL_PLATFORM="surfaceless", LIBGL_ALWAYS_SOFTWARE="1"),
        )
        for sex in args.sex:
            page = load(browser, f"http://127.0.0.1:{server.server_port}/map/index.html?go&q=low", sex)
            if args.wrist:
                (args.folder / (sex + "wrist.json")).write_text(
                    page.evaluate("()=>JSON.stringify(wrist())")
                )
                page.close()
                continue
            if args.extra:
                (args.folder / (sex + "extra.json")).write_text(
                    page.evaluate("()=>JSON.stringify(fit(true))")
                )
                page.close()
                continue
            if args.fit:
                (args.folder / (sex + "fit.json")).write_text(page.evaluate("()=>JSON.stringify(fit())"))
                page.close()
                continue
            (args.folder / (sex + ".json")).write_text(page.evaluate("()=>JSON.stringify(measure())"))
            if args.raw:
                page.close()
                continue
            logs = page.evaluate("()=>sequence()")
            (args.folder / (sex + "seq.json")).write_text(json.dumps(logs))
            for k in logs:
                (args.folder / (sex + k + ".jpg")).write_bytes(
                    base64.b64decode(page.evaluate("k=>drawQA(k,40,false)", k))
                )
            for key in args.film:
                record(page, sex, key, logs)
            page.close()
        browser.close()
        server.shutdown()
