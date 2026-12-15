"""四站與全景畫質對照。安裝 smoke.py 的相依套件後，執行 python3 map/dev/test/perf/detail.py 目錄。"""
import argparse
import json
import os
import subprocess
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from statistics import median

from audit import INIT, ROOT, Local, scripts, sync_playwright

SITES = [('plaza', 560, 236, 210), ('bridge', 470, 243, -67.62),
         ('meadow', 407, 239, -42), ('dock', 635, 224, 70), ('vista', 558, 242, 42)]
# T90 西門到萊特岬，保留玩家 HUD。潮位由真實時間決定，成對取樣統一中潮。
POLISH = [('gate',470,243,99), ('road',533,237,103), ('post',578,224,69), ('plaza',560,236,210),
          ('market',582,211,83), ('dock',635,224,70), ('shore',646,218,125), ('bridge',470,243,-67.62),
          ('field',425,249,-78), ('cape',590,345,-34)]
# T91 外圍與角色，最後兩欄為鏡頭距離及俯角。
OUTER = [('plain',342,268,-94,9,.12), ('hill',440,545,22,11,.21),
         ('edge',267,525,-21,7,.12), ('pine',238,573,-24,7,.11),
         ('cape',589,347,-39,4,.08), ('sky',342,268,-118,5,-.28),
         ('hero',417,249,-96,2.1,.09), ('npc',514.15,217.3,180,1.6,.10),
         ('arena',578,361,78,4,.13)]
# 固定步長清掉鏡頭平滑，前 16 格不計時也不繪製。正式取樣保留陰影、readPixels 同步。
SETUP = INIT.replace('for (let i = 0; i < 14; i++) frame()',
                     'const draw=r.render;r.render=()=>{};try{d.frame(16)}finally{r.render=draw}')
# 追蹤 r128 的 2D 貼圖配置與釋放。一般紋理以 RGBA8、單通道以 R8、浮點以 RGBA32F 估算。
PROBE = r"""
performance.setResourceTimingBufferSize(12000)
localStorage.rc_name='測試'
let timer=setInterval(()=>{if(window.__dbg?.manual){__dbg.manual(true);clearInterval(timer)}},10)
window.hqEvents=[]
window.addEventListener('rc:hq-progress',e=>hqEvents.push(e.detail))
const contexts=new WeakMap()
for(const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]){
  for(const k of ['bindTexture','activeTexture','texImage2D','compressedTexImage2D','deleteTexture','generateMipmap']){
    const prev=P[k]
    P[k]=function(...a){
      const result=prev.apply(this,a)
      if(!contexts.has(this))contexts.set(this,{live:new Map(),bound:[],unit:0})
      const c=contexts.get(this)
      if(k==='activeTexture')c.unit=a[0]-this.TEXTURE0
      if(k==='bindTexture'&&a[0]===this.TEXTURE_2D)c.bound[c.unit]=a[1]
      if(k==='deleteTexture')c.live.delete(a[0])
      const t=c.bound[c.unit]
      if(a[0]===this.TEXTURE_2D&&t){
        if(k==='compressedTexImage2D'){
          if(!a[1])c.live.set(t,{bytes:0,mips:false,packed:true})
          const rec=c.live.get(t)
          if(rec)rec.bytes+=a[6].byteLength
        }
        if(k==='texImage2D'&&!a[1]){
          const bpp=a.at(-2)===this.FLOAT?16:a[2]===this.R8?1:4
          const bytes=(a.length>=9?a[3]*a[4]:a[5].width*a[5].height)*bpp
          c.live.set(t,{bytes,mips:false})
        }
        if(k==='generateMipmap'&&c.live.has(t))c.live.get(t).mips=true
      }
      return result
    }
  }
}
window.textureMiB=(onlyPacked=false)=>Math.round([...contexts.get(__dbg.renderer.getContext()).live.values()]
  .filter(x=>!onlyPacked||x.packed).reduce((sum,x)=>sum+x.bytes*(x.mips?4/3:1),0)/1048576)
window.requests=()=>performance.getEntriesByType('resource').filter(x=>x.name.includes('/map/m/'))
  .map(x=>[x.name.split('/map/m/')[1],x.startTime,x.responseEnd,x.encodedBodySize])
"""


