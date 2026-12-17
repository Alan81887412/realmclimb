"""T176 實景 CPU 分項。沿用 quality.py 相依環境，輸出目錄與要跑的檔位由命令列指定。"""

import json
import os
import statistics
import sys
import threading
from pathlib import Path

from quality import (
    READY,
    ROOT,
    Local,
    ThreadingHTTPServer,
    partial,
    scripts,
    software_gl,
    sync_playwright,
    which,
)

SITES = [
    ("town", 560, 236, 210),
    ("field", 398, 229, -128),
    ("wolf", 407, 239, -42),
    ("lynx", 585, 357, 0),
    ("river", 635, 224, 70),
]
BASE = Path(os.getenv("GAME_ROOT", ROOT))
INIT = """localStorage.rc_name='量測';window.seed176=137
Math.random=()=>((seed176=Math.imul(seed176,1664525)+1013904223>>>0)/4294967296)
Date.now=()=>1800000180000
window.mark176=name=>console.timeStamp(name)
"""
# 測試伺服器插入邊界，不改正式路徑。標記可巢狀，子區段從父項扣掉。
groups = {
    "step": "step",
    "stepMobs": "stepMobs",
    "navTick": "nav",
    "navMove": "nav",
    "navFollow": "nav",
    "mobSep": "mobSep",
    "cbUpdate": "cbUpdate",
    "stepSfx": "audio",
    "stepHud": "HUD",
    "stepSkBar": "HUD",
    "updLabels": "labels",
    "drawMinimap": "minimap",
    "updTrees": "trees",
    "updCover": "cover",
    "updGrass": "grass",
    "updateGround": "ground",
    "updateScenery": "scenery",
    "fogCull": "fog",
    "stepWalkers": "walkers",
    "questTick": "quest",
    "updLazy": "lazy",
}


def wrap(src, fn, key):
    marker = "function " + fn + "("
    assert marker in src, fn
    return src.replace(
        marker,
        f"""function {fn}(){{mark176('+{key}');try{{return orig176_{fn}.apply(this,arguments)}}finally{{mark176('-{key}')}}}}
function orig176_{fn}(""",
        1,
    )


def html():
    src = (BASE / "map/index.html").read_text()
    for fn, key in groups.items():
        src = wrap(src, fn, key)
    src = src.replace(
        "if(art)art.update();detail?.update(camera,QN);",
        """mark176('+look');if(art)art.update();mark176('-look');mark176('+detail');detail?.update(camera,QN);mark176('-detail');""",
    )
    return src.replace(
        "window.__ok=true;",
        """window.setup176=()=>{
 function track(obj,name,label){
  const f=obj[name];obj[name]=function(){mark176('+'+label);try{return f.apply(this,arguments)}finally{mark176('-'+label)}}
 }
 track(scene,'updateMatrixWorld','matrix')
 track(renderer.shadowMap,'render','shadow')
 track(renderer,'render','render')
 window.hero176=()=>[CB.hp,CB.dead,RCA?.ready,ACX?.state,heroRoot.userData.cloak?.fit!=null]
 }
 window.__ok=true;""",
    )


SETUP = """([k,x,y,yaw])=>{
 const d=__dbg;window.site176=k
 d.teleport(x,y);d.cam.yaw=d.P.head=yaw*Math.PI/180;d.cam.pitch=.19;seed176=176
 const cb=d.CB;cb.hp=100;cb.dead=false;cb.iframe=1000
 __demo.lynx(false)
 if(k==='wolf'||k==='lynx'){
  cb.mode=true
  if(k==='lynx')__demo.lynx(true)
  d.cbSpawnWolves(k==='wolf'?3:1,k)
  const list=d.MOBS.filter(m=>m.sp===k).slice(0,k==='wolf'?3:1)
  for(let i=0;i<list.length;i++){
   const m=list[i],a=yaw*Math.PI/180+(i-1)*1.4
   m.X=m.hx=x+3.1*Math.sin(a);m.Y=m.hy=y+3.1*Math.cos(a)
   m.y=d.walkTop(m.X,m.Y,999);m.head=a+Math.PI;m.v1=0
   Object.assign(m.cb,{agg:true,st:'roam',cd:.1+i*.25,immune:0,introT:0,returning:false,t:0})
  }
  cb.target=list[0]
 }else{cb.target=null;cb.mode=false}
 return [d.quality,d.P.X,d.P.Y,d.MOBS.length,d.MOBS.filter(m=>!m.hide&&Math.hypot(m.X-x,m.Y-y)<35).length]
}"""
# 真實 WebGL 主畫面、陰影與讀回。每次 rAF 只推進一格。
RUN = """async n=>{
 const d=__dbg,r=d.renderer,gl=r.getContext(),px=new Uint8Array(4),out=[]
 const mobs=d.MOBS.filter(m=>m.sp===site176).slice(0,site176==='wolf'?3:1)
 for(let i=0;i<n;i++){
  await new Promise(requestAnimationFrame)
  mark176('+frame')
  const start=performance.now()
  d.frame(1,1/20)
  const js=performance.now()-start
  mark176('-frame')
  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
  const wall=performance.now()-start
  out.push([wall,js,r.info.render.calls,r.info.render.triangles,mobs.map(m=>[m.X,m.Y,m.cb.st,m.cb.mv,m.cb.t])])
 }
 if(gl.getError())throw Error('WebGL')
 return out
}"""


