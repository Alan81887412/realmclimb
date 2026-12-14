// 在儲存庫根目錄執行 node map/dev/assets_src/boar_meshy/attacks.mjs，使用 three@0.128.0。
import { wolfRig } from '../../animation/wolf_rig.mjs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const fs = require('fs'),
  T = (global.THREE = require('three'))
require('three/examples/js/loaders/GLTFLoader.js')
global.window = global
const read = (p) => JSON.parse(fs.readFileSync('map/' + p + '.json'))
const decoder = require(process.cwd() + '/map/cc/meshopt_decoder.js')
async function load(s) {
  const j = read('g/' + s)
  for (const b of j.buffers)
    if (b.uri)
      b.uri = 'data:application/octet-stream;base64,' + fs.readFileSync('map/g/' + b.uri).toString('base64')
  delete j.images
  delete j.textures
  delete j.materials
  for (const m of j.meshes) for (const p of m.primitives) delete p.material
  const { scene: model } = await new Promise((resolve, reject) =>
    new T.GLTFLoader().setMeshoptDecoder(decoder).parse(JSON.stringify(j), '', resolve, reject),
  )
  const root = new T.Group()
  root.add(model)
  const size = new T.Box3().setFromObject(model).getSize(new T.Vector3())
  root.scale.setScalar(2.55 / Math.max(size.x, size.z))
  root.updateMatrixWorld(true)
  return { root, model }
}
assert.equal(T.REVISION, '128')
const { root, model } = await load('boar')
const source = read('dev/assets_src/boar_meshy/boar_meshy')
const output = read('c/boar_meshy')
const { species } = read('dev/out/boar_support')
const rig = wolfRig(T, root, source, model, species)
const V = T.Vector3,
  Q = T.Quaternion
