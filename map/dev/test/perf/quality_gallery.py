"""五檔、四景同鏡位截圖與同步繪製量測。使用方式見 dev/docs/t172b。"""

import argparse
import base64
import json
import threading
from pathlib import Path
from shutil import which

from quality import (
    Local,
    ROOT,
    PROBE,
    READY,
    scripts,
    sync_playwright,
    ThreadingHTTPServer,
    partial,
    software_gl,
)

sites = [
    ['town', 560, 236, 210, 0.19],
    ['field', 407, 239, -42, 0.18],
    ['tower', 585, 352, 24, -0.14],
    ['river', 635, 224, 70, 0.23],
]


def gpu_cost(page, tier, site):
    """用驅動的計時查詢量指定物件。只在診斷模式執行，與全幀計時分開。"""
    page.evaluate(
        """kind=>{
      const ex=gl.getExtension('EXT_disjoint_timer_query_webgl2')
      if(!ex)throw Error('此裝置不提供 WebGL 計時查詢')
      const list=kind==='tower'?[d.scene.getObjectByName('月環雲隙光')]:
        d.scene.children.filter(o=>o.material?.uniforms?.tW)
      const queries=[]
      gl.getParameter(ex.GPU_DISJOINT_EXT)
      for(const m of list){
        const before=m.onBeforeRender,after=m.onAfterRender
        m.savedBefore=before;m.savedAfter=after
        m.onBeforeRender=function(...args){
          const q=gl.createQuery()
          queries.push(q)
          // 軟體驅動會延後真正的光柵化，查詢前後要排空佇列。
          gl.finish()
          gl.beginQuery(ex.TIME_ELAPSED_EXT,q)
          if(window.enabled)before.apply(this,args)
        }
        m.onAfterRender=function(...args){
          gl.finish()
          gl.endQuery(ex.TIME_ELAPSED_EXT)
          after.apply(this,args)
        }
      }
      window.gpuReady=()=>queries.every(q=>gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))
      window.gpuRead=()=>{
        if(gl.getParameter(ex.GPU_DISJOINT_EXT))throw Error('計時中斷')
        const times=queries.map(q=>gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
        for(const q of queries)gl.deleteQuery(q)
        queries.length=0
        return [times,gl.getError()]
      }
      window.gpuRestore=()=>{for(const m of list){
        m.onBeforeRender=m.savedBefore
        m.onAfterRender=m.savedAfter
        delete m.savedBefore;delete m.savedAfter
      }}
    }""",
        site,
    )
    try:
        states = (
            [True] * 5
            if site == 'tower'
            else [False, True, True, False, False, True, True, False, False, True]
        )
        for on in states:
            page.evaluate('on=>{window.enabled=on;step172()}', on)
            page.wait_for_function('gpuReady()', polling=30)
            times, err = page.evaluate('gpuRead()')
            assert not err and times
            print(tier, site, 'on' if on else 'off', times, flush=True)
    finally:
        page.evaluate('gpuRestore()')


