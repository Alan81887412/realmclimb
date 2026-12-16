"""用真實創角流程驗證 g/ 的版本快取。用法同 startup.py，僅需指定輸出目錄。"""
import argparse
import hashlib
import json
import re
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from startup import Server, configure, measure, smoke


class NoHTTPStore(Server):
    def send_header(self, keyword, value):
        super().send_header(keyword, 'no-store' if keyword.lower() == 'cache-control' else value)


def update_model(srv, tmp):
    # 只在測試伺服器替換一個 buffer，加 4 bytes 對齊填充，不改原始模型。
    model = 'g/npc_gavin.bin'
    table = 'dev/render/model_versions.json'
    versions = json.loads((smoke.ROOT / 'map' / table).read_bytes())
    data = (smoke.ROOT / 'map' / model).read_bytes() + bytes(4)
    versions[model] = hashlib.sha256(data).hexdigest()[:16]
    manifest = (json.dumps(versions, indent=1) + '\n').encode()
    for path, content in [(model, data), (table, manifest)]:
        file = tmp / Path(path).name
        file.write_bytes(content)
        srv.vendor['/map/' + path] = file
    stamp = hashlib.md5(manifest).hexdigest()[:10].encode()
    srv.html = re.sub(rb'model_versions.json\?v=\w+', b'model_versions.json?v=' + stamp, srv.html)
    return '/map/' + model + '?v=' + versions[model]


def check_fallbacks(browser, origin):
    for case in ('unavailable', 'quota', 'stale', 'staleTwice'):
        page = browser.new_page()
        page.goto(origin + '/map/dev/render/model_cache.mjs')
        result = page.evaluate("""async mode=>{
          const {modelCache}=await import('/map/dev/render/model_cache.mjs')
          const versions=await (await fetch('/map/dev/render/model_versions.json')).json()
          const path='g/wolf.json', realFetch=window.fetch, calls=[]
          let writes=0
          if(mode==='unavailable') Object.defineProperty(window,'caches',{value:undefined})
          if(mode==='quota') Cache.prototype.put=async()=>{
            writes++
            throw new DOMException('full','QuotaExceededError')
          }
          window.fetch=(url,opts)=>{
            calls.push(opts.cache)
            if(mode==='staleTwice'||(mode==='stale'&&calls.length===1)) return Promise.resolve(new Response('{}'))
            return realFetch(url,opts)
          }
          const models=await modelCache(versions)
          if(mode==='staleTwice'){
            try {await models.request(path)} catch(e){
              const c=await caches.open('rc-models:/map/')
              return [calls,writes,e.message.includes('版本不符')&&!(await c.keys()).length]
            }
            return null
          }
          const read=async()=>!!(await (await models.request(path)).json()).meshes
          const valid=await read()&&await read()
          return [calls,writes,valid]
        }""", case)
        expected = ['default', 'reload' if case.startswith('stale') else 'default']
        assert result == [expected, int(case == 'quota'), True], (case, result)
        page.close()
        print(case, 'ok')


def run(ctx, srv, output, tmp):
    origin = f'http://127.0.0.1:{srv.server_port}'
    probe = ctx.new_page()
    probe.goto(origin + '/map/dev/render/model_cache.mjs')
    for case in ('cold', 'warm', 'update'):
        if case == 'update':
            new = update_model(srv, tmp)
        log = output / (case + '.json')
        measure(ctx, origin + '/map/index.html?mp=0&q=auto', log, True, 120)
        rows = json.loads(log.read_text())['requests']
        group = [r for r in rows if r['url'].startswith(origin + '/map/g/')]
        print(case, 'g/', len(group), sum(r['size'] for r in group), 'all', sum(r['size'] for r in rows))
        urls = [r['url'][len(origin):] for r in group]
        keys = set(probe.evaluate("""async()=>{
          const keys=await (await caches.open('rc-models:/map/')).keys()
          return keys.map(k=>k.url.slice(location.origin.length)).filter(p=>p.startsWith('/map/g/'))
        }"""))
        if case == 'cold':
            assert any('/wolf_' in u for u in urls) and any(u.startswith('/map/g/npc_') for u in urls)
            assert len(urls) == len(keys) and set(urls) == keys
            cold = keys
        elif case == 'warm':
            assert not urls and keys == cold
        else:
            old = next(k for k in cold if k.split('?')[0] == new.split('?')[0])
            assert new != old and urls == [new] and keys == cold - {old} | {new}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    handler = partial(NoHTTPStore, directory=str(smoke.ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, TemporaryDirectory() as temp, sync_playwright() as pw:
        configure(server, smoke.ROOT / 'map/index.html')
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        run(browser.new_context(viewport=dict(width=960, height=540)), server, args.output, Path(temp))
        check_fallbacks(browser, f'http://127.0.0.1:{server.server_port}')
        browser.close()
