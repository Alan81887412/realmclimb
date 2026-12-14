import * as T from './vendor/engine.mjs'
import { environment } from './scene.mjs'
import { hero } from './hero.mjs'
import { step, spawn, dt, boom } from './motion.mjs'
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
  const [actor, light] = await Promise.all([
    hero(),
    environment(scene, (n) => (el('status').textContent = '載入艾柏原野　' + n)),
  ])
  scene.add(actor.root)
  const keys = new Set(),
    p = spawn()
  let jump = false,
    yaw = 0,
    pitch = 0.21,
    zoom = 6.2,
    distance = zoom,
    debug = false
  window.onkeydown = (e) => {
    keys.add(e.code)
    if (e.repeat) return
    if (e.code === 'Space') {
      jump = true
      e.preventDefault()
    }
    if (e.code === 'KeyH') debug = !debug
  }
  window.onkeyup = (e) => keys.delete(e.code)
  window.onblur = () => {
    keys.clear()
    jump = false
  }
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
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
      step(p, r * cos(yaw) + f * sin(yaw), f * cos(yaw) - r * sin(yaw), walk, boost, jump)
      jump = false
      acc -= dt
      time += dt
      actor.pose(p, dt)
    }
    light(p, time)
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
