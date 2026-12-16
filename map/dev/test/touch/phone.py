"""手機觸控回歸。依賴同 smoke.py。加 --out 目錄輸出實景截圖。"""
import argparse
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--out', type=Path)
args = parser.parse_args()


def check(page, width, height):
    page.set_viewport_size(dict(width=width, height=height))
    page.wait_for_timeout(200)
    evaluate = page.evaluate
    cdp = page.context.new_cdp_session(page)

    def game(code):
        return evaluate('code=>window.touchProbe(code)', code)

    def shot(name):
        if args.out:
            page.screenshot(path=args.out / f'{width}-{name}.png')

    def tap(selector):
        page.locator(selector).first.tap(timeout=30000)

    def send(kind, *points):
        cdp.send('Input.dispatchTouchEvent', dict(type='touch' + kind, touchPoints=[
            dict(x=x, y=y, id=i+1) for i, (x, y) in enumerate(points)]))

    def center(selector):
        box = page.locator(selector).first.bounding_box()
        return box['x']+box['width']/2, box['y']+box['height']/2

    def drag(source, target):
        x, y = center(source)
        a, b = center(target)
        send('Start', (x, y))
        for n in range(1, 6):
            send('Move', (x+(a-x)*n/5, y+(b-y)*n/5))
        send('End')

    # 檢查中心點確實按得到，不能只看元素存在。
    def hittable(selectors):
        for selector in selectors.split(','):
            assert page.locator(selector).first.evaluate("""n=>{
              const r=n.getBoundingClientRect()
              return r.top>=0 && r.left>=0 && r.bottom<=innerHeight && r.right<=innerWidth &&
                n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            }"""), selector

    print(width, '任務、搖桿與雙指繞鏡')
    game('talkCam(1);cam.yaw=P.head;cam.dist=5;__dbg.frame();drawMinimap()')
    hittable('#joy,#tAtk,#tUse,#tBlk,#tHvy,#tLck,#tJump,#tDge,#rcPartyOpen,#mmc,#skBar .pg,.rcq-track,#rcGold')
    assert '距低潮' in page.inner_text('.rcq-track')
    before = page.inner_text('.rcq-track')
    page.wait_for_function("text=>document.querySelector('.rcq-track').innerText!==text", arg=before, timeout=3500)
    shot('hud')
    tap('#rcPartyOpen')
    tap('#rcParty [data-x]')
    assert evaluate('rcParty.hidden && !window.RC_MODAL')
    tap('.rcq-track')
    tap('.rcq-book header button')
    y = int(height*.53)
    yaw = game('cam.yaw')
    send('Start', (60, y), (120, y))
    shift = min(320, round(width*.55))
    send('Move', (60+shift, y), (120+shift, y))
    assert game('FREE.on && Math.abs(FREE.yaw)>2 && !CB.atk && !CB.lock')
    assert game('cam.yaw') == yaw
    game('__dbg.frame()')
    shot('face')
    send('End')
    assert game('!FREE.on && !!FREE.yaw')
    game('for(let i=0;i<36;i++)step(1/30)')
    assert game('!FREE.yaw && !FREE.pitch')
    send('Start', (60, y), (120, y))
    send('Cancel')
    assert not game('FREE.on')
    # 先碰場景再推搖桿，兩根手指不能共用第一個座標。
    a, b = center('#joy')
    send('Start', (210, y))
    send('Start', (210, y), (a, b))
    send('Move', (250, y), (a, b-35))
    assert game('cam.yaw') != yaw
    assert game('!FREE.on && jv.y<-.5 && Math.abs(jv.x)<.1')
    send('End')
    assert game('!jv.x && !jv.y')
    print(width, '技能窗、拖放、交換與清空')
    tap('#skBar .pg')
    if page.locator('#skWin [data-learn="cleave"]').count():
        tap('#skWin [data-learn="cleave"]')
    icon = '#skWin .got[data-k="cleave"] .ic'
    first, last = '#skBar [data-i="0"]', '#skBar [data-i="7"]'
    hittable(','.join([icon, first, last]))
    drag(icon, last)
    assert game("HB[7]?.id==='cleave' && !HB[0]")
    drag(last, first)
    assert game("HB[0]?.id==='cleave' && !HB[7]")
    drag(first, icon)
    assert game('!HB[0]')
    tap(icon)
    tap(first)
    assert game("HB[0]?.id==='cleave'")
    shot('skill')
    tap('#skWin [data-x]')
    print(width, '商店、特寫與對話')
    game("teleport(515.3,214.2);findNear();FREE.yaw=0;__dbg.frame(2)")
    page.wait_for_function("window.touchProbe('npcNear')==='selene'", timeout=30000)
    assert page.is_visible('#prompt')
    tap('#tUse')
    assert game("SHOP.npc==='selene'")
    game('updatePrompt()')
    assert not page.is_visible('#prompt')
    game('talkCam(1);talkCam(0);camera.updateMatrixWorld();updateGround();renderer.render(scene,camera)')
    hittable('#rcPanel header button,#rcPanel .row button')
    assert evaluate("['#rcPanel','#rcPanel .body'].every(s=>{const n=document.querySelector(s);return n.scrollWidth<=n.clientWidth})")
    shot('shop')
    tap('#rcPanel header button')
    game('updatePrompt()')
    assert page.is_visible('#prompt')
    game("talkCam(1);QUI.chat('瑟琳',['信封上的字還看得清嗎？'.repeat(5),'沿著郵路走。']);talkCam(1);talkCam(0);renderer.render(scene,camera)")
    tap('.rcq-go')
    assert '信封' in page.inner_text('.rcq-modal')
    shot('talk')
    for _ in range(4):
        if not page.locator('.rcq-modal[open]').count():
            break
        page.wait_for_timeout(400)  # 每句有 350 ms 防連點
        tap('.rcq-go')
    assert not page.locator('.rcq-modal[open]').count()
    print(width, '倒下、重生與錢袋')
    game('CB.dead=true;CB.deathInfo={lost:12,gold:123};showRevive()')
    hittable('#rcRevive button')
    assert '15 分鐘' in page.inner_text('#rcRevive')
    shot('revive')
    tap('#rcRevive button')
    assert not game('CB.dead')
    # 監聽實際繪字，確認小圖符號、大圖金額與過期後消失。
    game('''window.drawBag=()=>{
      const text=[],fill=mx.fillText
      mx.fillText=function(t,...args){if(t==='金'||t.startsWith('錢袋 '))text.push(t);fill.call(this,t,...args)}
      try{drawMinimap()}finally{mx.fillText=fill}
      return text
    }''')
    assert game('__inv.INV.P.bag={x:261,y:221,gold:123,until:Date.now()+900000};drawBag()') == ['金']
    tap('#mmc')
    assert '錢袋 123 金・剩 15 分' in game('drawBag()')
    hittable('#mm.big #bMm,#mm.big canvas')
    shot('map')
    tap('#bMm')
    assert game('!mmBig')
    assert not game('__inv.INV.P.bag.until=0;drawBag()')
    assert not game('mmBagGet()')
    # 共用同一角色，直橫向各買一款。
    game('INV.gain(40,[]);teleport(603.7,286.2);findNear();__dbg.frame(2)')
    tap('#tUse')
    tap('#rcPanel [data-tab=purchase]')
    sword = 'steel' if width < height else 'copper'
    tap(f'#rcPanel [data-a=buySword][data-id={sword}]')
    assert '已放入背包' in page.inner_text('#rcPanel .say')
    hittable('#rcPanel header button,#rcPanel .say')
    shot('sword')
    tap('#rcPanel header button')
    cdp.detach()


with ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True, has_touch=True)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("""localStorage.rc_cid='touch'
      localStorage.rc_quest_act1_touch=JSON.stringify({version:1,quest:'03',step:4,count:0,flags:{},completed:['01','02']})
      const start=Date.now()
      Date.now=()=>start-start%480000+260000+(new Date().getTime()-start)""")
    files = smoke.scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low'
    html = (smoke.ROOT/'map/index.html').read_text().replace('window.__ok=true;', 'window.touchProbe=s=>eval(s);window.__ok=true;')
    page.route(url, lambda r: r.fulfill(body=html, content_type='text/html'))
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function("""()=>{if(!window.__dbg)return false
      __dbg.manual(true)
      return __dbg.heroActs?.Idle && __dbg.sceneryReady && window.__inv && document.querySelector('#rcPartyOpen') &&
        document.querySelector('.rcq-track') && !document.querySelector('#load')}""", timeout=150000)
    check(page, 390, 844)
    check(page, 844, 390)
    assert not errors, errors
    browser.close()
    server.shutdown()
