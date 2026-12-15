"""T44 兩個獨立遊戲頁面與 bot。依賴同 mp_test.py，MP_DELAY_MS 預設單向 200。
"""
import json, os, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
PORT = int(os.getenv('MPPORT', '18789'))
DELAY = int(os.getenv('MP_DELAY_MS', '200'))
URL = f'ws://127.0.0.1:{PORT}/room/realmclimb-08'
errors, packets = [], []
files = smoke.scripts()

def open_game(browser, port, name):
    page = browser.new_page(viewport={'width':640,'height':360})
    page.on('console',lambda m:print(m.text[:220]) if m.type=='error' or m.text.startswith('[mp]') else None)
    page.on('pageerror', lambda e: (errors.append(e.stack), print(e.stack[:400])))
    for url in files:
        page.route(url, lambda r:r.fulfill(path=files[r.request.url],content_type='application/javascript'))
    page.route('**/test/fake-supabase/client.js',lambda r:r.fulfill(path=HERE/'fake_client.js',content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body=''))
    page.add_init_script(f"localStorage.rc_name='{name}'")
    page.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&relay={URL}&sbfake=http://127.0.0.1:{PORT}&nopos',wait_until='domcontentloaded')
    page.wait_for_function('window.__dbg?.renderer',timeout=120000)
    page.evaluate('__dbg.renderer.render=()=>{}')
    page.wait_for_function('window.__dbg?.heroActs?.Idle && window.__mobSync?.host && window.__inv?.LOOT && __dbg.MOBS.some(m=>m.sp==="lynx")', timeout=180000)
    page.evaluate("""async()=>{
      const d=window.__dbg
      d.renderer.render=()=>{}
      window.boar=d.MOBS.find(m=>m.net?.id===0)
      window.wolf=d.MOBS.find(m=>m.net?.id===100)
      window.kills=[];window.piles=__inv.LOOT;window.g0=__inv.INV.P.gold
      addEventListener('rc:kill',e=>kills.push({...e.detail,t:Date.now()}))
      window.hp=()=>[boar.cb.hp,boar.cb.st,boar.net.mine,__mobSync.hits,__mobSync.skills]
      window.attack=()=>{d.P.head=Math.atan2(boar.X-d.P.X,boar.Y-d.P.Y);d.CB.target=boar;return d.trySkill('quake')}
      if(d.MOBS.some(m=>m.sp==='lynx'&&m.net))throw Error('夜鉤猞不得共享')
    }""")
    print('頁面就緒',name,page.evaluate('__mobSync.me'))
    return page

def watch():
    for line in bot.stdout:
        if line.startswith('RX '):
            data=json.loads(line[3:]).get('d') or {}
            if data.get('w44'): packets.append(data['w44'])

def send(**fields):
    bot.stdin.write(json.dumps(fields)+'\n')
    bot.stdin.flush()