const pos = (o) => o.getWorldPosition(new V())
const world = (o) => o.getWorldQuaternion(new Q())
const bones = rig.skin.skeleton.bones
const base = bones.map((o) => o.position.clone())
const pelvis = model.getObjectByName('root')
// 只讀取野豬三招的時間與直線速度。不同於扇形突進，直線每格走 dash * dt。
const combat = fs.readFileSync('map/dev/combat/combat.js', 'utf8')
const clamp = (x) => Math.min(1, Math.max(0, x))
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const ramp = (t, a, b) => ease((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(t, a, b) - ramp(t, c, d)
function timing(key) {
  const row = combat.match(new RegExp('boar_' + key + ':\\{([^}]+)'))[1]
  const get = (k) => Number(row.match(new RegExp(k + ':([.0-9]+)'))?.[1] ?? 0)
  const start = get('off') + get('wind'),
    strike = get('strike')
  assert.equal(get('off'), 0.2)
  assert.equal(strike, { charge: 0.6, spin: 0.3, kick: 0.2 }[key])
  if (key === 'charge') assert.equal(get('dash'), 11)
  return { key, start, strike, duration: start + strike + get('recover'), dash: get('dash'), at: get('at') }
}
const axis = new V(1, 0, 0)
function orient(o, q) {
  o.quaternion.copy(world(o.parent).invert().multiply(q))
  o.updateMatrixWorld(true)
}
function turn(o, x, y = 0, z = 0) {
  orient(o, new Q().setFromEuler(new T.Euler(x, y, z, 'YXZ')).multiply(world(o)))
}
function aim(o, a, b) {
  orient(o, new Q().setFromUnitVectors(a.normalize(), b.normalize()).multiply(world(o)))
}
// 前膝向後、後膝向前。固定彎曲側以免伸直再收回時膝蓋翻面。
function solve(f, goal) {
  const a = pos(f.hip),
    b = pos(f.knee),
    c = pos(f.link)
  const l = a.distanceTo(b),
    m = b.distanceTo(c),
    dir = goal.clone().sub(a)
  const d = T.MathUtils.clamp(dir.length(), Math.abs(l - m) + 1e-5, l + m - 1e-5)
  dir.normalize()
  const pole = new V(f.hip.position.x > 0 ? 0.1 : -0.1, -dir.z, dir.y).multiplyScalar(f.front ? 1 : -1)
  pole.addScaledVector(dir, -pole.dot(dir)).normalize()
  const x = (l * l - m * m + d * d) / (2 * d)
  const elbow = dir
    .clone()
    .multiplyScalar(x)
    .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - x * x)))
  aim(f.hip, b.sub(a), elbow.clone())
  aim(f.knee, pos(f.link).sub(pos(f.knee)), dir.multiplyScalar(d).sub(elbow))
}
function pad(r, f) {
  const p = new V(),
    v = new V()
  let low = Infinity
  for (const s of f.probes) {
    r.vertex(s, v)
    low = Math.min(low, v.y)
    p.add(v)
  }
  p.divideScalar(f.probes.length)
  p.y = low
  return p
}
// 以蒙皮蹄底回授，解到跗骨後單獨設定腕和趾。全程只轉關節。
function place(f, target, kick) {
  const link = new Q().setFromAxisAngle(axis, kick * 1.05)
  const foot = new Q().setFromAxisAngle(axis, kick * 0.88)
  for (let i = 0; i < 5; i++) {
    orient(f.link, link)
    orient(f.wrist, foot)
    orient(f.toe, foot)
    const delta = target.clone().sub(pad(rig, f))
    if (delta.length() < 1e-6 || i === 4) break
    solve(f, pos(f.link).add(delta))
  }
}
const joint = (n) => model.getObjectByName(n)
const run = 'B_wolf_run_fight_forward'
const cycle = 0.2
const restRoot = source.B_wolf_idle.tracks.find((t) => t.name === 'root.position').values
// r128 不會重寫相鄰兩格相同的軌，反解後要還原取樣姿勢，避免下一格疊加。
const saved = bones.map(() => new Q())
function body(key, t, at) {
  const charge = key === 'charge',
    spin = key === 'spin'
  const rush = charge ? pulse(t, -0.14, 0, 0.6, 0.76) : 0
  const phase = (((t / cycle) % 1) + 1) % 1
  rig.sample('B_wolf_idle', Math.max(0, t + 0.85) * 0.5, run, phase * source[run].duration, 0.26 * rush)
  bones.forEach((o, i) => saved[i].copy(o.quaternion))
  // 根朝向固定，外層遊戲物件負責朝向及前進。讓腰胸先帶動，再由頭頸追上。
  pelvis.quaternion.identity()
  pelvis.position.fromArray(restRoot)
  const wind = charge ? pulse(t, -0.66, -0.12, 0.01, 0.16) : pulse(t, -0.38, -0.06, 0, 0.14)
  const brake = charge ? pulse(t, 0.54, 0.69, 0.73, 1.14) : 0
  const thrust = charge ? pulse(t, 0.19, 0.3, 0.33, 0.5) : 0
  // 後蹬先移重心再伸腿。前肢承重，胸背少下栽，蹄尖在尾巴下方收回。
  const kick = key === 'kick' ? pulse(t, -0.15, at, at + 0.025, 0.38) : 0
  const sweep = spin ? -ramp(t, -0.42, -0.02) + 2 * ramp(t, -0.02, at + 0.16) - ramp(t, at + 0.17, 0.76) : 0
  const twist = spin
    ? -ramp(t, -0.44, -0.065) + 2 * ramp(t, -0.065, at + 0.205) - ramp(t, at + 0.21, 0.72)
    : 0
  const pitch = 0.14 * wind + 0.09 * brake + 0.12 * rush - 0.38 * thrust + 0.055 * kick
  root.updateMatrixWorld(true)
  turn(joint('hips'), -0.33 + 0.028 * kick, 0.14 * twist)
  turn(joint('spine2'), 0.055 * wind + 0.03 * kick, 0.19 * twist, -0.07 * twist)
  turn(joint('chest'), -0.18 + pitch * 0.24, 0.17 * twist)
  turn(joint('neck_01'), -0.13 + pitch * 0.5, 0.35 * sweep)
  turn(joint('neck1'), -0.08 + pitch * 0.52, 0.35 * sweep)
  turn(joint('head'), pitch * 0.45, 0.25 * sweep)
  pelvis.position.y +=
    (-0.055 * wind - 0.065 * brake + 0.015 * kick + 0.022 * rush * Math.sin(phase * 2 * Math.PI)) /
    root.scale.x
  root.updateMatrixWorld(true)
  return kick
}
// 衝撞三個步週期，前後蹄錯開。承重時局部後掃速度與遊戲直線速度相反。
// 起跑前、煞停後各多留一個擺蹄區間，不把水平位移寫進根軌。
function dashFoot(i, t, dash) {
  const first = [0.1, 0.15, 0, 0.05][i]
  const half = 0.025
  const n = Math.min(first === 0 ? 3 : 2, Math.floor((t - first + half + 1e-9) / cycle))
  const center = first + n * cycle
  const start = center + half,
    end = center + cycle - half
  const wave = (u) => Math.sin(Math.PI * clamp(u))
  if (t < first - half - 1e-8) {
    const u = (t - first + half + 0.14) / 0.14
    return [
      dash * (first === 0 ? 0 : Math.min(0.042, first - t)) * ramp(u, 0.15, 0.8),
      first === 0 ? 0 : 0.135 * wave(u),
    ]
  }
  if (center >= 0.59 && t > 0.6) return [0, 0]
  if (t <= start) return [dash * (center - Math.max(t, 0)), 0]
  if (center + cycle > 0.601) {
    const u = (t - start) / (0.68 - start)
    return [-dash * Math.min(0.042, t - center) * (1 - ramp(u, 0.06, 0.79)), 0.135 * wave(u)]
  }
  const u = (t - start) / (end - start)
  return [dash * (center + cycle * ramp(u, 0.04, 0.96) - t), 0.135 * wave(u)]
}
function pose(m, t) {
  const kick = body(m.key, t, m.at)
  rig.feet.forEach((f, i) => {
    const side = i % 2 ? -1 : 1
    const p = new V((f.front ? 0.335 : 0.29) * side, -0.56, f.front ? 1.02 : 0.055)
    if (m.key === 'charge') {
      const [z, h] = dashFoot(i, t, m.dash)
      p.z += z
      p.y += h
    } else if (m.key === 'spin') {
      const a = [-0.33, -0.17, -0.39, -0.23][i]
      const b = [0.26, 0.4, 0.2, 0.34][i]
      const step = (s) => ramp(t, s + 0.04, s + 0.11)
      const move = step(a) - step(b)
      p.x += (f.front ? 0.17 : -0.085) * move
      p.z -= side * 0.11 * move
      p.y +=
        0.11 * (Math.sin(Math.PI * ramp(t, a, a + 0.15)) ** 2 + Math.sin(Math.PI * ramp(t, b, b + 0.15)) ** 2)
    } else if (!f.front) {
      p.z += 0.06 * pulse(t, -0.235, -0.15, -0.15, -0.03) - 0.64 * pulse(t, -0.15, m.at, m.at + 0.025, 0.36)
      p.y += 0.105 * pulse(t, -0.29, -0.15, 0.13, 0.38) + 0.43 * kick
    }
    place(f, p, f.front ? 0 : kick)
  })
}
const verifyHz = 400
const round = (x) => +x.toFixed(7)
function bake(m) {
  const name = 'B_' + m.key
  const hz = m.key === 'charge' ? 200 : 100
  const times = Array.from({ length: Math.round(m.duration * hz) + 1 }, (_, i) => i / hz)
  const tracks = bones.map((o) => ({ name: o.name + '.quaternion', type: 'quaternion', times, values: [] }))
  const translation = { name: 'root.position', type: 'vector', times, values: [] }
  for (const time of times) {
    pose(m, time - m.start)
    bones.forEach((o, j) => {
      const q = o.quaternion.clone().normalize(),
        v = tracks[j].values
      if (v.length && q.dot(new Q().fromArray(v, v.length - 4)) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
      v.push(...q.toArray().map(round))
    })
    translation.values.push(...pelvis.position.toArray().map(round))
    bones.forEach((o, i) => o.quaternion.copy(saved[i]))
  }
  // 固定軌只存一格，混合時明確還原每根骨頭的靜止位移。
  for (const tr of tracks) {
    if (tr.values.every((x, i) => x === tr.values[i % 4])) {
      tr.times = [0]
      tr.values.length = 4
    }
  }
  bones.forEach((o, j) => {
    if (o !== pelvis)
      tracks.push({ name: o.name + '.position', type: 'vector', times: [0], values: base[j].toArray() })
  })
  tracks.push(translation)
  return { name, uuid: 'meshy-' + name, duration: round(m.duration), tracks }
}
const plans = ['charge', 'spin', 'kick'].map(timing)
for (const m of plans) {
  const clip = bake(m)
  output[clip.name] = clip
}
for (const a of Object.values(rig.actions)) a.stop()
const player = wolfRig(T, root, output, model, species)
// 重新解析成品，在關鍵格及中間格量測。與近景單次播放器一樣，以最低蹄墊貼地。
// 額外遍歷全身蒙皮，避免只看蹄墊漏掉鼻尖、膝或蹄緣穿地。
const { position, skinIndex, skinWeight } = player.skin.geometry.attributes
const vertices = Array.from({ length: position.count }, (_, i) => {
  const p = new V().fromBufferAttribute(position, i).applyMatrix4(player.skin.bindMatrix)
  const weights = []
  let sum = 0
  for (let j = 4 * i; j < 4 * i + 4; j++) {
    const k = skinIndex.array[j],
      w = skinWeight.array[j]
    if (!w) continue
    weights.push({ bone: bones[k], w, p: p.clone().applyMatrix4(player.skin.skeleton.boneInverses[k]) })
    sum += w
  }
  for (const a of weights) a.w /= sum
  return { weights }
})
// 靜姿最前端的同一個蒙皮點作為吻端參考，追蹤蓄力、上頂和橫掃。
const tip = vertices.reduce((a, b) => (player.vertex(a, new V()).z > player.vertex(b, new V()).z ? a : b))
function verify(m) {
  const events =
    m.key === 'charge' ? [-0.78, 0, 0.3, 0.6, 1.05] : m.key === 'spin' ? [0, m.at, 0.3, 0.9] : [0, m.at, 0.38]
  const marks = []
  let penetration = 0,
    slide = 0,
    length = 0,
    contact = 0,
    air = 0,
    worst = 0
  let lowBone,
    angle = 0,
    prev = [],
    peak
  const anchors = [],
    v = new V()
  for (let i = 0; i <= Math.round(m.duration * verifyHz); i++) {
    const time = i / verifyHz,
      t = time - m.start
    player.sample('B_' + m.key, time)
    // 根的水平位置和朝向由遊戲控制，不能在片段中重複旋轉或推進。
    assert(pelvis.quaternion.angleTo(new Q()) < 1e-6)
    assert(Math.hypot(pelvis.position.x - restRoot[0], pelvis.position.z - restRoot[2]) < 1e-6)
    const floor = player.minY()
    if (events.some((e) => Math.abs(e - t) < 1e-6)) {
      const nose = player.vertex(tip, new V())
      marks.push([
        round(t),
        round(nose.x),
        round(nose.y - floor),
        ...player.feet.map((f) => round(player.bottom(f) - floor)),
      ])
    }
    for (const s of vertices)
      if (floor - player.vertex(s, v).y > penetration) {
        penetration = floor - v.y
        lowBone = [t, s.weights[0].bone.name]
      }
    bones.forEach((o, j) => {
      const q = o.quaternion.clone().normalize()
      if (prev[j] && prev[j].angleTo(q) > angle) {
        peak = [t, o.name]
        angle = prev[j].angleTo(q)
      }
      prev[j] = q
      if (o !== pelvis)
        length = Math.max(
          length,
          Math.abs(pos(o).distanceTo(pos(o.parent)) - base[j].length() * root.scale.x),
        )
    })
    player.feet.forEach((f, j) => {
      const p = pad(player, f)
      p.z += m.dash * Math.min(m.strike, Math.max(t, 0))
      if (p.y - floor > 0.02) {
        anchors[j] = null
        return
      }
      contact++
      const a = (anchors[j] ??= p)
      const diff = Math.hypot(p.x - a.x, p.z - a.z)
      if (diff > slide) {
        slide = diff
        worst = [j, t, p.y - floor]
      }
    })
    if (!Number.isFinite(floor)) throw Error('蹄底資料異常')
    air = Math.max(air, Math.abs(floor + 0.56))
  }
  // 驗證姿勢確實達到目標，避免全程靜止也通過接地檢查。
  if (m.key === 'charge') {
    assert(marks[1][2] < marks[0][2] - 0.15 && marks[2][2] > marks[1][2] + 0.35)
  } else if (m.key === 'spin') {
    assert(
      marks[0][1] < -0.3 && Math.abs(marks[1][1]) < 0.05 && marks[2][1] > 0.3 && Math.abs(marks[3][1]) < 0.05,
    )
  } else {
    assert(Math.max(...marks[1].slice(3, 5)) < 0.01 && Math.min(...marks[1].slice(5)) > 0.5)
    assert(Math.max(...marks[2].slice(3)) < 0.01)
  }
  console.log(m.key, {
    出招相對秒數與吻端橫移及離地高度和四蹄離地高度: marks,
    穿地公尺: penetration,
    最大滑動公尺: slide,
    骨長誤差公尺: length,
    接觸樣本: contact,
    貼地修正波動公尺: air,
    最滑腳與相對秒數及高度: worst,
    穿地位置: lowBone,
    最大相鄰轉角弧度: angle,
    轉角峰值: peak,
  })
  assert(
    contact > 100 && penetration < 0.005 && slide < 0.02 && length < 1e-6 && air < 0.01 && angle < 0.4,
    '動作驗收失敗',
  )
}
assert.equal(new Set(Object.values(output).map((c) => c.uuid)).size, Object.keys(output).length)
for (const m of plans) verify(m)
fs.writeFileSync('map/c/boar_meshy.json', JSON.stringify(output) + '\n')
