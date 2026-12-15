// 同格切換兩份幾何，兩欄共用頭骨追蹤中心、光線及鏡位。
import { wolfRig } from '../../animation/wolf_rig.mjs'
import { boarRig } from '../../animation/species.mjs'
import { chestFit } from '../../animation/mob_head.mjs'
import { takes } from './take.mjs'

export async function faceFilm() {
  const T = THREE
  const { scene: model } = await new T.GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync('/map/g/boar.json')
  const root = new T.Group()
  root.add(model)
  const sup = await (await fetch('/map/c/boar_support.json')).json()
  root.scale.setScalar(sup.scale)
  const rig = wolfRig(T, root, await (await fetch('/map/c/boar_meshy.json')).json(), model, {
    ...boarRig,
    ...sup.species,
  })
  const skin = rig.skin,
    raw = skin.geometry
  const { step } = takes(T, rig, 'boar')
  const after = skin.geometry,
    before = after.clone()
  for (const key of ['skinWeight', 'skinIndex']) before.setAttribute(key, raw.attributes[key].clone())
  chestFit(before.attributes.skinWeight.array)
  skin.frustumCulled = false
  const head = skin.skeleton.bones.find((b) => b.name === 'head')
  const scene = new T.Scene(),
    light = new T.DirectionalLight(0xffebd6, 1.07)
  light.position.set(4, 7, 4)
  scene.background = new T.Color(0xc9dcde)
  scene.add(root, light, new T.HemisphereLight(0xfffaff, 0xa5b2ab, 0.92))
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  const W = 560,
    H = 332
  renderer.setSize(2 * W, 2 * H)
  renderer.setScissorTest(true)
  renderer.outputEncoding = T.sRGBEncoding
  const cam = new T.OrthographicCamera(-0.825, 0.825, (0.825 * H) / W, (-0.825 * H) / W, 0.1, 60)
  const out = document.createElement('canvas')
  out.width = 2 * W
  out.height = 2 * H + 96
  const ctx = out.getContext('2d')
  const centre = new T.Vector3()
  const focus = new T.Vector3(0, 0, 0.665)
    .applyMatrix4(skin.matrixWorld)
    .applyMatrix4(head.matrixWorld.clone().invert())
  const take = { speed: window.plan.speed, dt: 1 / 60 }
  return (i) => {
    step(take, i)
    centre.copy(focus).applyMatrix4(head.matrixWorld)
    for (let row = 0; row < 2; row++) {
      skin.geometry = row ? after : before
      for (let j = 0; j < 2; j++) {
        cam.position.set(j ? -9 : 12, j ? 2 : 1, j ? 10 : 0).add(centre)
        cam.lookAt(centre)
        renderer.setViewport(W * j, H * (1 - row), W, H)
        renderer.setScissor(W * j, H * (1 - row), W, H)
        renderer.render(scene, cam)
      }
    }
    ctx.fillStyle = '#102633'
    ctx.fillRect(0, 0, out.width, out.height)
    ctx.drawImage(renderer.domElement, 0, 48)
    ctx.fillRect(W - 1, 48, 2, H * 2)
    ctx.fillRect(0, H + 47, W * 2, 2)
    ctx.font = 'bold 22px sans-serif'
    ctx.fillStyle = '#ffdb91'
    ctx.fillText('野豬　' + window.plan.label + '　' + take.speed.toFixed(2) + ' m/s', 18, 32)
    ctx.fillStyle = '#c4e3e7'
    ctx.fillText('側面', 426, 32)
    ctx.fillText('斜前方', 585, 32)
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = j ? '#10615b' : '#34465e'
      ctx.fillRect(10, 58 + H * j, 90, 34)
      ctx.fillStyle = '#fff'
      ctx.fillText(j ? '修正後' : '修正前', 22, 83 + H * j)
    }
    ctx.font = '18px sans-serif'
    ctx.fillText('B_wolf_walk_forward　／　同相位・鏡頭跟隨頭骨', 18, 2 * H + 79)
    ctx.fillText('第 ' + i + ' 格　　 ' + (i / 60).toFixed(3) + ' s', 884, 2 * H + 79)
    return out.toDataURL('image/jpeg', 0.95).split(',')[1]
  }
}
