"""同一個瀏覽器環境兩次進場。共用 50 Mbps 的本機 HTTP 伺服器，停用瀏覽器 HTTP 快取。"""
import os
import argparse
import threading
import time
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from audit import Local, ROOT, scripts, sync_playwright


class Broadband(Local):
    lock = threading.Lock()
    until = 0
    size = models = 0
    rate = 50_000_000 / 8

    def copyfile(self, source, dest):
        while chunk := source.read(32768):
            with Broadband.lock:
                end = max(time.monotonic(), Broadband.until) + len(chunk) / Broadband.rate
                Broadband.until = end
                Broadband.size += len(chunk)
                if self.path.startswith('/map/m/'):
                    Broadband.models += len(chunk)
            time.sleep(max(0, end-time.monotonic()))
            dest.write(chunk)


def guard(page, case):
    # 測試回應才指定初選 high，保留正式版的畫質判斷與切換。
    html=(ROOT/'map/index.html').read_text().replace('function deviceQuality(){','function deviceQuality(){return "high";')
    html=html.replace('window.__dbg={','window.__dbg={qualityTick,setQual,probeTick,QPROBE,')
    page.route('**/map/index.html*',lambda r:r.fulfill(body=html,content_type='text/html; charset=utf-8'))
    if case==2:
        page.add_init_script("""localStorage.rc_qual='auto';CacheStorage.prototype.open=async()=>{throw Error('denied')}""")
        page.route('**/map/m/ktx/*.ktx2*',lambda r:r.fulfill(body=b'invalid'),times=16)
    if case==1:
        page.add_init_script("""localStorage.rc_qual='auto'
          for(const p of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
            const get=p.getExtension
            p.getExtension=function(name){return name.includes('compressed_texture')?null:get.call(this,name)}
          }""")


