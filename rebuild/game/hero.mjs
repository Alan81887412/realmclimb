import * as T from './vendor/engine.mjs'
import { ground, clamp, smooth } from './world.mjs'
const { sin, cos, PI, acos, hypot } = Math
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
  body.traverse((o) => {
    if (o.isMesh) {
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
  root.add(body)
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
    time += delta
    const turn = Math.abs(p.facing - last)
    last = p.facing
    const speed = p.speed,
      run = smooth(2, 6, speed)
    const cycle = 0.98 - 0.48 * run - 0.06 * smooth(7.2, 10, speed)
    phase = (phase + (delta * Math.min(1, speed / 1.8)) / cycle + turn * 0.09) % 1
    const ease = 1 - Math.exp(-delta * 19)
    blend += (Math.min(1, speed / 1.8 + turn * 3) - blend) * ease
    air += ((p.grounded ? 0 : 1) - air) * ease
    const gait = blend * (1 - air)
    const beat = phase * 4 * PI - 0.68
    const bob = -0.003 + gait * (0.017 * run - (0.013 + 0.046 * run) * cos(beat)) - 0.028 * air
    hips.position.y = base.y + bob
    orient(spine, 0.012 * sin(time * 2.4) + gait * (0.035 + 0.065 * run + 0.04 * sin(beat)) + 0.08 * air)
    for (const l of legs) {
      const u = (phase + l.i * 0.5) % 1
      const duty = Math.min(0.235, (0.414 * scale) / (Math.max(1.8, speed) * cycle))
      const swing = clamp((u - duty) / (1 - duty), 0, 1)
      // 支撐期腳掌往後走的距離等於身體前進量。擺腿期先收腳再伸膝。
      const reach = (speed * cycle * duty) / (2 * scale)
      const stride = u < duty ? 1 - (2 * u) / duty : -cos(PI * swing)
      const lift = sin(PI * swing)
      const z = gait * (reach * stride - run * 0.128 * sin(2 * PI * swing)) + air * l.sign * 0.155
      const x = -l.sign * 0.145 * scale,
        forward = (z + l.z) * scale
      const fx = p.x + x * cos(p.facing) + forward * sin(p.facing)
      const fy = p.y - x * sin(p.facing) + forward * cos(p.facing)
      const slope = clamp((ground(fx, fy) - ground(p.x, p.y)) / scale, -0.075, 0.075)
      const raise = gait * lift * (0.073 + run * (0.109 + 0.09 * cos(PI * swing))) + air * (l.i ? 0.12 : 0.18)
      const y = l.hip + bob - l.floor - raise - run * gait * 0.078 * Math.pow(lift, 2) - (1 - air) * slope
      const length = clamp(hypot(y, z), 0.22, l.a + l.b - 0.0002)
      const bend = acos(clamp((length * length - l.a * l.a - l.b * l.b) / (2 * l.a * l.b), -1, 1))
      const pitch = -Math.atan2(z, y) - Math.atan2(l.b * sin(bend), l.a + l.b * cos(bend))
      const spread = l.sign * 0.088
      orient(l.upper, pitch, spread)
      orient(l.lower, pitch + bend, spread)
      orient(l.ankle, gait * lift * (0.22 + 0.52 * run) * (1 - swing) + air * 0.28)
      const pump = gait * cos((u + 0.12) * 2 * PI)
      const shoulder = 0.09 + pump * (0.56 + 0.44 * run) + 0.22 * run * gait + 0.42 * l.sign * air
      orient(l.arm, shoulder, l.sign * (0.29 + 0.22 * air))
      orient(l.fore, shoulder - 0.24 - 0.72 * run * gait + pump * 0.17 - 0.48 * air, l.sign * 0.12)
    }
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
    root.position.y += correction
  }
  return { root, pose, legs }
}
