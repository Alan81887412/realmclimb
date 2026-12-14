import { MOVES } from '/js/core.js'
import { pounce } from '../../animation/pounce.mjs'
import { studio } from './film.mjs'
import { actor } from './move.mjs'
import { ease } from '../../animation/timing.mjs'
const flat = () => 0
const plans = [
  [MOVES.wolf_bite, 7.4, false, '豹撲擊 02'],
  [MOVES.wolf_leap, 6, false, '跳躍三段'],
  [MOVES.wolf_leap, 10, false, '跳躍三段'],
  [MOVES.wolf_leap, 8, true, '跳躍三段　／　撲空'],
]
const frames = 168
function marker(scene) {
  const T = THREE
  const ring = new T.Mesh(
    new T.RingGeometry(0.38, 0.46, 48),
    new T.MeshBasicMaterial({ color: 0xffa940, side: T.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  const target = new T.Mesh(
    new T.CylinderGeometry(0.085, 0.085, 0.9, 16),
    new T.MeshStandardMaterial({ color: 0x975428, transparent: true, opacity: 0.72 }),
  )
  scene.add(ring, target)
  return (land, x, z, hit) => {
    ring.position.set(0, 0.014, land)
    ring.material.color.setHex(hit ? 0xfff2b4 : 0xd4692f)
    target.position.set(x, 0.46, z)
    target.material.color.setHex(hit ? 0xffeda7 : 0x944620)
  }
}
export function attacks(rig, render = true) {
  const m = actor(),
    view = render ? studio(rig) : null,
    mark = view && marker(view.scene)
  const action = pounce(THREE, rig, m, window.sweep)
  let result
  return (i) => {
    const j = Math.floor(i / frames),
      local = i % frames
    const [move, length, dodge, title] = plans[j]
    const bite = move.shape === 'line'
    if (local === 0) {
      m.X = m.Y = 0
      action.play(move, length)
      result = { length, air: 0, penetration: 0, contact: null, land: null }
    }
    const z = bite ? 6.2 : length + 1.45
    let x
    for (let k = 0; k < 2; k++) {
      const was = action.landed
      action.step(1 / 120)
      x = dodge ? 3.4 * ease((action.time - 0.07) / 0.32) : 0
      if (action.time >= 0 && !was) {
        // 攝影棚立柱代表目標，命中邏輯與動畫分離。
        if (
          bite
            ? Math.hypot(x, z - m.Y) < move.w / 2 + 0.45 + m.r * 0.2
            : action.landed && Math.hypot(x, z - m.Y) < move.r + 0.35
        ) {
          if (!action.hit) result.contact = action.time
          action.contact()
        }
        if (action.landed) {
          result.land = m.Y
          action.finish()
        }
      }
    }
    action.pose(flat, false)
    const time = action.time,
      clear = rig.minY()
    if (time > 1e-6 && time < move.strike - 1e-6 && clear > 0.005) result.air++
    result.penetration = Math.max(result.penetration, -clear)
    if (local === frames - 1) {
      result.final = m.Y
      result.recovery = action.recovery
    }
    if (!render) return result
    mark(length, x, z, action.hit)
    const stage =
      time < 0
        ? '預備'
        : time < move.strike
          ? action.hit
            ? '命中'
            : '出招'
          : action.hit
            ? '命中　／　收勢'
            : '落空　／　煞停'
    return view.draw(
      move.name + '　／　' + length + ' m',
      title +
        '　　　' +
        stage +
        '　　　位移 ' +
        m.Y.toFixed(2) +
        ' m　　出招 ' +
        move.strike.toFixed(2) +
        ' s',
      time,
      1.17,
      0.71,
    )
  }
}
// 實際掃掠函式由攝影棚載入。替換障礙查詢以測試出招途中才進入的 NPC。
export function checkAttack(rig) {
  const replay = attacks(rig, false),
    reports = []
  for (let i = 0; i < frames * plans.length; i++) {
    const row = replay(i)
    if (i % frames !== frames - 1) continue
    const [move, length, dodge] = plans[reports.length]
    if (
      Math.abs(row.land - length) > 1e-6 ||
      row.penetration > 0.005 ||
      (row.contact === null) !== dodge ||
      row.air !== (move.shape === 'line' ? 20 : 29) ||
      (dodge && (row.recovery !== 1.2 || row.final < 8.7 || row.final > 8.75))
    )
      throw Error(JSON.stringify(row))
    reports.push(row)
  }
  const m = actor(),
    action = pounce(THREE, rig, m, window.sweep)
  let checks = 0
  for (const [move, length] of plans.slice(0, 3)) {
    for (const kind of ['牆', '樹', 'NPC']) {
      m.X = m.Y = 0
      action.play(move, length)
      window.obstacle = (x, y) =>
        kind === '牆' ? y >= 4 : (kind !== 'NPC' || action.time > 0.06) && Math.hypot(x, y - 4) < 0.55
      for (let i = 0; i < 300; i++) {
        action.step(1 / 120)
        if (m.Y >= 4 || window.obstacle(m.X, m.Y)) throw Error('穿過 ' + kind)
      }
      if (!action.motion.blocked || !action.landed || m.Y < 2.4) throw Error('未抵達 ' + kind)
      checks++
    }
  }
  delete window.obstacle
  m.X = 600
  m.Y = 550
  action.play(MOVES.wolf_leap, 6)
  for (let i = 0; i < 156; i++) action.step(1 / 120)
  action.pose(flat)
  if (
    Math.abs(rig.root.position.z + 6) > 1e-6 ||
    rig.root.position.x !== 0 ||
    Math.cos(rig.root.rotation.y) > -0.999
  )
    throw Error('場景座標方向相反')
  return { reports, checks }
}
