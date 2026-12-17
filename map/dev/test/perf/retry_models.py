"""PC 故障回歸，環境與 quality.py 相同。可傳一個截圖目錄。"""
import sys
import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlparse

from quality import Local, PROBE, READY, ROOT, scripts, software_gl, sync_playwright


def run(browser, port):
    p = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors, requests = [], []
    p.on('pageerror', lambda err: errors.append(str(err)))
    files = scripts()
    for src in files:
        p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    offline = True
    auto = os.getenv('AUTO_RETRY', '1') == '1'  # 與 #247 合測

    def intercept(route):
        name = Path(urlparse(route.request.url).path).name
        requests.append(name)
        if auto and name == 'HTc_x.bin' and requests.count(name) == 1:
            return route.fulfill(status=503, body='busy')
        if offline and name == 'SBc_x.bin':
            return route.abort()
        route.continue_()

    p.route('**/m/hqx/**', intercept)
    # 失敗的動態 import 可能留在模組快取，重試時保留原版本章。
    modules = []
    def module(route):
        modules.append(route.request.url)
        if len(modules) == 1:
            return route.abort()
        route.continue_()

    p.route('**/render/hqx.mjs*', module)
    p.add_init_script(PROBE)
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&q=high',
           wait_until='domcontentloaded', timeout=180000)
    p.wait_for_function(READY, polling=100, timeout=240000)
    p.evaluate('''() => {
        document.querySelector('#load')?.remove()
        __dbg.teleport(407,239)
        const r=__dbg.renderer, draw=r.render
        r.render=()=>{}
        __dbg.frame(20)
        r.render=draw
    }''')
    position = '[__dbg.P.X,__dbg.P.Y]'
    before = p.evaluate(position)
    p.keyboard.press('Escape')
    retry = p.locator('#rcSettings [data-model-retry]')

    def quality(q):
        p.locator(f'#rcSettings [data-quality="{q}"]').click()
        p.wait_for_function(READY, polling=100, timeout=240000)
        print(q, p.evaluate('RC_HQ'), len(requests), flush=True)

    quality('extreme')
    retry.wait_for()
    assert len(modules) == 1 and not requests
    assert retry.evaluate('(el)=>{el.click();return el.disabled}')
    if auto:
        p.wait_for_function("() => !RC_HQ.ready && document.querySelector('[data-model-retry]').disabled")
        p.wait_for_timeout(1800)
        assert retry.is_disabled() and not p.evaluate('RC_HQ.ready')
    p.wait_for_function(READY, polling=100, timeout=240000)
    assert len(modules) == 2 and modules[1].startswith(modules[0] + '&retry='), modules
    retry.wait_for()
    assert p.evaluate('RC_HQ.failed') == 1
    assert requests.count('SBc_x.bin') == (4 if auto else 1)
    assert requests.count('HTc_x.bin') == (2 if auto else 1)
    quality('low')
    retry.wait_for(state='hidden')
    quality('extreme')
    retry.wait_for()
    if len(sys.argv) > 1:
        p.screenshot(path=Path(sys.argv[1])/'retry.png')
    offline = False
    assert requests.count('SBc_x.bin') == (8 if auto else 2)
    n = len(requests)
    assert retry.evaluate('(el)=>{el.click();return el.disabled && !el.hidden}')
    p.wait_for_function(READY, polling=100, timeout=240000)
    retry.wait_for(state='hidden')
    assert requests[n:] == ['SBc_x.bin'], requests[n:]
    assert p.evaluate('RC_HQ.failed') == 0
    assert p.evaluate('__dbg.cvM.sb.h.geometry.index.count') == 3 * 176618
    assert p.evaluate(position) == before
    quality('ultra')
    quality('extreme')
    assert len(set(requests)) == 54 and len(requests) == n + 1 + 18, requests
    assert not errors, errors
    print('只補失敗款、提示消失、位置不變、雙檔共 54 個唯一請求')
    p.close()


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        run(browser, server.server_port)
        browser.close()
