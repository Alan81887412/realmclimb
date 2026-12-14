// 同一條世界座標路線繞 Y 軸旋轉，覆蓋正負 X、Z 與非零地表基準。
export function terrainCases() {
  const list = []
  for (let i = 0; i < 4; i++) {
    const h = (i * Math.PI) / 2,
      c = Math.round(Math.cos(h)),
      s = Math.round(Math.sin(h))
    for (const deg of [10, 20]) {
      const grade = Math.tan((deg * Math.PI) / 180)
      list.push({ name: '坡' + deg + '-' + i, h: 0, ha: (x, z) => 2 + (z * c + x * s) * grade })
    }
    for (const size of [0.25, 0.3])
      for (const dir of [1, -1]) {
        list.push({
          name: '階' + size + '-' + i + (dir > 0 ? '上' : '下'),
          h,
          ha: (x, z) => 2 + (z * c + x * s >= 2 ? dir * size : 0),
        })
      }
  }
  return list.map((a) => ({ ...a, speed: 1.5, n: 180, dt: 1 / 60 })).concat(ridge)
}

// 影片從平地走上稜線再下坡。銜接區用連續切線，攝影棚也用同一個高度函式。
export const ridge = {
  name: 'T',
  speed: 1.5,
  n: 420,
  dt: 1 / 60,
  ha(x, z) {
    const t = Math.min(1, Math.max(0, (z - 0.75) / 9))
    return (9 * Math.tan(Math.PI / 9) * (1 - Math.cos(2 * Math.PI * t))) / (2 * Math.PI)
  },
}
export function hillside(T, scene, rig) {
  for (const obj of scene.children)
    if (obj.isGridHelper || obj.type === 'GridHelper' || obj.isMesh) obj.visible = false
  const g = new T.PlaneGeometry(40, 40, 1, 800).rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, ridge.ha(p.getX(i), p.getZ(i)))
  g.computeVertexNormals()
  scene.add(new T.Mesh(g, new T.MeshLambertMaterial({ color: 0x26372f })))
  const lines = []
  for (let i = -20; i <= 20; i++) {
    const z = i * 0.5,
      y = ridge.ha(0, z) + 0.002
    lines.push(-10, y, z, 10, y, z)
    for (let j = -100; j < 400; j++) {
      lines.push(
        z,
        ridge.ha(0, j * 0.05) + 0.002,
        j * 0.05,
        z,
        ridge.ha(0, (j + 1) * 0.05) + 0.002,
        (j + 1) * 0.05,
      )
    }
  }
  const grid = new T.BufferGeometry()
  grid.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  scene.add(new T.LineSegments(grid, new T.LineBasicMaterial({ color: 0x536966 })))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d'),
    fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, '#102229')
  fade.addColorStop(1, 'rgba(16,34,41,0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(canvas)
  const shadows = rig.feet.map((f) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(0.48, 0.48),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    )
    scene.add(mesh)
    return () => {
      const { x, z } = f.toe.getWorldPosition(mesh.position)
      const h = ridge.ha(x, z)
      mesh.position.y = h + 0.008
      mesh.rotation.x = -Math.PI / 2 - Math.atan((ridge.ha(x, z + 0.02) - ridge.ha(x, z - 0.02)) / 0.04)
      mesh.material.opacity = 0.56 / (1 + Math.max(0, rig.bottom(f) - h) * 18)
    }
  })
  return () => shadows.forEach((update) => update())
}
