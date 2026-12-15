"""第一幕巡檢。依賴同 perf/audit.py，另需 numpy、Pillow、scipy。由儲存庫根目錄執行。"""

import base64
import json
import math
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

import numpy as np
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "perf"))
from audit import ROOT, Local, scripts

OUT = ROOT / "map/dev/out/visual_1215"
DOC = ROOT / "map/dev/docs/visual_sweep_1215.md"


# 只在本機 HTTP 回應暴露表格與模型名稱，不改磁碟上的地圖或碰撞。
def instrument():
    html = (ROOT / "map/index.html").read_text()
    for old, new in [
        ("function toPhong(root,n){", "function toPhong(root,n){root.userData.asset=n;"),
        ("FOOT.push({X:o.X", "FOOT.push({asset:tpl.userData.asset,X:o.X"),
        ("function instM(tpl,list){", "function instM(tpl,list){(window.batches??=[]).push({tpl,list});"),
        ("NPCMIX.push(m);", "m.key=n;m.label=t;NPCMIX.push(m);"),
        ("camera.updateMatrixWorld();OCC.value", "camera.updateMatrixWorld();wallLOD(true);OCC.value"),
        ("BRM.push({segs,ims,last:null})", 'BRM.push({key:"DK1",segs,ims,last:null})'),
        (
            "L.forEach(([x,y,t],i)=>im.setMatrixAt",
            "im.userData.pile=1;L.forEach(([x,y,t],i)=>im.setMatrixAt",
        ),
        (
            "window.__v6={",
            """window.routeData={NPCS,PH,DKSEG,BRM,MAIN,MAINN,SIG,LAMPS,TSEG,E,
        spawn:[P.X,P.Y],reset:()=>{camEff=cam.dist},warm:()=>updLazy(1),wall:()=>wallLOD(true)};
        window.__v6={""",
        ),
    ]:
        if html.count(old) != 1:
            raise RuntimeError("地圖接點已變更 " + old)
        html = html.replace(old, new)
    return html


