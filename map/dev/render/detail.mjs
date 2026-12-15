// r128。兩個不透明層共用相同的螢幕點陣，一層留小於門檻的像素，另一層取其餘部分。
// 1 表示全畫。只有交接帶內會把同一個實例送進兩個批次。
export function dissolve(m, plant) {
  const hook = m.onBeforeCompile,
    key = m.customProgramCacheKey()
  m.customProgramCacheKey = () => key + (plant ? '|植被過渡' : '|建物過渡')
  m.onBeforeCompile = function (sh, r) {
    hook.call(this, sh, r)
    const init = plant ? 'vDetail=detailCut;' : 'vDetail=instanceColor.x;vColor=vec3(1.);'
    sh.vertexShader =
      'varying float vDetail;\n' +
      (plant ? 'attribute float detailCut;\n' : '') +
      sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n' + init)
    sh.fragmentShader =
      'varying float vDetail;\n' +
      sh.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
    if(vDetail<1.){
      float q=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(vDetail<0.?q< -vDetail:q>=vDetail) discard;
    }`,
      )
  }
}
// 蘋果樹和樺樹等共用幾何，不共用實例門檻。
export function plantMesh(T, o, cap) {
  const g = new T.BufferGeometry()
  for (const k in o.g.attributes) g.setAttribute(k, o.g.attributes[k])
  g.setIndex(o.g.index)
  g.setAttribute(
    'detailCut',
    new T.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1).setUsage(T.DynamicDrawUsage),
  )
  return new T.InstancedMesh(g, o.m, cap)
}

// r128 先送陰影，再對主畫面呼叫 onBeforeRender。主畫面零實例直接返回，
// 陰影沿用中模輪廓，不讓相機背後的高模再送一次。還原 count 供下一格及量測使用。
function hideCaster() {
  this.userData.savedCount = this.count
  this.count = 0
}
function showCaster() {
  this.count = this.userData.savedCount
}
export function shadowOnly(im) {
  im.castShadow = true
  im.receiveShadow = false
  im.onBeforeRender = hideCaster
  im.onAfterRender = showCaster
  return im
}
export function createDetail(T, scene, items) {
  const caster = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, toneMapped: false }),
    batches = new Map(),
    fr = new T.Frustum(),
    vp = new T.Matrix4()
  let dirty = true,
    active = false
  // 同一份幾何的所有重複物件只建立一組緩衝。區分投影與不投影，避免陰影重畫整片城鎮。
  function batch(src) {
    let b = batches.get(src.material)
    if (b) return b
    const m = src.material.clone()
    m.onBeforeCompile = src.material.onBeforeCompile
    dissolve(m, false)
    b = { src, m, near: null, far: null, cap: 0 }
    batches.set(src.material, b)
    src.material.addEventListener('dispose', release)
    return b
  }
  function release() {
    const b = batches.get(this)
    for (const im of [b.near, b.far])
      if (im) {
        scene.remove(im)
        im.dispose()
      }
    b.m.dispose()
    this.removeEventListener('dispose', release)
    batches.delete(this)
    dirty = true
  }
  function allocate(b, shadow) {
    const im = new T.InstancedMesh(b.src.geometry, shadow ? caster : b.m, b.cap)
    im.name = '分級實例 ' + (b.src.name || b.src.parent.name)
    im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(b.cap * 3), 3)
    im.instanceMatrix.setUsage(T.DynamicDrawUsage)
    im.instanceColor.setUsage(T.DynamicDrawUsage)
    im.frustumCulled = false
    im.receiveShadow = true
    if (shadow) shadowOnly(im)
    else im.castShadow = false
    im.count = 0
    scene.add(im)
    return im
  }
  function rebuild() {
    for (const b of batches.values()) b.cap = 0
    for (const item of items) {
      const lod = item.lod
      lod.parent.updateWorldMatrix(true, true)
      item.parts = lod.levels.map((l, i) => {
        const list = []
        l.object.traverse((o) => {
          if (!o.isMesh) return
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
          const b = batch(o)
          b.cap++
          list.push({
            b,
            matrix: o.matrixWorld,
            ball: o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld),
          })
        })
        return list
      })
    }
    for (const b of batches.values())
      for (const key of ['near', 'far']) {
        const im = b[key]
        if (im && im.instanceMatrix.count < b.cap) {
          scene.remove(im)
          im.dispose()
          b[key] = null
        }
      }
    dirty = false
  }
  function submit(parts, cut, shadow) {
    for (let j = 0; j < parts.length; j++) {
      const p = parts[j],
        b = p.b
      if (!shadow && !fr.intersectsSphere(p.ball)) continue
      const im = shadow ? b.near || (b.near = allocate(b, true)) : b.far || (b.far = allocate(b, false))
      const i = im.count++
      im.setMatrixAt(i, p.matrix)
      im.instanceColor.setX(i, cut)
    }
  }
  function update(camera, quality) {
    const enabled = quality !== 'low'
    if (enabled !== active) {
      active = enabled
      for (const item of items) item.lod.visible = !active
      for (const b of batches.values()) {
        if (b.near) b.near.visible = false
        if (b.far) b.far.visible = false
      }
    }
    if (!enabled) return

    if (dirty) rebuild()
    for (const b of batches.values()) {
      if (b.near) b.near.count = 0
      if (b.far) b.far.count = 0
    }
    fr.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (let j = 0; j < items.length; j++) {
      const item = items[j],
        root = item.lod.parent
      if (!root.visible) continue
      const d = root.position.distanceTo(camera.position),
        levels = item.lod.levels,
        parts = item.parts
      if (d < 54) submit(parts[1].length ? parts[1] : parts[0], 1, true)
      let i = 0
      for (; i + 1 < levels.length; i++) {
        const edge = levels[i + 1].distance,
          w = Math.min(6, edge * 0.066)
        if (d >= edge + w) continue
        if (d > edge - w && parts[i].length && parts[i + 1].length) {
          const k = (d - edge + w) / (2 * w)
          if (k < 1) submit(parts[i], -k, false)
          if (k > 0) submit(parts[i + 1], k, false)
          i = -1
        } else if (d >= edge) i++
        break
      }
      if (i >= 0) submit(parts[i], 1, false)
    }
    for (const b of batches.values()) {
      finish(b.near)
      finish(b.far)
    }
  }
  function finish(im) {
    if (!im) return
    im.visible = !!im.count
    if (im.visible) {
      im.instanceMatrix.updateRange.count = im.count * 16
      im.instanceColor.updateRange.count = im.count * 3
      im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true
    }
  }
  return {
    update,
    changed() {
      dirty = true
    },
  }
}
