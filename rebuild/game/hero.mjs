import * as T from './vendor/engine.mjs'
import { ground, clamp, smooth } from './world.mjs'
import { MOVESET, lerp } from '../../js/core.js'
const { min, sin, cos, PI, acos, hypot } = Math
const axis = new T.Vector3(1, 0, 0),
  down = new T.Vector3(0, -1, 0)
const q = new T.Quaternion(),
  rot = new T.Quaternion(),
  v = new T.Vector3()
function rest(bone, child) {
  const bind = bone.getWorldQuaternion(new T.Quaternion())
  if (child) {
    const dir = child.position.clone().normalize().applyQuaternion(bind)
    bind.premultiply(new T.Quaternion().setFromUnitVectors(dir, down))
  }
  return { bone, bind }
}
// 在模型座標系指定骨頭朝向，再用父骨反旋轉還原局部姿勢。
function orient(part, pitch, spread = 0) {
  const b = part.bone
  b.parent.getWorldQuaternion(q).invert()
  rot.setFromAxisAngle(axis, pitch)
  if (spread) rot.premultiply(b.quaternion.setFromAxisAngle(v.set(0, 0, 1), spread))
  b.quaternion.copy(q).multiply(rot).multiply(part.bind)
}
export async function hero() {
  const body = (
    await new T.GLTFLoader().loadAsync(new URL('../assets/creatures/hero_m_2k.glb', import.meta.url).href)
  ).scene
  body.updateMatrixWorld()
  let skin
  body.traverse((o) => {
    if (o.isMesh) {
      skin = o
      o.castShadow = true
      o.frustumCulled = false
    }
  })
  const bone = (name) => body.getObjectByName('mixamorig' + name)
  const hips = bone('Hips'),
    base = hips.position.clone(),
    spine = rest(bone('Spine'))
  const legs = ['Left', 'Right'].map((side, i) => {
    const get = (n) => bone(side + n),
      foot = get('Foot'),
      knee = get('Leg'),
      thigh = get('UpLeg')
    const arm = get('Arm'),
      fore = get('ForeArm')
    const pos = thigh.getWorldPosition(new T.Vector3())
    return {
      i,
      sign: i ? -1 : 1,
      upper: rest(thigh, knee),
      lower: rest(knee, foot),
      ankle: rest(foot),
      arm: rest(arm, fore),
      fore: rest(fore, get('Hand')),
      a: knee.position.length(),
      b: foot.position.length(),
      floor: foot.getWorldPosition(new T.Vector3()).y,
      hip: pos.y,
      z: pos.z,
    }
  })
  const root = new T.Group(),
    scale = 1.7 / 1.65
  const hand = bone('RightHand'),
    blade = new T.Group()
  const model = (
    await new T.GLTFLoader()
      .setMeshoptDecoder(T.MeshoptDecoder)
      .loadAsync(new URL('../../map/m/SW1.json', import.meta.url).href)
  ).scene
  model.scale.setScalar(0.74)
  model.position.y = 0.515
  blade.add(model)
  root.add(body, blade)
  // 只取綁定姿勢靠近鞋底的頂點。斜坡與腳尖下壓時用實際蒙皮校正穿地。
  const soles = []
  body.traverse((o) => {
    if (!o.isSkinnedMesh) return
    const indices = []
    for (let i = 0; i < o.geometry.attributes.position.count; i++) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld)
      if (v.y < 0.041) indices.push(i)
    }
    soles.push({ o, indices })
  })
  let phase = 0,
    blend = 0,
    air = 0,
    time = 0,
    last = 0
  function pose(p, delta) {
    // 暫時移除外層朝向與縮放，讓求解器只在綁骨空間工作。
    root.rotation.y = 0
    root.scale.setScalar(1)
    body.rotation.x = 0
    body.position.set(0, 0, 0)
    time += delta
    const a = p.atk,
      d = p.dodge,
      charge = p.charge,
      guard = p.guard
    const t = a ? a.t / a.dur : 0,
      hit = a ? a.hit / a.dur : 0.4
    const wind = smooth(0, hit * 0.55, t),
      cut = smooth(hit * 0.5, hit * 1.36, t),
      recover = smooth(hit * 1.36, 1, t)
    const weight = wind * (1 - recover),
      load = charge ? smooth(0, 0.3, charge.t) : 0
    const chop = a?.A.fx === 'h',
      kick = a?.A === MOVESET['1h'].a2,
      thrust = a?.A.fx === 't'
    const power = chop ? 1 : 0.57
    const drive = power * (cut - recover)
    const evade = d ? sin(PI * min(1, d.t / d.G.dur)) : 0
    const roll = d?.kind === 'roll' ? smooth(0, d.G.dur, d.t) : 0
    const brace = guard ? smooth(0, 0.1, p.guardT) : 0
    const windBack = (a?.code === 8 && a.k > 0.2 ? 1 : wind) * (1 - cut) + load
    const side = a?.A.fx === 'r' ? -1 : 1
    const slash = weight * (1 - 2 * cut) * side
    const lean = 0.4 * drive - 0.12 * windBack + 0.24 * brace + 0.75 * evade
    const distance = a ? ((p.x - a.x) * sin(a.f) + (p.y - a.y) * cos(a.f)) / scale : 0

    const turn = Math.abs(p.facing - last)
    last = p.facing
    const speed = a || d ? 0 : p.speed,
      run = smooth(2, 6, speed)
    const cycle = 0.98 - 0.48 * run - 0.06 * smooth(7.2, 10, speed)
    phase = (phase + (delta * Math.min(1, speed / 1.8)) / cycle + turn * 0.09) % 1
    const ease = 1 - Math.exp(-delta * 19)
    blend += (Math.min(1, speed / 1.8 + turn * 3) - blend) * ease
    air += ((p.grounded ? 0 : 1) - air) * ease
    const gait = blend * (1 - air)
    const beat = phase * 4 * PI - 0.68
    const bob = -0.003 + gait * (0.017 * run - (0.013 + 0.046 * run) * cos(beat)) - 0.028 * air
    hips.position.y = base.y + bob - 0.065 * drive - 0.13 * evade - 0.04 * brace
    orient(
      spine,
      0.012 * sin(time * 2.4) +
        gait * (0.035 + 0.065 * run + 0.04 * sin(beat)) +
        0.08 * air +
        lean -
        (p.recoil || 0) * 0.26,
    )
    spine.bone.rotateY(0.49 * slash + 0.36 * drive)
    for (const l of legs) {
      const u = (phase + l.i * 0.5) % 1
      const duty = Math.min(0.235, (0.414 * scale) / (Math.max(1.8, speed) * cycle))
      const swing = clamp((u - duty) / (1 - duty), 0, 1)
      // 支撐期腳掌往後走的距離等於身體前進量。擺腿期先收腳再伸膝。
      const reach = (speed * cycle * duty) / (2 * scale)
      const stride = u < duty ? 1 - (2 * u) / duty : -cos(PI * swing)
      const lift = sin(PI * swing)
      let z = gait * (reach * stride - run * 0.128 * sin(2 * PI * swing)) + air * l.sign * 0.155
      // 第三刀先抬前腳，再把後腳帶上，支撐期扣除角色前踏位移。
      if (a && !a.lunge) {
        const lead = l.i === 0,
          step = chop ? 0.58 : 0.29
        const u = lead ? smooth(0, hit * 0.72, t) : smooth(hit * 0.18, hit * 1.46, t)
        const plant = min(step, distance + 0.205)
        const rear = chop ? 0.355 : 0.155
        const travel = lead
          ? plant * u + (distance - plant) * smooth(0.72, 1, t)
          : min(distance, rear) * u + Math.max(0, distance - rear) * smooth(0.76, 1, t)
        z = clamp(travel - distance, -0.32, 0.24)
        if (kick && l.i) z = 0.42 * weight
      }
      const x = -l.sign * 0.145 * scale,
        forward = (z + l.z) * scale
      const fx = p.x + x * cos(p.facing) + forward * sin(p.facing)
      const fy = p.y - x * sin(p.facing) + forward * cos(p.facing)
      const slope = clamp((ground(fx, fy) - ground(p.x, p.y)) / scale, -0.075, 0.075)
      let raise = gait * lift * (0.073 + run * (0.109 + 0.09 * cos(PI * swing))) + air * (l.i ? 0.12 : 0.18)
      if (a && !a.lunge) {
        const u = l.i ? smooth(hit * 0.18, hit * 1.46, t) : smooth(0, hit * 0.72, t)
        raise =
          0.135 * sin(PI * u) +
          0.075 * sin(PI * smooth(l.i ? 0.76 : 0.72, 1, t)) +
          (kick && l.i ? 0.33 * weight : 0)
      }
      raise += evade * 0.1
      const y =
        l.hip +
        hips.position.y -
        base.y -
        l.floor -
        raise -
        run * gait * 0.078 * Math.pow(lift, 2) -
        (1 - air) * slope
      // 下沉時維持側向支撐寬度，避免固定外展角讓腳跟跟著髖部內縮。
      const spread = l.sign * (a && !a.lunge ? Math.atan2(0.056, y) : 0.088)
      const downLength = a && !a.lunge ? hypot(y, 0.056) : y
      const length = clamp(hypot(downLength, z), 0.22, l.a + l.b - 0.0002)
      const bend = acos(clamp((length * length - l.a * l.a - l.b * l.b) / (2 * l.a * l.b), -1, 1))
      const pitch = -Math.atan2(z, downLength) - Math.atan2(l.b * sin(bend), l.a + l.b * cos(bend))
      orient(l.upper, pitch, spread)
      orient(l.lower, pitch + bend, spread)
      orient(l.ankle, gait * lift * (0.22 + 0.52 * run) * (1 - swing) + air * 0.28)
      const pump = gait * cos((u + 0.12) * 2 * PI)
      const shoulder = 0.09 + pump * (0.56 + 0.44 * run) + 0.22 * run * gait + 0.42 * l.sign * air
      const swingArm = l.i ? 1 : -0.42
      const combat = clamp(weight + windBack + brace + evade, 0, 1)
      let upper = -0.52 - 0.58 * brace - 0.45 * drive + 0.45 * evade
      let lower = -1.8 - 0.62 * brace - 0.26 * drive - evade
      let armSpread = l.sign * 0.29
      if (l.i && !kick) {
        upper -= 1.65 * windBack + 0.52 * drive
        lower -= 1.45 * windBack
        if (!chop && !charge) {
          armSpread -= slash * 0.82
          upper += 0.45 * slash
        }
        if (thrust) lower = -1.53
      } else upper += swingArm * drive
      orient(l.arm, lerp(shoulder, upper, combat), lerp(l.sign * (0.29 + 0.22 * air), armSpread, combat))
      orient(
        l.fore,
        lerp(shoulder - 0.24 - 0.72 * run * gait + pump * 0.17 - 0.48 * air, lower, combat),
        lerp(l.sign * 0.12, armSpread * 0.62, combat),
      )
    }
    let yaw = (chop || charge?.key ? -0.15 : -1.62 * slash) + 0.24 * brace
    let arc = 0.47 + weight * 0.92 + brace * 0.31 - windBack * 1.12
    if (chop || charge) arc = 0.48 - windBack * 0.92 + drive * 1.71
    if (thrust) arc = 1.53
    // 以掌心為軸。距離不足時抬腕，限制刀尖往前深入的長度。
    const palm = hand.getWorldPosition(v).sub(root.position)
    const room = (p.clearance ?? 10) / scale - palm.z + 0.07
    if (room < 1.22 && cos(yaw) > 0 && sin(arc) * cos(yaw) * 1.22 > room) {
      if (chop || thrust) yaw = -acos(clamp(room / (1.22 * sin(arc)), 0, 1))
      else arc = Math.asin(clamp(room / (1.22 * cos(yaw)), 0, 1))
    }
    blade.position.copy(palm)
    blade.position.y -= 0.035
    blade.rotation.set(arc, yaw, room < 1.22 ? 0 : -0.17 - 0.24 * slash, 'YXZ')
    blade.visible = !!p.armed && !kick && !roll
    body.rotation.x = 2 * PI * roll
    body.position.set(0, 0.73 * (1 - cos(body.rotation.x)), -0.73 * sin(body.rotation.x))
    if (!p.hp && p.max) {
      body.rotation.x = -1.55
      body.position.set(0, 0.24, 0.55)
      blade.visible = false
    }
    skin.material.emissive.setScalar((p.flash || 0) * 0.75)
    root.scale.setScalar(scale)
    root.rotation.y = PI - p.facing
    root.position.set(p.x, p.h, -p.y)
    root.updateMatrixWorld(true)
    let correction = 0
    for (const { o, indices } of soles) {
      for (const i of indices) {
        o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld)
        correction = Math.max(correction, ground(v.x, -v.z) + 0.003 - v.y)
      }
    }
    root.position.y += roll ? 0.12 * evade : correction
    if (a?.A.hop) root.position.y += sin(min(1, t / hit) * PI) * a.A.hop
  }
  return { root, pose, legs, blade }
}
