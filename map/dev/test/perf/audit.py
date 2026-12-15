"""在儲存庫根目錄執行 python3 map/dev/test/perf/audit.py，依賴與 smoke.py 相同。"""

import json
import os
import sys
import threading
from collections import Counter
from functools import partial
from http.server import ThreadingHTTPServer
from math import ceil
from pathlib import Path
from shutil import which
from statistics import median

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "smoke"))
from smoke import ROOT, Local, scripts

# 實際出生點在西門外，與城內廣場分開量。
SITES = [
    ("出生點", 470, 243, 25),
    ("城鎮廣場", 560, 236, 210),
    ("東市", 584, 211, 90),
    ("城外原野", 410, 250, 270),
    ("薩洛坡", 585, 352, 0),
    ("灰狼群戰", 250, 385, 57),
]

INIT = r"""
() => {
  if (THREE.REVISION !== '128') throw Error('需要 three r128')
  const d = window.__dbg,
    r = d.renderer,
    gl = r.getContext(),
    info = r.info
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const device = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  const before = r.render,
    direct = r.renderBufferDirect
  const pixel = new Uint8Array(4)
  let begin, end, count, objects, materials, shadowCalls, shadowTris, rows
  const meta = new WeakMap()
  function identify(o, g, m) {
    let root = o,
      names = []
    for (let p = o; p && p !== d.scene; p = p.parent) {
      if (p.name && !names.includes(p.name)) names.push(p.name)
      root = p
    }
    const mob = d.MOBS.find((x) => x.g === root)
    const p = root.position
    let tag
    for (const [type, levels] of Object.entries({ ...d.s1M, ...d.cvM }))
      for (const [lod, mesh] of Object.entries(levels)) if (o === mesh) tag = type + '-' + lod
    for (const [type, batch] of [
      ['城牆', __v6.WALLM],
      ['塔樓', __v6.TOWERM],
    ]) {
      const i = batch?.ims?.indexOf(o) ?? -1
      if (i >= 0) tag = type + i
    }
    if (__v6.NPCMIX.some((n) => n.g === root)) tag = 'NPC'
    if (g.attributes.aw2) tag = '地形'
    const label = tag || mob?.sp || (root === d.hero ? '主角' : names.slice(0, 2).join('/') || g.type)
    return {
      name: label + '@' + Math.round(p.x + 600) + ',' + Math.round(550 - p.z),
      inst: o.isInstancedMesh,
      skin: o.isSkinnedMesh,
      cull: o.frustumCulled,
      gid: g.id,
      mid: m.id,
      x: p.x,
      z: p.z,
      opaque: !m.transparent,
      order: o.renderOrder,
    }
  }
  // r128 正常在陰影之後歸零。改為每格繪製前只歸零一次，保留兩個階段。
  info.autoReset = false
  r.render = function (...args) {
    begin = performance.now()
    info.reset()
    const result = before.apply(this, args)
    end = performance.now()
    count++
    return result
  }
  function add(map, key, c, t, shadow) {
    let a = map.get(key)
    if (!a) {
      a = { c: 0, t: 0, s: 0, st: 0 }
      map.set(key, a)
    }
    a.c += c
    a.t += t
    if (shadow) {
      a.s += c
      a.st += t
    }
  }
  r.renderBufferDirect = function (camera, scene, g, m, o, group) {
    const a = info.render,
      c = a.calls,
      t = a.triangles
    direct.call(this, camera, scene, g, m, o, group)
    if (!rows || c === a.calls) return
    const dc = a.calls - c,
      dt = a.triangles - t,
      shadow = camera !== d.camera
    add(objects, o, dc, dt, shadow)
    add(materials, m, dc, dt, shadow)
    if (shadow) {
      shadowCalls += dc
      shadowTris += dt
    }
    if (!meta.has(o))
      meta.set(o, identify(o, g, Array.isArray(o.material) ? o.material[group.materialIndex] : o.material))
  }
  function frame() {
    shadowCalls = shadowTris = count = 0
    const start = performance.now()
    d.frame(1, 1 / 30)
    const stop = performance.now()
    if (count !== 1 || !info.render.calls || gl.isContextLost()) throw Error('繪製失敗')
    // 讀回一個像素，避免上一格的繪圖佇列一路累積到下一格。
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    const wait = performance.now() - stop
    if (rows) {
      const wolves = d.MOBS.filter((m) => m.sp === 'wolf' && m.rig?.on && m.cb.agg)
      const lynx = d.MOBS.filter((m) => m.sp === 'lynx' && m.rig?.on)
      rows.push([
        info.render.calls,
        info.render.triangles,
        shadowCalls,
        shadowTris,
        info.memory.geometries,
        info.memory.textures,
        stop - start - (end - begin),
        end - begin,
        wait,
        wolves.length,
        lynx.length,
        wolves.some((m) => m.cb.st === 'strike') ? 1 : 0,
      ])
    }
  }
  window.audit = {
    frame,
    place([label, x, y, yaw]) {
      rows = null
      d.teleport(x, y)
      d.cam.yaw = d.P.head = (yaw * Math.PI) / 180
      for (let i = 0; i < 14; i++) frame()
      return [d.P.X, d.P.Y]
    },
    start(fight) {
      for (let i = 0; i < 4; i++) frame()
      if (fight) {
        d.CB.mode = true
        d.cbSpawnWolves(3)
        const queue = ['wolf_leap', 'wolf_snap', 'wolf_bite']
        for (const m of d.MOBS.filter((m) => m.sp === 'wolf').slice(0, 3)) m.cb.force = queue
      }
      objects = new Map()
      materials = new Map()
      rows = []
    },
    batch(n) {
      for (let i = 0; i < n; i++) frame()
      return rows.at(-1)
    },
    finish() {
      const attrs = new Set(),
        textures = new Set()
      function attr(a) {
        if (a) attrs.add(a.data || a)
      }
      function texture(t) {
        if (t?.isTexture) textures.add(t)
      }
      function material(m) {
        for (const v of Object.values(m)) texture(v)
        for (const u of Object.values(m.uniforms || {})) texture(u.value)
      }
      // 只在區段結束後估算實例包圍球，避免把分析本身算入每格時間。
      const frustum = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(d.camera.projectionMatrix, d.camera.matrixWorldInverse),
      )
      const matrix = new THREE.Matrix4(),
        sphere = new THREE.Sphere()
      const obj = []
      for (const [o, a] of objects) {
        const g = o.geometry
        attr(g.index)
        Object.values(g.attributes).forEach(attr)
        Object.values(g.morphAttributes).flat().forEach(attr)
        attr(o.instanceMatrix)
        attr(o.instanceColor)
        texture(o.skeleton?.boneTexture)
        for (const m of [o.material].flat()) material(m)
        let out = 0
        if (o.isInstancedMesh) {
          if (!g.boundingSphere) g.computeBoundingSphere()
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, matrix)
            sphere.copy(g.boundingSphere).applyMatrix4(matrix).applyMatrix4(o.matrixWorld)
            if (!frustum.intersectsSphere(sphere)) out++
          }
        }
        obj.push({ ...a, out, ...meta.get(o), id: o.id, n: o.count || 1 })
      }
      for (const m of materials.keys()) material(m)
      d.scene.traverse((o) => texture(o.shadow?.map?.texture))
      const mats = Array.from(materials, ([m, a]) => ({
        ...a,
        id: m.id,
        name: m.name || m.type,
        color: m.color?.getHexString(),
        map: m.map?.id,
      }))
      const tex = Array.from(textures, (t) => {
        const im = Array.isArray(t.image) ? t.image[0] : t.image
        const w = im?.width || 0,
          h = im?.height || 0
        const bytes = t.isCompressedTexture
          ? t.mipmaps.reduce((n, p) => n + p.data.byteLength, 0)
          : w *
            h *
            (im?.data?.BYTES_PER_ELEMENT || 1) *
            4 *
            (t.generateMipmaps ? 4 / 3 : 1) *
            (t.isCubeTexture ? 6 : 1)
        return { id: t.id, w, h, bytes, name: t.name || im?.src?.split('/').pop()?.slice(-48) || t.type }
      })
      const result = {
        device,
        size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        rows,
        obj,
        mats,
        tex,
        geo: Array.from(attrs).reduce((n, a) => n + a.array.byteLength, 0),
      }
      rows = null
      return result
    },
  }
}
"""