def script_route(body):
    return lambda r: r.fulfill(body=body, content_type="application/javascript")


def connect(p, url):
    files = scripts()
    for src in files:
        p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type="application/javascript"))
    p.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    p.route("**/map/index.html*", lambda r: r.fulfill(body=html(), content_type="text/html; charset=utf-8"))
    for file, fn, label in [
        ("audio", "tick", "audioTick"),
        ("cloak_wear", "render", "cloak"),
        ("vital_orb", "draw", "orb"),
    ]:
        body = wrap((BASE / f"map/dev/game/{file}.mjs").read_text(), fn, label)
        if file == "vital_orb":
            body = wrap(body, "drawStamina", "stamina")
        p.route(
            "**/" + file + ".mjs*",
            script_route(body),
        )
    p.add_init_script(INIT)
    p.on("pageerror", lambda e: print("ERROR", str(e)[:260]))
    p.on("console", lambda m: print("SHADER", m.text[:200]) if "Shader Error" in m.text else None)
    p.goto(url, wait_until="domcontentloaded", timeout=200000)
    p.wait_for_function(READY, polling=100, timeout=280000)
    p.evaluate("""()=>{setup176();const d=__dbg;d.setTide('mid',true)
 const i=__inv.INV;i.gain(600,[['pelt_wolf',4],['pelt_deer',2]])
 if(!i.makeCloak('cloak_wolf'))throw Error('披肩')
 }""")
    p.wait_for_function("()=>!!__dbg.heroRoot?.userData.cloak?.fit", timeout=80000)
    print("loaded", p.evaluate("hero176()"))


def collect(p, c, n):
    events = []
    done = []
    c.on("Tracing.dataCollected", lambda e: events.extend(e["value"]))
    c.on("Tracing.tracingComplete", lambda e: done.append(True))
    c.send("Tracing.start", {"categories": "devtools.timeline,v8", "transferMode": "ReportEvents"})
    a = c.send("Runtime.getHeapUsage")
    frames = p.evaluate(RUN, n)
    b = c.send("Runtime.getHeapUsage")
    c.send("Tracing.end")
    while not done:
        p.wait_for_timeout(50)
    keep = [x for x in events if x["name"] in ("TimeStamp", "MinorGC", "MajorGC")]
    c.detach()
    return {"frames": frames, "events": keep, "heap": [a, b]}


def run(p, server, q, out, n):
    connect(p, f"http://127.0.0.1:{server.server_port}/map/index.html?go&mp=0&q={q}")
    for site in SITES:
        name = site[0]
        print("start", site, p.evaluate(SETUP, site))
        warm = p.evaluate(RUN, 3)
        p.wait_for_function(READY, timeout=120000)
        print("warm", [round(t[0]) for t in warm], p.evaluate("hero176()"))
        result = collect(p, p.context.new_cdp_session(p), n)
        result["status"] = p.evaluate("hero176()")
        assert result["status"][1:] == [False, True, "running", True], result["status"]
        assert p.evaluate("__dbg.quality") == q
        assert all(row[2] and row[3] for row in result["frames"])
        (out / f"{q}-{name}.json").write_text(json.dumps(result))
        print(
            q,
            name,
            "ms",
            round(statistics.mean(t[0] for t in result["frames"])),
            len(result["events"]),
            result["frames"][-1],
            flush=True,
        )


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(exist_ok=True, parents=True)
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), partial(Local, directory=str(BASE))) as s,
        sync_playwright() as pw,
    ):
        threading.Thread(target=s.serve_forever, daemon=True).start()
        cfg = software_gl()
        cfg["args"] += ["--autoplay-policy=no-user-gesture-required", "--enable-precise-memory-info"]
        b = pw.chromium.launch(executable_path=which("chromium"), **cfg)
        for q in sys.argv[2:] or ["high", "mid", "low"]:
            p = b.new_page(viewport={"width": 640, "height": 360})
            run(p, s, q, out, int(os.getenv("N", "20")))
            p.close()
        b.close()