def run(browser, s, q, out, compare=False, timers=False):
    errors = []
    p = browser.new_page(viewport={'width': 800, 'height': 450})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on(
        'console',
        lambda m: (
            errors.append(m.text[:1400])
            if m.type == 'error' or '回退' in m.text or '失敗' in m.text or '細分' in m.text
            else None
        ),
    )
    files = scripts()
    for url in files:
        p.route(url, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    p.add_init_script(
        PROBE
        + """let seed169=137;Math.random=()=>((seed169=Math.imul(seed169,1664525)+1013904223>>>0)/4294967296);Date.now=()=>1800000000000"""
    )
    p.add_init_script("""new MutationObserver((list,observer)=>{
      if(document.querySelector('#load.out')){window.reveal=performance.now();observer.disconnect()}
    }).observe(document,{subtree:true,attributes:true,attributeFilter:['class']})""")
    p.goto(
        f'http://127.0.0.1:{s.server_port}/map/index.html?go&mp=0&q={q}',
        wait_until='domcontentloaded',
        timeout=240000,
    )
    e = p.evaluate
    wait = lambda: p.wait_for_function(READY, polling=150, timeout=300000)
    wait()
    ready = e("""()=>{
      const files=performance.getEntriesByType('resource').filter(f=>f.name.includes('/m/hqx/'))
      return [performance.now(),RC_HQ,reveal,files.length,files.length?Math.min(...files.map(f=>f.startTime)):null,files.reduce((n,f)=>n+f.encodedBodySize,0)]
    }""")
    print(q, 'ready', ready)
    assert not ready[1]['failed']
    if q in ('ultra', 'extreme'):
        assert ready[3] == 36 and ready[4] >= ready[2], ready
    else:
        assert ready[3] == 0, ready
    p.wait_for_timeout(2000)
    wait()
    e(
        """()=>{window.d=__dbg;d.setTide('mid',true);window.r=d.renderer;window.gl=r.getContext();window.px=new Uint8Array(4)
 window.step172=()=>{const t=performance.now();d.frame(1,0);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);return performance.now()-t}
 }"""
    )
    sess = p.context.new_cdp_session(p)
    bank = ['bank', 649, 231, 42, 0.18]
    route = [sites[2], bank] if timers else sites + ([bank] if compare else [])
    for site in route:
        e(
            """([k,x,y,yaw,pitch])=>{d.teleport(x,y);d.cam.yaw=d.P.head=yaw*Math.PI/180;d.cam.pitch=pitch;const draw=r.render;r.render=()=>{};try{d.frame(24)}finally{r.render=draw}}""",
            site,
        )
        # 只在轉場時略過鏡頭平滑的繪製。暖機與三次計時均繪製完整場景並讀回像素。
        wait()
        e('step172()')
        wait()
        if timers:
            gpu_cost(p, q, site[0])
            assert not errors, errors
            continue
        vals = e(
            """()=>{const ms=[step172(),step172(),step172()];return {ms,quality:d.quality,err:gl.getError(),fog:d.scene.fog.density,shadow:d.scene.children.find(x=>x.isDirectionalLight).shadow.map?.width,tex:textureMiB(),...r.info.memory,...r.info.render,hero:d.P.X,photo:r.domElement.toDataURL('image/jpeg',.93)}}"""
        )
        assert vals['quality'] == q and vals['triangles'] and not vals['err'] and not errors, errors
        (out / f'{q}-{site[0]}.jpg').write_bytes(base64.b64decode(vals.pop('photo').split(',')[1]))
        sess.send('HeapProfiler.collectGarbage')
        h = sess.send('Runtime.getHeapUsage')
        print(
            q,
            site[0],
            json.dumps(
                vals
                | {'heap': h['usedSize'] // 1048576, 'external': h.get('backingStorageSize', 0) // 1048576}
            ),
        )
        if compare and site[0] in ('bank', 'tower') and q in ('extreme', 'ultra'):
            # 只切換該項效果，保持幾何、光照、潮位及動畫時計不動。
            e(
                """kind=>{
              const rays=d.scene.getObjectByName('月環雲隙光')
              const water=d.scene.children.filter(o=>o.material?.uniforms?.tW)
              const resolve=water[0].onBeforeRender
              window.toggle172=on=>{
                if(kind==='tower')rays.material.visible=on
                else for(const o of water)o.onBeforeRender=on?resolve:()=>{}
              }
            }""",
                site[0],
            )
            for on in [False, True, True, False, False, True]:
                e('toggle172(' + json.dumps(on) + ')')
                res = e(
                    """()=>{const ms=step172(),u=d.scene.children.find(o=>o.material?.uniforms?.tW).material.uniforms
                  return {ms,calls:r.info.render.calls,mirror:u.mirrorTier.value,err:gl.getError(),
                    photo:r.domElement.toDataURL('image/jpeg',.96)}}"""
                )
                assert not res['err'] and not errors, errors
                if site[0] == 'bank':
                    assert res['mirror'] == (2 if q == 'extreme' else 1) * on
                suffix = 'on' if on else 'off'
                (out / f'{q}-{site[0]}-{suffix}.jpg').write_bytes(
                    base64.b64decode(res.pop('photo').split(',')[1])
                )
                print(q, site[0], suffix, res)
    p.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('tiers', nargs='*', default=['low', 'mid', 'high', 'ultra', 'extreme'])
    parser.add_argument('--compare', action='store_true')
    parser.add_argument('--timers', action='store_true', help='只量塔光與河面繪製指令')
    args = parser.parse_args()
    if args.timers:
        args.tiers = [q for q in args.tiers if q in ('ultra', 'extreme')]
        if not args.tiers:
            parser.error('計時需指定超高或極限')
    args.out.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(
        ('127.0.0.1', 0), partial(Local, directory=str(ROOT))
    ) as s, sync_playwright() as pw:
        threading.Thread(target=s.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        for q in args.tiers:
            run(b, s, q, args.out, args.compare, args.timers)
        b.close()
