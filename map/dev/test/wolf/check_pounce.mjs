// 由 check_pounce.py 注入攝影棚，基準版從 Git 讀取，兩組各用獨立的骨架與播放器。
const { wolf } = await import('./rig.mjs')
const { actor } = await import('./move.mjs')
const before = await import('../../animation/pounce_before.mjs')
const { pounce, lynxPounce } = await import('../../animation/pounce.mjs')
const { MOVES } = await import('/js/core.js')
const flat = () => 0
const oldRig = window.rig,
  newRig = await wolf()
const oldActor = actor(),
  newActor = actor()
const old = before.pounce(THREE, oldRig, oldActor, window.sweep),
  current = pounce(THREE, newRig, newActor, window.sweep)
let frames = 0,
  maxDiff = 0
function compare(a, b) {
  maxDiff = Math.max(maxDiff, Math.abs(a - b))
}
for (const [move, length, miss] of [
  [MOVES.wolf_bite, 7.4, false],
  [MOVES.wolf_leap, 6, false],
  [MOVES.wolf_leap, 10, false],
  [MOVES.wolf_leap, 8, true],
]) {
  oldActor.X = oldActor.Y = newActor.X = newActor.Y = 0
  old.play(move, length)
  current.play(move, length)
  for (let i = 0; i < 336; i++) {
    for (const pn of [old, current]) {
      const was = pn.landed
      pn.step(1 / 120)
      if (!miss && (move.shape === 'line' ? pn.time >= 0.225 : pn.landed)) pn.contact()
      if (!was && pn.landed) pn.finish()
      pn.pose(flat, false)
    }
    compare(oldActor.X, newActor.X)
    compare(oldActor.Y, newActor.Y)
    compare(old.recovery, current.recovery)
    compare(oldRig.minY(), newRig.minY())
    const a = oldRig.skin.skeleton.bones,
      b = newRig.skin.skeleton.bones
    for (let j = 0; j < a.length; j++) {
      if (a[j].name !== b[j].name) throw Error('骨序不同')
      for (let k = 0; k < 16; k++) compare(a[j].matrixWorld.elements[k], b[j].matrixWorld.elements[k])
    }
    frames++
  }
}
console.log('灰狼', frames, oldRig.skin.skeleton.bones.length, maxDiff)
if (maxDiff !== 0) throw Error('灰狼逐格比對失敗')

// 依地圖 prepModel 體長縮放，使用正式遊戲片段與 T12 校正檔。
const { lynxRig: s } = await import('../../animation/species.mjs'),
  { wolfRig } = await import('../../animation/wolf_rig.mjs')
const m = (await new THREE.GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/map/g/lynx.json'))
  .scene
const g = new THREE.Group(),
  size = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3())
g.add(m)
g.scale.setScalar(1.35 / Math.max(size.x, size.z))
const read = async (n) => (await fetch('/map/' + n + '.json')).json()
const r = wolfRig(THREE, g, await read('c/lynx_meshy'), m, {
  ...s,
  ...(await read('dev/out/lynx_support')).species,
  pounce: lynxPounce,
})
const a = { X: 0, Y: 0, r: 0.405, spec: { len: 1.35 }, head: 0 },
  pn = pounce(THREE, r, a, window.sweep)
const skin = r.skin,
  { position, skinIndex, skinWeight } = skin.geometry.attributes
const samples = Array.from({ length: position.count }, (_, i) => {
  const v = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix)
  let sum = 0,
    weights = []
  for (let j = 0; j < 4; j++) {
    let k = skinIndex.array[4 * i + j],
      w = skinWeight.array[4 * i + j]
    if (!w) continue
    sum += w
    weights.push({
      w,
      bone: skin.skeleton.bones[k],
      p: v.clone().applyMatrix4(skin.skeleton.boneInverses[k]),
    })
  }
  for (const b of weights) b.w /= sum
  return { weights }
})
console.log('全身頂點', samples.length)
const point = new THREE.Vector3()
// 穿地量全身。承重時以掌墊質心對照第一次接觸，落空只扣除實際滑行。
for (const hz of [60, 120])
  for (const [move, length] of [
    [MOVES.tiger_lunge, 6.5],
    [MOVES.tiger_pounce, 8],
    [MOVES.tiger_pounce, 5],
    [MOVES.tiger_pounce, 11.5],
  ])
    for (const miss of [false, true]) {
      a.X = a.Y = 0
      pn.play(move, length)
      let penetration = 0,
        above = 0,
        drift = 0,
        land,
        landY,
        delay,
        air = 0
      const anchors = new Map()
      const duration = move.wind + move.strike + move.recover + (miss ? 0.1 : 0)
      for (let i = 0; i <= Math.ceil(duration * hz); i++) {
        const was = pn.landed
        if (i) pn.step(1 / hz)
        if (pn.landed && !was) {
          if (!miss) pn.contact()
          pn.finish()
          anchors.clear()
          landY = a.Y
          delay = pn.time - move.strike
        }
        pn.pose(flat, false)
        for (const v of samples) penetration = Math.max(penetration, -r.vertex(v, point).y)
        if (pn.time > 1e-8 && !pn.landed) {
          air++
          if (r.minY() <= 0) throw Error('騰空時腳掌穿地')
          continue
        }
        if (pn.landed && !was) land = r.feet.filter((f) => f.front).map((f) => r.bottom(f))
        for (const f of r.feet) {
          above = Math.max(above, r.bottom(f))
          const p = new THREE.Vector3()
          for (const v of f.probes) p.add(r.vertex(v, point))
          p.divideScalar(f.probes.length)
          if (miss && pn.landed) p.z -= a.Y - landY
          if (!anchors.has(f)) anchors.set(f, p)
          const first = anchors.get(f)
          drift = Math.max(drift, Math.hypot(p.x - first.x, p.z - first.z))
        }
      }
      const result = {
        hz,
        move: move.name,
        miss,
        penetration,
        above,
        drift,
        land,
        landY,
        delay,
        air,
        recovery: pn.recovery,
      }
      console.log(JSON.stringify(result))
      if (
        !land ||
        !air ||
        Math.abs(landY - length) > 1e-6 ||
        delay < 0 ||
        delay > 1 / hz ||
        !(penetration < 0.005 && above < 0.01 && drift < 0.02) ||
        pn.recovery !== move.recover + (miss ? 0.1 : 0)
      )
        throw Error('夜鉤猞驗收失敗')
    }
