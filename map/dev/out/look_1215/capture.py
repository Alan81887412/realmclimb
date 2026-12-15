"""T27 低畫質同鏡位重拍與計時，從儲存庫根目錄執行。"""
import base64
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

sys.path.insert(0, "map/dev/test/visual")
from sweep import ROOT, Local, scripts, INIT

OUT = Path(__file__).resolve().parent

# 取自 sweep.py，配合 main 新增的 fogCull 呼叫。
def instrument():
    html = (ROOT / "map/index.html").read_text()
    for old, new in [
        ("function toPhong(root,n){", "function toPhong(root,n){root.userData.asset=n;"),
        ("FOOT.push({X:o.X", "FOOT.push({asset:tpl.userData.asset,X:o.X"),
        ("function instM(tpl,list){", "function instM(tpl,list){(window.batches??=[]).push({tpl,list});"),
        ("NPCMIX.push(m);", "m.key=n;m.label=t;NPCMIX.push(m);"),
        ("camera.updateMatrixWorld();fogCull(dt);OCC.value", "camera.updateMatrixWorld();fogCull(dt);wallLOD(true);OCC.value"),
        ("BRM.push({segs,ims,last:null})", 'BRM.push({key:"DK1",segs,ims,last:null})'),
        (
            "L.forEach(([x,y,t],i)=>im.setMatrixAt",
            "im.userData.pile=1;L.forEach(([x,y,t],i)=>im.setMatrixAt",
        ),
        (
            "window.__v6={",
            """window.routeData={NPCS,PH,DKSEG,BRM,MAIN,MAINN,SIG,LAMPS,TSEG,E,
        spawn:[P.X,P.Y],reset:()=>{camEff=cam.dist},warm:()=>updLazy(1),wall:()=>wallLOD(true)};
        window.__v6={""",
        ),
    ]:
        if html.count(old) != 1:
            raise RuntimeError("地圖接點已變更 " + old)
        html = html.replace(old, new)
    return html


