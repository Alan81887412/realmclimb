"""T105，從 map 執行 python3 -B dev/test/perf/stream.py /tmp/run high auto。
同 loading.py。只在本機回應加時間戳，不改工作樹。輸出每種畫質兩份 JSON，0 為冷啟動與走測，1 為同環境熱啟動。

T113 連打走測，需同 smoke.py 的 THREE 與假中繼用的 WS_PATH。
python3 -B dev/test/perf/stream.py /tmp/route high --bot-port 18877
python3 -B dev/test/perf/stalls.py /tmp/routehigh0.json
--bot-port 自動啟用 --input，記錄同名 .cpu 呼叫堆疊，僅跑冷啟動。
預設走測略過實繪，--draw-every 1100 可另測軟體繪製與同步讀回。

"""

import io
import json
import re
import threading
import subprocess
import time
from contextlib import contextmanager
from argparse import ArgumentParser
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from loading import ROOT, Broadband, scripts, sync_playwright


def summarize(data):
    from math import ceil
    from statistics import median

    t = data["ts"]
    start = t.get("walk", data["now"])
    for label, end in (("可操作", t["ready"]), ("開始走測", start)):
        size = sum(b for _, _, e, b, _ in data["req"] if e <= end)
        print(label, round(end / 1000, 2), "s", round(size / 1e6, 2), "MB")
    if "walk" not in t:
        return
    seen, busy, latency = set(), {}, []
    peak = repeats = 0
    for name, add, ms in data["events"]:
        if not name.startswith("lazy/"):
            continue
        if add:
            busy[name] = ms
            if ms >= start:
                peak = max(peak, len(busy))
                repeats += int(name in seen)
            seen.add(name)
        else:
            begin = busy.pop(name)
            if begin >= start:
                latency.append(ms - begin)
    if not latency:
        raise RuntimeError("未記錄近模，請檢查時間戳插入點")
    print("近模件數、含進場重載、同時在途峰值", len(latency), repeats, peak)
    print(
        "近模中位與 P95（ms）",
        round(median(latency)),
        round(sorted(latency)[ceil(len(latency) * 0.95) - 1]),
    )
    net = sorted(
        (ms, step)
        for url, a, b, _, _ in data["req"]
        if a >= start and url.startswith("/map/m/")
        for ms, step in [(a, 1), (b, -1)]
    )
    count = top = 0
    for _, step in net:
        count += step
        top = max(count, top)
    tasks = [ms for a, ms in data["longs"] if start <= a < t["end"] and ms > 50]
    print(
        "走測模型 HTTP 件數與峰值",
        len(net) // 2,
        top,
        "長任務數、總與最長 ms",
        len(tasks),
        sum(tasks),
        max(tasks, default=0),
    )
    if "keys" in t:
        pauses = [(round(a), ms) for a, ms in data["longs"] if t["ready"] <= a < t["end"] and ms > 100]
        print("可操作起超過 100 ms", len(pauses), "起點與耗時", pauses)
        if not t["cast"] or not t["opens"]:
            raise RuntimeError("沒有成功施放技能或開啟技能窗")
    print("近距仍未到齊", {name for row in data["route"] for name in row[3:]})


