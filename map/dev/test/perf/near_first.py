"""冷快取測高切超高。傳入對照版 hqx.mjs 路徑，標準輸出每列一筆 JSON。"""
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from quality import Local, PROBE, READY, ROOT, scripts, software_gl, sync_playwright

SITES = {'gate': [470, 243, 99], 'meadow': [407, 239, -42]}
SETUP = """([x,y,a])=>{
  const d=__dbg, r=d.renderer, draw=r.render
  d.teleport(x,y)
  d.cam.yaw=d.P.head=a*Math.PI/180
  d.cam.pitch=.23
  r.render=()=>{}
  d.frame(24)
  r.render=draw
  d.frame(1)
  r.getContext().finish()
}"""
# 只量換入近景的幀。主相機要有通過深度測試的樣本，陰影和倒影不算。
MEASURE = """async()=>{
  const d=__dbg, r=d.renderer, gl=r.getContext(), direct=r.renderBufferDirect, draw=r.render
  const started=performance.now(), lt=[], files=[], queries=[]
  let first, model, last=0
  const observer=new PerformanceObserver(list=>{
    for(const e of list.getEntries()) if(e.startTime>=started)lt.push(e.duration)
  })
  observer.observe({entryTypes:['longtask']})
  r.renderBufferDirect=function(cam,scene,geometry,mat,obj,group){
    if(first || cam!==d.camera || !(obj.count??1) ||
       !/^(TAc|FRc|SBc|HTc|A08n|A09n|A21[ABC]n)_c[.]jpg$/.test(mat.map?.name))
      return direct.apply(this,arguments)
    const q=gl.createQuery()
    gl.beginQuery(gl.ANY_SAMPLES_PASSED,q)
    direct.apply(this,arguments)
    gl.endQuery(gl.ANY_SAMPLES_PASSED)
    queries.push([q,mat.map.name])
  }
  const original=window.fetch
  window.fetch=async(...args)=>{
    const response=await original(...args)
    if(String(args[0]).includes('m/hqx/'))files.push(String(args[0]))
    return response
  }
  const delay=ms=>new Promise(ok=>setTimeout(ok,ms))
  async function sample(){
    d.frame(1)
    gl.finish()
    const elapsed=performance.now()-started
    if(!queries.length)return
    await delay(10)
    const hit=queries.find(([q])=>gl.getQueryParameter(q,gl.QUERY_RESULT))
    if(hit){first=elapsed;model=hit[1]}
  }
  document.querySelector('#qSel [data-q=ultra]').click()
  do{
    await delay(80)
    if(!first && window.swaps09 && last!==window.swaps09){
      last=window.swaps09
      await sample()
    }else{
      r.render=()=>{}
      d.frame(1)
      r.render=draw
    }
    if(performance.now()-started>180000 || RC_HQ.failed)throw Error(JSON.stringify(RC_HQ))
  }while(!RC_HQ.ready || files.length<36)
  if(!first)await sample()
  const end=performance.now()-started
  await delay(100)
  return {first,model,end,lt,count:files.length,unique:new Set(files).size}
}"""


def trial(browser, port, view, path):
    page = browser.new_page(viewport={'width': 480, 'height': 270})
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    hook = 'source.current = model'
    source = path.read_text()
    assert source.count(hook) == 1
    source = source.replace(hook, 'if(model)window.swaps09=(window.swaps09||0)+1;' + hook)
    page.route('**/hqx.mjs*', lambda r: r.fulfill(body=source, content_type='application/javascript'))
    page.add_init_script(PROBE + """
      let seed=137
      Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
      Date.now=()=>1800000000000
    """)
    page.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&q=high',
              wait_until='domcontentloaded', timeout=180000)
    page.wait_for_function(READY, polling=100, timeout=240000)
    page.wait_for_timeout(2200)
    page.evaluate(SETUP, SITES[view])
    cdp = page.context.new_cdp_session(page)
    cdp.send('Network.enable')
    cdp.send('Network.emulateNetworkConditions', dict(
        offline=False, latency=10, downloadThroughput=2500000, uploadThroughput=2500000))
    result = page.evaluate(MEASURE)
    page.close()
    assert result.get('first') and result['count'] == result['unique'] == 36, result
    return result


if __name__ == '__main__':
    versions = {'base': Path(sys.argv[1]), 'candidate': Path(__file__).resolve().parents[2] / 'render/hqx.mjs'}
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as http, sync_playwright() as pw:
        threading.Thread(target=http.serve_forever, daemon=True).start()
        for n in range(1, 6):
            for view in SITES:
                for name in (versions if n % 2 else reversed(versions)):
                    b = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
                    result = trial(b, http.server_port, view, versions[name])
                    print(json.dumps([view, name, n, result]), flush=True)
                    b.close()