def daylight(page, folder):
    # 只給共用的水面時鐘指定秒數，避免遊戲邏輯一次前進數分鐘。
    readings=[]
    for sec in (0,120,240,480):
        readings.append(page.evaluate("""sec=>{
            const d=__dbg, clock=d.scene.children.find(o=>o.material?.uniforms?.tW).material.uniforms.uT
            const saved=clock.value
            Object.defineProperty(clock,'value',{get:()=>sec,set:()=>{},configurable:true})
            try {
                d.frame(1,0)
                return __mpHost.sun.color.b
            } finally {
                Object.defineProperty(clock,'value',{value:saved,writable:true,configurable:true})
            }
        }""",sec))
        page.screenshot(path=str(folder/f'day-{sec}.jpg'),quality=95)
    print('日照藍色分量',readings,flush=True)
    assert readings[0]<readings[1]<readings[2] and abs(readings[0]-readings[3])<1e-6


def measure(args):
    args.folder.mkdir(exist_ok=True, parents=True)
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        opts = {'args': ['--enable-gpu'], 'headless': not args.window}
        if os.getenv('AUDIT_MESA'):
            opts.update(env=dict(os.environ, EGL_PLATFORM='surfaceless', LIBGL_ALWAYS_SOFTWARE='1'),
                        args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist',
                              '--disable-software-rasterizer','--enable-gpu'])
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or which('chromium') or which('chrome'), **opts)
        page = browser.new_page(viewport={'width': 1366, 'height': 768})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text[:500]) if m.type == 'error' else None)
        files = scripts()
        for src in files:
            page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        page.route('https://fonts.googleapis.com/**', lambda r:r.fulfill(body='',content_type='text/css'))
        if args.corrupt:
            page.route('**/map/m/ktx/*.ktx2*',lambda r:r.fulfill(body=b'invalid'),times=1)
        if args.before:
            ref='b7bc3da' if args.outer else '5d9f812' if args.polish else '0824810'
            names=['index.html','dev/render/look.mjs','dev/render/landscape.mjs','dev/render/detail.mjs']
            if args.polish or args.outer:
                names.extend(['dev/render/surfaces.mjs','dev/render/model_cache.mjs',
                              'dev/render/model_versions.json','m/ktx/index.json'])
            for name in names:
                data=subprocess.check_output(['git','show',ref+':map/'+name], cwd=ROOT)
                mime='text/html; charset=utf-8' if name.endswith('html') else 'application/javascript'
                if name.endswith('.json'):
                    mime='application/json'
                page.route('**/map/'+name+'*',lambda r,req,b=data,m=mime:r.fulfill(body=b,content_type=m))
        page.add_init_script(PROBE)
        if args.polish or args.outer:
            page.add_init_script('''let seed90=137;
              Math.random=()=>((seed90=Math.imul(seed90,1664525)+1013904223>>>0)/4294967296);
              const base90=Math.floor(Date.now()/480000)*480000+180000; Date.now=()=>base90;''')
        page.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?go&mp=0&q={args.q}',
                  wait_until='domcontentloaded',timeout=120000)
        page.wait_for_function('''()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
          return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady &&
            (!window.RC_HQ||RC_HQ.ready)&&!__gate().LN&&!__gate().LQ}''',polling=100, timeout=240000)
        counts=page.evaluate('[__v6.NPCMIX.length,Array.from(new Set(__dbg.MOBS.map(m=>m.sp))).sort()]')
        if not counts[0] or counts[1]!=['boar','croc','deer','lynx','wolf']:
            raise RuntimeError(f'角色或生物未就緒 {counts}')
        if args.q=='high' and not args.before:
            events=page.evaluate('hqEvents')
            assert events[-1]['ready'] and events[-1]['done']==events[-1]['total'] and not events[-1]['failed']
            assert all(not event['ready'] for event in events[:-1])
            print('NPC 與生物',counts,'載入事件',len(events),flush=True)
        start=page.evaluate('[performance.now(),window.RC_HQ]')
        if args.corrupt:
            assert start[1]['fallback']==1 and start[1]['packed']>0
        print('進場及背景佇列完成',start,flush=True)
        page.wait_for_timeout(3500)
        page.evaluate(SETUP.replace('i < 4; i++','i < 1; i++') if args.polish or args.outer else SETUP)
        for site in (OUTER if args.outer else POLISH if args.polish else SITES):
            name=site[0]
            page.evaluate('wide=>{__dbg.cam.pitch=wide?.41:.19;__dbg.cam.dist=wide?125:6.5}',name=='vista')
            if args.outer:
                page.evaluate('s=>{__dbg.cam.dist=s[4];__dbg.cam.pitch=s[5]}',site)
                if name=='arena':
                    page.evaluate('()=>__demo.lynx(true,583,360)')
            xy=page.evaluate('s=>audit.place(s)',site)
            if args.outer and name=='hero':
                page.evaluate('()=>{window.RC_MODAL=true;__dbg.P.head+=2.84}')
            page.wait_for_function('()=>Object.values(__v6.LAZY).every(x=>x.st!==1)', timeout=180000)
            page.wait_for_timeout(700)
            page.evaluate('audit.start(false)')
            for i in range(0,args.frames,10):
                page.evaluate('n=>audit.batch(n)',min(10,args.frames-i))
            data=page.evaluate('audit.finish()')
            data.update(xy=xy, site=site, start=start, packed=page.evaluate("textureMiB(true)"), textures=page.evaluate('textureMiB()'),
                        requests=page.evaluate('requests()'), errors=errors)
            rows=data['rows']
            ms=median(sum(r[6:9]) for r in rows)
            print(name,data['device'],median(r[0] for r in rows),median(r[1] for r in rows),
                  round(ms,1),'ms',data['textures'],'MiB',data['packed'],'MiB packed',errors[:1],flush=True)
            if args.polish or args.outer:
                assert page.locator('#tide .on').get_attribute('data-t')=='mid'
            page.screenshot(path=str(args.folder/f'{name}.jpg'), quality=95)
            if args.outer and name=='hero':
                page.evaluate('()=>{window.RC_MODAL=false}')
            if args.outer and args.q=='high' and not args.before and name=='sky':
                daylight(page,args.folder)
            if args.fps:
                # 獨立跑螢幕更新率。每幀不讀回像素，最後一格才等待 GPU 完成。
                data['fps']=page.evaluate('''n=>new Promise(resolve=>{
                    let start, count=0
                    const gl=__dbg.renderer.getContext()
                    function tick(){
                        if(!count)start=performance.now()
                        __dbg.frame(1,1/60)
                        if(++count<n)requestAnimationFrame(tick)
                        else{gl.finish();resolve(1000*n/(performance.now()-start))}
                    }
                    requestAnimationFrame(tick)
                })''',args.fps)
                print(name,round(data['fps'],1),'FPS',flush=True)
            (args.folder/f'{name}.json').write_text(json.dumps(data))
        if args.outer and args.q=='high' and not args.before:
            for quality in ['mid','low','high']:
                state=page.evaluate('''q=>{
                    document.querySelector('#qSel [data-q='+q+']').click()
                    __dbg.frame()
                    return [__dbg.quality,__mpHost.sun.color.getHex()]
                }''',quality)
                assert state[0]==quality and (state[1]==0xfff0d6)==(quality!='high'),state
                print('切換畫質',state,flush=True)
        browser.close()
        server.shutdown()
        if errors:
            raise RuntimeError(errors[:3])


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--corrupt',action='store_true',help='刻意破壞第一張 KTX2，驗證 JPEG 回退')
    parser.add_argument('--before',action='store_true',help='使用基準版，預設 0824810，--polish 時為 5d9f812')
    parser.add_argument('--outer',action='store_true',help='T91 外圍與角色，搭配 --before 回到 b7bc3da')
    parser.add_argument('--polish',action='store_true',help='T90 十個鏡位，搭配 --frames 1')
    parser.add_argument('--q',choices=['high','mid','low'],default='high')
    parser.add_argument('--frames',type=int,default=60)
    parser.add_argument('--fps',type=int,default=0,help='另跑指定格數的 requestAnimationFrame 測試')
    parser.add_argument('--window',action='store_true',help='有螢幕的獨顯電腦以視窗測試')
    measure(parser.parse_args())
