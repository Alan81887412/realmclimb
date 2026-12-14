// 由 attacks.py 透過 record.run 啟動。座標採地圖的公尺比例，+Z 朝前。
import { wolfRig } from '../../animation/wolf_rig.mjs'
import { lynxRig } from '../../animation/species.mjs'
import { ease, clamp } from '../../animation/timing.mjs'
const T = THREE,
  V = T.Vector3,
  Q = T.Quaternion
const read = async (path) => (await fetch('/map/' + path + '.json')).json()
const source = await read('dev/assets_src/lynx_meshy/lynx_meshy')
const species = { ...lynxRig, ...(await read('dev/out/lynx_support')).species }
const model = (await new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/map/g/lynx.json'))
  .scene
const root = new T.Group(),
  size = new T.Box3().setFromObject(model).getSize(new V())
root.add(model)
const scale = 1.35 / Math.max(size.x, size.z)
root.scale.setScalar(scale)
const rig = wolfRig(T, root, source, model, species)
const bones = rig.skin.skeleton.bones,
  base = bones.map((b) => b.position.clone()),
  pelvis = model.getObjectByName('root')
const pos = (b) => b.getWorldPosition(new V()),
  world = (b) => b.getWorldQuaternion(new Q())
const joint = (n) => model.getObjectByName(n)
const ramp = (t, a, b) => ease((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(t, a, b) - ramp(t, c, d)
const round = (x) => +x.toFixed(7)
const stance = rig.feet.map((f) => {
  const p = pad(rig, f)
  p.y = 0.006
  if (f.front) p.z -= 0.045
  return p
})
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
// 以蒙皮掌墊回授，解到跗骨後單獨設定腕和趾。全程只轉關節。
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
// 非根骨位置固定在綁定長度。每次剪接後還原原片，避免 r128 略過相同鍵時疊加修正。
const saved = bones.map(() => new Q()),
  translations = bones.map(() => new V())
const tail = ['tail1', 'tail_02', 'tail2', 'tail3', 'tail_05', 'tail_06', 'tail_07'].map(joint)
// 爪擊依 MOVES.tiger_swipe，招牌招依分鏡。受擊長度只控制原片，不設定硬直。
const plans = { tiger_swipe: 1.07, lynx_miss: 4.65, L_hitL: 0.32, L_hitH: 0.62 }
function pose(name, t) {
  const miss = name === 'lynx_miss',
    swipe = name === 'tiger_swipe',
    heavy = name === 'L_hitH'
  const u = clamp((t - 0.7) / 0.45),
    arc = miss ? 4 * u * (1 - u) : 0
  const crouch = miss ? pulse(t, 0, 0.58, 0.7, 0.85) : 0
  const stuck = miss ? pulse(t, 1.05, 1.23, 3.65, 4.16) : 0
  const thrash = miss ? pulse(t, 1.22, 1.48, 3.45, 3.65) : 0
  const shake = thrash * Math.sin(15 * (t - 1.15))
  const attack = swipe ? pulse(t, 0.04, 0.4, 0.62, 0.94) : 0
  const cross = swipe ? pulse(t, 0.4, 0.6, 0.64, 0.92) : 0
  const hit = miss || swipe ? 0 : pulse(t, 0, heavy ? 0.12 : 0.07, heavy ? 0.17 : 0.09, plans[name])
  const recoil = hit * (heavy ? 1 : 0.52)
  const jump = miss ? 'L_leopard_skill_feipu' : heavy ? 'L_leopard_jump_end' : 'L_leopard_jump_start'
  rig.sample(
    species.clips.idle,
    t % 2,
    jump,
    miss ? 0.56 * u : heavy ? 0.38 + 0.3 * t : 0.32 * t,
    miss ? 0.48 * arc : recoil * 0.42,
  )
  bones.forEach((b, i) => {
    saved[i].copy(b.quaternion)
    translations[i].copy(b.position)
    b.position.copy(base[i])
  })
  pelvis.quaternion.identity()
  pelvis.position.set(
    0.01573,
    0.16 + (-0.096 * crouch + 0.23 * arc - 0.025 * attack - 0.024 * recoil + 0.012 * shake) / scale,
    -0.23447 + (0.014 * cross - 0.052 * recoil) / scale,
  )
  root.position.y = species.height.idle
  root.updateMatrixWorld(true)
  turn(
    joint('spine2'),
    0.12 * stuck - 0.1 * arc + 0.045 * shake,
    -0.19 * attack + 0.36 * cross + 0.22 * arc,
    0.085 * recoil,
  )
  turn(
    joint('neck_01'),
    -0.15 * crouch - 0.19 * recoil + 0.09 * stuck,
    0.31 * crouch + 0.32 * shake + 0.17 * arc,
    0.15 * shake,
  )
  turn(joint('head'), 0.12 * shake - 0.12 * recoil, 0.15 * shake - 0.15 * attack + 0.26 * cross)
  if (swipe) turn(joint('clavicleR'), -0.86 * pulse(t, 0.21, 0.5, 0.55, 0.76), 0, -0.15 * attack)
  joint('jaw_01').rotateX(0.23 * (attack + stuck + arc))
  // 尾鏈逐節下垂，離地後把擺動沿尾巴往後傳。
  for (let i = 0; i < tail.length - 1; i++) {
    const b = tail[i],
      v = pos(tail[i + 1]).sub(pos(b))
    const dir = new V(0.04, -0.91, -0.41)
    const rot = new Q().setFromUnitVectors(v.normalize(), dir.normalize())
    orient(b, new Q().slerp(rot, crouch).multiply(world(b)))
    turn(b, 0, 0.19 * thrash * Math.sin(11 * t - i * 0.54) + 0.08 * attack - 0.13 * cross)
  }
  rig.feet.forEach((f, j) => {
    const p = stance[j].clone()
    let curl = 0
    if (swipe && j === 1) {
      // 右掌先向外提起，0.52 秒前伸橫掃，撤掌後才承重。
      p.y += 0.164 * pulse(t, 0.15, 0.4, 0.48, 0.68) + 0.066 * pulse(t, 0.27, 0.42, 0.68, 0.85)
      p.x += -0.105 * pulse(t, 0.23, 0.4, 0.42, 0.53) + 0.21 * pulse(t, 0.44, 0.61, 0.63, 0.8)
      p.z += 0.39 * pulse(t, 0.26, 0.52, 0.54, 0.78)
      curl = -0.45 * pulse(t, 0.25, 0.4, 0.48, 0.66)
    }
    if (miss) {
      p.y += 0.23 * arc + (f.front ? 0.12 : 0.08) * arc
      p.z += (f.front ? 0.22 : -0.14) * arc
      if (f.front) {
        const a = j === 0 ? 3.65 : 3.81,
          b = j === 0 ? 4.05 : 4.15
        const lift = pulse(t, a, a + 0.19, a + 0.21, b)
        p.y += -0.027 * pulse(t, 1.15, 1.24, a, a + 0.12) + 0.09 * lift
        p.z -= 0.03 * lift * lift
        curl = 0.43 * lift + 0.39 * pulse(t, 1.135, 1.235, a, a + 0.12)
      } else {
        const phase = (t - 1.25) * Math.PI * 3.4 + (j === 2 ? 0 : Math.PI)
        const kick = thrash * Math.max(0, Math.sin(phase)) ** 2
        p.y += 0.083 * kick
        p.z += 0.024 * kick * kick * Math.cos(phase)
        curl = 0.34 * kick
      }
    }
    place(f, p, curl)
  })
}
function bake(name, duration) {
  const hz = 100
  const times = Array.from({ length: Math.round(duration * hz) + 1 }, (_, i) => i / hz)
  const tracks = bones.map((o) => ({ name: o.name + '.quaternion', type: 'quaternion', times, values: [] }))
  const translation = { name: 'root.position', type: 'vector', times, values: [] }
  for (const time of times) {
    pose(name, time)
    bones.forEach((o, j) => {
      const q = o.quaternion.clone().normalize(),
        v = tracks[j].values
      if (v.length && q.dot(new Q().fromArray(v, v.length - 4)) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
      v.push(...q.toArray().map(round))
    })
    translation.values.push(...pelvis.position.toArray().map(round))
    bones.forEach((o, i) => {
      o.quaternion.copy(saved[i])
      o.position.copy(translations[i])
    })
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
  return { name, uuid: 'meshy-' + name, duration: round(duration), tracks }
}
export async function build(verifyOnly) {
  if (T.REVISION !== '128') throw Error('請指定 three@0.128.0')
  const out = verifyOnly ? await read('c/lynx_meshy') : {}
  if (!verifyOnly) for (const [name, duration] of Object.entries(plans)) out[name] = bake(name, duration)
  for (const a of Object.values(rig.actions)) a.stop()
  root.position.y = 0
  const player = wolfRig(T, root, out, model, species)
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
    return { weights, part: weights.reduce((a, b) => (a.w > b.w ? a : b)).bone.name }
  })
  let fail = false
  for (const [name, duration] of Object.entries(plans)) {
    const miss = name === 'lynx_miss'
    const stats = { name, pen: 0, slide: 0, length: 0, gap: 0, lock: 0, angle: 0 }
    if (miss) Object.assign(stats, { tail: 1, depth: 0, kicks: [0, 0], pull: [0, 0], surface: -1 })
    if (out[name].name !== name || out[name].duration !== duration || !out[name].uuid) throw Error(name)
    const v = new V(),
      anchors = [],
      pins = [],
      prev = []
    // 100 Hz 關鍵格及中間格，加上 60 Hz 顯示時刻。
    const times = new Set([duration])
    for (const hz of [200, 60]) for (let i = 0; i <= Math.floor(duration * hz); i++) times.add(i / hz)
    for (const t of [...times].sort((a, b) => a - b)) {
      // 只在攝影棚套側向半橢圓，長軸參照 lab/actions.js 的示範，短軸純供測試。
      // 外層固定斜向，落地後不再移動，直接量世界座標。
      const theta = miss ? Math.PI * ease((t - 0.7) / 0.45) : 0
      root.rotation.y = miss ? 0.48 : 0
      root.position.set(1.2 * Math.sin(theta), species.height.idle, 3.75 * (1 - Math.cos(theta)))
      root.position.applyQuaternion(root.quaternion)
      player.sample(name, t)
      if (!miss) {
        root.position.y -= player.minY()
        root.updateMatrixWorld(true)
      }
      // 只豁免正在入土的那隻前掌，抬腕後恢復全身檢查。
      const stuck = miss && t >= 1.15 && t <= 3.93
      for (const s of vertices) {
        const y = player.vertex(s, v).y
        if (stuck && /^front(Toe|Horselink)/.test(s.part) && t <= (s.part.endsWith('L') ? 3.77 : 3.93)) {
          stats.depth = Math.max(stats.depth, -y)
          continue
        }
        if (-y > stats.pen) {
          stats.pen = -y
          stats.bad = [s.part, t]
        }
        if (miss && t >= 0.55 && t <= 0.7 && s.part.startsWith('tail')) stats.tail = Math.min(stats.tail, y)
      }
      bones.forEach((b, j) => {
        if (b !== pelvis)
          stats.length = Math.max(
            stats.length,
            Math.abs(pos(b).distanceTo(pos(b.parent)) - base[j].length() * scale),
          )
        const q = b.quaternion.clone().normalize()
        if (prev[j] && q.angleTo(prev[j]) > stats.angle) {
          stats.angle = q.angleTo(prev[j])
          stats.turn = [b.name, t]
        }
        prev[j] = q
      })
      player.feet.forEach((f, j) => {
        const p = pad(player, f)
        if (name === 'tiger_swipe' && j === 1 && t === 0.52) stats.reach = p.z - stance[j].z
        if (miss && t >= 1.25 && t <= 3.65) {
          if (f.front) stats.surface = Math.max(stats.surface, p.y)
          else stats.kicks[j - 2] = Math.max(stats.kicks[j - 2], p.y)
        }
        if (miss && f.front && t >= 3.65 && t <= 4.15) stats.pull[j] = Math.max(stats.pull[j], p.y)
        if (f.front && miss && t >= 1.15 && t <= 3.65) {
          const a = (pins[j] ??= p)
          stats.lock = Math.max(stats.lock, Math.hypot(p.x - a.x, p.z - a.z))
        }
        const air = miss && t > 0.7 && t < 1.15
        const lifted =
          air ||
          (name === 'tiger_swipe' && j === 1 && t > 0.15 && t < 0.85) ||
          (miss && (f.front ? t > 3.65 && t < 4.15 : t > 1.22 && t < 3.65))
        if (!lifted && p.y > stats.gap) {
          stats.gap = p.y
          stats.high = [t, j]
        }
        if (air || p.y > 0.02) {
          anchors[j] = null
          return
        }
        const a = (anchors[j] ??= p)
        const d = Math.hypot(p.x - a.x, p.z - a.z)
        if (d > stats.slide) {
          stats.slide = d
          stats.slip = [f.name, t]
        }
      })
    }
    console.log(JSON.stringify(stats))
    if (!(
      stats.pen < 0.005 &&
      stats.slide < 0.02 &&
      stats.length < 1e-6 &&
      stats.lock < 0.002 &&
      stats.gap < 0.01
    ))
      fail = true
    if (
      miss &&
      !(
        stats.surface < -0.01 &&
        stats.depth < 0.04 &&
        stats.tail < 0.01 &&
        Math.min(...stats.kicks, ...stats.pull) > 0.05
      )
    )
      fail = true
    if (name === 'tiger_swipe' && !(stats.reach > 0.25)) fail = true
  }
  if (fail) throw Error('動作驗收未通過')
  return verifyOnly ? null : out
}
