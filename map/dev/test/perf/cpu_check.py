"""對照 d37a55c 的地面高度、小地圖像素及霧距裁切結果。只在測試伺服器插入比對函式。"""

import subprocess
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which

from cpu import INIT
from playwright.sync_api import sync_playwright
from startup import Server, configure, smoke

with (
    ThreadingHTTPServer(("127.0.0.1", 0), partial(Server, directory=str(smoke.ROOT))) as srv,
    sync_playwright() as pw,
):
    configure(srv, smoke.ROOT / "map/index.html")
    old = subprocess.check_output(["git", "show", "d37a55c:map/index.html"], cwd=smoke.ROOT).decode()
    code = (
        old[old.index("function walkTop(") :]
        .split("\n")[0]
        .replace("function walkTop", "function origTop")
        + "\n"
    )
    code += (
        old[old.index("function drawMinimap(") : old.index("/* 12-17 製作人：小地圖標出")].replace(
            "function drawMinimap", "function origDraw"
        )
        + "\n"
    )
    code += old[old.index("function mmNpcs(") : old.index("const LBL=[];")]
    code = code.replace("mmNpcs(", "origNpcs(")
    code += "window.qa={origTop,walkTop,WALK,FCULL,origDraw,drawMinimap,mmc,mmSize,walkCells};"
    code += """window.probePrompt=txt=>{
        npcNear=ropeNear=null
        intNear=txt?{txt}:null
        updatePrompt()
    };"""
    srv.html = srv.html.replace(b"window.__ok=true;", code.encode() + b"window.__ok=true;")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"])
    page = b.new_page(viewport=dict(width=960, height=540))
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(INIT)
    page.goto(
        f"http://127.0.0.1:{srv.server_port}/map/index.html?go&mp=0&q=mid", wait_until="domcontentloaded"
    )
    page.wait_for_function(
        """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
      return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady && RC_HQ.ready &&
        __npc.mix.length===__npc.list.length && !__gate().LN&&!__gate().LQ}""",
        polling=100,
        timeout=180000,
    )
    print(
        page.evaluate("""() => {
  const { origTop, walkTop, WALK, FCULL, origDraw, drawMinimap, mmc, mmSize, walkCells } = qa
  const d = __dbg,
    V = new THREE.Vector3()
  d.renderer.render = d.renderer.initTexture = () => {}
  d.frame(2)
  d.scene.updateMatrixWorld(true)
  seed128 = 512
  let tests = 0,
    fog = 0,
    map = 0
  const test = (x, y, z) => {
    tests++
    if (origTop(x, y, z) !== walkTop(x, y, z)) throw Error('top ' + [x, y, z])
  }
  // 全圖散點加每一片板面兩端、邊緣與容差，跨越快取槽位碰撞。
  for (let i = 0; i < 50000; i++) test(Math.random() * 1200, Math.random() * 1100, 999)
  for (const w of WALK)
    for (const u of [-w.hl - 0.000001, -w.hl, 0, w.hl, w.hl + 0.000001])
      for (const v of [-w.hw, 0, w.hw])
        for (const z of [0, 999, w.top ?? w.ta])
          test(w.x + w.c * u - w.s * v, w.y + w.s * u + w.c * v, z)
  // 旋轉攝影機，沿用原本完整的世界與視圖轉換作為參考。
  for (const [x, y] of [
    [471, 243],
    [578, 234],
    [578, 361],
    [882, 957],
    [614, 206],
    [590, 345],
  ]) {
    d.teleport(x, y)
    for (let i = 0; i < 8; i++) {
      d.cam.yaw = (i * Math.PI) / 4
      d.frame(1)
      for (const o of FCULL.list) {
        const b = o.geometry.boundingSphere
        if (!b) continue
        const depth = -V.copy(b.center)
          .applyMatrix4(o.matrixWorld)
          .applyMatrix4(d.camera.matrixWorldInverse).z
        const far = depth - b.radius * o.matrixWorld.getMaxScaleOnAxis() > FCULL.D
        if (far !== FCULL.hid.has(o)) throw Error('fog ' + o.id)
        fog++
      }
      if (i === 2) {
        mmSize(true)
        drawMinimap()
        mmSize(false)
      }
      drawMinimap()
      const a = mmc.toDataURL()
      origDraw()
      if (mmc.toDataURL() !== a) throw Error('map ' + [x, y, i])
      map++
    }
  }
  const prompt = document.getElementById('prompt')
  probePrompt('調查')
  const key = prompt.querySelector('b')
  probePrompt('調查')
  if (!key || prompt.querySelector('b') !== key) throw Error('重複重建按鍵')
  probePrompt('查看潮況')
  if (!prompt.textContent.endsWith('查看潮況')) throw Error('互動提示沒有更新')
  probePrompt(null)
  if (prompt.style.display !== 'none') throw Error('離開後提示仍在')
  return { tests, fog, map, walk: WALK.length, cells: walkCells.filter(Boolean).length }
}
""")
    )
    b.close()
    assert not errors, errors
