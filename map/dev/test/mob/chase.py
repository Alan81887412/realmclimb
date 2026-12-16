"""T116。依賴同 smoke.py。加 --compare <基準提交> 比對並把軌跡截圖寫入指定目錄。"""
import argparse
import subprocess
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--quality', choices=['low', 'mid', 'high'], default='low')
parser.add_argument('--compare')
parser.add_argument('--out', type=Path)
args = parser.parse_args()
html = (smoke.ROOT / 'map/index.html').read_text()
hook = (HERE / 'chase.js').read_text()
handler = partial(smoke.Local, directory=str(smoke.ROOT))
with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q={args.quality}'
    for rev in ([args.compare, None] if args.compare else [None]):
        page = browser.new_page(viewport={'width': 1080, 'height': 700})
        src = html
        if rev:
            old = subprocess.check_output(['git', 'show', rev + ':map/dev/combat/combat.js'], cwd=HERE).decode()
            src = src.replace((HERE.parents[1] / 'combat/combat.js').read_text().strip(), old)
            assert src != html
        src = src.replace('window.__ok=true;', hook + '\nwindow.__ok=true;')
        page.route(url, lambda r: r.fulfill(body=src, content_type='text/html; charset=utf-8'))
        files = smoke.scripts()
        for path in files:
            page.route(path, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        page.on('pageerror', lambda e: print(e))
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_function("""() => {
          const d=window.__dbg
          if(!d)return false
          d.manual(true)
          return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady
        }""", polling=100, timeout=120000)
        assert page.evaluate('__dbg.quality') == args.quality
        label = 'before' if rev else 'after'
        data = page.evaluate('runChase', label)
        print(label, data, flush=True)
        if args.out:
            page.locator('#traces').screenshot(path=args.out / (label + '.png'))
        page.close()
    browser.close()
    server.shutdown()
assert all(0 < r['attack'] <= 8 and r['stall'] <= .8 for r in data['rows'] + data['cape'] + data['meadow'])
assert len(data['cape']) == 8 and len(data['meadow']) == 7
