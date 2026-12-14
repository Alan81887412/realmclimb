// 從正式頁面取已經 s1Geo、toPhong 或 setTreeGLB 處理的幾何，不再維護一套解碼與樹根規則。
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, resolve, sep } from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core')
const three = resolve(require.resolve('three'), '../..')
if (require('three').REVISION !== '128') throw Error('請安裝 three@0.128.0')
const map = fileURLToPath(new URL('../../../', import.meta.url))
const atlas = join(map, 'dev/render/trees.png')
const verify = process.argv[2] === '--check'
const out = resolve(process.argv[3] || 'tree-check')
const origin = 'http://localhost'
let html = await readFile(join(map, 'index.html'), 'utf8')
function patch(from, to) {
  if (html.split(from).length !== 2) throw Error('請核對正式頁面接點 ' + from)
  html = html.replace(from, () => to)
}
patch(
  'window.__ok=true;',
  'window.testTrees={S1T,TREE_T,treeNear,treeFar,SUNDIR,sun,updTrees,clearOcc(){OCC.value.set(0,0,0)},reset(){lastTreeUpd=null}};window.__ok=true;',
)
// 12-15 正式頁已接看板（#64）：烘圖與驗證都不載正式看板，驗證時改用工具自己建的 window.testCards
const wired = html.includes('if(cards)cards.begin();')
if (wired) patch('placeTrees();initTreeMeshes();loadTreeCards();', 'placeTrees();initTreeMeshes();')
if (verify && wired) patch('if(cards)cards.begin();', 'const cards=window.testCards;if(cards)cards.begin();')
else if (verify) {
  patch('const nf={},nn={},sc={};', 'const cards=window.testCards;cards?.begin();const nf={},nn={},sc={};')
  patch('i=sc[e.t][L]++;S[L].setMatrixAt(i,o3.matrix);const b=', 'b=')
  patch(
    'S[L].setColorAt(i,tc);continue',
    `if(L==='f'&&cards?.add(e.t,o3.matrix,d,tc))continue;
 const i=sc[e.t][L]++;S[L].setMatrixAt(i,o3.matrix);S[L].setColorAt(i,tc);continue`,
  )
  patch(
    'if(isNear){const k=e.s/',
    `if(cards&&e.t==='dead'&&treeNear.dead){o3.scale.setScalar(e.s/1.15);o3.updateMatrix();if(cards.add(e.t,o3.matrix,d))continue}
 if(isNear){const k=e.s/`,
  )
  patch('for(const t in TREE_T){if(treeFar[t])', 'cards?.end();for(const t in TREE_T){if(treeFar[t])')
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(String(e))
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text())
      errors.push(m.text())
    }
  })
  // 只在本機提供正式資產。頁面請求的 CDN 檔固定到同版 npm 套件。
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url()),
      name = decodeURIComponent(u.pathname)
    if (u.hostname === 'fonts.googleapis.com') return route.fulfill({ body: '', contentType: 'text/css' })
    if (name === '/map/index.html')
      return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' })
    if (name === '/favicon.ico') return route.fulfill({ status: 204 })
    let path
    if (name.endsWith('/three.min.js')) path = join(three, 'build/three.min.js')
    else if (name.includes('/examples/js/')) path = join(three, name.slice(name.indexOf('/examples/js/')))
    else if (u.origin === origin && name.startsWith('/map/')) path = resolve(map, name.slice(5))
    if (!path || !(path.startsWith(map) || path.startsWith(three + sep))) return route.abort()
    try {
      await route.fulfill({
        path,
        ...(path.endsWith('.mjs') ? { contentType: 'application/javascript' } : {}),
      })
    } catch (e) {
      if (!page.isClosed()) {
        errors.push(String(e))
        await route.abort().catch(() => {})
      }
    }
  })
  await page.goto(origin + '/map/index.html?go&q=low', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForFunction(
    () => {
      if (!window.__dbg) return false
      __dbg.manual(true)
      return Object.keys(testTrees.TREE_T).every((t) =>
        testTrees.S1T[t] ? __dbg.s1M[t]?.c : testTrees.treeNear[t],
      )
    },
    null,
    { polling: 200, timeout: 180000 },
  )
  if (verify) await check(page)
  else {
    const url = await page.evaluate(bake)
    if (!errors.length) await writeFile(atlas, Buffer.from(url.split(',')[1], 'base64'))
  }
  if (errors.length) throw Error(errors.join('\n'))
} finally {
  await browser.close()
}

