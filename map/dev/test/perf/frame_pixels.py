"""同一格交替走訪原樹與分組後的場景，逐位元比對主畫面及統計送繪數。"""

import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which

from frame_cpu import BASE, READY, SETUP, SITES, Local, connect, software_gl
from playwright.sync_api import sync_playwright

CHECK = """()=>{
 const d=__dbg,s=d.scene,r=d.renderer,g=r.getContext()
 // 頭目另驗出招格。推進姿勢後以正常 WebGL 連畫，這裡不採計幀時間。
 if(site176==='lynx'){
  const draw=r.render, boss=d.MOBS.find(m=>m.sp==='lynx')
  try{
   r.render=()=>s.updateMatrixWorld(true)
   for(let i=0;i<120&&boss.cb.st!=='strike';i++)d.frame(1,1/30)
   if(boss.cb.st!=='strike')throw Error('頭目沒有出手')
  }finally{r.render=draw}
 }
 d.frame(1,1/30)
 const roots=s.children, blocks=new Set(), bare=[], lods=[]
 s.traverse(o=>{
  if(o.isBone&&!o.visible)bare.push(o)
  if(o.isLOD){blocks.add(o.parent.parent);lods.push([o,o.updateMatrixWorld])}
 })
 if(!lods.length||!bare.length||blocks.has(s))throw Error('場景未就緒')
 const flat=roots.flatMap(o=>blocks.has(o)?o.children:[o])
 const w=g.drawingBufferWidth,h=g.drawingBufferHeight
 function draw(){
  r.render(s,d.camera)
  const pixels=new Uint8Array(4*w*h)
  g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,pixels)
  if(g.getError())throw Error('讀取失敗')
  return [pixels,r.info.render.calls,r.info.render.triangles]
 }
 const [a,c,t]=draw()
 try{
  s.children=flat
  for(const b of bare)b.visible=true
  for(const [o] of lods)delete o.updateMatrixWorld
  const [b,c2,t2]=draw()
  let n=0
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])n++
  if(n||c!==c2||t!==t2||!t)throw Error([n,c,c2,t,t2])
  return [d.quality,lods.length,blocks.size,bare.length,w,h,c,t,n]
 }finally{
  s.children=roots
  for(const b of bare)b.visible=false
  for(const [o,fn] of lods)o.updateMatrixWorld=fn
 }
}"""
if __name__ == "__main__":
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), partial(Local, directory=str(BASE))) as s,
        sync_playwright() as pw,
    ):
        threading.Thread(target=s.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which("chromium"), **software_gl())
        p = b.new_page(viewport={"width": 640, "height": 360})
        connect(p, f"http://127.0.0.1:{s.server_port}/map/index.html?go&mp=0&q=high")
        for i, site in enumerate(SITES + [SITES[0], SITES[-1], SITES[0]]):
            if i >= 5:
                q = ("low", "mid", "high")[i - 5]
                p.evaluate("q=>document.querySelector('#qSel [data-q='+q+']').click()", q)
            p.evaluate(SETUP, site)
            p.wait_for_function(READY, timeout=180000)
            print(site[0], p.evaluate(CHECK))
        b.close()
