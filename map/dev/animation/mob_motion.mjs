import { headClearance } from './mob_head.mjs'
// 平地近景。原點正向 +Z 建立，外層只負責世界座標、朝向和地面高度。
// 腳步依實際行程定相，攻擊時由呼叫端傳入 MOVES 項與從蓄力開始的秒數。
import { clamp, wrap, ease as smooth } from './timing.mjs'
const tau = 2 * Math.PI
// 擺腿中央等速，兩端漸變，限制蹬離後的過伸。
function returning(t) {
  const k = 0.1
  return t < k
    ? (t * t) / (2 * k * (1 - k))
    : t > 1 - k
      ? 1 - (1 - t) ** 2 / (2 * k * (1 - k))
      : (t - k * 0.5) / (1 - k)
}
const walk = [0, 0.5, 0.72, 0.22],
  trot = [0, 0.5, 0.5, 0],
  run = [0.18, 0.32, 0.68, -0.18]
function pulse(t, a, b, c) {
  return smooth((t - a) / (b - a)) * smooth((c - t) / (c - b))
}
export const cadence = (boar, speed) => (boar ? 1.45 + 0.31 * speed : 1.85 + 0.33 * speed)
export function mobMotion(T, r, model, species) {
  const boar = species === 'boar'
  if (!boar && species !== 'lynx') throw Error(species)
  const corrected = headClearance(r.skin, species)
  const { root, feet } = r,
    bones = r.skin.skeleton.bones
  const V = T.Vector3,
    Q = T.Quaternion
  const bone = (n) => bones.find((b) => b.name === n)
  const pelvis = bone('hips'),
    neck = bone('neck_01'),
    neck2 = bone('neck1'),
    head = bone('head'),
    tail = bone(boar ? 'tail2' : 'tail1'),
    spine = bone('spine2')
  const rest = bones.map((b) => b.quaternion.clone()),
    base = model.position.clone()
  const a = new V(),
    b = new V(),
    c = new V(),
    dir = new V(),
    pole = new V(),
    v = new V(),
    elbow = new V(),
    delta = new V()
  const target = new V(),
    world = new V(),
    parent = new Q(),
    q = new Q(),
    axis = new V(1, 0, 0),
    rot = new Q()
  const pos = (o, out) => out.setFromMatrixPosition(o.matrixWorld)
  function orient(o, goal) {
    o.quaternion.copy(o.parent.getWorldQuaternion(parent).invert().multiply(goal))
    o.updateMatrixWorld(true)
  }
  function aim(o, from, to) {
    q.setFromUnitVectors(from.normalize(), to.normalize()).multiply(o.getWorldQuaternion(rot))
    orient(o, q)
  }
  // 固定肘膝的彎曲側，留出伸直前的緩衝。
  function solve(f, goal) {
    pos(f.hip, a)
    pos(f.knee, b)
    pos(f.link, c)
    const l = a.distanceTo(b),
      m = b.distanceTo(c)
    dir.subVectors(goal, a)
    const d = T.MathUtils.clamp(dir.length(), Math.abs(l - m) + 0.0003, l + m - 0.0003)
    dir.normalize()
    pole.set(f.hip.position.x > 0 ? 0.05 : -0.05, -dir.z, dir.y).multiplyScalar(f.front ? 1 : -1)
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const x = (l * l - m * m + d * d) / (2 * d)
    elbow
      .copy(dir)
      .multiplyScalar(x)
      .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - x * x)))
    aim(f.hip, b.sub(a), v.copy(elbow))
    aim(f.knee, pos(f.link, c).sub(pos(f.knee, b)), dir.multiplyScalar(d).sub(elbow))
  }
  const states = feet.map((f) => ({
    f,
    locked: false,
    anchor: new V(),
    phase: 0,
    duty: 0,
    correction: 0,
    lat: 0,
    early: false,
  }))
  // 迭代以實際蒙皮掌墊回授；僅轉動骨頭，骨長固定。
  function place(f, angle, link) {
    for (let j = 0; j < 4; j++) {
      if (f.link !== f.wrist) orient(f.link, q.setFromAxisAngle(axis, link))
      orient(f.wrist, q.setFromAxisAngle(axis, angle))
      orient(f.toe, q)
      if (j === 3) return
      let low = Infinity
      delta.setScalar(0)
      for (let k = 0; k < f.probes.length; k++) {
        r.vertex(f.probes[k], v)
        delta.add(v)
        low = Math.min(low, v.y)
      }
      delta.divideScalar(f.probes.length)
      delta.y = low
      delta.subVectors(target, delta)
      if (delta.lengthSq() < 1e-10) return
      solve(f, pos(f.link, v).add(delta))
    }
  }
  let phase = 0,
    time = 0
  // 遠近交接、受擊、死亡、傳送與切招時清空上一段的錨點，交還靜姿。
  function reset() {
    phase = time = 0
    for (let i = 0; i < 4; i++) {
      const state = states[i]
      state.locked = state.early = false
      state.correction = state.lat = 0
    }
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(rest[i])
    model.position.copy(base)
    root.updateMatrixWorld(true)
  }
  function update(dt, dist, M = null, t = 0) {
    // 解算用未旋轉的局部公尺座標。地面錨點保留在世界座標，最後還原外層變換。
    const speed = dt > 0 ? dist / dt : 0,
      move = M?.id ?? M?.clip
    const dx = root.position.x,
      dz = root.position.z,
      h = root.rotation.y,
      cs = Math.cos(h),
      sn = Math.sin(h)
    world.copy(root.position)
    const yaw = root.quaternion
    const savedX = yaw.x,
      savedY = yaw.y,
      savedZ = yaw.z,
      savedW = yaw.w
    root.position.setScalar(0)
    yaw.identity()
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(rest[i])
    time += dt
    const charge = move === 'boar_charge',
      kick = move === 'boar_kick',
      spin = move === 'boar_spin',
      swipe = move === 'tiger_swipe',
      leap = move === 'tiger_pounce' || move === 'tiger_lunge'
    const u = M ? (t - M.wind) / M.strike : 0,
      hit = M ? M.wind + (M.at ?? 0) : 0,
      end = M ? M.wind + M.strike : 0
    const flying = leap && u > 0 && u < 1
    const drive = charge ? smooth((t - M.wind + 0.17) / 0.17) * smooth((end + 0.18 - t) / 0.18) : 0
    const w = M ? drive : smooth(speed / 0.85)
    const tr = M ? drive : smooth((speed - 1.55) / 1.25),
      g = M ? drive : smooth((speed - 3) / 1.9)
    const hz = cadence(boar, speed)
    const stride = M ? ((M.dash ?? 0) / 3) * drive : speed / hz
    if (!M) phase = wrap(phase + dt * hz)
    const p = charge ? 3 * clamp(u) + 0.32 : phase
    // 連續混合四拍步、對角小跑及前後兩組錯相的奔跑。衝撞在出招期間跑三個週期。
    const duty = charge ? 0.095 : (boar ? 0.59 : 0.52) - (boar ? 0.24 : 0.265) * tr - (boar ? 0.16 : 0.11) * g
    const wave = tau * p
    const crouch = M ? pulse(t, 0, M.wind * 0.76, M.wind + 0.04) : 0
    const impact = M ? pulse(t, end - 0.045, end + 0.095, end + 0.38) : 0
    const thrust = kick ? pulse(t, M.wind - 0.1, hit, end + 0.18) : 0
    const sweep = spin ? pulse(t, M.wind - 0.13, hit, end + 0.26) - 0.65 * pulse(t, 0, M.wind - 0.12, hit) : 0
    const claw = swipe ? pulse(t, 0.13, hit, end + 0.26) : 0
    const reach = flying ? Math.sin(Math.PI * u) : 0
    const lift = flying ? 4 * u * (1 - u) * (move === 'tiger_pounce' ? 0.9 : 0.16) : 0
    const breath = 0.006 * Math.sin(time * 3) * (1 - w) * (M ? 0 : 1)
    const bob = -Math.cos(2 * wave - 2.9) * w * (0.011 + (boar ? 0.026 : 0.011) * g)
    const y =
      (boar ? 0.657 : 0.354) +
      breath +
      (boar ? 1 : 0.55) * (bob - 0.05 * crouch - 0.042 * impact - 0.024 * g) +
      lift
    model.position.copy(base)
    model.position.y += y / root.scale.x
    pelvis.rotation.x =
      (boar ? 0.07 : 0.04) * w * Math.sin(wave + 1.5) +
      0.28 * thrust +
      0.09 * crouch +
      0.12 * reach * Math.cos(Math.PI * u)
    pelvis.rotation.y = 0.036 * w * Math.cos(wave) + 0.21 * sweep
    pelvis.rotation.z = 0.035 * w * Math.sin(wave - 0.6)
    spine.rotation.x = -0.035 * w * Math.sin(wave) + 0.045 * claw
    spine.rotation.y = 0.26 * sweep - 0.19 * claw
    const nod =
      0.05 * w * Math.sin(wave - 0.8) +
      0.16 * crouch -
      0.28 * thrust -
      (charge ? 0.48 * pulse(t, end - 0.22, end, end + 0.33) : 0) -
      0.2 * reach -
      3 * breath
    neck.rotation.x = 0.55 * nod - (boar ? 0 : 0.1)
    neck2.rotation.x = 0.3 * nod
    head.rotation.x = 0.15 * nod
    neck.rotation.y = 0.28 * sweep + 0.055 * Math.sin(time * 2) * (M ? 0 : 1)
    neck2.rotation.y = 0.16 * sweep
    tail.rotation.y = 0.22 * Math.sin(time * 4) + 0.18 * w * Math.cos(wave) - 0.4 * sweep
    tail.rotation.x = 0.15 * w * Math.sin(wave - 0.9) + 0.24 * thrust
    root.updateMatrixWorld(true)
    for (let i = 0; i < 4; i++) {
      const state = states[i],
        f = state.f,
        side = i % 2 ? -1 : 1
      const offset = walk[i] + (trot[i] - walk[i]) * tr + (run[i] - trot[i]) * g
      const z0 = boar ? (f.front ? 0.56 : -0.51) : f.front ? 0.325 : -0.305
      const x0 = side * (boar ? 0.32 : f.front ? 0.14 : 0.16)
      const ph = wrap(p - offset + duty * 0.5),
        swing = clamp((ph - duty) / (1 - duty)),
        arc = Math.sin(Math.PI * swing) ** 2
      state.phase = ph
      state.duty = duty
      let z = z0 + stride * (duty * 0.5 - ph + returning(swing)),
        x = x0
      // 騰空時後肢向後伸展，前肢向前探出，腰背反向屈伸。
      if (!charge) z -= (boar ? 0.09 : 0.035) * g * Math.sin(tau * swing) * arc
      let up = w * arc * (boar ? 0.105 + 0.035 * g : 0.046 + 0.017 * g)
      let angle = w * arc * (f.front ? 0.45 : 0.35) * Math.cos(Math.PI * swing),
        link = angle + (f.front ? 0 : -0.19 * w * arc * Math.cos(Math.PI * swing))
      let lock = w === 0 || ph <= duty
      if (kick && !f.front) {
        up = 0.68 * thrust
        z -= 0.82 * thrust
        angle = 1.27 * thrust
        link = 1.36 * thrust
        lock = thrust === 0
      }
      if (spin) {
        const step = i === 0 || i === 3 ? pulse(t, 0.12, 0.35, 0.55) : pulse(t, 0.55, 0.78, 1.05)
        up = 0.1 * step
        x += step * (f.front ? 0.16 : -0.13)
        z -= side * 0.12 * step
        lock = step === 0
      }
      if (swipe && i === 1) {
        x += claw * (-0.098 + 0.105 * Math.sin((t - hit) * 12))
        z += 0.245 * claw
        up = 0.155 * claw
        angle = -0.2 * claw
        lock = !claw
      }
      if (flying) {
        z += reach * (f.front ? 0.22 : -0.22)
        angle = reach * (f.front ? -0.48 : 0.66)
        link = angle
        up = 0.08 * reach
        lock = false
      }
      // 減速時承重窗會變長。到達蹬離位置即開始擺腿，保留離地瞬間的殘差並漸消。
      if (!M && w > 0) {
        const az = state.anchor.z - dz,
          ax = state.anchor.x - dx
        const behind = ax * sn + az * cs - z0
        if (state.locked && behind < -(boar ? 0.255 : 0.19)) state.early = true
        if (ph > duty) state.early = false
        if (state.early) {
          lock = false
          up += 0.014 * smooth((-behind - (boar ? 0.255 : 0.19)) * 12)
        }
        if (state.locked && !lock) {
          state.correction = behind - (z - z0) + Math.min(dist, stride * 0.07) * smooth(swing * 6)
          state.lat = ax * cs - az * sn - x
        }
        if (!lock) {
          const blend = 1 - smooth(swing * 2)
          x += state.lat * blend
          z += Math.max(-0.08, Math.min(0.08, state.correction)) * blend
        }
      } else {
        state.early = false
        state.correction = state.lat = 0
      }
      if (!state.locked && lock) state.anchor.set(dx + cs * x + sn * z, 0, dz - sn * x + cs * z)
      if (lock) {
        const ax = state.anchor.x - dx,
          az = state.anchor.z - dz
        x = ax * cs - az * sn
        z = ax * sn + az * cs
      }
      state.locked = lock
      target.set(x, (boar ? 0.003 : 0.007) + up + lift, z)
      if (!boar && f.front) {
        const shoulder = f.hip.parent
        shoulder.rotation.x = -Math.max(-0.26, Math.min(0.27, (z - z0) * 1.95))
        shoulder.updateMatrixWorld(true)
      }
      // 跗關節分擔水平行程，避免落地時膝部急伸。
      if (!M || charge)
        link -= Math.max(-0.87, Math.min(0.87, (z - z0) * (boar ? (f.front ? 0.88 : 1.8) : 3.15)))
      place(f, angle, link)
    }
    root.position.copy(world)
    yaw.set(savedX, savedY, savedZ, savedW)
    root.updateMatrixWorld(true)
    return states
  }
  return { update, reset, states, corrected }
}
