import { pivot } from './turn.mjs'
import { ridge, hillside } from './terrain.mjs'
import { studio } from '../wolf/film.mjs'
import { wolfRig } from '../../animation/wolf_rig.mjs'
import { boarRig, lynxRig } from '../../animation/species.mjs'
import { takes } from './take.mjs'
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
    ring.material.color.setHex(hit ? 0xffc35b : 0xd4692f)
    target.position.set(x, 0.46, z)
    target.material.color.setHex(hit ? 0xffeda7 : 0x944620)
  }
}
export async function film() {
  const T = THREE,
    { s, mode, title } = window.plan,
    boar = s === 'boar'
  const { scene: model } = await new T.GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync('/map/g/' + s + '.json')
  const root = new T.Group(),
    focus = new T.Group()
  root.add(model)
  const size = new T.Box3().setFromObject(model).getSize(new T.Vector3())
  root.scale.setScalar((boar ? 2.55 : 1.35) / Math.max(size.x, size.z))
  const data = await (await fetch('/map/c/' + s + '_support.json')).json()
  const rig = wolfRig(T, root, await (await fetch('/map/c/' + s + '_meshy.json')).json(), model, {
    ...(boar ? boarRig : lynxRig),
    ...data.species,
  })
  rig.skin.frustumCulled = false
  const view = studio({ root: focus, minY: rig.minY })
  const shadows = mode === 'T' && hillside(T, view.scene, rig)
  view.scene.add(root)
  // 小圈固定在承重錨點。抬掌時隱藏，落掌時才重畫。
  const pads =
    mode === 'R' &&
    rig.feet.map(() => {
      const size = boar ? 0.185 : 0.125
      const ring = new T.Mesh(
        new T.RingGeometry(size - 0.024, size, 40),
        new T.MeshBasicMaterial({ color: 0xd76605, side: T.DoubleSide }),
      )
      ring.rotation.x = -Math.PI / 2
      view.scene.add(ring)
      return ring
    })
  const mark = mode === 'E' && marker(view.scene)
  const { list, step } = takes(T, rig, s)
  const d = list.find((k) => k.name === 'D'),
    moves = list.filter((k) => k.M)
  const start = mode === 'F' || mode === 'G' || mode === 'H' ? 252 : 0
  let last = -1
  return (i) => {
    let take = mode === 'R' ? pivot : mode === 'T' ? ridge : d,
      k = i + start
    if (mark) {
      for (const m of moves) {
        if (k < m.n) {
          take = m
          break
        }
        k -= m.n
      }
    }
    let frame
    if (!i || k <= last) last = -1
    while (last < k) frame = step(take, ++last)
    const { label, t, total, v } = frame
    focus.position.copy(root.position)
    let mid = boar ? 0.61 : 0.36,
      zoom = boar ? 0.86 : 1.53
    if (mark) {
      const { M, dist } = take
      const pillar = M.behind ? -1.51 : M.dash ? M.max : dist + (boar ? 1.5 : 0.99)
      const at = M.wind + (M.dash ? (M.strike * pillar) / dist : M.at)
      mark(
        dist,
        M.dash ? (boar ? 0.81 : 0.56) : M.shape === 'leap' ? 0.65 : M.id === 'tiger_swipe' ? 0.43 : 0,
        pillar,
        t >= at && t < at + 0.13,
      )
      if (M.shape === 'leap') {
        zoom = 0.86
        mid = 0.88
      } else zoom *= M.dash ? 0.82 : 0.94
    }
    if (mode === 'F' || mode === 'G') {
      const head = mode === 'G'
      focus.position.setFromMatrixPosition(
        (head ? model.getObjectByName('head') : rig.feet[0].knee).matrixWorld,
      )
      mid = head ? focus.position.y + (boar ? 0.275 : 0.175) : boar ? 0.43 : 0.22
      zoom *= head ? 2 : 1.56
    }
    const clip =
      take.M?.id ||
      (v < 0.01
        ? 'idle'
        : v >= 4.2
          ? boar
            ? 'B_wolf_run_fight_forward'
            : 'L_cat_run'
          : v > 2.05
            ? 'walk + run'
            : boar
              ? 'B_wolf_walk_forward'
              : v < 1.5
                ? 'L_leopard_walk_fight_forward'
                : 'L_cat_walk')
    if (pads) {
      focus.rotation.y = frame.h
      for (let j = 0; j < 4; j++) {
        const st = frame.states[j]
        pads[j].visible = st.locked
        pads[j].position.set(st.anchor.x, 0.006, st.anchor.z)
      }
      const first = t < 2.05
      const deg = (frame.h * 180) / Math.PI
      const label = first ? '第一段　90°' : '第二段　反向 180°'
      return view.draw(
        title,
        label + '　　已轉 ' + Math.abs(first ? deg : 90 - deg).toFixed(1) + '°　　金圈為承重掌的世界錨點',
        t,
        mid,
        zoom,
      )
    }
    if (mode === 'T') {
      shadows()
      mid += root.position.y
      const grade = (ridge.ha(0, root.position.z + 0.01) - ridge.ha(0, root.position.z - 0.01)) / 0.02
      return view.draw(
        title,
        'T20　坡度 ' +
          ((Math.atan(grade) * 180) / Math.PI).toFixed(1) +
          '°　　' +
          v.toFixed(2) +
          ' m/s　　行程 ' +
          total.toFixed(2) +
          ' m',
        t,
        mid,
        zoom * 0.92,
      )
    }
    return view.draw(
      title + '  A',
      label +
        '　　' +
        clip +
        '　　' +
        v.toFixed(2) +
        ' m/s　　行程 ' +
        total.toFixed(2) +
        ' m' +
        (mark ? '　　立柱為目標　橘圈為落點' : ''),
      t,
      mid,
      zoom,
    )
  }
}
