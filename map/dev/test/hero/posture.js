// 只在 posture.py 的測試頁執行，單位為公尺，每秒 60 格。
const d = window.__dbg,
  { hero, heroRoot, CB, cam, keys, P } = d
const draw = d.renderer.render.bind(d.renderer)
d.renderer.render = () => {}
function drawFrame() {
  d.renderer.render = draw
  d.frame(1, 0)
  d.renderer.render = () => {}
}
let deaths = 0
addEventListener('rc:death', () => deaths++)
const V = THREE.Vector3,
  body = heroRoot.getObjectByName('Mesh_0')
const { position, skinWeight, skinIndex } = body.geometry.attributes
const { bones } = body.skeleton,
  feet = [[], []]
const bone = (name) => heroRoot.getObjectByName('mixamorig' + name)
const pos = (i) => body.boneTransform(i, new V()).applyMatrix4(body.matrixWorld)
for (let i = 0; i < position.count; i++) {
  let k = 4 * i
  for (let j = k + 1; j < i * 4 + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
  const name = bones[skinIndex.array[k]].name
  if (/Foot|Toe/.test(name)) feet[+name.includes('Right')].push(i)
}
function tick(n = 1) {
  d.frame(n, 1 / 60)
  hero.updateMatrixWorld(true)
}
function creation() {
  tick(30)
  const shoes = feet.map((indices) =>
    Math.min(
      ...indices.map((i) => {
        const p = pos(i)
        return p.y - d.surface(p.x, p.z)
      }),
    ),
  )
  return { sex: d.CCH.api.S.sex, shoes }
}
function idle() {
  cam.dist = 3.6
  cam.pitch = 0.1
  P.head = cam.yaw = 0
  tick(30)
  const spine = bone('Spine2')
  const blade = spine.worldToLocal(CB.sword.localToWorld(new V(0, 0.24, 0)))
  let wrist = 0,
    rear = Infinity
  for (let i = 0; i < position.count; i++) {
    const p = spine.worldToLocal(pos(i))
    if (Math.abs(p.x - blade.x) < 0.026 && Math.abs(p.y - blade.y) < 0.025) rear = Math.min(rear, p.z)
  }
  const hands = [bone('LeftHand'), bone('RightHand')]
  let last = hands.map((h) => h.getWorldPosition(new V()))
  for (let i = 0; i < 240; i++) {
    tick()
    const now = hands.map((h) => h.getWorldPosition(new V()))
    for (let j = 0; j < 2; j++) wrist = Math.max(wrist, now[j].distanceTo(last[j]))
    last = now
  }
  return { rack: rear - blade.z, wrist }
}
function walk(name) {
  d.teleport(558, name === 'forward' ? 238 : 247)
  P.head = cam.yaw = 0
  keys[name] = true
  tick(15)
  const y0 = P.Y,
    frames = name === 'forward' ? 90 : 145
  let prev = new Map(),
    gap = -Infinity,
    low = Infinity,
    count = 0,
    sum = 0
  for (let i = 0; i < frames; i++) {
    tick()
    const next = new Map()
    let n = 0,
      delta = 0,
      min = Infinity
    const terrain = Math.abs(d.gridH(P.X, P.Y) - P.y) < 0.01
    for (const foot of feet)
      for (const j of foot) {
        const p = pos(j),
          y = p.y - (terrain ? d.surface(p.x, p.z) : P.y)
        min = Math.min(min, y)
        // 僅比較連續兩格都在貼地帶內的同一鞋底頂點，避免腳跟切換到腳尖時誤計。
        if (y > 0.012) continue
        next.set(j, p)
        const old = prev.get(j)
        if (old) {
          delta += Math.hypot(p.x - old.x, p.z - old.z)
          n++
        }
      }
    if (n) {
      count++
      sum += delta / n
    }
    prev = next
    gap = Math.max(gap, min)
    low = Math.min(low, min)
  }
  keys[name] = false
  return { frames, count, gap, low, slip: sum / count, speed: (Math.abs(P.Y - y0) * 60) / frames }
}
// 1 m 是防撞縮距下限。固定等效鏡距，不依賴測試位置附近的道具是否已串流。
function nearWall() {
  d.teleport(558, 238)
  cam.pitch = 1.45
  return [2.5, 1, 2.5].map(distance => {
    cam.dist = distance
    tick(30)
    return hero.visible
  })
}
function view() {
  d.teleport(558, 238)
  cam.dist = 2.5
  cam.pitch = 0.3
  tick(30)
  d.toggleView()
  return [0.6, 1.25, 1.45, 0.7, 1.45].map((p) => {
    cam.pitch = p
    tick()
    return hero.visible
  })
}
function fall() {
  d.fatal()
  const rows = []
  for (let i = 1; i <= 192; i++) {
    tick()
    if (i % 48 === 0) rows.push([i, d.heroCur, bone('Hips').getWorldPosition(new V()).y - P.y, CB.dead])
  }
  return rows
}
