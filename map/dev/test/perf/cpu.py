"""每幀邏輯與 V8 剖析。環境同 smoke，python -B dev/test/perf/cpu.py 輸出目錄"""

import argparse
import json
import subprocess
import threading
from collections import Counter
from functools import partial
from http.server import ThreadingHTTPServer
from math import ceil
from pathlib import Path
from shutil import which
from statistics import median
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from startup import Server, configure, smoke

SITES = [("gate", 471, 243, 99), ("plaza", 578, 234, 210), ("cape", 578, 361, 78)]
INIT = """
localStorage.rc_name='測試'
let seed128=137
Math.random=()=>((seed128=Math.imul(seed128,1664525)+1013904223>>>0)/4294967296)
Date.now=()=>1800000180000
const freeze=setInterval(()=>{if(window.__dbg?.manual){__dbg.manual(true);clearInterval(freeze)}},10)
"""
SETUP = """([site,x,y,yaw])=>{
 const d=__dbg
 d.renderer.render=d.renderer.initTexture=()=>{}
 d.teleport(x,y)
 d.cam.yaw=yaw*Math.PI/180
 seed128=428
 return [d.P.X,d.P.Y,d.quality]
}"""
START = """site=>{
 const d=__dbg
 d.scene.updateMatrixWorld(true)
 if(site==='cape'){
   d.cbSpawnWolves(3)
   const queue=['wolf_leap','wolf_snap','wolf_bite']
   for(const m of d.MOBS.filter(m=>m.sp==='wolf').slice(0,3))m.cb.force=queue
 }
}"""
# 每格單獨一個瀏覽器任務，避免批次迴圈製造人為長任務。
RUN = """n=>new Promise(resolve=>{
 const d=__dbg, times=[], tasks=[], channel=new MessageChannel()
 let combat=0
 const observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(e=>e.duration)))
 observer.observe({type:'longtask'})
 channel.port1.onmessage=()=>{
   if(times.length===n){
     channel.port1.close();channel.port2.close()
     setTimeout(()=>{observer.disconnect();resolve({times,tasks,combat,dead:d.CB.dead})},60)
     return
   }
   const t=performance.now()
   d.frame()
   times.push(performance.now()-t)
   if(d.CB.engagedT>0&&!d.CB.dead)combat++
   channel.port2.postMessage(0)
 }
 channel.port2.postMessage(0)
})"""


def self_samples(profile):
    """只收遊戲 frame 子樹的最深層取樣。相同函式按檔名、行號合併。"""
    nodes = {n["id"]: n for n in profile["nodes"]}
    inside = set()

    def visit(i):
        inside.add(i)
        for child in nodes[i].get("children", []):
            visit(child)

    for i, node in nodes.items():
        if (
            node["callFrame"]["functionName"] == "frame"
            and "/map/index.html" in node["callFrame"]["url"]
        ):
            visit(i)
    counts = Counter()
    for i in profile["samples"]:
        if i in inside:
            f = nodes[i]["callFrame"]
            file = urlsplit(f["url"]).path.split("/")[-1]
            counts[f"{f['functionName'] or 'λ'}@{file}:{f['lineNumber'] + 1}"] += 1
    return counts


def hot(profile):
    counts = self_samples(profile)
    total = sum(counts.values())
    assert total > 100, total
    return [(key, round(n * 100 / total, 2)) for key, n in counts.most_common(15)]


def record(page, prefix, site, n):
    position = page.evaluate(SETUP, site)
    print(prefix, position, flush=True)
    assert position[:2] == list(site[1:3]) and position[2] == prefix.name.split("-")[0]
    # 轉場後跑完近模佇列，貼圖預熱與繪製都不送進 WebGL。
    for _ in range(16):
        page.evaluate("__dbg.frame(7)")
        page.wait_for_function(
            "!__gate().LN && !__gate().LQ && !Object.values(__v6.LAZY).some(z=>z.st===1)", polling=25
        )
    page.evaluate(START, site[0])
    c = page.context.new_cdp_session(page)
    events = []
    c.on("Tracing.dataCollected", lambda e: events.extend(e["value"]))
    # 強制回收留在追蹤區間之前，不計入自動 GC。
    c.send("HeapProfiler.collectGarbage")
    c.send("Profiler.enable")
    c.send("Profiler.setSamplingInterval", {"interval": 250})
    c.send("Profiler.start")
    c.send("Tracing.start", {"categories": "devtools.timeline,v8"})
    result = page.evaluate(RUN, n)
    done = []
    c.once("Tracing.tracingComplete", lambda e: done.append(True))
    c.send("Tracing.end")
    for _ in range(100):
        if done:
            break
        page.wait_for_timeout(20)
    assert done
    profile = c.send("Profiler.stop")["profile"]
    c.detach()
    prefix.with_suffix(".cpuprofile").write_text(json.dumps(profile))
    times = result["times"]
    gc = Counter(e["name"] for e in events if e["ph"] == "X" and e["name"] in ("MinorGC", "MajorGC"))
    summary = [
        round(median(times), 2),
        round(sorted(times)[ceil(0.95 * n) - 1], 2),
        len(result["tasks"]),
        gc["MinorGC"],
        gc["MajorGC"],
        result["combat"],
    ]
    result.update(summary=summary, position=position, hot=hot(profile))
    prefix.with_suffix(".json").write_text(json.dumps(result, ensure_ascii=False))
    print(summary, result["hot"], flush=True)
    assert not result["dead"] and (site[0] != "cape" or result["combat"] == n)


def run(browser, srv, q, args):
    page = browser.new_page(viewport=dict(width=960, height=540))
    errors = []
    def error(message):
        errors.append(message)
        print(message, flush=True)

    page.on("pageerror", lambda e: error(e.stack or str(e)))
    page.on("console", lambda m: error(m.text) if m.type == "error" else None)
    page.add_init_script(INIT)
    page.goto(
        f"http://127.0.0.1:{srv.server_port}/map/index.html?go&mp=0&q={q}", wait_until="domcontentloaded"
    )
    page.wait_for_function(
        """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
      return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady && RC_HQ.ready &&
        __npc.mix.length===__npc.list.length && !__gate().LN&&!__gate().LQ}""",
        polling=100,
        timeout=180000,
    )
    for site in SITES:
        record(page, args.output / (q + "-" + site[0]), site, args.frames)
    page.close()
    assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--before", action="store_true", help="從 d37a55c 讀取修改前的頁面與模組")
    parser.add_argument("--frames", type=int, default=240)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    handler = partial(Server, directory=str(smoke.ROOT))
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), handler) as srv,
        TemporaryDirectory() as tmp,
        sync_playwright() as pw,
    ):
        configure(srv, smoke.ROOT / "map/index.html")
        if args.before:
            for name in ["index.html", "dev/animation/contacts.mjs", "dev/animation/mob_surface.mjs"]:
                file = Path(tmp) / Path(name).name
                file.write_bytes(
                    subprocess.check_output(["git", "show", "d37a55c:map/" + name], cwd=smoke.ROOT)
                )
                if name == "index.html":
                    configure(srv, file)
                else:
                    srv.vendor["/map/" + name] = file
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
        )
        for quality in ["mid", "high"]:
            run(browser, srv, quality, args)
        browser.close()