planner = (Path(__file__).resolve().parents[1] / "audit/walk.js").read_text()
planner = planner[planner.index("  const dist =") : planner.index("  const trace =")]
# 沿用 T28 的 A*。實際按 W 與 Shift，經由遊戲每格的移動與碰撞走到目標。
# 停用連續繪製，避免軟體光柵化主導長任務。高模切換、網路、解碼與物件安裝照常。
walk = (
    """async single => {
 const d=__dbg,{P,cam,renderer,walkTop,waterAt,blocked}=d,deck=0
 renderer.render=()=>{};renderer.initTexture=()=>{}
 window.track=[]
 """
    + planner
    + """
 const key=(code,on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
 d.frame(12)
 ts.walk=performance.now()
 for(const [X,Y,R] of [[551,244,4],[581,233,5],[486,244,4],[419,250,4],[487,244,4],[576,244,4],[626,231,3],[646,236,2]]){
  avoid=[]
  key('KeyW',true)
  key('ShiftLeft',true)
  for(let i=0;i<6&&dist(X,Y)>R+.45;i++){
   const path=plan(['路線',X,Y,R]),hist=[]
   while(path.length&&hist.length<1150&&dist(X,Y)>R+.45){
    const [x,y]=path[0]
    if(dist(x,y)<.52){path.shift();continue}
    cam.yaw=Math.atan2(x-P.X,y-P.Y)
    const begin=performance.now()
    d.frame(1,1/30)
    if(hist.length%2===0){
     const missing=Object.values(__v6.LAZY).filter(z=>z.st!==2&&!(z.landmark&&d.quality==="high"&&d.houseModels.get(z.n))&&z.slots.some(sl=>Math.hypot(sl.X-P.X,sl.Y-P.Y)<d.nearDist(sl.d)))
     track.push([performance.now(),P.X,P.Y,...missing.map(z=>z.n)])
    }
    if(single||hist.length%2===0)await new Promise(ok=>setTimeout(ok,single?Math.max(0,1000/30-performance.now()+begin):55))
    hist.push([P.X,P.Y])
    if(hist.length>23&&dist(...hist[hist.length-24])<.45){avoid.push([x,y]);key('AltLeft',true);key('AltLeft',false);break}
   }
  }
  key('KeyW',false)
  key('ShiftLeft',false)
  if(dist(X,Y)>R+1)throw Error('未走到 '+X+','+Y+'，停在 '+P.X+','+P.Y)
  cam.yaw=Math.atan2(X-P.X,Y-P.Y)
  if(single){
   for(let n=0;n<10;n++){
    await new Promise(ok=>setTimeout(ok,32))
    d.frame(1,1/30)
   }
  }else d.frame(10)
 }
 ts.end=performance.now()
}"""
)
args = ArgumentParser(description=__doc__)
args.add_argument("prefix")
args.add_argument("quality", nargs="*")
args.add_argument(
    "--paired", action="store_true", help="兩步合併執行，重現第一輪壓力測試"
)
args.add_argument("--cold-only", action="store_true", help="只測冷啟動與走測")
args.add_argument("--profile", action="store_true", help="記錄主執行緒同步區間")
args.add_argument(
    "--draw-every", type=int, default=0, help="歸因時每 N 步實繪並讀回一個像素"
)
args.add_argument("--input", action="store_true", help="從可操作起連打技能與移動，涵蓋背景載入")
args.add_argument("--bot-port", type=int, help="開本機假雲端與中繼，加入每秒更新十次的 bot，需 WS_PATH")
options = args.parse_args()
if options.bot_port:
    options.input = True
if options.input:
    options.cold_only = options.profile = True
    walk = walk.replace("d.frame(12)", "let presses=0;ts.keys=0;ts.cast=0;ts.opens=0").replace(
        "const begin=performance.now()", """
    const begin=performance.now()
    if(presses++%8===0){
     key('KeyW',false);key('KeyW',true)
     const prev=d.CB.cast
     key('Digit1',true);key('Digit1',false);ts.keys++
     if(d.CB.cast&&prev!==d.CB.cast)ts.cast++
    }
    if(presses%120===1){key('KeyK',true);key('KeyK',false);if(!skWin.hidden)ts.opens++;key('Escape',true);key('Escape',false)}
    """
    ).replace("ts.end=performance.now()", "ts.inputs=presses;ts.end=performance.now()")
if options.draw_every < 0 or (options.draw_every and not options.profile):
    args.error("--draw-every 必須是非負數，實繪需搭配 --profile")
mode = options.prefix
files = {"/" + f.name: f for f in scripts().values()}


@contextmanager
def relay(port):
    if not port:
        yield "mp=0"
        return
    mp = Path(__file__).resolve().parents[1] / "mp"
    url = f"ws://127.0.0.1:{port}/room/realmclimb-08"
    with subprocess.Popen(["node", mp / "fake_server.mjs", str(port)]) as server:
        try:
            time.sleep(0.5)
            if server.poll() is not None:
                raise RuntimeError("假中繼啟動失敗")
            with subprocess.Popen(["node", mp / "bot.mjs", url, "同行者", ""],
                                  stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, text=True) as bot:
                stop = threading.Event()

                def send():
                    i = 0
                    while not stop.wait(0.1) and bot.poll() is None:
                        i = (i + 1) % 10
                        print(json.dumps({"s":[565+i/10,240,0,0,"Idle",0,1,0,0]}),file=bot.stdin,flush=True)

                writer = threading.Thread(target=send, daemon=True)
                writer.start()
                try:
                    yield f"mp=1&relay={url}&sbfake=http://127.0.0.1:{port}&nopos"
                    if bot.poll() is not None:
                        raise RuntimeError("bot 已離線")
                finally:
                    stop.set()
                    writer.join()
                    bot.terminate()
        finally:
            server.terminate()


