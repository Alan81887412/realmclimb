"""先從儲存庫根目錄啟動靜態伺服器，再用 Python Playwright 驗證真實網頁。"""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'),
                                 args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 960, 'height': 540})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.set_default_timeout(90000)
    # 以固定間隔推進瀏覽器畫面，讓軟體繪圖也能驗證相同操作。
    page.add_init_script('''window.requestAnimationFrame = cb => window.draw = cb;
    window.tick = ms => { window.stamp = (window.stamp || performance.now()) + ms;
                            draw(stamp) }''')
    page.goto('http://localhost:3000/rebuild/game/?test')
    page.wait_for_function('!!window.test', polling=200)
    print(page.evaluate('''() => ({ms:performance.now(), ...test.renderer.info.render})'''))
    folder = Path(__file__).resolve().parents[1] / 'work'
    folder.mkdir(exist_ok=True)
    page.screenshot(path=folder / 'city.png')
    page.keyboard.down('w')
    page.keyboard.down('c')
    page.evaluate('tick(200)')
    assert 222 < page.evaluate('test.p.y') < 222.5
    page.keyboard.up('c')
    page.keyboard.down('Shift')
    page.keyboard.press('Space')
    page.evaluate('tick(200)')
    assert page.evaluate('test.p.sprint && test.p.h>6.7 && test.p.st<100')
    page.keyboard.up('Shift')
    page.keyboard.up('w')
    page.evaluate('tick(240);tick(240)')
    assert page.evaluate('test.p.grounded && test.p.h===6')
    page.mouse.move(300,200)
    page.mouse.down()
    page.mouse.move(500,250)
    page.mouse.up()
    page.evaluate('tick(100)')
    assert page.evaluate('test.camera.position.x < test.p.x-1')
    page.evaluate('''async () => {
      const {ground}=await import('./world.mjs')
      Object.assign(test.p,{x:446,y:245,h:ground(446,245),facing:-Math.PI/2})
      test.setView(-Math.PI/2,.32,5)
      tick(100)
    }''')
    print(page.evaluate('test.renderer.info.render'))
    page.screenshot(path=folder / 'meadow.png')
    assert page.locator('#region').inner_text() == '梅朵原'
    page.keyboard.press('j')
    page.evaluate('tick(100)')
    assert page.evaluate('test.p.atk.code===0')
    for row in page.evaluate("async()=> (await import('./tests/feet.mjs')).measure()"):
        print(row)
        assert row['count']>600 and row['slip']<.001
        assert row['penetration']<.001 and row['air']<.004
    foot = page.evaluate("async()=> (await import('./tests/feet.mjs')).plant()")
    print(foot)
    assert foot['slip']<.001 and foot['step']>.45 and foot['separation']>.3
    # 沿用正式頁的輸入與 120 Hz 更新，從出生點按住 W 六個 250 ms 畫面。
    page.evaluate('''async () => {
        const {spawn}=await import('./motion.mjs')
        Object.assign(test.p,spawn(),{atk:null,kx:0,ky:0})
        test.setView(0,.21,6.2)
    }''')
    page.keyboard.down('w')
    page.evaluate('for(let i=0;i<6;i++)tick(250)')
    page.keyboard.up('w')
    assert abs(page.evaluate('test.p.y') - 229.3)<1e-6
    assert not errors, errors
    browser.close()
