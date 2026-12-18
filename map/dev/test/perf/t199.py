"""PC 新訪客冷啟。從 map/ 執行 python3 dev/test/perf/t199.py 輸出目錄 high-50 extreme-8。"""
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from startup import Server, configure, smoke
from quality import software_gl

INIT = """(()=>{
 let seed=199
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 performance.setResourceTimingBufferSize(6000)
 const m=window.test199={progress:[]}, now=()=>Math.round(performance.now())
 let last
 const timer=setInterval(()=>{
   const l=document.getElementById('load')
   if(l&&!l.classList.contains('out')){
     const t=['lmsg','lstats'].map(k=>document.getElementById(k)?.textContent).join(' ')
     if(last!==t)m.progress.push([now(),last=t])
   }
   if(window.__mpHost && !__mpHost.ccMode && localStorage.rc_name && !window.RC_MODAL){
     m.ready=now()
     clearInterval(timer)
   }
 },100)
 addEventListener('click',e=>{if(['bStart','ccGo'].includes(e.target.id))m[e.target.id]=now()},true)
 new MutationObserver(()=>{
   const l=document.getElementById('load')
   if(!m.title && document.querySelector('#bStart:enabled'))m.title=now()
   if(!m.creator && l?.classList.contains('out'))m.creator=now()
   if(!m.transition && document.querySelector('#ccUI.out'))m.transition=now()
 }).observe(document,{attributes:true,childList:true,subtree:true})
})()"""


def run(ctx, port, case, out):
    q, speed = case.split('-')
    p = ctx.new_page()
    p.set_default_timeout(650000)
    c = ctx.new_cdp_session(p)
    c.send('Network.enable')
    c.send('Network.emulateNetworkConditions', dict(offline=False,latency={'8':80,'20':60,'50':40}[speed],
           downloadThroughput=int(speed)*125000,uploadThroughput=625000))
    rows, errors = {}, []
    def start(e):
        if e['request']['url'].startswith('http'):
            rows[e['requestId']] = dict(url=urlsplit(e['request']['url']).path,t=e['timestamp'],parts=[])
    def chunk(e):
        r = rows.get(e['requestId'])
        if r and e['encodedDataLength']:
            r['parts'].append((e['timestamp'],e['encodedDataLength']))
    def done(e):
        r = rows.get(e['requestId'])
        if r:
            r.update(end=e['timestamp'],size=e['encodedDataLength'])
    c.on('Network.requestWillBeSent',start)
    c.on('Network.dataReceived',chunk)
    c.on('Network.loadingFinished',done)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
    p.add_init_script(INIT)
    p.goto(f'http://127.0.0.1:{port}/map/index.html?mp=0&q={q}',wait_until='domcontentloaded')
    p.click('#bStart')
    p.wait_for_function('!!test199.creator',polling=100)
    print(case, '創角',p.evaluate('test199.creator'),errors[:2],flush=True)
    p.fill('#ccName','艾柏旅人')
    p.click('#ccGo')
    p.wait_for_function('!!test199.ready',polling=100)
    result=p.evaluate('''()=>({...test199,q:__dbg.quality,hq:RC_HQ,origin:[__dbg.P.X,__dbg.P.Y]})''')
    p.keyboard.down('w')
    p.wait_for_function('([x,y])=>Math.hypot(__dbg.P.X-x,__dbg.P.Y-y)>.05',arg=result['origin'],timeout=60000)
    p.keyboard.up('w')
    start=next(iter(rows.values()))['t']
    cutoff=start+result['ready']/1000
    wire=[]
    for r in rows.values():
        if r['t']>cutoff:
            continue
        size=r['size'] if r.get('end',float('inf'))<=cutoff else sum(b for t,b in r['parts'] if t<=cutoff)
        wire.append([r['url'],size,round((r['t']-start)*1000),round((r['end']-start)*1000) if 'end' in r else None])
    result.update(errors=errors,wire=sorted(wire,key=lambda x:-x[1]),total=sum(r[1] for r in wire))
    print(case,{k:v for k,v in result.items() if k not in ('wire','progress')},flush=True)
    (out/(case+'.json')).write_text(json.dumps(result,ensure_ascii=False))
    assert not errors and result['q']==q and not result['hq']['failed']


if __name__=='__main__':
    root=Path(os.getenv('GAME_ROOT',smoke.ROOT))
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Server,directory=str(root))) as srv,sync_playwright() as pw:
        configure(srv,root/'map/index.html')
        if os.getenv('TEST_ORDER'):
            # 只改本機伺服器回應。比較近樹第二段與高模提早入列，保留近處 NPC。
            needle = rb"if(/^m\/hq\//.test(lab)&&QN==='mid'||"
            assert srv.html.count(needle)==1
            srv.html=srv.html.replace(needle,needle+rb"CCMODE&&/^(m\/hq\/|m\/(TAc|FRc)$|g\/npc_(gavin|selene|maud|kyle)\.)/.test(lab)||")
        if os.getenv('NO_DRAW'):
            srv.html=srv.html.replace(b'let MANUAL=false;',b'let MANUAL=false;renderer.render=()=>{};')
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        for case in sys.argv[2:]:
            with pw.chromium.launch(executable_path=which('chromium'),**software_gl()) as browser:
                run(browser.new_context(viewport=dict(width=1366,height=768)),srv.server_port,case,out)
