"""由儲存庫根目錄執行。THREE 指向 three@0.128.0 的套件目錄。"""
import base64, os, sys, subprocess, tempfile, threading
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from shutil import which
ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'map/dev/out'
class Local(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def translate_path(self,path):
        path=super().translate_path(path)
        rel=Path(path).relative_to(Path.cwd())
        if rel.parts[:1]==('three',):
            return str(Path(os.environ['THREE']).joinpath(*rel.parts[1:]))
        return str(ROOT/rel)
def run(task):
    with ThreadingHTTPServer(('127.0.0.1',0),Local) as srv, sync_playwright() as pw:
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
        p=b.new_page()
        p.on('pageerror',lambda e:print(e.stack,flush=True))
        p.on('console',lambda m:print(m.text[:500],flush=True) if m.type!='warning' else None)
        p.goto(f'http://127.0.0.1:{srv.server_port}/map/dev/test/wolf/studio.html')
        p.wait_for_function('!!window.rig',timeout=15000)
        # 使用正式版的掃掠、身體五點與可站面檢查，攝影棚只提供簡化地形及障礙物。
        source=(ROOT/'map/dev/combat/combat.js').read_text()
        start=source.index('const MOBPTS=')
        end=source.index('return w}',source.index('function mobSweep(',start))+len('return w}')
        p.add_script_tag(content="""(()=>{
            const STEP=.6,MOBS=[],slopeAt=()=>0,waterAt=()=>0,gridH=()=>0,walkTop=()=>0
            const blocked=(x,y)=>window.obstacle?.(x,y)??false
        """+source[start:end]+";window.sweep=mobSweep})()")
        task(p)
        b.close()
        srv.shutdown()
def film(page,mode,frames,output):
    page.evaluate("""async mode=>{
      const m=await import('./'+mode[0]+'.mjs')
      window.draw=await m[mode[1]](rig)
    }""",mode)
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(frames):
            jpg=base64.b64decode(page.evaluate('i=>draw(i)',i))
            (Path(tmp)/f'{i:05}.jpg').write_bytes(jpg)
            if i%60==0: print(output,i,flush=True)
            if os.getenv("FRAMES") and i%30==5:
                (Path(os.environ["FRAMES"])/f"{output}{i}.jpg").write_bytes(jpg)
        text='drawtext=fontcolor=white:fontsize=19:x=1010:y=15:text='
        graph=(f'[0:v]split[a][b];[a]{text}1x[n];'
               f'[b]setpts=2*PTS,{text}0.5x[s];[n][s]concat=n=2:v=1:a=0,fps=60[out]')
        subprocess.run(['ffmpeg','-v','error','-y','-framerate','60','-i',tmp+'/%05d.jpg',
            '-filter_complex',graph,'-map','[out]','-c:v','libx264','-preset','veryfast',
            '-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/(output+'.mp4'))],check=True)
if __name__=='__main__':
    if sys.argv[1]=='verify':
        def check(p):
            rows=p.evaluate('''async()=> (await import('./verify.mjs')).verify(rig)''')
            for row in rows: print(row)
            assert len(rows)==4 and all(r['pass'] for r in rows)
        run(check)
    elif sys.argv[1]=='measure':
        import json
        def measure(p):
            fine,coarse=p.evaluate('''async()=>{
                const {measure}=await import('./measure.mjs')
                return [measure(rig),measure(rig,240)]
            }''')
            for n,c in fine['clips'].items():
                delta=abs(c['speed']-coarse['clips'][n]['speed'])/c['speed']
                print(n,c['speed'],round(delta*100,2),'%')
                assert delta < .05 and len(c['feet'])==4 and c['speed']>0
                assert all(f['count']>20 and f['p05']<=f['speed']<=f['p95'] for f in c['feet'].values())
            (OUT/'wolf_support.json').write_text(json.dumps(fine,indent=2)+'\n')
        run(measure)
    elif sys.argv[1]=='check-move':
        run(lambda p:print(p.evaluate("async()=> (await import('./move.mjs')).checkMotion(rig)")))
    elif sys.argv[1]=='check-attack':
        run(lambda p:print(p.evaluate("async()=> (await import('./attack.mjs')).checkAttack(rig)")))
    elif sys.argv[1]=='attack':
        run(lambda p:film(p,['attack','attacks'],672,'wolf_attacks'))
    elif sys.argv[1]=='check-chase':
        run(lambda p:print(p.evaluate("async()=> (await import('./chase.mjs')).inspect(rig)")))
    elif sys.argv[1]=='chase':
        run(lambda p:film(p,['chase','chase'],201,'wolf_chase'))
    elif sys.argv[1]=='move':
        run(lambda p:film(p,['move','movement'],600,'wolf_move'))
    elif sys.argv[1]=='blind':
        run(lambda p:film(p,['film','blind'],720,'wolf_blind'))
    else:
        raise SystemExit('請指定 blind、measure、verify、move、check-move、chase、check-chase、attack 或 check-attack')
