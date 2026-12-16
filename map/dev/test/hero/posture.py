"""T109。相依套件同 smoke.py，--before 讀取 55fec1e，--shots 另存實機畫面。"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
from smoke import Local, ROOT, scripts, sync_playwright, which, threading, ThreadingHTTPServer, partial

args = argparse.ArgumentParser()
args.add_argument('--before', action='store_true')
args.add_argument('--female', action='store_true')
args.add_argument('--shots', type=Path)
opt = args.parse_args()


def read(path):
    if opt.before:
        return subprocess.check_output(['git', 'show', '55fec1e:map/' + path], cwd=ROOT).decode()
    return (ROOT / 'map' / path).read_text()


# 注入只讀取地形、視角與致命受擊的測試入口，不繞過實際混合器或死亡結算。
src = read('index.html').replace('window.__dbg={', '''window.__dbg={
 toggleView, get first(){return first},
 fatal(){CB.iframe=0;hurtHero(99999,{X:P.X,Y:P.Y+1},true)},
 surface(x,z){
  const gx=(x+600)/R,gy=(550-z)/R,i=gx|0,j=gy|0,k=j*NX+i,u=gx-i,v=gy-j;
  return u+v<=1?G[k]*(1-u-v)+G[k+1]*u+G[k+NX]*v:
    G[k+NX+1]*(u+v-1)+G[k+1]*(1-v)+G[k+NX]*(1-u)
 },''')
errors = []
with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as srv, sync_playwright() as pw:
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    p = b.new_page(viewport={'width': 1366, 'height': 768})
    p.on('pageerror', lambda e: errors.append(str(e)))
    external = scripts()
    for url in external:
        p.route(url, lambda r: r.fulfill(path=external[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    p.route('**/map/index.html?*', lambda r: r.fulfill(body=src, content_type='text/html'))
    if opt.before:
        old = read('dev/animation/hero_contact.mjs')
        p.route('**/hero_contact.mjs*', lambda r: r.fulfill(body=old, content_type='application/javascript'))
    if opt.female:
        p.add_init_script("localStorage.rc_look=btoa(JSON.stringify({sex:'f'}))")
    p.goto(f'http://127.0.0.1:{srv.server_port}/map/index.html?cc&q=low&mp=0', wait_until='domcontentloaded')
    p.wait_for_function("""()=>{
      const d=window.__dbg;if(!d)return false;
      d.manual(true);return d.CCM&&d.CB.sword?.userData.tipY&&d.heroActs.MH_WALK
    }""", timeout=150000)
    p.wait_for_function("!document.getElementById('load')", timeout=60000)
    p.add_script_tag(path=str(Path(__file__).with_suffix('.js')))

    def shot(name):
        if opt.shots:
            opt.shots.mkdir(parents=True, exist_ok=True)
            p.evaluate('drawFrame()')
            p.screenshot(path=str(opt.shots / (name + '.jpg')), quality=94)

    result = p.evaluate('creation()')
    shot('create')
    p.evaluate("document.getElementById('ccName').value='小星';d.ccmEnter();d.frame(50);")
    assert not p.evaluate('!!d.CCM')
    result.update(p.evaluate('idle()'))
    shot('back')
    p.evaluate('cam.yaw+=Math.PI/2;window.RC_MODAL=true')
    shot('side')
    p.evaluate('window.RC_MODAL=false')
    for name in ['forward', 'back']:
        result[name] = p.evaluate('walk', name)
    result['wall'] = p.evaluate('nearWall()')
    result['view'] = p.evaluate('view()')
    shot('down')
    result['fall'] = p.evaluate('fall()')
    shot('fall')
    result['wait'] = p.evaluate('d.frame(80);[CB.dead,!!document.querySelector("#rcRevive[open]"),deaths]')
    shot('wait')
    if not opt.before:
        p.keyboard.press('Escape')
        p.click('#rcRevive button', timeout=5000)
        result['revive'] = p.evaluate('d.frame(30);[CB.dead,d.first,d.P.X,d.P.Y,deaths]')
    b.close()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    assert not errors, errors
    if not opt.before:
        assert result['wrist'] < .005 and min(result['shoes']) >= 0 and max(result['shoes']) < .01
        assert .005 < result['rack'] < .03 and result['fall'][-1][2] < .2
        assert result['wall'] == [True, False, True]
        assert result['view'] == [True, False, False, True, False]
        assert result['wait'] == [True, True, 1] and result['revive'] == [False, True, 470, 243, 1]
        for name in ['forward', 'back']:
            assert result[name]['count'] == result[name]['frames']-1
            assert -.005 < result[name]['low'] <= result[name]['gap'] < .01
            assert result[name]['slip'] < .003
