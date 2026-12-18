"""PC 五檔真實地圖。參數為截圖輸出目錄，依賴與 weather.py 相同。"""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
import subprocess
import sys
import threading

from quality import ROOT, Local, scripts, software_gl, sync_playwright

SITES = [
    ('low', 470, 243, -22, 'west'),
    ('mid', 604, 285, 0, 'forge'),
    ('high', 635, 224, 70, 'river'),
    ('ultra', 635, 224, 70, 'arc'),
    ('extreme', 470, 243, -22, 'city'),
    ('low', 470, 243, -22, 'dry'),
]
START = """()=>{
 if(!window.__dbg?.manual)return false
 __dbg.manual(true)
 return !!__dbg.heroActs?.Idle&&!document.querySelector('#load')
}"""
ROOF = """()=>{
 window.d=__dbg
 window.rain=d.scene.getObjectByName('鏡頭雨絲')
 let n=0
 for(let x=599;x<609;x+=.15)for(let y=285;y<296;y+=.15){
   let z=d.gridH(x,y)
   if(!d.blocked(x,y,z,true)&&weatherFX.shelter(x,y,z+1.6)===1)n++
 }
 return [weatherFX.ready,n,weatherFX.shelter(470,243,d.gridH(470,243)+1.6)]
}"""
SITE = """([q,x,y,yaw])=>{
 document.querySelector('#qSel [data-q='+q+']').click()
 d.teleport(x,y);d.cam.yaw=d.P.head=yaw*Math.PI/180;d.cam.pitch=.19
 const r=d.renderer,draw=r.render;r.render=()=>{}
 try{d.frame(12)}finally{r.render=draw}
}"""
DRAW = """shot=>{
 const w=RC_WEATHER
 if(shot==='arc'){w.flash=.94;w.lightning={id:1,x:690,y:244,h:0}}
 if(shot==='dry'){w.flash=w.rain=w.wet=0}
 for(let i=0;i<150;i++)weatherFX.update(.0001,d.camera,d.P,w)
 d.frame(1)
 return [rain.visible,rain.geometry.instanceCount,d.quality,d.renderer.getContext().getError(),
         d.scene.getObjectByName('閃電').visible]
}"""


def run(browser, port, out):
    page = browser.new_page(viewport={'width': 960, 'height': 540})
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    # 分工中的接線草稿只套在 HTTP 回應，原始檔不動。
    home = ROOT / 'map/index.html'
    if 'createWeatherFX(' not in home.read_text():
        diff = ROOT / 'map/dev/docs/t186/wiring.patch'
        body = subprocess.check_output(['patch', '-s', '-o', '-', str(home)], input=diff.read_bytes())
        page.route('**/map/index.html?*', lambda r: r.fulfill(body=body, content_type='text/html'))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.add_init_script("""window.RC_WEATHER={rain:1,wet:1,wind:{x:1,y:0,strength:.7,gust:.9},
        flash:0,lightning:{id:0}}""")
    page.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=0', wait_until='domcontentloaded')
    page.wait_for_function(START, timeout=180000)
    ready, points, outside = page.evaluate(ROOF)
    print('遮雨就緒、鐵匠鋪完全遮雨樣點、西門空地', ready, points, outside)
    assert ready and points > 0 and outside == 0
    for q, x, y, yaw, shot in SITES:
        page.evaluate(SITE, [q, x, y, yaw])
        page.wait_for_timeout(1600)
        visible, count, tier, error, bolt = page.evaluate(DRAW, shot)
        print(q, shot, visible, count, error, bolt, flush=True)
        assert tier == q and visible == (shot != 'dry') and not error and not errors, errors
        assert (count > 0) == visible
        if shot in ('arc', 'dry'):
            assert bolt == (shot == 'arc')
        page.screenshot(path=str(out / (shot + '.jpg')), quality=94)
    page.close()


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(exist_ok=True, parents=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        run(browser, server.server_port, out)
        browser.close()
        server.shutdown()