function bake() {
  const T = THREE,
    { s1M } = __dbg,
    { TREE_T, S1T, treeNear, SUNDIR } = testTrees
  const sources = {}
  for (const t in TREE_T) sources[S1T[t] || t] = s1M[t]?.f || treeNear[t]
  if (Object.keys(sources).length !== 3) throw Error('樹種配置已變更，請同步圖集')
  const scene = new T.Scene(),
    light = new T.DirectionalLight(0xfff0d6, 0.9)
  light.position.copy(SUNDIR)
  scene.add(light, new T.HemisphereLight(0xdfeeff, 0x5a4a34, 0.6))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  r.setSize(252, 252)
  for (const [row, key] of ['TA', 'FR', 'dead'].entries()) {
    const source = sources[key]
    const mesh = new T.Mesh(source.geometry, source.material.clone())
    scene.add(mesh)
    const mid = key === 'dead' ? 0.46 : 0.5,
      span = key === 'dead' ? 1.66 : 1.48
    const center = new T.Vector3(0, mid, 0)
    const c = new T.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.1, 8)
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6,
          p = ((j - 1) * Math.PI) / 6
        c.position
          .set(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p))
          .multiplyScalar(3)
          .add(center)
        c.lookAt(center)
        r.render(scene, c)
        ctx.drawImage(r.domElement, i * 84, (row * 4 + j) * 84, 84, 84)
      }
    scene.remove(mesh)
  }
  // 逐格檢查邊界，保留透明像素給縮圖過濾。
  const data = ctx.getImageData(0, 0, 1024, 1024).data
  for (let y = 0; y < 1008; y++)
    for (let x = 0; x < 1008; x++)
      if (
        (x % 84 === 0 || x % 84 === 83 || y % 84 === 0 || y % 84 === 83) &&
        data[(y * 1024 + x) * 4 + 3] > 100
      )
        throw Error('樹冠超出格子 ' + x + ',' + y)
  r.dispose()
  return canvas.toDataURL()
}

