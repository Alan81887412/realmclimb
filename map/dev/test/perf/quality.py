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
# r128 的 info.memory 不含實例緩衝及多重取樣的附件。用弱集合去除重複刪除計數。
TRACK = """
const live172=new WeakMap()
for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
  for(const kind of ['Buffer','Framebuffer','Renderbuffer','VertexArray']){
    const make=proto['create'+kind],drop=proto['delete'+kind]
    if(!make)continue
    const objects=new WeakSet()
    proto['create'+kind]=function(){
      const o=make.call(this)
      if(o){
        if(!live172.has(this))live172.set(this,{})
        const counts=live172.get(this)
        counts[kind]=(counts[kind]||0)+1
        objects.add(o)
      }
      return o
    }
    proto['delete'+kind]=function(o){
      if(objects.delete(o))live172.get(this)[kind]--
      return drop.call(this,o)
    }
  }
}
window.live172=live172
"""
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
 const plus=q==='ultra'||q==='extreme'
 const grass=d.scene.children.find(o=>o.instanceMatrix?.count===(plus?110000:36000))
 const sky=d.scene.getObjectByName('雲帶')
 const clouds=sky.visible?sky.children.filter(x=>x.visible).length:0
 const houses=d.scene.children.filter(o=>o.visible&&o.count&&o.name.startsWith('分級實例 '))
   .map(o=>[o.name,o.count,o.geometry.index?.count]).sort()
 const cards=d.scene.children.find(o=>o.name==='遠景樹看板')
 const terrain=d.scene.children.find(o=>r.properties.get(o.material||o).uniforms?.tGr)
 const u=terrain&&r.properties.get(terrain.material).uniforms
 const bounds=Object.fromEntries(Object.entries(d.s1M).map(([key,s])=>{
   const b=plus||q==='high'?s.highBounds:s.bounds
   return [key,[...b.min.toArray(),...b.max.toArray()]]
 }))
 return {rows,bounds,clouds,houses,grass:[grass.count,grass.geometry.attributes.position.count],cards:cards.count,
 terrain:[!!u?.hero79,!!u?.ao79],ratio:r.getPixelRatio(),fog:d.scene.fog.density,shadow:[sh.map.width,sh.camera.right,sh.bias,sh.normalBias],
 memory:[r.info.memory.geometries,r.info.memory.textures,textureMiB(),window.live172.get(gl)],programs:r.info.programs.length,err:gl.getError()}
}"""


def run(browser, port, start):
    page = browser.new_page(viewport={'width': 480, 'height': 270})
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:180]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url) if '/map/m/' in r.url else None)
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.add_init_script(PROBE + TRACK + """
      let seed169=137
      Math.random=()=>((seed169=Math.imul(seed169,1664525)+1013904223>>>0)/4294967296)
      Date.now=()=>1800000000000
    """)
    page.goto(
        f'http://127.0.0.1:{port}/map/index.html?go&mp=0&q={start}',
        wait_until='domcontentloaded',
        timeout=240000,
    )
    page.wait_for_function(READY, polling=100, timeout=240000)
    page.wait_for_timeout(3500)
    print('進場', start, page.evaluate('[performance.now(),requests().reduce((n,r)=>n+r[3],0)]'), flush=True)
    page.evaluate(
        """()=>{const d=__dbg;d.setTide('mid',true);d.teleport(407,239);d.cam.yaw=d.P.head=-42*Math.PI/180
    const draw=d.renderer.render;d.renderer.render=()=>{};d.frame(20);d.renderer.render=draw}"""
    )
    session = page.context.new_cdp_session(page)
    samples = []
    cycle = ['low', 'extreme', 'mid', 'ultra', 'high']
    if start == 'high':
        sequence = [start, 'low', 'high', 'mid', 'low', 'mid', 'high']
        sequence += cycle * int(os.getenv('ROUNDS', '3'))
    else:
        sequence = [start, 'ultra' if start != 'ultra' else 'extreme', 'high', start]
    for i, q in enumerate(sequence):
        if i:
            page.evaluate(
                """q=>{
              const choose=k=>document.querySelector('#qSel [data-q='+k+']').click()
              if(q==='mid'&&__dbg.quality==='low')for(const k of ['high','ultra','low','extreme','mid','high'])choose(k)
              choose(q)
            }""",
                q,
            )
        page.wait_for_function(READY, timeout=240000)
        for attempt in range(5):
            data = page.evaluate(SAMPLE, q)
            if page.evaluate('!__gate().LN && !__gate().LQ'):
                break
            page.wait_for_function(READY, timeout=240000)
        else:
            raise AssertionError('切換後載入未收斂')
        session.send('HeapProfiler.collectGarbage')
        heap = session.send('Runtime.getHeapUsage')
        metrics = [
            len(requests),
            data.pop('memory'),
            data.pop('programs'),
            round(heap['usedSize'] / 1048576, 2),
            round(heap.get('backingStorageSize', 0) / 1048576, 2),
        ]
        print(start, i, q, metrics, data, errors, flush=True)
        samples.append((q, data, metrics))
    page.close()
    return samples, errors


def software_gl():
    if os.getenv('AUDIT_MESA'):
        return dict(
            env=dict(os.environ, EGL_PLATFORM='surfaceless', LIBGL_ALWAYS_SOFTWARE='1'),
            args=[
                '--use-gl=angle',
                '--use-angle=gl-egl',
                '--ignore-gpu-blocklist',
                '--disable-software-rasterizer',
                '--enable-gpu',
            ],
        )
    return dict(args=['--enable-unsafe-swiftshader', '--js-flags=--expose-gc'])


if __name__ == '__main__':
    with ThreadingHTTPServer(
        ('127.0.0.1', 0), partial(Local, directory=str(ROOT))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=which('chromium'),
            **software_gl(),
        )
        runs = [
            run(browser, server.server_port, q)
            for q in os.getenv('START', 'high low mid ultra extreme').split()
        ]
        direct = {samples[0][0]: samples[0][1] for samples, _ in runs}
        for samples, errors in runs:
            assert not errors, errors
            for q, data, metrics in samples:
                assert not data['err'] and data['rows']
                assert all(row[4] == 3001 for row in data['rows'].values() if row[3])
                assert data['clouds'] == dict(low=0, mid=14, high=14, ultra=19, extreme=24)[q]
                if q in ('high', 'ultra', 'extreme'):
                    assert 'sbh' in data['rows'] and 'oakq' in data['rows']
                    assert data['rows']['sbh'][-1] == 3 * dict(high=44156, ultra=77274, extreme=176624)[q]
                assert data['shadow'][1] == dict(low=32, mid=55, high=55, ultra=72, extreme=108)[q]
                assert (
                    data['fog'] == dict(low=0.005, mid=0.005, high=0.00376, ultra=0.00325, extreme=0.0028)[q]
                )
                if q in direct:
                    assert data == direct[q], (q, data, direct[q])
            if len(samples) >= 17:
                for (_, _, a), (_, _, b) in zip(samples[-10:-5], samples[-5:]):
                    # 請求、GPU 物件與著色程式逐項相等。另容許少量測試紀錄和 JIT 差異。
                    assert a[:3] == b[:3], (a, b)
                    assert b[3] <= a[3] + 2 and b[4] <= a[4] + 2, (a, b)