INIT = r"""
() => {
  const d = __dbg,
    v = __v6,
    a = routeData,
    T = THREE,
    r = d.renderer,
    c = d.camera,
    gl = r.getContext()
  if (T.REVISION !== '128') throw Error('需要 three r128')
  const ext = gl.getExtension('WEBGL_debug_renderer_info'),
    device = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
  const sites = []
  function add(name, x, y) {
    if (!Number.isFinite(x + y)) throw Error(name)
    const old = sites.find((s) => Math.hypot(s.x - x, s.y - y) < 0.01)
    if (old) old.name += '／' + name
    else sites.push({ name, x, y })
  }
  add('出生點', ...a.spawn)
  const west = Math.min(...v.WSEG.map((w) => w[0]))
  const towers = a.TSEG.filter((t) => t[0] === west).sort((p, q) => p[1] - q[1])
  add('西門', west, (towers[1][1] + towers[2][1]) / 2)
  const fire = v.TOWN.find((t) => t.n === '公共營火')
  add('營火廣場', fire.x, fire.y)
  const stalls = v.FOOT.filter((f) => /^A24/.test(f.asset))
    .sort((p, q) => q.X - p.X)
    .slice(0, 6)
  if (stalls.length !== 6) throw Error('東市模型未備齊')
  add(
    '東市',
    stalls.reduce((n, t) => n + t.X, 0) / 6,
    (Math.max(...stalls.map((t) => t.Y - t.hz)) + Math.min(...stalls.map((t) => t.Y + t.hz))) / 2,
  )
  a.DKSEG.forEach(([x, y, u, w], i) => add('碼頭' + (i + 1), (x + u) / 2, (y + w) / 2))
  add('城牆外原野', ...d.ROUTES.ring.P.at(-2))
  add('薩洛坡信號柱', ...a.SIG[0])
  a.MAIN.slice(0, 4).forEach(([x, y], i) => add('0' + (i + 1) + ' ' + a.MAINN[i], x, y))
  const post = v.FOOT.filter((f) => f.asset === 'A18').sort((p, q) => p.X - q.X)[0]
  add('02 梅朵原巡守哨', post.X, post.Y)
  add('03 城碼頭潮位柱', a.PH.tide[0].x, a.PH.tide[0].y)
  add('04 第一盞燈', ...a.LAMPS[0])
  for (const [n, x, y, rot, label] of a.NPCS) add(label, x, y)
  const lods = v.FOOT.filter((f) => f.root.visible && f.root.children[0]?.isLOD)
  const frame = () => {
    a.reset()
    d.frame(1, 0)
  }
  const canvas = document.createElement('canvas')
  canvas.width = r.domElement.width
  canvas.height = r.domElement.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  function read() {
    if (gl.isContextLost() || !r.info.render.calls) throw Error('WebGL 繪製失敗')
    ctx.drawImage(r.domElement, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.88).split(',')[1]
  }
  window.sweep = {
    move(i) {
      const s = sites[i]
      d.teleport(s.x, s.y)
      d.cam.yaw = d.P.head = 0
      a.reset()
      d.frame(1, 1 / 30)
      a.warm()
      return [d.P.X, d.P.Y]
    },
    travel() {
      // 另存實際平移視點作為視差對照，物件和動畫時鐘維持在同一格。
      const p = c.position.clone(),
        out = []
      for (const dz of [2, -2]) {
        c.position.copy(p)
        c.position.z += dz
        c.updateMatrixWorld()
        a.wall()
        r.render(d.scene, c)
        out.push(read())
      }
      c.position.copy(p)
      c.updateMatrixWorld()
      a.wall()
      return out
    },
    shot(j) {
      d.cam.yaw = d.P.head = (j * Math.PI) / 4
      frame()
      const image = read(),
        p = c.position.clone(),
        q = new T.Vector3(Math.sin(d.cam.yaw), 0, -Math.cos(d.cam.yaw))
      const changed = [],
        fr = new T.Frustum().setFromProjectionMatrix(
          new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
        )
      for (const f of lods) {
        const o = f.root.children[0]
        const level = (k) =>
          o.levels.filter(
            (l) => l.distance <= p.clone().addScaledVector(q, k).distanceTo(f.root.position) / c.zoom,
          ).length - 1
        const lo = level(-2),
          hi = level(2)
        if (
          lo === hi ||
          !fr.intersectsSphere(
            new T.Sphere(
              f.root.position.clone().add(new T.Vector3(0, f.h / 2, 0)),
              Math.hypot(f.r, f.h / 2),
            ),
          )
        )
          continue
        const center = f.root.position.clone()
        center.y += f.h / 2
        const z = -center.clone().applyMatrix4(c.matrixWorldInverse).z
        center.project(c)
        changed.push({
          o,
          lo,
          hi,
          info: [
            f.asset,
            f.X,
            f.Y,
            lo,
            hi,
            center.x,
            center.y,
            (Math.hypot(f.r, f.h / 2) * c.projectionMatrix.elements[5]) / Math.max(0.1, z),
          ],
        })
      }
      // 用前後各 2 m 的鏡頭位置呼叫正式 LOD.update，固定投影與時間，避免把視差誤判為跳動。
      const pair = []
      if (changed.length) {
        r.shadowMap.autoUpdate = false
        for (const k of [-2, 2]) {
          c.position.copy(p).addScaledVector(q, k)
          c.updateMatrixWorld()
          for (const { o } of changed) {
            o.autoUpdate = false
            o.update(c)
          }
          c.position.copy(p)
          c.updateMatrixWorld()
          r.render(d.scene, c)
          pair.push(read())
        }
        r.shadowMap.autoUpdate = true
        for (const { o } of changed) {
          o.autoUpdate = true
          o.update(c)
        }
      }
      const actors = [
        ...v.NPCMIX.map((m) => [m.label, m.X, m.Y, m.g.position.y]),
        ...d.MOBS.filter((m) => m.g.visible).map((m) => [m.sp, m.X, m.Y, m.g.position.y]),
      ]
      return {
        image,
        pair,
        actors,
        changes: changed.map((t) => t.info),
        camera: [...p.toArray(), ...c.matrixWorldInverse.elements, ...c.projectionMatrix.elements],
        calls: r.info.render.calls,
      }
    },
  }
  return { sites, device, size: [canvas.width, canvas.height], foot: v.FOOT.length, npc: v.NPCMIX.length }
}
"""
# 用同一個中景模板比對各物件，避免把遠近兩個版本當作重疊。重用幾何只回讀一次。
INVENTORY = r"""
(sites) => {
  const T = THREE,
    a = routeData,
    v = __v6,
    geo = new Map(),
    items = [],
    origin = a.E(0, 0)
  const near = (x, y) => sites.some((s) => Math.hypot(x - s.x, y - s.y) <= 25)
  function mesh(key, x, y, o, m, table) {
    if (!near(x, y)) return
    const g = o.geometry,
      t = o.material.map
    geo.set(g.id, g)
    items.push({
      key,
      x,
      y,
      table,
      id: g.id,
      m: m.toArray(),
      tex: t?.image?.width && t.image.height ? [t.image.width, t.image.height] : null,
    })
  }
  __dbg.scene.updateMatrixWorld(true)
  for (const f of v.FOOT) {
    if (!f.root.visible) continue
    let o = f.root.children[0]
    if (o.isLOD) o = o.levels[1].object
    const town = v.TOWN.find((t) => Math.hypot(t.x - f.X, t.y - f.Y) < 0.4)
    const key = f.asset
    const table = town
      ? 'TOWN ' + town.n
      : /^(HS1|MB1|OT1|TP1|ST1|SG1|LP1|FN1|HB1|SC1|A18)$/.test(key)
        ? 'act1Models'
        : /^A21|^A08/.test(key)
          ? 'PLACE／placeModels'
          : /^A24/.test(key)
            ? 'MARKET／ST'
            : 'placeModels／PM'
    o.traverse((m) => {
      if (m.isMesh) mesh(key, f.X, f.Y, m, m.matrixWorld, table)
    })
  }
  for (const { tpl, list } of window.batches) {
    const b = tpl.userData.bb,
      off = new T.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)
    for (const p of list) {
      const M = new T.Matrix4()
        .compose(
          a.E(p.X, p.Y, p.y),
          new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), p.rot || 0),
          new T.Vector3(p.s, p.sy ?? p.s, p.s),
        )
        .multiply(off)
      tpl.traverse((o) => {
        if (o.isMesh)
          mesh(
            tpl.userData.asset,
            p.X,
            p.Y,
            o,
            M.clone().multiply(o.matrixWorld),
            p.s && tpl.userData.asset === 'P26' ? 'PILES' : 'LP／heads',
          )
      })
    }
  }
  for (const [key, w, table] of [
    ['WL1', v.WALLM, 'WSEG'],
    ['TW1', v.TOWERM, 'TSEG'],
    ...a.BRM.map((b) => [b.key || 'BR1', b, b.key ? 'DKSEG' : 'BRSEG']),
  ]) {
    const o = w.ims[1]
    for (const s of w.segs) mesh(key, s.X, s.Y, o, s.M.clone().multiply(o.userData.loc), table)
  }
  __dbg.scene.traverse((o) => {
    if (!o.userData.pile) return
    for (let i = 0; i < o.count; i++) {
      const m = new T.Matrix4()
      o.getMatrixAt(i, m)
      mesh('PL1', m.elements[12] - origin.x, origin.z - m.elements[14], o, m, 'PLSEG')
    }
  })
  function encode(ar) {
    const bytes = new Uint8Array(ar.buffer)
    let text = ''
    for (let i = 0; i < bytes.length; i += 16384)
      text += String.fromCharCode(...bytes.subarray(i, i + 16384))
    return btoa(text)
  }
  // r128 的 getX 不代為正規化。依 GPU 的整數格式還原量化座標。
  function attr(b) {
    if (!b) return null
    const ar = b.isInterleavedBufferAttribute ? b.data.array : b.array
    const div = b.normalized
      ? { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[ar.constructor.name] || 1
      : 1
    const out = new Float32Array(b.count * b.itemSize)
    for (let i = 0; i < b.count; i++)
      for (let j = 0; j < b.itemSize; j++) {
        const t = b[['getX', 'getY', 'getZ'][j]](i) / div
        out[i * b.itemSize + j] = b.normalized ? Math.max(-1, t) : t
      }
    return encode(out)
  }
  window.geometryData = (id) => {
    const g = geo.get(id)
    return [
      attr(g.attributes.position),
      attr(g.attributes.uv),
      g.index ? encode(Uint32Array.from(g.index.array)) : null,
    ]
  }
  return { items, origin: origin.toArray(), ids: [...geo.keys()] }
}
"""


