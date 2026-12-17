"""PC 介面實景回歸。沿用 smoke.py 相依套件，執行 python3 map/dev/test/perf/hud_pc.py 輸出目錄。"""

import json
import math
import os
import sys
import tempfile
import threading
from pathlib import Path

from quality import (
    ROOT,
    Local,
    ThreadingHTTPServer,
    partial,
    scripts,
    software_gl,
    sync_playwright,
    which,
)

BASE = Path(os.getenv("HUD_ROOT", ROOT))
SIZES = [(1366, 768), (1600, 900), (1920, 1080), (2560, 1440)]
INIT = """
localStorage.rc_name='測試'
window.vis=[]
window.cost={liquid:[],stamina:[],pulse:[]}
document.addEventListener('visibilitychange',()=>vis.push([document.hidden,performance.now(),cost.liquid.length,cost.stamina.length]))
window.sendChat=i=>dispatchEvent(new CustomEvent('rc:chat',{detail:{name:'旅人',text:'第 '+i+' 則　'+(i%4?'大家在西門集合，一起去過橋吧。':'我在艾柏城西門，等會一起過橋去梅朵原找灰狼。')}}))
window.boxes=()=>Object.fromEntries('.grace,#cbHud .orb,.lvb,.stamina,canvas.liquid,#rcGold,.rc-tut,.rcq-track,#rcChat,#rcChat .log,#rcChat .in,#rcChat .new,#skBar,.xp,.xp b,#mm,#mm canvas,#tideNow,#rcFeed,.rcq-modal,#rcGpu,.rcQual,#rcHome'.split(',').map(k=>{
 const n=document.querySelector(k),r=n?.getBoundingClientRect()
 return [k,r?[r.x,r.y,r.right,r.bottom].map(a=>+a.toFixed(2)):null]
}))
"""


def probe():
    # 僅替測試回應加計時點。保留遊戲的可見性判斷、動畫排程與 Canvas 2D 實際繪圖。
    source = (BASE / "map/dev/game/vital_orb.mjs").read_text()
    for fn, kind in [("draw", "liquid"), ("drawStamina", "stamina")]:
        marker = f"function {fn}(now) {{"
        assert marker in source
        source = source.replace(
            marker,
            marker
            + f"""
        const start=performance.now()
        raw{fn}(now)
        cost.{kind}.push(performance.now()-start)
        }}
        function raw{fn}(now) {{""",
        )
    return source.replace("sg.restore()", "cost.pulse.push(breath);sg.restore()")


def pickups(p):
    # 先等前一組拾取淡出，讓每種解析度都確實拍到四筆同時出現。
    p.wait_for_function("!rcFeed.children.length")
    p.evaluate("""()=>{for(const t of ['野豬肉 ×2','金幣 ×3','灰狼皮 ×1','藥草 ×1'])__inv.SHOP.feed('拾取　'+t)}""")


