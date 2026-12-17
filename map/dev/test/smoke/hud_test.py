"""T170。以 Chromium 實際排版與派送滑鼠事件，檢查聊天紀錄和血魔球。"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright

GAME = Path(__file__).resolve().parents[2] / 'game'
HTML = """<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="hud2.css"><link rel="stylesheet" href="adventure.css">
<body data-ui="v2"><div id="cbHud" class="v2 liquid"><div class="orb" style="position:relative"></div></div>
<canvas id="game" style="position:fixed;right:0;bottom:0"></canvas></body>"""


def check(page):
    page.evaluate("""async () => {
      const {attachInput,input} = await import('./input.mjs')
      attachInput(document.querySelector('#game'), {menu:{open:false},ready:()=>true,clearDrag:()=>{}})
      window.attacks = 0
      input.onPress('attack', () => attacks++)
      const {mountChat} = await import('./chat_ui.mjs')
      window.chat = mountChat({sync(){},blocked:()=>false})
    }""")
    result = page.evaluate("""() => {
      const log = document.querySelector('#rcChat .log')
      for(let i=0;i<220;i++) chat.line('旅人',i+'字'.repeat((i%5)*8))
      log.scrollTop = log.scrollHeight*.55
      const line = log.children[115], before = line.getBoundingClientRect().top
      for(let i=0;i<90;i++) chat.line('旅人',i+'字'.repeat(i%9))
      return [log.children.length,line.getBoundingClientRect().top-before]
    }""")
    assert result[0] == 200 and abs(result[1]) <= 1, result
    page.locator('#rcChat .log').click(position={'x': 20, 'y': 20})
    page.locator('#rcChat .new').click()
    assert page.evaluate('attacks') == 0
    page.locator('#game').click()
    assert page.evaluate('attacks') == 1
    page.set_viewport_size({'width': 390, 'height': 760})
    assert page.evaluate("""() => {
      document.body.classList.add('rc-touch')
      return document.querySelector('#rcChat .log').clientWidth
    }""") > 120
    counts = page.evaluate("""async () => {
      const {createVitalOrb} = await import('./vital_orb.mjs')
      // 控制回呼時間，保留真正的 Canvas 2D 繪製。
      let cb, gradients=0, frames=0, t=performance.now()
      const raf = window.requestAnimationFrame
      window.requestAnimationFrame = f => {cb=f;return 1}
      try {
        const orb = createVitalOrb(document.querySelector('.orb')), ctx = orb.canvas.getContext('2d')
        for(const method of ['createLinearGradient','createRadialGradient','clearRect']){
          const original = ctx[method]
          ctx[method] = function(...args){
            if(method==='clearRect')frames++;else gradients++
            return original.apply(this,args)
          }
        }
        cb(t+=40)
        const init = gradients
        for(let i=0;i<120;i++){orb.set(i,120,120-i,120,i<30);cb(t+=40)}
        const live = frames
        Object.defineProperty(document,'hidden',{value:true,configurable:true})
        for(let i=0;i<120;i++)cb(t+=40)
        return [live,gradients-init,frames-live]
      } finally {
        delete document.hidden
        window.requestAnimationFrame = raf
      }
    }""")
    assert counts == [121, 0, 0], counts
    print('聊天行數、位移', result, '血魔球繪製、新增漸層、背景繪製', counts)


if __name__ == '__main__':
    handler = partial(SimpleHTTPRequestHandler, directory=str(GAME))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'))
        page = browser.new_page(viewport={'width': 960, 'height': 540})
        page.route('**/hud-test.html', lambda r: r.fulfill(body=HTML, content_type='text/html'))
        page.goto(f'http://127.0.0.1:{server.server_port}/hud-test.html')
        check(page)
        browser.close()
        server.shutdown()