def inventory(page, sites):
    info = page.evaluate(INVENTORY, sites)
    print("模型及幾何", len(info["items"]), len(info["ids"]), flush=True)
    geo = {}
    for k in info["ids"]:
        pos, uv, idx = page.evaluate("id=>geometryData(id)", k)
        p = np.frombuffer(base64.b64decode(pos), "<f4").reshape(-1, 3)
        u = None if not uv else np.frombuffer(base64.b64decode(uv), "<f4").reshape(-1, 2)
        ix = np.arange(len(p)) if idx is None else np.frombuffer(base64.b64decode(idx), "<u4")
        geo[k] = (p, u, ix.reshape(-1, 3))
    corners = []
    for obj in info["items"]:
        p, u, ix = geo[obj["id"]]
        m = np.array(obj["m"]).reshape(4, 4).T
        # 將渲染世界 X、Y、Z 還原為地圖 X、Y、高度
        world = (p @ m[:3, :3].T + m[:3, 3] - info["origin"])[:, [0, 2, 1]] * [1, -1, 1]
        obj.update(p=world, u=u, ix=ix, lo=world.min(0), hi=world.max(0))
        x, y = obj["lo"][:2]
        X, Y = obj["hi"][:2]
        corners.append([[x, y], [x, Y], [X, y], [X, Y]])
    heights = page.evaluate(
        """cs=>cs.map(pts=>pts.map(([x,y])=>{
      const g=__dbg.gridH(x,y)
      return [g,__dbg.walkTop(x,y,g),__dbg.walkTop(x,y,999)]
    }))""",
        corners,
    )
    for obj, h in zip(info["items"], heights):
        obj["ground"] = h
    return info["items"]


def capture():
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
        page = browser.new_page(viewport={"width": 640, "height": 360})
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
        page.route(
            "**/map/index.html?*",
            lambda r: r.fulfill(body=instrument(), content_type="text/html; charset=utf-8"),
        )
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
        page.wait_for_function(
            '()=>__v6.NPCMIX.length===routeData.NPCS.length && __act1 && __v6.FOOT.some(f=>f.asset==="ST1")',
            timeout=60000,
        )
        data = page.evaluate(INIT)
        print(data, flush=True)
        items = inventory(page, data["sites"])
        OUT.mkdir(parents=True, exist_ok=True)
        for i, site in enumerate(data["sites"]):
            site["actual"] = page.evaluate("i=>sweep.move(i)", i)
            page.wait_for_function(
                "()=>Object.values(__v6.LAZY).every(x=>x.st!==1)", polling=200, timeout=120000
            )
            site["frames"] = []
            for j in range(8):
                stem = f"{i+1:02}_{j*45:03}"
                result = page.evaluate("j=>sweep.shot(j)", j)
                (OUT / (stem + ".jpg")).write_bytes(base64.b64decode(result.pop("image")))
                for suffix, img in zip(["back", "front"], result.pop("pair")):
                    (OUT / (stem + "_" + suffix + ".jpg")).write_bytes(base64.b64decode(img))
                site["frames"].append(dict(stem=stem, **result))
            print(i + 1, site["name"], site["actual"], flush=True)
            (OUT / "frames.json").write_text(json.dumps(data, ensure_ascii=False))
        travel(page, data)
        browser.close()
        server.shutdown()
        if errors:
            raise RuntimeError(errors[:8])

        return data, items