def capture(p, w, h, z):
    name = f"{w}-{z}"
    e = p.evaluate
    p.set_viewport_size({"width": w, "height": h})
    p.wait_for_timeout(400)
    data = {"viewport": e("[innerWidth,innerHeight,devicePixelRatio,outerWidth,visualViewport.scale]")}
    print(name, data)
    assert data["viewport"][:3] == [w * 100 / z, h * 100 / z, z / 100]

    def snap(key):
        data[key] = e("boxes()")
        p.screenshot(path=OUT / f"{name}-{key}.jpg", quality=94, timeout=90000)

    def render(st):
        e(
            """st=>{__inv.INV.P.lastDeath=st===100?0:Date.now()-96000
          d.CB.st=st;d.CB.hp=st===100?100:88;d.CB.mp=st===100?100:51;d.frame(1,0)}""",
            st,
        )
        # 讓滿體力淡出及體力插值走完，即使軟體合成低於 10 FPS 也不混入前一狀態。
        e("window.cost={liquid:[],stamina:[],pulse:[]}")
        p.wait_for_function("cost.stamina.length>=22", timeout=60000)
        p.wait_for_timeout(1200 if st == 100 else 200)
        e("window.cost={liquid:[],stamina:[],pulse:[]}")
        p.wait_for_function("cost.stamina.length>=48 && cost.liquid.length>=48", timeout=90000)
        data[str(st)] = e("cost")
        print(st, len(data[str(st)]["liquid"]), len(data[str(st)]["stamina"]))

    e("""()=>{d.teleport(470,243);for(let i=1;i<=205;i++)sendChat(i);logBox.scrollTop=logBox.scrollHeight}""")
    render(100)
    data["triangles"] = e("d.renderer.info.render.triangles")
    snap("full")
    render(50)
    e(
        """()=>{logBox.scrollTop-=1250; window.anchor=[...logBox.children].find(c=>c.getBoundingClientRect().y>=logBox.getBoundingClientRect().y);window.oldY=anchor.getBoundingClientRect().y;for(let i=206;i<226;i++)sendChat(i)}"""
    )
    p.wait_for_timeout(180)
    data["history"] = e(
        '[logBox.children.length,anchor.getBoundingClientRect().y-oldY,!rcChat.querySelector(".new").hidden]'
    )
    e("__inv.SHOP.feed('拾取　金幣 ×3、野豬肉 ×2')")
    snap("half")
    p.keyboard.press("Enter")
    p.keyboard.insert_text("西門集合")
    render(12)
    snap("low")
    print(data["history"], data["low"]["#rcChat .in"])
    p.locator("#rcChat .new").click()
    data["draft"] = e('[window.RC_TYPING,document.activeElement.value,rcChat.querySelector(".new").hidden]')
    data["end"] = e("logBox.scrollHeight-logBox.clientHeight-logBox.scrollTop")
    p.locator("#rcChat .fold").click()
    data["folded"] = e('[window.RC_TYPING,rcChat.querySelector(".fold").ariaExpanded]')
    snap("fold")
    p.locator("#rcChat .fold").click()
    e("d.teleport(560,236);d.frame(1,0)")
    p.wait_for_timeout(450)
    snap("city")
    e("""()=>{for(const msg of ['拾取　野豬肉 ×2','拾取　金幣 ×3','拾取　灰狼皮 ×1'])__inv.SHOP.feed(msg)
        __questUI.chat('伊蓮',['我聽說你剛抵達艾柏城。西門外有野獸，經過時要小心。'])}""")
    p.wait_for_timeout(450)
    snap("npc")
    e("__questUI.close();rcLauncher.click()")
    p.wait_for_timeout(350)
    data["quality"] = e(
        """()=>[...document.querySelectorAll('.rcQual button,#rcGpu')].map(n=>[n.innerText,n.offsetWidth,n.scrollWidth,n.getBoundingClientRect().top,n.getBoundingClientRect().bottom])"""
    )
    snap("settings")
    e("rcResume.click();bMm.click();d.frame(1,0)")
    p.wait_for_timeout(350)
    # 首次開圖要建羊皮紙底圖。等合成完成才觸發 3.5 秒的短提示，避免慢機取景時已淡出。
    p.screenshot(type="jpeg", quality=70, timeout=90000)
    pickups(p)
    data["bigKeys"] = e("getComputedStyle(skBar).visibility")
    snap("big")
    e("bMm.click()")
    e("d.teleport(583,224);d.frame(1,0)")
    p.wait_for_timeout(350)
    data["postKeys"] = e("getComputedStyle(skBar).visibility")
    snap("post")
    (OUT / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1))


def run(pw, url, z):
    with tempfile.TemporaryDirectory() as tmp:
        profile = Path(tmp) / "Default"
        profile.mkdir()
        if z != 100:
            # Chromium 每站縮放以 1.2 為底，讓瀏覽器自行換算 CSS 視窗和像素比。
            zoom = {"last_modified": "13422013546000000", "zoom_level": math.log(z / 100) / math.log(1.2)}
            (profile / "Preferences").write_text(
                json.dumps({"partition": {"per_host_zoom_levels": {"x": {"127.0.0.1": zoom}}}})
            )
        sizes = SIZES if z == 100 else [(1920, 1080)]
        b = pw.chromium.launch_persistent_context(
            tmp,
            executable_path=which("chromium"),
            locale="zh-TW",
            viewport={"width": sizes[0][0], "height": sizes[0][1]},
            **software_gl(),
        )
        p = b.pages[0]
        files = scripts()
        for src in files:
            p.route(
                src, lambda r: r.fulfill(path=files[r.request.url], content_type="application/javascript")
            )
        p.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
        p.route("**/vital_orb.mjs*", lambda r: r.fulfill(body=probe(), content_type="application/javascript"))
        errors = []
        p.on("pageerror", lambda err: errors.append(str(err)))
        p.add_init_script(INIT)
        p.goto(url, wait_until="domcontentloaded", timeout=120000)
        p.wait_for_function(
            'window.__ok&&__dbg.heroActs?.Idle&&__dbg.creaturesReady&&__dbg.sceneryReady&&!document.getElementById("load")',
            timeout=240000,
        )
        print(
            p.evaluate("""()=>{window.d=__dbg;d.manual(true);window.logBox=rcChat.querySelector('.log')
          return [navigator.userAgent,d.renderer.info.render.frame,d.renderer.info.render.triangles]}""")
        )
        for w, h in sizes:
            capture(p, w, h, z)
        b.close()
        assert not errors, errors


