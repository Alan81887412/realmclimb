"""T184 高攻速連段壓力測試，使用 smoke 的本機資源與正式地圖戰鬥迴圈。"""
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from quality import Local, ROOT, scripts, software_gl, sync_playwright

with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
    p = browser.new_page(viewport=dict(width=1366, height=768))
    files = scripts()
    for url in files:
        p.route(url, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body=''))
    p.add_init_script("""localStorage.rc_cid='test'
      localStorage.rc_grow=JSON.stringify({lv:5,st:{},pts:40,sk:['flurry']})""")
    p.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low&mp=0', wait_until='domcontentloaded')
    p.wait_for_function("""()=>{
      const d=window.__dbg
      if(!d?.manual)return false
      d.manual(true)
      return !!window.__grow?.get().derived && !!d.heroActs?.Idle &&
        !document.querySelector('#load') && d.creaturesReady && d.sceneryReady
    }""", timeout=180000)
    rows = p.evaluate(Path(__file__).with_suffix('.js').read_text())
    for r in rows:
        print(r)
        assert r['hits'] > 10 and r['strikes'] > 0 and r['longest'] < 60
        assert not r['skill'] or r['casts'] >= 3
    browser.close()
