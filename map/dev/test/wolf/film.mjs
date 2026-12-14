import { stride, run } from './rig.mjs'
const T = THREE
export function studio(rig) {
  const scene = new T.Scene(),
    r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  const W = 1120,
    H = 394
  r.setSize(W, H)
  r.setScissorTest(true)
  r.outputEncoding = T.sRGBEncoding
  const cam = new T.OrthographicCamera(-2.18, 2.18, (2.18 * H * 2) / W, (-2.18 * H * 2) / W, 0.1, 80)
  const light = new T.DirectionalLight(0xffebd6, 1.07)
  const floor = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshLambertMaterial({ color: 0x4c6059 }))
  floor.rotation.x = -Math.PI / 2
  const grid = new T.GridHelper(60, 120, 0x495e5f, 0x495e5f)
  grid.position.y = 0.002
  const shadow = new T.Mesh(
    new T.CircleGeometry(1, 40),
    new T.MeshBasicMaterial({ color: 0x15313c, transparent: true, opacity: 0.22 }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.004
  light.position.set(4, 7, 4)
  scene.background = new T.Color(0xc9dcde)
  scene.add(rig.root, light, new T.HemisphereLight(0xfffaff, 0xa5b2ab, 0.92), grid, floor, shadow)
  const screen = document.createElement('canvas')
  screen.width = W
  screen.height = H + 86
  document.body.append(screen)
  const ctx = screen.getContext('2d')
  return {
    scene,
    draw(label, status, t, mid = 0.84, zoom = 0.82) {
      const { x, z } = rig.root.position
      grid.position.x = Math.round(x)
      grid.position.z = Math.round(z)
      shadow.position.x = x
      shadow.position.z = z
      shadow.rotation.z = rig.root.rotation.y
      shadow.scale.set(0.36, 1.16, 1)
      shadow.material.opacity = 0.23 / (1 + Math.max(0, rig.minY()) * 3)
      cam.zoom = zoom
      cam.updateProjectionMatrix()
      for (let j = 0; j < 2; j++) {
        cam.position.set(x + (j ? -9 : 12), mid + (j ? 4 : 1.9), z + (j ? 9 : 0))
        cam.lookAt(x, mid, z)
        r.setViewport((j * W) / 2, 0, W / 2, H)
        r.setScissor((j * W) / 2, 0, W / 2, H)
        r.render(scene, cam)
      }
      ctx.fillStyle = '#102633'
      ctx.fillRect(0, 0, W, screen.height)
      ctx.drawImage(r.domElement, 0, 46)
      ctx.fillRect(W / 2 - 1, 46, 2, H)
      ctx.fillStyle = '#ffdb91'
      ctx.font = 'bold 22px sans-serif'
      ctx.fillText(label, 22, 32)
      ctx.fillStyle = '#c4e3e7'
      ctx.font = '17px sans-serif'
      ctx.fillText('側面　／　0.5 m 方格', 345, 30)
      ctx.fillText('斜前方', 580, 30)
      ctx.fillText(status, 22, H + 73)
      ctx.fillText(t.toFixed(3) + ' s', 1002, H + 73)
      return screen.toDataURL('image/jpeg', 0.94).split(',')[1]
    },
  }
}
// 每組同一世界速度、攝影機、起始相位；盲測代號不依倍率排序。
export const options = [
  ['參考', 1, 1, 10.1],
  ['甲', 0.75, 0.871, 6.6],
  ['乙', 0.9, 0.726, 6.6],
  ['丙', 0.653, 1, 6.6],
  ['丁', 0.82, 0.797, 6.6],
]
export function blind(rig) {
  const { draw } = studio(rig),
    D = rig.duration(run)
  function pose(t, rate, factor) {
    rig.root.position.setScalar(0)
    rig.sample(run, (t * rate) % D)
    for (const f of rig.feet) stride(f, factor)
  }
  const heights = options.map(([, rate, factor]) => {
    let low = Infinity
    for (let i = 0; i < 120; i++) {
      pose((D * i) / 120, 1, factor)
      low = Math.min(low, rig.minY())
    }
    return -low
  })
  return (i) => {
    const j = Math.floor(i / 144),
      t = (i % 144) / 60,
      [name, rate, factor, v] = options[j]
    pose(t, rate, factor)
    rig.root.position.set(0, heights[j], t * v)
    rig.root.updateMatrixWorld(true)
    return draw(
      '灰狼　／　' + name,
      '奔跑　　　' + v.toFixed(1) + ' m/s　　　' + (j ? '盲測' : 'Meshy 原速'),
      t,
    )
  }
}
