"""補充行為重播，不採計時間。GAME_ROOT 指向要比對的工作樹。"""

import hashlib
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from frame_cpu import BASE, INIT, READY, SETUP, SITES, Local, scripts, software_gl
from playwright.sync_api import sync_playwright


# 模型非同步到達的先後會消耗 Three 的 UUID 亂數。每隻初生前重設，戰鬥中持續使用同一序列。
def source():
    s = (BASE / "map/index.html").read_text()
    marker = "const gl={scene:THREE.SkeletonUtils.clone(base.scene)}"
    assert marker in s
    # 讓戰鬥和遊走共用連續的亂數流，隔離場景串流、鎮民與畫面特效的不定次數取樣。
    step = "stepMobs(gdt);cbUpdate(dt,gdt);"
    assert s.count(step) == 1
    if not os.getenv("GLOBAL_RNG"):
        s = s.replace(
            step,
            """
          const outside=seed176
          seed176=window.combatSeed
          stepMobs(gdt);cbUpdate(dt,gdt);
          window.combatSeed=seed176
          seed176=outside
        """,
        )
    return s.replace(marker, "seed176=1000+MOBS.length;" + marker).replace(
        "let MANUAL=false;", "let MANUAL=true;"
    )


REPLAY = """([site, n])=>{
 const d=__dbg
 const states=[],hits=[],bones=[],prev=[]
 const targets=d.MOBS.filter(m=>m.sp===site).slice(0,site==='wolf'?3:1)
 for(const m of targets)m.g.traverse(o=>{if(o.isBone)bones.push(o)})
 const buf=new Float64Array(16*bones.length),bits=new Uint32Array(buf.buffer)
 const pose=[]
 let clock=200000
 // 在同一個同步任務內完成，排除背景下載、音效計時器、導航實際 CPU 預算造成的非決定性。
 performance.now=()=>clock
 d.renderer.render=()=>d.scene.updateMatrixWorld(true)
 window.combatSeed=seed176=176
 for(let f=1;f<=n;f++){
  clock+=1000/30
  d.frame(1,1/30)
  states.push(d.MOBS.map((m,i)=>{
   const c=m.cb||{}
   if(c.st==='strike'&&prev[i]!==c.st)hits.push([f,i,m.sp,c.mv])
   prev[i]=c.st
   return [m.X,m.Y,m.y,m.head,m.st,c.st,c.mv,c.t]
  }))
  let h=2166136261
  for(let i=0;i<bones.length;i++)bones[i].matrixWorld.toArray(buf,i*16)
  for(let i=0;i<bits.length;i++)h=Math.imul(h^bits[i],16777619)
  pose.push(h)
 }
 delete performance.now
 return JSON.stringify({states,hits,pose,count:bones.length,seed:combatSeed})
}"""


def run(p, url, out):
    files = scripts()
    for src in files:
        p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type="application/javascript"))
    p.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    p.route("**/map/index.html*", lambda r: r.fulfill(body=source(), content_type="text/html; charset=utf-8"))
    p.add_init_script(INIT)
    p.on("pageerror", lambda e: print("ERROR", str(e)[:260]))
    p.goto(url, wait_until="domcontentloaded", timeout=200000)
    p.wait_for_function(READY, polling=100, timeout=280000)
    p.evaluate("__dbg.setTide('mid',true)")
    for site in SITES[2:4]:
        name = site[0]
        print(name, p.evaluate(SETUP, site))
        replay = REPLAY.replace("seed:combatSeed", "seed:seed176") if os.getenv("GLOBAL_RNG") else REPLAY
        raw = p.evaluate(replay, [name, 600])
        result = json.loads(raw)
        print(name, hashlib.sha256(raw.encode()).hexdigest(), result["count"], result["hits"], result["seed"])
        assert result["count"] and any(row[2] == name for row in result["hits"])
        (out / (name + ".json")).write_text(raw)
        if reference := os.getenv("FRAME_BASELINE"):
            assert (Path(reference) / (name + ".json")).read_text() == raw, name + " 軌跡、出手或姿勢不一致"


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(exist_ok=True, parents=True)
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), partial(Local, directory=str(BASE))) as s,
        sync_playwright() as pw,
    ):
        threading.Thread(target=s.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which("chromium"), **software_gl())
        p = b.new_page(viewport={"width": 640, "height": 360})
        run(p, f"http://127.0.0.1:{s.server_port}/map/index.html?go&mp=0&q=low", out)
        b.close()