def travel(page, data):
    for i, site in enumerate(data["sites"]):
        page.evaluate("i=>sweep.move(i)", i)
        page.wait_for_function(
            "()=>Object.values(__v6.LAZY).every(x=>x.st!==1)", polling=200, timeout=120000
        )
        for suffix, img in zip(["south", "north"], page.evaluate("sweep.travel()")):
            (OUT / f"{i+1:02}_{suffix}.jpg").write_bytes(base64.b64decode(img))
        print("實移", i + 1, flush=True)


def dot(a, b):
    return np.einsum("...i,...i->...", a, b)


def normals(t):
    return np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])


def uv_check(obj):
    """以共用幾何邊找同材質鄰面，跨 UV 接縫也比較。密度單位為像素／公尺。"""
    p, ix, uv, tex = (obj[k] for k in ("p", "ix", "u", "tex"))
    if tex is None or uv is None or not np.isfinite(uv).all():
        return "缺底色圖或有效 UV"
    area = np.linalg.norm(normals(p[ix]), axis=1)
    a, b, c = (uv[ix] * tex).transpose(1, 0, 2)
    b, c = b - a, c - a
    pixels = abs(b[:, 0] * c[:, 1] - b[:, 1] * c[:, 0])
    den = np.sqrt(pixels / np.maximum(area, 1e-14))
    if not np.any(den):
        return "全部 UV 退化"
    welded = np.unique(p, axis=0, return_inverse=True)[1].ravel()[ix]
    edges = np.sort(np.stack((welded, np.roll(welded, 1, axis=1)), axis=-1), axis=2)
    keys = (edges[:, :, 0].astype(np.int64) * len(p) + edges[:, :, 1]).ravel()
    order = keys.argsort()
    left, right = order[:-1], order[1:]
    same = keys[left] == keys[right]
    i, j = left[same] // 3, right[same] // 3
    ok = (i != j) & (area[i] > 1e-9) & (area[j] > 1e-9)
    i, j = i[ok], j[ok]
    ratio = np.maximum(den[i], den[j]) / np.maximum(1e-12, np.minimum(den[i], den[j]))
    bad = ratio >= 4
    if bad.any():
        k = ratio.argmax()
        value = "退化" if min(den[i[k]], den[j[k]]) == 0 else f"{ratio[k]:.1f} 倍"
        return f"{bad.sum()} 條邊，面 {i[k]}/{j[k]} {value}"


def face_pairs(a, b, same):
    """按三角形包圍球半徑分桶，找外框距離不超過 2 mm 的面對。"""
    from scipy.spatial import cKDTree

    x, y = a.mean(1), b.mean(1)
    rx = np.linalg.norm(a - x[:, None], axis=2).max(1)
    ry = np.linalg.norm(b - y[:, None], axis=2).max(1)
    lo, hi = b.min(1), b.max(1)
    groups = np.floor(np.log2(np.maximum(0.01, ry)))
    for k in np.unique(groups):
        ids = np.flatnonzero(groups == k)
        tree = cKDTree(y[ids])
        for h in range(0, len(x), 500):
            q = tree.query_ball_point(x[h : h + 500], rx[h : h + 500] + ry[ids].max() + 0.002)
            size = np.fromiter(map(len, q), int)
            if not size.sum():
                continue
            i = h + np.repeat(np.arange(len(q)), size)
            j = ids[np.concatenate(q).astype(int)]
            ok = ((a[i].min(1) < hi[j] + 0.002) & (a[i].max(1) > lo[j] - 0.002)).all(1)
            if same:
                ok &= i < j
            if ok.any():
                yield i[ok], j[ok]


def crosses(a, b):
    """線段穿越三角形內部，排除僅共用頂點與貼邊的接觸。"""
    u, v = b[:, 1] - b[:, 0], b[:, 2] - b[:, 0]
    for k in range(3):
        start = a[:, k] - b[:, 0]
        edge = a[:, (k + 1) % 3] - a[:, k]
        h = np.cross(edge, v)
        det = dot(h, u)
        inv = np.divide(1.0, det, out=np.zeros_like(det), where=abs(det) > 1e-12)
        s = dot(h, start) * inv
        q = np.cross(start, u)
        t = dot(q, edge) * inv
        depth = dot(q, v) * inv
        valid = (s > 1e-6) & (t > 1e-6) & (s + t < 1 - 1e-6) & (depth > 1e-5) & (depth < 1 - 1e-5)
        if valid.any():
            j = valid.argmax()
            return b[j, 0] + start[j] + depth[j] * edge[j]


