"""PC 實際掛載背包和裝備面板，僅在臨時瀏覽器的本機站點塞入測試資料。"""

import json
import re
import subprocess
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
MAP = HERE.parents[2]


class Local(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path in ("/map/", "/favicon.ico"):
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b'<!doctype html><meta charset=utf-8><body data-ui="c">')
        else:
            super().do_GET()


def check():
    rows = json.loads(subprocess.check_output(["node", HERE / "catalog.mjs"]))
    code = (MAP / "dev/game/item_icons.mjs").read_text()
    match = re.search(r"^const iconSlots = (.+)$", code, re.M)
    slots = json.loads(match[1]) if match else {}
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Local, directory=str(MAP.parent))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which("chromium"))
        page = browser.new_page(viewport={"width": 1366, "height": 768})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
        page.goto(f"http://127.0.0.1:{server.server_port}/map/")
        for css in ("theme_parchment", "hud2", "adventure"):
            page.add_style_tag(url="dev/game/" + css + ".css")
        page.evaluate("""async()=>{
          const {createInventory}=await import('./dev/game/inventory.mjs')
          const {mountShopUI}=await import('./dev/game/shop_ui.mjs')
          const {ITEMS}=await import('../js/core.js')
          const inv=Object.fromEntries(Object.keys(ITEMS).map(k=>[k,1]))
          localStorage.rc_inv=JSON.stringify({v:2,inv,h6:{w:[[0,2,1],[1,0,0],[2,0,0]],ck:1},swords:['steel','copper'],style:'plain'})
          window.shop=mountShopUI({inv:createInventory()})
          shop.toggleBag()
        }""")

        # 同時檢查未畫項目的文字與線稿，防止只匯入一批便讓其餘格位消失。
        def verify(loc, row):
            n = slots.get(row["key"])
            if n is None:
                if row["svg"]:
                    assert loc.locator("svg").evaluate(
                        """(el,svg)=>{
                      const div=document.createElement('div')
                      div.innerHTML=svg
                      return el.isEqualNode(div.firstElementChild)
                    }""",
                        row["svg"],
                    ), row["id"]
                else:
                    assert loc.inner_text().startswith(row["glyph"]), row["id"]
            else:
                svg = loc.locator("svg")
                assert (
                    svg.get_attribute("viewBox") == f"{n%10*96} {n//10*96} 96 96"
                ), row["id"]
                assert (
                    svg.locator("image")
                    .get_attribute("href")
                    .startswith("ui/items.png?v=")
                )
                assert svg.bounding_box()["width"] >= 40

        assert page.locator("[data-sel]").count() == len(rows) - 1
        if slots:
            page.evaluate("""async()=>{
              const image=new Image()
              image.src=document.querySelector('#rcPanel image').getAttribute('href')
              await image.decode()
              if(image.naturalWidth!==960 || image.naturalHeight!==960)throw Error('圖集尺寸錯誤')
            }""")
        lookup = {r["id"]: r for r in rows}
        for row in rows:
            if row["id"] != "plain":
                verify(page.locator(f'[data-sel="{row["id"]}"]'), row)
        page.evaluate("shop.toggleEquip()")
        for i, ident in enumerate(["plain", "charm_tusk", "cloak_wolf"]):
            verify(page.locator(".eqv .slot .gl").nth(i), lookup[ident])
        assert not errors, errors
        print(f"通過：背包 {len(rows)-1} 格、裝備 3 欄，圖集登記 {len(slots)} 項")
        browser.close()


if __name__ == "__main__":
    check()