def check_guard(page, case):
    def test(expression):
        result=page.evaluate(expression)
        if not result:
            raise RuntimeError(expression)
        print('通過',expression)
    if case==2:
        test("__dbg.quality==='mid' && RC_HQ.fallback>=4 && !RC_HQ.failed && localStorage.rc_qual==='auto'")
        return
    if case==1:
        test("__dbg.quality==='mid' && !RC_HQ.packed && localStorage.rc_qual==='auto'")
        test("(__dbg.qualityTick(0),!!document.getElementById('rcAutoQuality'))")
        return
    # 12-18 第 10 項：創角時測速選檔；遊戲中不自動換檔，只提示。
    page.evaluate("""window.feed=(ms,sec)=>{__dbg.QPROBE.t0=-1;let t=0;__dbg.probeTick(t,0);while(t<sec*1000){t+=ms;__dbg.probeTick(t,ms)}};
      window.sample=(fps,sec=21)=>{for(let i=0;i<=sec*fps;i++)__dbg.qualityTick(1e6+i*1000/fps,1000/fps)};void 0""")
    test("(__dbg.setQual('high'),__dbg.QPROBE.tried={},__dbg.QPROBE.room=false,feed(16.7,7),__dbg.quality==='high' && __dbg.QPROBE.room)")
    test("(__dbg.setQual('high'),__dbg.QPROBE.tried={},__dbg.QPROBE.room=false,feed(30,7),__dbg.quality==='mid' && __dbg.QPROBE.tried.high===30)")
    test("(feed(30,7),__dbg.quality==='low')")
    test("(__dbg.QPROBE.tried={},__dbg.setQual('mid'),feed(16.7,7),__dbg.quality==='high')")
    test("(feed(25,7),__dbg.quality==='mid')")
    test("(document.getElementById('rcAutoQuality')?.remove(),__dbg.setQual('high'),sample(20),__dbg.quality==='high' && !!document.getElementById('rcAutoQuality'))")
    test("(__dbg.setQual('auto'),__dbg.quality==='high')")
    page.evaluate("""window.ext=__dbg.renderer.getContext().getExtension('WEBGL_lose_context')
      window.restored=false
      __dbg.renderer.domElement.addEventListener('webglcontextrestored',()=>window.restored=true)
      ext.loseContext()""")
    page.wait_for_function("__dbg.quality==='mid'")
    page.wait_for_timeout(500)
    page.evaluate("ext.restoreContext()")
    page.wait_for_function("window.restored")
    test("(__dbg.qualityTick(20000),__dbg.quality==='mid' && localStorage.rc_qual==='auto')")
    test("(__dbg.setQual('high'),__dbg.frame(),__dbg.renderer.info.render.calls>0)")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--guard',action='store_true',help='測自動畫質、WebGL 遺失及不支援壓縮')
    args=parser.parse_args()
    if args.guard:
        Broadband.rate=1e10
    handler = partial(Broadband, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        opts = {}
        if os.getenv('AUDIT_MESA'):
            opts.update(env=dict(os.environ, EGL_PLATFORM='surfaceless', LIBGL_ALWAYS_SOFTWARE='1'),
                        args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist',
                              '--disable-software-rasterizer','--enable-gpu'])
        browser = pw.chromium.launch(executable_path=which('chromium') or which('chrome'), **opts)
        ctx = browser.new_context(viewport={'width':1366, 'height':768})
        for i in range(3 if args.guard else 2):
            page=ctx.new_page()
            files=scripts()
            for src in files:
                page.route(src, lambda r:r.fulfill(path=files[r.request.url],content_type='application/javascript'))
            page.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('console',lambda m:print(m.type,m.text[:200]) if m.type=='error' or 'fail' in m.text or '略過模型' in m.text else None)
            page.add_init_script("""localStorage.rc_name='測試'
              let timer=setInterval(()=>{if(window.__dbg?.manual){__dbg.manual(true);clearInterval(timer)}},10)
              new MutationObserver(()=>{if(!window.entry && document.querySelector('#load.out'))window.entry=performance.now()})
              .observe(document,{subtree:true,attributes:true,attributeFilter:['class']})""")
            if args.guard:
                guard(page,i)
            query='' if args.guard else '&q=high&fps'
            Broadband.size=Broadband.models=0
            page.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?go&mp=0{query}',
                      wait_until='domcontentloaded',timeout=120000)
            page.wait_for_function("""()=>window.entry&&window.__dbg?.heroActs?.Idle&&__dbg.creaturesReady&&
              __dbg.sceneryReady&&RC_HQ.ready&&!__gate().LN&&!__gate().LQ""",polling=100,timeout=240000)
            print(i+1,page.evaluate('[entry,performance.now(),RC_HQ,__v6.NPCMIX.length,__dbg.MOBS.length,__dbg.quality]'),
                  'bytes',Broadband.size,'map/m',Broadband.models,errors,flush=True)
            if args.guard:
                check_guard(page,i)
                assert not errors,errors
                page.close()
                continue
            assert not errors and page.evaluate("!RC_HQ.failed&&RC_HQ.packed>0&&!RC_HQ.fallback&&__dbg.quality==='high'&&__v6.NPCMIX.length>0&&__dbg.MOBS.length>0")
            if i:
                assert Broadband.models==0, "模型快取未完整命中"
                page.evaluate('__dbg.manual(false)')
                page.wait_for_function("()=>document.querySelector('#fpsBox').textContent.includes('畫質高')",timeout=60000)
                first=page.locator('#fpsBox').text_content()
                page.evaluate("""new Promise(resolve=>{
                    const observer=new MutationObserver(()=>{observer.disconnect();resolve(true)})
                    observer.observe(document.querySelector('#fpsBox'),{childList:true})
                })""")
                print(first,page.locator('#fpsBox').text_content())
                assert page.locator('#fpsBox').is_visible()
            page.close()
        browser.close()
        server.shutdown()


if __name__=='__main__':
    main()
