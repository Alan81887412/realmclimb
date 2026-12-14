import * as T from './vendor/engine.mjs'
import { ground, clamp, smooth } from './world.mjs'
const { sin, cos, PI, max, min, hypot } = Math
const V = T.Vector3,
  Q = T.Quaternion
const loader = new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder)
const local = new V(),
  end = new V(),
  start = new V(),
  dir = new V(),
  pole = new V(),
  elbow = new V(),
  inv = new Q(),
  delta = new Q()
const pos = (bone, v = new V()) => bone.getWorldPosition(v)
const turn = (b, rotation) => b.quaternion.copy(b.parent.getWorldQuaternion(inv).invert()).multiply(rotation)
function aim(part, vector) {
  delta.setFromUnitVectors(part.axis, vector.normalize()).multiply(part.rot)
  turn(part.bone, delta)
}
function link(bone, child) {
  const axis = pos(child).sub(pos(bone))
  return { bone, len: axis.length(), axis: axis.normalize(), rot: bone.getWorldQuaternion(new Q()) }
}
// 腳掌保持綁定方向。後腿膝蓋向前、前腿肘部向後，額外的飛節留在腳掌後上方。
function solve(l, goal, lift) {
  pos(l.hip.bone, start)
  end.copy(goal)
  if (l.hock) {
    dir.copy(l.hock.axis)
    dir.z += lift * 0.4
    dir.normalize()
    end.addScaledVector(dir, -l.hock.len)
  }
  dir.subVectors(end, start)
  const d = max(0.001, dir.length()),
    a = l.hip.len,
    b = l.shin.len
  dir.divideScalar(d)
  const along = clamp((d * d + a * a - b * b) / (2 * d), 0, a)
  const height = Math.sqrt(max(0, a * a - along * along))
  pole.set(0, 0, l.front ? -1 : 1)
  pole.addScaledVector(dir, -pole.dot(dir)).normalize()
  elbow.copy(start).addScaledVector(dir, along).addScaledVector(pole, height)
  aim(l.hip, local.subVectors(elbow, start))
  aim(l.shin, local.subVectors(end, elbow))
  if (l.hock) aim(l.hock, local.subVectors(goal, end))
  turn(l.foot, l.rot)
  // 斜坡上的殘差留給踝關節，避免骨盆在換腳時跳動。
  l.foot.position.copy(l.foot.parent.worldToLocal(local.copy(goal)))
}
export async function animal(w) {
  const body = (await loader.loadAsync(new URL('../../map/g/' + w.type + '.json', import.meta.url).href))
    .scene
  body.updateMatrixWorld(true)
  const wolf = w.type === 'wolf',
    k = w.size * (wolf ? 1.3 : 1.36)
  const base = -new T.Box3().setFromObject(body, true).min.y
  const bone = (name) => body.getObjectByName(name)
  const neck = bone('neck1'),
    neckBind = neck.quaternion.clone(),
    feet = []
  let skin
  body.traverse((o) => {
    if (o.isSkinnedMesh) {
      skin = o
      o.castShadow = true
      o.frustumCulled = false
    }
  })
  for (const front of [true, false])
    for (const left of [true, false]) {
      const name = (front ? 'front' : 'rear') + (wolf && front ? 'Horselink' : 'Foot') + (left ? 'L' : 'R')
      const foot = bone(name),
        hock = wolf && front ? null : foot.parent,
        shin = (hock || foot).parent
      const bind = pos(foot)
      feet.push({
        front,
        left,
        foot,
        bind,
        rot: foot.getWorldQuaternion(new Q()),
        hip: link(shin.parent, shin),
        shin: link(shin, hock || foot),
        hock: hock && link(hock, foot),
        anchor: new V(),
        goal: new V(),
        offset: left === front ? 0 : 0.5,
        probes: [],
        sole: Infinity,
      })
    }
  // 最底層鞋掌頂點剛性繫到足骨，接觸點取自真實網格。
  const { skinIndex, skinWeight, position } = skin.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    skin.getVertexPosition(i, local).applyMatrix4(skin.matrixWorld)
    if (local.y + base > 0.055) continue
    const l = feet.find((l) => l.left === local.x > 0 && l.front === local.z > 0)
    skinIndex.setXYZW(i, skin.skeleton.bones.indexOf(l.foot), 0, 0, 0)
    skinWeight.setXYZW(i, 1, 0, 0, 0)
    l.sole = min(l.sole, local.y)
    l.probes.push({ i, x: local.x - l.bind.x, y: local.y, z: local.z - l.bind.z })
  }
  for (const l of feet) {
    if (!l.probes.length) throw Error('找不到足底 ' + l.foot.name)
    l.probes = l.probes.filter((pt) => pt.y - l.sole < 0.018)
  }
  const root = new T.Group()
  root.add(body)
  root.scale.setScalar(k)
  let phase = 0,
    x = w.x,
    y = w.y,
    f = w.facing,
    clock = 0
  function pose(dt) {
    clock += dt
    const dx = w.x - x,
      dy = w.y - y,
      df = w.facing - f
    const velocity = hypot(dx, dy) / max(dt, 0.0001)
    const walk = min(1, (velocity + Math.abs(df) * 30) / 1.2)
    const run = smooth(2, 5, velocity)
    const stride = 1.28 + run * 0.99
    phase = (phase + hypot(dx, dy) / stride + Math.abs(Math.atan2(sin(df), cos(df))) * 0.26) % 1
    const wind = w.state === 'wind' ? smooth(0, w.wind, w.t) : 0
    const strike = w.state === 'strike' ? w.t / w.M.strike : 0
    const attack = wind || (w.state === 'strike' ? 1 - smooth(0, 0.45, strike) : 0)
    const jump = w.state === 'strike' && w.M.shape === 'leap' ? sin(PI * min(1, strike)) * 1.15 : 0
    const death = w.state === 'dead' ? smooth(0, 0.72, w.t) : 0
    const spin = w.state === 'strike' && w.M.anim === 'spin' ? 2 * PI * smooth(0, 1, strike) : 0
    const yaw = PI - w.facing + spin,
      c = cos(yaw),
      s = sin(yaw)
    const bob =
      0.008 * sin(clock * 3) +
      walk * (0.014 + 0.022 * run) * sin(4 * PI * phase) -
      attack * 0.108 -
      w.flash * 0.044
    const h = w.h + (base + bob) * k + jump
    // 霸體仍有上身後挫，腳掌與碰撞中心不隨視覺後挫滑動。
    body.position.set(0, 0, -0.065 * w.flash)
    body.rotation.set(0, 0, 0)
    root.position.set(0, 0, 0)
    root.rotation.set(0, 0, 0)
    root.scale.setScalar(1)
    neck.quaternion.copy(neckBind)
    neck.rotateOnWorldAxis(
      local.set(1, 0, 0),
      attack * 0.46 - 0.33 * sin(PI * strike) + 0.04 * sin(clock * 3),
    )
    if (w.M?.anim === 'spin') neck.rotateY(attack * 0.65)
    if (w.M?.anim === 'charge') neck.rotateX(0.32 * attack)
    for (const l of feet) {
      const u = (phase + l.offset) % 1,
        duty = run ? 0.36 : 0.57
      const swinging = u >= duty && walk > 0.02
      const swing = clamp((u - duty) / (1 - duty), 0, 1)
      const kick = w.state === 'strike' && w.M.anim === 'kick' && !l.front ? sin(PI * strike) : 0
      const lift =
        (swinging ? sin(PI * swing) * (0.1 + run * 0.14) * walk : 0) +
        0.32 * kick +
        (w.M?.anim === 'kick' && !l.front ? 0.16 * attack : 0)
      const bx = l.bind.x * k,
        bz = l.bind.z * k
      const ax = w.x + bx * c + bz * s,
        ay = w.y + bx * s - bz * c
      // 支撐期鎖住世界落點，擺腿期調整下個落點以吸收速度和轉向改變。
      const lead = min(0.39, (stride * duty) / 2) / max(0.0001, hypot(dx, dy))
      if (!l.ready || spin || jump || kick || hypot(l.anchor.x - ax, l.anchor.z - ay) > 0.85) {
        l.anchor.set(ax, 0, ay)
        l.ready = true
      } else if (swinging || l.swinging) {
        const t = swinging ? min(1, 0.08 + (3 * dt * velocity) / stride / max(0.03, 1 - u)) : 1
        l.anchor.x += (ax + dx * lead - l.anchor.x) * t
        l.anchor.z += (ay + dy * lead - l.anchor.z) * t
      }
      l.swinging = swinging
      l.planted = !swinging && !jump && !kick && !spin && !death
      const px = l.anchor.x,
        py = l.anchor.z
      let floor = -Infinity
      for (const pt of l.probes) {
        const gx = px + (pt.x * c + pt.z * s) * k,
          gy = py + (pt.x * s - pt.z * c) * k
        floor = max(floor, ground(gx, gy) - (pt.y - l.bind.y) * k)
      }
      l.goal.set(
        ((px - w.x) * c + (py - w.y) * s) / k,
        (floor + 0.002 + lift + jump - h) / k,
        ((px - w.x) * s - (py - w.y) * c) / k - kick * 0.34,
      )
      solve(l, l.goal, lift)
    }
    root.scale.setScalar(k)
    root.rotation.set(0, yaw, death * 1.38, 'YXZ')
    root.position.set(w.x, h - death * (base - 0.34) * k, -w.y)
    root.updateMatrixWorld(true)
    skin.material.emissive.setScalar(w.flash * 0.87)
    x = w.x
    y = w.y
    f = w.facing
  }
  pose(0)
  return { root, pose, feet, skin }
}
