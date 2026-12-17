"""在根目錄執行 python3 map/dev/test/perf/quality.py，依賴同 smoke.py。"""

import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which

from detail import PROBE, ROOT, Local, scripts, sync_playwright

READY = """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
 return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady &&
 RC_HQ.ready&&!__gate().LN&&!__gate().LQ}"""
SAMPLE = """q=>{
 const d=__dbg,r=d.renderer,gl=r.getContext()

 if(d.quality!==q||RC_HQ.failed)throw Error('畫質或高模載入異常')
 d.frame(1,0);gl.finish()
 const rows={}
 for(const [type,group] of Object.entries({...d.s1M,...d.cvM}))
 for(const [key,im] of Object.entries(group)){
   if(!im.isMesh||!im.count)continue
   const m=im.material,t=m.map
   rows[type+key]=[im.count,im.geometry.attributes.position.count,im.castShadow,
     t?.image.width,t?.encoding,!!t?.isCompressedTexture,m.normalMap?.image.width,t?.anisotropy,m.normalMap?.anisotropy,
     t?.format,m.normalMap?.format,im.geometry.index?.count]
 }
 const sh=d.scene.children.find(o=>o.isDirectionalLight).shadow
 const grass=d.scene.children.find(o=>o.instanceMatrix?.count===36000)
 const cards=d.scene.children.find(o=>o.name==='遠景樹看板')
 const terrain=d.scene.children.find(o=>r.properties.get(o.material||o).uniforms?.tGr)
 const u=terrain&&r.properties.get(terrain.material).uniforms
 const bounds=Object.fromEntries(Object.entries(d.s1M).map(([key,s])=>{
   const b=q==='high'?s.highBounds:s.bounds
   return [key,[...b.min.toArray(),...b.max.toArray()]]
 }))
 return {rows,bounds,grass:[grass.count,grass.geometry.attributes.position.count],cards:cards.count,
 terrain:[!!u?.hero79,!!u?.ao79],ratio:r.getPixelRatio(),fog:d.scene.fog.density,shadow:[sh.map.width,sh.camera.right,sh.bias,sh.normalBias],
 memory:[r.info.memory.geometries,r.info.memory.textures,textureMiB()],programs:r.info.programs.length,err:gl.getError()}
}"""


def run(browser, port, start):
    page = browser.new_page(viewport={'width': 480, 'height': 270})
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:180]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url) if '/map/m/' in r.url else None)
    files = scripts()
    for src in files:
        page.route(
            src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript')
        )
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.add_init_script(PROBE + """
      let seed169=137
      Math.random=()=>((seed169=Math.imul(seed169,1664525)+1013904223>>>0)/4294967296)
      Date.now=()=>1800000000000
    """)
    page.goto(
        f'http://127.0.0.1:{port}/map/index.html?go&mp=0&q={start}',
        wait_until='domcontentloaded',
        timeout=120000,
    )
    page.wait_for_function(READY, polling=100, timeout=240000)
    page.wait_for_timeout(3500)
    print(
        '進場', start, page.evaluate('[performance.now(),requests().reduce((n,r)=>n+r[3],0)]'), flush=True
    )
    page.evaluate("""()=>{const d=__dbg;d.teleport(407,239);d.cam.yaw=d.P.head=-42*Math.PI/180
    const draw=d.renderer.render;d.renderer.render=()=>{};d.frame(20);d.renderer.render=draw}""")
    session = page.context.new_cdp_session(page)
    samples = []
    if start == 'high':
        sequence = [start, 'low', 'high', 'mid', 'low', 'mid', 'high']
        sequence += ['low', 'mid', 'high'] * int(os.getenv('ROUNDS', '2'))
    else:
        sequence = [start, 'high', 'low', 'mid']
    for i, q in enumerate(sequence):
        if i:
            page.evaluate(
                """q=>{
              const choose=k=>document.querySelector('#qSel [data-q='+k+']').click()
              if(q==='mid'&&__dbg.quality==='low')for(const k of ['high','low','mid','high'])choose(k)
              choose(q)
            }""",
                q,
            )
        page.wait_for_function(READY, timeout=120000)
        for attempt in range(5):
            data = page.evaluate(SAMPLE, q)
            if page.evaluate('!__gate().LN && !__gate().LQ'):
                break
            page.wait_for_function(READY, timeout=120000)
        else:
            raise AssertionError('切換後載入未收斂')
        session.send('HeapProfiler.collectGarbage')
        heap = session.send('Runtime.getHeapUsage')
        metrics = [
            len(requests),
            data.pop('memory'),
            data.pop('programs'),
            round(heap['usedSize'] / 1048576, 2),
        ]
        print(start, i, q, metrics, data, errors, flush=True)
        samples.append((q, data, metrics))
    page.close()
    return samples, errors


if __name__ == '__main__':
    with ThreadingHTTPServer(
        ('127.0.0.1', 0), partial(Local, directory=str(ROOT))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=which('chromium'),
            args=['--enable-unsafe-swiftshader', '--js-flags=--expose-gc'],
        )
        runs = [run(browser, server.server_port, q) for q in os.getenv('START', 'high low mid').split()]
        direct = {samples[0][0]: samples[0][1] for samples, _ in runs}
        for samples, errors in runs:
            assert not errors, errors
            for q, data, metrics in samples:
                assert not data['err'] and data['rows']
                assert all(row[4] == 3001 for row in data['rows'].values() if row[3])
                if q == 'high':
                    assert 'sbh' in data['rows'] and 'oakq' in data['rows']
                if q in direct:
                    assert data == direct[q], (q, data, direct[q])
            if len(samples) >= 13:
                for (_, _, a), (_, _, b) in zip(samples[-6:-3], samples[-3:]):
                    assert a[:3] == b[:3], (a, b)