def collect():
    files = scripts()
    for path in files.values():
        if not path.is_file():
            raise FileNotFoundError(f"缺少 three r128 檔案 {path}")
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        options = {}
        args = ["--enable-unsafe-swiftshader"]
        if os.getenv("AUDIT_MESA"):
            options["env"] = dict(os.environ, EGL_PLATFORM="surfaceless", LIBGL_ALWAYS_SOFTWARE="1")
            args = [
                "--use-gl=angle",
                "--use-angle=gl-egl",
                "--ignore-gpu-blocklist",
                "--disable-software-rasterizer",
                "--enable-gpu",
            ]
        browser = pw.chromium.launch(executable_path=which("chromium"), args=args, **options)
        page = browser.new_page(viewport={"width": 480, "height": 270})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda msg: errors.append(msg.text[:240]) if msg.type == "error" else None)
        for src in files:
            page.route(
                src,
                lambda route: route.fulfill(
                    path=files[route.request.url], content_type="application/javascript"
                ),
            )
        page.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
        page.goto(
            f"http://127.0.0.1:{server.server_port}/map/index.html?go&q=low",
            wait_until="domcontentloaded",
            timeout=120000,
        )
        page.wait_for_function(
            """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
          return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady}""",
            polling=200,
            timeout=180000,
        )
        page.wait_for_timeout(3500)
        page.evaluate(INIT)

        results = []
        for site in SITES:
            print(site, flush=True)
            xy = page.evaluate("s=>audit.place(s)", site)
            page.wait_for_function(
                "()=>Object.values(__v6.LAZY).every(x=>x.st!==1)", polling=200, timeout=120000
            )
            page.evaluate("fight=>audit.start(fight)", site == SITES[-1])
            for i in range(12):
                sample = page.evaluate("audit.batch(10)")
                print(f"{(i+1)*10}/120 格，末格 {sample[0]} 次提交、{sample[1]:,} 個三角形", flush=True)
            data = page.evaluate("audit.finish()")
            data.update(xy=xy, site=site, version=browser.version)
            results.append(data)
            if os.getenv("AUDIT_RAW"):
                Path(os.environ["AUDIT_RAW"]).write_text(json.dumps(results), encoding="utf-8")
        browser.close()
        server.shutdown()
        if errors:
            raise RuntimeError(errors)
        return results


