"""T96｜在本機 Chromium 逐格量測所有蒙皮頂點，與播放模組採用不同的計算路徑。"""
import json
import sys
import threading
from functools import partial
from pathlib import Path
from http.server import ThreadingHTTPServer
from shutil import which

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
from smoke import Local, ROOT, scripts


def check():
    files = scripts()
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 640, 'height': 360})
        url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low&mp=0'
        html = (ROOT / 'map/index.html').read_text().replace(
            'window.__dbg={', 'window.__dbg={wolfDrive,THREE,mobFree,mobUnstick,mobSupport,')
        page.route(url, lambda r: r.fulfill(body=html, content_type='text/html'))
        for src in files:
            page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_function("""() => {
          const d = window.__dbg
          if (!d) return false
          d.manual(true)
          return d.creaturesReady && d.sceneryReady
        }""", timeout=120000)
        scan = Path(__file__).with_suffix('.js').read_text()
        model = json.loads((ROOT / 'map/g/lynx.json').read_text())
        bind = {o['name'].replace('.', ''): o['translation'] for o in model['nodes']
                if o.get('name', '').startswith(('front', 'rear', 'clavicle'))}
        if len(bind) != 20:
            raise RuntimeError('四肢原始骨頭數量有變')
        failed = False
        for sp in ('lynx', 'wolf', 'boar'):
            allowed = page.evaluate("""sp => {
              const d=__dbg, m=d.MOBS.find(o=>o.sp===sp)
              const trees=d.TREES.slice(0,25)
              const brush=d.COVER.filter(o=>o.t==='ht').slice(0,25)
              const rocks=[{x:570.5,y:365.3},{x:573.7,y:363.1},{x:574.3,y:366.1}]
              return [trees,brush,rocks].map(list=>{
                if(!list.length)throw Error('找不到障礙物')
                let n=0
                for(const {x,y} of list) for(let i=0;i<8;i++){
                  if(d.mobFree(x,y,m,i*Math.PI/4,d.gridH(x,y)+.05))n++
                }
                return n
              })
            }""", sp)
            print(sp, '樹、石楠、散石中心誤放行次數', allowed)
            failed |= any(allowed)
            result, frames = page.evaluate(scan, [sp, bind if sp == 'lynx' else {}])
            if sp == 'lynx':
                print('夜鉤猞四肢局部位置與世界骨長檢查', frames, '格，每格', len(bind), '節')
            print(sp, result, flush=True)
            failed |= any(row[0] is None or row[0] < -3 for row in result.values())
        browser.close()
        server.shutdown()
        return int(failed)


if __name__ == '__main__':
    sys.exit(check())
