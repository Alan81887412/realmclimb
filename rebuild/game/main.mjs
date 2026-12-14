import * as T from './vendor/engine.mjs'
import { environment } from './scene.mjs'
import { battle, nearest } from './combat.mjs'
import { company, enableAudio } from './display.mjs'
import { spawn, dt, boom } from './motion.mjs'
import { landmarks, clamp } from './world.mjs'
const el = (id) => document.getElementById(id)
const { sin, cos, PI } = Math
const smoothZoom = (d) => clamp((d - 1) / 3, 0, 1)
async function start() {
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const canvas = renderer.domElement
  document.body.prepend(canvas)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(72, 1, 0.045, 500)
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio))
    renderer.setSize(innerWidth, innerHeight)
  }
  resize()
  window.addEventListener('resize', resize)
  const p = spawn(),
    b = battle(p)
  const [view, light, npc, clips] = await Promise.all([
    company(scene, b),
    environment(scene, (n) => (el('status').textContent = '載入艾柏原野　' + n)),
    new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder).loadAsync('../../map/g/npc_gavin.json'),
    fetch('../../map/c/npc_gavin.json').then((r) => r.json()),
  ])
  const { actor } = view
  npc.scene.position.set(494, 6, -246)
  scene.add(npc.scene)
  const idle = new T.AnimationMixer(npc.scene)
  idle.clipAction(T.AnimationClip.parse(clips.Idle)).play()
  const commands = []
  const bind = { KeyJ: 'light', KeyK: 'heavy', KeyQ: 'dodge', KeyT: 'lock' }
  const keys = new Set()
  let jump = false,
    yaw = 0,
    pitch = 0.21,
    zoom = 6.2,
    distance = zoom,
    debug = false
  window.onkeydown = (e) => {
    enableAudio()
    if (!p.hp && e.code === 'KeyR') location.reload()
    keys.add(e.code)
    if (e.repeat) return
    if (bind[e.code]) commands.push(bind[e.code])
    if (e.code === 'Space') {
      jump = true
      e.preventDefault()
    }
    if (e.code === 'KeyH') debug = !debug
  }
  window.onkeyup = (e) => keys.delete(e.code)
  window.onblur = () => {
    keys.clear()
    commands.length = 0
    jump = false
  }
  canvas.onpointerdown = (e) => {
    enableAudio()
    canvas.setPointerCapture(e.pointerId)
    if (e.button === 2) keys.add('MouseRight')
  }
  canvas.onpointerup = () => keys.delete('MouseRight')
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      yaw += e.movementX * 0.005
      pitch = clamp(pitch + e.movementY * 0.004, -0.19, 1.25)
    }
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onwheel = (e) => (zoom = clamp(zoom + e.deltaY * 0.005, 2.4, 11))
  const key = (k) => Number(keys.has(k))
  let previous = performance.now(),
    acc = 0,
    time = 0,
    lastHUD = -1
  function frame(now) {
    const elapsed = Math.min(0.25, (now - previous) * 0.001)
    previous = now
    acc += elapsed
    const walk = key('KeyC'),
      boost = key('ShiftLeft') || key('ShiftRight')
    while (acc >= dt) {
      yaw += (key('ArrowRight') - key('ArrowLeft')) * dt * 2.3
      const f = key('KeyW') - key('KeyS'),
        r = key('KeyD') - key('KeyA')
      view.update({
        ix: r * cos(yaw) + f * sin(yaw),
        iy: f * cos(yaw) - r * sin(yaw),
        walk,
        boost,
        jump,
        key: commands.shift(),
        light: key('KeyJ'),
        heavy: key('KeyK'),
        guard: key('KeyL') || key('MouseRight'),
      })
      jump = false
      acc -= dt
      time += dt
    }
    idle.update(elapsed)
    light(p, time)
    if (p.lock) {
      const diff = Math.atan2(p.lock.x - p.x, p.lock.y - p.y) - yaw
      yaw += Math.atan2(sin(diff), cos(diff)) * (1 - Math.exp(-elapsed * 8))
    }
    const safe = boom(p, yaw, pitch, zoom)
    distance = Math.min(safe, distance + (zoom - distance) * (1 - Math.exp(-elapsed * 7)))
    camera.position.set(
      p.x - distance * sin(yaw) * cos(pitch),
      p.h + 1.27 + distance * sin(pitch),
      -p.y + distance * cos(yaw) * cos(pitch),
    )
    camera.lookAt(p.x, p.h + 1.27, -p.y)
    camera.rotateX(0.255 * smoothZoom(distance))
    actor.root.visible = distance > 0.72
    renderer.render(scene, camera)
    if (time - lastHUD > 0.09) {
      lastHUD = time
      const city = p.x >= 488 && p.y >= 173 && p.y <= 317
      const w = p.lock || nearest(b, 18)
      el('hp').textContent = '生命 ' + Math.ceil(p.hp) + ' / ' + p.max
      el('enemy').textContent = w
        ? (p.lock ? '◆ ' : '') +
          w.D.name +
          '　' +
          w.hp +
          ' / ' +
          w.max +
          (w.state === 'wind' ? '　⚠ ' + w.M.name : '')
        : ''
      el('message').textContent = !p.hp
        ? '倒下了　按 R 重新開始'
        : view.message ||
          (p.cwin
            ? '反擊　J'
            : p.charge
              ? '蓄力 ' + Math.round(p.charge.k * 100) + '%'
              : p.atk?.A.name || (p.guard ? '格擋' : ''))
      el('region').textContent = city ? '艾柏城' : '梅朵原'
      let best = Infinity,
        label = ''
      for (const [name, x, y] of landmarks) {
        const dx = x - p.x,
          dy = y - p.y,
          d = Math.hypot(dx, dy),
          angle = Math.atan2(dx, dy) - yaw
        const score = d * (1 + 3 * (1 - cos(angle)))
        if (score < best && cos(angle) > 0.65 && d > 1) {
          best = score
          label = name + '　' + Math.round(d) + ' m'
        }
      }
      const deg = ((Math.round((yaw * 180) / PI) % 360) + 360) % 360
      el('bearing').textContent =
        '──　' +
        ['北', '東北', '東', '東南', '南', '西南', '西', '西北'][Math.round(deg / 45) % 8] +
        ' ' +
        deg +
        '°　──'
      el('poi').textContent = label || '艾柏原野'
      el('state').textContent =
        (!p.grounded ? '跳躍' : p.speed < 0.08 ? '站立' : p.sprint ? '衝刺' : walk ? '步行' : '跑步') +
        '　體力 ' +
        Math.ceil(p.st)
      el('bar').style.width = p.st + '%'
      el('debug').textContent = debug
        ? [
            p.x.toFixed(2),
            p.y.toFixed(2),
            p.h.toFixed(2),
            p.speed.toFixed(2) + ' m/s',
            renderer.info.render.calls + ' 次繪製',
            renderer.info.render.triangles + ' 三角形',
          ].join('  ')
        : ''
    }
    requestAnimationFrame(frame)
  }
  if (location.search === '?test')
    window.test = {
      p,
      actor,
      b,
      view,
      camera,
      renderer,
      scene,
      setView: (a, b, d) => {
        yaw = a
        pitch = b
        zoom = distance = d
      },
    }
  actor.pose(p, 0)
  el('load').remove()
  previous = performance.now()
  frame(previous)
}
start().catch((error) => {
  console.error(error)
  el('status').textContent = '載入失敗，請確認 WebGL 2 與素材路徑後重新整理'
})