def run(b, port):
    a=open_game(b,port,'主控')
    z=open_game(b,port,'隊友')
    aid=a.evaluate('__mobSync.me')
    z.wait_for_function('id=>__mobSync.host===id&&boar.net.seen&&wolf.net.seen',arg=aid)
    send(s=[470,243,6,0,'Idle',0,1,0,0],b44=[1,0,0,1],e44=[],d44=[])
    a.evaluate("""()=>{
       __dbg.teleport(250,385)
       const {P}=__dbg
       Object.assign(boar,{X:P.X,Y:P.Y-3.7,y:P.y,v1:0})
       Object.assign(boar.cb,{st:'stag',t:0,stagD:60,immune:60,agg:true})
    }""")
    z.evaluate('__dbg.teleport(250,385)')
    z.wait_for_function("boar.cb.st==='stag'&&boar.net.left<=0.1&&Math.abs(boar.Y-__dbg.P.Y)<5")
    # 主控身旁的野豬保持靜止，非主控端故意重疊，不能透過分離或轉向修正移動野豬。
    z.wait_for_function('boar.net.follow && boar.cb.capW && Math.hypot(boar.X-boar.net.goalX,boar.Y-boar.net.goalY)<.001')
    gap,drift=z.evaluate("""async()=>{
        const {P}=__dbg,m=boar,c=m.cb,fx=Math.sin(m.head),fy=Math.cos(m.head)
        const x=m.X,y=m.Y,h=m.head
        P.X=x+.08*fy;P.Y=y-.08*fx;P.y=m.y
        let drift=0
        for(let i=0;i<18;i++){
            await new Promise(requestAnimationFrame)
            drift=Math.max(drift,Math.hypot(m.X-x,m.Y-y,m.head-h))
        }
        const dx=P.X-x,dy=P.Y-y,t=Math.max(-c.capB,Math.min(c.capF,dx*fx+dy*fy))
        return [Math.hypot(dx-t*fx,dy-t*fy)-c.capW-.36,drift]
    }""")
    print('非主控端分離後主角間距、野獸漂移',gap,drift)
    assert gap>=-.021 and drift<.001
    z.evaluate('__dbg.teleport(250,385)')
    print('初始',a.evaluate('hp()'),z.evaluate('hp()'))
    for p in (a,z): assert p.evaluate('attack()')
    time.sleep(2)
    for p in (a,z): p.wait_for_function('__mobSync.hits>=1 && __mobSync.skills>=1 && boar.net.book.size===2',timeout=12000)
    h=a.evaluate('hp()')
    print('雙人命中',h,z.evaluate('hp()'))
    assert h[0]==z.evaluate('boar.cb.hp')==160-h[2]-z.evaluate('boar.net.mine')
    # 每隻共享野獸一列（野豬＋灰狼數量隨 SPAWN 調整，12-15 加怪後 27 隻）
    shared=a.evaluate('__dbg.MOBS.filter(m=>m.net).length')
    assert packets and len(packets[-1])==shared==z.evaluate('__dbg.MOBS.filter(m=>m.net).length'),(len(packets[-1]),shared)
    # bot 只有施法事件，沒有傷害帳；重播不得再對野豬扣血。
    names='cleave dash quake flurry pierce kick judge reap wall blade fire heal warcry blink missile'.split()
    send(b44=[2,0,0,1],e44=[[i+1,'s',k,250,385,3.14,250,385] for i,k in enumerate(names)])
    for p in (a,z):
        p.wait_for_function('__mobSync.skills>=16',timeout=6000)
    time.sleep(.8)
    assert all(p.evaluate('boar.cb.hp')==h[0] for p in (a,z))
    print('十五招遠端特效不重扣血')
    for i in range(5):
        if a.evaluate("boar.cb.st==='dead'"): break
        for p in (a,z):
            p.evaluate('()=>{__dbg.CB.skCd.quake=0;__dbg.CB.mp=100;__dbg.CB.gcd=0;return attack()}')
        time.sleep(1.3)
    for p in (a,z):
        print('結算',p.evaluate('[hp(),kills,piles.count(),localStorage.rc_grow]'))
        p.wait_for_function("boar.cb.st==='dead'&&kills.length===1", timeout=8000)
        assert p.evaluate("""()=>{const g=JSON.parse(localStorage.rc_grow)
        // 12-15 擊殺直接入袋：不生成地上的掉落物，金幣已在背包（兩個參戰者各自拿到自己的一份）
        return boar.cb.hp===0&&!!g.exp&&g.kc.boar===1&&piles.count()===0&&__inv.INV.P.gold>g0}""")
    pos='[kills[0].x,kills[0].y]'
    assert a.evaluate(pos)==z.evaluate(pos)
    skew=abs(a.evaluate('kills[0].t')-z.evaluate('kills[0].t'))
    assert skew<DELAY+850,skew
    print('雙端結算相差',skew,'ms')
    # 主控在遠方，也要替另一端跑 AI。只由近身玩家看自己的閃避與傷害。
    a.evaluate("""()=>{
        __dbg.teleport(470,243)
        boar.cb.t=31
        Object.assign(wolf,{X:250,Y:383.1,head:0,v1:0,y:__dbg.gridH(250,383.1)})
        Object.assign(wolf.cb,{agg:true,st:'chase',t:0,cd:1,force:['wolf_snap']})
    }""")
    z.wait_for_function('boar.net.gen===2&&boar.cb.hp===160&&boar.net.mine===0')
    z.wait_for_function('wolf.cb.st==="wind"&&wolf.cb.tel.wolf_snap.visible',timeout=8000)
    z.wait_for_function('__dbg.CB.log.some(e=>e[0]==="hurt")',timeout=6000)
    assert not a.evaluate('__dbg.CB.log.some(e=>e[0]==="hurt")')
    z.evaluate('__dbg.teleport(470,243)')
    print('遠端預警、自己判受擊、重生清帳通過')
    # bot 模擬累計傷害重送與倒序，主控消失後保留這筆未擊殺的帳。
    def damage(v):
        send(b44=[v,0,0,1],d44=[[100,1,v],[0,1,160]])
        time.sleep(.7)
    damage(17)
    z.wait_for_function('wolf.cb.hp===78', timeout=5000)
    damage(9)
    assert a.evaluate('wolf.cb.hp===78 && boar.cb.hp===160')
    # 在接管瞬間檢查，避免下一格 bodyFix 更新紀錄後把漏重設的錯誤遮住。
    z.evaluate("""()=>{
        const m=wolf,n=m.net
        Object.assign(m,{bfOk:true,bfX:-10,bfY:-20,bfH:-30,lpX:-40,lpY:-50})
        let follows=n.follow
        Object.defineProperty(n,'follow',{configurable:true,get(){return follows},set(v){
            if(follows&&!v)window.resetOK=m.bfOk===false&&m.bfX===m.X&&m.bfY===m.Y&&
                m.bfH===m.head&&m.lpX===m.X&&m.lpY===m.Y
            follows=v
        }})
    }""")
    a.close()
    z.wait_for_function('__mobSync.host===__mobSync.me&&!wolf.net.follow',timeout=10000)
    assert z.evaluate('window.resetOK===true'), '接管時未重設碰撞紀錄'
    damage(17)
    assert z.evaluate('wolf.cb.hp')==78
    damage(25)
    z.wait_for_function('wolf.cb.hp===70',timeout=5000)
    gz=z.evaluate('__inv.INV.P.gold')
    damage(95)
    z.wait_for_function('wolf.cb.st==="dead"',timeout=5000)
    time.sleep(.3)
    assert z.evaluate('kills.length===1 && piles.count()===0')
    assert z.evaluate('__inv.INV.P.gold')==gz, '沒出傷害的旁觀者不能拿到戰利品'
    print('換手、重送、未出傷不領獎通過')
    assert not errors,errors[:2]

srv=subprocess.Popen(['node',str(HERE/'fake_server.mjs'),str(PORT)],env=dict(os.environ,MP_DELAY_MS=str(DELAY)))
bot=None
try:
    time.sleep(.6)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(smoke.Local,directory=str(smoke.ROOT))) as hs,sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'), env=dict(os.environ,EGL_PLATFORM='surfaceless',LIBGL_ALWAYS_SOFTWARE='1'),args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding'])
        bot=subprocess.Popen(['node',str(HERE/'bot.mjs'),URL,'觀測員',''],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
        threading.Thread(target=watch,daemon=True).start()
        run(b,hs.server_port)
        b.close()
finally:
    if bot: bot.terminate()
    srv.terminate()
