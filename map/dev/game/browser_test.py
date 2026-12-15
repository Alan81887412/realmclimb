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
    p.goto(url + ("&dev" if dev else ""), wait_until="domcontentloaded")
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
    assert get("document.querySelector('#bSw').classList.contains('on')") == dev
    if dev:
        assert get("pad.label('skill1')==='Q'")
        key("3")
        assert get("document.querySelector('#tide .on').dataset.t==='high'&&!d.CB.cast")
        key("Escape")
        click("#rcKeys")
        click("#rcDefaults")
        assert get("pad.label('skill1')==='1'")
        return
    p.mouse.move(420, 290)
    p.mouse.down()
    p.mouse.move(460, 290)
    p.mouse.up()
    assert get("!d.CB.atk&&!d.CB.charge")
    key("j")
    key("e")
    key("8")
    assert get("d.CB.cast?.id==='reap'")
    get("d.CB.cast=null;d.CB.gcd=0")
    key("7")
    assert get("d.CB.cast?.id==='judge'")
    get("d.CB.cast=null;d.CB.gcd=0")
    assert get("events.join()==='journal,interact,skill8'")
    key("m")
    assert get("document.querySelector('#mm').classList.contains('big')")
    key("m")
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
    click("#rcKeys")

    def assign(id, slot):
        click(f'[data-action="{id}"][data-slot="{slot}"]')

    assign("skill1", 0)
    key("q")
    assert get(
        "pad.label('skill1')==='Q'&&document.querySelector('#skBar .sk b').textContent==='Q'"
    )
    assign("skill8", 1)
    key("q")
    p.wait_for_selector("#rcSwap:visible")
    click("#rcCancel")
    assign("skill2", 0)
    key("q")
    click("#rcSwap")
    assert get("pad.label('skill2')==='Q'&&pad.label('skill1')==='2'")
    assign("skill1", 0)
    key("q")
    click("#rcSwap")
    assign("journal", 1)
    p.locator("#rcCapture strong").click(button="middle")
    click("#rcSwap")
    assert get("pad.action('Mouse1')==='journal'")
    click("#rcDone")
    click("#rcResume")
    p.mouse.move(430, 290)
    p.mouse.click(430, 290, button="middle")
    assert get("events.at(-1)==='journal'")
    key("Backquote")
    assert get(
        "d.CB.skPage===1&&document.querySelector('#skBar .sk b').textContent==='Q'"
    )
    key("Backquote")
    get(
        "document.body.insertAdjacentHTML('beforeend','<input id=writing>');writing.focus()"
    )
    key("q")
    key("Space")
    key("j")
    assert get("writing.value==='q j'&&!d.CB.cast&&!d.CB.dodge&&events.length===4")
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
    key("q")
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