async function check(page) {
  await mkdir(out, { recursive: true })
  const { stats, images } = await page.evaluate(async () => {
    const { createTreeCards } = await import('/map/dev/render/impostor.mjs')
    const T = THREE,
      d = __dbg,
      { s1M, scene, camera, renderer: r, TREES } = d
    const { S1T, treeFar, treeNear, sun, SUNDIR, updTrees, reset } = testTrees
    const original = TREES.slice(),
      fog = scene.fog
    const stats = {},
      images = {}
    r.shadowMap.enabled = false
    sun.position.copy(sun.target.position).addScaledVector(SUNDIR, 300)
    const groups = new Set([...Object.values(treeNear), ...Object.values(treeFar)])
    for (const S of Object.values(s1M)) for (const k of ['c', 'n', 'm', 'f']) groups.add(S[k])
    let metrics
    const draw = r.renderBufferDirect
    r.renderBufferDirect = function (...args) {
      const o = args[4],
        i = r.info.render,
        t = i.triangles,
        c = i.calls
      draw.apply(this, args)
      if (!metrics || !groups.has(o) || i.calls === c) return
      metrics.tri += i.triangles - t
      metrics.calls += i.calls - c
      const per = (i.triangles - t) / o.count
      let far = 0
      for (let j = 0; j < o.count; j++) {
        const a = o.instanceMatrix.array,
          p = 16 * j
        const e = lookup.get(Math.round(a[p + 12] * 1000) + ',' + Math.round(a[p + 14] * 1000))
        if (!e) throw Error('實例座標未匹配')
        const v = camera.position
        if (Math.hypot(e.x - 600 - v.x, 550 - e.y - v.z, Math.max(0, v.y - e.h - e.s, e.h - v.y)) >= 160)
          far++
      }
      if (far) {
        metrics.farTri += per * far
        metrics.farCalls++
        metrics.farInstances += far
      }
    }
    const lookup = new Map(
      original.map((e) => [
        Math.round(Math.fround(e.x - 600) * 1000) + ',' + Math.round(Math.fround(550 - e.y) * 1000),
        e,
      ]),
    )
    const sites = [
      [470, 243, 360, 381, 10],
      [365, 565, 183, 744, 23],
      [742, 277, 988, 242, 24],
      [365, 624, 318, 821, 380],
    ]
    const base = scene.children.slice(),
      background = scene.background
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d')
    testTrees.clearOcc()
    const samples = ['oak', 'fir', 'dead'].map((t) => original.find((e) => e.t === t))
    const distances = [8, 22, 40, 144, 150, 156, 160, 200]
    canvas.width = distances.length * 152
    canvas.height = 6 * 170
    ctx.fillStyle = '#172736'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.font = '14px sans-serif'
    const realCamera = camera.fov
    function render() {
      reset()
      updTrees()
      camera.updateMatrixWorld()
      r.render(scene, camera)
      const error = r.getContext().getError()
      if (error) throw Error('WebGL ' + error)
    }
    for (const mode of ['mesh', 'cards']) {
      if (mode === 'cards') {
        const cards = (window.testCards = await createTreeCards(T, scene, original.length))
        for (const t in S1T) cards.bind(t, S1T[t], s1M[t].f)
        cards.bind('dead', 'dead', treeNear.dead)
        groups.add(cards.mesh)
      }
      TREES.splice(0, TREES.length, ...original)
      for (const o of base) o.visible = o.userData.testVisible ?? o.visible
      scene.background = background
      r.setSize(960, 540)
      camera.aspect = 960 / 540
      camera.fov = realCamera
      camera.updateProjectionMatrix()
      for (const [i, [x, y, tx, ty, h]] of sites.entries()) {
        scene.fog = i === 3 ? null : fog
        camera.position.set(x - 600, d.gridH(x, y) + h, 550 - y)
        camera.lookAt(tx - 600, d.gridH(tx, ty) + 6, 550 - ty)
        metrics = stats[i + '-' + mode] = { tri: 0, calls: 0, farTri: 0, farCalls: 0, farInstances: 0 }
        render()
        // 枯樹舊版有樹冠和幹兩次提交；看板則每棵只應提交一張四邊形。
        if (mode === 'cards') {
          let count = 0
          const dir = camera.getWorldDirection(new THREE.Vector3())
          const l = Math.hypot(dir.x, dir.z) || 1
          for (const e of original) {
            const dx = e.x - x,
              dz = y - e.y,
              cy = camera.position.y
            const dist = Math.hypot(dx, dz, Math.max(0, cy - e.h - e.s, e.h - cy))
            if (dist < 160 || dist > (scene.fog ? 380 : 1e9)) continue
            if (cy <= 120 && (dx * dir.x + dz * dir.z) / l < -0.25 * dist) continue
            count++
          }
          if (metrics.farTri !== count * 2 || metrics.farCalls !== 1)
            throw Error('遠景提交數異常 ' + i + ' ' + count + ' ' + JSON.stringify(metrics))
        }
        metrics = null
        images[i + '-' + mode] = r.domElement.toDataURL('image/jpeg', 0.94)
      }
      scene.fog = fog
      for (const o of base) {
        o.userData.testVisible = o.visible
        if (!groups.has(o) && !o.isLight) o.visible = false
      }
      scene.background = fog.color
      camera.aspect = 1
      r.setSize(152, 152)
      for (const [row, e] of samples.entries()) {
        TREES.splice(0, TREES.length, e)
        for (const [col, dist] of distances.entries()) {
          camera.position.set(e.x - 600, e.h + e.s * 0.46, 550 - e.y + dist)
          camera.lookAt(e.x - 600, camera.position.y, 550 - e.y)
          camera.fov = (360 / Math.PI) * Math.atan((0.75 * e.s) / dist)
          camera.updateProjectionMatrix()
          render()
          if (mode === 'cards' && dist <= 144) {
            const before = ctx.getImageData(col * 152, row * 340, 152, 152).data
            const patch = document.createElement('canvas')
            patch.width = patch.height = 152
            const c = patch.getContext('2d')
            c.drawImage(r.domElement, 0, 0)
            const after = c.getImageData(0, 0, 152, 152).data
            if (after.some((v, i) => Math.abs(v - before[i]) > 1))
              throw Error('網格範圍改變 ' + e.t + ' ' + dist)
          }
          const px = col * 152,
            py = (row * 2 + (mode === 'cards' ? 1 : 0)) * 170
          ctx.drawImage(r.domElement, px, py)
          ctx.fillStyle = '#ffffff'
          ctx.fillText(e.t + ' ' + dist + 'm ' + mode, px + 4, py + 166)
        }
      }
    }
    // 固定畫幅掃過候選區和切換線，記錄同一棵樹左右各 1 cm 的像素差。
    images.lod = canvas.toDataURL()
    stats.edge = {}
    const gl = r.getContext()
    for (const e of [...samples, original.find((t) => t.s === 55)]) {
      TREES.splice(0, TREES.length, e)
      const delta = []
      for (const m of [140, 144, 150, 156, 160]) {
        const frames = []
        for (const dist of [m - 0.01, m + 0.01]) {
          camera.position.set(e.x - 600, e.h + e.s * 0.46, 550 - e.y + dist)
          camera.lookAt(e.x - 600, camera.position.y, 550 - e.y)
          camera.fov = (360 / Math.PI) * Math.atan((0.75 * e.s) / dist)
          camera.updateProjectionMatrix()
          render()
          const pixels = new Uint8Array(152 * 152 * 4)
          gl.readPixels(0, 0, 152, 152, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          if (!pixels.some((v, i) => i % 4 === 0 && v < 180)) throw Error('測試樹消失 ' + e.t + ' ' + m)
          frames.push(pixels)
        }
        let n = 0
        for (let i = 0; i < frames[0].length; i += 4) {
          if ([0, 1, 2].some((k) => Math.abs(frames[0][i + k] - frames[1][i + k]) > 12)) n++
        }
        delta.push(n)
      }
      if (delta[4] > 10) throw Error('160 m 接縫異常 ' + e.t)
      stats.edge[e.t + '-' + e.s.toFixed(1)] = delta
    }

    window.testCards.dispose()
    return { stats, images }
  })
  for (const [name, url] of Object.entries(images))
    await writeFile(
      join(out, name + (name === 'lod' ? '.png' : '.jpg')),
      Buffer.from(url.split(',')[1], 'base64'),
    )
  await writeFile(join(out, 'stats.json'), JSON.stringify(stats, null, 2))
  console.log(JSON.stringify(stats, null, 2))
}
