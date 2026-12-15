import { ease } from '../../animation/timing.mjs'
const flat = () => 0
const deg = Math.PI / 180
// 兩次轉身中間完全停住，第二次換方向。尖峰低於實戰的 5 rad/s。
export const pivot = {
  name: 'R',
  n: 270,
  dt: 1 / 60,
  speed: 0,
  ha: flat,
  heading: (t) => deg * (90 * ease((t - 0.52) / 0.86) - 180 * ease((t - 2.05) / 1.24)),
}
export function turns(list) {
  const tests = [pivot]
  for (const sign of [1, -1]) {
    const direction = sign > 0 ? '正' : '反'
    for (const fps of [30, 60]) {
      // 從接近 ±π 起步，故意讓傳入的歐拉角跨界。
      const heading = (t) => {
        const v = sign * (3 + Math.min(Math.max(0, t - 0.1) * 5, Math.PI))
        return Math.atan2(Math.sin(v), Math.cos(v))
      }
      tests.push({
        name: direction + fps,
        n: Math.ceil(1.18 * fps),
        dt: 1 / fps,
        speed: fps === 30 ? 0.06 : 0,
        heading,
        ha: flat,
      })
    }
    for (const a of list.filter((a) => a.M && a.M.track !== 0)) {
      for (const fps of [30, 60]) {
        tests.push({
          ...a,
          n: Math.ceil((a.n * fps) / 60),
          dt: 1 / fps,
          name: direction + a.name + fps,
          ha: flat,
          heading: (t) => {
            const wind = a.M.wind
            if (a.M.shape === 'leap') return sign * Math.min(Math.PI, 7 * Math.min(t, wind))
            return sign * (Math.min(t, 0.7 * wind) * 5 + Math.max(0, Math.min(t, wind) - 0.7 * wind) * 0.6)
          },
        })
      }
    }
  }
  return tests
}

// 根在階緣，初始前腳上層、後腳下層。轉到 90° 時換成左右分層。
export const surfaces = [
  { name: '10°', ha: (x, z) => z * Math.tan(10 * deg) },
  { name: '20°', ha: (x, z) => z * Math.tan(20 * deg) },
  { name: '階', ha: (x, z) => (z >= 0 ? 0.25 : 0) },
]
export function terrainTurns(list) {
  const tests = []
  for (const surface of surfaces) {
    tests.push({ ...pivot, ...surface, name: surface.name + 'R' })
    for (const a of turns(list).slice(1)) {
      if (!a.M) {
        tests.push({ ...a, ha: surface.ha, name: surface.name + a.name })
        continue
      }
      for (const angle of [90, 180]) {
        // 目標方位為 90° 或 180°。保留原預備時間與角速度上限。
        tests.push({
          ...a,
          name: surface.name + a.name + '-' + angle,
          ha: surface.ha,
          n: Math.floor(a.M.wind / a.dt + 1e-8),
          dist: 0,
          heading: (t) => Math.sign(a.heading(t)) * Math.min(angle * deg, Math.abs(a.heading(t))),
        })
      }
    }
  }
  return tests
}

// 每段原地正反轉之後接同一地形的預備追向。
export function turnReel(list) {
  return terrainTurns(list)
    .filter((t) => t.name.endsWith('R') || /正(boar_charge|tiger_pounce)60-180$/.test(t.name))
    .map((t) => (t.M ? t : { ...t, n: 228 }))
}

export function turnFloor(T, scene) {
  for (const o of scene.children) if (o.type === 'GridHelper' || o.isMesh) o.visible = false
  const floors = surfaces.map(({ name, ha }) => {
    const group = new T.Group()
    const stair = name === '階'
    const angle = stair ? 0 : Math.atan(ha(0, 1))
    for (const z of stair ? [-5, 5] : [0]) {
      const size = stair ? 10 : 20
      const mesh = new T.Mesh(
        new T.BoxGeometry(size, 0.5, size),
        new T.MeshLambertMaterial({ color: z > 0 ? 0x425954 : 0x293e3a }),
      )
      const grid = new T.GridHelper(size, 2 * size, 0x668079, 0x526d64)
      mesh.position.set(0, ha(0, z) - 0.25, z)
      grid.position.set(0, ha(0, z) + 0.002, z)
      group.add(mesh, grid)
    }
    group.rotation.x = -angle
    scene.add(group)
    return { ha, angle, group }
  })
  return (take) => {
    for (const f of floors) f.group.visible = f.ha === take.ha
    return floors.find((f) => f.group.visible).angle
  }
}
