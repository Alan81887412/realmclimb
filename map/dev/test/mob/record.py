"""從根目錄執行，沿用灰狼攝影棚與雙速編碼。"""

from pathlib import Path
import sys, os, tempfile, subprocess

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "wolf"))
import record
from record import run, film


def review(p, mode, title):
    # 每個主題合成一支，兩物種各有原速及半速。
    out = record.OUT
    with tempfile.TemporaryDirectory() as folder:
        record.OUT = Path(folder)
        try:
            for s, name in [("boar", "野豬"), ("lynx", "夜鉤猞")]:
                p.evaluate("a=>window.plan=a", dict(s=s, mode=mode, title=name+"　"+title))
                n = p.evaluate("""async ({mode,s})=>
                    (await import('../mob/film.mjs')).reviewFrames(mode,s==='boar')""",
                    dict(mode=mode,s=s))
                film(p, ["../mob/film", "film"], n, s)
            files = record.OUT / "files.txt"
            files.write_text("file boar.mp4\nfile lynx.mp4\n")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-i", str(files),
                            "-c", "copy", "-movflags", "+faststart", str(out / ("T20d_"+title+".mp4"))], check=True)
        finally:
            record.OUT = out


def render(p):
    if sys.argv[1:] == ["face"]:
        for label, speed in [("慢步", 0.9), ("一般走", 1.5)]:
            p.evaluate("a=>window.plan=a", dict(label=label, speed=speed))
            film(p, ["../mob/face_film", "faceFilm"], 180, "野豬T26_" + label + "近臉對照")
        return
    for mode, title in [("J","快速換階"), ("K","撲空滑行")]:
        if mode in sys.argv[1:]:
            review(p, mode, title)
    for s, name in [("boar", "野豬"), ("lynx", "夜鉤猞")]:
        if os.getenv("SPECIES", s) != s:
            continue
        for mode, title, n in [
            ("S", "地形轉身雙視角", 0),
            ("R", "原地轉身雙視角", 270),
            ("T", "坡地雙視角", 420),
            ("D", "完整移動", 600),
            ("E", "衝撞旋身與後蹬" if s == "boar" else "低撲飛撲與爪擊", 0),
            ("F", "前肢彎折修正", 139),
            ("G", "頭部自穿檢查", 139),
            ("H", "奔跑重拍", 201),
        ]:
            if mode not in (sys.argv[1:] or "DEFGH"):
                continue
            label = name + mode + "_" + title
            p.evaluate("a=>window.plan=a", dict(s=s, mode=mode, title=label))
            if mode == "S":
                n = p.evaluate(
                    """async s=>{
                        const {turnReel}=await import('../mob/turn.mjs')
                        const {attacks}=await import('../mob/take.mjs')
                        return turnReel(attacks(s==='boar')).reduce((n,t)=>n+t.n,0)
                    }""", s,
                )
            elif not n:
                n = p.evaluate(
                    """async s=>(await import('../mob/take.mjs')).attacks(s==='boar').reduce((a,m)=>a+m.n,0)""",
                    s,
                )
            film(p, ["../mob/film", "film"], n, label)


# Linux 上也可用 Mesa 離屏渲染，沿用灰狼的伺服器、攝影棚與合成器。
def mesa():
    from record import ThreadingHTTPServer, Local, sync_playwright, which, threading

    with ThreadingHTTPServer(("127.0.0.1", 0), Local) as srv, sync_playwright() as pw:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        b = pw.chromium.launch(
            executable_path=which("chromium"),
            args=[
                "--use-gl=angle",
                "--use-angle=gl-egl",
                "--ignore-gpu-blocklist",
                "--disable-software-rasterizer",
                "--enable-gpu",
            ],
            env=dict(os.environ, EGL_PLATFORM="surfaceless", LIBGL_ALWAYS_SOFTWARE="1"),
        )
        p = b.new_page()
        p.on("pageerror", lambda e: print(e.stack, flush=True))
        p.goto(f"http://127.0.0.1:{srv.server_port}/map/dev/test/wolf/studio.html")
        p.wait_for_function("!!window.rig", timeout=30000)
        render(p)
        b.close()
        srv.shutdown()


def wolf_check(p):
    result = p.evaluate("async angles=> (await import('../mob/wolf.mjs')).regression(angles)", bool(os.getenv("ANGLES")))
    print(result)
    if not all(row["pass"] for row in result["C"]):
        raise SystemExit(1)


if __name__ == "__main__":
    if sys.argv[1:] == ["wolf"]:
        run(wolf_check)
        raise SystemExit(0)
    if sys.argv[1:] != ["face"] and (os.getenv("SPECIES", "boar") not in ("boar", "lynx") or any(
        k not in list("DEFGHTRSJK") for k in sys.argv[1:]
    )):
        raise SystemExit("近臉對照用 face，或指定 SPECIES=boar 或 lynx，影片代號為 D E F G H T R S J K")
    if os.getenv("MESA"):
        mesa()
    else:
        run(render)
