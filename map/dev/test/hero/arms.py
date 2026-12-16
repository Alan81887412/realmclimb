"""從 map/ 執行 python dev/test/hero/arms.py f 或 m，選填截圖目錄。"""
import base64
import json
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / 'smoke'))
from smoke import Local, ROOT, scripts, sync_playwright, which, threading, ThreadingHTTPServer, partial

assert sys.argv[1] in ('f', 'fs', 'm')  # fs 女短髮，方便從背面確認手指
sex = sys.argv[1][0]
errors = []
with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as srv, sync_playwright() as pw:
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    p = b.new_page(viewport={'width': 960, 'height': 960})
    p.on('pageerror', lambda e: errors.append(str(e)))
    external = scripts()
    for url in external:
        p.route(url, lambda r: r.fulfill(path=external[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    look = {'sex': sex, 'hair': 10 if sys.argv[1] == 'f' else 0}
    p.add_init_script('localStorage.rc_look=btoa(JSON.stringify(' + json.dumps(look) + '))')
    p.goto(f'http://127.0.0.1:{srv.server_port}/map/index.html?cc&q=low&mp=0', wait_until='domcontentloaded')
    p.wait_for_function("""()=>{
      const d=window.__dbg;if(!d)return false;
      d.manual(true);return d.CCM&&d.CB.sword?.userData.tipY&&d.heroActs.MH_WALK
    }""", timeout=150000)
    p.wait_for_function("!document.getElementById('load')", timeout=60000)
    p.add_script_tag(path=str(here / 'posture.js'))
    p.add_script_tag(path=str(here / 'arms.js'))
    p.evaluate("document.getElementById('ccName').value='小星';d.ccmEnter();tick(60)")
    assert p.evaluate('d.CCH.api.S.sex') == sex
    if sys.argv[1] == 'f':
        assert p.evaluate('d.CCH.api.C.hairId===201 && !!d.CCH.api.C.hairObj.userData.f1')
    rack = p.evaluate('idle().rack')
    hands = p.evaluate('fingertips()')
    print('rack', rack, 'hands', hands)
    for mode in ['idle', 'side', 'walk', 'run']:
        if len(sys.argv) > 2:
            folder = Path(sys.argv[2])
            folder.mkdir(parents=True, exist_ok=True)
            (folder / (sys.argv[1] + mode + '.jpg')).write_bytes(base64.b64decode(p.evaluate('portrait', mode)))
    if sys.argv[1] == 'f':
        p.evaluate('checkCrown()')
    results = {}
    for name in ['MH_IDLE0', 'MH_WALK', 'MH_RUN']:
        results[name] = p.evaluate('arms', name)
        print(name, json.dumps(results[name]))
    assert .005 < rack < .03
    assert abs(hands[0] - hands[1]) < 1.5
    for name, rows in results.items():
        for field in ['chain', 'reach', 'radius', 'relative']:
            assert rows[field][2] < .1, (name, field, rows)
        assert rows['height'][2] < (1 if name == 'MH_RUN' else .5), (name, rows)
    assert not errors, errors
    b.close()