def planes(a, b):
    # 兩個面法線可反向。再以投影分離軸排除只在同一無限平面上的遠端面。
    n, m = normals(a), normals(b)
    n /= np.maximum(1e-16, np.linalg.norm(n, axis=1))[:, None]
    m /= np.maximum(1e-16, np.linalg.norm(m, axis=1))[:, None]
    dist = abs(dot(b - a[:, :1], n[:, None])).max(1)
    keep = (abs(dot(n, m)) >= math.cos(math.radians(0.5))) & (dist < 0.002)
    if not keep.any():
        return
    a, b, n, dist = a[keep], b[keep], n[keep], dist[keep]
    ok = np.ones(len(a), bool)
    for tri in (a, b):
        for k in range(3):
            axis = np.cross(n, tri[:, k] - tri[:, k - 1])
            x, y = dot(a, axis[:, None]), dot(b, axis[:, None])
            ok &= np.minimum(x.max(1), y.max(1)) - np.maximum(x.min(1), y.min(1)) > 1e-5 * np.linalg.norm(
                axis, axis=1
            )
    if ok.any():
        k = ok.argmax()
        return (a[k].mean(0) + b[k].mean(0)) / 2, dist[k]


def intersect(u, v):
    same = u is v
    low = np.maximum(u["lo"], v["lo"]) - 0.002
    high = np.minimum(u["hi"], v["hi"]) + 0.002

    def part(o):
        t = o["p"][o["ix"]]
        if same:
            # 同一模型內只比對有可見面積的面，避免細碎雕花淹沒清單。
            return t[np.linalg.norm(normals(t), axis=1) > 0.01]
        return t[((t.max(1) >= low) & (t.min(1) <= high)).all(1)]

    a = part(u)
    b = a if same else part(v)
    hit = flat = None
    if len(a) and len(b):
        for i, j in face_pairs(a, b, same):
            if flat is None:
                flat = planes(a[i], b[j])
            if hit is None and not same:
                hit = crosses(a[i], b[j])
                if hit is None:
                    hit = crosses(b[j], a[i])
            if flat is not None and (same or hit is not None):
                break
    return hit, flat


def ground_check(obj):
    gaps = obj["lo"][2] - np.array(obj["ground"])
    # 同時檢查裸地、地面步高及高架站面，取與模型底部最接近者。
    near = gaps[np.arange(4), abs(gaps).argmin(axis=1)]
    if np.max(abs(near)) <= 0.2:
        return
    verdict = "四角懸空" if min(near) > 0.2 else "四角埋地" if max(near) < -0.2 else "局部高差"
    return verdict + f" {min(near):+.2f}～{max(near):+.2f} m"


def key(o):
    return o["key"], o["x"], o["y"]


def models(items):
    from collections import defaultdict

    groups = defaultdict(list)
    for obj in items:
        groups[key(obj)].append(obj)
    return [max(group, key=lambda t: np.prod(t["hi"] - t["lo"])) for group in groups.values()]


def static_scan(items):
    results = []
    for obj in models(items):
        issue = ground_check(obj)
        if issue:
            results.append((1, key(obj), None, issue))
    for i, obj in enumerate(items):
        uv = uv_check(obj)
        if uv:
            results.append((5, key(obj), None, uv))
        for other in items[i:]:
            if (np.minimum(obj["hi"], other["hi"]) + 0.002 < np.maximum(obj["lo"], other["lo"])).any():
                continue
            hit, flat = intersect(obj, other)
            if hit is not None and key(obj) != key(other):
                results.append((2, key(obj), key(other), f"面相交，高 {hit[2]:.2f} m"))
            if flat is not None:
                results.append(
                    (4, key(obj), key(other), f"面距 ≤ {flat[1]*1000:.3f} mm，高 {flat[0][2]:.2f} m")
                )
        if i % 50 == 0:
            print("靜態檢查", i, len(results), flush=True)
    return results


def solid_levels(obj, x, y, z):
    """從軀幹中心向上投射，奇數次穿面代表封閉網格內部。"""
    tri = obj["p"][obj["ix"]]
    a, b, c = tri.transpose(1, 0, 2)
    b, c = b - a, c - a
    dx, dy = x - a[:, 0], y - a[:, 1]
    det = b[:, 0] * c[:, 1] - c[:, 0] * b[:, 1]
    inv = np.divide(1.0, det, out=np.zeros_like(det), where=abs(det) > 1e-12)
    u = (dx * c[:, 1] - dy * c[:, 0]) * inv
    v = (dy * b[:, 0] - dx * b[:, 1]) * inv
    heights = (a[:, 2] + b[:, 2] * u + c[:, 2] * v)[(u >= 0) & (v >= 0) & (u + v <= 1)]
    cuts = np.unique(heights.round(5))
    return ((np.searchsorted(cuts, z) % 2) == 1) if len(cuts) % 2 == 0 else np.zeros(len(z), bool)