def column(d, k):
    return [row[k] for row in d["rows"]]


def pair(values, digits=0):
    p95 = sorted(values)[ceil(len(values) * 0.95) - 1]
    return f"{median(values):,.{digits}f} / {p95:,.{digits}f}"


def clean(text):
    return str(text).replace("|", "/").replace("\n", " ")[:52]


def label(a):
    if "gid" in a:
        tag = "骨架" if a.get("skin") else (f"實例×{a['n']}" if a.get("inst") else "")
        name = a["name"]
        if name.startswith("地形@"):
            name = "全圖地形"
        if a.get("inst") and a["n"] * a["c"] > 0 and name.startswith("BufferGeometry@"):
            faces = a["t"] / a["n"] / a["c"]
            if faces == 2498 and a["n"] == 100:
                name = "木樁 P26"
            elif faces == 2498 and a["n"] < 50:
                name = "燈頭 A35"
            elif faces == 1198 and a["n"] < 50:
                name = "燈柱 A35P"

        return f"O{a['id']} {clean(name)} {tag}".rstrip()
    extra = f" T{a['map']}" if a.get("map") is not None else (" #" + a["color"] if a.get("color") else "")
    return f"M{a['id']} {clean(a['name'])}{extra}"


def rank(items):
    def cell(a):
        return f"{label(a)} · {a['c']/120:.1f} / {a['t']/120:,.0f}"

    by_calls = sorted(items, key=lambda a: (-a["c"], -a["t"], a["id"]))
    by_tris = sorted(items, key=lambda a: (-a["t"], -a["c"], a["id"]))
    return [
        f"| {i} | {cell(a)} | {cell(b)} |" for i, (a, b) in enumerate(zip(by_calls[:10], by_tris[:10]), 1)
    ]


def validate(d):
    rows = d["rows"]
    assert len(rows) == 120 and all(row[0] > 0 and row[1] > 0 for row in rows)
    for group in ("obj", "mats"):
        for k, field in enumerate(("c", "t", "s", "st")):
            assert abs(sum(a[field] for a in d[group]) - sum(column(d, k))) < 0.01, (d["site"], group, field)
    if d["site"][0] == "灰狼群戰":
        assert max(column(d, 9)) == 3 and sum(column(d, 11)) > 0
    if d["site"][0] == "薩洛坡":
        assert max(column(d, 10)) > 0