def verify(data):
    assert data["triangles"] > 0
    count, drift, shown = data["history"]
    assert count == 200 and abs(drift) <= 1 and shown and abs(data["end"]) <= 1
    assert not data["100"]["pulse"] and min(data["50"]["pulse"]) == 1
    assert min(data["12"]["pulse"]) < 0.61 and max(data["12"]["pulse"]) > 0.95
    width, height = data["viewport"][:2]

    def outside(r):
        return not (0 <= r[0] < r[2] <= width and 0 <= r[1] < r[3] <= height)

    def apart(a, b, gap=0):
        assert not outside(a) and not outside(b), (a, b)
        assert max(b[0] - a[2], a[0] - b[2], a[1] - b[3], b[1] - a[3]) >= gap, (a, b)

    for state in ["full", "half", "low", "fold"]:
        v = data[state]
        for key in [
            "#cbHud .orb",
            "canvas.liquid",
            ".stamina",
            ".lvb",
            "#rcGold",
            ".rc-tut",
            ".rcq-track",
            "#mm canvas",
        ]:
            assert not outside(v[key]), (state, key, v[key])
        apart(v["#rcChat"], v["#skBar"], 10)
        apart(v["#rcChat"], v[".xp b"], 5)
        apart(v["#rcGold"], v[".rc-tut"])
        apart(v[".rc-tut"], v["#rcChat"])
        apart(v[".rcq-track"], v["#mm"])
        if state != "full":
            apart(v[".stamina"], v[".grace"])
            apart(v[".grace"], v["#rcGold"])
    assert data["draft"] == [True, "西門集合", True]
    assert data["folded"] == [False, "false"]
    assert data["fold"]["#rcChat .log"] == [0] * 4
    v = data["low"]
    apart(v["#rcChat .new"], v["#rcChat .in"])
    apart(v["#rcChat .new"], v["#rcChat .log"])
    apart(data["half"]["#rcFeed"], data["half"]["#skBar"])
    v = data["npc"]
    for key in ["#rcFeed", "#rcChat", "#skBar"]:
        apart(v[".rcq-modal"], v[key])
    apart(data["settings"][".rcQual"], data["settings"]["#rcGpu"])
    assert [r[0] for r in data["quality"][:-1]] == ["自動", "低", "中", "高", "超高", "極限"]
    assert all(r[2] <= r[1] + 1 for r in data["quality"])
    assert len({r[3] for r in data["quality"][:-1]}) == 1
    for key in ["#mm", "#rcChat", "#rcGold"]:
        apart(data["big"]["#rcFeed"], data["big"][key])
    assert data["postKeys"] == "visible"
    if data["bigKeys"] == "visible":
        apart(data["big"]["#mm"], data["big"]["#skBar"])
    if data["big"]["#tideNow"] != [0] * 4:
        for key in ["#mm", "#rcFeed", "#rcGold"]:
            apart(data["big"]["#tideNow"], data["big"][key])
    apart(data["big"]["#mm"], data["big"]["#rcChat"], 10)
    assert not outside(data["big"]["#mm canvas"])


if __name__ == "__main__":
    OUT = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), partial(Local, directory=str(BASE))) as s,
        sync_playwright() as pw,
    ):
        threading.Thread(target=s.serve_forever, daemon=True).start()
        for z in (100, 125):
            run(pw, f"http://127.0.0.1:{s.server_port}/map/index.html?go&mp=0&q=low", z)
    for w, z in [(w, 100) for w, h in SIZES] + [(1920, 125)]:
        verify(json.loads((OUT / f"{w}-{z}.json").read_text()))
        print("通過", w, z)
