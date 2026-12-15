"""重播與驗收。依賴同 smoke.py，錄影另需 ffmpeg 與繁中字型。"""

import argparse, base64, json, os, subprocess, sys, threading
from pathlib import Path
from tempfile import TemporaryDirectory
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "test/smoke"))
from smoke import scripts, Local, ROOT

MOVES = {"cleave": "重斬", "quake": "震地踏", "fireArc": "火焰弧"}
OUT = ROOT / "map/dev/out"
FRAMES = 144


def record(p, d, sex, id, hit):
    name = MOVES[id]
    part = f"{id}{sex}{int(hit)}"
    print(part, flush=True)
    for old in [True, False]:
        config = dict(id=id, hit=hit, old=old, low=False, off=False, tier=2, seed=29)
        title = (
            name
            + "   /   "
            + ("男體" if sex == "m" else "女體")
            + "   /   "
            + ("命中" if hit else "揮空")
        )
        label = ("無元素" if id == "fireArc" else "現版") if old else "新版"
        p.evaluate(
            """o=>{
          const s=preview,c=document.createElement('canvas')
          s.resize(1024,344);s.reset(o)
          c.width=1024;c.height=382
          const g=c.getContext('2d',{willReadFrequently:true})
          window.capture=i=>{
            s.resize(1024,344);s.seek(i)
            if(s.canvas.height!==344)throw Error('畫布高度錯誤');g.drawImage(s.canvas,0,38)
            g.fillStyle='#121820';g.fillRect(0,0,1024,38);g.fillRect(511,38,2,344)
            g.font='bold 18px sans-serif';g.fillStyle=o.old?'#bbc9db':'#ffdb94'
            g.fillText(o.label,20,26);g.fillStyle='#ffffff';g.fillText(o.title,105,26)
            g.font='16px monospace';g.fillStyle='#c9d5df'
            g.fillText('側面   /   斜前方',454,25)
            g.fillText('F '+String(i).padStart(3,'0')+'    t '+s.time.toFixed(3)+' s',700,25)
            return c.toDataURL('image/jpeg',.95).split(',')[1]
          }
        }""",
            dict(config, title=title, label=label),
        )
        prefix = "a" if old else "b"
        for j in range(0, FRAMES, 8):
            for k, data in enumerate(
                p.evaluate("j=>Array.from({length:8},(_,k)=>capture(j+k))", j)
            ):
                (d / f"{prefix}{j+k:03}.jpg").write_bytes(base64.b64decode(data))
    draw = "drawtext=fontcolor=0xffdb94:fontsize=20:x=932:y=10:text="
    graph = f"[0:v][1:v]vstack,split[a][b];[a]{draw}1x[n];[b]setpts=2*PTS,{draw}0.5x[s];[n][s]concat=n=2:v=1:a=0,fps=60"
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-framerate",
            "60",
            "-i",
            "a%03d.jpg",
            "-framerate",
            "60",
            "-i",
            "b%03d.jpg",
            "-filter_complex",
            graph,
            "-c:v",
            "libx264",
            "-threads",
            "3",
            "-preset",
            "veryfast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            part + ".mp4",
        ],
        cwd=d,
        check=True,
    )


def join(d):
    OUT.mkdir(exist_ok=True)
    for id, name in MOVES.items():
        (d / "list.txt").write_text(
            "".join(f"file '{id}{s}{h}.mp4'\n" for s in "mf" for h in [1, 0])
        )
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "concat",
                "-i",
                "list.txt",
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                str(OUT / f"T29_{name}.mp4"),
            ],
            cwd=d,
            check=True,
        )