def actor_scan(data, items):
    found = {}
    # 以相機實拍當格的位置為準，對巡邏角色按實際站位去重。
    for site in data["sites"]:
        sx, sy = site["actual"]
        for frame in site["frames"]:
            for name, x, y, z in frame["actors"]:
                if math.hypot(x - sx, y - sy) > 25:
                    continue
                npc = name.startswith("N")
                h = 1.7 if npc else 0.95
                levels = z + h * np.array([0.2, 0.4, 0.6, 0.8])
                for obj in items:
                    lo, hi = obj["lo"], obj["hi"]
                    radius = 0.32 if npc else 0.35
                    if not (
                        lo[0] - radius < x < hi[0] + radius
                        and lo[1] - radius < y < hi[1] + radius
                        and lo[2] < z + h
                        and hi[2] > z + 0.1
                    ):
                        continue
                    k = (name, key(obj))
                    if k in found and found[k][0] == 6:
                        continue
                    inside = solid_levels(obj, x, y, levels)
                    kind = 6 if inside.sum() >= 2 else 2
                    if kind == 2:
                        if not npc or k in found:
                            continue
                        # 檢查軀幹四周與模型三角面的最短水平距離。
                        t = obj["p"][obj["ix"]]
                        a = t.reshape(-1, 3)
                        b = np.roll(t, 1, axis=1).reshape(-1, 3)
                        hit = False
                        for height in levels:
                            use = (a[:, 2] > height) != (b[:, 2] > height)
                            d = b[use] - a[use]
                            p = a[use, :2] + d[:, :2] * ((height - a[use, 2]) / d[:, 2])[:, None]
                            if not len(p):
                                continue
                            left, right = p.reshape(-1, 2, 2).transpose(1, 0, 2)
                            ab = right - left
                            q = left - [x, y]
                            w = np.clip(-dot(q, ab) / np.maximum(1e-12, dot(ab, ab)), 0, 1)
                            if np.linalg.norm(q + w[:, None] * ab, axis=1).min() < radius:
                                hit = True
                                break
                        if not hit:
                            continue
                    msg = (
                        f"軀幹中心 {inside.sum()}/4 層在網格內"
                        if kind == 6
                        else "NPC 軀幹距模型面 < 0.32 m"
                    )
                    found[k] = (kind, (name, x, y), key(obj), msg)
    return list(found.values())


def delta(a, b):
    from PIL import Image

    def read(name):
        with Image.open(OUT / (name + ".jpg")) as img:
            return np.asarray(img.convert("RGB"), dtype=np.int16)

    return abs(read(a) - read(b)).mean(axis=2) > 20


def lod_scan(data):
    found = {}
    for i, site in enumerate(data["sites"], 1):
        site["parallax"] = 100 * delta(f"{i:02}_south", f"{i:02}_north").mean()
        for f in site["frames"]:
            if not f["changes"]:
                continue
            stem = f["stem"]
            mask = delta(stem + "_back", stem + "_front")
            h, w = mask.shape
            rows, cols = np.nonzero(mask)
            # 一個像素只歸給一個投影範圍，優先取離投影中心較近的候選。
            choices = []
            for name, x, y, old, new, cx, cy, r in f["changes"]:
                dist = np.hypot(cols - (cx + 1) * w / 2, rows - (1 - cy) * h / 2)
                choices.append(np.where(dist <= r * h / 2, dist, np.inf))
            choices = np.array(choices)
            which = choices.argmin(0)
            for j, (name, x, y, old, new, *_) in enumerate(f["changes"]):
                count = int(np.sum((which == j) & np.isfinite(choices[j])))
                k = name, x, y
                if count >= math.ceil(mask.size * 0.0005) and count > found.get(k, (0,))[0]:
                    found[k] = (count, stem, old, new)
    return found


BASE = "https://github.com/Alan81887412/realmclimb/blob/astra-t23-shots/map/dev/out/visual_1215/"
NAMES = dict(
    S5="舊郵筒",
    HS1="巢丘乾草",
    MB1="郵袋",
    OT1="觀測台",
    ST1="半埋石碑",
    TP1="潮位柱",
    SG1="信號柱",
    LP1="燈柱",
    A08="回潮鐘樓",
    A18P="門柱",
    A35="燈頭",
    A35P="燈桿",
    A38L="營火",
    A38S="營火石",
    P1="貨車",
    P2="貨箱",
    P3="吊貨臂",
    P4="貨棚",
    P5="長凳",
    P6="長桌",
    P7="湯鍋",
    P8="鐵砧",
    P13="箭靶",
    P14="弓架",
    P15="水桶",
    P20="吊燈柱",
    P28="樓梯",
    P32="木桶",
    P33="麻袋",
    P34="花箱",
    P35="水井",
    P25a="石欄",
    P25b="欄柱",
    DK1="碼頭板",
    BR1="橋板",
    PL1="碼頭木樁",
    TW1="門塔",
    WL1="城牆",
    P26="木樁",
)
SOURCES = dict(
    P32="PM／BR",
    P33="PM／SK",
    P34="buildTown／PLANTER",
    P35="PM／WL",
    P20="PM／DP",
    A31="TOWN／MB",
    P28="placeModels 的 A13 外梯",
    A18P="gate",
    A35P="LP",
    A35="heads",
    A38S="placeModels 營火石環",
    A38L="placeModels 營火",
    A08="PLACE／A-08",
)