def capture():
    files = scripts()
    for path in files.values():
        if not path.is_file():
            raise FileNotFoundError(f"缺少 three r128 檔案 {path}")
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        options = {}
        args = ["--enable-unsafe-swiftshader"]
        if os.getenv("AUDIT_MESA"):
            options["env"] = dict(os.environ, EGL_PLATFORM="surfaceless", LIBGL_ALWAYS_SOFTWARE="1")
            args = [
                "--use-gl=angle",
                "--use-angle=gl-egl",
                "--ignore-gpu-blocklist",
                "--disable-software-rasterizer",
                "--enable-gpu",
            ]
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or which("chromium"), args=args+["--enable-webgl-developer-extensions","--enable-webgl-draft-extensions"], **options)
        page = browser.new_page(viewport={"width": 960, "height": 540})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda msg: errors.append(msg.text[:240]) if msg.type == "error" else None)
        for src in files:
            page.route(
                src,
                lambda route: route.fulfill(
                    path=files[route.request.url], content_type="application/javascript"
                ),
            )
        page.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
        page.route(
            "**/map/index.html?*",
            lambda r: r.fulfill(body=instrument(), content_type="text/html; charset=utf-8"),
        )
        page.goto(
            f"http://127.0.0.1:{server.server_port}/map/index.html?go&q=low",
            wait_until="domcontentloaded",
            timeout=120000,
        )
        page.wait_for_function(
            """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
          return d.heroActs?.Idle && d.MOBS.some(m=>m.sp==='ibex')}""",
            polling=200,
            timeout=180000,
        )
        page.wait_for_timeout(3500)
        page.wait_for_function(
            '()=>__v6.NPCMIX.length===routeData.NPCS.length && __act1 && __v6.FOOT.some(f=>f.asset==="ST1")',
            timeout=60000,
        )
        data = page.evaluate(INIT)
        print(data['device'],flush=True)
        page.evaluate("""async()=>{
            const d=__dbg,r=d.renderer,g=r.getContext()
            const ext=g.getExtension('EXT_disjoint_timer_query_webgl2')
            window.L=(await import('/map/dev/render/look.mjs')).createLook(THREE,r,d.scene)
            window.take=async ([mode,n])=>{
              const c=d.camera,scene=d.scene
              L.set(mode)
              const z=new Uint8Array(4)
              const sync=()=>g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,z)
              const render=()=>{r.info.reset();r.render(scene,c)}
              r.info.autoReset=false
              render();sync()
              const snap=r.domElement.toDataURL('image/png').split(',')[1]
              const costs=[]
              for(let i=0;i<n;i++){
                const q=ext?g.createQuery():null
                if(q)g.beginQuery(ext.TIME_ELAPSED_EXT,q)
                const start=performance.now()
                render()
                const cpu=performance.now()-start
                if(q)g.endQuery(ext.TIME_ELAPSED_EXT)
                sync()
                const total=performance.now()-start
                let gpu=null
                if(q){
                  for(let j=0;j<200&&!g.getQueryParameter(q,g.QUERY_RESULT_AVAILABLE);j++)await new Promise(res=>setTimeout(res,5))
                  if(g.getQueryParameter(q,g.QUERY_RESULT_AVAILABLE)&&!g.getParameter(ext.GPU_DISJOINT_EXT))gpu=g.getQueryParameter(q,g.QUERY_RESULT)/1e6
                  g.deleteQuery(q)
                }
                costs.push([cpu,gpu,total])
              }
              const count={...r.info.render}
              r.info.autoReset=true
              return {snap,costs,count,error:g.getError(),lost:g.isContextLost()}
            }
        }""")
        results = {}
        for i,j in [(0,2),(2,7),(3,6),(4,1),(6,3),(7,0)]:
            site=data["sites"][i]
            actual=page.evaluate("i=>sweep.move(i)",i)
            page.wait_for_function("()=>Object.values(__v6.LAZY).every(x=>x.st!==1)",polling=200,timeout=120000)
            page.evaluate("j=>{const d=__dbg;d.cam.yaw=d.P.head=j*Math.PI/4;routeData.reset();d.frame(1,0);routeData.warm()}",j)
            page.wait_for_function("()=>Object.values(__v6.LAZY).every(x=>x.st!==1)&&__gate().LN===0",polling=200,timeout=120000)
            page.evaluate("()=>{routeData.reset();__dbg.frame(1,0)}")
            page.evaluate("()=>take(['A',0]).then(()=>true)")
            for num,mode in enumerate("ABCDA"):
                name=str(i)+(mode if num<4 else "back")
                row=page.evaluate("take",[mode,5 if num<4 else 0])
                if errors or row['lost'] or row['error']:
                    raise RuntimeError([name,errors[:5],row['error']])
                raw=base64.b64decode(row.pop("snap"))
                row.update(site=site['name'],actual=actual,yaw=j*45,device=data['device'])
                if num<4:
                    (OUT/(name+".png")).write_bytes(raw)
                else:
                    from io import BytesIO
                    a=np.asarray(Image.open(OUT/(str(i)+"A.png")).convert('RGB'),np.int16)
                    b=np.asarray(Image.open(BytesIO(raw)).convert('RGB'),np.int16)
                    row['backMAE']=float(np.abs(a-b).mean())
                results[name]=row
                print(name,row["count"],flush=True)
                (OUT/"stats.json").write_text(json.dumps(results,indent=2,ensure_ascii=False))
        page.evaluate("()=>L.dispose()")
        browser.close()
        server.shutdown()


def mosaic():
    fontfile="/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
    def font(size):
        return ImageFont.truetype(fontfile,size,index=3)
    sheet=Image.new("RGB",(2124,2184),"#131e27")
    pen=ImageDraw.Draw(sheet)
    def label(x,y,t,n,ink="#f3f5f6"):
        pen.text((x,y),t,font=font(n),fill=ink,anchor="lm")
    label(26,47,"登界   /   第一幕光影試看",37)
    label(1600,48,"REALMCLIMB      ·      T27      /      LOW      ·      960 × 540",19,"#b3c5cc")
    pen.line((26,87,2098,87),"#3c515f",2)
    for j,title in enumerate(["原版","sRGB  ＋  ACES Filmic","B  ＋  柔和陰影","C  ＋  冷暖調色與微暗角"]):
        x=26+520*j
        pen.rounded_rectangle((x,108,x+48,156),radius=8,fill="#ffcd80")
        pen.text((x+24,131),"ABCD"[j],fill="#172333",font=font(26),anchor="mm")
        label(x+64,131,title,26)
    for k,(i,place) in enumerate(zip("023467",["出生點","營火廣場","東市","碼頭","城外原野","薩洛坡"])):
        y=176+k*335
        label(26,y+19,f"0{k+1}",19,"#ffcd80")
        label(72,y+19,place,21)
        for j,m in enumerate("ABCD"):
            pic=Image.open(OUT/(i+m+".png"))
            assert pic.size==(960,540)
            sheet.paste(pic.convert("RGB").resize((512,288),Image.Resampling.LANCZOS),(26+520*j,y+44))
    sheet.save("map/dev/docs/img/look_1215.webp",quality=94,method=6)


if __name__=="__main__":
    capture()
    mosaic()
