"""PC 天氣增量。THREE 指向 three@0.128.0，AUDIT_MESA=1 用 llvmpipe，WX_NATIVE=1 用本機顯卡。"""
import json
import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from quality import ROOT, Local, scripts, software_gl, sync_playwright

# 同步讀最後一個像素，包含繪製及等待，不能當成 GPU 計時器的數據。
PROBE = """async samples=>{
const {createWeatherFX,levels}=await import('/map/dev/render/weather_fx.mjs')
const T=THREE,r=new T.WebGLRenderer({antialias:false}),s=new T.Scene()
r.setSize(1920,1080)
const c=new T.PerspectiveCamera(55,16/9,.2,300)
c.position.set(0,2.8,0);c.rotation.x=-.19
const gl=r.getContext(),pixel=new Uint8Array(4),ext=gl.getExtension('WEBGL_debug_renderer_info')
const device=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
const fx=createWeatherFX(T,s),drops=s.getObjectByName('鏡頭雨絲')
const ground=new T.Mesh(new T.PlaneGeometry(160,160),new T.MeshLambertMaterial({color:0x938571}))
ground.rotation.x=-Math.PI/2
s.add(ground,new T.AmbientLight(0xffffff))
fx.ground(ground.material)
const deck={x:600,y:558,hl:7,hw:2,c:1,s:0,ta:1,tb:2}
fx.setup(new Map(),[deck])
if(!fx.ready||fx.shelter(600,558,0)!==1||fx.shelter(600,558,1.5)!==0)throw Error('橋面遮雨')
const w={rain:1,wet:1,wind:{x:.8,y:.6,strength:.75,gust:.7},lightning:{id:0},flash:0}
const result={device,samples,rows:[]}
function draw(on){
 w.rain=w.wet=on
 const t=performance.now()
 fx.update(1/60,c,null,w)
 r.render(s,c)
 gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
 if(r.info.render.calls!==1+on||gl.getError())throw Error('繪製錯誤 '+r.info.render.calls)
 return performance.now()-t
}
const stats=a=>{a.sort((a,b)=>a-b);return [.5,.95,.99].map(p=>+a[Math.ceil(a.length*p)-1].toFixed(3))}
for(const q of Object.keys(levels)){
 fx.setQuality(q)
 w.rain=w.wet=1
 for(let i=0;i<150;i++)fx.update(.016,c,null,w)
 if(!drops.visible||drops.geometry.instanceCount!==levels[q][0])throw Error('雨絲 '+q)
 const cpu=[]
 for(let j=0;j<50;j++){
   const t=performance.now()
   for(let i=0;i<1000;i++)fx.update(.016,c,null,w)
   cpu.push((performance.now()-t)/1000)
 }
 draw(0);draw(1)
 const a=[],b=[],delta=[]
 for(let i=0;i<samples;i++){
  if(i%2){a.push(draw(0));b.push(draw(1))}else{b.push(draw(1));a.push(draw(0))}
  delta.push(b[i]-a[i])
 }
 result.rows.push({q,cpu:stats(cpu),dry:stats(a),storm:stats(b),delta:stats(delta),over33:b.filter(t=>t>33).length})
}
w.flash=1;w.lightning={id:1,x:600,y:570,h:0};fx.update(.03,c,null,w)
r.render(s,c)
if(r.info.render.calls!==3||gl.getError())throw Error('閃電')
r.dispose()
return result
}"""


def main():
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        native = os.getenv('WX_NATIVE') == '1'
        options = {'headless': False} if native else software_gl()
        browser = pw.chromium.launch(executable_path=which('chromium') or None, **options)
        page = browser.new_page()
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.route('**/probe.html', lambda r: r.fulfill(body='<body></body>', content_type='text/html'))
        page.goto(f'http://127.0.0.1:{server.server_port}/probe.html')
        page.add_script_tag(path=next(iter(scripts().values())))
        result = page.evaluate(PROBE, int(os.getenv('WX_SAMPLES', '100')))
        print(json.dumps(result, indent=2))
        assert not errors, errors
        if native:
            assert not any(k in result['device'].lower() for k in ['swiftshader', 'llvmpipe', 'basic render'])
        browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
