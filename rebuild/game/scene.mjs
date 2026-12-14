import * as T from './vendor/engine.mjs'
import { props, ground, water, grid, path, random, creek, smooth } from './world.mjs'
const { sin, cos, PI, hypot, abs } = Math
const vec = T.Vector3
function surface(paint, size = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  paint(c.getContext('2d'), random(452))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
function mesh(scene, geo, mat) {
  const m = new T.Mesh(geo, mat)
  scene.add(m)
  m.receiveShadow = true
  return m
}
function pave(scene) {
  const map = surface((c, r) => {
    c.fillStyle = '#827261'
    c.fillRect(0, 0, 1024, 1024)
    for (let y = 0; y < 16; y++)
      for (let x = -1; x < 8; x++) {
        const left = 128 * x + 64 * (y % 2)
        c.beginPath()
        c.roundRect(left + 1, y * 64 + 1, 126, 62, 7)
        c.fillStyle = '#eadabe'
        c.fill()
        c.translate(0, 2)
        c.fillStyle = 'hsl(' + (30 + r() * 8) + ' 24% ' + (60 + 10 * r()) + '%)'
        c.fill()
        c.translate(0, -2)
      }
    for (let i = 0; i < 68000; i++) {
      c.fillStyle = r() < 0.5 ? '#6d47351c' : '#fff4ca2b'
      c.fillRect(r() * 1024, r() * 1024, r() * 4, r() * 3)
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(18, 18)
  const city = mesh(scene, new T.PlaneGeometry(144, 144), new T.MeshLambertMaterial({ map }))
  Object.assign(city.material, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  city.rotation.x = -PI / 2
  city.position.set(560, 6.001, -245)
  const plaza = surface((c, r) => {
    c.translate(512, 512)
    c.fillStyle = '#726257'
    c.fillRect(-512, -512, 1024, 1024)
    for (let i = 0; i < 30; i++) {
      const n = 6 * (i + 1)
      for (let j = 0; j < n; j++) {
        const a = ((j + i * 0.5) * 2 * PI) / n,
          b = a + (2 * PI) / n
        c.beginPath()
        c.arc(0, 0, i * 17 + 0.5, a, b)
        c.arc(0, 0, i * 17 + 16.5, b, a, true)
        c.closePath()
        c.fillStyle = [5, 6, 14, 26, 27, 29].includes(i) ? '#48676b' : 'hsl(36 31% ' + (64 + 12 * r()) + '%)'
        c.fill()
        c.strokeStyle = '#786951'
        c.lineWidth = 0.6
        c.stroke()
      }
    }
    c.fillStyle = '#d5ad60'
    c.strokeStyle = '#f8dda0'
    c.lineWidth = 3
    for (const radius of [103, 245, 459, 498]) {
      c.beginPath()
      c.arc(0, 0, radius, 0, 2 * PI)
      c.stroke()
    }
    for (let i = 0; i < 16; i++) {
      c.rotate(PI / 8)
      c.beginPath()
      c.moveTo(-11, 458)
      c.lineTo(0, i % 2 ? 396 : 430)
      c.lineTo(11, 458)
      c.lineTo(0, 474)
      c.fill()
      c.stroke()
    }
  })
  const disc = mesh(scene, new T.CircleGeometry(15, 120), new T.MeshLambertMaterial({ map: plaza }))
  Object.assign(disc.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  disc.rotation.x = -PI / 2
  disc.position.set(558, 6.002, -232)
}
function landscape(scene) {
  const r = random(292),
    green = new T.Color(0x87b54f),
    yellow = new T.Color(0xcad568),
    sand = new T.Color(0xd3b479)
  const col = new T.Color(),
    bank = new T.Color(0x938761)
  for (let x0 = 0; x0 < 800; x0 += 80)
    for (let y0 = 0; y0 < 600; y0 += 80) {
      const geo = new T.PlaneGeometry(80, 80, 80 / grid, 80 / grid)
      // PlaneGeometry 的對角線方向改成與 ground 一致。
      const pos = geo.attributes.position,
        colors = [],
        idx = []
      for (let i = 0; i < pos.count; i++) {
        const x = x0 + 40 + pos.getX(i),
          y = Math.min(600, y0 + 40 + pos.getY(i))
        pos.setXYZ(i, x, ground(x, y), -y)
        col.copy(green).lerp(yellow, 0.42 + 0.22 * sin(x * 0.15) * cos(y * 0.09) + r() * 0.23)
        col.lerp(sand, smooth(1, -0.5, path(x, y) + r() * 0.8))
        col.lerp(bank, smooth(9, 4, abs(creek(x, y))))
        colors.push(col.r, col.g, col.b)
        if (i % 41 < 40 && i < 1640) idx.push(i, i + 41, i + 42, i, i + 42, i + 1)
      }
      geo.setIndex(idx)
      geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      geo.computeVertexNormals()
      mesh(scene, geo, new T.MeshLambertMaterial({ vertexColors: true }))
    }
  const river = mesh(
    scene,
    new T.PlaneGeometry(800, 600),
    new T.MeshPhongMaterial({
      color: 0x399eac,
      transparent: true,
      opacity: 0.81,
      specular: 0x8ceaff,
      shininess: 12,
    }),
  )
  river.rotation.x = -PI / 2
  river.position.set(400, water, -300)
  const patches = new Map()
  for (let i = 0; i < 130000; i++) {
    const flower = i < 13000
    const x = flower ? 340 + (r() - r()) * 62 : 95 + r() * 390,
      y = flower ? 260 + (r() - r()) * 43 : 45 + r() * 400
    const h = ground(x, y)
    if (h < water || path(x, y) < 0.5) continue
    const key = Math.floor(x / 40) * 100 + Math.floor(y / 40)
    if (!patches.has(key)) patches.set(key, { vertices: [], colors: [] })
    const { vertices, colors } = patches.get(key)
    const size = 0.13 + r() * 0.33
    const color = [0xfffaf1, 0xd8afff, 0xffcd3e][Math.floor((sin(x * 0.24) + cos(y * 0.19) + 2) * 0.749)]
    col.set(0xbad750).multiplyScalar(0.65 + r() * 0.5)
    for (let j = 0; j < 4; j++) {
      const a = j * 1.57 + i,
        dx = cos(a) * 0.038,
        dz = sin(a) * 0.038
      const tx = x + dz * (flower ? 1 : 4),
        tz = -y - dx * (flower ? 1 : 4)
      vertices.push(x - dx, h - 0.04, -y - dz, x + dx, h - 0.04, -y + dz, tx, h + size, tz)
      colors.push(
        col.r * 0.22,
        col.g * 0.4,
        col.b * 0.3,
        col.r * 0.3,
        col.g * 0.4,
        col.b * 0.3,
        col.r,
        col.g,
        col.b,
      )
    }
    if (flower) {
      col.set(color)
      for (let j = 0; j < 5; j++) {
        const a = j * 1.2566 + i
        vertices.push(
          x,
          h + size - 0.04,
          -y,
          x + 0.096 * cos(a),
          h + size + 0.018,
          -y + 0.096 * sin(a),
          x + 0.096 * cos(a + 0.91),
          h + size + 0.018,
          -y + 0.096 * sin(a + 0.91),
        )
        colors.push(1, 0.65, 0.08, col.r, col.g, col.b, col.r, col.g, col.b)
      }
    }
  }
  for (const { vertices, colors } of patches.values()) {
    const blades = new T.BufferGeometry()
    blades.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    blades.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const grass = mesh(scene, blades, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
    grass.geometry.computeBoundingSphere()
    grass.userData.range = 84
  }
}
async function buildings(scene, progress) {
  const loader = new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder)
  const ids = [...new Set(props.map((p) => p.id))]
  let done = 0
  async function load() {
    while (ids.length) {
      const id = ids.shift()
      const { scene: model } = await loader.loadAsync(
        '../../map/' + (id.startsWith('tree') ? 'g' : 'm') + '/' + id + '.json',
      )
      const box = new T.Box3().setFromObject(model, true),
        size = box.getSize(new vec()),
        center = box.getCenter(new vec())
      const chunks = new Map()
      for (const p of props.filter((p) => p.id === id)) {
        const key = Math.floor(p.x / 48) + ',' + Math.floor(p.y / 48)
        if (!chunks.has(key)) chunks.set(key, [])
        chunks.get(key).push(p)
      }
      model.traverse((o) => {
        if (!o.isMesh) return
        for (const group of chunks.values()) {
          const tree = id.startsWith('tree')
          const material = tree
            ? new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x30432c })
            : o.material
          const inst = new T.InstancedMesh(o.geometry, material, group.length)
          if (tree || id === 'FRf') inst.userData.range = 185
          inst.castShadow = inst.receiveShadow = true
          group.forEach((p, i) => {
            const mat = new T.Matrix4().makeRotationY(p.angle)
            mat.scale(new vec(p.w / size.x, p.h / size.y, p.d / size.z))
            mat.setPosition(p.x, ground(p.x, p.y) - p.sink + 0.01, -p.y)
            mat
              .multiply(new T.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z))
              .multiply(o.matrixWorld)
            inst.setMatrixAt(i, mat)
          })
          scene.add(inst)
        }
      })
      progress(++done)
    }
  }
  await Promise.all(Array.from({ length: 5 }, load))
}
export async function environment(scene, progress) {
  scene.background = new T.Color(0xc4e8f4)
  scene.fog = new T.FogExp2(0xc4e8f4, 0.0049)
  const sky = new T.SphereGeometry(475, 48, 32)
  const colors = [],
    tint = new T.Color()
  for (let i = 0; i < sky.attributes.position.count; i++) {
    const y = sky.attributes.position.getY(i)
    tint.set(0xe9f5ed).lerp(new T.Color(0x509bd9), smooth(-40, 300, y))
    colors.push(tint.r, tint.g, tint.b)
  }
  sky.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const dome = mesh(scene, sky, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false }))
  // 天球上的雙層山稜。各段高度沿方位連續，山腳逐漸融入薄霧。
  const r = random(809),
    matrix = new T.Matrix4()
  for (let layer = 0; layer < 2; layer++) {
    const vertices = [],
      colors = [],
      indices = []
    for (let j = 0; j <= 540; j++) {
      const a = ((j % 540) * 2 * PI) / 540
      const peak =
        42 + 15 * sin(6 * a + layer) + 9 * sin(14 * a) + 6 * cos(25 * a + layer) + r() * 6 - layer * 15
      for (let k = 0; k < 3; k++) {
        const d = 368 - layer * 57 + k * 16
        vertices.push(sin(a) * d, [-20, peak * 0.58, peak][k], cos(a) * d)
        tint.set(k === 0 ? 0xd3e8e8 : layer ? 0x739ba2 : 0x9ebacd)
        tint.multiplyScalar(k === 2 ? 1.06 : 1)
        colors.push(tint.r, tint.g, tint.b)
      }
      if (j)
        for (let k = 0; k < 2; k++) {
          const n = j * 3 + k
          indices.push(n - 3, n - 2, n, n, n - 2, n + 1)
        }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setIndex(indices)
    dome.add(new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false, vertexColors: true })))
  }
  const cloudGeo = new T.SphereGeometry(1, 10, 8)
  const tones = []
  for (let i = 0; i < cloudGeo.attributes.position.count; i++) {
    const t = cloudGeo.attributes.position.getY(i)
    tint.set(0xc8dce9).lerp(new T.Color(0xfffdf5), smooth(-0.95, 0.36, t))
    tones.push(tint.r, tint.g, tint.b)
  }
  cloudGeo.setAttribute('color', new T.Float32BufferAttribute(tones, 3))
  const clouds = new T.InstancedMesh(
    cloudGeo,
    new T.MeshBasicMaterial({ fog: false, vertexColors: true }),
    160,
  )
  for (let j = 0; j < 160; j++) {
    const a = Math.floor(j / 8) * 0.314 + r() * 0.25
    const h = 9 + r() * 29
    matrix.makeScale(h * 1.55, h, 33)
    matrix.setPosition(sin(a) * 390, 80 + 39 * sin(Math.floor(j / 8) * 3) + h * 0.65, cos(a) * 390)
    clouds.setMatrixAt(j, matrix)
  }
  dome.add(clouds)
  const sun = new T.DirectionalLight(0xffebc9, 2.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 160 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.025
  scene.add(sun, sun.target, new T.HemisphereLight(0xfffaff, 0xc5c4a7, 1.63))
  landscape(scene)
  pave(scene)
  const fire = new T.PointLight(0xff8d30, 32, 6)
  fire.position.set(558, 7.3, -232)
  scene.add(fire)
  const flames = Array.from({ length: 9 }, (_, i) =>
    mesh(scene, new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: i % 2 ? 0xff9425 : 0xffdf6c })),
  )
  await buildings(scene, progress)
  const near = scene.children.filter((m) => m.userData.range)
  for (const m of near) if (m.isInstancedMesh) m.computeBoundingSphere()
  const offset = new vec(36, 55, 23)
  return (p, time) => {
    for (const m of near) {
      const b = m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere
      m.visible = hypot(p.x - b.center.x, p.y + b.center.z) < m.userData.range + b.radius
    }
    dome.position.set(p.x, 0, -p.y)
    sun.target.position.set(Math.round(p.x), 6, -Math.round(p.y))
    sun.position.copy(sun.target.position).add(offset)
    fire.intensity = 36 + 6 * sin(time * 17)
    flames.forEach((f, i) => {
      const a = i * 2.4,
        k = 0.51 + 0.2 * sin(time * 9 + i * 3)
      f.position.set(558 + 0.38 * cos(a), 6.63 + k * 0.7, -232 + 0.38 * sin(a))
      f.scale.set(0.22, k, 0.22)
      f.rotation.z = sin(time * 4 + i) * 0.28
    })
  }
}
