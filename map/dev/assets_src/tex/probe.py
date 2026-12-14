"""以正式地圖的成功回應和近景登記表建立載入範圍，沿用 smoke.py 的依賴。"""

import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "test/smoke"))
from smoke import ROOT, Local, scripts


def probe():
    files = scripts()
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
        )
        page = browser.new_page(viewport={"width": 480, "height": 270})
        paths = set()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def capture(response):
            path = urlsplit(response.url).path
            if (
                response.ok
                and path.startswith(("/map/m/", "/map/g/", "/map/cc/"))
                and path.endswith(".json")
            ):
                paths.add(path[5:])

        page.on("response", capture)
        for src in files:
            page.route(
                src, lambda r: r.fulfill(path=files[r.request.url], content_type="application/javascript")
            )
        page.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
        page.goto(
            f"http://127.0.0.1:{server.server_port}/map/index.html?go&q=low",
            wait_until="domcontentloaded",
            timeout=120000,
        )
        page.wait_for_function(
            """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
          return d.heroActs?.Idle && d.MOBS.some(m=>m.sp==='ibex') &&
          Object.values(d.s1M).length===4 && Object.values(d.s1M).every(m=>m.c) && d.cvM.sb}""",
            polling=200,
            timeout=180000,
        )
        page.wait_for_load_state("networkidle", timeout=120000)
        lazy = page.evaluate("Object.keys(__v6.LAZY).map(n=>'m/'+n+'.json')")
        browser.close()
        server.shutdown()
        if errors:
            raise RuntimeError(errors)
        return {"requests": sorted(paths), "lazy": sorted(lazy)}


# 只用本機檔案，以正式 r128 解碼替換後的 glTF。每個模型再故意讓一張低畫質貼圖失敗。
VERIFY = r"""async () => {
  if (THREE.REVISION !== '128') throw Error('需要 three r128')
  const get = async url => {
    const r = await fetch(url)
    if (!r.ok) throw Error(url)
    return r.json()
  }
  const paths = await get('m/low/index.json')
  const list = await get('dev/assets_src/tex/tex_low.json')
  const expected = list.filter(m=>m.textures.some(t=>t.low))
  if (!expected.length || expected.length!==Object.keys(paths).length) throw Error('替換清單與索引不符')
  for (const m of expected) for (const t of m.textures)
    if (paths[m.model]?.[t.image] !== t.low) throw Error('替換路徑不符 '+m.model)
  let count = 0
  for (const [file, changes] of Object.entries(paths)) {
    const doc = await get(file)
    const model = list.find(m => m.model === file)
    const parse = (j) => new Promise((ok, fail) =>
      new THREE.GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(JSON.stringify(j),'m/',ok,fail))
    async function load(broken) {
      const images = doc.images.map((image,i) => changes[i] ?
        {...image, uri: broken ? 'data:image/jpeg;base64,AA==' : changes[i]} : image)
      if (!broken) return parse({...doc,images})
      try {
        await parse({...doc,images})
      } catch {
        return parse(doc)
      }
      throw Error('故障圖竟然載入成功')
    }
    for (const broken of [false,true]) {
      const gl = await load(broken)
      const materials = await gl.parser.getDependencies('material')
      for (const t of model.textures) {
        for (const slot of t.materials) {
          const key = {base:'map',normal:'normalMap'}[slot.role]
          if (!key) throw Error('未驗證的材質槽')
          const image = materials[slot.material][key].image
          const k = !broken && t.low ? 0.5 : 1
          if (image.width !== k*t.width || image.height !== k*t.height) throw Error(file + ' ' + key)
          image.close?.()
        }
      }
      count++
    }
  }
  return count
}"""


def verify(server, pw):
    browser = pw.chromium.launch(executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"])
    page = browser.new_page()
    page.goto(f"http://127.0.0.1:{server.server_port}/map/cc/face.json")
    page.evaluate("document.head.innerHTML='<base href=/map/>'")
    for file in scripts().values():
        if file.name in ("three.min.js", "GLTFLoader.js"):
            page.add_script_tag(path=file)
    page.add_script_tag(path=ROOT / "map/cc/meshopt_decoder.js")
    print("替換與回退解碼通過", page.evaluate(VERIFY), "次")
    browser.close()


if __name__ == "__main__":
    if sys.argv[1:] == ["--verify"]:
        with ThreadingHTTPServer(
            ("127.0.0.1", 0), partial(Local, directory=str(ROOT))
        ) as server, sync_playwright() as pw:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            verify(server, pw)
            server.shutdown()
    else:
        data = probe()
        (HERE / "routes.json").write_text(json.dumps(data, indent=2) + "\n")
