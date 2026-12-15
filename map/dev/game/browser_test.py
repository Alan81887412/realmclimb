"""正式地圖實體按鍵測試，依賴與 smoke.py 相同。"""

from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
import sys, threading
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "test/smoke"))
from smoke import scripts, ROOT, Local


def check(p, url, dev=False):
    p.goto(url + "&mp=0" + ("&dev" if dev else ""), wait_until="domcontentloaded")
    p.wait_for_function(
        """()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return !document.getElementById('load')&&!!d.heroActs?.Idle}""",
        timeout=120000,
    )
    p.evaluate(
        """async()=>{window.pad=(await import('./dev/game/input.mjs')).input;window.d=__dbg;window.events=[];for(const id of ['interact','journal','jump','dodge','skill8'])pad.onPress(id,()=>events.push(id))}"""
    )
    key = p.keyboard.press
    get = p.evaluate
    click = p.click
    print("地圖就緒", dev, flush=True)
    key("t")
    assert not get("document.querySelector('#bSw').classList.contains('on')")
    if dev:
        assert get("pad.label('skill1')==='J'")
        key("3")
        assert get("document.querySelector('#tide .on').dataset.t==='high'&&!d.CB.cast")
        key("Escape")
        click("#rcKeys")
        click("#rcDefaults")
        assert get("pad.label('skill1')==='1'")
        return
    p.wait_for_function('!!window.__quest && !!window.__inv')
    p.mouse.move(420, 290)
    p.mouse.down()
    p.mouse.move(460, 290)
    p.mouse.up()
    assert get("!d.CB.atk&&!d.CB.charge")
    p.wait_for_function('!!document.pointerLockElement',timeout=6000)
    yaw = get('d.cam.yaw')
    p.mouse.move(510, 315)
    assert get('d.cam.yaw') != yaw
    def panel(k, condition):
        key(k)
        p.wait_for_function('!document.pointerLockElement && (' + condition + ')', timeout=4000)
        key(k)
        p.wait_for_function('!!document.pointerLockElement && !(' + condition + ')', timeout=4000)

    panel('Alt+s', '!chPanel.hidden')
    assert get("d.P.onG && d.P.vy === 0 && !events.includes('jump') && !pad.isDown('back')")
    p.keyboard.down('s')
    assert get("pad.isDown('back')")
    p.keyboard.up('s')
    panel('i', '!rcPanel.hidden')
    panel('e', '!rcPanel.hidden')
    panel('k', 'rcSettings.open')
    panel('q', 'window.__questUI.busy')
    key('v')
    assert get('__mpHost.camera.near < .1 && d.CB.sword.visible')
    key('v')
    assert get('__mpHost.camera.near === .2')
    key("f")
    key("8")
    assert get("d.CB.cast?.id==='reap'")
    get("d.CB.cast=null;d.CB.gcd=0")
    key("7")
    assert get("d.CB.cast?.id==='judge'")
    get("d.CB.cast=null;d.CB.gcd=0")
    assert get("events.join()==='journal,interact,skill8'")
    panel('m', "document.querySelector('#mm').classList.contains('big')")
    p.keyboard.down("w")
    p.keyboard.down("Control")
    p.keyboard.up("w")
    p.keyboard.up("Control")
    assert not get("pad.isDown('forward')")
    p.keyboard.down("w")
    key("Escape")
    assert get("rcSettings.open&&!pad.isDown('forward')")
    p.keyboard.up("w")
    click("[data-quality=mid]")
    assert get("localStorage.rc_qual==='mid'")
    click("[data-quality=low]")
    p.locator("#rcVolume").fill("28")
    assert get("document.querySelector('#bgmA').volume===.28")
    p.locator('#rcSensitivity').fill('150')
    p.locator('#rcInvert').check()
    assert get("localStorage.rc_mouse_sensitivity==='1.5'&&localStorage.rc_mouse_invert==='1'")
    click("#rcKeys")

    def assign(id, slot):
        click(f'[data-action="{id}"][data-slot="{slot}"]')

    assign("skill1", 0)
    key("j")
    assert get(
        "pad.label('skill1')==='J'&&document.querySelector('#skBar .sk b').textContent==='J'"
    )
    assign("skill8", 1)
    key("j")
    p.wait_for_selector("#rcSwap:visible")
    click("#rcCancel")
    assign("skill2", 0)
    key("j")
    click("#rcSwap")
    assert get("pad.label('skill2')==='J'&&pad.label('skill1')==='2'")
    assign("skill1", 0)
    key("j")
    click("#rcSwap")
    assign("journal", 1)
    p.locator("#rcCapture strong").click(button="middle")
    click("#rcSwap")
    assert get("pad.action('Mouse1')==='journal'")
    click("#rcDone")
    click("#rcResume")
    p.wait_for_function('!!document.pointerLockElement',timeout=6000)
    p.mouse.move(430, 290)
    p.mouse.click(430, 290, button="middle")
    assert get("events.at(-1)==='journal'")
    key('Escape')
    p.wait_for_function('!!document.pointerLockElement',timeout=6000)
    key("Backquote")
    assert get(
        "d.CB.skPage===1&&document.querySelector('#skBar .sk b').textContent==='J'"
    )
    key("Backquote")
    get(
        "document.body.insertAdjacentHTML('beforeend','<input id=writing>');writing.focus()"
    )
    key("j")
    key("Space")
    key("j")
    assert get("writing.value==='j j'&&!d.CB.cast&&!d.CB.dodge&&events.length===4")
    get("writing.remove()")
    p.mouse.down(button="right")
    assert get("d.CB.guardHeld")
    p.mouse.up(button="right")
    assert not get("d.CB.guardHeld")
    p.keyboard.down("w")
    assert get("pad.isDown('forward')&&pad.justPressed('forward')")
    get("window.dispatchEvent(new Event('blur'))")
    assert not get("pad.isDown('forward')")
    p.keyboard.up("w")
    key("Alt")
    assert get("events.at(-1)==='jump'&&d.P.vy>0")
    get("d.P.onG=true;d.P.vy=0")
    key("Space")
    assert get("events.at(-1)==='dodge'&&!!d.CB.dodge")
    get("d.CB.dodge=null")
    p.mouse.click(430, 290)
    assert get("!!d.CB.atk")
    get("d.CB.atk=null;d.CB.comboT=0")
    p.mouse.down()
    p.wait_for_function("!!d.CB.charge?.held", timeout=3000)
    p.mouse.up()
    assert get("d.CB.charge.held===false")
    get("d.CB.charge=null")
    key("j")
    assert get("d.CB.cast?.id==='cleave'")
    print("改鍵、交換、滑鼠、跳躍、閃避、蓄力、技能與輸入框通過", flush=True)


with ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(Local, directory=str(ROOT))
) as srv, sync_playwright() as pw:
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    b = pw.chromium.launch(
        executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
    )
    p = b.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(e.stack))
    for src, path in scripts().items():
        p.route(
            src,
            lambda r: r.fulfill(
                path=scripts()[r.request.url], content_type="application/javascript"
            ),
        )
    p.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body=""))
    for dev in [False, True]:
        check(p, f"http://127.0.0.1:{srv.server_port}/map/index.html?go&q=low", dev)
    assert not errors, errors
    b.close()
    print("重新載入、除錯隔離與恢復預設通過")
