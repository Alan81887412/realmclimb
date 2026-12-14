import { headroom } from '../../animation/headroom.mjs'
import { wolf, run, stride } from './rig.mjs'
import { foreleg } from '../../animation/foreleg.mjs'
const T = THREE,
  V = T.Vector3
export async function compare(rig, head = false) {
  const rigs = head ? [rig, await wolf()] : [rig, await wolf(), await wolf()]
  const clip = (await (await fetch('/map/dev/out/wolf_support.json')).json()).clips[run]
  const adjust = foreleg(T),
    forward = new V(0, 0, 1)
  const cap = headroom(T, rigs[1])
  const saved = rigs.map((r) => r.skin.skeleton.bones.map((b) => [b, b.quaternion.clone()]))
  function pose(j, p) {
    const r = rigs[j]
    for (const [b, q] of saved[j]) b.quaternion.copy(q)
    r.root.position.setScalar(0)
    r.sample(run, p * r.duration(run))
    for (const [b, q] of saved[j]) q.copy(b.quaternion)
    if (head && j) cap()
    if (!head && j)
      for (const [i, f] of r.feet.entries()) {
        if (j === 2 && i < 2) adjust(f, clip.feet[f.name], p, 0.871, forward)
        else stride(f, 0.871)
      }
    return r
  }
  function angles(p) {
    return rigs.flatMap((_, j) =>
      pose(j, p)
        .feet.slice(0, 2)
        .map((f) => elbow(f)),
    )
  }
  function draw() {
    const labels = head ? ['原片', '修正後'] : ['Meshy 原片姿勢', '甲　原求解', '甲　修正後']
    const W = head ? 544 : 486,
      H = 320
    const out = document.createElement('canvas')
    out.width = rigs.length * W
    out.height = H + 86
    const ctx = out.getContext('2d')
    const gl = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    gl.outputEncoding = T.sRGBEncoding
    gl.setSize(W, H)
    const scene = new T.Scene(),
      sun = new T.DirectionalLight(0xffedd9, 1.12)
    sun.position.set(5, 7, 4)
    scene.background = new T.Color(0xc9dcde)
    const grid = new T.GridHelper(60, 120, 0x495e5f, 0x495e5f)
    const floor = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshLambertMaterial({ color: 0x4c6059 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.002
    scene.add(sun, new T.HemisphereLight(0xfffaff, 0xa5b2ab, 0.97), grid, floor)
    const span = head ? 1.04 : 2.03,
      h = (span * H) / W
    const cam = new T.OrthographicCamera(-span, span, h, -h, 0.1, 80)
    const heights = rigs.map((r, j) =>
      Math.max(...Array.from({ length: 120 }, (_, i) => -pose(j, i / 120).minY())),
    )
    return (i) => {
      const p = i / 139
      ctx.fillStyle = '#102633'
      ctx.fillRect(0, 0, out.width, out.height)
      rigs.forEach((r, j) => {
        pose(j, p)
        r.root.position.y = heights[j]
        r.root.updateMatrixWorld(true)
        grid.position.z = -(p * rig.duration(run) * (j ? 6.6 / 0.75 : 10.1)) % 0.5
        const z = head ? 1.72 : 0.6,
          y = head ? 1.045 : 0.87
        cam.position.set(10, y + (head ? 0 : 0.85), z)
        cam.lookAt(0, y, z)
        scene.add(r.root)
        gl.render(scene, cam)
        scene.remove(r.root)
        ctx.drawImage(gl.domElement, j * W, 46, W - 2, H)
        ctx.fillStyle = '#ffdb91'
        ctx.font = 'bold 21px sans-serif'
        ctx.fillText(labels[j], j * W + 18, 31)
        ctx.fillStyle = '#c4e3e7'
        ctx.font = '17px sans-serif'
        ctx.fillText(
          head
            ? '奔跑　／　頭頸側面'
            : '左肘 ' + elbow(r.feet[0]).toFixed(1) + '°　　　 右肘 ' + elbow(r.feet[1]).toFixed(1) + '°',
          j * W + 18,
          H + 73,
        )
      })
      ctx.fillText('同步相位 ' + (100 * p).toFixed(1) + '%　　0.25×', out.width - 232, 31)
      return out.toDataURL('image/jpeg', 0.96).split(',')[1]
    }
  }
  return { draw, angles, pose }
}
export function elbow(f) {
  const pos = (b) => b.getWorldPosition(new V()),
    a = pos(f.hip),
    b = pos(f.knee),
    c = pos(f.link)
  return (a.sub(b).angleTo(c.sub(b)) * 180) / Math.PI
}