def tables(results):
    lines = [
        "## 逐點量測",
        "",
        "每格數字依序為中位數 / P95。總量包含主畫面和陰影。",
        "",
        "| 地點 | 實際 X, Y · 朝向 | 總 calls | 總三角形 | 陰影 calls | 陰影三角形 |",
        "|---|---|---:|---:|---:|---:|",
    ]
    for d in results:
        validate(d)
        x, y = d["xy"]
        cells = " | ".join(pair(column(d, i)) for i in range(4))
        lines.append(f"| {d['site'][0]} | {x:.1f}, {y:.1f} · {d['site'][3]}° | {cells} |")
    lines += [
        "",
        "### CPU 端耗時（毫秒）",
        "",
        "| 地點 | 邏輯與介面 | 繪製提交 | 兩者合計 | 另計讀回等待 |",
        "|---|---:|---:|---:|---:|",
    ]
    for d in results:
        vals = [column(d, 6), column(d, 7), [r[6] + r[7] for r in d["rows"]], column(d, 8)]
        lines.append("| " + d["site"][0] + " | " + " | ".join(pair(v, 2) for v in vals) + " |")
    lines += [
        "",
        "### 資源存量與本段繪製用量",
        "",
        "| 地點 | 已登記幾何 | 已登記貼圖 | 幾何估計 MiB | 貼圖估計 MiB | 合計 MiB |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for d in results:
        g = d["geo"] / 2**20
        t = sum(a["bytes"] for a in d["tex"]) / 2**20
        lines.append(
            f"| {d['site'][0]} | {pair(column(d,4))} | {pair(column(d,5))} | {g:.1f} | {t:.1f} | {g+t:.1f} |"
        )
    return lines


def rankings(results):
    lines = [
        "",
        "## 每站前十名",
        "",
        "按 120 格合計各排兩次，同分時先比另一欄、再按 ID。每欄末兩數為平均 calls / 三角形，未出現的格也計入分母。O 是物件，M 是實際提交的材質，T 是貼圖。陰影使用共用深度材質，不能把它當一個模型處理。@ 後為外層節點首次觀測的地圖座標，合批或實例群的原點不代表每個實例。ID 僅在這次頁面內有效。木樁與燈具按 instM 的來源、面數及實例數推定。",
    ]
    for d in results:
        lines += ["", "### " + d["site"][0]]
        for k, title in [("obj", "物件"), ("mats", "材質")]:
            lines += ["", f"| {title} | 按 calls | 按三角形 |", "|---:|---|---|", *rank(d[k])]
    return lines


def opportunities(d):
    # 只估算同一區、渲染順序相同、不透明、非蒙皮的主畫面候選。
    # 以觀測到的平均提交量扣掉每組至少一次，尚待確認物件靜態性。

    groups = Counter()
    meshes = Counter()
    outside = ground = unculled = 0
    for a in d["obj"]:
        main = (a["t"] - a["st"]) / 120
        if a.get("inst"):
            outside += main * a["out"] / a["n"]
            continue
        if a.get("skin"):
            if not a["cull"]:
                unculled += main
            continue
        if a["name"].startswith("地形@"):
            ground += main
        if not a["opaque"] or a["c"] == a["s"]:
            continue
        group = (a["mid"], a["order"], int((a["x"] + 600) // 40), int((550 - a["z"]) // 40))
        calls = (a["c"] - a["s"]) / 120
        groups[group] += calls
        meshes[group + (a["gid"],)] += calls

    def saves(g):
        return sum(max(0, v - 1) for v in g.values())

    tex = sum(t["bytes"] for t in d["tex"] if max(t["w"], t["h"]) >= 2048)
    return dict(
        batch=saves(groups),
        instance=saves(meshes),
        outside=outside,
        terrain=ground,
        skin=unculled,
        large=tex / 2**20,
    )


def observations(results):
    plaza = results[1]
    lines = ["### 可回查的物件與材質", ""]
    for prefix in ("城牆1@", "木樁 P26"):
        match = next((a for a in plaza["obj"] if a["name"].startswith(prefix) or prefix in label(a)), None)
        if match:
            a = match
            lines.append(
                f"- 廣場的 {label(a)} 平均每格主畫面 {(a['t']-a['st'])/120:,.0f}、陰影 {a['st']/120:,.0f} 個三角形。末格 {a['out']} / {a['n']} 個實例的包圍球在主鏡頭外。"
            )
    a = max(results[0]["mats"], key=lambda m: m["c"] - m["s"])
    meshes = [o for o in results[0]["obj"] if o["mid"] == a["id"] and o["c"] > o["s"]]
    lines.append(
        f"- 出生點的 {label(a)} 平均每格主畫面 {(a['c']-a['s'])/120:.1f} calls，關聯到 {len(set(o['gid'] for o in meshes))} 份主畫面幾何。先核對可共用空間分區的靜態網格，單純共用這個材質仍會逐物件提交。"
    )
    shadow_only = [a for a in plaza["obj"] if a["s"] == a["c"]]
    if shadow_only:
        a = max(shadow_only, key=lambda o: o["st"])
        lines.append(
            f"- 廣場有 {len(shadow_only)} 個物件只參與陰影，合計平均每格 {sum(o['st'] for o in shadow_only)/120:,.0f} 個三角形。最重的 {label(a)} 佔 {a['st']/120:,.0f}。可先測低模投影，畫面外的建物仍可能在畫面內留下陰影。"
        )
    # 同一個實例群可能被全圖共用，逐站找出完全在視錐外的情況。
    field = results[3]
    missed = [a for a in field["obj"] if a.get("inst") and a["out"] == a["n"] and a["t"] > a["st"]]
    lines.append(
        f"- 城外原野末格有 {len(missed)} 組主畫面實例的包圍球全部在視錐外，這些群組平均仍提交 {sum(a['t']-a['st'] for a in missed)/120:,.0f} 個主畫面三角形。可先跳過整群畫外實例，不用拆分現有批次。"
    )
    return lines + [""]


def advice(results):
    estimates = [opportunities(d) for d in results]

    def peak(k):
        i = max(range(len(results)), key=lambda j: estimates[j][k])
        return results[i]["site"][0], estimates[i][k]

    def source(a):
        return a["name"].split("@")[0]

    def site(d):
        return d["site"][0]

    def high(k):
        return max(results, key=lambda d: median(column(d, k)))

    heavy = high(1)
    draws = high(0)
    shadow = high(3)
    triangles = median(column(heavy, 1))
    cost = median(column(shadow, 3))
    calls = median(column(shadow, 2))
    name, batch = peak("batch")
    inst_site, inst = peak("instance")
    cull_site, outside = peak("outside")
    tex_site, large = peak("large")
    skin_site, skin = peak("skin")
    terrain = peak("terrain")[1]

    def walls(d):
        return sum(a["t"] / 120 for a in d["obj"] if source(a) in ("城牆0", "城牆1", "塔樓0", "塔樓1"))

    wall = max(results, key=walls)
    lines = [
        "## 建議先做的兩項驗證",
        "",
        f"**優先驗證陰影範圍與畫外實例剔除。** {site(shadow)}每格陰影中位數 {cost:,.0f} 個三角形，佔該站總量 {cost/median(column(shadow,1)):.0%}。{cull_site}末格的實例包圍球檢查，估計約 {outside:,.0f} 個主畫面三角形屬於視錐外的實例。兩項都能先保留原模型、貼圖與近景細節，從縮小提交範圍著手。",
        "",
        f"提交次數最高的是{site(draws)}（中位數 {median(column(draws,0)):,.0f}），三角形最多的是{site(heavy)}（中位數 {triangles:,.0f}）。兩項需分別追蹤，合批本身不會減少面數。",
        "",
        *observations(results),
        "## 改善清單與分工",
        "",
        "下表為用這輪量測做的情境試算。收益以單格提交量或紋理容量表示，尚未套用或做 A/B 測試。各列會重疊，不能相加或直接換算成 FPS。Astra 可先做離線工具或獨立模組，正式場景的呼叫與開關由 Claude 在 index.html 接入。",
        "",
        "| 優先度與方向 | 收益試算 | 分工與驗收風險 |",
        "|---|---|---|",
        f"| P0 陰影投射範圍 | {site(shadow)}若剔除 20% 陰影提交且面數同比例下降，每格約少 {calls*.2:,.0f} calls、{cost*.2:,.0f} 三角形。 | Claude 測試將 sun.shadow.camera 的 ±70 m 收至 ±55 m，遠景用低模投影。保留主角與敵人，需檢查畫外高塔投影、日照方向與邊緣閃爍。只調低陰影貼圖解析度不減 calls。 |",
        f"| P0 實例視錐剔除 | {cull_site}若只回收估計畫外主畫面量的 1/3，約少 {outside/3:,.0f} 三角形。 | Astra 做空間索引和重用矩陣，Claude 在 wallLOD、updTrees、instM 接入。主畫面與光源需分開判斷，風擺、正規化頂點和遠景鏡頭要放寬邊界。分塊後也要檢查 calls 是否反增。 |",
        f"| P1 城牆與塔樓 LOD | {site(wall)}近、中級合計約 {walls(wall):,.0f} 三角形。若其中 1/4 提前切換，低一級保留約 1/4 面數，約少 {walls(wall)*.25*.75:,.0f}。 | Claude 先只在 low 比較 wallLOD 的 35/110 m 與 30/90 m，Astra 可做切換遲滯模組。風險為城門剪影跳動和陰影變化，碰撞仍用原資料。 |",
        f"| P1 靜態物件合批 | {name}同材質候選約 {batch:,.0f} calls，若 1/3 可安全合併，約少 {batch/3:,.0f}。 | Astra 做 BufferGeometry 屬性相容檢查與分區合併，Claude 擴充 staticCands／mergeStatic。保留現有合批，排除動畫、互動、不同陰影設定與可卸載 LOD。合太大會損失剔除。 |",
        f"| P1 重複模型 InstancedMesh | {inst_site}同幾何同材質候選約 {inst:,.0f} calls，完成一半約少 {inst/2:,.0f}。此數包含於合批候選。 | Astra 輸出重複物件清單和實例轉換器，Claude 接入 placeM。已實例化的群組不再計入。檢查負縮放、拾取 ID 和隱藏個別物件。 |",
        f"| P1 貼圖尺寸 | {tex_site}長邊至少 2048 的估計用量 {large:.1f} MiB。若其中 1/3 的容量可將寬高各減半，約省 {large*.25:.1f} MiB。 | Astra 產生遠景縮圖與清單，Claude 讓 low 只載入所需版本。保留近景招牌、臉部與高頻法線。原圖若仍同時駐留，可能更耗記憶體。 |",
        f"| P2 地形分塊 | 每格全圖地形約 {terrain:,.0f} 三角形。切成共邊網格後若可剔除 1/2，少 {terrain/2:,.0f}，代價為每多一塊可見網格多一次提交。 | Astra 做索引分區及接縫測試，Claude 於地形建立時接入。共享原高度、法線、材質和水岸資料，避免接縫或碰撞改變。 |",
        f"| P2 骨架可見性 | {skin_site}關閉自動裁切的骨架主畫面量約 {skin:,.0f} 三角形。若實測其中 1/4 完全畫外，少 {skin/4:,.0f}。 | Astra 離線求全動作包圍體，Claude 在 stepMobs、NPC 更新前做粗篩。保留 AI 與戰鬥，檢查突進、武器、頭髮和離鏡投影，不能直接打開所有 frustumCulled。 |",
        "| P2 材質共用 | 只共用材質不會減少 calls。若找出 10 組可共用材質且能同步合批的成對物件，每個可見通道至多省 10 calls。 | Astra 比對貼圖、色彩空間、透明、頂點色、著色器和 uniforms，Claude 在載入時快取相同材質。保留閃白與淡出特例，避免換色串到其他角色。 |",
        "",
        "合批試算按主畫面不透明、非實例、非蒙皮物件，依外層節點所在 40 m 方格、材質 ID、renderOrder 分組，每組平均 calls 扣 1，最低為 0。實例化再要求相同幾何 ID。共用原點、群組材質和動態物件都可能高估，需逐組篩選。畫外量用末格各實例包圍球與主鏡頭視錐比對，按各群畫外比例乘該群平均主畫面三角形。未模擬遮擋，不能據此直接關閉物件。",
    ]
    return lines


def split_passes(results):
    lines = [
        "",
        "### 主畫面與陰影的物件熱點",
        "",
        "各欄按該通道平均三角形由高到低，列前三名。相同物件可出現在兩欄。",
        "",
        "| 地點 | 主畫面 | 陰影 |",
        "|---|---|---|",
    ]
    for d in results:

        def top(key):
            return "<br>".join(
                f"{label(a)} · {key(a)/120:,.0f}" for a in sorted(d["obj"], key=key, reverse=True)[:3]
            )

        lines.append(
            "| "
            + d["site"][0]
            + " | "
            + top(lambda a: a["t"] - a["st"])
            + " | "
            + top(lambda a: a["st"])
            + " |"
        )
    return lines


def render(results):
    assert [tuple(d["site"]) for d in results] == SITES
    first = results[0]
    assert all(d["size"] == first["size"] for d in results)
    wolves = results[-1]
    lynx = results[-2]
    w, h = first["size"]
    args = "AUDIT_MESA=1 " if "llvmpipe" in first["device"] else ""
    intro = [
        "# 登界第一層試玩版 · WebGL 畫面與效能稽核",
        "",
        f"正式地圖，低畫質，{len(results)} 站各 120 格。Chromium {first['version']}，three.js r128，繪圖緩衝區 {w} × {h}。繪圖裝置為 {first['device']}。",
        "",
    ]
    methods = [
        "",
        "## 如何重跑與解讀",
        "",
        "在儲存庫根目錄準備 Python Playwright、Chromium 及 three@0.128.0。沿用 smoke.py 的本機伺服器與腳本替換，THREE 可指定套件目錄。",
        "",
        "```sh",
        args + "python3 map/dev/test/perf/audit.py",
        "```",
        "",
        "- Linux 的 AUDIT_MESA=1 使用無視窗 EGL。省略時使用 smoke.py 的 Chromium 啟動方式。設定 AUDIT_RAW 為可寫入檔案路徑可保留每站原始統計。程式在檢查通過後覆寫本報告。",
        "- 開啟 map/index.html?go&q=low，等主角、生物和延遲靜態合批，再按表中順序傳送。遊戲初始位置在西門外，另測營火廣場。每站先實繪 14 格、等附近 LOD 載入，另暖機 4 格。關閉自動迴圈以固定每次推進 1/30 秒，不跳過繪製，也不跑動態解析度調節。站點座標是傳送完成時的位置，戰鬥中的推移、鏡頭震動與背景活動保留。",
        f"- 薩洛坡有 {sum(x>0 for x in column(lynx,10))} 格啟用夜鉤猞近景。最後一站叫醒三狼並預排撲擊、啃咬、咬擊，{sum(x==3 for x in column(wolves,9))} 格同時有三隻近景警戒狼，{sum(column(wolves,11))} 格至少一隻在 strike。其餘格包含追擊、預備與恢復。遊走和戰鬥有隨機性。",
        "- r128 預設在陰影完成後重設 renderer.info。這裡每次 render 前重設一次，依 renderBufferDirect 前後差值按物件與實際材質歸戶，含實例倍數。兩種歸戶的總提交、總三角形和陰影加總均須與逐格資料吻合。P95 取排序後第 114 格。",
        "- CPU 端用 performance.now 量同步經過時間。邏輯包含戰鬥、動畫、介面和小地圖，繪製包含場景遍歷、陰影、WebGL 提交、歸戶成本和可能的驅動等待。每格結束讀回 1 像素，另列同步等待。此方法無法分辨執行緒純運算時間與驅動阻塞，也未測 GPU 時間。軟體繪圖結果不能外推玩家 FPS，發版前需在目標裝置與解析度複測。",
        "- 已登記數量取 renderer.info.memory，沿用同一頁，含先前站點仍保留的資源。MiB 是該站實際繪製物件所引用資源的聯集，幾何按索引、頂點、變形與實例屬性陣列去重，交錯屬性共用一次。貼圖按物件去重，含骨架與陰影，通常以 RGBA8 估，資料貼圖按元素寬度調整，mipmap 乘 4/3，壓縮圖取各層位元組。未涵蓋僅在編譯時注入的貼圖、已卸載的臨時資源、深度緩衝、驅動開銷與 CPU 副本。不能當成總顯存，也不能把站點相加。",
    ]
    return (
        "\n".join(
            intro
            + advice(results)
            + [""]
            + tables(results)
            + split_passes(results)
            + methods
            + rankings(results)
        )
        + "\n"
    )


if __name__ == "__main__":
    report = render(collect())
    (ROOT / "map/dev/docs/perf_audit_1215.md").write_text(report, encoding="utf-8")