def source(k, lookup):
    n, x, y = k
    if n.startswith("N"):
        return "NPCS／NPC_ROUTES"
    if n[:1].islower():
        return "SPAWN／mobFree"
    if n.startswith("A21"):
        return "PLACE／A-21"
    if n.startswith("A24"):
        return "MARKET／ST"
    return SOURCES.get(n, lookup.get(k, {}).get("table", "placeModels"))


def solution(i, k, v, lookup):
    n = k[0]
    table = source(k, lookup)
    if i == 5:
        return f"{table} 核對縮放，再查 m/{n} 的貼圖與 UV 島"
    if i == 3:
        return f"{table} 的 lod／LV 核對輪廓與貼圖，必要時拉遠切點"
    if i == 6 or n.startswith("N"):
        return f"{table} 將落點沿空側外移，查 {source(v,lookup)} 的碰撞"
    if i == 4:
        return (
            (table + " 移開接縫或刪重面")
            if k == v
            else (table + "、" + source(v, lookup) + " 錯開接面或收短端頭")
        )
    if i == 2:
        other = source(v, lookup)
        if v[0] == "P34":
            return "buildTown／PLANTER 沿牆法向外退，重算花箱碰撞"
        if n == "A31":
            return "TOWN／MB 查郵筒背板與門塔，保留通道淨寬"
        if n == "P25a" or n == "P25b":
            return "placeModels 矮石欄縮短端部，避免伸進欄柱"
        return f"{table}、{other} 檢查組裝接縫，僅修外露交面"
    if n in ("ST1", "TP1", "PL1", "P26", "S5"):
        return table + " 刻意入土或入水，核對露出高度"
    if n in ("P28", "A35", "SG1", "P2"):
        return table + " 以階梯、柱頂、平台或下箱支撐面覆核"
    if n in ("WL1", "TW1"):
        return table + " 核對補砌基座與牆腳，勿整段抬升"
    if n in ("DK1", "BR1", "P20", "P3"):
        return table + " 比對板面頂高與 WALK，排除臨水懸挑"
    return table + " 查四角坡差，調 y 或補底座並同步碰撞"


def shot(data, k):
    """依站距和鏡頭方位選參考圖，物件仍可能被遮擋。"""
    _, x, y = k
    best = (float("inf"), None)
    for site in data["sites"]:
        sx, sy = site["actual"]
        dist = math.hypot(sx - x, sy - y)
        if dist > best[0]:
            continue
        for f in site["frames"]:
            yaw = math.radians(int(f["stem"][-3:]))
            angle = abs(math.remainder(math.atan2(x - sx, y - sy) - yaw, 2 * math.pi))
            score = dist + 5 * angle
            best = min(best, (score, f["stem"]))
    return best[1]


def link(stem):
    return f"[{stem}.jpg]({BASE}{stem}.jpg)"


def loc(k):
    return f"{k[1]:.2f}, {k[2]:.2f}"