class Server(Broadband):
    def log_error(self, *args):
        print("HTTP", self.path[:120], args)

    def end_headers(self):
        self.send_header("Cache-Control", "public,max-age=600")
        super().end_headers()

    def send_head(self):
        if self.path.startswith("/test/fake-supabase/client.js"):
            self.path = "/map/dev/test/mp/fake_client.js"
        if options.bot_port and self.path.startswith("/map/mp/mp.js"):
            data = (ROOT / "map/mp/mp.js").read_text().replace(
                "window.__mpTick = tick;", "window.__mpTick = timed('mp',tick);"
            ).replace("collect: collectLS,", "collect: timed('cloud',collectLS),").encode()
            mime = "application/javascript"
        elif self.path.startswith("/map/index.html"):
            data = html.encode()
            mime = "text/html;charset=utf-8"
        else:
            return super().send_head()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        return io.BytesIO(data)

    def translate_path(self, path):
        return str(files[path]) if path in files else super().translate_path(path)

    def handle(self):
        try:
            super().handle()
        except (ConnectionError, BrokenPipeError):
            pass


html = (ROOT / "map/index.html").read_text()
for u, f in scripts().items():
    html = html.replace(u, "/" + f.name)
html = re.sub("<link [^>]*fonts.googleapis.com[^>]*>", "", html)
html = html.replace("L[(Math.random()*L.length)|0]", "L[0]").replace(
    "1+Math.floor(Math.random()*9)", "1"
)
html = (
    html.replace(
        "const msg=(t,pct)=>{", "const msg=(t,pct)=>{stage.push([t,performance.now()]);"
    )
    .replace(
        "LN++;LFLY.add(lab);",
        "LN++;events.push([lab,1,performance.now()]);LFLY.add(lab);",
    )
    .replace(
        "LN--;LFLY.delete(lab);",
        "events.push([lab,0,performance.now()]);LN--;LFLY.delete(lab);",
    )
    .replace("z.st=1;", 'z.st=1;events.push(["lazy/"+z.n,1,performance.now()]);')
    .replace("z.st=2;", 'z.st=2;events.push(["lazy/"+z.n,0,performance.now()]);')
)
html = html.replace("window.__dbg={", "window.__dbg={nearDist,houseModels,")
if options.profile:
    if options.input:
        walk = walk.replace(
            "avoid=[]", "console.log('route',X,Y,performance.now(),P.X,P.Y);avoid=[]"
        ).replace("const path=plan(", "const path=timed('plan',plan)(")
    probe = Path(__file__).with_name("stalls.js").read_text()
    walk = walk.replace(
        " renderer.render=()=>{};renderer.initTexture=()=>{}",
        f" sampleGL(renderer,{options.draw_every})",
    )
    html = html.replace(
        "window.__dbg={",
        """
    updGrass=timed('grass',updGrass);updCover=timed('cover',updCover);
    updTrees=timed('tree',updTrees);toPhong=timed('phong',toPhong)
    stepMobs=timed('mob',stepMobs);cbUpdate=timed('combat',cbUpdate)
    if(detail)detail.update=timed('detail',detail.update)
    loader.register(parser=>{
      for(const k of ['assignFinalMaterial','loadAccessor','loadMesh','loadGeometries'])
        if(parser[k])parser[k]=timed('assembly',parser[k])
      return {name:'T106'}
    })
    wolfRigMake=timed('rig',wolfRigMake);THREE.AnimationClip.parse=timed('clip',THREE.AnimationClip.parse)
    THREE.SkeletonUtils.clone=timed('skeleton',THREE.SkeletonUtils.clone)
    mergeStatic=timed('merge',mergeStatic);stepSkBar=timed('bar',stepSkBar)
    seenSave=timed('seen',seenSave);skwRender=timed('skills',skwRender)
    fogCull=timed('fog',fogCull);frame=timed('frame',frame);updLazy=timed('lazy',updLazy)
    window.__dbg={""",
    )
    html = html.replace(
        "mdl(z.n).then(t=>{", "mdl(z.n).then(timed('assembly',t=>{"
    ).replace("}).finally(()=>{lazyBusy--", "})).finally(()=>{lazyBusy--")
    if "timed('assembly',t=>" not in html or "sampleGL(renderer" not in walk:
        raise RuntimeError("找不到近模組裝或實繪量測位置")