def check(p, sex):
    initial = p.evaluate("preview.frame")
    p.click("#next")
    assert p.evaluate("preview.frame") == initial + 1
    p.click("#prev")
    p.click("#rate")
    assert p.inner_text("#rate") == "0.5×"
    p.click("#rate")
    p.click("#old")
    assert p.evaluate("preview.options.old")
    p.click("#fresh")
    p.locator("#params input[type=range]").first.evaluate(
        """el=>{el.value=.27;el.dispatchEvent(new Event('input'))}"""
    )
    with p.expect_download() as download:
        p.click("#save")
    assert json.loads(download.value.path().read_text())["cleave"]["life"] == 0.27
    p.click("#restore")
    p.locator("#time").evaluate(
        """el=>{el.value=12;el.dispatchEvent(new Event('input'))}"""
    )
    assert p.evaluate("preview.frame===12 && preview.definitions.cleave.life===.17")
    print(
        sex,
        p.evaluate("""()=>{
    const s=preview,fx=s.fx, result={}
    s.resize(640,360,false)
    const visible=()=>fx.group.children.filter(m=>m.visible).length
    for(const id of Object.keys(s.definitions)){
      const o={id,old:false,off:false,low:false,hit:true,tier:2,seed:29}
      const i=id==='quake'?39:25
      s.seek(i,o)
      const image=s.canvas.toDataURL()
      const calls=s.render()
      fx.group.visible=false
      const base=s.render()
      fx.group.visible=true
      if(!visible()||calls-base!==visible())throw Error(id+' 繪製批次異常')
      s.seek(2)
      s.seek(i)
      if(image!==s.canvas.toDataURL())throw Error(id+' 倒帶畫面不同')
      s.seek(i,{...o,seed:3})
      if(image===s.canvas.toDataURL())throw Error(id+' 種子未生效')
      s.seek(i,{...o,hit:false})
      s.seek(165)
      if(visible())throw Error(id+' 殘留')
      s.reset(o)
      s.tick()
      fx.cancel()
      for(let k=0;k<60;k++){
        s.tick()
        if(visible())throw Error(id+' 中斷後仍生成')
      }
      s.seek(i,{...o,old:true})
      const legacy=s.canvas.toDataURL()
      s.seek(0)
      s.seek(i)
      if(legacy!==s.canvas.toDataURL())throw Error(id+' 現版倒帶畫面不同')
      result[id]=calls-base
    }
    return result
    }"""),
        flush=True,
    )


def bench(p):
    # 固定顯示大小。每格讀回一個像素，包含 GL 提交、等待和讀回成本。
    p.evaluate("""()=>{
      const s=preview,gl=s.renderer.getContext(),pixel=new Uint8Array(4)
      window.sample=(id,low,off,frames)=>{
        const rows=[]
        s.resize(640,360,false)
        s.reset({id,low,off,hit:true,old:false,tier:3,seed:29})
        for(let i=0;i<frames;i++){
          const start=performance.now()
          const cpu=s.tick(),calls=s.render()
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
          rows.push([performance.now()-start,cpu,calls])
        }
        return rows
      }
    }""")
    from statistics import median, mean
    from math import ceil

    def p95(a):
        return sorted(a)[ceil(len(a) * 0.95) - 1]

    print(
        p.evaluate(
            """()=>{const gl=preview.renderer.getContext();return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}"""
        )
    )
    passed = True
    for id in MOVES:

        def run(low, off, count=108):
            return p.evaluate("a=>sample(...a)", [id, low, off, count])

        run(False, False, 42)
        high = run(False, False)
        base = []
        new = []
        for k in range(4):
            for off in ([True, False] if k % 2 == 0 else [False, True]):
                (base if off else new).extend(run(True, off))
        for mode, data, budget in [("標準", high, 6), ("低", new, 3)]:
            calls = max(a[2] - b[2] for a, b in zip(data, base))
            cpu = p95([a[1] for a in data])
            print(id, mode, "批次", calls, "CPU P95", round(cpu, 3), flush=True)
            passed &= 0 < calls <= budget and cpu <= 0.5
        for name, rows in [("關閉", base), ("開啟", new)]:
            a = [r[0] for r in rows]
            print(
                name,
                "平均／中位／P95",
                *(round(v, 3) for v in (mean(a), median(a), p95(a))),
                flush=True,
            )
        ratio = sum(r[0] for r in new) / sum(r[0] for r in base) - 1
        print("低畫質平均增幅", round(100 * ratio, 2), "%", flush=True)
        passed &= ratio <= 0.10
    if not passed:
        raise RuntimeError("超出預算")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--film", action="store_true")
    parser.add_argument("--bench", action="store_true")
    args = parser.parse_args()
    errors = []
    with TemporaryDirectory() as tmp, ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Local, directory=str(ROOT))
    ) as srv, sync_playwright() as pw:
        d = Path(tmp)
        print(d, flush=True)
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
        p = b.new_page(viewport={"width": 1380, "height": 840})
        p.on("pageerror", lambda e: errors.append(e.stack))
        p.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        for url, path in scripts().items():
            p.route(
                url,
                lambda r: r.fulfill(
                    path=scripts()[r.request.url], content_type="application/javascript"
                ),
            )
        p.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body=""))
        p.goto(f"http://127.0.0.1:{srv.server_port}/map/dev/fx/workbench.html?test")
        p.wait_for_function("!!window.preview", timeout=90000)
        for sex in "mf":
            if sex == "f":
                p.select_option("#sex", "f")
                p.wait_for_function("window.preview?.sex==='f'", timeout=90000)
            if args.film:
                for id in MOVES:
                    for hit in [True, False]:
                        record(p, d, sex, id, hit)
            else:
                check(p, sex)
            if args.bench and sex == "m":
                bench(p)
        if args.film:
            join(d)
        b.close()
        if errors:
            raise RuntimeError(errors)
        print("驗收完成")


if __name__ == "__main__":
    main()