def report(data, items, static):
    import re
    from collections import defaultdict

    names = NAMES.copy()
    html = (ROOT / "map/index.html").read_text()
    for no, name in re.findall(r"id:'A-(\d+)',n:'([^']+)'", html):
        names["A" + no] = name

    def label(k):
        n = k[0]
        title = names.get(n, "民居" if n.startswith("A21") else "攤位" if n.startswith("A24") else "")
        if n == "A18" and source(k, lookup) == "act1Models":
            title = "巡守哨"
        return n + " " + title

    lookup = {key(o): o for o in models(items)}
    sections = defaultdict(list)
    lod = lod_scan(data)
    actors = actor_scan(data, items)
    for i, k, v, msg in static + actors:
        desc = label(k)
        if v and k != v:
            desc += " × " + label(v) + "（" + loc(v) + "）"
        stem = shot(data, k)
        sections[i].append((desc, loc(k), msg, link(stem), solution(i, k, v, lookup)))
    for k, (count, stem, old, new) in sorted(lod.items(), key=lambda p: -p[1][0]):
        sections[3].append(
            (
                label(k),
                loc(k),
                f"{old} → {new}，{count} px",
                link(stem + "_back") + " / " + link(stem + "_front"),
                solution(3, k, None, lookup),
            )
        )
    titles = ["", "懸空或埋地", "模型相交", "LOD 切換", "共面閃爍", "貼圖及 UV", "角色卡入模型"]
    sites = data["sites"]
    frames = [f for s in sites for f in s["frames"]]
    pairs = sum(bool(f["changes"]) for f in frames)
    near = {
        (n, round(x), round(y))
        for s in sites
        for n, x, y, z in s["frames"][0]["actors"]
        if math.hypot(x - s["x"], y - s["y"]) <= 25
    }
    out = [
        "# 第一幕畫面巡檢 · T23",
        "",
        f'正式地圖低畫質，{data["device"]}，{data["size"][0]} × {data["size"][1]}。{len(sites)} 站、{len(frames)} 張八方向主圖、{len(sites)} 對實移圖、{pairs} 對固定投影 LOD 圖。[截圖分支]({BASE.replace("/blob/","/tree/")})。',
        "",
        "## 優先複核",
        "",
        "|類別|候選列數|判讀|",
        "|---|---:|---|",
    ]
    notes = [
        "",
        "四角任一超過 20 cm。先分辨基座、搭接或刻意埋設。",
        "幾何相交包括組裝接縫。優先看花箱與民居、西門郵筒。",
        "固定視角差分，依變化像素由多至少。",
        "先查不同模型接面，尤其石欄與碼頭燈柱。",
        "同材質相鄰面密度比，接縫與細小三角面可能是誤報。",
        "抽樣站位，未覆蓋完整巡邏週期。",
    ]
    for i in range(1, 7):
        out.append(f"|{i} {titles[i]}|{len(sections[i])}|{notes[i]}|")
    out.extend(["", "### 建議先看的畫面", ""])
    for i, code in [(2, "P34"), (4, "P20"), (3, "")]:
        example = next((r for r in sections[i] if code in r[0]), None)
        if example:
            name, coords, msg, photo, fix = example
            out.append(f"- {name}（{coords}）{msg}。{fix} {photo}")
    missing = sum("缺" in row[2] for row in sections[5])
    out.extend(
        [
            "",
            f"底色圖或 UV 缺失 {missing} 列。數字為篩查候選，不能直接當成可見瑕疵數。各節列出 X、Y、模型代碼、參考截圖與 index.html 的修改入口。截圖按站距與朝向選取，可能有遮擋；貼圖與模型內重面需回到素材修。",
            "",
            "## 站點與截圖",
            "",
            "座標取自 P、WSEG／TSEG、TOWN、FOOT、DKSEG、ROUTES、SIG、MAIN、PH、LAMPS 與 NPCS。地圖沒有完整任務對話對照，因此納入全部 NPC 站位。任務 04 與信號柱重合，只拍一次。方位從北順時針每 45° 一張，實移欄為朝北時相機南北各移 2 m 的差異像素占比。",
            "",
            "|站|地點|表定 X,Y|避障後 X,Y|方向 °|實移|",
            "|---|---|---|---|---|---|",
        ]
    )
    for i, s in enumerate(sites, 1):
        links = " ".join(f'[{j*45}]({BASE}{f["stem"]}.jpg)' for j, f in enumerate(s["frames"]))
        out.append(
            f'|{i:02}|{s["name"]}|{loc(("",s["x"],s["y"]))}|{loc(("",*s["actual"]))}|{links}|[南]({BASE}{i:02}_south.jpg) [北]({BASE}{i:02}_north.jpg) {s["parallax"]:.1f}%|'
        )
    out.extend(
        [
            "",
            "## 範圍與重跑",
            "",
            f"- 取距任一表定站點 25 m 內的 {len(lookup)} 個靜態放置位置，含一般建築、道具、城牆、門塔、橋、碼頭與實例燈桿。統一用中景網格，避免遠近版本互相誤報。植被、程序地表與隱藏破損版不在靜態清單。角色近距離樣本共 {len(near)} 個名稱與公尺格組合。",
            "- 多部件模型取外框體積最大子件檢查底部。世界軸對齊外框四角各取 gridH、walkTop 地面步高及高架面中最接近者。正為懸空，負為埋地。旋轉模型外框角可能在支腳之外。",
            "- 外框粗篩後查線段穿三角面。共面另要求法線夾角在平行或反向 0.5° 內、三頂點到平面均小於 2 mm、投影有正面積重合。同網格內只查面積大於 0.005 m² 的面。完全包覆但沒有交面的靜態物件可能漏報。",
            "- 真實視差包含遮蔽變動。另將視錐內 THREE.LOD 的選模相機沿水平朝向前後移 2 m，回到相同投影、時鐘與陰影重繪。RGB 平均絕對差大於 20 的像素按投影範圍內最近中心歸屬；超過全圖 0.05% 才列，每物件保留最強一對。重疊處歸屬為推估，不涵蓋自訂實例分級。",
            "- 依共用幾何邊比較同材質面，密度為貼圖像素面積除世界面積後開根號，列出比值 ≥ 4 的邊數及最強面對。面號從 0 起。",
            "- NPC 另用半徑 0.32 m 在四個身高截面量與模型的水平距離。NPC／生物以 1.7／0.95 m 代理高度檢查中心垂線，封閉網格內達兩層列為卡入。開放網格、體型差異、巡邏時機可能漏報。",
            "",
            "在根目錄執行，依賴與 perf/audit.py 相同，另需 NumPy、SciPy、Pillow。截圖與逐格資料寫入 map/dev/out/visual_1215，僅推至 astra-t23-shots。",
            "",
            "```sh",
            "AUDIT_MESA=1 python3 map/dev/test/visual/sweep.py",
            "```",
        ]
    )
    for i in range(1, 7):
        rows = sections[i]
        out.extend(["", f"## {i}　{titles[i]}（{len(rows)}）", ""])
        if not rows:
            out.append("本次抽樣未命中。")
            continue
        if i != 3:
            rows.sort()
        out.extend(["|物件|X,Y|觀測|截圖|建議修法|", "|---|---|---|---|---|"])
        out.extend("|" + "|".join(row) + "|" for row in rows)
    DOC.write_text("\n".join(out) + "\n", encoding="utf-8")
    print("完成", DOC, [len(sections[i]) for i in range(1, 7)])


if __name__ == "__main__":
    data, items = capture()
    report(data, items, static_scan(items))