print("instrument", html.count('events.push(["lazy/'))
with (
    relay(options.bot_port) as multiplayer,
    ThreadingHTTPServer(("127.0.0.1", 0), partial(Server, directory=str(ROOT))) as srv,
    sync_playwright() as pw,
):
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    for q in options.quality or ["high", "auto"]:
        b = pw.chromium.launch(
            executable_path=which("chromium"),
            args=[
                "--enable-unsafe-swiftshader",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        ctx = b.new_context(viewport={"width": 1366, "height": 768})
        for i in range(1 if options.cold_only else 2):
            tag = mode + q + str(i)
            p = ctx.new_page()
            p.set_default_timeout(260000)
            p.on("pageerror", lambda e: print("ERR", str(e)[:140]))
            p.on(
                "response",
                lambda r: (
                    print("HTTP", r.status, r.url[:120]) if r.status >= 400 else None
                ),
            )
            p.on(
                "console",
                lambda m: (
                    print(m.text[:130])
                    if m.type == "error" or m.text.startswith("route ") or "解碼" in m.text or "fail" in m.text
                    else None
                ),
            )
            p.add_init_script("""performance.setResourceTimingBufferSize(15000)
   localStorage.rc_name="晨星";localStorage.rc_look=btoa(JSON.stringify({sex:'m'}));window.events=[];window.stage=[];window.longs=[];window.ts={}
   new PerformanceObserver(l=>l.getEntries().forEach(a=>longs.push([a.startTime,a.duration]))).observe({type:'longtask'})
   let t=setInterval(()=>{let now=performance.now(),d=window.__dbg
    if(!ts.title&&window.bStart&&!bStart.disabled&&bStart.onclick){ts.title=now;bStart.click()}
    if(!ts.frame&&d?.manual){d.manual(true);ts.frame=now}
    if(!ts.hero&&d?.heroActs?.Idle)ts.hero=now
    if(!ts.mask&&document.querySelector('#load.out'))ts.mask=now
    if(ts.mask&&ts.hero&&!ts.ready){ts.ready=performance.now()}
    if(d?.sceneryReady&&!ts.bg)ts.bg=now
    if(d?.creaturesReady&&!ts.mobs)ts.mobs=now
    if(ts.ready&&RC_HQ.ready&&!ts.hq)ts.hq=now
   },12)""")
            if options.profile:
                p.add_init_script(probe)
            if options.input:
                p.add_init_script("""localStorage.rc_cid='bench'
                localStorage.rc_grow=JSON.stringify({lv:1,exp:0,st:{str:5,agi:5,acc:5,int:5,luk:5,end:5},pts:0,kc:{},sk:['cleave'],orb:0})
                localStorage.rc_hotbar_bench=JSON.stringify([{t:'sk',id:'cleave'},{t:'it',id:'potion'},{t:'it',id:'qpot'},{t:'it',id:'tpscroll'}])
                for(const k of ['getItem','setItem'])Storage.prototype[k]=timed(k,Storage.prototype[k])
                """)
                cpu = ctx.new_cdp_session(p)
                cpu.send("Performance.enable")
                cpu.send("Profiler.enable")
                cpu.send("Profiler.start")
            p.goto(
                f"http://127.0.0.1:{srv.server_port}/map/index.html?q={q}&{multiplayer}",
                wait_until="domcontentloaded",
            )

            def save(p=p, tag=tag):
                out = p.evaluate(
                    """()=>({spans:window.spans,events,stage,longs,ts,now:performance.now(),q:window.__dbg?.quality,hq:window.RC_HQ,route:window.track,req:performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource')).filter(a=>a.name.startsWith(location.origin)).map(a=>[a.name.split(location.origin)[1].split('?')[0],a.startTime,a.responseEnd,a.transferSize,a.encodedBodySize])})"""
                )
                Path(tag + ".json").write_text(json.dumps(out))
                print(tag, out["ts"], out["q"], len(out["req"]), out["now"])

            p.wait_for_function("ts.ready", polling=100)
            if not options.input:
                save()
                p.wait_for_function(
                    "ts.bg&&ts.mobs&&ts.hq&&!__gate().LN&&!__gate().LQ", polling=160
                )
            save()
            if i == 0:
                try:
                    p.evaluate(walk, not options.paired)
                finally:
                    p.wait_for_timeout(1500)
                    save()
            if options.bot_port:
                status = p.evaluate("RCMP.dbg()")
                print("多人與存檔", status)
                if not status["connected"] or not status["sv"]["ready"] or not any(
                    r["cc"] and not r["err"] for r in status["remotes"]
                ):
                    raise RuntimeError("多人角色或假存檔尚未就緒")
            if options.input:
                profile = cpu.send("Profiler.stop")["profile"]
                metrics = cpu.send("Performance.getMetrics")["metrics"]
                profile["navigation"] = next(x["value"] for x in metrics if x["name"] == "NavigationStart")
                Path(tag + ".cpu").write_text(json.dumps(profile))
            summarize(json.loads(Path(tag + ".json").read_text()))
            p.close()
        b.close()
